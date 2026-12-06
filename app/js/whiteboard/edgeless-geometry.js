/* Edgeless whiteboards, geometry, colours and text (prefix edg) — edgeless-geometry.js: an element's resolved geometry
 * (resolve / geoOf / bboxOf), rotation and dash attributes, theme colours, and SVG text measuring and wrapping.
 * Split out of js/whiteboard/edgeless.js (the canvas core) for maintainability; loads lazily with it (lazy, loaded by
 * js/whiteboard/whiteboard.js Lazy.group("whiteboard"), right after edgeless.js, in the order geometry, render, inspector,
 * input). It takes what it uses from the core's shared object Edgeless._ (R) when it runs — names of files after it at
 * call time (R.x) — and puts what the core and the later files call on R. No globals of its own.
 * CONTRACT.md "Edgeless whiteboards". Tests: test/edgeless.smoke.js (EDG-xx), test/edgeless-*.smoke.js, test/edgeless-split.test.js. */
"use strict";
(() => {
  const R = Edgeless._;
  const { G, M, f2, hook } = R;

  /* ======================================================================
     3. GEOMETRY, COLOURS, TEXT
     ====================================================================== */
  /** Resolved geometry of every visible element (mind-map nodes get their layout in a resolve hook). */
  function resolve() {
    const geo = new Map();
    R.st.els.forEach((e, id) => { if (e.type !== "mmnode") geo.set(id, { x: e.x || 0, y: e.y || 0, w: e.w || 0, h: e.h || 0, r: e.r || 0 }); });
    hook("resolve", geo);
    return geo;
  }
  const geoOf = id => R.st.geo.get(id) || null;
  /** An element's bounding box (its type's own, else from its geometry), or null. */
  function bboxOf(id) { const e = R.st.els.get(id), g = geoOf(id); if (!e || !g) return null; const t = R.types[e.type]; return t && t.bbox ? t.bbox(e, g) : G.bbox(g); }
  /** A colour value for SVG: palette names through the theme's CSS variables (fill: the soft tint), hex as is. */
  function colour(v, role, resolved) {
    if (!v || v === "none") return "none";
    if (/^#[0-9a-fA-F]{3,6}$/.test(v)) return v;
    if (!M.PALETTE.includes(v)) return "none";
    const name = `--edg-${role === "fill" ? "f" : "s"}-${v}`;
    if (resolved) return (getComputedStyle(R.st.host).getPropertyValue(name) || "").trim() || "#888";
    return `var(${name})`;
  }
  const FONTS = { sans: "Inter, system-ui, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "'JetBrains Mono', ui-monospace, monospace", hand: "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive" };
  let mctx = null; const wcache = new Map();
  /** Lines of text wrapped to maxW at font size fs (canvas measureText; cached). */
  function wrap(text, fs, font, maxW) {
    const key = fs + "|" + font + "|" + Math.round(maxW) + "|" + text; const hit = wcache.get(key); if (hit) return hit;
    if (!mctx) mctx = document.createElement("canvas").getContext("2d");
    mctx.font = `${fs}px ${FONTS[font] || FONTS.sans}`;
    const out = [];
    for (const para of String(text || "").split("\n")) {
      if (maxW <= 0) { out.push(para); continue; }
      let line = "";
      for (const word of para.split(/(\s+)/)) {
        const t = line + word;
        if (!line || mctx.measureText(t).width <= maxW) { line = t; continue; }
        out.push(line.trimEnd()); line = word.trimStart();
        while (line && mctx.measureText(line).width > maxW && line.length > 1) { let i = line.length - 1; while (i > 1 && mctx.measureText(line.slice(0, i)).width > maxW) i--; out.push(line.slice(0, i)); line = line.slice(i); }
      }
      out.push(line);
    }
    if (wcache.size > 4000) wcache.clear();
    wcache.set(key, out); return out;
  }
  /** The width of text in a font at a size, measured on a canvas. */
  const textWidth = (s, fs, font) => { if (!mctx) mctx = document.createElement("canvas").getContext("2d"); mctx.font = `${fs}px ${FONTS[font] || FONTS.sans}`; return mctx.measureText(s).width; };
  /** SVG <text> for plain text inside box b: wrapped, aligned, vertically centred (valign "middle") or from the top. */
  function textSvg(text, b, style, o = {}) {
    if (!text) return "";
    const fs = (style && style.fs) || o.fs || 18, font = (style && style.font) || "sans", align = (style && style.align) || o.align || "center";
    const pad = o.pad == null ? 8 : o.pad; const lines = wrap(text, fs, font, Math.max(0, b.w - 2 * pad)).slice(0, 400);
    const lh = fs * 1.3; const total = lines.length * lh;
    const y0 = o.valign === "top" ? b.y + pad + fs * 0.95 : b.y + b.h / 2 - total / 2 + fs * 0.95;
    const x = align === "left" ? b.x + pad : align === "right" ? b.x + b.w - pad : b.x + b.w / 2;
    const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
    const fill = colour((style && style.color) || o.color || "black", "stroke", o.resolved);
    return `<text x="${f2(x)}" y="${f2(y0)}" font-size="${fs}" font-family="${esc(FONTS[font] || FONTS.sans)}" text-anchor="${anchor}" fill="${fill}"${o.weight ? ` font-weight="${o.weight}"` : ""}>${lines.map((l, i) => `<tspan x="${f2(x)}" dy="${i ? f2(lh) : 0}">${esc(l) || " "}</tspan>`).join("")}</text>`;
  }
  /** The stroke-dasharray attribute for a dash style (dash, dot) at a stroke width ("" for solid). */
  const dashArr = (d, sw) => (d === "dash" ? ` stroke-dasharray="${f2(sw * 4)} ${f2(sw * 3)}"` : d === "dot" ? ` stroke-dasharray="${f2(Math.max(1, sw * 0.5))} ${f2(sw * 2.5)}" stroke-linecap="round"` : "");
  const rotAttr = g => (g.r ? ` transform="rotate(${f2(g.r)} ${f2(g.x + g.w / 2)} ${f2(g.y + g.h / 2)})"` : "");

  Object.assign(R, { FONTS, box: bboxOf, colour, dashArr, geo: geoOf, resolve, rotAttr, textSvg, textWidth, wrap });
})();
