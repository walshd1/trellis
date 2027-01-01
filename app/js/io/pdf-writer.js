/* Built-in PDF writer, pure: Markdown to styled runs, standard fonts (Wave9Pages.PDF, in the app also PagesStore.PDF; Node tests).
 * Lazy: js/io/pdf-unicode.js loads it before the first PDF export, and the "cite" group (js/notes/search.js) with its own export.
 * Tests: test/wave9-pages.smoke.js, test/wave9-pages.test.js. */
"use strict";
const Wave9Pages = (() => {
  /* ======================================================================
     PDF writer (pure; also used by test/wave9-pages.test.js)
     ====================================================================== */
  const PDF = (() => {
    const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
    const BW = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
    // Unicode → WinAnsi (cp1252) bytes for the characters outside Latin-1
    const WIN = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
    const DROP = /[​-‏⁠︎️⃣]|\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\u{1f1e6}-\u{1f1ff}]/gu; // emoji and invisible marks are left out
    /** Text → WinAnsi byte string; `bad` collects characters the standard fonts can't draw. */
    function enc(s, bad) {
      let out = "";
      for (const ch of String(s).replace(DROP, "")) {
        const c = ch.codePointAt(0);
        if (c === 9) out += " ";
        else if ((c >= 32 && c < 127) || (c >= 160 && c <= 255)) out += String.fromCharCode(c);
        else if (WIN[c]) out += String.fromCharCode(WIN[c]);
        else if (c === 0x2212) out += "-";
        else if (c === 0x2610 || c === 0x2611 || c === 0x2612) out += c === 0x2610 ? "[ ]" : "[x]";
        else { if (bad) bad.add(ch); out += "?"; }
      }
      return out;
    }
    const FONTS = { R: "Helvetica", B: "Helvetica-Bold", I: "Helvetica-Oblique", M: "Courier" };
    const FKEY = { R: "F1", B: "F2", I: "F3", M: "F4" };
    function width(bytes, f, size) {
      let w = 0;
      for (let i = 0; i < bytes.length; i++) { const c = bytes.charCodeAt(i); w += f === "M" ? 600 : c >= 32 && c <= 126 ? (f === "B" ? BW : HW)[c - 32] : f === "B" ? 611 : 556; }
      return (w * size) / 1000;
    }
    const pdfStr = b => "(" + b.replace(/[\\()]/g, m => "\\" + m).replace(/\r/g, "\\r").replace(/\n/g, "\\n") + ")";

    /* ---- Markdown → blocks of styled runs ---- */
    const stripTokens = (md, titleOf) => String(md || "")
      .replace(/\[\[page:([A-Za-z0-9_-]+)(?:\|([^\]\n]*))?\]\]/g, (m, id, l) => (titleOf && titleOf(id)) || l || "")
      .replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]\n]*))?\]\]/gi, (m, k, id, l) => l || "")
      .replace(/\[\[view:[^\]\n]*\]\]/g, "").replace(/\[\[toc\]\]/g, "");
    /** Inline Markdown → [{t, f}] runs (bold, italic, code; links keep their text; HTML tags and block ids dropped). */
    function runs(text, base = "R") {
      let s = String(text || "").replace(/\s\^[a-z0-9]{4,12}\s*$/, "").replace(/^[‎‏]/, "")
        .replace(/<br\s*\/?>/gi, " ").replace(/<\/?(u|span|mark|sub|sup|kbd|small|b|i|em|strong|s|del|summary|details|h\d)(?<!<\/?(?:u|span|mark|sub|sup|kbd|small|b|i|em|strong|s|del|summary|details|h\d)[^>]*?<\/?(?:u|span|mark|sub|sup|kbd|small|b|i|em|strong|s|del|summary|details|h\d))[^>]*>/gi, "")
        .replace(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\([^)\n]*\)/g, (m, a) => (a ? "[" + a.split("|")[0] + "]" : ""))
        .replace(/\[(?<!\[[^\]\n]*?\[)([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/g, "$1")
        .replace(/@date\((\d{4}-\d\d-\d\d)\)/g, "$1").replace(/@remind\((?<!@remind\([^)]*?@remind\()([^)]*)\)/g, "$1").replace(/==([^=\n]+)==/g, "$1").replace(/~~([^~\n]+)~~/g, "$1")
        .replace(/\$([^$\n]+)\$/g, "$1");
      const out = []; const re = /(`{1,9})([^`]+?)\1|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|\*([^*\n]+?)\*|(^|[^\w])_([^_\n]+?)_(?!\w)/g; let last = 0, m;
      const push = (t, f) => { if (t) out.push({ t, f }); };
      while ((m = re.exec(s))) {
        const pre = m[6] !== undefined ? m[6] : ""; push(s.slice(last, m.index) + pre, base);
        if (m[2] !== undefined) push(m[2], "M"); else if (m[3] !== undefined || m[4] !== undefined) push(m[3] || m[4], "B"); else push(m[5] !== undefined ? m[5] : m[7], base === "B" ? "B" : "I");
        last = m.index + m[0].length;
      }
      push(s.slice(last), base);
      return out.map(r => ({ t: r.t.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1"), f: r.f }));
    }
    /** Markdown (page body) → [{k: "h"|"p"|"li"|"quote"|"code"|"hr", ...}] */
    function blocks(md, o = {}) {
      const L = stripTokens(md, o.titleOf).replace(/\r\n?/g, "\n").split("\n"); const out = []; let para = [];
      const flush = () => { if (para.length) { out.push({ k: "p", runs: runs(para.join(" ")) }); para = []; } };
      for (let i = 0; i < L.length; i++) {
        const ln = L[i]; let m;
        if (!ln.trim()) { flush(); continue; }
        if ((m = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(ln))) {
          flush(); const f = m[1]; const body = []; let j = i + 1;
          for (; j < L.length && !new RegExp("^\\s*" + (f[0] === "`" ? "`" : "~") + "{" + f.length + ",}\\s*$").test(L[j]); j++) body.push(L[j]);
          out.push({ k: "code", lines: body, lang: m[2] }); i = j; continue;
        }
        if (/^\s*\$\$/.test(ln)) { flush(); const body = [ln.replace(/\$\$/g, "")]; let j = i; if (!/\$\$.*\$\$/.test(ln)) { for (j = i + 1; j < L.length && !/\$\$/.test(L[j]); j++) body.push(L[j]); } out.push({ k: "code", lines: body.filter(x => x.trim()) }); i = j; continue; }
        if (/^\s*<!--.*-->\s*$/.test(ln) || /^\s*<\/?details[^>]*>\s*$/i.test(ln) || /^:{3,}\s*(?!\s)[a-z]*\s*$/i.test(ln)) { flush(); continue; }
        if (/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(ln)) { flush(); out.push({ k: "hr" }); continue; }
        if ((m = /^(#{1,6})\s+(\S.*|)$/.exec(ln))) { flush(); out.push({ k: "h", level: Math.min(3, m[1].length), runs: runs(m[2].replace(/(?<!\s)\s+#+\s*$/, ""), "B") }); continue; }
        if ((m = /^\s*<summary>(?:<h([1-3])>)?([\s\S]*?)(?:<\/h\d>)?<\/summary>\s*$/i.exec(ln))) { flush(); out.push(m[1] ? { k: "h", level: +m[1], runs: runs(m[2], "B") } : { k: "p", runs: runs("> " + m[2], "B") }); continue; }
        if ((m = /^(\s*)([-*+]|\d{1,9}[.)])\s+(?:\[([ xX])\]\s+)?(\S.*|)$/.exec(ln))) {
          flush(); const lvl = Math.min(6, Math.floor(m[1].replace(/\t/g, "    ").length / 2));
          out.push({ k: "li", level: lvl, mark: m[3] !== undefined ? (m[3] === " " ? "[ ]" : "[x]") : /\d/.test(m[2]) ? m[2].replace(")", ".") : "•", runs: runs(m[4]) }); continue;
        }
        if (/^\s{0,3}>/.test(ln)) {
          flush(); const body = []; let j = i; while (j < L.length && /^\s{0,3}>/.test(L[j])) body.push(L[j++].replace(/^\s{0,3}> ?/, "")); i = j - 1;
          const first = body[0] || ""; const cm = /^\[!(\w+)\][+-]?\s*(\S.*|)$/.exec(first); if (cm) body[0] = cm[2];
          out.push({ k: "quote", runs: runs(body.filter(x => x.trim()).join(" ")) }); continue;
        }
        if (ln.includes("|") && i + 1 < L.length && /^\s*(?:\|\s*)?:?-{3,}/.test(L[i + 1])) {
          flush(); const rows = [ln]; let j = i + 2; while (j < L.length && L[j].includes("|") && L[j].trim()) rows.push(L[j++]); i = j - 1;
          rows.forEach((r, k) => out.push({ k: "p", runs: runs(r.replace(/^\s*\||\|\s*$/g, "").split("|").map(c => c.trim().replace(/<br>/g, " ")).join("   |   "), k === 0 ? "B" : "R"), table: true }));
          continue;
        }
        para.push(ln.trim());
      }
      flush();
      return out;
    }
    /** Lay out blocks → pages of drawing ops, then serialise a PDF. Returns {bytes: Uint8Array, pages, bad: [chars]}. */
    function build(title, md, o = {}) {
      const W = 595.28, H = 841.89, M = 56, CW = W - 2 * M; const bad = new Set();
      const pages = []; let ops = null, y = 0;
      const newPage = () => { ops = []; pages.push(ops); y = H - M; };
      newPage();
      const need = h => { if (y - h < M + 18) newPage(); };
      /** Wrap runs into lines of {items:[{b, f, w}]} within maxW. */
      function wrap(rs, size, maxW) {
        const lines = []; let cur = [], cw = 0;
        const words = []; rs.forEach(r => { const f = r.f; String(r.t).split(/([ \t\n]+)/).forEach(w => { if (w) words.push({ w, f }); }); });
        words.forEach(({ w, f }) => {
          const space = /^[ \t\n]+$/.test(w); const b = enc(space ? " " : w, bad); let ww = width(b, f, size);
          if (space) { if (cur.length) { cur.push({ b, f, w: ww }); cw += ww; } return; }
          if (cw + ww > maxW && cur.length) { while (cur.length && cur[cur.length - 1].b === " ") { cw -= cur.pop().w; } lines.push(cur); cur = []; cw = 0; }
          if (ww > maxW) { // a single long word: break it
            let part = ""; for (const ch of b) { const t = part + ch; if (width(t, f, size) > maxW && part) { lines.push([{ b: part, f, w: width(part, f, size) }]); part = ch; } else part = t; }
            cur = [{ b: part, f, w: width(part, f, size) }]; cw = cur[0].w; return;
          }
          cur.push({ b, f, w: ww }); cw += ww;
        });
        while (cur.length && cur[cur.length - 1].b === " ") cur.pop();
        if (cur.length || !lines.length) lines.push(cur);
        return lines;
      }
      function textLine(items, x, size, gray) {
        let cx = x; const parts = [];
        const segs = []; items.forEach(it => { const lastSeg = segs[segs.length - 1]; if (lastSeg && (lastSeg.f === it.f || it.b === " ")) { lastSeg.b += it.b; lastSeg.w += it.w; } else segs.push({ b: it.b, f: it.f, x: cx, w: it.w }); cx += it.w; });
        segs.forEach(sg => { const b = sg.b.replace(/(?<! ) +$/, ""); if (b.trim()) parts.push(`BT /${FKEY[sg.f]} ${size} Tf ${sg.x.toFixed(2)} ${y.toFixed(2)} Td ${pdfStr(b)} Tj ET`); });
        if (parts.length) ops.push((gray ? `${gray} g ` : "0 g ") + parts.join(" "));
      }
      function para(rs, size, lead, x, maxW, opts2 = {}) {
        const lines = wrap(rs, size, maxW);
        lines.forEach((ln, i) => { need(lead); y -= lead; if (i === 0 && opts2.mark) { const mb = enc(opts2.mark, bad); ops.push(`0 g BT /F1 ${size} Tf ${(x - width(mb, "R", size) - 5).toFixed(2)} ${y.toFixed(2)} Td ${pdfStr(mb)} Tj ET`); } textLine(ln, x, size, opts2.gray); });
      }
      // title
      if (title) { para(runs(title, "B"), 22, 28, M, CW); y -= 10; }
      blocks(md, o).forEach(b => {
        if (b.k === "h") { const size = [0, 18, 15, 13][b.level]; y -= b.level === 1 ? 10 : 7; need(size * 2.2); para(b.runs, size, size * 1.3, M, CW); y -= 3; }
        else if (b.k === "p") { para(b.runs, 11, 15, M, CW); y -= b.table ? 1 : 6; }
        else if (b.k === "li") { const x = M + 16 + b.level * 16; para(b.runs, 11, 15, x, CW - (x - M), { mark: b.mark }); y -= 2; }
        else if (b.k === "quote") { const top = y; para(b.runs, 11, 15, M + 14, CW - 14, { gray: "0.25" }); ops.push(`0.75 G 2 w ${(M + 3).toFixed(2)} ${(top - 2).toFixed(2)} m ${(M + 3).toFixed(2)} ${(y - 4).toFixed(2)} l S`); y -= 8; }
        else if (b.k === "code") {
          y -= 4; const lines = b.lines.length ? b.lines : [""];
          lines.forEach(l => {
            const sub = wrap([{ t: l.replace(/\t/g, "    ").replace(/ /g, " "), f: "M" }], 9.5, CW - 16);
            sub.forEach(s => { need(13); ops.push(`0.95 g ${M.toFixed(2)} ${(y - 13 - 3).toFixed(2)} ${CW.toFixed(2)} 13 re f`); y -= 13; textLine(s, M + 8, 9.5, "0.1"); });
          });
          y -= 10;
        }
        else if (b.k === "hr") { need(16); y -= 8; ops.push(`0.8 G 0.7 w ${M} ${y.toFixed(2)} m ${(M + CW).toFixed(2)} ${y.toFixed(2)} l S`); y -= 8; }
      });
      // footer page numbers
      pages.forEach((p, i) => { const t = enc(`${i + 1} / ${pages.length}`); p.push(`0.5 g BT /F1 9 Tf ${(W / 2 - width(t, "R", 9) / 2).toFixed(2)} ${(M / 2).toFixed(2)} Td ${pdfStr(t)} Tj ET`); });
      // serialise
      const objs = []; const add = s => { objs.push(s); return objs.length; };
      const cat = add(null), pagesId = add(null);
      const fontIds = {}; Object.keys(FONTS).forEach(k => { fontIds[k] = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[k]} /Encoding /WinAnsiEncoding >>`); });
      const fontRes = `/Font << ${Object.keys(FONTS).map(k => `/${FKEY[k]} ${fontIds[k]} 0 R`).join(" ")} >>`;
      const kids = [];
      pages.forEach(p => { const stream = p.join("\n"); const cid = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`); kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << ${fontRes} >> /Contents ${cid} 0 R >>`)); });
      objs[cat - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
      objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
      const titleBytes = enc(title || "", null); const asciiTitle = /^[\x20-\x7e]*$/.test(String(title || ""));
      const info = add(`<< /Producer (Trellis) /Title ${asciiTitle ? pdfStr(titleBytes) : "<FEFF" + [...String(title || "")].map(ch => { const c = ch.codePointAt(0); const u = c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 1023)] : [c]; return u.map(x => x.toString(16).padStart(4, "0")).join(""); }).join("").toUpperCase() + ">"}${o.date ? ` /CreationDate (D:${o.date})` : ""} >>`);
      let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs = [];
      objs.forEach((s, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${s}\nendobj\n`; });
      const xref = out.length;
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(n => String(n).padStart(10, "0") + " 00000 n \n").join("");
      out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
      return { bytes, pages: pages.length, bad: [...bad] };
    }
    return { build, blocks, runs, enc, width };
  })();
  return { PDF };
})();
if (typeof module !== "undefined") module.exports = Wave9Pages;
else PagesStore.PDF = Wave9Pages.PDF; // js/notes/pages-store.js
