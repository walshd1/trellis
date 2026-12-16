/* node app/test/edgeless-split.test.js — the canvas core of the whiteboard split into js/whiteboard/edgeless.js plus
 * edgeless-geometry.js, edgeless-render.js, edgeless-inspector.js and edgeless-input.js (package maint-headroom).
 *   EDS-01 the "whiteboard" Lazy group loads them right after edgeless.js, in that order, before edgeless-elements.js
 *   EDS-02 each split file takes from Edgeless._ (R) only what the core or an earlier file put there by then, and puts
 *          on R every name the core and the later files call as R.x
 *   EDS-03 the files run in order on a stub page: the group's whole R surface (the core's old exports) is there after
 *          them, and Edgeless.setMode is the inspector's
 * The behaviour itself is covered by test/edgeless.smoke.js (EDG-xx). */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const APP = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");
const SPLIT = ["js/whiteboard/edgeless-geometry.js", "js/whiteboard/edgeless-render.js", "js/whiteboard/edgeless-inspector.js", "js/whiteboard/edgeless-input.js"];
const ORDER = ["js/whiteboard/edgeless.js", ...SPLIT];

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("EDS-01 the whiteboard group loads the split files right after edgeless.js, before edgeless-elements.js", () => {
  const m = /Lazy\.group\("whiteboard", \{ files: (\[[^\]]+\])/.exec(read("js/whiteboard/whiteboard.js"));
  const files = JSON.parse(m[1]);
  const at = files.indexOf("js/whiteboard/edgeless.js");
  assert.deepStrictEqual(files.slice(at, at + 5), ORDER);
  assert.strictEqual(files[at + 5], "js/whiteboard/edgeless-elements.js");
});

/** The names a file puts on R: R.x = …, Object.assign(R, {a, b: c}) and the R made by edgeless.js (M, G, IT). */
function puts(src) {
  const out = new Set();
  for (const m of src.matchAll(/\bR\.(\w+)\s*=(?!=)/g)) out.add(m[1]);
  for (const m of src.matchAll(/Object\.assign\(R, \{([^}]*)\}\)/g)) m[1].split(",").map(s => s.trim().split(":")[0].trim()).filter(Boolean).forEach(k => out.add(k));
  for (const m of src.matchAll(/Object\.assign\(Edgeless\._, \{([^}]*)\}\)/g)) m[1].split(",").map(s => s.trim().split(":")[0].trim()).filter(Boolean).forEach(k => out.add(k));
  if (/Object\.defineProperty\(R, "st"/.test(src)) out.add("st");
  return out;
}
/** The names a split file takes from R when it runs (its const { … } = R). */
const takes = src => { const m = /const \{ ([^}]*) \} = R;/.exec(src); return m ? m[1].split(",").map(s => s.trim().split(":")[0].trim()) : []; };

ok("EDS-02 each split file takes only what is on R by then, and puts what the others call", () => {
  const have = new Set(["hooks", "on", "types", "tools", "toolbar", "M"]); // js/whiteboard/whiteboard.js made Edgeless._
  const srcs = ORDER.map(read);
  srcs.forEach((s, i) => {
    takes(s).forEach(k => assert.ok(have.has(k), `${ORDER[i]} takes R.${k} before anything put it there`));
    puts(s).forEach(k => have.add(k));
  });
  // every R.x the core and the split files call exists once the group ran (later files add some, e.g. R.onFirstEdgeless)
  fs.readdirSync(path.join(APP, "js/whiteboard")).filter(f => f.endsWith(".js")).forEach(f => puts(read("js/whiteboard/" + f)).forEach(k => have.add(k)));
  srcs.forEach((s, i) => { for (const m of s.matchAll(/\bR\.(\w+)\(/g)) assert.ok(have.has(m[1]) || /^(hooks)$/.test(m[1]), `${ORDER[i]} calls R.${m[1]}, which no file puts on R`); });
  SPLIT.forEach(f => assert.ok(!/(^|[^.\w])st\s*=[^=]/m.test(read(f).replace(/const st\b|let st\b|\bst:/g, "")), f + " assigns the board state"));
});

ok("EDS-03 on a stub page the files run in order and leave the core's whole R surface", () => {
  const noop = () => {};
  const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : el()), apply: () => el(), set: () => true });
  const ctx = vm.createContext({ console, Object, Array, Map, Set, Math, JSON, Number, String, Date, Promise, setTimeout, clearTimeout, requestAnimationFrame: noop,
    ICONS: {}, ACT: {}, BODY: {}, ROUTES: {}, AFTER: [], KEYS: [], SETTINGS_SECTIONS: [], NAV_EXTRA: [], addStyle: noop, document: el(), window: el(), navigator: {}, matchMedia: () => ({ matches: false, addEventListener: noop }),
    LXP: () => (k, fb) => fb, LX: (k, fb) => fb, $: el(), esc: String, ic: () => "", lsGetJSON: () => null, lsSetJSON: noop, TrellisIds: { newId: () => "x" },
    TrellisEdgeless: { SHAPES: [], framesToSlides: () => [] }, TrellisEdgelessGeom: { f2: String, union: () => null }, AFP: { get: () => null }, Hooks: { on: noop }, Layers: { add: noop }, Store: { on: noop, intercept: noop }, S: { settings: {}, ready: false }, whenReady: noop, actLayers: noop, bodyLayers: noop, entryLayers: () => noop, clone: o => JSON.parse(JSON.stringify(o)) });
  vm.runInContext('var Edgeless = { _: { M: TrellisEdgeless, on: {}, types: {}, tools: {}, toolbar: [], hooks: { resolve: [], normalize: [], drawUI: [], inspector: [], topbar: [], keys: [], menu: [], select: [], afterDraw: [], mounted: [], dblclick: [], paste: [], commit: [] } } };', ctx);
  vm.runInContext(read("js/core/html-tag.js"), ctx, { filename: "js/core/html-tag.js" }); // as Lazy.load does first: edgeless-inspector.js builds its markup with the html tag
  ORDER.forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  const R = vm.runInContext("Edgeless._", ctx);
  // the names the core exported before the split (other whiteboard files and tests use them)
  for (const k of ["draw", "drawSoon", "drawUI", "commit", "select", "onSelect", "add", "remove", "newId", "nextZ", "topZ", "geo", "box", "contentBox", "toWorld", "toScreen", "colour", "textSvg", "wrap", "textWidth", "FONTS",
    "dashArr", "rotAttr", "f2", "page", "ro", "setView", "fitBox", "fitAll", "zoomBy", "vw", "vh", "undoRedo", "copyData", "duplicate", "lsGet", "lsSet", "clone", "setStyle", "mount", "destroy", "MARK",
    "startEdit", "endEdit", "setTool", "svgSafe", "toSvg", "svgOf", "selected"]) assert.ok(k in R, "R." + k);
  assert.strictEqual(vm.runInContext("Edgeless.setMode", ctx), R.setMode);
  assert.strictEqual(typeof R.setMode, "function");
});

console.log(`edgeless-split.test.js: ${n} checks passed`);
