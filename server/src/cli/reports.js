"use strict";
/**
 * Text reports of the `trellis` command-line client, Taskwarrior style (task(1) "calendar", "summary", "burndown",
 * "history", "stats"). Pure: each takes the loaded data ({tasks, projects}), the tasks a filter kept, `now` and a painter,
 * and returns {lines, json}. The period buckets are the app's own (vendor/twb.js = app/lib/twb.js history / burndown, the
 * Taskwarrior reports of the web app), so the command line and the app count the same way.
 *
 *   calendar(tasks, {now, months, start, paint, width})   month grids, today marked, days with due tasks marked (* due,
 *                                                          ! overdue), the due tasks of the shown months listed below
 *   summary(tasks, data, {now})                            per project (parents include their sub-projects): open tasks,
 *                                                          average age, % complete and a bar
 *   burndown(tasks, period, {now, paint, width, rows})     pending / started / done at the end of each period, as bars
 *   history(tasks, period, {now})                          added / completed / deleted per period, with totals
 *   stats(tasks, data, {now, active})                      counts, dates and rates of the filtered tasks
 */
const M = require("./model");
const W = require("../../vendor/twb.js");
const { clean } = require("./term");

const DAY = 86400000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const doneAt = t => t.completedAt || t.archivedAt || null;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
/** A duration in Taskwarrior's short words: 3d, 2w, 5mo, 1.2y (also seconds, minutes, hours). */
function span(ms) {
  const s = Math.max(0, ms) / 1000;
  return s < 60 ? Math.round(s) + "s" : s < 3600 ? Math.round(s / 60) + "min" : s < 86400 ? Math.round(s / 3600) + "h" : s < 14 * 86400 ? Math.round(s / 86400) + "d" : s < 90 * 86400 ? Math.round(s / (7 * 86400)) + "w" : s < 365 * 86400 ? Math.round(s / (30 * 86400)) + "mo" : (s / (365 * 86400)).toFixed(1) + "y";
}

/* ---------- calendar ---------- */
/**
 * One month as 8 lines (title, weekday header, six weeks) of 21 characters, weeks starting on Monday. Each day is a mark and
 * two digits: ">" today, "!" an open task overdue, "*" an open task due (colours too when they are on).
 */
function monthGrid(y, m, { now, due, paint }) {
  const today = M.ymd(now);
  const title = `${MONTHS[m]} ${y}`;
  const out = [pad(" ".repeat(Math.max(0, Math.floor((21 - title.length) / 2))) + title, 21), " Mo Tu We Th Fr Sa Su"];
  const lead = (new Date(y, m, 1).getDay() + 6) % 7; const days = new Date(y, m + 1, 0).getDate();
  const cells = Array(lead).fill(null).concat(Array.from({ length: days }, (_, i) => i + 1));
  while (cells.length < 42) cells.push(null);
  for (let w = 0; w < 6; w++) {
    let line = "";
    for (let d = 0; d < 7; d++) {
      const n = cells[w * 7 + d];
      if (n == null) { line += "   "; continue; }
      const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
      const mark = due.get(key); const isToday = key === today;
      const cell = (isToday ? ">" : mark === "overdue" ? "!" : mark ? "*" : " ") + lpad(n, 2);
      line += isToday ? paint("inverse", cell) : mark === "overdue" ? paint("red bold", cell) : mark ? paint("yellow bold", cell) : cell;
    }
    out.push(line);
  }
  return out;
}
function calendar(tasks, { now, months = 1, start = null, paint, width = 80 }) {
  const s = start || new Date(now.getFullYear(), now.getMonth(), 1);
  const due = new Map();
  for (const t of tasks) if (t.due && M.isOpen(t)) { const k = String(t.due).slice(0, 10); due.set(k, M.overdue(t, now) || due.get(k) === "overdue" ? "overdue" : "due"); }
  const grids = []; for (let i = 0; i < months; i++) { const d = new Date(s.getFullYear(), s.getMonth() + i, 1); grids.push(monthGrid(d.getFullYear(), d.getMonth(), { now, due, paint })); }
  const perLine = Math.max(1, Math.min(3, Math.floor(((width || 80) + 3) / 24)));
  const lines = [];
  for (let i = 0; i < grids.length; i += perLine) {
    const row = grids.slice(i, i + perLine);
    for (let l = 0; l < 8; l++) lines.push(row.map(g => g[l]).join("   ").replace(/\s+$/, ""));
    lines.push("");
  }
  // legend and the due tasks of the months shown (Taskwarrior calendar.details)
  const from = M.ymd(s), to = M.ymd(new Date(s.getFullYear(), s.getMonth() + months, 0));
  const shown = tasks.filter(t => t.due && M.isOpen(t) && String(t.due).slice(0, 10) >= from && String(t.due).slice(0, 10) <= to).sort((a, b) => String(a.due).localeCompare(String(b.due)));
  lines.push(`Legend: ${paint("inverse", ">today")}  ${paint("yellow bold", "*due")}  ${paint("red bold", "!overdue")}`);
  if (shown.length) { lines.push(""); shown.slice(0, 50).forEach(t => lines.push(`  ${String(t.due).slice(0, 10)} ${M.overdue(t, now) ? "!" : " "} ${clean(t.title || "").slice(0, 100)}`)); if (shown.length > 50) lines.push(`  … and ${shown.length - 50} more`); }
  return { lines, json: { from, to, due: shown.map(t => ({ id: t.id, title: t.title, due: t.due, overdue: M.overdue(t, now) })) } };
}

/* ---------- summary ---------- */
function summary(tasks, data, { now }) {
  const by = new Map(); // project path → {open, done, ages}
  for (const t of tasks) {
    if (t.deletedAt || !t.projectId) continue;
    const parts = M.projPath(data.projects, t.projectId).reverse().map(x => clean(x));
    for (let i = 1; i <= parts.length; i++) {
      const k = parts.slice(0, i).join(".");
      const r = by.get(k) || { project: k, depth: i - 1, open: 0, done: 0, ageSum: 0 };
      if (M.isOpen(t)) { r.open++; r.ageSum += now.getTime() - (t.createdAt || now.getTime()); } else r.done++;
      by.set(k, r);
    }
  }
  const rows = [...by.values()].sort((a, b) => a.project.localeCompare(b.project));
  const json = rows.map(r => ({ project: r.project, remaining: r.open, done: r.done, avgAgeDays: r.open ? Math.round(r.ageSum / r.open / DAY) : null, complete: pct(r.done, r.open + r.done) }));
  if (!rows.length) return { lines: ["No projects with tasks."], json };
  const w = Math.max(7, ...rows.map(r => r.project.split(".").pop().length + 2 * r.depth));
  const lines = [`${pad("Project", w)}  Remaining  Avg age  Complete  0%                 100%`];
  rows.forEach((r, i) => {
    const c = json[i].complete; const fill = Math.round(c / 5);
    lines.push(`${pad("  ".repeat(r.depth) + r.project.split(".").pop(), w)}  ${lpad(r.open, 9)}  ${lpad(r.open ? span(r.ageSum / r.open) : "-", 7)}  ${lpad(c + "%", 8)}  ${"#".repeat(fill)}${"-".repeat(20 - fill)}`);
  });
  lines.push("", `${rows.filter(r => !r.depth).length} project${rows.filter(r => !r.depth).length === 1 ? "" : "s"}`);
  return { lines, json };
}

/* ---------- burndown / history ---------- */
const PERIOD = { daily: "day", weekly: "week", monthly: "month", annual: "year" };
const items = tasks => tasks.map(t => ({ created: t.createdAt || null, completed: doneAt(t), deleted: t.deletedAt || null, started: null }));
function burndown(tasks, period, { now, paint, width = 80, rows = 20 }) {
  const all = W.burndown(items(tasks), PERIOD[period] || "week", { now: now.getTime(), weekStart: 1 });
  const shown = all.slice(-Math.max(1, rows));
  const json = shown.map(r => ({ period: r.key, pending: r.pending, started: r.started, done: r.done }));
  if (!shown.length) return { lines: ["No tasks."], json };
  const max = Math.max(1, ...shown.map(r => r.pending + r.started + r.done));
  const barW = Math.max(10, Math.min(60, (width || 80) - 30));
  const title = `Burndown (${period}): ${paint("gray", "D")} done, ${paint("green", "S")} started, ${paint("yellow", "P")} pending`;
  const lines = [title, ""];
  for (const r of shown) {
    const n = x => Math.round((x / max) * barW);
    const bar = paint("gray", "D".repeat(n(r.done))) + paint("green", "S".repeat(n(r.started))) + paint("yellow", "P".repeat(n(r.pending)));
    lines.push(`${pad(r.key, 10)} ${lpad(r.done, 5)} ${lpad(r.pending + r.started, 5)}  ${bar}`);
  }
  const first = shown[0], last = shown[shown.length - 1];
  const doneRate = shown.length > 1 ? (last.done - first.done) / (shown.length - 1) : 0;
  const left = last.pending + last.started;
  lines.push("", `${pad("", 10)} ${lpad("done", 5)} ${lpad("open", 5)}`);
  lines.push(doneRate > 0 ? `Done per ${PERIOD[period] || "week"}: ${doneRate.toFixed(1)}; at that rate the ${left} open task${left === 1 ? "" : "s"} take about ${Math.ceil(left / doneRate)} more ${PERIOD[period] || "week"}${Math.ceil(left / doneRate) === 1 ? "" : "s"}.` : `No tasks completed in the periods shown; ${left} open.`);
  return { lines, json };
}
function history(tasks, period, { now }) {
  const all = W.history(items(tasks), PERIOD[period] || "month", { now: now.getTime(), weekStart: 1 }).filter(r => r.added || r.completed || r.deleted);
  const json = all.map(r => ({ period: r.key, added: r.added, completed: r.completed, deleted: r.deleted, net: r.net }));
  if (!all.length) return { lines: ["No tasks."], json };
  const lines = [`${pad("Period", 10)}  ${lpad("Added", 6)}  ${lpad("Completed", 9)}  ${lpad("Deleted", 7)}  ${lpad("Net", 5)}`];
  const tot = { added: 0, completed: 0, deleted: 0, net: 0 };
  all.forEach(r => { lines.push(`${pad(r.key, 10)}  ${lpad(r.added, 6)}  ${lpad(r.completed, 9)}  ${lpad(r.deleted, 7)}  ${lpad(r.net, 5)}`); for (const k of Object.keys(tot)) tot[k] += r[k]; });
  lines.push(`${pad("Total", 10)}  ${lpad(tot.added, 6)}  ${lpad(tot.completed, 9)}  ${lpad(tot.deleted, 7)}  ${lpad(tot.net, 5)}`);
  return { lines, json };
}

/* ---------- stats ---------- */
function stats(tasks, data, { now, active = {} }) {
  const byId = new Map(data.tasks.map(t => [t.id, t]));
  const openRel = (t, kind) => (t.relations || []).some(r => r && r.kind === kind && byId.has(r.taskId) && M.isOpen(byId.get(r.taskId)));
  const live = tasks.filter(t => !t.deletedAt);
  const count = w => tasks.filter(t => M.STATUS_WORDS[w](t, now)).length;
  const tags = new Set(); live.forEach(t => (t.tags || []).forEach(g => tags.add(String(g).toLowerCase())));
  const projects = new Set(live.filter(t => t.projectId).map(t => t.projectId));
  const created = tasks.map(t => t.createdAt).filter(Boolean).sort((a, b) => a - b);
  const done = tasks.filter(t => !t.deletedAt && M.isDone(t) && doneAt(t));
  const dels = tasks.filter(t => t.deletedAt);
  const used = created.length ? now.getTime() - created[0] : 0;
  const every = n => (n && used ? span(used / n) : "-");
  const pendingAges = done.filter(t => t.createdAt).map(t => doneAt(t) - t.createdAt);
  const v = {
    pending: count("pending"), waiting: count("waiting"), recurring: count("recurring"), completed: count("completed"), deleted: count("deleted"), total: tasks.length,
    annotations: live.reduce((n, t) => n + (t.comments || []).filter(c => c && c.text).length, 0), uniqueTags: tags.size, projects: projects.size,
    blocked: live.filter(t => M.isOpen(t) && openRel(t, "blocked")).length, blocking: live.filter(t => M.isOpen(t) && openRel(t, "blocking")).length, started: live.filter(t => Object.hasOwn(active, t.id)).length,
    taggedPct: pct(live.filter(t => (t.tags || []).length).length, live.length), oldest: created.length ? M.ymd(new Date(created[0])) : null, newest: created.length ? M.ymd(new Date(created[created.length - 1])) : null,
    usedFor: used ? span(used) : null, addedEvery: every(created.length), completedEvery: every(done.length), deletedEvery: every(dels.length),
    avgPending: pendingAges.length ? span(pendingAges.reduce((a, b) => a + b, 0) / pendingAges.length) : null,
    avgDescription: live.length ? Math.round(live.reduce((n, t) => n + String(t.title || "").length, 0) / live.length) : 0,
  };
  const rows = [["Pending", v.pending], ["Waiting", v.waiting], ["Recurring", v.recurring], ["Completed", v.completed], ["Deleted", v.deleted], ["Total", v.total], ["Annotations", v.annotations],
    ["Unique tags", v.uniqueTags], ["Projects", v.projects], ["Blocked tasks", v.blocked], ["Blocking tasks", v.blocking], ["Started (on this machine)", v.started], ["Tasks tagged", v.taggedPct + "%"],
    ["Oldest task", v.oldest || "-"], ["Newest task", v.newest || "-"], ["Task used for", v.usedFor || "-"], ["Task added every", v.addedEvery], ["Task completed every", v.completedEvery],
    ["Task deleted every", v.deletedEvery], ["Average time pending", v.avgPending || "-"], ["Average desc length", `${v.avgDescription} characters`]];
  const w = Math.max(...rows.map(r => r[0].length));
  return { lines: [`${pad("Category", w)}  Data`, ...rows.map(([k, x]) => `${pad(k, w)}  ${x}`)], json: v };
}

module.exports = { calendar, summary, burndown, history, stats, span, PERIOD };
