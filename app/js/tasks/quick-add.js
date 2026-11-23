/* Todoist quick add: #Inbox /Section, "* " uncompletable; Add above / below (w5u). */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const mode = () => S.settings.quickAddMode || "mindwtr";
  const norm = s => String(s || "").trim().toLowerCase();
  const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  /* ======================================================================
     2. TODOIST QUICK ADD: #Inbox /Section, "* " uncompletable; add above / below in any list
     ====================================================================== */
  const inboxSecs = () => (S.settings.inboxSections || []).filter(s => s && !s.archived);
  const INBOX_RE = /(^|\s)#inbox(?=\s|$)/i;
  if (typeof parseQuick === "function") {
    const pq0 = parseQuick;
    parseQuick = function (text) { // eslint-disable-line no-global-assign
      const s = String(text == null ? "" : text);
      if (mode() !== "todoist" || !INBOX_RE.test(s) || activeProjects().some(p => norm(p.name) === "inbox")) return pq0.apply(this, arguments);
      let rest = s.replace(INBOX_RE, " "); let sec = null;
      for (const x of inboxSecs().slice().sort((a, b) => (b.name || "").length - (a.name || "").length)) {
        const re = new RegExp("(^|\\s)/" + escRe(x.name) + "(?=\\s|$)", "i"); if (re.test(rest)) { rest = rest.replace(re, " "); sec = x; break; }
      }
      const p = pq0.call(this, rest.replace(/\s+/g, " ").trim());
      delete p.newProjectName; p.projectId = null; p.sectionId = sec ? sec.id : null; p.status = "inbox";
      p.chips = (p.chips || []).filter(c => c.kind !== "project").concat([{ kind: "project", label: sec ? IT("inboxSec", "Inbox / {name}", { name: sec.name }) : IT("inbox", "Inbox") }]);
      return p;
    };
  }
  if (typeof fieldsFromParsed === "function") {
    const ff0 = fieldsFromParsed;
    fieldsFromParsed = function (p, defaults) { // eslint-disable-line no-global-assign
      const f = ff0.apply(this, arguments);
      if (mode() === "todoist" && /^\*\s+\S/.test(f.title || "")) { f.title = f.title.replace(/^\*\s+/, ""); f.uncompletable = true; }
      return f;
    };
  }
  if (typeof completeTask === "function") {
    const ct0 = completeTask;
    completeTask = function (id) { // eslint-disable-line no-global-assign
      const t = S.tasks[id];
      if (t && t.uncompletable && !isDoneStatus(t)) { toast(IT("noComplete", "“{title}” can't be completed. Turn that off in its details.", { title: (t.title || "").slice(0, 40) })); return; }
      return ct0.apply(this, arguments);
    };
  }
  AFTER.push(() => {
    $all("#viewBody .row[data-id]").forEach(r => {
      const t = S.tasks[r.dataset.id]; if (!t || !t.uncompletable) return; r.classList.add("w5u-unc");
      const c = r.querySelector(':scope > .check[data-act="toggle"]'); if (c) c.outerHTML = `<span class="w5u-nocheck" aria-hidden="true"></span>`;
    });
  });
  DRAWER_SECTIONS.push(t => (t && !t.deletedAt && (t.uncompletable || mode() === "todoist")) ? `<label class="switch w5u-unc-sw"><input type="checkbox" data-act-change="w5u-unc" data-id="${esc(t.id)}" ${t.uncompletable ? "checked" : ""}><span>${esc(IT("uncLabel", "Can't be completed"))}<div class="sub">${esc(IT("uncSub", "No checkbox: use it as a header or a note in the list. In Todoist style, start a title with “* ” to do this."))}</div></span></label>` : "");
  ACT["w5u-unc"] = (el, e, c) => { const t = S.tasks[el.dataset.id]; if (!t) return; updateTask(t.id, { uncompletable: !!el.checked }); if (typeof renderDrawer === "function") renderDrawer(); };
  // Add task above / below: lists without a project order (Inbox, Next, Today …) keep the new task next to the reference.
  if (ACT["form:fx-ins"]) {
    const ins0 = ACT["form:fx-ins"];
    ACT["form:fx-ins"] = function (f, e) {
      const ref = S.tasks[f.dataset.ref]; const where = f.dataset.where; const before = new Set(Object.keys(S.tasks));
      const r = ins0.apply(this, arguments);
      const nt = Object.values(S.tasks).find(x => !before.has(x.id));
      if (ref && nt && !String(S.route || "").startsWith("project-") && window.VX && typeof VX.reorderTo === "function") {
        try { renderBody(); VX.reorderTo(nt.id, ref.id, where !== "above"); } catch (x) { console.error(x); }
      }
      return r;
    };
  }

  addStyle(`
  .row.w5u-unc .row-title{font-weight:600}
  .w5u-nocheck{display:inline-block;width:20px;height:20px;flex:0 0 20px;margin:0 2px}
  .w5u-unc-sw{margin-top:8px}
  `);
})();
