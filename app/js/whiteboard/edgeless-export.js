/* Edgeless whiteboards: export (prefix edg) — edgeless-export.js. CONTRACT.md "Edgeless whiteboards"; test EDG-60.
 * Clean-room (AFFiNE behaviour only).
 * The whole board, the selected frame or the selection as PNG (the standalone SVG drawn on a canvas at 2×), SVG (R.toSvg:
 * colours resolved; R.svgSafe: no scripts, no foreignObject, no event attributes, no href except data: pictures) or PDF
 * (TrellisEdgeless.pdf: one page per frame, or one page for the board / selection, each a JPEG with its title as text;
 * js/io/pdf-writer.js's PDF writer only sets text, so frames are rasterised). The board also goes out as a JSON Canvas
 * file (js/io/json-canvas.js, loaded on demand; test IG-57). */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, IT = R.IT;
  const st = () => R.st;
  const fileBase = () => String(AFP.titleOf(R.page()) || "board").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 80) || "board";
  const save = (blob, name) => saveDownload(name, blob, blob.type); // core.js
  /** What to export: "board", "frame" (the selected frame's area) or "sel" (the selected elements). */
  function scope(which) {
    const s = st(); const sel = [...s.sel].map(id => s.els.get(id)).filter(Boolean);
    if (which === "frame") { const f = sel.find(e => e.type === "frame"); if (f) return { box: { x: f.x, y: f.y, w: f.w, h: f.h }, pad: 0, title: f.title || "", frame: f }; }
    if (which === "sel" && sel.length) { const ids = R.withGroups(sel.map(e => e.id)); (R.expandCopy || []).forEach(f => f(ids)); sel.filter(e => e.type === "frame").forEach(f => R.frameContents(f).forEach(x => ids.add(x))); return { ids, pad: 24 }; }
    return { pad: 40 };
  }
  /** An SVG string drawn on a canvas at scale k (the canvas side capped at 8,192 px and its area at 32 Mpx). */
  function raster(svg, box, k) {
    return new Promise((res, rej) => {
      let kk = k; while ((box.w * kk > 8192 || box.h * kk > 8192 || box.w * box.h * kk * kk > 32e6) && kk > 0.05) kk /= 1.5;
      const W = Math.max(1, Math.round(box.w * kk)), H = Math.max(1, Math.round(box.h * kk));
      const img = new Image(); const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      img.onload = () => { try { const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d"); c.drawImage(img, 0, 0, W, H); URL.revokeObjectURL(url); res(cv); } catch (e) { rej(e); } };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("svg")); }; img.src = url;
    });
  }
  const toBlob = (cv, type, q) => new Promise(res => cv.toBlob(res, type, q));
  /** Export the board, the selected frame or the selection as SVG, PNG (2×) or PDF (one page per frame), or the board as a JSON Canvas file, and save it; toasts when the board is empty. @param {"svg"|"png"|"pdf"|"canvas"} fmt @param {"board"|"frame"|"sel"} which */
  async function exportAs(fmt, which) {
    const s = st(); if (!s || !s.els.size) { toast(IT("nothingExport", "The board is empty.")); return; }
    R.endEdit(true); const sc = scope(which); const name = fileBase() + (sc.frame ? " - " + String(sc.frame.title || "frame").slice(0, 40).replace(/[\\/:*?"<>|]+/g, " ") : "");
    try {
      if (fmt === "canvas") { // an open board format (js/io/json-canvas.js); what has no form there is left out and counted
        await lzJS("io/json-canvas"); const o = AFP.jsonCanvas.toCanvas([...s.els.values()], { title: id => { const p = AFP.get(id); return p ? AFP.titleOf(p) : id; } });
        save(new Blob([JSON.stringify(o.canvas, null, "\t")], { type: "application/json" }), name + ".canvas");
        if (o.skipped) toast(LX("jcv.skippedOut", "{n} elements have no JSON Canvas form and were left out.", { n: o.skipped }));
      }
      else if (fmt === "svg") { const o = R.toSvg(sc); save(new Blob([o.svg], { type: "image/svg+xml" }), name + ".svg"); }
      else if (fmt === "png") { const o = R.toSvg(sc); const cv = await raster(o.svg, o.box, 2); save(await toBlob(cv, "image/png"), name + ".png"); }
      else if (fmt === "pdf") {
        const frames = which === "board" ? M.frames([...s.els.values()]) : sc.frame ? [sc.frame] : [];
        const parts = frames.length ? frames.map(f => ({ o: R.toSvg({ box: { x: f.x, y: f.y, w: f.w, h: f.h }, pad: 0 }), title: f.title || "" })) : [{ o: R.toSvg(sc), title: AFP.titleOf(R.page()) }];
        const pages = [];
        for (const pt of parts) {
          const cv = await raster(pt.o.svg, pt.o.box, Math.min(2, 2000 / Math.max(pt.o.box.w, pt.o.box.h)));
          const jpeg = new Uint8Array(await (await toBlob(cv, "image/jpeg", 0.9)).arrayBuffer());
          const k = Math.min(1, 842 / Math.max(pt.o.box.w, pt.o.box.h)) || 1; // A4's long side in points at most
          pages.push({ jpeg, px: cv.width, py: cv.height, w: pt.o.box.w * k, h: pt.o.box.h * k, title: pt.title });
        }
        save(new Blob([M.pdf(pages)], { type: "application/pdf" }), name + ".pdf");
      }
      R.announce(IT("exported", "Exported {f}", { f: fmt.toUpperCase() }));
    } catch (e) { console.error(e); toast(IT("exportFail", "Couldn't export the board.")); }
  }
  R.exportAs = exportAs;
  ACT["edg-export-m"] = el => {
    const r = el.getBoundingClientRect(); const s = st(); const sel = [...s.sel].map(id => s.els.get(id)).filter(Boolean); const fr = sel.some(e => e.type === "frame");
    const items = [[IT("ex.png", "Board as PNG"), "edg-export", "png:board"], [IT("ex.svg", "Board as SVG"), "edg-export", "svg:board"], [IT("ex.pdf", "Board as PDF (a page per frame)"), "edg-export", "pdf:board"], [LX("jcv.menu", "Board as JSON Canvas"), "edg-export", "canvas:board"]];
    if (fr) items.push("-", [IT("ex.fpng", "Selected frame as PNG"), "edg-export", "png:frame"], [IT("ex.fsvg", "Selected frame as SVG"), "edg-export", "svg:frame"], [IT("ex.fpdf", "Selected frame as PDF"), "edg-export", "pdf:frame"]);
    if (sel.length) items.push("-", [IT("ex.spng", "Selection as PNG"), "edg-export", "png:sel"], [IT("ex.ssvg", "Selection as SVG"), "edg-export", "svg:sel"]);
    R.menuAt(r.left, r.bottom + 4, items, IT("export", "Export"));
  };
  ACT["edg-export"] = (el, e, c) => { R.closeMenus(); const [f, w] = String(c.v).split(":"); exportAs(f, w); };
  R.hooks.topbar.push(() => R.btn("edg-export-m", "edgExport", IT("export", "Export"), { extra: ' aria-haspopup="menu"' }));
  R.hooks.menu.push(sel => (sel.length ? [[IT("ex.spng", "Selection as PNG"), "edg-export", "png:sel"]] : []));
})();
