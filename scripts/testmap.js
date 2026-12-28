#!/usr/bin/env node
/* Test map generator: writes docs/TESTMAP.md, one entry per test file (app/test/*.test.js and *.smoke.js,
 * server/test/*.test.js, scripts/*.test.js, deploy/test/*.test.js) with what it covers (the first sentence of its header
 * comment: the first block comment, or the leading // lines, before any code) and the test ids it names (ok("SU-01 …"),
 * test("BND-02 …"): an id in capitals with a two- or three-digit number at the start of a string passed to a call).
 *   node scripts/testmap.js           rewrite docs/TESTMAP.md
 *   node scripts/testmap.js --check   exit 1 when docs/TESTMAP.md is out of date (a test file, header or id changed)
 * The output is sorted (folders in a fixed order, files and ids by name), so the same tree always gives the same file.
 * Run by npm run gen / gen:check. Tests: scripts/testmap.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const DOC = path.join(ROOT, "docs", "TESTMAP.md");
const DIRS = [
  { dir: "app/test", what: "App unit tests (`node scripts/run-tests.js --unit`) and smoke tests (`--smoke`)", keep: f => f.endsWith(".test.js") || f.endsWith(".smoke.js") },
  { dir: "server/test", what: "Sync server tests (`cd server && node --test test/*.test.js`)", keep: f => f.endsWith(".test.js") },
  { dir: "scripts", what: "Tooling tests (`node --test scripts/*.test.js`)", keep: f => f.endsWith(".test.js") },
  { dir: "deploy/test", what: "Deploy file tests (`node --test deploy/test/*.test.js`)", keep: f => f.endsWith(".test.js") },
];

/** The header comment of a source file: its first comment before any code (a shebang and "use strict" may come first), as
 *  plain text with the comment markers removed; "" when the file starts with code. */
function header(src) {
  const lines = String(src).replace(/^#![^\n]*\n/, "").split("\n");
  let i = 0;
  while (i < lines.length && /^\s*(?:(["'])use strict\1;?)?\s*$/.test(lines[i])) i++;
  const first = (lines[i] || "").trim();
  if (first.startsWith("/*")) {
    const out = [];
    for (; i < lines.length; i++) {
      const end = lines[i].indexOf("*/");
      out.push(end >= 0 ? lines[i].slice(0, end) : lines[i]);
      if (end >= 0) break;
    }
    return out.map(l => l.replace(/^\s*\/\*+!?/, "").replace(/^\s*\*(?!\/)\s?/, "")).join("\n").trim();
  }
  if (first.startsWith("//")) {
    const out = [];
    for (; i < lines.length && lines[i].trim().startsWith("//"); i++) out.push(lines[i].trim().replace(/^\/\/+\s?/, ""));
    return out.join("\n").trim();
  }
  return "";
}

/** The first sentence of a text: up to the first full stop followed by white space or the end (not after e.g., i.e.,
 *  etc. or vs.), white space collapsed, at most 300 characters. */
function firstSentence(text) {
  const t = String(text).replace(/\s+/g, " ").trim();
  const re = /\.(?=\s|$)/g; let m, end = t.length;
  while ((m = re.exec(t))) { if (!/\b(?:e\.g|i\.e|etc|vs|cf)$/i.test(t.slice(0, m.index))) { end = m.index + 1; break; } }
  const s = t.slice(0, end);
  return s.length > 300 ? s.slice(0, 299).replace(/\s+\S*$/, "") + " …" : s;
}

const ID = /\(\s*["'`]([A-Z][A-Z0-9]{0,11}-\d{2,3}[a-z]?)(?=[\s:"'`)])/g;
/** The test ids a file names: an id at the start of a string literal passed to a call, unique and sorted. */
function ids(src) {
  return [...new Set([...String(src).matchAll(ID)].map(m => m[1]))].sort(byId);
}
function byId(a, b) {
  const [, pa, na, sa] = /^(.*)-(\d+)([a-z]?)$/.exec(a), [, pb, nb, sb] = /^(.*)-(\d+)([a-z]?)$/.exec(b);
  return pa < pb ? -1 : pa > pb ? 1 : Number(na) - Number(nb) || na.length - nb.length || (sa < sb ? -1 : sa > sb ? 1 : 0);
}
/** Sorted ids written compactly: runs of consecutive numbers of one prefix become "XX-01..05". */
function compact(list) {
  const out = [];
  for (let i = 0; i < list.length;) {
    const [, p, n, s] = /^(.*)-(\d+)([a-z]?)$/.exec(list[i]); let j = i;
    if (!s) while (j + 1 < list.length) { const [, p2, n2, s2] = /^(.*)-(\d+)([a-z]?)$/.exec(list[j + 1]); const [, , nj] = /^(.*)-(\d+)([a-z]?)$/.exec(list[j]); if (p2 !== p || s2 || n2.length !== n.length || Number(n2) !== Number(nj) + 1) break; j++; }
    out.push(j - i >= 2 ? `${list[i]}..${/-(\d+)$/.exec(list[j])[1]}` : list.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return out.join(", ");
}

/** Every test file: [{file, about, ids}], in DIRS order, files sorted by name. */
function scan(root = ROOT) {
  const out = [];
  for (const d of DIRS) {
    const abs = path.join(root, d.dir);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs).filter(d.keep).sort()) {
      const src = fs.readFileSync(path.join(abs, f), "utf8");
      out.push({ dir: d.dir, file: `${d.dir}/${f}`, about: firstSentence(header(src)), ids: ids(src) });
    }
  }
  return out;
}

/** Markdown-safe text: outside `code spans`, * and _ are escaped and < > become entities, so a header such as
 *  "app/test/*.smoke.js and the *-lib.js helpers" or "<script> tags" reads as written. */
const md = t => t.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(/[*_\\]/g, c => "\\" + c).replace(/</g, "&lt;").replace(/>/g, "&gt;"))).join("");

/** docs/TESTMAP.md for the given scan. */
function render(rows = scan()) {
  const o = ["# Test map", "",
    "Generated by `node scripts/testmap.js` (`--check` verifies it; `npm run gen` rewrites it with the other generated files); do not edit by hand.",
    "Each test file, what it covers (the first sentence of its header comment) and the test ids it names. A file without a",
    "header comment says so: add one (what it tests, what runs it, its ids) and regenerate.", "",
    `${rows.length} test files, ${rows.reduce((a, r) => a + r.ids.length, 0)} test ids.`, ""];
  for (const d of DIRS) {
    const mine = rows.filter(r => r.dir === d.dir);
    if (!mine.length) continue;
    o.push(`## ${d.dir}`, "", `${d.what}: ${mine.length} files.`, "");
    for (const r of mine) o.push(`- \`${r.file}\`: ${md(r.about) || "(no header comment)"}${r.ids.length ? ` Ids: ${compact(r.ids)}.` : ""}`);
    o.push("");
  }
  return o.join("\n");
}

if (require.main === module) {
  const text = render();
  const cur = fs.existsSync(DOC) ? fs.readFileSync(DOC, "utf8") : "";
  if (process.argv.includes("--check")) {
    if (cur !== text) { console.log("docs/TESTMAP.md is out of date: run node scripts/testmap.js"); process.exit(1); }
    console.log("docs/TESTMAP.md up to date");
  } else {
    fs.writeFileSync(DOC, text);
    console.log(`wrote docs/TESTMAP.md (${text.split("\n").length} lines)`);
  }
}

module.exports = { header, firstSentence, ids, compact, md, scan, render, DOC };
