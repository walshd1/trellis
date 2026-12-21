/* Typing a day into When (w5u): the drawer's When section gets a field that reads today, this evening, tomorrow, someday,
 * anytime or a date as quick add reads it (fri, in 3 days, dec 24); Enter sets the task's When.
 * Loads at start-up (an index.html script). The drawer wrapper in js/tasks/habits-and-focus.js calls W5U.whenInject.
 * ACT handlers: w5u-when-nl.
 * Tests: wave5-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const W = W5U;
  const norm = s => String(s || "").trim().toLowerCase();
  /* 8b. Type a day into the When section (natural language: tomorrow, fri, in 3 days, dec 24, someday, this evening). */
  function whenInject(t) {
    const box = $("#drawer .pn-when .pn-when-btns"); if (!t || !box || box.querySelector(".w5u-when-nl")) return;
    const di = box.querySelector('input[type="date"]');
    const h = `<input class="ctl sm w5u-when-nl" data-act-change="w5u-when-nl" data-id="${esc(t.id)}" placeholder="${esc(IT("whenPh", "Type a day: fri, in 3 days"))}" aria-label="${esc(IT("whenAria", "When: type a day"))}">`;
    if (di) di.insertAdjacentHTML("beforebegin", h); else box.insertAdjacentHTML("beforeend", h);
  }
  /** Set task id's When from typed text (today, this evening, tomorrow, someday, anytime, or a date quick add reads). → whether it was understood */
  function whenTyped(id, txt) {
    txt = String(txt || "").trim(); if (!txt || !S.tasks[id]) return false; const k = norm(txt);
    const words = { today: "today", tonight: "evening", "this evening": "evening", evening: "evening", tomorrow: "tomorrow", someday: "someday", anytime: "anytime" };
    if (words[k]) { setWhen(id, words[k]); return true; }
    const v = typeof QuickAdd !== "undefined" ? QuickAdd.parseDate(txt, wallNow(), { weekStart: calWeekStart(), dateFormat: S.settings.dateFormat }) : null;
    if (!v) { toast(IT("whenBad", "Couldn't read “{text}” as a day", { text: txt.slice(0, 40) })); return false; }
    setWhen(id, dateOf(v)); return true;
  }
  W.whenTyped = whenTyped;
  ACT["w5u-when-nl"] = el => { if (whenTyped(el.dataset.id, el.value)) { el.value = ""; renderDrawer(); } };
  document.addEventListener("keydown", e => { const el = e.target; if (e.key === "Enter" && el && el.classList && el.classList.contains("w5u-when-nl")) { e.preventDefault(); ACT["w5u-when-nl"](el); } }, true);
  W.whenInject = whenInject; // the drawer wrapper in js/tasks/habits-and-focus.js calls it

  addStyle(`
  .w5u-when-nl{flex:1 1 150px;min-width:130px}
  `);
})();
