/* Vendored from the Trellis app (lib/twb.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Taskwarrior gap wave B, pure helpers (Node-requireable; test/twb.test.js). Clean-room from Taskwarrior's documented
 * behaviour (task(1) "context", "history", "burndown"; taskrc(5) report.*.sort / labels / columns, color rules).
 *   impliedDefaults(query)          write defaults a context's filter implies: {tags, contexts, project, priority, props}
 *   periodKey(ms, period, weekStart) / periodStart(key, period) / nextPeriod(key, period)   day | week | month | year buckets
 *   history(items, period, o)       added / completed / deleted per period: [{key, added, completed, deleted, net}]
 *   burndown(items, period, o)      pending / started / done at the end of each period: [{key, pending, started, done}]
 *   sortBy(keys, get)               comparator for a multi-key sort [{key, dir: "asc"|"desc"}] (blanks last)
 *   fmtDateCol(v, fmt, now) / fmtDescCol(title, fmt, n, max) / fmtProjectCol(path, fmt)   report column formats
 *   pickColors(rules, matches, merge) the row colours of ordered rules (first match, or merged in precedence order)
 *   contrast(a, b) / readableOn(bg, fg?) WCAG contrast ratio; a text colour that stays readable on a background */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else /** @type {any} */ (root).TwbLib = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DAY = 86400000;
  const pad = (/** @type {number} */ n) => String(n).padStart(2, "0");
  const ymd = (/** @type {Date} */ d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (/** @type {string} */ s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };

  /* ---------------------------------------------------------------- contexts: write defaults implied by a read filter */
  /** the shared Taskwarrior priority table (lib/tw-prio.js): priority:H writes the level the filter priority:H reads */
  const TP = /** @type {any} */ (globalThis).TwPrio || require("./tw-prio.js");
  /**
   * The attribute values a filter implies for a new task: every positive tag (+x, #x, tag:x), context (@x), project
   * (project:X, pro:X, "quoted names" too), priority (priority:H/M/L) and other name:value pair (a property). A filter with
   * alternatives (OR, |, ||) implies nothing, since a new task cannot satisfy it one way; negated terms are skipped.
   * @param {string} q
   * @returns {{tags: string[], contexts: string[], project: string | null, priority: number | null, props: Record<string, string>}}
   */
  function impliedDefaults(q) {
    const out = { tags: /** @type {string[]} */ ([]), contexts: /** @type {string[]} */ ([]), project: /** @type {string | null} */ (null), priority: /** @type {number | null} */ (null), props: /** @type {Record<string, string>} */ ({}) };
    const s = String(q || "").trim(); if (!s) return out;
    const masked = s.replace(/"[^"]*"/g, '""');
    if (/\|\||(^|\s)(or|OR)(\s|$)|\||\bxor\b/.test(masked)) return out;
    const toks = s.match(/(?:[^\s"()]+(?:"[^"]*")?|"[^"]*")+/g) || [];
    const unq = (/** @type {string} */ v) => v.replace(/^"(.*)"$/, "$1").trim();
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

  /* ---------------------------------------------------------------- periods */
  /** @param {number} ms @param {string} period @param {number} [weekStart] */
  function periodKey(ms, period, weekStart = 1) {
    const d = new Date(ms);
    if (period === "year") return String(d.getFullYear());
    if (period === "month") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (period === "week") { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() - weekStart + 7) % 7)); return ymd(x); }
    return ymd(d);
  }
  /** @param {string} key @param {string} period */
  const periodStart = (key, period) => (period === "year" ? new Date(+key, 0, 1) : parse(key)).getTime();
  /** @param {string} key @param {string} period */
  function nextPeriod(key, period) {
    const d = period === "year" ? new Date(+key, 0, 1) : parse(key);
    if (period === "year") return String(d.getFullYear() + 1);
    if (period === "month") { d.setMonth(d.getMonth() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
    d.setDate(d.getDate() + (period === "week" ? 7 : 1)); return ymd(d);
  }
  /** Every period key from the one holding `from` to the one holding `to` (at most `max`, the latest kept). */
  function periods(/** @type {number} */ from, /** @type {number} */ to, /** @type {string} */ period, /** @type {number} */ weekStart, max = 400) {
    // start no earlier than `max` periods before `to`: data reaching back to 1970 (a bad entry date) shows the recent
    // periods, not the 1970s ones the walk below used to stop at (red team R11, info)
    const DAYS = { year: 366, month: 31, week: 7 }; from = Math.max(from, to - ((/** @type {any} */ (DAYS))[period] || 1) * 86400000 * (max + 1));
    const out = []; let k = periodKey(from, period, weekStart); const last = periodKey(to, period, weekStart);
    for (let i = 0; i < 5000 && k <= last; i++) { out.push(k); k = nextPeriod(k, period); }
    return out.slice(-max);
  }

  /**
   * Tasks added, completed and deleted per period (Taskwarrior history.*). items: {created, completed?, deleted?} in ms.
   * @param {{created?: number | null, completed?: number | null, deleted?: number | null}[]} items
   * @param {string} period
   * @param {{weekStart?: number, now?: number, max?: number}} [o]
   */
  function history(items, period, o = {}) {
    const ws = o.weekStart == null ? 1 : o.weekStart, now = o.now || Date.now();
    const times = []; items.forEach(t => [t.created, t.completed, t.deleted].forEach(x => { if (x) times.push(x); }));
    if (!times.length) return [];
    const keys = periods(Math.min(...times), Math.max(now, ...times), period, ws, o.max || 400);
    /** @type {Record<string, {key: string, added: number, completed: number, deleted: number, net: number}>} */ const by = {};
    keys.forEach(k => { by[k] = { key: k, added: 0, completed: 0, deleted: 0, net: 0 }; });
    const bump = (/** @type {number | null | undefined} */ ms, /** @type {"added"|"completed"|"deleted"} */ f) => { if (!ms) return; const r = by[periodKey(ms, period, ws)]; if (r) r[f]++; };
    items.forEach(t => { bump(t.created, "added"); bump(t.completed, "completed"); bump(t.deleted, "deleted"); });
    return keys.map(k => { const r = by[k]; r.net = r.added - r.completed - r.deleted; return r; });
  }
  /**
   * Pending, started and done counts at the end of each period (Taskwarrior burndown.*). items: {created, completed?,
   * deleted?, started?} in ms; a task counts as started from `started` until it is done.
   * @param {{created?: number | null, completed?: number | null, deleted?: number | null, started?: number | null}[]} items
   * @param {string} period
   * @param {{weekStart?: number, now?: number, max?: number, from?: number}} [o]
   */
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

  /* ---------------------------------------------------------------- report sort and column formats */
  const blank = (/** @type {any} */ v) => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "number" && isNaN(v));
  /**
   * @param {{key: string, dir?: string}[]} keys
   * @param {(t: any, key: string) => any} get
   * @returns {(a: any, b: any) => number}
   */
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
  /** @param {number} mins */
  const span = mins => { const a = Math.abs(mins); const d = Math.floor(a / 1440), h = Math.floor((a % 1440) / 60), m = Math.round(a % 60); return d ? `${d}d${h ? " " + h + "h" : ""}` : h ? `${h}h${m ? " " + m + "m" : ""}` : `${m}m`; };
  /**
   * A date column: "iso" (2026-11-20, with the time if it has one), "relative" (in 3d / 2d ago / today), "countdown"
   * (time left: 3d 4h, or -2d once past). Values are "YYYY-MM-DD" / "YYYY-MM-DDTHH:MM" strings or ms.
   * @param {string | number | null | undefined} v @param {string} fmt @param {number} now
   */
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
  /** A description column: "full", "truncated" (to max characters), "count" (with the number of comments, [3]).
   * @param {string} title @param {string} fmt @param {number} [n] @param {number} [max] */
  function fmtDescCol(title, fmt, n = 0, max = 30) {
    const s = String(title || "");
    if (fmt === "truncated") return s.length > max ? s.slice(0, Math.max(1, max - 1)) + "…" : s;
    if (fmt === "count") return n ? `${s} [${n}]` : s;
    return s;
  }
  /** A project column from its path (root first): "full" (Home / Garden), "parent" (the top project: Home), "indented"
   * (the leaf, indented by its depth). @param {string[]} path @param {string} fmt */
  function fmtProjectCol(path, fmt) {
    const p = (path || []).filter(Boolean); if (!p.length) return "";
    if (fmt === "parent") return p[0];
    if (fmt === "indented") return "  ".repeat(p.length - 1) + p[p.length - 1];
    return p.join(" / ");
  }

  /* ---------------------------------------------------------------- colour rules */
  /**
   * The colours for a row from ordered rules (earlier = higher precedence) and whether each matched. Without merge the
   * first matching rule decides; with merge each colour (text, background) comes from the first matching rule that sets it.
   * @param {{id: string, fg?: string, bg?: string, on?: boolean}[]} rules
   * @param {(rule: any) => boolean} matches
   * @param {boolean} merge
   * @returns {{fg: string | null, bg: string | null, ids: string[]}}
   */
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
  /** @param {string} hex @returns {number[] | null} */
  function rgb(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || "").trim()); if (!m) return null;
    const h = m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  }
  /** @param {number[]} c */
  const lum = c => { const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  /** WCAG contrast ratio of two #rrggbb colours (1 when unreadable input). @param {string} a @param {string} b */
  function contrast(a, b) { const x = rgb(a), y = rgb(b); if (!x || !y) return 1; const [l1, l2] = [lum(x), lum(y)].sort((p, q) => q - p); return (l1 + 0.05) / (l2 + 0.05); }
  /** fg when it reaches 4.5:1 on bg, else whichever of near-black / white reads better. @param {string} bg @param {string} [fg] */
  function readableOn(bg, fg) {
    if (fg && contrast(fg, bg) >= 4.5) return fg;
    return contrast("#1d1d1b", bg) >= contrast("#ffffff", bg) ? "#1d1d1b" : "#ffffff";
  }
  /** Mix a colour with a base (#rrggbb, 0…1 of the colour): background tints for light and dark themes. @param {string} c @param {string} base @param {number} amt */
  function mix(c, base, amt) { const x = rgb(c), y = rgb(base); if (!x || !y) return c; return "#" + x.map((v, i) => Math.round(v * amt + y[i] * (1 - amt)).toString(16).padStart(2, "0")).join(""); }

  return { impliedDefaults, periodKey, periodStart, nextPeriod, periods, history, burndown, sortBy, fmtDateCol, fmtDescCol, fmtProjectCol, pickColors, contrast, readableOn, mix, rgb };
});
