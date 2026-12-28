/* scripts/README.md lists every file at the top of scripts/ and only files that exist, ids SIX-xx (clean code audit
 * TOOL-12: a script nobody can place, or a dead one, shows up here).
 *   SIX-01 every file at the top of scripts/ has a row in the README table
 *   SIX-02 every row names a file that exists
 * Run: node --test scripts/index.test.js */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const DIR = __dirname;
const rows = [...fs.readFileSync(path.join(DIR, "README.md"), "utf8").matchAll(/^\| `([^`]+)` \|/gm)].map(m => m[1]);
const files = fs.readdirSync(DIR, { withFileTypes: true }).filter(d => d.isFile()).map(d => d.name);

test("SIX-01 every file at the top of scripts/ is in scripts/README.md", () => {
  const missing = files.filter(f => !rows.includes(f));
  assert.deepEqual(missing, [], "add a row to scripts/README.md for: " + missing.join(", "));
});
test("SIX-02 every row of scripts/README.md names a file that exists", () => {
  const gone = rows.filter(r => !files.includes(r));
  assert.deepEqual(gone, [], "remove the rows of: " + gone.join(", "));
});
