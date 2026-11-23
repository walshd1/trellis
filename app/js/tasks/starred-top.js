/* Starred tasks to the top of lists, a setting (w7u). */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };

  /* ======================================================================
     7. MOVE STARRED (IMPORTANT) TASKS TO THE TOP (Microsoft To Do #77)
     ====================================================================== */
  const starTop = () => !!S.settings.starredTop;
  wrapGlobal("nestedRowsHTML", orig => function (ts, o) {
    try {
      if (starTop() && Array.isArray(ts) && ts.length > 1 && S.route !== "important") {
        const up = [], rest = []; ts.forEach(t => ((t && t.starred && !(typeof isDoneStatus === "function" ? isDoneStatus(t) : t.status === "done")) ? up : rest).push(t));
        if (up.length && rest.length) ts = up.concat(rest);
      }
    } catch (e) {}
    return orig.call(this, ts, o);
  });
  SETTINGS_SECTIONS.push({ id: "w7u-star", title: () => IT("starTitle", "Starred tasks"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w7u-set" data-k="starredTop" ${starTop() ? "checked" : ""}><span>${esc(IT("starTop", "Move starred (important) tasks to the top of lists"))}<div class="sub">${esc(IT("starSub", "Starred tasks show first; the rest keep their order below."))}</div></span></label>` });
  cat("w7u-star", "general");
  ACT["w7u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };
})();
