/* Edgeless whiteboards, canvas core (prefix edg) — edgeless.js. CONTRACT.md "Edgeless whiteboards"; tests:
 * test/edgeless.smoke.js (EDG-xx), test/edgeless-model.test.js, test/edgeless-geom.test.js.
 * Clean-room: AFFiNE's edgeless mode was studied for its behaviour only (public docs, UI strings, the auditor's specs in
 * docs/benchmarks/FULL-AFFINE.md); none of its code (blocksuite, the editor) is used.
 * This file keeps the board's state, mount, view, commit / undo, selection, routes, tools, styles, look and standalone SVG;
 * the rest of the canvas core is in js/whiteboard/edgeless-geometry.js, edgeless-render.js, edgeless-inspector.js and
 * edgeless-input.js, which load right after it in the "whiteboard" Lazy group and share its object Edgeless._ (R): the
 * core calls their functions as R.x, and puts what they use on R before they run. Tests also: test/edgeless-split.test.js.
 * Module notes (the rest of this comment, moved for the start-up weight): CONTRACT.md, whiteboard chapter, "Module notes kept out of start-up files". */
"use strict";
(() => {
  const M = Edgeless._.M = TrellisEdgeless, G = TrellisEdgelessGeom;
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
     STATE, MOUNT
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
      <div class="edg-zoom" role="group" aria-label="${esc(IT("zoom", "Zoom"))}"></div><canvas class="edg-mini" width="160" height="110" aria-label="${esc(IT("minimap", "Minimap"))}" role="img"></canvas>`;
    const s = {
      pid: p.id, host, u, svg: $q(".edg-svg", host), world: $q(".edg-world", host), layer: $q(".edg-layer", host), ui: $q(".edg-ui", host), html: $q(".edg-html", host),
      els: new Map(), base: new Map(), src: null, nodes: new Map(), hnodes: new Map(), orderSig: "", geo: new Map(),
      view: Object.assign({ tx: 80, ty: 80, s: 1 }, (lsGet("edg-view-v1", {}) || {})[p.id] || {}), sel: new Set(), tool: "select", sub: {},
      undo: [], redo: [], drag: null, ptrs: new Map(), space: false, guides: [], marquee: null, edit: null, wantFocus: false,
      mini: lsGet("edg-mini-v1", true) !== false, grid: !!(lsGet("edg-grid-v1", {}) || {})[p.id], uiExtra: "",
    };
    if (!(s.view.s >= MIN_S && s.view.s <= MAX_S) || !isFinite(s.view.tx) || !isFinite(s.view.ty)) s.view = { tx: 80, ty: 80, s: 1 };
    R.bind(s);
    return s;
  }
  /** Close the open board: end an edit, save its view and remove its host element (Edgeless.destroy). */
  function destroy() {
    if (!st) return;
    R.endEdit(true); saveView();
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
    R.renderChrome(); applyView(); R.draw();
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
     VIEW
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
    R.drawUI(); R.miniSoon(); saveViewSoon();
  }
  const setView = v => { st.view = { tx: v.tx, ty: v.ty, s: Math.max(MIN_S, Math.min(MAX_S, v.s)) }; applyView(); };
  /* While the scale changes (wheel or pinch zoom), text and shapes render for speed; full quality 160 ms after the last step. */
  let zoomT = null;
  const zooming = () => { st.host.classList.add("edg-zooming"); clearTimeout(zoomT); zoomT = setTimeout(() => { if (st) st.host.classList.remove("edg-zooming"); }, 160); };
  /** Zoom by factor f around a screen point (the centre by default), within 10 %–6,400 %. */
  function zoomBy(f, sx, sy) { const s = Math.max(MIN_S, Math.min(MAX_S, st.view.s * f)); zooming(); setView(G.zoomAt(st.view, s, sx == null ? vw() / 2 : sx, sy == null ? vh() / 2 : sy)); }
  function contentBox(ids) { const bs = (ids || [...st.els.keys()]).map(id => R.box(id)).filter(Boolean); return G.union(bs); }
  function fitBox(b, max = 2) { if (!b) return; setView(G.fit(b, vw(), vh(), Math.min(80, vw() / 8), MIN_S, max)); }
  const fitAll = () => { st.geo = R.resolve(); const b = contentBox(); if (b) fitBox(b); else setView({ tx: 80, ty: 80, s: 1 }); };
  const fitSel = () => { st.geo = R.resolve(); if (st.sel.size) fitBox(contentBox([...st.sel]), 4); };
  function focusOn(id) { st.geo = R.resolve(); st.sel = new Set([id]); fitBox(R.box(id), 2); onSelect(); }
  const toWorld = ev => { const r = st.svg.getBoundingClientRect(); return G.toWorld(st.view, ev.clientX - r.left, ev.clientY - r.top); };
  const toScreen = (x, y) => G.toScreen(st.view, x, y);

  /* ======================================================================
     COMMIT, UNDO
     ====================================================================== */
  /** Write the working copies to the page (one Store write) and record the diff as one undo step. */
  function commit(label, o = {}) {
    if (!st || ro()) return false;
    hook("normalize");
    const before = new Map(), after = new Map();
    st.els.forEach((e, id) => { const j = J(e); if (st.base.get(id) !== j) { before.set(id, st.base.has(id) ? st.base.get(id) : null); after.set(id, j); } });
    st.base.forEach((j, id) => { if (!st.els.has(id)) { before.set(id, j); after.set(id, null); } });
    if (!after.size && !o.force) { R.drawSoon(); return false; }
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
    R.renderChrome(); R.drawSoon();
  }
  function syncFromPageForce() { st.src = null; st.els = new Map(); syncFromPage(); R.drawSoon(); }
  /** Undo (or redo) the last board change: put the elements back as they were and save. */
  function undoRedo(redo) {
    if (!st || ro()) return; R.endEdit(false);
    const stack = redo ? st.redo : st.undo; const e = stack.pop(); if (!e) return;
    const use = redo ? e.after : e.before;
    use.forEach((j, id) => { if (j === null) { st.els.delete(id); st.sel.delete(id); } else st.els.set(id, JSON.parse(j)); });
    (redo ? st.undo : st.redo).push(e);
    const ch = new Map(); use.forEach((j, id) => ch.set(id, j));
    // the base follows (a recorded step is not recorded again)
    write(ch); onSelect(); announce(redo ? IT("redone", "Redone") : IT("undone", "Undone"));
  }

  /* ======================================================================
     SELECTION, ADD, REMOVE
     ====================================================================== */
  function onSelect() { if (!st) return; hook("select"); R.renderInspector(); R.drawUI(); const els = selEls(); if (els.length === 1) announce(IT("selOne", "Selected {what}", { what: R.typeLabel(els[0]) + (els[0].text || els[0].title ? ": " + String(els[0].text || els[0].title).slice(0, 60) : "") })); else if (els.length) announce(IT("nSel", "{n, plural, one {# element} other {# elements}}", { n: els.length })); }
  const announce = msg => { if (st) srSay(msg); };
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
  /** The elements that have a resolved geometry, bottom to top. */
  const placedInZOrder = R.placedInZOrder = () => M.sortByZ([...st.els.values()]).filter(e => st.geo.has(e.id));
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
    onSelect(); R.drawSoon();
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
    onSelect(); R.drawSoon();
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
     ROUTES: page-<id> of a page in edgeless mode; page-<id>~<elementId> opens the board focused on an element
     ====================================================================== */
  // the route, the Page / Edgeless switch and the mount on render are in js/whiteboard/whiteboard.js (start-up)
  BODY["edg-page"] = m => `<div class="edg-slot" data-edg-slot="${esc(m.pageId)}"></div>`;
  // another device's edit (or an import, a restore) of the open board: reload the working copies unless a gesture runs
  Store.on("change", cs => {
    if (!st) return;
    const hit = cs.ops.some(op => op.coll === "pages" && (op.id === st.pid || op.kind === "replace"));
    if (!hit) return; const p = page(); if (!p) return;
    if (p.edgeless !== st.src) { if (st.drag || st.edit) { st.stale = true; return; } st.src = null; const sel = st.sel; syncFromPage(); st.sel = new Set([...sel].filter(id => st.els.has(id))); R.drawSoon(); R.renderInspector(); }
    themeClass();
  });

  /* ======================================================================
     TOOLS: select and hand (the rest: edgeless-elements.js and later)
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
      R.drawSoon();
    },
    up(p, ev, cancel, d0) {
      const d = d0 || {}; let e = d.el;
      if (cancel) { if (e) st.els.delete(e.id); R.drawSoon(); return; }
      if (!e) { const sz = o.size || [160, 100]; e = o.make({ x: p.x - sz[0] / 2, y: p.y - sz[1] / 2, w: sz[0], h: sz[1] }); e.z = nextZ(); st.els.set(e.id, e); }
      if (o.after) o.after(e);
      st.sel = new Set([e.id]); if (!o.stay) st.tool = "select";
      commit("add " + e.type); R.renderChrome(); onSelect();
      if (o.edit) R.startEdit(e.id);
    },
  });
  R.tools.shape = R.boxTool({
    name: "shape", key: "S", icon: "edgShape", label: () => IT("tShape", "Shape"),
    make: b => ({ id: newEid(), type: "shape", kind: st.sub.shape || "rect", x: b.x, y: b.y, w: b.w, h: b.h, style: R.defStyle("shape") }),
    sub: () => M.SHAPES.map(k => R.btn("edg-sub", null, IT("shape." + k, k), { v: "shape:" + k, text: IT("shape." + k, k), on: (st.sub.shape || "rect") === k, pressed: (st.sub.shape || "rect") === k })).join(""),
  });
  R.toolbar.push("shape");
  ACT["edg-sub"] = (el, e, c) => { const [tool, v] = String(c.v).split(":"); st.sub[tool] = v; R.renderChrome(); st.host.focus({ preventScroll: true }); };
  actLayers("edg-sub");

  /* ======================================================================
     STYLES (shared tokens only; light / dark; 400 px)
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
.edg-ro .edg-tools{opacity:.85}
@media (max-width:640px){.edg-mini{display:none}.edg-title{width:110px}.edg-insp{top:96px}.edg-tools{bottom:8px}.edg-zoom{bottom:62px;right:6px}.edg-sub{bottom:58px}}
`);

  /* ======================================================================
     LOOK: the board's own theme (page.edgelessTheme: auto / light / dark) and the look-and-feel modes
     ====================================================================== */
  ICONS.edgTheme = '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>';
  const THEMES = ["auto", "light", "dark"];
  const themeLabel = t => ({ auto: IT("themeAuto", "Board theme: follows the app"), light: IT("themeLight", "Board theme: light"), dark: IT("themeDark", "Board theme: dark") }[t]);
  R.hooks.topbar.push(() => { const p = page(); const t = (p && p.edgelessTheme) || "auto"; return R.btn("edg-theme", "edgTheme", themeLabel(t), { on: t !== "auto", pressed: t !== "auto", disabled: ro() }); });
  ACT["edg-theme"] = () => { const p = page(); if (!p || ro()) return; const t = THEMES[(THEMES.indexOf(p.edgelessTheme || "auto") + 1) % 3]; AFP.update(p.id, { edgelessTheme: t }); themeClass(); R.renderChrome(); R.drawMini(); announce(themeLabel(t)); };
  // the look-and-feel modes (js/settings/look-and-feel.js) restyle the shared tokens the board uses; a few shapes follow their tools
  addStyle(`body.lf-appflowy .edg-tools,body.lf-appflowy .edg-tl,body.lf-appflowy .edg-tr{border-radius:999px}
body.lf-todoist .edg-tools,body.lf-mstodo .edg-tools{border-radius:8px}body.lf-mindwtr .edg-b.on{background:var(--accent);color:var(--accent-ink)}`);

  /* ======================================================================
     STANDALONE SVG (presentation, export): the same markup with colours resolved, no scripts, no outside links
     ====================================================================== */
  const SVG_NS = "http://www.w3.org/2000/svg", SVG_TAGS = new Set("g path rect circle ellipse polygon polyline line text tspan image".split(" "));
  /** Defence in depth for markup leaving the app (the renderers already escape every text and URL): parsed without running
   * anything, then only the drawing tags the renderers use are kept, without event or style attributes, outside url()
   * references, or any href that is not a data: picture or a local fragment. "" when it holds no SVG. */
  function svgSafe(svg) {
    const tpl = document.createElement("template"); tpl.innerHTML = String(svg);
    const root = tpl.content.querySelector("svg"); if (!root) return "";
    [root, ...root.querySelectorAll("*")].forEach(el => {
      if (el !== root && (el.namespaceURI !== SVG_NS || !SVG_TAGS.has(el.localName))) { el.remove(); return; }
      [...el.attributes].forEach(a => {
        const k = a.name.toLowerCase(), v = a.value;
        const bad = /^(xlink:)?href$/.test(k) ? !/^(data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+|#[\w-]+)$/.test(v) : k.startsWith("on") || k === "style" || /url\(\s*["']?(?!#)[^\s"']/i.test(v);
        if (bad) el.removeAttribute(a.name);
      });
    });
    return new XMLSerializer().serializeToString(root);
  }
  /** The board (or the elements in ids, or the area box) as a standalone SVG string: {svg, box}. */
  function toSvg(o = {}) {
    if (!st) return null;
    st.geo = R.resolve();
    const all = placedInZOrder().filter(e => !o.ids || o.ids.has(e.id));
    const box0 = o.box || G.union(all.map(e => R.box(e.id)).filter(Boolean)) || { x: 0, y: 0, w: 400, h: 300 };
    const pad = o.pad == null ? 40 : o.pad; const b = { x: box0.x - pad, y: box0.y - pad, w: box0.w + 2 * pad, h: box0.h + 2 * pad };
    const ctx = { resolved: true, editing: null, st };
    const els = o.box ? all.filter(e => { const bb = R.box(e.id); return bb && G.intersects(bb, b); }) : all;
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
  R.commit = commit; R.select = select; R.onSelect = onSelect; R.add = add; R.remove = remove; R.newId = newEid; R.nextZ = nextZ; R.topZ = topZ;
  R.contentBox = contentBox; R.toWorld = toWorld; R.toScreen = toScreen;
  R.f2 = f2; R.page = page; R.ro = ro; R.setView = setView; R.fitBox = fitBox; R.fitAll = fitAll; R.zoomBy = zoomBy; R.vw = vw; R.vh = vh;
  R.undoRedo = undoRedo; R.copyData = copyData; R.duplicate = duplicate; R.lsGet = lsGet; R.lsSet = lsSet; R.clone = clone; R.mount = mount; R.destroy = destroy; R.MARK = MARK;
  // for js/whiteboard/edgeless-geometry.js, -render.js, -inspector.js and -input.js (they load right after this file)
  Object.assign(R, { $q, MAX_S, MIN_S, NS, announce, applyView, fitSel, hook, pasteEls, saveView, sizeHost, viewCentre, withGroups });
  Object.defineProperty(R, "st", { get: () => st });
  Object.defineProperties(Edgeless, Object.getOwnPropertyDescriptors({ mount, destroy, get setMode() { return R.setMode; } /* js/whiteboard/edgeless-inspector.js */, get state() { return st; }, framesToSlides: () => M.framesToSlides(st ? [...st.els.values()] : []) }));
})();
