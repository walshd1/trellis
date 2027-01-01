/* PDF export with an embedded Unicode font (subset on the device), images and table grid lines, around the built-in writer (W10A; prefix w10a).
 * Lazy: js/io/pdf-unicode.js loads it on the first PDF export (ACT w9p-pdf, W10A.exportPdf).
 * Tests: test/wave10-ai.smoke.js and test/wave9-pages.smoke.js (page PDF export). */
"use strict";
(() => {
  if (!W10A.test) return;
  const IT = LXP("w10a.");
  const W = window;
  const T = W10A.test;

  /* ======================================================================
     PDF EXPORT: EMBEDDED UNICODE FONT, IMAGES, TABLE GRID LINES
     ====================================================================== */
  const FONT_URL = { R: "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf", B: "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf" };
  /* rtc (SUP-06): SRI of the pinned font files; a font that doesn't match is refused and the export uses the print dialog */
  const FONT_SRI = { R: "sha384-WWCI8RVJmiZvis8EpwnSyGn7cTtzGfshxkxsg5ZuL9AUFpzKg99zhn/2lkFh2+vG", B: "sha384-NaVuSXCZeye4QyXzNedGU5Jz3B9xbAydt90g8TJAfHeosmQCXUNytQnYH5ZzJgKv" };
  /* scripts that need shaping or right-to-left layout, which this writer doesn't do: these pages use the print dialog */
  const COMPLEX = /[֐-ࣿऀ-෿฀-࿿က-႟ក-៿ᄀ-ᇿ⺀-鿿가-힯豈-﫿יִ-﷿ﹰ-﻿\u{20000}-\u{3ffff}]/u;
  const DROP = /[​-‏⁠︎️⃣]|\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\u{1f1e6}-\u{1f1ff}]/gu;
  /** Parse the tables of a TrueType font this writer needs (metrics, glyph offsets, Unicode cmap). */
  function parseTTF(ab) {
    const dv = new DataView(ab), u8 = new Uint8Array(ab); const tag = o => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    const tb = {}; const n = dv.getUint16(4); for (let i = 0; i < n; i++) { const o = 12 + 16 * i; tb[tag(o)] = { off: dv.getUint32(o + 8), len: dv.getUint32(o + 12) }; }
    ["head", "hhea", "maxp", "hmtx", "loca", "glyf", "cmap"].forEach(t => { if (!tb[t]) throw new Error("font: missing " + t); });
    const hd = tb.head.off; const upm = dv.getUint16(hd + 18), locFmt = dv.getInt16(hd + 50);
    const bbox = [dv.getInt16(hd + 36), dv.getInt16(hd + 38), dv.getInt16(hd + 40), dv.getInt16(hd + 42)];
    const hh = tb.hhea.off; const asc = dv.getInt16(hh + 4), desc = dv.getInt16(hh + 6), nhm = dv.getUint16(hh + 34); const ng = dv.getUint16(tb.maxp.off + 4);
    const adv = new Uint16Array(ng); let last = 0; for (let g = 0; g < ng; g++) { if (g < nhm) last = dv.getUint16(tb.hmtx.off + 4 * g); adv[g] = last; }
    const loca = new Uint32Array(ng + 1); for (let g = 0; g <= ng; g++) loca[g] = locFmt ? dv.getUint32(tb.loca.off + 4 * g) : dv.getUint16(tb.loca.off + 2 * g) * 2;
    const cm = tb.cmap.off; let f12 = -1, f4 = -1;
    for (let i = 0; i < dv.getUint16(cm + 2); i++) { const pid = dv.getUint16(cm + 4 + 8 * i), eid = dv.getUint16(cm + 6 + 8 * i), o = cm + dv.getUint32(cm + 8 + 8 * i); const fmt = dv.getUint16(o); if (fmt === 12 && (pid === 0 || (pid === 3 && eid === 10))) f12 = o; else if (fmt === 4 && f4 < 0 && (pid === 0 || (pid === 3 && eid <= 1))) f4 = o; }
    const map = new Map();
    if (f12 >= 0) { for (let i = 0, k = dv.getUint32(f12 + 12); i < k; i++) { const o = f12 + 16 + 12 * i; const s = dv.getUint32(o), e = dv.getUint32(o + 4), g0 = dv.getUint32(o + 8); for (let c = s; c <= e && c - s < 70000; c++) map.set(c, g0 + c - s); } }
    else if (f4 >= 0) {
      const sx2 = dv.getUint16(f4 + 6); const ends = f4 + 14, starts = ends + sx2 + 2, deltas = starts + sx2, ros = deltas + sx2;
      for (let i = 0; i < sx2 / 2; i++) { const e = dv.getUint16(ends + 2 * i), s = dv.getUint16(starts + 2 * i), d = dv.getInt16(deltas + 2 * i), ro = dv.getUint16(ros + 2 * i);
        for (let c = s; c <= e && c !== 0xffff; c++) { let g; if (!ro) g = (c + d) & 0xffff; else { g = dv.getUint16(ros + 2 * i + ro + 2 * (c - s)); if (g) g = (g + d) & 0xffff; } if (g) map.set(c, g); } }
    }
    let name = "DejaVuSans";
    if (tb.name) { try { const no = tb.name.off; const cnt = dv.getUint16(no + 2), so = no + dv.getUint16(no + 4); for (let i = 0; i < cnt; i++) { const r = no + 6 + 12 * i; if (dv.getUint16(r + 6) !== 6) continue; const pid = dv.getUint16(r), len = dv.getUint16(r + 8), off = dv.getUint16(r + 10); let s = ""; if (pid === 1) for (let j = 0; j < len; j++) s += String.fromCharCode(u8[so + off + j]); else for (let j = 0; j < len; j += 2) s += String.fromCharCode(dv.getUint16(so + off + j)); s = s.replace(/[^A-Za-z0-9-]/g, ""); if (s) { name = s; break; } } } catch (e) { /* no readable name table: the default name */ } }
    return { dv, u8, tb, upm, bbox, asc, desc, ng, adv, loca, map, name };
  }
  /** A TrueType file with only the glyphs used (glyph ids unchanged, other glyphs emptied; composites keep their parts). */
  function subsetTTF(f, used) {
    const gl = f.tb.glyf.off; const keep = new Set([0, ...used]); const stack = [...keep];
    while (stack.length) {
      const g = stack.pop(); const s = f.loca[g], e = f.loca[g + 1]; if (e <= s || f.dv.getInt16(gl + s) >= 0) continue;
      let p = gl + s + 10;
      for (let guard = 0; guard < 64; guard++) { const fl = f.dv.getUint16(p), cg = f.dv.getUint16(p + 2); if (cg < f.ng && !keep.has(cg)) { keep.add(cg); stack.push(cg); } p += 4 + (fl & 1 ? 4 : 2) + (fl & 8 ? 2 : fl & 0x40 ? 4 : fl & 0x80 ? 8 : 0); if (!(fl & 0x20)) break; }
    }
    let size = 0; keep.forEach(g => { size += (f.loca[g + 1] - f.loca[g] + 3) & ~3; });
    const glyf = new Uint8Array(size); const loca = new DataView(new ArrayBuffer(4 * (f.ng + 1))); let pos = 0;
    for (let g = 0; g < f.ng; g++) { loca.setUint32(4 * g, pos); if (keep.has(g)) { const s = f.loca[g], e = f.loca[g + 1]; if (e > s) { glyf.set(f.u8.subarray(gl + s, gl + e), pos); pos += (e - s + 3) & ~3; } } }
    loca.setUint32(4 * f.ng, pos);
    const sl = t => f.u8.slice(f.tb[t].off, f.tb[t].off + f.tb[t].len);
    const head = sl("head"); const hdv = new DataView(head.buffer); hdv.setUint32(8, 0); hdv.setInt16(50, 1);
    const tabs = { head, hhea: sl("hhea"), maxp: sl("maxp"), hmtx: sl("hmtx"), loca: new Uint8Array(loca.buffer), glyf: glyf.subarray(0, pos) };
    ["cvt ", "fpgm", "prep"].forEach(t => { if (f.tb[t]) tabs[t] = sl(t); });
    const tags = Object.keys(tabs).sort(); const nt = tags.length; let off = 12 + 16 * nt; const total = off + tags.reduce((a, t) => a + ((tabs[t].length + 3) & ~3), 0);
    const out = new Uint8Array(total); const o = new DataView(out.buffer); const es = Math.floor(Math.log2(nt));
    o.setUint32(0, 0x00010000); o.setUint16(4, nt); o.setUint16(6, 16 * (1 << es)); o.setUint16(8, es); o.setUint16(10, nt * 16 - 16 * (1 << es));
    tags.forEach((t, i) => {
      const d = tabs[t]; const r = 12 + 16 * i; for (let j = 0; j < 4; j++) out[r + j] = t.charCodeAt(j);
      const padded = new Uint8Array((d.length + 3) & ~3); padded.set(d); const pv = new DataView(padded.buffer); let sum = 0; for (let j = 0; j < padded.length; j += 4) sum = (sum + pv.getUint32(j)) >>> 0;
      o.setUint32(r + 4, sum); o.setUint32(r + 8, off); o.setUint32(r + 12, d.length); out.set(padded, off); off += padded.length;
    });
    return out;
  }
  const FONTS = {};
  /** Load a Unicode font (regular or bold) once, with a timeout. → Promise of the font bytes */
  function loadFont(k) {
    if (FONTS[k]) return FONTS[k];
    const p = (async () => {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null; const tm = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
      try { const r = await fetch(FONT_URL[k], Object.assign({ integrity: (T.fontSri && typeof T.fontSri[k] === "string" && /^sha384-/.test(T.fontSri[k]) ? T.fontSri[k] : FONT_SRI[k]), mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" }, ctl ? { signal: ctl.signal } : {})); if (!r.ok) throw new Error("HTTP " + r.status); return parseTTF(await r.arrayBuffer()); }
      finally { if (tm) clearTimeout(tm); }
    })().catch(() => { delete FONTS[k]; return null; });
    FONTS[k] = p; return p;
  }
  const bin = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  const hex4 = n => n.toString(16).padStart(4, "0").toUpperCase();
  const utf16hex = ch => { const c = ch.codePointAt(0); return (c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 1023)] : [c]).map(hex4).join(""); };
  /* Font back ends: the standard Type 1 fonts (WinAnsi, the wave-9 writer's) or embedded DejaVu (Identity-H CID fonts). */
  function stdFonts() {
    const P = W.PagesStore.PDF; const FK = { R: "F1", B: "F2", I: "F3", M: "F4" }; const NAMES = { R: "Helvetica", B: "Helvetica-Bold", I: "Helvetica-Oblique", M: "Courier" };
    const lit = b => "(" + b.replace(/[\\()]/g, m => "\\" + m).replace(/\r/g, "\\r").replace(/\n/g, "\\n") + ")";
    return {
      kind: "standard",
      width: (t, f, size) => P.width(P.enc(t), f, size),
      show: (t, f, size, x, y) => { const b = P.enc(t).replace(/(?<! ) +$/, ""); return b.trim() ? `BT /${FK[f]} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${lit(b)} Tj ET` : ""; },
      objects: add => { const ids = {}; Object.keys(NAMES).forEach(k => { ids[k] = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${NAMES[k]} /Encoding /WinAnsiEncoding >>`); }); return `/Font << ${Object.keys(NAMES).map(k => `/${FK[k]} ${ids[k]} 0 R`).join(" ")} >>`; },
    };
  }
  /** Subset the regular and bold fonts to the glyphs the document uses and give the writer their PDF objects. */
  function uniFonts(fR, fB) {
    const used = { R: new Map(), B: new Map() }; const ttf = k => (k === "B" ? fB : fR); const keyOf = f => (f === "B" && fB ? "B" : "R");
    const gids = (t, f) => { const k = keyOf(f), font = ttf(k); const out = []; for (const ch of String(t).replace(DROP, "").replace(/\t/g, " ")) { const c = ch.codePointAt(0); if (c < 32) continue; const g = font.map.get(c === 0xa0 ? 32 : c) || 0; out.push(g); if (g) used[k].set(g, ch); } return { k, out, font }; };
    return {
      kind: "embedded",
      width: (t, f, size) => { const { out, font } = gids(t, f); let w = 0; out.forEach(g => { w += font.adv[g] || 0; }); return (w * size) / font.upm; },
      show: (t, f, size, x, y) => {
        const s = String(t).replace(/(?<! ) +$/, ""); if (!s.trim()) return ""; const { k, out } = gids(s, f); const hex = out.map(hex4).join(""); const fn = k === "B" ? "U2" : "U1";
        if (f === "I") return `BT /${fn} ${size} Tf 1 0 0.2 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm <${hex}> Tj ET`;
        if (f === "B" && !fB) return `BT 2 Tr 0.3 w /${fn} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td <${hex}> Tj 0 Tr ET`;
        return `BT /${fn} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td <${hex}> Tj ET`;
      },
      objects: add => {
        const one = (k, fn) => {
          const font = ttf(k); const u = used[k]; const ff = subsetTTF(font, [...u.keys()]); const tagp = "TRL" + (k === "B" ? "B" : "R") + "AA+";
          const file = add(`<< /Length ${ff.length} /Length1 ${ff.length} >>\nstream\n${bin(ff)}\nendstream`);
          const sc = v => Math.round((v * 1000) / font.upm);
          const desc = add(`<< /Type /FontDescriptor /FontName /${tagp}${font.name} /Flags 32 /FontBBox [${font.bbox.map(sc).join(" ")}] /ItalicAngle 0 /Ascent ${sc(font.asc)} /Descent ${sc(font.desc)} /CapHeight ${sc(font.asc)} /StemV 80 /FontFile2 ${file} 0 R >>`);
          const gs = [...u.keys(), 0].filter((g, i, a) => a.indexOf(g) === i).sort((a, b) => a - b);
          const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${tagp}${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [${gs.map(g => `${g} [${sc(font.adv[g] || 0)}]`).join(" ")}] /CIDToGIDMap /Identity >>`);
          const ent = [...u.entries()]; let cmap = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n";
          for (let i = 0; i < ent.length; i += 100) { const ch = ent.slice(i, i + 100); cmap += `${ch.length} beginbfchar\n${ch.map(([g, c]) => `<${hex4(g)}> <${utf16hex(c)}>`).join("\n")}\nendbfchar\n`; }
          cmap += "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
          const tu = add(`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`);
          return `/${fn} ${add(`<< /Type /Font /Subtype /Type0 /BaseFont /${tagp}${font.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`)} 0 R`;
        };
        return `/Font << ${one("R", "U1")}${fB && used.B.size ? " " + one("B", "U2") : ""} >>`;
      },
    };
  }
  /** Characters the embedded font can't draw (missing glyphs or scripts that need shaping). */
  function uniBad(font, text) { const bad = new Set(); for (const ch of String(text).replace(DROP, "")) { const c = ch.codePointAt(0); if (c < 32) continue; if (COMPLEX.test(ch) || !font.map.get(c === 0xa0 ? 32 : c)) bad.add(ch); } return bad; }
  /** Page text with Trellis link tokens ([[page:…]], [[task:…]]) replaced by their titles. */
  const stripTok = (s, titleOf) => String(s || "").replace(/\[\[page:([A-Za-z0-9_-]+)(?:\|([^\]\n]*))?\]\]/g, (m, id, l) => (titleOf && titleOf(id)) || l || "").replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]\n]*))?\]\]/gi, (m, k, id, l) => l || "");
  /** Page Markdown → [{k: "md", text} | {k: "img", alt, src} | {k: "table", rows: [[cell]]}] (code fences stay Markdown). */
  function segment(md) {
    const L = String(md || "").replace(/\r\n?/g, "\n").split("\n"); const out = []; let buf = [], fence = null;
    const flush = () => { if (buf.length) { out.push({ k: "md", text: buf.join("\n") }); buf = []; } };
    for (let i = 0; i < L.length; i++) {
      const ln = L[i]; let m;
      if (fence) { buf.push(ln); if (new RegExp("^\\s*" + (fence[0] === "`" ? "`" : "~") + "{" + fence.length + ",}\\s*$").test(ln)) fence = null; continue; }
      if ((m = /^\s*(`{3,}|~{3,})/.exec(ln))) { fence = m[1]; buf.push(ln); continue; }
      if ((m = /^\s*!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)\s*$/.exec(ln))) { flush(); out.push({ k: "img", alt: m[1].split("|")[0].trim(), src: m[2] }); continue; }
      if (ln.includes("|") && i + 1 < L.length && /^\s*(?:\|\s*)?:?-{3,}/.test(L[i + 1])) {
        flush(); const rows = [ln]; let j = i + 2; while (j < L.length && L[j].includes("|") && L[j].trim()) rows.push(L[j++]); i = j - 1;
        out.push({ k: "table", rows: rows.map(r => r.replace(/^\s*\||\|\s*$/g, "").split(/(?<!\\)\|/).map(c => c.trim().replace(/<br\s*\/?>/gi, " ").replace(/\\\|/g, "|"))) }); continue;
      }
      buf.push(ln);
    }
    flush(); return out;
  }
  /** The data URL of an attachment shown in a page (rich notes data, else its stored source), or "". */
  function attUrl(id) {
    const d = W.W5BRich && W.W5BRich.attData ? W.W5BRich.attData(id) : ""; if (d) return d;
    if (typeof attSrc !== "function") return "";
    for (const t of Object.values(S.tasks)) { const a = (t.attachments || []).find(x => x.id === id); if (a) return attSrc(a) || ""; }
    return "";
  }
  /** Image → {w, h, bin (JPEG bytes as a binary string)} or null (missing, unreadable, or a cross-origin image without CORS). */
  function loadImage(src) {
    src = String(src || ""); const url = src.startsWith("attachment:") ? attUrl(src.slice(11)) : /^(data:image\/|blob:|https?:\/\/)/i.test(src) ? src : "";
    if (!url) return Promise.resolve(null);
    return new Promise(res => {
      const im = new Image(); if (/^https?:/i.test(url)) im.crossOrigin = "anonymous"; const tm = setTimeout(() => res(null), 8000);
      im.onload = () => { clearTimeout(tm); try {
        const sc = Math.min(1, 1600 / (im.naturalWidth || 1)); const w = Math.max(1, Math.round(im.naturalWidth * sc)), h = Math.max(1, Math.round(im.naturalHeight * sc));
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
        res({ w, h, natW: im.naturalWidth, bin: atob(cv.toDataURL("image/jpeg", 0.88).split(",")[1]) });
      } catch (e) { res(null); } };
      im.onerror = () => { clearTimeout(tm); res(null); }; im.src = url;
    });
  }
  /** Lay out the page and serialise a PDF 1.4 file. FT: a font back end; segs: from segment(); imgs: loaded images by index. */
  function layout(FT, title, segs, o = {}) {
    const P = W.PagesStore.PDF; const PW = 595.28, PH = 841.89, M = 56, CW = PW - 2 * M;
    const pages = []; let ops = null, y = 0; const imgs = [];
    const newPage = () => { ops = []; pages.push(ops); y = PH - M; }; newPage();
    const need = h => { if (y - h < M + 18) newPage(); };
    function wrap(rs, size, maxW) {
      const lines = []; let cur = [], cw = 0; const words = [];
      rs.forEach(r => String(r.t).split(/([ \t\n]+)/).forEach(w => { if (w) words.push({ w, f: r.f }); }));
      words.forEach(({ w, f }) => {
        const space = /^[ \t\n]+$/.test(w); const t = space ? " " : w; const ww = FT.width(t, f, size);
        if (space) { if (cur.length) { cur.push({ t, f, w: ww }); cw += ww; } return; }
        if (cw + ww > maxW && cur.length) { while (cur.length && cur[cur.length - 1].t === " ") cw -= cur.pop().w; lines.push(cur); cur = []; cw = 0; }
        if (ww > maxW) { let part = ""; for (const ch of t) { const nx = part + ch; if (FT.width(nx, f, size) > maxW && part) { lines.push([{ t: part, f, w: FT.width(part, f, size) }]); part = ch; } else part = nx; } cur = [{ t: part, f, w: FT.width(part, f, size) }]; cw = cur[0].w; return; }
        cur.push({ t, f, w: ww }); cw += ww;
      });
      while (cur.length && cur[cur.length - 1].t === " ") cur.pop();
      if (cur.length || !lines.length) lines.push(cur);
      return lines;
    }
    function textLine(items, x, yy, size, gray) {
      let cx = x; const segs2 = [];
      items.forEach(it => { const l = segs2[segs2.length - 1]; if (l && (l.f === it.f || it.t === " ")) { l.t += it.t; } else segs2.push({ t: it.t, f: it.f, x: cx }); cx += it.w; });
      const parts = segs2.map(sg => FT.show(sg.t, sg.f, size, sg.x, yy)).filter(Boolean);
      if (parts.length) ops.push(`${gray || 0} g ${gray || 0} G ` + parts.join(" "));
    }
    function para(rs, size, lead, x, maxW, o2 = {}) {
      wrap(rs, size, maxW).forEach((ln, i) => { need(lead); y -= lead; if (i === 0 && o2.mark) ops.push(`0 g 0 G ${FT.show(o2.mark, "R", size, x - FT.width(o2.mark, "R", size) - 5, y)}`); textLine(ln, x, y, size, o2.gray); });
    }
    function block(b) {
      if (b.k === "h") { const size = [0, 18, 15, 13][b.level]; y -= b.level === 1 ? 10 : 7; need(size * 2.2); para(b.runs, size, size * 1.3, M, CW); y -= 3; }
      else if (b.k === "p") { para(b.runs, 11, 15, M, CW); y -= 6; }
      else if (b.k === "li") { const x = M + 16 + b.level * 16; para(b.runs, 11, 15, x, CW - (x - M), { mark: b.mark }); y -= 2; }
      else if (b.k === "quote") { const top = y; para(b.runs, 11, 15, M + 14, CW - 14, { gray: "0.25" }); ops.push(`0.75 G 2 w ${(M + 3).toFixed(2)} ${(top - 2).toFixed(2)} m ${(M + 3).toFixed(2)} ${(y - 4).toFixed(2)} l S`); y -= 8; }
      else if (b.k === "code") {
        y -= 4; (b.lines.length ? b.lines : [""]).forEach(l => wrap([{ t: l.replace(/\t/g, "    ").replace(/ /g, " "), f: "M" }], 9.5, CW - 16).forEach(s => { need(13); ops.push(`0.95 g ${M.toFixed(2)} ${(y - 16).toFixed(2)} ${CW.toFixed(2)} 13 re f`); y -= 13; textLine(s, M + 8, y, 9.5, "0.1"); }));
        y -= 10;
      } else if (b.k === "hr") { need(16); y -= 8; ops.push(`0.8 G 0.7 w ${M} ${y.toFixed(2)} m ${(M + CW).toFixed(2)} ${y.toFixed(2)} l S`); y -= 8; }
    }
    function table(rows) {
      const n = Math.max(...rows.map(r => r.length)); rows = rows.map(r => r.concat(Array(n - r.length).fill("")));
      const size = 10, lead = 13, pad = 4; const cellRuns = rows.map((r, ri) => r.map(c => P.runs(stripTok(c, o.titleOf), ri ? "R" : "B")));
      const nat = Array(n).fill(24); cellRuns.forEach(r => r.forEach((rs, i) => { nat[i] = Math.max(nat[i], Math.min(CW, rs.reduce((a, x) => a + FT.width(x.t, x.f, size), 0) + 2 * pad + 1)); }));
      const tot = nat.reduce((a, b) => a + b, 0); let cols = nat.slice();
      if (tot > CW) { const minW = Math.min(48, CW / n); const flex = nat.map(w => Math.max(0, w - minW)); const fl = flex.reduce((a, b) => a + b, 0) || 1; const room = CW - minW * n; cols = nat.map((w, i) => minW + (flex[i] / fl) * room); }
      const TW = cols.reduce((a, b) => a + b, 0); y -= 4;
      cellRuns.forEach((r, ri) => {
        const lines = r.map((rs, i) => wrap(rs, size, cols[i] - 2 * pad)); const h = Math.max(...lines.map(l => l.length)) * lead + 2 * pad;
        if (y - h < M + 18) newPage(); const top = y;
        if (ri === 0) ops.push(`0.93 g ${M.toFixed(2)} ${(top - h).toFixed(2)} ${TW.toFixed(2)} ${h.toFixed(2)} re f`);
        let x = M; lines.forEach((ls, i) => { let yy = top - pad; ls.forEach(ln => { yy -= lead; textLine(ln, x + pad, yy + 3, size); }); x += cols[i]; });
        let grid = `0.55 G 0.6 w ${M.toFixed(2)} ${(top - h).toFixed(2)} ${TW.toFixed(2)} ${h.toFixed(2)} re S`; x = M; cols.slice(0, -1).forEach(w => { x += w; grid += ` ${x.toFixed(2)} ${top.toFixed(2)} m ${x.toFixed(2)} ${(top - h).toFixed(2)} l S`; });
        ops.push(grid); y = top - h;
      });
      y -= 10; o.tables = (o.tables || 0) + 1;
    }
    function image(seg) {
      const im = seg.img;
      if (!im) { if (seg.alt) para([{ t: "[" + seg.alt + "]", f: "I" }], 10, 13, M, CW, { gray: "0.35" }); y -= 6; return; }
      const name = "Im" + (imgs.length + 1); imgs.push(Object.assign({ name }, im));
      let dw = Math.min(CW, (im.natW || im.w) * 0.75), dh = (dw * im.h) / im.w; const maxH = PH - 2 * M - 60; if (dh > maxH) { dh = maxH; dw = (dh * im.w) / im.h; }
      y -= 4; need(dh + 4); y -= dh; ops.push(`q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${M.toFixed(2)} ${y.toFixed(2)} cm /${name} Do Q`); y -= 6;
      if (seg.alt) para([{ t: seg.alt, f: "I" }], 9.5, 12, M, CW, { gray: "0.35" });
      y -= 8;
    }
    if (title) { para(P.runs(title, "B"), 22, 28, M, CW); y -= 10; }
    segs.forEach(s => { if (s.k === "md") P.blocks(s.text, { titleOf: o.titleOf }).forEach(b => (b.table ? para(b.runs, 11, 15, M, CW) : block(b))); else if (s.k === "table") table(s.rows); else if (s.k === "img") image(s); });
    pages.forEach((p, i) => { const t = `${i + 1} / ${pages.length}`; p.push(`0.5 g ${FT.show(t, "R", 9, PW / 2 - FT.width(t, "R", 9) / 2, M / 2)}`); });
    // serialise
    const objs = []; const add = s => { objs.push(s); return objs.length; };
    const catId = add(null), pagesId = add(null);
    const fontRes = FT.objects(add);
    imgs.forEach(im => { im.id = add(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bin.length} >>\nstream\n${im.bin}\nendstream`); });
    const res = `<< ${fontRes}${imgs.length ? ` /XObject << ${imgs.map(im => `/${im.name} ${im.id} 0 R`).join(" ")} >>` : ""} >>`;
    const kids = pages.map(p => { const st = p.join("\n"); const cid = add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`); return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${res} /Contents ${cid} 0 R >>`); });
    objs[catId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
    const tt = String(title || ""); const info = add(`<< /Producer (Trellis) /Title ${/^[\x20-\x7e]*$/.test(tt) ? "(" + tt.replace(/[\\()]/g, m => "\\" + m) + ")" : "<FEFF" + [...tt].map(utf16hex).join("") + ">"}${o.date ? ` /CreationDate (D:${o.date})` : ""} >>`);
    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs = [];
    objs.forEach((s, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${s}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(nn => String(nn).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catId} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return { bytes, pages: pages.length, images: imgs.length, tables: o.tables || 0, font: FT.kind };
  }
  /** {bytes, pages, images, tables, font} or {fallback: [chars], reason: "font"|"chars"}. */
  async function exportPdf(title, md, o = {}) {
    const P = W.PagesStore && W.PagesStore.PDF; if (!P) return { fallback: [], reason: "writer" };
    const all = (String(title || "") + "\n" + stripTok(md, o.titleOf)).replace(/[\r\n\t]+/g, " "); const badStd = new Set(); P.enc(all, badStd);
    let FT;
    if (!badStd.size) FT = stdFonts();
    else {
      const [fR, fB] = await Promise.all([loadFont("R"), loadFont("B")]);
      if (!fR) return { fallback: [...badStd], reason: "font" };
      const bad = uniBad(fR, all); if (bad.size) return { fallback: [...bad], reason: "chars" };
      FT = uniFonts(fR, fB);
    }
    const segs = segment(md);
    for (const s of segs) if (s.k === "img") s.img = await loadImage(s.src);
    return layout(FT, title, segs, o);
  }
  /** Save the PDF (saveDownload) and toast the result; PagesStore.lastFile keeps it for tests, PagesStore.test.noDownload skips the save. */
  function deliver(filename, bytes, type) {
    const W9 = W.PagesStore; if (W9) W9.lastFile = { filename, size: bytes.length, type, bytes };
    if (W9 && W9.test && W9.test.noDownload) return;
    saveDownload(filename, bytes, type).then(ok => toast(ok ? LX("w9p.saved", "Saved {name}", { name: filename }) : LX("w9p.notSaved", "The file wasn't saved.")));
  }
  /* ACT w9p-pdf: js/io/pdf-unicode.js (start-up) loads this file on the first click and calls this. */
  {
    /** ACT w9p-pdf: export the page as PDF with the Unicode font (falls back to the built-in writer). */
    const pdfAct = async (el, e, c) => {
      const id = (c && c.v) || (el && el.dataset && el.dataset.v); if (typeof closeModal === "function") closeModal();
      const A = W.AFP; const p = A && A.get ? A.get(id) : null; if (!p) return;
      const d = new Date();
      const title = String(p.title || "").trim() || LX("w9p.untitled", "Untitled");
      let r; try { r = await exportPdf(title, p.body || "", { titleOf: pid => { const x = A.get(pid); return x ? A.titleOf(x) : ""; }, date: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` }); }
      catch (x) { console.error(x); r = { fallback: [], reason: "error" }; }
      T.lastPdf = r;
      if (r.fallback) {
        W.PagesStore.pdfFallback = (W.PagesStore.pdfFallback || 0) + 1; const chars = r.fallback.slice(0, 6).join(" ");
        toast(r.reason === "font" ? IT("pdfNoFont", "The font for some characters on this page ({chars}) couldn't be loaded, so the print dialog opens instead: choose “Save as PDF” there.", { chars }) : LX("w9p.pdfFallback", "This page has characters the built-in PDF writer can't draw ({chars}), so the print dialog opens instead: choose “Save as PDF” there.", { chars }));
        if (ACT["afp-print"]) ACT["afp-print"](el, e, c); return;
      }
      deliver(Zip.safeName(A.titleOf(p), "page") + ".pdf", r.bytes, "application/pdf");
    };
    W10A.pdfAct = pdfAct;
  }
  Object.assign(W10A, { exportPdf, parseTTF, subsetTTF, segment });
})();
