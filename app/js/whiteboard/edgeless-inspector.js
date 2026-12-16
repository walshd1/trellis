/* Edgeless whiteboards, chrome and inspector (prefix edg) — edgeless-inspector.js: the top bar, toolbar and zoom bar
 * (renderChrome, btn), the style inspector (renderInspector, setStyle), menus and their actions (openMenu, closeMenus),
 * and the board / page mode switch (setMode).
 * Split out of js/whiteboard/edgeless.js (the canvas core) for maintainability; loads lazily with it (lazy, loaded by
 * js/whiteboard/whiteboard.js Lazy.group("whiteboard"), right after edgeless.js, in the order geometry, render, inspector,
 * input). It takes what it uses from the core's shared object Edgeless._ (R) when it runs — names of files after it at
 * call time (R.x) — and puts what the core and the later files call on R. No globals of its own.
 * CONTRACT.md "Edgeless whiteboards". Tests: test/edgeless.smoke.js (EDG-xx), test/edgeless-*.smoke.js, test/edgeless-split.test.js,
 * test/html-tag.smoke.js (HT-90). */
"use strict";
(() => {
  const R = Edgeless._;
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  const { $q, IT, M, MARK, colour, commit, copyData, destroy, drawMini, duplicate, fitAll, fitSel, hook, lsSet, page, pasteEls, remove, ro, selected: selEls, typeLabel, undoRedo, viewCentre, zoomBy } = R;

  /* ======================================================================
     CHROME: top bar, toolbar, zoom bar, inspector
     ====================================================================== */
  /** A toolbar button; o: {on, cls, v, title, pressed, disabled, extra (attribute markup, e.g. ' aria-haspopup="menu"'), text}. */
  const btnH = (act, icon, label, o = {}) => html`<button type="button" class="edg-b${o.on ? " on" : ""}${o.cls ? " " + o.cls : ""}" data-act="${act}"${o.v != null ? html` data-v="${o.v}"` : ""} aria-label="${label}" title="${o.title || label}"${o.pressed != null ? html` aria-pressed="${!!o.pressed}"` : ""}${o.disabled ? " disabled" : ""}${raw(o.extra || "")}>${icon ? icH(icon) : ""}${o.text ? html`<span>${o.text}</span>` : ""}</button>`;
  const btn = (...a) => String(btnH(...a)); // a string: the other whiteboard files add it to their own markup strings
  R.btn = btn;
  /** Rebuild part of the chrome without losing keyboard focus: the same control (data-act + data-v) or the board keeps it. */
  function keepFocus(fn) {
    const ae = document.activeElement; const had = !!R.st && !!ae && R.st.host.contains(ae) && ae !== R.st.host;
    const act = had && ae.dataset ? ae.dataset.act : null, v = had && ae.dataset ? ae.dataset.v : null;
    fn();
    if (had && R.st && !R.st.host.contains(document.activeElement)) {
      const n = act ? [...R.st.host.querySelectorAll(`[data-act="${CSS.escape(act)}"]`)].find(b => (b.dataset.v || null) === (v || null)) : null;
      (n || R.st.host).focus({ preventScroll: true });
    }
  }
  function renderChrome() { if (R.st) keepFocus(renderChrome0); }
  /** Draw the board's top bar (title, Page / Edgeless switch, plug-in buttons), the tool bar with the current tool's sub-toolbar and the zoom bar. */
  function renderChrome0() {
    if (!R.st) return; const p = page(); if (!p) return; const h = R.st.host;
    $q(".edg-top", h).innerHTML = String(html`<div class="edg-tl"><input class="edg-title" data-edg-title="${p.id}" value="${p.title || ""}" placeholder="${IT("untitled", "Untitled board")}" aria-label="${IT("titleAria", "Board title")}" maxlength="300" ${ro() ? "readonly" : ""}>
      <div class="edg-seg" role="group" aria-label="${IT("modeAria", "Page mode")}">${btnH("edg-mode", "edgPage", IT("pageMode", "Page"), { v: "doc", text: IT("pageMode", "Page"), pressed: false })}${btnH("edg-mode", "edgBoard", IT("edgelessMode", "Edgeless"), { v: "edgeless", text: IT("edgelessMode", "Edgeless"), pressed: true, on: true })}</div></div>
      <div class="edg-tr">${btnH("edg-undo", "edgUndo", IT("undo", "Undo") + " (Ctrl+Z)", { disabled: !R.st.undo.length })}${btnH("edg-redo", "edgRedo", IT("redo", "Redo") + " (Ctrl+Shift+Z)", { disabled: !R.st.redo.length })}${raw(hook("topbar").filter(Boolean).join(""))}${btnH("edg-mini", "edgMini", IT("minimapT", "Minimap"), { pressed: R.st.mini, on: R.st.mini })}</div>`);
    const tools = R.toolbar.filter(n => R.tools[n]).map(n => { const t = R.tools[n]; const lab = t.label() + (t.key ? ` (${t.shift ? "Shift+" : ""}${t.key})` : ""); return btn("edg-tool", t.icon, lab, { v: n, pressed: R.st.tool === n, on: R.st.tool === n, disabled: ro() && !t.readOnly }); }).join("");
    $q(".edg-tools", h).innerHTML = tools;
    const sub = R.tools[R.st.tool] && R.tools[R.st.tool].sub ? R.tools[R.st.tool].sub() : ""; const sb = $q(".edg-sub", h); sb.hidden = !sub; sb.innerHTML = sub;
    $q(".edg-zoom", h).innerHTML = String(html`${btnH("edg-zoom", "edgMinus", IT("zoomOut", "Zoom out") + " (Ctrl+-)", { v: "out" })}<button type="button" class="edg-b edg-zpct" data-act="edg-zoom" data-v="100" aria-label="${IT("zoom100", "Zoom to 100%")}" title="${IT("zoom100", "Zoom to 100%")} (Ctrl+0)">${Math.round(R.st.view.s * 100)}%</button>${btnH("edg-zoom", "edgPlus", IT("zoomIn", "Zoom in") + " (Ctrl+=)", { v: "in" })}${btnH("edg-zoom", "edgFit", IT("zoomFit", "Zoom to fit") + " (Shift+1)", { v: "fit" })}`);
    renderInspector0();
  }
  R.renderChrome = renderChrome;
  function renderInspector() { if (R.st) keepFocus(renderInspector0); }
  /** Draw the style inspector for the selection (fill, stroke, width, dash, font, size, opacity … as the selected types allow), or hide it. */
  function renderInspector0() {
    if (!R.st) return; const box = $q(".edg-insp", R.st.host);
    const els = selEls();
    if (!els.length || R.st.drag) { box.hidden = true; box.innerHTML = ""; return; }
    box.setAttribute("aria-label", IT("inspAria", "Selection: {what}", { what: els.length === 1 ? typeLabel(els[0]) : IT("nSel", "{n, plural, one {# element} other {# elements}}", { n: els.length }) }));
    let h = "";
    if (!ro()) h += hook("inspector", els).filter(Boolean).join('<span class="edg-sep"></span>');
    h += (h ? '<span class="edg-sep"></span>' : "") + (ro() ? "" : btn("edg-dup", "edgDup", IT("duplicate", "Duplicate") + " (Ctrl+D)") + btn("edg-del", "edgTrash", IT("delete", "Delete") + " (Delete)", { disabled: els.every(e => e.locked) })) + btn("edg-menu", "edgMore", IT("more", "More actions"));
    box.innerHTML = h; box.hidden = false;
  }
  R.renderInspector = renderInspector;
  /** A colour picker: swatches for every palette colour (popover). */
  R.swatches = (k, cur, label) => String(html`<span class="edg-pick"><button type="button" class="edg-b edg-swb" data-act="edg-pop" data-v="sw-${k}" aria-label="${label}" title="${label}" aria-haspopup="true"><span class="edg-sw" style="background:${cur && cur !== "none" ? colour(cur, k === "fill" ? "fill" : "stroke") : "transparent"}"></span></button><span class="edg-popv" data-pop="sw-${k}" hidden>${M.PALETTE.map(c => html`<button type="button" class="edg-swatch${c === cur ? " on" : ""}" data-act="edg-set" data-k="${k}" data-v="${c}" aria-label="${IT("c." + c, c)}" title="${IT("c." + c, c)}" style="background:${c === "none" ? "transparent" : colour(c, k === "fill" ? "fill" : "stroke")}">${c === "none" ? "⌀" : ""}</button>`)}</span></span>`);
  R.selectBox = (k, cur, opts, label) => String(html`<select class="edg-selc" data-act-change="edg-setsel" data-k="${k}" aria-label="${label}" title="${label}">${opts.map(([v, l]) => html`<option value="${v}"${String(v) === String(cur) ? " selected" : ""}>${l}</option>`)}</select>`);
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
    R.st.sel.forEach(id => { const e = R.st.els.get(id); if (!e || e.locked) return; e.style = Object.assign({}, e.style || {}, { [k]: val }); n++; R.rememberStyle(e.type, { [k]: val }); });
    if (n) commit("style");
  }


  /* ======================================================================
     MENUS, ACTIONS
     ====================================================================== */
  function closeMenus() { if (!R.st) return; R.st.host.querySelectorAll(".edg-menu").forEach(m => m.remove()); R.st.host.querySelectorAll(".edg-popv").forEach(m => { m.hidden = true; }); }
  R.closeMenus = closeMenus;
  /** A popup menu at screen point (x, y) (relative to the board). items: [[label, act, v?] | "-"] */
  function menuAt(x, y, items, label) {
    closeMenus(); const m = document.createElement("div"); m.className = "edg-menu"; m.setAttribute("role", "menu"); m.setAttribute("aria-label", label || IT("menu", "Actions"));
    m.innerHTML = String(html`${items.filter(Boolean).map(it => (it === "-" ? html`<hr>` : html`<button type="button" role="menuitem" class="edg-mi" data-act="${it[1]}"${it[2] != null ? html` data-v="${it[2]}"` : ""}${it[3] ? " disabled" : ""}>${it[0]}</button>`))}`);
    R.st.host.appendChild(m); const r = R.st.host.getBoundingClientRect();
    const left = Math.max(4, Math.min(x - r.left, r.width - m.offsetWidth - 4)), top = Math.max(4, Math.min(y - r.top, r.height - m.offsetHeight - 4));
    m.style.left = left + "px"; m.style.top = top + "px"; const f = m.querySelector("button:not([disabled])"); if (f) f.focus();
    m.addEventListener("keydown", ev => { const bs = [...m.querySelectorAll("button:not([disabled])")]; const i = bs.indexOf(document.activeElement); if (ev.key === "ArrowDown") { ev.preventDefault(); (bs[i + 1] || bs[0]).focus(); } else if (ev.key === "ArrowUp") { ev.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); } else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeMenus(); R.st.host.focus(); } });
    return m;
  }
  R.menuAt = menuAt;
  /** The board's context menu at a screen point: copy, duplicate, delete, arrange, plug-in items, or paste and select all on empty space. */
  function openMenu(x, y) {
    const sel = selEls();
    const items = [];
    if (sel.length && !ro()) items.push([IT("copy", "Copy") + " (Ctrl+C)", "edg-copy"], [IT("duplicate", "Duplicate") + " (Ctrl+D)", "edg-dup"]);
    if (!ro() && (R.st.clip || navigator.clipboard)) items.push([IT("paste", "Paste") + " (Ctrl+V)", "edg-paste"]);
    hook("menu", sel).forEach(l => { if (l && l.length) items.push("-", ...l); });
    if (sel.length && !ro()) items.push("-", [IT("delete", "Delete") + " (Delete)", "edg-del"]);
    if (!items.length) items.push([IT("zoomFit", "Zoom to fit"), "edg-zoom", "fit"]);
    menuAt(x, y, items);
  }
  ACT["edg-menu"] = el => { const r = el.getBoundingClientRect(); openMenu(r.left, r.bottom + 4); };
  ACT["edg-tool"] = (el, e, c) => { R.setTool(c.v); R.st.host.focus({ preventScroll: true }); };
  actLayers("edg-tool");
  ACT["edg-zoom"] = (el, e, c) => { if (c.v === "in") zoomBy(1.25); else if (c.v === "out") zoomBy(0.8); else if (c.v === "fit") fitAll(); else if (c.v === "sel") fitSel(); else zoomBy(1 / R.st.view.s); };
  ACT["edg-undo"] = () => undoRedo(false);
  ACT["edg-redo"] = () => undoRedo(true);
  ACT["edg-mini"] = () => { R.st.mini = !R.st.mini; lsSet("edg-mini-v1", R.st.mini); renderChrome(); drawMini(); };
  ACT["edg-dup"] = () => { closeMenus(); duplicate(); };
  ACT["edg-del"] = () => { closeMenus(); remove([...R.st.sel]); };
  ACT["edg-copy"] = () => { closeMenus(); const d = copyData([...R.st.sel]); R.st.clip = d; const t = JSON.stringify({ [MARK]: 1, elements: d }); Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(t)).catch(() => {}); toast(IT("copied", "{n, plural, one {Copied # element} other {Copied # elements}}", { n: d.length })); };
  ACT["edg-paste"] = async () => {
    closeMenus(); let data = null;
    try { const t = navigator.clipboard ? await navigator.clipboard.readText() : ""; const o = SafeJSON.or(t, null, { maxBytes: 8388608, maxDepth: 32 }); if (o && o[MARK]) data = o.elements; } catch (e) { /* not readable */ }
    pasteEls(data || R.st.clip || [], { at: viewCentre() });
  };
  ACT["edg-pop"] = el => { const k = el.dataset.v; const pop = R.st.host.querySelector(`.edg-popv[data-pop="${CSS.escape(k)}"]`); const open = pop && pop.hidden; closeMenus(); if (pop && open) { pop.hidden = false; const b = pop.querySelector("button"); if (b) b.focus(); } };
  ACT["edg-set"] = el => { closeMenus(); setStyle(el.dataset.k, el.dataset.v); };
  ACT["edg-setsel"] = el => setStyle(el.dataset.k, el.value);
  actLayers("edg-setsel");
  ACT["edg-mode"] = (el, e, c) => setMode(el.dataset.pid || (R.st && R.st.pid) || c.id, c.v);
  /** Switch a page between Page (doc) and Edgeless mode. The first switch to edgeless puts the page's text on the canvas as
   * a note (edgeless-notes.js R.onFirstEdgeless). */
  function setMode(pid, mode) {
    const p = AFP.get(pid); if (!p || p.locked) return;
    if (mode === "edgeless") {
      const patch = { mode: "edgeless" }; if (!Array.isArray(p.edgeless)) patch.edgeless = [];
      if (R.onFirstEdgeless && !(Array.isArray(p.edgeless) && p.edgeless.length)) patch.edgeless = R.onFirstEdgeless(p);
      AFP.update(pid, patch);
    } else { if (R.st && R.st.pid === pid) { R.endEdit(true); } AFP.update(pid, { mode: "doc" }); destroy(); }
    invalidateHeader(); go("page-" + pid); // js/core/ui-base.js: re-render the header for the new mode
  }
  R.setMode = setMode;
  // live title edits
  document.addEventListener("input", ev => { const el = ev.target; if (!el || !el.dataset || !el.dataset.edgTitle) return; const p = AFP.get(el.dataset.edgTitle); if (p && !p.locked) { AFP.update(p.id, { title: el.value.slice(0, 300) }, true); const tt = $q("#topTitle"); if (tt) tt.textContent = AFP.titleOf(p); } });
  document.addEventListener("keydown", ev => { if (ev.target && ev.target.dataset && ev.target.dataset.edgTitle && ev.key === "Enter") { ev.preventDefault(); R.st && R.st.host.focus(); } });
  document.addEventListener("pointerdown", ev => { if (R.st && !R.st.host.contains(ev.target)) { R.st.wantFocus = false; closeMenus(); } }, true);

  Object.assign(R, { btn, closeMenus, openMenu, renderChrome, renderInspector, setMode, setStyle });
})();
