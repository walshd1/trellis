"use strict";
/* Trellis: a button block on a page (docs/benchmarks/GAPS-INDUSTRY.md row D12).
 *
 * A line `[[button:<kind>|<target>|<label>]]` draws a button; one click does one thing:
 *   page    a new sub-page of this page from the template page <target> (js/notes/templates-and-daily.js), and opens it
 *   task    a new task in the project <target>, and opens it
 *   status  sets this page's status (<target>: draft, progress, ready, or empty for none)
 * The slash command "Button" adds one; "Edit" on the block (shown while the page can be edited) opens a dialog for its
 * label, what it does and its target. A button whose template or project is gone says so and does nothing. A click
 * works on a locked page too (it never changes the page's text), but not in the Trash and not outside a page (a
 * slide, a preview). Published pages and exports leave the line out (js/notes/docs-publish.js, src/lib/docmodel.js).
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * Actions: pgb-run, pgb-edit, pgb-kind (change), form:pgb. API: AFP.buttons = {KINDS, buttonMd, buttonOf, run}.
 * Strings: pgb.* (lazy). Tests: test/industry-gaps.smoke.js (IG-56), test/industry-gaps.test.js (IGU-49).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("pgb."), KINDS = ["page", "task", "status"], STATUSES = ["draft", "progress", "ready"];
  const BTN_RE = /^\[\[button:(page|task|status)\|([^|\]\n]*)\|([^\]\n]+)\]\]$/;
  const clean = (s, n) => String(s == null ? "" : s).replace(/[\]\n\r]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  /** The Markdown line of a button; "" when the kind is unknown or the label is empty. */
  const buttonMd = (kind, target, label) => { const l = clean(label, 80); return KINDS.includes(kind) && l ? `[[button:${kind}|${clean(target, 80).replace(/\|/g, "")}|${l}]]` : ""; };
  /** A button line read back: {kind, target, label}, or null. */
  const buttonOf = md => { const m = BTN_RE.exec(String(md || "").trim()); return m ? { kind: m[1], target: m[2].trim(), label: m[3].trim() } : null; };
  const statusL = s => { const f = AFP.pageStatuses && AFP.pageStatuses[s]; return f ? f() : T("none", "No status"); };
  /** What a button points at: a template page, a project, or a status; null when it is gone or unknown. */
  function targetOf(b) {
    if (b.kind === "page") { const t = AFP.get(b.target); return t && !t.deletedAt ? t : null; }
    if (b.kind === "task") { const p = Object.prototype.propertyIsEnumerable.call(S.projects, b.target) ? S.projects[b.target] : null; return p && !p.deletedAt ? p : null; }
    return !b.target || STATUSES.includes(b.target) ? { status: b.target || null } : null;
  }
  /** Do what button `b` says for page `pid`. @returns {string} what was made or set ("page:<id>", "task:<id>", "status:<s>"), or "" when nothing was done */
  function run(b, pid) {
    const p = AFP.get(pid), t = b && targetOf(b); if (!p || p.deletedAt) return "";
    if (!t) { toast(T("gone", "This button's target is gone.")); return ""; }
    if (b.kind === "page") return "page:" + NoteTemplates.newFromTemplate(t.id, { title: AFP.titleOf(t), parentId: p.id }).id; // opens the new page
    if (b.kind === "task") { const k = createTask({ title: T("newTask", "New task"), projectId: t.id }); openDrawer(k.id); return "task:" + k.id; }
    const ae = /** @type {HTMLElement|null} */ (document.activeElement); if (ae && ae.blur) ae.blur(); // the page is not redrawn while the caret is in its text
    AFP.update(p.id, { pstatus: t.status }); render(); toast(T("statusSet", "Page status: {status}", { status: statusL(t.status) })); return "status:" + (t.status || "");
  }
  const stOf = AFP.marks.stOf; // js/notes/page-marks.js, earlier in the group
  AFE.registerBlock({ id: "button", line: BTN_RE, render: (md, mode) => { const b = buttonOf(md) || { kind: "status", target: "", label: "" }, ok = !!targetOf(b);
    return String(html`<div class="pgb"><button type="button" class="btn ${ok ? "primary" : ""} pgb-b" data-act="pgb-run" ${ok ? "" : html`title="${T("gone", "This button's target is gone.")}"`}>${b.label}</button>${mode === "edit" ? html`<button type="button" class="btn sm pgb-edit" data-act="pgb-edit">${LX("pgm.edit", "Edit")}</button>` : ""}</div>`); } });
  AFE.registerSlash({ id: "pgb-button", label: () => T("slash", "Button"), keywords: "button action click template new page task status automation", icon: "▣", run: st => { AFE.insertHTML(st, AFE.mdToHtml(buttonMd("status", "ready", T("defLabel", "Mark as ready")))); } });

  let cur = null; // the block being edited: {el, st}
  const opts = (list, sel) => list.map(([v, l]) => html`<option value="${v}" ${v === sel ? "selected" : ""}>${l}</option>`);
  /** One target chooser of the dialog (shown only for its kind). */
  const pick = (kind, label, list, b) => html`<label class="stack" data-pgb-for="${kind}" ${b.kind === kind ? "" : "hidden"}>${label}<select class="ctl" name="t-${kind}">${opts(list, b.kind === kind ? b.target : "")}</select></label>`;
  Object.assign(ACT, {
    "pgb-run": el => { const blk = el.closest(".afe-ext"), doc = el.closest(".afp-doc[data-afp-page]"); if (blk && doc) run(buttonOf(blk.dataset.md || blk.dataset.src), doc.dataset.afpPage); }, // outside a page (a slide, a preview): nothing
    "pgb-edit": el => { const blk = el.closest(".afe-ext"), st = blk && stOf(blk), b = blk && buttonOf(blk.dataset.md); if (!st || !b) return; cur = { el: blk, st };
      const tpls = NoteTemplates.templates().map(t => [t.id, AFP.titleOf(t)]), projs = activeProjects().map(p => [p.id, p.name]).sort((a, c) => String(a[1]).localeCompare(String(c[1])));
      openModal(String(html`<h2>${T("slash", "Button")}</h2><form data-form="pgb" class="stack"><label class="stack">${T("label", "Label")}<input class="ctl" name="label" maxlength="80" required value="${b.label}"></label>
        <label class="stack">${T("does", "What it does")}<select class="ctl" name="kind" data-act-change="pgb-kind">${opts([["page", T("kPage", "Make a page from a template")], ["task", T("kTask", "Add a task to a project")], ["status", T("kStatus", "Set this page's status")]], b.kind)}</select></label>
        ${pick("page", T("tpl", "Template"), tpls, b)}${pick("task", T("project", "Project"), projs, b)}${pick("status", T("status", "Status"), STATUSES.map(s => [s, statusL(s)]).concat([["", T("none", "No status")]]), b)}
        <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("pgm.save", "Save")}</button></div></form>`)); },
    "pgb-kind": el => { el.form.querySelectorAll("[data-pgb-for]").forEach(x => { x.hidden = x.dataset.pgbFor !== el.value; }); },
    "form:pgb": f => { const kind = f.kind.value, md = buttonMd(kind, f["t-" + kind].value, f.label.value), c = cur; cur = null; closeModal(); if (md && c && c.el.isConnected) AFE.replaceBlock(c.st, c.el, md); },
  });
  AFP.buttons = { KINDS, buttonMd, buttonOf, run };
  addStyle(`.pgb{display:flex;gap:8px;align-items:center;margin:6px 0}.pgb-edit{opacity:0}.pgb:hover .pgb-edit,.pgb-edit:focus-visible{opacity:1}@media (hover:none){.pgb-edit{opacity:1}}`);
})();
