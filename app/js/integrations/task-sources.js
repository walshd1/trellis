/* Task sources, the start-up part (SourcesUI; prefix gx): the saved list (srcList / srcSave), the Lazy groups "sources" (the
 * runner and its Settings section, js/integrations/task-sources-run.js) and "trackers" (js/integrations/tracker-sources.js), and
 * the 30-minute timer. SourcesUI.syncSources loads the runner, then runs. Loads at start-up (index.html). ACT (stubs):
 * form:gx-src-add, gx-src-del, gx-src-wb, gx-src-sync, gx-src-server, gx-src-auto.
 * Tests: test/integrations-extra.smoke.js, test/wave9-data.smoke.js. */
"use strict";
(function () {
  if (!window.SourcesUI) return;
  const W = SourcesUI;
  const { META, acct, authFor, direct, net } = W._h;
  /* ---------------- Task sources: GitHub / GitLab / Microsoft 365 (SP-D07, MS To Do 47 / 12 / 48) ---------------- */
  const srcList = () => META().get("gxSources", []) || [];
  const srcSave = l => META().set("gxSources", l);
  /* Jira, OpenProject, Azure DevOps and Linear (js/integrations/tracker-sources.js: their Sources.SOURCES entries, labels, the
     sync-server runner and the Add source fields) left start-up: the Lazy group "trackers" loads at boot once this device has a
     task source or a task linked to one of those trackers, else when the browser is idle, and always before a sync, a worklog
     upload or the Task sources section (test/startup-split.test.js, wave10-int.smoke.js). */
  const TRACKERS = ["jira", "openproject", "azdo", "linear"];
  Lazy.group("trackers", { files: ["js/integrations/tracker-sources.js"], eager: "idle", kb: 32, area: "integrations",
    eagerWhen: () => srcList().length > 0 || Object.values(S.tasks || {}).some(t => t && t.ext && TRACKERS.includes(t.ext.system)) });
  /** → Promise, resolved once the tracker sources are in (also when they could not load: the built-in sources still run). */
  const trackersReady = () => Lazy.load("trackers").catch(() => {});
  W.trackersReady = trackersReady;
  W.srcList = srcList; W.srcSave = srcSave; W.authFor = authFor; W.net = net; W.acct = acct; // used by js/integrations/planner-plan-bucket.js (Planner plan/bucket)
  Lazy.group("sources", { files: ["js/integrations/task-sources-run.js"], kb: 12, area: "integrations" });
  Lazy.act("sources", "form:gx-src-add", "gx-src-del", "gx-src-wb", "gx-src-sync", "gx-src-server", "gx-src-auto");
  W.syncSources = (ids, manual) => Lazy.use("sources", () => W.syncSources(ids, manual)); // (the group's own once it is in)
  setInterval(() => { if (direct() && META().get("gxSourcesAuto", false) && !document.hidden && srcList().length && Date.now() - Math.max(0, ...srcList().map(s => s.lastSync || 0)) >= 30 * 60000) W.syncSources(null, false); }, 60000);
})();
