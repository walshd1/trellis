/* Type a date in words in the task details (tt): next fri 3pm, in 3 days.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  /* Type a date in words in the task details (Todoist: natural language in the date field). */
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    const def = plainDateField();
    return `<div class="tt-nl"><label class="lbl">${esc(TT("nlLabel", "Type a date"))}<input class="ctl sm" data-act-change="tt-nldate" data-id="${esc(t.id)}" placeholder="${esc(TT("nlPh", "next fri 3pm, in 3 days, Dec 24"))}" aria-label="${esc(TT("nlLabel", "Type a date"))}"></label><label class="lbl">${esc(TT("nlField", "Sets"))}<select class="ctl sm" data-tt-nlfield="${esc(t.id)}" aria-label="${esc(TT("nlField", "Sets"))}">${[["due", TT("nlDue", "Due date")], ["planned", TT("nlPlanned", "Planned date")], ["start", TT("nlStart", "Start date")]].map(([v, l]) => `<option value="${v}" ${v === def ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div>`;
  });


  addStyle(`
  .tt-nl{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;margin-top:8px}
  `);
})();
