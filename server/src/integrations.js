"use strict";
/**
 * Per-account integrations on the sync server:
 *   - E-mail reminders and a daily digest of overdue / due-today tasks (Vikunja-style), sent over SMTP (src/smtp.js).
 *   - Task sources fetched server-side: GitHub / GitLab issues and Microsoft To Do, Outlook flagged mail and Planner
 *     (the claude.ai page can't reach those hosts; the PWA and desktop apps can call them directly).
 * Settings live in DATA_DIR/<ns>/integrations.json (tokens are stored there and never returned by the API).
 * The source logic (fetch, normalise, plan) is the app's own js/integrations-extra.js, vendored as vendor/integrations-extra.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite, sha256 } = require("./store");
const { sendMail } = require("./smtp");
const T = require("./trellis");
const { HttpError } = T;
let GX = null;
try { GX = require("../vendor/integrations-extra.js"); } catch { GX = null; }

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
const SOURCE_TYPES = ["github", "gitlab", "mstodo", "outlookMail", "planner"];
const pad = n => String(n).padStart(2, "0");
const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localIso = d => `${localDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toDate = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), s.length > 10 ? +s.slice(11, 13) : 0, s.length > 10 ? +s.slice(14, 16) : 0);

const DEFAULT = () => ({ email: { to: "", reminders: false, digest: false, digestTime: "08:00", lastDigest: null, sent: {} }, sources: [], sourcesAuto: 0, lastSourceSync: null, lastSourceResult: null });

/** Reminder moments of a task: [{key, at:"YYYY-MM-DDTHH:MM"}] (absolute reminders, and relative ones on a timed anchor). */
function reminderTimes(t) {
  const out = [];
  for (const r of t.reminders || []) {
    if (!r) continue;
    if (r.type === "abs" && typeof r.at === "string" && r.at.length > 10) out.push({ key: `${t.id}|${r.id || ""}|${r.at}`, at: r.at.slice(0, 16), label: "Reminder" });
    else if (r.type === "rel" && typeof r.offsetMin === "number") {
      const anchor = t[r.anchor || "due"];
      if (typeof anchor !== "string" || anchor.length <= 10) continue;
      const at = localIso(new Date(toDate(anchor).getTime() + r.offsetMin * 60000));
      out.push({ key: `${t.id}|${r.id || ""}|${at}`, at, label: r.anchor === "start" ? "Starts" : "Due" });
    }
  }
  return out;
}
const openTask = t => t && !t.deletedAt && !t.cancelled && !["done", "archived", "reference"].includes(t.status);

/** Overdue and due-today tasks (date part of `due`; planned dates are not deadlines). */
function digestOf(snapshot, now) {
  const today = localDay(now);
  const projects = snapshot.projects || {};
  const live = Object.values(snapshot.tasks || {}).filter(openTask).filter(t => !(t.projectId && projects[t.projectId] && (projects[t.projectId].deletedAt || ["someday", "waiting", "archived"].includes(projects[t.projectId].status))));
  const withDue = live.filter(t => typeof t.due === "string" && t.due.length >= 10).sort((a, b) => a.due.localeCompare(b.due) || (b.priority || 0) - (a.priority || 0));
  return { overdue: withDue.filter(t => t.due.slice(0, 10) < today), today: withDue.filter(t => t.due.slice(0, 10) === today) };
}
function digestText(d, snapshot, publicUrl) {
  const pn = t => (t.projectId && snapshot.projects && snapshot.projects[t.projectId] ? ` [${snapshot.projects[t.projectId].name}]` : "");
  const line = t => `  - ${t.title}${pn(t)} (due ${t.due.length > 10 ? t.due.replace("T", " ") : t.due})`;
  const parts = [];
  if (d.overdue.length) parts.push(`Overdue (${d.overdue.length}):`, ...d.overdue.slice(0, 50).map(line), d.overdue.length > 50 ? `  … and ${d.overdue.length - 50} more` : "", "");
  if (d.today.length) parts.push(`Due today (${d.today.length}):`, ...d.today.slice(0, 50).map(line), "");
  parts.push(publicUrl ? `Open Trellis: ${publicUrl}/` : "", "You get this e-mail because the daily digest is on for your Trellis sync account. Turn it off in Trellis (Settings → Integrations) or with PATCH /v1/integrations.");
  return parts.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n");
}

function createIntegrations({ store, service, config, clock = () => new Date(), fetchImpl = (typeof fetch === "function" ? fetch : null), logger = null, smtp = null }) {
  const file = ns => path.join(store.nsDir(ns), "integrations.json");
  async function load(ns) {
    try { return Object.assign(DEFAULT(), JSON.parse(await fsp.readFile(file(ns), "utf8"))); }
    catch (e) { if (e.code !== "ENOENT") throw e; return DEFAULT(); }
  }
  const update = (ns, fn) => store.withLock("int:" + ns, async () => { const c = await load(ns); const r = await fn(c); await atomicWrite(file(ns), JSON.stringify(c)); return r === undefined ? c : r; });

  /** Public view: tokens are never returned. */
  function view(c) {
    return {
      smtpConfigured: !!(smtp && smtp.host),
      email: { to: c.email.to, reminders: !!c.email.reminders, digest: !!c.email.digest, digestTime: c.email.digestTime, lastDigest: c.email.lastDigest || null },
      sources: c.sources.map(s => ({ id: s.id, type: s.type, label: s.label || null, baseUrl: s.baseUrl || null, projectName: s.projectName || null, writeBack: !!s.writeBack, hasToken: !!(s.token || s.refreshToken), lastSync: s.lastSync || null, lastError: s.lastError || null })),
      sourcesAuto: c.sourcesAuto || 0, lastSourceSync: c.lastSourceSync || null, lastSourceResult: c.lastSourceResult || null, sourceTypes: SOURCE_TYPES, sourcesAvailable: !!GX,
    };
  }
  function applyPatch(c, body) {
    if (!body || typeof body !== "object") throw new HttpError(400, "send a JSON object");
    if (body.email) {
      const e = body.email;
      if ("to" in e) { if (e.to !== "" && (typeof e.to !== "string" || !EMAIL_RE.test(e.to.trim()) || e.to.length > 254)) throw new HttpError(400, "email.to must be an e-mail address"); c.email.to = String(e.to).trim(); }
      if ("reminders" in e) c.email.reminders = !!e.reminders;
      if ("digest" in e) c.email.digest = !!e.digest;
      if ("digestTime" in e) { if (!TIME_RE.test(String(e.digestTime))) throw new HttpError(400, "email.digestTime must be HH:MM"); c.email.digestTime = e.digestTime; }
      if ((c.email.reminders || c.email.digest) && !c.email.to) throw new HttpError(400, "set email.to before turning on e-mail");
    }
    if ("sourcesAuto" in body) { const n = Number(body.sourcesAuto); if (!Number.isInteger(n) || n < 0 || n > 1440) throw new HttpError(400, "sourcesAuto is minutes between 0 and 1440"); c.sourcesAuto = n && n < 5 ? 5 : n; }
    if (Array.isArray(body.sources)) {
      if (body.sources.length > 20) throw new HttpError(400, "at most 20 sources");
      const next = [];
      for (const s of body.sources) {
        if (!s || !SOURCE_TYPES.includes(s.type)) throw new HttpError(400, `source type must be one of ${SOURCE_TYPES.join(", ")}`);
        const prev = c.sources.find(x => x.id && x.id === s.id) || {};
        const base = s.baseUrl ? String(s.baseUrl).trim() : (prev.baseUrl || "");
        if (base && !/^https?:\/\/[^\s]+$/i.test(base)) throw new HttpError(400, "baseUrl must be an http(s) URL");
        next.push({ id: prev.id || (typeof s.id === "string" && /^[\w-]{1,40}$/.test(s.id) ? s.id : crypto.randomUUID()), type: s.type, label: s.label ? String(s.label).slice(0, 80) : prev.label || null, baseUrl: base,
          projectName: s.projectName ? String(s.projectName).slice(0, 120) : prev.projectName || "", writeBack: "writeBack" in s ? !!s.writeBack : !!prev.writeBack,
          token: typeof s.token === "string" && s.token ? s.token.trim().slice(0, 4096) : prev.token || "", refreshToken: typeof s.refreshToken === "string" && s.refreshToken ? s.refreshToken.slice(0, 8192) : prev.refreshToken || "",
          clientId: s.clientId ? String(s.clientId).slice(0, 200) : prev.clientId || "", tenant: s.tenant ? String(s.tenant).slice(0, 200) : prev.tenant || "", expiresAt: prev.expiresAt || null,
          lastSync: prev.lastSync || null, lastError: null });
      }
      c.sources = next;
    }
    return c;
  }

  /* ---------- e-mail ---------- */
  const mailOn = () => !!(smtp && smtp.host);
  async function mail(to, subject, text) {
    if (!mailOn()) throw new HttpError(501, "e-mail isn't configured on this server: set TRELLIS_SYNC_SMTP_HOST (see README)");
    return sendMail(Object.assign({}, smtp, { to, subject, text }));
  }
  async function sendDigest(ns, { force = false } = {}) {
    const c = await load(ns);
    if (!c.email.to) throw new HttpError(400, "set email.to first");
    const now = clock();
    const { snapshot } = await service.getPlain(ns);
    const d = digestOf(snapshot, now);
    const n = d.overdue.length + d.today.length;
    let sent = false;
    if (n || force) {
      const subject = n ? `Trellis: ${d.overdue.length ? `${d.overdue.length} overdue` : ""}${d.overdue.length && d.today.length ? ", " : ""}${d.today.length ? `${d.today.length} due today` : ""}` : "Trellis: nothing overdue";
      await mail(c.email.to, subject, n ? digestText(d, snapshot, config.publicUrl) : "Nothing is overdue or due today.");
      sent = true;
    }
    await update(ns, cc => { cc.email.lastDigest = localDay(now); });
    return { sent, overdue: d.overdue.length, today: d.today.length };
  }
  /** E-mail reminders that came due in the last two hours and weren't sent yet (one message per run). */
  async function sendReminders(ns, c, now) {
    const { snapshot } = await service.getPlain(ns);
    const nowS = localIso(now); const floor = localIso(new Date(now.getTime() - 2 * 3600000));
    const due = [];
    for (const t of Object.values(snapshot.tasks || {})) if (openTask(t)) for (const r of reminderTimes(t)) if (r.at <= nowS && r.at > floor && !c.email.sent[r.key]) due.push({ t, r });
    if (!due.length) return 0;
    due.sort((a, b) => a.r.at.localeCompare(b.r.at));
    const subject = due.length === 1 ? `Reminder: ${due[0].t.title}` : `Trellis: ${due.length} reminders`;
    const text = due.map(({ t, r }) => `${r.label === "Reminder" ? "Reminder" : r.label} ${r.at.replace("T", " ")}: ${t.title}${t.due ? ` (due ${t.due.replace("T", " ")})` : ""}${t.notes ? "\n    " + t.notes.split("\n")[0].slice(0, 200) : ""}`).join("\n")
      + "\n\nYou get these e-mails because e-mail reminders are on for your Trellis sync account.";
    await mail(c.email.to, subject, text);
    await update(ns, cc => { const cutoff = now.getTime() - 3 * 864e5; for (const [k, v] of Object.entries(cc.email.sent)) if (v < cutoff) delete cc.email.sent[k]; for (const { r } of due) cc.email.sent[r.key] = now.getTime(); });
    return due.length;
  }

  /* ---------- task sources ---------- */
  async function syncSources(ns, { only = null } = {}) {
    if (!GX) throw new HttpError(501, "task sources need vendor/integrations-extra.js (run npm run vendor)");
    if (!fetchImpl) throw new HttpError(501, "this Node build has no fetch");
    const c = await load(ns);
    const list = c.sources.filter(s => !only || only.includes(s.id));
    const now = clock(); const results = [];
    for (const src of list) {
      const def = GX.SOURCES[src.type];
      const res = { id: src.id, type: src.type, created: 0, updated: 0, completed: 0, reopened: 0, closedRemote: 0, reopenedRemote: 0, unchanged: 0, conflicts: 0, error: null };
      try {
        if (!src.token && !src.refreshToken) throw { code: "needs_reauth", message: "no token saved for this source" };
        const p = Object.assign({}, src);
        const o = { fetch: fetchImpl, onTokens: tok => { src.token = tok.accessToken; src.refreshToken = tok.refreshToken || src.refreshToken; src.expiresAt = tok.expiresAt || null; } };
        const items = await def.fetch(p, o);
        const writeBacks = [];
        await service.mutate(ns, (s, n) => {
          const plan = GX.planSource(items, Object.values(s.tasks || {}), { system: def.system, now: n.getTime(), writeBack: src.writeBack, sourceId: src.id });
          res.unchanged = plan.unchanged; res.conflicts = plan.conflicts;
          let projectId = null;
          const projectName = src.projectName || def.label;
          const findProject = () => {
            if (projectId) return projectId;
            const ex = Object.values(s.projects || {}).find(x => !x.deletedAt && x.status !== "archived" && String(x.name).toLowerCase() === projectName.toLowerCase());
            projectId = (ex || T.createProject(s, { name: projectName }, n)).id; return projectId;
          };
          for (const op of plan.ops) {
            const t = op.id && s.tasks[op.id];
            if (op.type === "create") {
              const f = Object.assign({}, op.fields); const done = f.status === "done"; delete f.status;
              const nt = T.createTask(s, Object.assign(f, { projectId: findProject(), status: "next" }), n, { explicitStatus: true, by: def.system });
              nt.ext = op.ext; if (done) T.completeTask(s, nt.id, n); res.created++;
            } else if (op.type === "update" && t) {
              if (Object.keys(op.patch).length) { T.patchTask(s, t.id, op.patch, n); res.updated++; }
              t.ext = Object.assign({}, t.ext, op.ext, { syncedAt: n.getTime() + 1 });
            } else if (op.type === "complete" && t) { T.completeTask(s, t.id, n); t.ext = Object.assign({}, t.ext, op.ext, { syncedAt: n.getTime() + 1 }); res.completed++; }
            else if (op.type === "reopen" && t) { T.patchTask(s, t.id, { status: "next" }, n); t.ext = Object.assign({}, t.ext, op.ext, { syncedAt: n.getTime() + 1 }); res.reopened++; }
            else if ((op.type === "close-remote" || op.type === "reopen-remote") && t) writeBacks.push(op);
          }
          return {};
        });
        for (const op of writeBacks) {
          await def[op.type === "close-remote" ? "close" : "reopen"](p, op.item, o);
          await service.mutate(ns, (s, n) => { const t = s.tasks[op.id]; if (t) t.ext = Object.assign({}, t.ext, op.ext, { syncedAt: n.getTime() + 1 }); return {}; });
          res[op.type === "close-remote" ? "closedRemote" : "reopenedRemote"]++;
        }
      } catch (e) {
        if (e && e.status >= 500 && !e.code) throw e;
        res.error = (e && (e.code || e.message)) ? `${e.code || "error"}: ${String(e.message || "").slice(0, 200)}` : "error";
      }
      results.push(res);
      src.lastSync = now.getTime(); src.lastError = res.error;
    }
    await update(ns, cc => {
      for (const s of list) { const t = cc.sources.find(x => x.id === s.id); if (t) Object.assign(t, { lastSync: s.lastSync, lastError: s.lastError, token: s.token, refreshToken: s.refreshToken, expiresAt: s.expiresAt }); }
      cc.lastSourceSync = now.getTime(); cc.lastSourceResult = results;
    });
    return { results };
  }

  /* ---------- REST: /v1/integrations ---------- */
  async function route(req, res, { seg, M, ns, readJson, send }) {
    if (seg.length === 1) {
      if (M === "GET") return send(res, 200, view(await load(ns)));
      if (M === "PATCH" || M === "PUT") { const body = await readJson(req, config.maxJsonBody); const c = await update(ns, cc => applyPatch(cc, body)); return send(res, 200, view(c)); }
      throw new HttpError(405, "method not allowed");
    }
    if (seg[1] === "email" && seg[2] === "test" && M === "POST") { const c = await load(ns); if (!c.email.to) throw new HttpError(400, "set email.to first"); await mail(c.email.to, "Trellis test e-mail", "E-mail from your Trellis sync server works."); return send(res, 200, { ok: true, to: c.email.to }); }
    if (seg[1] === "email" && seg[2] === "digest" && M === "POST") return send(res, 200, await sendDigest(ns, { force: true }));
    if (seg[1] === "sources" && seg[2] === "sync" && M === "POST") { const body = await readJson(req, config.maxJsonBody); return send(res, 200, await syncSources(ns, { only: Array.isArray(body.ids) ? body.ids : null })); }
    throw new HttpError(404, "not found");
  }

  /* ---------- scheduler ---------- */
  let running = false;
  /** One scheduler pass over every configured namespace (the server calls this every minute; tests call it directly). */
  async function tick(now = clock()) {
    if (running) return { skipped: true };
    running = true; const out = { reminders: 0, digests: 0, sources: 0 };
    try {
      for (const tok of config.tokens) {
        const ns = sha256(tok);
        let c; try { c = await load(ns); } catch { continue; }
        try {
          if (mailOn() && c.email.to && c.email.reminders) out.reminders += await sendReminders(ns, c, now);
          if (mailOn() && c.email.to && c.email.digest && c.email.lastDigest !== localDay(now) && `${pad(now.getHours())}:${pad(now.getMinutes())}` >= c.email.digestTime) { const r = await sendDigest(ns); if (r.sent) out.digests++; }
          if (c.sourcesAuto && c.sources.length && GX && (!c.lastSourceSync || now.getTime() - c.lastSourceSync >= c.sourcesAuto * 60000)) { await syncSources(ns); out.sources++; }
        } catch (e) {
          if (e && e.status === 409) continue; // encrypted namespace: nothing to read
          if (logger) logger.warn("integrations tick failed", { err: String(e && e.message || e).slice(0, 300) });
        }
      }
    } finally { running = false; }
    return out;
  }
  let timer = null;
  function start(intervalMs = 60000) { if (!timer) { timer = setInterval(() => { tick().catch(() => {}); }, intervalMs); timer.unref(); } }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  return { route, tick, start, stop, load, update, applyPatch, syncSources, sendDigest, view, digestOf, reminderTimes };
}

module.exports = { createIntegrations, digestOf, reminderTimes, SOURCE_TYPES };
