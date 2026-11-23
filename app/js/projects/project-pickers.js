/* The drawer's Project picker offers New project… (FixesUI: merged test hook; prefix fx). */
"use strict";
const FixesUI = {};
(() => {
  const FX = LXP("fx.");
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     1. Drawer Project picker → New project…
     ====================================================================== */
  if (typeof renderDrawer === "function") {
    const rd0 = renderDrawer;
    renderDrawer = function () { // eslint-disable-line no-global-assign
      const r = rd0.apply(this, arguments);
      const sel = $1("#drawer #d-proj");
      if (sel && !sel.querySelector('option[value="__fxnew"]')) sel.insertAdjacentHTML("beforeend", `<option value="__fxnew">${esc(FX("newProjectOpt", "New project…"))}</option>`);
      return r;
    };
  }
  document.addEventListener("change", e => {
    const sel = e.target; if (!sel || sel.id !== "d-proj" || sel.value !== "__fxnew") return;
    e.stopImmediatePropagation(); e.stopPropagation();
    const t = S.openId && S.tasks[S.openId]; sel.value = (t && t.projectId) || "";
    let inp = $1("#drawer #fx-newproj");
    if (!inp) { sel.insertAdjacentHTML("afterend", `<input id="fx-newproj" class="ctl" style="margin-top:6px" placeholder="${esc(FX("newProjectPh", "Name the new project, then press Enter"))}" aria-label="${esc(FX("newProjectAria", "New project name"))}">`); inp = $1("#drawer #fx-newproj"); }
    inp.focus();
  }, true);
  document.addEventListener("keydown", e => {
    const inp = e.target; if (!inp || inp.id !== "fx-newproj") return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); inp.remove(); return; }
    if (e.key !== "Enter") return;
    e.preventDefault(); e.stopImmediatePropagation();
    const name = inp.value.trim(); const t = S.openId && S.tasks[S.openId]; if (!name || !t) return;
    const prev = t.projectId || null; const p = createProject({ name, areaId: t.areaId || null });
    updateTask(t.id, { projectId: p.id }); inp.remove();
    toast(FX("newProjectMoved", "Created {name} and moved the task there", { name }), () => { updateTask(t.id, { projectId: prev }); if (typeof purgeProject === "function") purgeProject(p.id); });
    if (typeof renderDrawer === "function") renderDrawer();
  }, true);
})();
