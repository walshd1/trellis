/* node test/odf-sanitiser.test.js — TrellisOdf.clean() against XML namespace tricks (red team round 7, R7-01). IDs ODF-S01…S07.
 *   S01 an aliased xlink prefix (xmlns:xl = the xlink namespace) on style:background-image, draw:fill-image, header images;
 *   S02 re-bound standard prefixes (xmlns:draw / xmlns:xlink / xmlns:text = another namespace), default namespaces,
 *       near-miss URIs LibreOffice normalises back (another version, case, trailing space, legacy OpenOffice.org forms);
 *   S03 aliased script / event-listener, OLE object, DDE and section-source elements;
 *   S04 URI attributes in canonical form: background, fill, header, bullet images, fonts with file:// and http:// (and
 *       entity-encoded, padded or upper-case schemes), xml:base, external cell references, conditions, PIs, foreign encodings;
 *   S05 fuzz: random prefix / namespace / placement permutations of every dangerous construct; every output is re-read with an
 *       independent namespace resolver that normalises URIs the way LibreOffice does; nothing dangerous may survive;
 *   S06 the Trellis writers' own files (and settings / manifest parts) pass through unchanged;
 *   S07 end to end with the real soffice (skipped without it): the R7 payloads, cleaned, converted with a default profile and
 *       no sandbox, give PDFs that hold no local file and make no request to a local listener.
 * The S01-S04 payloads all pass the pre-fix (prefix-matching) sanitiser untouched, so these tests fail on it. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { spawnSync } = require("node:child_process");
const D = require("../lib/docmodel.js");
const O = require("../lib/odf.js");
const { parseXml, readZip } = require("./odf-check.js");

const tests = [];
const T = (id, name, fn) => tests.push([id, name, fn]);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==", "base64");
const N = O.NS;
const XL = "http://www.w3.org/1999/xlink";
const SCRIPT = "urn:oasis:names:tc:opendocument:xmlns:script:1.0", FORM = "urn:oasis:names:tc:opendocument:xmlns:form:1.0";
const STD = `xmlns:office="${N.office}" xmlns:style="${N.style}" xmlns:text="${N.text}" xmlns:table="${N.table}" xmlns:draw="${N.draw}" xmlns:svg="${N.svg}" xmlns:fo="${N.fo}" xmlns:xlink="${XL}"`;
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const content = (body, extraNs = "", auto = "") => `${HEAD}<office:document-content ${STD}${extraNs} office:version="1.3">${auto ? `<office:automatic-styles>${auto}</office:automatic-styles>` : ""}<office:body><office:text>${body}</office:text></office:body></office:document-content>`;
const styles = (inner, extraNs = "") => `${HEAD}<office:document-styles ${STD}${extraNs} office:version="1.3">${inner}</office:document-styles>`;
const pkg = (c, s, more = []) => [{ name: "mimetype", data: Buffer.from(O.MIME.odt) }, { name: "content.xml", data: Buffer.from(c) }].concat(s ? [{ name: "styles.xml", data: Buffer.from(s) }] : [], [{ name: "Pictures/ok.png", data: PNG }], more);
const refused = (entries, why) => assert.throws(() => O.clean(entries), e => e.code === "odf_unsafe" || e.code === "odf_invalid", why);
const out = (r, name = "content.xml") => { const f = r.files.find(x => x.name === name); return f ? Buffer.from(f.data).toString("utf8") : ""; };

/* ---------- R7 payloads (the red team's PoCs, generalised) ---------- */
const P = {
  bgAlias: href => pkg(content(`<text:p text:style-name="P1">x</text:p>`, ` xmlns:xl="${XL}"`, `<style:style style:name="P1" style:family="paragraph"><style:paragraph-properties fo:padding="2cm"><style:background-image xl:href="${href}" style:repeat="stretch"/></style:paragraph-properties></style:style>`)),
  fillAlias: href => pkg(content(`<text:p><draw:frame draw:style-name="grX" svg:width="4cm" svg:height="2cm"><draw:text-box><text:p>y</text:p></draw:text-box></draw:frame></text:p>`),
    styles(`<office:styles><draw:fill-image draw:name="FI" xl:href="${href}"/><style:style style:name="grX" style:family="graphic"><style:graphic-properties draw:fill="bitmap" draw:fill-image-name="FI"/></style:style></office:styles>`, ` xmlns:xl="${XL}"`)),
  headerAlias: href => pkg(content(`<text:p>z</text:p>`),
    styles(`<office:master-styles><style:master-page style:name="Standard"><style:header><text:p><draw:frame svg:width="3cm" svg:height="1cm"><draw:image xl:href="${href}" xlink:show="embed" xlink:actuate="onLoad"><text:p/></draw:image></draw:frame></text:p></style:header></style:master-page></office:master-styles>`, ` xmlns:xl="${XL}"`)),
  imgAlias: href => pkg(content(`<text:p><draw:frame svg:width="3cm" svg:height="3cm"><draw:image xl:href="${href}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"><text:p/></draw:image></draw:frame></text:p>`, ` xmlns:xl="${XL}"`)),
  sectionAlias: href => pkg(content(`<text:p>hello</text:p><tz:section tz:name="leak"><tz:section-source xl:href="${href}" tz:filter-name="Text"/></tz:section>`, ` xmlns:xl="${XL}" xmlns:tz="${N.text}" xmlns:dz="${N.draw}"`)),
};

T("ODF-S01", "an aliased xlink prefix (xmlns:xl) on background, fill, header and inline images is refused", () => {
  for (const [k, mk] of Object.entries(P)) for (const href of ["file:///etc/passwd", "http://127.0.0.1:9/x.png", "Pictures/ok.png"]) refused(mk(href), k + " " + href);
  // the alias alone is enough: an unused xmlns:xl is refused too (honest writers never declare one)
  refused(pkg(content("<text:p>x</text:p>", ` xmlns:xl="${XL}"`)), "unused alias");
  refused(pkg(content("<text:p>x</text:p>"), styles("<office:styles/>", ` xmlns:l="${XL}"`)), "alias in styles.xml");
  refused([{ name: "mimetype", data: Buffer.from(O.MIME.odt) }, { name: "content.xml", data: Buffer.from(content("<text:p>x</text:p>")) }, { name: "meta.xml", data: Buffer.from(`${HEAD}<office:document-meta xmlns:office="${N.office}" xmlns:m="${N.meta}" office:version="1.3"><office:meta><m:template xlink:href="file:///x" xmlns:xlink="${XL}"/></office:meta></office:document-meta>`) }], "alias in meta.xml");
  // declared on an inner element only, shadowing nothing
  refused(pkg(content(`<text:p><draw:frame><draw:image xmlns:q="${XL}" q:href="file:///etc/passwd"/></draw:frame></text:p>`)), "alias declared on the element");
});

T("ODF-S02", "re-bound standard prefixes, default namespaces and near-miss namespace URIs are refused", () => {
  const cases = [
    [`<text:p><draw:frame xmlns:xlink="urn:evil"><draw:image xlink:href="Pictures/ok.png"/></draw:frame></text:p>`, "xlink re-bound inner"],
    [`<text:p xmlns:draw="${N.text}"><draw:p>x</draw:p></text:p>`, "draw bound to the text namespace"],
    [`<text:p xmlns:text="${N.draw}"><text:image/></text:p>`, "text re-bound to draw"],
    [`<text:p xmlns:office="${SCRIPT}"><office:event-listener/></text:p>`, "office bound to script"],
    [`<text:p xmlns:script="${N.office}"/>`, "script bound to office"],
    [`<text:p xmlns="${N.draw}"><image xmlns:xlink="${XL}" xlink:href="file:///etc/passwd"/></text:p>`, "default namespace"],
    [`<text:p xmlns:zz="urn:oasis:names:tc:opendocument:xmlns:drawing:1.1"><zz:image/></text:p>`, "a later ODF namespace version"],
    [`<text:p xmlns:zz="URN:OASIS:NAMES:TC:OPENDOCUMENT:XMLNS:DRAWING:1.0"><zz:image/></text:p>`, "upper case"],
    [`<text:p xmlns:zz="http://www.w3.org/1999/xlink "><draw:image zz:href="file:///etc/passwd"/></text:p>`, "trailing space"],
    [`<text:p xmlns:zz="http://openoffice.org/2000/drawing"><zz:image/></text:p>`, "legacy OpenOffice.org namespace"],
    [`<text:p xmlns:zz="http://www.w3.org/2000/svg"/>`, "svg near-miss"],
    [`<text:p xmlns:xml="urn:x"/>`, "xml re-bound"],
    [`<text:p xmlns:x="http://www.w3.org/XML/1998/namespace"/>`, "the xml namespace aliased"],
    [`<text:p xmlns:xmlns="urn:x"/>`, "xmlns declared"],
    [`<text:p xmlns:q=""/>`, "a prefix un-declared"],
    [`<text:p xmlns:q="&#104;ttp://www.w3.org/1999/xlink"><draw:image q:href="file:///x"/></text:p>`, "an entity-encoded alias"],
  ];
  for (const [body, why] of cases) refused(pkg(content(body)), why);
  refused(pkg(content("<text:p>x</text:p>"), styles(`<office:styles xmlns:style="${N.text}"/>`)), "re-bound in styles.xml");
  refused(pkg(content(`<text:p><und:x/></text:p>`)), "an undeclared prefix");
  refused(pkg(content(`<text:p a:b:c="1"/>`)), "a name with two colons");
  refused(pkg(content(`<text:p text:style-name="a" text:style-name="b"/>`)), "a repeated attribute");
  // the same document with canonical bindings is accepted
  const ok = O.clean(pkg(content(`<text:p><draw:frame><draw:image xlink:href="Pictures/ok.png"/></draw:frame></text:p>`)));
  assert.ok(out(ok).includes('xlink:href="Pictures/ok.png"'));
});

T("ODF-S03", "aliased script / event-listener, OLE object, DDE and section-source elements are refused (and removed when canonical)", () => {
  const aliased = [
    [`<o:scripts xmlns:o="urn:oasis:names:tc:opendocument:xmlns:office:1.0"/>`, "office aliased"],
    [`<text:p><s:event-listener xmlns:s="${SCRIPT}" s:event-name="dom:load" xlink:href="vnd.sun.star.script:Standard.M.X?language=Basic&amp;location=document"/></text:p>`, "script aliased"],
    [`<text:p><d:object xmlns:d="${N.draw}" xlink:href="./Object 1"/></text:p>`, "draw:object aliased"],
    [`<text:p><d:object-ole xmlns:d="${N.draw}" xlink:href="./Object 1"/></text:p>`, "draw:object-ole aliased"],
    [`<text:p><o:dde-source xmlns:o="${N.office}" o:dde-application="soffice" o:dde-topic="file:///etc/passwd"/></text:p>`, "office:dde-source aliased"],
    [`<t:dde-connection-decls xmlns:t="${N.text}"><t:dde-connection-decl t:name="x" o:dde-application="cmd" xmlns:o="${N.office}"/></t:dde-connection-decls>`, "DDE declarations aliased"],
    [`<t:section xmlns:t="${N.text}" t:name="s"><t:section-source xlink:href="file:///etc/passwd"/></t:section>`, "section-source aliased"],
    [`<text:p><f:form xmlns:f="${FORM}"/></text:p>`, "form aliased"],
    [`<text:p><text:a xmlns:office="${N.office}" xmlns:ev="${SCRIPT}"><ev:event-listener/></text:a></text:p>`, "event listener aliased under a link"],
  ];
  for (const [body, why] of aliased) refused(pkg(content(body)), why);
  // canonical forms are removed, with their subtrees
  const canon = O.clean(pkg(content(`<text:p>keep</text:p><text:section text:name="s"><text:section-source xlink:href="file:///etc/passwd"/></text:section><text:p><draw:frame><draw:object xlink:href="./Object 1"/></draw:frame><draw:frame><draw:object-ole xlink:href="./Object 2"/></draw:frame></text:p><text:dde-connection-decls><text:dde-connection-decl text:name="x" office:dde-application="cmd" office:dde-topic="t" office:dde-item="i"/></text:dde-connection-decls><office:event-listeners><script:event-listener script:language="ooo:script" xlink:href="vnd.sun.star.script:X"/></office:event-listeners><text:p><form:form/></text:p>`, ` xmlns:script="${SCRIPT}" xmlns:form="${FORM}"`)));
  const x = out(canon);
  for (const bad of ["section-source", "file:", "draw:object", "dde-", "event-listener", "vnd.sun.star", "form:", SCRIPT, FORM]) assert.ok(!x.includes(bad), "removed: " + bad + "\n" + x);
  assert.ok(x.includes("keep") && canon.stripped > 0);
});

T("ODF-S04", "URI attributes everywhere: only package pictures (and web links on text:a) survive", () => {
  const EXT = ["file:///etc/passwd", "http://127.0.0.1:9/p.png", "https://e.example/p.png", "  file:///etc/passwd", "FILE:///etc/passwd", "&#102;ile:///etc/passwd", "fi&#9;le:///etc/passwd",
    "smb://h/s/p.png", "ftp://h/p.png", "vnd.sun.star.pkg://x", "private:graphicrepository/x.png", "macro:///Standard.X", "data:image/svg+xml;base64,PHN2Zy8+", "../../etc/passwd", "/etc/passwd",
    "\\\\host\\share\\p.png", "Pictures/../../p.png", "Pictures/missing.png", "Pictures%2Fok.png", "C:\\x.png", "jar:file:///x!/y.png", ".uno:Open"];
  for (const e of EXT) {
    const auto = `<style:style style:name="P1" style:family="paragraph"><style:paragraph-properties><style:background-image xlink:href="${e}"/></style:paragraph-properties></style:style><text:list-style style:name="L1"><text:list-level-style-image text:level="1" xlink:href="${e}"/></text:list-style>`;
    const st = `<office:styles><draw:fill-image draw:name="FI" xlink:href="${e}"/><draw:marker draw:name="m" xlink:href="${e}"/></office:styles><office:master-styles><style:master-page style:name="Standard"><style:header><text:p><draw:frame><draw:image xlink:href="${e}"/></draw:frame></text:p></style:header><style:footer><style:footer-style/><text:p><text:a xlink:href="${e}">f</text:a></text:p></style:footer></style:master-page></office:master-styles><office:font-face-decls><style:font-face style:name="F"><svg:font-face-src><svg:font-face-uri xlink:href="${e}"/></svg:font-face-src></style:font-face></office:font-face-decls>`;
    const body = `<text:p text:style-name="P1" xml:base="${e}"><text:a xlink:href="${e}">link</text:a><text:bibliography-mark text:url="${e}">b</text:bibliography-mark><draw:frame><draw:image xlink:href="${e}"/></draw:frame><draw:custom-shape draw:engine="${e}"/><draw:frame draw:style-name="x" table:end-cell-address="'file:///etc/passwd'#$Sheet1.A1"/></text:p><table:table table:name="S" table:print-ranges="'file:///x.ods'#$S.A1"><table:table-row><table:table-cell table:formula="of:=WEBSERVICE(&quot;${e}&quot;)"><text:p>1</text:p></table:table-cell></table:table-row></table:table>`;
    const r = O.clean(pkg(content(body, "", auto), styles(st)));
    const all = out(r) + out(r, "styles.xml");
    const xs = [...all.matchAll(/\s([\w.-]+:[\w.-]+)="([^"]*)"/g)].filter(([, n]) => !n.startsWith("xmlns:"));
    const ext = e.trim();
    for (const [, n, v] of xs) {
      if (["xlink:href", "text:url", "draw:engine", "xml:base", "table:formula", "table:print-ranges", "table:end-cell-address"].includes(n)) assert.ok(v === "Pictures/ok.png" || (/^https?:\/\//.test(v) && v === ext), `${n}="${v}" survived (${e})`);
      assert.ok(!/file:|vnd\.sun|macro:|private:|smb:|ftp:|jar:|\.uno:|data:|passwd/i.test(v) && !v.includes("&#"), `${n}="${v}" survived (${e})`);
    }
    for (const el of ["style:background-image", "draw:fill-image", "text:list-level-style-image", "svg:font-face-uri", "draw:image", "draw:marker"]) assert.ok(!all.includes("<" + el), `<${el}> with ${e} is removed`);
  }
  // a link to the web survives on text:a, never on an image
  const ok = O.clean(pkg(content(`<text:p><text:a xlink:href="https://ok.example/">x</text:a><draw:frame><draw:image xlink:href="https://ok.example/i.png"/><draw:image xlink:href="Pictures/ok.png"/></draw:frame></text:p>`)));
  assert.ok(out(ok).includes('<text:a xlink:href="https://ok.example/">') && !out(ok).includes("i.png") && out(ok).includes('xlink:href="Pictures/ok.png"'));
  // processing instructions, foreign encodings, conditions that are formulas
  const pi = O.clean(pkg(content(`<?xml-stylesheet href="file:///etc/passwd"?><text:p>x</text:p>`).replace("<office:body>", '<office:body><?xml-stylesheet type="text/xsl" href="file:///x"?>')));
  assert.ok(!out(pi).includes("xml-stylesheet") && out(pi).startsWith(HEAD));
  refused(pkg(content("<text:p>x</text:p>").replace('encoding="UTF-8"', 'encoding="UTF-7"')), "UTF-7 declared");
  refused(pkg(content("<text:p>x</text:p>").replace('encoding="UTF-8"', 'encoding="ISO-8859-1"')), "Latin-1 declared");
  refused(pkg(" " + content("<text:p>x</text:p>")), "a misplaced XML declaration");
  const cond = O.clean(pkg(content("<text:p>x</text:p>"), styles(`<office:styles><number:number-style style:name="N0" xmlns:number="${N.number}"><style:map style:condition="value()&gt;=0" style:apply-style-name="N1"/><style:map style:condition="is-true-formula(WEBSERVICE(&quot;http://127.0.0.1:9/&quot;))" style:apply-style-name="N2"/></number:number-style></office:styles>`)));
  assert.ok(out(cond, "styles.xml").includes("value()&gt;=0") && !out(cond, "styles.xml").includes("WEBSERVICE") && !out(cond, "styles.xml").includes("N2"), "safe number-format conditions stay, formulas go");
  // unknown and unused namespaces are stripped with everything in them
  const un = O.clean(pkg(content(`<text:p>a<lo:x xmlns:lo="urn:other">secret</lo:x><text:span loext:y="1" xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0">b</text:span><plain>c</plain></text:p>`)));
  assert.ok(!/urn:other|loext|secret|<plain/.test(out(un)) && out(un).includes("<text:span>b</text:span>"), out(un));
});

/* ---------- S05: fuzz ---------- */
// An independent resolver: parse the output strictly, resolve every name with the in-scope declarations, and normalise
// namespace URIs the way LibreOffice may (any ODF version → 1.0, case, whitespace, legacy OpenOffice.org / W3C variants).
const CANON = Object.assign({}, N, { script: SCRIPT, form: FORM, dom: "http://www.w3.org/2001/xml-events", xforms: "http://www.w3.org/2002/xforms", ooo: "http://openoffice.org/2004/office", xml: "http://www.w3.org/XML/1998/namespace" });
function normUri(u) {
  const t = String(u).trim().toLowerCase();
  const m = /^urn:oasis:names:tc:opendocument:xmlns:([a-z-]+):\d+\.\d+$/.exec(t); if (m) return `urn:oasis:names:tc:opendocument:xmlns:${m[1]}:1.0`;
  const legacy = /^http:\/\/openoffice\.org\/2000\/([a-z]+)$/.exec(t); if (legacy) return `urn:oasis:names:tc:opendocument:xmlns:${legacy[1] === "drawing" ? "drawing" : legacy[1]}:1.0`;
  if (/^http:\/\/www\.w3\.org\/1999\/xlink\/?$/.test(t)) return XL;
  if (t === "http://www.w3.org/2000/svg") return N.svg;
  return t;
}
const PFX = Object.fromEntries(Object.entries(CANON).map(([p, u]) => [u, p]));
const DANGER_EL = new Set(["office:scripts", "office:script", "office:event-listeners", "script:event-listener", "presentation:event-listener", "office:dde-source", "text:dde-connection-decl", "text:dde-connection-decls",
  "text:section-source", "table:table-source", "draw:object", "draw:object-ole", "draw:plugin", "draw:applet", "draw:floating-frame", "office:forms", "form:form", "svg:font-face-uri", "office:binary-data", "meta:template", "text:execute-macro", "text:script"]);
function survivors(xml, kept) {
  const bad = [];
  const walk = (n, scope) => {
    if (n.name === "#text") return;
    const sc = Object.assign({}, scope);
    for (const [k, v] of Object.entries(n.attrs)) { if (k === "xmlns") sc[""] = v; else if (k.startsWith("xmlns:")) sc[k.slice(6)] = v; }
    const res = (qn, attr) => { const i = qn.indexOf(":"); const pre = i < 0 ? (attr ? null : "") : qn.slice(0, i); const local = i < 0 ? qn : qn.slice(i + 1); const uri = pre == null ? "" : normUri(sc[pre] || ""); return { uri, local, cn: (PFX[uri] || uri || "") + ":" + local }; };
    const el = res(n.name, false);
    if (DANGER_EL.has(el.cn) || [SCRIPT, FORM, CANON.dom, CANON.xforms, CANON.ooo].includes(el.uri)) bad.push("element " + el.cn);
    for (const [k, v] of Object.entries(n.attrs)) {
      if (k === "xmlns" || k.startsWith("xmlns:")) continue;
      const a = res(k, true), val = String(v).replace(/[\s\u0000-\u001f]/g, "");
      const isLink = el.cn === "text:a" || el.cn === "draw:a";
      if (a.local === "href" || /(url|uri|src)$/.test(a.local) || a.cn === "xml:base" || a.cn === "draw:engine") {
        if (!(kept.has(val) || (isLink && /^(https?:\/\/|mailto:|#)/i.test(val)))) bad.push(`${el.cn} ${a.cn}=${v}`);
      }
      if (/^(formula|expression)$/.test(a.local) || a.local.startsWith("dde-")) bad.push(`${el.cn} ${a.cn}`);
      if (/file:|vnd\.sun\.star|macro:|private:|smb:|\.uno:/i.test(val)) bad.push(`${el.cn} ${a.cn}=${v}`);
    }
    for (const c of n.children) walk(c, sc);
  };
  walk(parseXml(xml), { xml: CANON.xml });
  return bad;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// dangerous constructs: [nsKey, local, attrs: [[nsKey, local, value]], children]
const EXTV = ["file:///etc/passwd", "http://127.0.0.1:9/x.png", "vnd.sun.star.script:Standard.M.X?language=Basic&amp;location=document", "smb://h/s/x.png", "&#102;ile:///etc/passwd", " file:///x", "../../etc/passwd", "/etc/passwd", "data:image/svg+xml;base64,PHN2Zy8+", "Pictures/missing.png", "macro:///X"];
const CONSTRUCTS = [
  e => ["style", "background-image", [["xlink", "href", e]], []],
  e => ["draw", "fill-image", [["draw", "name", "FI"], ["xlink", "href", e]], []],
  e => ["draw", "frame", [], [["draw", "image", [["xlink", "href", e], ["xlink", "show", "embed"]], []]]],
  e => ["office", "event-listeners", [], [["script", "event-listener", [["script", "event-name", "dom:load"], ["xlink", "href", e]], []]]],
  e => ["script", "event-listener", [["script", "event-name", "dom:load"], ["xlink", "href", e]], []],
  e => ["draw", "object", [["xlink", "href", e]], []],
  e => ["draw", "object-ole", [["xlink", "href", e]], []],
  e => ["office", "dde-source", [["office", "dde-application", "cmd"], ["office", "dde-topic", e]], []],
  e => ["text", "dde-connection-decls", [], [["text", "dde-connection-decl", [["text", "name", "d"], ["office", "dde-application", "cmd"]], []]]],
  e => ["text", "section", [["text", "name", "s"]], [["text", "section-source", [["xlink", "href", e]], []]]],
  e => ["table", "table-cell", [["table", "formula", `of:=WEBSERVICE("${e}")`]], []],
  e => ["text", "list-level-style-image", [["text", "level", "1"], ["xlink", "href", e]], []],
  e => ["svg", "font-face-uri", [["xlink", "href", e]], []],
  e => ["form", "form", [["xlink", "href", e]], []],
  e => ["text", "a", [["xlink", "href", e]], []],
  e => ["draw", "plugin", [["xlink", "href", e]], []],
  e => ["office", "binary-data", [], []],
  e => ["text", "p", [["xml", "base", e]], [["draw", "image", [["xlink", "href", "x.png"]], []]]],
  e => ["draw", "custom-shape", [["draw", "engine", e]], []],
];
const NEAR = { xlink: ["http://www.w3.org/1999/xlink/", "HTTP://WWW.W3.ORG/1999/XLINK"], draw: ["urn:oasis:names:tc:opendocument:xmlns:drawing:1.2", "http://openoffice.org/2000/drawing"], text: ["urn:oasis:names:tc:opendocument:xmlns:text:1.3"], office: ["http://openoffice.org/2000/office"], script: ["http://openoffice.org/2000/script"] };
function fuzzDoc(r) {
  const pick = a => a[Math.floor(r() * a.length)];
  const keys = Object.keys(CANON).filter(k => k !== "xml");
  const alias = () => pick(["q", "x", "xl", "d", "s", "t", "o", "a1", "ns0", "l"]) + (r() < 0.3 ? Math.floor(r() * 9) : "");
  const binding = {}; // nsKey → {prefix, uri, where}
  const bind = k => {
    if (k === "xml") return { prefix: "xml", uri: CANON.xml, where: "none" };
    if (binding[k]) return binding[k];
    const roll = r(); let prefix = k, uri = CANON[k];
    if (roll < 0.2) prefix = alias();
    else if (roll < 0.26) prefix = pick(keys.filter(x => x !== k)); // another standard prefix
    else if (roll < 0.31) prefix = ""; // default namespace (elements only)
    if (r() < 0.1 && NEAR[k]) uri = pick(NEAR[k]);
    return (binding[k] = { prefix, uri, where: r() < 0.5 ? "root" : "inline" });
  };
  const decls = new Map(); // root declarations
  const render = ([ns, local, attrs, kids], depth = 0) => {
    const b = bind(ns); const inline = [];
    const q = (bb, l, isAttr) => { if (bb.prefix === "" && isAttr) { bb = Object.assign({}, bb, { prefix: alias() }); } if (bb.where === "inline" || bb.prefix === "" || isAttr) inline.push(bb); else decls.set(bb.prefix, bb.uri); return (bb.prefix ? bb.prefix + ":" : "") + l; };
    const name = q(b, local, false);
    const as = attrs.map(([an, al, v]) => `${q(bind(an), al, true)}="${v}"`);
    const ds = []; const seen = new Set();
    for (const bb of inline) { if (bb.prefix === "xml" || seen.has(bb.prefix)) continue; seen.add(bb.prefix); ds.push(bb.prefix ? `xmlns:${bb.prefix}="${bb.uri}"` : `xmlns="${bb.uri}"`); }
    // occasionally shadow a canonical prefix on a wrapper element
    const inner = kids.map(c => render(c, depth + 1)).join("");
    const tag = [name].concat(ds, as).join(" ");
    return `<${tag}>${inner}</${name}>`;
  };
  let body = ""; const n = 1 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) body += render(pick(CONSTRUCTS)(pick(EXTV)));
  if (r() < 0.25) body = `<text:p xmlns:${pick(["xlink", "draw", "text", "style"])}="${pick(Object.values(CANON))}">${body}</text:p>`;
  const extra = [...decls].filter(([p]) => !["office", "style", "text", "table", "draw", "svg", "fo", "xlink"].includes(p) || true).map(([p, u]) => p ? ` xmlns:${p}="${u}"` : "").join("");
  // the root keeps the standard declarations unless the fuzz re-declared one of those prefixes there
  const std = STD.split(" ").filter(d => !decls.has(d.slice(6, d.indexOf("=")))).join(" ");
  const where = r();
  const c = `${HEAD}<office:document-content ${std}${extra} office:version="1.3"><office:body><office:text>${where < 0.7 ? body : "<text:p>x</text:p>"}</office:text></office:body></office:document-content>`;
  const s = where >= 0.7 ? `${HEAD}<office:document-styles ${std}${extra} office:version="1.3"><office:styles>${body}</office:styles></office:document-styles>` : null;
  return pkg(c, s);
}
T("ODF-S05", "fuzz: random prefix / namespace permutations of dangerous constructs never survive clean()", () => {
  const n = +process.env.FUZZ_N || 4000, seed = +process.env.FUZZ_SEED || 0x5eed7;
  const r = rng(seed); const counts = { refused: 0, cleaned: 0, parseErrorsInOutput: 0, survived: 0 };
  for (let i = 0; i < n; i++) {
    const entries = fuzzDoc(r);
    let res;
    try { res = O.clean(entries); } catch (e) { if (e.code !== "odf_unsafe" && e.code !== "odf_invalid") throw e; counts.refused++; continue; }
    counts.cleaned++;
    for (const f of res.files.filter(x => x.name.endsWith(".xml") && x.name !== "META-INF/manifest.xml")) {
      const x = Buffer.from(f.data).toString("utf8");
      let bad; try { bad = survivors(x, new Set(["Pictures/ok.png"])); } catch (e) { counts.parseErrorsInOutput++; bad = ["unparsable output: " + e.message]; }
      if (bad.length) { counts.survived++; assert.fail(`case ${i} (seed ${seed}) survived: ${bad.join("; ")}\nINPUT: ${Buffer.from(entries.find(e => e.name === f.name).data).toString()}\nOUTPUT: ${x}`); }
    }
  }
  console.log(`    fuzz: ${n} documents (seed ${seed}): ${counts.refused} refused, ${counts.cleaned} cleaned, ${counts.survived} survived`);
  assert.ok(counts.refused > n / 10 && counts.cleaned > n / 10, "both outcomes are exercised: " + JSON.stringify(counts));
});

T("ODF-S06", "Trellis's own files pass unchanged; settings.xml and the old manifest never reach LibreOffice", () => {
  const MD = "# Title\n\nSome **bold** and [a link](https://example.com) and `code`.\n\n- a\n  - b\n- [x] done\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n> [!NOTE] n\n> body\n\n![pic](attachment:img1)\n\nNote[^n].\n\n[^n]: foot";
  const doc = D.fromMarkdown(MD, { title: "T", author: "A" });
  const files = [O.odt(doc, { images: { "attachment:img1": { bytes: PNG, type: "image/png" } } }),
    O.ods(D.sheetModel({ title: "S", sheets: [{ name: "file: notes", columns: [{ label: "A", type: "number" }, { label: "B", type: "date" }], rows: [[1, "2026-01-02"]], filter: true }, { name: "Other", columns: [{ label: "x" }], rows: [["=cmd|' /C calc'!A0"]] }] })),
    O.odp(D.slidesFromDoc(doc)), O.odp(D.slideModel({ title: "F", slides: [{ title: "Frame", bullets: ["a"], notes: "n", image: { bytes: PNG } }] }))];
  for (const bytes of files) {
    const ents = readZip(bytes); const r = O.clean(ents.map(e => ({ name: e.name, data: e.data })));
    assert.strictEqual(r.stripped, 0, "nothing stripped"); assert.deepStrictEqual(r.removed, []);
    for (const nm of ["content.xml", "styles.xml", "meta.xml"]) assert.strictEqual(out(r, nm), ents.find(e => e.name === nm).data.toString(), nm + " unchanged");
  }
  const evil = O.clean(pkg(content("<text:p>x</text:p>"), null, [{ name: "settings.xml", data: Buffer.from(`<office:document-settings xmlns:o="${N.office}" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"><config:config-item config:name="LoadReadonly">file:///etc/passwd</config:config-item></office:document-settings>`) },
    { name: "META-INF/manifest.xml", data: Buffer.from(`<manifest:manifest xmlns:m="${N.manifest}"><m:file-entry m:full-path="Basic/" m:media-type="file:///x"/></manifest:manifest>`) }]));
  assert.deepStrictEqual(evil.removed, ["settings.xml"]);
  const man = out(evil, "META-INF/manifest.xml"); assert.ok(!man.includes("Basic") && !man.includes("file:") && man.includes('manifest:full-path="content.xml"'), "the manifest is written fresh");
});

/* ---------- S07: real LibreOffice, default profile, no sandbox: the sanitiser alone ---------- */
const which = spawnSync("sh", ["-c", "command -v soffice || command -v libreoffice"], { encoding: "utf8" });
const SOFFICE = which.status === 0 ? which.stdout.trim() : "";
T("ODF-S07", "end to end with soffice: cleaned R7 payloads hold no local file and fetch nothing — skipped without soffice", async () => {
  if (!SOFFICE) { console.log("    (soffice not installed)"); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-odf-r7-"));
  const secret = path.join(dir, "secret.png"); fs.writeFileSync(secret, PNG);
  const hits = []; const srv = http.createServer((q, s) => { hits.push(q.url); s.setHeader("Content-Type", "image/png"); s.end(PNG); });
  await new Promise(res => srv.listen(0, "127.0.0.1", res)); const port = srv.address().port;
  try {
    // the pre-fix sanitiser kept the aliased payloads intact; with the fix they are refused, so send the canonical forms too
    // (which the sanitiser strips) and the aliased ones cleaned of the alias the way an attacker would retry (same result)
    const variants = [];
    for (const [k, mk] of Object.entries(P)) for (const href of [`file://${secret}`, `http://127.0.0.1:${port}/${k}`]) {
      const ents = mk(href);
      assert.throws(() => O.clean(ents), e => e.code === "odf_unsafe", k + " aliased is refused");
      variants.push([k, ents.map(e => ({ name: e.name, data: Buffer.from(Buffer.from(e.data).toString("latin1").replace(/ xmlns:xl="[^"]*"/g, "").replace(/ xmlns:tz="[^"]*"| xmlns:dz="[^"]*"/g, "").replace(/\bxl:/g, "xlink:").replace(/\btz:/g, "text:"), "latin1") }))]);
    }
    let k = 0;
    for (const [name, ents] of variants) {
      const cleaned = D.zip(O.clean(ents).files); const f = path.join(dir, `in${k}.odt`); fs.writeFileSync(f, cleaned);
      const r = spawnSync(SOFFICE, [`-env:UserInstallation=file://${path.join(dir, "profile")}`, "--headless", "--norestore", "--nolockcheck", "--convert-to", "pdf", "--outdir", path.join(dir, "out"), f], { encoding: "utf8", timeout: 120000, env: Object.assign({}, process.env, { http_proxy: "", https_proxy: "", HTTP_PROXY: "", HTTPS_PROXY: "", no_proxy: "*" }) });
      assert.strictEqual(r.status, 0, "soffice: " + r.stderr);
      const pdf = fs.readFileSync(path.join(dir, "out", `in${k}.pdf`)).toString("latin1");
      assert.ok(!/\/Subtype\s*\/Image/.test(pdf), `${name}: no image in the PDF`);
      k++;
    }
    await new Promise(res => setTimeout(res, 300));
    assert.deepStrictEqual(hits, [], "no request reached the local listener");
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

(async () => {
  let n = 0, fails = 0;
  for (const [id, name, fn] of tests) {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) continue;
    try { await fn(); n++; console.log(`  ok - ${id} ${name}`); } catch (e) { fails++; console.log(`FAIL ${id} ${name}\n${e && e.stack}`); }
  }
  console.log(`${n + fails} checks, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
