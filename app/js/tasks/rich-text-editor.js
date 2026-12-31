/* Rich-text task notes (prefix ux), the start-up part: the task editor's layout settings (EL), the notes mode of the open task,
 * the toolbar's button list (js/settings/key-rebinding.js names them) and the call that puts the editor into the drawer.
 * The editor is js/tasks/rich-text-edit.js, the Lazy group "richnotes", which the groups "drawer"
 * (js/tasks/drawer.js) and "editor" (js/notes/editor-core.js) need.
 * Loads at start-up (an index.html script). Registers: Hooks: drawer:open. Tests: ui-extra.smoke.js. */
"use strict";
(function () {
  if (!window.UX) return;
  const W = UX;
  const EL_DEF = { mode: "panel", notes: "preview", hidden: {}, order: ["scheduling", "organization", "details"], fields: [] };
  const EL = () => Object.assign({}, EL_DEF, S.settings.editorLayout || {});
  const notesMode = id => { const nm = S.ui.notesMode || (S.ui.notesMode = {}); return nm[id]; };
  // before opening; outermost-first like the wrappers these replaced: checklist.js 10, workspaces.js 20, this 30
  Hooks.on("drawer:open", id => {
    const nm = S.ui.notesMode || (S.ui.notesMode = {}); const pref = EL().notes;
    if (id && nm[id] === undefined && (pref === "edit" || pref === "rich")) nm[id] = pref;
  }, 30);
  const RT_BTNS = [["bold", "B", "Bold"], ["italic", "I", "Italic"], ["strike", "S", "Strikethrough"], ["h1", "H1", "Heading"], ["h2", "H2", "Subheading"], ["ul", "•", "Bulleted list"], ["ol", "1.", "Numbered list"], ["task", "☐", "Checklist"], ["quote", "❝", "Quote"], ["code", "</>", "Code"], ["link", "🔗", "Link"], ["table", "▦", "Table (inside a table: add a row)"], ["image", "🖼", "Image from attachments"]];
  Lazy.group("richnotes", { files: ["js/tasks/rich-text-edit.js"], kb: 17, area: "tasks" }); // needed by "drawer" and "editor"
  Object.assign(W._h, { EL, RT_BTNS, notesMode, decorateNotes: () => { if (W._h.decorateRich) W._h.decorateRich(); } }); // the drawer draws only with its group in
})();
