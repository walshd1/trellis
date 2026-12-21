/* Duplicate project copies its sub-projects too, with one summary toast (spv).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Duplicate project with its sub-projects; Trash notice in the details panel
     ====================================================================== */
  let dupQuiet = 0;
  Hooks.on("toast:show", () => (dupQuiet > 0 ? false : undefined), -1e9);
  { // Layers "duplicateProject" (js/core/core.js): a project with sub-projects is copied with them
    /** Duplicate project pid and its sub-projects (under parentId, optionally keeping the name), each with its tasks. → {p, n: projects copied} */
    const dupTree = (dup, pid, parentId, keepName) => {
      const np = dup(pid); if (!np) return null;
      if (parentId !== undefined || keepName) { if (parentId !== undefined) np.parentId = parentId; if (keepName) np.name = S.projects[pid].name; saveProject(np); }
      let n = 0;
      Object.values(S.projects).filter(c => c.parentId === pid && !c.deletedAt && c.id !== np.id && !c.dupOf).forEach(c => { const x = dupTree(dup, c.id, np.id, true); if (x) n += 1 + x._kids; });
      np._kids = n; return np;
    };
    Layers.add("duplicateProject", (args, inner) => {
      const pid = args[0]; const src = S.projects[pid]; if (!src) return;
      const kids = Object.values(S.projects).filter(c => c.parentId === pid && !c.deletedAt);
      if (!kids.length) return inner(args);
      let np = null;
      dupQuiet++; // the copies' own toasts stay quiet (a "toast:show" veto ahead of every other listener)
      try { np = dupTree(id => inner([id]), pid); } finally { dupQuiet--; }
      if (np) { const n = np._kids; delete np._kids; saveProject(np); toast(T("dupDone", { name: np.name, count: n })); }
      return np;
    });
  }
})();
