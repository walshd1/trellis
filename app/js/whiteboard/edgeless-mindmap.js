/* Edgeless whiteboards: mind maps (prefix edg) — edgeless-mindmap.js. CONTRACT.md "Edgeless whiteboards"; tests EDG-4x.
 * Clean-room (AFFiNE behaviour only).
 * A mind map is a root element (type "mindmap": text, x / y, layout, style ms) and node elements (type "mmnode": text,
 * map = root id, parent, ord = sibling order key, collapsed). Every node is its own element, so two devices adding or
 * editing different nodes merge. Positions are not stored: the layout (lib/edgeless-geom.js mindLayout: right, left,
 * balanced, radial) places the nodes from the tree each time it is drawn, and the whole map moves with its root.
 * Keys on a selected node: Tab adds a child, Enter a sibling, F2 edits, Ctrl+. collapses / expands, arrows move between
 * nodes, Delete removes the node and what hangs off it. Drag a node onto another to re-parent it. Outline: copy a map as a
 * bulleted list, or build one from a list (modal, or pasting a bulleted list onto the board). */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, G = R.G, IT = R.IT, f2 = R.f2;
  const st = () => R.st;
  const BRANCH = ["blue", "orange", "green", "purple", "pink", "teal", "red", "brown"];
  const STYLES = () => [[0, IT("ms.0", "Classic")], [1, IT("ms.1", "Colourful")], [2, IT("ms.2", "Outline")], [3, IT("ms.3", "Bold")]];
  const LAYOUTS = () => M.LAYOUTS.map(l => [l, IT("layout." + l, { right: "Right", left: "Left", balanced: "Balanced", radial: "Radial" }[l])]);
  const fsOf = e => (e.type === "mindmap" ? 20 : 16);
  /** A node's size from its text (wrapped at 260). */
  function sizeOf(e) {
    const fs = fsOf(e); const t = e.text || " "; const w = Math.min(280, Math.max(e.type === "mindmap" ? 120 : 70, Math.max(...String(t).split("\n").map(l => R.textWidth(l, fs, "sans"))) + 30));
    const lines = R.wrap(t, fs, "sans", w - 24).length; return { w: Math.ceil(w), h: Math.ceil(lines * fs * 1.3 + 18) };
  }
  /** Map root id → {kids, branch: id → top-level branch index, layout: Map}. Rebuilt on every resolve. */
  let maps = new Map();
  R.hooks.resolve.push(geo => {
    const s = st(); const list = [...s.els.values()]; maps = new Map();
    list.filter(e => e.type === "mindmap").forEach(root => {
      const kids = M.mindChildren(list, root.id); const sizes = new Map();
      sizes.set(root.id, sizeOf(root)); kids.forEach(l => l.forEach(n => sizes.set(n.id, sizeOf(n))));
      const lay = G.mindLayout({ id: root.id, x: root.x || 0, y: root.y || 0 }, kids, sizes, root.layout || "right");
      const branch = new Map(); (kids.get(root.id) || []).forEach((c, i) => { const walk = (n, d) => { branch.set(n.id, i); if (d < 60) (kids.get(n.id) || []).forEach(k => walk(k, d + 1)); }; walk(c, 0); });
      maps.set(root.id, { kids, branch, lay });
      lay.forEach((b, id) => geo.set(id, { x: b.x, y: b.y, w: b.w, h: b.h, r: 0 }));
    });
    // nodes whose map is gone, or hidden under a collapsed node, are not drawn
  });
  const infoOf = e => maps.get(e.type === "mindmap" ? e.id : e.map);
  const branchColour = e => { const m = infoOf(e); const i = m && m.branch.has(e.id) ? m.branch.get(e.id) : 0; return BRANCH[i % BRANCH.length]; };
  /** The SVG of a mind-map node or root: its shape and colour by the map's style (ms) and branch, its text, the branch line to its parent and the collapse toggle. */
  function nodeSvg(e, g, c) {
    const m = infoOf(e); const root = st().els.get(e.type === "mindmap" ? e.id : e.map); const ms = (root && root.ms) || 0; const isRoot = e.type === "mindmap";
    const bc = branchColour(e); const col = (v, role) => R.colour(v, role, c.resolved);
    let h = "";
    // the edge from the parent
    if (!isRoot && m) {
      const L = m.lay.get(e.id), P = m.lay.get(L.parent); if (P) {
        const radial = root && root.layout === "radial"; const side = L.side || 1;
        const sx = radial ? P.x + P.w / 2 : side > 0 ? P.x + P.w : P.x, sy = P.y + P.h / 2, ex = radial ? g.x + g.w / 2 : side > 0 ? g.x : g.x + g.w, ey = g.y + g.h / 2;
        const dx = radial ? 0 : (ex - sx) / 2;
        h += `<path d="M${f2(sx)} ${f2(sy)}C${f2(sx + dx)} ${f2(sy)} ${f2(ex - dx)} ${f2(ey)} ${f2(ex)} ${f2(ey)}" fill="none" stroke="${ms === 2 ? col("grey", "stroke") : col(bc, "stroke")}" stroke-width="${ms === 3 ? 3 : 2}" stroke-linecap="round"/>`;
      }
    }
    const rx = Math.min(g.h / 2, 12);
    let fill, stroke, sw = 2, tcol = "black";
    if (isRoot) { fill = ms === 3 ? col("black", "fill") : ms === 2 ? "none" : col("blue", "fill"); stroke = ms === 3 ? "none" : col("blue", "stroke"); tcol = ms === 3 ? "white" : "black"; }
    else if (ms === 1) { fill = col(bc, "fill"); stroke = "none"; }
    else if (ms === 2) { fill = "none"; stroke = "none"; }
    else { fill = col("white", "fill"); stroke = col(bc, "stroke"); sw = ms === 3 ? 2.5 : 1.5; }
    h += `<rect x="${f2(g.x)}" y="${f2(g.y)}" width="${f2(g.w)}" height="${f2(g.h)}" rx="${f2(rx)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    if (ms === 2 && !isRoot) h += `<path d="M${f2(g.x)} ${f2(g.y + g.h)}H${f2(g.x + g.w)}" stroke="${col(bc, "stroke")}" stroke-width="2"/>`;
    if (c.editing !== e.id) h += R.textSvg(e.text || "", g, { fs: fsOf(e), color: tcol, align: "center" }, { pad: 12, resolved: c.resolved, weight: isRoot ? 600 : 0 });
    // collapse toggle
    const kids = m ? m.kids.get(e.id) || [] : [];
    if (!isRoot && kids.length && !c.resolved) { const t = toggleAt(e, g); h += `<circle cx="${f2(t.x)}" cy="${f2(t.y)}" r="8" fill="${col("white", "fill")}" stroke="${col(bc, "stroke")}" stroke-width="1.5"/><text x="${f2(t.x)}" y="${f2(t.y + 4)}" font-size="11" text-anchor="middle" fill="${col(bc, "stroke")}" font-family="${esc(R.FONTS.sans)}">${e.collapsed ? kids.length : "−"}</text>`; }
    return h;
  }
  /** Where a node's collapse toggle sits: beside the node on the side its branch grows. */
  function toggleAt(e, g) { const m = infoOf(e); const L = m && m.lay.get(e.id); const side = L ? L.side || 1 : 1; return { x: side > 0 ? g.x + g.w + 12 : g.x - 12, y: g.y + g.h / 2 }; }
  const common = {
    render: nodeSvg, noRotate: true, noHandles: true, edit: { field: "text", multi: false, align: "center", after: (e, how) => { if (how === "tab") addChild(e); } }, editFs: fsOf,
  };
  R.types.mindmap = Object.assign({}, common, { label: () => IT("t.mindmap", "Mind map") });
  R.types.mmnode = Object.assign({}, common, {
    label: () => IT("t.mmnode", "Mind map node"),
    down(e, p) {
      const g = st().geo.get(e.id); const t = toggleAt(e, g);
      if ((infoOf(e) && (infoOf(e).kids.get(e.id) || []).length) && Math.hypot(p.x - t.x, p.y - t.y) <= 11 / st().view.s) { toggle(e); return true; }
      if (R.ro() || e.locked) return false;
      st().sel = new Set([e.id]); R.onSelect();
      st().drag = { kind: "tool", tool: "mmdrag", el: e, start: p, moved: false }; return true;
    },
  });
  // node dragging: a ghost follows the pointer; dropping on another node of the same map re-parents
  R.tools.mmdrag = {
    label: () => "", move(p) { const d = st().drag; if (!d) return; if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) * st().view.s < 4) return; d.moved = true; d.at = p; d.target = dropTarget(d.el, p); R.drawUI(); },
    up(p, ev, cancel, d) {
      if (!d || !d.moved || cancel) { R.drawUI(); return; } const t = dropTarget(d.el, p); if (!t) { R.drawUI(); return; }
      const m = infoOf(d.el); const sib = (m.kids.get(t.id) || []).filter(n => n.id !== d.el.id); d.el.parent = t.id; d.el.ord = M.keyBetween(sib.length ? sib[sib.length - 1].ord || "" : "", null);
      if (t.collapsed) delete t.collapsed; R.commit("re-parent"); R.announce(IT("reparented", "Moved under {t}", { t: t.text || "" }));
    },
  };
  /** The node a dragged node would be moved under at point p (never one of its own descendants), or null. */
  function dropTarget(node, p) {
    const m = infoOf(node); if (!m) return null; const bad = new Set(M.subtree(m.kids, node.id));
    const id = R.pick(p.x, p.y, { skip: bad }); const e = id && st().els.get(id);
    return e && (e.id === node.map || (e.type === "mmnode" && e.map === node.map)) ? e : null;
  }
  R.hooks.drawUI.push(() => {
    const d = st().drag; if (!d || d.tool !== "mmdrag" || !d.moved || !d.at) return "";
    const sc = R.toScreen(d.at.x, d.at.y); let h = `<rect class="edg-mmghost" x="${f2(sc.x - 40)}" y="${f2(sc.y - 14)}" width="80" height="28" rx="10"/>`;
    if (d.target) { const g = st().geo.get(d.target.id); const a = R.toScreen(g.x, g.y), b = R.toScreen(g.x + g.w, g.y + g.h); h += `<rect class="edg-mmdrop" x="${f2(a.x - 3)}" y="${f2(a.y - 3)}" width="${f2(b.x - a.x + 6)}" height="${f2(b.y - a.y + 6)}" rx="12"/>`; }
    return h;
  });

  /* ---------- building ---------- */
  function node(map, parent, text, after) {
    const m = infoOf(st().els.get(map)) || { kids: M.mindChildren([...st().els.values()], map) };
    const sib = (m.kids.get(parent) || []); const i = after ? sib.findIndex(n => n.id === after) : sib.length - 1;
    const lo = i >= 0 && sib[i] ? sib[i].ord || "" : "", hi = after && sib[i + 1] ? sib[i + 1].ord || null : null;
    const root = st().els.get(map);
    return { id: R.newId(), type: "mmnode", map, parent, ord: M.keyBetween(lo, hi), text: text || "", z: root ? root.z : R.nextZ() };
  }
  /** Add an empty child node under e (opening it if collapsed), select it and start editing it. */
  function addChild(e) {
    if (R.ro()) return; const map = e.type === "mindmap" ? e.id : e.map; if (e.collapsed) delete e.collapsed;
    const n = node(map, e.id, ""); st().els.set(n.id, n); st().sel = new Set([n.id]); R.draw(); R.startEdit(n.id);
  }
  /** Add an empty sibling after node e (a child for the root), select it and start editing it. */
  function addSibling(e) {
    if (R.ro()) return; if (e.type === "mindmap") { addChild(e); return; }
    const m = infoOf(e); const L = m && m.lay.get(e.id); const parent = L ? L.parent : e.parent;
    const n = node(e.map, parent, "", e.id); st().els.set(n.id, n); st().sel = new Set([n.id]); R.draw(); R.startEdit(n.id);
  }
  /** Collapse or expand node e's branch (the hidden nodes leave the selection). */
  function toggle(e) { if (R.ro()) return; if (e.collapsed) delete e.collapsed; else { e.collapsed = true; const m = infoOf(e); const hidden = new Set(M.subtree(m.kids, e.id).slice(1)); [...st().sel].forEach(id => { if (hidden.has(id)) st().sel.delete(id); }); } R.commit(e.collapsed ? "collapse" : "expand"); R.announce(e.collapsed ? IT("collapsed", "Collapsed") : IT("expanded", "Expanded")); }
  /** A new mind map at p: a root and n children (from an outline tree when given). */
  function create(p, tree) {
    if (R.ro()) return null;
    const root = { id: R.newId(), type: "mindmap", text: tree ? tree.text : IT("central", "Central topic"), x: 0, y: 0, w: 0, h: 0, layout: "right", ms: 0 };
    const s0 = sizeOf(root); root.x = Math.round(p.x - s0.w / 2); root.y = Math.round(p.y - s0.h / 2); root.w = s0.w; root.h = s0.h; root.z = R.nextZ();
    const out = [root]; let budget = M.MAX_ELEMENTS - st().els.size - 1;
    const walk = (kids, parent, d) => { let ord = ""; kids.forEach(k => { if (budget-- <= 0) return; ord = M.keyBetween(ord, null); const n = { id: R.newId(), type: "mmnode", map: root.id, parent, ord, text: k.text, z: root.z }; out.push(n); if (d < 50) walk(k.children || [], n.id, d + 1); }); };
    walk(tree ? tree.children : [{ text: IT("topicN", "Topic {n}", { n: 1 }) }, { text: IT("topicN", "Topic {n}", { n: 2 }) }], root.id, 0);
    out.forEach(e => st().els.set(e.id, e)); st().sel = new Set([root.id]); R.commit("mind map"); R.onSelect();
    return root;
  }
  R.mindCreate = create;
  R.tools.mindmap = { key: "M", icon: "edgMind", label: () => IT("tMind", "Mind map"), cursor: "crosshair", down(p) { create(p); st().tool = "select"; R.renderChrome(); } };
  R.toolbar.splice(R.toolbar.indexOf("frame"), 0, "mindmap");
  // a root deletes its whole map; a node deletes what hangs off it
  (R.dependents = R.dependents || []).push(gone => {
    const s = st(); [...gone].forEach(id => { const e = s.els.get(id); if (!e) return;
      if (e.type === "mindmap") s.els.forEach((n, nid) => { if (n.type === "mmnode" && n.map === id) gone.add(nid); });
      else if (e.type === "mmnode") { const m = infoOf(e); if (m) M.subtree(m.kids, id).forEach(x => gone.add(x)); } });
  });
  (R.expandCopy = R.expandCopy || []).push(set => { [...set].forEach(id => { const e = st().els.get(id); if (e && e.type === "mindmap") st().els.forEach((n, nid) => { if (n.type === "mmnode" && n.map === id) set.add(nid); }); }); });
  // the root's stored box follows its text; nodes of a removed map go too
  R.hooks.normalize.push(() => {
    const s = st();
    s.els.forEach((e, id) => { if (e.type === "mmnode" && !(s.els.get(e.map) && s.els.get(e.map).type === "mindmap")) s.els.delete(id); });
    s.els.forEach(e => { if (e.type === "mindmap") { const z = sizeOf(e); if (e.w !== z.w) e.w = z.w; if (e.h !== z.h) e.h = z.h; } });
  });

  /* ---------- keyboard ---------- */
  R.hooks.keys.push((ev, k) => {
    const s = st(); if (s.sel.size !== 1 || ev.altKey) return false; const e = s.els.get([...s.sel][0]); if (!e || (e.type !== "mindmap" && e.type !== "mmnode")) return false;
    const mod = ev.ctrlKey || ev.metaKey;
    if (k === "Tab" && !mod && !ev.shiftKey) { addChild(e); return true; }
    if (k === "Enter" && !mod && !ev.shiftKey) { addSibling(e); return true; }
    if (k === "F2") { R.startEdit(e.id); return true; }
    if (mod && k === ".") { if (e.type === "mmnode") toggle(e); return true; }
    if (k.startsWith("Arrow") && !mod) {
      const m = infoOf(e); if (!m) return false; const L = m.lay.get(e.id); if (!L) return false; let to = null;
      const kids = (m.kids.get(e.id) || []).filter(n => m.lay.has(n.id));
      const side = L.side || 1; const outward = k === (side > 0 ? "ArrowRight" : "ArrowLeft"), inward = k === (side > 0 ? "ArrowLeft" : "ArrowRight");
      if (e.type === "mindmap" && (k === "ArrowRight" || k === "ArrowLeft")) to = kids.find(n => (m.lay.get(n.id).side || 1) === (k === "ArrowRight" ? 1 : -1));
      else if (outward) to = kids[0];
      else if (inward) to = L.parent ? s.els.get(L.parent) : null;
      else { const sib = (m.kids.get(L.parent) || []).filter(n => m.lay.has(n.id)); const i = sib.findIndex(n => n.id === e.id); to = sib[i + (k === "ArrowDown" ? 1 : -1)] || null; }
      if (to) { s.sel = new Set([to.id]); R.onSelect(); }
      return true;
    }
    return false;
  });

  /* ---------- outline ---------- */
  R.hooks.inspector.push(els => {
    if (els.length !== 1 || (els[0].type !== "mindmap" && els[0].type !== "mmnode")) return "";
    const root = els[0].type === "mindmap" ? els[0] : st().els.get(els[0].map); if (!root) return "";
    return R.selectBox("mm-layout", root.layout || "right", LAYOUTS(), IT("layoutL", "Mind map layout")) + R.selectBox("mm-style", root.ms || 0, STYLES(), IT("styleL", "Mind map style"))
      + R.btn("edg-mm-outline", null, IT("toOutline", "Copy as outline"), { text: IT("outline", "Outline") });
  });
  Layers.add("act:edg-setsel", (args, inner) => {
    const [el, e, c] = args; const k = el.dataset.k; if (k !== "mm-layout" && k !== "mm-style") return inner([el, e, c]);
    const s = st(); const x = s.els.get([...s.sel][0]); const root = x && (x.type === "mindmap" ? x : s.els.get(x.map)); if (!root) return;
    if (k === "mm-layout") root.layout = el.value; else root.ms = +el.value; R.commit("mind map " + k);
  });
  ACT["edg-mm-outline"] = () => {
    const s = st(); const x = s.els.get([...s.sel][0]); const root = x && (x.type === "mindmap" ? x : s.els.get(x.map)); if (!root) return;
    const md = M.toOutline([...s.els.values()], root.id); s.lastOutline = md;
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(md)).catch(() => {}); toast(IT("outlineCopied", "Copied the mind map as a bulleted list."));
  };
  ACT["edg-mm-from"] = () => {
    openModal(`<h2>${esc(IT("fromOutline", "Mind map from an outline"))}</h2><p class="sub">${esc(IT("fromOutlineSub", "One item per line; indent to nest. The first line is the centre."))}</p><textarea class="ctl" id="edg-outline" rows="10" aria-label="${esc(IT("outline", "Outline"))}">- ${esc(IT("central", "Central topic"))}\n  - </textarea><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary" data-act="edg-mm-from-do">${esc(IT("create", "Create"))}</button></div>`);
    setTimeout(() => { const t = document.getElementById("edg-outline"); if (t) t.focus(); }, 30);
  };
  /** A mind map from outline text at point p (one top item is the root, else a "Central topic" holds them). @returns {object|null} the root */
  function fromText(txt, p) { const t = M.fromOutline(txt); if (!t.length) return null; const tree = t.length === 1 ? t[0] : { text: IT("central", "Central topic"), children: t }; return create(p, tree); }
  ACT["edg-mm-from-do"] = () => { const v = (document.getElementById("edg-outline") || {}).value || ""; closeModal(); if (st()) { fromText(v, R.viewCentre()); st().host.focus({ preventScroll: true }); } };
  // pasting a bulleted list onto the board builds a mind map
  R.hooks.paste.push(txt => { const lines = String(txt).split(/\r?\n/).filter(l => l.trim()); if (lines.length < 2 || !lines.every(l => /^\s*(?:[-*+]|\d+[.)])\s+/.test(l))) return false; return !!fromText(txt, R.viewCentre()); });
  R.hooks.menu.push(() => (R.ro() ? [] : [[IT("fromOutline", "Mind map from an outline"), "edg-mm-from"]]));

  addStyle(`.edg-mmghost{fill:color-mix(in srgb,var(--accent) 20%,transparent);stroke:var(--edg-ui);stroke-dasharray:4 3}.edg-mmdrop{fill:none;stroke:var(--edg-ui);stroke-width:2}`);
})();
