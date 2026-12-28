/* Scoped search in the Ctrl+K palette (spv): +project *label @person !prio, with the symbols of the quick-add style;
 * the call site is js/plane/plane.js palFilter.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Scoped search in the Ctrl+K palette (call site in js/plane/plane.js palFilter)
     ====================================================================== */
  const SCOPES = {
    vikunja: { "+": "project", "*": "label", "@": "person", "!": "prio" },
    todoist: { "#": "project", "@": "label", "+": "person", "!": "prio" },
    mindwtr: { "+": "project", "#": "label", "@": "context", "%": "person", "!": "prio" },
    trellis: { "#": "project", "+": "label", "@": "context", "!": "prio" },
    superprod: { "+": "project", "#": "label", "!": "prio" },
  };
  window.palScopedItems = q => {
    const qt = String(q || "").trim(); const mode = S.settings.quickAddMode || "mindwtr"; const sc = SCOPES[mode] || SCOPES.mindwtr;
    const ch = qt[0]; if (!ch || !sc[ch]) return null;
    const m = /^(.)("[^"]*(?:"|$)|\S*(?!\S))\s*(?!\s)(.*)$/.exec(qt); const name = (m[2] || "").replace(/"/g, "").toLowerCase(); const rest = m[3] || "";
    const items = []; const kind = sc[ch];
    // Entities named by the scope token (go to the project, list the label …) while it is the only word.
    if (!rest) {
      const ent = (label, group, run, hint) => items.push({ group, label, run, hint: hint || "" });
      if (kind === "project") activeProjects().filter(p => p.name.toLowerCase().includes(name)).slice(0, 6).forEach(p => ent(p.name, T("palProjects"), () => go("project-" + p.id), T("palHint")));
      if (kind === "label") allTags().filter(x => x.includes(name)).slice(0, 6).forEach(x => ent("#" + x, T("palLabels"), () => { go("search"); S.search = "tag:" + x; const s = $("#search"); if (s) s.value = S.search; invalidateHeader(); render(); }, T("palHint")));
      if (kind === "context") allContexts().filter(x => x.includes(name)).slice(0, 6).forEach(x => ent("@" + x, T("palContexts"), () => { go("search"); S.search = "context:" + x; const s = $("#search"); if (s) s.value = S.search; invalidateHeader(); render(); }, T("palHint")));
      if (kind === "person") (S.settings.people || []).filter(x => x.name.toLowerCase().includes(name)).slice(0, 6).forEach(x => ent(x.name, T("palPeople"), () => go("people"), T("palHint")));
    }
    // Tasks matching the scoped query (same dialect as the / search box).
    let tasks = [];
    try { const f = typeof compileSearchQuery === "function" ? compileSearchQuery(qt) : compileFilter(qt); if (!(f.errors || []).length) tasks = all().filter(f.test); } catch (e) { tasks = []; }
    tasks.sort((a, b) => +isDoneStatus(a) - +isDoneStatus(b) || byDefault(a, b)).slice(0, 12).forEach(t => { const p = S.projects[t.projectId]; items.push({ group: T("palTasks"), label: t.title || "Untitled", hint: [p && p.name, STATUS[t.status]].filter(Boolean).join(" · "), run: () => openDrawer(t.id) }); });
    return items;
  };
})();
