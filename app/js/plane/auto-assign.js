"use strict";
/* Trellis: a project's default assignee, and "assign me when I start a task" (docs/benchmarks/GAPS-INDUSTRY.md row T32).
 *
 * What it is: two choices in a project's settings. `defAssignee` (new project field, a name): a task created in the
 * project with nobody assigned gets that name. `selfAssign` (new project field, true or false): when a task of the
 * project with nobody assigned moves into a "started" state (or, without custom states, from Inbox or Someday to an
 * active status), it is assigned to you: the setting `myName`; while that is empty nothing happens and the section asks for it.
 * Only changes made on this device count (not sync, load, restore, import or migration), a task that already has an
 * assignee is never changed, and the change is one more save of the task with an activity entry (field "assignee").
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * Store "change" listener, a Plane.psSections entry (.plaa-ps) and the actions plaa-def, plaa-self and plaa-me.
 * API: Plane.autoAssignee(prev, task, project, me) → the name to assign, or "" (prev: the task before the change, or null
 * when it was just created); Plane.autoAssignChange(changeSet), the listener, for tests.
 * Tests: test/industry-gaps.smoke.js (IG-32), test/industry-gaps.test.js (IGU-27).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.aa."), P = Plane;
  const groupOf = (t, p) => { const s = (p.states || []).find(x => x.id === t.state); return s ? s.group : P.fallbackGroup(t); };
  /** Who a change should assign the task to; see the file header. */
  function autoAssignee(prev, t, p, me) {
    if (!t || !p || String(t.assignee || "").trim() || t.deletedAt) return "";
    if (!prev) return String(p.defAssignee || "").trim().slice(0, 80);
    return p.selfAssign && me && groupOf(prev, p) !== "started" && groupOf(t, p) === "started" ? me : "";
  }
  /** The Store listener: assign after a change this device made. */
  function autoAssignChange(cs) {
    if (Store.from(cs, "load", "migrate", "restore", "sandbox", "import", "remote", "sync")) return;
    cs.ops.forEach(op => { const t = op.rec; if (op.coll !== "tasks" || op.kind !== "put" || !t || !t.projectId) return;
      const who = autoAssignee(op.prev ? SafeJSON.or(op.prev, null) : null, t, S.projects[t.projectId], String(S.settings.myName || "").trim().slice(0, 80)); if (!who) return;
      Promise.resolve().then(() => { const now = S.tasks[t.id]; if (now && !now.deletedAt && !String(now.assignee || "").trim()) updateTask(t.id, { assignee: who, activity: (now.activity || []).concat([{ at: Date.now(), field: "assignee", from: null, to: who, by: "auto" }]).slice(-200) }); }); });
  }
  Object.assign(P, { autoAssignee, autoAssignChange });
  Store.on("change", autoAssignChange);
  P.psSections.push(p => String(html`<section class="plaa-ps"><h3>${T("title", "Assignment")}</h3>
    <label class="lbl">${T("def", "Assign new tasks to (empty: nobody)")} <input class="ctl sm" data-act-change="plaa-def" data-pid="${p.id}" value="${p.defAssignee || ""}" maxlength="80"></label>
    <label class="chip"><input type="checkbox" data-act-change="plaa-self" data-pid="${p.id}" ${p.selfAssign ? "checked" : ""}>${T("self", "Assign a task to me when I start it")}</label>
    ${p.selfAssign && !String(S.settings.myName || "").trim() ? html`<label class="lbl plaa-need">${T("need", "Your name, as tasks are assigned to you")} <input class="ctl sm" data-act-change="plaa-me" maxlength="80"></label>` : ""}</section>`));
  const set = (el, f) => { const p = S.projects[el.dataset.pid]; if (p) { f(p); P._psSave(p); } };
  Object.assign(ACT, {
    "plaa-def": el => set(el, p => { p.defAssignee = el.value.trim().slice(0, 80); }),
    "plaa-me": el => { const n = el.value.trim().slice(0, 80); if (n) { setSetting("myName", n); P.psRefresh(); renderBody(); } },
    "plaa-self": el => set(el, p => { p.selfAssign = !!el.checked; }),
  });
})();
