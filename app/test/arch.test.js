/* Architecture ratchet (docs/REFACTOR-PLAN.md step 0.1): the counts of scripts/arch-metrics.js (overrides of global
 * functions, wrapGlobal calls, direct S writes, typeof guards, window.X assignments) may not rise above
 * test/arch-baseline.json. When a count falls, lower the baseline: node scripts/arch-metrics.js --write-baseline
 * Run: node app/test/arch.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const AM = require("../../scripts/arch-metrics.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

const base = JSON.parse(fs.readFileSync(AM.BASELINE, "utf8"));
const r = AM.analyse();

ok("ARCH-1 the analysis covers every app script", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="js\/([^"]+)"/g)].map(m => m[1]);
  assert.ok(srcs.length > 50, "index.html script list");
  srcs.forEach(s => assert.ok(r.files[s], "metrics for js/" + s));
  AM.METRICS.forEach(k => assert.strictEqual(typeof r.totals[k], "number", k));
});

ok("ARCH-2 the metrics find known patterns", () => {
  assert.ok(r.totals.overrides >= r.totals.wrapGlobal / 2, "overrides include wrapGlobal sites");
  assert.ok(r.totals.typeofGuards > 0 && r.totals.windowAssign > 0);
});

ok("ARCH-3 no count rose above the baseline", () => {
  const { rose, fell } = AM.compare(r, base);
  if (fell.length) console.log("  note: counts fell; lower the baseline with `node scripts/arch-metrics.js --write-baseline`:\n    " + fell.join("\n    "));
  assert.deepStrictEqual(rose, [], "architecture counts rose (route new code through registries / Store / hooks instead):\n  " + rose.join("\n  "));
});

ok("ARCH-4 patches: a method wrapped on a shared object counts; on an object the same function just made it does not", () => {
  const wrap = (decl, extra = "") => `${extra}(function () {\n  ${decl}\n  const m0 = o.m; o.m = function () { return m0.apply(this, arguments); };\n})();\n`;
  const count = srcs => AM.analyse({ srcs }).patchSites.map(x => x.file + " " + x.target);
  assert.deepStrictEqual(count({ "a.js": wrap("const o = getSingleton();"), "b.js": "function getSingleton() { return SINGLETON; }\n" }), ["a.js o.m"], "a singleton getter's object");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = REG.find(x => x.id === 1);") }), ["a.js o.m"], "a registry lookup");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = REG.SOURCES[k];") }), ["a.js o.m"], "a registry entry");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = orig.apply(this, arguments);") }), ["a.js o.m"], "what the wrapped original returned");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = { m() {} };") }), [], "an object literal");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = new Thing();") }), [], "new");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = make(1);", "function make(n) { const h = { n, m() {} }; return h; }\n") }), [], "a factory in the same file returning a fresh object");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = Lib.track(1);"), "lib.js": "const Lib = { track: (n) => ({ n, m() {} }) };\nfunction track(n) { return { n, m() {} }; }\n" }), [], "a factory in another file returning a fresh object");
});

ok("ARCH-5 raw JSON.parse( calls stay inside app/test/json-parse-allow.json (untrusted JSON goes through SafeJSON; counts may only fall)", () => {
  const ROOT = path.join(__dirname, "..", "..");
  const allow = JSON.parse(fs.readFileSync(path.join(__dirname, "json-parse-allow.json"), "utf8")).files;
  const RE = /(?<![\w.$])JSON\.parse\(/g; const found = {};
  // A third-party library joined from npm packages (scripts/lib-bundle.js: lib/hpke.js, lib/yjs.js) is not code written here; what
  // reaches it is checked first (lib/live-text.js validOp refuses every Yjs update that holds JSON content: live-text.test.js LVT-07)
  const theirs = new Set(require("../../scripts/lib-bundle.js").BUNDLES.map(b => "app/lib/" + b.file));
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(ROOT, p).split(path.sep).join("/"); const c = theirs.has(k) ? 0 : (fs.readFileSync(p, "utf8").match(RE) || []).length; if (c) found[k] = c; } } };
  ["app/js", "app/lib", "server/src"].forEach(d => walk(path.join(ROOT, d)));
  const over = Object.keys(found).filter(k => found[k] > (allow[k] || 0)).map(k => `${k}: ${found[k]} raw JSON.parse( (allowed ${allow[k] || 0}); use SafeJSON.parse / SafeJSON.or (server: safeJsonParse)`);
  const fell = Object.keys(allow).filter(k => (found[k] || 0) < allow[k]);
  if (fell.length) console.log("  note: raw JSON.parse counts fell; lower them in app/test/json-parse-allow.json: " + fell.join(", "));
  assert.deepStrictEqual(over, [], "raw JSON.parse calls rose:\n  " + over.join("\n  "));
  const total = Object.values(found).reduce((a, b) => a + b, 0);
  assert.ok(total <= 127, "at most 127 raw JSON.parse( calls in app/js, app/lib and server/src (" + total + ")");
});

/** Reads of window.X / globalThis.X (or a local alias of either) where X is a script's top-level const / let / class:
 *  those bindings live in the shared script scope, never on the global object, so the read is always undefined (round 11:
 *  the installed app's background sync never ran because pwa-plus.js read window.TrellisPlatform). X counts as on the
 *  global object when some script assigns it there (window.X = …, Object.assign(window, {X …}), defineProperty). */
function globalBindingReads(srcs) {
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " ")).replace(/^\s*\/\/.*$/gm, "");
  const code = {}; Object.keys(srcs).forEach(f => { code[f] = strip(srcs[f]); });
  const aliases = s => {
    const a = new Set(["window", "globalThis", "self"]);
    for (const m of s.matchAll(/\b([A-Za-z_$][\w$]*)\s*=\s*(?:\/\*\*[^*]*\*\/\s*)?\(?\s*(?:window|globalThis|self)\s*\)?\s*[,;)]/g)) a.add(m[1]);
    for (const m of s.matchAll(/\b([A-Za-z_$][\w$]*)\s*=\s*\(\(\)\s*=>\s*\{\s*try\s*\{\s*return\s+(?:window|globalThis)\b/g)) a.add(m[1]);
    return a;
  };
  const decl = new Set(), onGlobal = new Set(), alias = {};
  for (const [f, s] of Object.entries(code)) {
    alias[f] = aliases(s);
    for (const m of s.matchAll(/^(?:const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) decl.add(m[1]);
    for (const m of s.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) if (alias[f].has(m[1])) onGlobal.add(m[2]);
    for (const m of s.matchAll(/Object\.assign\(\s*(?:window|globalThis),\s*\{([^}]*)\}/g)) m[1].split(",").forEach(p => onGlobal.add(p.split(":")[0].trim()));
    for (const m of s.matchAll(/defineProperty\(\s*globalThis,\s*["']([\w$]+)["']/g)) onGlobal.add(m[1]);
  }
  const out = [];
  for (const [f, s] of Object.entries(code)) {
    s.split("\n").forEach((l, i) => {
      for (const m of l.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\b(?!\s*=[^=])/g)) {
        if (alias[f].has(m[1]) && decl.has(m[2]) && !onGlobal.has(m[2])) out.push(`${f}:${i + 1} ${m[1]}.${m[2]}`);
      }
    });
  }
  return out;
}

ok("ARCH-6 no window.X / globalThis.X read of a top-level const / let / class (never on the global object; use typeof X === \"object\")", () => {
  const JS = path.join(__dirname, "..", "js"), srcs = {};
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) srcs[path.relative(JS, p).split(path.sep).join("/")] = fs.readFileSync(p, "utf8"); } };
  walk(JS);
  assert.deepStrictEqual(globalBindingReads({ "a.js": "const Foo = {};\n", "b.js": "const G = window;\nif (G.Foo) G.Foo.x();\nwindow.Bar = 1;\n", "c.js": "const Bar = 2;\nwindow.Bar.y;\n" }), ["b.js:2 G.Foo", "b.js:2 G.Foo"], "the check finds an aliased read and skips a binding assigned to window");
  const found = globalBindingReads(srcs);
  assert.deepStrictEqual(found, [], "reads of script-scope bindings through the global object (always undefined):\n  " + found.join("\n  "));
});

ok("ARCH-7 the week start is read in one place: calWeekStart() (js/calendar/calendar.js), which allows only Sunday, Monday or Saturday", () => {
  // Before, 20 files read S.settings.weekStart themselves: `|| 1` turned a Sunday start into Monday for filters and quick
  // add, `=== 0 ? 0 : 1` dropped Saturday, and `?? 1` took any stored number while the calendar clamped it.
  const JS = path.join(__dirname, "..", "js"), found = [];
  const mayRead = new Set(["calendar/calendar.js", "i18n/languages.js", "settings/choices.js"]); // the reader, and the settings screens that write it
  const reads = src => src.split("\n").filter(l => /\bS\.settings\.weekStart\b(?!Auto)/.test(l.replace(/\/\*.*?\*\/|\/\/.*$/g, "")));
  assert.strictEqual(reads("const ws = S.settings.weekStart || 1;\nS.settings.weekStartAuto = false; // S.settings.weekStart\n").length, 1, "the check sees a direct read, not the Auto flag or a comment");
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(JS, p).split(path.sep).join("/"); if (!mayRead.has(k) && reads(fs.readFileSync(p, "utf8")).length) found.push(k); } } };
  walk(JS);
  assert.deepStrictEqual(found, [], "use calWeekStart() instead of S.settings.weekStart in: " + found.join(", "));
});

ok("ARCH-8 the header cache key headKey is written only by the render loop (js/core/ui-render.js, ui-quickadd.js, ui-views.js); other files call invalidateHeader()", () => {
  // Before, 31 files set headKey = null themselves (clean code audit CORE-03 step 3); the render loop's state stays in one file.
  const JS = path.join(__dirname, "..", "js"), found = [], SHELL = new Set(["core/ui-render.js", "core/ui-quickadd.js", "core/ui-views.js"]); // the render loop, the header and the body
  const writes = src => src.split("\n").filter(l => /\bheadKey\s*=[^=>]/.test(l.replace(/\/\*.*?\*\/|\/\/.*$/g, "")));
  assert.strictEqual(writes("headKey = null; render();\nreturn { headKey: k }; // headKey = null\nif (a.headKey === b) x();\n").length, 1, "the check sees a write, not a property, a comment or a comparison");
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(JS, p).split(path.sep).join("/"); if (!SHELL.has(k) && writes(fs.readFileSync(p, "utf8")).length) found.push(k); } } };
  walk(JS);
  assert.deepStrictEqual(found, [], "call invalidateHeader() instead of writing headKey in: " + found.join(", "));
});

ok("ARCH-9 a statement that sets one top-level setting and saves calls setSetting(key, value), not the pair S.settings.key = value; saveSettings()", () => {
  // Clean code audit CORE-08 step 1: 151 pairs became setSetting. A pair after a brace-less if or else is left alone (the
  // save there runs whatever the condition, which setSetting would change), so the check looks at whole statements only.
  const JS = path.join(__dirname, "..", "js"), found = [];
  const pairs = src => src.split("\n").filter(l => /(^|[{;}])\s*S\.settings\.[\w$]+ = [^;]+; saveSettings\(\);/.test(l));
  assert.strictEqual(pairs("  S.settings.a = 1; saveSettings();\nif (x) { S.settings.b = el.value; saveSettings(); }\nif (x) S.settings.c = 2; saveSettings();\nsetSetting(\"d\", 3);\n").length, 2, "the check sees statement pairs, not a pair after a brace-less if");
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(JS, p).split(path.sep).join("/"); const c = pairs(fs.readFileSync(p, "utf8")).length; if (c) found.push(k + " (" + c + ")"); } } };
  walk(JS);
  assert.deepStrictEqual(found, [], "use setSetting(key, value) in: " + found.join(", "));
});

ok("ARCH-10 a strings helper for one prefix is LXP(\"prefix.\"), not a hand-written (k, fb, v) => LX(\"prefix.\" + k, fb, v)", () => {
  // Clean code audit CORE-11 step 1: 25 hand-written copies became LXP. Helpers with their own fallback for Node (typeof LX
  // guards) are not matched: they run where ui-base.js, and so LXP, is not loaded.
  const JS = path.join(__dirname, "..", "js"), found = [];
  const own = src => src.split("\n").filter(l => /=\s*\(?\s*(\w+)\s*(?:,\s*\w+\s*){0,2}\)?\s*=>\s*LX\("[\w.-]+\.?"\s*\+\s*\1\b/.test(l));
  assert.strictEqual(own('const T = (k, fb, v) => LX("a." + k, fb, v);\nconst U = k => LX("b." + k);\nconst V = LXP("c.");\nconst W = (k, fb) => (typeof LX === "function" ? LX("d." + k, fb) : fb);\n').length, 2, "the check sees hand-written helpers, not LXP or a guarded fallback");
  const allowed = new Set(["spaces/p2p.js", "platform/platform.js"]); // p2p.js falls back to the key, not to English; platform.js runs in the native shell's own lint context
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(JS, p).split(path.sep).join("/"); if (!allowed.has(k) && own(fs.readFileSync(p, "utf8")).length) found.push(k); } } };
  walk(JS);
  assert.deepStrictEqual(found, [], "use LXP(\"prefix.\") in: " + found.join(", "));
});

ok("ARCH-11 a hidden live region for screen readers is the shared one in js/core/a11y.js: other files call srSay(msg)", () => {
  // Clean code audit FEA-12: checklist.js, checklist-drag.js and edgeless.js each made their own visually hidden
  // aria-live element. A visible status line with aria-live (a toast, a counter) is fine; one whose class is hidden with
  // clip:rect(0 0 0 0) in the same file is a second announcer.
  const JS = path.join(__dirname, "..", "js"), found = [];
  const hiddenLive = src => {
    const hidden = [...src.matchAll(/\.([\w-]+)\s*\{[^}]*clip:\s*rect\(0 0 0 0\)/g)].map(m => m[1]);
    return src.split("\n").filter(l => /aria-live/.test(l) && hidden.some(c => new RegExp("[\"' ]" + c + "[\"' ]").test(l))).length;
  };
  assert.strictEqual(hiddenLive('d.className = "w6u-sr"; d.setAttribute("aria-live", "polite");\n.w6u-sr{position:absolute;clip:rect(0 0 0 0)}\n'), 1, "a created hidden region");
  assert.strictEqual(hiddenLive('<div class="edg-live sr-edg" aria-live="polite"></div>\n.sr-edg{position:absolute;width:1px;clip:rect(0 0 0 0)}\n'), 1, "a hidden region in markup");
  assert.strictEqual(hiddenLive('<p class="muted st" aria-live="polite"></p>\n.dxh-sr{clip:rect(0 0 0 0)}\n'), 0, "a visible status line");
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(JS, p).split(path.sep).join("/"); if (k !== "core/a11y.js" && hiddenLive(fs.readFileSync(p, "utf8"))) found.push(k); } } };
  walk(JS);
  assert.deepStrictEqual(found, [], "use srSay(msg) (js/core/ui-base.js) in: " + found.join(", "));
});

ok("ARCH-12 no statement \"void name;\" keeps an unused name alive: delete the name instead", () => {
  // Clean code audit FEA-17: eleven such statements kept unused variables, parameters and helpers from lint warnings.
  const { strip } = require("../../scripts/strip-comments.js");
  const JS = path.join(__dirname, "..", "js"), found = [];
  const keepAlive = src => (strip(src).match(/(?:^|[;{}])\s*void [A-Za-z_$][\w$]*\s*;/gm) || []).length;
  assert.strictEqual(keepAlive("const k = 1; void k;\n  void peek;\nreturn void 0;\nx = void f();\n"), 2, "the probe finds both keep-alives and nothing else");
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(JS, p).split(path.sep).join("/"); if (keepAlive(fs.readFileSync(p, "utf8"))) found.push(k); } } };
  walk(JS);
  assert.deepStrictEqual(found, [], "\"void name;\" in: " + found.join(", "));
});

console.log(`arch.test.js: ${n} checks passed (overrides ${r.totals.overrides}, wrapGlobal ${r.totals.wrapGlobal}, typeof guards ${r.totals.typeofGuards})`);
