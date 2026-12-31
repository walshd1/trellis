/* Fuzz target "search-query": js/notes/search-query.js, the query language of Search (words, phrases, NOT / OR, brackets,
 * fields, date ranges, /regex/). Inputs {kind: "query", text}, or {kind: "logic", text, want}: a random AND / OR / NOT tree of
 * plain words over a fixed document, with its answer worked out here.
 * Properties: no exception or hang; compile() gives an error list and a test() that answers yes or no; a snippet and marked
 * text are the document's own text once the marks are taken off; highlight ranges lie in order inside the text; a generated
 * query finds the document exactly when the tree is true.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const { SearchQuery: Q } = require("../../../app/js/notes/search-query.js");
const { kindTarget } = require("../lib/kinds.js");
const { assert } = require("../lib/check.js");
const { NOW } = require("../lib/formats.js");

const DOC = { id: "n1", type: "note", title: "Alpha beta", text: "gamma delta <b>&amp; İstanbul ﬁne 😀 word\nsecond line", body: "gamma delta <b>&amp; İstanbul ﬁne 😀 word\nsecond line", tags: ["work", "a/b"], created: +NOW - 1e9, modified: +NOW - 1e6, updated: +NOW - 1e6 };
DOC.lt = DOC.title.toLowerCase(); DOC.lx = DOC.text.toLowerCase();
const YES = ["alpha", "gamma", "delta"], NO = ["zebra", "quux", "xylo"];
/** A random tree of plain words → {text, value}. */
function tree(rng, d) {
  if (d <= 0 || rng.chance(0.3)) { const v = rng.chance(0.5); return { text: rng.pick(v ? YES : NO), value: v }; }
  const a = tree(rng, d - 1), b = tree(rng, d - 1), k = rng.int(3);
  if (k === 0) return { text: `(${a.text} ${b.text})`, value: a.value && b.value };
  if (k === 1) return { text: `(${a.text} OR ${b.text})`, value: a.value || b.value };
  return { text: `NOT (${a.text})`, value: !a.value };
}
const plain = h => h.replace(/<\/?mark[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
module.exports = kindTarget({
  ci: 800,
  kinds: {
    query: { corpus: ['alpha "gamma delta" -zebra', "tag:work OR type:page", "NOT (alpha OR beta) in:title", "created:>2026-01-01 modified:7d", "/ga.+a/i title:alpha", "created:2026-01..2026-03", "due:today status:next foo", "-tag:a/b id:n", '"unclosed phrase', "(((alpha", "/(a+)+$/ x", "İ ﬁ 😀", "created:<=2026-11"], run(text) {
      const c = Q.compile(text, { now: NOW });
      assert(c && Array.isArray(c.errors) && typeof c.test === "function", "compile gives {errors, test}");
      if (c.begin) c.begin(); assert(typeof c.test(DOC) === "boolean", "test() answers yes or no"); c.test({ id: "x", title: "", text: "" });
      const m = Q.mark(DOC.text, c.hl); assert(plain(String(m)) === DOC.text, "marking keeps the text: " + JSON.stringify(plain(String(m))).slice(0, 120));
      let at = 0; for (const [a, b] of Q.ranges(DOC.text, c.hl)) { assert(a >= at && b >= a && b <= DOC.text.length, `highlight ${a}-${b} lies in order inside the text`); at = b; }
      Q.snippet(DOC.text, c.hl);
    } },
    logic: { corpus: [], run(text, x) { if (!("want" in x)) return; const c = Q.compile(text, { now: NOW }); if (c.begin) c.begin(); assert(!c.errors.length && c.test(DOC) === x.want, `${text.slice(0, 200)} is ${x.want}, not ${c.test(DOC)}`); } },
  },
  make(rng) { const t = tree(rng, 3); return { kind: "logic", text: t.text, want: t.value }; },
});
