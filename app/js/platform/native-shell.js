/* Round 10 clean-room build, wave D (strings w13d.*): server and native shells. Loaded on first use, never at start-up:
 * the index.html stub (which also defines W13D.safeHref) adds it a few seconds after start when a sync server or the apps'
 * platform layer is present, and js/platform/platform.js adds it when a native feature needs it.
 *
 *   N8   W13D.safeHref(url, {preview}) → the URL, or null for javascript:, vbscript:, file: and data: (images in previews only).
 *   26   traySummary(focusTasks, timer) and createTray({invoke, focus, locked, tracking}): the tray tooltip (tray_set_summary) with the running timer, within 2 s, each minute while tracking and at midnight; "Trellis" while locked.
 *   301  windowPrefs: the Desktop window card (close button, tray icon, window frame) over window_prefs_get / window_prefs_set,
 *        and the built-in title bar for a frameless window.
 *   249  createApi({cfg, locked, app}).handle(req): the desktop local API (lib.rs forwards each request; this answers it with
 *        the app's own functions, so recurrence, undo and sync stamps run as for edits made by hand). Mirrors server /v1 (N7).
 *   201  createCalPush({cal, meta, tasks, confirm}): a one-way mirror of dated tasks into one device calendar (platform.cal).
 *   27 / 246  importQueue({appGroup, app}) and snapshotOf(lists): the iOS App Group capture queue and read snapshot.
 *   244  the Email capture (IMAP) card over /v1/integrations/imap on the user's sync server.
 *   SP-FD08 createQuitGuard({listen, invoke, open, confirm}): the desktop close warning. On a real quit (tray Quit, the close
 *        button set to quit, "Quit" in the ask-on-close dialog) lib.rs emits "trellis://quit-request" {id} and waits for
 *        quit_answer {id, action}: "quit" at once while the day is finished (or the warning is off: Settings → Choose how
 *        Trellis works C72 warnUnfinishedDay); otherwise "wait" (lib.rs shows the window and stops its 2 s timer), a confirm,
 *        then "quit" or "stay". A page that does not answer in time (not loaded yet, frozen) does not keep Trellis open.
 * Pure parts take their dependencies as arguments (tests: app/test/native-shell.test.js); install() wires the page.
 * CONTRACT.md "Round 10 (clean-room build)"; docs/SECURITY-MODEL.md (local API, IMAP, opening files). */
"use strict";
// No top-level W13D binding here: the index.html stub already declared it (var); this file extends that object.
const W13D_NATIVE = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const IN = (typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js"); // the inbound boundary (lib/inbound.js)
  /** A page global (classic-script const / function) or undefined, without typeof guards (scripts/arch-metrics.js). */
  const get = f => { try { return f(); } catch (e) { return undefined; } };
  const isFn = v => v instanceof Function;
  const G = globalThis; const PAGE = !!G.document && !!G.addEventListener;
  if (PAGE && G.W13D && G.W13D.full) return G.W13D; // loaded twice (stub and platform.js): keep the first
  const fill = (fb, v) => String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m));
  const T = (k, fb, v) => { const lx = get(() => LX); return isFn(lx) ? lx("w13d." + k, fb, v) : fill(fb, v); };
  const Lk = (k, fb) => { const lx = get(() => LX); return isFn(lx) ? lx(k, fb) : fb; }; // existing keys (common.close, vx.copy …)
  const say = m => { const t = get(() => toast); if (isFn(t)) t(m); };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isDone = t => t.status === "done" || t.status === "archived";
  const DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

  /* ================================================================ N8: safe links */
  /** The URL when it may be a link target; null for script-capable or local schemes. Control characters and spaces are
   *  ignored when reading the scheme (as browsers do). data: is allowed only for raster images shown as previews. */
  function safeHref(url, o) {
    const u = String(url == null ? "" : url).trim();
    const p = u.replace(/[\x00-\x20\x7f]/g, "").toLowerCase();
    if (/^(javascript|vbscript|file):/.test(p)) return null;
    if (/^data:/.test(p)) return o && o.preview && /^data:image\/(png|jpe?g|gif|webp|avif|bmp);/.test(p) ? u : null;
    return u;
  }

  /* ================================================================ SP-FD08: desktop close warning */
  /**
   * Answer the desktop shell's quit requests (lib.rs request_quit): quit_answer {id, action: "quit" | "wait" | "stay"}.
   * open() → is the day unfinished and the warning on; confirm(msg) → Promise<boolean> (the native dialog). Returns
   * {handle(payload)} (what the listener runs; tests call it directly), or null without an event bridge.
   */
  function createQuitGuard({ listen, invoke, open, confirm }) {
    if (!isFn(listen) || !isFn(invoke)) return null;
    let busy = false;
    const answer = (id, action) => Promise.resolve(invoke("quit_answer", { id, action })).catch(() => {});
    async function handle(payload) {
      const id = Number(payload && typeof payload === "object" ? payload.id : payload);
      if (!Number.isSafeInteger(id) || id < 1) return null;
      let unfinished = false; try { unfinished = !!open(); } catch (e) { unfinished = false; }
      if (!unfinished) { await answer(id, "quit"); return "quit"; }
      if (busy) { await answer(id, "wait"); return "wait"; } // the question is already on screen
      busy = true;
      try {
        await answer(id, "wait");
        let yes = false; try { yes = !!(await confirm(T("quitDay", "Today's work day isn't finished: time was tracked and Finish day wasn't saved. Quit Trellis anyway?"))); } catch (e) { yes = false; }
        await answer(id, yes ? "quit" : "stay"); return yes ? "quit" : "stay";
      } finally { busy = false; }
    }
    listen("trellis://quit-request", handle);
    return { handle };
  }

  /* ================================================================ versions (local API ETags) */
  /** 64-bit FNV-1a over the record's JSON → a strong ETag (synchronous; the page has no sync SHA-256). */
  function version(rec) {
    const s = JSON.stringify(rec); let h1 = 0x811c9dc5, h2 = 0xcbf29ce4;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0; h2 = Math.imul(h2 ^ c, 0x01000193 + 2) >>> 0; h2 = (h2 + (h1 >>> 7)) >>> 0; }
    return `"${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}"`;
  }
  const tagList = h => String(h).split(",").map(x => x.trim().replace(/^W\//, "")).filter(Boolean);

  /* ================================================================ 26: tray tooltip */
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  /** "Trellis · 3 in Today's Focus", the running timer ("⏱ 0:25 · Title", SP-X03) and up to four titles; 5 lines and 120
   *  characters at most. timer: {title, sec} while a task is tracked, else null. */
  function traySummary(focus, timer) {
    const list = (focus || []).filter(t => t && t.title);
    const lines = [cut("Trellis · " + T("trayFocus", "{count} in Today's Focus", { count: list.length }), 60)];
    if (timer && timer.title) { const m = Math.max(0, Math.floor((+timer.sec || 0) / 60)); lines.push(cut("⏱ " + Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0") + " · " + String(timer.title).replace(/\s+/g, " ").trim(), 44)); }
    const top = 5 - lines.length;
    list.slice(0, top).forEach(t => lines.push("• " + cut(String(t.title).replace(/\s+/g, " ").trim(), 36)));
    if (list.length > top) lines[4] = lines[4] + " …";
    return cut(lines.join("\n"), 120);
  }
  /** Debounced caller: kick() after any change; one call when the text changed; again at local midnight. While locked()
   * (App Lock) the text is "Trellis" only: the tooltip and the tray menu are outside the lock screen. */
  function createTray({ invoke, focus, locked, tracking, debounceMs = 1000, timers = G }) {
    let last = null, timer = null, night = null;
    const run = () => { timer = null; let text; try { text = locked && locked() ? "Trellis" : traySummary(focus(), tracking ? tracking() : null); } catch (e) { return; } if (text === last) return; last = text; Promise.resolve(invoke("tray_set_summary", { text })).catch(() => {}); };
    const kick = () => { if (timer) timers.clearTimeout(timer); timer = timers.setTimeout(run, debounceMs); };
    const atMidnight = () => { const n = new Date(); const next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 5); night = timers.setTimeout(() => { last = null; kick(); atMidnight(); }, next - n); };
    return { kick, run, start() { kick(); atMidnight(); }, stop() { if (timer) timers.clearTimeout(timer); if (night) timers.clearTimeout(night); } };
  }

  /* ================================================================ 301: desktop window options */
  const CLOSE = [["tray", "closeTray", "Keep running in the tray"], ["quit", "closeQuit", "Quit"], ["ask", "closeAsk", "Ask each time"]];
  /** The Desktop window card (301): close button behaviour, tray icon and window frame, from prefs p (defaults: close
   * to tray, tray on, system frame). */
  function windowPrefsHTML(p) {
    p = Object.assign({ close: "tray", tray: true, frame: "system" }, p || {});
    return `<label class="fl-field">${esc(T("close", "Close button"))}<select class="ctl" data-act-change="w13d-win" data-k="close">${CLOSE.map(([v, k, fb]) => `<option value="${v}" ${p.close === v ? "selected" : ""}>${esc(T(k, fb))}</option>`).join("")}</select></label>
      <label class="switch"><input type="checkbox" data-act-change="w13d-win" data-k="tray" ${p.tray ? "checked" : ""}><span>${esc(T("tray", "Show tray icon"))}<div class="sub">${esc(T("traySub", "When off, closing the window quits Trellis."))}</div></span></label>
      <label class="fl-field">${esc(T("frame", "Window frame"))}<select class="ctl" data-act-change="w13d-win" data-k="frame"><option value="system" ${p.frame !== "builtin" ? "selected" : ""}>${esc(Lk("settings.themeSystem", "System"))}</option><option value="builtin" ${p.frame === "builtin" ? "selected" : ""}>${esc(T("frameBuiltIn", "Built-in"))}</option></select><span class="sub">${esc(T("restart", "Takes effect after a restart."))}</span></label>`;
  }
  /** A change in the card → the window_prefs_set arguments (only the changed key). */
  function windowPrefsPatch(el) {
    const k = el.dataset.k;
    if (k === "tray") return { tray: !!el.checked };
    if (k === "close" && ["tray", "quit", "ask"].includes(el.value)) return { close: el.value };
    if (k === "frame" && ["system", "builtin"].includes(el.value)) return { frame: el.value };
    return null;
  }
  /** Built-in title bar for a frameless window: drag region, minimise, maximise (also double-click) and close. */
  function titlebarHTML() {
    const b = (a, label, path) => `<button type="button" class="w13-tb-b" data-w13-win="${a}" aria-label="${esc(label)}" title="${esc(label)}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="${path}"/></svg></button>`;
    return `<div class="w13-tb" data-tauri-drag-region><span class="w13-tb-t" data-tauri-drag-region>Trellis</span>${b("minimize", T("min", "Minimise"), "M2 6h8")}${b("toggle_maximize", T("max", "Maximise"), "M2.5 2.5h7v7h-7z")}${b("close", Lk("common.close", "Close"), "M3 3l6 6M9 3l-6 6")}</div>`;
  }

  /* ================================================================ 249: local REST API */
  const STATUSES = ["inbox", "next", "waiting", "someday", "reference", "done", "archived"];
  const strArr = v => Array.isArray(v) && v.every(x => typeof x === "string") && v.length <= 100;
  const dOrNull = v => v === null || (typeof v === "string" && DATE.test(v));
  const TASK_FIELDS = {
    title: v => typeof v === "string" && v.trim().length > 0 && v.length <= 500, notes: v => typeof v === "string" && v.length <= 100000,
    status: v => STATUSES.includes(v), projectId: v => v === null || typeof v === "string", sectionId: v => v === null || typeof v === "string", areaId: v => v === null || typeof v === "string",
    contexts: strArr, tags: strArr, priority: v => Number.isInteger(v) && v >= 0 && v <= 5, energy: v => v === null || ["low", "medium", "high"].includes(v),
    assignee: v => typeof v === "string" && v.length <= 200, estimate: v => v === null || (typeof v === "number" && v >= 0 && v < 1e6),
    start: dOrNull, due: dOrNull, end: dOrNull, reviewAt: dOrNull, planned: dOrNull, focused: v => typeof v === "boolean", starred: v => typeof v === "boolean",
    location: v => typeof v === "string" && v.length <= 500, percent: v => typeof v === "number" && v >= 0 && v <= 100,
    recurrence: v => v === null || (typeof v === "object" && !Array.isArray(v) && typeof v.freq === "string"),
  };
  const PROJECT_FIELDS = { name: v => typeof v === "string" && v.trim().length > 0 && v.length <= 300, notes: v => typeof v === "string" && v.length <= 100000, status: v => ["active", "someday", "waiting", "archived", "completed"].includes(v),
    color: v => v === null || (typeof v === "string" && v.length <= 32), areaId: v => v === null || typeof v === "string", due: dOrNull, start: dOrNull, reviewAt: dOrNull, focused: v => typeof v === "boolean", favorite: v => typeof v === "boolean" };
  class ApiError extends Error { constructor(status, code, msg) { super(msg || code); this.status = status; this.code = code; } }
  /** Local API: keep only the fields of input that table lists (title optional), each checked by its validator;
   * contexts and tags are lower-cased without their @ # + prefix. Throws ApiError 400 for a non-object or an invalid
   * value. */
  function clean(input, table, { allowTitle = true } = {}) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ApiError(400, "bad_request", "send a JSON object");
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (!Object.prototype.hasOwnProperty.call(table, k) || (k === "title" && !allowTitle)) continue;
      if (!table[k](v)) throw new ApiError(400, "bad_request", "invalid value for " + k);
      out[k] = k === "contexts" || k === "tags" ? v.map(x => x.toLowerCase().replace(/^[@#+]/, "")) : v;
    }
    return out;
  }
  /** Whether task t matches every word of q in its title, notes, assignee, location, tags or contexts
   * (case-insensitive; a leading @ or # is ignored). No q matches everything. */
  const textMatch = (t, q) => { if (!q) return true; const hay = [t.title, t.notes, t.assignee, t.location, ...(t.tags || []), ...(t.contexts || [])].filter(Boolean).join(" ").toLowerCase(); return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w.replace(/^[@#]/, ""))); };
  const truthy = v => v === "1" || v === "true" || v === "yes";
  /** Compare two strings in constant time (for the local API token). */
  const ctEq = (a, b) => { a = String(a || ""); b = String(b || ""); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i % (a.length || 1)) || 0) ^ (b.charCodeAt(i % (b.length || 1)) || 0); return d === 0 && a.length > 0; };

  /* ---------- the routes ----------
   * Each route is one function of the request R: {A (o.app), cfg, H (headers), method, full (path with query), q (query),
   * seg (path segments), id (the second segment), body (an object), out(status, body, headers)}. */
  const notFound = () => { throw new ApiError(404, "not_found"); };
  const badRequest = message => { throw new ApiError(400, "bad_request", message); };
  /** The part of a list the query asks for (limit, offset). */
  const pageOf = (q, list) => { const limit = Math.min(1000, Math.max(1, parseInt(q.limit, 10) || 200)), offset = Math.max(0, parseInt(q.offset, 10) || 0); return { items: list.slice(offset, offset + limit), total: list.length, limit, offset }; };
  /** Answer one page of a list, under its name. */
  const sendList = (R, name, list) => { const pg = pageOf(R.q, list); return R.out(200, { [name]: pg.items, total: pg.total, limit: pg.limit, offset: pg.offset }); };
  /** Answer one record with its version. */
  const sendOne = (R, x, status = 200) => R.out(status, x, { ETag: version(x) });
  /** Refuse a change made to another version of the record than the one If-Match names. */
  const ifMatch = (R, x, code = "task_version_conflict") => { const h = R.H["if-match"]; if (h && h.trim() !== "*" && !tagList(h).includes(version(x))) throw new ApiError(412, code); };
  /** The task of the path (withDeleted: also one in the Trash), or 404. */
  const taskOf = (R, withDeleted) => { const t = R.A.task(R.id); if (!t || (t.deletedAt && !withDeleted)) throw new ApiError(404, "not_found", "task not found"); return t; };
  const nameHas = (x, text) => String(x.name || "").toLowerCase().includes(text.toLowerCase());

  /** Whether the caller's If-None-Match names this answer (400 when the header is malformed). */
  function isUnchanged(R, tag) {
    const inm = R.H["if-none-match"];
    if (!inm) return false;
    const v = String(inm).trim();
    if (v !== "*" && !v.split(",").every(x => /^\s*(W\/)?"[\x21\x23-\x7e]*"\s*$/.test(x))) badRequest("malformed If-None-Match");
    return v === "*" || tagList(v).includes(tag);
  }
  /** The tasks the query asks for, oldest first: open ones unless status, all or deleted say otherwise. */
  function tasksFor({ A, q }) {
    const del = truthy(q.deleted), all = truthy(q.all);
    const inState = t => (q.status ? t.status === q.status : all || del || !isDone(t));
    let list = A.tasks().filter(t => (del || !t.deletedAt) && inState(t) && textMatch(t, q.query || ""));
    if (q.projectId !== undefined) list = list.filter(t => (t.projectId || null) === (q.projectId || null));
    if (q.isFocusedToday !== undefined) list = list.filter(t => !!VS(t, "focused") === truthy(q.isFocusedToday));
    return list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
  }
  /** GET /tasks: one page with each task's version; 304 when the caller has this answer already. */
  function listTasks(R) {
    if (R.q.status && !STATUSES.includes(R.q.status)) badRequest("unknown status");
    const pg = pageOf(R.q, tasksFor(R));
    const res = { tasks: pg.items, total: pg.total, limit: pg.limit, offset: pg.offset, versions: Object.fromEntries(pg.items.map(t => [t.id, version(t)])) };
    const tag = version({ q: R.full, res }), headers = { ETag: tag, "Cache-Control": "private, no-cache" };
    return isUnchanged(R, tag) ? R.out(304, null, headers) : R.out(200, res, headers);
  }
  /** POST /tasks: quick-add text (input) or a title, with more fields in props. */
  function addTask(R) {
    const { A, body } = R;
    const props = body.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
    const extra = clean(props, TASK_FIELDS, { allowTitle: false });
    if (typeof body.input === "string" && body.input.trim()) return quickAddTask(R, extra);
    if (typeof body.title !== "string" || !body.title.trim()) badRequest("send title or quick-add input");
    return sendOne(R, A.create(Object.assign({ title: body.title.trim().slice(0, 500) }, extra, "status" in extra ? {} : { status: "inbox" })), 201);
  }
  /** Add a task from quick-add text, then set the extra fields. */
  function quickAddTask(R, extra) {
    const { A, body } = R;
    if (body.input.length > 2000) badRequest("input is too long");
    const t = A.quickAdd(body.input.trim(), {}); if (!t) badRequest();
    return sendOne(R, Object.keys(extra).length ? A.update(t.id, extra) || t : t, 201);
  }
  const getTask = R => sendOne(R, taskOf(R, truthy(R.q.deleted)));
  /** PATCH /tasks/{id}: change the fields sent. */
  function patchTask(R) {
    ifMatch(R, taskOf(R));
    const patch = clean(R.body, TASK_FIELDS);
    if (patch.projectId && !R.A.project(patch.projectId)) badRequest("projectId does not reference a live project");
    return sendOne(R, R.A.update(R.id, patch) || taskOf(R, true));
  }
  /** DELETE /tasks/{id}: move the task to the Trash, when Settings allow it. */
  function deleteTask(R) {
    if (!R.cfg.allowDelete) throw new ApiError(403, "delete_not_allowed", "turn on Allow moving to Trash");
    ifMatch(R, taskOf(R)); R.A.trash(R.id);
    return R.out(200, { ok: true, task: taskOf(R, true) });
  }
  /** POST /tasks/{id}/complete → the task and the next one of its series, if completing made one. */
  function completeTask(R) {
    const { A, id } = R;
    ifMatch(R, taskOf(R));
    const before = new Set(A.tasks().map(x => x.id)); A.complete(id);
    const task = taskOf(R, true), next = A.tasks().find(x => !before.has(x.id) && (x.relations || []).some(r => r.taskId === id)) || null;
    return R.out(200, { task, next }, { ETag: version(task) });
  }
  /** POST /tasks/{id}/archive, when Settings allow it. */
  function archiveTask(R) {
    if (!R.cfg.allowArchive) throw new ApiError(403, "archive_not_allowed", "turn on Allow archiving");
    ifMatch(R, taskOf(R)); R.A.archive(R.id);
    return sendOne(R, taskOf(R, true));
  }
  /** POST /tasks/{id}/restore: take the task out of the Trash. */
  function restoreTask(R) {
    const t = R.A.task(R.id) || notFound();
    if (t.deletedAt) R.A.restore(R.id);
    return sendOne(R, taskOf(R, true));
  }
  /** Whether a repeating task already went on as a later copy (reopening it would make two). */
  const hasLiveCopy = (A, t) => (t.relations || []).some(r => r.kind === "copiedto" && A.task(r.taskId) && !A.task(r.taskId).deletedAt);
  /** POST /tasks/{id}/reopen: make a done, archived or cancelled task open again, with the status sent (next). */
  function reopenTask(R) {
    const { A, id, body } = R, status = body.status == null ? "next" : body.status;
    if (!["next", "inbox", "waiting", "someday"].includes(status)) badRequest("status must be next, inbox, waiting or someday");
    const t = A.task(id) || notFound();
    if (t.deletedAt) throw new ApiError(409, "task_in_trash");
    ifMatch(R, t);
    if (!isDone(t) && !t.cancelled) return sendOne(R, t);
    if (t.recurrence && hasLiveCopy(A, t)) throw new ApiError(409, "recurring_terminal");
    A.reopen(id, status);
    return sendOne(R, taskOf(R));
  }

  /** GET /projects, by name when a query is sent. */
  const listProjects = R => sendList(R, "projects", R.A.projects().filter(p => truthy(R.q.deleted) || !p.deletedAt).filter(p => !R.q.query || nameHas(p, R.q.query)));
  /** POST /projects: a new project; it needs a name. */
  function addProject(R) {
    const f = clean(R.body, PROJECT_FIELDS); if (!f.name) badRequest("name is required");
    return sendOne(R, R.A.createProject(f), 201);
  }
  /** The live project of the path, or 404. */
  const projectOf = R => { const p = R.id && R.A.project(R.id); return p && !p.deletedAt ? p : notFound(); };
  const getProject = R => sendOne(R, projectOf(R));
  /** PATCH /projects/{id}: change the fields sent. */
  function patchProject(R) {
    const p = projectOf(R);
    ifMatch(R, p, "project_version_conflict");
    Object.assign(p, clean(R.body, PROJECT_FIELDS), { updatedAt: Date.now() }); R.A.saveProject(p);
    return sendOne(R, p);
  }

  /** The areas of the settings (an empty list is put there when there is none). */
  const areasOf = ({ A }) => { const st = A.settings(); return Array.isArray(st.areas) ? st.areas : (st.areas = []); };
  const listAreas = R => sendList(R, "areas", areasOf(R).filter(a => a && (truthy(R.q.deleted) || !a.deletedAt)));
  /** POST /areas: an area of that name is given back (out of the Trash when it was there) before a new one is made. */
  function addArea(R) {
    const { A, body, out } = R, areas = areasOf(R);
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : ""; if (!name) badRequest("name is required");
    const same = a => a && String(a.name || "").trim().toLowerCase() === name.toLowerCase();
    const live = areas.find(a => same(a) && !a.deletedAt); if (live) return out(200, Object.assign({}, live, { existing: true }));
    const gone = areas.find(a => same(a) && a.deletedAt);
    if (gone) { delete gone.deletedAt; gone.updatedAt = Date.now(); A.saveSettings(); return out(200, Object.assign({}, gone, { existing: true, restored: true })); }
    const a = { id: A.newId(), name, color: typeof body.color === "string" ? body.color.slice(0, 32) : null, updatedAt: Date.now() }; areas.push(a); A.saveSettings(); return out(201, a);
  }

  const sectionOut = (p, s) => Object.assign({ projectId: p.id }, s, { name: s.title || s.name || "" });
  /** The sections of a project with this title (case ignored), without one of them. */
  const sectionsNamed = (p, title, except) => (p.sections || []).filter(s => s && s !== except && String(s.title || s.name || "").trim().toLowerCase() === String(title).trim().toLowerCase());
  /** The title a request sends (title or name), or undefined. */
  const titleOf = body => { const v = body.title ?? body.name; return typeof v === "string" ? v.trim().slice(0, 200) : undefined; };
  /** GET /sections: the live sections of every live project, or of one. */
  function listSections(R) {
    const projects = R.A.projects().filter(p => !p.deletedAt && (!R.q.projectId || p.id === R.q.projectId));
    return sendList(R, "sections", projects.flatMap(p => (p.sections || []).filter(s => s && !s.deletedAt).map(s => sectionOut(p, s))));
  }
  /** POST /sections: a section of that title is given back before a new one is made. */
  function addSection(R) {
    const { A, body, out } = R, title = titleOf(body);
    const p = body.projectId && A.project(String(body.projectId)); if (!p || p.deletedAt) throw new ApiError(404, "not_found", "project not found");
    if (!title) badRequest("title is required");
    const ex = sectionsNamed(p, title).find(s => !s.deletedAt); if (ex) return out(200, Object.assign(sectionOut(p, ex), { existing: true }));
    const s = { id: A.newId(), title, updatedAt: Date.now() }; p.sections = (p.sections || []).concat([s]); p.updatedAt = Date.now(); A.saveProject(p); return out(201, sectionOut(p, s));
  }
  /** The live section of the path and its project, {p, s}, or 404. */
  function sectionOf({ A, id }) {
    for (const p of A.projects()) { const s = (p.sections || []).find(x => x && x.id === id && !x.deletedAt); if (s) return { p, s }; }
    return notFound();
  }
  /** PATCH /sections/{id}: another title, not one another live section of the project has. */
  function patchSection(R) {
    const title = titleOf(R.body), { p, s } = sectionOf(R);
    if (title !== undefined) {
      if (!title) badRequest("title is required");
      if (sectionsNamed(p, title, s).some(x => !x.deletedAt)) throw new ApiError(409, "section_name_conflict");
      s.title = title;
    }
    s.updatedAt = Date.now(); p.updatedAt = Date.now(); R.A.saveProject(p); return R.out(200, sectionOut(p, s));
  }

  /** GET /people. */
  const listPeople = R => { const people = (R.A.settings().people || []).filter(p => p && (truthy(R.q.deleted) || !p.deletedAt)); return R.out(200, { people, total: people.length }); };
  /** GET /search: the live tasks and projects that match. */
  function search({ A, q, out }) {
    const query = q.query || q.q || ""; const lim = Math.min(1000, Math.max(1, parseInt(q.limit, 10) || 50));
    const tasks = A.tasks().filter(t => !t.deletedAt && textMatch(t, query)); const projects = A.projects().filter(p => !p.deletedAt && (!query || nameHas(p, query)));
    return out(200, { query, tasks: tasks.slice(0, lim), projects: projects.slice(0, lim), taskTotal: tasks.length, projectTotal: projects.length });
  }
  /** GET / and /health: what this server can do with the settings as they are. */
  const health = ({ cfg, out }) => out(200, { ok: true, app: "trellis", readOnly: !cfg.allowChanges, capabilities: { taskVersions: true, reopen: true, restore: true, people: true, sectionCreate: true, sectionRename: true, archive: !!cfg.allowArchive, delete: !!cfg.allowDelete } });

  /** The routes by their first path segment: list = /x and item = /x/{id}, by method; actions = POST /x/{id}/{action}. */
  const ROUTES = {
    tasks: {
      list: { GET: listTasks, POST: addTask }, item: { GET: getTask, PATCH: patchTask, DELETE: deleteTask },
      actions: { complete: completeTask, archive: archiveTask, restore: restoreTask, reopen: reopenTask },
    },
    projects: { list: { GET: listProjects, POST: addProject }, item: { GET: getProject, PATCH: patchProject } },
    areas: { list: { GET: listAreas, POST: addArea } },
    sections: { list: { GET: listSections, POST: addSection }, item: { PATCH: patchSection } },
    people: { list: { GET: listPeople } },
    search: { list: { GET: search } },
  };
  const own = (table, key) => (table && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined); // names come from outside
  /** The route of a request; anything the table does not name is 404. */
  function routeOf(method, seg) {
    if (!seg.length || (seg[0] === "health" && seg.length === 1)) return health;
    const routes = own(ROUTES, seg[0]) || {};
    if (seg.length === 1) return own(routes.list, method) || notFound;
    if (seg.length === 2) return own(routes.item, method) || notFound;
    return (seg.length === 3 && method === "POST" && own(routes.actions, seg[2])) || notFound;
  }
  /** Answer one checked request (see createApi) with the app o.app. Throws ApiError for a refusal. */
  async function route(A, { method, full, H, body, cfg, out }) {
    const [path, qs] = full.split("?"), q = {}; new URLSearchParams(qs || "").forEach((v, k) => { q[k] = v; });
    const seg = path.replace(/(?<!\/)\/+$/, "").split("/").filter(Boolean).map(s => decodeURIComponent(s));
    return routeOf(method, seg)({ A, cfg, H, method, full, q, seg, id: seg[1], body, out });
  }

  /**
   * o.cfg() → {token, port, allowChanges, allowArchive, allowDelete, origin}; o.locked() → App Lock is locked;
   * o.app: {tasks(), task(id), projects(), project(id), settings(), saveSettings(), saveProject(p), quickAdd(input, defaults),
   *   create(fields), update(id, patch), complete(id), archive(id), trash(id), restore(id), reopen(id, status), createProject(f), newId()}.
   * handle({method, path, headers (lower-case names), body (string)}) → {status, headers, body (object | null)}.
   */
  function createApi(o) {
    const hits = []; const now = o.now || (() => Date.now());
    async function handle(req) {
      const cfg = o.cfg() || {}; const H = req.headers || {};
      const cors = cfg.origin && H.origin === cfg.origin ? { "Access-Control-Allow-Origin": cfg.origin, Vary: "Origin", "Access-Control-Expose-Headers": "ETag" } : {};
      const out = (status, body, headers) => ({ status, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, cors, headers || {}), body: body === undefined ? null : body });
      const fail = (status, error, message) => out(status, Object.assign({ error }, message ? { message } : {}));
      // DNS rebinding: only 127.0.0.1:<port> or localhost:<port>; no other site's page (no Origin unless the one allowed)
      const host = String(H.host || "").toLowerCase();
      if (host !== `127.0.0.1:${cfg.port}` && host !== `localhost:${cfg.port}`) return fail(421, "misdirected", "use http://127.0.0.1:" + cfg.port);
      if (H.origin && H.origin !== cfg.origin) return fail(403, "origin_not_allowed");
      const method = String(req.method || "GET").toUpperCase();
      if (method === "OPTIONS") return cfg.origin && H.origin === cfg.origin ? out(204, null, { "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE", "Access-Control-Allow-Headers": "Authorization, Content-Type, If-Match, If-None-Match", "Access-Control-Max-Age": "600" }) : fail(403, "origin_not_allowed");
      if (o.locked && o.locked()) return fail(503, "locked", "unlock Trellis first");
      const m = /^Bearer\s+(\S+)\s*$/i.exec(String(H.authorization || ""));
      if (!m || !ctEq(m[1], cfg.token)) return fail(401, "unauthorized", "send Authorization: Bearer <token> from Settings → Local API");
      const t0 = now(); while (hits.length && t0 - hits[0] > 1000) hits.shift();
      if (hits.length >= 20) return fail(429, "too_many_requests"); hits.push(t0);
      if (req.body && req.body.length > 1024 * 1024) return fail(413, "too_large");
      const write = !(method === "GET" || method === "HEAD");
      if (write && !cfg.allowChanges) return fail(403, "read_only", "turn on Allow changes in Settings → Local API");
      let body = null;
      // inbound boundary: a JSON object (depth / size capped, no prototype keys or NUL); the routes check each field they use
      if (write && req.body) { const v = IN.json("local.api", req.body, { type: "object", extra: "allow", maxKeys: 1024 }, { maxBytes: 1048576, maxDepth: 32 }); if (v === undefined) return fail(400, "bad_json"); body = v; }
      try { return await route(o.app, { method, full: req.path || "/", H, body: body || {}, cfg, out }); }
      catch (e) { if (e instanceof ApiError) return fail(e.status, e.code, e.message !== e.code ? e.message : undefined); return fail(500, "internal_error"); }
    }
    return { handle };
  }

  /* ================================================================ 201: push tasks to a device calendar */
  const MARK = id => "trellis:task/" + id;
  /** Add min minutes to a local "YYYY-MM-DDTHH:MM" time and return it in the same format. */
  const addMin = (s, min) => { const [d, t] = s.split("T"); const [y, mo, da] = d.split("-").map(Number); const [h, mi] = t.split(":").map(Number); const x = new Date(y, mo - 1, da, h, mi + min); const p = n => String(n).padStart(2, "0"); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
  /** The event a task should have, or null: live, open, not reference, with a start or a due date. */
  function eventFor(t) {
    if (!t || t.deletedAt || isDone(t) || t.status === "reference" || t.cancelled) return null;
    const base = { taskId: t.id, title: String(t.title || "").slice(0, 500), notes: String(t.notes || "").slice(0, 8000), location: String(t.location || "").slice(0, 500), marker: MARK(t.id) };
    if (t.start && DATE.test(t.start) && t.start.length > 10) { const dur = t.estimate > 0 ? Math.min(t.estimate, 24 * 60) : 30; return Object.assign(base, { allDay: false, start: t.start, end: addMin(t.start, dur) }); }
    const d = (t.start && DATE.test(t.start) ? t.start : t.due && DATE.test(t.due) ? t.due : "").slice(0, 10);
    return d ? Object.assign(base, { allDay: true, start: d, end: d }) : null;
  }
  /** cal: {available, requestAccess(), targets() → [{id, title, account, writable}], upsert(ev) → {eventId}, delete({calendarId, eventId, marker}) → {deleted}, find?({calendarId, marker}) → eventId|null}.
   *  meta: {get() → state, set(state)} (device meta "calPush", never synced). */
  function createCalPush({ cal, meta, tasks, confirm = async () => true, notify = () => {}, debounceMs = 10000, timers = G }) {
    const state = () => Object.assign({ enabled: false, targetId: null, targetName: "", map: {}, hashes: {} }, meta.get() || {});
    const save = s => meta.set({ enabled: !!s.enabled, targetId: s.targetId || null, targetName: s.targetName || "", map: s.map || {}, hashes: s.hashes || {} });
    let timer = null, running = null;
    async function removeAll(s, calendarId) {
      for (const [taskId, eventId] of Object.entries(s.map)) { try { await cal.delete({ calendarId, eventId, marker: MARK(taskId) }); } catch (e) { /* gone already */ } }
      s.map = {}; s.hashes = {};
    }
    async function sync() {
      if (running) return running;
      running = (async () => {
        const s = state(); if (!s.enabled || !s.targetId) return { skipped: true };
        const want = {}; (tasks() || []).forEach(t => { const ev = eventFor(t); if (ev) want[t.id] = ev; });
        let up = 0, del = 0; const errors = [];
        for (const [id, ev] of Object.entries(want)) {
          const h = version(ev); if (s.map[id] && s.hashes[id] === h) continue;
          try {
            let eventId = s.map[id] || null;
            if (!eventId && cal.find) eventId = (await cal.find({ calendarId: s.targetId, marker: ev.marker })) || null; // adopt our own event made on another device
            const r = await cal.upsert(Object.assign({ calendarId: s.targetId, eventId }, ev));
            s.map[id] = (r && (r.eventId || r.id)) || eventId; s.hashes[id] = h; up++;
          } catch (e) { errors.push(String((e && e.message) || e)); }
        }
        for (const id of Object.keys(s.map)) {
          if (want[id]) continue;
          try { await cal.delete({ calendarId: s.targetId, eventId: s.map[id], marker: MARK(id) }); del++; } catch (e) { errors.push(String((e && e.message) || e)); }
          delete s.map[id]; delete s.hashes[id];
        }
        save(s);
        if (errors.length) notify(T("calFail", "Couldn't write to {name}: {msg}", { name: s.targetName || s.targetId, msg: errors[0].slice(0, 160) }));
        return { upserts: up, deletes: del, errors };
      })();
      try { return await running; } finally { running = null; }
    }
    function schedule() { if (timer) timers.clearTimeout(timer); timer = timers.setTimeout(() => { timer = null; sync().catch(() => {}); }, debounceMs); }
    async function setTarget(id, name) {
      const s = state(); if (s.targetId === id) return true;
      if (s.targetId && Object.keys(s.map).length) { if (!(await confirm(T("calMove", "Move the pushed events to the new calendar?")))) return false; await removeAll(s, s.targetId); }
      s.targetId = id; s.targetName = name || ""; save(s); if (s.enabled) await sync(); return true;
    }
    async function setEnabled(on) {
      const s = state();
      if (on) { if (cal.requestAccess) { const ok = await cal.requestAccess(); if (ok === false) return false; } s.enabled = true; save(s); await sync(); return true; }
      if (Object.keys(s.map).length && (await confirm(T("calRemove", "Remove the events Trellis pushed?"), true))) await removeAll(s, s.targetId);
      s.enabled = false; save(s); return true;
    }
    async function targets() { return ((await cal.targets()) || []).filter(c => c && c.writable !== false); }
    return { sync, schedule, setTarget, setEnabled, targets, state };
  }

  /* ================================================================ 27 / 246: App Group queue and snapshot (iOS) */
  const OK_TYPE = /^(image\/(png|jpeg|gif|heic|heif|webp)|application\/pdf)$/;
  const MAX_FILE = 20 * 1024 * 1024;
  // a queued capture from the share extension / Shortcuts (inbound boundary): only these fields, each within its cap
  const QT = IN.optText; // optional, nullable text of at most max characters
  const QUEUE_ITEM = { type: "object", extra: "drop", keys: { url: QT(4096), text: QT(200000, true), title: QT(4096), note: QT(200000, true), due: QT(32), project: QT(1000),
    confirm: { type: "boolean", optional: true }, tags: { type: "array", max: 200, optional: true, items: QT(1000) },
    attachments: { type: "array", max: 50, optional: true, items: { type: "object", extra: "drop", keys: { file: QT(256), type: QT(256), size: { type: "number", min: 0, max: 1e12, optional: true }, name: QT(1024) } } } } };
  /** One queued capture → task fields (no store writes here). */
  function captureFields(item) {
    if (!item || typeof item !== "object") return null;
    const s = (v, n) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, n) : "");
    const url = s(item.url, 2000); const text = s(item.text, 20000); const title0 = s(item.title, 500);
    const okUrl = url && /^https?:\/\//i.test(url) && safeHref(url) ? url : "";
    const firstLine = (text.split("\n").find(l => l.trim()) || "").trim();
    const title = (title0 || firstLine.slice(0, 500) || okUrl || "").trim(); if (!title) return null;
    const notes = [s(item.note, 20000), title0 || !firstLine ? text : text.split("\n").slice(text.split("\n").findIndex(l => l.trim()) + 1).join("\n").trim()].filter(Boolean).join("\n\n");
    const f = { title, notes, status: "inbox" };
    if (okUrl) f.links = [{ url: okUrl, title: title0 || "" }]; // a supplied title: no page-title lookup (N1)
    if (Array.isArray(item.tags)) f.tags = item.tags.filter(x => typeof x === "string").map(x => x.toLowerCase().replace(/^[#+@]/, "").trim().slice(0, 60)).filter(Boolean).slice(0, 20);
    if (typeof item.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.due)) f.due = item.due;
    if (typeof item.project === "string" && item.project.trim()) f.projectName = item.project.trim().slice(0, 300);
    f.files = (Array.isArray(item.attachments) ? item.attachments : []).filter(a => a && typeof a.file === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(a.file) && OK_TYPE.test(String(a.type || "")) && Number(a.size) > 0 && Number(a.size) <= MAX_FILE).slice(0, 5)
      .map(a => ({ file: a.file, type: a.type, size: Number(a.size), name: String(a.name || a.file).replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 120) }));
    return f;
  }
  /** Import every queued item (list "queue"), oldest first; each file is removed after its task exists. → number imported. */
  async function importQueue({ appGroup, app }) {
    const names = ((await appGroup.list("queue")) || []).filter(n => /^[A-Za-z0-9._-]{1,120}\.json$/.test(n)).sort();
    let n = 0;
    for (const name of names) {
      let item = null; try { item = IN.json("native.queue", await appGroup.read("queue/" + name), QUEUE_ITEM, { maxBytes: 4194304, maxDepth: 8 }) || null; } catch (e) { item = null; }
      const f = captureFields(item);
      if (f) {
        if (item.confirm && app.openCapture) { app.openCapture([f.title].concat((f.tags || []).map(x => "#" + x), f.projectName ? ["+" + f.projectName.replace(/\s+/g, "_")] : []).join(" ")); }
        else {
          const files = f.files; delete f.files;
          if (f.projectName) { const p = app.projectByName(f.projectName); if (p) f.projectId = p.id; delete f.projectName; }
          const t = app.create(f);
          for (const a of files) { try { const b64 = await appGroup.readFile("queue/" + a.file); await app.attach(t, a, b64); } catch (e) { /* the task keeps its text */ } try { await appGroup.remove("queue/" + a.file); } catch (e) { /* */ } }
          n++;
        }
      }
      await appGroup.remove("queue/" + name);
    }
    return n;
  }
  const SNAP_LISTS = ["inbox", "focus", "next", "waiting", "someday"];
  /** The read-only snapshot for "Get tasks": per list, at most 50 items of {id, title, status, due}. */
  function snapshotOf(lists, savedAt) {
    const out = { v: 1, savedAt: savedAt || Date.now(), lists: {} };
    SNAP_LISTS.forEach(k => { out.lists[k] = ((lists && lists[k]) || []).slice(0, 50).map(t => ({ id: String(t.id), title: String(t.title || "").slice(0, 200), status: String(t.status || ""), due: t.due || null })); });
    return out;
  }
  /** After a save: write the snapshot, or remove it while App Lock is on (no data leaves the app then). */
  async function writeSnapshot({ appGroup, lockOn, lists }) {
    // "locked" tells the Get tasks intent to answer "Unlock Trellis first" (it holds no data)
    if (lockOn) { try { await appGroup.remove("snapshot"); } catch (e) { await appGroup.write("snapshot", JSON.stringify(snapshotOf(null))); } await appGroup.write("locked", "1").catch(() => {}); return false; }
    await appGroup.write("snapshot", JSON.stringify(snapshotOf(lists)));
    await appGroup.remove("locked").catch(() => {});
    return true;
  }

  /** The queue is drained on start and on every resume (p.onResume); the snapshot is written 2 s after a change. */
  function wireAppGroup(p, app, { lockOn, lists, delayMs = 2000, timers = G }) {
    const drain = () => importQueue({ appGroup: p.appGroup, app }).catch(() => 0);
    let t = null;
    const snap = () => { if (t) timers.clearTimeout(t); t = timers.setTimeout(() => { t = null; writeSnapshot({ appGroup: p.appGroup, lockOn: lockOn(), lists: lists() }).catch(() => {}); }, delayMs); };
    if (p.onResume) p.onResume(drain);
    if (p.appGroup.onChange) p.appGroup.onChange(drain); // an intent added to the queue while the app runs
    return { drain, snap };
  }

  /* ================================================================ 244: Email capture (IMAP) card */
  const IM = { cfg: null, msg: "", busy: false, loaded: false, server: null };
  /** Call the Email capture (IMAP) API on the user's sync server with its token; resolves to the JSON answer or throws
   * with the server's error. */
  async function imapApi(method, path, body) {
    const s = IM.server; if (!s) throw new Error(T("needServer", "Needs your Trellis Sync server (Settings → Sync)."));
    const r = await fetch(s.base + "/v1/integrations/imap" + path, { method, headers: Object.assign({ Authorization: "Bearer " + s.token }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = IN.json("server.api", await r.text().catch(() => ""), { type: "object", extra: "allow" }, { maxBytes: 4194304, maxDepth: 16 }) || {}; // inbound boundary
    if (!r.ok) throw new Error((typeof j.error === "string" && j.error.slice(0, 300)) || "HTTP " + r.status);
    return j;
  }
  /** Settings → Integrations → Email capture (IMAP): loads the server's settings first; without a sync server a note;
   * else the mail server, account, app password, folder and enable fields, the last check's status and Check now / turn
   * off. */
  function imapHTML() {
    if (!IM.loaded) { setTimeout(imapLoad, 0); return `<p class="muted">…</p>`; }
    if (!IM.server) return `<p class="muted">${esc(T("needServer", "Needs your Trellis Sync server (Settings → Sync)."))}</p>`;
    const c = IM.cfg || {}; const d = c.configured ? c : Object.assign({ port: 993, folder: "Trellis", enabled: true }, c.defaults || {});
    const st = c.status || {};
    const when = st.lastCheck ? new Date(st.lastCheck).toLocaleString() : "—";
    return `<p class="muted" style="margin:0;font-size:12px">${esc(T("imapSub", "Trellis checks one mail folder and adds each new message to your Inbox. It never deletes, moves or marks mail. Anyone who can put mail in that folder can add tasks."))}</p>
      <p class="muted" style="margin:0;font-size:12px">${esc(T("imapPass", "Use an app password: your normal password usually won't work. Outlook.com and Microsoft 365 don't allow this; use Email to Trellis instead."))}</p>
      <form class="stack" data-form="w13d-imap"><div class="fl-grid">
        <label class="fl-field">${esc(T("host", "Mail server"))}<input class="ctl" name="host" required placeholder="imap.example.com" value="${esc(d.host || "")}" autocomplete="off"></label>
        <label class="fl-field">${esc(T("port", "Port"))}<input class="ctl" name="port" type="number" min="1" max="65535" value="${esc(d.port || 993)}" style="max-width:120px"></label>
        <label class="fl-field">${esc(T("user", "User name"))}<input class="ctl" name="user" required value="${esc(d.user || "")}" autocomplete="off"></label>
        <label class="fl-field">${esc(T("password", "App password"))}<input class="ctl" name="password" type="password" autocomplete="new-password" ${c.hasPassword ? `placeholder="••••••••"` : "required"}></label>
        <label class="fl-field">${esc(Lk("dx.org.folder", "Folder"))}<input class="ctl" name="folder" value="${esc(d.folder || "Trellis")}"></label></div>
        <label class="switch"><input type="checkbox" name="enabled" ${d.enabled !== false ? "checked" : ""}><span>${esc(T("watch", "Watch this folder"))}</span></label>
        <label class="switch"><input type="checkbox" name="importExisting" ${d.importExisting ? "checked" : ""}><span>${esc(T("existing", "Also import mail already in the folder"))}</span></label>
        <div class="fl-inline"><button type="submit" class="btn primary" ${IM.busy ? "disabled" : ""}>${esc(T("saveTest", "Save and test"))}</button>${c.configured ? `<button type="button" class="btn" data-act="w13d-imap-check" ${IM.busy ? "disabled" : ""}>${esc(T("checkNow", "Check now"))}</button><button type="button" class="btn danger" data-act="w13d-imap-off">${esc(Lk("w5b.obsOff", "Disconnect"))}</button>` : ""}</div></form>
      ${c.configured ? `<p class="muted" role="status" style="margin:0;font-size:12px">${esc(T("status", "Last check {when} · {count} imported", { when, count: st.imported || 0 }))}${st.lastError ? ` · ${esc(T("lastError", "Last error: {msg}", { msg: st.lastError.message || st.lastError.code }))}` : ""}</p>` : ""}
      ${IM.msg ? `<p class="muted" role="alert" style="margin:0;font-size:12px">${esc(IM.msg)}</p>` : ""}`;
  }
  const refresh = () => { if (isFn(G.refreshSettings)) G.refreshSettings(); };
  /** Find the sync server and read its IMAP settings, then redraw (an error becomes the card's message). */
  async function imapLoad() {
    try { IM.server = G.W6D && G.W6D.syncServer ? await G.W6D.syncServer() : null; IM.cfg = IM.server ? await imapApi("GET", "") : null; } catch (e) { IM.msg = String(e.message || e); }
    IM.loaded = true; refresh();
  }
  /** Run an IMAP card action with the busy state and its error shown, redrawing before and after. */
  async function imapRun(fn) { IM.busy = true; IM.msg = ""; refresh(); try { await fn(); } catch (e) { IM.msg = String(e.message || e); } IM.busy = false; refresh(); }

  /* ================================================================ wiring (browser) */
  const P = () => get(() => TrellisPlatform) || null;
  const UI = { win: null, api: null };
  /** Register the native shell's Settings sections once: Email capture always; the Window and Local API cards in the
   * desktop app; the device calendar card where platform.cal exists (or a not-available note on desktop). */
  function sections() {
    const SECS = get(() => SETTINGS_SECTIONS); if (!SECS) return;
    const add = (id, cat, title, html) => { if (SECS.some(x => x.id === id)) return; SECS.push({ id, title, html }); try { G.SETTINGS_CATEGORY_OF[id] = cat; } catch (e) { /* older settings */ } };
    const p = P(); const e = p && p.env ? p.env() : {};
    add("w13d-imap", "integrations", () => T("imapTitle", "Email capture (IMAP)"), imapHTML);
    if (e.tauri) {
      add("w13d-win", "general", () => T("winTitle", "Window"), () => (UI.win ? windowPrefsHTML(UI.win) : "…"));
      add("w13d-api", "integrations", () => T("apiTitle", "Local API"), apiHTML);
    }
    if (p && p.cal) add("w13d-cal", "calendar", () => T("calTitle", "Push tasks to a device calendar"), calHTML);
    else if (e.tauri) add("w13d-cal", "calendar", () => T("calTitle", "Push tasks to a device calendar"), () => `<p class="muted" style="margin:0;font-size:12px">${esc(T("calNone", "Not available on this device. Use the calendar feed or Google / Outlook sync instead."))}</p>`);
  }
  /** Settings → Integrations → Local API (desktop): the switch, port, token with Copy and Regenerate, what scripts may
   * change (edits, archiving, Trash) and an optional allowed web origin. */
  function apiHTML() {
    const a = UI.api; if (!a) return "…";
    const sw = (k, label) => `<label class="switch"><input type="checkbox" data-act-change="w13d-api" data-k="${k}" ${a[k] ? "checked" : ""}><span>${esc(label)}</span></label>`;
    return `<p class="muted" style="margin:0;font-size:12px">${esc(T("apiSub", "Scripts on this computer can use your tasks at http://127.0.0.1 with the token below. Other computers and web pages can't reach it."))}</p>
      ${sw("enabled", T("apiOn", "Turn on the local API"))}
      <div class="fl-grid"><label class="fl-field">${esc(T("port", "Port"))}<input class="ctl mono" type="number" min="1024" max="65535" value="${esc(a.port)}" data-act-change="w13d-api" data-k="port" style="max-width:140px"></label>
      <label class="fl-field">${esc(T("token", "Token"))}<input class="ctl mono" readonly value="${esc(a.token)}" aria-label="${esc(T("token", "Token"))}"></label></div>
      <div class="fl-inline"><button type="button" class="btn sm" data-act="w13d-api-copy">${esc(Lk("vx.copy", "Copy"))}</button><button type="button" class="btn sm" data-act="w13d-api-regen">${esc(Lk("w10a.regen", "Regenerate"))}</button></div>
      ${sw("allowChanges", T("apiChanges", "Allow changes"))}${sw("allowArchive", T("apiArchive", "Allow archiving"))}${sw("allowDelete", T("apiDelete", "Allow moving to Trash"))}
      <label class="fl-field">${esc(T("origin", "Allowed web origin (optional)"))}<input class="ctl mono" value="${esc(a.origin || "")}" placeholder="http://localhost:3000" data-act-change="w13d-api" data-k="origin"></label>`;
  }
  let CP = null; const CAL = { targets: null };
  /** Settings → Calendar → Push tasks to a device calendar: the switch, the target calendar and a button to reload the
   * device's calendars. */
  function calHTML() {
    if (!CP) return "…"; const s = CP.state();
    const opts = (CAL.targets || (s.targetId ? [{ id: s.targetId, title: s.targetName || s.targetId }] : [])).map(c => `<option value="${esc(c.id)}" ${c.id === s.targetId ? "selected" : ""}>${esc(c.title + (c.account ? " · " + c.account : ""))}</option>`).join("");
    return `<label class="switch"><input type="checkbox" data-act-change="w13d-cal-on" ${s.enabled ? "checked" : ""}><span>${esc(T("calOn", "Show dated tasks in a calendar on this device"))}<div class="sub">${esc(T("calSub", "Timed tasks become events lasting their estimate; other dated tasks become all-day events. Trellis only changes events it made. Tip: create a calendar named Trellis and pick it here."))}</div></span></label>
      <div class="fl-inline"><label class="fl-field">${esc(Lk("nav.calendar", "Calendar"))}<select class="ctl" data-act-change="w13d-cal-target"><option value=""></option>${opts}</select></label><button type="button" class="btn sm" data-act="w13d-cal-refresh">${esc(T("calRefresh", "Refresh calendars"))}</button></div>`;
  }
  function liveFocus() { try { return Engine.focusSections(all().filter(t => !t.deletedAt), S.projects, ctx()).focus; } catch (e) { return []; } }
  /** The app functions the desktop local API uses (tasks, projects, settings, quickAdd, create, complete, archive,
   * trash, restore, reopen, update …), so API edits go through the same paths as edits made by hand. */
  function appAdapter() {
    return {
      tasks: () => Object.values(S.tasks), task: id => (Object.prototype.hasOwnProperty.call(S.tasks, id) ? S.tasks[id] : null), projects: () => Object.values(S.projects), project: id => (Object.prototype.hasOwnProperty.call(S.projects, id) && !S.projects[id].deletedAt ? S.projects[id] : null),
      settings: () => S.settings, saveSettings: () => saveSettings(), saveProject: p => saveProject(p), newId: () => newId(),
      quickAdd: (input, d) => quickAdd(input, Object.assign({ status: "inbox" }, d), { silent: true }),
      create: f => { const g = Object.assign({}, f); if (g.links) g.links = g.links.map(l => Object.assign({ id: newId() }, l)); if (g.tags) g.tags = g.tags.map(ensureTag); if (g.contexts) g.contexts = g.contexts.map(ensureContext); return createTask(g, { by: "api" }); }, update: (id, patch) => updateTask(id, patch, { by: "api" }),
      complete: id => completeTask(id), archive: id => archiveTask(id), trash: id => trashTask(id, { silent: true }), restore: id => restoreTask(id),
      reopen: (id, st) => { reopenTask(id); const t = S.tasks[id]; if (t && t.cancelled) { t.cancelled = false; saveTask(t); } if (t && t.status !== st) updateTask(id, { status: st }, { by: "api" }); },
      createProject: f => { const p = createProject({ name: f.name }); Object.assign(p, f); saveProject(p); return p; },
      projectByName: n => Object.values(S.projects).find(p => !p.deletedAt && String(p.name || "").toLowerCase() === n.toLowerCase()) || null,
      openCapture: text => { const oc = get(() => openCapture); if (isFn(oc)) oc(text); },
      attach: async (t, a, b64) => { const cap = get(() => CAP); if (!cap || !cap.assets) return; const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); const r = await cap.assets.upload(new Blob([u8], { type: a.type }), { type: a.type }); const c = S.tasks[t.id]; if (!c) return; c.attachments = (c.attachments || []).concat([{ id: r.id, name: a.name, size: r.sizeBytes || a.size, type: r.contentType || a.type }]); saveTask(c); },
    };
  }
  let installed = false;
  /** Wire the native shell once (desktop or mobile app): window options, local API, tray tooltip with the running timer, device calendar, iOS App Group. */
  function install() {
    if (installed || !PAGE || !get(() => ACT)) return; installed = true;
    const p = P(); const e = p && p.env ? p.env() : {};
    const inv = (c, a) => p.invoke(c, a);
    // Email capture (IMAP)
    ACT["form:w13d-imap"] = f => imapRun(async () => { const body = { host: f.host.value.trim(), port: Number(f.port.value) || 993, user: f.user.value.trim(), folder: f.folder.value.trim() || "Trellis", enabled: f.enabled.checked, importExisting: f.importExisting.checked }; if (f.password.value) body.password = f.password.value; IM.cfg = await imapApi("PUT", "", body); IM.msg = T("saved", "Connected. New mail in {folder} now goes to your Inbox.", { folder: IM.cfg.folder }); });
    ACT["w13d-imap-check"] = () => imapRun(async () => { await imapApi("POST", "/check").catch(x => { IM.msg = String(x.message || x); }); IM.cfg = await imapApi("GET", ""); });
    ACT["w13d-imap-off"] = () => imapRun(async () => { await imapApi("DELETE", ""); IM.cfg = await imapApi("GET", ""); });
    if (e.tauri && p.invoke) {
      // Desktop window options (301)
      inv("window_prefs_get").then(v => { UI.win = v; refresh(); }, () => {});
      ACT["w13d-win"] = el => { const patch = windowPrefsPatch(el); if (patch) inv("window_prefs_set", patch).then(v => { UI.win = v; refresh(); }, x => say(String(x))); };
      // Local API (249)
      const lockedNow = () => { const il = get(() => isLocked); return isFn(il) ? il() : false; };
      const api = createApi({ cfg: () => UI.api, locked: lockedNow, app: appAdapter() });
      const loadApi = () => inv("local_api_get").then(v => { UI.api = v; refresh(); }, () => {});
      loadApi();
      ACT["w13d-api"] = el => { const k = el.dataset.k; const patch = { [k]: k === "port" ? Number(el.value) || null : k === "origin" ? el.value.trim() : el.checked }; inv("local_api_set", { patch }).then(v => { UI.api = v; refresh(); }, x => { say(String(x)); loadApi(); }); };
      ACT["w13d-api-regen"] = () => inv("local_api_regenerate").then(v => { UI.api = v; refresh(); }, () => {});
      ACT["w13d-api-copy"] = () => { try { navigator.clipboard.writeText(UI.api.token); say(Lk("drawer.copied", "Copied")); } catch (x) { /* */ } };
      if (p.listen) p.listen("trellis://api-request", async r => {
        if (!UI.api) { try { UI.api = await inv("local_api_get"); } catch (x) { /* */ } }
        const res = await api.handle({ method: r.method, path: r.target, headers: r.headers || {}, body: r.body || "" });
        inv("local_api_reply", { id: r.id, status: res.status, headers: res.headers, body: res.body == null ? "" : JSON.stringify(res.body) }).catch(() => {});
      });
      inv("local_api_ready").catch(() => {});
      // Tray tooltip (26)
      const tracked = () => { const tr = S.settings.tracking; const t = tr && S.tasks[tr.taskId]; return t ? { title: t.title, sec: (Date.now() - (tr.since || Date.now())) / 1000 } : null; };
      const tray = createTray({ invoke: inv, focus: liveFocus, locked: lockedNow, tracking: tracked });
      G.setInterval(() => { if (S.settings.tracking) tray.kick(); }, 20000); // the timer line moves once a minute
      const ST = get(() => Store); if (ST) ST.on("change", () => tray.kick());
      try { new MutationObserver(() => tray.run()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-lk"] }); } catch (x) { /* no DOM */ } // App Lock on / off
      whenReady(() => tray.start());
      // Desktop close warning (SP-FD08): a real quit asks first while the day is unfinished (C72)
      createQuitGuard({ listen: p.listen, invoke: inv, open: () => { const f = get(() => spDayOpen); return !!S.settings.warnUnfinishedDay && isFn(f) && f(); }, confirm: msg => (p.confirm ? p.confirm(msg) : Promise.resolve(isFn(G.confirm) ? G.confirm(msg) : true)) });
    }
    // Device calendar (201)
    if (p && p.cal) {
      const TS = get(() => TrellisStorage); const metaApi = { get: () => (TS ? TS.meta.get("calPush", null) : null), set: v => { if (TS) TS.meta.set("calPush", v); } };
      CP = createCalPush({ cal: p.cal, meta: metaApi, tasks: () => Object.values(S.tasks), confirm: (msg, def) => Promise.resolve(p.confirm ? p.confirm(msg) : isFn(G.confirm) ? G.confirm(msg) : !!def), notify: say });
      ACT["w13d-cal-on"] = el => CP.setEnabled(el.checked).then(refresh, x => { say(String(x.message || x)); refresh(); });
      ACT["w13d-cal-refresh"] = () => CP.targets().then(l => { CAL.targets = l; refresh(); }, x => say(String(x.message || x)));
      ACT["w13d-cal-target"] = el => { const c = (CAL.targets || []).find(x => x.id === el.value); CP.setTarget(el.value || null, c ? c.title : "").then(refresh); };
      const ST2 = get(() => Store); if (ST2) ST2.on("change", cs => { if (cs.ops.some(op => op.coll === "tasks")) CP.schedule(); });
      whenReady(() => CP.sync().catch(() => {}));
      document.addEventListener("visibilitychange", () => { if (!document.hidden) CP.schedule(); });
    }
    // iOS App Group: the capture queue (27, 246) and the read snapshot (246)
    if (p && p.appGroup) {
      const w = wireAppGroup(p, appAdapter(), {
        lockOn: () => { const al = get(() => AppLock); return !!(al && al.rec && al.rec()); },
        lists: () => { const live = all().filter(t => !t.deletedAt && !isDone(t)); const by = st => live.filter(t => t.status === st); return { inbox: by("inbox"), focus: liveFocus(), next: by("next"), waiting: by("waiting"), someday: by("someday") }; },
      });
      whenReady(() => { w.drain(); w.snap(); });
      const ST3 = get(() => Store); if (ST3) ST3.on("change", w.snap);
    }
    sections(); refresh();
  }

  const api = { safeHref, version, traySummary, createTray, createQuitGuard, windowPrefsHTML, windowPrefsPatch, titlebarHTML, createApi, eventFor, createCalPush, captureFields, importQueue, snapshotOf, writeSnapshot, wireAppGroup, install, full: true, MARK };
  if (PAGE) { G.W13D = Object.assign(G.W13D || {}, api); setTimeout(install, 0); }
  return api;
})();
try { module.exports = W13D_NATIVE; } catch (e) { /* in the page: no module */ }
