/* Edgeless whiteboards, drawing (prefix edg) — edgeless-render.js: the core shape type, the board's draw loop (draw,
 * drawSoon), the selection and handle layer (drawUI, handlesFor), and the minimap.
 * Split out of js/whiteboard/edgeless.js (the canvas core) for maintainability; loads lazily with it (lazy, loaded by
 * js/whiteboard/whiteboard.js Lazy.group("whiteboard"), right after edgeless.js, in the order geometry, render, inspector,
 * input). It takes what it uses from the core's shared object Edgeless._ (R) when it runs — names of files after it at
 * call time (R.x) — and puts what the core and the later files call on R. No globals of its own.
 * CONTRACT.md "Edgeless whiteboards". Tests: test/edgeless.smoke.js (EDG-xx), test/edgeless-*.smoke.js, test/edgeless-split.test.js. */
"use strict";
(() => {
  const R = Edgeless._;
  const { $q, G, IT, M, NS, box: bboxOf, colour, contentBox, dashArr, f2, geo: geoOf, hook, lsGet, lsSet, resolve, ro, rotAttr, setView, textSvg, toScreen, vh, vw } = R;

  /* ======================================================================
     4. ELEMENT TYPES (core: shapes; the rest in edgeless-elements.js and later files)
     ====================================================================== */
  const DEF_STYLE = { shape: { fill: "white", stroke: "black", sw: 2, dash: "solid", fs: 18, font: "sans", align: "center", color: "black" } };
  R.DEF_STYLE = DEF_STYLE;
  R.defStyle = type => Object.assign({}, DEF_STYLE[type] || {}, (lsGet("edg-style-v1", {}) || {})[type] || {});
  R.rememberStyle = (type, style) => { const all = lsGet("edg-style-v1", {}) || {}; all[type] = Object.assign({}, all[type] || {}, style); lsSet("edg-style-v1", all); };
  /** The SVG element (without its closing) of a shape kind in box b: rectangle, rounded, ellipse, triangle, diamond and the rest. */
  function shapePath(kind, b) {
    if (kind === "ellipse") return `<ellipse cx="${f2(b.x + b.w / 2)}" cy="${f2(b.y + b.h / 2)}" rx="${f2(b.w / 2)}" ry="${f2(b.h / 2)}"`;
    if (kind === "triangle" || kind === "diamond") return `<polygon points="${G.outline(kind, b.w, b.h).map(([x, y]) => f2(b.x + x) + "," + f2(b.y + y)).join(" ")}"`;
    const rx = kind === "rounded" ? Math.min(b.w, b.h) * 0.18 : 0;
    return `<rect x="${f2(b.x)}" y="${f2(b.y)}" width="${f2(b.w)}" height="${f2(b.h)}"${rx ? ` rx="${f2(rx)}"` : ""}`;
  }
  R.shapePath = shapePath;
  R.types.shape = {
    label: () => IT("t.shape", "Shape"), edit: { field: "text", multi: true },
    render(e, g, c) {
      const s = Object.assign({}, DEF_STYLE.shape, e.style || {}); const sw = s.dash === "none" ? 0 : s.sw;
      return `<g${rotAttr(g)}>${shapePath(e.kind || "rect", g)} fill="${colour(s.fill, "fill", c.resolved)}" stroke="${sw ? colour(s.stroke, "stroke", c.resolved) : "none"}" stroke-width="${f2(sw)}"${dashArr(s.dash, sw)}${s.op != null ? ` opacity="${s.op}"` : ""} stroke-linejoin="round"/>${c.editing === e.id ? "" : textSvg(e.text, g, s, { resolved: c.resolved })}</g>`;
    },
    hit: (e, g, x, y, tol) => G.hitShape(Object.assign({ type: "shape", kind: e.kind }, g), x, y, tol),
  };
  const typeLabel = e => { const t = R.types[e.type]; return t && t.label ? t.label(e) : e.type; };
  R.typeLabel = typeLabel;
  const movable = e => !e.locked && e.type !== "mmnode";

  /* ======================================================================
     5. DRAWING
     ====================================================================== */
  let drawQ = false;
  const drawSoon = () => { if (drawQ || !R.st) return; drawQ = true; requestAnimationFrame(() => { drawQ = false; if (R.st) draw(); }); };
  /** Re-render: element markup compared per element; DOM order rebuilt only when the drawing order changed. */
  function draw() {
    if (!R.st) return;
    const t0 = performance.now();
    R.st.geo = resolve();
    const ctx = { editing: R.st.edit ? R.st.edit.id : null, resolved: false, st: R.st };
    const list = M.sortByZ([...R.st.els.values()]).filter(e => R.st.geo.has(e.id));
    const seen = new Set(), hseen = new Set(); let orderChanged = false; const ids = [];
    for (const e of list) {
      const t = R.types[e.type]; if (!t) continue; const g = R.st.geo.get(e.id);
      let svg = ""; try { svg = t.render(e, g, ctx) || ""; } catch (x) { console.error(x); }
      let n = R.st.nodes.get(e.id);
      if (!n) { n = { g: document.createElementNS(NS, "g"), sig: null }; n.g.dataset.id = e.id; R.st.nodes.set(e.id, n); orderChanged = true; }
      if (n.sig !== svg) { n.g.innerHTML = svg; n.sig = svg; }
      n.g.classList.toggle("edg-erasing", !!(R.st.drag && R.st.drag.erase && R.st.drag.erase.has(e.id)));
      seen.add(e.id); ids.push(e.id);
      if (t.html) {
        let h = ""; try { h = t.html(e, g, ctx) || ""; } catch (x) { console.error(x); }
        let hn = R.st.hnodes.get(e.id);
        if (!hn) { hn = { el: document.createElement("div"), sig: null }; hn.el.dataset.id = e.id; R.st.hnodes.set(e.id, hn); R.st.html.appendChild(hn.el); }
        if (hn.sig !== h && !(R.st.edit && R.st.edit.id === e.id && R.st.edit.html)) { hn.el.innerHTML = h; hn.sig = h; }
        hn.el.className = "edg-h"; hn.el.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;${g.r ? `transform:rotate(${g.r}deg);` : ""}`;
        hseen.add(e.id);
      }
    }
    R.st.nodes.forEach((n, id) => { if (!seen.has(id)) { n.g.remove(); R.st.nodes.delete(id); orderChanged = true; } });
    R.st.hnodes.forEach((n, id) => { if (!hseen.has(id) && !(R.st.edit && R.st.edit.id === id)) { n.el.remove(); R.st.hnodes.delete(id); } });
    const sig = ids.join(",");
    if (orderChanged || sig !== R.st.orderSig) { const frag = document.createDocumentFragment(); ids.forEach(id => frag.appendChild(R.st.nodes.get(id).g)); R.st.layer.appendChild(frag); R.st.orderSig = sig; }
    drawUI(); miniSoon(); hook("afterDraw");
    R.lastDrawMs = performance.now() - t0;
  }
  const HANDLE = () => (R.st.coarse ? 12 : 6);
  /** Screen-space overlay: selection outlines, handles, marquee, guides, plugin extras. */
  function drawUI() {
    if (!R.st) return;
    let h = "";
    const ids = [...R.st.sel].filter(id => R.st.els.has(id) && R.st.geo.has(id));
    const poly = id => { const g = geoOf(id); const e = R.st.els.get(id); const t = R.types[e.type]; if (t && t.outline) return t.outline(e, g).map(([x, y]) => toScreen(x, y)); return G.corners(g).map(([x, y]) => toScreen(x, y)); };
    ids.forEach(id => { const pts = poly(id); h += `<polygon class="edg-sel${R.st.els.get(id).locked ? " edg-sel-lock" : ""}" points="${pts.map(p => f2(p.x) + "," + f2(p.y)).join(" ")}"/>`; });
    const hd = handlesFor(ids);
    if (hd) {
      const r = HANDLE();
      if (hd.box) h += `<rect class="edg-selbox" x="${f2(hd.box.x)}" y="${f2(hd.box.y)}" width="${f2(hd.box.w)}" height="${f2(hd.box.h)}"/>`;
      hd.handles.forEach(k => { h += k.k === "rot" ? `<circle class="edg-hd edg-rot" cx="${f2(k.x)}" cy="${f2(k.y)}" r="${r}"/>` : `<rect class="edg-hd" x="${f2(k.x - r / 1.4)}" y="${f2(k.y - r / 1.4)}" width="${f2(r * 1.43)}" height="${f2(r * 1.43)}" rx="2"/>`; });
    }
    if (R.st.marquee) { const a = toScreen(R.st.marquee.x, R.st.marquee.y), b = toScreen(R.st.marquee.x + R.st.marquee.w, R.st.marquee.y + R.st.marquee.h); h += `<rect class="edg-marq" x="${f2(Math.min(a.x, b.x))}" y="${f2(Math.min(a.y, b.y))}" width="${f2(Math.abs(b.x - a.x))}" height="${f2(Math.abs(b.y - a.y))}"/>`; }
    R.st.guides.forEach(gd => { const a = toScreen(gd.x1, gd.y1), b = toScreen(gd.x2, gd.y2); h += `<line class="edg-guide" x1="${f2(a.x)}" y1="${f2(a.y)}" x2="${f2(b.x)}" y2="${f2(b.y)}"/>`; });
    hook("drawUI").forEach(x => { if (x) h += x; });
    R.st.ui.innerHTML = h;
    if (R.st.edit && R.st.edit.place) R.st.edit.place();
  }
  /** Resize / rotate handles in screen space for the selection: one element (rotated with it) or the selection's box. */
  function handlesFor(ids) {
    if (!ids.length || ro() || R.st.drag && R.st.drag.kind !== "resize" && R.st.drag.kind !== "rotate") return null;
    const els = ids.map(id => R.st.els.get(id));
    if (els.some(e => e.locked)) return null;
    if (ids.length === 1) {
      const e = els[0], g = geoOf(e.id), t = R.types[e.type];
      if (t && t.noHandles) return null;
      const cs = G.corners(g); const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const pts = { nw: cs[0], ne: cs[1], se: cs[2], sw: cs[3], n: mid(cs[0], cs[1]), e: mid(cs[1], cs[2]), s: mid(cs[2], cs[3]), w: mid(cs[3], cs[0]) };
      const keys = t && t.handles ? t.handles(e) : ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
      const out = keys.map(k => { const p = toScreen(pts[k][0], pts[k][1]); return { k, x: p.x, y: p.y }; });
      if (!(t && t.noRotate)) { const n = toScreen(pts.n[0], pts.n[1]), c = toScreen(g.x + g.w / 2, g.y + g.h / 2); const L = Math.hypot(n.x - c.x, n.y - c.y) || 1; out.push({ k: "rot", x: n.x + ((n.x - c.x) / L) * 22, y: n.y + ((n.y - c.y) / L) * 22 }); }
      return { handles: out };
    }
    const b = contentBox(ids); if (!b) return null;
    const a = toScreen(b.x, b.y), z = toScreen(b.x + b.w, b.y + b.h); const box = { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y };
    return { box, handles: [["nw", a.x, a.y], ["ne", z.x, a.y], ["se", z.x, z.y], ["sw", a.x, z.y]].map(([k, x, y]) => ({ k, x, y })) };
  }

  /* ---------- minimap ---------- */
  let miniQ = false;
  const miniSoon = () => { if (miniQ || !R.st || !R.st.mini) return; miniQ = true; setTimeout(() => { miniQ = false; drawMini(); }, 60); };
  /** Draw the minimap (every element as a box, and the view's rectangle); hidden while off or the board is empty. */
  function drawMini() {
    if (!R.st) return; const cv = $q(".edg-mini", R.st.host); cv.hidden = !R.st.mini || R.st.els.size === 0; if (cv.hidden) return;
    const c = cv.getContext("2d"); const W = cv.width, H = cv.height; c.clearRect(0, 0, W, H);
    const vwb = { x: -R.st.view.tx / R.st.view.s, y: -R.st.view.ty / R.st.view.s, w: vw() / R.st.view.s, h: vh() / R.st.view.s };
    const all = G.union([contentBox() || vwb, vwb]); const k = Math.min(W / all.w, H / all.h) * 0.92; const ox = (W - all.w * k) / 2 - all.x * k, oy = (H - all.h * k) / 2 - all.y * k;
    R.st.miniMap = { k, ox, oy };
    const css = getComputedStyle(R.st.host); c.fillStyle = css.getPropertyValue("--edg-mini-el").trim() || "#999";
    R.st.els.forEach((e, id) => { const b = bboxOf(id); if (b) c.fillRect(b.x * k + ox, b.y * k + oy, Math.max(1, b.w * k), Math.max(1, b.h * k)); });
    c.strokeStyle = css.getPropertyValue("--accent").trim() || "#2c6a55"; c.lineWidth = 1.5; c.strokeRect(vwb.x * k + ox, vwb.y * k + oy, vwb.w * k, vwb.h * k);
  }
  /** A click on the minimap: centre the view on that point. */
  function miniGo(ev) {
    const m = R.st.miniMap; if (!m) return; const r = ev.currentTarget.getBoundingClientRect();
    const wx = (ev.clientX - r.left - m.ox) / m.k, wy = (ev.clientY - r.top - m.oy) / m.k;
    setView({ s: R.st.view.s, tx: vw() / 2 - wx * R.st.view.s, ty: vh() / 2 - wy * R.st.view.s });
  }

  Object.assign(R, { HANDLE, draw, drawMini, drawSoon, drawUI, handlesFor, miniGo, miniSoon, movable, typeLabel });
})();
