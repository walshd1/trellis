/* Fuzz target "dav-xml": the XML scanner of the sync server's WebDAV / CalDAV client (server/src/int-dav.js parseXml,
 * parseMultistatus, decodeEntities), what every answer from a Nextcloud or other CalDAV server goes through.
 * Inputs {k, mutate, shape}; generated. A multistatus answer with generated responses (hrefs and property texts with
 * nasty strings, escaped; namespaces declared on the root or on each element, with prefixes or as the default; CDATA,
 * comments and processing instructions between elements; numeric character references), a deeply nested or very wide
 * document, or one with a DOCTYPE or entity declaration. Now and then the text is mutated.
 * Properties: parseXml and parseMultistatus only refuse with DavError("bad_xml"); time stays linear in the input; the
 * tree never nests deeper than the depth limit; a DOCTYPE or entity declaration is always refused; unmutated answers
 * give back exactly the hrefs and property texts written (a 404 propstat property is missing); decodeEntities undoes the escaping of any string.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const D = require("../../../server/src/int-dav.js");
const M = require("../lib/mutate.js");
const { Rng } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

const MAX_DEPTH = 64; // int-dav.js MAX_DEPTH
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Text as a server may write it: escaped, sometimes with numeric references, sometimes in CDATA (when it can be). */
function textXml(r, s) {
  if (r.chance(0.15) && !s.includes("]]>")) return `<![CDATA[${s}]]>`;
  if (r.chance(0.2)) return [...s].map(c => (r.chance(0.3) ? `&#${r.chance(0.5) ? c.codePointAt(0) : "x" + c.codePointAt(0).toString(16)};` : esc(c))).join("");
  return esc(s);
}
const clean = s => s.replace(/[\uD800-\uDFFF\u0000]/g, "").replace(/\r/g, "").trim(); // what survives a round trip through text nodes
const noise = r => r.pick(["", "", " ", "\n  ", "<!-- a comment -->", "<?pi x?>"]);
/** A multistatus answer and what parseMultistatus must read from it. */
function multistatus(r) {
  const own = r.chance(0.5), d = own ? "D" : r.pick(["d", "dav", ""]), q = n => (d ? `${d}:${n}` : n);
  const want = [];
  let body = "";
  for (let i = r.int(6); i > 0; i--) {
    const href = clean("/cal/" + r.pick(M.NASTY_STRINGS) + i) || "/x" + i, name = clean(r.pick(M.NASTY_STRINGS)), status = r.pick([200, 201, 404]);
    want.push({ href, prop: status === 404 ? null : name });
    const decl = own ? ` xmlns:${d}="DAV:"` : "";
    body += `${noise(r)}<${q("response")}${decl}><${q("href")}>${textXml(r, href)}</${q("href")}>${noise(r)}<${q("propstat")}><${q("prop")}><${q("displayname")}>${textXml(r, name)}</${q("displayname")}></${q("prop")}><${q("status")}>HTTP/1.1 ${status} X</${q("status")}></${q("propstat")}></${q("response")}>`;
  }
  const rootDecl = own ? ' xmlns:D="DAV:"' : d ? ` xmlns:${d}="DAV:"` : ' xmlns="DAV:"';
  return { xml: `<?xml version="1.0" encoding="utf-8"?>\n<${q("multistatus")}${rootDecl}>${body}</${q("multistatus")}>`, want };
}

module.exports = {
  ci: 600,
  corpus: () => [],
  generate(rng) { return { k: rng.int(2 ** 31), mutate: rng.chance(0.5), shape: rng.pick(["ms", "ms", "ms", "deep", "wide", "doctype"]) }; },
  run(x) {
    const r = Rng(x.k >>> 0);
    const s = r.pick(M.NASTY_STRINGS) + r.pick(M.NASTY_STRINGS);
    assert(D.decodeEntities(esc(s)) === s, "decodeEntities undoes the escaping");
    let doc, want = null;
    if (x.shape === "ms") ({ xml: doc, want } = multistatus(r));
    else if (x.shape === "deep") { const n = r.pick([10, 63, 64, 65, 200, 5000]); doc = "<a>".repeat(n) + "x" + "</a>".repeat(n); }
    else if (x.shape === "wide") doc = "<a " + "x='1' ".repeat(r.int(3000)) + ">" + "<b/>".repeat(r.int(3000)) + "</a>";
    else doc = r.pick(['<?xml version="1.0"?><!DOCTYPE d [<!ENTITY x "y">]><d:a xmlns:d="DAV:">&x;</d:a>', '<!DOCTYPE a SYSTEM "file:///etc/passwd"><a/>', '<a><!ENTITY x "y"></a>']);
    if (x.mutate) doc = M.mutateText(r, doc, []);
    const t0 = process.hrtime.bigint();
    let root = null, err = null, list = null;
    try { root = D.parseXml(doc); if (want) list = D.parseMultistatus(doc); } catch (e) { err = e; }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert(ms < 200 + doc.length / 20, `parseXml took ${Math.round(ms)} ms for ${doc.length} characters`);
    const depth = el => 1 + Math.max(0, ...el.children.map(depth));
    if (root) assert(depth(root) <= MAX_DEPTH + 2, `the tree nests ${depth(root)} deep`);
    if (x.shape === "doctype" && !x.mutate) assert(err && err.code === "bad_xml", "a DOCTYPE or entity declaration is refused");
    if (err) {
      assert(err instanceof D.DavError && err.code === "bad_xml", `only DavError("bad_xml") is thrown, not ${err.name}: ${err.message}`);
      assert(x.mutate || x.shape !== "ms", `an unmutated multistatus answer was refused: ${err.message}`);
      return;
    }
    if (x.mutate || !want) return;
    assert(list.length === want.length, `${list.length} responses read, ${want.length} written`);
    list.forEach((got, i) => {
      assert(got.href === want[i].href, `response ${i}: href ${JSON.stringify(got.href)}, written ${JSON.stringify(want[i].href)}`);
      const p = got.props["DAV:|displayname"];
      assert(want[i].prop === null ? !p : p && D.textOf(p) === want[i].prop, `response ${i}: displayname ${p ? JSON.stringify(D.textOf(p)) : "missing"}, written ${JSON.stringify(want[i].prop)}`);
    });
  },
};
