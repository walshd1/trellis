/* Single-action lists and the paste URL command (window.trellisUrlAction; prefix w5d). */
"use strict";
(() => {
  if (!window.W5D) return;
  const W = W5D;
  const W5 = LXP("w5d.");
  const { $1 } = W._h;

  /* ======================================================================
     5. OMNIFOCUS: SINGLE-ACTION LISTS AND THE `paste` URL COMMAND
     ====================================================================== */
  if (typeof Engine !== "undefined" && typeof Engine.projectHasNextAction === "function") {
    const o = Engine.projectHasNextAction;
    Engine.projectHasNextAction = function (p, tasks) { return !!(p && p.singleActions) || o.apply(this, arguments); }; // never stalled
  }
  if (typeof window.nextActionPrompt === "function") {
    const o = window.nextActionPrompt;
    window.nextActionPrompt = function (p) { if (p && p.singleActions) return; return o.apply(this, arguments); };
  }
  if (typeof openModal === "function") {
    const o = openModal;
    openModal = function () { // eslint-disable-line no-global-assign
      const r = o.apply(this, arguments);
      try {
        const f = $1('#modalWrap form[data-form="pj-project"]');
        if (f && !f.querySelector('[name="w5dSingle"]')) {
          const p = S.projects[f.dataset.id];
          const html = `<label class="pj-check w5d-single"><input type="checkbox" name="w5dSingle" ${p && p.singleActions ? "checked" : ""}> ${esc(W5("single", "Single-action list (loose tasks: never stalled, no next-action prompt)"))}</label>`;
          const at = f.querySelector(".fd-auto") || f.querySelector(".pj-check") || f.querySelector(".row-btns"); if (at) at.insertAdjacentHTML("beforebegin", html);
        }
      } catch (e) { /* not the project editor */ }
      return r;
    };
  }
  if (ACT["form:pj-project"]) {
    const o = ACT["form:pj-project"];
    ACT["form:pj-project"] = function (form) {
      const id = form.dataset.id; const box = form.querySelector('[name="w5dSingle"]'); const val = box ? box.checked : undefined; const before = new Set(Object.keys(S.projects));
      const r = o.apply(this, arguments);
      const p = id ? S.projects[id] : Object.values(S.projects).find(x => !before.has(x.id));
      if (p && val !== undefined && !!p.singleActions !== val) { if (val) p.singleActions = true; else delete p.singleActions; saveProject(p); }
      return r;
    };
  }
  /** trellis://paste?content=<TaskPaper>&target=<inbox|project name> (OmniFocus omnifocus:///paste). */
  function urlPaste(a) {
    const text = String(a.content || a.text || a.taskpaper || "");
    if (!text.trim()) { toast(W5("pasteEmpty", "The paste link has no TaskPaper text.")); return true; }
    if (typeof IOX === "undefined" || typeof IOXUI === "undefined" || !IOXUI.applyPlan) return false;
    const plan = IOX.taskpaper(text, { now: typeof wallNow === "function" ? wallNow() : new Date() });
    if (!plan || plan.error) { toast((plan && plan.error) || W5("pasteBad", "The TaskPaper text couldn't be read.")); return true; }
    const rec = IOXUI.applyPlan(plan, { src: "TaskPaper", batch: newId() });
    const target = String(a.target || a.project || "").trim();
    if (target && !/^inbox$/i.test(target)) {
      let p = Object.values(S.projects).find(x => !x.deletedAt && String(x.name).toLowerCase() === target.toLowerCase());
      if (!p && !/^projects?$/i.test(target)) p = createProject({ name: target.slice(0, 200) });
      if (p) rec.tasks.forEach(id => { const t = S.tasks[id]; if (t && !t.projectId) updateTask(id, { projectId: p.id, status: t.status === "inbox" ? "next" : t.status }); });
    }
    toast(W5("pasted", "Pasted {n} tasks from TaskPaper", { n: rec.tasks.length }), () => IOXUI.undoImport(rec));
    if (typeof scheduleRender === "function") scheduleRender();
    return true;
  }
  W.urlPaste = urlPaste;
  if (typeof window.trellisUrlAction === "function") {
    const o = window.trellisUrlAction;
    window.trellisUrlAction = function (action, params) { if (action === "paste") { try { return urlPaste(params || {}); } catch (e) { toast(String(e.message || e)); return true; } } return o.apply(this, arguments); };
  }
})();
