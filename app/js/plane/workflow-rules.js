"use strict";
/* Trellis: workflow rules (docs/benchmarks/GAPS-INDUSTRY.md row T22).
 *
 * What it is: a project with workflow states can say which state may follow which, and which states need a comment
 * to move into. The rules are kept on the project in two new fields: `flow` = {[from state id]: [state ids a task may
 * move to]} (a state with no entry may move anywhere) and `flowNote` = [state ids that need a comment]. They apply when
 * a person picks a state (the task panel, the board, a menu, a bulk action): a move the rules refuse shows a message
 * and changes nothing; a move that needs a comment opens a small dialog, and the move happens once the comment is
 * written. A task with no state yet may move anywhere. Changes that arrive by sync or an import's quiet moves are not
 * checked, and ticking a task done still completes it.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Sets
 * Plane.stateGuard (asked by Plane.setTaskState before a move), adds a Plane.psSections entry (the Workflow rules
 * section of project settings), a DRAWER_AFTER entry (the task panel's State list greys out the refused states) and the
 * actions plf-allow, plf-note and form:plf-move.
 * API: Plane.flowAllows(project, fromId, toId) → boolean; Plane.flowNeedsNote(project, toId) → boolean;
 * Plane.typeAllowsState(project, typeId, stateId) → boolean (row T42: a work item type's own states; the same guard
 * refuses a move to a state the task's type does not use; test IG-42, IGU-36).
 * Tests: test/industry-gaps.smoke.js (IG-22), test/industry-gaps.test.js (IGU-17).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.flow."), P = Plane;
  /** Whether the project's rules let a task move from one state to another (no rule for the from state: yes). */
  const flowAllows = (p, fromId, toId) => { const to = fromId && p && p.flow && p.flow[fromId]; return !Array.isArray(to) || fromId === toId || to.includes(toId); };
  /** Whether a move into the state needs a comment. */
  const flowNeedsNote = (p, toId) => !!(p && Array.isArray(p.flowNote) && p.flowNote.includes(toId));
  /** Whether a work item type may be in the state: a type with a `states` list only uses those (js/plane/type-states.js sets it). */
  const typeAllowsState = (p, typeId, stateId) => { const ty = typeId && p && Array.isArray(p.itemTypes) && p.itemTypes.find(x => x.id === typeId); return !ty || !Array.isArray(ty.states) || ty.states.includes(stateId); };
  Object.assign(P, { flowAllows, flowNeedsNote, typeAllowsState });
  let pass = false; // true while the comment dialog's own move runs
  /** Asked by Plane.setTaskState before a person's move: false refuses it (with a message, or the comment dialog). */
  P.stateGuard = (t, from, s) => {
    const p = S.projects[t.projectId]; if (pass || !p) return true;
    if (!typeAllowsState(p, t.typeId, s.id)) { toast(T("typeBlocked", "This type of item doesn't use the state “{b}” in this project.", { b: s.name })); renderDrawer(); scheduleRender(); return false; }
    if (!flowAllows(p, from && from.id, s.id)) { toast(T("blocked", "A task can't move from “{a}” to “{b}” in this project.", { a: from.name, b: s.name })); renderDrawer(); scheduleRender(); return false; }
    if (!flowNeedsNote(p, s.id)) return true;
    openModal(String(html`<h2>${T("noteTitle", "Move to “{s}”", { s: s.name })}</h2><p class="sub">${T("noteSub", "This project asks for a comment on this move.")}</p>
      <form data-form="plf-move" class="stack"><input type="hidden" name="id" value="${t.id}"><input type="hidden" name="state" value="${s.id}">
      <textarea class="ctl" name="text" rows="3" required maxlength="2000" aria-label="${T("notePh", "Comment")}" placeholder="${T("notePh", "Comment")}"></textarea>
      <div class="hstack plf-acts"><button class="btn primary">${T("move", "Move")}</button><button type="button" class="btn" data-act="close-modal">${L("common.cancel")}</button></div></form>`));
    renderDrawer(); scheduleRender(); return false;
  };
  P.psSections = P.psSections || [];
  P.psSections.push(p => {
    const st = p.states && p.states.length ? P.sortStates(p.states) : null; if (!st || st.length < 2) return "";
    return String(html`<section class="plf-ps"><h3>${T("title", "Workflow rules")}</h3><p class="muted pl-small">${T("sub", "Untick a state to stop tasks moving there from the state on the left. A move by sync or by ticking a task done is not checked.")}</p>
      ${st.map(a => html`<div class="pl-st-row plf-row" data-plf="${a.id}"><span class="plf-from"><i class="pl-dot" style="background:${a.color}"></i>${a.name}</span><span class="plf-to">${st.filter(b => b !== a).map(b => html`<label class="chip"><input type="checkbox" data-act-change="plf-allow" data-pid="${p.id}" data-v="${a.id}" data-x="${b.id}" ${flowAllows(p, a.id, b.id) ? "checked" : ""} aria-label="${T("allowA", "From {a} to {b}", { a: a.name, b: b.name })}">${b.name}</label>`)}</span>
        <label class="chip plf-note"><input type="checkbox" data-act-change="plf-note" data-pid="${p.id}" data-v="${a.id}" ${flowNeedsNote(p, a.id) ? "checked" : ""}>${T("note", "Comment needed to move here")}</label></div>`)}</section>`);
  });
  const save = p => { saveProject(p); P.psRefresh(); };
  P._psSave = save; // js/plane/rules.js saves a project's rules the same way
  Object.assign(ACT, {
    "plf-allow": el => { const p = S.projects[el.dataset.pid]; if (!p || !p.states) return; const from = el.dataset.v, others = p.states.map(s => s.id).filter(id => id !== from);
      const set = new Set(others.filter(id => flowAllows(p, from, id))); if (el.checked) set.add(el.dataset.x); else set.delete(el.dataset.x);
      const flow = Object.assign({}, p.flow); if (set.size === others.length) delete flow[from]; else flow[from] = others.filter(id => set.has(id));
      p.flow = flow; save(p); },
    "plf-note": el => { const p = S.projects[el.dataset.pid]; if (!p) return; const set = new Set(p.flowNote || []); if (el.checked) set.add(el.dataset.v); else set.delete(el.dataset.v); p.flowNote = [...set]; save(p); },
    "form:plf-move": f => { const t = S.tasks[f.id.value], text = f.text.value.trim(); if (!t || !text) return;
      t.comments = (t.comments || []).concat([{ id: newId(), text, at: Date.now() }]); saveTask(t);
      pass = true; try { P.setTaskState(t.id, f.state.value); } finally { pass = false; }
      closeModal(); renderDrawer(); scheduleRender(); },
  });
  DRAWER_AFTER.push((t, dr) => {
    const p = t && S.projects[t.projectId], sel = p && p.flow && t.state && dr.querySelector("#pl-d-state"); if (!sel) return;
    [...sel.options].forEach(o => { o.disabled = !flowAllows(p, t.state, o.value); });
  });
  addStyle(`.plf-row{flex-wrap:wrap;gap:6px}.plf-from{min-width:120px;display:inline-flex;align-items:center;gap:6px;font-weight:600}.plf-to{display:inline-flex;flex-wrap:wrap;gap:4px;flex:1}.plf-acts{justify-content:flex-end}`);
})();
