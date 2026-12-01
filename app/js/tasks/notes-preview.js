/* Notes preview: pipe tables, attachment images (w6u).
 * Loads at start-up (an index.html script).
 * Registers: MD_LAYERS.
 * Tests: wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const W = W6U;

  /* ======================================================================
     11. NOTES PREVIEW: PIPE TABLES AND ATTACHMENT IMAGES (Vikunja VK-T04 / SP notes)
     ====================================================================== */
  const IMG_RE = /!\[([^\]\n]*)\]\((attachment:[A-Za-z0-9_-]+|https:\/\/[^\s)]+)\)/g;
  const safeSrc = s => /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i.test(s) || /^blob:/i.test(s) || /^https:\/\/[^\s"'<>]+$/i.test(s);
  /** An image in the notes preview: an attachment: source resolved to its data, unsafe or missing sources shown as a "missing image" label. */
  function imgTag(alt, src) {
    let real = src;
    if (src.startsWith("attachment:")) { const id = src.slice(11); real = window.W5BRich && W5BRich.attData ? W5BRich.attData(id) : ""; }
    if (!real || !safeSrc(real)) return `<span class="w6u-img-missing">${esc(alt || IT("imgMissing", "Image not available"))}</span>`;
    return `<img class="w6u-nimg" src="${esc(real)}" alt="${esc(alt)}" loading="lazy">`;
  }
  /** Inline Markdown with images rendered through imgTag (mdInline for the rest, else escaped). */
  const inl = s => { s = String(s || ""); let out = "", last = 0; s.replace(IMG_RE, (m, alt, src, i) => { out += (typeof mdInline === "function" ? mdInline(s.slice(last, i)) : esc(s.slice(last, i))) + imgTag(alt, src); last = i + m.length; return m; }); return out + (typeof mdInline === "function" ? mdInline(s.slice(last)) : esc(s.slice(last))); };
  /** A pipe table as HTML (header alignment kept), cells through inl, in a scroll wrapper. */
  const tableHTML = tb => `<div class="w6u-tblwrap"><table class="w6u-tbl"><thead><tr>${tb.head.map((c, i) => `<th${tb.align && tb.align[i] ? ` style="text-align:${tb.align[i]}"` : ""}>${inl(c)}</th>`).join("")}</tr></thead><tbody>${tb.rows.map(r => `<tr>${tb.head.map((_, i) => `<td${tb.align && tb.align[i] ? ` style="text-align:${tb.align[i]}"` : ""}>${inl(r[i] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  /** MD_LAYERS layer: pipe tables and attachment images taken out as blocks, the rest rendered by the inner layers, then put back. */
  function previewHTML(orig, src) {
    let text = String(src || ""); const parts = [];
    const tok = h => { parts.push(h); return `W6UBLK${parts.length - 1}X`; };
    if (text.includes("|") && typeof W5B !== "undefined" && W5B.splitTables) {
      const segs = W5B.splitTables(text); if (segs.some(s => s.table)) text = segs.map(s => (s.table ? "\n\n" + tok(tableHTML(s.table)) + "\n\n" : s.text)).join("\n");
    }
    if (text.includes("![")) {
      const lines = text.split("\n"); let fence = false;
      text = lines.map(l => { if (/^\s*```/.test(l)) { fence = !fence; return l; } return fence ? l : l.replace(IMG_RE, (m, alt, s) => tok(imgTag(alt, s))); }).join("\n");
    }
    let html = orig(text);
    if (parts.length) html = String(html).replace(/<p>\s*W6UBLK(\d+)X\s*<\/p>/g, (m, i) => parts[+i] || "").replace(/W6UBLK(\d+)X/g, (m, i) => parts[+i] || "");
    return html;
  }
  W.previewHTML = src => previewHTML(s => notesMarkdownHTML(s), src);
  MD_LAYERS.push((src, inner) => {
    try { if (typeof src === "string" && (src.includes("|") || src.includes("!["))) return previewHTML(inner, src); } catch (e) { console.error(e); }
    return inner(src);
  });

  addStyle(`
  .w6u-tblwrap{overflow-x:auto;max-width:100%;margin:6px 0}
  .w6u-tbl{border-collapse:collapse;font-size:13px} .w6u-tbl th,.w6u-tbl td{border:1px solid var(--line);padding:4px 8px;vertical-align:top} .w6u-tbl th{background:var(--surface-2);text-align:start}
  .w6u-nimg{max-width:100%;height:auto;border-radius:6px;vertical-align:middle} .w6u-tbl .w6u-nimg{max-width:180px}
  .w6u-img-missing{color:var(--muted);font-style:italic}
  `);
})();
