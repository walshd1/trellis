/* Trellis task detail drawer
 * Loads at start-up (an index.html script).
 * ACT handlers: att-open, lp-pick, d-link-task, d-notes-mode, d-clear, d-prio, d-energy, d-ctx, d-tag, d-color,
 *   d-cover, del-step, link-del, rec-clear, rec-day, rem-add, rem-custom, rem-del, rel-add, rel-del, cmt-del,
 *   cmt-edit, cmt-cancel, cmt-save, cmt-order, d-menu, d-dup, d-archive, d-cancel, d-trash, d-restore, d-skip,
 *   d-cancel-series, d-checklist-reset, d-backdate, d-backdate-x, d-backdate-ok, d-to-project, copy-ident,
 *   myday-toggle, ai-steps, ai-steps-apply, del-file, act-filter, act-all, act-open, d-sec, d-qdate, d-copy-title,
 *   d-copy-details, d-copy-link, d-copy-id, d-done-edit, d-done-x, d-done-save. Registers: Layer points: act:lp-pick,
 *   act:cmt-del. Strings: drawer.*, plx.*, w9a.*.
 * Tests: ui-interact.smoke.js, wave9-ai.smoke.js.
 */
"use strict";
const WD_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/* renderDrawer's extension points (app/CONTRACT.md section 5): DRAWER_BEFORE fns(task) run last-pushed first, before the
   drawer is drawn; DRAWER_AFTER fns(task, drawerEl) run in push order once it is drawn (or closed: no task). */
const DRAWER_BEFORE = [], DRAWER_AFTER = [];
let drawerDepth = 0; // renderDrawer calls in progress (1 = the outer one): an entry keeps state per level
/** Open the task drawer on task id (Hooks "drawer:open" first), resetting its menu and relation search; draws it and schedules a render. */
function openDrawer(id) { Hooks.emit("drawer:open", id); S.openId = id; $("#drawer").hidden = false; $("#scrim").hidden = false; S.ui.drawerMenu = false; S.ui.relQuery = ""; renderDrawer(); scheduleRender(); }
/** Open for editing (Shift+Enter, Vim e, Emacs Ctrl+E): notes as an editor whatever "Notes open in" says, caret in the title. */
function openTaskEdit(id) { const nm = S.ui.notesMode || (S.ui.notesMode = {}); if (nm[id] !== "rich") nm[id] = "edit"; openDrawer(id); setTimeout(() => { const x = $("#d-title"); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); }
/** Close the drawer: Hooks "drawer:close", save a pending debounced edit, clear S.openId, hide it, then Hooks "drawer:closed". */
function closeDrawer() { Hooks.emit("drawer:close", S.openId); const t = S.tasks[S.openId]; if (t && debTimers[t.id]) saveTask(t); S.openId = null; $("#drawer").hidden = true; $("#scrim").hidden = true; scheduleRender(); Hooks.emit("drawer:closed"); }
/** "Title | address" (val is trimmed): = /^(.+?)\s*\|\s*(\S+)$/ without its quadratic backtracking. */
const pipeLink = v => { const w = v.search(/\s\S*$/); let i = w < 0 ? -1 : v.slice(0, w).trimEnd().length - 1; if (!(i > 0 && v[i] === "|")) { const j = v.indexOf("|", Math.max(w + 1, 1)); i = j > 0 && j < v.length - 1 ? j : -1; } return i > 0 ? [v, v.slice(0, i), v.slice(i + 1).trim()] : null; };
/* Links: "Title | address" and [Title](address) keep that title; a bare web address is its own label and, with the page-title
   lookup on (js/tasks/link-titles.js; per device, asked once), takes the page's title while the label still reads the address. */
function linkAdd(t, val) {
  const m = /^\[([^\]]+)\]\((\S+)\)$/.exec(val) || pipeLink(val), url = m ? m[2] : val, bare = !m && /^https?:\/\/\S+$/i.test(val), id = newId();
  t.links = (t.links || []).concat([{ id, title: m ? m[1].trim() : bare ? url : url.replace(/^https?:\/\//, "").slice(0, 80), url }]); saveTask(t); renderDrawer();
  if (bare) W13C.whenLook(() => W13C.lookupLabel(url).then(title => { const o = S.tasks[t.id], l = o && (o.links || []).find(x => x.id === id); if (title && l && l.title === url) updateTask(o.id, { links: o.links.map(x => (x === l ? Object.assign({}, l, { title }) : x)) }); }));
}
/* Attachments open through att-open: a data: address is never a link (W13D.safeHref) but a blob: copy; types a browser could
   run as a page (HTML, SVG, XML…) are downloaded, never opened. */
const ATT_VIEW = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|(audio|video)\/[\w.+-]+|text\/plain)$/;
/* stored types are untrusted: one bare type/subtype or octet-stream (R19-05, CONTRACT "Safe links") */
const attMime = t => { t = String(t || "").split(";")[0].trim().toLowerCase(); return /^[a-z0-9][\w.+-]*\/[a-z0-9][\w.+-]*$/.test(t) ? t : "application/octet-stream"; };
const attView = t => ATT_VIEW.test(attMime(t));
/* PDF <object>s over local sources embed a PDF-typed copy (R19-09) */
const pdfData = s => (/^https?:/i.test(s) ? `data="${esc(s)}"` : `data-pdf="${esc(s)}"`);
/** Load the drawer's PDF previews: each object[data-pdf] gets its file as a blob URL typed application/pdf (once). */
const pdfObjs = () => document.querySelectorAll("object[data-pdf]").forEach(o => { const s = o.dataset.pdf; o.removeAttribute("data-pdf"); fetch(s).then(r => r.blob()).then(b => { o.data = URL.createObjectURL(new Blob([b], { type: "application/pdf" })); }, () => {}); });
/** The opening <a> of an attachment link: a safe href for viewable types (else "#"), opened through att-open in a new tab. */
const attA = (a, src) => `<a href="${esc((!/^data:/i.test(src) && attView(a.type) && W13D.safeHref(src)) || "#")}" data-act="att-open" data-v="${esc(a.id)}" target="_blank" rel="noopener">`;
/** Open an attachment in a new tab: a data: URL becomes a blob URL (types that can't be viewed safely as a download), text shown as plain text. */
function attOpen(src, name, type) {
  const m = /^data:([^;,]*)(?![^;,])([^,]*),/i.exec(src = String(src || ""));
  if (m) { const v = src.slice(m[0].length); type = m[1]; src = URL.createObjectURL(new Blob([/;base64/i.test(m[2]) ? Uint8Array.from(atob(v), c => c.charCodeAt(0)) : decodeURIComponent(v)], { type: !attView(type) ? "application/octet-stream" : /^text/i.test(type) ? "text/plain;charset=utf-8" : attMime(type) })); setTimeout(() => URL.revokeObjectURL(src), 6e4); }
  if (!W13D.safeHref(src)) return;
  if (attView(type)) { const w = window.open(src, "_blank"); if (w) w.opener = null; return; }
  const x = document.createElement("a"); x.href = src; x.download = name || "file"; x.target = "_blank"; x.rel = "noopener"; /* R19-07 */ document.body.appendChild(x); x.click(); x.remove();
}
ACT["att-open"] = el => { let a = null; Object.values(S.tasks).concat(Object.values(S.projects)).some(o => (a = ((o && o.attachments) || []).find(x => x.id === el.dataset.v))); if (el.dataset.src || a) attOpen(el.dataset.src || attSrc(a), a && a.name, a && a.type); };
const dPart = s => (s ? s.slice(0, 10) : ""), tPart = s => (s && s.length > 10 ? s.slice(11, 16) : "");
/** A date field of the drawer: date and time inputs for field f of task t, an optional hint and, with quick, the quick-date chips. */
function dateField(label, f, t, hint, quick) {
  return `<label for="d-${f}">${label}</label><div class="${quick ? "d-datecol" : "hstack"}">${quick ? `<div class="hstack">` : ""}<input id="d-${f}" type="date" class="ctl" data-f="${f}" data-part="date" value="${dPart(t[f])}" ${hint ? `title="${esc(hint)}"` : ""}><input type="time" class="ctl" data-f="${f}" data-part="time" value="${tPart(t[f])}" aria-label="${esc(I7("fieldTime", "{label} time", { label: I7s(label) }))}" style="flex:0 1 112px;min-width:96px">${t[f] ? `<button class="icon-btn sm" data-act="d-clear" data-v="${f}" aria-label="${esc(I7("clearField", "Clear {label}", { label: I7s(label) }))}">${ic("x")}</button>` : ""}</div>${quick ? `${qdateChips(f, t)}</div>` : ""}`;
}
/* i18n with English fallback (strings are listed for the i18n owner; missing keys fall back here) */
const DT = (k, fb, v) => { let r = null; try { if (typeof t === "function") r = t(k, v); else if (typeof I18n !== "undefined") r = I18n.t(k, v); } catch (e) {} return r && r !== k ? r : String(fb || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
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
  return `<div class="qdates" role="group" aria-label="${esc(DT("drawer.q.label"))}">${QDATES.filter(([k]) => k !== "clear" || t[f]).map(([k, key, fb]) => `<button class="chip btnchip ${k !== "clear" && cur && dPart(qdateValue(k, "")) === cur ? "on" : ""}" data-act="d-qdate" data-f="${f}" data-v="${k}">${esc(I7s(DT(key, fb)))}</button>`).join("")}</div>`;
}
/* Collapsible editor groups (Basic, Scheduling, Organization, Details); open state remembered on this device */
const DSEC_KEY = "trellis.drawer.sections";
/** The drawer's open / closed sections ({key: bool}), read once from localStorage into S.ui.dsec. */
function dsecState() { if (S.ui.dsec) return S.ui.dsec; let v = {}; try { v = SafeJSON.or(localStorage.getItem(DSEC_KEY), {}) || {}; } catch (e) {} return (S.ui.dsec = v); }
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
  return `<section class="dsec ${open ? "open" : ""}" data-dsec="${key}"><button type="button" class="dsec-h" data-act="d-sec" data-v="${key}" aria-expanded="${open}">${ic("arrowr")}<span class="dsec-t">${esc(title)}</span>${!open && summary ? `<span class="dsec-sum">${esc(summary)}</span>` : ""}</button>${open ? `<div class="dsec-b">${body}</div>` : ""}</section>`;
}
/** The drawer's Repeat editor: a preset select when the task doesn't repeat, else frequency, interval, weekdays, monthly mode, strategy, ends and the next dates. */
function recurEditor(t) {
  const r = t.recurrence;
  const ends = (r && r.ends) || { type: "never" }; // round 11 (Taskwarrior bug 6): a rule stored without ends (API, sync) never ends
  if (!r) return `<div class="hstack"><select class="ctl" data-f="rec-preset" aria-label="Repeat"><option value="">Doesn't repeat</option><option value="day">Daily</option><option value="weekday">Weekdays</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option><option value="custom">${esc(I7s("Custom…"))}</option></select></div>`;
  const monthMode = r.freq !== "month" ? "" : r.nthWeekday ? "nth" : r.lastWeekdayOfMonth ? "lastwd" : (r.byMonthDay && r.byMonthDay.length) ? "days" : "same";
  const occ = typeof Recur !== "undefined" && (t.due || t.start || t.reviewAt) ? Recur.occurrences(t, today(), addDays(today(), 400), 3) : [];
  return `<div class="sec-row">
    <div class="hstack"><span>${esc(I7s("Every"))}</span><input type="number" min="1" max="999" class="ctl" style="flex:0 0 64px;min-width:0" data-f="rec-interval" value="${r.interval || 1}" aria-label="Interval"><select class="ctl" data-f="rec-freq" aria-label="Unit">${["hour", "day", "week", "month", "year"].map(u => `<option value="${u}" ${r.freq === u ? "selected" : ""}>${typeof W9A !== "undefined" && W9A.unitLabel ? esc(W9A.unitLabel(u, r.interval)) : u + ((r.interval || 1) > 1 ? "s" : "")}</option>`).join("")}</select><button class="icon-btn sm" data-act="rec-clear" aria-label="${esc(I7s("Stop repeating"))}">${ic("x")}</button></div>
    ${r.freq === "week" ? `<div class="hstack">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="chip btnchip ${(r.byDay || []).includes(d) ? "on" : ""}" data-act="rec-day" data-v="${d}">${WD_SHORT[d]}</button>`).join("")}</div>` : ""}
    ${r.freq === "month" ? `<div class="hstack"><select class="ctl" data-f="rec-mmode" aria-label="${esc(I7s("Monthly on"))}"><option value="same" ${monthMode === "same" ? "selected" : ""}>${esc(I7s("Same day each month"))}</option><option value="days" ${monthMode === "days" ? "selected" : ""}>${esc(I7s("On days…"))}</option><option value="nth" ${monthMode === "nth" ? "selected" : ""}>${esc(I7s("On the nth weekday"))}</option><option value="lastwd" ${monthMode === "lastwd" ? "selected" : ""}>${esc(I7s("Last weekday (Mon–Fri)"))}</option></select>
      ${monthMode === "days" ? `<input class="ctl" data-f="rec-mdays" value="${esc((r.byMonthDay || []).map(d => d === -1 ? "last" : d).join(", "))}" placeholder="${esc(I7s("1, 16, last"))}" aria-label="${esc(I7s("Days of month"))}">` : ""}
      ${monthMode === "nth" ? `<select class="ctl" data-f="rec-nth-n" aria-label="${esc(I7s("Which"))}">${[[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [-1, I7s("Last")]].map(([v, l]) => `<option value="${v}" ${r.nthWeekday.n === v ? "selected" : ""}>${l}</option>`).join("")}</select><select class="ctl" data-f="rec-nth-wd" aria-label="${esc(I7s("Weekday"))}">${WD_SHORT.map((l, i) => `<option value="${i}" ${r.nthWeekday.wd === i ? "selected" : ""}>${l}</option>`).join("")}</select>` : ""}</div>` : ""}
    <div class="hstack"><select class="ctl" data-f="rec-strategy" aria-label="${esc(I7s("Schedule type"))}"><option value="strict" ${r.strategy === "strict" ? "selected" : ""}>${esc(I7s("Fixed schedule (skip missed)"))}</option><option value="fluid" ${r.strategy === "fluid" ? "selected" : ""}>${esc(I7s("Repeat after completion"))}</option><option value="exact" ${r.strategy === "exact" ? "selected" : ""}>${esc(I7s("Add interval to current dates"))}</option><option value="defer" ${r.strategy === "defer" ? "selected" : ""}>${esc(I7s("Defer another (start counted from completion)"))}</option></select></div>
    <div class="hstack"><select class="ctl" data-f="rec-ends" aria-label="${esc(I7s("Ends"))}"><option value="never" ${ends.type === "never" ? "selected" : ""}>${esc(I7s("Never ends"))}</option><option value="on" ${ends.type === "on" ? "selected" : ""}>${esc(I7s("Ends on date"))}</option><option value="after" ${ends.type === "after" ? "selected" : ""}>${esc(I7s("Ends after"))}</option></select>
      ${ends.type === "on" ? `<input type="date" class="ctl" data-f="rec-until" value="${esc(ends.date || "")}" aria-label="End date">` : ""}${ends.type === "after" ? `<input type="number" min="1" class="ctl" style="flex:0 0 70px;min-width:0" data-f="rec-count" value="${ends.count || 5}" aria-label="${esc(I7s("Occurrences"))}"><span>${esc(I7s("times"))}</span>` : ""}</div>
    <label class="switch"><input type="checkbox" data-f="rec-reset" ${r.resetChecklist !== false ? "checked" : ""}><span>${esc(I7s("Reset checklist for the next occurrence"))}</span></label>
    <div class="muted" style="font-size:12px">${esc(typeof Recur !== "undefined" ? Recur.describe(r) : "")}${typeof W9A !== "undefined" && W9A.recurTail ? esc(W9A.recurTail(r.occurrence, occ.map(fmtDate))) : `${r.occurrence ? ` · occurrence ${r.occurrence}` : ""}${occ.length ? ` · then ${occ.map(fmtDate).join(", ")}` : ""}`}</div>
    <div class="hstack">${r.strategy !== "fluid" ? `<button class="btn sm" data-act="d-skip">Skip this occurrence</button>` : ""}${typeof repeatControlsHTML === "function" ? repeatControlsHTML(t) : ""}<button class="btn sm" data-act="d-cancel-series">${esc(I7s("Cancel series"))}</button></div></div>`;
}
/** The drawer's Reminders editor: active reminder times, quick presets (in 1 hour, tomorrow 9:00, next week), relative and absolute reminders and nag settings. */
function remindersEditor(t) {
  const times = activeReminderTimes(t).filter(x => !x.nag);
  const own = t.reminders || [];
  const T = today(); const presets = [[I7s("In 1 hour"), "abs", stamp(new Date(Date.now() + 3600e3))], [I7s("Tomorrow 9:00"), "abs", `${addDays(T, 1)}T09:00`], ["Next week", "abs", `${nextWeekdayStr(T, S.settings.weekStart ?? 1)}T09:00`]];
  if (hasTime(t.due)) [[-5, "5 min"], [-15, "15 min"], [-30, "30 min"], [-60, "1 hour"], [-1440, "1 day"], [-2880, "2 days"], [-10080, "1 week"]].forEach(([m, l]) => presets.push([I7("beforeDue", "{t} before due", { t: I7s(l) }), "rel-due", m]));
  if (hasTime(t.start)) [[-5, "5 min"], [-15, "15 min"], [-30, "30 min"], [-60, "1 hour"]].forEach(([m, l]) => presets.push([`${l} before start`, "rel-start", m]));
  if (hasTime(t.end)) presets.push([I7s("At end time"), "rel-end", 0]);
  return `<div class="sec-row">
    ${own.map(r => { const x = times.find(y => y.key === r.id); return `<div class="rem-row">${ic("bell")}<span style="flex:1">${r.type === "abs" ? esc(fmtWhen(r.at)) : esc(relLabel(r)) + (x ? ` <span class="muted">(${esc(fmtWhen(x.at))})</span>` : ` <span class="muted">(needs a timed ${esc(r.anchor)} date)</span>`)}</span><button class="icon-btn sm" data-act="rem-del" data-v="${r.id}" aria-label="Remove reminder">${ic("x")}</button></div>`; }).join("")}
    ${times.filter(x => ["start", "due"].includes(x.key)).map(x => `<div class="rem-row muted">${ic("bell")}<span>${esc(x.key === "due" ? I7s("At due time") : I7s("At start time"))} · ${esc(fmtWhen(x.at))} (${esc(I7("automatic", "automatic"))})</span></div>`).join("")}
    <div class="remind-presets">${presets.map(([l, k, v]) => `<button class="chip btnchip" data-act="rem-add" data-k="${k}" data-v="${v}">${esc(l)}</button>`).join("")}</div>
    <div class="hstack"><input type="datetime-local" class="ctl" id="d-rem-custom" aria-label="${esc(I7s("Custom reminder time"))}"><button class="btn sm" data-act="rem-custom">Add</button></div>
    <div class="hstack"><select class="ctl" data-f="remindMode" aria-label="${esc(I7s("Reminder mode"))}">${[["default", I7s("Use default reminders")], ["send", I7s("Always remind at start and due")], ["start", I7s("Start time only")], ["due", I7s("Due time only")], ["skip", I7s("No reminders for this task")]].map(([v, l]) => `<option value="${v}" ${(t.remindMode || "default") === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      <select class="ctl" data-f="nagMin" aria-label="${esc(I7s("Repeat after due"))}"><option value="0">${esc(I7s("Don't repeat after due"))}</option>${[5, 10, 15, 30, 60].map(m => `<option value="${m}" ${t.nagMin === m ? "selected" : ""}>${esc(I7("repeatEveryMin", "Repeat every {m} min after due", { m }))}</option>`).join("")}</select></div>
    ${S.settings.gcal ? `<div class="muted" style="font-size:12px">${Object.keys(t.calEvents || {}).length ? I7s("Upcoming reminders are on your Google Calendar.") : I7s("Not on Google Calendar yet.")}</div>` : ""}</div>`;
}
const nextWeekdayStr = (from, wd) => { const d = parseYmd(from); let diff = (wd - d.getDay() + 7) % 7; if (diff === 0) diff = 7; d.setDate(d.getDate() + diff); return ymd(d); };
/** The drawer's Relations editor: relations grouped by kind with remove buttons, and a search that adds a relation of the chosen kind. */
function relationsEditor(t) {
  const rels = t.relations || []; const q = (S.ui.relQuery || "").toLowerCase();
  const hits = q ? all().filter(x => x.id !== t.id && x.title.toLowerCase().includes(q)).slice(0, 6) : [];
  const groups = {}; rels.forEach(r => { (groups[r.kind] = groups[r.kind] || []).push(r); });
  return `<div class="sec-row">${Object.keys(groups).map(k => `<div><div class="muted" style="font-size:12px">${esc(Engine.RELATIONS[k] ? Engine.RELATIONS[k].label : k)}</div>${groups[k].map(r => { const o = S.tasks[r.taskId]; return `<div class="rel-row">${o ? `<a href="#" data-act="open" data-id="${o.id}" style="${isDoneStatus(o) || o.deletedAt ? "text-decoration:line-through" : ""}">${esc(o.title)}</a>` : `<span class="muted" style="flex:1">${esc(I7s("Deleted task"))}</span>`}<button class="icon-btn sm" data-act="rel-del" data-k="${k}" data-v="${r.taskId}" aria-label="${esc(I7s("Remove relation"))}">${ic("x")}</button></div>`; }).join("")}</div>`).join("")}
    <div class="hstack"><select class="ctl" id="d-relkind" aria-label="Relation type">${Object.entries(Engine.RELATIONS).map(([k, v]) => `<option value="${k}" ${(S.ui.relKind || S.settings.defaultRelation || "related") === k ? "selected" : ""}>${v.label}</option>`).join("")}</select><input class="ctl" id="d-relq" placeholder="Find a task to link…" value="${esc(S.ui.relQuery || "")}" aria-label="Find a task"></div>
    ${hits.map(h => `<button class="chip btnchip" data-act="rel-add" data-v="${h.id}">${esc(h.title.slice(0, 50))}</button>`).join("")}</div>`;
}
/** Chips for the [[task:…]] / [[project:…]] links in the notes (missing targets marked); "" when there are none. */
function notesPreview(t) {
  const links = [...(t.notes || "").matchAll(/\[\[(task|project):([a-z0-9]+)(?:\|([^\]]+))?\]\]/gi)];
  if (!links.length) return "";
  return `<div class="hstack" style="margin-top:6px">${links.map(m => { const kind = m[1].toLowerCase(); const o = kind === "task" ? S.tasks[m[2]] : S.projects[m[2]]; const gone = !o || o.deletedAt; return `<button class="chip btnchip" ${gone ? "disabled" : kind === "task" ? `data-act="open" data-id="${m[2]}"` : `data-act="nav" data-route="project-${m[2]}"`} style="${gone ? "text-decoration:line-through" : ""}">${ic(kind === "task" ? "link" : "folder")}${esc(m[3] || (o && (o.title || o.name)) || "Missing")}</button>`; }).join("")}</div>`;
}
function renderDrawer() { return RenderPass.pass(() => { drawerDepth++; try { return drawRender(); } finally { drawerDepth--; } }); } // the render pass outermost (js/core/core.js RenderPass)
/** Draw the drawer for S.openId (DRAWER_BEFORE last pushed first, then the sections, DRAWER_SECTIONS and DRAWER_AFTER in push order); closes it when the task is gone. */
function drawRender() {
  for (let i = DRAWER_BEFORE.length - 1; i >= 0; i--) { try { DRAWER_BEFORE[i](S.tasks[S.openId]); } catch (e) { console.error(e); } }
  const t = S.tasks[S.openId]; const dr = $("#drawer");
  if (!t) { closeDrawer(); DRAWER_AFTER.forEach(f => { try { f(t, dr); } catch (e) { console.error(e); } }); return; }
  const T = today(); const p = S.projects[t.projectId]; const st = S.settings;
  const ro = p && p.status === "archived" && !p.cancelled && !p.completedAt && p.archivedAt ? true : false;
  const projOpts = activeProjects().concat(p && !activeProjects().includes(p) ? [p] : []).sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${x.id}" ${x.id === t.projectId ? "selected" : ""}>${esc(x.name)}</option>`).join("");
  const done = isDoneStatus(t);
  const ident = p && p.identifier && t.num ? `${p.identifier}-${t.num}` : "";
  dr.innerHTML = `<div class="d-top"><span class="chip">${esc(t.deletedAt ? I7s("In Trash") : STATUS[t.status])}${t.cancelled ? " · " + esc(I7("cancelledLc", "cancelled")) : ""}</span>${ident ? `<button class="chip btnchip mono" data-act="copy-ident" title="${esc(I7s("Copy identifier"))}">${esc(ident)}</button>` : ""}<span class="sp"></span>
      <button class="icon-btn tog focus ${VS(t, "focused") ? "on" : ""}" data-act="focus" data-id="${t.id}" aria-label="Today's Focus" title="Today's Focus">${ic("focus")}</button>
      <button class="icon-btn tog star ${t.starred ? "on" : ""}" data-act="star" data-id="${t.id}" aria-label="Important">${ic("star")}</button>
      <button class="icon-btn" data-act="d-menu" aria-label="More actions">${ic("dots")}</button>
      <button class="icon-btn" data-act="close-drawer" aria-label="Close details">${ic("x")}</button></div>
    ${S.ui.drawerMenu ? `<div class="menu" style="right:12px;top:52px">
      <button data-act="d-copy-title">${ic("copy")}${esc(DT("drawer.copyTitle"))}</button>
      <button data-act="d-copy-details">${ic("note")}${esc(DT("drawer.copyDetails"))}</button>
      <button data-act="d-copy-link">${ic("link")}${esc(DT("drawer.copyLink"))}</button>
      <button data-act="d-copy-id">${ic("copy")}${esc(LX("r10t.copyId", "Copy task ID"))}</button>
      <hr>
      <button data-act="d-dup">${ic("copy")}Duplicate</button>
      ${isDoneStatus(t) && t.completedAt ? `<button data-act="d-done-edit">${ic("history")}${esc(DT("drawer.editCompleted"))}</button>` : `<button data-act="d-backdate">${ic("history")}Complete as of an earlier time…</button>`}
      ${t.status !== "archived" ? `<button data-act="d-archive">${ic("archive")}Archive</button>` : ""}
      ${!t.cancelled ? `<button data-act="d-cancel">${ic("x")}Cancel task</button>` : ""}
      <button data-act="d-checklist-reset">${ic("steps")}${esc(I7s("Reset checklist"))}</button>
      <button data-act="d-to-project">${ic("folder")}Create project from task</button>
      <hr>${t.deletedAt ? `<button data-act="d-restore">${ic("review")}${esc(I7s("Restore from Trash"))}</button>` : `<button class="danger" data-act="d-trash">${ic("trash")}Move to Trash</button>`}</div>` : ""}
    ${S.ui.doneEdit === t.id && t.completedAt ? `<div class="banner" style="margin:10px 16px 0">${esc(DT("drawer.completedAt"))} <input type="datetime-local" id="d-done-at" class="ctl" value="${stamp(new Date(t.completedAt))}" max="${nowStr()}" style="width:auto"> <button class="btn sm primary" data-act="d-done-save">${esc(DT("drawer.save"))}</button> <button class="btn sm" data-act="d-done-x">${esc(DT("drawer.cancel"))}</button></div>` : ""}
    ${S.ui.backdate ? `<div class="banner" style="margin:10px 16px 0">Completed at <input type="datetime-local" id="d-backdate" class="ctl" value="${nowStr()}" style="width:auto"> <button class="btn sm primary" data-act="d-backdate-ok">Complete</button> <button class="btn sm" data-act="d-backdate-x">Cancel</button></div>` : ""}
    ${ro ? `<div class="banner" style="margin:10px 16px 0">${esc(I7s("This project is archived, so its tasks are read-only."))}</div>` : ""}
    ${!ro && t.status === "archived" && !t.deletedAt ? `<div class="banner d-archived" style="margin:10px 16px 0">${ic("archive")}<span>${esc(t.cancelled ? DT("drawer.archivedCancelled") : DT("drawer.archivedRo"))}</span><button class="btn sm" data-act="hist-restore" data-id="${t.id}">${esc(DT("drawer.restoreInbox"))}</button></div>` : ""}
    <div class="d-body" ${ro || (t.status === "archived" && !t.deletedAt) ? "inert" : ""}>
      <div class="d-title"><button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="Complete" style="${done ? `background:var(--${prioClass(t.priority)});color:var(--surface)` : ""}">${ic("check")}</button><textarea id="d-title" data-f="title" data-qa-suggest="apply" rows="1" aria-label="Task title" autocomplete="off">${esc(t.title)}</textarea></div>
      <button class="myday-btn ${VS(t, "myDay") === T ? "on" : ""}" data-act="myday-toggle" data-id="${t.id}">${ic("sun")}${VS(t, "myDay") === T ? "Added to My Day" : "Add to My Day"}</button>
      ${(() => {
        const people = `<datalist id="peopleList">${(st.people || []).map(x => `<option value="${esc(x.name)}">`).join("")}</datalist>`;
        const kanbanCols = p ? (p.views || []).filter(v => v.kind === "kanban" && v.buckets && v.buckets.length) : [];
        const basic = `<div class="fields">
        <label for="d-status">Status</label><select id="d-status" class="ctl" data-f="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${t.status === k ? "selected" : ""}>${v}</option>`).join("")}</select>
        <label for="d-proj">Project</label><select id="d-proj" class="ctl" data-f="projectId"><option value="">No project</option>${projOpts}</select>
        ${p && (p.sections || []).length ? `<label for="d-sec">Section</label><select id="d-sec" class="ctl" data-f="sectionId"><option value="">No section</option>${p.sections.map(s => `<option value="${s.id}" ${t.sectionId === s.id ? "selected" : ""}>${esc(s.title || s.name || "Untitled section")}</option>`).join("")}</select>` : ""}
        ${!p ? `<label for="d-area">Area</label><select id="d-area" class="ctl" data-f="areaId"><option value="">No area</option>${visibleAreas().map(a => `<option value="${a.id}" ${t.areaId === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select>` : ""}
        <label>Contexts</label><div class="hstack">${allContexts().map(c => `<button class="chip btnchip ${(t.contexts || []).includes(c) ? "on" : ""}" data-act="d-ctx" data-v="${esc(c)}">@${esc(c)}</button>`).join("")}<input class="ctl" id="d-newctx" placeholder="+ context" style="flex:0 1 110px;min-width:90px;padding:2px 8px;border-radius:999px" aria-label="New context"></div>
        <label>Tags</label><div class="hstack">${taskLabelChoices(t).map(l => `<button class="chip btnchip ${(t.tags || []).includes(l) ? "on" : ""}" data-act="d-tag" data-v="${esc(l)}" style="color:${esc(tagInk(l))}">#${esc(l)}</button>`).join("")}<input class="ctl" id="d-newtag" placeholder="+ tag" style="flex:0 1 110px;min-width:90px;padding:2px 8px;border-radius:999px" aria-label="New tag"></div>
        ${st.priorities ? `<label>Priority</label><div class="seg">${prioChoices().map(([v, l]) => `<button class="${(t.priority || 0) === v || (st.priorityStyle === "todoist" && v === 0 && t.priority === 1) ? "on" : ""} prio ${prioClass(v)}" data-act="d-prio" data-v="${v}">${l}</button>`).join("")}</div>` : ""}
        </div>`;
        const sched = `<div class="fields">
        ${dateField("Due", "due", t, null, true)}
        ${dateField(DT("drawer.planned"), "planned", t, DT("drawer.plannedHint"), true)}
        ${dateField("Start / defer", "start", t, I7s("Hidden from Focus and Next Actions until this date"), true)}
        <label>Start lead</label><div class="hstack"><select class="ctl" data-f="relStart" aria-label="${esc(I7s("Start relative to due"))}"><option value="">${esc(I7s("Set start by hand"))}</option>${[[0, "day", I7s("On the due date")], [-1, "day", I7s("1 day before due")], [-2, "day", I7s("2 days before due")], [-3, "day", I7s("3 days before due")], [-1, "week", I7s("1 week before due")], [-2, "week", I7s("2 weeks before due")], [-1, "hour", I7s("1 hour before due")], [-3, "hour", I7s("3 hours before due")]].map(([a, u, l]) => `<option value="${a}:${u}" ${t.relStart && t.relStart.amount === a && t.relStart.unit === u ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        ${dateField("Review", "reviewAt", t, I7s("Tickler: shows in Review Due on this date"), true)}
        ${dateField("End", "end", t, I7s("Planned end of work (Gantt)"))}
        <label>Repeat</label>${recurEditor(t)}
        <label>Reminders</label>${remindersEditor(t)}
        </div>`;
        const org = `<div class="fields">
        <label for="d-assignee">${esc(t.status === "waiting" ? I7s("Waiting on") : I7s("Assigned to"))}</label><input id="d-assignee" class="ctl" data-f="assignee" list="peopleList" value="${esc(t.assignee || "")}" placeholder="Person">${people}
        <label>Energy</label><div class="seg">${["low", "medium", "high"].map(e => `<button class="${t.energy === e ? "on" : ""}" data-act="d-energy" data-v="${e}">${e}</button>`).join("")}</div>
        ${S.settings.estimates === false ? "" : `<label for="d-est">Time estimate</label><div class="hstack"><select id="d-est" class="ctl" data-f="estimate"><option value="">None</option>${ESTIMATES.map(m => `<option value="${m}" ${t.estimate === m ? "selected" : ""}>${m === 300 ? "4hr+" : fmtEst(m)}</option>`).join("")}${t.estimate && !ESTIMATES.includes(t.estimate) ? `<option value="${t.estimate}" selected>${fmtEst(t.estimate)} (custom)</option>` : ""}</select><input type="number" min="1" class="ctl" style="flex:0 0 90px;min-width:0" data-f="estimateCustom" placeholder="min" aria-label="Custom minutes"></div>`}
        <label for="d-loc">Location</label><input id="d-loc" class="ctl" data-f="location" value="${esc(t.location || "")}" placeholder="Where">
        <label>Colour</label><div class="swatches"><button class="swatch ${!t.color ? "on" : ""}" style="background:var(--surface-2)" data-act="d-color" data-v="" aria-label="${esc(I7s("No colour"))}"></button>${PALETTE.map(c => `<button class="swatch ${t.color === c ? "on" : ""}" style="background:${c}" data-act="d-color" data-v="${c}" aria-label="${esc(I7("colourHex", "Colour {hex}", { hex: c }))}"></button>`).join("")}</div>
        <label for="d-pct">Progress</label><div class="hstack"><input id="d-pct" type="range" min="0" max="100" step="10" data-f="percent" value="${t.percent || 0}" style="flex:1;accent-color:var(--accent)"><span class="mono" id="d-pctv" style="width:40px;text-align:right">${t.percent || 0}%</span></div>
        ${t.status === "someday" && (st.somedaySections || []).length ? `<label>${esc(I7s("Someday section"))}</label><select class="ctl" data-f="somedaySection"><option value="">Unsorted</option>${st.somedaySections.map(s => `<option value="${s.id}" ${t.somedaySection === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>` : ""}
        ${kanbanCols.map(v => `<label>${esc(v.title)} column</label><select class="ctl" data-f="bucket" data-view="${v.id}" aria-label="${esc(v.title)} column">${v.buckets.map(b => `<option value="${b.id}" ${(t.buckets || {})[v.id] === b.id ? "selected" : ""}>${esc(b.name)}${b.id === v.doneBucket ? " (done)" : ""}</option>`).join("")}</select>`).join("")}
        ${t.timeSpent ? `<label>${esc(I7s("Time spent"))}</label><span>${fmtEst(t.timeSpent)}</span>` : ""}
        </div>`;
        const steps = `<div><div class="section-t" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>Checklist${(t.steps || []).length ? ` <span class="mono">${t.steps.filter(s => s.done).length}/${t.steps.length}</span>` : ""}</span><span class="hstack"><label class="switch" style="font-size:12px;text-transform:none;letter-spacing:0"><input type="checkbox" data-f="taskMode" ${t.taskMode === "list" ? "checked" : ""}>List mode</label>${CAP.sample && aiOn() ? `<button class="btn sm ai-btn" data-act="ai-steps" style="text-transform:none;letter-spacing:0">${ic("spark")}${esc(I7s("Suggest steps"))}</button>` : ""}</span></div><div class="steps">${(t.steps || []).map(s => `<div class="step ${s.done ? "done" : ""}"><input type="checkbox" data-f="stepDone" data-sid="${s.id}" ${s.done ? "checked" : ""} aria-label="${esc(I7s("Step done"))}"><input type="text" data-f="stepText" data-sid="${s.id}" value="${esc(s.text)}" aria-label="${esc(I7s("Step"))}">${ACT["step-promote"] ? `<button class="icon-btn sm" data-act="step-promote" data-v="${s.id}" aria-label="${esc(I7s("Promote to task"))}" title="Promote to task">${ic("arrowr")}</button>` : ""}<button class="icon-btn sm" data-act="del-step" data-v="${s.id}" aria-label="${esc(I7s("Remove step"))}">${ic("x")}</button></div>`).join("")}
        <div class="step"><span style="width:16px;color:var(--accent)">${ic("plus")}</span><input type="text" id="d-newstep" placeholder="Add a step" aria-label="Add a step"></div></div></div>`;
        const notes = `<div>${(() => { const md = typeof notesMarkdownHTML === "function"; const nm = S.ui.notesMode || (S.ui.notesMode = {}); const preview = md && (t.notes || "").trim() && nm[t.id] !== "edit";
        return `<div class="section-t" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span>Notes</span><span class="hstack" style="text-transform:none;letter-spacing:0">${md && (t.notes || "").trim() ? `<span class="seg sm" role="group" aria-label="${esc(I7s("Notes view"))}"><button class="${preview ? "" : "on"}" data-act="d-notes-mode" data-v="edit" aria-pressed="${!preview}">Edit</button><button class="${preview ? "on" : ""}" data-act="d-notes-mode" data-v="preview" aria-pressed="${!!preview}">Preview</button></span>` : ""}${typeof dictationBtnHTML === "function" ? dictationBtnHTML("notes") : ""}<button class="btn sm" data-act="d-link-task">${ic("link")}Link a task</button></span></div>`
          + (preview ? `<div class="md-notes" id="d-notes-preview">${window.RTC ? RTC.hold(t, () => notesMarkdownHTML(t.notes)) : notesMarkdownHTML(t.notes)}</div>` : `<textarea class="notes" data-f="notes" id="d-notes" aria-label="Notes" placeholder="Add notes, links, details… Markdown works. Type [[ to link a task.">${esc(t.notes)}</textarea>${notesPreview(t)}`); })()}</div>`;
        const files = `<div><div class="section-t">Links & files</div><div class="files">${(t.links || []).map((l, i) => { const h = linkHref(l.url); return `<div class="link-row">${ic("link")}<a ${h ? `href="${esc(h)}"` : ""} target="_blank" rel="noopener">${esc(l.title || l.url)}</a><button class="icon-btn sm" data-act="link-del" data-v="${i}" aria-label="Remove link">${ic("x")}</button></div>`; }).join("")}
        ${(t.attachments || []).map(a => { const src = typeof attSrc === "function" ? attSrc(a) : "/_blob/" + a.id; return `<div class="file">${/^image\//.test(a.type) ? `<img src="${esc(src)}" alt="">` : /^audio\//.test(a.type || "") && typeof attSrc === "function" ? `<audio controls preload="none" src="${esc(src)}"></audio>` : ic("clip")}${attA(a, src)}${esc(a.name)}</a><span class="sz">${fmtSize(a.size)}</span>${/^image\//.test(a.type) ? `<button class="chip btnchip ${t.coverId === a.id ? "on" : ""}" data-act="d-cover" data-v="${esc(a.id)}">${esc(I7s("Cover"))}</button>` : ""}<button class="icon-btn sm" data-act="del-file" data-v="${esc(a.id)}" aria-label="Remove file">${ic("x")}</button></div>`; }).join("")}
        <div class="hstack"><input class="ctl" id="d-linkurl" placeholder="Paste a link and press Enter" aria-label="Add link">${CAP.assets || typeof localAttach === "function" ? `<label class="btn sm" style="cursor:pointer">${ic("clip")}<span id="d-file-l">Attach</span><input type="file" id="d-file" multiple hidden></label>` : ""}</div></div></div>`;
        const rels = `<div><div class="section-t">Relations</div>${relationsEditor(t)}</div>`;
        const cmts = `<div><div class="section-t" style="display:flex;justify-content:space-between"><span>Comments${(t.comments || []).length ? ` (${t.comments.length})` : ""}</span>${(t.comments || []).length > 1 ? `<button class="btn sm" data-act="cmt-order" style="text-transform:none;letter-spacing:0">${esc(S.ui.cmtNewest ? I7s("Newest first") : I7s("Oldest first"))}</button>` : ""}</div>
        <div class="stack" style="gap:8px">${(S.ui.cmtNewest ? (t.comments || []).slice().reverse() : (t.comments || [])).map(c => S.ui.cmtEdit === c.id ? `<div class="cmt cmt-editing"><span class="when">${esc(new Date(c.at).toLocaleString())}<button class="icon-btn sm" data-act="cmt-del" data-v="${c.id}" aria-label="Delete comment" style="display:inline-flex;margin-left:6px">${ic("x")}</button></span><textarea id="d-cmt-edit" class="ctl" rows="3" data-v="${c.id}" aria-label="${esc(LX("plx.editComment", "Edit comment"))}">${esc(c.text)}</textarea><div class="hstack"><button class="btn sm primary" data-act="cmt-save" data-v="${c.id}">${esc(LX("plx.save", "Save"))}</button><button class="btn sm" data-act="cmt-cancel">${esc(LX("plx.cancel", "Cancel"))}</button></div></div>`
          : `<div class="cmt"><span class="when">${esc(new Date(c.at).toLocaleString())}${c.editedAt ? ` · <span class="cmt-edited">${esc(LX("plx.edited", "edited"))}</span>` : ""}${c.voice ? "" : `<button class="icon-btn sm" data-act="cmt-edit" data-v="${c.id}" aria-label="${esc(LX("plx.editComment", "Edit comment"))}" style="display:inline-flex;margin-left:6px">${ic("edit")}</button>`}<button class="icon-btn sm" data-act="cmt-del" data-v="${c.id}" aria-label="Delete comment" style="display:inline-flex;margin-left:6px">${ic("x")}</button></span><span class="cmt-body">${mdFallback(c.text || "")}</span></div>`).join("")}
        ${activityFeed(t)}
        <textarea class="notes" id="d-cmt" style="min-height:56px" placeholder="Add a comment (Ctrl+Enter to post)" aria-label="Add a comment"></textarea></div></div>`;
        const filled = {
          scheduling: !!(t.due || t.planned || t.start || t.reviewAt || t.end || t.recurrence || (t.reminders || []).length || t.relStart),
          organization: !!(t.assignee || t.energy || t.estimate || t.location || t.color || t.percent || t.timeSpent || (t.status === "someday" && t.somedaySection)),
          details: true,
        };
        return `<div class="dsecs">${dsec("basic", DT("drawer.sec.basic"), true, basic)}${dsec("scheduling", DT("drawer.sec.scheduling"), filled.scheduling, sched, dsecSummary("scheduling", t))}${dsec("organization", DT("drawer.sec.organization"), filled.organization, org, dsecSummary("organization", t))}${dsec("details", DT("drawer.sec.details"), filled.details, steps + notes + files + rels + cmts, dsecSummary("details", t))}</div>
        ${typeof integrationDrawerHTML === "function" ? integrationDrawerHTML(t) : ""}
        ${DRAWER_SECTIONS.map(fn => { try { return fn(t) || ""; } catch (e) { console.error(e); return ""; } }).join("")}`;
      })()}
    </div>
    <div class="d-foot"><span>${esc(I7("drCreatedOn", "Created {date}", { date: calLong(ymd(new Date(t.createdAt)), {}) }))}${t.completedAt ? ` · <button class="d-done-at" data-act="d-done-edit" title="${esc(DT("drawer.editCompleted"))}">${esc(DT("drawer.doneAt", 0, { when: new Date(t.completedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) }))}</button>` : ""}${t.pushCount ? ` · ${esc(I7("drPostponed", "postponed {n}×", { n: t.pushCount }))}` : ""}</span>${t.deletedAt ? `<button class="btn sm" data-act="d-restore">${ic("review")}${esc(I7s("Restore"))}</button>` : `<button class="btn sm danger" data-act="d-trash">${ic("trash")}${esc(I7s("Delete"))}</button>`}</div>`;
  autosize($("#d-title"));
  DRAWER_AFTER.forEach(f => { try { f(t, dr); } catch (e) { console.error(e); } });
}
function autosize(el) { if (!el) return; el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
const dr = () => $("#drawer");
const cur = () => S.tasks[S.openId];
/** Task t's field f with its date or time part replaced by v ("YYYY-MM-DD[THH:MM]"); null when there is no date. */
function setDatePart(t, f, part, v) {
  const d = part === "date" ? v : dPart(t[f]); const tm = part === "time" ? v : tPart(t[f]);
  if (!d) return null;
  return tm ? `${d}T${tm}` : d;
}
/** Change the open task's repeat rule with fn (starting from the weekly defaults when it has none), save and redraw the drawer. */
function recPatch(fn) { const t = cur(); const r = clone(t.recurrence || QuickAdd.repeatDefaults({ freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } }, S.settings)); fn(r); updateTask(t.id, { recurrence: r }); renderDrawer(); }
document.addEventListener("DOMContentLoaded", () => {
  const D = dr();
  D.addEventListener("input", e => {
    const f = e.target.dataset.f; const t = cur(); if (!f || !t) return;
    if (["title", "notes", "location"].includes(f)) { t[f] = e.target.value; if (f === "title") autosize(e.target); saveTaskSoon(t); scheduleRender(); }
    else if (f === "stepText") { const s = t.steps.find(x => x.id === e.target.dataset.sid); if (s) { s.text = e.target.value; saveTaskSoon(t); } }
    else if (f === "percent") { t.percent = +e.target.value; $("#d-pctv").textContent = t.percent + "%"; saveTaskSoon(t); }
    if (e.target.id === "d-notes" && /\[\[$/.test(e.target.value.slice(0, e.target.selectionStart))) linkTaskPicker(e.target);
  });
  D.addEventListener("change", e => {
    const t = cur(); if (!t) return;
    if (e.target.id === "d-file") { uploadFiles(t, e.target.files); return; }
    const f = e.target.dataset.f; if (!f || ["title", "notes", "location", "stepText", "percent"].includes(f)) return;
    const v = e.target.value;
    if (e.target.dataset.part) { updateTask(t.id, { [f]: setDatePart(t, f, e.target.dataset.part, v) }, { explicitStatus: false }); }
    else if (f === "status") { if (v === "done") completeTask(t.id); else if (isDoneStatus(t) && v !== "archived") { reopenTask(t.id); updateTask(t.id, { status: v }); } else updateTask(t.id, { status: v }); }
    else if (f === "assignee") updateTask(t.id, { assignee: ensurePerson(v) });
    else if (f === "projectId") updateTask(t.id, { projectId: v || null });
    else if (f === "sectionId") updateTask(t.id, { sectionId: v || null });
    else if (f === "areaId") updateTask(t.id, { areaId: v || null });
    else if (f === "somedaySection") updateTask(t.id, { somedaySection: v || null });
    else if (f === "bucket") moveToBucket(t, e.target.dataset.view, v);
    else if (f === "relStart") { if (!v) updateTask(t.id, { relStart: null }); else { const [a, u] = v.split(":"); if (!t.due) { toast("Set a due date first. The start is counted back from it."); } else updateTask(t.id, { relStart: { amount: +a, unit: u } }); } }
    else if (f === "estimate") updateTask(t.id, { estimate: v ? +v : null });
    else if (f === "estimateCustom") updateTask(t.id, { estimate: v ? Math.max(1, +v) : null });
    else if (f === "remindMode") updateTask(t.id, { remindMode: v });
    else if (f === "nagMin") updateTask(t.id, { nagMin: +v || 0 });
    else if (f === "taskMode") updateTask(t.id, { taskMode: e.target.checked ? "list" : "task" });
    else if (f === "stepDone") { const s = t.steps.find(x => x.id === e.target.dataset.sid); if (s) { s.done = e.target.checked; saveTask(t); } }
    else if (f === "rec-preset") { if (!v) return; const rule = v === "custom" ? { freq: "week", interval: 2, strategy: "strict" } : v === "weekday" ? { freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5], strategy: "strict" } : { freq: v, interval: 1, strategy: "strict" }; rule.ends = { type: "never" }; rule.resetChecklist = true; rule.occurrence = 1; const patch = { recurrence: QuickAdd.repeatDefaults(rule, S.settings) }; if (!t.due && !t.start) patch.due = today(); updateTask(t.id, patch); }
    else if (f === "rec-interval") recPatch(r => { r.interval = Math.max(1, +v || 1); });
    else if (f === "rec-freq") recPatch(r => { r.freq = v; delete r.byDay; delete r.byMonthDay; delete r.nthWeekday; delete r.lastWeekdayOfMonth; });
    else if (f === "rec-mmode") recPatch(r => { delete r.byMonthDay; delete r.nthWeekday; delete r.lastWeekdayOfMonth; const a = t.due || t.start || today(); if (v === "days") r.byMonthDay = [parseYmd(a).getDate()]; if (v === "nth") { const d = parseYmd(a); r.nthWeekday = { n: Math.min(4, Math.ceil(d.getDate() / 7)), wd: d.getDay() }; } if (v === "lastwd") r.lastWeekdayOfMonth = true; });
    else if (f === "rec-mdays") recPatch(r => { r.byMonthDay = v.split(/[,\s]+/).map(x => x.toLowerCase() === "last" ? -1 : parseInt(x, 10)).filter(x => x === -1 || (x >= 1 && x <= 31)); if (!r.byMonthDay.length) delete r.byMonthDay; });
    else if (f === "rec-nth-n") recPatch(r => { r.nthWeekday.n = +v; });
    else if (f === "rec-nth-wd") recPatch(r => { r.nthWeekday.wd = +v; });
    else if (f === "rec-strategy") recPatch(r => { r.strategy = v; });
    else if (f === "rec-ends") recPatch(r => { r.ends = v === "on" ? { type: "on", date: addMonths(today(), 3) } : v === "after" ? { type: "after", count: 5 } : { type: "never" }; });
    else if (f === "rec-until") recPatch(r => { r.ends = { type: "on", date: v }; });
    else if (f === "rec-count") recPatch(r => { r.ends = { type: "after", count: Math.max(1, +v || 1) }; });
    else if (f === "rec-reset") recPatch(r => { r.resetChecklist = e.target.checked; });
    renderDrawer();
  });
  D.addEventListener("keydown", e => {
    const t = cur(); if (!t) return;
    if (e.key === "Enter" && e.target.id === "d-title") { e.preventDefault(); e.target.blur(); return; }
    if (e.key === "Enter" && e.target.id === "d-cmt" && (e.ctrlKey || e.metaKey) && e.target.value.trim()) { t.comments = (t.comments || []).concat([{ id: newId(), text: e.target.value.trim(), at: Date.now() }]); saveTask(t); renderDrawer(); return; }
    if (e.key !== "Enter") return;
    const val = e.target.value && e.target.value.trim();
    if (e.target.id === "d-newstep" && val) { t.steps = (t.steps || []).concat([{ id: newId(), text: val, done: false }]); saveTask(t); renderDrawer(); $("#d-newstep").focus(); }
    else if (e.target.id === "d-newctx" && val) { const c = ensureContext(val.replace(/\s+/g, "-")); if (!t.contexts.includes(c)) updateTask(t.id, { contexts: t.contexts.concat([c]) }); renderDrawer(); }
    else if (e.target.id === "d-newtag" && val && !(globalThis.TW2 && TW2.refuseTag && TW2.refuseTag(val))) { const l = ensureTag(val.replace(/\s+/g, "-")); const lp = S.settings.projectLabels && t.projectId && S.projects[t.projectId]; if (lp && projectLabelList(lp).length && !projectLabelList(lp).includes(l)) { addProjectLabel(lp, l); saveProject(lp); } if (!t.tags.includes(l)) updateTask(t.id, { tags: t.tags.concat([l]) }); renderDrawer(); }
    else if (e.target.id === "d-linkurl" && val) linkAdd(t, val);
  });
  D.addEventListener("input", e => { if (e.target.id === "d-relq") { S.ui.relQuery = e.target.value; const pos = e.target.selectionStart; renderDrawer(); const el = $("#d-relq"); el.focus(); el.setSelectionRange(pos, pos); } });
  D.addEventListener("change", e => { if (e.target.id === "d-relkind") S.ui.relKind = e.target.value; });
});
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
  openModal(`<h2>Link a task</h2><p class="sub">${esc(I7s("Inserts a link like [[task:id|title]] into the notes."))}</p><input class="ctl" id="lp-q" placeholder="${esc(I7s("Search tasks and projects"))}" aria-label="Search"><div id="lp-res" class="stack" style="gap:4px;margin-top:10px"></div><div class="row-btns"><button class="btn" data-act="close-modal">Cancel</button></div>`);
  const draw = () => { const v = $("#lp-q").value.toLowerCase(); const ts = all().filter(x => x.id !== S.openId && x.title.toLowerCase().includes(v)).slice(0, 8); const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.name.toLowerCase().includes(v)).slice(0, 4);
    $("#lp-res").innerHTML = ts.map(x => `<button class="choice" data-act="lp-pick" data-k="task" data-v="${x.id}"><b>${esc(x.title)}</b><span>Task</span></button>`).join("") + ps.map(p => `<button class="choice" data-act="lp-pick" data-k="project" data-v="${p.id}"><b>${esc(p.name)}</b><span>Project</span></button>`).join(""); };
  $("#lp-q").addEventListener("input", draw); draw();
  Hooks.emit("linkpicker:open", textarea); // js/notes/pages.js: pages too
}
ACT["lp-pick"] = el => {
  const t = cur(); if (!t) return closeModal(); const kind = el.dataset.k; const o = kind === "task" ? S.tasks[el.dataset.v] : S.projects[el.dataset.v];
  const token = `[[${kind}:${el.dataset.v}|${(o.title || o.name).replace(/[\]|]/g, "")}]]`;
  t.notes = (t.notes || "").replace(/\[\[$/, "") + ((t.notes || "").endsWith("[[") ? "" : (t.notes ? " " : "")) + token; saveTask(t); closeModal(); renderDrawer();
};
actLayers("lp-pick");
ACT["d-link-task"] = () => { (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "edit"; if (!$("#d-notes")) renderDrawer(); linkTaskPicker($("#d-notes")); };
ACT["d-notes-mode"] = (el, e, c) => { (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = c.v; renderDrawer(); if (c.v === "edit") { const n = $("#d-notes"); if (n) n.focus(); } };
ACT["d-clear"] = (el, e, c) => { updateTask(S.openId, { [c.v]: null, ...(c.v === "due" ? { relStart: null } : {}) }); renderDrawer(); };
ACT["d-prio"] = (el, e, c) => { updateTask(S.openId, { priority: +c.v }); renderDrawer(); };
ACT["d-energy"] = (el, e, c) => { const t = cur(); updateTask(t.id, { energy: t.energy === c.v ? null : c.v }); renderDrawer(); };
ACT["d-ctx"] = (el, e, c) => { const t = cur(); updateTask(t.id, { contexts: t.contexts.includes(c.v) ? t.contexts.filter(x => x !== c.v) : t.contexts.concat([c.v]) }); renderDrawer(); };
ACT["d-tag"] = (el, e, c) => { const t = cur(); updateTask(t.id, { tags: t.tags.includes(c.v) ? t.tags.filter(x => x !== c.v) : t.tags.concat([c.v]) }); renderDrawer(); };
ACT["d-color"] = (el, e, c) => { updateTask(S.openId, { color: c.v || null }); renderDrawer(); };
ACT["d-cover"] = (el, e, c) => { const t = cur(); updateTask(t.id, { coverId: t.coverId === c.v ? null : c.v }); renderDrawer(); };
ACT["del-step"] = (el, e, c) => { const t = cur(); t.steps = t.steps.filter(s => s.id !== c.v); saveTask(t); renderDrawer(); };
ACT["link-del"] = (el, e, c) => { const t = cur(); t.links.splice(+c.v, 1); saveTask(t); renderDrawer(); };
ACT["rec-clear"] = () => { updateTask(S.openId, { recurrence: null }); renderDrawer(); };
ACT["rec-day"] = (el, e, c) => recPatch(r => { const d = +c.v; r.byDay = (r.byDay || []).includes(d) ? r.byDay.filter(x => x !== d) : (r.byDay || []).concat([d]).sort(); if (!r.byDay.length) delete r.byDay; });
ACT["rem-add"] = el => {
  const t = cur(); const k = el.dataset.k, v = el.dataset.v;
  const r = k === "abs" ? { id: newId(), type: "abs", at: v } : { id: newId(), type: "rel", anchor: k.slice(4), offsetMin: +v };
  updateTask(t.id, { reminders: (t.reminders || []).concat([r]) }); renderDrawer(); toast("Reminder added");
};
ACT["rem-custom"] = () => { const v = $("#d-rem-custom").value; if (!v) { toast("Pick a date and time first."); return; } const t = cur(); updateTask(t.id, { reminders: (t.reminders || []).concat([{ id: newId(), type: "abs", at: v.slice(0, 16) }]) }); renderDrawer(); };
ACT["rem-del"] = (el, e, c) => { const t = cur(); updateTask(t.id, { reminders: t.reminders.filter(r => r.id !== c.v) }); renderDrawer(); };
ACT["rel-add"] = (el, e, c) => { relateTasks(S.openId, c.v, ($("#d-relkind") || {}).value || "related"); S.ui.relQuery = ""; renderDrawer(); };
ACT["rel-del"] = el => { unrelateTasks(S.openId, el.dataset.v, el.dataset.k); renderDrawer(); };
ACT["cmt-del"] = (el, e, c) => { const t = cur(); t.comments = t.comments.filter(x => x.id !== c.v); saveTask(t); renderDrawer(); };
actLayers("cmt-del");
/* Edit a comment in place (Plane): Markdown text, an "edited" marker; Ctrl/Cmd+Enter saves, Escape cancels. */
ACT["cmt-edit"] = (el, e, c) => { S.ui.cmtEdit = c.v; renderDrawer(); setTimeout(() => { const ta = document.getElementById("d-cmt-edit"); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }, 0); };
ACT["cmt-cancel"] = () => { S.ui.cmtEdit = null; renderDrawer(); };
ACT["cmt-save"] = (el, e, c) => { const t = cur(); const ta = document.getElementById("d-cmt-edit"); const cm = t && (t.comments || []).find(x => x.id === (c.v || (ta && ta.dataset.v))); if (!cm || !ta) return; const v = ta.value.trim(); S.ui.cmtEdit = null; if (v && v !== cm.text) { t.comments = t.comments.map(x => (x.id === cm.id ? Object.assign({}, x, { text: v, editedAt: Date.now() }) : x)); saveTask(t); } renderDrawer(); };
document.addEventListener("keydown", e => { if (!e.target || e.target.id !== "d-cmt-edit") return; if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); ACT["cmt-cancel"](); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ACT["cmt-save"](e.target, e, { v: e.target.dataset.v }); } }, true);
ACT["cmt-order"] = () => { S.ui.cmtNewest = !S.ui.cmtNewest; renderDrawer(); };
ACT["d-menu"] = () => { S.ui.drawerMenu = !S.ui.drawerMenu; renderDrawer(); };
ACT["d-dup"] = () => { const c = duplicateTaskAction(S.openId); S.ui.drawerMenu = false; if (c) openDrawer(c.id); };
ACT["d-archive"] = () => { archiveTask(S.openId); S.ui.drawerMenu = false; renderDrawer(); };
ACT["d-cancel"] = () => { cancelTask(S.openId); S.ui.drawerMenu = false; renderDrawer(); };
ACT["d-trash"] = () => trashTask(S.openId);
ACT["d-restore"] = () => { restoreTask(S.openId); renderDrawer(); };
ACT["d-skip"] = () => { skipOccurrence(S.openId); closeDrawer(); };
ACT["d-cancel-series"] = el => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = I7s("Confirm: cancel series"); return; } cancelSeries(S.openId); renderDrawer(); };
ACT["d-checklist-reset"] = () => { const t = cur(); t.steps = (t.steps || []).map(s => ({ ...s, done: false })); if (isDoneStatus(t)) reopenTask(t.id); else saveTask(t); S.ui.drawerMenu = false; renderDrawer(); toast("Checklist reset"); };
ACT["d-backdate"] = () => { S.ui.backdate = true; S.ui.drawerMenu = false; renderDrawer(); };
ACT["d-backdate-x"] = () => { S.ui.backdate = false; renderDrawer(); };
ACT["d-backdate-ok"] = () => { const v = $("#d-backdate").value; S.ui.backdate = false; if (v) completeTask(S.openId, { completedAt: Engine.toDate(v.slice(0, 16)) }); renderDrawer(); };
ACT["d-to-project"] = () => {
  const t = cur(); S.ui.drawerMenu = false;
  const p = createProject({ name: t.title, areaId: t.areaId || null, notes: t.notes || "" });
  (t.steps || []).forEach((s, i) => createTask({ title: s.text, projectId: p.id, status: s.done ? "done" : "next", completedAt: s.done ? Date.now() : null, order: i }, { implicitStatus: true }));
  const snapshot = clone(t); trashTask(t.id, { silent: true });
  toast(`Created project “${p.name}”${(t.steps || []).length ? ` with ${t.steps.length} tasks` : ""}`, () => { Store.place("tasks", snapshot); snapshot.deletedAt = null; saveTask(snapshot); purgeProject(p.id); projectTasks(p.id).forEach(x => purgeTask(x.id)); });
  go("project-" + p.id);
};
ACT["copy-ident"] = () => { const t = cur(); const p = S.projects[t.projectId]; const s = `${p.identifier}-${t.num}`; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(s)).then(() => toast(I7("t.Copied", "Copied {s}", { s: s })), () => toast(s)); };
ACT["myday-toggle"] = (el, e, c) => { const t = c.task; updateTask(t.id, { myDay: VS(t, "myDay") === today() ? null : today() }); renderDrawer(); };
ACT["ai-steps"] = async el => {
  const t = cur(); if (!CAP.sample || !t) return;
  el.disabled = true; el.innerHTML = `${ic("spark")}Thinking…`;
  try {
    const list = await CAP.sample.json(`You help someone plan tasks with Getting Things Done. Break this task into 3 to 7 short, concrete, physical steps. Start each with a verb and keep each under 80 characters. Reply with only a JSON array of strings.\n\nTask: ${t.title}${t.notes ? "\nNotes: " + t.notes.slice(0, 1500) : ""}${(t.steps || []).length ? "\nSteps they already have (don't repeat): " + t.steps.map(s => s.text).join("; ") : ""}`, { modelTier: "quick" });
    const arr = Array.isArray(list) ? list.filter(x => typeof x === "string" && x.trim()).slice(0, 10) : [];
    if (!arr.length) throw { code: "empty" };
    S.ui.aiSteps = arr; openModal(`<h2>${esc(I7s("Suggested steps"))}</h2><p class="sub">Pick the steps to add to “${esc(t.title)}”.</p><div class="stack">${arr.map((s, i) => `<label class="switch"><input type="checkbox" checked data-ai-step="${i}"><span>${esc(s)}</span></label>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="ai-steps-apply">${esc(I7s("Add selected"))}</button></div>`);
  } catch (e) { aiError(e); } finally { if (el.isConnected) { el.disabled = false; el.innerHTML = `${ic("spark")}${esc(I7s("Suggest steps"))}`; } }
};
ACT["ai-steps-apply"] = () => { const t = cur(); const picks = $$("[data-ai-step]:checked").map(x => S.ui.aiSteps[+x.dataset.aiStep]); t.steps = (t.steps || []).concat(picks.map(x => ({ id: newId(), text: x.slice(0, 200), done: false }))); saveTask(t); closeModal(); renderDrawer(); };
/** Toast why AI suggestions failed (not granted on this page, rate limited, or a general retry message). */
function aiError(e) { const c = e && e.code; toast(c === "not_granted" ? I7s("AI suggestions are turned off for this page. You can allow them from the page's permissions.") : c === "rate_limited" ? I7s("Too many AI requests right now. Try again in a minute.") : I7s("Couldn't get suggestions this time. Try again.")); }
ACT["del-file"] = (el, e, c) => {
  if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.innerHTML = `<span style="font-size:12px;color:var(--p1)">${esc(I7s("Remove?"))}</span>`; setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("x"); } }, 3000); return; }
  const t = cur(); t.attachments = (t.attachments || []).filter(a => a.id !== c.v); if (t.coverId === c.v) t.coverId = null; saveTask(t); renderDrawer();
  if (CAP.assets) Promise.resolve(CAP.assets.delete(c.v)).catch(() => {});
};
const EXT_TYPES = { csv: "text/csv", md: "text/markdown", json: "application/json", txt: "text/plain", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg" };
// {id, src?(a), attach?(owner, files, kind, inner)}, last pushed first: read by window.attSrc / localAttach (CONTRACT.md section 5)
const ATTACHMENT_STORES = [];
function uploadFiles(t, files) { return CAP.assets ? uploadAssets(t, files) : localAttach(t, files); }
/** Upload files to the asset store as attachments of task t (types guessed from the extension where the browser gives none), showing progress on the file label. */
async function uploadAssets(t, files) {
  if (!CAP.assets || !t || !files || !files.length) return;
  const lbl = $("#d-file-l"); if (lbl) lbl.textContent = "Uploading…";
  for (const file of files) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const type = EXT_TYPES[ext] && (!file.type || /^(text\/|application\/(vnd|octet))/.test(file.type)) ? EXT_TYPES[ext] : file.type || EXT_TYPES[ext];
    try { const r = await CAP.assets.upload(file, type ? { type } : undefined); const c = S.tasks[t.id]; if (!c) return; c.attachments = (c.attachments || []).concat([{ id: r.id, name: file.name.slice(0, 200), size: r.sizeBytes, type: r.contentType }]); saveTask(c); }
    catch (e) { toast(I7("t.CouldntattachImagesPDFsvideosandtextfile", "Couldn't attach {name}. Images, PDFs, videos and text files up to 20 MB work.", { name: file.name })); }
  }
  if (S.openId === t.id) renderDrawer();
}

/* Plane-style activity feed with filter chips (Updates / Status) */
// field names in the activity feed, translated through I7s when shown
const ACT_LABEL = { title: "Title", status: "Status", priority: "Priority", due: "Due date", planned: "Planned date", start: "Start date", end: "End date", reviewAt: "Review date", projectId: "Project", sectionId: "Section", assignee: "Assignee", tags: "Tags", contexts: "Contexts", estimate: "Estimate", points: "Estimate points", cycleId: "Cycle", modules: "Modules", recurrence: "Repeat", completedAt: "Completed", created: "Created", deleted: "Moved to Trash" };
/** An activity entry's value as text: project name, status, priority label, dates, lists joined, "none" for empty. */
function actValue(field, v) {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return LX("w9a.actNone", "none");
  if (field === "projectId") return (S.projects[v] || {}).name || "a deleted project";
  if (field === "status") return STATUS[v] || v;
  if (field === "priority") return prioLabel(v) || LX("w9a.actNone", "none");
  if (["due", "start", "end", "reviewAt"].includes(field)) return fmtWhen(v);
  if (field === "estimate") return fmtEst(v);
  if (field === "completedAt") return new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  if (field === "recurrence") return typeof Recur !== "undefined" ? Recur.describe(v) : "repeats";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") return "changed";
  return String(v).slice(0, 60);
}
/** "Due date changed from <b>x</b> to <b>y</b>" in the UI language (the values are escaped and set in bold). */
function actChangedHTML(a) {
  const mark = ["\u0001F\u0001", "\u0001A\u0001", "\u0001B\u0001"];
  const s = esc(I7("actChanged", "{field} changed from {from} to {to}", { field: mark[0], from: mark[1], to: mark[2] }));
  return s.replace(mark[0], esc(I7s(ACT_LABEL[a.field] || a.field))).replace(mark[1], `<b>${esc(actValue(a.field, a.from))}</b>`).replace(mark[2], `<b>${esc(actValue(a.field, a.to))}</b>`);
}
/** The drawer's Activity: the task's changes filtered by kind (all / status / other), the last six unless all are shown; "" without history. */
function activityFeed(t) {
  const f = S.ui.actFilter || "all"; const items = (t.activity || []).filter(a => f === "all" || (f === "status" ? a.field === "status" : a.field !== "status"));
  if (!(t.activity || []).length) return "";
  const shown = S.ui.actAll ? items : items.slice(-6);
  return `<details class="activity" ${S.ui.actOpen ? "open" : ""}><summary data-act="act-open">${esc(I7("activityN", "Activity ({n})", { n: t.activity.length }))}</summary><div class="hstack" style="margin:6px 0">${[["all", "All"], ["updates", "Updates"], ["status", "Status"]].map(([k, l]) => `<button class="chip btnchip ${f === k ? "on" : ""}" data-act="act-filter" data-v="${k}">${esc(I7s(l))}</button>`).join("")}</div>
    ${items.length > shown.length ? `<button class="more-toggle" data-act="act-all">${esc(I7("actShowAll", "Show all {n}", { n: items.length }))}</button>` : ""}
    ${shown.slice().reverse().map(a => `<div class="cmt"><span class="when">${esc(new Date(a.at).toLocaleString())}${a.by && a.by !== "you" ? ` · ${esc(I7("actBy", "by {name}", { name: a.by }))}` : ""}</span><span>${a.field === "created" ? esc(a.to ? I7("actCreatedAs", "Created as {what}", { what: a.to }) : I7s("Created")) : a.field === "deleted" ? esc(I7s("Moved to Trash")) : actChangedHTML(a)}</span></div>`).join("")}</details>`;
}
ACT["act-filter"] = (el, e, c) => { S.ui.actFilter = c.v; S.ui.actOpen = true; renderDrawer(); };
ACT["act-all"] = () => { S.ui.actAll = true; S.ui.actOpen = true; renderDrawer(); };
ACT["act-open"] = (el, e) => { S.ui.actOpen = !el.parentElement.open; };

/* -- editor groups, quick dates, copy actions, completion time -- */
ACT["d-sec"] = (el, e, c) => {
  const st = dsecState(); const sec = el.closest(".dsec"); const open = sec ? sec.classList.contains("open") : false;
  st[c.v] = !open; try { localStorage.setItem(DSEC_KEY, JSON.stringify(st)); } catch (err) {}
  renderDrawer();
  if (!open) { const n = $(`#drawer .dsec[data-dsec="${c.v}"]`); if (n && n.scrollIntoView) n.scrollIntoView({ block: "nearest" }); }
};
ACT["d-qdate"] = el => {
  const t = cur(); if (!t) return; const f = el.dataset.f, k = el.dataset.v;
  if (k === "clear") updateTask(t.id, { [f]: null, ...(f === "due" ? { relStart: null } : {}) }, { explicitStatus: false });
  else updateTask(t.id, { [f]: qdateValue(k, t[f]) }, { explicitStatus: false });
  renderDrawer();
};
/** Copy text to the clipboard with a toast; falls back to a hidden textarea when the async API is blocked (sandboxed frames). */
function copyText(text, msg) {
  const fallback = () => {
    try { const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand && document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; }
  };
  window.__lastCopied = text;
  const done = ok => toast(ok ? msg || DT("drawer.copied") : DT("drawer.copyFailed"));
  try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => done(true), () => done(fallback())); return; } } catch (e) {}
  done(fallback());
}
/** In-app link that opens this task (see js/tasks/interact.js for the #task-<id> route). */
function taskLink(id) { let base = ""; try { base = String(location.href).split("#")[0]; } catch (e) {} return `${base}#task-${id}`; }
/** Title, project, dates, notes and checklist as Markdown; empty parts are left out. */
function taskDetailsText(t) {
  const p = S.projects[t.projectId]; const lines = [`# ${t.title || "Untitled"}`];
  const meta = [];
  if (p) meta.push(`${DT("drawer.md.project")}: ${p.name}`);
  if (t.start) meta.push(`${DT("drawer.md.start")}: ${fmtWhen(t.start)}`);
  if (t.due) meta.push(`${DT("drawer.md.due")}: ${fmtWhen(t.due)}`);
  if ((t.contexts || []).length) meta.push(t.contexts.map(c => "@" + c).join(" "));
  if ((t.tags || []).length) meta.push(t.tags.map(c => "#" + c).join(" "));
  if (meta.length) lines.push("", ...meta.map(m => `- ${m}`));
  if ((t.notes || "").trim()) lines.push("", t.notes.trim());
  if ((t.steps || []).length) lines.push("", ...t.steps.map(s => `- [${s.done ? "x" : " "}] ${s.text}`));
  return lines.join("\n");
}
ACT["d-copy-title"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(t.title, DT("drawer.copiedTitle")); renderDrawer(); };
ACT["d-copy-details"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(taskDetailsText(t), DT("drawer.copiedDetails")); renderDrawer(); };
/** Copy task ID (Mindwtr): the id for [[task:id]] links, the CLI and the API. */
ACT["d-copy-id"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(t.id, LX("r10t.copiedId", "Task ID copied")); renderDrawer(); };
ACT["d-copy-link"] = () => { const t = cur(); if (!t) return; S.ui.drawerMenu = false; copyText(taskLink(t.id), DT("drawer.copiedLink")); renderDrawer(); };
ACT["d-done-edit"] = () => { const t = cur(); if (!t || !t.completedAt) return; S.ui.drawerMenu = false; S.ui.doneEdit = t.id; renderDrawer(); const i = $("#d-done-at"); if (i) i.focus(); };
ACT["d-done-x"] = () => { S.ui.doneEdit = null; renderDrawer(); };
ACT["d-done-save"] = () => {
  const t = cur(); const v = ($("#d-done-at") || {}).value; S.ui.doneEdit = null;
  if (t && v) {
    let ms = Engine.toDate(v.slice(0, 16)).getTime(); if (ms > Date.now()) ms = Date.now();
    const prev = t.completedAt; logActivity(t, "completedAt", prev, ms); t.completedAt = ms; saveTask(t);
    toast(DT("drawer.completedChanged", 0, { when: new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) }), () => { t.completedAt = prev; saveTask(t); });
    if (typeof sweep === "function") sweep();
  }
  renderDrawer();
};
addStyle(`
.dsecs{display:flex;flex-direction:column;gap:6px}
.dsec{border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.dsec-h{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;background:none;border:0;color:var(--fg);font:600 12px var(--f-body);text-transform:uppercase;letter-spacing:.06em;cursor:pointer;text-align:left;min-width:0}
.dsec-h .i{width:14px;height:14px;transition:transform .15s;flex:0 0 auto;color:var(--muted)}
.dsec.open>.dsec-h .i{transform:rotate(90deg)}
.dsec-sum{margin-left:auto;font-weight:400;text-transform:none;letter-spacing:0;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dsec-b{padding:2px 10px 12px;display:flex;flex-direction:column;gap:14px}
.dsec-b>.fields{margin:0}
.d-datecol{display:flex;flex-direction:column;gap:6px;min-width:0}
.qdates{display:flex;flex-wrap:wrap;gap:4px}
.qdates .chip{font-size:11.5px;padding:1px 8px}
.d-done-at{background:none;border:0;padding:0;color:inherit;font:inherit;text-decoration:underline dotted;cursor:pointer}
.d-done-at:hover{color:var(--accent)}
.d-archived{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.d-archived span{flex:1 1 160px}
`);
