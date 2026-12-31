/* Unit tests for the pure parts of js/notes/search-query.js and js/notes/citations-core.js (W11Query, W11Bib). Run: node test/search-citations.test.js */
"use strict";
const assert = require("node:assert");
const { SearchQuery: Q } = require("../js/notes/search-query.js");
const { Citations: B } = require("../js/notes/citations-core.js");
let n = 0; const t = (name, f) => { f(); n++; console.log("  ok - " + name); };
const now = new Date(2026, 10, 17, 10);

t("tokenizer: phrases, regex, negation, OR/AND/NOT, field values in quotes", () => {
  const k = Q.tokenize('a "b c" -d /e(f|g)/i OR AND NOT title:"x y" -(z)').map(x => x.t === "a" ? (x.neg ? "-" : "") + x.a.k + ":" + (x.a.v || x.a.src || "") : x.t);
  assert.deepStrictEqual(k, ["word:a", "phrase:b c", "-word:d", "regex:e(f|g)", "OR", "-", "title:x y", "-", "(", "word:z", ")"]);
});
t("task-only terms are delegated (ext), unknown key:value stays a word", () => {
  const kinds = Q.tokenize("status:next @phone %anna +Home *label !3 cf.Stage foo:bar http://x.y").map(x => x.a.k);
  assert.deepStrictEqual(kinds, ["ext", "ext", "ext", "ext", "ext", "ext", "ext", "word", "word"]);
  const c = Q.compile("status:next OR memory", { now, ext: (raw, d) => d.kind === "task" && raw === "status:next" && d.status === "next" });
  assert.strictEqual(c.test({ kind: "task", title: "x", text: "", status: "next" }), true);
  assert.strictEqual(c.test({ kind: "note", title: "memory", text: "" }), true);
  assert.strictEqual(c.test({ kind: "note", title: "other", text: "" }), false);
});
t("needsAdvanced: only what the task dialects lack", () => {
  const adv = q => Q.compile(q, { now }).needsAdvanced;
  assert.deepStrictEqual(["a b", '"a b"', "a -b", "a OR b", "#tag", "status:next", "created:<=7d"].map(adv), [false, false, false, false, false, false, false]);
  assert.deepStrictEqual(["(a OR b) c", "/x/", "title:a", "type:task", "in:tasks", "modified:7d", "created:2026-01..2026-02"].map(adv), [true, true, true, true, true, true, true]);
});
t("scope from in:", () => {
  const sc = q => [...Q.compile(q, { now }).scope].sort().join();
  assert.strictEqual(sc("x"), "note,page,task"); assert.strictEqual(sc("in:notes x"), "note,page"); assert.strictEqual(sc("in:tasks"), "task"); assert.strictEqual(sc("in:zk OR in:tasks"), "note,task");
});
t("date ranges", () => {
  const r = v => { const x = Q.dateRange(v, now); return x && x.map(ms => (isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : String(ms))); };
  const day = (y, m, d) => new Date(y, m - 1, d).toISOString().slice(0, 10);
  assert.deepStrictEqual(r("2026-11"), [day(2026, 11, 1), day(2026, 12, 1)]);
  assert.deepStrictEqual(r("2026"), [day(2026, 1, 1), day(2027, 1, 1)]);
  assert.deepStrictEqual(r("today"), [day(2026, 11, 17), day(2026, 11, 18)]);
  assert.deepStrictEqual(r("7d"), [day(2026, 11, 10), "Infinity"]);
  assert.deepStrictEqual(r("2026-01-01..2026-03-31"), [day(2026, 1, 1), day(2026, 4, 1)]);
  assert.deepStrictEqual(r("..2025"), ["-Infinity", day(2026, 1, 1)]);
  assert.deepStrictEqual(r(">=2026-02"), [day(2026, 2, 1), "Infinity"]);
  assert.deepStrictEqual(r("<2026-02-30"), null);
  assert.strictEqual(r("soon"), null);
});
t("regex guard", () => {
  assert.ok(Q.safeRegex("chunk(s|ing)").re); assert.ok(Q.safeRegex("(ab|cd)+").re);
  const rep = (x, tail) => "(" + x + ")" + tail; // built here, so that a scanner does not take them for patterns in use
  [rep("a+", "+"), rep("a*", "*b"), rep("a|a", "*"), rep("a|ab", "+"), "x\\1", "a*b*c*d*e*", "x".repeat(201)].forEach(s => assert.ok(Q.safeRegex(s).error, s));
  assert.strictEqual(Q.safeRegex("[").error.code, "regex");
  assert.ok(Q.safeRegex("abc", "g").re.flags.includes("i"));
});
t("snippets and title marks escape HTML", () => {
  const c = Q.compile("<b>", { now }); assert.strictEqual(Q.mark("a <b> c", c.hl), 'a <mark class="w11s-hl">&lt;b&gt;</mark> c');
  assert.strictEqual(Q.snippet("no match here", [], {}).hit, false);
});
t("BibTeX: macros, concatenation, accents, names, literal names, types", () => {
  const items = B.parseBibtex(`@string{pub = "Big"} @comment{x} @preamble{"y"}
    @inproceedings{k1, author = {von Neumann, John and M{\\"u}ller, J{\\"o}rg and {The Team}}, title = "On {DNA} \\& more", booktitle = pub # " Conf", year = {1999}, month = mar, pages = {1--9}}
    @online{k2, author={Jane Q. Public}, title={Web}, date={2021-04-05}, url={https://x.example}}`).map(B.bibToCsl);
  assert.strictEqual(items.length, 2);
  assert.deepStrictEqual(items[0].author, [{ family: "von Neumann", given: "John" }, { family: "Müller", given: "Jörg" }, { literal: "The Team" }]);
  assert.strictEqual(items[0].title, "On DNA & more"); assert.strictEqual(items[0]["container-title"], "Big Conf"); assert.strictEqual(items[0].type, "paper-conference");
  assert.deepStrictEqual(items[0].issued, { "date-parts": [[1999, 3]] }); assert.strictEqual(items[0].page, "1–9");
  assert.deepStrictEqual(items[1].author, [{ family: "Public", given: "Jane Q." }]); assert.deepStrictEqual(items[1].issued, { "date-parts": [[2021, 4, 5]] }); assert.strictEqual(items[1].type, "webpage");
});
t("CSL JSON: arrays, {items}, citation-key, raw dates", () => {
  assert.strictEqual(B.parseCslJson("not json").length, 0);
  const a = B.parseCslJson(JSON.stringify({ items: [{ id: 1, title: 2, issued: { raw: "c. 1950" }, author: [{ family: "A" }, "bad"] }] }));
  assert.deepStrictEqual(a[0], { id: "1", title: "2", issued: { "date-parts": [[1950]] }, author: [{ family: "A" }], type: "document" });
  assert.strictEqual(B.parseAny('[{"id":"z","citation-key":"zz"}]')[0].id, "zz");
});
const lib = {};
B.parseAny(`@book{a1, author={Ahrens, Sönke}, title={How to Take Smart Notes}, year=2017, publisher={CreateSpace}}
@article{b2, author={Smith, Ann and Jones, Bo}, title={Paper}, journal={J}, volume=3, number=2, pages={5-9}, year=2001}
@book{c3, author={A, X and B, Y and C, Z and D, W}, title={Many}, year=2010}
@book{d4, title={Anonymous Work Title Here Long}, year=1900}`).forEach(i => { lib[i.id] = i; });
t("in-text citations: Chicago author-date and APA", () => {
  assert.strictEqual(B.cluster([{ key: "a1", locator: "p. 12" }], lib, "chicago").text, "(Ahrens 2017, 12)");
  assert.strictEqual(B.cluster([{ key: "a1", locator: "pp. 12-15" }], lib, "apa").text, "(Ahrens, 2017, pp. 12–15)");
  assert.strictEqual(B.cluster([{ key: "b2" }, { key: "c3" }], lib, "chicago").text, "(Smith and Jones 2001; A et al. 2010)");
  assert.strictEqual(B.cluster([{ key: "b2" }], lib, "apa").text, "(Smith & Jones, 2001)");
  assert.strictEqual(B.cluster([{ key: "b2" }], lib, "apa", true).text, "Smith and Jones (2001)");
  assert.strictEqual(B.cluster([{ key: "a1", suppress: true }], lib, "chicago").text, "(2017)");
  assert.strictEqual(B.cluster([{ key: "d4" }], lib, "chicago").text, "(“Anonymous Work Title Here…” 1900)");
  const m = B.cluster([{ key: "zz" }], lib, "chicago"); assert.ok(m.miss); assert.deepStrictEqual(m.missing, ["zz"]);
});
t("bibliography entries and order", () => {
  const ch = B.bibliography(["b2", "a1"], lib, "chicago").map(e => e.text);
  assert.deepStrictEqual(ch, ["Ahrens, Sönke. 2017. How to Take Smart Notes. CreateSpace.", "Smith, Ann, and Bo Jones. 2001. “Paper.” J 3 (2): 5–9."]);
  const apa = B.bibliography(["b2", "a1"], lib, "apa");
  assert.deepStrictEqual(apa.map(e => e.text), ["Ahrens, S. (2017). How to Take Smart Notes. CreateSpace.", "Smith, A., & Jones, B. (2001). Paper. J, 3(2), 5–9."]);
  assert.strictEqual(apa[0].md, "Ahrens, S. (2017). *How to Take Smart Notes*. CreateSpace."); assert.ok(/<i>How to Take Smart Notes<\/i>/.test(apa[0].html));
  const odd = B.bibliography(["o1"], { o1: Object.assign({}, lib.a1, { id: "o1", title: "A\\*b" }) }, "apa")[0];
  assert.ok(odd.text.includes("A\\*b") && odd.md.includes("*A\\\\\\*b*"), "a backslash in a title is escaped too, so it does not free the * after it: " + odd.md);
});
t("findCitations: Pandoc syntax, narrative keys only when known, code / links / e-mail / @date( skipped", () => {
  const cs = B.findCitations("A [@a1, p. 3]. [see @b2; -@c3 chap. 2] @a1 says. `[@a1]` [[x @a1]] me@a1.org @date(2026-11-17) @zz", k => !!lib[k]);
  assert.deepStrictEqual(cs.map(c => c.raw), ["[@a1, p. 3]", "[see @b2; -@c3 chap. 2]", "@a1"]);
  assert.deepStrictEqual(cs[1].items.map(i => [i.key, i.prefix, i.suppress, i.locator]), [["b2", "see", false, ""], ["c3", "", true, "chap. 2"]]);
  assert.strictEqual(B.renderText("X [@a1, p. 3] and @b2.", lib, "chicago"), "X (Ahrens 2017, 3) and Smith and Jones (2001).");
  assert.deepStrictEqual(B.keysIn("[@a1] [@zz] @b2 @nope", k => !!lib[k]), ["a1", "zz", "b2"]);
});
console.log(`\nAll ${n} tests passed`);
