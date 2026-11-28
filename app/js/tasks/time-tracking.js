/* Trellis × Super Productivity: time tracking, breaks + idle, Finish Day, Worklog + export, habit
   counters, rule-based boards, My Day sections, repeat extras and reminder extras.
   MIT attribution: small pure functions adapted from Super Productivity (MIT, © Johannes Millan) —
   stringToMs (src/app/ui/duration/string-to-ms.pipe.ts), streak calculation
   (src/app/features/simple-counter/get-simple-counter-streak-duration.ts), available hours
   (src/app/features/planner/util/calculate-available-hours.ts), worklog export rows/rounding
   (src/app/features/worklog/worklog-export/worklog-export.util.ts, src/app/util/round-duration.ts).
   Loads at start-up (an index.html script), main global SP.
   ACT handlers: sp-idle-choice, sp-idle-task, sp-idle-ok, sp-al-start, sp-al-myday, sp-al-tomorrow, sp-cd-start,
     sp-cd-x, sp-brk, sp-play, sp-dur, sp-focus, sp-behind, sp-dur-save, sp-dur-day, sp-dur-del, sp-dur-add,
     sp-md-addall, sp-md-tomorrow, sp-fd-tab, sp-fd-week, sp-fd-time, sp-fd-brk, sp-fd-met, sp-fd-reflect,
     sp-fd-remind, form:sp-fd-add, sp-fd-move, sp-fd-day, sp-fd-save, sp-wl-tog, sp-wl-edit, sp-wl-set, sp-wl-restore,
     sp-export, sp-ex, sp-ex-col, sp-ex-copy, sp-ex-dl, sp-c-inc, sp-c-dec, sp-c-toggle, sp-c-del, sp-c-note,
     form:sp-c-note, sp-c-new, sp-c-edit, form:sp-c-save, sp-b-move, sp-b-preset, sp-b-new, sp-b-edit, sp-bp-add,
     sp-bp-del, sp-b-save, sp-b-del, sp-set. Registers: ROUTES, AFTER ×3, NAV_EXTRA ×4, DRAWER_SECTIONS, ROW_META,
     COMPLETE_HOOKS, SWEEP_HOOKS, ALERT_AFTER, BODY ×3, Pipes: quickadd:fields, Layer points: sp:behindRoll,
     sp:matchPanel, act:sp-play, act:sp-fd-save, body:worklog, body:habits, act:sp-c-new, act:sp-c-edit,
     act:form:sp-c-save, body:boards, body:sp-board. Settings written: boards, counters, metrics, tracking (not in
     SYNC_KEYS), workDays (not in SYNC_KEYS). Strings: spv.*. Routes: finish-day, worklog, habits, boards,
     sp-settings, board-<id>.
   Tests: extension-order.smoke.js, ui-sp.smoke.js, ui-sp.test.js, wave9-data.smoke.js. */
"use strict";

/* ======================= pure helpers (Node-testable) ======================= */
const SP = (() => {
  // dup-ok: Node-required by unit tests (no core.js there)
  const pad = n => String(n).padStart(2, "0");
  // dup-ok: Node-required by unit tests (no core.js there)
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // dup-ok: Node-required by unit tests (no core.js there)
  const parseYmd = s => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  // dup-ok: Node-required by unit tests (no core.js there)
  const hmToMin = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; };
  // dup-ok: Node-required by unit tests (no core.js there)
  const isDone = t => t.status === "done" || t.status === "archived";

  // Adapted from Super Productivity (MIT, © Johannes Millan): src/app/ui/duration/string-to-ms.pipe.ts
  function strToMs(strValue) {
    if (!strValue) return 0;
    strValue = String(strValue).replace(",", ".");
    const simple = strValue.trim().match(/^(\d*\.?\d+)([smh]?)$/i);
    if (simple) {
      const amount = parseFloat(simple[1]); const unit = simple[2].toLowerCase();
      if (unit === "s") return amount * 1000;
      if (unit === "m") return amount * 60000;
      if (unit === "h") return amount * 3600000;
      return simple[1].includes(".") || amount <= 8 ? amount * 3600000 : amount * 60000;
    }
    const full = strValue.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (full) return +full[1] * 3600000 + +full[2] * 60000;
    let h, m, s, prev;
    strValue.replace(/([a-zA-Z]+)\s*/g, "$1 ").trim().split(" ").forEach(val => {
      if (!val) return;
      const last = val.slice(-1).toLowerCase(); const amount = parseFloat(val);
      if (last === "s") s = amount; else if (last === "m") m = amount; else if (last === "h") h = amount;
      else if (prev === "m") s = amount; else if (prev === "h") m = amount;
      prev = last;
    });
    if ([h, m, s].some(x => typeof x === "number")) {
      const n = x => (typeof x === "number" && !isNaN(x) ? x : 0);
      return n(s) * 1000 + n(m) * 60000 + n(h) * 3600000;
    }
    return 0;
  }
  /** Duration string → minutes (rounded). "0" → 0; unreadable → null. */
  function parseDuration(str) {
    const s = String(str == null ? "" : str).trim();
    if (!s) return null;
    if (/^0+([.,]0+)?[smh]?$/i.test(s)) return 0;
    const ms = strToMs(s);
    return ms > 0 ? Math.round(ms / 60000) : null;
  }
  /** seconds → "1h 05m" / "45m" / "0m" */
  function fmtHM(sec) { const m = Math.round(Math.max(0, sec || 0) / 60); const h = Math.floor(m / 60); return h ? `${h}h ${pad(m % 60)}m` : `${m}m`; }
  /** seconds → "1:05" (H:MM) */
  function fmtClock(sec) { const m = Math.floor(Math.max(0, sec || 0) / 60); return `${Math.floor(m / 60)}:${pad(m % 60)}`; }
  /** ms → "1h 30m" ("-" for zero), like SP's msToString */
  function msToString(ms) { const m = Math.round((ms || 0) / 60000); if (!m) return "-"; const h = Math.floor(m / 60); return [h ? h + "h" : "", m % 60 ? (m % 60) + "m" : ""].filter(Boolean).join(" "); }
  /** ms → "1:30" ("-" for zero), like SP's msToClockString */
  function msToClock(ms) { const m = Math.floor(Math.abs(ms || 0) / 60000); const s = `${Math.floor(m / 60)}:${pad(m % 60)}`; return s === "0:00" ? "-" : s; }
  /** Logical day for a moment: days start at `startOfNextDay` ("HH:MM", default 00:00). */
  function logicalDay(date, sond) { const off = hmToMin(sond) || 0; return ymd(new Date(date.getTime() - off * 60000)); }

  /* ----- time-spent data ----- */
  /** Per-day seconds of a task: t.tsd, or the legacy t.timeSpent (minutes) on its completion/update day. */
  function tsdOf(t) {
    if (t.tsd && typeof t.tsd === "object") return t.tsd;
    if (t.timeSpent > 0) { const at = t.completedAt || t.updatedAt || t.createdAt; return at ? { [ymd(new Date(at))]: t.timeSpent * 60 } : {}; }
    return {};
  }
  const sumTsd = tsd => Object.values(tsd || {}).reduce((a, b) => a + (b || 0), 0);
  /** Σ max(0, estimate − spent) over open tasks, in seconds. */
  function estimateRemaining(tasks) { return tasks.filter(t => !isDone(t)).reduce((a, t) => a + Math.max(0, (t.estimate || 0) * 60 - sumTsd(tsdOf(t))), 0); }
  /** Idle resolution: idle time is subtracted first, then the choice is applied. */
  function idleSplit(awaySec, choice, taskFrac = 0.5) {
    const a = Math.max(0, Math.round(awaySec));
    if (choice === "task") return { subtract: a, toTask: a, toBreak: 0 };
    if (choice === "break") return { subtract: a, toTask: 0, toBreak: a };
    if (choice === "both") { const tt = Math.round(a * Math.max(0, Math.min(1, taskFrac))); return { subtract: a, toTask: tt, toBreak: a - tt }; }
    return { subtract: a, toTask: 0, toBreak: 0 };
  }

  /* ----- habit streaks ----- */
  // Adapted from Super Productivity (MIT, © Johannes Millan): src/app/features/simple-counter/get-simple-counter-streak-duration.ts
  // counter: {countOnDay, streakMin, streakMode: "days"|"weekly", streakWeekDays: [0..6], weeklyTarget, type}
  function streak(counter, now, sond) {
    const cod = counter.countOnDay || {};
    const min = counter.streakMin; if (!min) return 0;
    const need = counter.type === "stopwatch" ? min * 60 : min;
    const todayD = parseYmd(logicalDay(now, sond));
    const met = d => (cod[ymd(d)] || 0) >= need;
    if (counter.streakMode === "weekly") {
      const freq = counter.weeklyTarget || 0; if (freq < 1) return 0;
      const weekStart = d => { const r = new Date(d); const day = r.getDay(); r.setDate(r.getDate() - (day === 0 ? 6 : day - 1)); return r; };
      const weekCount = ws => { let c = 0; for (let i = 0; i < 7; i++) { const x = new Date(ws); x.setDate(x.getDate() + i); if (met(x)) c++; } return c; };
      const cur = weekStart(todayD); const curCount = weekCount(cur);
      const ws = new Date(cur); const curMet = curCount >= freq; if (!curMet) ws.setDate(ws.getDate() - 7);
      let total = 0;
      for (let i = 0; i < 520; i++) { const c = weekCount(ws); if (c >= freq) { total += c; ws.setDate(ws.getDate() - 7); } else break; }
      if (total > 0 && !curMet) return total + curCount;
      return total || curCount;
    }
    const days = {}; (counter.streakWeekDays || [0, 1, 2, 3, 4, 5, 6]).forEach(d => { days[d] = true; });
    if (!Object.keys(days).length) return 0;
    const back = d => { let i = 0; while (!days[d.getDay()] && i++ <= 7) d.setDate(d.getDate() - 1); };
    const d = new Date(todayD); back(d);
    if (ymd(d) === ymd(todayD) && !met(d)) { d.setDate(d.getDate() - 1); back(d); } // today not met yet doesn't break the streak
    let n = 0;
    while (met(d) && n < 5000) { n++; d.setDate(d.getDate() - 1); back(d); }
    return n;
  }

  /* ----- capacity ----- */
  const WH_DEF = { enabled: true, start: "09:00", end: "17:00", lunch: false, lunchStart: "13:00", lunchEnd: "14:00" };
  const wh = w => Object.assign({}, WH_DEF, w || {});
  // Adapted from Super Productivity (MIT, © Johannes Millan): src/app/features/planner/util/calculate-available-hours.ts
  function availableMinutes(workHours) {
    const w = wh(workHours);
    if (!w.enabled) return 8 * 60;
    const s = hmToMin(w.start), e = hmToMin(w.end);
    if (s == null || e == null) return 8 * 60;
    let avail = e - s;
    if (w.lunch) { const ls = hmToMin(w.lunchStart), le = hmToMin(w.lunchEnd); if (ls != null && le != null && ls >= s && le <= e) avail -= le - ls; }
    return Math.max(0, avail);
  }
  /** Free [start,end] minute intervals of one day: work hours − lunch − fixed blocks, from `fromMin`. */
  function freeIntervals(workHours, fixed, fromMin = 0) {
    const w = wh(workHours);
    const s = w.enabled ? hmToMin(w.start) : 9 * 60, e = w.enabled ? hmToMin(w.end) : 17 * 60;
    let free = [[Math.max(s, fromMin), e]].filter(([a, b]) => b > a);
    const busy = (fixed || []).slice();
    if (w.enabled && w.lunch) busy.push([hmToMin(w.lunchStart), hmToMin(w.lunchEnd)]);
    busy.forEach(([bs, be]) => {
      const out = [];
      free.forEach(([a, b]) => { if (be <= a || bs >= b) out.push([a, b]); else { if (bs > a) out.push([a, bs]); if (be < b) out.push([be, b]); } });
      free = out;
    });
    return free.sort((x, y) => x[0] - y[0]);
  }
  const isWeekend = d => { const w = parseYmd(d).getDay(); return w === 0 || w === 6; };
  /**
   * Lay out task minutes into free time. opts: {day (first day), now: Date, workHours, items: [{id, minutes}],
   * fixed: {day: [[s,e]]}, minSlice (10), maxDays (14)}. Slices never go below minSlice; overflow moves to
   * the next weekday. Returns {slices: [{id, day, start, end}], overflow: [ids]}.
   */
  function flowLayout(opts) {
    const minSlice = opts.minSlice || 10; const now = opts.now || new Date(); const today = ymd(now);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const days = []; let d = opts.day; for (let i = 0; days.length < (opts.maxDays || 14) && i < 60; i++) { if (d === opts.day || !isWeekend(d)) days.push(d); d = addDays(d, 1); }
    const queue = (opts.items || []).map(x => ({ id: x.id, left: Math.max(minSlice, Math.round(x.minutes || 0)) }));
    const slices = [];
    for (const day of days) {
      if (!queue.length) break;
      if (day < today) continue;
      const from = day === today ? Math.ceil(nowMin / 5) * 5 : 0;
      const free = freeIntervals(opts.workHours, (opts.fixed || {})[day], from).map(x => x.slice());
      for (const iv of free) {
        while (queue.length && iv[1] - iv[0] >= minSlice) {
          const it = queue[0]; const len = iv[1] - iv[0];
          let take = Math.min(it.left, len);
          if (it.left - take > 0 && it.left - take < minSlice) take = it.left - minSlice;
          if (take < minSlice) break;
          slices.push({ id: it.id, day, start: iv[0], end: iv[0] + take });
          iv[0] += take; it.left -= take;
          if (it.left <= 0) queue.shift();
        }
      }
    }
    return { slices, overflow: queue.map(x => x.id) };
  }

  /* ----- worklog ----- */
  function isoWeek(day) { const d = parseYmd(day); const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3 - ((d.getDay() + 6) % 7)); const w1 = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7); }
  /** Year → Month → Week → Day tree of tracked seconds (each task's own time counted once). */
  function worklogTree(tasks) {
    const years = {};
    tasks.forEach(t => Object.entries(tsdOf(t)).forEach(([day, sec]) => {
      if (!sec || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      const y = day.slice(0, 4), m = day.slice(0, 7), w = isoWeek(day);
      const Y = years[y] = years[y] || { key: y, total: 0, months: {} }; Y.total += sec;
      const M = Y.months[m] = Y.months[m] || { key: m, total: 0, weeks: {} }; M.total += sec;
      const W = M.weeks[w] = M.weeks[w] || { key: w, total: 0, days: {} }; W.total += sec;
      const D = W.days[day] = W.days[day] || { key: day, total: 0, entries: [] }; D.total += sec;
      D.entries.push({ taskId: t.id, sec });
    }));
    const desc = (o, kids) => Object.values(o).sort((a, b) => (a.key < b.key ? 1 : -1)).map(x => kids ? Object.assign({}, x, kids(x)) : x);
    return desc(years, Y => ({ months: desc(Y.months, M => ({ weeks: desc(M.weeks, W => ({ days: desc(W.days).map(D => Object.assign(D, { entries: D.entries.sort((a, b) => b.sec - a.sec) })) })) })) }));
  }
  const COLS = ["DATE", "START", "END", "TITLES", "TITLES_INCLUDING_SUB", "NOTES", "PROJECTS", "TAGS", "TIME_MS", "TIME_STR", "TIME_CLOCK", "ESTIMATE_MS", "ESTIMATE_STR", "ESTIMATE_CLOCK", "EMPTY"];
  const COL_HEAD = { DATE: "Date", START: "Start", END: "End", TITLES: "Parent task titles", TITLES_INCLUDING_SUB: "Titles", NOTES: "Notes", PROJECTS: "Projects", TAGS: "Tags", TIME_MS: "Time (ms)", TIME_STR: "Time", TIME_CLOCK: "Time (clock)", ESTIMATE_MS: "Estimate (ms)", ESTIMATE_STR: "Estimate", ESTIMATE_CLOCK: "Estimate (clock)", EMPTY: "" };
  const DEFAULT_EXPORT = { cols: ["DATE", "START", "END", "TIME_CLOCK", "TITLES_INCLUDING_SUB"], groupBy: "DATE", roundTime: 0, roundStart: 0, roundEnd: 0, sep: " | ", from: null, to: null, projectId: null };
  // Adapted from Super Productivity (MIT, © Johannes Millan): src/app/util/round-duration.ts (round up for work time)
  const roundDur = (ms, toMin, up = true) => { if (!toMin) return ms; const m = Math.round(ms / 60000); return (up ? Math.ceil(m / toMin) : Math.round(m / toMin)) * toMin * 60000; };
  const roundTime = (epoch, toMin) => { if (!toMin || !epoch) return epoch; const d = new Date(epoch); const tot = d.getHours() * 60 + d.getMinutes(); const r = Math.round(tot / toMin) * toMin; d.setHours(0, r, 0, 0); return d.getTime(); };
  const hhmm = epoch => { const d = new Date(epoch); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  /**
   * Adapted from Super Productivity (MIT, © Johannes Millan): src/app/features/worklog/worklog-export/worklog-export.util.ts
   * data: {tasks: [{id, title, notes, project, tags, estimateMin, tsd (sec), parentId, subIds}], workDays: {day: {s, e}}}
   * opts: DEFAULT_EXPORT fields. Returns rows [{dates, titles, titlesWithSub, notes, projects, tags, timeSpent (ms), timeEstimate (ms), workStart, workEnd, tasks}]
   */
  function exportRows(data, o) {
    o = Object.assign({}, DEFAULT_EXPORT, o || {});
    const byId = {}; data.tasks.forEach(t => { byId[t.id] = t; });
    const inRange = d => (!o.from || d >= o.from) && (!o.to || d <= o.to);
    const tasks = data.tasks.filter(t => !o.projectId || t.projectId === o.projectId || (t.parentId && byId[t.parentId] && byId[t.parentId].projectId === o.projectId));
    const days = t => Object.keys(t.tsd || {}).filter(d => inRange(d) && t.tsd[d] > 0).sort();
    const fields = t => { const par = t.parentId ? byId[t.parentId] : null; return { tasks: [t], titlesWithSub: [t.title], titles: [par ? par.title : t.title], notes: t.notes ? [t.notes.replace(/\n/g, " - ")] : [], projects: t.project ? [t.project] : [], tags: (t.tags || []).slice() }; };
    const wd = day => (data.workDays || {})[day] || {};
    const groups = {};
    if (o.groupBy === "DATE") {
      tasks.forEach(t => { const ds = days(t); ds.forEach(day => {
        const leaf = !(t.subIds || []).length;
        const tf = { dates: [day], workStart: wd(day).s, workEnd: wd(day).e, timeSpent: leaf ? t.tsd[day] * 1000 : 0, timeEstimate: leaf ? (t.estimateMin || 0) * 60000 / Object.keys(t.tsd).filter(d => t.tsd[d] > 0).length : 0 };
        const f = fields(t); const g = groups[day];
        if (!g) groups[day] = Object.assign(tf, f);
        else { ["titles", "titlesWithSub", "tasks", "notes", "projects", "tags"].forEach(k => g[k].push(...f[k])); g.timeSpent += tf.timeSpent; g.timeEstimate += tf.timeEstimate; }
      }); });
      Object.values(groups).forEach(r => { if (r.tasks.length > 1) ["titles", "projects", "tags"].forEach(k => { r[k] = [...new Set(r[k])]; }); });
    } else if (o.groupBy === "WORKLOG") {
      tasks.forEach(t => days(t).forEach(day => { const sub = (t.subIds || []).length > 0; groups[day + "_" + t.id] = Object.assign({ dates: [day], timeEstimate: sub ? 0 : (t.estimateMin || 0) * 60000, timeSpent: sub ? 0 : t.tsd[day] * 1000, workStart: wd(day).s, workEnd: wd(day).e }, fields(t)); }));
    } else {
      tasks.forEach(t => {
        if (o.groupBy === "PARENT" && t.parentId) return;
        if (o.groupBy === "TASK" && (t.subIds || []).length) return;
        let ds = days(t); let spent = ds.reduce((a, d) => a + t.tsd[d], 0);
        if (o.groupBy === "PARENT" && (t.subIds || []).length) { (t.subIds || []).forEach(id => { const c = byId[id]; if (c) { const cd = days(c); ds = [...new Set(ds.concat(cd))].sort(); spent += cd.reduce((a, d) => a + c.tsd[d], 0); } }); }
        if (!ds.length) return;
        groups[t.id] = Object.assign({ dates: ds, timeEstimate: (t.estimateMin || 0) * 60000, timeSpent: spent * 1000, workStart: 0, workEnd: 0 }, fields(t));
      });
    }
    const rows = Object.keys(groups).sort().map(k => groups[k]);
    if (o.groupBy === "WORKLOG") { const seen = new Set(); rows.forEach(r => { if (seen.has(r.dates[0])) { r.workStart = 0; r.workEnd = 0; } seen.add(r.dates[0]); }); }
    return rows;
  }
  function formatRows(rows, o) {
    o = Object.assign({}, DEFAULT_EXPORT, o || {}); const E = " - "; const sep = o.sep || " | ";
    return rows.map(r => o.cols.map(col => {
      const spent = roundDur(r.timeSpent, o.roundTime, true); const est = r.timeEstimate;
      switch (col) {
        case "DATE": return r.dates.length > 1 ? r.dates[0] + " - " + r.dates[r.dates.length - 1] : r.dates[0];
        case "START": return r.workStart ? hhmm(roundTime(r.workStart, o.roundStart)) : E;
        case "END": return r.workEnd ? hhmm(roundTime(r.workEnd, o.roundEnd)) : E;
        case "TITLES": return r.titles.join(sep);
        case "TITLES_INCLUDING_SUB": return r.titlesWithSub.join(sep);
        case "NOTES": return r.notes.length ? r.notes.join(sep) : E;
        case "PROJECTS": return r.projects.length ? r.projects.join(sep) : E;
        case "TAGS": return r.tags.length ? r.tags.join(sep) : E;
        case "TIME_MS": return spent;
        case "TIME_STR": return msToString(spent);
        case "TIME_CLOCK": return msToClock(spent);
        case "ESTIMATE_MS": return Math.round(est);
        case "ESTIMATE_STR": return msToString(est);
        case "ESTIMATE_CLOCK": return msToClock(est);
        default: return "";
      }
    }));
  }
  const csvCell = v => { let s = v == null ? "" : String(v); if (s !== "-" && /^[=+\-@\t\r\n]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  function toCSV(cols, cells) { return [cols.map(c => csvCell(COL_HEAD[c])).join(";")].concat(cells.map(r => r.map(csvCell).join(";"))).join("\n"); }
  function toText(cols, cells) { return [cols.map(c => COL_HEAD[c]).join("\t")].concat(cells.map(r => r.join("\t"))).join("\n"); }

  /* ----- rule-based boards ----- */
  const PRESETS = {
    eisenhower: () => ({ title: "Eisenhower matrix", panels: [
      { title: "Do", includeTags: ["urgent", "important"], tagMode: "all", excludeTags: [], done: "no", scheduled: "any", priority: null, projectId: null },
      { title: "Schedule", includeTags: ["important"], tagMode: "all", excludeTags: ["urgent"], done: "no", scheduled: "any", priority: null, projectId: null },
      { title: "Delegate", includeTags: ["urgent"], tagMode: "all", excludeTags: ["important"], done: "no", scheduled: "any", priority: null, projectId: null },
      { title: "Eliminate", includeTags: [], tagMode: "all", excludeTags: ["urgent", "important"], done: "no", scheduled: "any", priority: null, projectId: null }] }),
    kanban: () => ({ title: "Kanban", panels: [
      { title: "To Do", includeTags: [], tagMode: "all", excludeTags: ["in-progress"], done: "no", scheduled: "any", priority: null, projectId: null },
      { title: "In Progress", includeTags: ["in-progress"], tagMode: "all", excludeTags: [], done: "no", scheduled: "any", priority: null, projectId: null },
      { title: "Done", includeTags: [], tagMode: "all", excludeTags: [], done: "yes", scheduled: "any", priority: null, projectId: null }] }),
  };
  function matchPanel(t, p) {
    const tags = t.tags || [];
    const inc = p.includeTags || [];
    if (inc.length && !(p.tagMode === "any" ? inc.some(x => tags.includes(x)) : inc.every(x => tags.includes(x)))) return false;
    if ((p.excludeTags || []).some(x => tags.includes(x))) return false;
    if (p.projectId && t.projectId !== p.projectId) return false;
    if (p.done === "yes" && !isDone(t)) return false;
    if (p.done === "no" && isDone(t)) return false;
    const sch = !!(t.due || t.start);
    if (p.scheduled === "yes" && !sch) return false;
    if (p.scheduled === "no" && sch) return false;
    if (p.priority != null && p.priority !== "" && (t.priority || 0) !== +p.priority) return false;
    return true;
  }
  /** What to change so `t` satisfies panel `p`. Returns {patch, done: true|false|null, error}. */
  function panelPatch(t, p, today) {
    const inc = p.includeTags || [], exc = p.excludeTags || [];
    const clash = inc.find(x => exc.includes(x));
    if (clash && (p.tagMode !== "any" || inc.every(x => exc.includes(x)))) return { error: `This panel both requires and excludes #${clash}, so no task can be moved into it.` };
    const patch = {};
    let tags = (t.tags || []).filter(x => !exc.includes(x));
    if (inc.length) { if (p.tagMode === "any") { if (!inc.some(x => tags.includes(x))) tags.push(inc.find(x => !exc.includes(x))); } else inc.forEach(x => { if (!tags.includes(x)) tags.push(x); }); }
    if (JSON.stringify(tags) !== JSON.stringify(t.tags || [])) patch.tags = tags;
    if (p.projectId && t.projectId !== p.projectId) patch.projectId = p.projectId;
    if (p.priority != null && p.priority !== "" && (t.priority || 0) !== +p.priority) patch.priority = +p.priority;
    const sch = !!(t.due || t.start);
    if (p.scheduled === "yes" && !sch) patch.due = today;
    if (p.scheduled === "no" && sch) { patch.due = null; patch.start = null; }
    const done = p.done === "yes" && !isDone(t) ? true : p.done === "no" && isDone(t) ? false : null;
    return { patch, done, error: null };
  }

  /* ----- My Day sections ----- */
  function mydaySections(tasks, T, nowS, vs = (t, k) => t[k]) { // vs: the app's VS (a shared task's My Day is the member's own)
    const open = t => !isDone(t) && !t.cancelled && t.status !== "reference";
    const dd = s => (s ? s.slice(0, 10) : null);
    const timedLater = t => [t.due, t.start, t.planned].some(x => x && x.length > 10 && dd(x) === T && x > nowS);
    const md = t => (t._md ? t.myDay : vs(t, "myDay")); // _md: a planned task shown in My Day (BODY.myday's copy)
    const mine = tasks.filter(t => md(t) === T);
    const fromPrev = tasks.filter(t => open(t) && md(t) !== T && ((md(t) && md(t) < T) || (t.due && dd(t.due) < T)));
    const later = mine.filter(t => open(t) && timedLater(t));
    const main = mine.filter(t => open(t) && !later.includes(t));
    const tomorrow = tasks.filter(t => open(t) && md(t) !== T && (dd(t.due) === addDays(T, 1) || dd(t.planned) === addDays(T, 1) || md(t) === addDays(T, 1)));
    const done = mine.filter(t => isDone(t));
    return { fromPrev, main, later, tomorrow, done };
  }

  /* ----- repeat: "If you fall behind" ----- */
  const behindMode = r => (r && r.behind) || (r && r.freq === "day" ? "latest" : "one"); // "one": keep this copy until done; "all" (explicit) adds every missed copy (sp-vikunja-extras.js)
  /** For a strict repeating task under "latest": roll its dates to the most recent occurrence ≤ today. Returns patch or null. */
  function behindRoll(t, today, Rec) {
    const r = t.recurrence; if (!r || isDone(t) || t.deletedAt || (r.strategy && r.strategy !== "strict") || behindMode(r) !== "latest" || !Rec) return null;
    const anchor = t.due || t.start; if (!anchor || anchor.slice(0, 10) >= today) return null;
    let occ = []; try { occ = Rec.occurrences(t, addDays(anchor.slice(0, 10), 1), today, 5000); } catch (e) { return null; }
    occ = occ.filter(o => o.slice(0, 10) <= today); if (!occ.length) return null;
    const last = occ[occ.length - 1];
    const days = Math.round((parseYmd(last) - parseYmd(anchor)) / 864e5);
    const shift = s => (s ? addDays(s.slice(0, 10), days) + s.slice(10) : s);
    const patch = { recurrence: Object.assign({}, r, { occurrence: (r.occurrence || 1) + occ.length }) };
    ["start", "due", "end", "reviewAt"].forEach(k => { if (t[k]) patch[k] = shift(t[k]); });
    if ((t.reminders || []).some(x => x.type === "abs")) patch.reminders = t.reminders.map(x => x.type === "abs" && x.at ? Object.assign({}, x, { at: shift(x.at) }) : x);
    return patch;
  }

  // Layers "sp:behindRoll" / "sp:matchPanel" (CONTRACT.md section 5; none in Node); calls in this module use the plain functions
  const viaLayers = (n, f) => function () { const L = globalThis.Layers; return L ? L.run(n, f, arguments, this) : f.apply(this, arguments); }; // dup-ok: the Node-safe Layers shim (CONTRACT.md section 5), as in engine.js and parse.js
  const behindRollL = viaLayers("sp:behindRoll", behindRoll);
  return { strToMs, parseDuration, fmtHM, fmtClock, msToString, msToClock, logicalDay, tsdOf, sumTsd, estimateRemaining, idleSplit, streak,
    availableMinutes, freeIntervals, flowLayout, isoWeek, worklogTree, COLS, COL_HEAD, DEFAULT_EXPORT, roundDur, roundTime, exportRows, formatRows, toCSV, toText,
    PRESETS, matchPanel: viaLayers("sp:matchPanel", matchPanel), panelPatch, mydaySections, behindMode, behindRoll: behindRollL, WH_DEF, hmToMin, addDays, ymd };
})();
if (typeof module !== "undefined") module.exports = SP;

/* ======================= UI (browser only) ======================= */
if (typeof window !== "undefined" && typeof ROUTES !== "undefined") {
/* ---------- settings ---------- */
const SP_DEF = { autoMyDay: true, notifyEstimate: true, idleOn: true, idleMin: 5, breakOn: true, breakMin: 60, breakSnooze: 15, breakReset: 10, pauseOnBreak: true, countdownOn: true, countdownMin: 10 };
const spc = () => Object.assign({}, SP_DEF, S.settings.sp || {});
const spWH = () => Object.assign({}, SP.WH_DEF, S.settings.workHours || {});
const spFocusing = () => typeof POMO !== "undefined" && POMO.running; // SP: idle is suppressed during focus sessions
const spDay = (d = new Date()) => SP.logicalDay(d, S.settings.startOfNextDay || "00:00");
const spTsd = t => SP.tsdOf(t);
const spOwnSec = t => SP.sumTsd(spTsd(t));
const spSubIds = t => (t.relations || []).filter(r => r.kind === "subtask").map(r => r.taskId).filter(id => S.tasks[id] && !S.tasks[id].deletedAt);
const spParentId = t => { const r = (t.relations || []).find(x => x.kind === "parenttask"); return r && S.tasks[r.taskId] ? r.taskId : null; };
/** Total tracked seconds incl. subtasks (parent roll-up). */
const spTotalSec = t => spOwnSec(t) + spSubIds(t).reduce((a, id) => a + spTotalSec(S.tasks[id]), 0);
const spDaySec = (t, d = spDay()) => (spTsd(t)[d] || 0) + spSubIds(t).reduce((a, id) => a + spDaySec(S.tasks[id], d), 0);
const H = SP.fmtHM, CLK = SP.fmtClock;
Object.defineProperty(S, "tracking", { get: () => S.settings.tracking || null, configurable: true });

/* ---------- runtime state ---------- */
const SPX = { booted: false, lastSave: 0, lastActivity: Date.now(), idle: null, noBreak: 0, untrackedSince: Date.now(), snoozeUntil: 0, breakAlert: false, breakStart: null, cdSeen: {}, countdowns: [], lastCd: 0 };
function spWorkDay(d = spDay()) { S.settings.workDays = S.settings.workDays || {}; return S.settings.workDays[d] = S.settings.workDays[d] || { s: null, e: null, b: 0, bt: 0 }; }
function spMetrics(d = spDay()) { S.settings.metrics = S.settings.metrics || {}; return S.settings.metrics[d] = S.settings.metrics[d] || {}; }
/** Add seconds to a task's day (negative subtracts, clamped). Keeps t.timeSpent (minutes) in sync. */
function spAddSec(t, d, sec) {
  if (!t) return;
  if (!t.tsd) t.tsd = Object.assign({}, spTsd(t));
  t.tsd[d] = Math.max(0, (t.tsd[d] || 0) + sec);
  if (!t.tsd[d]) delete t.tsd[d];
  t.timeSpent = Math.round(SP.sumTsd(t.tsd) / 60);
  t.tsdAt = Date.now(); // tracked time merges on this stamp, not on updatedAt (js/sync/sync.js withTime, SP-X06)
}
function spSubtractRecent(t, sec) { if (!t) return; if (!t.tsd) t.tsd = Object.assign({}, spTsd(t)); let left = sec; Object.keys(t.tsd).sort().reverse().forEach(d => { if (left <= 0) return; const take = Math.min(left, t.tsd[d]); spAddSec(t, d, -take); left -= take; }); }

/* ---------- tracking ---------- */
function spStart(id, opts = {}) {
  let t = S.tasks[id]; if (!t || t.deletedAt) return;
  if (typeof window.spStartGuard === "function" && window.spStartGuard(id, opts) === false) return; // js/tasks/tracking-switch.js: Time tracking off blocks every start path (SP-TT14)
  const subs = spSubIds(t).map(x => S.tasks[x]).filter(x => !isDoneStatus(x));
  if (subs.length) t = subs[0];
  if (isDoneStatus(t)) reopenTask(t.id);
  const cur = S.settings.tracking;
  if (cur && cur.taskId === t.id) return;
  if (cur) spStop({ silent: true, keepBreak: true });
  const now = Date.now();
  if (SPX.breakStart) { const wd = spWorkDay(); wd.b = (wd.b || 0) + 1; wd.bt = (wd.bt || 0) + Math.round((now - SPX.breakStart) / 1000); SPX.breakStart = null; SPX.noBreak = 0; }
  if (spc().autoMyDay && VS(t, "myDay") !== today()) updateTask(t.id, Object.assign({ myDay: today() }, t.status === "inbox" ? { status: "next" } : {}));
  S.settings.tracking = { taskId: t.id, since: now, last: now };
  const wd = spWorkDay(); if (!wd.s) wd.s = now; wd.e = now;
  SPX.lastActivity = now;
  saveSettings();
  if (!opts.silent) toast(I7("t.Trackingtimeon", "Tracking time on “{title}”", { title: t.title.slice(0, 40) }));
  spLive();
  if (typeof window.spStarted === "function") window.spStarted(t.id, opts); // js/tasks/tracking-switch.js: optional focus session (SP-F06)
}
function spStop(opts = {}) {
  const tr = S.settings.tracking; if (!tr) return;
  spTick(true);
  const t = S.tasks[tr.taskId];
  S.settings.tracking = null; SPX.untrackedSince = Date.now(); SPX.idle = null;
  if (opts.reason === "break") SPX.breakStart = Date.now();
  if (t) saveTask(t);
  saveSettings(); spLive();
  if (!opts.silent && t) toast(I7("t.Stoppedontoday", "Stopped. {v} on “{title}” today.", { v: H(spDaySec(t)), title: t.title.slice(0, 40) }));
}
/* window.spStart / spStop (other files): Hooks "tracking:start" / "tracking:after" around the block-scoped functions above, which
   call each other directly (CONTRACT.md section 5). */
const spSince = () => (S.settings.tracking ? S.settings.tracking.since : 0);
const spStartHooked = function (id, opts) { const c = { kind: "start", id, opts, before: spSince() }; if (Hooks.ask("tracking:start", c)) spStart.apply(this, arguments); Hooks.emit("tracking:after", c); };
const spStopHooked = function (opts) { const c = { kind: "stop", opts, before: spSince() }; spStop.apply(this, arguments); Hooks.emit("tracking:after", c); };
function spToggle(id) { const tr = S.settings.tracking; if (tr && (tr.taskId === id || spSubIds(S.tasks[id] || {}).includes(tr.taskId))) spStop(); else spStart(id); }
function spBoot() {
  SPX.booted = true;
  const tr = S.settings.tracking; if (!tr) return;
  const now = Date.now(); const gap = now - (tr.last || tr.since || now);
  if (gap > spc().idleMin * 60000 && spc().idleOn) { SPX.idle = { start: tr.last || tr.since, credited: false, taskId: tr.taskId }; tr.last = now; setTimeout(spOpenIdle, 300); }
}
/** One tracking step (every second). Its saves (tracked time every 10 s) carry the "timer" origin (js/core/store.js). */
function spTick(force) { return Store.withOrigin("timer", () => spTickNow(force)); }
function spTickNow(force) {
  if (!S.ready) return;
  if (!SPX.booted) spBoot();
  const now = Date.now(); const st = spc(); const tr = S.settings.tracking;
  let dt = 0;
  if (tr) {
    const t = S.tasks[tr.taskId];
    if (!t || t.deletedAt) { S.settings.tracking = null; saveSettings(); return; }
    dt = Math.max(0, (now - (tr.last || now)) / 1000);
    if (dt > 0) { spAddSec(t, spDay(new Date(now)), dt); tr.last = now; t.tsdAt = now; }
    const wd = spWorkDay(); if (!wd.s) wd.s = now; wd.e = now;
    if (st.idleOn && !SPX.idle && !spFocusing() && now - SPX.lastActivity >= Math.max(1, st.idleMin) * 60000) SPX.idle = { start: SPX.lastActivity, credited: true, taskId: tr.taskId };
    if (!SPX.idle) SPX.noBreak += dt;
    if (st.notifyEstimate && t.estimate && !t.estWarned && spOwnSec(t) >= t.estimate * 60) { t.estWarned = true; persistTask(t); toast(I7("t.Youvereachedtheestimatefor", "You've reached the {v} estimate for “{title}”.", { v: fmtEst(t.estimate), title: t.title.slice(0, 40) })); }
    if (st.breakOn && !SPX.breakAlert && SPX.noBreak >= st.breakMin * 60 && SPX.noBreak >= SPX.snoozeUntil) { SPX.breakAlert = true; if (typeof spBreakAlertFx === "function") spBreakAlertFx(H(SPX.noBreak)); else { chime(); sysNotify("Time for a break", `You've been working for ${H(SPX.noBreak)} without a break.`); } renderAlerts(); }
    if (force || now - SPX.lastSave >= 10000) { SPX.lastSave = now; persistTask(t); persistSettings(); }
  } else if (now - SPX.untrackedSince >= st.breakReset * 60000 && SPX.noBreak) { SPX.noBreak = 0; SPX.breakAlert = false; SPX.snoozeUntil = 0; }
  if (!force) { spCounterTick(now); spCountdownCheck(now); spLive(); }
}

/* ---------- idle ---------- */
function spActivity() {
  const now = Date.now();
  if (S.settings.tracking && spc().idleOn && !SPX.idle && !spFocusing() && now - SPX.lastActivity >= Math.max(1, spc().idleMin) * 60000) SPX.idle = { start: SPX.lastActivity, credited: true, taskId: S.settings.tracking.taskId };
  SPX.lastActivity = now;
  if (SPX.idle && !SPX.idleOpen) spOpenIdle();
}
let spMoveT = 0;
["pointerdown", "keydown", "wheel", "touchstart"].forEach(ev => document.addEventListener(ev, spActivity, { capture: true, passive: true }));
document.addEventListener("pointermove", () => { const n = Date.now(); if (n - spMoveT > 2000) { spMoveT = n; spActivity(); } }, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) spActivity(); });
function spIdleHTML() {
  const i = SPX.idle; const away = Math.max(0, (Date.now() - i.start) / 1000); const ch = S.ui.spIdleChoice || "task";
  const tasks = all().filter(t => isOpen(t)).sort((a, b) => (VS(b, "myDay") === today()) - (VS(a, "myDay") === today()) || byDefault(a, b)).slice(0, 40);
  const tid = S.ui.spIdleTask || i.taskId;
  return `<h2>${esc(I7s("You were away for"))} <span id="spAway">${H(away)}</span></h2><p class="sub">No activity since ${esc(new Date(i.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}. How should that time count?</p>
    <div class="choice-grid">${[["task", I7s("Working on a task"), I7s("Keep the time on a task")], ["break", I7s("Taking a break"), I7s("Add it to today's breaks")], ["both", I7s("A bit of both"), I7s("Split it")], ["skip", I7s("Don't track"), I7s("Drop the time")]].map(([k, l, d]) => `<button class="choice ${ch === k ? "on" : ""}" data-act="sp-idle-choice" data-v="${k}" aria-pressed="${ch === k}"><b>${l}</b><span>${d}</span></button>`).join("")}</div>
    ${ch === "task" || ch === "both" ? `<label class="lbl" style="display:block;margin-top:10px">Task<select class="ctl" id="spIdleTask" data-act-change="sp-idle-task">${tasks.map(t => `<option value="${t.id}" ${t.id === tid ? "selected" : ""}>${esc(t.title.slice(0, 60))}</option>`).join("")}</select></label>` : ""}
    ${ch === "both" ? `<label class="lbl" style="display:block;margin-top:10px">${esc(I7s("Share on the task:"))} <b id="spIdlePct">${S.ui.spIdlePct ?? 50}%</b><input type="range" min="0" max="100" step="5" value="${S.ui.spIdlePct ?? 50}" id="spIdleRange" style="width:100%;accent-color:var(--accent)"></label>` : ""}
    <div class="row-btns"><button class="btn primary" data-act="sp-idle-ok">Apply</button></div>`;
}
function spOpenIdle() { if (!SPX.idle) return; SPX.idleOpen = true; S.ui.spIdleChoice = S.ui.spIdleChoice || "task"; openModal(spIdleHTML()); }
document.addEventListener("input", e => { if (e.target.id === "spIdleRange") { S.ui.spIdlePct = +e.target.value; const el = $("#spIdlePct"); if (el) el.textContent = e.target.value + "%"; } });
ACT["sp-idle-choice"] = (el, e, c) => { S.ui.spIdleChoice = c.v; openModal(spIdleHTML()); };
ACT["sp-idle-task"] = el => { S.ui.spIdleTask = el.value; };
ACT["sp-idle-ok"] = () => {
  const i = SPX.idle; if (!i) { closeModal(); return; }
  const away = (Date.now() - i.start) / 1000; const choice = S.ui.spIdleChoice || "task";
  const split = SP.idleSplit(away, choice, (S.ui.spIdlePct ?? 50) / 100);
  const d = spDay(); const tracked = S.tasks[i.taskId];
  if (i.credited && tracked) spSubtractRecent(tracked, split.subtract);
  const target = S.tasks[S.ui.spIdleTask || i.taskId];
  if (split.toTask && target) spAddSec(target, d, split.toTask);
  if (split.toBreak) { const wd = spWorkDay(d); wd.b = (wd.b || 0) + 1; wd.bt = (wd.bt || 0) + Math.round(split.toBreak); SPX.noBreak = 0; SPX.breakAlert = false; }
  [tracked, target].forEach(t => t && saveTask(t));
  SPX.idle = null; SPX.idleOpen = false; SPX.lastActivity = Date.now(); S.ui.spIdleTask = null; S.ui.spIdleChoice = null;
  saveSettings(); closeModal();
  toast(choice === "skip" ? `Dropped ${H(away)} of idle time.` : choice === "break" ? `Counted ${H(away)} as a break.` : choice === "both" ? `Split ${H(away)} between the task and a break.` : `Kept ${H(away)} on “${(target || {}).title || ""}”.`);
};
const spPrevModalClose = typeof onModalClose === "function" ? onModalClose : null;
window.onModalClose = function () { if (spPrevModalClose) spPrevModalClose(); if (SPX.idleOpen && SPX.idle) { SPX.idleOpen = false; } };

/* ---------- alerts: break banner, countdowns, reminder extras ---------- */
function spCountdownCheck(now) {
  if (now - SPX.lastCd < 5000) { SPX.countdowns = SPX.countdowns.filter(c => c.at > now); return; }
  SPX.lastCd = now; const st = spc(); if (!st.countdownOn) { SPX.countdowns = []; return; }
  const before = SPX.countdowns.length;
  SPX.countdowns = SPX.countdowns.filter(c => c.at > now && S.tasks[c.id] && isOpen(S.tasks[c.id]));
  all().forEach(t => {
    if (!isOpen(t) || !hasTime(t.start)) return;
    const at = Engine.toDate(t.start).getTime(); const key = t.id + "@" + t.start;
    if (at > now && at - now <= st.countdownMin * 60000 && !SPX.cdSeen[key]) { SPX.cdSeen[key] = true; SPX.countdowns.push({ id: t.id, at, key }); toast(I7("t.startsinmin", "“{title}” starts in {v} min", { title: t.title.slice(0, 40), v: Math.ceil((at - now) / 60000) })); }
  });
  if (SPX.countdowns.length !== before) renderAlerts();
}
function spAlertCards() {
  let h = "";
  if (SPX.breakAlert) h += `<div class="alert sp-break" role="alert"><div class="a-k">${ic("hourglass")}${esc(I7s("Take a break"))}</div><div>${esc(I7s("You've been working for"))} <b data-sp-live="nobreak">${H(SPX.noBreak)}</b> ${esc(I7s("without a break."))}</div><div class="a-btns"><button class="btn sm primary" data-act="sp-brk" data-v="start">${esc(I7s("Start break"))}</button><button class="btn sm" data-act="sp-brk" data-v="snooze">Snooze ${spc().breakSnooze} min</button><button class="btn sm" data-act="sp-brk" data-v="did">${esc(I7s("Already did"))}</button></div></div>`;
  SPX.countdowns.forEach(c => { const t = S.tasks[c.id]; if (!t) return; h += `<div class="alert sp-cd" role="alert"><div class="a-k">${ic("clock")}Starts in <span data-sp-cd="${c.at}">${mmss((c.at - Date.now()) / 1000)}</span></div><div class="a-t">${esc(t.title)}</div><div class="a-btns"><button class="btn sm primary" data-act="sp-cd-start" data-id="${t.id}">${ic("play")}${esc(I7s("Start now"))}</button><button class="btn sm" data-act="al-open" data-id="${t.id}">Open</button><span style="flex:1"></span><button class="icon-btn" data-act="sp-cd-x" data-v="${esc(c.key)}" aria-label="Dismiss">${ic("x")}</button></div></div>`; });
  return h;
}
ALERT_AFTER.push(el => {
  $$(".alert", el).forEach(card => {
    const done = card.querySelector('[data-act="al-done"]'); if (!done || card.querySelector('[data-act="sp-al-start"]')) return;
    const id = done.dataset.id; const sp = card.querySelector(".a-btns > span");
    const add = `<button class="btn sm" data-act="sp-al-start" data-id="${id}">${ic("play")}Start</button><button class="btn sm" data-act="sp-al-myday" data-id="${id}">${ic("sun")}My Day</button><button class="btn sm" data-act="sp-al-tomorrow" data-id="${id}">${esc(I7s("Move to tomorrow"))}</button>`;
    if (sp) sp.insertAdjacentHTML("beforebegin", add); else card.querySelector(".a-btns").insertAdjacentHTML("beforeend", add);
  });
  const extra = spAlertCards(); if (extra) el.insertAdjacentHTML("beforeend", extra);
  spTitle();
});
const spDropAlert = id => { S.alerts = S.alerts.filter(a => a.id !== id); renderAlerts(); };
ACT["sp-al-start"] = (el, e, c) => { spDropAlert(c.id); spStart(c.id); };
ACT["sp-al-myday"] = (el, e, c) => { spDropAlert(c.id); if (c.task) { updateTask(c.id, Object.assign({ myDay: today() }, c.task.status === "inbox" ? { status: "next" } : {})); toast("Added to My Day"); } };
ACT["sp-al-tomorrow"] = (el, e, c) => {
  const t = c.task; spDropAlert(c.id); if (!t) return;
  const T1 = addDays(today(), 1); const a = (S.alerts.find(x => x.id === t.id) || {}).at;
  const due = t.due ? T1 + t.due.slice(10) : (a ? T1 + "T" + a.slice(11, 16) : T1);
  updateTask(t.id, { due }); toast(I7("t.Movedto", "Moved to {v}", { v: fmtWhen(due).toLowerCase() }));
};
ACT["sp-cd-start"] = (el, e, c) => { SPX.countdowns = SPX.countdowns.filter(x => x.id !== c.id); spStart(c.id); renderAlerts(); };
ACT["sp-cd-x"] = (el, e, c) => { SPX.countdowns = SPX.countdowns.filter(x => x.key !== c.v); renderAlerts(); };
ACT["sp-brk"] = (el, e, c) => {
  const st = spc(); SPX.breakAlert = false;
  if (c.v === "snooze") SPX.snoozeUntil = SPX.noBreak + st.breakSnooze * 60;
  else if (c.v === "did") { SPX.noBreak = 0; SPX.snoozeUntil = 0; const wd = spWorkDay(); wd.b = (wd.b || 0) + 1; wd.bt = (wd.bt || 0) + 300; saveSettings(); toast("Nice. Counted a 5 minute break."); }
  else { SPX.noBreak = 0; SPX.snoozeUntil = 0; if (S.settings.tracking) spStop({ silent: true, reason: "break" }); else SPX.breakStart = Date.now(); toast("Break started. Tracking resumes when you start a task again."); }
  renderAlerts();
};
function spTitle() {
  const tr = S.settings.tracking; const t = tr && S.tasks[tr.taskId];
  const n = S.alerts.length;
  const want = t ? `${n ? `(${n}) ` : ""}▶ ${CLK(spDaySec(t))} ${t.title.slice(0, 40)}` : (n ? `(${n}) Trellis Tasks` : "Trellis Tasks");
  if (document.title !== want) document.title = want;
}

/* ---------- live DOM updates (each tick) ---------- */
function spLive() {
  const tr = S.settings.tracking;
  $$("[data-sp-t]").forEach(el => { const t = S.tasks[el.dataset.spT]; if (t) el.textContent = el.dataset.mode === "today" ? H(spDaySec(t)) : H(spTotalSec(t)); });
  const set = (k, v) => $$(`[data-sp-live="${k}"]`).forEach(el => { if (el.textContent !== v) el.textContent = v; });
  const d = spDay();
  set("worked", H(all().reduce((a, t) => a + (spTsd(t)[d] || 0), 0)));
  set("nobreak", H(SPX.noBreak));
  set("remaining", H(SP.estimateRemaining(all().filter(t => VS(t, "myDay") === today()))));
  if (tr && S.tasks[tr.taskId]) set("cur", CLK(spDaySec(S.tasks[tr.taskId])));
  $$("[data-sp-cd]").forEach(el => { el.textContent = mmss((+el.dataset.spCd - Date.now()) / 1000); });
  $$("[data-sp-counter]").forEach(el => { const c = (S.settings.counters || []).find(x => x.id === el.dataset.spCounter); if (c) el.textContent = spCounterVal(c); });
  const aw = $("#spAway"); if (aw && SPX.idle) aw.textContent = H((Date.now() - SPX.idle.start) / 1000);
  spTitle();
}
/* ---------- rows, drawer, keyboard ---------- */
ROW_META.push(t => {
  if (t.deletedAt) return "";
  const tr = S.settings.tracking; const on = tr && (tr.taskId === t.id || spSubIds(t).includes(tr.taskId));
  const tot = spTotalSec(t);
  const btn = !isDoneStatus(t) || tot ? `<button class="sp-play ${on ? "on" : ""}" data-act="sp-play" data-id="${t.id}" aria-label="${on ? "Pause tracking" : "Start tracking"}" title="${on ? "Pause tracking (Y)" : "Start tracking (Y)"}">${ic(on ? "pause" : "play")}${tot || on ? `<span data-sp-t="${t.id}">${H(tot)}</span>` : ""}</button>` : "";
  return btn;
});
ACT["sp-play"] = (el, e, c) => { e.stopPropagation(); if (c.task) spToggle(c.id); scheduleRender(); };
actLayers("sp-play");
DRAWER_SECTIONS.push(t => {
  const tr = S.settings.tracking; const on = tr && (tr.taskId === t.id || spSubIds(t).includes(tr.taskId));
  const subs = spSubIds(t);
  const r = t.recurrence;
  return `<div><div class="section-t">Time tracking</div><div class="sec-row sp-dr">
    <div class="hstack"><button class="btn ${on ? "" : "primary"}" data-act="sp-play" data-id="${t.id}">${ic(on ? "pause" : "play")}${on ? "Pause" : "Start tracking"}</button>
    <span class="chip">Today <b data-sp-t="${t.id}" data-mode="today">${H(spDaySec(t))}</b></span><span class="chip">Total <b data-sp-t="${t.id}">${H(spTotalSec(t))}</b>${t.estimate ? ` / ${esc(fmtEst(t.estimate))}` : ""}</span></div>
    ${subs.length ? `<div class="muted" style="font-size:12px">Includes ${subs.length} subtask${subs.length > 1 ? "s" : ""}. Starting this task starts its first open subtask.</div>` : ""}
    <div class="hstack"><button class="btn sm" data-act="sp-dur" data-id="${t.id}">${ic("clock")}Duration…</button><button class="btn sm" data-act="sp-focus" data-id="${t.id}">${ic("focus")}Focus session</button></div>
    ${r ? `<label class="lbl">If you fall behind <select class="ctl sm" data-act-change="sp-behind" data-id="${t.id}">${[["latest", I7s("Only keep the latest occurrence")], ["one", L("spv.repKeepOne")], ["all", I7s("Keep every missed occurrence")], ["wait", I7s("Wait until I complete it")]].map(([v, l]) => `<option value="${v}" ${SP.behindMode(r) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
  </div></div>`;
});
ACT["sp-dur"] = (el, e, c) => spDurDialog(c.id);
ACT["sp-focus"] = (el, e, c) => { if (typeof pomoStartFor === "function") { pomoStartFor(c.id); closeDrawer(); go("focus"); } };
ACT["sp-behind"] = (el, e, c) => { const t = c.task; if (!t || !t.recurrence) return; updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { behind: el.value }) }); spSweep(); if (S.openId) renderDrawer(); };
document.addEventListener("keydown", e => {
  const tag = e.target.tagName || "";
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.target.isContentEditable || e.metaKey || e.ctrlKey || e.altKey || !$("#modalWrap").hidden) return;
  const vim = S.settings.keyPreset === "vim"; const k = e.key;
  const t = typeof kbTask === "function" ? kbTask() : (S.openId ? S.tasks[S.openId] : null);
  if (k === "Y" || (k === "y" && !vim)) { e.preventDefault(); if (t) spToggle(t.id); else if (S.settings.tracking) spStop(); scheduleRender(); }
  else if ((k === "T" || (k === "t" && !vim)) && t) { e.preventDefault(); spDurDialog(t.id); }
});

/* ---------- Duration dialog ---------- */
function spDurHTML(id) {
  const t = S.tasks[id]; const tsd = spTsd(t); const d = spDay();
  const days = Object.keys(tsd).filter(x => x !== d).sort().reverse();
  return `<h2>Time for “${esc(t.title.slice(0, 60))}”</h2><p class="sub">${esc(I7s("Type durations like 1h 30m, 90m, 1.5h or 1:30. Bare numbers up to 8 are hours, larger ones minutes."))}</p>
    <div class="stack"><label class="lbl">Estimate<input class="ctl" id="spEst" value="${esc(t.estimate ? SP.fmtHM(t.estimate * 60).replace(/^0h /, "") : "")}" placeholder="${esc(I7s("e.g. 1h 30m"))}"></label>
    <label class="lbl">Time spent today (${esc(fmtDate(d))})<input class="ctl" id="spToday" value="${esc(tsd[d] ? H(tsd[d]) : "")}" placeholder="${esc(I7s("0m"))}"></label>
    ${days.length ? `<div><div class="lbl">${esc(I7s("Other days"))}</div><div class="stack" style="gap:6px">${days.map(x => `<div class="hstack"><span style="flex:1">${esc(fmtDate(x))} <span class="muted mono">${x}</span></span><input class="ctl sm" style="width:110px" value="${esc(H(tsd[x]))}" data-act-change="sp-dur-day" data-id="${id}" data-v="${x}" aria-label="Time on ${x}"><button class="icon-btn sm" data-act="sp-dur-del" data-id="${id}" data-v="${x}" aria-label="Delete entry for ${x}">${ic("x")}</button></div>`).join("")}</div></div>` : ""}
    <div><div class="lbl">${esc(I7s("Add time for another day"))}</div><div class="hstack"><input type="date" class="ctl sm" id="spAddDay" value="${addDays(d, -1)}" aria-label="Day"><input class="ctl sm" id="spAddDur" placeholder="${esc(I7s("30m"))}" style="width:100px" aria-label="${esc(I7s("Duration"))}"><button class="btn sm" data-act="sp-dur-add" data-id="${id}">Add</button></div></div></div>
    <div class="row-btns"><button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="sp-dur-save" data-id="${id}">Save</button></div>`;
}
function spDurDialog(id) { if (!S.tasks[id]) return; openModal(spDurHTML(id)); }
ACT["sp-dur-save"] = (el, e, c) => {
  const t = c.task; if (!t) return;
  const est = $("#spEst").value.trim(), tod = $("#spToday").value.trim();
  const em = est ? SP.parseDuration(est) : null; if (est && em == null) { toast("Couldn't read the estimate. Try 1h 30m."); return; }
  const tm = tod ? SP.parseDuration(tod) : 0; if (tod && tm == null) { toast("Couldn't read today's time. Try 45m."); return; }
  const d = spDay(); const cur = spTsd(t)[d] || 0;
  spAddSec(t, d, tm * 60 - cur);
  if ((em || null) !== (t.estimate || null)) { t.estWarned = false; updateTask(t.id, { estimate: em || null }); } else saveTask(t);
  closeModal(); toast("Time saved");
};
ACT["sp-dur-day"] = (el, e, c) => { const t = c.task; const m = SP.parseDuration(el.value); if (m == null) { toast("Couldn't read that duration."); return; } spAddSec(t, c.v, m * 60 - (spTsd(t)[c.v] || 0)); saveTask(t); };
ACT["sp-dur-del"] = (el, e, c) => { const t = c.task; spAddSec(t, c.v, -(spTsd(t)[c.v] || 0)); saveTask(t); openModal(spDurHTML(t.id)); };
ACT["sp-dur-add"] = (el, e, c) => { const t = c.task; const d = $("#spAddDay").value; const m = SP.parseDuration($("#spAddDur").value); if (!d || !m) { toast("Pick a day and type a duration."); return; } spAddSec(t, d, m * 60); saveTask(t); openModal(spDurHTML(t.id)); };

/* ---------- header strip (Focus / My Day / Today) ---------- */
function spStripHTML(kind) {
  const tr = S.settings.tracking; const t = tr && S.tasks[tr.taskId]; const d = spDay();
  const worked = all().reduce((a, x) => a + (spTsd(x)[d] || 0), 0);
  const rem = SP.estimateRemaining(all().filter(x => VS(x, "myDay") === today()));
  const cur = t ? `<button class="sp-cur on" data-act="sp-play" data-id="${t.id}" title="${esc(I7s("Pause (Y)"))}">${ic("pause")}<span class="sp-cur-t">${esc(t.title)}</span><b class="mono" data-sp-live="cur">${CLK(spDaySec(t))}</b></button>`
    : `<span class="sp-cur muted">${ic("clock")}Not tracking. Press Y on a task or use its play button.</span>`;
  const counters = kind === "focus" ? (S.settings.counters || []).filter(c => !c.hidden).map(c => `<button class="chip btnchip sp-cchip ${c.isOn ? "on" : ""}" data-act="${c.type === "click" ? "sp-c-inc" : "sp-c-toggle"}" data-v="${c.id}" title="${esc(c.title)}"><span class="sp-cdot" style="background:${esc(c.color || "var(--accent)")}"></span>${esc(c.icon || c.title.slice(0, 2))} <b data-sp-counter="${c.id}">${esc(spCounterVal(c))}</b></button>`).join("") : "";
  return `${cur}<span class="sp-stat">Working today <b data-sp-live="worked">${H(worked)}</b></span><span class="sp-stat">Estimate remaining <b data-sp-live="remaining">${H(rem)}</b></span><span class="sp-stat">Without break <b data-sp-live="nobreak">${H(SPX.noBreak)}</b></span>${counters ? `<span class="sp-counters">${counters}</span>` : ""}`;
}
AFTER.push(m => {
  if (!["focus", "myday", "today"].includes(m.kind)) return;
  const vh = $("#viewHead"); if (!vh) return;
  let el = $("#spStrip", vh);
  if (!el) { el = document.createElement("div"); el.id = "spStrip"; el.className = "sp-strip"; const vhd = $(".vh", vh); if (vhd) vhd.after(el); else vh.prepend(el); }
  el.innerHTML = spStripHTML(m.kind);
});

/* ---------- hooks: completion, quick add, recurrence ---------- */
COMPLETE_HOOKS.push((t, next) => {
  if (next) { next.tsd = {}; next.timeSpent = 0; next.estWarned = false; saveTask(next); }
  const tr = S.settings.tracking; if (!tr || tr.taskId !== t.id) return;
  if (S.settings.keepTrackingOnDone) return; // Super Productivity option (js/tasks/repeat-modes.js, SP-TT05): the timer keeps running
  if (S.settings.autoStartNext) {
    const nxt = all().filter(x => isOpen(x) && VS(x, "myDay") === today() && x.id !== t.id && x.status !== "reference").sort(byDefault)[0];
    if (nxt) { spStart(nxt.id, { silent: true }); toast(I7("t.Nowtracking", "Now tracking “{title}”", { title: nxt.title.slice(0, 40) })); return; }
  }
  spStop({ silent: true });
});
Pipes.add("quickadd:fields", (f, p) => { // quick add "1h/2h" (Super Productivity): time spent today
  if (p && p.timeSpentToday) { f.tsd = { [spDay()]: p.timeSpentToday * 60 }; f.timeSpent = p.timeSpentToday; }
  return f;
});
function spSweep() {
  const T = today();
  all().forEach(t => {
    const patch = SP.behindRoll(t, T, typeof Recur !== "undefined" ? Recur : null);
    if (patch) { updateTask(t.id, patch, { by: "automation" }); }
  });
}
SWEEP_HOOKS.push(spSweep);

/* ---------- My Day (sections) ---------- */
BODY.myday = () => {
  const T = today(); const planned = t => typeof Engine.plannedBy === "function" && Engine.plannedBy(t, T);
  // Tasks planned for today (or earlier, still open) join My Day; paused (held) tasks stay out.
  const base = (typeof heldOut === "function" ? heldOut(areaFiltered(all())) : areaFiltered(all())).map(t => VS(t, "myDay") !== T && isOpen(t) && planned(t) ? Object.assign({}, t, { myDay: T, _md: 1 }) : t);
  const sec = SP.mydaySections(base, T, nowStr(), VS);
  const ss = list => list.sort(byDefault);
  let h = "";
  if (sec.fromPrev.length) h += groupHTML("From previous days", ss(sec.fromPrev), { key: "md-prev", cls: "overdue", right: `<button class="btn sm" data-act="sp-md-addall" style="margin-left:auto">${ic("plus")}${esc(I7s("Add all to My Day"))}</button>`, rowOpts: t => ({ actions: `<button class="btn sm" data-act="myday-add" data-id="${t.id}">${ic("plus")}My Day</button>` }) });
  h += sec.main.length ? listHTML(ss(sec.main)) : emptyHTML("sun", "Plan your day", "Add a few tasks you want to finish today. My Day starts fresh every morning.");
  if (sec.later.length) h += groupHTML("Later today", sec.later.sort((a, b) => ([a.start, a.due, a.planned].filter(x => hasTime(x)).sort()[0] || "").localeCompare([b.start, b.due, b.planned].filter(x => hasTime(x)).sort()[0] || "")), { key: "md-later" });
  if (sec.tomorrow.length) h += `<button class="more-toggle" data-act="sp-md-tomorrow">${ic("plus")}${esc(I7("addTomorrow", "{count, plural, one {Add # task planned for tomorrow} other {Add # tasks planned for tomorrow}}", { count: sec.tomorrow.length }))}</button>`;
  if (sec.done.length) h += groupHTML("Completed", sec.done.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)), { key: "md-done", collapsed: true });
  const sugg = areaFiltered(all()).filter(t => isOpen(t) && VS(t, "myDay") !== T && (t.status === "next" || t.status === "inbox") && !sec.fromPrev.includes(t) && !sec.tomorrow.includes(t) && !planned(t) && base.some(x => x.id === t.id) && (t.starred || t.priority >= 4 || (t.due && dateOf(t.due) === T))).sort(byDefault).slice(0, 6);
  if (sugg.length) h += `<div class="group"><div class="group-h">Suggestions<span class="n">${sugg.length}</span></div>${listHTML(sugg, t => ({ actions: `<button class="btn sm" data-act="myday-add" data-id="${t.id}">${ic("plus")}My Day</button>` }))}</div>`;
  return h + onboarding();
};
const spAddToDay = list => list.forEach(t => updateTask(t.id, Object.assign({ myDay: today() }, t.status === "inbox" ? { status: "next" } : {})));
ACT["sp-md-addall"] = e => { const s = SP.mydaySections(areaFiltered(all()), today(), nowStr(), VS); spAddToDay(s.fromPrev); toast(I7("t.AddedtoMyDay", "Added {n} to My Day", { n: s.fromPrev.length })); };
ACT["sp-md-tomorrow"] = () => { const s = SP.mydaySections(areaFiltered(all()), today(), nowStr(), VS); spAddToDay(s.tomorrow); toast(I7("t.AddedtoMyDay", "Added {n} to My Day", { n: s.tomorrow.length })); };
/* ---------- routes ---------- */
NAV_EXTRA.push({ group: "gtd", route: "finish-day", label: "Finish day", icon: "done" });
NAV_EXTRA.push({ group: "more", route: "worklog", label: "Worklog", icon: "clock" });
NAV_EXTRA.push({ group: "more", route: "habits", label: "Habits", icon: "chart" });
NAV_EXTRA.push({ group: "more", route: "boards", label: "Boards", icon: "kanban" });
const spIsFriday = () => (S.ui.fdWeek != null ? S.ui.fdWeek : new Date().getDay() === 5);
ROUTES.push(route => {
  if (route === "finish-day") return { kind: "finish-day", get title() { return spIsFriday() ? I7s("Finish week") : I7s("Finish day"); }, get headKey() { return spIsFriday() ? "w" : "d"; }, sub: parseYmd(today()).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }), noQuickAdd: true, actions: `<button class="btn sm" data-act="nav" data-route="sp-settings">${ic("clock")}${esc(I7s("Time tracking settings"))}</button>` };
  if (route === "worklog") return { kind: "worklog", title: "Worklog", sub: I7s("Tracked time by year, month, week and day."), noQuickAdd: true, actions: `<button class="btn sm" data-act="sp-export">${ic("copy")}Export</button><button class="btn sm" data-act="nav" data-route="sp-settings">${ic("clock")}${esc(I7s("Time tracking settings"))}</button>` };
  if (route === "habits") return { kind: "habits", title: "Habits", sub: I7s("Simple counters, stopwatches and reminders with streaks."), noQuickAdd: true, actions: `<button class="btn sm primary" data-act="sp-c-new">${ic("plus")}New counter</button>` };
  if (route === "boards") return { kind: "boards", title: "Boards", sub: I7s("Panels filled by rules. Drop a task into a panel to make it match."), noQuickAdd: true, actions: `<button class="btn sm primary" data-act="sp-b-new">${ic("plus")}New board</button>` };
  if (route.startsWith("board-")) { const b = (S.settings.boards || []).find(x => x.id === route.slice(6)); return b ? { kind: "sp-board", board: b, title: b.title, wide: true, noQuickAdd: true, headKey: b.title, actions: `<button class="btn sm" data-act="sp-b-edit" data-v="${b.id}">${ic("edit")}Edit board</button><button class="btn sm" data-act="nav" data-route="boards">${esc(I7s("All boards"))}</button>` } : null; }
  if (route === "sp-settings") return { kind: "sp-settings", title: I7s("Time tracking & focus"), sub: I7s("Tracking, idle time, breaks, focus timer and work hours."), noQuickAdd: true };
  return null;
});
AFTER.push(m => {
  if (m.kind !== "daily") return;
  const a = $("#viewHead .vh-actions"); if (a && !a.querySelector('[data-route="finish-day"]')) a.insertAdjacentHTML("beforeend", `<button class="btn sm" data-act="nav" data-route="finish-day">${ic("done")}Finish day</button>`);
});

/* ---------- Finish Day ---------- */
const spHM = ms => { if (!ms) return ""; const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function spDoneOn(t, d) { return t.completedAt && spDay(new Date(t.completedAt)) === d && isDoneStatus(t); }
function spTable(rows, head) { return `<div class="sp-tw"><table class="sp-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`; }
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
function spWeekPlanHTML(d) {
  const ts = all(); const wk = spWeekDays(d, 5); const next = spWeekDays(addDays(wk[0], 7), 5);
  let h = `<div class="section-t">This week</div>` + spTable(wk.map(x => `<tr><td>${esc(parseYmd(x).toLocaleDateString(undefined, { weekday: "long" }))}</td><td class="mono">${H(Object.values(S.tasks).reduce((a, t) => a + (spTsd(t)[x] || 0), 0))}</td><td class="mono">${Object.values(S.tasks).filter(t => spDoneOn(t, x)).length}</td></tr>`), ["Day", I7s("Worked"), "Done"]);
  const open = ts.filter(t => isOpen(t) && t.status !== "reference" && t.status !== "someday" && ((VS(t, "myDay") && VS(t, "myDay") >= wk[0] && VS(t, "myDay") <= addDays(wk[0], 6)) || (t.due && dateOf(t.due) <= addDays(wk[0], 6))));
  h += `<div class="section-t">Plan next week</div><p class="muted" style="font-size:12px">${esc(I7s("Unfinished tasks from this week. Pick a day to move each one."))}</p>`;
  h += open.length ? `<div class="list">${open.sort(byDefault).map(t => rowHTML(t, { actions: `<span class="seg sm sp-days">${next.map(x => `<button class="${t.due && dateOf(t.due) === x ? "on" : ""}" data-act="sp-fd-day" data-id="${t.id}" data-v="${x}">${esc(parseYmd(x).toLocaleDateString(undefined, { weekday: "short" }))}</button>`).join("")}</span>` })).join("")}</div>` : `<p class="muted">${esc(I7s("No unfinished tasks this week."))}</p>`;
  h += `<div class="sp-mini" style="margin-top:8px">${next.map(x => `<span class="chip">${esc(parseYmd(x).toLocaleDateString(undefined, { weekday: "short" }))}: ${ts.filter(t => isOpen(t) && t.due && dateOf(t.due) === x).length}</span>`).join("")}</div>`;
  return h;
}
ACT["sp-fd-tab"] = (el, e, c) => { S.ui.fdTab = c.v; renderBody(); };
ACT["sp-fd-week"] = () => { S.ui.fdWeek = !spIsFriday(); headKey = null; renderBody(); };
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
function spExportOpts() { if (!S.ui.spEx) { const T = today(); S.ui.spEx = Object.assign({}, SP.DEFAULT_EXPORT, { from: addDays(T, -6), to: T, fmt: "csv" }); } return S.ui.spEx; }
function spExportOutput() { const o = spExportOpts(); const rows = SP.exportRows(spExportData(), o); const cells = SP.formatRows(rows, o); return { text: o.fmt === "csv" ? SP.toCSV(o.cols, cells) : SP.toText(o.cols, cells), n: rows.length }; }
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
/* ---------- Habit counters (SP simple counters) ---------- */
const spCounters = () => (S.settings.counters = S.settings.counters || []);
function spCounterVal(c, d = spDay()) {
  const v = (c.countOnDay || {})[d] || 0;
  if (c.type === "stopwatch") return H(v);
  if (c.type === "countdown" && c.isOn) return mmss(c.cdLeft != null ? c.cdLeft : (c.countdownMin || 25) * 60);
  return String(v);
}
let spCounterSave = 0;
function spCounterTick(now) {
  const cs = S.settings.counters || []; if (!cs.some(c => c.isOn)) return;
  const dt = Math.max(0, (now - (SPX.lastCounterTick || now)) / 1000); SPX.lastCounterTick = now;
  const d = spDay(new Date(now));
  cs.forEach(c => {
    if (!c.isOn) return;
    c.countOnDay = c.countOnDay || {};
    if (c.type === "stopwatch" && !SPX.idle) c.countOnDay[d] = (c.countOnDay[d] || 0) + dt;
    if (c.type === "countdown") {
      c.cdLeft = (c.cdLeft != null ? c.cdLeft : (c.countdownMin || 25) * 60) - dt;
      if (c.cdLeft <= 0) { c.countOnDay[d] = (c.countOnDay[d] || 0) + 1; c.cdLeft = (c.countdownMin || 25) * 60; chime(); sysNotify(c.title, I7s("Time's up.")); toast(I7("t.timesupCountedone", "{title}: time's up. Counted one.", { title: c.title })); saveSettings(); }
    }
  });
  if (now - spCounterSave > 10000) { spCounterSave = now; persistSettings(); }
}
function spSpark(c) {
  const d = spDay(); const days = Array.from({ length: 14 }, (_, i) => addDays(d, i - 13));
  const vals = days.map(x => (c.countOnDay || {})[x] || 0); const max = Math.max(1, ...vals);
  const W = 14 * 10, Hh = 32;
  return `<svg class="sp-spark" viewBox="0 0 ${W} ${Hh + 2}" width="${W}" height="${Hh + 2}" role="img" aria-label="Last 14 days: ${vals.map(v => c.type === "stopwatch" ? H(v) : v).join(", ")}">${vals.map((v, i) => { const h = v ? Math.max(2, Math.round(v / max * Hh)) : 1; return `<rect x="${i * 10 + 1}" y="${Hh - h + 1}" width="8" height="${h}" rx="1.5" fill="${v ? esc(c.color || "var(--accent)") : "var(--line)"}"><title>${days[i]}: ${c.type === "stopwatch" ? H(v) : v}</title></rect>`; }).join("")}</svg>`;
}
BODY.habits = () => {
  const cs = spCounters();
  if (!cs.length) return emptyHTML("chart", "No counters yet", "Count habits like glasses of water, time on a stopwatch, or a reminder every 30 minutes to stretch.") + `<button class="btn primary" data-act="sp-c-new">${ic("plus")}New counter</button>`;
  return `<div class="sp-cards">${cs.map(c => {
    const st = c.trackStreaks ? SP.streak(c, new Date(), S.settings.startOfNextDay) : null;
    const main = c.type === "click" ? `<button class="btn primary" data-act="sp-c-inc" data-v="${c.id}">${ic("plus")}1</button><button class="btn sm" data-act="sp-c-dec" data-v="${c.id}" aria-label="${esc(I7s("Subtract one"))}">−1</button>`
      : `<button class="btn ${c.isOn ? "" : "primary"}" data-act="sp-c-toggle" data-v="${c.id}">${ic(c.isOn ? "pause" : "play")}${c.isOn ? "Stop" : "Start"}</button>`;
    return `<div class="card sp-counter"><div class="sp-c-h"><span class="sp-cbadge" style="background:${esc(c.color || "var(--accent)")}">${esc(c.icon || c.title.slice(0, 2))}</span><b>${esc(c.title)}</b><span style="flex:1"></span><button class="icon-btn sm" data-act="sp-c-edit" data-v="${c.id}" aria-label="Edit ${esc(c.title)}">${ic("edit")}</button><button class="icon-btn sm" data-act="sp-c-del" data-v="${c.id}" aria-label="Delete ${esc(c.title)}">${ic("trash")}</button></div>
      <div class="sp-c-v"><span class="mono" data-sp-counter="${c.id}">${esc(spCounterVal(c))}</span><span class="muted">${c.type === "countdown" ? (c.isOn ? I7s("until the next reminder") : `every ${c.countdownMin || 25} min · ${(c.countOnDay || {})[spDay()] || 0} today`) : spHabitGoalText(c)}</span></div>
      ${spHabitInfoHTML(c)}<div class="hstack">${main}<button class="btn sm" data-act="sp-c-note" data-v="${c.id}">${ic("note")}${(c.notes || {})[spDay()] ? "Edit note" : "Note"}</button></div>${spSpark(c)}
      ${st != null ? `<div class="sp-streak">${ic("bolt")}${st} ${c.streakMode === "weekly" ? "day" + (st === 1 ? "" : "s") + " in weekly streak" : I7s("day streak")}</div>` : ""}</div>`;
  }).join("")}</div>`;
};
bodyLayers("habits");
const spC = id => spCounters().find(c => c.id === id);
ACT["sp-c-inc"] = (el, e, c) => { const x = spC(c.v); if (!x) return; const d = spDay(); x.countOnDay = Object.assign({}, x.countOnDay, { [d]: ((x.countOnDay || {})[d] || 0) + 1 }); saveSettings(); };
ACT["sp-c-dec"] = (el, e, c) => { const x = spC(c.v); if (!x) return; const d = spDay(); x.countOnDay = Object.assign({}, x.countOnDay, { [d]: Math.max(0, ((x.countOnDay || {})[d] || 0) - 1) }); saveSettings(); };
ACT["sp-c-toggle"] = (el, e, c) => { const x = spC(c.v); if (!x) return; x.isOn = !x.isOn; if (x.type === "countdown") x.cdLeft = x.isOn ? (x.countdownMin || 25) * 60 : null; SPX.lastCounterTick = Date.now(); saveSettings(); };
ACT["sp-c-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.innerHTML = `<span style="font-size:12px;color:var(--p1)">Delete?</span>`; setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("trash"); } }, 3000); return; } S.settings.counters = spCounters().filter(x => x.id !== c.v); saveSettings(); };
function spCounterForm(c) {
  c = c || { id: "", title: "", type: "click", icon: "", color: PALETTE[spCounters().length % PALETTE.length], trackStreaks: false, streakMin: 1, streakMode: "days", streakWeekDays: [1, 2, 3, 4, 5], weeklyTarget: 3, countdownMin: 30 };
  return `<h2>${c.id ? I7s("Edit counter") : I7s("New counter")}</h2><form class="stack" data-form="sp-c-save" data-v="${c.id}">
    <label class="lbl">Name<input class="ctl" name="title" value="${esc(c.title)}" required placeholder="${esc(I7s("Glasses of water"))}"></label>
    <label class="lbl">${esc(I7s("Type"))}<select class="ctl" name="type">${[["click", I7s("Click counter")], ["stopwatch", I7s("Stopwatch")], ["countdown", I7s("Repeating reminder (countdown)")]].map(([v, l]) => `<option value="${v}" ${c.type === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <div class="hstack"><label class="lbl">${esc(I7s("Short label"))}<input class="ctl" name="icon" maxlength="3" value="${esc(c.icon || "")}" placeholder="${esc(I7s("H2O"))}" style="width:80px"></label><label class="lbl">Colour<select class="ctl" name="color">${PALETTE.map(p => `<option value="${p}" ${c.color === p ? "selected" : ""} style="color:${p}">${p}</option>`).join("")}</select></label><label class="lbl">Countdown minutes<input class="ctl" type="number" min="1" name="countdownMin" value="${c.countdownMin || 30}" style="width:90px"></label></div>
    <label class="switch"><input type="checkbox" name="trackStreaks" ${c.trackStreaks ? "checked" : ""}><span>${esc(I7s("Track streaks"))}</span></label>
    <div class="hstack"><label class="lbl">${esc(I7s("Daily goal (count, or minutes for stopwatches)"))}<input class="ctl" type="number" min="1" name="streakMin" value="${c.streakMin || 1}" style="width:90px"></label><label class="lbl">Unit<input class="ctl" name="unit" maxlength="20" value="${esc(c.unit || "")}" placeholder="${esc(I7s("glasses"))}" style="width:110px"></label><label class="lbl">${esc(I7s("Remind at"))}<input class="ctl" type="time" name="remindAt" value="${esc(c.remindAt || "")}" style="width:120px"></label></div>
    <div class="hstack">
    <label class="lbl">${esc(I7s("Streak"))}<select class="ctl" name="streakMode"><option value="days" ${c.streakMode !== "weekly" ? "selected" : ""}>${esc(I7s("On chosen weekdays"))}</option><option value="weekly" ${c.streakMode === "weekly" ? "selected" : ""}>${esc(I7s("Days per week"))}</option></select></label>
    <label class="lbl">${esc(I7s("Days per week"))}<input class="ctl" type="number" min="1" max="7" name="weeklyTarget" value="${c.weeklyTarget || 3}" style="width:70px"></label></div>
    <div class="lbl">${esc(I7s("Scheduled on (reminders and streaks use these days)"))}</div><div class="hstack sp-days">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label class="chip btnchip"><input type="checkbox" name="wd${d}" ${(c.streakWeekDays || []).includes(d) ? "checked" : ""}>${[I7s("Sun"), I7s("Mon"), I7s("Tue"), I7s("Wed"), I7s("Thu"), I7s("Fri"), I7s("Sat")][d]}</label>`).join("")}</div>
    <div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">Save</button></div></form>`;
}
/* Habit scheduling (TickTick): scheduled weekdays, a clock-time reminder, a goal with a unit and a note per day. */
const spScheduledOn = (c, d = spDay()) => !(c.streakWeekDays && c.streakWeekDays.length && c.streakWeekDays.length < 7) || c.streakWeekDays.includes(parseYmd(d).getDay());
function spHabitGoalText(c) {
  const v = (c.countOnDay || {})[spDay()] || 0; const g = c.streakMin || 0;
  if (c.type === "stopwatch") return g > 1 ? `of ${g} min today` : "today";
  return g > 1 || c.unit ? `${v >= g && g ? "goal met · " : ""}of ${g || 1}${c.unit ? " " + c.unit : ""} today` : "today";
}
function spHabitInfoHTML(c) {
  const bits = [];
  const days = c.streakWeekDays && c.streakWeekDays.length && c.streakWeekDays.length < 7 ? [1, 2, 3, 4, 5, 6, 0].filter(d => c.streakWeekDays.includes(d)).map(d => [I7s("Sun"), I7s("Mon"), I7s("Tue"), I7s("Wed"), I7s("Thu"), I7s("Fri"), I7s("Sat")][d]).join(", ") : "";
  if (days) bits.push(`<span class="chip ${spScheduledOn(c) ? "" : "sp-off"}">${spScheduledOn(c) ? I7s("Due today") : I7s("Not scheduled today")} · ${esc(days)}</span>`);
  if (c.remindAt) bits.push(`<span class="chip">${ic("bell")}${esc(fmtTime(c.remindAt))}</span>`);
  const note = (c.notes || {})[spDay()];
  return (bits.length ? `<div class="hstack sp-hinfo">${bits.join("")}</div>` : "") + (note ? `<p class="sp-hnote">${esc(note)}</p>` : "");
}
ACT["sp-c-note"] = (el, e, c) => { const x = spC(c.v); if (!x) return; openModal(`<h2>Note for ${esc(x.title)}</h2><p class="sub">${esc(fmtDate(spDay()))}</p><form class="stack" data-form="sp-c-note" data-v="${x.id}"><textarea class="ctl" name="note" rows="3" maxlength="1000" placeholder="${esc(I7s("How did it go?"))}">${esc((x.notes || {})[spDay()] || "")}</textarea><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">Save note</button></div></form>`); };
ACT["form:sp-c-note"] = f => { const x = spC(f.dataset.v); if (!x) return; const d = spDay(); const v = f.note.value.trim(); x.notes = Object.assign({}, x.notes); if (v) x.notes[d] = v; else delete x.notes[d]; saveSettings(); closeModal(); };
/** Clock-time habit reminders: once per scheduled day, unless today's goal is already met. */
function spHabitReminders(now = new Date()) {
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`; const d = spDay(now); let changed = false;
  (S.settings.counters || []).forEach(c => {
    if (!c.remindAt || c.remindedOn === d || hhmm < c.remindAt || !spScheduledOn(c, d)) return;
    const v = (c.countOnDay || {})[d] || 0; c.remindedOn = d; changed = true;
    if (c.streakMin && v >= (c.type === "stopwatch" ? c.streakMin * 60 : c.streakMin)) return;
    if (typeof chime === "function") chime(); if (typeof sysNotify === "function") sysNotify(c.title, I7s("Time for your habit.")); toast(I7("t.Habitreminder", "Habit reminder: {title}", { title: c.title }));
  });
  if (changed) saveSettings();
}
if (typeof window !== "undefined") { window.spHabitReminders = spHabitReminders; setInterval(() => { if (S.ready) spHabitReminders(); }, 20000); }
ACT["sp-c-new"] = () => openModal(spCounterForm());
ACT["sp-c-edit"] = (el, e, c) => openModal(spCounterForm(spC(c.v)));
ACT["form:sp-c-save"] = f => {
  const id = f.dataset.v; const v = n => f[n].value;
  const data = { title: v("title").trim() || "Counter", type: v("type"), icon: v("icon").trim(), color: v("color"), countdownMin: Math.max(1, +v("countdownMin") || 30), trackStreaks: f.trackStreaks.checked, streakMin: Math.max(1, +v("streakMin") || 1), streakMode: v("streakMode"), weeklyTarget: Math.max(1, Math.min(7, +v("weeklyTarget") || 3)), streakWeekDays: [0, 1, 2, 3, 4, 5, 6].filter(d => f["wd" + d].checked), unit: (f.unit ? v("unit") : "").trim(), remindAt: (f.remindAt ? v("remindAt") : "") || null };
  if (id) Object.assign(spC(id), data); else spCounters().push(Object.assign({ id: newId(), countOnDay: {}, isOn: false }, data));
  saveSettings(); closeModal();
};
actLayers("sp-c-new", "sp-c-edit", "form:sp-c-save");

/* ---------- Rule-based boards ---------- */
const spBoards = () => (S.settings.boards = S.settings.boards || []);
const spBoardTasks = () => all().filter(t => !t.cancelled && t.status !== "archived");
BODY.boards = () => {
  const bs = spBoards();
  let h = bs.length ? `<div class="sp-cards">${bs.map(b => `<button class="card sp-bcard" data-act="nav" data-route="board-${b.id}"><b>${esc(b.title)}</b><span class="muted">${b.panels.map(p => esc(p.title)).join(" · ")}</span></button>`).join("")}</div>` : emptyHTML("kanban", "No boards yet", "Boards collect tasks by rules, like tags, project, priority or whether they're done. Start from a preset.");
  h += `<div class="hstack" style="margin-top:12px"><button class="btn" data-act="sp-b-preset" data-v="eisenhower">${ic("plus")}${esc(I7s("Eisenhower matrix"))}</button><button class="btn" data-act="sp-b-preset" data-v="kanban">${ic("plus")}Kanban</button></div>`;
  return h;
};
bodyLayers("boards");
BODY["sp-board"] = m => {
  const b = m.board; const ts = spBoardTasks();
  return `<div class="sp-board" style="--n:${b.panels.length}">${b.panels.map(p => {
    const items = ts.filter(t => SP.matchPanel(t, p)).sort(byDefault).slice(0, 100);
    return `<div class="sp-panel" data-sp-panel="${p.id}"><div class="col-h"><span>${esc(p.title)}</span><span class="n">${items.length}</span></div><div class="sp-pbody">${items.map(t => `<div class="kcard ${isDoneStatus(t) ? "is-done" : ""}" data-act="open" data-id="${t.id}" draggable="true" data-sp-card="${t.id}"><button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="Complete">${ic("check")}</button><div class="row-main"><div class="row-title">${esc(t.title)}</div><div class="row-meta">${rowMeta(t).slice(0, 4).join("")}</div></div>
      <select class="ctl sm sp-move" data-act-change="sp-b-move" data-id="${t.id}" aria-label="${esc(I7s("Move to panel"))}"><option value="">${esc(I7s("Move…"))}</option>${b.panels.filter(x => x.id !== p.id).map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join("")}</select></div>`).join("") || `<p class="muted pad" style="font-size:12px">No matching tasks</p>`}</div></div>`;
  }).join("")}</div>`;
};
bodyLayers("sp-board");
function spApplyPanel(taskId, boardId, panelId) {
  const b = spBoards().find(x => x.id === boardId); const p = b && b.panels.find(x => x.id === panelId); const t = S.tasks[taskId];
  if (!p || !t) return false;
  if (p.projectId && (!S.projects[p.projectId] || S.projects[p.projectId].deletedAt)) { toast("This panel's project no longer exists. Edit the board first."); return false; }
  const r = SP.panelPatch(t, p, today());
  if (r.error) { toast(r.error); return false; }
  if (r.done === false) reopenTask(t.id);
  (r.patch.tags || []).forEach(ensureTag);
  if (Object.keys(r.patch).length) updateTask(t.id, r.patch);
  if (r.done === true) completeTask(t.id);
  if (!SP.matchPanel(S.tasks[t.id], p)) { toast(I7("t.cantmatch", "“{title}” can't match “{title2}”.", { title: t.title.slice(0, 40), title2: p.title })); return false; }
  return true;
}
ACT["sp-b-move"] = (el, e, c) => { const m = routeMeta(S.route); if (m && m.board && el.value) spApplyPanel(c.id, m.board.id, el.value); };
AFTER.push(m => {
  if (m.kind !== "sp-board") return;
  $$("[data-sp-card]").forEach(card => card.addEventListener("dragstart", e => { e.dataTransfer.setData("text/plain", card.dataset.spCard); S.dragging = true; }));
  $$("[data-sp-card]").forEach(card => card.addEventListener("dragend", () => { S.dragging = false; scheduleRender(); }));
  $$("[data-sp-panel]").forEach(col => {
    col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("drop"); });
    col.addEventListener("dragleave", () => col.classList.remove("drop"));
    col.addEventListener("drop", e => { e.preventDefault(); col.classList.remove("drop"); S.dragging = false; spApplyPanel(e.dataTransfer.getData("text/plain"), m.board.id, col.dataset.spPanel); scheduleRender(); });
  });
});
const spPanelIds = b => { b.panels.forEach(p => { if (!p.id) p.id = newId(); }); return b; };
ACT["sp-b-preset"] = (el, e, c) => { const b = spPanelIds(Object.assign({ id: newId() }, SP.PRESETS[c.v]())); spBoards().push(b); if (c.v === "eisenhower") ["urgent", "important"].forEach(ensureTag); if (c.v === "kanban") ensureTag("in-progress"); saveSettings(); go("board-" + b.id); };
ACT["sp-b-new"] = () => { const b = { id: newId(), title: I7s("New board"), panels: [{ id: newId(), title: "Open", includeTags: [], tagMode: "all", excludeTags: [], projectId: null, done: "no", scheduled: "any", priority: null }] }; S.ui.spBDraft = b; openModal(spBoardForm(b)); };
ACT["sp-b-edit"] = (el, e, c) => { S.ui.spBDraft = clone(spBoards().find(x => x.id === c.v)); openModal(spBoardForm(S.ui.spBDraft)); };
function spBoardForm(b) {
  const tags = l => (l || []).join(", ");
  return `<h2>${esc(I7s("Edit board"))}</h2><div class="stack"><label class="lbl">${esc(I7s("Board name"))}<input class="ctl" id="bp-title" value="${esc(b.title)}"></label>
    ${b.panels.map((p, i) => `<fieldset class="card sp-pform"><legend>Panel ${i + 1}</legend><div class="sp-ex-grid">
      <label class="lbl">Title<input class="ctl sm" id="bp-${i}-title" value="${esc(p.title)}"></label>
      <label class="lbl">${esc(I7s("Has tags (comma separated)"))}<input class="ctl sm" id="bp-${i}-inc" value="${esc(tags(p.includeTags))}"></label>
      <label class="lbl">Match<select class="ctl sm" id="bp-${i}-mode"><option value="all" ${p.tagMode !== "any" ? "selected" : ""}>${esc(I7s("All of these tags"))}</option><option value="any" ${p.tagMode === "any" ? "selected" : ""}>${esc(I7s("Any of these tags"))}</option></select></label>
      <label class="lbl">${esc(I7s("Without tags"))}<input class="ctl sm" id="bp-${i}-exc" value="${esc(tags(p.excludeTags))}"></label>
      <label class="lbl">Project<select class="ctl sm" id="bp-${i}-proj"><option value="">${esc(I7s("Any project"))}</option>${activeProjects().map(x => `<option value="${x.id}" ${p.projectId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <label class="lbl">Done<select class="ctl sm" id="bp-${i}-done">${[["any", "Any"], ["no", I7s("Not done")], ["yes", "Done"]].map(([v, l]) => `<option value="${v}" ${p.done === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="lbl">${esc(I7s("Scheduled"))}<select class="ctl sm" id="bp-${i}-sch">${[["any", "Any"], ["yes", I7s("Has a date")], ["no", "No date"]].map(([v, l]) => `<option value="${v}" ${p.scheduled === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="lbl">Priority<select class="ctl sm" id="bp-${i}-prio"><option value="">Any</option>${[0, 1, 2, 3, 4, 5].map(v => `<option value="${v}" ${p.priority != null && p.priority !== "" && +p.priority === v ? "selected" : ""}>${v ? esc(prioLabel(v) || String(v)) : "None"}</option>`).join("")}</select></label>
    </div><button class="btn sm danger" data-act="sp-bp-del" data-v="${i}">${esc(I7s("Remove panel"))}</button></fieldset>`).join("")}
    <button class="btn sm" data-act="sp-bp-add">${ic("plus")}${esc(I7s("Add panel"))}</button></div>
    <div class="row-btns">${spBoards().some(x => x.id === b.id) ? `<button class="btn danger" data-act="sp-b-del" data-v="${b.id}" style="margin-right:auto">${esc(I7s("Delete board"))}</button>` : ""}<button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="sp-b-save">${esc(I7s("Save board"))}</button></div>`;
}
function spReadBoardForm() {
  const b = S.ui.spBDraft; const v = id => ($("#" + id) || {}).value || "";
  const list = s => s.split(",").map(x => x.trim().toLowerCase().replace(/^#/, "")).filter(Boolean);
  b.title = v("bp-title").trim() || "Board";
  b.panels.forEach((p, i) => { if (!$(`#bp-${i}-title`)) return; Object.assign(p, { title: v(`bp-${i}-title`).trim() || "Panel", includeTags: list(v(`bp-${i}-inc`)), tagMode: v(`bp-${i}-mode`), excludeTags: list(v(`bp-${i}-exc`)), projectId: v(`bp-${i}-proj`) || null, done: v(`bp-${i}-done`), scheduled: v(`bp-${i}-sch`), priority: v(`bp-${i}-prio`) === "" ? null : +v(`bp-${i}-prio`) }); });
  return b;
}
ACT["sp-bp-add"] = () => { const b = spReadBoardForm(); b.panels.push({ id: newId(), title: "Panel", includeTags: [], tagMode: "all", excludeTags: [], projectId: null, done: "any", scheduled: "any", priority: null }); openModal(spBoardForm(b)); };
ACT["sp-bp-del"] = (el, e, c) => { const b = spReadBoardForm(); if (b.panels.length <= 1) { toast("A board needs at least one panel."); return; } b.panels.splice(+c.v, 1); openModal(spBoardForm(b)); };
ACT["sp-b-save"] = () => { const b = spReadBoardForm(); const bs = spBoards(); const i = bs.findIndex(x => x.id === b.id); if (i >= 0) bs[i] = b; else bs.push(b); b.panels.forEach(p => p.includeTags.forEach(ensureTag)); saveSettings(); closeModal(); headKey = null; go("board-" + b.id); };
ACT["sp-b-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = "Confirm delete"; return; } S.settings.boards = spBoards().filter(x => x.id !== c.v); saveSettings(); closeModal(); go("boards"); };

/* ---------- settings ---------- */
const spGet = k => k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), S.settings);
const SP_SET_DEF = { "sp.autoMyDay": true, autoStartNext: false, startOfNextDay: "00:00", "sp.notifyEstimate": true, "sp.idleOn": true, "sp.idleMin": 5, "sp.breakOn": true, "sp.breakMin": 60, "sp.breakSnooze": 15, "sp.pauseOnBreak": true, "sp.countdownOn": true, "sp.countdownMin": 10,
  "pomo.work": 25, "pomo.brk": 5, "pomo.long": 15, "pomo.cycles": 4, "pomo.overtime": false, "flowtime.breakEnabled": false, "flowtime.pct": 20, "workHours.enabled": true, "workHours.start": "09:00", "workHours.end": "17:00", "workHours.lunch": false, "workHours.lunchStart": "13:00", "workHours.lunchEnd": "14:00" };
const spVal = k => { const v = spGet(k); return v === undefined ? SP_SET_DEF[k] : v; };
const spSw = (k, l, sub) => `<label class="switch"><input type="checkbox" data-act-change="sp-set" data-k="${k}" data-type="bool" ${spVal(k) ? "checked" : ""}><span>${l}${sub ? `<div class="sub muted" style="font-size:12px">${sub}</div>` : ""}</span></label>`;
const spNum = (k, l, min, max) => `<label class="lbl sp-fl">${l}<input type="number" class="ctl sm" min="${min}" max="${max}" value="${esc(spVal(k))}" data-act-change="sp-set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="width:90px"></label>`;
const spTime = (k, l) => `<label class="lbl sp-fl">${l}<input type="time" class="ctl sm" value="${esc(spVal(k))}" data-act-change="sp-set" data-k="${k}" data-type="str" style="width:120px"></label>`;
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
/* Add the section to the shared Settings modal when it is open (ui-flows renders it). */
new MutationObserver(() => {
  const mw = $("#modalWrap"); if (!mw || mw.hidden || $("#spSetSec", mw) || !$(".fl-sec", mw)) return;
  const last = $$(".fl-sec", mw).pop();
  last.insertAdjacentHTML("afterend", `<details class="fl-sec" id="spSetSec"><summary>${esc(I7s("Time tracking, breaks and timers"))}</summary>${spSettingsHTML()}</details>`);
}).observe(document.getElementById("modalWrap") || document.body, { childList: true, subtree: true });

/* ---------- styles ---------- */
addStyle(`
.sp-play{display:inline-flex;align-items:center;gap:3px;border:1px solid var(--line);border-radius:999px;padding:0 7px 0 4px;font-size:12px;color:var(--muted);background:var(--surface);cursor:pointer;line-height:18px}
.sp-play .i{width:12px;height:12px}
.sp-play.on{color:var(--accent-ink);background:var(--accent);border-color:var(--accent)}
.sp-strip{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:8px 10px;margin:0 0 10px;border:1px solid var(--line);border-radius:12px;background:var(--surface);font-size:13px}
.sp-cur{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%}
.sp-cur.on{background:var(--accent-soft);border:1px solid var(--accent);border-radius:999px;padding:2px 10px 2px 6px;cursor:pointer;color:var(--fg)}
.sp-cur .i{width:15px;height:15px;flex:none}
.sp-cur-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:40vw}
.sp-stat{color:var(--muted);white-space:nowrap}.sp-stat b{color:var(--fg);font-family:var(--f-mono);font-weight:600}
.sp-counters{display:flex;flex-wrap:wrap;gap:4px}
.sp-cdot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none}
.sp-dr .chip b{font-family:var(--f-mono)}
.sp-fd-head{margin-bottom:12px}
.sp-fd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.sp-fd-grid .k{font-size:12px;color:var(--muted);margin-bottom:3px}.sp-fd-grid .v{font-family:var(--f-display);font-size:20px;font-weight:700}
.sp-fd-grid .v .muted{font-size:13px;font-weight:400}
.sp-mini{display:flex;flex-wrap:wrap;gap:4px}
.sp-tw{overflow-x:auto;max-width:100%;margin:6px 0 12px}
.sp-table{border-collapse:collapse;width:100%;font-size:13px}
.sp-table th,.sp-table td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
.sp-table td:first-child{white-space:normal;min-width:120px}
.sp-table th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:600}
.sp-hl{background:var(--accent-soft)}
.sp-days{flex:none;flex-wrap:wrap}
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
.sp-ex-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.sp-ex-grid .lbl,.sp-fl{display:flex;flex-direction:column;gap:3px}
.sp-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.sp-counter{display:flex;flex-direction:column;gap:8px;min-width:0}
.sp-hinfo{flex-wrap:wrap;gap:4px}.sp-off{opacity:.6}.sp-hnote{margin:0;font-size:13px;color:var(--muted);overflow-wrap:anywhere}.sp-days{flex-wrap:wrap;gap:4px}
.sp-c-h{display:flex;align-items:center;gap:8px;min-width:0}.sp-c-h b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sp-cbadge{display:inline-grid;place-items:center;min-width:28px;height:28px;padding:0 4px;border-radius:8px;color:#fff;font-size:11px;font-weight:700}
.sp-c-v{display:flex;align-items:baseline;gap:8px}.sp-c-v .mono{font-size:26px;font-weight:700}.sp-c-v .muted{font-size:12px}
.sp-spark{display:block;max-width:100%}
.sp-streak{display:flex;align-items:center;gap:4px;font-size:12.5px;color:var(--muted)}.sp-streak .i{width:14px;height:14px;color:var(--p2)}
.sp-bcard{display:flex;flex-direction:column;gap:4px;text-align:left;cursor:pointer;color:var(--fg)}.sp-bcard .muted{font-size:12px}
.sp-board{display:grid;grid-template-columns:repeat(var(--n),minmax(220px,1fr));gap:10px;overflow-x:auto;padding-bottom:6px}
@media (max-width:700px){.sp-board{grid-template-columns:repeat(var(--n),minmax(78vw,1fr))}}
.sp-panel{background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:8px;min-width:0;min-height:120px}
.sp-panel.drop{outline:2px dashed var(--accent);outline-offset:-2px}
.sp-pbody{display:flex;flex-direction:column;gap:6px}
.sp-panel .kcard{flex-wrap:wrap}
.sp-move{max-width:100%;margin-left:auto}
.sp-pform{padding:10px}.sp-pform legend{font-size:12px;color:var(--muted);padding:0 4px}
.sp-set section{border:1px solid var(--line);border-radius:12px;padding:10px 14px;background:var(--surface);display:flex;flex-direction:column;gap:8px}
.sp-set h3{margin:0;font-family:var(--f-display);font-size:15px}
.alert.sp-break{border-left-color:var(--p2)}.alert.sp-break .a-k{color:var(--p2)}
.alert.sp-cd .a-k span{font-family:var(--f-mono)}
`);

/* ---------- boot ---------- */
setInterval(() => { try { spTick(); } catch (e) { console.error(e); } }, 1000);
window.addEventListener("beforeunload", () => { try { if (S.settings.tracking) { spTick(true); } } catch (e) {} });
Object.assign(window, { SPX, spStart: spStartHooked, spStop: spStopHooked, spToggle, spTick, spDay, spTotalSec, spDaySec, spAddSec, spSettingsHTML, spDurDialog, spSweep, spOpenIdle, spApplyPanel, spCounterTick, spWorkDay, spMetrics });

}
