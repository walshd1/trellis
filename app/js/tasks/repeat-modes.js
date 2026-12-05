/* Repeat modes: keep a done copy, add on each date, or after completion (W9D; prefix w9d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w9d-rmode. Registers: DRAWER_SECTIONS, COMPLETE_HOOKS, SWEEP_HOOKS, Hooks: task:beforeComplete,
 *   Layers: sp:behindRoll.
 * Tests: wave9-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { live } = W._h;

  /* ======================================================================
     7. REPEAT MODES (recurrence.mode, Engine.complete in js/core/engine.js)
        "copy" (default, absent): completing keeps a done copy and adds the next instance.
        "byDate" (Super Productivity SP-R04): each instance is added on its date, whether or not the previous one is
          done; completing adds nothing. The sweep (load, hourly, after completing) adds the latest instance whose date
          has come (missed older dates are not back-filled). Fixed schedules only (strategy strict).
        "inPlace" (Vikunja VK-D09): completing moves this same task's dates (start, due, end, review, reminders) to the
          next occurrence and resets its checklist; it stays open, keeps its id, comments and history.
     ====================================================================== */
  const anchorOf = x => { const a = x && (x.due || x.start || x.reviewAt); return a ? String(a).slice(0, 10) : null; };
  /** Daily sweep for "by date" repeats: add each occurrence on its date whether or not the earlier one is done (one successor per task, none past today). → number added */
  function spawnByDate() {
    if (typeof Recur === "undefined") return 0;
    const T0 = today(); let made = 0;
    const succ = new Set(); Object.values(S.tasks).forEach(x => { if (live(x) && x.copiedFrom) succ.add(x.copiedFrom); });
    all().filter(t => live(t) && t.recurrence && t.recurrence.mode === "byDate" && !t.recurrence.paused && !t.recurrence.cancelledSeries && !t.cancelled && t.status !== "archived"
      && (!t.recurrence.strategy || t.recurrence.strategy === "strict") && !succ.has(t.id) && !(t.repeatedTo && live(S.tasks[t.repeatedTo]))).forEach(t => {
      if (!anchorOf(t) || anchorOf(t) >= T0) return;
      let cur = t, last = null; const skip = (t.recurrence.skipDates || []);
      for (let i = 0; i < 800; i++) {
        let r = null; try { r = Recur.skip(cur, { now: new Date() }); } catch (e) { r = null; }
        if (!r || r.ended) break;
        const d = String(r.due || r.start || r.reviewAt || "").slice(0, 10); if (!d || d > T0) break;
        if (!skip.includes(d)) last = r;
        cur = Object.assign({}, cur, { start: r.start || null, due: r.due || null, end: r.end || null, reviewAt: r.reviewAt || null, recurrence: Object.assign({}, cur.recurrence, { occurrence: r.occurrence }, r.anchorDay ? { anchorDay: r.anchorDay } : {}) });
      }
      if (!last) return;
      const nx = Engine.buildNext(t, last, new Date(), newId);
      nx.activity = [{ at: Date.now(), field: "created", from: null, to: null, by: "automation" }];
      if (typeof placeInBuckets === "function") placeInBuckets(nx, "new");
      const p = S.projects[nx.projectId]; if (p) { nx.num = p.nextNum || 1; p.nextNum = nx.num + 1; saveProject(p); }
      Store.place("tasks", nx); saveTask(nx);
      const real = S.tasks[t.id]; const [x, y] = Engine.relate(nx, real, "copiedfrom"); Object.assign(nx, x); Object.assign(real, y);
      real.repeatedTo = nx.id; saveTask(real); saveTask(nx); remindersChanged(nx);
      const pid = Engine.parentOf ? Engine.parentOf(real, S.tasks) : null; if (pid && typeof relateTasks === "function") relateTasks(pid, nx.id, "subtask");
      made++;
    });
    W.lastSpawn = made;
    return made;
  }
  W.spawnByDate = spawnByDate;
  // js/tasks/time-tracking.js "If you fall behind → only keep the latest" rolls an overdue repeat forward; a by-date or in-place
  // series keeps its instances where they are.
  Layers.add("sp:behindRoll", (args, inner) => { const t = args[0]; return t && t.recurrence && t.recurrence.mode && t.recurrence.mode !== "copy" ? null : inner(args); }); // js/tasks/time-tracking.js SP
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(spawnByDate);
  COMPLETE_HOOKS.push(t => { if (t && t.recurrence && t.recurrence.mode === "byDate") setTimeout(() => { try { if (spawnByDate()) scheduleRender(); } catch (e) { console.error(e); } }, 0); });
  Hooks.on("task:beforeComplete", c => { try { return completeInPlace(c); } catch (e) { console.error(e); return false; } }, -30);
  /** Completing an "in place" repeat: instead of a done copy, move the task's dates to the next occurrence (checklist reset, logged), with Undo. */
  function completeInPlace(c) {
    const id = c.id, opts = c.opts;
    const t = S.tasks[id];
    if (!t || isDoneStatus(t) || !t.recurrence || t.recurrence.mode !== "inPlace" || t.recurrence.paused || typeof Recur === "undefined") return;
    const before = clone(t);
    const r = Engine.complete(t, { now: new Date(), newId, completedAt: opts.completedAt });
    if (!r.inPlace) return; // series ended: a normal last completion
    Object.keys(r.task).forEach(k => { if (r.task[k] === undefined) delete t[k]; });
    Object.assign(t, JSON.parse(JSON.stringify(r.task)));
    logActivity(t, "repeat", anchorOf(before), anchorOf(t), "you");
    saveTask(t); remindersChanged(t); logCompletion(1);
    S.alerts = (S.alerts || []).filter(x => x !== id);
    const tr = S.settings.tracking; if (tr && tr.taskId === id && !S.settings.keepTrackingOnDone && typeof spStop === "function") spStop({ silent: true });
    const when = t.due || t.start; W.lastInPlace = id;
    toast(when ? IT("inPlaceDone", "Done. Moved to {when}.", { when: typeof fmtWhen === "function" ? fmtWhen(when) : when }) : IT("inPlaceDone2", "Done. Its next occurrence is set."), () => {
      Object.keys(t).forEach(k => { if (!(k in before)) delete t[k]; }); Object.assign(t, before); saveTask(t); remindersChanged(t); logCompletion(-1);
    });
    c.result = t; return false;
  }
  /** The repeat mode choices (keep a done copy, move dates forward, add each on its date) with their labels. */
  const MODE_L = () => [["copy", IT("modeCopy", "Keep a done copy, then add the next one")], ["inPlace", IT("modeInPlace", "Move this task's dates forward (Vikunja)")], ["byDate", IT("modeByDate", "Add each repeat on its date, done or not (Super Productivity)")]];
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.recurrence || t.deletedAt) return "";
    const m = t.recurrence.mode || "copy"; const fixed = !t.recurrence.strategy || t.recurrence.strategy === "strict";
    return `<div class="w9d-rmode"><label class="lbl">${esc(IT("modeTitle", "Repeat mode"))}<select class="ctl sm" data-act-change="w9d-rmode" data-id="${esc(t.id)}">${MODE_L().map(([v, l]) => `<option value="${v}" ${m === v ? "selected" : ""} ${v === "byDate" && !fixed ? "disabled" : ""}>${esc(l)}</option>`).join("")}</select></label></div>`;
  });
  ACT["w9d-rmode"] = el => {
    const t = S.tasks[el.dataset.id]; if (!t || !t.recurrence) return;
    const v = el.value; const rec = Object.assign({}, t.recurrence); if (v === "copy") delete rec.mode; else if (v === "inPlace" || v === "byDate") rec.mode = v; else return;
    if (v === "byDate" && rec.strategy && rec.strategy !== "strict") return;
    updateTask(t.id, { recurrence: rec }); if (v === "byDate") spawnByDate(); if (S.openId && typeof renderDrawer === "function") renderDrawer();
  };

  addStyle(`.w9d-rmode{margin-top:8px;min-width:0;max-width:100%}.w9d-rmode .lbl{display:block;min-width:0;max-width:100%}.w9d-rmode select{display:block;box-sizing:border-box;width:100%;max-width:100%;min-width:0;text-overflow:ellipsis}.w9d-pl-un{margin-top:6px}.w9d-me{flex-wrap:wrap;align-items:flex-end;margin-bottom:10px}`);
})();
