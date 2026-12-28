/* Tests for scripts/testmap.js (the docs/TESTMAP.md generator), ids TMAP-xx. Run by node --test scripts/*.test.js. */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const T = require("./testmap.js");

test("TMAP-01 docs/TESTMAP.md is up to date (node scripts/testmap.js --check)", () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, "testmap.js"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("TMAP-02 the header is the first comment before any code, block or line comments", () => {
  assert.equal(T.header("#!/usr/bin/env node\n/* Tests for x.\n * More. */\n\"use strict\";"), "Tests for x.\nMore.");
  assert.equal(T.header("\"use strict\";\n// Runs y.\n// Then z.\nconst a = 1; // not this"), "Runs y.\nThen z.");
  assert.equal(T.header("const a = 1;\n/* too late */"), "");
});

test("TMAP-03 the first sentence stops at a full stop, not after e.g. or inside a file name", () => {
  assert.equal(T.firstSentence("Checks scripts/x.js, e.g. the  bundle. Then more."), "Checks scripts/x.js, e.g. the bundle.");
  assert.equal(T.firstSentence("No full stop"), "No full stop");
});

test("TMAP-04 ids are the call-string prefixes, unique and sorted; runs are written compactly", () => {
  // the parentheses are written \x28 so this file's own entry in docs/TESTMAP.md does not list the fixture's ids
  const src = 'ok\x28"SU-02 b", f); ok\x28"SU-01 a", f); test\x28`BND-10: x`); t\x28"SU-03 c"); t\x28"SU-03 again"); const h = "SHA-256 of x"; t\x28"AB-01b z");';
  assert.deepEqual(T.ids(src), ["AB-01b", "BND-10", "SU-01", "SU-02", "SU-03"]);
  assert.equal(T.compact(["AB-01", "AB-02", "AB-04", "SU-01", "SU-02", "SU-03", "SU-03b"]), "AB-01, AB-02, AB-04, SU-01..03, SU-03b");
});

test("TMAP-05 the rendering is deterministic and Markdown-safe", () => {
  const rows = [{ dir: "scripts", file: "scripts/a.test.js", about: "Checks app/test/*.smoke.js and `x*y`.", ids: ["A-01"] }];
  assert.equal(T.render(rows), T.render(rows));
  assert.match(T.render(rows), /- `scripts\/a\.test\.js`: Checks app\/test\/\\\*\.smoke\.js and `x\*y`\. Ids: A-01\./);
});
