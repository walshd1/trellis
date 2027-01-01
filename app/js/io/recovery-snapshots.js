/* Debug log, recovery snapshots, archive retention, attachment cleanup (prefix mg). Loads at start-up (index.html). ACT:
 * ret-confirm. Registers: the Lazy group "mg-settings" (js/io/recovery-settings.js: the Debug log and Recovery snapshots
 * sections and their buttons dlog-toggle, dlog-view, dlog-copy, dlog-clear, rec-take, rec-del, rec-restore, att-orphans,
 * through Lazy.act stubs), Layers: act:bulk-trash, act:trash-bulk-purge, act:trash-empty. Tests: test/mindwtr-gaps.smoke.js,
 * test/r12.smoke.js. */
"use strict";
(function () {
  const MGX = LXP("mg.");
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { recovery: "data", debuglog: "about", datefmt: "general", schedtime: "calendar" });
  /* ---------- Debug log ---------- */
  const DLOG_KEY = "trellis-debug-log-v1", DLOG_MAX = 300;
  const dlogOn = () => !!lpGet("debugLog", false);
  function dlogRead() { try { return SafeJSON.or(localStorage.getItem(DLOG_KEY), []) || []; } catch (e) { return []; } }
  /** Add a line to the debug log (only while it is on; the newest lines are kept). */
  function dlogWrite(level, msg) {
    if (!dlogOn()) return;
    const a = dlogRead(); a.push({ at: Date.now(), level, msg: String(msg == null ? "" : msg).slice(0, 500) });
    while (a.length > DLOG_MAX) a.shift();
    try { localStorage.setItem(DLOG_KEY, JSON.stringify(a)); } catch (e) { /* the log itself cannot report a failure */ }
  }
  // Every entry goes through Pipes "dlog:msg" (js/security/redaction.js redacts it; a throw there leaves the call and writes
  // nothing): window.dlog, this file's own entries (window errors, unhandled rejections, console errors and warnings, views
  // opened, snapshots) and recoverySnapshots.log (js/views/view-options.js). This file's calls skip the pipe while the log is off.
  function dlog(level, msg) { if (dlogOn()) dlogWrite(level, Pipes.run("dlog:msg", msg)); }
  // window.dlog runs the pipe even while the log is off (as before). Read-only and fixed: it can't be swapped for one that skips the pipe
  Object.defineProperty(window, "dlog", { value: function (level, msg) { return dlogWrite.call(this, level, Pipes.run("dlog:msg", msg)); }, enumerable: true, writable: false, configurable: false });
  /* recent errors for the diagnostic report (js/io/diagnostics.js, Settings → About): the last ERR_MAX window errors and
     unhandled rejections, in memory only (never stored or sent), each redacted through Pipes "dlog:msg" as it is kept */
  const ERR_RING = [], ERR_MAX = 20;
  /** Keep an error line (redacted, 300 characters at most) in the in-memory ring; the oldest drops out. */
  const errKeep = msg => { try { ERR_RING.push({ at: Date.now(), msg: String(Pipes.run("dlog:msg", msg)).slice(0, 300) }); if (ERR_RING.length > ERR_MAX) ERR_RING.shift(); } catch (x) { /* not kept */ } };
  window.addEventListener("error", e => { const m = (e.message || "Script error") + (e.filename ? ` (${String(e.filename).split("/").pop()}:${e.lineno})` : ""); errKeep(m); try { dlog("error", m); } catch (x) { /* not recorded */ } });
  window.addEventListener("unhandledrejection", e => { const m = "Unhandled promise rejection: " + ((e.reason && (e.reason.message || e.reason.code)) || e.reason); errKeep(m); try { dlog("error", m); } catch (x) { /* not recorded */ } });
  ["error", "warn"].forEach(k => {
    const orig = console[k];
    console[k] = function (...a) { try { dlog(k, a.map(x => x && x.message ? x.message : typeof x === "string" ? x : (() => { try { return JSON.stringify(x); } catch (e) { return String(x); } })()).join(" ")); } catch (e) { /* the log itself cannot report a failure */ } return orig.apply(console, a); };
  });
  window.addEventListener("hashchange", () => dlog("info", "Opened view " + String(TrellisInbound.route(location.hash.slice(1)) || "(refused)").slice(0, 120).replace(/^task-.*/, "task"))); // inbound boundary (lib/inbound.js): only a route is logged

  /* ---------- Recovery snapshots (Mindwtr: roll back an import or restore later) ---------- */
  const REC_KEY = "trellis-recovery-v1", REC_MAX = 5;
  let recMem = null;
  function recList() { if (recMem) return recMem.slice(); try { return SafeJSON.or(localStorage.getItem(REC_KEY), []) || []; } catch (e) { return []; } }
  /* newest: the JSON length of the snapshot just taken. A library over REC_LS_MAX characters can't fit in localStorage
     (its quota is about 5 M characters for everything): it is kept for this session without trying, which on a
     5,000-task library spent ~300 ms writing the list again and again (Taskwarrior round-2 bug 11). */
  const REC_LS_MAX = 5e6;
  /* Red team R12-04: snapshots too big for localStorage go to IndexedDB (database "trellis-recovery"), so a large
     library's "Before import" snapshot survives the tab closing mid-import; read back into memory at start-up. */
  const REC_IDB = "trellis-recovery", REC_OS = "snaps";
  /** Open the recovery snapshots' IndexedDB store. → Promise<IDBDatabase> */
  const recIdb = () => new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error("no IndexedDB")); const r = indexedDB.open(REC_IDB, 1); r.onupgradeneeded = () => { r.result.createObjectStore(REC_OS); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  /** Run fn on the snapshots store in a transaction of mode. → Promise */
  const recIdbDo = (mode, fn) => recIdb().then(db => new Promise((res, rej) => { const tx = db.transaction(REC_OS, mode); const q = fn(tx.objectStore(REC_OS)); tx.oncomplete = () => { db.close(); res(q && q.result); }; tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); }; }));
  let recIdbChain = Promise.resolve();
  const REC_FLAG = "trellis-recovery-idb"; // set while IndexedDB holds the list: only then is it opened at start-up
  const recFlag = on => { try { if (on) localStorage.setItem(REC_FLAG, "1"); else localStorage.removeItem(REC_FLAG); } catch (e) { /* */ } };
  /** Store the snapshot list in IndexedDB (writes chained, so they land in order); an empty list deletes it. */
  const recIdbPut = list => (recIdbChain = recIdbChain.then(() => { recFlag(!!(list && list.length)); return recIdbDo("readwrite", os => (list && list.length ? os.put(list, "list") : os.delete("list"))); }).catch(e => { dlog("warn", "Recovery snapshots not saved to IndexedDB: " + ((e && e.message) || e)); }));
  const recLsMax = () => (window.recoverySnapshots && window.recoverySnapshots.lsMax) || REC_LS_MAX; // (tests: a small library stands in for a large one)
  /** Keep the snapshot list: localStorage while it fits, else IndexedDB (and memory). */
  function recSave(list, newest) {
    list = list.slice(-REC_MAX);
    if (window.TrellisAtRest && TrellisAtRest.on()) { recMem = list; try { localStorage.removeItem(REC_KEY); } catch (e) { /* */ } return false; } // encryption at rest (js/security/atrest.js): this session only
    if (newest > recLsMax()) { recMem = list; try { localStorage.removeItem(REC_KEY); } catch (e) { /* */ } recIdbPut(list); return false; }
    while (list.length) { try { localStorage.setItem(REC_KEY, JSON.stringify(list)); if (recMem) recIdbPut(null); recMem = null; return true; } catch (e) { if (list.length <= 1) break; list.shift(); } }
    recMem = list; try { localStorage.removeItem(REC_KEY); } catch (e) { /* */ } recIdbPut(list); return false; // too big for local storage: IndexedDB
  }
  const recReady = (() => { try { return localStorage.getItem(REC_FLAG) === "1"; } catch (e) { return false; } })() ? recIdbDo("readonly", os => os.get("list")).then(v => { if (Array.isArray(v) && v.length && !recMem) { let ls = []; try { ls = SafeJSON.or(localStorage.getItem(REC_KEY), []) || []; } catch (e) { ls = []; } const ids = new Set(v.map(x => x.id)); recMem = v.concat(ls.filter(x => !ids.has(x.id))).sort((a, b) => a.at - b.at).slice(-REC_MAX); } }).catch(() => {}) : Promise.resolve();
  // None in the sandbox (sample data, Sandbox.active): checked here, so every path stops (window.recoverySnapshot, this file's
  // own actions, js/views/view-options.js's copy through recoverySnapshots.take).
  function recoverySnapshot(label) {
    if (!S.ready || Sandbox.active) return null;
    const list = recList(); const last = list[list.length - 1];
    if (last && last.label === label && Date.now() - last.at < 3000) return last; // one snapshot per action
    const snap = { id: newId(), at: Date.now(), label: String(label || "Snapshot"), counts: (d => ({ tasks: d.tasks.filter(t => !t.deletedAt).length, projects: d.projects.filter(p => !p.deletedAt).length }))(allWorkspacesData()), data: null }; const json = JSON.stringify(Store.snapshot()); snap.data = JSON.parse(json); // every workspace (js/core/store.js canonical maps) and document pages (wave 9)
    list.push(snap); recSave(list, json.length); dlog("info", "Recovery snapshot: " + snap.label);
    return snap;
  }
  window.recoverySnapshot = label => recoverySnapshot(label);
  window.recoverySnapshots = () => recList().map(s => ({ id: s.id, at: s.at, label: s.label, counts: s.counts }));
  window.recoverySnapshots.errors = () => ERR_RING.map(x => Object.assign({}, x)); // the recent-errors ring (js/io/diagnostics.js)
  window.recoverySnapshots.ready = recReady; // (tests: the IndexedDB copy has been read)
  window.recoverySnapshots.saved = () => recIdbChain; // (tests: the IndexedDB copy has been written)
  window.recoverySnapshots.take = recoverySnapshot; // js/views/view-options.js's copy
  window.recoverySnapshots.log = dlog; // js/views/view-options.js's debug log (through "dlog:msg", redacted, like every entry)
  function replaceAll(d) { return Store.withOrigin("restore", () => replaceAllNow(d)); } // js/core/store.js origin
  /** Roll back: replace the open workspaces' data with a snapshot's, keeping other workspaces' records. */
  function replaceAllNow(d) {
    const tasks = keepOtherWorkspaces("tasks", d.tasks || {}), projects = keepOtherWorkspaces("projects", d.projects || {});
    ownRecords(S.tasks).forEach(t => { if (!tasks[t.id]) persistTask(t, true); }); // every workspace
    ownRecords(S.projects).forEach(p => { if (!projects[p.id]) persistProject(p, true); });
    Store.replaceAll({ tasks, projects, settings: keepOtherWorkspaces("settings", Object.assign(defaultSettings(), d.settings || {})) });
    if (d.pages && typeof d.pages === "object") { if (window.PagesStore && PagesStore.replacePages) PagesStore.replacePages(d.pages); else S.settings.pages = Object.assign({}, S.settings.pages || {}, d.pages); } // document pages (js/notes/pages-store.js)
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    persistSettings(); invalidateHeader(); S.sel.clear(); scheduleRender();
  }
  /** Roll back to snapshot id, taking a snapshot of the current state first. → false when it is gone */
  function recRestore(id) {
    const s = recList().find(x => x.id === id); if (!s) return false;
    recoverySnapshot("Before rolling back to “" + s.label + "”");
    replaceAll(clone(s.data)); dlog("info", "Restored recovery snapshot: " + s.label);
    toast(MGX("recRestored", "Restored the snapshot from {when}", { when: new Date(s.at).toLocaleString() }));
    return true;
  }
  window.recRestore = recRestore;
  // Settings → Debug log and Recovery snapshots (the sections and their buttons): js/io/recovery-settings.js, loaded
  // when a section is first drawn or one of its actions runs
  Lazy.group("mg-settings", { files: ["js/io/recovery-settings.js"], area: "io", kb: 6, ctx: { DLOG_KEY, dlogOn, dlogRead, dlog, recList, recSave, recoverySnapshot, recRestore } });
  Lazy.act("mg-settings", "dlog-toggle", "dlog-view", "dlog-copy", "dlog-clear", "rec-take", "rec-del", "rec-restore", "att-orphans");
  Lazy.settings("mg-settings", { id: "debuglog", title: () => MGX("debugTitle", "Debug log") });
  Lazy.settings("mg-settings", { id: "recovery", title: () => MGX("recTitle", "Recovery snapshots") });
  // Snapshots before bulk deletes.
  ["bulk-trash", "trash-bulk-purge", "trash-empty"].forEach(name => { if (ACT[name]) Layers.add("act:" + name, (args, inner) => { const el = args[0]; if (name === "bulk-trash" ? S.sel.size > 1 : (el && el.dataset && el.dataset.confirm)) recoverySnapshot(name === "bulk-trash" ? "Before deleting " + S.sel.size + " tasks" : "Before permanent delete"); return inner(args); }); });

  /* ---------- Archive retention confirmation ---------- */
  function retentionEligible(days) {
    const s = Object.assign({}, S.settings, { archiveRetentionDays: days, trashDays: 1e9, autoArchiveDays: null });
    return Engine.lifecycle(allWorkspacesData().tasks, {}, new Date(), s).purge.map(id => S.tasks[id]).filter(Boolean); // every workspace, like the sweep
  }
  window.confirmRetention = v => {
    v = v == null || v === "" ? null : Number(v); const cur = S.settings.archiveRetentionDays || null;
    if (!v || (cur && v >= cur)) return false;
    const el = retentionEligible(v);
    openModal(`<h2>${esc(MGX("retTitle", "Delete archived tasks after {days} days?", { days: v }))}</h2>
      <p class="sub">${esc(MGX("retSub", "Archived tasks older than {days} days will be deleted permanently, now and from then on. They don't go to Trash. Backups and recovery snapshots you already have are kept.", { days: v }))}</p>
      <p><b>${esc(el.length ? MGX("retEligible", "{count} eligible now:", { count: I7p(el.length, "archived task") }) : MGX("retNoneNow", "No archived tasks are old enough yet; future ones will be deleted when they reach {days} days.", { days: v }))}</b></p>
      ${el.length ? `<ul class="mg-ret">${el.slice(0, 20).map(t => `<li>${esc(t.title || "Untitled")} <span class="muted">· ${esc(MGX("retArchived", "archived {when}", { when: fmtAgo(t.archivedAt) }))}</span></li>`).join("")}${el.length > 20 ? `<li class="muted">${esc(MGX("retMore", "and {count} more", { count: el.length - 20 }))}</li>` : ""}</ul>` : ""}
      <div class="row-btns"><button class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn danger" data-act="ret-confirm" data-v="${v}">${esc(el.length ? MGX("retGo", "Turn on and delete {count} permanently", { count: el.length }) : MGX("retGo0", "Turn on"))}</button></div>`);
    return true;
  };
  ACT["ret-confirm"] = el => {
    const v = Number(el.dataset.v); if (retentionEligible(v).length) recoverySnapshot("Before archive cleanup");
    setSetting("archiveRetentionDays", v); closeModal(); sweep(); dlog("info", "Archive retention set to " + v + " days");
    toast(MGX("retOn", "Archived tasks are deleted after {days} days", { days: v })); refreshSettingsPage();
  };

  addStyle(`
  .mg-ret{max-height:240px;overflow:auto;margin:0 0 6px;padding-left:20px}
  `);
})();
