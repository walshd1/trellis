/* Fixture for app/test/html-tag.smoke.js (HT-89): js/whiteboard/edgeless-templates.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* Edgeless whiteboards: templates and the whiteboards list (prefix edg) — edgeless-templates.js. CONTRACT.md "Edgeless
 * whiteboards"; test EDG-70. Clean-room (AFFiNE behaviour only).
 *   - Templates: kanban board, flowchart, mind map, retrospective (lib/edgeless-model.js TEMPLATES) and the user's own,
 *     saved from a selection (settings.edgTemplates = [{id, name, els, updatedAt}], at most 30 of at most 300 elements;
 *     they sync with the settings and are checked with the element schema when used).
 *   - Route "edgeless": every page in edgeless mode, and "New whiteboard" (also in the command palette and the sidebar). */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, G = R.G, IT = R.IT;
  const st = () => R.st;
  ICONS.edgTpl = '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/>';
  const MAX_TPL = 30, MAX_TPL_ELS = 300;
  /** The built-in templates as [id, label, description] (lib/edgeless-model.js TEMPLATES: kanban, flowchart, mind map, retrospective). */
  const BUILT = () => [["kanban", IT("tpl.kanbanL", "Kanban board"), IT("tpl.kanbanD", "Three columns of cards")], ["flowchart", IT("tpl.flowL", "Flowchart"), IT("tpl.flowD", "Start, steps, a decision and connectors")], ["mindmap", IT("tpl.mindL", "Mind map"), IT("tpl.mindD", "A topic with four ideas")], ["retro", IT("tpl.retroL", "Retrospective"), IT("tpl.retroD", "Went well, to improve, actions")]];
  /** The user's own templates (settings.edgTemplates), only well-formed ones, at most MAX_TPL. */
  const userTpls = () => (Array.isArray(S.settings.edgTemplates) ? S.settings.edgTemplates : []).filter(t => t && typeof t.id === "string" && typeof t.name === "string" && Array.isArray(t.els)).slice(0, MAX_TPL);
  const tt = (k, fb) => IT(k, fb);
  /** The Templates dialog of the open board: built-in and own templates (own ones can be deleted); a pick is inserted at the centre of the view. */
  function openTemplates() {
    if (!st() || R.ro()) return;
    const mine = userTpls();
    openModal(`<h2>${esc(IT("templates", "Templates"))}</h2><p class="sub">${esc(IT("templatesSub", "Insert a template at the centre of the view."))}</p>
      <div class="choice-grid">${BUILT().map(([k, l, d]) => `<button type="button" class="choice" data-act="edg-tpl" data-v="b:${k}"><b>${esc(l)}</b><span>${esc(d)}</span></button>`).join("")}</div>
      <div class="lbl" style="margin-top:12px">${esc(IT("myTemplates", "Your templates"))}</div>
      ${mine.length ? `<div class="stack">${mine.map(t => `<div class="edg-pp"><button type="button" class="choice" style="flex:1" data-act="edg-tpl" data-v="u:${esc(t.id)}"><b>${esc(t.name)}</b><span>${esc(IT("nEls", "{n, plural, one {# element} other {# elements}}", { n: t.els.length }))}</span></button><button type="button" class="icon-btn" data-act="edg-tpl-del" data-v="${esc(t.id)}" aria-label="${esc(IT("delTpl", "Delete template {name}", { name: t.name }))}">${ic("trash")}</button></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noTemplates", "Select elements and choose “Save as template” to add your own."))}</p>`}
      <div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  }
  R.openTemplates = openTemplates;
  ACT["edg-templates"] = () => openTemplates();
  ACT["edg-tpl"] = (el, e, c) => {
    closeModal(); const s = st(); if (!s) return; const [kind, key] = String(c.v).split(/:(.*)/s);
    let els = [];
    if (kind === "b") els = M.template(key, { newId: R.newId, z: "a", x: 0, y: 0, t: tt });
    else { const t = userTpls().find(x => x.id === key); els = t ? M.usable(t.els).slice(0, MAX_TPL_ELS) : []; }
    if (!els.length) return;
    R.pasteEls(els, { at: R.viewCentre() }); s.host.focus({ preventScroll: true });
    R.announce(IT("tplAdded", "Template inserted"));
  };
  ACT["edg-tpl-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.setAttribute("aria-label", IT("confirmDel", "Confirm delete")); el.classList.add("danger"); return; } setSetting("edgTemplates", userTpls().filter(t => t.id !== c.v)); openTemplates(); };
  /** Save the selection (with what it carries) as a template of the user's. */
  ACT["edg-tpl-save"] = () => {
    R.closeMenus(); const s = st(); if (!s || !s.sel.size) return;
    openModal(`<h2>${esc(IT("saveTpl", "Save as template"))}</h2><label class="lbl">${esc(IT("tplName", "Name"))}<input class="ctl" id="edg-tpl-name" maxlength="80" value="${esc(IT("myTpl", "My template"))}"></label><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary" data-act="edg-tpl-save-do">${esc(IT("save", "Save"))}</button></div>`);
    setTimeout(() => { const i = document.getElementById("edg-tpl-name"); if (i) { i.focus(); i.select(); } }, 30);
  };
  ACT["edg-tpl-save-do"] = () => {
    const s = st(); const name = ((document.getElementById("edg-tpl-name") || {}).value || "").trim().slice(0, 80) || IT("myTpl", "My template"); closeModal(); if (!s) return;
    const ids = new Set([...s.sel]); s.sel.forEach(id => { const e = s.els.get(id); if (e && e.type === "frame") R.frameContents(e).forEach(x => ids.add(x)); });
    s.sel = ids; const data = R.copyData([...ids]).slice(0, MAX_TPL_ELS);
    const b = G.union(data.filter(e => e.type !== "mmnode").map(e => G.bbox(e))) || { x: 0, y: 0 };
    const els = M.remap(data, R.newId, { dx: -Math.round(b.x), dy: -Math.round(b.y) });
    if (M.validateBoard(els)) { toast(IT("tplBad", "This selection can't be saved as a template.")); return; }
    const list = userTpls().concat([{ id: R.newId(), name, els, updatedAt: Date.now() }]).slice(-MAX_TPL);
    setSetting("edgTemplates", list); toast(IT("tplSaved", "Saved the template “{name}”.", { name }));
    s.host.focus({ preventScroll: true });
  };
  R.hooks.topbar.push(() => (R.ro() ? "" : R.btn("edg-templates", "edgTpl", IT("templates", "Templates"), {})));
  R.hooks.menu.push(sel => (sel.length && !R.ro() ? [[IT("saveTpl", "Save as template"), "edg-tpl-save"]] : []));

  /* ---------- whiteboards list, new whiteboard ---------- */
  function newBoard() { const p = AFP.create({ title: "" }); AFP.update(p.id, { mode: "edgeless", edgeless: [] }); go("page-" + p.id); return p; }
  R.newBoard = newBoard;
  ACT["edg-new"] = () => newBoard();
  BODY["edg-list"] = () => {
    const ps = AFP.pages().filter(p => p.mode === "edgeless").sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!ps.length) return emptyHTML("edgBoard", IT("noBoards", "No whiteboards yet"), IT("noBoardsSub", "A whiteboard is a page you draw on: shapes, sticky notes, connectors, mind maps and frames you can present."));
    return `<div class="afp-index">${ps.map(p => `<div class="afp-ix"><button type="button" class="afp-kid" data-act="nav" data-route="page-${esc(p.id)}">${ic("edgBoard")}<span>${esc(AFP.titleOf(p))}</span></button><span class="muted afp-small">${esc(IT("nEls", "{n, plural, one {# element} other {# elements}}", { n: Array.isArray(p.edgeless) ? p.edgeless.length : 0 }))} · ${esc(fmtAgo(p.updatedAt || p.createdAt))}</span></div>`).join("")}</div>`;
  };
  // the route, its sidebar entry and the palette items are in js/whiteboard/whiteboard.js (start-up)
})();
