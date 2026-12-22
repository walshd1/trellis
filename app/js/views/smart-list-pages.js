/* The pages and dialogs of the tt features (js/views/smart-lists.js and the files after it): the Planned, Tomorrow, All and Countdowns pages,
 * the habit month calendar (tt-hcal / tt-hmon / tt-hday), focus-record notes, the focus statistics range, Reschedule all overdue,
 * the natural-language date field, promoting a checklist step, and print / e-mail a list.
 * Loads lazily (lazy, loaded by js/views/smart-lists.js Lazy.group("ttpages")), not at start-up: when the browser is
 * idle, or on first use (its Lazy.act / Lazy.body stubs). Uses TTX._h (the helpers those start-up files share).
 * Tests: test/todo-tt.smoke.js, test/fixes-data.smoke.js, test/startup-split.test.js, test/html-tag.smoke.js (HT-31: the markup is
 * the same as before the html tag). */
"use strict";
(() => {
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic); // an icon, kept as markup in an html template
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
    if (s.who) f.assignee = s.who; if (s.due) f.due = s.due; // a step's own assignee and due date (js/plane/step-details.js)
    const nt = createTask(f, { implicitStatus: false });
    t.steps = t.steps.filter(x => x.id !== s.id); saveTask(t);
    toast(TT("promoted", "“{title}” is now a task", { title: f.title.slice(0, 40) }), () => { purgeTask(nt.id); const p = S.tasks[t.id]; if (p) { p.steps = prev; saveTask(p); } if (typeof renderDrawer === "function") renderDrawer(); });
    if (typeof renderDrawer === "function") renderDrawer(); scheduleRender();
  };
  BODY["tt-countdowns"] = () => {
    const T = today(); const list = cds().map(c => Object.assign({ c }, cdNext(c, T))).sort((a, b) => (a.days < 0) - (b.days < 0) || Math.abs(a.days) - Math.abs(b.days));
    const form = html`<form class="card tt-cd-form" data-form="tt-cd-add"><label class="lbl">${TT("cdName", "Name")}<input class="ctl" name="title" required maxlength="120" placeholder="${TT("cdNamePh", "Trip to Lisbon")}"></label><label class="lbl">${TT("cdDate", "Date")}<input class="ctl" type="date" name="date" required></label><label class="switch"><input type="checkbox" name="yearly"><span>${TT("cdYearly", "Every year (birthdays, anniversaries)")}</span></label><button class="btn primary">${icH("plus")}${TT("cdAdd", "Add countdown")}</button></form>`;
    const cards = list.map(({ c, date, days }) => html`<div class="card tt-cd ${days < 0 ? "past" : days === 0 ? "now" : ""}" data-cd="${c.id}"><div class="tt-cd-n mono">${days === 0 ? "0" : Math.abs(days)}</div><div class="tt-cd-t"><b>${c.title}</b><span class="muted">${fmtPlural(cdLabel(days), Math.abs(days))} · ${parseYmd(date).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}${c.yearly ? " · " + TT("cdEveryYear", "every year") : ""}</span></div><button type="button" class="icon-btn sm" data-act="tt-cd-del" data-v="${c.id}" aria-label="${TT("cdDelete", "Delete countdown")}" title="${TT("cdDelete", "Delete countdown")}">${icH("trash")}</button></div>`);
    return "" + form + (cards.length ? html`<div class="tt-cds">${cards}</div>` : emptyHTML("hourglass", esc(TT("cdEmpty", "No countdowns yet")), esc(TT("cdEmptyText", "Add a date above to count the days to it, or since it."))));
  };
  ACT["form:tt-cd-add"] = f => {
    const title = f.title.value.trim(), date = f.date.value; if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    cds().push({ id: newId(), title: title.slice(0, 120), date, yearly: f.yearly.checked, createdAt: Date.now() }); saveSettings(); scheduleRender();
  };
  ACT["tt-cd-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.innerHTML = String(html`<span style="font-size:12px;color:var(--p1)">${TT("cdConfirm", "Delete?")}</span>`); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("trash"); } }, 3000); return; } setSetting("countdowns", cds().filter(x => x.id !== c.v)); scheduleRender(); };
  /** A habit's month calendar: days done / missed / not scheduled, month navigation and the month's stats (done, rate, streaks). */
  function habitCalHTML(c) {
    const T = hToday(); const month = S.ui.ttHMonth && S.ui.ttHMonth.id === c.id ? S.ui.ttHMonth.m : T.slice(0, 7);
    const st = habitStats(c, month, T); const y = +month.slice(0, 4), mo = +month.slice(5, 7) - 1; const ws = weekStart();
    const first = new Date(y, mo, 1), n = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() - ws + 7) % 7;
    const wd = Array.from({ length: 7 }, (_, i) => parseYmd(addDays("2026-11-15", (i + ws) % 7)).toLocaleDateString(undefined, { weekday: "short" }));
    let g = "" + html`${wd.map(x => html`<span class="tt-hwd">${x}</span>`)}` + "<span></span>".repeat(lead);
    for (let day = 1; day <= n; day++) {
      const k = ymd(new Date(y, mo, day)), v = (c.countOnDay || {})[k] || 0, met = hMet(c, k), fut = k > T, sch = hSched(c, k);
      const val = c.type === "stopwatch" ? (v ? Math.round(v / 60) + "m" : "") : v ? String(v) : "";
      g += html`<button type="button" class="tt-hd ${met ? "met" : v ? "part" : ""} ${k === T ? "today" : ""} ${sch ? "" : "off"}" data-act="tt-hday" data-v="${c.id}|${k}" ${fut ? "disabled" : ""} aria-pressed="${met}" aria-label="${parseYmd(k).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}: ${met ? TT("hDone", "done") : TT("hNotDone", "not done")}"><b>${day}</b><small>${val}</small></button>`;
    }
    const tile = (n2, l) => html`<div class="tt-tile"><b class="mono">${String(n2)}</b><span class="muted">${l}</span></div>`;
    return String(html`<h2>${c.title}</h2><p class="sub">${TT("hCalSub", "Tap a past day to check it in or clear it.")}</p>
      <div class="tt-tiles">${tile(st.rate + "%", TT("hRate", "This month"))}${tile(st.met + "/" + st.sched, TT("hMetDays", "Days met"))}${tile(st.current, TT("hCurrent", "Current streak"))}${tile(st.best, TT("hBest", "Best streak"))}${tile(st.total, TT("hTotal", "Total check-ins"))}</div>
      <div class="tt-hnav"><button type="button" class="icon-btn" data-act="tt-hmon" data-v="${c.id}|-1" aria-label="${TT("prevMonth", "Previous month")}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button><b>${first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b><button type="button" class="icon-btn" data-act="tt-hmon" data-v="${c.id}|1" aria-label="${TT("nextMonth", "Next month")}" ${month >= T.slice(0, 7) ? "disabled" : ""}>${icH("arrowr")}</button></div>
      <div class="tt-hcal" role="grid">${raw(g)}</div><div class="row-btns"><button class="btn primary" data-act="close-modal">${TT("close", "Close")}</button></div>`);
  }
  ACT["tt-hcal"] = (el, e, c) => { const h = hById(c.v); if (!h) return; S.ui.ttHMonth = { id: h.id, m: hToday().slice(0, 7) }; openModal(habitCalHTML(h)); };
  ACT["tt-hmon"] = el => { const [id, dv] = el.dataset.v.split("|"); const h = hById(id); if (!h) return; const cur = S.ui.ttHMonth && S.ui.ttHMonth.id === id ? S.ui.ttHMonth.m : hToday().slice(0, 7); S.ui.ttHMonth = { id, m: addMonths(cur + "-01", +dv).slice(0, 7) }; openModal(habitCalHTML(h)); };
  ACT["tt-hday"] = el => {
    const [id, d] = el.dataset.v.split("|"); const h = hById(id); if (!h || d > hToday()) return;
    h.countOnDay = Object.assign({}, h.countOnDay); if (hMet(h, d)) delete h.countOnDay[d]; else h.countOnDay[d] = hNeed(h);
    saveSettings(); openModal(habitCalHTML(h));
  };
  ACT["tt-fs-range"] = (el, e, c) => { S.ui.ttFsRange = c.v; scheduleRender(); };
  ACT["tt-fnote"] = (el, e, c) => { const x = recAt(c.v); if (!x) return; openModal(String(html`<h2>${TT("fsNoteTitle", "Note on this focus session")}</h2><p class="sub">${shortDate(x.d)} · ${fmtMin(x.r.minutes || 0)}</p><form class="stack" data-form="tt-fnote" data-v="${c.v}"><textarea class="ctl" name="note" rows="3" maxlength="1000" placeholder="${TT("fsNotePh", "What did you get done?")}">${x.r.note || ""}</textarea><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${TT("cancel", "Cancel")}</button><button class="btn primary">${TT("fsSaveNote", "Save note")}</button></div></form>`)); };
  ACT["form:tt-fnote"] = f => { const x = recAt(f.dataset.v); if (!x) return; const m = S.settings.metrics[x.d] = Object.assign({}, S.settings.metrics[x.d]); m.focusSessions = m.focusSessions.slice(); const v = f.note.value.trim(); m.focusSessions[x.i] = Object.assign({}, x.r); if (v) m.focusSessions[x.i].note = v.slice(0, 1000); else delete m.focusSessions[x.i].note; saveSettings(); closeModal(); scheduleRender(); };
  ACT["tt-resched"] = () => {
    const n = overdueTasks().length; if (!n) return; const T = today();
    openModal(String(html`<h2>${TT("reschedTitle", "Reschedule {count} overdue tasks", { count: n })}</h2><p class="sub">${TT("reschedSub", "Each task keeps its time of day.")}</p><div class="choice-grid">${[[T, TT("bToday", "Today")], [addDays(T, 1), TT("bTomorrow", "Tomorrow")], [addDays(T, 7), TT("nextWeek", "Next week")]].map(([d, l]) => html`<button class="choice" data-act="tt-resched-go" data-v="${d}"><b>${l}</b><span class="muted">${shortDate(d)}</span></button>`)}</div><form class="hstack" data-form="tt-resched"><input class="ctl" type="date" name="d" required aria-label="${TT("pickDate", "Pick a date")}"><button class="btn primary">${TT("reschedBtn", "Reschedule")}</button></form><div class="row-btns"><button class="btn" data-act="close-modal">${TT("cancel", "Cancel")}</button></div>`));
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
// The styles of this file's markup, loaded with it (start-up CSS in js/tasks/countdowns.js, js/tasks/habit-calendar.js until 2026-12).
addStyle(`
  .tt-cd-form{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:14px}
  .tt-cds{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
  .tt-cd{display:flex;align-items:center;gap:12px}
  .tt-cd-n{font-size:28px;font-weight:700;min-width:56px;text-align:center;color:var(--accent)}
  .tt-cd.now .tt-cd-n{color:var(--ok)}
  .tt-cd-t{display:flex;flex-direction:column;flex:1;min-width:0}
  .tt-cd-t b{overflow:hidden;text-overflow:ellipsis}
  .tt-hnav{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}
  .tt-hwd{font-size:11px;color:var(--muted);text-align:center}
  .tt-hd{border:1px solid var(--line);background:var(--surface);color:var(--fg);border-radius:8px;padding:4px 0;display:flex;flex-direction:column;align-items:center;font:inherit;cursor:pointer;min-width:0}
  .tt-hd small{font-size:10px;color:var(--muted);min-height:12px}
  .tt-hd.met{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
  .tt-hd.met small{color:var(--accent-ink)}
  .tt-hd.part{background:var(--accent-soft)}
  .tt-hd.today{outline:2px solid var(--accent);outline-offset:1px}
  .tt-hd:disabled{opacity:.35;cursor:default}
`);
