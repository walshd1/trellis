"use strict";
/* The file importers (js/io/importers.js Importers) in Node: the CSV reader and delimiter detection, date forms, and the
 * Todoist, TickTick and other exports mapped to plans (projects, sections, labels, dates, recurrence, sub-tasks).
 * Run: node app/test/importers.test.js */
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js"); // a wrong path fails the suite (it used to skip the RRULE asserts)
const I = require("../js/io/importers.js");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok  ", name); }
  catch (e) { failed++; console.log("  FAIL", name, "\n", e.stack); }
}
const NOW = new Date(2026, 10, 15, 10, 0); // 2026-11-15 10:00 local
const localWall = (iso) => { const d = new Date(iso); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

// ------------------------------------------------------------ CSV core
console.log("CSV parsing");
test("parseCSV handles quotes, escaped quotes, CRLF, BOM, embedded newlines", () => {
  const rows = I.parseCSV('﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n1,,3');
  assert.deepStrictEqual([...rows], [["a", "b", "c"], ["x, y", 'say "hi"', "line1\nline2"], ["1", "", "3"]]);
  assert.strictEqual(rows.unclosed, false);
});
test("parseCSV flags unclosed quote", () => {
  const rows = I.parseCSV('a,b\n"open,1');
  assert.strictEqual(rows.unclosed, true);
  assert.deepStrictEqual(rows[1], ["open,1"]);
});
test("parseCSV with explicit delimiter and trailing newline", () => {
  assert.deepStrictEqual([...I.parseCSV("a;b\n1;2\n", ";")], [["a", "b"], ["1", "2"]]);
});
test("detectDelimiter picks , ; tab |", () => {
  assert.strictEqual(I.detectDelimiter("a,b,c\n1,2,3"), ",");
  assert.strictEqual(I.detectDelimiter("\n\na;b;c\n"), ";");
  assert.strictEqual(I.detectDelimiter("a\tb\tc"), "\t");
  assert.strictEqual(I.detectDelimiter("a|b|c"), "|");
  assert.strictEqual(I.detectDelimiter('"x;y",b,c'), ",");
});
test("parseDate forms", () => {
  assert.strictEqual(I.parseDate("2026-09-01").value, "2026-09-01");
  assert.strictEqual(I.parseDate("2026-09-05 14:30").value, "2026-09-05T14:30");
  assert.strictEqual(I.parseDate("2026-09-05T12:00:00Z").value, localWall("2026-09-05T12:00:00Z"));
  assert.strictEqual(I.parseDate("2026-02-21 22:44:00.6390000 +00:00").ms, Date.UTC(2026, 1, 21, 22, 44, 0, 639));
  assert.strictEqual(I.parseDate("05/03/2026", "DMY").value, "2026-03-05");
  assert.strictEqual(I.parseDate("05/03/2026", "MDY").value, "2026-05-03");
  assert.strictEqual(I.parseDate("31.12.2026 18:15", "DMY").value, "2026-12-31T18:15");
  assert.strictEqual(I.parseDate("Nov 20", "YMD", { now: NOW }).value, "2026-11-20");
  assert.strictEqual(I.parseDate("Jan 3", "YMD", { now: NOW }).value, "2027-01-03");
  assert.strictEqual(I.parseDate("20 Nov 2026").value, "2026-11-20");
  assert.strictEqual(I.parseDate("2026-02-30"), null);
  assert.strictEqual(I.parseDate("tomorrow"), null);
  assert.strictEqual(I.parseDate("2026-11-20T08:00:00+0000", "YMD", { tz: "Asia/Tokyo" }).value, "2026-11-20T17:00");
});

// ------------------------------------------------------------ Todoist
console.log("Todoist");
const TODOIST = [
  "TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE,DURATION,DURATION_UNIT",
  "task,Inbox triage @admin,,1,1,Ann (1),,,en,Europe/London,,",
  ",,,,,,,,,,,",
  "section,Groceries,,,,,,,,,,",
  "task,Buy milk @errands @home,Semi-skimmed,4,1,Ann (1),,2026-11-20,en,Europe/London,,",
  "task,Check expiry date,,1,2,Ann (1),,,en,Europe/London,,",
  'task,"Ask about ""oat"" milk @shop",,1,3,Ann (1),,,en,Europe/London,,',
  "note,Remember the loyalty card,,,,Ann (1),,,,,,",
  "section,Health,,,,,,,,,,",
  "task,Take vitamins,,3,1,Ann (1),,every day,en,Europe/London,,",
  "task,Book dentist,,2,1,Ann (1),Bob,Nov 25,en,Europe/London,30,minute",
  "task,Plan trip,,1,1,Ann (1),,next payday,en,Europe/London,2,hour",
  "task,Email ann@example.com,,1,1,Ann (1),,20 Dec 2026,en,,,",
].join("\r\n");

test("Todoist: project per file, sections, next status, priorities", () => {
  const plan = I.todoist([{ name: "Personal [2203306141].csv", text: TODOIST }], { now: NOW });
  assert.strictEqual(plan.projects.length, 1);
  assert.strictEqual(plan.projects[0].name, "Personal");
  assert.deepStrictEqual(plan.projects[0].sections.map((s) => s.title), ["Groceries", "Health"]);
  assert.strictEqual(plan.tasks.length, 8);
  assert.ok(plan.tasks.every((t) => t.status === "next" && t.projectKey === plan.projects[0].key));
  const [triage, milk, , , vit, dentist, trip, email] = plan.tasks;
  assert.strictEqual(triage.sectionKey, undefined);
  assert.strictEqual(milk.sectionKey, plan.projects[0].sections[0].key);
  assert.strictEqual(vit.sectionKey, plan.projects[0].sections[1].key);
  assert.deepStrictEqual([triage.priority, milk.priority, vit.priority, dentist.priority], [0, 4, 3, 2]);
  assert.strictEqual(email.title, "Email ann@example.com");
  assert.deepStrictEqual(plan.counts, { projects: 1, tasks: 8, areas: 0, sections: 2, steps: 0 });
});
test("Todoist: labels, indented rows as sub-tasks (round 11, Todoist bug N3), notes on the task above", () => {
  const plan = I.todoist([{ name: "Personal.csv", text: TODOIST }], { now: NOW });
  const [, milk, expiry, oat, vit] = plan.tasks;
  assert.strictEqual(milk.title, "Buy milk");
  assert.deepStrictEqual(milk.tags, ["errands", "home"]);
  assert.deepStrictEqual(milk.steps, []);
  assert.strictEqual(milk.notes, "Semi-skimmed");
  assert.strictEqual(expiry.title, "Check expiry date"); assert.strictEqual(expiry.parentKey, milk.key);
  assert.strictEqual(oat.title, 'Ask about "oat" milk'); assert.strictEqual(oat.parentKey, expiry.key); assert.deepStrictEqual(oat.tags, ["shop"]);
  assert.strictEqual(oat.notes, "Remember the loyalty card");
  assert.strictEqual(oat.sectionKey, milk.sectionKey);
  assert.strictEqual(vit.parentKey, undefined);
  assert.deepStrictEqual(plan.tasks[0].tags, ["admin"]);
  assert.strictEqual(plan.tasks[0].title, "Inbox triage");
});
test("Todoist: dates, recurrence kept as text, duration, assignee", () => {
  const plan = I.todoist([{ name: "Personal.csv", text: TODOIST }], { now: NOW });
  const [, milk, , , vit, dentist, trip, email] = plan.tasks;
  assert.strictEqual(milk.due, "2026-11-20");
  assert.strictEqual(vit.due, null);
  assert.strictEqual(vit.recurrence, null);
  assert.match(vit.notes, /Todoist recurrence: every day/);
  assert.strictEqual(dentist.due, "2026-11-25");
  assert.strictEqual(dentist.estimate, 30);
  assert.strictEqual(dentist.assignee, "Bob");
  assert.strictEqual(trip.due, null);
  assert.match(trip.notes, /Todoist due: next payday/);
  assert.strictEqual(trip.estimate, 120);
  assert.strictEqual(email.due, "2026-12-20");
  assert.ok(plan.warnings.some((w) => /recurring/.test(w)));
  assert.ok(plan.warnings.some((w) => /could not be resolved/.test(w)));
});
test("Todoist: multiple files, LABELS column, non-CSV skipped", () => {
  const work = "TYPE,CONTENT,PRIORITY,INDENT,LABELS,DATE\ntask,Ship report,4,1,\"Deep Work,@office\",2026-11-18\n";
  const plan = I.todoist([{ name: "Personal.csv", text: TODOIST }, { name: "Work.csv", text: work }, { name: "readme.txt", text: "x" }, { name: "old.zip", text: "" }], { now: NOW });
  assert.deepStrictEqual(plan.projects.map((p) => p.name), ["Personal", "Work"]);
  const ship = plan.tasks.find((t) => t.title === "Ship report");
  assert.strictEqual(ship.projectKey, plan.projects[1].key);
  assert.deepStrictEqual(ship.tags, ["deep work", "office"]);
  assert.strictEqual(new Set(plan.tasks.map((t) => t.key)).size, plan.tasks.length);
  assert.ok(plan.warnings.some((w) => /non-CSV/.test(w)));
  assert.ok(plan.warnings.some((w) => /nested ZIP/.test(w)));
});

// ------------------------------------------------------------ TickTick
console.log("TickTick");
const TT_HEADER = '"Folder Name","List Name","Title","Kind","Tags","Content","Is Check list","Start Date","Due Date","Reminder","Repeat","Priority","Status","Created Time","Completed Time","Order","Timezone","Is All Day","Is Floating","Column Name","Column Order","View Mode","taskId","parentId"';
const TICKTICK = [
  '"Date: 2026-11-15+0000"',
  '"Version: 7.1"',
  '"Status: ',
  '0 Normal',
  '1 Completed',
  '2 Archived"',
  TT_HEADER,
  '"Work","Website","Write copy","TEXT","writing, Urgent","Hero + about page","N","2026-11-16T08:00:00+0000","2026-11-20T15:30:00+0000","TRIGGER:-PT15M","","5","0","2026-11-01T09:00:00+0000","","-1099511627776","Europe/Berlin","false","false","Doing","1","kanban","t1",""',
  '"Work","Website","Pick fonts","TEXT","","","N","","","","","0","1","2026-11-01T09:00:00+0000","2026-11-03T10:00:00+0000","1","Europe/Berlin","false","false","","","list","t2","t1"',
  '"Work","Website","Weekly sync","TEXT","","","N","","2026-11-16T23:00:00+0000","TRIGGER:P0DT9H0M0S","RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=TU","3","0","2026-11-01T09:00:00+0000","","2","Europe/Berlin","true","false","","","list","t3",""',
  '"","Inbox","Packing","CHECKLIST","travel","▫Passport\n▪Charger\n▫Socks","Y","","","","","1","0","","","3","Europe/Berlin","false","false","","","list","t4",""',
  '"Home","Chores","Old task","TEXT","","","N","","","","","0","2","","2026-10-01T10:00:00+0000","4","","false","false","","","list","t5",""',
  '"Home","Chores","Abandoned","TEXT","","","N","","","","RRULE:FREQ=MONTHLY;BYSETPOS=-1;BYDAY=FR","0","-1","","","5","","false","false","","","list","t6",""',
  '"Home","Chores","Recipe idea","NOTE","","Use more garlic","N","","","","","0","0","","","6","","false","false","","","list","t7",""',
].join("\n");

test("TickTick: preamble skipped, folders->areas, lists->projects, Inbox list no project", () => {
  const plan = I.ticktick(TICKTICK);
  assert.ok(!plan.error, plan.error);
  assert.deepStrictEqual(plan.areas.map((a) => a.name), ["Work", "Home"]);
  assert.deepStrictEqual(plan.projects.map((p) => [p.name, p.areaKey]), [["Website", "a1"], ["Chores", "a2"]]);
  assert.strictEqual(plan.tasks.length, 7); // the child row is a subtask (round 10, FULL-TICKTICK bug 2)
  const packing = plan.tasks.find((t) => t.title === "Packing");
  assert.strictEqual(packing.projectKey, undefined);
  assert.deepStrictEqual(plan.projects[0].sections.map((s) => s.title), ["Doing"]);
});
test("TickTick: fields — priority, tags, dates in source zone, reminders, child rows as subtasks", () => {
  const plan = I.ticktick(TICKTICK);
  const copy = plan.tasks.find((t) => t.title === "Write copy");
  assert.strictEqual(copy.priority, 3);
  assert.deepStrictEqual(copy.tags, ["writing", "urgent"]);
  assert.strictEqual(copy.notes, "Hero + about page");
  assert.strictEqual(copy.start, "2026-11-16T09:00");
  assert.strictEqual(copy.due, "2026-11-20T16:30");
  assert.deepStrictEqual(copy.reminders.map((r) => [r.type, r.anchor, r.offsetMin]), [["rel", "due", -15]]);
  const fonts = plan.tasks.find((t) => t.title === "Pick fonts"); // a subtask with its own fields, not a checklist step
  assert.strictEqual(fonts.parentKey, copy.key);
  assert.strictEqual(fonts.projectKey, copy.projectKey);
  assert.strictEqual(fonts.status, "done");
  assert.deepStrictEqual(copy.steps, []);
  assert.strictEqual(copy.status, "inbox");
  assert.strictEqual(copy.createdAt, Date.UTC(2026, 10, 1, 9));
  assert.strictEqual(copy.order, -1099511627776);
});
test("TickTick: all-day -> date-only (zone-aware), checklist kind, statuses", () => {
  const plan = I.ticktick(TICKTICK);
  const sync = plan.tasks.find((t) => t.title === "Weekly sync");
  assert.strictEqual(sync.due, "2026-11-17");
  assert.strictEqual(sync.priority, 2);
  assert.deepStrictEqual(sync.reminders.map((r) => [r.type, r.at]), [["abs", "2026-11-17T09:00"]]);
  const packing = plan.tasks.find((t) => t.title === "Packing");
  assert.deepStrictEqual(packing.steps.map((s) => [s.text, s.done]), [["Passport", false], ["Charger", true], ["Socks", false]]);
  assert.strictEqual(packing.taskMode, "list");
  assert.strictEqual(packing.priority, 1);
  const old = plan.tasks.find((t) => t.title === "Old task");
  assert.strictEqual(old.status, "archived");
  assert.strictEqual(old.completedAt, Date.UTC(2026, 9, 1, 10));
  const ab = plan.tasks.find((t) => t.title === "Abandoned");
  assert.strictEqual(ab.status, "archived");
  assert.strictEqual(ab.cancelled, true);
  assert.strictEqual(plan.tasks.find((t) => t.title === "Recipe idea").status, "reference");
});
test("TickTick: repeat rules via Recur, unsupported kept as note", () => {
  const plan = I.ticktick(TICKTICK);
  const sync = plan.tasks.find((t) => t.title === "Weekly sync");
  assert.strictEqual(sync.recurrence.freq, "week");
  assert.deepStrictEqual(sync.recurrence.byDay, [2]);
  const ab = plan.tasks.find((t) => t.title === "Abandoned");
  assert.strictEqual(ab.recurrence, null);
  assert.match(ab.notes, /TickTick repeat: RRULE:FREQ=MONTHLY;BYSETPOS/);
  assert.ok(plan.warnings.some((w) => /repeat rule/.test(w)));
});
test("TickTick: missing columns handled, no header -> error", () => {
  const plan = I.ticktick('"Version: 7.1"\n"List Name","Title"\n"Errands","Buy bread"\n');
  assert.strictEqual(plan.tasks.length, 1);
  assert.strictEqual(plan.tasks[0].priority, 0);
  assert.ok(I.ticktick("foo,bar\n1,2").error);
});

// ------------------------------------------------------------ Mindwtr CSV
console.log("Mindwtr CSV");
const MW = [
  "﻿title;Description;STATUS;Project;Section;Area;Contexts;Tags;Assigned To;Priority;Energy;Start Date;Due Date;Review Date;Completed At;Cancelled At;Created At;Checklist;Location;Order;ID;Recurrence;Colour",
  'Book the venue;"Needs 60 seats; ""big"" room";next;Team Offsite;Logistics;Work;@phone;#Offsite;Ana;high;high;2026-09-01;2026-09-12 14:30;2026-09-05;NULL;NULL;2026-08-01T10:00:00Z;[x] Shortlist venues|[ ] Call first choice|Sign contract;Berlin;2;offsite-1;FREQ=WEEKLY;red',
  'Draft the agenda;;;team offsite;Programme;Work;"computer, @computer";"#offsite, writing; #Offsite";;2;low;;2026-09-20;;;;;"line one\n[X] line two";;1;offsite-2;"FREQ=DAILY;X-MINDWTR-STRATEGY=FLUID";',
  "Buy a whiteboard;;;;;;@errands;;;;;;;;;;;;;;offsite-3;;",
  "Filed in area;;;;Orphan section;Home;;;;3;;;;;;;;;;;offsite-4;;",
  "Finished thing;;;;;;;;;;;;;;2026-09-02T08:00:00+02:00;;;;;;offsite-5;;",
  "Cancelled thing;;;;;;;;;;;;;;2026-09-02T08:00:00Z;2026-09-03T09:00:00Z;;;;;offsite-6;;",
  "Weird status;;someday-maybe;;;;;;;urgent;;;;;;;;;;;offsite-7;\"FREQ=MONTHLY;BYSETPOS=2\";",
  ";only a description;;;;;;;;;;;;;;;;;;;offsite-8;;",
  "Duplicate;;;;;;;;;;;;;;;;;;;;offsite-1;;",
  "Bad date;;;;;;;;;;;;31/31/2026;;;;;;;;offsite-9;;",
  ";;;;;;;;;;;;;;;;;;;;;;",
].join("\n");

test("Mindwtr CSV: semicolon, BOM, case-insensitive headers, unknown columns warned", () => {
  const plan = I.mindwtrCSV(MW, {});
  assert.ok(!plan.error);
  assert.strictEqual(plan.tasks.length, 8);
  assert.ok(plan.warnings.some((w) => /1 unknown column ignored: column 23 \(Colour\)/.test(w)), plan.warnings.join("|"));
  assert.ok(plan.warnings.some((w) => /dropped because the ID repeated/.test(w)));
  assert.ok(plan.warnings.some((w) => /empty title/.test(w)));
  assert.ok(plan.warnings.some((w) => /Section value/.test(w)));
  assert.ok(plan.warnings.some((w) => /imported to Inbox/.test(w)));
  assert.ok(plan.warnings.some((w) => /date value could not be parsed.*row 11 column 13/.test(w)), plan.warnings.join("|"));
});
test("Mindwtr CSV: projects, sections, areas", () => {
  const plan = I.mindwtrCSV(MW, {});
  assert.deepStrictEqual(plan.projects.map((p) => p.name), ["Team Offsite"]);
  assert.deepStrictEqual(plan.projects[0].sections.map((s) => s.title), ["Logistics", "Programme"]);
  assert.deepStrictEqual(plan.areas.map((a) => a.name), ["Work", "Home"]);
  assert.strictEqual(plan.projects[0].areaKey, "a1");
  const [venue, agenda, board, filed] = plan.tasks;
  assert.strictEqual(agenda.projectKey, venue.projectKey);
  assert.strictEqual(venue.areaKey, undefined);
  assert.strictEqual(board.projectKey, undefined);
  assert.strictEqual(filed.areaKey, "a2");
  assert.strictEqual(filed.sectionKey, undefined);
});
test("Mindwtr CSV: field values", () => {
  const plan = I.mindwtrCSV(MW, {});
  const [venue, agenda, board, filed, finished, cancelled, weird] = plan.tasks;
  assert.strictEqual(venue.notes, 'Needs 60 seats; "big" room');
  assert.deepStrictEqual([venue.status, agenda.status, board.status, filed.status], ["next", "next", "inbox", "inbox"]);
  assert.deepStrictEqual(venue.contexts, ["phone"]);
  assert.deepStrictEqual(agenda.contexts, ["computer"]);
  assert.deepStrictEqual(agenda.tags, ["offsite", "writing"]);
  assert.strictEqual(venue.assignee, "Ana");
  assert.deepStrictEqual([venue.priority, agenda.priority, filed.priority, weird.priority, board.priority], [3, 2, 1, 4, 0]);
  assert.deepStrictEqual([venue.energy, agenda.energy, board.energy], ["high", "low", null]);
  assert.deepStrictEqual([venue.start, venue.due, venue.reviewAt], ["2026-09-01", "2026-09-12T14:30", "2026-09-05"]);
  assert.strictEqual(venue.createdAt, Date.UTC(2026, 7, 1, 10));
  assert.deepStrictEqual(venue.steps.map((s) => [s.text, s.done]), [["Shortlist venues", true], ["Call first choice", false], ["Sign contract", false]]);
  assert.strictEqual(venue.taskMode, "list");
  assert.deepStrictEqual(agenda.steps.map((s) => [s.text, s.done]), [["line one", false], ["line two", true]]);
  assert.strictEqual(board.taskMode, "task");
  assert.strictEqual(venue.location, "Berlin");
  assert.deepStrictEqual([venue.order, agenda.order, board.order], [2, 1, null]);
  assert.strictEqual(finished.status, "done");
  assert.strictEqual(finished.completedAt, Date.UTC(2026, 8, 2, 6));
  assert.strictEqual(cancelled.status, "archived");
  assert.strictEqual(cancelled.cancelled, true);
  assert.strictEqual(cancelled.completedAt, null);
  assert.strictEqual(weird.status, "inbox");
  assert.strictEqual(venue.importId, "offsite-1");
  assert.strictEqual(venue.importIdKind, "id");
  assert.strictEqual(plan.tasks[7].due, null);
});
test("Mindwtr CSV: recurrence via Recur (fluid strategy, BYSETPOS rejected)", () => {
  const plan = I.mindwtrCSV(MW, {});
  const [venue, agenda, , , , , weird] = plan.tasks;
  assert.strictEqual(venue.recurrence.freq, "week");
  assert.strictEqual(venue.recurrence.strategy, "strict");
  assert.strictEqual(agenda.recurrence.freq, "day");
  assert.strictEqual(agenda.recurrence.strategy, "fluid");
  assert.strictEqual(weird.recurrence, null);
  assert.ok(plan.warnings.some((w) => /Recurrence rule could not be understood.*rows 8/.test(w)));
});
test("Mindwtr CSV: Title required, NULL title", () => {
  assert.ok(I.mindwtrCSV("Name,Status\nx,next").error);
  assert.ok(I.mindwtrCSV("").error);
  const plan = I.mindwtrCSV("Title,Status\nNULL,next\nReal,\n");
  assert.strictEqual(plan.tasks.length, 1);
});
test("Mindwtr CSV: idempotent re-import with ID column", () => {
  const first = I.mindwtrCSV(MW, {});
  const ids = new Set(first.tasks.map((t) => t.importId));
  const again = I.mindwtrCSV(MW, { existingIds: ids });
  assert.strictEqual(again.tasks.length, 0);
  assert.ok(again.warnings.some((w) => /8 rows skipped because they were already imported/.test(w)));
});
test("Mindwtr CSV: fingerprint idempotency without ID column", () => {
  const csv = "Title,Project\nA,P\nB,P\n";
  const first = I.mindwtrCSV(csv, {});
  assert.ok(first.tasks.every((t) => t.importIdKind === "fingerprint"));
  assert.notStrictEqual(first.tasks[0].importId, first.tasks[1].importId);
  const fps = new Set(first.tasks.map((t) => t.importId));
  assert.strictEqual(I.mindwtrCSV(csv, { existingFingerprints: fps }).tasks.length, 0);
  assert.strictEqual(I.mindwtrCSV("Title,Project\nA,P\nB2,P\n", { existingFingerprints: fps }).tasks.length, 2);
});
test("Mindwtr CSV: doc worked example (comma)", () => {
  const ex = [
    "Title,Description,Status,Project,Section,Area,Contexts,Tags,Priority,Start Date,Due Date,Checklist,ID",
    "Book the venue,Needs 60 seats,next,Team Offsite,Logistics,Work,@phone,#offsite,high,2026-09-01,2026-09-12,[x] Shortlist venues|[ ] Call first choice,offsite-1",
    'Draft the agenda,,next,Team Offsite,Programme,Work,@computer,"#offsite, #writing",medium,,2026-09-20,,offsite-2',
    "Buy a whiteboard,,inbox,,,,@errands,,,,,,offsite-3",
  ].join("\n");
  const plan = I.mindwtrCSV(ex);
  assert.deepStrictEqual([plan.counts.areas, plan.counts.projects, plan.counts.sections, plan.counts.tasks, plan.counts.steps], [1, 1, 2, 3, 2]);
  assert.deepStrictEqual(plan.warnings, []);
});
test("Mindwtr CSV: toMindwtrCSV round trip", () => {
  const areas = [{ id: "A1", name: "Work" }];
  const projects = [{ id: "P1", name: "Launch, v2", areaId: "A1", sections: [{ id: "S1", title: "Prep" }] }];
  const tasks = [
    { id: "T1", title: 'Write "launch" post', notes: "Line 1\nLine 2; with semicolon", status: "next", projectId: "P1", sectionId: "S1",
      contexts: ["computer", "work/meetings"], tags: ["blog"], assignee: "Kim", priority: 3, energy: "medium",
      start: "2026-11-16", due: "2026-11-20T17:00", reviewAt: "2026-11-18", createdAt: Date.UTC(2026, 10, 1, 9, 30),
      steps: [{ id: "x", text: "Outline", done: true }, { id: "y", text: "Draft / edit", done: false }], taskMode: "list",
      location: "Office", order: 3, recurrence: { freq: "week", interval: 2, byDay: [1, 4], strategy: "fluid", ends: { type: "never" } } },
    { id: "T2", title: "Loose idea", status: "someday", areaId: "A1", contexts: [], tags: [], priority: 1, steps: [] },
    { id: "T3", title: "Done thing", status: "done", completedAt: Date.UTC(2026, 10, 2, 12), steps: [] },
    { id: "T4", title: "Dropped", status: "archived", cancelled: true, archivedAt: Date.UTC(2026, 10, 3), steps: [] },
    { id: "T5", title: "Deleted", status: "next", deletedAt: 5, steps: [] },
  ];
  const csv = I.toMindwtrCSV({ tasks, projects, areas });
  assert.ok(csv.startsWith("ID,Title,"));
  const plan = I.mindwtrCSV(csv, {});
  assert.deepStrictEqual(plan.warnings, []);
  assert.strictEqual(plan.tasks.length, 4);
  const [t1, t2, t3, t4] = plan.tasks;
  assert.strictEqual(t1.importId, "T1");
  assert.strictEqual(t1.title, 'Write "launch" post');
  assert.strictEqual(t1.notes, "Line 1\nLine 2; with semicolon");
  assert.strictEqual(plan.projects[0].name, "Launch, v2");
  assert.strictEqual(plan.projects[0].areaKey, plan.areas[0].key);
  assert.strictEqual(plan.projects[0].sections[0].title, "Prep");
  for (const f of ["status", "assignee", "priority", "energy", "start", "due", "reviewAt", "createdAt", "taskMode", "location", "order"]) assert.deepStrictEqual(t1[f], tasks[0][f], f);
  assert.deepStrictEqual(t1.contexts, tasks[0].contexts);
  assert.deepStrictEqual(t1.tags, ["blog"]);
  assert.deepStrictEqual(t1.steps.map((s) => [s.text, s.done]), [["Outline", true], ["Draft / edit", false]]);
  assert.strictEqual(t1.recurrence.freq, "week");
  assert.strictEqual(t1.recurrence.interval, 2);
  assert.deepStrictEqual(t1.recurrence.byDay, [1, 4]);
  assert.strictEqual(t1.recurrence.strategy, "fluid");
  assert.strictEqual(t2.areaKey, plan.areas[0].key);
  assert.strictEqual(t2.status, "someday");
  assert.strictEqual(t2.priority, 1);
  assert.strictEqual(t3.status, "done");
  assert.strictEqual(t3.completedAt, Date.UTC(2026, 10, 2, 12));
  assert.strictEqual(t4.cancelled, true);
  assert.strictEqual(t4.archivedAt, Date.UTC(2026, 10, 3));
  // re-import of the export is a no-op
  const again = I.mindwtrCSV(csv, { existingIds: new Set(["T1", "T2", "T3", "T4"]) });
  assert.strictEqual(again.tasks.length, 0);
});

// ------------------------------------------------------------ Generic CSV
console.log("Generic CSV");
const GEN = [
  "Task;Notes;Due date;Priority;Tags;List;Reminder;Completed;Extra",
  "Pay rent;Bank transfer;01/12/2026;high;home, money;Household;30/11/2026 09:00;no;x",
  "Call plumber;;15/11/2026;2;home;Household;25/11/2026;yes;y",
  "Fix bug 42;;;urgent;Work,Dev;Job;;done;z",
  ";skipped;;;;;;;",
].join("\n");
test("csvDetect: delimiter, headers, mapping, DMY", () => {
  const d = I.csvDetect(GEN);
  assert.strictEqual(d.delimiter, ";");
  assert.strictEqual(d.headers[0], "Task");
  assert.strictEqual(d.rows.length, 5);
  assert.deepStrictEqual(d.suggestedMap, { 0: "title", 1: "description", 2: "due", 3: "priority", 4: "labels", 5: "project", 6: "reminder", 7: "done", 8: "ignore" });
  assert.strictEqual(d.dateFormat, "DMY");
  assert.strictEqual(I.csvDetect("name,deadline\nA,2026-03-04\n").dateFormat, "YMD");
  assert.strictEqual(I.csvDetect("name,when\nA,3/14/2026\n").dateFormat, "MDY");
  assert.strictEqual(I.csvDetect("name,when\nA,3/14/2026\n").suggestedMap[1], "due");
});
test("csvBuild: projects per distinct value, priority, labels, done, reminders", () => {
  const d = I.csvDetect(GEN);
  const plan = I.csvBuild(d.allRows, { map: d.suggestedMap, dateFormat: d.dateFormat, hasHeader: true, now: NOW });
  assert.deepStrictEqual(plan.projects.map((p) => p.name), ["Household", "Job"]);
  assert.strictEqual(plan.tasks.length, 3);
  const [rent, plumber, bug] = plan.tasks;
  assert.strictEqual(rent.due, "2026-12-01");
  assert.strictEqual(rent.notes, "Bank transfer");
  assert.deepStrictEqual([rent.priority, plumber.priority, bug.priority], [3, 2, 4]);
  assert.deepStrictEqual(bug.tags, ["work", "dev"]);
  assert.deepStrictEqual(rent.reminders.map((r) => [r.type, r.at]), [["abs", "2026-11-30T09:00"]]);
  assert.deepStrictEqual(plumber.reminders, []);
  assert.strictEqual(rent.status, "next");
  assert.strictEqual(plumber.status, "done");
  assert.strictEqual(plumber.completedAt, NOW.getTime());
  assert.strictEqual(bug.status, "done");
  assert.ok(plan.warnings.some((w) => /without a title/.test(w)));
  assert.ok(plan.warnings.some((w) => /no time of day/.test(w)));
});
test("csvBuild: single project fallbacks, skipRows, no header, title required", () => {
  const rows = I.parseCSV("meta line\nA;x\nB;x\n", ";");
  let plan = I.csvBuild(rows, { map: { 0: "title", 1: "project" }, skipRows: 1, hasHeader: false, now: NOW });
  assert.deepStrictEqual(plan.projects.map((p) => p.name), ["x"]);
  assert.strictEqual(plan.tasks.length, 2);
  plan = I.csvBuild(rows, { map: { 0: "title" }, skipRows: 1, hasHeader: false, now: NOW });
  assert.deepStrictEqual(plan.projects.map((p) => p.name), ["Imported from CSV"]);
  assert.ok(I.csvBuild(rows, { map: { 0: "description" } }).error);
});

// ------------------------------------------------------------ Backup
console.log("Backup");
test("backup: validation", () => {
  assert.strictEqual(I.backup("{nope").ok, false);
  assert.strictEqual(I.backup("[]").ok, false);
  assert.strictEqual(I.backup({ version: 2, projects: [] }).ok, false);
  assert.strictEqual(I.backup({ version: 2, tasks: [{ title: "x" }] }).ok, false);
  assert.strictEqual(I.backup({ version: 2, tasks: [], projects: "x" }).ok, false);
  const r = I.backup(JSON.stringify({ version: 1, tasks: [{ id: "a", title: "A", status: "done" }, { id: "b", title: "B", deletedAt: 1 }], projects: [{ id: "p", name: "P" }], areas: [], settings: {} }));
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual([r.summary.tasks, r.summary.deletedTasks, r.summary.projects, r.summary.doneTasks], [1, 1, 1, 1]);
  assert.ok(r.warnings.some((w) => /version 1/.test(w)));
  assert.deepStrictEqual(I.backup({ version: 2, tasks: [], projects: [] }).warnings, []);
});
test("mergeBackup: newer wins, local deletions stick, adds both ways", () => {
  const local = {
    version: 2, settings: { theme: "dark" },
    tasks: [
      { id: "1", title: "local newer", updatedAt: 200 },
      { id: "2", title: "local older", updatedAt: 100 },
      { id: "3", title: "deleted here", updatedAt: 100, deletedAt: 150 },
      { id: "4", title: "only local", updatedAt: 1 },
    ],
    projects: [{ id: "p1", name: "P", updatedAt: 5 }],
  };
  const incoming = {
    version: 2, settings: { theme: "light" },
    tasks: [
      { id: "1", title: "incoming older", updatedAt: 100 },
      { id: "2", title: "incoming newer", updatedAt: 300 },
      { id: "3", title: "revived?", updatedAt: 999 },
      { id: "5", title: "only incoming", updatedAt: 7 },
    ],
    projects: [{ id: "p1", name: "P renamed", updatedAt: 9 }],
    areas: [{ id: "a1", name: "Area", updatedAt: 1 }],
  };
  const { data, stats } = I.mergeBackupWithStats(local, incoming);
  assert.deepStrictEqual(data.tasks.map((t) => t.title), ["local newer", "incoming newer", "deleted here", "only local", "only incoming"]);
  assert.strictEqual(data.projects[0].name, "P renamed");
  assert.deepStrictEqual(data.areas.map((a) => a.id), ["a1"]);
  assert.deepStrictEqual(data.settings, { theme: "dark" });
  assert.deepStrictEqual([stats.added, stats.updated], [1, 1]);
  assert.deepStrictEqual(I.mergeBackup(local, incoming), data);
  assert.strictEqual(local.tasks[1].title, "local older"); // input not mutated
});

// ------------------------------------------------------------ DGT GTD
console.log("DGT GTD JSON");
const DGT = {
  version: 3,
  FOLDER: [{ id: 1, title: "Work" }, { id: 2, title: "Personal" }],
  CONTEXT: [{ id: 10, title: "@Phone" }, { id: 11, title: "Office" }],
  TAG: [{ id: 20, title: "Urgent" }],
  TASK: [
    { id: 100, type: 1, title: "Launch site", folder: 1, status: 2 },
    { id: 101, type: 0, title: "Write copy", parent: 100, context: "10,11", tag: "20", priority: 3, duedate: "2026-11-20", note: "Hero + pricing", status: 1 },
    { id: 102, type: 0, title: "Old done task", parent: 100, completed: 1762000000000, status: 1 },
    { id: 103, type: 2, title: "Packing list", folder: 2 },
    { id: 104, type: 3, title: "Passport", parent: 103, completed: 1762000000 },
    { id: 105, type: 3, title: "Charger", parent: 103 },
    { id: 106, type: 0, title: "Water plants", duedate: "2026-11-16", repeat_new: "Every 2 weeks" },
    { id: 107, type: 0, title: "Odd repeat", duedate: "2026-11-16", repeat_new: "Every last weekday of Q" },
    { id: 108, type: 0, title: "Wait for Ana", status: 5 },
    { id: 109, type: 0, title: "Ideas", status: 8, folder: 2 },
    { id: 110, type: 0, title: "Dropped", status: 9 },
    { id: 111, type: 0, title: "" },
  ],
};
test("dgtGTD maps folders→areas, projects, checklists, contexts, tags, statuses", () => {
  const p = I.dgtGTD(JSON.stringify(DGT));
  assert.ok(!p.error, p.error);
  assert.deepStrictEqual(p.areas.map((a) => a.name), ["Work", "Personal"]);
  assert.deepStrictEqual(p.projects.map((x) => [x.name, x.areaKey]), [["Launch site", p.areas[0].key]]);
  const by = Object.fromEntries(p.tasks.map((t) => [t.title, t]));
  assert.strictEqual(by["Write copy"].projectKey, p.projects[0].key);
  assert.deepStrictEqual(by["Write copy"].contexts, ["phone", "office"]);
  assert.deepStrictEqual(by["Write copy"].tags, ["urgent"]);
  assert.strictEqual(by["Write copy"].priority, 3);
  assert.strictEqual(by["Write copy"].due, "2026-11-20");
  assert.strictEqual(by["Write copy"].status, "next");
  assert.strictEqual(by["Write copy"].notes, "Hero + pricing");
  assert.strictEqual(by["Old done task"].status, "done");
  assert.strictEqual(by["Old done task"].completedAt, 1762000000000);
  assert.strictEqual(by["Packing list"].taskMode, "list");
  assert.strictEqual(by["Packing list"].areaKey, p.areas[1].key);
  assert.deepStrictEqual(by["Packing list"].steps.map((s) => [s.text, s.done]), [["Passport", true], ["Charger", false]]);
  assert.strictEqual(by["Water plants"].recurrence.freq, "week");
  assert.strictEqual(by["Water plants"].recurrence.interval, 2);
  assert.strictEqual(by["Odd repeat"].recurrence, null);
  assert.ok(/DGT repeat: Every last weekday of Q/.test(by["Odd repeat"].notes));
  assert.strictEqual(by["Wait for Ana"].status, "waiting");
  assert.strictEqual(by["Ideas"].status, "someday");
  assert.strictEqual(by["Dropped"].status, "archived"); assert.strictEqual(by["Dropped"].cancelled, true);
  assert.ok(!by[""]);
  assert.strictEqual(p.counts.tasks, 8); assert.strictEqual(p.counts.steps, 2);
  assert.ok(p.warnings.some((w) => /repeat rule/.test(w)) && p.warnings.some((w) => /without a title/.test(w)));
});
test("dgtGTD accepts lowercase/plural collections, epoch-second dates and rejects non-DGT JSON", () => {
  const p = I.dgtGTD({ tasks: [{ id: "a", title: "Timed", duedate: Math.floor(new Date(2026, 10, 20, 15, 30).getTime() / 1000) }, { id: "b", title: "Dated", due_date: new Date(2026, 10, 21).getTime() }] });
  assert.strictEqual(p.tasks[0].due, "2026-11-20T15:30");
  assert.strictEqual(p.tasks[1].due, "2026-11-21");
  assert.strictEqual(p.tasks[0].status, "inbox");
  assert.ok(I.dgtGTD("{nope").error);
  assert.ok(I.dgtGTD(JSON.stringify({ hello: 1 })).error);
  const again = I.dgtGTD(DGT, { existingIds: new Set(["dgt:101"]) });
  assert.ok(!again.tasks.some((t) => t.title === "Write copy"));
  const malformed = I.dgtGTD(JSON.stringify({ tasks: [{ id: "a", title: [{ toString: {} }] }, { id: "b", title: "Keep" }] }));
  assert.deepStrictEqual(malformed.tasks.map(t => t.title), ["Keep"]);
  assert.ok(malformed.warnings.some(w => /without a title skipped/.test(w)));
});

test("PLB-04 Asana CSV export: Name is the title, Assignee and Completed At are mapped (Plane audit bug 4)", () => {
  const csv = "Task ID,Created At,Completed At,Last Modified,Name,Section/Column,Assignee,Assignee Email,Start Date,Due Date,Tags,Notes,Projects,Parent task\n" +
    "1201,2026-11-01,,2026-11-02,Write launch email,To do,Priya Shah,priya@example.com,2026-11-18,2026-11-20,marketing,Draft it,Launch,\n" +
    "1202,2026-11-01,2026-11-10,2026-11-10,Book venue,Done,Sam,sam@example.com,,2026-11-12,,,Launch,\n";
  const det = I.csvDetect(csv);
  const m = h => det.suggestedMap[det.headers.indexOf(h)];
  assert.strictEqual(m("Name"), "title"); assert.strictEqual(m("Task ID"), "ignore"); assert.strictEqual(m("Assignee"), "assignee");
  assert.strictEqual(m("Assignee Email"), "ignore"); assert.strictEqual(m("Completed At"), "done"); assert.strictEqual(m("Created At"), "ignore");
  const p = I.csvBuild(det.allRows, { map: det.suggestedMap, dateFormat: det.dateFormat, hasHeader: true, now: new Date(2026, 10, 16) });
  const a = p.tasks.find(t => t.title === "Write launch email"), b = p.tasks.find(t => t.title === "Book venue");
  assert.ok(a && b, "titles from Name");
  assert.strictEqual(a.assignee, "Priya Shah"); assert.strictEqual(a.status, "next"); assert.strictEqual(a.due, "2026-11-20");
  assert.strictEqual(b.status, "done"); assert.strictEqual(new Date(b.completedAt).getDate(), 10);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
