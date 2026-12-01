/* Multi-select: changing lists clears the selection; Export selected as CSV saves a file (prefix w10u).
 * Loads at start-up (an index.html script).
 * Registers: AFTER, Hooks: route:change, route:changed, Layers: act:bulk-export.
 * Tests: wave10-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w10u.");

  /* ======================================================================
     5. SELECT MODE: CHANGING LISTS CLEARS THE SELECTION (Mindwtr A15 note)
     ====================================================================== */
  let lastRoute = S.route;
  const dropSel = () => { if (S.sel && S.sel.size) { S.sel.clear(); if (typeof renderBulkBar === "function") try { renderBulkBar(); } catch (e) {} } };
  Hooks.on("route:change", ({ to }) => { if (to !== S.route) { dropSel(); S.ui.w9uSel = false; } }, -20);
  Hooks.on("route:changed", () => { lastRoute = S.route; });
  if (typeof AFTER !== "undefined") AFTER.push(() => { if (S.route !== lastRoute) { lastRoute = S.route; dropSel(); } }); // hash changes, back button

  /* ======================================================================
     6. EXPORT SELECTED AS CSV SAVES A FILE (Mindwtr A30)
     ====================================================================== */
  Layers.add("act:bulk-export", (args, inner) => {
    const downloadsCap = typeof CAP !== "undefined" && CAP.downloads;
    const embedded = !!(window.claude && window.claude.use);
    if (downloadsCap || embedded) return inner(args); // claude.ai: its own save / copy path
    const ids = [...S.sel]; const tasks = ids.map(id => S.tasks[id]).filter(Boolean); if (!tasks.length) return;
    if (!Lazy.loaded("importers")) return Lazy.use("importers", () => ACT["bulk-export"](...args)); // Importers (js/io/importers.js), then the action again
    const csv = Importers.toMindwtrCSV({ tasks, projects: Object.values(S.projects), areas: visibleAreas() });
    const name = `trellis-${today()}.csv`;
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast(IT("csvSaved", "{count, plural, one {Saved # task to {name}} other {Saved # tasks to {name}}}", { count: tasks.length, name }));
    } catch (e) { return inner(args); }
  });
})();
