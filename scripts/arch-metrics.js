#!/usr/bin/env node
/* Architecture metrics for app/js (docs/REFACTOR-PLAN.md, step 0.1). No dependencies.
 *
 * Counts, per file, the patterns the refactor removes. The counts are textual (regular expressions over the source,
 * comments included), so they are a stable ratchet rather than an exact parse:
 *   overrides     sites that replace a global function with a wrapper, in any of the three styles:
 *                 a wrap helper called with a global's name (wrapGlobal("x", …), wrap("x", …)), one per name of a
 *                 ["a", "b"].forEach(n => wrapGlobal(n, …)) list, a bare reassignment (`x = (orig => …)(x)`, marked
 *                 `eslint-disable-line no-global-assign`) and `window.x = …` for a global that is already defined
 *   wrapGlobal    wrapGlobal(…) call sites (definitions excluded)
 *   recordWrites  direct S.tasks|projects|pages[id] = …
 *   collReplace   whole-collection S.tasks|projects|pages|settings = …
 *   typeofGuards  typeof X === "function" / "undefined" (soft load-order dependencies)
 *   windowAssign  window.X = …
 *   patches       other wrappers: an object method, a registry entry or an unmarked global replaced by a function that
 *                 calls the value it replaced (`const o = X.y; X.y = function () { … o.apply(this, arguments) … }`,
 *                 `ACT["x"] = …`, `x = (o => function …)(x)`, one per name of a ["a", "b"].forEach(n => { const f = X[n];
 *                 X[n] = function … }) list), where overrides does not count it. Owner-declared Layers / Hooks / Pipes
 *                 replace them (CONTRACT.md section 5); the ones left are listed by --patches. A method of an object the
 *                 same function just made (an object literal, `new X()`, or what a factory that returns a fresh object
 *                 gave it) is not counted; one fetched from elsewhere (a registry entry, a singleton) is
 *
 * Usage: node scripts/arch-metrics.js [--json] [--by-fn] [--patches] [--write-baseline]
 * app/test/arch.test.js fails when a count rises above app/test/arch-baseline.json (totals of every metric, and per file
 * for overrides and wrapGlobal). When a count falls, lower the baseline with --write-baseline. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "app");
const JS = path.join(APP, "js");
const BASELINE = path.join(APP, "test", "arch-baseline.json");
const METRICS = ["overrides", "wrapGlobal", "recordWrites", "collReplace", "typeofGuards", "windowAssign", "patches"];
const PER_FILE = ["overrides", "wrapGlobal", "patches"]; // ratcheted per file as well as in total

/** Every .js file under app/js (recursively, for the later feature folders), in index.html load order, then the rest. */
function listFiles() {
  const out = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) out.push(path.relative(JS, p).split(path.sep).join("/")); } })(JS);
  let order = [];
  try { order = [...fs.readFileSync(path.join(APP, "index.html"), "utf8").matchAll(/<script\b[^>]*\bsrc="js\/([^"]+)"/g)].map(m => m[1]); } catch (e) { /* no index.html */ }
  const rank = f => { const i = order.indexOf(f); return i < 0 ? order.length : i; };
  return out.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

const ID = "[A-Za-z_$][\\w$]*";
/** Names a file declares at the top level (column 0) or hands to window via Object.assign(window, {…}). */
function topLevelNames(src) {
  const names = new Map(); // name → first position
  const add = (n, i) => { if (!names.has(n)) names.set(n, i); };
  for (const m of src.matchAll(new RegExp(`^(?:async\\s+)?function\\s*\\*?\\s*(${ID})`, "gm"))) add(m[1], m.index);
  for (const m of src.matchAll(new RegExp(`^(?:const|let|var)\\s+(${ID})\\s*=`, "gm"))) add(m[1], m.index);
  for (const m of src.matchAll(/Object\.assign\(\s*window\s*,\s*\{([^}]*)\}/g)) for (const n of m[1].split(",").map(s => s.split(":")[0].trim()).filter(s => /^[A-Za-z_$][\w$]*$/.test(s))) add(n, m.index);
  return names;
}

/** opt.srcs: {file: source} to analyse instead of app/js (app/test/arch.test.js). */
function analyse(opt = {}) {
  const files = opt.srcs ? Object.keys(opt.srcs) : listFiles();
  const srcs = new Map(files.map(f => [f, opt.srcs ? opt.srcs[f] : fs.readFileSync(path.join(JS, f), "utf8")]));
  // every global name any file declares (a wrap helper called with one of these names is an override)
  const globals = new Set();
  for (const s of srcs.values()) for (const n of topLevelNames(s).keys()) globals.add(n);
  for (const s of srcs.values()) for (const m of s.matchAll(new RegExp(`\\bwindow\\.(${ID})\\s*=(?!=)`, "g"))) globals.add(m[1]);
  const defined = new Set(); // names defined by files earlier in load order
  /** Whether a function called `name` (this file first, then any other) builds and returns a fresh object: its body returns an
   *  object literal, or a local it set to one. A lookup (find, get, a singleton getter) does not. */
  const factoryMemo = new Map();
  const freshFactory = (name, file) => {
    const key = file + ":" + name; if (factoryMemo.has(key)) return factoryMemo.get(key);
    const n = name.replace(/\$/g, "\\$"), defRe = new RegExp(`(?:\\bfunction\\s+${n}\\s*\\([^)]*\\)\\s*|(?:^|[\\s,{;])${n}\\s*\\([^)]*\\)\\s*|\\b${n}\\s*=\\s*(?:function\\b[^{]*|(?:\\([^)]*\\)|[\\w$]+)\\s*=>\\s*))(\\(?\\{)`, "gm");
    const bodyAt = (t, k) => { let dep = 0; for (let q = k; q < t.length && q < k + 20000; q++) { const ch = t[q]; if (ch === "{") dep++; else if (ch === "}" && !--dep) return t.slice(k, q + 1); } return ""; };
    let r = false;
    for (const t of [srcs.get(file)].concat([...srcs.entries()].filter(e => e[0] !== file).map(e => e[1]))) {
      for (const m of t.matchAll(defRe)) {
        if (m[1] === "({") { r = true; break; } // an arrow returning an object literal
        const b = bodyAt(t, m.index + m[0].length - 1), loc = /(?:const|let|var)\s+([\w$]+)\s*=\s*\{/.exec(b);
        if (/\breturn\s*\{/.test(b) || (loc && new RegExp(`\\breturn\\s+${loc[1]}\\s*;`).test(b))) { r = true; break; }
      }
      if (r) break;
    }
    factoryMemo.set(key, r); return r;
  };
  // sites: every override site, {file, line, fn (null when the patched name is not a known global), style} (scripts/codemap.js)
  const result = { files: {}, totals: Object.fromEntries(METRICS.map(k => [k, 0])), byFn: {}, sites: [], patchSites: [] };
  let src = "";
  const hit = (fn, file, at, style) => {
    result.sites.push({ file, line: src.slice(0, at).split("\n").length, fn: fn || null, style });
    if (!fn) return; const o = (result.byFn[fn] = result.byFn[fn] || { sites: 0, files: [] }); o.sites++; if (!o.files.includes(file)) o.files.push(file);
  };
  for (const f of files) {
    const s = srcs.get(f); const m = Object.fromEntries(METRICS.map(k => [k, 0])); src = s;
    const own = topLevelNames(s);
    // (b) ["a", "b"].forEach(n => wrapGlobal(n, …)) / forEach(name => { const o = window[name]; … })
    const spans = [];
    for (const x of s.matchAll(new RegExp(`\\[\\s*((?:["']${ID}["']\\s*,\\s*)*["']${ID}["'])\\s*\\]\\.forEach\\(\\s*\\(?\\s*(${ID})\\s*\\)?\\s*=>`, "g"))) {
      const ahead = s.slice(x.index, x.index + x[0].length + 600);
      const v = x[2];
      if (!new RegExp(`[wW]rap${"[\\w$]*"}\\(\\s*${v}\\b|window\\[\\s*${v}\\s*\\]`).test(ahead)) continue;
      const names = [...x[1].matchAll(/["']([\w$]+)["']/g)].map(n => n[1]).filter(n => globals.has(n));
      names.forEach(n => { m.overrides++; hit(n, f, x.index, "list"); });
      spans.push({ a: x.index, b: x.index + ahead.length, v, names });
    }
    // a site inside such a list's callback that the list already counted: wrap(n, …) / a line using the list's variable
    const listed = (i, name, line) => spans.some(sp => i >= sp.a && i < sp.b && (name ? sp.names.includes(name) : new RegExp(`\\b${sp.v}\\b`).test(line)));
    // (a) wrap helpers called with a global's name
    for (const x of s.matchAll(new RegExp(`\\b(${ID})\\s*\\(\\s*["'](${ID})["']`, "g"))) {
      if (!/[wW]rap/.test(x[1]) || !globals.has(x[2]) || listed(x.index, x[2])) continue;
      m.overrides++; hit(x[2], f, x.index, "wrap");
    }
    // (c) bare reassignment of a global (marked for the linter)
    for (const x of s.matchAll(/^.*no-global-assign.*$/gm)) {
      if (listed(x.index, null, x[0])) continue;
      m.overrides++;
      const a = new RegExp(`(?:^|[\\s;{(])(${ID})\\s*=\\s*(?:\\(|function\\b)`).exec(x[0]);
      hit(a && globals.has(a[1]) ? a[1] : null, f, x.index, "reassign");
    }
    // (d) window.x = … for a global already defined (earlier file, a function declared earlier in this file, or an earlier window.x here)
    const seenHere = new Map();
    const ownFns = new Map([...s.matchAll(new RegExp(`^(?:async\\s+)?function\\s*\\*?\\s*(${ID})`, "gm"))].map(x => [x[1], x.index])); // a const X = (() => { window.X = … })() is X's own definition
    for (const x of s.matchAll(new RegExp(`\\bwindow\\.(${ID})\\s*=(?!=)`, "g"))) {
      m.windowAssign++;
      const n = x[1];
      const selfExport = new RegExp(`^\\s*${n.replace(/\$/g, "\\$")}\\s*(?:[;,)]|$)`, "m").test(s.slice(x.index + x[0].length, x.index + x[0].length + n.length + 4));
      if (selfExport) { seenHere.set(n, x.index); continue; } // window.X = X: an export, not an override
      if (defined.has(n) || (ownFns.has(n) && ownFns.get(n) < x.index) || seenHere.has(n)) { m.overrides++; hit(n, f, x.index, "window"); }
      seenHere.set(n, x.index);
    }
    // (e) other wrappers (patches) that (a)–(d) did not count, one per wrapped name
    const counted = new Set(result.sites.filter(x => x.file === f).map(x => x.line)), patched = new Set();
    const patch = (target, at) => { const line = s.slice(0, at).split("\n").length, k = line + ":" + target; if (counted.has(line) || patched.has(k) || ownObject(target, at)) return; patched.add(k); m.patches++; result.patchSites.push({ file: f, line, target }); };
    //   not a patch: a method of an object the same function just made — an object literal, `new X(…)`, or the result of a
    //   call to a factory that builds and returns a fresh object (its definition is looked up by name, this file first)
    const ownObject = (target, at) => {
      const root = target.split(/[.[]/)[0], before = s.slice(Math.max(0, at - 1500), at);
      const d = [...before.matchAll(new RegExp(`(?:const|let|var)\\s+${root.replace(/\$/g, "\\$")}\\s*=\\s*([^;\\n]*)`, "g"))].pop(); if (!d) return false;
      const rhs = d[1].trim();
      if (/^(?:\{|new\s)/.test(rhs)) return true;
      const call = /^(?:await\s+)?(?:[\w$]+(?:\(\))?\.)*([\w$]+)\s*\(/.exec(rhs);
      return !!(call && !/^(?:apply|call|bind|find|findLast|get|at|item|pop|shift|querySelector|getElementById)$/.test(call[1]) && freshFactory(call[1], f));
    };
    const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
    const LHS = `${ID}(?:\\s*(?:\\.${ID}|\\[\\s*["'][^"'\\n]+["']\\s*\\]))*`, FN = `(?:async\\s+)?(?:function\\b|\\(?[\\w$,\\s.={}\\[\\]]*\\)?\\s*=>)`;
    //   const o = X.y; … X.y = function / arrow whose body calls o (X.y: a property, a registry entry or a global)
    for (const x of s.matchAll(new RegExp(`(?:const|let|var)\\s+(${ID})\\s*=\\s*(${LHS})\\s*[;,]`, "g"))) {
      const [, v, target] = x; if (!/[.[]/.test(target) && !globals.has(target)) continue;
      const from = x.index + x[0].length, a = new RegExp(`(?:^|[^\\w$.])${esc(target)}\\s*=(?!=)\\s*${FN}`).exec(s.slice(from, from + 600)); if (!a) continue;
      const at = from + a.index + a[0].length;
      if (new RegExp(`\\b${v.replace(/\$/g, "\\$")}\\s*(?:\\(|\\.apply\\b|\\.call\\b)`).test(s.slice(at, at + 2000))) patch(target.replace(/\s+/g, ""), from + a.index + 1);
    }
    //   x = (o => function …)(x)
    for (const x of s.matchAll(new RegExp(`(${LHS})\\s*=\\s*\\(\\s*\\(?\\s*${ID}\\s*\\)?\\s*=>`, "g"))) {
      if (new RegExp(`\\}\\s*\\)\\s*\\(\\s*${esc(x[1])}\\s*\\)`).test(s.slice(x.index, x.index + 4000))) patch(x[1].replace(/\s+/g, ""), x.index);
    }
    //   ["a", "b"].forEach(n => { const f = X[n]; … X[n] = function … })
    for (const x of s.matchAll(new RegExp(`\\[\\s*((?:["'][\\w$:-]+["']\\s*,\\s*)*["'][\\w$:-]+["'])\\s*\\]\\.forEach\\(\\s*\\(?\\s*(${ID})\\s*\\)?\\s*=>`, "g"))) {
      const n = x[2], g = new RegExp(`(?:const|let|var)\\s+${ID}\\s*=\\s*(${LHS})\\[\\s*${n}\\s*\\][\\s\\S]*?\\1\\[\\s*${n}\\s*\\]\\s*=\\s*${FN}`).exec(s.slice(x.index, x.index + x[0].length + 400));
      if (g) [...x[1].matchAll(/["']([\w$:-]+)["']/g)].forEach(k => patch(g[1] + "." + k[1], x.index));
    }
    for (const x of s.matchAll(/\bwrapGlobal\s*\(/g)) { const before = s.slice(Math.max(0, x.index - 12), x.index); if (!/function\s+$/.test(before)) m.wrapGlobal++; }
    m.recordWrites = (s.match(/\bS\.(?:tasks|projects|pages)\[[^\]\n]+\]\s*=(?!=)/g) || []).length;
    m.collReplace = (s.match(/\bS\.(?:tasks|projects|pages|settings)\s*=(?!=)/g) || []).length;
    m.typeofGuards = (s.match(/typeof\s+[\w$]+(?:\s*\.\s*[\w$]+)*\s*[!=]==?\s*["'](?:function|undefined)["']/g) || []).length;
    own.forEach((i, n) => defined.add(n)); seenHere.forEach((i, n) => defined.add(n));
    result.files[f] = m;
    METRICS.forEach(k => { result.totals[k] += m[k]; });
  }
  return result;
}

/** The part of the analysis the ratchet compares. */
function baselineOf(r) {
  const files = {};
  for (const [f, m] of Object.entries(r.files)) { const o = {}; PER_FILE.forEach(k => { if (m[k]) o[k] = m[k]; }); if (Object.keys(o).length) files[f] = o; }
  return { note: "Ratchet for test/arch.test.js: counts may only fall. Regenerate with `node scripts/arch-metrics.js --write-baseline` after lowering them.", totals: r.totals, files };
}

/** Compare an analysis with a baseline: {rose: [...], fell: [...]} as human-readable lines. */
function compare(r, base) {
  const rose = [], fell = [];
  for (const k of METRICS) { const b = (base.totals || {})[k] || 0, c = r.totals[k]; if (c > b) rose.push(`total ${k}: ${b} -> ${c}`); else if (c < b) fell.push(`total ${k}: ${b} -> ${c}`); }
  const names = new Set([...Object.keys(base.files || {}), ...Object.keys(r.files)]);
  for (const f of [...names].sort()) for (const k of PER_FILE) {
    const b = ((base.files || {})[f] || {})[k] || 0, c = (r.files[f] || {})[k] || 0;
    if (c > b) rose.push(`${f} ${k}: ${b} -> ${c}`); else if (c < b) fell.push(`${f} ${k}: ${b} -> ${c}`);
  }
  return { rose, fell };
}

if (require.main === module) {
  const r = analyse(); const argv = process.argv.slice(2);
  if (argv.includes("--write-baseline")) { fs.writeFileSync(BASELINE, JSON.stringify(baselineOf(r), null, 2) + "\n"); console.log(`wrote ${path.relative(ROOT, BASELINE)}`); }
  if (argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
  else if (!argv.includes("--write-baseline") || argv.includes("--by-fn") || argv.includes("--patches")) {
    const rows = Object.entries(r.files).filter(([, m]) => METRICS.some(k => m[k]));
    const w = Math.max(...rows.map(([f]) => f.length), 5);
    console.log(["file".padEnd(w), ...METRICS.map(k => k.padStart(13))].join(" "));
    rows.forEach(([f, m]) => console.log([f.padEnd(w), ...METRICS.map(k => String(m[k]).padStart(13))].join(" ")));
    console.log(["TOTAL".padEnd(w), ...METRICS.map(k => String(r.totals[k]).padStart(13))].join(" "));
    if (argv.includes("--patches")) { console.log("\nOther wrappers (patches):"); r.patchSites.forEach(x => console.log(`  js/${x.file}:${x.line}  ${x.target}`)); }
    if (argv.includes("--by-fn")) {
      console.log("\nOverridden globals (sites, files):");
      Object.entries(r.byFn).sort((a, b) => b[1].files.length - a[1].files.length || b[1].sites - a[1].sites).forEach(([n, o]) => console.log(`  ${n.padEnd(28)} ${String(o.sites).padStart(3)} ${String(o.files.length).padStart(3)}  ${o.files.join(", ")}`));
    }
  }
}
module.exports = { analyse, baselineOf, compare, METRICS, PER_FILE, BASELINE };
