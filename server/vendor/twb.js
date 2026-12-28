/* Vendored from the Trellis app (lib/twb.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/twb.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
(api => { if (typeof module === "object" && module) module.exports = api; else globalThis.TwbLib = api; })((() => {
"use strict";
const TP = typeof TwPrio !== "undefined" ? TwPrio : typeof require === "function" ? require("./tw-prio.js") : undefined;
const DAY = 86400000;
const pad = ( n) => String(n).padStart(2, "0");
const ymd = ( d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = ( s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };

function impliedDefaults(q) {
  const out = { tags: ([]), contexts: ([]), project: (null), priority: (null), props: ({}) };
  const s = String(q || "").trim(); if (!s) return out;
  const masked = s.replace(/"[^"]*"/g, '""');
  if (/\|\||(^|\s)(or|OR)(\s|$)|\||\bxor\b/.test(masked)) return out;
  const toks = s.match(/(?:[^\s"()]+(?:"[^"]*")?|"[^"]*")+/g) || [];
  const unq = ( v) => v.replace(/^"(.*)"$/, "$1").trim();
  for (const raw of toks) {
    if (/^(?:&&|&|and|AND)$/.test(raw) || /^[-!]/.test(raw) || /^not$/i.test(raw)) continue;
    let m;
    if ((m = /^[+#]([\p{L}\p{N}_./-]+)$/u.exec(raw))) { if (!out.tags.includes(m[1])) out.tags.push(m[1]); continue; }
    if ((m = /^@([\p{L}\p{N}_./-]+)$/u.exec(raw))) { if (!out.contexts.includes(m[1])) out.contexts.push(m[1]); continue; }
    if ((m = /^([\p{L}_][\p{L}\p{N}_-]*):(.+)$/u.exec(raw))) {
      const k = m[1].toLowerCase(), v = unq(m[2]); if (!v) continue;
      if (k === "project" || k === "pro" || k === "proj") out.project = v;
      else if (k === "tag" || k === "tags" || k === "label" || k === "labels") { if (!out.tags.includes(v)) out.tags.push(v); }
      else if (k === "context" || k === "ctx") { if (!out.contexts.includes(v)) out.contexts.push(v); }
      else if (k === "priority" || k === "pri") { const lv = TP.level(v); if (lv != null && lv > 0) out.priority = lv; }
      else if (!["status", "due", "start", "planned", "scheduled", "created", "updated", "id", "area", "energy", "search", "title", "description"].includes(k) && !/[<>=]/.test(v)) out.props[m[1]] = v;
    }
  }
  return out;
}

function periodKey(ms, period, weekStart = 1) {
  const d = new Date(ms);
  if (period === "year") return String(d.getFullYear());
  if (period === "month") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  if (period === "week") { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() - weekStart + 7) % 7)); return ymd(x); }
  return ymd(d);
}
const periodStart = (key, period) => (period === "year" ? new Date(+key, 0, 1) : parse(key)).getTime();
function nextPeriod(key, period) {
  const d = period === "year" ? new Date(+key, 0, 1) : parse(key);
  if (period === "year") return String(d.getFullYear() + 1);
  if (period === "month") { d.setMonth(d.getMonth() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
  d.setDate(d.getDate() + (period === "week" ? 7 : 1)); return ymd(d);
}
function periods( from, to, period, weekStart, max = 400) {
  const DAYS = { year: 366, month: 31, week: 7 }; from = Math.max(from, to - (( (DAYS))[period] || 1) * 86400000 * (max + 1));
  const out = []; let k = periodKey(from, period, weekStart); const last = periodKey(to, period, weekStart);
  for (let i = 0; i < 5000 && k <= last; i++) { out.push(k); k = nextPeriod(k, period); }
  return out.slice(-max);
}

function history(items, period, o = {}) {
  const ws = o.weekStart == null ? 1 : o.weekStart, now = o.now || Date.now();
  const times = ([]); items.forEach(t => [t.created, t.completed, t.deleted].forEach(x => { if (x) times.push(x); }));
  if (!times.length) return [];
  const keys = periods(Math.min(...times), Math.max(now, ...times), period, ws, o.max || 400);
 const by = {};
  keys.forEach(k => { by[k] = { key: k, added: 0, completed: 0, deleted: 0, net: 0 }; });
  const bump = ( ms, f) => { if (!ms) return; const r = by[periodKey(ms, period, ws)]; if (r) r[f]++; };
  items.forEach(t => { bump(t.created, "added"); bump(t.completed, "completed"); bump(t.deleted, "deleted"); });
  return keys.map(k => { const r = by[k]; r.net = r.added - r.completed - r.deleted; return r; });
}
function burndown(items, period, o = {}) {
  const ws = o.weekStart == null ? 1 : o.weekStart, now = o.now || Date.now();
  const created = items.map(t => t.created || 0).filter(Boolean); if (!created.length) return [];
  const keys = periods(o.from || Math.min(...created), now, period, ws, o.max || 400);
  return keys.map((k, i) => {
    const end = i === keys.length - 1 ? now : periodStart(keys[i + 1], period) - 1;
    let pending = 0, started = 0, done = 0;
    items.forEach(t => {
      if (!t.created || t.created > end) return; if (t.deleted && t.deleted <= end && !(t.completed && t.completed <= end)) return;
      if (t.completed && t.completed <= end) done++; else if (t.started && t.started <= end) started++; else pending++;
    });
    return { key: k, pending, started, done };
  });
}

const blank = ( v) => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "number" && isNaN(v));
function sortBy(keys, get) {
  return (a, b) => {
    for (const k of keys || []) {
      const x = get(a, k.key), y = get(b, k.key);
      if (blank(x) || blank(y)) { if (blank(x) !== blank(y)) return blank(x) ? 1 : -1; continue; }
      const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      if (r) return k.dir === "desc" ? -r : r;
    }
    return 0;
  };
}
const span = mins => { const a = Math.abs(mins); const d = Math.floor(a / 1440), h = Math.floor((a % 1440) / 60), m = Math.round(a % 60); return d ? `${d}d${h ? " " + h + "h" : ""}` : h ? `${h}h${m ? " " + m + "m" : ""}` : `${m}m`; };
function fmtDateCol(v, fmt, now) {
  if (v == null || v === "") return "";
  const ms = typeof v === "number" ? v : (() => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : NaN; })();
  if (isNaN(ms)) return String(v);
  if (fmt === "iso") return typeof v === "string" ? v.slice(0, 16).replace("T", " ") : ymd(new Date(ms));
  const timed = typeof v === "number" || String(v).length > 10;
  if (fmt === "countdown") { const mins = Math.round((ms - now) / 60000); return (mins < 0 ? "-" : "") + span(mins); }
  const days = Math.round((parse(ymd(new Date(ms))).getTime() - parse(ymd(new Date(now))).getTime()) / DAY);
  if (!days) { if (!timed) return "today"; const mins = Math.round((ms - now) / 60000); return mins >= 0 ? "in " + span(mins) : span(mins) + " ago"; }
  return days > 0 ? `in ${days}d` : `${-days}d ago`;
}
function fmtDescCol(title, fmt, n = 0, max = 30) {
  const s = String(title || "");
  if (fmt === "truncated") return s.length > max ? s.slice(0, Math.max(1, max - 1)) + "…" : s;
  if (fmt === "count") return n ? `${s} [${n}]` : s;
  return s;
}
function fmtProjectCol(path, fmt) {
  const p = (path || []).filter(Boolean); if (!p.length) return "";
  if (fmt === "parent") return p[0];
  if (fmt === "indented") return "  ".repeat(p.length - 1) + p[p.length - 1];
  return p.join(" / ");
}

function pickColors(rules, matches, merge) {
  let fg = null, bg = null; const ids = [];
  for (const r of rules || []) {
    if (r.on === false || !(r.fg || r.bg)) continue;
    let hit = false; try { hit = !!matches(r); } catch (e) { hit = false; }
    if (!hit) continue;
    ids.push(r.id);
    if (!merge) return { fg: r.fg || null, bg: r.bg || null, ids };
    if (!fg && r.fg) fg = r.fg; if (!bg && r.bg) bg = r.bg;
    if (fg && bg) break;
  }
  return { fg, bg, ids };
}
function rgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || "").trim()); if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
const lum = c => { const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function contrast(a, b) { const x = rgb(a), y = rgb(b); if (!x || !y) return 1; const [l1, l2] = [lum(x), lum(y)].sort((p, q) => q - p); return (l1 + 0.05) / (l2 + 0.05); }
function readableOn(bg, fg) {
  if (fg && contrast(fg, bg) >= 4.5) return fg;
  return contrast("#1d1d1b", bg) >= contrast("#ffffff", bg) ? "#1d1d1b" : "#ffffff";
}
function mix(c, base, amt) { const x = rgb(c), y = rgb(base); if (!x || !y) return c; return "#" + x.map((v, i) => Math.round(v * amt + y[i] * (1 - amt)).toString(16).padStart(2, "0")).join(""); }


return { impliedDefaults, periodKey, periodStart, nextPeriod, periods, history, burndown, sortBy, fmtDateCol, fmtDescCol, fmtProjectCol, pickColors, contrast, readableOn, mix, rgb };
})());
