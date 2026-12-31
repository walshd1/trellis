/* Fuzz target "formula": js/projects/formula.js, the interpreter of formula properties (AFDB.formula.calc). Its text comes
 * from other devices and other members of a shared space. Inputs {kind: "text", text}, or {kind: "sum", text, want}: a random
 * arithmetic tree written out with only the brackets it needs, and its value worked out here on its own.
 * Properties: no exception and no hang; every error has a key that errorText() words; a value is null, a boolean, a text or a
 * finite number; the same formula gives the same answer again; a generated sum gives the value worked out here.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { kindTarget } = require("../lib/kinds.js");
const { assert } = require("../lib/check.js");

/** js/projects/formula.js run with stand-ins for the page's globals → AFDB.formula. */
function load() {
  const AFDB = { _h: { fieldsOf: () => [], projOf: () => null, fmtNum: String }, registerType() {}, pmExtras: [] };
  const say = (k, fb, v) => String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m));
  const ctx = vm.createContext({ AFDB, HtmlTag: { html: () => "" }, LXP: () => say, ACT: {}, S: { projects: {} }, addStyle() {}, today: () => "2026-11-15", console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../../../app/js/projects/formula.js"), "utf8"), ctx, { filename: path.join(__dirname, "../../../app/js/projects/formula.js") });
  return AFDB.formula;
}
const F = load();
const VALS = { cost: 6, name: "Tea", none: null, flag: true, start: "2026-11-01", big: 1e300, when: 1794999600000 };
const get = n => (Object.hasOwn(VALS, n.toLowerCase()) ? VALS[n.toLowerCase()] : undefined);

const PREC = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2 };
const DO = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => (b ? a / b : null), "%": (a, b) => (b ? a % b : null) };
/** A random sum: {text, value, prec}; a side is bracketed only where the reading order needs it. */
function sum(rng, depth) {
  if (depth <= 0 || rng.chance(0.25)) { const n = rng.int(50); return { text: String(n), value: n, prec: 9 }; }
  const op = rng.pick(Object.keys(PREC)), a = sum(rng, depth - 1), b = sum(rng, depth - 1), p = PREC[op];
  const l = a.prec < p ? `(${a.text})` : a.text, r = b.prec <= p ? `(${b.text})` : b.text, sp = rng.chance(0.5) ? " " : "";
  const v = a.value == null || b.value == null ? null : DO[op](a.value, b.value);
  return { text: l + sp + op + sp + r, value: v == null ? null : Math.round(v * 1e10) / 1e10, prec: p };
}

const texts = ["1 + 2 * 3", "({Cost} + 2) * 3 - 4 % 3", '{name} & " x" & 2', 'if({cost} > 5, "big", "small")', "round({cost} / 7, 2)", "min({cost}, 4, {none})", "days({start}, today())", "{flag} and not ({cost} = 6) or false",
  "len(upper({name}))", "empty({none})", "{big} * {big}", "-{cost} * -2", 'floor(-1.5) + ceil(1.2) + abs(-3)', "sum(1, 2, 3) >= 6", "{missing} + 1", '"a\\"b"', "days({when}, {start})", "((((1))))", "1 +", "nope(1)"];
module.exports = kindTarget({
  ci: 800,
  kinds: {
    text: { corpus: texts, run(text) {
      const r = F.calc(text, get), again = F.calc(text, get);
      assert(r && "value" in r && "error" in r, "calc gives {value, error}");
      if (r.error) assert(r.value === null && F.errorText(r.error), "an error is worded and has no value: " + r.error.key);
      assert(r.value === null || ["boolean", "string"].includes(typeof r.value) || Number.isFinite(r.value), "a value is a text, a yes or no or a finite number: " + String(r.value).slice(0, 40));
      assert(JSON.stringify(r) === JSON.stringify(again), "the same formula gives the same answer");
    } },
    sum: { corpus: [], run(text, x) { if (!("want" in x)) return; const r = F.calc(text, get); assert(!r.error && Object.is(r.value === 0 ? 0 : r.value, x.want === 0 ? 0 : x.want), `${text.slice(0, 200)} is ${x.want}, not ${r.value}`); } },
  },
  make(rng) { const s = sum(rng, 4); return { kind: "sum", text: s.text, want: s.value }; },
});
