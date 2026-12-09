/* Trellis planning extras modelled on Things 3 and OmniFocus 4 (clean-room, from product behaviour; both are closed source):
   Things   — "When" control (Today / This Evening / Tomorrow / Someday), This Evening bucket at the bottom of Today, Anytime list,
              future repeats in Upcoming, repeating projects, multi-line paste into a checklist, tag shortcuts with a
              type-to-jump tag picker, and a tag filter bar on every list.
   OmniFocus — project defer dates (Engine.laterMap .deferred), "defer another" repeats (Recur strategy "defer"), sequential
              action groups (task.sequential), Forecast day strip, Focus on projects/areas, availability switch
              (available / remaining / first available), and a Projects outline (projects → action groups → actions).
   Loaded after js/tasks/cross-tool-extras.js and before main.js.
   Loads at start-up (an index.html script).
   ACT handlers: pn-when, pn-when-date, pn-seq, up-ghost, pn-ghost-move, tb-tag, tj-open, tj-pick, tk-set, pn-set, pn-avail,
     form:pf-pick, pf-open, pf-clear, pf-project, fc-day. Registers: ROUTES ×3, AFTER ×2, NAV_EXTRA ×3,
     DRAWER_SECTIONS, ROW_META, SETTINGS_SECTIONS, Hooks: project:complete, project:completed, Layers:
     act:new-project, act:edit-project, act:form:pj-project, Layer points: body:forecast. Settings written: tagKeys
     (not in SYNC_KEYS). Stored: layout pfocus. Strings: plan.*. Routes: anytime, inbox, forecast, outline.
   Tests: plan-engine.test.js, things-of.smoke.js. */
"use strict";
const PN = (k, fb, v) => (typeof LX === "function" ? LX(k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
Object.assign(ICONS, {
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  forecast: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2"/>',
  outline: '<path d="M4 6h4M10 6h10M7 12h4M13 12h7M10 18h3M15 18h5"/>',
  anytime: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8M12 8v8"/>',
  scope: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
});

/* ======================================================================
   1. Things "When": This Evening, quick When buttons, Anytime
   ====================================================================== */
/** Open tasks in This Evening (t.evening ≤ today), without paused ones. */
function eveningList() {
  const T = today();
  return heldOut(areaFiltered(all()).filter(t => Engine.eveningOn(t, T) && !["someday", "reference"].includes(t.status))).sort(byDefault);
}
/** Put a task in (or take it out of) This Evening. It also becomes planned for today, so it counts as a Today item. */
function setEvening(id, on) {
  const t = S.tasks[id]; if (!t) return;
  const prev = { evening: t.evening || null, planned: t.planned || null, status: t.status };
  const T = today();
  const patch = on ? { evening: T, planned: !t.planned || dateOf(t.planned) > T ? T : t.planned } : { evening: null };
  if (on && (t.status === "inbox" || t.status === "someday")) patch.status = "next";
  updateTask(id, patch);
  toast(on ? PN("plan.eveningOn", "Moved to This Evening") : PN("plan.eveningOff", "Removed from This Evening"), () => updateTask(id, prev));
}
/** Things When choices mapped onto Trellis fields: planned (When day), evening, status someday. */
function setWhen(id, v) {
  const t = S.tasks[id]; if (!t) return;
  const prev = { planned: t.planned || null, evening: t.evening || null, status: t.status, start: t.start || null };
  const T = today(); const live = s => (s === "inbox" || s === "someday" ? "next" : s);
  if (v === "today") updateTask(id, { planned: T, evening: null, status: live(t.status) });
  else if (v === "evening") { setEvening(id, true); return; }
  else if (v === "tomorrow") updateTask(id, { planned: addDays(T, 1), evening: null, status: live(t.status) });
  else if (v === "someday") updateTask(id, { planned: null, evening: null, status: "someday" });
  else if (v === "anytime") updateTask(id, { planned: null, evening: null, status: live(t.status) });
  else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) updateTask(id, { planned: v, evening: null, status: live(t.status) });
  toast(PN("plan.whenSet", "When updated"), () => updateTask(id, prev));
}
ACT["pn-when"] = (el, e, c) => { e.stopPropagation(); setWhen(el.dataset.id || S.openId, c.v); if (S.openId) renderDrawer(); };
ACT["pn-when-date"] = el => { if (el.value) setWhen(el.dataset.id || S.openId, el.value); if (S.openId) renderDrawer(); };
ACT["pn-seq"] = el => { const t = S.tasks[el.dataset.id || S.openId]; if (!t) return; updateTask(t.id, { sequential: !!el.checked }); toast(el.checked ? PN("plan.seqOn", "Subtasks now unlock one at a time") : PN("plan.seqOff", "Subtasks are all available at once")); };
ACT["up-ghost"] = (el, e, c) => { e.stopPropagation(); openDrawer(c.v); };

DRAWER_SECTIONS.unshift(t => { // first of the extra drawer sections
  if (t.deletedAt || !isOpen(t)) return "";
  const T = today(); const ev = Engine.eveningOn(t, T); const pl = t.planned ? dateOf(t.planned) : null;
  const cur = t.status === "someday" ? "someday" : ev ? "evening" : pl === T || (pl && pl < T) ? "today" : pl === addDays(T, 1) ? "tomorrow" : pl ? "date" : "anytime";
  const b = (v, label, icon) => `<button type="button" class="chip btnchip ${cur === v ? "on" : ""}" data-act="pn-when" data-v="${v}" data-id="${esc(t.id)}" aria-pressed="${cur === v}">${ic(icon)}${esc(label)}</button>`;
  let h = `<div class="pn-when"><div class="section-t">${esc(PN("plan.when", "When"))}</div><div class="hstack pn-when-btns">${b("today", PN("plan.today", "Today"), "today")}${b("evening", PN("plan.evening", "This Evening"), "moon")}${b("tomorrow", PN("plan.tomorrow", "Tomorrow"), "upcoming")}${b("anytime", PN("plan.anytime", "Anytime"), "anytime")}${b("someday", PN("plan.someday", "Someday"), "someday")}<input type="date" class="ctl sm" data-act-change="pn-when-date" data-id="${esc(t.id)}" value="${esc(cur === "date" ? pl : "")}" aria-label="${esc(PN("plan.whenDate", "When: pick a day"))}"></div>
    <p class="muted pn-hint">${esc(cur === "date" ? PN("plan.whenLater", "Planned for {day}: it leaves Anytime and shows in Upcoming until then.", { day: fmtDate(pl) }) : PN("plan.whenHint", "When sets the planned day. A later day keeps it out of Anytime until then; the due date stays the deadline."))}</p></div>`;
  const kids = Engine.childrenOf(t, S.tasks);
  if (kids.length || t.sequential) h += `<label class="switch pn-seq"><input type="checkbox" data-act-change="pn-seq" data-id="${esc(t.id)}" ${t.sequential ? "checked" : ""}><span>${esc(PN("plan.seq", "Subtasks in order: only the first open subtask is available"))}</span></label>`;
  return h;
});
ROW_META.push(t => {
  if (!isOpen(t)) return "";
  let h = "";
  if (Engine.eveningOn(t, today()) && S.route !== "today") h += `<span class="m-today">${ic("moon")}${esc(PN("plan.evening", "This Evening"))}</span>`;
  if (t.sequential && Engine.childrenOf(t, S.tasks).length) h += `<span title="${esc(PN("plan.seqHint", "Subtasks unlock one at a time"))}">${ic("next")}${esc(PN("plan.inOrder", "In order"))}</span>`;
  const pid = Engine.parentOf(t, S.tasks); const par = pid && S.tasks[pid];
  if (par && par.sequential && Engine.laterInGroup(par, S.tasks).has(t.id)) h += `<span class="muted">${ic("lock")}${esc(PN("plan.afterPrev", "After the previous step"))}</span>`;
  return h;
});
/* Things preset: Alt+E puts the highlighted task in This Evening (Things uses Cmd+E). */
if (typeof KP !== "undefined" && KP.P && KP.P.things) {
  KP.P.things.keys["Alt+e"] = () => { const t = (typeof kbTask === "function" ? kbTask() : null) || (S.openId ? S.tasks[S.openId] : null); if (!t) return false; setEvening(t.id, !Engine.eveningOn(t, today())); };
  KP.P.things.help.push(["Alt+E", "This Evening (Things uses Cmd+E)"], ["'", "Filter the list by a tag (type its shortcut key)"], ['"', "Tag the highlighted task (type its shortcut key)"]);
}

/* ---------- Anytime (Things) ---------- */
ROUTES.push(route => route === "anytime" ? { kind: "anytime", title: PN("plan.anytimeTitle", "Anytime"), sub: PN("plan.anytimeSub", "Everything you could do now. Tasks planned for a later day wait in Upcoming."), defaults: { status: "next" }, placeholder: "Add a to-do", get actions() { return availSwitchHTML("anytime"); }, get headKey() { return availMode("anytime"); } } : null);
NAV_EXTRA.push({ group: "extras", route: "anytime", label: PN("plan.anytimeNav", "Anytime"), icon: "anytime", count: () => anytimeTasks("available").length || "" });
/** Anytime's tasks by mode: available ones (not planned for later), or the remaining Next / Waiting ones; area filter applied. */
function anytimeTasks(mode) {
  const c = ctx(); const later = Engine.laterMap(S.projects, all(), c);
  const base = areaFiltered(all()).filter(t => !(t.planned && dateOf(t.planned) > c.today) || mode === "remaining");
  if (mode === "remaining") return base.filter(t => isOpen(t) && ["next", "waiting"].includes(t.status) && !Engine.isHeld(t, c, later));
  const avail = base.filter(t => Engine.isAnytime(t, c, later));
  return mode === "first" ? Engine.availabilityFilter(avail, "first", c, later, S.projects) : avail;
}
BODY.anytime = () => {
  const mode = availMode("anytime"); const list = Engine.sortNext(anytimeTasks(mode), ctx(), S.settings.priorities);
  if (!list.length) return emptyHTML("anytime", PN("plan.anytimeEmpty", "Nothing available"), PN("plan.anytimeEmptyText", "Tasks you can do now show here. Planned ones arrive on their day.")) + onboarding();
  const c = ctx(); const later = Engine.laterMap(S.projects, all(), c);
  return groupBy(list, "project").map(g => groupHTML(esc(g.label), g.items, { key: "any-" + g.key, rowOpts: t => ({ noProject: true, later: !Engine.isAvailable(t, c, later) }) })).join("");
};

/* ---------- Upcoming: future repeats of repeating tasks (Things) ---------- */
/** Ghost rows for future occurrences between from and to, keyed by day. `upDay` = the day the live instance shows on. */
function upcomingRepeats(ts, from, to, upDay) {
  const out = {};
  if (S.settings.upcomingRepeats === false || typeof Recur === "undefined") return out;
  ts.filter(t => t.recurrence && !t.recurrence.paused && isOpen(t)).forEach(t => {
    const shown = upDay ? upDay(t) : null;
    Recur.occurrences(t, from, to, 40).map(dateOf).forEach(d => {
      if (d === shown) return;
      out[d] = (out[d] || "") + ghostRowHTML(t, d);
    });
  });
  return out;
}
/** A greyed future repeat row (occurrence of t on day d), not a real task until the current one is done. */
function ghostRowHTML(t, d) {
  const p = S.projects[t.projectId];
  return `<div class="list pn-ghosts"><div class="row up-ghost" data-act="up-ghost" data-v="${esc(t.id)}" data-ghost="${esc(t.id)}" data-ghost-day="${esc(d)}" draggable="true" title="${esc(PN("plan.repeatHint", "A future repeat. It becomes a real task when the current one is done."))}"><span class="check ghost-check" aria-hidden="true">${ic("repeat")}</span><div class="row-main"><div class="row-title">${esc(t.title)}</div><div class="row-meta"><span>${ic("repeat")}${esc(PN("plan.repeatOn", "Repeats {day}", { day: fmtDate(d) }))}</span>${p ? `<span>${esc(p.name)}</span>` : ""}${(t.tags || []).map(g => `<span class="m-label">#${esc(g)}</span>`).join("")}</div></div></div></div>`;
}

/* Drag a future repeat to another Upcoming day (TickTick, round-10 bug 3): ask whether to move only that occurrence (a
   one-off copy on the new day, left out of the series through recurrence.skipDays) or the whole series (every date moved
   by the same days; offered for plain "every N days / weeks / months" rules, where that keeps the pattern). */
const GHOST_MIME = "application/x-trellis-occurrence";
let downGhost = null; // the preview the pointer went down on: the page can scroll before the drag starts (js/tasks/interact.js does the same for rows)
document.addEventListener("pointerdown", e => { downGhost = e.button === 0 && e.target.closest ? e.target.closest("#viewBody .up-ghost[data-ghost-day]") : null; }, true);
document.addEventListener("dragstart", e => {
  let g = e.target.closest && e.target.closest("#viewBody .up-ghost[data-ghost-day]"); if (!g) return;
  if (downGhost && downGhost !== g && downGhost.isConnected) g = downGhost;
  try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData(GHOST_MIME, g.dataset.ghost + "|" + g.dataset.ghostDay); } catch (err) { /* no drag data: nothing moves */ }
});
document.addEventListener("drop", e => {
  let v = ""; try { v = e.dataTransfer.getData(GHOST_MIME); } catch (err) { v = ""; }
  if (v && TrellisInbound.text(v, { max: 300, pattern: /^[A-Za-z0-9_.:@+-]+\|\d{4}-\d{2}-\d{2}$/ }) === null) v = ""; // inbound boundary (lib/inbound.js): "<id>|<day>" only
  const grp = v && e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (!grp) return;
  e.preventDefault(); e.stopImmediatePropagation(); grp.classList.remove("tt-over");
  const [id, from] = v.split("|"); ghostMoveAsk(id, from, grp.dataset.ttDay);
}, true);
/** Whether moving every date of t's series by whole days keeps its pattern (no weekday / month-day rule). */
const ghostSeriesOk = t => { const r = t.recurrence || {}; return !(r.byDay && r.byDay.length) && !(r.byMonthDay && r.byMonthDay.length) && !r.nthWeekday && !r.lastWeekdayOfMonth && r.strategy !== "fluid" && r.strategy !== "defer"; };
const GHOST_FIELDS = ["start", "due", "end", "reviewAt", "planned"];
/** t's date fields moved by n days (times kept). */
const ghostShift = (t, n) => { const o = {}; GHOST_FIELDS.forEach(f => { if (t[f]) o[f] = addDays(dateOf(t[f]), n) + String(t[f]).slice(10); }); return o; };
/** The dialog after a future repeat of task id (on day from) was dropped on day to. */
function ghostMoveAsk(id, from, to) {
  const t = S.tasks[id]; if (!t || !t.recurrence || !from || !to || from === to) return;
  const series = ghostSeriesOk(t);
  openModal(`<div class="stack pn-ghostmove" data-id="${esc(id)}" data-from="${esc(from)}" data-to="${esc(to)}"><h2>${esc(PN("plan.ghostMoveTitle", "Move the repeat of {day}", { day: fmtDate(from) }))}</h2><p class="sub">${esc(PN("plan.ghostMoveSub", "“{title}” repeats. Move it to {day}:", { title: (t.title || "").slice(0, 60), day: fmtDate(to) }))}</p>
    <div class="choice-grid"><button type="button" class="btn primary" data-act="pn-ghost-move" data-v="one">${esc(PN("plan.ghostOne", "Only this occurrence"))}</button>${series ? `<button type="button" class="btn" data-act="pn-ghost-move" data-v="series">${esc(PN("plan.ghostSeries", "This and all later ones"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(PN("plan.cancel", "Cancel"))}</button></div></div>`);
}
/** Move the occurrence of task id on day from to day to: "one" makes a one-off copy there and leaves the day out of the
 *  series; "series" moves every date of the series by the same number of days. With Undo. → the copy (one) or the task */
function ghostMove(id, from, to, how) {
  const t = S.tasks[id]; if (!t || !t.recurrence) return null;
  const before = { recurrence: clone(t.recurrence) }; GHOST_FIELDS.forEach(f => { before[f] = t[f] || null; });
  if (how === "series" && ghostSeriesOk(t)) {
    updateTask(id, ghostShift(t, diffDays(from, to))); remindersChanged(S.tasks[id]);
    toast(PN("plan.ghostSeriesDone", "The series moved by {count} days", { count: diffDays(from, to) }), () => { if (S.tasks[id]) { updateTask(id, before); remindersChanged(S.tasks[id]); } });
    scheduleRender(); return S.tasks[id];
  }
  const anchor = dateOf(t.due || t.start || t.reviewAt || t.planned || from);
  const { copy, source } = Engine.duplicateTask(t, new Date(), newId);
  Object.assign(copy, ghostShift(t, diffDays(anchor, to)), { recurrence: null, title: t.title, evening: null });
  const pj = S.projects[copy.projectId]; if (pj) { copy.num = pj.nextNum || 1; pj.nextNum = copy.num + 1; saveProject(pj); }
  saveTask(copy); Object.assign(t, source);
  t.recurrence = Object.assign({}, t.recurrence, { skipDays: [...new Set((t.recurrence.skipDays || []).concat(from))].filter(d => d >= anchor).sort().slice(-50) });
  saveTask(t); remindersChanged(copy);
  toast(PN("plan.ghostOneDone", "Moved the {from} repeat to {to}", { from: fmtDate(from), to: fmtDate(to) }), () => { if (S.tasks[copy.id]) purgeTask(copy.id); if (S.tasks[id]) updateTask(id, before); });
  scheduleRender(); return copy;
}
ACT["pn-ghost-move"] = (el, e, c) => { const box = el.closest(".pn-ghostmove"); if (!box) return; closeModal(); ghostMove(box.dataset.id, box.dataset.from, box.dataset.to, c.v); };

/* ---------- Things: paste several lines into a checklist ---------- */
document.addEventListener("paste", e => {
  const el = e.target; if (!el || el.id !== "d-newstep") return;
  const txt = TrellisInbound.pasteText(e) || ""; // inbound boundary (lib/inbound.js)
  const lines = txt.split(/\r?\n/).map(x => x.replace(/^\s*(?:[-*•]|\[[ xX]?\]|\d+[.)])\s+/, "").trim()).filter(Boolean);
  if (lines.length < 2) return;
  e.preventDefault();
  const t = S.tasks[S.openId]; if (!t) return;
  const before = clone(t.steps || []);
  t.steps = before.concat(lines.map(text => ({ id: newId(), text, done: false }))); saveTask(t);
  renderDrawer(); const n = $("#d-newstep"); if (n) n.focus();
  toast(PN("plan.pastedSteps", "Added {count} checklist items", { count: lines.length }), () => { if (S.tasks[t.id]) { S.tasks[t.id].steps = before; saveTask(S.tasks[t.id]); } });
}, true);

/* ======================================================================
   2. Tags: shortcut keys, a type-to-jump tag picker, and a tag filter bar on every list (Things)
   ====================================================================== */
const tagKeys = () => S.settings.tagKeys || {};
const tagForKey = k => { const m = tagKeys(); return Object.keys(m).find(g => m[g] === k) || null; };
const tagMatch = (t, g) => (t.tags || []).some(x => x === g || x.startsWith(g + "/"));
const tbKey = () => (S.search ? "search" : String(S.route || ""));
const tbSel = () => ((S.ui.tagBar || {})[tbKey()] || null);
/** Toggle the tag bar's filter of the current view to tag (the same tag or none clears it) and redraw. */
function setTagBar(tag) { S.ui.tagBar = Object.assign({}, S.ui.tagBar || {}); if (!tag || S.ui.tagBar[tbKey()] === tag) delete S.ui.tagBar[tbKey()]; else S.ui.tagBar[tbKey()] = tag; renderBody(); }
ACT["tb-tag"] = (el, e, c) => { e.stopPropagation(); setTagBar(c.v || null); };
const TB_SKIP = /^(settings|calendar|stickies|analytics|jira|people|contexts|progress|boards?$)/;
AFTER.push(meta => { // runs after every list render: offer the tags present in the list, hide rows without the chosen tag
  const vb = $("#viewBody"); if (!vb || TB_SKIP.test(tbKey()) || (meta && meta.kind === "settings")) return;
  const rows = $$("#viewBody .row[data-id], #viewBody .row[data-ghost]"); const sel = tbSel();
  const taskOf = r => S.tasks[r.dataset.id || r.dataset.ghost];
  const tags = new Set(); rows.forEach(r => { const t = taskOf(r); (t && t.tags || []).forEach(g => tags.add(g)); });
  if (!tags.size && !sel) return;
  if (sel) {
    rows.forEach(r => { const t = taskOf(r); if (t && !tagMatch(t, sel)) r.classList.add("tb-hide"); });
    $$("#viewBody .group").forEach(g => { const rs = g.querySelectorAll(".row[data-id], .row[data-ghost]"); if (rs.length && [...rs].every(r => r.classList.contains("tb-hide"))) g.classList.add("tb-hide"); });
  }
  const keys = tagKeys(); const list = [...tags].sort(); if (sel && !tags.has(sel)) list.unshift(sel);
  const bar = document.createElement("div"); bar.className = "filters tagbar"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", PN("plan.tagBar", "Filter by tag"));
  bar.innerHTML = `<button type="button" class="chip btnchip ${sel ? "" : "on"}" data-act="tb-tag" data-v="" aria-pressed="${!sel}">${esc(PN("plan.allTags", "All"))}</button>` + list.map(g => `<button type="button" class="chip btnchip ${sel === g ? "on" : ""}" data-act="tb-tag" data-v="${esc(g)}" aria-pressed="${sel === g}">#${esc(g)}${keys[g] ? `<span class="kbd tb-key">${esc(keys[g])}</span>` : ""}</button>`).join("") + `<button type="button" class="icon-btn sm tb-jump" data-act="tj-open" data-v="filter" aria-label="${esc(PN("plan.tagJump", "Jump to a tag (')"))}" title="${esc(PN("plan.tagJump", "Jump to a tag (')"))}">${ic("search")}</button>`;
  const banner = vb.querySelector(".pf-banner") || vb.querySelector(".local-banner"); if (banner) banner.after(bar); else vb.prepend(bar);
});
/* Tag jump: type a tag's shortcut key or part of its name (Type Travel for tags). mode "filter" filters the current
   list; mode "assign" toggles the tag on the highlighted / open task. */
function openTagJump(mode) {
  const t = mode === "assign" ? ((typeof kbTask === "function" ? kbTask() : null) || (S.openId ? S.tasks[S.openId] : null)) : null;
  if (mode === "assign" && !t) { toast(PN("plan.tagNoTask", "Highlight or open a task first.")); return; }
  S.ui.tagJump = { mode, id: t ? t.id : null };
  openModal(`<h2>${esc(mode === "assign" ? PN("plan.tagAssignTitle", "Tag “{title}”", { title: t.title.slice(0, 40) }) : PN("plan.tagJumpTitle", "Filter by tag"))}</h2><p class="sub">${esc(PN("plan.tagJumpSub", "Type a tag's shortcut key, or start typing its name and press Enter."))}</p><input id="tj-q" class="ctl" autocomplete="off" aria-label="${esc(PN("plan.tagJumpQ", "Tag or shortcut key"))}"><div id="tj-list" class="tj-list" role="listbox"></div>`);
  tjRender(""); setTimeout(() => { const q = $("#tj-q"); if (q) q.focus(); }, 20);
}
/** Tags matching the tag-jump query (substring, or the tag's one-key shortcut). */
function tjMatches(q) { const w = q.toLowerCase().replace(/^#/, ""); const keys = tagKeys(); return allTags().filter(g => !w || g.includes(w) || keys[g] === w); }
/** Draw the tag-jump list for query q (first match selected; in assign mode, tags the task has are marked). */
function tjRender(q) {
  const box = $("#tj-list"); if (!box) return; const keys = tagKeys(); const st = S.ui.tagJump || {}; const t = st.id && S.tasks[st.id];
  const ms = tjMatches(q);
  box.innerHTML = ms.length ? ms.map((g, i) => `<button type="button" class="tj-item ${i === 0 ? "on" : ""}" role="option" data-act="tj-pick" data-v="${esc(g)}">${keys[g] ? `<span class="kbd">${esc(keys[g])}</span>` : `<span class="kbd tj-nokey">·</span>`}<span>#${esc(g)}</span>${t && (t.tags || []).includes(g) ? ic("check") : ""}</button>`).join("") : `<p class="muted pad">${esc(PN("plan.tagNone", "No tag matches. Add shortcut keys in Settings → Tags & planning."))}</p>`;
}
/** Pick tag g in the tag-jump dialog: assign mode toggles it on the task (with a toast), else opens the tag's page. */
function tjPick(g) {
  const st = S.ui.tagJump || {}; closeModal();
  if (!g) return;
  if (st.mode === "assign") { const t = S.tasks[st.id]; if (!t) return; const has = (t.tags || []).includes(g); updateTask(t.id, { tags: has ? t.tags.filter(x => x !== g) : (t.tags || []).concat([g]) }); toast(has ? PN("plan.tagRemoved", "Removed #{tag}", { tag: g }) : PN("plan.tagAdded", "Tagged #{tag}", { tag: g })); }
  else { S.ui.tagBar = Object.assign({}, S.ui.tagBar || {}, { [tbKey()]: g }); renderBody(); }
}
ACT["tj-open"] = (el, e, c) => { e.stopPropagation(); openTagJump(c.v || "filter"); };
ACT["tj-pick"] = (el, e, c) => tjPick(c.v);
document.addEventListener("input", e => {
  if (e.target.id !== "tj-q") return;
  const v = e.target.value; const g = v.length === 1 ? tagForKey(v.toLowerCase()) : null;
  if (g) { tjPick(g); return; }
  tjRender(v);
});
document.addEventListener("keydown", e => { if (e.target.id === "tj-q" && e.key === "Enter") { e.preventDefault(); tjPick(tjMatches(e.target.value)[0] || null); } });
window.addEventListener("keydown", e => { // ' opens the tag filter jump, " tags the highlighted task (any keyboard preset)
  if (e.key !== "'" && e.key !== '"') return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const tg = e.target; if (tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName || "") || tg.isContentEditable)) return;
  const mw = $("#modalWrap"); if (mw && !mw.hidden) return;
  e.preventDefault(); e.stopImmediatePropagation();
  openTagJump(e.key === "'" ? "filter" : "assign");
}, true);
SETTINGS_SECTIONS.push({
  id: "plan-tags", title: () => PN("plan.settingsTitle", "Tags & planning"),
  html: () => {
    const keys = tagKeys(); const tags = allTags();
    return `<p class="muted">${esc(PN("plan.tagKeysHelp", "Give a tag a one-key shortcut. Press ' then the key to filter any list by that tag, or \" then the key to tag the highlighted task."))}</p>
      ${tags.length ? `<div class="pn-tagkeys">${tags.map(g => `<label class="lbl pn-tagkey"><span>#${esc(g)}</span><input class="ctl sm mono" maxlength="1" value="${esc(keys[g] || "")}" data-act-change="tk-set" data-v="${esc(g)}" aria-label="${esc(PN("plan.tagKeyFor", "Shortcut key for #{tag}", { tag: g }))}"></label>`).join("")}</div>` : `<p class="muted">${esc(PN("plan.noTags", "No tags yet."))}</p>`}
      <label class="switch"><input type="checkbox" data-act-change="pn-set" data-k="upcomingRepeats" ${S.settings.upcomingRepeats !== false ? "checked" : ""}><span>${esc(PN("plan.showRepeats", "Show future repeats in Upcoming and Forecast"))}</span></label>`;
  },
});
ACT["tk-set"] = (el, e, c) => {
  const k = (el.value || "").trim().toLowerCase(); const m = Object.assign({}, tagKeys());
  if (!k) delete m[c.v]; else if (!/^[a-z0-9]$/.test(k)) { toast(PN("plan.tagKeyBad", "Use one letter or digit.")); el.value = m[c.v] || ""; return; }
  else { Object.keys(m).forEach(g => { if (m[g] === k) delete m[g]; }); m[c.v] = k; }
  S.settings.tagKeys = m; saveSettings(); toast(k ? PN("plan.tagKeySet", "#{tag} now has the shortcut {key}", { tag: c.v, key: k }) : PN("plan.tagKeyCleared", "Shortcut removed"));
};
ACT["pn-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); };

/* ======================================================================
   3. Repeating projects (Things): a project with a repeat rule comes back as a fresh copy when it is completed
   ====================================================================== */
/** Create the next copy of a completed repeating project. `src` = the project's tasks as they were before completion. */
function repeatProject(pid, src) {
  const p = S.projects[pid]; if (!p || !p.recurrence) return null;
  if (p.repeatedTo && S.projects[p.repeatedTo] && !S.projects[p.repeatedTo].deletedAt) return null;
  const nd = Engine.projectNextDates(p, { now: new Date() });
  if (!nd || nd.ended) { toast(PN("plan.projRepeatEnded", "That was the last repeat of {name}.", { name: p.name })); return null; }
  const order = projectTasks(pid).filter(t => !t.cancelled).map(t => t.id); // the order duplicateProject copies in
  const np = duplicateProject(pid); if (!np) return null;
  Object.assign(np, { name: p.name, start: nd.start || null, due: nd.due || null, recurrence: Object.assign({}, p.recurrence, { occurrence: nd.occurrence }, nd.anchorDay ? { anchorDay: nd.anchorDay } : {}), repeatedFrom: pid, reviewAt: p.reviewAt || null });
  saveProject(np);
  const copies = all().filter(t => t.projectId === np.id); const map = {};
  order.forEach((id, i) => { if (copies[i]) map[id] = copies[i].id; });
  const byOld = {}; (src || []).forEach(t => { byOld[t.id] = t; });
  const shift = s => (s && nd.delta != null ? Engine.shiftStr(s, nd.delta) : null);
  order.forEach(oldId => {
    const o = byOld[oldId] || S.tasks[oldId]; const n = S.tasks[map[oldId]]; if (!o || !n) return;
    n.start = shift(o.start); n.due = shift(o.due); n.planned = shift(o.planned); n.evening = null; n.end = shift(o.end);
    n.status = o.status === "inbox" || o.status === "someday" || o.status === "waiting" || o.status === "reference" ? o.status : "next";
    n.relations = (o.relations || []).filter(r => (r.kind === "subtask" || r.kind === "parenttask") && map[r.taskId]).map(r => ({ kind: r.kind, taskId: map[r.taskId] }));
    saveTask(n);
  });
  p.repeatedTo = np.id; saveProject(p);
  toast(PN("plan.projRepeated", "{name} repeats. The next one is ready{when}.", { name: p.name, when: np.start || np.due ? " for " + fmtDate(np.start || np.due) : "" }), () => {
    all().filter(t => t.projectId === np.id).forEach(t => purgeTask(t.id)); purgeProject(np.id);
    const q = S.projects[pid]; if (q) { delete q.repeatedTo; saveProject(q); reactivateProject(pid); }
  });
  return np;
}
Hooks.on("project:complete", c => { const p = S.projects[c.pid]; c.rep = !!(p && p.recurrence && !p.recurrence.paused); c.repSrc = c.rep ? projectTasks(c.pid).filter(t => !t.cancelled).map(t => clone(t)) : null; });
Hooks.on("project:completed", c => { if (c.rep) repeatProject(c.pid, c.repSrc); });
/* Repeat field in the project editor (js/projects/project-pages.js modal): injected after the modal opens, read back on save. */
function projectRepeatFieldHTML(p) {
  const r = (p && p.recurrence) || null;
  return `<div class="lbl pn-prep"><span>${esc(PN("plan.projRepeat", "Repeat"))}</span><span class="hstack"><select class="ctl" name="pnRepFreq" aria-label="${esc(PN("plan.projRepeatFreq", "Repeat"))}"><option value="">${esc(PN("plan.noRepeat", "Doesn't repeat"))}</option>${["day", "week", "month", "year"].map(f => `<option value="${f}" ${r && r.freq === f ? "selected" : ""}>${esc({ day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" }[f])}</option>`).join("")}</select><span>${esc(PN("plan.every", "every"))}</span><input class="ctl" type="number" min="1" max="99" name="pnRepN" value="${r ? r.interval || 1 : 1}" style="flex:0 0 64px;min-width:0" aria-label="${esc(PN("plan.interval", "Interval"))}"><select class="ctl" name="pnRepMode" aria-label="${esc(PN("plan.repeatMode", "Schedule"))}"><option value="strict" ${!r || r.strategy !== "fluid" ? "selected" : ""}>${esc(PN("plan.fixed", "On a fixed schedule"))}</option><option value="fluid" ${r && r.strategy === "fluid" ? "selected" : ""}>${esc(PN("plan.afterDone", "After completion"))}</option></select></span><span class="muted pn-hint">${esc(PN("plan.projRepeatHint", "When you complete the project, a fresh copy with the same tasks comes back on the next date."))}</span></div>`;
}
/** Add the repeat field to the open project dialog (once), before its notes. */
function injectProjectRepeat() {
  const f = $('#modalWrap form[data-form="pj-project"]'); if (!f || f.querySelector(".pn-prep")) return;
  const p = f.dataset.id ? S.projects[f.dataset.id] : null;
  const at = f.querySelector(".pj-grid3") || f.querySelector('[name="notes"]'); if (!at) return;
  const div = document.createElement("div"); div.innerHTML = projectRepeatFieldHTML(p);
  (at.closest("label") && at.tagName !== "DIV" ? at.closest("label") : at).after(div.firstElementChild);
}
["new-project", "edit-project"].forEach(name => Layers.add("act:" + name, (a, inner) => { const r = inner(a); injectProjectRepeat(); return r; }));
(() => { // Layers "act:form:pj-project" (js/projects/project-pages.js), innermost
  Layers.add("act:form:pj-project", (args, inner) => {
    const form = args[0];
    const fr = form.pnRepFreq ? form.pnRepFreq.value : undefined;
    const rule = fr ? { freq: fr, interval: Math.max(1, parseInt(form.pnRepN.value, 10) || 1), strategy: form.pnRepMode.value === "fluid" ? "fluid" : "strict", ends: { type: "never" } } : null;
    const before = new Set(Object.keys(S.projects));
    const r = inner(args);
    if (fr === undefined) return r;
    const id = form.dataset.id || Object.keys(S.projects).find(k => !before.has(k));
    const p = id && S.projects[id];
    if (p && JSON.stringify(p.recurrence || null) !== JSON.stringify(rule)) { p.recurrence = rule ? Object.assign({}, rule, p.recurrence && rule.freq === p.recurrence.freq ? { occurrence: p.recurrence.occurrence } : {}) : null; saveProject(p); }
    return r;
  });
})();

/* ======================================================================
   4. OmniFocus: availability switch, Focus on projects/areas, Forecast, Projects outline
   ====================================================================== */
const AVAIL = [["available", "Available"], ["remaining", "Remaining"], ["first", "First available"]];
const availMode = view => ((S.ui.avail || {})[view] || "available");
/** The availability switch of a view (available / remaining / all), the current mode pressed. */
function availSwitchHTML(view) {
  const m = availMode(view);
  return `<span class="seg sm pn-avail" role="group" aria-label="${esc(PN("plan.availability", "Show"))}">${AVAIL.map(([v, l]) => `<button type="button" class="${m === v ? "on" : ""}" data-act="pn-avail" data-k="${esc(view)}" data-v="${v}" aria-pressed="${m === v}">${esc(PN("plan.avail." + v, l))}</button>`).join("")}</span>`;
}
ACT["pn-avail"] = (el, e, c) => { S.ui.avail = Object.assign({}, S.ui.avail || {}, { [el.dataset.k]: c.v }); headKey = null; renderBody(); };

/* ---------- Focus (OmniFocus): scope every list to chosen projects and/or areas ---------- */
const pfocus = () => { const f = lpGet("pfocus", null); return f && ((f.projects || []).length || (f.areas || []).length) ? { projects: f.projects || [], areas: f.areas || [] } : null; };
/** Whether project p is inside the focus f (itself, its area, or an ancestor project in it). */
function projectInFocus(p, f) {
  let x = p; const seen = new Set();
  while (x && !seen.has(x.id)) { seen.add(x.id); if (f.projects.includes(x.id) || (x.areaId && f.areas.includes(x.areaId))) return true; x = x.parentId ? S.projects[x.parentId] : null; }
  return false;
}
/** Tasks inside the focused projects/areas (sub-projects included); everything when no focus is set. */
function focusScoped(list) {
  const f = pfocus(); if (!f) return list;
  return list.filter(t => { const p = S.projects[t.projectId]; return p ? projectInFocus(p, f) : !!(t.areaId && f.areas.includes(t.areaId)); });
}
function setFocus(f) { lpSet("pfocus", f && ((f.projects || []).length || (f.areas || []).length) ? f : null); headKey = null; render(); }
const focusNames = f => f.areas.map(id => (areaById(id) || {}).name).concat(f.projects.map(id => (S.projects[id] || {}).name)).filter(Boolean);
/** The "Focus on projects" dialog: areas and active projects to tick; every list then shows only their tasks. */
function openFocusPicker() {
  const f = pfocus() || { projects: [], areas: [] };
  const areas = visibleAreas(); const ps = activeProjects().sort((a, b) => a.name.localeCompare(b.name));
  openModal(`<h2>${esc(PN("plan.focusTitle", "Focus on projects"))}</h2><p class="sub">${esc(PN("plan.focusSub", "Every list then shows only tasks from what you pick, until you clear the focus. The Inbox stays as it is."))}</p>
    <form class="stack" data-form="pf-pick">${areas.length ? `<div class="fp-h">${esc(PN("plan.areas", "Areas"))}</div><div class="pf-grid">${areas.map(a => `<label class="pj-check"><input type="checkbox" name="area" value="${esc(a.id)}" ${f.areas.includes(a.id) ? "checked" : ""}> ${esc(a.name)}</label>`).join("")}</div>` : ""}
    <div class="fp-h">${esc(PN("plan.projects", "Projects"))}</div><div class="pf-grid">${ps.map(p => `<label class="pj-check"><input type="checkbox" name="project" value="${esc(p.id)}" ${f.projects.includes(p.id) ? "checked" : ""}> ${esc(p.name)}</label>`).join("") || `<p class="muted">${esc(PN("plan.noProjects", "No projects yet."))}</p>`}</div>
    <div class="row-btns"><button class="btn primary">${esc(PN("plan.focusApply", "Focus"))}</button>${pfocus() ? `<button type="button" class="btn" data-act="pf-clear">${esc(PN("plan.focusClear", "Clear focus"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(PN("plan.cancel", "Cancel"))}</button></div></form>`);
}
ACT["form:pf-pick"] = form => { const v = n => [...form.querySelectorAll(`input[name="${n}"]:checked`)].map(x => x.value); closeModal(); setFocus({ projects: v("project"), areas: v("area") }); };
ACT["pf-open"] = (el, e) => { if (e) e.stopPropagation(); openFocusPicker(); };
ACT["pf-clear"] = (el, e) => { if (e) e.stopPropagation(); const mw = $("#modalWrap"); if (mw && !mw.hidden) closeModal(); const prev = pfocus(); setFocus(null); toast(PN("plan.focusCleared", "Focus cleared. Every list shows everything again."), () => setFocus(prev)); };
ACT["pf-project"] = (el, e, c) => { e.stopPropagation(); setFocus({ projects: [c.v], areas: [] }); };
AFTER.push(meta => {
  const f = pfocus(); const vb = $("#viewBody"); if (!f || !vb || S.route === "inbox" || /^settings/.test(S.route)) return;
  const b = document.createElement("div"); b.className = "banner pf-banner";
  b.innerHTML = `${ic("scope")}<span>${esc(PN("plan.focusOn", "Focused on {names}", { names: focusNames(f).join(", ") || "…" }))}</span><span class="sp"></span><button type="button" class="btn sm" data-act="pf-open">${esc(PN("plan.focusChange", "Change"))}</button><button type="button" class="btn sm" data-act="pf-clear">${esc(PN("plan.focusClear", "Clear focus"))}</button>`;
  const lb = vb.querySelector(".local-banner"); if (lb) lb.after(b); else vb.prepend(b);
});

/* ---------- Forecast (OmniFocus): a strip of days with counts, then that day's items ---------- */
ROUTES.push(route => route === "forecast" ? { kind: "forecast", title: PN("plan.forecastTitle", "Forecast"), sub: PN("plan.forecastSub", "Due, planned and deferred items and calendar events by day."), get defaults() { return { status: "next", due: S.ui.fcDay && S.ui.fcDay !== "past" ? S.ui.fcDay : today() }; }, placeholder: "Add a task due on the selected day", get headKey() { return S.ui.fcDay || ""; } } : null);
NAV_EXTRA.push({ group: "extras", route: "forecast", label: PN("plan.forecastNav", "Forecast"), icon: "forecast" });
const FC_DAYS = 14;
/** The Forecast data: open tasks by day from today for FC_DAYS days, overdue ones and calendar events (Pipes "forecast" adds more). */
function forecastData() {
  const T = today(); const end = addDays(T, FC_DAYS - 1);
  const ts = heldOut(areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference"));
  const evs = typeof listCalEvents === "function" && typeof calEventsHaveSource === "function" && calEventsHaveSource() ? listCalEvents(T, end) : [];
  const rep = S.settings.upcomingRepeats === false || typeof Recur === "undefined" ? [] : ts.filter(t => t.recurrence && !t.recurrence.paused).flatMap(t => Recur.occurrences(t, addDays(T, 1), end, 20).map(d => ({ t, d: dateOf(d) })));
  const day = d => ({
    due: ts.filter(t => t.due && dateOf(t.due) === d), planned: ts.filter(t => t.planned && Engine.plannedDay(t, T) === d && !(t.due && dateOf(t.due) === d)),
    defer: ts.filter(t => t.start && dateOf(t.start) === d), repeats: rep.filter(x => x.d === d).map(x => x.t),
    events: typeof calEventsOn === "function" ? calEventsOn(d, evs) : [],
  });
  const past = ts.filter(t => t.due && dateOf(t.due) < T);
  return Pipes.run("forecast", { T, end, day, past }); // js/projects/tags.js: the forecast tag
}
ACT["fc-day"] = (el, e, c) => { S.ui.fcDay = c.v; headKey = null; renderBody(); };
BODY.forecast = () => {
  const F = forecastData(); const sel = S.ui.fcDay || F.T;
  const cell = (d, label, top, n, parts, extra) => `<button type="button" class="fc-day ${sel === d ? "on" : ""} ${extra || ""}" data-act="fc-day" data-v="${esc(d)}" aria-pressed="${sel === d}" title="${esc(parts.join(" · "))}"><span class="fc-wd">${esc(top)}</span><b class="fc-num">${esc(label)}</b><span class="fc-n ${n ? "" : "zero"}">${n || "–"}</span><span class="fc-dots">${parts.map(p => `<i class="fc-dot fc-${p.split(" ")[1]}"></i>`).join("")}</span></button>`;
  let strip = cell("past", "!", PN("plan.pastDue", "Past"), F.past.length, F.past.length ? [`${F.past.length} due`] : [], F.past.length ? "fc-over" : "");
  for (let i = 0; i < FC_DAYS; i++) {
    const d = addDays(F.T, i); const x = F.day(d); const dt = parseYmd(d);
    const parts = [x.due.length && I7("fcDue", "{n} due", { n: x.due.length }), x.planned.length && I7("fcPlanned", "{n} planned", { n: x.planned.length }), x.defer.length && I7("fcDefer", "{n} defer", { n: x.defer.length }), x.repeats.length && I7("fcRepeat", "{n} repeat", { n: x.repeats.length }), x.events.length && I7("fcEvents", "{n} events", { n: x.events.length })].filter(Boolean);
    strip += cell(d, String(dt.getDate()), i === 0 ? PN("plan.today", "Today") : dt.toLocaleDateString(undefined, { weekday: "short" }), x.due.length + x.planned.length + x.defer.length + x.repeats.length + x.events.length, parts, i === 0 ? "fc-today" : "");
  }
  let h = `<div class="fc-strip-wrap"><div class="fc-strip" role="group" aria-label="${esc(PN("plan.forecastDays", "Days"))}">${strip}</div></div>`;
  if (sel === "past") return h + (F.past.length ? groupHTML(esc(PN("plan.pastDueH", "Past due")), F.past.sort(byDefault), { cls: "overdue" }) : emptyHTML("forecast", PN("plan.nothingPast", "Nothing past due"), PN("plan.nothingPastText", "Every deadline is still ahead.")));
  const x = F.day(sel);
  h += `<h2 class="fc-h">${esc(sel === F.T ? PN("plan.today", "Today") : fmtDate(sel))} <span class="muted">${esc(calLong(sel, { weekday: "long", month: "long", day: "numeric" }))}</span></h2>`;
  if (sel === F.T && F.past.length) h += groupHTML(esc(PN("plan.pastDueH", "Past due")), F.past.sort(byDefault), { cls: "overdue", key: "fc-past", collapsed: true });
  if (x.events.length && typeof calEventRow === "function") h += `<div class="group"><div class="group-h">${ic("cal")}${esc(PN("plan.events", "Calendar"))}<span class="n">${x.events.length}</span></div><div class="list ev-list" role="list">${x.events.map(e => calEventRow(e, sel)).join("")}</div></div>`;
  h += groupHTML(esc(PN("plan.dueH", "Due")), x.due.sort(byDefault));
  h += groupHTML(esc(PN("plan.plannedH", "Planned")), x.planned.sort(byDefault));
  h += groupHTML(esc(PN("plan.deferH", "Becomes available")), x.defer.sort(byDefault));
  if (x.repeats.length) h += `<div class="group"><div class="group-h">${ic("repeat")}${esc(PN("plan.repeatsH", "Repeats"))}<span class="n">${x.repeats.length}</span></div>${x.repeats.map(t => ghostRowHTML(t, sel)).join("")}</div>`;
  if (!x.due.length && !x.planned.length && !x.defer.length && !x.events.length && !x.repeats.length) h += emptyHTML("forecast", PN("plan.nothingDay", "Nothing on this day"), PN("plan.nothingDayText", "Pick another day in the strip, or add a task due on this day above."));
  return h + onboarding();
};
bodyLayers("forecast");

/* ---------- Projects outline (OmniFocus Projects perspective): areas → projects → sections → action groups → actions ---------- */
ROUTES.push(route => route === "outline" ? { kind: "outline", title: PN("plan.outlineTitle", "Projects outline"), sub: PN("plan.outlineSub", "Every project with its action groups and actions."), noQuickAdd: true, wide: false,
  get actions() { return availSwitchHTML("outline") + `<button type="button" class="btn sm ${pfocus() ? "on" : ""}" data-act="pf-open">${ic("scope")}${esc(PN("plan.focusBtn", "Focus…"))}</button>`; }, get headKey() { return availMode("outline") + (pfocus() ? "f" : ""); } } : null);
NAV_EXTRA.push({ group: "extras", route: "outline", label: PN("plan.outlineNav", "Projects outline"), icon: "outline" });
const FLOW_L = { parallel: "Parallel", "seq-all": "Sequential", "seq-section": "Sequential by section", "per-section": "Per section" };
BODY.outline = () => {
  const c = ctx(); const later = Engine.laterMap(S.projects, all(), c); const mode = availMode("outline"); const f = pfocus();
  const live = areaFiltered(all());
  const projs = activeProjects().filter(p => !f || projectInFocus(p, f));
  const kidsOf = id => projs.filter(p => (p.parentId || null) === id).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name));
  const roots = projs.filter(p => !p.parentId || !projs.some(x => x.id === p.parentId));
  const node = (p, depth) => {
    const all0 = live.filter(t => t.projectId === p.id);
    const shown = Engine.availabilityFilter(all0, mode, c, later, S.projects);
    const secIdx = new Map((p.sections || []).map((s, i) => [s.id, i]));
    shown.sort((a, b) => (secIdx.has(a.sectionId) ? secIdx.get(a.sectionId) : 1e6) - (secIdx.has(b.sectionId) ? secIdx.get(b.sectionId) : 1e6) || (a.order ?? 1e9) - (b.order ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0));
    const key = "olp-" + p.id; const open = S.ui.expanded[key] !== false;
    const nAvail = all0.filter(t => Engine.isAvailable(t, c, later)).length, nOpen = all0.filter(t => isOpen(t) && t.status !== "reference").length;
    const deferred = Engine.projectDeferredUntil(p, S.projects, c);
    const chips = [`<span class="chip">${esc(PN("plan.flow." + (p.flow || "parallel"), FLOW_L[p.flow || "parallel"] || p.flow))}</span>`,
      p.status !== "active" ? `<span class="chip warnchip">${esc(p.status === "waiting" ? PN("plan.onHold", "On hold") : PN("plan.somedayChip", "Someday"))}</span>` : "",
      deferred ? `<span class="chip">${ic("play")}${esc(PN("plan.deferredUntil", "Deferred until {day}", { day: fmtDate(deferred) }))}</span>` : "",
      p.due ? `<span class="chip">${ic("today")}${esc(PN("plan.dueOn", "Due {day}", { day: fmtDate(p.due) }))}</span>` : "",
      p.recurrence ? `<span class="chip" title="${esc(Recur.describe(p.recurrence))}">${ic("repeat")}${esc(PN("plan.repeats", "Repeats"))}</span>` : ""].join("");
    let body = "";
    if (open) {
      const groups = new Map(); shown.forEach(t => { const k = secIdx.has(t.sectionId) ? t.sectionId : ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
      groups.forEach((ts, k) => { const s = (p.sections || []).find(x => x.id === k); body += (s ? `<div class="ol-sec">${esc(s.title || s.name || PN("plan.untitledSection", "Untitled section"))}</div>` : "") + listHTML(ts, t => ({ noProject: true, later: !Engine.isAvailable(t, c, later) })); });
      if (!shown.length) body += `<p class="muted pad ol-none">${esc(mode === "available" ? PN("plan.noneAvail", "Nothing available right now.") : PN("plan.noneLeft", "No open actions."))}</p>`;
      kidsOf(p.id).forEach(k => { body += node(k, depth + 1); });
    }
    return `<div class="ol-proj" data-proj="${esc(p.id)}" style="--depth:${depth}"><div class="ol-ph"><button type="button" class="twisty ${open ? "open" : ""}" data-act="twist" data-v="${esc(key)}" data-default="open" aria-expanded="${open}" aria-label="${esc(PN("plan.toggleProject", "Show or hide this project's actions"))}">${ic("arrowr")}</button><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span><button type="button" class="ol-pname" data-act="nav" data-route="project-${esc(p.id)}">${esc(p.name)}</button><span class="ol-cnt muted">${esc(PN("plan.counts", "{a} available · {o} open", { a: nAvail, o: nOpen }))}</span><span class="ol-chips">${chips}</span><button type="button" class="btn sm ol-focus" data-act="pf-project" data-v="${esc(p.id)}" title="${esc(PN("plan.focusThis", "Focus on this project"))}">${ic("scope")}</button></div><div class="ol-pb">${body}</div></div>`;
  };
  const areas = visibleAreas(); let h = "";
  areas.forEach(a => { const rs = roots.filter(p => p.areaId === a.id); if (rs.length) h += `<div class="ol-area"><div class="ol-ah">${ic("area")}${esc(a.name)}</div>${rs.map(p => node(p, 0)).join("")}</div>`; });
  const loose = roots.filter(p => !p.areaId || !areaById(p.areaId)); if (loose.length) h += `<div class="ol-area"><div class="ol-ah">${esc(areas.length ? PN("plan.noArea", "No area") : PN("plan.projects", "Projects"))}</div>${loose.map(p => node(p, 0)).join("")}</div>`;
  const single = Engine.availabilityFilter(live.filter(t => !t.projectId && t.status !== "inbox"), mode, c, later, S.projects).filter(t => !f);
  if (single.length) h += groupHTML(esc(PN("plan.single", "Single actions (no project)")), single.sort(byDefault), { key: "ol-single", collapsed: true });
  return (h || emptyHTML("outline", PN("plan.noProjectsH", "No projects"), f ? PN("plan.noFocusProjects", "Nothing in focus matches. Change or clear the focus.") : PN("plan.noProjectsText", "Create a project to see it here."))) + onboarding();
};

addStyle(`
  .tb-hide{display:none!important}
  .tagbar{flex-wrap:wrap;gap:6px;margin:0 0 10px}
  .tagbar .tb-key{margin-left:6px;font-size:10px;padding:0 4px}
  .tagbar .tb-jump{margin-left:auto}
  .tj-list{display:flex;flex-direction:column;gap:2px;margin-top:10px;max-height:50vh;overflow:auto}
  .tj-item{display:flex;align-items:center;gap:10px;padding:8px 10px;border:0;background:none;border-radius:8px;text-align:left;font:inherit;color:var(--fg);cursor:pointer}
  .tj-item.on,.tj-item:hover{background:var(--accent-soft);color:var(--accent-ink)}
  .tj-item .i{margin-left:auto;width:16px;height:16px}
  .tj-nokey{opacity:.4}
  .pn-when{margin:4px 0 10px}
  .pn-when-btns{flex-wrap:wrap;gap:6px}
  .pn-when-btns input[type=date]{flex:0 1 150px;min-width:0}
  .pn-hint{font-size:12px;margin:6px 0 0}
  .pn-seq{margin:4px 0 10px}
  .group-h.evening{color:var(--accent-ink)}
  .up-ghost{cursor:grab;font-style:italic;border-left:2px dashed var(--line)} /* a preview, shown by the dashed check, edge and italics, not opacity: faded text failed AA contrast (KA11Y-04) */
  .up-ghost .row-title{color:var(--muted)}
  .up-ghost .ghost-check{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:1.5px dashed var(--line);border-radius:50%;flex:0 0 20px;color:var(--muted)}
  .up-ghost .ghost-check .i{width:12px;height:12px}
  .pn-ghosts{margin-top:0}
  .pn-avail{flex-wrap:wrap}
  .pn-tagkeys{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
  .pn-tagkey{flex-direction:row;align-items:center;justify-content:space-between;gap:8px}
  .pn-tagkey input{flex:0 0 44px;width:44px;text-align:center}
  .pn-prep .hstack{flex-wrap:wrap;gap:6px}
  .pf-banner{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
  .pf-banner .sp{flex:1}
  .pf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px}
  .fc-strip-wrap{overflow-x:auto;margin:0 0 14px;padding-bottom:4px}
  .fc-strip{display:flex;gap:6px;min-width:max-content}
  .fc-day{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:54px;padding:6px 4px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--fg);font:inherit;cursor:pointer}
  .fc-day.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink)}
  .fc-day.fc-over .fc-n{color:var(--warn)}
  .fc-wd{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
  .fc-num{font-family:var(--f-display);font-size:18px;line-height:1.1}
  .fc-n{font-size:12px;font-weight:600}
  .fc-n.zero{color:var(--muted);font-weight:400}
  .fc-dots{display:flex;gap:2px;min-height:6px}
  .fc-dot{width:6px;height:6px;border-radius:50%;background:var(--muted)}
  .fc-dot.fc-due{background:var(--p1)}.fc-dot.fc-planned{background:var(--accent)}.fc-dot.fc-defer{background:var(--p3)}.fc-dot.fc-events{background:var(--p2)}.fc-dot.fc-repeat{background:var(--line)}
  .fc-h{font-family:var(--f-display);font-size:18px;margin:4px 0 8px}
  .ol-area{margin:0 0 16px}
  .ol-ah{display:flex;align-items:center;gap:6px;font-weight:600;color:var(--muted);text-transform:uppercase;font-size:12px;letter-spacing:.05em;margin:8px 0 6px}
  .ol-proj{margin-left:calc(var(--depth) * 18px);border-left:2px solid var(--line);padding-left:8px;margin-bottom:8px}
  .ol-ph{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:32px}
  .ol-ph .twisty .i{transition:transform .15s}.ol-ph .twisty.open .i{transform:rotate(90deg)}
  .ol-ph .dot{margin:0}
  .ol-cnt{font-size:12px}
  .ol-chips{display:flex;gap:4px;flex-wrap:wrap}
  .ol-focus{margin-left:auto}
  .ol-sec{font-size:12px;font-weight:600;color:var(--muted);margin:6px 0 2px 4px}
  .ol-none{margin:4px 0}
`);
