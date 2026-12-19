/* Links to headings inside docs/SECURITY-MODEL.md resolve: its "Finding a topic" table (clean code audit TOOL-05) and any
 * other `(#anchor)` link in it name a heading that exists, with the anchor GitHub makes from the heading text (lower case,
 * punctuation dropped, spaces to hyphens, a repeated heading gets -1, -2). Links from other files into it are checked too.
 * Run with the tooling tests: node --test scripts/doc-anchors.test.js. Tests: DA-01, DA-02. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const DOC = path.join(ROOT, "docs", "SECURITY-MODEL.md");

/** The anchors GitHub gives the headings of a Markdown text (headings inside code fences are not headings). */
function anchors(text) {
  const out = new Set(); const seen = {}; let fence = false;
  for (const line of text.split("\n")) {
    if (/^```/.test(line)) fence = !fence;
    const m = !fence && /^#{1,6} (.*)/.exec(line);
    if (!m) continue;
    const base = m[1].trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "").replace(/ /g, "-");
    if (seen[base] == null) { seen[base] = 0; out.add(base); } else out.add(base + "-" + ++seen[base]);
  }
  return out;
}

test("DA-01 every link to a heading inside SECURITY-MODEL.md resolves", () => {
  const text = fs.readFileSync(DOC, "utf8"); const have = anchors(text);
  const links = [...text.matchAll(/\]\(#([^)\s]+)\)/g)].map(m => decodeURIComponent(m[1]));
  assert.ok(links.length >= 20, "the topic table links the sections");
  assert.deepEqual(links.filter(a => !have.has(a)), []);
  assert.ok(anchors("# A (B / C)\n## A (B / C)\n```\n# not\n```").has("a-b--c-1"), "repeats and fences are handled");
});

test("DA-02 links from other files into SECURITY-MODEL.md name a heading in it", () => {
  const have = anchors(fs.readFileSync(DOC, "utf8")); const bad = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
    if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "vendor" || e.name === "dist") return;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    if (!e.name.endsWith(".md")) return;
    for (const m of fs.readFileSync(p, "utf8").matchAll(/SECURITY-MODEL\.md#([^)\s"']+)/g)) if (!have.has(decodeURIComponent(m[1]))) bad.push(path.relative(ROOT, p) + " #" + m[1]);
  });
  walk(ROOT);
  assert.deepEqual(bad, []);
});
