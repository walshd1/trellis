/* Trellis document model for office exports (CONTRACT.md "Office exports"). Pure: no I/O, no DOM, no globals besides its
 * own name; a classic script in the page and a CommonJS module in Node (the sync server vendors it as vendor/docmodel.js).
 *
 * One intermediate representation feeds every writer, so the formats agree: lib/odf.js (ODT, ODS, ODP) and lib/ooxml.js
 * (DOCX, XLSX) read these models and never parse Markdown themselves.
 *
 *   TrellisDocModel.fromMarkdown(md, meta?) → DocModel     Trellis page / note / task Markdown (js/notes/editor.js syntax)
 *   TrellisDocModel.inline(text)            → runs         inline Markdown only
 *   TrellisDocModel.sheetModel(spec)        → SheetModel   typed cells (cell(v, type) for one value)
 *   TrellisDocModel.slideModel(spec)        → SlideModel   / slidesFromDoc(doc, opts) (headings or an outline → slides)
 *   TrellisDocModel.zip(files, opts?)       → Uint8Array   stored ZIP; files [{name, data: string | Uint8Array}] in order
 *   xml(s) / attr(s) / safeHref(u) / imageInfo(bytes) / dataUrl(u) / resource(src, images) / utf8(s) / plain(runs) / guardFormula(s)
 *   colName(i) (0 → "A") / quoteSheet(name) (for cell ranges), shared by both spreadsheet writers
 *
 * DocModel = {kind: "doc", meta, blocks, notes}
 *   meta   {title, subject, description, keywords: [], author, language, created, modified (ms or ISO), titleBlock: true}
 *   blocks heading {level 1-6, runs, align}  para {runs, align}  list {ordered, start, items: [{runs, check: null|true|false,
 *          blocks}]}  quote {blocks}  callout {kind, icon, title, blocks}  code {lang, text}  math {tex}  table {rows: [[{runs}]],
 *          header: bool, widths: [px|0], align: ["l"|"c"|"r"|""]}  hr  image {src, alt, width ("50%" | px | ""), align}
 *          file {src, name, kind}  toggle {runs, level, blocks}  columns {cols: [[blocks]]}  bib {runs} (a reference entry)
 *   runs   [{text, b, i, u, s, code, mark, sup, sub, math, href}] plus {br: true}, {note: id} (footnote reference) and
 *          {img: src, alt} (an inline image)
 *   notes  {id: runs} footnote bodies; a {note} run whose id has no body is written as "[^id]" text
 * SheetModel = {kind: "sheet", meta, sheets: [{name, columns: [{label, type, width (cm)}], rows: [[cell]], filter}]}
 *   cell {t: "s"|"n"|"b"|"d"|"dt"|"e", v}  ("d" = "YYYY-MM-DD", "dt" = "YYYY-MM-DDTHH:MM:SS", wall-clock, no zone)
 * SlideModel = {kind: "slides", meta, slides: [{title, bullets: [{runs, level}], notes, image: {bytes, type, width, height}}]}
 *
 * Writers take resources for images as opts.images = {src: {bytes: Uint8Array, type}} (the UI resolves attachments first;
 * nothing here fetches anything). User text never becomes markup: every string goes through xml() / attr(), links keep only
 * http(s), mailto and #fragment targets, and spreadsheet text is always a text cell (never a formula).
 * Loaded by the Lazy group "office" (js/notes/docs-io.js) and vendored to the server.
 * Tests: test/odf.test.js, test/ooxml.test.js, test/odf-sanitiser.test.js, test/office-export.smoke.js (XO-xx). */
/** @typedef {Record<string, any>} Run an inline run: {text} with marks (b, i, href …), or {img}, {br}, {note} */
/** @typedef {Record<string, any>} Block a DocModel block ({t: "para" | "heading" | "list" | …, …}) */
/** @typedef {{notes: Record<string, Run[]>}} Ctx what parsing collects across blocks (footnote definitions) */
/* ---------------- XML text ---------------- */
// XML 1.0 characters only: C0 controls other than tab / LF / CR, U+FFFE / U+FFFF and lone surrogates are dropped
const BAD_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
/** @param {any} s */
const clean = s => String(s == null ? "" : s).replace(BAD_XML, "");
/** Text content: & < > escaped (and > always, so "]]>" can never appear). @param {any} s */
const xml = s => clean(s).replace(/[&<>]/g, c => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));
/** Attribute value (double-quoted): also quotes and whitespace that attribute normalisation would fold. @param {any} s */
const attr = s => clean(s).replace(/[&<>"'\t\n\r]/g, c => (/** @type {Record<string, string>} */ ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;", "\t": "&#9;", "\n": "&#10;", "\r": "&#13;" })[c]));
/** A link target the exports keep: http(s), mailto, or a #fragment. Anything else (javascript:, file:, data: …) → "". @param {any} u */
function safeHref(u) {
  const s = String(u == null ? "" : u).trim();
  if (/^https?:\/\/[^\s<>"]+$/i.test(s) || /^mailto:[^\s<>"]+$/i.test(s) || /^#[\w.:-]{1,200}$/.test(s)) return s;
  return "";
}
/** A spreadsheet string that a spreadsheet program would read as a formula if it were typed (= + - or an at sign, tab, CR). @param {any} s */
const guardFormula = s => /^[=+\-@\t\r]/.test(String(s == null ? "" : s));
/** @param {any} s */
const utf8 = s => (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(String(s)) : Uint8Array.from(Buffer.from(String(s), "utf8")));

/* ---------------- ZIP (stored entries) ----------------
   ODF wants its "mimetype" entry first, stored and without an extra field; Office Open XML accepts stored entries too.
   Stored keeps the writer synchronous and small; images are compressed already. */
/** @type {number[] | null} */
let CRC = null;
/** CRC-32 (IEEE) of bytes, for the ZIP entries this module writes (table built on first use). @param {Uint8Array} b @returns {number} */
// dup-ok: lib/ module vendored to the server without js/io/zip.js (Zip.crc32 is the page's copy)
function crc32(b) {
  if (!CRC) CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
}
/** DOS time and date of a wall-clock Date (local fields), clamped to 1980..2107. @param {any} d */
function dosStamp(d) {
  if (!(d instanceof Date) || isNaN(/** @type {any} */ (d))) return { time: 0, date: 0x21 };
  const y = Math.min(2107, Math.max(1980, d.getFullYear()));
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
/** files [{name, data}] → ZIP bytes, entries in the given order, UTF-8 names, no compression. opts.date: entry time. @param {{name: string, data: string | Uint8Array}[]} files @param {{date?: Date}} [opts] */
function zip(files, opts = {}) {
  const st = dosStamp(opts.date);
  const parts = [], central = []; let off = 0;
  const u16 = (/** @type {number} */ v) => [v & 255, (v >> 8) & 255], u32 = (/** @type {number} */ v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const seen = new Set();
  for (const f of files) {
    const nm = String(f.name);
    if (!nm || seen.has(nm) || /^\/|\\|(^|\/)\.\.(\/|$)/.test(nm)) throw new Error("zip: bad or duplicate entry name " + JSON.stringify(nm));
    seen.add(nm);
    const name = utf8(nm), data = typeof f.data === "string" ? utf8(f.data) : f.data, crc = crc32(data);
    const flags = /[^\x20-\x7e]/.test(nm) ? 0x800 : 0; // UTF-8 flag only where needed: "mimetype" stays a plain header
    const head = [...u16(20), ...u16(flags), ...u16(0), ...u16(st.time), ...u16(st.date), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
    parts.push(Uint8Array.from([0x50, 0x4b, 3, 4, ...head]), name, data);
    central.push(Uint8Array.from([0x50, 0x4b, 1, 2, ...u16(20), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
    off += 30 + name.length + data.length;
  }
  const cdLen = central.reduce((n, x) => n + x.length, 0);
  const end = Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdLen), ...u32(off), 0, 0]);
  const all = parts.concat(central, [end]); const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0)); let p = 0;
  for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

/* ---------------- images ---------------- */
/** {type, width, height} from the first bytes of a PNG, JPEG, GIF, WebP or BMP; null when unknown. @param {Uint8Array | null | undefined} b */
function imageInfo(b) {
  if (!b || b.length < 24) return null;
  const be16 = (/** @type {number} */ i) => (b[i] << 8) | b[i + 1], be32 = (/** @type {number} */ i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const le16 = (/** @type {number} */ i) => b[i] | (b[i + 1] << 8), le32 = (/** @type {number} */ i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + (b[i + 3] << 24 >>> 0);
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png", width: be32(16), height: be32(20) };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { type: "image/gif", ext: "gif", width: le16(6), height: le16(8) };
  if (b[0] === 0x42 && b[1] === 0x4d) return { type: "image/bmp", ext: "bmp", width: Math.abs(le32(18) | 0), height: Math.abs(le32(22) | 0) };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const k = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (k === "VP8X") return { type: "image/webp", ext: "webp", width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (k === "VP8 ") return { type: "image/webp", ext: "webp", width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
    if (k === "VP8L") { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { type: "image/webp", ext: "webp", width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff) }; }
    return { type: "image/webp", ext: "webp", width: 0, height: 0 };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = be16(i + 2);
      if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) return { type: "image/jpeg", ext: "jpg", width: be16(i + 7), height: be16(i + 5) };
      i += 2 + len;
    }
    return { type: "image/jpeg", ext: "jpg", width: 0, height: 0 };
  }
  return null;
}
/** {type, bytes} of a base64 data: URL of an image, else null. @param {any} u */
function dataUrl(u) {
  const m = /^data:(image\/(?:png|jpe?g|gif|webp|bmp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(u || ""));
  if (!m) return null;
  const s = m[2].replace(/\s+/g, "");
  let bytes;
  if (typeof atob === "function") { let bin; try { bin = atob(s); } catch (e) { return null; } bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); } // "a=b" is not base64: no picture (fuzzing: InvalidCharacterError broke the export)
  else bytes = Uint8Array.from(Buffer.from(s, "base64"));
  return { type: m[1].toLowerCase().replace("jpg", "jpeg"), bytes };
}

/** The picture for an image src: opts.images[src] ({bytes, type}) or a data: URL; null when there are no image bytes.
    → {bytes, type, ext, width, height} (pixel size from the header, else the resource's own width / height). @param {string} src @param {any} [images] */
function resource(src, images) {
  let res = (images && Object.hasOwn(images, src) && images[src]) || null;
  if (!res) res = dataUrl(src);
  if (!res || !res.bytes || !res.bytes.length) return null;
  const info = imageInfo(res.bytes); if (!info) return null;
  return { bytes: res.bytes, type: info.type, ext: info.ext, width: info.width || +res.width || 0, height: info.height || +res.height || 0 };
}

/* ---------------- inline Markdown ---------------- */
/** @type {Record<string, string>} */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", "#39": "'" };
/** HTML entities in text decoded (numeric ones and the common named ones; unknown names kept). @param {string} s */
const decodeEnt = s => s.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]+\d*);/gi, (/** @type {string} */ m, /** @type {string} */ e) => {
  if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ""; }
  return Object.hasOwn(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : m;
});
const FLAGS = ["b", "i", "u", "s", "code", "mark", "sup", "sub", "math", "href"];
/** @param {Run} a @param {Run} b */
const sameFlags = (a, b) => FLAGS.every(k => (a[k] || false) === (b[k] || false));
/** Merge neighbouring text runs with the same marks. @param {Run[]} runs */
function tidy(runs) {
  const out = [];
  for (const r of runs) {
    if (r.text === "") continue;
    const last = out[out.length - 1];
    if (r.text != null && last && last.text != null && sameFlags(last, r)) last.text += r.text; else out.push(Object.assign({}, r));
  }
  return out;
}
const PUNCT = "\\`*_{}[]()#+-.!~=|<>$@^\"'";
/** @param {string | undefined} c */
const isWord = c => !!c && /[\p{L}\p{N}_]/u.test(c);
/** @type {Record<string, string>} */
const HTML_MARK = { b: "b", strong: "b", i: "i", em: "i", u: "u", s: "s", del: "s", strike: "s", sup: "sup", sub: "sub", mark: "mark", code: "code" };
/** Looks ahead in s for a pattern or a comment's end, remembering what it found: the position asked about only grows, so the
 * first match found stays the first one until that position passes it. Without this every unclosed "<b>" or "<!--" scanned to
 * the end (fuzzing: quadratic). @param {string} s */
function lookahead(s) {
  const found = /** @type {Record<string, number>} */ ({});
  /** The index of the first match of re (global) at or after from (-1: none), remembered per key. @param {string} key @param {RegExp} re @param {number} from */
  const nextAt = (key, re, from) => { const a = found[key]; if (a !== undefined && (a < 0 || a >= from)) return a; re.lastIndex = from; const r = re.exec(s); return (found[key] = r ? r.index : -1); };
  /** Where the comment open at from ends (the index of its "-->"; -1: never). @param {number} from */
  const commentEnd = from => { const a = found["-->"]; if (a !== undefined && (a < 0 || a >= from)) return a; return (found["-->"] = s.indexOf("-->", from)); };
  return { nextAt, commentEnd };
}
/** The brackets of s, indexed once for linkFinder. last*[p]: the last unescaped "[", unescaped "]" and escaped "]" before p;
 * next*[p]: the first unescaped "]" / newline at or after p. @param {string} s */
function linkTables(s) {
  const n = s.length, lastOpen = new Int32Array(n + 1), lastClose = new Int32Array(n + 1), lastEscClose = new Int32Array(n + 1), nextClose = new Int32Array(n + 2), nextNL = new Int32Array(n + 2), close = new Uint8Array(n);
  let bs = 0, lo = -1, lc = -1, lec = -1;
  for (let p = 0; p < n; p++) {
    lastOpen[p] = lo; lastClose[p] = lc; lastEscClose[p] = lec;
    const ch = s[p], esc = bs % 2 === 1;
    if (ch === "\\") { bs++; continue; }
    bs = 0;
    if (ch === "[" && !esc) lo = p; else if (ch === "]") { if (esc) lec = p; else { lc = p; close[p] = 1; } }
  }
  lastOpen[n] = lo; lastClose[n] = lc; lastEscClose[n] = lec;
  nextClose[n] = nextClose[n + 1] = n; nextNL[n] = nextNL[n + 1] = n;
  for (let p = n - 1; p >= 0; p--) { nextClose[p] = close[p] ? p : nextClose[p + 1]; nextNL[p] = s[p] === "\n" ? p : nextNL[p + 1]; }
  return { n, lastOpen, lastClose, lastEscClose, nextClose, nextNL };
}
/** @typedef {{E: number, t: RegExpExecArray}} LinkEnd the "]" that ends a link's text and the match of its "(url)" */
/** Finds [text](url) links in s: the text ends at the first "]" that is followed by a working "(url)"; every "]" before it
 * must close a "[...]" inside the text. Scanning that from each "[" was quadratic on runs of "[" (fuzzing), so the brackets
 * are indexed once and the outcome from each "]" is remembered. Same result as the single pattern this replaced. @param {string} s */
function linkFinder(s) {
  const LK = linkTables(s), tails = /** @type {Map<number, RegExpExecArray | null>} */ (new Map()), ends = /** @type {Map<number, LinkEnd | null>} */ (new Map());
  const TAIL = /\]\((?:\s*(?=[<>(]|[^\s()<>]))?<?((?:[^\s()<>]|\([^\s()<>]{0,256}\)){0,2048})>?(?:\s+(?:"([^"]*)"\s*)?)?\)/y;
  /** @param {number} E */
  const tailAt = E => { if (s[E + 1] !== "(") return null; if (tails.has(E)) return tails.get(E); TAIL.lastIndex = E; const r = TAIL.exec(s); tails.set(E, r); return r; };
  /** The next "]" after E on the same line, or -1. @param {number} E */
  const closeAfter = E => { const nx = LK.nextClose[E]; return nx >= LK.n || LK.nextNL[E] < nx ? -1 : nx; };
  /** From a "]" at E reached inside link text: the "]" that ends the text and its "(url)" match, or null. @param {number} E */
  const linkFrom = E => {
    const seen = []; let r = /** @type {LinkEnd | null | undefined} */ (null);
    for (;;) {
      if (ends.has(E)) { r = ends.get(E); break; }
      seen.push(E);
      const t = tailAt(E); if (t) { r = { E, t }; break; }
      const L = LK.lastOpen[E]; // this "]" closes a "[...]": its "[" comes after the previous "]", with no "\]" between
      if (!(L > LK.lastClose[E] && LK.lastEscClose[E] < L)) break;
      const nx = closeAfter(E + 1); if (nx < 0) break;
      E = nx;
    }
    for (const p of seen) ends.set(p, r || null);
    return r;
  };
  /** The link that starts with the "[" at i: [whole length, text, url, title] like the old pattern's match, or null. @param {number} i */
  return i => {
    const E = closeAfter(i + 1); if (E < 0) return null;
    const t = tailAt(E); let r = /** @type {LinkEnd | null | undefined} */ (t ? { E, t } : null);
    if (!r) {
      const L = LK.lastOpen[E]; if (!(L > i && LK.lastEscClose[E] < L)) return null;
      const nx = closeAfter(E + 1); if (nx < 0) return null;
      r = linkFrom(nx);
    }
    return r && [s.slice(i, r.E + r.t[0].length), s.slice(i + 1, r.E), r.t[1], r.t[2]];
  };
}
/** One pass over inline Markdown: i is where it is, f the marks in force, out the runs so far and buf the text not yet in one;
 * links and images are only made when the text has one.
 * @typedef {{s: string, i: number, f: Run, depth: number, out: Run[], buf: string, look: ReturnType<typeof lookahead>, links: ReturnType<typeof linkFinder> | null, images: Map<number, RegExpExecArray | null>}} Scan */
/** Reads what starts at p.i: true when it took something (p.i moved), false when the character is plain text. @typedef {(p: Scan) => boolean} InlineReader */
/** @param {Scan} p */
const flush = p => { if (p.buf) { p.out.push(Object.assign({}, p.f, { text: decodeEnt(p.buf) })); p.buf = ""; } };
/** Add one run with the marks in force plus these and go on after len characters. @param {Scan} p @param {number} len @param {Run} marks */
const addRun = (p, len, marks) => { flush(p); p.out.push(Object.assign({}, p.f, marks)); p.i += len; return true; };
/** Add the runs of a marked span's inner text, with the marks in force plus these, and go on after len characters. @param {Scan} p @param {number} len @param {string} inner @param {Run} extra */
function addSpan(p, len, inner, extra) {
  flush(p); const f = Object.assign({}, p.f, extra);
  if (p.depth > 12) p.out.push(Object.assign(f, { text: inner })); else p.out.push(...inline(inner, f, p.depth + 1));
  p.i += len; return true;
}
/** Add plain text for the next len characters. @param {Scan} p @param {number} len @param {string} text */
const addText = (p, len, text) => { p.buf += text; p.i += len; return true; };
/** @type {InlineReader} */
const readEscape = p => { const next = p.s[p.i + 1]; return next !== undefined && PUNCT.includes(next) && addText(p, 2, next); };
/** A run of backticks opens a span only with a closing run of the same length (CommonMark); else it stays text. @type {InlineReader} */
function readCode(p) {
  const rest = p.s.slice(p.i), m = /^(`+)(?!`)([\s\S]*?[^`])\1(?!`)/.exec(rest);
  if (m) return addRun(p, m[0].length, { text: m[2].replace(/^ (.*) $/, "$1"), code: true });
  const ticks = /** @type {RegExpExecArray} */ (/^`+/.exec(rest))[0]; return addText(p, ticks.length, ticks);
}
/** @type {InlineReader} */
function readMath(p) {
  const { s, i } = p; if (p.f.code || s[i + 1] === "$" || isWord(s[i - 1]) || s[i - 1] === "\\") return false;
  const m = /^\$([^\s$](?:[^$\n]*?[^\s$\\])?)\$(?![\w$])/.exec(s.slice(i));
  return !!m && addRun(p, m[0].length, { text: m[1], math: true });
}
/** A span between a pair of marks. @param {RegExp} re @param {Run} marks @returns {InlineReader} */
const readPair = (re, marks) => p => { const m = re.exec(p.s.slice(p.i)); return !!m && addSpan(p, m[0].length, m[1], marks); };
const readStrongStars = readPair(/^\*\*(?!\s)([\s\S]+?)(?<!\s)\*\*/, { b: true }), readItalicStar = readPair(/^\*(?![\s*])([\s\S]*?[^\s*])\*(?!\*)/, { i: true });
const readStrongLines = readPair(/^__(?!\s)([\s\S]+?)(?<!\s)__(?![\p{L}\p{N}_])/u, { b: true }), readItalicLine = readPair(/^_(?![\s_])([\s\S]*?[^\s_])_(?![\p{L}\p{N}_])/u, { i: true });
/** @type {InlineReader} */
const readUnderscores = p => !isWord(p.s[p.i - 1]) && (readStrongLines(p) || readItalicLine(p)); // never inside a word: snake_case_name
const IMG = /\]\(\s*<?([^\s)>]{1,2048})>?(?:\s+"[^"]*")?\s*\)/y;
/** ![alt](url "title"): the alt text runs to the first "]" or line end. @type {InlineReader} */
function readImage(p) {
  const { s, i } = p; if (s[i + 1] !== "[") return false;
  const q = p.look.nextAt("]nl", /[\]\n]/g, i + 2);
  if (!(q >= 0 && s[q] === "]" && s[q + 1] === "(")) return false;
  // the address runs to the next space, ")" or ">": skip the pattern when that is past its 2048-character cap
  const e = p.look.nextAt("imgEnd", /[\s)>]/g, q + 2);
  if (!p.images.has(q)) { IMG.lastIndex = q; p.images.set(q, e < 0 || e - q > 2060 ? null : IMG.exec(s)); }
  const t = p.images.get(q); if (!t) return false;
  flush(p); p.out.push({ img: t[1], alt: s.slice(i + 2, q).split("|")[0] }); p.i = q + t[0].length; return true;
}
/** @type {InlineReader} */
const readNote = p => { const m = p.s[p.i + 1] === "^" && /^\[\^([^\]\s]{1,64})\]/.exec(p.s.slice(p.i)); return !!m && addRun(p, m[0].length, { note: m[1] }); };
/** [[Page]] and [[Page|label]]: the label or the name; the outline and linked views leave nothing. @type {InlineReader} */
function readWikiLink(p) {
  const { s, i } = p; if (s[i + 1] !== "[") return false;
  const end = p.look.nextAt("]nl", /[\]\n]/g, i + 2);
  if (!(end > i + 2 && s[end] === "]" && s[end + 1] === "]")) return false;
  const inner = s.slice(i + 2, end), bar = inner.indexOf("|"), len = end + 2 - i;
  if (/^(toc|view:)/.test(inner)) return addText(p, len, "");
  return addText(p, len, bar >= 0 ? inner.slice(bar + 1) : inner.replace(/^page:[^|]*$/, "").replace(/[#^](?<![#^].*?[#^]).*$/, ""));
}
/** @type {InlineReader} */
function readLink(p) {
  if (p.look.nextAt("](", /\]\(/g, p.i) < 0) return false;
  if (!p.links) p.links = linkFinder(p.s);
  const m = p.links(p.i); if (!m) return false;
  const href = safeHref(m[2]);
  return addSpan(p, m[0].length, m[1], m[3] === "mention" || !href ? {} : { href });
}
/** @type {InlineReader} */
function readComment(p) {
  if (!p.s.startsWith("<!--", p.i)) return false;
  const end = p.look.commentEnd(p.i + 4); if (end < 0) return false;
  p.i = end + 3; return true;
}
/** <br>, or <https://…> and <mailto:…>. @type {InlineReader} */
function readBreakOrAddress(p) {
  const rest = p.s.slice(p.i); let m = /^<br\s*\/?>/i.exec(rest);
  if (m) { flush(p); p.out.push({ br: true }); p.i += m[0].length; return true; }
  m = /^<(https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+)>/i.exec(rest);
  return !!m && addSpan(p, m[0].length, m[1], { href: safeHref(m[1]) });
}
/** The HTML marks a note may hold (<b>, <sup>, <mark> …) as marks; any other HTML tag is dropped and its text kept. @type {InlineReader} */
function readHtmlTag(p) {
  const rest = p.s.slice(p.i), tag = /^<(b|strong|i|em|u|s|del|strike|sup|sub|mark|code|span)[\s>]/i.exec(rest.slice(0, 9));
  const closed = tag && p.look.nextAt("/" + tag[1].toLowerCase(), new RegExp("</" + tag[1] + "\\s*>", "gi"), p.i) >= 0;
  const pair = closed && /^<(b|strong|i|em|u|s|del|strike|sup|sub|mark|code|span)(?:\s[^<>]*)?>([\s\S]*?)<\/\1\s*>/i.exec(rest);
  if (pair) { const k = HTML_MARK[pair[1].toLowerCase()]; return addSpan(p, pair[0].length, pair[2], k ? { [k]: true } : {}); }
  const other = /^<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/i.exec(rest); return !!other && addText(p, other[0].length, "");
}
/** @type {InlineReader} */
function readDate(p) {
  const m = /^@(?:date|remind)\((\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\)/.exec(p.s.slice(p.i));
  return !!m && addText(p, m[0].length, m[1] + (m[2] ? " " + m[2] : ""));
}
/** A web address in the text, without the punctuation after it (a ")" stays when the address opened it). @type {InlineReader} */
function readWebAddress(p) {
  const m = !p.f.href && !isWord(p.s[p.i - 1]) && /^https?:\/\/[^\s<>"]+/i.exec(p.s.slice(p.i)); if (!m) return false;
  let u = m[0]; while (/[.,;:!?)\]'"]$/.test(u) && !(u.endsWith(")") && (u.match(/\(/g) || []).length >= (u.match(/\)/g) || []).length)) u = u.slice(0, -1);
  return addRun(p, u.length, { text: u, href: safeHref(u) || undefined });
}
/** The readers of each character that can start something, in the order they are tried. @type {Map<string, InlineReader[]>} */
const INLINE_READERS = new Map([
  ["\\", [readEscape]], ["`", [readCode]], ["$", [readMath]],
  ["*", [readStrongStars, readItalicStar]], ["_", [readUnderscores]],
  ["~", [readPair(/^~~(?!\s)([\s\S]+?)(?<!\s)~~/, { s: true })]], ["=", [readPair(/^==(?!\s)([^=\n][\s\S]*?)(?<!\s)==/, { mark: true })]],
  ["!", [readImage]], ["[", [readNote, readWikiLink, readLink]], ["<", [readComment, readBreakOrAddress, readHtmlTag]],
  ["@", [readDate]], ["h", [readWebAddress]], ["H", [readWebAddress]],
]);
/** Inline Markdown → runs. f: the marks in force (internal). @param {any} src @param {Run} [f] @param {number} [depth] @returns {Run[]} */
function inline(src, f = {}, depth = 0) {
  const s = String(src == null ? "" : src);
  const p = /** @type {Scan} */ ({ s, i: 0, f, depth, out: [], buf: "", look: lookahead(s), links: null, images: new Map() });
  while (p.i < s.length) {
    const readers = INLINE_READERS.get(s[p.i]);
    if (!readers || !readers.some(read => read(p))) { p.buf += s[p.i]; p.i++; }
  }
  flush(p);
  return depth ? p.out : tidy(p.out.map(r => { const o = /** @type {Run} */ ({}); for (const k in r) if (r[k] !== undefined && r[k] !== false) o[k] = r[k]; return o; }));
}
/** Plain text of runs (footnote marks and images left out). @param {Run[] | null | undefined} runs */
const plain = runs => (runs || []).map((/** @type {Run} */ r) => (r.br ? "\n" : r.text || "")).join("");

/* ---------------- block Markdown ---------------- */
/** A heading's text without trailing spaces or tabs and an optional closing run of #s (" ##"), in linear time. @param {string} t */
function headText(t) {
  let e = t.length; while (e && (t[e - 1] === " " || t[e - 1] === "\t")) e--;
  t = t.slice(0, e);
  let h = e; while (h && t[h - 1] === "#") h--;
  if (h < e && h > 0 && (t[h - 1] === " " || t[h - 1] === "\t")) { e = h; while (e && (t[e - 1] === " " || t[e - 1] === "\t")) e--; t = t.slice(0, e); }
  return t;
}
/** @type {Record<string, string>} */
const CALLOUT_ICON = { note: "💡", tip: "🌱", important: "📌", warning: "⚠️", caution: "🛑" };
const RE = {
  fence: /^(\s*)(`{3,}(?!`)|~{3,}(?!~))\s*(?!\s)([\w+#.-]*)(?![\w+#.-])(?![^`]*`)/, // (?!x): no backtracking
  heading: /^(#{1,6})[ \t]+(?![ \t])(.*)$/, // the closing #s and trailing blanks: headText (a lazy .*? here was quadratic on long runs of spaces)
  hr: /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/,
  item: /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(?:\[([ xX])\][ \t]+)?(?![ \t])(.*)$/,
  itemEmpty: /^([ \t]*)([-*+]|\d{1,9}[.)])(?:[ \t]+\[([ xX])\])?[ \t]*$/,
  quote: /^ {0,3}>[ \t]?(.*)$/,
  tableSep: /^\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)*(?:\|\s*)?$/,
  image: /^\s*!\[([^\]\n]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)\s*$/,
  file: /^\s*\[([^\]\n]*)\]\(\s*<?([^\s)>]+)>?\s+"(file|video|audio|pdf|card)"\s*\)\s*$/,
  fnDef: /^\[\^([^\]\s]{1,64})\]:[ \t]*(?![ \t])(.*)$/,
  mathOpen: /^\s*\$\$(.*)$/,
  details: /^\s*<details(\s+open)?\s*>\s*$/i,
  widths: /^\s*<!--\s*trellis:table\s+widths=([\d,\s]+)(?:opts=[a-z,]+\s*)?-->\s*$/, // the options (header column, numbered rows) are the app's own
  comment: /^\s*<!--[\s\S]*-->\s*$/,
};
/** @param {string} s */
const indentOf = s => { let n = 0; for (const ch of s) { if (ch === " ") n++; else if (ch === "\t") n += 4 - (n % 4); else break; } return n; };
/** A line with up to n columns of leading indentation removed (a tab counts to the next multiple of 4). @param {string} s @param {number} n */
const dedent = (s, n) => { let i = 0, w = 0; while (i < s.length && w < n && (s[i] === " " || s[i] === "\t")) { w += s[i] === "\t" ? 4 - (w % 4) : 1; i++; } return s.slice(i); };
/** Trellis block suffixes: " ^id" block ids, "<!-- align:x -->", leading direction marks. @param {any} s */
function blockText(s) {
  let align = "";
  s = String(s).replace(/^[\u200e\u200f]/, "");
  // trimEnd and (?<!\s): a run of spaces is scanned once, from its start (fuzzing: seconds on long runs of spaces)
  s = s.trimEnd().replace(/(?<!\s)\s+\^[A-Za-z0-9_-]{3,32}$/, "");
  s = s.replace(/(?<!\s)\s*<!--\s*align:(left|center|right)\s*-->$/i, (/** @type {string} */ m, /** @type {string} */ a) => { align = a.toLowerCase(); return ""; }).trimEnd();
  s = s.replace(/(?<!\s)\s+\^[A-Za-z0-9_-]{3,32}$/, "");
  return { text: s, align };
}
/** @param {string | undefined} s */
const isBlank = s => !s || !s.trim();
/** The cells of a Markdown table row (outer pipes dropped; \| and pipes inside `code` stay in the cell). @param {string} line */
function splitRow(line) {
  let s = line.trim(); if (s.startsWith("|")) s = s.slice(1); if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells = []; let cur = "", tick = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
    if (ch === "`") tick = !tick;
    if (ch === "|" && !tick) { cells.push(cur); cur = ""; continue; }
    cur += ch;
  }
  cells.push(cur);
  return cells.map(c => c.trim());
}
/** A table cell: lines split by <br>; "- ", "- [ ]", "1. " lines get a visible marker. @param {string} text */
function cellRuns(text) {
  const lines = text.split(/<br\s*\/?>/i);
  const out = /** @type {Run[]} */ ([]);
  lines.forEach((/** @type {string} */ ln, /** @type {number} */ k) => {
    let m; let t = ln;
    if ((m = /^\s*[-*+]\s+\[([ xX])\]\s+(?!\s)(.*)$/.exec(ln))) t = (m[1] === " " ? "☐ " : "☑ ") + m[2];
    else if ((m = /^\s*[-*+]\s+(?!\s)(.*)$/.exec(ln))) t = "• " + m[1];
    if (k) out.push({ br: true });
    out.push(...inline(blockText(t).text));
  });
  return tidy(out);
}
/** The state of one parseBlocks run: i is the line it is at, para the paragraph being gathered (paraAlign: its alignment),
 * widths the column widths a line before the next table gave.
 * @typedef {{lines: string[], i: number, ctx: Ctx, depth: number, out: Block[], para: string[], paraAlign: string, widths: number[] | null}} BlockScan */
/** Reads the block that starts at line raw (p.lines[p.i]): true when it did (p.i moved), false when the line starts another kind. @typedef {(p: BlockScan, raw: string) => boolean} BlockReader */
/** End the paragraph being gathered, if any: its lines joined by spaces, or by a break after two spaces or a backslash. @param {BlockScan} p */
function flushPara(p) {
  const para = p.para; if (!para.length) return;
  const runs = /** @type {Run[]} */ ([]);
  para.forEach((ln, k) => {
    const hard = (ln.endsWith("  ") || ln.endsWith("\\")) && k < para.length - 1; // not / {2,}$/: quadratic on long runs (fuzzing)
    const t = (ln.endsWith("\\") ? ln.slice(0, -1) : ln).trim();
    if (k && !(runs.length && runs[runs.length - 1].br)) runs.push({ text: " " });
    runs.push(...inline(t));
    if (hard) runs.push({ br: true });
  });
  const r = tidy(runs);
  if (r.length) p.out.push({ t: "para", runs: r, align: p.paraAlign });
  p.para = []; p.paraAlign = "";
}
/** End the paragraph, add a block that is one line long and go on after it. @param {BlockScan} p @param {Block} [block] none: the line leaves nothing */
function oneLine(p, block) { flushPara(p); if (block) p.out.push(block); p.i++; return true; }
/** The lines from the next one up to the one that matches end, which is passed too. @param {BlockScan} p @param {RegExp} end */
function linesUntil(p, end) {
  const body = []; p.i++;
  while (p.i < p.lines.length && !end.test(p.lines[p.i])) { body.push(p.lines[p.i]); p.i++; }
  p.i++; return body;
}
/** @type {BlockReader} */
function readFence(p, raw) {
  const m = RE.fence.exec(raw); if (!m) return false;
  flushPara(p); const mark = m[2], lang = (m[3] || "").toLowerCase();
  const text = linesUntil(p, new RegExp("^\\s*" + mark[0] + "{" + mark.length + ",}\\s*$")).map(ln => dedent(ln, m[1].length)).join("\n");
  p.out.push(lang === "math" || lang === "latex" || lang === "tex" ? { t: "math", tex: text } : { t: "code", lang, text });
  return true;
}
/** Display math, $$ … $$ on one line or several. @type {BlockReader} */
function readMathBlock(p, raw) {
  const m = RE.mathOpen.exec(raw); if (!m || p.depth >= 20) return false;
  const first = m[1]; if (/\$\$\s*$/.test(first) && first.trim() !== "") return oneLine(p, { t: "math", tex: first.replace(/\$\$\s*$/, "").trim() });
  flushPara(p); const body = (first.trim() ? [first] : []).concat(linesUntil(p, /\$\$\s*$/)), end = p.lines[p.i - 1];
  if (p.i <= p.lines.length) { const last = end.replace(/\$\$\s*$/, ""); if (last.trim()) body.push(last); }
  p.out.push({ t: "math", tex: body.join("\n").trim() });
  return true;
}
/** A toggle: <details> … </details>, with the first <summary> line of its own as the title. @type {BlockReader} */
function readToggle(p, raw) {
  if (!RE.details.test(raw)) return false;
  flushPara(p); p.i++; let title = "", level = 0, open = 1; const body = [];
  for (; p.i < p.lines.length; p.i++) {
    const ln = p.lines[p.i]; let m;
    if (RE.details.test(ln)) open++;
    else if (/^\s*<\/details>\s*$/i.test(ln) && !--open) { p.i++; break; }
    if (open === 1 && !title && (m = /^\s*<summary>([\s\S]*?)<\/summary>\s*$/i.exec(ln))) {
      const h = /^<h([1-3])>([\s\S]*)<\/h\1>$/i.exec(m[1].trim()); title = h ? h[2] : m[1]; level = h ? +h[1] : 0; continue;
    }
    body.push(ln);
  }
  p.out.push({ t: "toggle", runs: inline(blockText(title).text), level, blocks: parseBlocks(body, p.ctx, p.depth + 1) });
  return true;
}
/** The lines of each "::: column" of a columns block. @param {string[]} body */
function columnsOf(body) {
  const cols = /** @type {string[][]} */ ([]); let cur = /** @type {string[] | null} */ (null);
  body.forEach(l => { if (/^\s*:::\s*column\s*$/.test(l)) { cur = []; cols.push(cur); } else if (/^\s*:::\s*$/.test(l)) cur = null; else if (cur) cur.push(l); });
  return cols;
}
/** ::: gallery, :::: columns and ::: column. @type {BlockReader} */
function readColons(p, raw) {
  const m = /^\s*(:{3,})\s*(?:(gallery|columns|column)\s*)?$/.exec(raw); if (!m || !m[2]) return false;
  flushPara(p); const body = linesUntil(p, new RegExp("^\\s*" + m[1] + "\\s*$"));
  if (m[2] === "gallery") body.filter(l => !isBlank(l)).forEach(l => { const g = RE.image.exec(l); if (g) p.out.push(imageBlock(g)); });
  else if (m[2] === "columns") p.out.push({ t: "columns", cols: columnsOf(body).map(c => parseBlocks(c, p.ctx, p.depth + 1)) });
  else p.out.push(...parseBlocks(body, p.ctx, p.depth + 1));
  return true;
}
/** Lines that show nothing: the widths of the table below, comments, the outline, linked views, buttons and news. @type {BlockReader} */
function readHidden(p, raw) {
  const m = RE.widths.exec(raw); if (m) p.widths = m[1].split(",").map(x => Math.max(0, parseInt(x, 10) || 0));
  return !!(m || RE.comment.test(raw) || /^\s*\[\[(toc|view:[^\]]*|button:[^\]]*|news(?::[^\]]*)?)\]\]\s*$/.test(raw)) && oneLine(p);
}
/** A footnote's text, with its indented continuation lines. @type {BlockReader} */
function readFootnote(p, raw) {
  const m = RE.fnDef.exec(raw); if (!m || p.depth !== 0) return false;
  flushPara(p); const parts = [m[2]]; p.i++;
  while (p.i < p.lines.length && !isBlank(p.lines[p.i]) && indentOf(p.lines[p.i]) >= 2) { parts.push(p.lines[p.i].trim()); p.i++; }
  p.ctx.notes[m[1]] = inline(parts.join(" "));
  return true;
}
/** @type {BlockReader} */
function readHeading(p, raw) {
  const m = RE.heading.exec(raw); if (!m) return false;
  const bt = blockText(headText(m[2])); return oneLine(p, { t: "heading", level: m[1].length, runs: inline(bt.text), align: bt.align });
}
/** @type {BlockReader} */
const readRule = (p, raw) => RE.hr.test(raw) && oneLine(p, { t: "hr" });
/** A picture or a file (video, audio, PDF, card) on a line of its own. @type {BlockReader} */
function readMedia(p, raw) {
  let m = RE.image.exec(raw); if (m) return oneLine(p, imageBlock(m));
  m = RE.file.exec(raw); if (!m) return false;
  return oneLine(p, m[3] === "card" ? { t: "para", runs: inline(`[${m[1] || m[2]}](${m[2]})`) } : { t: "file", name: m[1] || m[2], src: m[2], kind: m[3] });
}
/** > lines: a quote, or a callout when they start with [!kind]. @type {BlockReader} */
function readQuote(p, raw) {
  if (!RE.quote.test(raw)) return false;
  flushPara(p); const body = []; let m;
  while (p.i < p.lines.length && (m = RE.quote.exec(p.lines[p.i]))) { body.push(m[1]); p.i++; }
  const c = /^\[!(note|tip|important|warning|caution)\][ \t]*(?![ \t])(\S*)(?!\S)[ \t]*(?![ \t])(.*)$/i.exec(body[0] || "");
  if (!c) { p.out.push({ t: "quote", blocks: parseBlocks(body, p.ctx, p.depth + 1) }); return true; }
  const kind = c[1].toLowerCase(); let icon = c[2], title = c[3];
  if (icon && /[\p{L}\p{N}]/u.test(icon)) { title = (icon + " " + title).trim(); icon = ""; }
  p.out.push({ t: "callout", kind, icon: icon || CALLOUT_ICON[kind], title: title ? inline(title) : [], blocks: parseBlocks(body.slice(1), p.ctx, p.depth + 1) });
  return true;
}
/** @type {BlockReader} */
function readTable(p, raw) {
  const { lines } = p, sep = lines[p.i + 1];
  if (!(raw.includes("|") && p.i + 1 < lines.length && RE.tableSep.test(sep) && sep.includes("-"))) return false;
  flushPara(p); const head = splitRow(raw); const align = splitRow(sep).map(c => (/^:-+:$/.test(c) ? "c" : /(?<!-)-+:$/.test(c) ? "r" : /^:-+/.test(c) ? "l" : ""));
  const rows = [head.map(c => ({ runs: cellRuns(c) }))]; p.i += 2;
  while (p.i < lines.length && !isBlank(lines[p.i]) && lines[p.i].includes("|")) { const r = splitRow(lines[p.i]); rows.push(head.map((_, k) => ({ runs: cellRuns(r[k] || "") }))); p.i++; }
  p.out.push({ t: "table", rows, header: true, align, widths: p.widths && p.widths.length ? p.widths.slice(0, head.length) : null }); p.widths = null;
  return true;
}
/** @type {BlockReader} */
function readList(p, raw) {
  if (!RE.item.test(raw) && !RE.itemEmpty.test(raw)) return false;
  flushPara(p); const r = parseList(p.lines, p.i, p.ctx, p.depth); p.out.push(r.block); p.i = r.next;
  return true;
}
/** Any other line: text of the paragraph being gathered. @param {BlockScan} p @param {string} raw */
function readText(p, raw) {
  const bt = blockText(raw);
  if (!p.para.length) p.paraAlign = bt.align;
  p.para.push(bt.text.replace(/^\s+/, ""));
  p.i++;
}
/** The readers in the order they are tried. @type {BlockReader[]} */
const BLOCK_READERS = [readFence, readMathBlock, readToggle, readColons, readHidden, readFootnote, readHeading, readRule, readMedia, readQuote, readTable, readList];
/** Parse Markdown lines into DocModel blocks (headings, paragraphs, lists, quotes, callouts, code, math, tables, images, files, toggles, columns, rules, references); containers recurse with depth + 1. @param {string[]} lines @param {Ctx} ctx footnotes and options @param {number} [depth] @returns {Block[]} */
function parseBlocks(lines, ctx, depth = 0) {
  const p = /** @type {BlockScan} */ ({ lines, i: 0, ctx, depth, out: [], para: [], paraAlign: "", widths: null });
  while (p.i < lines.length) {
    const raw = lines[p.i];
    if (isBlank(raw)) { oneLine(p); continue; }
    let taken = false; for (const read of BLOCK_READERS) { taken = read(p, raw); if (taken) break; } // a loop, not some(): quotes in quotes recurse, and this keeps the stack low
    if (!taken) readText(p, raw);
  }
  flushPara(p);
  return p.out;
}
/** An image block from a ![alt|width|align](src) match. @param {string[]} m */
function imageBlock(m) {
  const parts = m[1].split("|"); const alt = parts[0] || "";
  let width = "", align = "";
  parts.slice(1).forEach((/** @type {string} */ p) => { p = p.trim(); if (/^\d{1,3}%$/.test(p) || /^\d{1,5}(px)?$/.test(p)) width = p.replace(/px$/, ""); else if (/^(left|center|right)$/i.test(p)) align = p.toLowerCase(); });
  return { t: "image", src: m[2], alt, width, align };
}
/** @param {string} s */
const itemOf = s => RE.item.exec(s) || (() => { const e = RE.itemEmpty.exec(s); return e ? [e[0], e[1], e[2], e[3], ""] : null; })();
/** Parse the list starting at line i (nested by indent; to-dos keep their state) into a list block and say where it ends. @returns {{block: Block, next: number}} @param {string[]} lines @param {number} i @param {Ctx} ctx @param {number} depth */
function parseList(lines, i, ctx, depth) {
  const n = lines.length; const first = /** @type {string[]} */ (itemOf(lines[i])); const base = indentOf(first[1]);
  const ordered = /\d/.test(first[2]); const block = { t: "list", ordered, start: ordered ? parseInt(first[2], 10) : 1, items: /** @type {Block[]} */ ([]) };
  let cur = /** @type {Block | null} */ (null), sub = /** @type {string[]} */ ([]);
  const close = () => { if (cur) { if (sub.length) cur.blocks = parseBlocks(sub, ctx, depth + 1); block.items.push(cur); } cur = null; sub = []; };
  while (i < n) {
    const ln = lines[i];
    if (isBlank(ln)) {
      let j = i + 1; while (j < n && isBlank(lines[j])) j++;
      if (j < n && (indentOf(lines[j]) > base || (itemOf(lines[j]) && indentOf(lines[j]) === base && /\d/.test(/** @type {string[]} */ (itemOf(lines[j]))[2]) === ordered))) { if (cur && indentOf(lines[j]) > base) sub.push(""); i = j; continue; }
      break;
    }
    const m = itemOf(ln); const ind = indentOf(ln);
    if (m && ind <= base + 1 && ind >= base) {
      if (/\d/.test(m[2]) !== ordered) break;
      close();
      const bt = blockText(m[4]);
      cur = { runs: inline(bt.text), check: m[3] == null ? null : m[3] !== " ", blocks: [] };
      i++; continue;
    }
    if (ind > base && cur) { sub.push(dedent(ln, base + 2)); i++; continue; }
    if (m && ind < base) break;
    break;
  }
  close();
  return { block, next: i };
}
/** A time (ms or text) as an ISO 8601 UTC string without milliseconds, or "". @param {any} v */
const iso = v => { if (v == null || v === "") return ""; const d = typeof v === "number" ? new Date(v) : new Date(String(v)); return isNaN(/** @type {any} */ (d)) ? "" : d.toISOString().replace(/\.\d{3}Z$/, "Z"); };
/** Document metadata with every field normalised (text trimmed, keywords a list, dates ISO, the title block flag). @param {any} [meta] */
function normMeta(meta = {}) {
  return {
    title: String(meta.title == null ? "" : meta.title).trim(), subject: String(meta.subject || ""), description: String(meta.description || ""),
    keywords: Array.isArray(meta.keywords) ? meta.keywords.map(String).filter(Boolean) : [], author: String(meta.author || ""), language: String(meta.language || ""),
    created: iso(meta.created), modified: iso(meta.modified || meta.created), titleBlock: meta.titleBlock !== false, generator: String(meta.generator || "Trellis"),
  };
}
/** Markdown → DocModel. meta: {title, created, modified, …, refs: [Markdown], refsHeading} (refs: bibliography entries). @param {any} md @param {any} [meta] */
function fromMarkdown(md, meta = {}) {
  let src = String(md == null ? "" : md).replace(/\r\n?/g, "\n");
  src = src.replace(/^---\n[\s\S]*?\n---\n/, ""); // YAML front matter (slip-box notes)
  const ctx = { notes: {} };
  const blocks = parseBlocks(src.split("\n"), ctx);
  const refs = Array.isArray(meta.refs) ? meta.refs.filter((/** @type {any} */ r) => r != null && String(r).trim()) : [];
  if (refs.length) { blocks.push({ t: "heading", level: 2, runs: [{ text: String(meta.refsHeading || "References") }] }); refs.forEach((/** @type {any} */ r) => blocks.push({ t: "bib", runs: inline(r) })); }
  return { kind: "doc", meta: normMeta(meta), blocks, notes: ctx.notes };
}

/* ---------------- spreadsheets ---------------- */
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/, DT_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/;
// dup-ok: lib/ module vendored to the server, self-contained
/** @param {number | string} x @param {number} [w] */
const pad = (x, w = 2) => String(x).padStart(w, "0");
/** @param {Date} d */
const localDT = d => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
/** One typed cell. type: "text" | "number" | "bool" | "date" | "auto" (default: from the JavaScript type). @param {any} v @param {string} [type] */
function cell(v, type = "auto") {
  if (v && typeof v === "object" && !(v instanceof Date) && typeof v.t === "string" && "v" in v) return v; // already a cell
  if (v == null || v === "" || (typeof v === "number" && !isFinite(v))) return { t: "e", v: "" };
  if (type === "text") return { t: "s", v: String(v) };
  if (type === "bool" || type === "check" || (type === "auto" && typeof v === "boolean")) return { t: "b", v: v === true || v === "true" || v === 1 };
  if (type === "number" || (type === "auto" && typeof v === "number")) {
    const num = typeof v === "number" ? v : Number(String(v).replace(/[\s,_]/g, ""));
    return isFinite(num) && String(v).trim() !== "" ? { t: "n", v: num } : { t: "s", v: String(v) };
  }
  if (type === "date" || (type === "auto" && v instanceof Date)) {
    if (v instanceof Date) return isNaN(/** @type {any} */ (v)) ? { t: "e", v: "" } : { t: "dt", v: localDT(v) };
    if (typeof v === "number") return { t: "dt", v: localDT(new Date(v)) };
    const s = String(v); let m;
    if ((m = DT_RE.exec(s))) return { t: "dt", v: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || "00"}` };
    if ((m = DATE_RE.exec(s))) return { t: "d", v: s };
    return { t: "s", v: s };
  }
  return { t: "s", v: String(v) };
}
// reserved in sheet names (ODF and Excel): [ ] * ? : / \ ; at most 31 characters, never empty, unique
/** @param {any[]} list */
function sheetNames(list) {
  const used = new Set();
  return list.map((/** @type {any} */ x, /** @type {number} */ k) => {
    let s = String(x || "").replace(/[[\]*?:/\\\u0000-\u001f]/g, " ").replace(/^'+|(?<!')'+$/g, "").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet" + (k + 1);
    let t = s, j = 2; while (used.has(t.toLowerCase())) { const suf = " (" + j++ + ")"; t = s.slice(0, 31 - suf.length) + suf; }
    used.add(t.toLowerCase()); return t;
  });
}
/** Spreadsheet column letters of a 0-based index (0 → "A", 26 → "AA"); used by lib/odf.js and lib/ooxml.js. @param {number} k */
const colName = k => { let s = ""; k++; while (k > 0) { const m = (k - 1) % 26; s = String.fromCharCode(65 + m) + s; k = Math.floor((k - 1) / 26); } return s; };
/** A sheet name quoted for a cell range ("'Q1 ''24'"). @param {any} n */
const quoteSheet = n => "'" + String(n).replace(/'/g, "''") + "'";
/** spec {title, created, modified, sheets: [{name, columns: [{label, type, width (cm) | px}], rows: [[value]], filter}]}. @param {any} [spec] */
function sheetModel(spec = {}) {
  const sheets = (spec.sheets || []).map((/** @type {any} */ sh) => {
    const columns = (sh.columns || []).map((/** @type {any} */ c) => (typeof c === "string" ? { label: c } : c)).map((/** @type {any} */ c) => ({ label: String(c.label == null ? "" : c.label), type: c.type || "auto", width: 0, px: c.px || 0, _w: c.width }));
    const rows = (sh.rows || []).map((/** @type {any} */ r) => columns.map((/** @type {any} */ c, /** @type {number} */ k) => cell(r[k], c.type)));
    columns.forEach((/** @type {any} */ c, /** @type {number} */ k) => {
      if (c._w) c.width = +c._w; else if (c.px) c.width = Math.round(c.px * 2.646) / 100;
      else { const len = Math.max(c.label.length + 2, ...rows.slice(0, 200).map((/** @type {any} */ r) => (r[k].t === "s" ? Math.min(60, r[k].v.length) : r[k].t === "dt" ? 16 : r[k].t === "d" ? 10 : String(r[k].v).length))); c.width = Math.round(Math.min(12, Math.max(2, len * 0.22)) * 100) / 100; }
      delete c._w; delete c.px;
    });
    return { name: sh.name, columns, rows, filter: sh.filter !== false };
  });
  sheetNames(sheets.map((/** @type {any} */ s) => s.name)).forEach((/** @type {string} */ nm, /** @type {number} */ k) => { sheets[k].name = nm; });
  if (!sheets.length) sheets.push({ name: "Sheet1", columns: [], rows: [], filter: false });
  return { kind: "sheet", meta: normMeta(spec), sheets };
}

/* ---------------- presentations ---------------- */
const MAX_BULLETS = 12;
/** spec {title, slides: [{title, bullets: [string | {text | runs, level}], notes, image}]} → SlideModel (long slides split). @param {any} [spec] */
function slideModel(spec = {}) {
  const slides = /** @type {any[]} */ ([]);
  (spec.slides || []).forEach((/** @type {any} */ s) => {
    const bullets = (s.bullets || []).map((/** @type {any} */ b) => (typeof b === "string" ? { runs: inline(b), level: 0 } : { runs: b.runs || inline(b.text || ""), level: Math.max(0, Math.min(4, b.level | 0)) }));
    const title = String(s.title == null ? "" : s.title);
    if (bullets.length <= MAX_BULLETS) { slides.push({ title, bullets, notes: String(s.notes || ""), image: s.image || null }); return; }
    for (let k = 0; k < bullets.length; k += MAX_BULLETS) slides.push({ title: k ? title + " (" + (k / MAX_BULLETS + 1) + ")" : title, bullets: bullets.slice(k, k + MAX_BULLETS), notes: k ? "" : String(s.notes || ""), image: k ? null : s.image || null });
  });
  return { kind: "slides", meta: normMeta(spec), slides };
}
/** Bullets of blocks: list items keep their nesting, paragraphs are top-level bullets. @param {Block[]} blocks @param {number} level @param {any[]} out */
function bulletsOf(blocks, level, out) {
  for (const b of blocks) {
    if (b.t === "list") b.items.forEach((/** @type {any} */ it) => { out.push({ runs: (it.check == null ? [] : [{ text: it.check ? "☑ " : "☐ " }]).concat(it.runs), level }); bulletsOf(it.blocks || [], level + 1, out); });
    else if (b.t === "para" || b.t === "bib") out.push({ runs: b.runs, level });
    else if (b.t === "heading" || b.t === "toggle") { out.push({ runs: b.runs, level }); if (b.blocks) bulletsOf(b.blocks, level + 1, out); }
    else if (b.t === "quote" || b.t === "callout") bulletsOf(b.blocks, level, out);
    else if (b.t === "code" || b.t === "math") out.push({ runs: [{ text: (b.text || b.tex || "").split("\n")[0], code: true }], level });
    else if (b.t === "columns") b.cols.forEach((/** @type {Block[]} */ c) => bulletsOf(c, level, out));
  }
  return out;
}
/** DocModel → SlideModel: one slide per heading of the top level present, else one per top-level outline item; a title slide
    first (opts.titleSlide, default true). @param {any} doc @param {any} [opts] */
function slidesFromDoc(doc, opts = {}) {
  const title = opts.title != null ? String(opts.title) : doc.meta.title;
  const blocks = doc.blocks.filter((/** @type {Block} */ b) => b.t !== "hr");
  const slides = /** @type {any[]} */ ([]);
  if (opts.titleSlide !== false && title) slides.push({ title, bullets: opts.subtitle ? [{ runs: [{ text: String(opts.subtitle) }], level: 0 }] : [] });
  const hs = blocks.filter((/** @type {Block} */ b) => b.t === "heading"); const top = hs.length ? Math.min(...hs.map((/** @type {Block} */ h) => h.level)) : 0;
  if (top) {
    let cur = /** @type {any} */ (null); const lead = /** @type {Block[]} */ ([]);
    for (const b of blocks) {
      if (b.t === "heading" && b.level === top) { cur = { title: plain(b.runs), body: [] }; slides.push(cur); }
      else if (cur) cur.body.push(b); else lead.push(b);
    }
    if (lead.length) slides.splice(opts.titleSlide !== false && title ? 1 : 0, 0, { title: title || "", body: lead });
    slides.forEach(s => { if (s.body) { s.bullets = bulletsOf(s.body, 0, []); delete s.body; } });
  } else {
    const lists = blocks.filter((/** @type {Block} */ b) => b.t === "list");
    if (lists.length) {
      const other = bulletsOf(blocks.filter((/** @type {Block} */ b) => b.t !== "list"), 0, []);
      if (other.length) slides.push({ title: title || "", bullets: other });
      lists.forEach((/** @type {Block} */ l) => l.items.forEach((/** @type {any} */ it) => slides.push({ title: (it.check == null ? "" : it.check ? "☑ " : "☐ ") + plain(it.runs), bullets: bulletsOf(it.blocks || [], 0, []) })));
    } else slides.push({ title: title || "", bullets: bulletsOf(blocks, 0, []) });
  }
  return slideModel({ title, created: opts.created, modified: opts.modified, slides: slides.map(s => ({ title: s.title, bullets: s.bullets.map((/** @type {any} */ b) => ({ runs: b.runs.filter((/** @type {Run} */ r) => !r.img), level: b.level })) })) });
}

export { fromMarkdown, inline, plain, resource, sheetModel, cell, sheetNames, colName, quoteSheet, slideModel, slidesFromDoc, zip, crc32, xml, attr, safeHref, guardFormula, imageInfo, dataUrl, utf8, iso };
export default { fromMarkdown, inline, plain, resource, sheetModel, cell, sheetNames, colName, quoteSheet, slideModel, slidesFromDoc, zip, crc32, xml, attr, safeHref, guardFormula, imageInfo, dataUrl, utf8, iso };
