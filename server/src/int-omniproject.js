"use strict";
/**
 * OmniProject on the sync server (docs/integrations/omniproject.md). OmniProject (Apache-2.0) is a hub over other project
 * tools: Jira, ServiceNow, SAP, OpenProject and some 40 more. Connecting Trellis to it once reaches all of them.
 *
 *   - Task source: the source type "omniproject" (app lib/omniproject-source.js, vendored; run by src/integrations.js like the
 *     other sources). This module adds the connect / disconnect steps (checked against the hub, audited), the list of the
 *     hub's connectors and projects, and a refresh when the hub's webhook says something changed.
 *   - Notifications: reminders that come due are sent to the hub's notification ingest (POST /api/notifications/ingest,
 *     Bearer NOTIFY_INGEST_SECRET), whose routing rules pass them on to Slack, Teams, e-mail …. When the hub routed the
 *     reminder to no chat channel (or could not be reached), the account's own Slack incoming webhook (Settings →
 *     Automation, src/w10-int.js) posts it instead, unless Slack reminders are already on there.
 *   - Webhook: POST /omni/in/<secret> takes OmniProject's outbound webhook deliveries. Each must carry
 *     X-OmniProject-Signature: sha256=<hex HMAC-SHA256(body, subscription secret)> (compared in constant time), a
 *     deliveredAt within five minutes of now and a delivery id not seen before (no replays).
 *
 * "No second copy": OmniProject stores nothing itself, and Trellis keeps only what a task needs (id, title, status, due date,
 * a link and the tool's name). The hub's address and project filter live in the source (DATA_DIR/<ns>/integrations.json); the
 * API token, the ingest secret and the webhook secret are write-only (never returned by any API).
 *
 * Shapes from OmniProject's code: routes/notifications-stream.ts (ingest body and answer {delivered, dispatch[{route,
 * channel, audience}], severity}), lib/webhooks.ts + broker/contract.ts (OUTBOUND_HEADERS, SIGNATURE_SCHEME, OutboundEvent
 * {event, deliveredAt, deliveryId, data}, OUTBOUND_EVENT_NAMES), lib/api-token.ts (read-only API tokens).
 *
 * REST (full sync token): GET /v1/integrations/omniproject; POST|DELETE …/omniproject/connect; GET …/omniproject/catalogue;
 * PATCH …/omniproject (notify, webhookSecret); POST …/omniproject/notify/test; POST|DELETE …/omniproject/webhook;
 * POST …/omniproject/sync. Public: POST /omni/in/<secret>. Tests: test/qc-omniproject.test.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite, sha256 } = require("./store");
const { sealerFor, openFields, sealedText, SEALED_FILES } = require("./sealed-secrets"); // credentials sealed at rest
const { createNsRunner } = require("./ns-runner");
const { createSafeFetch, isUnreachable } = require("./safe-fetch");
const { safeJsonParse } = require("./security");
const T = require("./trellis");
const { reminderTimes: REMIND, openTask, originOf } = require("./integrations");
const { HttpError } = T;
let OMS = null;
try { OMS = require("../vendor/omniproject-source.js"); } catch { OMS = null; }

const TYPE = "omniproject";
const KIND_RE = /^[a-z][a-z0-9_.-]{0,99}$/;
const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:".]+(?:\.[^\s@<>(),;:".]+)+$/; // domain labels hold no ".", so the match is linear
const CHAT = new Set(["slack", "teams", "discord"]);
const REPLAY_MS = 5 * 60000, REFRESH_GAP_MS = 60000, MAX_BODY = 256 * 1024;
const DEFAULT = () => ({ notify: { on: false, secret: "", kind: "mention", target: "", fallbackSlack: true, sent: {}, lastError: null, lastAt: null, lastVia: null }, webhook: { secret: "", seen: {}, lastEvent: null, lastAt: null }, dirty: false, lastRefresh: 0 });
const { stamp: localIso } = require("../vendor/engine.js"); // local "YYYY-MM-DDTHH:MM"
const slackEsc = x => String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Whether an OmniProject webhook delivery is genuine: "sha256=" + hex HMAC-SHA256(secret, raw body), constant time. */
function verifySignature(secret, header, raw) {
  const sig = String(header || "");
  if (!secret || !/^sha256=[0-9a-f]{64}$/.test(sig)) return false;
  const want = Buffer.from("sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex"));
  return crypto.timingSafeEqual(want, Buffer.from(sig));
}

function createOmniProject({ store, service, config, clock = () => new Date(), logger = null, integrations, w10i = null, audit = () => {}, fetchImpl = null, lookup = null, reminderTimes = null }) {
  // The hub's address is the user's: every request goes through the SSRF-safe fetcher (TRELLIS_SYNC_SOURCE_ALLOW_HOSTS for a
  // hub on a private network, like the other task sources); no redirects are followed with the token. Slack goes through the
  // webhook fetcher's rules (TRELLIS_SYNC_HOOK_ALLOW_HOSTS), like src/w10-int.js.
  const omniFetch = fetchImpl || createSafeFetch({ allowHosts: config.sourceAllowHosts || [], allowEnv: "TRELLIS_SYNC_SOURCE_ALLOW_HOSTS", redirect: "manual", timeoutMs: 15000, maxBytes: 4 * 1024 * 1024, agent: "TrellisSync-omniproject", lookup: lookup || undefined }).fetch;
  const slackFetch = fetchImpl || createSafeFetch({ allowHosts: config.hookAllowHosts || [], allowEnv: "TRELLIS_SYNC_HOOK_ALLOW_HOSTS", redirect: "manual", timeoutMs: 10000, maxBytes: 256 * 1024, agent: "TrellisSync-Webhooks/1", lookup: lookup || undefined }).fetch;
  const file = ns => path.join(store.nsDir(ns), "omniproject.json");
  const sealer = sealerFor(config.dataDir || store.dataDir), SEALED = SEALED_FILES["omniproject.json"]; // secrets sealed at rest (src/sealed-secrets.js)
  async function load(ns) {
    try { const c = Object.assign(DEFAULT(), safeJsonParse(await fsp.readFile(file(ns), "utf8"))); c.notify = Object.assign(DEFAULT().notify, c.notify); c.webhook = Object.assign(DEFAULT().webhook, c.webhook); return openFields(c, ns, SEALED.paths, sealer, "omniproject.json"); }
    catch (e) { if (e.code !== "ENOENT") throw e; return DEFAULT(); }
  }
  const update = (ns, fn) => store.withLock("omni:" + ns, async () => { const c = await load(ns); const r = await fn(c); await atomicWrite(file(ns), sealedText(c, ns, SEALED.paths, sealer)); return r === undefined ? c : r; });
  const sourceOf = ic => (ic.sources || []).find(s => s.type === TYPE) || null;
  // a private address, a name that does not resolve and one that does not answer read alike (src/safe-fetch.js isUnreachable)
  const UNREACHABLE = "the OmniProject address could not be reached (a host on a private network needs TRELLIS_SYNC_SOURCE_ALLOW_HOSTS)";
  const failMsg = e => (isUnreachable(e) ? UNREACHABLE : `${(e && e.code) || "error"}: ${String((e && e.message) || "").slice(0, 200)}`);

  /** Public view: no token or secret, only whether one is saved. */
  async function view(ns) {
    const ic = await integrations.load(ns); const s = sourceOf(ic); const c = await load(ns);
    const hook = await store.listSecrets(ns, TYPE);
    return {
      available: !!OMS,
      source: s ? { id: s.id, baseUrl: s.baseUrl || null, user: s.user || null, projects: s.planId || "", includeUnassigned: !!s.includeUnassigned, writeBack: !!s.writeBack, projectName: s.projectName || null, hasToken: !!s.token, lastSync: s.lastSync || null, lastError: s.lastError || null } : null,
      notify: { on: !!c.notify.on, hasSecret: !!c.notify.secret, kind: c.notify.kind, target: c.notify.target || "", fallbackSlack: !!c.notify.fallbackSlack, lastError: c.notify.lastError, lastAt: c.notify.lastAt, lastVia: c.notify.lastVia },
      webhook: { address: hook.length ? { id: hook[0].id, createdAt: hook[0].createdAt } : null, hasSecret: !!c.webhook.secret, lastEvent: c.webhook.lastEvent, lastAt: c.webhook.lastAt },
    };
  }

  /* ---------- connect / catalogue ---------- */
  const GXH = { http: null };
  /** GX.http-compatible fetch helper (the vendored module's own GX is the server's integrations-extra.js). */
  function gx() { if (!GXH.http) { try { GXH.http = require("../vendor/integrations-extra.js").http; } catch { GXH.http = null; } } return GXH; }
  async function catalogueFor(src) {
    if (!OMS || !gx().http) throw new HttpError(501, "the OmniProject source needs vendor/omniproject-source.js (run npm run vendor)");
    try { return await OMS.catalogue(src, { fetch: omniFetch }); }
    catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(e && e.status === 401 ? 400 : 424, `OmniProject refused the request (${failMsg(e)})`); }
  }
  async function connect(ns, body) {
    if (!body || typeof body !== "object") throw new HttpError(400, "send a JSON object");
    const ic = await integrations.load(ns); const prev = sourceOf(ic) || {};
    const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim().replace(/\/+$/, "") : prev.baseUrl || "";
    if (!/^https?:\/\/[^\s/]+(\/\S*)?$/i.test(baseUrl) || baseUrl.length > 500) throw new HttpError(400, "baseUrl must be your OmniProject address (https://…)");
    // the stored token (and the ingest secret) go to the address they were given for: a new address needs them again
    const moved = !!prev.baseUrl && originOf(prev.baseUrl) !== originOf(baseUrl);
    const token = typeof body.token === "string" && body.token.trim() ? body.token.trim() : moved ? "" : prev.token || "";
    if (!token) throw new HttpError(400, "paste an OmniProject API token");
    if (token.length > 4096 || /\s/.test(token)) throw new HttpError(400, "that doesn't look like an API token");
    const user = typeof body.user === "string" ? body.user.trim().slice(0, 254) : prev.user || "";
    const includeUnassigned = "includeUnassigned" in body ? !!body.includeUnassigned : !!prev.includeUnassigned;
    if (!user && !includeUnassigned) throw new HttpError(400, "enter your e-mail address or name as it appears as assignee in OmniProject");
    const projects = typeof body.projects === "string" ? body.projects.split(",").map(x => x.trim()).filter(x => /^[\w.:@-]{1,120}$/.test(x)).slice(0, 50).join(",") : prev.planId || "";
    await integrations.checkSources([{ baseUrl }]);
    const cat = await catalogueFor({ baseUrl, token }); // proves the address and token work before anything is saved
    const mine = { id: prev.id || undefined, type: TYPE, baseUrl, token, user, planId: projects, includeUnassigned, writeBack: "writeBack" in body ? !!body.writeBack : !!prev.writeBack, label: "OmniProject", projectName: typeof body.projectName === "string" && body.projectName.trim() ? body.projectName.trim().slice(0, 120) : prev.projectName || "OmniProject" };
    await integrations.update(ns, cc => integrations.applyPatch(cc, { sources: cc.sources.filter(s => s.type !== TYPE).map(s => ({ id: s.id, type: s.type })).concat([mine]) }));
    if (moved) await update(ns, c => { c.notify.secret = ""; c.notify.on = false; });
    audit("integration.connect", { ns, target: "integration:" + TYPE, provider: TYPE, host: (() => { try { return new URL(baseUrl).host; } catch { return ""; } })(), replaced: !!prev.id || undefined });
    return Object.assign(await view(ns), { catalogue: cat });
  }
  async function disconnect(ns) {
    const ic = await integrations.load(ns); const had = !!sourceOf(ic);
    if (had) await integrations.update(ns, cc => integrations.applyPatch(cc, { sources: cc.sources.filter(s => s.type !== TYPE).map(s => ({ id: s.id, type: s.type })) }));
    await update(ns, c => { c.notify = DEFAULT().notify; c.webhook = DEFAULT().webhook; c.dirty = false; });
    await store.revokeSecret(ns, TYPE);
    audit("integration.disconnect", { ns, target: "integration:" + TYPE, provider: TYPE, result: had ? "ok" : "fail" });
    return view(ns);
  }
  async function catalogue(ns) {
    const s = sourceOf(await integrations.load(ns));
    if (!s || !s.token) throw new HttpError(400, "connect OmniProject first");
    return catalogueFor(s);
  }

  /* ---------- settings ---------- */
  function applyPatch(c, body) {
    if (!body || typeof body !== "object") throw new HttpError(400, "send a JSON object");
    const n = body.notify;
    if (n && typeof n === "object") {
      if ("secret" in n) { const v = String(n.secret || "").trim(); if (v.length > 1024 || /\s/.test(v)) throw new HttpError(400, "notify.secret must be OmniProject's NOTIFY_INGEST_SECRET"); c.notify.secret = v; }
      if ("kind" in n) { const v = String(n.kind || "").trim().toLowerCase(); if (!KIND_RE.test(v)) throw new HttpError(400, "notify.kind must be a notification kind, like mention or assignment"); c.notify.kind = v; }
      if ("target" in n) { const v = String(n.target || "").trim(); if (v && (!EMAIL_RE.test(v) || v.length > 254)) throw new HttpError(400, "notify.target must be an e-mail address"); c.notify.target = v; }
      if ("fallbackSlack" in n) c.notify.fallbackSlack = !!n.fallbackSlack;
      if ("on" in n) c.notify.on = !!n.on;
      if (c.notify.on && !c.notify.secret) throw new HttpError(400, "paste OmniProject's ingest secret before turning notifications on");
    }
    if ("webhookSecret" in body) { const v = String(body.webhookSecret || "").trim(); if (v.length > 512 || /\s/.test(v)) throw new HttpError(400, "webhookSecret must be the signing secret OmniProject showed for the webhook"); c.webhook.secret = v; }
    return c;
  }

  /* ---------- notifications ---------- */
  /** POST one notification to the hub's ingest. → {ok, chat, dispatch, error} */
  async function ingest(src, c, n) {
    const body = { notification: { id: n.id, kind: c.notify.kind || "mention", title: n.title.slice(0, 500), body: n.body ? n.body.slice(0, 2000) : null, projectId: n.projectId || null, issueId: n.issueId || null } };
    if (c.notify.target) body.target = { email: c.notify.target };
    try {
      const r = await omniFetch(`${src.baseUrl.replace(/\/+$/, "")}/api/notifications/ingest`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + c.notify.secret }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      const text = await r.text(); const j = (() => { try { return safeJsonParse(text); } catch { return null; } })();
      if (r.status < 200 || r.status >= 300) return { ok: false, chat: false, dispatch: [], error: `HTTP ${r.status}${j && j.error ? ": " + String(j.error).slice(0, 120) : ""}` };
      const dispatch = (j && Array.isArray(j.dispatch) ? j.dispatch : []).filter(d => d && typeof d.channel === "string").slice(0, 20).map(d => ({ route: String(d.route || "").slice(0, 80), channel: d.channel.slice(0, 40) }));
      return { ok: true, chat: dispatch.some(d => CHAT.has(d.channel)), dispatch, error: null };
    } catch (e) { return { ok: false, chat: false, dispatch: [], error: "OmniProject could not be reached" }; }
  }
  /** The account's own Slack webhook (src/w10-int.js), when it should stand in: none if absent or if it already posts reminders. */
  async function slackUrl(ns, forReminders) {
    if (!w10i) return "";
    try { const h = await w10i.load(ns); return h.slack && h.slack.url && !(forReminders && h.slack.reminders) ? h.slack.url : ""; } catch { return ""; }
  }
  async function slackPost(url, text) {
    try { const r = await slackFetch(url, { method: "POST", redirect: "manual", httpsOnly: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(10000) }); await r.text(); return r.status >= 200 && r.status < 300; }
    catch { return false; }
  }
  /** Send notifications [{id, title, body, projectId, issueId, slack}] through the hub, Slack standing in. → {sent, via, dispatch, error} */
  async function deliver(ns, src, c, list, { forReminders = true } = {}) {
    let viaHub = 0, viaSlack = 0, err = null, lastDispatch = [];
    const fallback = [];
    for (const n of list) {
      const r = await ingest(src, c, n); lastDispatch = r.dispatch;
      if (r.ok) viaHub++; else err = r.error;
      if (!r.chat && c.notify.fallbackSlack) fallback.push(n);
    }
    if (fallback.length) {
      const url = await slackUrl(ns, forReminders);
      if (url && await slackPost(url, fallback.map(n => n.slack).join("\n"))) viaSlack = fallback.length;
    }
    return { sent: viaHub + viaSlack, viaHub, viaSlack, via: viaHub && viaSlack ? "omniproject+slack" : viaHub ? "omniproject" : viaSlack ? "slack" : null, dispatch: lastDispatch, error: err };
  }
  const remind = reminderTimes || REMIND;
  /** Reminders that came due in the last two hours and weren't sent yet, through the hub (at most 10 per run). */
  async function notifyReminders(ns, c, now) {
    const src = sourceOf(await integrations.load(ns)); if (!src || !src.baseUrl) return 0;
    const { snapshot } = await service.getPlain(ns);
    const nowS = localIso(now), floor = localIso(new Date(now.getTime() - 2 * 3600000)); const due = [];
    for (const t of Object.values(snapshot.tasks || {})) if (openTask(t)) for (const r of remind(t)) if (r.at <= nowS && r.at > floor && !c.notify.sent[r.key]) due.push({ t, r });
    if (!due.length) return 0;
    due.sort((a, b) => a.r.at.localeCompare(b.r.at));
    const list = due.slice(0, 10).map(({ t, r }) => {
      const linked = t.ext && t.ext.system === TYPE && t.ext.ref ? t.ext.ref : null; // a task that came from OmniProject points back at its item
      const when = `${r.label} ${r.at.replace("T", " ")}`;
      return { id: "trellis-" + sha256(r.key).slice(0, 32), title: `${r.label === "Reminder" ? "Reminder" : r.label}: ${String(t.title || "").slice(0, 400)}`, body: `${when}${t.due ? ` (due ${String(t.due).replace("T", " ")})` : ""}`,
        projectId: linked && linked.projectId ? String(linked.projectId).slice(0, 200) : null, issueId: linked && linked.kind === "issue" ? String(linked.id).slice(0, 200) : null,
        slack: `*${slackEsc(when)}*: ${slackEsc(t.title)}${t.due ? ` (due ${slackEsc(String(t.due).replace("T", " "))})` : ""}`, key: r.key };
    });
    const res = await deliver(ns, src, c, list);
    await update(ns, cc => {
      const cutoff = now.getTime() - 3 * 864e5; for (const [k, v] of Object.entries(cc.notify.sent)) if (v < cutoff) delete cc.notify.sent[k];
      if (res.sent) for (const n of list) cc.notify.sent[n.key] = now.getTime(); // one attempt per reminder when anything got through
      cc.notify.lastError = res.error; cc.notify.lastAt = now.getTime(); cc.notify.lastVia = res.via;
    });
    return res.sent ? list.length : 0;
  }
  async function notifyTest(ns) {
    const src = sourceOf(await integrations.load(ns)); if (!src) throw new HttpError(400, "connect OmniProject first");
    const c = await load(ns); if (!c.notify.secret) throw new HttpError(400, "paste OmniProject's ingest secret first");
    const now = clock();
    const r = await deliver(ns, src, c, [{ id: "trellis-test-" + now.getTime(), title: "Test notification from Trellis", body: "Notifications from your Trellis Sync server reach OmniProject.", projectId: null, issueId: null, slack: "Test notification from Trellis (OmniProject routed it to no chat channel, so your Slack webhook posted it)." }], { forReminders: false });
    await update(ns, cc => { cc.notify.lastError = r.error; cc.notify.lastAt = now.getTime(); cc.notify.lastVia = r.via; });
    return { ok: !!r.sent, via: r.via, dispatch: r.dispatch, error: r.error };
  }

  /* ---------- webhook: refresh when the hub says something changed ---------- */
  const running = new Map(); // ns → Promise of the refresh in flight (tests await it)
  async function refresh(ns, now) {
    if (running.has(ns)) return running.get(ns);
    const p = (async () => {
      try {
        const s = sourceOf(await integrations.load(ns)); if (!s) return null;
        await update(ns, c => { c.dirty = false; c.lastRefresh = now.getTime(); });
        return await integrations.syncSources(ns, { only: [s.id] });
      } catch (e) { if (logger) logger.warn("omniproject refresh failed", { err: String(e && e.message || e).slice(0, 300) }); return null; }
      finally { running.delete(ns); }
    })();
    running.set(ns, p); return p;
  }
  /** One verified delivery: {event, deliveredAt, deliveryId, data}. A notification about work (or any with an item or project
   *  id) refreshes the source, at most once a minute; the rest marks it for the next scheduler pass. */
  async function onEvent(ns, ev, now) {
    const event = String(ev.event || "");
    const n = ev.data && ev.data.notification && typeof ev.data.notification === "object" ? ev.data.notification : null;
    const relevant = event === "notification" && !!n;
    let kick = false;
    await update(ns, c => {
      c.webhook.lastEvent = event.slice(0, 40); c.webhook.lastAt = now.getTime();
      if (relevant) { if (now.getTime() - (c.lastRefresh || 0) >= REFRESH_GAP_MS) kick = true; else c.dirty = true; }
    });
    if (kick) refresh(ns, now); // not awaited: OmniProject waits 8 s at most for the answer
    return { ok: true, event, refresh: kick ? "now" : relevant ? "soon" : "no" };
  }
  async function publicRoute(req, res, p, { send, readBody, secretNs, throttled, authFailed }) {
    const m = /^\/omni\/in\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p);
    if (!m) return false;
    if (throttled()) { send(res, 429, { error: "too many requests" }); return true; }
    const ns = await secretNs(m[1], TYPE);
    if (!ns) { authFailed(); send(res, 404, { error: "not found" }); return true; }
    if (req.method !== "POST") { send(res, 405, { error: "POST only" }, { Allow: "POST" }); return true; }
    const raw = await readBody(req, MAX_BODY);
    const c = await load(ns);
    if (!verifySignature(c.webhook.secret, req.headers["x-omniproject-signature"], raw)) { authFailed(); send(res, 401, { error: "invalid OmniProject signature" }); return true; }
    let ev; try { ev = safeJsonParse(raw.toString("utf8")); } catch { send(res, 400, { error: "invalid JSON" }); return true; }
    const now = clock();
    const at = Date.parse(String((ev && ev.deliveredAt) || ""));
    const id = String((ev && ev.deliveryId) || req.headers["x-omniproject-delivery"] || "");
    if (!ev || !Number.isFinite(at) || Math.abs(now.getTime() - at) > REPLAY_MS || !/^[\w-]{8,100}$/.test(id)) { send(res, 400, { error: "stale or malformed delivery" }); return true; }
    const fresh = await update(ns, cc => { const cut = now.getTime() - 2 * REPLAY_MS; for (const [k, v] of Object.entries(cc.webhook.seen)) if (v < cut) delete cc.webhook.seen[k]; if (cc.webhook.seen[id]) return false; cc.webhook.seen[id] = now.getTime(); const ks = Object.keys(cc.webhook.seen); if (ks.length > 500) delete cc.webhook.seen[ks[0]]; return true; });
    if (!fresh) { send(res, 200, { ok: true, replayed: true }); return true; }
    send(res, 200, await onEvent(ns, ev, now));
    return true;
  }

  /* ---------- REST: /v1/integrations/omniproject ---------- */
  async function route(req, res, { seg, M, ns, readJson, send, base }) {
    const sub = seg[2] || "";
    if (!sub) {
      if (M === "GET") return send(res, 200, await view(ns));
      if (M === "PATCH" || M === "PUT") {
        const body = await readJson(req, config.maxJsonBody);
        const before = await load(ns);
        const c = await update(ns, cc => applyPatch(cc, body));
        if (before.notify.on !== c.notify.on) audit(c.notify.on ? "integration.connect" : "integration.disconnect", { ns, target: "integration:omniproject-notify", provider: "omniproject-notify" });
        return send(res, 200, await view(ns));
      }
      throw new HttpError(405, "method not allowed");
    }
    if (sub === "connect" && (M === "POST" || M === "PUT")) return send(res, 200, await connect(ns, await readJson(req, config.maxJsonBody)));
    if (sub === "connect" && M === "DELETE") return send(res, 200, await disconnect(ns));
    if (sub === "catalogue" && M === "GET") return send(res, 200, await catalogue(ns));
    if (sub === "notify" && seg[3] === "test" && M === "POST") return send(res, 200, await notifyTest(ns));
    if (sub === "sync" && M === "POST") { const s = sourceOf(await integrations.load(ns)); if (!s) throw new HttpError(400, "connect OmniProject first"); return send(res, 200, await integrations.syncSources(ns, { only: [s.id] })); }
    if (sub === "webhook" && M === "POST") {
      if (!sourceOf(await integrations.load(ns))) throw new HttpError(400, "connect OmniProject first");
      const { secret, entry } = await store.createSecret(ns, TYPE, { replace: true, prefix: "tomni_" });
      return send(res, 201, { url: `${base}/omni/in/${secret}`, createdAt: entry.createdAt });
    }
    if (sub === "webhook" && M === "DELETE") { const n = await store.revokeSecret(ns, TYPE); await update(ns, c => { c.webhook = DEFAULT().webhook; }); return send(res, 200, { ok: true, revoked: n }); }
    throw new HttpError(404, "not found");
  }

  /* ---------- scheduler ---------- */
  const runner = createNsRunner({ concurrency: config.schedulerConcurrency || 8, budgetMs: config.schedulerBudgetMs || 120000, logger, name: "omniproject" }); // each library on its own
  async function tick(now = clock()) {
    const out = { notified: 0, refreshed: 0 };
    {
      await runner.run(config.tokenHashes || config.tokens.map(sha256), async ns => {
        let c; try { c = await load(ns); } catch { return; }
        try {
          if (c.notify.on && c.notify.secret) out.notified += await notifyReminders(ns, c, now);
          if (c.dirty && now.getTime() - (c.lastRefresh || 0) >= REFRESH_GAP_MS) { await refresh(ns, now); out.refreshed++; }
        } catch (e) {
          if (e && e.status === 409) return; // encrypted namespace: nothing to read
          if (logger) logger.warn("omniproject tick failed", { err: String(e && e.message || e).slice(0, 300) });
        }
      });
    }
    return out;
  }
  let timer = null;
  function start(intervalMs = 60000) { if (!timer) { timer = setInterval(() => { tick().catch(() => {}); }, intervalMs); timer.unref(); } }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  const idle = async () => { await Promise.all([...running.values()]); };

  return { route, publicRoute, tick, start, stop, load, view, connect, disconnect, catalogue, notifyTest, applyPatch, idle, verifySignature };
}

module.exports = { createOmniProject, verifySignature };
