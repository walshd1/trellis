// Generated from app/src/lib/ics-expand.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
(api => { if (typeof module === "object" && module) module.exports = api; globalThis.TrellisIcsExpand = api; })((() => {
"use strict";
const MAX_INSTANCES = 5000, MAX_STEPS = 20000;
const p2 = n => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
const msU = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), s.length > 10 ? +s.slice(11, 13) : 0, s.length > 10 ? +s.slice(14, 16) : 0);
const dayU = ms => { const d = new Date(ms); return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
const wallU = ms => { const d = new Date(ms); return dayU(ms) + `T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
const addDays = (s, n) => dayU(msU(s.slice(0, 10)) + n * 864e5);
const dow = s => new Date(msU(s.slice(0, 10))).getUTCDay();
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const daysBetween = (a, b) => Math.round((msU(b.slice(0, 10)) - msU(a.slice(0, 10))) / 864e5);

function parseTime(v, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(String(v || "").trim()); if (!m) return null;
  if (+m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate() || (m[4] && (+m[4] > 23 || +m[5] > 59 || +(m[6] || 0) > 60))) return null;
  if (!m[4] || (params && String(params.VALUE || "").toUpperCase() === "DATE")) return `${m[1]}-${m[2]}-${m[3]}`;
  if (m[7]) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()) + `T${p2(d.getHours())}:${p2(d.getMinutes())}`; }
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
}

const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const FREQS = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
const UNSUPPORTED = ["BYHOUR", "BYMINUTE", "BYSECOND", "BYWEEKNO", "BYYEARDAY"];
const ints = (v, lo, hi) => { const out = []; for (const x of String(v).split(",")) { if (!/^[+-]?\d{1,3}$/.test(x.trim())) return null; const n = +x; if (n < lo || n > hi || n === 0) return null; out.push(n); } return out; };
function parseRule(text) {
  if (text && typeof text === "object") text = Object.keys(text).map(k => k + "=" + text[k]).join(";");
  const kv = {};
  for (const part of String(text || "").split(";")) { if (!part.trim()) continue; const i = part.indexOf("="); if (i < 1) return null; kv[part.slice(0, i).trim().toUpperCase()] = part.slice(i + 1).trim(); }
  if (!FREQS.includes(String(kv.FREQ || "").toUpperCase()) || UNSUPPORTED.some(k => k in kv)) return null;
  const r = { freq: kv.FREQ.toUpperCase(), interval: 1, count: 0, until: null, byday: null, bymonthday: null, bymonth: null, bysetpos: null, wkst: 1 };
  if (kv.INTERVAL != null) { if (!/^\d{1,4}$/.test(kv.INTERVAL) || +kv.INTERVAL < 1) return null; r.interval = +kv.INTERVAL; }
  if (kv.COUNT != null) { if (!/^\d{1,7}$/.test(kv.COUNT) || +kv.COUNT < 1) return null; r.count = +kv.COUNT; }
  if (kv.UNTIL != null && !(r.until = parseTime(kv.UNTIL, {}))) return null;
  if (kv.BYDAY != null) {
    r.byday = [];
    for (const x of kv.BYDAY.split(",")) { const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(x.trim()); if (!m || Math.abs(+(m[1] || 0)) > 53) return null; r.byday.push({ n: +(m[1] || 0), wd: WD[m[2].toUpperCase()] }); }
    if (r.byday.some(b => b.n) && r.freq !== "MONTHLY" && r.freq !== "YEARLY") return null;
  }
  if (kv.BYMONTHDAY != null && !(r.bymonthday = ints(kv.BYMONTHDAY, -31, 31))) return null;
  if (kv.BYMONTH != null && !(r.bymonth = ints(kv.BYMONTH, 1, 12))) return null;
  if (kv.BYSETPOS != null && !(r.bysetpos = ints(kv.BYSETPOS, -366, 366))) return null;
  if (kv.WKST != null) { const w = kv.WKST.toUpperCase(); if (!(w in WD)) return null; r.wkst = WD[w]; }
  return r;
}

const unesc = s => String(s).replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
function parse(text) {
  const lines = String(text || "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out = ([]), overrides = ({}), warnings = ([]); let cur = (null), depth = 0, calColor = (null);
  const done = ev => {
    if (!ev.start) return;
    if (ev.rrule && !parseRule(ev.rrule)) { ev.badRule = true; warnings.push("rrule"); }
    if (ev.recurrenceId) (overrides[ev.uid || ""] = overrides[ev.uid || ""] || []).push(ev);
    else if (!/CANCELLED/i.test(ev.status || "")) out.push(ev);
  };
  for (const ln of lines) {
    const b = /^(BEGIN|END):([A-Z-]+)/i.exec(ln);
    if (b) {
      const begin = b[1].toUpperCase() === "BEGIN", kind = b[2].toUpperCase();
      if (kind === "VEVENT" && begin && !cur) { cur = { exdates: [], rdates: [] }; depth = 0; }
      else if (kind === "VEVENT" && !begin && cur && !depth) { done(cur); cur = null; }
      else if (cur) depth = Math.max(0, depth + (begin ? 1 : -1));
      continue;
    }
    if (!cur) { const cm = /^(?:X-APPLE-CALENDAR-COLOR|COLOR)(?:;[^:]*)?:\s*(#[0-9a-f]{6})/i.exec(ln); if (cm) calColor = cm[1]; continue; }
    if (depth) continue;
    const i = ln.indexOf(":"); if (i < 0) continue;
    const [name, ...ps] = ln.slice(0, i).split(";"); const val = ln.slice(i + 1); const params = ({});
    ps.forEach(p => { const j = p.indexOf("="); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1); });
    switch (name.toUpperCase()) {
      case "UID": cur.uid = val; break;
      case "SUMMARY": cur.title = unesc(val); break;
      case "DTSTART": cur.start = parseTime(val, params); break;
      case "DTEND": cur.end = parseTime(val, params); break;
      case "DURATION": { const d = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(val); if (d) { const n = (+(d[1] || 0)) * 10080 + (+(d[2] || 0)) * 1440 + (+(d[3] || 0)) * 60 + (+(d[4] || 0)); if (n <= 5270400) cur.durMin = n; } break; }
      case "RRULE": cur.rrule = val.trim(); break;
      case "RECURRENCE-ID": cur.recurrenceId = parseTime(val, params); break;
      case "EXDATE": val.split(",").forEach(v => { const t = parseTime(v, params); if (t) cur.exdates.push(t); }); break;
      case "RDATE": val.split(",").forEach(v => { const t = parseTime(v.split("/")[0], params); if (t) cur.rdates.push(t); }); break;
      case "STATUS": cur.status = val; break;
      case "CATEGORIES": cur.categories = (cur.categories || []).concat(val.split(/(?<!\\),/).map(x => unesc(x).trim()).filter(Boolean)); break;
      case "COLOR": case "X-FOSSIFY-COLOR": if (/^#[0-9a-f]{6}/i.test(val.trim())) cur.color = val.trim().slice(0, 7); break;
      case "LOCATION": cur.location = unesc(val); break;
      case "DESCRIPTION": cur.description = unesc(val).slice(0, 4000); break;
    }
  }
  if (calColor) { out.forEach(( e) => { e.feedColor = calColor; }); Object.values(overrides).forEach(l => l.forEach(e => { e.feedColor = calColor; })); }
  out.overrides = overrides; out.warnings = warnings;
  return out;
}

function pick(days, r) {
  let out = days;
  if (r.byday) {
    const byWd = ({}); days.forEach(( d) => { (byWd[dow(d)] = byWd[dow(d)] || []).push(d); });
    const hit = new Set();
    r.byday.forEach(( b) => { const l = byWd[b.wd] || []; if (!b.n) l.forEach(d => hit.add(d)); else { const d = b.n > 0 ? l[b.n - 1] : l[l.length + b.n]; if (d) hit.add(d); } });
    out = out.filter(( d) => hit.has(d));
  }
  if (r.bymonthday) out = out.filter(d => { const y = +d.slice(0, 4), m = +d.slice(5, 7), n = +d.slice(8, 10), len = dim(y, m); return r.bymonthday.some(( x) => (x > 0 ? x : len + 1 + x) === n); });
  return out;
}
const monthDays = (y, m) => Array.from({ length: dim(y, m) }, (_, i) => ymd(y, m, i + 1));
function period(r, s0, k) {
  const y0 = +s0.slice(0, 4), m0 = +s0.slice(5, 7); let c = ([]);
  if (r.freq === "DAILY") c = [addDays(s0, k * r.interval)];
  else if (r.freq === "WEEKLY") { const ws = addDays(s0, -((dow(s0) - r.wkst + 7) % 7) + 7 * k * r.interval); for (let i = 0; i < 7; i++) c.push(addDays(ws, i)); }
  else if (r.freq === "MONTHLY") { const t = (y0 * 12 + m0 - 1) + k * r.interval; c = monthDays(Math.floor(t / 12), (t % 12) + 1); }
  else { const y = y0 + k * r.interval; if (r.bymonth) { r.bymonth.slice().sort(( a, b) => a - b).forEach(( m) => { c = c.concat(pick(monthDays(y, m), r)); }); c = c.filter((d, i, a) => a.indexOf(d) === i); return setpos(r, c); } for (let m = 1; m <= 12; m++) c = c.concat(monthDays(y, m)); }
  if (r.bymonth) c = c.filter(d => r.bymonth.includes(+d.slice(5, 7)));
  if (r.freq === "DAILY" || r.freq === "WEEKLY") { if (r.byday) c = c.filter(d => r.byday.some(( b) => b.wd === dow(d))); if (r.bymonthday) c = pick(c, { bymonthday: r.bymonthday }); }
  else c = pick(c, r);
  return setpos(r, c);
}
function setpos(r, c) {
  if (!r.bysetpos) return c;
  const keep = new Set(); r.bysetpos.forEach(( p) => { const d = p > 0 ? c[p - 1] : c[c.length + p]; if (d) keep.add(d); });
  return c.filter(( d) => keep.has(d));
}
function withDefaults(r, s0) {
  r = Object.assign({}, r); const bare = !r.byday && !r.bymonthday;
  if (r.freq === "WEEKLY" && !r.byday) r.byday = [{ n: 0, wd: dow(s0) }];
  if ((r.freq === "MONTHLY" || r.freq === "YEARLY") && bare) r.bymonthday = [+s0.slice(8, 10)];
  if (r.freq === "YEARLY" && bare && !r.bymonth) r.bymonth = [+s0.slice(5, 7)];
  return r;
}
function periodsTo(r, s0, d) {
  if (r.freq === "DAILY") return daysBetween(s0, d);
  if (r.freq === "WEEKLY") return Math.floor(daysBetween(addDays(s0, -((dow(s0) - r.wkst + 7) % 7)), d) / 7);
  const months = (+d.slice(0, 4) - +s0.slice(0, 4)) * 12 + (+d.slice(5, 7) - +s0.slice(5, 7));
  return r.freq === "MONTHLY" ? months : Math.floor(months / 12);
}

function overlaps(st, en, allDay, lo, hi) {
  const d0 = st.slice(0, 10); if (d0 > hi) return false;
  let last = en.slice(0, 10);
  if (allDay || (en.length > 10 && en.slice(11) === "00:00" && en > st)) last = addDays(last, -1);
  return (last < d0 ? d0 : last) >= lo;
}
function durationOf(ev) {
  const allDay = ev.start.length === 10;
  if (ev.end) { const m = Math.round((msU(ev.end) - msU(ev.start)) / 60000); if (m > 0) return m; }
  if (ev.durMin != null && ev.durMin > 0) return ev.durMin;
  return allDay ? 1440 : 60;
}
const endOf = (st, min) => (st.length === 10 ? dayU(msU(st) + Math.max(1, Math.round(min / 1440)) * 864e5) : wallU(msU(st) + min * 60000));

function expand(evs, lo, hi, source, feedIdArg, overridesArg) {
  const out = ([]); const ovAll = overridesArg || (evs && evs.overrides) || {}; const seenUid = new Set();
  const shape = (ev, st, min, base) => {
    const b = base || ev; const en = endOf(st, min); const allDay = st.length === 10;
    return { id: (ev.uid || b.uid || ev.title || b.title) + "@" + st, title: ev.title || b.title || "(no title)", start: st, end: en, allDay, source, feedId: feedIdArg || null,
      categories: ev.categories || b.categories || null, color: ev.color || b.color || null, catColor: (ev.categories || b.categories) && (ev.color || b.color) ? ev.color || b.color : null,
      feedColor: ev.feedColor || b.feedColor || null, location: ev.location || b.location || "", description: ev.description || b.description || "" };
  };
  const push = (o, lo2, hi2) => { if (overlaps(o.start, o.end, o.allDay, lo2, hi2)) { out.push(o); return true; } return false; };
  (evs || []).forEach(( ev) => {
    if (!ev || !ev.start) return;
    const uid = ev.uid || ""; seenUid.add(uid);
    const ovs = (ovAll[uid] || []).filter(( o) => o.recurrenceId); const ovBy = new Map(ovs.map(( o) => [o.recurrenceId, o])); const used = new Set();
    const allDay = ev.start.length === 10; const s0 = ev.start.slice(0, 10); const tp = ev.start.slice(10); const dur = durationOf(ev);
    const ex = new Set(ev.exdates || []);
    let shown = 0;
    const instance = d => {
      const st = allDay ? d : d + tp;
      const ov = ovBy.get(st) || ovBy.get(d) || (allDay ? ovs.find(( o) => o.recurrenceId.slice(0, 10) === d) : null);
      if (ov) { used.add(ov.recurrenceId); if (/CANCELLED/i.test(ov.status || "")) return; const s = ov.start || st; if (push(shape(ov, s, ov.end || ov.durMin ? durationOf(Object.assign({}, ov, { start: s })) : dur, ev), lo, hi)) shown++; return; }
      if (ex.has(st) || ex.has(d)) return;
      if (push(shape(ev, st, dur), lo, hi)) shown++;
    };
    const rule = ev.rrule && !ev.badRule ? parseRule(ev.rrule) : null;
    const starts = new Set([s0]);
    if (rule) {
      const r = withDefaults(rule, s0);
      const lastOv = ovs.reduce(( m, o) => (o.recurrenceId.slice(0, 10) > m ? o.recurrenceId.slice(0, 10) : m), "");
      const end = lastOv > hi ? lastOv : hi;
      const untilDay = r.until ? r.until.slice(0, 10) : null;
      const beyondUntil = d => r.until && (r.until.length === 10 || allDay ? d > untilDay : d + tp > r.until);
      const spanDays = Math.ceil(dur / 1440) + 1;
      let k = 0, n = 1, steps = 0;
      if (!r.count) k = Math.max(0, Math.floor(periodsTo(r, s0, addDays(lo, -spanDays)) / r.interval) - 1);
      outer: for (; steps < MAX_STEPS; k++) {
        steps++;
        const c = period(r, s0, k);
        if (!c.length) { if (period0Past(r, s0, k, end)) break; continue; }
        if (c[0] > end) break;
        for (const d of c) {
          steps++;
          if (d <= s0) continue;
          if (d > end || beyondUntil(d)) break outer;
          if (r.count && ++n > r.count) break outer;
          starts.add(d);
          if (starts.size > MAX_INSTANCES * 4 || steps >= MAX_STEPS) break outer;
        }
      }
    }
    (ev.rdates || []).forEach(( t) => { const d = t.slice(0, 10); if (!starts.has(d)) starts.add(allDay || t.length === 10 ? d : "R" + t); });
    for (const s of [...starts].sort((a, b) => a.replace(/^R/, "").localeCompare(b.replace(/^R/, "")))) {
      if (shown >= MAX_INSTANCES) break;
      if (s[0] === "R") { const t = s.slice(1); if (ex.has(t)) continue; const ov = ovBy.get(t); if (ov) { used.add(t); if (!/CANCELLED/i.test(ov.status || "")) { if (push(shape(ov, ov.start || t, ov.end || ov.durMin ? durationOf(ov) : dur, ev), lo, hi)) shown++; } continue; } if (push(shape(ev, t, dur), lo, hi)) shown++; continue; }
      instance(s);
    }
    ovs.forEach(( o) => { if (!used.has(o.recurrenceId) && !/CANCELLED/i.test(o.status || "")) push(shape(o, o.start || o.recurrenceId, durationOf(Object.assign({}, o, { start: o.start || o.recurrenceId })), ev), lo, hi); });
  });
  Object.keys(ovAll).forEach(uid => { if (seenUid.has(uid)) return; (ovAll[uid] || []).forEach(( o) => { if (o.start && !/CANCELLED/i.test(o.status || "")) push(shape(o, o.start, durationOf(o)), lo, hi); }); });
  return out;
}
function period0Past(r, s0, k, end) {
  const y0 = +s0.slice(0, 4), m0 = +s0.slice(5, 7);
  if (r.freq === "DAILY") return addDays(s0, k * r.interval) > end;
  if (r.freq === "WEEKLY") return addDays(s0, 7 * k * r.interval - 7) > end;
  if (r.freq === "MONTHLY") { const t = (y0 * 12 + m0 - 1) + k * r.interval; return ymd(Math.floor(t / 12), (t % 12) + 1, 1) > end; }
  return ymd(y0 + k * r.interval, 1, 1) > end;
}


return { parse, expand, parseTime, parseRule, MAX_INSTANCES, MAX_STEPS };
})());
