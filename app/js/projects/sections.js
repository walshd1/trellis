/* Insert a heading from the keyboard (W6U.insertHeading; w6u).
 * Loads at start-up (an index.html script).
 * ACT handlers: form:w6u-hd. Registers: HELP_SECTIONS.
 * Tests: wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const W = W6U;

  /* ======================================================================
     8. INSERT A HEADING FROM THE KEYBOARD (Things Cmd+Shift+N → Alt+Shift+N)
     ====================================================================== */
  const typing = isTypingEl;
  /** Insert a heading in the open project at the keyboard task's place (or at the end), from the keyboard; toasts outside a project. → whether it inserted */
  function insertHeading() {
    const r = String(S.route || ""); if (!r.startsWith("project-")) { toast(IT("hdOnlyProj", "Headings go in projects. Open a project first.")); return false; }
    const p = S.projects[r.slice(8)]; if (!p) return false;
    const t = typeof kbTask === "function" ? kbTask() : null;
    if (t && t.projectId === p.id && window.W5U && W5U.mpInsertAt && W5U.mpInsertAt(t.id, "above", true)) return true;
    openModal(`<h2>${esc(IT("hdNew", "New heading"))}</h2><p class="sub">${esc(IT("hdSub", "Adds a heading at the end of “{name}”. Highlight a to-do first to insert the heading above it.", { name: p.name }))}</p><form class="stack" data-form="w6u-hd" data-id="${esc(p.id)}" autocomplete="off"><input class="ctl" name="title" required maxlength="120" aria-label="${esc(IT("hdNew", "New heading"))}" placeholder="${esc(IT("hdPh", "Heading name"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("hdAdd", "Add heading"))}</button></div></form>`);
    setTimeout(() => { const i = $1('#modalWrap form[data-form="w6u-hd"] input'); if (i) i.focus(); }, 0);
    return true;
  }
  W.insertHeading = insertHeading;
  ACT["form:w6u-hd"] = f => { const p = S.projects[f.dataset.id]; const name = f.title.value.trim(); if (!p || !name) return; p.sections = (p.sections || []).concat([{ id: newId(), title: name.slice(0, 120) }]); saveProject(p); closeModal(); toast(IT("hdMade", "Added heading “{name}”", { name })); scheduleRender(); };
  window.addEventListener("keydown", e => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== "KeyN" || e.defaultPrevented) return;
    if (typing(e.target) || !$1("#modalWrap").hidden) return;
    if (insertHeading() !== false) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // Keyboard help (every preset): the two wave-6 keys and the sidebar drag rule.
  HELP_SECTIONS.push(() => {
    try {
      const g = $1("#modalWrap .help-grid"); if (g && !g.querySelector(".w6u-help")) g.insertAdjacentHTML("beforeend", [["Ctrl/Cmd+O", IT("helpQo", "Quick Open: jump to a project, tag or perspective")], ["Alt+Shift+N", IT("helpHd", "New heading in a project")], [IT("helpDragK", "Drag a project"), IT("helpDrag", "In the sidebar: drop on a project's top or bottom edge to reorder, on its middle (or hold Alt) to make it a sub-project")]].map(([k, d]) => `<div class="w6u-help"><span class="kbd">${esc(k)}</span> ${esc(d)}</div>`).join(""));
    } catch (e) {}
  });
  if (typeof KP !== "undefined" && KP.P && KP.P.things) KP.P.things.help.push(["Alt+Shift+N", IT("thHeading", "New heading in a project (Cmd+Shift+N in Things; browsers keep Ctrl+Shift+N)")]);
})();
