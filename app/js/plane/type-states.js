"use strict";
/* Trellis: different states per work item type (docs/benchmarks/GAPS-INDUSTRY.md row T42).
 *
 * What it is: in a project with workflow states and work item types, each type can say which of the project's states
 * it uses. It is kept on the type as a new field, `states` (a list of state ids; no list: every state). A person's
 * move of a task into a state its type does not use is refused with a message (the guard is in
 * js/plane/workflow-rules.js, Plane.typeAllowsState), and the task panel's State list greys those states out. Changing
 * a task's type leaves its state as it is; changes that arrive by sync are not checked. The built-in Epic type uses
 * every state. A type always keeps at least one state.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * Plane.psSections entry (.plts-ps), a DRAWER_AFTER entry and ACT plts-set.
 * API: Plane.typeStates(project, type) → the state ids the type uses, in the project's order.
 * Tests: test/industry-gaps.smoke.js (IG-42), test/industry-gaps.test.js (IGU-36).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.ts."), P = Plane;
  const typesOf = p => (p && Array.isArray(p.itemTypes) ? p.itemTypes : []);
  /** The ids of the project's states a type uses, in the project's order (no `states` list: all of them). */
  const typeStates = (p, ty) => P.sortStates((p && p.states) || []).map(s => s.id).filter(id => P.typeAllowsState(p, ty.id, id));
  P.typeStates = typeStates;
  P.psSections.push(p => { const st = p.states && p.states.length > 1 ? P.sortStates(p.states) : null, tys = typesOf(p); if (!st || !tys.length) return "";
    return String(html`<section class="plts-ps"><h3>${T("title", "States per type")}</h3><p class="muted pl-small">${T("sub", "Untick a state a type of item never uses. A task of that type can't be moved there.")}</p>
      ${tys.map(ty => html`<div class="pl-st-row plts-row" data-plts="${ty.id}"><span class="plts-ty">${ty.icon || ""} ${ty.name}</span><span class="plts-st">${st.map(s => html`<label class="chip"><input type="checkbox" data-act-change="plts-set" data-pid="${p.id}" data-v="${ty.id}" data-x="${s.id}" ${P.typeAllowsState(p, ty.id, s.id) ? "checked" : ""} aria-label="${T("useA", "{type} uses {state}", { type: ty.name, state: s.name })}">${s.name}</label>`)}</span></div>`)}</section>`); });
  Object.assign(ACT, {
    "plts-set": el => { const p = S.projects[el.dataset.pid], ty = typesOf(p).find(x => x.id === el.dataset.v); if (!ty || !p.states) return;
      const all = p.states.map(s => s.id), next = typeStates(p, ty).filter(id => id !== el.dataset.x).concat(el.checked ? [el.dataset.x] : []).filter(id => all.includes(id));
      if (!next.length) { toast(T("one", "A type needs at least one state.")); P.psRefresh(); return; }
      if (next.length === all.length) delete ty.states; else ty.states = all.filter(id => next.includes(id));
      P._psSave(p); },
  });
  DRAWER_AFTER.push((t, dr) => { const p = t && S.projects[t.projectId], sel = p && t.typeId && dr.querySelector("#pl-d-state"); if (!sel) return;
    [...sel.options].forEach(o => { if (o.value && o.value !== t.state && !P.typeAllowsState(p, t.typeId, o.value)) o.disabled = true; }); });
  addStyle(".plts-row{flex-wrap:wrap;gap:6px}.plts-ty{min-width:120px;font-weight:600}.plts-st{display:inline-flex;flex-wrap:wrap;gap:4px;flex:1}");
})();
