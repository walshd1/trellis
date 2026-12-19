/* Trellis calendar feeds: iCalendar parsing and recurrence expansion (wave 13 C, FULL-MINDWTR N2).
 * Pure (no DOM). Loaded on first use by js/calendar/subscriptions.js (calendar subscriptions), requireable from Node
 * (test/ics-recurrence.test.js) and vendorable by the sync server. Written from RFC 5545: 3.3.10 RECUR, 3.8.4.4 RECURRENCE-ID,
 * 3.8.5.1 EXDATE, 3.8.5.2 RDATE. Global TrellisIcsExpand / module.exports:
 *   parse(text) → the master events (array) with .overrides {uid: [override event]} and .warnings ["rrule", …]
 *   expand(events, lo, hi, source, feedId, overrides?) → instances overlapping lo…hi (day strings, inclusive), in the
 *     shape js/calendar/subscriptions.js has always returned ({id, title, start, end, allDay, source, feedId, categories, …})
 *   parseTime(value, params) → "YYYY-MM-DD" | "YYYY-MM-DDTHH:MM". UTC values move to this device's clock; TZID and
 *     floating values keep their wall-clock reading (a VTIMEZONE-aware conversion is a later item).
 *   parseRule(text) → rule object or null (unreadable / unsupported)
 * Rules: FREQ DAILY / WEEKLY / MONTHLY / YEARLY with INTERVAL, COUNT (counted from DTSTART, which is always the first
 * instance), UNTIL, BYDAY (weekday lists; ordinals such as 2TU / -1FR in MONTHLY and YEARLY, within the month when BYMONTH
 * is given), BYMONTHDAY (negative counts from the month's end), BYMONTH, BYSETPOS and WKST (Monday unless given).
 * EXDATE matches date and time for timed events (a date-only EXDATE removes that day). RDATE adds instances. A VEVENT
 * with the master's UID and a RECURRENCE-ID replaces the instance at that original start: moved, retitled, or removed
 * (STATUS:CANCELLED), wherever the original and the replacement fall relative to the window. Other FREQs, BYHOUR,
 * BYWEEKNO and malformed rules keep DTSTART only and add the warning "rrule". All-day DTEND is exclusive.
 * Bounds: at most 5,000 instances per event per call and 20,000 loop steps per event, so a hostile rule (no end, a
 * century wide) costs milliseconds. */
const MAX_INSTANCES = 5000, MAX_STEPS = 20000;
/** @param {number} n */
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const p2 = n => String(n).padStart(2, "0");
/** @param {number} y @param {number} m @param {number} d */
const ymd = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
/* Wall-clock arithmetic in UTC, so daylight-saving changes never shift a day or an hour. */
/** @param {string} s */
const msU = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), s.length > 10 ? +s.slice(11, 13) : 0, s.length > 10 ? +s.slice(14, 16) : 0);
/** @param {number} ms */
const dayU = ms => { const d = new Date(ms); return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
/** @param {number} ms */
const wallU = ms => { const d = new Date(ms); return dayU(ms) + `T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
/** @param {string} s @param {number} n */
const addDays = (s, n) => dayU(msU(s.slice(0, 10)) + n * 864e5);
/** @param {string} s */
const dow = s => new Date(msU(s.slice(0, 10))).getUTCDay();
/** @param {number} y @param {number} m */
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1–12
/** @param {string} a @param {string} b */
const daysBetween = (a, b) => Math.round((msU(b.slice(0, 10)) - msU(a.slice(0, 10))) / 864e5);

/** @param {any} v @param {Record<string, string>} [params] */
function parseTime(v, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(String(v || "").trim()); if (!m) return null;
  if (+m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate() || (m[4] && (+m[4] > 23 || +m[5] > 59 || +(m[6] || 0) > 60))) return null; // fuzzing: "T99:99" passed through
  if (!m[4] || (params && String(params.VALUE || "").toUpperCase() === "DATE")) return `${m[1]}-${m[2]}-${m[3]}`;
  if (m[7]) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()) + `T${p2(d.getHours())}:${p2(d.getMinutes())}`; }
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
}

/** @type {Record<string, number>} */
const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const FREQS = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
const UNSUPPORTED = ["BYHOUR", "BYMINUTE", "BYSECOND", "BYWEEKNO", "BYYEARDAY"];
/** @param {string} v @param {number} lo @param {number} hi */
const ints = (v, lo, hi) => { const out = []; for (const x of String(v).split(",")) { if (!/^[+-]?\d{1,3}$/.test(x.trim())) return null; const n = +x; if (n < lo || n > hi || n === 0) return null; out.push(n); } return out; };
/** @typedef {{freq: string, interval: number, count: number, until: string | null, byday: {n: number, wd: number}[] | null, bymonthday: number[] | null, bymonth: number[] | null, bysetpos: number[] | null, wkst: number}} Rule a parsed RRULE */
/** RRULE value (or the {FREQ: …} object older caches kept) → rule, or null when it can't be read. @param {any} text */
function parseRule(text) {
  if (text && typeof text === "object") text = Object.keys(text).map(k => k + "=" + text[k]).join(";");
  /** @type {Record<string, string>} */
  const kv = {};
  for (const part of String(text || "").split(";")) { if (!part.trim()) continue; const i = part.indexOf("="); if (i < 1) return null; kv[part.slice(0, i).trim().toUpperCase()] = part.slice(i + 1).trim(); }
  if (!FREQS.includes(String(kv.FREQ || "").toUpperCase()) || UNSUPPORTED.some(k => k in kv)) return null;
  /** @type {Rule} */
  const r = { freq: kv.FREQ.toUpperCase(), interval: 1, count: 0, until: null, byday: null, bymonthday: null, bymonth: null, bysetpos: null, wkst: 1 };
  if (kv.INTERVAL != null) { if (!/^\d{1,4}$/.test(kv.INTERVAL) || +kv.INTERVAL < 1) return null; r.interval = +kv.INTERVAL; }
  if (kv.COUNT != null) { if (!/^\d{1,7}$/.test(kv.COUNT) || +kv.COUNT < 1) return null; r.count = +kv.COUNT; }
  if (kv.UNTIL != null && !(r.until = parseTime(kv.UNTIL, {}))) return null;
  if (kv.BYDAY != null) {
    r.byday = [];
    for (const x of kv.BYDAY.split(",")) { const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(x.trim()); if (!m || Math.abs(+(m[1] || 0)) > 53) return null; r.byday.push({ n: +(m[1] || 0), wd: WD[m[2].toUpperCase()] }); }
    if (r.byday.some(b => b.n) && r.freq !== "MONTHLY" && r.freq !== "YEARLY") return null; // ordinals only make sense there
  }
  if (kv.BYMONTHDAY != null && !(r.bymonthday = ints(kv.BYMONTHDAY, -31, 31))) return null;
  if (kv.BYMONTH != null && !(r.bymonth = ints(kv.BYMONTH, 1, 12))) return null;
  if (kv.BYSETPOS != null && !(r.bysetpos = ints(kv.BYSETPOS, -366, 366))) return null;
  if (kv.WKST != null) { const w = kv.WKST.toUpperCase(); if (!(w in WD)) return null; r.wkst = WD[w]; }
  return r;
}

/* ------------------------------------------------------------------ parsing */
/** @param {string} s */
const unesc = s => String(s).replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
/** @param {any} text */
function parse(text) {
  const lines = String(text || "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out = /** @type {any[] & {overrides?: Record<string, any[]>, warnings?: string[]}} */ ([]), overrides = /** @type {Record<string, any[]>} */ ({}), warnings = /** @type {string[]} */ ([]); let cur = /** @type {any} */ (null), depth = 0, calColor = /** @type {string | null} */ (null);
  /** @param {any} ev */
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
      else if (cur) depth = Math.max(0, depth + (begin ? 1 : -1)); // VALARM and other parts inside an event
      continue;
    }
    if (!cur) { const cm = /^(?:X-APPLE-CALENDAR-COLOR|COLOR)(?:;[^:]*)?:\s*(#[0-9a-f]{6})/i.exec(ln); if (cm) calColor = cm[1]; continue; } // feed colour (js/integrations/sources.js)
    if (depth) continue;
    const i = ln.indexOf(":"); if (i < 0) continue;
    const [name, ...ps] = ln.slice(0, i).split(";"); const val = ln.slice(i + 1); const params = /** @type {Record<string, string>} */ ({});
    ps.forEach(p => { const j = p.indexOf("="); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1); });
    switch (name.toUpperCase()) {
      case "UID": cur.uid = val; break;
      case "SUMMARY": cur.title = unesc(val); break;
      case "DTSTART": cur.start = parseTime(val, params); break;
      case "DTEND": cur.end = parseTime(val, params); break;
      case "DURATION": { const d = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(val); if (d) { const n = (+(d[1] || 0)) * 10080 + (+(d[2] || 0)) * 1440 + (+(d[3] || 0)) * 60 + (+(d[4] || 0)); if (n <= 5270400) cur.durMin = n; } break; } // at most ten years (fuzzing: P9999999D ended in year 10007)
      case "RRULE": cur.rrule = val.trim(); break;
      case "RECURRENCE-ID": cur.recurrenceId = parseTime(val, params); break;
      case "EXDATE": val.split(",").forEach(v => { const t = parseTime(v, params); if (t) cur.exdates.push(t); }); break;
      case "RDATE": val.split(",").forEach(v => { const t = parseTime(v.split("/")[0], params); if (t) cur.rdates.push(t); }); break; // VALUE=PERIOD: its start
      case "STATUS": cur.status = val; break;
      case "CATEGORIES": cur.categories = (cur.categories || []).concat(val.split(/(?<!\\),/).map(x => unesc(x).trim()).filter(Boolean)); break;
      case "COLOR": case "X-FOSSIFY-COLOR": if (/^#[0-9a-f]{6}/i.test(val.trim())) cur.color = val.trim().slice(0, 7); break;
      case "LOCATION": cur.location = unesc(val); break;
      case "DESCRIPTION": cur.description = unesc(val).slice(0, 4000); break;
    }
  }
  if (calColor) { out.forEach((/** @type {any} */ e) => { e.feedColor = calColor; }); Object.values(overrides).forEach(l => l.forEach(e => { e.feedColor = calColor; })); }
  out.overrides = overrides; out.warnings = warnings;
  return out;
}

/* ------------------------------------------------------------------ expansion */
/** Days of a scope (one month, or a whole year) that match BYDAY (ordinals counted within the scope) and BYMONTHDAY. @param {string[]} days @param {any} r */
function pick(days, r) {
  let out = days;
  if (r.byday) {
    const byWd = /** @type {Record<number, string[]>} */ ({}); days.forEach((/** @type {string} */ d) => { (byWd[dow(d)] = byWd[dow(d)] || []).push(d); });
    const hit = new Set();
    r.byday.forEach((/** @type {{n: number, wd: number}} */ b) => { const l = byWd[b.wd] || []; if (!b.n) l.forEach(d => hit.add(d)); else { const d = b.n > 0 ? l[b.n - 1] : l[l.length + b.n]; if (d) hit.add(d); } });
    out = out.filter((/** @type {string} */ d) => hit.has(d));
  }
  if (r.bymonthday) out = out.filter(d => { const y = +d.slice(0, 4), m = +d.slice(5, 7), n = +d.slice(8, 10), len = dim(y, m); return r.bymonthday.some((/** @type {number} */ x) => (x > 0 ? x : len + 1 + x) === n); });
  return out;
}
/** @param {number} y @param {number} m */
const monthDays = (y, m) => Array.from({ length: dim(y, m) }, (_, i) => ymd(y, m, i + 1));
/** Candidate days of period k (k-th step of INTERVAL from DTSTART's period), sorted, BYSETPOS applied. @param {any} r @param {string} s0 @param {number} k */
function period(r, s0, k) {
  const y0 = +s0.slice(0, 4), m0 = +s0.slice(5, 7); let c = /** @type {string[]} */ ([]);
  if (r.freq === "DAILY") c = [addDays(s0, k * r.interval)];
  else if (r.freq === "WEEKLY") { const ws = addDays(s0, -((dow(s0) - r.wkst + 7) % 7) + 7 * k * r.interval); for (let i = 0; i < 7; i++) c.push(addDays(ws, i)); }
  else if (r.freq === "MONTHLY") { const t = (y0 * 12 + m0 - 1) + k * r.interval; c = monthDays(Math.floor(t / 12), (t % 12) + 1); }
  else { const y = y0 + k * r.interval; if (r.bymonth) { r.bymonth.slice().sort((/** @type {number} */ a, /** @type {number} */ b) => a - b).forEach((/** @type {number} */ m) => { c = c.concat(pick(monthDays(y, m), r)); }); c = c.filter((d, i, a) => a.indexOf(d) === i); return setpos(r, c); } for (let m = 1; m <= 12; m++) c = c.concat(monthDays(y, m)); }
  if (r.bymonth) c = c.filter(d => r.bymonth.includes(+d.slice(5, 7)));
  if (r.freq === "DAILY" || r.freq === "WEEKLY") { if (r.byday) c = c.filter(d => r.byday.some((/** @type {{n: number, wd: number}} */ b) => b.wd === dow(d))); if (r.bymonthday) c = pick(c, { bymonthday: r.bymonthday }); }
  else c = pick(c, r);
  return setpos(r, c);
}
/** @param {any} r @param {string[]} c */
function setpos(r, c) {
  if (!r.bysetpos) return c;
  const keep = new Set(); r.bysetpos.forEach((/** @type {number} */ p) => { const d = p > 0 ? c[p - 1] : c[c.length + p]; if (d) keep.add(d); });
  return c.filter((/** @type {string} */ d) => keep.has(d));
}
/** Rule with the RFC defaults filled in from DTSTART (no BYxxx → DTSTART's weekday / day / month). @param {any} r @param {string} s0 */
function withDefaults(r, s0) {
  r = Object.assign({}, r); const bare = !r.byday && !r.bymonthday;
  if (r.freq === "WEEKLY" && !r.byday) r.byday = [{ n: 0, wd: dow(s0) }];
  if ((r.freq === "MONTHLY" || r.freq === "YEARLY") && bare) r.bymonthday = [+s0.slice(8, 10)];
  if (r.freq === "YEARLY" && bare && !r.bymonth) r.bymonth = [+s0.slice(5, 7)];
  return r;
}
/** How many whole periods lie between DTSTART and day d (for jumping ahead when the rule has no COUNT). @param {any} r @param {string} s0 @param {string} d */
function periodsTo(r, s0, d) {
  if (r.freq === "DAILY") return daysBetween(s0, d);
  if (r.freq === "WEEKLY") return Math.floor(daysBetween(addDays(s0, -((dow(s0) - r.wkst + 7) % 7)), d) / 7);
  const months = (+d.slice(0, 4) - +s0.slice(0, 4)) * 12 + (+d.slice(5, 7) - +s0.slice(5, 7));
  return r.freq === "MONTHLY" ? months : Math.floor(months / 12);
}

/** @param {string} st @param {string} en @param {boolean} allDay @param {string} lo @param {string} hi */
function overlaps(st, en, allDay, lo, hi) {
  const d0 = st.slice(0, 10); if (d0 > hi) return false;
  let last = en.slice(0, 10);
  if (allDay || (en.length > 10 && en.slice(11) === "00:00" && en > st)) last = addDays(last, -1); // the end is exclusive
  return (last < d0 ? d0 : last) >= lo;
}
/** @param {any} ev */
function durationOf(ev) {
  const allDay = ev.start.length === 10;
  if (ev.end) { const m = Math.round((msU(ev.end) - msU(ev.start)) / 60000); if (m > 0) return m; }
  if (ev.durMin != null && ev.durMin > 0) return ev.durMin;
  return allDay ? 1440 : 60;
}
/** @param {string} st @param {number} min */
const endOf = (st, min) => (st.length === 10 ? dayU(msU(st) + Math.max(1, Math.round(min / 1440)) * 864e5) : wallU(msU(st) + min * 60000));

/** @param {any} evs @param {string} lo @param {string} hi @param {any} source @param {any} feedIdArg @param {any} [overridesArg] */
function expand(evs, lo, hi, source, feedIdArg, overridesArg) {
  const out = /** @type {any[]} */ ([]); const ovAll = overridesArg || (evs && evs.overrides) || {}; const seenUid = new Set();
  /** @param {any} ev @param {string} st @param {number} min @param {any} [base] */
  const shape = (ev, st, min, base) => {
    const b = base || ev; const en = endOf(st, min); const allDay = st.length === 10;
    return { id: (ev.uid || b.uid || ev.title || b.title) + "@" + st, title: ev.title || b.title || "(no title)", start: st, end: en, allDay, source, feedId: feedIdArg || null,
      categories: ev.categories || b.categories || null, color: ev.color || b.color || null, catColor: (ev.categories || b.categories) && (ev.color || b.color) ? ev.color || b.color : null,
      feedColor: ev.feedColor || b.feedColor || null, location: ev.location || b.location || "", description: ev.description || b.description || "" };
  };
  /** @param {any} o @param {string} lo2 @param {string} hi2 */
  const push = (o, lo2, hi2) => { if (overlaps(o.start, o.end, o.allDay, lo2, hi2)) { out.push(o); return true; } return false; };
  (evs || []).forEach((/** @type {any} */ ev) => {
    if (!ev || !ev.start) return;
    const uid = ev.uid || ""; seenUid.add(uid);
    const ovs = (ovAll[uid] || []).filter((/** @type {any} */ o) => o.recurrenceId); const ovBy = new Map(ovs.map((/** @type {any} */ o) => [o.recurrenceId, o])); const used = new Set();
    const allDay = ev.start.length === 10; const s0 = ev.start.slice(0, 10); const tp = ev.start.slice(10); const dur = durationOf(ev);
    const ex = new Set(ev.exdates || []);
    let shown = 0;
    /** One instance starting on day d (its original start), after EXDATE and overrides. @param {string} d */
    const instance = d => {
      const st = allDay ? d : d + tp;
      const ov = ovBy.get(st) || ovBy.get(d) || (allDay ? ovs.find((/** @type {any} */ o) => o.recurrenceId.slice(0, 10) === d) : null);
      if (ov) { used.add(ov.recurrenceId); if (/CANCELLED/i.test(ov.status || "")) return; const s = ov.start || st; if (push(shape(ov, s, ov.end || ov.durMin ? durationOf(Object.assign({}, ov, { start: s })) : dur, ev), lo, hi)) shown++; return; }
      if (ex.has(st) || ex.has(d)) return;
      if (push(shape(ev, st, dur), lo, hi)) shown++;
    };
    const rule = ev.rrule && !ev.badRule ? parseRule(ev.rrule) : null;
    const starts = new Set([s0]);
    if (rule) {
      const r = withDefaults(rule, s0);
      const lastOv = ovs.reduce((/** @type {string} */ m, /** @type {any} */ o) => (o.recurrenceId.slice(0, 10) > m ? o.recurrenceId.slice(0, 10) : m), "");
      const end = lastOv > hi ? lastOv : hi;
      const untilDay = r.until ? r.until.slice(0, 10) : null;
      /** @param {string} d */
      const beyondUntil = d => r.until && (r.until.length === 10 || allDay ? d > untilDay : d + tp > r.until);
      const spanDays = Math.ceil(dur / 1440) + 1;
      let k = 0, n = 1, steps = 0; // n: instances so far (DTSTART is the first)
      if (!r.count) k = Math.max(0, Math.floor(periodsTo(r, s0, addDays(lo, -spanDays)) / r.interval) - 1); // jump ahead: nothing before the window is counted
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
    (ev.rdates || []).forEach((/** @type {string} */ t) => { const d = t.slice(0, 10); if (!starts.has(d)) starts.add(allDay || t.length === 10 ? d : "R" + t); });
    for (const s of [...starts].sort((a, b) => a.replace(/^R/, "").localeCompare(b.replace(/^R/, "")))) {
      if (shown >= MAX_INSTANCES) break;
      if (s[0] === "R") { const t = s.slice(1); if (ex.has(t)) continue; const ov = ovBy.get(t); if (ov) { used.add(t); if (!/CANCELLED/i.test(ov.status || "")) { if (push(shape(ov, ov.start || t, ov.end || ov.durMin ? durationOf(ov) : dur, ev), lo, hi)) shown++; } continue; } if (push(shape(ev, t, dur), lo, hi)) shown++; continue; }
      instance(s);
    }
    // an override whose original start the rule doesn't produce still describes an instance (RFC 5545 3.8.4.4)
    ovs.forEach((/** @type {any} */ o) => { if (!used.has(o.recurrenceId) && !/CANCELLED/i.test(o.status || "")) push(shape(o, o.start || o.recurrenceId, durationOf(Object.assign({}, o, { start: o.start || o.recurrenceId })), ev), lo, hi); });
  });
  // overrides of a series the feed doesn't include: shown as they are
  Object.keys(ovAll).forEach(uid => { if (seenUid.has(uid)) return; (ovAll[uid] || []).forEach((/** @type {any} */ o) => { if (o.start && !/CANCELLED/i.test(o.status || "")) push(shape(o, o.start, durationOf(o)), lo, hi); }); });
  return out;
}
/** A period with no candidate days (BYMONTHDAY=31 in a short month, BYMONTH elsewhere): stop once it starts after the end. @param {any} r @param {string} s0 @param {number} k @param {string} end */
function period0Past(r, s0, k, end) {
  const y0 = +s0.slice(0, 4), m0 = +s0.slice(5, 7);
  if (r.freq === "DAILY") return addDays(s0, k * r.interval) > end;
  if (r.freq === "WEEKLY") return addDays(s0, 7 * k * r.interval - 7) > end;
  if (r.freq === "MONTHLY") { const t = (y0 * 12 + m0 - 1) + k * r.interval; return ymd(Math.floor(t / 12), (t % 12) + 1, 1) > end; }
  return ymd(y0 + k * r.interval, 1, 1) > end;
}

export { parse, expand, parseTime, parseRule, MAX_INSTANCES, MAX_STEPS };
export default { parse, expand, parseTime, parseRule, MAX_INSTANCES, MAX_STEPS };
