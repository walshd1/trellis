/* Trellis ↔ Mindwtr gap closers (clean-room, from Mindwtr's user docs only; docs/benchmarks/FULL-MINDWTR.md).
 *   1. Debug log (Settings → About): opt-in, per device, viewable / copyable / clearable; no task content
 *   2. Recovery snapshots before imports, restores and bulk deletes (last 5 on this device) with a restore list
 *   3. Archive retention asks first and lists what would be deleted; attachment orphan cleanup
 *   4. Drag tasks onto sidebar lists (Inbox, Next, Waiting, Someday, Reference, History) to change status
 *   5. Right-click menu for projects in the sidebar; Convert project to section; section notes
 *   6. Calendar: view and date in the URL (#calendar-<mode>-<date>), create a task from an external event
 *   7. Timeline: drag / resize bars, status filter, Alt+Up/Down reorder that shares the project order
 *   8. Row play button starts a Pomodoro focus session in Pomodoro mode when settings.rowPlay is "pomodoro" (stopwatch otherwise), with a session count
 *   9. Search Filters panel extras (status, scope, location, include Done / Archived) and the Contexts browser with
 *      Ctrl-click multi-select, Any / All, status and project filters, and saved Context filters
 *  10. Smaller rows: complete-as-of from the row, checklist paste, inline project create, Markdown checkboxes,
 *      Done/Archived bulk moves, inline bulk destinations, star on Board cards, Someday projects in sections,
 *      remembered folds, local file attachments and pasted images, project links, palettes, date format, default
 *      schedule time, pane keyboard navigation, Getting Started project, reflection card, create-project options.
 * Everything plugs in through ACT / AFTER / BODY wrappers, SETTINGS_SECTIONS and a few `typeof x === "function"` call
 * sites in the shared files, so other modules keep working when this file is absent. */
"use strict";
(function () {
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const plural = (n, one, many) => (typeof I7p === "function" ? I7p(n, one, many) : `${n} ${n === 1 ? one : (many || one + "s")}`);
  const MGX = (k, fb, v) => (typeof LX === "function" ? LX("mg." + k, fb, v) : fb);
  const refreshSettingsPage = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  const curProject = () => { const m = /^project-(.+)$/.exec(S.route || ""); return m ? S.projects[m[1]] : null; };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { recovery: "data", debuglog: "about", datefmt: "general", schedtime: "calendar" });

  /* ======================================================================
     1. Debug log
     ====================================================================== */
  const DLOG_KEY = "trellis-debug-log-v1", DLOG_MAX = 300;
  const dlogOn = () => !!lpGet("debugLog", false);
  function dlogRead() { try { return JSON.parse(localStorage.getItem(DLOG_KEY) || "[]") || []; } catch (e) { return []; } }
  function dlog(level, msg) {
    if (!dlogOn()) return;
    const a = dlogRead(); a.push({ at: Date.now(), level, msg: String(msg == null ? "" : msg).slice(0, 500) });
    while (a.length > DLOG_MAX) a.shift();
    try { localStorage.setItem(DLOG_KEY, JSON.stringify(a)); } catch (e) {}
  }
  window.dlog = dlog;
  window.addEventListener("error", e => dlog("error", (e.message || "Script error") + (e.filename ? ` (${String(e.filename).split("/").pop()}:${e.lineno})` : "")));
  window.addEventListener("unhandledrejection", e => dlog("error", "Unhandled promise rejection: " + ((e.reason && (e.reason.message || e.reason.code)) || e.reason)));
  ["error", "warn"].forEach(k => {
    const orig = console[k];
    console[k] = function (...a) { try { dlog(k, a.map(x => x && x.message ? x.message : typeof x === "string" ? x : (() => { try { return JSON.stringify(x); } catch (e) { return String(x); } })()).join(" ")); } catch (e) {} return orig.apply(console, a); };
  });
  window.addEventListener("hashchange", () => dlog("info", "Opened view " + String(location.hash.slice(1)).replace(/^task-.*/, "task")));
  const fmtStamp = ms => new Date(ms).toISOString().replace("T", " ").slice(0, 19);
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

  /* ======================================================================
     2. Recovery snapshots (Mindwtr: roll back an import or restore later)
     ====================================================================== */
  const REC_KEY = "trellis-recovery-v1", REC_MAX = 5;
  let recMem = null;
  function recList() { if (recMem) return recMem.slice(); try { return JSON.parse(localStorage.getItem(REC_KEY) || "[]") || []; } catch (e) { return []; } }
  /* newest: the JSON length of the snapshot just taken. A library over REC_LS_MAX characters can't fit in localStorage
     (its quota is about 5 M characters for everything): it is kept for this session without trying, which on a
     5,000-task library spent ~300 ms writing the list again and again (Taskwarrior round-2 bug 11). */
  const REC_LS_MAX = 5e6;
  /* Red team R12-04: snapshots too big for localStorage go to IndexedDB (database "trellis-recovery"), so a large
     library's "Before import" snapshot survives the tab closing mid-import; read back into memory at start-up. */
  const REC_IDB = "trellis-recovery", REC_OS = "snaps";
  const recIdb = () => new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error("no IndexedDB")); const r = indexedDB.open(REC_IDB, 1); r.onupgradeneeded = () => { r.result.createObjectStore(REC_OS); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const recIdbDo = (mode, fn) => recIdb().then(db => new Promise((res, rej) => { const tx = db.transaction(REC_OS, mode); const q = fn(tx.objectStore(REC_OS)); tx.oncomplete = () => { db.close(); res(q && q.result); }; tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); }; }));
  let recIdbChain = Promise.resolve();
  const REC_FLAG = "trellis-recovery-idb"; // set while IndexedDB holds the list: only then is it opened at start-up
  const recFlag = on => { try { if (on) localStorage.setItem(REC_FLAG, "1"); else localStorage.removeItem(REC_FLAG); } catch (e) { /* */ } };
  const recIdbPut = list => (recIdbChain = recIdbChain.then(() => { recFlag(!!(list && list.length)); return recIdbDo("readwrite", os => (list && list.length ? os.put(list, "list") : os.delete("list"))); }).catch(e => { dlog("warn", "Recovery snapshots not saved to IndexedDB: " + ((e && e.message) || e)); }));
  const recLsMax = () => (window.recoverySnapshots && window.recoverySnapshots.lsMax) || REC_LS_MAX; // (tests: a small library stands in for a large one)
  function recSave(list, newest) {
    list = list.slice(-REC_MAX);
    if (newest > recLsMax()) { recMem = list; try { localStorage.removeItem(REC_KEY); } catch (e) { /* */ } recIdbPut(list); return false; }
    while (list.length) { try { localStorage.setItem(REC_KEY, JSON.stringify(list)); if (recMem) recIdbPut(null); recMem = null; return true; } catch (e) { if (list.length <= 1) break; list.shift(); } }
    recMem = list; try { localStorage.removeItem(REC_KEY); } catch (e) { /* */ } recIdbPut(list); return false; // too big for local storage: IndexedDB
  }
  const recReady = (() => { try { return localStorage.getItem(REC_FLAG) === "1"; } catch (e) { return false; } })() ? recIdbDo("readonly", os => os.get("list")).then(v => { if (Array.isArray(v) && v.length && !recMem) { let ls = []; try { ls = JSON.parse(localStorage.getItem(REC_KEY) || "[]") || []; } catch (e) { ls = []; } const ids = new Set(v.map(x => x.id)); recMem = v.concat(ls.filter(x => !ids.has(x.id))).sort((a, b) => a.at - b.at).slice(-REC_MAX); } }).catch(() => {}) : Promise.resolve();
  function recoverySnapshot(label) {
    if (!S.ready) return null;
    const list = recList(); const last = list[list.length - 1];
    if (last && last.label === label && Date.now() - last.at < 3000) return last; // one snapshot per action
    const snap = { id: newId(), at: Date.now(), label: String(label || "Snapshot"), counts: (d => ({ tasks: d.tasks.filter(t => !t.deletedAt).length, projects: d.projects.filter(p => !p.deletedAt).length }))(allWorkspacesData()), data: null }; const json = JSON.stringify(Store.snapshot()); snap.data = JSON.parse(json); // every workspace (js/store.js canonical maps) and document pages (wave 9)
    list.push(snap); recSave(list, json.length); dlog("info", "Recovery snapshot: " + snap.label);
    return snap;
  }
  window.recoverySnapshot = recoverySnapshot;
  window.recoverySnapshots = () => recList().map(s => ({ id: s.id, at: s.at, label: s.label, counts: s.counts }));
  window.recoverySnapshots.ready = recReady; // (tests: the IndexedDB copy has been read)
  window.recoverySnapshots.saved = () => recIdbChain; // (tests: the IndexedDB copy has been written)
  function replaceAll(d) { return Store.withOrigin("restore", () => replaceAllNow(d)); } // js/store.js origin
  function replaceAllNow(d) {
    const tasks = keepOtherWorkspaces("tasks", d.tasks || {}), projects = keepOtherWorkspaces("projects", d.projects || {});
    ownRecords(S.tasks).forEach(t => { if (!tasks[t.id]) persistTask(t, true); }); // every workspace
    ownRecords(S.projects).forEach(p => { if (!projects[p.id]) persistProject(p, true); });
    Store.replaceAll({ tasks, projects, settings: keepOtherWorkspaces("settings", Object.assign(defaultSettings(), d.settings || {})) });
    if (d.pages && typeof d.pages === "object") { if (window.W9P && W9P.replacePages) W9P.replacePages(d.pages); else S.settings.pages = Object.assign({}, S.settings.pages || {}, d.pages); } // document pages (js/wave9-pages.js)
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    persistSettings(); headKey = null; S.sel.clear(); scheduleRender();
  }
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
  ACT["rec-take"] = () => { recoverySnapshot("Manual snapshot"); toast(MGX("recSaved", "Snapshot saved")); refreshSettingsPage(); };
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
  ["bulk-trash", "trash-bulk-purge", "trash-empty"].forEach(name => { const o = ACT[name]; if (!o) return; ACT[name] = function (el) { if (name === "bulk-trash" ? S.sel.size > 1 : (el && el.dataset && el.dataset.confirm)) recoverySnapshot(name === "bulk-trash" ? "Before deleting " + S.sel.size + " tasks" : "Before permanent delete"); return o.apply(this, arguments); }; });

  /* ======================================================================
     3. Archive retention confirmation
     ====================================================================== */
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

  /* ======================================================================
     4. Drag tasks onto sidebar status lists (ui-interact.js sideTarget calls dropOnStatus)
     ====================================================================== */
  window.STATUS_DROP = { inbox: "inbox", next: "next", waiting: "waiting", someday: "someday", reference: "reference", history: "done" };
  window.dropOnStatus = (ts, route) => {
    const st = STATUS_DROP[route]; if (!st) return false;
    const moving = ts.filter(t => st === "done" ? !isDoneStatus(t) : t.status !== st || isDoneStatus(t)); if (!moving.length) return false;
    const before = moving.map(t => clone(t)); const ids0 = new Set(Object.keys(S.tasks));
    moving.forEach(t => { if (st === "done") completeTask(t.id); else if (isDoneStatus(t)) { reopenTask(t.id); updateTask(t.id, { status: st }); } else updateTask(t.id, { status: st }); });
    const made = Object.keys(S.tasks).filter(id => !ids0.has(id)); // recurring successors
    toast(MGX("droppedStatus", "Moved {count} to {where}", { count: moving.length, where: st === "done" ? "Done" : STATUS[st] }), () => { made.forEach(id => purgeTask(id)); before.forEach(b => { Store.place("tasks", b); saveTask(b); }); });
    if (S.openId && typeof renderDrawer === "function") renderDrawer();
    scheduleRender(); return true;
  };

  /* ======================================================================
     5. Project right-click menu (sidebar), Convert to section, section notes
     ====================================================================== */
  function closeProjMenu() { const m = $1("#pjMenu"); if (m) m.remove(); }
  function openProjMenu(pid, x, y) {
    const p = S.projects[pid]; if (!p) return; closeProjMenu();
    if (typeof Interact !== "undefined" && Interact.closeMenu) Interact.closeMenu();
    const it = (v, label, icon, cls = "") => `<button type="button" role="menuitem" class="pm-i ${cls}" data-pm="${v}">${ic(icon)}<span>${esc(label)}</span></button>`;
    const st = p.status || "active";
    let h = `<div class="cm-h">${esc(p.name)}</div>` + it("open", MGX("pmOpen", "Open"), "folder") + it("edit", MGX("pmEdit", "Edit project…"), "edit") + it("add", MGX("pmAdd", "Add a task"), "plus");
    h += "<hr>" + it("focus", p.focused ? MGX("pmUnstar", "Unstar priority project") : MGX("pmStar", "Star as priority project"), "focus") + it("fav", p.favorite ? MGX("pmUnfav", "Remove from favourites") : MGX("pmFav", "Add to favourites"), "star");
    h += "<hr>" + [["active", "Active"], ["waiting", "On hold"], ["someday", "Someday"]].map(([v, l]) => it("st-" + v, MGX("pmSt." + v, l), st === v ? "check" : "next")).join("");
    h += "<hr>" + it("complete", MGX("pmComplete", "Complete project"), "done") + it("archive", MGX("pmArchive", "Archive"), "archive") + it("dup", MGX("pmDup", "Duplicate"), "copy") + it("tosec", MGX("pmToSec", "Convert to section…"), "list");
    h += "<hr>" + it("trash", MGX("pmTrash", "Move to Trash"), "trash", "danger");
    const m = document.createElement("div"); m.id = "pjMenu"; m.className = "ctx-menu pj-menu"; m.setAttribute("role", "menu"); m.dataset.id = pid; m.innerHTML = h;
    document.body.appendChild(m);
    m.style.left = Math.max(8, Math.min(x, window.innerWidth - m.offsetWidth - 8)) + "px";
    m.style.top = Math.max(8, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + "px";
    const first = m.querySelector("[data-pm]"); if (first) first.focus();
  }
  window.openProjMenu = openProjMenu;
  function runProjMenu(pid, v, btn) {
    const p = S.projects[pid]; if (!p) return closeProjMenu();
    if (v === "trash" && !btn.dataset.confirm) { btn.dataset.confirm = 1; btn.querySelector("span").textContent = MGX("pmTrashConfirm", "Confirm: move project and its tasks to Trash"); return; }
    closeProjMenu();
    if (v === "open") go("project-" + pid);
    else if (v === "edit") ACT["edit-project"]({ dataset: { id: pid } }, {}, {});
    else if (v === "add") { go("project-" + pid); setTimeout(() => { const q = $1("#qa"); if (q) q.focus(); }, 30); }
    else if (v === "focus") { p.focused = !p.focused; saveProject(p); }
    else if (v === "fav") { p.favorite = !p.favorite; saveProject(p); }
    else if (v.startsWith("st-")) { const prev = p.status; p.status = v.slice(3); saveProject(p); toast(MGX("pmStatus", "{name} is now {status}", { name: p.name, status: { active: "active", waiting: "on hold", someday: "someday" }[p.status] }), () => { const q = S.projects[pid]; if (q) { q.status = prev; saveProject(q); } }); }
    else if (v === "complete") { completeProject(pid); toast(MGX("pmCompleted", "Completed {name}", { name: p.name }), () => reactivateProject(pid)); }
    else if (v === "archive") { archiveProject(pid, true); toast(MGX("pmArchived", "Archived {name}", { name: p.name }), () => archiveProject(pid, false)); }
    else if (v === "dup") { const np = duplicateProject(pid); if (np) go("project-" + np.id); }
    else if (v === "tosec") convertToSectionAsk(pid);
    else if (v === "trash") { recoverySnapshot("Before deleting project “" + p.name + "”"); trashProject(pid, true); toast(MGX("pmTrashed", "Moved {name} to Trash", { name: p.name }), () => restoreProject(pid)); if (S.route === "project-" + pid) go("projects"); }
    scheduleRender();
  }
  document.addEventListener("contextmenu", e => {
    const el = e.target.closest && e.target.closest("#side [data-proj-drag]"); if (!el) return;
    e.preventDefault(); e.stopPropagation(); openProjMenu(el.dataset.projDrag, e.clientX, e.clientY);
  }, true);
  document.addEventListener("click", e => {
    const m = $1("#pjMenu"); if (!m) return;
    const b = e.target.closest("#pjMenu [data-pm]");
    if (b) { e.stopPropagation(); e.preventDefault(); runProjMenu(m.dataset.id, b.dataset.pm, b); return; }
    if (!e.target.closest("#pjMenu")) closeProjMenu();
  }, true);
  document.addEventListener("keydown", e => {
    const m = $1("#pjMenu"); if (!m) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); const id = m.dataset.id; closeProjMenu(); const t = $1(`#side [data-proj-drag="${id}"] .nav, #side [data-proj-drag="${id}"]`); if (t && t.focus) t.focus(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); const items = $all("[data-pm]", m); const i = items.indexOf(document.activeElement); const n = items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]; if (n) n.focus(); }
  }, true);
  // Keyboard: Shift+F10 / context-menu key on a focused sidebar project.
  document.addEventListener("keydown", e => {
    if (!((e.shiftKey && e.key === "F10") || e.key === "ContextMenu")) return;
    const el = document.activeElement && document.activeElement.closest && document.activeElement.closest("#side [data-proj-drag]"); if (!el) return;
    e.preventDefault(); e.stopImmediatePropagation(); const r = el.getBoundingClientRect(); openProjMenu(el.dataset.projDrag, r.left + 20, r.bottom);
  }, true);

  /* Convert a simple project into a section of another project (Mindwtr): its tasks move there, the project goes to Trash. */
  function convertToSectionAsk(pid) {
    const p = S.projects[pid]; if (!p) return;
    const kids = typeof projectDescendants === "function" ? projectDescendants(pid) : [];
    const simple = !kids.length && !(p.sections || []).length;
    const dests = activeProjects().filter(x => x.id !== pid && !kids.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
    openModal(`<h2>${esc(MGX("tsTitle", "Convert “{name}” to a section", { name: p.name }))}</h2>
      ${simple ? `<p class="sub">${esc(MGX("tsSub", "Its tasks move into a new section named “{name}” in the project you choose, and this project moves to Trash. You can undo right after.", { name: p.name }))}</p>
      <form data-form="mg-tosec" data-v="${esc(pid)}" class="stack"><label class="lbl">${esc(MGX("tsDest", "Destination project"))}<select class="ctl" name="dest" required data-act-change="mg-tosec-review">${dests.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(MGX("tsName", "Section name"))}<input class="ctl" name="section" required maxlength="200" value="${esc(p.name)}" data-act-change="mg-tosec-review"></label>
      <p class="callout mg-tosec-review" aria-live="polite">${esc(convertReviewText(pid, dests[0] && dests[0].id, p.name))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn primary" ${dests.length ? "" : "disabled"}>${esc(MGX("tsGo", "Convert to section"))}</button></div></form>`
      : `<p class="sub">${esc(MGX("tsNotSimple", "Only a simple project can become a section: move its sub-projects and sections out first."))}</p><div class="row-btns"><button class="btn primary" data-act="close-modal">${esc(MGX("close", "Close"))}</button></div>`}`);
  }
  window.convertToSectionAsk = convertToSectionAsk;
  /** Review line shown before confirming: how many tasks move, into which section of which project. */
  function convertReviewText(pid, destId, name) {
    const ts = Object.values(S.tasks).filter(t => t.projectId === pid && !t.deletedAt); const done = ts.filter(isDoneStatus).length; const d = S.projects[destId];
    return MGX("tsReview", "{count} tasks ({done} completed) will move into the section “{section}” of {dest}.", { count: ts.length, done, section: String(name || "").trim() || "…", dest: d ? d.name : "…" });
  }
  ACT["mg-tosec-review"] = el => { const f = el.form; const r = f && f.querySelector(".mg-tosec-review"); if (r) r.textContent = convertReviewText(f.dataset.v, f.dest.value, f.section.value); };
  document.addEventListener("input", e => { if (e.target && e.target.name === "section" && e.target.closest('[data-form="mg-tosec"]')) ACT["mg-tosec-review"](e.target); });
  ACT["form:mg-tosec"] = f => {
    const pid = f.dataset.v, dest = S.projects[f.dest.value], p = S.projects[pid]; if (!p || !dest) return;
    const beforeDest = clone(dest), beforeP = clone(p); const moved = Object.values(S.tasks).filter(t => t.projectId === pid && !t.deletedAt);
    const beforeTasks = moved.map(t => clone(t));
    const secName = (f.section && f.section.value.trim()) || p.name;
    const sec = { id: newId(), title: secName }; if (p.notes) sec.notes = p.notes;
    dest.sections = (dest.sections || []).concat([sec]); saveProject(dest);
    moved.forEach(t => { const x = S.tasks[t.id]; x.projectId = dest.id; x.sectionId = sec.id; x.buckets = {}; if (typeof placeInBuckets === "function") placeInBuckets(x, "new"); saveTask(x); });
    p.deletedAt = Date.now(); p.trashedWith = pid; saveProject(p);
    closeModal(); go("project-" + dest.id);
    toast(MGX("tsDone", "“{name}” is now a section of {dest}", { name: secName, dest: dest.name }), () => { Store.place("projects", beforeDest); saveProject(beforeDest); Store.place("projects", beforeP); saveProject(beforeP); beforeTasks.forEach(b => { Store.place("tasks", b); saveTask(b); }); go("project-" + pid); });
  };
  ACT["pj-to-section"] = () => { const p = curProject(); if (p) convertToSectionAsk(p.id); };
  /* Section notes (Mindwtr: section headers carry notes). */
  window.secNoteBtnHTML = (p, sec) => `<button class="icon-btn sm pj-secnote" data-act="sec-note" data-p="${esc(p.id)}" data-v="${esc(sec.id)}" aria-label="${esc(MGX("secNotes", "Section notes"))}" title="${esc(MGX("secNotes", "Section notes"))}">${ic("note")}</button>`;
  window.secNotesHTML = sec => `<div class="pj-secnotes">${esc(sec.notes).replace(/\r?\n/g, "<br>")}</div>`;
  ACT["sec-note"] = el => {
    const p = S.projects[el.dataset.p]; const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return;
    openModal(`<form data-form="mg-secnote" data-p="${esc(p.id)}" data-v="${esc(sec.id)}" class="stack"><h2>${esc(MGX("secNotesFor", "Notes for {name}", { name: sec.title || sec.name || "section" }))}</h2><textarea class="ctl" name="notes" rows="6" aria-label="${esc(MGX("secNotes", "Section notes"))}">${esc(sec.notes || "")}</textarea><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn primary">${esc(MGX("save", "Save"))}</button></div></form>`);
  };
  ACT["form:mg-secnote"] = f => { const p = S.projects[f.dataset.p]; const sec = p && (p.sections || []).find(s => s.id === f.dataset.v); if (!sec) return; sec.notes = f.notes.value.trim(); if (!sec.notes) delete sec.notes; saveProject(p); closeModal(); };

  /* ======================================================================
     6. Calendar: #calendar-<mode>-<YYYY-MM-DD> in the URL; external event → task
     ====================================================================== */
  const CALH = { applied: null };
  ROUTES.push(route => {
    const m = /^calendar-(month|week|day|schedule)(?:-(\d{4}-\d{2}-\d{2}))?$/.exec(route || ""); if (!m) return null;
    if (CALH.applied !== route) { CALH.applied = route; S.ui.calMode = m[1]; if (m[2]) S.ui.calDay = m[2]; }
    return routeMeta("calendar");
  });
  function calSyncHash() {
    if (typeof calMode !== "function" || !/^calendar(-|$)/.test(S.route || "")) return;
    const r = `calendar-${calMode()}-${calDay()}`; if (S.route === r) return;
    S.route = r; CALH.applied = r;
    try { history.replaceState(null, "", "#" + r); } catch (e) { location.hash = r; }
  }
  window.calSyncHash = calSyncHash;
  ["tc-nav", "tc-mode", "tc-day"].forEach(n => { const o = ACT[n]; if (o) ACT[n] = function () { const r = o.apply(this, arguments); calSyncHash(); return r; }; });
  window.calDayStart = lo => { const v = S.settings.defaultScheduleTime; if (!/^\d{2}:\d{2}$/.test(v || "")) return lo; const [h, mi] = v.split(":").map(Number); return h * 60 + mi; };
  function eventsFor(d) { return typeof listCalEvents === "function" ? (typeof calEventsOn === "function" ? calEventsOn(d, listCalEvents(d, d)) : listCalEvents(d, d)) : []; }
  function eventToTask(e) {
    const allDay = e.allDay || String(e.start).length === 10;
    const f = { title: String(e.title || "Event").slice(0, 300), status: "next", notes: [e.description || e.notes || "", e.url ? e.url : ""].filter(Boolean).join("\n\n"), location: e.location || "" };
    if (allDay) f.due = String(e.start).slice(0, 10);
    else { f.start = String(e.start).slice(0, 16); if (e.end && String(e.end).length > 10) { const mins = Math.round((Engine.toDate(String(e.end).slice(0, 16)) - Engine.toDate(f.start)) / 60000); if (mins > 0 && mins < 24 * 60) f.estimate = mins; } }
    const t = createTask(f, { implicitStatus: false });
    toast(MGX("evMade", "Created a task from “{title}”", { title: f.title.slice(0, 40) }), () => purgeTask(t.id));
    return t;
  }
  window.eventToTask = eventToTask;
  ACT["ev-task"] = (el, e) => { if (e) e.stopPropagation(); const ev = MG.evs[+el.dataset.v]; if (!ev) return; const t = eventToTask(ev); if (t && typeof openDrawer === "function") openDrawer(t.id); };
  AFTER.push(m => {
    if (!m || m.kind !== "calendar") return;
    const root = $1("#viewBody .tcal"), bar = root && root.querySelector(".tc-bar"); if (!bar) return;
    const d = calDay(); MG.evs = eventsFor(d); if (!MG.evs.length) return;
    bar.insertAdjacentHTML("afterend", `<div class="mg-evs" role="group" aria-label="${esc(MGX("evGroup", "Calendar events on {day}", { day: fmtDate(d) }))}"><span class="lbl">${ic("cal")}${esc(MGX("evOn", "Events on {day}", { day: fmtDate(d) }))}</span>${MG.evs.map((e, i) => `<span class="mg-ev"><span class="mg-ev-t">${esc(e.allDay || String(e.start).length === 10 ? MGX("allDay", "All day") : fmtTime(String(e.start).slice(11, 16)))} · ${esc(e.title)}</span><button type="button" class="btn sm" data-act="ev-task" data-v="${i}" title="${esc(MGX("evMakeT", "Copy the title, time, location and notes into a new task"))}">${ic("plus")}${esc(MGX("evMake", "Make task"))}</button></span>`).join("")}</div>`);
  });

  /* ======================================================================
     7. Timeline: drag / resize bars, status filter, reorder (Alt+Up/Down)
     ====================================================================== */
  const tlSel = () => { const v = S.ui.tlStatus; return Array.isArray(v) ? v : v ? [v] : []; }; // multi-select (Mindwtr: several statuses at once)
  window.tlStatusOk = t => { const v = tlSel(); return !v.length || v.includes(t.status); };
  window.tlExtraCtlHTML = () => `<label class="lbl tl-status">${esc(MGX("tlStatus", "Status"))}<select class="ctl sm tl-multi" multiple size="5" data-act-change="tl-status" aria-label="${esc(MGX("tlStatusAria", "Show tasks with status (Ctrl/Cmd-click to pick several)"))}" title="${esc(MGX("tlStatusTip", "Ctrl/Cmd-click to pick several statuses"))}">${[["", MGX("tlAll", "All open")], ["next", STATUS.next], ["waiting", STATUS.waiting], ["someday", STATUS.someday], ["inbox", STATUS.inbox]].map(([v, l]) => `<option value="${v}" ${(v ? tlSel().includes(v) : !tlSel().length) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><span class="muted tl-hint">${esc(MGX("tlHint", "Drag a bar to move it, drag its right edge to change the end. Alt+Up/Down reorders."))}</span>`;
  ACT["tl-status"] = el => { const v = [...el.selectedOptions].map(o => o.value); S.ui.tlStatus = v.includes("") && v.length === 1 || !v.length ? null : v.filter(Boolean); renderBody(); };
  function tlApply(id, mode, days) {
    const t = S.tasks[id]; if (!t || !days) return false; const patch = {};
    if (mode === "move") ["start", "end", "due", "planned"].forEach(k => { if (t[k]) patch[k] = addDays(t[k], days); });
    else {
      const k = t.end ? "end" : t.due ? "due" : null;
      if (k) { let v = addDays(t[k], days); const s0 = t.start || t.planned; if (s0 && dateOf(v) < dateOf(s0)) v = dateOf(s0) + (hasTime(v) ? v.slice(10) : ""); patch[k] = v; }
      else if (t.start || t.planned) patch.end = addDays(dateOf(t.start || t.planned), Math.max(0, days));
    }
    if (!Object.keys(patch).length) return false;
    const before = {}; Object.keys(patch).forEach(k => { before[k] = t[k]; });
    updateTask(id, patch);
    toast(mode === "move" ? MGX("tlMoved", "Moved “{title}” by {n} days", { title: (t.title || "").slice(0, 30), n: days }) : MGX("tlResized", "Changed the end of “{title}”", { title: (t.title || "").slice(0, 30) }), () => updateTask(id, before));
    return true;
  }
  window.tlApply = tlApply;
  function tlReorder(kind, id, dir) {
    const w = $1("#viewBody [data-tl]"); if (!w) return;
    if (kind === "task") {
      const t = S.tasks[id]; if (!t || !t.projectId) { toast(MGX("tlNoOrder", "Tasks without a project have no shared order to change.")); return; }
      const ids = $all("[data-tlrow]", w).map(r => r.dataset.tlrow).filter(x => S.tasks[x] && S.tasks[x].projectId === t.projectId);
      const i = ids.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= ids.length) return;
      ids.splice(i, 1); ids.splice(j, 0, id);
      ids.forEach((x, k) => { const o = S.tasks[x]; if (o.order !== k) { o.order = k; saveTask(o); } });
    } else {
      const ids = $all("[data-tlprow]", w).map(r => r.dataset.tlprow).filter(x => S.projects[x]);
      const i = ids.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= ids.length) return;
      ids.splice(i, 1); ids.splice(j, 0, id);
      ids.forEach((x, k) => { const o = S.projects[x]; if (o.order !== k) { o.order = k; saveProject(o); } });
    }
    renderBody();
    const f = $1(kind === "task" ? `#viewBody [data-tlkey="${id}"]` : `#viewBody [data-tlpkey="${id}"]`); if (f) f.focus();
  }
  window.tlReorder = tlReorder;
  AFTER.push(m => {
    if (!m || m.kind !== "timeline") return;
    const w = $1("#viewBody [data-tl]"); if (!w || w.dataset.mgBound) return; w.dataset.mgBound = 1;
    const DW = { day: 30, week: 9, month: 3 }[w.dataset.zoom] || 30;
    $all("[data-tlbar]", w).forEach(bar => {
      bar.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        const resize = !!e.target.closest("[data-tlrs]"); const id = bar.dataset.tlbar;
        const x0 = e.clientX, left0 = parseFloat(bar.style.left), w0 = parseFloat(bar.style.width); let days = 0, moved = false;
        S.dragging = true; bar.classList.add("dragging"); try { bar.setPointerCapture(e.pointerId); } catch (err) {}
        const mv = ev => { const dx = ev.clientX - x0; if (Math.abs(dx) > 3) moved = true; days = Math.round(dx / DW); if (resize) { days = Math.max(days, -Math.round(w0 / DW) + 1); bar.style.width = w0 + days * DW + "px"; } else bar.style.left = left0 + days * DW + "px"; };
        // Escape cancels the drag or resize in progress: the bar goes back and nothing is saved (Mindwtr).
        const esc0 = ev => { if (ev.key !== "Escape") return; ev.preventDefault(); ev.stopImmediatePropagation(); bar.style.left = left0 + "px"; bar.style.width = w0 + "px"; days = 0; moved = false; cancelled = true; up(); };
        let cancelled = false;
        window.addEventListener("keydown", esc0, true);
        const up = () => {
          bar.removeEventListener("pointermove", mv); bar.removeEventListener("pointerup", up); bar.removeEventListener("pointercancel", up); window.removeEventListener("keydown", esc0, true);
          try { bar.releasePointerCapture(e.pointerId); } catch (err) {}
          S.dragging = false; bar.classList.remove("dragging");
          if (cancelled) return;
          if (!moved) { if (typeof openDrawer === "function") openDrawer(id); return; }
          if (!tlApply(id, resize ? "resize" : "move", days)) renderBody();
        };
        bar.addEventListener("pointermove", mv); bar.addEventListener("pointerup", up); bar.addEventListener("pointercancel", up);
        e.preventDefault();
      });
    });
    w.addEventListener("keydown", e => {
      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      const tk = e.target.closest("[data-tlkey]"), pk = e.target.closest("[data-tlpkey]"); if (!tk && !pk) return;
      e.preventDefault(); e.stopPropagation(); tlReorder(tk ? "task" : "project", tk ? tk.dataset.tlkey : pk.dataset.tlpkey, e.key === "ArrowUp" ? -1 : 1);
    });
  });

  /* ======================================================================
     8. Row play button → Pomodoro focus session (Mindwtr) when the timer is in Pomodoro mode
     ====================================================================== */
  // Only when Settings → Time tracking → "Row play button starts" is "Pomodoro focus session" (S.settings.rowPlay, js/fixes-data.js);
  // the default is plain time tracking (Super Productivity), which keeps idle detection working.
  const rowPlayPomodoro = () => S.settings.rowPlay === "pomodoro" && typeof POMO !== "undefined" && typeof pomoStartFor === "function" && pomoCfg().enabled !== false && POMO.kind === "pomodoro";
  window.rowPlayPomodoro = rowPlayPomodoro;
  function sessionCounts() { const c = {}; Object.values(S.settings.metrics || {}).forEach(d => ((d && d.focusSessions) || []).forEach(s => { if (s && s.taskId) c[s.taskId] = (c[s.taskId] || 0) + 1; })); return c; }
  window.focusSessionCount = id => sessionCounts()[id] || 0;
  if (ACT["sp-play"]) {
    const orig = ACT["sp-play"];
    ACT["sp-play"] = function (el, e, c) {
      if (!el.closest || !el.closest(".row") || !rowPlayPomodoro() || !c || !c.task) return orig.apply(this, arguments);
      if (e) e.stopPropagation();
      if (S.ui.focusTask === c.id && (POMO.running || POMO.remaining != null || POMO.base)) ACT["pomo-toggle"](); // pause / resume this task's session
      else {
        if (POMO.running && POMO.mode === "work") pomoFinish(true);
        Object.assign(POMO, { running: false, remaining: null, mode: "work", over: false, base: 0, brkLen: null });
        pomoStartFor(c.id, "pomodoro");
        toast(MGX("pomoStarted", "Focus session started: {title}", { title: (c.task.title || "").slice(0, 40) }));
        dlog("info", "Pomodoro session started from a task row");
      }
      scheduleRender();
    };
  }
  AFTER.push(() => {
    const plays = $all("#viewBody .row .sp-play"); if (!plays.length) return;
    const counts = sessionCounts(); const pomo = rowPlayPomodoro();
    plays.forEach(b => {
      const n = counts[b.dataset.id] || 0; const running = pomo && S.ui.focusTask === b.dataset.id && POMO.running;
      if (pomo) { b.title = (running ? MGX("pomoPause", "Pause focus session") : MGX("pomoStart", "Start a focus session")) + (n ? " · " + plural(n, "session") : ""); b.setAttribute("aria-label", b.title); if (running) b.classList.add("on"); }
      else if (n) b.title = b.title + " · " + plural(n, "focus session");
      if (n && !b.querySelector(".sp-sess")) b.insertAdjacentHTML("beforeend", `<span class="sp-sess" aria-hidden="true">×${n}</span>`);
    });
  });

  /* ======================================================================
     9a. Search Filters panel (status, scope, area, due, location, context, tag; include Done / Archived)
     ====================================================================== */
  const SF_STATUS = ["inbox", "next", "waiting", "someday", "reference", "done", "archived"];
  window.searchExtraCount = f => ((f.status || []).length ? 1 : 0) + (f.loc ? 1 : 0) + (f.incDone ? 1 : 0) + (f.incArch ? 1 : 0) + (f.scope && f.scope !== "all" ? 1 : 0);
  window.searchHeadActions = () => filtersPopHTML("search", { top: searchExtraHTML() });
  function searchExtraHTML() {
    const f = filterState("search");
    return `<div class="fp-sec"><div class="fp-h">${esc(MGX("sfStatus", "Status"))}</div><div class="fp-chips">${SF_STATUS.map(s => `<button type="button" class="chip btnchip ${(f.status || []).includes(s) ? "on" : ""}" data-act="sf-status" data-v="${s}" aria-pressed="${(f.status || []).includes(s)}">${esc(STATUS[s] || s)}</button>`).join("")}</div></div>
      <div class="fp-sec"><div class="fp-h">${esc(MGX("sfScope", "Scope"))}</div><span class="seg sm">${[["all", MGX("sfAll", "Tasks and projects")], ["tasks", MGX("sfTasks", "Tasks")], ["projects", MGX("sfProjects", "Projects")]].map(([v, l]) => `<button type="button" class="${(f.scope || "all") === v ? "on" : ""}" data-act="sf-scope" data-v="${v}" aria-pressed="${(f.scope || "all") === v}">${esc(l)}</button>`).join("")}</span></div>
      <div class="fp-sec fp-grid"><label class="lbl">${esc(MGX("sfLoc", "Location"))}<input class="ctl sm" data-act-change="sf-loc" value="${esc(f.loc || "")}" placeholder="${esc(MGX("sfLocPh", "Any location"))}"></label></div>
      <div class="fp-sec"><label class="switch"><input type="checkbox" data-act-change="sf-inc" data-v="incDone" ${f.incDone ? "checked" : ""}><span>${esc(MGX("sfIncDone", "Include Done tasks"))}</span></label><label class="switch"><input type="checkbox" data-act-change="sf-inc" data-v="incArch" ${f.incArch ? "checked" : ""}><span>${esc(MGX("sfIncArch", "Include Archived tasks"))}</span></label></div>`;
  }
  window.searchFilterList = (list, q) => {
    const f = filterState("search");
    // Search leaves completed items out unless the query asks for them; Include Done / Archived adds the matching ones (Mindwtr).
    if ((f.incDone || f.incArch) && q) {
      let test = null; try { test = (typeof compileSearchQuery === "function" ? compileSearchQuery(q) : compileFilter(q)).test; } catch (e) {}
      const have = new Set(list.map(t => t.id)); const w = q.toLowerCase();
      all().filter(t => !have.has(t.id) && ((f.incDone && t.status === "done") || (f.incArch && t.status === "archived"))).forEach(t => {
        const live = Object.assign({}, t, { status: "next", completedAt: null, archivedAt: null });
        let hit = false; try { hit = test ? !!test(live) : false; } catch (e) {}
        if (!hit && !test) hit = (t.title + " " + (t.notes || "")).toLowerCase().includes(w);
        if (hit) { list.push(t); have.add(t.id); }
      });
    }
    let out = applyNextFilters(list, Object.assign({}, f, { q: "" }));
    if ((f.status || []).length) out = out.filter(t => f.status.includes(t.status));
    if (f.loc) { const l = f.loc.toLowerCase(); out = out.filter(t => (t.location || "").toLowerCase().includes(l)); }
    if (f.scope === "projects") out = [];
    return out;
  };
  const sfChanged = () => { headKey = null; renderBody(); };
  ACT["sf-status"] = (el, e, c) => { const f = filterState("search"); f.status = (f.status || []).includes(c.v) ? f.status.filter(x => x !== c.v) : (f.status || []).concat([c.v]); sfChanged(); };
  ACT["sf-scope"] = (el, e, c) => { filterState("search").scope = c.v; sfChanged(); };
  ACT["sf-loc"] = el => { filterState("search").loc = el.value.trim(); sfChanged(); };
  ACT["sf-inc"] = el => { filterState("search")[el.dataset.v] = el.checked; sfChanged(); };
  if (ACT["f-clear"]) { const o = ACT["f-clear"]; ACT["f-clear"] = function (el) { const w = el && el.closest && el.closest("[data-fscope]"); if (w && w.dataset.fscope === "search") Object.assign(filterState("search"), { status: [], scope: "all", loc: "", incDone: false, incArch: false }); return o.apply(this, arguments); }; }
  if (BODY.search) {
    const origSearch = BODY.search;
    BODY.search = m => {
      const f = filterState("search"); let ph = "";
      if ((f.scope || "all") !== "tasks" && S.search) {
        const w = S.search.toLowerCase().split(/\s+/).filter(x => x && !/[:@#%+!]/.test(x));
        const ps = w.length ? Object.values(S.projects).filter(p => !p.deletedAt && (f.incArch || p.status !== "archived") && w.every(x => (p.name + " " + (p.notes || "")).toLowerCase().includes(x)) && (!f.area || (f.area === "__none" ? !p.areaId : p.areaId === f.area))) : [];
        if (ps.length) ph = `<div class="group mg-sproj"><div class="group-h">${ic("folder")} ${esc(MGX("sfProjects", "Projects"))}<span class="n">${ps.length}</span></div><div class="list">${ps.map(p => `<div class="row" data-act="nav" data-route="project-${esc(p.id)}"><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin-top:5px"></span><div class="row-main"><div class="row-title">${esc(p.name)}</div><div class="row-meta"><span>${esc(p.status === "archived" ? "Archived" : p.status === "waiting" ? "On hold" : p.status === "someday" ? "Someday" : "Active")}</span></div></div></div>`).join("")}</div></div>`;
      }
      const body = origSearch(m);
      if (f.scope === "projects") return body.replace(/(<div class="filters search-sub">[\s\S]*?<\/div>)[\s\S]*$/, "$1") + (ph || emptyHTML("folder", MGX("sfNoProj", "No matching projects"), MGX("sfNoProjT", "Try another word.")));
      return ph ? body.replace(/(<div class="filters search-sub">[\s\S]*?<\/div>)/, "$1" + ph) : body;
    };
  }

  /* ======================================================================
     9b. Contexts browser: Ctrl/Cmd-click multi-select, Any / All, statuses, projects; saved Context filters
     ====================================================================== */
  const CB_STATUSES = ["inbox", "next", "waiting", "someday", "reference"];
  const cbState = () => (S.ui.cb = S.ui.cb || { sel: [], mode: "any", statuses: CB_STATUSES.slice(), proj: {}, open: false, naming: false });
  const cbVal = x => x.startsWith("#") ? { kind: "tag", v: x.slice(1) } : { kind: "ctx", v: x.replace(/^@/, "") };
  const cbHas = (t, x) => { const o = cbVal(x); return o.kind === "tag" ? (t.tags || []).includes(o.v) : (t.contexts || []).some(c => c === o.v || c.startsWith(o.v + "/")); };
  function cbMatches(st) {
    let ts = areaFiltered(all()).filter(t => st.statuses.includes(t.status) && !t.cancelled);
    if (st.sel.length) ts = ts.filter(t => st.mode === "all" ? st.sel.every(x => cbHas(t, x)) : st.sel.some(x => cbHas(t, x)));
    const pin = Object.keys(st.proj).filter(k => st.proj[k] === "in"), pout = Object.keys(st.proj).filter(k => st.proj[k] === "out");
    if (pin.length) ts = ts.filter(t => pin.includes(t.projectId));
    if (pout.length) ts = ts.filter(t => !pout.includes(t.projectId));
    return ts;
  }
  /** Saved query for a Context filter (disjunctive normal form, since OR binds loosest in the search grammar). */
  function cbQuery(st) {
    const term = x => { const o = cbVal(x); return o.kind === "tag" ? "tag:" + o.v : "context:@" + o.v; };
    const base = ["status:" + st.statuses.join(",")].concat(Object.keys(st.proj).filter(k => st.proj[k] === "out").map(k => "-project:" + k));
    const pin = Object.keys(st.proj).filter(k => st.proj[k] === "in");
    const ctxSets = st.mode === "all" ? [st.sel.map(term)] : st.sel.map(x => [term(x)]);
    const projSets = pin.length ? pin.map(k => ["project:" + k]) : [[]];
    const parts = []; ctxSets.forEach(c => projSets.forEach(p => parts.push(base.concat(p, c).join(" "))));
    return parts.join(" OR ");
  }
  window.contextFilterQuery = cbQuery;
  function cbHTML() {
    const st = cbState(); const ctxs = allContexts(); const tags = allTags();
    const chip = x => `<button type="button" class="chip btnchip ${st.sel.includes(x) ? "on" : ""}" data-act="cb-pick" data-v="${esc(x)}" aria-pressed="${st.sel.includes(x)}">${esc(x)}</button>`;
    let h = `<div class="card mg-cb"><div class="mg-cb-h"><b>${esc(MGX("cbTitle", "Browse by context or tag"))}</b><span class="muted">${esc(MGX("cbHint", "Click to show one; Ctrl-click (Cmd-click on Mac) to add more."))}</span></div>
      <div class="fp-chips">${ctxs.map(c => chip("@" + c)).join("")}${tags.map(g => chip("#" + g)).join("")}</div>
      <div class="filters mg-cb-tools"><span class="lbl">${esc(MGX("cbMatch", "Match"))}</span> <span class="seg sm" role="group" aria-label="${esc(MGX("cbMatch", "Match"))}">${[["any", "Any"], ["all", "All"]].map(([v, l]) => `<button type="button" class="${st.mode === v ? "on" : ""}" data-act="cb-mode" data-v="${v}" aria-pressed="${st.mode === v}" ${st.sel.length > 1 ? "" : "disabled"}>${l}</button>`).join(" ")}</span>
      <button type="button" class="btn sm ${st.open ? "on" : ""}" data-act="cb-filters" aria-expanded="${!!st.open}">${ic("filter")}${esc(MGX("cbFilters", "Filters"))}</button>
      <button type="button" class="btn sm" data-act="cb-save" ${st.sel.length && (st.mode === "all" || st.sel.length >= 1) ? "" : "disabled"}>${ic("star")}${esc(MGX("cbSave", "Save as Context filter"))}</button>${st.sel.length ? `<button type="button" class="btn sm" data-act="cb-clear">${esc(MGX("cbClear", "Clear"))}</button>` : ""}</div>`;
    if (st.open) {
      h += `<div class="fp-sec"><div class="fp-h">${esc(MGX("cbStatuses", "Statuses"))}</div><div class="fp-chips">${CB_STATUSES.map(s => `<button type="button" class="chip btnchip ${st.statuses.includes(s) ? "on" : ""}" data-act="cb-status" data-v="${s}" aria-pressed="${st.statuses.includes(s)}">${esc(STATUS[s])}</button>`).join("")}</div></div>
        <div class="fp-sec"><div class="fp-h">${esc(MGX("cbProjects", "Projects (click: include → exclude → off)"))}</div><div class="fp-chips">${activeProjects().map(p => { const m = st.proj[p.id]; return `<button type="button" class="chip btnchip ${m === "in" ? "on" : m === "out" ? "excl" : ""}" data-act="cb-proj" data-v="${esc(p.id)}" aria-pressed="${m === "in" ? "true" : m === "out" ? "mixed" : "false"}">${esc(p.name)}</button>`; }).join("")}</div></div>`;
    }
    if (st.naming) h += `<form class="fl-inline mg-cb-name" data-form="cb-save" autocomplete="off"><input class="ctl sm" name="name" maxlength="40" value="${esc(st.sel.join(st.mode === "all" ? " + " : " or "))}" aria-label="${esc(MGX("cbName", "Filter name"))}"><button class="btn sm primary">${esc(MGX("save", "Save"))}</button></form>`;
    if (st.sel.length) { const ts = cbMatches(st); h += ts.length ? listHTML(ts.sort(byDefault), { showStatus: true }) : `<p class="muted">${esc(MGX("cbEmpty", "No tasks match."))}</p>`; }
    return h + `</div>`;
  }
  if (BODY.contexts) { const origCtx = BODY.contexts; BODY.contexts = m => cbHTML() + origCtx(m); }
  ACT["cb-pick"] = (el, e, c) => { const st = cbState(); const multi = e && (e.ctrlKey || e.metaKey); if (multi) st.sel = st.sel.includes(c.v) ? st.sel.filter(x => x !== c.v) : st.sel.concat([c.v]); else st.sel = st.sel.length === 1 && st.sel[0] === c.v ? [] : [c.v]; st.naming = false; renderBody(); };
  ACT["cb-mode"] = (el, e, c) => { cbState().mode = c.v; renderBody(); };
  ACT["cb-filters"] = () => { const st = cbState(); st.open = !st.open; renderBody(); };
  ACT["cb-clear"] = () => { const st = cbState(); st.sel = []; st.naming = false; renderBody(); };
  ACT["cb-status"] = (el, e, c) => { const st = cbState(); st.statuses = st.statuses.includes(c.v) ? st.statuses.filter(x => x !== c.v) : st.statuses.concat([c.v]); if (!st.statuses.length) st.statuses = [c.v]; renderBody(); };
  ACT["cb-proj"] = (el, e, c) => { const st = cbState(); const m = st.proj[c.v]; if (!m) st.proj[c.v] = "in"; else if (m === "in") st.proj[c.v] = "out"; else delete st.proj[c.v]; renderBody(); };
  ACT["cb-save"] = () => { const st = cbState(); if (!st.sel.length) return; st.naming = true; renderBody(); const i = $1(".mg-cb-name input"); if (i) { i.focus(); i.select(); } };
  ACT["form:cb-save"] = f => {
    const st = cbState(); const name = f.name.value.trim(); if (!name || !st.sel.length) return;
    const flt = { id: newId(), name, query: cbQuery(st), kind: "context", ctx: clone({ sel: st.sel, mode: st.mode, statuses: st.statuses, proj: st.proj }), updatedAt: Date.now() };
    S.settings.filters = (S.settings.filters || []).concat([flt]); saveSettings(); st.naming = false;
    toast(MGX("cbSaved", "Saved “{name}” in Filters", { name }), () => { S.settings.filters = (S.settings.filters || []).filter(x => x.id !== flt.id); saveSettings(); });
    if (document.activeElement) document.activeElement.blur(); renderBody();
  };

  /* ======================================================================
     10. Smaller rows
     ====================================================================== */
  /* Clarify: add a link while processing (Mindwtr: saved links shown/added in the wizard). */
  ACT["cl-add-link"] = el => {
    const i = $1("#flClLink"); const t = S.tasks[el.dataset.id]; if (!i || !t) return;
    let url = i.value.trim(); if (!url) return; if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
    t.links = (t.links || []).concat([{ title: url.replace(/^https?:\/\//, "").slice(0, 80), url }]); saveTask(t); i.value = "";
    const box = $1("#modalWrap .fl-linklist"); if (box) box.insertAdjacentHTML("beforeend", `<div><a ${safeUrl(url) ? `href="${esc(safeUrl(url))}"` : ""} target="_blank" rel="noopener noreferrer">${esc(url)}</a></div>`);
  };
  /* Right-click the complete button: Complete as of an earlier time (recurring tasks then schedule from that time). */
  document.addEventListener("contextmenu", e => {
    const b = e.target.closest && e.target.closest('#viewBody .row [data-act="toggle"]'); if (!b) return;
    const row = b.closest(".row[data-id]"); const t = row && S.tasks[row.dataset.id]; if (!t || isDoneStatus(t) || typeof Interact === "undefined") return;
    e.preventDefault(); e.stopPropagation();
    Interact.openMenu(t.id, e.clientX, e.clientY);
    const m = $1("#ctxMenu"); if (!m) return;
    m.insertAdjacentHTML("afterbegin", `<button type="button" role="menuitem" data-mg="asof" data-id="${esc(t.id)}">${ic("history")}<span>${esc(MGX("asOf", "Complete as of an earlier time…"))}</span></button><hr>`);
  }, true);
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest('#ctxMenu [data-mg="asof"]'); if (!b) return;
    e.preventDefault(); e.stopPropagation(); const id = b.dataset.id; if (Interact.closeMenu) Interact.closeMenu();
    openDrawer(id); S.ui.backdate = true; S.ui.drawerMenu = false; renderDrawer(); const i = $1("#d-backdate"); if (i) i.focus();
  }, true);
  /* Checklist paste: several lines → one item per line (bullets, numbers and [ ] / [x] recognised). */
  function checklistLines(text) {
    return String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      l = l.replace(/^(?:[-*+•]|\d+[.)])\s+/, ""); const m = /^\[( |x|X)\]\s*(.*)$/.exec(l);
      return m ? { text: m[2].trim(), done: m[1].toLowerCase() === "x" } : { text: l, done: false };
    }).filter(x => x.text);
  }
  window.checklistLines = checklistLines;
  window.addEventListener("paste", e => {
    const el = e.target; if (!el || !el.id) return;
    if (el.id === "d-newstep") {
      const txt = e.clipboardData && e.clipboardData.getData("text/plain"); if (!txt || !/\n/.test(txt.trim())) return;
      const t = S.tasks[S.openId]; if (!t) return; e.preventDefault(); e.stopImmediatePropagation(); // replaces ui-plan.js's paste handler and keeps [x] as checked
      const before = clone(t.steps || []);
      const items = checklistLines(txt); t.steps = before.concat(items.map(x => ({ id: newId(), text: x.text, done: x.done }))); saveTask(t); renderDrawer();
      const n = $1("#d-newstep"); if (n) n.focus();
      toast(MGX("pastedSteps", "Added {count} checklist items", { count: items.length }), () => { if (S.tasks[t.id]) { S.tasks[t.id].steps = before; saveTask(S.tasks[t.id]); } });
    } else if (el.id === "d-notes" || el.id === "d-notes-preview") {
      const files = e.clipboardData ? [...(e.clipboardData.files || [])].filter(f => /^image\//.test(f.type)) : []; if (!files.length) return;
      const t = S.tasks[S.openId]; if (!t) return; e.preventDefault();
      const named = files.map((f, i) => (f.name && f.name !== "image.png") ? f : new File([f], `pasted-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}${i ? "-" + i : ""}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}`, { type: f.type }));
      uploadFiles(t, named); toast(MGX("pastedImg", "Pasted image saved as an attachment"));
    }
  }, true);
  /* Local file attachments (no asset store: files are kept inside the task, up to 5 MB each). */
  const LOCAL_MAX = 5 * 1024 * 1024;
  window.attSrc = a => a.data || (/^(https?:|blob:|data:)/.test(a.url || "") ? a.url : "/_blob/" + a.id);
  window.localAttach = async (owner, files, kind = "task") => {
    if (!owner || !files || !files.length) return;
    for (const file of [...files]) {
      if (file.size > LOCAL_MAX) { toast(MGX("attBig", "{name} is over 5 MB. Larger files need the claude.ai asset store or a sync server.", { name: file.name })); continue; }
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); }).catch(() => null);
      if (!data) { toast(MGX("attFail", "Couldn't read {name}.", { name: file.name })); continue; }
      const coll = kind === "project" ? S.projects : S.tasks; const c = coll[owner.id]; if (!c) return;
      c.attachments = (c.attachments || []).concat([{ id: newId(), name: file.name.slice(0, 200), size: file.size, type: file.type || "application/octet-stream", data, addedAt: Date.now() }]);
      if (kind === "project") saveProject(c); else saveTask(c);
    }
    if (kind === "task" && S.openId === owner.id && typeof renderDrawer === "function") renderDrawer();
  };
  if (typeof uploadFiles === "function") { const up0 = uploadFiles; uploadFiles = function (t, files) { return CAP.assets ? up0(t, files) : localAttach(t, files); }; } // eslint-disable-line no-global-assign
  /* Project links and files (edit-project dialog). */
  function projAttHTML(p) {
    return `<div class="mg-patt"><div class="lbl">${esc(MGX("pAtt", "Links and attachments"))}</div>${(p.links || []).map((l, i) => `<div class="link-row">${ic("link")}<a ${safeUrl(l.url) ? `href="${esc(safeUrl(l.url))}"` : ""} target="_blank" rel="noopener noreferrer">${esc(l.title || l.url)}</a><button type="button" class="icon-btn sm" data-act="mg-plink-del" data-id="${esc(p.id)}" data-v="${i}" aria-label="${esc(MGX("rmLink", "Remove link"))}">${ic("x")}</button></div>`).join("")}${(p.attachments || []).map(a => `<div class="file">${ic("clip")}<a href="${esc(attSrc(a))}" target="_blank" rel="noopener" download="${esc(a.name)}">${esc(a.name)}</a><button type="button" class="icon-btn sm" data-act="mg-patt-del" data-id="${esc(p.id)}" data-v="${esc(a.id)}" aria-label="${esc(MGX("rmFile", "Remove file"))}">${ic("x")}</button></div>`).join("")}
      <div class="hstack"><input class="ctl" id="mgPLink" placeholder="${esc(MGX("pLinkPh", "Paste a link and press Enter"))}" aria-label="${esc(MGX("pLinkAria", "Add link to project"))}" data-id="${esc(p.id)}"><label class="btn sm" style="cursor:pointer">${ic("clip")}${esc(MGX("attach", "Attach"))}<input type="file" hidden multiple data-act-change="mg-patt-add" data-id="${esc(p.id)}"></label></div></div>`;
  }
  function injectProjAtt() { const p = curEditProject(); const box = $1("#modalWrap .modal"); if (!p || !box || box.querySelector(".mg-patt")) return; const anchor = box.querySelector(".row-btns"); (anchor || box.lastElementChild).insertAdjacentHTML("beforebegin", projAttHTML(p)); }
  let editPid = null; const curEditProject = () => S.projects[editPid];
  if (ACT["edit-project"]) { const o = ACT["edit-project"]; ACT["edit-project"] = function (el) { const r = o.apply(this, arguments); editPid = (el && el.dataset && el.dataset.id) || ((curProject() || {}).id); injectProjAtt(); return r; }; }
  const reAtt = () => { const b = $1("#modalWrap .mg-patt"); const p = curEditProject(); if (b && p) b.outerHTML = projAttHTML(p); };
  ACT["mg-plink-del"] = el => { const p = S.projects[el.dataset.id]; if (!p) return; p.links = (p.links || []).filter((x, i) => i !== +el.dataset.v); saveProject(p); reAtt(); };
  ACT["mg-patt-del"] = el => { const p = S.projects[el.dataset.id]; if (!p) return; p.attachments = (p.attachments || []).filter(a => a.id !== el.dataset.v); saveProject(p); reAtt(); };
  ACT["mg-patt-add"] = async el => { const p = S.projects[el.dataset.id]; if (!p) return; await localAttach(p, el.files, "project"); reAtt(); };
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !e.target || e.target.id !== "mgPLink") return; e.preventDefault();
    const p = S.projects[e.target.dataset.id]; let url = e.target.value.trim(); if (!p || !url) return; if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
    p.links = (p.links || []).concat([{ title: url.replace(/^https?:\/\//, "").slice(0, 80), url }]); saveProject(p); reAtt(); const i = $1("#mgPLink"); if (i) i.focus();
  }, true);
  /* Task menu → Move to project: create a project inline. */
  const cmObs = new MutationObserver(() => {
    const m = $1("#ctxMenu"); if (!m || m.hidden || m.querySelector(".mg-newproj") || !m.querySelector('[data-cm="project"]')) return;
    m.insertAdjacentHTML("beforeend", `<hr><form class="mg-newproj cm-date" data-form="mg-newproj" autocomplete="off"><span>${esc(MGX("newProj", "New project"))}</span><input class="ctl sm" name="name" placeholder="${esc(MGX("newProjPh", "Create and move here…"))}" aria-label="${esc(MGX("newProjAria", "Create a project and move the task there"))}"></form>`);
  });
  let cmWatched = null;
  const startObs = () => { const m = $1("#ctxMenu"); if (m && m !== cmWatched) { cmWatched = m; cmObs.observe(m, { childList: true }); } };
  startObs();
  ACT["form:mg-newproj"] = f => {
    const name = f.name.value.trim(); if (!name) return;
    const ids = typeof Interact !== "undefined" && Interact.visibleIds ? null : null; // targets come from the open menu
    const m = $1("#ctxMenu"); const tid = (m && m.dataset.id) || S.ui.cmTarget || null;
    const targets = S.sel.size > 1 ? [...S.sel] : [tid || (typeof CM_LAST !== "undefined" ? CM_LAST : null)].filter(Boolean);
    if (targets.length > 1 && globalThis.TW2 && TW2.needsConfirm && TW2.needsConfirm(targets.length)) { if (globalThis.Interact && Interact.closeMenu) Interact.closeMenu(); TW2.confirmBulk(targets.length, () => ACT["form:mg-newproj"]({ name: { value: name } })); return; } // round 3 (bug 2)
    const p = createProject({ name });
    (targets.length ? targets : []).forEach(id => { if (S.tasks[id]) updateTask(id, { projectId: p.id }); });
    if (typeof Interact !== "undefined" && Interact.closeMenu) Interact.closeMenu();
    toast(targets.length ? MGX("movedNewProj", "Created {name} and moved {count} there", { name, count: targets.length }) : MGX("madeProj", "Created {name}", { name }));
    void ids;
  };
  // Remember which task the menu belongs to (ui-interact keeps its targets private).
  if (typeof Interact !== "undefined" && Interact.openMenu) { const om = Interact.openMenu; Interact.openMenu = function (id) { S.ui.cmTarget = id; const r = om.apply(this, arguments); startObs(); const m = $1("#ctxMenu"); if (m && m.querySelector('[data-cm="project"]') && !m.querySelector(".mg-newproj")) cmObs.takeRecords(), m.appendChild(document.createComment("")); return r; }; }
  /* Markdown task checkboxes in notes ([ ] / [x] lines; notes only, never the checklist). */
  if (typeof notesMarkdownHTML === "function") {
    const md0 = notesMarkdownHTML;
    notesMarkdownHTML = function (src) { // eslint-disable-line no-global-assign
      const html = md0.apply(this, arguments);
      return String(html).replace(/(^|>|<br>|\n)(\s*)\[( |x|X)\]\s+/g, (m, pre, sp, x) => `${pre}${sp}<input type="checkbox" class="md-task" disabled ${x.trim() ? "checked" : ""} aria-label="${x.trim() ? "Done" : "Not done"}"> `);
    };
  }
  /* Bulk bar: Done ↔ Archived moves (keep the completion time) and inline New project / New area destinations. */
  if (typeof renderBulkBar === "function") {
    const rb0 = renderBulkBar;
    renderBulkBar = function () { // eslint-disable-line no-global-assign
      const r = rb0.apply(this, arguments);
      const st = $1('#bulkbar [data-act-change="bulk-status"]');
      if (st && S.route === "history" && !st.querySelector('option[value="done"]')) st.insertAdjacentHTML("beforeend", `<option value="done">${esc(MGX("bulkDone", "Done (keep completion time)"))}</option>`);
      const pj = $1('#bulkbar [data-act-change="bulk-project"]');
      if (pj && !pj.querySelector('option[value="__newproj"]')) pj.insertAdjacentHTML("beforeend", `<option value="__newproj">${esc(MGX("bulkNewProj", "New project…"))}</option><option value="__newarea">${esc(MGX("bulkNewArea", "New area…"))}</option>`);
      return r;
    };
  }
  if (ACT["bulk-status"]) {
    const bs0 = ACT["bulk-status"];
    ACT["bulk-status"] = function (el) {
      const v = el.value; const ids = [...S.sel].filter(id => S.tasks[id]);
      if (v === "archived" && ids.some(id => S.tasks[id].status === "done")) { ids.forEach(id => { const t = S.tasks[id]; const c = t.completedAt; updateTask(id, { status: "archived" }); const x = S.tasks[id]; if (c && !x.completedAt) x.completedAt = c; x.archivedAt = Date.now(); saveTask(x); }); toast(MGX("bulkArch", "Moved {count} to Archived", { count: ids.length })); S.sel.clear(); scheduleRender(); return; }
      if (v === "done" && ids.some(id => S.tasks[id].status === "archived")) { ids.forEach(id => { const t = S.tasks[id]; const c = t.completedAt; t.status = "done"; t.archivedAt = null; t.completedAt = c || Date.now(); saveTask(t); }); toast(MGX("bulkBackDone", "Moved {count} back to Done", { count: ids.length })); S.sel.clear(); scheduleRender(); return; }
      return bs0.apply(this, arguments);
    };
  }
  if (ACT["bulk-project"]) {
    const bp0 = ACT["bulk-project"];
    ACT["bulk-project"] = function (el) {
      if (el.value !== "__newproj" && el.value !== "__newarea") return bp0.apply(this, arguments);
      const kind = el.value === "__newproj" ? "project" : "area"; el.value = "";
      openModal(`<form data-form="mg-bulknew" data-v="${kind}" class="stack"><h2>${esc(kind === "project" ? MGX("bnpT", "Move {count} to a new project", { count: S.sel.size }) : MGX("bnaT", "Move {count} to a new area", { count: S.sel.size }))}</h2><label class="lbl">${esc(MGX("name", "Name"))}<input class="ctl" name="name" required maxlength="120"></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn primary">${esc(MGX("createMove", "Create and move"))}</button></div></form>`);
    };
  }
  ACT["form:mg-bulknew"] = f => {
    const name = f.name.value.trim(); if (!name) return; const ids = [...S.sel].filter(id => S.tasks[id]);
    if (f.dataset.v === "project") { const p = createProject({ name }); ids.forEach(id => updateTask(id, { projectId: p.id })); }
    else { const a = { id: newId(), name, color: "#6B7A72" }; S.settings.areas = (S.settings.areas || []).concat([a]); saveSettings(); ids.forEach(id => updateTask(id, { projectId: null, areaId: a.id })); }
    closeModal(); toast(MGX("bulkMovedNew", "Created {name} and moved {count} there", { name, count: ids.length }));
  };
  /* Board: focused tasks show a small star (Mindwtr). */
  AFTER.push(m => {
    if (!m || m.kind !== "board") return;
    $all("#viewBody [data-board-card]").forEach(c => { const t = S.tasks[c.dataset.boardCard]; if (t && t.focused && !c.querySelector(".mg-fstar")) c.insertAdjacentHTML("beforeend", `<span class="mg-fstar" title="${esc(MGX("inFocus", "In Today's Focus"))}" aria-label="${esc(MGX("inFocus", "In Today's Focus"))}">${ic("focus")}</span>`); });
  });
  /* Someday: place someday projects in Someday sections. */
  if (BODY.someday) {
    const sd0 = BODY.someday;
    BODY.someday = m => {
      const h = sd0(m); const secs = S.settings.somedaySections || []; const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.status === "someday");
      if (!secs.length || !ps.length || /data-act-change="ltb-/.test(h) && !/sd-projects/.test(h) && false) return h;
      const block = `<div class="group mg-sdproj"><div class="group-h">${ic("folder")} ${esc(MGX("sdProjSec", "Someday projects by section"))}<span class="n">${ps.length}</span></div><div class="list">${ps.map(p => `<div class="row"><div class="row-main"><button class="row-title linkish" data-act="nav" data-route="project-${esc(p.id)}">${esc(p.name)}</button></div><select class="ctl sm" data-act="sdsec-proj" data-act-change="sdsec-proj" data-id="${esc(p.id)}" aria-label="${esc(MGX("sdSecFor", "Someday section for {name}", { name: p.name }))}"><option value="">${esc(MGX("unsorted", "Unsorted"))}</option>${secs.map(s => `<option value="${esc(s.id)}" ${p.somedaySection === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>`).join("")}</div></div>`;
      return h.replace(/(<form class="inline-add" data-form="sdsec">)/, block + "$1");
    };
  }
  ACT["sdsec-proj"] = el => { const p = S.projects[el.dataset.id]; if (!p || (p.somedaySection || "") === (el.value || "")) return; p.somedaySection = el.value || null; saveProject(p); };
  /* Folded groups are remembered per device (Mindwtr: each list remembers its folds). */
  try { const ex = lpGet("expanded", null); if (ex && typeof ex === "object") Object.assign(S.ui.expanded, ex); } catch (e) {}
  if (ACT.twist) { const tw0 = ACT.twist; ACT.twist = function () { const r = tw0.apply(this, arguments); const keep = {}; Object.entries(S.ui.expanded).forEach(([k, v]) => { if (!/^p-/.test(k)) keep[k] = v; }); lpSet("expanded", keep); return r; }; }
  /* Archived project → Trash (History → Completed projects). */
  ACT["hist-ptrash"] = (el, e, c) => { if (e) e.stopPropagation(); const p = S.projects[c.id]; if (!p) return; twoClick(el, MGX("confirm", "Confirm"), () => { trashProject(p.id, true); toast(MGX("pmTrashed", "Moved {name} to Trash", { name: p.name }), () => restoreProject(p.id)); }); };
  /* Estimates off: the estimate token stays in the title (Mindwtr). */
  if (typeof parseQuick === "function") {
    const pq0 = parseQuick;
    parseQuick = function (text) { // eslint-disable-line no-global-assign
      if (S.settings.estimates !== false) return pq0.apply(this, arguments);
      const keep = []; const masked = String(text).replace(/(^|\s)(\/(?:estimate|duration):\S+|~\d[\d.]*\s?(?:m|min|h|hr)?\b)(?=\s|$)/gi, (m, sp, tok) => { keep.push(tok); return `${sp}zqmgest${keep.length - 1}zq`; });
      const p = pq0.call(this, masked); const un = s => typeof s === "string" ? s.replace(/zqmgest(\d+)zq/g, (m, i) => keep[+i]) : s;
      p.title = un(p.title); if (p.notes) p.notes = un(p.notes); return p;
    };
  }
  /* Palettes (Mindwtr themes beyond System / Light / Dark), per device. */
  const PALETTES = [["", "Default"], ["eink", "E-Ink"], ["nord", "Nord"], ["dracula", "Dracula"], ["gruvbox", "Gruvbox"], ["sepia", "Sepia"], ["oled", "OLED black"]];
  function applyPalette(v = lpGet("palette", "")) { const r = document.documentElement; if (v) r.dataset.palette = v; else delete r.dataset.palette; }
  applyPalette();
  window.paletteHTML = () => { const cur = lpGet("palette", ""); return `<div class="fl-field">${esc(MGX("palette", "Palette"))}<span class="seg palette-seg" role="radiogroup" aria-label="${esc(MGX("palette", "Palette"))}">${PALETTES.map(([v, l]) => `<button type="button" role="radio" aria-checked="${cur === v}" class="${cur === v ? "on" : ""}" data-act="set-palette" data-v="${v}">${esc(l)}</button>`).join("")}</span><div class="sub" style="margin-top:4px">${esc(MGX("paletteSub", "Colours for this device. Nord, Dracula, Gruvbox and OLED are dark; E-Ink and Sepia are light."))}</div></div>`; };
  ACT["set-palette"] = el => { const v = el.dataset.v || ""; lpSet("palette", v || null); applyPalette(v); refreshSettingsPage(); };
  /* Date format (Settings → General). */
  const DATE_FMTS = [["", "System"], ["iso", "2026-11-19"], ["dmy", "19/11/2026"], ["mdy", "11/19/2026"], ["dmon", "19 Nov 2026"]];
  window.fmtDateCustom = (s, long) => {
    const d = parseYmd(String(s).slice(0, 10)); const f = S.settings.dateFormat; const p2 = n => String(n).padStart(2, "0");
    const Y = d.getFullYear(), M = p2(d.getMonth() + 1), D = p2(d.getDate());
    const core = f === "iso" ? `${Y}-${M}-${D}` : f === "dmy" ? `${D}/${M}/${Y}` : f === "mdy" ? `${M}/${D}/${Y}` : f === "dmon" ? `${d.getDate()} ${d.toLocaleDateString(undefined, { month: "short" })} ${Y}` : d.toLocaleDateString();
    return long ? d.toLocaleDateString(undefined, { weekday: "short" }) + " " + core : core;
  };
  SETTINGS_SECTIONS.push({ id: "datefmt", title: () => MGX("dateFmtTitle", "Date format"), html: () => `<label class="lbl">${esc(MGX("dateFmt", "Date format"))}<select class="ctl" data-act-change="mg-datefmt">${DATE_FMTS.map(([v, l]) => `<option value="${v}" ${(S.settings.dateFormat || "") === v ? "selected" : ""}>${esc(v ? l : MGX("dateSystem", "System (your browser's format)"))}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(MGX("dateFmtSub", "Used for dates beyond the coming week; Today, Tomorrow and weekday names stay as they are. Hover a relative date to see the exact date."))}</p>` });
  ACT["mg-datefmt"] = el => { S.settings.dateFormat = el.value || null; saveSettings(); headKey = null; refreshSettingsPage(); };
  /* Default schedule time (Settings → Calendar): where Schedule looks for the first free slot on a day. */
  SETTINGS_SECTIONS.push({ id: "schedtime", title: () => MGX("schedTitle", "Scheduling"), html: () => `<label class="lbl">${esc(MGX("schedTime", "Default schedule time"))}<input class="ctl" type="time" value="${esc(S.settings.defaultScheduleTime || "")}" data-act-change="mg-schedtime" style="max-width:160px"></label><p class="muted" style="margin:0;font-size:12px">${esc(MGX("schedSub", "Scheduling a task on a day (Calendar → Plan) starts looking for free time here. Leave it empty for 9:00."))}</p>` });
  ACT["mg-schedtime"] = el => { S.settings.defaultScheduleTime = el.value || null; saveSettings(); };
  /* Pane navigation: Arrow Right (or Vim l) from the sidebar into the list, Arrow Left (or Vim h) back. */
  window.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const ae = document.activeElement; if (!ae || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) || ae.isContentEditable) return;
    const vim = S.settings.keyPreset === "vim";
    const inSide = ae.closest && ae.closest("#side"), inList = ae.closest && ae.closest("#viewBody");
    if (inSide && (e.key === "ArrowRight" || (vim && e.key === "l")) && !ae.closest("[data-proj-drag] .twisty")) {
      const rows = $all("#viewBody .row[data-id]"); const target = rows[Math.max(0, S.kb || 0)] || rows[0] || $1("#viewBody button, #viewBody [tabindex]"); if (!target) return;
      e.preventDefault(); e.stopImmediatePropagation(); if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      if (rows.includes(target)) { S.kb = rows.indexOf(target); rows.forEach(r => r.classList.toggle("kb", r === target)); }
      target.focus();
    } else if (inList && (e.key === "ArrowLeft" || (vim && e.key === "h")) && !ae.closest(".seg, [role=radiogroup], [role=tablist], [data-gbar], [data-afd-grid], [role=grid], .ProseMirror, [data-w9u-keys], [data-keys-own]")) { // Gantt bars and database grids use ←/→ themselves (js/ui-sp-vik.js, js/appflowy-db.js; wave 9)
      const n = $1("#side .nav.on") || $1("#side .nav"); if (!n) return; e.preventDefault(); e.stopImmediatePropagation(); n.focus();
    }
  }, true);
  /* First launch: a Getting Started project with hints (Mindwtr "Start using …"). */
  ACT["getting-started"] = () => {
    const p = createProject({ name: "Getting Started", notes: "A short tour. Complete these as you go, then delete the project." });
    const steps = [
      ["Capture something into the Inbox", "Use the box at the top of Inbox, or the + button. Quick add understands @context, #tag, +Project, !Area, %Person and /due:friday."],
      ["Process the Inbox", "Open Inbox and choose Process inbox. Decide what each item is: a next action, a project, something to wait for, or reference."],
      ["Pick today's focus", "Tap the focus button on up to five next actions. They appear at the top of Focus."],
      ["Give a task a date", "Start dates hide a task until it's relevant; due dates are deadlines. Open a task and set either."],
      ["Run a weekly review", "Review walks you through your lists so nothing slips. Find it in the sidebar."],
    ];
    steps.forEach(([title, notes], i) => createTask({ title, notes, projectId: p.id, status: "next", order: i }, { implicitStatus: false }));
    go("project-" + p.id); toast(MGX("gsMade", "Created your Getting Started project"));
  };
  /* Weekly review: share a reflection card (PNG with the note). */
  async function reflectionCard() {
    const note = (($1("#flReflect") || {}).value || "").trim();
    const T = today(); const wkAgo = Date.now() - 7 * 864e5;
    const done = Object.values(S.tasks).filter(t => !t.deletedAt && t.completedAt && t.completedAt >= wkAgo).length;
    const c = document.createElement("canvas"); c.width = 1080; c.height = 1080; const g = c.getContext("2d"); if (!g) return null;
    const css = getComputedStyle(document.documentElement); const v = (k, d) => (css.getPropertyValue(k) || d).trim() || d;
    g.fillStyle = v("--surface", "#ffffff"); g.fillRect(0, 0, 1080, 1080); g.fillStyle = v("--accent", "#2C6A55"); g.fillRect(0, 0, 1080, 18);
    g.fillStyle = v("--fg", "#17201B"); g.font = "700 64px system-ui, sans-serif"; g.fillText("My week", 80, 160);
    g.font = "400 32px system-ui, sans-serif"; g.fillStyle = v("--muted", "#5B6860"); g.fillText(`Weekly review · ${fmtDate(T)}`, 80, 215);
    g.fillStyle = v("--accent", "#2C6A55"); g.font = "700 140px system-ui, sans-serif"; g.fillText(String(done), 80, 420); g.font = "400 36px system-ui, sans-serif"; g.fillStyle = v("--fg", "#17201B"); g.fillText(done === 1 ? "task completed this week" : "tasks completed this week", 80, 475);
    g.font = "400 38px system-ui, sans-serif"; const words = (note || "No reflection note this week.").split(/\s+/); let line = "", y = 590;
    for (const w of words) { const test = line ? line + " " + w : w; if (g.measureText(test).width > 920) { g.fillText(line, 80, y); y += 54; line = w; if (y > 960) break; } else line = test; }
    if (line && y <= 960) g.fillText(line, 80, y);
    g.font = "500 28px system-ui, sans-serif"; g.fillStyle = v("--muted", "#5B6860"); g.fillText("Trellis", 80, 1030);
    return new Promise(res => c.toBlob(b => res(b), "image/png"));
  }
  window.reflectionCard = reflectionCard;
  ACT["rv-share-card"] = async () => {
    const blob = await reflectionCard(); if (!blob) { toast(MGX("cardFail", "Couldn't draw the card in this browser.")); return; }
    const file = new File([blob], `reflection-${today()}.png`, { type: "image/png" });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: "My weekly reflection" }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    if (CAP.downloads && CAP.downloads.save) { try { await CAP.downloads.save(file); toast(MGX("cardSaved", "Reflection card saved")); return; } catch (e) {} }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast(MGX("cardSaved", "Reflection card saved"));
  };
  AFTER.push(() => { const r = $1("#viewBody #flReflect"); if (r && !$1("#viewBody .mg-share")) r.insertAdjacentHTML("afterend", `<div class="fl-inline mg-share"><button type="button" class="btn sm" data-act="rv-share-card">${ic("copy")}${esc(MGX("shareCard", "Share my reflection card"))}</button><span class="muted" style="font-size:12px">${esc(MGX("shareCardSub", "An image of your note in the style you pick. No task data goes on it."))}</span></div>`); });
  const reflObs = new MutationObserver(() => { const r = $1("#modalWrap #flReflect"); if (r && !$1("#modalWrap .mg-share")) r.insertAdjacentHTML("afterend", `<div class="fl-inline mg-share"><button type="button" class="btn sm" data-act="rv-share-card">${ic("copy")}${esc(MGX("shareCard", "Share my reflection card"))}</button></div>`); });
  if ($1("#modalWrap")) reflObs.observe($1("#modalWrap"), { childList: true, subtree: true });
  /* Create project from task (Mindwtr): opt-in “Turn checklist items into project tasks”, unchecked each time. */
  function toProject(t, expand, name) {
    const fields = { name: name || t.title, areaId: t.areaId || null, notes: t.notes || "" };
    ["start", "due", "reviewAt"].forEach(k => { if (t[k]) fields[k] = t[k]; }); if ((t.tags || []).length) fields.tags = t.tags.slice();
    const p = createProject(fields); ["start", "due", "reviewAt", "tags"].forEach(k => { if (fields[k] !== undefined && p[k] === undefined) { p[k] = fields[k]; } }); if ((t.attachments || []).length) p.attachments = clone(t.attachments); if ((t.links || []).length) p.links = clone(t.links); saveProject(p);
    const before = clone(t); let made = [];
    if (expand) {
      made = (t.steps || []).map((s, i) => createTask({ title: s.text, projectId: p.id, status: s.done ? "done" : "next", completedAt: s.done ? null : null, tags: (t.tags || []).slice(), contexts: (t.contexts || []).slice(), priority: t.priority || 0, energy: t.energy || null, order: i }, { implicitStatus: false }));
      made.forEach((x, i) => { if ((t.steps[i] || {}).done) { const y = S.tasks[x.id]; y.status = "done"; y.completedAt = null; saveTask(y); } });
      trashTask(t.id, { silent: true });
    } else updateTask(t.id, { projectId: p.id, areaId: null });
    toast(expand ? MGX("tpMadeX", "Created project “{name}” with {count} tasks", { name: p.name, count: made.length }) : MGX("tpMade", "Created project “{name}”", { name: p.name }), () => {
      const changed = made.some(x => S.tasks[x.id] && S.tasks[x.id].updatedAt !== x.updatedAt);
      if (changed) { toast(MGX("tpNoUndo", "The new project was changed, so Undo won't overwrite it.")); return; }
      made.forEach(x => purgeTask(x.id)); Store.place("tasks", before); saveTask(before); purgeProject(p.id);
    });
    go("project-" + p.id); return p;
  }
  window.taskToProject = toProject;
  if (ACT["d-to-project"]) {
    ACT["d-to-project"] = () => {
      const t = S.tasks[S.openId]; if (!t) return; S.ui.drawerMenu = false;
      const steps = (t.steps || []).length;
      const blocked = steps && (t.recurrence || t.relStart || t.assignee || t.location || t.estimate || t.timeSpent || (t.reminders || []).length) ? MGX("tpBlocked", "Expansion is unavailable while the task has a repeat, relative dates, reminders, an assignee, a location, an estimate or recorded time: those can't be split across tasks. Clear them first, or leave expansion off.") : "";
      openModal(`<form data-form="mg-toproj" data-id="${esc(t.id)}" class="stack"><h2>${esc(MGX("tpTitle", "Create project from task"))}</h2><label class="lbl">${esc(MGX("tpName", "Project name"))}<input class="ctl" name="name" value="${esc(t.title)}" required maxlength="200"></label>
        ${steps ? `<label class="switch"><input type="checkbox" name="expand" ${blocked ? "disabled" : ""}><span>${esc(MGX("tpExpand", "Turn checklist items into project tasks"))}<div class="sub">${esc(blocked || MGX("tpExpandSub", "Each of the {count} checklist items becomes a task (checked ones stay done) and the original task moves to Trash. Leave it off to keep the task and its checklist inside the project.", { count: steps }))}</div></span></label>` : `<p class="sub">${esc(MGX("tpSimple", "The task moves into the new project; its notes, dates and tags are copied to the project."))}</p>`}
        <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn primary">${esc(MGX("tpGo", "Create project"))}</button></div></form>`);
    };
  }
  ACT["form:mg-toproj"] = f => {
    const t = S.tasks[f.dataset.id]; if (!t) return closeModal(); const name = f.name.value.trim() || t.title;
    const area = t.areaId || null; if (Object.values(S.projects).some(p => !p.deletedAt && p.name.toLowerCase() === name.toLowerCase() && (p.areaId || null) === area)) { toast(MGX("tpDup", "A project named {name} already exists there. Choose another name.", { name })); return; }
    const expand = !!(f.expand && f.expand.checked); closeModal(); if (typeof closeDrawer === "function") closeDrawer(); toProject(t, expand, name);
  };

  /* Export as TaskNotes (Mindwtr): a ZIP with one Markdown file per task and YAML frontmatter, for Obsidian TaskNotes. */
  const yq = v => JSON.stringify(String(v)); // JSON strings are valid YAML double-quoted scalars
  function taskNoteMD(t) {
    const p = S.projects[t.projectId]; const st = t.status === "done" || t.status === "archived" ? "done" : t.status === "waiting" ? "waiting" : t.status === "someday" ? "someday" : "open";
    const pr = ["none", "low", "normal", "high", "high", "high"][Math.max(0, Math.min(5, t.priority || 0))];
    const iso = ms => (ms ? new Date(ms).toISOString() : null);
    const fm = [["title", yq(t.title || "Untitled")], ["status", st], ["priority", pr], ["due", t.due ? yq(t.due) : null], ["scheduled", t.start ? yq(t.start) : null],
      ["contexts", (t.contexts || []).length ? "[" + t.contexts.map(yq).join(", ") + "]" : null], ["tags", "[" + ["task"].concat(t.tags || []).map(yq).join(", ") + "]"],
      ["projects", p ? "[" + yq("[[" + p.name + "]]") + "]" : null], ["timeEstimate", t.estimate || null], ["dateCreated", t.createdAt ? yq(iso(t.createdAt)) : null],
      ["dateModified", t.updatedAt ? yq(iso(t.updatedAt)) : null], ["completedDate", t.completedAt ? yq(iso(t.completedAt).slice(0, 10)) : null], ["mindwtrId", yq(t.id)]]
      .filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}: ${v}`).join("\n");
    const steps = (t.steps || []).map(x => `- [${x.done ? "x" : " "}] ${x.text}`).join("\n");
    return `---\n${fm}\n---\n\n${t.notes || ""}${t.notes && steps ? "\n\n" : ""}${steps}\n`;
  }
  window.taskNotesFiles = () => {
    const used = new Set();
    return allWorkspacesData().tasks.filter(t => !t.deletedAt).map(t => { // every workspace
      let base = String(t.title || "Untitled").replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled"; let name = base, i = 2;
      while (used.has(name.toLowerCase())) name = `${base} ${i++}`; used.add(name.toLowerCase());
      return { name: `TaskNotes/${name}.md`, data: taskNoteMD(t) };
    });
  };
  ACT["export-tasknotes"] = async () => {
    if (typeof Zip === "undefined" || !Zip.write) return;
    recoverySnapshot("Before TaskNotes export");
    const files = taskNotesFiles(); const blob = new Blob([Zip.write(files)], { type: "application/zip" });
    const file = new File([blob], `trellis-tasknotes-${today()}.zip`, { type: "application/zip" });
    if (CAP.downloads && CAP.downloads.save) { try { await CAP.downloads.save(file); toast(MGX("tnSaved", "Exported {count} tasks as TaskNotes", { count: files.length })); return; } catch (e) {} }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast(MGX("tnSaved", "Exported {count} tasks as TaskNotes", { count: files.length })); dlog("info", "TaskNotes export: " + files.length + " files");
  };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") SETTINGS_CATEGORY_OF.tasknotes = "data";
  SETTINGS_SECTIONS.push({ id: "tasknotes", title: () => MGX("tnTitle", "Export as TaskNotes"), html: () => `<p class="muted" style="margin:0;font-size:12px">${esc(MGX("tnSub", "A ZIP with one Markdown file per task (YAML frontmatter: status, priority, dates, contexts, tags, project), ready for the Obsidian TaskNotes plugin."))}</p><div><button type="button" class="btn" data-act="export-tasknotes">${ic("archive")}${esc(MGX("tnBtn", "Export as TaskNotes (ZIP)"))}</button></div>` });

  /* ---------- styles ---------- */
  addStyle(`
  .mg-log{max-height:50vh;overflow:auto;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;padding:10px;font-family:var(--f-mono);font-size:12px;white-space:pre-wrap;word-break:break-word}
  .mg-recs{display:flex;flex-direction:column;gap:6px}
  .mg-rec{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface);flex-wrap:wrap}
  .mg-rec-t{display:flex;flex-direction:column;min-width:0} .mg-rec-t .muted{font-size:12px}
  .mg-ret{max-height:240px;overflow:auto;margin:0 0 6px;padding-left:20px}
  .pj-menu{position:fixed;z-index:90;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;min-width:220px;max-width:min(320px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow-y:auto;display:flex;flex-direction:column}
  .pj-menu .cm-h{font-size:12px;color:var(--muted);padding:6px 8px 4px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pj-menu hr{border:0;border-top:1px solid var(--line);margin:4px 0;width:100%}
  .pm-i{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:6px;text-align:left;color:var(--fg)} .pm-i:hover,.pm-i:focus-visible{background:var(--accent-soft)} .pm-i.danger{color:var(--p1)}
  .pm-i .i{width:16px;height:16px;color:var(--muted)}
  .pj-secnotes{font-size:13px;color:var(--muted);padding:2px 10px 8px 36px;white-space:normal}
  .mg-evs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:8px 0;font-size:13px}
  .mg-evs .lbl{display:inline-flex;align-items:center;gap:4px}
  .mg-ev{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:2px 4px 2px 10px;background:var(--surface);max-width:100%}
  .mg-ev-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
  [data-tl] .tl-bar{cursor:grab;touch-action:none} [data-tl] .tl-bar.dragging{cursor:grabbing;opacity:.85}
  [data-tl] .tl-rs{position:absolute;right:0;top:0;bottom:0;width:8px;cursor:ew-resize;border-radius:0 6px 6px 0}
  [data-tl] .tl-rs:hover{background:rgba(0,0,0,.15)}
  .tl-status{display:inline-flex;align-items:center;gap:6px} .tl-hint{font-size:12px}
  .sp-sess{font-size:10px;margin-left:2px;opacity:.8}
  .mg-cb{margin-bottom:14px;display:flex;flex-direction:column;gap:8px}
  .mg-cb-h{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline} .mg-cb-h .muted{font-size:12px}
  .mg-cb-tools{margin:0}
  .chip.excl{text-decoration:line-through;opacity:.75}
  .mg-fstar{position:absolute;top:6px;right:6px;color:var(--accent);display:flex} .mg-fstar .i{width:14px;height:14px}
  .kcard{position:relative}
  .md-task{margin:0 6px 0 0;vertical-align:-2px}
  .mg-patt{display:flex;flex-direction:column;gap:6px;margin-top:10px}
  .search-sub{align-items:center;justify-content:space-between}
  .palette-seg{display:inline-flex;flex-wrap:wrap;max-width:100%;height:auto} .palette-seg button{white-space:nowrap}
  .linkish{background:none;border:0;padding:0;text-align:left;color:var(--fg);cursor:pointer}
  :root[data-palette="nord"]{--bg:#2E3440;--surface:#3B4252;--surface-2:#434C5E;--line:#4C566A;--fg:#ECEFF4;--muted:#AEB7C6;--accent:#88C0D0;--accent-ink:#2E3440;--accent-soft:#3F5361;--p1:#BF616A;--p2:#D08770;--p3:#81A1C1;--p4:#7B8494;--warn:#D08770;--ok:#A3BE8C;color-scheme:dark}
  :root[data-palette="dracula"]{--bg:#21222C;--surface:#282A36;--surface-2:#343746;--line:#44475A;--fg:#F8F8F2;--muted:#B0B4CF;--accent:#BD93F9;--accent-ink:#21222C;--accent-soft:#3D3656;--p1:#FF5555;--p2:#FFB86C;--p3:#8BE9FD;--p4:#7E83A3;--warn:#FFB86C;--ok:#50FA7B;color-scheme:dark}
  :root[data-palette="gruvbox"]{--bg:#1D2021;--surface:#282828;--surface-2:#32302F;--line:#504945;--fg:#EBDBB2;--muted:#BDAE93;--accent:#B8BB26;--accent-ink:#1D2021;--accent-soft:#3A3D1E;--p1:#FB4934;--p2:#FE8019;--p3:#83A598;--p4:#928374;--warn:#FE8019;--ok:#B8BB26;color-scheme:dark}
  :root[data-palette="oled"]{--bg:#000000;--surface:#0A0A0A;--surface-2:#141414;--line:#262626;--fg:#EDEDED;--muted:#A0A0A0;--accent:#72C2A0;--accent-ink:#000000;--accent-soft:#12261D;--p1:#F2695E;--p2:#F0A43F;--p3:#6E9EEB;--p4:#808080;--warn:#E58A5F;--ok:#6CC08F;color-scheme:dark}
  :root[data-palette="sepia"]{--bg:#F4ECD8;--surface:#FBF6EA;--surface-2:#EADFC6;--line:#D9CBAA;--fg:#3B2F21;--muted:#6E5D47;--accent:#8A5A2B;--accent-ink:#FFFFFF;--accent-soft:#EBDCC0;--p1:#B23A2E;--p2:#B5651D;--p3:#3F6496;--p4:#8C7F6B;--warn:#A8501F;--ok:#4D7A3A;color-scheme:light}
  :root[data-palette="eink"]{--bg:#FFFFFF;--surface:#FFFFFF;--surface-2:#F2F2F2;--line:#000000;--fg:#000000;--muted:#333333;--accent:#000000;--accent-ink:#FFFFFF;--accent-soft:#E6E6E6;--p1:#000000;--p2:#222222;--p3:#444444;--p4:#666666;--warn:#000000;--ok:#000000;--shadow:none;color-scheme:light}
  :root[data-palette="eink"] *{transition:none!important;animation:none!important}
  `);
  // This file loads after main.js, whose first render may already have run: render again with the hooks above in place.
  headKey = null; if (typeof scheduleRender === "function") scheduleRender();
})();
