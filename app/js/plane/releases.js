"use strict";
/* Trellis: releases (docs/benchmarks/GAPS-INDUSTRY.md row T21).
 *
 * What it is: a module can be marked as released. Its page gains a Release block: whether it is released and on which
 * day, a button to mark it released (or to undo that) and a button that writes release notes from the module's tasks.
 * The notes are Markdown text: the module's name, the release day (or the planned day), its description, the finished
 * tasks under the name of their work item type (one "Completed" list when no task has a type) and, when work is left,
 * the open tasks under "Not finished". Cancelled tasks and tasks in Trash are left out.
 * A module keeps its release day in the new field `releasedAt` (YYYY-MM-DD); nothing else about the module changes.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds an AFTER
 * entry (the block on the module page) and the actions plr-release, plr-undo, plr-notes and plr-copy.
 * API: Plane.releaseNotes(module, tasks) → the notes as text; Plane.releaseInfo(module, tasks) → {released, day, done,
 * total, open}.
 * Tests: test/industry-gaps.smoke.js (IG-21), test/industry-gaps.test.js (IGU-16).
 */
(function () {
  const { html, rawOf } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const icH = rawOf(ic), T = LXP("plx.rel."), P = Plane;
  /** The tasks of a module that count: not cancelled, not in Trash. */
  const counted = (m, tasks) => tasks.filter(t => (t.modules || []).includes(m.id) && !t.deletedAt && !t.cancelled);
  /** Where a module's release stands: released or not, its day (the release day, else the planned day), finished and open counts. */
  function releaseInfo(m, tasks) {
    const ts = counted(m, tasks), done = ts.filter(isDoneStatus).length;
    return { released: !!m.releasedAt, day: m.releasedAt || m.target || null, done, total: ts.length, open: ts.length - done };
  }
  /** The name of a task's work item type in its project, or "" when it has none. */
  const typeName = t => { const p = S.projects[t.projectId], x = t.typeId && ((p && p.itemTypes) || []).find(y => y.id === t.typeId); return x ? x.name : ""; };
  const byTitle = (a, b) => String(a.title || "").localeCompare(String(b.title || ""));
  /** One line of text: no line breaks, and no leading characters that Markdown would read as a heading or a list. */
  const line = s => String(s || "").replace(/\s+/g, " ").trim().replace(/^[#>*+-]+\s*/, "");
  /** Release notes for a module as Markdown text (see the file header for the layout). */
  function releaseNotes(m, tasks) {
    const ts = counted(m, tasks), done = ts.filter(isDoneStatus).sort(byTitle), open = ts.filter(t => !isDoneStatus(t)).sort(byTitle);
    const out = ["# " + line(m.name), ""];
    out.push(m.releasedAt ? T("on", "Released on {d}", { d: m.releasedAt }) : m.target ? T("planned", "Planned for {d}", { d: String(m.target).slice(0, 10) }) : T("notYet", "Not released yet"), "");
    if (m.description) out.push(String(m.description).trim(), "");
    const groups = new Map(); done.forEach(t => { const k = typeName(t); groups.set(k, (groups.get(k) || []).concat([t])); });
    const typed = [...groups.keys()].some(Boolean);
    [...groups.keys()].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b))).forEach(k => {
      out.push("## " + (k ? line(k) : typed ? T("other", "Other") : T("done", "Completed")), ""); groups.get(k).forEach(t => out.push("- " + line(t.title))); out.push("");
    });
    if (!done.length) out.push(T("none", "No finished tasks."), "");
    if (open.length) { out.push("## " + T("open", "Not finished"), ""); open.forEach(t => out.push("- " + line(t.title))); out.push(""); }
    return out.join("\n").trim() + "\n";
  }
  Object.assign(P, { releaseNotes, releaseInfo });
  const moduleOf = id => (S.settings.modules || []).find(m => m.id === id);
  /** The Release block of a module's page. */
  const block = m => { const g = releaseInfo(m, all());
    return html`<div class="card pl-sec plr-box" data-plr="${m.id}"><div class="section-t">${T("title", "Release")}</div>
      <div class="hstack pl-wrap"><span class="chip ${g.released ? "plr-out" : ""}">${g.released ? T("on", "Released on {d}", { d: fmtDate(m.releasedAt) }) : T("notYet", "Not released yet")}</span><span class="muted">${T("count", "{done} of {total} tasks finished", { done: g.done, total: g.total })}</span>
      ${g.released ? html`<button class="btn sm" data-act="plr-undo" data-v="${m.id}">${T("undo", "Undo release")}</button>` : html`<button class="btn sm" data-act="plr-release" data-v="${m.id}">${icH("check")}${T("mark", "Mark as released")}</button>`}
      <button class="btn sm" data-act="plr-notes" data-v="${m.id}">${T("notes", "Release notes")}</button></div>
      ${!g.released && g.open ? html`<p class="muted pl-small plr-left">${T("left", "{n} tasks are not finished; the notes list them under “Not finished”.", { n: g.open })}</p>` : ""}</div>`; };
  AFTER.push(() => {
    const m = String(S.route || "").startsWith("module-") && moduleOf(S.route.slice(7)), body = document.getElementById("viewBody");
    const at = m && body && !body.querySelector(".plr-box") && body.querySelector(".pl-sec"); if (at) at.insertAdjacentHTML("afterend", String(block(m)));
  });
  /** Set or clear a module's release day, save and redraw. */
  const setDay = (id, day) => { const m = moduleOf(id); if (!m) return; m.releasedAt = day; saveSettings(); renderBody(); };
  Object.assign(ACT, {
    "plr-release": el => setDay(el.dataset.v, today()),
    "plr-undo": el => setDay(el.dataset.v, null),
    "plr-notes": el => { const m = moduleOf(el.dataset.v); if (!m) return;
      openModal(String(html`<h2>${T("notesFor", "Release notes: {name}", { name: m.name })}</h2><p class="sub">${T("notesSub", "Written from this module's tasks. Change the text here before you copy it; it is not saved.")}</p>
        <textarea class="ctl plr-text" id="plr-text" rows="14" spellcheck="false" aria-label="${T("notes", "Release notes")}">${releaseNotes(m, all())}</textarea>
        <div class="hstack plr-acts"><button class="btn primary" data-act="plr-copy">${T("copy", "Copy")}</button><button class="btn" data-act="close-modal">${L("common.cancel")}</button></div>`)); },
    "plr-copy": () => { const el = document.getElementById("plr-text");
      Promise.resolve(el && navigator.clipboard && navigator.clipboard.writeText(el.value)).then(() => toast(T("copied", "Release notes copied")), () => toast(T("copyFail", "Couldn't copy the notes.")));
    },
  });
  addStyle(`.plr-out{background:color-mix(in srgb,var(--ok,#2e9e5b) 18%,transparent)}.plr-text{width:100%;font-family:var(--mono,monospace);font-size:13px}.plr-acts{margin-top:10px;justify-content:flex-end}.plr-left{margin:6px 0 0}`);
})();
