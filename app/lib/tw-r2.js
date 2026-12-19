// Generated from app/src/lib/tw-r2.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
(api => { if (typeof module === "object" && module) module.exports = api; else globalThis.TwR2Lib = api; })((() => {
"use strict";
const DAY = 86400000, WEEK = 7 * DAY;
const pad = ( n) => String(n).padStart(2, "0");
const ymd = ( d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const OPEN = new Set(["inbox", "next", "waiting", "someday", "reference"]);

function splitByDay(s, e, dayStartMin = 0) {
  const out = ([]);
  if (!(e > s)) return out;
  const off = (dayStartMin || 0) * 60000;
  let cur = s;
  for (let i = 0; cur < e && i < 400; i++) {
    const d = new Date(cur - off); const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() + off;
    const end = Math.min(e, next); const sec = Math.round((end - cur) / 1000);
    if (sec > 0) { const last = out[out.length - 1]; const day = ymd(d); if (last && last.day === day) last.sec += sec; else out.push({ day, sec }); }
    cur = end;
  }
  return out;
}
function addInterval(list, iv, max = 100) {
  const l = Array.isArray(list) ? list.filter(x => x && x.e > x.s) : [];
  if (iv && iv.e > iv.s) l.push(Object.assign({}, iv));
  return l.slice(-max);
}

function stats(tasks, now) {
  const byStatus = ({});
  let open = 0, done = 0, trash = 0, ageSum = 0, ageN = 0, ctSum = 0, ctN = 0, tagged = 0, annotated = 0, withDue = 0, repeating = 0, blocked = 0, tracked = 0, intervals = 0;
  const weeks = [0, 1, 2, 3].map(k => ({ from: now - (k + 1) * WEEK, to: now - k * WEEK, added: 0, completed: 0 }));
  const byId = new Map(tasks.filter(t => t && t.id).map(t => [t.id, t]));
  const isOpen = ( t) => !!t && !t.deletedAt && OPEN.has(t.status);
  for (const t of tasks) {
    if (!t) continue;
    if (t.deletedAt) { trash++; continue; }
    const sk = String(t.status || "inbox"); byStatus[sk] = (Object.prototype.hasOwnProperty.call(byStatus, sk) ? byStatus[sk] : 0) + 1;
    const isDone = t.status === "done" || t.status === "archived";
    if (isDone) { done++; if (t.completedAt && t.createdAt && t.completedAt >= t.createdAt) { ctSum += t.completedAt - t.createdAt; ctN++; } }
    else if (OPEN.has(t.status)) { open++; if (t.createdAt && t.createdAt <= now) { ageSum += now - t.createdAt; ageN++; } }
    if ((t.tags || []).length) tagged++;
    if ((t.comments || []).some(( c) => c && String(c.text || "").trim())) annotated++;
    if (t.due) withDue++;
    if (t.recurrence) repeating++;
    if (isOpen(t) && (t.relations || []).some(( r) => r && r.kind === "blocked" && isOpen(byId.get(r.taskId)))) blocked++;
    if (t.tsd && typeof t.tsd === "object") for (const k of Object.keys(t.tsd)) tracked += +t.tsd[k] || 0;
    intervals += Array.isArray(t.intervals) ? t.intervals.length : 0;
    for (const w of weeks) { if (t.createdAt >= w.from && t.createdAt < w.to) w.added++; if (isDone && t.completedAt >= w.from && t.completedAt < w.to) w.completed++; }
  }
  return { total: tasks.filter(Boolean).length, open, done, trash, byStatus, avgAgeMs: ageN ? ageSum / ageN : null, avgCompleteMs: ctN ? ctSum / ctN : null,
    tagged, annotated, withDue, repeating, blocked, trackedSec: Math.round(tracked), intervals, weeks: weeks.map(w => ({ from: w.from, added: w.added, completed: w.completed })),
    addedPerWeek: weeks.reduce((a, w) => a + w.added, 0) / weeks.length, completedPerWeek: weeks.reduce((a, w) => a + w.completed, 0) / weeks.length };
}

function udaUsage(fields, tasks) {
  const has = ( v) => !(v == null || v === "" || (Array.isArray(v) && !v.length));
  const known = new Set(fields.map(f => f.id));
  const props = fields.map(f => {
    const vals = new Set(); let used = 0;
    for (const t of tasks) { if (!t || t.deletedAt || !t.cf || !Object.prototype.hasOwnProperty.call(t.cf, f.id)) continue; const v = t.cf[f.id]; if (!has(v)) continue; used++; (Array.isArray(v) ? v : [v]).forEach(x => vals.add(typeof x === "object" ? JSON.stringify(x) : String(x))); }
    return { id: f.id, name: f.name, type: f.type, scope: f.scope, used, values: vals.size };
  });
  const orphan = new Map();
  for (const t of tasks) { if (!t || t.deletedAt || !t.cf || typeof t.cf !== "object") continue; for (const k of Object.keys(t.cf)) if (!known.has(k) && has(t.cf[k])) orphan.set(k, (orphan.get(k) || 0) + 1); }
  return { props, orphans: [...orphan.keys()].sort().map(k => ({ key: k, tasks: orphan.get(k) })) };
}

return { splitByDay, addInterval, stats, udaUsage };
})());
