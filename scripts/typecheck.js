#!/usr/bin/env node
/* Type check with a per-file ratchet (npm run typecheck; docs/testing.md "Type check").
 * Runs tsc (the repo's typescript dev dependency) on:
 *   app/tsconfig.check.json   every app/js and app/lib script, checkJs, not strict   } errors held per file by
 *   app/tsconfig.worker.json  the Web Worker scripts (their own global scope)        } app/types/tsc-baseline.json
 *   app/tsconfig.strict.json  the whole app with strict on; only its "strictFiles"   } must have no errors at all
 *                             (the critical sync / security / store files) count     }
 *   app/src/tsconfig.json     the ES-module sources of app/lib, strict (every file)  }
 * Fails when a file has more errors than its baseline count, a file missing from the baseline has errors, the strict
 * tier has any error, or tsc reports an error outside a file (a config error). Prints how many errors were fixed
 * against the baseline; lower it then with --update.
 * Usage: node scripts/typecheck.js [--update [--allow-increase]] [--file=<path>]
 *   --update          rewrite the baseline from this run; refuses to raise any count (or add a file) unless
 *                     --allow-increase is passed as well
 *   --file=<path>     also print every error tsc reports for that file (repo-relative path, e.g. app/js/core/core.js)
 * The ratchet logic is exported for scripts/typecheck.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const BASELINE = path.join(ROOT, "app/types/tsc-baseline.json");
const TIERS = [
  { config: "app/tsconfig.check.json", ratchet: true },
  { config: "app/tsconfig.worker.json", ratchet: true },
  { config: "app/tsconfig.strict.json", ratchet: false },
  { config: "app/src/tsconfig.json", ratchet: false, whole: true },
];
const NOTE = "Per-file tsc error counts for app/tsconfig.check.json + app/tsconfig.worker.json (scripts/typecheck.js). A file may not go above its count, and a file not listed must have none. Lower it after a fix: node scripts/typecheck.js --update. Raising a count needs --allow-increase and a reason in the pull request.";

/** tsc --pretty false output → [{file, line, col, code, msg}] (file repo-relative with "/"; "" for an error outside a
 * file). Continuation lines (indented detail of the error above) are skipped. */
function parseTsc(out, cwd = ROOT, root = ROOT) {
  const errs = [];
  for (const line of String(out).split(/\r?\n/)) {
    let m = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line);
    if (m) { errs.push({ file: path.relative(root, path.resolve(cwd, m[1])).split(path.sep).join("/"), line: +m[2], col: +m[3], code: m[4], msg: m[5] }); continue; }
    m = /^error (TS\d+): (.*)$/.exec(line);
    if (m) errs.push({ file: "", line: 0, col: 0, code: m[1], msg: m[2] });
  }
  return errs;
}

/** [{file}] → {file: count}, keys sorted. */
function countByFile(errs) {
  const c = {};
  for (const e of errs) c[e.file] = (c[e.file] || 0) + 1;
  return Object.fromEntries(Object.keys(c).sort().map(k => [k, c[k]]));
}

/** Compare this run's counts with the baseline's. → {over: [{file, base, now}], fixed, total, baseTotal}.
 * over: files above their count (base 0 for a file the baseline doesn't list). fixed: errors gone against the baseline
 * (the sum of base - now over files that went down, including files now clean). */
function compare(baseFiles, counts) {
  const over = []; let fixed = 0, total = 0, baseTotal = 0;
  for (const [f, n] of Object.entries(counts)) { total += n; const b = baseFiles[f] || 0; if (n > b) over.push({ file: f, base: b, now: n }); }
  for (const [f, b] of Object.entries(baseFiles)) { baseTotal += b; const n = counts[f] || 0; if (n < b) fixed += b - n; }
  return { over, fixed, total, baseTotal };
}

/** The baseline to write after a run. Throws (code "INCREASE", .over) when a count would rise and allowIncrease is false. */
function updateBaseline(baseFiles, counts, { allowIncrease = false } = {}) {
  const { over } = compare(baseFiles, counts);
  if (over.length && !allowIncrease) { const e = new Error("refusing to raise the baseline"); Object.assign(e, { code: "INCREASE", over }); throw e; }
  const files = {};
  for (const [f, n] of Object.entries(counts)) if (n > 0 && f) files[f] = n;
  return { note: NOTE, total: Object.values(files).reduce((a, b) => a + b, 0), files };
}

/** The strict tier's errors that count: those in the config's "strictFiles" (paths relative to the config), plus any
 * error outside a file. The strict program is the whole app (so every global is in scope); the other files' errors
 * belong to the ratchet. */
function strictOnly(config, errs, root = ROOT) {
  const abs = path.join(root, config);
  const list = JSON.parse(fs.readFileSync(abs, "utf8")).strictFiles || [];
  const keep = new Set(list.map(f => path.relative(root, path.resolve(path.dirname(abs), f)).split(path.sep).join("/")));
  return errs.filter(e => !e.file || keep.has(e.file));
}

/** The installed tsc's entry script (typescript/package.json "bin"), resolved like require (NODE_PATH included). */
function tscPath() {
  const pkg = require.resolve("typescript/package.json", { paths: [ROOT] });
  const bin = JSON.parse(fs.readFileSync(pkg, "utf8")).bin;
  return path.join(path.dirname(pkg), typeof bin === "string" ? bin : bin.tsc);
}

/** Run tsc on one config. → Promise<{config, code, errs}> */
function runTsc(config) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [tscPath(), "-p", config, "--pretty", "false"], { cwd: ROOT });
    let out = "";
    p.stdout.on("data", d => { out += d; });
    p.stderr.on("data", d => { out += d; });
    p.on("error", reject);
    p.on("close", code => resolve({ config, code, out, errs: parseTsc(out) }));
  });
}

const fmt = e => `${e.file || "(no file)"}${e.line ? `(${e.line},${e.col})` : ""}: ${e.code} ${e.msg}`;

async function main(argv) {
  const update = argv.includes("--update"), allowIncrease = argv.includes("--allow-increase");
  const fileArg = (argv.find(a => a.startsWith("--file=")) || "").slice(7);
  const t0 = Date.now();
  const runs = await Promise.all(TIERS.map(t => runTsc(t.config).then(r => Object.assign(r, t))));
  let failed = false;
  for (const r of runs) if (r.code && !r.errs.length) { console.error(`typecheck: tsc -p ${r.config} failed without reporting an error:\n${r.out.slice(0, 2000)}`); failed = true; }
  const ratchet = runs.filter(r => r.ratchet).flatMap(r => r.errs);
  const strict = runs.filter(r => !r.ratchet).flatMap(r => (r.whole ? r.errs : strictOnly(r.config, r.errs)));
  for (const t of TIERS.filter(x => !x.ratchet && !x.whole)) {
    const abs = path.join(ROOT, t.config);
    for (const f of JSON.parse(fs.readFileSync(abs, "utf8")).strictFiles || []) if (!fs.existsSync(path.resolve(path.dirname(abs), f))) { console.error(`typecheck: ${t.config} strictFiles lists ${f}, which does not exist`); failed = true; }
  }
  const loose = [...ratchet, ...strict].filter(e => !e.file);
  if (loose.length) { console.error("typecheck: tsc reported errors outside a file:\n  " + loose.map(fmt).join("\n  ")); failed = true; }
  if (fileArg) for (const e of [...ratchet, ...strict].filter(x => x.file === fileArg)) console.log("  " + fmt(e));
  const counts = countByFile(ratchet.filter(e => e.file));
  const base = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, "utf8")) : { files: {} };
  const c = compare(base.files || {}, counts);
  const strictFiles = TIERS.filter(t => !t.ratchet).map(t => t.config).join(", ");
  if (strict.length) { console.error(`typecheck: ${strict.length} error(s) in the strict tier (${strictFiles}), which must have none:\n  ` + strict.map(fmt).join("\n  ")); failed = true; }
  if (update) {
    try {
      const next = updateBaseline(base.files || {}, counts, { allowIncrease });
      fs.writeFileSync(BASELINE, JSON.stringify(next, null, 2) + "\n");
      console.log(`typecheck: baseline written (${next.total} errors in ${Object.keys(next.files).length} files; was ${c.baseTotal})`);
    } catch (e) {
      if (e.code !== "INCREASE") throw e;
      console.error("typecheck: --update would raise the baseline for:\n  " + e.over.map(o => `${o.file}: ${o.base} -> ${o.now}`).join("\n  ") + "\nFix those errors, or pass --allow-increase as well (and say why in the pull request).");
      failed = true;
    }
  } else if (c.over.length) {
    console.error("typecheck: more errors than app/types/tsc-baseline.json allows:");
    for (const o of c.over) {
      console.error(`  ${o.file}: ${o.now} (baseline ${o.base})`);
      for (const e of ratchet.filter(x => x.file === o.file)) console.error("    " + fmt(e));
    }
    console.error("Fix the new errors (the list above is every error in those files; tsc can't tell which are new).");
    failed = true;
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`typecheck: ${c.total} errors in ${Object.keys(counts).length} files (baseline ${c.baseTotal}), ${c.fixed} fixed against the baseline; strict tier ${strict.length ? strict.length + " errors" : "clean"} (${secs} s)`);
  if (c.fixed && !update && !failed) console.log("  errors fell: lower the baseline with node scripts/typecheck.js --update");
  return failed ? 1 : 0;
}

if (require.main === module) main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { console.error(e); process.exitCode = 1; });

module.exports = { parseTsc, countByFile, compare, updateBaseline, strictOnly, tscPath, TIERS, NOTE };
