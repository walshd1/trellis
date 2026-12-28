#!/usr/bin/env node
/* Tests for the type-check ratchet in scripts/typecheck.js (fixtures only: tsc is not run). Run: node scripts/typecheck.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const T = require("./typecheck.js");

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };
const ROOT = path.join(os.tmpdir(), "tc-fixture-root");

const OUT = [
  "app/js/a.js(3,7): error TS2339: Property 'x' does not exist on type 'Foo'.",
  "app/js/a.js(9,1): error TS2554: Expected 1 arguments, but got 0.",
  "app/js/b.js(1,2): error TS2322: Type 'string' is not assignable to type 'number'.",
  "  Type 'string' is not assignable to type 'number'.", // continuation line: not an error of its own
  "app/lib/c.js(10,4): error TS7006: Parameter 'q' implicitly has an 'any' type.",
  "error TS5083: Cannot read file 'app/tsconfig.base.json'.",
  "",
].join("\n");

t("parseTsc reads file, position, code and message; skips continuation lines; keeps errors outside a file", () => {
  const errs = T.parseTsc(OUT, ROOT, ROOT);
  assert.equal(errs.length, 5);
  assert.deepEqual(errs[0], { file: "app/js/a.js", line: 3, col: 7, code: "TS2339", msg: "Property 'x' does not exist on type 'Foo'." });
  assert.equal(errs[3].file, "app/lib/c.js");
  assert.deepEqual(errs[4], { file: "", line: 0, col: 0, code: "TS5083", msg: "Cannot read file 'app/tsconfig.base.json'." });
});

t("parseTsc makes paths relative to the repo root when tsc ran elsewhere", () => {
  const errs = T.parseTsc("x.js(1,1): error TS1: m", path.join(ROOT, "app"), ROOT);
  assert.equal(errs[0].file, "app/x.js");
});

t("countByFile counts per file, keys sorted", () => {
  const c = T.countByFile(T.parseTsc(OUT, ROOT, ROOT).filter(e => e.file));
  assert.deepEqual(c, { "app/js/a.js": 2, "app/js/b.js": 1, "app/lib/c.js": 1 });
  assert.deepEqual(Object.keys(c), ["app/js/a.js", "app/js/b.js", "app/lib/c.js"]);
});

t("compare: at or under the baseline passes and counts what was fixed", () => {
  const r = T.compare({ "a.js": 3, "b.js": 2, "gone.js": 4 }, { "a.js": 3, "b.js": 1 });
  assert.deepEqual(r.over, []);
  assert.equal(r.fixed, 1 + 4);
  assert.equal(r.total, 4);
  assert.equal(r.baseTotal, 9);
});

t("compare: a file above its count, or a file the baseline doesn't list, is over", () => {
  const r = T.compare({ "a.js": 3 }, { "a.js": 4, "new.js": 1 });
  assert.deepEqual(r.over, [{ file: "a.js", base: 3, now: 4 }, { file: "new.js", base: 0, now: 1 }]);
  assert.equal(r.fixed, 0);
});

t("compare: errors moving between files still fail (per-file, not a total)", () => {
  const r = T.compare({ "a.js": 2, "b.js": 2 }, { "a.js": 3, "b.js": 1 });
  assert.equal(r.total, r.baseTotal);
  assert.deepEqual(r.over, [{ file: "a.js", base: 2, now: 3 }]);
});

t("updateBaseline lowers counts and drops clean files", () => {
  const b = T.updateBaseline({ "a.js": 3, "b.js": 2 }, { "a.js": 1 });
  assert.deepEqual(b.files, { "a.js": 1 });
  assert.equal(b.total, 1);
  assert.equal(b.note, T.NOTE);
});

t("updateBaseline refuses to raise a count or add a file without allowIncrease", () => {
  assert.throws(() => T.updateBaseline({ "a.js": 1 }, { "a.js": 2 }), e => e.code === "INCREASE" && e.over[0].file === "a.js");
  assert.throws(() => T.updateBaseline({}, { "n.js": 1 }), e => e.code === "INCREASE" && e.over[0].base === 0);
  const b = T.updateBaseline({ "a.js": 1 }, { "a.js": 2, "n.js": 1 }, { allowIncrease: true });
  assert.deepEqual(b.files, { "a.js": 2, "n.js": 1 });
  assert.equal(b.total, 3);
});

t("strictOnly keeps the strictFiles' errors (paths relative to the config) and errors outside a file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tc-strict-"));
  try {
    fs.mkdirSync(path.join(dir, "app"));
    fs.writeFileSync(path.join(dir, "app/tsconfig.strict.json"), JSON.stringify({ strictFiles: ["js/core/store.js"] }));
    const errs = [{ file: "app/js/core/store.js" }, { file: "app/js/core/core.js" }, { file: "" }];
    assert.deepEqual(T.strictOnly("app/tsconfig.strict.json", errs, dir), [{ file: "app/js/core/store.js" }, { file: "" }]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

t("the tiers: the ratchet covers the check and worker configs, the strict config has strictFiles, the lib/ sources count whole", () => {
  const root = path.join(__dirname, "..");
  assert.deepEqual(T.TIERS.filter(x => x.ratchet).map(x => x.config), ["app/tsconfig.check.json", "app/tsconfig.worker.json"]);
  assert.deepEqual(T.TIERS.filter(x => x.whole).map(x => x.config), ["app/src/tsconfig.json"]);
  for (const t of T.TIERS) assert.ok(fs.existsSync(path.join(root, t.config)), t.config);
  const strict = T.TIERS.find(x => !x.ratchet && !x.whole);
  const cfg = JSON.parse(fs.readFileSync(path.join(root, strict.config), "utf8"));
  assert.ok(Array.isArray(cfg.strictFiles) && cfg.strictFiles.length > 0);
  for (const f of cfg.strictFiles) assert.ok(fs.existsSync(path.join(root, "app", f)), f);
  const base = JSON.parse(fs.readFileSync(path.join(root, "app/types/tsc-baseline.json"), "utf8"));
  assert.equal(base.total, Object.values(base.files).reduce((a, b) => a + b, 0), "baseline total = sum of its files");
  for (const f of cfg.strictFiles) assert.ok(!base.files["app/" + f], `${f} is in the strict tier, so it has no ratchet entry`);
});

console.log(`typecheck.test.js: ${n} checks passed`);
