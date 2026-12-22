/* Settings → Taskwarrior: the section's HTML (section tw2), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/taskwarrior/virtual-tags-and-timers.js, which hands the names it needs over in Lazy.ctx("tw2"). Loads lazily: the Lazy group
 * "tw2" (js/taskwarrior/virtual-tags-and-timers.js), when Settings first draws the section. Tests: r12.smoke.js. */
"use strict";
(function () {
  const T = LXP("tw2.");
  const C = Lazy.ctx("tw2");
  const { bulkMax } = C;
  C["tw2"] = () => {
    const n = bulkMax();
    return `<label class="switch"><input type="checkbox" data-act-change="tw2-set" ${n ? "checked" : ""}><span>${esc(T("bulkSet", "Ask before changing more than this many tasks at once"))}</span></label>
      <label class="lbl">${esc(T("bulkN", "Number of tasks"))}<input class="ctl sm" type="number" min="1" max="1000" data-act-change="tw2-set" value="${n || 3}" ${n ? "" : "disabled"}></label>
      <div class="sub">${esc(T("bulkSub", "Every change to more tasks than this asks first: the bulk bar, the right-click menu, dragging a selection and Quick Move. Taskwarrior asks above 3."))}</div>`;
  };
})();
