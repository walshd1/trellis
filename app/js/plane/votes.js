"use strict";
/* Trellis: votes on tasks, and sorting by them (docs/benchmarks/GAPS-INDUSTRY.md row T33).
 *
 * What it is: the task panel gets a Vote button with the number of votes. A vote is your name in the task's new field
 * `votes` (a list of names, each at most once; your name is the setting `myName`, or "me" while that is empty), so in
 * a shared space every member's vote counts once. Pressing the button again takes your vote back. A project's list
 * and table views can be sorted by Votes (the sort menu gains the entry; most votes first with "descending"), and
 * tasks without votes come last, as other empty values do.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * DRAWER_SECTIONS entry (.plvt-row), the action plvt-vote, and one entry each to ProjectUI._h.SORTS and LIST_VAL (a
 * view sorted by votes falls back to the title until this file has loaded).
 * API: Plane.voteCount(task) → number; Plane.voter() → the name votes are cast under; Plane.toggleVote(taskId, who) →
 * true when the vote was added, false when it was taken back, null for an unknown or deleted task.
 * Tests: test/industry-gaps.smoke.js (IG-33), test/industry-gaps.test.js (IGU-28).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.vt."), P = Plane;
  const votesOf = t => (Array.isArray(t && t.votes) ? t.votes : []);
  const voteCount = t => votesOf(t).length;
  const voter = () => String(S.settings.myName || "").trim().slice(0, 80) || "me";
  /** Add or take back a vote; see the file header. */
  function toggleVote(id, who) {
    const t = S.tasks[id], name = String(who || voter()); if (!t || t.deletedAt) return null;
    const had = votesOf(t).includes(name); updateTask(id, { votes: had ? votesOf(t).filter(v => v !== name) : votesOf(t).concat([name]).slice(-500) }); return !had;
  }
  Object.assign(P, { voteCount, voter, toggleVote });
  DRAWER_SECTIONS.push(t => { if (t.deletedAt) return ""; const mine = votesOf(t).includes(voter()), n = voteCount(t); // part of the drawer's own markup, so it is there in every render
    return String(html`<div class="sec-row plvt-row"><button type="button" class="chip btnchip plvt-btn ${mine ? "on" : ""}" data-act="plvt-vote" data-id="${t.id}" aria-pressed="${mine ? "true" : "false"}" title="${mine ? T("undo", "Take my vote back") : T("vote", "Vote for this task")}">▲ ${T("n", "Votes: {n}", { n })}</button></div>`); });
  ACT["plvt-vote"] = el => { if (toggleVote(el.dataset.id) !== null) renderDrawer(); };
  const H = ProjectUI._h; // js/projects/project-pages.js (start-up): the sort menu's entries and the value each sorts by
  if (!H.SORTS.some(s => s[0] === "votes")) H.SORTS.push(["votes", T("sort", "Votes")]);
  H.LIST_VAL.votes = t => voteCount(t) || null;
})();
