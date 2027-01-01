/* What every importer reads text with (ImportRead; split out of js/io/importers.js): CSV both ways (the delimiter found, quoting, no
 * cell that a spreadsheet would run as a formula), dates and times in the forms other apps write, ISO durations and RRULE
 * strings. Pure functions of their arguments (rruleToRule asks js/core/recur.js when it is there).
 * Loads lazily in the Lazy group "importers" (js/io/import-ui.js) before js/io/importers.js, which hands these on as
 * Importers.*; Node: required by it. Tests: test/importers.test.js, test/io-extra.test.js, test/input-safety.test.js. */
globalThis.ImportRead = (() => {
  "use strict";
  const pad2 = (n) => String(n).padStart(2, "0");
  const stripBOM = (s) => (s && s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
  const isBlankRow = (r) => !r || r.every((c) => String(c == null ? "" : c).trim() === "");
  const hasRecur = () => typeof Recur !== "undefined" && Recur && typeof Recur.fromRRule === "function";

  // ---------------------------------------------------------------- CSV
  const DELIMS = [",", ";", "\t", "|"];

  /** How often the delimiter d occurs in a CSV line outside double quotes (delimiter detection). */
  function countOutsideQuotes(line, d) {
    let n = 0, inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') inQ = !inQ;
      else if (!inQ && c === d) n++;
    }
    return n;
  }

  /** Pick , ; tab or | from the first non-empty line (ties: that order). */
  function detectDelimiter(text) {
    const lines = stripBOM(String(text || "")).split(/\r\n|\n|\r/);
    const first = lines.find((l) => l.trim() !== "") || "";
    let best = ",", bestN = 0;
    for (const d of DELIMS) {
      const n = countOutsideQuotes(first, d);
      if (n > bestN) { best = d; bestN = n; }
    }
    return best;
  }

  /** RFC 4180 parser. Returns string[][]; `rows.unclosed` is true when the
   *  input ended inside a quoted field (parsed best-effort). */
  function parseCSV(text, delimiter) {
    text = stripBOM(String(text == null ? "" : text));
    const d = delimiter || detectDelimiter(text);
    const rows = /** @type {string[][] & {unclosed?: boolean}} */ ([]);
    let row = [], field = "", inQ = false, quotedField = false;
    const n = text.length;
    for (let i = 0; i < n; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQ = false;
        } else field += c;
        continue;
      }
      if (c === '"' && field === "" && !quotedField) { inQ = true; quotedField = true; continue; }
      if (c === d) { row.push(field); field = ""; quotedField = false; continue; }
      if (c === "\r" || c === "\n") {
        row.push(field); rows.push(row);
        row = []; field = ""; quotedField = false;
        if (c === "\r" && text[i + 1] === "\n") i++;
        continue;
      }
      field += c;
    }
    if (field !== "" || row.length || inQ || quotedField) { row.push(field); rows.push(row); }
    rows.unclosed = inQ;
    return rows;
  }

  /* A cell a spreadsheet could run (after any leading tabs / CRs, which some programs drop): "=" first, or "+ - @" first with
   *  a function call, a DDE pipe or a sheet reference in it ("(", "|", "!"). "- buy milk", numbers and "@home, @work" are not. */
  const formulaLike = s => { const t = s.replace(/^[\t\r]+/, ""); return /^=/.test(t) || (/^[+\-@]/.test(t) && /[(|!]/.test(t)); };
  /** A value as a CSV cell: quoted when it holds the delimiter, a quote or a line break; a formulaLike cell gets a leading '
   *  so a synced or imported title can't run in Excel / LibreOffice (raw: the text exactly, for a Trellis round trip). */
  function csvCell(v, d, raw) {
    let s = v == null ? "" : String(v);
    if (!raw && formulaLike(s)) s = "'" + s;
    return /["\r\n]/.test(s) || s.includes(d) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  const toCSVText = (rows, d = ",", opts = {}) => rows.map((r) => r.map((c) => csvCell(c, d, opts.raw)).join(d)).join("\r\n") + "\r\n";

  // ---------------------------------------------------------------- dates
  const MONTH_NAMES = "january february march april may june july august september october november december".split(" ");
  const daysIn = (y, m) => new Date(y, m, 0).getDate();
  const validYMD = (y, m, d) => y >= 1000 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
  const ymd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
  const fmtLocal = (dt, withTime) =>
    ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()) + (withTime ? `T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}` : "");

  /** Wall clock "YYYY-MM-DDTHH:MM" of an instant in an IANA zone; local if zone unusable. */
  function wallClock(ms, tz) {
    if (tz) {
      try {
        const parts = {};
        new Intl.DateTimeFormat("en-US", {
          timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
          hour: "2-digit", minute: "2-digit", hourCycle: "h23",
        }).formatToParts(new Date(ms)).forEach((p) => { parts[p.type] = p.value; });
        return `${parts.year}-${parts.month}-${parts.day}T${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
      } catch (e) { /* fall through to local */ }
    }
    return fmtLocal(new Date(ms), true);
  }

  /** A clock time ("9", "9:30", "9:30pm", "21:30:00") as "HH:MM", or null. */
  function parseTime(s) {
    const m = /^(?:at\s+)?(\d{1,2})(?::(\d{2}))?(?::\d{2}(?:[.,]\d+)?)?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(s.trim());
    if (!m || (m[2] === undefined && !m[3])) return null;
    let h = +m[1];
    const mi = m[2] === undefined ? 0 : +m[2];
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      const pm = /^p/i.test(m[3]);
      h = (h % 12) + (pm ? 12 : 0);
    }
    if (h > 23 || mi > 59) return null;
    return { h, mi };
  }

  /** A parsed date as {kind: "date" | "datetime", value: "YYYY-MM-DD[THH:MM]", ms} after checking the day exists (null if not); an offset converts it to wall-clock time in tz. */
  function result(y, mo, d, t, offsetMin, tz) {
    if (!validYMD(y, mo, d)) return null;
    if (!t) return { kind: "date", value: ymd(y, mo, d), ms: new Date(y, mo - 1, d).getTime() };
    if (offsetMin != null) {
      const ms = Date.UTC(y, mo - 1, d, t.h, t.mi, t.s || 0, t.ms || 0) - offsetMin * 60000;
      return { kind: "datetime", value: wallClock(ms, tz), ms, zoned: true };
    }
    return {
      kind: "datetime", value: `${ymd(y, mo, d)}T${pad2(t.h)}:${pad2(t.mi)}`,
      ms: new Date(y, mo - 1, d, t.h, t.mi, t.s || 0, t.ms || 0).getTime(),
    };
  }

  /** The offset in minutes of "Z", "+01", "+0100" or "+01:00"; null without one. */
  function offsetMinutes(z) {
    if (!z) return null;
    if (/^z$/i.test(z)) return 0;
    const m = /^([+-])(\d{2}):?(\d{2})?$/.exec(z);
    return (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + (m[3] ? +m[3] : 0));
  }
  /** ISO-8601 basic format (Taskwarrior export: 20261118T170000Z) as the extended one; any other text as it is. */
  function extendedISO(s) {
    const b = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
    return b ? `${b[1]}-${b[2]}-${b[3]}T${b[4]}:${b[5]}${b[6] ? ":" + b[6] : ""}${b[7] || ""}` : s;
  }
  const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;
  /** A date in ISO / SQL style (an ISO match). */
  function isoDate(m, tz) {
    const t = m[4] !== undefined ? { h: +m[4], mi: +m[5], s: m[6] ? +m[6] : 0, ms: m[7] ? Math.floor(+("0." + m[7]) * 1000) : 0 } : null;
    if (t && (t.h > 23 || t.mi > 59 || t.s > 59)) return null;
    return result(+m[1], +m[2], +m[3], t, t ? offsetMinutes(m[8]) : null, tz);
  }
  const NUMERIC = /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})\.?(?:(?:\s+(?!\s)|T|,\s*(?!\s))(.+))?$/;
  /** A date of three numbers (a NUMERIC match): a year first wins over order. */
  function numericDate(m, order) {
    const a = +m[1], b = +m[2], c = +m[3];
    let [y, mo, d] = m[1].length === 4 || order === "YMD" ? [a, b, c] : order === "DMY" ? [c, b, a] : [c, a, b];
    if (y < 100) y += 2000;
    const t = m[4] ? parseTime(m[4]) : null;
    return m[4] && !t ? null : result(y, mo, d, t, null);
  }
  /** A month's number from its name or the start of it ("Nov", "sept"); 0 for another word. */
  function monthOf(word) {
    const w = word.toLowerCase(); const i = MONTH_NAMES.findIndex((full) => full.startsWith(w)) + 1;
    return i < 1 && w === "sept" ? 9 : i;
  }
  /** "Nov 20", "Nov 20 2026", "November 20, 2026", "20 Nov", "20 Nov 2026" [+ time]; without a year the next such day from now. */
  function namedDate(text, now) {
    const s = text.replace(/,/g, " ").replace(/\s+/g, " ");
    const mdy = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?(?: (.+))?$/i.exec(s);
    const dmy = mdy ? null : /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?(?: (\d{4}))?(?: (.+))?$/i.exec(s);
    const m = mdy || dmy; if (!m) return null;
    const mo = monthOf(mdy ? m[1] : m[2]), d = +(mdy ? m[2] : m[1]); if (mo < 1) return null;
    const t = m[4] ? parseTime(m[4]) : null; if (m[4] && !t) return null;
    // a year-less date already behind "now" means next year's occurrence
    const behind = mo < now.getMonth() + 1 || (mo === now.getMonth() + 1 && d < now.getDate());
    return result(m[3] ? +m[3] : now.getFullYear() + (behind ? 1 : 0), mo, d, t, null);
  }

  /**
   * Parse a date / datetime cell.
   *  order: "YMD" | "DMY" | "MDY" (for numeric, non-ISO dates)
   *  opts: { now: Date (year for "Nov 20"), numeric: bool (default true), tz: IANA zone for zoned values }
   * Returns {kind:"date"|"datetime", value, ms, zoned?} or null.
   * Zoned values (Z / ±hh:mm) are converted to the local (or opts.tz) wall clock.
   */
  function parseDate(raw, order = "YMD", opts = {}) {
    if (raw == null) return null;
    const s = extendedISO(String(raw).trim());
    if (!s || /^null$/i.test(s)) return null;
    const iso = ISO.exec(s); if (iso) return isoDate(iso, opts.tz);
    const num = opts.numeric !== false && NUMERIC.exec(s); if (num) return numericDate(num, order);
    return namedDate(s, opts.now || new Date());
  }

  /** Parse an ISO-8601 duration ("-PT15M", "P0DT9H0M0S") to minutes. */
  function isoDurationMin(s) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(String(s).trim());
    if (!m) return null;
    const v = (+(m[2] || 0)) * 10080 + (+(m[3] || 0)) * 1440 + (+(m[4] || 0)) * 60 + (+(m[5] || 0)) + Math.round((+(m[6] || 0)) / 60);
    return m[1] === "-" ? -v : v;
  }

  /** "YYYY-MM-DD[THH:MM]" moved by min minutes (date-only values stay date-only). */
  function addMinutes(dateStr, min) {
    const [y, mo, d] = dateStr.slice(0, 10).split("-").map(Number);
    let h = 0, mi = 0;
    if (dateStr.length > 10) [h, mi] = dateStr.slice(11, 16).split(":").map(Number);
    return fmtLocal(new Date(y, mo - 1, d, h, mi + min), true);
  }

  /** Recurrence from an RRULE string; returns {rule} or {error}. */
  function rruleToRule(str) {
    let s = String(str || "").trim().replace(/^RRULE:/i, "");
    if (!s) return { rule: null };
    let fluid = false;
    s = s.split(";").filter((part) => {
      const [k, v] = part.split("=");
      if (/^X-MINDWTR-STRATEGY$/i.test(k || "")) { fluid = /^fluid$/i.test(v || ""); return false; }
      return part.trim() !== "";
    }).join(";");
    if (/BYSETPOS/i.test(s) || /FREQ=(HOURLY|MINUTELY|SECONDLY)/i.test(s)) return { error: "unsupported" };
    if (!hasRecur()) return { error: "no-recur" };
    let rule = null;
    try { rule = Recur.fromRRule(s); } catch (e) { rule = null; }
    if (!rule) return { error: "unsupported" };
    rule = Object.assign({}, rule);
    if (fluid) rule.strategy = "fluid";
    else if (!rule.strategy) rule.strategy = "strict";
    return { rule };
  }

  return { pad2, stripBOM, isBlankRow, detectDelimiter, parseCSV, formulaLike, toCSVText, fmtLocal, parseDate, isoDurationMin, addMinutes, rruleToRule };
})();
if (!globalThis.window) module.exports = globalThis.ImportRead;
