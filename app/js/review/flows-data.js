/* Settings → Data's export, restore and import plans, prefix fl: the JSON backup and the Mindwtr CSV export (a download, else a
   copy box), restore from a backup (replace or merge, a restored record wins over deletes made elsewhere, undo), and the
   Todoist, TickTick, Mindwtr, Getting Things Done and generic CSV imports (a plan to review, then apply, then undo).
   Loads lazily (lazy, loaded by js/review/flows.js Lazy.group("flowsdata")), not at start-up: the first time a Data button
   runs (js/review/flows.js run() loads the group, then runs the handler) or when the browser is idle. The parsers are
   js/io/importers.js (the "importers" Lazy group, Lazy.use).
   Uses Flows (DO, b, mShow, plural, uniq, T0, isSettingsRoute, modalKind). Registers: DO copy-export, export-json,
   export-mwcsv, restore-file, back-settings, restore-replace, restore-merge, restore-undo, imp-todoist, imp-ticktick,
   imp-mindwtr, imp-dgt, imp-apply, imp-undo, imp-generic, csv-map, csv-skip, csv-fmt, csv-next. Writes: every record
   (Store.withOrigin "restore"). Stored: meta tombstones. Strings: plx.*, w11x.*, I7 source strings.
   Markup is built with the html tag (js/core/html-tag.js).
   Tests: ui-flows.smoke.js, ai-writer.smoke.js, restore-pages.smoke.js, track-sync.smoke.js, io-more.smoke.js,
   workspaces-scope.smoke.js, features.smoke.js, html-tag.smoke.js (HT-37). */
"use strict";
(() => {
  const F = Flows; // the eager core, js/review/flows.js
  const { DO, T0, b, isSettingsRoute, mShow, modalKind, plural, uniq } = F;
  const { html, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const bH = rawOf(b); // b() (js/review/flows.js) returns a button's markup

  /* ---------- data: export / restore ---------- */
  const spx = d => (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(d) : d); // shared spaces only when chosen (js/spaces/spaces.js)
  /** The JSON backup of every workspace (shared spaces only when chosen): version, export time, tasks, projects, areas and
   * settings. */
  const exportObj = () => { const d = spx(allWorkspacesData()); return { version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }; }; // every workspace (js/projects/workspaces.js)
  /** Save an export: claude.ai's downloads capability, else (outside claude.ai: browser, PWA, apps, file://) a download link
   *  (saveDownload), else a box to copy the text from. A failed claude.ai save toasts; a failed link opens the copy box. */
  function deliver(filename, data, type) {
    const cap = !!(CAP.downloads && CAP.downloads.save);
    if (cap || !(window.claude && window.claude.use)) return void saveDownload(filename, data, type).then(ok => (ok ? toast(I7("t.Saved", "Saved {filename}", { filename })) : cap ? toast("The file wasn't saved.") : copyBox(filename, data)));
    copyBox(filename, data);
  }
  /** The copy box: the export's text to select and save by hand, where nothing can download. */
  function copyBox(filename, data) {
    mShow("export", String(html`<h2>${I7s("Copy your export")}</h2><p class="sub">${I7s("Downloads aren't available on this page, so copy the text below and save it as")} <span class="mono">${filename}</span>.</p>
      <textarea class="ctl mono" id="flExportText" readonly style="min-height:220px;font-size:12px">${data}</textarea>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">Close</button>${bH("copy-export", "Copy text", { cls: "primary", icon: "copy" })}</div>`));
  }
  /** Copy the copy box's text to the clipboard, else select it and say how to copy. */
  DO["copy-export"] = () => {
    const ta = $("#flExportText"); if (!ta) return;
    const fallback = () => { ta.focus(); ta.select(); toast("Text selected. Press Ctrl+C (or Cmd+C) to copy."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(() => toast("Copied"), fallback); else fallback();
  };
  DO["export-json"] = () => deliver(`trellis-backup-${T0()}.json`, JSON.stringify(exportObj(), null, 2), "application/json");
  /** Export every workspace's live tasks and projects as Mindwtr CSV (loads the importers group first). */
  DO["export-mwcsv"] = async () => {
    await Lazy.use("importers"); // Importers (js/io/importers.js)
    const d = spx(allWorkspacesData()); // every workspace
    const csv = Importers.toMindwtrCSV({ tasks: d.tasks.filter(t => !t.deletedAt), projects: d.projects.filter(p => !p.deletedAt), areas: d.areas || [] });
    deliver(`trellis-mindwtr-${T0()}.csv`, csv, "text/csv");
  };
  const FL = { snapshot: null, restore: null, plan: null, lastImport: null, csv: null };
  function replaceState(tasks, projects, settings) { return Store.withOrigin("restore", () => replaceStateNow(tasks, projects, settings)); } // js/core/store.js origin
  /** Replace all data with a backup's tasks, projects and settings (other workspaces' records kept): records the backup lacks are deleted, then everything is saved, migrated and drawn. */
  function replaceStateNow(tasks, projects, settings) {
    tasks = keepOtherWorkspaces("tasks", tasks); projects = keepOtherWorkspaces("projects", projects); settings = keepOtherWorkspaces("settings", settings);
    ownRecords(S.tasks).forEach(t => { if (!tasks[t.id]) persistTask(t, true); }); // every workspace: a full backup replaces them all
    ownRecords(S.projects).forEach(p => { if (!projects[p.id]) persistProject(p, true); });
    Store.replaceAll({ tasks, projects, settings });
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    if (typeof migrateIfNeeded === "function") migrateIfNeeded();
    persistSettings(); invalidateHeader(); scheduleRender();
  }
  const byId = list => { const o = {}; (list || []).forEach(x => { o[x.id] = x; }); return o; };
  /* A restore must win over deletes made elsewhere: a task or page purged on another device after the backup leaves a
     sync tombstone newer than the backup's copy, which would delete the restored record again at the next sync. Restored
     records get a fresh updatedAt (so they are the newest operation everywhere) and this device forgets its own
     tombstones for them. */
  function freshen(...maps) {
    const now = Date.now(); const ids = [];
    maps.forEach(m => Object.keys(m || {}).forEach(id => { const r = m[id]; if (r && typeof r === "object") { r.updatedAt = Math.max(now, Number(r.updatedAt) || 0); ids.push(id); } }));
    const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null; const tb = TS && TS.meta.get("tombstones", null);
    if (tb && ids.some(id => id in tb)) { const o = Object.assign({}, tb); ids.forEach(id => { delete o[id]; }); TS.meta.set("tombstones", o); }
  }
  /** Read a chosen backup file and show what restoring it would do (Replace or Merge, with its counts), or why it can't be
   * restored. */
  DO["restore-file"] = async (el) => {
    const f = el.files && el.files[0]; if (!f) return;
    const text = await f.text(); el.value = "";
    await Lazy.use("importers");
    // Warm the settings-file module (SettingsFile.restoreSafe: the policy for which backed-up settings this device keeps
    // its own value for) without blocking the modal below; restore-replace awaits it before applying that policy.
    lzJS("io/settings-file").catch(() => 0);
    const r = Importers.backup(text);
    if (!r.ok) { mShow("restore", String(html`<h2>${I7s("Can't restore this file")}</h2><p class="fl-err">${r.error}</p><p class="sub">${I7s("Your data hasn't changed.")}</p><div class="row-btns">${bH("back-settings", "Back to settings")}</div>`)); return; }
    FL.restore = r.data; const s = r.summary;
    mShow("restore", String(html`<h2>Restore from backup</h2><p class="sub">${f.name}${s.exportedAt ? ` · exported ${String(s.exportedAt).slice(0, 10)}` : ""}</p>
      <div class="fl-kpis"><div class="fl-kpi"><b>${s.tasks}</b><span>tasks (${s.doneTasks} done)</span></div><div class="fl-kpi"><b>${s.projects}</b><span>projects</span></div><div class="fl-kpi"><b>${s.areas}</b><span>areas</span></div><div class="fl-kpi" data-w11x="pages"><b>${s.pages || 0}</b><span>${typeof LX === "function" ? LX("w11x.restorePages", "pages") : "pages"}</span></div><div class="fl-kpi" data-w11x="notes"><b>${s.notes || 0}</b><span>${typeof LX === "function" ? LX("w11x.restoreNotes", "notes") : "notes"}</span></div></div>
      ${r.warnings.length ? html`<div class="fl-warn">Check before you continue<ul>${r.warnings.map(w => html`<li>${w}</li>`)}</ul></div>` : ""}
      <p class="sub" style="margin-top:12px"><b>Replace</b> swaps everything on this page for the backup. <b>Merge</b> adds what's missing and keeps the newer copy of anything in both. Either way you can undo right after.</p>
      <div class="row-btns">${bH("back-settings", "Cancel")}${bH("restore-merge", "Merge")}${bH("restore-replace", "Replace my data", { cls: "primary" })}</div>`));
  };
  DO["back-settings"] = () => { closeModal(); if (!isSettingsRoute()) go("settings/data"); };
  /** After a restore: a toast with Undo and a dialog that offers Undo restore. */
  function afterRestore(msg) {
    toast(msg, () => DO["restore-undo"]());
    mShow("restore", String(html`<h2>${msg}</h2><p class="sub">${I7s("Not what you expected? Undo puts your previous data back.")}</p><div class="row-btns">${bH("restore-undo", "Undo restore", { icon: "history" })}<button type="button" class="btn primary" data-act="close-modal">Done</button></div>`));
  }
  /** Restore by replacing: a recovery snapshot first, then the backup's tasks, projects, settings and pages exactly, restored
   * records freshened so purges made elsewhere don't delete them again; undo from the toast. */
  DO["restore-replace"] = async () => {
    const d = FL.restore; if (!d) return;
    await lzJS("io/settings-file").catch(() => 0); // SettingsFile.restoreSafe (warmed in restore-file); await so it is loaded before use
    if (typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before restore (replace)"));
    FL.snapshot = clone(Store.snapshot()); // every workspace (js/core/store.js)
    // Restore keeps the backup's library content and preferences, but for the active settings keys (sync, AI,
    // integrations, custom CSS, plug-in list) it keeps THIS device's value rather than the file's — the same policy the
    // Import-settings path uses (SettingsFile.restoreSafe). If the module did not load, keep this device's settings.
    const safe = SettingsFile && SettingsFile.restoreSafe; // a start-up global; its module awaited above
    const incoming = d.settings ? (safe ? SettingsFile.restoreSafe(d.settings, S.settings) : clone(S.settings)) : clone(S.settings);
    const settings = Object.assign(defaultSettings(), incoming);
    if (Array.isArray(d.areas)) settings.areas = d.areas.filter(a => !a.deletedAt);
    // Document pages (js/notes/pages-store.js) live in S.pages; backups carry them as settings.pages. Replace must put the
    // backup's pages back exactly — the one-time migration would keep newer local copies and skip purged pages.
    const bPages = settings.pages && typeof settings.pages === "object" && window.PagesStore && PagesStore.replacePages ? clone(settings.pages) : null;
    if (bPages) settings.pages = {};
    const rTasks = byId(clone(d.tasks)), rProjects = byId(clone(d.projects || []));
    freshen(rTasks, rProjects, bPages);
    replaceState(rTasks, rProjects, settings);
    if (bPages) PagesStore.replacePages(bPages);
    afterRestore(`Restored ${plural(d.tasks.filter(t => !t.deletedAt).length, "task")} from the backup`);
  };
  /** Restore by merging: a recovery snapshot first, then the backup merged into today's data record by record (newer wins),
   * pages included; undo from the toast. */
  DO["restore-merge"] = () => {
    const d = FL.restore; if (!d) return;
    if (typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before restore (merge)"));
    FL.snapshot = clone(Store.snapshot()); // every workspace (js/core/store.js)
    const r = Importers.mergeBackupWithStats(clone(exportObj()), clone(Object.assign({}, d, { settings: undefined })));
    const settings = clone(S.settings); if (Array.isArray(r.data.areas)) settings.areas = r.data.areas;
    replaceState(byId(r.data.tasks), byId(r.data.projects || []), settings);
    // Document pages (slip-box notes included) travel as settings.pages (S.pages since wave 9): merged page by page, newer copy wins
    const bp = d.settings && d.settings.pages && typeof d.settings.pages === "object" && !Array.isArray(d.settings.pages) ? d.settings.pages : Array.isArray(d.pages) ? byId(d.pages) : null;
    const ps = bp && window.PagesStore && PagesStore.mergePages ? PagesStore.mergePages(clone(bp)) : { added: 0, updated: 0 };
    afterRestore(`Merged: ${r.stats.added + ps.added} added, ${r.stats.updated + ps.updated} updated`);
  };
  /** Undo the last restore: put the snapshot taken before it back (pages too), freshened so it wins over the restore's
   * tombstones at the next sync. */
  DO["restore-undo"] = () => {
    const s = FL.snapshot; if (!s) return;
    FL.snapshot = null;
    freshen(s.tasks, s.projects, s.pages); // records the restore removed left tombstones; the undone state must win over them at the next sync
    replaceState(s.tasks, s.projects, s.settings);
    if (s.pages && window.PagesStore && PagesStore.replacePages) PagesStore.replacePages(s.pages); // undo puts document pages back too
    toast("Your previous data is back."); if (modalKind() === "restore") closeModal();
  };

  /* ---------- imports ---------- */
  // ZIP backups (Todoist, TickTick, DGT GTD) are unpacked in the browser (js/io/zip.js); each CSV/JSON entry becomes a file.
  /** Read the chosen import files as text (a ZIP's text files unpacked, with an error entry when it can't be read) after a
   * recovery snapshot. → [{name, text, zipError?}] */
  const readFiles = async el => {
    const fs = [...(el.files || [])]; const out = []; el.value = "";
    for (const f of fs) {
      if (/\.zip$/i.test(f.name) && typeof Zip !== "undefined") { try { const inner = await Zip.textFiles(f); out.push(...(inner.length ? inner : [{ name: f.name, text: "", zipError: I7s("That ZIP file has no CSV or JSON files inside.") }])); } catch (e) { out.push({ name: f.name, text: "", zipError: String((e && e.message) || e) }); } }
      else { try { out.push({ name: f.name, text: /\.zip$/i.test(f.name) ? "" : await TrellisInbound.fileText("import", f) }); } catch (e) { out.push({ name: String(f.name).slice(0, 200), text: "", zipError: e.message }); } } // inbound boundary (lib/inbound.js): size, name, no binary
    }
    if (out.length && typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before import"));
    return out;
  };
  const zipErr = files => (files.find(f => f.zipError) || {}).zipError;
  const pickFile = (files, re) => files.find(f => re.test(f.name) && !f.zipError) || files[0];
  /** Import Todoist CSV files (or a ZIP of them): build the plan and show it to review. */
  DO["imp-todoist"] = async (el) => {
    const files = await readFiles(el); if (!files.length) return;
    const zerr = zipErr(files); const ok = files.filter(f => !f.zipError);
    if (!ok.length && zerr) return planError("Todoist", zerr);
    await Lazy.use("importers");
    const plan = Importers.todoist(ok, { now: new Date() });
    if (zerr) plan.warnings.unshift(zerr);
    showPlan(plan, "Todoist");
  };
  /** Import a TickTick CSV backup: build the plan and show it to review. */
  DO["imp-ticktick"] = async (el) => {
    const f = pickFile(await readFiles(el), /\.csv$/i); if (!f) return;
    if (f.zipError) return planError("TickTick", f.zipError);
    await Lazy.use("importers");
    const plan = Importers.ticktick(f.text, { now: new Date() });
    if (plan.error) return planError("TickTick", plan.error);
    showPlan(plan, "TickTick");
  };
  /** Import a Mindwtr CSV, skipping tasks already imported in any workspace (by id or fingerprint): build the plan and show it
   * to review. */
  DO["imp-mindwtr"] = async (el) => {
    const [f] = await readFiles(el); if (!f) return;
    const existingIds = new Set(), existingFingerprints = new Set();
    allWorkspacesData().tasks.forEach(t => { if (!t.importId) return; /* dedupe across every workspace */ (t.importIdKind === "fingerprint" ? existingFingerprints : existingIds).add(t.importId); });
    await Lazy.use("importers");
    const plan = Importers.mindwtrCSV(f.text, { existingIds, existingFingerprints, fileName: f.name });
    if (plan.error) return planError("Mindwtr CSV", plan.error);
    showPlan(plan, "Mindwtr CSV");
  };
  /** Import a DGT GTD JSON export, skipping tasks already imported: build the plan and show it to review. */
  DO["imp-dgt"] = async (el) => {
    const f = pickFile(await readFiles(el), /\.json$/i); if (!f) return;
    if (f.zipError) return planError("DGT GTD", f.zipError);
    const existingIds = new Set(allWorkspacesData().tasks.filter(t => t.importIdKind === "dgt" && t.importId).map(t => t.importId));
    await Lazy.use("importers");
    const plan = Importers.dgtGTD(f.text, { existingIds });
    if (plan.error) return planError("DGT GTD", plan.error);
    showPlan(plan, "DGT GTD");
  };
  /** Show why an import can't run (nothing imported). */
  function planError(src, msg) { mShow("import", String(html`<h2>Can't import from ${src}</h2><p class="fl-err">${msg}</p><p class="sub">Nothing was imported.</p><div class="row-btns">${bH("back-settings", "Back to settings")}</div>`), { wide: true }); }
  /** Show an import plan for review: counts, a sample of tasks with their projects, warnings, and Import / Cancel. */
  function showPlan(plan, src) {
    FL.plan = { plan, src };
    const c = plan.counts || {};
    const pname = {}; (plan.projects || []).forEach(p => { pname[p.key] = p.name; });
    const sample = (plan.tasks || []).slice(0, 10);
    mShow("import", String(html`<h2>Import from ${src}</h2><p class="sub">${I7s("Check the preview. Nothing is added until you confirm.")}</p>
      <div class="fl-kpis"><div class="fl-kpi"><b>${c.tasks || 0}</b><span>tasks</span></div><div class="fl-kpi"><b>${c.projects || 0}</b><span>projects</span></div>${c.sections ? html`<div class="fl-kpi"><b>${c.sections}</b><span>sections</span></div>` : ""}${c.areas ? html`<div class="fl-kpi"><b>${c.areas}</b><span>areas</span></div>` : ""}${c.steps ? html`<div class="fl-kpi"><b>${c.steps}</b><span>checklist items</span></div>` : ""}</div>
      ${(plan.warnings || []).length ? html`<div class="fl-warn">${plural(plan.warnings.length, "warning")}<ul>${plan.warnings.map(w => html`<li>${w}</li>`)}</ul></div>` : ""}
      ${sample.length ? html`<div class="fl-scroll" style="margin-top:12px"><table class="fl-table"><thead><tr><th>Title</th><th>Project</th><th>Status</th><th>Due</th><th>Tags</th></tr></thead><tbody>${sample.map(t => html`<tr><td>${t.title}</td><td>${pname[t.projectKey] || ""}</td><td>${STATUS[t.status] || t.status}</td><td>${t.due || ""}</td><td>${(t.tags || []).join(", ")}</td></tr>`)}</tbody></table></div>${(plan.tasks || []).length > sample.length ? html`<p class="muted" style="font-size:12px">and ${plan.tasks.length - sample.length} more</p>` : ""}` : html`<p class="muted">${I7s("No tasks found to import.")}</p>`}
      <div class="row-btns">${bH("back-settings", "Cancel")}${bH("imp-apply", `Import ${plural(c.tasks || 0, "task")}`, { cls: "primary", disabled: !(c.tasks || 0) })}</div>`), { wide: true });
  }
  /** Turn an importer plan into real projects/tasks. Returns created ids for undo. */
  function applyPlan(plan) {
    const made = { tasks: [], projects: [], areas: [] };
    const areaId = {}, projId = {}, secId = {}, taskId = {};
    S.settings.areas = S.settings.areas || [];
    (plan.areas || []).forEach(a => {
      let ex = visibleAreas().find(x => x.name.toLowerCase() === String(a.name).toLowerCase());
      if (!ex) { ex = { id: newId(), name: a.name, color: PALETTE[visibleAreas().length % PALETTE.length] }; S.settings.areas.push(ex); made.areas.push(ex.id); }
      areaId[a.key] = ex.id;
    });
    if (made.areas.length) saveSettings();
    const names = new Set(Object.values(S.projects).filter(p => !p.deletedAt).map(p => p.name.toLowerCase()));
    (plan.projects || []).forEach(pr => {
      let name = pr.name || "Imported";
      if (names.has(name.toLowerCase())) name += " (Imported)";
      names.add(name.toLowerCase());
      const sections = (pr.sections || []).map(s => { const id = newId(); secId[s.key] = id; return { id, title: s.title, flow: "parallel" }; });
      const p = createProject({ name, areaId: areaId[pr.areaKey] || null, sections, status: ["active", "someday", "waiting", "archived"].includes(pr.status) ? pr.status : "active" });
      projId[pr.key] = p.id; made.projects.push(p.id);
    });
    const batch = newId();
    (plan.tasks || []).forEach(pt => {
      const f = clone(pt);
      ["key", "projectKey", "sectionKey", "areaKey", "parentKey"].forEach(k => delete f[k]);
      f.projectId = projId[pt.projectKey] || null;
      f.sectionId = secId[pt.sectionKey] || null;
      f.areaId = f.projectId ? null : (areaId[pt.areaKey] || null);
      f.steps = (pt.steps || []).map(s => ({ id: newId(), text: s.text, done: !!s.done }));
      f.reminders = (pt.reminders || []).map(r => Object.assign({}, r, { id: newId() }));
      f.contexts = uniq((pt.contexts || []).map(ensureContext));
      f.tags = uniq((pt.tags || []).map(ensureTag));
      if (f.assignee) f.assignee = ensurePerson(f.assignee);
      ["createdAt", "completedAt", "archivedAt", "order"].forEach(k => { if (f[k] == null) delete f[k]; });
      if (!f.status) f.status = "inbox";
      f.importBatch = batch;
      const t = createTask(f);
      taskId[pt.key] = t.id; made.tasks.push(t.id);
    });
    (plan.tasks || []).forEach(pt => { if (pt.parentKey && taskId[pt.parentKey] && taskId[pt.key]) relateTasks(taskId[pt.parentKey], taskId[pt.key], "subtask"); });
    return made;
  }
  /** Undo an import: delete the tasks, projects and areas it made. */
  function undoImport(made) {
    if (!made) return;
    made.tasks.forEach(id => { if (S.tasks[id]) purgeTask(id); });
    made.projects.forEach(id => { const p = S.projects[id]; if (p) { delete S.projects[id]; persistProject(p, true); } });
    if (made.areas.length) { setSetting("areas", (S.settings.areas || []).filter(a => !made.areas.includes(a.id) || Object.values(S.projects).some(p => p.areaId === a.id))); }
    scheduleRender();
  }
  /** Apply the reviewed import plan, then show what was made with Undo import (also in the toast). */
  DO["imp-apply"] = () => {
    if (!FL.plan) return;
    const { plan, src } = FL.plan; FL.plan = null;
    const made = applyPlan(plan); FL.lastImport = made;
    const msg = `Imported ${plural(made.tasks.length, "task")}${made.projects.length ? ` into ${plural(made.projects.length, "project")}` : ""} from ${src}`;
    toast(msg, () => { undoImport(made); if (FL.lastImport === made) FL.lastImport = null; });
    mShow("import", String(html`<h2>${msg}</h2><p class="sub">Compare a project and a few tasks with the source. If the mapping looks wrong, undo the import, adjust the file and try again.</p>
      <div class="row-btns">${bH("imp-undo", "Undo import", { icon: "history" })}<button type="button" class="btn primary" data-act="close-modal">Done</button></div>`), { wide: true });
  };
  DO["imp-undo"] = () => { const m = FL.lastImport; FL.lastImport = null; undoImport(m); toast("Import undone"); closeModal(); };

  /* --- generic CSV wizard --- */
  const CSV_FIELDS = [["ignore", I7s("Ignore")], ["title", "Title"], ["description", "Description"], ["due", "Due date"], ["start", "Start date"], ["end", I7s("End date")], ["priority", "Priority"], ["labels", I7s("Labels / tags")], ["project", "Project"], ["reminder", "Reminder"], ["assignee", LX("plx.assignee", "Assignee")], ["done", LX("plx.doneOrCompleted", "Done / completed date")]];
  /** Import any CSV: detect its columns and date format, then show the column mapping to adjust. */
  DO["imp-generic"] = async (el) => {
    const [f] = await readFiles(el); if (!f) return;
    await Lazy.use("importers");
    const det = Importers.csvDetect(f.text);
    if (!det.headers.length) return planError("CSV", I7s("The file is empty."));
    FL.csv = { det, text: f.text, name: f.name, map: Object.assign({}, det.suggestedMap), skip: 0, fmt: det.dateFormat };
    renderCsv();
  };
  /** The import plan of the CSV being mapped (column map, date format; det was detected after the skipped rows). */
  function csvPlan() { const c = FL.csv; const rows = c.det.allRows; return Importers.csvBuild(rows, { map: c.map, dateFormat: c.fmt, hasHeader: true, now: new Date() }); }
  /** Draw the CSV import mapper: a field select per column with a sample value, the date format, rows to skip, and the plan's preview. */
  function renderCsv() {
    const c = FL.csv; const rows = c.det.allRows; const head = rows[0] || [];
    const plan = csvPlan(); const pname = {}; (plan.projects || []).forEach(p => { pname[p.key] = p.name; });
    const sampleVal = i => { const r = rows.slice(1).find(x => String(x[i] || "").trim()); return r ? String(r[i]).trim() : ""; };
    mShow("csv", String(html`<h2>${I7s("Import a CSV file")}</h2><p class="sub">${c.name} · ${plural(Math.max(0, rows.length - 1), "row")}. Match each column to a task field.</p>
      <div class="fl-scroll"><table class="fl-table"><thead><tr><th>${I7s("Column")}</th><th>${I7s("Example")}</th><th>Field</th></tr></thead><tbody>${head.map((h, i) => html`<tr><td>${h || `Column ${i + 1}`}</td><td>${sampleVal(i)}</td><td><select class="ctl" data-act-change="fl-change" data-do="csv-map" data-i="${i}">${CSV_FIELDS.map(([v, l]) => html`<option value="${v}" ${(c.map[i] || "ignore") === v ? "selected" : ""}>${l}</option>`)}</select></td></tr>`)}</tbody></table></div>
      <div class="fl-grid" style="margin-top:12px"><label>${I7s("Skip rows before the header")}<input class="ctl" type="number" min="0" max="50" value="${c.skip}" data-act-change="fl-change" data-do="csv-skip"></label>
      <label>${I7s("Date order")}<select class="ctl" data-act-change="fl-change" data-do="csv-fmt">${[["YMD", "Year-Month-Day"], ["DMY", "Day/Month/Year"], ["MDY", "Month/Day/Year"]].map(([v, l]) => html`<option value="${v}" ${c.fmt === v ? "selected" : ""}>${l}</option>`)}</select></label></div>
      <h3 class="fl-h">Preview</h3>
      ${plan.error ? html`<p class="fl-err">${plan.error}</p>` : html`<div class="fl-scroll"><table class="fl-table"><thead><tr><th>Title</th><th>Project</th><th>Due</th><th>Start</th><th>Priority</th><th>Tags</th><th>${LX("plx.assignee", "Assignee")}</th><th>Done</th></tr></thead><tbody>${plan.tasks.slice(0, 10).map(t => html`<tr><td>${t.title}</td><td>${pname[t.projectKey] || ""}</td><td>${t.due || ""}</td><td>${t.start || ""}</td><td>${t.priority || ""}</td><td>${(t.tags || []).join(", ")}</td><td>${t.assignee || ""}</td><td>${t.status === "done" ? "✓" : ""}</td></tr>`)}</tbody></table></div>
      ${plan.warnings.length ? html`<div class="fl-warn" style="margin-top:10px"><ul>${plan.warnings.map(w => html`<li>${w}</li>`)}</ul></div>` : ""}`}
      <div class="row-btns">${bH("back-settings", "Cancel")}${bH("csv-next", "Continue", { cls: "primary", disabled: !!plan.error })}</div>`), { wide: true, keepScroll: true });
  }
  DO["csv-map"] = (el) => { FL.csv.map[el.dataset.i] = el.value; renderCsv(); };
  /** Skip rows before the header: detect the delimiter, columns, mapping and date order again on the rows left (round 11,
   * Vikunja bug 2: a title line above the header). */
  DO["csv-skip"] = (el) => {
    const c = FL.csv; c.skip = Math.max(0, Math.min(50, +el.value || 0));
    c.det = Importers.csvDetect(c.text, { skipRows: c.skip }); c.map = Object.assign({}, c.det.suggestedMap); c.fmt = c.det.dateFormat; renderCsv();
  };
  DO["csv-fmt"] = (el) => { FL.csv.fmt = el.value; renderCsv(); };
  DO["csv-next"] = () => { const plan = csvPlan(); if (plan.error) return; showPlan(plan, "CSV"); };
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/review/flows.js until 2026-12).
addStyle(`
  .fl-scroll{overflow-x:auto;max-width:100%;border:1px solid var(--line);border-radius:10px}
  .fl-table{border-collapse:collapse;font-size:12px;width:100%}
  .fl-table th,.fl-table td{padding:5px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis}
  .fl-table th{background:var(--surface-2);font-weight:600}
  .fl-table select{min-width:120px}
`);
