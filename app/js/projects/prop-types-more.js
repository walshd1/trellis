"use strict";
/* Trellis: four more property types for a project's tables (docs/benchmarks/GAPS-INDUSTRY.md row T39).
 *
 * What it is: new entries of PROP_TYPES (js/projects/database.js registerType), so they appear in the property type
 * list and work in tables, boards, the task panel, sorting, grouping and column calculations like the other types:
 *   - "rating": a whole number from 1 to 5, shown as stars; typed as a number (0 or nothing clears it);
 *   - "progress": a whole number from 0 to 100, shown as a bar with the percentage;
 *   - "autonumber": read-only, the task's number in its project (the same number as in its key, WEB-12 → 12);
 *   - "button": every row shows a button that does one thing to its task. What it does is chosen per property in the
 *     property manager and kept on the property (button: {act}): mark done (the default), due today, start today,
 *     assign to me, duplicate, open. The property holds no value. Actions: ptm-run (the click), ptm-act (the choice).
 * A device that has not loaded this file yet shows such a property as text and changes nothing (database.js typeOf).
 * What loads it: the Lazy group "database" (js/projects/database.js; eager "idle"), so it is no start-up code.
 * Tests: test/industry-gaps.smoke.js (IG-39; IG-68 for the button), test/industry-gaps.test.js (IGU-34).
 */
(function () {
  const A = AFDB; // js/projects/database.js (start-up)
  const T = LXP("plx.pt.");
  /** A whole number between lo and hi from what was typed (a decimal comma is accepted), or null when it is not a number. */
  const whole = (s, lo, hi) => { const n = typeof s === "number" ? s : parseFloat(String(s == null ? "" : s).replace(",", ".")); return isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : null; };
  const num = (a, b) => (+a || 0) - (+b || 0);
  A.registerType("rating", { label: () => T("rating", "Rating"), icon: "★", inline: "number", calc: "number", group: true, compare: num,
    parse: s => whole(s, 0, 5) || null, text: v => (v ? String(v) : ""),
    render: (t, f) => { const v = whole(A.getV(t, f), 0, 5) || 0; return v ? `<span class="ptm-rate" role="img" aria-label="${esc(T("ratingOf", "{n} of 5", { n: v }))}">${"★".repeat(v)}<i>${"★".repeat(5 - v)}</i></span>` : ""; } });
  A.registerType("progress", { label: () => T("progress", "Progress bar"), icon: "▰", inline: "number", calc: "number", group: true, compare: num,
    parse: s => whole(s, 0, 100), text: v => (v == null || v === "" ? "" : v + "%"),
    render: (t, f) => { const v = whole(A.getV(t, f), 0, 100); return v == null ? "" : `<span class="ptm-prog"><span class="ptm-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><i style="width:${v}%"></i></span><span class="afd-num">${v}%</span></span>`; } });
  A.registerType("autonumber", { label: () => T("autonumber", "Auto-number"), icon: "№", computed: true, calc: "number", group: false, compare: num,
    value: t => t.num || null, text: v => (v ? String(v) : ""), render: t => (t.num ? `<span class="afd-num">${esc(t.num)}</span>` : "") });
  /* The button type: what a button can do, each as [label, what it does to the task]. */
  const BTN = {
    done: [() => T("b.done", "Mark done"), t => { if (!isDoneStatus(t)) completeTask(t.id); }],
    today: [() => T("b.today", "Due today"), t => A.BI.due.set(t, today())],
    start: [() => T("b.start", "Start today"), t => A.BI.start.set(t, today())],
    me: [() => T("b.me", "Assign to me"), t => { const n = String(S.settings.myName || "").trim(); if (n) A.BI.assignee.set(t, n); else toast(T("b.noName", "Set your name in Settings first.")); }],
    dup: [() => T("b.dup", "Duplicate"), t => duplicateTaskAction(t.id)],
    open: [() => T("b.open", "Open"), t => openDrawer(t.id)],
  };
  /** What a button property does: its own choice when that is a known one, else "done". */
  const actOf = f => (f && f.button && Object.hasOwn(BTN, f.button.act) ? f.button.act : "done");
  /** Whether a project is in a shared space this member can only view. */
  const viewOnly = p => { try { return !!p.workspaceId && TrellisSpaces.isSpaceWs(p.workspaceId) && TrellisSpaces.readOnly(p.workspaceId); } catch (e) { return false; } };
  A.registerType("button", { label: () => T("button", "Button"), icon: "⏵", computed: true, group: false, compare: () => 0, value: () => null, text: () => "",
    render: (t, f) => `<button type="button" class="btn sm ptm-btn" data-act="ptm-run" data-v="${esc(t.id)}" data-x="${esc(f.id)}">${esc(BTN[actOf(f)][0]())}</button>`,
    pmRow: f => `<select class="ctl sm ptm-act" data-act-change="ptm-act" data-x="${esc(f.id)}" aria-label="${esc(T("b.what", "What the button does"))}">${Object.keys(BTN).map(k => `<option value="${k}" ${actOf(f) === k ? "selected" : ""}>${esc(BTN[k][0]())}</option>`).join("")}</select>` });
  // a click on a row's button: do the property's action to that row's task (not in a space this member can only view)
  ACT["ptm-run"] = (el, e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const t = S.tasks[el.dataset.v], p = t && S.projects[t.projectId], f = p && A.fieldsOf(p).find(x => x.id === el.dataset.x && x.type === "button");
    if (f && !viewOnly(p)) BTN[actOf(f)][1](t);
  };
  // the property manager's choice of what a button property does
  ACT["ptm-act"] = el => {
    const id = el.dataset.x, p = Object.values(S.projects).find(x => A.fieldsOf(x).some(f => f.id === id && f.type === "button")); if (!p || !Object.hasOwn(BTN, el.value)) return;
    p.fields = A.fieldsOf(p).map(f => (f.id === id ? Object.assign({}, f, { button: { act: el.value } }) : f)); saveProject(p); el.blur(); render();
  };
  addStyle(`.ptm-btn{white-space:nowrap}.ptm-rate{color:var(--warn,#e8a33d);letter-spacing:1px}.ptm-rate i{font-style:normal;opacity:.25}
  .ptm-prog{display:inline-flex;align-items:center;gap:6px}.ptm-bar{display:inline-block;inline-size:64px;block-size:6px;border-radius:3px;background:var(--line);overflow:hidden}.ptm-bar i{display:block;block-size:100%;background:var(--accent)}`);
})();
