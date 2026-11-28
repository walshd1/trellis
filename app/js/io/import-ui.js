/* Settings → Data → More importers: preview, import, undo (IOXUI: test hook; prefix io). */
"use strict";
(function () {
  if (typeof window === "undefined" || typeof ACT === "undefined" || typeof SETTINGS_SECTIONS === "undefined") return;
  const IT = LXP("io.");
  const W = window.IOXUI = { pending: null, last: null, saved: [], list: [], backups: 0, idb: null, msg: "", folder: null }; // state + test hooks
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  if (typeof Importers !== "undefined") Object.assign(Importers, { vikunja: IOX.vikunja, trello: IOX.trello, wekan: IOX.wekan, planka: IOX.planka, msTodo: IOX.msTodo, ics: IOX.ics, remindersCSV: IOX.remindersCSV, taskpaper: IOX.taskpaper, obsidian: IOX.obsidian, toTaskPaper: IOX.toTaskPaper, toHTML: IOX.toHTML, toTodoistCSV: IOX.toTodoistCSV });
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "io-import": "data", "io-export": "data", "io-backup": "data", "io-settings-file": "data" });
  /* ---------- saving files ---------- */
  function deliver(filename, data, type) {
    W.saved.push({ filename, type, size: data.length, text: typeof data === "string" ? data : null, bytes: typeof data === "string" ? null : data });
    const blob = new Blob([data], { type });
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) {
      const arg = typeof data === "string" ? { filename, data, mimeType: type } : new File([blob], filename, { type });
      Promise.resolve(CAP.downloads.save(arg)).then(() => toast(IT("saved", "Saved {name}", { name: filename })), () => toast(IT("notSaved", "The file wasn't saved.")));
      return;
    }
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast(IT("saved", "Saved {name}", { name: filename }));
    } catch (e) { toast(IT("notSaved", "The file wasn't saved.")); }
  }
  W.deliver = deliver; // other parts save files the same way (e.g. js/objects/objects-ui.js: an uploaded file of a Files property)
  // Exports cover every workspace (js/projects/workspaces.js) unless "Only the open workspace" is ticked (per device).
  const wsOnly = () => typeof lpGet === "function" && lpGet("ioExpWsOnly", false) === true && typeof OrgWs !== "undefined" && OrgWs.multi();
  const everyWs = () => (typeof allWorkspacesData === "function" ? allWorkspacesData() : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings });
  const spx = d => (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(d) : d); // shared spaces only when chosen (js/spaces/spaces.js)
  const dataNow = () => { const d = wsOnly() ? { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: visibleAreas() } : spx(everyWs()); return { tasks: d.tasks.filter(t => !t.deletedAt), projects: d.projects.filter(p => !p.deletedAt), areas: d.areas || [] }; };
  W.dataNow = dataNow; // js/notes/office-export.js (tasks as a spreadsheet) follows the same scope
  const safeName = s => String(s || "Untitled").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";

  /* ---------- importers: reading files ---------- */
  const SRC = { vikunja: "Vikunja", trello: "Trello", mstodo: "Microsoft To Do", wekan: "WeKan", planka: "Planka", reminders: "Apple Reminders", outlook: "Outlook Tasks CSV", taskpaper: "TaskPaper", obsidian: "Obsidian", taskwarrior: "Taskwarrior" };
  async function readFiles(el) {
    const out = []; const fs = [...(el.files || [])]; el.value = "";
    for (const f of fs) {
      const rel = f.webkitRelativePath || f.name;
      if (/\.zip$/i.test(f.name)) {
        if (typeof Zip === "undefined") throw new Error(IT("noZip", "ZIP files can't be read here."));
        const inner = await Zip.textFiles(f, /\.(json|md|markdown|ics|csv|txt|taskpaper)$/i);
        inner.forEach(x => out.push({ name: x.name, path: x.path, text: x.text, zip: f.name }));
      } else out.push({ name: f.name, path: rel, text: await f.text() });
      if (/\.zip$/i.test(f.name)) out.forEach(x => { if (x.zip === f.name && !x.zipSrc) Object.defineProperty(x, "zipSrc", { value: f, enumerable: false }); }); // binary entries (Vikunja attachments)
    }
    return out;
  }
  function vaultOf(files) {
    const first = files.map(f => String(f.path || "").split("/")[0]);
    const common = files.length && files.every(f => String(f.path).includes("/")) && first.every(x => x === first[0]) ? first[0] : null;
    const vault = common || (files[0] && files[0].zip ? files[0].zip.replace(/\.zip$/i, "") : "Vault");
    return { vault, files: files.map(f => Object.assign({}, f, { path: common ? f.path.slice(common.length + 1) : f.path })) };
  }
  /** Any importer's plan for the files; a file an importer chokes on is an error in the preview, never an uncaught
      exception (red team R11-06). */
  function parseKind(kind, files, opts) {
    try { return parseKindNow(kind, files, opts); } catch (e) { console.error(e); return { error: IT("parseFail", "This file could not be read: {msg}", { msg: String((e && e.message) || e).slice(0, 200) }) }; }
  }
  function parseKindNow(kind, files, opts) {
    const now = new Date(); const o = Object.assign({ now }, opts || {});
    if (!files.length) return { error: IT("noFiles", "No readable files were found.") };
    if (kind === "obsidian") { const v = vaultOf(files); return IOX.obsidian(v.files, Object.assign({ vault: v.vault }, o)); }
    if (kind === "outlook") return IOX.outlookTasksCSV(files[0].text, Object.assign({ fileName: files[0].name, legacy: files[0].legacy }, o)); // js/io/outlook-tasks.js
    if (kind === "taskpaper") return IOX.taskpaper(files.map(f => f.text).join("\n"), o);
    if (kind === "reminders") {
      const icsF = files.filter(f => /\.ics$/i.test(f.name) || /BEGIN:VCALENDAR/.test(f.text.slice(0, 200)));
      if (icsF.length) { let plan = null; for (const f of icsF) { const r = IOX.ics(f.text, Object.assign({}, o, { name: f.name.replace(/\.ics$/i, ""), plan: plan || undefined })); if (r.error) { if (icsF.length === 1) return r; continue; } plan = r; } return plan ? finishPlan(plan) : { error: IT("noTodos", "The calendar files have no reminders.") }; }
      return IOX.remindersCSV(files[0].text, Object.assign({ name: files[0].name.replace(/\.csv$/i, "") }, o));
    }
    if (kind === "vikunja") { const r = files.some(f => f.zip) ? IOX.vikunja(files, o) : IOX.vikunja(files[0].text, o); return r; }
    const twText = files.map(f => f.text).join("\n"); // Taskwarrior: a JSON array or one task per line (js/taskwarrior/taskwarrior.js)
    if (kind === "taskwarrior" || TWA.isTw(TWA.readExport(twText))) return TWA.toPlan(twText, { t: (k, fb, v) => IT("tw." + k, fb, v) });
    const f = files.find(x => /\.json$/i.test(x.name)) || files[0];
    let d; try { const r = SafeJSON.parse(f.text); if (!r.ok) throw 0; d = r.value; } catch (e) { return { error: IT("badJson", "The file is not valid JSON.") }; }
    const det = IOX.detectJSON(d); const use = det && det !== kind && ["trello", "wekan", "planka", "mstodo", "vikunja"].includes(det) ? det : kind;
    const fn = { trello: IOX.trello, wekan: IOX.wekan, planka: IOX.planka, mstodo: IOX.msTodo, vikunja: IOX.vikunja }[use];
    const r = fn(d, o);
    if (!r.error && use !== kind) { r.warnings.unshift(IT("detected", "This file is a {src} export, so it was read as one.", { src: SRC[use] })); r.src = SRC[use]; }
    return r;
  }
  function finishPlan(p) { // ics() with a shared plan leaves counting to us
    const c = p.counts; c.tasks = p.tasks.length; c.projects = p.projects.length; c.areas = 0; c.sections = 0; c.steps = 0; c.done = p.tasks.filter(t => t.status === "done").length; c.subtasks = p.tasks.filter(t => t.parentKey).length;
    p.tasks.forEach(t => { t.tags = [...new Set((t.tags || []).map(x => String(x).trim().toLowerCase()).filter(Boolean))]; t.contexts = t.contexts || []; if (t.links && !t.links.length) delete t.links; });
    delete p._n; return p;
  }

  /* ---------- importers: matching, apply, undo ---------- */
  /* Re-import matching by external id (red team R11-03 and the Taskwarrior round-2 re-audit):
     - only tasks of the open workspace (Store.visible) that this device may edit are matched ("here"), trashed ones
       included, so a re-import never rewrites a task in another workspace or a shared space, whatever ids the file holds;
     - a file record whose id matches a live task elsewhere (another workspace, a space, a space open read-only) is
       skipped, never imported as a copy and never applied: the preview counts it and names the workspace;
     - a matched task the user trashed in Trellis stays trashed (skipped, counted in the preview), and a re-imported
       "deleted" record matches its trashed task instead of making another copy. */
  const keyOf = ext => ext.system + "\u0001" + ext.id;
  const mayEdit = t => { const SP = typeof TrellisSpaces === "object" ? TrellisSpaces : null; return !(SP && SP.isSpaceRec(t) && !SP.canEdit(t.workspaceId)); };
  const openHere = t => { const O = window.OrgWs; return Store.visible("tasks", t) && (!O || !O.of || O.of(t) === O.active()); }; // (Store.visible alone is true for all inside withView(null))
  function extIndex() {
    const here = new Map(), elsewhere = new Map();
    everyWs().tasks.forEach(t => {
      if (!t || !t.ext || !t.ext.system) return; const k = keyOf(t.ext);
      if (openHere(t) && mayEdit(t)) { const o = here.get(k); if (!o || (o.deletedAt && !t.deletedAt)) here.set(k, t); } // a live copy wins over a trashed one
      else if (!t.deletedAt && !elsewhere.has(k)) elsewhere.set(k, t);
    });
    return { here, elsewhere };
  }
  /** How a plan task matches: {ex, kind} with kind "dup" (a live task here), "trashed" (trashed here) or "elsewhere". */
  function matchFor(pt, idx) {
    if (pt.matchId && S.tasks[pt.matchId] && !S.tasks[pt.matchId].deletedAt && mayEdit(S.tasks[pt.matchId])) return { ex: S.tasks[pt.matchId], kind: "dup" };
    if (!pt.ext || !pt.ext.system) return { ex: null, kind: null };
    const h = idx.here.get(keyOf(pt.ext)); if (h) return { ex: h, kind: h.deletedAt ? "trashed" : "dup" };
    const e = idx.elsewhere.get(keyOf(pt.ext)); if (e) return { ex: e, kind: "elsewhere" };
    return { ex: null, kind: null };
  }
  const wsLabel = t => { const O = window.OrgWs; return O && O.name ? O.name(O.of ? O.of(t) : t.workspaceId || "default") : String(t.workspaceId || ""); };
  const liveProjects = () => Object.values(S.projects).filter(p => !p.deletedAt);
  const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  function projectReuse(plan) { // plan key → existing project (same name and parent)
    const map = {}; const done = new Set(); let guard = 0;
    while (done.size < plan.projects.length && guard++ < 20) plan.projects.forEach(pp => {
      if (done.has(pp.key)) return; if (pp.parentKey && !done.has(pp.parentKey)) return;
      const parentId = pp.parentKey ? (map[pp.parentKey] ? map[pp.parentKey].id : "new") : null;
      map[pp.key] = parentId === "new" ? null : liveProjects().find(x => sameName(x.name, pp.name) && (x.parentId || null) === parentId) || null; done.add(pp.key);
    });
    return map;
  }
  /* Applying a plan (Taskwarrior round-2 bug 11: 5,000 tasks blocked the page for 15–33 s). The steps are a generator that
     yields between slices; each slice runs inside one coalescing Store.batch (a task saved several times in it is one op
     for the CRDT clocks, storage, sync and the journal) with the undo journal quiet: the import is one journal action,
     added at the end, whose undo is undoImport. applyPlan runs every step at once; applyPlanAsync runs slice by slice,
     yielding to the page in between, with progress and cancel (a cancelled import is undone: nothing half-applied stays).
     Every write still goes through Store.put, so the interceptors (roleGuard in a space, before-hooks) see each record. */
  /* Red team R12-01: the workspace an import goes to is the one open when it starts (rec.ws). Every record it creates is
     filed there (the interceptor below, between js/projects/workspaces.js's stamp and js/spaces/spaces.js's roleGuard, so a space's role
     still decides), the open workspace can't change while it applies (OrgWs.hold), and its journal action lives in that
     workspace's journal. R12-02: rec.wrote keeps each record as the import last wrote it (the slices' change sets), so an
     undo puts back only what is still as the import left it. */
  const DEFWS = () => "default"; // OrgX.DEFAULT_WS (js/projects/workspaces.js)
  const openWs = () => { try { return String((window.OrgWs && OrgWs.active && OrgWs.active()) || DEFWS()); } catch (e) { return DEFWS(); } };
  const wsOfRec = r => { try { return String(window.OrgWs && OrgWs.of ? OrgWs.of(r) : (r && r.workspaceId) || DEFWS()); } catch (e) { return DEFWS(); } };
  let homing = null, slicing = null; // homing: the running import's workspace; slicing: the record of the slice being applied
  const NOT_LOCAL = ["remote", "sync", "load", "migrate", "restore", "sandbox"];
  {
    Store.intercept((op, origins) => {
      const r = op.rec; if (!homing || op.kind !== "put" || (op.coll !== "tasks" && op.coll !== "projects") || !r || typeof r !== "object" || r.id == null) return;
      if (origins.some(o => NOT_LOCAL.includes(o))) return;
      if (Store.committed && Store.committed(op.coll, r.id) !== undefined) return; // a record that exists keeps its workspace
      if (homing === DEFWS()) delete r.workspaceId; else r.workspaceId = homing;
    }, Store.PRIO.INTERCEPT + 0.5);
    Store.on("change", cs => {
      const rec = slicing; if (!rec) return;
      for (const op of cs.ops) if ((op.coll === "tasks" || op.coll === "projects") && op.id != null && op.kind === "put" && op.rec) rec.wrote.set(op.coll + "\u0000" + op.id, JSON.stringify(op.rec));
    }, Store.PRIO.OBSERVE);
  }
  /** One slice of an import: one coalescing batch, journal quiet, its records filed in rec.ws and remembered as written. */
  function slice(rec, fn) {
    const prevH = homing, prevS = slicing; homing = rec.ws; slicing = rec;
    try { return quiet(() => Store.batch(fn, { coalesce: true })); } finally { homing = prevH; slicing = prevS; }
  }
  function applyPlan(plan, opts = {}) {
    const rec = newRec(opts); const it = applyGen(plan, opts, rec, () => 1);
    slice(rec, () => { while (!it.next().done); });
    journal(rec, opts);
    return rec;
  }
  const BIG = 2000; // tasks: an import this large moves a localStorage library to IndexedDB first
  const newRec = opts => ({ tasks: [], projects: [], areas: [], sections: [], updated: [], skipped: 0, trashed: 0, elsewhere: 0, src: opts.src || "", ws: opts.ws != null ? String(opts.ws) : openWs(), wrote: new Map(), jDone: { tasks: 0, projects: 0, updated: 0 } });
  const twj = () => { try { return TWJ && TWJ.quiet ? TWJ : null; } catch (e) { return null; } }; // js/taskwarrior/undo.js (loads later)
  const quiet = fn => { const j = twj(); return j ? j.quiet(fn) : fn(); };
  const IGN = new Set(["updatedAt", "modifiedBy", "activity", "_clk", "firedKeys", "calEvents"]); // bookkeeping, not an edit
  const J = v => (v === undefined ? "null" : JSON.stringify(v));
  const wroteOf = (rec, coll, id) => { const j = rec.wrote.get(coll + "\u0000" + id); if (j === undefined) return null; try { return JSON.parse(j); } catch (e) { return null; } };
  /** The record as the import wrote it, compared with now: true when nothing but bookkeeping changed since. */
  const sameAsWritten = (a, b) => { if (!a || !b) return false; const ks = new Set(Object.keys(a).concat(Object.keys(b))); for (const k of ks) if (!IGN.has(k) && J(a[k]) !== J(b[k])) return false; return true; };
  /** Journal steps for what the import did since the last call (a slice): adds, and each update's fields before → after. */
  function journalOps(rec) {
    const d = rec.jDone; const out = [];
    rec.projects.slice(d.projects).forEach(id => out.push({ coll: "projects", id, kind: "add", title: (Store.get("projects", id) || {}).name || "" }));
    rec.tasks.slice(d.tasks).forEach(id => out.push({ coll: "tasks", id, kind: "add", title: (Store.get("tasks", id) || {}).title || "" }));
    rec.updated.slice(d.updated).forEach(old => {
      const now = wroteOf(rec, "tasks", old.id) || Store.get("tasks", old.id) || {}; const fields = {};
      new Set(Object.keys(old).concat(Object.keys(now))).forEach(k => { if (!IGN.has(k) && J(old[k]) !== J(now[k])) fields[k] = [old[k] === undefined ? null : JSON.parse(J(old[k])), now[k] === undefined ? null : JSON.parse(J(now[k]))]; });
      out.push({ coll: "tasks", id: old.id, kind: "mod", fields, title: now.title || old.title || "" });
    });
    rec.jDone = { tasks: rec.tasks.length, projects: rec.projects.length, updated: rec.updated.length };
    return out;
  }
  const jLabel = rec => IT("jLabel", "Imported {count, plural, one {# task} other {# tasks}} from {src}", { count: rec.tasks.length + rec.updated.length, src: rec.src || "" });
  /** One undo-journal action for the whole import (Ctrl+Z, Undo history), in the import's workspace's journal; this
      session (until the next sync: expire) its undo is undoImport, after that the checked generic steps. */
  function journal(rec, opts) {
    const j = twj(); if (!j || opts.journal === false) return;
    if (rec.journalId) {
      if (!rec.tasks.length && !rec.updated.length && !rec.projects.length) { j.forget(rec.journalId, rec.ws); rec.journalId = null; return; } // nothing was written
      j.append(rec.journalId, journalOps(rec), rec.ws); j.finish(rec.journalId, { label: jLabel(rec) }, rec.ws); expire(rec); return;
    }
    if (!rec.tasks.length && !rec.updated.length && !rec.projects.length) return;
    rec.journalId = j.action({ label: jLabel(rec), ops: journalOps(rec), undo: () => undoAny(rec), ws: rec.ws });
    expire(rec);
  }
  /* The session's own undo (undoImport) expires at the next sync (one starting here, or records arriving from elsewhere):
     after that Ctrl+Z, the toast and "Undo import" use the journal's checked generic steps (added tasks to the Trash,
     a field changed since left as it is). */
  const expiring = new Set();
  function expire(rec) { if (!rec.journalId) return; expiring.add(rec); }
  const expireAll = () => { if (!expiring.size) return; const j = twj(); expiring.forEach(rec => { rec.expired = true; if (j) j.detach(rec.journalId); }); expiring.clear(); };
  Store.on("change", cs => { if (expiring.size && (cs.origins || [cs.origin]).some(o => o === "remote" || o === "sync")) expireAll(); }, Store.PRIO.OBSERVE);
  SYNC_HOOKS.start.push(() => expireAll()); // js/sync/sync.js (loads first)
  W.expireImports = expireAll; // (tests)
  /* R12-04: an import that runs over several slices writes its journal action (empty) and a marker before the first
     slice, and adds each slice's steps as it goes; a page closed mid-import leaves both, and the next start offers to
     undo what was applied (checked generic steps) or keep it. */
  const RUN_KEY = "ioImportRunning";
  const meta = () => (TrellisStorage.meta || null);
  const TAB = (() => { try { let t = sessionStorage.getItem("trellis-io-tab"); if (!t) { t = Math.random().toString(36).slice(2, 10); sessionStorage.setItem("trellis-io-tab", t); } return t; } catch (e) { return ""; } })(); // survives a reload of this tab
  function markRunning(rec, opts) { rec.beat = Date.now(); const m = meta(); if (m) try { m.set(RUN_KEY, { tab: TAB, ws: rec.ws, journalId: rec.journalId || null, batch: opts.batch || null, src: rec.src || "", at: Date.now() }); } catch (e) { /* no storage */ } }
  function clearRunning() { const m = meta(); if (m) try { m.set(RUN_KEY, null); } catch (e) { /* no storage */ } }
  /** Yield to the page: a macrotask that fake timers and background-tab timer throttling don't hold back. */
  const yieldNow = () => new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); r(); }; ch.port2.postMessage(0); });
  /**
   * Apply a plan slice by slice, each slice sized to about o.budgetMs of main-thread time (listeners included).
   * o.onProgress({done, total}) after each slice; o.signal.aborted stops it: what was applied is undone and the result
   * has cancelled: true. Resolves with the import record.
   * @param {any} plan @param {any} [opts]
   * @param {{onProgress?: (p: {done: number, total: number}) => void, signal?: {aborted: boolean}, budgetMs?: number}} [o]
   */
  async function applyPlanAsync(plan, opts = {}, o = {}) {
    const rec = newRec(opts); const budget = o.budgetMs || W.budgetMs || 40; let size = 40, left = 0, done = 0; W.slices = [];
    // a large import into a library still kept as one localStorage blob: move it to IndexedDB first, while it is small
    // (the blob is rewritten whole after each write, and outgrowing it later copies the whole library in one task)
    const st = TrellisStorage.current;
    if (plan.tasks.length >= BIG && st && st.where && st.where() === "localStorage" && st._moveToIdb) { try { await st._moveToIdb(); } catch (e) { /* stays in the blob */ } }
    const total = plan.tasks.length * 2 + 1;
    const it = applyGen(plan, opts, rec, () => --left, n => { done += n; });
    W.applying = { rec, done: 0, total, ws: rec.ws }; const release = holdRender(); // (redrawing the growing library between slices doubled the time)
    const unhold = window.OrgWs && OrgWs.hold ? OrgWs.hold(IT("busyWs", "An import is still running. Wait until it finishes, or cancel it, before switching workspace.")) : () => {};
    const j = opts.journal === false ? null : twj();
    if (j) rec.journalId = j.action({ label: IT("rTitleRun", "Importing from {src}", { src: rec.src || "" }), ops: [], undo: () => undoAny(rec), ws: rec.ws, unfinished: true }); // R12-04: before the first slice
    markRunning(rec, opts);
    try {
      for (;;) {
        if (o.signal && o.signal.aborted) { await undoImportAsync(rec, o.budgetMs); rec.cancelled = true; return rec; }
        const t0 = performance.now(); let fin = false; left = size;
        slice(rec, () => { fin = !!it.next().done; });
        if (j && rec.journalId) j.append(rec.journalId, journalOps(rec), rec.ws);
        if (Date.now() - (rec.beat || 0) > 2000) markRunning(rec, opts); // (a heartbeat: another tab starting meanwhile leaves it alone)
        const dt = performance.now() - t0; W.slices.push([Math.round(t0), Math.round(dt)]); // the next slice is sized from this one's time
        size = Math.max(5, Math.min(2000, Math.round(size * Math.min(2, Math.max(0.25, budget / Math.max(1, dt))))));
        W.applying.done = Math.min(done, total);
        if (o.onProgress) try { o.onProgress({ done: Math.min(done, total), total }); } catch (e) { /* the dialog is gone */ }
        if (fin) break;
        await yieldNow();
      }
    } catch (e) { try { await undoImportAsync(rec, o.budgetMs); } catch (x) { /* report the first error */ } throw e; } // a failed import is rolled back too
    finally { W.applying = null; release(); unhold(); clearRunning(); }
    journal(rec, opts);
    return rec;
  }
  /** The apply steps. more(): > 0 while the slice has room (≤ 0: yield). tick(n): n units done (projects 1, each task 1,
   * then each task's links 1). */
  function* applyGen(plan, opts, rec, more, tick = n => {}) {
    const reuse = projectReuse(plan); const pId = {}, sId = {}, tId = {};
    const idx = extIndex(); const done = new Set(); let guard = 0;
    while (done.size < plan.projects.length && guard++ < 20) plan.projects.forEach(pp => {
      if (done.has(pp.key) || (pp.parentKey && !done.has(pp.parentKey))) return; done.add(pp.key);
      let p = reuse[pp.key];
      if (!p) {
        const fields = { name: pp.name, notes: pp.notes || "", status: ["active", "someday", "waiting", "archived"].includes(pp.status) ? pp.status : "active", parentId: pp.parentKey ? pId[pp.parentKey] || null : null };
        ["due", "start", "flow", "color", "favorite"].forEach(k => { if (pp[k]) fields[k] = pp[k]; });
        p = createProject(fields); rec.projects.push(p.id);
      }
      pId[pp.key] = p.id;
      (pp.sections || []).forEach(s => {
        let ex = (p.sections || []).find(x => sameName(x.title || x.name, s.title));
        if (!ex) { ex = { id: newId(), title: s.title, flow: "parallel" }; p.sections = (p.sections || []).concat(ex); if (!rec.projects.includes(p.id)) rec.sections.push({ pid: p.id, sid: ex.id }); saveProject(p); }
        sId[s.key] = ex.id;
      });
    });
    tick(1); if (more() <= 0) yield;
    const one = pt => {
      const m = matchFor(pt, idx); const ex = m.ex;
      if (m.kind === "elsewhere") { rec.skipped++; rec.elsewhere++; return; } // never touched, never copied
      if (m.kind === "trashed") { rec.skipped++; rec.trashed++; return; } // trashed in Trellis (or deleted in the file): stays trashed
      const f = JSON.parse(JSON.stringify(pt)); ["key", "projectKey", "sectionKey", "areaKey", "parentKey", "matchId"].forEach(k => delete f[k]);
      f.steps = (pt.steps || []).map(s => ({ id: newId(), text: s.text, done: !!s.done }));
      f.reminders = (pt.reminders || []).map(r => Object.assign({}, r, { id: newId() }));
      f.contexts = [...new Set((pt.contexts || []).map(ensureContext))]; f.tags = [...new Set((pt.tags || []).map(ensureTag))];
      if (f.assignee) f.assignee = ensurePerson(f.assignee);
      ["createdAt", "completedAt"].forEach(k => { if (f[k] == null) delete f[k]; });
      const isDone = f.status === "done" || f.status === "archived";
      if (isDone && !f.completedAt) f.completedAt = Date.now();
      if (ex) {
        tId[pt.key] = ex.id;
        if (!opts.update) { rec.skipped++; return; }
        rec.updated.push(JSON.parse(JSON.stringify(ex)));
        const wasDone = ex.status === "done" || ex.status === "archived";
        delete f.createdAt; if (!isDone) f.completedAt = null; if (!(pt.steps || []).length) delete f.steps;
        Object.assign(ex, f); if (wasDone !== isDone) placeInBuckets(ex, isDone ? "done" : "reopen"); saveTask(ex);
        return;
      }
      f.projectId = pId[pt.projectKey] || null; f.sectionId = sId[pt.sectionKey] || null; f.areaId = null;
      if (!f.status) f.status = f.projectId ? "next" : "inbox";
      f.importBatch = opts.batch || null;
      const t = createTask(f); tId[pt.key] = t.id; rec.tasks.push(t.id); made.add(t.id);
    };
    const made = new Set(); // rec.tasks as a set (a scan per subtask was quadratic)
    // importer-specific links (Taskwarrior depends, properties: js/taskwarrior/taskwarrior.js). When the importer lists its keys
    // (af.keys) and what each waits for (af.waits: the plan keys of the tasks it links to), a task's links are made in the
    // same slice as the task once those exist, so the task is written once; the others (links forward) at the end.
    const af = plan.afterApply; const keys = af && af.keys ? af.keys() : null;
    const linkKeys = keys ? new Set(keys) : null; const seen = new Set(); const later = [];
    for (const pt of plan.tasks) {
      one(pt); seen.add(pt.key); tick(1);
      if (linkKeys && linkKeys.has(pt.key)) {
        const w = af.waits ? af.waits(pt.key) : null;
        if (w && w.every(k => seen.has(k))) { af(rec, tId, [pt.key]); tick(1); linkKeys.delete(pt.key); } else later.push(pt.key);
      }
      if (more() <= 0) yield;
    }
    for (const pt of plan.tasks) {
      if (!pt.parentKey || !tId[pt.parentKey] || !tId[pt.key] || !made.has(tId[pt.key])) continue;
      const child = S.tasks[tId[pt.key]]; if ((child.relations || []).some(r => r.kind === "parenttask")) continue;
      relateTasks(tId[pt.parentKey], tId[pt.key], "subtask");
    }
    if (af && !keys) af(rec, tId);
    for (const k of later) { af(rec, tId, [k]); tick(1); linkKeys.delete(k); if (more() <= 0) yield; }
    if (linkKeys && linkKeys.size) af(rec, tId, [...linkKeys]); // keys of no task in the plan
    tick(Math.max(0, plan.tasks.length - (keys ? keys.length : 0)));
    // Saved filters (Vikunja filters.json): added unless a filter with the same name exists.
    rec.filters = [];
    (plan.filters || []).forEach(x => { if ((S.settings.filters || []).some(f => sameName(f.name, x.name))) return; const f = { id: newId(), name: x.name, query: x.query }; if (x.favorite) f.favorite = true; S.settings.filters = (S.settings.filters || []).concat([f]); rec.filters.push(f.id); });
    if (rec.filters.length) saveSettings();
    // Attachments (Vikunja export ZIP): copied into the attachment store of the new tasks.
    if ((plan.attachments || []).length && opts.zip && typeof Zip !== "undefined" && typeof uploadFiles === "function") {
      rec.attachments = 0;
      rec.attachP = (async () => {
        let entries = []; try { entries = await Zip.read(opts.zip); } catch (e) { return 0; }
        const byName = new Map(); entries.forEach(en => { const b = en.name.split("/").pop(); if (!byName.has(b)) byName.set(b, en); });
        for (const a of plan.attachments) {
          const t = S.tasks[tId[a.taskKey]]; const en = byName.get(a.fileId); if (!t || !en || !rec.tasks.includes(t.id)) continue;
          const before = (t.attachments || []).length;
          try { await uploadFiles(t, [new File([en.data], a.name, { type: a.type || "application/octet-stream" })]); } catch (e) { continue; }
          if (((S.tasks[t.id] || {}).attachments || []).length > before) rec.attachments++;
        }
        scheduleRender(); return rec.attachments;
      })();
    }
    return rec;
  }
  /** Undo an import (red team R12-02): only what is still as the import left it. A task it added and nobody changed since
   * is removed; one changed since (here, or synced in from elsewhere) goes to the Trash instead (never purged). A task it
   * updated gets back the fields that still hold the import's value; a field changed since is left. A record no longer
   * in the import's workspace is left alone. Its new sections, filters and unused, unchanged projects go. One coalescing
   * batch, journal quiet; the import's own journal action is dropped. rec.kept counts what was left, for the report. */
  function undoImport(rec) {
    if (!rec) return;
    const it = undoGen(rec, () => 1);
    quiet(() => Store.batch(() => { while (!it.next().done); }, { coalesce: true }));
    scheduleRender();
  }
  /** A large import is undone slice by slice (the page stays usable); the promise settles when it is done. After the next
   * sync (rec.expired) the journal's checked generic steps undo it instead. */
  const undoAny = rec => {
    if (!rec) return Promise.resolve();
    if (rec.expired) { const j = twj(); const sk = j && rec.journalId ? j.undoEntry(rec.journalId, rec.ws) : null; rec.kept = { changed: 0, fields: sk ? sk.filter(x => x.field !== "workspace").length : 0, elsewhere: sk ? sk.filter(x => x.field === "workspace").length : 0, generic: true, missing: sk === null }; return Promise.resolve(); }
    return rec.tasks.length + rec.updated.length >= BIG / 4 ? (W.undoing = undoImportAsync(rec).finally(() => { W.undoing = null; })) : Promise.resolve(undoImport(rec));
  };
  /** The same, slice by slice (a cancelled or large import). */
  async function undoImportAsync(rec, budgetMs) {
    if (!rec) return; let left = 0, size = 100; const budget = budgetMs || 40;
    const it = undoGen(rec, () => --left);
    for (;;) {
      const t0 = performance.now(); let fin = false; left = size;
      quiet(() => Store.batch(() => { fin = !!it.next().done; }, { coalesce: true }));
      size = Math.max(10, Math.min(2000, Math.round(size * Math.min(2, Math.max(0.25, budget / Math.max(1, performance.now() - t0))))));
      if (fin) break;
      await yieldNow();
    }
    scheduleRender();
  }
  function* undoGen(rec, more) {
    const j = twj(); if (rec.journalId && j) j.forget(rec.journalId, rec.ws);
    expiring.delete(rec); clearRunning();
    const kept = rec.kept = { changed: 0, fields: 0, elsewhere: 0 };
    const mine = r => !!r && wsOfRec(r) === rec.ws;
    // 1. which added tasks are as the import left them (decided before anything is written: removing one task rewrites
    //    the relations of the others)
    const unchanged = new Set();
    for (const id of rec.tasks) { const cur = Store.get("tasks", id); if (cur && sameAsWritten(wroteOf(rec, "tasks", id), cur)) unchanged.add(id); if (more() <= 0) yield; }
    // 2. updated tasks: the fields that still hold what the import wrote get their old value back
    for (const old of rec.updated) {
      const cur = Store.get("tasks", old.id); const wrote = wroteOf(rec, "tasks", old.id);
      if (!cur) { if (more() <= 0) yield; continue; }
      if (!mine(cur)) { kept.elsewhere++; if (more() <= 0) yield; continue; }
      const c = JSON.parse(JSON.stringify(cur)); let ch = false, left = 0;
      new Set(Object.keys(old).concat(Object.keys(wrote || {}))).forEach(k => {
        if (IGN.has(k) || !wrote) return; const before = old[k], after = wrote[k];
        if (J(before) === J(after)) return; // the import didn't change it
        if (J(c[k]) !== J(after)) { left++; return; } // changed since: left as it is
        if (before === undefined) delete c[k]; else c[k] = JSON.parse(J(before));
        ch = true;
      });
      if (!wrote) left++;
      if (left) kept.fields += left;
      if (ch) saveTask(c);
      if (more() <= 0) yield;
    }
    // 3. added tasks: unchanged ones go, changed ones go to the Trash (another device's or member's edit stays recoverable)
    for (const id of rec.tasks) {
      const cur = Store.get("tasks", id);
      if (cur && !mine(cur)) kept.elsewhere++;
      else if (cur && unchanged.has(id)) purgeTask(id);
      else if (cur) { kept.changed++; if (!cur.deletedAt) { const c = JSON.parse(JSON.stringify(cur)); c.deletedAt = Date.now(); c.focused = false; saveTask(c); } }
      if (more() <= 0) yield;
    }
    const live = Store.records("tasks").filter(t => !t.deletedAt); const usedS = new Set(live.map(t => t.sectionId)), usedP = new Set(live.map(t => t.projectId));
    rec.sections.forEach(({ pid, sid }) => { const p = Store.get("projects", pid); if (p && mine(p) && !usedS.has(sid)) { const c = JSON.parse(JSON.stringify(p)); c.sections = (c.sections || []).filter(s => s.id !== sid); saveProject(c); } });
    if ((rec.filters || []).length) { S.settings.filters = (S.settings.filters || []).filter(f => !rec.filters.includes(f.id)); saveSettings(); }
    rec.projects.slice().reverse().forEach(id => {
      const p = Store.get("projects", id); if (!p) return;
      if (!mine(p) || usedP.has(id)) { kept.elsewhere += mine(p) ? 0 : 1; return; }
      const w = wroteOf(rec, "projects", id);
      if (w && !sameAsWritten(w, p)) { kept.changed++; return; } // renamed or edited since: kept
      if (S.projects[id] === p) delete S.projects[id]; persistProject(p, true);
    });
  }
  /** The undo report: "Import undone" and what was kept. */
  function undoneMsg(rec) {
    const k = (rec && rec.kept) || {}; const parts = [];
    if (k.missing) return IT("undoGone", "This import is no longer in the undo history, so it can't be undone.");
    if (k.changed) parts.push(IT("keptChanged", "{n} changed since, moved to the Trash or kept", { n: k.changed }));
    if (k.fields) parts.push(IT("keptFields", "{n} fields changed since, left as they are", { n: k.fields }));
    if (k.elsewhere) parts.push(IT("keptElsewhere", "{n} now in another workspace, left there", { n: k.elsewhere }));
    return IT("undone", "Import undone") + (parts.length ? " · " + parts.join(" · ") : "");
  }
  W.undoneMsg = undoneMsg;
  W.applyPlan = applyPlan; W.applyPlanAsync = applyPlanAsync; W.undoImport = undoImport; W.undoImportAsync = undoImportAsync; W.parseKind = parseKind;
  W.preview = () => preview(); // js/io/sign-in-import.js: sign-in importers (Trello, Microsoft To Do) reuse the preview

  /* ---------- importers: preview modal ---------- */
  function preview() {
    const pd = W.pending; if (!pd) return;
    const plan = pd.plan; const src = plan.src || SRC[pd.kind];
    if (plan.error) { openModal(`<h2>${esc(IT("cantTitle", "Can't import from {src}", { src }))}</h2><p class="sub">${esc(pd.name)}</p><p class="io-err" role="alert">${esc(plan.error)}</p><p class="sub">${esc(IT("nothing", "Nothing was imported."))}</p>${pd.kind === "obsidian" ? obsOpts(pd) : ""}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); return; }
    const idx = extIndex(); const kinds = plan.tasks.map(t => matchFor(t, idx));
    const dupes = kinds.filter(m => m.kind === "dup").length, trashed = kinds.filter(m => m.kind === "trashed").length;
    const away = kinds.filter(m => m.kind === "elsewhere"); const fresh = plan.tasks.length - dupes - trashed - away.length;
    const awayNames = [...new Set(away.map(m => wsLabel(m.ex)))].slice(0, 5).join(", ");
    const reuse = projectReuse(plan); const reused = Object.values(reuse).filter(Boolean).length;
    const c = plan.counts; const pname = {}; plan.projects.forEach(p => { pname[p.key] = p.name; });
    const chips = [[fresh, IT("kNew", "new tasks")], [dupes, IT("kDup", "already imported")], [trashed, IT("kTrashed", "in the Trash, left there")], [away.length, IT("kElsewhere", "in another workspace, skipped")], [plan.projects.length - reused, IT("kProj", "new projects")], [reused, IT("kProjEx", "existing projects")], [c.sections, IT("kSec", "sections")], [c.subtasks, IT("kSub", "subtasks")], [c.steps, IT("kSteps", "checklist items")], [c.done, IT("kDone", "completed")], [c.skipped, LX("w13c.kSkipped", "rows skipped")]]
      .filter(([n]) => n).map(([n, l]) => `<span class="chip io-kpi"><b>${n}</b> ${esc(l)}</span>`).join("");
    const STAT = typeof STATUS !== "undefined" ? STATUS : {};
    const sample = plan.tasks.slice(0, 8).map(t => `<tr><td>${esc(t.title)}${t.parentKey ? ` <span class="muted">${esc(IT("subtask", "(subtask)"))}</span>` : ""}</td><td>${esc(pname[t.projectKey] || IT("inboxCol", "Inbox"))}</td><td>${esc(STAT[t.status] || t.status)}</td><td>${esc(t.due || t.planned || "")}</td><td>${esc((t.tags || []).concat((t.contexts || []).map(x => "@" + x)).join(", "))}</td></tr>`).join("");
    const n = pd.update ? fresh + dupes : fresh;
    const awayNote = away.length ? `<p class="io-warn" role="note">${esc(IT("elsewhereNote", "Tasks already imported into another workspace ({names}): {n}. They are skipped here; open that workspace to update them.", { n: away.length, names: awayNames }))}</p>` : "";
    openModal(`<h2>${esc(IT("pvTitle", "Import from {src}", { src }))}</h2><p class="sub">${esc(pd.name)} · ${esc(IT("pvSub", "Check the preview. Nothing is added until you confirm, and you can undo the import afterwards."))}</p>
      ${pd.kind === "obsidian" ? obsOpts(pd) : ""}
      <div class="io-kpis">${chips || `<span class="chip">${esc(IT("kNone", "Nothing to import"))}</span>`}</div>${awayNote}
      ${plan.mapping && plan.mapping.length ? `<h3 class="io-h">${esc(IT("mapTitle", "How fields map"))}</h3><div class="io-scroll"><table class="io-table io-map"><thead><tr><th>${esc(src)}</th><th>Trellis</th></tr></thead><tbody>${plan.mapping.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${plan.warnings.length ? `<ul class="io-warn">${plan.warnings.slice(0, 8).map(w => `<li>${esc(w)}</li>`).join("")}${plan.warnings.length > 8 ? `<li>${esc(IT("more", "{n} more", { n: plan.warnings.length - 8 }))}</li>` : ""}</ul>` : ""}
      ${sample ? `<h3 class="io-h">${esc(IT("sample", "First tasks"))}</h3><div class="io-scroll"><table class="io-table"><thead><tr><th>${esc(IT("cTitle", "Title"))}</th><th>${esc(IT("cProject", "Project"))}</th><th>${esc(IT("cStatus", "Status"))}</th><th>${esc(IT("cDate", "Date"))}</th><th>${esc(IT("cTags", "Tags"))}</th></tr></thead><tbody>${sample}</tbody></table></div>${plan.tasks.length > 8 ? `<p class="muted io-small">${esc(IT("andMore", "and {n} more", { n: plan.tasks.length - 8 }))}</p>` : ""}` : ""}
      ${dupes ? `<div class="io-field">${esc(IT("dupLabel", "Tasks imported before"))}<span class="seg">${[["skip", IT("dupSkip", "Skip them")], ["update", IT("dupUpdate", "Update them from the file")]].map(([v, l]) => `<button type="button" class="${(pd.update ? "update" : "skip") === v ? "on" : ""}" data-act="io-dupes" data-v="${v}">${esc(l)}</button>`).join("")}</span><div class="sub">${esc(IT("dupSub", "Trellis remembers where each imported task came from, so importing the same file again doesn't add copies."))}</div></div>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="io-apply" ${n ? "" : "disabled"}>${esc(pd.update && dupes ? IT("goUpd", "Import {n} new, update {m}", { n: fresh, m: dupes }) : IT("go", "Import {count, plural, one {# task} other {# tasks}}", { count: fresh }))}</button></div>`);
  }
  function obsOpts(pd) {
    const o = pd.opts || {};
    return `<div class="io-grid"><label class="io-field">${esc(IT("obsGroup", "Put tasks in"))}<select class="ctl" data-act-change="io-obs-opt" data-k="group">${[["note", IT("obsNote", "A project per note")], ["folder", IT("obsFolder", "A project per folder")], ["inbox", IT("obsInbox", "The Inbox")]].map(([v, l]) => `<option value="${v}" ${(o.group || "note") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="io-field">${esc(IT("obsReq", "Only checkboxes tagged"))}<input class="ctl" data-act-change="io-obs-opt" data-k="requiredTag" value="${esc(o.requiredTag || "")}" placeholder="#task"><span class="sub">${esc(IT("obsReqSub", "Leave empty to import every checkbox. Case-sensitive; #task also matches #task/work."))}</span></label></div>`;
  }
  const KINDS = Object.keys(SRC);
  async function onFile(el) {
    const kind = el.dataset.kind; let files;
    try { files = kind === "outlook" ? await W13C.call("readOutlook", el) : await readFiles(el); } catch (e) { W.pending = { kind, name: "", files: [], plan: { error: String((e && e.message) || e) } }; return preview(); }
    if (!files.length) return;
    const name = files[0].zip || (files.length > 1 ? IT("nFiles", "{n} files", { n: files.length }) : files[0].name);
    W.pending = { kind, name, files, opts: {}, update: kind === "taskwarrior" }; // Taskwarrior: re-import updates by uuid
    W.pending.plan = parseKind(kind, files, W.pending.opts);
    preview();
  }
  ACT["io-file"] = el => onFile(el);
  KINDS.forEach(k => { ACT["io-import-" + k] = el => { el.dataset.kind = k; return onFile(el); }; });
  ACT["io-obs-opt"] = el => { const pd = W.pending; if (!pd) return; pd.opts[el.dataset.k] = el.value.trim(); pd.plan = parseKind(pd.kind, pd.files, pd.opts); preview(); };
  ACT["io-dupes"] = el => { if (!W.pending) return; W.pending.update = el.dataset.v === "update"; preview(); };
  /* Confirm: the plan is applied slice by slice (applyPlanAsync) while the dialog shows progress and a Cancel button; a
     cancelled import is undone before the dialog says so. W.lastRun: the running import's promise (tests). */
  ACT["io-apply"] = () => {
    const pd = W.pending; if (!pd || pd.plan.error || W.abort) return; W.pending = null;
    if (typeof recoverySnapshot === "function") recoverySnapshot("Before import");
    const src = pd.plan.src || SRC[pd.kind]; const signal = { aborted: false }; W.abort = signal;
    const total = pd.plan.tasks.length;
    // R12-01: the progress dialog can't be dismissed (data-modal-lock: Escape, Ctrl+G, a click outside); if something
    // else closes it, a progress chip with Cancel stays on screen until the import ends
    openModal(`<h2 data-modal-lock="io">${esc(IT("rTitleRun", "Importing from {src}", { src }))}</h2><p class="sub" id="io-prog-t" role="status" aria-live="polite">${esc(IT("progress", "{done} of {total} tasks", { done: 0, total }))}</p><progress id="io-prog" class="io-prog" max="1000" value="0" aria-labelledby="io-prog-t"></progress>
      <div class="row-btns"><button type="button" class="btn" data-act="io-cancel">${esc(IT("cancel", "Cancel"))}</button></div>`);
    const onProgress = ({ done, total: units }) => {
      const n = Math.min(total, Math.round((done / units) * total));
      const bar = document.getElementById("io-prog"), txt = document.getElementById("io-prog-t");
      if (!bar || !txt) { chip(signal.aborted ? IT("cancelling", "Cancelling: removing what was imported…") : IT("chip", "Importing from {src}: {done} of {total} tasks", { src, done: n, total }), signal.aborted); return; }
      if (signal.aborted) return;
      bar.value = Math.round((done / units) * 1000); txt.textContent = IT("progress", "{done} of {total} tasks", { done: n, total });
    };
    const fail = e => { console.error(e); openModal(`<h2>${esc(IT("cantTitle", "Can't import from {src}", { src }))}</h2><p class="io-err" role="alert">${esc(String((e && e.message) || e).slice(0, 200))}</p><p class="sub">${esc(IT("nothing", "Nothing was imported."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); };
    const run = applyPlanAsync(pd.plan, { update: pd.update, src, batch: newId(), zip: ((pd.files || []).find(f => f.zipSrc) || {}).zipSrc || null }, { onProgress, signal }).then(rec => {
      if (rec.cancelled) { openModal(`<h2>${esc(IT("cancelledT", "Import cancelled"))}</h2><p class="sub">${esc(IT("nothing", "Nothing was imported."))}</p><div class="row-btns"><button type="button" class="btn primary" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); refresh(); scheduleRender(); return rec; }
      W.last = rec; finished(rec, src); return rec;
    }, e => { fail(e); return null; }).finally(() => { if (W.abort === signal) W.abort = null; chip(null); });
    W.lastRun = run; return run;
  };
  /** The progress chip (an import whose dialog was closed): text, or null to remove it. */
  function chip(text, busy) {
    let el = document.getElementById("io-chip");
    if (text == null) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "io-chip"; el.className = "io-chip"; el.setAttribute("role", "status"); el.innerHTML = `<span class="io-chip-t"></span><button type="button" class="btn sm" data-act="io-cancel">${esc(IT("cancel", "Cancel"))}</button>`; document.body.appendChild(el); }
    el.querySelector(".io-chip-t").textContent = text; /** @type {HTMLButtonElement} */ (el.querySelector("button")).disabled = !!busy;
  }
  ACT["io-cancel"] = () => {
    if (!W.abort) return; W.abort.aborted = true;
    const txt = document.getElementById("io-prog-t"); if (txt) txt.textContent = IT("cancelling", "Cancelling: removing what was imported…");
    document.querySelectorAll('[data-act="io-cancel"]').forEach(b => { /** @type {HTMLButtonElement} */ (b).disabled = true; });
    if (document.getElementById("io-chip")) chip(IT("cancelling", "Cancelling: removing what was imported…"), true);
  };
  function finished(rec, src) {
    const parts = [IT("rNew", "{count, plural, one {# task} other {# tasks}} added", { count: rec.tasks.length })];
    if (rec.updated.length) parts.push(IT("rUpd", "{n} updated", { n: rec.updated.length })); if (rec.skipped) parts.push(IT("rSkip", "{n} already there", { n: rec.skipped }));
    if (rec.projects.length) parts.push(IT("rProj", "{count, plural, one {# project} other {# projects}} created", { count: rec.projects.length }));
    const msg = IT("rTitle", "Imported from {src}", { src }) + ": " + parts.join(", ");
    toast(msg, () => { undoAny(rec).then(() => { toast(undoneMsg(rec)); refresh(); }); if (W.last === rec) W.last = null; });
    openModal(`<h2>${esc(IT("rTitle", "Imported from {src}", { src }))}</h2><p class="sub">${esc(parts.join(", "))}.</p><p class="sub">${esc(IT("rCheck", "Compare a project and a few tasks with the source. If the mapping looks wrong, undo the import, adjust the file and try again."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="io-undo">${ic("history")}${esc(IT("undo", "Undo import"))}</button><button type="button" class="btn primary" data-act="close-modal">${esc(IT("done", "Done"))}</button></div>`);
    refresh(); scheduleRender();
  }
  ACT["io-undo"] = () => { const rec = W.last; if (!rec) return; W.last = null; closeModal(); return undoAny(rec).then(() => { toast(undoneMsg(rec)); refresh(); }); };
  /* R12-04: an import the page closed in the middle of. Its journal action and marker were written before the first
     slice; at the next start the person chooses: undo what was applied (the journal's checked generic steps: added tasks
     to the Trash, a field changed since left) or keep it. With no journal action left, the tasks it added are found by
     their import batch. */
  function interrupted() {
    const m = meta(); let r = null; try { r = m ? m.get(RUN_KEY, null) : null; } catch (e) { r = null; }
    if (!r || typeof r !== "object") return null;
    if (W.applying || (r.tab !== TAB && typeof r.at === "number" && Date.now() - r.at < 10000)) return null; // running here, or (a fresh heartbeat) in another tab
    const j = twj(); const e = j && r.journalId ? j.find(r.journalId, r.ws) : null;
    const batchIds = r.batch ? Store.records("tasks").filter(t => t.importBatch === r.batch && !t.deletedAt && wsOfRec(t) === String(r.ws)).map(t => t.id) : [];
    return Object.assign({}, r, { entry: e, n: e ? e.ops.filter(o => o.coll === "tasks").length : batchIds.length, batchIds });
  }
  function offerInterrupted() {
    const r = W.interrupted = interrupted(); if (!r) return;
    const where = window.OrgWs && OrgWs.name ? OrgWs.name(r.ws) : r.ws;
    const html = `<h2>${esc(IT("intTitle", "An import didn't finish"))}</h2><p class="sub">${esc(IT("intSub", "The page closed while importing from {src} into {ws}. {count, plural, one {# task was} other {# tasks were}} already imported.", { src: r.src || "", ws: where, count: r.n }))}</p>
      <p class="sub">${esc(IT("intHow", "Undo it to move what was added to the Trash and put back the fields it changed (a field changed since is left as it is), or keep what was imported."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="io-int-keep">${esc(IT("intKeep", "Keep it"))}</button><button type="button" class="btn primary" data-act="io-int-undo">${ic("history")}${esc(IT("intUndo", "Undo the import"))}</button></div>`;
    if (document.getElementById("modalWrap") && document.getElementById("modalWrap").hidden) openModal(html); else toast(IT("intToast", "An import didn't finish: {count, plural, one {# task was} other {# tasks were}} already imported.", { count: r.n }), () => ACT["io-int-undo"]());
  }
  ACT["io-int-undo"] = () => {
    const r = W.interrupted || interrupted(); W.interrupted = null; if (!r) return closeModal();
    const j = twj(); let sk = null;
    if (r.entry && j) sk = j.undoEntry(r.journalId, r.ws);
    else if (r.batchIds.length) Store.batch(() => r.batchIds.forEach(id => { const t = Store.get("tasks", id); if (t && !t.deletedAt) { const c = JSON.parse(JSON.stringify(t)); c.deletedAt = Date.now(); saveTask(c); } }));
    clearRunning(); closeModal(); scheduleRender(); refresh();
    const left = (sk || []).length;
    toast(IT("undone", "Import undone") + (left ? " · " + IT("keptFields", "{n} fields changed since, left as they are", { n: left }) : ""));
  };
  ACT["io-int-keep"] = () => {
    const r = W.interrupted || interrupted(); W.interrupted = null; const j = twj();
    if (r && r.entry && j) j.finish(r.journalId, { label: IT("jLabelCut", "Imported {count, plural, one {# task} other {# tasks}} from {src} (interrupted)", { count: r.n, src: r.src || "" }) }, r.ws);
    clearRunning(); closeModal(); refresh();
  };
  W.interruptedNow = interrupted; W.offerInterrupted = offerInterrupted; // (tests)
  whenReady(() => setTimeout(() => { try { offerInterrupted(); } catch (e) { console.error(e); } }, 300));

  /* Planka server (desktop / mobile apps, or any build that may reach the server): API key or username + password, not stored. */
  ACT["form:io-planka"] = async f => {
    const base = String(f.url.value || "").trim().replace(/\/+$/, ""); const key = f.key.value.trim(), user = f.user.value.trim(), pass = f.pass.value;
    if (!/^https?:\/\//i.test(base)) { W.msg = IT("plUrl", "Enter your Planka address, starting with https://"); return refresh(); }
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null;
    const fx = P && P.env && P.env().app && P.nativeFetch ? P.nativeFetch : (u, i) => fetch(u, i);
    W.msg = IT("plBusy", "Reading boards from Planka…"); refresh();
    try {
      const headers = { Accept: "application/json" };
      if (key) headers["X-Api-Key"] = key;
      else { const r = await fx(base + "/api/access-tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailOrUsername: user, password: pass }) }); if (!r.ok) throw new Error(IT("plAuth", "Planka didn't accept the username or password (HTTP {s}).", { s: r.status })); headers.Authorization = "Bearer " + (await r.json()).item; }
      const pr = await fx(base + "/api/projects", { headers }); if (!pr.ok) throw new Error("HTTP " + pr.status);
      const pj = await pr.json(); const boards = ((pj.included && pj.included.boards) || []);
      const out = [];
      for (const b of boards) { const r = await fx(base + "/api/boards/" + encodeURIComponent(b.id), { headers }); if (!r.ok) continue; const j = await r.json(); j.included = Object.assign({ projects: pj.items || [] }, j.included || {}); out.push(j); }
      if (!out.length) throw new Error(IT("plNone", "No boards found for this account."));
      W.msg = ""; W.pending = { kind: "planka", name: base, files: [], opts: {}, update: false, plan: IOX.planka(out, { now: new Date() }) }; refresh(); preview();
    } catch (e) {
      W.msg = IT("plFail", "Couldn't read from Planka: {msg}. On the claude.ai page other sites can't be reached; use the desktop or mobile app, or import a board JSON file.", { msg: (e && e.message) || String(e) });
      refresh();
    }
  };

  /* ---------- Settings sections ---------- */
  // Settings file: Export / Import settings (js/io/settings-file.js, loaded on the first click; CONTRACT.md "Settings file")
  // the Choose how Trellis works keys the file doesn't list yet join it, with the shape of their row (js/settings/choices.js)
  const sfChoice = c => {
    if (c.type === "bool") return { type: "boolean" };
    if (c.type === "int") return { type: "integer", min: c.min, max: c.max };
    if (c.type === "time") return { type: "string", max: 5, test: v => /^\d{2}:\d{2}$/.test(v) };
    const vals = c.options.map(x => x.value).filter(v => v !== "" && v != null);
    const types = [...new Set(vals.map(v => (typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v)))];
    return vals.length ? { type: types.length === 1 ? types[0] : types, enum: vals } : null;
  };
  const sfLoad = () => Promise.all([lzJS("io/settings-file"), lzJS("settings/choices").then(() => lzJS("settings/presets")).catch(() => 0)]).then(() => {
    if (!sfLoad.done) {
      sfLoad.done = true;
      const have = k => k in SettingsFile.KEYS || k in SettingsFile.DEVICE || SettingsFile.extra.some(x => x.key === k);
      CHOICES.forEach(c => {
        const key = c.lp || c.key; if (c.link || !key || key.includes(".") || have(key)) return;
        const shape = sfChoice(c); if (shape) SettingsFile.allow(key, shape, { device: !!c.lp, label: c.label });
      });
    }
    return SettingsFile;
  });
  SETTINGS_SECTIONS.push({ id: "io-settings-file", title: () => L("sf.title"), html: () => `<p class="muted io-small">${esc(L("sf.sub"))}</p><div class="fl-inline"><button type="button" class="btn sm" data-act="sf-export">${ic("archive")}${esc(L("sf.export"))}</button><button type="button" class="btn sm" data-act="sf-pick">${ic("note")}${esc(L("sf.import"))}</button><input type="file" hidden id="sfFile" accept=".json,application/json" data-act-change="sf-import" aria-label="${esc(L("sf.import"))}"></div>` });
  ACT["sf-export"] = () => sfLoad().then(m => m.exportFile());
  ACT["sf-pick"] = el => { const i = el.parentNode.querySelector("#sfFile"); if (i) i.click(); };
  ACT["sf-import"] = el => { const f = el.files && el.files[0]; el.value = ""; if (f) sfLoad().then(m => m.importFile(f)); };
  const fileBtn = (kind, label, accept, extra = "") => `<label class="btn sm io-file">${ic("note")}${esc(label)}<input type="file" hidden accept="${accept}" data-act-change="io-import-${kind}" ${extra}></label>`;
  SETTINGS_SECTIONS.push({ id: "io-import", title: () => IT("impTitle", "More importers"), html: () => `<p class="muted io-small">${esc(IT("impSub", "Every import shows a preview with counts, the field mapping and warnings first. Importing the same file again skips (or updates) tasks it brought in before, and you can undo each import."))}</p>
    <div class="io-imps">
      <div class="io-imp"><b>Vikunja</b><span class="muted">${esc(IT("vkHelp", "The ZIP from Settings → Data export (or its data.json). Projects, buckets, labels, repeats, reminders and subtasks come across."))}</span><span class="hstack">${fileBtn("vikunja", IT("vkBtn", "Vikunja export (ZIP or JSON)"), ".zip,.json,application/zip,application/json")}</span></div>
      <div class="io-imp"><b>Trello</b><span class="muted">${esc(IT("trHelp", "Board menu → Print, export and share → Export as JSON. Lists become sections, checklists stay checklists."))}</span><span class="hstack">${fileBtn("trello", IT("trBtn", "Trello board (JSON)"), ".json,application/json")}</span></div>
      <div class="io-imp"><b>Microsoft To Do</b><span class="muted">${esc(IT("msHelp", "A JSON export of your lists with their tasks (Microsoft Graph). Important becomes starred, steps become checklist items."))}</span><span class="hstack">${fileBtn("mstodo", IT("msBtn", "Microsoft To Do (JSON)"), ".json,application/json")}</span></div>
      <div class="io-imp"><b>Microsoft To Do (Outlook)</b><span class="muted">${esc(LX("w13c.olHelp", "The CSV that classic Outlook for Windows saves when you export the Tasks folder (English or Chinese column names). Everything goes into one project named after the file."))}</span><span class="hstack">${fileBtn("outlook", LX("w13c.olBtn", "Outlook Tasks (CSV)"), ".csv,text/csv")}</span></div>
      <div class="io-imp"><b>WeKan</b><span class="muted">${esc(IT("wkHelp", "Board menu → Export board → JSON."))}</span><span class="hstack">${fileBtn("wekan", IT("wkBtn", "WeKan board (JSON)"), ".json,application/json")}</span></div>
      <div class="io-imp"><b>Planka</b><span class="muted">${esc(IT("pkHelp", "A board JSON file, or read the boards straight from your Planka server (the address and key are used once and not stored). Cards in closed lists are imported as completed; the trash list is skipped."))}</span><span class="hstack">${fileBtn("planka", IT("pkBtn", "Planka board (JSON)"), ".json,application/json")}</span>
        <details class="io-details"><summary>${esc(IT("pkServer", "Import from a Planka server"))}</summary><form class="io-grid" data-form="io-planka" autocomplete="off"><label class="io-field">${esc(IT("pkUrl", "Planka address"))}<input class="ctl" name="url" type="url" placeholder="https://planka.example.com"></label><label class="io-field">${esc(IT("pkKey", "API key"))}<input class="ctl" name="key" type="password"></label><label class="io-field">${esc(IT("pkUser", "or username"))}<input class="ctl" name="user"></label><label class="io-field">${esc(IT("pkPass", "and password"))}<input class="ctl" name="pass" type="password"></label><div><button class="btn sm" type="submit">${esc(IT("pkGo", "Read boards"))}</button></div></form></details></div>
      <div class="io-imp"><b>Apple Reminders</b><span class="muted">${esc(IT("arHelp", "An .ics file of a Reminders list (VTODO, for example from iCloud or a Reminders export app) or a Reminders CSV. Each list becomes a project; flags, priorities, alarms, repeats and subtasks come across."))}</span><span class="hstack">${fileBtn("reminders", IT("arBtn", "Reminders (.ics or CSV)"), ".ics,.csv,text/calendar,text/csv", "multiple")}</span></div>
      <div class="io-imp"><b>Taskwarrior</b><span class="muted">${esc(IT("twHelp", "The output of task export (a JSON array, or one task per line). Projects, tags, dates, dependencies, annotations, repeats and UDAs come across; importing the file again updates tasks by UUID."))}</span><span class="hstack">${fileBtn("taskwarrior", IT("twBtn", "Taskwarrior export (JSON)"), ".json,.jsonl,.txt,application/json,text/plain")}</span></div>
      <div class="io-imp"><b>TaskPaper</b><span class="muted">${esc(IT("tpHelp", "Plain-text outlines from OmniFocus (File → Export → TaskPaper), TaskPaper or Taskmator: projects end with “:”, tasks start with “- ”, @due(), @defer(), @flagged and @tags() are read."))}</span><span class="hstack">${fileBtn("taskpaper", IT("tpBtn", "TaskPaper file"), ".taskpaper,.txt,.md,text/plain")}</span></div>
      <div class="io-imp"><b>Obsidian</b><span class="muted">${esc(IT("obHelp", "Pick your vault folder (or a ZIP of it). Markdown checkboxes with their #tags, Tasks-plugin dates and nesting, or TaskNotes files, become tasks with an Open in Obsidian link. Run it again later to pick up new tasks and completions."))}</span><span class="hstack">${fileBtn("obsidian", IT("obBtnDir", "Vault folder"), "", "webkitdirectory multiple")}${fileBtn("obsidian", IT("obBtnZip", "Vault ZIP or notes"), ".zip,.md,application/zip,text/markdown", "multiple")}</span></div>
    </div>
    ${W.msg ? `<p class="io-msg" role="status">${esc(W.msg)}</p>` : ""}
    ${W.last ? `<div class="callout io-last"><span>${esc(IT("lastImp", "Last import: {n} tasks from {src}", { n: W.last.tasks.length, src: W.last.src }))}</span><button type="button" class="btn sm" data-act="io-undo">${esc(IT("undo", "Undo import"))}</button></div>` : ""}` });
  W._h = { IT, dataNow, deliver, liveProjects, safeName, wsOnly, everyWs, pl, refresh, spx, stamp };

  addStyle(`
  .io-small{margin:0;font-size:12px}
  .io-imps{display:flex;flex-direction:column;gap:8px}
  .io-imp{display:flex;flex-direction:column;gap:4px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);min-width:0}
  .io-imp>.muted{font-size:12px}
  .io-imp .hstack{flex-wrap:wrap;gap:6px}
  .io-file{cursor:pointer}
  .io-details summary{cursor:pointer;font-size:13px;color:var(--muted)}
  .io-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:6px 0}
  .io-field{display:flex;flex-direction:column;gap:3px;font-size:13px;min-width:0}
  .io-field .sub{font-size:11px;color:var(--muted)}
  .io-field .seg{flex-wrap:wrap}
  .io-kpis{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.io-prog{display:block;width:100%;height:10px;margin:10px 0 4px;accent-color:var(--accent)}
  .io-chip{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:60;display:flex;gap:10px;align-items:center;max-width:calc(100vw - 32px);padding:8px 12px;border-radius:999px;background:var(--panel,var(--bg));color:var(--fg,inherit);border:1px solid var(--line);box-shadow:0 4px 18px rgba(0,0,0,.18);font-size:13px}
  .io-h{font-size:14px;margin:12px 0 4px}
  .io-scroll{overflow-x:auto;max-width:100%}
  .io-table{border-collapse:collapse;width:100%;font-size:13px}
  .io-table th,.io-table td{border-bottom:1px solid var(--line);padding:4px 6px;text-align:left;vertical-align:top}
  .io-table th{color:var(--muted);font-weight:600}
  .io-warn{margin:8px 0;padding:8px 8px 8px 26px;border-radius:8px;background:var(--surface-2);color:var(--warn);font-size:13px}
  .io-err{color:var(--p1)}
  .io-msg{margin:0;font-size:13px}
  .io-last{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .io-btns{flex-wrap:wrap;align-items:flex-end}
  `);
})();
