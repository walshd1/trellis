/* Settings → Data → Automatic backups (prefix io, part of ImportUI): the section's HTML, its buttons
 * (ACT io-bk-folder, io-bk-folder-perm, io-bk-folder-off, io-bk-set, io-bk-now, io-bk-dl, io-bk-del, io-bk-restore) and
 * restoring a backup. The schedule, the backup store and the folder copies stay at start-up in js/io/backups.js, which
 * shares them through Lazy.ctx("io-backup"). Loads lazily: the Lazy group "io-backup" (js/io/backups.js), when Settings first draws
 * the section or one of its actions runs. Tests: test/io-extra.smoke.js, test/workspaces-scope.smoke.js,
 * test/save-errors.smoke.js SE-05, SE-06, test/atrest.smoke.js. */
"use strict";
(function () {
  const W = ImportUI;
  const { IT, deliver, everyWs, lpOk, pl, refresh, stamp } = W._h;
  const C = Lazy.ctx("io-backup"); // js/io/backups.js
  const { bkCfg, bkSet, bkAll, bkDel, metaGet, metaPut, metaDel, loadList, runBackup, plainData, rotate, fsOK } = C;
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
    const prev = clone((d => ({ tasks: d.tasks, projects: d.projects, settings: d.settings }))(everyWs()));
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
    persistSettings(); try { invalidateHeader(); } catch (e) { /* not drawn yet: the next redraw has it */ } if (S.sel) S.sel.clear(); scheduleRender();
  }

  C["io-backup"] = () => {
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
  };

  addStyle(`
  .io-folder{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}
  .io-bks{display:flex;flex-direction:column;gap:6px}
  .io-bk{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface);flex-wrap:wrap}
  .io-bk-t{display:flex;flex-direction:column;min-width:0}
  .io-bk-t .muted{font-size:12px}
  `);
})();
