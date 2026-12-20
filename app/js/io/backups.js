/* Automatic backups (prefix io, strings io.*; part of ImportUI): on a schedule (Settings → Data → Automatic backups: on by default,
 * daily, keep 7) a JSON backup of every workspace goes into IndexedDB ("trellis-autobackup-v1"; memory where it is missing) and, when
 * a folder is chosen (File System Access API), into that folder too; unchanged data is not backed up twice (TrellisSyncMerge.fnv),
 * and old backups rotate out (rotate below). A backup can be downloaded or restored (Importers.backup, which loads the Lazy group
 * "importers" first, so backups work with that feature off). The schedule runs at start-up and on visibility changes, so this file
 * stays eager. Registers: ACT io-bk-now, -set, -dl, -del, -restore, -folder, -folder-off, -folder-perm; SETTINGS_SECTIONS.
 * Node: requiring this file gives the pure schedule {EVERY_MS, backupDue, rotate}. Tests: test/io-extra.smoke.js,
 * test/workspaces-scope.smoke.js, test/io-extra.test.js IO-U14, test/save-errors.smoke.js SE-05, SE-06. */
"use strict";
(function (P) {
  if (typeof window === "undefined") { module.exports = P; return; }
  if (!window.ImportUI) return;
  const W = ImportUI;
  const { backupDue, rotate } = P;
  const fnv = TrellisSyncMerge.fnv; // lib/sync-merge.js
  const { IT, deliver, everyWs, lpOk, pl, refresh, spx, stamp } = W._h;
  /* ---------- automatic backups (IndexedDB, rotating; optional folder in browsers with the File System Access API) ---------- */
  const BK_DEF = { on: true, every: "day", keep: 7 };
  const bkCfg = () => Object.assign({}, BK_DEF, (lpOk && lpGet("ioBackup", null)) || {});
  const bkSet = patch => { if (lpOk) lpSet("ioBackup", Object.assign(bkCfg(), patch)); };
  let dbP = null, mem = [];
  /** Open the backups database "trellis-autobackup-v1" once (stores "snaps" and "meta"); resolves null where IndexedDB fails, so backups stay in memory. */
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(res => {
      try {
        const rq = indexedDB.open("trellis-autobackup-v1", 1);
        rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains("snaps")) d.createObjectStore("snaps", { keyPath: "id" }); if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta", { keyPath: "id" }); };
        rq.onsuccess = () => { W.idb = true; res(rq.result); }; rq.onerror = () => { W.idb = false; res(null); }; rq.onblocked = () => { W.idb = false; res(null); };
      } catch (e) { W.idb = false; res(null); }
    });
    return dbP;
  }
  /** Run fn on store in a transaction of mode. → Promise of the request's result once the transaction completes */
  const tx = (d, store, mode, fn) => new Promise((res, rej) => { const t = d.transaction(store, mode); const st = t.objectStore(store); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  /** Every stored backup, newest first. */
  async function bkAll() { const d = await db(); if (!d) return mem.slice(); const rows = await tx(d, "snaps", "readonly", s => s.getAll()); return (rows || []).sort((a, b) => b.at - a.at); }
  /** Store (or replace) a backup row. */
  async function bkPut(r) { const d = await db(); if (!d) { mem = mem.filter(x => x.id !== r.id).concat(r); return; } await tx(d, "snaps", "readwrite", s => s.put(r)); }
  /** Delete a backup row by id. */
  async function bkDel(id) { const d = await db(); if (!d) { mem = mem.filter(x => x.id !== id); return; } await tx(d, "snaps", "readwrite", s => s.delete(id)); }
  async function metaGet(id) { const d = await db(); if (!d) return null; return tx(d, "meta", "readonly", s => s.get(id)); }
  async function metaPut(v) { const d = await db(); if (d) await tx(d, "meta", "readwrite", s => s.put(v)); }
  async function metaDel(id) { const d = await db(); if (d) await tx(d, "meta", "readwrite", s => s.delete(id)); }
  /** Refresh W.list (id, time, label, counts and size of each backup) for Settings and tests. → the list */
  async function loadList() { const rows = await bkAll(); W.list = rows.map(r => ({ id: r.id, at: r.at, label: r.label, counts: r.counts, size: r.size })); return W.list; }
  const payload = () => { const d = spx(everyWs()); return JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }); }; // every workspace
  let busy = null;
  /* Encryption at rest (js/security/atrest.js): while it is on, a stored backup's data is sealed under the data key
     ("bk|<id>"); the folder copy and downloads are the plain JSON. */
  const atRest = TrellisStorage.atRest; // the open encryption at rest, or null (js/core/storage.js)
  /** A stored backup's JSON text (opened when it was sealed). → Promise<string> */
  const plainData = r => (window.TrellisAtRest ? TrellisAtRest.openText("bk|" + r.id, r.data) : Promise.resolve(r.data));
  /** Make a backup now unless nothing changed since the last one (one run at a time), rotate old ones out and copy it to the folder. → the row or null */
  async function runBackup(reason) {
    if (busy) return busy;
    busy = (async () => {
      const c = bkCfg(); const rows = await bkAll();
      const data = payload(); const hash = fnv(JSON.stringify([S.tasks, S.projects, S.settings.areas || []])); // settings hold volatile bookkeeping (digestFired…)
      if (reason !== "manual" && rows[0] && rows[0].hash === hash) { if (lpOk) lpSet("ioBackupAt", Date.now()); return null; }
      const r = { id: newId(), at: Date.now(), label: reason === "manual" ? "manual" : "auto", hash, size: data.length, data,
        counts: (d => ({ tasks: d.tasks.filter(t => !t.deletedAt).length, projects: d.projects.filter(p => !p.deletedAt).length }))(everyWs()) };
      await bkPut(atRest() ? Object.assign({}, r, { data: await atRest().sealText("bk|" + r.id, data) }) : r);
      const { drop } = rotate(rows.concat(r), c.keep); for (const x of drop) await bkDel(x.id);
      if (lpOk) lpSet("ioBackupAt", r.at); W.backups++;
      await toFolder(r, c).catch(e => { W.folderMsg = String((e && e.message) || e); });
      await loadList(); refresh();
      return r;
    })();
    // a failed automatic run is counted and reported here, once, however many triggers wait for it (W.bkFails)
    try { const r = await busy; W.bkFails = 0; return r; } catch (e) { if (reason !== "manual") { W.bkFails = (W.bkFails || 0) + 1; reportSaveError(e, "backup", 1); } throw e; } finally { busy = null; }
  }
  /** Run a backup when one is due (on, not in the sandbox, the interval passed since the last). → Promise */
  async function checkDue() {
    if (typeof S === "undefined" || !S.ready || window.W5B_SANDBOX) return null; const c = bkCfg(); if (!c.on) return null; // no backups of the sandbox (js/core/sandbox.js)
    const last = (lpOk && lpGet("ioBackupAt", 0)) || 0;
    if (!backupDue(last, c.every, Date.now())) return null;
    return runBackup("auto");
  }
  W.runBackup = runBackup; W.checkDue = checkDue; W.loadList = loadList;
  /* Folder copies: Chromium browsers and the installed PWA can write into a folder the person picks (File System Access API). */
  const fsOK = () => typeof window.showDirectoryPicker === "function";
  /** Copy a backup into the chosen folder (needs read-write permission; a refusal is shown in Settings) and rotate the folder's files. */
  async function toFolder(r, c) {
    const h = W.folder || (await metaGet("folder") || {}).handle; if (!h) return; W.folder = h;
    if (h.queryPermission && (await h.queryPermission({ mode: "readwrite" })) !== "granted") { W.folderMsg = IT("fdPerm", "Allow access to the folder again to keep saving copies there."); return; }
    const name = `trellis-autobackup-${stamp(new Date(r.at))}.json`;
    const fh = await h.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(r.data); await w.close();
    const names = []; for await (const [n] of h.entries()) if (/^trellis-autobackup-.*\.json$/.test(n)) names.push(n);
    names.sort().reverse().slice(c.keep).forEach(n => h.removeEntry(n).catch(() => {}));
    W.folderMsg = IT("fdSaved", "Last copy saved to the folder as {name}", { name });
  }
  ACT["io-bk-folder"] = async () => {
    try { const h = await window.showDirectoryPicker({ id: "trellis-backups", mode: "readwrite" }); W.folder = h; await metaPut({ id: "folder", handle: h }); W.folderMsg = ""; await runBackup("manual"); }
    catch (e) { if (!e || e.name !== "AbortError") { W.folderMsg = IT("fdFail", "Couldn't use that folder: {msg}", { msg: (e && e.message) || String(e) }); refresh(); } }
  };
  ACT["io-bk-folder-perm"] = async () => { const h = W.folder || (await metaGet("folder") || {}).handle; if (h && h.requestPermission && (await h.requestPermission({ mode: "readwrite" })) === "granted") { W.folderMsg = ""; await runBackup("manual"); } };
  ACT["io-bk-folder-off"] = async () => { W.folder = null; W.folderMsg = ""; await metaDel("folder"); refresh(); };
  ACT["io-bk-set"] = el => { const k = el.dataset.k; bkSet({ [k]: k === "on" ? el.checked : k === "keep" ? +el.value : el.value }); if (k === "keep") prune().catch(() => {}); refresh(); };
  async function prune() { const { drop } = rotate(await bkAll(), bkCfg().keep); for (const x of drop) await bkDel(x.id); await loadList(); refresh(); }
  ACT["io-bk-now"] = async () => { await runBackup("manual"); toast(IT("bkMade", "Backup saved on this device")); };
  ACT["io-bk-dl"] = async el => { const r = (await bkAll()).find(x => x.id === el.dataset.v); if (r) deliver(`trellis-backup-${stamp(new Date(r.at))}.json`, await plainData(r), "application/json"); };
  ACT["io-bk-del"] = async el => { await bkDel(el.dataset.v); await loadList(); refresh(); };
  ACT["io-bk-restore"] = el => twoClick(el, IT("bkConfirm", "Confirm: replace current data"), async () => {
    const r = (await bkAll()).find(x => x.id === el.dataset.v); if (!r) return;
    await Lazy.use("importers"); // Importers.backup (js/io/importers.js), loaded with the feature off too
    const v = Importers.backup(await plainData(r)); if (!v.ok) return toast(v.error);
    if (typeof recoverySnapshot === "function") recoverySnapshot("Before restoring a backup");
    const prev = JSON.parse(JSON.stringify((d => ({ tasks: d.tasks, projects: d.projects, settings: d.settings }))(everyWs())));
    replaceAll(v.data);
    toast(IT("bkRestored", "Restored the backup from {when}", { when: new Date(r.at).toLocaleString() }), () => replaceAll(prev));
    refresh();
  });
  function replaceAll(d) { return Store.withOrigin("restore", () => replaceAllNow(d)); } // js/core/store.js origin
  /** Restore: replace the open workspaces' data with a backup's, keeping other workspaces' records, then save and redraw. */
  function replaceAllNow(d) {
    const byId = l => { const o = {}; (l || []).forEach(x => { o[x.id] = x; }); return o; };
    const keep = typeof keepOtherWorkspaces === "function" ? keepOtherWorkspaces : (n, x) => x; const recs = typeof ownRecords === "function" ? ownRecords : c => Object.values(c);
    const tasks = keep("tasks", byId(d.tasks)), projects = keep("projects", byId(d.projects));
    recs(S.tasks).forEach(t => { if (!tasks[t.id]) persistTask(t, true); }); // every workspace: a full backup replaces them all
    recs(S.projects).forEach(p => { if (!projects[p.id]) persistProject(p, true); });
    const settings = keep("settings", Object.assign(defaultSettings(), d.settings || S.settings)); if (Array.isArray(d.areas)) settings.areas = d.areas;
    Store.replaceAll({ tasks, projects, settings });
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    if (typeof migrateIfNeeded === "function") migrateIfNeeded();
    persistSettings(); try { invalidateHeader(); } catch (e) {} if (S.sel) S.sel.clear(); scheduleRender();
  }
  // a failed automatic backup is counted (W.bkFails, reset by the next backup) and reported quietly by runBackup; the
  // section says so after the second failure in a row
  const bkErr = () => refresh();
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(() => { checkDue().catch(bkErr); });
  setInterval(() => { checkDue().catch(bkErr); }, 10 * 60e3);
  (function boot(n) { if (typeof S !== "undefined" && S.ready) { loadList().then(() => { refresh(); return checkDue(); }).catch(bkErr); metaGet("folder").then(m => { if (m && m.handle) { W.folder = m.handle; refresh(); } }).catch(() => {}); } else if (n < 120) setTimeout(() => boot(n + 1), 250); })(0);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkDue().catch(bkErr); });

  SETTINGS_SECTIONS.push({ id: "io-backup", title: () => IT("bkTitle", "Automatic backups"), html: () => {
    const c = bkCfg(); const last = (lpOk && lpGet("ioBackupAt", 0)) || 0;
    const EV = [["hour", IT("evHour", "Every hour")], ["6h", IT("ev6h", "Every 6 hours")], ["day", IT("evDay", "Daily")], ["week", IT("evWeek", "Weekly")]];
    const rows = W.list.map(r => `<div class="io-bk"><div class="io-bk-t"><b>${esc(r.label === "manual" ? IT("bkManual", "Manual backup") : IT("bkAuto", "Automatic backup"))}</b><span class="muted">${esc(new Date(r.at).toLocaleString())} · ${esc(pl(r.counts.tasks, IT("task1", "task"), IT("taskN", "tasks")))}, ${esc(pl(r.counts.projects, IT("proj1", "project"), IT("projN", "projects")))} · ${Math.max(1, Math.round(r.size / 1024))} KB</span></div><span class="hstack"><button type="button" class="btn sm" data-act="io-bk-restore" data-v="${esc(r.id)}">${ic("history")}${esc(IT("bkRestore", "Restore"))}</button><button type="button" class="btn sm" data-act="io-bk-dl" data-v="${esc(r.id)}">${esc(IT("bkDl", "Download"))}</button><button type="button" class="icon-btn sm" data-act="io-bk-del" data-v="${esc(r.id)}" aria-label="${esc(IT("bkDel", "Delete backup"))}" title="${esc(IT("bkDel", "Delete backup"))}">${ic("x")}</button></span></div>`).join("");
    return `<p class="muted io-small">${esc(IT("bkSub", "Trellis saves a full copy of your tasks, projects and settings on this device on a schedule, like Todoist's daily backups, and keeps the newest ones. Restore one here, or download it and use Restore from backup on any device."))}</p>
    <label class="switch"><input type="checkbox" data-act-change="io-bk-set" data-k="on" ${c.on ? "checked" : ""}><span>${esc(IT("bkOn", "Back up automatically"))}</span></label>
    <div class="io-grid"><label class="io-field">${esc(IT("bkEvery", "How often"))}<select class="ctl" data-act-change="io-bk-set" data-k="every">${EV.map(([v, l]) => `<option value="${v}" ${c.every === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="io-field">${esc(IT("bkKeep", "Keep"))}<select class="ctl" data-act-change="io-bk-set" data-k="keep">${[3, 5, 7, 14, 30].map(n => `<option value="${n}" ${+c.keep === n ? "selected" : ""}>${esc(IT("bkKeepN", "{n} backups", { n }))}</option>`).join("")}</select></label></div>
    ${fsOK() ? `<div class="io-folder">${W.folder ? `<span>${esc(IT("fdUsing", "Also saving copies to the folder “{name}”.", { name: W.folder.name || "" }))}</span><button type="button" class="btn sm" data-act="io-bk-folder-perm">${esc(IT("fdAllow", "Allow access"))}</button><button type="button" class="btn sm" data-act="io-bk-folder-off">${esc(IT("fdOff", "Stop"))}</button>` : `<button type="button" class="btn sm" data-act="io-bk-folder">${ic("archive")}${esc(IT("fdPick", "Also save copies to a folder…"))}</button>`}${W.folderMsg ? `<span class="muted io-small">${esc(W.folderMsg)}</span>` : ""}</div>` : ""}
    ${W.bkFails > 1 ? `<p class="io-small" role="alert">${esc(IT("bkFailing", "Automatic backups keep failing. Check the free storage on this device, then use Back up now."))}</p>` : ""}
    <div class="io-bks">${rows || `<p class="muted" style="margin:0">${esc(IT("bkNone", "No backups yet."))}</p>`}</div>
    <div class="fl-inline"><button type="button" class="btn sm" data-act="io-bk-now">${ic("archive")}${esc(IT("bkNow", "Back up now"))}</button><span class="muted io-small">${esc(last ? IT("bkLast", "Last checked {when}", { when: new Date(last).toLocaleString() }) : "")}${W.idb === false ? " " + esc(IT("bkMem", "This browser blocks local databases, so backups last only until the page is closed.")) : ""}</span></div>`;
  } });

  addStyle(`
  .io-folder{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}
  .io-bks{display:flex;flex-direction:column;gap:6px}
  .io-bk{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface);flex-wrap:wrap}
  .io-bk-t{display:flex;flex-direction:column;min-width:0}
  .io-bk-t .muted{font-size:12px}
  `);
})((() => {
  /* ---------- the schedule (pure; Node) ---------- */
  const EVERY_MS = { hour: 3600e3, "6h": 6 * 3600e3, day: 86400e3, week: 7 * 86400e3 };
  /** Whether a backup is due: none yet, or the interval (every: hour, 6h, day, week; default day) has passed, less a minute. */
  const backupDue = (lastAt, every, now) => !lastAt || (now - lastAt) >= (EVERY_MS[every] || EVERY_MS.day) - 60e3;
  /** Keep the newest `keep` items (by .at); returns {keep: [...newest first], drop: [...]}. */
  function rotate(list, keep) { const s = (list || []).slice().sort((a, b) => b.at - a.at); const k = Math.max(1, keep | 0 || 7); return { keep: s.slice(0, k), drop: s.slice(k) }; }
  return { EVERY_MS, backupDue, rotate };
})());
