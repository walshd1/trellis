/* Trellis Office Open XML writers (CONTRACT.md "Office exports"): Word (.docx) and Excel (.xlsx) from the same models as
 * lib/odf.js (TrellisDocModel DocModel / SheetModel), written from the public ECMA-376 specification. Pure: a classic script in
 * the page (after lib/docmodel.js) and a CommonJS module in Node.
 *
 *   TrellisOoxml.docx(doc, opts?)   → Uint8Array   DocModel → .docx (styles, numbering, footnotes, hyperlinks, pictures, core props)
 *   TrellisOoxml.xlsx(sheet, opts?) → Uint8Array   SheetModel → .xlsx (typed cells, bold frozen header row, widths, autofilter)
 *   TrellisOoxml.MIME {docx, xlsx} / serial(cell) (Excel date serial of a "d" / "dt" cell)
 *   opts: {images: {src: {bytes, type}}, date: Date (ZIP entry time)}
 *
 * js/notes/citation-styles.js docxBytes(title, md, refs, heading) is TrellisOoxml.docx(TrellisDocModel.fromMarkdown(md, {title, refs,
 * refsHeading})): its paragraph styles (Title, Heading1-6, ListParagraph, Quote, Code, Bibliography) are kept.
 * Safety: text is escaped (TrellisDocModel.xml / attr); hyperlinks are http(s) / mailto relationships only; spreadsheet text is
 * always an inline string (t="inlineStr"), never a formula (no <f> element is ever written).
 * Loaded by the Lazy group "office" (js/notes/docs-io.js). Tests: test/ooxml.test.js (OOX-Uxx), test/office-export.smoke.js. */
import D from "./docmodel.js";
const { xml: X, attr: A } = D;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MIME = { docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
const NS = {
  w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main", r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  pic: "http://schemas.openxmlformats.org/drawingml/2006/picture", rel: "http://schemas.openxmlformats.org/package/2006/relationships",
  ct: "http://schemas.openxmlformats.org/package/2006/content-types", s: "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
};
const RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const CT = "application/vnd.openxmlformats-officedocument.";
/** @type {Record<string, string>} */
const IMG_CT = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp" };

/** docProps/core.xml: title, subject, description, keywords, author and the created / modified dates of the document. @param {any} meta */
function coreXml(meta) {
  /** @param {string} t @param {any} v */
  const el = (t, v) => (v ? `<${t}>${X(v)}</${t}>` : "");
  /** @param {string} t @param {any} v */
  const dt = (t, v) => (v ? `<dcterms:${t} xsi:type="dcterms:W3CDTF">${X(v)}</dcterms:${t}>` : "");
  return HEAD + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
    + el("dc:title", meta.title) + el("dc:subject", meta.subject) + el("dc:creator", meta.author) + el("cp:keywords", (meta.keywords || []).join(", ")) + el("dc:description", meta.description) + el("dc:language", meta.language)
    + dt("created", meta.created) + dt("modified", meta.modified) + `</cp:coreProperties>`;
}
/** docProps/app.xml: the generating application. @param {any} meta */
const appXml = meta => HEAD + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${X(meta.generator || "Trellis")}</Application></Properties>`;
/** A relationships part from [{id, type (short name or full URI), target, external?}]. @param {{id: string, type: string, target: string, external?: boolean}[]} list */
const rels = list => HEAD + `<Relationships xmlns="${NS.rel}">` + list.map(r => `<Relationship Id="${r.id}" Type="${r.type.startsWith("http") ? r.type : RT + r.type}" Target="${A(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`).join("") + `</Relationships>`;
/** _rels/.rels: the main part and the core and app properties. @param {string} main path of the main part */
const rootRels = main => rels([{ id: "rId1", type: "officeDocument", target: main }, { id: "rId2", type: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", target: "docProps/core.xml" }, { id: "rId3", type: "extended-properties", target: "docProps/app.xml" }]);
/** [Content_Types].xml: defaults for rels, xml and the image extensions used, and an override per part. @param {[string, string][]} overrides [part, type] @param {string[]} exts */
function contentTypes(overrides, exts) {
  return HEAD + `<Types xmlns="${NS.ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
    + [...new Set(exts)].map(e => `<Default Extension="${e}" ContentType="${IMG_CT[e]}"/>`).join("")
    + overrides.map(([part, type]) => `<Override PartName="${A(part)}" ContentType="${A(type)}"/>`).join("")
    + `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="${CT}extended-properties+xml"/></Types>`;
}

/* ---------------- DOCX ---------------- */
const TW_CM = 1440 / 2.54, EMU_CM = 360000, PX_CM = 2.54 / 96;
const TEXT_W = 21 - 2 * 2.54; // A4 with 1-inch margins (the sectPr below), cm
/** w:t text: tabs and line breaks become their own elements. @param {any} s */
const wText = s => String(s).split(/(\t|\n)/).map(p => (p === "\t" ? "<w:tab/>" : p === "\n" ? "<w:br/>" : p ? `<w:t xml:space="preserve">${X(p)}</w:t>` : "")).join("");
/** The WordprocessingML of a DocModel: document.xml body (headings, paragraphs, lists through numbering.xml, quotes, callouts, code, tables, images, footnotes, links) plus the relationship and media lists it needs. @param {any} doc DocModel @param {any} opts {images} */
function docxWriter(doc, opts) {
  const images = opts.images || {};
  const relList = /** @type {{id: string, type: string, target: string, external?: boolean}[]} */ ([{ id: "rId1", type: "styles", target: "styles.xml" }, { id: "rId2", type: "numbering", target: "numbering.xml" }, { id: "rId3", type: "settings", target: "settings.xml" }]);
  /** @param {string} type @param {string} target @param {boolean} [external] */
  const rid = (type, target, external) => { const id = "rId" + (relList.length + 1); relList.push({ id, type, target, external }); return id; };
  const links = new Map(); const linkRid = (/** @type {string} */ href) => { if (!links.has(href)) links.set(href, rid("hyperlink", href, true)); return links.get(href); };
  const media = /** @type {{name: string, rid: string, bytes: Uint8Array, ext: string, w: number, h: number}[]} */ ([]); const mediaBySrc = new Map(); let picN = 0;
  const footnotes = /** @type {string[]} */ ([]); const noteIds = new Map();
  const abstracts = /** @type {string[]} */ ([]); const nums = /** @type {string[]} */ ([]); const numByKey = new Map();
  /** @param {string[]} kinds @param {number} start */
  function numFor(kinds, start) {
    const key = kinds.join("") + "|" + start;
    if (numByKey.has(key)) return numByKey.get(key);
    const aid = abstracts.length; const numId = nums.length + 1;
    const BUL = ["•", "◦", "▪", "•", "◦", "▪", "•", "◦", "▪"], FMT = ["decimal", "lowerLetter", "lowerRoman", "decimal", "lowerLetter", "lowerRoman", "decimal", "lowerLetter", "lowerRoman"];
    abstracts.push(`<w:abstractNum w:abstractNumId="${aid}"><w:multiLevelType w:val="hybridMultilevel"/>` + Array.from({ length: 9 }, (_, lv) => {
      const k = kinds[lv] || "b"; const ind = `<w:pPr><w:ind w:left="${720 * (lv + 1)}" w:hanging="360"/></w:pPr>`;
      if (k === "n") return `<w:lvl w:ilvl="${lv}"><w:start w:val="${lv === 0 ? Math.max(0, start | 0) : 1}"/><w:numFmt w:val="${FMT[lv]}"/><w:lvlText w:val="%${lv + 1}."/><w:lvlJc w:val="left"/>${ind}</w:lvl>`;
      const ch = k === "c" ? "☐" : k === "x" ? "☑" : BUL[lv];
      return `<w:lvl w:ilvl="${lv}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${ch}"/><w:lvlJc w:val="left"/>${ind}<w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol"/></w:rPr></w:lvl>`;
    }).join("") + `</w:abstractNum>`);
    nums.push(`<w:num w:numId="${numId}"><w:abstractNumId w:val="${aid}"/></w:num>`);
    numByKey.set(key, numId); return numId;
  }
  /** @param {string} src @param {any} width @param {any} alt @param {number} maxW */
  function picture(src, width, alt, maxW) {
    let m = mediaBySrc.get(src);
    if (m === undefined) {
      const r = D.resource(src, images);
      m = r ? { name: `media/image${media.length + 1}.${r.ext}`, rid: "", bytes: r.bytes, ext: r.ext, w: r.width, h: r.height } : null;
      if (m) { m.rid = rid("image", m.name); media.push(m); }
      mediaBySrc.set(src, m);
    }
    if (!m) return "";
    let w = m.w ? m.w * PX_CM : 8, h = m.h && m.w ? (m.h / m.w) * w : w * 0.66;
    if (/^\d{1,3}%$/.test(String(width))) { const k = Math.min(100, parseInt(width, 10)) / 100; h = h * (maxW * k) / w; w = maxW * k; }
    else if (/^\d+$/.test(String(width))) { const nw = +width * PX_CM; h = h * nw / w; w = nw; }
    if (w > maxW) { h = h * maxW / w; w = maxW; }
    if (h > 22) { w = w * 22 / h; h = 22; }
    const cx = Math.round(w * EMU_CM), cy = Math.round(h * EMU_CM); picN++;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${picN}" name="Picture ${picN}" descr="${A(alt || "")}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${NS.a}" noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic xmlns:a="${NS.a}"><a:graphicData uri="${NS.pic}"><pic:pic xmlns:pic="${NS.pic}"><pic:nvPicPr><pic:cNvPr id="${picN}" name="image${picN}.${m.ext}" descr="${A(alt || "")}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${m.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  /** @param {any} r @param {string} [extra] */
  const rPr = (r, extra = "") => {
    let p = extra;
    if (r.code || r.math) p += `<w:rFonts w:ascii="${r.math ? "Cambria Math" : "Courier New"}" w:hAnsi="${r.math ? "Cambria Math" : "Courier New"}" w:cs="${r.math ? "Cambria Math" : "Courier New"}"/>`;
    if (r.b) p += "<w:b/><w:bCs/>"; if (r.i || r.math) p += "<w:i/><w:iCs/>"; if (r.s) p += "<w:strike/>";
    if (r.mark) p += '<w:highlight w:val="yellow"/>'; if (r.u) p += '<w:u w:val="single"/>'; // schema order: highlight, u, shd, vertAlign
    if (r.code) p += '<w:shd w:val="clear" w:color="auto" w:fill="EEEEEE"/>';
    if (r.sup) p += '<w:vertAlign w:val="superscript"/>'; else if (r.sub) p += '<w:vertAlign w:val="subscript"/>';
    return p ? `<w:rPr>${p}</w:rPr>` : "";
  };
  /** @param {any} rs @param {boolean} [inNote] */
  function runs(rs, inNote) {
    let out = "";
    for (const r of rs || []) {
      if (r.br) { out += "<w:r><w:br/></w:r>"; continue; }
      if (r.note != null) {
        const body = doc.notes && doc.notes[r.note];
        if (!body || inNote) { out += `<w:r>${wText("[^" + r.note + "]")}</w:r>`; continue; }
        if (noteIds.has(r.note)) { out += `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>${noteIds.get(r.note)}</w:t></w:r>`; continue; }
        const id = footnotes.length + 1; noteIds.set(r.note, id);
        footnotes.push(`<w:footnote w:id="${id}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>${runs(body, true)}</w:p></w:footnote>`);
        out += `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${id}"/></w:r>`; continue;
      }
      if (r.img != null) { out += picture(r.img, "", r.alt, 6) || `<w:r>${wText(r.alt ? "[" + r.alt + "]" : "")}</w:r>`; continue; }
      const href = r.href && /^(https?:|mailto:)/i.test(r.href) ? r.href : "";
      const run = `<w:r>${rPr(r, href ? '<w:rStyle w:val="Hyperlink"/>' : "")}${wText(r.text || "")}</w:r>`;
      out += href ? `<w:hyperlink r:id="${linkRid(href)}" w:history="1">${run}</w:hyperlink>` : run;
    }
    return out;
  }
  /** @type {Record<string, string>} */
  const JC = { left: "left", center: "center", right: "right", l: "left", c: "center", r: "right" };
  /** @param {string} style @param {string} content @param {{num?: {lvl: number, id: number}, extra?: string, align?: string}} [o] */
  const para = (style, content, o = {}) => {
    const pp = (style ? `<w:pStyle w:val="${style}"/>` : "") + (o.num ? `<w:numPr><w:ilvl w:val="${o.num.lvl}"/><w:numId w:val="${o.num.id}"/></w:numPr>` : "") + (o.extra || "") + (o.align && JC[o.align] ? `<w:jc w:val="${JC[o.align]}"/>` : "");
    return `<w:p>${pp ? `<w:pPr>${pp}</w:pPr>` : ""}${content}</w:p>`;
  };
  /** @param {any} list @param {number} depth @param {string[]} kinds */
  function levelKinds(list, depth, kinds) { if (depth >= 9) return kinds; if (!kinds[depth]) kinds[depth] = list.ordered ? "n" : "b"; list.items.forEach((/** @type {any} */ it) => (it.blocks || []).forEach((/** @type {any} */ b) => { if (b.t === "list") levelKinds(b, depth + 1, kinds); })); return kinds; }
  /** @param {any} list @param {any} ctx @param {number} depth @param {string[]} [kinds] @param {number} [start] */
  function listXml(list, ctx, depth, kinds, start) {
    if (depth === 0) { kinds = levelKinds(list, 0, []); start = list.start; }
    let out = "";
    for (const it of list.items) {
      const k = it.check == null ? /** @type {string[]} */ (kinds) : /** @type {string[]} */ (kinds).map((/** @type {string} */ x, /** @type {number} */ d) => (d === depth ? (it.check ? "x" : "c") : x));
      out += para("ListParagraph", runs(it.runs), { num: { lvl: Math.min(8, depth), id: numFor(k, /** @type {number} */ (list.ordered && depth === 0 ? start : 1)) } });
      for (const b of it.blocks || []) out += b.t === "list" ? listXml(b, ctx, depth + 1, kinds, start) : blocksXml([b], Object.assign({}, ctx, { pstyle: "ListParagraph", indent: 720 * (depth + 1) }));
    }
    return out;
  }
  /** @param {any} b @param {any} ctx */
  function tableXml(b, ctx) {
    const ncol = Math.max(1, ...b.rows.map((/** @type {any[]} */ r) => r.length)); const W = TEXT_W;
    let ws = (b.widths || []).slice(0, ncol).map((/** @type {number} */ px) => (px > 0 ? px * PX_CM : 0)); while (ws.length < ncol) ws.push(0);
    const fixed = ws.reduce((/** @type {number} */ a, /** @type {number} */ x) => a + x, 0), free = ws.filter((/** @type {number} */ x) => !x).length;
    ws = fixed > W || (free && fixed >= W) ? ws.map(() => W / ncol) : ws.map((/** @type {number} */ x) => x || (W - fixed) / free);
    const tw = ws.map((/** @type {number} */ w) => Math.round(w * TW_CM));
    let out = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${tw.reduce((/** @type {number} */ a, /** @type {number} */ x) => a + x, 0)}" w:type="dxa"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${tw.map((/** @type {number} */ w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;
    b.rows.forEach((/** @type {any[]} */ r, /** @type {number} */ ri) => {
      const head = ri === 0 && b.header;
      out += `<w:tr>${head ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}` + Array.from({ length: ncol }, (_, k) => {
        const c = r[k] || { runs: [] }; const rs = head ? (c.runs || []).map((/** @type {any} */ x) => (x.text != null ? Object.assign({}, x, { b: true }) : x)) : c.runs;
        return `<w:tc><w:tcPr><w:tcW w:w="${tw[k]}" w:type="dxa"/></w:tcPr>${para(head ? "TableHeading" : "TableContents", runs(rs), { align: (b.align || [])[k] })}</w:tc>`;
      }).join("") + "</w:tr>";
    });
    return out + "</w:tbl>";
  }
  /** @param {any[]} blocks @param {any} ctx */
  function blocksXml(blocks, ctx) {
    let out = "";
    const ind = ctx.indent ? `<w:ind w:left="${ctx.indent}"/>` : "";
    for (const b of blocks) {
      switch (b.t) {
        case "heading": out += para("Heading" + Math.min(6, b.level), runs(b.runs), { align: b.align }); break;
        case "para": out += para(ctx.pstyle, runs(b.runs), { align: b.align, extra: ind }); break;
        case "bib": out += para("Bibliography", runs(b.runs)); break;
        case "list": out += listXml(b, ctx, 0); break;
        case "quote": out += blocksXml(b.blocks, Object.assign({}, ctx, { pstyle: "Quote" })); break;
        case "callout": {
          const head = (b.icon ? `<w:r>${wText(b.icon + " ")}</w:r>` : "") + runs((b.title || []).map((/** @type {any} */ x) => (x.text != null ? Object.assign({}, x, { b: true }) : x)));
          if (head) out += para("Callout", head);
          out += b.blocks.length ? blocksXml(b.blocks, Object.assign({}, ctx, { pstyle: "Callout" })) : head ? "" : para("Callout", "");
          break;
        }
        case "code": out += (b.text === "" ? [""] : b.text.split("\n")).map((/** @type {string} */ ln) => para("Code", ln ? `<w:r>${wText(ln)}</w:r>` : "", { extra: ind })).join(""); break;
        case "math": out += para("Formula", `<w:r>${wText(b.tex)}</w:r>`); break;
        case "table": out += tableXml(b, ctx); break;
        case "hr": out += para("", "", { extra: '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="808080"/></w:pBdr>' }); break;
        case "image": {
          const pic = picture(b.src, b.width, b.alt, TEXT_W);
          if (pic) { out += para("", pic, { align: b.align || "center" }); if (b.alt) out += para("Caption", `<w:r>${wText(b.alt)}</w:r>`); }
          else { const href = D.safeHref(b.src); out += para(ctx.pstyle, runs([{ text: "[" + (b.alt || "Image") + "]", href: href || undefined }])); }
          break;
        }
        case "file": out += para(ctx.pstyle, runs([{ text: "📎 " + b.name, href: D.safeHref(b.src) || undefined }])); break;
        case "toggle": out += b.level ? para("Heading" + Math.min(6, b.level), runs(b.runs)) : para(ctx.pstyle, runs((b.runs || []).map((/** @type {any} */ x) => (x.text != null ? Object.assign({}, x, { b: true }) : x)))); out += blocksXml(b.blocks, ctx); break;
        case "columns": b.cols.forEach((/** @type {any[]} */ c) => { out += blocksXml(c, ctx); }); break;
      }
    }
    return out;
  }
  let body = (doc.meta.titleBlock && doc.meta.title ? para("Title", `<w:r>${wText(doc.meta.title)}</w:r>`) : "") + blocksXml(doc.blocks, { pstyle: "" });
  if (!body || body.endsWith("</w:tbl>")) body += "<w:p/>"; // a body ends with a paragraph before its section properties
  const document = HEAD + `<w:document xmlns:w="${NS.w}" xmlns:r="${NS.r}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}"><w:body>${body}`
    + `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  if (footnotes.length) rid("footnotes", "footnotes.xml");
  if (!abstracts.length) numFor(["b"], 1); // numbering.xml needs one definition to be valid
  const numbering = HEAD + `<w:numbering xmlns:w="${NS.w}">${abstracts.join("")}${nums.join("")}</w:numbering>`;
  const fnXml = HEAD + `<w:footnotes xmlns:w="${NS.w}" xmlns:r="${NS.r}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}"><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${footnotes.join("")}</w:footnotes>`;
  const settings = HEAD + `<w:settings xmlns:w="${NS.w}"><w:defaultTabStop w:val="720"/>${footnotes.length ? '<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr>' : ""}<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  return { document, numbering, footnotes: footnotes.length ? fnXml : null, settings, rels: rels(relList), media };
}
const W_STYLES = (() => {
  /** @param {string} id @param {string} name */
  const ps = (id, name, rpr = "", ppr = "", extra = "") => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${extra}${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}</w:style>`;
  const MONO = '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>';
  return HEAD + `<w:styles xmlns:w="${NS.w}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
    + `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>`
    + ps("Title", "Title", '<w:b/><w:sz w:val="40"/><w:szCs w:val="40"/>', '<w:spacing w:after="240"/>', '<w:next w:val="Normal"/><w:qFormat/>')
    + [32, 28, 24, 22, 22, 22].map((sz, k) => ps(`Heading${k + 1}`, `heading ${k + 1}`, `<w:b/><w:bCs/>${k >= 4 ? "<w:i/>" : ""}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`, `<w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${k}"/>`, '<w:next w:val="Normal"/><w:qFormat/>')).join("")
    + ps("ListParagraph", "List Paragraph", "", '<w:spacing w:after="60"/><w:ind w:left="720"/><w:contextualSpacing/>')
    + ps("Quote", "Quote", '<w:i/><w:iCs/><w:color w:val="404040"/>', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="999999"/></w:pBdr><w:ind w:left="720" w:right="720"/>')
    + ps("Callout", "Callout", "", '<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="9DB8D9"/><w:left w:val="single" w:sz="4" w:space="4" w:color="9DB8D9"/><w:bottom w:val="single" w:sz="4" w:space="4" w:color="9DB8D9"/><w:right w:val="single" w:sz="4" w:space="4" w:color="9DB8D9"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="EEF4FB"/><w:spacing w:after="0"/><w:ind w:left="144" w:right="144"/>')
    + ps("Code", "Code", MONO + '<w:sz w:val="19"/><w:szCs w:val="19"/>', '<w:shd w:val="clear" w:color="auto" w:fill="F4F4F4"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/>')
    + ps("Formula", "Formula", '<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:i/><w:color w:val="1F4E79"/>', '<w:jc w:val="center"/>')
    + ps("Caption", "caption", '<w:i/><w:sz w:val="18"/><w:szCs w:val="18"/>', '<w:jc w:val="center"/>', "<w:qFormat/>")
    + ps("TableContents", "Table Contents", "", '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>')
    + ps("TableHeading", "Table Heading", "<w:b/>", '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>')
    + ps("FootnoteText", "footnote text", '<w:sz w:val="18"/><w:szCs w:val="18"/>', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>')
    + ps("Bibliography", "Bibliography", "", '<w:ind w:left="720" w:hanging="720"/>')
    + `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>`
    + `<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>`
    + `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`
    + `<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:left w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:right w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="999999"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="999999"/></w:tblBorders></w:tblPr></w:style>`
    + `</w:styles>`;
})();
/** A DocModel as a .docx package (styles, numbering, footnotes, settings, properties, media). @param {any} doc DocModel @param {any} [opts] {images, date} @returns {Uint8Array} */
function docx(doc, opts = {}) {
  if (!doc || doc.kind !== "doc") throw new Error("docx: expects a DocModel (TrellisDocModel.fromMarkdown)");
  const w = docxWriter(doc, opts);
  const over = /** @type {[string, string][]} */ ([["/word/document.xml", CT + "wordprocessingml.document.main+xml"], ["/word/styles.xml", CT + "wordprocessingml.styles+xml"], ["/word/numbering.xml", CT + "wordprocessingml.numbering+xml"], ["/word/settings.xml", CT + "wordprocessingml.settings+xml"]]);
  if (w.footnotes) over.push(["/word/footnotes.xml", CT + "wordprocessingml.footnotes+xml"]);
  const files = /** @type {{name: string, data: string | Uint8Array}[]} */ ([
    { name: "[Content_Types].xml", data: contentTypes(over, w.media.map(m => m.ext)) },
    { name: "_rels/.rels", data: rootRels("word/document.xml") },
    { name: "word/document.xml", data: w.document },
    { name: "word/_rels/document.xml.rels", data: w.rels },
    { name: "word/styles.xml", data: W_STYLES },
    { name: "word/numbering.xml", data: w.numbering },
    { name: "word/settings.xml", data: w.settings },
  ]);
  if (w.footnotes) files.push({ name: "word/footnotes.xml", data: w.footnotes });
  w.media.forEach(m => files.push({ name: "word/" + m.name, data: m.bytes }));
  files.push({ name: "docProps/core.xml", data: coreXml(doc.meta) }, { name: "docProps/app.xml", data: appXml(doc.meta) });
  return D.zip(files, { date: opts.date });
}

/* ---------------- XLSX ---------------- */
const DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30);
/** Excel serial date of a "d" / "dt" cell (1900 date system; the wall-clock value, no time zone). @param {{t: string, v: any}} c */
function serial(c) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?$/.exec(c.v); if (!m) return null;
  const d = (Date.UTC(+m[1], +m[2] - 1, +m[3]) - EPOCH) / DAY;
  return m[4] ? d + (+m[4] * 3600 + +m[5] * 60 + +m[6]) / 86400 : d;
}
const { colName, quoteSheet } = D; // lib/docmodel.js
/** @param {string} ref @param {any} s @param {number} [style] */
const inlineStr = (ref, s, style) => `<c r="${ref}"${style ? ` s="${style}"` : ""} t="inlineStr"><is><t xml:space="preserve">${X(String(s).slice(0, 32767))}</t></is></c>`; // text: never a formula
/** One spreadsheet cell: number, boolean, date / date-time (as serial numbers with a date style) or an inline string (never a formula). @param {{t: string, v: any}} c @param {string} ref "B3" */
function cellXml(c, ref) {
  switch (c.t) {
    case "n": return `<c r="${ref}"><v>${A(String(c.v))}</v></c>`;
    case "b": return `<c r="${ref}" t="b"><v>${c.v ? 1 : 0}</v></c>`;
    case "d": case "dt": { const v = serial(c); return v == null ? inlineStr(ref, c.v) : `<c r="${ref}" s="${c.t === "d" ? 2 : 3}"><v>${Math.round(v * 1e8) / 1e8}</v></c>`; }
    case "e": return "";
    default: return inlineStr(ref, c.v);
  }
}
/** A SheetModel as an .xlsx package: one worksheet per sheet with a header row, column widths and an AutoFilter range when asked. @param {any} model SheetModel @param {any} [opts] {date} @returns {Uint8Array} */
function xlsx(model, opts = {}) {
  if (!model || model.kind !== "sheet") throw new Error("xlsx: expects a SheetModel (TrellisDocModel.sheetModel)");
  const sheets = model.sheets.map((/** @type {any} */ sh, /** @type {number} */ si) => {
    const ncol = sh.columns.length; const nrow = sh.rows.length + (ncol ? 1 : 0);
    const last = ncol ? colName(ncol - 1) + nrow : "A1";
    let x = HEAD + `<worksheet xmlns="${NS.s}" xmlns:r="${NS.r}"><dimension ref="A1${last === "A1" ? "" : ":" + last}"/><sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ""}>${ncol ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' : ""}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`;
    if (ncol) x += `<cols>${sh.columns.map((/** @type {any} */ c, /** @type {number} */ k) => `<col min="${k + 1}" max="${k + 1}" width="${Math.round(Math.max(4, (c.width || 2.5) / 0.1905) * 100) / 100}" customWidth="1"/>`).join("")}</cols>`;
    x += "<sheetData>";
    if (ncol) x += `<row r="1">${sh.columns.map((/** @type {any} */ c, /** @type {number} */ k) => (c.label ? inlineStr(colName(k) + "1", c.label, 1) : `<c r="${colName(k)}1" s="1"/>`)).join("")}</row>`;
    sh.rows.forEach((/** @type {any[]} */ r, /** @type {number} */ ri) => { const rn = ri + 2; x += `<row r="${rn}">${sh.columns.map((/** @type {any} */ c, /** @type {number} */ k) => cellXml(r[k] || { t: "e" }, colName(k) + rn)).join("")}</row>`; });
    x += "</sheetData>";
    if (sh.filter && ncol) x += `<autoFilter ref="A1:${last}"/>`;
    x += `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
    return { name: sh.name, xml: x, filter: sh.filter && ncol ? `${quoteSheet(sh.name)}!$A$1:$${colName(ncol - 1)}$${nrow}` : "" };
  });
  const defined = sheets.map((/** @type {any} */ s, /** @type {number} */ k) => (s.filter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${k}" hidden="1">${X(s.filter)}</definedName>` : "")).join("");
  const workbook = HEAD + `<workbook xmlns="${NS.s}" xmlns:r="${NS.r}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((/** @type {any} */ s, /** @type {number} */ k) => `<sheet name="${A(s.name)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join("")}</sheets>${defined ? `<definedNames>${defined}</definedNames>` : ""}</workbook>`;
  const wbRels = rels(sheets.map((/** @type {any} */ s, /** @type {number} */ k) => ({ id: "rId" + (k + 1), type: "worksheet", target: `worksheets/sheet${k + 1}.xml` })).concat([{ id: "rId" + (sheets.length + 1), type: "styles", target: "styles.xml" }]));
  const styles = HEAD + `<styleSheet xmlns="${NS.s}"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts>`
    + `<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>`
    + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6E6E6"/><bgColor indexed="64"/></patternFill></fill></fills>`
    + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
    + `<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>`
    + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const over = /** @type {[string, string][]} */ ([["/xl/workbook.xml", CT + "spreadsheetml.sheet.main+xml"], ["/xl/styles.xml", CT + "spreadsheetml.styles+xml"]].concat(sheets.map((/** @type {any} */ s, /** @type {number} */ k) => [`/xl/worksheets/sheet${k + 1}.xml`, CT + "spreadsheetml.worksheet+xml"])));
  const files = [
    { name: "[Content_Types].xml", data: contentTypes(over, []) },
    { name: "_rels/.rels", data: rootRels("xl/workbook.xml") },
    { name: "xl/workbook.xml", data: workbook },
    { name: "xl/_rels/workbook.xml.rels", data: wbRels },
    { name: "xl/styles.xml", data: styles },
  ].concat(sheets.map((/** @type {any} */ s, /** @type {number} */ k) => ({ name: `xl/worksheets/sheet${k + 1}.xml`, data: s.xml })));
  files.push({ name: "docProps/core.xml", data: coreXml(model.meta) }, { name: "docProps/app.xml", data: appXml(model.meta) });
  return D.zip(files, { date: opts.date });
}

export { docx, xlsx, serial, MIME, colName };
export default { docx, xlsx, serial, MIME, colName };
