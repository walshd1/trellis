/* docs/README.md lists every file under docs/ with a status, and only files that exist, ids DIX-xx (clean code audit
 * TOOL-16). A row may end in `*` to cover a family (`benchmarks/FULL-*.md`).
 *   DIX-01 every file under docs/ is covered by a row
 *   DIX-02 every row names an existing file (a `*` row matches at least one) and has a status of the four kinds
 * Run: node --test scripts/docs-index.test.js */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
const rows = [...fs.readFileSync(path.join(DOCS, "README.md"), "utf8").matchAll(/^\| `([^`]+)` \| ([^|]+?) \|/gm)].map(m => ({ name: m[1], status: m[2] }));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.relative(DOCS, path.join(d, e.name)).split(path.sep).join("/")]);
const files = walk(DOCS);
const covers = (row, f) => row.name.includes("*") ? new RegExp("^" + row.name.split("*").map(s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$").test(f) : row.name === f;

test("DIX-01 every file under docs/ has a row in docs/README.md", () => {
  const missing = files.filter(f => !rows.some(r => covers(r, f)));
  assert.deepEqual(missing, [], "add a row to docs/README.md for: " + missing.join(", "));
});
test("DIX-02 every row names an existing file and one of the four statuses", () => {
  for (const r of rows) {
    assert.ok(files.some(f => covers(r, f)), "no such file: docs/" + r.name);
    assert.ok(["Living", "Plan", "Record", "Generated"].includes(r.status), r.name + ": status " + r.status);
  }
});
