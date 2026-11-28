/* Settings → Data → Export formats: TaskPaper, HTML, Todoist CSV (prefix io). Loads at start-up (index.html). ACT:
 * io-export-taskpaper, io-export-html, io-exp-done, io-exp-ws, io-export-todoist, io-export-template. Registers:
 * SETTINGS_SECTIONS. Tests: test/io-extra.smoke.js, test/io-extra.test.js, test/workspaces-scope.smoke.js. */
"use strict";
(function () {
  if (!window.IOXUI) return;
  const W = IOXUI;
  const { IT, dataNow, deliver, liveProjects, safeName, wsOnly } = W._h;
  /* ---------- exports ---------- */
  const lpOk = typeof lpGet === "function";
  ACT["io-export-taskpaper"] = () => deliver(`trellis-${today()}.taskpaper`, IOX.toTaskPaper(dataNow(), { includeDone: lpOk && lpGet("ioExpDone", false) }), "text/plain");
  ACT["io-export-html"] = () => deliver(`trellis-${today()}.html`, IOX.toHTML(dataNow(), { includeDone: lpOk && lpGet("ioExpDone", false), now: new Date(), title: IT("htmlTitle", "Trellis tasks") }), "text/html");
  ACT["io-exp-done"] = el => { if (lpOk) lpSet("ioExpDone", el.checked || null); };
  ACT["io-exp-ws"] = el => { if (lpOk) lpSet("ioExpWsOnly", el.checked || null); };
  ACT["io-export-todoist"] = () => {
    const d = dataNow(); const used = new Set(); const files = [];
    const add = (name, csv) => { let n = safeName(name), i = 2; while (used.has(n.toLowerCase())) n = `${safeName(name)} ${i++}`; used.add(n.toLowerCase()); files.push({ name: n + ".csv", data: csv }); };
    const inbox = d.tasks.filter(t => !t.projectId && t.status !== "done" && t.status !== "archived"); if (inbox.length) add("Inbox", IOX.toTodoistCSV(null, inbox));
    d.projects.filter(p => p.status !== "archived").forEach(p => { const ts = d.tasks.filter(t => t.projectId === p.id); if (ts.some(t => t.status !== "done" && t.status !== "archived")) add(p.name, IOX.toTodoistCSV(p, ts)); });
    if (!files.length) return toast(IT("expEmpty", "There are no open tasks to export."));
    deliver(`trellis-todoist-${today()}.zip`, Zip.write(files), "application/zip");
  };
  ACT["io-export-template"] = () => {
    const sel = document.querySelector("#viewBody [data-io-tpl]"); const p = sel && S.projects[sel.value];
    if (!p) return toast(IT("tplPick", "Choose a project first."));
    deliver(`${safeName(p.name)}.csv`, IOX.toTodoistCSV(p, Object.values(S.tasks).filter(t => t.projectId === p.id), { template: true }), "text/csv");
  };

  SETTINGS_SECTIONS.push({ id: "io-export", title: () => IT("expTitle", "Export formats"), html: () => {
    const projects = liveProjects().filter(p => p.status !== "archived").sort((a, b) => a.name.localeCompare(b.name));
    return `<p class="muted io-small">${esc(IT("expSub", "Take your tasks to other apps or onto paper. These exports include open tasks; tick the box to add completed ones to TaskPaper and HTML."))}</p>
    <label class="switch"><input type="checkbox" data-act-change="io-exp-done" ${lpOk && lpGet("ioExpDone", false) ? "checked" : ""}><span>${esc(IT("expDone", "Include completed tasks"))}</span></label>
    ${typeof OrgWs !== "undefined" && OrgWs.multi() ? `<label class="switch"><input type="checkbox" data-act-change="io-exp-ws" ${wsOnly() ? "checked" : ""}><span>${esc(IT("expWsOnly", "Only the open workspace (otherwise every workspace)"))}</span></label>` : ""}
    <div class="fl-inline io-btns"><button type="button" class="btn sm" data-act="io-export-taskpaper">${ic("note")}${esc(IT("expTp", "Export TaskPaper"))}</button><button type="button" class="btn sm" data-act="io-export-html">${ic("note")}${esc(IT("expHtml", "Export HTML (printable)"))}</button><button type="button" class="btn sm" data-act="io-export-todoist">${ic("archive")}${esc(IT("expTd", "Export Todoist CSV (ZIP, one file per project)"))}</button><button type="button" class="btn sm" data-act="xo-open-tasks">${ic("table")}${esc(LX("xo.tasks", "Tasks as a spreadsheet…"))}</button></div>
    <div class="fl-inline io-btns"><label class="io-field">${esc(IT("tplLabel", "Project template"))}<select class="ctl" data-io-tpl>${projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("") || `<option value="">${esc(IT("tplNone", "No projects yet"))}</option>`}</select></label><button type="button" class="btn sm" data-act="io-export-template" ${projects.length ? "" : "disabled"}>${ic("table")}${esc(IT("expTpl", "Export as Todoist template (CSV)"))}</button></div>
    <p class="muted io-small">${esc(IT("expTdSub", "Todoist imports these files with “Import from template”; Trellis re-imports them with the Todoist importer. Templates leave out dates and assignees."))}</p>`;
  } });
  Object.assign(W._h, { lpOk });
})();
