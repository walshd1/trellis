/* Settings → Integrations → Worklogs: the section's HTML (section w5b-wl), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/integrations/issue-sources.js, which hands the names it needs over in Lazy.ctx("w5b-wl"). Loads lazily: the Lazy group
 * "w5b-wl" (js/integrations/issue-sources.js), when Settings first draws the section. Tests: test/wave5-big.smoke.js, test/worklog-sandbox.test.js. */
"use strict";
(function () {
  const W = globalThis.W5BUI;
  const { IT, directNet, msgHTML } = W._h;
  const C = Lazy.ctx("w5b-wl");
  const { wlTasks } = C;
  C["w5b-wl"] = () => {
    const n = wlTasks().length; const can = directNet();
    return `<p class="muted w5b-small">${esc(IT("wlHelp", "Time you track on tasks that came from GitHub, GitLab or Gitea issues goes up as a comment on the issue (“Worked 1h 30m on 2026-11-16”); on Redmine it becomes a time entry. Each day's time is uploaded once; more time later uploads only the difference. Gitea and Redmine sources are added above under Issues, with their server address."))}</p>
      <div class="fl-inline"><button type="button" class="btn" data-act="w5b-wl-up" ${n && can && !W.wlBusy ? "" : "disabled"}>${esc(IT("wlBtn", "Upload tracked time ({n} tasks)", { n }))}</button></div>${can ? "" : `<p class="muted w5b-small">${esc(IT("wlPage", "This page can't reach issue trackers. Use the Trellis apps or the installed web app."))}</p>`}${msgHTML("wl")}`;
  };
})();
