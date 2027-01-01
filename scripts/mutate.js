#!/usr/bin/env node
/* A small mutation tester, Node built-ins only (docs/testing.md "Mutation testing"; tests: scripts/mutate.test.js).
 * It makes small faults ("mutants") in one source file, runs that file's tests against each, and reports which mutants
 * the tests caught (killed), which they missed (survived: a behaviour no test pins, or an equivalent mutant) and which
 * hung (timed out, counted as caught). The repository itself is never written: the tests run in a temporary copy of the
 * code and tests they need (COPY below; node_modules linked), one copy per worker, removed at the end
 * (also on Ctrl-C or an error).
 *
 *   node scripts/mutate.js --file=app/lib/hlc.js --test="node app/test/hlc.test.js" [options]
 *   node scripts/mutate.js --preset=hlc            a module of PRESETS (below) with its tests; --preset=all for every one
 *   node scripts/mutate.js --preset=hlc --list     print the mutants only (no test runs)
 *   --max=N        at most N mutants (the first N in file order, or a seeded sample with --seed)
 *   --seed=S       shuffle the mutants with seed S before --max (deterministic for a given S)
 *   --lines=a-b    only mutants that start on these lines (comma-separated ranges: 10-40,90-120)
 *   --region=NAME  only mutants between the source's "mutate:begin NAME" and "mutate:end NAME" comment lines (a preset's
 *                  `region`: the selection follows the code when lines above it move)
 *   --timeout=MS   per mutant run (default: 3x the unmutated run, at least 5 s)    --jobs=N  parallel workers (default 1)
 *   --json=PATH    write the report as JSON                 --min-score=P  exit 1 when the score is below P percent
 *   A preset's `min` is its floor: a full run of it (no --max, --lines or --region) below that score exits 1. Raise a
 *   floor when tests improve the score; never lower one to let a change pass (belowFloor; MUT-08).
 *   --root=DIR     take the source and tests from DIR (e.g. an older commit unpacked) instead of this checkout
 *
 * Mutations (each a single token-level change; strings, comments and regular expressions are never touched):
 *   cmp        < ↔ <=, > ↔ >=                     eq       === ↔ !==, == ↔ !=          logic   && ↔ ||
 *   negate     if (c) → if (!(c))                 bound    + 1 ↔ - 1 (binary)          bool    true ↔ false
 *   return     return x; → return;               guard    if (c) return …; removed (the early return never happens)
 *   body       a function's body emptied
 * A mutant that no longer compiles is dropped before running. The score is (killed + timed out) / run. A mutant of an app
 * file goes into its server/vendor copy too (server/scripts/vendor.js: the file after a header line), as re-vendoring would.
 *
 * API: tokenize(src) → [{t, v, s, e}]; generate(src) → [{id, op, line, col, s, e, from, to}] in file order; apply(src, m);
 * select(mutants, {lines, seed, max}); parseLines("a-b,c"); regionLines(src, name); belowFloor(reports, opts); PRESETS. */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
// what a worker tree holds: the code and tests (not app/locales, app/vendor, app/assets or docs, which these tests never read)
const COPY = ["app/lib", "app/js", "app/test", "app/index.html", "app/CONTRACT.md", "server", "scripts", "package.json"];
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "test-results", "data"]);
/** The critical modules and their tests (docs/testing.md "Mutation testing"); .github/workflows/mutation.yml runs them. */
const PRESETS = {
  hlc: { file: "app/lib/hlc.js", test: "node app/test/hlc.test.js" },
  // sync-merge.js: its own tests, a short convergence run, and the fast suites that test parts of it directly (safeJson
  // and the schema, settings stamps, the CRDT fields, the text merge, user-defined attributes)
  "sync-merge": { file: "app/lib/sync-merge.js", test: "node app/test/sync-merge.test.js && node app/test/safe-json.test.js && node app/test/settings-meta.test.js && node app/test/crdt.test.js && node app/test/edit-merge.test.js && node app/test/uda.test.js && node app/test/crdt-converge.test.js 2 250 2" },
  "live-text": { file: "app/lib/live-text.js", test: "node app/test/live-text.test.js" },
  "sync-delta": { file: "app/lib/sync-delta.js", test: "node app/test/sync-delta.test.js" },
  witness: { file: "server/src/witness.js", test: "cd server && node --test test/ha-witness.test.js" },
  // the lease and fencing parts: the promotion lease, effective role, promotion epochs, the write gate and the
  // min-epoch check, fencing, the peer check and the lease timers; marked in ha.js by "mutate:begin ha-lease" comments
  "ha-lease": { file: "server/src/ha.js", region: "ha-lease", test: "cd server && node --test test/ha-witness.test.js test/ha-fence.test.js test/ha.test.js" },
  // the origin check, cookies, rate limiter and address keys; the outgoing-request (SSRF) guard
  security: { file: "server/src/security.js", min: 75, test: "cd server && node --test test/security-units.test.js test/security-headers.test.js test/security-input.test.js test/net-sec.test.js" },
  "safe-fetch": { file: "server/src/safe-fetch.js", min: 80, test: "cd server && node --test test/security-units.test.js test/ssrf.test.js" },
  // the encrypted delta run (encSync and the claim bookkeeping), against its refusal tests and the end-to-end cases
  "enc-sync": { file: "app/js/sync/sync-delta.js", region: "enc-sync", min: 72, test: "node app/test/sync-delta-refusals.test.js && node app/test/sync-delta-enc.test.js" },
  // the server trust layer's key document, signature checks and trustedFetch, against the real sync server in process
  "trusted-fetch": { file: "app/js/sync/server-trust.js", region: "trusted-fetch", min: 67, test: "node app/test/server-trust.test.js" },
  // the roster checks, key wraps, the sync codec and the sealed snapshot exchange of an end-to-end encrypted space
  "spaces-e2e": { file: "app/js/spaces/spaces-e2e.js", region: "spaces-e2e", min: 45, test: "node app/test/spaces-e2e-refusals.test.js && node app/test/spaces-e2e.test.js" },
};

/* ---------- tokens ---------- */

const RE_WORDS = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);
const PUNCT = [">>>=", "...", "===", "!==", "**=", "<<=", ">>=", ">>>", "&&=", "||=", "??=", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "**", "<<", ">>"];
const isIdent = c => /[\w$\u0080-￿]/.test(c);

/** Ends of a quoted string or regular expression starting at i (the opening delimiter). */
function endQuoted(src, i, close) {
  let inClass = false;
  for (i++; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") { i++; continue; }
    if (close === "/") { if (c === "[") inClass = true; else if (c === "]") inClass = false; else if (c === "/" && !inClass) { i++; while (i < src.length && isIdent(src[i])) i++; return i; } continue; }
    if (c === close || c === "\n") return i + 1;
  }
  return i;
}

/** src → tokens {t: "w" (word) | "n" (number) | "s" (string) | "x" (template part) | "r" (regexp) | "p" (punctuator),
 * v: text, s, e: offsets}. Comments and white space are skipped. Template literals become "x" parts with the tokens of
 * their ${…} expressions in between; "/" is a regular expression where an expression is expected. */
function tokenize(src) {
  const out = []; const n = src.length; let i = 0; const tmpl = []; let depth = 0;
  const prevAllowsRe = () => {
    const p = out[out.length - 1]; if (!p) return true;
    if (p.t === "w") return RE_WORDS.has(p.v);
    if (p.t === "p") return !(p.v === ")" || p.v === "]" || p.v === "}" || p.v === "++" || p.v === "--");
    return false;
  };
  const templ = (s, from) => { // from: index just inside the template
    let j = from;
    for (; j < n; j++) {
      if (src[j] === "\\") { j++; continue; }
      if (src[j] === "`") { out.push({ t: "x", v: src.slice(s, j + 1), s, e: j + 1 }); return j + 1; }
      if (src[j] === "$" && src[j + 1] === "{") { out.push({ t: "x", v: src.slice(s, j + 2), s, e: j + 2 }); tmpl.push(depth); depth++; return j + 2; }
    }
    out.push({ t: "x", v: src.slice(s), s, e: n }); return n;
  };
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (i === 0 && c === "#" && src[1] === "!") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === '"' || c === "'") { const e = endQuoted(src, i, c); out.push({ t: "s", v: src.slice(i, e), s: i, e }); i = e; continue; }
    if (c === "`") { i = templ(i, i + 1); continue; }
    if (c === "}" && tmpl.length && tmpl[tmpl.length - 1] === depth - 1) { tmpl.pop(); depth--; i = templ(i, i + 1); continue; }
    if (c === "/" && prevAllowsRe()) { const e = endQuoted(src, i, "/"); out.push({ t: "r", v: src.slice(i, e), s: i, e }); i = e; continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) { let j = i + 1; while (j < n && /[\w.]/.test(src[j])) j++; out.push({ t: "n", v: src.slice(i, j), s: i, e: j }); i = j; continue; }
    if (isIdent(c)) { let j = i + 1; while (j < n && isIdent(src[j])) j++; out.push({ t: "w", v: src.slice(i, j), s: i, e: j }); i = j; continue; }
    const p = PUNCT.find(q => src.startsWith(q, i)) || c;
    if (p === "{" || p === "(" || p === "[") depth++; else if (p === "}" || p === ")" || p === "]") depth--;
    out.push({ t: "p", v: p, s: i, e: i + p.length }); i += p.length;
  }
  return out;
}

/* ---------- mutants ---------- */

/** Index of the token closing the bracket opened at tokens[i] (or -1). A template part ending in "${" opens and one
 * starting with "}" closes. */
function closing(tokens, i) {
  let d = 0;
  for (let k = i; k < tokens.length; k++) {
    const { t, v } = tokens[k];
    if ((t === "p" && (v === ")" || v === "]" || v === "}")) || (t === "x" && v.startsWith("}"))) { d--; if (d === 0) return k; }
    if ((t === "p" && (v === "(" || v === "[" || v === "{")) || (t === "x" && v.endsWith("${"))) d++;
  }
  return -1;
}

/** Index of the last token of the statement starting at tokens[i]: up to a ";" at depth 0 (included), or before a
 * closing bracket that ends the enclosing block, or before a line break when the next token cannot continue it. */
function statementEnd(tokens, i, src) {
  let d = 0;
  for (let k = i; k < tokens.length; k++) {
    const v = tokens[k].t === "p" ? tokens[k].v : "";
    if (v === "(" || v === "[" || v === "{") d++;
    else if (v === ")" || v === "]" || v === "}") { if (d === 0) return k - 1; d--; }
    else if (v === ";" && d === 0) return k;
    const nx = tokens[k + 1];
    if (d === 0 && nx && src.slice(tokens[k].e, nx.s).includes("\n") && nx.t === "w" && !["in", "of", "instanceof"].includes(nx.v)) {
      const cur = tokens[k]; if (!(cur.t === "p" && cur.v !== ")" && cur.v !== "]" && cur.v !== "}" && cur.v !== "++" && cur.v !== "--")) return k;
    }
  }
  return tokens.length - 1;
}

const SWAP = { "<": "<=", "<=": "<", ">": ">=", ">=": ">", "===": "!==", "!==": "===", "==": "!=", "!=": "==", "&&": "||", "||": "&&" };
const OP_OF = { "<": "cmp", "<=": "cmp", ">": "cmp", ">=": "cmp", "===": "eq", "!==": "eq", "==": "eq", "!=": "eq", "&&": "logic", "||": "logic" };
const VALUE_END = tk => tk && (tk.t === "w" || tk.t === "n" || tk.t === "s" || tk.t === "r" || (tk.t === "x" && tk.v.endsWith("`")) || (tk.t === "p" && (tk.v === ")" || tk.v === "]")));

const isPunct = (tk, v) => !!tk && tk.t === "p" && tk.v === v;
const isWord = (tk, v) => !!tk && tk.t === "w" && tk.v === v;
/** Whether the word at tk[i] is a property name ("o.return"), not a keyword. */
const isMember = (tk, i) => isPunct(tk[i - 1], ".");

/* The operators: (tokens, index, source, add) look at one token and add(op, start, end, replacement) the faults it
 * allows. ORDER is the order of two mutants that start at the same place. */
const ORDER = ["cmp", "eq", "logic", "bound", "bool", "negate", "guard", "return", "body"];

/** A comparison, equality or logical operator becomes its counterpart (SWAP). */
function swapOperator(tk, i, src, add) {
  const t = tk[i];
  if (t.t === "p" && SWAP[t.v]) add(OP_OF[t.v], t.s, t.e, SWAP[t.v]);
}
/** true ↔ false. */
function flipBoolean(tk, i, src, add) {
  const t = tk[i];
  if (!(isWord(t, "true") || isWord(t, "false")) || isMember(tk, i) || isPunct(tk[i - 1], "?.")) return;
  add("bool", t.s, t.e, t.v === "true" ? "false" : "true");
}
/** A binary "+ 1" ↔ "- 1". */
function shiftBound(tk, i, src, add) {
  const t = tk[i], next = tk[i + 1];
  if ((isPunct(t, "+") || isPunct(t, "-")) && next && next.t === "n" && next.v === "1" && VALUE_END(tk[i - 1])) add("bound", t.s, t.e, t.v === "+" ? "-" : "+");
}
/** An "if": its condition negated, and the whole of it removed when it is an early return. */
function changeIf(tk, i, src, add) {
  if (!isWord(tk[i], "if") || !tk[i + 1] || tk[i + 1].v !== "(") return;
  const c = closing(tk, i + 1); if (c < 0) return;
  const cond = [tk[i + 1].e, tk[c].s];
  add("negate", ...cond, "!(" + src.slice(...cond) + ")");
  const end = guardEnd(tk, c + 1, src);
  if (end >= 0) add("guard", tk[i].s, tk[end].e, ";");
}
/** The last token of an early return that starts at tk[r]: "return …;" or "{ return …; }" without an else; -1 when it is
 * something else. */
function guardEnd(tk, r, src) {
  const braced = isPunct(tk[r], "{"); if (braced) r++;
  if (!isWord(tk[r], "return")) return -1;
  let end = statementEnd(tk, r, src);
  if (braced) { if (!tk[end + 1] || tk[end + 1].v !== "}") return -1; end++; }
  return isWord(tk[end + 1], "else") ? -1 : end;
}
/** "return value" becomes "return". */
function dropReturnValue(tk, i, src, add) {
  if (!isWord(tk[i], "return") || isMember(tk, i)) return;
  const end = statementEnd(tk, i, src), last = tk[end] && tk[end].v === ";" ? end - 1 : end;
  if (last > i && src.slice(tk[i].e, tk[last].e).trim() !== "") add("return", tk[i].e, tk[last].e, "");
}
/** The body of a function declared with "function" becomes empty. */
function emptyBody(tk, i, src, add) {
  if (!isWord(tk[i], "function") || isMember(tk, i)) return;
  let k = i + 1; while (tk[k] && tk[k].v !== "(") k++;
  const open = closing(tk, k) + 1; if (open <= 0 || !tk[open] || tk[open].v !== "{") return;
  const close = closing(tk, open); if (close < 0 || close === open + 1) return; // already empty
  add("body", tk[open].e, tk[close].s, "");
}
const OPERATORS = [swapOperator, shiftBound, flipBoolean, changeIf, dropReturnValue, emptyBody];

/** offset → its line and column in src, both from 1. */
function positionIn(src) {
  const starts = [0]; for (let i = 0; i < src.length; i++) if (src[i] === "\n") starts.push(i + 1);
  return at => {
    let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= at) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, col: at - starts[lo] + 1 };
  };
}
/** src → every mutant, in file order (by offset, then operator): {id, op, line, col, s, e, from, to}; apply() makes it. */
function generate(src) {
  const tk = tokenize(src), out = [], position = positionIn(src);
  const add = (op, s, e, to) => out.push({ op, s, e, from: src.slice(s, e), to });
  for (let i = 0; i < tk.length; i++) for (const look of OPERATORS) look(tk, i, src, add);
  out.sort((a, b) => a.s - b.s || ORDER.indexOf(a.op) - ORDER.indexOf(b.op) || a.e - b.e);
  return out.map((m, k) => Object.assign({ id: k + 1 }, position(m.s), m));
}

/** The mutated source. */
const apply = (src, m) => src.slice(0, m.s) + m.to + src.slice(m.e);

/** Whether the source still compiles (as a CommonJS module body, which also accepts classic scripts). */
function compiles(src) {
  try { new vm.Script("(function (exports, require, module, __filename, __dirname) {" + src.replace(/^#!.*/, "") + "\n})"); return true; } catch { return false; }
}

/** "10-20,33" → [[10, 20], [33, 33]]. */
function parseLines(spec) {
  return String(spec).split(",").filter(Boolean).map(r => { const [a, b] = r.split("-").map(Number); return [a, Number.isFinite(b) ? b : a]; });
}

/** The line ranges between "mutate:begin NAME" and "mutate:end NAME" comment lines of src → [[a, b], …] (the lines
 * inside, markers excluded). Throws when there is no region, a begin has no end, an end has no begin, or regions nest:
 * a preset that selects nothing must fail, not report 100 %. */
function regionLines(src, name) {
  const lines = String(src).split("\n"), out = []; let open = 0;
  const re = new RegExp(`^\\s*//\\s*mutate:(begin|end)\\s+${String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);
  lines.forEach((l, i) => {
    const m = re.exec(l); if (!m) return;
    if (m[1] === "begin") { if (open) throw new Error(`mutate region ${name}: begin on line ${i + 1} inside the region of line ${open}`); open = i + 1; }
    else { if (!open) throw new Error(`mutate region ${name}: end on line ${i + 1} without a begin`); if (i > open) out.push([open + 1, i]); open = 0; }
  });
  if (open) throw new Error(`mutate region ${name}: begin on line ${open} has no end`);
  if (!out.length) throw new Error(`mutate region ${name}: no "// mutate:begin ${name}" marker in the file`);
  return out;
}

/** The mutants inside the marked region (all of them when region is empty). */
function inRegion(mutants, src, region) {
  if (!region) return mutants;
  const rs = regionLines(src, region);
  return mutants.filter(m => rs.some(([a, b]) => m.line >= a && m.line <= b));
}

/** A seeded PRNG (mulberry32) → () → [0, 1). */
function rng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The mutants to run: filtered by lines, shuffled with the seed (Fisher-Yates), cut to max. Without a seed: file order. */
function select(mutants, { lines = null, seed = null, max = 0 } = {}) {
  let ms = mutants;
  if (lines) { const rs = typeof lines === "string" ? parseLines(lines) : lines; ms = ms.filter(m => rs.some(([a, b]) => m.line >= a && m.line <= b)); }
  if (seed !== null && seed !== undefined && seed !== "") { ms = ms.slice(); const r = rng(seed); for (let i = ms.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ms[i], ms[j]] = [ms[j], ms[i]]; } }
  return max > 0 ? ms.slice(0, max) : ms;
}

/* ---------- running ---------- */

/** A temporary copy (under base) of the folders of root the tests need → its path (node_modules linked, not copied). */
function makeTree(base, root = ROOT, copy = COPY) {
  const dir = fs.mkdtempSync(path.join(base, "tree-"));
  for (const f of copy) {
    const from = path.join(root, f); if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(dir, f), { recursive: true, filter: p => !SKIP_DIRS.has(path.basename(p)) || p === from });
  }
  const nm = path.join(root, "node_modules"); if (fs.existsSync(nm)) fs.symlinkSync(fs.realpathSync(nm), path.join(dir, "node_modules"));
  return dir;
}

/** The server's vendored copies of an app file (server/vendor/*.js: the file after a header line, server/scripts/vendor.js)
 * → [{path, prefix}]: a mutant goes into them too, as a re-vendored build would carry it (and the tests that compare the
 * copy with the app file still pass). */
function copiesOf(root, file, src) {
  const dir = path.join(root, "server", "vendor");
  if (!file.startsWith("app/") || !fs.existsSync(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".js")).sort()) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    if (text.endsWith(src) && /^(\/\*[^\n]*\*\/\n)?$/.test(text.slice(0, text.length - src.length))) out.push({ path: "server/vendor/" + f, prefix: text.slice(0, text.length - src.length) });
  }
  return out;
}

/** Runs the test command in cwd → {status: "pass" | "fail" | "timeout", ms, tail}. The whole process group is killed on
 * a timeout. */
function runTest(cmd, cwd, timeout) {
  return new Promise(resolve => {
    const t0 = Date.now(); let tail = ""; let timedOut = false;
    const ch = spawn("sh", ["-c", cmd], { cwd, detached: true, stdio: ["ignore", "pipe", "pipe"], env: testEnv() });
    const keep = d => { tail = (tail + d).slice(-3000); };
    ch.stdout.on("data", keep); ch.stderr.on("data", keep);
    const kill = () => { try { process.kill(-ch.pid, "SIGKILL"); } catch { /* gone */ } };
    const timer = timeout ? setTimeout(() => { timedOut = true; kill(); }, timeout) : null;
    running.add(kill);
    ch.on("close", code => { clearTimeout(timer); running.delete(kill); resolve({ status: timedOut ? "timeout" : code === 0 ? "pass" : "fail", ms: Date.now() - t0, tail }); });
  });
}
const running = new Set();
/** The environment for test runs: this one without NODE_V8_COVERAGE (a mutation run under scripts/coverage.js). */
function testEnv() { const e = Object.assign({}, process.env); delete e.NODE_V8_COVERAGE; return e; }

/** Mutation-tests one file: {file, test, lines?, region? (a marked region, see regionLines), max?, seed?, timeout?, jobs?, log, base (for the temporary trees),
 * root?, copy? (what a tree holds: default the repository's COPY)} → the report
 * {file, copies, test, total, run, killed, survived, timedOut, invalid, score, baselineMs, results: [{…mutant, status, ms}]}. */
async function mutateFile({ file, test, lines = null, region = null, max = 0, seed = null, timeout = 0, jobs = 1, log = console.log, base, root = ROOT, copy = COPY }) {
  const src = fs.readFileSync(path.join(root, file), "utf8");
  const files = [{ path: file, prefix: "" }].concat(copiesOf(root, file, src));
  const all = generate(src); const chosen = select(inRegion(all, src, region), { lines, seed, max });
  const trees = []; for (let j = 0; j < Math.max(1, jobs); j++) trees.push(makeTree(base, root, copy));
  const first = await runTest(test, trees[0], 0);
  if (first.status !== "pass") throw new Error(`the tests fail without any mutant (${test}):\n${first.tail}`);
  const limit = timeout || Math.max(5000, 3 * first.ms);
  log(`${file}: ${chosen.length} of ${all.length} mutants; unmutated run ${Math.round(first.ms / 100) / 10} s, timeout ${Math.round(limit / 1000)} s, ${trees.length} worker(s)`);
  const results = []; let next = 0;
  const worker = async tree => {
    const targets = files.map(f => ({ at: path.join(tree, f.path), prefix: f.prefix }));
    while (next < chosen.length) {
      const m = chosen[next++]; const code = apply(src, m);
      if (!compiles(code)) { results.push(Object.assign({}, m, { status: "invalid", ms: 0 })); continue; }
      for (const t of targets) fs.writeFileSync(t.at, t.prefix + code);
      let r; try { r = await runTest(test, tree, limit); } finally { for (const t of targets) fs.writeFileSync(t.at, t.prefix + src); }
      const status = r.status === "pass" ? "survived" : r.status === "timeout" ? "timeout" : "killed";
      results.push(Object.assign({}, m, { status, ms: r.ms }));
      if (status === "survived") log(`  SURVIVED ${file}:${m.line}:${m.col} [${m.op}] ${show(m)}`);
    }
  };
  try { await Promise.all(trees.map(worker)); } finally { for (const t of trees) fs.rmSync(t, { recursive: true, force: true }); }
  results.sort((a, b) => a.id - b.id);
  const count = st => results.filter(r => r.status === st).length;
  const killed = count("killed"), survived = count("survived"), timedOut = count("timeout"), invalid = count("invalid");
  const run = killed + survived + timedOut;
  return { file, copies: files.slice(1).map(f => f.path), test, lines, seed, max, total: all.length, run, killed, survived, timedOut, invalid, score: run ? Math.round((1000 * (killed + timedOut)) / run) / 10 : 100, baselineMs: first.ms, results };
}

/** A mutant as one line: "from" → "to" (long texts shortened). */
function show(m) {
  const cut = s => { const t = s.replace(/\s+/g, " ").trim(); return t.length > 70 ? t.slice(0, 67) + "..." : t; };
  return `${JSON.stringify(cut(m.from))} -> ${JSON.stringify(cut(m.to))}`;
}

/** The reports of presets whose full run scored below the preset's min (none for a sampled or narrowed run: --max,
 *  --lines, --region). → [{preset, score, min}] */
function belowFloor(reports, { max = 0, lines = null, region = null } = {}) {
  if (max || lines || region) return [];
  return reports.filter(r => r.preset && PRESETS[r.preset] && typeof PRESETS[r.preset].min === "number" && r.score < PRESETS[r.preset].min).map(r => ({ preset: r.preset, score: r.score, min: PRESETS[r.preset].min }));
}

module.exports = { belowFloor, tokenize, generate, apply, compiles, parseLines, regionLines, select, rng, show, copiesOf, mutateFile, PRESETS };

if (require.main === module) {
  const argv = process.argv.slice(2); const opt = k => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mutate-"));
  const cleanup = () => { for (const k of running) k(); try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* best effort */ } };
  process.on("exit", cleanup);
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { cleanup(); process.exit(130); });
  (async () => {
    const preset = opt("preset");
    const jobsList = preset === "all" ? Object.keys(PRESETS) : preset ? preset.split(",") : [null];
    const reports = [];
    for (const name of jobsList) {
      const p = name ? PRESETS[name] : { file: opt("file"), test: opt("test") };
      if (!p || !p.file || !p.test) { console.error(name ? `unknown preset ${name} (${Object.keys(PRESETS).join(", ")})` : "need --file and --test, or --preset"); process.exit(2); }
      const opts = { file: p.file, test: p.test, lines: opt("lines") || p.lines || null, region: opt("region") || p.region || null, max: Number(opt("max")) || 0, seed: opt("seed"), timeout: Number(opt("timeout")) || 0, jobs: Number(opt("jobs")) || 1, base, root: opt("root") ? path.resolve(opt("root")) : ROOT };
      if (argv.includes("--list")) {
        const src = fs.readFileSync(path.join(opts.root, p.file), "utf8");
        const ms = select(inRegion(generate(src), src, opts.region), opts);
        for (const m of ms) console.log(`${p.file}:${m.line}:${m.col} #${m.id} [${m.op}] ${show(m)}`);
        console.log(`${ms.length} mutants`); continue;
      }
      const r = await mutateFile(opts); r.preset = name; reports.push(r);
      console.log(`${p.file}: score ${r.score}% (killed ${r.killed}, timed out ${r.timedOut}, survived ${r.survived}; ${r.invalid} did not compile)\n`);
    }
    if (!reports.length) return;
    console.log("module".padEnd(26) + "score  killed  timeout  survived  run");
    for (const r of reports) console.log(`${(r.preset || r.file).padEnd(26)}${String(r.score).padStart(5)}  ${String(r.killed).padStart(6)}  ${String(r.timedOut).padStart(7)}  ${String(r.survived).padStart(8)}  ${String(r.run).padStart(4)}`);
    const json = opt("json");
    if (json) { fs.mkdirSync(path.dirname(path.resolve(json)), { recursive: true }); fs.writeFileSync(json, JSON.stringify({ generated: new Date().toISOString(), reports }, null, 1) + "\n"); console.log(`wrote ${json}`); }
    const min = opt("min-score");
    if (min !== null && reports.some(r => r.score < Number(min))) process.exit(1);
    const low = belowFloor(reports, { max: Number(opt("max")) || 0, lines: opt("lines"), region: opt("region") });
    for (const l of low) console.log(`${l.preset}: score ${l.score}% is below its floor of ${l.min}% (PRESETS min): a test was weakened or code was added without tests`);
    if (low.length) process.exit(1);
  })().catch(e => { console.error(e && e.message ? e.message : e); process.exitCode = 1; });
}
