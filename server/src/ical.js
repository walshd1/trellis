"use strict";
/**
 * Small iCalendar (RFC 5545) toolkit for the CalDAV endpoint: parse a VCALENDAR into components,
 * write content lines with escaping and 75-octet folding, and convert DATE / DATE-TIME values to
 * Trellis wall-clock strings ("YYYY-MM-DD" or "YYYY-MM-DDTHH:MM") and back.
 * Trellis stores no time zone, so outgoing times are floating; incoming UTC or TZID times are
 * converted to the server's local zone (TZ).
 */

const pad = n => String(n).padStart(2, "0");

function escText(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
function unescText(s) { return String(s).replace(/\\([\\;,nN])/g, (m, c) => (c === "n" || c === "N" ? "\n" : c)); }

/** Fold a content line at 75 octets (continuation lines start with one space). */
function fold(line) {
  if (Buffer.byteLength(line) <= 75) return line;
  const out = []; let cur = "", len = 0, limit = 75;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (len + n > limit) { out.push(cur); cur = ""; len = 0; limit = 74; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** Split one unfolded content line into {name, params, value}. Quoted parameter values may hold ':' and ';'. */
function parseLine(line) {
  let i = 0, inQ = false;
  for (; i < line.length; i++) { const c = line[i]; if (c === '"') inQ = !inQ; else if (c === ":" && !inQ) break; }
  if (i >= line.length) return null;
  const head = line.slice(0, i), value = line.slice(i + 1);
  const parts = []; let cur = ""; inQ = false;
  for (const c of head) { if (c === '"') { inQ = !inQ; cur += c; } else if (c === ";" && !inQ) { parts.push(cur); cur = ""; } else cur += c; }
  parts.push(cur);
  const params = {};
  for (const p of parts.slice(1)) { const j = p.indexOf("="); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/^"|"$/g, ""); }
  return { name: parts[0].toUpperCase(), params, value, raw: line };
}

/** Parse iCalendar text into a component tree: {name, props:[{name, params, value, raw}], children:[...]}. */
/* Input caps (wave 11; CalDAV PUT bodies are also size-limited): content lines, component nesting, components in all. */
const MAX_LINES = 50000, MAX_DEPTH = 12, MAX_COMPONENTS = 5000;
function parse(text) {
  const lines = String(text || "").replace(/^\uFEFF/, "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  if (lines.length > MAX_LINES) throw Object.assign(new Error(`the calendar data has more than ${MAX_LINES} lines`), { status: 413 });
  const root = { name: "ROOT", props: [], children: [] }; const stack = [root]; let comps = 0;
  for (const ln of lines) {
    if (!ln.trim()) continue;
    const p = parseLine(ln); if (!p) continue;
    if (p.name === "BEGIN") {
      if (stack.length > MAX_DEPTH || ++comps > MAX_COMPONENTS) throw Object.assign(new Error("the calendar data is nested too deeply or has too many components"), { status: 413 });
      const c = { name: p.value.trim().toUpperCase(), props: [], children: [] }; stack[stack.length - 1].children.push(c); stack.push(c); continue;
    }
    if (p.name === "END") { if (stack.length > 1) stack.pop(); continue; }
    stack[stack.length - 1].props.push(p);
  }
  return root;
}
const find = (comp, name) => { if (!comp) return null; if (comp.name === name) return comp; for (const c of comp.children) { const r = find(c, name); if (r) return r; } return null; };
const prop = (comp, name) => comp.props.find(p => p.name === name) || null;
const props = (comp, name) => comp.props.filter(p => p.name === name);

/* ---------- time zones ---------- */
/** Offset (ms) of `zone` at the UTC instant `ms`: local wall clock − UTC. */
function zoneOffset(zone, ms) {
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const o = {}; for (const x of f.formatToParts(new Date(ms))) o[x.type] = x.value;
    return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute, +o.second) - Math.floor(ms / 1000) * 1000;
  } catch { return null; }
}
/** Date.UTC that takes years 0-99 as written (Date.UTC reads them as 1900-1999). */
function utcMs(y, mo, d, h = 0, mi = 0, s = 0) { const t = new Date(0); t.setUTCFullYear(y, mo - 1, d); t.setUTCHours(h, mi, s, 0); return t.getTime(); }
/** Whether date and time fields name a real wall-clock moment (month 1-12, a day of that month, 00:00:00-23:59:60). */
const realFields = (y, mo, d, h = 0, mi = 0, s = 0) => mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(utcMs(y, mo + 1, 0)).getUTCDate() && h <= 23 && mi <= 59 && s <= 60;
/** Whether s is a Trellis wall-clock string "YYYY-MM-DD[THH:MM]" naming a real date and time. */
const realWhen = s => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(s)); return !!m && realFields(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0)); };
/** UTC instant of a wall-clock time in `zone` (two passes handle DST edges). */
function zonedToUtc(y, mo, d, h, mi, zone) {
  const guess = utcMs(y, mo, d, h, mi);
  const o1 = zoneOffset(zone, guess); if (o1 === null) return null;
  const o2 = zoneOffset(zone, guess - o1);
  return guess - (o2 === null ? o1 : o2);
}
const localStr = dt => `${String(dt.getFullYear()).padStart(4, "0")}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;

/** DATE / DATE-TIME property → Trellis wall-clock string (null when unreadable). A date or time that does not exist
 * ("20260231", "T250000", month 13) is unreadable too: it once came through as "2026-02-31" (fuzz target ical); a year
 * under 100 is no longer read as 19xx. */
function toTrellis(p) {
  if (!p) return null;
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(p.value || "").trim());
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  const dateOnly = !m[4] || p.params.VALUE === "DATE"; // a VALUE=DATE value ignores any time part
  if (!realFields(+m[1], +m[2], +m[3], ...(dateOnly ? [] : [+m[4], +m[5], +(m[6] || 0)]))) return null;
  if (dateOnly) return date;
  if (m[7]) return localStr(new Date(utcMs(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0))));
  const tz = p.params.TZID;
  if (tz) { const ms = zonedToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], tz.replace(/^\//, "")); if (ms !== null) return localStr(new Date(ms)); }
  return `${date}T${m[4]}:${m[5]}`;
}
/** Trellis date string → a property line value: {params, value}. Date-only → VALUE=DATE; timed → floating local time. */
function fromTrellis(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(s)) return null;
  if (s.length === 10) return { params: ";VALUE=DATE", value: s.replace(/-/g, "") };
  return { params: "", value: s.slice(0, 10).replace(/-/g, "") + "T" + s.slice(11, 13) + s.slice(14, 16) + "00" };
}
const utcStamp = ms => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
function parseUtc(v) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/.exec(String(v || "").trim());
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}
/** ISO 8601 duration ("-PT15M", "P1D") → minutes (negative = before). */
function durationMin(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v || "").trim());
  if (!m) return null;
  const n = (+(m[2] || 0)) * 10080 + (+(m[3] || 0)) * 1440 + (+(m[4] || 0)) * 60 + (+(m[5] || 0)) + Math.round((+(m[6] || 0)) / 60);
  return m[1] === "-" ? -n : n;
}
function minToDuration(min) {
  const neg = min < 0; let n = Math.abs(Math.round(min));
  if (n === 0) return "PT0S";
  const d = Math.floor(n / 1440); n %= 1440; const h = Math.floor(n / 60), mi = n % 60;
  return `${neg ? "-" : ""}P${d ? d + "D" : ""}${h || mi ? "T" + (h ? h + "H" : "") + (mi ? mi + "M" : "") : ""}`;
}

module.exports = { realWhen, localStr, MAX_LINES, MAX_DEPTH, MAX_COMPONENTS, escText, unescText, fold, parse, parseLine, find, prop, props, toTrellis, fromTrellis, utcStamp, parseUtc, durationMin, minToDuration, zonedToUtc, zoneOffset, pad };
