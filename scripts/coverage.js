#!/usr/bin/env node
/* Code coverage with a ratchet (docs/testing.md "Coverage"; tests: scripts/coverage.test.js). Node built-ins only: it runs
 * the server suite (node --test server/test/*.test.js) and the app unit tests (app/test/*.test.js, a few at a time) with
 * NODE_V8_COVERAGE set, reads the raw V8 coverage every process wrote, merges it itself and reports line, branch and
 * function coverage per folder and per file for app/lib, app/js (what the unit tests reach) and server/src.
 *
 *   node scripts/coverage.js                     run both suites, print the per-folder table, write the JSON summary
 *   node scripts/coverage.js --files             ... and the per-file table (with the uncovered line ranges: --lines)
 *   node scripts/coverage.js --check             ... and fail if a folder's (or a file's named in the baseline's "files") line, branch or function share fell by more than
 *                                                TOLERANCE points below scripts/coverage-baseline.json (the ratchet)
 *   node scripts/coverage.js --write-baseline    ... and write the baseline (after coverage rose; never to hide a fall)
 *   --only=server|unit  one suite      --from=DIR  reuse raw V8 coverage in DIR (no run)    --keep=DIR  keep the raw files
 *   --json=PATH  summary path (default dist/coverage/summary.json)     --jobs=N  unit tests at a time (default: CPUs)
 *
 * How the raw data becomes numbers. V8 reports, per script, functions with ranges [start, end) of character offsets and
 * an execution count; a function's first range is the whole function and later ones are blocks inside it (branch arms,
 * the rest of a block after a return, the right side of && / ||). Ranges nest, and the innermost range that contains a
 * character gives its count (V8 leaves out a block whose count equals its parent's). paint() applies that rule per
 * process; the counts of all processes are then added per file. From the merged counts:
 *   line      a line with code on it (not blank, not only comments, not only closing ")]};," punctuation) is covered
 *             when any of its code characters ran
 *   branch    every block range V8 reported in any process (a function's ranges after the first); covered when any
 *             code character inside it ran. Blocks that always ran exactly as often as their parent are never reported,
 *             so they count neither way: the branch share is over the blocks V8 could tell apart
 *   function  every function range (not the script itself); covered when its count is above zero
 * A file nobody loaded counts all its code lines as uncovered (no branches or functions are known for it). Scripts the
 * tests run through vm without a file name cannot be placed and are left out. The server's copies of app modules
 * (server/vendor, server/scripts/vendor.js: the app file after a one-line header comment) count toward the app file.
 *
 * API: codeMask(src) → Uint8Array; paint(functions, len) → Uint32Array; createAcc(src) / addScript(acc, functions);
 * fileStats(acc) → {lines, linesHit, branches, branchesHit, functions, functionsHit, uncovered}; analyse(entries, opts);
 * summarise(files) → {folders, total}; compare(summary, baseline, tol) → {fell, rose}; runSuites(opts); BASELINE. */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { fileURLToPath } = require("node:url");

const ROOT = path.join(__dirname, "..");
const BASELINE = path.join(__dirname, "coverage-baseline.json");
const FOLDERS = ["app/lib", "app/js", "server/src"];
const TOLERANCE = 0.5; // percentage points a folder's line or branch share may fall before --check fails
// A hung server test must be named before the CI job's own limit (timeout-minutes: 30 for "Coverage (ratchet)") kills
// the run: each test may take TEST_TIMEOUT_MS (node --test --test-timeout fails it by name), the whole suite
// SERVER_SUITE_MS, after which it is stopped and its last lines are printed (COV-09)
const TEST_TIMEOUT_MS = 300000, SERVER_SUITE_MS = 1200000;
const CLOSERS = new Set([")", "]", "}", ";", ","]);
const RE_WORDS = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);

/* ---------- source: which characters are code ---------- */

/** Scans a string or regular-expression literal body from i (just after the opening delimiter) to just after its close. */
function skipQuoted(src, i, close) {
  let inClass = false;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") { i++; continue; }
    if (c === "\n" && close !== "`") return i; // an unterminated literal ends at the line break
    if (close === "/") { if (c === "[") inClass = true; else if (c === "]") inClass = false; else if (c === "/" && !inClass) return i + 1; continue; }
    if (c === close) return i + 1;
  }
  return i;
}

/** Scans a template literal from i (inside it) to just after its closing backquote or its next "${"; {end, open}. */
function skipTemplate(src, i) {
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") { i++; continue; }
    if (c === "`") return { end: i + 1, open: false };
    if (c === "$" && src[i + 1] === "{") return { end: i + 2, open: true };
  }
  return { end: i, open: false };
}

/** src → Uint8Array with 1 for every character that is code: not white space and not inside a comment. Strings,
 * template literals and regular expressions count as code; "/" starts a regular expression where an expression is
 * expected (after an operator, an opening bracket, a keyword such as return, or at the start). */
function codeMask(src) {
  const n = src.length; const m = new Uint8Array(n);
  let i = 0, prev = "", word = ""; const tmpl = []; let depth = 0;
  const mark = (a, b) => m.fill(1, a, b);
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\v" || c === "\f" || c === " " || c === "﻿") { i++; continue; }
    let j = i + 1;
    if (c === '"' || c === "'") j = skipQuoted(src, i + 1, c);
    else if (c === "`" || (c === "}" && tmpl.length && tmpl[tmpl.length - 1] === depth - 1)) {
      if (c === "}") { tmpl.pop(); depth--; }
      const t = skipTemplate(src, i + 1); j = t.end;
      if (t.open) { tmpl.push(depth); depth++; }
    } else if (c === "/" && (prev === "" || "(,=:[!&|?{};+-*%<>~^".includes(prev) || (prev === "w" && RE_WORDS.has(word)))) j = skipQuoted(src, i + 1, "/");
    else if (/[\w$\u0080-￿]/.test(c)) { while (j < n && /[\w$\u0080-￿]/.test(src[j])) j++; word = src.slice(i, j); prev = "w"; mark(i, j); i = j; continue; }
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    mark(i, j); prev = c === '"' || c === "'" || c === "`" || c === "/" || c === "}" ? "v" : c; i = j;
  }
  return m;
}

/* ---------- raw V8 coverage → counts ---------- */

/** One process's functions for one script → per-character counts (length len): every range paints its count over
 * [startOffset, endOffset), outer ranges first, so the innermost range containing a character decides it. */
function paint(functions, len) {
  const ranges = [];
  for (const f of functions) for (const r of f.ranges) ranges.push(r);
  ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  const out = new Uint32Array(len);
  for (const r of ranges) out.fill(Math.min(r.count, 0xffffffff), Math.max(0, r.startOffset), Math.min(len, r.endOffset));
  return out;
}

/** An empty accumulator for one source file: merged counts, the block ranges and functions seen, whether it loaded. */
function createAcc(src) {
  return { src, counts: new Uint32Array(src.length), blocks: new Set(), fns: new Map(), loaded: false };
}

/** Adds one process's coverage of the script to acc (counts add up, saturating; blocks and functions are unions). */
function addScript(acc, functions) {
  const p = paint(functions, acc.src.length); const c = acc.counts;
  for (let i = 0; i < c.length; i++) if (p[i]) c[i] = Math.min(0xffffffff, c[i] + p[i]);
  acc.loaded = true;
  functions.forEach((f, k) => {
    const [whole, ...blocks] = f.ranges; if (!whole) return;
    const isScript = k === 0 && whole.startOffset === 0 && !f.functionName;
    if (!isScript) { const key = whole.startOffset + ":" + whole.endOffset; const e = acc.fns.get(key); acc.fns.set(key, { name: f.functionName, count: (e ? e.count : 0) + whole.count }); }
    if (f.isBlockCoverage) for (const b of blocks) acc.blocks.add(b.startOffset + ":" + b.endOffset);
  });
}

/** Line numbers (1-based) → compact ranges, e.g. [1,2,3,7] → "1-3,7". */
function lineRanges(lines) {
  const out = []; let a = null, b = null;
  for (const l of lines) { if (b !== null && l === b + 1) b = l; else { if (a !== null) out.push(a === b ? `${a}` : `${a}-${b}`); a = b = l; } }
  if (a !== null) out.push(a === b ? `${a}` : `${a}-${b}`);
  return out.join(",");
}

/** acc → {lines, linesHit, branches, branchesHit, functions, functionsHit, uncovered: "12-14,20"} (rules: the header). */
function fileStats(acc) {
  const { src, counts } = acc; const mask = codeMask(src);
  const s = { lines: 0, linesHit: 0, branches: 0, branchesHit: 0, functions: 0, functionsHit: 0, uncovered: "" };
  const miss = []; let start = 0, line = 1;
  for (let i = 0; i <= src.length; i++) {
    if (i < src.length && src[i] !== "\n") continue;
    let code = false, hit = false;
    for (let k = start; k < i; k++) if (mask[k] && !CLOSERS.has(src[k])) { code = true; if (counts[k]) { hit = true; break; } }
    if (code) { s.lines++; if (hit) s.linesHit++; else miss.push(line); }
    start = i + 1; line++;
  }
  for (const key of acc.blocks) {
    const [a, b] = key.split(":").map(Number); let code = false, hit = false;
    for (let k = a; k < Math.min(b, src.length); k++) if (mask[k] && !CLOSERS.has(src[k])) { code = true; if (counts[k]) { hit = true; break; } }
    if (code) { s.branches++; if (hit) s.branchesHit++; }
  }
  for (const f of acc.fns.values()) { s.functions++; if (f.count > 0) s.functionsHit++; }
  s.uncovered = lineRanges(miss);
  return s;
}

/* ---------- files, folders, baseline ---------- */

/** A file is a third-party library joined from npm packages by a bundling generator (app/lib/hpke.js and the like): its
 *  own project tests it, so it is not part of what these suites are measured on. */
const thirdParty = text => /^\/\*[^]{0,200}?GENERATED by scripts\/[a-z-]+-bundle\.js[^]{0,200}?npm packages/.test(text.slice(0, 600));
/** Every .js file under the folders (relative to root, "/" separators), sorted; third-party bundles are left out. */
function listSources(root = ROOT, folders = FOLDERS) {
  const out = [];
  const walk = rel => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = rel + "/" + e.name;
      if (e.isDirectory()) { if (e.name !== "node_modules") walk(r); } else if (e.name.endsWith(".js") && !thirdParty(fs.readFileSync(path.join(root, r), "utf8"))) out.push(r);
    }
  };
  for (const f of folders) if (fs.existsSync(path.join(root, f))) walk(f);
  return out.sort();
}

/** server/vendor/<copy> → {to: the app file it was copied from, shift: the length of its header line}, for the copies
 * that are still the app file after that one-line header comment (server/scripts/vendor.js writes them so). */
function vendorMap(root = ROOT) {
  const map = {};
  let list; try { const v = require(path.join(root, "server", "scripts", "vendor.js")); list = v.FILES.concat(v.OPTIONAL); } catch { return map; }
  for (const { from, to } of list) {
    let a, b; try { a = fs.readFileSync(path.join(root, "app", from), "utf8"); b = fs.readFileSync(path.join(root, "server", "vendor", to), "utf8"); } catch { continue; } // missing on one side
    const head = b.length - a.length;
    if (head >= 0 && b.endsWith(a) && /^(\/\*[^\n]*\*\/\n)?$/.test(b.slice(0, head))) map["server/vendor/" + to] = { to: "app/" + from, shift: head };
  }
  return map;
}

/** V8 functions of a copy whose text starts `shift` characters later than the original → the same, in the original's offsets. */
function shifted(functions, shift) {
  if (!shift) return functions;
  return functions.map(f => Object.assign({}, f, { ranges: f.ranges.map(r => ({ startOffset: Math.max(0, r.startOffset - shift), endOffset: Math.max(0, r.endOffset - shift), count: r.count })) }));
}

/** Raw coverage entries ({url, functions} per script per process) → {file: stats} for every source file under the
 * folders. opts: root, folders, sources ({rel: text}, default read from disk), alias ({rel: rel or {to, shift}}: shift =
 * how many characters the copy has before the original's text, e.g. vendorMap()). */
function analyse(entries, opts = {}) {
  const root = opts.root || ROOT; const folders = opts.folders || FOLDERS; const alias = opts.alias || {};
  const sources = opts.sources || Object.fromEntries(listSources(root, folders).map(f => [f, fs.readFileSync(path.join(root, f), "utf8")]));
  const accs = {};
  for (const e of entries) {
    if (!e.url || !e.url.startsWith("file:")) continue;
    let rel; try { rel = path.relative(root, fileURLToPath(e.url)).split(path.sep).join("/"); } catch { continue; }
    const al = alias[rel]; const shift = al && typeof al === "object" ? al.shift : 0;
    rel = al ? (typeof al === "object" ? al.to : al) : rel;
    if (!(rel in sources)) continue;
    const acc = accs[rel] = accs[rel] || createAcc(sources[rel]);
    addScript(acc, shifted(e.functions, shift));
  }
  const files = {};
  for (const rel of Object.keys(sources).sort()) {
    const acc = accs[rel] || createAcc(sources[rel]);
    files[rel] = Object.assign({ loaded: acc.loaded }, fileStats(acc));
  }
  return files;
}

const pct = (a, b) => (b ? Math.round((10000 * a) / b) / 100 : 100);
const KEYS = ["lines", "linesHit", "branches", "branchesHit", "functions", "functionsHit"];

/** {file: stats} → {folders: {folder: totals + {pctLines, pctBranches, pctFunctions, files, loaded}}, total}. */
function summarise(files, folders = FOLDERS) {
  const out = {}; const total = { files: 0, loaded: 0 }; KEYS.forEach(k => (total[k] = 0));
  for (const [rel, s] of Object.entries(files)) {
    const k = folders.find(f => rel.startsWith(f + "/")); if (!k) continue;
    const a = out[k] = out[k] || Object.fromEntries([["files", 0], ["loaded", 0]].concat(KEYS.map(x => [x, 0])));
    for (const t of [a, total]) { t.files++; if (s.loaded) t.loaded++; KEYS.forEach(x => (t[x] += s[x])); }
  }
  for (const a of Object.values(out).concat([total])) { a.pctLines = pct(a.linesHit, a.lines); a.pctBranches = pct(a.branchesHit, a.branches); a.pctFunctions = pct(a.functionsHit, a.functions); }
  return { folders: out, total };
}

/** What fell more than tol points below the baseline (fell) and what rose above it (rose), lines and branches: per folder
 * (base.folders), and per file for the files base.files names (the floors of single files, such as the security state
 * machines of the clean code audit's A7; files: the per-file stats of analyse). */
function compare(summary, base, tol = TOLERANCE, files = {}) {
  const fell = [], rose = [];
  const check = (k, a, b) => {
    if (!a) { fell.push(`${k}: no longer measured`); return; }
    for (const [what, key] of [["lines", "pctLines"], ["branches", "pctBranches"], ["functions", "pctFunctions"]]) {
      if (typeof b[what] !== "number" || typeof a[key] !== "number") continue; // functions: only where the baseline has them (TST-15)
      if (a[key] < b[what] - tol) fell.push(`${k}: ${what} ${a[key]}% < ${b[what]}% (more than ${tol} points below the baseline)`);
      else if (a[key] > b[what]) rose.push(`${k}: ${what} ${b[what]}% -> ${a[key]}%`);
    }
  };
  for (const [k, b] of Object.entries(base.folders || {})) check(k, summary.folders[k], b);
  for (const [k, b] of Object.entries(base.files || {})) check(k, files[k] && filePct(files[k]), b);
  return { fell, rose };
}
/** One file's stats → {pctLines, pctBranches, pctFunctions}. */
const filePct = s => ({ pctLines: pct(s.linesHit, s.lines), pctBranches: pct(s.branchesHit, s.branches), pctFunctions: pct(s.functionsHit, s.functions) });

/* ---------- running the suites ---------- */

/** The TAP lines of the failed tests in text: each "not ok" line with the lines after it, at most max tests (a suite's
 * summary can come thousands of lines after the test that failed, so the last lines alone don't name it). */
function failedTests(text, after = 25, max = 10) {
  const lines = String(text).split("\n"); const out = [];
  for (let i = 0, n = 0; i < lines.length && n < max; i++) if (/^\s*not ok \d/.test(lines[i])) { out.push(lines.slice(i, i + 1 + after).join("\n")); n++; i += after; }
  return out.join("\n");
}

/** Runs one command with NODE_V8_COVERAGE=dir (none when dir is null); resolves {code, out (last lines), fails (the
 * failed tests' lines, see failedTests), ms}. */
function run(cmd, args, cwd, dir, timeout) {
  return new Promise(resolve => {
    const t0 = Date.now(); let out = "", fails = "", rest = "";
    const env = Object.assign({}, process.env, { NODE_V8_COVERAGE: dir || "" }); if (!dir) delete env.NODE_V8_COVERAGE;
    const ch = spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    // fails: scanned once the text holds 4000 lines (or at the end), keeping a failed test's following lines together
    const scan = last => { const ls = rest.split("\n"); if (!last && ls.length < 4000) return; const cut = last ? ls.length : ls.length - 60; if (fails.length < 40000) { const f = failedTests(ls.slice(0, cut).join("\n")); if (f) fails += f + "\n"; } rest = ls.slice(cut).join("\n"); };
    const keep = d => { out = (out + d).slice(-8000); rest += d; scan(false); };
    ch.stdout.on("data", keep); ch.stderr.on("data", keep);
    const timer = setTimeout(() => ch.kill("SIGKILL"), timeout);
    ch.on("close", code => { clearTimeout(timer); scan(true); resolve({ code, out, fails, ms: Date.now() - t0 }); });
  });
}

/** Runs the selected suites with coverage into dir; resolves {failed: [name], coverageOnly: [name], secs: {server, unit}}
 * (coverageOnly: unit suites that failed under coverage and passed when run again without it). The unit tests run
 * jobs at a time after the server suite (whose own runner already uses every CPU). */
async function runSuites({ dir, only, jobs = os.availableParallelism ? os.availableParallelism() : os.cpus().length, log = console.log }) {
  const failed = [], coverageOnly = []; const secs = {};
  if (!only || only === "server") {
    const files = fs.readdirSync(path.join(ROOT, "server", "test")).filter(f => f.endsWith(".test.js")).sort().map(f => "test/" + f);
    log(`coverage: server suite (${files.length} files) ...`);
    const r = await run(process.execPath, ["--test", "--test-timeout=" + TEST_TIMEOUT_MS, ...files], path.join(ROOT, "server"), path.join(dir, "server"), SERVER_SUITE_MS);
    secs.server = Math.round(r.ms / 1000);
    if (r.code !== 0) { failed.push("server suite"); if (r.fails) log("failed tests:\n" + r.fails); log(r.out.split("\n").slice(-30).join("\n")); }
    log(`coverage: server suite ${r.code === 0 ? "passed" : "FAILED"} in ${secs.server} s`);
  }
  if (!only || only === "unit") {
    const files = fs.readdirSync(path.join(ROOT, "app", "test")).filter(f => f.endsWith(".test.js")).sort();
    log(`coverage: app unit tests (${files.length} files, ${jobs} at a time) ...`);
    const t0 = Date.now(); let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const f = files[next++];
        const r = await run(process.execPath, [path.join("app", "test", f)], ROOT, path.join(dir, "unit"), 600000);
        if (r.code === 0) continue;
        // V8's coverage mode changes a few things (e.g. a vm script's typeof of a global const that a later script
        // declares stays "undefined"): a suite that passes without coverage is a note, not a failure
        const again = await run(process.execPath, [path.join("app", "test", f)], ROOT, null, 600000);
        if (again.code === 0) { coverageOnly.push(f); log(`note: ${f} fails only under V8 coverage (passes without it); its coverage is partial`); continue; }
        failed.push(f); log(`FAIL ${f}\n` + r.out.split("\n").slice(-15).join("\n"));
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
    secs.unit = Math.round((Date.now() - t0) / 1000);
    log(`coverage: app unit tests ${failed.some(f => f.endsWith(".test.js")) ? "had failures" : "passed"} in ${secs.unit} s`);
  }
  return { failed, coverageOnly, secs };
}

/** Every script entry of every raw coverage file under dir (recursively), streamed one process file at a time. */
function* readRaw(dir) {
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { stack.push(p); continue; }
      if (!e.name.endsWith(".json")) continue;
      let j; try { j = JSON.parse(fs.readFileSync(p, "utf8")); } catch { continue; } // a process killed mid-write
      for (const s of j.result || []) if (s.url && s.url.startsWith("file:")) yield s;
    }
  }
}

/** The per-folder (and with --files per-file) table as text. */
function table(summary, files, withFiles, withLines) {
  const row = (name, a) => `${name.padEnd(46)} ${`${a.pctLines}`.padStart(6)} ${`${a.linesHit}/${a.lines}`.padStart(12)} ${`${a.pctBranches}`.padStart(7)} ${`${a.branchesHit}/${a.branches}`.padStart(11)} ${`${a.pctFunctions}`.padStart(7)}`;
  const out = [`${"folder / file".padEnd(46)} ${"line%".padStart(6)} ${"lines".padStart(12)} ${"branch%".padStart(7)} ${"branches".padStart(11)} ${"func%".padStart(7)}`];
  for (const [k, a] of Object.entries(summary.folders)) {
    out.push(row(`${k} (${a.loaded}/${a.files} files loaded)`, a));
    if (withFiles) for (const [rel, s] of Object.entries(files)) if (rel.startsWith(k + "/") && s.loaded) {
      const f = Object.assign({}, s, { pctLines: pct(s.linesHit, s.lines), pctBranches: pct(s.branchesHit, s.branches), pctFunctions: pct(s.functionsHit, s.functions) });
      out.push(row("  " + rel.slice(k.length + 1), f) + (withLines && s.uncovered ? `  missed ${s.uncovered}` : ""));
    }
  }
  out.push(row("TOTAL", summary.total));
  return out.join("\n");
}

module.exports = { codeMask, paint, createAcc, addScript, fileStats, lineRanges, listSources, vendorMap, analyse, summarise, compare, filePct, runSuites, failedTests, readRaw, BASELINE, FOLDERS, TOLERANCE, TEST_TIMEOUT_MS, SERVER_SUITE_MS };

if (require.main === module) {
  (async () => {
    const argv = process.argv.slice(2); const opt = k => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
    const from = opt("from"); const keep = opt("keep"); const only = opt("only");
    const jsonPath = path.resolve(opt("json") || path.join(ROOT, "dist", "coverage", "summary.json"));
    let dir = from ? path.resolve(from) : keep ? path.resolve(keep) : fs.mkdtempSync(path.join(os.tmpdir(), "trellis-cov-"));
    let failed = [], coverageOnly = [], secs = {};
    const t0 = Date.now();
    if (!from) {
      fs.mkdirSync(dir, { recursive: true });
      ({ failed, coverageOnly, secs } = await runSuites({ dir, only, jobs: Number(opt("jobs")) || undefined }));
    }
    const files = analyse(readRaw(dir), { alias: vendorMap() });
    if (!from && !keep) fs.rmSync(dir, { recursive: true, force: true });
    const summary = summarise(files);
    console.log("\n" + table(summary, files, argv.includes("--files") || argv.includes("--lines"), argv.includes("--lines")));
    fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
    fs.writeFileSync(jsonPath, JSON.stringify({ generated: new Date().toISOString(), suites: only || "server+unit", seconds: Object.assign({ total: Math.round((Date.now() - t0) / 1000) }, secs), failed, coverageOnly, folders: summary.folders, total: summary.total, files }, null, 1) + "\n");
    console.log(`\nwrote ${path.relative(process.cwd(), jsonPath)}`);
    let bad = failed.length > 0;
    if (failed.length) console.log(`\n${failed.length} suite(s) failed while measuring: ${failed.join(", ")}`);
    if (argv.includes("--write-baseline")) {
      if (only || failed.length) { console.log("--write-baseline needs both suites, passing (drop --only; fix the failures)"); process.exit(1); }
      const folders = {}; for (const [k, a] of Object.entries(summary.folders)) folders[k] = { lines: a.pctLines, branches: a.pctBranches, functions: a.pctFunctions };
      // the files with their own floor stay listed, at what they measure now
      let named = {}; try { named = JSON.parse(fs.readFileSync(BASELINE, "utf8")).files || {}; } catch { named = {}; }
      const fileFloors = {}; for (const k of Object.keys(named)) if (files[k]) { const a = filePct(files[k]); fileFloors[k] = { lines: a.pctLines, branches: a.pctBranches, functions: a.pctFunctions }; }
      fs.writeFileSync(BASELINE, JSON.stringify({ note: `Coverage ratchet (scripts/coverage.js --check): per folder, the line and branch shares may not fall more than the tolerance below these. Raise with \`node scripts/coverage.js --write-baseline\` after coverage rose.`, tolerance: TOLERANCE, folders, ...(Object.keys(fileFloors).length ? { files: fileFloors } : {}) }, null, 2) + "\n");
      console.log(`wrote ${path.relative(process.cwd(), BASELINE)}`);
    }
    if (argv.includes("--check")) {
      const base = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
      const { fell, rose } = compare(summary, base, base.tolerance ?? TOLERANCE, files);
      if (rose.length) console.log("\ncoverage rose; raise the baseline with `node scripts/coverage.js --write-baseline`:\n  " + rose.join("\n  "));
      if (fell.length) { console.log("\ncoverage fell below the baseline (add tests for the new or changed code):\n  " + fell.join("\n  ")); bad = true; } else console.log("\ncoverage check: no folder or named file fell below the baseline");
    }
    process.exit(bad ? 1 : 0);
  })().catch(e => { console.error(e); process.exit(1); });
}
