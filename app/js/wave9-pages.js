/* Trellis wave 9, builder B (prefix w9p): document pages as a record collection, sync-server tokens / link previews / Unsplash,
 * and direct PDF export. Tests: test/wave9-pages.smoke.js (W9P-xx), test/wave9-pages.test.js (W9P-Uxx) and
 * server/test/wave9-pages.test.js (W9P-Sxx). Clean-room: AppFlowy and Vikunja behaviour from their public docs only.
 *
 *   1. Pages collection. `S.pages` = {[id]: Page} (page shape: js/appflowy-pages.js header) is a first-class record collection:
 *      every storage backend stores it (js/storage.js putPage / deletePage), sync snapshots carry `pages` (js/sync.js), purged
 *      pages leave record tombstones, the sync server stores and merges them, and js/org-extra.js hides other workspaces'
 *      pages like their tasks (non-enumerable; an isolated workspace syncs its own pages, js/wave5-big.js).
 *      Saving: js/appflowy-pages.js writes each changed page through the Store (W9P.save → Store.put; W9P.remove →
 *      Store.delete + tombstone). W9P.flush() is the safety net for pages other modules change in place: it writes every
 *      page whose JSON differs from the Store's committed JSON (js/store.js Store.dirty; pages are recorded at load), and a
 *      page that left the collection without a delete becomes one. When a body changed, the page's `blk`
 *      map records which blocks were added or removed (TrellisSync.stampPageBlocks), so two devices editing different blocks
 *      of one page both keep their edits when the snapshots merge (TrellisSync.mergePageBodies; ` ^id` block ids identify a
 *      block, other blocks are identified by their text; a block rewritten on both sides falls back to the newest whole page).
 *      Migration: the wave-8 `settings.pages` map is moved into S.pages whenever it holds pages (at load, after a sync, a
 *      restore, or any read through AFP). It keeps page ids and updatedAt, skips pages with a newer copy or a tombstone, then
 *      empties the map, so two devices migrating at once write identical records, and the empty map's settings tombstones
 *      clear the legacy copies elsewhere. Backups carry pages as `settings.pages` (core.js allWorkspacesData) and restores
 *      migrate them back; recovery snapshots replace them (W9P.replacePages).
 *   2. API tokens (Settings → Sync → "API tokens", VK-S15): named tokens on the user's Trellis Sync server with scopes read /
 *      write / capture, optional project limits and an expiry (server: /v1/api-tokens, server/src/app.js).
 *   3. Link preview cards (AppFlowy row 21): with a sync server configured, `[name](url "card")` blocks show the page's title,
 *      description and image from GET /v1/link-preview (SSRF-safe fetch on the server); cached per device for 7 days.
 *   4. Unsplash through the sync server (VK-P06): without an own access key the theme / cover dialog searches through
 *      /v1/unsplash/search (the operator's key stays on the server).
 *   5. Export as PDF (AppFlowy row 125): a small built-in PDF writer (PDF 1.4, standard Helvetica / Courier fonts, WinAnsi
 *      text) saves the page as a .pdf file; pages with characters those fonts can't draw fall back to the print dialog. */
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
        .replace(/<br\s*\/?>/gi, " ").replace(/<\/?(u|span|mark|sub|sup|kbd|small|b|i|em|strong|s|del|summary|details|h\d)[^>]*>/gi, "")
        .replace(/!\[([^\]\n]*)\]\([^)\n]*\)/g, (m, a) => (a ? "[" + a.split("|")[0] + "]" : ""))
        .replace(/\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/g, "$1")
        .replace(/@date\((\d{4}-\d\d-\d\d)\)/g, "$1").replace(/@remind\(([^)]*)\)/g, "$1").replace(/==([^=\n]+)==/g, "$1").replace(/~~([^~\n]+)~~/g, "$1")
        .replace(/\$([^$\n]+)\$/g, "$1");
      const out = []; const re = /(`+)([^`]+?)\1|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|\*([^*\n]+?)\*|(^|[^\w])_([^_\n]+?)_(?!\w)/g; let last = 0, m;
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
        if (/^\s*<!--.*-->\s*$/.test(ln) || /^\s*<\/?details[^>]*>\s*$/i.test(ln) || /^:{3,}\s*[a-z]*\s*$/i.test(ln)) { flush(); continue; }
        if (/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(ln)) { flush(); out.push({ k: "hr" }); continue; }
        if ((m = /^(#{1,6})\s+(.*)$/.exec(ln))) { flush(); out.push({ k: "h", level: Math.min(3, m[1].length), runs: runs(m[2].replace(/\s+#+\s*$/, ""), "B") }); continue; }
        if ((m = /^\s*<summary>(?:<h([1-3])>)?([\s\S]*?)(?:<\/h\d>)?<\/summary>\s*$/i.exec(ln))) { flush(); out.push(m[1] ? { k: "h", level: +m[1], runs: runs(m[2], "B") } : { k: "p", runs: runs("> " + m[2], "B") }); continue; }
        if ((m = /^(\s*)([-*+]|\d{1,9}[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(ln))) {
          flush(); const lvl = Math.min(6, Math.floor(m[1].replace(/\t/g, "    ").length / 2));
          out.push({ k: "li", level: lvl, mark: m[3] !== undefined ? (m[3] === " " ? "[ ]" : "[x]") : /\d/.test(m[2]) ? m[2].replace(")", ".") : "•", runs: runs(m[4]) }); continue;
        }
        if (/^\s{0,3}>/.test(ln)) {
          flush(); const body = []; let j = i; while (j < L.length && /^\s{0,3}>/.test(L[j])) body.push(L[j++].replace(/^\s{0,3}> ?/, "")); i = j - 1;
          const first = body[0] || ""; const cm = /^\[!(\w+)\][+-]?\s*(.*)$/.exec(first); if (cm) body[0] = cm[2];
          out.push({ k: "quote", runs: runs(body.filter(x => x.trim()).join(" ")) }); continue;
        }
        if (ln.includes("|") && i + 1 < L.length && /^\s*\|?\s*:?-{3,}/.test(L[i + 1])) {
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
        segs.forEach(sg => { const b = sg.b.replace(/ +$/, ""); if (b.trim()) parts.push(`BT /${FKEY[sg.f]} ${size} Tf ${sg.x.toFixed(2)} ${y.toFixed(2)} Td ${pdfStr(b)} Tj ET`); });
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

  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return { PDF };
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w9p." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W9P = { test: {}, PDF, migrated: 0, flushes: 0 };
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const TSY = () => (typeof TrellisSync !== "undefined" ? TrellisSync : null);
  const TS = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage : null);
  const clone = o => JSON.parse(JSON.stringify(o));
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const refreshSet = () => { if (typeof window.refreshSettings === "function" && /^settings/.test(String(S.route || ""))) window.refreshSettings(); };

  /* ======================================================================
     1. PAGES COLLECTION: write-through cache, block stamps, migration
     ====================================================================== */
  const coll = () => Store.all("pages"); // every workspace's pages (js/store.js canonical map; S.pages is the open workspace's view)
  const recs = () => Object.values(coll()).filter(g => g && g.id);
  /* What storage holds is the Store's committed JSON of each page (js/store.js Store.committed; pages are recorded at load,
     Store.commitAtLoad), so a page changed in place since it was last written is Store.dirty. */
  Store.commitAtLoad("pages");
  /** The body of the page as last written ("" for a page never written). */
  const storedBody = id => { const j = Store.committed("pages", id); if (j === undefined) return ""; try { return String(JSON.parse(j).body || ""); } catch (e) { return ""; } };
  /** Write one page through the Store (as it is: the caller stamped updatedAt), recording which blocks changed since it was
   *  last written (TrellisSync.stampPageBlocks). In the sandbox the page is only placed. */
  function save(g, now) {
    if (!g || !g.id) return null;
    if (window.W5B_SANDBOX) { Store.place("pages", g); return g; }
    const ob = storedBody(g.id);
    if (TSY() && TSY().stampPageBlocks && ob !== String(g.body || "")) g.blk = TSY().stampPageBlocks(ob, g.body, g.blk, now || Date.now());
    Store.put("pages", g, { touch: false, place: true });
    return g;
  }
  /** Delete a page (+ a tombstone in the backend). */
  function remove(id, now) { if (!window.W5B_SANDBOX) Store.delete("pages", { id, deletedAt: now || Date.now() }); }
  /** Write every page that changed since it was written (Store.dirty: edits made in place by other modules); a page that
   *  left the collection without a delete becomes one (+ tombstone). Returns the number of writes. */
  function flush() {
    if (window.W5B_SANDBOX) return 0;
    migrateIfNeeded();
    const now = Date.now(); const c = coll(); let n = 0;
    recs().forEach(g => { if (Store.dirty("pages", g)) { save(g, now); n++; } });
    Store.committedIds("pages").forEach(id => { if (!own(c, id)) { remove(id, now); n++; } });
    if (n) W.flushes++;
    return n;
  }
  let migrating = false;
  const legacy = () => { const m = S.settings && S.settings.pages; return m && typeof m === "object" && !Array.isArray(m) ? m : null; };
  /** Move settings.pages (wave 8) into S.pages. Idempotent; safe when several devices do it at once. Returns pages moved. */
  function migrate() {
    const src = legacy(); if (!src || migrating) return 0;
    migrating = true; let n = 0;
    try {
      const c = coll(); const tombs = (TS() && TS().meta.get("tombstones", {})) || {};
      Object.keys(src).forEach(id => {
        const p = src[id]; if (!p || typeof p !== "object" || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return;
        if (tombs[id] && tombs[id] >= (p.updatedAt || 0)) return; // purged after this copy
        const cur = own(c, id) ? c[id] : null;
        if (cur && (cur.updatedAt || 0) >= (p.updatedAt || 0)) return; // the collection already has this or a newer copy
        const g = clone(p); g.id = id; Store.put("pages", g, { touch: false, place: true }); n++;
      });
      S.settings.pages = {};
      if (typeof persistSettings === "function") persistSettings();
      W.migrated += n;
    } finally { migrating = false; }
    return n;
  }
  const migrateIfNeeded = () => { const m = legacy(); if (!m && S.settings && typeof S.settings === "object") S.settings.pages = {}; return m && Object.keys(m).length && !migrating ? migrate() : 0; }; // the legacy key stays an (empty) map
  /** A recovery snapshot (or another full restore) puts these pages back exactly: others are deleted. */
  function replacePages(map) {
    const now = Date.now(); map = map && typeof map === "object" ? map : {};
    recs().forEach(g => { if (!own(map, g.id)) persistPage({ id: g.id, deletedAt: now }, true); }); // js/store.js drops it
    Object.keys(map).forEach(id => { const g = clone(map[id]); g.id = id; Store.put("pages", g, { touch: false, place: true }); });
    if (typeof scheduleRender === "function") scheduleRender();
  }
  /** A "Merge" restore: the backup's pages join the collection page by page. A page missing here is added, unless this device
   *  purged it after the backup's copy was saved (its tombstone is newer); a page on both sides keeps the copy with the newer
   *  updatedAt (a trash or restore counts as an edit). Returns {added, updated, skipped}. */
  function mergePages(map) {
    const c = coll(); const tombs = (TS() && TS().meta.get("tombstones", {})) || {}; const st = { added: 0, updated: 0, skipped: 0 };
    Object.keys(map && typeof map === "object" ? map : {}).forEach(id => {
      const p = map[id]; if (!p || typeof p !== "object" || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return;
      const cur = own(c, id) ? c[id] : null;
      if (!cur && tombs[id] && tombs[id] >= (Number(p.updatedAt) || 0)) { st.skipped++; return; }
      if (cur && (Number(cur.updatedAt) || 0) >= (Number(p.updatedAt) || 0)) return;
      const g = clone(p); g.id = id; Store.put("pages", g, { touch: false, place: true }); st[cur ? "updated" : "added"]++;
    });
    if ((st.added || st.updated) && typeof scheduleRender === "function") scheduleRender();
    return st;
  }
  Object.assign(W, { flush, save, remove, migrate, migrateIfNeeded, replacePages, mergePages });
  // hooks: settings writes (a sync or restore may bring settings.pages back), sync snapshots (stamp pending edits first), the sweep
  // settings writes (js/store.js listener; registered after js/wave5-big.js's own-settings capture, so it runs after it)
  Store.on("change", cs => { if (migrating || !cs.ops.some(op => op.coll === "settings" && !op.stored)) return; try { migrateIfNeeded(); } catch (e) { console.error(e); } }, Store.PRIO.OBSERVE);
  if (typeof syncLiveState === "function") syncLiveState = (orig => function () { try { flush(); } catch (e) { console.error(e); } return orig.apply(this, arguments); })(syncLiveState); // eslint-disable-line no-global-assign
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(() => { migrateIfNeeded(); });
  // a deleted workspace's pages move to the default workspace (like its tasks)
  const wsFix = () => {
    if (typeof OrgWs === "undefined" || !OrgWs || typeof OrgWs.list !== "function") return 0;
    const ids = new Set(OrgWs.list().map(w => w.id)); let n = 0;
    recs().forEach(g => { if (g.workspaceId && g.workspaceId !== "default" && !ids.has(g.workspaceId)) { delete g.workspaceId; g.updatedAt = Date.now(); save(g); n++; } });
    return n;
  };
  if (ACT["ox-ws-del"]) { const o = ACT["ox-ws-del"]; ACT["ox-ws-del"] = function () { const r = o.apply(this, arguments); try { wsFix(); } catch (e) {} return r; }; }
  W.wsFix = wsFix;
  try { if (S.ready) migrateIfNeeded(); } catch (e) { console.error(e); }

  /* ======================================================================
     2. THE USER'S SYNC SERVER (shared by tokens, link previews, Unsplash)
     ====================================================================== */
  const server = async () => { try { if (W.test.server) return W.test.server; return window.W6D && typeof W6D.syncServer === "function" ? await W6D.syncServer() : null; } catch (e) { return null; } };
  const F = () => W.test.fetch || window.fetch.bind(window);
  async function api(path, o = {}) {
    const srv = await server(); if (!srv) throw Object.assign(new Error(IT("noServer", "Connect a Trellis Sync server first (Settings → Sync).")), { code: "no_server" });
    const r = await F()(srv.base + path, { method: o.method || "GET", headers: Object.assign({ Authorization: "Bearer " + srv.token }, o.body ? { "Content-Type": "application/json" } : {}), body: o.body ? JSON.stringify(o.body) : undefined });
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error((j && j.error) || "HTTP " + r.status), { status: r.status });
    return j || {};
  }
  W.api = api;
  let srvKnown = null; // {base} once a server answered
  const probeServer = () => server().then(s => { srvKnown = s ? { base: s.base } : null; return s; });
  probeServer();
  W.probe = probeServer;

  /* ======================================================================
     3. API TOKENS (Settings → Sync): create, list, revoke
     ====================================================================== */
  const TK = { list: null, err: "", busy: false, made: null, loadedFor: null };
  const SCOPES = () => [["read", IT("scRead", "Read"), IT("scReadSub", "List and read tasks, projects, pages and attachments")], ["write", IT("scWrite", "Write"), IT("scWriteSub", "Create, change, complete and delete")], ["capture", IT("scCapture", "Capture"), IT("scCaptureSub", "Only add to the Inbox (POST /v1/capture)")]];
  async function loadTokens(force) {
    const srv = await server(); if (!srv) { TK.list = null; TK.loadedFor = null; refreshSet(); return; }
    if (!force && TK.loadedFor === srv.base && TK.list) return;
    TK.busy = true;
    try { const j = await api("/v1/api-tokens"); TK.list = j.tokens || []; TK.err = ""; TK.loadedFor = srv.base; }
    catch (e) { TK.list = []; TK.err = e.status === 404 ? IT("tokOld", "Your Trellis Sync server doesn't offer API tokens yet. Update it to the latest version.") : IT("tokErr", "Couldn't load the tokens: {msg}", { msg: e.message }); TK.loadedFor = srv.base; }
    finally { TK.busy = false; refreshSet(); }
  }
  W.loadTokens = loadTokens; W.TK = TK;
  const fmtDay = ms => { try { return new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); } catch (e) { return String(ms); } };
  function tokensHTML() {
    if (!srvKnown) { probeServer().then(s => { if (s) { TK.loadedFor = null; loadTokens(); } }); return `<p class="muted w9p-small">${esc(IT("tokNoSrv", "API tokens let scripts, shortcuts and other apps use your tasks through your Trellis Sync server. Connect a Trellis Sync server above to create them."))}</p>`; }
    if (TK.loadedFor !== srvKnown.base && !TK.busy) loadTokens();
    const projs = (typeof activeProjects === "function" ? activeProjects() : Object.values(S.projects).filter(p => !p.deletedAt)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const pName = id => (S.projects[id] && S.projects[id].name) || id;
    const rows = (TK.list || []).map(t => {
      const exp = t.expiresAt ? Date.parse(t.expiresAt) : null; const expired = exp && exp < Date.now();
      const sc = (t.scopes || []).map(s => `<span class="chip w9p-sc">${esc((SCOPES().find(x => x[0] === s) || [s, s])[1])}</span>`).join("");
      return `<div class="w9p-tok ${expired ? "w9p-expired" : ""}" data-w9p-tok="${esc(t.id)}"><div class="w9p-tok-t"><b>${esc(t.label || IT("tokUnnamed", "Unnamed token"))}</b> ${sc}
        <span class="muted w9p-small">${esc(IT("tokCreated", "Created {when}", { when: fmtDay(t.createdAt) }))} · ${esc(exp ? (expired ? IT("tokExpired", "Expired {when}", { when: fmtDay(exp) }) : IT("tokExpires", "Expires {when}", { when: fmtDay(exp) })) : IT("tokNever", "Never expires"))}${t.projects && t.projects.length ? " · " + esc(IT("tokProjects", "Projects: {names}", { names: t.projects.map(pName).join(", ") })) : ""}${t.lastUsedAt ? " · " + esc(IT("tokUsed", "Last used {when}", { when: fmtDay(t.lastUsedAt) })) : ""}</span></div>
        <button type="button" class="btn sm" data-act="w9p-tok-del" data-v="${esc(t.id)}">${esc(IT("tokRevoke", "Revoke"))}</button></div>`;
    }).join("");
    const made = TK.made ? `<div class="banner w9p-made" role="status"><div><b>${esc(IT("tokMade", "Copy the new token now. It won't be shown again."))}</b><input class="ctl w9p-secret" id="w9pSecret" readonly spellcheck="false" autocomplete="off" value="${esc(TK.made)}" aria-label="${esc(IT("tokTitle", "API tokens"))}"></div><button type="button" class="btn sm" data-act="w9p-tok-copy">${esc(IT("copy", "Copy"))}</button><button type="button" class="btn sm" data-act="w9p-tok-done">${esc(IT("done", "Done"))}</button></div>` : "";
    return `<p class="muted w9p-small">${esc(IT("tokHelp", "API tokens let scripts, shortcuts and other apps use your tasks through your Trellis Sync server's REST API (Authorization: Bearer <token>). Give each token only the access it needs; revoke it when you stop using it."))}</p>
      ${made}
      <div class="w9p-toks">${TK.busy && !TK.list ? `<p class="muted">${esc(IT("loading", "Loading…"))}</p>` : rows || `<p class="muted w9p-small" style="margin:0">${esc(IT("tokNone", "No API tokens yet."))}</p>`}</div>
      ${TK.err ? `<p class="fl-err w9p-small">${esc(TK.err)}</p>` : ""}
      <form class="w9p-tok-form" data-form="w9p-tok-new" autocomplete="off">
        <label class="lbl">${esc(IT("tokName", "Name"))}<input class="ctl" name="label" maxlength="100" placeholder="${esc(IT("tokNamePh", "e.g. Home Assistant"))}" required></label>
        <fieldset class="w9p-scopes"><legend class="lbl">${esc(IT("tokScopes", "Permissions"))}</legend>${SCOPES().map(([v, l, sub], i) => `<label class="switch"><input type="checkbox" name="scope" value="${v}" ${i === 0 ? "checked" : ""}><span>${esc(l)}<div class="sub">${esc(sub)}</div></span></label>`).join("")}</fieldset>
        <label class="lbl">${esc(IT("tokLimit", "Limit to projects (optional)"))}<select class="ctl" name="projects" multiple size="${Math.min(5, Math.max(2, projs.length))}">${projs.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select><span class="muted w9p-small">${esc(IT("tokLimitSub", "Nothing selected = every project. A limited token sees and changes only tasks in these projects and can't read the whole library."))}</span></label>
        <label class="lbl">${esc(IT("tokExpiry", "Expires"))}<select class="ctl" name="expiry"><option value="30">${esc(IT("tokDays", "In {n} days", { n: 30 }))}</option><option value="7">${esc(IT("tokDays", "In {n} days", { n: 7 }))}</option><option value="90">${esc(IT("tokDays", "In {n} days", { n: 90 }))}</option><option value="365">${esc(IT("tokYear", "In a year"))}</option><option value="0">${esc(IT("tokNoExp", "Never"))}</option></select></label>
        <button class="btn sm primary" ${TK.busy ? "disabled" : ""}>${esc(IT("tokCreate", "Create token"))}</button>
      </form>`;
  }
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w9p-tokens", title: () => IT("tokTitle", "API tokens"), html: tokensHTML });
    if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF["w9p-tokens"] = "sync";
  }
  ACT["form:w9p-tok-new"] = async f => {
    const scopes = [...f.querySelectorAll('input[name="scope"]:checked')].map(i => i.value);
    const projects = [...f.querySelectorAll('select[name="projects"] option:checked')].map(o => o.value);
    const days = +f.expiry.value; const label = f.label.value.trim();
    if (!label) { TK.err = IT("tokNeedName", "Give the token a name."); refreshSet(); return; }
    if (!scopes.length) { TK.err = IT("tokNeedScope", "Choose at least one permission."); refreshSet(); return; }
    TK.busy = true; TK.err = ""; refreshSet();
    try {
      const j = await api("/v1/api-tokens", { method: "POST", body: { label, scopes, projects, expiresInDays: days || null } });
      TK.made = j.token; await loadTokens(true);
    } catch (e) { TK.err = IT("tokMakeErr", "The token wasn't created: {msg}", { msg: e.message }); }
    finally { TK.busy = false; refreshSet(); }
  };
  ACT["w9p-tok-del"] = async el => {
    if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = IT("tokConfirm", "Confirm revoke"); el.classList.add("danger"); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.textContent = IT("tokRevoke", "Revoke"); el.classList.remove("danger"); } }, 3500); return; }
    try { await api("/v1/api-tokens/" + encodeURIComponent(el.dataset.v), { method: "DELETE" }); toast(IT("tokRevoked", "Token revoked. Apps using it can no longer connect.")); }
    catch (e) { TK.err = IT("tokDelErr", "Couldn't revoke the token: {msg}", { msg: e.message }); }
    await loadTokens(true);
  };
  /* wave 12 (VK-S15): the token sits in a read-only field, not a text node, so the wave-11 redactor (which scrubs text in
     role=status elements) leaves the one-time token readable; without the Clipboard API (plain http) Copy selects the
     field and uses execCommand("copy"), so the real token is copied, never "[redacted]". */
  const tokCopyFallback = () => { const el = $1("#w9pSecret"); if (!el) return; el.value = TK.made || el.value; el.focus(); el.select(); try { el.setSelectionRange(0, el.value.length); } catch (e) { /* */ } let ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* the selection stays for Ctrl+C */ } if (ok) toast(IT("copied", "Copied")); };
  ACT["w9p-tok-copy"] = () => { const v = TK.made || ""; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(() => toast(IT("copied", "Copied")), tokCopyFallback); else tokCopyFallback(); };
  ACT["w9p-tok-done"] = () => { TK.made = null; refreshSet(); };

  /* ======================================================================
     4. LINK PREVIEW CARDS through the sync server
     ====================================================================== */
  const LP_KEY = "w9p-lp-v1", LP_TTL = 7 * 864e5;
  const lpMem = new Map(); const lpPending = new Map();
  const lpCache = () => lsGet(LP_KEY, {}) || {};
  function lpStore(url, v) {
    const c = lpCache(); c[url] = { v, at: Date.now() };
    const keys = Object.keys(c).sort((a, b) => c[b].at - c[a].at); keys.slice(150).forEach(k => delete c[k]); lsSet(LP_KEY, c);
  }
  const safeImg = u => /^https:\/\/[^\s"'<>()]+$/i.test(String(u || ""));
  /** {title, description, image, siteName} for a URL, or null (no server, blocked, not a web page). */
  async function preview(url) {
    url = String(url || ""); if (!/^https?:\/\//i.test(url)) return null;
    if (lpMem.has(url)) return lpMem.get(url);
    const c = lpCache()[url]; if (c && Date.now() - c.at < LP_TTL) { lpMem.set(url, c.v); return c.v; }
    if (lpPending.has(url)) return lpPending.get(url);
    const p = (async () => {
      const srv = await server(); if (!srv) return null;
      try { const v = await api("/v1/link-preview?url=" + encodeURIComponent(url)); const out = { title: String(v.title || "").slice(0, 300), description: String(v.description || "").slice(0, 500), image: safeImg(v.image) ? v.image : "", siteName: String(v.siteName || "").slice(0, 100) }; lpMem.set(url, out); lpStore(url, out); return out; }
      catch (e) { lpMem.set(url, null); return null; }
      finally { lpPending.delete(url); }
    })();
    lpPending.set(url, p); return p;
  }
  W.preview = preview;
  W.previewOn = () => !!srvKnown;
  W.cardNote = () => (srvKnown ? IT("cardNote", "The card shows the page's title, description and picture, fetched by your Trellis Sync server.") : null);
  function fillCard(a, v) {
    if (!v || !a.isConnected) return;
    const tx = a.querySelector(".afe-card-tx"); if (!tx) return;
    const b = tx.querySelector("b"); if (b && v.title) b.textContent = v.title;
    if (v.description && !tx.querySelector(".w9p-lp-d")) { const d = document.createElement("span"); d.className = "w9p-lp-d"; d.textContent = v.description; tx.insertBefore(d, tx.lastElementChild); }
    const host = tx.lastElementChild; if (host && v.siteName && host.classList.contains("muted") && !host.dataset.w9p) { host.dataset.w9p = "1"; host.textContent = v.siteName + " · " + host.textContent; }
    if (v.image && !a.querySelector(".w9p-lp-img")) { const im = document.createElement("img"); im.className = "w9p-lp-img"; im.alt = ""; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; im.src = v.image; im.onerror = () => im.remove(); a.appendChild(im); }
    a.classList.add("w9p-lp");
  }
  function enhanceCards(root) {
    if (!srvKnown) return 0; let n = 0;
    $all(".afe-e-card a.afe-card-a:not([data-w9p-lp])", root || document).forEach(a => {
      const url = a.getAttribute("href") || ""; if (!/^https?:\/\//i.test(url)) return;
      a.dataset.w9pLp = "1"; n++;
      preview(url).then(v => fillCard(a, v));
    });
    return n;
  }
  W.enhanceCards = enhanceCards;
  let cardTimer = null;
  const mo = new MutationObserver(() => { if (cardTimer || !srvKnown) return; cardTimer = setTimeout(() => { cardTimer = null; enhanceCards(); }, 120); });
  try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {}

  /* ======================================================================
     5. UNSPLASH through the sync server (operator key)
     ====================================================================== */
  const UN = { base: null, ok: null, pending: null };
  async function unsplashServer() {
    const srv = await server(); if (!srv) return null;
    if (UN.base === srv.base && UN.ok !== null) return UN.ok ? srv : null;
    if (!UN.pending) UN.pending = (async () => { try { const j = await api("/v1/unsplash"); UN.ok = !!(j && j.available); } catch (e) { UN.ok = false; } UN.base = srv.base; UN.pending = null; try { if (window.W7D && W7D.reUns) W7D.reUns(); } catch (e) {} })();
    await UN.pending; return UN.ok ? srv : null;
  }
  W.unsplashServer = unsplashServer;
  W.unsplashReady = () => { if (UN.ok === null && !UN.pending) unsplashServer(); return !!UN.ok; };
  W.unsplashPing = async dl => { try { if (!/^https:\/\/api\.unsplash\.com\//.test(String(dl || ""))) return false; const srv = await unsplashServer(); if (!srv) return false; await api("/v1/unsplash/download", { method: "POST", body: { url: dl } }); W.pinged = (W.pinged || 0) + 1; return true; } catch (e) { return false; } };

  /* ======================================================================
     6. EXPORT AS PDF
     ====================================================================== */
  const safeName = s => String(s || "page").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "page";
  function deliver(filename, bytes, type) {
    W.lastFile = { filename, size: bytes.length, type, bytes };
    if (W.test.noDownload) return;
    const blob = new Blob([bytes], { type });
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) { Promise.resolve(CAP.downloads.save(new File([blob], filename, { type }))).then(() => toast(IT("saved", "Saved {name}", { name: filename })), () => toast(IT("notSaved", "The file wasn't saved."))); return; }
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast(IT("saved", "Saved {name}", { name: filename })); } catch (e) { toast(IT("notSaved", "The file wasn't saved.")); }
  }
  function pagePdf(id) {
    const A = window.AFP; const p = A && A.get ? A.get(id) : null; if (!p) return null;
    const d = new Date(); const pad = n => String(n).padStart(2, "0");
    return PDF.build(String(p.title || "").trim() || IT("untitled", "Untitled"), p.body || "", { titleOf: pid => { const x = A.get(pid); return x ? A.titleOf(x) : ""; }, date: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` });
  }
  W.pagePdf = pagePdf;
  ACT["w9p-pdf"] = (el, e, c) => {
    const id = (c && c.v) || (el && el.dataset.v); if (typeof closeModal === "function") closeModal();
    const r = pagePdf(id); if (!r) return;
    if (r.bad.length) { W.pdfFallback = (W.pdfFallback || 0) + 1; toast(IT("pdfFallback", "This page has characters the built-in PDF writer can't draw ({chars}), so the print dialog opens instead: choose “Save as PDF” there.", { chars: r.bad.slice(0, 6).join(" ") })); if (ACT["afp-print"]) ACT["afp-print"](el, e, c); return; }
    const A = window.AFP; deliver(safeName(A.titleOf(A.get(id))) + ".pdf", r.bytes, "application/pdf");
  };
  // "Export as PDF" goes into the page's More dialog, before "Print or save as PDF"
  if (ACT["afp-more"]) {
    const o = ACT["afp-more"];
    ACT["afp-more"] = function (el, e, c) {
      const r = o.apply(this, arguments);
      try { const pr = $1('#modalWrap [data-act="afp-print"]'); if (pr && !$1('#modalWrap [data-act="w9p-pdf"]')) { const b = document.createElement("button"); b.type = "button"; b.className = "choice afp-mi"; b.dataset.act = "w9p-pdf"; b.dataset.v = pr.dataset.v; b.innerHTML = `${ic("copy")}<b>${esc(IT("pdf", "Export as PDF"))}</b>`; pr.before(b); } } catch (x) {}
      return r;
    };
  }

  /* ---------- styles ---------- */
  const css = document.createElement("style");
  css.textContent = `.w9p-small{font-size:12px}.w9p-toks{display:flex;flex-direction:column;gap:6px;margin:8px 0}.w9p-tok{display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:8px}.w9p-tok-t{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center}.w9p-tok-t .muted{flex-basis:100%}.w9p-expired{opacity:.6}.w9p-sc{font-size:11px;padding:1px 6px}
  .w9p-tok-form{display:flex;flex-direction:column;gap:8px;margin-top:8px}.w9p-scopes{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:4px}.w9p-made{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.w9p-secret{display:block;width:100%;min-width:16em;box-sizing:border-box;user-select:all;margin-top:4px;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
  .afe-card-a.w9p-lp{align-items:stretch}.w9p-lp-d{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:12.5px;color:var(--fg-2,var(--muted))}.w9p-lp-img{flex:none;width:96px;height:64px;object-fit:cover;border-radius:6px;margin-left:auto}
  @media (max-width:520px){.w9p-lp-img{width:64px;height:48px}.w9p-tok{flex-wrap:wrap}}`;
  document.head.appendChild(css);
  return { PDF };
})();
if (typeof module !== "undefined") module.exports = Wave9Pages;
