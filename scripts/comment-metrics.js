#!/usr/bin/env node
/* Comment-coverage ratchet (docs/RESTRUCTURE-PLAN.md rule; test: app/test/comments.test.js). Per folder of app/js
 * (and app/src/lib, the source of the generated app/lib, as the folder "lib"): the share of module-level named functions of at least BIG bytes that carry a doc comment
 * (scripts/fn-scan.js: a comment right before the declaring statement or at the end of its first line), and the files
 * without a full header (a header block of at least HEADER_MIN characters that names its tests). The percentages may
 * not fall and the header count may not rise.
 *
 *   node scripts/comment-metrics.js                   per-folder table and the files without a full header
 *   node scripts/comment-metrics.js --write-baseline  write app/test/comment-baseline.json (after coverage improved)
 *
 * API: analyse({srcs?}) → {folders: {name: {fns, big, bigDoc, pct, thin}}, thin: [file], total: {…}}; compare(r, base)
 * → {fell: [msg], rose: [msg]} (fell = got worse); BASELINE. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { scan } = require("./fn-scan.js");

const BASELINE = path.join(__dirname, "..", "app", "test", "comment-baseline.json");
const BIG = 160, HEADER_MIN = 120;
const folderOf = f => (f.startsWith("src/lib/") ? "lib" : f.split("/")[1]); // lib: app/src/lib, the source of the generated app/lib
/** A full header: long enough to say what the file is, what it exposes and loads, and which tests cover it. */
const fullHeader = h => h.length >= HEADER_MIN && /\btests?\b|\.(test|smoke)\.js/i.test(h);
const pctOf = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 100);

function analyse(opts = {}) {
  const { files } = scan(opts);
  const folders = {}; const thin = [];
  for (const [file, f] of Object.entries(files)) {
    const k = folderOf(file); const a = folders[k] = folders[k] || { files: 0, fns: 0, doc: 0, big: 0, bigDoc: 0, thin: 0 };
    a.files++; a.fns += f.fns.length; a.doc += f.fns.filter(x => x.doc).length;
    const big = f.fns.filter(x => x.bytes >= BIG); a.big += big.length; a.bigDoc += big.filter(x => x.doc).length;
    if (!fullHeader(f.header)) { a.thin++; thin.push(file); }
  }
  const total = { files: 0, fns: 0, doc: 0, big: 0, bigDoc: 0, thin: 0 };
  for (const a of Object.values(folders)) { Object.keys(total).forEach(k => (total[k] += a[k])); a.pct = pctOf(a.bigDoc, a.big); a.pctAll = pctOf(a.doc, a.fns); }
  total.pct = pctOf(total.bigDoc, total.big); total.pctAll = pctOf(total.doc, total.fns);
  return { folders, thin: thin.sort(), total };
}
/** What got worse (fell) or better (rose) against the baseline. */
function compare(r, base) {
  const fell = [], rose = [];
  for (const [k, b] of Object.entries(base.folders)) {
    const a = r.folders[k]; if (!a) continue; // a folder that went away
    if (a.pct < b.pct) fell.push(`${k}: documented ${a.pct}% < ${b.pct}% (functions >= ${BIG} B)`); else if (a.pct > b.pct) rose.push(`${k}: ${b.pct}% -> ${a.pct}%`);
  }
  for (const k of Object.keys(r.folders)) if (!base.folders[k] && r.folders[k].big) rose.push(`${k}: new folder (${r.folders[k].pct}%)`);
  if (r.total.thin > base.thin) fell.push(`files without a full header: ${r.total.thin} > ${base.thin}`); else if (r.total.thin < base.thin) rose.push(`files without a full header: ${base.thin} -> ${r.total.thin}`);
  return { fell, rose };
}

module.exports = { analyse, compare, fullHeader, BASELINE, BIG, HEADER_MIN };

if (require.main === module) {
  const r = analyse();
  if (process.argv.includes("--write-baseline")) {
    const folders = {}; for (const [k, a] of Object.entries(r.folders).sort()) folders[k] = { pct: a.pct, big: a.big, bigDoc: a.bigDoc };
    fs.writeFileSync(BASELINE, JSON.stringify({ note: `Ratchet for app/test/comments.test.js: per folder, the documented share of module-level functions of at least ${BIG} bytes may not fall, and the count of files without a full header may not rise. Regenerate with \`node scripts/comment-metrics.js --write-baseline\` after improving them.`, total: r.total.pct, thin: r.total.thin, folders }, null, 2) + "\n");
    console.log(`wrote ${path.relative(process.cwd(), BASELINE)}: ${r.total.pct}% documented (>= ${BIG} B), ${r.total.thin} files without a full header`);
  } else {
    console.log("folder        files   fns  doc%  >=160B  doc%  no full header");
    for (const [k, a] of Object.entries(r.folders).sort((x, y) => y[1].big - x[1].big)) console.log(`${k.padEnd(13)} ${String(a.files).padStart(5)} ${String(a.fns).padStart(5)} ${String(a.pctAll).padStart(5)} ${String(a.big).padStart(7)} ${String(a.pct).padStart(5)} ${String(a.thin).padStart(6)}`);
    console.log(`TOTAL         ${String(r.total.files).padStart(5)} ${String(r.total.fns).padStart(5)} ${String(r.total.pctAll).padStart(5)} ${String(r.total.big).padStart(7)} ${String(r.total.pct).padStart(5)} ${String(r.total.thin).padStart(6)}`);
    if (process.argv.includes("--thin")) console.log("\n" + r.thin.join("\n"));
  }
}
