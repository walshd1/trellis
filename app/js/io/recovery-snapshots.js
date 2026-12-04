/* Debug log, recovery snapshots, archive retention, attachment cleanup (prefix mg). Loads at start-up (index.html). ACT:
 * dlog-toggle, dlog-view, dlog-copy, dlog-clear, rec-take, rec-del, rec-restore, att-orphans, ret-confirm. Registers:
 * SETTINGS_SECTIONS ×2, Layers: act:bulk-trash, act:trash-bulk-purge, act:trash-empty. Tests: test/mindwtr-gaps.smoke.js,
 * test/r12.smoke.js. */
"use strict";
(function () {
  const $1 = $; // js/core/core.js
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const plural = I7p; // js/i18n/i18n.js
  const MGX = LXP("mg.");
  const curProject = () => { const m = /^project-(.+)$/.exec(S.route || ""); return m ? S.projects[m[1]] : null; };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { recovery: "data", debuglog: "about", datefmt: "general", schedtime: "calendar" });
  /* ---------- 1. Debug log ---------- */
  const DLOG_KEY = "trellis-debug-log-v1", DLOG_MAX = 300;
  const dlogOn = () => !!lpGet("debugLog", false);
  function dlogRead() { try { return SafeJSON.or(localStorage.getItem(DLOG_KEY), []) || []; } catch (e) { return []; } }
  /** Add a line to the debug log (only while it is on; the newest lines are kept). */
  function dlogWrite(level, msg) {
    if (!dlogOn()) return;
    const a = dlogRead(); a.push({ at: Date.now(), level, msg: String(msg == null ? "" : msg).slice(0, 500) });
    while (a.length > DLOG_MAX) a.shift();
    try { localStorage.setItem(DLOG_KEY, JSON.stringify(a)); } catch (e) {}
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
    console[k] = function (...a) { try { dlog(k, a.map(x => x && x.message ? x.message : typeof x === "string" ? x : (() => { try { return JSON.stringify(x); } catch (e) { return String(x); } })()).join(" ")); } catch (e) {} return orig.apply(console, a); };
  });
  window.addEventListener("hashchange", () => dlog("info", "Opened view " + String(location.hash.slice(1)).replace(/^task-.*/, "task")));
  const fmtStamp = ms => new Date(ms).toISOString().replace("T", " ").slice(0, 19);
  /** The debug log as text, with the build and browser, for copying. */
  const dlogText = () => ["Trellis debug log", "Exported " + new Date().toISOString(), `Build: ${(window.TRELLIS_BUILD && window.TRELLIS_BUILD.version) || (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "page")} · ${window.TRELLIS_PLATFORM || "web page"}`, ""].concat(dlogRead().map(e => `${fmtStamp(e.at)} [${e.level}] ${e.msg}`)).join("\n");
  SETTINGS_SECTIONS.push({ id: "debuglog", title: () => MGX("debugTitle", "Debug log"), html: () => {
    const n = dlogRead().length;
    return `<label class="switch"><input type="checkbox" data-act-change="dlog-toggle" ${dlogOn() ? "checked" : ""}><span>${esc(MGX("debugSwitch", "Record a debug log on this device"))}<div class="sub">${esc(MGX("debugSub", "Keeps the last 300 errors, warnings and sync or import events so you can attach them to a bug report. Task titles and notes are not recorded."))}</div></span></label>
      <div class="fl-inline"><button type="button" class="btn" data-act="dlog-view">${ic("list")}${esc(MGX("debugView", "View debug log"))} (${n})</button><button type="button" class="btn" data-act="dlog-copy" ${n ? "" : "disabled"}>${ic("copy")}${esc(MGX("debugCopy", "Copy log"))}</button><button type="button" class="btn" data-act="dlog-clear" ${n ? "" : "disabled"}>${ic("trash")}${esc(MGX("debugClear", "Clear log"))}</button></div>`;
  } });
  ACT["dlog-toggle"] = el => { lpSet("debugLog", el.checked ? true : null); if (el.checked) dlog("info", "Debug log turned on"); refreshSettingsPage(); };
  ACT["dlog-view"] = () => openModal(`<h2>${esc(MGX("debugTitle", "Debug log"))}</h2><p class="sub">${esc(dlogOn() ? MGX("debugOnNow", "Recording on this device.") : MGX("debugOffNow", "Recording is off. Turn it on in Settings → About to collect entries."))}</p><pre class="mg-log" tabindex="0">${esc(dlogText())}</pre><div class="row-btns"><button class="btn" data-act="dlog-copy">${ic("copy")}${esc(MGX("debugCopy", "Copy log"))}</button><button class="btn" data-act="dlog-clear">${ic("trash")}${esc(MGX("debugClear", "Clear log"))}</button><button class="btn primary" data-act="close-modal">${esc(MGX("close", "Close"))}</button></div>`);
  ACT["dlog-copy"] = () => { const t = dlogText(); if (typeof copyText === "function") copyText(t, MGX("debugCopied", "Debug log copied")); else Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(t)).then(() => toast(MGX("debugCopied", "Debug log copied"))); };
  ACT["dlog-clear"] = () => { try { localStorage.removeItem(DLOG_KEY); } catch (e) {} toast(MGX("debugCleared", "Debug log cleared")); if (!$1("#modalWrap").hidden && $1("#modalWrap .mg-log")) ACT["dlog-view"](); refreshSettingsPage(); };

  /* ---------- 2. Recovery snapshots (Mindwtr: roll back an import or restore later) ---------- */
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
    if (d.pages && typeof d.pages === "object") { if (window.W9P && W9P.replacePages) W9P.replacePages(d.pages); else S.settings.pages = Object.assign({}, S.settings.pages || {}, d.pages); } // document pages (js/notes/pages-store.js)
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    persistSettings(); headKey = null; S.sel.clear(); scheduleRender();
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
  SETTINGS_SECTIONS.push({ id: "recovery", title: () => MGX("recTitle", "Recovery snapshots"), html: () => {
    const list = recList().slice().reverse();
    const rows = list.map(s => `<div class="mg-rec"><div class="mg-rec-t"><b>${esc(s.label)}</b><span class="muted">${esc(new Date(s.at).toLocaleString())} · ${esc(plural(s.counts.tasks, "task"))}, ${esc(plural(s.counts.projects, "project"))}</span></div><span class="hstack"><button type="button" class="btn sm" data-act="rec-restore" data-v="${esc(s.id)}">${ic("history")}${esc(MGX("recRestore", "Restore"))}</button><button type="button" class="icon-btn sm" data-act="rec-del" data-v="${esc(s.id)}" aria-label="${esc(MGX("recDelete", "Delete snapshot"))}" title="${esc(MGX("recDelete", "Delete snapshot"))}">${ic("x")}</button></span></div>`).join("");
    return `<p class="muted" style="margin:0;font-size:12px">${esc(MGX("recSub", "Trellis saves a snapshot of your lists on this device before every import, restore, bulk delete and archive cleanup, and keeps the last 5. Restoring one first saves the current state, so you can go back again."))}</p>
      <div class="mg-recs">${rows || `<p class="muted" style="margin:0">${esc(MGX("recNone", "No snapshots yet."))}</p>`}</div>
      <div class="fl-inline"><button type="button" class="btn" data-act="rec-take">${ic("archive")}${esc(MGX("recTake", "Take a snapshot now"))}</button><button type="button" class="btn" data-act="att-orphans">${ic("clip")}${esc(MGX("orphTitle", "Clean up attachments"))}</button></div>
      ${MG.orphMsg ? `<p class="px-msg" role="status">${esc(MG.orphMsg)}</p>` : ""}`;
  } });
  const MG = { orphMsg: "", evs: [] };
  ACT["rec-take"] = () => { if (Sandbox.active) { toast(MGX("recSandbox", "Snapshots are off in the sandbox.")); return; } recoverySnapshot("Manual snapshot"); toast(MGX("recSaved", "Snapshot saved")); refreshSettingsPage(); };
  ACT["rec-del"] = el => { recSave(recList().filter(s => s.id !== el.dataset.v)); refreshSettingsPage(); };
  ACT["rec-restore"] = el => twoClick(el, MGX("recConfirm", "Confirm: replace current data"), () => { recRestore(el.dataset.v); refreshSettingsPage(); });
  /* Attachment orphan cleanup: files on the self-hosted server or in the claude.ai asset store that no task references. */
  ACT["att-orphans"] = async () => {
    MG.orphMsg = MGX("orphBusy", "Looking for unused attachments…"); refreshSettingsPage();
    const refs = new Set(); Object.values(S.tasks).concat(Object.values(S.projects)).forEach(o => (o.attachments || []).forEach(a => { refs.add(a.id); if (a.url) refs.add(a.url); }));
    try {
      const srv = typeof emailInServer === "function" ? emailInServer() : null;
      if (srv) {
        const token = srv.P.secrets && srv.P.secrets.get ? await srv.P.secrets.get("selfhosted-token") : null;
        const f = srv.P.nativeFetch || fetch; const h = { Authorization: "Bearer " + token };
        const dry = await (await f(srv.url + "/v1/attachments/orphans", { method: "POST", headers: h })).json();
        const n = (dry.orphans || []).length;
        if (n) await f(srv.url + "/v1/attachments/orphans", { method: "DELETE", headers: h });
        MG.orphMsg = n ? MGX("orphDone", "Removed {count} unused attachment files from your server.", { count: n }) : MGX("orphNone", "No unused attachments found.");
      } else if (CAP.assets && typeof CAP.assets.list === "function") {
        const list = await CAP.assets.list(); const items = Array.isArray(list) ? list : (list && (list.assets || list.items)) || [];
        const orphans = items.filter(a => a && a.id && !refs.has(a.id));
        for (const a of orphans) await CAP.assets.delete(a.id);
        MG.orphMsg = orphans.length ? MGX("orphDone2", "Removed {count} unused attachments.", { count: orphans.length }) : MGX("orphNone", "No unused attachments found.");
      } else MG.orphMsg = MGX("orphLocal", "Attachments on this device are stored inside their tasks, so nothing is left behind when a task is deleted.");
    } catch (e) { MG.orphMsg = MGX("orphFail", "Couldn't check attachments: {msg}", { msg: (e && e.message) || String(e) }); }
    dlog("info", "Attachment cleanup: " + MG.orphMsg); refreshSettingsPage();
  };
  // Snapshots before bulk deletes.
  ["bulk-trash", "trash-bulk-purge", "trash-empty"].forEach(name => { if (ACT[name]) Layers.add("act:" + name, (args, inner) => { const el = args[0]; if (name === "bulk-trash" ? S.sel.size > 1 : (el && el.dataset && el.dataset.confirm)) recoverySnapshot(name === "bulk-trash" ? "Before deleting " + S.sel.size + " tasks" : "Before permanent delete"); return inner(args); }); });

  /* ---------- 3. Archive retention confirmation ---------- */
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
      <p><b>${esc(el.length ? MGX("retEligible", "{count} eligible now:", { count: plural(el.length, "archived task") }) : MGX("retNoneNow", "No archived tasks are old enough yet; future ones will be deleted when they reach {days} days.", { days: v }))}</b></p>
      ${el.length ? `<ul class="mg-ret">${el.slice(0, 20).map(t => `<li>${esc(t.title || "Untitled")} <span class="muted">· ${esc(MGX("retArchived", "archived {when}", { when: fmtAgo(t.archivedAt) }))}</span></li>`).join("")}${el.length > 20 ? `<li class="muted">${esc(MGX("retMore", "and {count} more", { count: el.length - 20 }))}</li>` : ""}</ul>` : ""}
      <div class="row-btns"><button class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn danger" data-act="ret-confirm" data-v="${v}">${esc(el.length ? MGX("retGo", "Turn on and delete {count} permanently", { count: el.length }) : MGX("retGo0", "Turn on"))}</button></div>`);
    return true;
  };
  ACT["ret-confirm"] = el => {
    const v = Number(el.dataset.v); if (retentionEligible(v).length) recoverySnapshot("Before archive cleanup");
    S.settings.archiveRetentionDays = v; saveSettings(); closeModal(); sweep(); dlog("info", "Archive retention set to " + v + " days");
    toast(MGX("retOn", "Archived tasks are deleted after {days} days", { days: v })); refreshSettingsPage();
  };

  addStyle(`
  .mg-log{max-height:50vh;overflow:auto;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;padding:10px;font-family:var(--f-mono);font-size:12px;white-space:pre-wrap;word-break:break-word}
  .mg-recs{display:flex;flex-direction:column;gap:6px}
  .mg-rec{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface);flex-wrap:wrap}
  .mg-rec-t{display:flex;flex-direction:column;min-width:0} .mg-rec-t .muted{font-size:12px}
  .mg-ret{max-height:240px;overflow:auto;margin:0 0 6px;padding-left:20px}
  `);
})();
