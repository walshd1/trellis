/* Single-action lists and the paste URL command (URL_ACTIONS; prefix w5d).
 * Loads at start-up (an index.html script).
 * Registers: NEXT_ACTION_SKIP, URL_ACTIONS, MODAL_AFTER, Layers: engine:projectHasNextAction, act:form:pj-project.
 * Tests: wave5-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W5D) return;
  const W = W5D;
  const W5 = LXP("w5d.");
  const { $1 } = W._h;

  /* ======================================================================
     5. OMNIFOCUS: SINGLE-ACTION LISTS AND THE `paste` URL COMMAND
     ====================================================================== */
  Layers.add("engine:projectHasNextAction", (args, inner) => !!(args[0] && args[0].singleActions) || inner(args)); // never stalled (js/core/engine.js)
  NEXT_ACTION_SKIP.push(p => !!(p && p.singleActions));
  MODAL_AFTER.push(() => { // after js/projects/project-completion.js's box (pushed earlier): this one goes before it
    try {
      const f = $1('#modalWrap form[data-form="pj-project"]');
      if (f && !f.querySelector('[name="w5dSingle"]')) {
        const p = S.projects[f.dataset.id];
        const html = `<label class="pj-check w5d-single"><input type="checkbox" name="w5dSingle" ${p && p.singleActions ? "checked" : ""}> ${esc(W5("single", "Single-action list (loose tasks: never stalled, no next-action prompt)"))}</label>`;
        const at = f.querySelector(".fd-auto") || f.querySelector(".pj-check") || f.querySelector(".row-btns"); if (at) at.insertAdjacentHTML("beforebegin", html);
      }
    } catch (e) { /* not the project editor */ }
  });
  { // Layers "act:form:pj-project" (js/projects/project-pages.js), outermost
    Layers.add("act:form:pj-project", (args, inner) => {
      const form = args[0];
      const id = form.dataset.id; const box = form.querySelector('[name="w5dSingle"]'); const val = box ? box.checked : undefined; const before = new Set(Object.keys(S.projects));
      const r = inner(args);
      const p = id ? S.projects[id] : Object.values(S.projects).find(x => !before.has(x.id));
      if (p && val !== undefined && !!p.singleActions !== val) { if (val) p.singleActions = true; else delete p.singleActions; saveProject(p); }
      return r;
    });
  }
  /** trellis://paste?content=<TaskPaper>&target=<inbox|project name> (OmniFocus omnifocus:///paste). */
  function urlPaste(a) {
    const text = String(a.content || a.text || a.taskpaper || "");
    if (!text.trim()) { toast(W5("pasteEmpty", "The paste link has no TaskPaper text.")); return true; }
    if (typeof IOXUI === "undefined" || !IOXUI.applyPlan) return false;
    if (Lazy.loaded("importers")) return pasteNow(text, a);
    Lazy.use("importers", () => pasteNow(text, a)); return true; // IOX.taskpaper (js/io/importers-more.js)
  }
  /** Apply the TaskPaper text of a paste link (the importers loaded). */
  function pasteNow(text, a) {
    const plan = IOX.taskpaper(text, { now: typeof wallNow === "function" ? wallNow() : new Date(), contexts: typeof allContexts === "function" ? allContexts() : [] });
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
  URL_ACTIONS.push({ action: "paste", run: params => { try { return urlPaste(params || {}); } catch (e) { toast(String(e.message || e)); return true; } } });
})();
