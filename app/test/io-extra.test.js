/* node test/io-extra.test.js — pure parsers and exporters of io-extra.js (now js/io/backups.js, js/io/export-formats.js, js/io/import-ui.js, js/io/importers-more.js) (IOX). Test ids IO-Uxx.
   Fixtures in test/fixtures/io/ are made-up sample files in each tool's export format (ZIPs written by Python's zipfile,
   an independent writer). Time zone pinned to Europe/London; "now" passed explicitly. */
"use strict";
process.env.TZ = "Europe/London";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
global.Recur = require("../js/core/recur.js");
global.Importers = require("../js/io/importers.js");
const Zip = require("../js/io/zip.js");
const IOX = require("../js/io/importers-more.js");
const BK = require("../js/io/backups.js"); // the backup schedule
const FX = path.join(__dirname, "fixtures", "io");
const F = f => fs.readFileSync(path.join(FX, f), "utf8");
const now = new Date(2026, 10, 16, 10, 0);
let n = 0; const fails = [];
const T = async (id, fn) => { try { await fn(); console.log("ok - " + id); } catch (e) { fails.push(id); console.log("FAIL " + id + ": " + (e && e.stack || e)); } };
const ok = (c, m) => { n++; assert.ok(c, m); };
const eq = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); };
const byTitle = (p, t) => p.tasks.find(x => x.title === t);
const walk = (d, b = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), b) : [{ path: path.relative(b, path.join(d, e.name)).split(path.sep).join("/"), text: fs.readFileSync(path.join(d, e.name), "utf8") }]);
/** plan → Trellis-like data (ids = plan keys) for export round trips */
function planToData(p) {
  return {
    projects: p.projects.map(x => ({ id: x.key, name: x.name, notes: x.notes || "", status: x.status, flow: x.flow, due: x.due || null, start: x.start || null, sections: x.sections.map(s => ({ id: s.key, title: s.title })) })),
    tasks: p.tasks.map(t => Object.assign({}, t, { id: t.key, projectId: t.projectKey || null, sectionId: t.sectionKey || null, relations: t.parentKey ? [{ kind: "parenttask", taskId: t.parentKey }] : [] })),
    areas: [],
  };
}

(async () => {
  await T("IO-U01 Vikunja export (ZIP → data.json): projects, child project, buckets, labels, repeats, reminders, subtasks", async () => {
    const files = await Zip.textFiles(fs.readFileSync(path.join(FX, "vikunja-export.zip")), /\.(json)$/i);
    ok(files.some(f => f.name === "data.json"), "ZIP unpacked");
    const p = IOX.vikunja(files, { now });
    ok(!p.error, p.error);
    eq(p.projects.map(x => x.name), ["Home", "Garden", "Old stuff"], "three projects");
    eq(p.projects[1].parentKey, p.projects[0].key, "Garden keeps its parent project");
    eq(p.projects[2].status, "archived", "archived project");
    eq(p.projects[0].sections.map(s => s.title).sort(), ["Doing", "To-Do"], "kanban buckets → sections (done bucket skipped)");
    const tap = byTitle(p, "Fix the leaking tap");
    eq([tap.due, tap.priority, tap.starred, tap.percent, tap.assignee], ["2026-11-20T15:00", 3, true, 50, "Sam Example"], "dates, priority, favorite, percent, assignee");
    eq(tap.tags, ["diy", "urgent stuff"], "labels → tags");
    eq(tap.notes.split("\n")[0], "Washer size 15mm", "HTML description → text");
    ok(/Bought the washers/.test(tap.notes), "comments kept in the notes");
    eq(tap.reminders.map(r => r.type + ":" + (r.at || r.anchor + r.offsetMin)), ["abs:2026-11-20T08:00", "rel:due-60"], "absolute and relative reminders");
    eq(tap.ext, { system: "vikunja", id: "101" }, "source id kept for re-import dedupe");
    const washers = byTitle(p, "Buy washers");
    eq([washers.status, washers.parentKey], ["done", tap.key], "done subtask linked to its parent");
    eq(byTitle(p, "Water the plants").recurrence, { freq: "day", interval: 3, strategy: "fluid", ends: { type: "never" }, occurrence: 1, resetChecklist: true }, "repeat every 3 days from the done date");
    eq(byTitle(p, "Rake leaves").recurrence.freq + "/" + byTitle(p, "Rake leaves").recurrence.strategy, "month/exact", "monthly repeat mode");
    eq(byTitle(p, "Water the plants").due, "2026-11-18", "midnight due → date-only");
    ok(p.warnings.some(w => /attachment/.test(w)) && p.warnings.some(w => /filters/i.test(w)), "attachments and saved filters reported");
    const emo = IOX.vikunja([{ name: "data.json", text: JSON.stringify([{ id: 1, title: "P", tasks: [{ id: 2, title: "T", description: "<p>a &#128512; &#x1F600; &#0; &#xD800; &#x110000; b</p>" }] }]) }], { now });
    eq(emo.tasks[0].notes, "a \u{1F600} \u{1F600} &#0; &#xD800; &#x110000; b", "numbered characters: an emoji is one, what is no character stays as written");
    ok(IOX.vikunja('{"tasks":[]}').error, "non-Vikunja JSON rejected with a message");
  });

  await T("IO-U02 Trello board JSON: lists → sections, labels, checklists, members, done list, archived skipped", async () => {
    const p = IOX.trello(F("trello-board.json"), { now });
    eq(p.projects[0].name, "Website relaunch", "board → project");
    eq(p.projects[0].sections.map(s => s.title), ["Backlog", "In progress"], "open lists → sections (Done list not a section)");
    const c = byTitle(p, "Draft homepage copy");
    eq(c.tags, ["design", "red"], "labels (unnamed → colour)");
    eq(c.steps.map(s => s.text + (s.done ? "✓" : "")), ["Hero✓", "Pricing"], "checklist items");
    eq([c.assignee, c.due], ["Alex Sample", "2026-11-21T17:00"], "member and due");
    ok(/Use the new tagline/.test(c.notes) && c.links.some(l => l.url === "https://example.com/brief"), "comment and link attachments");
    eq(byTitle(p, "Pick fonts").status, "done", "due complete → done");
    eq(byTitle(p, "Set up hosting").status, "done", "card in the Done list → done");
    ok(!byTitle(p, "Archived card") && !byTitle(p, "Card in archived list"), "archived cards and lists skipped");
    ok(p.warnings.some(w => /2 archived cards/.test(w)), "skips reported");
  });

  await T("IO-U03 WeKan board JSON", async () => {
    const p = IOX.wekan(F("wekan-board.json"), { now });
    const c = byTitle(p, "Fix login bug");
    eq([p.projects[0].name, c.tags[0], c.assignee, c.due, c.start], ["Sprint 12", "bug", "Kim Sample", "2026-11-25T10:00", "2026-11-17"], "board, label, assignee, dates");
    eq(c.steps.length, 2, "checklist items");
    ok(/iOS 18/.test(c.notes), "comment");
    eq(byTitle(p, "Write release notes").status, "done", "Done list → done");
    ok(!byTitle(p, "Archived one"), "archived card skipped");
  });

  await T("IO-U04 Planka board JSON: closed list → done, trash skipped, task lists → checklist", async () => {
    const p = IOX.planka(F("planka-board.json"), { now });
    const c = byTitle(p, "Book movers");
    eq([p.projects[0].name, c.tags[0], c.assignee, c.due], ["Office move", "admin", "Pat Sample", "2026-12-01T09:00"], "board, label, member, due");
    eq(c.steps.map(s => s.done), [true, false], "task list items");
    eq(byTitle(p, "Measure new office").status, "done", "closed list → done");
    ok(!byTitle(p, "Deleted card"), "trash list skipped");
    const two = IOX.planka([JSON.parse(F("planka-board.json")), Object.assign(JSON.parse(F("planka-board.json")), { item: { id: "901", name: "Second board", projectId: "800" } })], { now });
    ok(two.projects.some(x => x.name === "Operations") && two.projects.filter(x => x.parentKey).length === 2, "a Planka project with several boards → parent project with one child per board");
  });

  await T("IO-U05 Microsoft To Do (Graph JSON)", async () => {
    const p = IOX.msTodo(F("mstodo-lists.json"), { now });
    const d = byTitle(p, "Call the dentist");
    eq([d.status, d.projectKey, d.starred, d.due, d.reminders[0].at, d.tags[0]], ["inbox", undefined, true, "2026-11-19", "2026-11-19T08:30", "health"], "Tasks list → Inbox, important → starred, due date-only, reminder UTC → local");
    const w = byTitle(p, "Weekly shop");
    eq([w.notes, w.recurrence.freq, w.recurrence.byDay, w.steps.length], ["Milk and eggs", "week", [6], 2], "HTML notes, weekly repeat on Saturday, steps");
    eq(byTitle(p, "Return bottles").status, "done", "completed");
    eq(p.projects.map(x => x.name), ["Groceries"], "other lists → projects");
    const malformed = { displayName: "Groceries", tasks: [{ title: "Keep", id: [{ toString: {} }] }] };
    const recovered = IOX.msTodo(JSON.stringify(malformed), { now });
    eq(recovered.tasks[0].title, "Keep", "a malformed external id does not stop import");
    eq(recovered.tasks[0].ext.id, IOX.msTodo(JSON.stringify(malformed), { now }).tasks[0].ext.id, "fallback id is stable");
  });

  await T("IO-U06 Apple Reminders .ics (VTODO): folding, escapes, TZID, alarms, priority, RRULE, RELATED-TO, events skipped", async () => {
    const p = IOX.ics(F("reminders.ics"), { now });
    eq(p.projects[0].name, "Errands", "calendar name → project");
    eq(p.tasks.length, 3, "three VTODOs, the VEVENT skipped");
    const a = byTitle(p, "Pick up dry cleaning");
    eq([a.notes, a.due, a.priority, a.tags, a.reminders[0].at], ["Ticket 42\nBlue jacket", "2026-11-20", 3, ["town", "quick"], "2026-11-20T09:00"], "fields");
    const b = p.tasks.find(t => /^Renew library card/.test(t.title));
    eq([b.title.endsWith("folded across two lines"), b.due, b.priority, b.recurrence.freq], [true, "2026-11-22T22:00", 2, "month"], "folded line, New York 17:00 → London 22:00, medium, monthly");
    eq([byTitle(p, "Bring ID").status, byTitle(p, "Bring ID").parentKey], ["done", b.key], "completed subtask");
    ok(IOX.ics("BEGIN:VCALENDAR\nEND:VCALENDAR").error, "calendar without to-dos explained");
  });

  await T("IO-U07 Apple Reminders CSV", async () => {
    const p = IOX.remindersCSV(F("reminders.csv"), { now });
    const s = byTitle(p, "Buy stamps");
    eq([s.due, s.priority, s.starred, s.tags, s.notes], ["2026-11-24T09:00", 3, true, ["post"], "Second class"], "row fields");
    eq(p.projects.map(x => x.name), ["Errands", "Family"], "lists → projects");
    eq(byTitle(p, "Old reminder").status, "done", "completed");
    ok(IOX.remindersCSV("a,b\n1,2").error, "CSV without a title column rejected");
  });

  await T("IO-U08 TaskPaper import: inbox, projects, nested groups → sections, subtasks, notes, OmniFocus tags", async () => {
    const p = IOX.taskpaper(F("omnifocus.taskpaper"), { now });
    const pl = byTitle(p, "Call the plumber");
    eq([pl.status, pl.projectKey, pl.starred, pl.due], ["inbox", undefined, true, "2026-11-18T17:00"], "Inbox: project → Inbox, @flagged, @due with time");
    const reno = p.projects.find(x => x.name === "Renovation");
    eq([reno.flow, reno.due, reno.notes, reno.sections.map(s => s.title)], ["sequential", "2026-12-20", "Budget sheet lives in the shared drive", ["Kitchen"]], "project tags, note, nested project → section");
    const tiles = byTitle(p, "Choose tiles");
    eq([tiles.contexts, tiles.start, tiles.estimate, tiles.notes, tiles.sectionKey], [["errands", "phone"], "2026-11-17", 45, "Bring samples home", reno.sections[0].key], "@tags → contexts, @defer, @estimate, note line");
    eq([byTitle(p, "Ask about grout").parentKey, byTitle(p, "Ask about grout").status], [tiles.key, "done"], "indented task → subtask, @done");
    const cab = byTitle(p, "Order cabinets"); eq([cab.priority, cab.recurrence.freq, cab.recurrence.interval], [3, "week", 2], "@priority and @repeat-rule");
    const per = byTitle(p, "Get permits"); eq([per.status, per.assignee, per.contexts], ["waiting", "City hall", ["office"]], "@waiting(person), @context");
    eq([byTitle(p, "Drop old fridge").status, byTitle(p, "Drop old fridge").cancelled], ["done", true], "@dropped → cancelled");
    eq(byTitle(p, "Read the manual").planned, "2026-11-19", "@planned");
  });

  await T("IO-U09 TaskPaper export round-trips through the importer", async () => {
    const p1 = IOX.taskpaper(F("omnifocus.taskpaper"), { now });
    const data = planToData(p1);
    data.tasks.find(t => t.title === "Choose tiles").notes = "Line one\nEnds with a colon:";
    data.tasks.find(t => t.title === "Choose tiles").steps = [{ id: "s1", text: "Measure the wall", done: false }];
    const text = IOX.toTaskPaper(data, { includeDone: true });
    ok(/^Inbox:\n\t- Call the plumber @due\(2026-11-18 17:00\) @flagged/m.test(text), "inbox task line");
    ok(/^Renovation: @due\(2026-12-20\) @parallel\(false\)$/m.test(text) && /^\tKitchen:$/m.test(text), "project and section lines");
    ok(/@repeat-method\(fixed\) @repeat-rule\(FREQ=WEEKLY;INTERVAL=2\)/.test(text), "repeat tags");
    const p2 = IOX.taskpaper(text, { now });
    const titles = p => p.tasks.map(t => t.title).sort();
    eq(titles(p2), titles(p1).concat("Measure the wall").sort(), "same tasks after the round trip (the checklist item becomes a subtask)");
    const t2 = byTitle(p2, "Choose tiles");
    eq([t2.contexts, t2.start, t2.estimate, t2.notes], [["errands", "phone"], "2026-11-17", 45, "Line one\nEnds with a colon:"], "fields and a note ending in a colon survive");
    eq(byTitle(p2, "Ask about grout").parentKey, t2.key, "subtask nesting survives");
    eq(byTitle(p2, "Drop old fridge").cancelled, true, "dropped survives");
    ok(!/Drop old fridge/.test(IOX.toTaskPaper(data)), "completed tasks left out unless asked");
  });

  await T("IO-U10 Obsidian vault: checkboxes, nesting, tags, Tasks-plugin dates, priority, repeat, code fences, hidden folders", async () => {
    const files = walk(path.join(FX, "vault")).concat([{ path: ".obsidian/workspace.md", text: "- [ ] hidden" }]);
    const p = IOX.obsidian(files, { now, vault: "MyVault" });
    ok(!p.tasks.some(t => /not a task|hidden/.test(t.title)), "code fences and .obsidian skipped");
    const pr = byTitle(p, "Write press release");
    eq([pr.due, pr.priority, pr.tags], ["2026-11-25", 3, ["marketing", "work"]], "📅 due, ⏫ priority, inline + frontmatter tags");
    eq(p.projects.find(x => x.key === pr.projectKey).name, "Launch", "note → project");
    const q = byTitle(p, "Get quotes from the team"); eq([q.parentKey, q.planned], [pr.key, "2026-11-20"], "indented → subtask, ⏳ → planned");
    eq(byTitle(p, "Pick a date").status, "done", "[x] → done");
    eq([byTitle(p, "Book venue").due, byTitle(p, "Book venue").tags[0]], ["2026-12-01", "ops/venue"], "Dataview [due:: ] and nested tag");
    eq([byTitle(p, "Print flyers").status, byTitle(p, "Print flyers").cancelled], ["done", true], "[-] → cancelled");
    const num = byTitle(p, "Numbered task"); eq([num.recurrence.freq, num.start], ["week", "2026-11-17"], "🔁 every week, 🛫 start");
    eq(pr.links[0].url, "obsidian://open?vault=MyVault&file=Projects%2FLaunch", "Open in Obsidian deep link");
    ok(/Projects\/Launch\.md \(line 5\)/.test(pr.notes), "source note and line");
    const again = IOX.obsidian(files, { now, vault: "MyVault" });
    eq(again.tasks.map(t => t.ext.id), p.tasks.map(t => t.ext.id), "stable source ids for re-import");
    const req = IOX.obsidian(files, { now, vault: "MyVault", requiredTag: "#task", group: "inbox" });
    eq(req.tasks.map(t => t.title), ["Email venue", "Call venue"], "required tag #task matches #task/work but not #tasks");
    eq(req.tasks[0].status, "inbox", "group = inbox");
    const zipFiles = await Zip.textFiles(fs.readFileSync(path.join(FX, "vault.zip")), /\.md$/i);
    const zp = IOX.obsidian(zipFiles.map(f => ({ path: f.path.replace(/^MyVault\//, ""), text: f.text })), { now, vault: "MyVault" });
    eq(zp.tasks.length, p.tasks.length, "the same vault as a ZIP gives the same tasks");
  });

  await T("IO-U10b front matter: escaped quotes and backslashes in double quotes are read back, single quotes as written", async () => {
    const { fm } = IOX.frontmatter('---\ntitle: "say \\"hi\\" in C:\\\\Users"\nold: "C:\\Users"\nsingle: \'a\\\\b\'\n---\n');
    eq([fm.title, fm.old, fm.single], ['say "hi" in C:\\Users', "C:\\Users", "a\\\\b"], "values");
  });

  await T("IO-U11 Obsidian TaskNotes files take precedence over inline checkboxes (Mindwtr behaviour)", async () => {
    const p = IOX.obsidian(walk(path.join(FX, "tasknotes")), { now, vault: "TN" });
    eq(p.tasks.length, 1, "only the TaskNotes file");
    const t = p.tasks[0];
    eq([t.title, t.priority, t.due, t.start, t.contexts, t.tags, t.estimate], ["Review quarterly report", 3, "2026-11-21", "2026-11-19", ["office"], ["finance"], 120], "frontmatter fields");
    eq([p.projects[0].name, t.steps.length, t.notes], ["Q4 Planning", 2, "Key points to review"], "project link, checklist, notes");
    ok(p.warnings.some(w => /1 checkbox/.test(w)), "skipped inline checkboxes reported");
  });

  await T("IO-U12 Todoist CSV / template export re-imports with the Todoist importer", async () => {
    const proj = { id: "P", name: "Launch", sections: [{ id: "S1", title: "Prep" }] };
    const tasks = [
      { id: "a", title: "Write brief", notes: "One page", status: "next", projectId: "P", priority: 4, tags: ["writing"], contexts: [], due: "2026-11-20", steps: [{ id: "x", text: "Outline", done: false }, { id: "y", text: "Done step", done: true }], relations: [] },
      { id: "b", title: "Book room", status: "next", projectId: "P", sectionId: "S1", priority: 2, tags: [], contexts: ["phone"], planned: "2026-11-18", due: "2026-11-25", relations: [] },
      { id: "c", title: "Finished", status: "done", projectId: "P", relations: [] },
      { id: "d", title: "Weekly sync", status: "next", projectId: "P", recurrence: { freq: "week", interval: 1, byDay: [1], strategy: "strict", ends: { type: "never" } }, planned: "2026-11-16", relations: [] },
    ];
    const csv = IOX.toTodoistCSV(proj, tasks);
    ok(/^TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT/.test(csv), "Todoist header");
    ok(/every monday starting 2026-11-16/.test(csv), "repeat as Todoist date text");
    const back = Importers.todoist([{ name: "Launch.csv", text: csv }], { now });
    eq(back.projects[0].name, "Launch", "project from the file name");
    eq(back.projects[0].sections.map(s => s.title), ["Prep"], "section row");
    const w = back.tasks.find(t => t.title === "Write brief");
    eq([w.priority, w.tags, w.due, w.notes], [4, ["writing"], "2026-11-20", "One page"], "priority, label, date, description");
    eq(back.tasks.filter(t => t.parentKey === w.key).map(t => t.title), ["Outline"], "open steps come back as sub-tasks (Todoist's indent; round 11 bug N3)");
    const r = back.tasks.find(t => t.title === "Book room");
    eq([r.tags, r.due, back.projects[0].sections[0].key === r.sectionKey], [["phone"], "2026-11-18", true], "contexts as labels, planned date as the Todoist date, in its section");
    ok(!back.tasks.some(t => t.title === "Finished"), "completed tasks left out");
    const tpl = IOX.toTodoistCSV(proj, tasks, { template: true });
    const tb = Importers.todoist([{ name: "Launch.csv", text: tpl }], { now });
    ok(tb.tasks.every(t => !t.due) && tb.tasks.length === 4, "template drops dates");
  });

  await T("IO-U13 HTML export: grouping, escaping, completed filter, print styles", async () => {
    const data = { areas: [{ id: "A", name: "Work" }], projects: [{ id: "P", name: "Launch <beta>", areaId: "A", sections: [{ id: "S", title: "Prep" }] }],
      tasks: [{ id: "1", title: "Inbox thing", status: "inbox" }, { id: "2", title: "<script>alert(1)</script>", status: "next", projectId: "P", sectionId: "S", due: "2026-11-20", tags: ["x"], steps: [{ text: "step one", done: true }] },
        { id: "3", title: "Child", status: "next", projectId: "P", sectionId: "S", relations: [{ kind: "parenttask", taskId: "2" }] }, { id: "4", title: "Old done", status: "done", projectId: "P" }] };
    const h = IOX.toHTML(data, { now, title: "My list" });
    ok(/^<!doctype html>/.test(h) && /@media print/.test(h) && /<title>My list<\/title>/.test(h), "standalone printable document");
    ok(!/<script>alert/.test(h) && /&lt;script&gt;alert\(1\)&lt;\/script&gt;/.test(h) && /Launch &lt;beta&gt;/.test(h), "user text escaped");
    ok(h.indexOf("<h2>Inbox</h2>") < h.indexOf("<h2>Work</h2>") && /<h4>Prep<\/h4>/.test(h) && /Due Nov 20, 2026/.test(h), "inbox, area, section headings, dates");
    ok(/step one/.test(h) && h.indexOf("Child") > h.indexOf("alert(1)"), "checklist and nested subtask");
    ok(!/Old done/.test(h) && /Old done/.test(IOX.toHTML(data, { includeDone: true })), "completed only on request");
  });

  await T("IO-U14 format detection and backup schedule / rotation", async () => {
    eq(["vikunja-data.json", "trello-board.json", "wekan-board.json", "planka-board.json", "mstodo-lists.json"].map(f => IOX.detectJSON(JSON.parse(F(f)))), ["vikunja", "trello", "wekan", "planka", "mstodo"], "detected");
    const D = 86400e3, t0 = Date.UTC(2026, 10, 16);
    eq([BK.backupDue(0, "day", t0), BK.backupDue(t0 - D / 2, "day", t0), BK.backupDue(t0 - D, "day", t0), BK.backupDue(t0 - 3700e3, "hour", t0), BK.backupDue(t0 - 6 * D, "week", t0)], [true, false, true, true, false], "due by interval");
    const r = BK.rotate([1, 5, 3, 4, 2].map(at => ({ at })), 3);
    eq([r.keep.map(x => x.at), r.drop.map(x => x.at)], [[5, 4, 3], [2, 1]], "keeps the newest N");
  });

  console.log(fails.length ? `io-extra.test.js: ${fails.length} failed (${fails.join(", ")})` : `io-extra.test.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
