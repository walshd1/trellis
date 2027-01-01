/* A /regex/ typed in a search cannot freeze the page (js/notes/search-query.js): the time budget also holds inside one long note.
 *   SRX-01 patterns with several repeats stop near the budget on a hostile note, and the search says that it ran out of time
 *   SRX-02 what a search finds and highlights is what the plain regular expression finds
 *   SRX-03 thousands of brackets or NOTs are an error in the query, not a crash
 * Run: node app/test/search-regex.test.js */
"use strict";
const assert = require("node:assert");
const { timeLimit } = require("./wait-lib.js");
const { SearchQuery } = require("../js/notes/search-query.js");
const doc = text => ({ kind: "note", title: "", text, tags: [] });

/* SRX-01 */
for (const [q, text] of [["/\\s*\\s*\\s*\\s*x/", " ".repeat(400)], ["/a.*b.*c.*d/", "ab".repeat(30000)], ["/foo.*bar/", "foo".repeat(20000)], ["/\\w{0,99}\\w{0,99}\\w{0,99}-/", "a".repeat(60000)]]) {
  const c = SearchQuery.compile(q), t = Date.now(); const hit = c.test(doc(text)), took = Date.now() - t;
  assert.strictEqual(hit, false, q); assert.ok(took < timeLimit(2000), q + " stopped after " + took + " ms");
  const s = Date.now(); SearchQuery.snippet && SearchQuery.snippet(text, c.hl); assert.ok(Date.now() - s < timeLimit(2000), q + ": highlighting stops too");
}
const long = SearchQuery.compile("/\\s*\\s*\\s*\\s*x/"); long.test(doc(" ".repeat(60000))); assert.strictEqual(long.timedOut, true, "the search says so");
console.log("  ok - SRX-01 a hostile note cannot hold the page");

/* SRX-02 */
const text = "Alpha beta\nalpha  gamma; the end.\nx1 x22 x333 alpha";
for (const src of ["alpha\\s+\\w+", "^alpha", "\\d+", "x\\d{2,}", "end\\.$", "alpha$", "a.*a", "(?:be|ga)\\w*", "zzz+", "\\bthe\\b"]) {
  const c = SearchQuery.compile(`/${src}/`, { budget: 5000 });
  assert.strictEqual(c.test(doc(text)), new RegExp(src, "i").test("\n" + text), src);
  const got = []; let from = 0, r; const h = c.hl.find(x => x.k === "re"); while ((r = h.find(text, from, () => false))) { got.push(text.slice(...r)); from = Math.max(r[1], r[0] + 1); }
  assert.deepStrictEqual(got.filter(Boolean), (text.match(new RegExp(src, "gi")) || []).filter(Boolean), src);
}
console.log("  ok - SRX-02 it finds what the plain regular expression finds");

/* SRX-03 */
for (const t of ["(".repeat(20000) + "a" + ")".repeat(20000), "NOT ".repeat(20000) + "a", "(".repeat(501)]) {
  const c = SearchQuery.compile(t); assert.ok(c.errors.length, "the query's fault is shown"); assert.strictEqual(c.test(doc("a")), false);
}
assert.strictEqual(SearchQuery.compile("(".repeat(100) + "a" + ")".repeat(100)).test(doc("a")), true);
console.log("  ok - SRX-03 thousands of brackets or NOTs are an error in the query, not a crash");
console.log("search-regex.test.js: 3 checks passed");
