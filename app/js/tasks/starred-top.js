/* Starred tasks to the top of lists, a setting (w7u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w7u-set. Registers: SETTINGS_SECTIONS, Pipes: rows:nested.
 * Tests: wave7-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const cat = settingsCategory;

  /* ======================================================================
     MOVE STARRED (IMPORTANT) TASKS TO THE TOP (Microsoft To Do #77)
     ====================================================================== */
  const starTop = () => !!S.settings.starredTop;
  Pipes.add("rows:nested", ts => {
    try {
      if (starTop() && Array.isArray(ts) && ts.length > 1 && S.route !== "important") {
        const up = [], rest = []; ts.forEach(t => ((t && t.starred && !(typeof isDoneStatus === "function" ? isDoneStatus(t) : t.status === "done")) ? up : rest).push(t));
        if (up.length && rest.length) ts = up.concat(rest);
      }
    } catch (e) { /* an extra on the page: it works without */ }
    return ts;
  });
  SETTINGS_SECTIONS.push({ id: "w7u-star", title: () => IT("starTitle", "Starred tasks"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w7u-set" data-k="starredTop" ${starTop() ? "checked" : ""}><span>${esc(IT("starTop", "Move starred (important) tasks to the top of lists"))}<div class="sub">${esc(IT("starSub", "Starred tasks show first; the rest keep their order below."))}</div></span></label>` });
  cat("w7u-star", "general");
  ACT["w7u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };
})();
