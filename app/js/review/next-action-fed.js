/* No "What's the next action?" prompt for projects an integration keeps in step (W6D: merged test hook; prefix w6d), and the
 * prompt only in context (napInContext; was js/review/next-action-context.js, folded in here to keep the start-up script count).
 * Loads at start-up (an index.html script). Tests: wave5-ui.smoke.js (napInContext). */
"use strict";
(() => {

  /* ======================================================================
     "WHAT'S THE NEXT ACTION?" ONLY IN CONTEXT
     ====================================================================== */
  if (typeof document === "undefined") return;
  let lastInput = 0;
  ["pointerdown", "keydown"].forEach(k => document.addEventListener(k, e => { if (e.isTrusted) lastInput = Date.now(); }, true));
  /** Called synchronously when a project's last next action is completed; returns the check made when the prompt is due. */
  window.napInContext = (p, t) => {
    const route0 = S.route; const pr = "project-" + p.id;
    const shown = !!$(`#viewBody .row[data-id="${CSS.escape(t.id)}"]`) || S.openId === t.id || route0 === pr;
    const byUser = Date.now() - lastInput < 1500;
    return () => { const mw = $("#modalWrap"); return S.route === route0 && (shown || byUser) && (!mw || mw.hidden); };
  };
})();
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  /** @type {any} open namespace: other code adds members (window.W6D is any in app/types/globals.d.ts) */ const W = window.W6D = { msg: {}, busy: {}, icsVia: {}, planner: {}, calls: [] };
  const { META, refresh, say, msgHTML, cat } = settingsKit(W, "w6d");

  /* ======================================================================
     NO NEXT-ACTION PROMPT FOR PROJECTS FED BY AN INTEGRATION
     ====================================================================== */
  const sources = () => { try { return (window.SourcesUI && SourcesUI.srcList ? SourcesUI.srcList() : META().get("gxSources", [])) || []; } catch (e) { return []; } };
  /** A task that a live integration keeps in step (not a one-time import). */
  const liveLinked = t => !!(t && (t.gxCal || t.obsVault || (t.ext && (t.ext.source || t.ext.syncedAt || ["jira", "openproject"].includes(t.ext.system)))));
  /** Whether an integration keeps project p in step (calendar sync, an integration flag, the calendar import project, a source named like it, or a live-linked task), so the next-action prompt skips it. */
  function fedByIntegration(p) {
    if (!p) return false;
    if (p.gxCalSync || p.integration) return true;
    const cal = S.settings.gxCal || {}; if (cal.importProjectId && cal.importProjectId === p.id) return true;
    const name = String(p.name || "").trim().toLowerCase();
    if (name && sources().some(s => { const def = typeof Sources !== "undefined" && Sources.SOURCES ? Sources.SOURCES[s.type] : null; return String(s.projectName || (def && def.label) || "").trim().toLowerCase() === name; })) return true;
    return Object.values(S.tasks).some(t => t && !t.deletedAt && t.projectId === p.id && liveLinked(t));
  }
  W.fedByIntegration = fedByIntegration;
  NEXT_ACTION_SKIP.push(p => { if (!fedByIntegration(p)) return false; W.skippedPrompt = (W.skippedPrompt || 0) + 1; return true; });
  W._h = { META, refresh, say, msgHTML, cat, sources }; // shared with the other w6d files
})();
