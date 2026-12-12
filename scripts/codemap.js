#!/usr/bin/env node
/* Generates docs/CODEMAP.md, the map of every app/js and app/lib script (docs/RESTRUCTURE-PLAN.md step 1). No dependencies.
 *
 * For each file: path, one-line purpose (from its header comment), the globals it defines (top-level function / const /
 * let / var / class, window.X = … and W.X = … where W is window, Object.assign(window, {…}), a UMD module's root.X = …),
 * how it loads (index.html start-up position, or which file loads it lazily, or only the native / PWA builds), its size,
 * the override sites it contains (scripts/arch-metrics.js: which global functions it patches) and the test files that
 * reference it (by path, or by its main global). Files are grouped by the feature area of scripts/codemap-areas.json,
 * which also holds each file's planned path and, for the grab-bag files that step 3 splits, which target file each of
 * their sections goes to. Then a reverse index (global → defining file, patched function → patching files in load order).
 *
 * Usage: node scripts/codemap.js            rewrite docs/CODEMAP.md
 *        node scripts/codemap.js --check    exit 1 when docs/CODEMAP.md is out of date, a file has no area, or a path that
 *                                           index.html, a lazy loader, build-web.js or vendor.js names is missing
 *        node scripts/codemap.js --json     print the analysis as JSON
 *        node scripts/codemap.js --fingerprint                 print, as JSON, the load-order fingerprint (fingerprint())
 *        node scripts/codemap.js --fingerprint-diff a.json b.json   compare two fingerprints; exit 1 on a lost global or
 *                                           a per-category order difference (restructure step 3: a split must show none)
 * app/test/codemap.test.js and CI (app-unit job) run the check. After adding, moving or splitting a script: update
 * scripts/codemap-areas.json, then run this.
 * lib/ files are generated from the ES modules in app/src/lib (scripts/esm-lib.js): their purpose, size and test references
 * come from that source, and their globals from scripts/esm-lib.js LIBS (what the generated file declares). */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const AM = require("./arch-metrics.js");

const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "app");
const OUT = path.join(ROOT, "docs", "CODEMAP.md");
const AREAS = path.join(__dirname, "codemap-areas.json");
/** A script's authored text: app/src/lib/x.js for the generated lib/x.js (scripts/esm-lib.js), else the file itself. */
function readSource(f) {
  const m = /^lib\/([\w-]+\.js)$/.exec(f); const src = m && path.join(APP, "src", "lib", m[1]);
  return fs.readFileSync(src && fs.existsSync(src) ? src : path.join(APP, f), "utf8");
}
/** The globals a generated lib/ file defines (scripts/esm-lib.js LIBS), or null for other files. */
function libGlobals(f) {
  const m = /^lib\/([\w-]+)\.js$/.exec(f); const lib = m && require("./esm-lib.js").LIBS[m[1]];
  if (!lib) return null;
  const how = lib.kind === "prop" || lib.kind === "both" ? "window" : "var";
  return (lib.global ? [{ name: lib.global, line: 1, how }] : []).concat(lib.extra ? [{ name: /^const (\w+)/.exec(lib.extra)[1], line: 1, how: "var" }] : []);
}
const ID = "[A-Za-z_$][\\w$]*";
const REGISTRIES = ["ROUTES", "AFTER", "NAV_EXTRA", "DRAWER_SECTIONS", "ROW_META", "SETTINGS_SECTIONS", "COMPLETE_HOOKS", "SWEEP_HOOKS", "UNDO_WRAP", "BULK_EXTRA", "PAL_EXTRA", "SIDE_AFTER", "ALERT_AFTER", "HELP_SECTIONS", "PALETTE_PROVIDERS", "DRAWER_BEFORE", "DRAWER_AFTER", "BULK_AFTER", "TASK_MENU", "BUCKET_MENU", "TYPING_TARGETS", "MD_LAYERS", "QA_LAYERS", "SEARCH_DIALECTS", "DICTATION_TARGETS", "ATTACHMENT_STORES", "DROP_TARGETS", "NEXT_ACTION_SKIP", "URL_ACTIONS", "MODAL_AFTER", "PLUGIN_BOOT", "SOURCE_LABELS"];
const posix = p => p.split(path.sep).join("/");
const lineAt = (s, i) => s.slice(0, i).split("\n").length;

/** Every .js file under app/js and app/lib (recursively), as paths relative to app/ ("js/core/core.js"). */
function listFiles() {
  const out = [];
  for (const top of ["js", "lib"]) (function walk(d) {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js") && !/\.(test|smoke)\.js$/.test(e.name)) out.push(posix(path.relative(APP, p)));
    }
  })(path.join(APP, top));
  return out;
}

/** The first sentence of the file's header comment. */
function purposeOf(src) {
  const m = /^(?:\s*\/\/[^\n]*\n)*\s*\/\*+([\s\S]*?)\*\//.exec(src);
  if (!m) { const l = /^\s*\/\/\s*(.+)/.exec(src); return l ? l[1].trim() : ""; }
  let t = m[1].split("\n").map(l => l.replace(/^\s*\*\s?/, "").trim()).join(" ").replace(/\s+/g, " ").trim();
  const end = t.search(/(?<!\b(?:e\.g|i\.e|etc|vs|no|cf))[.:;](\s|$)|\s—\s|\s\(prefix\b/);
  if (end > 20) t = t.slice(0, end);
  if (t.length > 170) t = t.slice(0, 170).replace(/\s+\S*$/, "") + " …";
  return t.replace(/\|/g, "\\|");
}

/** The source with the insides of comments, strings, template literals and regular expressions blanked (newlines kept, so
 *  positions and line numbers stay), for finding declarations and names without matching text inside strings. */
function mask(src) {
  const o = src.split(""); const n = src.length;
  const blank = (a, b) => { for (let k = a; k < b && k < n; k++) if (o[k] !== "\n") o[k] = " "; };
  const regexOk = p => p === "" || /^[(,=:[!&|?{};+\-*%<>~^]$/.test(p) || /^(return|typeof|case|in|of|void|delete|throw|new|else|do|yield|await)$/.test(p);
  const modes = [{ m: "code", depth: 0 }]; let i = 0, prev = "";
  while (i < n) {
    const top = modes[modes.length - 1]; const c = src[i];
    if (top.m === "tpl") {
      let j = i;
      while (j < n && src[j] !== "`" && !(src[j] === "$" && src[j + 1] === "{")) j += src[j] === "\\" ? 2 : 1;
      blank(i, j);
      if (j >= n) break;
      if (src[j] === "`") { modes.pop(); i = j + 1; prev = "x"; continue; }
      modes.push({ m: "code", depth: 0, inTpl: true }); i = j + 2; prev = "{"; continue;
    }
    if (c === "/" && src[i + 1] === "/") { const j = src.indexOf("\n", i); const e = j < 0 ? n : j; blank(i, e); i = e; continue; }
    if (c === "/" && src[i + 1] === "*") { const j = src.indexOf("*/", i + 2); const e = j < 0 ? n : j + 2; blank(i, e); i = e; continue; }
    if (c === "'" || c === '"') { let j = i + 1; while (j < n && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1; blank(i + 1, j); i = j + 1; prev = "x"; continue; }
    if (c === "`") { modes.push({ m: "tpl" }); i++; continue; }
    if (c === "/" && regexOk(prev)) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== "\n") { const d = src[j]; if (d === "\\") { j += 2; continue; } if (d === "[") cls = true; else if (d === "]") cls = false; else if (d === "/" && !cls) break; j++; }
      blank(i + 1, j); i = j + 1; while (i < n && /[a-z]/i.test(src[i])) i++; prev = "x"; continue;
    }
    if (c === "{") top.depth++;
    else if (c === "}") { if (top.inTpl && top.depth === 0) { modes.pop(); i++; continue; } top.depth--; }
    if (/[\w$]/.test(c)) { let j = i; while (j < n && /[\w$]/.test(src[j])) j++; prev = src.slice(i, j); i = j; continue; }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return o.join("");
}

/** Globals a file defines, in source order, each {name, line, how}. src is masked text (mask()). With file = {strict}
 *  (a whole file, not a slice), a declaration at the start of a line that sits inside a block (`if (typeof window …) {`
 *  with an unindented body) is left out when the block scopes it: const / let / class always, a function in a strict
 *  file. Other scripts cannot reach those, though they look like globals (js/tasks/time-tracking.js spScheduledOn). */
function globalsOf(src, file = null) {
  const out = new Map();
  let depthAt = null; // the brace depth at each line start (whole files only)
  if (file) { depthAt = new Map(); let d = 0; depthAt.set(0, 0); for (let i = 0; i < src.length; i++) { const c = src[i]; if (c === "{") d++; else if (c === "}") d--; else if (c === "\n") depthAt.set(i + 1, d); } }
  const scoped = (i, how) => !!depthAt && depthAt.get(i) > 0 && (how === "let" || how === "class" || (how === "function" && file.strict));
  const add = (name, i, how, kind = how) => { if (!out.has(name) && !scoped(i, kind)) out.set(name, { name, line: lineAt(src, i), how }); };
  for (const m of src.matchAll(new RegExp(`^(?:async\\s+)?function\\s*\\*?\\s*(${ID})`, "gm"))) add(m[1], m.index, "function");
  const declKind = m => (m[0].startsWith("var") ? "var" : "let");
  for (const m of src.matchAll(new RegExp(`^(?:const|let|var)\\s+(${ID})\\s*[=;,]`, "gm"))) add(m[1], m.index, "var", declKind(m));
  for (const m of src.matchAll(new RegExp(`^(?:const|let|var)\\s+${ID}\\s*=[^;\\n]*?,\\s*(${ID})\\s*=`, "gm"))) add(m[1], m.index, "var", declKind(m)); // let a = 1, b = 2
  for (const m of src.matchAll(new RegExp(`^class\\s+(${ID})`, "gm"))) add(m[1], m.index, "class");
  for (const m of src.matchAll(new RegExp(`^(${ID})\\s*=\\s*\\(\\s*(?:\\(\\s*\\)\\s*=>|function\\s*\\()`, "gm"))) add(m[1], m.index, "assign"); // W13E = (() => …)() for a let declared elsewhere
  for (const m of src.matchAll(new RegExp(`\\b(?:window|globalThis)\\.(${ID})\\s*=(?!=)`, "g"))) add(m[1], m.index, "window");
  if (/\b(?:const|let|var)\s+W\s*=\s*window\s*[;,]/.test(src)) for (const m of src.matchAll(new RegExp(`\\bW\\.(${ID})\\s*=(?!=)`, "g"))) if (/^[A-Z]/.test(m[1])) add(m[1], m.index, "window");
  for (const m of src.matchAll(/Object\.assign\(\s*window\s*,\s*\{([^}]*)\}/g)) for (const n of m[1].split(",").map(s => s.split(":")[0].trim()).filter(s => /^[A-Za-z_$][\w$]*$/.test(s))) add(n, m.index, "window");
  if (/\(\s*root\s*,/.test(src)) for (const m of src.matchAll(new RegExp(`(?:\\(root\\)|\\broot)\\.([A-Z][\\w$]*)\\s*=(?!=)`, "g"))) add(m[1], m.index, "umd"); // UMD: (function (root, factory) { … root.X = api
  return [...out.values()];
}

/** The file's main global: its IIFE namespace (const X = (() => …) / (function …), a window.X = {…} hook object, or a
 *  UMD module's name. Used to find tests that reference the file without naming its path. */
function mainGlobalOf(src, globals) {
  const iife = new RegExp(`^(?:const|var|let)\\s+(${ID})\\s*=\\s*(?:\\(\\s*(?:\\(\\s*\\)|function\\b|${ID}\\s*=>|\\(\\s*${ID}\\s*\\)\\s*=>)|\\(\\(\\)|\\(function)`, "m").exec(src);
  if (iife) return iife[1];
  const assigned = globals.find(g => g.how === "assign"); if (assigned) return assigned.name;
  const umd = globals.find(g => g.how === "umd"); if (umd) return umd.name;
  const hook = new RegExp(`window\\.(${ID})\\s*=\\s*\\{`).exec(src); if (hook) return hook[1];
  return null;
}

/** Section banners: "/* ===…" followed by a title line, "/* ---- title ---- *\/", "/* ===== E2: title *\/". */
function sectionsOf(src) {
  const lines = src.split("\n"); const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let title = null, level = 0;
    if (/^\s*\/\*\s*={6,}\s*$/.test(l) && i + 1 < lines.length) { title = lines[i + 1].replace(/^\s*\*?\s*/, ""); level = 1; }
    else if ((m => m && (title = m[1]))(/^\s*\/\*\s*={6,}\s+(.+?)\s*(?:\*\/)?\s*$/.exec(l))) level = 1;
    else if ((m => m && (title = m[1]))(/^\s*\/\*\s*-{3,}\s*(.+?)\s*-{3,}\s*(?:\*\/)?\s*$/.exec(l))) level = 2;
    else if ((m => m && (title = m[1]))(/^\s*\/\/\s*-{3,}\s*(.+?)\s*-{3,}\s*$/.exec(l))) level = 2;
    if (title == null) continue;
    title = title.replace(/\*\/\s*$/, "").replace(/\s+/g, " ").trim();
    if (!title || /^[=\-*\s]*$/.test(title)) continue;
    out.push({ line: i + 1, level, title: title.length > 110 ? title.slice(0, 110).replace(/\s+\S*$/, "") + " …" : title });
  }
  return out;
}

/** Layers a span of source uses (CONTRACT.md section 5), each {name, at, point}: added ones (`Layers.add("x", …)`, and
 *  `["a", "b"].forEach(n => … Layers.add("act:" + n, …))` as one per listed name) and the points an owner declares
 *  (`actLayers("a", …)` → "act:a", `bodyLayers("a")` → "body:a", `entryLayers(obj, "p:")("a")` → "p:a", `Layers.run("x", …)`,
 *  `viaLayers("x", f)`). */
function layersOf(text) {
  const out = [], q = "[\"'`]([^\"'`]+)[\"'`]";
  for (const m of text.matchAll(new RegExp(`\\bLayers\\.add\\(\\s*${q}(\\s*\\+\\s*[\\w$]+(?:\\s*\\+\\s*${q})?)?`, "g"))) {
    if (!m[2]) { out.push({ name: m[1], at: m.index, point: false }); continue; }
    const suf = m[3] || ""; // "act:" + n, or "afdb:" + k + ".avail"
    const list = [...text.slice(Math.max(0, m.index - 300), m.index).matchAll(/\[\s*((?:["'][^"'\n]+["']\s*,\s*)*["'][^"'\n]+["'])\s*\]\.forEach\(/g)].pop();
    if (list) for (const k of list[1].matchAll(/["']([^"']+)["']/g)) out.push({ name: m[1] + k[1] + suf, at: m.index, point: false });
  }
  for (const m of text.matchAll(/\b(act|body)Layers\(([^)]*)\)/g)) for (const k of m[2].matchAll(/["']([^"']+)["']/g)) out.push({ name: m[1] + ":" + k[1], at: m.index, point: true });
  for (const m of text.matchAll(/\bentryLayers\([^,()]+(?:\([^()]*\))?[^,()]*,\s*["']([^"']+)["']\)\(([^)]*)\)/g)) for (const k of m[2].matchAll(/["']([^"']+)["']/g)) out.push({ name: m[1] + k[1], at: m.index, point: true });
  for (const m of text.matchAll(new RegExp(`\\b(?:Layers\\.run|L\\.run|viaLayers)\\(\\s*${q}`, "g"))) out.push({ name: m[1], at: m.index, point: true });
  return out.sort((a, b) => a.at - b.at);
}

/** What a span of source defines: ACT handlers, registry entries, Store hooks, IIFE-level names. */
function contentsOf(text) {
  const acts = new Set();
  for (const m of text.matchAll(/\bACT\[\s*["'`]([^"'`]+)["'`]\s*\]\s*=(?!=)/g)) acts.add(m[1]);
  for (const m of text.matchAll(new RegExp(`\\bACT\\.(${ID})\\s*=(?!=)`, "g"))) acts.add(m[1]);
  const regs = {};
  for (const r of REGISTRIES) { const n = (text.match(new RegExp(`\\b${r}\\.(?:push|unshift)\\(`, "g")) || []).length; if (n) regs[r] = n; }
  const body = (text.match(/\bBODY\[[^\]]+\]\s*=(?!=)/g) || []).length; if (body) regs.BODY = body;
  const store = (text.match(/\bStore\.(?:on|intercept|snapshotHook|addViewFilter)\(/g) || []).length; if (store) regs.Store = store;
  for (const m of text.matchAll(/\b(Hooks\.on|Pipes\.add)\(\s*["'`]([^"'`]+)["'`]/g)) { const k = m[1].split(".")[0] + " " + m[2]; regs[k] = (regs[k] || 0) + 1; }
  for (const l of layersOf(text)) { const k = (l.point ? "Layer point " : "Layers ") + l.name; regs[k] = (regs[k] || 0) + 1; }
  return { acts: [...acts], regs };
}

function scriptOrder(html) {
  return [...html.replace(/<!-- w12c:preload:begin[\s\S]*?w12c:preload:end -->/, "").matchAll(/<script\b[^>]*\bsrc="((?:js|lib)\/[^"]+)"/g)].map(m => m[1]);
}

/** The Lazy.group("id", {files: […]}) registrations in one source, in order: [{id, files}] (files as listed, js/ and lib/
 *  paths only). Shared with scripts/bundle.js, which bundles each group's files. */
function lazyGroups(s) {
  return [...String(s).matchAll(/\bLazy\.group\(\s*["'`]([\w-]+)["'`]\s*,\s*\{[^}]*?\bfiles:\s*\[([^\]]*)\]/g)].map(g => ({ id: g[1], files: [...g[2].matchAll(/["'`]((?:js|lib)\/[\w./-]+\.js)["'`]/g)].map(m => m[1]) }));
}
/** Lazy loaders: Lazy.group("id", {files: […]}) registrations (shown as `file` Lazy.group("id")), "js/x.js" / "lib/x.js"
 *  string literals and lzJS("x") calls → {file: [loader, …]}. */
function lazyLoads(srcs, html) {
  const out = {};
  const add = (f, by) => { (out[f] = out[f] || []).includes(by) || out[f].push(by); };
  const scan = (s, by) => {
    const inGroup = new Set();
    for (const g of lazyGroups(s)) for (const f of g.files) { add(f, `${by} Lazy.group("${g.id}")`); inGroup.add(f); }
    for (const m of s.matchAll(/["'`]((?:js|lib)\/[\w./-]+\.js)["'`]/g)) if (!inGroup.has(m[1])) add(m[1], by);
    for (const m of s.matchAll(/\blzJS\(\s*["'`]([\w./-]+)["'`]/g)) add("js/" + m[1] + ".js", by);
  };
  for (const [f, s] of srcs) scan(s, f);
  scan(html.replace(/<!-- w12c:preload:begin[\s\S]*?w12c:preload:end -->/, "").replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/g, ""), "index.html (inline)");
  return out;
}

/** Every app path that something loads or copies by name, each {path (relative to app/), by}: index.html's script tags,
 *  preload links and inline loaders, the lazy loaders in app/js and app/lib ("js/x.js" strings, lzJS("x")), the files
 *  scripts/build-web.js names (APP_FILES, VERSION_FILE, the service worker's importScripts, injected script tags),
 *  server/scripts/vendor.js's sources and app/tsconfig.check.json's files. Several of these fail silently at run time (a
 *  try-wrapped importScripts, a lazy loader's catch), so --check and app/test/codemap.test.js require each to exist. */
function namedPaths() {
  const out = [];
  const add = (p, by) => out.push({ path: posix(p).replace(/^\.\//, ""), by });
  const html = fs.readFileSync(path.join(APP, "index.html"), "utf8");
  for (const m of html.matchAll(/<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)="((?:js|lib)\/[^"#?]+)"/g)) add(m[1], "app/index.html");
  const srcs = new Map(listFiles().map(f => [f, readSource(f)]));
  for (const [f, by] of Object.entries(lazyLoads(srcs, html))) for (const b of by) add(f, b === "index.html (inline)" ? "app/index.html (inline)" : "app/" + b);
  const BW = require("./build-web.js");
  const bwSrc = fs.readFileSync(path.join(__dirname, "build-web.js"), "utf8");
  for (const f of Object.values(BW.APP_FILES)) add(f, "scripts/build-web.js APP_FILES");
  for (const f of BW.SW_IMPORTS) add(f, "scripts/build-web.js SW_IMPORTS (service worker importScripts)");
  add(path.relative(APP, BW.VERSION_FILE), "scripts/build-web.js VERSION_FILE");
  for (const m of bwSrc.matchAll(/src="((?:js|lib)\/[\w./-]+\.js)"/g)) add(m[1], "scripts/build-web.js");
  const V = require("../server/scripts/vendor.js");
  for (const e of V.FILES.concat(V.OPTIONAL)) add(e.from, "server/scripts/vendor.js");
  const ts = JSON.parse(fs.readFileSync(path.join(APP, "tsconfig.check.json"), "utf8"));
  for (const f of ts.files || []) add(f, "app/tsconfig.check.json");
  return out;
}
/** namedPaths() entries whose file does not exist. */
function missingPaths() { return namedPaths().filter(x => !fs.existsSync(path.join(APP, ...x.path.split("/")))); }

function analyse() {
  const areasCfg = JSON.parse(fs.readFileSync(AREAS, "utf8"));
  const html = fs.readFileSync(path.join(APP, "index.html"), "utf8");
  const order = scriptOrder(html);
  const files = listFiles();
  const srcs = new Map(files.map(f => [f, readSource(f)]));
  const masked = new Map([...srcs].map(([f, s]) => [f, mask(s)]));
  const lazy = lazyLoads(srcs, html);
  let buildWeb = ""; try { buildWeb = fs.readFileSync(path.join(__dirname, "build-web.js"), "utf8"); } catch (e) { /* none */ }
  const built = new Set([...buildWeb.matchAll(/src="((?:js|lib)\/[\w./-]+\.js)"/g)].map(m => m[1]));
  // tests
  const testDir = path.join(APP, "test");
  const tests = fs.readdirSync(testDir).filter(f => /\.(test|smoke)\.js$|^perf-.*\.js$/.test(f)).sort().map(f => [f, fs.readFileSync(path.join(testDir, f), "utf8")]);
  // overrides (scripts/arch-metrics.js covers app/js; its paths are relative to app/js)
  const am = AM.analyse();
  const sites = am.sites.map(x => {
    const file = "js/" + x.file; let fn = x.fn;
    if (!fn) { // a marked reassignment arch-metrics could not name: take the assigned name from the line (or the next one)
      const ls = srcs.get(file).split("\n"); const l = ls[x.line - 1] || ""; const t = /next-line/.test(l) ? ls[x.line] || "" : l;
      const a = [...t.matchAll(new RegExp(`(?:^|[\\s;{(])(${ID})\\s*=(?!=|>)`, "g"))].map(m => m[1]).filter(n => !/^(const|let|var|o|f|W|e)$/.test(n));
      fn = a.length ? a[a.length - 1] + "*" : "?";
    }
    return { file, line: x.line, fn, style: x.style, kind: /\*$|^\?$/.test(fn) ? "other" : wrapKind(masked.get(file), x.line) };
  });
  const rank = f => { const i = order.indexOf(f); return i < 0 ? order.length + files.indexOf(f) : i; };
  const info = {};
  for (const f of files) {
    const s = srcs.get(f);
    const own = sites.filter(x => x.file === f);
    const globals = libGlobals(f) || globalsOf(masked.get(f), { strict: /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*["']use strict["']/.test(s) }).filter(g => !own.some(x => x.fn === g.name && x.line === g.line)); // window.x = … over an existing global is a patch
    for (const m of s.matchAll(new RegExp(`^Object\\.defineProperty\\(\\s*(?:window|globalThis)\\s*,\\s*["'](${ID})["']`, "gm"))) if (!globals.some(g => g.name === m[1])) globals.push({ name: m[1], line: lineAt(s, m.index), how: "window" }); // a top-level accessor global (PAL_EXTRA)
    const main = mainGlobalOf(s, globals);
    const base = path.basename(f, ".js");
    const startup = order.indexOf(f);
    let load;
    if (startup >= 0) load = { kind: "startup", pos: startup + 1 };
    else if (lazy[f]) load = { kind: "lazy", by: lazy[f].filter(b => b !== f) };
    else if (built.has(f)) load = { kind: "build", by: ["scripts/build-web.js"] };
    else load = { kind: "node" };
    const esc = s => s.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
    // "js/core/core.js" / "../js/core/core.js" / require paths, or path.join(…, "js", "core", "core.js") segment by segment
    const pathRe = new RegExp(`(?:^|[^\\w-])${f.split("/").map(esc).join("[\\\\/]")}\\b|${f.split("/").map(p => `["']${esc(p)}["']`).join("\\s*,\\s*")}`);
    const mainRe = main && main.length >= 3 ? new RegExp(`\\b${main.replace(/\$/g, "\\$")}\\b`) : null;
    const testRefs = [];
    for (const [t, ts] of tests) { const byPath = pathRe.test(ts); const byGlobal = !byPath && mainRe && mainRe.test(ts); if (byPath || byGlobal) testRefs.push(byPath ? t : t + "*"); }
    const cfg = areasCfg.files[f] || null;
    info[f] = {
      file: f, lines: s.split("\n").length - (s.endsWith("\n") ? 1 : 0), bytes: Buffer.byteLength(s), purpose: purposeOf(s), globals, main, load,
      sites: sites.filter(x => x.file === f), tests: testRefs, area: cfg ? cfg.area : null, to: cfg ? cfg.to || null : null, split: !!(cfg && cfg.split), note: cfg && cfg.note || "",
    };
  }
  // grab-bag sections and their targets
  const splits = {};
  for (const [f, sc] of Object.entries(areasCfg.split || {})) {
    if (!srcs.has(f)) continue;
    const s = srcs.get(f); const ls = s.split("\n"); const ms = masked.get(f).split("\n");
    const secs = sectionsOf(s).filter(x => !sc.level || x.level <= sc.level);
    const starts = [{ line: 1, title: "(file header and shared helpers before the first section)", level: 0 }].concat(secs.filter(x => x.line > 1));
    const blocks = starts.map((b, i) => {
      const end = i + 1 < starts.length ? starts[i + 1].line - 1 : ls.length;
      const text = ls.slice(b.line - 1, end).join("\n");
      const rule = (sc.blocks || []).find(r => new RegExp(r.match, "i").test(b.title));
      const c = contentsOf(text);
      const mtext = ms.slice(b.line - 1, end).join("\n");
      const g = globalsOf(mtext).map(x => x.name);
      const blk = { from: b.line, to: end, level: b.level, title: b.title, acts: c.acts, regs: c.regs, globals: g, sites: info[f].sites.filter(x => x.line >= b.line && x.line <= end), target: rule ? rule.to : b.level === 0 ? sc.prelude || sc.default || null : sc.default || null, why: rule && rule.note || "", order: null, checked: (rule && rule.checked) || [] };
      Object.defineProperty(blk, "ids", { value: tokens(mtext) });
      return blk;
    });
    splits[f] = { blocks, note: sc.note || "" };
  }
  loadOrder(splits, info, order, masked);
  const sw = require("./startup-metrics.js").weight(html); // token bytes: no white space or comments, lib/ included
  return { areasCfg, order, files, info, sites: sites.sort((a, b) => rank(a.file) - rank(b.file) || a.line - b.line), splits, rank, patches: am.totals.patches, startupWeight: sw.code, startupRaw: sw.raw };
}

/** What an override site does, guessed from the next lines of masked source (a heuristic for the step 5 inventory):
 *  "after" (calls the original first, then adds DOM or side effects), "pass" (returns the original's result, with work
 *  before it), "before" (does something, then calls the original), "around" (calls it inside try / finally: context,
 *  counters, timing), "guard" (may return early without calling it), "replace" (never calls it), "other". */
function wrapKind(msrc, line) {
  const win = msrc.split("\n").slice(line - 1, line + 14).join("\n");
  const arrow = /(?:wrap\w*\s*\(\s*[\w$"' ]*,\s*|\(\s*)\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>\s*(?:function\b|\(|\{)/.exec(win.split("\n")[0]); // the wrapper's head is on the site line
  const app = /\b([A-Za-z_$][\w$]*)\s*\.\s*(?:apply|call)\s*\(\s*this\b/.exec(win);
  const orig = arrow ? arrow[1] : app ? app[1] : null;
  const fnAt = win.search(/function\s*\([^)]*\)\s*\{|=>\s*\{/);
  if (!orig || fnAt < 0) return "other";
  const body = win.slice(win.indexOf("{", fnAt) + 1);
  const call = new RegExp(`\\b${orig.replace(/\$/g, "\\$")}\\s*(?:\\.\\s*(?:apply|call)\\s*)?\\(`).exec(body);
  if (!call) return "replace";
  const pre = body.slice(0, call.index);
  if (/\btry\s*\{\s*(?:return\s+|(?:const|let)\s+[\w$]+\s*=\s*)?$/.test(pre) || (/\+\+|--/.test(pre) && /finally/.test(body))) return "around";
  if (/^\s*(?:(?:const|let|var)\s+[\w$]+\s*=\s*)?$/.test(pre)) return "after";
  if (/\breturn\s+$/.test(pre)) return /\breturn\b/.test(pre.replace(/\breturn\s+$/, "")) ? "guard" : "pass";
  if (/\breturn\b/.test(pre)) return "guard";
  return "before";
}

function tokens(maskedText) { return new Set(maskedText.match(/[A-Za-z_$][\w$]*/g) || []); }

/** Where each split target loads, and what a section's move changes. A target that is the planned path of an existing file
 *  loads where that file loads (the section is appended to it). A new target takes the start-up slot, among its source
 *  sections' slots, that leaves the fewest names to check (ties: the earliest); lazy sources stay lazy. A section whose
 *  source loads at another slot moves earlier or later, and block.order = {from, to, check: [names]} lists, for the files
 *  it moves past: moving earlier, the globals it names that those files define (a load-time use would break); moving
 *  later, its own globals that those files name; either way, functions both patch ("patch order": the wrapper order
 *  changes), registries both add to ("R order": entries such as drawer or Settings sections change place) and ACT
 *  handlers both assign ("ACT x": the later assignment wins). An empty list means no name-level dependency was found. */
function loadOrder(splits, info, order, srcs) {
  const slot = f => { const i = order.indexOf(f); return i < 0 ? null : i + 1; };
  const planned = new Map(Object.values(info).filter(i => i.to && !i.split).map(i => [i.to, i.file]));
  const targets = new Map();
  for (const [f, sp] of Object.entries(splits)) for (const b of sp.blocks) if (b.target) { if (!targets.has(b.target)) targets.set(b.target, []); targets.get(b.target).push({ f, b }); }
  const memo = new Map();
  const facts = f => {
    if (memo.has(f)) return memo.get(f);
    const raw = fs.readFileSync(path.join(APP, f), "utf8"); const c = contentsOf(raw);
    const v = { ids: tokens(srcs.get(f)), patched: new Set(info[f].sites.map(x => x.fn)), regs: new Set(Object.keys(c.regs)), acts: new Set(c.acts) };
    memo.set(f, v); return v;
  };
  const checksFor = (f, b, s, at, host) => {
    const lo = Math.min(s, at), hi = Math.max(s, at);
    const between = order.slice(lo, hi - 1).filter(x => x !== f && x !== host && info[x]);
    const check = new Set();
    const mine = new Set(b.sites.map(x => x.fn));
    for (const x of between) {
      const fx = facts(x);
      if (s > at) { for (const g of info[x].globals) if (b.ids.has(g.name) && !b.globals.includes(g.name)) check.add(g.name); }
      else for (const g of b.globals) if (fx.ids.has(g)) check.add(g);
      for (const fn of fx.patched) if (mine.has(fn)) check.add(fn + " (patch order)");
      for (const r of Object.keys(b.regs)) if (fx.regs.has(r)) check.add(r + " order");
      for (const k of b.acts) if (fx.acts.has(k)) check.add("ACT " + k);
    }
    return [...check].sort();
  };
  for (const [t, list] of targets) {
    let at; const host = planned.get(t);
    if (host) at = slot(host);
    else {
      const cands = [...new Set(list.map(x => slot(x.f)).filter(x => x != null))].sort((p, q) => p - q);
      const cost = c => list.reduce((n, { f, b }) => { const s = slot(f); return n + (s == null || s === c ? 0 : checksFor(f, b, s, c, null).length + 0.01); }, 0);
      at = cands.length ? cands.reduce((best, c) => (cost(c) < cost(best) ? c : best), cands[0]) : null;
    }
    for (const { f, b } of list) {
      const s = slot(f);
      if (s == null || at == null || s === at) { b.order = s == null && at != null ? { from: null, to: at, check: ["lazy section into a start-up file"] } : s != null && at == null ? { from: s, to: null, check: ["start-up section into a lazy file"] } : null; continue; }
      const all = checksFor(f, b, s, at, host); b.order = { from: s, to: at, check: all.filter(x => !b.checked.includes(x)), checked: all.length - all.filter(x => !b.checked.includes(x)).length };
    }
  }
}

const code = s => "`" + s + "`";
function orderText(o) {
  if (!o) return "same slot";
  if (o.from == null || o.to == null) return o.check.join("; ");
  return `${o.to < o.from ? "earlier" : "later"} #${o.from}→#${o.to}${o.check.length ? "; check " + (o.check.length > 8 ? o.check.slice(0, 8).map(code).join(", ") + ` +${o.check.length - 8}` : o.check.map(code).join(", ")) : ""}${o.checked ? "; " + o.checked + " checked" : ""}`;
}
function loadText(l) {
  if (l.kind === "startup") return "start-up #" + l.pos;
  if (l.kind === "lazy") return "lazy, loaded by " + (l.by.length ? l.by.map(code).join(", ") : "itself");
  if (l.kind === "build") return "native / PWA builds only (injected by `scripts/build-web.js`)";
  return "not loaded by the page (Node / tests only)";
}
const regText = r => Object.entries(r).map(([k, n]) => k + (n > 1 ? "×" + n : "")).join(", ");

function render(r) {
  const { areasCfg, info } = r;
  const o = [];
  const all = Object.values(info);
  const nStart = all.filter(i => i.load.kind === "startup").length, nLazy = all.filter(i => i.load.kind === "lazy").length;
  o.push("# Trellis code map", "");
  o.push("<!-- Generated by scripts/codemap.js from the sources and scripts/codemap-areas.json. Do not edit by hand: run `node scripts/codemap.js`. CI runs `node scripts/codemap.js --check`. -->", "");
  o.push(`Every script under \`app/js\` and \`app/lib\`: ${all.length} files (${all.filter(i => i.file.startsWith("js/")).length} in js/, ${all.filter(i => i.file.startsWith("lib/")).length} in lib/), ${all.reduce((a, i) => a + i.lines, 0).toLocaleString("en-US")} lines; ${nStart} load at start-up (in \`app/index.html\` order), ${nLazy} lazily, the rest only in the native / PWA builds or in Node. Start-up weight (\`app/test/perf-app.js\` startupWeight(), ratcheted by \`app/test/startup.test.js\`: index.html + the token bytes of its start-up js/ and lib/ scripts, no white space or comments): ${r.startupWeight.toLocaleString("en-US")} bytes of code (${r.startupRaw.toLocaleString("en-US")} with comments). Override sites (\`scripts/arch-metrics.js\`): ${r.sites.length}; other wrappers (\`patches\`, \`--patches\` lists them): ${r.patches}.`, "");
  o.push("The layout plan these areas come from: [RESTRUCTURE-PLAN.md](RESTRUCTURE-PLAN.md). \"Planned\" is the file's path after step 2 (or \"split\": a grab-bag file that step 3 splits; its sections are listed under [Grab-bag split map](#grab-bag-split-map)). In \"Tests\", a `*` means the test names the file's main global, not its path. In \"Patches\", a `*` marks a marked reassignment that is not a function override (for example a cache reset).", "");
  o.push("## Areas", "", "| Area | Folder | Files | Lines | Start-up | Lazy | What lives here |", "|---|---|---:|---:|---:|---:|---|");
  for (const a of areasCfg.areas) {
    const fs_ = all.filter(i => i.area === a.id);
    o.push(`| [${a.id}](#area-${a.id}) | \`${a.folder}\` | ${fs_.length} | ${fs_.reduce((x, i) => x + i.lines, 0).toLocaleString("en-US")} | ${fs_.filter(i => i.load.kind === "startup").length} | ${fs_.filter(i => i.load.kind === "lazy").length} | ${a.title} |`);
  }
  const un = all.filter(i => !i.area);
  if (un.length) o.push(`| unassigned | | ${un.length} | | | | add these to scripts/codemap-areas.json |`);
  o.push("");
  for (const a of areasCfg.areas.concat(un.length ? [{ id: "unassigned", folder: "", title: "Not yet in scripts/codemap-areas.json" }] : [])) {
    const fs_ = all.filter(i => (i.area || "unassigned") === a.id).sort((x, y) => r.rank(x.file) - r.rank(y.file));
    o.push(`<a id="area-${a.id}"></a>`, `## ${a.id}: ${a.title}`, "");
    if (a.folder) o.push(`Folder: \`app/${a.folder}\`. Contract: [CONTRACT.md, ${a.id}](../app/CONTRACT.md#feature-${a.id}).`, "");
    o.push("| File | Lines | Loads | Planned | Purpose |", "|---|---:|---|---|---|");
    for (const i of fs_) o.push(`| [\`${i.file}\`](#${anchor(i.file)}) | ${i.lines} | ${loadText(i.load)} | ${i.split ? "split (step 3)" : i.to && i.to !== i.file ? code(i.to) : "stays"} | ${i.purpose} |`);
    o.push("");
    for (const i of fs_) {
      o.push(`<a id="${anchor(i.file)}"></a>`, `### ${i.file}`, "");
      o.push(`${i.purpose || "(no header comment)"}`, "");
      o.push(`- ${i.lines} lines, ${loadText(i.load)}${i.split ? "; grab-bag, split in step 3" : i.to && i.to !== i.file ? "; planned: " + code(i.to) : ""}${i.note ? "; " + i.note : ""}`);
      if (i.globals.length) o.push(`- Defines${i.main ? " (main: " + code(i.main) + ")" : ""}: ${i.globals.map(g => code(g.name)).join(", ")}`);
      if (i.sites.length) o.push(`- Patches: ${i.sites.map(s => code(s.fn) + " L" + s.line + " (" + s.kind + ")").join(", ")}`);
      o.push(`- Tests: ${i.tests.length ? i.tests.join(", ") : "none found"}`, "");
    }
  }
  // grab-bag split map
  const moved = Object.values(r.splits).flatMap(sp => sp.blocks).filter(b => b.order);
  const targets = new Set(Object.values(r.splits).flatMap(sp => sp.blocks.map(b => b.target)).filter(Boolean));
  o.push("## Grab-bag split map", "", `Sections of each file step 3 splits, as found in the source (banner comments), with what each defines and its target file from scripts/codemap-areas.json: ${Object.keys(r.splits).length} files, ${Object.values(r.splits).reduce((a, sp) => a + sp.blocks.length, 0)} sections, ${targets.size} target files (${[...targets].filter(t => !Object.values(info).some(i => i.to === t)).length} new). A section's own globals are the names it declares at column 0; most grab-bags are one IIFE, so their sections share the IIFE's locals (RESTRUCTURE-PLAN.md, step 3).`, "",
    `"Load order": a target that is the planned path of an existing file loads where that file loads; a new target takes the start-up slot, among its sources' slots, that leaves the fewest names to check. ${moved.length} sections move to another slot, ${moved.filter(b => b.order.check.length).length} with names to check: moving earlier, the globals the section names that the files it moves past define (a use at load time would break); moving later, its own globals those files name; either way, functions both patch ("patch order"), registries both add to ("R order": drawer, Settings, sidebar or row entries change place) and ACT handlers both assign. Each name is checked by hand before the section moves, then listed in the rule's "checked" array in scripts/codemap-areas.json; RESTRUCTURE-PLAN.md step 3 says what to do when a check fails.`, "");
  for (const [f, sp] of Object.entries(r.splits).sort((a, b) => r.rank(a[0]) - r.rank(b[0]))) {
    o.push(`<a id="split-${anchor(f)}"></a>`, `### ${f} (${info[f].lines} lines, ${loadText(info[f].load)})`, "");
    if (sp.note) o.push(sp.note, "");
    o.push("| Lines | Section | ACT handlers | Registries | Patches | Target | Load order |", "|---|---|---|---|---|---|---|");
    for (const b of sp.blocks) {
      const acts = b.acts.length > 6 ? b.acts.slice(0, 6).map(code).join(", ") + ` +${b.acts.length - 6}` : b.acts.map(code).join(", ");
      o.push(`| ${b.from}–${b.to} | ${b.level === 2 ? "· " : ""}${b.title.replace(/\|/g, "\\|")}${b.globals.length ? " (defines " + b.globals.slice(0, 4).map(code).join(", ") + (b.globals.length > 4 ? " …" : "") + ")" : ""} | ${acts} | ${regText(b.regs)} | ${b.sites.map(s => code(s.fn)).join(", ")} | ${b.target ? code(b.target) : "**unassigned**"}${b.why ? " (" + b.why + ")" : ""} | ${orderText(b.order)} |`);
    }
    o.push("");
  }
  // lazy loaders
  o.push("## Lazy loaders", "", "| File | Loaded by |", "|---|---|");
  for (const i of all.filter(i => i.load.kind === "lazy")) o.push(`| \`${i.file}\` | ${i.load.by.map(code).join(", ")} |`);
  o.push("");
  // patched functions
  o.push("## Patched functions", "", "Each global a script patches, with the patching sites in load order (start-up order, then lazily loaded files). The outermost wrapper is the last one listed. After each site, what it does (a heuristic from the source: after = calls the original then adds DOM or side effects; pass = work first, then returns the original's result; before = work, then calls the original; around = try / finally context or counters; guard = may return without calling the original; replace = never calls it; other = not a function wrapper).", "", "| Function | Sites | Patched in (load order) |", "|---|---:|---|");
  const byFn = new Map();
  for (const s of r.sites) { if (!byFn.has(s.fn)) byFn.set(s.fn, []); byFn.get(s.fn).push(s); }
  for (const [fn, ss] of [...byFn].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))) o.push(`| \`${fn}\` | ${ss.length} | ${ss.map(s => `\`${s.file}\` L${s.line} ${s.kind}`).join(", ")} |`);
  o.push("");
  // reverse index
  o.push("## Global index", "", "Every global name, with the file that defines it (several when more than one file defines or re-exports it).", "", "| Global | Defined in |", "|---|---|");
  const idx = new Map();
  for (const i of all) for (const g of i.globals) { if (!idx.has(g.name)) idx.set(g.name, []); idx.get(g.name).push(`\`${i.file}\` L${g.line}`); }
  for (const [n, fl] of [...idx].sort((a, b) => a[0].localeCompare(b[0], "en", { sensitivity: "base" }) || a[0].localeCompare(b[0]))) o.push(`| \`${n}\` | ${fl.join(", ")} |`);
  o.push("");
  return o.join("\n");
}
function anchor(f) { return "f-" + f.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase(); }

/** Load-order fingerprint for checking a no-behaviour-change split (restructure step 3). In start-up load order, every
 *  override site, registry push (REGISTRIES, R.hooks.*), BODY[…] / ACT[…] assignment, Store.on / intercept / … call, and
 *  every statement at the top level of a file or of its IIFE (indent ≤ 2) that pushes, registers, adds a listener,
 *  creates an observer or assigns a prototype member. Plus each global's defining files and kinds. Lazy files' events
 *  are compared as a sorted multiset. */
function fingerprint(r) {
  const startup = r.order.filter(f => r.info[f]);
  const lazy = r.files.filter(f => !startup.includes(f)).sort();
  const out = { startupWeight: r.startupWeight, globals: {}, where: {}, seq: [], lazySeq: [] };
  for (const f of r.files) for (const g of r.info[f].globals) {
    (out.globals[g.name] = out.globals[g.name] || []).push(r.info[f].load.kind === "startup" ? "S" : "L");
    (out.where[g.name] = out.where[g.name] || []).push(f);
  }
  const REG = REGISTRIES.join("|");
  const re = new RegExp(`\\b(${REG}|R\\.hooks\\.${ID})\\.(push|unshift)\\(([^\\n]{0,50})|\\bBODY\\[([^\\]]+)\\]\\s*=(?!=)|\\bStore\\.(on|intercept|snapshotHook|addViewFilter|${ID}Hook)\\(([^\\n]{0,30})|\\bACT\\[\\s*["'\`]([^"'\`]+)["'\`]\\s*\\]\\s*=(?!=)|\\bACT\\.(${ID})\\s*=(?!=)`, "g");
  const regOnly = new RegExp(`^(${REG}|R\\.hooks\\.${ID})$`);
  const top = new RegExp(`\\b(${ID}(?:\\.${ID})*)\\.(push|unshift)\\(|\\b((?:${ID}\\.)*register\\w*)\\(|\\b((?:document|window|W|self|${ID})\\.addEventListener)\\(\\s*["'\`]([\\w:-]+)["'\`]([^\\n]*?\\btrue\\b|[^\\n]*capture)?|\\bnew (MutationObserver|ResizeObserver|IntersectionObserver)\\b|\\b(${ID}\\.prototype\\.${ID})\\s*=(?!=)`, "g");
  function events(f) {
    const s = fs.readFileSync(path.join(APP, f), "utf8"), lines = s.split("\n"), ev = [];
    for (const x of r.info[f].sites) ev.push({ pos: x.line * 1e6, t: `patch ${x.fn} ${x.kind} ${x.style}` });
    for (const m of s.matchAll(re)) {
      const line = lineAt(s, m.index);
      if (/^\s*(\/\/|\*|\/\*)/.test(lines[line - 1])) continue;
      const col = m.index - s.lastIndexOf("\n", m.index - 1);
      const sq = x => x.replace(/\s+/g, " ");
      const t = m[1] ? `reg ${m[1]} ${sq(m[3]).slice(0, 40)}` : m[4] ? `reg BODY ${m[4]}` : m[5] ? `store ${m[5]} ${sq(m[6]).slice(0, 25)}` : `act ${m[7] || m[8]}`;
      ev.push({ pos: line * 1e6 + col, t });
    }
    for (const m of s.matchAll(/\b(Hooks\.on|Pipes\.add)\(\s*["'`]([^"'`]+)["'`]/g)) { // Hooks / Pipes listeners: one category per event or pipe name
      const line = lineAt(s, m.index); if (/^\s*(\/\/|\*|\/\*)/.test(lines[line - 1])) continue;
      ev.push({ pos: line * 1e6 + m.index - s.lastIndexOf("\n", m.index - 1), t: `reg ${m[1].split(".")[0]}:${m[2]}` });
    }
    for (const l of layersOf(s)) { // Layers added (in nesting order: first added innermost) and the points owners declare
      const line = lineAt(s, l.at); if (/^\s*(\/\/|\*|\/\*)/.test(lines[line - 1])) continue;
      ev.push({ pos: line * 1e6 + l.at - s.lastIndexOf("\n", l.at - 1), t: `${l.point ? "point" : "reg"} Layers:${l.name}` });
    }
    lines.forEach((l, i) => {
      if (!/^ {0,2}\S/.test(l) || /^\s*(\/\/|\*|\/\*)/.test(l)) return;
      for (const m of l.matchAll(top)) {
        if (m[1] && regOnly.test(m[1])) continue;
        const t = m[1] ? `top ${m[1]}.${m[2]}` : m[3] ? `top ${m[3]}` : m[4] ? `top ${m[4]} ${m[5]}${m[6] ? " capture" : ""}` : m[7] ? `top new ${m[7]}` : `top ${m[8]} =`;
        ev.push({ pos: (i + 1) * 1e6 + m.index + 0.5, t });
      }
    });
    return ev.sort((a, b) => a.pos - b.pos).map(e => e.t);
  }
  for (const f of startup) for (const e of events(f)) out.seq.push(`${e}  @${f}`);
  for (const f of lazy) for (const e of events(f)) out.lazySeq.push(e);
  out.lazySeq.sort();
  return out;
}

/** Compares two fingerprints, ignoring which file each event is in. Returns { lines, bad }. */
function fingerprintDiff(a, b) {
  const o = [], strip = s => s.replace(/  @.*$/, "");
  o.push(`startupWeight ${a.startupWeight} -> ${b.startupWeight} (${b.startupWeight - a.startupWeight})`);
  const lost = Object.keys(a.globals).filter(g => !b.globals[g]);
  const added = Object.keys(b.globals).filter(g => !a.globals[g]);
  o.push("globals lost: " + (lost.join(", ") || "none"));
  o.push("globals added: " + (added.map(g => `${g}(${b.where[g].join(",")})`).join(", ") || "none"));
  for (const g of Object.keys(a.globals)) if (b.globals[g] && a.globals[g].slice().sort().join() !== b.globals[g].slice().sort().join()) o.push(`global count/kind changed: ${g} ${a.globals[g].join(",")} -> ${b.globals[g].join(",")} ${b.where[g].join(",")}`);
  const sa = a.seq.map(strip), sb = b.seq.map(strip);
  const ms = arr => arr.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
  const ma = ms(sa), mb = ms(sb);
  let counts = 0;
  for (const [k, n] of ma) if ((mb.get(k) || 0) !== n) { counts++; o.push(`startup event count changed: ${k} ${n} -> ${mb.get(k) || 0}`); }
  for (const [k, n] of mb) if (!ma.has(k)) { counts++; o.push(`startup event new: ${k} ${n}`); }
  const cat = s => { const p = s.split(" "); return p[0] === "patch" ? "patch " + p[1] : p[0] === "reg" || p[0] === "act" || p[0] === "point" ? p[0] + " " + p[1] : p[0] === "top" ? "top " + p.slice(1, 3).join(" ") : "store"; };
  const byCat = (arr, raw) => { const m = new Map(); arr.forEach((x, i) => { const c = cat(x); if (!m.has(c)) m.set(c, []); m.get(c).push(raw[i]); }); return m; };
  const ca = byCat(sa, a.seq), cb = byCat(sb, b.seq);
  let orderDiffs = 0;
  for (const [c, la] of ca) {
    const lb = cb.get(c) || [];
    if (la.map(strip).join("\n") !== lb.map(strip).join("\n")) { orderDiffs++; o.push(`ORDER CHANGED in ${c}:\n  before: ${la.join("\n          ")}\n  after:  ${lb.join("\n          ")}`); }
  }
  let cross = 0; for (let i = 0; i < Math.min(sa.length, sb.length); i++) if (sa[i] !== sb[i]) cross++;
  o.push(`per-category order diffs: ${orderDiffs}  cross-category positions differing: ${cross} of ${sa.length}`);
  const lazyEq = a.lazySeq.join("\n") === b.lazySeq.join("\n");
  o.push("lazy events equal: " + lazyEq);
  if (!lazyEq) { const A = ms(a.lazySeq), B = ms(b.lazySeq); for (const [k, n] of A) if ((B.get(k) || 0) !== n) o.push(`  lazy ${k} ${n} -> ${B.get(k) || 0}`); for (const [k, n] of B) if (!A.has(k)) o.push(`  lazy new ${k} ${n}`); }
  return { lines: o, bad: lost.length > 0 || orderDiffs > 0 || counts > 0 || !lazyEq };
}

module.exports = { lazyGroups, lazyLoads, scriptOrder, fingerprint, fingerprintDiff, layersOf, analyse, render, namedPaths, missingPaths, sectionsOf, globalsOf, purposeOf, mask, listFiles, OUT, AREAS };

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv[0] === "--fingerprint-diff") {
    const rd = f => JSON.parse(fs.readFileSync(f, "utf8"));
    const d = fingerprintDiff(rd(argv[1]), rd(argv[2]));
    console.log(d.lines.join("\n")); process.exit(d.bad ? 1 : 0);
  }
  const r = analyse();
  if (argv.includes("--fingerprint")) { console.log(JSON.stringify(fingerprint(r), null, 1)); process.exit(0); }
  if (argv.includes("--json")) { const { rank, ...rest } = r; console.log(JSON.stringify(rest, null, 2)); process.exit(0); }
  const md = render(r) + "\n";
  const un = Object.values(r.info).filter(i => !i.area).map(i => i.file);
  const missing = Object.keys(r.areasCfg.files).filter(f => !r.info[f]);
  const unassigned = Object.entries(r.splits).flatMap(([f, sp]) => sp.blocks.filter(b => !b.target).map(b => `${f} L${b.from} ${b.title}`));
  if (argv.includes("--check")) {
    let bad = false;
    if (un.length) { console.error("scripts/codemap-areas.json: no area for " + un.join(", ")); bad = true; }
    if (missing.length) { console.error("scripts/codemap-areas.json names files that no longer exist: " + missing.join(", ")); bad = true; }
    const gone = missingPaths();
    if (gone.length) { console.error("missing files that are loaded or copied by name:\n  " + gone.map(x => `app/${x.path} (named by ${x.by})`).join("\n  ")); bad = true; }
    let cur = ""; try { cur = fs.readFileSync(OUT, "utf8"); } catch (e) { /* missing */ }
    if (cur !== md) { console.error("docs/CODEMAP.md is out of date: run node scripts/codemap.js"); bad = true; }
    if (bad) process.exit(1);
    console.log(`docs/CODEMAP.md up to date (${r.files.length} files, ${r.sites.length} override sites${unassigned.length ? ", " + unassigned.length + " grab-bag sections without a target" : ""})`);
  } else {
    fs.writeFileSync(OUT, md);
    console.log(`wrote docs/CODEMAP.md (${r.files.length} files, ${md.split("\n").length} lines)`);
    if (un.length) console.log("  no area yet: " + un.join(", "));
    if (missing.length) console.log("  areas file names missing files: " + missing.join(", "));
    if (unassigned.length) console.log("  grab-bag sections without a target: " + unassigned.length);
  }
}
