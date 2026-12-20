/* Fixture for app/test/html-tag.smoke.js (HT-83): js/tasks/time-tracking-ui.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Time tracking pages (Super Productivity): Finish day, the Worklog and its export, and Settings → Time tracking, breaks and
 * timers (prefix sp, strings spv.* and plain I7s). Split from js/tasks/time-tracking.js, which keeps the timers, tracked time,
 * the row play button, the drawer section, My Day, habits and boards, and the pure SP helpers Node requires.
 * Loads lazily (lazy, loaded by js/tasks/time-tracking.js Lazy.group("timetracking")), not at start-up: when the browser is idle
 * while Settings → Choose how Trellis works → Features → Worklog and Finish day (featTimeTracking, on by default) is on, and on
 * first use either way (a page, an action or the Settings section).
 * Uses SP._h (the block-scoped helpers of js/tasks/time-tracking.js); sets SP._h.settingsHTML (window.spSettingsHTML calls it).
 * ACT handlers: sp-fd-offer (the one-time unfinished-day warning offer, G3), sp-fd-tab, sp-fd-week, sp-fd-time, sp-fd-brk, sp-fd-met, sp-fd-reflect, sp-fd-remind, form:sp-fd-add, sp-fd-move, sp-fd-day, sp-fd-save,
 *   sp-wl-tog, sp-wl-edit, sp-wl-set, sp-wl-restore, sp-export, sp-ex, sp-ex-col, sp-ex-copy, sp-ex-dl, sp-set.
 * Registers: BODY "finish-day", BODY.worklog. Layer points: act:sp-fd-save, body:worklog (js/views/boards.js layers both).
 * Settings written: workDays, metrics (not in SYNC_KEYS), warnUnfinishedDay (the offer; device pref fdOfferShown), the sp / pomo / flowtime / workHours keys of the Settings section.
 * Tests: ui-sp.smoke.js, views-extra.smoke.js, extension-order.smoke.js (Lazy.load first), features.smoke.js. */
"use strict";
(() => {
  const { spDay, spTsd, spWorkDay, spMetrics, spAddSec, spCounterVal, spOwnSec, spSubIds, spParentId, spStop, spIsFriday, H } = SP._h;
/* ---------- Finish Day ---------- */
const spHM = ms => { if (!ms) return ""; const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function spDoneOn(t, d) { return t.completedAt && spDay(new Date(t.completedAt)) === d && isDoneStatus(t); }
/** A scrollable table with header cells head and the given row HTML. */
function spTable(rows, head) { return `<div class="sp-tw"><table class="sp-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`; }
/** n days of the week of day d, from its Monday ("YYYY-MM-DD"). */
function spWeekDays(d, n = 7) { const dt = parseYmd(d); const off = (dt.getDay() + 6) % 7; const mon = addDays(d, -off); return Array.from({ length: n }, (_, i) => addDays(mon, i)); }
BODY["finish-day"] = () => {
  const d = spDay(); const T = today(); const wd = spWorkDay(d); const met = spMetrics(d);
  const ts = Object.values(S.tasks).filter(t => !t.deletedAt);
  const worked = ts.filter(t => (spTsd(t)[d] || 0) > 0);
  const doneToday = ts.filter(t => spDoneOn(t, d));
  const plannedOpen = ts.filter(t => isOpen(t) && (VS(t, "myDay") === T || (t.due && dateOf(t.due) <= T)) && t.status !== "reference" && t.status !== "someday");
  const total = new Set(doneToday.concat(plannedOpen).map(t => t.id)).size;
  const sec = worked.reduce((a, t) => a + spTsd(t)[d], 0);
  const est = worked.reduce((a, t) => a + (t.estimate || 0) * 60, 0);
  const sessions = met.focusSessions || [];
  const counters = (S.settings.counters || []);
  const tab = S.ui.fdTab || "review";
  let h = `<div class="card sp-fd-head"><div class="sp-fd-grid">
    <div><div class="k">${esc(I7s("Work time"))}</div><div class="hstack"><input type="time" class="ctl sm" value="${spHM(wd.s)}" data-act-change="sp-fd-time" data-v="s" aria-label="${esc(I7s("Start of work"))}">–<input type="time" class="ctl sm" value="${spHM(wd.e)}" data-act-change="sp-fd-time" data-v="e" aria-label="${esc(I7s("End of work"))}"></div></div>
    <div><div class="k">${esc(I7s("Tasks done"))}</div><div class="v mono">${doneToday.length}<span class="muted"> / ${total}</span></div></div>
    <div><div class="k">${esc(I7s("Time worked"))}</div><div class="v mono">${H(sec)}<span class="muted"> / ${H(est)} est.</span></div></div>
    <div><div class="k">${esc(I7s("Breaks"))}</div><div class="hstack"><input type="number" min="0" class="ctl sm" style="width:64px" value="${wd.b || 0}" data-act-change="sp-fd-brk" data-v="b" aria-label="${esc(I7s("Number of breaks"))}"><span class="muted">×</span><input type="number" min="0" class="ctl sm" style="width:72px" value="${Math.round((wd.bt || 0) / 60)}" data-act-change="sp-fd-brk" data-v="bt" aria-label="Break minutes"><span class="muted">min</span></div></div>
    <div><div class="k">${esc(I7s("Focus sessions"))}</div><div class="v mono">${sessions.length}<span class="muted"> · ${sessions.reduce((a, s) => a + (s.minutes || 0), 0)} min</span></div></div>
    ${counters.length ? `<div><div class="k">${esc(I7s("Counters"))}</div><div class="sp-mini">${counters.map(c => `<span class="chip"><span class="sp-cdot" style="background:${esc(c.color || "var(--accent)")}"></span>${esc(c.title)}: ${esc(spCounterVal(c, d))}</span>`).join("")}</div></div>` : ""}
  </div></div>`;
  if (spFdOffer(d)) h += `<div class="card sp-fd-offer" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px" role="group" aria-label="${esc(LX("ws1.fdOfferQ", "Warn me before closing with the day unfinished?"))}"><span>${ic("bell")}${esc(LX("ws1.fdOfferQ", "Warn me before closing with the day unfinished?"))}</span><span class="hstack"><button class="btn sm primary" data-act="sp-fd-offer" data-v="on">${esc(LX("ws1.fdOfferOn", "Turn on"))}</button><button class="btn sm" data-act="sp-fd-offer" data-v="off">${esc(LX("ws1.fdOfferNo", "No thanks"))}</button></span></div>`;
  h += `<div class="tabbar" role="tablist">${[["review", I7s("Review tasks")], ["evaluate", I7s("Evaluate")], ["plan", spIsFriday() ? I7s("Plan next week") : I7s("Plan tomorrow")]].map(([k, l]) => `<button role="tab" class="${tab === k ? "on" : ""}" data-act="sp-fd-tab" data-v="${k}" aria-selected="${tab === k}">${l}</button>`).join("")}</div>`;
  if (tab === "review") {
    const due = ts.filter(t => t.due && dateOf(t.due) === T);
    const list = [...new Set(worked.concat(due, doneToday))];
    h += list.length ? spTable(list.map(t => `<tr><td><a href="#" data-act="open" data-id="${t.id}">${esc(t.title)}</a></td><td class="mono">${H(spTsd(t)[d] || 0)}</td><td class="mono">${t.estimate ? esc(fmtEst(t.estimate)) : "–"}</td><td>${isDoneStatus(t) ? "Done" : t.due && dateOf(t.due) === T ? I7s("Due today") : I7s("Worked on")}</td></tr>`), ["Task", "Today", "Estimate", "Status"]) : `<p class="muted">${esc(I7s("You didn't track time or finish tasks today yet."))}</p>`;
    const tags = {}; worked.forEach(t => (t.tags && t.tags.length ? t.tags : [I7s("(no tag)")]).forEach(g => { tags[g] = (tags[g] || 0) + spTsd(t)[d]; }));
    if (Object.keys(tags).length) h += `<div class="section-t">${esc(I7s("Time by tag"))}</div>` + spTable(Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([g, s]) => `<tr><td>${g === I7s("(no tag)") ? "<span class='muted'>No tag</span>" : "#" + esc(g)}</td><td class="mono">${H(s)}</td></tr>`), ["Tag", "Time"]);
    const wk = spWeekDays(d);
    h += `<div class="section-t">This week</div>` + spTable([`<tr>${wk.map(x => `<td class="mono ${x === d ? "sp-hl" : ""}">${H(ts.reduce((a, t) => a + (spTsd(t)[x] || 0), 0))}</td>`).join("")}</tr>`], wk.map(x => parseYmd(x).toLocaleDateString(undefined, { weekday: "short" })));
  } else if (tab === "evaluate") {
    h += `<div class="stack"><div><div class="lbl">${esc(I7s("How much impact did today have?"))}</div><div class="seg">${[1, 2, 3, 4].map(n => `<button class="${met.impact === n ? "on" : ""}" data-act="sp-fd-met" data-k="impact" data-v="${n}">${[I7s("Little"), I7s("Some"), I7s("Good"), I7s("Great")][n - 1]}</button>`).join("")}</div></div>
      <div><div class="lbl">${esc(I7s("Energy at the end of the day"))}</div><div class="seg">${[1, 2, 3].map(n => `<button class="${met.energy === n ? "on" : ""}" data-act="sp-fd-met" data-k="energy" data-v="${n}">${[I7s("Drained"), "OK", I7s("Energized")][n - 1]}</button>`).join("")}</div></div>
      <label class="lbl">Reflection<textarea class="notes" id="spReflect" data-act-change="sp-fd-reflect" placeholder="${esc(I7s("What went well? What would you change tomorrow?"))}">${esc(met.reflection || "")}</textarea></label>
      <div><button class="btn sm" data-act="sp-fd-remind">${ic("bell")}${esc(I7s("Remind me tomorrow"))}</button></div></div>`;
  } else {
    if (spIsFriday()) h += spWeekPlanHTML(d);
    else {
      const T1 = addDays(T, 1);
      const unfinished = ts.filter(t => isOpen(t) && t.status !== "reference" && (VS(t, "myDay") === T || (t.due && dateOf(t.due) === T)));
      h += `<form class="inline-add" data-form="sp-fd-add"><input class="ctl" name="t" placeholder="Add a task for tomorrow" aria-label="Add a task for tomorrow"></form>`;
      if (unfinished.length) h += `<button class="btn" data-act="sp-fd-move" style="margin:10px 0">${ic("next")}Move ${unfinished.length} unfinished task${unfinished.length > 1 ? "s" : ""} from today to tomorrow</button>`;
      const tom = ts.filter(t => isOpen(t) && ((t.due && dateOf(t.due) === T1) || VS(t, "myDay") === T1));
      h += groupHTML("Tomorrow", tom.sort(byDefault), { always: true, emptyText: "Nothing planned for tomorrow yet." });
    }
  }
  h += `<div class="row-btns" style="justify-content:flex-start;margin-top:18px"><button class="btn primary" data-act="sp-fd-save">${ic("check")}${esc(I7s("Save and go home"))}</button><button class="btn sm" data-act="sp-fd-week">${spIsFriday() ? I7s("Show day view") : I7s("Finish week view")}</button></div>`;
  return h;
};
/** Finish week's plan tab: this week's time and done count per weekday, and this week's unfinished tasks with a day picker for next week. */
function spWeekPlanHTML(d) {
  const ts = all(); const wk = spWeekDays(d, 5); const next = spWeekDays(addDays(wk[0], 7), 5);
  let h = `<div class="section-t">This week</div>` + spTable(wk.map(x => `<tr><td>${esc(parseYmd(x).toLocaleDateString(undefined, { weekday: "long" }))}</td><td class="mono">${H(Object.values(S.tasks).reduce((a, t) => a + (spTsd(t)[x] || 0), 0))}</td><td class="mono">${Object.values(S.tasks).filter(t => spDoneOn(t, x)).length}</td></tr>`), ["Day", I7s("Worked"), "Done"]);
  const open = ts.filter(t => isOpen(t) && t.status !== "reference" && t.status !== "someday" && ((VS(t, "myDay") && VS(t, "myDay") >= wk[0] && VS(t, "myDay") <= addDays(wk[0], 6)) || (t.due && dateOf(t.due) <= addDays(wk[0], 6))));
  h += `<div class="section-t">Plan next week</div><p class="muted" style="font-size:12px">${esc(I7s("Unfinished tasks from this week. Pick a day to move each one."))}</p>`;
  h += open.length ? `${rowsList(0, open.sort(byDefault), t => ({ actions: `<span class="seg sm sp-days">${next.map(x => `<button class="${t.due && dateOf(t.due) === x ? "on" : ""}" data-act="sp-fd-day" data-id="${t.id}" data-v="${x}">${esc(parseYmd(x).toLocaleDateString(undefined, { weekday: "short" }))}</button>`).join("")}</span>` }))}` : `<p class="muted">${esc(I7s("No unfinished tasks this week."))}</p>`;
  h += `<div class="sp-mini" style="margin-top:8px">${next.map(x => `<span class="chip">${esc(parseYmd(x).toLocaleDateString(undefined, { weekday: "short" }))}: ${ts.filter(t => isOpen(t) && t.due && dateOf(t.due) === x).length}</span>`).join("")}</div>`;
  return h;
}
/** Offer the unfinished-day warning (SuperProd SP-FD08, G3): once per device (lpGet fdOfferShown), while the day d is tracked and
 * unfinished and Choose how Trellis works → C72 (warnUnfinishedDay) was never set. */
function spFdOffer(d) { return S.settings.warnUnfinishedDay == null && !lpGet("fdOfferShown") && spDayOpen(d); }
ACT["sp-fd-offer"] = (el, e, c) => {
  const on = c.v === "on"; S.settings.warnUnfinishedDay = on; lpSet("fdOfferShown", true); saveSettings();
  toast(on ? LX("ws1.fdOfferDone", "You'll be asked before closing with the day unfinished. Change it in Settings → Choose how Trellis works.") : LX("ws1.fdOfferLater", "No warning. You can turn it on in Settings → Choose how Trellis works."));
  renderBody();
};
ACT["sp-fd-tab"] = (el, e, c) => { S.ui.fdTab = c.v; renderBody(); };
ACT["sp-fd-week"] = () => { S.ui.fdWeek = !spIsFriday(); invalidateHeader(); renderBody(); };
ACT["sp-fd-time"] = (el, e, c) => { const d = spDay(); const wd = spWorkDay(d); if (!el.value) { wd[c.v] = null; } else { const [h, m] = el.value.split(":").map(Number); const x = parseYmd(d); x.setHours(h, m, 0, 0); wd[c.v] = x.getTime(); } saveSettings(); };
ACT["sp-fd-brk"] = (el, e, c) => {
  const wd = spWorkDay(); const v = Math.max(0, Math.round(+el.value || 0));
  if (c.v === "bt") { wd.bt = v * 60; if (!wd.bt) wd.b = 0; else if ((wd.b || 0) < 1) wd.b = 1; }
  else { wd.b = v; if (!v) wd.bt = 0; }
  saveSettings(); renderBody();
};
ACT["sp-fd-met"] = el => { const m = spMetrics(); m[el.dataset.k] = m[el.dataset.k] === +el.dataset.v ? null : +el.dataset.v; saveSettings(); renderBody(); };
ACT["sp-fd-reflect"] = el => { spMetrics().reflection = el.value; saveSettings(); };
ACT["sp-fd-remind"] = () => {
  const txt = (($("#spReflect") || {}).value || spMetrics().reflection || "").trim();
  if (!txt) { toast("Write a reflection first."); return; }
  spMetrics().reflection = txt; saveSettings();
  const at = `${addDays(today(), 1)}T09:00`;
  createTask({ title: "Reflection: " + txt.split("\n")[0].slice(0, 60), notes: txt, status: "next", due: at, reminders: [{ id: newId(), type: "abs", at }] });
  toast("Added a reminder for tomorrow at 9:00");
};
ACT["form:sp-fd-add"] = f => { const v = f.t.value.trim(); if (!v) return; quickAdd(v, { due: addDays(today(), 1), status: "next" }); f.reset(); };
ACT["sp-fd-move"] = () => {
  const T = today(), T1 = addDays(T, 1);
  const list = all().filter(t => isOpen(t) && t.status !== "reference" && (VS(t, "myDay") === T || (t.due && dateOf(t.due) === T)));
  list.forEach(t => { const p = {}; if (VS(t, "myDay") === T) p.myDay = T1; if (t.due && dateOf(t.due) <= T) p.due = T1 + t.due.slice(10); if (!t.due) p.due = T1; updateTask(t.id, p); });
  toast(I7("t.Movedtasktotomorrow", "{count, plural, one {Moved # task to tomorrow} other {Moved # tasks to tomorrow}}", { count: list.length }));
};
ACT["sp-fd-day"] = (el, e, c) => { e.stopPropagation(); const t = c.task; updateTask(t.id, { due: c.v + (t.due ? t.due.slice(10) : ""), myDay: null }); };
ACT["sp-fd-save"] = () => {
  const d = spDay(); if (S.settings.tracking) spStop({ silent: true });
  const done = all().filter(t => t.status === "done" && spDoneOn(t, d));
  done.forEach(t => { t.status = "archived"; t.archivedAt = Date.now(); saveTask(t); });
  if (spFdOffer(d)) lpSet("fdOfferShown", true); // saved without answering: don't offer again
  spMetrics(d).finished = true; saveSettings();
  const el = document.createElement("div"); el.className = "toast";
  el.innerHTML = `<span>Day saved. Archived ${done.length} completed task${done.length === 1 ? "" : "s"}.</span><button>${esc(I7s("View in History"))}</button>`;
  el.querySelector("button").onclick = () => { S.ui.histTab = "archived"; go("history"); el.remove(); };
  $("#toasts").appendChild(el); setTimeout(() => el.remove(), 7000);
  S.ui.fdTab = "review"; go("focus");
};
actLayers("sp-fd-save");

/* ---------- Worklog ---------- */
BODY.worklog = () => {
  const ts = Object.values(S.tasks).filter(t => !t.deletedAt);
  const tree = SP.worklogTree(ts);
  if (!tree.length) return emptyHTML("clock", "No tracked time yet", "Start tracking on any task with its play button or the Y key. Time shows up here by day.");
  const open = S.ui.wlOpen || (S.ui.wlOpen = { [tree[0].key]: true, [tree[0].months[0].key]: true, [tree[0].months[0].key + "-w" + tree[0].months[0].weeks[0].key]: true });
  const det = (key, sum, body) => `<details class="sp-wl" ${open[key] ? "open" : ""}><summary data-act="sp-wl-tog" data-v="${esc(key)}">${sum}</summary>${open[key] ? body : ""}</details>`;
  const mName = k => parseYmd(k + "-01").toLocaleDateString(undefined, { month: "long", year: "numeric" });
  let h = "";
  tree.forEach(Y => {
    h += det(Y.key, `<b>${Y.key}</b><span class="mono">${H(Y.total)}</span>`, Y.months.map(M => det(M.key, `<span>${esc(mName(M.key))}</span><span class="mono">${H(M.total)}</span>`, M.weeks.map(W => det(M.key + "-w" + W.key, `<span>Week ${W.key}</span><span class="mono">${H(W.total)}</span>`, W.days.map(D => {
      const wd = (S.settings.workDays || {})[D.key];
      return `<div class="sp-wl-day"><div class="sp-wl-dh"><b>${esc(parseYmd(D.key).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }))}</b>${wd && wd.s ? `<span class="muted mono">${spHM(wd.s)}–${spHM(wd.e)}</span>` : ""}<span class="mono">${H(D.total)}</span></div>${D.entries.map(en => {
        const t = S.tasks[en.taskId]; const k = D.key + "|" + en.taskId; const editing = S.ui.wlEdit === k;
        return `<div class="sp-wl-e ${t && isDoneStatus(t) ? "is-done" : ""}"><a href="#" data-act="open" data-id="${t.id}">${esc(t.title)}</a>${t.status === "archived" ? `<button class="btn sm" data-act="sp-wl-restore" data-id="${t.id}">Restore</button>` : ""}${editing ? `<input class="ctl sm" style="width:90px" value="${esc(H(en.sec))}" data-act-change="sp-wl-set" data-id="${t.id}" data-v="${D.key}" aria-label="Time on ${D.key}" autofocus>` : `<button class="sp-wl-t mono" data-act="sp-wl-edit" data-v="${esc(k)}" title="${esc(I7s("Edit time"))}">${H(en.sec)}</button>`}</div>`;
      }).join("")}</div>`;
    }).join(""))).join(""))).join(""));
  });
  const pt = {}; ts.forEach(t => { const s = spOwnSec(t); if (s) { const p = S.projects[t.projectId]; const k = p ? p.name : "No project"; pt[k] = (pt[k] || 0) + s; } });
  if (Object.keys(pt).length > 1) h += `<div class="section-t">${esc(I7s("Time per project"))}</div>` + spTable(Object.entries(pt).sort((a, b) => b[1] - a[1]).map(([k, s]) => `<tr><td>${esc(k)}</td><td class="mono">${H(s)}</td></tr>`), ["Project", "Time"]);
  return h;
};
bodyLayers("worklog");
ACT["sp-wl-tog"] = (el, e, c) => { e.preventDefault(); S.ui.wlOpen[c.v] = !S.ui.wlOpen[c.v]; renderBody(); };
ACT["sp-wl-edit"] = (el, e, c) => { S.ui.wlEdit = c.v; renderBody(); const i = $("#viewBody .sp-wl-e input"); if (i) i.focus(); };
ACT["sp-wl-set"] = (el, e, c) => { const m = SP.parseDuration(el.value); if (m == null) { toast("Couldn't read that duration."); return; } spAddSec(c.task, c.v, m * 60 - (spTsd(c.task)[c.v] || 0)); S.ui.wlEdit = null; saveTask(c.task); };
ACT["sp-wl-restore"] = (el, e, c) => { e.stopPropagation(); const t = c.task; Object.assign(t, { status: "inbox", archivedAt: null, completedAt: null, cancelled: false, myDay: today() }); saveTask(t); toast("Restored to Inbox and added to My Day"); };

/* ---------- Worklog export ---------- */
function spExportData() {
  const ts = Object.values(S.tasks).filter(t => !t.deletedAt);
  return { tasks: ts.map(t => ({ id: t.id, title: t.title, notes: t.notes || "", projectId: t.projectId, project: (S.projects[t.projectId] || {}).name || "", tags: t.tags || [], estimateMin: t.estimate || 0, tsd: spTsd(t), parentId: spParentId(t), subIds: spSubIds(t) })), workDays: S.settings.workDays || {} };
}
/** The worklog export options in S.ui.spEx, created with the defaults for the last seven days (CSV) when missing. */
function spExportOpts() { if (!S.ui.spEx) { const T = today(); S.ui.spEx = Object.assign({}, SP.DEFAULT_EXPORT, { from: addDays(T, -6), to: T, fmt: "csv" }); } return S.ui.spEx; }
/** The worklog export for the current options: {text: CSV or plain text, n: row count}. */
function spExportOutput() { const o = spExportOpts(); const rows = SP.exportRows(spExportData(), o); const cells = SP.formatRows(rows, o); return { text: o.fmt === "csv" ? SP.toCSV(o.cols, cells) : SP.toText(o.cols, cells), n: rows.length }; }
/** The Export worklog dialog: range, project, grouping, rounding, separator, format, columns, the output and Copy / Download. */
function spExportHTML() {
  const o = spExportOpts(); const out = spExportOutput();
  const rnd = (k, l) => `<label class="lbl">${l}<select class="ctl sm" data-act-change="sp-ex" data-k="${k}">${[[0, I7s("No rounding")], [5, I7s("5 min")], [15, I7s("15 min")], [30, I7s("30 min")], [60, I7s("1 hour")]].map(([v, t]) => `<option value="${v}" ${+o[k] === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;
  return `<h2>${esc(I7s("Export worklog"))}</h2><p class="sub">${out.n} row${out.n === 1 ? "" : "s"}. Columns in the order you pick them.</p>
    <div class="sp-ex-grid"><label class="lbl">From<input type="date" class="ctl sm" value="${o.from || ""}" data-act-change="sp-ex" data-k="from"></label><label class="lbl">To<input type="date" class="ctl sm" value="${o.to || ""}" data-act-change="sp-ex" data-k="to"></label>
    <label class="lbl">Project<select class="ctl sm" data-act-change="sp-ex" data-k="projectId"><option value="">All projects</option>${Object.values(S.projects).filter(p => !p.deletedAt).map(p => `<option value="${p.id}" ${o.projectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label class="lbl">Group by<select class="ctl sm" data-act-change="sp-ex" data-k="groupBy">${[["DATE", "Date"], ["PARENT", "Parent task"], ["TASK", "Task"], ["WORKLOG", I7s("Worklog (no grouping)")]].map(([v, l]) => `<option value="${v}" ${o.groupBy === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    ${rnd("roundTime", I7s("Round time"))}${rnd("roundStart", I7s("Round start"))}${rnd("roundEnd", I7s("Round end"))}
    <label class="lbl">${esc(I7s("Separate tasks by"))}<input class="ctl sm" value="${esc(o.sep)}" data-act-change="sp-ex" data-k="sep"></label>
    <label class="lbl">${esc(I7s("Format"))}<select class="ctl sm" data-act-change="sp-ex" data-k="fmt"><option value="csv" ${o.fmt === "csv" ? "selected" : ""}>${esc(I7s("CSV (semicolon)"))}</option><option value="text" ${o.fmt === "text" ? "selected" : ""}>${esc(I7s("Plain text"))}</option></select></label></div>
    <div class="lbl" style="margin-top:8px">${esc(I7s("Columns"))}</div><div class="hstack" style="flex-wrap:wrap">${SP.COLS.map(c => `<button class="chip btnchip ${o.cols.includes(c) ? "on" : ""}" data-act="sp-ex-col" data-v="${c}">${c}${o.cols.includes(c) ? ` <span class="mono">${o.cols.indexOf(c) + 1}</span>` : ""}</button>`).join("")}</div>
    <textarea class="notes mono" id="spExOut" readonly style="min-height:140px;margin-top:10px;font-size:12px">${esc(out.text)}</textarea>
    <div class="row-btns"><button class="btn" data-act="close-modal">Close</button>${CAP.downloads ? `<button class="btn" data-act="sp-ex-dl">Download</button>` : ""}<button class="btn primary" data-act="sp-ex-copy">${ic("copy")}Copy</button></div>`;
}
ACT["sp-export"] = () => openModal(spExportHTML());
ACT["sp-ex"] = el => { const o = spExportOpts(); const k = el.dataset.k; o[k] = /^round/.test(k) ? +el.value : el.value || null; if (k === "sep" && !el.value) o.sep = " | "; openModal(spExportHTML()); };
ACT["sp-ex-col"] = (el, e, c) => { const o = spExportOpts(); o.cols = o.cols.includes(c.v) ? o.cols.filter(x => x !== c.v) : o.cols.concat([c.v]); if (!o.cols.length) o.cols = ["DATE"]; openModal(spExportHTML()); };
ACT["sp-ex-copy"] = () => { const txt = spExportOutput().text; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(txt)).then(() => toast("Worklog copied"), () => toast("Couldn't copy. Select the text and copy it yourself.")); };
ACT["sp-ex-dl"] = () => { const o = spExportOpts(); const txt = spExportOutput().text; Promise.resolve(CAP.downloads.save({ filename: `worklog-${o.from || "all"}-${o.to || today()}.${o.fmt === "csv" ? "csv" : "txt"}`, data: txt })).then(() => toast("Worklog saved"), () => toast("The worklog wasn't saved.")); };

  /* ---------- Settings → Time tracking, breaks and timers ---------- */
const spGet = k => k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), S.settings);
const SP_SET_DEF = { "sp.autoMyDay": true, autoStartNext: false, startOfNextDay: "00:00", "sp.notifyEstimate": true, "sp.idleOn": true, "sp.idleMin": 5, "sp.breakOn": true, "sp.breakMin": 60, "sp.breakSnooze": 15, "sp.pauseOnBreak": true, "sp.countdownOn": true, "sp.countdownMin": 10,
  "pomo.work": 25, "pomo.brk": 5, "pomo.long": 15, "pomo.cycles": 4, "pomo.overtime": false, "flowtime.breakEnabled": false, "flowtime.pct": 20, "workHours.enabled": true, "workHours.start": "09:00", "workHours.end": "17:00", "workHours.lunch": false, "workHours.lunchStart": "13:00", "workHours.lunchEnd": "14:00" };
const spVal = k => { const v = spGet(k); return v === undefined ? SP_SET_DEF[k] : v; };
/** A switch row of the time-tracking settings for key k (dotted path into S.settings), with an optional sub-line. */
const spSw = (k, l, sub) => `<label class="switch"><input type="checkbox" data-act-change="sp-set" data-k="${k}" data-type="bool" ${spVal(k) ? "checked" : ""}><span>${l}${sub ? `<div class="sub muted" style="font-size:12px">${sub}</div>` : ""}</span></label>`;
/** A number field of the time-tracking settings for key k, clamped to min…max when saved. */
const spNum = (k, l, min, max) => `<label class="lbl sp-fl">${l}<input type="number" class="ctl sm" min="${min}" max="${max}" value="${esc(spVal(k))}" data-act-change="sp-set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="width:90px"></label>`;
/** A time field of the time-tracking settings for key k (an empty value puts the default back). */
const spTime = (k, l) => `<label class="lbl sp-fl">${l}<input type="time" class="ctl sm" value="${esc(spVal(k))}" data-act-change="sp-set" data-k="${k}" data-type="str" style="width:120px"></label>`;
/** Settings → Time tracking, breaks and timers: tracking, idle time, break reminder, focus timer, countdown and work hours (Pipes "sp:settings" adds rows). */
function spSettingsHTML() { // Pipes "sp:settings": js/tasks/super-productivity-extras.js, tracking-extras.js and break-message.js add rows
  return Pipes.run("sp:settings", `<div class="sp-set stack">
    <section><h3>Time tracking</h3>${spSw("sp.autoMyDay", "Add a task to My Day when you start tracking it")}${spSw("autoStartNext", "When the tracked task is done, start the next open My Day task")}${spSw("sp.notifyEstimate", "Tell me when a task goes over its estimate")}${spTime("startOfNextDay", "A new day starts at")}</section>
    <section><h3>Idle time</h3>${spSw("sp.idleOn", "Ask what to do with time away from the page", "Shown after no mouse or keyboard activity, or the page being hidden, while tracking.")}${spNum("sp.idleMin", "Minutes before you count as idle", 1, 120)}</section>
    <section><h3>Break reminder</h3>${spSw("sp.breakOn", "Remind me to take a break")}${spNum("sp.breakMin", "After working for (minutes)", 10, 480)}${spNum("sp.breakSnooze", "Snooze for (minutes)", 1, 120)}</section>
    <section><h3>Focus timer</h3>${spNum("pomo.work", "Pomodoro minutes", 1, 180)}${spNum("pomo.brk", "Short break minutes", 1, 60)}${spNum("pomo.long", "Long break minutes", 1, 120)}${spNum("pomo.cycles", "Sessions before a long break", 1, 12)}${spSw("pomo.overtime", "Allow overtime when a session ends")}${spSw("flowtime.breakEnabled", "Suggest a break after Flowtime sessions")}${spNum("flowtime.pct", "Flowtime break (% of time worked)", 5, 100)}${spSw("sp.pauseOnBreak", "Pause time tracking during breaks")}</section>
    <section><h3>Upcoming task countdown</h3>${spSw("sp.countdownOn", "Show a countdown before a timed task starts")}${spNum("sp.countdownMin", "Minutes before the start", 1, 120)}</section>
    <section><h3>Work hours</h3>${spSw("workHours.enabled", "Use work hours for capacity planning")}${spTime("workHours.start", "Work starts")}${spTime("workHours.end", "Work ends")}${spSw("workHours.lunch", "Block a lunch break")}${spTime("workHours.lunchStart", "Lunch starts")}${spTime("workHours.lunchEnd", "Lunch ends")}</section></div>`);
}
BODY["sp-settings"] = () => spSettingsHTML();
ACT["sp-set"] = el => {
  const k = el.dataset.k; let v = el.dataset.type === "bool" ? el.checked : el.dataset.type === "num" ? Math.max(+el.dataset.min, Math.min(+el.dataset.max, Math.round(+el.value || +el.dataset.min))) : el.value;
  if (el.dataset.type === "str" && !v) v = SP_SET_DEF[k];
  const parts = k.split("."); let o = S.settings;
  for (let i = 0; i < parts.length - 1; i++) { o[parts[i]] = Object.assign({}, o[parts[i]] || {}); o = o[parts[i]]; }
  o[parts[parts.length - 1]] = v; saveSettings();
};
  SP._h.settingsHTML = spSettingsHTML;

  addStyle(`
.sp-fd-head{margin-bottom:12px}
.sp-fd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.sp-fd-grid .k{font-size:12px;color:var(--muted);margin-bottom:3px}.sp-fd-grid .v{font-family:var(--f-display);font-size:20px;font-weight:700}
.sp-fd-grid .v .muted{font-size:13px;font-weight:400}
.sp-mini{display:flex;flex-wrap:wrap;gap:4px}
.sp-hl{background:var(--accent-soft)}
.sp-wl{border:1px solid var(--line);border-radius:10px;background:var(--surface);margin:6px 0}
.sp-wl>summary{display:flex;justify-content:space-between;gap:10px;padding:8px 12px;cursor:pointer}
.sp-wl .sp-wl{margin:6px 10px;background:var(--bg)}
.sp-wl-day{padding:6px 12px 8px}
.sp-wl-dh{display:flex;gap:10px;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line);padding-bottom:4px;margin-bottom:4px}
.sp-wl-dh b{flex:1}
.sp-wl-e{display:flex;align-items:center;gap:8px;padding:3px 0;font-size:13px}
.sp-wl-e a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fg)}
.sp-wl-e.is-done a{color:var(--muted)}
.sp-wl-t{border:1px dashed transparent;border-radius:6px;padding:1px 6px;cursor:pointer;color:var(--fg)}.sp-wl-t:hover{border-color:var(--line)}
.sp-set section{border:1px solid var(--line);border-radius:12px;padding:10px 14px;background:var(--surface);display:flex;flex-direction:column;gap:8px}
.sp-set h3{margin:0;font-family:var(--f-display);font-size:15px}
`);
})();
