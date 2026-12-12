/* Settings → Data → More importers: preview, import, undo (IOXUI: test hook; prefix io). Loads at start-up (index.html). ACT:
 * io-file, io-obs-opt, io-dupes, io-apply, io-cancel, io-undo, io-int-undo, io-int-keep, form:io-planka, sf-export …. Registers:
 * SETTINGS_SECTIONS ×2, SYNC_HOOKS.start, Store.on ×2, Store.intercept. Tests: test/io-extra.smoke.js, test/io-extra.test.js,
 * test/r11.smoke.js, test/r12.smoke.js, test/settings-file.smoke.js. */
"use strict";
(function () {
  if (typeof window === "undefined" || typeof ACT === "undefined" || typeof SETTINGS_SECTIONS === "undefined") return;
  const IT = LXP("io.");
  /** @type {any} open namespace: other code adds members (window.IOXUI is any in app/types/globals.d.ts) */ const W = window.IOXUI = { pending: null, last: null, saved: recentLog(), list: [], backups: 0, idb: null, msg: "", folder: null }; // state + test hooks
  const refresh = refreshSettingsPage; // js/core/core.js
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  /** A local timestamp for file names: YYYY-MM-DD-HHMM. */
  const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "io-import": "data", "io-export": "data", "io-backup": "data", "io-settings-file": "data" });
  /* ---------- saving files ---------- */
  /** Save an export (saveDownload: CAP.downloads, else a link) and toast the result; W.saved lists every file for tests. */
  function deliver(filename, data, type) {
    W.saved.push({ filename, type, size: data.length, text: typeof data === "string" ? data : null, bytes: typeof data === "string" ? null : data });
    saveDownload(filename, data, type).then(ok => toast(ok ? IT("saved", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }
  W.deliver = deliver; // other parts save files the same way (e.g. js/objects/objects-ui.js: an uploaded file of a Files property)
  // Exports cover every workspace (js/projects/workspaces.js) unless "Only the open workspace" is ticked (per device).
  const wsOnly = () => typeof lpGet === "function" && lpGet("ioExpWsOnly", false) === true && typeof OrgWs !== "undefined" && OrgWs.multi();
  /** Tasks, projects, areas and settings of every workspace (js/projects/workspaces.js allWorkspacesData; else the open data). */
  const everyWs = () => (typeof allWorkspacesData === "function" ? allWorkspacesData() : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings });
  const spx = d => (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(d) : d); // shared spaces only when chosen (js/spaces/spaces.js)
  /** What exports cover: the open workspace when "Only the open workspace" is ticked, else every workspace (shared spaces only when chosen); live tasks and projects. IOXUI.dataNow */
  const dataNow = () => { const d = wsOnly() ? { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: visibleAreas() } : spx(everyWs()); return { tasks: d.tasks.filter(t => !t.deletedAt), projects: d.projects.filter(p => !p.deletedAt), areas: d.areas || [] }; };
  W.dataNow = dataNow; // js/notes/office-export.js (tasks as a spreadsheet) follows the same scope
  const safeName = s => String(s || "Untitled").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";

  /* ---------- importers: the sources (js/io/import-preview.js reads their files) ---------- */
  const SRC = { vikunja: "Vikunja", trello: "Trello", mstodo: "Microsoft To Do", wekan: "WeKan", planka: "Planka", reminders: "Apple Reminders", outlook: "Outlook Tasks CSV", taskpaper: "TaskPaper", obsidian: "Obsidian", taskwarrior: "Taskwarrior" };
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
  /** Tasks with an external id ({system, id}) by key: here (open workspace, editable; a live copy wins over a trashed one) and elsewhere (live in another workspace). → {here, elsewhere} */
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
  /** Plan project key → an existing live project with the same name and parent (an import reuses it), or null. */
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
  /** Apply a whole plan at once (one coalesced batch, one undo-journal action). opts {update, src, batch, ws, zip}. IOXUI.applyPlan → the import record {tasks, projects, updated, skipped, …} */
  function applyPlan(plan, opts = {}) {
    const rec = newRec(opts); const it = applyGen(plan, opts, rec, () => 1);
    slice(rec, () => { while (!it.next().done); });
    journal(rec, opts);
    return rec;
  }
  const BIG = 2000; // tasks: an import this large moves a localStorage library to IndexedDB first
  /** A fresh import record: what was added and updated, counts, the workspace it goes to (rec.ws) and the records as written (rec.wrote). */
  const newRec = opts => ({ tasks: [], projects: [], areas: [], sections: [], updated: [], skipped: 0, trashed: 0, elsewhere: 0, src: opts.src || "", ws: opts.ws != null ? String(opts.ws) : openWs(), wrote: new Map(), jDone: { tasks: 0, projects: 0, updated: 0 } });
  const twj = () => { try { return TWJ && TWJ.quiet ? TWJ : null; } catch (e) { return null; } }; // js/taskwarrior/undo.js (loads later)
  const quiet = fn => { const j = twj(); return j ? j.quiet(fn) : fn(); };
  const IGN = new Set(["updatedAt", "modifiedBy", "activity", "_clk", "firedKeys", "calEvents"]); // bookkeeping, not an edit
  const J = v => (v === undefined ? "null" : JSON.stringify(v));
  /** The record as the import wrote it (rec.wrote keeps JSON), or null. */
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
  /** Mark an import as running in device meta (ioImportRunning: tab, workspace, journal action, batch, source, heartbeat), so a page closed mid-import is offered an undo next time. */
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
  /** The undo steps of an import (red team R12-02), yielding while more() ≤ 0: added tasks still as written go to the Trash, updated fields go back unless changed since; rec.kept counts what was left. */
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
  W.applyPlan = applyPlan; W.applyPlanAsync = applyPlanAsync; W.undoImport = undoImport; W.undoImportAsync = undoImportAsync;
  W._i = { SRC, extIndex, matchFor, wsLabel, projectReuse, undoAny }; // js/io/import-preview.js

  /* ---------- importers: the Lazy group "importers" (featImporters) ----------
     The parsers (js/taskwarrior/tw-format.js, the Taskwarrior format on TWA; js/io/importers.js Importers, js/io/importers-more.js IOX), reading files and the preview
     (js/io/import-preview.js) and the export formats (js/io/export-formats.js) load on first use: these stubs keep the
     actions and the two Settings sections at their old place. Callers elsewhere run `await Lazy.use("importers")` first. */
  Lazy.group("importers", { files: ["js/taskwarrior/tw-format.js", "js/io/importers.js", "js/io/importers-more.js", "js/io/import-preview.js", "js/io/export-formats.js"], key: "featImporters", kb: 140, area: "io",
    label: () => LX("lzf.imp", "Importers and export formats"), help: () => LX("lzf.impH", "Import from other apps (Vikunja, Trello, Microsoft To Do, Taskwarrior, TaskPaper and more) and export TaskPaper, HTML or Todoist files. Backups keep working while this is off.") });
  const KINDS = Object.keys(SRC);
  Lazy.act("importers", "io-file", ...KINDS.map(k => "io-import-" + k), "io-obs-opt", "io-dupes", "io-apply", "io-cancel", "io-undo");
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
  /** At start-up: offer to undo or keep an import the page closed in the middle of (a dialog, or a toast when another dialog is open). */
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

  Lazy.act("importers", "form:io-planka"); // Planka server: js/io/import-preview.js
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
  /** Load the settings file module (js/io/settings-file.js) and, once, add the Choose how Trellis works keys it doesn't list yet with their row's shape. → Promise of SettingsFile */
  const sfLoad = () => Promise.all([lzJS("io/settings-file"), Lazy.load("settingspage") /* its preview reads the labels of the Settings page */, lzJS("settings/choices").then(() => lzJS("settings/presets")).catch(() => 0)]).then(() => {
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
  /** A file-picker button for a source (io-import-<kind>). */
  const fileBtn = (kind, label, accept, extra = "") => `<label class="btn sm io-file">${ic("note")}${esc(label)}<input type="file" hidden accept="${accept}" data-act-change="io-import-${kind}" ${extra}></label>`;
  /** Settings → Data → More importers (hidden while the importers feature is off; its buttons load the group): a file button per source, the
   *  Planka server form, the status line and the last import's Undo. */
  const importHTML = () => `<p class="muted io-small">${esc(IT("impSub", "Every import shows a preview with counts, the field mapping and warnings first. Importing the same file again skips (or updates) tasks it brought in before, and you can undo each import."))}</p>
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
    ${W.last ? `<div class="callout io-last"><span>${esc(IT("lastImp", "Last import: {n} tasks from {src}", { n: W.last.tasks.length, src: W.last.src }))}</span><button type="button" class="btn sm" data-act="io-undo">${esc(IT("undo", "Undo import"))}</button></div>` : ""}`;
  SETTINGS_SECTIONS.push({ id: "io-import", lazy: "importers", title: () => IT("impTitle", "More importers"), html: importHTML });
  const lpOk = typeof lpGet === "function";
  /** Settings → Data → Export formats: (hidden while the importers feature is off; the buttons load js/io/export-formats.js): include completed, only the open workspace, the export buttons and a project template. */
  const exportHTML = () => {
    const projects = liveProjects().filter(p => p.status !== "archived").sort((a, b) => a.name.localeCompare(b.name));
    return `<p class="muted io-small">${esc(IT("expSub", "Take your tasks to other apps or onto paper. These exports include open tasks; tick the box to add completed ones to TaskPaper and HTML."))}</p>
    <label class="switch"><input type="checkbox" data-act-change="io-exp-done" ${lpOk && lpGet("ioExpDone", false) ? "checked" : ""}><span>${esc(IT("expDone", "Include completed tasks"))}</span></label>
    ${typeof OrgWs !== "undefined" && OrgWs.multi() ? `<label class="switch"><input type="checkbox" data-act-change="io-exp-ws" ${wsOnly() ? "checked" : ""}><span>${esc(IT("expWsOnly", "Only the open workspace (otherwise every workspace)"))}</span></label>` : ""}
    <div class="fl-inline io-btns"><button type="button" class="btn sm" data-act="io-export-taskpaper">${ic("note")}${esc(IT("expTp", "Export TaskPaper"))}</button><button type="button" class="btn sm" data-act="io-export-html">${ic("note")}${esc(IT("expHtml", "Export HTML (printable)"))}</button><button type="button" class="btn sm" data-act="io-export-todoist">${ic("archive")}${esc(IT("expTd", "Export Todoist CSV (ZIP, one file per project)"))}</button><button type="button" class="btn sm" data-act="xo-open-tasks">${ic("table")}${esc(LX("xo.tasks", "Tasks as a spreadsheet…"))}</button></div>
    <div class="fl-inline io-btns"><label class="io-field">${esc(IT("tplLabel", "Project template"))}<select class="ctl" data-io-tpl>${projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("") || `<option value="">${esc(IT("tplNone", "No projects yet"))}</option>`}</select></label><button type="button" class="btn sm" data-act="io-export-template" ${projects.length ? "" : "disabled"}>${ic("table")}${esc(IT("expTpl", "Export as Todoist template (CSV)"))}</button></div>
    <p class="muted io-small">${esc(IT("expTdSub", "Todoist imports these files with “Import from template”; Trellis re-imports them with the Todoist importer. Templates leave out dates and assignees."))}</p>`;
  };
  SETTINGS_SECTIONS.push({ id: "io-export", lazy: "importers", title: () => IT("expTitle", "Export formats"), html: exportHTML });
  Lazy.act("importers", "io-export-taskpaper", "io-export-html", "io-exp-done", "io-exp-ws", "io-export-todoist", "io-export-template"); // js/io/export-formats.js
  W._h = { IT, dataNow, deliver, liveProjects, safeName, wsOnly, everyWs, pl, refresh, spx, stamp, lpOk };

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
