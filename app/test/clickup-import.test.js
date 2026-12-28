/* The ClickUp CSV importer (js/io/clickup-csv.js clickupCSV, on the plan kit of js/io/importers-more.js). CU-01 columns
   read by name in any order: lists as projects, statuses as sections, dates as milliseconds or text, priority, tags,
   the first assignee, the estimate, subtasks by Parent ID, a closed status or date completing the task. CU-02 the same
   file gives the same ids; a file without the Task ID and Task Name columns, an empty one and one without rows are
   refused. Applying it on the page: test/industry-gaps.smoke.js IG-40. Run: node app/test/clickup-import.test.js */
"use strict";
process.env.TZ = process.env.TZ || "UTC";
const test = require("node:test");
const assert = require("node:assert");
const { clickupCSV } = require("../js/io/clickup-csv.js");

const NOW = new Date(2026, 11, 20, 10, 0);
const q = v => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v), csv = rows => rows.map(r => r.map(q).join(",")).join("\r\n");
const HEAD = ["Task ID", "Task Name", "Task Content", "Status", "Date Created", "Due Date", "Start Date", "Parent ID", "Assignees", "Tags", "Priority", "List Name", "Folder Name", "Space Name", "Time Estimated", "Date Closed"];
const ms = (y, m, d, h = 0, mi = 0) => String(new Date(y, m - 1, d, h, mi).getTime());
const ROWS = [
  ["86a1", "Plan the launch", "Agenda, and \"notes\"", "in progress", ms(2026, 12, 1), ms(2026, 12, 24), ms(2026, 12, 21, 9, 30), "", "[Kim Lee, Sam Roe]", "[launch, Q4]", "1", "Marketing", "Campaigns", "Work", "5400000", ""],
  ["86a2", "Book the venue", "", "to do", "", "12/31/2026", "", "86a1", "[]", "", "high", "Marketing", "Campaigns", "Work", "", ""],
  ["86a3", "Send invitations", "", "complete", "", "", "", "null", "Sam Roe", "launch", "4", "Marketing", "Campaigns", "Work", "0", ms(2026, 12, 10, 15, 0)],
  ["86a4", "Fix the footer", "", "Closed", "", "", "", "", "", "", "normal", "Website", "", "Work", "", ""],
  ["86a5", "", "", "to do", "", "", "", "", "", "", "", "Website", "", "Work", "", ""],
];

test("CU-01 a ClickUp CSV export becomes projects, sections, tasks and subtasks", () => {
  const p = clickupCSV("\ufeff" + csv([HEAD, ...ROWS]), { name: "export", now: NOW });
  assert.ok(!p.error, p.error);
  assert.deepStrictEqual(p.projects.map(x => x.name + ":" + x.sections.map(s => s.title).join("/")), ["Marketing:in progress/to do", "Website:"]);
  const [a, b, c, d] = p.tasks; assert.strictEqual(p.tasks.length, 4, "the row without a name is left out");
  assert.deepStrictEqual([a.title, a.notes, a.due, a.start, a.priority, a.tags, a.assignee, a.estimate, a.createdAt], ["Plan the launch", "Agenda, and \"notes\"", "2026-12-24", "2026-12-21T09:30", 4, ["launch", "q4"], "Kim Lee", 90, +ms(2026, 12, 1)]);
  assert.deepStrictEqual([b.due, b.priority, b.parentKey, b.assignee, b.estimate, b.status], ["2026-12-31", 3, a.key, undefined, undefined, "next"]);
  assert.deepStrictEqual([c.status, c.completedAt, c.priority, c.assignee, c.sectionKey, c.parentKey, c.tags], ["done", +ms(2026, 12, 10, 15, 0), 1, "Sam Roe", undefined, undefined, ["launch"]]);
  assert.deepStrictEqual([d.status, d.completedAt, d.priority, d.projectKey], ["done", NOW.getTime(), 2, p.projects[1].key]);
  assert.deepStrictEqual([a.sectionKey, b.sectionKey].map(k => p.projects[0].sections.find(s => s.key === k).title), ["in progress", "to do"]);
  assert.ok(p.tasks.every((t, i) => t.importId === "clickup:86a" + (i + 1) && t.ext.system === "clickup" && t.ext.id === "86a" + (i + 1)));
  assert.deepStrictEqual([p.counts.tasks, p.counts.projects, p.counts.sections, p.counts.done, p.counts.subtasks], [4, 2, 2, 2, 1]);
});

test("CU-02 columns in another order, a file with no list column, and files that are not an export", () => {
  const order = [1, 0, 3, 11], small = clickupCSV(csv([order.map(i => HEAD[i].toUpperCase()), ...ROWS.slice(0, 2).map(r => order.map(i => r[i]))]), { now: NOW });
  assert.deepStrictEqual(small.tasks.map(t => t.title + ":" + t.importId), ["Plan the launch:clickup:86a1", "Book the venue:clickup:86a2"]);
  const noList = clickupCSV(csv([["Task ID", "Task Name"], ["x1", "Alone"]]), { name: "My export", now: NOW });
  assert.deepStrictEqual([noList.projects.map(x => x.name), noList.tasks[0].due, noList.tasks[0].priority, clickupCSV(csv([["Task ID", "Task Name"], ["x1", "Alone"]]), {}).projects[0].name], [["My export"], null, 0, "ClickUp"]);
  const again = clickupCSV(csv([HEAD, ...ROWS]), { now: NOW }), first = clickupCSV(csv([HEAD, ...ROWS]), { now: NOW });
  assert.deepStrictEqual(again.tasks.map(t => t.importId), first.tasks.map(t => t.importId));
  assert.match(clickupCSV("Subject,Due\nA,B", {}).error, /Task ID and Task Name/); assert.match(clickupCSV("", {}).error, /empty/); assert.match(clickupCSV(csv([HEAD]), {}).error, /No tasks/); assert.match(clickupCSV(null, {}).error, /empty/);
});
