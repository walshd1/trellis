/* Checkers for the office-export tests (test/odf.test.js, test/ooxml.test.js, test/office-export.smoke.js). Not a suite.
 *   parseXml(text)          strict XML 1.0 well-formedness + namespaces → {name, attrs, children, text} tree (throws)
 *   readZip(bytes)          → [{name, method, extraLen, crcOk, data}] in archive order (stored or deflated; CRCs checked)
 *   checkOdf(bytes, kind)   ODF "schema essentials" for odt / ods / odp → {entries, parts: {name: tree}, xml: {name: text}}
 *   find(tree, name) / findAll(tree, name) / textOf(tree)
 * No packages: Node built-ins only (zlib for deflated entries LibreOffice writes). */
"use strict";
const zlib = require("node:zlib");
const assert = require("node:assert");

const NAME = /^[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?$/;
const BAD_CHAR = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/u;
const PREDEF = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decodeRefs(s, where) {
  return s.replace(/&([^;]*);?/g, (m, e) => {
    if (!m.endsWith(";")) throw new Error(`bare & in ${where}`);
    if (Object.hasOwn(PREDEF, e)) return PREDEF[e];
    let n;
    if (/^#x[0-9a-fA-F]+$/.test(e)) n = parseInt(e.slice(2), 16); else if (/^#[0-9]+$/.test(e)) n = parseInt(e.slice(1), 10);
    else throw new Error(`unknown entity &${e}; in ${where}`);
    const c = String.fromCodePoint(n); if (BAD_CHAR.test(c)) throw new Error(`character reference to an illegal character in ${where}`);
    return c;
  });
}
/** Strict well-formedness: one root, matched tags, quoted unique attributes, valid references and characters, no DTD, every
    prefix declared. */
function parseXml(src) {
  if (typeof src !== "string") src = Buffer.from(src).toString("utf8");
  if (BAD_CHAR.test(src)) throw new Error("illegal XML character at " + src.search(BAD_CHAR));
  let i = 0;
  if (src.startsWith("<?xml")) {
    const e = src.indexOf("?>"); const decl = src.slice(0, e + 2);
    if (!/^<\?xml\s+version="1\.[0-9]"(\s+encoding="[A-Za-z][\w.-]*")?(\s+standalone="(yes|no)")?\s*\?>$/.test(decl)) throw new Error("bad XML declaration: " + decl);
    i = e + 2;
  }
  const misc = () => {
    for (;;) {
      const ws = /^\s*/.exec(src.slice(i))[0]; i += ws.length;
      if (src.startsWith("<!--", i)) { const e = src.indexOf("-->", i + 4); if (e < 0 || src.slice(i + 4, e).includes("--")) throw new Error("bad comment"); i = e + 3; continue; }
      if (src.startsWith("<?", i)) { const e = src.indexOf("?>", i); if (e < 0) throw new Error("bad PI"); i = e + 2; continue; }
      if (src.startsWith("<!", i)) throw new Error("DTD / declarations are not allowed");
      return;
    }
  };
  misc();
  if (src[i] !== "<") throw new Error("no root element");
  const stack = []; let root = null; const nsStack = [{ xml: "http://www.w3.org/XML/1998/namespace" }];
  const resolve = (qn, isAttr) => { const k = qn.indexOf(":"); if (k < 0) return; const pre = qn.slice(0, k); if (pre === "xmlns") return; for (let s = nsStack.length - 1; s >= 0; s--) if (Object.hasOwn(nsStack[s], pre)) return; throw new Error(`undeclared prefix ${pre} on ${isAttr ? "attribute" : "element"} ${qn}`); };
  while (i < src.length) {
    if (src.startsWith("<!--", i)) { const e = src.indexOf("-->", i + 4); if (e < 0 || src.slice(i + 4, e).includes("--")) throw new Error("bad comment"); i = e + 3; continue; }
    if (src.startsWith("<![CDATA[", i)) { if (!stack.length) throw new Error("CDATA outside the root"); const e = src.indexOf("]]>", i); if (e < 0) throw new Error("unterminated CDATA"); stack[stack.length - 1].text += src.slice(i + 9, e); i = e + 3; continue; }
    if (src.startsWith("<?", i)) { const e = src.indexOf("?>", i); if (e < 0) throw new Error("bad PI"); i = e + 2; continue; }
    if (src.startsWith("</", i)) {
      const m = /^<\/([^\s>]+)\s*>/.exec(src.slice(i)); if (!m) throw new Error("bad end tag at " + i);
      const top = stack.pop(); if (!top || top.name !== m[1]) throw new Error(`mismatched end tag </${m[1]}> for <${top ? top.name : "none"}> at ${i}`);
      nsStack.pop(); i += m[0].length;
      if (!stack.length) { root = top; misc(); if (i < src.length) throw new Error("content after the root element"); break; }
      continue;
    }
    if (src[i] === "<") {
      const m = /^<([^\s/>]+)/.exec(src.slice(i)); if (!m || !NAME.test(m[1])) throw new Error("bad element name at " + i + ": " + src.slice(i, i + 30));
      let j = i + m[0].length; const attrs = {}; const ns = {};
      for (;;) {
        const w = /^\s*/.exec(src.slice(j))[0]; j += w.length;
        if (src.startsWith("/>", j) || src[j] === ">") break;
        if (!w) throw new Error("missing space between attributes at " + j);
        const a = /^([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/.exec(src.slice(j)); if (!a || !NAME.test(a[1])) throw new Error("bad attribute at " + j + ": " + src.slice(j, j + 40));
        const raw = a[3] != null ? a[3] : a[4]; if (raw.includes("<")) throw new Error("< in attribute value");
        if (Object.hasOwn(attrs, a[1])) throw new Error("duplicate attribute " + a[1]);
        attrs[a[1]] = decodeRefs(raw, "attribute " + a[1]);
        if (a[1].startsWith("xmlns:")) ns[a[1].slice(6)] = attrs[a[1]];
        j += a[0].length;
      }
      nsStack.push(ns); resolve(m[1], false); Object.keys(attrs).forEach(k => resolve(k, true));
      const node = { name: m[1], attrs, children: [], text: "" };
      if (stack.length) stack[stack.length - 1].children.push(node); else if (root) throw new Error("two root elements");
      if (src.startsWith("/>", j)) { i = j + 2; nsStack.pop(); if (!stack.length) { root = node; misc(); if (i < src.length) throw new Error("content after the root element"); break; } continue; }
      stack.push(node); i = j + 1; continue;
    }
    const e = src.indexOf("<", i); const t = src.slice(i, e < 0 ? src.length : e);
    if (!stack.length) { if (t.trim()) throw new Error("text outside the root"); i += t.length; continue; }
    if (t.includes("]]>")) throw new Error("]]> in text");
    const node = stack[stack.length - 1]; const txt = decodeRefs(t, "text of " + node.name); node.text += txt; node.children.push({ name: "#text", text: txt });
    i += t.length;
  }
  if (stack.length || !root) throw new Error("unclosed element " + (stack.length ? stack[stack.length - 1].name : ""));
  return root;
}
const findAll = (n, name, out = []) => { if (n.name === name) out.push(n); (n.children || []).forEach(c => findAll(c, name, out)); return out; };
const find = (n, name) => findAll(n, name)[0] || null;
const textOf = n => (n.name === "#text" ? n.text : n.name === "text:s" ? " ".repeat(+(n.attrs["text:c"] || 1)) : n.name === "text:tab" ? "\t" : n.name === "text:line-break" ? "\n" : (n.children || []).map(textOf).join(""));

let CRC;
const crc32 = b => { if (!CRC) CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** Entries of a ZIP from its local headers, cross-checked with the central directory. */
function readZip(bytes) {
  const b = Buffer.from(bytes); const out = []; let p = 0;
  while (b.readUInt32LE(p) === 0x04034b50) {
    const flags = b.readUInt16LE(p + 6), method = b.readUInt16LE(p + 8), crc = b.readUInt32LE(p + 14), csize = b.readUInt32LE(p + 18), size = b.readUInt32LE(p + 22), nl = b.readUInt16LE(p + 26), xl = b.readUInt16LE(p + 28);
    assert.ok(!(flags & 8), "no data descriptors");
    const name = b.slice(p + 30, p + 30 + nl).toString("utf8"); const raw = b.slice(p + 30 + nl + xl, p + 30 + nl + xl + csize);
    const data = method === 0 ? raw : zlib.inflateRawSync(raw);
    assert.strictEqual(data.length, size, name + ": size");
    out.push({ name, method, extraLen: xl, crcOk: crc32(data) === crc, data, offset: p });
    p += 30 + nl + xl + csize;
  }
  assert.strictEqual(b.readUInt32LE(p), 0x02014b50, "central directory follows the entries");
  const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  assert.ok(eocd > 0, "end record"); assert.strictEqual(b.readUInt16LE(eocd + 10), out.length, "entry count in the end record");
  let c = b.readUInt32LE(eocd + 16);
  for (const e of out) { assert.strictEqual(b.readUInt32LE(c), 0x02014b50); const nl = b.readUInt16LE(c + 28); assert.strictEqual(b.slice(c + 46, c + 46 + nl).toString("utf8"), e.name, "central name order"); assert.strictEqual(b.readUInt32LE(c + 42), e.offset, e.name + ": offset"); c += 46 + nl + b.readUInt16LE(c + 30) + b.readUInt16LE(c + 32); }
  return out;
}

const MIME = { odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation" };
const BODY = { odt: "office:text", ods: "office:spreadsheet", odp: "office:presentation" };
const REF_ATTRS = ["text:style-name", "table:style-name", "draw:style-name", "presentation:style-name", "style:parent-style-name", "text:style-override", "table:default-cell-style-name", "style:data-style-name", "style:page-layout-name", "draw:master-page-name", "style:master-page-name", "text:visited-style-name", "style:next-style-name"];
const DEF_ELS = ["style:style", "text:list-style", "style:page-layout", "style:master-page", "number:date-style", "number:boolean-style", "number:number-style", "number:time-style", "number:text-style"];
/** ODF package essentials (OpenDocument 1.3 part 2 §3, part 3): a strict structural check. */
function checkOdf(bytes, kind) {
  const entries = readZip(bytes);
  const first = entries[0];
  assert.strictEqual(first.name, "mimetype", "mimetype is the first entry");
  assert.strictEqual(first.method, 0, "mimetype is stored"); assert.strictEqual(first.extraLen, 0, "mimetype has no extra field");
  assert.strictEqual(first.data.toString("ascii"), MIME[kind], "mimetype content");
  entries.forEach(e => assert.ok(e.crcOk, e.name + ": CRC"));
  assert.strictEqual(new Set(entries.map(e => e.name)).size, entries.length, "unique entry names");
  const xml = {}, parts = {};
  for (const e of entries) if (e.name.endsWith(".xml")) { xml[e.name] = e.data.toString("utf8"); parts[e.name] = parseXml(xml[e.name]); }
  for (const nm of ["content.xml", "styles.xml", "meta.xml", "META-INF/manifest.xml"]) assert.ok(parts[nm], nm + " present");
  // manifest: "/" with the package type, then exactly the other files
  const man = parts["META-INF/manifest.xml"]; assert.strictEqual(man.name, "manifest:manifest"); assert.strictEqual(man.attrs["manifest:version"], "1.3");
  const fe = findAll(man, "manifest:file-entry");
  const root = fe.find(f => f.attrs["manifest:full-path"] === "/"); assert.ok(root, "manifest root entry"); assert.strictEqual(root.attrs["manifest:media-type"], MIME[kind]); assert.strictEqual(root.attrs["manifest:version"], "1.3");
  const listed = fe.filter(f => f !== root).map(f => f.attrs["manifest:full-path"]).sort();
  const files = entries.map(e => e.name).filter(n => n !== "mimetype" && n !== "META-INF/manifest.xml").sort();
  assert.deepStrictEqual(listed, files, "the manifest lists every file");
  fe.filter(f => f !== root).forEach(f => { const p = f.attrs["manifest:full-path"]; const t = f.attrs["manifest:media-type"]; if (p.endsWith(".xml")) assert.strictEqual(t, "text/xml", p); else if (p.startsWith("Pictures/")) assert.ok(/^image\//.test(t), p + " " + t); });
  // roots, version, body
  const c = parts["content.xml"], s = parts["styles.xml"], m = parts["meta.xml"];
  assert.strictEqual(c.name, "office:document-content"); assert.strictEqual(s.name, "office:document-styles"); assert.strictEqual(m.name, "office:document-meta");
  [c, s, m].forEach(r => assert.strictEqual(r.attrs["office:version"], "1.3", r.name + " office:version"));
  for (const [r, pre] of [[c, ["office", "style", "text", "table", "draw", "fo", "xlink", "svg"]], [s, ["office", "style", "fo"]], [m, ["office", "meta", "dc"]]]) pre.forEach(p => assert.ok(r.attrs["xmlns:" + p], `${r.name} declares ${p}`));
  const body = find(c, "office:body"); assert.ok(body, "office:body"); assert.strictEqual(body.children.filter(x => x.name !== "#text").map(x => x.name).join(), BODY[kind], "body kind");
  assert.ok(find(m, "office:meta"), "office:meta");
  // every referenced style exists (content may use the common styles and master pages of styles.xml)
  const defs = el => new Set(DEF_ELS.flatMap(d => findAll(el, d)).map(x => x.attrs["style:name"]).filter(Boolean));
  const common = new Set([...defs(find(s, "office:styles") || { children: [] }), ...defs(find(s, "office:master-styles") || { children: [] })]);
  const sAuto = defs(find(s, "office:automatic-styles") || { children: [] }), cAuto = defs(find(c, "office:automatic-styles") || { children: [] });
  const check = (tree, known, label) => { const walk = n => { REF_ATTRS.forEach(a => { if (n.attrs && n.attrs[a] != null) assert.ok(known.has(n.attrs[a]), `${label}: ${n.name} ${a}="${n.attrs[a]}" refers to a defined style`); }); (n.children || []).forEach(walk); }; walk(tree); };
  check(c, new Set([...common, ...cAuto]), "content.xml"); check(s, new Set([...common, ...sAuto]), "styles.xml");
  // pictures referenced exist; no formulas anywhere
  findAll(c, "draw:image").forEach(im => { assert.ok(files.includes(im.attrs["xlink:href"]), "picture " + im.attrs["xlink:href"] + " is in the package"); });
  assert.ok(!/table:formula=/.test(xml["content.xml"]), "no table:formula");
  if (kind === "ods") {
    findAll(c, "table:table").forEach(t => {
      const ncol = findAll(t, "table:table-column").length;
      findAll(t, "table:table-row").forEach(r => assert.strictEqual(r.children.filter(x => x.name === "table:table-cell").length, ncol, "every row has one cell per column"));
      findAll(t, "table:table-cell").forEach(cell => {
        const vt = cell.attrs["office:value-type"];
        if (vt === "float") assert.ok(isFinite(+cell.attrs["office:value"]), "float value");
        if (vt === "date") assert.ok(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/.test(cell.attrs["office:date-value"]), "date value " + cell.attrs["office:date-value"]);
        if (vt === "boolean") assert.ok(/^(true|false)$/.test(cell.attrs["office:boolean-value"]), "boolean value");
        if (vt) assert.ok(["float", "date", "boolean", "string", "percentage", "currency", "time"].includes(vt), "value type " + vt);
      });
    });
  }
  if (kind === "odp") findAll(c, "draw:page").forEach(pg => assert.ok(pg.attrs["draw:master-page-name"], "a slide names its master page"));
  return { entries, parts, xml };
}

module.exports = { parseXml, readZip, checkOdf, find, findAll, textOf, crc32 };
