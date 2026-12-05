/* Todoist quick add: #Inbox /Section, "* " uncompletable; Add above / below (w5u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-unc. Registers: AFTER, DRAWER_SECTIONS, QA_LAYERS, Hooks: task:beforeComplete, Pipes:
 *   quickadd:fields, Layers: act:form:fx-ins.
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $all = $$;
  const mode = () => S.settings.quickAddMode || "mindwtr";
  const norm = s => String(s || "").trim().toLowerCase();
  const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  /* ======================================================================
     2. TODOIST QUICK ADD: #Inbox /Section, "* " uncompletable; add above / below in any list
     ====================================================================== */
  const inboxSecs = () => (S.settings.inboxSections || []).filter(s => s && !s.archived);
  const INBOX_RE = /(^|\s)#inbox(?=\s|$)/i;
  QA_LAYERS.push((text, inner) => { // the outermost quick-add layer
    const s = String(text == null ? "" : text);
    if (mode() !== "todoist" || !INBOX_RE.test(s) || activeProjects().some(p => norm(p.name) === "inbox")) return inner(text);
    let rest = s.replace(INBOX_RE, " "); let sec = null;
    for (const x of inboxSecs().slice().sort((a, b) => (b.name || "").length - (a.name || "").length)) {
      const re = new RegExp("(^|\\s)/" + escRe(x.name) + "(?=\\s|$)", "i"); if (re.test(rest)) { rest = rest.replace(re, " "); sec = x; break; }
    }
    const p = inner(rest.replace(/\s+/g, " ").trim());
    delete p.newProjectName; p.projectId = null; p.sectionId = sec ? sec.id : null; p.status = "inbox";
    p.chips = (p.chips || []).filter(c => c.kind !== "project").concat([{ kind: "project", label: sec ? IT("inboxSec", "Inbox / {name}", { name: sec.name }) : IT("inbox", "Inbox") }]);
    return p;
  });
  Pipes.add("quickadd:fields", f => {
    if (mode() === "todoist" && /^\*\s+\S/.test(f.title || "")) { f.title = f.title.replace(/^\*\s+/, ""); f.uncompletable = true; }
    return f;
  });
  Hooks.on("task:beforeComplete", c => {
    const t = S.tasks[c.id]; if (!(t && t.uncompletable && !isDoneStatus(t))) return;
    try { toast(IT("noComplete", "“{title}” can't be completed. Turn that off in its details.", { title: (t.title || "").slice(0, 40) })); } catch (e) { console.error(e); }
    return false;
  }, -20);
  AFTER.push(() => {
    $all("#viewBody .row[data-id]").forEach(r => {
      const t = S.tasks[r.dataset.id]; if (!t || !t.uncompletable) return; r.classList.add("w5u-unc");
      const c = r.querySelector(':scope > .check[data-act="toggle"]'); if (c) c.outerHTML = `<span class="w5u-nocheck" aria-hidden="true"></span>`;
    });
  });
  DRAWER_SECTIONS.push(t => (t && !t.deletedAt && (t.uncompletable || mode() === "todoist")) ? `<label class="switch w5u-unc-sw"><input type="checkbox" data-act-change="w5u-unc" data-id="${esc(t.id)}" ${t.uncompletable ? "checked" : ""}><span>${esc(IT("uncLabel", "Can't be completed"))}<div class="sub">${esc(IT("uncSub", "No checkbox: use it as a header or a note in the list. In Todoist style, start a title with “* ” to do this."))}</div></span></label>` : "");
  ACT["w5u-unc"] = (el, e, c) => { const t = S.tasks[el.dataset.id]; if (!t) return; updateTask(t.id, { uncompletable: !!el.checked }); if (typeof renderDrawer === "function") renderDrawer(); };
  // Add task above / below: lists without a project order (Inbox, Next, Today …) keep the new task next to the reference.
  { // Layers "act:form:fx-ins" (js/tasks/task-menu.js)
    Layers.add("act:form:fx-ins", (args, inner) => {
      const f = args[0];
      const ref = S.tasks[f.dataset.ref]; const where = f.dataset.where; const before = new Set(Object.keys(S.tasks));
      const r = inner(args);
      const nt = Object.values(S.tasks).find(x => !before.has(x.id));
      if (ref && nt && !String(S.route || "").startsWith("project-") && window.VX && typeof VX.reorderTo === "function") {
        try { renderBody(); VX.reorderTo(nt.id, ref.id, where !== "above"); } catch (x) { console.error(x); }
      }
      return r;
    });
  }

  addStyle(`
  .row.w5u-unc .row-title{font-weight:600}
  .w5u-nocheck{display:inline-block;width:20px;height:20px;flex:0 0 20px;margin:0 2px}
  .w5u-unc-sw{margin-top:8px}
  `);
})();
