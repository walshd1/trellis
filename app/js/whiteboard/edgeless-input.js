/* Edgeless whiteboards, input (prefix edg) — edgeless-input.js: text editing in a textarea over an element
 * (startEdit, endEdit), pointer input (select, move, resize, rotate, draw, pan, pinch: bind), the active tool (setTool)
 * and the board's keyboard.
 * Split out of js/whiteboard/edgeless.js (the canvas core) for maintainability; loads lazily with it (lazy, loaded by
 * js/whiteboard/whiteboard.js Lazy.group("whiteboard"), right after edgeless.js, in the order geometry, render, inspector,
 * input). It takes what it uses from the core's shared object Edgeless._ (R) when it runs — names of files after it at
 * call time (R.x) — and puts what the core and the later files call on R. No globals of its own.
 * CONTRACT.md "Edgeless whiteboards". Tests: test/edgeless.smoke.js (EDG-xx), test/edgeless-*.smoke.js, test/edgeless-split.test.js. */
"use strict";
(() => {
  const R = Edgeless._;
  const { $q, FONTS, G, HANDLE, IT, M, MARK, MAX_S, MIN_S, announce, applyView, box: bboxOf, closeMenus, commit, contentBox, copyData, draw, drawSoon, drawUI, duplicate, fitAll, fitSel, geo: geoOf, handlesFor, hook, miniGo, movable, onSelect, openMenu, pasteEls, remove, renderChrome, renderInspector, resolve, ro, saveView, select, setView, sizeHost, toScreen, toWorld, typeLabel, undoRedo, vh, viewCentre, vw, withGroups, zoomBy } = R;

  /* ======================================================================
     9. TEXT EDITING (a textarea over the element; plain text only)
     ====================================================================== */
  function startEdit(id, o = {}) {
    if (!R.st || ro()) return; const e = R.st.els.get(id); if (!e) return; const t = R.types[e.type]; if (!t || !t.edit || e.locked) return;
    endEdit(true);
    if (t.startEdit) { draw(); t.startEdit(e, o); return; }
    const f = t.edit.field; const ta = document.createElement("textarea"); ta.className = "edg-edit"; ta.value = e[f] || ""; ta.setAttribute("aria-label", IT("editAria", "Edit text of {what}", { what: typeLabel(e) }));
    ta.maxLength = f === "title" ? M.MAX_TITLE : M.MAX_TEXT; ta.spellcheck = true;
    R.st.host.appendChild(ta);
    const place = () => {
      const g = geoOf(id); if (!g) return; const s = Object.assign({}, R.defStyle(e.type), e.style || {});
      const box = t.editBox ? t.editBox(e, g) : g; const a = toScreen(box.x, box.y);
      const fs = (t.editFs ? t.editFs(e) : s.fs || 18) * R.st.view.s;
      Object.assign(ta.style, { left: a.x + "px", top: a.y + "px", width: Math.max(60, box.w * R.st.view.s) + "px", height: Math.max(fs * 1.6, box.h * R.st.view.s) + "px", fontSize: fs + "px", fontFamily: FONTS[s.font] || FONTS.sans, textAlign: t.edit.align || s.align || "center" });
    };
    R.st.edit = { id, ta, place, field: f, orig: e[f] || "" }; place(); draw();
    ta.focus(); if (o.select !== false) ta.select();
    ta.addEventListener("keydown", ev => {
      if (ev.key === "Escape" || (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey || !t.edit.multi))) { ev.preventDefault(); ev.stopPropagation(); const after = t.edit.after; endEdit(true); R.st.host.focus({ preventScroll: true }); if (ev.key === "Enter" && after) after(e, "enter"); return; }
      if (ev.key === "Tab" && t.edit.after) { ev.preventDefault(); ev.stopPropagation(); endEdit(true); R.st.host.focus({ preventScroll: true }); t.edit.after(e, "tab"); return; }
      ev.stopPropagation();
    });
    ta.addEventListener("input", () => { e[f] = ta.value; if (t.onText) t.onText(e); drawSoon(); });
    ta.addEventListener("blur", () => setTimeout(() => { if (R.st && R.st.edit && R.st.edit.ta === ta) endEdit(true); }, 0));
  }
  /** Finish the text edit in progress (save keeps the text; an element left empty may be removed). */
  function endEdit(save) {
    if (!R.st || !R.st.edit) return; const ed = R.st.edit; R.st.edit = null;
    if (ed.end) { ed.end(save); drawSoon(); return; }
    const e = R.st.els.get(ed.id);
    if (e) { if (!save) e[ed.field] = ed.orig; const t = R.types[e.type]; if (t && t.afterEdit) t.afterEdit(e); if (e[ed.field] === "" && t && t.dropEmpty) { R.st.els.delete(e.id); R.st.sel.delete(e.id); } }
    try { ed.ta.remove(); } catch (x) { /* gone */ }
    commit("text"); draw(); renderInspector();
  }
  R.startEdit = startEdit; R.endEdit = endEdit;

  /* ======================================================================
     10. POINTER INPUT
     ====================================================================== */
  const CHROME = ".edg-top,.edg-tools,.edg-sub,.edg-zoom,.edg-insp,.edg-mini,.edg-menu,.edg-edit,.edg-panel,.edg-h .edg-live-ed,.edg-h a,.edg-h button,.edg-h .rtc-img-ph";
  /** The topmost element at world point (x, y) within a tolerance (skipping o.skip), or null. */
  function pick(x, y, o = {}) {
    const tol = (o.tol != null ? o.tol : 6) / R.st.view.s;
    const list = R.placedInZOrder();
    const html = list.filter(e => R.types[e.type] && R.types[e.type].html), rest = list.filter(e => !(R.types[e.type] && R.types[e.type].html));
    for (const e of html.reverse().concat(rest.reverse())) {
      if (o.skip && o.skip.has(e.id)) continue;
      const t = R.types[e.type]; const g = R.st.geo.get(e.id);
      if (t && t.selectable && !t.selectable(e)) continue;
      const hit = t && t.hit ? t.hit(e, g, x, y, tol) : G.hitShape(Object.assign({ type: "shape", kind: "rect" }, g), x, y, tol);
      if (hit) return e.id;
    }
    return null;
  }
  R.pick = pick;
  /** The resize or rotate handle of the selection under screen point (sx, sy), or null. */
  function handleAt(sx, sy) {
    const hd = handlesFor([...R.st.sel].filter(id => R.st.els.has(id) && R.st.geo.has(id))); if (!hd) return null;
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
    host.addEventListener("contextmenu", ev => { if (ev.target.closest(CHROME)) return; ev.preventDefault(); const p = toWorld(ev); const id = pick(p.x, p.y); if (id && !R.st.sel.has(id)) select([id]); openMenu(ev.clientX, ev.clientY); });
    host.addEventListener("wheel", ev => onWheel(ev), { passive: false });
    host.addEventListener("focusin", () => { if (R.st) R.st.wantFocus = true; });
    host.addEventListener("dragover", ev => { if (ev.dataTransfer && [...(ev.dataTransfer.types || [])].includes("Files")) ev.preventDefault(); });
    host.addEventListener("drop", ev => { const fs = ev.dataTransfer ? [...ev.dataTransfer.files].filter(f => /^image\//.test(f.type) && TrellisInbound.fileMeta("drop.file", f)) : []; /* inbound boundary (lib/inbound.js) */ if (!fs.length || !R.insertImages) return; ev.preventDefault(); R.insertImages(fs, toWorld(ev)); });
    const mini = $q(".edg-mini", host);
    mini.addEventListener("pointerdown", ev => { ev.stopPropagation(); ev.preventDefault(); mini.setPointerCapture(ev.pointerId); miniGo(ev); mini.onpointermove = e2 => { if (e2.buttons) miniGo(e2); }; });
    mini.addEventListener("pointerup", () => { mini.onpointermove = null; });
  }
  /** Pointer down on the board: pinch with two fingers, pan with the hand tool, the middle button or Space, else the current tool's down (select: pick, handles, marquee). */
  function onDown(ev) {
    if (!R.st) return;
    if (ev.target.closest(CHROME) || ev.target.closest(".edg-note-ed")) return;
    closeMenus();
    R.st.coarse = ev.pointerType === "touch";
    R.st.host.focus({ preventScroll: true });
    if (R.st.edit && !ev.target.closest(".edg-edit")) endEdit(true);
    R.st.ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { R.st.host.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic */ }
    if (R.st.ptrs.size === 2) { // pinch: zoom and pan with two fingers
      cancelDrag(); const [a, b] = [...R.st.ptrs.values()];
      R.st.drag = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: Object.assign({}, R.st.view) };
      return;
    }
    if (R.st.ptrs.size > 2) return;
    ev.preventDefault();
    const p = toWorld(ev); const r = R.st.svg.getBoundingClientRect(); const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
    if (ev.button === 1 || R.st.space || R.st.tool === "hand") { R.st.drag = { kind: "pan", sx: ev.clientX, sy: ev.clientY, view: Object.assign({}, R.st.view) }; R.st.host.classList.add("edg-panning"); return; }
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    const tool = R.tools[R.st.tool];
    if (R.st.tool !== "select" && tool && tool.down && !ro()) { tool.down(p, ev, { sx, sy }); return; }
    selectDown(p, ev, sx, sy);
  }
  /** The select tool's pointer down: a handle starts a resize or rotate, an element is selected (Shift adds or removes) and starts a move, empty space starts a marquee. */
  function selectDown(p, ev, sx, sy) {
    const hk = ro() ? null : handleAt(sx, sy);
    if (hk) { startResize(hk, p, ev.shiftKey); return; }
    const id = pick(p.x, p.y, { tol: R.st.coarse ? 12 : 6 });
    if (id) {
      const e = R.st.els.get(id); const t = R.types[e.type];
      if (t && t.down && t.down(e, p, ev)) return;
      if (ev.shiftKey || ev.metaKey || ev.ctrlKey) { const s = withGroups([id]); const allIn = [...s].every(x => R.st.sel.has(x)); s.forEach(x => (allIn ? R.st.sel.delete(x) : R.st.sel.add(x))); onSelect(); return; }
      if (!R.st.sel.has(id)) { R.st.enteredGroup = false; select([id]); }
      else if (e.group && R.st.sel.size > 1 && !R.st.enteredGroup && ev.detail === 1 && R.st.lastClick === id) { R.st.enteredGroup = true; R.st.sel = new Set([id]); onSelect(); }
      R.st.lastClick = id;
      if (ro()) return;
      startMove(p, ev);
      return;
    }
    R.st.enteredGroup = false; R.st.lastClick = null;
    if (!ev.shiftKey) { R.st.sel.clear(); onSelect(); }
    R.st.drag = { kind: "marquee", start: p, add: ev.shiftKey, prev: new Set(R.st.sel) };
  }
  /** Elements that move with the selection (frames carry what lies in them, etc.). */
  function moveSet() { const s = new Set([...R.st.sel].filter(id => { const e = R.st.els.get(id); return e && movable(e); })); (R.moveWith || []).forEach(f => f(s)); return s; }
  /** Start moving the selection (and what moves with it), keeping the originals for cancel and undo. */
  function startMove(p, ev) {
    const ids = moveSet(); if (!ids.size) return;
    const orig = new Map([...ids].map(id => [id, clone(R.st.els.get(id))]));
    R.st.drag = { kind: "move", start: p, ids, orig, moved: false, alt: ev.altKey };
    renderInspector();
  }
  const moveEl = (e, dx, dy) => { const t = R.types[e.type]; if (t && t.move) t.move(e, dx, dy); else { e.x = (e.x || 0) + dx; e.y = (e.y || 0) + dy; } };
  R.moveEl = moveEl;
  /** Start resizing (or rotating, with handle "rot") the selection from handle k; keep holds the proportions. */
  function startResize(k, p, keep) {
    const ids = [...R.st.sel].filter(id => R.st.els.has(id)); const orig = new Map(ids.map(id => [id, clone(R.st.els.get(id))]));
    const box = contentBox(ids); const og = new Map(ids.map(id => [id, Object.assign({}, geoOf(id))]));
    R.st.drag = { kind: k === "rot" ? "rotate" : "resize", k, start: p, ids, orig, box, og, keep };
  }
  /** Scale an element to a new box (sizes, positions, stroke points…). */
  function scaleEl(e, nb, ob) {
    const t = R.types[e.type]; if (t && t.scale) { t.scale(e, nb, ob); return; }
    e.x = nb.x; e.y = nb.y; e.w = Math.max(1, nb.w); e.h = Math.max(1, nb.h);
  }
  R.scaleEl = scaleEl;
  /** Pointer move: pan, pinch-zoom, move with snapping guides, resize, rotate, marquee, or the current tool's move; otherwise the hover cursor. */
  function onMove(ev) {
    if (!R.st) return;
    if (R.st.ptrs.has(ev.pointerId)) R.st.ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const d = R.st.drag;
    if (!d) { hover(ev); return; }
    if (d.kind === "pinch") {
      const [a, b] = [...R.st.ptrs.values()]; if (!a || !b) return; const r = R.st.svg.getBoundingClientRect();
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = Math.max(MIN_S, Math.min(MAX_S, d.view.s * dist / d.d));
      const v = G.zoomAt(d.view, s, d.mid.x - r.left, d.mid.y - r.top); setView({ s, tx: v.tx + (mid.x - d.mid.x), ty: v.ty + (mid.y - d.mid.y) });
      return;
    }
    if (d.kind === "pan") { setView({ s: d.view.s, tx: d.view.tx + ev.clientX - d.sx, ty: d.view.ty + ev.clientY - d.sy }); return; }
    const p = toWorld(ev);
    if (d.kind === "marquee") {
      const m = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) }; R.st.marquee = m;
      const hit = new Set(d.add ? d.prev : []);
      R.st.els.forEach((e, id) => { const t = R.types[e.type]; if (t && t.selectable && !t.selectable(e)) return; const b = bboxOf(id); if (b && (e.type === "frame" ? G.contains(m, b) : G.intersects(m, b))) hit.add(id); });
      R.st.sel = withGroups([...hit]); drawUI(); return;
    }
    if (d.kind === "move") {
      let dx = p.x - d.start.x, dy = p.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * R.st.view.s < 3) return;
      d.moved = true;
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      // snapping (edgeless-arrange.js sets R.snap)
      R.st.guides = [];
      if (R.snap && !ev.altKey) { const ob = G.union([...d.ids].map(id => { const o = d.orig.get(id); const t = R.types[o.type]; return o.type === "connector" || (t && t.noSnap) ? null : G.bbox(o); }).filter(Boolean)); if (ob) { const s = R.snap({ x: ob.x + dx, y: ob.y + dy, w: ob.w, h: ob.h }, d.ids); dx += s.dx; dy += s.dy; R.st.guides = s.guides; } }
      d.ids.forEach(id => { const o = d.orig.get(id), e = R.st.els.get(id); if (!e) return; Object.keys(e).forEach(k => delete e[k]); Object.assign(e, clone(o)); moveEl(e, dx, dy); });
      drawSoon(); return;
    }
    if (d.kind === "resize") {
      if (d.ids.length === 1) {
        const id = d.ids[0], o = d.orig.get(id), e = R.st.els.get(id); const og = d.og.get(id);
        const nb = G.resize(Object.assign({}, og), d.k, p.x, p.y, d.keep || ev.shiftKey || (R.types[o.type] && R.types[o.type].keepRatio), 4);
        Object.keys(e).forEach(k => delete e[k]); Object.assign(e, clone(o)); scaleEl(e, nb, og);
      } else {
        const nb = G.resize(Object.assign({ r: 0 }, d.box), d.k, p.x, p.y, true, 8);
        scaleGroup(d.ids, d.box, nb, id => d.og.get(id), id => { const e = R.st.els.get(id); Object.keys(e).forEach(k => delete e[k]); Object.assign(e, clone(d.orig.get(id))); return e; });
      }
      drawSoon(); return;
    }
    if (d.kind === "rotate") {
      const b = d.box; const cx = b.x + b.w / 2, cy = b.y + b.h / 2; let a = G.angleAt(cx, cy, p.x, p.y); if (ev.shiftKey) a = Math.round(a / 15) * 15;
      d.ids.forEach(id => {
        const o = d.orig.get(id), e = R.st.els.get(id); const t = R.types[o.type]; if (t && t.noRotate) return;
        if (d.ids.length === 1) { e.r = Math.round(a * 10) / 10; if (e.r > 180) e.r -= 360; return; }
        const og = d.og.get(id); const [nx, ny] = G.rotate(og.x + og.w / 2, og.y + og.h / 2, cx, cy, a); e.x = nx - og.w / 2; e.y = ny - og.h / 2; e.r = Math.round(((o.r || 0) + a) % 360 * 10) / 10;
      });
      drawSoon(); return;
    }
    const tool = R.tools[d.tool || R.st.tool]; if (tool && tool.move) tool.move(p, ev);
  }
  /** Scale several elements together from their box to box nb (pointer and keyboard resize of a multi-selection): each
   * element's geometry ogOf(id) keeps its place and size relative to the box; elOf(id) is the element to change. */
  function scaleGroup(ids, box, nb, ogOf, elOf) {
    const kx = nb.w / (box.w || 1), ky = nb.h / (box.h || 1);
    ids.forEach(id => { const og = ogOf(id); scaleEl(elOf(id), { x: nb.x + (og.x - box.x) * kx, y: nb.y + (og.y - box.y) * ky, w: og.w * kx, h: og.h * ky }, og); });
  }
  /** Pointer up (or cancel): finish the gesture and save it as one undo step (a cancel puts things back). */
  function onUp(ev, cancel) {
    if (!R.st) return;
    R.st.ptrs.delete(ev.pointerId);
    const d = R.st.drag; if (!d) return;
    if (d.kind === "pinch") { if (R.st.ptrs.size < 2) R.st.drag = null; return; }
    R.st.drag = null; R.st.host.classList.remove("edg-panning");
    if (d.kind === "pan") return;
    if (d.kind === "marquee") { R.st.marquee = null; onSelect(); return; }
    R.st.guides = [];
    if (d.kind === "move") { if (d.moved && !cancel) { (R.dropHooks || []).forEach(f => f(d)); commit("move"); } renderInspector(); drawUI(); return; }
    if (d.kind === "resize" || d.kind === "rotate") { if (!cancel) commit(d.kind); renderInspector(); return; }
    const tool = R.tools[d.tool || R.st.tool]; if (tool && tool.up) tool.up(toWorld(ev), ev, cancel, d);
  }
  /** Abandon the gesture in progress and put the elements back. */
  function cancelDrag() {
    const d = R.st.drag; if (!d) return; R.st.drag = null; R.st.marquee = null; R.st.guides = [];
    if (d.orig) d.orig.forEach((o, id) => R.st.els.set(id, clone(o)));
    if (d.tool && R.tools[d.tool] && R.tools[d.tool].cancel) R.tools[d.tool].cancel(d);
    drawSoon();
  }
  R.cancelDrag = cancelDrag;
  /** The cursor for what is under the pointer (handles, elements, the tool's own). */
  function hover(ev) {
    if (ev.target.closest && ev.target.closest(CHROME)) return;
    const r = R.st.svg.getBoundingClientRect(); const hk = R.st.tool === "select" ? handleAt(ev.clientX - r.left, ev.clientY - r.top) : null;
    const cur = R.st.space ? "grab" : R.st.tool === "hand" ? "grab" : hk ? (hk === "rot" ? "alias" : { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" }[hk]) : (R.tools[R.st.tool] && R.tools[R.st.tool].cursor) || "default";
    R.st.svg.style.cursor = cur;
    const tool = R.tools[R.st.tool]; if (tool && tool.hover) tool.hover(toWorld(ev), ev);
  }
  /** Wheel: pan (Shift turns vertical into horizontal), or zoom around the pointer with Ctrl / Cmd (a trackpad pinch). */
  function onWheel(ev) {
    if (!R.st || ev.target.closest(CHROME) || ev.target.closest(".edg-note-ed")) return;
    ev.preventDefault(); const r = R.st.svg.getBoundingClientRect();
    if (ev.ctrlKey || ev.metaKey) { const f = Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) * 0.012); zoomBy(f, ev.clientX - r.left, ev.clientY - r.top); return; }
    const k = ev.deltaMode === 1 ? 16 : 1; const dx = ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX, dy = ev.shiftKey && !ev.deltaX ? 0 : ev.deltaY;
    setView({ s: R.st.view.s, tx: R.st.view.tx - dx * k, ty: R.st.view.ty - dy * k });
  }
  /** Double-click: edit an element's text (plug-in handlers first), or with the select tool add a text element on empty space. */
  function onDbl(ev) {
    if (!R.st || ev.target.closest(CHROME) || ro()) return;
    const p = toWorld(ev); const id = pick(p.x, p.y);
    if (id) { if (hook("dblclick", id, p).some(Boolean)) return; R.st.sel = new Set([id]); onSelect(); startEdit(id); return; }
    if (R.st.tool === "select" && R.tools.text && R.tools.text.at) R.tools.text.at(p);
  }

  /* ======================================================================
     11. KEYBOARD (window, capture: only while the board has focus and nothing is being typed)
     ====================================================================== */
  const typing = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "") || el.isContentEditable);
  /** Switch to a tool (read-only boards only allow read-only tools), ending any edit. */
  function setTool(name) {
    if (!R.tools[name]) return; if (ro() && !R.tools[name].readOnly) return;
    endEdit(true); R.st.tool = name; renderChrome(); hover({ target: R.st.svg, clientX: -1, clientY: -1 }); announce(R.tools[name].label());
  }
  R.setTool = setTool; entryLayers(R, "edg:")("setTool"); // Layers "edg:setTool"; this file calls the plain function
  /** Arrow keys (Shift: 10 units): move the selection and what moves with it, then say its new top-left corner in the live region. */
  function nudge(dx, dy) { const ids = moveSet(); if (!ids.size) return; ids.forEach(id => moveEl(R.st.els.get(id), dx, dy)); commit("nudge"); sayBox([...ids], "movedTo"); }
  /** Say the selection's box after a keyboard move ("movedTo": its top-left corner) or resize ("sizeTo": its width and
   * height) in the board's polite live region, in whole world units. */
  function sayBox(ids, what) {
    R.st.geo = resolve(); const one = ids.length === 1 && what === "sizeTo" ? geoOf(ids[0]) : null; const b = one || contentBox(ids.filter(id => R.st.geo.has(id))); if (!b) return;
    const r = Math.round;
    announce(what === "movedTo" ? IT("movedTo", "Moved to {x}, {y}", { x: r(b.x), y: r(b.y) }) : IT("sizeTo", "Size {w} by {h}", { w: r(b.w), h: r(b.h) }));
  }
  /** Alt + arrow keys (Shift: 10 units): resize the selection from the keyboard. Right / Down widen / heighten it, Left / Up
   * narrow it, keeping its top-left corner (one element: through its se, e or s handle, rotated with it; a keepRatio type
   * keeps its proportions; several: their box, scaled together). Elements without resize handles are left as they are. */
  function resizeBy(dw, dh) {
    const ids = [...R.st.sel].filter(id => R.st.els.has(id) && R.st.geo.has(id)); const hd = handlesFor(ids); if (!hd) return;
    if (ids.length === 1) {
      const e = R.st.els.get(ids[0]), og = Object.assign({}, geoOf(ids[0])), t = R.types[e.type]; const keys = hd.handles.map(x => x.k);
      const k = ["se", "e", "s"].find(x => keys.includes(x)); if (!k) return;
      if (t && t.keepRatio && og.w > 0 && og.h > 0) { if (dw) dh = dw * og.h / og.w; else dw = dh * og.w / og.h; }
      const h = G.HANDLES[k]; const [px, py] = G.rotate(og.x + og.w * h[0] + (h[0] === 1 ? dw : 0), og.y + og.h * h[1] + (h[1] === 1 ? dh : 0), og.x + og.w / 2, og.y + og.h / 2, og.r || 0);
      scaleEl(e, G.resize(og, k, px, py, false, 4), og);
    } else {
      const box = contentBox(ids); if (!box) return;
      scaleGroup(ids, box, { x: box.x, y: box.y, w: Math.max(4, box.w + dw), h: Math.max(4, box.h + dh) }, id => Object.assign({}, geoOf(id)), id => R.st.els.get(id));
    }
    commit("resize"); renderInspector(); sayBox(ids, "sizeTo");
  }
  /** Tab / Shift+Tab: select the next or previous element in stacking order and bring it into view. */
  function cycle(dir) {
    const list = R.placedInZOrder().filter(e => !(R.types[e.type] && R.types[e.type].selectable && !R.types[e.type].selectable(e)));
    if (!list.length) return; const cur = [...R.st.sel][0]; let i = list.findIndex(e => e.id === cur); i = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    R.st.sel = new Set([list[i].id]); onSelect();
    const b = bboxOf(list[i].id); const a = toScreen(b.x, b.y), z = toScreen(b.x + b.w, b.y + b.h);
    if (a.x < 0 || a.y < 0 || z.x > vw() || z.y > vh()) setView({ s: R.st.view.s, tx: vw() / 2 - (b.x + b.w / 2) * R.st.view.s, ty: vh() / 2 - (b.y + b.h / 2) * R.st.view.s });
  }
  /** The board's keys while it has focus and nothing is being typed (tools, undo / redo, select all, duplicate, delete, arrows to move, Alt + arrows to resize, zoom, Space to pan; plug-in keys first): Edgeless._.on.keydown, which js/whiteboard/whiteboard.js calls from its start-up window listener. @param {KeyboardEvent} ev */
  function onKey(ev) {
    if (!R.st || !R.st.host.isConnected) return;
    const ae = document.activeElement; if (!ae || !R.st.host.contains(ae) || typing(ev.target) || typing(ae)) return;
    if (!$q("#modalWrap").hidden || R.st.presenting) return;
    const k = ev.key, mod = ev.ctrlKey || ev.metaKey;
    const run = fn => { ev.preventDefault(); ev.stopImmediatePropagation(); fn(); };
    if (hook("keys", ev, k).some(Boolean)) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
    if (k === " " && !mod) { run(() => { if (!R.st.space) { R.st.space = true; R.st.svg.style.cursor = "grab"; } }); return; }
    if (mod && !ev.altKey) {
      const lk = k.toLowerCase();
      if (lk === "z") return run(() => undoRedo(ev.shiftKey));
      if (lk === "y") return run(() => undoRedo(true));
      if (lk === "a") return run(() => { R.st.sel = new Set([...R.st.els.keys()].filter(id => R.st.geo.has(id) && R.st.els.get(id).type !== "mmnode")); onSelect(); });
      if (lk === "d") return run(duplicate);
      if (k === "=" || k === "+") return run(() => zoomBy(1.25));
      if (k === "-") return run(() => zoomBy(0.8));
      if (k === "0") return run(() => zoomBy(1 / R.st.view.s));
      return;
    }
    if (ev.altKey && !mod && k.startsWith("Arrow") && R.st.sel.size && !ro()) { const n = ev.shiftKey ? 10 : 1; return run(() => resizeBy(k === "ArrowRight" ? n : k === "ArrowLeft" ? -n : 0, k === "ArrowDown" ? n : k === "ArrowUp" ? -n : 0)); }
    if (ev.altKey) return;
    if (k === "Escape") return run(() => { if (R.st.drag) cancelDrag(); else if (R.st.tool !== "select") setTool("select"); else if (R.st.sel.size) { R.st.sel.clear(); R.st.enteredGroup = false; onSelect(); } else R.st.host.blur(); });
    if ((k === "Delete" || k === "Backspace") && R.st.sel.size) return run(() => remove([...R.st.sel]));
    if (k === "Enter" && R.st.sel.size === 1) return run(() => startEdit([...R.st.sel][0]));
    if (k === "Tab") return run(() => cycle(ev.shiftKey ? -1 : 1));
    if (k.startsWith("Arrow") && R.st.sel.size && !ro()) { const n = ev.shiftKey ? 10 : 1; return run(() => nudge(k === "ArrowLeft" ? -n : k === "ArrowRight" ? n : 0, k === "ArrowUp" ? -n : k === "ArrowDown" ? n : 0)); }
    if (k === "!" || (ev.shiftKey && ev.code === "Digit1")) return run(fitAll);
    if (k === "@" || (ev.shiftKey && ev.code === "Digit2")) return run(fitSel);
    const tool = Object.keys(R.tools).find(n => R.tools[n].key && R.tools[n].key.toLowerCase() === k.toLowerCase() && (!!R.tools[n].shift === ev.shiftKey));
    if (tool) return run(() => setTool(tool));
  }
  R.on.keydown = onKey; // js/whiteboard/whiteboard.js listens at start-up (window, capture), so the board keeps its place before later key handlers
  R.on.keyup = ev => { if (R.st && ev.key === " " && R.st.space) { R.st.space = false; R.st.svg.style.cursor = ""; } };
  window.addEventListener("resize", () => { if (R.st) { sizeHost(); applyView(); } });
  window.addEventListener("pagehide", () => saveView());

  /* ---------- clipboard (copy, cut, paste: the system clipboard, so it works between boards) ---------- */
  const active = () => !!R.st && R.st.host.isConnected && document.activeElement && R.st.host.contains(document.activeElement) && !typing(document.activeElement);
  R.on.copy = ev => { if (!active() || !R.st.sel.size) return; const d = copyData([...R.st.sel]); ev.clipboardData.setData("text/plain", JSON.stringify({ [MARK]: 1, elements: d })); ev.preventDefault(); R.st.clip = d; announce(IT("copied", "{n, plural, one {Copied # element} other {Copied # elements}}", { n: d.length })); };
  R.on.cut = ev => { if (!active() || !R.st.sel.size || ro()) return; const d = copyData([...R.st.sel]); ev.clipboardData.setData("text/plain", JSON.stringify({ [MARK]: 1, elements: d })); ev.preventDefault(); R.st.clip = d; remove([...R.st.sel], { toast: false }); };
  R.on.paste = ev => {
    if (!active() || ro()) return; const cd = ev.clipboardData; if (!cd) return;
    const files = [...(cd.files || [])].filter(f => /^image\//.test(f.type));
    if (files.length && R.insertImages) { ev.preventDefault(); R.insertImages(files, viewCentre()); return; }
    const txt = TrellisInbound.pasteText(ev, { max: 8e6 }); // inbound boundary (lib/inbound.js): refused text pastes nothing here
    if (txt === null) return;
    let data = null; try { const o = SafeJSON.or(txt, null, { maxBytes: 8388608, maxDepth: 32 }); if (o && o[MARK] && Array.isArray(o.elements)) data = o.elements; } catch (e) { /* not ours */ }
    ev.preventDefault();
    if (data) { pasteEls(data, { at: viewCentre() }); return; }
    if (hook("paste", txt).some(Boolean)) return;
    if (txt.trim() && R.tools.text && R.tools.text.at) R.tools.text.at(viewCentre(), txt.slice(0, M.MAX_TEXT));
  };

  Object.assign(R, { bind, endEdit, setTool, startEdit });
})();
