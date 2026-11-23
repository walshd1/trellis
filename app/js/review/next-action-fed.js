/* No "What's the next action?" prompt for projects an integration keeps in step (W6D: merged test hook; prefix w6d). */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  const W = window.W6D = { msg: {}, busy: {}, icsVia: {}, planner: {}, calls: [] };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("w6d-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w6d-" + k, JSON.stringify(v)); } catch (e) {} } });
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w6d-msg" role="status" data-w6d-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };

  /* ======================================================================
     1. NO NEXT-ACTION PROMPT FOR PROJECTS FED BY AN INTEGRATION
     ====================================================================== */
  const sources = () => { try { return (window.GXUI && GXUI.srcList ? GXUI.srcList() : META().get("gxSources", [])) || []; } catch (e) { return []; } };
  /** A task that a live integration keeps in step (not a one-time import). */
  const liveLinked = t => !!(t && (t.gxCal || t.obsVault || (t.ext && (t.ext.source || t.ext.syncedAt || ["jira", "openproject"].includes(t.ext.system)))));
  function fedByIntegration(p) {
    if (!p) return false;
    if (p.gxCalSync || p.integration) return true;
    const cal = S.settings.gxCal || {}; if (cal.importProjectId && cal.importProjectId === p.id) return true;
    const name = String(p.name || "").trim().toLowerCase();
    if (name && sources().some(s => { const def = typeof GX !== "undefined" && GX.SOURCES ? GX.SOURCES[s.type] : null; return String(s.projectName || (def && def.label) || "").trim().toLowerCase() === name; })) return true;
    return Object.values(S.tasks).some(t => t && !t.deletedAt && t.projectId === p.id && liveLinked(t));
  }
  W.fedByIntegration = fedByIntegration;
  if (typeof window.nextActionPrompt === "function") {
    const o = window.nextActionPrompt;
    window.nextActionPrompt = function (p) { if (fedByIntegration(p)) { W.skippedPrompt = (W.skippedPrompt || 0) + 1; return; } return o.apply(this, arguments); };
  }
  W._h = { META, refresh, say, msgHTML, cat, sources }; // shared with the other w6d files
})();
