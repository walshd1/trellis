/* Complete a project when its last action is completed (OmniFocus; prefix fd). */
"use strict";
(() => {
  const W = FDX;
  const FD = LXP("fd.");
  const { $1, sw } = W._h;

  /* ======================================================================
     7c. Project: complete when completing its last action (OmniFocus)
     ====================================================================== */
  COMPLETE_HOOKS.push(t => {
    const p = t && S.projects[t.projectId]; if (!p || p.deletedAt || (p.status || "active") !== "active" || !p.autoComplete) return;
    const open = all().filter(x => x.projectId === p.id && isOpen(x) && x.status !== "reference");
    if (!open.length) completeProject(p.id);
  });
  if (typeof createProject === "function") {
    const o = createProject;
    createProject = function (fields) { // eslint-disable-line no-global-assign
      const f = fields || {}; return o.call(this, S.settings.projectAutoComplete && f.autoComplete === undefined ? Object.assign({}, f, { autoComplete: true }) : f);
    };
  }
  SETTINGS_SECTIONS.push({ id: "fd-proj", title: () => FD("projTitle", "Completing projects"), html: () => sw("projectAutoComplete", !!S.settings.projectAutoComplete, FD("projSet", "New projects complete when their last action is done"), FD("projSetSub", "Each project can change this in Edit project. When it is off, Trellis asks for the next action instead.")) });
  if (typeof openModal === "function") {
    const o = openModal;
    openModal = function () { // eslint-disable-line no-global-assign
      const r = o.apply(this, arguments);
      try {
        const f = $1('#modalWrap form[data-form="pj-project"]');
        if (f && !f.querySelector('[name="fdAuto"]')) {
          const p = S.projects[f.dataset.id]; const on = p ? !!p.autoComplete : !!S.settings.projectAutoComplete;
          const html = `<label class="pj-check fd-auto"><input type="checkbox" name="fdAuto" ${on ? "checked" : ""}> ${esc(FD("projAuto", "Complete when completing the last action"))}</label>`;
          const fav = f.querySelector(".pj-check"); if (fav) fav.insertAdjacentHTML("beforebegin", html); else { const rb = f.querySelector(".row-btns"); if (rb) rb.insertAdjacentHTML("beforebegin", html); }
        }
      } catch (e) {}
      return r;
    };
  }
  if (ACT["form:pj-project"]) {
    const o = ACT["form:pj-project"];
    ACT["form:pj-project"] = function (form) {
      const id = form.dataset.id; const box = form.querySelector('[name="fdAuto"]'); const val = box ? box.checked : undefined; const before = new Set(Object.keys(S.projects));
      const r = o.apply(this, arguments);
      const p = id ? S.projects[id] : Object.values(S.projects).find(x => !before.has(x.id));
      if (p && val !== undefined && !!p.autoComplete !== val) { p.autoComplete = val; saveProject(p); }
      return r;
    };
  }

  addStyle(`
  .fd-auto{margin-top:-4px}
  `);
  if (S.ready) scheduleRender();
})();
