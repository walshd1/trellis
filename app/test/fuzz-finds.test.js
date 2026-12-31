/* What fuzzing the readers of outside text found, kept as fixed cases (docs/testing-fuzz.md "When it finds something"): formulas,
 * citations, CSL styles, search highlights, date words, durations, agenda outlines and map links. The inputs that hung are
 * built here, as a fixture of them would be large; each must finish well within the time given. Ids FZF-01 to FZF-10.
 * Node only. Run: node app/test/fuzz-finds.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
globalThis.Recur = require("../js/core/recur.js");
const { QuickAdd, Filter } = require("../js/core/parse.js");
const { SearchQuery: Q } = require("../js/notes/search-query.js");
const { Citations: C } = require("../js/notes/citations-core.js");
const Csl = require("../js/notes/csl.js");
const Obj = require("../lib/objmodel.js");
const Agenda = require("../js/review/agenda-core.js");
const Places = require("../js/projects/places.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
/** fn() must finish within ms (the broken versions took from seconds to minutes). */
const within = (ms, what, fn) => { const t = performance.now(), r = fn(), d = performance.now() - t; assert.ok(d < ms, `${what} took ${Math.round(d)} ms`); return r; };

/** AFDB.formula over the given formula properties of one project. */
function formulas(fields) {
  const AFDB = { _h: { fieldsOf: () => fields, projOf: () => ({}), fmtNum: String }, registerType() {}, pmExtras: [] };
  const file = path.join(__dirname, "../js/projects/formula.js");
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { AFDB, HtmlTag: { html() {} }, LXP: () => (k, fb) => fb, ACT: {}, S: { projects: {} }, addStyle() {}, today: () => "2026-11-15" }, { filename: file });
  return AFDB.formula;
}
const calc = (F, s) => { const r = F.calc(s, k => (k === "big" ? 1e300 : undefined)); return [r.value, r.error && r.error.key]; };

ok("FZF-01 a formula nested too deep or too long is an error with words, never an exception; ordinary nesting works", () => {
  const F = formulas([]);
  for (const s of ["(".repeat(999) + "1" + ")".repeat(999), "-".repeat(1e5) + "1", "1+".repeat(5e4) + "1"]) { assert.deepStrictEqual(calc(F, s), [null, "syntax"]); assert.ok(F.errorText(F.calc(s, () => 0).error)); }
  assert.deepStrictEqual(calc(F, "(".repeat(60) + "7" + ")".repeat(60)), [7, null]);
  assert.deepStrictEqual(calc(F, "1+".repeat(700) + "1"), [701, null]);
});
ok("FZF-02 formulas that each read the one before twice are worked out once each; a number too large is no value; a built-in name is no property", () => {
  const fx = (i, formula) => ({ id: "f" + i, name: "f" + i, type: "formula", formula });
  const fields = [fx(0, "1"), ...Array.from({ length: 40 }, (_, i) => fx(i + 1, `{f${i}} + {f${i}}`))];
  assert.strictEqual(within(1000, "a chain of 40 formulas", () => formulas(fields).value({}, fields[40])), 2 ** 40);
  const text = [fx(0, '"ab"'), ...Array.from({ length: 40 }, (_, i) => fx(i + 1, `{f${i}} & {f${i}}`))];
  assert.strictEqual(within(1000, "a chain of 40 joins", () => formulas(text).value({}, text[40])).length, 10000);
  const loop = [fx(0, "{f1} + 1"), fx(1, "{f0} + 1")]; assert.strictEqual(formulas(loop).value({}, loop[0]), null, "a loop still ends as an error");
  assert.deepStrictEqual(calc(formulas([]), "{big} * {big}"), [null, null]);
  assert.strictEqual((c => c.registered.value({}, { id: "x", formula: "{constructor}" }))({ registered: formulas([]) }), null);
});
ok("FZF-03 a long BibTeX author list, and macros made of themselves, are read in time; names and macros read as before", () => {
  const r = within(1500, "a long author", () => C.parseAny("@book{a, title={T}, author={" + "x".repeat(150000) + " and B C}}")); assert.strictEqual(r[0].author.length, 2);
  within(1500, "blanks in an author", () => C.parseAny("@book{a, author={A" + " ".repeat(100000) + "B}}"));
  const bomb = '@string{a = "0123456789"}\n' + "@string{a = a # a}\n".repeat(40) + "@book{b, title = a, year = 2020}";
  assert.ok(within(1500, "doubled macros", () => C.parseBibtex(bomb))[0].fields.title.length <= 1000);
  const [b] = C.parseAny('@string{jn = "Journal"}\n@article{k, author = {von der A, B and {The and Group} and others and Ann  Lee}, journal = jn # " X", month = mar, year = 2020, note = constructor}');
  assert.deepStrictEqual(b.author, [{ family: "von der A", given: "B" }, { literal: "The and Group" }, { family: "Lee", given: "Ann" }]);
  assert.strictEqual(b["container-title"], "Journal X"); assert.deepStrictEqual(b.issued["date-parts"], [[2020, 3]]);
  assert.strictEqual(C.parseBibtex("@misc{k, note = constructor}")[0].fields.note, "constructor");
});
ok("FZF-04 a note of one long run of @, [[ or & is scanned in time; links and citations are found as before", () => {
  const all = () => true;
  for (const s of ["[" + "@a".repeat(50000), "[[a".repeat(50000), "@x" + "&".repeat(65000) + "y &", "[-@x" + "&".repeat(65000)]) within(1500, JSON.stringify(s.slice(0, 8)), () => C.findCitations(s, all));
  assert.deepStrictEqual(C.findCitations("[[a @no]] [[b [[@in]] [see @k, p. 5; -@w] @k: [@z](u) @k.", all).map(c => c.raw), ["[see @k, p. 5; -@w]", "@k", "@k"]);
});
ok("FZF-05 a built-in name such as @constructor is no reference, whichever style is in use", () => {
  const lib = { k: { id: "k", type: "book", title: "T", author: [{ family: "A" }], issued: { "date-parts": [[2020]] } } };
  assert.strictEqual(C.renderText("@constructor and @k", lib, "chicago"), "@constructor and A (2020)");
  assert.deepStrictEqual(C.cluster([{ key: "constructor" }], lib, "chicago").missing, ["constructor"]);
  const st = Csl.compile(Csl.BUILTIN.harvard); assert.deepStrictEqual(st.cluster([{ key: "constructor" }], lib, false, { order: ["constructor", "k"], lib }).missing, ["constructor"]);
});
ok("FZF-06 a CSL file with an impossible character code, no bibliography layout, very deep nesting or long blanks", () => {
  const st = (b, t = "") => `<style><info><title>x&#99999999;&#x41;${t}</title></info><citation><layout><text variable="title"/></layout></citation>${b}</style>`;
  const lib = { k: { id: "k", type: "book", title: "T" } }, c = Csl.compile(st("<bibliography></bibliography>"));
  assert.strictEqual(c.title, "x&#99999999;A"); assert.strictEqual(c.bibliography(["k"], lib)[0].text, "T");
  assert.throws(() => Csl.compile("<b>".repeat(50000) + st("")), /not a CSL style/);
  const loc = `<locale xml:lang="de"><terms><term name="and">u${" ".repeat(100000)}d</term></terms></locale>`, two = { k: Object.assign({ author: [{ family: "A" }, { family: "B" }] }, lib.k) };
  within(1500, "a term with long blanks", () => Csl.compile(Csl.BUILTIN.harvard, "h", { locale: loc }).bibliography(["k"], two));
});
ok("FZF-07 search marks stay on their word after a capital dotted İ", () => {
  const hl = Q.compile("word").hl; assert.deepStrictEqual(Q.ranges("İİ a word", hl), [[5, 9]]); assert.match(Q.mark("İstanbul word", hl), />word<\/mark>$/);
});
ok("FZF-08 a date or duration too large to be one is not read; built-in names are no unit", () => {
  const now = new Date(2026, 10, 15, 10, 0);
  for (const s of ["99999999d", "9999-12-31+1d", "now-9999y", "99999999999999999h"]) assert.strictEqual(QuickAdd.twDate(s, now, {}), null, s);
  assert.strictEqual(QuickAdd.twDate("9999-12-30+1d", now, {}), "9999-12-31"); assert.ok(Array.isArray(Filter.compile("due.before:99999999d", { now, projects: [], areas: [] }).errors));
  for (const s of ["0constructor", "1valueOf", "9".repeat(400)]) assert.strictEqual(Obj.parseDuration(s), null, s.slice(0, 20));
  assert.deepStrictEqual(["1h30m", "1w 2d", "90"].map(Obj.parseDuration), [90, 12960, 90]);
});
ok("FZF-09 an agenda outline written out reads the same again", () => {
  for (const s of ["Topics\n- a\r- b\u2028- c", "x".repeat(199) + " y\n- " + "z".repeat(499) + " z"]) { const f = Agenda.formatOutline(Agenda.parseOutline(s)); assert.strictEqual(Agenda.formatOutline(Agenda.parseOutline(f)), f); }
  assert.deepStrictEqual(Agenda.parseOutline("Topics\n- a\r- b\u2028- c"), [{ title: "Topics", items: ["a", "b", "c"] }]);
});
ok("FZF-10 a map link with a stray % is no position instead of an exception", () => {
  assert.strictEqual(Places.parse("https://maps.example/%/@52.37,4.89"), null); assert.deepStrictEqual(Places.parse("https://maps.example/x/@52.37,4.89"), Places.parse("52.37, 4.89"));
});
console.log(`fuzz-finds.test.js: ${n} checks passed`);
