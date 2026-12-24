/* Edgeless whiteboards, start-up registrations (prefix edg) — whiteboard.js. The canvas and its tools are a Lazy group
 * (CONTRACT.md section 5 "Lazy groups" and "Edgeless whiteboards"): lib/edgeless-geom.js and js/whiteboard/edgeless*.js load
 * when the browser is idle while Settings → Choose how Trellis works → Features → Whiteboards is on (featWhiteboard, on by
 * default), and on first use either way (a board page, the Whiteboards list, the Page / Edgeless switch, New whiteboard).
 * The element model (lib/edgeless-model.js, TrellisEdgeless) stays at start-up, and boards are ordinary page fields
 * (page.mode, page.edgeless), so a switched-off feature's boards still sync, export and back up.
 * Globals: Edgeless (the API object: {_: R} now, with R.M = TrellisEdgeless and the hook lists other files push to at
 * start-up; js/whiteboard/edgeless.js adds mount, destroy, setMode, state and the rest of R when it loads).
 * Registers: window keydown / keyup (capture) and document copy / cut / paste listeners that hand over to
 * Edgeless._.on (so the board's keys keep their place before later handlers), ROUTES (a page in edgeless mode → "edg-page", first; "edgeless" → "edg-list"), BODY stubs for both, AFTER (the
 * Page / Edgeless switch on a doc page; mounts the board), ACT stubs edg-mode and edg-new, NAV_EXTRA "Whiteboards",
 * PALETTE_PROVIDERS (Present frames as slides, New whiteboard, Whiteboards), ICONS (edgBoard and the edg icons other start-up files use), AFP.pageExtras (the page-mode reading flow of a board's notes,
 * js/notes/pages-extras.js). Strings: edg.*, lzf.wb*. Tests: test/edgeless.smoke.js (EDG-xx), test/features.smoke.js. */
"use strict";
const Edgeless = { _: { M: TrellisEdgeless, on: {}, types: {}, tools: {}, toolbar: [], hooks: { resolve: [], normalize: [], drawUI: [], inspector: [], topbar: [], keys: [], menu: [], select: [], afterDraw: [], mounted: [], dblclick: [], paste: [], commit: [] } } };
(() => {
  const IT = LXP("edg."), WB = "whiteboard";
  Lazy.group("whiteboard", { files: ["lib/edgeless-geom.js", "js/whiteboard/edgeless.js", "js/whiteboard/edgeless-geometry.js", "js/whiteboard/edgeless-render.js", "js/whiteboard/edgeless-inspector.js", "js/whiteboard/edgeless-input.js", "js/whiteboard/edgeless-elements.js", "js/whiteboard/edgeless-arrange.js", "js/whiteboard/edgeless-notes.js",
    "js/whiteboard/edgeless-mindmap.js", "js/whiteboard/edgeless-present.js", "js/whiteboard/edgeless-export.js", "js/whiteboard/edgeless-templates.js", "js/whiteboard/edgeless-frame-pictures.js",
    "js/whiteboard/edgeless-note-order.js", "js/whiteboard/edgeless-embeds.js", "js/whiteboard/edgeless-quick-connect.js"], needs: ["editor"], key: "featWhiteboard", eager: "idle", kb: 188, area: "whiteboard", tools: ["affine"],
    label: () => LX("lzf.wb", "Whiteboards"), help: () => LX("lzf.wbH", "Draw on pages: shapes, sticky notes, connectors, mind maps and frames to present. Your boards still sync while this is off.") });
  /* The board's keyboard and clipboard listeners, added here so they keep today's place (before js/taskwarrior/undo.js's
     Ctrl+Shift+Z, for one); edgeless.js fills Edgeless._.on when it loads. */
  [[window, "keydown", true], [window, "keyup", true], [document, "copy"], [document, "cut"], [document, "paste"]].forEach(([t, k, cap]) => t.addEventListener(k, ev => { const f = Edgeless._.on[k]; if (f) f(ev); }, !!cap));
  Object.assign(ICONS, { // the whiteboard icons other start-up files use too (js/notes/docs-png-export.js, zettel-more-ui.js)
    edgBoard: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/><path d="M7 13l3-3 2 2 4-4"/>', edgExport: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 14v6h14v-6"/>',
    edgUp: '<path d="M12 19V5M5 12l7-7 7 7"/>', edgDown: '<path d="M12 5v14M5 12l7 7 7-7"/>' });
  /* page-<id> of a page in edgeless mode; page-<id>~<elementId> opens the board focused on an element (first of the routes) */
  ROUTES.unshift(route => {
    const m = /^page-(.+?)(?:~([A-Za-z0-9_-]{1,40}))?$/.exec(String(route || "")); if (!m) return null;
    const p = AFP.get(m[1]); if (!p || (p.mode !== "edgeless" && !m[2])) return null;
    return { kind: "edg-page", pageId: p.id, focusId: m[2] || null, peek: p.mode !== "edgeless", title: AFP.titleOf(p), noHead: true, noQuickAdd: true, wide: true, headKey: "edg:" + p.id };
  });
  Lazy.body(WB, "edg-page");
  Lazy.act(WB, "edg-mode", "edg-new");
  /** A doc page's tool row gets the Page / Edgeless switch (while the feature is on); a board page mounts the board once the group is loaded, any other view closes it. */
  AFTER.push(m => {
    if (m && m.kind === "afp-page" && Lazy.on(WB)) {
      const p = AFP.get(m.pageId); const row = $(`#viewBody .afp-doc[data-afp-page="${CSS.escape(m.pageId)}"] .afp-tools`);
      if (p && row && !p.deletedAt && !row.querySelector('[data-act="edg-mode"]')) row.insertAdjacentHTML("afterbegin", `<button type="button" class="btn sm" data-act="edg-mode" data-v="edgeless" data-pid="${esc(p.id)}" aria-pressed="false" ${p.locked ? "disabled" : ""} title="${esc(IT("toEdgeless", "Open this page as a whiteboard"))}">${ic("edgBoard")}<span>${esc(IT("edgelessMode", "Edgeless"))}</span></button>`);
    }
    if (!Lazy.loaded(WB)) { if (m && m.kind === "edg-page" && Lazy.on(WB)) Lazy.load(WB).then(scheduleRender, () => {}); return; } // drawn while the group was still loading: mount when it is there
    if (!m || m.kind !== "edg-page") { if (Edgeless.state) Edgeless.destroy(); return; }
    Edgeless.mount(m.pageId, m.focusId); if (Edgeless.state) Edgeless.state.peek = !!m.peek;
  });
  /* the whiteboards list (js/whiteboard/edgeless-templates.js draws it) */
  ROUTES.push(route => (route === "edgeless" ? { kind: "edg-list", title: IT("boards", "Whiteboards"), noQuickAdd: true, get actions() { return `<button type="button" class="btn sm primary" data-act="edg-new">${ic("plus")}${esc(IT("newBoard", "New whiteboard"))}</button>`; } } : null));
  Lazy.body(WB, "edg-list");
  Lazy.nav(WB, { group: "more", route: "edgeless", get label() { return IT("boards", "Whiteboards"); }, icon: "edgBoard" });
  /* palette: Present (with a board open; it came from edgeless-present.js), then New whiteboard and Whiteboards, in today's order */
  PALETTE_PROVIDERS.push(() => [{ group: "Commands", label: () => { if (!Edgeless.state) throw new Error("no board"); return IT("present", "Present frames as slides"); }, run: () => setTimeout(() => ACT["edg-present"](null, null, {}), 0) }]);
  PALETTE_PROVIDERS.push(() => (Lazy.on(WB) ? [{ group: "Create", label: () => IT("newBoard", "New whiteboard"), run: () => setTimeout(() => ACT["edg-new"](), 0) }, { group: "Navigate", label: () => IT("boards", "Whiteboards"), run: () => setTimeout(() => go("edgeless"), 0) }] : []));
  /* Page mode reading flow (FULL-AFFINE 59): a doc-mode page shows its board's own notes (js/notes/pages-extras.js, loaded on first need) */
  AFP.pageExtras.push(p => (globalThis.PagesX ? PagesX.flowHTML(p) : (p.mode !== "edgeless" && (p.edgeless || []).some(n => n && n.type === "note" && !n.doc && n.md) && lzJS("notes/pages-extras").then(() => renderBody()), "")));
})();
