/* Relevance ranking of search results (research suggestion 21; CONTRACT.md notes chapter, "Search"). Pure: no I/O, no
 * globals besides its own name; a classic script the app loads on the first search (js/notes/search.js searchDocs, lzSrc),
 * and a CommonJS module in Node (tests).
 *
 * The query language (js/notes/search-query.js) decides which notes and pages match: fields, dates, tags, types, regular
 * expressions and NOT stay hard filters there. This module only orders the matches, with a BM25 score over two fields
 * (BM25F: each field's term frequency weighted and normalised by that field's length before saturation):
 *   score(doc) = Σ over terms t of idf(t) × tf'(t) / (K1 + tf'(t))
 *   tf'(t)     = Σ over fields f of W[f] × tf(t, f) / (1 − B + B × len(f) / avglen(f))
 *   idf(t)     = ln(1 + (N − n(t) + 0.5) / (n(t) + 0.5)), N = the matches, n(t) = the matches holding t
 * W = {title: 3, text: 1}: a word in the title counts three times one in the body. K1 = 1.2, B = 0.75 (the usual values).
 * Terms are the query's highlight words (compiled query hl, k "word": words, phrases, tag:, title:), lower case; a term
 * occurs in a field as often as it appears there as a substring (lower case), the same test the query language matches
 * with, so "plan" counts in "planning". Lengths are in words. Regex terms do not score (they still filter).
 * Ties (equal scores, and every result when the query has no words, e.g. a tag or date filter only) keep the order the
 * caller passed in, so the previous order (title matches first, then newest) remains the tie-break.
 *
 *   rank(items, terms, title(item), text(item)) → a new array of items, best first (stable)
 *   scores(items, terms, title, text) → [score] in item order;  count(hay, term) → occurrences;  words(s) → word count
 *   K1, B, W
 * Tests: test/search-rank.test.js. */
const K1 = 1.2, B = 0.75;
const W = Object.freeze({ title: 3, text: 1 });
/** Occurrences of term in hay (both lower case), not overlapping. @param {string} hay @param {string} term */
function count(hay, term) {
  if (!term) return 0;
  let n = 0;
  for (let i = hay.indexOf(term); i >= 0; i = hay.indexOf(term, i + term.length)) n++;
  return n;
}
/** Number of words (runs of letters and digits) in s. @param {string} s */
const words = s => (String(s).match(/[\p{L}\p{N}]+/gu) || []).length;
/** The distinct, non-empty query words from compiled-query highlight terms (or plain strings), lower case. @param {any[]} terms */
function termsOf(terms) {
  const out = /** @type {string[]} */ ([]);
  (Array.isArray(terms) ? terms : []).forEach(h => {
    const v = typeof h === "string" ? h : h && h.k === "word" && typeof h.v === "string" ? h.v : "";
    const t = v.toLowerCase().trim(); if (t && !out.includes(t)) out.push(t);
  });
  return out;
}
/** BM25F scores of items for terms (see the header). @param {any[]} items @param {any[]} terms @param {(x: any) => string} title @param {(x: any) => string} text @returns {number[]} */
function scores(items, terms, title, text) {
  const ts = termsOf(terms), N = items.length; if (!ts.length || !N) return items.map(() => 0);
  const docs = items.map(x => { const a = String(title(x) || "").toLowerCase(), b = String(text(x) || "").toLowerCase(); return { a, b, la: words(a), lb: words(b) }; });
  const avgA = docs.reduce((s, d) => s + d.la, 0) / N || 1, avgB = docs.reduce((s, d) => s + d.lb, 0) / N || 1;
  const tf = docs.map(d => ts.map(t => W.title * count(d.a, t) / (1 - B + B * d.la / avgA) + W.text * count(d.b, t) / (1 - B + B * d.lb / avgB)));
  const idf = ts.map((_, j) => { const n = tf.filter(r => r[j] > 0).length; return Math.log(1 + (N - n + 0.5) / (n + 0.5)); });
  return tf.map(r => r.reduce((s, f, j) => s + (f > 0 ? idf[j] * f / (K1 + f) : 0), 0));
}
/** items ordered by score, best first; equal scores keep their order (see the header). @param {any[]} items @param {any[]} terms @param {(x: any) => string} title @param {(x: any) => string} text */
function rank(items, terms, title, text) {
  const s = scores(items, terms, title, text);
  return items.map((x, i) => [x, s[i], i]).sort((p, q) => q[1] - p[1] || p[2] - q[2]).map(p => p[0]);
}
export { K1, B, W, count, words, termsOf, scores, rank };
export default { K1, B, W, count, words, termsOf, scores, rank };
