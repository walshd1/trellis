/* Settings → Data → Export formats: TaskPaper, HTML, Todoist CSV (prefix io, strings io.*). Loads lazily, last file of the Lazy
 * group "importers" (js/io/import-ui.js, which holds this file's Settings section io-export and its ACT stubs at their old
 * place, and its HTML, so the section draws without this file). ACT: io-export-taskpaper, io-export-html, io-exp-done, io-exp-ws,
 * io-export-todoist, io-export-template. Tests: test/io-extra.smoke.js, test/io-extra.test.js, test/workspaces-scope.smoke.js. */
"use strict";
(function () {
  if (!window.ImportUI) return;
  const W = ImportUI;
  const { IT, dataNow, deliver, safeName, lpOk } = W._h;
  /* ---------- exports ---------- */
  ACT["io-export-taskpaper"] = () => deliver(`trellis-${today()}.taskpaper`, ImportFormats.toTaskPaper(dataNow(), { includeDone: lpOk && lpGet("ioExpDone", false) }), "text/plain");
  ACT["io-export-html"] = () => deliver(`trellis-${today()}.html`, ImportFormats.toHTML(dataNow(), { includeDone: lpOk && lpGet("ioExpDone", false), now: new Date(), title: IT("htmlTitle", "Trellis tasks") }), "text/html");
  ACT["io-exp-done"] = el => { if (lpOk) lpSet("ioExpDone", el.checked || null); };
  ACT["io-exp-ws"] = el => { if (lpOk) lpSet("ioExpWsOnly", el.checked || null); };
  ACT["io-export-todoist"] = () => {
    const d = dataNow(); const used = new Set(); const files = [];
    const add = (name, csv) => { let n = safeName(name), i = 2; while (used.has(n.toLowerCase())) n = `${safeName(name)} ${i++}`; used.add(n.toLowerCase()); files.push({ name: n + ".csv", data: csv }); };
    const inbox = d.tasks.filter(t => !t.projectId && t.status !== "done" && t.status !== "archived"); if (inbox.length) add("Inbox", ImportFormats.toTodoistCSV(null, inbox));
    d.projects.filter(p => p.status !== "archived").forEach(p => { const ts = d.tasks.filter(t => t.projectId === p.id); if (ts.some(t => t.status !== "done" && t.status !== "archived")) add(p.name, ImportFormats.toTodoistCSV(p, ts)); });
    if (!files.length) return toast(IT("expEmpty", "There are no open tasks to export."));
    deliver(`trellis-todoist-${today()}.zip`, Zip.write(files), "application/zip");
  };
  ACT["io-export-template"] = () => {
    const sel = document.querySelector("#viewBody [data-io-tpl]"); const p = sel && S.projects[sel.value];
    if (!p) return toast(IT("tplPick", "Choose a project first."));
    deliver(`${safeName(p.name)}.csv`, ImportFormats.toTodoistCSV(p, Object.values(S.tasks).filter(t => t.projectId === p.id), { template: true }), "text/csv");
  };

})();
