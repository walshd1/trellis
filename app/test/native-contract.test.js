"use strict";
/* node app/test/native-contract.test.js — the native calendar marker rule, one set of cases for every implementation
 * (app/test/fixtures/native-contract/calendar-marker.json; ids NC-xx).
 *   NC-01 the macOS script's hasMarker (desktop/src-tauri/src/devcal.rs MARKER_JS, plain JavaScript) gives the expected
 *         answer for every case: the marker must end where the task id ends, folded lines are unfolded
 *   NC-02 the macOS script's ours() uses it (no unbounded substring test); the Rust has_marker runs the same cases in
 *         desktop/src-tauri/src/native13.rs (marker_vectors), and the page builds the marker the rule expects */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..", "..");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const V = JSON.parse(read("app/test/fixtures/native-contract/calendar-marker.json"));
const devcal = read("desktop/src-tauri/src/devcal.rs");

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };

t("NC-01 the macOS script's marker check passes every shared case", () => {
  const js = (devcal.match(/const MARKER_JS: &str = r#"([\s\S]*?)"#;/) || [])[1];
  assert.ok(js, "devcal.rs defines MARKER_JS");
  const ctx = vm.createContext({}); vm.runInContext(js, ctx);
  assert.ok(V.cases.length >= 10);
  for (const c of V.cases) assert.equal(ctx.hasMarker(c.text, "trellis:task/" + c.taskId), c.ours, c.name);
});

t("NC-02 ours() uses the bounded rule; Rust runs the same cases; the page writes the marker the rule reads", () => {
  assert.match(devcal, /function ours\(e\) \{[^\n]*return u === a\.marker \|\| hasMarker\(n, a\.marker\); \}/);
  assert.doesNotMatch(devcal, /n\.indexOf\(a\.marker\) >= 0/);
  assert.match(devcal, /format!\("\{MARKER_JS\}\\n\{SCRIPT\}"\)/, "the script that runs starts with MARKER_JS");
  assert.match(read("desktop/src-tauri/src/native13.rs"), /fn marker_vectors\(\)[\s\S]*?include_str!\("\.\.\/\.\.\/\.\.\/app\/test\/fixtures\/native-contract\/calendar-marker\.json"\)/);
  assert.match(read("app/js/platform/native-shell.js"), /const MARK = id => "trellis:task\/" \+ id;/);
});

console.log(`native-contract.test.js: ${n} checks passed`);
