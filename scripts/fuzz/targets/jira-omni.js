/* Fuzz target "jira-omni": js/integrations/jira-omni.js (Integrations.pure) — Jira issue payloads (normalizeIssues, Atlassian
 * Document Format, planJiraSync), OpenProject CSV, OmniFocus CSV / JSON, OmniPlan CSV and decodeBytes.
 * Property: no exception, a valid plan (or {error}); normalized issues have string fields.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
globalThis.Recur = require("../../../app/js/core/recur.js");
const P = require("../../../app/js/integrations/jira-omni.js").pure;
const H = require("../lib/harvest.js");
const { formatTarget } = require("../lib/formats.js");
const { validPlan, assert, plainData } = require("../lib/check.js");

const C = H.constsOf("integrations.test.js", ["ISSUES", "OP_CSV", "OF_CSV", "OF_JSON", "OPL_CSV"]);
/** Jira: normalise the payload, check each issue, then plan a sync against two local tasks. */
function jira(text) {
  const xs = P.normalizeIssues(text, "https://acme.atlassian.net/");
  assert(Array.isArray(xs), "normalizeIssues gives a list");
  for (const x of xs) { for (const f of ["key", "summary", "status", "priorityName", "description", "projectKey", "projectName", "issueType", "url"]) assert(typeof x[f] === "string", `an issue's ${f} is a string`); plainData(x, "issue"); }
  const plan = P.planJiraSync(xs, [{ id: "t1", title: "Local", ext: { system: "jira", id: xs[0] ? xs[0].key : "X-1" }, status: "next" }], {});
  plainData(plan, "planJiraSync");
  return { tasks: [] };
}
/** decodeBytes over the text's UTF-8, UTF-16LE and BOM forms. */
function bytes(text) {
  for (const b of [Buffer.from(text, "utf8"), Buffer.from(text, "utf16le"), Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(text, "utf16le").swap16 ? Buffer.from(text, "utf16le") : Buffer.alloc(0)])]) assert(typeof P.decodeBytes(new Uint8Array(b)) === "string", "decodeBytes gives text");
  return { tasks: [] };
}
module.exports = formatTarget({
  ci: 500,
  formats: { jira, openproject: t => P.openProjectCSV(t, {}), ofcsv: t => P.omnifocusCSV(t), ofjson: t => P.omnifocusJSON(t), omniplan: t => P.omniplanCSV(t, {}), auto: t => P.omnifocusAuto(t), bytes },
  corpus: [
    { fmt: "jira", text: JSON.stringify(C.ISSUES) }, { fmt: "openproject", text: C.OP_CSV }, { fmt: "ofcsv", text: C.OF_CSV },
    { fmt: "ofjson", text: JSON.stringify(C.OF_JSON) }, { fmt: "omniplan", text: C.OPL_CSV }, { fmt: "bytes", text: C.OP_CSV },
  ].filter(c => typeof c.text === "string"),
  check: p => validPlan(p),
});
