/* The task drawer's body (js/tasks/drawer.js): drawing a task's fields, sections and editors (dates and quick dates, repeat,
 * reminders, relations, links, activity), the drawer's input / change / keydown handling, the link-a-task picker and every
 * drawer ACT. Loads lazily (lazy, loaded by js/tasks/drawer.js Lazy.group("drawer")), not at start-up: when the browser is
 * idle, or the first time a task is opened (drawRender shows "Loading…" and draws again once it is in) or a drawer ACT
 * runs. drawer.js keeps openDrawer / closeDrawer / renderDrawer, the hook lists, the attachments and copy helpers other
 * files use and an ACT stub for every handler here (so layers other files add keep wrapping them).
 * Defines DRAWER_H (the handlers keyed by ACT name), DRAWER_ON (the drawer's listeners), drawTask and the editors globally.
 * Tests: test/industry-gaps.smoke.js (IG-02: branch name), test/ui-interact.smoke.js, test/startup-split.test.js, test/startup-lazy.smoke.js. */
"use strict";
// js/core/html-tag.js, which ui-lazy.js loads before any Lazy group's files. var: this file's code runs at the top level, so these
// are globals, which another such file declares too (a second const would stop it loading; html-tag.test.js HT-86).
var { html, raw, rawOf } = HtmlTag; var icH = rawOf(ic);
/** @type {Record<string, any>} */ const DRAWER_H = {};
/** "Title | address" (val is trimmed): = /^(.+?)\s*\|\s*(\S+)$/ without its quadratic backtracking. */
const pipeLink = v => { const w = v.search(/\s\S*$/); let i = w < 0 ? -1 : v.slice(0, w).trimEnd().length - 1; if (!(i > 0 && v[i] === "|")) { const j = v.indexOf("|", Math.max(w + 1, 1)); i = j > 0 && j < v.length - 1 ? j : -1; } return i > 0 ? [v, v.slice(0, i), v.slice(i + 1).trim()] : null; };
/* Links: "Title | address" and [Title](address) keep that title; a bare web address is its own label and, with the page-title
   lookup on (js/tasks/link-titles.js; per device, asked once), takes the page's title while the label still reads the address. */
function linkAdd(t, val) {
  const m = /^\[([^\]]+)\]\((\S+)\)$/.exec(val) || pipeLink(val), url = m ? m[2] : val, bare = !m && /^https?:\/\/\S+$/i.test(val), id = newId();
  t.links = (t.links || []).concat([{ id, title: m ? m[1].trim() : bare ? url : url.replace(/^https?:\/\//, "").slice(0, 80), url }]); saveTask(t); renderDrawer();
  if (bare) LinkTitles.whenLook(() => LinkTitles.lookupLabel(url).then(title => { const o = S.tasks[t.id], l = o && /** @type {any[]} */ (o.links || []).find(x => x.id === id); if (title && l && l.title === url) updateTask(o.id, { links: o.links.map(x => (x === l ? Object.assign({}, l, { title }) : x)) }); }));
}
const dPart = s => (s ? s.slice(0, 10) : ""), tPart = s => (s && s.length > 10 ? s.slice(11, 16) : "");
/** A date field of the drawer: date and time inputs for field f of task t, an optional hint and, with quick, the quick-date chips. */
function dateField(label, f, t, hint, quick) {
  return html`<label for="d-${f}">${label}</label><div class="${quick ? "d-datecol" : "hstack"}">${quick ? html`<div class="hstack">` : ""}<input id="d-${f}" type="date" class="ctl" data-f="${f}" data-part="date" value="${dPart(t[f])}" ${hint ? html`title="${hint}"` : ""}><input type="time" class="ctl" data-f="${f}" data-part="time" value="${tPart(t[f])}" aria-label="${I7("fieldTime", "{label} time", { label: I7s(label) })}" style="flex:0 1 112px;min-width:96px">${t[f] ? html`<button class="icon-btn sm" data-act="d-clear" data-v="${f}" aria-label="${I7("clearField", "Clear {label}", { label: I7s(label) })}">${icH("x")}</button>` : ""}</div>${quick ? html`${qdateChips(f, t)}</div>` : ""}`;
}
/* i18n with English fallback (strings are listed for the i18n owner; missing keys fall back here) */
const DT = (k, fb, v) => { let r = null; try { const tf = /** @type {any} */ (globalThis).t; if (typeof tf === "function") r = tf(k, v); else r = I18n.t(k, v); } catch (e) { /* no translation yet: the English below */ } return r && r !== k ? r : String(fb || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
/* Mindwtr-style quick date picks beside date fields */
const QDATES = [["today", "drawer.q.today", "Today"], ["tomorrow", "drawer.q.tomorrow", "Tomorrow"], ["d2", "drawer.q.plus2", "+2 days"], ["d3", "drawer.q.plus3", "+3 days"], ["week", "drawer.q.nextWeek", "Next week"], ["month", "drawer.q.nextMonth", "Next month"], ["clear", "drawer.q.clear", "Clear"]];
/** The value a quick-date chip k (today, tomorrow, d2, d3, week, month) sets, keeping the time of cur; null for other keys. */
function qdateValue(k, cur) {
  const T = today(); const d = k === "today" ? T : k === "tomorrow" ? addDays(T, 1) : k === "d2" ? addDays(T, 2) : k === "d3" ? addDays(T, 3) : k === "week" ? addDays(T, 7) : k === "month" ? addMonths(T, 1) : null;
  if (!d) return null; const tm = tPart(cur); return tm ? `${d}T${tm}` : d;
}
/** The quick-date chips for field f (Today, Tomorrow, … and Clear when set), the one matching the current date marked. */
function qdateChips(f, t) {
  const cur = t[f] ? dPart(t[f]) : "";
  return html`<div class="qdates" role="group" aria-label="${DT("drawer.q.label")}">${QDATES.filter(([k]) => k !== "clear" || t[f]).map(([k, key, fb]) => html`<button class="chip btnchip ${k !== "clear" && cur && dPart(qdateValue(k, "")) === cur ? "on" : ""}" data-act="d-qdate" data-f="${f}" data-v="${k}">${I7s(DT(key, fb))}</button>`)}</div>`;
}
/* Collapsible editor groups (Basic, Scheduling, Organization, Details); open state remembered on this device */
const DSEC_KEY = "trellis.drawer.sections";
/** The drawer's open / closed sections ({key: bool}), read once from localStorage into S.ui.dsec. */
function dsecState() { if (S.ui.dsec) return S.ui.dsec; let v = {}; try { v = SafeJSON.or(localStorage.getItem(DSEC_KEY), {}) || {}; } catch (e) { /* storage blocked: the default */ } return (S.ui.dsec = v); }
function dsecOpen(key, filled) { const st = dsecState(); return key in st ? !!st[key] : (key === "basic" || key === "details" || !!filled); }
/** The one-line summary of a closed drawer section (dates for scheduling, repeat and reminders, project and tags, counts…). */
function dsecSummary(key, t) {
  const bits = [];
  if (key === "scheduling") { if (t.due) bits.push(DT("drawer.sum.due", 0, { when: fmtWhen(t.due) })); if (t.planned) bits.push(DT("drawer.sum.planned", 0, { when: fmtWhen(t.planned) })); if (t.start) bits.push(DT("drawer.sum.start", 0, { when: fmtWhen(t.start) })); if (t.reviewAt) bits.push(DT("drawer.sum.review", 0, { when: fmtDate(t.reviewAt) })); if (t.recurrence) bits.push(DT("drawer.sum.repeats")); }
  if (key === "organization") { if (t.assignee) bits.push(t.assignee); if (t.energy) bits.push(t.energy); if (t.estimate) bits.push(fmtEst(t.estimate)); if (t.location) bits.push(t.location); }
  if (key === "details") { if ((t.steps || []).length) bits.push(`${t.steps.filter(s => s.done).length}/${t.steps.length}`); if (t.notes) bits.push(DT("drawer.sum.notes")); if ((t.links || []).length + (t.attachments || []).length) bits.push(DT("drawer.sum.files", 0, { count: (t.links || []).length + (t.attachments || []).length })); if ((t.comments || []).length) bits.push(DT("drawer.sum.comments", 0, { count: t.comments.length })); }
  return bits.join(" · ");
}
/** A collapsible drawer section: its header button (d-sec) with the summary while closed, and its body. */
function dsec(key, title, filled, body, summary) {
  const open = dsecOpen(key, filled);
  return html`<section class="dsec ${open ? "open" : ""}" data-dsec="${key}"><button type="button" class="dsec-h" data-act="d-sec" data-v="${key}" aria-expanded="${open}">${icH("arrowr")}<span class="dsec-t">${title}</span>${!open && summary ? html`<span class="dsec-sum">${summary}</span>` : ""}</button>${open ? html`<div class="dsec-b">${body}</div>` : ""}</section>`;
}
/** The drawer's Repeat editor: a preset select when the task doesn't repeat, else frequency, interval, weekdays, monthly mode, strategy, ends and the next dates. */
function recurEditor(t) {
  const r = t.recurrence;
  const ends = (r && r.ends) || { type: "never" }; // round 11 (Taskwarrior bug 6): a rule stored without ends (API, sync) never ends
  if (!r) return html`<div class="hstack"><select class="ctl" data-f="rec-preset" aria-label="Repeat"><option value="">Doesn't repeat</option><option value="day">Daily</option><option value="weekday">Weekdays</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option><option value="custom">${I7s("Custom…")}</option></select></div>`;
  const monthMode = r.freq !== "month" ? "" : r.nthWeekday ? "nth" : r.lastWeekdayOfMonth ? "lastwd" : (r.byMonthDay && r.byMonthDay.length) ? "days" : "same";
  const occ = (t.due || t.start || t.reviewAt) ? Recur.occurrences(t, today(), addDays(today(), 400), 3) : [];
  return html`<div class="sec-row">
    <div class="hstack"><span>${I7s("Every")}</span><input type="number" min="1" max="999" class="ctl" style="flex:0 0 64px;min-width:0" data-f="rec-interval" value="${r.interval || 1}" aria-label="Interval"><select class="ctl" data-f="rec-freq" aria-label="Unit">${["hour", "day", "week", "month", "year"].map(u => html`<option value="${u}" ${r.freq === u ? "selected" : ""}>${typeof W9A !== "undefined" && W9A.unitLabel ? W9A.unitLabel(u, r.interval) : u + ((r.interval || 1) > 1 ? "s" : "")}</option>`)}</select><button class="icon-btn sm" data-act="rec-clear" aria-label="${I7s("Stop repeating")}">${icH("x")}</button></div>
    ${r.freq === "week" ? html`<div class="hstack">${[1, 2, 3, 4, 5, 6, 0].map(d => html`<button class="chip btnchip ${(r.byDay || []).includes(d) ? "on" : ""}" data-act="rec-day" data-v="${d}">${WD_SHORT[d]}</button>`)}</div>` : ""}
    ${r.freq === "month" ? html`<div class="hstack"><select class="ctl" data-f="rec-mmode" aria-label="${I7s("Monthly on")}"><option value="same" ${monthMode === "same" ? "selected" : ""}>${I7s("Same day each month")}</option><option value="days" ${monthMode === "days" ? "selected" : ""}>${I7s("On days…")}</option><option value="nth" ${monthMode === "nth" ? "selected" : ""}>${I7s("On the nth weekday")}</option><option value="lastwd" ${monthMode === "lastwd" ? "selected" : ""}>${I7s("Last weekday (Mon–Fri)")}</option></select>
      ${monthMode === "days" ? html`<input class="ctl" data-f="rec-mdays" value="${(r.byMonthDay || []).map(d => d === -1 ? "last" : d).join(", ")}" placeholder="${I7s("1, 16, last")}" aria-label="${I7s("Days of month")}">` : ""}
      ${monthMode === "nth" ? html`<select class="ctl" data-f="rec-nth-n" aria-label="${I7s("Which")}">${[[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [-1, I7s("Last")]].map(([v, l]) => html`<option value="${v}" ${r.nthWeekday.n === v ? "selected" : ""}>${l}</option>`)}</select><select class="ctl" data-f="rec-nth-wd" aria-label="${I7s("Weekday")}">${WD_SHORT.map((l, i) => html`<option value="${i}" ${r.nthWeekday.wd === i ? "selected" : ""}>${l}</option>`)}</select>` : ""}</div>` : ""}
    <div class="hstack"><select class="ctl" data-f="rec-strategy" aria-label="${I7s("Schedule type")}"><option value="strict" ${r.strategy === "strict" ? "selected" : ""}>${I7s("Fixed schedule (skip missed)")}</option><option value="fluid" ${r.strategy === "fluid" ? "selected" : ""}>${I7s("Repeat after completion")}</option><option value="exact" ${r.strategy === "exact" ? "selected" : ""}>${I7s("Add interval to current dates")}</option><option value="defer" ${r.strategy === "defer" ? "selected" : ""}>${I7s("Defer another (start counted from completion)")}</option></select></div>
    <div class="hstack"><select class="ctl" data-f="rec-ends" aria-label="${I7s("Ends")}"><option value="never" ${ends.type === "never" ? "selected" : ""}>${I7s("Never ends")}</option><option value="on" ${ends.type === "on" ? "selected" : ""}>${I7s("Ends on date")}</option><option value="after" ${ends.type === "after" ? "selected" : ""}>${I7s("Ends after")}</option></select>
      ${ends.type === "on" ? html`<input type="date" class="ctl" data-f="rec-until" value="${ends.date || ""}" aria-label="End date">` : ""}${ends.type === "after" ? html`<input type="number" min="1" class="ctl" style="flex:0 0 70px;min-width:0" data-f="rec-count" value="${ends.count || 5}" aria-label="${I7s("Occurrences")}"><span>${I7s("times")}</span>` : ""}</div>
    <label class="switch"><input type="checkbox" data-f="rec-reset" ${r.resetChecklist !== false ? "checked" : ""}><span>${I7s("Reset checklist for the next occurrence")}</span></label>
    <div class="muted" style="font-size:12px">${raw(Recur.describe(r))}${typeof W9A !== "undefined" && W9A.recurTail ? W9A.recurTail(r.occurrence, occ.map(fmtDate)) : `${r.occurrence ? ` · occurrence ${r.occurrence}` : ""}${occ.length ? ` · then ${occ.map(fmtDate).join(", ")}` : ""}`}</div>
    <div class="hstack">${r.strategy !== "fluid" ? html`<button class="btn sm" data-act="d-skip">Skip this occurrence</button>` : ""}${raw(repeatControlsHTML(t))}<button class="btn sm" data-act="d-cancel-series">${I7s("Cancel series")}</button></div></div>`;
}
/** The drawer's Reminders editor: active reminder times, quick presets (in 1 hour, tomorrow 9:00, next week), relative and absolute reminders and nag settings. */
function remindersEditor(t) {
  const times = activeReminderTimes(t).filter(x => !x.nag);
  const own = t.reminders || [];
  const T = today(); const presets = [[I7s("In 1 hour"), "abs", stamp(new Date(Date.now() + 3600e3))], [I7s("Tomorrow 9:00"), "abs", `${addDays(T, 1)}T09:00`], ["Next week", "abs", `${nextWeekdayStr(T, calWeekStart())}T09:00`]];
  if (hasTime(t.due)) [[-5, "5 min"], [-15, "15 min"], [-30, "30 min"], [-60, "1 hour"], [-1440, "1 day"], [-2880, "2 days"], [-10080, "1 week"]].forEach(([m, l]) => presets.push([I7("beforeDue", "{t} before due", { t: I7s(l) }), "rel-due", m]));
  if (hasTime(t.start)) [[-5, "5 min"], [-15, "15 min"], [-30, "30 min"], [-60, "1 hour"]].forEach(([m, l]) => presets.push([`${l} before start`, "rel-start", m]));
  if (hasTime(t.end)) presets.push([I7s("At end time"), "rel-end", 0]);
  return html`<div class="sec-row">
    ${own.map(r => { const x = times.find(y => y.key === r.id); return html`<div class="rem-row">${icH("bell")}<span style="flex:1">${r.type === "abs" ? fmtWhen(r.at) : html`${relLabel(r)}${x ? html` <span class="muted">(${fmtWhen(x.at)})</span>` : html` <span class="muted">(needs a timed ${r.anchor} date)</span>`}`}</span><button class="icon-btn sm" data-act="rem-del" data-v="${r.id}" aria-label="Remove reminder">${icH("x")}</button></div>`; })}
    ${times.filter(x => ["start", "due"].includes(x.key)).map(x => html`<div class="rem-row muted">${icH("bell")}<span>${x.key === "due" ? I7s("At due time") : I7s("At start time")} · ${fmtWhen(x.at)} (${I7("automatic", "automatic")})</span></div>`)}
    <div class="remind-presets">${presets.map(([l, k, v]) => html`<button class="chip btnchip" data-act="rem-add" data-k="${k}" data-v="${v}">${l}</button>`)}</div>
    <div class="hstack"><input type="datetime-local" class="ctl" id="d-rem-custom" aria-label="${I7s("Custom reminder time")}"><button class="btn sm" data-act="rem-custom">Add</button></div>
    <div class="hstack"><select class="ctl" data-f="remindMode" aria-label="${I7s("Reminder mode")}">${[["default", I7s("Use default reminders")], ["send", I7s("Always remind at start and due")], ["start", I7s("Start time only")], ["due", I7s("Due time only")], ["skip", I7s("No reminders for this task")]].map(([v, l]) => html`<option value="${v}" ${(t.remindMode || "default") === v ? "selected" : ""}>${l}</option>`)}</select>
      <select class="ctl" data-f="nagMin" aria-label="${I7s("Repeat after due")}"><option value="0">${I7s("Don't repeat after due")}</option>${[5, 10, 15, 30, 60].map(m => html`<option value="${m}" ${t.nagMin === m ? "selected" : ""}>${I7("repeatEveryMin", "Repeat every {m} min after due", { m })}</option>`)}</select></div>
    ${S.settings.gcal ? html`<div class="muted" style="font-size:12px">${Object.keys(t.calEvents || {}).length ? I7s("Upcoming reminders are on your Google Calendar.") : I7s("Not on Google Calendar yet.")}</div>` : ""}</div>`;
}
const nextWeekdayStr = (from, wd) => { const d = parseYmd(from); let diff = (wd - d.getDay() + 7) % 7; if (diff === 0) diff = 7; d.setDate(d.getDate() + diff); return ymd(d); };
/** The drawer's Relations editor: relations grouped by kind with remove buttons, and a search that adds a relation of the chosen kind. */
function relationsEditor(t) {
  const rels = t.relations || []; const q = (S.ui.relQuery || "").toLowerCase();
  const hits = q ? all().filter(x => x.id !== t.id && x.title.toLowerCase().includes(q)).slice(0, 6) : [];
  const groups = {}; rels.forEach(r => { (groups[r.kind] = groups[r.kind] || []).push(r); });
  return html`<div class="sec-row">${Object.keys(groups).map(k => html`<div><div class="muted" style="font-size:12px">${Engine.RELATIONS[k] ? Engine.RELATIONS[k].label : k}</div>${groups[k].map(r => { const o = S.tasks[r.taskId]; return html`<div class="rel-row">${o ? html`<a href="#" data-act="open" data-id="${o.id}" style="${isDoneStatus(o) || o.deletedAt ? "text-decoration:line-through" : ""}">${o.title}</a>` : html`<span class="muted" style="flex:1">${I7s("Deleted task")}</span>`}<button class="icon-btn sm" data-act="rel-del" data-k="${k}" data-v="${r.taskId}" aria-label="${I7s("Remove relation")}">${icH("x")}</button></div>`; })}</div>`)}
    <div class="hstack"><select class="ctl" id="d-relkind" aria-label="Relation type">${Object.entries(Engine.RELATIONS).map(([k, v]) => html`<option value="${k}" ${(S.ui.relKind || S.settings.defaultRelation || "related") === k ? "selected" : ""}>${v.label}</option>`)}</select><input class="ctl" id="d-relq" placeholder="Find a task to link…" value="${S.ui.relQuery || ""}" aria-label="Find a task"></div>
    ${hits.map(h => html`<button class="chip btnchip" data-act="rel-add" data-v="${h.id}">${h.title.slice(0, 50)}</button>`)}</div>`;
}
/** Chips for the [[task:…]] / [[project:…]] links in the notes (missing targets marked); "" when there are none. */
function notesPreview(t) {
  const links = [...(t.notes || "").matchAll(/\[\[(task|project):([a-z0-9]+)(?:\|([^\]]+))?\]\]/gi)];
  if (!links.length) return "";
  return html`<div class="hstack" style="margin-top:6px">${links.map(m => { const kind = m[1].toLowerCase(); const o = kind === "task" ? S.tasks[m[2]] : S.projects[m[2]]; const gone = !o || o.deletedAt; return html`<button class="chip btnchip" ${gone ? "disabled" : kind === "task" ? html`data-act="open" data-id="${m[2]}"` : html`data-act="nav" data-route="project-${m[2]}"`} style="${gone ? "text-decoration:line-through" : ""}">${icH(kind === "task" ? "link" : "folder")}${m[3] || (o && (o.title || o.name)) || "Missing"}</button>`; })}</div>`;
}
/** The drawer's top bar: status, identifier and the Focus, Important, menu and close buttons. */
function drawerTopHTML(t, p) {
  const ident = p && p.identifier && t.num ? `${p.identifier}-${t.num}` : "";
  return html`<div class="d-top"><span class="chip">${t.deletedAt ? I7s("In Trash") : STATUS[t.status]}${t.cancelled ? " · " + I7("cancelledLc", "cancelled") : ""}</span>${ident ? html`<button class="chip btnchip mono" data-act="copy-ident" title="${I7s("Copy identifier")}">${ident}</button><button class="chip btnchip" data-act="copy-branch" title="${LX("plx.copyBranch", "Copy a git branch name")}" aria-label="${LX("plx.copyBranch", "Copy a git branch name")}">${icH("link", "i mini")}</button>` : ""}<span class="sp"></span>
      <button class="icon-btn tog focus ${VS(t, "focused") ? "on" : ""}" data-act="focus" data-id="${t.id}" aria-label="Today's Focus" title="Today's Focus">${icH("focus")}</button>
      <button class="icon-btn tog star ${t.starred ? "on" : ""}" data-act="star" data-id="${t.id}" aria-label="Important">${icH("star")}</button>
      <button class="icon-btn" data-act="d-menu" aria-label="More actions">${icH("dots")}</button>
      <button class="icon-btn" data-act="close-drawer" aria-label="Close details">${icH("x")}</button></div>`;
}
/** The drawer's More actions menu. */
function drawerMenuHTML(t) {
  return html`<div class="menu" style="right:12px;top:52px">
      <button data-act="d-copy-title">${icH("copy")}${DT("drawer.copyTitle")}</button>
      <button data-act="d-copy-details">${icH("note")}${DT("drawer.copyDetails")}</button>
      <button data-act="d-copy-link">${icH("link")}${DT("drawer.copyLink")}</button>
      <button data-act="d-copy-id">${icH("copy")}${LX("r10t.copyId", "Copy task ID")}</button>
      <hr>
      <button data-act="d-dup">${icH("copy")}Duplicate</button>
      ${isDoneStatus(t) && t.completedAt ? html`<button data-act="d-done-edit">${icH("history")}${DT("drawer.editCompleted")}</button>` : html`<button data-act="d-backdate">${icH("history")}Complete as of an earlier time…</button>`}
      ${t.status !== "archived" ? html`<button data-act="d-archive">${icH("archive")}Archive</button>` : ""}
      ${!t.cancelled ? html`<button data-act="d-cancel">${icH("x")}Cancel task</button>` : ""}
      <button data-act="d-checklist-reset">${icH("steps")}${I7s("Reset checklist")}</button>
      <button data-act="d-to-project">${icH("folder")}Create project from task</button>
      <hr>${t.deletedAt ? html`<button data-act="d-restore">${icH("review")}${I7s("Restore from Trash")}</button>` : html`<button class="danger" data-act="d-trash">${icH("trash")}Move to Trash</button>`}</div>`;
}
/** The drawer's banners: changing the completion time, completing at an earlier time, and why a task is read-only (ro: its project is archived). */
function drawerBannersHTML(t, ro) {
  return html`${S.ui.doneEdit === t.id && t.completedAt ? html`<div class="banner" style="margin:10px 16px 0">${DT("drawer.completedAt")} <input type="datetime-local" id="d-done-at" class="ctl" value="${stamp(new Date(t.completedAt))}" max="${nowStr()}" style="width:auto"> <button class="btn sm primary" data-act="d-done-save">${DT("drawer.save")}</button> <button class="btn sm" data-act="d-done-x">${DT("drawer.cancel")}</button></div>` : ""}
    ${S.ui.backdate ? html`<div class="banner" style="margin:10px 16px 0">Completed at <input type="datetime-local" id="d-backdate" class="ctl" value="${nowStr()}" style="width:auto"> <button class="btn sm primary" data-act="d-backdate-ok">Complete</button> <button class="btn sm" data-act="d-backdate-x">Cancel</button></div>` : ""}
    ${ro ? html`<div class="banner" style="margin:10px 16px 0">${I7s("This project is archived, so its tasks are read-only.")}</div>` : ""}
    ${!ro && t.status === "archived" && !t.deletedAt ? html`<div class="banner d-archived" style="margin:10px 16px 0">${icH("archive")}<span>${t.cancelled ? DT("drawer.archivedCancelled") : DT("drawer.archivedRo")}</span><button class="btn sm" data-act="hist-restore" data-id="${t.id}">${DT("drawer.restoreInbox")}</button></div>` : ""}`;
}
/** The title with the done button. */
function drawerTitleHTML(t) {
  const done = isDoneStatus(t);
  return html`<div class="d-title"><button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="Complete" style="${done ? `background:var(--${prioClass(t.priority)});color:var(--surface)` : ""}">${icH("check")}</button><textarea id="d-title" data-f="title" data-qa-suggest="apply" rows="1" aria-label="Task title" autocomplete="off">${t.title}</textarea></div>`;
}
/** Basic: status, project, section or area, contexts, tags and priority. */
function drawerBasicHTML(t, p) {
  const st = S.settings;
  const projOpts = activeProjects().concat(p && !activeProjects().includes(p) ? [p] : []).sort((a, b) => a.name.localeCompare(b.name)).map(x => html`<option value="${x.id}" ${x.id === t.projectId ? "selected" : ""}>${x.name}</option>`);
  return html`<div class="fields">
        <label for="d-status">Status</label><select id="d-status" class="ctl" data-f="status">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${t.status === k ? "selected" : ""}>${v}</option>`)}</select>
        <label for="d-proj">Project</label><select id="d-proj" class="ctl" data-f="projectId"><option value="">No project</option>${projOpts}</select>
        ${p && (p.sections || []).length ? html`<label for="d-sec">Section</label><select id="d-sec" class="ctl" data-f="sectionId"><option value="">No section</option>${p.sections.map(s => html`<option value="${s.id}" ${t.sectionId === s.id ? "selected" : ""}>${s.title || s.name || "Untitled section"}</option>`)}</select>` : ""}
        ${!p ? html`<label for="d-area">Area</label><select id="d-area" class="ctl" data-f="areaId"><option value="">No area</option>${visibleAreas().map(a => html`<option value="${a.id}" ${t.areaId === a.id ? "selected" : ""}>${a.name}</option>`)}</select>` : ""}
        <label>Contexts</label><div class="hstack">${allContexts().map(c => html`<button class="chip btnchip ${(t.contexts || []).includes(c) ? "on" : ""}" data-act="d-ctx" data-v="${c}">@${c}</button>`)}<input class="ctl" id="d-newctx" placeholder="+ context" style="flex:0 1 110px;min-width:90px;padding:2px 8px;border-radius:999px" aria-label="New context"></div>
        <label>Tags</label><div class="hstack">${taskLabelChoices(t).map(l => html`<button class="chip btnchip ${(t.tags || []).includes(l) ? "on" : ""}" data-act="d-tag" data-v="${l}" style="color:${tagInk(l)}">#${l}</button>`)}<input class="ctl" id="d-newtag" placeholder="+ tag" style="flex:0 1 110px;min-width:90px;padding:2px 8px;border-radius:999px" aria-label="New tag"></div>
        ${st.priorities ? html`<label>Priority</label><div class="seg">${prioChoices().map(([v, l]) => html`<button class="${(t.priority || 0) === v || (st.priorityStyle === "todoist" && v === 0 && t.priority === 1) ? "on" : ""} prio ${prioClass(v)}" data-act="d-prio" data-v="${v}">${l}</button>`)}</div>` : ""}
        </div>`;
}
/** The choices of "Start lead": how long before the due date a task starts, [amount, unit, label]. */
const START_LEADS = () => [[0, "day", I7s("On the due date")], [-1, "day", I7s("1 day before due")], [-2, "day", I7s("2 days before due")], [-3, "day", I7s("3 days before due")], [-1, "week", I7s("1 week before due")], [-2, "week", I7s("2 weeks before due")], [-1, "hour", I7s("1 hour before due")], [-3, "hour", I7s("3 hours before due")]];
/** Scheduling: due, planned, start, review and end dates, repeat and reminders. */
function drawerSchedulingHTML(t) {
  return html`<div class="fields">
        ${dateField("Due", "due", t, null, true)}
        ${dateField(DT("drawer.planned"), "planned", t, DT("drawer.plannedHint"), true)}
        ${dateField("Start / defer", "start", t, I7s("Hidden from Focus and Next Actions until this date"), true)}
        <label>Start lead</label><div class="hstack"><select class="ctl" data-f="relStart" aria-label="${I7s("Start relative to due")}"><option value="">${I7s("Set start by hand")}</option>${START_LEADS().map(([a, u, l]) => html`<option value="${a}:${u}" ${t.relStart && t.relStart.amount === a && t.relStart.unit === u ? "selected" : ""}>${l}</option>`)}</select></div>
        ${dateField("Review", "reviewAt", t, I7s("Tickler: shows in Review Due on this date"), true)}
        ${dateField("End", "end", t, I7s("Planned end of work (Gantt)"))}
        <label>Repeat</label>${recurEditor(t)}
        <label>Reminders</label>${remindersEditor(t)}
        </div>`;
}
/** The select of a task's time estimate, with a field for another number of minutes. */
function drawerEstimateHTML(t) {
  return html`<label for="d-est">Time estimate</label><div class="hstack"><select id="d-est" class="ctl" data-f="estimate"><option value="">None</option>${ESTIMATES.map(m => html`<option value="${m}" ${t.estimate === m ? "selected" : ""}>${m === 300 ? "4hr+" : fmtEst(m)}</option>`)}${t.estimate && !ESTIMATES.includes(t.estimate) ? html`<option value="${t.estimate}" selected>${fmtEst(t.estimate)} (custom)</option>` : ""}</select><input type="number" min="1" class="ctl" style="flex:0 0 90px;min-width:0" data-f="estimateCustom" placeholder="min" aria-label="Custom minutes"></div>`;
}
/** Organization: person, energy, estimate, place, colour, progress, Someday section and board columns. */
function drawerOrganizationHTML(t, p) {
  const st = S.settings;
  const people = html`<datalist id="peopleList">${(st.people || []).map(x => html`<option value="${x.name}">`)}</datalist>`;
  const kanbanCols = p ? (p.views || []).filter(v => v.kind === "kanban" && v.buckets && v.buckets.length) : [];
  return html`<div class="fields">
        <label for="d-assignee">${t.status === "waiting" ? I7s("Waiting on") : I7s("Assigned to")}</label><input id="d-assignee" class="ctl" data-f="assignee" list="peopleList" value="${t.assignee || ""}" placeholder="Person">${people}
        <label>Energy</label><div class="seg">${["low", "medium", "high"].map(e => html`<button class="${t.energy === e ? "on" : ""}" data-act="d-energy" data-v="${e}">${e}</button>`)}</div>
        ${S.settings.estimates === false ? "" : drawerEstimateHTML(t)}
        <label for="d-loc">Location</label><input id="d-loc" class="ctl" data-f="location" value="${t.location || ""}" placeholder="Where">
        <label>Colour</label><div class="swatches"><button class="swatch ${!t.color ? "on" : ""}" style="background:var(--surface-2)" data-act="d-color" data-v="" aria-label="${I7s("No colour")}"></button>${PALETTE.map(c => html`<button class="swatch ${t.color === c ? "on" : ""}" style="background:${c}" data-act="d-color" data-v="${c}" aria-label="${I7("colourHex", "Colour {hex}", { hex: c })}"></button>`)}</div>
        <label for="d-pct">Progress</label><div class="hstack"><input id="d-pct" type="range" min="0" max="100" step="10" data-f="percent" value="${+t.percent || 0}" style="flex:1;accent-color:var(--accent)"><span class="mono" id="d-pctv" style="width:40px;text-align:right">${+t.percent || 0}%</span></div>
        ${t.status === "someday" && (st.somedaySections || []).length ? html`<label>${I7s("Someday section")}</label><select class="ctl" data-f="somedaySection"><option value="">Unsorted</option>${st.somedaySections.map(s => html`<option value="${s.id}" ${t.somedaySection === s.id ? "selected" : ""}>${s.name}</option>`)}</select>` : ""}
        ${kanbanCols.map(v => html`<label>${v.title} column</label><select class="ctl" data-f="bucket" data-view="${v.id}" aria-label="${v.title} column">${v.buckets.map(b => html`<option value="${b.id}" ${(t.buckets || {})[v.id] === b.id ? "selected" : ""}>${b.name}${b.id === v.doneBucket ? " (done)" : ""}</option>`)}</select>`)}
        ${t.timeSpent ? html`<label>${I7s("Time spent")}</label><span>${fmtEst(t.timeSpent)}</span>` : ""}
        </div>`;
}
/** One checklist step. */
function drawerStepHTML(s) {
  return html`<div class="step ${s.done ? "done" : ""}"><input type="checkbox" data-f="stepDone" data-sid="${s.id}" ${s.done ? "checked" : ""} aria-label="${I7s("Step done")}"><input type="text" data-f="stepText" data-sid="${s.id}" value="${s.text}" aria-label="${I7s("Step")}">${ACT["step-promote"] ? html`<button class="icon-btn sm" data-act="step-promote" data-v="${s.id}" aria-label="${I7s("Promote to task")}" title="Promote to task">${icH("arrowr")}</button>` : ""}<button class="icon-btn sm" data-act="del-step" data-v="${s.id}" aria-label="${I7s("Remove step")}">${icH("x")}</button></div>`;
}
/** The checklist, with List mode and the AI's Suggest steps. */
function drawerStepsHTML(t) {
  return html`<div><div class="section-t" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>Checklist${(t.steps || []).length ? html` <span class="mono">${t.steps.filter(s => s.done).length}/${t.steps.length}</span>` : ""}</span><span class="hstack"><label class="switch" style="font-size:12px;text-transform:none;letter-spacing:0"><input type="checkbox" data-f="taskMode" ${t.taskMode === "list" ? "checked" : ""}>List mode</label>${CAP.sample && aiOn() ? html`<button class="btn sm ai-btn" data-act="ai-steps" style="text-transform:none;letter-spacing:0">${icH("spark")}${I7s("Suggest steps")}</button>` : ""}</span></div><div class="steps">${(t.steps || []).map(drawerStepHTML)}
        <div class="step"><span style="width:16px;color:var(--accent)">${icH("plus")}</span><input type="text" id="d-newstep" placeholder="Add a step" aria-label="Add a step"></div></div></div>`;
}
/** The notes: written text or, for notes with text, the rendered preview. */
function drawerNotesHTML(t) {
  const md = typeof notesMarkdownHTML === "function";
  const nm = S.ui.notesMode || (S.ui.notesMode = {});
  const preview = md && (t.notes || "").trim() && nm[t.id] !== "edit";
  const head = html`<div class="section-t" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span>Notes</span><span class="hstack" style="text-transform:none;letter-spacing:0">${md && (t.notes || "").trim() ? html`<span class="seg sm" role="group" aria-label="${I7s("Notes view")}"><button class="${preview ? "" : "on"}" data-act="d-notes-mode" data-v="edit" aria-pressed="${!preview}">Edit</button><button class="${preview ? "on" : ""}" data-act="d-notes-mode" data-v="preview" aria-pressed="${!!preview}">Preview</button></span>` : ""}${typeof dictationBtnHTML === "function" ? raw(dictationBtnHTML("notes")) : ""}<button class="btn sm" data-act="d-link-task">${icH("link")}Link a task</button></span></div>`;
  const body = preview ? html`<div class="md-notes" id="d-notes-preview">${raw(window.RTC ? RTC.hold(t, () => notesMarkdownHTML(t.notes)) : notesMarkdownHTML(t.notes))}</div>` : html`<textarea class="notes" data-f="notes" id="d-notes" aria-label="Notes" placeholder="Add notes, links, details… Markdown works. Type [[ to link a task.">${t.notes}</textarea>${notesPreview(t)}`;
  return html`<div>${head}${body}</div>`;
}
/** One attached file: picture or player, name, size, Cover (pictures) and remove. */
function drawerFileHTML(t, a) {
  const src = typeof attSrc === "function" ? attSrc(a, t) : "/_blob/" + a.id;
  return html`<div class="file">${/^image\//.test(a.type) ? html`<img src="${src}" alt="">` : /^audio\//.test(a.type || "") && typeof attSrc === "function" ? html`<audio controls preload="none" src="${src}"></audio>` : icH("clip")}${raw(attA(a, src))}${a.name}</a><span class="sz">${fmtSize(a.size)}</span>${/^image\//.test(a.type) ? html`<button class="chip btnchip ${t.coverId === a.id ? "on" : ""}" data-act="d-cover" data-v="${a.id}">${I7s("Cover")}</button>` : ""}<button class="icon-btn sm" data-act="del-file" data-v="${a.id}" aria-label="Remove file">${icH("x")}</button></div>`;
}
/** The links and files, and the box that adds them. */
function drawerFilesHTML(t) {
  return html`<div><div class="section-t">Links & files</div><div class="files">${(t.links || []).map((l, i) => { const h = linkHref(l.url); return html`<div class="link-row">${icH("link")}<a ${h ? html`href="${h}"` : ""} target="_blank" rel="noopener">${l.title || l.url}</a><button class="icon-btn sm" data-act="link-del" data-v="${i}" aria-label="Remove link">${icH("x")}</button></div>`; })}
        ${(t.attachments || []).map(a => drawerFileHTML(t, a))}
        <div class="hstack"><input class="ctl" id="d-linkurl" placeholder="Paste a link and press Enter" aria-label="Add link">${CAP.assets || typeof localAttach === "function" ? html`<label class="btn sm" style="cursor:pointer">${icH("clip")}<span id="d-file-l">Attach</span><input type="file" id="d-file" multiple hidden></label>` : ""}</div></div></div>`;
}
/** A comment that is being edited. */
function drawerCommentEditHTML(c) {
  return html`<div class="cmt cmt-editing"><span class="when">${new Date(c.at).toLocaleString()}<button class="icon-btn sm" data-act="cmt-del" data-v="${c.id}" aria-label="Delete comment" style="display:inline-flex;margin-left:6px">${icH("x")}</button></span><textarea id="d-cmt-edit" class="ctl" rows="3" data-v="${c.id}" aria-label="${LX("plx.editComment", "Edit comment")}">${c.text}</textarea><div class="hstack"><button class="btn sm primary" data-act="cmt-save" data-v="${c.id}">${LX("plx.save", "Save")}</button><button class="btn sm" data-act="cmt-cancel">${LX("plx.cancel", "Cancel")}</button></div></div>`;
}
/** A comment; a voice note has no Edit. */
function drawerCommentHTML(c) {
  return html`<div class="cmt"><span class="when">${new Date(c.at).toLocaleString()}${c.editedAt ? html` · <span class="cmt-edited">${LX("plx.edited", "edited")}</span>` : ""}${c.voice ? "" : html`<button class="icon-btn sm" data-act="cmt-edit" data-v="${c.id}" aria-label="${LX("plx.editComment", "Edit comment")}" style="display:inline-flex;margin-left:6px">${icH("edit")}</button>`}<button class="icon-btn sm" data-act="cmt-del" data-v="${c.id}" aria-label="Delete comment" style="display:inline-flex;margin-left:6px">${icH("x")}</button></span><span class="cmt-body">${raw(mdFallback(c.text || ""))}</span></div>`;
}
/** The comments in the chosen order, the activity and the box that adds one. */
function drawerCommentsHTML(t) {
  return html`<div><div class="section-t" style="display:flex;justify-content:space-between"><span>Comments${(t.comments || []).length ? ` (${t.comments.length})` : ""}</span>${(t.comments || []).length > 1 ? html`<button class="btn sm" data-act="cmt-order" style="text-transform:none;letter-spacing:0">${S.ui.cmtNewest ? I7s("Newest first") : I7s("Oldest first")}</button>` : ""}</div>
        <div class="stack" style="gap:8px">${(S.ui.cmtNewest ? (t.comments || []).slice().reverse() : (t.comments || [])).map(c => S.ui.cmtEdit === c.id ? drawerCommentEditHTML(c) : drawerCommentHTML(c))}
        ${activityFeed(t)}
        <textarea class="notes" id="d-cmt" style="min-height:56px" placeholder="Add a comment (Ctrl+Enter to post)" aria-label="Add a comment"></textarea></div></div>`;
}
/** Whether a task has something in the Scheduling / Organization section (an empty one starts closed). */
const hasScheduling = t => !!(t.due || t.planned || t.start || t.reviewAt || t.end || t.recurrence || (t.reminders || []).length || t.relStart);
const hasOrganization = t => !!(t.assignee || t.energy || t.estimate || t.location || t.color || t.percent || t.timeSpent || (t.status === "someday" && t.somedaySection));
/** The four sections, the integrations' part and the sections other files add. */
function drawerSectionsHTML(t, p) {
  const basic = drawerBasicHTML(t, p), sched = drawerSchedulingHTML(t), org = drawerOrganizationHTML(t, p);
  const details = [drawerStepsHTML(t), drawerNotesHTML(t), drawerFilesHTML(t), html`<div><div class="section-t">Relations</div>${relationsEditor(t)}</div>`, drawerCommentsHTML(t)];
  return html`<div class="dsecs">${dsec("basic", DT("drawer.sec.basic"), true, basic)}${dsec("scheduling", DT("drawer.sec.scheduling"), hasScheduling(t), sched, dsecSummary("scheduling", t))}${dsec("organization", DT("drawer.sec.organization"), hasOrganization(t), org, dsecSummary("organization", t))}${dsec("details", DT("drawer.sec.details"), true, details, dsecSummary("details", t))}</div>
        ${raw(integrationDrawerHTML(t))}
        ${raw(DRAWER_SECTIONS.map(fn => { try { return fn(t) || ""; } catch (e) { console.error(e); return ""; } }).join(""))}`;
}
/** The drawer's foot: when the task was made, completed and postponed, and Delete / Restore. */
function drawerFootHTML(t) {
  return html`<div class="d-foot"><span>${I7("drCreatedOn", "Created {date}", { date: calLong(ymd(new Date(t.createdAt)), {}) })}${t.completedAt ? html` · <button class="d-done-at" data-act="d-done-edit" title="${DT("drawer.editCompleted")}">${DT("drawer.doneAt", 0, { when: new Date(t.completedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) })}</button>` : ""}${t.pushCount ? ` · ${I7("drPostponed", "postponed {n}×", { n: t.pushCount })}` : ""}</span>${t.deletedAt ? html`<button class="btn sm" data-act="d-restore">${icH("review")}${I7s("Restore")}</button>` : html`<button class="btn sm danger" data-act="d-trash">${icH("trash")}${I7s("Delete")}</button>`}</div>`;
}
/** Draw the open task t into the drawer element dr (js/tasks/drawer.js drawRender runs DRAWER_BEFORE and the empty case first). */
function drawTask(t, dr) {
  const T = today(); const p = S.projects[t.projectId];
  const ro = p && p.status === "archived" && !p.cancelled && !p.completedAt && p.archivedAt ? true : false;
  dr.innerHTML = String(html`${drawerTopHTML(t, p)}
    ${S.ui.drawerMenu ? drawerMenuHTML(t) : ""}
    ${drawerBannersHTML(t, ro)}
    <div class="d-body" ${ro || (t.status === "archived" && !t.deletedAt) ? "inert" : ""}>
      ${drawerTitleHTML(t)}
      <button class="myday-btn ${VS(t, "myDay") === T ? "on" : ""}" data-act="myday-toggle" data-id="${t.id}">${icH("sun")}${VS(t, "myDay") === T ? "Added to My Day" : "Add to My Day"}</button>
      ${drawerSectionsHTML(t, p)}
    </div>
    ${drawerFootHTML(t)}`);
  autosize($("#d-title"));
  DRAWER_AFTER.forEach(f => { try { f(t, dr); } catch (e) { console.error(e); } });
}
function autosize(el) { if (!el) return; el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
/** Task t's field f with its date or time part replaced by v ("YYYY-MM-DD[THH:MM]"); null when there is no date. */
function setDatePart(t, f, part, v) {
  const d = part === "date" ? v : dPart(t[f]); const tm = part === "time" ? v : tPart(t[f]);
  if (!d) return null;
  return tm ? `${d}T${tm}` : d;
}
/** Change the open task's repeat rule with fn (starting from the weekly defaults when it has none), save and redraw the drawer. */
function recPatch(fn) { const t = cur(); const r = clone(t.recurrence || QuickAdd.repeatDefaults({ freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } }, S.settings)); fn(r); updateTask(t.id, { recurrence: r }); renderDrawer(); }
/** Give the task the status picked in the drawer: done completes it, a done one going elsewhere is reopened first. */
function pickStatus(t, v) {
  if (v === "done") { completeTask(t.id); return; }
  if (isDoneStatus(t) && v !== "archived") reopenTask(t.id);
  updateTask(t.id, { status: v });
}
/** Start the repeat picked in the drawer (a frequency, weekday or custom); a task without dates becomes due today. */
function startRepeat(t, v) {
  const rule = v === "custom" ? { freq: "week", interval: 2, strategy: "strict" } : v === "weekday" ? { freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5], strategy: "strict" } : { freq: v, interval: 1, strategy: "strict" };
  rule.ends = { type: "never" }; rule.resetChecklist = true; rule.occurrence = 1;
  const patch = { recurrence: QuickAdd.repeatDefaults(rule, S.settings) };
  if (!t.due && !t.start) patch.due = today();
  updateTask(t.id, patch);
}
const setOrNull = f => (t, v) => { updateTask(t.id, { [f]: v || null }); };
/** What a changed field of the drawer (data-f) does: f(task, its value, the element); false: nothing changed, don't draw again. */
const FIELD_EDITS = {
  status: pickStatus,
  assignee(t, v) { updateTask(t.id, { assignee: ensurePerson(v) }); },
  projectId: setOrNull("projectId"), sectionId: setOrNull("sectionId"), areaId: setOrNull("areaId"), somedaySection: setOrNull("somedaySection"),
  bucket(t, v, el) { moveToBucket(t, el.dataset.view, v); },
  relStart(t, v) {
    if (!v) { updateTask(t.id, { relStart: null }); return; }
    const [a, u] = v.split(":");
    if (!t.due) toast("Set a due date first. The start is counted back from it."); else updateTask(t.id, { relStart: { amount: +a, unit: u } });
  },
  estimate(t, v) { updateTask(t.id, { estimate: v ? +v : null }); },
  estimateCustom(t, v) { updateTask(t.id, { estimate: v ? Math.max(1, +v) : null }); },
  remindMode(t, v) { updateTask(t.id, { remindMode: v }); },
  nagMin(t, v) { updateTask(t.id, { nagMin: +v || 0 }); },
  taskMode(t, v, el) { updateTask(t.id, { taskMode: el.checked ? "list" : "task" }); },
  stepDone(t, v, el) { const s = t.steps.find(x => x.id === el.dataset.sid); if (s) { s.done = el.checked; saveTask(t); } },
  "rec-preset": (t, v) => (v ? startRepeat(t, v) : false),
};
/** The same for the fields of the repeat editor: each changes the rule r (recPatch saves it). */
const REPEAT_EDITS = {
  "rec-interval": (r, v) => { r.interval = Math.max(1, +v || 1); },
  "rec-freq": (r, v) => { r.freq = v; delete r.byDay; delete r.byMonthDay; delete r.nthWeekday; delete r.lastWeekdayOfMonth; },
  "rec-mmode": (r, v, t) => { // how a monthly repeat picks its day, starting from the task's own date
    delete r.byMonthDay; delete r.nthWeekday; delete r.lastWeekdayOfMonth;
    const d = parseYmd(t.due || t.start || today());
    if (v === "days") r.byMonthDay = [d.getDate()];
    if (v === "nth") r.nthWeekday = { n: Math.min(4, Math.ceil(d.getDate() / 7)), wd: d.getDay() };
    if (v === "lastwd") r.lastWeekdayOfMonth = true;
  },
  "rec-mdays": (r, v) => { r.byMonthDay = v.split(/[,\s]+/).map(x => x.toLowerCase() === "last" ? -1 : parseInt(x, 10)).filter(x => x === -1 || (x >= 1 && x <= 31)); if (!r.byMonthDay.length) delete r.byMonthDay; },
  "rec-nth-n": (r, v) => { r.nthWeekday.n = +v; },
  "rec-nth-wd": (r, v) => { r.nthWeekday.wd = +v; },
  "rec-strategy": (r, v) => { r.strategy = v; },
  "rec-ends": (r, v) => { r.ends = v === "on" ? { type: "on", date: addMonths(today(), 3) } : v === "after" ? { type: "after", count: 5 } : { type: "never" }; },
  "rec-until": (r, v) => { r.ends = { type: "on", date: v }; },
  "rec-count": (r, v) => { r.ends = { type: "after", count: Math.max(1, +v || 1) }; },
  "rec-reset": (r, v, t, el) => { r.resetChecklist = el.checked; },
};
/* The drawer's input, change and keydown listeners, in the order js/tasks/drawer.js registers them on #drawer. */
const DRAWER_ON = [
  e => {
    const f = e.target.dataset.f; const t = cur(); if (!f || !t) return;
    if (["title", "notes", "location"].includes(f)) { t[f] = e.target.value; if (f === "title") autosize(e.target); saveTaskSoon(t); scheduleRender(); }
    else if (f === "stepText") { const s = t.steps.find(x => x.id === e.target.dataset.sid); if (s) { s.text = e.target.value; saveTaskSoon(t); } }
    else if (f === "percent") { t.percent = +e.target.value; $("#d-pctv").textContent = t.percent + "%"; saveTaskSoon(t); }
    if (e.target.id === "d-notes" && /\[\[$/.test(e.target.value.slice(0, e.target.selectionStart))) linkTaskPicker(e.target);
  },
  e => {
    const t = cur(), el = e.target; if (!t) return;
    if (el.id === "d-file") { uploadFiles(t, el.files); return; }
    const f = el.dataset.f; if (!f || ["title", "notes", "location", "stepText", "percent"].includes(f)) return; // those save while typing
    if (el.dataset.part) updateTask(t.id, { [f]: setDatePart(t, f, el.dataset.part, el.value) }, { explicitStatus: false });
    else if (REPEAT_EDITS[f]) recPatch(r => REPEAT_EDITS[f](r, el.value, t, el));
    else if (FIELD_EDITS[f] && FIELD_EDITS[f](t, el.value, el) === false) return;
    renderDrawer();
  },
  e => {
    const t = cur(); if (!t) return;
    if (e.key === "Enter" && e.target.id === "d-title") { e.preventDefault(); e.target.blur(); return; }
    if (e.key === "Enter" && e.target.id === "d-cmt" && (e.ctrlKey || e.metaKey) && e.target.value.trim()) { t.comments = (t.comments || []).concat([{ id: newId(), text: e.target.value.trim(), at: Date.now() }]); saveTask(t); renderDrawer(); return; }
    if (e.key !== "Enter") return;
    const val = e.target.value && e.target.value.trim();
    if (e.target.id === "d-newstep" && val) { t.steps = (t.steps || []).concat([{ id: newId(), text: val, done: false }]); saveTask(t); renderDrawer(); $("#d-newstep").focus(); }
    else if (e.target.id === "d-newctx" && val) { const c = ensureContext(val.replace(/\s+/g, "-")); if (!t.contexts.includes(c)) updateTask(t.id, { contexts: t.contexts.concat([c]) }); renderDrawer(); }
    else if (e.target.id === "d-newtag" && val && !(globalThis.TwTimers && TwTimers.refuseTag && TwTimers.refuseTag(val))) { const l = ensureTag(val.replace(/\s+/g, "-")); const lp = S.settings.projectLabels && t.projectId && S.projects[t.projectId]; if (lp && projectLabelList(lp).length && !projectLabelList(lp).includes(l)) { addProjectLabel(lp, l); saveProject(lp); } if (!t.tags.includes(l)) updateTask(t.id, { tags: t.tags.concat([l]) }); renderDrawer(); }
    else if (e.target.id === "d-linkurl" && val) linkAdd(t, val);
  },
  e => { if (e.target.id === "d-relq") { S.ui.relQuery = e.target.value; const pos = e.target.selectionStart; renderDrawer(); const el = $("#d-relq"); el.focus(); el.setSelectionRange(pos, pos); } },
  e => { if (e.target.id === "d-relkind") S.ui.relKind = e.target.value; },
];
/** Move task t to bucket bucketId of kanban view viewId, unless the bucket is at its card limit (toast); a done bucket completes it. */
function moveToBucket(t, viewId, bucketId) {
  const p = S.projects[t.projectId]; const v = p && (p.views || []).find(x => x.id === viewId); if (!v) return;
  const b = v.buckets.find(x => x.id === bucketId);
  const count = all().filter(x => x.projectId === p.id && (x.buckets || {})[v.id] === bucketId).length;
  if (b && b.limit && count >= b.limit && (t.buckets || {})[v.id] !== bucketId) { toast(I7("t.Thatcolumnisfulllimit", "That column is full (limit {limit}).", { limit: b.limit })); return; }
  t.buckets = Object.assign({}, t.buckets, { [v.id]: bucketId });
  if (bucketId === v.doneBucket && !isDoneStatus(t)) { saveTask(t); completeTask(t.id); }
  else if (bucketId !== v.doneBucket && isDoneStatus(t)) { saveTask(t); reopenTask(t.id); t.buckets[v.id] = bucketId; saveTask(t); }
  else saveTask(t);
}
/** Open the "Link a task" dialog for textarea: search tasks and projects and insert [[task:id|title]] (or a project link) at the caret. */
function linkTaskPicker(textarea) {
  S.ui.linkPick = true;
  openModal(String(html`<h2>Link a task</h2><p class="sub">${I7s("Inserts a link like [[task:id|title]] into the notes.")}</p><input class="ctl" id="lp-q" placeholder="${I7s("Search tasks and projects")}" aria-label="Search"><div id="lp-res" class="stack" style="gap:4px;margin-top:10px"></div><div class="row-btns"><button class="btn" data-act="close-modal">Cancel</button></div>`));
  const draw = () => { const v = $("#lp-q").value.toLowerCase(); const ts = all().filter(x => x.id !== S.openId && x.title.toLowerCase().includes(v)).slice(0, 8); const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.name.toLowerCase().includes(v)).slice(0, 4);
    $("#lp-res").innerHTML = String(html`${ts.map(x => html`<button class="choice" data-act="lp-pick" data-k="task" data-v="${x.id}"><b>${x.title}</b><span>Task</span></button>`)}${ps.map(p => html`<button class="choice" data-act="lp-pick" data-k="project" data-v="${p.id}"><b>${p.name}</b><span>Project</span></button>`)}`); };
  $("#lp-q").addEventListener("input", draw); draw();
  Hooks.emit("linkpicker:open", textarea); // js/notes/pages.js: pages too
}
DRAWER_H["lp-pick"] = el => {
  const t = cur(); if (!t) return closeModal(); const kind = el.dataset.k; const o = kind === "task" ? S.tasks[el.dataset.v] : S.projects[el.dataset.v];
  const token = `[[${kind}:${el.dataset.v}|${(o.title || o.name).replace(/[\]|]/g, "")}]]`;
  t.notes = (t.notes || "").replace(/\[\[$/, "") + ((t.notes || "").endsWith("[[") ? "" : (t.notes ? " " : "")) + token; saveTask(t); closeModal(); renderDrawer();
};
DRAWER_H["d-link-task"] = () => { (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "edit"; if (!$("#d-notes")) renderDrawer(); linkTaskPicker($("#d-notes")); };
DRAWER_H["d-notes-mode"] = (el, e, c) => { (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = c.v; renderDrawer(); if (c.v === "edit") { const n = $("#d-notes"); if (n) n.focus(); } };
DRAWER_H["d-clear"] = (el, e, c) => { updateTask(S.openId, { [c.v]: null, ...(c.v === "due" ? { relStart: null } : {}) }); renderDrawer(); };
DRAWER_H["d-prio"] = (el, e, c) => { updateTask(S.openId, { priority: +c.v }); renderDrawer(); };
DRAWER_H["d-energy"] = (el, e, c) => { const t = cur(); updateTask(t.id, { energy: t.energy === c.v ? null : c.v }); renderDrawer(); };
DRAWER_H["d-ctx"] = (el, e, c) => { const t = cur(); updateTask(t.id, { contexts: t.contexts.includes(c.v) ? t.contexts.filter(x => x !== c.v) : t.contexts.concat([c.v]) }); renderDrawer(); };
DRAWER_H["d-tag"] = (el, e, c) => { const t = cur(); updateTask(t.id, { tags: t.tags.includes(c.v) ? t.tags.filter(x => x !== c.v) : t.tags.concat([c.v]) }); renderDrawer(); };
DRAWER_H["d-color"] = (el, e, c) => { updateTask(S.openId, { color: c.v || null }); renderDrawer(); };
DRAWER_H["d-cover"] = (el, e, c) => { const t = cur(); updateTask(t.id, { coverId: t.coverId === c.v ? null : c.v }); renderDrawer(); };
DRAWER_H["del-step"] = (el, e, c) => { const t = cur(); t.steps = t.steps.filter(s => s.id !== c.v); saveTask(t); renderDrawer(); };
DRAWER_H["link-del"] = (el, e, c) => { const t = cur(); t.links.splice(+c.v, 1); saveTask(t); renderDrawer(); };
DRAWER_H["rec-clear"] = () => { updateTask(S.openId, { recurrence: null }); renderDrawer(); };
DRAWER_H["rec-day"] = (el, e, c) => recPatch(r => { const d = +c.v; r.byDay = (r.byDay || []).includes(d) ? r.byDay.filter(x => x !== d) : (r.byDay || []).concat([d]).sort(); if (!r.byDay.length) delete r.byDay; });
DRAWER_H["rem-add"] = el => {
  const t = cur(); const k = el.dataset.k, v = el.dataset.v;
  const r = /** @type {any} */ (k === "abs" ? { id: newId(), type: "abs", at: v } : { id: newId(), type: "rel", anchor: k.slice(4), offsetMin: +v });
  updateTask(t.id, { reminders: (t.reminders || []).concat([r]) }); renderDrawer(); toast("Reminder added");
};
DRAWER_H["rem-custom"] = () => { const v = $("#d-rem-custom").value; if (!v) { toast("Pick a date and time first."); return; } const t = cur(); updateTask(t.id, { reminders: (t.reminders || []).concat([{ id: newId(), type: "abs", at: v.slice(0, 16) }]) }); renderDrawer(); };
DRAWER_H["rem-del"] = (el, e, c) => { const t = cur(); updateTask(t.id, { reminders: t.reminders.filter(r => r.id !== c.v) }); renderDrawer(); };
DRAWER_H["rel-add"] = (el, e, c) => { relateTasks(S.openId, c.v, ($("#d-relkind") || {}).value || "related"); S.ui.relQuery = ""; renderDrawer(); };
DRAWER_H["rel-del"] = el => { unrelateTasks(S.openId, el.dataset.v, el.dataset.k); renderDrawer(); };
DRAWER_H["cmt-del"] = (el, e, c) => { const t = cur(); t.comments = t.comments.filter(x => x.id !== c.v); saveTask(t); renderDrawer(); };
/* Edit a comment in place (Plane): Markdown text, an "edited" marker; Ctrl/Cmd+Enter saves, Escape cancels. */
DRAWER_H["cmt-edit"] = (el, e, c) => { S.ui.cmtEdit = c.v; renderDrawer(); setTimeout(() => { const ta = /** @type {HTMLTextAreaElement} */ (document.getElementById("d-cmt-edit")); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }, 0); };
DRAWER_H["cmt-cancel"] = () => { S.ui.cmtEdit = null; renderDrawer(); };
DRAWER_H["cmt-save"] = (el, e, c) => { const t = cur(); const ta = document.getElementById("d-cmt-edit"); const cm = t && (t.comments || []).find(x => x.id === (c.v || (ta && ta.dataset.v))); if (!cm || !ta) return; const v = ta.value.trim(); S.ui.cmtEdit = null; if (v && v !== cm.text) { t.comments = t.comments.map(x => (x.id === cm.id ? Object.assign({}, x, { text: v, editedAt: Date.now() }) : x)); saveTask(t); } renderDrawer(); };
DRAWER_H["cmt-order"] = () => { S.ui.cmtNewest = !S.ui.cmtNewest; renderDrawer(); };
DRAWER_H["d-menu"] = () => { S.ui.drawerMenu = !S.ui.drawerMenu; renderDrawer(); };
DRAWER_H["d-dup"] = () => { const c = duplicateTaskAction(S.openId); S.ui.drawerMenu = false; if (c) openDrawer(c.id); };
DRAWER_H["d-archive"] = () => { archiveTask(S.openId); S.ui.drawerMenu = false; renderDrawer(); };
DRAWER_H["d-cancel"] = () => { cancelTask(S.openId); S.ui.drawerMenu = false; renderDrawer(); };
DRAWER_H["d-trash"] = () => trashTask(S.openId);
DRAWER_H["d-restore"] = () => { restoreTask(S.openId); renderDrawer(); };
DRAWER_H["d-skip"] = () => { skipOccurrence(S.openId); closeDrawer(); };
DRAWER_H["d-cancel-series"] = el => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = I7s("Confirm: cancel series"); return; } cancelSeries(S.openId); renderDrawer(); };
DRAWER_H["d-checklist-reset"] = () => { const t = cur(); t.steps = (t.steps || []).map(s => ({ ...s, done: false })); if (isDoneStatus(t)) reopenTask(t.id); else saveTask(t); S.ui.drawerMenu = false; renderDrawer(); toast("Checklist reset"); };
DRAWER_H["d-backdate"] = () => { S.ui.backdate = true; S.ui.drawerMenu = false; renderDrawer(); };
DRAWER_H["d-backdate-x"] = () => { S.ui.backdate = false; renderDrawer(); };
DRAWER_H["d-backdate-ok"] = () => { const v = $("#d-backdate").value; S.ui.backdate = false; if (v) completeTask(S.openId, { completedAt: Engine.toDate(v.slice(0, 16)) }); renderDrawer(); };
DRAWER_H["d-to-project"] = () => {
  const t = cur(); S.ui.drawerMenu = false;
  const p = createProject({ name: t.title, areaId: t.areaId || null, notes: t.notes || "" });
  (t.steps || []).forEach((s, i) => createTask({ title: s.text, projectId: p.id, status: s.done ? "done" : "next", completedAt: s.done ? Date.now() : null, order: i, ...(s.who && { assignee: s.who }), ...(s.due && { due: s.due }) }, { implicitStatus: true }));
  const snapshot = clone(t); trashTask(t.id, { silent: true });
  toast(`Created project “${p.name}”${(t.steps || []).length ? ` with ${t.steps.length} tasks` : ""}`, () => { Store.place("tasks", snapshot); snapshot.deletedAt = null; saveTask(snapshot); purgeProject(p.id); projectTasks(p.id).forEach(x => purgeTask(x.id)); });
  go("project-" + p.id);
};
/** A git branch name for an item: its key and its title in lower case, letters and digits joined by hyphens (accents dropped),
 *  at most 60 characters: "web-12-fix-the-login-page". A pull request from a branch named so is linked to the item
 *  (js/plane/importers.js matches the key). docs/benchmarks/GAPS-INDUSTRY.md row T4; test/industry-gaps.smoke.js IG-02. */
const taskBranchName = (key, title) => { const slug = String(title || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, ""); return (String(key).toLowerCase() + (slug ? "-" + slug : "")).slice(0, 60).replace(/-$/, ""); };
DRAWER_H["copy-branch"] = () => { const t = cur(); const p = S.projects[t.projectId]; const s = taskBranchName(`${p.identifier}-${t.num}`, t.title); Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(s)).then(() => toast(I7("t.Copied", "Copied {s}", { s: s })), () => toast(s)); };
DRAWER_H["copy-ident"] = () => { const t = cur(); const p = S.projects[t.projectId]; const s = `${p.identifier}-${t.num}`; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(s)).then(() => toast(I7("t.Copied", "Copied {s}", { s: s })), () => toast(s)); };
DRAWER_H["myday-toggle"] = (el, e, c) => { const t = c.task; updateTask(t.id, { myDay: VS(t, "myDay") === today() ? null : today() }); renderDrawer(); };
DRAWER_H["ai-steps"] = async el => {
  const t = cur(); if (!CAP.sample || !t) return;
  el.disabled = true; el.innerHTML = `${ic("spark")}Thinking…`;
  try {
    const list = await CAP.sample.json(`You help someone plan tasks with Getting Things Done. Break this task into 3 to 7 short, concrete, physical steps. Start each with a verb and keep each under 80 characters. Reply with only a JSON array of strings.\n\nTask: ${t.title}${t.notes ? "\nNotes: " + t.notes.slice(0, 1500) : ""}${(t.steps || []).length ? "\nSteps they already have (don't repeat): " + t.steps.map(s => s.text).join("; ") : ""}`, { modelTier: "quick" });
    const arr = Array.isArray(list) ? list.filter(x => typeof x === "string" && x.trim()).slice(0, 10) : [];
    if (!arr.length) throw { code: "empty" };
    S.ui.aiSteps = arr; openModal(String(html`<h2>${I7s("Suggested steps")}</h2><p class="sub">Pick the steps to add to “${t.title}”.</p><div class="stack">${arr.map((s, i) => html`<label class="switch"><input type="checkbox" checked data-ai-step="${i}"><span>${s}</span></label>`)}</div><div class="row-btns"><button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="ai-steps-apply">${I7s("Add selected")}</button></div>`));
  } catch (e) { aiError(e); } finally { if (el.isConnected) { el.disabled = false; el.innerHTML = String(html`${icH("spark")}${I7s("Suggest steps")}`); } }
};
DRAWER_H["ai-steps-apply"] = () => { const t = cur(); const picks = $$("[data-ai-step]:checked").map(x => S.ui.aiSteps[+x.dataset.aiStep]); t.steps = (t.steps || []).concat(picks.map(x => ({ id: newId(), text: x.slice(0, 200), done: false }))); saveTask(t); closeModal(); renderDrawer(); };
/** Toast why AI suggestions failed (not granted on this page, rate limited, or a general retry message). */
function aiError(e) { const c = e && e.code; toast(c === "not_granted" ? I7s("AI suggestions are turned off for this page. You can allow them from the page's permissions.") : c === "rate_limited" ? I7s("Too many AI requests right now. Try again in a minute.") : I7s("Couldn't get suggestions this time. Try again.")); }
DRAWER_H["del-file"] = (el, e, c) => {
  if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.innerHTML = String(html`<span style="font-size:12px;color:var(--p1)">${I7s("Remove?")}</span>`); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("x"); } }, 3000); return; }
  const t = cur(); t.attachments = (t.attachments || []).filter(a => a.id !== c.v); if (t.coverId === c.v) t.coverId = null; saveTask(t); renderDrawer();
  if (CAP.assets) Promise.resolve(CAP.assets.delete(c.v)).catch(() => {});
};
/** An activity entry's value as text: project name, status, priority label, dates, lists joined, "none" for empty. */
function actValue(field, v) {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return LX("w9a.actNone", "none");
  if (field === "projectId") return (S.projects[v] || {}).name || "a deleted project";
  if (field === "status") return STATUS[v] || v;
  if (field === "priority") return prioLabel(v) || LX("w9a.actNone", "none");
  if (["due", "start", "end", "reviewAt"].includes(field)) return fmtWhen(v);
  if (field === "estimate") return fmtEst(v);
  if (field === "completedAt") return new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  if (field === "recurrence") return Recur.describe(v);
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") return "changed";
  return String(v).slice(0, 60);
}
/** "Due date changed from <b>x</b> to <b>y</b>" in the UI language (the values are escaped and set in bold). */
function actChangedHTML(a) {
  const mark = ["\u0001F\u0001", "\u0001A\u0001", "\u0001B\u0001"];
  const part = x => (x === mark[0] ? I7s(ACT_LABEL[a.field] || a.field) : x === mark[1] ? html`<b>${actValue(a.field, a.from)}</b>` : x === mark[2] ? html`<b>${actValue(a.field, a.to)}</b>` : x);
  return html`${I7("actChanged", "{field} changed from {from} to {to}", { field: mark[0], from: mark[1], to: mark[2] }).split(/(\u0001[FAB]\u0001)/).map(part)}`;
}
/** The drawer's Activity: the task's changes filtered by kind (all / status / other), the last six unless all are shown; "" without history. */
function activityFeed(t) {
  const f = S.ui.actFilter || "all"; const items = (t.activity || []).filter(a => f === "all" || (f === "status" ? a.field === "status" : a.field !== "status"));
  if (!(t.activity || []).length) return "";
  const shown = S.ui.actAll ? items : items.slice(-6);
  return html`<details class="activity" ${S.ui.actOpen ? "open" : ""}><summary data-act="act-open">${I7("activityN", "Activity ({n})", { n: t.activity.length })}</summary><div class="hstack" style="margin:6px 0">${[["all", "All"], ["updates", "Updates"], ["status", "Status"]].map(([k, l]) => html`<button class="chip btnchip ${f === k ? "on" : ""}" data-act="act-filter" data-v="${k}">${I7s(l)}</button>`)}</div>
    ${items.length > shown.length ? html`<button class="more-toggle" data-act="act-all">${I7("actShowAll", "Show all {n}", { n: items.length })}</button>` : ""}
    ${shown.slice().reverse().map(a => html`<div class="cmt"><span class="when">${new Date(a.at).toLocaleString()}${a.by && a.by !== "you" && a.field !== "ai" ? ` · ${I7("actBy", "by {name}", { name: a.by })}` : ""}</span><span>${a.field === "created" ? (a.to ? I7("actCreatedAs", "Created as {what}", { what: a.to }) : I7s("Created")) : a.field === "ai" ? LX("w9a.actAi", "Made or changed with AI ({model})", { model: String(a.to || "AI") }) : a.field === "deleted" ? I7s("Moved to Trash") : actChangedHTML(a)}</span></div>`)}</details>`;
}
DRAWER_H["act-filter"] = (el, e, c) => { S.ui.actFilter = c.v; S.ui.actOpen = true; renderDrawer(); };
DRAWER_H["act-all"] = () => { S.ui.actAll = true; S.ui.actOpen = true; renderDrawer(); };
DRAWER_H["act-open"] = (el, e) => { S.ui.actOpen = !el.parentElement.open; };

/* -- editor groups, quick dates, copy actions, completion time -- */
DRAWER_H["d-sec"] = (el, e, c) => {
  const st = dsecState(); const sec = el.closest(".dsec"); const open = sec ? sec.classList.contains("open") : false;
  st[c.v] = !open; try { localStorage.setItem(DSEC_KEY, JSON.stringify(st)); } catch (err) { /* storage full or blocked: it holds until the page closes */ }
  renderDrawer();
  if (!open) { const n = $(`#drawer .dsec[data-dsec="${c.v}"]`); if (n && n.scrollIntoView) n.scrollIntoView({ block: "nearest" }); }
};
DRAWER_H["d-qdate"] = el => {
  const t = cur(); if (!t) return; const f = el.dataset.f, k = el.dataset.v;
  if (k === "clear") updateTask(t.id, { [f]: null, ...(f === "due" ? { relStart: null } : {}) }, { explicitStatus: false });
  else updateTask(t.id, { [f]: qdateValue(k, t[f]) }, { explicitStatus: false });
  renderDrawer();
};
DRAWER_H["d-copy-title"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(t.title, DT("drawer.copiedTitle")); renderDrawer(); };
DRAWER_H["d-copy-details"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(taskDetailsText(t), DT("drawer.copiedDetails")); renderDrawer(); };
/** Copy task ID (Mindwtr): the id for [[task:id]] links, the CLI and the API. */
DRAWER_H["d-copy-id"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(t.id, LX("r10t.copiedId", "Task ID copied")); renderDrawer(); };
DRAWER_H["d-copy-link"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(taskLink(t.id), DT("drawer.copiedLink")); renderDrawer(); };
DRAWER_H["d-done-edit"] = () => { const t = cur(); if (!t || !t.completedAt) return; S.ui.drawerMenu = false; S.ui.doneEdit = t.id; renderDrawer(); const i = $("#d-done-at"); if (i) i.focus(); };
DRAWER_H["d-done-x"] = () => { S.ui.doneEdit = null; renderDrawer(); };
DRAWER_H["d-done-save"] = () => {
  const t = cur(); const v = ($("#d-done-at") || {}).value; S.ui.doneEdit = null;
  if (t && v) {
    let ms = Engine.toDate(v.slice(0, 16)).getTime(); if (ms > Date.now()) ms = Date.now();
    const prev = t.completedAt; logActivity(t, "completedAt", prev, ms); t.completedAt = ms; saveTask(t);
    toast(DT("drawer.completedChanged", 0, { when: new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) }), () => { t.completedAt = prev; saveTask(t); });
    sweep();
  }
  renderDrawer();
};
// The styles of this file's markup, loaded with it (start-up CSS in js/tasks/drawer.js until 2026-12).
addStyle(`
  .dsec-sum{margin-left:auto;font-weight:400;text-transform:none;letter-spacing:0;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .d-datecol{display:flex;flex-direction:column;gap:6px;min-width:0}
  .qdates{display:flex;flex-wrap:wrap;gap:4px}
  .d-done-at{background:none;border:0;padding:0;color:inherit;font:inherit;text-decoration:underline dotted;cursor:pointer}
  .d-done-at:hover{color:var(--accent)}
  .d-archived{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .d-archived span{flex:1 1 160px}
`);
