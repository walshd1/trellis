/* Trellis OpenDocument writers (CONTRACT.md "Office exports"): ODF 1.3 text, spreadsheet and presentation packages, written
 * from the public OASIS specification (OpenDocument v1.3, parts 2 and 3). No LibreOffice code. Pure: a classic script in the
 * page (after lib/docmodel.js) and a CommonJS module in Node (the sync server vendors it as vendor/odf.js).
 *
 *   TrellisOdf.odt(doc, opts?)    → Uint8Array   DocModel (TrellisDocModel.fromMarkdown) → .odt
 *   TrellisOdf.ods(sheet, opts?)  → Uint8Array   SheetModel (TrellisDocModel.sheetModel) → .ods, one table per sheet
 *   TrellisOdf.odp(slides, opts?) → Uint8Array   SlideModel (TrellisDocModel.slideModel / slidesFromDoc) → .odp
 *   TrellisOdf.clean(entries)     → {files, kind, mime, removed}   sanitise an ODF package before LibreOffice converts it
 *   TrellisOdf.MIME {odt, ods, odp} / EXT / kindOf(mime) / NS (namespace URIs)
 *   opts: {images: {src: {bytes, type}}, date: Date (ZIP entry time)}
 *
 * Packages: "mimetype" first, stored, no extra field; META-INF/manifest.xml lists every other entry with its media type;
 * content.xml, styles.xml and meta.xml carry office:version="1.3".
 *
 * Presentations for callers other than outlines (the whiteboard's frames, later): build a SlideModel directly —
 *   TrellisOdf.odp(TrellisDocModel.slideModel({title, created, slides: [{title, bullets: ["text" | {text, level}],
 *     notes: "speaker notes", image: {bytes: Uint8Array (PNG / JPEG / GIF / WebP / BMP), type?, width?, height? (px)}}]}))
 *   A slide with an image puts it on the right (on the whole slide when it has no bullets), scaled to fit and kept in
 *   proportion; notes become the slide's speaker notes; more than 12 bullets continue on a second slide.
 *
 * Safety: all user text is escaped (TrellisDocModel.xml / attr); links keep http(s), mailto and #fragments only; spreadsheet
 * text is always a string cell (office:value-type="string") and no cell ever carries table:formula, so "=cmd|…" stays text.
 * Loaded by the Lazy group "office" (js/notes/docs-io.js) and vendored to the server.
 * Tests: test/odf.test.js (ODF-Uxx), test/odf-sanitiser.test.js, test/office-export.smoke.js. */
import D from "./docmodel.js";
const { xml: X, attr: A } = D;
/** @typedef {{name: string, bytes: Uint8Array, type: string, w?: number, h?: number}} Pic a picture stored in the package */
/** @type {Record<string, string>} */
const NS = {
  office: "urn:oasis:names:tc:opendocument:xmlns:office:1.0", style: "urn:oasis:names:tc:opendocument:xmlns:style:1.0",
  text: "urn:oasis:names:tc:opendocument:xmlns:text:1.0", table: "urn:oasis:names:tc:opendocument:xmlns:table:1.0",
  draw: "urn:oasis:names:tc:opendocument:xmlns:drawing:1.0", fo: "urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0",
  xlink: "http://www.w3.org/1999/xlink", dc: "http://purl.org/dc/elements/1.1/", meta: "urn:oasis:names:tc:opendocument:xmlns:meta:1.0",
  number: "urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0", svg: "urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0",
  presentation: "urn:oasis:names:tc:opendocument:xmlns:presentation:1.0", manifest: "urn:oasis:names:tc:opendocument:xmlns:manifest:1.0",
};
const MIME = { odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation" };
const EXT = { [MIME.odt]: "odt", [MIME.ods]: "ods", [MIME.odp]: "odp" };
/** @param {any} mime */
const kindOf = mime => EXT[String(mime || "").trim()] || "";
const VER = "1.3";
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
/** @param {string[]} keys */
const nsDecl = keys => keys.map(k => ` xmlns:${k}="${NS[k]}"`).join("");
const DOC_NS = ["office", "style", "text", "table", "draw", "fo", "xlink", "dc", "meta", "number", "svg", "presentation"];
const FONTS = `<office:font-face-decls><style:font-face style:name="Liberation Sans" svg:font-family="&apos;Liberation Sans&apos;" style:font-family-generic="swiss" style:font-pitch="variable"/><style:font-face style:name="Liberation Serif" svg:font-family="&apos;Liberation Serif&apos;" style:font-family-generic="roman" style:font-pitch="variable"/><style:font-face style:name="Liberation Mono" svg:font-family="&apos;Liberation Mono&apos;" style:font-family-generic="modern" style:font-pitch="fixed"/></office:font-face-decls>`;
/** @param {number} v */
const cm = v => (Math.round(v * 1000) / 1000) + "cm";

/* ---------------- package ---------------- */
/** @param {any} meta */
function metaXml(meta) {
  /** @param {string} tag @param {any} v */
  const el = (tag, v) => (v ? `<${tag}>${X(v)}</${tag}>` : "");
  /** @param {any} v */
  const strip = v => String(v || "").replace(/Z$/, ""); // xs:dateTime; local wall-clock reading is fine for display
  return HEAD + `<office:document-meta${nsDecl(["office", "meta", "dc", "xlink"])} office:version="${VER}"><office:meta>`
    + `<meta:generator>${X(meta.generator || "Trellis")}</meta:generator>` + el("dc:title", meta.title) + el("dc:subject", meta.subject) + el("dc:description", meta.description)
    + (meta.keywords || []).map((/** @type {string} */ k) => el("meta:keyword", k)).join("") + el("meta:initial-creator", meta.author) + el("dc:creator", meta.author)
    + el("meta:creation-date", strip(meta.created)) + el("dc:date", strip(meta.modified)) + el("dc:language", meta.language)
    + `</office:meta></office:document-meta>`;
}
/** META-INF/manifest.xml: the package's media type and an entry with its media type for every other file. @param {string} mime @param {{name: string, type: string}[]} entries */
function manifestXml(mime, entries) {
  return HEAD + `<manifest:manifest xmlns:manifest="${NS.manifest}" manifest:version="${VER}">`
    + `<manifest:file-entry manifest:full-path="/" manifest:version="${VER}" manifest:media-type="${A(mime)}"/>`
    + entries.map(e => `<manifest:file-entry manifest:full-path="${A(e.name)}" manifest:media-type="${A(e.type)}"/>`).join("")
    + `</manifest:manifest>`;
}
/** ZIP of an ODF package: mimetype first, then the XML parts and pictures, manifest listing every file. @param {string} mime @param {[string, string][]} parts @param {Pic[]} pictures @param {any} [opts] */
function pack(mime, parts, pictures, opts = {}) {
  const files = /** @type {{name: string, data: string | Uint8Array}[]} */ ([{ name: "mimetype", data: mime }]);
  const listed = [];
  for (const [name, data] of parts) { files.push({ name, data }); listed.push({ name, type: "text/xml" }); }
  for (const p of pictures) { files.push({ name: p.name, data: p.bytes }); listed.push({ name: p.name, type: p.type }); }
  files.push({ name: "META-INF/manifest.xml", data: manifestXml(mime, listed) });
  return D.zip(files, { date: opts.date });
}

/* ---------------- shared text: runs → ODF paragraph content ---------------- */
/** Escaped text with ODF whitespace: runs of spaces as text:s, tabs and line breaks as elements. @param {any} s @param {boolean} [atStart] */
function ws(s, atStart) {
  let t = X(s).replace(/\t/g, "<text:tab/>").replace(/\n/g, "<text:line-break/>").replace(/ {2,}/g, m => " " + `<text:s text:c="${m.length - 1}"/>`);
  if (atStart && t.startsWith(" ")) t = "<text:s/>" + t.slice(1);
  return t;
}
const SPAN_ORDER = ["b", "i", "u", "s", "code", "mark", "sup", "sub", "math"];
/** Automatic styles registry (text spans, paragraphs with alignment, list styles, frames …) for one document. */
function styleBook() {
  const text = new Map(), para = new Map(), lists = new Map(), extra = /** @type {string[]} */ ([]);
  return {
    /** @param {any} r */
    span(r) {
      const key = SPAN_ORDER.filter(k => r[k]).join("-"); if (!key) return "";
      if (!text.has(key)) {
        const p = [];
        if (r.b) p.push('fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"');
        if (r.i || r.math) p.push('fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"');
        if (r.u) p.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
        if (r.s) p.push('style:text-line-through-style="solid" style:text-line-through-type="single"');
        if (r.code || r.math) p.push('style:font-name="Liberation Mono" style:font-name-complex="Liberation Mono"');
        if (r.code) p.push('fo:background-color="#eeeeee"');
        if (r.math) p.push('fo:color="#1f4e79"');
        if (r.mark) p.push('fo:background-color="#fff3a3"');
        if (r.sup) p.push('style:text-position="super 58%"'); else if (r.sub) p.push('style:text-position="sub 58%"');
        text.set(key, { name: "T" + (text.size + 1), props: p.join(" ") });
      }
      return text.get(key).name;
    },
    /** A paragraph style: parent with an alignment (and optional extra paragraph properties). @param {string} parent @param {any} align @param {string} [family] */
    para(parent, align, family = "paragraph") {
      if (!align) return parent;
      const key = parent + "|" + align;
      if (!para.has(key)) para.set(key, { name: "P" + (para.size + 1), parent, align: /** @type {Record<string, string>} */ ({ left: "start", center: "center", right: "end", l: "start", c: "center", r: "end" })[align] || "start", family });
      return para.get(key).name;
    },
    /** List style for levels kinds ["b"|"n"|"c"|"x"] (bullet, number, to-do, done). @param {string[]} kinds */
    list(kinds) {
      const key = kinds.join("");
      if (!lists.has(key)) lists.set(key, { name: "L" + (lists.size + 1), kinds: kinds.slice() });
      return lists.get(key).name;
    },
    /** @param {string} x */
    add(x) { extra.push(x); },
    xml() {
      let out = "";
      for (const s of text.values()) out += `<style:style style:name="${s.name}" style:family="text"><style:text-properties ${s.props}/></style:style>`;
      for (const s of para.values()) out += `<style:style style:name="${s.name}" style:family="${s.family}" style:parent-style-name="${s.parent}"><style:paragraph-properties fo:text-align="${s.align}"/></style:style>`;
      for (const l of lists.values()) out += listStyleXml(l.name, l.kinds);
      return out + extra.join("");
    },
  };
}
const BULLETS = ["•", "◦", "▪", "•", "◦", "▪", "•", "◦", "▪", "•"];
const NUMFMT = ["1", "a", "i", "1", "a", "i", "1", "a", "i", "1"];
/** A list style of ten levels, each a bullet or a number format by kinds ("b" | "1" …), indented 0.635 cm a level. @param {string} name @param {string[]} kinds */
function listStyleXml(name, kinds) {
  let out = `<text:list-style style:name="${name}">`;
  for (let lv = 1; lv <= 10; lv++) {
    const k = kinds[lv - 1] || "b"; const indent = 0.635 * lv;
    const pos = `<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${cm(indent)}" fo:text-indent="-0.635cm" fo:margin-left="${cm(indent)}"/></style:list-level-properties>`;
    if (k === "n") out += `<text:list-level-style-number text:level="${lv}" style:num-suffix="." style:num-format="${NUMFMT[lv - 1]}">${pos}</text:list-level-style-number>`;
    else out += `<text:list-level-style-bullet text:level="${lv}" text:bullet-char="${k === "c" ? "☐" : k === "x" ? "☑" : BULLETS[lv - 1]}">${pos}<style:text-properties style:font-name="Liberation Sans"/></text:list-level-style-bullet>`;
  }
  return out + `</text:list-style>`;
}

/* ---------------- ODT ---------------- */
const PAGE_W = 21, MARGIN = 2, TEXT_W = PAGE_W - 2 * MARGIN; // A4 portrait, cm
const PX_CM = 2.54 / 96;
/** The office:text body of a DocModel (headings, paragraphs, lists, quotes, callouts, code, math as text, tables, images as frames, footnotes, links) with the automatic styles and pictures it needs. @param {any} doc DocModel @param {any} opts {images} @returns {{content: string, pics: Pic[]}} */
function odtWriter(doc, opts) {
  const book = styleBook(); const pics = /** @type {Pic[]} */ ([]); const picBySrc = new Map(); const images = opts.images || {};
  let noteN = 0, tableN = 0, frameN = 0; const notesUsed = new Set();
  let frameStyle = false;
  /** An embedded picture for src, or null when the bytes aren't available. @param {string} src */
  function picture(src) {
    if (picBySrc.has(src)) return picBySrc.get(src);
    const r = D.resource(src, images);
    const p = r ? { name: `Pictures/img${pics.length + 1}.${r.ext}`, bytes: r.bytes, type: r.type, w: r.width, h: r.height } : null;
    if (p) pics.push(p);
    picBySrc.set(src, p); return p;
  }
  /** @param {any} p @param {any} width @param {any} alt @param {number} [maxW] */
  function frame(p, width, alt, maxW = TEXT_W) {
    frameStyle = true;
    let w = p.w ? p.w * PX_CM : 8, h = p.h && p.w ? (p.h / p.w) * w : w * 0.66;
    if (/^\d{1,3}%$/.test(String(width))) { const k = Math.min(100, parseInt(width, 10)) / 100; h = h * (maxW * k) / w; w = maxW * k; }
    else if (/^\d+$/.test(String(width))) { const nw = +width * PX_CM; h = h * nw / w; w = nw; }
    if (w > maxW) { h = h * maxW / w; w = maxW; }
    if (h > 22) { w = w * 22 / h; h = 22; }
    frameN++;
    return `<draw:frame draw:style-name="frImg" draw:name="Image${frameN}" text:anchor-type="as-char" svg:width="${cm(w)}" svg:height="${cm(h)}" draw:z-index="0"><draw:image xlink:href="${A(p.name)}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad" draw:mime-type="${A(p.type)}"/>${alt ? `<svg:desc>${X(alt)}</svg:desc>` : ""}</draw:frame>`;
  }
  /** runs → paragraph content. inNote: inside a footnote body (no nested notes). @param {any} rs @param {boolean} [inNote] */
  function runs(rs, inNote) {
    let out = ""; let first = true;
    for (const r of rs || []) {
      if (r.br) { out += "<text:line-break/>"; first = false; continue; }
      if (r.note != null) {
        const body = doc.notes && doc.notes[r.note];
        if (!body || inNote) { out += ws("[^" + r.note + "]", first); first = false; continue; }
        if (notesUsed.has(r.note)) { out += `<text:span text:style-name="${book.span({ sup: true })}">${X(String([...notesUsed].indexOf(r.note) + 1))}</text:span>`; first = false; continue; }
        notesUsed.add(r.note); noteN++;
        out += `<text:note text:id="ftn${noteN}" text:note-class="footnote"><text:note-citation>${noteN}</text:note-citation><text:note-body><text:p text:style-name="Footnote">${runs(body, true)}</text:p></text:note-body></text:note>`;
        first = false; continue;
      }
      if (r.img != null) { const p = picture(r.img); out += p ? frame(p, "", r.alt, 8) : ws(r.alt ? "[" + r.alt + "]" : "", first); first = false; continue; }
      let t = ws(r.text || "", first); first = false;
      const st = book.span(r); if (st) t = `<text:span text:style-name="${st}">${t}</text:span>`;
      if (r.href) t = `<text:a xlink:type="simple" xlink:href="${A(r.href)}" text:style-name="Internet_20_link" text:visited-style-name="Visited_20_Internet_20_Link">${t}</text:a>`;
      out += t;
    }
    return out;
  }
  /** @param {string} style @param {string} content @param {any} [align] */
  const p = (style, content, align) => `<text:p text:style-name="${book.para(style, align)}">${content}</text:p>`;
  /** Kinds of nested list levels under a top-level list (first list met at each depth decides). @param {any} list @param {number} depth @param {string[]} kinds */
  function levelKinds(list, depth, kinds) {
    if (depth >= 10) return kinds;
    if (!kinds[depth]) kinds[depth] = list.ordered ? "n" : "b";
    for (const it of list.items) for (const b of it.blocks || []) if (b.t === "list") levelKinds(b, depth + 1, kinds);
    return kinds;
  }
  /** @param {any} list @param {any} ctx @param {number} depth @param {string[]} [kinds] */
  function listXml(list, ctx, depth, kinds) {
    const top = depth === 0; if (top) kinds = levelKinds(list, 0, []);
    let out = top ? `<text:list text:style-name="${book.list(/** @type {string[]} */ (kinds))}">` : "<text:list>";
    list.items.forEach((/** @type {any} */ it, /** @type {number} */ k) => {
      const over = it.check == null ? "" : ` text:style-override="${book.list(/** @type {string[]} */ (kinds).map((/** @type {string} */ x, /** @type {number} */ d) => (d === depth ? (it.check ? "x" : "c") : x)))}"`;
      const start = k === 0 && list.ordered && list.start !== 1 ? ` text:start-value="${Math.max(0, list.start | 0)}"` : "";
      out += `<text:list-item${start}${over}>` + p("List_20_Paragraph", runs(it.runs) || "");
      for (const b of it.blocks || []) out += b.t === "list" ? listXml(b, ctx, depth + 1, kinds) : blocksXml([b], Object.assign({}, ctx, { pstyle: "List_20_Paragraph", inList: true }));
      out += "</text:list-item>";
    });
    return out + "</text:list>";
  }
  /** @param {any} b @param {any} ctx */
  function tableXml(b, ctx) {
    if (!tableN) book.add(`<style:style style:name="TblCell" style:family="table-cell" style:parent-style-name="TblCellBase"/>`);
    tableN++; const tn = "Table" + tableN; const ncol = Math.max(1, ...b.rows.map((/** @type {any[]} */ r) => r.length));
    const W = ctx.width || TEXT_W;
    let ws_ = (b.widths || []).slice(0, ncol).map((/** @type {number} */ px) => (px > 0 ? px * PX_CM : 0));
    while (ws_.length < ncol) ws_.push(0);
    const fixed = ws_.reduce((/** @type {number} */ a, /** @type {number} */ x) => a + x, 0); const free = ws_.filter((/** @type {number} */ x) => !x).length;
    if (fixed > W || (free && fixed >= W)) ws_ = ws_.map(() => W / ncol);
    else ws_ = ws_.map((/** @type {number} */ x) => x || (W - fixed) / free);
    const total = ws_.reduce((/** @type {number} */ a, /** @type {number} */ x) => a + x, 0);
    book.add(`<style:style style:name="${tn}" style:family="table"><style:table-properties style:width="${cm(total)}" table:align="margins" fo:margin-top="0.1cm" fo:margin-bottom="0.2cm"/></style:style>`);
    ws_.forEach((/** @type {number} */ w, /** @type {number} */ k) => book.add(`<style:style style:name="${tn}.C${k + 1}" style:family="table-column"><style:table-column-properties style:column-width="${cm(w)}"/></style:style>`));
    let out = `<table:table table:name="${tn}" table:style-name="${tn}">` + ws_.map((/** @type {number} */ w, /** @type {number} */ k) => `<table:table-column table:style-name="${tn}.C${k + 1}"/>`).join("");
    /** @param {any[]} r @param {boolean} head */
    const row = (r, head) => "<table:table-row>" + Array.from({ length: ncol }, (_, k) => {
      const c = r[k] || { runs: [] }; const al = (b.align || [])[k] || "";
      return `<table:table-cell table:style-name="TblCell" office:value-type="string">${p(head ? "Table_20_Heading" : "Table_20_Contents", runs(c.runs), al)}</table:table-cell>`;
    }).join("") + "</table:table-row>";
    b.rows.forEach((/** @type {any[]} */ r, /** @type {number} */ k) => { if (k === 0 && b.header) out += "<table:table-header-rows>" + row(r, true) + "</table:table-header-rows>"; else out += row(r, false); });
    return out + "</table:table>";
  }
  /** @param {any[]} blocks @param {any} ctx */
  function blocksXml(blocks, ctx) {
    let out = "";
    for (const b of blocks) {
      switch (b.t) {
        case "heading": out += `<text:h text:style-name="${book.para("Heading_20_" + Math.min(6, b.level), b.align)}" text:outline-level="${Math.min(10, b.level)}">${runs(b.runs)}</text:h>`; break;
        case "para": out += p(ctx.pstyle, runs(b.runs), b.align); break;
        case "bib": out += p("Bibliography", runs(b.runs)); break;
        case "list": out += listXml(b, ctx, 0); break;
        case "quote": out += blocksXml(b.blocks, Object.assign({}, ctx, { pstyle: "Quotations" })); break;
        case "callout": {
          const head = (b.icon ? ws(b.icon + " ") : "") + (b.title && b.title.length ? `<text:span text:style-name="${book.span({ b: true })}">${runs(b.title)}</text:span>` : "");
          if (head) out += p("Callout", head);
          const inner = b.blocks.length ? blocksXml(b.blocks, Object.assign({}, ctx, { pstyle: "Callout" })) : "";
          out += inner || (head ? "" : p("Callout", ""));
          break;
        }
        case "code": out += (b.text === "" ? [""] : b.text.split("\n")).map((/** @type {string} */ ln) => p("Preformatted_20_Text", ws(ln, true))).join(""); break;
        case "math": out += p("Formula", ws(b.tex, true)); break;
        case "table": out += tableXml(b, ctx); break;
        case "hr": out += p("Horizontal_20_Line", ""); break;
        case "image": {
          const pic = picture(b.src);
          if (pic) { out += p("Graphic_20_Paragraph", frame(pic, b.width, b.alt, ctx.width || TEXT_W), b.align || "center"); if (b.alt) out += p("Caption", ws(b.alt)); }
          else { const href = D.safeHref(b.src); const label = "[" + (b.alt || "Image") + "]"; out += p(ctx.pstyle, href ? runs([{ text: label, href }]) : ws(label)); }
          break;
        }
        case "file": { const href = D.safeHref(b.src); out += p(ctx.pstyle, runs([{ text: "📎 " + b.name, href: href || undefined }])); break; }
        case "toggle":
          out += b.level ? `<text:h text:style-name="Heading_20_${Math.min(6, b.level)}" text:outline-level="${b.level}">${runs(b.runs)}</text:h>` : p(ctx.pstyle, `<text:span text:style-name="${book.span({ b: true })}">${runs(b.runs)}</text:span>`);
          out += blocksXml(b.blocks, ctx); break;
        case "columns": b.cols.forEach((/** @type {any[]} */ c) => { out += blocksXml(c, ctx); }); break;
      }
    }
    return out;
  }
  const titleXml = doc.meta.titleBlock && doc.meta.title ? `<text:p text:style-name="Title">${ws(doc.meta.title, true)}</text:p>` : "";
  const body = titleXml + blocksXml(doc.blocks, { pstyle: "Text_20_body" });
  if (frameStyle) book.add(`<style:style style:name="frImg" style:family="graphic" style:parent-style-name="Graphics"><style:graphic-properties style:vertical-pos="top" style:vertical-rel="baseline" fo:border="none"/></style:style>`);
  const content = HEAD + `<office:document-content${nsDecl(DOC_NS)} office:version="${VER}">${FONTS}<office:automatic-styles>${book.xml()}</office:automatic-styles>`
    + `<office:body><office:text>${body || '<text:p text:style-name="Standard"/>'}</office:text></office:body></office:document-content>`;
  return { content, pics };
}
/** style:text-properties with bold, italic and extra attributes (for Western, Asian and complex scripts alike). @param {any} b @param {any} i @param {string} [extra] */
const TXT = (b, i, extra = "") => `<style:text-properties${b ? ' fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"' : ""}${i ? ' fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"' : ""}${extra ? " " + extra : ""}/>`;
/** styles.xml of a text document: the paragraph styles (Standard, Text body, headings, quote, code, list …), the text styles and the page layout. */
function odtStyles() {
  /** @param {string} name @param {string} display @param {any} parent @param {any} para @param {any} text @param {string} [extra] */
  const ps = (name, display, parent, para, text, extra = "") => `<style:style style:name="${name}" style:display-name="${display}" style:family="paragraph"${parent ? ` style:parent-style-name="${parent}"` : ""}${extra}>${para ? `<style:paragraph-properties ${para}/>` : ""}${text || ""}</style:style>`;
  const sizes = [20, 16, 14, 13, 12, 11];
  return HEAD + `<office:document-styles${nsDecl(DOC_NS)} office:version="${VER}">${FONTS}<office:styles>`
    + `<style:default-style style:family="paragraph"><style:paragraph-properties fo:hyphenation-ladder-count="no-limit" style:writing-mode="page"/><style:text-properties style:font-name="Liberation Serif" fo:font-size="11pt" fo:language="en" fo:country="US" style:font-name-complex="Liberation Serif"/></style:default-style>`
    + `<style:default-style style:family="graphic"><style:graphic-properties svg:stroke-color="#3465a4" draw:fill-color="#729fcf" fo:wrap-option="no-wrap"/></style:default-style>`
    + ps("Standard", "Default Paragraph Style", "", "", "", ' style:class="text"')
    + ps("Text_20_body", "Body Text", "Standard", 'fo:margin-top="0cm" fo:margin-bottom="0.21cm" fo:line-height="115%"', "", ' style:class="text"')
    + ps("Title", "Title", "Standard", 'fo:margin-top="0cm" fo:margin-bottom="0.42cm" fo:text-align="start"', TXT(true, false, 'fo:font-size="24pt" style:font-name="Liberation Sans"'), ' style:next-style-name="Text_20_body" style:class="chapter"')
    + ps("Heading", "Heading", "Standard", 'fo:margin-top="0.42cm" fo:margin-bottom="0.21cm" fo:keep-with-next="always"', TXT(false, false, 'style:font-name="Liberation Sans"'), ' style:next-style-name="Text_20_body" style:class="text"')
    + sizes.map((sz, k) => ps(`Heading_20_${k + 1}`, `Heading ${k + 1}`, "Heading", "", TXT(true, k >= 4, `fo:font-size="${sz}pt"`), ` style:next-style-name="Text_20_body" style:default-outline-level="${k + 1}" style:class="text"`)).join("")
    + ps("List_20_Paragraph", "List Paragraph", "Text_20_body", 'fo:margin-bottom="0.1cm"', "", ' style:class="list"')
    + ps("Quotations", "Quotations", "Standard", 'fo:margin-left="1cm" fo:margin-right="1cm" fo:margin-bottom="0.21cm" fo:border-left="0.06cm solid #999999" fo:padding-left="0.3cm"', TXT(false, true), ' style:class="html"')
    + ps("Callout", "Callout", "Standard", 'fo:margin-bottom="0cm" fo:background-color="#eef4fb" fo:border="0.03cm solid #9db8d9" fo:padding="0.2cm" style:join-border="true"', "", ' style:class="extra"')
    + ps("Preformatted_20_Text", "Preformatted Text", "Standard", 'fo:margin-top="0cm" fo:margin-bottom="0cm" fo:background-color="#f4f4f4"', '<style:text-properties style:font-name="Liberation Mono" fo:font-size="9.5pt" style:font-name-complex="Liberation Mono"/>', ' style:class="html"')
    + ps("Formula", "Formula", "Standard", 'fo:text-align="center" fo:margin-top="0.1cm" fo:margin-bottom="0.21cm"', '<style:text-properties style:font-name="Liberation Mono" fo:font-style="italic" fo:color="#1f4e79"/>', ' style:class="extra"')
    + ps("Table_20_Contents", "Table Contents", "Standard", 'fo:margin-top="0cm" fo:margin-bottom="0cm"', "", ' style:class="extra"')
    + ps("Table_20_Heading", "Table Heading", "Table_20_Contents", "", TXT(true, false), ' style:class="extra"')
    + ps("Horizontal_20_Line", "Horizontal Line", "Standard", 'fo:margin-top="0cm" fo:margin-bottom="0.3cm" fo:border-bottom="0.04cm solid #808080" fo:padding="0cm"', '<style:text-properties fo:font-size="6pt"/>', ' style:class="html"')
    + ps("Graphic_20_Paragraph", "Graphic Paragraph", "Standard", 'fo:margin-top="0.1cm" fo:margin-bottom="0.1cm"', "", ' style:class="extra"')
    + ps("Caption", "Caption", "Standard", 'fo:text-align="center" fo:margin-bottom="0.21cm"', TXT(false, true, 'fo:font-size="9pt"'), ' style:class="extra"')
    + ps("Footnote", "Footnote", "Standard", 'fo:margin-left="0.6cm" fo:text-indent="-0.6cm"', '<style:text-properties fo:font-size="9pt"/>', ' style:class="extra"')
    + ps("Bibliography", "Bibliography", "Standard", 'fo:margin-left="1.27cm" fo:text-indent="-1.27cm" fo:margin-bottom="0.15cm"', "", ' style:class="index"')
    + `<style:style style:name="Internet_20_link" style:display-name="Internet link" style:family="text"><style:text-properties fo:color="#000080" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>`
    + `<style:style style:name="Visited_20_Internet_20_Link" style:display-name="Visited Internet Link" style:family="text"><style:text-properties fo:color="#800000" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>`
    + `<style:style style:name="Graphics" style:family="graphic"><style:graphic-properties text:anchor-type="as-char" svg:y="0cm" style:vertical-pos="top" style:vertical-rel="baseline"/></style:style>`
    + `<style:style style:name="TblCellBase" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.03cm solid #999999"/></style:style>`
    + `<text:notes-configuration text:note-class="footnote" style:num-format="1" text:start-value="0" text:footnotes-position="page" text:start-numbering-at="document"/>`
    + `</office:styles><office:automatic-styles>`
    + `<style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${PAGE_W}cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin-top="${MARGIN}cm" fo:margin-bottom="${MARGIN}cm" fo:margin-left="${MARGIN}cm" fo:margin-right="${MARGIN}cm" style:writing-mode="lr-tb"/><style:footnote-sep style:width="0.018cm" style:distance-before-sep="0.1cm" style:distance-after-sep="0.1cm" style:adjustment="left" style:rel-width="25%" style:color="#000000"/></style:page-layout>`
    + `</office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>`;
}
/** A DocModel as an .odt package. @param {any} doc DocModel @param {any} [opts] {images, date} @returns {Uint8Array} */
function odt(doc, opts = {}) {
  if (!doc || doc.kind !== "doc") throw new Error("odt: expects a DocModel (TrellisDocModel.fromMarkdown)");
  const { content, pics } = odtWriter(doc, opts);
  return pack(MIME.odt, [["content.xml", content], ["styles.xml", odtStyles()], ["meta.xml", metaXml(doc.meta)]], pics, opts);
}

/* ---------------- ODS ---------------- */
const { colName, quoteSheet } = D; // lib/docmodel.js
/** @param {any} s */
function cellText(s) { return `<text:p>${ws(s, true)}</text:p>`; }
/** One spreadsheet cell: float, boolean, date / date-time (office:date-value) or a string; never a formula; the header row gets the bold style. @param {{t: string, v: any}} c @param {boolean} head */
function cellXml(c, head) {
  switch (c.t) {
    case "n": return `<table:table-cell office:value-type="float" office:value="${A(String(c.v))}">${cellText(String(c.v))}</table:table-cell>`;
    case "b": return `<table:table-cell table:style-name="ceBool" office:value-type="boolean" office:boolean-value="${c.v ? "true" : "false"}">${cellText(c.v ? "TRUE" : "FALSE")}</table:table-cell>`;
    case "d": return `<table:table-cell table:style-name="ceDate" office:value-type="date" office:date-value="${A(c.v)}">${cellText(c.v)}</table:table-cell>`;
    case "dt": return `<table:table-cell table:style-name="ceDateTime" office:value-type="date" office:date-value="${A(c.v)}">${cellText(c.v.slice(0, 16).replace("T", " "))}</table:table-cell>`;
    case "e": return head ? `<table:table-cell table:style-name="ceHead"/>` : "<table:table-cell/>";
    default: return `<table:table-cell${head ? ' table:style-name="ceHead"' : ""} office:value-type="string">${cellText(c.v)}</table:table-cell>`; // text: never a formula
  }
}
/** A SheetModel as an .ods package: one table per sheet with column widths, a header row and a database range for the AutoFilter when asked. @param {any} model SheetModel @param {any} [opts] {date} @returns {Uint8Array} */
function ods(model, opts = {}) {
  if (!model || model.kind !== "sheet") throw new Error("ods: expects a SheetModel (TrellisDocModel.sheetModel)");
  const widths = new Map(); const colStyle = (/** @type {number} */ w) => { const k = cm(w); if (!widths.has(k)) widths.set(k, "co" + (widths.size + 1)); return widths.get(k); };
  const ranges = /** @type {string[]} */ ([]);
  const tables = model.sheets.map((/** @type {any} */ sh, /** @type {number} */ si) => {
    const cols = sh.columns.length ? sh.columns : [{ label: "", width: 2.5 }];
    let t = `<table:table table:name="${A(sh.name)}" table:style-name="ta1">` + cols.map((/** @type {any} */ c) => `<table:table-column table:style-name="${colStyle(c.width || 2.5)}" table:default-cell-style-name="Default"/>`).join("");
    if (sh.columns.length) t += `<table:table-header-rows><table:table-row table:style-name="ro1">${sh.columns.map((/** @type {any} */ c) => cellXml({ t: c.label ? "s" : "e", v: c.label }, true)).join("")}</table:table-row></table:table-header-rows>`;
    const rows = sh.rows.length ? sh.rows : sh.columns.length ? [] : [[{ t: "e", v: "" }]];
    t += rows.map((/** @type {any} */ r) => `<table:table-row table:style-name="ro1">${cols.map((/** @type {any} */ c, /** @type {number} */ k) => cellXml(r[k] || { t: "e", v: "" }, false)).join("")}</table:table-row>`).join("");
    if (!rows.length && !sh.columns.length) t += `<table:table-row table:style-name="ro1"><table:table-cell/></table:table-row>`;
    if (sh.filter && sh.columns.length) ranges.push(`<table:database-range table:name="__Anonymous_Sheet_DB__${si}" table:target-range-address="${A(quoteSheet(sh.name) + ".A1:" + quoteSheet(sh.name) + "." + colName(sh.columns.length - 1) + (sh.rows.length + 1))}" table:display-filter-buttons="true"/>`);
    return t + "</table:table>";
  });
  const auto = `<number:date-style style:name="N1"><number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/></number:date-style>`
    + `<number:date-style style:name="N2"><number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/><number:text> </number:text><number:hours number:style="long"/><number:text>:</number:text><number:minutes number:style="long"/></number:date-style>`
    + `<number:boolean-style style:name="N3"><number:boolean/></number:boolean-style>`
    + [...widths].map(([w, name]) => `<style:style style:name="${name}" style:family="table-column"><style:table-column-properties fo:break-before="auto" style:column-width="${w}"/></style:style>`).join("")
    + `<style:style style:name="ro1" style:family="table-row"><style:table-row-properties fo:break-before="auto" style:use-optimal-row-height="true"/></style:style>`
    + `<style:style style:name="ta1" style:family="table" style:master-page-name="Default"><style:table-properties table:display="true" style:writing-mode="lr-tb"/></style:style>`
    + `<style:style style:name="ceHead" style:family="table-cell" style:parent-style-name="Default"><style:table-cell-properties fo:background-color="#e6e6e6" fo:border-bottom="0.06pt solid #000000"/>${TXT(true, false)}</style:style>`
    + `<style:style style:name="ceDate" style:family="table-cell" style:parent-style-name="Default" style:data-style-name="N1"/>`
    + `<style:style style:name="ceDateTime" style:family="table-cell" style:parent-style-name="Default" style:data-style-name="N2"/>`
    + `<style:style style:name="ceBool" style:family="table-cell" style:parent-style-name="Default" style:data-style-name="N3"/>`;
  const content = HEAD + `<office:document-content${nsDecl(DOC_NS)} office:version="${VER}">${FONTS}<office:automatic-styles>${auto}</office:automatic-styles>`
    + `<office:body><office:spreadsheet>${tables.join("")}${ranges.length ? `<table:database-ranges>${ranges.join("")}</table:database-ranges>` : ""}</office:spreadsheet></office:body></office:document-content>`;
  const styles = HEAD + `<office:document-styles${nsDecl(DOC_NS)} office:version="${VER}">${FONTS}<office:styles>`
    + `<style:default-style style:family="table-cell"><style:paragraph-properties style:tab-stop-distance="1.25cm"/><style:text-properties style:font-name="Liberation Sans" fo:font-size="10pt" fo:language="en" fo:country="US"/></style:default-style>`
    + `<style:style style:name="Default" style:family="table-cell"/>`
    + `</office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21cm" style:print-orientation="landscape" fo:margin-top="1.5cm" fo:margin-bottom="1.5cm" fo:margin-left="1.5cm" fo:margin-right="1.5cm" style:writing-mode="lr-tb"/></style:page-layout></office:automatic-styles>`
    + `<office:master-styles><style:master-page style:name="Default" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>`;
  return pack(MIME.ods, [["content.xml", content], ["styles.xml", styles], ["meta.xml", metaXml(model.meta)]], [], opts);
}

/* ---------------- ODP ---------------- */
const SW = 28, SH = 15.75; // 16:9 slide, cm
/** A SlideModel as an .odp package: a title and bullets per slide (continued past 12), an optional picture fitted on the right, speaker notes. @param {any} model SlideModel @param {any} [opts] {date} @returns {Uint8Array} */
function odp(model, opts = {}) {
  if (!model || model.kind !== "slides") throw new Error("odp: expects a SlideModel (TrellisDocModel.slideModel / slidesFromDoc)");
  const book = styleBook(); const pics = /** @type {Pic[]} */ ([]);
  /** @param {any} rs */
  const span = rs => {
    let out = ""; let first = true;
    for (const r of rs || []) {
      if (r.br) { out += "<text:line-break/>"; continue; }
      if (r.note != null || r.img != null) continue;
      let t = ws(r.text || "", first); first = false;
      const st = book.span(r); if (st) t = `<text:span text:style-name="${st}">${t}</text:span>`;
      if (r.href) t = `<text:a xlink:type="simple" xlink:href="${A(r.href)}">${t}</text:a>`;
      out += t;
    }
    return out;
  };
  /** flat [{runs, level}] → nested text:list XML @param {any[]} bs */
  function bulletList(bs) {
    const list = book.list(Array(10).fill("b"));
    let out = `<text:list text:style-name="${list}">`; let depth = 0; let open = false;
    bs.forEach((/** @type {any} */ b, /** @type {number} */ k) => {
      const lv = Math.max(0, Math.min(b.level | 0, depth + (k ? 1 : 0)));
      if (k === 0) { for (let d = 0; d < lv; d++) out += "<text:list-item><text:list>"; depth = lv; open = false; }
      else if (lv > depth) { for (let d = depth; d < lv; d++) out += "<text:list>"; depth = lv; open = false; }
      else { out += "</text:list-item>"; while (depth > lv) { out += "</text:list></text:list-item>"; depth--; } }
      out += `<text:list-item><text:p>${span(b.runs)}</text:p>`; open = true;
    });
    if (open) out += "</text:list-item>";
    while (depth > 0) { out += "</text:list></text:list-item>"; depth--; }
    return out + "</text:list>";
  }
  const pages = model.slides.map((/** @type {any} */ s, /** @type {number} */ k) => {
    let img = "";
    const hasBullets = s.bullets && s.bullets.length;
    if (s.image && s.image.bytes && s.image.bytes.length) {
      const info = D.imageInfo(s.image.bytes);
      if (info) {
        const name = `Pictures/slide${k + 1}.${info.ext}`; pics.push({ name, bytes: s.image.bytes, type: info.type });
        const pw = info.width || s.image.width || 4, ph = info.height || s.image.height || 3;
        const boxX = hasBullets ? SW * 0.55 : 1.4, boxW = hasBullets ? SW * 0.45 - 1.4 : SW - 2.8, boxY = 3.6, boxH = SH - boxY - 0.8;
        const sc = Math.min(boxW / pw, boxH / ph); const w = pw * sc, h = ph * sc;
        img = `<draw:frame draw:style-name="grImg" draw:name="Image ${k + 1}" svg:x="${cm(boxX + (boxW - w) / 2)}" svg:y="${cm(boxY + (boxH - h) / 2)}" svg:width="${cm(w)}" svg:height="${cm(h)}"><draw:image xlink:href="${A(name)}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad" draw:mime-type="${A(info.type)}"><text:p/></draw:image></draw:frame>`;
      }
    }
    const titleOnly = !hasBullets && !img;
    const title = `<draw:frame presentation:style-name="pr1" draw:name="Title ${k + 1}" svg:width="${cm(SW - 2.8)}" svg:height="${titleOnly ? "3.2cm" : "2.4cm"}" svg:x="1.4cm" svg:y="${titleOnly ? cm(SH / 2 - 1.6) : "0.8cm"}" presentation:class="title"><draw:text-box><text:p>${span(D.inline(s.title))}</text:p></draw:text-box></draw:frame>`;
    const body = hasBullets ? `<draw:frame presentation:style-name="pr2" draw:name="Content ${k + 1}" svg:width="${cm(img ? SW * 0.55 - 2 : SW - 2.8)}" svg:height="${cm(SH - 4.4)}" svg:x="1.4cm" svg:y="3.6cm" presentation:class="outline"><draw:text-box>${bulletList(s.bullets)}</draw:text-box></draw:frame>` : "";
    const notes = s.notes ? `<presentation:notes><draw:frame presentation:style-name="pr3" svg:width="17cm" svg:height="12cm" svg:x="2cm" svg:y="14cm" presentation:class="notes"><draw:text-box>${String(s.notes).split("\n").map(l => `<text:p>${ws(l, true)}</text:p>`).join("")}</draw:text-box></draw:frame></presentation:notes>` : "";
    return `<draw:page draw:name="page${k + 1}" draw:style-name="dp1" draw:master-page-name="Default">${title}${body}${img}${notes}</draw:page>`;
  });
  if (!pages.length) pages.push(`<draw:page draw:name="page1" draw:style-name="dp1" draw:master-page-name="Default"/>`);
  const auto = `<style:style style:name="dp1" style:family="drawing-page"><style:drawing-page-properties presentation:background-visible="true" presentation:background-objects-visible="true"/></style:style>`
    + `<style:style style:name="pr1" style:family="presentation" style:parent-style-name="Default-title"><style:graphic-properties draw:fill="none" draw:stroke="none" draw:auto-grow-height="false" draw:textarea-vertical-align="middle"/></style:style>`
    + `<style:style style:name="pr2" style:family="presentation" style:parent-style-name="Default-outline1"><style:graphic-properties draw:fill="none" draw:stroke="none" draw:auto-grow-height="false" draw:textarea-vertical-align="top"/></style:style>`
    + `<style:style style:name="pr3" style:family="presentation" style:parent-style-name="Default-notes"><style:graphic-properties draw:fill="none" draw:stroke="none"/></style:style>`
    + `<style:style style:name="grImg" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none"/></style:style>` + book.xml();
  const content = HEAD + `<office:document-content${nsDecl(DOC_NS)} office:version="${VER}">${FONTS}<office:automatic-styles>${auto}</office:automatic-styles>`
    + `<office:body><office:presentation>${pages.join("")}</office:presentation></office:body></office:document-content>`;
  const outline = [24, 20, 18, 16, 16, 16, 16, 16, 16].map((sz, k) => `<style:style style:name="Default-outline${k + 1}" style:family="presentation"${k ? ` style:parent-style-name="Default-outline${k}"` : ""}><style:paragraph-properties fo:margin-top="${k ? "0.1cm" : "0.25cm"}" fo:margin-bottom="0cm"/><style:text-properties fo:font-size="${sz}pt"${k ? "" : ' style:font-name="Liberation Sans" fo:color="#1c1c1c"'}/></style:style>`).join("");
  const styles = HEAD + `<office:document-styles${nsDecl(DOC_NS)} office:version="${VER}">${FONTS}<office:styles>`
    + `<style:default-style style:family="graphic"><style:graphic-properties svg:stroke-color="#3465a4" draw:fill-color="#729fcf"/><style:text-properties style:font-name="Liberation Sans" fo:font-size="18pt" fo:language="en" fo:country="US"/></style:default-style>`
    + `<style:style style:name="Default-title" style:family="presentation"><style:graphic-properties draw:stroke="none" draw:fill="none"/><style:paragraph-properties fo:text-align="start"/><style:text-properties style:font-name="Liberation Sans" fo:font-size="32pt" fo:font-weight="bold" fo:color="#1c1c1c"/></style:style>`
    + outline
    + `<style:style style:name="Default-notes" style:family="presentation"><style:text-properties fo:font-size="12pt"/></style:style>`
    + `</office:styles><office:automatic-styles>`
    + `<style:page-layout style:name="PM1"><style:page-layout-properties fo:margin-top="0cm" fo:margin-bottom="0cm" fo:margin-left="0cm" fo:margin-right="0cm" fo:page-width="${SW}cm" fo:page-height="${SH}cm" style:print-orientation="landscape"/></style:page-layout>`
    + `<style:style style:name="Mdp1" style:family="drawing-page"><style:drawing-page-properties draw:background-size="full" draw:fill="solid" draw:fill-color="#ffffff"/></style:style>`
    + `</office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="PM1" draw:style-name="Mdp1"/></office:master-styles></office:document-styles>`;
  return pack(MIME.odp, [["content.xml", content], ["styles.xml", styles], ["meta.xml", metaXml(model.meta)]], pics, opts);
}

/* ---------------- sanitiser (before LibreOffice converts a package) ----------------
   entries: [{name, data: Uint8Array}] in archive order, already inflated (the caller caps sizes). Keeps only content.xml,
   styles.xml, meta.xml and pictures whose bytes are images (settings.xml, the old manifest and every other part are dropped;
   the manifest is written fresh); drops macros, scripts, embedded objects, forms, DDE, database fields, linked sections /
   tables / fonts, formulas and every external resource reference. Throws an Error with .code "odf_invalid" (not a
   Trellis-convertible ODF package) or "odf_unsafe" (DTDs / entities, a foreign XML encoding, aliased namespaces).

   Namespace-aware (red team R7-01): every element and attribute name is resolved to {namespace URI, local name} through the
   in-scope xmlns declarations, and every rule below applies to the resolved name, written with the namespace's canonical
   prefix (KNOWN_NS). On top of that a package is refused when it
     - binds a namespace LibreOffice knows to any prefix other than its canonical one (xmlns:xl="…/xlink"),
     - binds a canonical prefix to any other URI (xmlns:draw="urn:evil", xmlns:xlink="…drawing…"),
     - declares a near-miss of a known URI (another version, case, trailing space, legacy OpenOffice.org forms: LibreOffice
       normalises some of these back to the real namespace), or a default namespace (xmlns="…").
   Honest writers (ours, LibreOffice) always use the canonical prefixes, so refusing costs nothing and removes the whole
   aliasing class instead of trusting a rewrite. Namespaces the Trellis writers don't use (KEEP_NS: script, form, chart,
   loext, unknown ones …) are stripped: their declarations and every element (with its subtree) or attribute in them.
   URI-valued attributes (any *:href, text:url, *-url / -uri / -src / -location, cell-range addresses) may only name a
   picture kept in the package (Pictures/…; links in text:a / draw:a may also be http(s), mailto or #fragment); anything
   with a scheme, an absolute or parent path, or a backslash is removed, and the element too when it is not a link. Any other
   attribute whose value carries a URL or an office-internal scheme (file:, vnd.sun.star.*, macro:, private:, .uno: …) is
   removed as well. Processing instructions other than a UTF-8 XML declaration are removed. */
const XML_NS = "http://www.w3.org/XML/1998/namespace", XMLNS_NS = "http://www.w3.org/2000/xmlns/";
const KNOWN_NS = Object.assign({}, NS, {
  chart: "urn:oasis:names:tc:opendocument:xmlns:chart:1.0", dr3d: "urn:oasis:names:tc:opendocument:xmlns:dr3d:1.0",
  form: "urn:oasis:names:tc:opendocument:xmlns:form:1.0", script: "urn:oasis:names:tc:opendocument:xmlns:script:1.0",
  smil: "urn:oasis:names:tc:opendocument:xmlns:smil-compatible:1.0", anim: "urn:oasis:names:tc:opendocument:xmlns:animation:1.0",
  config: "urn:oasis:names:tc:opendocument:xmlns:config:1.0", db: "urn:oasis:names:tc:opendocument:xmlns:database:1.0",
  of: "urn:oasis:names:tc:opendocument:xmlns:of:1.2", dsig: "urn:oasis:names:tc:opendocument:xmlns:digitalsignature:1.0",
  math: "http://www.w3.org/1998/Math/MathML", dom: "http://www.w3.org/2001/xml-events", xforms: "http://www.w3.org/2002/xforms",
  xsd: "http://www.w3.org/2001/XMLSchema", xsi: "http://www.w3.org/2001/XMLSchema-instance", xhtml: "http://www.w3.org/1999/xhtml",
  grddl: "http://www.w3.org/2003/g/data-view#", css3t: "http://www.w3.org/TR/css3-text/",
  ooo: "http://openoffice.org/2004/office", ooow: "http://openoffice.org/2004/writer", oooc: "http://openoffice.org/2004/calc",
  rpt: "http://openoffice.org/2005/report", officeooo: "http://openoffice.org/2009/office", tableooo: "http://openoffice.org/2009/table",
  drawooo: "http://openoffice.org/2010/draw", calcext: "urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0",
  loext: "urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0", field: "urn:openoffice:names:experimental:ooo-ms-interop:xmlns:field:1.0",
  formx: "urn:openoffice:names:experimental:ooxml-odf-interop:xmlns:form:1.0",
  pkg: "http://docs.oasis-open.org/ns/office/1.2/meta/pkg#", odf: "http://docs.oasis-open.org/ns/office/1.2/meta/odf#",
  xml: XML_NS,
});
const PREFIX_OF = Object.fromEntries(Object.entries(KNOWN_NS).map(([p, u]) => [u, p]));
/** Namespaces the Trellis writers use: everything in another namespace is stripped. */
const KEEP_NS = new Set(DOC_NS.map(p => NS[p]));
/** URIs that look like an office / W3C namespace but are not one of KNOWN_NS exactly (LibreOffice maps some back). */
const NEAR_NS = /^(urn:oasis:names:tc:opendocument:|urn:org:documentfoundation:|urn:openoffice:|urn:schemas-microsoft-com:|https?:\/\/([a-z0-9-]+\.)*(openoffice\.org|w3\.org|oasis-open\.org|sun\.com|libreoffice\.org|documentfoundation\.org|purl\.org)([/#?:]|$))/i;
const DROP = new Set(["office:scripts", "office:script", "office:event-listeners", "presentation:event-listener", "presentation:sound",
  "text:script", "text:execute-macro", "office:dde-source", "text:dde-connection-decls", "text:dde-connection-decl", "text:dde-connection", "table:dde-links",
  "table:dde-link", "table:dde-source", "text:section-source", "table:table-source", "table:cell-range-source", "office:forms", "draw:control",
  "draw:object", "draw:object-ole", "draw:applet", "draw:plugin", "draw:floating-frame", "svg:font-face-uri", "svg:font-face-src", "svg:definition-src",
  "text:database-display", "text:database-next", "text:database-row-select", "text:database-row-number", "text:database-name",
  "table:database-source-sql", "table:database-source-table", "table:database-source-query", "table:data-pilot-tables", "table:source-service",
  "table:source-cell-range", "table:named-expressions", "table:content-validations", "table:consolidation", "office:annotation-end",
  "office:binary-data", "meta:template", "meta:auto-reload"]);
/** Elements whose href is a link the reader follows (never loaded on open). */
const LINK_EL = new Set(["text:a", "draw:a"]);
const SAFE_CONDITION = /^(value|list-level|outline-level|table-header|table|text-box|section|footnote|endnote|header|footer)\(\)(\s*(<|>|<=|>=|=|!=)\s*-?\d+(\.\d+)?)?$/;
const OFFICE_SCHEME = /(^|[\s'"(,;])(file|vnd\.sun\.star\.[\w.-]+|vnd\.libreoffice\.[\w.-]+|private|macro|\.uno|slot|service|smb|ftps?|sftp|webdavs?|davs?|cmis|jar|data|ldap|ssh|telnet|gopher|news|nntp)\s*:|:\/\/(?<=[a-z][a-z0-9+.-]*:\/\/)/i;
const PIC_RE = /^Pictures\/[A-Za-z0-9._-]{1,120}\.(png|jpe?g|gif|webp|bmp)$/i;
// a name has at most one colon and neither part starts with a digit, as LibreOffice's strict parser requires (fuzzing)
const TOK = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!([^>]*)>|<(\/?)([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)((?:\s+[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|[^<]+/y;
const ATTR = /\s*([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)\s*=\s*("([^"]*)"|'([^']*)')/y;
// case-sensitive (XML is: "<?XML" or "Version=" is not a declaration, fuzzing); only the encoding name is not
const XML_DECL = /^<\?xml\s+version\s*=\s*(["'])1\.[01]\1(\s+encoding\s*=\s*(["'])[uU][tT][fF]-8\3)?(\s+standalone\s*=\s*(["'])(yes|no)\5)?\s*\?>$/;
/** @param {string} msg @param {string} [code] */
function invalid(msg, code = "odf_invalid") { return Object.assign(new Error(msg), { code }); }
/** An attribute value as the XML parser sees it: literal whitespace normalised, the five entities and character references
    decoded; anything else (an undeclared entity, a bare &, a character XML forbids) is refused. @param {string} raw */
function attrValue(raw) {
  return raw.replace(/[\t\n\r]/g, " ").replace(/&([^;]*);?/g, (/** @type {string} */ m, /** @type {string} */ ref) => {
    if (!m.endsWith(";")) throw invalid("malformed XML in the document");
    const named = /** @type {Record<string, string>} */ ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[ref];
    if (named) return named;
    const cp = /^#x[0-9a-f]{1,6}$/i.test(ref) ? parseInt(ref.slice(2), 16) : /^#[0-9]{1,7}$/.test(ref) ? parseInt(ref.slice(1), 10) : -1;
    if (cp < 0) throw invalid("the document uses an undeclared entity", "odf_unsafe");
    if (!(cp === 9 || cp === 10 || cp === 13 || (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0x10ffff))) throw invalid("malformed XML in the document");
    return String.fromCodePoint(cp);
  });
}
/** Check one xmlns declaration; true when it is kept in the output. @param {string} prefix @param {string} uri */
function declare(prefix, uri) {
  /** @param {string} msg */
  const bad = msg => { throw invalid(msg, "odf_unsafe"); };
  if (prefix === "xmlns" || uri === XMLNS_NS) bad("the document re-declares the xmlns namespace");
  if (!prefix) { if (uri) bad("the document declares a default namespace"); return false; }
  if (!uri) bad("the document un-declares a namespace prefix");
  if (prefix.includes(":")) throw invalid("malformed XML in the document");
  if (KNOWN_NS[prefix] && KNOWN_NS[prefix] !== uri) bad(`the document binds the “${prefix}” prefix to another namespace`);
  if (PREFIX_OF[uri] && PREFIX_OF[uri] !== prefix) bad(`the document binds a known namespace to the alias “${prefix}”`);
  if (!PREFIX_OF[uri] && NEAR_NS.test(uri.trim())) bad("the document declares a non-standard form of a known namespace");
  return KEEP_NS.has(uri);
}
/** Is a URI-valued attribute safe? internal: a picture kept in the package; link: (on text:a / draw:a) also web / mail / #. @param {string} v @param {Set<string>} kept @param {boolean} link */
function safeUri(v, kept, link) {
  const t = v.trim(), squashed = t.replace(/[\s\u0000-\u001f\u007f-\u009f]/g, "");
  if (!t || /[\u0000-\u001f\u007f-\u009f]/.test(t)) return false;
  const internal = t === squashed && !/^[a-z][a-z0-9+.-]*:/i.test(t) && !t.startsWith("/") && !t.includes("..") && !t.includes("\\") && !t.includes("%")
    && PIC_RE.test(t.replace(/^\.\//, "")) && kept.has(t.replace(/^\.\//, ""));
  return internal || (link && (/^(https?:\/\/|mailto:)/i.test(squashed) || (t.startsWith("#") && !/[\s]/.test(t))));
}
/** A name resolved through the xmlns declarations in scope; cn: written with the namespace's canonical prefix.
    @typedef {{uri: string, local: string, cn: string}} Name */
/** The state of one filterXml run. open: the names of the open elements; scopes: prefix → namespace, one per open element
    and the outermost; skipAt: the depth of the removed element being skipped (-1: none).
    @typedef {{kept: Set<string>, out: string, stripped: number, roots: number, skipAt: number, open: string[], scopes: Record<string, string>[]}} Scan */
/** @param {string} qn @param {Record<string, string>} scope @returns {Name} */
function resolveName(qn, scope) {
  const parts = qn.split(":");
  if (parts.length > 2 || parts.some(x => !x)) throw invalid("malformed XML in the document");
  if (parts.length === 1) return { uri: "", local: qn, cn: qn }; // no prefix: no namespace (default namespaces are refused)
  const uri = scope[parts[0]];
  if (uri == null) throw invalid(`the document uses an undeclared namespace prefix (“${parts[0]}”)`);
  return { uri, local: parts[1], cn: (PREFIX_OF[uri] || "?") + ":" + parts[1] };
}
/** The attributes of a start tag in order (decl: the prefix an xmlns attribute declares, else null) and its namespace
    declarations. @param {string} source */
function readAttributes(source) {
  const attrs = /** @type {{an: string, av: string, raw: string, decl: string | null}[]} */ ([]), here = /** @type {Map<string, string>} */ (new Map());
  let a; ATTR.lastIndex = 0;
  while ((a = ATTR.exec(source))) {
    const an = a[1], av = attrValue(a[3] != null ? a[3] : a[4]);
    const decl = an === "xmlns" ? "" : an.startsWith("xmlns:") ? an.slice(6) : null;
    if (decl != null) { if (here.has(decl)) throw invalid("malformed XML in the document (a repeated declaration)"); here.set(decl, av); }
    attrs.push({ an, av, raw: a[0].trim(), decl });
  }
  return { attrs, here };
}
/** Formulas, DDE sources, the frame a link opens in and the engine of a custom shape are never kept. @param {Name} at */
const isActiveAttr = at => at.local === "formula" || at.local === "expression" || at.local.startsWith("dde-") || at.cn === "office:target-frame-name" || at.cn === "draw:engine";
/** A URI-like value with a scheme, an absolute or parent path, a backslash or an escape. @param {string} v */
const leavesPackage = v => /^[a-z][a-z0-9+.-]*:/i.test(v.replace(/[\s\u0000-\u001f]/g, "")) || v.startsWith("/") || v.includes("..") || v.includes("\\") || v.includes("%");
/** A cell range in another document. @param {string} v */
const isExternalRange = v => v.includes("'#") || v.includes("://") || v.includes("#$");
/** Names and labels are text for the reader: they may mention an address. @param {string} loc */
const isTextual = loc => loc === "name" || loc.endsWith("-name") || ["title", "description", "label", "string-value"].includes(loc);
/** What happens to an attribute with this name and value: kept, stripped, or stripped with its whole element ("drop").
    @param {Name} el @param {Name} at @param {string} av @param {Set<string>} kept @returns {"keep" | "strip" | "drop"} */
function attrVerdict(el, at, av, kept) {
  if (at.uri === XML_NS) return ["id", "lang", "space"].includes(at.local) ? "keep" : "strip"; // never xml:base
  if (!KEEP_NS.has(at.uri)) return "strip"; // unprefixed, unknown or unused namespaces
  if (isActiveAttr(at)) return "strip";
  const loc = at.local;
  if (loc === "condition") return SAFE_CONDITION.test(av.trim()) ? "keep" : el.cn === "style:map" ? "drop" : "strip";
  if (loc === "href") { const link = LINK_EL.has(el.cn); return safeUri(av, kept, link) ? "keep" : link ? "strip" : "drop"; }
  if (at.cn === "text:url") return /^(https?:\/\/|mailto:)/i.test(av.trim()) && !/[\u0000-\u001f]/.test(av) ? "keep" : "strip";
  if (/(^|-)(url|uri|src|source|location)$/.test(loc) && leavesPackage(av.trim())) return "strip";
  if (/(address|addresses|range|ranges)$/.test(loc) && isExternalRange(av)) return "strip"; // external references
  return !isTextual(loc) && OFFICE_SCHEME.test(av) ? "strip" : "keep";
}
/** The attributes of an element that stay, as written. @param {Scan} scan @param {Name} el @param {ReturnType<typeof readAttributes>} tag
    @param {Record<string, string>} scope @param {Map<string, boolean>} keepDecl @returns {{text: string, drop: boolean}} */
function filterAttributes(scan, el, tag, scope, keepDecl) {
  let text = "", drop = false; const seen = new Set();
  for (const { an, av, raw, decl } of tag.attrs) {
    if (decl != null) { if (keepDecl.get(decl)) text += " " + raw; else if (decl || av) scan.stripped++; continue; }
    const at = resolveName(an, scope), key = at.uri + " " + at.local;
    if (seen.has(key)) throw invalid("malformed XML in the document (a repeated attribute)");
    seen.add(key);
    const verdict = attrVerdict(el, at, av, scan.kept);
    if (verdict === "keep") text += " " + raw; else scan.stripped++;
    if (verdict === "drop") drop = true;
  }
  return { text, drop };
}
/** A processing instruction: a UTF-8 XML declaration at the very start is kept (another encoding would make LibreOffice
    read other markup than this), any other (xml-stylesheet …) removed. @param {Scan} scan @param {string} tok @param {number} at */
function onInstruction(scan, tok, at) {
  if (!/^<\?xml[\s?]/i.test(tok)) { scan.stripped++; return; }
  if (at !== 0) throw invalid("malformed XML in the document (a misplaced XML declaration)");
  if (!XML_DECL.test(tok)) throw invalid("the document is not UTF-8 XML", "odf_unsafe");
  scan.out += tok;
}
/** Text, a comment or a CDATA section. @param {Scan} scan @param {string} tok */
function onText(scan, tok) {
  if (!scan.open.length && !tok.startsWith("<!--") && /\S/.test(tok)) throw invalid("malformed XML in the document (text outside the root element)");
  if (tok.includes("&") && !tok.startsWith("<")) attrValue(tok); // refuses an undeclared entity or a bare & in text too (fuzzing)
  if (scan.skipAt < 0) scan.out += tok;
}
/** An end tag: it must close the element opened last. @param {Scan} scan @param {string} tok @param {string} name */
function onEndTag(scan, tok, name) {
  if (scan.open.pop() !== name) throw invalid("malformed XML in the document");
  scan.scopes.pop();
  if (scan.skipAt < 0) scan.out += tok;
  else if (scan.open.length === scan.skipAt) scan.skipAt = -1;
}
/** A start tag (self: an empty element): written with the attributes that stay, or removed with its subtree.
    @param {Scan} scan @param {string} name @param {string} source its attributes @param {boolean} self */
function onStartTag(scan, name, source, self) {
  const { open, scopes } = scan, parent = scopes[scopes.length - 1];
  if (!open.length && ++scan.roots > 1) throw invalid("malformed XML in the document (a second root element)");
  if (!self) open.push(name);
  if (scan.skipAt >= 0) { if (!self) scopes.push(parent); return; } // inside a removed subtree
  const remove = () => { scan.stripped++; if (!self) scan.skipAt = open.length - 1; };
  // declarations first: they apply to this element's own name and attributes
  const tag = readAttributes(source);
  const scope = tag.here.size ? Object.assign(Object.create(null), parent) : parent;
  for (const [prefix, uri] of tag.here) if (prefix) scope[prefix] = uri;
  if (!self) scopes.push(scope);
  const keepDecl = new Map(); for (const [prefix, uri] of tag.here) keepDecl.set(prefix, declare(prefix, uri)); // refuses aliases
  const el = resolveName(name, scope);
  if (!KEEP_NS.has(el.uri) || DROP.has(el.cn)) { remove(); return; }
  const attrs = filterAttributes(scan, el, tag, scope, keepDecl);
  if (attrs.drop) { remove(); return; }
  scan.out += `<${name}${attrs.text}${self ? "/" : ""}>`;
}
/** An ODF XML part with the elements and attributes outside the kept namespaces removed and URI attributes limited to kept pictures and web, mail or # links; namespace tricks throw (a token scanner that tracks namespace scopes, see declare and safeUri). @param {string} text @param {Set<string>} kept the package files kept @returns {{xml: string, stripped: number}} */
function filterXml(text, kept) {
  // what LibreOffice's strict parser would refuse or read differently is refused here too (fuzzing: characters XML forbids,
  // a second root or text after the root passed through to the converter)
  if (/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(text)) throw invalid("malformed XML in the document (a character XML forbids)");
  const scan = /** @type {Scan} */ ({ kept, out: "", stripped: 0, roots: 0, skipAt: -1, open: [], scopes: [Object.assign(Object.create(null), { xml: XML_NS })] });
  let pos = 0, m; TOK.lastIndex = 0;
  while ((m = TOK.exec(text))) {
    if (m.index !== pos) throw invalid("malformed XML in the document");
    pos = TOK.lastIndex;
    const tok = m[0], name = m[3];
    if (m[1] != null && !tok.startsWith("<!--") && !tok.startsWith("<![CDATA[")) throw invalid("the document declares a DTD or entities", "odf_unsafe");
    if (tok.startsWith("<?")) onInstruction(scan, tok, m.index);
    else if (!name) onText(scan, tok);
    else if (m[2] === "/") onEndTag(scan, tok, name);
    else onStartTag(scan, name, m[4] || "", m[5] === "/");
  }
  if (pos !== text.length || scan.open.length || scan.roots !== 1) throw invalid("malformed XML in the document");
  return { xml: scan.out, stripped: scan.stripped };
}
/** @param {Uint8Array} b */
const dec = b => (typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8", { fatal: true }).decode(b) : Buffer.from(b).toString("utf8"));
/** Sanitise an ODF package before LibreOffice converts it: mimetype must come first, only the known parts and pictures are kept and each XML part goes through filterXml. @param {{name: string, data: Uint8Array}[]} entries @returns {{files: {name: string, data: Uint8Array}[], kind: string, mime: string, removed: string[], stripped: number}} */
function clean(entries) {
  if (!Array.isArray(entries) || !entries.length || entries[0].name !== "mimetype") throw invalid("not an OpenDocument file (the first entry must be “mimetype”)");
  let mime; try { mime = dec(entries[0].data).trim(); } catch (e) { throw invalid("not an OpenDocument file"); }
  const kind = kindOf(mime); if (!kind) throw invalid("only text, spreadsheet and presentation documents can be converted");
  const byName = new Map(); entries.forEach(e => { if (!byName.has(e.name)) byName.set(e.name, e); });
  if (!byName.has("content.xml")) throw invalid("the document has no content.xml");
  const pics = []; const removed = [];
  for (const e of entries.slice(1)) {
    if (["content.xml", "styles.xml", "meta.xml", "META-INF/manifest.xml"].includes(e.name)) continue;
    if (PIC_RE.test(e.name) && D.imageInfo(e.data)) pics.push({ name: e.name, bytes: e.data, type: /** @type {{type: string}} */ (D.imageInfo(e.data)).type });
    else removed.push(e.name);
  }
  const kept = new Set(pics.map(p => p.name));
  const parts = []; let stripped = 0;
  for (const nm of ["content.xml", "styles.xml", "meta.xml"]) {
    const e = byName.get(nm); if (!e) continue;
    let text; try { text = dec(e.data); } catch (x) { throw invalid(nm + " is not UTF-8 text"); }
    const r = filterXml(text, kept); stripped += r.stripped; parts.push([nm, r.xml]);
  }
  if (!byName.has("meta.xml")) parts.push(["meta.xml", metaXml({ generator: "Trellis" })]); // ODF 1.3 packages carry one; ours always do
  const files = /** @type {{name: string, data: Uint8Array}[]} */ ([{ name: "mimetype", data: D.utf8(mime) }]).concat(parts.map(([name, x]) => ({ name, data: D.utf8(x) })), pics.map(p => ({ name: p.name, data: p.bytes })));
  files.push({ name: "META-INF/manifest.xml", data: D.utf8(manifestXml(mime, parts.map(([name]) => ({ name, type: "text/xml" })).concat(pics.map(p => ({ name: p.name, type: p.type }))))) });
  return { files, kind, mime, removed, stripped };
}

export { odt, ods, odp, clean, filterXml, MIME, EXT, kindOf, NS, colName };
export default { odt, ods, odp, clean, filterXml, MIME, EXT, kindOf, NS, colName };
