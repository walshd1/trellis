/* Edgeless whiteboards: organising (prefix edg) — edgeless-arrange.js. Frames (named areas that carry what lies in
 * them, presentation order, a navigator panel), groups (Ctrl+G / Ctrl+Shift+G), align and distribute, snapping guides
 * and the grid, layer order (] [ Ctrl+] Ctrl+[) and lock (Ctrl+Shift+L). CONTRACT.md "Edgeless whiteboards"; tests EDG-2x.
 * Clean-room (AFFiNE behaviour only). */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, G = R.G, IT = R.IT, f2 = R.f2;
  const st = () => R.st;
  Object.assign(ICONS, {
    edgLock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', edgUnlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
    edgGroup: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M3 15v6h6M21 9V3h-6" stroke-dasharray="2 2"/>',
    edgAlign: '<path d="M4 3v18M8 7h12M8 12h7M8 17h10"/>', edgLayer: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    edgGrid: '<path d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16"/>', edgFrames: '<rect x="3" y="4" width="7" height="6" rx="1"/><rect x="3" y="14" width="7" height="6" rx="1"/><path d="M13 7h8M13 17h8"/>',
  });

  /* ---------- frames ---------- */
  const FRAME_FS = 15;
  const titleOf = (e, i) => (e.title && String(e.title).trim()) || IT("frameN", "Frame {n}", { n: i == null ? 1 : i + 1 });
  const frameIndex = e => M.frames([...st().els.values()]).findIndex(f => f.id === e.id);
  /** The box of a frame's title above its top-left corner (for drawing and hit-testing). */
  function titleBox(e, g) { const t = titleOf(e, frameIndex(e)); const w = Math.min(g.w, R.textWidth(t, FRAME_FS, "sans") + 16); return { x: g.x, y: g.y - FRAME_FS * 1.8, w: Math.max(40, w), h: FRAME_FS * 1.7 }; }
  R.types.frame = {
    label: () => IT("t.frame", "Frame"), edit: { field: "title", multi: false, align: "left" }, noRotate: true,
    editBox: (e, g) => { const b = titleBox(e, g); return { x: b.x, y: b.y, w: Math.max(160, b.w), h: b.h }; }, editFs: () => FRAME_FS,
    render(e, g, c) {
      const s = e.style || {}; const fill = s.fill && s.fill !== "none" ? R.colour(s.fill, "fill", c.resolved) : (c.resolved ? "rgba(127,127,127,.06)" : "var(--edg-frame)");
      const tb = titleBox(e, g);
      return `<rect x="${f2(g.x)}" y="${f2(g.y)}" width="${f2(g.w)}" height="${f2(g.h)}" rx="8" fill="${fill}" stroke="${R.colour("grey", "stroke", c.resolved)}" stroke-opacity=".55" stroke-width="1"/>`
        + (c.editing === e.id ? "" : R.textSvg(titleOf(e, frameIndex(e)), tb, { fs: FRAME_FS, color: "grey", align: "left" }, { pad: 4, resolved: c.resolved, weight: 600 }));
    },
    // a frame is picked by its title or its border, so its inside stays free for marquees and the elements in it
    hit(e, g, x, y, tol) {
      if (G.hitShape(Object.assign({ type: "shape" }, titleBox(e, g)), x, y, tol)) return true;
      return G.hitShape(Object.assign({ type: "shape" }, g), x, y, tol) && !G.hitShape(Object.assign({ type: "shape" }, G.inflate(g, -tol * 1.5)), x, y, 0);
    },
    bbox: (e, g) => G.union([g, titleBox(e, g)]),
  };
  /** Elements inside a frame (their centre inside its box), frames' own children included. */
  function inside(f) { const out = []; const g = st().geo.get(f.id); if (!g) return out; st().els.forEach((e, id) => { if (id === f.id || e.locked || e.type === "mmnode" || e.type === "group") return; const b = R.box(id); if (b && M.centreIn(b, g)) out.push(id); }); return out; }
  R.frameContents = inside;
  (R.moveWith = R.moveWith || []).push(set => { [...set].forEach(id => { const e = st().els.get(id); if (e && e.type === "frame") inside(e).forEach(x => set.add(x)); }); });
  const nextFo = () => M.keyBetween(M.frames([...st().els.values()]).reduce((m, f) => (f.fo && f.fo > m ? f.fo : m), ""), null);
  R.nextFo = nextFo;
  R.tools.frame = R.boxTool({
    name: "frame", key: "F", icon: "edgFrame", label: () => IT("tFrame", "Frame"), size: [640, 400],
    make: b => ({ id: R.newId(), type: "frame", x: b.x, y: b.y, w: b.w, h: b.h, title: IT("frameN", "Frame {n}", { n: M.frames([...st().els.values()]).length + 1 }), fo: nextFo() }),
    after: e => { /* a frame drawn around elements goes behind them (frames draw first anyway) */ void e; },
  });
  /** Frame a selection: a frame around the selected elements. */
  function frameSelection() {
    const ids = [...st().sel]; const b = R.contentBox(ids); if (!b) return;
    const f = { id: R.newId(), type: "frame", x: b.x - 40, y: b.y - 40, w: b.w + 80, h: b.h + 80, title: IT("frameN", "Frame {n}", { n: M.frames([...st().els.values()]).length + 1 }), fo: nextFo() };
    R.add([f], { label: "frame" });
  }

  /* ---------- frame navigator ---------- */
  function navHTML() {
    const fs = M.frames([...st().els.values()]);
    return `<div class="edg-panel" role="region" aria-label="${R.esc(IT("framesAria", "Frames"))}"><div class="edg-ph"><b>${R.esc(IT("frames", "Frames"))}</b>${R.btn("edg-nav", "x", IT("close", "Close"), { v: "off" })}</div>`
      + (fs.length ? `<ol class="edg-fl">${fs.map((f, i) => `<li><button type="button" class="edg-fgo" data-act="edg-frame-go" data-v="${R.esc(f.id)}">${i + 1}. ${R.esc(titleOf(f, i))}</button>${R.ro() ? "" : R.btn("edg-frame-mv", "edgUp", IT("moveUp", "Move up"), { v: f.id + ":-1", disabled: i === 0 }) + R.btn("edg-frame-mv", "edgDown", IT("moveDown", "Move down"), { v: f.id + ":1", disabled: i === fs.length - 1 })}${R.present ? R.btn("edg-present", "edgPresent", IT("presentFrom", "Present from here"), { v: f.id }) : ""}</li>`).join("")}</ol>` : `<p class="edg-empty">${R.esc(IT("noFrames", "No frames yet. Press F and drag to add one."))}</p>`)
      + `</div>`;
  }
  /** Draw, replace or remove the frames navigator panel of the open board. */
  function renderNav() { const s = st(); if (!s) return; let el = s.host.querySelector(".edg-panel"); if (!s.nav) { if (el) el.remove(); return; } const html = navHTML(); if (el) el.outerHTML = html; else s.host.insertAdjacentHTML("beforeend", html); }
  R.renderNav = renderNav;
  R.hooks.commit.push(() => { if (st().nav) renderNav(); });
  R.hooks.mounted.push(() => { st().nav = false; });
  ACT["edg-nav"] = (el, e, c) => { st().nav = c.v === "off" ? false : !st().nav; R.renderChrome(); renderNav(); };
  ACT["edg-frame-go"] = (el, e, c) => { const id = c.v; if (!st().els.has(id)) return; st().sel = new Set([id]); R.fitBox(R.box(id), 4); R.onSelect(); };
  ACT["edg-frame-mv"] = (el, e, c) => {
    const [id, d] = String(c.v).split(":"); const fs = M.frames([...st().els.values()]); const i = fs.findIndex(f => f.id === id); const j = i + +d; if (i < 0 || j < 0 || j >= fs.length) return;
    const order = fs.map(f => f.id); order.splice(j, 0, order.splice(i, 1)[0]);
    const ks = M.spread(order.length); order.forEach((fid, k) => { st().els.get(fid).fo = ks[k]; }); // short keys again, in the new order
    R.commit("frame order"); renderNav();
  };

  /* ---------- groups ---------- */
  R.types.group = { label: () => IT("t.group", "Group"), selectable: () => false, render: () => "", noRotate: true };
  R.hooks.resolve.push(geo => {
    // a group's box is its elements' box (drawn as a dashed outline while selected)
    const s = st(); const members = new Map();
    s.els.forEach((e, id) => { if (e.group && s.els.has(e.group)) { const l = members.get(e.group); if (l) l.push(id); else members.set(e.group, [id]); } });
    s.groupMembers = members;
    members.forEach((ids, gid) => { const b = G.union(ids.map(id => { const g = geo.get(id); return g ? G.bbox(g) : null; }).filter(Boolean)); if (b) geo.set(gid, { x: b.x, y: b.y, w: b.w, h: b.h, r: 0 }); });
  });
  R.hooks.normalize.push(() => {
    const s = st(); const count = new Map();
    s.els.forEach(e => { if (e.group) count.set(e.group, (count.get(e.group) || 0) + 1); });
    s.els.forEach((e, id) => { if (e.group && (!s.els.has(e.group) || (count.get(e.group) || 0) < 2)) delete e.group; });
    [...s.els.values()].filter(e => e.type === "group").forEach(gr => {
      if ((count.get(gr.id) || 0) < 2) { s.els.delete(gr.id); return; }
      const b = G.union([...s.els.values()].filter(e => e.group === gr.id).map(e => R.box(e.id)).filter(Boolean)); if (b) ["x", "y", "w", "h"].forEach(k => { const v = Math.round(b[k] * 100) / 100; if (gr[k] !== v) gr[k] = v; });
    });
  });
  (R.expandCopy = R.expandCopy || []).push(set => { [...set].forEach(id => { const e = st().els.get(id); if (e && e.group && st().els.has(e.group)) set.add(e.group); }); });
  R.hooks.drawUI.push(() => {
    const s = st(); let h = ""; const done = new Set();
    s.sel.forEach(id => { const e = s.els.get(id); if (!e || !e.group || done.has(e.group) || s.enteredGroup) return; done.add(e.group); const g = s.geo.get(e.group); if (!g) return; const a = R.toScreen(g.x, g.y), b = R.toScreen(g.x + g.w, g.y + g.h); h += `<rect class="edg-grp" x="${f2(a.x - 4)}" y="${f2(a.y - 4)}" width="${f2(b.x - a.x + 8)}" height="${f2(b.y - a.y + 8)}" rx="4"/>`; const gr = s.els.get(e.group); if (gr && gr.title) h += `<text class="edg-grpt" x="${f2(a.x - 4)}" y="${f2(a.y - 9)}">${R.esc(gr.title)}</text>`; });
    return h;
  });
  /** Group the selected elements (at least two, not mind-map nodes or groups) under a new group element, and select it. */
  function group() {
    const ids = [...st().sel].filter(id => { const e = st().els.get(id); return e && e.type !== "mmnode" && e.type !== "group"; }); if (ids.length < 2) return;
    const gid = R.newId(); const b = R.contentBox(ids);
    st().els.set(gid, { id: gid, type: "group", x: b.x, y: b.y, w: b.w, h: b.h, z: R.topZ() || "V" });
    ids.forEach(id => { st().els.get(id).group = gid; }); st().enteredGroup = false;
    R.commit("group"); R.announce(IT("grouped", "{n, plural, one {Grouped # element} other {Grouped # elements}}", { n: ids.length })); R.onSelect();
  }
  /** Dissolve the groups of the selected elements (the elements stay, the group elements go). */
  function ungroup() {
    const gs = new Set(); st().sel.forEach(id => { const e = st().els.get(id); if (e && e.group) { gs.add(e.group); } });
    if (!gs.size) return; st().els.forEach(e => { if (e.group && gs.has(e.group)) delete e.group; }); gs.forEach(g => st().els.delete(g));
    R.commit("ungroup"); R.announce(IT("ungrouped", "Ungrouped")); R.onSelect();
  }

  /* ---------- align, distribute, snapping, grid ---------- */
  const alignable = () => [...st().sel].map(id => st().els.get(id)).filter(e => e && !e.locked && e.type !== "mmnode" && e.type !== "connector" && e.type !== "group");
  /** Align the selected elements (left, centre, right, top, middle, bottom) or distribute them evenly (dist-h / dist-v, at least three). @param {string} how */
  function align(how) {
    const els = alignable(); if (els.length < (how.startsWith("dist") ? 3 : 2)) return;
    const bs = els.map(e => R.box(e.id)); const ds = how === "dist-h" ? G.distribute(bs, "h") : how === "dist-v" ? G.distribute(bs, "v") : G.align(bs, how);
    els.forEach((e, i) => { const set = new Set([e.id]); (R.moveWith || []).forEach(f => f(set)); set.forEach(id => { if (id === e.id || !els.some(x => x.id === id)) R.moveEl(st().els.get(id), ds[i].dx, ds[i].dy); }); });
    R.commit("align");
  }
  R.align = align;
  R.snap = (box, moving) => {
    const s = st(); const tol = 6 / s.view.s; const vwb = { x: -s.view.tx / s.view.s, y: -s.view.ty / s.view.s, w: R.vw() / s.view.s, h: R.vh() / s.view.s };
    const others = [];
    s.els.forEach((e, id) => { if (moving.has(id) || e.type === "connector" || e.type === "group" || e.type === "stroke" || others.length > 400) return; const b = R.box(id); if (b && G.intersects(G.inflate(vwb, 200 / s.view.s), b)) others.push(b); });
    return G.snapMove(box, others, tol, s.grid ? 20 : 0);
  };
  ACT["edg-grid"] = () => { const s = st(); s.grid = !s.grid; const all = R.lsGet("edg-grid-v1", {}) || {}; if (s.grid) all[s.pid] = 1; else delete all[s.pid]; R.lsSet("edg-grid-v1", all); R.setView(s.view); R.renderChrome(); };

  /* ---------- layer order ---------- */
  function layer(how) {
    const s = st(); const sel = new Set([...s.sel].filter(id => { const e = s.els.get(id); return e && e.type !== "frame" && e.type !== "mmnode"; })); if (!sel.size) return;
    const list = () => M.sortByZ([...s.els.values()]).filter(e => e.type !== "frame" && e.type !== "group" && e.type !== "mmnode");
    let L = list();
    if (L.some((e, i) => i && (e.z || "") === (L[i - 1].z || "")) || L.some(e => (e.z || "").length > M.MAX_KEY - 8)) { R.renumber(); L = list(); }
    if (how === "front") { let z = L.length ? L[L.length - 1].z : ""; L.filter(e => sel.has(e.id)).forEach(e => { z = M.keyBetween(z, null); e.z = z; }); }
    else if (how === "back") { const sl = L.filter(e => sel.has(e.id)); let hi = L[0] ? L[0].z : null; sl.reverse().forEach(e => { const z = M.keyBetween("", hi); e.z = z; hi = z; }); }
    else if (how === "forward") {
      for (let i = L.length - 2; i >= 0; i--) { const a = L[i], b = L[i + 1]; if (!sel.has(a.id) || sel.has(b.id)) continue; const c = L[i + 2]; a.z = M.keyBetween(b.z, c ? c.z : null); L[i] = b; L[i + 1] = a; }
    } else if (how === "backward") {
      for (let i = 1; i < L.length; i++) { const a = L[i], b = L[i - 1]; if (!sel.has(a.id) || sel.has(b.id)) continue; const c = L[i - 2]; a.z = M.keyBetween(c ? c.z : "", b.z); L[i] = b; L[i - 1] = a; }
    }
    R.commit("layer " + how);
  }
  R.layer = layer;

  /* ---------- lock ---------- */
  function lock() { const els = [...st().sel].map(id => st().els.get(id)).filter(Boolean); if (!els.length) return; const on = !els.every(e => e.locked); els.forEach(e => { if (on) e.locked = true; else delete e.locked; }); R.commit(on ? "lock" : "unlock"); R.announce(on ? IT("lockedN", "Locked") : IT("unlockedN", "Unlocked")); R.onSelect(); }
  R.lock = lock;

  /* ---------- inspector, menu, keys, top bar ---------- */
  R.hooks.inspector.push(els => {
    let h = "";
    const free = els.filter(e => !e.locked && e.type !== "mmnode" && e.type !== "connector");
    if (free.length >= 2) h += R.btn("edg-align-m", "edgAlign", IT("alignM", "Align and distribute"), { extra: ' aria-haspopup="menu"' });
    h += R.btn("edg-layer-m", "edgLayer", IT("layerM", "Layer order"), { extra: ' aria-haspopup="menu"' });
    if (els.some(e => e.group)) h += R.btn("edg-ungroup", "edgGroup", IT("ungroup", "Ungroup") + " (Ctrl+Shift+G)", { on: true, pressed: true });
    else if (els.filter(e => e.type !== "mmnode").length >= 2) h += R.btn("edg-group", "edgGroup", IT("group", "Group") + " (Ctrl+G)", { pressed: false });
    const locked = els.every(e => e.locked);
    h += R.btn("edg-lock", locked ? "edgLock" : "edgUnlock", (locked ? IT("unlock", "Unlock") : IT("lock", "Lock")) + " (Ctrl+Shift+L)", { on: locked, pressed: locked });
    if (els.length === 1 && els[0].type === "frame") h += R.btn("edg-nav", "edgFrames", IT("frames", "Frames"), {});
    return h;
  });
  /** The Align menu: the six alignments and the two distributions, as menu items. */
  const alignItems = () => [[IT("al.left", "Align left"), "edg-align", "left"], [IT("al.center", "Align centre"), "edg-align", "center"], [IT("al.right", "Align right"), "edg-align", "right"], [IT("al.top", "Align top"), "edg-align", "top"], [IT("al.middle", "Align middle"), "edg-align", "middle"], [IT("al.bottom", "Align bottom"), "edg-align", "bottom"], "-", [IT("al.distH", "Distribute horizontally"), "edg-align", "dist-h", alignable().length < 3], [IT("al.distV", "Distribute vertically"), "edg-align", "dist-v", alignable().length < 3]];
  /** The Arrange menu: bring to front / forward, send backward / to back, with their keys. */
  const layerItems = () => [[IT("ly.front", "Bring to front") + " (Ctrl+])", "edg-layer", "front"], [IT("ly.forward", "Bring forward") + " (])", "edg-layer", "forward"], [IT("ly.backward", "Send backward") + " ([)", "edg-layer", "backward"], [IT("ly.back", "Send to back") + " (Ctrl+[)", "edg-layer", "back"]];
  ACT["edg-align-m"] = el => { const r = el.getBoundingClientRect(); R.menuAt(r.left, r.bottom + 4, alignItems(), IT("alignM", "Align and distribute")); };
  ACT["edg-layer-m"] = el => { const r = el.getBoundingClientRect(); R.menuAt(r.left, r.bottom + 4, layerItems(), IT("layerM", "Layer order")); };
  ACT["edg-align"] = (el, e, c) => { R.closeMenus(); align(c.v); };
  ACT["edg-layer"] = (el, e, c) => { R.closeMenus(); layer(c.v); };
  ACT["edg-group"] = () => { R.closeMenus(); group(); };
  ACT["edg-ungroup"] = () => { R.closeMenus(); ungroup(); };
  ACT["edg-lock"] = () => { R.closeMenus(); lock(); };
  ACT["edg-frame-sel"] = () => { R.closeMenus(); frameSelection(); };
  R.hooks.menu.push(sel => {
    if (!sel.length || R.ro()) return [];
    const out = [];
    if (sel.length >= 2) out.push(...alignItems().filter(x => x !== "-").slice(0, 6));
    out.push(...layerItems());
    if (sel.some(e => e.group)) out.push([IT("ungroup", "Ungroup") + " (Ctrl+Shift+G)", "edg-ungroup"]); else if (sel.length >= 2) out.push([IT("group", "Group") + " (Ctrl+G)", "edg-group"]);
    out.push([IT("frameSel", "Put in a new frame"), "edg-frame-sel"], [sel.every(e => e.locked) ? IT("unlock", "Unlock") : IT("lock", "Lock"), "edg-lock"]);
    return out;
  });
  R.hooks.keys.push((ev, k) => {
    const s = st(); const mod = ev.ctrlKey || ev.metaKey; if (R.ro()) return false;
    if (mod && !ev.altKey && (k === "g" || k === "G") && s.sel.size) { if (ev.shiftKey) ungroup(); else group(); return true; }
    if (mod && ev.shiftKey && (k === "l" || k === "L") && s.sel.size) { lock(); return true; }
    if (!s.sel.size || ev.altKey) return false;
    if (k === "]" || ev.code === "BracketRight") { layer(mod ? "front" : "forward"); return true; }
    if (k === "[" || ev.code === "BracketLeft") { layer(mod ? "back" : "backward"); return true; }
    return false;
  });
  R.hooks.topbar.push(() => R.btn("edg-grid", "edgGrid", IT("grid", "Grid and snapping to it"), { pressed: !!st().grid, on: !!st().grid }) + R.btn("edg-nav", "edgFrames", IT("frameNav", "Frame navigator"), { pressed: !!st().nav, on: !!st().nav }));
  R.toolbar.splice(R.toolbar.indexOf("image"), 0, "frame");

  /* ---------- lasso selection (AFFiNE row 173): draw a free-form loop; what has its centre inside is selected ---------- */
  ICONS.edgLasso = '<path d="M12 4c5 0 8 2.2 8 5s-3.6 5-8 5-8-2.2-8-5 3-5 8-5z" stroke-dasharray="3 2"/><path d="M7 13c-1.5 1.5-1 4 1 4s2 2 0 3"/>';
  /** Whether point (x, y) lies inside the polygon pts (even-odd rule). @param {{x:number,y:number}[]} pts */
  const inPoly = (pts, x, y) => { let inside = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside; } return inside; };
  /** The selectable elements whose box centre lies inside the loop pts (frames only when their whole box does). @returns {string[]} */
  function lassoHits(pts) {
    const s = st(); const out = []; if (pts.length < 3) return out;
    s.els.forEach((e, id) => {
      const t = R.types[e.type]; if (t && t.selectable && !t.selectable(e)) return; const b = R.box(id); if (!b) return;
      const ok = e.type === "frame" ? [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].every(([x, y]) => inPoly(pts, x, y)) : inPoly(pts, b.x + b.w / 2, b.y + b.h / 2);
      if (ok) out.push(id);
    });
    return out;
  }
  R.tools.lasso = {
    key: "L", icon: "edgLasso", label: () => IT("tLasso", "Lasso"), cursor: "crosshair", readOnly: true,
    down(p, ev) { st().drag = { kind: "tool", tool: "lasso", pts: [p], add: !!(ev && ev.shiftKey), prev: new Set(st().sel) }; R.drawUI(); },
    move(p) { const d = st().drag; const last = d.pts[d.pts.length - 1]; if (Math.hypot(p.x - last.x, p.y - last.y) * st().view.s < 3) return; d.pts.push(p); const hit = new Set(d.add ? d.prev : []); lassoHits(d.pts).forEach(id => hit.add(id)); st().sel = R.withGroups([...hit]); R.drawUI(); },
    up(p, ev, cancel, d) { const s = st(); if (cancel) s.sel = d.prev; s.drag = null; R.drawUI(); R.onSelect(); },
  };
  R.lassoHits = lassoHits;
  R.toolbar.splice(R.toolbar.indexOf("select") + 1, 0, "lasso");
  R.hooks.drawUI.push(() => { const d = st().drag; if (!d || d.tool !== "lasso" || d.pts.length < 2) return ""; return `<polygon class="edg-lasso" points="${d.pts.map(q => { const a = R.toScreen(q.x, q.y); return f2(a.x) + "," + f2(a.y); }).join(" ")}"/>`; });
  addStyle(".edg-lasso{fill:color-mix(in srgb,var(--accent) 8%,transparent);stroke:var(--edg-ui);stroke-width:1;stroke-dasharray:4 3}");

  addStyle(`
.edg-grp{fill:none;stroke:var(--edg-ui);stroke-width:1;stroke-dasharray:3 3}.edg-grpt{fill:var(--edg-ui);font:600 11px var(--f-body)}
.edg-panel{position:absolute;right:10px;top:60px;bottom:64px;width:min(260px,calc(100% - 20px));overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:8px;z-index:3}
.edg-ph{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.edg-fl{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}.edg-fl li{display:flex;align-items:center;gap:2px}
.edg-fgo{flex:1;text-align:left;background:transparent;border:0;color:var(--fg);padding:7px 6px;border-radius:6px;font:13px var(--f-body);cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.edg-fgo:hover{background:var(--surface-2)}
.edg-empty{color:var(--muted);font-size:13px;margin:6px}
`);
})();
