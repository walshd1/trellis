// Generated from app/src/lib/search-rank.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisSearchRank = (() => {
const K1 = 1.2, B = 0.75;
const W = Object.freeze({ title: 3, text: 1 });
function count(hay, term) {
  if (!term) return 0;
  let n = 0;
  for (let i = hay.indexOf(term); i >= 0; i = hay.indexOf(term, i + term.length)) n++;
  return n;
}
const words = s => (String(s).match(/[\p{L}\p{N}]+/gu) || []).length;
function termsOf(terms) {
  const out = ([]);
  (Array.isArray(terms) ? terms : []).forEach(h => {
    const v = typeof h === "string" ? h : h && h.k === "word" && typeof h.v === "string" ? h.v : "";
    const t = v.toLowerCase().trim(); if (t && !out.includes(t)) out.push(t);
  });
  return out;
}
function scores(items, terms, title, text) {
  const ts = termsOf(terms), N = items.length; if (!ts.length || !N) return items.map(() => 0);
  const docs = items.map(x => { const a = String(title(x) || "").toLowerCase(), b = String(text(x) || "").toLowerCase(); return { a, b, la: words(a), lb: words(b) }; });
  const avgA = docs.reduce((s, d) => s + d.la, 0) / N || 1, avgB = docs.reduce((s, d) => s + d.lb, 0) / N || 1;
  const tf = docs.map(d => ts.map(t => W.title * count(d.a, t) / (1 - B + B * d.la / avgA) + W.text * count(d.b, t) / (1 - B + B * d.lb / avgB)));
  const idf = ts.map((_, j) => { const n = tf.filter(r => r[j] > 0).length; return Math.log(1 + (N - n + 0.5) / (n + 0.5)); });
  return tf.map(r => r.reduce((s, f, j) => s + (f > 0 ? idf[j] * f / (K1 + f) : 0), 0));
}
function rank(items, terms, title, text) {
  const s = scores(items, terms, title, text);
  return items.map((x, i) => [x, s[i], i]).sort((p, q) => q[1] - p[1] || p[2] - q[2]).map(p => p[0]);
}

return { K1, B, W, count, words, termsOf, scores, rank };
})();
if (typeof module === "object" && module) module.exports = TrellisSearchRank;
else globalThis.TrellisSearchRank = TrellisSearchRank;
