/* Fixture for app/test/html-tag.smoke.js (HT-33): js/taskwarrior/timers-and-stats-ui.js exactly as it was before its markup
 * moved to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and
 * requires the same markup. Never loaded by the app. The original header follows. */
/* Taskwarrior round-2 follow-up, pages (loaded on first use by js/taskwarrior/virtual-tags-and-timers.js; prefix tw2, strings tw2.*).
 * Clean-room from task(1) "active", "stats", "udas" and Timewarrior's interval lists.
 *   Active timers (rows 9, 134, 200, 201): the main timer and every extra one, with Stop; a timer without a task (a note
 *     and tags); today's intervals of every task and of task-less timers, with the day's total.
 *   Statistics (row 144): tasks per status, open / done / in Trash, average age of open tasks, average time to complete,
 *     added and completed per week over the last four weeks, tagged / annotated / with a due date / blocked / repeating,
 *     tracked time, intervals and the size of the data (lib/tw-r2.js stats).
 *   Properties report (row 145): every global and project property with its type, where it is defined, the number of
 *     tasks with a value and the number of distinct values; values whose property no longer exists (+ORPHAN) per key
 *     (lib/tw-r2.js udaUsage).
 * Loads lazily (lazy, loaded by js/taskwarrior/reports.js Lazy.group("taskwarrior"),
 *   js/taskwarrior/virtual-tags-and-timers.js), not at start-up.
 * ACT handlers: nav-search, form:tw2-iv, tw2-ivdel (intervals by clock time, row 200). Strings: date.*, dx.*, fd.*, filters.*, focus.*, i7.*, ix.*, lf.*, nav.*, ox.*,
 *   projects.*, tt.*, tw2.*, twb.*, vx.*, w7d.*.
 * Tests: features.smoke.js.
 */
"use strict";
globalThis.TwTimersUI = (() => {
  const L2 = TwR2Lib;
  const T = LXP("tw2.");
  const hm = sec => SP.fmtHM(Math.max(0, Math.round(sec)));
  const clock = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const titleOf = id => { const t = S.tasks[id]; return t ? t.title || I7s("Untitled") : T("gone", "(deleted task)"); };
  const open = id => `<button type="button" class="linkish" data-act="open" data-id="${esc(id)}">${esc(titleOf(id))}</button>`;
  const days = ms => (ms == null ? "–" : LX("fd.soonN", "{n} days", { n: (Math.round(ms / 864e5 * 10) / 10).toLocaleString() }));
  const table = (head, rows) => `<div class="tw2-tw"><table class="tw2-t"><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;

  /* ---------------------------------------------------------------- Active timers */
  function active() {
    const now = Date.now(); const tr = S.settings.tracking; const rows = [];
    if (tr && tr.taskId) rows.push(`<tr><td>${open(tr.taskId)}</td><td>${esc(T("main", "Main timer"))}</td><td class="mono">${clock(tr.since)}</td><td class="mono">${hm((now - tr.since) / 1000)}</td><td><button type="button" class="btn sm" data-act="tw2" data-do="stop-main">${ic("pause")}${esc(LX("w7d.presStop", "Stop"))}</button></td></tr>`);
    TW2.timers().forEach(x => rows.push(`<tr><td>${x.taskId ? open(x.taskId) : esc(x.note || LX("tt.fsNoTask", "No task")) + (x.tags || []).map(g => ` <span class="chip">#${esc(g)}</span>`).join("")}</td><td>${esc(x.taskId ? T("alongside", "alongside") : T("free", "Without a task"))}</td><td class="mono">${clock(x.since)}</td><td class="mono">${hm((now - x.since) / 1000)}</td><td><button type="button" class="btn sm" data-act="tw2" data-do="stop" data-v="${esc(x.id)}">${ic("pause")}${esc(LX("w7d.presStop", "Stop"))}</button></td></tr>`));
    const running = rows.length ? table([T("what", "Task or note"), LX("focus.timer", "Timer"), T("since", "Since"), T("elapsed", "Elapsed"), ""], rows) : emptyHTML("clock", T("none", "No timer is running"), T("noneSub", "Start one on a task (Y, or its play button), track a second task alongside from its details, or start a timer without a task below."));
    const free = `<form data-form="tw2-free" class="fl-inline tw2-free"><input class="ctl sm" name="note" maxlength="200" placeholder="${esc(T("notePh", "What are you working on?"))}" aria-label="${esc(LX("tt.fsNote", "Note"))}"><input class="ctl sm" name="tags" maxlength="200" placeholder="${esc(T("tagsPh", "tags, comma separated"))}" aria-label="${esc(LX("filters.tags", "Tags"))}"><button class="btn sm primary">${ic("play")}${esc(T("startFree", "Start a timer without a task"))}</button></form>`;
    // today's intervals
    const sod = new Date(); sod.setHours(0, 0, 0, 0); const from = sod.getTime() + sondMin() * 60000 - (new Date().getHours() * 60 + new Date().getMinutes() < sondMin() ? 864e5 : 0);
    const ivs = [];
    Object.values(S.tasks).forEach(t => { if (!t || t.deletedAt) return; TW2.intervalsOf(t).forEach(iv => { if ((iv.e || now) > from) ivs.push({ s: iv.s, e: iv.e, label: open(t.id), k: iv.k }); }); });
    TW2.timeLog().forEach(x => { if (x.e > from) ivs.push({ s: x.s, e: x.e, label: esc(x.note || LX("tt.fsNoTask", "No task")) + (x.tags || []).map(g => ` <span class="chip">#${esc(g)}</span>`).join(""), k: "free" }); });
    TW2.timers().filter(x => !x.taskId).forEach(x => ivs.push({ s: x.since, e: null, label: esc(x.note || LX("tt.fsNoTask", "No task")), k: "free" }));
    ivs.sort((a, b) => b.s - a.s);
    const total = ivs.reduce((a, iv) => a + ((iv.e || now) - Math.max(iv.s, from)) / 1000, 0);
    const list = ivs.length ? table([LX("vx.from", "From"), LX("vx.to", "To"), LX("i7.s.Duration", "Duration"), T("what", "Task or note")], ivs.slice(0, 200).map(iv => `<tr><td class="mono">${clock(iv.s)}</td><td class="mono">${iv.e ? clock(iv.e) : esc(LX("ox.plgRunning", "running"))}</td><td class="mono">${hm(((iv.e || now) - iv.s) / 1000)}</td><td>${iv.label}${iv.k === "alongside" ? ` <span class="muted">· ${esc(T("alongside", "alongside"))}</span>` : ""}</td></tr>`)) : `<p class="muted">${esc(T("noIv", "No time intervals today yet."))}</p>`;
    return `<section class="tw2-sec">${running}${free}</section><section class="tw2-sec"><h3>${esc(LX("date.today", "Today"))} <span class="muted">${esc(hm(total))}</span></h3>${list}</section>`;
  }

  /* ---------------------------------------------------------------- Statistics */
  function stats() {
    const tasks = Object.values(S.tasks); const s = L2.stats(tasks, Date.now());
    let size = 0; try { size = JSON.stringify(tasks).length + JSON.stringify(Object.values(S.projects)).length; } catch (e) { size = 0; }
    const kb = n => (n / 1024 >= 1024 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
    const row = (k, v) => `<tr><th scope="row">${esc(k)}</th><td class="mono">${esc(String(v))}</td></tr>`;
    const st = Object.keys(s.byStatus).sort((a, b) => s.byStatus[b] - s.byStatus[a]).map(k => row(STATUS[k] || k, s.byStatus[k]));
    const main = [row(LX("lf.s.tasks", "Tasks"), s.total), row(T("sOpen", "Open"), s.open), row(T("sDone", "Done or archived"), s.done), row(LX("i7.s.InTrash", "In Trash"), s.trash),
      row(T("sAge", "Average age of open tasks"), days(s.avgAgeMs)), row(T("sComplete", "Average time to complete"), days(s.avgCompleteMs)),
      row(T("sAdded", "Added per week (last 4 weeks)"), (Math.round(s.addedPerWeek * 10) / 10).toLocaleString()), row(T("sCompleted", "Completed per week (last 4 weeks)"), (Math.round(s.completedPerWeek * 10) / 10).toLocaleString()),
      row(T("sTagged", "Tagged"), s.tagged), row(T("sAnnotated", "With comments"), s.annotated), row(T("sDue", "With a due date"), s.withDue), row(LX("twb.u.k.blocked", "Blocked"), s.blocked), row(LX("twb.k.sRecurring", "Repeating"), s.repeating),
      row(T("sTracked", "Tracked time"), hm(s.trackedSec)), row(T("ivTitle", "Time intervals"), s.intervals), row(LX("nav.projects", "Projects"), Object.values(S.projects).filter(p => p && !p.deletedAt).length), row(T("sSize", "Data size (tasks and projects)"), kb(size))];
    const wk = table([T("week", "Week from"), LX("dx.hist.added", "Added"), LX("projects.st.completed", "Completed")], s.weeks.map(w => `<tr><td>${esc(fmtDate(ymd(new Date(w.from))))}</td><td class="mono">${w.added}</td><td class="mono">${w.completed}</td></tr>`));
    return `<div class="tw2-grid"><section class="tw2-sec"><h3>${esc(LX("vx.summary", "Summary"))}</h3><table class="tw2-t tw2-kv"><tbody>${main.join("")}</tbody></table></section><section class="tw2-sec"><h3>${esc(T("sByStatus", "By status"))}</h3><table class="tw2-t tw2-kv"><tbody>${st.join("")}</tbody></table><h3>${esc(T("sWeeks", "Last four weeks"))}</h3>${wk}</section></div>`;
  }

  /* ---------------------------------------------------------------- Properties report (udas) */
  function fieldsAll() {
    const out = []; const gl = TWP.globals(); const gids = new Set(gl.map(f => f.id));
    gl.forEach(f => out.push({ id: f.id, name: f.name, type: f.type, scope: T("global", "Global (every project)") }));
    Object.values(S.projects).forEach(p => { if (!p || p.deletedAt || !AFDB.fieldsOf) return; AFDB.fieldsOf(p).forEach(f => { if (gids.has(f.id) || (TWP.formerGlobal && TWP.formerGlobal(f.id))) return; const have = out.find(x => x.id === f.id); if (have) { if (!have.scope.includes(p.name)) have.scope += ", " + p.name; } else out.push({ id: f.id, name: f.name, type: f.type, scope: p.name || "" }); }); });
    return out;
  }
  function udas() {
    const fs = fieldsAll(); const u = L2.udaUsage(fs, Object.values(S.tasks)); const typeName = ty => (PROP_TYPES[ty] && PROP_TYPES[ty].label ? (typeof PROP_TYPES[ty].label === "function" ? PROP_TYPES[ty].label() : PROP_TYPES[ty].label) : ty);
    const props = u.props.length ? table([LX("twb.u.k.prop", "Property"), LX("i7.s.Type", "Type"), T("uWhere", "Defined in"), T("uUsed", "Tasks with a value"), T("uValues", "Distinct values")], u.props.sort((a, b) => b.used - a.used || a.name.localeCompare(b.name)).map(p => `<tr><td>${esc(p.name)}</td><td>${esc(typeName(p.type))}</td><td>${esc(p.scope)}</td><td class="mono">${p.used}</td><td class="mono">${p.values}</td></tr>`))
      : emptyHTML("list", T("uNone", "No properties yet"), T("uNoneSub", "Define global properties in Settings → General, or add properties to a project's table."));
    const orph = u.orphans.length ? `${table([T("uKey", "Stored key"), T("uUsed", "Tasks with a value")], u.orphans.map(o => `<tr><td class="mono">${esc(o.key)}</td><td class="mono">${o.tasks} <button type="button" class="btn sm" data-act="nav-search" data-q="+ORPHAN">${esc(LX("ix.show", "Show"))}</button></td></tr>`))}`
      : `<p class="muted">${esc(T("uNoOrphans", "No orphan values: every stored value belongs to a property."))}</p>`;
    return `<section class="tw2-sec">${props}</section><section class="tw2-sec"><h3>${esc(T("uOrphans", "Orphan values"))}</h3><p class="sub">${esc(T("uOrphansSub", "Values kept on tasks for properties that were deleted or not imported. The filter +ORPHAN finds those tasks."))}</p>${orph}</section>`;
  }

  /* ---------------------------------------------------------------- actions */
  function act(el) {
    const d = el.dataset.do;
    if (d === "stop-main") { spStop(); scheduleRender(); }
    else if (d === "stop") TW2.stopTimer(el.dataset.v);
  }
  function form(f) {
    const note = f.note.value.trim(); const tags = f.tags.value.split(",").map(x => x.trim().replace(/^#/, "")).filter(Boolean);
    if (tags.some(x => TW2.refuseTag(x))) return;
    TW2.startTimer(null, { note, tags });
  }
  /* ---------------------------------------------------------------- intervals by clock time (round 11, row 200) */
  /* Timewarrior's "track 9:00 - 10:00" and "modify start / end": a task's finished interval is entered or corrected by
     its day and clock times; the tracked time per day (tsd, js/tasks/time-tracking.js spAddSec) moves with it. */
  const hhmm = ms => clock(ms);
  /** The stored interval of task t that key "s-e" names, or null. */
  const ivOf = (t, key) => { const [s, e] = String(key || "").split("-").map(Number); return (Array.isArray(t.intervals) ? t.intervals : []).find(x => x && x.s === s && x.e === e) || null; };
  /** Take interval iv off task t (its per-day seconds too) or, with sign 1, put it on. */
  function bookIv(t, iv, sign) {
    L2.splitByDay(iv.s, iv.e, sondMin()).forEach(p => spAddSec(t, p.day, sign * p.sec));
    if (sign < 0) t.intervals = (t.intervals || []).filter(x => !(x && x.s === iv.s && x.e === iv.e));
    else t.intervals = L2.addInterval(t.intervals, iv).sort((a, b) => a.s - b.s);
  }
  /** The interval dialog of task tid: key "s-e" edits that interval, "" adds one (today, the last hour). */
  function ivDialog(tid, key) {
    const t = S.tasks[tid]; if (!t || t.deletedAt) return;
    const iv = key ? ivOf(t, key) : null; if (key && !iv) return;
    const now = Date.now(), s = iv ? iv.s : now - 3600e3, e = iv ? iv.e : now;
    openModal(`<form data-form="tw2-iv" data-id="${esc(tid)}" data-v="${esc(key || "")}" autocomplete="off"><h2>${esc(iv ? LX("tw2iv.edit", "Change this interval") : LX("tw2iv.add", "Add an interval"))}</h2>
      <p class="sub">${esc(String(t.title || "").slice(0, 80))} · ${esc(LX("tw2iv.sub", "Clock times; an end before the start runs past midnight."))}</p>
      <div class="hstack" style="flex-wrap:wrap;gap:8px"><label class="lbl">${esc(LX("tw2iv.day", "Day"))}<input class="ctl" type="date" name="day" required value="${ymd(new Date(s))}"></label>
      <label class="lbl">${esc(LX("vx.from", "From"))}<input class="ctl" type="time" name="from" required value="${hhmm(s)}"></label><label class="lbl">${esc(LX("vx.to", "To"))}<input class="ctl" type="time" name="to" required value="${hhmm(e)}"></label></div>
      <div class="row-btns">${iv ? `<button type="button" class="btn" data-act="tw2-ivdel" data-id="${esc(tid)}" data-v="${esc(key)}">${ic("trash")}${esc(LX("tw2iv.del", "Delete interval"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("tw2iv.save", "Save interval"))}</button></div></form>`);
  }
  /** The interval [s, e] (ms) a day and two clock times give; an end at or before the start is the next day. Null when unreadable. */
  function ivFrom(day, from, to) {
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || ""), a = /^(\d{1,2}):(\d{2})$/.exec(from || ""), b = /^(\d{1,2}):(\d{2})$/.exec(to || "");
    if (!d || !a || !b) return null;
    const s = new Date(+d[1], +d[2] - 1, +d[3], +a[1], +a[2]).getTime(); let e = new Date(+d[1], +d[2] - 1, +d[3], +b[1], +b[2]).getTime();
    if (e <= s) e += 864e5;
    return { s, e };
  }
  ACT["form:tw2-iv"] = f => {
    const t = S.tasks[f.dataset.id]; if (!t || t.deletedAt) return closeModal();
    const nu = ivFrom(f.day.value, f.from.value, f.to.value); if (!nu) { toast(LX("tw2iv.bad", "Pick a day and both times.")); return; }
    const old = f.dataset.v ? ivOf(t, f.dataset.v) : null;
    if (old) { bookIv(t, old, -1); if (old.k) nu.k = old.k; }
    bookIv(t, nu, 1); saveTask(t); closeModal(); toast(LX("tw2iv.saved", "Interval saved")); if (S.openId === t.id) renderDrawer();
  };
  ACT["tw2-ivdel"] = el => {
    const t = S.tasks[el.dataset.id]; const iv = t && ivOf(t, el.dataset.v); if (!iv) return closeModal();
    bookIv(t, iv, -1); saveTask(t); closeModal(); toast(LX("tw2iv.deleted", "Interval deleted")); if (S.openId === t.id) renderDrawer();
  };
  ACT["nav-search"] = ACT["nav-search"] || (el => { const i = document.getElementById("search"); if (!i) return; i.value = el.dataset.q || ""; i.dispatchEvent(new Event("input", { bubbles: true })); });

  const css = document.createElement("style"); css.id = "tw2-css";
  css.textContent = `.tw2-sec{margin:0 0 18px}.tw2-sec h3{font-size:14px;margin:12px 0 6px}.tw2-tw{overflow-x:auto}.tw2-t{border-collapse:collapse;width:100%;font-size:13px}.tw2-t th,.tw2-t td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}.tw2-kv th{font-weight:500;color:var(--muted)}.tw2-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px}.tw2-free{margin-top:10px;flex-wrap:wrap;gap:6px}.linkish{background:none;border:0;padding:0;color:inherit;text-decoration:underline;cursor:pointer;font:inherit;text-align:left}`;
  document.head.appendChild(css);
  return { active, stats, udas, act, form, ivDialog, ivFrom };
})();
