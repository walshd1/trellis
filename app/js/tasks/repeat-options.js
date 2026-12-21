/* Repeat options (spv): keep every missed copy as its own task, skip or separate a single coming date, a template for new
 * copies (tags, priority, estimate, notes), recreate subtasks on each copy, and the Recurring tasks page.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T, live } = spvChecklist._h;
  /* ======================================================================
     Repeats: missed copies, skip / separate a coming date, template, inherit subtasks, overview
     ====================================================================== */
  const skipDates = t => (t && t.recurrence && t.recurrence.skipDates) || [];
  // Layers "recur:occurrences" (js/core/recur.js): skipped dates are left out
  Layers.add("recur:occurrences", (args, inner) => { const [task, a, b, max] = args; const r = inner([task, a, b, max]); const sk = skipDates(task); return sk.length ? r.filter(d => !sk.includes(String(d).slice(0, 10))) : r; });
  const anchorDay = t => { const a = t.due || t.start || t.reviewAt; return a ? String(a).slice(0, 10) : null; };
  /** Advance a new copy past skipped dates (in place). Returns false when the series ended. */
  function passSkipped(nx) {
    for (let i = 0; i < 400 && skipDates(nx).includes(anchorDay(nx)); i++) {
      const r = /** @type {any} it may carry anchorDay */ (Recur.skip(nx, { now: new Date() })); if (!r || r.ended) return false;
      Object.assign(nx, { start: r.start || null, due: r.due || null, end: r.end || null, reviewAt: r.reviewAt || null, recurrence: Object.assign({}, nx.recurrence, { occurrence: r.occurrence }, r.anchorDay ? { anchorDay: r.anchorDay } : {}) });
    }
    return true;
  }
  /** What every new copy gets: the template fields and, when asked, fresh copies of the source's subtasks. */
  function dressCopy(src, nx) {
    const tpl = (nx.recurrence && nx.recurrence.tpl) || {};
    if (tpl.tags && tpl.tags.length) nx.tags = tpl.tags.slice();
    if (tpl.priority) nx.priority = tpl.priority;
    if (tpl.estimate) nx.estimate = tpl.estimate;
    if (tpl.notes) nx.notes = tpl.notes;
    saveTask(nx);
    if (nx.recurrence && nx.recurrence.inheritSubs) copySubtasks(src, nx);
  }
  /** Copy src's open subtasks under dst (title, notes, tags, contexts, priority, estimate; project and section from dst), recursively. */
  function copySubtasks(src, dst) {
    Engine.childrenOf(src, S.tasks).filter(k => !k.cancelled).forEach(k => {
      const c = createTask({ title: k.title, notes: k.notes || "", status: "next", projectId: dst.projectId || null, sectionId: dst.sectionId || null, tags: (k.tags || []).slice(), contexts: (k.contexts || []).slice(), priority: k.priority || 0, estimate: k.estimate || null, energy: k.energy || null, steps: (k.steps || []).map(s => ({ id: newId(), text: s.text, done: false })) }, { implicitStatus: true });
      relateTasks(dst.id, c.id, "subtask");
      copySubtasks(k, c);
    });
    const d = S.tasks[dst.id]; if (d && src.subManual) { d.subManual = true; saveTask(d); }
  }
  COMPLETE_HOOKS.push((t, nxt) => {
    if (!nxt || !S.tasks[nxt.id]) return;
    const nx = S.tasks[nxt.id];
    if (skipDates(nx).length && !passSkipped(nx)) { purgeTask(nx.id); return; }
    saveTask(nx); remindersChanged(nx);
    dressCopy(t, nx);
  });
  // A copy whose successor already exists (made by "Keep every copy") completes without adding another.
  Hooks.on("task:complete", c => {
    const t = S.tasks[c.id];
    if (t && t.recurrence && t.repeatedTo && live(S.tasks[t.repeatedTo])) { const rec = t.recurrence; t.recurrence = null; c.after.push(() => { const x = S.tasks[c.id]; if (x) { x.recurrence = rec; saveTask(x); } }); }
  }, -10);
  /** "Keep every copy": a strict repeat whose dates passed gets one open copy per missed date (at most 31 per sweep). */
  function spawnMissed() {
    if (typeof Recur === "undefined") return 0;
    const T0 = today(); let made = 0;
    all().filter(t => isOpen(t) && t.recurrence && t.recurrence.behind === "all" && !t.recurrence.paused && !t.recurrence.cancelledSeries && (!t.recurrence.strategy || t.recurrence.strategy === "strict") && !(t.repeatedTo && S.tasks[t.repeatedTo])).forEach(t => {
      let cur = t; const a = anchorDay(t); if (!a || a >= T0) return;
      for (let i = 0; i < 31; i++) {
        const r = Recur.skip(cur, { now: new Date() }); if (!r || r.ended) break;
        const d = String(r.due || r.start || r.reviewAt || "").slice(0, 10); if (!d || d > T0) break;
        const nx = Engine.buildNext(cur, r, new Date(), newId);
        if (skipDates(cur).includes(d)) { cur = Object.assign({}, nx, { id: cur.id }); continue; } // a skipped date: no copy
        nx.activity = [{ at: Date.now(), field: "created", from: null, to: null, by: "automation" }];
        placeInBuckets(nx, "new"); const p = S.projects[nx.projectId]; if (p) { nx.num = p.nextNum || 1; p.nextNum = nx.num + 1; saveProject(p); }
        Store.place("tasks", nx); saveTask(nx);
        const real = S.tasks[cur.id] || t; const [x, y] = Engine.relate(nx, real, "copiedfrom"); Object.assign(nx, x); Object.assign(real, y);
        real.repeatedTo = nx.id; saveTask(real); saveTask(nx); remindersChanged(nx);
        dressCopy(real, nx); made++; cur = S.tasks[nx.id];
      }
    });
    if (made) toast(T("repSpawned", { count: made }));
    return made;
  }
  window.spvSpawnMissed = spawnMissed;
  SWEEP_HOOKS.push(spawnMissed);

  /** The next n occurrence days of repeating task t (up to two years ahead) for the Recurring view; [] without a rule or Recur. */
  function comingDates(t, n = 6) {
    const a = anchorDay(t); if (!a || typeof Recur === "undefined") return [];
    try { return Recur.occurrences(t, addDays(a, 1), addDays(today(), 731), n).map(x => String(x).slice(0, 10)); } catch (e) { return []; }
  }
  /** Skip day d of repeating task id (added to its recurrence skipDates, kept unique and sorted). */
  function skipDate(id, d) { const t = S.tasks[id]; if (!t || !t.recurrence) return; updateTask(id, { recurrence: Object.assign({}, t.recurrence, { skipDates: [...new Set([...skipDates(t), d])].sort() }) }); }
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.recurrence || t.deletedAt) return "";
    const r = /** @type {any} the rule with the spv fields (tpl, inheritSubs) */ (t.recurrence); const tpl = r.tpl || {}; const dates = comingDates(t);
    const fixed = r.strategy !== "fluid" && r.strategy !== "defer";
    return `<div class="spv-rep"><div class="section-t">${esc(T("repTitle"))}</div>
      ${fixed ? `<div class="lbl">${esc(T("repDates"))}</div>${dates.length ? `<ul class="spv-dates">${dates.map(d => `<li><span class="mono">${esc(fmtDate(d))}</span><button type="button" class="btn sm" data-act="spv-rep-skip" data-id="${esc(t.id)}" data-v="${d}">${esc(T("repSkip"))}</button><button type="button" class="btn sm" data-act="spv-rep-sep" data-id="${esc(t.id)}" data-v="${d}">${esc(T("repSeparate"))}</button></li>`).join("")}</ul>` : `<p class="muted spv-small">${esc(T("repNoDates"))}</p>`}
      ${skipDates(t).length ? `<div class="lbl">${esc(T("repSkipped"))}</div><div class="spv-chips">${skipDates(t).map(d => `<span class="chip">${esc(fmtDate(d))}<button type="button" class="spv-x" data-act="spv-rep-unskip" data-id="${esc(t.id)}" data-v="${d}" aria-label="${esc(T("repUnskip"))}" title="${esc(T("repUnskip"))}">${ic("x")}</button></span>`).join("")}</div>` : ""}` : ""}
      <div class="lbl">${esc(T("repTpl"))}</div><p class="muted spv-small">${esc(T("repTplHint"))}</p>
      <div class="spv-tpl"><label class="lbl">${esc(T("repTags"))}<input class="ctl sm" data-act-change="spv-rep-tpl" data-k="tags" data-id="${esc(t.id)}" value="${esc((tpl.tags || []).join(", "))}"></label>
      <label class="lbl">${esc(T("repPrio"))}<select class="ctl sm" data-act-change="spv-rep-tpl" data-k="priority" data-id="${esc(t.id)}"><option value="0">—</option>${prioChoices().filter(([v]) => v).map(([v, l]) => `<option value="${v}" ${tpl.priority === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(T("repEst"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-rep-tpl" data-k="estimate" data-id="${esc(t.id)}" value="${esc(tpl.estimate || "")}"></label>
      <label class="lbl spv-wide">${esc(T("repNotes"))}<textarea class="ctl sm" rows="2" data-act-change="spv-rep-tpl" data-k="notes" data-id="${esc(t.id)}">${esc(tpl.notes || "")}</textarea></label></div>
      <label class="switch"><input type="checkbox" data-act-change="spv-rep-inherit" data-id="${esc(t.id)}" ${r.inheritSubs ? "checked" : ""}><span>${esc(T("repInherit"))}</span></label></div>`;
  });
  // Overview of every repeating task (SP: Recurring tasks section on the scheduled list).
  NAV_EXTRA.push({ group: "more", route: "recurring", label: T("recTitle"), icon: "repeat" });
  ROUTES.push(route => (route === "recurring" ? { kind: "spv-recurring", title: T("recTitle"), sub: T("recSub"), noQuickAdd: true } : null));
  Object.assign(spvChecklist._h, { anchorDay, copySubtasks, skipDate, skipDates });

  addStyle(`
  .spv-chips{display:flex;flex-wrap:wrap;gap:6px}
  .spv-dates{list-style:none;margin:4px 0 8px;padding:0;display:flex;flex-direction:column;gap:4px}
  .spv-dates li{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .spv-dates .mono{min-width:110px}
  .spv-tpl{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:8px}
  .spv-tpl .spv-wide{grid-column:1/-1}
  .spv-rep{margin-top:6px}
  .spv-rec td{vertical-align:top}
  `);
})();
