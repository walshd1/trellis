#!/usr/bin/env node
/* Tests for scripts/mutate.js: the tokenizer (strings, comments, templates and regular expressions are never mutated),
 * every mutation operator, file order and ids, compiling checks, --lines / --seed / --max selection, and one end-to-end
 * run over a tiny module in a temporary tree (killed, survived, timed out). Run: node scripts/mutate.test.js */
"use strict";
const assert = require("node:assert/strict");
const M = require("./mutate.js");

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };
const ops = src => M.generate(src).map(m => `${m.op}:${m.from.trim()}->${m.to}`);

t("MUT-01 tokenize: comments skipped; strings, templates and regexps are single tokens", () => {
  const tk = M.tokenize("a < b; // c < d\n/* e < f */ s = 'g < h'; r = /i<j/g; t = `k < ${l < m} n`;");
  assert.deepEqual(tk.filter(x => x.t === "p" && x.v === "<").length, 2, "only the two real < operators");
  assert.deepEqual(tk.filter(x => x.t === "s").map(x => x.v), ["'g < h'"]);
  assert.deepEqual(tk.filter(x => x.t === "r").map(x => x.v), ["/i<j/g"]);
  assert.deepEqual(tk.filter(x => x.t === "x").map(x => x.v), ["`k < ${", "} n`"]);
  assert.deepEqual(M.tokenize("x = a / b / c").filter(x => x.t === "r"), [], "division, not a regexp");
  assert.deepEqual(M.tokenize("return /a/.test(s)").filter(x => x.t === "r").map(x => x.v), ["/a/"]);
  assert.deepEqual(M.tokenize("a >>>= b === c").filter(x => x.t === "p").map(x => x.v), [">>>=", "==="]);
});

t("MUT-02 operators: comparisons, equality, logic, boundaries, booleans", () => {
  assert.deepEqual(ops("a < b; a <= b; a > b; a >= b;"), ["cmp:<-><=", "cmp:<=-><", "cmp:>->>=", "cmp:>=->>"]);
  assert.deepEqual(ops("a === b; a !== b; a == b; a != b;"), ["eq:===->!==", "eq:!==->===", "eq:==->!=", "eq:!=->=="]);
  assert.deepEqual(ops("x = a && b || c;"), ["logic:&&->||", "logic:||->&&"]);
  assert.deepEqual(ops("x = n + 1; y = n - 1; z = -1; w = f(n) + 1; v = n + 10;"), ["bound:+->-", "bound:-->+", "bound:+->-"], "binary +/- 1 only");
  assert.deepEqual(ops("x = true; y = false; z = o.true;"), ["bool:true->false", "bool:false->true"]);
  assert.deepEqual(ops("a = b >> c; d = e => f; g = h ?? i;"), [], "shifts, arrows and ?? are left alone");
});

t("MUT-03 statements: negated if, removed guard, dropped return value, emptied body", () => {
  assert.deepEqual(ops("function f(x) { if (x) return 1; return 2; }"), [
    "body:if (x) return 1; return 2;->", "guard:if (x) return 1;->;", "negate:x->!(x)", "return:1->", "return:2->"]);
  assert.deepEqual(ops("if (a) { return b(c); }").filter(s => s.startsWith("guard")), ["guard:if (a) { return b(c); }->;"]);
  assert.deepEqual(ops("if (a) return; else b();").filter(s => s.startsWith("guard")), [], "an if with an else is not a plain guard");
  assert.deepEqual(ops("function g() { return; }").filter(s => s.startsWith("return")), [], "nothing to drop");
  assert.deepEqual(ops("function h() {}"), [], "an empty body stays");
  assert.deepEqual(ops("const f = () => { return a\n  ? b : c; }").filter(s => s.startsWith("return")), ["return:a\n  ? b : c->"], "a return over two lines");
  assert.deepEqual(ops("function k() { return x\n}").filter(s => s.startsWith("return")), ["return:x->"]);
});

t("MUT-04 every mutant applies, has a position and a stable id, in file order", () => {
  const src = "\"use strict\";\nfunction f(a, b) {\n  if (a < b) return a + 1;\n  return a === b && true;\n}\nmodule.exports = f;\n";
  const ms = M.generate(src);
  assert.deepEqual(ms.map(m => m.id), ms.map((_, i) => i + 1));
  assert.deepEqual(ms.map(m => m.s), ms.map(m => m.s).slice().sort((x, y) => x - y));
  const lt = ms.find(m => m.op === "cmp"); assert.equal(lt.line, 3); assert.equal(lt.col, 9);
  for (const m of ms) { const out = M.apply(src, m); assert.notEqual(out, src); assert.ok(M.compiles(out), `${m.op} compiles`); }
  assert.equal(M.apply(src, lt).split("\n")[2], "  if (a <= b) return a + 1;");
  assert.equal(M.compiles("function ( {"), false);
  assert.deepEqual(M.generate(src), ms, "deterministic");
});

t("MUT-05 select: lines, a seeded shuffle (same seed, same order), max", () => {
  const src = Array.from({ length: 20 }, (_, i) => `x${i} = a < b;`).join("\n");
  const ms = M.generate(src);
  assert.deepEqual(M.parseLines("3-5,9"), [[3, 5], [9, 9]]);
  assert.deepEqual(M.select(ms, { lines: "3-5,9" }).map(m => m.line), [3, 4, 5, 9]);
  assert.deepEqual(M.select(ms, { max: 2 }).map(m => m.line), [1, 2]);
  const a = M.select(ms, { seed: 7 }).map(m => m.id), b = M.select(ms, { seed: 7 }).map(m => m.id), c = M.select(ms, { seed: 8 }).map(m => m.id);
  assert.deepEqual(a, b); assert.notDeepEqual(a, ms.map(m => m.id)); assert.notDeepEqual(a, c);
  assert.deepEqual(a.slice().sort((x, y) => x - y), ms.map(m => m.id), "a permutation");
  assert.deepEqual(M.select(ms, { seed: 7, max: 3 }).map(m => m.id), a.slice(0, 3));
});

t("MUT-06 presets name existing files and marked regions (no bare line numbers); vendored copies are found", () => {
  const fs = require("node:fs"); const path = require("node:path");
  for (const [k, p] of Object.entries(M.PRESETS)) {
    assert.ok(fs.existsSync(path.join(__dirname, "..", p.file)), k);
    assert.ok(!p.lines, `${k}: select by a marked region (mutate:begin / mutate:end), not by line numbers that drift`);
    if (p.region) assert.ok(M.regionLines(fs.readFileSync(path.join(__dirname, "..", p.file), "utf8"), p.region).length, k);
  }
  // a marked region follows the code: a line added above it selects the same mutants; a broken marker pair throws
  const body = "// mutate:begin r\nx = a < b;\n  // mutate:end r\ny = c < d;\n";
  const pick = src => M.select(M.generate(src), { lines: M.regionLines(src, "r") }).map(m => m.from + "@" + m.line);
  assert.deepEqual(pick(body), ["<@2"]);
  assert.deepEqual(pick("z = 1;\n" + body), ["<@3"], "same mutant, moved down one line");
  assert.throws(() => M.regionLines("x = 1;\n", "r"), /no "\/\/ mutate:begin r"/);
  assert.throws(() => M.regionLines("// mutate:begin r\nx = 1;\n", "r"), /has no end/);
  assert.throws(() => M.regionLines("x = 1;\n// mutate:end r\n", "r"), /without a begin/);
  assert.throws(() => M.regionLines("// mutate:begin r\n// mutate:begin r\n// mutate:end r\n", "r"), /inside the region/);
  assert.deepEqual(M.regionLines("// mutate:begin other\nx;\n// mutate:end other\n// mutate:begin r\ny;\n// mutate:end r\n", "r"), [[5, 5]], "only its own name");
  const root = path.join(__dirname, ".."), sm = "app/lib/sync-merge.js";
  assert.deepEqual(M.copiesOf(root, sm, fs.readFileSync(path.join(root, sm), "utf8")).map(c => c.path), ["server/vendor/sync-merge.js"], "a mutant reaches the vendored copy too");
  assert.deepEqual(M.copiesOf(root, "app/lib/hlc.js", fs.readFileSync(path.join(root, "app/lib/hlc.js"), "utf8")), [], "hlc.js is not vendored");
});

t("MUT-08 a preset's floor (min): a full run below it is reported; a sampled or narrowed run never is; the A7 presets have one", () => {
  const r = [{ preset: "enc-sync", score: M.PRESETS["enc-sync"].min - 0.1 }, { preset: "hlc", score: 1 }, { preset: "trusted-fetch", score: 100 }];
  assert.deepEqual(M.belowFloor(r).map(x => x.preset), ["enc-sync"], "only a preset with a floor, below it");
  assert.deepEqual(M.belowFloor(r, { max: 50 }), []); assert.deepEqual(M.belowFloor(r, { lines: "1-9" }), []); assert.deepEqual(M.belowFloor(r, { region: "x" }), []);
  for (const [k, p] of Object.entries(M.PRESETS)) if (p.min !== undefined) assert.ok(typeof p.min === "number" && p.min > 0 && p.min <= 100, k);
  for (const k of ["enc-sync", "trusted-fetch"]) assert.equal(typeof M.PRESETS[k].min, "number", k + " has a floor");
});

(async () => {
  // MUT-07 end to end on a module of its own (a temporary root): killed, survived and timed-out mutants, the score, and
  // the module itself left as it was
  const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mutate-root-"));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mutate-test-"));
  const SRC = "module.exports = (a, b) => { if (a === 99) { while (true) {} } return a < b ? \"lt\" : \"ge\"; };\n";
  try {
    fs.writeFileSync(path.join(root, "m.js"), SRC);
    fs.writeFileSync(path.join(root, "check.js"), "const f = require('./m.js'); if (f(1, 2) !== 'lt' || f(2, 1) !== 'ge') process.exit(1);\n");
    const r = await M.mutateFile({ file: "m.js", test: "node check.js", timeout: 1500, log: () => {}, base, root, copy: ["m.js", "check.js"] });
    const by = st => r.results.filter(x => x.status === st).map(x => `${x.op}:${x.from.trim()}`);
    assert.deepEqual(by("killed"), ["return:a < b ? \"lt\" : \"ge\""]);
    assert.deepEqual(by("timeout"), ["negate:a === 99", "eq:==="], "a === 99 inverted: the loop runs for every call");
    assert.deepEqual(by("survived"), ["bool:true", "cmp:<"], "while (false) is never reached; a < b vs a <= b: no test at a === b");
    assert.equal(r.run, 5); assert.equal(r.score, 60);
    assert.equal(fs.readFileSync(path.join(root, "m.js"), "utf8"), SRC, "the source tree is never written");
    assert.deepEqual(fs.readdirSync(base), [], "the worker trees are removed");
  } finally {
    fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(base, { recursive: true, force: true });
  }
  n++;
  console.log(`mutate.test.js: ${n} checks passed`);
})().catch(e => { console.error("FAIL MUT-07", e); process.exit(1); });
