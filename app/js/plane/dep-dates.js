/* Dependency-driven dates (docs/benchmarks/GAPS-INDUSTRY.md row T7). A task that "precedes" or is "blocking" another is its
 * predecessor: the follower may start the day after the predecessor ends, plus the relation's lag days (relation.lag, a new
 * field on the precedes / blocking entry; 0 when absent). A follower that starts sooner is in conflict: the Gantt draws its
 * arrow as a conflict and the task panel says so and offers to move it. With the setting depShift on (the Gantt's "Move the
 * tasks that follow too" switch, off by default) moving a task's dates moves each follower that would now be in conflict by
 * just enough days, and so on down the chain; a follower with room to spare stays where it is.
 * Loads lazily (lazy, loaded by js/plane/plane.js Lazy.group("planepages"), which loads when the browser is idle), not at
 * start-up. Registers: Pipes "task:patch" (sees a date change and, after it is saved, moves the followers), a
 * DRAWER_SECTIONS entry (Dependencies), Store.on "change" (a completed blocker: a Notifications entry for each task it frees). ACT handlers: dep-shift, dep-lag, dep-fix. Sets Plane.depConflict(a, b, rel) (read
 * by js/projects/project-gantt.js) and Plane.shiftFollowers(id). Strings: plx.dep.* (locales/lazy.json).
 * Tests: test/industry-gaps.smoke.js (IG-07, IG-09).
 */
"use strict";
(() => {
  const P = Plane;
  const { html } = HtmlTag;
  const T = LXP("plx.dep.");
  const FOLLOW = { precedes: 1, blocking: 1 }, AFTER = { follows: 1, blocked: 1 };
  const span = t => ProjectUI.span(t);
  const live = t => !!t && !t.deletedAt && !t.cancelled && !isDoneStatus(t);
  const lagOf = rel => Math.max(0, Math.min(365, Math.round(+(rel && rel.lag) || 0)));
  /** The first day a follower may start: the day after a ends, plus the lag; null when a has no dates. */
  const minStart = (a, rel) => { const s = span(a); return s ? addDays(s.e, 1 + lagOf(rel)) : null; };
  /** Whether b, which follows a by rel, starts before it may (both open and dated). */
  function depConflict(a, b, rel) { if (!live(a) || !live(b)) return false; const m = minStart(a, rel), sb = span(b); return !!(m && sb && sb.s < m); }
  /** Move a task's start, end and due by n days, as one automation edit that does not start another cascade. */
  const moveBy = (t, n) => { const patch = {}; ["start", "end", "due"].forEach(k => { if (t[k]) patch[k] = addDays(t[k], n); }); updateTask(t.id, patch, { dep: true, by: "automation" }); };
  /** Move each follower of task id that is in conflict by just enough days, then its followers, and so on (at most 200
   *  moves; the task itself is never moved, so a loop of relations stops). @returns {string[]} the ids moved, in order */
  function shiftFollowers(id) {
    const moved = [], queue = [id];
    while (queue.length && moved.length < 200) {
      const a = S.tasks[queue.shift()]; if (!a) continue;
      (a.relations || []).forEach(rel => {
        const b = FOLLOW[rel.kind] ? S.tasks[rel.taskId] : null; if (!b || b.id === id || moved.length >= 200 || !depConflict(a, b, rel)) return;
        moveBy(b, diffDays(span(b).s, minStart(a, rel))); moved.push(b.id); queue.push(b.id);
      });
    }
    return moved;
  }
  Object.assign(P, { depConflict, shiftFollowers });
  const redraw = () => { scheduleRender(); if (S.openId) renderDrawer(); };
  Pipes.add("task:patch", (patch, t, opts) => {
    if (S.settings.depShift && t && patch && !(opts && opts.dep) && ("start" in patch || "end" in patch || "due" in patch)) {
      const id = t.id; setTimeout(() => { const n = shiftFollowers(id).length; if (n) { toast(T("moved", "Following tasks moved: {n}", { n })); redraw(); } }, 0); // after the edit is saved
    }
    return patch;
  });

  /* Unblocked (docs/benchmarks/GAPS-INDUSTRY.md row T12): when a task that was blocking others is completed, on this device
     or by a change that arrives by sync, each task it blocked that no other open task still blocks gets an entry in the
     Notifications inbox (js/plane/work-items.js "trellis:notify", kind "unblocked"). Not for an import: it can complete thousands of tasks in one change set,
     and a notice each made the 5000-task re-import a third slower. Test: test/industry-gaps.smoke.js IG-09. */
  Store.on("change", cs => {
    if (Store.from(cs, "load", "migrate", "restore", "sandbox", "import")) return;
    cs.ops.forEach(op => {
      const a = op.rec; if (op.coll !== "tasks" || op.kind !== "put" || !a || !op.prev || a.cancelled || a.deletedAt || !isDoneStatus(a) || !(a.relations || []).some(r => r.kind === "blocking")) return;
      let was; try { was = JSON.parse(op.prev); } catch (e) { return; } if (isDoneStatus(was)) return; // op.prev is the record's JSON before the change: only the save that completed it counts
      (a.relations || []).forEach(r => {
        const b = r.kind === "blocking" ? S.tasks[r.taskId] : null; if (!live(b) || Engine.isBlocked(b, S.tasks)) return;
        document.dispatchEvent(new CustomEvent("trellis:notify", { detail: { kind: "unblocked", taskId: b.id, title: b.title, by: a.title || "" } }));
      });
    });
  });
  /** The predecessors of t that it starts too soon after: [{a, rel}]. */
  const tooSoon = t => (t.relations || []).filter(r => AFTER[r.kind]).map(r => { const a = S.tasks[r.taskId]; const rel = a && (a.relations || []).find(x => FOLLOW[x.kind] && x.taskId === t.id); return rel && depConflict(a, t, rel) ? { a, rel } : null; }).filter(Boolean);
  DRAWER_SECTIONS.push(t => {
    if (t.deletedAt) return "";
    const next = (t.relations || []).filter(r => FOLLOW[r.kind] && S.tasks[r.taskId] && !S.tasks[r.taskId].deletedAt), soon = tooSoon(t); if (!next.length && !soon.length) return "";
    return String(html`<div class="pl-dr dep-dr"><div class="section-t">${T("title", "Dependencies")}</div>
      ${soon.map(x => html`<div class="hstack pl-wrap dep-warn" data-dep-warn="${x.a.id}"><span class="chip dep-chip">${T("conflict", "Date conflict")}</span><span class="pl-small">${T("soon", "Starts before “{name}” allows ({date}).", { name: x.a.title, date: fmtDate(minStart(x.a, x.rel)) })}</span><button type="button" class="btn sm" data-act="dep-fix" data-id="${t.id}" data-v="${x.a.id}">${T("fix", "Move after it")}</button></div>`)}
      ${next.map(r => { const b = S.tasks[r.taskId]; return html`<div class="hstack pl-wrap dep-row" data-dep="${b.id}"><a href="#" data-act="open" data-id="${b.id}" class="dep-name">${b.title || T("untitled", "Untitled")}</a><label class="pl-small hstack">${T("lag", "Days between")} <input type="number" class="ctl sm dep-lag" min="0" max="365" value="${lagOf(r)}" data-act-change="dep-lag" data-id="${t.id}" data-v="${b.id}" data-k="${r.kind}" aria-label="${T("lagOf", "Days between this task and {name}", { name: b.title })}"></label>${depConflict(t, b, r) ? html`<span class="chip dep-chip">${T("conflict", "Date conflict")}</span>` : ""}</div>`; })}</div>`);
  });
  Object.assign(ACT, {
    "dep-shift": el => setSetting("depShift", el.checked),
    "dep-lag": el => { const t = S.tasks[el.dataset.id]; if (!t) return; const lag = lagOf({ lag: el.value }); updateTask(t.id, { relations: (t.relations || []).map(r => (r.taskId === el.dataset.v && r.kind === el.dataset.k ? Object.assign({}, r, { lag }) : r)) }); if (S.settings.depShift) shiftFollowers(t.id); redraw(); },
    "dep-fix": el => { const t = S.tasks[el.dataset.id], x = t && tooSoon(t).find(y => y.a.id === el.dataset.v); if (!x) return; const n = diffDays(span(t).s, minStart(x.a, x.rel)); const patch = {}; ["start", "end", "due"].forEach(k => { if (t[k]) patch[k] = addDays(t[k], n); }); updateTask(t.id, patch); redraw(); },
  });
  addStyle(`
  .dep-row,.dep-warn{margin:4px 0;align-items:center}.dep-name{flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dep-lag{width:64px}.dep-chip{border-color:var(--p1);color:var(--p1)}
  `);
})();
