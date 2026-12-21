/* Completion and My Day (tt): the completion sound, adding tasks due today to My Day, carrying My Day over to today, and
 * completing a task's open sub-tasks with it (opt-in).
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  const { NOISE } = TTX._h;
  /* Completion sound (Microsoft To Do). */
  function doneSound() {
    W.sounds++;
    try { const AC2 = window.AudioContext || window.webkitAudioContext; const ac = (typeof AC !== "undefined" && AC) || (NOISE.ctx = NOISE.ctx || (AC2 ? new AC2() : null)); if (!ac) return; const t0 = ac.currentTime; const pitch = typeof w5uDonePitch === "function" ? w5uDonePitch() : 1; [[660, 0], [990, 0.09]].forEach(([f, dt]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = "triangle"; o.frequency.value = f * pitch; g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.18, t0 + dt + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.25); o.connect(g); g.connect(ac.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.3); }); } catch (e) {}
  }
  COMPLETE_HOOKS.push(() => { if (S.settings.completeSound) doneSound(); });

  /* Add tasks due today to My Day automatically (Microsoft To Do setting); a task you remove stays removed that day. */
  function autoMyDay() {
    if (!S.settings.autoMyDay || !S.ready) return 0;
    const T = today(); const st = S.settings.autoMyDayLog && S.settings.autoMyDayLog.day === T ? S.settings.autoMyDayLog : { day: T, ids: [] }; let n = 0;
    all().forEach(t => { if (!isOpen(t) || st.ids.includes(t.id) || VS(t, "myDay") === T || ["someday", "reference"].includes(t.status)) return; const due = t.due && dateOf(t.due) <= T; if (!due) return; st.ids.push(t.id); updateTask(t.id, { myDay: T }); n++; });
    S.settings.autoMyDayLog = st; if (n) saveSettings(); return n;
  }
  W.autoMyDay = autoMyDay;
  SWEEP_HOOKS.push(autoMyDay);
  /* C14: open tasks from an earlier My Day move to today */
  SWEEP_HOOKS.push(() => { if (!S.settings.myDayCarryOver) return; const T = today(); all().forEach(t => { if (VS(t, "myDay") && VS(t, "myDay") < T && isOpen(t)) updateTask(t.id, { myDay: T }); }); });

  /* Completing a task completes its open sub-tasks (Todoist; opt-in setting). */
  let inBulk = false;
  Hooks.on("task:beforeComplete", c => {
    const id = c.id;
    if (parentCompleteMode() === "complete" && !inBulk && S.tasks[id] && typeof Engine.subtreeIds === "function") {
      try {
        const open = Engine.subtreeIds(id, S.tasks).slice(1).filter(k => S.tasks[k] && isOpen(S.tasks[k]) && S.tasks[k].status !== "reference");
        if (open.length) { inBulk = true; const bulk = S.olBulk; S.olBulk = true; try { open.reverse().forEach(k => { if (S.tasks[k] && isOpen(S.tasks[k])) completeTaskNow(k); }); } finally { S.olBulk = bulk; inBulk = false; } }
      } catch (e) { console.error(e); return false; }
    }
  }, -10);

  Object.assign(TTX._h, { autoMyDay, doneSound });
})();
