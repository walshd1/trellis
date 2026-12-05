/* Fuzz target "taskwarrior": js/taskwarrior/taskwarrior.js — `task export` JSON (array or JSON lines) → toPlan, and the round
 * trip toPlan → toExport → toPlan. Property: no exception, a valid plan (or {error}); the round trip keeps the number of tasks
 * and their titles (for well-typed records).
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
globalThis.Recur = require("../../../app/js/core/recur.js");
const TWA = require("../../../app/js/taskwarrior/taskwarrior.js");
const H = require("../lib/harvest.js");
const { formatTarget } = require("../lib/formats.js");
const { validPlan, assert } = require("../lib/check.js");

/** Import, export the plan's tasks as Trellis tasks, import again: same titles. */
function roundTrip(text) {
  const p = TWA.toPlan(text);
  if (p.error) return p;
  validPlan(p);
  const projects = p.projects.map(x => ({ id: x.key, name: x.name, parentId: x.parentKey || null }));
  const tasks = p.tasks.map(t => Object.assign({}, t, { id: t.key, projectId: t.projectKey || null, tags: t.tags || [] }));
  const out = TWA.toExport(tasks, projects);
  assert(Array.isArray(out), "toExport gives a list");
  // the title check needs well-typed records: a template whose recur is an object is kept raw and written back as it was
  let recs; try { recs = JSON.parse(text); } catch (e) { recs = text.split("\n").map(l => { try { return JSON.parse(l); } catch (x) { return null; } }); }
  const typed = r => r && typeof r === "object" && ["status", "recur", "parent", "entry", "due", "uuid", "description"].every(k => r[k] == null || typeof r[k] === "string");
  if (!(Array.isArray(recs) ? recs : [recs]).every(typed)) return p;
  const back = TWA.toPlan(JSON.stringify(out));
  assert(!back.error, "the exported file imports again: " + back.error);
  const titles = l => l.map(t => t.title).sort().join("\u0001");
  assert(titles(back.tasks) === titles(p.tasks), "toPlan → toExport → toPlan keeps the titles");
  return p;
}
const FIX = H.fixture("tw-export.json");
module.exports = formatTarget({
  ci: 400,
  formats: { tw: roundTrip },
  corpus: [{ fmt: "tw", text: FIX }, { fmt: "tw", text: JSON.parse(FIX).map(r => JSON.stringify(r)).join("\n") }],
});
