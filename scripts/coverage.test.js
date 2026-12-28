#!/usr/bin/env node
/* Tests for scripts/coverage.js on small synthetic V8 coverage inputs: the code mask (comments, strings, templates,
 * regular expressions), range nesting (the innermost range decides a character's count), merging several processes,
 * line / branch / function counting, the vendored-copy alias and the ratchet comparison. Run: node scripts/coverage.test.js */
"use strict";
const assert = require("node:assert/strict");
const C = require("./coverage.js");

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };
const fn = (functionName, ranges, isBlockCoverage = true) => ({ functionName, isBlockCoverage, ranges: ranges.map(([startOffset, endOffset, count]) => ({ startOffset, endOffset, count })) });
const codeOf = src => { const m = C.codeMask(src); return [...src].filter((_, i) => m[i]).join(""); };

t("COV-01 code mask: comments and white space are not code; strings, templates and regexps are", () => {
  assert.equal(codeOf("a = 1; // note\n/* block\n */ b"), "a=1;b");
  assert.equal(codeOf('s = "// not a comment"; x'), 's="// not a comment";x');
  assert.equal(codeOf("r = /\\/\\/[/*]x/g; y"), "r=/\\/\\/[/*]x/g;y");
  assert.equal(codeOf("t = `a ${b /* c */} // d`; e"), "t=`a ${b} // d`;e");
  assert.equal(codeOf("t = `x${ {a: `y${z}`} }w`; q"), "t=`x${{a:`y${z}`}}w`;q");
  assert.equal(codeOf("a = b / c / d; // e"), "a=b/c/d;");
  assert.equal(codeOf("return /x/.test(s) // e"), "return/x/.test(s)");
});

t("COV-02 paint: inner ranges override outer counts, whatever the order V8 lists them in", () => {
  // function 0..20 ran 5 times; a block 5..15 inside it never ran; a block 8..10 inside that ran twice (nested again)
  const fns = [fn("f", [[0, 20, 5], [8, 10, 2], [5, 15, 0]])];
  assert.deepEqual([...C.paint(fns, 20)], [5, 5, 5, 5, 5, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 5, 5, 5, 5, 5]);
  // ranges of another function nest the same way (a function inside a block)
  const two = [fn("", [[0, 12, 1]]), fn("g", [[3, 9, 0]]), fn("", [[2, 10, 4]])];
  assert.deepEqual([...C.paint(two, 12)], [1, 1, 4, 0, 0, 0, 0, 0, 0, 4, 1, 1]);
  // ranges past the end are clipped
  assert.deepEqual([...C.paint([fn("", [[0, 99, 3]])], 3)], [3, 3, 3]);
});

const SRC = [
  "function f(x) {",     // 1
  "  if (x > 1) {",      // 2
  "    return 1;",       // 3
  "  } else {",          // 4
  "    return 2;",       // 5
  "  }",                 // 6: only a closer, not a code line
  "}",                   // 7
  "// a comment line",   // 8
  "function g() { return 3; }", // 9
  "",
].join("\n");
const off = s => SRC.indexOf(s);
const ELSE = [off("else {") + 5, off("  }\n}")];
const FN_F = [0, off("}\n// a") + 1], FN_G = [off("function g"), off("3; }") + 4];

const run1 = () => [fn("", [[0, SRC.length, 1]]), fn("f", [[...FN_F, 2], [...ELSE, 0]]), fn("g", [[...FN_G, 0]], false)];

t("COV-03 lines, branches and functions of one process", () => {
  const acc = C.createAcc(SRC); C.addScript(acc, run1());
  const s = C.fileStats(acc);
  // code lines: 1-5 and 9 ("  }" and "}" are only closers, line 8 only a comment); 5 (else arm) and 9 (g) never ran
  assert.deepEqual(s, { lines: 6, linesHit: 4, branches: 1, branchesHit: 0, functions: 2, functionsHit: 1, uncovered: "5,9" });
});

t("COV-04 merging processes: counts add up; a block one process did not report (same count as its parent) still counts", () => {
  const acc = C.createAcc(SRC); C.addScript(acc, run1());
  // second process: f ran once without its else block being reported (so the else arm ran as often as f did), g ran
  C.addScript(acc, [fn("", [[0, SRC.length, 1]]), fn("f", [[...FN_F, 1]]), fn("g", [[...FN_G, 1]])]);
  assert.deepEqual(C.fileStats(acc), { lines: 6, linesHit: 6, branches: 1, branchesHit: 1, functions: 2, functionsHit: 2, uncovered: "" });
  // a third process where the inner override is what matters: f ran, its else block ran 0 times -> still covered (union)
  C.addScript(acc, run1());
  assert.equal(C.fileStats(acc).branchesHit, 1);
  assert.equal(acc.counts[off("return 1")], 2 + 1 + 2);
});

t("COV-05 analyse: file URLs map to sources, vendored copies alias to the app file, unloaded files count as uncovered", () => {
  const sources = { "app/lib/x.js": SRC, "app/lib/never.js": "const a = 1;\n// c\nconst b = 2;\n", "server/src/s.js": "a();\n" };
  const entries = [
    { url: "file:///r/server/vendor/x.js", functions: run1() },
    { url: "file:///r/server/src/s.js", functions: [fn("", [[0, 5, 1]])] },
    { url: "node:internal/x", functions: [fn("", [[0, 5, 1]])] },
    { url: "file:///elsewhere/y.js", functions: [fn("", [[0, 5, 1]])] },
  ];
  const files = C.analyse(entries, { root: "/r", folders: ["app/lib", "server/src"], sources, alias: { "server/vendor/x.js": "app/lib/x.js" } });
  assert.equal(files["app/lib/x.js"].loaded, true); assert.equal(files["app/lib/x.js"].linesHit, 4);
  assert.deepEqual(files["app/lib/never.js"], { loaded: false, lines: 2, linesHit: 0, branches: 0, branchesHit: 0, functions: 0, functionsHit: 0, uncovered: "1,3" });
  assert.equal(files["server/src/s.js"].linesHit, 1);
  const sum = C.summarise(files, ["app/lib", "server/src"]);
  assert.equal(sum.folders["app/lib"].lines, 8); assert.equal(sum.folders["app/lib"].linesHit, 4); assert.equal(sum.folders["app/lib"].pctLines, 50);
  assert.equal(sum.folders["app/lib"].loaded, 1); assert.equal(sum.folders["app/lib"].files, 2);
  assert.equal(sum.total.lines, 9); assert.equal(sum.total.pctLines, 55.56); assert.equal(sum.folders["server/src"].pctBranches, 100);
  // a copy with a header line: its offsets move back by the header's length onto the original
  const HEAD = "/* copied */\n";
  const shiftRun = run1().map(f => Object.assign({}, f, { ranges: f.ranges.map(r => ({ startOffset: r.startOffset + HEAD.length, endOffset: r.endOffset + HEAD.length, count: r.count })) }));
  const viaCopy = C.analyse([{ url: "file:///r/server/vendor/x.js", functions: shiftRun }], { root: "/r", folders: ["app/lib"], sources: { "app/lib/x.js": SRC }, alias: { "server/vendor/x.js": { to: "app/lib/x.js", shift: HEAD.length } } });
  const direct = C.analyse([{ url: "file:///r/app/lib/x.js", functions: run1() }], { root: "/r", folders: ["app/lib"], sources: { "app/lib/x.js": SRC } });
  assert.deepEqual(viaCopy, direct);
  const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-cov-vendor-"));
  try {
    for (const d of ["app/lib", "server/vendor", "server/scripts"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "server/scripts/vendor.js"), 'module.exports = { FILES: [{ from: "lib/a.js", to: "a.js" }, { from: "lib/b.js", to: "b.js" }], OPTIONAL: [{ from: "lib/gone.js", to: "gone.js" }] };\n');
    fs.writeFileSync(path.join(root, "app/lib/a.js"), "x();\n"); fs.writeFileSync(path.join(root, "server/vendor/a.js"), HEAD + "x();\n");
    fs.writeFileSync(path.join(root, "app/lib/b.js"), "y();\n"); fs.writeFileSync(path.join(root, "server/vendor/b.js"), HEAD + "y(); // edited\n");
    assert.deepEqual(C.vendorMap(root), { "server/vendor/a.js": { to: "app/lib/a.js", shift: HEAD.length } }, "an edited copy is not the app file");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

t("COV-06 the ratchet: a fall within the tolerance passes, a bigger one fails, a rise is reported", () => {
  const sum = { folders: { a: { pctLines: 80, pctBranches: 70 }, b: { pctLines: 50.6, pctBranches: 40 } } };
  const base = { folders: { a: { lines: 80.4, branches: 69 }, b: { lines: 51.2, branches: 40 }, gone: { lines: 1, branches: 1 } } };
  const { fell, rose } = C.compare(sum, base, 0.5);
  assert.deepEqual(fell.map(s => s.split(":")[0] + ":" + s.split(" ")[1]), ["b:lines", "gone:no"]);
  assert.deepEqual(rose, ["a: branches 69% -> 70%"]);
  assert.equal(C.lineRanges([1, 2, 3, 5, 7, 8]), "1-3,5,7-8");
});

t("COV-08 per-file floors: a file named in the baseline fails on its own fall, even when its folder holds", () => {
  const sum = { folders: { app: { pctLines: 90, pctBranches: 90 } } };
  const files = { "app/x.js": { lines: 100, linesHit: 60, branches: 10, branchesHit: 9, functions: 4, functionsHit: 4 }, "app/y.js": { lines: 10, linesHit: 10, branches: 0, branchesHit: 0, functions: 1, functionsHit: 1 } };
  const base = { folders: { app: { lines: 90, branches: 90 } }, files: { "app/x.js": { lines: 70, branches: 85 }, "app/y.js": { lines: 99, branches: 100 }, "app/gone.js": { lines: 1, branches: 1 } } };
  const { fell, rose } = C.compare(sum, base, 0.5, files);
  assert.deepEqual(fell.map(s => s.split(":")[0] + ":" + s.split(" ")[1]), ["app/x.js:lines", "app/gone.js:no"]);
  assert.deepEqual(rose, ["app/x.js: branches 85% -> 90%", "app/y.js: lines 99% -> 100%"]);
  assert.deepEqual(C.filePct(files["app/y.js"]), { pctLines: 100, pctBranches: 100, pctFunctions: 100 }, "no branches counts as 100%");
  assert.deepEqual(C.compare(sum, { folders: base.folders }, 0.5).fell, [], "no files listed: the folders alone");
});

t("COV-10 the function share is checked too, where the baseline records it (TST-15)", () => {
  const sum = { folders: { a: { pctLines: 80, pctBranches: 70, pctFunctions: 60 }, b: { pctLines: 80, pctBranches: 70, pctFunctions: 90 } } };
  const base = { folders: { a: { lines: 80, branches: 70, functions: 61 }, b: { lines: 80, branches: 70 } } };
  const { fell, rose } = C.compare(sum, base, 0.5);
  assert.deepEqual(fell, ["a: functions 60% < 61% (more than 0.5 points below the baseline)"]);
  assert.deepEqual(rose, [], "no functions in b's baseline: not compared");
});

t("COV-07 a failed suite's report names the failed tests, wherever they are in the output", () => {
  const filler = Array.from({ length: 500 }, (_, i) => `ok ${i + 3} - fine ${i}`).join("\n");
  const tap = `ok 1 - first\n    not ok 2 - the changes feed answers\n      ---\n      error: 'expected 2, got 1'\n      ...\n${filler}\n# fail 1`;
  const f = C.failedTests(tap, 3);
  assert.match(f, /not ok 2 - the changes feed answers/); assert.match(f, /expected 2, got 1/); assert.doesNotMatch(f, /fine 400/);
  assert.equal(C.failedTests("ok 1 - a\n# pass 1"), "");
  assert.equal(C.failedTests(Array.from({ length: 30 }, (_, i) => `not ok ${i + 1} - t`).join("\n"), 0, 10).split("\n").length, 10);
});

t("COV-09 a hung server test is named before the CI job's limit stops the coverage run", () => {
  const ci = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", ".github", "workflows", "ci.yml"), "utf8");
  const m = /name: Coverage \(ratchet\)[\s\S]*?timeout-minutes: (\d+)/.exec(ci);
  assert.ok(m, "ci.yml has the Coverage (ratchet) job with a timeout");
  const jobMs = Number(m[1]) * 60000;
  assert.ok(C.TEST_TIMEOUT_MS < C.SERVER_SUITE_MS, "one test's limit is below the suite's");
  // the suite stops with time left for the unit tests' report and the summary
  assert.ok(C.SERVER_SUITE_MS <= jobMs - 5 * 60000, `the server suite stops (${C.SERVER_SUITE_MS} ms) at least 5 minutes before the job's limit (${jobMs} ms)`);
});

t("COV-11 a third-party library joined from npm packages is not measured; the code written here is", () => {
  const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
  const list = C.listSources();
  assert.ok(list.includes("app/lib/kdf.js") && list.includes("app/lib/sync-merge.js"), "the app's own lib files are measured");
  assert.ok(!list.includes("app/lib/hpke.js"), "the HPKE packages' bundle is its own project's to test");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cov11-"));
  try {
    fs.mkdirSync(path.join(root, "app/lib"), { recursive: true });
    fs.writeFileSync(path.join(root, "app/lib/theirs.js"), "/* A library. GENERATED by scripts/lib-bundle.js: do not edit. The npm packages\n * x 1.0.0 */\nvar X = 1;\n");
    fs.writeFileSync(path.join(root, "app/lib/ours.js"), "/* Ours. It mentions GENERATED by scripts/esm-lib.js and npm packages. */\nvar Y = 1;\n");
    assert.deepEqual(C.listSources(root, ["app/lib"]), ["app/lib/ours.js"]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

console.log(`coverage.test.js: ${n} checks passed`);
