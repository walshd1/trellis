/* The Docs sidebar group (js/notes/docs-org.js ensureSide) redraws when its HTML changes, also when the new HTML has the
 * same length (a renamed folder of the same length); the redraw key holds a content hash, as js/objects/objects.js does.
 *   SR-U01 same route, new HTML of the same length: redrawn; the same HTML again: kept
 * Run: node app/test/sidebar-redraw.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "notes", "docs-org.js"), "utf8");
const m = /function ensureSide\(\) \{[\s\S]*?\n {2}\}/.exec(src);
assert.ok(m, "ensureSide found");

let html = "", replaced = 0;
const el = () => ({ dataset: {}, replaceWith(e) { replaced++; cur = e; } });
let cur = null;
const side = { querySelector: q => (q.includes("dxo-org") ? cur : null), appendChild: e => { cur = e; } };
const c = vm.createContext({
  S: { route: "docs" },
  sideHTML: () => html,
  document: {
    getElementById: () => side,
    createElement: () => { const t = { content: {} }; Object.defineProperty(t, "innerHTML", { set: () => { t.content.firstElementChild = el(); }, get: () => "" }); return t; },
  },
});
const ensureSide = vm.runInContext("(() => { " + m[0] + " return ensureSide; })()", c);

html = "<div>Folder A</div>"; ensureSide();
assert.ok(cur, "drawn the first time");
const first = cur;
html = "<div>Folder B</div>"; // same length, different text
const before = replaced; ensureSide();
assert.equal(replaced, before + 1, "the same length but other content redraws");
html = "<div>Folder B</div>"; const again = replaced; ensureSide();
assert.equal(replaced, again, "the same content is kept");
assert.ok(first);
console.log("  ok - SR-U01 the Docs sidebar redraws on a same-length change and keeps unchanged HTML\n\n1 check passed");
