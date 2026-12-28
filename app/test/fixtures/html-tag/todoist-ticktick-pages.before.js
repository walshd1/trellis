/* Fixture for app/test/html-tag.smoke.js (HT-31): js/tasks/todoist-ticktick-pages.js exactly as it was before its markup
 * moved to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and
 * requires the same markup. Never loaded by the app. The original header follows. */
/* Todoist / TickTick pages and dialogs of js/tasks/todoist-ticktick-extras.js: the Planned, Tomorrow, All and Countdowns pages,
 * the habit month calendar (tt-hcal / tt-hmon / tt-hday), focus-record notes, the focus statistics range, Reschedule all overdue,
 * the natural-language date field, promoting a checklist step, and print / e-mail a list.
 * Loads lazily (lazy, loaded by js/tasks/todoist-ticktick-extras.js Lazy.group("ttpages")), not at start-up: when the browser is
 * idle, or on first use (its Lazy.act / Lazy.body stubs). Uses TTX._h (the closure helpers of todoist-ticktick-extras.js).
 * Tests: test/todo-tt.smoke.js, test/fixes-data.smoke.js, test/startup-split.test.js. */
"use strict";
(() => {
  const { TT, W, openUrl, weekStart, shortDate, openTasks, plannedBuckets, tomorrowTasks, cds, cdNext, cdLabel, fmtPlural, hNeed, hMet, hSched, hToday, habitStats, hById, fmtMin, recAt, overdueTasks, reschedField, listText } = TTX._h;
  BODY["tt-planned"] = () => {
    const T = today(), b = plannedBuckets(T);
    const labels = [["earlier", TT("bEarlier", "Earlier"), "overdue"], ["today", TT("bToday", "Today"), ""], ["tomorrow", TT("bTomorrow", "Tomorrow"), ""], ["week", TT("bWeek", "This week"), ""], ["later", TT("bLater", "Later"), ""]];
    const h = labels.map(([k, l, cls]) => groupHTML(esc(l), b[k], { key: "ttpl-" + k, cls: "tt-b-" + k + (cls ? " " + cls : ""), rowOpts: { showStatus: true } })).join("");
    return (h || emptyHTML("cal", esc(TT("plannedEmpty", "Nothing planned")), esc(TT("plannedEmptyText", "Tasks with a due or planned date show here, grouped from overdue to later.")))) + onboarding();
  };
  BODY["tt-tomorrow"] = () => {
    const ts = tomorrowTasks(); const open = ts.filter(isOpen).sort(byDefault), done = ts.filter(t => !isOpen(t));
    return (open.length ? listHTML(open, { showStatus: true }) : emptyHTML("upcoming", esc(TT("tomorrowEmpty", "Nothing for tomorrow yet")), esc(TT("tomorrowEmptyText", "Tasks due, planned or starting tomorrow show here.")))) + doneToggle("tt-tomorrow", done);
  };
  BODY["tt-all"] = () => {
    const ts = openTasks(); if (!ts.length) return emptyHTML("list", esc(TT("allEmpty", "No open tasks")), esc(TT("allEmptyText", "Everything is done. Add a task above.")));
    const groups = new Map(); groups.set("", []);
    ts.forEach(t => { const k = t.projectId && S.projects[t.projectId] && !S.projects[t.projectId].deletedAt ? t.projectId : ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    const keys = [...groups.keys()].sort((a, c) => (a === "" ? -1 : c === "" ? 1 : S.projects[a].name.localeCompare(S.projects[c].name)));
    const done = areaFiltered(all()).filter(t => !isOpen(t) && t.status !== "reference" && !t.deletedAt);
    return keys.map(k => groupHTML(k ? `${ic("folder")} ${esc(S.projects[k].name)}` : `${ic("inbox")} ${esc(TT("allNoList", "No project"))}`, groups.get(k).sort(byDefault), { key: "ttall-" + (k || "none"), rowOpts: { noProject: !!k, showStatus: true } })).join("") + doneToggle("tt-all", done);
  };
  ACT["step-promote"] = (el, e, c) => {
    const t = S.openId && S.tasks[S.openId]; if (!t) return; const s = (t.steps || []).find(x => x.id === c.v); if (!s) return;
    const prev = clone(t.steps);
    const f = { title: s.text || TT("untitled", "Untitled"), projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, status: s.done ? "done" : t.status === "inbox" ? "inbox" : "next", contexts: (t.contexts || []).slice(), tags: (t.tags || []).slice() };
    if (s.done) f.completedAt = Date.now();
    const nt = createTask(f, { implicitStatus: false });
    t.steps = t.steps.filter(x => x.id !== s.id); saveTask(t);
    toast(TT("promoted", "“{title}” is now a task", { title: f.title.slice(0, 40) }), () => { purgeTask(nt.id); const p = S.tasks[t.id]; if (p) { p.steps = prev; saveTask(p); } if (typeof renderDrawer === "function") renderDrawer(); });
    if (typeof renderDrawer === "function") renderDrawer(); scheduleRender();
  };
  BODY["tt-countdowns"] = () => {
    const T = today(); const list = cds().map(c => Object.assign({ c }, cdNext(c, T))).sort((a, b) => (a.days < 0) - (b.days < 0) || Math.abs(a.days) - Math.abs(b.days));
    const form = `<form class="card tt-cd-form" data-form="tt-cd-add"><label class="lbl">${esc(TT("cdName", "Name"))}<input class="ctl" name="title" required maxlength="120" placeholder="${esc(TT("cdNamePh", "Trip to Lisbon"))}"></label><label class="lbl">${esc(TT("cdDate", "Date"))}<input class="ctl" type="date" name="date" required></label><label class="switch"><input type="checkbox" name="yearly"><span>${esc(TT("cdYearly", "Every year (birthdays, anniversaries)"))}</span></label><button class="btn primary">${ic("plus")}${esc(TT("cdAdd", "Add countdown"))}</button></form>`;
    const cards = list.map(({ c, date, days }) => `<div class="card tt-cd ${days < 0 ? "past" : days === 0 ? "now" : ""}" data-cd="${esc(c.id)}"><div class="tt-cd-n mono">${days === 0 ? "0" : Math.abs(days)}</div><div class="tt-cd-t"><b>${esc(c.title)}</b><span class="muted">${esc(fmtPlural(cdLabel(days), Math.abs(days)))} · ${esc(parseYmd(date).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" }))}${c.yearly ? " · " + esc(TT("cdEveryYear", "every year")) : ""}</span></div><button type="button" class="icon-btn sm" data-act="tt-cd-del" data-v="${esc(c.id)}" aria-label="${esc(TT("cdDelete", "Delete countdown"))}" title="${esc(TT("cdDelete", "Delete countdown"))}">${ic("trash")}</button></div>`).join("");
    return form + (cards ? `<div class="tt-cds">${cards}</div>` : emptyHTML("hourglass", esc(TT("cdEmpty", "No countdowns yet")), esc(TT("cdEmptyText", "Add a date above to count the days to it, or since it."))));
  };
  ACT["form:tt-cd-add"] = f => {
    const title = f.title.value.trim(), date = f.date.value; if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    cds().push({ id: newId(), title: title.slice(0, 120), date, yearly: f.yearly.checked, createdAt: Date.now() }); saveSettings(); scheduleRender();
  };
  ACT["tt-cd-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.innerHTML = `<span style="font-size:12px;color:var(--p1)">${esc(TT("cdConfirm", "Delete?"))}</span>`; setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("trash"); } }, 3000); return; } setSetting("countdowns", cds().filter(x => x.id !== c.v)); scheduleRender(); };
  /** A habit's month calendar: days done / missed / not scheduled, month navigation and the month's stats (done, rate, streaks). */
  function habitCalHTML(c) {
    const T = hToday(); const month = S.ui.ttHMonth && S.ui.ttHMonth.id === c.id ? S.ui.ttHMonth.m : T.slice(0, 7);
    const st = habitStats(c, month, T); const y = +month.slice(0, 4), mo = +month.slice(5, 7) - 1; const ws = weekStart();
    const first = new Date(y, mo, 1), n = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() - ws + 7) % 7;
    const wd = Array.from({ length: 7 }, (_, i) => parseYmd(addDays("2026-11-15", (i + ws) % 7)).toLocaleDateString(undefined, { weekday: "short" }));
    let g = wd.map(x => `<span class="tt-hwd">${esc(x)}</span>`).join("") + "<span></span>".repeat(lead);
    for (let day = 1; day <= n; day++) {
      const k = ymd(new Date(y, mo, day)), v = (c.countOnDay || {})[k] || 0, met = hMet(c, k), fut = k > T, sch = hSched(c, k);
      const val = c.type === "stopwatch" ? (v ? Math.round(v / 60) + "m" : "") : v ? String(v) : "";
      g += `<button type="button" class="tt-hd ${met ? "met" : v ? "part" : ""} ${k === T ? "today" : ""} ${sch ? "" : "off"}" data-act="tt-hday" data-v="${esc(c.id)}|${k}" ${fut ? "disabled" : ""} aria-pressed="${met}" aria-label="${esc(parseYmd(k).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}: ${met ? esc(TT("hDone", "done")) : esc(TT("hNotDone", "not done"))}"><b>${day}</b><small>${esc(val)}</small></button>`;
    }
    const tile = (n2, l) => `<div class="tt-tile"><b class="mono">${esc(String(n2))}</b><span class="muted">${esc(l)}</span></div>`;
    return `<h2>${esc(c.title)}</h2><p class="sub">${esc(TT("hCalSub", "Tap a past day to check it in or clear it."))}</p>
      <div class="tt-tiles">${tile(st.rate + "%", TT("hRate", "This month"))}${tile(st.met + "/" + st.sched, TT("hMetDays", "Days met"))}${tile(st.current, TT("hCurrent", "Current streak"))}${tile(st.best, TT("hBest", "Best streak"))}${tile(st.total, TT("hTotal", "Total check-ins"))}</div>
      <div class="tt-hnav"><button type="button" class="icon-btn" data-act="tt-hmon" data-v="${esc(c.id)}|-1" aria-label="${esc(TT("prevMonth", "Previous month"))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button><b>${esc(first.toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</b><button type="button" class="icon-btn" data-act="tt-hmon" data-v="${esc(c.id)}|1" aria-label="${esc(TT("nextMonth", "Next month"))}" ${month >= T.slice(0, 7) ? "disabled" : ""}>${ic("arrowr")}</button></div>
      <div class="tt-hcal" role="grid">${g}</div><div class="row-btns"><button class="btn primary" data-act="close-modal">${esc(TT("close", "Close"))}</button></div>`;
  }
  ACT["tt-hcal"] = (el, e, c) => { const h = hById(c.v); if (!h) return; S.ui.ttHMonth = { id: h.id, m: hToday().slice(0, 7) }; openModal(habitCalHTML(h)); };
  ACT["tt-hmon"] = el => { const [id, dv] = el.dataset.v.split("|"); const h = hById(id); if (!h) return; const cur = S.ui.ttHMonth && S.ui.ttHMonth.id === id ? S.ui.ttHMonth.m : hToday().slice(0, 7); S.ui.ttHMonth = { id, m: addMonths(cur + "-01", +dv).slice(0, 7) }; openModal(habitCalHTML(h)); };
  ACT["tt-hday"] = el => {
    const [id, d] = el.dataset.v.split("|"); const h = hById(id); if (!h || d > hToday()) return;
    h.countOnDay = Object.assign({}, h.countOnDay); if (hMet(h, d)) delete h.countOnDay[d]; else h.countOnDay[d] = hNeed(h);
    saveSettings(); openModal(habitCalHTML(h));
  };
  ACT["tt-fs-range"] = (el, e, c) => { S.ui.ttFsRange = c.v; scheduleRender(); };
  ACT["tt-fnote"] = (el, e, c) => { const x = recAt(c.v); if (!x) return; openModal(`<h2>${esc(TT("fsNoteTitle", "Note on this focus session"))}</h2><p class="sub">${esc(shortDate(x.d))} · ${esc(fmtMin(x.r.minutes || 0))}</p><form class="stack" data-form="tt-fnote" data-v="${esc(c.v)}"><textarea class="ctl" name="note" rows="3" maxlength="1000" placeholder="${esc(TT("fsNotePh", "What did you get done?"))}">${esc(x.r.note || "")}</textarea><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(TT("cancel", "Cancel"))}</button><button class="btn primary">${esc(TT("fsSaveNote", "Save note"))}</button></div></form>`); };
  ACT["form:tt-fnote"] = f => { const x = recAt(f.dataset.v); if (!x) return; const m = S.settings.metrics[x.d] = Object.assign({}, S.settings.metrics[x.d]); m.focusSessions = m.focusSessions.slice(); const v = f.note.value.trim(); m.focusSessions[x.i] = Object.assign({}, x.r); if (v) m.focusSessions[x.i].note = v.slice(0, 1000); else delete m.focusSessions[x.i].note; saveSettings(); closeModal(); scheduleRender(); };
  ACT["tt-resched"] = () => {
    const n = overdueTasks().length; if (!n) return; const T = today();
    openModal(`<h2>${esc(TT("reschedTitle", "Reschedule {count} overdue tasks", { count: n }))}</h2><p class="sub">${esc(TT("reschedSub", "Each task keeps its time of day."))}</p><div class="choice-grid">${[[T, TT("bToday", "Today")], [addDays(T, 1), TT("bTomorrow", "Tomorrow")], [addDays(T, 7), TT("nextWeek", "Next week")]].map(([d, l]) => `<button class="choice" data-act="tt-resched-go" data-v="${d}"><b>${esc(l)}</b><span class="muted">${esc(shortDate(d))}</span></button>`).join("")}</div><form class="hstack" data-form="tt-resched"><input class="ctl" type="date" name="d" required aria-label="${esc(TT("pickDate", "Pick a date"))}"><button class="btn primary">${esc(TT("reschedBtn", "Reschedule"))}</button></form><div class="row-btns"><button class="btn" data-act="close-modal">${esc(TT("cancel", "Cancel"))}</button></div>`);
  };
  /** Move every overdue task to day d (the field that made it overdue, keeping its time), close the dialog and toast with Undo. */
  function reschedTo(d) {
    const ts = overdueTasks(); if (!ts.length || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const before = ts.map(t => { const f = reschedField(t); return [t.id, f, t[f]]; });
    before.forEach(([id, f, v]) => updateTask(id, { [f]: d + String(v).slice(10) }));
    closeModal(); toast(TT("reschedDone", "Moved {count} tasks to {when}", { count: ts.length, when: fmtDate(d).toLowerCase() }), () => before.forEach(([id, f, v]) => updateTask(id, { [f]: v })));
  }
  ACT["tt-resched-go"] = (el, e, c) => reschedTo(c.v);
  ACT["form:tt-resched"] = f => reschedTo(f.d.value);
  ACT["tt-nldate"] = (el, e, c) => {
    const t = S.tasks[c.id]; const txt = el.value.trim(); if (!t || !txt || typeof QuickAdd === "undefined") return;
    const v = QuickAdd.parseDate(txt, new Date(), { weekStart: calWeekStart(), dateFormat: S.settings.dateFormat });
    if (!v) { toast(TT("nlBad", "Couldn't read “{text}” as a date", { text: txt.slice(0, 40) })); return; }
    const sel = $(`[data-tt-nlfield="${c.id}"]`); const field = sel ? sel.value : "due";
    updateTask(t.id, { [field]: v }); el.value = "";
    toast(TT("nlSet", "Set to {when}", { when: fmtWhen(v) })); if (typeof renderDrawer === "function") renderDrawer();
  };
  ACT["tt-print"] = () => { W.printed++; document.body.classList.add("tt-printing"); try { if (!W.noNav) window.print(); } finally { setTimeout(() => document.body.classList.remove("tt-printing"), 500); } };
  ACT["tt-mail"] = () => { const { title, body } = listText(); openUrl(`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`); };
})();
