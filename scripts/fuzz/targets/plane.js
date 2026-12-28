/* Fuzz target "plane": js/plane/importers.js (PLI) — Jira, Linear and Asana exports (CSV and JSON): detect → parse →
 * defaultMapping → buildPlan, and the pull-request reference scan.
 * Property: no exception (a thrown Error for unreadable JSON is fine); a plan whose tasks have string titles, string tags
 * a numeric priority and a state (or state group) of the project; nothing inherited from Object.prototype (labels or statuses named "constructor").
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const PLI = require("../../../app/js/plane/importers.js");
const Importers = require("../../../app/js/io/importers.js");
const H = require("../lib/harvest.js");
const { formatTarget } = require("../lib/formats.js");
const { assert, plainData } = require("../lib/check.js");

const csv = t => Importers.parseCSV(t);
const C = H.constsOf("tracker-importers.test.js", ["JIRA_CSV"]);
const LIN = "ID,Title,Description,Status,Priority,Assignee,Labels,Due Date,Created,Completed,Parent issue,Team\nWEB-1,Fix login,Body,In Progress,High,Ann,\"bug,ui\",2026-11-20,2026-11-01,,,Web\nWEB-2,Docs,,Done,Low,,,,2026-11-02,2026-11-03,WEB-1,Web\n";
const ASANA = "Task ID,Created At,Completed At,Last Modified,Name,Section/Column,Assignee,Assignee Email,Start Date,Due Date,Tags,Notes,Projects,Parent task\n1,2026-11-01,,2026-11-02,Plan launch,Doing,Ann,a@x,2026-11-03,2026-11-09,\"x,y\",Notes,Launch,\n";
const JIRA_JSON = JSON.stringify({ issues: [{ key: "ABC-1", fields: { summary: "First", status: { name: "To Do", statusCategory: { key: "new" } }, priority: { name: "High" }, labels: ["a", "b"], assignee: { displayName: "Ann" }, duedate: "2026-11-20", description: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] } } }] });
const LIN_JSON = JSON.stringify({ data: { issues: { nodes: [{ identifier: "WEB-3", title: "Node", state: { name: "Todo", type: "unstarted" }, priority: 2, labels: { nodes: [{ name: "x" }] } }] } } });
const ASANA_JSON = JSON.stringify({ data: [{ gid: "1", name: "Asana task", completed: false, memberships: [{ section: { name: "Doing" } }], tags: [{ name: "t" }] }] });

/** One import through the wizard's pure steps. */
function run(text) {
  const kind = PLI.detect(text) || "jira";
  const items = PLI.parse(text, kind, csv);
  assert(Array.isArray(items), "parse gives a list");
  const m = PLI.defaultMapping(items);
  const plan = PLI.buildPlan(items, m, { name: "Fuzz" });
  plainData(plan, "plan");
  const states = new Set(plan.project.states.map(s => s.name)), groups = new Set(plan.project.states.map(s => s.group));
  for (const t of plan.tasks) {
    assert(typeof t.title === "string" && typeof t.notes === "string", "a task has a string title and notes");
    assert(Array.isArray(t.tags) && t.tags.every(x => typeof x === "string"), "a task's tags are strings");
    assert(typeof t.assignee === "string", "a task's assignee is a string");
    assert(states.has(t.state) || groups.has(t.group), "a task's state (or its group, which apply falls back to) is in the project: " + JSON.stringify(t.state));
    assert(Number.isFinite(t.priority), "a task's priority is a number");
  }
  return plan;
}
module.exports = formatTarget({
  ci: 400,
  formats: { any: run },
  corpus: [C.JIRA_CSV, LIN, ASANA, JIRA_JSON, LIN_JSON, ASANA_JSON].filter(t => typeof t === "string").map(text => ({ fmt: "any", text })),
  check: () => {},
});
