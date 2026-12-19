/* Tests for js/core/parse.js — run: node test/parse.test.js */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
const { QuickAdd, Filter } = require("../js/core/parse.js");

const NOW = new Date(2026, 10, 15, 10, 0); // Sunday 15 Nov 2026 10:00
const projects = [
  { id: "fam", name: "Family" }, { id: "home", name: "Home" }, { id: "reno", name: "Home Reno" },
  { id: "move", name: "Office Move" }, { id: "work", name: "Work Stuff" },
];
const areas = [{ id: "aw", name: "Work" }, { id: "ap", name: "Personal" }, { id: "as", name: "Side Gigs" }];
const people = ["Jim Smith", "Tom", "Anna Lee"];

let pass = 0, fail = 0;
const failures = [];
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${e.message.split("\n").join("\n    ")}`); }
}
const opts = (mode, extra) => Object.assign({ mode, now: NOW, projects, areas, people }, extra || {});
const stripIds = rs => rs.map(r => { const c = Object.assign({}, r); delete c.id; return c; });
const RULE_KEYS = ["freq", "interval", "byDay", "byMonthDay", "nthWeekday", "lastWeekdayOfMonth"];

/* expected: partial object. Special keys:
 *   absent: [keys that must not be present]
 *   recurrence: compared on RULE_KEYS (+strategy if given)
 *   reminders: compared without ids
 *   warn: true -> at least one warning; false -> none
 *   chips: array of [kind, label] that must be present
 */
function qa(mode, input, expected, extra) {
  test(`[${mode}] ${JSON.stringify(input)}${extra ? " " + JSON.stringify(extra.settings || {}) : ""}`, () => {
    const r = QuickAdd.parse(input, opts(mode, extra));
    for (const [k, v] of Object.entries(expected)) {
      if (k === "absent") { v.forEach(a => assert.ok(!(a in r), `key "${a}" should be absent, got ${JSON.stringify(r[a])}`)); continue; }
      if (k === "warn") { assert.strictEqual(r.warnings.length > 0, v, `warnings: ${JSON.stringify(r.warnings)}`); continue; }
      if (k === "chips") { v.forEach(([kind, label]) => assert.ok(r.chips.some(c => c.kind === kind && (label == null || c.label === label)), `missing chip ${kind}:${label} in ${JSON.stringify(r.chips)}`)); continue; }
      if (k === "reminders") { assert.deepStrictEqual(stripIds(r.reminders), v); continue; }
      if (k === "recurrence") {
        if (v === null) { assert.ok(!r.recurrence, "unexpected recurrence"); continue; }
        assert.ok(r.recurrence, "missing recurrence");
        for (const rk of RULE_KEYS.concat(["strategy"])) if (rk in v) assert.deepStrictEqual(r.recurrence[rk], v[rk], `recurrence.${rk}`);
        continue;
      }
      assert.deepStrictEqual(r[k], v, `${k}: got ${JSON.stringify(r[k])} expected ${JSON.stringify(v)} (full: ${JSON.stringify(r)})`);
    }
  });
}

/* ======================= QuickAdd: trellis ======================= */
qa("trellis", "Call mom tomorrow 5pm p1 #Family @phone every week ~15m *", {
  title: "Call mom", due: "2026-11-16T17:00", priority: 4, projectId: "fam", contexts: ["phone"], estimate: 15, starred: true,
  recurrence: { freq: "week", interval: 1 }, absent: ["newProjectName", "status"], warn: false,
  chips: [["project", "Family"], ["due", "Tomorrow 5:00 PM"], ["priority", "Urgent"], ["context", "@phone"], ["estimate", "15 min"], ["starred", "Important"], ["repeat", null]],
});
qa("trellis", "Plan Monday standup", { title: "Plan standup", due: "2026-11-16" });
qa("trellis", "Buy sun cream", { title: "Buy sun cream", absent: ["due"] });
qa("trellis", "Mow lawn on sun", { title: "Mow lawn", due: "2026-11-22" });
qa("trellis", "Groceries next sat", { title: "Groceries", due: "2026-11-21" });
qa("trellis", "Wed meeting notes", { title: "Wed meeting notes", absent: ["due"] });
qa("trellis", "Report fri", { title: "Report", due: "2026-11-20" });
qa("trellis", "Taxes #fin", { title: "Taxes", newProjectName: "fin", absent: ["projectId"], chips: [["project", "fin (new project)"]] });
qa("trellis", "Paint #home_reno", { projectId: "reno", title: "Paint" });
qa("trellis", "Paint #home-r", { projectId: "reno" });
qa("trellis", "Fix sink #ho", { projectId: "home" }); // exact-norm first, then prefix: "ho" → first prefix match "Home"
qa("trellis", "Read +Book +reading @Home", { title: "Read", tags: ["book", "reading"], contexts: ["home"] });
qa("trellis", "a p2", { priority: 3, title: "a" });
qa("trellis", "a p3", { priority: 2 });
qa("trellis", "a p4", { priority: 0, chips: [["priority", "None"]] });
qa("trellis", "a p5", { title: "a p5", absent: ["priority"] });
qa("trellis", "Think ~2h", { estimate: 120, title: "Think" });
qa("trellis", "Think ~1h30m", { estimate: 90 });
qa("trellis", "Think ~45", { estimate: 45 });
qa("trellis", "Think ~soon", { title: "Think ~soon", absent: ["estimate"], warn: true });
qa("trellis", "Filing !low", { energy: "low", title: "Filing" });
qa("trellis", "Filing !med", { energy: "medium", chips: [["energy", "Medium energy"]] });
qa("trellis", "Quote w:Bob_Jones", { assignee: "Bob Jones", status: "waiting", title: "Quote", chips: [["person", "Waiting for Bob Jones"]] });
qa("trellis", "Idea /someday", { status: "someday", title: "Idea" });
qa("trellis", "Manual /ref", { status: "reference" });
qa("trellis", "Pay /myday", { myDay: "2026-11-15", title: "Pay", absent: ["status"] });
qa("trellis", "Deep work /focus", { focused: true });
qa("trellis", "Stretch daily", { recurrence: { freq: "day", interval: 1 }, due: "2026-11-15", title: "Stretch" });
qa("trellis", "Gym every mon, thu", { recurrence: { freq: "week", byDay: [1, 4] }, due: "2026-11-16", title: "Gym" });
qa("trellis", "Standup every weekday at 9:30am", { recurrence: { freq: "week", byDay: [1, 2, 3, 4, 5] }, due: "2026-11-16T09:30", title: "Standup" });
qa("trellis", "Water plants every day at 9am", { due: "2026-11-16T09:00" }); // 9am already passed today
qa("trellis", "Water plants every day at 11am", { due: "2026-11-15T11:00" });
qa("trellis", "Rent every 15th", { recurrence: { freq: "month", byMonthDay: [15] }, due: "2026-11-15" });
qa("trellis", "Review every last friday", { recurrence: { freq: "month", nthWeekday: { n: -1, wd: 5 } }, due: "2026-11-27" });
qa("trellis", "Meds every 4 hours", { recurrence: { freq: "hour", interval: 4 }, due: "2026-11-15T11:00" });
qa("trellis", "Haircut every 6 weeks after completion", { recurrence: { freq: "week", interval: 6, strategy: "fluid" }, title: "Haircut" });
qa("trellis", "Sync every other week", { recurrence: { freq: "week", interval: 2 } });
qa("trellis", "Call at 5pm", { due: "2026-11-15T17:00", title: "Call" });
qa("trellis", "Call 9am", { due: "2026-11-16T09:00" });
qa("trellis", "Call 17:00", { due: "2026-11-15T17:00" });
qa("trellis", "Ping r:9am", { reminders: [{ type: "abs", at: "2026-11-16T09:00" }], title: "Ping", absent: ["due"] });
qa("trellis", "Ping tomorrow r:8am", { due: "2026-11-16", reminders: [{ type: "abs", at: "2026-11-16T08:00" }] });
qa("trellis", "Ping tomorrow 3pm r:30m", { reminders: [{ type: "rel", anchor: "due", offsetMin: -30 }] });
qa("trellis", "Ping r:2h", { reminders: [{ type: "abs", at: "2026-11-15T12:00" }] });
qa("trellis", "Ping tomorrow r:1d", { reminders: [{ type: "abs", at: "2026-11-16T10:00" }] }); // due not timed → absolute
qa("trellis", "Ping tomorrow 4pm r:due", { reminders: [{ type: "rel", anchor: "due", offsetMin: 0 }], chips: [["remind", "At due time"]] });
qa("trellis", "Ping r:xyz", { title: "Ping r:xyz", reminders: [], warn: true });
qa("trellis", "Alias /due:friday /priority:high /energy:low /note:call back", { due: "2026-11-20", priority: 3, energy: "low", notes: "call back", title: "Alias" });
qa("trellis", "Escaped \\#notaproject \\@x", { title: "Escaped #notaproject @x", absent: ["newProjectName"], contexts: [] });
qa("trellis", "Lunch tomorrow", { due: "2026-11-16T12:00" }, { settings: { defaultDueTime: "12:00" } });
qa("trellis", "Lunch tomorrow", { due: "2026-11-16", title: "Lunch" });
qa("trellis", "Lunch tomorrow", { title: "Lunch tomorrow", absent: ["due"] }, { settings: { detectDates: false } });
qa("trellis", "Pay invoice 2026-12-01", { due: "2026-12-01", title: "Pay invoice" });
qa("trellis", "Trip 26.06.", { due: "2027-06-26" });
qa("trellis", "Trip 26.06.2026", { due: "2026-06-26" });
qa("trellis", "Visa 17/02/2027", { due: "2027-02-17" });
qa("trellis", "Party Dec 24", { due: "2026-12-24", title: "Party" });
qa("trellis", "Party 3 March", { due: "2027-03-03" });
qa("trellis", "Party Feb 29 2028", { due: "2028-02-29" });
qa("trellis", "Bills 20th", { due: "2026-11-20" });
qa("trellis", "Bills 3rd", { due: "2026-12-03" });
qa("trellis", "Bills the 31st", { due: "2026-12-31" });
qa("trellis", "Ship today", { due: "2026-11-15" });
qa("trellis", "Ship tod", { due: "2026-11-15" });
qa("trellis", "Movie tonight", { due: "2026-11-15T20:00", chips: [["due", "Today 8:00 PM"]] });
qa("trellis", "Ship tmrw", { due: "2026-11-16" });
qa("trellis", "Plan next week", { due: "2026-11-16", title: "Plan" });
qa("trellis", "Plan next week", { due: "2026-11-22" }, { settings: { weekStart: 0 } });
qa("trellis", "Hike this weekend", { due: "2026-11-21" });
qa("trellis", "Email later this week", { due: "2026-11-17" });
qa("trellis", "Budget next month", { due: "2026-12-01" });
qa("trellis", "Invoice end of month", { due: "2026-11-30" });
qa("trellis", "Renew in 3 days", { due: "2026-11-18" });
qa("trellis", "Renew in two weeks", { due: "2026-11-29" });
qa("trellis", "Renew in a year", { due: "2027-11-15" });
qa("trellis", "Renew in 3 months", { due: "2027-02-15" });
qa("trellis", "Check oven in 30 minutes", { due: "2026-11-15T10:30" });
qa("trellis", "Check in an hour", { due: "2026-11-15T11:00", title: "Check" });
qa("trellis", "Review June report", { title: "Review June report", absent: ["due"] });
qa("trellis", "Watch a 30-minute lecture", { title: "Watch a 30-minute lecture", absent: ["due", "estimate"] });
qa("trellis", "Meet on Feb 17 at 2:30pm", { due: "2027-02-17T14:30", title: "Meet" });
qa("trellis", "", { title: "" });

/* ======================= QuickAdd: mindwtr ======================= */
qa("mindwtr", "Dentist Jun 23 6pm", { title: "Dentist", due: "2027-06-23T18:00" });
qa("mindwtr", "Dentist Jun 23 6pm", { title: "Dentist Jun 23 6pm", due: "2027-06-23T18:00" }, { settings: { cleanDates: false } });
qa("mindwtr", "Grab a coffee with Marta Jun 23 6pm", { title: "Grab a coffee with Marta", due: "2027-06-23T18:00" });
qa("mindwtr", "Dentist Jun 23 6pm", { title: "Dentist Jun 23 6pm", absent: ["due"] }, { settings: { detectDates: false } });
qa("mindwtr", "Review June report", { title: "Review June report", absent: ["due"] });
qa("mindwtr", "Plan Monday standup", { title: "Plan Monday standup", absent: ["due"] }); // not at the end → untouched
qa("mindwtr", "Report friday", { title: "Report", due: "2026-11-20" });
qa("mindwtr", "Report /due:friday tomorrow", { title: "Report tomorrow", due: "2026-11-20" }); // explicit wins, phrase stays
qa("mindwtr", "Call dentist /due:tomorrow 3pm /remind-due:1d", { title: "Call dentist", due: "2026-11-16T15:00", reminders: [{ type: "rel", anchor: "due", offsetMin: -1440 }] });
qa("mindwtr", "Call dentist /due:tomorrow /remind-due:1d", { title: "Call dentist /remind-due:1d", reminders: [], warn: true });
qa("mindwtr", "X /due:tomorrow 3pm /remind-due:8d", { reminders: [], warn: true });
qa("mindwtr", "X /due:tomorrow 3pm /remind-due:1w", { reminders: [{ type: "rel", anchor: "due", offsetMin: -10080 }] });
qa("mindwtr", "X /due:tomorrow 3pm /remind-due:0m", { title: "X", reminders: [], warn: false, chips: [["remind", "No due reminder"]] });
qa("mindwtr", "Meeting /start:tomorrow 10am /remind-start:30m", { title: "Meeting", start: "2026-11-16T10:00", reminders: [{ type: "rel", anchor: "start", offsetMin: -30 }], absent: ["due"] });
qa("mindwtr", "Meeting /start:tomorrow 10am /remind-start:20m", { reminders: [], warn: true, title: "Meeting /remind-start:20m" });
qa("mindwtr", "Task /review:next week", { reviewAt: "2026-11-16", title: "Task" });
qa("mindwtr", "Task /start:monday", { start: "2026-11-16", absent: ["status"] });
qa("mindwtr", "Task /due:in 3 days", { due: "2026-11-18", title: "Task" });
qa("mindwtr", "Task /due:2025-01-15", { due: "2025-01-15" });
qa("mindwtr", "Task /due:26.06.2027", { due: "2027-06-26" });
qa("mindwtr", "Task /due:someday-ish", { title: "Task /due:someday-ish", absent: ["due"], warn: true });
qa("mindwtr", "Buy milk @errands", { contexts: ["errands"], title: "Buy milk" });
qa("mindwtr", "Ask @person/todd about it", { contexts: ["person/todd"], title: "Ask about it" });
qa("mindwtr", "Sort @\"Two words\" #\"two words\"", { contexts: ["two words"], tags: ["two words"], title: "Sort" });
qa("mindwtr", "Research topic #creative", { tags: ["creative"] });
qa("mindwtr", "Call vendor +Home", { projectId: "home", title: "Call vendor" });
qa("mindwtr", "Call vendor +Home Reno today", { projectId: "reno", title: "Call vendor", due: "2026-11-15" }); // longest match
qa("mindwtr", "+Office Move pack boxes", { projectId: "move", title: "pack boxes" });
qa("mindwtr", "+\"Office Move\" call Bob", { projectId: "move", title: "call Bob" });
qa("mindwtr", "+home reno paint", { projectId: "reno", title: "paint" });
// Mindwtr capture: a +Name that matches no project creates it (getting-started.md "Call vendor +HomeReno"; audit R2-03).
// This replaces the earlier rule that kept an unknown +Name in the title with a warning.
qa("mindwtr", "Plant +Garden", { title: "Plant", newProjectName: "Garden", absent: ["projectId"], warn: false, chips: [["project", "Garden (new project)"]] });
qa("mindwtr", "Call vendor +HomeReno", { title: "Call vendor", projectId: "reno", absent: ["newProjectName"] }); // existing "Home Reno" (spaces ignored)
qa("mindwtr", "Call vendor +Kitchen", { title: "Call vendor", newProjectName: "Kitchen", absent: ["projectId"] });
qa("mindwtr", "Plant +\"Big Garden\" soon", { title: "Plant soon", newProjectName: "Big Garden", absent: ["projectId"] });
qa("mindwtr", "Total +5 points", { title: "Total +5 points", absent: ["projectId", "newProjectName"] });
qa("mindwtr", "Call vendor +Home +Garden", { projectId: "home", title: "Call vendor +Garden", absent: ["newProjectName"] });
qa("mindwtr", "Plan roadmap !Work", { areaId: "aw", title: "Plan roadmap" });
qa("mindwtr", "Invoice !\"Side Gigs\"", { areaId: "as", title: "Invoice" });
qa("mindwtr", "Invoice !Side Gigs", { areaId: "as", title: "Invoice" });
qa("mindwtr", "Do /area:Personal", { areaId: "ap", title: "Do" });
qa("mindwtr", "Do /area:Nowhere", { title: "Do /area:Nowhere", warn: true, absent: ["areaId"] });
qa("mindwtr", "Wow! great !Nowhere", { title: "Wow! great !Nowhere", warn: true });
qa("mindwtr", "Ask %Jim for the budget /waiting", { assignee: "Jim", status: "waiting", title: "Ask for the budget" });
qa("mindwtr", "Ask %Jim Smith for the budget", { assignee: "Jim Smith", title: "Ask for the budget", absent: ["status"] });
qa("mindwtr", "%\"Mary Poppins\" send report", { assignee: "Mary Poppins", title: "send report" });
qa("mindwtr", "Lift /energy:high /priority:urgent", { energy: "high", priority: 4 });
qa("mindwtr", "Lift /priority:low", { priority: 1 });
qa("mindwtr", "Lift /priority:medium", { priority: 2 });
qa("mindwtr", "Lift /priority:extreme", { warn: true, absent: ["priority"], title: "Lift /priority:extreme" });
qa("mindwtr", "Read /estimate:45m", { estimate: 45, title: "Read" });
qa("mindwtr", "Read /estimate:1h30m", { estimate: 90 });
qa("mindwtr", "Read /duration:5m", { estimate: 5 });
qa("mindwtr", "Read /estimate:lots", { warn: true, absent: ["estimate"] });
qa("mindwtr", "Task /note:remember X /next", { notes: "remember X", status: "next", title: "Task" });
qa("mindwtr", "Task /note:see http://a.b/c ok", { notes: "see http://a.b/c ok", title: "Task" });
qa("mindwtr", "Docs /link:https://example.com/x", { links: [{ title: "example.com/x", url: "https://example.com/x" }], title: "Docs" });
qa("mindwtr", "a /inbox", { status: "inbox" });
qa("mindwtr", "a /reference", { status: "reference" });
qa("mindwtr", "a /done", { status: "done" });
qa("mindwtr", "a /archived", { status: "archived" });
qa("mindwtr", "Call \\@support /due:tomorrow", { title: "Call @support", contexts: [], due: "2026-11-16" });
qa("mindwtr", "Price \\#1 \\+tax \\!wow \\%off \\/next", { title: "Price #1 +tax !wow %off /next", absent: ["status", "assignee"], tags: [] });
qa("mindwtr", "Email me@example.com", { contexts: [], title: "Email me@example.com" });
qa("mindwtr", "Water plants every monday", { recurrence: { freq: "week", byDay: [1] }, due: "2026-11-16", title: "Water plants" });
qa("mindwtr", "Lunch tomorrow", { due: "2026-11-16T12:30" }, { settings: { defaultDueTime: "12:30" } });
qa("mindwtr", "Ship at 5pm", { due: "2026-11-15T17:00", title: "Ship" });
qa("mindwtr", "Ship 6pm tomorrow", { due: "2026-11-16T18:00", title: "Ship" });

/* ======================= QuickAdd: vikunja ======================= */
qa("vikunja", "Order packing supplies *logistics !3 tomorrow at 5pm", { title: "Order packing supplies", tags: ["logistics"], priority: 3, due: "2026-11-16T17:00" });
qa("vikunja", "Moving check-in +\"Office Move\" *urgent every week monday at 10am", {
  title: "Moving check-in", projectId: "move", tags: ["urgent"], recurrence: { freq: "week", interval: 1 }, due: "2026-11-16T10:00",
});
qa("vikunja", "Finalize seating chart *urgent *logistics @david in 5 days", { title: "Finalize seating chart", tags: ["urgent", "logistics"], assignee: "david", due: "2026-11-20" });
qa("vikunja", "Ask *\"waiting on others\"", { tags: ["waiting on others"], title: "Ask" });
qa("vikunja", "Ask @sarah @david", { assignee: "sarah", warn: true, title: "Ask" });
qa("vikunja", "\"Buy milk tomorrow\"", { title: "Buy milk tomorrow", absent: ["due"], tags: [] });
qa("vikunja", "  \"Plan *all !5 the things\"  ", { title: "Plan *all !5 the things", absent: ["priority"] });
qa("vikunja", "Buy \"milk\" tomorrow", { title: "Buy \"milk\"", due: "2026-11-16" });
qa("vikunja", "Pack +Personal", { title: "Pack +Personal", warn: true, absent: ["projectId"] });
qa("vikunja", "Pack +Home", { projectId: "home", title: "Pack" });
qa("vikunja", "Urgent !5", { priority: 5, chips: [["priority", "Do now"]] });
qa("vikunja", "Low !1", { priority: 1 });
qa("vikunja", "Wow !6", { title: "Wow !6", absent: ["priority"] });
qa("vikunja", "Report next monday at 17:00", { due: "2026-11-16T17:00", title: "Report" });
qa("vikunja", "Sweep every 3 days", { recurrence: { freq: "day", interval: 3 }, due: "2026-11-15" });
qa("vikunja", "Sweep every month", { recurrence: { freq: "month", interval: 1 } });
qa("vikunja", "Pay Feb 17", { due: "2027-02-17" });
qa("vikunja", "Pay 17/02/2027", { due: "2027-02-17" });
qa("vikunja", "Pay 17th", { due: "2026-11-17" });
qa("vikunja", "Call tuesday", { due: "2026-11-17" });
qa("vikunja", "Plan Monday standup", { title: "Plan standup", due: "2026-11-16" });
qa("vikunja", "Buy sun cream", { title: "Buy sun cream", absent: ["due"] });
qa("vikunja", "Call in 30 minutes", { due: "2026-11-15T10:30" });

/* ======================= QuickAdd: todoist ======================= */
qa("todoist", "Pay rent every 1st #Bills @money +Tom p2", { title: "Pay rent", newProjectName: "Bills", tags: ["money"], assignee: "Tom", priority: 3, recurrence: { freq: "month", byMonthDay: [1] }, due: "2026-12-01" });
qa("todoist", "Call #family @calls tomorrow 9am p1", { projectId: "fam", tags: ["calls"], planned: "2026-11-16T09:00", priority: 4, contexts: [] });
qa("todoist", "Brief +Anna Lee friday", { assignee: "Anna Lee", planned: "2026-11-20", title: "Brief" });
qa("todoist", "Brief +bob", { assignee: "bob" });
qa("todoist", "Review every weekday", { recurrence: { freq: "week", byDay: [1, 2, 3, 4, 5] }, due: "2026-11-16" });
qa("todoist", "Yoga every tue and thu at 7am", { recurrence: { freq: "week", byDay: [2, 4] }, due: "2026-11-17T07:00", title: "Yoga" });

/* ======================= parseBatch ======================= */
test("batch mindwtr: one task per line", () => {
  const b = QuickAdd.parseBatch("Buy milk @errands\n- Call Tom\n\n", opts("mindwtr"));
  assert.deepStrictEqual(b.map(x => x.parsed.title), ["Buy milk", "Call Tom"]);
  assert.deepStrictEqual(b.map(x => x.depth), [0, 0]);
});
test("batch mindwtr: blank line → one task", () => {
  const b = QuickAdd.parseBatch("Write the report\nfor Q3 budget\n\nand send it @work", opts("mindwtr"));
  assert.strictEqual(b.length, 1);
  assert.strictEqual(b[0].parsed.title, "Write the report for Q3 budget and send it");
  assert.deepStrictEqual(b[0].parsed.contexts, ["work"]);
});
test("batch vikunja: indentation depths and parents", () => {
  const b = QuickAdd.parseBatch("Plan moving day\n  Reserve loading dock\n  Notify all departments\n    Print department labels\nUnrelated *x", opts("vikunja"));
  assert.deepStrictEqual(b.map(x => x.depth), [0, 1, 1, 2, 0]);
  assert.deepStrictEqual(b.map(x => x.parent), [null, 0, 0, 2, null]);
  assert.deepStrictEqual(b[4].parsed.tags, ["x"]);
  assert.strictEqual(b[3].line, "Print department labels");
});
test("batch vikunja: tabs and list markers", () => {
  const b = QuickAdd.parseBatch("- Parent\n\t* Child one\n\t• Child two\n\t\t1. Grandchild\n[ ] Top two", opts("vikunja"));
  assert.deepStrictEqual(b.map(x => x.line), ["Parent", "Child one", "Child two", "Grandchild", "Top two"]);
  assert.deepStrictEqual(b.map(x => x.depth), [0, 1, 1, 2, 0]);
});
test("batch: dedent to intermediate level", () => {
  const b = QuickAdd.parseBatch("A\n    B\n        C\n    D", opts("trellis"));
  assert.deepStrictEqual(b.map(x => x.depth), [0, 1, 2, 1]);
  assert.deepStrictEqual(b.map(x => x.parent), [null, 0, 1, 0]);
});
test("help rows for every mode", () => {
  ["trellis", "mindwtr", "vikunja", "todoist"].forEach(m => {
    const h = QuickAdd.help(m);
    assert.ok(h.length >= 8, m);
    h.forEach(r => assert.ok(Array.isArray(r) && r.length === 2 && typeof r[0] === "string" && typeof r[1] === "string"));
  });
});
test("parseDate helper", () => {
  assert.strictEqual(QuickAdd.parseDate("tomorrow 3pm", NOW), "2026-11-16T15:00");
  assert.strictEqual(QuickAdd.parseDate("nonsense", NOW), null);
});
test("only set keys are present", () => {
  const r = QuickAdd.parse("Just a title", opts("trellis"));
  assert.deepStrictEqual(Object.keys(r).sort(), ["chips", "contexts", "links", "reminders", "tags", "title", "warnings"]);
});

/* ======================= Filter ======================= */
const fprojects = {
  fam: { name: "Family", parentId: null }, home: { name: "Home", parentId: null }, reno: { name: "Home Reno", parentId: "home" },
  kitchen: { name: "Kitchen", parentId: "reno", areaId: "aw" }, work: { name: "Work Stuff", parentId: null },
};
const fareas = { aw: { name: "Work" }, ap: { name: "Personal" } };
const ms = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const TASKS = [
  { id: "t1", title: "Call mom", status: "next", priority: 4, due: "2026-11-15", contexts: ["phone"], tags: ["family"], projectId: "fam", createdAt: ms(2026, 11, 1) },
  { id: "t2", title: "Paint kitchen", notes: "Use the blue paint", status: "next", priority: 2, due: "2026-11-15T09:00", start: "2026-11-10", contexts: ["home"], tags: ["diy"], projectId: "kitchen", estimate: 120, energy: "high", createdAt: ms(2026, 10, 1) },
  { id: "t3", title: "Weekly meeting prep", status: "waiting", priority: 3, due: "2026-11-20T14:00", contexts: ["work/meetings"], tags: ["health/diet", "urgent"], assignee: "Tom", projectId: "work", estimate: 30, recurrence: { freq: "week", interval: 1 }, createdAt: ms(2026, 11, 14), reminders: [{ id: "r", type: "rel", anchor: "due", offsetMin: -60 }] },
  { id: "t4", title: "Read book", status: "someday", priority: 0, contexts: [], tags: [], estimate: 15, energy: "low", createdAt: ms(2025, 1, 1) },
  { id: "t5", title: "File taxes", status: "done", priority: 4, due: "2026-11-10", completedAt: ms(2026, 11, 12, 9), contexts: ["computer"], tags: ["urgent"], projectId: "home", createdAt: ms(2026, 9, 1) },
  { id: "t6", title: "Old receipts", status: "archived", priority: 1, due: "2026-10-01", contexts: [], tags: [], createdAt: ms(2026, 9, 1), completedAt: ms(2026, 10, 2) },
  { id: "t7", title: "Deleted thing", status: "next", priority: 4, due: "2026-11-15", contexts: ["phone"], tags: ["urgent"], deletedAt: ms(2026, 11, 14), createdAt: ms(2026, 11, 1) },
  { id: "t8", title: "Inbox idea", status: "inbox", priority: 0, contexts: ["work"], tags: [], starred: true, myDay: "2026-11-15", focused: true, due: "2026-11-16T08:00", createdAt: ms(2026, 11, 15, 9), areaId: "ap" },
  { id: "t9", title: "Renew passport", status: "next", priority: 1, due: "2026-11-14", start: "2026-11-25T10:00", reviewAt: "2026-11-22", contexts: ["errands"], tags: [], location: "City office", createdAt: ms(2026, 11, 2), projectId: "reno", reminders: [{ id: "r2", type: "abs", at: "2026-11-13T09:00" }] },
];
const fctx = extra => Object.assign({ now: NOW, projects: fprojects, areas: fareas, includeNulls: false, weekStart: 1 }, extra || {});
function fq(query, ids, dialect, extra) {
  test(`filter ${JSON.stringify(query)}${extra ? " " + JSON.stringify(extra) : ""}`, () => {
    const f = Filter.compile(query, fctx(extra));
    if (dialect) assert.strictEqual(f.dialect, dialect, "dialect");
    assert.deepStrictEqual(f.errors, [], "errors");
    assert.deepStrictEqual(TASKS.filter(f.test).map(t => t.id), ids);
  });
}
function ferr(query, re, dialect) {
  test(`filter error ${JSON.stringify(query)}`, () => {
    const errs = Filter.validate(query, fctx());
    assert.ok(errs.some(e => re.test(e)), `errors: ${JSON.stringify(errs)}`);
    if (dialect) assert.strictEqual(Filter.dialect(query), dialect);
  });
}

// PLB-02 (Plane audit bug 2): a condition on a field the app doesn't have is an error, not a silent empty text search
ferr('colour = "red"', /Unknown field 'colour'/, "vikunja");
ferr("foo >= 3 && done = false", /Unknown field 'foo'/, "vikunja");
fq("time<30", ["t4"], "trellis");

// dialect detection
test("dialect detection", () => {
  const D = Filter.dialect;
  assert.strictEqual(D("done = false"), "vikunja");
  assert.strictEqual(D("dueDate < now"), "vikunja");
  assert.strictEqual(D("labels in urgent, logistics"), "vikunja");
  assert.strictEqual(D("a && b"), "vikunja");
  assert.strictEqual(D("status:next"), "mindwtr");
  assert.strictEqual(D("@home OR @work"), "mindwtr");
  assert.strictEqual(D("-context:@computer"), "mindwtr");
  assert.strictEqual(D("%Tom"), "mindwtr");
  assert.strictEqual(D("today | overdue"), "trellis");
  assert.strictEqual(D("#home & @phone"), "trellis");
  assert.strictEqual(D("time<=30"), "trellis");
  assert.strictEqual(D("energy:low"), "trellis");
  assert.strictEqual(D(""), "trellis");
});

// trellis dialect
fq("", ["t1", "t2", "t3", "t4", "t8", "t9"], "trellis");
fq("today", ["t1", "t2"], "trellis");
fq("overdue", ["t2", "t9"]); // t2 due today 09:00, already past at 10:00
fq("od | today", ["t1", "t2", "t9"]);
fq("tomorrow", ["t8"]);
fq("no date", ["t4"]);
fq("7 days", ["t1", "t2", "t3", "t8"]);
fq("p1", ["t1"]);
fq("p2", ["t3"]);
fq("p3", ["t2"]);
fq("p4", ["t4", "t8", "t9"]);
fq("#home", ["t9"]); // prefix: Home, Home Reno (t5 done excluded)
fq("#homereno", ["t9"]);
fq("@phone", ["t1"]);
fq("@work", ["t3", "t8"]); // hierarchical
fq("+urgent", ["t3"]);
fq("starred", ["t8"]);
fq("myday", ["t8"]);
fq("focused", ["t8"]);
fq("waiting", ["t3"]);
fq("done", ["t5"]);
fq("archived", ["t6"]);
fq("done | archived", ["t5", "t6"]);
fq("energy:low", ["t4"]);
fq("energy:high", ["t2"]);
fq("time<=30", ["t3", "t4"]);
fq("time>60", ["t2"]);
fq("time=15", ["t4"]);
fq("repeat", ["t3"]);
fq("no project", ["t4", "t8"]);
fq("no context", ["t4"]);
fq("paint", ["t2"]);
fq("blue", ["t2"]); // notes
fq("search:book", ["t4"]);
fq("today & @phone", ["t1"]);
fq("today | tomorrow & starred", ["t1", "t2", "t8"]); // & binds tighter
fq("(today | tomorrow) & !starred", ["t1", "t2"]);
fq("!today & !no date", ["t3", "t8", "t9"]);
fq("next & !(#home | p1)", ["t2"]); // t2 project Kitchen doesn't start with "home"

// mindwtr dialect
fq("status:next", ["t1", "t2", "t9"], "mindwtr");
fq("-status:next", ["t3", "t4", "t8"], "mindwtr");
fq("status:done", ["t5"]);
fq("context:@home", ["t2"], "mindwtr");
fq("context:work", ["t3", "t8"]);
fq("@work/meetings", ["t3"], "trellis"); // trellis dialect also hierarchical-exact here
fq("@work OR @phone", ["t1", "t3", "t8"], "mindwtr");
fq("tag:#health", ["t3"]);
fq("#health/diet status:waiting", ["t3"], "mindwtr");
fq("-tag:#urgent status:next", ["t1", "t2", "t9"]);
fq("assigned:Tom", ["t3"]);
fq("person:tom", ["t3"]);
fq("%Tom", ["t3"], "mindwtr");
fq("project:Home", ["t2", "t9"]); // includes descendants Home Reno and Kitchen
fq("project:\"Home Reno\"", ["t2", "t9"]);
fq("project:kitchen", ["t2"]);
fq("-project:Home status:next", ["t1"]);
fq("project:fam", ["t1"]); // by id
fq("area:Work", ["t2"]); // via project's area
fq("area:Personal", ["t8"]);
fq("location:office", ["t9"]);
fq("where:city", ["t9"]);
fq("id:t4", ["t4"]);
fq("-id:t4 status:someday", []);
fq("due:today", ["t1", "t2"]);
fq("due:tomorrow", ["t8"]);
fq("due:<=7d", ["t1", "t2", "t3", "t8", "t9"]);
fq("due:<=7d -due:<today", ["t1", "t2", "t3", "t8"]);
fq("due:>=today", ["t1", "t2", "t3", "t8"]);
fq("due:>today", ["t3", "t8"]);
fq("due:<today", ["t9"]);
fq("due:2026-11-20", ["t3"]);
fq("start:>=tomorrow", ["t9"]);
fq("start:<=today", ["t2"]);
fq("review:<=1w", ["t9"]);
fq("created:>=7d", ["t3", "t8"]); // created in the last 7 days
fq("created:<2026-01-01", ["t4"]);
fq("due:none status:someday", ["t4"]);
fq("call status:next", ["t1"]);
fq("\"meeting prep\"", ["t3"]);
fq("paint OR book", ["t2", "t4"]);
fq("status:next @phone OR status:someday", ["t1", "t4"]); // OR looser than implicit AND
fq("status:next,waiting -@home", ["t1", "t3", "t9"]);
fq("-paint status:next", ["t1", "t9"]);

// vikunja dialect
fq("done = false", ["t1", "t2", "t3", "t4", "t8", "t9"], "vikunja");
fq("done = true", ["t5", "t6"], "vikunja");
fq("done != true && priority >= 3", ["t1", "t3"]);
fq("dueDate < now", ["t1", "t2", "t9"]); // t1 date-only = start of today
fq("dueDate < now && done = false", ["t1", "t2", "t9"]);
fq("dueDate > now && dueDate < now+7d", ["t3", "t8"]);
fq("dueDate >= now/d && dueDate < now+1d/d", ["t1", "t2"]); // today
fq("dueDate < now-1M/M", []);
fq("dueDate >= now-1M/M && done = true", ["t5", "t6"]); // since 1 Oct
fq("dueDate >= now/M && done = true", ["t5"]); // since 1 Nov
fq("dueDate >= now/w && dueDate < now/w+1w", ["t1", "t2", "t9"]); // Mon 9 – Mon 16 Nov
fq("dueDate = 2026-11-20T14:00", ["t3"]);
fq("dueDate >= 2026-11-15||+1d", ["t3", "t8"]);
fq("dueDate >= 2026-11-11||+1w/d && dueDate < 2026-11-21", ["t3"]); // from Wed 18 Nov
fq("priority = 1 || priority = 2", ["t2", "t9"]);
fq("(priority = 1 || priority = 2) && dueDate <= now", ["t2", "t9"]);
fq("priority = 1 || priority = 2 && dueDate > now", ["t9"]); // && binds tighter: p1 || (p2 && future)
fq("priority in 3, 4", ["t1", "t3"]);
fq("priority not in 0, 4", ["t2", "t3", "t9"]);
fq("priority >= 3", ["t1", "t3", "t4", "t8"], "vikunja", { includeNulls: true }); // unset priority included
fq("labels in urgent", ["t3"]);
fq("labels in urgent, family", ["t1", "t3"]);
fq("labels = DIY", ["t2"]);
fq("labels != urgent", ["t1", "t2", "t4", "t8", "t9"]);
fq("labels not in urgent, diy", ["t1", "t4", "t8", "t9"]);
fq("labels like %ea%", ["t3"]);
fq("labels in urgent", ["t3", "t4", "t8", "t9"], "vikunja", { includeNulls: true });
fq("labels = urgent && done = true", ["t5"]);
fq("assignees in tom", ["t3"]);
fq("assignees = Tom", ["t3"]);
fq("assignees in sarah", ["t1", "t2", "t4", "t8", "t9"], "vikunja", { includeNulls: true });
fq("project = Home", ["t2", "t9"]);
fq("project = \"Home Reno\"", ["t2", "t9"]);
fq("project in fam, work", ["t1", "t3"]);
fq("project != Home", ["t1", "t3", "t4", "t8"]);
fq("percentDone = 0", ["t1", "t2", "t3", "t4", "t8", "t9"]);
fq("startDate > now", ["t9"]);
fq("startDate > now", ["t1", "t3", "t4", "t8", "t9"], "vikunja", { includeNulls: true });
fq("created > now-7d", ["t3", "t8"]);
fq("created > now-14d", ["t3", "t8", "t9"]);
fq("doneAt > 2026-11-01", ["t5"]);
fq("reminders < now", ["t9"]);
fq("reminders > now", ["t3"]);
fq("due_date < now && done = false", ["t1", "t2", "t9"]);
fq("title like %paint%", ["t2"]);

// validation / errors
ferr("dueDat < now", /Unknown field 'dueDat'\. Did you mean dueDate\?/, "vikunja");
ferr("priorty >= 3 && done = false", /Did you mean priority\?/);
ferr("done = maybe && priority > 1", /true or false/);
ferr("(done = false && priority > 1", /Missing closing parenthesis/);
ferr("dueDate < tomorroww && done = false", /Couldn't read the date/);
ferr("priority >= && done = false", /Missing value/);
ferr("labels > 3 && done = false", /can't be used with labels/);
ferr("status:nope", /Unknown status/, "mindwtr");
ferr("due:<=soon", /Couldn't read the date/, "mindwtr");
ferr("stauts:next", /Unknown search operator 'stauts:'\. Did you mean status:\?/, "mindwtr");
ferr("today & (p1", /Missing closing parenthesis/, "trellis");
ferr("energy:extreme", /Unknown energy/, "trellis");
test("broken vikunja query matches nothing", () => {
  const f = Filter.compile("dueDat < now && done = false", fctx());
  assert.ok(f.errors.length);
  assert.strictEqual(TASKS.filter(f.test).length, 0);
});
test("deleted tasks never match", () => {
  ["urgent", "@phone", "status:next", "done = false", "labels in urgent || done = true", "deleted", "today"].forEach(q => {
    const f = Filter.compile(q, fctx({ includeNulls: true }));
    assert.ok(!f.test(TASKS.find(t => t.id === "t7")), q);
  });
});
test("date math helper", () => {
  const dm = (v, ws) => Filter.dateMath(v, NOW, ws);
  assert.strictEqual(dm("now/d").getTime(), new Date(2026, 10, 15).getTime());
  assert.strictEqual(dm("now-1M/M").getTime(), new Date(2026, 9, 1).getTime());
  assert.strictEqual(dm("now+7d/d").getTime(), new Date(2026, 10, 22).getTime());
  assert.strictEqual(dm("now/w").getTime(), new Date(2026, 10, 9).getTime());
  assert.strictEqual(dm("now/w", 0).getTime(), new Date(2026, 10, 15).getTime());
  assert.strictEqual(dm("now/y").getTime(), new Date(2026, 0, 1).getTime());
  assert.strictEqual(dm("now+90m").getTime(), new Date(2026, 10, 15, 11, 30).getTime());
  assert.strictEqual(dm("now+1h/h").getTime(), new Date(2026, 10, 15, 11, 0).getTime());
  assert.strictEqual(dm("2024-03-11||+1w").getTime(), new Date(2024, 2, 18).getTime());
  assert.strictEqual(dm("2024-01-31||+1M").getTime(), new Date(2024, 1, 29).getTime());
  assert.strictEqual(dm("now+1y").getTime(), new Date(2027, 10, 15, 10, 0).getTime());
  assert.strictEqual(dm("now+5x"), null);
});

/* ======================= QuickAdd: superprod (Super Productivity short syntax) ======================= */
// NOW = Sunday 15 Nov 2026 10:00. Projects include "Home" and "Home Reno"; "Work Stuff".
qa("superprod", "Write report 10m", { title: "Write report", estimate: 10, absent: ["timeSpentToday"] });
qa("superprod", "Write report 1h 30m", { estimate: 90 });
qa("superprod", "Write report t1.5h", { estimate: 90 });
qa("superprod", "Write report 1h/2h", { title: "Write report", timeSpentToday: 60, estimate: 120, chips: [["spent", "Spent today 1h"], ["estimate", "2h"]] });
qa("superprod", "Write report 30m/", { timeSpentToday: 30, absent: ["estimate"] });
qa("superprod", "Fix #bug #ui-x now", { title: "Fix now", tags: ["bug", "ui-x"] });
qa("superprod", "Issue #12 fixed", { title: "Issue #12 fixed", tags: [] });
qa("superprod", "Fix sink +Hom", { title: "Fix sink", projectId: "home" });
qa("superprod", "Fix sink +HomeRe tiles", { title: "Fix sink tiles", projectId: "reno" });
qa("superprod", "Fix sink +Home Re tiles", { title: "Fix sink Re tiles", projectId: "home" }); // a fully typed title wins (SP)
qa("superprod", "Fix sink +Ho", { title: "Fix sink +Ho", absent: ["projectId"] });
qa("superprod", "Fix sink +Garden", { title: "Fix sink +Garden", absent: ["projectId", "newProjectName"] });
qa("superprod", "Plan +Work Stuff q3 #ops", { title: "Plan q3", projectId: "work", tags: ["ops"] });
qa("superprod", "Ship it p1", { title: "Ship it", priority: 3 });
qa("superprod", "Ship it p2", { priority: 2 });
qa("superprod", "Ship it p3", { priority: 1 });
qa("superprod", "Ship it P1", { title: "Ship it P1", absent: ["priority"] });
qa("superprod", "Ship it p4", { title: "Ship it p4", absent: ["priority"] });
qa("superprod", "Call @tomorrow", { title: "Call", planned: "2026-11-16" });
qa("superprod", "Call @4pm", { title: "Call", planned: "2026-11-15T16:00" });
qa("superprod", "Call @9am", { planned: "2026-11-16T09:00" });
qa("superprod", "Call @friday about it", { title: "Call about it", planned: "2026-11-20" });
qa("superprod", "Call @tomorrow 19:00", { title: "Call", planned: "2026-11-16T19:00" });
qa("superprod", "Call @2monday", { title: "Call", planned: "2026-11-23" });
qa("superprod", "Call @1monday 3pm", { planned: "2026-11-16T15:00" });
qa("superprod", "Call @14h30", { title: "Call", planned: "2026-11-15T14:30" });
qa("superprod", "Call @9h", { planned: "2026-11-16T09:00" });
qa("superprod", "Call @16", { planned: "2026-11-15T16:00" });
qa("superprod", "Mail max@example.com today", { title: "Mail max@example.com today", absent: ["due"] });
qa("superprod", "Mail max@example.com @tomorrow", { title: "Mail max@example.com", planned: "2026-11-16" });
qa("superprod", "Gym @daily 6am", { title: "Gym", due: "2026-11-16T06:00", recurrence: { freq: "day", interval: 1, strategy: "strict" } });
qa("superprod", "Gym @daily 6pm", { due: "2026-11-15T18:00" });
qa("superprod", "Water @every friday", { title: "Water", due: "2026-11-20", recurrence: { freq: "week", interval: 1, byDay: [5] } });
qa("superprod", "Water @every 2 weeks", { due: "2026-11-15", recurrence: { freq: "week", interval: 2, byDay: [0] } });
qa("superprod", "Water @every 3 days", { recurrence: { freq: "day", interval: 3 } });
qa("superprod", "Rent @every 1st", { due: "2026-12-01", recurrence: { freq: "month", byMonthDay: [1] } });
qa("superprod", "Standup @every weekday 9am", { due: "2026-11-16T09:00", recurrence: { freq: "week", byDay: [1, 2, 3, 4, 5] } });
qa("superprod", "Review @every 2 fridays", { due: "2026-11-20", recurrence: { freq: "week", interval: 2, byDay: [5] } });
qa("superprod", "Meet @tomorrow 15:00 @home", { title: "Meet @home", planned: "2026-11-16T15:00", contexts: [] });
qa("superprod", "All of it 1h/3h @friday 2pm #deep +Work p2", { title: "All of it", timeSpentToday: 60, estimate: 180, planned: "2026-11-20T14:00", tags: ["deep"], projectId: "work", priority: 2 });
test("superprod help lists the syntax", () => { assert.ok(QuickAdd.help("superprod").some(([a]) => /1h\/2h/.test(a))); });
test("superprod batch parses each line", () => {
  const rows = QuickAdd.parseBatch("A 10m\n  B @tomorrow", opts("superprod"));
  assert.strictEqual(rows.length, 2); assert.strictEqual(rows[0].parsed.estimate, 10); assert.strictEqual(rows[1].depth, 1); assert.strictEqual(rows[1].parsed.planned, "2026-11-16");
});

/* ======================= Cross-tool tokens (bench gaps) ======================= */
const secProjects = [{ id: "h", name: "Home", sections: [{ id: "s1", name: "Kitchen" }, { id: "s2", name: "Living room" }] }, { id: "w", name: "Work", sections: [{ id: "s3", name: "Admin" }] }];
const tpls = [{ id: "t1", name: "Trip kit" }, { id: "t2", name: "Weekly review" }];
// every! (Todoist) = repeat from completion, in every mode that reads repeats
qa("todoist", "Water plants every! 3 days", { title: "Water plants", recurrence: { freq: "day", interval: 3, strategy: "fluid" }, due: "2026-11-15", chips: [["repeat", "Every 3 days after completion"]] });
qa("trellis", "Haircut every! 6 weeks", { title: "Haircut", recurrence: { freq: "week", interval: 6, strategy: "fluid" } });
// starting / until / ending / for N times / for N weeks
qa("todoist", "Run every day starting dec 1 until dec 20", { title: "Run", due: "2026-12-01", recurrence: { freq: "day", interval: 1 } });
test("until sets ends.on", () => { const r = QuickAdd.parse("Run every day ending dec 20", opts("todoist")); assert.deepStrictEqual(r.recurrence.ends, { type: "on", date: "2026-12-20" }); assert.strictEqual(r.title, "Run"); });
test("for N times sets ends.after", () => { const r = QuickAdd.parse("Pills every day for 5 times", opts("todoist")); assert.deepStrictEqual(r.recurrence.ends, { type: "after", count: 5 }); assert.strictEqual(r.recurrence.occurrence, 1); assert.ok(r.chips.some(c => c.kind === "repeat" && /5 times/.test(c.label))); });
test("for N weeks sets ends.on from the first date", () => { const r = QuickAdd.parse("Pills every day for 3 weeks", opts("vikunja")); assert.deepStrictEqual(r.recurrence.ends, { type: "on", date: "2026-12-05" }); });
qa("todoist", "Every monday starting dec 1 Standup", { recurrence: { freq: "week", byDay: [1] } });
qa("todoist", "Wait until friday", { title: "Wait until", planned: "2026-11-20", recurrence: null }); // no repeat → "until" is not a modifier
// Todoist duration
qa("todoist", "Meeting tomorrow for 45 min", { title: "Meeting", planned: "2026-11-16", estimate: 45 });
qa("todoist", "Deep work for 1h 30m", { title: "Deep work", estimate: 90 });
// Sections
qa("todoist", "Paint #Home /Living room", { title: "Paint", projectId: "h", sectionId: "s2", chips: [["section", "/Living room"]] }, { projects: secProjects });
qa("todoist", "Paint and/or #Home /Bogus", { title: "Paint and/or /Bogus", projectId: "h", absent: ["sectionId"] }, { projects: secProjects });
qa("todoist", "Paint /Kitchen", { title: "Paint /Kitchen", absent: ["sectionId"] }, { projects: secProjects });
qa("trellis", "File it /section:Admin", { title: "File it", projectId: "w", sectionId: "s3" }, { projects: secProjects });
qa("mindwtr", "File it /section:Admin", { title: "File it", projectId: "w", sectionId: "s3" }, { projects: secProjects });
qa("vikunja", "File it +Home /section:\"Living room\"", { title: "File it", projectId: "h", sectionId: "s2" }, { projects: secProjects });
qa("superprod", "Fix /section:Kit", { title: "Fix", projectId: "h", sectionId: "s1" }, { projects: secProjects });
qa("superprod", "x /section:Nope", { title: "x /section:Nope", warn: true, absent: ["sectionId"] }, { projects: secProjects });
qa("trellis", "x #Work /section:Kitchen", { title: "x /section:Kitchen", projectId: "w", warn: true, absent: ["sectionId"] }, { projects: secProjects });
// Planned date
qa("trellis", "Write ^friday", { title: "Write", planned: "2026-11-20", absent: ["due"], chips: [["planned", "Planned Friday"]] });
qa("trellis", "Write ^tomorrow 3pm", { title: "Write", planned: "2026-11-16T15:00" });
qa("vikunja", "Write /planned:next week", { title: "Write", planned: "2026-11-16" });
qa("mindwtr", "Write /planned:tomorrow /due:friday", { title: "Write", planned: "2026-11-16", due: "2026-11-20" });
// /due:, /start: and /review: read their date as /planned: does: a comma or semicolon after it ends the value (it was
// "Couldn't read the due date" before CORE-04 step 2 shared the reader)
qa("mindwtr", "Write /due:friday, then more", { title: "Write then more", due: "2026-11-20" });
qa("mindwtr", "Write /start:tomorrow; x", { title: "Write x", start: "2026-11-16" });
qa("mindwtr", "Write /review:next week, ok", { title: "Write ok", reviewAt: "2026-11-16" });
qa("trellis", "Price is 2^10", { title: "Price is 2^10", absent: ["planned"] });
qa("trellis", "Keep \\^friday", { title: "Keep ^friday", absent: ["planned"] });
// Deadline {date} (and an ordinary date becomes the planned date)
qa("todoist", "Report {march 30}", { title: "Report", due: "2027-03-30", absent: ["planned"], chips: [["due", "Deadline Mar 30, 2027"]] });
qa("todoist", "Report tomorrow {friday}", { title: "Report", due: "2026-11-20", planned: "2026-11-16" });
qa("trellis", "Report {nonsense}", { title: "Report {nonsense}", warn: true, absent: ["due"] });
// Templates
qa("trellis", "Pack /template:Trip kit tomorrow", { title: "Pack", templateId: "t1", templateName: "Trip kit", due: "2026-11-16", chips: [["template", "Template: Trip kit"]] }, { templates: tpls });
qa("todoist", "/template:Weekly", { title: "", templateId: "t2" }, { templates: tpls });
qa("mindwtr", "Pack /template:\"Trip kit\"", { title: "Pack", templateId: "t1" }, { templates: tpls });
qa("superprod", "Pack /template:zzz", { title: "Pack /template:zzz", warn: true, absent: ["templateId"] }, { templates: tpls });
qa("vikunja", "Pack /template:Trip_kit", { title: "Pack", templateName: "Trip kit", absent: ["templateId"] });
// Vikunja repeats default to "exact"; from completion stays fluid
qa("vikunja", "Sweep every week", { recurrence: { freq: "week", interval: 1, strategy: "exact" } });
qa("vikunja", "Sweep every week from completion", { recurrence: { freq: "week", strategy: "fluid" } });
// Super Productivity edge cases (docs/BENCH-SUPERPROD.md rows 6, 8, 10, 11)
const WED10 = new Date(2026, 10, 18, 10, 0), FRI10 = new Date(2026, 10, 20, 10, 0), MON10 = new Date(2026, 10, 16, 10, 0), MON13 = new Date(2026, 10, 16, 13, 0);
qa("superprod", "Gym @weekly 6am", { title: "Gym", due: "2026-11-25T06:00", recurrence: { freq: "week", byDay: [3] } }, { now: WED10 });
qa("superprod", "Gym @weekly 6pm", { due: "2026-11-18T18:00" }, { now: WED10 });
qa("superprod", "Standup @every weekday 6am", { due: "2026-11-23T06:00" }, { now: FRI10 });
qa("superprod", "Standup @every weekday 6am", { due: "2026-11-19T06:00" }, { now: WED10 });
qa("superprod", "Bills @monthly 6am", { due: "2026-12-15T06:00" });
qa("superprod", "Call @2monday", { title: "Call", planned: "2026-11-23" }, { now: MON10 });
qa("superprod", "Call @2monday", { planned: "2026-11-30" }, { now: MON13 });
qa("superprod", "Meet @tomorrow @14:00", { title: "Meet", planned: "2026-11-16T14:00" });
qa("superprod", "Meet @14:00 @tomorrow", { title: "Meet", planned: "2026-11-16T14:00" });
qa("superprod", "Ship it !friday", { title: "Ship it", due: "2026-11-20", absent: ["planned"] });
qa("superprod", "Ship it @tomorrow !friday", { title: "Ship it", due: "2026-11-20", planned: "2026-11-16" });
qa("superprod", "Wow !! great", { title: "Wow !! great", absent: ["due"] });
test("help lists the shared tokens in every mode", () => { ["trellis", "mindwtr", "vikunja", "todoist", "superprod"].forEach(m => assert.ok(QuickAdd.help(m).some(([a]) => /\/section:/.test(a)), m)); });
// Scoped search (Vikunja prefixes)
{
  const P = { h: { name: "Home" }, o: { name: "Office Move" }, k: { name: "Kitchen", parentId: "h" } };
  const TS = [{ id: 1, title: "Paint wall", tags: ["diy"], projectId: "k", priority: 3, status: "next" }, { id: 2, title: "Pack boxes", tags: ["urgent"], projectId: "o", priority: 4, status: "next" }, { id: 3, title: "Read", tags: [], status: "next" }, { id: 4, title: "Paint door", tags: ["diy"], status: "done" }];
  const ids = (q, mode) => TS.filter(Filter.search(q, { projects: P, mode }).test).map(t => t.id);
  test("search *label", () => assert.deepStrictEqual(ids("*diy"), [1]));
  test("search !3 (any mode)", () => assert.deepStrictEqual(ids("!3"), [1]));
  test("search +Project includes sub-projects (vikunja mode)", () => assert.deepStrictEqual(ids("+Home", "vikunja"), [1]));
  test("search +\"Office Move\" !4 words", () => assert.deepStrictEqual(ids("+\"Office Move\" !4 pack", "vikunja"), [2]));
  test("search +word outside vikunja mode stays a Trellis tag filter", () => { assert.strictEqual(Filter.search("+diy", { projects: P }).dialect, "trellis"); assert.deepStrictEqual(ids("+diy"), [1]); });
  test("search unknown +project reports an error", () => assert.ok(Filter.search("+Nowhere", { projects: P, mode: "vikunja" }).errors.length));
  test("isScoped ignores real filter dialects", () => { assert.strictEqual(Filter.isScoped("priority >= 3 && done = false", "vikunja"), false); assert.strictEqual(Filter.isScoped("status:next", "vikunja"), false); });
}

/* planned date in the filter dialects */
{
  const TS = [{ id: 1, title: "a", status: "next", planned: "2026-11-15" }, { id: 2, title: "b", status: "next", planned: "2026-11-19T10:00" }, { id: 3, title: "c", status: "next" }];
  const ids = q => TS.filter(Filter.compile(q, { now: NOW }).test).map(t => t.id);
  test("trellis planned:today / planned:<=7d / planned:none", () => { assert.deepStrictEqual(ids("planned:today"), [1]); assert.deepStrictEqual(ids("planned:<=7d"), [1, 2]); assert.deepStrictEqual(ids("planned:none"), [3]); });
  test("mindwtr planned:<=7d with another key", () => { assert.deepStrictEqual(ids("status:next planned:>today"), [2]); });
  test("vikunja plannedDate", () => { assert.strictEqual(Filter.dialect("plannedDate < now+2d"), "vikunja"); assert.deepStrictEqual(ids("plannedDate < now+2d && done = false"), [1]); });
}

/* full-benchmark bug regressions (see test/benchmark-regressions.smoke.js) */
{
  const kp = [{ id: "k", name: "Kitchen", sections: [{ id: "s1", title: "Plan" }, { id: "s2", title: "Buy" }] }, { id: "o", name: "Old", sections: [{ id: "s3", name: "Legacy" }] }];
  test("bug1: todoist '#Project /Section' with title-only sections", () => {
    const r = QuickAdd.parse("Pick tiles #Kitchen /Buy", opts("todoist", { projects: kp }));
    assert.strictEqual(r.projectId, "k"); assert.strictEqual(r.sectionId, "s2"); assert.strictEqual(r.title, "Pick tiles");
    assert.ok(r.chips.some(c => c.kind === "section" && c.label === "/Buy"));
  });
  test("bug1: legacy sections with name only still work", () => {
    const r = QuickAdd.parse("Fix #Old /Legacy", opts("todoist", { projects: kp })); assert.strictEqual(r.sectionId, "s3");
  });
  test("bug1: section token in trellis mode reads title", () => {
    const r = QuickAdd.parse("Fix /section:Plan +Kitchen", opts("trellis", { projects: kp })); assert.strictEqual(r.sectionId, "s1");
  });
  const T = "2026-11-15";
  const TS = [
    { id: 1, title: "due today", status: "next", due: T }, { id: 2, title: "planned today", status: "next", planned: T },
    { id: 3, title: "planned before", status: "next", planned: "2026-11-10" }, { id: 4, title: "due before", status: "next", due: "2026-11-10" },
    { id: 5, title: "planned tmrw", status: "next", planned: "2026-11-16" }, { id: 6, title: "undated", status: "next" },
    { id: 7, title: "label", status: "next", tags: ["errands"] }, { id: 8, title: "ctx", status: "next", contexts: ["errands"] },
    { id: 9, title: "tagged", status: "next", tags: ["health/diet"], projectId: "fam" }, { id: 10, title: "Ask Tom", status: "waiting", assignee: "Tom" },
    { id: 11, title: "Agenda", status: "next", contexts: ["tom"] },
  ];
  const ids = (q, mode) => TS.filter(Filter.compile(q, { now: NOW, mode, projects: { fam: { name: "Family" } } }).test).map(t => t.id);
  const sids = (q, mode) => TS.filter(Filter.search(q, { now: NOW, mode, projects: { fam: { name: "Family" } } }).test).map(t => t.id);
  test("bug4: today = due today or planned on/before today", () => assert.deepStrictEqual(ids("today"), [1, 2, 3]));
  test("bug4: overdue = deadlines only", () => assert.deepStrictEqual(ids("overdue"), [4]));
  test("bug4: tomorrow / 7 days include planned", () => { assert.deepStrictEqual(ids("tomorrow"), [5]); assert.deepStrictEqual(ids("7 days"), [1, 2, 3, 5]); });
  test("bug4: no date excludes planned; no due date keeps them", () => { assert.ok(!ids("no date").includes(5)); assert.ok(ids("no due date").includes(5)); });
  test("bug4: todoist @label matches tags (and contexts)", () => { assert.deepStrictEqual(ids("@errands", "todoist"), [7, 8]); assert.deepStrictEqual(ids("@errands"), [8]); });
  test("bug3: #tag in mindwtr / superprod mode", () => { assert.deepStrictEqual(sids("#health", "mindwtr"), [9]); assert.deepStrictEqual(ids("#health", "superprod"), [9]); assert.deepStrictEqual(ids("+Family", "mindwtr"), [9]); assert.deepStrictEqual(ids("#Family"), [9]); });
  test("bug3: tag: operator works in every mode", () => { ["trellis", "todoist", "mindwtr", "vikunja", "superprod"].forEach(m => assert.deepStrictEqual(sids("tag:health", m), [9], m)); });
  test("bug9: person: matches assignee or @Name context", () => { assert.deepStrictEqual(ids('person:"Tom"'), [10, 11]); assert.deepStrictEqual(ids("assigned:Tom"), [10]); });
}

/* ======================= Plane fields (PLB-3x): state, state group, cycle, module, estimate, assignees ======================= */
{
  const PT = [{ id: 1, title: "a", status: "next", state: "s1", cycleId: "c1", modules: ["m1"], points: 3, assignees: ["Priya", "Sam"], assignee: "Priya" },
    { id: 2, title: "b", status: "done", state: "s3", points: 8 }, { id: 3, title: "c", status: "next", state: "s2", assignee: "Me Person" }];
  const ST = { s1: { name: "Todo", group: "unstarted" }, s2: { name: "In Progress", group: "started" }, s3: { name: "Done", group: "completed" } };
  const plane = { stateOf: t => ST[t.state] || null, stateNames: ["Todo", "In Progress", "Done"], cycles: [{ id: "c1", name: "Sprint 1", status: "current" }], modules: [{ id: "m1", name: "Payments" }], me: "Me Person" };
  const pq = (q, want, errRe) => test(`PLB-3x plane filter ${q}`, () => { const c = Filter.compile(q, { now: NOW, plane }); assert.strictEqual(c.dialect, "vikunja"); if (errRe) assert.ok(c.errors.some(e => errRe.test(e)), JSON.stringify(c.errors)); else { assert.deepStrictEqual(c.errors, []); assert.deepStrictEqual(PT.filter(c.test).map(t => t.id), want); } });
  pq("state = Todo", [1]); pq('state in Todo, "In Progress"', [1, 3]); pq("stateGroup = completed", [2]); pq("state_group != started", [1, 2]);
  pq("cycle = current", [1]); pq('cycle = "Sprint 1"', [1]); pq("cycle = none", [3]); pq("module = Payments", [1]); pq("module != Payments", [3]);
  pq("estimate >= 3", [1]); pq("assignees in Sam", [1]); pq("assignee = me", [3]); pq("estimate = none", [3]);
  pq("state = Nope", null, /Unknown state 'Nope'/); pq("stateGroup = foo", null, /Unknown state group 'foo'/); pq("cycle = Sprint 9", null, /Unknown cycle 'Sprint 9'/);
}

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed${typeof Recur !== "undefined" ? " (with js/core/recur.js)" : " (standalone Recur fallback)"}`);
process.exit(fail ? 1 : 0);
