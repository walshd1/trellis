/* Trellis outline & availability extras (cross-tool gaps from docs/BENCH-*.md):
   - nested subtasks in every list (indent, collapse, hide done, child counts, breadcrumbs), indent/outdent,
     duplicate/trash/complete with subtasks
   - paused containers: on-hold tags/contexts (settings.tagHold); paused projects are handled in Engine.isHeld
   - planned date helpers for Today/Upcoming
   - per-project review intervals (project.reviewEvery, "Mark reviewed", review-projects route)
   - repeat controls: pause/resume a series, detach one occurrence, skip from the context menu
   Clean-room from product behaviour (Todoist, TickTick, Things, OmniFocus, Super Productivity). Loaded after js/tasks/interact.js.
   Loads at start-up (an index.html script).
   ACT handlers: sub-twist, sub-hide-done, ol-hold, ol-reviewed, ol-pause, ol-detach, ol-set, ol-hide-done,
     ol-set-every. Registers: ROUTES, AFTER ×3, NAV_EXTRA, ROW_META ×2, SETTINGS_SECTIONS, COMPLETE_HOOKS, BODY.
     Settings written: reviewEvery, tagHold. Stored: layout hideDoneSub, layout subCollapsed. Strings: hold.*,
     planned.*, repeat.*, review.*, settings.*, sub.*, toast.*. Routes: review-projects.
   Tests: bench-engine.smoke.js. */
"use strict";
const OL = (k, fb, v) => (typeof LX === "function" ? LX(k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));

/* ---------- toast with several buttons (one may be the Undo) ---------- */
function toastActions(msg, actions, ms = 9000) {
  const host = $("#toasts"); if (!host) return null;
  const el = document.createElement("div"); el.className = "toast ol-toast";
  el.innerHTML = `<span>${esc(msg)}</span>` + actions.map((a, i) => `<button type="button" data-i="${i}">${esc(a.label)}</button>`).join("");
  const undo = actions.find(a => a.undo);
  if (undo) S.lastUndo = () => { el.remove(); undo.fn(); };
  el.querySelectorAll("button").forEach(b => { b.onclick = () => { const a = actions[+b.dataset.i]; el.remove(); if (undo) S.lastUndo = null; a.fn(); }; });
  host.appendChild(el); setTimeout(() => el.remove(), ms);
  while (host.children.length > 3) host.firstChild.remove();
  return el;
}
/** Put a task back exactly as `before` (also drops keys added since). */
const olReset = (t, before) => { Object.keys(t).forEach(k => { if (!(k in before)) delete t[k]; }); Object.assign(t, before); saveTask(t); };
/** Snapshot the outline fields (relations, project, section, buckets) of tasks ids, for undo. */
const olSnap = ids => [...new Set(ids)].filter(id => S.tasks[id]).map(id => { const t = S.tasks[id]; return { id, relations: clone(t.relations || []), projectId: t.projectId ?? null, sectionId: t.sectionId ?? null, buckets: clone(t.buckets || {}) }; });
/** Put back an outline snapshot (olSnap) and save each task. */
const olRestore = snap => snap.forEach(x => { const t = S.tasks[x.id]; if (!t) return; Object.assign(t, { relations: x.relations, projectId: x.projectId, sectionId: x.sectionId, buckets: x.buckets }); saveTask(t); });

/* ---------- nested rows (used by listHTML and project list sections) ---------- */
const subCollapsed = () => lpGet("subCollapsed", {}) || {};
const hideDoneSub = () => !!lpGet("hideDoneSub", false);
/** A row's subtask count chip ("2/5", marked when all are done); "" without subtasks. */
function subCountHTML(t) {
  const kids = Engine.childrenOf(t, S.tasks); if (!kids.length) return "";
  const d = kids.filter(k => isDoneStatus(k)).length;
  return `<span class="m-sub ${d === kids.length ? "m-today" : ""}" title="${esc(OL("sub.count", "Subtasks: {done} of {total} done", { done: d, total: kids.length }))}">${ic("list")}${d}/${kids.length}</span>`;
}
/** Render rows for `ts` with subtasks nested under their parents (Engine.nestTasks). `o` = row options or fn(task). Each
 * row gets its place among its siblings at its level (o.ps of o.sz: aria-posinset / aria-setsize, js/core/ui-base.js liA). */
function nestedRowsHTML(ts, o) {
  ts = Pipes.run("rows:nested", ts, o); // reorder before nesting (js/tasks/starred-top.js)
  const rows = Engine.nestTasks(ts, S.tasks, { collapsed: subCollapsed(), hideDone: hideDoneSub() });
  const anyKids = rows.some(r => r.kids);
  const p = []; // each row's sibling set at its (capped) level; a row ends the deeper levels' sets
  rows.forEach(r => { const d = r.d = Math.min(r.depth, 6); p.length = d + 1; r.ps = (r.s = p[d] ||= []).push(r); });
  return rows.map(r => {
    const t = r.task; const base = (typeof o === "function" ? o(t) : o) || {};
    const x = { ps: r.ps, sz: r.s.length };
    if (r.d) x.depth = r.d;
    if (r.kids) x.twisty = `<button type="button" class="sub-twist ${r.collapsed ? "" : "open"}" data-act="sub-twist" data-id="${t.id}" aria-expanded="${!r.collapsed}" aria-label="${esc(r.collapsed ? OL("sub.expand", "Show subtasks") : OL("sub.collapse", "Hide subtasks"))}" title="${esc(r.collapsed ? OL("sub.expand", "Show subtasks") : OL("sub.collapse", "Hide subtasks"))}">${ic("arrowr")}</button>`;
    else if (anyKids) x.twisty = `<span class="sub-twist-sp" aria-hidden="true"></span>`;
    if (r.crumb && r.crumb.length) x.crumb = `<span class="sub-crumb">${r.crumb.map(c => esc(c || OL("sub.untitled", "Untitled"))).join(" › ")} › </span>`;
    const cnt = subCountHTML(t); if (cnt) x.extra = (base.extra ? base.extra + " " : "") + cnt;
    return rowHTML(t, Object.assign({}, base, x));
  }).join("");
}
/** The list toolbar's "Hide done subtasks" toggle (this device). */
function subToolbarHTML(view) {
  const on = hideDoneSub();
  return `<button type="button" class="btn sm ${on ? "on" : ""}" data-act="sub-hide-done" data-v="${esc(view)}" aria-pressed="${on}" title="${esc(OL("sub.hideDoneHint", "Hide completed subtasks under their parents (this device)"))}">${ic("list")}${esc(OL("sub.hideDone", "Hide done subtasks"))}</button>`;
}
ACT["sub-twist"] = (el, e, c) => { e.stopPropagation(); const m = Object.assign({}, subCollapsed()); if (m[c.id]) delete m[c.id]; else m[c.id] = true; lpSet("subCollapsed", m); scheduleRender(); };
ACT["sub-hide-done"] = () => { lpSet("hideDoneSub", hideDoneSub() ? null : true); headKey = null; scheduleRender(); };

/* ---------- indent / outdent (Tab / Shift+Tab, row menu) ---------- */
const viewRows = () => $$("#viewBody .row[data-id]");
/** Make `childId` a subtask of `parentId` (moving it out of any old parent; it joins the parent's project/section). */
function makeSubtask(childId, parentId, opts = {}) {
  const ch = S.tasks[childId], pa = S.tasks[parentId]; if (!ch || !pa || childId === parentId) return false;
  if (Engine.subtreeIds(childId, S.tasks).includes(parentId)) { toast(OL("sub.cycle", "A task can't be nested under its own subtask.")); return false; }
  const old = Engine.parentOf(ch, S.tasks);
  const snap = olSnap([childId, parentId, old].filter(Boolean));
  if (old) unrelateTasks(old, childId, "subtask");
  relateTasks(parentId, childId, "subtask");
  if (pa.projectId && (ch.projectId !== pa.projectId || ch.sectionId !== pa.sectionId)) { updateTask(childId, { projectId: pa.projectId }); updateTask(childId, { sectionId: pa.sectionId || null }); }
  if (!opts.silent) toast(OL("sub.indented", "Now a subtask of {title}", { title: (pa.title || "").slice(0, 40) }), () => olRestore(snap));
  return true;
}
/** Make task id a subtask of the row above it at its depth in the open list (same list), with Undo. → whether it moved */
function indentTask(id) {
  const rows = viewRows(); const i = rows.findIndex(r => r.dataset.id === id);
  if (i < 0) { toast(OL("sub.notHere", "Open a list that shows this task to indent it.")); return false; }
  const d = +(rows[i].dataset.depth || 0); const list = rows[i].closest(".list"); let prev = null;
  for (let j = i - 1; j >= 0; j--) {
    if (rows[j].closest(".list") !== list) break;
    const dj = +(rows[j].dataset.depth || 0);
    if (dj === d) { prev = rows[j].dataset.id; break; }
    if (dj < d) break;
  }
  if (!prev) { toast(OL("sub.noPrev", "There's no task above at the same level to nest it under.")); return false; }
  S.kbKeep = id;
  return makeSubtask(id, prev);
}
/** Move task id up one level (from its parent to the grandparent, or to the top), with Undo. → whether it moved */
function outdentTask(id) {
  const t = S.tasks[id]; if (!t) return false;
  const pid = Engine.parentOf(t, S.tasks);
  if (!pid) { toast(OL("sub.top", "This task is already at the top level.")); return false; }
  const gp = Engine.parentOf(S.tasks[pid], S.tasks);
  const snap = olSnap([id, pid, gp].filter(Boolean));
  unrelateTasks(pid, id, "subtask");
  if (gp && gp !== id) relateTasks(gp, id, "subtask");
  S.kbKeep = id;
  toast(gp ? OL("sub.outdentedTo", "Moved up a level, under {title}", { title: (S.tasks[gp].title || "").slice(0, 40) }) : OL("sub.outdented", "Now a top-level task"), () => olRestore(snap));
  return true;
}
document.addEventListener("keydown", e => {
  if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
  const tg = e.target; const tag = tg.tagName || "";
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || tg.isContentEditable) return;
  const mw = $("#modalWrap"); if (mw && !mw.hidden) return;
  if (tg.closest && tg.closest("#drawer, #side, .cm, .pop, #tabbar")) return;
  // only the keyboard row itself (focused by j / k, js/core/a11y.js) or no focus at all (the page, the view): from any other
  // control Tab moves the focus as usual, and a row that can't move lets it through (no keyboard trap, WCAG 2.1.2; k-a11y)
  const rows = viewRows();
  const onRow = tg.matches && tg.matches("#viewBody .row[data-id]");
  if (!onRow && tg !== document.body && !(tg.matches && tg.matches("#view, #scroll, #viewBody"))) return;
  const row = onRow ? tg : S.kb >= 0 ? rows[S.kb] : null;
  if (!row) return;
  if (e.shiftKey ? outdentTask(row.dataset.id) : indentTask(row.dataset.id)) e.preventDefault();
});
AFTER.push(() => { // keep the keyboard selection on the same task after a re-render
  const rows = viewRows();
  if (S.kbKeep) { const i = rows.findIndex(r => r.dataset.id === S.kbKeep); if (i >= 0) S.kb = i; S.kbKeep = null; }
  if (S.kb >= 0 && rows[S.kb]) rows[S.kb].classList.add("kb");
});

/* ---------- subtask lifecycle: duplicate, trash, complete ---------- */
function duplicateWithSubtasks(id) {
  const res = Engine.duplicateTree(id, S.tasks, new Date(), newId); const made = [];
  res.copies.forEach(c => {
    const p = S.projects[c.projectId]; if (p) { c.num = p.nextNum || 1; p.nextNum = c.num + 1; saveProject(p); }
    c.activity = [{ at: Date.now(), field: "created", from: null, to: "duplicate of " + (S.tasks[(c.relations.find(r => r.kind === "copiedfrom") || {}).taskId] || {}).title, by: "you" }];
    placeInBuckets(c, "new"); saveTask(c); remindersChanged(c); made.push(c.id);
  });
  res.sources.forEach(s => { const t = S.tasks[s.id]; if (t) { t.relations = s.relations; saveTask(t); } });
  if (res.parent && S.tasks[res.parent.id]) { S.tasks[res.parent.id].relations = res.parent.relations; saveTask(S.tasks[res.parent.id]); }
  const n = made.length - 1;
  toast(n > 0 ? OL("sub.duplicated", "Duplicated with {count} subtasks", { count: n }) : tx("toast.duplicated"), () => made.slice().reverse().forEach(x => { if (S.tasks[x]) purgeTask(x); }));
  return S.tasks[res.root.id];
}
/** Called by trashTask (core.js) for a non-silent trash. Returns true when it showed its own toast. */
function trashSubtasksPrompt(t) {
  const kids = Engine.subtreeIds(t.id, S.tasks).slice(1).filter(id => S.tasks[id] && !S.tasks[id].deletedAt);
  if (!kids.length) return false;
  toastActions(OL("sub.trashedKept", "Moved to Trash. Its {count} subtasks were kept.", { count: kids.length }), [
    { label: OL("sub.trashKids", "Trash subtasks too"), fn: () => {
      kids.forEach(id => trashTask(id, { silent: true }));
      toast(OL("sub.trashedAll", "Moved the task and {count} subtasks to Trash", { count: kids.length }), () => { restoreTask(t.id); kids.forEach(restoreTask); });
    } },
    { label: tx("toast.undo"), undo: true, fn: () => restoreTask(t.id) },
  ]);
  return true;
}
/** Complete the open tasks ids as one bulk step and toast with an Undo that reopens them. */
function completeSubtasks(ids) {
  S.olBulk = true;
  try { ids.forEach(id => { const x = S.tasks[id]; if (x && !isDoneStatus(x)) completeTask(id); }); } finally { S.olBulk = false; }
  toast(OL("sub.completedKids", "Completed {count} subtasks", { count: ids.length }), () => ids.forEach(id => { if (S.tasks[id] && isDoneStatus(S.tasks[id])) reopenTask(id); }));
}
/** A parent completed with open subtasks (C24): "ask" (toast below), "complete" (js/tasks/todoist-ticktick-extras.js) or "leave" */
const parentCompleteMode = () => { const c = S.settings.completeSubtasks, p = S.settings.parentComplete; return c === true ? "complete" : /^(ask|leave)$/.test(p) || (p === "complete" && c !== false) ? p : "ask"; }; // the old switch wins
COMPLETE_HOOKS.push((t, next) => {
  const pid = Engine.parentOf(t, S.tasks);
  if (next && pid) relateTasks(pid, next.id, "subtask"); // a repeating subtask's next instance stays under its parent
  if (S.olBulk) return;
  const open = Engine.subtreeIds(t.id, S.tasks).slice(1).map(id => S.tasks[id]).filter(x => x && isOpen(x) && x.status !== "reference");
  if (open.length && parentCompleteMode() === "ask") toastActions(OL("sub.openLeft", "{count} subtasks are still open.", { count: open.length }), [{ label: OL("sub.completeKids", "Complete them"), fn: () => completeSubtasks(open.map(x => x.id)) }]);
  if (pid && S.settings.autoCompleteParent) {
    const p = S.tasks[pid];
    if (p && isOpen(p) && Engine.childrenOf(p, S.tasks).every(k => !isOpen(k))) setTimeout(() => { if (S.tasks[pid] && isOpen(S.tasks[pid])) completeTask(pid); }, 0);
  }
});

/* ---------- on-hold tags and contexts (OmniFocus tag status) ---------- */
function toggleTagHold(key) {
  const h = Object.assign({}, S.settings.tagHold || {}); const was = !!h[key];
  if (was) delete h[key]; else h[key] = true;
  S.settings.tagHold = h; saveSettings();
  const label = key[0] === "@" ? key : "#" + key;
  toast(was ? OL("hold.off", "{label} is active again", { label }) : OL("hold.on", "{label} is on hold. Its tasks leave Next, Focus and Today.", { label }), () => toggleTagHold(key));
}
ACT["ol-hold"] = (el, e, c) => { e.stopPropagation(); toggleTagHold(c.v); };
AFTER.push(meta => {
  if (meta.kind !== "contexts") return;
  const h = S.settings.tagHold || {};
  $$("#viewBody .fl-node").forEach(node => {
    const nm = node.querySelector("button.nm[data-v]"); if (!nm || node.querySelector(".ol-hold")) return;
    const v = nm.dataset.v; if (!/^[@#]/.test(v)) return;
    const key = v[0] === "@" ? v : v.slice(1); const on = !!h[key];
    const b = document.createElement("button"); b.type = "button"; b.className = "btn sm ol-hold" + (on ? " on" : "");
    b.dataset.act = "ol-hold"; b.dataset.v = key; b.setAttribute("aria-pressed", String(on));
    b.title = on ? OL("hold.resumeHint", "On hold: its tasks are hidden from Next, Focus and Today. Click to make it active.") : OL("hold.hint", "Put on hold: hide its tasks from Next, Focus and Today");
    b.textContent = on ? OL("hold.onLabel", "On hold") : OL("hold.label", "Hold");
    const sp = node.querySelector(".sp"); if (sp) sp.after(b); else node.appendChild(b);
    nm.classList.toggle("ol-held", on);
  });
});

/* ---------- planned date ---------- */
/** Open tasks planned for today or earlier (not already in Today's due groups), without paused ones. */
function plannedTodayList() {
  const T = today();
  return heldOut(areaFiltered(all()).filter(t => isOpen(t) && !["someday", "reference"].includes(t.status) && Engine.plannedBy(t, T) && !(t.due && dateOf(t.due) <= T)))
    .sort((a, b) => (a.planned || "").localeCompare(b.planned || "") || byDefault(a, b));
}
/** Upcoming day for a task: its planned day (when it is not after the deadline), else its due day; overdue → null. */
function upcomingDay(t, T) {
  const due = t.due ? dateOf(t.due) : null; if (due && due < T) return null;
  const pl = Engine.plannedDay(t, T);
  // Things "When": a later start (defer) day also places the task in Upcoming, and so does a project that starts later.
  const st = t.start && dateOf(t.start) > T ? dateOf(t.start) : null;
  let d = pl && (!due || pl <= due) ? pl : st && (!due || st <= due) ? st : due;
  const p = t.projectId && S.projects[t.projectId]; const pd = p ? Engine.projectDeferredUntil(p, S.projects, ctx()) : null;
  if (pd && (!d || d < pd) && !(due && due < pd)) d = pd;
  return d;
}
ROW_META.push(t => {
  if (!t.planned || !isOpen(t)) return "";
  const T = today(); const d = dateOf(t.planned);
  return `<span class="m-plan ${d <= T ? "m-today" : ""}" title="${esc(OL("planned.hint", "Planned: the day you intend to work on it"))}">${ic("sun")}${esc(OL("planned.chip", "Planned {when}", { when: d < T ? fmtDate(d) : fmtWhen(t.planned) }))}</span>`;
});

/* ---------- per-project review intervals ---------- */
const UNIT_L = { day: ["day", "days"], week: ["week", "weeks"], month: ["month", "months"] };
/** A review interval as text ("every week", "every 2 months"). */
const everyLabel = e => (e.n === 1 ? OL("review.every1", "every {unit}", { unit: UNIT_L[e.unit][0] }) : OL("review.everyN", "every {n} {unit}", { n: e.n, unit: UNIT_L[e.unit][1] }));
/** The project dialog's "Review every" field: number and unit, with the default interval as placeholder. */
function reviewEveryFieldHTML(p) {
  const e = p.reviewEvery; const def = Engine.reviewInterval({}, S.settings);
  return `<label class="lbl">${esc(OL("review.everyField", "Review every"))}<span class="hstack ol-every"><input class="ctl" type="number" min="1" max="365" name="reviewN" value="${esc(e ? e.n : "")}" placeholder="${def.n}" aria-label="${esc(OL("review.everyN.aria", "Review interval"))}" style="flex:0 0 72px;min-width:0"><select class="ctl" name="reviewUnit" aria-label="${esc(OL("review.unit", "Unit"))}"><option value="">${esc(OL("review.default", "Default ({every})", { every: everyLabel(def) }))}</option>${["day", "week", "month"].map(u => `<option value="${u}" ${e && e.unit === u ? "selected" : ""}>${esc(UNIT_L[u][1])}</option>`).join("")}</select></span></label>`;
}
/** The review interval from the project dialog ({reviewEvery: {n, unit}} or null for the default; {} when the form has no such field). */
function reviewEveryFromForm(form) {
  const u = form.reviewUnit ? form.reviewUnit.value : ""; if (!form.reviewUnit) return {};
  return { reviewEvery: u ? { n: Math.max(1, Math.min(365, parseInt(form.reviewN.value, 10) || 1)), unit: u } : null };
}
/** A project's review chip: next review date (overdue marked) and interval, with Mark reviewed; read-only: the stored date. */
function projectReviewChipHTML(p, ro) {
  if (ro) return p.reviewAt ? `<span class="chip">${ic("review")}Review ${esc(fmtDate(p.reviewAt))}</span>` : "";
  const c = ctx(); const due = Engine.reviewDueDate(p, c); const e = Engine.reviewInterval(p, S.settings);
  return `<span class="chip ${due <= c.today ? "warnchip" : ""}" title="${esc(OL("review.chipHint", "Next review, {every}", { every: everyLabel(e) }))}">${ic("review")}${esc(due <= c.today ? OL("review.due", "Review due") : OL("review.next", "Review {when}", { when: fmtDate(due) }))}</span><button type="button" class="chip btnchip" data-act="ol-reviewed" data-id="${esc(p.id)}">${ic("check")}${esc(OL("review.mark", "Mark reviewed"))}</button>`;
}
/** Mark project pid reviewed: next review date from its interval, last reviewed now; saves and toasts with Undo. */
function markProjectReviewed(pid) {
  const p = S.projects[pid]; if (!p) return;
  const prev = { reviewAt: p.reviewAt ?? null, lastReviewedAt: p.lastReviewedAt ?? null };
  p.reviewAt = Engine.nextReviewDate(p, ctx()); p.lastReviewedAt = Date.now(); saveProject(p);
  toast(OL("review.marked", "Reviewed {name}. Next review {when}.", { name: p.name, when: fmtDate(p.reviewAt).toLowerCase() === "tomorrow" ? "tomorrow" : fmtDate(p.reviewAt) }), () => { Object.assign(p, prev); saveProject(p); });
}
ACT["ol-reviewed"] = (el, e, c) => { e.stopPropagation(); markProjectReviewed(el.dataset.id); };
const reviewProjectsDue = () => Engine.projectsDueForReview(S.projects, ctx());
ROUTES.push(route => route === "review-projects" ? { kind: "review-projects", title: OL("review.projectsTitle", "Projects to review"), sub: OL("review.projectsSub", "Each project comes back on its own review interval."), noQuickAdd: true } : null);
NAV_EXTRA.push({ group: "extras", route: "review-projects", label: OL("review.projectsNav", "Project review"), icon: "review", count: () => reviewProjectsDue().length || "" });
/** A row of the Review projects page: colour, name, open count, interval, next review (overdue marked) and Mark reviewed. */
function reviewProjRow(p, c) {
  const due = Engine.reviewDueDate(p, c); const e = Engine.reviewInterval(p, S.settings); const open = all().filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference").length;
  return `<div class="row ol-rp" data-proj="${esc(p.id)}"><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin-top:6px"></span><div class="row-main"><div class="row-title"><button type="button" class="ol-pname" data-act="nav" data-route="project-${esc(p.id)}">${esc(p.name)}</button></div>
    <div class="row-meta"><span class="${due <= c.today ? "m-over" : ""}">${ic("review")}${esc(due <= c.today ? OL("review.dueSince", "Due {when}", { when: fmtDate(due) }) : OL("review.next", "Review {when}", { when: fmtDate(due) }))}</span><span>${esc(everyLabel(e))}</span>${p.status !== "active" ? `<span>${esc(p.status === "waiting" ? OL("review.onHold", "On hold") : OL("review.someday", "Someday"))}</span>` : ""}<span>${esc(OL("review.open", "{count} open", { count: open }))}</span></div></div>
    <button type="button" class="btn sm" data-act="ol-reviewed" data-id="${esc(p.id)}">${ic("check")}${esc(OL("review.mark", "Mark reviewed"))}</button></div>`;
}
BODY["review-projects"] = () => {
  const c = ctx(); const due = reviewProjectsDue();
  const soon = Object.values(S.projects).filter(p => !p.deletedAt && ["active", "waiting", "someday"].includes(p.status || "active") && !due.includes(p)).sort((a, b) => Engine.reviewDueDate(a, c).localeCompare(Engine.reviewDueDate(b, c)));
  let h = due.length ? `<div class="list">${due.map(p => reviewProjRow(p, c)).join("")}</div>` : emptyHTML("review", OL("review.none", "No projects due for review"), OL("review.noneText", "Projects come back here on their review interval. Set it in each project's settings."));
  if (soon.length) h += `<div class="group"><div class="group-h">${esc(OL("review.comingUp", "Coming up"))}<span class="n">${soon.length}</span></div><div class="list">${soon.map(p => reviewProjRow(p, c)).join("")}</div></div>`;
  return h;
};
AFTER.push(meta => { // Weekly Review → Projects step: review status + Mark reviewed on each project card
  if (meta.kind !== "review") return;
  const c = ctx(); const cards = $$("#viewBody .fl-card[data-proj]"); if (!cards.length) return;
  let nDue = 0;
  cards.forEach(card => {
    const p = S.projects[card.dataset.proj]; if (!p || card.querySelector(".ol-rv")) return;
    const due = Engine.reviewDueDate(p, c); const isDue = due <= c.today; if (isDue) nDue++;
    const div = document.createElement("div"); div.className = "fl-inline ol-rv";
    div.innerHTML = `<span class="${isDue ? "fl-flag" : "muted"}">${ic("review")}${esc(isDue ? OL("review.due", "Review due") : OL("review.next", "Review {when}", { when: fmtDate(due) }))} · ${esc(everyLabel(Engine.reviewInterval(p, S.settings)))}</span><button type="button" class="btn sm" data-act="ol-reviewed" data-id="${esc(p.id)}">${ic("check")}${esc(OL("review.mark", "Mark reviewed"))}</button>`;
    card.appendChild(div);
  });
  if (nDue && !$("#viewBody .ol-rv-note")) { const n = document.createElement("p"); n.className = "muted ol-rv-note"; n.innerHTML = `${esc(OL("review.dueCount", "{count} of these projects are due for review.", { count: nDue }))} <button type="button" class="btn sm" data-act="nav" data-route="review-projects">${esc(OL("review.openList", "Open the review list"))}</button>`; cards[0].before(n); }
});

/* ---------- repeat controls: pause / resume / detach / skip ---------- */
const liveSuccessor = t => all().some(x => isOpen(x) && (x.relations || []).some(r => r.kind === "copiedfrom" && r.taskId === t.id));
/** Pause (on) or resume a repeating task's series, logging the change with Undo; resuming a finished paused series makes its next occurrence. */
function pauseSeries(id, on) {
  const t = S.tasks[id]; if (!t || !t.recurrence) return;
  const before = clone(t.recurrence);
  if (!on && isDoneStatus(t) && t.recurrence.paused && !liveSuccessor(t)) return resumeSeries(id);
  const r = Object.assign({}, t.recurrence); if (on) r.paused = true; else delete r.paused;
  updateTask(id, { recurrence: r });
  toast(on ? OL("repeat.paused", "Repeat paused. Completing this task won't add the next one.") : OL("repeat.resumed", "Repeat resumed"), () => { if (S.tasks[id]) updateTask(id, { recurrence: before }); });
}
/** Resume a paused series whose last instance is done: create the next occurrence from today (no backfill). */
function resumeSeries(id) {
  const t = S.tasks[id]; if (!t || !t.recurrence) return;
  const before = clone(t);
  const nx = Engine.resumeNext(t, { now: new Date(), newId });
  const r = Object.assign({}, t.recurrence); delete r.paused; t.recurrence = r; saveTask(t);
  if (!nx) { toast(OL("repeat.resumedEnded", "Repeat resumed, but the series has ended."), () => olReset(t, before)); return; }
  placeInBuckets(nx, "new"); const p = S.projects[nx.projectId]; if (p) { nx.num = p.nextNum || 1; p.nextNum = nx.num + 1; saveProject(p); }
  nx.recurrence = Object.assign({}, nx.recurrence); delete nx.recurrence.paused;
  saveTask(nx); relateTasks(nx.id, t.id, "copiedfrom"); remindersChanged(nx);
  const when = nx.due || nx.start || nx.reviewAt;
  toast(when ? OL("repeat.resumedNext", "Repeat resumed. Next one {when}.", { when: fmtWhen(when).toLowerCase() }) : OL("repeat.resumed", "Repeat resumed"), () => { if (S.tasks[nx.id]) purgeTask(nx.id); olReset(t, before); });
}
/** Detach this occurrence from its series (Engine.detachOccurrence): it becomes a one-off and the series continues in a new task, with Undo. → the new series task or null */
function detachOccurrenceAction(id) {
  const t = S.tasks[id]; if (!t || !t.recurrence) return null;
  const before = clone(t);
  const r = Engine.detachOccurrence(t, { now: new Date(), newId }); if (!r) return null;
  Object.assign(t, r.task); logActivity(t, "recurrence", before.recurrence, null); saveTask(t);
  const nx = r.next;
  if (nx) { placeInBuckets(nx, "new"); const p = S.projects[nx.projectId]; if (p) { nx.num = p.nextNum || 1; p.nextNum = nx.num + 1; saveProject(p); } saveTask(nx); relateTasks(nx.id, t.id, "copiedfrom"); remindersChanged(nx); }
  remindersChanged(t);
  const when = nx && (nx.due || nx.start || nx.reviewAt);
  toast(nx ? (when ? OL("repeat.detachedNext", "Now a one-off task. The series continues {when}.", { when: fmtWhen(when).toLowerCase() }) : OL("repeat.detached", "Now a one-off task. The series continues.")) : OL("repeat.detachedLast", "Now a one-off task. That was the last occurrence."),
    () => { if (nx && S.tasks[nx.id]) purgeTask(nx.id); olReset(t, before); remindersChanged(t); });
  return nx;
}
/** The drawer's repeat controls: paused chip, Skip, Pause / Resume and Detach this occurrence; Resume only for a finished paused series. */
function repeatControlsHTML(t) {
  const r = t.recurrence; if (!r) return "";
  if (!isOpen(t)) return r.paused && !liveSuccessor(t) ? `<button class="btn sm" data-act="ol-pause" data-v="0">${ic("play")}${esc(OL("repeat.resume", "Resume repeat"))}</button>` : "";
  return `${r.paused ? `<span class="chip warnchip">${ic("pause")}${esc(OL("repeat.pausedChip", "Paused"))}</span>` : ""}<button class="btn sm" data-act="ol-pause" data-v="${r.paused ? 0 : 1}">${ic(r.paused ? "play" : "pause")}${esc(r.paused ? OL("repeat.resume", "Resume repeat") : OL("repeat.pause", "Pause repeat"))}</button><button class="btn sm" data-act="ol-detach" title="${esc(OL("repeat.detachHint", "Keep this one as a normal task and move the series to its next date"))}">${esc(OL("repeat.detach", "Detach this occurrence"))}</button>`;
}
ACT["ol-pause"] = (el, e, c) => { e.stopPropagation(); pauseSeries(S.openId, c.v === "1"); if (typeof renderDrawer === "function" && S.openId) renderDrawer(); };
ACT["ol-detach"] = (el, e) => { e.stopPropagation(); detachOccurrenceAction(S.openId); if (typeof renderDrawer === "function" && S.openId) renderDrawer(); };
ROW_META.push(t => (t.recurrence && t.recurrence.paused && isOpen(t) ? `<span title="${esc(OL("repeat.pausedHint", "Repeat paused"))}">${ic("pause")}${esc(OL("repeat.pausedChip", "Paused"))}</span>` : ""));

/* ---------- row context menu extras (js/tasks/interact.js hook) ---------- */
/* TASK_MENU: {html(task, mb) → html, run(cm, v, ids) → true when it handled cm}. The items follow the subtask / repeat
   ones in push order; an action is offered to the entries last pushed first, then to the subtask / repeat actions. */
const TASK_MENU = [];
/** The task menu's extra items: the outline items, then each TASK_MENU entry's HTML (a failing entry is skipped). */
function taskMenuExtrasHTML(t, mb) { return TASK_MENU.reduce((h, e) => { try { return h + (e.html(t, mb) || ""); } catch (x) { console.error(x); return h; } }, olMenuHTML(t, mb)); }
/** Run a task menu choice: TASK_MENU entries last pushed first (true = handled), then the outline items. */
function runTaskMenuExtra(cm, v, ids) {
  for (let i = TASK_MENU.length - 1; i >= 0; i--) { let r; try { r = TASK_MENU[i].run(cm, v, ids); } catch (x) { console.error(x); return true; } if (r) return true; }
  return olMenuRun(cm, v, ids);
}
/** The outline items of the task menu: make subtask, outdent, skip occurrence, pause / resume, detach. */
function olMenuHTML(t, mb) {
  if (t.deletedAt) return "";
  let h = "<hr>" + mb("ol-indent", esc(OL("sub.indent", "Make subtask of previous")), "arrowr");
  if (Engine.parentOf(t, S.tasks)) h += mb("ol-outdent", esc(OL("sub.outdent", "Outdent")), "back");
  const r = t.recurrence;
  if (r && isOpen(t)) {
    if (r.strategy !== "fluid") h += mb("ol-skip", esc(OL("repeat.skip", "Skip this occurrence")), "arrowr");
    h += mb("ol-pause", esc(r.paused ? OL("repeat.resume", "Resume repeat") : OL("repeat.pause", "Pause repeat")), r.paused ? "play" : "pause", `data-v="${r.paused ? 0 : 1}"`);
    h += mb("ol-detach", esc(OL("repeat.detach", "Detach this occurrence")), "copy");
  } else if (r && r.paused && !liveSuccessor(t)) h += mb("ol-pause", esc(OL("repeat.resume", "Resume repeat")), "play", `data-v="0"`);
  return h;
}
/** Run an outline task menu choice (indent, outdent, skip, pause, detach) on the first selected task. → whether it was one */
function olMenuRun(cm, v, ids) {
  const id = ids[0];
  if (cm === "ol-indent") { indentTask(id); return true; }
  if (cm === "ol-outdent") { outdentTask(id); return true; }
  if (cm === "ol-skip") { skipOccurrence(id); return true; }
  if (cm === "ol-pause") { pauseSeries(id, v === "1"); return true; }
  if (cm === "ol-detach") { detachOccurrenceAction(id); return true; }
  return false;
}

/* ---------- settings ---------- */
SETTINGS_SECTIONS.push({
  id: "outline", title: () => OL("settings.outline", "Subtasks & reviews"),
  html: () => { const st = S.settings; const def = Engine.reviewInterval({}, st);
    return `<label class="switch"><input type="checkbox" data-act-change="ol-set" data-k="autoCompleteParent" ${st.autoCompleteParent ? "checked" : ""}><span>${esc(OL("settings.autoParent", "Complete a parent task when its last open subtask is completed"))}</span></label>
      <label class="switch"><input type="checkbox" data-act-change="ol-hide-done" ${hideDoneSub() ? "checked" : ""}><span>${esc(OL("settings.hideDoneSub", "Hide done subtasks in lists (this device)"))}</span></label>
      <label class="lbl">${esc(OL("settings.reviewEvery", "Default project review interval"))}<span class="hstack ol-every"><input class="ctl" type="number" min="1" max="365" value="${def.n}" data-act-change="ol-set-every" data-k="n" aria-label="${esc(OL("review.everyN.aria", "Review interval"))}" style="flex:0 0 72px;min-width:0"><select class="ctl" data-act-change="ol-set-every" data-k="unit" aria-label="${esc(OL("review.unit", "Unit"))}">${["day", "week", "month"].map(u => `<option value="${u}" ${def.unit === u ? "selected" : ""}>${esc(UNIT_L[u][1])}</option>`).join("")}</select></span></label>`; },
});
ACT["ol-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); };
ACT["ol-hide-done"] = el => { lpSet("hideDoneSub", el.checked ? true : null); headKey = null; scheduleRender(); };
ACT["ol-set-every"] = el => { const e = Engine.reviewInterval({}, S.settings); if (el.dataset.k === "n") e.n = Math.max(1, Math.min(365, parseInt(el.value, 10) || 1)); else e.unit = el.value; S.settings.reviewEvery = e; saveSettings(); };

addStyle(`
  .row[data-depth]{margin-left:calc(var(--depth) * 22px)}
  .sub-twist{flex:0 0 18px;width:18px;height:22px;padding:0;border:0;background:none;color:var(--muted);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;align-self:flex-start;margin-top:1px;border-radius:4px}
  .sub-twist:hover{color:var(--fg);background:var(--surface-2)}
  .sub-twist .i{width:14px;height:14px;transition:transform .15s}
  .sub-twist.open .i{transform:rotate(90deg)}
  .sub-twist-sp{flex:0 0 18px}
  .sub-crumb{color:var(--muted);font-weight:400}
  .ol-held{opacity:.6;text-decoration:line-through}
  .ol-hold.on{background:var(--accent-soft);color:var(--accent-ink);border-color:var(--accent)}
  .ol-toast button+button{margin-left:4px}
  .ol-rv{align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px}
  .ol-rp{align-items:center}
  .ol-pname{border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--fg);cursor:pointer;text-align:left}
  .ol-every{gap:6px;flex-wrap:wrap}
`);
