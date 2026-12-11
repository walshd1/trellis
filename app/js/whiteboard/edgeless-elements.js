/* Edgeless whiteboards: elements (prefix edg) — edgeless-elements.js. Text, sticky notes, connectors, pen and
 * highlighter strokes, the eraser and images, on the canvas core of edgeless.js (Edgeless._). CONTRACT.md "Edgeless
 * whiteboards"; tests EDG-1x in test/edgeless.smoke.js. Clean-room (AFFiNE behaviour only).
 * Text is always plain text drawn with SVG <text> (escaped), never HTML. Images are page attachments (page.attachments,
 * the same records and sync as other attachments): only data:image/(png|jpeg|gif|webp) URLs of an attachment, or the
 * blob: URL this device made for a large local file, are ever drawn; anything else shows a placeholder. */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, G = R.G, IT = R.IT, f2 = R.f2;
  const st = () => R.st;
  const D = R.DEF_STYLE;
  Object.assign(D, {
    text: { fs: 20, font: "sans", align: "left", color: "black" },
    sticky: { fill: "yellow", fs: 18, font: "hand", align: "left", color: "black" },
    connector: { stroke: "black", sw: 2, dash: "solid", fs: 14, font: "sans", color: "black" },
    stroke: { stroke: "black", sw: 3 },
    highlighter: { stroke: "yellow", sw: 18, op: 0.4 },
  });
  const sty = e => Object.assign({}, R.defStyle(e.type === "stroke" && e.tool === "highlighter" ? "highlighter" : e.type), e.style || {});

  /* ---------- text ---------- */
  /** Grow a text element to its text: wider up to 600, then wrap; height follows the lines. */
  function fitText(e) {
    const s = sty(e); const paras = String(e.text || "").split("\n");
    const widest = Math.max(20, ...paras.map(t => R.textWidth(t, s.fs, s.font)));
    if (widest + 18 > (e.w || 0) && (e.w || 0) < 600) e.w = Math.min(600, Math.ceil(widest + 18));
    const lines = R.wrap(e.text || "", s.fs, s.font, Math.max(0, (e.w || 40) - 16)).length;
    e.h = Math.ceil(Math.max(1, lines) * s.fs * 1.3 + 16);
  }
  R.types.text = {
    label: () => IT("t.text", "Text"), edit: { field: "text", multi: true, align: "left" }, dropEmpty: true, editFs: e => sty(e).fs,
    render: (e, g, c) => (c.editing === e.id ? "" : `<g${R.rotAttr(g)}>${R.textSvg(e.text, g, sty(e), { valign: "top", resolved: c.resolved })}</g>`),
    onText: fitText, afterEdit: fitText,
    scale(e, nb) { e.x = nb.x; e.y = nb.y; e.w = Math.max(30, nb.w); const s = sty(e); const lines = R.wrap(e.text || "", s.fs, s.font, e.w - 16).length; e.h = Math.ceil(Math.max(1, lines) * s.fs * 1.3 + 16); },
    handles: () => ["w", "e"],
  };
  R.tools.text = {
    key: "T", icon: "edgText", label: () => IT("tText", "Text"), cursor: "text",
    down(p) { R.tools.text.at(p); },
    /** A text element at p: with text, written at once; without, opened for typing. */
    at(p, txt) {
      if (R.ro()) return;
      const e = { id: R.newId(), type: "text", x: p.x, y: p.y - 14, w: 40, h: 40, text: txt || "", style: R.defStyle("text") };
      fitText(e); st().els.set(e.id, e); e.z = R.nextZ(); st().sel = new Set([e.id]); st().tool = "select";
      if (txt) { R.commit("add text"); R.onSelect(); } else { R.renderChrome(); R.draw(); R.startEdit(e.id, { select: false }); }
      R.renderChrome();
    },
  };

  /* ---------- sticky notes ---------- */
  R.types.sticky = {
    label: () => IT("t.sticky", "Sticky note"), edit: { field: "text", multi: true, align: "left" },
    editBox: (e, g) => ({ x: g.x + 6, y: g.y + 6, w: g.w - 12, h: g.h - 12 }),
    render(e, g, c) { const s = sty(e); return `<g${R.rotAttr(g)}><rect x="${f2(g.x)}" y="${f2(g.y)}" width="${f2(g.w)}" height="${f2(g.h)}" rx="4" fill="${R.colour(s.fill, "fill", c.resolved)}"${c.resolved ? ' stroke="rgba(0,0,0,.12)"' : ` filter="url(#${c.st.u}-shadow)"`}/>${c.editing === e.id ? "" : R.textSvg(e.text, g, s, { valign: "top", pad: 14, resolved: c.resolved })}</g>`; },
  };
  const STICKY_COLOURS = ["yellow", "orange", "pink", "purple", "blue", "teal", "green", "grey"];
  R.tools.sticky = R.boxTool({
    name: "sticky", icon: "edgSticky", label: () => IT("tSticky", "Sticky note"), size: [200, 200], edit: true,
    make: b => ({ id: R.newId(), type: "sticky", x: b.x, y: b.y, w: Math.max(80, b.w), h: Math.max(80, b.h), text: "", style: Object.assign(R.defStyle("sticky"), { fill: st().sub.sticky || R.defStyle("sticky").fill }) }),
    sub: () => STICKY_COLOURS.map(c => `<button type="button" class="edg-swatch${(st().sub.sticky || "yellow") === c ? " on" : ""}" data-act="edg-sub" data-v="sticky:${c}" aria-label="${R.IT("c." + c, c)}" aria-pressed="${(st().sub.sticky || "yellow") === c}" style="background:${R.colour(c, "fill")}"></button>`).join(""),
  });

  /* ---------- connectors ---------- */
  /** The two ends of a connector as points with directions, following the elements they are attached to. */
  function ends(e) {
    const geo = st().geo;
    const tgt = end => (end && end.id && geo.has(end.id) && st().els.has(end.id) ? geo.get(end.id) : null);
    const ga = tgt(e.from), gb = tgt(e.to);
    const free = end => ({ x: (end && end.x) || 0, y: (end && end.y) || 0, dx: 0, dy: 0 });
    const centre = (g, end) => (g ? { x: g.x + g.w / 2, y: g.y + g.h / 2 } : free(end));
    const one = (end, g, other) => {
      if (!g) return free(end);
      const a = Array.isArray(end.a) ? end.a : G.autoAnchor(g, other.x, other.y);
      return G.anchorPoint(g, a);
    };
    const A = one(e.from, ga, centre(gb, e.to)), B = one(e.to, gb, centre(ga, e.from));
    return { A, B };
  }
  function routeOf(e) { const { A, B } = ends(e); const mode = e.mode || "elbow"; return { mode, pts: G.route(mode, A, B), A, B }; }
  R.connRoute = routeOf;
  /** The bounding box of a connector's routed line (straight, elbow or curve). */
  const connBox = e => { const r = routeOf(e); const pl = G.routePolyline(r.mode, r.pts); const xs = [], ys = []; for (let i = 0; i < pl.length; i += 2) { xs.push(pl[i]); ys.push(pl[i + 1]); } const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
  /** The box of a connector's label at its position along the line (lp, 0..1), wrapped to at most 320 units wide. */
  function labelBox(e, r) { const s = sty(e); const m = G.routeMid(r.mode, r.pts, e.lp == null ? 0.5 : e.lp); const w = Math.min(320, R.textWidth(e.text || "", s.fs, s.font) + 16); const lines = R.wrap(e.text || "", s.fs, s.font, w - 12).length; const h = lines * s.fs * 1.3 + 8; return { x: m.x - w / 2, y: m.y - h / 2, w, h }; }
  R.types.connector = {
    label: () => IT("t.connector", "Connector"), edit: { field: "text", multi: false, align: "center" }, noHandles: true, noRotate: true, noSnap: true,
    editBox: e => { const r = routeOf(e); const m = G.routeMid(r.mode, r.pts, e.lp == null ? 0.5 : e.lp); return { x: m.x - 90, y: m.y - 16, w: 180, h: 32 }; },
    bbox: e => connBox(e),
    outline: e => { const b = connBox(e); return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]; },
    render(e, g, c) {
      const s = sty(e); const r = routeOf(e); const col = R.colour(s.stroke, "stroke", c.resolved); const sw = s.dash === "none" ? 1 : s.sw;
      let h = `<path d="${G.pathD(r.mode, r.pts)}" fill="none" stroke="${col}" stroke-width="${f2(sw)}"${R.dashArr(s.dash, sw)} stroke-linejoin="round"/>`;
      const head = (kind, tip, from) => { const a = G.arrowHead(kind, tip, from, 8 + sw * 2); return a ? `<path d="${a.d}" fill="${a.closed ? col : "none"}" stroke="${col}" stroke-width="${f2(sw)}" stroke-linejoin="round" stroke-linecap="round"/>` : ""; };
      const n = r.pts.length; h += head(e.ea || "arrow", r.pts[n - 1], r.pts[n - 2]) + head(e.sa || "none", r.pts[0], r.pts[1]);
      if (e.text && c.editing !== e.id) { const b = labelBox(e, r); h += `<rect x="${f2(b.x)}" y="${f2(b.y)}" width="${f2(b.w)}" height="${f2(b.h)}" rx="4" fill="${c.resolved ? R.colour("white", "fill", true) : "var(--edg-bg)"}"/>` + R.textSvg(e.text, b, s, { pad: 6, resolved: c.resolved }); }
      return h;
    },
    hit(e, g, x, y, tol) { const r = routeOf(e); if (G.hitPolyline(G.routePolyline(r.mode, r.pts), x, y, tol + sty(e).sw)) return true; return !!e.text && G.hitShape(Object.assign({ type: "shape", kind: "rect" }, labelBox(e, r)), x, y, tol); },
    move(e, dx, dy) { ["from", "to"].forEach(k => { const end = e[k]; if (end && !end.id) { end.x += dx; end.y += dy; } }); },
    /** Dragging an end of a selected connector re-attaches it. */
    down(e, p) {
      if (!st().sel.has(e.id) || st().sel.size !== 1 || e.locked || R.ro()) return false;
      const r = routeOf(e); const tol = 10 / st().view.s;
      const which = Math.hypot(p.x - r.A.x, p.y - r.A.y) <= tol ? "from" : Math.hypot(p.x - r.B.x, p.y - r.B.y) <= tol ? "to" : null;
      if (!which) return false;
      st().drag = { kind: "tool", tool: "connector", el: e, end: which, orig: new Map([[e.id, R.clone(e)]]) }; return true;
    },
  };
  /** The attach point under p: an element (with the side midpoint anchor when near one) or a free point. */
  function attachAt(p, skip) {
    const id = R.pick(p.x, p.y, { skip, tol: 4 }); const e = id && st().els.get(id);
    if (!e || ["connector", "stroke", "group"].includes(e.type)) return { x: p.x, y: p.y };
    const g = st().geo.get(id); const near = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]].map(a => ({ a, q: G.anchorPoint(g, a) })).sort((u, v) => Math.hypot(u.q.x - p.x, u.q.y - p.y) - Math.hypot(v.q.x - p.x, v.q.y - p.y))[0];
    return Math.hypot(near.q.x - p.x, near.q.y - p.y) * st().view.s <= 14 ? { id, a: near.a, x: near.q.x, y: near.q.y } : { id, a: "auto" };
  }
  R.tools.connector = {
    key: "C", icon: "edgConn", label: () => IT("tConn", "Connector"), cursor: "crosshair",
    sub: () => M.MODES.map(k => R.btn("edg-sub", null, IT("mode." + k, k), { v: "connector:" + k, text: IT("mode." + k, k), on: (st().sub.connector || "elbow") === k, pressed: (st().sub.connector || "elbow") === k })).join(""),
    down(p) {
      const from = attachAt(p); const e = { id: R.newId(), type: "connector", from, to: { x: p.x, y: p.y }, mode: st().sub.connector || "elbow", sa: "none", ea: "arrow", x: p.x, y: p.y, w: 0, h: 0, style: R.defStyle("connector"), z: R.nextZ() };
      st().els.set(e.id, e); st().drag = { kind: "tool", tool: "connector", el: e, end: "to", created: true, start: p };
    },
    move(p) { const d = st().drag; if (!d || !d.el) return; d.el[d.end] = attachAt(p, new Set([d.el.id])); if (!d.el[d.end].id) d.el[d.end] = { x: p.x, y: p.y }; st().hoverAnchor = p; R.drawSoon(); },
    hover(p) { st().hoverAnchor = p; R.drawUI(); },
    up(p, ev, cancel, d) {
      st().hoverAnchor = null; if (!d || !d.el) return;
      if (cancel) { if (d.created) st().els.delete(d.el.id); else if (d.orig) st().els.set(d.el.id, R.clone(d.orig.get(d.el.id))); R.drawSoon(); return; }
      const r = routeOf(d.el); if (d.created && !d.el.to.id && Math.hypot(r.A.x - r.B.x, r.A.y - r.B.y) * st().view.s < 6) { st().els.delete(d.el.id); R.drawSoon(); return; }
      st().sel = new Set([d.el.id]); if (d.created) st().tool = "select";
      R.commit("connector"); R.renderChrome(); R.onSelect();
    },
  };
  // anchor dots on the element under the pointer (connector tool) and the ends of a selected connector
  R.hooks.drawUI.push(() => {
    const s = st(); let h = "";
    if (s.tool === "connector" && s.hoverAnchor) {
      const id = R.pick(s.hoverAnchor.x, s.hoverAnchor.y, { skip: s.drag && s.drag.el ? new Set([s.drag.el.id]) : null }); const e = id && s.els.get(id);
      if (e && !["connector", "stroke", "group"].includes(e.type)) [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]].forEach(a => { const q = G.anchorPoint(s.geo.get(id), a); const sc = R.toScreen(q.x, q.y); h += `<circle class="edg-anchor" cx="${f2(sc.x)}" cy="${f2(sc.y)}" r="5"/>`; });
    }
    if (s.sel.size === 1) { const e = s.els.get([...s.sel][0]); if (e && e.type === "connector" && !e.locked) { const r = routeOf(e); [r.A, r.B].forEach(q => { const sc = R.toScreen(q.x, q.y); h += `<circle class="edg-hd" cx="${f2(sc.x)}" cy="${f2(sc.y)}" r="6"/>`; }); } }
    return h;
  });
  // detach ends whose element is gone (they keep their last point) and keep each connector's box current
  R.hooks.normalize.push(() => {
    const s = st();
    s.els.forEach(e => {
      if (e.type !== "connector") return;
      const r = routeOf(e);
      ["from", "to"].forEach((k, i) => { const end = e[k]; if (end && end.id && !s.els.has(end.id)) { const q = i ? r.B : r.A; e[k] = { x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100 }; } });
      const b = connBox(e); ["x", "y", "w", "h"].forEach(k => { const v = Math.round(b[k] * 100) / 100; if (e[k] !== v) e[k] = v; });
    });
  });
  R.hooks.inspector.push(els => {
    const cs = els.filter(e => e.type === "connector"); if (!cs.length) return "";
    const c = cs[0]; const arrows = M.ARROWS.map(a => [a, IT("arrow." + a, a)]);
    return R.selectBox("mode", c.mode || "elbow", M.MODES.map(m => [m, IT("mode." + m, m)]), IT("connMode", "Line shape")) + R.selectBox("sa", c.sa || "none", arrows, IT("startArrow", "Start arrowhead")) + R.selectBox("ea", c.ea || "arrow", arrows, IT("endArrow", "End arrowhead"));
  });
  Layers.add("act:edg-setsel", (args, inner) => {
    const [el, e, c] = args; const k = el.dataset.k; if (!["mode", "sa", "ea"].includes(k)) return inner([el, e, c]);
    st().sel.forEach(id => { const x = st().els.get(id); if (x && x.type === "connector" && !x.locked) x[k] = el.value; }); R.commit("connector style");
  });

  /* ---------- pen and highlighter ---------- */
  R.types.stroke = {
    label: e => (e.tool === "highlighter" ? IT("t.highlight", "Highlighter stroke") : IT("t.stroke", "Pen stroke")),
    render(e, g, c) {
      const s = sty(e); const pts = e.pts || []; if (!pts.length) return "";
      const k = (e.w0 || 1); void k;
      return `<g${R.rotAttr(g)}><path transform="translate(${f2(g.x)} ${f2(g.y)})" d="${G.smoothPath(pts)}" fill="none" stroke="${R.colour(s.stroke, "stroke", c.resolved)}" stroke-width="${f2(s.sw)}" stroke-linecap="round" stroke-linejoin="round"${s.op != null ? ` opacity="${s.op}"` : ""}/></g>`;
    },
    hit(e, g, x, y, tol) { const [lx, ly] = G.toLocal(g, x, y); return G.hitPolyline(e.pts || [], lx, ly, tol + sty(e).sw / 2); },
    scale(e, nb, ob) {
      const kx = ob.w ? nb.w / ob.w : 1, ky = ob.h ? nb.h / ob.h : 1;
      e.pts = (e.pts || []).map((v, i) => Math.round((i % 2 ? v * ky : v * kx) * 10) / 10);
      e.x = nb.x; e.y = nb.y; e.w = Math.max(1, nb.w); e.h = Math.max(1, nb.h);
    },
  };
  /** The pen (or, with hl, the highlighter) tool: colour and width sub-toolbar, one stroke element per drag, its points kept relative to the stroke's origin. @param {boolean} hl */
  const penTool = hl => ({
    key: hl ? "P" : "P", shift: hl, icon: hl ? "edgHl" : "edgPen", label: () => (hl ? IT("tHl", "Highlighter") : IT("tPen", "Pen")), cursor: "crosshair",
    sub: () => (hl ? ["yellow", "green", "blue", "pink", "orange"] : ["black", "red", "orange", "green", "blue", "purple"]).map(c => { const cur = (st().sub[hl ? "hl" : "pen"]) || (hl ? "yellow" : "black"); return `<button type="button" class="edg-swatch${cur === c ? " on" : ""}" data-act="edg-sub" data-v="${hl ? "hl" : "pen"}:${c}" aria-label="${IT("c." + c, c)}" aria-pressed="${cur === c}" style="background:${R.colour(c, "stroke")}"></button>`; }).join("")
      + [2, 4, 8].map(w => R.btn("edg-sub", null, IT("swN", "{n} px", { n: hl ? w * 5 : w }), { v: (hl ? "hlw:" : "penw:") + w, text: String(hl ? w * 5 : w), on: String(st().sub[hl ? "hlw" : "penw"] || (hl ? 4 : 2)) === String(w) })).join(""),
    down(p) {
      const base = R.defStyle(hl ? "highlighter" : "stroke"); const col = st().sub[hl ? "hl" : "pen"]; const w = +(st().sub[hl ? "hlw" : "penw"] || 0);
      const style = Object.assign({}, base, col ? { stroke: col } : {}, w ? { sw: hl ? w * 5 : w } : {});
      const e = { id: R.newId(), type: "stroke", tool: hl ? "highlighter" : "pen", x: p.x, y: p.y, w: 1, h: 1, pts: [0, 0], style, z: R.nextZ() };
      st().els.set(e.id, e); st().drag = { kind: "tool", tool: hl ? "highlighter" : "pen", el: e, raw: [p.x, p.y] };
    },
    move(p) {
      const d = st().drag; if (!d || !d.el) return; const r = d.raw; const lx = r[r.length - 2], ly = r[r.length - 1];
      if (Math.hypot(p.x - lx, p.y - ly) * st().view.s < 1.5 || r.length >= M.MAX_POINTS * 4) return;
      r.push(p.x, p.y); d.el.pts = r.map((v, i) => v - (i % 2 ? d.el.y : d.el.x)); R.drawSoon();
    },
    up(p, ev, cancel, d) {
      if (!d || !d.el) return; if (cancel) { st().els.delete(d.el.id); R.drawSoon(); return; }
      let pts = G.simplify(d.raw, 0.6 / st().view.s); let eps = 1.2 / st().view.s; while (pts.length > M.MAX_POINTS * 2) { pts = G.simplify(d.raw, eps); eps *= 2; }
      const xs = pts.filter((v, i) => i % 2 === 0), ys = pts.filter((v, i) => i % 2 === 1); const x0 = Math.min(...xs), y0 = Math.min(...ys);
      Object.assign(d.el, { x: Math.round(x0 * 10) / 10, y: Math.round(y0 * 10) / 10, w: Math.max(1, Math.round((Math.max(...xs) - x0) * 10) / 10), h: Math.max(1, Math.round((Math.max(...ys) - y0) * 10) / 10) });
      d.el.pts = pts.map((v, i) => Math.round((v - (i % 2 ? d.el.y : d.el.x)) * 10) / 10);
      R.commit(d.el.tool); // the pen stays the current tool
    },
  });
  R.tools.pen = penTool(false); R.tools.highlighter = penTool(true);

  /* ---------- eraser: removes the strokes and elements it passes over (one undo step) ---------- */
  function erasedBy(a, b) {
    const s = st(); const out = []; const tol = 6 / s.view.s; const L = Math.hypot(b.x - a.x, b.y - a.y); const n = Math.max(1, Math.ceil(L * s.view.s / 4));
    s.els.forEach((e, id) => {
      if (e.locked || !s.geo.has(id) || e.type === "frame" || e.type === "group") return;
      const t = R.types[e.type]; const g = s.geo.get(id);
      for (let i = 0; i <= n; i++) { const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n; if (t && t.hit ? t.hit(e, g, x, y, tol) : G.hitShape(Object.assign({ type: "shape" }, g), x, y, tol)) { out.push(id); break; } }
    });
    return out;
  }
  R.tools.eraser = {
    key: "E", icon: "edgEraser", label: () => IT("tEraser", "Eraser"), cursor: "cell",
    down(p) { st().drag = { kind: "tool", tool: "eraser", last: p, erase: new Set(erasedBy(p, p)), trail: [p] }; R.drawSoon(); },
    move(p) { const d = st().drag; if (!d) return; erasedBy(d.last, p).forEach(id => d.erase.add(id)); d.last = p; d.trail.push(p); if (d.trail.length > 30) d.trail.shift(); R.drawSoon(); },
    up(p, ev, cancel, d) { if (!d) return; if (!cancel && d.erase.size) R.remove([...d.erase], { toast: false }); R.drawSoon(); },
  };
  R.hooks.drawUI.push(() => { const d = st().drag; if (!d || d.tool !== "eraser" || !d.trail) return ""; return `<polyline class="edg-trail" points="${d.trail.map(q => { const s = R.toScreen(q.x, q.y); return f2(s.x) + "," + f2(s.y); }).join(" ")}"/>`; });

  /* ---------- images ---------- */
  const IMG_RE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;
  /** The URL to draw for an image element's attachment, or "" (placeholder). */
  function imgSrc(e) {
    const p = R.page(); const a = p && Array.isArray(p.attachments) ? p.attachments.find(x => x && x.id === e.att) : null; if (!a) return "";
    if (typeof a.data === "string" && a.data.length < 12e6 && IMG_RE.test(a.data)) return a.data;
    const F = window.W7D && W7D.files; const u = a.local === "idb" && F && F.urls ? F.urls.get(a.id) : "";
    return typeof u === "string" && /^blob:/.test(u) ? u : "";
  }
  R.imgSrc = imgSrc;
  R.types.image = {
    label: () => IT("t.image", "Image"), keepRatio: true,
    render(e, g, c) {
      const src = imgSrc(e);
      if (!src) return `<g${R.rotAttr(g)}><rect x="${f2(g.x)}" y="${f2(g.y)}" width="${f2(g.w)}" height="${f2(g.h)}" fill="${R.colour("grey", "fill", c.resolved)}" stroke="${R.colour("grey", "stroke", c.resolved)}" stroke-dasharray="6 4"/>${R.textSvg(IT("imgMissing", "Image not on this device yet"), g, { fs: 14, color: "grey" }, { resolved: c.resolved })}</g>`;
      return `<g${R.rotAttr(g)}><image href="${R.esc(src)}" x="${f2(g.x)}" y="${f2(g.y)}" width="${f2(g.w)}" height="${f2(g.h)}" preserveAspectRatio="none"/></g>`;
    },
  };
  R.esc = esc;
  /** A picture file as a data URL no larger than 2,048 px on its longest side (PNG, or JPEG when that is smaller than
   * 1.5 MB as PNG would not be). SVG files are refused (they can carry scripts). */
  async function shrink(file) {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 40 * 1024 * 1024) throw new Error("type");
    const bmp = await createImageBitmap(file); const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(bmp, 0, 0, w, h);
    let data = cv.toDataURL(file.type === "image/jpeg" ? "image/jpeg" : "image/png", 0.88);
    if (data.length > 2e6) data = cv.toDataURL("image/jpeg", 0.85);
    return { data, w, h };
  }
  /** Insert image files at world point p (side by side), each one a page attachment and an image element. */
  R.insertImages = async (files, p) => {
    if (R.ro()) return; const made = []; const atts = [];
    for (const f of [...files].slice(0, 12)) {
      try {
        const r = await shrink(f); const att = { id: R.newId(), name: String(f.name || "image").slice(0, 200), size: Math.round(r.data.length * 0.75), type: r.data.slice(5, r.data.indexOf(";")), data: r.data, addedAt: Date.now() };
        atts.push(att); const k = Math.min(1, 480 / Math.max(r.w, r.h));
        made.push({ id: R.newId(), type: "image", att: att.id, alt: att.name, x: 0, y: 0, w: Math.round(r.w * k), h: Math.round(r.h * k) });
      } catch (e) { toast(IT("imgBad", "That file isn't a PNG, JPEG, GIF or WebP picture.")); }
    }
    if (!st() || !made.length) return;
    let x = p.x - made.reduce((t, e) => t + e.w + 20, -20) / 2; made.forEach(e => { e.x = Math.round(x); e.y = Math.round(p.y - e.h / 2); x += e.w + 20; });
    const pg = R.page(); st().pagePatch = { attachments: (Array.isArray(pg.attachments) ? pg.attachments : []).concat(atts) };
    R.add(made, { label: "image" });
  };
  R.tools.image = { icon: "edgImage", label: () => IT("tImage", "Image"), action: true };
  ACT["edg-image"] = () => { const s = st(); if (!s || R.ro()) return; const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/png,image/jpeg,image/gif,image/webp"; inp.multiple = true; inp.onchange = () => { if (inp.files && inp.files.length) R.insertImages(inp.files, R.viewCentre()); }; inp.click(); };

  /* AI pictures (gap G7, FULL-AFFINE 124 and 126): the board menu's "Generate image…" (a prompt, started from the selected
     sticky notes' and texts' words) and, with one picture selected, "Restyle with AI…" (Insert beside it, or Replace it in
     place: one Undo step). The dialog is AFA.imageDialog (js/ai/ai-writer.js, the "ai" Lazy group); the items are hidden
     until it has loaded, while AI is off or the endpoint makes no pictures. The result is a page attachment, as an inserted
     picture is. */
  const aiImg = () => (window.AFA && AFA.imgAvail ? AFA.imgAvail() : null);
  R.hooks.menu.push(sel => (R.ro() || !aiImg() ? [] : [[LX("aimg.generate"), "edg-aimg", "gen"]].concat(sel.length === 1 && sel[0].type === "image" && imgSrc(sel[0]) ? [[LX("aimg.restyle"), "edg-aimg", "re"]] : [])));
  /** Put an AI picture on the board: beside the view's centre, or in place of image element old (its width kept). */
  async function placeAi(blob, old) {
    const f = new File([blob], "ai-image.png", { type: blob.type || "image/png" });
    if (!old) return R.insertImages([f], R.viewCentre());
    const s = st(); const e = s && s.els.get(old.id); if (!e || R.ro()) return;
    const r = await shrink(f); const att = { id: R.newId(), name: "ai-image.png", size: Math.round(r.data.length * 0.75), type: r.data.slice(5, r.data.indexOf(";")), data: r.data, addedAt: Date.now() };
    const pg = R.page(); s.pagePatch = { attachments: (Array.isArray(pg.attachments) ? pg.attachments : []).concat([att]) };
    Object.assign(e, { att: att.id, alt: att.name, h: Math.max(1, Math.round(e.w * r.h / r.w)) });
    R.commit("image");
  }
  ACT["edg-aimg"] = (el, ev, c) => {
    R.closeMenus(); const s = st(); if (!s || R.ro()) return;
    const sel = [...s.sel].map(id => s.els.get(id)).filter(Boolean);
    const img = c.v === "re" && sel.length === 1 && sel[0].type === "image" ? sel[0] : null;
    const words = sel.filter(x => x.type === "sticky" || x.type === "text").map(x => String(x.text || "").trim()).filter(Boolean).join("\n");
    Lazy.use("ai", () => AFA.imageDialog(img ? { mode: "restyle", src: imgSrc(img), insert: b => placeAi(b), replace: b => placeAi(b, img) } : { mode: "generate", prompt: words, insert: b => placeAi(b) }));
  };

  R.toolbar.push("connector", "pen", "highlighter", "eraser", "text", "sticky", "image");
  // the image tool is an action (a file picker), not a mode
  Layers.add("edg:setTool", (args, inner) => (args[0] === "image" ? ACT["edg-image"]() : inner([args[0]])));
  Layers.add("act:edg-tool", (args, inner) => { const [el, e, c] = args; return c.v === "image" ? ACT["edg-image"]() : inner([el, e, c]); });
  Layers.add("act:edg-sub", (args, inner) => { const [el, e, c] = args; const [k, v] = String(c.v).split(":"); if (["penw", "hlw"].includes(k)) { st().sub[k] = v; R.renderChrome(); return; } inner([el, e, c]); });

  addStyle(`.edg-anchor{fill:var(--surface);stroke:var(--edg-ui);stroke-width:2}.edg-trail{fill:none;stroke:color-mix(in srgb,var(--fg) 35%,transparent);stroke-width:8;stroke-linecap:round;stroke-linejoin:round}`);
})();
