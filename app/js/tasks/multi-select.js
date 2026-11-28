/* Multi-select: changing lists clears the selection; Export selected as CSV saves a file (prefix w10u). */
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
    if (downloadsCap || embedded || typeof Importers === "undefined") return inner(args); // claude.ai: its own save / copy path
    const ids = [...S.sel]; const tasks = ids.map(id => S.tasks[id]).filter(Boolean); if (!tasks.length) return;
    const csv = Importers.toMindwtrCSV({ tasks, projects: Object.values(S.projects), areas: visibleAreas() });
    const name = `trellis-${today()}.csv`;
    return saveDownload(name, csv, "text/csv;charset=utf-8").then(ok => (ok ? toast(IT("csvSaved", "{count, plural, one {Saved # task to {name}} other {Saved # tasks to {name}}}", { count: tasks.length, name })) : inner(args)));
  });
})();
