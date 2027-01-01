"use strict";
/**
 * No file of server/src needs, directly or through others, a file that needs it back (a require inside a function counts):
 *   CYC-01 the require graph has no circle
 * A circle means two files can't be read, tested or changed one at a time, and one of them sees the other half made while
 * the server starts. What to do instead: move the shared part to a file of its own, or hand it over as an argument.
 * Run: cd server && node --test test/import-cycles.test.js
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { strip, SRC } = require("./route-discovery");

const files = fs.readdirSync(SRC, { recursive: true }).filter(f => f.endsWith(".js")).map(f => path.join(SRC, f));
const needs = new Map(files.map(f => [f, [...strip(fs.readFileSync(f, "utf8")).matchAll(/\brequire\("(\.[^"]+)"\)/g)]
  .map(m => require.resolve(path.resolve(path.dirname(f), m[1]))).filter(x => x.startsWith(SRC))]));

test("CYC-01 the require graph has no circle", () => {
  const state = new Map(), circles = [];
  const visit = (f, trail) => {
    if (state.get(f) === "done") return;
    if (state.get(f) === "open") { circles.push([...trail.slice(trail.indexOf(f)), f].map(x => path.relative(SRC, x)).join(" -> ")); return; }
    state.set(f, "open"); for (const n of needs.get(f) || []) visit(n, [...trail, f]); state.set(f, "done");
  };
  assert.ok(files.length > 100 && [...needs.values()].flat().length > 300, "the files and what they require were read");
  files.forEach(f => visit(f, []));
  assert.deepEqual(circles, []);
});
