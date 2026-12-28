/* Drag tasks onto My Day or Important in the sidebar, and promote a checklist step to a task (tt).
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  /* ======================================================================
     Sidebar drops on My Day / Important; promote a step to a task
     ====================================================================== */
  if (typeof STATUS_DROP !== "undefined") { STATUS_DROP.myday = "myday"; STATUS_DROP.important = "important"; }
  DROP_TARGETS.push({ routes: ["myday", "important"], drop: (ts, route) => {
    const T = today(); const key = route === "myday" ? "myDay" : "starred", val = route === "myday" ? T : true;
    const moving = ts.filter(t => !isDoneStatus(t) && VS(t, key) !== val); if (!moving.length) return false;
    const before = moving.map(t => [t.id, VS(t, key) === undefined ? null : VS(t, key)]);
    moving.forEach(t => updateTask(t.id, { [key]: val }));
    toast(route === "myday" ? TT("droppedMyDay", "Added {count} to My Day", { count: moving.length }) : TT("droppedImportant", "Marked {count} as important", { count: moving.length }), () => before.forEach(([id, v]) => updateTask(id, { [key]: v })));
    scheduleRender(); return true;
  } });

})();
