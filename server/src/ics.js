"use strict";
/**
 * Read-only iCalendar feed. Mirrors what the Trellis Calendar view shows:
 *  - a timed `start` becomes an event at that time, lasting `estimate` minutes (30 by default);
 *  - a `due` date becomes an all-day event on its day (a timed due is shown on its day);
 *  - a task scheduled and due on the same day appears once (the timed start);
 *  - excluded: done, archived, reference, cancelled, deleted tasks, and tasks in a project
 *    that is deleted or not "active".
 * Events carry the title only. Times are floating local wall-clock (Trellis stores no zone),
 * so a calendar app shows them at the same clock time the task was written with.
 */

const pad = n => String(n).padStart(2, "0");
function esc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
/** Fold content lines at 75 octets (RFC 5545 §3.1). */
function fold(line) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = "", len = 0, limit = 75;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (len + n > limit) { out.push(cur); cur = ""; len = 0; limit = 74; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}
const icsDate = s => s.slice(0, 10).replace(/-/g, "");
const icsLocal = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
function parseLocal(s) {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (s.length > 10) { const [h, mi] = s.slice(11, 16).split(":").map(Number); dt.setHours(h, mi, 0, 0); }
  return dt;
}
const utcStamp = ms => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const VALID = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

function feedTasks(snapshot) {
  const projects = snapshot.projects || {};
  return Object.values(snapshot.tasks || {}).filter(t => {
    if (!t || t.deletedAt || t.cancelled) return false;
    if (["done", "archived", "reference"].includes(t.status)) return false;
    if (t.projectId) { const p = projects[t.projectId]; if (!p || p.deletedAt || (p.status && p.status !== "active")) return false; }
    return true;
  });
}

function buildIcs(snapshot, { now = Date.now(), calName = "Trellis" } = {}) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Trellis//Trellis Sync Server//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(calName)}`, "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H"];
  const stamp = utcStamp(now);
  const tasks = feedTasks(snapshot).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  for (const t of tasks) {
    const title = esc((t.title || "Untitled task").slice(0, 500));
    const timedStart = typeof t.start === "string" && VALID.test(t.start) && t.start.length > 10;
    if (timedStart) {
      const st = parseLocal(t.start);
      const mins = typeof t.estimate === "number" && t.estimate > 0 ? Math.round(t.estimate) : 30;
      const end = new Date(st.getTime() + mins * 60000);
      lines.push("BEGIN:VEVENT", `UID:${t.id}-start@trellis-sync`, `DTSTAMP:${stamp}`, `DTSTART:${icsLocal(st)}`, `DTEND:${icsLocal(end)}`, `SUMMARY:${title}`, "TRANSP:OPAQUE", "END:VEVENT");
    }
    if (typeof t.due === "string" && VALID.test(t.due) && !(timedStart && t.due.slice(0, 10) === t.start.slice(0, 10))) {
      const d = parseLocal(t.due.slice(0, 10));
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      lines.push("BEGIN:VEVENT", `UID:${t.id}-due@trellis-sync`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${icsDate(t.due)}`, `DTEND;VALUE=DATE:${icsLocal(next).slice(0, 8)}`, `SUMMARY:${title}`, "TRANSP:TRANSPARENT", "END:VEVENT");
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

module.exports = { buildIcs, feedTasks };
