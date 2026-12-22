/* Settings → Data → More importers and Export formats: the HTML of the two sections (ImportUI.importHTML, ImportUI.exportHTML;
 * prefix io). Loaded by the "settingspage" Lazy group (js/review/flows.js) after js/settings/settings-page.js, so it is not
 * start-up code; js/io/import-ui.js registers the sections at start-up and their buttons load the "importers" group.
 * Tests: test/io-extra.smoke.js, test/r11.smoke.js, test/r12.smoke.js, test/settings-file.smoke.js. */
"use strict";
(function () {
  const W = ImportUI, { IT, liveProjects, wsOnly, lpOk } = W._h; // js/io/import-ui.js
  /** A file-picker button for a source (io-import-<kind>). */
  const fileBtn = (kind, label, accept, extra = "") => `<label class="btn sm io-file">${ic("note")}${esc(label)}<input type="file" hidden accept="${accept}" data-act-change="io-import-${kind}" ${extra}></label>`;
  /** Settings → Data → More importers (hidden while the importers feature is off; its buttons load the group): a file button per source, the
   *  Planka server form, the status line and the last import's Undo. */
  W.importHTML = () => `<p class="muted io-small">${esc(IT("impSub", "Every import shows a preview with counts, the field mapping and warnings first. Importing the same file again skips (or updates) tasks it brought in before, and you can undo each import."))}</p>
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
  /** Settings → Data → Export formats: (hidden while the importers feature is off; the buttons load js/io/export-formats.js): include completed, only the open workspace, the export buttons and a project template. */
  W.exportHTML = () => {
    const projects = liveProjects().filter(p => p.status !== "archived").sort((a, b) => a.name.localeCompare(b.name));
    return `<p class="muted io-small">${esc(IT("expSub", "Take your tasks to other apps or onto paper. These exports include open tasks; tick the box to add completed ones to TaskPaper and HTML."))}</p>
    <label class="switch"><input type="checkbox" data-act-change="io-exp-done" ${lpOk && lpGet("ioExpDone", false) ? "checked" : ""}><span>${esc(IT("expDone", "Include completed tasks"))}</span></label>
    ${typeof OrgWs !== "undefined" && OrgWs.multi() ? `<label class="switch"><input type="checkbox" data-act-change="io-exp-ws" ${wsOnly() ? "checked" : ""}><span>${esc(IT("expWsOnly", "Only the open workspace (otherwise every workspace)"))}</span></label>` : ""}
    <div class="fl-inline io-btns"><button type="button" class="btn sm" data-act="io-export-taskpaper">${ic("note")}${esc(IT("expTp", "Export TaskPaper"))}</button><button type="button" class="btn sm" data-act="io-export-html">${ic("note")}${esc(IT("expHtml", "Export HTML (printable)"))}</button><button type="button" class="btn sm" data-act="io-export-todoist">${ic("archive")}${esc(IT("expTd", "Export Todoist CSV (ZIP, one file per project)"))}</button><button type="button" class="btn sm" data-act="xo-open-tasks">${ic("table")}${esc(LX("xo.tasks", "Tasks as a spreadsheet…"))}</button></div>
    <div class="fl-inline io-btns"><label class="io-field">${esc(IT("tplLabel", "Project template"))}<select class="ctl" data-io-tpl>${projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("") || `<option value="">${esc(IT("tplNone", "No projects yet"))}</option>`}</select></label><button type="button" class="btn sm" data-act="io-export-template" ${projects.length ? "" : "disabled"}>${ic("table")}${esc(IT("expTpl", "Export as Todoist template (CSV)"))}</button></div>
    <p class="muted io-small">${esc(IT("expTdSub", "Todoist imports these files with “Import from template”; Trellis re-imports them with the Todoist importer. Templates leave out dates and assignees."))}</p>`;
  };
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/io/import-ui.js until 2026-12).
addStyle(`
  .io-imps{display:flex;flex-direction:column;gap:8px}
  .io-imp{display:flex;flex-direction:column;gap:4px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);min-width:0}
  .io-details summary{cursor:pointer;font-size:13px;color:var(--muted)}
  .io-msg{margin:0;font-size:13px}
  .io-last{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .io-btns{flex-wrap:wrap;align-items:flex-end}
`);
