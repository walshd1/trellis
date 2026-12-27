#!/usr/bin/env node
/* Checks for app/CONTRACT.md, the module contract organised by feature (docs/RESTRUCTURE-PLAN.md step 4). No dependencies.
 *
 * 1. Nothing of the old, round-by-round contract is lost: every backticked span of docs/archive/CONTRACT-ROUNDS.md (the
 *    old file, verbatim below its marker line), every field name of its fenced data blocks, and every storage key, ACT
 *    name and server route it names appears in app/CONTRACT.md or app/UI-CONTRACT.md. Spans that name a script file that
 *    no longer exists (a pre-restructure name such as `wave5-big.js`, or a test file renamed since, as listed in
 *    docs/archive/TEST-RENAMES.md) are counted apart: the new contract names the current file instead.
 * 2. Every js/… and lib/… path that CONTRACT.md, UI-CONTRACT.md and the docs (docs/*.md, docs/benchmarks/*.md; not
 *    docs/archive, the generated CODEMAP.md or RESTRUCTURE-PLAN.md, which records the old names on purpose) mention exists
 *    under app/ (a "*" in a path is a wildcard that must match at least one file).
 * 3. Every app/js and app/lib script is named in CONTRACT.md, so a new file gets an entry in its feature chapter.
 * 4. Every test/<name>.js path that the same docs, the app, server and tooling scripts and the header comments of the
 *    app and server tests name exists, so renaming a test cannot leave a stale path (clean code audit A11 step 1).
 *    app/test/… and server/test/… name their folder; deploy/test/… is under deploy/; a bare test/… may be either. A "*"
 *    must match at least one file.
 *
 * Usage: node scripts/contract-check.js                 run the checks (app/test/contract.test.js runs them too)
 *        node scripts/contract-check.js --glance <area>  print the "At a glance" list of a feature chapter, from the
 *                                                       sources (to refresh CONTRACT.md by hand after a change)
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const CM = require("./codemap.js");

const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "app");
const CONTRACT = path.join(APP, "CONTRACT.md");
const UI_CONTRACT = path.join(APP, "UI-CONTRACT.md");
const ARCHIVE = path.join(ROOT, "docs", "archive", "CONTRACT-ROUNDS.md");
const MARKER = "<!-- verbatim copy of app/CONTRACT.md below this line -->";
const read = f => fs.readFileSync(f, "utf8");

/** The old contract's text (below the archive's marker line). */
function oldText() { const t = read(ARCHIVE); const i = t.indexOf(MARKER); if (i < 0) throw new Error("no marker line in " + ARCHIVE); return t.slice(i + MARKER.length); }

/** Identifiers, keys and paths a contract text names: backticked spans, field names in fenced blocks, storage keys,
 *  ACT names and server routes. Returns a Set. */
function namesIn(text) {
  const out = new Set();
  const fences = []; const prose = [];
  let inF = false;
  for (const l of text.split("\n")) { if (/^\s*```/.test(l)) { inF = !inF; continue; } (inF ? fences : prose).push(l); }
  for (const m of prose.join("\n").matchAll(/`([^`\n]+)`/g)) out.add(m[1].trim());
  for (const l of fences) { const m = /^\s*((?:[a-z][\w]*\.)*[A-Za-z_$][\w$]*(?:\[\])?)\s*:/.exec(l); if (m && m[1].length > 2) out.add(m[1]); }
  for (const m of text.matchAll(/\b(trellis-[a-z0-9][\w:.-]*[a-z0-9])\b/g)) out.add(m[1]);
  for (const m of text.matchAll(/ACT\[\s*"([^"]+)"\s*\]|data-act="([^"$]+)"/g)) out.add(m[1] || m[2]);
  for (const m of text.matchAll(/(?<![\w/])(\/v1\/[\w/.:<>-]*[\w>])/g)) out.add(m[1]);
  out.delete("");
  return out;
}

const allFiles = () => CM.listFiles();
/** A backticked span that names a script file no longer present (a pre-restructure name). */
function staleFileName(tok, files) {
  const t = /^(?:(?:app|server)\/)?test\/([\w.-]+\.js)$/.exec(tok); // a test file renamed since (A11; CONTRACT-5 checks the new names)
  if (t) return !["app", "server"].some(d => fs.existsSync(path.join(ROOT, d, "test", t[1])));
  const m = /(?:^|[\s(`/])((?:js\/|lib\/)?[\w*|-]+(?:\/[\w*|-]+)?\.js)\b/.exec(tok);
  if (!m) return false;
  const p = m[1];
  if (/^(js|lib)\//.test(p)) return !pathExists(p, files);
  const base = p.replace(/^.*\//, "");
  if (base.includes("*")) return false;
  if (files.some(f => path.basename(f) === base)) return false;
  if (fs.existsSync(path.join(ROOT, "server", "src", base)) || fs.existsSync(path.join(ROOT, "server", "scripts", base)) || fs.existsSync(path.join(ROOT, "scripts", base))) return false;
  if (fs.existsSync(path.join(APP, "test", base))) return false;
  return true;
}
function pathExists(p, files) {
  if (!p.includes("*")) return fs.existsSync(path.join(APP, p));
  const re = new RegExp("^" + p.split("*").map(s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$");
  return files.some(f => re.test(f));
}

/** js/… and lib/… paths a markdown text mentions, each {path, line}. */
function pathsIn(text) {
  const out = [];
  text.split("\n").forEach((l, i) => { for (const m of l.matchAll(/(?<![\w/.-])(?:app\/)?((?:js|lib)\/[\w./*-]+?\.js)(?![\w/])/g)) out.push({ path: m[1], line: i + 1 }); });
  return out;
}
function docFiles() {
  const out = [CONTRACT, UI_CONTRACT];
  for (const d of [path.join(ROOT, "docs"), path.join(ROOT, "docs", "benchmarks")]) for (const f of fs.readdirSync(d).sort()) if (f.endsWith(".md") && !["CODEMAP.md", "RESTRUCTURE-PLAN.md"].includes(f)) out.push(path.join(d, f));
  return out;
}

const TEST_EXAMPLES = new Set(["x.test.js"]); // CONTRACT.md's "node test/x.test.js" names no real file
/** test/… paths a text mentions, each {dir, name, line}: dir is the folder before test/ ("", "app/", "server/", "deploy/"). */
function testPathsIn(text) {
  const out = [];
  text.split("\n").forEach((l, i) => { for (const m of l.matchAll(/(?<![\w./-])((?:app|server|deploy)\/)?test\/([\w*.-]+\.js)(?![\w/])/g)) if (!TEST_EXAMPLES.has(m[2])) out.push({ dir: m[1] || "", name: m[2], line: i + 1 }); });
  return out;
}
const listCache = new Map();
const dirList = d => { if (!listCache.has(d)) listCache.set(d, fs.existsSync(d) ? fs.readdirSync(d) : []); return listCache.get(d); };
function testExists(p) {
  const dirs = p.dir ? [p.dir + "test"] : ["app/test", "server/test"];
  const re = new RegExp("^" + p.name.split("*").map(s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$");
  return dirs.some(d => dirList(path.join(ROOT, d)).some(f => re.test(f)));
}
const TEST_DIRS = ["app/test", "server/test"];
/** The scripts whose comments name tests: app/js, app/src/lib, server/src, server/scripts, scripts, deploy/test, and the
 *  app and server tests (fixtures left out). */
function scriptFiles() {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (e.name === "fixtures" ? [] : walk(path.join(d, e.name))) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []);
  return ["app/js", "app/src/lib", "server/src", "server/scripts", "scripts", "deploy/test", ...TEST_DIRS].flatMap(d => walk(path.join(ROOT, d))).sort();
}
/** The text of f to search: a test's header comment only (its body holds sample paths), any other file whole. */
function namedText(f) {
  const t = read(f);
  if (!TEST_DIRS.some(d => f.startsWith(path.join(ROOT, d) + path.sep))) return t;
  const m = /^(?:#![^\n]*\n)?\s*(?:"use strict";\s*)?\/\*[\s\S]*?\*\//.exec(t);
  return m ? m[0] : "";
}

function check() {
  const files = allFiles();
  const res = { errors: [] };
  // 1. coverage of the old contract
  const now = read(CONTRACT) + "\n" + read(UI_CONTRACT);
  const names = [...namesIn(oldText())];
  const stale = names.filter(n => staleFileName(n, files));
  const want = names.filter(n => !stale.includes(n));
  const missing = want.filter(n => !now.includes(n));
  res.coverage = { total: want.length, found: want.length - missing.length, staleNames: stale.length };
  if (missing.length) res.errors.push(`${missing.length} names of the old contract (docs/archive/CONTRACT-ROUNDS.md) are missing from app/CONTRACT.md / app/UI-CONTRACT.md:\n  ` + missing.map(n => "`" + n + "`").join("\n  "));
  // 2. every named path exists
  const bad = [];
  let nPaths = 0;
  for (const f of docFiles()) for (const p of pathsIn(read(f))) { nPaths++; if (!pathExists(p.path, files)) bad.push(`${path.relative(ROOT, f)}:${p.line} ${p.path}`); }
  res.paths = nPaths;
  if (bad.length) res.errors.push(`${bad.length} js/ or lib/ paths in the docs do not exist under app/:\n  ` + bad.join("\n  "));
  // 4. every named test path exists
  const badT = [];
  let nTests = 0;
  for (const f of [...docFiles(), ...scriptFiles()]) for (const p of testPathsIn(namedText(f))) { nTests++; if (!testExists(p)) badT.push(`${path.relative(ROOT, f)}:${p.line} ${p.dir}test/${p.name}`); }
  res.tests = nTests;
  if (badT.length) res.errors.push(`${badT.length} test files named in the docs and script headers do not exist:\n  ` + badT.join("\n  "));
  // 3. every script has an entry
  const c = read(CONTRACT);
  const unnamed = files.filter(f => !c.includes(f));
  res.files = files.length;
  if (unnamed.length) res.errors.push(`${unnamed.length} scripts are not named in app/CONTRACT.md (add them to their feature chapter's "At a glance"):\n  ` + unnamed.join("\n  "));
  return res;
}

/* ---------- "At a glance" facts for one feature area, from the sources ---------- */
const ID = "[A-Za-z_$][\\w$]*";
const REGISTRIES = ["ROUTES", "AFTER", "NAV_EXTRA", "DRAWER_SECTIONS", "ROW_META", "SETTINGS_SECTIONS", "COMPLETE_HOOKS", "SWEEP_HOOKS", "UNDO_WRAP", "BULK_EXTRA", "PAL_EXTRA", "VIEW_FILTERS", "HEAD_EXTRAS", "UX.drawerHooks", "AFP.moreItems", "AFP.pageExtras", "AFDB.pmExtras", "SYNC_HOOKS.start", "SIDE_AFTER", "ALERT_AFTER", "HELP_SECTIONS", "PALETTE_PROVIDERS", "DRAWER_BEFORE", "DRAWER_AFTER", "BULK_AFTER", "TASK_MENU", "BUCKET_MENU", "TYPING_TARGETS", "MD_LAYERS", "QA_LAYERS", "SEARCH_DIALECTS", "DICTATION_TARGETS", "ATTACHMENT_STORES", "DROP_TARGETS", "NEXT_ACTION_SKIP", "URL_ACTIONS", "MODAL_AFTER", "PLUGIN_BOOT", "SOURCE_LABELS"];
const uniq = a => [...new Set(a)];
function factsOf(file, src, masked, enKeys, syncKeys) {
  const acts = uniq([...src.matchAll(/\bACT\[\s*["'`]([^"'`$]+)["'`]\s*\]\s*=(?!=)/g)].map(m => m[1]).concat([...masked.matchAll(new RegExp(`\\bACT\\.(${ID})\\s*=(?!=)`, "g"))].map(m => m[1])));
  const regs = [];
  for (const r of REGISTRIES) { const n = (masked.match(new RegExp(`\\b${r.replace(".", "\\.")}\\s*\\.(?:push|unshift)\\(|\\b${r.replace(".", "\\.")}\\s*=\\s*\\(?\\s*(?:window\\.|globalThis\\.)?${r.replace(/^.*\./, "")}\\b[^;]*\\.concat\\(`, "g")) || []).length; if (n) regs.push(r + (n > 1 ? " ×" + n : "")); }
  const body = (masked.match(/\bBODY\[[^\]]+\]\s*=(?!=)/g) || []).length; if (body) regs.push("BODY" + (body > 1 ? " ×" + body : ""));
  for (const h of ["on", "intercept", "snapshotHook", "addViewFilter"]) { const n = (masked.match(new RegExp(`\\bStore\\.${h}\\(`, "g")) || []).length; if (n) regs.push("Store." + h + (n > 1 ? " ×" + n : "")); }
  for (const h of ["registerBlock", "registerPreview", "registerKey", "registerBlockLink", "registerBlockMenu", "registerLive"]) { const n = (masked.match(new RegExp(`\\bAFE\\.${h}\\(`, "g")) || []).length; if (n) regs.push("AFE." + h + (n > 1 ? " ×" + n : "")); }
  const srcs = uniq([...masked.matchAll(/\bSOURCES\.(\w+)\s*=(?!=)/g)].map(m => m[1])); if (srcs.length) regs.push("Sources.SOURCES: " + srcs.join(", "));
  for (const h of ["Hooks", "Pipes"]) { const ns = uniq([...src.matchAll(new RegExp(`\\b${h}\\.(?:on|add)\\(\\s*["'\`]([^"'\`]+)["'\`]`, "g"))].map(m => m[1])); if (ns.length) regs.push(h + ": " + ns.join(", ")); }
  const lay = CM.layersOf(src); // Layers added, and the points this file declares (codemap.js layersOf)
  for (const [k, pt] of [["Layers", false], ["Layer points", true]]) { const ns = uniq(lay.filter(l => l.point === pt).map(l => l.name)); if (ns.length) regs.push(k + ": " + ns.join(", ")); }
  const snd = uniq([...masked.matchAll(/\bSOUNDS\.(\w+)\s*=(?!=)/g)].map(m => m[1])); if (snd.length) regs.push("SOUNDS: " + snd.join(", "));
  const cats = uniq([...src.matchAll(/SETTINGS_CATEGORY_OF\s*(?:\.(\w[\w-]*)|\[\s*["']([^"']+)["']\s*\])\s*=/g)].map(m => m[1] || m[2])); if (cats.length) regs.push("SETTINGS_CATEGORY_OF: " + cats.join(", "));
  const setW = uniq([...masked.matchAll(/\bS\.settings\.(\w+)\s*(?:(?:\.\w+|\[[^\]\n]*\])\s*)*(?:=(?!=)|\.push\(|\.splice\()/g)].map(m => m[1]));
  const settings = setW.sort().map(k => syncKeys.has(k) ? k : k + " (not in SYNC_KEYS)");
  const store = uniq([
    ...[...src.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(\s*["'`]([^"'`$]+)["'`]/g)].map(m => "localStorage " + m[1]),
    ...[...src.matchAll(/\b(?:lpGet|lpSet)\(\s*["']([^"']+)["']/g)].map(m => "layout " + m[1]),
    ...[...src.matchAll(/\bmeta\.(?:get|set|patch)\(\s*["']([^"']+)["']/g)].map(m => "meta " + m[1]),
    ...[...src.matchAll(/indexedDB\.open\(\s*["']([^"']+)["']/g)].map(m => "IndexedDB " + m[1]),
    ...[...src.matchAll(/["'`](trellis-[a-z0-9][\w:.-]*?-v\d+)[:"'`]/g)].map(m => m[1]),
  ]).sort();
  const pre = new Map();
  for (const m of src.matchAll(/["'`]([a-z][\w]{0,15})\.([\w.-]+)["'`]/g)) if (enKeys.has(m[1] + "." + m[2])) pre.set(m[1], (pre.get(m[1]) || 0) + 1);
  for (const m of src.matchAll(/["'`]([a-z][\w]{0,15})\.["'`]\s*\+/g)) if ([...enKeys].some(k => k.startsWith(m[1] + "."))) pre.set(m[1], (pre.get(m[1]) || 0) + 1);
  const strings = [...pre.keys()].sort().map(p => p + ".*");
  let routes = [];
  if (/\bROUTES\s*\.\s*(?:push|unshift)\(/.test(masked)) routes = uniq([...src.matchAll(/\b(?:r|route|rt|R|name)\s*===\s*["']([a-z][\w-]*)["']/g)].map(m => m[1]).concat([...src.matchAll(/\b(?:r|route|rt|R|name)\.startsWith\(\s*["']([a-z][\w-]*-)["']\)/g)].map(m => m[1] + "<id>")));
  return { acts, regs, settings, store, strings, routes };
}
function glance(area) {
  const r = CM.analyse();
  const enKeys = new Set(Object.keys(JSON.parse(read(path.join(APP, "locales", "en.json")))));
  const syncKeys = new Set(require(path.join(APP, "lib", "sync-merge.js")).SYNC_KEYS);
  const fsOf = Object.values(r.info).filter(i => i.area === area).sort((a, b) => r.rank(a.file) - r.rank(b.file));
  if (!fsOf.length) throw new Error("no files in area " + area);
  const code = s => "`" + s + "`";
  const list = (label, a) => a.length ? ` ${label}: ${a.map(code).join(", ")}.` : "";
  const loadText = l => l.kind === "startup" ? "start-up" : l.kind === "lazy" ? "lazy, loaded by " + l.by.map(code).join(", ") : l.kind === "build" ? "native / PWA builds only" : "Node only";
  const out = [];
  for (const i of fsOf) {
    const src = read(path.join(APP, i.file)); const f = factsOf(i.file, src, CM.mask(src), enKeys, syncKeys);
    out.push(`- ${code(i.file)} (${loadText(i.load)}${i.main ? "; " + code(i.main) : ""}): ${(i.purpose || "(no header comment)").replace(/\s*…$/, " …").replace(/([^.…)!?])$/, "$1.")}` +
      list("ACT", f.acts) + list("Registers", f.regs) + list("Patches", uniq(i.sites.map(s => s.fn))) + list("Settings written", f.settings) +
      list("Stored", f.store) + list("Strings", f.strings) + list("Routes", f.routes) + (i.tests.length ? ` Tests: ${i.tests.join(", ")}.` : ""));
  }
  return out;
}

module.exports = { check, glance, namesIn, pathsIn, testPathsIn, testExists, oldText, MARKER };

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv[0] === "--glance") { console.log(glance(argv[1]).join("\n")); process.exit(0); }
  const res = check();
  console.log(`contract-check: ${res.coverage.found} / ${res.coverage.total} names of the old contract found (${res.coverage.staleNames} old script names left out), ${res.paths} js/ and lib/ paths in the docs checked, ${res.tests} test paths checked, ${res.files} scripts named`);
  if (res.errors.length) { console.error(res.errors.join("\n")); process.exit(1); }
}
