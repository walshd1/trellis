/* Edgeless whiteboards, canvas core (prefix edg) — edgeless.js. CONTRACT.md "Edgeless whiteboards"; tests:
 * test/edgeless.smoke.js (EDG-xx), test/edgeless-model.test.js, test/edgeless-geom.test.js.
 * Clean-room: AFFiNE's edgeless mode was studied for its behaviour only (public docs, UI strings, the auditor's specs in
 * docs/benchmarks/FULL-AFFINE.md); none of its code (blocksuite, the editor) is used.
 * Module notes (the rest of this comment, moved for the start-up weight): CONTRACT.md, whiteboard chapter, "Module notes kept out of start-up files". */
"use strict";
(() => {
  const M = TrellisEdgeless, G = TrellisEdgelessGeom;
  const IT = LXP("edg.");
  const $q = $; // core.js
  const NS = "http://www.w3.org/2000/svg";
  const J = o => JSON.stringify(o);
  const f2 = G.f2; // a number with at most 2 decimals, as SVG text (lib/edgeless-geom.js)
  const MIN_S = 0.1, MAX_S = 64; // 10 % – 6,400 %
  const lsGet = lsGetJSON; // core.js
  const lsSet = lsSetJSON; // core.js (null removes the key)

  Object.assign(ICONS, {
    edgSelect: '<path d="M5 3l14 8-6 2-3 6z"/>', edgHand: '<path d="M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5a1.5 1.5 0 0 1 3 0v8c0 4-2.5 7-6 7-2.5 0-4-1.2-5.5-3.5L4 13.2a1.5 1.5 0 0 1 2.4-1.8L8 13"/>',
    edgShape: '<rect x="3" y="3" width="10" height="10" rx="1"/><circle cx="16" cy="16" r="5"/>', edgConn: '<path d="M4 20 20 4M14 4h6v6"/>',
    edgPen: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>', edgHl: '<path d="M9 15l-3 3h5zM9 15l8-8 3 3-8 8"/><path d="M4 21h16"/>',
    edgEraser: '<path d="M7 20h13M4.5 15.5l9-9 6 6-6.5 6.5H9z"/>', edgText: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    edgSticky: '<path d="M4 4h16v10l-6 6H4z"/><path d="M14 20v-6h6"/>', edgNote: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    edgFrame: '<path d="M7 3v18M17 3v18M3 7h18M3 17h18"/>', edgMind: '<circle cx="12" cy="12" r="3"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="5" r="2"/><circle cx="20" cy="19" r="2"/><path d="M9.5 10.5 5.5 6.5M14.5 10.5l4-4M14.5 13.5l4 4"/>',
    edgImage: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>',
    edgUndo: '<path d="M9 7 4 12l5 5"/><path d="M4 12h11a5 5 0 0 1 0 10h-3"/>', edgRedo: '<path d="m15 7 5 5-5 5"/><path d="M20 12H9a5 5 0 0 0 0 10h3"/>',
    edgMini: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="11" y="11" width="7" height="5"/>', edgFit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    edgPlus: '<path d="M12 5v14M5 12h14"/>', edgMinus: '<path d="M5 12h14"/>', edgPage: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>',
    edgDup: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>', edgTrash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    edgMore: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  });

  /* ======================================================================
     1. STATE, MOUNT
     ====================================================================== */
  /** The open board (one at a time). */
  let st = null;
  const R = Object.assign(Edgeless._, { M, G, IT }); // js/whiteboard/whiteboard.js made it at start-up, with the hook lists
  const hook = (name, ...a) => R.hooks[name].map(f => { try { return f(...a); } catch (e) { console.error(e); return null; } });
  const page = () => (st ? AFP.get(st.pid) : null);
  const ro = () => { const p = page(); return !p || !!p.locked || !!p.deletedAt; };
  let uid = 0;
  const newEid = () => TrellisIds.newId(); // 16 characters of [0-9a-z]: a valid element id

  /** Build the board's host for page p: the SVG world and layers, the HTML layer for notes, the top bar, tools, zoom bar, minimap and inspector, and the working state (st). */
  function create(p) {
    const host = document.createElement("div"); const u = "edg" + ++uid;
    host.className = "edg"; host.tabIndex = 0; host.setAttribute("role", "application"); host.setAttribute("aria-roledescription", IT("roleDesc", "whiteboard"));
    host.dataset.keysOwn = "1"; host.dataset.edgPage = p.id;
    host.innerHTML = `<svg class="edg-svg" aria-hidden="true" focusable="false"><defs>
        <pattern id="${u}-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" class="edg-dot"/></pattern>
        <filter id="${u}-shadow" x="-10%" y="-10%" width="130%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity=".18"/></filter></defs>
      <rect class="edg-gridr" width="100%" height="100%" fill="url(#${u}-grid)"/><g class="edg-world"><g class="edg-layer"></g></g><g class="edg-ui"></g></svg>
      <div class="edg-html"></div><div class="edg-top"></div><div class="edg-insp" role="toolbar" hidden></div>
      <div class="edg-tools" role="toolbar" aria-label="${esc(IT("tools", "Whiteboard tools"))}"></div><div class="edg-sub" hidden></div>
      <div class="edg-zoom" role="group" aria-label="${esc(IT("zoom", "Zoom"))}"></div><canvas class="edg-mini" width="160" height="110" aria-label="${esc(IT("minimap", "Minimap"))}" role="img"></canvas>
      <div class="edg-live sr-edg" aria-live="polite"></div>`;
    const s = {
      pid: p.id, host, u, svg: $q(".edg-svg", host), world: $q(".edg-world", host), layer: $q(".edg-layer", host), ui: $q(".edg-ui", host), html: $q(".edg-html", host),
      els: new Map(), base: new Map(), src: null, nodes: new Map(), hnodes: new Map(), orderSig: "", geo: new Map(),
      view: Object.assign({ tx: 80, ty: 80, s: 1 }, (lsGet("edg-view-v1", {}) || {})[p.id] || {}), sel: new Set(), tool: "select", sub: {},
      undo: [], redo: [], drag: null, ptrs: new Map(), space: false, guides: [], marquee: null, edit: null, wantFocus: false,
      mini: lsGet("edg-mini-v1", true) !== false, grid: !!(lsGet("edg-grid-v1", {}) || {})[p.id], uiExtra: "",
    };
    if (!(s.view.s >= MIN_S && s.view.s <= MAX_S) || !isFinite(s.view.tx) || !isFinite(s.view.ty)) s.view = { tx: 80, ty: 80, s: 1 };
    bind(s);
    return s;
  }
  /** Close the open board: end an edit, save its view and remove its host element (Edgeless.destroy). */
  function destroy() {
    if (!st) return;
    endEdit(true); saveView();
    try { st.host.remove(); } catch (e) { /* gone */ }
    st = null; document.body.classList.remove("edg-on");
  }
  /** Load the page's elements into the working copies (keeps the selection of elements that still exist). */
  function syncFromPage() {
    const p = page(); if (!p) return;
    if (st.src === p.edgeless && st.els.size) return;
    const list = M.usable(p.edgeless);
    st.els = new Map(list.map(e => [e.id, clone(e)])); st.base = new Map(list.map(e => [e.id, J(e)])); st.src = p.edgeless;
    [...st.sel].forEach(id => { if (!st.els.has(id)) st.sel.delete(id); });
  }
  /** Open page pid's board in its slot (another open board is closed first), or refresh it; focusId selects and centres one element (Edgeless.mount; js/whiteboard/whiteboard.js calls it after each render of an edg-page). @param {string} pid @param {string} [focusId] */
  function mount(pid, focusId) {
    const p = AFP.get(pid); if (!p) return;
    if (st && st.pid !== pid) destroy();
    const fresh = !st;
    if (!st) st = create(p);
    const slot = $q("#viewBody [data-edg-slot]"); if (slot) slot.replaceWith(st.host);
    document.body.classList.add("edg-on");
    st.host.classList.toggle("edg-ro", ro());
    themeClass(); sizeHost(); syncFromPage();
    st.host.setAttribute("aria-label", IT("boardAria", "Whiteboard {title}", { title: AFP.titleOf(p) }));
    renderChrome(); applyView(); draw();
    if (fresh) hook("mounted");
    if (focusId && st.els.has(focusId)) { focusOn(focusId); }
    else if (fresh && !(lsGet("edg-view-v1", {}) || {})[pid] && st.els.size) fitAll();
    if (st.wantFocus || fresh) st.host.focus({ preventScroll: true });
  }
  /** Apply the page's own board theme (light / dark / auto) to the host. */
  function themeClass() { const p = page(); const t = p && p.edgelessTheme; st.host.classList.toggle("edg-dark", t === "dark"); st.host.classList.toggle("edg-light", t === "light"); }
  /** Fit the board to the space left under its top and above the phone tab bar. */
  function sizeHost() {
    if (!st || !st.host.isConnected) return;
    const top = st.host.getBoundingClientRect().top; const tab = $q("#tabbar"); const tb = tab && getComputedStyle(tab).display !== "none" ? tab.getBoundingClientRect().height : 0;
    const h = Math.max(320, Math.floor((window.innerHeight || 800) - Math.max(0, top) - tb));
    st.host.style.height = h + "px";
  }
  /** Remember the board's pan and zoom for its page on this device (localStorage edg-view-v1). */
  const saveView = () => { if (!st) return; const all = lsGet("edg-view-v1", {}) || {}; all[st.pid] = { tx: Math.round(st.view.tx), ty: Math.round(st.view.ty), s: st.view.s }; const ks = Object.keys(all); if (ks.length > 60) delete all[ks[0]]; lsSet("edg-view-v1", all); };
  const saveViewSoon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(saveView, 400); }; })();

  /* ======================================================================
     2. VIEW
     ====================================================================== */
  const vw = () => st.host.clientWidth || 800, vh = () => st.host.clientHeight || 600;
  /** Apply the current pan and zoom to the SVG world, the HTML layer and the grid pattern. */
  function applyView() {
    const v = st.view;
    st.world.setAttribute("transform", `translate(${f2(v.tx)} ${f2(v.ty)}) scale(${v.s})`);
    st.html.style.transform = `translate(${v.tx}px,${v.ty}px) scale(${v.s})`;
    const pat = $q("pattern", st.svg); const g = 20 * v.s; const show = st.grid || g >= 8;
    pat.setAttribute("width", f2(g)); pat.setAttribute("height", f2(g)); pat.setAttribute("x", f2(v.tx % g)); pat.setAttribute("y", f2(v.ty % g));
    st.host.classList.toggle("edg-nogrid", !show); st.host.classList.toggle("edg-gridon", st.grid);
    st.host.classList.toggle("edg-tiny", v.s < 0.3); // text under ~5 px is not drawn (unreadable, and the costliest to raster)
    const z = $q(".edg-zpct", st.host); if (z) z.textContent = Math.round(v.s * 100) + "%";
    drawUI(); miniSoon(); saveViewSoon();
  }
  const setView = v => { st.view = { tx: v.tx, ty: v.ty, s: Math.max(MIN_S, Math.min(MAX_S, v.s)) }; applyView(); };
  /* While the scale changes (wheel or pinch zoom), text and shapes render for speed; full quality 160 ms after the last step. */
  let zoomT = null;
  const zooming = () => { st.host.classList.add("edg-zooming"); clearTimeout(zoomT); zoomT = setTimeout(() => { if (st) st.host.classList.remove("edg-zooming"); }, 160); };
  /** Zoom by factor f around a screen point (the centre by default), within 10 %–6,400 %. */
  function zoomBy(f, sx, sy) { const s = Math.max(MIN_S, Math.min(MAX_S, st.view.s * f)); zooming(); setView(G.zoomAt(st.view, s, sx == null ? vw() / 2 : sx, sy == null ? vh() / 2 : sy)); }
  function contentBox(ids) { const bs = (ids || [...st.els.keys()]).map(id => bboxOf(id)).filter(Boolean); return G.union(bs); }
  function fitBox(b, max = 2) { if (!b) return; setView(G.fit(b, vw(), vh(), Math.min(80, vw() / 8), MIN_S, max)); }
  const fitAll = () => { st.geo = resolve(); const b = contentBox(); if (b) fitBox(b); else setView({ tx: 80, ty: 80, s: 1 }); };
  const fitSel = () => { st.geo = resolve(); if (st.sel.size) fitBox(contentBox([...st.sel]), 4); };
  function focusOn(id) { st.geo = resolve(); st.sel = new Set([id]); fitBox(bboxOf(id), 2); onSelect(); }
  const toWorld = ev => { const r = st.svg.getBoundingClientRect(); return G.toWorld(st.view, ev.clientX - r.left, ev.clientY - r.top); };
  const toScreen = (x, y) => G.toScreen(st.view, x, y);

  /* ======================================================================
     3. GEOMETRY, COLOURS, TEXT
     ====================================================================== */
  /** Resolved geometry of every visible element (mind-map nodes get their layout in a resolve hook). */
  function resolve() {
    const geo = new Map();
    st.els.forEach((e, id) => { if (e.type !== "mmnode") geo.set(id, { x: e.x || 0, y: e.y || 0, w: e.w || 0, h: e.h || 0, r: e.r || 0 }); });
    hook("resolve", geo);
    return geo;
  }
  const geoOf = id => st.geo.get(id) || null;
  /** An element's bounding box (its type's own, else from its geometry), or null. */
  function bboxOf(id) { const e = st.els.get(id), g = geoOf(id); if (!e || !g) return null; const t = R.types[e.type]; return t && t.bbox ? t.bbox(e, g) : G.bbox(g); }
  /** A colour value for SVG: palette names through the theme's CSS variables (fill: the soft tint), hex as is. */
  function colour(v, role, resolved) {
    if (!v || v === "none") return "none";
    if (/^#[0-9a-fA-F]{3,6}$/.test(v)) return v;
    if (!M.PALETTE.includes(v)) return "none";
    const name = `--edg-${role === "fill" ? "f" : "s"}-${v}`;
    if (resolved) return (getComputedStyle(st.host).getPropertyValue(name) || "").trim() || "#888";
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
  const drawSoon = () => { if (drawQ || !st) return; drawQ = true; requestAnimationFrame(() => { drawQ = false; if (st) draw(); }); };
  /** Re-render: element markup compared per element; DOM order rebuilt only when the drawing order changed. */
  function draw() {
    if (!st) return;
    const t0 = performance.now();
    st.geo = resolve();
    const ctx = { editing: st.edit ? st.edit.id : null, resolved: false, st };
    const list = M.sortByZ([...st.els.values()]).filter(e => st.geo.has(e.id));
    const seen = new Set(), hseen = new Set(); let orderChanged = false; const ids = [];
    for (const e of list) {
      const t = R.types[e.type]; if (!t) continue; const g = st.geo.get(e.id);
      let svg = ""; try { svg = t.render(e, g, ctx) || ""; } catch (x) { console.error(x); }
      let n = st.nodes.get(e.id);
      if (!n) { n = { g: document.createElementNS(NS, "g"), sig: null }; n.g.dataset.id = e.id; st.nodes.set(e.id, n); orderChanged = true; }
      if (n.sig !== svg) { n.g.innerHTML = svg; n.sig = svg; }
      n.g.classList.toggle("edg-erasing", !!(st.drag && st.drag.erase && st.drag.erase.has(e.id)));
      seen.add(e.id); ids.push(e.id);
      if (t.html) {
        let h = ""; try { h = t.html(e, g, ctx) || ""; } catch (x) { console.error(x); }
        let hn = st.hnodes.get(e.id);
        if (!hn) { hn = { el: document.createElement("div"), sig: null }; hn.el.dataset.id = e.id; st.hnodes.set(e.id, hn); st.html.appendChild(hn.el); }
        if (hn.sig !== h && !(st.edit && st.edit.id === e.id && st.edit.html)) { hn.el.innerHTML = h; hn.sig = h; }
        hn.el.className = "edg-h"; hn.el.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;${g.r ? `transform:rotate(${g.r}deg);` : ""}`;
        hseen.add(e.id);
      }
    }
    st.nodes.forEach((n, id) => { if (!seen.has(id)) { n.g.remove(); st.nodes.delete(id); orderChanged = true; } });
    st.hnodes.forEach((n, id) => { if (!hseen.has(id) && !(st.edit && st.edit.id === id)) { n.el.remove(); st.hnodes.delete(id); } });
    const sig = ids.join(",");
    if (orderChanged || sig !== st.orderSig) { const frag = document.createDocumentFragment(); ids.forEach(id => frag.appendChild(st.nodes.get(id).g)); st.layer.appendChild(frag); st.orderSig = sig; }
    drawUI(); miniSoon(); hook("afterDraw");
    R.lastDrawMs = performance.now() - t0;
  }
  const HANDLE = () => (st.coarse ? 12 : 6);
  /** Screen-space overlay: selection outlines, handles, marquee, guides, plugin extras. */
  function drawUI() {
    if (!st) return;
    let h = "";
    const ids = [...st.sel].filter(id => st.els.has(id) && st.geo.has(id));
    const poly = id => { const g = geoOf(id); const e = st.els.get(id); const t = R.types[e.type]; if (t && t.outline) return t.outline(e, g).map(([x, y]) => toScreen(x, y)); return G.corners(g).map(([x, y]) => toScreen(x, y)); };
    ids.forEach(id => { const pts = poly(id); h += `<polygon class="edg-sel${st.els.get(id).locked ? " edg-sel-lock" : ""}" points="${pts.map(p => f2(p.x) + "," + f2(p.y)).join(" ")}"/>`; });
    const hd = handlesFor(ids);
    if (hd) {
      const r = HANDLE();
      if (hd.box) h += `<rect class="edg-selbox" x="${f2(hd.box.x)}" y="${f2(hd.box.y)}" width="${f2(hd.box.w)}" height="${f2(hd.box.h)}"/>`;
      hd.handles.forEach(k => { h += k.k === "rot" ? `<circle class="edg-hd edg-rot" cx="${f2(k.x)}" cy="${f2(k.y)}" r="${r}"/>` : `<rect class="edg-hd" x="${f2(k.x - r / 1.4)}" y="${f2(k.y - r / 1.4)}" width="${f2(r * 1.43)}" height="${f2(r * 1.43)}" rx="2"/>`; });
    }
    if (st.marquee) { const a = toScreen(st.marquee.x, st.marquee.y), b = toScreen(st.marquee.x + st.marquee.w, st.marquee.y + st.marquee.h); h += `<rect class="edg-marq" x="${f2(Math.min(a.x, b.x))}" y="${f2(Math.min(a.y, b.y))}" width="${f2(Math.abs(b.x - a.x))}" height="${f2(Math.abs(b.y - a.y))}"/>`; }
    st.guides.forEach(gd => { const a = toScreen(gd.x1, gd.y1), b = toScreen(gd.x2, gd.y2); h += `<line class="edg-guide" x1="${f2(a.x)}" y1="${f2(a.y)}" x2="${f2(b.x)}" y2="${f2(b.y)}"/>`; });
    hook("drawUI").forEach(x => { if (x) h += x; });
    st.ui.innerHTML = h;
    if (st.edit && st.edit.place) st.edit.place();
  }
  /** Resize / rotate handles in screen space for the selection: one element (rotated with it) or the selection's box. */
  function handlesFor(ids) {
    if (!ids.length || ro() || st.drag && st.drag.kind !== "resize" && st.drag.kind !== "rotate") return null;
    const els = ids.map(id => st.els.get(id));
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
  const miniSoon = () => { if (miniQ || !st || !st.mini) return; miniQ = true; setTimeout(() => { miniQ = false; drawMini(); }, 60); };
  /** Draw the minimap (every element as a box, and the view's rectangle); hidden while off or the board is empty. */
  function drawMini() {
    if (!st) return; const cv = $q(".edg-mini", st.host); cv.hidden = !st.mini || st.els.size === 0; if (cv.hidden) return;
    const c = cv.getContext("2d"); const W = cv.width, H = cv.height; c.clearRect(0, 0, W, H);
    const vwb = { x: -st.view.tx / st.view.s, y: -st.view.ty / st.view.s, w: vw() / st.view.s, h: vh() / st.view.s };
    const all = G.union([contentBox() || vwb, vwb]); const k = Math.min(W / all.w, H / all.h) * 0.92; const ox = (W - all.w * k) / 2 - all.x * k, oy = (H - all.h * k) / 2 - all.y * k;
    st.miniMap = { k, ox, oy };
    const css = getComputedStyle(st.host); c.fillStyle = css.getPropertyValue("--edg-mini-el").trim() || "#999";
    st.els.forEach((e, id) => { const b = bboxOf(id); if (b) c.fillRect(b.x * k + ox, b.y * k + oy, Math.max(1, b.w * k), Math.max(1, b.h * k)); });
    c.strokeStyle = css.getPropertyValue("--accent").trim() || "#2c6a55"; c.lineWidth = 1.5; c.strokeRect(vwb.x * k + ox, vwb.y * k + oy, vwb.w * k, vwb.h * k);
  }
  /** A click on the minimap: centre the view on that point. */
  function miniGo(ev) {
    const m = st.miniMap; if (!m) return; const r = ev.currentTarget.getBoundingClientRect();
    const wx = (ev.clientX - r.left - m.ox) / m.k, wy = (ev.clientY - r.top - m.oy) / m.k;
    setView({ s: st.view.s, tx: vw() / 2 - wx * st.view.s, ty: vh() / 2 - wy * st.view.s });
  }

  /* ======================================================================
     6. CHROME: top bar, toolbar, zoom bar, inspector
     ====================================================================== */
  const btn = (act, icon, label, o = {}) => `<button type="button" class="edg-b${o.on ? " on" : ""}${o.cls ? " " + o.cls : ""}" data-act="${act}"${o.v != null ? ` data-v="${esc(o.v)}"` : ""} aria-label="${esc(label)}" title="${esc(o.title || label)}"${o.pressed != null ? ` aria-pressed="${!!o.pressed}"` : ""}${o.disabled ? " disabled" : ""}${o.extra || ""}>${icon ? ic(icon) : ""}${o.text ? `<span>${esc(o.text)}</span>` : ""}</button>`;
  R.btn = btn;
  /** Rebuild part of the chrome without losing keyboard focus: the same control (data-act + data-v) or the board keeps it. */
  function keepFocus(fn) {
    const ae = document.activeElement; const had = !!st && !!ae && st.host.contains(ae) && ae !== st.host;
    const act = had && ae.dataset ? ae.dataset.act : null, v = had && ae.dataset ? ae.dataset.v : null;
    fn();
    if (had && st && !st.host.contains(document.activeElement)) {
      const n = act ? [...st.host.querySelectorAll(`[data-act="${CSS.escape(act)}"]`)].find(b => (b.dataset.v || null) === (v || null)) : null;
      (n || st.host).focus({ preventScroll: true });
    }
  }
  function renderChrome() { if (st) keepFocus(renderChrome0); }
  /** Draw the board's top bar (title, Page / Edgeless switch, plug-in buttons), the tool bar with the current tool's sub-toolbar and the zoom bar. */
  function renderChrome0() {
    if (!st) return; const p = page(); if (!p) return; const h = st.host;
    $q(".edg-top", h).innerHTML = `<div class="edg-tl"><input class="edg-title" data-edg-title="${esc(p.id)}" value="${esc(p.title || "")}" placeholder="${esc(IT("untitled", "Untitled board"))}" aria-label="${esc(IT("titleAria", "Board title"))}" maxlength="300" ${ro() ? "readonly" : ""}>
      <div class="edg-seg" role="group" aria-label="${esc(IT("modeAria", "Page mode"))}">${btn("edg-mode", "edgPage", IT("pageMode", "Page"), { v: "doc", text: IT("pageMode", "Page"), pressed: false })}${btn("edg-mode", "edgBoard", IT("edgelessMode", "Edgeless"), { v: "edgeless", text: IT("edgelessMode", "Edgeless"), pressed: true, on: true })}</div></div>
      <div class="edg-tr">${btn("edg-undo", "edgUndo", IT("undo", "Undo") + " (Ctrl+Z)", { disabled: !st.undo.length })}${btn("edg-redo", "edgRedo", IT("redo", "Redo") + " (Ctrl+Shift+Z)", { disabled: !st.redo.length })}${hook("topbar").filter(Boolean).join("")}${btn("edg-mini", "edgMini", IT("minimapT", "Minimap"), { pressed: st.mini, on: st.mini })}</div>`;
    const tools = R.toolbar.filter(n => R.tools[n]).map(n => { const t = R.tools[n]; const lab = t.label() + (t.key ? ` (${t.shift ? "Shift+" : ""}${t.key})` : ""); return btn("edg-tool", t.icon, lab, { v: n, pressed: st.tool === n, on: st.tool === n, disabled: ro() && !t.readOnly }); }).join("");
    $q(".edg-tools", h).innerHTML = tools;
    const sub = R.tools[st.tool] && R.tools[st.tool].sub ? R.tools[st.tool].sub() : ""; const sb = $q(".edg-sub", h); sb.hidden = !sub; sb.innerHTML = sub;
    $q(".edg-zoom", h).innerHTML = btn("edg-zoom", "edgMinus", IT("zoomOut", "Zoom out") + " (Ctrl+-)", { v: "out" }) + `<button type="button" class="edg-b edg-zpct" data-act="edg-zoom" data-v="100" aria-label="${esc(IT("zoom100", "Zoom to 100%"))}" title="${esc(IT("zoom100", "Zoom to 100%"))} (Ctrl+0)">${Math.round(st.view.s * 100)}%</button>` + btn("edg-zoom", "edgPlus", IT("zoomIn", "Zoom in") + " (Ctrl+=)", { v: "in" }) + btn("edg-zoom", "edgFit", IT("zoomFit", "Zoom to fit") + " (Shift+1)", { v: "fit" });
    renderInspector0();
  }
  R.renderChrome = renderChrome;
  function renderInspector() { if (st) keepFocus(renderInspector0); }
  /** Draw the style inspector for the selection (fill, stroke, width, dash, font, size, opacity … as the selected types allow), or hide it. */
  function renderInspector0() {
    if (!st) return; const box = $q(".edg-insp", st.host);
    const els = selEls();
    if (!els.length || st.drag) { box.hidden = true; box.innerHTML = ""; return; }
    box.setAttribute("aria-label", IT("inspAria", "Selection: {what}", { what: els.length === 1 ? typeLabel(els[0]) : IT("nSel", "{n, plural, one {# element} other {# elements}}", { n: els.length }) }));
    let h = "";
    if (!ro()) h += hook("inspector", els).filter(Boolean).join('<span class="edg-sep"></span>');
    h += (h ? '<span class="edg-sep"></span>' : "") + (ro() ? "" : btn("edg-dup", "edgDup", IT("duplicate", "Duplicate") + " (Ctrl+D)") + btn("edg-del", "edgTrash", IT("delete", "Delete") + " (Delete)", { disabled: els.every(e => e.locked) })) + btn("edg-menu", "edgMore", IT("more", "More actions"));
    box.innerHTML = h; box.hidden = false;
  }
  R.renderInspector = renderInspector;
  /** A colour picker: swatches for every palette colour (popover). */
  R.swatches = (k, cur, label) => `<span class="edg-pick"><button type="button" class="edg-b edg-swb" data-act="edg-pop" data-v="sw-${esc(k)}" aria-label="${esc(label)}" title="${esc(label)}" aria-haspopup="true"><span class="edg-sw" style="background:${cur && cur !== "none" ? colour(cur, k === "fill" ? "fill" : "stroke") : "transparent"}"></span></button><span class="edg-popv" data-pop="sw-${esc(k)}" hidden>${M.PALETTE.map(c => `<button type="button" class="edg-swatch${c === cur ? " on" : ""}" data-act="edg-set" data-k="${esc(k)}" data-v="${c}" aria-label="${esc(IT("c." + c, c))}" title="${esc(IT("c." + c, c))}" style="background:${c === "none" ? "transparent" : colour(c, k === "fill" ? "fill" : "stroke")}">${c === "none" ? "⌀" : ""}</button>`).join("")}</span></span>`;
  R.selectBox = (k, cur, opts, label) => `<select class="edg-selc" data-act-change="edg-setsel" data-k="${esc(k)}" aria-label="${esc(label)}" title="${esc(label)}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  /* the core's inspector part: colours, stroke, text size (for elements that have them) */
  R.hooks.inspector.push(els => {
    const styled = els.filter(e => ["shape", "text", "sticky", "connector", "stroke", "frame", "mindmap"].includes(e.type)); if (!styled.length) return "";
    const s0 = Object.assign({}, R.defStyle(styled[0].type), styled[0].style || {}); const has = t => styled.some(e => t.includes(e.type));
    let h = "";
    if (has(["shape", "sticky", "frame"])) h += R.swatches("fill", s0.fill, IT("fill", "Fill colour"));
    if (has(["shape", "connector", "stroke"])) h += R.swatches("stroke", s0.stroke, IT("stroke", "Stroke colour"));
    if (has(["shape", "text", "sticky", "connector", "mindmap"])) h += R.swatches("color", s0.color, IT("textColour", "Text colour"));
    if (has(["shape", "connector", "stroke"])) h += R.selectBox("sw", s0.sw, [1, 2, 3, 4, 6, 8, 12, 16].map(v => [v, IT("swN", "{n} px", { n: v })]), IT("sw", "Stroke width")) + R.selectBox("dash", s0.dash || "solid", M.DASHES.map(d => [d, IT("dash." + d, d)]), IT("dashL", "Stroke style"));
    if (has(["shape", "text", "sticky", "connector"])) h += R.selectBox("fs", s0.fs || 18, [12, 14, 16, 18, 20, 24, 28, 36, 48, 64, 96].map(v => [v, String(v)]), IT("fs", "Font size")) + R.selectBox("font", s0.font || "sans", M.FONTS.map(f => [f, IT("font." + f, f)]), IT("fontL", "Font")) + R.selectBox("align", s0.align || "center", M.ALIGNS.map(a => [a, IT("align." + a, a)]), IT("alignText", "Text alignment"));
    return h;
  });
  /** Set a style key on every selected unlocked element, remember it as that type's default and save. */
  function setStyle(k, v) {
    const num = ["sw", "fs", "op"].includes(k); const val = num ? +v : v;
    let n = 0;
    st.sel.forEach(id => { const e = st.els.get(id); if (!e || e.locked) return; e.style = Object.assign({}, e.style || {}, { [k]: val }); n++; R.rememberStyle(e.type, { [k]: val }); });
    if (n) commit("style");
  }

  /* ======================================================================
     7. COMMIT, UNDO
     ====================================================================== */
  /** Write the working copies to the page (one Store write) and record the diff as one undo step. */
  function commit(label, o = {}) {
    if (!st || ro()) return false;
    hook("normalize");
    const before = new Map(), after = new Map();
    st.els.forEach((e, id) => { const j = J(e); if (st.base.get(id) !== j) { before.set(id, st.base.has(id) ? st.base.get(id) : null); after.set(id, j); } });
    st.base.forEach((j, id) => { if (!st.els.has(id)) { before.set(id, j); after.set(id, null); } });
    if (!after.size && !o.force) { drawSoon(); return false; }
    if (!o.noUndo) { st.undo.push({ label, before, after }); if (st.undo.length > 200) st.undo.shift(); st.redo = []; }
    write(after);
    return true;
  }
  /** Write changed elements back into page.edgeless (changed: id → JSON or null for deleted; the other entries stay as they are, so concurrent edits of other elements survive) through AFP.update. */
  function write(changed) {
    const p = page(); if (!p) return;
    const src = Array.isArray(p.edgeless) ? p.edgeless : []; const out = []; const done = new Set();
    for (const e of src) {
      const id = e && typeof e === "object" && typeof e.id === "string" ? e.id : null;
      if (id === null || done.has(id)) { if (id === null) out.push(e); continue; }
      if (changed.has(id)) { done.add(id); const j = changed.get(id); if (j !== null) out.push(JSON.parse(j)); continue; }
      done.add(id); out.push(e); // untouched (also invalid or unknown elements: kept as stored)
    }
    changed.forEach((j, id) => { if (j !== null && !done.has(id)) out.push(JSON.parse(j)); });
    if (out.length > M.MAX_ELEMENTS) { toast(IT("full", "This board holds at most {n} elements.", { n: M.MAX_ELEMENTS })); syncFromPageForce(); return; }
    st.base = new Map([...st.els].map(([id, e]) => [id, J(e)]));
    const patch = Object.assign({ edgeless: out }, st.pagePatch || {}); st.pagePatch = null;
    if (p.mode !== "edgeless" && !st.peek) patch.mode = "edgeless";
    st.src = out; AFP.update(st.pid, patch);
    st.src = page().edgeless; hook("commit");
    renderChrome(); drawSoon();
  }
  function syncFromPageForce() { st.src = null; st.els = new Map(); syncFromPage(); drawSoon(); }
  /** Undo (or redo) the last board change: put the elements back as they were and save. */
  function undoRedo(redo) {
    if (!st || ro()) return; endEdit(false);
    const stack = redo ? st.redo : st.undo; const e = stack.pop(); if (!e) return;
    const use = redo ? e.after : e.before;
    use.forEach((j, id) => { if (j === null) { st.els.delete(id); st.sel.delete(id); } else st.els.set(id, JSON.parse(j)); });
    (redo ? st.undo : st.redo).push(e);
    const ch = new Map(); use.forEach((j, id) => ch.set(id, j));
    // the base follows (a recorded step is not recorded again)
    write(ch); onSelect(); announce(redo ? IT("redone", "Redone") : IT("undone", "Undone"));
  }

  /* ======================================================================
     8. SELECTION, ADD, REMOVE
     ====================================================================== */
  function onSelect() { if (!st) return; hook("select"); renderInspector(); drawUI(); const els = selEls(); if (els.length === 1) announce(IT("selOne", "Selected {what}", { what: typeLabel(els[0]) + (els[0].text || els[0].title ? ": " + String(els[0].text || els[0].title).slice(0, 60) : "") })); else if (els.length) announce(IT("nSel", "{n, plural, one {# element} other {# elements}}", { n: els.length })); }
  const announce = msg => { const l = st && $q(".edg-live", st.host); if (l) l.textContent = msg; };
  R.announce = announce;
  /** Selection expanded to whole groups (an element of a group selects the group's elements). */
  function withGroups(ids) {
    const out = new Set(ids);
    ids.forEach(id => { const e = st.els.get(id); const g = e && e.group && st.els.get(e.group) ? e.group : null; if (g && !st.enteredGroup) st.els.forEach((o, oid) => { if (o.group === g) out.add(oid); }); });
    return out;
  }
  R.withGroups = withGroups;
  function select(ids, add) { const s = withGroups(ids); st.sel = add ? new Set([...st.sel, ...s]) : s; onSelect(); }
  const topZ = () => M.topZ([...st.els.values()]);
  function nextZ() { const k = M.keyBetween(topZ(), null); if (k.length > M.MAX_KEY - 4) { renumber(); return M.keyBetween(topZ(), null); } return k; }
  /** Re-number every element's z with short keys (keys grow when inserted again and again between two neighbours). */
  function renumber() { const list = M.sortByZ([...st.els.values()]).filter(e => e.type !== "frame"); const ks = M.spread(list.length + 1); list.forEach((e, i) => { e.z = ks[i]; }); }
  R.renumber = renumber;
  /** Add elements to the board (refused past MAX_ELEMENTS or read-only), give them a stacking order, select them unless told not to, and save. @param {object[]} els @param {{select?, label?}} [o] @returns {string[]} their ids */
  function add(els, o = {}) {
    if (ro()) return [];
    if (st.els.size + els.length > M.MAX_ELEMENTS) { toast(IT("full", "This board holds at most {n} elements.", { n: M.MAX_ELEMENTS })); return []; }
    // new elements go on top, in order: one key above the board, then short evenly spaced keys under it
    let top = topZ(); if (top.length > M.MAX_KEY - 10) { renumber(); top = topZ(); }
    const pre = M.keyBetween(top, null); const ks = M.spread(els.length); const out = []; let i = 0;
    els.forEach(e => { if (!e.z || o.restack !== false) e.z = els.length === 1 ? pre : pre + ks[i++]; if (M.validateElement(e)) { console.warn("edgeless: invalid element", M.validateElement(e), e); return; } st.els.set(e.id, e); out.push(e); });
    if (o.select !== false) { st.sel = new Set(out.filter(e => e.type !== "mmnode" || out.length === 1).map(e => e.id)); }
    if (o.commit !== false) commit(o.label || "add");
    onSelect(); drawSoon();
    return out;
  }
  /** Delete elements (locked ones stay) and their dependents (R.dependents: a mind map's nodes …), and save; toasts unless told not to. @returns {number} how many */
  function remove(ids, o = {}) {
    if (ro()) return 0; let n = 0; const gone = new Set();
    ids.forEach(id => { const e = st.els.get(id); if (!e || e.locked) return; gone.add(id); });
    hook("normalize"); // (plugins add dependents, e.g. a mind map's nodes, through R.dependents)
    (R.dependents || []).forEach(f => { try { f(gone); } catch (e) { console.error(e); } });
    gone.forEach(id => { if (st.els.delete(id)) n++; st.sel.delete(id); });
    if (n && o.commit !== false) {
      commit("delete");
      if (o.toast !== false) toast(IT("deletedN", "{n, plural, one {Deleted # element} other {Deleted # elements}}", { n }), () => { if (st) undoRedo(false); });
    }
    onSelect(); drawSoon();
    return n;
  }
  /** Copies of elements (with what depends on them) as clipboard data. */
  function copyData(ids) { const set = withGroups(ids); (R.expandCopy || []).forEach(f => f(set)); return [...set].map(id => st.els.get(id)).filter(Boolean).map(clone); }
  /** Paste elements: only valid ones, at most MAX_ELEMENTS, with fresh ids, centred on o.at (or shifted by o.dx / o.dy). */
  function pasteEls(els, o = {}) {
    const ok = M.usable(els).slice(0, M.MAX_ELEMENTS); if (!ok.length) return [];
    const b = G.union(ok.filter(e => e.type !== "mmnode").map(e => G.bbox(e)));
    let dx = o.dx || 0, dy = o.dy || 0;
    if (o.at && b) { dx = o.at.x - (b.x + b.w / 2); dy = o.at.y - (b.y + b.h / 2); }
    const copies = M.remap(M.sortByZ(ok), newEid, { dx, dy });
    return add(copies, { label: "paste" });
  }
  R.pasteEls = pasteEls;
  const viewCentre = () => G.toWorld(st.view, vw() / 2, vh() / 2);
  R.viewCentre = viewCentre;
  function duplicate() { const d = copyData([...st.sel]); if (d.length) pasteEls(d, { dx: 24, dy: 24 }); }
  const MARK = "trellis-edgeless";

  /* ======================================================================
     9. TEXT EDITING (a textarea over the element; plain text only)
     ====================================================================== */
  function startEdit(id, o = {}) {
    if (!st || ro()) return; const e = st.els.get(id); if (!e) return; const t = R.types[e.type]; if (!t || !t.edit || e.locked) return;
    endEdit(true);
    if (t.startEdit) { draw(); t.startEdit(e, o); return; }
    const f = t.edit.field; const ta = document.createElement("textarea"); ta.className = "edg-edit"; ta.value = e[f] || ""; ta.setAttribute("aria-label", IT("editAria", "Edit text of {what}", { what: typeLabel(e) }));
    ta.maxLength = f === "title" ? M.MAX_TITLE : M.MAX_TEXT; ta.spellcheck = true;
    st.host.appendChild(ta);
    const place = () => {
      const g = geoOf(id); if (!g) return; const s = Object.assign({}, R.defStyle(e.type), e.style || {});
      const box = t.editBox ? t.editBox(e, g) : g; const a = toScreen(box.x, box.y);
      const fs = (t.editFs ? t.editFs(e) : s.fs || 18) * st.view.s;
      Object.assign(ta.style, { left: a.x + "px", top: a.y + "px", width: Math.max(60, box.w * st.view.s) + "px", height: Math.max(fs * 1.6, box.h * st.view.s) + "px", fontSize: fs + "px", fontFamily: FONTS[s.font] || FONTS.sans, textAlign: t.edit.align || s.align || "center" });
    };
    st.edit = { id, ta, place, field: f, orig: e[f] || "" }; place(); draw();
    ta.focus(); if (o.select !== false) ta.select();
    ta.addEventListener("keydown", ev => {
      if (ev.key === "Escape" || (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey || !t.edit.multi))) { ev.preventDefault(); ev.stopPropagation(); const after = t.edit.after; endEdit(true); st.host.focus({ preventScroll: true }); if (ev.key === "Enter" && after) after(e, "enter"); return; }
      if (ev.key === "Tab" && t.edit.after) { ev.preventDefault(); ev.stopPropagation(); endEdit(true); st.host.focus({ preventScroll: true }); t.edit.after(e, "tab"); return; }
      ev.stopPropagation();
    });
    ta.addEventListener("input", () => { e[f] = ta.value; if (t.onText) t.onText(e); drawSoon(); });
    ta.addEventListener("blur", () => setTimeout(() => { if (st && st.edit && st.edit.ta === ta) endEdit(true); }, 0));
  }
  /** Finish the text edit in progress (save keeps the text; an element left empty may be removed). */
  function endEdit(save) {
    if (!st || !st.edit) return; const ed = st.edit; st.edit = null;
    if (ed.end) { ed.end(save); drawSoon(); return; }
    const e = st.els.get(ed.id);
    if (e) { if (!save) e[ed.field] = ed.orig; const t = R.types[e.type]; if (t && t.afterEdit) t.afterEdit(e); if (e[ed.field] === "" && t && t.dropEmpty) { st.els.delete(e.id); st.sel.delete(e.id); } }
    try { ed.ta.remove(); } catch (x) { /* gone */ }
    commit("text"); draw(); renderInspector();
  }
  R.startEdit = startEdit; R.endEdit = endEdit;

  /* ======================================================================
     10. POINTER INPUT
     ====================================================================== */
  const CHROME = ".edg-top,.edg-tools,.edg-sub,.edg-zoom,.edg-insp,.edg-mini,.edg-menu,.edg-edit,.edg-panel,.edg-h .edg-live-ed,.edg-h a,.edg-h button";
  /** The topmost element at world point (x, y) within a tolerance (skipping o.skip), or null. */
  function pick(x, y, o = {}) {
    const tol = (o.tol != null ? o.tol : 6) / st.view.s;
    const list = M.sortByZ([...st.els.values()]).filter(e => st.geo.has(e.id));
    const html = list.filter(e => R.types[e.type] && R.types[e.type].html), rest = list.filter(e => !(R.types[e.type] && R.types[e.type].html));
    for (const e of html.reverse().concat(rest.reverse())) {
      if (o.skip && o.skip.has(e.id)) continue;
      const t = R.types[e.type]; const g = st.geo.get(e.id);
      if (t && t.selectable && !t.selectable(e)) continue;
      const hit = t && t.hit ? t.hit(e, g, x, y, tol) : G.hitShape(Object.assign({ type: "shape", kind: "rect" }, g), x, y, tol);
      if (hit) return e.id;
    }
    return null;
  }
  R.pick = pick;
  /** The resize or rotate handle of the selection under screen point (sx, sy), or null. */
  function handleAt(sx, sy) {
    const hd = handlesFor([...st.sel].filter(id => st.els.has(id) && st.geo.has(id))); if (!hd) return null;
    const r = HANDLE() + 4; for (const h of hd.handles) if (Math.hypot(h.x - sx, h.y - sy) <= r) return h.k; return null;
  }
  /** The board host's pointer, wheel, double-click and focus listeners. */
  function bind(s) {
    const host = s.host;
    host.addEventListener("pointerdown", ev => onDown(ev));
    host.addEventListener("pointermove", ev => onMove(ev));
    host.addEventListener("pointerup", ev => onUp(ev));
    host.addEventListener("pointercancel", ev => onUp(ev, true));
    host.addEventListener("dblclick", ev => onDbl(ev));
    host.addEventListener("contextmenu", ev => { if (ev.target.closest(CHROME)) return; ev.preventDefault(); const p = toWorld(ev); const id = pick(p.x, p.y); if (id && !st.sel.has(id)) select([id]); openMenu(ev.clientX, ev.clientY); });
    host.addEventListener("wheel", ev => onWheel(ev), { passive: false });
    host.addEventListener("focusin", () => { if (st) st.wantFocus = true; });
    host.addEventListener("dragover", ev => { if (ev.dataTransfer && [...(ev.dataTransfer.types || [])].includes("Files")) ev.preventDefault(); });
    host.addEventListener("drop", ev => { const fs = ev.dataTransfer ? [...ev.dataTransfer.files].filter(f => /^image\//.test(f.type)) : []; if (!fs.length || !R.insertImages) return; ev.preventDefault(); R.insertImages(fs, toWorld(ev)); });
    const mini = $q(".edg-mini", host);
    mini.addEventListener("pointerdown", ev => { ev.stopPropagation(); ev.preventDefault(); mini.setPointerCapture(ev.pointerId); miniGo(ev); mini.onpointermove = e2 => { if (e2.buttons) miniGo(e2); }; });
    mini.addEventListener("pointerup", () => { mini.onpointermove = null; });
  }
  /** Pointer down on the board: pinch with two fingers, pan with the hand tool, the middle button or Space, else the current tool's down (select: pick, handles, marquee). */
  function onDown(ev) {
    if (!st) return;
    if (ev.target.closest(CHROME) || ev.target.closest(".edg-note-ed")) return;
    closeMenus();
    st.coarse = ev.pointerType === "touch";
    st.host.focus({ preventScroll: true });
    if (st.edit && !ev.target.closest(".edg-edit")) endEdit(true);
    st.ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { st.host.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic */ }
    if (st.ptrs.size === 2) { // pinch: zoom and pan with two fingers
      cancelDrag(); const [a, b] = [...st.ptrs.values()];
      st.drag = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: Object.assign({}, st.view) };
      return;
    }
    if (st.ptrs.size > 2) return;
    ev.preventDefault();
    const p = toWorld(ev); const r = st.svg.getBoundingClientRect(); const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
    if (ev.button === 1 || st.space || st.tool === "hand") { st.drag = { kind: "pan", sx: ev.clientX, sy: ev.clientY, view: Object.assign({}, st.view) }; st.host.classList.add("edg-panning"); return; }
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    const tool = R.tools[st.tool];
    if (st.tool !== "select" && tool && tool.down && !ro()) { tool.down(p, ev, { sx, sy }); return; }
    selectDown(p, ev, sx, sy);
  }
  /** The select tool's pointer down: a handle starts a resize or rotate, an element is selected (Shift adds or removes) and starts a move, empty space starts a marquee. */
  function selectDown(p, ev, sx, sy) {
    const hk = ro() ? null : handleAt(sx, sy);
    if (hk) { startResize(hk, p, ev.shiftKey); return; }
    const id = pick(p.x, p.y, { tol: st.coarse ? 12 : 6 });
    if (id) {
      const e = st.els.get(id); const t = R.types[e.type];
      if (t && t.down && t.down(e, p, ev)) return;
      if (ev.shiftKey || ev.metaKey || ev.ctrlKey) { const s = withGroups([id]); const allIn = [...s].every(x => st.sel.has(x)); s.forEach(x => (allIn ? st.sel.delete(x) : st.sel.add(x))); onSelect(); return; }
      if (!st.sel.has(id)) { st.enteredGroup = false; select([id]); }
      else if (e.group && st.sel.size > 1 && !st.enteredGroup && ev.detail === 1 && st.lastClick === id) { st.enteredGroup = true; st.sel = new Set([id]); onSelect(); }
      st.lastClick = id;
      if (ro()) return;
      startMove(p, ev);
      return;
    }
    st.enteredGroup = false; st.lastClick = null;
    if (!ev.shiftKey) { st.sel.clear(); onSelect(); }
    st.drag = { kind: "marquee", start: p, add: ev.shiftKey, prev: new Set(st.sel) };
  }
  /** Elements that move with the selection (frames carry what lies in them, etc.). */
  function moveSet() { const s = new Set([...st.sel].filter(id => { const e = st.els.get(id); return e && movable(e); })); (R.moveWith || []).forEach(f => f(s)); return s; }
  /** Start moving the selection (and what moves with it), keeping the originals for cancel and undo. */
  function startMove(p, ev) {
    const ids = moveSet(); if (!ids.size) return;
    const orig = new Map([...ids].map(id => [id, clone(st.els.get(id))]));
    st.drag = { kind: "move", start: p, ids, orig, moved: false, alt: ev.altKey };
    renderInspector();
  }
  const moveEl = (e, dx, dy) => { const t = R.types[e.type]; if (t && t.move) t.move(e, dx, dy); else { e.x = (e.x || 0) + dx; e.y = (e.y || 0) + dy; } };
  R.moveEl = moveEl;
  /** Start resizing (or rotating, with handle "rot") the selection from handle k; keep holds the proportions. */
  function startResize(k, p, keep) {
    const ids = [...st.sel].filter(id => st.els.has(id)); const orig = new Map(ids.map(id => [id, clone(st.els.get(id))]));
    const box = contentBox(ids); const og = new Map(ids.map(id => [id, Object.assign({}, geoOf(id))]));
    st.drag = { kind: k === "rot" ? "rotate" : "resize", k, start: p, ids, orig, box, og, keep };
  }
  /** Scale an element to a new box (sizes, positions, stroke points…). */
  function scaleEl(e, nb, ob) {
    const t = R.types[e.type]; if (t && t.scale) { t.scale(e, nb, ob); return; }
    e.x = nb.x; e.y = nb.y; e.w = Math.max(1, nb.w); e.h = Math.max(1, nb.h);
  }
  R.scaleEl = scaleEl;
  /** Pointer move: pan, pinch-zoom, move with snapping guides, resize, rotate, marquee, or the current tool's move; otherwise the hover cursor. */
  function onMove(ev) {
    if (!st) return;
    if (st.ptrs.has(ev.pointerId)) st.ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const d = st.drag;
    if (!d) { hover(ev); return; }
    if (d.kind === "pinch") {
      const [a, b] = [...st.ptrs.values()]; if (!a || !b) return; const r = st.svg.getBoundingClientRect();
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = Math.max(MIN_S, Math.min(MAX_S, d.view.s * dist / d.d));
      const v = G.zoomAt(d.view, s, d.mid.x - r.left, d.mid.y - r.top); setView({ s, tx: v.tx + (mid.x - d.mid.x), ty: v.ty + (mid.y - d.mid.y) });
      return;
    }
    if (d.kind === "pan") { setView({ s: d.view.s, tx: d.view.tx + ev.clientX - d.sx, ty: d.view.ty + ev.clientY - d.sy }); return; }
    const p = toWorld(ev);
    if (d.kind === "marquee") {
      const m = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) }; st.marquee = m;
      const hit = new Set(d.add ? d.prev : []);
      st.els.forEach((e, id) => { const t = R.types[e.type]; if (t && t.selectable && !t.selectable(e)) return; const b = bboxOf(id); if (b && (e.type === "frame" ? G.contains(m, b) : G.intersects(m, b))) hit.add(id); });
      st.sel = withGroups([...hit]); drawUI(); return;
    }
    if (d.kind === "move") {
      let dx = p.x - d.start.x, dy = p.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * st.view.s < 3) return;
      d.moved = true;
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      // snapping (edgeless-arrange.js sets R.snap)
      st.guides = [];
      if (R.snap && !ev.altKey) { const ob = G.union([...d.ids].map(id => { const o = d.orig.get(id); const t = R.types[o.type]; return o.type === "connector" || (t && t.noSnap) ? null : G.bbox(o); }).filter(Boolean)); if (ob) { const s = R.snap({ x: ob.x + dx, y: ob.y + dy, w: ob.w, h: ob.h }, d.ids); dx += s.dx; dy += s.dy; st.guides = s.guides; } }
      d.ids.forEach(id => { const o = d.orig.get(id), e = st.els.get(id); if (!e) return; Object.keys(e).forEach(k => delete e[k]); Object.assign(e, clone(o)); moveEl(e, dx, dy); });
      drawSoon(); return;
    }
    if (d.kind === "resize") {
      if (d.ids.length === 1) {
        const id = d.ids[0], o = d.orig.get(id), e = st.els.get(id); const og = d.og.get(id);
        const nb = G.resize(Object.assign({}, og), d.k, p.x, p.y, d.keep || ev.shiftKey || (R.types[o.type] && R.types[o.type].keepRatio), 4);
        Object.keys(e).forEach(k => delete e[k]); Object.assign(e, clone(o)); scaleEl(e, nb, og);
      } else {
        const nb = G.resize(Object.assign({ r: 0 }, d.box), d.k, p.x, p.y, true, 8);
        scaleGroup(d.ids, d.box, nb, id => d.og.get(id), id => { const e = st.els.get(id); Object.keys(e).forEach(k => delete e[k]); Object.assign(e, clone(d.orig.get(id))); return e; });
      }
      drawSoon(); return;
    }
    if (d.kind === "rotate") {
      const b = d.box; const cx = b.x + b.w / 2, cy = b.y + b.h / 2; let a = G.angleAt(cx, cy, p.x, p.y); if (ev.shiftKey) a = Math.round(a / 15) * 15;
      d.ids.forEach(id => {
        const o = d.orig.get(id), e = st.els.get(id); const t = R.types[o.type]; if (t && t.noRotate) return;
        if (d.ids.length === 1) { e.r = Math.round(a * 10) / 10; if (e.r > 180) e.r -= 360; return; }
        const og = d.og.get(id); const [nx, ny] = G.rotate(og.x + og.w / 2, og.y + og.h / 2, cx, cy, a); e.x = nx - og.w / 2; e.y = ny - og.h / 2; e.r = Math.round(((o.r || 0) + a) % 360 * 10) / 10;
      });
      drawSoon(); return;
    }
    const tool = R.tools[d.tool || st.tool]; if (tool && tool.move) tool.move(p, ev);
  }
  /** Scale several elements together from their box to box nb (pointer and keyboard resize of a multi-selection): each
   * element's geometry ogOf(id) keeps its place and size relative to the box; elOf(id) is the element to change. */
  function scaleGroup(ids, box, nb, ogOf, elOf) {
    const kx = nb.w / (box.w || 1), ky = nb.h / (box.h || 1);
    ids.forEach(id => { const og = ogOf(id); scaleEl(elOf(id), { x: nb.x + (og.x - box.x) * kx, y: nb.y + (og.y - box.y) * ky, w: og.w * kx, h: og.h * ky }, og); });
  }
  /** Pointer up (or cancel): finish the gesture and save it as one undo step (a cancel puts things back). */
  function onUp(ev, cancel) {
    if (!st) return;
    st.ptrs.delete(ev.pointerId);
    const d = st.drag; if (!d) return;
    if (d.kind === "pinch") { if (st.ptrs.size < 2) st.drag = null; return; }
    st.drag = null; st.host.classList.remove("edg-panning");
    if (d.kind === "pan") return;
    if (d.kind === "marquee") { st.marquee = null; onSelect(); return; }
    st.guides = [];
    if (d.kind === "move") { if (d.moved && !cancel) { (R.dropHooks || []).forEach(f => f(d)); commit("move"); } renderInspector(); drawUI(); return; }
    if (d.kind === "resize" || d.kind === "rotate") { if (!cancel) commit(d.kind); renderInspector(); return; }
    const tool = R.tools[d.tool || st.tool]; if (tool && tool.up) tool.up(toWorld(ev), ev, cancel, d);
  }
  /** Abandon the gesture in progress and put the elements back. */
  function cancelDrag() {
    const d = st.drag; if (!d) return; st.drag = null; st.marquee = null; st.guides = [];
    if (d.orig) d.orig.forEach((o, id) => st.els.set(id, clone(o)));
    if (d.tool && R.tools[d.tool] && R.tools[d.tool].cancel) R.tools[d.tool].cancel(d);
    drawSoon();
  }
  R.cancelDrag = cancelDrag;
  /** The cursor for what is under the pointer (handles, elements, the tool's own). */
  function hover(ev) {
    if (ev.target.closest && ev.target.closest(CHROME)) return;
    const r = st.svg.getBoundingClientRect(); const hk = st.tool === "select" ? handleAt(ev.clientX - r.left, ev.clientY - r.top) : null;
    const cur = st.space ? "grab" : st.tool === "hand" ? "grab" : hk ? (hk === "rot" ? "alias" : { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" }[hk]) : (R.tools[st.tool] && R.tools[st.tool].cursor) || "default";
    st.svg.style.cursor = cur;
    const tool = R.tools[st.tool]; if (tool && tool.hover) tool.hover(toWorld(ev), ev);
  }
  /** Wheel: pan (Shift turns vertical into horizontal), or zoom around the pointer with Ctrl / Cmd (a trackpad pinch). */
  function onWheel(ev) {
    if (!st || ev.target.closest(CHROME) || ev.target.closest(".edg-note-ed")) return;
    ev.preventDefault(); const r = st.svg.getBoundingClientRect();
    if (ev.ctrlKey || ev.metaKey) { const f = Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) * 0.012); zoomBy(f, ev.clientX - r.left, ev.clientY - r.top); return; }
    const k = ev.deltaMode === 1 ? 16 : 1; const dx = ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX, dy = ev.shiftKey && !ev.deltaX ? 0 : ev.deltaY;
    setView({ s: st.view.s, tx: st.view.tx - dx * k, ty: st.view.ty - dy * k });
  }
  /** Double-click: edit an element's text (plug-in handlers first), or with the select tool add a text element on empty space. */
  function onDbl(ev) {
    if (!st || ev.target.closest(CHROME) || ro()) return;
    const p = toWorld(ev); const id = pick(p.x, p.y);
    if (id) { if (hook("dblclick", id, p).some(Boolean)) return; st.sel = new Set([id]); onSelect(); startEdit(id); return; }
    if (st.tool === "select" && R.tools.text && R.tools.text.at) R.tools.text.at(p);
  }

  /* ======================================================================
     11. KEYBOARD (window, capture: only while the board has focus and nothing is being typed)
     ====================================================================== */
  const typing = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "") || el.isContentEditable);
  /** Switch to a tool (read-only boards only allow read-only tools), ending any edit. */
  function setTool(name) {
    if (!R.tools[name]) return; if (ro() && !R.tools[name].readOnly) return;
    endEdit(true); st.tool = name; renderChrome(); hover({ target: st.svg, clientX: -1, clientY: -1 }); announce(R.tools[name].label());
  }
  R.setTool = setTool; entryLayers(R, "edg:")("setTool"); // Layers "edg:setTool"; this file calls the plain function
  /** Arrow keys (Shift: 10 units): move the selection and what moves with it, then say its new top-left corner in the live region. */
  function nudge(dx, dy) { const ids = moveSet(); if (!ids.size) return; ids.forEach(id => moveEl(st.els.get(id), dx, dy)); commit("nudge"); sayBox([...ids], "movedTo"); }
  /** Say the selection's box after a keyboard move ("movedTo": its top-left corner) or resize ("sizeTo": its width and
   * height) in the board's polite live region, in whole world units. */
  function sayBox(ids, what) {
    st.geo = resolve(); const one = ids.length === 1 && what === "sizeTo" ? geoOf(ids[0]) : null; const b = one || contentBox(ids.filter(id => st.geo.has(id))); if (!b) return;
    const r = Math.round;
    announce(what === "movedTo" ? IT("movedTo", "Moved to {x}, {y}", { x: r(b.x), y: r(b.y) }) : IT("sizeTo", "Size {w} by {h}", { w: r(b.w), h: r(b.h) }));
  }
  /** Alt + arrow keys (Shift: 10 units): resize the selection from the keyboard. Right / Down widen / heighten it, Left / Up
   * narrow it, keeping its top-left corner (one element: through its se, e or s handle, rotated with it; a keepRatio type
   * keeps its proportions; several: their box, scaled together). Elements without resize handles are left as they are. */
  function resizeBy(dw, dh) {
    const ids = [...st.sel].filter(id => st.els.has(id) && st.geo.has(id)); const hd = handlesFor(ids); if (!hd) return;
    if (ids.length === 1) {
      const e = st.els.get(ids[0]), og = Object.assign({}, geoOf(ids[0])), t = R.types[e.type]; const keys = hd.handles.map(x => x.k);
      const k = ["se", "e", "s"].find(x => keys.includes(x)); if (!k) return;
      if (t && t.keepRatio && og.w > 0 && og.h > 0) { if (dw) dh = dw * og.h / og.w; else dw = dh * og.w / og.h; }
      const h = G.HANDLES[k]; const [px, py] = G.rotate(og.x + og.w * h[0] + (h[0] === 1 ? dw : 0), og.y + og.h * h[1] + (h[1] === 1 ? dh : 0), og.x + og.w / 2, og.y + og.h / 2, og.r || 0);
      scaleEl(e, G.resize(og, k, px, py, false, 4), og);
    } else {
      const box = contentBox(ids); if (!box) return;
      scaleGroup(ids, box, { x: box.x, y: box.y, w: Math.max(4, box.w + dw), h: Math.max(4, box.h + dh) }, id => Object.assign({}, geoOf(id)), id => st.els.get(id));
    }
    commit("resize"); renderInspector(); sayBox(ids, "sizeTo");
  }
  /** Tab / Shift+Tab: select the next or previous element in stacking order and bring it into view. */
  function cycle(dir) {
    const list = M.sortByZ([...st.els.values()]).filter(e => st.geo.has(e.id) && !(R.types[e.type] && R.types[e.type].selectable && !R.types[e.type].selectable(e)));
    if (!list.length) return; const cur = [...st.sel][0]; let i = list.findIndex(e => e.id === cur); i = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    st.sel = new Set([list[i].id]); onSelect();
    const b = bboxOf(list[i].id); const a = toScreen(b.x, b.y), z = toScreen(b.x + b.w, b.y + b.h);
    if (a.x < 0 || a.y < 0 || z.x > vw() || z.y > vh()) setView({ s: st.view.s, tx: vw() / 2 - (b.x + b.w / 2) * st.view.s, ty: vh() / 2 - (b.y + b.h / 2) * st.view.s });
  }
  /** The board's keys while it has focus and nothing is being typed (tools, undo / redo, select all, duplicate, delete, arrows to move, Alt + arrows to resize, zoom, Space to pan; plug-in keys first): Edgeless._.on.keydown, which js/whiteboard/whiteboard.js calls from its start-up window listener. @param {KeyboardEvent} ev */
  function onKey(ev) {
    if (!st || !st.host.isConnected) return;
    const ae = document.activeElement; if (!ae || !st.host.contains(ae) || typing(ev.target) || typing(ae)) return;
    if (!$q("#modalWrap").hidden || st.presenting) return;
    const k = ev.key, mod = ev.ctrlKey || ev.metaKey;
    const run = fn => { ev.preventDefault(); ev.stopImmediatePropagation(); fn(); };
    if (hook("keys", ev, k).some(Boolean)) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
    if (k === " " && !mod) { run(() => { if (!st.space) { st.space = true; st.svg.style.cursor = "grab"; } }); return; }
    if (mod && !ev.altKey) {
      const lk = k.toLowerCase();
      if (lk === "z") return run(() => undoRedo(ev.shiftKey));
      if (lk === "y") return run(() => undoRedo(true));
      if (lk === "a") return run(() => { st.sel = new Set([...st.els.keys()].filter(id => st.geo.has(id) && st.els.get(id).type !== "mmnode")); onSelect(); });
      if (lk === "d") return run(duplicate);
      if (k === "=" || k === "+") return run(() => zoomBy(1.25));
      if (k === "-") return run(() => zoomBy(0.8));
      if (k === "0") return run(() => zoomBy(1 / st.view.s));
      return;
    }
    if (ev.altKey && !mod && k.startsWith("Arrow") && st.sel.size && !ro()) { const n = ev.shiftKey ? 10 : 1; return run(() => resizeBy(k === "ArrowRight" ? n : k === "ArrowLeft" ? -n : 0, k === "ArrowDown" ? n : k === "ArrowUp" ? -n : 0)); }
    if (ev.altKey) return;
    if (k === "Escape") return run(() => { if (st.drag) cancelDrag(); else if (st.tool !== "select") setTool("select"); else if (st.sel.size) { st.sel.clear(); st.enteredGroup = false; onSelect(); } else st.host.blur(); });
    if ((k === "Delete" || k === "Backspace") && st.sel.size) return run(() => remove([...st.sel]));
    if (k === "Enter" && st.sel.size === 1) return run(() => startEdit([...st.sel][0]));
    if (k === "Tab") return run(() => cycle(ev.shiftKey ? -1 : 1));
    if (k.startsWith("Arrow") && st.sel.size && !ro()) { const n = ev.shiftKey ? 10 : 1; return run(() => nudge(k === "ArrowLeft" ? -n : k === "ArrowRight" ? n : 0, k === "ArrowUp" ? -n : k === "ArrowDown" ? n : 0)); }
    if (k === "!" || (ev.shiftKey && ev.code === "Digit1")) return run(fitAll);
    if (k === "@" || (ev.shiftKey && ev.code === "Digit2")) return run(fitSel);
    const tool = Object.keys(R.tools).find(n => R.tools[n].key && R.tools[n].key.toLowerCase() === k.toLowerCase() && (!!R.tools[n].shift === ev.shiftKey));
    if (tool) return run(() => setTool(tool));
  }
  R.on.keydown = onKey; // js/whiteboard/whiteboard.js listens at start-up (window, capture), so the board keeps its place before later key handlers
  R.on.keyup = ev => { if (st && ev.key === " " && st.space) { st.space = false; st.svg.style.cursor = ""; } };
  window.addEventListener("resize", () => { if (st) { sizeHost(); applyView(); } });
  window.addEventListener("pagehide", () => saveView());

  /* ---------- clipboard (copy, cut, paste: the system clipboard, so it works between boards) ---------- */
  const active = () => !!st && st.host.isConnected && document.activeElement && st.host.contains(document.activeElement) && !typing(document.activeElement);
  R.on.copy = ev => { if (!active() || !st.sel.size) return; const d = copyData([...st.sel]); ev.clipboardData.setData("text/plain", JSON.stringify({ [MARK]: 1, elements: d })); ev.preventDefault(); st.clip = d; announce(IT("copied", "{n, plural, one {Copied # element} other {Copied # elements}}", { n: d.length })); };
  R.on.cut = ev => { if (!active() || !st.sel.size || ro()) return; const d = copyData([...st.sel]); ev.clipboardData.setData("text/plain", JSON.stringify({ [MARK]: 1, elements: d })); ev.preventDefault(); st.clip = d; remove([...st.sel], { toast: false }); };
  R.on.paste = ev => {
    if (!active() || ro()) return; const cd = ev.clipboardData; if (!cd) return;
    const files = [...(cd.files || [])].filter(f => /^image\//.test(f.type));
    if (files.length && R.insertImages) { ev.preventDefault(); R.insertImages(files, viewCentre()); return; }
    const txt = cd.getData("text/plain") || "";
    if (txt.length > 8e6) return;
    let data = null; try { const o = SafeJSON.or(txt, null, { maxBytes: 8388608, maxDepth: 32 }); if (o && o[MARK] && Array.isArray(o.elements)) data = o.elements; } catch (e) { /* not ours */ }
    ev.preventDefault();
    if (data) { pasteEls(data, { at: viewCentre() }); return; }
    if (hook("paste", txt).some(Boolean)) return;
    if (txt.trim() && R.tools.text && R.tools.text.at) R.tools.text.at(viewCentre(), txt.slice(0, M.MAX_TEXT));
  };

  /* ======================================================================
     12. MENUS, ACTIONS
     ====================================================================== */
  function closeMenus() { if (!st) return; st.host.querySelectorAll(".edg-menu").forEach(m => m.remove()); st.host.querySelectorAll(".edg-popv").forEach(m => { m.hidden = true; }); }
  R.closeMenus = closeMenus;
  /** A popup menu at screen point (x, y) (relative to the board). items: [[label, act, v?] | "-"] */
  function menuAt(x, y, items, label) {
    closeMenus(); const m = document.createElement("div"); m.className = "edg-menu"; m.setAttribute("role", "menu"); m.setAttribute("aria-label", label || IT("menu", "Actions"));
    m.innerHTML = items.filter(Boolean).map(it => (it === "-" ? '<hr>' : `<button type="button" role="menuitem" class="edg-mi" data-act="${esc(it[1])}"${it[2] != null ? ` data-v="${esc(it[2])}"` : ""}${it[3] ? " disabled" : ""}>${esc(it[0])}</button>`)).join("");
    st.host.appendChild(m); const r = st.host.getBoundingClientRect();
    const left = Math.max(4, Math.min(x - r.left, r.width - m.offsetWidth - 4)), top = Math.max(4, Math.min(y - r.top, r.height - m.offsetHeight - 4));
    m.style.left = left + "px"; m.style.top = top + "px"; const f = m.querySelector("button:not([disabled])"); if (f) f.focus();
    m.addEventListener("keydown", ev => { const bs = [...m.querySelectorAll("button:not([disabled])")]; const i = bs.indexOf(document.activeElement); if (ev.key === "ArrowDown") { ev.preventDefault(); (bs[i + 1] || bs[0]).focus(); } else if (ev.key === "ArrowUp") { ev.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); } else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeMenus(); st.host.focus(); } });
    return m;
  }
  R.menuAt = menuAt;
  /** The board's context menu at a screen point: copy, duplicate, delete, arrange, plug-in items, or paste and select all on empty space. */
  function openMenu(x, y) {
    const sel = selEls();
    const items = [];
    if (sel.length && !ro()) items.push([IT("copy", "Copy") + " (Ctrl+C)", "edg-copy"], [IT("duplicate", "Duplicate") + " (Ctrl+D)", "edg-dup"]);
    if (!ro() && (st.clip || navigator.clipboard)) items.push([IT("paste", "Paste") + " (Ctrl+V)", "edg-paste"]);
    hook("menu", sel).forEach(l => { if (l && l.length) items.push("-", ...l); });
    if (sel.length && !ro()) items.push("-", [IT("delete", "Delete") + " (Delete)", "edg-del"]);
    if (!items.length) items.push([IT("zoomFit", "Zoom to fit"), "edg-zoom", "fit"]);
    menuAt(x, y, items);
  }
  ACT["edg-menu"] = el => { const r = el.getBoundingClientRect(); openMenu(r.left, r.bottom + 4); };
  ACT["edg-tool"] = (el, e, c) => { setTool(c.v); st.host.focus({ preventScroll: true }); };
  actLayers("edg-tool");
  ACT["edg-zoom"] = (el, e, c) => { if (c.v === "in") zoomBy(1.25); else if (c.v === "out") zoomBy(0.8); else if (c.v === "fit") fitAll(); else if (c.v === "sel") fitSel(); else zoomBy(1 / st.view.s); };
  ACT["edg-undo"] = () => undoRedo(false);
  ACT["edg-redo"] = () => undoRedo(true);
  ACT["edg-mini"] = () => { st.mini = !st.mini; lsSet("edg-mini-v1", st.mini); renderChrome(); drawMini(); };
  ACT["edg-dup"] = () => { closeMenus(); duplicate(); };
  ACT["edg-del"] = () => { closeMenus(); remove([...st.sel]); };
  ACT["edg-copy"] = () => { closeMenus(); const d = copyData([...st.sel]); st.clip = d; const t = JSON.stringify({ [MARK]: 1, elements: d }); Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(t)).catch(() => {}); toast(IT("copied", "{n, plural, one {Copied # element} other {Copied # elements}}", { n: d.length })); };
  ACT["edg-paste"] = async () => {
    closeMenus(); let data = null;
    try { const t = navigator.clipboard ? await navigator.clipboard.readText() : ""; const o = SafeJSON.or(t, null, { maxBytes: 8388608, maxDepth: 32 }); if (o && o[MARK]) data = o.elements; } catch (e) { /* not readable */ }
    pasteEls(data || st.clip || [], { at: viewCentre() });
  };
  ACT["edg-pop"] = el => { const k = el.dataset.v; const pop = st.host.querySelector(`.edg-popv[data-pop="${CSS.escape(k)}"]`); const open = pop && pop.hidden; closeMenus(); if (pop && open) { pop.hidden = false; const b = pop.querySelector("button"); if (b) b.focus(); } };
  ACT["edg-set"] = el => { closeMenus(); setStyle(el.dataset.k, el.dataset.v); };
  ACT["edg-setsel"] = el => setStyle(el.dataset.k, el.value);
  actLayers("edg-setsel");
  ACT["edg-mode"] = (el, e, c) => setMode(el.dataset.pid || (st && st.pid) || c.id, c.v);
  /** Switch a page between Page (doc) and Edgeless mode. The first switch to edgeless puts the page's text on the canvas as
   * a note (edgeless-notes.js R.onFirstEdgeless). */
  function setMode(pid, mode) {
    const p = AFP.get(pid); if (!p || p.locked) return;
    if (mode === "edgeless") {
      const patch = { mode: "edgeless" }; if (!Array.isArray(p.edgeless)) patch.edgeless = [];
      if (R.onFirstEdgeless && !(Array.isArray(p.edgeless) && p.edgeless.length)) patch.edgeless = R.onFirstEdgeless(p);
      AFP.update(pid, patch);
    } else { if (st && st.pid === pid) { endEdit(true); } AFP.update(pid, { mode: "doc" }); destroy(); }
    headKeyReset(); go("page-" + pid);
  }
  R.setMode = setMode;
  const headKeyReset = () => { headKey = null; }; // js/core/ui-base.js: re-render the header for the new mode
  // live title edits
  document.addEventListener("input", ev => { const el = ev.target; if (!el || !el.dataset || !el.dataset.edgTitle) return; const p = AFP.get(el.dataset.edgTitle); if (p && !p.locked) { AFP.update(p.id, { title: el.value.slice(0, 300) }, true); const tt = $q("#topTitle"); if (tt) tt.textContent = AFP.titleOf(p); } });
  document.addEventListener("keydown", ev => { if (ev.target && ev.target.dataset && ev.target.dataset.edgTitle && ev.key === "Enter") { ev.preventDefault(); st && st.host.focus(); } });
  document.addEventListener("pointerdown", ev => { if (st && !st.host.contains(ev.target)) { st.wantFocus = false; closeMenus(); } }, true);

  /* ======================================================================
     13. ROUTES: page-<id> of a page in edgeless mode; page-<id>~<elementId> opens the board focused on an element
     ====================================================================== */
  // the route, the Page / Edgeless switch and the mount on render are in js/whiteboard/whiteboard.js (start-up)
  BODY["edg-page"] = m => `<div class="edg-slot" data-edg-slot="${esc(m.pageId)}"></div>`;
  // another device's edit (or an import, a restore) of the open board: reload the working copies unless a gesture runs
  Store.on("change", cs => {
    if (!st) return;
    const hit = cs.ops.some(op => op.coll === "pages" && (op.id === st.pid || op.kind === "replace"));
    if (!hit) return; const p = page(); if (!p) return;
    if (p.edgeless !== st.src) { if (st.drag || st.edit) { st.stale = true; return; } st.src = null; const sel = st.sel; syncFromPage(); st.sel = new Set([...sel].filter(id => st.els.has(id))); drawSoon(); renderInspector(); }
    themeClass();
  });

  /* ======================================================================
     14. TOOLS: select and hand (the rest: edgeless-elements.js and later)
     ====================================================================== */
  R.tools.select = { key: "V", icon: "edgSelect", label: () => IT("tSelect", "Select"), readOnly: true };
  R.tools.hand = { key: "H", icon: "edgHand", label: () => IT("tHand", "Hand"), cursor: "grab", readOnly: true };
  R.toolbar.push("select", "hand");
  /* the simplest creation tool: drag (or click) a box, used by shapes, frames, notes … */
  R.boxTool = (o) => ({
    key: o.key, shift: o.shift, icon: o.icon, label: o.label, cursor: "crosshair", sub: o.sub,
    down(p) { st.drag = { kind: "tool", tool: o.name, start: p, el: null }; },
    move(p, ev) {
      const d = st.drag; const w = p.x - d.start.x, h = p.y - d.start.y;
      if (!d.el) { if (Math.hypot(w, h) * st.view.s < 4) return; d.el = o.make({ x: d.start.x, y: d.start.y, w: 1, h: 1 }); d.el.z = nextZ(); st.els.set(d.el.id, d.el); }
      let W = Math.abs(w), H = Math.abs(h); if (ev.shiftKey) W = H = Math.max(W, H);
      Object.assign(d.el, { x: w < 0 ? d.start.x - W : d.start.x, y: h < 0 ? d.start.y - H : d.start.y, w: Math.max(4, W), h: Math.max(4, H) });
      drawSoon();
    },
    up(p, ev, cancel, d0) {
      const d = d0 || {}; let e = d.el;
      if (cancel) { if (e) st.els.delete(e.id); drawSoon(); return; }
      if (!e) { const sz = o.size || [160, 100]; e = o.make({ x: p.x - sz[0] / 2, y: p.y - sz[1] / 2, w: sz[0], h: sz[1] }); e.z = nextZ(); st.els.set(e.id, e); }
      if (o.after) o.after(e);
      st.sel = new Set([e.id]); if (!o.stay) st.tool = "select";
      commit("add " + e.type); renderChrome(); onSelect();
      if (o.edit) startEdit(e.id);
    },
  });
  R.tools.shape = R.boxTool({
    name: "shape", key: "S", icon: "edgShape", label: () => IT("tShape", "Shape"),
    make: b => ({ id: newEid(), type: "shape", kind: st.sub.shape || "rect", x: b.x, y: b.y, w: b.w, h: b.h, style: R.defStyle("shape") }),
    sub: () => M.SHAPES.map(k => btn("edg-sub", null, IT("shape." + k, k), { v: "shape:" + k, text: IT("shape." + k, k), on: (st.sub.shape || "rect") === k, pressed: (st.sub.shape || "rect") === k })).join(""),
  });
  R.toolbar.push("shape");
  ACT["edg-sub"] = (el, e, c) => { const [tool, v] = String(c.v).split(":"); st.sub[tool] = v; renderChrome(); st.host.focus({ preventScroll: true }); };
  actLayers("edg-sub");

  /* ======================================================================
     15. STYLES (shared tokens only; light / dark; 400 px)
     ====================================================================== */
  addStyle(`
body.edg-on .view{padding:0;max-width:none} body.edg-on .scroll{overflow:hidden}
.edg{position:relative;overflow:hidden;width:100%;height:600px;background:var(--edg-bg);outline:none;touch-action:none;user-select:none;-webkit-user-select:none;color:var(--fg);
  --edg-bg:var(--bg);--edg-dot:color-mix(in srgb,var(--fg) 18%,transparent);--edg-ui:var(--accent);--edg-mini-el:color-mix(in srgb,var(--fg) 35%,transparent);--edg-frame:color-mix(in srgb,var(--fg) 4%,transparent);
  --edg-s-black:#1f2328;--edg-s-white:#ffffff;--edg-s-grey:#7c838d;--edg-s-red:#d93d42;--edg-s-orange:#e5640f;--edg-s-yellow:#c99a00;--edg-s-green:#26915c;--edg-s-teal:#0e8f81;--edg-s-blue:#3e63dd;--edg-s-purple:#8445bc;--edg-s-pink:#c73a8f;--edg-s-brown:#8f6748;
  --edg-f-black:#1f2328;--edg-f-white:#ffffff;--edg-f-grey:#e8eaed;--edg-f-red:#ffdedf;--edg-f-orange:#ffe4cc;--edg-f-yellow:#fff1a8;--edg-f-green:#d3f3e1;--edg-f-teal:#c9f1ec;--edg-f-blue:#dbe3ff;--edg-f-purple:#ecdcfb;--edg-f-pink:#fbdcee;--edg-f-brown:#eedfd1}
${[":root[data-theme=dark] .edg:not(.edg-light)", ".edg.edg-dark"].join(",")}{--edg-bg:#16181c;--edg-dot:rgba(255,255,255,.16);
  --edg-s-black:#e9ebee;--edg-s-white:#1d2025;--edg-s-grey:#9aa1ab;--edg-s-red:#ff6b6f;--edg-s-orange:#ff8d47;--edg-s-yellow:#f1c232;--edg-s-green:#4cc38a;--edg-s-teal:#3bc4b3;--edg-s-blue:#7d9bff;--edg-s-purple:#b88cf0;--edg-s-pink:#f07cc0;--edg-s-brown:#c79c7a;
  --edg-f-black:#e9ebee;--edg-f-white:#22262c;--edg-f-grey:#33373e;--edg-f-red:#4b2427;--edg-f-orange:#4d3020;--edg-f-yellow:#4a4119;--edg-f-green:#1f3d2e;--edg-f-teal:#173d39;--edg-f-blue:#232f55;--edg-f-purple:#36274c;--edg-f-pink:#472340;--edg-f-brown:#3f3126}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .edg:not(.edg-light){--edg-bg:#16181c;--edg-dot:rgba(255,255,255,.16);
  --edg-s-black:#e9ebee;--edg-s-white:#1d2025;--edg-s-grey:#9aa1ab;--edg-s-red:#ff6b6f;--edg-s-orange:#ff8d47;--edg-s-yellow:#f1c232;--edg-s-green:#4cc38a;--edg-s-teal:#3bc4b3;--edg-s-blue:#7d9bff;--edg-s-purple:#b88cf0;--edg-s-pink:#f07cc0;--edg-s-brown:#c79c7a;
  --edg-f-black:#e9ebee;--edg-f-white:#22262c;--edg-f-grey:#33373e;--edg-f-red:#4b2427;--edg-f-orange:#4d3020;--edg-f-yellow:#4a4119;--edg-f-green:#1f3d2e;--edg-f-teal:#173d39;--edg-f-blue:#232f55;--edg-f-purple:#36274c;--edg-f-pink:#472340;--edg-f-brown:#3f3126}}
.edg.edg-light{--edg-bg:#fbfbfa}
.edg:focus-visible{box-shadow:inset 0 0 0 2px var(--accent)}
.edg-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.edg-svg *{pointer-events:none}
.edg-dot{fill:var(--edg-dot)} .edg-nogrid .edg-gridr{display:none} .edg-gridon .edg-dot{fill:color-mix(in srgb,var(--fg) 30%,transparent)}
.edg-erasing{opacity:.25}
.edg-zooming .edg-layer{text-rendering:optimizeSpeed;shape-rendering:optimizeSpeed}
.edg-tiny .edg-layer text{display:none}
.edg-sel{fill:none;stroke:var(--edg-ui);stroke-width:1.5} .edg-sel-lock{stroke-dasharray:4 3}
.edg-selbox{fill:none;stroke:var(--edg-ui);stroke-width:1;stroke-dasharray:5 4}
.edg-hd{fill:var(--surface);stroke:var(--edg-ui);stroke-width:1.5} .edg-rot{fill:var(--edg-ui)}
.edg-marq{fill:color-mix(in srgb,var(--accent) 10%,transparent);stroke:var(--edg-ui);stroke-width:1}
.edg-guide{stroke:#e5484d;stroke-width:1;stroke-dasharray:4 3}
.edg-html{position:absolute;left:0;top:0;transform-origin:0 0;width:0;height:0}
.edg-h{position:absolute;box-sizing:border-box;pointer-events:none}
.edg-top{position:absolute;left:8px;right:8px;top:8px;display:flex;gap:8px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;pointer-events:none}
.edg-top>*{pointer-events:auto}
.edg-tl,.edg-tr{display:flex;gap:4px;align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:3px;box-shadow:var(--shadow);max-width:100%;overflow-x:auto}
.edg-title{border:0;background:transparent;font:600 14px var(--f-body);color:var(--fg);padding:5px 6px;width:min(220px,40vw);min-width:60px;outline:none}
.edg-title:focus{background:var(--surface-2);border-radius:6px}
.edg-seg{display:flex;background:var(--surface-2);border-radius:8px;padding:2px}
.edg-b{display:inline-flex;align-items:center;gap:4px;padding:6px;border-radius:7px;color:var(--muted);background:transparent;border:0;font:500 12px var(--f-body);cursor:pointer;white-space:nowrap;min-width:30px;min-height:30px;justify-content:center}
.edg-b:hover{background:var(--surface-2);color:var(--fg)} .edg-b.on{background:var(--accent-soft);color:var(--accent)} .edg-b:disabled{opacity:.4;cursor:default}
.edg-b:focus-visible,.edg-mi:focus-visible,.edg-swatch:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.edg-b .i{width:18px;height:18px}
.edg-tools{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);display:flex;gap:2px;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:4px;box-shadow:var(--shadow);max-width:calc(100% - 24px);overflow-x:auto;scrollbar-width:thin}
.edg-sub{position:absolute;left:50%;bottom:62px;transform:translateX(-50%);display:flex;gap:2px;flex-wrap:wrap;justify-content:center;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:3px;box-shadow:var(--shadow);max-width:calc(100% - 24px)}
.edg-zoom{position:absolute;right:10px;bottom:12px;display:flex;gap:2px;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:3px;box-shadow:var(--shadow)}
.edg-zpct{min-width:48px;font-variant-numeric:tabular-nums}
.edg-mini{position:absolute;left:10px;bottom:12px;width:160px;height:110px;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);cursor:pointer}
.edg-insp{position:absolute;left:50%;top:56px;transform:translateX(-50%);display:flex;gap:3px;align-items:center;flex-wrap:wrap;justify-content:center;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:4px;box-shadow:var(--shadow);max-width:calc(100% - 16px);z-index:2}
.edg-sep{width:1px;align-self:stretch;background:var(--line);margin:2px}
.edg-selc{font:12px var(--f-body);background:var(--surface-2);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:4px;max-width:110px}
.edg-pick{position:relative;display:inline-flex}
.edg-sw{display:inline-block;width:16px;height:16px;border-radius:50%;border:1px solid var(--line)}
.edg-popv{position:absolute;top:36px;left:0;display:grid;grid-template-columns:repeat(5,26px);gap:4px;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:6px;box-shadow:var(--shadow);z-index:5}
.edg-popv[hidden]{display:none}
.edg-swatch{width:26px;height:26px;border-radius:50%;border:1px solid var(--line);cursor:pointer;color:var(--muted);font-size:12px;padding:0} .edg-swatch.on{box-shadow:0 0 0 2px var(--accent)}
.edg-menu{position:absolute;z-index:20;min-width:190px;max-width:calc(100% - 8px);background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;display:flex;flex-direction:column}
.edg-menu hr{border:0;border-top:1px solid var(--line);margin:4px 2px;width:auto}
.edg-mi{text-align:left;padding:7px 10px;border-radius:6px;background:transparent;border:0;color:var(--fg);font:13px var(--f-body);cursor:pointer} .edg-mi:hover{background:var(--surface-2)} .edg-mi:disabled{opacity:.45}
.edg-edit{position:absolute;z-index:6;resize:none;border:1.5px solid var(--accent);border-radius:4px;background:color-mix(in srgb,var(--surface) 92%,transparent);color:var(--fg);padding:4px 6px;line-height:1.3;outline:none;box-sizing:border-box;overflow:hidden}
.edg-panning .edg-svg{cursor:grabbing!important}
.sr-edg{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.edg-ro .edg-tools{opacity:.85}
@media (max-width:640px){.edg-mini{display:none}.edg-title{width:110px}.edg-insp{top:96px}.edg-tools{bottom:8px}.edg-zoom{bottom:62px;right:6px}.edg-sub{bottom:58px}}
`);

  /* ======================================================================
     16. LOOK: the board's own theme (page.edgelessTheme: auto / light / dark) and the look-and-feel modes
     ====================================================================== */
  ICONS.edgTheme = '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>';
  const THEMES = ["auto", "light", "dark"];
  const themeLabel = t => ({ auto: IT("themeAuto", "Board theme: follows the app"), light: IT("themeLight", "Board theme: light"), dark: IT("themeDark", "Board theme: dark") }[t]);
  R.hooks.topbar.push(() => { const p = page(); const t = (p && p.edgelessTheme) || "auto"; return btn("edg-theme", "edgTheme", themeLabel(t), { on: t !== "auto", pressed: t !== "auto", disabled: ro() }); });
  ACT["edg-theme"] = () => { const p = page(); if (!p || ro()) return; const t = THEMES[(THEMES.indexOf(p.edgelessTheme || "auto") + 1) % 3]; AFP.update(p.id, { edgelessTheme: t }); themeClass(); renderChrome(); drawMini(); announce(themeLabel(t)); };
  // the look-and-feel modes (js/settings/look-and-feel.js) restyle the shared tokens the board uses; a few shapes follow their tools
  addStyle(`body.lf-appflowy .edg-tools,body.lf-appflowy .edg-tl,body.lf-appflowy .edg-tr{border-radius:999px}
body.lf-todoist .edg-tools,body.lf-mstodo .edg-tools{border-radius:8px}body.lf-mindwtr .edg-b.on{background:var(--accent);color:var(--accent-ink)}`);

  /* ======================================================================
     17. STANDALONE SVG (presentation, export): the same markup with colours resolved, no scripts, no outside links
     ====================================================================== */
  /** Defence in depth for markup leaving the app: drops script / foreignObject / event attributes and any href that is
   * not a data: picture or a local fragment (the renderers already escape every text and URL). */
  function svgSafe(svg) {
    return String(svg)
      .replace(/<script[\s\S]*?<\/script\s*>/gi, "").replace(/<script\b[^>]*\/?>/gi, "")
      .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "")
      .replace(/\s(on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\s((?:xlink:)?href)\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, a, q, d1, d2) => { const v = d1 != null ? d1 : d2; return /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(v) || /^#[\w-]+$/.test(v) ? m : ""; });
  }
  /** The board (or the elements in ids, or the area box) as a standalone SVG string: {svg, box}. */
  function toSvg(o = {}) {
    if (!st) return null;
    st.geo = resolve();
    const all = M.sortByZ([...st.els.values()]).filter(e => st.geo.has(e.id) && (!o.ids || o.ids.has(e.id)));
    const box0 = o.box || G.union(all.map(e => bboxOf(e.id)).filter(Boolean)) || { x: 0, y: 0, w: 400, h: 300 };
    const pad = o.pad == null ? 40 : o.pad; const b = { x: box0.x - pad, y: box0.y - pad, w: box0.w + 2 * pad, h: box0.h + 2 * pad };
    const ctx = { resolved: true, editing: null, st };
    const els = o.box ? all.filter(e => { const bb = bboxOf(e.id); return bb && G.intersects(bb, b); }) : all;
    let body = ""; els.forEach(e => { const t = R.types[e.type]; if (!t) return; try { body += t.render(e, st.geo.get(e.id), ctx) || ""; } catch (x) { console.error(x); } });
    const bg = (getComputedStyle(st.host).getPropertyValue("--edg-bg") || "").trim() || "#ffffff";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f2(b.x)} ${f2(b.y)} ${f2(b.w)} ${f2(b.h)}" width="${Math.round(b.w)}" height="${Math.round(b.h)}">${o.bg === false ? "" : `<rect x="${f2(b.x)}" y="${f2(b.y)}" width="${f2(b.w)}" height="${f2(b.h)}" fill="${esc(/^[#a-z0-9(),.% ]+$/i.test(bg) ? bg : "#ffffff")}"/>`}${body}</svg>`;
    return { svg: svgSafe(svg), box: b };
  }
  /** The standalone SVG of any board (mounted or not): a page's frame picture, a published board (o as for toSvg). */
  function svgOf(pid, o = {}) {
    const p = AFP.get(pid); if (!p || !Array.isArray(p.edgeless) || !p.edgeless.length) return null;
    if (st && st.pid === pid) return toSvg(o);
    const keep = st; try { st = create(p); syncFromPage(); return toSvg(o); } catch (e) { return null; } finally { st = keep; }
  }
  R.svgSafe = svgSafe; R.toSvg = toSvg; R.svgOf = svgOf;

  /* test / plug-in hooks */
  /** The selected elements, in selection order ([] with no board open); R.selected for the other whiteboard files. */
  function selEls() { return st ? [...st.sel].map(id => st.els.get(id)).filter(Boolean) : []; }
  R.selected = selEls;
  R.draw = draw; R.drawSoon = drawSoon; R.drawUI = drawUI; R.commit = commit; R.select = select; R.onSelect = onSelect; R.add = add; R.remove = remove; R.newId = newEid; R.nextZ = nextZ; R.topZ = topZ;
  R.geo = geoOf; R.box = bboxOf; R.contentBox = contentBox; R.toWorld = toWorld; R.toScreen = toScreen; R.colour = colour; R.textSvg = textSvg; R.wrap = wrap; R.textWidth = textWidth; R.FONTS = FONTS;
  R.dashArr = dashArr; R.rotAttr = rotAttr; R.f2 = f2; R.page = page; R.ro = ro; R.setView = setView; R.fitBox = fitBox; R.fitAll = fitAll; R.zoomBy = zoomBy; R.vw = vw; R.vh = vh;
  R.undoRedo = undoRedo; R.copyData = copyData; R.duplicate = duplicate; R.lsGet = lsGet; R.lsSet = lsSet; R.clone = clone; R.setStyle = setStyle; R.mount = mount; R.destroy = destroy; R.MARK = MARK;
  Object.defineProperty(R, "st", { get: () => st });
  Object.defineProperties(Edgeless, Object.getOwnPropertyDescriptors({ mount, destroy, setMode, get state() { return st; }, framesToSlides: () => M.framesToSlides(st ? [...st.els.values()] : []) }));
})();
