/* Vendored from the Trellis app (lib/docmodel.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/docmodel.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisDocModel = (() => {
const BAD_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
const clean = s => String(s == null ? "" : s).replace(BAD_XML, "");
const xml = s => clean(s).replace(/[&<>]/g, c => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));
const attr = s => clean(s).replace(/[&<>"'\t\n\r]/g, c => ( ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;", "\t": "&#9;", "\n": "&#10;", "\r": "&#13;" })[c]));
function safeHref(u) {
  const s = String(u == null ? "" : u).trim();
  if (/^https?:\/\/[^\s<>"]+$/i.test(s) || /^mailto:[^\s<>"]+$/i.test(s) || /^#[\w.:-]{1,200}$/.test(s)) return s;
  return "";
}
const guardFormula = s => /^[=+\-@\t\r]/.test(String(s == null ? "" : s));
const utf8 = s => (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(String(s)) : Uint8Array.from(Buffer.from(String(s), "utf8")));

let CRC = null;
function crc32(b) {
  if (!CRC) CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
}
function dosStamp(d) {
  if (!(d instanceof Date) || isNaN( (d))) return { time: 0, date: 0x21 };
  const y = Math.min(2107, Math.max(1980, d.getFullYear()));
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
function zip(files, opts = {}) {
  const st = dosStamp(opts.date);
  const parts = [], central = []; let off = 0;
  const u16 = ( v) => [v & 255, (v >> 8) & 255], u32 = ( v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const seen = new Set();
  for (const f of files) {
    const nm = String(f.name);
    if (!nm || seen.has(nm) || /^\/|\\|(^|\/)\.\.(\/|$)/.test(nm)) throw new Error("zip: bad or duplicate entry name " + JSON.stringify(nm));
    seen.add(nm);
    const name = utf8(nm), data = typeof f.data === "string" ? utf8(f.data) : f.data, crc = crc32(data);
    const flags = /[^\x20-\x7e]/.test(nm) ? 0x800 : 0;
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

function imageInfo(b) {
  if (!b || b.length < 24) return null;
  const be16 = ( i) => (b[i] << 8) | b[i + 1], be32 = ( i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const le16 = ( i) => b[i] | (b[i + 1] << 8), le32 = ( i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + (b[i + 3] << 24 >>> 0);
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
function dataUrl(u) {
  const m = /^data:(image\/(?:png|jpe?g|gif|webp|bmp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(u || ""));
  if (!m) return null;
  const s = m[2].replace(/\s+/g, "");
  let bytes;
  if (typeof atob === "function") { let bin; try { bin = atob(s); } catch (e) { return null; } bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); }
  else bytes = Uint8Array.from(Buffer.from(s, "base64"));
  return { type: m[1].toLowerCase().replace("jpg", "jpeg"), bytes };
}

function resource(src, images) {
  let res = (images && Object.hasOwn(images, src) && images[src]) || null;
  if (!res) res = dataUrl(src);
  if (!res || !res.bytes || !res.bytes.length) return null;
  const info = imageInfo(res.bytes); if (!info) return null;
  return { bytes: res.bytes, type: info.type, ext: info.ext, width: info.width || +res.width || 0, height: info.height || +res.height || 0 };
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", "#39": "'" };
const decodeEnt = s => s.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]+\d*);/gi, ( m, e) => {
  if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ""; }
  return Object.hasOwn(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : m;
});
const FLAGS = ["b", "i", "u", "s", "code", "mark", "sup", "sub", "math", "href"];
const sameFlags = (a, b) => FLAGS.every(k => (a[k] || false) === (b[k] || false));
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
const isWord = c => !!c && /[\p{L}\p{N}_]/u.test(c);
const HTML_MARK = { b: "b", strong: "b", i: "i", em: "i", u: "u", s: "s", del: "s", strike: "s", sup: "sup", sub: "sub", mark: "mark", code: "code" };
function lookahead(s) {
  const found = ({});
  const nextAt = (key, re, from) => { const a = found[key]; if (a !== undefined && (a < 0 || a >= from)) return a; re.lastIndex = from; const r = re.exec(s); return (found[key] = r ? r.index : -1); };
  const commentEnd = from => { const a = found["-->"]; if (a !== undefined && (a < 0 || a >= from)) return a; return (found["-->"] = s.indexOf("-->", from)); };
  return { nextAt, commentEnd };
}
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
function linkFinder(s) {
  const LK = linkTables(s), tails = (new Map()), ends = (new Map());
  const TAIL = /\]\((?:\s*(?=[<>(]|[^\s()<>]))?<?((?:[^\s()<>]|\([^\s()<>]{0,256}\)){0,2048})>?(?:\s+(?:"([^"]*)"\s*)?)?\)/y;
  const tailAt = E => { if (s[E + 1] !== "(") return null; if (tails.has(E)) return tails.get(E); TAIL.lastIndex = E; const r = TAIL.exec(s); tails.set(E, r); return r; };
  const closeAfter = E => { const nx = LK.nextClose[E]; return nx >= LK.n || LK.nextNL[E] < nx ? -1 : nx; };
  const linkFrom = E => {
    const seen = []; let r = (null);
    for (;;) {
      if (ends.has(E)) { r = ends.get(E); break; }
      seen.push(E);
      const t = tailAt(E); if (t) { r = { E, t }; break; }
      const L = LK.lastOpen[E];
      if (!(L > LK.lastClose[E] && LK.lastEscClose[E] < L)) break;
      const nx = closeAfter(E + 1); if (nx < 0) break;
      E = nx;
    }
    for (const p of seen) ends.set(p, r || null);
    return r;
  };
  return i => {
    const E = closeAfter(i + 1); if (E < 0) return null;
    const t = tailAt(E); let r = (t ? { E, t } : null);
    if (!r) {
      const L = LK.lastOpen[E]; if (!(L > i && LK.lastEscClose[E] < L)) return null;
      const nx = closeAfter(E + 1); if (nx < 0) return null;
      r = linkFrom(nx);
    }
    return r && [s.slice(i, r.E + r.t[0].length), s.slice(i + 1, r.E), r.t[1], r.t[2]];
  };
}
const flush = p => { if (p.buf) { p.out.push(Object.assign({}, p.f, { text: decodeEnt(p.buf) })); p.buf = ""; } };
const addRun = (p, len, marks) => { flush(p); p.out.push(Object.assign({}, p.f, marks)); p.i += len; return true; };
function addSpan(p, len, inner, extra) {
  flush(p); const f = Object.assign({}, p.f, extra);
  if (p.depth > 12) p.out.push(Object.assign(f, { text: inner })); else p.out.push(...inline(inner, f, p.depth + 1));
  p.i += len; return true;
}
const addText = (p, len, text) => { p.buf += text; p.i += len; return true; };
const readEscape = p => { const next = p.s[p.i + 1]; return next !== undefined && PUNCT.includes(next) && addText(p, 2, next); };
function readCode(p) {
  const rest = p.s.slice(p.i), m = /^(`+)(?!`)([\s\S]*?[^`])\1(?!`)/.exec(rest);
  if (m) return addRun(p, m[0].length, { text: m[2].replace(/^ (.*) $/, "$1"), code: true });
  const ticks = (/^`+/.exec(rest))[0]; return addText(p, ticks.length, ticks);
}
function readMath(p) {
  const { s, i } = p; if (p.f.code || s[i + 1] === "$" || isWord(s[i - 1]) || s[i - 1] === "\\") return false;
  const m = /^\$([^\s$](?:[^$\n]*?[^\s$\\])?)\$(?![\w$])/.exec(s.slice(i));
  return !!m && addRun(p, m[0].length, { text: m[1], math: true });
}
const readPair = (re, marks) => p => { const m = re.exec(p.s.slice(p.i)); return !!m && addSpan(p, m[0].length, m[1], marks); };
const readStrongStars = readPair(/^\*\*(?!\s)([\s\S]+?)(?<!\s)\*\*/, { b: true }), readItalicStar = readPair(/^\*(?![\s*])([\s\S]*?[^\s*])\*(?!\*)/, { i: true });
const readStrongLines = readPair(/^__(?!\s)([\s\S]+?)(?<!\s)__(?![\p{L}\p{N}_])/u, { b: true }), readItalicLine = readPair(/^_(?![\s_])([\s\S]*?[^\s_])_(?![\p{L}\p{N}_])/u, { i: true });
const readUnderscores = p => !isWord(p.s[p.i - 1]) && (readStrongLines(p) || readItalicLine(p));
const IMG = /\]\(\s*<?([^\s)>]{1,2048})>?(?:\s+"[^"]*")?\s*\)/y;
function readImage(p) {
  const { s, i } = p; if (s[i + 1] !== "[") return false;
  const q = p.look.nextAt("]nl", /[\]\n]/g, i + 2);
  if (!(q >= 0 && s[q] === "]" && s[q + 1] === "(")) return false;
  const e = p.look.nextAt("imgEnd", /[\s)>]/g, q + 2);
  if (!p.images.has(q)) { IMG.lastIndex = q; p.images.set(q, e < 0 || e - q > 2060 ? null : IMG.exec(s)); }
  const t = p.images.get(q); if (!t) return false;
  flush(p); p.out.push({ img: t[1], alt: s.slice(i + 2, q).split("|")[0] }); p.i = q + t[0].length; return true;
}
const readNote = p => { const m = p.s[p.i + 1] === "^" && /^\[\^([^\]\s]{1,64})\]/.exec(p.s.slice(p.i)); return !!m && addRun(p, m[0].length, { note: m[1] }); };
function readWikiLink(p) {
  const { s, i } = p; if (s[i + 1] !== "[") return false;
  const end = p.look.nextAt("]nl", /[\]\n]/g, i + 2);
  if (!(end > i + 2 && s[end] === "]" && s[end + 1] === "]")) return false;
  const inner = s.slice(i + 2, end), bar = inner.indexOf("|"), len = end + 2 - i;
  if (/^(toc|view:)/.test(inner)) return addText(p, len, "");
  return addText(p, len, bar >= 0 ? inner.slice(bar + 1) : inner.replace(/^page:[^|]*$/, "").replace(/[#^](?<![#^].*?[#^]).*$/, ""));
}
function readLink(p) {
  if (p.look.nextAt("](", /\]\(/g, p.i) < 0) return false;
  if (!p.links) p.links = linkFinder(p.s);
  const m = p.links(p.i); if (!m) return false;
  const href = safeHref(m[2]);
  return addSpan(p, m[0].length, m[1], m[3] === "mention" || !href ? {} : { href });
}
function readComment(p) {
  if (!p.s.startsWith("<!--", p.i)) return false;
  const end = p.look.commentEnd(p.i + 4); if (end < 0) return false;
  p.i = end + 3; return true;
}
function readBreakOrAddress(p) {
  const rest = p.s.slice(p.i); let m = /^<br\s*\/?>/i.exec(rest);
  if (m) { flush(p); p.out.push({ br: true }); p.i += m[0].length; return true; }
  m = /^<(https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+)>/i.exec(rest);
  return !!m && addSpan(p, m[0].length, m[1], { href: safeHref(m[1]) });
}
function readHtmlTag(p) {
  const rest = p.s.slice(p.i), tag = /^<(b|strong|i|em|u|s|del|strike|sup|sub|mark|code|span)[\s>]/i.exec(rest.slice(0, 9));
  const closed = tag && p.look.nextAt("/" + tag[1].toLowerCase(), new RegExp("</" + tag[1] + "\\s*>", "gi"), p.i) >= 0;
  const pair = closed && /^<(b|strong|i|em|u|s|del|strike|sup|sub|mark|code|span)(?:\s[^<>]*)?>([\s\S]*?)<\/\1\s*>/i.exec(rest);
  if (pair) { const k = HTML_MARK[pair[1].toLowerCase()]; return addSpan(p, pair[0].length, pair[2], k ? { [k]: true } : {}); }
  const other = /^<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/i.exec(rest); return !!other && addText(p, other[0].length, "");
}
function readDate(p) {
  const m = /^@(?:date|remind)\((\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\)/.exec(p.s.slice(p.i));
  return !!m && addText(p, m[0].length, m[1] + (m[2] ? " " + m[2] : ""));
}
function readWebAddress(p) {
  const m = !p.f.href && !isWord(p.s[p.i - 1]) && /^https?:\/\/[^\s<>"]+/i.exec(p.s.slice(p.i)); if (!m) return false;
  let u = m[0]; while (/[.,;:!?)\]'"]$/.test(u) && !(u.endsWith(")") && (u.match(/\(/g) || []).length >= (u.match(/\)/g) || []).length)) u = u.slice(0, -1);
  return addRun(p, u.length, { text: u, href: safeHref(u) || undefined });
}
const INLINE_READERS = new Map([
  ["\\", [readEscape]], ["`", [readCode]], ["$", [readMath]],
  ["*", [readStrongStars, readItalicStar]], ["_", [readUnderscores]],
  ["~", [readPair(/^~~(?!\s)([\s\S]+?)(?<!\s)~~/, { s: true })]], ["=", [readPair(/^==(?!\s)([^=\n][\s\S]*?)(?<!\s)==/, { mark: true })]],
  ["!", [readImage]], ["[", [readNote, readWikiLink, readLink]], ["<", [readComment, readBreakOrAddress, readHtmlTag]],
  ["@", [readDate]], ["h", [readWebAddress]], ["H", [readWebAddress]],
]);
function inline(src, f = {}, depth = 0) {
  const s = String(src == null ? "" : src);
  const p = ({ s, i: 0, f, depth, out: [], buf: "", look: lookahead(s), links: null, images: new Map() });
  while (p.i < s.length) {
    const readers = INLINE_READERS.get(s[p.i]);
    if (!readers || !readers.some(read => read(p))) { p.buf += s[p.i]; p.i++; }
  }
  flush(p);
  return depth ? p.out : tidy(p.out.map(r => { const o = ({}); for (const k in r) if (r[k] !== undefined && r[k] !== false) o[k] = r[k]; return o; }));
}
const plain = runs => (runs || []).map(( r) => (r.br ? "\n" : r.text || "")).join("");

function headText(t) {
  let e = t.length; while (e && (t[e - 1] === " " || t[e - 1] === "\t")) e--;
  t = t.slice(0, e);
  let h = e; while (h && t[h - 1] === "#") h--;
  if (h < e && h > 0 && (t[h - 1] === " " || t[h - 1] === "\t")) { e = h; while (e && (t[e - 1] === " " || t[e - 1] === "\t")) e--; t = t.slice(0, e); }
  return t;
}
const CALLOUT_ICON = { note: "💡", tip: "🌱", important: "📌", warning: "⚠️", caution: "🛑" };
const RE = {
  fence: /^(\s*)(`{3,}(?!`)|~{3,}(?!~))\s*(?!\s)([\w+#.-]*)(?![\w+#.-])(?![^`]*`)/,
  heading: /^(#{1,6})[ \t]+(?![ \t])(.*)$/,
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
  widths: /^\s*<!--\s*trellis:table\s+widths=([\d,\s]+)(?:opts=[a-z,]+\s*)?-->\s*$/,
  comment: /^\s*<!--[\s\S]*-->\s*$/,
};
const indentOf = s => { let n = 0; for (const ch of s) { if (ch === " ") n++; else if (ch === "\t") n += 4 - (n % 4); else break; } return n; };
const dedent = (s, n) => { let i = 0, w = 0; while (i < s.length && w < n && (s[i] === " " || s[i] === "\t")) { w += s[i] === "\t" ? 4 - (w % 4) : 1; i++; } return s.slice(i); };
function blockText(s) {
  let align = "";
  s = String(s).replace(/^[\u200e\u200f]/, "");
  s = s.trimEnd().replace(/(?<!\s)\s+\^[A-Za-z0-9_-]{3,32}$/, "");
  s = s.replace(/(?<!\s)\s*<!--\s*align:(left|center|right)\s*-->$/i, ( m, a) => { align = a.toLowerCase(); return ""; }).trimEnd();
  s = s.replace(/(?<!\s)\s+\^[A-Za-z0-9_-]{3,32}$/, "");
  return { text: s, align };
}
const isBlank = s => !s || !s.trim();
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
function cellRuns(text) {
  const lines = text.split(/<br\s*\/?>/i);
  const out = ([]);
  lines.forEach(( ln, k) => {
    let m; let t = ln;
    if ((m = /^\s*[-*+]\s+\[([ xX])\]\s+(?!\s)(.*)$/.exec(ln))) t = (m[1] === " " ? "☐ " : "☑ ") + m[2];
    else if ((m = /^\s*[-*+]\s+(?!\s)(.*)$/.exec(ln))) t = "• " + m[1];
    if (k) out.push({ br: true });
    out.push(...inline(blockText(t).text));
  });
  return tidy(out);
}
function flushPara(p) {
  const para = p.para; if (!para.length) return;
  const runs = ([]);
  para.forEach((ln, k) => {
    const hard = (ln.endsWith("  ") || ln.endsWith("\\")) && k < para.length - 1;
    const t = (ln.endsWith("\\") ? ln.slice(0, -1) : ln).trim();
    if (k && !(runs.length && runs[runs.length - 1].br)) runs.push({ text: " " });
    runs.push(...inline(t));
    if (hard) runs.push({ br: true });
  });
  const r = tidy(runs);
  if (r.length) p.out.push({ t: "para", runs: r, align: p.paraAlign });
  p.para = []; p.paraAlign = "";
}
function oneLine(p, block) { flushPara(p); if (block) p.out.push(block); p.i++; return true; }
function linesUntil(p, end) {
  const body = []; p.i++;
  while (p.i < p.lines.length && !end.test(p.lines[p.i])) { body.push(p.lines[p.i]); p.i++; }
  p.i++; return body;
}
function readFence(p, raw) {
  const m = RE.fence.exec(raw); if (!m) return false;
  flushPara(p); const mark = m[2], lang = (m[3] || "").toLowerCase();
  const text = linesUntil(p, new RegExp("^\\s*" + mark[0] + "{" + mark.length + ",}\\s*$")).map(ln => dedent(ln, m[1].length)).join("\n");
  p.out.push(lang === "math" || lang === "latex" || lang === "tex" ? { t: "math", tex: text } : { t: "code", lang, text });
  return true;
}
function readMathBlock(p, raw) {
  const m = RE.mathOpen.exec(raw); if (!m || p.depth >= 20) return false;
  const first = m[1]; if (/\$\$\s*$/.test(first) && first.trim() !== "") return oneLine(p, { t: "math", tex: first.replace(/\$\$\s*$/, "").trim() });
  flushPara(p); const body = (first.trim() ? [first] : []).concat(linesUntil(p, /\$\$\s*$/)), end = p.lines[p.i - 1];
  if (p.i <= p.lines.length) { const last = end.replace(/\$\$\s*$/, ""); if (last.trim()) body.push(last); }
  p.out.push({ t: "math", tex: body.join("\n").trim() });
  return true;
}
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
function columnsOf(body) {
  const cols = ([]); let cur = (null);
  body.forEach(l => { if (/^\s*:::\s*column\s*$/.test(l)) { cur = []; cols.push(cur); } else if (/^\s*:::\s*$/.test(l)) cur = null; else if (cur) cur.push(l); });
  return cols;
}
function readColons(p, raw) {
  const m = /^\s*(:{3,})\s*(?:(gallery|columns|column)\s*)?$/.exec(raw); if (!m || !m[2]) return false;
  flushPara(p); const body = linesUntil(p, new RegExp("^\\s*" + m[1] + "\\s*$"));
  if (m[2] === "gallery") body.filter(l => !isBlank(l)).forEach(l => { const g = RE.image.exec(l); if (g) p.out.push(imageBlock(g)); });
  else if (m[2] === "columns") p.out.push({ t: "columns", cols: columnsOf(body).map(c => parseBlocks(c, p.ctx, p.depth + 1)) });
  else p.out.push(...parseBlocks(body, p.ctx, p.depth + 1));
  return true;
}
function readHidden(p, raw) {
  const m = RE.widths.exec(raw); if (m) p.widths = m[1].split(",").map(x => Math.max(0, parseInt(x, 10) || 0));
  return !!(m || RE.comment.test(raw) || /^\s*\[\[(toc|view:[^\]]*|button:[^\]]*|news(?::[^\]]*)?)\]\]\s*$/.test(raw)) && oneLine(p);
}
function readFootnote(p, raw) {
  const m = RE.fnDef.exec(raw); if (!m || p.depth !== 0) return false;
  flushPara(p); const parts = [m[2]]; p.i++;
  while (p.i < p.lines.length && !isBlank(p.lines[p.i]) && indentOf(p.lines[p.i]) >= 2) { parts.push(p.lines[p.i].trim()); p.i++; }
  p.ctx.notes[m[1]] = inline(parts.join(" "));
  return true;
}
function readHeading(p, raw) {
  const m = RE.heading.exec(raw); if (!m) return false;
  const bt = blockText(headText(m[2])); return oneLine(p, { t: "heading", level: m[1].length, runs: inline(bt.text), align: bt.align });
}
const readRule = (p, raw) => RE.hr.test(raw) && oneLine(p, { t: "hr" });
function readMedia(p, raw) {
  let m = RE.image.exec(raw); if (m) return oneLine(p, imageBlock(m));
  m = RE.file.exec(raw); if (!m) return false;
  return oneLine(p, m[3] === "card" ? { t: "para", runs: inline(`[${m[1] || m[2]}](${m[2]})`) } : { t: "file", name: m[1] || m[2], src: m[2], kind: m[3] });
}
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
function readTable(p, raw) {
  const { lines } = p, sep = lines[p.i + 1];
  if (!(raw.includes("|") && p.i + 1 < lines.length && RE.tableSep.test(sep) && sep.includes("-"))) return false;
  flushPara(p); const head = splitRow(raw); const align = splitRow(sep).map(c => (/^:-+:$/.test(c) ? "c" : /(?<!-)-+:$/.test(c) ? "r" : /^:-+/.test(c) ? "l" : ""));
  const rows = [head.map(c => ({ runs: cellRuns(c) }))]; p.i += 2;
  while (p.i < lines.length && !isBlank(lines[p.i]) && lines[p.i].includes("|")) { const r = splitRow(lines[p.i]); rows.push(head.map((_, k) => ({ runs: cellRuns(r[k] || "") }))); p.i++; }
  p.out.push({ t: "table", rows, header: true, align, widths: p.widths && p.widths.length ? p.widths.slice(0, head.length) : null }); p.widths = null;
  return true;
}
function readList(p, raw) {
  if (!RE.item.test(raw) && !RE.itemEmpty.test(raw)) return false;
  flushPara(p); const r = parseList(p.lines, p.i, p.ctx, p.depth); p.out.push(r.block); p.i = r.next;
  return true;
}
function readText(p, raw) {
  const bt = blockText(raw);
  if (!p.para.length) p.paraAlign = bt.align;
  p.para.push(bt.text.replace(/^\s+/, ""));
  p.i++;
}
const BLOCK_READERS = [readFence, readMathBlock, readToggle, readColons, readHidden, readFootnote, readHeading, readRule, readMedia, readQuote, readTable, readList];
function parseBlocks(lines, ctx, depth = 0) {
  const p = ({ lines, i: 0, ctx, depth, out: [], para: [], paraAlign: "", widths: null });
  while (p.i < lines.length) {
    const raw = lines[p.i];
    if (isBlank(raw)) { oneLine(p); continue; }
    let taken = false; for (const read of BLOCK_READERS) { taken = read(p, raw); if (taken) break; }
    if (!taken) readText(p, raw);
  }
  flushPara(p);
  return p.out;
}
function imageBlock(m) {
  const parts = m[1].split("|"); const alt = parts[0] || "";
  let width = "", align = "";
  parts.slice(1).forEach(( p) => { p = p.trim(); if (/^\d{1,3}%$/.test(p) || /^\d{1,5}(px)?$/.test(p)) width = p.replace(/px$/, ""); else if (/^(left|center|right)$/i.test(p)) align = p.toLowerCase(); });
  return { t: "image", src: m[2], alt, width, align };
}
const itemOf = s => RE.item.exec(s) || (() => { const e = RE.itemEmpty.exec(s); return e ? [e[0], e[1], e[2], e[3], ""] : null; })();
function parseList(lines, i, ctx, depth) {
  const n = lines.length; const first = (itemOf(lines[i])); const base = indentOf(first[1]);
  const ordered = /\d/.test(first[2]); const block = { t: "list", ordered, start: ordered ? parseInt(first[2], 10) : 1, items: ([]) };
  let cur = (null), sub = ([]);
  const close = () => { if (cur) { if (sub.length) cur.blocks = parseBlocks(sub, ctx, depth + 1); block.items.push(cur); } cur = null; sub = []; };
  while (i < n) {
    const ln = lines[i];
    if (isBlank(ln)) {
      let j = i + 1; while (j < n && isBlank(lines[j])) j++;
      if (j < n && (indentOf(lines[j]) > base || (itemOf(lines[j]) && indentOf(lines[j]) === base && /\d/.test( (itemOf(lines[j]))[2]) === ordered))) { if (cur && indentOf(lines[j]) > base) sub.push(""); i = j; continue; }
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
const iso = v => { if (v == null || v === "") return ""; const d = typeof v === "number" ? new Date(v) : new Date(String(v)); return isNaN( (d)) ? "" : d.toISOString().replace(/\.\d{3}Z$/, "Z"); };
function normMeta(meta = {}) {
  return {
    title: String(meta.title == null ? "" : meta.title).trim(), subject: String(meta.subject || ""), description: String(meta.description || ""),
    keywords: Array.isArray(meta.keywords) ? meta.keywords.map(String).filter(Boolean) : [], author: String(meta.author || ""), language: String(meta.language || ""),
    created: iso(meta.created), modified: iso(meta.modified || meta.created), titleBlock: meta.titleBlock !== false, generator: String(meta.generator || "Trellis"),
  };
}
function fromMarkdown(md, meta = {}) {
  let src = String(md == null ? "" : md).replace(/\r\n?/g, "\n");
  src = src.replace(/^---\n[\s\S]*?\n---\n/, "");
  const ctx = { notes: {} };
  const blocks = parseBlocks(src.split("\n"), ctx);
  const refs = Array.isArray(meta.refs) ? meta.refs.filter(( r) => r != null && String(r).trim()) : [];
  if (refs.length) { blocks.push({ t: "heading", level: 2, runs: [{ text: String(meta.refsHeading || "References") }] }); refs.forEach(( r) => blocks.push({ t: "bib", runs: inline(r) })); }
  return { kind: "doc", meta: normMeta(meta), blocks, notes: ctx.notes };
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/, DT_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/;
const pad = (x, w = 2) => String(x).padStart(w, "0");
const localDT = d => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
function cell(v, type = "auto") {
  if (v && typeof v === "object" && !(v instanceof Date) && typeof v.t === "string" && "v" in v) return v;
  if (v == null || v === "" || (typeof v === "number" && !isFinite(v))) return { t: "e", v: "" };
  if (type === "text") return { t: "s", v: String(v) };
  if (type === "bool" || type === "check" || (type === "auto" && typeof v === "boolean")) return { t: "b", v: v === true || v === "true" || v === 1 };
  if (type === "number" || (type === "auto" && typeof v === "number")) {
    const num = typeof v === "number" ? v : Number(String(v).replace(/[\s,_]/g, ""));
    return isFinite(num) && String(v).trim() !== "" ? { t: "n", v: num } : { t: "s", v: String(v) };
  }
  if (type === "date" || (type === "auto" && v instanceof Date)) {
    if (v instanceof Date) return isNaN( (v)) ? { t: "e", v: "" } : { t: "dt", v: localDT(v) };
    if (typeof v === "number") return { t: "dt", v: localDT(new Date(v)) };
    const s = String(v); let m;
    if ((m = DT_RE.exec(s))) return { t: "dt", v: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || "00"}` };
    if ((m = DATE_RE.exec(s))) return { t: "d", v: s };
    return { t: "s", v: s };
  }
  return { t: "s", v: String(v) };
}
function sheetNames(list) {
  const used = new Set();
  return list.map(( x, k) => {
    let s = String(x || "").replace(/[[\]*?:/\\\u0000-\u001f]/g, " ").replace(/^'+|(?<!')'+$/g, "").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet" + (k + 1);
    let t = s, j = 2; while (used.has(t.toLowerCase())) { const suf = " (" + j++ + ")"; t = s.slice(0, 31 - suf.length) + suf; }
    used.add(t.toLowerCase()); return t;
  });
}
const colName = k => { let s = ""; k++; while (k > 0) { const m = (k - 1) % 26; s = String.fromCharCode(65 + m) + s; k = Math.floor((k - 1) / 26); } return s; };
const quoteSheet = n => "'" + String(n).replace(/'/g, "''") + "'";
function sheetModel(spec = {}) {
  const sheets = (spec.sheets || []).map(( sh) => {
    const columns = (sh.columns || []).map(( c) => (typeof c === "string" ? { label: c } : c)).map(( c) => ({ label: String(c.label == null ? "" : c.label), type: c.type || "auto", width: 0, px: c.px || 0, _w: c.width }));
    const rows = (sh.rows || []).map(( r) => columns.map(( c, k) => cell(r[k], c.type)));
    columns.forEach(( c, k) => {
      if (c._w) c.width = +c._w; else if (c.px) c.width = Math.round(c.px * 2.646) / 100;
      else { const len = Math.max(c.label.length + 2, ...rows.slice(0, 200).map(( r) => (r[k].t === "s" ? Math.min(60, r[k].v.length) : r[k].t === "dt" ? 16 : r[k].t === "d" ? 10 : String(r[k].v).length))); c.width = Math.round(Math.min(12, Math.max(2, len * 0.22)) * 100) / 100; }
      delete c._w; delete c.px;
    });
    return { name: sh.name, columns, rows, filter: sh.filter !== false };
  });
  sheetNames(sheets.map(( s) => s.name)).forEach(( nm, k) => { sheets[k].name = nm; });
  if (!sheets.length) sheets.push({ name: "Sheet1", columns: [], rows: [], filter: false });
  return { kind: "sheet", meta: normMeta(spec), sheets };
}

const MAX_BULLETS = 12;
function slideModel(spec = {}) {
  const slides = ([]);
  (spec.slides || []).forEach(( s) => {
    const bullets = (s.bullets || []).map(( b) => (typeof b === "string" ? { runs: inline(b), level: 0 } : { runs: b.runs || inline(b.text || ""), level: Math.max(0, Math.min(4, b.level | 0)) }));
    const title = String(s.title == null ? "" : s.title);
    if (bullets.length <= MAX_BULLETS) { slides.push({ title, bullets, notes: String(s.notes || ""), image: s.image || null }); return; }
    for (let k = 0; k < bullets.length; k += MAX_BULLETS) slides.push({ title: k ? title + " (" + (k / MAX_BULLETS + 1) + ")" : title, bullets: bullets.slice(k, k + MAX_BULLETS), notes: k ? "" : String(s.notes || ""), image: k ? null : s.image || null });
  });
  return { kind: "slides", meta: normMeta(spec), slides };
}
function bulletsOf(blocks, level, out) {
  for (const b of blocks) {
    if (b.t === "list") b.items.forEach(( it) => { out.push({ runs: (it.check == null ? [] : [{ text: it.check ? "☑ " : "☐ " }]).concat(it.runs), level }); bulletsOf(it.blocks || [], level + 1, out); });
    else if (b.t === "para" || b.t === "bib") out.push({ runs: b.runs, level });
    else if (b.t === "heading" || b.t === "toggle") { out.push({ runs: b.runs, level }); if (b.blocks) bulletsOf(b.blocks, level + 1, out); }
    else if (b.t === "quote" || b.t === "callout") bulletsOf(b.blocks, level, out);
    else if (b.t === "code" || b.t === "math") out.push({ runs: [{ text: (b.text || b.tex || "").split("\n")[0], code: true }], level });
    else if (b.t === "columns") b.cols.forEach(( c) => bulletsOf(c, level, out));
  }
  return out;
}
function slidesFromDoc(doc, opts = {}) {
  const title = opts.title != null ? String(opts.title) : doc.meta.title;
  const blocks = doc.blocks.filter(( b) => b.t !== "hr");
  const slides = ([]);
  if (opts.titleSlide !== false && title) slides.push({ title, bullets: opts.subtitle ? [{ runs: [{ text: String(opts.subtitle) }], level: 0 }] : [] });
  const hs = blocks.filter(( b) => b.t === "heading"); const top = hs.length ? Math.min(...hs.map(( h) => h.level)) : 0;
  if (top) {
    let cur = (null); const lead = ([]);
    for (const b of blocks) {
      if (b.t === "heading" && b.level === top) { cur = { title: plain(b.runs), body: [] }; slides.push(cur); }
      else if (cur) cur.body.push(b); else lead.push(b);
    }
    if (lead.length) slides.splice(opts.titleSlide !== false && title ? 1 : 0, 0, { title: title || "", body: lead });
    slides.forEach(s => { if (s.body) { s.bullets = bulletsOf(s.body, 0, []); delete s.body; } });
  } else {
    const lists = blocks.filter(( b) => b.t === "list");
    if (lists.length) {
      const other = bulletsOf(blocks.filter(( b) => b.t !== "list"), 0, []);
      if (other.length) slides.push({ title: title || "", bullets: other });
      lists.forEach(( l) => l.items.forEach(( it) => slides.push({ title: (it.check == null ? "" : it.check ? "☑ " : "☐ ") + plain(it.runs), bullets: bulletsOf(it.blocks || [], 0, []) })));
    } else slides.push({ title: title || "", bullets: bulletsOf(blocks, 0, []) });
  }
  return slideModel({ title, created: opts.created, modified: opts.modified, slides: slides.map(s => ({ title: s.title, bullets: s.bullets.map(( b) => ({ runs: b.runs.filter(( r) => !r.img), level: b.level })) })) });
}


return { fromMarkdown, inline, plain, resource, sheetModel, cell, sheetNames, colName, quoteSheet, slideModel, slidesFromDoc, zip, crc32, xml, attr, safeHref, guardFormula, imageInfo, dataUrl, utf8, iso };
})();
if (typeof module === "object" && module) module.exports = TrellisDocModel;
