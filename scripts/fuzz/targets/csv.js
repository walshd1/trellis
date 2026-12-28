/* Fuzz target "csv": js/io/importers.js parseCSV / detectDelimiter / csvDetect / csvBuild and the CSV round trip.
 * Properties: no exception; parseCSV(toCSVText(rows, raw)) gives the rows back; a formula-like cell always gets its '; csvDetect + csvBuild make a valid plan.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
globalThis.Recur = require("../../../app/js/core/recur.js");
const I = require("../../../app/js/io/importers.js");
const H = require("../lib/harvest.js");
const { assert, validPlan } = require("../lib/check.js");
const { NOW } = require("../lib/formats.js");

const C = H.constsOf("importers.test.js", ["TODOIST", "TT_HEADER", "TICKTICK", "MW", "GEN"]);
module.exports = {
  ci: 400,
  corpus: () => [...Object.values(C).filter(v => typeof v === "string"), H.fixture("io/reminders.csv"), 'a,b\n"x, y","say ""hi"""\r\n1,,3', "a;b;c\n1;2;3\n", "a\tb\n1\t2", ...H.stringsOf("importers.test.js", 30).filter(s => s.includes(","))],
  run(text) {
    const rows = I.parseCSV(text);
    assert(Array.isArray(rows) && rows.every(r => Array.isArray(r) && r.every(c => typeof c === "string")), "parseCSV rows are lists of strings");
    const d = I.detectDelimiter(text);
    assert([",", ";", "\t", "|"].includes(d), "detectDelimiter picks a known delimiter: " + JSON.stringify(d));
    // round trip (CR dropped: CSV cannot keep a lone CR apart from a line end)
    const clean = [...rows].filter(r => r.length).map(r => r.map(c => c.replace(/\r/g, "")));
    if (clean.length && !clean.every(r => r.length === 1 && r[0] === "")) {
      const back = [...I.parseCSV(I.toCSVText(clean, ",", { raw: true }), ",")];
      assert(JSON.stringify(back) === JSON.stringify(clean), "toCSVText → parseCSV round trip keeps the rows");
      const safe = [...I.parseCSV(I.toCSVText(clean), ",")];
      assert(safe.every((r, i) => r.every((c, j) => (I.formulaLike(clean[i][j]) ? c === "'" + clean[i][j] : c === clean[i][j]))), "every formula-like cell (and only those) is written with a leading '");
    }
    const det = I.csvDetect(text);
    if (det && !det.error && det.suggestedMap) {
      const plan = I.csvBuild(I.parseCSV(text, det.delimiter), { map: det.suggestedMap, dateFormat: det.dateFormat, now: NOW });
      validPlan(plan);
    }
  },
};
