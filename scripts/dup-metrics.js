#!/usr/bin/env node
/* Duplicate-function ratchet (docs: app/CONTRACT.md "Ratchets"; test: app/test/dups.test.js). Counts the module-level
 * named functions of app/js and app/src/lib (scripts/fn-scan.js; the lib/ sources) whose body, with its locals renamed and at least MIN_TOKENS
 * tokens long, equals another one's: each cluster of n copies counts n - 1. A copy marked `// dup-ok: <reason>` (on the
 * line before the declaration or at its end: a Node / vendored module that must stay self-contained, or a security
 * validator that must not share code) does not count; every marker is listed in the baseline so the allow-list is reviewed.
 *
 *   node scripts/dup-metrics.js                   counts and the largest clusters
 *   node scripts/dup-metrics.js --write-baseline  write app/test/dup-baseline.json (only after the count fell)
 *
 * API: analyse({srcs?}) → {count, clusters: [[{file, name, line}]], allowed: ["file:name: reason"]}; BASELINE, MIN_TOKENS. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { scan } = require("./fn-scan.js");

const BASELINE = path.join(__dirname, "..", "app", "test", "dup-baseline.json");
const MIN_TOKENS = 8;

function analyse(opts = {}) {
  const { files } = scan(opts);
  const by = new Map(); const allowed = [];
  for (const [file, f] of Object.entries(files)) for (const fn of f.fns) {
    if (fn.dupOk) { allowed.push(`${file}:${fn.name}: ${fn.dupOk}`); continue; }
    if (fn.tokens < MIN_TOKENS) continue;
    (by.get(fn.hash) || by.set(fn.hash, []).get(fn.hash)).push({ file, name: fn.name, line: fn.line, tokens: fn.tokens });
  }
  const clusters = [...by.values()].filter(l => l.length > 1).sort((a, b) => b.length - a.length || b[0].tokens - a[0].tokens);
  return { count: clusters.reduce((a, l) => a + l.length - 1, 0), clusters, allowed: allowed.sort() };
}

module.exports = { analyse, BASELINE, MIN_TOKENS };

if (require.main === module) {
  const r = analyse();
  if (process.argv.includes("--write-baseline")) {
    fs.writeFileSync(BASELINE, JSON.stringify({ note: "Ratchet for app/test/dups.test.js: the count of duplicate module-level functions may only fall. Regenerate with `node scripts/dup-metrics.js --write-baseline` after removing copies. `allowed` lists every `// dup-ok:` marker (reviewed allow-list).", count: r.count, clusters: r.clusters.length, allowed: r.allowed }, null, 2) + "\n");
    console.log(`wrote ${path.relative(process.cwd(), BASELINE)}: ${r.count} duplicates in ${r.clusters.length} clusters, ${r.allowed.length} dup-ok markers`);
  } else {
    console.log(`${r.count} duplicate module-level functions in ${r.clusters.length} clusters (${r.allowed.length} dup-ok markers)`);
    r.clusters.slice(0, 40).forEach(l => console.log(`  ${l.length}x ${l[0].tokens} tokens: ` + l.map(x => `${x.file}:${x.line} ${x.name}`).join(", ")));
  }
}
