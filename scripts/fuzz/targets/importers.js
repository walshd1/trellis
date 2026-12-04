/* Fuzz target "importers": js/io/importers.js Todoist CSV, TickTick CSV, Mindwtr CSV, DGT GTD JSON, Trellis backup JSON and the
 * generic CSV mapping. Property: no exception (an {error} answer is fine) and a valid import plan (lib/check.js validPlan);
 * backup summaries and merges stay plain data.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
globalThis.Recur = require("../../../app/js/core/recur.js");
const I = require("../../../app/js/io/importers.js");
const H = require("../lib/harvest.js");
const { formatTarget, NOW } = require("../lib/formats.js");
const { validPlan, plainData, assert } = require("../lib/check.js");

const C = H.constsOf("importers.test.js", ["TODOIST", "TT_HEADER", "TICKTICK", "MW", "GEN", "DGT"]);
const BACKUP = JSON.stringify({ format: "trellis", version: 2, tasks: [{ v: 2, id: "t1", title: "A", status: "next", tags: ["x"], updatedAt: 5 }], projects: [{ id: "p1", name: "P" }], settings: { pages: { a: { id: "a", title: "Page" } } } });
/** Backup: the summary is plain data, and merging it into a small library keeps record lists. */
function backup(text) {
  const r = I.backup(text);
  plainData(r, "backup");
  if (!r.ok) return { tasks: [] };
  const m = I.mergeBackupWithStats({ tasks: [{ id: "t1", title: "local", updatedAt: 1 }] }, r.data);
  assert(Array.isArray(m.data.tasks), "merged backup keeps a tasks list");
  return { tasks: [] };
}
/** The generic CSV import: detect the columns, then build the plan. */
function generic(t) {
  const d = I.csvDetect(t);
  return d && d.suggestedMap ? I.csvBuild(I.parseCSV(t, d.delimiter), { map: d.suggestedMap, dateFormat: d.dateFormat, now: NOW }) : { tasks: [] };
}
module.exports = formatTarget({
  ci: 500,
  formats: {
    todoist: t => I.todoist([{ name: "Personal [123].csv", text: t }], { now: NOW }),
    ticktick: t => I.ticktick(t, { now: NOW }),
    mindwtr: t => I.mindwtrCSV(t, {}),
    dgt: t => I.dgtGTD(t, { now: NOW }),
    backup, generic,
  },
  corpus: [
    { fmt: "todoist", text: C.TODOIST }, { fmt: "ticktick", text: C.TICKTICK }, { fmt: "mindwtr", text: C.MW },
    { fmt: "dgt", text: JSON.stringify(C.DGT) }, { fmt: "backup", text: BACKUP }, { fmt: "generic", text: C.GEN },
  ].filter(c => typeof c.text === "string"),
});
