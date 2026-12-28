/* Start-up split of the projects, Plane and Taskwarrior areas (CONTRACT.md section 5 "Lazy groups": "planepages", "planeimport",
 * "gantt", and js/taskwarrior/tw-format.js in "importers"). Each lazily loaded file stays out of index.html, every ACT and BODY
 * it defines has a start-up stub that loads its group first, it uses no helper private to its start-up file's scope (ASP-06),
 * and the Node build of each module is still whole.
 * Ids ASP-xx. Run: node app/test/area-split.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const APP = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const html = read("index.html");
const startup = f => html.includes(`<script src="${f}"></script>`);
/** ACT names a file defines: ACT["x"] = …, and the keys of Object.assign(ACT, {…}) blocks (quoted keys at the line start). */
const actsOf = src => {
  const out = new Set();
  for (const m of src.matchAll(/ACT\["([^"]+)"\]\s*=/g)) out.add(m[1]);
  for (const block of src.split("Object.assign(ACT, {").slice(1)) for (const m of block.split("\n  });")[0].matchAll(/^\s+"([^"]+)":/gm)) out.add(m[1]);
  return [...out];
};
const bodiesOf = src => [...src.matchAll(/BODY\["([^"]+)"\]\s*=/g)].map(m => m[1]);
/** The names a start-up file stubs with Lazy.act(group, …) / Lazy.body(group, k) (literal lists, as written there). */
const stubsOf = (src, group) => {
  const acts = new Set(), bodies = new Set();
  for (const m of src.matchAll(new RegExp(`Lazy\\.act\\("${group}",([^;]+)\\);`, "g"))) for (const x of m[1].matchAll(/"([^"]+)"/g)) acts.add(x[1]);
  for (const m of src.matchAll(new RegExp(`\\[([^\\]]+)\\]\\.forEach\\(k => Lazy\\.body\\("${group}", k\\)\\)`, "g"))) for (const x of m[1].matchAll(/"([^"]+)"/g)) bodies.add(x[1]);
  return { acts, bodies };
};

ok("ASP-01 the lazily loaded files are not start-up scripts; their start-up parts are", () => {
  ["js/plane/plane-pages.js", "js/plane/types-pages.js", "js/plane/importers.js", "js/projects/project-gantt.js", "js/taskwarrior/tw-format.js"].forEach(f => assert.ok(!startup(f), f + " is loaded lazily"));
  ["js/plane/plane.js", "js/plane/types.js", "js/plane/pr-links.js", "js/projects/project-pages.js", "js/taskwarrior/taskwarrior.js"].forEach(f => assert.ok(startup(f), f + " loads at start-up"));
  assert.ok(html.indexOf('src="js/plane/pr-links.js"') > html.indexOf('src="js/plane/types.js"'), "pr-links.js keeps importers.js's old place (after types.js: project-settings section order)");
});

ok("ASP-02 each group names its files", () => {
  assert.match(read("js/plane/plane.js"), /Lazy\.group\("planepages", \{ files: \["js\/plane\/plane-pages\.js", "js\/plane\/types-pages\.js"[\],]/); // the two split-out files lead; later lazy-only files (milestones.js) may follow
  assert.match(read("js/plane/pr-links.js"), /Lazy\.group\("planeimport", \{ files: \["js\/plane\/importers\.js"\]/);
  assert.match(read("js/projects/project-pages.js"), /Lazy\.group\("gantt", \{ files: \["js\/projects\/project-gantt\.js"\]/);
  assert.match(read("js/io/import-ui.js"), /Lazy\.group\("importers", \{ files: \["js\/taskwarrior\/tw-format\.js", /);
});

ok("ASP-03 every ACT and BODY of a lazy file has a start-up stub (or a start-up handler of the same name)", () => {
  const check = (lazyFile, eagerFiles, group) => {
    const src = read(lazyFile), eager = eagerFiles.map(read).join("\n");
    const st = stubsOf(eager, group), eagerActs = new Set(actsOf(eager));
    const missingA = actsOf(src).filter(a => !st.acts.has(a) && !eagerActs.has(a));
    const missingB = bodiesOf(src).filter(b => !st.bodies.has(b));
    assert.deepStrictEqual(missingA, [], lazyFile + ": ACTs without a stub");
    assert.deepStrictEqual(missingB, [], lazyFile + ": BODYs without a stub");
    assert.ok(actsOf(src).length > 0 || bodiesOf(src).length > 0 || lazyFile.endsWith("importers.js"), lazyFile + " defines handlers");
  };
  check("js/plane/plane-pages.js", ["js/plane/plane.js"], "planepages");
  check("js/plane/types-pages.js", ["js/plane/types.js"], "planepages");
  check("js/plane/importers.js", ["js/plane/pr-links.js"], "planeimport");
});

ok("ASP-04 Node still sees the whole Taskwarrior module and the Plane importer's pure part", () => {
  const TWA = require("../js/taskwarrior/taskwarrior.js");
  ["parseIds", "readExport", "parseDate", "recurRule", "ruleText", "toPlan", "toExport", "uuidFor", "isTw", "compact", "local"].forEach(k => assert.strictEqual(typeof TWA[k], "function", "TWA." + k));
  assert.deepStrictEqual(TWA.parseIds("2-4"), [2, 3, 4]);
  assert.strictEqual(TWA.toPlan('[{"uuid":"a1","description":"t","status":"pending","entry":"20261101T100000Z"}]').tasks.length, 1);
  // the import plan reads the after-apply hook from the same object the browser part fills in
  TWA.hooks.afterApply = () => "hooked";
  assert.strictEqual(TWA.toPlan('[{"uuid":"a2","description":"u","status":"pending"}]').afterApply, "hooked");
  delete TWA.hooks.afterApply;
  const PLI = require("../js/plane/importers.js");
  ["detect", "parse", "defaultMapping", "buildPlan", "planLinks", "fetchPRs"].forEach(k => assert.strictEqual(typeof PLI[k], "function", "PLI." + k));
});

ok("ASP-05 start-up keeps what other start-up code calls synchronously", () => {
  const plane = read("js/plane/plane.js");
  assert.match(plane, /window\.openPalette = openPalette/, "the palette stays at start-up (js/settings/key-presets.js types into it at once)");
  assert.match(plane, /window\.planeProjectSettings = pid => \{/, "project settings open their dialog at once");
  assert.match(plane, /SWEEP_HOOKS\.push\(\(\) => sweepCycles\(\)\)/, "the cycle roll-over sweep stays at start-up");
  const pg = read("js/projects/project-pages.js");
  assert.match(pg, /function ganttApply\(/, "ProjectUI.ganttApply stays at start-up (js/projects/gantt-keys.js)");
  const tw = read("js/taskwarrior/taskwarrior.js");
  assert.match(tw, /ACT\["twa-export"\] = \(\) => lzSrc\("js\/taskwarrior\/tw-format\.js"\)/, "the Taskwarrior export loads its format first");
});

/** Code only: comments dropped, the text of string and template literals blanked (a template's ${…} parts kept). */
const codeOnly = src => {
  let out = "", i = 0; const tpl = []; // tpl: brace depth at each open ${ of a template
  const str = q => { i++; while (i < src.length && src[i] !== q) { if (src[i] === "\\") i++; i++; } i++; out += q + q; };
  const tmpl = () => { // from inside a template's text up to its end or the next ${
    while (i < src.length) {
      if (src[i] === "\\") { i += 2; continue; }
      if (src[i] === "`") { i++; out += "`"; return; }
      if (src[i] === "$" && src[i + 1] === "{") { i += 2; out += "${"; tpl.push(0); return; }
      i++;
    }
  };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") { i = src.indexOf("*/", i + 2) + 2; continue; }
    if (c === '"' || c === "'") { str(c); continue; }
    if (c === "`") { out += "`"; i++; tmpl(); continue; }
    if (tpl.length && c === "{") tpl[tpl.length - 1]++;
    if (tpl.length && c === "}") { if (tpl[tpl.length - 1] === 0) { tpl.pop(); out += "}"; i++; tmpl(); continue; } tpl[tpl.length - 1]--; }
    out += c; i++;
  }
  return out;
};
/** Names declared in a file's outer function scope (two-space indent): const / let lists and function declarations. */
const scopeNames = src => {
  const out = new Set();
  for (const m of codeOnly(src).matchAll(/^ {2}(?:const|let) ([^;\n]+)/gm)) for (const x of m[1].matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*=/g)) out.add(x[1]);
  for (const m of src.matchAll(/^ {2}(?:async )?function\*? ?([A-Za-z_$][\w$]*)/gm)) out.add(m[1]);
  return out;
};

ok("ASP-06 a lazy file uses no helper that only exists inside its start-up file's scope (it gets them from the hub object)", () => {
  const check = (lazyFile, eagerFile) => {
    const lazy = codeOnly(read(lazyFile)), own = new Set(), used = new Set();
    for (const m of lazy.matchAll(/\bfunction\*?\s+([A-Za-z_$][\w$]*)/g)) own.add(m[1]);
    for (const m of lazy.matchAll(/\b(?:const|let|var) ([^;\n]+)/g)) for (const x of m[1].matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*=/g)) own.add(x[1]);
    for (const m of lazy.matchAll(/(?:const|let)\s*\{([^}]*)\}\s*=/g)) for (const x of m[1].split(",")) own.add(x.split(":").pop().trim());
    for (const m of lazy.matchAll(/(?:\(([^()]*)\)|([A-Za-z_$][\w$]*))\s*=>|function\s*[\w$]*\s*\(([^()]*)\)/g)) for (const x of (m[1] || m[2] || m[3] || "").split(",")) own.add(x.split("=")[0].replace(/[{}[\].\s]/g, ""));
    for (const m of lazy.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\b(?!\s*:(?!:))/g)) used.add(m[1]);
    const missing = [...scopeNames(read(eagerFile))].filter(x => used.has(x) && !own.has(x) && !(x in globalThis));
    assert.deepStrictEqual(missing, [], `${lazyFile} uses names from ${eagerFile}'s scope`);
  };
  check("js/plane/plane-pages.js", "js/plane/plane.js");
  check("js/plane/types-pages.js", "js/plane/types.js");
  check("js/projects/project-gantt.js", "js/projects/project-pages.js");
  check("js/plane/importers.js", "js/plane/pr-links.js");
  // the check itself finds such a name (the PLB-71 regression: epicRow used V, PLT.typeList's owner, without getting it)
  const probe = codeOnly("x.map(t => `${V.stateIcon ? \"a\" : 'b'}`)");
  assert.ok(/\bV\b/.test(probe) && !/stateIcon \?\s*"a"/.test(probe), "string text is blanked, code inside ${} is kept");
});

console.log(`area-split.test.js: ${n} checks passed`);
