"use strict";
/**
 * Per-account integrations on the sync server:
 *   - E-mail reminders and a daily digest of overdue / due-today tasks (Vikunja-style), sent over SMTP (src/smtp.js).
 *   - Task sources fetched server-side: GitHub / GitLab issues and Microsoft To Do, Outlook flagged mail and Planner
 *     (the claude.ai page can't reach those hosts; the PWA and desktop apps can call them directly).
 * Settings live in DATA_DIR/<ns>/integrations.json (tokens are stored there and never returned by the API).
 * The source logic (fetch, normalise, plan) is the app's own js/integrations/sources.js, vendored as vendor/sources.js.
 * The parts every integration module shares (route, state file, scheduler, outgoing request profiles, public routes)
 * are written down in server/README.md "Adding an integration".
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite, sha256 } = require("./store");
const { sealerFor, openFields, sealedText, SEALED_FILES } = require("./sealed-secrets"); // credentials sealed at rest
const { sendMail } = require("./smtp");
const { isBlocked, isUnknownName } = require("./safe-fetch");
const { sourceFetch } = require("./fetch-profiles");
const { createNsJob } = require("./ns-jobs");
const { safeJsonParse } = require("./security");
const UNREACHABLE = "the source could not be reached (a host on a private network needs TRELLIS_SYNC_SOURCE_ALLOW_HOSTS)";
const { inertImages, mergeInert } = require("./email-in");
const T = require("./trellis");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)
const { HttpError } = T;
let Sources = null;
try { Sources = require("../vendor/sources.js"); } catch { Sources = null; }
// wave 10 (SP-D07): Jira Cloud, OpenProject, Azure DevOps, Linear, Gitea and Redmine runners (vendor/tracker-sources.js; Gitea /
// Redmine normalizers from vendor/issue-sources.js)
let W10I_SOURCES = [];
let TPL = null; // vendor/tracker-sources.js applyTemplates / parse helpers: per-source title / project templates and label map
try { if (Sources) { const W5B = (() => { try { return require("../vendor/issue-sources.js"); } catch { return null; } })(); TPL = require("../vendor/tracker-sources.js"); W10I_SOURCES = TPL.installSources(Sources, W5B); } } catch { W10I_SOURCES = []; }
// wave 12: ClickUp, Trello, Nextcloud Deck (vendor/issue-sources-more.js)
try { if (Sources) W10I_SOURCES = W10I_SOURCES.concat(require("../vendor/issue-sources-more.js").installSources(Sources)); } catch { /* not vendored */ }
// Bugwarrior's documented trackers: YouTrack, Bugzilla, Pagure, Taiga, Phabricator, Todoist, Kanboard, Shortcut, Trac (vendor/bw-sources.js)
try { if (Sources) W10I_SOURCES = W10I_SOURCES.concat(require("../vendor/bw-sources.js").installSources(Sources)); } catch { /* not vendored */ }
// OmniProject, the hub over Jira, ServiceNow, SAP … (vendor/omniproject-source.js; extras in src/int-omniproject.js)
try { if (Sources) W10I_SOURCES = W10I_SOURCES.concat(require("../vendor/omniproject-source.js").installSources(Sources)); } catch { /* not vendored */ }

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The scheme, host and port a URL names ("" for none or a malformed one): a stored secret goes to one destination only. */
const originOf = u => { try { return u ? new URL(String(u).trim()).origin.toLowerCase() : ""; } catch { return "?"; } };
const addrKey = a => String(a || "").trim().toLowerCase(); // an e-mail address as compared for confirmation
const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:".]+(?:\.[^\s@<>(),;:".]+)+$/; // domain labels split on dots: no overlapping runs to backtrack over
const SOURCE_TYPES = ["github", "gitlab", "mstodo", "outlookMail", "planner"].concat(W10I_SOURCES);
const { pad, ymd: localDay, stamp: localIso } = T.Engine; // local wall-clock "YYYY-MM-DD" and "YYYY-MM-DDTHH:MM", as the app writes them
const toDate = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), s.length > 10 ? +s.slice(11, 13) : 0, s.length > 10 ? +s.slice(14, 16) : 0);

const FOLLOW_EVENTS = ["state", "prop", "comment", "mention", "assign"];
/** Which notification event an activity entry is (the app's Settings → Notifications switches). */
const eventOf = field => (field === "state" || field === "status" ? "state" : field === "assignee" || field === "assignees" ? "assign" : field === "comment" || field === "comments" ? "comment" : field === "mention" ? "mention" : "prop");
/** Changes to followed (subscribed) items since `since`, by item: [{t, changes: [{field, to}]}] for the chosen events. */
/** Changes to followed items since `since`, by event. Your own edits (activity `by: "you"`, written by your devices) are left
    out unless includeOwn (email.followMine): the mail is about what others changed (round-3 audit fix, FULL-PLANE bug 7). */
function followChanges(snapshot, since, events, includeOwn = false) {
  const out = [];
  for (const t of Object.values((snapshot && snapshot.tasks) || {})) {
    if (!t || !t.subscribed || t.deletedAt) continue;
    const ch = (Array.isArray(t.activity) ? t.activity : []).filter(a => a && a.at > since && events.includes(eventOf(a.field)) && (includeOwn || a.by !== "you"));
    if (ch.length) out.push({ t, changes: ch.slice(-8) });
  }
  return out.sort((a, b) => b.changes[b.changes.length - 1].at - a.changes[a.changes.length - 1].at);
}
const DEFAULT = () => ({ email: { to: "", reminders: false, digest: false, digestTime: "08:00", lastDigest: null, sent: {}, follow: false, followEvents: FOLLOW_EVENTS.slice(), followMine: false, lastFollow: 0 }, sources: [], sourcesAuto: 0, lastSourceSync: null, lastSourceResult: null });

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
  // A timed planned date (the Todoist "date", e.g. "tomorrow at 7am" in the Todoist quick-add style) reminds at that time,
  // like Todoist's automatic reminder, unless the task's reminder mode says otherwise.
  const mode = t.remindMode || "default";
  if (typeof t.planned === "string" && t.planned.length > 10 && !["skip", "start", "due"].includes(mode) && !(typeof t.due === "string" && t.due.slice(0, 16) === t.planned.slice(0, 16)))
    out.push({ key: `${t.id}|planned|${t.planned.slice(0, 16)}`, at: t.planned.slice(0, 16), label: "Planned" });
  return out;
}
const openTask = t => t && !t.deletedAt && !t.cancelled && !["done", "archived", "reference"].includes(t.status);

/** The date that puts a task in the digest: its deadline (`due`), else its planned date (the Todoist/Things "date").
 *  {at, kind: "due"|"planned"} or null. */
function digestDate(t) {
  if (typeof t.due === "string" && t.due.length >= 10) return { at: t.due, kind: "due" };
  if (typeof t.planned === "string" && t.planned.length >= 10) return { at: t.planned, kind: "planned" };
  return null;
}
/** Overdue and due-today tasks. Deadlines (`due`) past today are overdue. A planned date (no deadline) on or before today
 *  lists the task under today, as the app's Today does; a past planned date counts as overdue when the user treats past
 *  planned dates as overdue (settings.plannedOverdue, or unset in the Todoist quick-add style, like the app). */
function digestOf(snapshot, now) {
  const today = localDay(now);
  const projects = snapshot.projects || {}; const st = snapshot.settings || {};
  const plannedOver = st.plannedOverdue == null ? st.quickAddMode === "todoist" : !!st.plannedOverdue;
  const live = Object.values(snapshot.tasks || {}).filter(openTask).filter(t => !(t.projectId && projects[t.projectId] && (projects[t.projectId].deletedAt || ["someday", "waiting", "archived"].includes(projects[t.projectId].status))));
  const dated = live.map(t => ({ t, d: digestDate(t) })).filter(x => x.d).sort((a, b) => a.d.at.localeCompare(b.d.at) || (b.t.priority || 0) - (a.t.priority || 0));
  const overdue = [], due = [];
  for (const { t, d } of dated) {
    const day = d.at.slice(0, 10);
    if (day < today && (d.kind === "due" || plannedOver)) overdue.push(t);
    else if (day === today || (day < today && d.kind === "planned")) due.push(t);
  }
  return { overdue, today: due };
}
function digestText(d, snapshot, publicUrl) {
  const pn = t => (t.projectId && snapshot.projects && snapshot.projects[t.projectId] ? ` [${snapshot.projects[t.projectId].name}]` : "");
  const line = t => { const d = digestDate(t); return `  - ${t.title}${pn(t)} (${d.kind === "due" ? "due" : "planned"} ${d.at.replace("T", " ")})`; };
  const parts = [];
  if (d.overdue.length) parts.push(`Overdue (${d.overdue.length}):`, ...d.overdue.slice(0, 50).map(line), d.overdue.length > 50 ? `  … and ${d.overdue.length - 50} more` : "", "");
  if (d.today.length) parts.push(`Due today (${d.today.length}):`, ...d.today.slice(0, 50).map(line), "");
  parts.push(publicUrl ? `Open Trellis: ${publicUrl}/` : "", "You get this e-mail because the daily digest is on for your Trellis sync account. Turn it off in Trellis (Settings → Integrations) or with PATCH /v1/integrations.");
  return parts.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n");
}

/* ---------------- changes of the settings (applyPatch) ---------------- */
/* Each e-mail setting a change may name: (the stored settings, the value sent, the clock). In the order they are checked. */
const EMAIL_SETTERS = {
  to(email, v) {
    if (v !== "" && (typeof v !== "string" || !EMAIL_RE.test(v.trim()) || v.length > 254)) throw new HttpError(400, "email.to must be an e-mail address");
    const to = String(v).trim();
    if (addrKey(to) !== addrKey(email.to)) { delete email.verifiedTo; delete email.verify; } // a new address is confirmed anew
    email.to = to;
  },
  reminders(email, v) { email.reminders = !!v; },
  digest(email, v) { email.digest = !!v; },
  digestTime(email, v) { if (!TIME_RE.test(String(v))) throw new HttpError(400, "email.digestTime must be HH:MM"); email.digestTime = v; },
  follow(email, v, clock) { if (v && !email.follow) email.lastFollow = clock().getTime(); email.follow = !!v; }, // news from now on, not the history
  followMine(email, v) { email.followMine = !!v; },
  followEvents(email, v) {
    if (!Array.isArray(v) || v.some(x => !FOLLOW_EVENTS.includes(x))) throw new HttpError(400, `followEvents must list ${FOLLOW_EVENTS.join(", ")}`);
    email.followEvents = [...new Set(v)];
  },
};
function patchEmail(email, change, clock) {
  for (const [k, set] of Object.entries(EMAIL_SETTERS)) if (k in change) set(email, change[k], clock);
  if ((email.reminders || email.digest || email.follow) && !email.to) throw new HttpError(400, "set email.to before turning on e-mail");
}
/** Minutes between automatic pulls: 0 (off) or at least 5. */
function autoMinutes(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1440) throw new HttpError(400, "sourcesAuto is minutes between 0 and 1440");
  return n && n < 5 ? 5 : n;
}
/** A label map as stored: at most 50 {label, to} rows whose target reads (vendor/tracker-sources.js labelTarget). */
const labelMapOf = list => list.filter(x => x && typeof x.label === "string" && typeof x.to === "string" && x.label.trim() && (!TPL || TPL.labelTarget(x.to))).slice(0, 50).map(x => ({ label: x.label.trim().slice(0, 100), to: x.to.trim().slice(0, 200) }));
/** One changed source: what s sends, cut to length, over what prev (the stored source, or {}) has. */
function patchedSource(s, prev) {
  const auth = "auth" in s ? (s.auth === "workspace" ? "workspace" : "") : prev.auth || "";
  // a workspace source uses the server's Microsoft 365 connection: its requests go to the provider's own API host only
  const baseUrl = auth === "workspace" ? "" : s.baseUrl ? String(s.baseUrl).trim() : (prev.baseUrl || "");
  if (baseUrl && !/^https?:\/\/[^\s]+$/i.test(baseUrl)) throw new HttpError(400, "baseUrl must be an http(s) URL");
  // a stored token (write-only) is kept only while the source keeps its destination: another host or type needs it again
  const keep = !!prev.id && prev.type === s.type && originOf(prev.baseUrl) === originOf(baseUrl);
  const filled = (k, max, none = "") => (s[k] ? String(s[k]).slice(0, max) : prev[k] || none); // an empty value keeps the stored one
  const text = (k, max) => (typeof s[k] === "string" ? s[k].slice(0, max) : prev[k] || ""); // an empty one clears it
  const trimmed = (k, max) => (typeof s[k] === "string" ? s[k].trim().slice(0, max) : prev[k] || "");
  const flag = k => (k in s ? !!s[k] : !!prev[k]);
  const secret = (k, clean) => (typeof s[k] === "string" && s[k] ? clean(s[k]) : keep ? prev[k] || "" : "");
  return {
    id: prev.id || (typeof s.id === "string" && /^[\w-]{1,40}$/.test(s.id) ? s.id : crypto.randomUUID()), type: s.type, label: filled("label", 80, null), baseUrl,
    projectName: filled("projectName", 120), user: trimmed("user", 254), writeBack: flag("writeBack"),
    planId: text("planId", 200), bucketId: text("bucketId", 200), includeUnassigned: flag("includeUnassigned"),
    titleTpl: trimmed("titleTpl", 300), projectTpl: trimmed("projectTpl", 200), labelMap: Array.isArray(s.labelMap) ? labelMapOf(s.labelMap) : prev.labelMap || [],
    token: secret("token", v => v.trim().slice(0, 4096)), refreshToken: secret("refreshToken", v => v.slice(0, 8192)),
    auth, // wave Q: "workspace" = use the server's Microsoft 365 connection
    clientId: filled("clientId", 200), tenant: filled("tenant", 200), expiresAt: prev.expiresAt || null,
    lastSync: prev.lastSync || null, lastError: null,
  };
}
/** The list of sources after a change: list replaces stored, each source keeping what the change leaves out. */
function patchedSources(stored, list) {
  if (list.length > 20) throw new HttpError(400, "at most 20 sources");
  return list.map(s => {
    if (!s || !SOURCE_TYPES.includes(s.type)) throw new HttpError(400, `source type must be one of ${SOURCE_TYPES.join(", ")}`);
    return patchedSource(s, stored.find(x => x.id && x.id === s.id) || {});
  });
}

function createIntegrations({ store, service, config, clock = () => new Date(), fetchImpl = null, logger = null, smtp = null, lookup = null, notify = null, bus = null }) { // notify: GOV.UK Notify as the mailer (src/int-gov-notify.js)
  // Task-source requests (the base URL is the user's: a self-hosted Jira, Gitea, GitLab …) go through the SSRF-safe
  // fetcher (src/safe-fetch.js): every request resolves and checks the host, pins the connection to the checked address
  // and re-checks each redirect hop. TRELLIS_SYNC_SOURCE_ALLOW_HOSTS lists trackers an operator allows on a private
  // network. fetchImpl is a test seam only (the app passes none).
  const safe = sourceFetch(config, lookup);
  // a host that resolves into a private range and one that does not resolve fail alike (UNREACHABLE)
  fetchImpl = fetchImpl || ((u, init) => safe.fetch(u, init).catch(e => { throw isBlocked(e) || isUnknownName(e) ? Object.assign(new TypeError(UNREACHABLE), { code: "unreachable" }) : e; }));
  let tokenProvider = null; // wave Q: (ns, sourceType) → a Microsoft 365 access token from src/int-ws.js, for sources with auth "workspace"
  /** Check the base URLs of sources about to be saved → throws HttpError(400). safe.checkSaved: the syntax, and addresses
   *  on a private network (or localhost) refused; a host name is not looked up here but on each call, and a call to a name
   *  that resolves into a private range fails like one that does not resolve (fetchImpl). */
  async function checkSources(list) {
    for (const s of Array.isArray(list) ? list : []) {
      const raw = s && s.baseUrl ? String(s.baseUrl).trim() : "";
      if (!raw) continue;
      try { safe.checkSaved(raw, { what: "baseUrl" }); }
      catch (e) { throw new HttpError(400, isBlocked(e) && !e.unlisted ? "the source's baseUrl is on a private network (allow it with TRELLIS_SYNC_SOURCE_ALLOW_HOSTS)" : e.message); }
    }
  }

  const file = ns => path.join(store.nsDir(ns), "integrations.json");
  const sealer = sealerFor(config.dataDir || store.dataDir), SEALED = SEALED_FILES["integrations.json"]; // source tokens sealed at rest (src/sealed-secrets.js)
  async function load(ns) {
    try { return openFields(Object.assign(DEFAULT(), JSON.parse(await fsp.readFile(file(ns), "utf8"))), ns, SEALED.paths, sealer, "integrations.json"); }
    catch (e) { if (e.code !== "ENOENT") throw e; return DEFAULT(); }
  }
  const update = (ns, fn) => store.withLock(lockKey(SEALED.lock, ns), async () => { const c = await load(ns); const r = await fn(c); await atomicWrite(file(ns), sealedText(c, ns, SEALED.paths, sealer)); return r === undefined ? c : r; });

  /** Mapped label properties on a new task: its project's property of that name (a choice by its option's name). */
  function setProps(s, t, props) {
    const p = s.projects && s.projects[t.projectId]; if (!p || !Array.isArray(p.fields)) return;
    const cf = Object.assign({}, t.cf); let k = 0;
    for (const [name, v] of Object.entries(props)) {
      const f = p.fields.find(x => String(x.name || "").toLowerCase() === String(name).toLowerCase()); if (!f) continue;
      if (f.type === "select") { const o = (f.options || []).find(x => String(x.name || "").toLowerCase() === String(v).toLowerCase()); if (!o) continue; cf[f.id] = o.id; }
      else if (f.type === "number") { if (!isFinite(+v)) continue; cf[f.id] = +v; }
      else cf[f.id] = String(v);
      k++;
    }
    if (k) t.cf = cf; // a task made in this write
  }
  /** Public view: tokens are never returned. */
  function view(c, verified = c.email.verifiedTo === addrKey(c.email.to) && !!c.email.to) {
    const v = c.email.verify;
    return {
      smtpConfigured: mailOn(),
      email: { to: c.email.to, verified: !!verified, verifyPending: !verified && !!(v && v.hash && v.exp > clock().getTime()), reminders: !!c.email.reminders, digest: !!c.email.digest, digestTime: c.email.digestTime, lastDigest: c.email.lastDigest || null, follow: !!c.email.follow, followEvents: Array.isArray(c.email.followEvents) ? c.email.followEvents : FOLLOW_EVENTS.slice(), followMine: !!c.email.followMine, lastFollow: c.email.lastFollow || 0 },
      sources: c.sources.map(s => ({ id: s.id, type: s.type, label: s.label || null, baseUrl: s.baseUrl || null, projectName: s.projectName || null, user: s.user || null, writeBack: !!s.writeBack, planId: s.planId || null, bucketId: s.bucketId || null, includeUnassigned: !!s.includeUnassigned, titleTpl: s.titleTpl || "", projectTpl: s.projectTpl || "", labelMap: s.labelMap || [], hasToken: !!(s.token || s.refreshToken || s.auth === "workspace"), auth: s.auth || null, lastSync: s.lastSync || null, lastError: s.lastError || null })),
      sourcesAuto: c.sourcesAuto || 0, lastSourceSync: c.lastSourceSync || null, lastSourceResult: c.lastSourceResult || null, sourceTypes: SOURCE_TYPES, sourcesAvailable: !!Sources,
    };
  }
  /** Apply a change of the settings ({email, sources, sourcesAuto}, each optional) to c; HttpError 400 for a bad one. */
  function applyPatch(c, body) {
    if (!body || typeof body !== "object") throw new HttpError(400, "send a JSON object");
    if (body.email) patchEmail(c.email, body.email, clock);
    if ("sourcesAuto" in body) c.sourcesAuto = autoMinutes(body.sourcesAuto);
    if (Array.isArray(body.sources)) c.sources = patchedSources(c.sources, body.sources);
    return c;
  }

  /* ---------- e-mail ---------- */
  const mailOn = () => !!(smtp && smtp.host) || !!(notify && notify.emailOn());
  /* Mail goes out as a trellis.job.email job on the message bus when src/app.js passes one (src/bus/index.js): with
     TRELLIS_BUS=memory (the default) app.js's handler sends it right here and a failure comes back to the caller as before
     (the reminder is not marked sent and is tried on the next tick); with a broker it is queued and the bus retries it.
     The test mail (direct) always goes out from here, so its error reaches the person who asked for it. */
  const mailReady = () => { if (!mailOn()) throw new HttpError(501, "e-mail isn't configured on this server: set TRELLIS_SYNC_SMTP_HOST (see README)"); };
  async function mail(to, subject, text, kind = "", { direct = false } = {}) {
    mailReady();
    if (bus && !direct) return bus.job("trellis.job.email", { to: String(to), subject: String(subject), text: String(text), kind: String(kind || "").slice(0, 64) });
    if (notify && notify.emailOn()) return notify.sendEmail(to, subject, text, kind);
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
      await mustOwn(ns, c);
      if (force) { mailReady(); await onDemand(ns, c.email.to); }
      const subject = n ? `Trellis: ${d.overdue.length ? `${d.overdue.length} overdue` : ""}${d.overdue.length && d.today.length ? ", " : ""}${d.today.length ? `${d.today.length} due today` : ""}` : "Trellis: nothing overdue";
      await mail(c.email.to, subject, n ? digestText(d, snapshot, config.publicUrl) : "Nothing is overdue or due today.", "digest");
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

  /** E-mail about followed items that changed (batched: at most one message every 15 minutes). */
  async function sendFollow(ns, c, now) {
    const since = c.email.lastFollow || now.getTime(); const events = Array.isArray(c.email.followEvents) ? c.email.followEvents : FOLLOW_EVENTS;
    const { snapshot } = await service.getPlain(ns);
    const list = followChanges(snapshot, since, events, !!c.email.followMine);
    if (list.length) {
      const subject = list.length === 1 ? `Trellis: ${list[0].t.title} changed` : `Trellis: ${list.length} items you follow changed`;
      const text = list.map(({ t, changes }) => `${t.title}\n` + changes.map(a => `    ${a.field}${a.to != null && typeof a.to !== "object" ? ": " + String(a.to).slice(0, 120) : ""}`).join("\n")).join("\n\n")
        + "\n\nYou get these e-mails because you follow these items and e-mail notifications are on for your Trellis sync account.";
      await mail(c.email.to, subject, text);
    }
    await update(ns, cc => { cc.email.lastFollow = now.getTime(); });
    return list.length;
  }

  /* ---------- task sources ---------- */
  const SOURCE_CHUNK = 400, SOURCE_ROUNDS = 100; // round 3 (bug 5): task changes per write of a pull (below the hook's 500 per request); writes per pull
  async function syncSources(ns, { only = null } = {}) {
    if (!Sources) throw new HttpError(501, "task sources need vendor/sources.js (run npm run vendor)");
    if (!fetchImpl) throw new HttpError(501, "this Node build has no fetch");
    const c = await load(ns);
    const list = c.sources.filter(s => !only || only.includes(s.id));
    const now = clock(); const results = [];
    for (const src of list) {
      const def = Sources.SOURCES[src.type];
      const res = { id: src.id, type: src.type, created: 0, updated: 0, completed: 0, reopened: 0, closedRemote: 0, reopenedRemote: 0, unchanged: 0, conflicts: 0, error: null };
      try {
        const wsTok = src.auth === "workspace" && tokenProvider ? await tokenProvider(ns, src.type) : null; // wave Q: the server's Microsoft 365 connection (src/int-ws.js); not stored here
        if (!wsTok && !src.token && !src.refreshToken) throw { code: "needs_reauth", message: "no token saved for this source" };
        // the workspace token goes to Microsoft Graph (TRELLIS_SYNC_MS_GRAPH_URL) only, never to a base URL a source names
        const p = Object.assign({}, src, wsTok ? { token: wsTok, refreshToken: "", baseUrl: "", graphBase: config.msGraphUrl || "https://graph.microsoft.com/v1.0" } : {});
        const o = { fetch: fetchImpl, onTokens: tok => { src.token = tok.accessToken; src.refreshToken = tok.refreshToken || src.refreshToken; src.expiresAt = tok.expiresAt || null; } };
        // remote notes are stored inert for every source, two-way ones too (Microsoft To Do), and only from here (planSource's
        // create fields and update patches take notes from these items as they are): planSource compares and writes back
        // the inert text, with the remote's own text as raw, and mergeInert puts its image markup back into an edited note
        const fetched = await def.fetch(p, o);
        const items = (TPL && TPL.applyTemplates && !def.update && !def.graph ? TPL.applyTemplates(fetched, src) : fetched).map(it => (it && it.notes ? Object.assign({}, it, { notes: inertImages(it.notes).slice(0, 4000), raw: it.notes }) : it));
        const rawOf = new Map(items.filter(it => it && it.raw != null && it.raw !== it.notes).map(it => [String(it.key), it]));
        const writeBacks = []; const wbSeen = new Set();
        /* Round 3 (bug 5): a pull commits in writes of at most SOURCE_CHUNK task changes, each checked by the before-write
           hook on its own (one request may change at most 500 tasks while a hook is set), so a first pull of thousands of
           items completes. Each write plans again from the stored state, so what an earlier write stored is unchanged
           for the next one; a refused write stops the pull there (what was stored before stays). */
        let applied = SOURCE_CHUNK, rounds = 0, first = true;
        while (applied >= SOURCE_CHUNK && rounds++ < SOURCE_ROUNDS) { applied = 0;
        await service.mutate(ns, (s, n) => {
          const projectIds = new Map();
          // the source's project, or the one its project template names for an item (item.tplProject), made on first use
          const findProject = (named = null) => {
            const projectName = named || src.projectName || def.label; const k = projectName.toLowerCase();
            if (projectIds.has(k)) return projectIds.get(k);
            const ex = Object.values(s.projects || {}).find(x => !x.deletedAt && x.status !== "archived" && String(x.name).toLowerCase() === k);
            const id = (ex || T.createProject(s, { name: projectName }, n)).id; projectIds.set(k, id); return id;
          };
          const dpush = typeof def.pushFor === "function" ? def.pushFor(src) : def.push; // Planner: fully two-way once a default plan is set
          const pushOn = !!(src.writeBack && dpush); // two-way sources (Microsoft To Do, Planner)
          // a note still stored as the remote's raw text (from before notes were made inert, or a two-way source then) is made
          // inert now, unless it was edited here since the last sync
          if (first) for (const t of Object.values(s.tasks || {})) {
            const it = t && !t.deletedAt && t.ext && t.ext.system === def.system && rawOf.get(String(t.ext.id));
            if (it && t.notes === it.raw && (t.updatedAt || 0) <= (t.ext.syncedAt || 0)) { T.patchTask(s, t.id, { notes: it.notes }, n); t.ext = Object.assign({}, t.ext, { syncedAt: n.getTime() + 1 }); }
          }
          const plan = Sources.planSource(items, Object.values(s.tasks || {}), { system: def.system, now: n.getTime(), writeBack: src.writeBack, sourceId: src.id, push: pushOn ? dpush : false, projectId: pushOn && dpush === true ? findProject() : null, restore: mergeInert });
          if (first) { res.unchanged = plan.unchanged; res.conflicts = plan.conflicts; first = false; }
          for (const op of plan.ops) {
            const t = op.id && s.tasks[op.id];
            const local = ["create", "update", "complete", "reopen"].includes(op.type);
            if (local && applied >= SOURCE_CHUNK) continue; // the next write takes it
            if (local) applied++;
            if (op.type === "create") {
              const f = Object.assign({}, op.fields); const done = f.status === "done"; delete f.status;
              const nt = T.createTask(s, Object.assign(f, { projectId: findProject(op.item.tplProject), status: "next" }), n, { explicitStatus: true, by: def.system });
              if (op.item.props) setProps(s, nt, op.item.props);
              nt.ext = op.ext; if (done) T.completeTask(s, nt.id, n); res.created++;
            } else if (op.type === "update" && t) {
              if (Object.keys(op.patch).length) { T.patchTask(s, t.id, op.patch, n); res.updated++; }
              t.ext = Object.assign({}, t.ext, op.ext, { syncedAt: n.getTime() + 1 });
            } else if (op.type === "complete" && t) { T.completeTask(s, t.id, n); t.ext = Object.assign({}, t.ext, op.ext, { syncedAt: n.getTime() + 1 }); res.completed++; }
            else if (op.type === "reopen" && t) { T.patchTask(s, t.id, { status: "next" }, n); t.ext = Object.assign({}, t.ext, op.ext, { syncedAt: n.getTime() + 1 }); res.reopened++; }
            else if (["close-remote", "reopen-remote", "update-remote", "create-remote", "delete-remote"].includes(op.type) && t && !wbSeen.has(op.type + "|" + op.id)) { wbSeen.add(op.type + "|" + op.id); writeBacks.push(op); }
          }
          return {};
        });
        }
        for (const op of writeBacks) {
          let ext = op.ext;
          if (op.type === "update-remote") { const u = await def.update(p, op.item, op.fields, o); ext = Object.assign({}, op.ext, { sig: Sources.itemSig(Object.assign({}, op.item, op.fields), def.sigNotes), updatedAt: Math.max(op.ext.updatedAt || 0, (u && u.updatedAt) || 0) }); }
          else if (op.type === "create-remote") { const it = await def.create(p, op.fields, o, op.hint); ext = { system: def.system, id: it.key, url: it.url || "", updatedAt: it.updatedAt || 0, sig: Sources.itemSig(it, def.sigNotes), state: it.state, ref: it.ref || null, source: src.id }; }
          else if (op.type === "delete-remote") await def.remove(p, op.item, o);
          else await def[op.type === "close-remote" ? "close" : "reopen"](p, op.item, o);
          await service.mutate(ns, (s, n) => { const t = s.tasks[op.id]; if (t) { t.ext = Object.assign({}, t.ext, ext, { syncedAt: n.getTime() + 1 }); t.updatedAt = Math.max(t.updatedAt || 0, n.getTime() + 1); } return {}; });
          const k = { "close-remote": "closedRemote", "reopen-remote": "reopenedRemote", "update-remote": "pushed", "create-remote": "createdRemote", "delete-remote": "deletedRemote" }[op.type];
          res[k] = (res[k] || 0) + 1;
        }
      } catch (e) {
        if (e && e.status >= 500 && !e.code && !(e.extra && /before-write hook/.test(String(e.extra.error || "")))) throw e; // a hook that does not answer stops this source, not the run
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

  /* ---------- worklogs (wave 12): a web page can't call Jira / OpenProject (no CORS), so it uploads tracked time here ---------- */
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  async function worklog(ns, body) {
    if (!Sources) throw new HttpError(501, "task sources need vendor/sources.js (run npm run vendor)");
    if (!body || typeof body !== "object") throw new HttpError(400, "send a JSON object");
    const c = await load(ns);
    const src = c.sources.find(s => s.id === body.id);
    if (!src) throw new HttpError(404, "unknown source");
    const def = Sources.SOURCES[src.type];
    if (!def || typeof def.timeEntry !== "function") throw new HttpError(400, `${src.type} sources can't take worklogs`);
    if (!src.token && !src.refreshToken) throw new HttpError(400, "no token saved for this source");
    const ref = body.ref && typeof body.ref === "object" && !Array.isArray(body.ref) ? body.ref : null;
    if (!ref || !Object.values(ref).some(v => typeof v === "string" || typeof v === "number") || JSON.stringify(ref).length > 500) throw new HttpError(400, "ref must be the issue's reference");
    if (!DAY_RE.test(String(body.day || ""))) throw new HttpError(400, "day must be YYYY-MM-DD");
    const seconds = Number(body.seconds);
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 86400) throw new HttpError(400, "seconds must be between 1 and 86400");
    const comment = typeof body.comment === "string" ? body.comment.slice(0, 255) : "";
    const p = Object.assign({}, src);
    const o = { fetch: fetchImpl, onTokens: tok => { src.token = tok.accessToken; src.refreshToken = tok.refreshToken || src.refreshToken; } };
    try { await def.timeEntry(p, ref, body.day, Math.round(seconds), comment, o); }
    catch (e) {
      if (e instanceof HttpError) throw e;
      // 424 Failed Dependency: the tracker said no (a 5xx here would reach the client only as "internal error")
      const msg = (e && (e.code || e.message)) ? `${e.code || "error"}: ${String(e.message || "").slice(0, 200)}` : "error";
      throw new HttpError(424, `the tracker refused the worklog (${msg})`);
    }
    return { ok: true, id: src.id, day: body.day, seconds: Math.round(seconds) };
  }

  /** Mail sent on request (the test message, a digest now) goes to email.to only, at most DEMAND_HOUR an hour and
   *  DEMAND_DAY a day per library, to at most DEMAND_TO addresses a day; the scheduled reminders and digests are not counted. */
  const DEMAND_HOUR = 3, DEMAND_DAY = 10, DEMAND_TO = 3;
  const onDemand = (ns, to) => update(ns, cc => {
    const at = clock().getTime(), tag = sha256(String(to).toLowerCase()).slice(0, 12);
    const log = (Array.isArray(cc.email.demand) ? cc.email.demand : []).filter(x => Array.isArray(x) && at - x[0] < 86400000);
    const tos = new Set(log.map(x => x[1]));
    if (log.filter(x => at - x[0] < 3600000).length >= DEMAND_HOUR || log.length >= DEMAND_DAY || (!tos.has(tag) && tos.size >= DEMAND_TO)) throw new HttpError(429, "too many e-mails sent on request; try again later", { code: "mail_rate" });
    log.push([at, tag]); cc.email.demand = log;
  });
  async function testMail(ns) { const c = await load(ns); if (!c.email.to) throw new HttpError(400, "set email.to first"); mailReady(); await mustOwn(ns, c); await onDemand(ns, c.email.to); await mail(c.email.to, "Trellis test e-mail", "E-mail from your Trellis sync server works.", "", { direct: true }); return { ok: true, to: c.email.to }; }

  /* ---------- address ownership ----------
     Mail goes only to an address its owner confirmed: a confirmation mail carries a single-use link (and the same code to
     paste) that expires after a day; only its SHA-256 is stored. Until then the address gets that confirmation and
     nothing else. Confirmations count apart from other mail: at most VERIFY_HOUR an hour and VERIFY_DAY a day per library,
     whatever the address (a changed address does not reset the count). A new address is unconfirmed again. The account's
     own sign-in address counts as confirmed when hosted accounts verified it (DATA_DIR/<ns>/account.json verifiedAt). */
  const VERIFY_TTL = 864e5, VERIFY_HOUR = 3, VERIFY_DAY = 5, VERIFY_TRIES = 5;
  async function accountOwns(ns, to) {
    try { const a = safeJsonParse(await fsp.readFile(path.join(store.nsDir(ns), "account.json"), "utf8")); return !!(a && a.verifiedAt && a.email && addrKey(a.email) === addrKey(to)); }
    catch { return false; }
  }
  const owned = async (ns, c) => !!c.email.to && (c.email.verifiedTo === addrKey(c.email.to) || await accountOwns(ns, c.email.to));
  async function mustOwn(ns, c) { if (!await owned(ns, c)) throw new HttpError(403, "confirm this e-mail address first: open the link in the confirmation e-mail, or send a new one", { code: "mail_unverified" }); }
  const viewOf = async (ns, c) => view(c, await owned(ns, c));
  /** Send the confirmation for email.to → {ok, to, verified}; 429 code mail_rate past the limits. */
  async function sendVerify(ns) {
    mailReady();
    const c = await load(ns);
    if (!c.email.to) throw new HttpError(400, "set email.to first");
    if (await owned(ns, c)) return { ok: true, to: c.email.to, verified: true };
    const token = "tmv_" + crypto.randomBytes(32).toString("base64url");
    const to = await update(ns, cc => {
      const at = clock().getTime();
      const log = (Array.isArray(cc.email.verifySent) ? cc.email.verifySent : []).filter(x => typeof x === "number" && at - x < 864e5);
      if (log.filter(x => at - x < 36e5).length >= VERIFY_HOUR || log.length >= VERIFY_DAY) throw new HttpError(429, "too many confirmation e-mails; try again later", { code: "mail_rate" });
      log.push(at); cc.email.verifySent = log;
      cc.email.verify = { hash: sha256(token), to: addrKey(cc.email.to), exp: at + VERIFY_TTL, tries: 0 };
      return cc.email.to;
    });
    const link = config.publicUrl ? `${config.publicUrl}/#trellis-vmail=${token}` : "";
    const text = ["Someone asked your Trellis sync server to send task reminders and digests to this address.", "",
      link ? `To confirm it is yours, open this link:\n${link}\n\nor paste this code in Trellis (Settings → Integrations → E-mail):` : "To confirm it is yours, paste this code in Trellis (Settings → Integrations → E-mail):",
      token, "", "The link works once and expires in 24 hours. If you did not ask for this, ignore this e-mail: nothing else will be sent to you."].join("\n");
    await mail(to, "Confirm your e-mail address for Trellis", text, "verify", { direct: true });
    return { ok: true, to, verified: false };
  }
  /** Confirm email.to with the token from the confirmation mail → {ok, verified: true}; 400 code verify_invalid otherwise. */
  async function confirmMail(ns, token) {
    const bad = () => new HttpError(400, "this confirmation is not valid any more; send a new one", { code: "verify_invalid" });
    if (typeof token !== "string" || !/^tmv_[A-Za-z0-9_-]{43}$/.test(token)) throw bad();
    return update(ns, cc => {
      const v = cc.email.verify;
      if (!v || !v.hash || !(v.exp > clock().getTime()) || v.to !== addrKey(cc.email.to)) throw bad();
      if (!crypto.timingSafeEqual(Buffer.from(sha256(token)), Buffer.from(String(v.hash).padEnd(64).slice(0, 64)))) {
        v.tries = (v.tries || 0) + 1; if (v.tries >= VERIFY_TRIES) delete cc.email.verify;
        throw bad();
      }
      cc.email.verifiedTo = v.to; delete cc.email.verify;
      return { ok: true, to: cc.email.to, verified: true };
    });
  }

  /* ---------- REST: /v1/integrations ---------- */
  async function route(req, res, { seg, M, ns, readJson, send }) {
    if (seg.length === 1) {
      if (M === "GET") { const c = await load(ns); return send(res, 200, await viewOf(ns, c)); }
      if (M === "PATCH" || M === "PUT") { const body = await readJson(req, config.maxJsonBody); if (body && Array.isArray(body.sources)) await checkSources(body.sources); const c = await update(ns, cc => applyPatch(cc, body)); return send(res, 200, await viewOf(ns, c)); }
      throw new HttpError(405, "method not allowed");
    }
    if (seg[1] === "email" && seg[2] === "test" && M === "POST") return send(res, 200, await testMail(ns));
    if (seg[1] === "email" && seg[2] === "digest" && M === "POST") return send(res, 200, await sendDigest(ns, { force: true }));
    if (seg[1] === "email" && seg[2] === "verify" && M === "POST") return send(res, 200, await sendVerify(ns));
    if (seg[1] === "email" && seg[2] === "confirm" && M === "POST") { const body = await readJson(req, 4096); return send(res, 200, await confirmMail(ns, body && body.token)); }
    if (seg[1] === "sources" && seg[2] === "worklog" && M === "POST") return send(res, 200, await worklog(ns, await readJson(req, config.maxJsonBody)));
    if (seg[1] === "sources" && seg[2] === "sync" && M === "POST") { const body = await readJson(req, config.maxJsonBody); return send(res, 200, await syncSources(ns, { only: Array.isArray(body.ids) ? body.ids : null })); }
    throw new HttpError(404, "not found");
  }

  /* ---------- scheduler ---------- */
  // each library on its own (src/ns-jobs.js, src/ns-runner.js): a slow source or mail server of one library holds back no other library
  /* passes that run after each scheduler pass, in order of registration: fn(out, now) may add its own count to out
     (src/int-gov-notify.js: the text-message pass) */
  const tickHooks = [];
  /** One scheduler pass over every configured namespace (the server calls this every minute; tests call it directly). */
  const job = createNsJob({ name: "integrations", config, logger, clock, pass: async (each, now) => {
    const out = { reminders: 0, digests: 0, sources: 0 };
    await each(async ns => {
        let c; try { c = await load(ns); } catch { return; }
        try {
          if (mailOn() && c.email.to && (c.email.reminders || c.email.digest || c.email.follow) && !await owned(ns, c)) {
            // an address set before confirmations existed (or never confirmed): one confirmation, then nothing until confirmed
            if (!c.email.verifyAuto && !c.email.verify) { await update(ns, cc => { cc.email.verifyAuto = true; }); await sendVerify(ns).catch(() => {}); }
            return;
          }
          if (mailOn() && c.email.to && c.email.reminders) out.reminders += await sendReminders(ns, c, now);
          if (mailOn() && c.email.to && c.email.follow && now.getTime() - (c.email.lastFollow || 0) >= 15 * 60000) out.follow = (out.follow || 0) + await sendFollow(ns, c, now);
          if (mailOn() && c.email.to && c.email.digest && c.email.lastDigest !== localDay(now) && `${pad(now.getHours())}:${pad(now.getMinutes())}` >= c.email.digestTime) { const r = await sendDigest(ns); if (r.sent) out.digests++; }
          if (c.sourcesAuto && c.sources.length && Sources && (!c.lastSourceSync || now.getTime() - c.lastSourceSync >= c.sourcesAuto * 60000)) { await syncSources(ns); out.sources++; }
        } catch (e) {
          if (e && e.status === 409) return; // encrypted namespace: nothing to read
          if (logger) logger.warn("integrations tick failed", { err: String(e && e.message || e).slice(0, 300) });
        }
    });
    for (const f of tickHooks) await f(out, now);
    return out;
  } });
  const { tick, start, stop } = job;

  return { setTokenProvider: fn => { tokenProvider = fn; }, route, tick, onTick: fn => { tickHooks.push(fn); }, idle: job.idle, start, stop, load, update, applyPatch, sendFollow, followChanges, checkSources, syncSources, worklog, sendDigest, testMail, sendVerify, confirmMail, owned, mail, view, viewOf, digestOf, reminderTimes };
}

module.exports = { createIntegrations, digestOf, reminderTimes, openTask, originOf, SOURCE_TYPES };
