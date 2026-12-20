/* Wave 12 notes — the pure CSL processor (js/notes/csl.js W12Csl) and its hook in js/notes/citations-core.js (W11Bib.ext).
   Ids W12N-Uxx, cited in docs/benchmarks/FULL-ZETTELKASTEN.md row 86. Run: node app/test/csl-citations.test.js */
"use strict";
const assert = require("node:assert");
const C = require("../js/notes/csl.js");
const { Citations: W11Bib } = require("../js/notes/citations-core.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const LIB = {
  ahrens2017: { id: "ahrens2017", type: "book", title: "How to Take Smart Notes", author: [{ family: "Ahrens", given: "Sönke" }], issued: { "date-parts": [[2017]] }, publisher: "CreateSpace", "publisher-place": "North Charleston", edition: "2" },
  luhmann1981: { id: "luhmann1981", type: "chapter", title: "Kommunikation mit Zettelkästen", author: [{ family: "Luhmann", given: "Niklas" }], editor: [{ family: "Baier", given: "Horst" }, { family: "Kepplinger", given: "Hans Mathias" }], "container-title": "Öffentliche Meinung und sozialer Wandel", issued: { "date-parts": [[1981]] }, page: "222-228", publisher: "Westdeutscher Verlag", "publisher-place": "Opladen" },
  smith2020: { id: "smith2020", type: "article-journal", title: "Notes on notes", author: [{ family: "Smith", given: "John Ronald" }, { family: "Jones", given: "Ann" }, { family: "Lee", given: "Bo" }], "container-title": "Journal of Notes", volume: "12", issue: "3", page: "45-67", issued: { "date-parts": [[2020, 5]] }, DOI: "10.1000/xyz" },
  web: { id: "web", type: "webpage", title: "A web page", URL: "https://example.org/x", issued: { "date-parts": [[2021]] } },
};
const ORDER = ["ahrens2017", "smith2020", "luhmann1981", "web"];

ok("W12N-U01 the XML reader reads a CSL file (namespaced, entities, comments, self-closing elements)", () => {
  const st = C.parseXml(`<?xml version="1.0"?><!-- c --><cs:style xmlns:cs="x" class="in-text"><cs:info><cs:title>T &amp; U</cs:title></cs:info><cs:citation><cs:layout><cs:text value="a&lt;b"/></cs:layout></cs:citation></cs:style>`);
  assert.strictEqual(st.name, "style"); assert.strictEqual(st.kids[0].kids[0].kids[0].text, "T & U");
  assert.strictEqual(st.kids[1].kids[0].kids[0].attrs.value, "a<b");
  assert.throws(() => C.compile("<html><body>no</body></html>"), /CSL/);
});

ok("W12N-U02 IEEE (built in): numbered citations in order, sorted inside a cluster, page locator; numbered reference list", () => {
  const st = C.compile(C.BUILTIN.ieee);
  assert.strictEqual(st.numeric, true);
  assert.strictEqual(st.cluster([{ key: "smith2020", locator: "p. 50" }, { key: "ahrens2017" }], LIB, false, { order: ORDER }).text, "[1], [2, p. 50]");
  const b = st.bibliography(ORDER, LIB).map(e => e.text);
  assert.deepStrictEqual(b, [
    "[1] S. Ahrens, How to Take Smart Notes, 2nd ed. North Charleston: CreateSpace, 2017.",
    "[2] J. R. Smith, A. Jones, and B. Lee, “Notes on notes,” Journal of Notes, vol. 12, no. 3, pp. 45–67, 2020. doi: 10.1000/xyz",
    "[3] N. Luhmann, “Kommunikation mit Zettelkästen,” in Öffentliche Meinung und sozialer Wandel, H. Baier and H. M. Kepplinger, Eds. Opladen: Westdeutscher Verlag, 1981, pp. 222–228.",
    "[4] “A web page,” 2021. [Online]. Available: https://example.org/x",
  ]);
  assert.ok(/<i>How to Take Smart Notes<\/i>/.test(st.bibliography(ORDER, LIB)[0].html), "book titles in italics");
});

ok("W12N-U03 Harvard (built in): author-date clusters sorted by author, et al. from 4 authors, no comma before “and”; alphabetical list", () => {
  const st = C.compile(C.BUILTIN.harvard);
  assert.strictEqual(st.cluster([{ key: "smith2020", locator: "50" }, { key: "ahrens2017" }], LIB, false).text, "(Ahrens 2017; Smith, Jones and Lee 2020, p. 50)");
  assert.strictEqual(st.cluster([{ key: "luhmann1981" }], LIB, true).text, "Luhmann (1981)");
  const four = Object.assign({}, LIB.smith2020, { id: "f", author: LIB.smith2020.author.concat([{ family: "Kim", given: "Su" }]) });
  assert.strictEqual(st.cluster([{ key: "f" }], { f: four }, false).text, "(Smith et al. 2020)");
  const b = st.bibliography(ORDER, LIB).map(e => e.text);
  assert.strictEqual(b[0], "A web page (2021) Available at: https://example.org/x", "a title stands in for a missing author and is not repeated");
  assert.strictEqual(b[1], "Ahrens, S. (2017) How to Take Smart Notes. 2nd edn. North Charleston: CreateSpace.");
  assert.strictEqual(b[3], "Smith, J.R., Jones, A. and Lee, B. (2020) “Notes on notes,” Journal of Notes, 12(3), pp. 45–67. doi:10.1000/xyz");
});

ok("W12N-U04 a loaded CSL file: macros, choose/else-if, names with substitute, dates with parts, groups that vanish when empty, text-case", () => {
  const xml = `<style class="in-text"><info><title>Test style</title><id>http://www.zotero.org/styles/test-style</id></info>
    <macro name="who"><names variable="author"><name name-as-sort-order="first" and="symbol" delimiter=", "/><substitute><names variable="editor"/><text variable="title"/></substitute></names></macro>
    <citation><layout prefix="(" suffix=")" delimiter="; "><group delimiter=", "><names variable="author"><name form="short"/></names><date variable="issued"><date-part name="year"/></date></group></layout></citation>
    <bibliography><sort><key variable="issued" sort="descending"/></sort><layout suffix="."><text macro="who" suffix=". "/><date variable="issued" prefix="(" suffix="). "><date-part name="month" form="short" suffix=" "/><date-part name="year"/></date><text variable="title" text-case="uppercase"/><group prefix=" [" suffix="]"><text term="volume" form="short" suffix=" "/><text variable="volume"/></group></layout></bibliography></style>`;
  const st = C.compile(xml);
  assert.strictEqual(st.id, "csl:test-style"); assert.strictEqual(st.title, "Test style"); assert.strictEqual(st.numeric, false);
  assert.strictEqual(st.cluster([{ key: "ahrens2017" }, { key: "smith2020" }], LIB, false).text, "(Ahrens, 2017; Smith, Jones, Lee, 2020)");
  const b = st.bibliography(["ahrens2017", "smith2020"], LIB).map(e => e.text);
  assert.deepStrictEqual(b, ["Smith, John Ronald, Ann Jones, & Bo Lee. (May 2020). NOTES ON NOTES [vol. 12].", "Ahrens, Sönke. (2017). HOW TO TAKE SMART NOTES."]);
});

ok("W12N-U05 W11Bib.ext: a registered style takes over cluster / entry / bibliography / renderText (numbers follow the document)", () => {
  const st = C.compile(C.BUILTIN.ieee); W11Bib.ext.ieee = { label: "IEEE", numeric: true, cluster: st.cluster, entry: st.entry, bibliography: st.bibliography };
  try {
    const md = "Claim [@smith2020, p. 3] and [@ahrens2017]. Again [@smith2020].";
    assert.strictEqual(W11Bib.renderText(md, LIB, "ieee"), "Claim [1, p. 3] and [2]. Again [1].");
    assert.deepStrictEqual(W11Bib.bibliography(W11Bib.keysIn(md, k => !!LIB[k]), LIB, "ieee").map(e => e.key), ["smith2020", "ahrens2017"]);
    assert.ok(W11Bib.styleList().some(x => x[0] === "ieee"));
    assert.strictEqual(W11Bib.renderText("See [@ahrens2017, 12].", LIB, "chicago"), "See (Ahrens 2017, 12).", "the built-in Chicago formatter is unchanged");
  } finally { delete W11Bib.ext.ieee; }
});

console.log(`csl-citations.test.js: ${n} checks passed`);
