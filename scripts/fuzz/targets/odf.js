/* Fuzz target "odf": lib/docmodel.js + lib/odf.js + lib/ooxml.js — Markdown (any user text) → DocModel → .odt / .odp / .docx,
 * table rows → .ods / .xlsx, and TrellisOdf.clean (the sanitiser the server runs before LibreOffice) on mutated packages.
 * Inputs {md} or {pkg: [{name, data}]}. Properties: no exception (clean may refuse with its own coded Error); every written
 * XML part is well-formed XML 1.0 (test/odf-check.js parseXml: no illegal characters, matched tags, valid references); no
 * spreadsheet cell is a formula; clean() output parses, and cleaning it again removes nothing more (idempotent).
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const D = require("../../../app/lib/docmodel.js");
const O = require("../../../app/lib/odf.js");
const X = require("../../../app/lib/ooxml.js");
const { parseXml, readZip } = require("../../../app/test/odf-check.js");
const H = require("../lib/harvest.js");
const { PropertyError, assert } = require("../lib/check.js");

/** Every .xml / .rels part of a package is well-formed (an odf-check failure becomes a PropertyError). */
function wellFormed(bytes, what) {
  for (const e of readZip(bytes)) {
    if (!/\.(xml|rels)$/.test(e.name)) continue;
    try { parseXml(Buffer.from(e.data).toString("utf8")); } catch (err) { throw new PropertyError(`${what} ${e.name} is not well-formed XML: ${err.message}`); }
  }
  return readZip(bytes);
}
const MD = ["# Title\n\nSome **bold** and _it_ text with a [link](https://example.com) and `code`.\n\n- [ ] one\n- [x] two\n  1. nested\n\n> quote\n\n| a | b |\n|---|---|\n| 1 | =SUM(A1) |\n\n```js\nlet x = 1;\n```\n\nFootnote[^1]\n\n[^1]: the note\n",
  "## Heading <b>&amp;</b>\n\n$$x^2$$\n\n---\n\n![img](data:image/png;base64,AAAA)\n\n> [!note] Callout\n> body\n"];

module.exports = {
  ci: 200,
  allowed: () => false, // clean()'s own refusals are handled in run(); any other throw (a DOMException from atob too) is a bug
  corpus: () => MD.concat(H.stringsOf("docs-lib.js", 40).filter(s => /[#*\-|]/.test(s)).slice(0, 20)).map(md => ({ md })),
  generate(rng, c, M, iter) {
    if (iter < c.length) return c[iter];
    const md = M.mutateText(rng, c[rng.int(c.length)].md, c.map(x => x.md));
    if (rng.chance(0.3)) { // a real package, one part mutated, for the sanitiser
      let files;
      try { files = readZip(O.odt(D.fromMarkdown(md.slice(0, 4000), { title: "T" }))).map(e => ({ name: e.name, data: new Uint8Array(e.data) })); }
      catch (e) { return { md }; } // the writer itself failed on this text: run() reports it (with minimising) as a failure
      const i = rng.int(files.length);
      files[i] = { name: rng.chance(0.1) ? M.mutateText(rng, files[i].name, []) : files[i].name, data: rng.chance(0.5) ? new Uint8Array(Buffer.from(M.mutateText(rng, Buffer.from(files[i].data).toString("utf8"), MD))) : M.mutateBytes(rng, files[i].data, []) };
      return { pkg: files };
    }
    return { md };
  },
  run(x) {
    if (x.pkg) {
      let r;
      try { r = O.clean(x.pkg); } catch (e) { if (e.code === "odf_invalid" || e.code === "odf_unsafe") return; throw e; }
      for (const f of r.files) if (/\.xml$/.test(f.name)) { try { parseXml(Buffer.from(f.data).toString("utf8")); } catch (e) { throw new PropertyError(`clean() output ${f.name} is not well-formed: ${e.message}`); } }
      const again = O.clean(r.files);
      assert(again.removed.length === 0 && !again.stripped, "cleaning a cleaned package again changes nothing");
      return;
    }
    const doc = D.fromMarkdown(x.md, { title: x.md.slice(0, 60), author: x.md.slice(-20) });
    wellFormed(O.odt(doc), "odt");
    wellFormed(X.docx(doc), "docx");
    wellFormed(O.odp(D.slidesFromDoc(doc)), "odp");
    const rows = x.md.split("\n").slice(0, 200).map(l => l.split("|").slice(0, 12));
    const sheet = D.sheetModel({ title: "S", sheets: [{ name: x.md.slice(0, 40) || "Sheet", columns: (rows[0] || []).map(l => ({ label: l, type: "s" })), rows }] });
    for (const [kind, bytes] of [["ods", O.ods(sheet)], ["xlsx", X.xlsx(sheet)]]) {
      const ents = wellFormed(bytes, kind);
      const content = ents.filter(e => /content\.xml|sheet\d*\.xml/.test(e.name)).map(e => Buffer.from(e.data).toString("utf8")).join("");
      assert(!/table:formula=|<f[ >]/.test(content), `no ${kind} cell is a formula`);
    }
  },
};
