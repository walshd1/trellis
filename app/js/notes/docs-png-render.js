/* Docs: Export as PNG, the page drawn on a canvas at 2× (prefix dxr): headings, paragraphs, lists, quotes, code and images
 * laid out on a canvas and saved as a PNG. Lazy: js/notes/docs-png-export.js loads it on the first export (ACT dxr-png,
 * DocsViews.exportPng). Tests: test/r2-affine.smoke.js, test/r3-affine.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const { esc } = DX;
  const W = DocsViews;
  const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  /** The page drawn on a canvas: the title, then each block (headings, paragraphs, lists, quotes, code, pictures, rules). */
  async function exportPng(pid) {
    const p = DX.page(pid); if (!p) return null;
    const holder = document.createElement("div"); holder.style.cssText = "position:fixed;left:-10000px;top:0;width:760px"; holder.className = "md-notes";
    // remote pictures are never fetched for an export (no request leaves for them; a canvas can't use them anyway): held
    // like imported text (js/security/client-hardening.js RTC.holdHTML) and skipped below
    const html = (window.AFE && AFE.renderHTML ? AFE.renderHTML(String(p.body || "")) : esc(p.body || "")).replace(/<(video|audio|source|object|embed|iframe)\b/gi, "<i hidden");
    holder.innerHTML = window.RTC && RTC.holdHTML ? RTC.holdHTML({ ext: 1 }, html) : html.replace(/<img\b/gi, "<i hidden"); document.body.appendChild(holder);
    const cs = getComputedStyle(document.body); const fg = cs.getPropertyValue("--fg").trim() || "#1f1f1f", bg = cs.getPropertyValue("--bg").trim() || "#ffffff", muted = cs.getPropertyValue("--muted").trim() || "#777";
    const W0 = 800, PAD = 40, k = 2; const font = (px, w, fam) => `${w || 400} ${px}px ${fam || "system-ui, -apple-system, 'Segoe UI', sans-serif"}`;
    const ops = []; let y = PAD; const mc = document.createElement("canvas").getContext("2d");
    const text = (str, px, o = {}) => {
      const fam = o.mono ? "ui-monospace, Menlo, Consolas, monospace" : null; mc.font = font(px, o.w, fam); const maxW = W0 - 2 * PAD - (o.indent || 0); const lh = Math.round(px * 1.45);
      String(str).split("\n").forEach(par => { let line = ""; const ws = o.mono ? [par] : par.split(/(\s+)/); ws.forEach(w => { const t = line + w; if (mc.measureText(t).width > maxW && line.trim()) { ops.push({ t: line.trim(), x: PAD + (o.indent || 0), y, px, w: o.w, fam, c: o.c }); y += lh; line = w.trimStart(); } else line = t; }); ops.push({ t: o.mono ? line : line.trim(), x: PAD + (o.indent || 0), y, px, w: o.w, fam, c: o.c }); y += lh; });
    };
    text(DX.titleOf(p), 30, { w: 700 }); y += 10;
    for (const el of [...holder.children]) {
      const tg = el.tagName; const t = (el.innerText || el.textContent || "").trim();
      if (/^H[1-6]$/.test(tg)) { y += 8; text(t, [0, 26, 22, 19, 17, 16, 15][+tg[1]], { w: 650 }); y += 4; }
      else if (tg === "UL" || tg === "OL") [...el.querySelectorAll(":scope > li")].forEach((li, i) => text((tg === "OL" ? (i + 1) + ". " : li.querySelector("input[type=checkbox]") ? (li.querySelector("input").checked ? "☑ " : "☐ ") : "• ") + (li.innerText || "").trim(), 16, { indent: 12 }));
      else if (tg === "BLOCKQUOTE" || el.classList.contains("afe-callout")) { const y0 = y; text(t, 16, { indent: 16, c: muted }); ops.push({ bar: true, x: PAD, y: y0 - 14, h: y - y0 }); }
      else if (tg === "PRE" || el.classList.contains("afe-code")) { const pre = el.tagName === "PRE" ? el : el.querySelector("pre"); const y0 = y; y += 6; text((pre || el).textContent.replace(/\n$/, ""), 14, { mono: true, indent: 12 }); ops.push({ box: true, x: PAD, y: y0 - 6, h: y - y0 + 4 }); y += 6; }
      else if (tg === "HR") { ops.push({ hr: true, y: y + 4 }); y += 18; }
      else {
        for (const img of el.querySelectorAll("img")) { if (!img.getAttribute("src") || (window.RTC && RTC.remote && RTC.remote(img.getAttribute("src")))) continue; const im = await loadImg(img.src); if (im && im.width) { const w = Math.min(W0 - 2 * PAD, im.width), h = Math.round(im.height * w / im.width); ops.push({ img: im, x: PAD, y: y + 4, w, h }); y += h + 12; } } // y is the top of the next line: the picture starts below the line above (was y - 12, over it: round-3 audit fix, FULL-AFFINE B5)
        if (t) { text(t, 16); y += 4; }
      }
    }
    holder.remove(); y += PAD;
    const cv = document.createElement("canvas"); cv.width = W0 * k; cv.height = Math.min(32000, Math.ceil(y * k)); const c = cv.getContext("2d"); c.scale(k, k);
    c.fillStyle = bg; c.fillRect(0, 0, W0, y); c.textBaseline = "alphabetic";
    ops.forEach(o => {
      if (o.img) c.drawImage(o.img, o.x, o.y, o.w, o.h);
      else if (o.bar) { c.fillStyle = muted; c.fillRect(o.x, o.y, 3, o.h); }
      else if (o.box) { c.save(); c.globalAlpha = 0.08; c.fillStyle = fg; c.fillRect(o.x, o.y, W0 - 2 * PAD, o.h); c.restore(); }
      else if (o.hr) { c.fillStyle = muted; c.fillRect(PAD, o.y, W0 - 2 * PAD, 1); }
      else { c.fillStyle = o.c || fg; c.font = font(o.px, o.w, o.fam); c.fillText(o.t, o.x, o.y + o.px); }
    });
    const blob = await new Promise(res => cv.toBlob(res, "image/png")); if (!blob) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer()); DX.deliver(DX.safeName(DX.titleOf(p)) + ".png", bytes, "image/png");
    W.lastPng = { w: cv.width, h: cv.height, size: bytes.length };
    W.lastPngOps = ops.map(o => (o.img ? { img: true, y: o.y, h: o.h } : o.t != null ? { t: o.t, y: o.y, lh: Math.round(o.px * 1.45) } : { y: o.y })); // tests: where each piece was drawn
    return W.lastPng;
  }
  W.exportPng = exportPng;
})();
