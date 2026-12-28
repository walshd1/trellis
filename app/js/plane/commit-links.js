"use strict";
/* Trellis: the commits that name a task, shown on its panel (docs/benchmarks/GAPS-INDUSTRY.md row T35).
 *
 * What it is: when a project is linked to a GitHub or GitLab repository (project settings, Pull requests), checking the
 * repository also reads its newest commits; a commit whose message names an item key (WEB-12) is recorded on that task
 * in the new field `commits` ([{id: the full hash, provider, title, url, at}], the newest 30). This file draws them on
 * the task panel as chips that open the commit; the fetching and linking are in js/plane/importers.js (runLinks) and,
 * through the sync server, server/src/prsync.js.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * DRAWER_SECTIONS entry (.plcm-dr).
 * Tests: test/industry-gaps.smoke.js (IG-37), test/industry-gaps.test.js (IGU-32), test/tracker-importers.test.js
 * (PLB-92b: the fetch and the list), server/test/prsync.test.js (PRS-01).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.cm.");
  /** A commit chip's link target: only an http(s) address is followed. */
  const href = u => (/^https?:\/\//.test(u) ? u : "#");
  DRAWER_SECTIONS.push(t => { const list = Array.isArray(t.commits) ? t.commits.filter(c => c && c.id) : []; // part of the drawer's own markup
    return list.length ? String(html`<div class="plcm-dr"><div class="section-t">${T("title", "Commits")}</div><div class="hstack pl-wrap">${list.slice().reverse().map(c => html`<a class="chip plcm-c" href="${href(String(c.url || ""))}" target="_blank" rel="noopener" title="${String(c.at || "").slice(0, 10)}"><code>${String(c.id).slice(0, 7)}</code> ${String(c.title || "").slice(0, 60)}</a>`)}</div></div>`) : ""; });
})();
