/* URL scheme: one input gate, then add / update / show / json / pair, Things parameters (window.trellisUrlAction /
 * trellisOpenLink; prefix fx). Loaded by a classic script tag in index.html after core.js. Runs trellis:// and web+trellis:
 * links (from the page address or the native deep links in js/platform/platform.js).
 *
 * Gate (gate() below; docs/SECURITY-MODEL.md "URL scheme"): every incoming link is checked against an allow-list before
 * anything runs: known actions only (ACTIONS), known parameter names per action (anything else, a duplicate or a prototype
 * key refuses the whole link), every value capped in length and type (titles, notes, tags, dates, list / project names,
 * ids, the client name, the exact token formats), Unicode NFC, no NUL or control characters (tab and newline only in the
 * multi-line fields), x-success / x-error / x-cancel only with an app callback scheme (never http(s), javascript, data,
 * file, blob, vbscript …). Handlers get only the checked values. JSON payloads (json, add-project) are checked against an
 * exact schema by js/core/link-providers.js (loaded on demand) before any effect.
 *
 * Who may do what: show / search / open / go need nothing. update and json "operation":"update" need the URL token
 * (auth-token=, Settings → Integrations → URL scheme), as before. Creating (add, add-project, json create, paste) needs either
 * the URL token or the token of a paired link provider (token=, js/core/link-providers.js: trellis://pair?client=…, a
 * confirmation dialog, expiring, revocable, create-only, device-local, stored as SHA-256 only); without one the link is
 * refused with a toast pointing to Settings, so nothing is ever added silently by an app that was not paired. Limits (one
 * place, LIM): LIM.perMinute create links per provider (or the URL token) per minute, LIM.batch items per link. Every task a
 * link creates has activity[0].by "link" and .via the provider's name (js/security/client-hardening.js RTC.ext treats it as
 * external content).
 * ACT: fx-url-new, fx-url-off, fx-url-copy. Settings: Integrations → URL scheme (fx-url; the Link providers list loads
 * lazily). Tests: test/fixes-ui.smoke.js, test/link-providers.test.js, test/link-providers.smoke.js. */
"use strict";
(() => {
  const FX = LXP("fx.");
  const T0 = () => today();

  /* ======================================================================
     Limits (the one place: js/core/link-providers.js reads FixesUI.LINK_LIMITS)
     ====================================================================== */
  const LIM = Object.freeze({ perMinute: 30, batch: 50, title: 1000, text: 2000, notes: 20000, name: 200, client: 40, tag: 64, tags: 50, steps: 100, url: 2048, query: 200, json: 262144, jsonDepth: 10, jsonNodes: 20000, raw: 1048576, providers: 50, days: Object.freeze([7, 30, 90, 365]), defDays: 90 });

  /* ======================================================================
     Input gate
     ====================================================================== */
  /** Stop the gate with a reason code (shown through REASONS). */
  const BAD = why => { throw { gate: why }; };
  const UNSAFE = TrellisSyncMerge.UNSAFE_KEY; // __proto__, constructor, prototype (lib/sync-merge.js)
  const CC_LINE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/, CC_MULTI = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/;
  /** One parameter value as checked text: a string (numbers and booleans as text), NFC, well-formed, without control
   * characters (multi: tab and newline allowed, CR LF / CR read as a newline), at most max characters. */
  function str(v, max, multi) {
    if (typeof v === "number" || typeof v === "boolean") v = String(v);
    if (typeof v !== "string") BAD("type");
    if (v.length > max * 2 + 16) BAD("length"); // before any work on it
    if (multi) v = v.replace(/\r\n?/g, "\n");
    if (v.isWellFormed && !v.isWellFormed()) BAD("unicode");
    v = v.normalize("NFC");
    if ((multi ? CC_MULTI : CC_LINE).test(v)) BAD("control");
    if (v.length > max) BAD("length");
    return v;
  }
  /** Multi-line text of at most n non-empty lines of at most each characters. */
  const lines = (n, each) => v => { const s = str(v, n * (each + 1), true); const ls = s.split("\n"); if (ls.filter(x => x.trim()).length > n || ls.some(x => x.length > each)) BAD("length"); return s; };
  const re = (rx, n) => v => { const s = str(v, n); if (!rx.test(s)) BAD("format"); return s; };
  /* Callback addresses: only an app's own scheme (shortcuts://, raycast://, …): never the web, script, data or file
     schemes, nor Trellis itself (a loop). */
  const BAD_CB = /^(?:https?|javascript|data|file|blob|vbscript|about|filesystem|ftp|wss?|mailto|sms|tel|intent|chrome|view-source|trellis|web\+trellis)$/i;
  /** The scheme of an app callback address (lower case), or "" when s is no such address. */
  function cbScheme(s) {
    const m = /^([a-z][a-z0-9+.-]{0,31}):\S*$/i.exec(s); if (!m || BAD_CB.test(m[1])) return "";
    try { new URL(s); } catch (e) { return ""; }
    return m[1].toLowerCase();
  }
  /* Value kinds. Each takes the raw value and returns the checked value, or throws through BAD. */
  const V = {
    title: v => str(v, LIM.title), name: v => str(v, LIM.name), notes: v => str(v, LIM.notes, true), url: v => str(v, LIM.url), query: v => str(v, LIM.query),
    text: v => { const s = lines(LIM.batch, LIM.text)(v); if (s.length > LIM.text) BAD("length"); return s; }, titles: lines(LIM.batch, LIM.title), steps: lines(LIM.steps, LIM.title), paste: lines(LIM.batch, LIM.title),
    bool: re(/^(?:1|0|true|false|yes|no)$/i, 5),
    id: re(/^[A-Za-z0-9_.:-]{1,80}$/, 80),
    route: re(/^[A-Za-z0-9_-][A-Za-z0-9_./-]{0,99}$/, 100),
    when: re(/^(?:|today|tomorrow|evening|tonight|anytime|someday|\d{4}-\d{2}-\d{2}(?:@\d{1,2}:\d{2})?)$/i, 40),
    date: re(/^(?:|\d{4}-\d{2}-\d{2})$/, 10),
    token: re(/^tlp_[0-9a-f]{64}$/, 68), // a link provider's token (js/core/link-providers.js)
    master: re(/^[0-9a-f]{24}$/, 24), // the URL token (Settings → Integrations → URL scheme)
    tags: v => { const s = str(v, LIM.tags * (LIM.tag + 2)); const t = s.split(","); if (t.length > LIM.tags || t.some(x => x.trim().length > LIM.tag)) BAD("length"); return s; },
    client: v => { const s = str(v, LIM.client).trim(); if (!/[\p{L}\p{N}]/u.test(s) || /[\p{Cf}\p{Zl}\p{Zp}]/u.test(s)) BAD("client"); return s; },
    cb: v => { const s = str(v, LIM.url); if (!cbScheme(s)) BAD("callback"); return s; },
    cbSoft: v => { const s = str(v, LIM.url); return cbScheme(s) ? s : null; }, // pair: an unsafe callback is dropped (the token is shown instead)
    json: v => str(v, LIM.json, true),
  };
  const CB = { "x-success": V.cb, "x-error": V.cb, "x-cancel": V.cb };
  const TASK = { title: V.title, notes: V.notes, when: V.when, deadline: V.date, tags: V.tags, "checklist-items": V.steps, list: V.name, "list-id": V.id, heading: V.name, completed: V.bool, canceled: V.bool, reveal: V.bool, area: V.name, "area-id": V.id };
  const AUTH = { token: V.token, "auth-token": V.master };
  const SHOW = Object.assign({ id: V.query, query: V.query }, CB);
  const ROUTE = Object.assign({ route: V.route }, CB);
  /** Known actions → their parameters (name → value kind). Anything else is refused. capture / new are add (as in
   * js/platform/platform.js parseDeepLink). */
  const ACTIONS = {
    add: Object.assign({ text: V.text, url: V.url, titles: V.titles, voice: V.bool, sheet: V.bool }, TASK, AUTH, CB),
    update: Object.assign({ id: V.id, "auth-token": V.master, "prepend-notes": V.notes, "append-notes": V.notes, "add-tags": V.tags, "prepend-checklist-items": V.steps, "append-checklist-items": V.steps }, TASK, CB),
    show: SHOW, search: SHOW,
    json: Object.assign({ data: V.json, reveal: V.bool }, AUTH, CB),
    "add-project": Object.assign({ title: V.title, notes: V.notes, when: V.when, deadline: V.date, tags: V.tags, area: V.name, "area-id": V.id, "to-dos": V.titles, reveal: V.bool }, AUTH, CB),
    paste: Object.assign({ content: V.paste, text: V.paste, taskpaper: V.paste, target: V.name, project: V.name }, AUTH, CB),
    pair: { client: V.client, "x-success": V.cbSoft, "x-error": V.cbSoft, "x-cancel": V.cbSoft },
    open: Object.assign({ id: V.id }, CB), go: ROUTE, view: ROUTE,
    // the system share sheet / share target: only fills the capture sheet, the user adds it (no provider token needed)
    share: { text: V.text, title: V.title, url: V.url },
  };
  const own = Object.hasOwn;
  const LINK_RE = /^(?:web\+)?trellis:(?:\/\/)?([a-z-]*)\/?(?:\?(.*))?$/i;
  /** Split a link into {action, entries: [[name, value]]}; null when it is not a trellis link. */
  function splitLink(raw) {
    const s = String(raw == null ? "" : raw); if (s.length > LIM.raw) BAD("length");
    const m = s.trim().match(LINK_RE); if (!m) return null;
    return { action: (m[1] || "add").toLowerCase(), entries: [...new URLSearchParams(m[2] || "")] };
  }
  /** The gate: action and parameters (or the raw link, which wins when given) → {act, v (checked values, no prototype)};
   * throws {gate: reason} for anything not on the allow-list. */
  function gate(action, params, raw) {
    let act = String(action == null ? "" : action).toLowerCase(), entries;
    const d = raw != null && raw !== "" ? splitLink(raw) : null;
    if (d) { act = d.action; entries = d.entries; }
    else if (raw != null && raw !== "") BAD("format");
    else {
      if (params == null) params = {};
      if (typeof params !== "object" || Array.isArray(params)) BAD("type");
      entries = Object.keys(params).filter(k => params[k] != null).map(k => [k, params[k]]);
    }
    if (act === "capture" || act === "new") act = "add";
    if (!own(ACTIONS, act)) BAD("action");
    const spec = ACTIONS[act], v = Object.create(null);
    for (const [k, x] of entries) {
      if (UNSAFE(k)) BAD("prototype");
      if (!own(spec, k)) BAD("parameter");
      if (k in v) BAD("duplicate");
      v[k] = spec[k](x);
    }
    if (act === "pair" && !v.client) BAD("missing");
    return { act, v };
  }
  const REASONS = { action: () => FX("urlRxAction", "unknown action"), parameter: () => FX("urlRxParam", "unknown parameter"), duplicate: () => FX("urlRxDup", "a parameter given twice"), prototype: () => FX("urlRxProto", "a forbidden parameter name"), length: () => FX("urlRxLength", "a value is too long or has too many items"), control: () => FX("urlRxControl", "control characters"), unicode: () => FX("urlRxUnicode", "broken text"), format: () => FX("urlRxFormat", "a value in the wrong format"), type: () => FX("urlRxFormat", "a value in the wrong format"), callback: () => FX("urlRxCallback", "a callback address that is not an app's"), client: () => FX("urlRxClient", "an unusable app name"), missing: () => FX("urlRxMissing", "a required value is missing"), json: () => FX("urlRxJson", "JSON that doesn't match the expected shape") };
  /** Toast that a link was refused, with its reason (never the link's own text), and return false. */
  function refuse(why) { toast(FX("urlRefused", "Trellis refused that link: {why}.", { why: (REASONS[why] || REASONS.format)() })); return false; }

  /* ======================================================================
     Things-style fields (shared by add, update and json)
     ====================================================================== */
  const LISTS = { inbox: "inbox", today: "today", tomorrow: "tomorrow", upcoming: "upcoming", anytime: "anytime", someday: "someday", logbook: "history", history: "history", trash: "trash", next: "next", waiting: "waiting", reference: "reference", focus: "focus", calendar: "calendar", projects: "projects", "my day": "myday", myday: "myday", important: "important", all: "all", planned: "planned", forecast: "forecast", review: "review-home" };
  const truthy = v => v === true || /^(1|true|yes)$/i.test(String(v || ""));
  const listArr = v => (Array.isArray(v) ? v : String(v || "").split(",")).map(x => String(x).trim().replace(/^[#@]/, "").toLowerCase()).filter(Boolean);
  /** A live project by id, else an active project by name (case-insensitive); null when neither matches. */
  const findProject = (id, name) => (id && own(S.projects, id) && !S.projects[id].deletedAt ? S.projects[id] : null) || (name ? activeProjects().find(p => p.name.toLowerCase() === String(name).trim().toLowerCase()) : null);
  const findArea = (id, name) => visibleAreas().find(a => a.id === id || (name && a.name.toLowerCase() === String(name).trim().toLowerCase())) || null;
  /** Things `when` → patch fields. today | tomorrow | evening | anytime | someday | YYYY-MM-DD[@HH:MM] | empty (clear). */
  function whenPatch(w, t) {
    const s = String(w == null ? "" : w).trim().toLowerCase(); const T = T0(); const p = {};
    const [d0, tm] = s.split("@");
    let day = null;
    if (d0 === "today") day = T; else if (d0 === "tomorrow") day = addDays(T, 1); else if (d0 === "evening" || d0 === "tonight") { day = T; p.evening = T; }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(d0)) day = d0;
    else if (d0 === "anytime") { p.planned = null; p.evening = null; if (!t || t.status === "inbox" || t.status === "someday") p.status = "next"; return p; }
    else if (d0 === "someday") { p.planned = null; p.evening = null; p.status = "someday"; return p; }
    else if (d0 === "") { p.planned = null; p.evening = null; return p; }
    else return null;
    p.planned = day; if (!t || t.status === "inbox" || t.status === "someday") p.status = "next";
    if (tm && /^\d{1,2}:\d{2}$/.test(tm)) p.reminders = ((t && t.reminders) || []).concat([{ id: newId(), type: "abs", at: `${day}T${tm.padStart(5, "0")}` }]);
    return p;
  }
  function steps(items) { return listArr0(items).map(x => ({ id: newId(), text: x, done: false })); }
  /** A Things-style list parameter (an array, or text with one item per line; objects give their title) as trimmed
   * non-empty strings. */
  function listArr0(v) { return (Array.isArray(v) ? v : String(v || "").split(/\r?\n/)).map(x => (x && typeof x === "object" ? (x.attributes || x).title : x)).map(x => String(x || "").trim()).filter(Boolean); }
  /** The id of project p's section named name (case-insensitive), creating and saving it when make is set; null
   * otherwise. */
  function sectionIn(p, name, make) {
    if (!p || !name) return null; const n = String(name).trim(); let s = (p.sections || []).find(x => x.title.toLowerCase() === n.toLowerCase());
    if (!s && make) { s = { id: newId(), title: n }; p.sections = (p.sections || []).concat([s]); saveProject(p); }
    return s ? s.id : null;
  }
  /** Fields from Things-style attributes / query params (shared by add, update and json; already checked by the gate or
   * the JSON schema). */
  function fieldsFrom(a, t) {
    const f = {};
    if (a.title != null) f.title = String(a.title).slice(0, LIM.title);
    if (a.notes != null) f.notes = String(a.notes);
    if (a["prepend-notes"] != null) f.notes = String(a["prepend-notes"]) + ((t && t.notes) ? "\n" + t.notes : "");
    if (a["append-notes"] != null) f.notes = ((t && t.notes) ? t.notes + "\n" : "") + String(a["append-notes"]);
    if (a.when != null) { const w = whenPatch(a.when, t); if (w) Object.assign(f, w); }
    if (a.deadline != null) f.due = /^\d{4}-\d{2}-\d{2}/.test(String(a.deadline)) ? String(a.deadline).slice(0, 10) : a.deadline === "" ? null : f.due;
    if (a.tags != null) f.tags = listArr(a.tags);
    if (a["add-tags"] != null) f.tags = [...new Set([...((t && t.tags) || []), ...listArr(a["add-tags"])])];
    const items = a["checklist-items"]; if (items != null) f.steps = steps(items);
    if (a["prepend-checklist-items"] != null) f.steps = steps(a["prepend-checklist-items"]).concat((t && t.steps) || []);
    if (a["append-checklist-items"] != null) f.steps = ((t && t.steps) || []).concat(steps(a["append-checklist-items"]));
    const p = findProject(a["list-id"], a.list); if (p && !p.inbox) { f.projectId = p.id; if (!t || t.status === "inbox") f.status = f.status || "next"; }
    else if (p || (a.list != null && /^inbox$/i.test(a.list))) { f.projectId = null; f.status = "inbox"; }
    const area = !p && findArea(a["area-id"] || a["list-id"], a.area || a.list); if (area) f.areaId = area.id;
    const pj = p || (t && S.projects[t.projectId]); if (a.heading != null && pj) f.sectionId = sectionIn(pj, a.heading, false);
    return f;
  }

  /* ======================================================================
     Tokens, limits and provenance
     ====================================================================== */
  /** Compare two strings in time that depends only on their lengths (no early exit). */
  function ctEq(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0, n = Math.max(a.length, b.length); i < n; i++) d |= (a.charCodeAt(i) | 0) ^ (b.charCodeAt(i) | 0); return d === 0; }
  const tokenOk = tok => !!(S.settings.urlToken && tok && ctEq(tok, S.settings.urlToken));
  /** Toast that this link needs the URL token, and return false. */
  function denyToken() { toast(FX("urlNeedsToken", "This link changes existing items, so it needs your URL token. Find it in Settings → Integrations → URL scheme.")); return false; }
  /** Toast that adding needs a paired app (or the URL token), and return false. */
  function refuseUnpaired() { toast(FX("urlNeedsPair", "Links can't add tasks until you allow the app that sends them. Pair it in Settings → Integrations → URL scheme → Link providers.")); return false; }
  const RATE = new Map(); // provider id (or "master") → times of its create links in the last minute (memory only)
  /** Count one create link for key k: false (nothing counted, a toast) once k sent LIM.perMinute in the last minute. */
  function rateOk(k) {
    const now = Date.now(); const q = (RATE.get(k) || []).filter(x => now - x < 60000 && x <= now);
    if (q.length >= LIM.perMinute) { RATE.set(k, q); toast(FX("urlRate", "Too many links in a minute; try again shortly.")); return false; }
    q.push(now); RATE.set(k, q); return true;
  }
  /** Run fn (which adds tasks) and mark each task it made: activity[0].by "link", .via the provider's name. → fn's result */
  function stamped(via, fn) {
    const before = new Set(Object.keys(S.tasks));
    try { return fn(); } finally {
      Object.keys(S.tasks).forEach(id => { if (before.has(id)) return; const t = S.tasks[id]; const a0 = t && t.activity && t.activity[0]; if (a0) { a0.by = "link"; a0.via = String(via || "").slice(0, LIM.client); saveTask(t); } });
    }
  }
  const lp = () => lzJS("core/link-providers").then(() => LinkProviders);

  /* ======================================================================
     Handlers (checked values only)
     ====================================================================== */
  /** Apply a link's completed / canceled parameters to task t: cancel, complete, or reopen (completed=false on a done
   * task). */
  function finishTask(t, a) {
    if (a.completed != null || a.canceled != null) {
      if (truthy(a.canceled)) { if (!t.cancelled && typeof cancelTask === "function") cancelTask(t.id); }
      else if (truthy(a.completed)) { if (!isDoneStatus(t)) completeTask(t.id); }
      else if (a.completed != null && isDoneStatus(t)) reopenTask(t.id);
    }
  }
  const THINGS_ADD = ["when", "deadline", "tags", "checklist-items", "list", "list-id", "heading", "completed", "canceled", "titles", "reveal", "area", "area-id"];
  const addText = a => [a.title || a.text || "", a.url || ""].filter(Boolean).join(" ").trim();
  /** add: create a task from the link parameters (title or text plus url; titles adds one per line), then completed /
   * canceled; toasts and optionally reveals the last one. Returns it, or null without a title. */
  function urlAdd(a, reveal) {
    const title = addText(a); if (!title) return null;
    const titles = a.titles ? String(a.titles).split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, LIM.batch) : [title];
    let last = null;
    titles.forEach(tt => {
      const f = fieldsFrom(Object.assign({}, a, { title: tt }), null); if (!f.status) f.status = f.projectId ? "next" : "inbox";
      const t = createTask(f, { implicitStatus: false }); finishTask(t, a); last = t;
    });
    if (last) { toast(FX("urlAdded", "Added “{title}”", { title: last.title.slice(0, 40) })); if (truthy(reveal) && typeof openDrawer === "function") openDrawer(last.id); }
    return last;
  }
  /** update (needs the URL token): change a project's title, notes, deadline, when or completion, or a task's fields
   * and completion, with a toast; false when the id is unknown. */
  function urlUpdate(a) {
    if (!tokenOk(a["auth-token"])) return denyToken();
    const t = a.id && own(S.tasks, a.id) ? S.tasks[a.id] : null; const p = !t && a.id && own(S.projects, a.id) ? S.projects[a.id] : null;
    if (p) { // project update
      const pf = {}; if (a.title != null) pf.name = String(a.title); if (a.notes != null) pf.notes = String(a.notes); if (a.deadline != null) pf.due = a.deadline || null;
      if (a.when != null) { const w = whenPatch(a.when, null); if (w) { if ("planned" in w) pf.start = w.planned; if (w.status === "someday") pf.status = "someday"; } }
      Object.assign(p, pf); saveProject(p); if (truthy(a.completed) && typeof completeProject === "function") completeProject(p.id);
      toast(FX("urlUpdated", "Updated “{title}”", { title: p.name.slice(0, 40) })); scheduleRender(); return true;
    }
    if (!t || t.deletedAt) { toast(FX("urlNotFound", "No to-do or project with that id.")); return false; }
    const f = fieldsFrom(a, t);
    if (Object.keys(f).length) updateTask(t.id, f);
    finishTask(S.tasks[t.id], a);
    toast(FX("urlUpdated", "Updated “{title}”", { title: (S.tasks[t.id].title || "").slice(0, 40) }));
    if (truthy(a.reveal) && typeof openDrawer === "function") openDrawer(t.id);
    scheduleRender(); return true;
  }
  /** show: open a task (in its project) or project by id, or go to a built-in list, a project by name, an area (as the
   * Next filter) or the tags screen by name; a toast when nothing matches. */
  function urlShow(a) {
    const id = String(a.id || "").trim(); const q = String(a.query || "").trim().toLowerCase();
    if (id && own(S.tasks, id) && !S.tasks[id].deletedAt) { const t = S.tasks[id]; if (t.projectId && S.projects[t.projectId]) go("project-" + t.projectId); if (typeof openDrawer === "function") openDrawer(id); return true; }
    if (id && own(S.projects, id) && !S.projects[id].deletedAt) { go("project-" + id); return true; }
    const key = (id || q).toLowerCase();
    if (own(LISTS, key)) { go(LISTS[key]); return true; }
    const p = findProject(null, key) || activeProjects().find(x => x.name.toLowerCase().includes(key)); if (key && p) { go("project-" + p.id); return true; }
    const ar = findArea(id, key); if (ar) { S.ui.areaFilter = { [ar.id]: "in" }; go("next"); return true; }
    const tg = key.replace(/^#/, ""); if (tg && (typeof allTags === "function" ? allTags() : []).includes(tg)) { S.search = ""; go("contexts"); return true; }
    toast(FX("urlShowMissing", "Couldn't find “{name}” to show.", { name: id || q })); return false;
  }
  /** json: create (or with the URL token, update) to-dos and projects from Things-style items already checked against the
   * schema (js/core/link-providers.js checkJson: projects with their headings and items), then toast the counts. */
  function urlJson(data, reveal) {
    let made = 0, changed = 0, firstId = null;
    const todo = (x, ctx) => {
      const at = Object.assign({}, x.attributes || {});
      if (x.operation === "update") { const t = own(S.tasks, x.id) ? S.tasks[x.id] : null; if (!t) return; const f = fieldsFrom(at, t); if (Object.keys(f).length) updateTask(t.id, f); finishTask(S.tasks[t.id], at); changed++; return; }
      const f = fieldsFrom(at, null); if (!f.title) return;
      if (ctx) { f.projectId = ctx.project.id; if (ctx.section) f.sectionId = ctx.section; f.status = f.status === "someday" ? "someday" : "next"; f.order = ctx.order++; }
      if (!f.status) f.status = f.projectId ? "next" : "inbox";
      const t = createTask(f, { implicitStatus: false }); finishTask(t, at); made++; if (!firstId) firstId = t.id;
    };
    data.forEach(x => {
      if (!x || typeof x !== "object") return;
      if (x.type === "project") {
        const at = x.attributes || {};
        if (x.operation === "update") { const p = own(S.projects, x.id) ? S.projects[x.id] : null; if (!p) return; if (at.title != null) p.name = String(at.title); if (at.notes != null) p.notes = String(at.notes); if (at.deadline != null) p.due = at.deadline || null; saveProject(p); changed++; return; }
        if (!at.title) return;
        const area = findArea(at["area-id"], at.area);
        const p = createProject({ name: String(at.title).slice(0, 300), notes: at.notes || "", areaId: area ? area.id : null });
        if (at.deadline) p.due = String(at.deadline).slice(0, 10);
        if (at.when) { const w = whenPatch(at.when, null); if (w && w.planned) p.start = w.planned; if (w && w.status === "someday") p.status = "someday"; }
        if (at.tags) p.tags = listArr(at.tags);
        saveProject(p); made++;
        const ctx = { project: p, section: null, order: 0 };
        (at.items || []).forEach(it => { if (!it) return; if (it.type === "heading") { ctx.section = sectionIn(p, (it.attributes || {}).title, true); } else todo(it, ctx); });
      } else if (x.type === "to-do" || !x.type) todo(x, null);
    });
    toast(FX("urlJsonDone", "Added {made} and updated {changed} from the link", { made, changed }));
    if (truthy(reveal) && firstId && typeof openDrawer === "function") openDrawer(firstId);
    scheduleRender(); return true;
  }
  /** add-project as Things JSON (checked again by the schema in js/core/link-providers.js). */
  const projectJson = a => JSON.stringify([{ type: "project", attributes: Object.assign({}, ...["title", "notes", "when", "deadline", "tags", "area", "area-id"].filter(k => a[k] != null).map(k => ({ [k]: a[k] })), { items: listArr0(a["to-dos"]).map(x => ({ type: "to-do", attributes: { title: x } })) }) }]);
  /** Create what an authorised link asks for (add, paste or checked json items), marking the new tasks with via; → the
   * number of tasks made (a Promise for paste, which may load the importers first). */
  function runCreate(act, a, via, items) {
    const n0 = Object.keys(S.tasks).length, count = () => Object.keys(S.tasks).length - n0;
    if (act === "json") { stamped(via, () => urlJson(items, a.reveal)); return count(); }
    if (act === "paste") {
      const pa = URL_ACTIONS.slice().reverse().find(x => x.action === "paste"); if (!pa) return 0;
      const args = Object.assign({}, a); delete args.token; delete args["auth-token"];
      const go1 = () => { stamped(via, () => pa.run(args)); return count(); };
      return Lazy.loaded("importers") ? go1() : Lazy.load("importers").then(go1);
    }
    stamped(via, () => (THINGS_ADD.some(k => a[k] != null) ? urlAdd(a, a.reveal) : quickAdd(addText(a).slice(0, LIM.text), Object.assign({ status: "inbox" }, a.notes ? { notes: a.notes } : {}), { shared: true })));
    return count();
  }
  /** A create link (add, add-project, json, paste): the URL token adds at once (json after its schema check), a provider
   * token goes through js/core/link-providers.js (check, limits, Ask each time); no token: refused. → true (handled) */
  function createLink(act, a) {
    if (act === "add-project") { a = { data: projectJson(a), reveal: a.reveal, token: a.token, "auth-token": a["auth-token"] }; act = "json"; }
    if (a.token == null && a["auth-token"] == null) return refuseUnpaired() || true;
    if (act !== "json" && a["auth-token"] != null) { if (!tokenOk(a["auth-token"])) return denyToken() || true; if (rateOk("master")) FixesUI.lastLink = Promise.resolve(runCreate(act, a, FX("urlViaToken", "URL token"), null)); return true; }
    FixesUI.lastLink = lp().then(LP => LP.create(act, a), e => { toast(FX("urlFailed", "That link couldn't be run: {msg}", { msg: String((e && e.message) || e) })); return false; });
    return true;
  }

  /** Called by js/platform/platform.js handleDeepLink (and ?link= on the web) with the action, its parameters and the raw
   * link. Every link goes through the gate first; true when it was handled (or refused), false for the actions the caller
   * runs itself (open, go / view, share and the capture sheet and voice capture). */
  window.trellisUrlAction = (action, params, raw) => {
    let g;
    try { g = gate(action, params, raw); } catch (e) { return refuse(e && e.gate ? e.gate : "format") || true; }
    const a = g.v, act = g.act;
    try {
      if (act === "open" || act === "go" || act === "view" || act === "share") return false;
      if (act === "add" && !addText(a) && !a.titles && (a.voice != null || a.sheet != null)) return false; // capture?sheet=1 / ?voice=1
      if (act === "update") return urlUpdate(a);
      if (act === "show" || act === "search") return urlShow(a);
      if (act === "pair") { FixesUI.lastLink = lp().then(LP => LP.pairRequest(a.client, { success: a["x-success"], error: a["x-error"], cancel: a["x-cancel"] })); return true; }
      return createLink(act, a);
    } catch (e) { toast(FX("urlFailed", "That link couldn't be run: {msg}", { msg: e.message })); return true; }
  };
  /** Split a trellis:// or web+trellis: link into {action (default add), params}; null when it is not one (or too long). */
  function parseLink(raw) {
    let d; try { d = splitLink(raw); } catch (e) { return null; } if (!d) return null;
    const params = {}; d.entries.forEach(([k, v]) => { if (!UNSAFE(k)) params[k] = v; });
    return { action: d.action, params };
  }
  /** Web page (no js/platform/platform.js): index.html?link=trellis%3A%2F%2Fupdate%3F… runs the link once the data is loaded. */
  window.trellisOpenLink = raw => {
    const d = parseLink(raw); if (!d) return false;
    if (window.trellisUrlAction(d.action, d.params, String(raw))) return true;
    if (d.action === "open" && d.params.id && own(S.tasks, d.params.id)) { openDrawer(d.params.id); return true; }
    if ((d.action === "go" || d.action === "view") && d.params.route) { go(d.params.route); return true; }
    return false;
  };
  if (typeof TrellisPlatform === "undefined" && !window.TRELLIS_PLATFORM) {
    let q = null; try { q = new URLSearchParams(location.search).get("link"); } catch (e) {}
    if (q) {
      /** Open the link from the page address once the app is ready (polling every 100 ms), first removing the query
       * from the address. */
      const run = () => { if (!(typeof S !== "undefined" && S.ready)) return setTimeout(run, 100); try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} window.trellisOpenLink(q); };
      setTimeout(run, 0);
    }
  }
  const reSettings = () => { if (typeof refreshSettingsPage === "function") refreshSettingsPage(); else scheduleRender(); };
  /** The Link providers list (js/core/link-providers.js), loaded the first time the section is shown. */
  const providersHTML = () => (typeof LinkProviders === "object" ? LinkProviders.listHTML() : (lp().then(reSettings, () => {}), `<p class="muted" style="font-size:12px">${esc(FX("lpLoading", "Loading link providers…"))}</p>`));
  SETTINGS_SECTIONS.push({ id: "fx-url", title: () => FX("urlTitle", "URL scheme"), html: () => {
    const tok = S.settings.urlToken || "";
    return `<p class="muted" style="margin:0 0 8px;font-size:12px">${esc(FX("urlSub2", "Links such as trellis://show?id=today work like Things' URL scheme. Adding tasks (add, add-project, json, paste) needs an app you paired below (token=…) or your URL token; links that change existing items (update, or json with \"operation\":\"update\") need auth-token=<your URL token>. Every link is checked strictly and refused if anything in it is unexpected."))}</p>
      ${tok ? `<label class="lbl">${esc(FX("urlToken", "URL token"))}<input class="ctl mono" readonly value="${esc(tok)}" id="fx-url-token" onfocus="this.select()"></label><div class="hstack" style="gap:6px;margin-top:6px"><button type="button" class="btn sm" data-act="fx-url-copy">${esc(FX("urlCopy", "Copy token"))}</button><button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlNew", "New token"))}</button><button type="button" class="btn sm danger" data-act="fx-url-off">${esc(FX("urlOff", "Turn off updates"))}</button></div>`
        : `<button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlEnable", "Allow links to change items (create a token)"))}</button>`}
      <div class="lp-host" style="margin-top:12px">${providersHTML()}</div>`;
  } });
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") SETTINGS_CATEGORY_OF["fx-url"] = "integrations";
  // the token guards changes to existing items, so it comes only from crypto.getRandomValues (no weaker fallback: it throws instead)
  ACT["fx-url-new"] = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); S.settings.urlToken = [...a].map(x => x.toString(16).padStart(2, "0")).join(""); saveSettings(); reSettings(); toast(FX("urlTokenMade", "New URL token created")); };
  ACT["fx-url-off"] = () => { S.settings.urlToken = null; saveSettings(); reSettings(); toast(FX("urlTokenOff", "Links can no longer change items")); };
  ACT["fx-url-copy"] = () => { const v = S.settings.urlToken || ""; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(v)).then(() => toast(FX("urlCopied", "Token copied")), () => toast(v)); };
  Object.assign(FixesUI, { whenPatch, parseLink, gate, cbScheme, ctEq, tokenOk, denyToken, refuse, refuseUnpaired, rateOk, runCreate, reSettings, LINK_LIMITS: LIM, LINK_VALUES: V, linkBad: BAD, lastLink: null });
})();
