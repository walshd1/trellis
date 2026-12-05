#!/usr/bin/env node
/* Moves app scripts to new paths and rewrites every reference to them, in one pass (docs/RESTRUCTURE-PLAN.md step 2;
 * step 3 reuses it for files it renames or moves). No dependencies.
 *
 * Moves: by default every scripts/codemap-areas.json `files` entry whose `to` differs from its key (so a second run finds
 * nothing to do), or --map <file.json> with {"js/old.js": "js/area/new.js", …}. Paths are relative to app/.
 *
 * What it rewrites, over the tracked text files (EXCLUDE below lists what it leaves alone), with one regular expression
 * built from the whole map, so names that prefix each other (sync.js / sync-delta.js, p2p.js / p2p-ui.js, …) cannot
 * interfere and nothing is rewritten twice:
 *   - "js/<old>.js" anywhere (tags, lazy loaders, tests, comments, codemap-areas.json keys), on a name boundary;
 *   - the escaped regular-expression form js\/<old>\.js (build-web.js, build-web.test.js);
 *   - path.join(…, "js", "<old>.js") segments, which become "js", "<area>", "<new>.js";
 *   - lzJS("<old>") (ui-base.js prepends js/ and appends .js), which becomes lzJS("<area>/<new>");
 *   - relative require("./x.js") / require("../lib/x.js"): resolved against the requiring file's old folder and
 *     recomputed from its new one, when the requiring file or the required file moves. A require whose target does not
 *     exist in the tree (the ./tw-prio.js fallback for the server's flat vendor/ copy) is left as it is.
 * Then it `git mv`s each file (history follows) and writes the rewritten contents, then regenerates what is derived from
 * paths: node scripts/preload-sync.js, node scripts/i18n-embed.js, (cd server && node scripts/vendor.js ../app),
 * node scripts/arch-metrics.js --write-baseline, node scripts/codemap.js. Finally it lists any old path still named.
 *
 * Usage: node scripts/restructure-move.js [--map moves.json] [--dry-run] [--no-regen]
 *   --dry-run   print the moves and the files that would change, change nothing
 *   --no-regen  skip the regeneration step */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "app");
const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const REGEN = !argv.includes("--no-regen");
const mapArg = argv.indexOf("--map") >= 0 ? argv[argv.indexOf("--map") + 1] : null;

/* Text files the pass reads, and what it leaves alone: generated files (rewritten by the regeneration step), the plan
 * (its tables pair the old path with the new one on purpose), historical docs under docs/ (they cite paths as they were;
 * no check reads them), this script, and lockfiles. */
const TEXT = /\.(js|cjs|mjs|html|json|ts|md|yml|yaml|rs|swift|java|kt|toml|sh|css|txt)$/;
const EXCLUDE = [/^docs\//, /^server\/vendor\//, /^app\/locales\/[^/]+\.js$/, /^app\/test\/arch-baseline\.json$/, /^scripts\/restructure-move\.js$/, /(^|\/)package-lock\.json$/, /(^|\/)node_modules\//];

const posix = p => p.split(path.sep).join("/");
const esc = s => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" });

function loadMoves() {
  let map;
  if (mapArg) map = JSON.parse(fs.readFileSync(path.resolve(mapArg), "utf8"));
  else {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "codemap-areas.json"), "utf8"));
    map = {};
    for (const [k, v] of Object.entries(cfg.files)) if (v.to && v.to !== k && !v.split) map[k] = v.to;
  }
  const bad = [];
  for (const [from, to] of Object.entries(map)) {
    if (!/^js\/[\w./-]+\.js$/.test(from) || !/^js\/[\w./-]+\.js$/.test(to)) bad.push(`${from} -> ${to}: both paths must be js/…/x.js, relative to app/`);
    else if (!fs.existsSync(path.join(APP, from))) bad.push(`${from} does not exist`);
    else if (fs.existsSync(path.join(APP, to))) bad.push(`${to} already exists`);
  }
  const targets = Object.values(map); const dup = targets.filter((t, i) => targets.indexOf(t) !== i);
  if (dup.length) bad.push("two files move to " + [...new Set(dup)].join(", "));
  if (bad.length) { console.error("restructure-move: " + bad.join("\n  ")); process.exit(1); }
  return map;
}

/** The rewrite of one file's text. `file` is its repo-relative path before the move. */
function rewriter(moves) {
  const olds = Object.keys(moves).map(f => f.slice(3, -3)).sort((a, b) => b.length - a.length); // "js/x/y.js" -> "x/y"
  const NAME = olds.map(esc).join("|");
  const NAME_ESC = olds.map(n => esc(n.replace(/\//g, "\\/").replace(/\./g, "\\."))).join("|"); // as written inside a regex literal
  const NAME_SEG = olds.filter(n => !n.includes("/")).map(esc).join("|");
  const PATHS = [
    `(?<![\\w.-])js\\/(${NAME})\\.js(?![\\w-])`, // 1
    `(?<![\\w.-])js\\\\\\/(${NAME_ESC})\\\\\\.js(?![\\w-])`, // 2
    NAME_SEG ? `(["'])js\\3(\\s*,\\s*)(["'])(${NAME_SEG})\\.js\\5` : "(x)?(x)?(x)?(x)?(?!)", // 3 quote, 4 separator, 5 quote, 6 name
    `\\blzJS\\(\\s*(["'\`])(${NAME})\\7\\s*\\)`, // 7 quote, 8 name
  ].join("|");
  const rePath = new RegExp(PATHS, "g");
  // Relative module paths: require("./x.js") anywhere; inside app/js and app/lib also any other quoted "./x.js" / "../lib/x.js"
  // (spaces-e2e.js loads modules through lib("Name", "../lib/x.js"), which calls require). Groups shift by 2.
  const shift = s => s.replace(/\\(\d)/g, (m, d) => "\\" + (Number(d) + 2));
  const reReq = new RegExp(`\\brequire\\(\\s*(["'])(\\.\\.?\\/[^"'\\n]+)\\1\\s*\\)|${shift(PATHS)}`, "g");
  const reAny = new RegExp(`(["'])(\\.\\.?\\/[^"'\\n]+?\\.js)\\1|${shift(PATHS)}`, "g");
  const repoOld = new Map(Object.entries(moves).map(([f, t]) => ["app/" + f, "app/" + t]));
  const newOf = rel => moves["js/" + rel + ".js"].slice(3, -3);
  const pathFn = (all, p1, p2, q3, sep, q5, n6, q7, n8) => {
    if (p1 != null) return "js/" + newOf(p1) + ".js";
    if (p2 != null) { const n = newOf(p2.replace(/\\\//g, "/").replace(/\\\./g, ".")); return "js\\/" + n.replace(/\//g, "\\/").replace(/\./g, "\\.") + "\\.js"; }
    if (n6 != null) return [q3 + "js" + q3].concat(newOf(n6).split("/").map((s, i, a) => q5 + s + (i === a.length - 1 ? ".js" : "") + q5)).join(sep);
    if (n8 != null) return `lzJS(${q7}${newOf(n8)}${q7})`;
    return all;
  };
  return (file, src) => src.replace(/^app\/(js|lib)\//.test(file) && /\.js$/.test(file) ? reAny : reReq, (all, q, rel, ...rest) => {
    if (rel == null) return pathFn(all, ...rest);
    const target = posix(path.normalize(path.join(path.dirname(file), rel)));
    const newTarget = repoOld.get(target) || target;
    const newFile = repoOld.get(file) || file;
    // not a module path this move affects (or one for another layout, such as the ./tw-prio.js fallback for the server's
    // flat vendor/ copy): rewrite only the path forms inside it ("./js/x.js" relative to the page)
    if ((newTarget === target && newFile === file) || (!repoOld.has(target) && !fs.existsSync(path.join(ROOT, target)))) return all.replace(rePath, pathFn);
    let r = posix(path.relative(path.dirname(newFile), newTarget));
    if (!r.startsWith(".")) r = "./" + r;
    return all.replace(q + rel + q, q + r + q);
  });
}

function textFiles() {
  return git("ls-files", "-z").split("\0").filter(f => f && TEXT.test(f) && !EXCLUDE.some(x => x.test(f)) && fs.existsSync(path.join(ROOT, f)));
}

function run(cmd, args, cwd = ROOT) { console.log(`$ ${[cmd, ...args].join(" ")}${cwd !== ROOT ? "   (in " + posix(path.relative(ROOT, cwd)) + ")" : ""}`); execFileSync(cmd, args, { cwd, stdio: "inherit" }); }

function main() {
  const moves = loadMoves();
  const n = Object.keys(moves).length;
  if (!n) { console.log("restructure-move: nothing to move"); return; }
  console.log(`restructure-move: ${n} files`);
  const rw = rewriter(moves);
  const changed = [];
  for (const f of textFiles()) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    const out = rw(f, src);
    if (out !== src) changed.push({ f, out });
  }
  const dest = f => (f.startsWith("app/") && moves[f.slice(4)] ? "app/" + moves[f.slice(4)] : f);
  if (DRY) {
    for (const [a, b] of Object.entries(moves)) console.log(`  mv app/${a} -> app/${b}`);
    for (const c of changed) console.log(`  edit ${c.f}${dest(c.f) !== c.f ? " (-> " + dest(c.f) + ")" : ""}`);
    console.log(`${changed.length} files would change`);
    return;
  }
  for (const [a, b] of Object.entries(moves)) {
    fs.mkdirSync(path.dirname(path.join(APP, b)), { recursive: true });
    git("mv", "app/" + a, "app/" + b);
  }
  for (const c of changed) fs.writeFileSync(path.join(ROOT, dest(c.f)), c.out);
  console.log(`moved ${n} files, rewrote references in ${changed.length} files`);
  if (REGEN) {
    run(process.execPath, ["scripts/preload-sync.js"]);
    run(process.execPath, ["scripts/i18n-embed.js"]);
    run(process.execPath, ["scripts/vendor.js", "../app"], path.join(ROOT, "server"));
    run(process.execPath, ["scripts/arch-metrics.js", "--write-baseline"]);
    run(process.execPath, ["scripts/codemap.js"]);
  }
  // anything that still names an old path (outside EXCLUDE)
  const left = [];
  const olds = Object.keys(moves).map(f => new RegExp(`(?<![\\w.-])${esc(f)}(?![\\w-])`));
  for (const f of textFiles()) { const s = fs.readFileSync(path.join(ROOT, f), "utf8"); for (const r of olds) if (r.test(s)) left.push(`${f}: ${r.source}`); }
  if (left.length) { console.log("still naming an old path (fix by hand):\n  " + left.join("\n  ")); process.exitCode = 1; }
  else console.log("no old path left outside the excluded files");
}

module.exports = { rewriter, loadMoves, EXCLUDE };
if (require.main === module) main();
