/* Fuzz target "citations": js/notes/citations-core.js (BibTeX and CSL JSON files, [@key] clusters in notes) and
 * js/notes/csl.js (CSL style and locale files). Inputs {kind: "bib" | "json" | "note" | "style" | "locale", text}; corpus: the
 * built-in styles and small libraries. Properties: no exception or hang (a file that is not a CSL style is refused with
 * "not a CSL style" or "no citation layout"); entries are plain data with a string id; a found citation lies inside the text; a rendered cluster
 * and bibliography are strings, and their HTML holds formatting tags only, whatever the library's fields or the style say.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const { Citations: C } = require("../../../app/js/notes/citations-core.js");
const Csl = require("../../../app/js/notes/csl.js");
const { kindTarget } = require("../lib/kinds.js");
const { assert, plainData } = require("../lib/check.js");

const LIB = {
  smith2020: { id: "smith2020", type: "article-journal", title: "Notes on <img src=x onerror=alert(1)> notes", author: [{ family: "Smith", given: "John R." }, { family: "Jones", given: "A" }], issued: { "date-parts": [[2020, 3, 1]] }, "container-title": "Journal & Co", volume: "12", issue: "3", page: "45-67", DOI: "10.1/x", URL: "javascript:alert(1)" },
  web: { id: "web", type: "webpage", title: "A \"page\"", URL: "https://example.org/x?a=1&b=2", issued: { raw: "2021" } },
  bare: { id: "bare" },
};
const ORDER = ["smith2020", "web", "bare"];
const BIB = '@article{smith2020,\n  title = {Notes on {B}ib\\TeX},\n  author = "Smith, John and M{\\"u}ller, A.",\n  year = 2020, month = mar, pages = {45--67},\n  journal = jn # " extra"\n}\n@string{jn = "Journal"}\n@comment{x}\n@book(luh, title = {Zettel}, editor = {Niklas Luhmann and others}, url = {https://x.org/~a})';
const LOCALE = '<?xml version="1.0"?><locale xmlns="http://purl.org/net/xbiblio/csl" xml:lang="de-DE"><terms><term name="and">und</term><term name="page" form="short"><single>S.</single><multiple>S.</multiple></term><term name="month-01">Januar&#223;</term></terms></locale>';
const TAGS = /^<\/?(?:i|b|em|strong|span|sup|sub|u|a|div)(?:\s+(?:class|style|href|target|rel)="[^"<>]*")*\s*>$/;
/** HTML made from a library and a style: formatting tags only, no script links. */
function safeHtml(h, what) {
  assert(typeof h === "string", what + " is a string");
  for (const t of h.match(/<[^>]*>?/g) || []) assert(TAGS.test(t), `${what} holds a tag it should not: ${t.slice(0, 80)}`);
  assert(!/href="\s*(?:javascript|data|vbscript):/i.test(h), what + " links to a script");
}
function entries(r, what) {
  const list = Array.isArray(r) ? r : (r && (r.items || r.entries)) || [];
  plainData(list, what);
  for (const e of list) assert(e && typeof e === "object" && typeof (e.id != null ? e.id : e.key) === "string", what + ": an entry has a string id");
  return list;
}
function render(st) {
  for (const cites of [[{ key: "smith2020", locator: "p. 50" }, { key: "web" }], [{ key: "bare" }], [{ key: "gone" }]]) {
    const r = st.cluster(cites, LIB, false, { order: ORDER }); assert(r && typeof r.text === "string", "a cluster has a text"); if (r.html != null) safeHtml(r.html, "a cluster");
  }
  for (const e of st.bibliography(ORDER, LIB)) { assert(typeof e.text === "string", "a reference has a text"); if (e.html != null) safeHtml(e.html, "a reference"); }
}
module.exports = kindTarget({
  ci: 500,
  kinds: {
    bib: { corpus: [BIB, "@misc{a, title={x}}", "@article{b, author={von der A, B and {The Group}}, date={2020-05-01/2021}}"], run(text) {
      const raw = C.parseBibtex(text); assert(raw && typeof raw === "object", "parseBibtex gives a list"); entries(C.parseAny(text), "parseAny");
    } },
    json: { corpus: [JSON.stringify(Object.values(LIB)), '{"items":[{"id":1,"title":"n","author":[{"literal":"G"}],"issued":{"date-parts":[["2020"]]}}]}'], run(text) {
      let list; try { list = entries(C.parseCslJson(text), "parseCslJson"); } catch (e) { if (e instanceof SyntaxError || e.constructor === Error) return; throw e; }
      const lib = Object.create(null); for (const e of list.slice(0, 20)) lib[e.id] = e;
      for (const s of C.styleList().slice(0, 4)) for (const e of C.bibliography(Object.keys(lib), lib, s.id || s) || []) assert(e != null, "a reference is given");
    } },
    note: { corpus: ["See [@smith2020, p. 5; -@web] and @smith2020 [ch. 2]. `[@code]` mail a@b.org", "[see @bare; @gone, pp. 3-4, for more] \\@smith2020 [@{odd key}]", "```\n[@smith2020]\n```\n@web's idea [-@smith2020]."], run(text) {
      const has = k => Object.hasOwn(LIB, k);
      for (const c of C.findCitations(text, has)) { const a = c.start != null ? c.start : c.at, b = c.end; if (a != null) assert(a >= 0 && a <= text.length && (b == null || (b >= a && b <= text.length)), "a citation lies inside the text"); }
      assert(C.keysIn(text, has).every(k => typeof k === "string"), "keys are texts"); // keys the library lacks are listed too: they are shown as missing
      for (const s of C.styleList().slice(0, 3)) C.renderText(text, LIB, s.id || s);
    } },
    style: { corpus: Object.values(Csl.BUILTIN), run(text) {
      let st; try { st = Csl.compile(text, "fuzz"); } catch (e) { if (/CSL|no citation layout/.test(e.message) && e.constructor === Error) return; throw e; }
      render(st);
    } },
    locale: { corpus: [LOCALE], run(text) { const l = Csl.readLocale(text); if (l) assert(typeof l.lang === "string", "a locale has a language"); render(Csl.compile(Csl.BUILTIN.harvard, "h", { locale: text })); } },
  },
});
