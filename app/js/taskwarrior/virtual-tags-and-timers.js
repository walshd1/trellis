/* Taskwarrior round-2 follow-up (docs/benchmarks/FULL-TASKWARRIOR.md "Round-2 fixes"; prefix tw2, strings tw2.*).
 * Clean-room from task(1), taskrc(5) and Timewarrior's documented behaviour; no Taskwarrior code was read or copied.
 *   - Virtual-tag names are not tags (row 68, bug 10): quick add warns and leaves +OVERDUE out (js/core/parse.js); the tag
 *     editors call TW2.refuseTag, which says why.
 *   - Colour rules follow the theme (bug 7): the row tints are recomputed (TWK.apply) as soon as the app theme
 *     (html[data-theme]) or the system colour scheme changes, without waiting for a render.
 *   - Several timers (rows 9, 134, 200, 201): next to the main timer (S.settings.tracking, js/tasks/time-tracking.js) any number of
 *     extra timers run in S.settings.twTimers = [{id, taskId | null, since, note, tags}]: "Track alongside" on a task, or
 *     a timer without a task. Stopping one adds its time to the task's days (task.tsd, as the main timer does) and an
 *     interval {s, e} to task.intervals (newest last, at most 100); a timer without a task goes to S.settings.twTimeLog
 *     (at most 300). Every start / stop of the main timer also leaves an interval on its task. +ACTIVE, the urgency term
 *     and the "being timed" colour rule count every running timer. The Active timers page lists them, with today's
 *     intervals; the task drawer lists the task's intervals.
 *   - limit:N / limit:page (row 53): the search list and saved filters show the first N rows (after sorting) with
 *     "Show more" (js/core/parse.js Filter.limitOf takes the term out of the filter).
 *   - +TEMPLATE / +INSTANCE / +ORPHAN (rows 65, 67): js/core/parse.js; ORPHAN asks TW2.filterCtx().isOrphan here.
 *   - Statistics and Properties report pages (rows 144, 145): timers-and-stats-ui.js, loaded on first use.
 *   - Per-report context opt-out (row 151): a saved filter with ignoreContext shows every task while a filter context
 *     (contexts.js) is active; the toggle sits in the saved filter's header.
 *   - Bulk confirmation (row 106): Settings → Taskwarrior → "Ask before changing more than N tasks at once"
 *     (S.settings.twBulkConfirm = N, off by default; Taskwarrior's rc.bulk is 3). Bulk status, project, tag, context,
 *     date, priority and other bulk-bar changes and Done ask first; Undo stays.
 * API: TW2 = {refuseTag(name), timers(), startTimer(taskId | null, o), stopTimer(id), isActive(taskId), filterCtx(),
 *   isOrphan(task), intervalsOf(task), confirmBulk(n, run) (round 3: the one bulk gate), needsConfirm(n), limitRows(), load()}. Tests: test/taskwarrior-r2.smoke.js
 *   TW2S-xx, test/taskwarrior-r2.test.js TW2-xx. */
"use strict";
globalThis.TW2 = (() => {
  if (!globalThis.document) return {};
  const L2 = TwR2Lib;
  const T = (k, fb, v) => LX("tw2." + k, fb, v);
  const H = { };

  /* ---------------------------------------------------------------- virtual-tag names are not tags */
  function refuseTag(raw) {
    const n = String(raw == null ? "" : raw).trim().replace(/^[#+]/, "");
    if (!Filter.virtualTags.includes(n)) return false;
    toast(T("vtag", "+{name} is a virtual tag; it is computed, not set.", { name: n }));
    return true;
  }

  /* ---------------------------------------------------------------- colour rules follow the theme */
  const darkMq = matchMedia("(prefers-color-scheme: dark)");
  let themeKey = null;
  const themeNow = () => (document.documentElement.dataset.theme || "") + "|" + (darkMq.matches ? 1 : 0);
  function onTheme() { const k = themeNow(); if (k === themeKey) return; themeKey = k; try { if (TWK.apply) TWK.apply(); } catch (e) { console.error(e); } }
  new MutationObserver(onTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
  if (darkMq.addEventListener) darkMq.addEventListener("change", onTheme);

  /* ---------------------------------------------------------------- several timers, timers without a task, intervals */
  const timers = () => (Array.isArray(S.settings.twTimers) ? S.settings.twTimers : []).filter(x => x && x.id && x.since);
  const timeLog = () => (Array.isArray(S.settings.twTimeLog) ? S.settings.twTimeLog : []).filter(x => x && x.e > x.s);
  const mainId = () => (S.settings.tracking && S.settings.tracking.taskId) || null;
  const isActive = id => !!id && (mainId() === id || timers().some(x => x.taskId === id));
  const asTimer = fn => Store.withOrigin("timer", fn); // timer bookkeeping is not an undo step (as the main timer's ticks)
  function addIv(t, s, e, kind) { if (!t || t.deletedAt || !(e > s)) return; t.intervals = L2.addInterval(t.intervals, kind ? { s, e, k: kind } : { s, e }); }
  function startTimer(taskId, o = {}) {
    const t = taskId ? S.tasks[taskId] : null; if (taskId && (!t || t.deletedAt)) return null;
    if (taskId && isActive(taskId)) return null;
    const x = { id: "tm" + newId(), taskId: taskId || null, since: Date.now(), note: String(o.note || "").slice(0, 200), tags: (o.tags || []).map(String).slice(0, 10) };
    S.settings.twTimers = timers().concat([x]); saveSettings();
    if (!o.silent) toast(t ? T("startedAlong", "Also tracking “{title}”", { title: String(t.title || "").slice(0, 40) }) : T("startedFree", "Timer started"));
    scheduleRender(); return x;
  }
  function stopTimer(id, o = {}) {
    const x = timers().find(y => y.id === id); if (!x) return null; const now = Date.now();
    asTimer(() => {
      S.settings.twTimers = timers().filter(y => y.id !== id);
      const t = x.taskId ? S.tasks[x.taskId] : null;
      if (t && !t.deletedAt) { L2.splitByDay(x.since, now, sondMin()).forEach(p => spAddSec(t, p.day, p.sec)); addIv(t, x.since, now, "alongside"); saveTask(t); }
      // round 3 (bug 7): a task trashed while its timer ran: the entry keeps the task id and names it; restoring the
      // task gives it the time back (the interceptor below)
      else S.settings.twTimeLog = timeLog().concat([Object.assign({ id: x.id, s: x.since, e: now, note: x.note || (t ? String(t.title || "").slice(0, 200) : ""), tags: x.tags || [] }, t ? { taskId: t.id } : {})]).slice(-300);
      saveSettings();
    });
    if (!o.silent) toast(T("stopped", "Stopped after {d}", { d: SP.fmtHM(Math.round((now - x.since) / 1000)) }));
    scheduleRender(); return x;
  }
  /* round 3 (bug 7): a restored task takes back the time logged while it was in the Trash. The time goes onto the record
     as it is written back (an interceptor: the task has it as soon as restoreTask returns); the log entries go only once
     the restore is committed (red team R12-06: a later interceptor, a plug-in before-hook or roleGuard, may refuse it, and
     the time then stays in the log). */
  const claimed = new Map(); // task id → the log entry ids put on the record being written
  Store.intercept((op, origins) => {
    if (op.coll !== "tasks" || op.kind !== "put" || !op.rec || op.rec.deletedAt || claimed.has(op.id) || origins.some(o => o === "remote" || o === "sync" || o === "load")) return;
    const mine = timeLog().filter(x => x.taskId === op.id); if (!mine.length) return;
    let was = null; try { was = JSON.parse(Store.committed("tasks", op.id) || "null"); } catch (e) { was = null; }
    if (!was || !was.deletedAt) return; // only on the way back from the Trash
    const t = op.rec; mine.forEach(x => { L2.splitByDay(x.s, x.e, sondMin()).forEach(p => spAddSec(t, p.day, p.sec)); t.intervals = L2.addInterval(t.intervals, { s: x.s, e: x.e, k: "alongside" }); });
    claimed.set(op.id, mine.map(x => x.id));
    setTimeout(() => { claimed.delete(op.id); }, 0); // a refused write: nothing committed, the log keeps the time
  }, Store.PRIO.INTERCEPT + 3);
  Store.on("change", cs => {
    for (const op of cs.ops) {
      if (op.coll !== "tasks" || !claimed.has(op.id) || op.kind !== "put" || !op.rec || op.rec.deletedAt) continue;
      const ids = new Set(claimed.get(op.id)); claimed.delete(op.id); const tid = op.id;
      setTimeout(() => { asTimer(() => { S.settings.twTimeLog = timeLog().filter(x => !(x.taskId === tid && ids.has(x.id))); saveSettings(); }); }, 0);
    }
  }, Store.PRIO.OBSERVE);
  /* the main timer: an interval for each start / stop, and an extra timer on the same task gives way to it */
  let lastMain = null;
  Store.on("change", cs => {
    if (!cs.ops.some(o => o.coll === "settings")) return;
    const tr = S.settings.tracking; const key = tr && tr.taskId ? tr.taskId + "@" + tr.since : null;
    const prev = lastMain; if ((prev ? prev.key : null) === key) return;
    lastMain = key ? { key, taskId: tr.taskId, since: tr.since } : null;
    if (["remote", "sync", "load", "restore"].includes(cs.origin)) return;
    const now = Date.now();
    setTimeout(() => asTimer(() => {
      if (prev) { const t = S.tasks[prev.taskId]; if (t && !t.deletedAt) { addIv(t, prev.since, now); saveTask(t); } }
      if (key) { const dup = timers().find(x => x.taskId === tr.taskId); if (dup) stopTimer(dup.id, { silent: true }); }
    }), 0);
  }, Store.PRIO.OBSERVE);
  whenReady(() => { const tr = S.settings.tracking; lastMain = tr && tr.taskId ? { key: tr.taskId + "@" + tr.since, taskId: tr.taskId, since: tr.since } : null; themeKey = themeNow(); });
  /** Intervals of a task, newest first, with the running ones (e: null). */
  function intervalsOf(t) {
    const out = (Array.isArray(t.intervals) ? t.intervals : []).filter(x => x && x.e > x.s).map(x => ({ s: x.s, e: x.e, k: x.k || "" }));
    const tr = S.settings.tracking; if (tr && tr.taskId === t.id && tr.since) out.push({ s: tr.since, e: null, k: "" });
    timers().filter(x => x.taskId === t.id).forEach(x => out.push({ s: x.since, e: null, k: "alongside" }));
    return out.sort((a, b) => b.s - a.s);
  }

  /* ---------------------------------------------------------------- filters: several active tasks, +ORPHAN */
  function isOrphan(t) {
    if (!t || !t.cf || typeof t.cf !== "object") return false;
    const known = new Set(TWP.globals().map(f => f.id)); const p = S.projects[t.projectId];
    if (p && AFDB.fieldsOf) AFDB.fieldsOf(p).forEach(f => { if (!(TWP.formerGlobal && TWP.formerGlobal(f.id))) known.add(f.id); }); // round 3 (bug 9): a deleted global property's copy is not a project property
    return Object.keys(t.cf).some(k => !known.has(k) && !(t.cf[k] == null || t.cf[k] === "" || (Array.isArray(t.cf[k]) && !t.cf[k].length)));
  }
  const filterCtx = () => ({ activeIds: timers().map(x => x.taskId).filter(Boolean), isOrphan });

  /* ---------------------------------------------------------------- limit:N on the search list and saved filters */
  const more = {};
  function queryOfRoute() {
    const r = String(S.route || "");
    if (S.search) return S.search;
    const m = /^filter-(.+)$/.exec(r); if (!m) return "";
    const f = (S.settings.filters || []).find(x => x.id === m[1]); return f ? f.query || "" : "";
  }
  /* round 3 (bug 1): the rows past the limit are taken out of the list, not hidden, so select-all (Ctrl+A, "Select all"),
     shift-click ranges, j / k, copy and every bulk action see only the rows the limit shows; limit:0 is ignored (the
     filter reports it) */
  function limitRows() {
    const body = document.getElementById("viewBody"); if (!body) return;
    body.querySelectorAll(".tw2-more").forEach(x => x.remove());
    const lim = Filter.limitOf(queryOfRoute()).limit; if (lim == null || lim === 0) return;
    const rows = [...body.querySelectorAll(".row[data-id]")];
    const per = lim === "page" ? Math.max(5, Math.floor((window.innerHeight - 160) / 40)) : Math.max(1, lim);
    const shown = per + (more[S.route] || 0);
    if (rows.length <= shown) return;
    const gone = rows.slice(shown); const groups = new Set();
    gone.forEach(el => { const g = el.closest(".group"); if (g) groups.add(g); el.remove(); });
    groups.forEach(g => { if (!g.querySelector(".row[data-id]")) g.remove(); });
    if (S.kb >= shown) S.kb = shown - 1;
    const b = document.createElement("button"); b.type = "button"; b.className = "btn sm tw2-more"; b.dataset.act = "tw2-more"; b.dataset.n = String(per);
    b.textContent = T("showMore", "Show more (hidden by limit: {left})", { left: gone.length });
    rows[shown - 1].after(b);
  }
  ACT["tw2-more"] = el => { more[S.route] = (more[S.route] || 0) + (+el.dataset.n || 25); renderBody(); };
  AFTER.push(limitRows);

  /* ---------------------------------------------------------------- per-report context opt-out (saved filters) */
  const curFilter = () => { const m = /^filter-(.+)$/.exec(String(S.route || "")); return m ? (S.settings.filters || []).find(x => x.id === m[1]) || null : null; };
  let lifted = false;
  const holdContext = () => { const f = curFilter(); return !!(f && f.ignoreContext); }; // read by contexts.js apply()
  function contextGate() {
    const f = curFilter(); const want = holdContext();
    if (want !== lifted) { lifted = want; if (TWC.apply) TWC.apply(); scheduleRender(); }
    const acts = document.querySelector(".pj-actions"); if (!f || !acts || !(TWC.list && TWC.list().length)) return;
    if (acts.querySelector(".tw2-ctx")) return;
    acts.insertAdjacentHTML("afterbegin", `<button type="button" class="btn sm tw2-ctx" data-act="tw2-ctx" aria-pressed="${f.ignoreContext ? "true" : "false"}" title="${esc(T("ctxTip", "Show every task here, whatever filter context is active"))}">${ic("filter")}${esc(T("ctxIgnore", "Ignore context"))}</button>`);
  }
  ACT["tw2-ctx"] = () => { const f = curFilter(); if (!f) return; S.settings.filters = (S.settings.filters || []).map(x => { if (x.id !== f.id) return x; const y = Object.assign({}, x); if (y.ignoreContext) delete y.ignoreContext; else y.ignoreContext = true; return y; }); saveSettings(); document.querySelectorAll(".tw2-ctx").forEach(x => x.remove()); scheduleRender(); };
  AFTER.push(contextGate);

  /* ---------------------------------------------------------------- bulk confirmation */
  /* Round 3 (bug 2): one gate for every change to several tasks at once. confirmBulk(n, run) is the only place that asks;
     every multi-task entry point calls it: the whole bulk bar (one capture listener: every action in #bulkbar except the
     ones that change nothing), the right-click / row menu (js/tasks/interact.js runMenu and its New project form, and the
     Mindwtr New project form, js/views/view-options.js), dragging several selected rows (js/tasks/interact.js drop) and Quick Move
     on a selection (js/tasks/task-menu.js). While a confirmed change runs, nested calls do not ask again. */
  const bulkMax = () => { const n = +S.settings.twBulkConfirm; return n > 0 ? Math.floor(n) : 0; };
  let gateOpen = false;
  const needsConfirm = n => { const max = bulkMax(); return !!max && n > max && !gateOpen; };
  const runOpen = run => { const was = gateOpen; gateOpen = true; try { run(); } finally { gateOpen = was; } };
  function confirmBulk(n, run) {
    if (!needsConfirm(n)) { run(); return true; }
    const max = bulkMax();
    openModal(`<form data-form="tw2-bulk" class="stack"><h2>${esc(T("bulkTitle", "Selected tasks: {count}. Change them all?", { count: n }))}</h2><p>${esc(T("bulkBody", "You chose to confirm bulk changes above this number of tasks: {max}. You can undo the change afterwards.", { max }))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(T("bulkGo", "Change all"))}</button></div></form>`);
    pendingBulk = { run };
    return false;
  }
  let pendingBulk = null;
  ACT["form:tw2-bulk"] = () => { const p = pendingBulk; pendingBulk = null; closeModal(); if (p) runOpen(p.run); scheduleRender(); };
  /* the bulk bar: every action asks, except the ones that change no task */
  const SAFE = new Set(["bulk-clear", "bulk-export", "trash-bulk-restore", "trash-bulk-purge", "w9u-sel-all", "w9u-select", "pick", "close-modal"]);
  const bulkTarget = (el, act) => !!el && !!el.closest("#bulkbar") && !!act && !SAFE.has(act);
  window.addEventListener("change", e => {
    const el = e.target && e.target.closest && e.target.closest("[data-act-change]");
    if (!el || !bulkTarget(el, el.dataset.actChange) || !el.value) return;
    const n = S.sel ? S.sel.size : 0; if (!needsConfirm(n)) return;
    e.stopImmediatePropagation(); const v = el.value; const fn = ACT[el.dataset.actChange];
    confirmBulk(n, () => { el.value = v; if (fn) fn(el, e, { id: el.dataset.id, v: el.dataset.v, task: null }); scheduleRender(); });
    el.value = "";
  }, true);
  window.addEventListener("click", e => {
    const el = e.target && e.target.closest && e.target.closest("[data-act]");
    if (!el || !bulkTarget(el, el.dataset.act) || (el.tagName === "SELECT")) return;
    const n = S.sel ? S.sel.size : 0; if (!needsConfirm(n)) return;
    e.stopImmediatePropagation(); e.preventDefault(); const fn = ACT[el.dataset.act];
    confirmBulk(n, () => { if (fn) fn(el, e, { id: el.dataset.id, v: el.dataset.v, task: null }); });
  }, true);
  ACT["tw2-set"] = el => { const v = Math.max(0, Math.min(1000, Math.floor(+el.value) || 0)); S.settings.twBulkConfirm = el.type === "checkbox" ? (el.checked ? 3 : null) : v || null; saveSettings(); refreshSettings(); };
  SETTINGS_SECTIONS.push({ id: "tw2", title: () => T("setTitle", "Bulk changes"), html: () => {
    const n = bulkMax();
    return `<label class="switch"><input type="checkbox" data-act-change="tw2-set" ${n ? "checked" : ""}><span>${esc(T("bulkSet", "Ask before changing more than this many tasks at once"))}</span></label>
      <label class="lbl">${esc(T("bulkN", "Number of tasks"))}<input class="ctl sm" type="number" min="1" max="1000" data-act-change="tw2-set" value="${n || 3}" ${n ? "" : "disabled"}></label>
      <div class="sub">${esc(T("bulkSub", "Every change to more tasks than this asks first: the bulk bar, the right-click menu, dragging a selection and Quick Move. Taskwarrior asks above 3."))}</div>`;
  } });

  /* ---------------------------------------------------------------- the drawer: intervals, track alongside */
  const clock = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const day = ms => fmtDate(ymd(new Date(ms)));
  H.ivLine = iv => `<li><span class="mono">${esc(day(iv.s))} ${clock(iv.s)}–${iv.e ? clock(iv.e) : esc(LX("ox.plgRunning", "running"))}</span> <span class="muted">${esc(SP.fmtHM(Math.round(((iv.e || Date.now()) - iv.s) / 1000)))}${iv.k === "alongside" ? " · " + esc(T("alongside", "alongside")) : ""}</span></li>`;
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    const ivs = intervalsOf(t); const other = mainId() && mainId() !== t.id && !timers().some(x => x.taskId === t.id);
    const own = timers().find(x => x.taskId === t.id);
    if (!ivs.length && !other && !own) return "";
    const btn = own ? `<button type="button" class="btn sm" data-act="tw2-stop" data-v="${esc(own.id)}">${ic("pause")}${esc(T("stopAlong", "Stop the extra timer"))}</button>`
      : other ? `<button type="button" class="btn sm" data-act="tw2-along" data-id="${esc(t.id)}">${ic("play")}${esc(T("along", "Track alongside"))}</button>` : "";
    return `<div class="tw2-iv"><div class="section-t">${esc(T("ivTitle", "Time intervals"))}</div>${btn}${ivs.length ? `<ul class="tw2-ivl">${ivs.slice(0, 10).map(H.ivLine).join("")}</ul>` : ""}</div>`;
  });
  ACT["tw2-along"] = el => { startTimer(el.dataset.id); renderDrawer(); };
  ACT["tw2-stop"] = el => { stopTimer(el.dataset.v); renderDrawer(); };

  /* ---------------------------------------------------------------- pages (drawn by timers-and-stats-ui.js, loaded on first use) */
  let P = null;
  const UI = () => globalThis.TW2UI || null;
  const load = () => P || (P = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/taskwarrior/timers-and-stats-ui.js"; s.async = true; s.onload = () => (UI() ? res(UI()) : rej(new Error("tw-r2-ui"))); s.onerror = () => { P = null; rej(new Error("tw-r2-ui")); }; document.head.appendChild(s); }));
  const loading = () => { load().then(() => renderBody(), () => toast(LX("om.loadFail", "That part of Trellis didn't load. Try again."))); return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`; };
  const PAGES = { twactive: ["active", () => T("activeTitle", "Active timers"), () => T("activeSub", "Every running timer, timers without a task, and today's time intervals."), "clock"],
    twstats: ["stats", () => T("statsTitle", "Statistics"), () => T("statsSub", "Counts, averages and activity across all your tasks."), "chart"],
    twudas: ["udas", () => T("udasTitle", "Properties report"), () => T("udasSub", "Each property, where it is defined and how many tasks use it, and values whose property is gone."), "list"] };
  Object.entries(PAGES).forEach(([route, [kind, title, sub, icon]]) => {
    ROUTES.push(r => (r === route ? { kind: "tw2-" + kind, get title() { return title(); }, get sub() { return sub(); }, noQuickAdd: true } : null));
    BODY["tw2-" + kind] = m => (UI() ? UI()[kind](m) : loading());
    NAV_EXTRA.push({ group: "extras", route, get label() { return title(); }, icon, count: () => (route === "twactive" ? String(timers().length + (mainId() ? 1 : 0) || "") : "") });
  });
  ACT.tw2 = (el, e) => { const u = UI(); if (u) u.act(el, e); else load().then(x => x.act(el, e)); };
  ACT["form:tw2-free"] = (f, e) => { const u = UI(); if (u) u.form(f, e); };

  /* ---------------------------------------------------------------- user shortcuts 1–9 (row 194; shortcuts.js on first use) */
  let UP = null;
  const USC = () => globalThis.TW4U || null;
  const uLoad = () => UP || (UP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/taskwarrior/shortcuts.js"; s.async = true; s.onload = () => (USC() ? res(USC()) : rej(new Error("tw-shortcuts"))); s.onerror = () => { UP = null; rej(new Error("tw-shortcuts")); }; document.head.appendChild(s); }));
  const uReg = () => { const l = (S.settings.userShortcuts || {}).slots; if (USC() || !Array.isArray(l) || !window.UX) return; UX.addKeyActions(l.map(x => ["usc." + x.n, "User shortcut " + x.n, () => { uLoad().then(u => u.runSlot(x.n)); }, () => LX("tw4.u.keyLabel", "User shortcut {n}: {name}", { n: x.n, name: x.name || "" })]), {}); };
  uReg(); AFTER.push(uReg);
  SETTINGS_SECTIONS.push({ id: "tw4-usc", title: () => LX("tw4.u.title", "User shortcuts"), html: () => (USC() ? USC().html() : (uLoad().then(() => window.refreshSettings && refreshSettings()), "")) });
  SETTINGS_CATEGORY_OF["tw4-usc"] = "keyboard";
  ACT.tw4u = el => { uLoad().then(u => u.act(el)); };

  return Object.assign(H, { refuseTag, timers, timeLog, startTimer, stopTimer, isActive, filterCtx, isOrphan, intervalsOf, confirmBulk, needsConfirm, limitRows, load, mainId, holdContext, uLoad });
})();
