/* lib/search-rank.js: BM25 relevance order of search matches (research suggestion 21; js/notes/search.js searchDocs).
   Run: node app/test/search-rank.test.js */
"use strict";
const assert = require("node:assert");
const SR = require("../lib/search-rank.js");
const { SearchQuery: Q } = require("../js/notes/search-query.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const doc = (id, title, text) => ({ id, title, text });
const ids = (list, q) => SR.rank(list, q, d => d.title, d => d.text).map(d => d.id);

ok("SR-01 counting: substrings in lower case, not overlapping; words are runs of letters and digits", () => {
  assert.strictEqual(SR.count("planning a plan", "plan"), 2);
  assert.strictEqual(SR.count("aaaa", "aa"), 2);
  assert.strictEqual(SR.count("abc", ""), 0);
  assert.strictEqual(SR.words("Été 2026: le plan-B, ok"), 6);
  assert.strictEqual(SR.words(""), 0);
  assert.deepStrictEqual(SR.termsOf([{ k: "word", v: "Plan" }, { k: "re", re: /x/ }, { k: "word", v: "plan" }, "Garden", { k: "word", v: " " }]), ["plan", "garden"], "highlight words, deduplicated; regexes do not score");
});

ok("SR-02 a title match outranks a body match; more occurrences rank higher; a rare term weighs more than a common one", () => {
  const list = [doc("body", "Notes", "the garden plan for spring"), doc("title", "Garden", "spring notes"), doc("none", "Other", "spring")];
  assert.deepStrictEqual(ids(list, ["garden"]), ["title", "body", "none"]);
  const many = [doc("once", "a", "budget review"), doc("thrice", "b", "budget budget budget review")];
  assert.deepStrictEqual(ids(many, ["budget"]), ["thrice", "once"]);
  // "review" is in every match (low idf), "budget" in one: the budget note leads although both hold two matching words
  const idf = [doc("r1", "x", "review review"), doc("r2", "y", "review review"), doc("b", "z", "budget review")];
  assert.strictEqual(ids(idf, ["review", "budget"])[0], "b");
});

ok("SR-03 length normalisation: the same matches in a shorter body rank higher", () => {
  const list = [doc("long", "t", "plan " + "filler ".repeat(200)), doc("short", "t", "plan and more")];
  assert.deepStrictEqual(ids(list, ["plan"]), ["short", "long"]);
});

ok("SR-04 ties and queries without words keep the caller's order (title matches first, then newest)", () => {
  const list = [doc("c", "same", "x"), doc("a", "same", "x"), doc("b", "same", "x")];
  assert.deepStrictEqual(ids(list, ["same"]), ["c", "a", "b"], "equal scores: input order");
  assert.deepStrictEqual(ids(list, []), ["c", "a", "b"], "no words (a tag or date filter only): input order");
  assert.deepStrictEqual(ids([], ["x"]), []);
  const s = SR.scores(list, [{ k: "re", re: /x/ }], d => d.title, d => d.text); assert.deepStrictEqual(s, [0, 0, 0]);
  assert.notStrictEqual(SR.rank(list, ["x"], d => d.title, d => d.text), list, "a new array; the input is left alone");
});

ok("SR-05 with the query language: filters stay hard (rank only orders what compile().test kept), the compiled highlight words score", () => {
  const now = new Date(2026, 10, 17);
  const docs = [
    { kind: "page", title: "Weekly review", text: "review the garden budget", tags: ["home"], type: "page", created: 1, modified: 1 },
    { kind: "page", title: "Garden", text: "budget for seeds", tags: ["home"], type: "page", created: 2, modified: 2 },
    { kind: "page", title: "Garden budget", text: "budget budget", tags: ["work"], type: "page", created: 3, modified: 3 },
    { kind: "page", title: "Seeds", text: "nothing here", tags: ["home"], type: "page", created: 4, modified: 4 },
  ];
  const c = Q.compile("garden budget #home", { now }); c.begin();
  const hits = docs.filter(d => c.test(d));
  assert.deepStrictEqual(hits.map(d => d.title), ["Weekly review", "Garden"], "#home excludes the work page, the words exclude Seeds");
  const r = SR.rank(hits, c.hl, d => d.title, d => d.text).map(d => d.title);
  assert.deepStrictEqual(r, ["Garden", "Weekly review"], "the title match leads");
  assert.deepStrictEqual(r.slice().sort(), hits.map(d => d.title).sort(), "the same matches, only reordered");
});

ok("SR-06 deterministic and finite on hostile input (empty fields, huge text, unicode)", () => {
  const big = "x".repeat(20000);
  const list = [doc("a", "", ""), doc("b", null, big), doc("c", "😀 plan", "é")];
  const s = SR.scores(list, ["x", "😀", "plan"], d => d.title, d => d.text);
  s.forEach(v => assert.ok(Number.isFinite(v) && v >= 0));
  assert.deepStrictEqual(ids(list, ["x", "😀", "plan"]), ids(list, ["x", "😀", "plan"]));
});

console.log(`search-rank.test.js: ${n} checks passed`);
