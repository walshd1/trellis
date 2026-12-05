/* Weekly review: the optional Contexts step (ContextsStep, merged into W13E; strings w13e.*). Lazy: js/core/ui-base.js w13eh("ctxStep").
 * S.settings.reviewContexts adds step "contexts" between "waiting" and "projects" (js/review/flows.js STEPS.weekly).
 * Loads lazily (lazy, loaded by js/core/ui-base.js; ContextsStep), not at start-up.
 * ACT handlers: w13e. Strings: afp.*, filters.*, ix.*, nav.*, review.*, w13e.*.
 * Tests: codemap.test.js, lazy.smoke.js, w13-wave-e.smoke.js.
 */
"use strict";
W13E = W13E || { ops: {} }; // js/sync/move-guard.js merges into it too
const ContextsStep = (() => {
  const OK = { k: null, s: new Set() }; // contexts marked "Looks good" in the current weekly review
  function okSet() { const st = ((S.settings.reviewState || {}).weekly) || {}; if (OK.k !== st.started) { OK.k = st.started; OK.s = new Set(); } return OK.s; }
  /** A small contexts-step button (data-act w13e, data-op op) for one task. */
  const btn = (op, label, id, cls = "") => `<button type="button" class="btn sm ${cls}" data-act="w13e" data-op="${op}" data-id="${esc(id)}">${esc(label)}</button>`;
  /** The "Move to" select of a task row in the contexts step: contexts it lacks, then other active projects (data-act-change="w13e", op noop moves it). */
  function moveSel(t) {
    const cs = allContexts().filter(c => !(t.contexts || []).includes(c)), ps = activeProjects().filter(p => p.status === "active" && p.id !== t.projectId).sort((a, b) => a.name.localeCompare(b.name));
    return `<select class="ctl sm" data-act="w13e" data-op="noop" data-act-change="w13e" data-id="${esc(t.id)}" aria-label="${esc(L("afp.moveTo"))}"><option value="">${esc(L("afp.moveTo"))}</option>`
      + (cs.length ? `<optgroup label="${esc(L("filters.contexts"))}">${cs.map(c => `<option value="c:${esc(c)}">@${esc(c)}</option>`).join("")}</optgroup>` : "")
      + (ps.length ? `<optgroup label="${esc(L("nav.projects"))}">${ps.map(p => `<option value="p:${esc(p.id)}">${esc(p.name)}</option>`).join("")}</optgroup>` : "") + `</select>`;
  }
  const SEEDED = ["home", "computer", "phone", "errands", "office", "anywhere"]; // core.js defaults: not made by the user
  /** [[context, next actions]] in the Contexts page order; empty ones only when the user created them (settings.contexts
      minus the built-in defaults). */
  function ctxGroups() {
    const ts = all().filter(t => t.status === "next" && isOpen(t)); const made = (S.settings.contexts || []).filter(c => !SEEDED.includes(c));
    return allContexts().map(c => [c, ts.filter(t => (t.contexts || []).includes(c)).sort(byDefault)]).filter(([c, l]) => l.length || made.includes(c));
  }
  /** Weekly review, contexts step: next actions grouped by context, a group marked OK collapses (its twisty reopens it); a note when no next action has a context. */
  function ctxStep() {
    const ok = okSet(); const gs = ctxGroups();
    if (!gs.length) return `<p class="muted">${esc(I7("rv.weekly.contexts.skip", "No next actions with a context — skipped"))}</p>`;
    return `<div class="w13e-ctx">${gs.map(([c, l]) => {
      const shut = ok.has(c) || !l.length;
      return `<div class="group" data-w13e-ctx="${esc(c)}"><div class="group-h">${ok.has(c) ? ic("check", "i mini") : ""}@${esc(c)}<span class="n">${l.length}</span>${l.length ? `<span class="sp"></span>${ok.has(c) ? `<button type="button" class="twisty" data-act="w13e" data-op="open" data-id="${esc(c)}" aria-label="${esc(L("ix.toggleGroup"))}">${ic("arrowr")}</button>` : btn("ok", L("w13e.ok"), c, "primary")}` : ""}</div>`
        + (shut ? "" : `<div class="list">${l.map(t => rowHTML(t, { showStatus: false, actions: `<div class="fl-acts">${moveSel(t)}${btn("someday", L("review.someday"), t.id)}${btn("trash", L("nav.trash"), t.id)}</div>` })).join("")}</div>`) + `</div>`;
    }).join("")}</div>`;
  }
  /** Move a task by a "Move to" value: "c:<context>" replaces its contexts, "p:<projectId>" moves it to that project (out of its section). */
  function move(id, v) {
    const t = S.tasks[id]; if (!t || !v) return;
    if (v.startsWith("c:")) updateTask(id, { contexts: [ensureContext(v.slice(2))] });
    else if (v.startsWith("p:") && S.projects[v.slice(2)]) updateTask(id, { projectId: v.slice(2), sectionId: null });
  }
  Object.assign(W13E.ops, {
    noop: (id, el, e) => { if (e && e.type === "change") { move(id, el.value); el.value = ""; } },
    ok: id => { okSet().add(id); renderBody(); },
    open: id => { okSet().delete(id); renderBody(); },
    someday: id => updateTask(id, { status: "someday", focused: false }),
    trash: id => trashTask(id),
  });
  addStyle(`.w13e-ctx .group-h .btn{margin-inline-start:auto}`);
  return { ctxStep, ctxGroups };
})();
Object.assign(W13E, ContextsStep);
ACT.w13e = (el, e) => { const f = W13E.ops[el.dataset.op]; if (f) f(el.dataset.id, el, e); }; // the same in both W13E files: each adds its own ops
