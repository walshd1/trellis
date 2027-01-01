/* Trellis importers — pure functions: input text (+ context) -> import plan.
 * Written from the public documentation of Mindwtr / Vikunja only (behaviour),
 * no source code was consulted or copied.
 *
 * Plan shape (all importers):
 *   { areas:[{key,name}], projects:[{key,name,areaKey?,sections:[{key,title}],status}],
 *     tasks:[{key, projectKey?, sectionKey?, areaKey?, ...v2 task fields}],
 *     warnings:[string], counts:{projects,tasks,areas,sections,steps} }
 * `key`s are importer-local; the app maps them to real ids. Checklist step ids
 * are local too (`<taskKey>-c<n>`) and may be replaced by the app.
 * Loads lazily, first file of the Lazy group "importers" (js/io/import-ui.js; callers run `await Lazy.use("importers")`); Node:
 * required by the unit tests. Tests: test/importers.test.js,
 * test/io-extra.test.js, test/integrations.test.js, test/tracker-importers.test.js, test/taskwarrior.test.js. */
const Importers = (() => {
  "use strict";
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  // the inbound boundary (lib/inbound.js): a JSON backup's outer shape (lists of plain records, a settings object, a version)
  // with depth / node / size caps and no prototype keys anywhere, before anything below reads it
  const IN = (typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js");
  const RECS = { type: "array", max: 1000000, optional: true, nullable: true, items: { type: "object", extra: "allow", maxKeys: 4096 } };
  const BACKUP_IN = { type: "object", extra: "allow", maxKeys: 4096, keys: { tasks: RECS, projects: RECS, areas: RECS, sections: RECS, pages: RECS,
    settings: { type: "object", extra: "allow", maxKeys: 8192, optional: true, nullable: true }, version: { type: "number", min: 0, max: 1e9, optional: true, nullable: true } } };

  // ---------------------------------------------------------------- utils
  const pad2 = (n) => String(n).padStart(2, "0");
  const stripBOM = (s) => (s && s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
  const isBlankRow = (r) => !r || r.every((c) => String(c == null ? "" : c).trim() === "");
  const hasRecur = () => typeof Recur !== "undefined" && Recur && typeof Recur.fromRRule === "function";

  /** FNV-1a 32-bit hash of a string as 8 hex digits (fingerprints of imported tasks without an id). */
  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  /** Drop null and undefined items from every array of parsed JSON, in place, and return it (importers-more.js, jira-omni.js:
   *  fuzzing found readers that crashed on a null record in a list). A "toString" or "valueOf" key goes too: with one, String()
   *  of the object throws and the whole import failed. */
  function tidy(v, depth = 0) {
    if (!v || typeof v !== "object" || depth > 64) return v;
    if (Array.isArray(v)) { for (let i = v.length - 1; i >= 0; i--) { if (v[i] == null) v.splice(i, 1); else tidy(v[i], depth + 1); } }
    else for (const k of Object.keys(v)) { if (k === "toString" || k === "valueOf") delete v[k]; else tidy(v[k], depth + 1); }
    return v;
  }
  /** The strings trimmed and lower-cased, without empties or duplicates. */
  function uniqLower(list) {
    const out = [];
    for (const x of list) {
      const v = String(x).trim().toLowerCase();
      if (v && !out.includes(v)) out.push(v);
    }
    return out;
  }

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
    const rows = [];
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

  /** A cell a spreadsheet could run (after any leading tabs / CRs, which some programs drop): "=" first, or "+ - @" first with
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

  /**
   * Parse a date / datetime cell.
   *  order: "YMD" | "DMY" | "MDY" (for numeric, non-ISO dates)
   *  opts: { now: Date (year for "Nov 20"), numeric: bool (default true), tz: IANA zone for zoned values }
   * Returns {kind:"date"|"datetime", value, ms, zoned?} or null.
   * Zoned values (Z / ±hh:mm) are converted to the local (or opts.tz) wall clock.
   */
  function parseDate(raw, order = "YMD", opts = {}) {
    if (raw == null) return null;
    let s = String(raw).trim();
    if (!s || /^null$/i.test(s)) return null;
    // ISO-8601 basic format (Taskwarrior export: 20261118T170000Z) is read as the extended one
    const basic = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
    if (basic) s = `${basic[1]}-${basic[2]}-${basic[3]}T${basic[4]}:${basic[5]}${basic[6] ? ":" + basic[6] : ""}${basic[7] || ""}`;
    // ISO / SQL style
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(s);
    if (m) {
      const t = m[4] !== undefined ? { h: +m[4], mi: +m[5], s: m[6] ? +m[6] : 0, ms: m[7] ? Math.floor(+("0." + m[7]) * 1000) : 0 } : null;
      if (t && (t.h > 23 || t.mi > 59 || t.s > 59)) return null;
      let off = null;
      if (m[8] && t) {
        if (/^z$/i.test(m[8])) off = 0;
        else {
          const z = /^([+-])(\d{2}):?(\d{2})?$/.exec(m[8]);
          off = (z[1] === "-" ? -1 : 1) * (+z[2] * 60 + (z[3] ? +z[3] : 0));
        }
      }
      return result(+m[1], +m[2], +m[3], t, off, opts.tz);
    }
    // numeric with separators
    if (opts.numeric !== false) {
      m = /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})\.?(?:(?:\s+(?!\s)|T|,\s*(?!\s))(.+))?$/.exec(s);
      if (m) {
        let y, mo, d;
        const a = m[1], b = +m[2], c = m[3];
        if (a.length === 4 || order === "YMD") { y = +a; mo = b; d = +c; }
        else if (order === "DMY") { d = +a; mo = b; y = +c; }
        else { mo = +a; d = b; y = +c; }
        if (y < 100) y += 2000;
        let t = null;
        if (m[4]) { t = parseTime(m[4]); if (!t) return null; }
        return result(y, mo, d, t, null);
      }
    }
    // month names: "Nov 20", "Nov 20 2026", "November 20, 2026", "20 Nov", "20 Nov 2026" [+ time]
    s = s.replace(/,/g, " ").replace(/\s+/g, " ");
    m = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?(?: (.+))?$/i.exec(s);
    let mo, d, y, rest, word;
    if (m) { word = m[1]; d = +m[2]; y = m[3]; rest = m[4]; }
    else {
      m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?(?: (\d{4}))?(?: (.+))?$/i.exec(s);
      if (!m) return null;
      word = m[2]; d = +m[1]; y = m[3]; rest = m[4];
    }
    word = word.toLowerCase();
    mo = MONTH_NAMES.findIndex((full) => full.startsWith(word)) + 1;
    if (mo < 1 && word === "sept") mo = 9;
    if (mo < 1) return null;
    let t = null;
    if (rest) { t = parseTime(rest); if (!t) return null; }
    if (!y) {
      const now = opts.now || new Date();
      y = now.getFullYear();
      // a year-less date already behind "now" means next year's occurrence
      if (mo < now.getMonth() + 1 || (mo === now.getMonth() + 1 && d < now.getDate())) y++;
    }
    return result(+y, mo, d, t, null);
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

  // ---------------------------------------------------------------- plan helpers
  function newPlan() {
    return { areas: [], projects: [], tasks: [], warnings: [], counts: {}, _a: new Map(), _p: new Map(), _n: 0 };
  }
  /** The plan's area with that name (case-insensitive), made on first use; returns its key. */
  function ensureArea(p, name) {
    const k = name.trim().toLowerCase();
    if (!p._a.has(k)) { const a = { key: "a" + (p.areas.length + 1), name: name.trim() }; p.areas.push(a); p._a.set(k, a); }
    return p._a.get(k).key;
  }
  /** Add a project to the plan (a new key, active, no sections) and return it. */
  function addProject(p, name, areaKey) {
    const pr = { key: "p" + (p.projects.length + 1), name: name.trim(), sections: [], status: "active" };
    if (areaKey) pr.areaKey = areaKey;
    p.projects.push(pr);
    return pr;
  }
  /** The plan's project with that name in that area, made on first use. */
  function ensureProject(p, name, areaKey) {
    const k = name.trim().toLowerCase();
    if (!p._p.has(k)) p._p.set(k, addProject(p, name, areaKey));
    const pr = p._p.get(k);
    if (areaKey && !pr.areaKey) pr.areaKey = areaKey;
    return pr;
  }
  /** A plan project's section with that title, made on first use; returns its key. */
  function ensureSection(pr, title) {
    const k = title.trim().toLowerCase();
    let s = pr.sections.find((x) => x.title.toLowerCase() === k);
    if (!s) { s = { key: `${pr.key}-s${pr.sections.length + 1}`, title: title.trim() }; pr.sections.push(s); }
    return s.key;
  }
  /** Add a task with the importer defaults to the plan and return it. */
  function baseTask(p, title) {
    p._n++;
    return {
      key: "t" + p._n, title, notes: "", status: "inbox", cancelled: false, priority: 0,
      contexts: [], tags: [], energy: null, assignee: "", estimate: null,
      start: null, due: null, end: null, reviewAt: null, recurrence: null, reminders: [],
      steps: [], taskMode: "task", location: "", createdAt: null, completedAt: null,
    };
  }
  const addStep = (t, text, done) => t.steps.push({ id: `${t.key}-c${t.steps.length + 1}`, text, done: !!done });
  const appendNotes = (t, text) => { if (text) t.notes = t.notes ? t.notes + "\n\n" + text : text; };

  /** Fill a plan's counts and drop empty fields; returns the plan. */
  function finish(p) {
    delete p._a; delete p._p; delete p._n;
    p.counts = {
      projects: p.projects.length, tasks: p.tasks.length, areas: p.areas.length,
      sections: p.projects.reduce((n, x) => n + x.sections.length, 0),
      steps: p.tasks.reduce((n, t) => n + (t.steps ? t.steps.length : 0), 0),
    };
    return p;
  }
  // dup-ok: Node-required, runs without i18n.js
  const plural = (n, one, many) => (typeof I7p === "function" ? I7p(n, one, many) : `${n} ${n === 1 ? one : many || one + "s"}`);
  function locList(locs) {
    const shown = locs.slice(0, 5).join(", ");
    return locs.length > 5 ? `${shown} (+${locs.length - 5} more)` : shown;
  }

  /** Header name (lower case, trimmed) → column index for a CSV header row. */
  function headerIndex(row) {
    const idx = {};
    row.forEach((h, i) => { const k = String(h).trim().toLowerCase(); if (k && !(k in idx)) idx[k] = i; });
    return idx;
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

  // ================================================================ TODOIST
  const TODOIST_RECUR = /^(ev(ery)?!?|each|daily|weekly|monthly|yearly|annually|everyday|every!?)\b|\bevery\b/i;

  /** A Todoist export file name as its project name ("Errands [123].csv" → "Errands"). */
  function todoistProjectName(fileName) {
    let n = String(fileName || "").split(/[\\/]/).pop().replace(/\.csv$/i, "");
    n = n.replace(/(?<!\s)\s*\[\d+\]\s*$/, "").replace(/_/g, " ").trim();
    return n || "Todoist";
  }

  /** Remove "@label" tokens (start or after whitespace) from content. */
  function extractLabels(content) {
    const labels = [];
    const title = content.replace(/(^|\s)@([^\s@,]+)/g, (all, pre, lab) => { labels.push(lab); return pre; })
      .replace(/\s+/g, " ").trim();
    return { title: title || content.trim(), labels };
  }

  /** Todoist recurring DATE text ("every monday", "every! 2 weeks starting 2026-11-23", "every day at 9am") → {rule, first}
   *  with the quick-add parser's Todoist dialect (js/core/parse.js) when it is loaded; {rule:null} otherwise (kept as text). */
  function todoistRecurrence(text, now) {
    const QA = typeof QuickAdd !== "undefined" ? QuickAdd : null;
    if (!QA || typeof QA.parse !== "function") return { rule: null };
    const m = /^(.*?)(?<!\s)\s+(?:starting(?:\s+on)?|starts?(?:\s+on)?|from)\s+(?!\s)(.+)$/i.exec(String(text).trim());
    const recText = m ? m[1] : String(text).trim();
    let q; try { q = QA.parse("x " + recText, { mode: "todoist", now, projects: [], settings: { detectDates: true, cleanDates: true, weekStart: 1 } }); } catch (e) { q = null; }
    if (!q || !q.recurrence || (q.title && q.title !== "x")) return { rule: null };
    let first = q.planned || q.due || null;
    if (m) {
      const d = parseDate(m[2], "YMD", { now, numeric: false });
      if (!d) return { rule: null };
      first = d.value.length > 10 || !first || first.length <= 10 ? d.value : d.value.slice(0, 10) + first.slice(10);
    }
    const rule = Object.assign({}, q.recurrence); if (!rule.ends) rule.ends = { type: "never" };
    return { rule, first };
  }

  /**
   * files: [{name, text}] — one Todoist "Export as CSV" file per project.
   * opts: { now: Date } (year for year-less due dates like "Nov 20").
   */
  function todoist(files, opts = {}) {
    if (!Array.isArray(files)) files = [files];
    const now = opts.now || new Date();
    const p = newPlan();
    let recurring = 0, unparsedDue = 0, malformed = 0, orphanNotes = 0, unknownType = 0;
    files.forEach((f, fi) => {
      const name = (f && f.name) || `Todoist ${fi + 1}.csv`;
      if (/\.zip$/i.test(name)) { p.warnings.push(`Skipped nested ZIP file "${name}".`); return; }
      if (/\.[a-z0-9]{1,5}$/i.test(name) && !/\.csv$/i.test(name)) { p.warnings.push(`Skipped non-CSV file "${name}".`); return; }
      const rows = parseCSV(f.text);
      const hi = rows.findIndex((r) => !isBlankRow(r));
      const idx = hi >= 0 ? headerIndex(rows[hi]) : {};
      if (!("type" in idx) || !("content" in idx)) { p.warnings.push(`"${name}" is not a Todoist CSV export (no TYPE/CONTENT columns); skipped.`); return; }
      const col = (r, k) => (k in idx ? String(r[idx[k]] == null ? "" : r[idx[k]]).trim() : "");
      const proj = addProject(p, todoistProjectName(name));
      // round 11 (Todoist bug N3): INDENT n > 1 is a sub-task of the task above at level n - 1 (with its own dates, labels
      // and notes), as in Todoist; byLevel[n] = the last task at level n, top = the last task (TYPE note rows attach to it)
      let section = null, top = null, byLevel = [];
      for (let ri = hi + 1; ri < rows.length; ri++) {
        const r = rows[ri];
        if (isBlankRow(r)) continue;
        const type = col(r, "type").toLowerCase();
        const content = col(r, "content");
        if (type === "section") {
          if (!content) { malformed++; continue; }
          section = { key: `${proj.key}-s${proj.sections.length + 1}`, title: content };
          proj.sections.push(section);
          top = null; byLevel = [];
          continue;
        }
        if (type === "note") {
          if (!top) { orphanNotes++; continue; }
          appendNotes(top, content);
          continue;
        }
        if (type !== "task") { unknownType++; continue; }
        if (!content) { malformed++; continue; }
        const { title, labels } = extractLabels(content);
        const labelCol = col(r, "labels");
        const allLabels = labels.concat(labelCol ? labelCol.split(/[,;]/) : []).map((x) => x.replace(/^@/, ""));
        const indent = Math.max(1, Math.min(9, parseInt(col(r, "indent"), 10) || 1));
        const desc = col(r, "description");
        let parent = null; for (let lv = indent - 1; lv >= 1 && !parent; lv--) parent = byLevel[lv] || null;
        const t = baseTask(p, title);
        if (parent) t.parentKey = parent.key;
        t.projectKey = proj.key;
        if (section) t.sectionKey = section.key;
        t.status = "next";
        t.notes = desc;
        t.tags = uniqLower(allLabels);
        const pr = parseInt(col(r, "priority"), 10);
        t.priority = pr === 4 ? 4 : pr === 3 ? 3 : pr === 2 ? 2 : 0;
        const resp = col(r, "responsible");
        if (resp) t.assignee = resp;
        const dur = parseFloat(col(r, "duration"));
        if (dur > 0 && dur < 1e9) { // fuzzing: "1e309" made an Infinity estimate
          const unit = col(r, "duration_unit").toLowerCase();
          t.estimate = Math.round(unit.startsWith("day") ? dur * 1440 : unit.startsWith("hour") ? dur * 60 : dur);
        }
        const dateText = col(r, "date");
        if (dateText) {
          const rec = TODOIST_RECUR.test(dateText) ? todoistRecurrence(dateText, now) : null;
          if (rec && rec.rule) { t.recurrence = rec.rule; if (rec.first) t.due = rec.first; }
          else if (rec) {
            recurring++;
            appendNotes(t, `Todoist recurrence: ${dateText}`);
          } else {
            const d = parseDate(dateText, "YMD", { now, numeric: false });
            if (d) t.due = d.value;
            else { unparsedDue++; appendNotes(t, `Todoist due: ${dateText}`); }
          }
        }
        p.tasks.push(t);
        top = t; byLevel[indent] = t; byLevel.length = indent + 1;
      }
    });
    if (recurring) p.warnings.push(`${plural(recurring, "recurring task")} imported once; the original Todoist recurrence text was kept in the description.`);
    if (unparsedDue) p.warnings.push(`${plural(unparsedDue, "due date")} could not be resolved safely; the original text was kept in the description.`);
    if (malformed) p.warnings.push(`${plural(malformed, "malformed row")} skipped.`);
    if (orphanNotes) p.warnings.push(`${plural(orphanNotes, "comment")} without a parent task skipped.`);
    if (unknownType) p.warnings.push(`${plural(unknownType, "row")} with an unknown TYPE skipped.`);
    return finish(p);
  }

  // ================================================================ TICKTICK
  /* Assumed TickTick backup columns (matched case-insensitively, all optional except Title):
   * Folder Name, List Name, Title, Kind, Tags, Content, Is Check list, Start Date, Due Date,
   * Reminder, Repeat, Priority, Status, Created Time, Completed Time, Order, Timezone,
   * Is All Day, Is Floating, Column Name, Column Order, View Mode, taskId, parentId
   * Status: 0 normal, 1 completed, 2 archived, -1 won't do (abandoned).            */
  const TT_PRIORITY = { 0: 0, 1: 1, 3: 2, 5: 3 };
  const truthy = (v) => /^(y|yes|true|1)$/i.test(String(v || "").trim());

  /** TickTick checklist content (one item per line, done items marked) as checklist steps. */
  function ticktickChecklist(content) {
    const items = [];
    for (let line of String(content || "").split(/\r\n|\n|\r/)) {
      line = line.trim();
      if (!line) continue;
      let done = false;
      const m = /^(▪|☑|✓|✔|-?\s*\[[xX]\])\s*/.exec(line);
      const o = /^(▫|☐|-?\s*\[ \]|-\s)\s*/.exec(line);
      if (m) { done = true; line = line.slice(m[0].length); }
      else if (o) line = line.slice(o[0].length);
      if (line) items.push({ text: line, done });
    }
    return items;
  }

  /** A TickTick backup CSV (its preamble rows skipped): folders become areas, lists projects, columns sections; checklists, repeats, reminders and priorities come across. → plan */
  function ticktick(text, opts = {}) {
    const p = newPlan();
    const rows = parseCSV(text, ",");
    const hi = rows.findIndex((r) => {
      const l = r.map((c) => String(c).trim().toLowerCase());
      return l.includes("title") && (l.includes("list name") || l.includes("taskid") || l.includes("folder name"));
    });
    if (hi < 0) return { error: "Could not find the TickTick header row (expected columns such as Title and List Name)." };
    const idx = headerIndex(rows[hi]);
    const col = (r, k) => (k in idx ? String(r[idx[k]] == null ? "" : r[idx[k]]).trim() : "");
    let badRepeat = 0, badDate = 0, noTitle = 0, orphans = 0;
    const byTaskId = new Map();
    const pending = []; // [taskObj, parentId, row]

    const dateOf = (raw, tz, allDay) => {
      if (!raw) return null;
      const d = parseDate(raw, "YMD", { tz });
      if (!d) { badDate++; return null; }
      if (allDay) return d.value.slice(0, 10);
      return d.value;
    };

    for (let ri = hi + 1; ri < rows.length; ri++) {
      const r = rows[ri];
      if (isBlankRow(r)) continue;
      const title = col(r, "title");
      if (!title) { noTitle++; continue; }
      const t = baseTask(p, title);
      const folder = col(r, "folder name");
      const list = col(r, "list name");
      const areaKey = folder ? ensureArea(p, folder) : undefined;
      if (list && list.toLowerCase() !== "inbox") {
        const pr = ensureProject(p, list, areaKey);
        t.projectKey = pr.key;
        const colName = col(r, "column name");
        if (colName) t.sectionKey = ensureSection(pr, colName);
      } else if (areaKey) t.areaKey = areaKey;

      const tz = col(r, "timezone") || undefined;
      const allDay = truthy(col(r, "is all day"));
      t.start = dateOf(col(r, "start date"), tz, allDay);
      t.due = dateOf(col(r, "due date"), tz, allDay);
      t.tags = uniqLower(col(r, "tags").split(/[,;]/).map((x) => x.trim().replace(/^#/, "")));
      t.priority = TT_PRIORITY[parseInt(col(r, "priority"), 10)] || 0;

      const content = col(r, "content");
      const kind = col(r, "kind").toLowerCase();
      if (kind === "checklist" || truthy(col(r, "is check list"))) {
        // Content holds the checklist; a "Description" column (newer exports) holds notes
        for (const it of ticktickChecklist(content)) addStep(t, it.text, it.done);
        if (t.steps.length) t.taskMode = "list";
        t.notes = col(r, "description");
      } else {
        t.notes = content || col(r, "description");
      }
      if (kind === "note") t.status = "reference";

      const created = parseDate(col(r, "created time"), "YMD");
      if (created) t.createdAt = created.ms;
      const completed = parseDate(col(r, "completed time"), "YMD");
      const status = parseInt(col(r, "status"), 10);
      if (status === 1) { t.status = "done"; t.completedAt = completed ? completed.ms : null; }
      else if (status === 2) { t.status = "archived"; t.completedAt = completed ? completed.ms : null; }
      else if (status === -1) { t.status = "archived"; t.cancelled = true; }

      const order = parseFloat(col(r, "order"));
      if (Number.isFinite(order)) t.order = order;

      // reminders: "TRIGGER:-PT15M", comma separated
      const anchorStr = t.due || t.start;
      for (const part of col(r, "reminder").split(/[,;]/)) {
        const min = isoDurationMin(part.replace(/^\s*TRIGGER:/i, ""));
        if (min == null || !anchorStr) continue;
        if (anchorStr.length === 10) t.reminders.push({ id: `${t.key}-r${t.reminders.length + 1}`, type: "abs", at: addMinutes(anchorStr, min) });
        else t.reminders.push({ id: `${t.key}-r${t.reminders.length + 1}`, type: "rel", anchor: t.due ? "due" : "start", offsetMin: min });
      }

      const repeat = col(r, "repeat");
      if (repeat) {
        const res = rruleToRule(repeat);
        if (res.rule) t.recurrence = res.rule;
        else { badRepeat++; appendNotes(t, `TickTick repeat: ${repeat}`); }
      }

      const id = col(r, "taskid");
      if (id) byTaskId.set(id, t);
      const parentId = col(r, "parentid");
      if (parentId) pending.push([t, parentId]);
      p.tasks.push(t);
    }
    // child rows -> subtasks of the parent (round 10, FULL-TICKTICK bug 2: they keep their own dates, priority and notes;
    // TickTick's checklist items still come from the Content column above). A parent loop is cut: that child stays top-level.
    const loops = t => { const seen = new Set(); for (let x = t; x && x.parentKey; x = p.tasks.find(y => y.key === x.parentKey)) { if (seen.has(x.key)) return true; seen.add(x.key); } return false; };
    for (const [child, parentId] of pending) {
      const parent = byTaskId.get(parentId);
      if (!parent || parent === child) { orphans++; continue; }
      child.parentKey = parent.key; child.projectKey = parent.projectKey; child.sectionKey = parent.sectionKey; if (parent.areaKey !== undefined) child.areaKey = parent.areaKey;
      if (loops(child)) { delete child.parentKey; orphans++; }
    }
    if (badRepeat) p.warnings.push(`${plural(badRepeat, "repeat rule")} could not be mapped; the original text was kept in the description.`);
    if (badDate) p.warnings.push(`${plural(badDate, "date value")} could not be read and ${badDate === 1 ? "was" : "were"} skipped.`);
    if (noTitle) p.warnings.push(`${plural(noTitle, "row")} without a title skipped.`);
    if (orphans) p.warnings.push(`${plural(orphans, "child row")} whose parent was not found imported as separate tasks.`);
    return finish(p);
  }

  // ================================================================ DGT GTD (JSON export)
  // Best-effort mapping of DGT GTD's JSON export (behaviour per Mindwtr's import docs; field names read defensively):
  // collections FOLDER/CONTEXT/TAG/TASK (any case, or plural); TASK.type 0 task · 1 project · 2 checklist · 3 checklist item.
  // folders → areas, projects → projects, checklists → list-mode tasks with their items as checklist steps,
  // contexts/tags → contexts/tags, standalone tasks stay outside projects.
  const DGT_STATUS = { 0: "inbox", 1: "next", 2: "next", 3: "someday", 4: "waiting", 5: "waiting", 6: "someday", 7: "someday", 8: "someday", 9: "cancelled", 10: "reference" };
  const DGT_STATUS_WORD = { none: "inbox", "next action": "next", next: "next", active: "next", planning: "someday", delegated: "waiting", waiting: "waiting", hold: "someday", postponed: "someday", someday: "someday", cancelled: "cancelled", canceled: "cancelled", reference: "reference" };
  /** The first array among the named members of a DGT GTD export (case-insensitive). */
  function dgtCollection(o, names) {
    for (const k of Object.keys(o || {})) { if (names.includes(k.toLowerCase()) && Array.isArray(o[k])) return o[k].filter((x) => x && typeof x === "object"); } // fuzzing: null records crashed
    if (o && o.data && typeof o.data === "object") return dgtCollection(o.data, names);
    return [];
  }
  /** The first non-empty member of o among keys (case-insensitive), else undefined. */
  const dgtF = (o, ...keys) => { for (const k of keys) { if (o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k]; const K = Object.keys(o).find((x) => x.toLowerCase() === k.toLowerCase()); if (K && o[K] !== undefined && o[K] !== null && o[K] !== "") return o[K]; } return undefined; };
  const dgtIds = (v) => (v == null || v === "" ? [] : Array.isArray(v) ? v.map(String) : String(v).split(/[,;]\s*/).filter(Boolean));
  /** A DGT GTD date (epoch ms, seconds or ISO text) as "YYYY-MM-DD[THH:MM]"; an unreadable one is reported through badDate. */
  function dgtDate(v, badDate) {
    if (v == null || v === "" || v === 0 || v === "0") return null;
    if (typeof v === "number" || /^\d{10,13}$/.test(String(v))) {
      let ms = Number(v); if (ms < 1e11) ms *= 1000;
      const d = new Date(ms); if (!(d.getFullYear() >= 1000 && d.getFullYear() <= 9999)) { badDate(); return null; } // fuzzing: out of range gave "NaN-NaN-Na"
      const timed = d.getHours() || d.getMinutes();
      return fmtLocal(d, !!timed).slice(0, timed ? 16 : 10);
    }
    const r = parseDate(String(v), "YMD");
    if (!r) { badDate(); return null; }
    return r.kind === "date" ? r.value : r.value.slice(0, 16);
  }
  /** A DGT GTD repeat description ("Daily", "Every 2 weeks", "Monthly") as a Trellis repeat rule, or null. */
  function dgtRepeat(text) {
    const s = String(text || "").trim().toLowerCase().replace(/^(norm|normal|completion|from completion|after completion)\s*:\s*/, (m) => (/compl/.test(m) ? "~" : ""));
    const fluid = s.startsWith("~"); const body = s.replace(/^~/, "").trim();
    const UNIT = { day: "day", days: "day", daily: "day", week: "week", weeks: "week", weekly: "week", month: "month", months: "month", monthly: "month", year: "year", years: "year", yearly: "year", annually: "year" };
    let m = /^(daily|weekly|monthly|yearly|annually)$/.exec(body);
    let freq = null, interval = 1;
    if (m) freq = UNIT[m[1]];
    else if ((m = /^every\s+(?:(\d+)\s*)?(day|days|week|weeks|month|months|year|years)$/.exec(body))) { freq = UNIT[m[2]]; interval = Math.max(1, Number(m[1] || 1)); }
    else if ((m = /^every\s+other\s+(day|week|month|year)$/.exec(body))) { freq = UNIT[m[1]]; interval = 2; }
    if (!freq) return null;
    return { freq, interval, strategy: fluid ? "fluid" : "strict", ends: { type: "never" }, occurrence: 1, resetChecklist: true };
  }
  /** A DGT GTD JSON export: folders → areas, projects and checklists, contexts and tags, statuses, dates and repeats; opts.existingIds skips tasks imported before. → plan */
  function dgtGTD(text, opts = {}) {
    let data;
    try { data = typeof text === "string" ? SJ.parse(stripBOM(text)) : { ok: true, value: text }; if (!data.ok) throw 0; data = data.value; } catch (e) { return { error: "The file is not valid JSON. Choose the JSON file from a DGT GTD export (unzip it first)." }; }
    if (!data || typeof data !== "object") return { error: "The file is not a DGT GTD export." };
    const rawTasks = dgtCollection(data, ["task", "tasks"]);
    if (!rawTasks.length && !dgtCollection(data, ["folder", "folders"]).length) return { error: "No DGT GTD tasks or folders found in this file. Choose the JSON file from a DGT GTD export." };
    const p = newPlan();
    let badDate = 0, badRepeat = 0, orphans = 0, noTitle = 0;
    const bump = () => { badDate++; };
    const name = (o) => SJ.text(dgtF(o, "title", "name")).trim(); // malformed structured titles count as missing
    const folders = new Map(); dgtCollection(data, ["folder", "folders"]).forEach((f) => { const n = name(f); if (n) folders.set(String(dgtF(f, "id")), n); });
    const ctxs = new Map(); dgtCollection(data, ["context", "contexts"]).forEach((c) => { const n = name(c); if (n) ctxs.set(String(dgtF(c, "id")), n.replace(/^@/, "").trim().toLowerCase().replace(/\s+/g, "-")); });
    const tags = new Map(); dgtCollection(data, ["tag", "tags"]).forEach((c) => { const n = name(c); if (n) tags.set(String(dgtF(c, "id")), n.replace(/^#/, "").trim().toLowerCase().replace(/\s+/g, "-")); });
    const areaKeyOf = (fid) => (fid != null && folders.has(String(fid)) ? ensureArea(p, folders.get(String(fid))) : null);
    const typeOf = (o) => { const t = dgtF(o, "type"); if (typeof t === "string" && !/^\d+$/.test(t)) return { task: 0, project: 1, checklist: 2, "checklist item": 3, checklistitem: 3 }[t.toLowerCase()] ?? 0; return Number(t || 0); };
    const projByDgt = new Map(), listByDgt = new Map();
    // pass 1: projects and checklists
    rawTasks.forEach((o) => {
      const ty = typeOf(o); const id = String(dgtF(o, "id"));
      if (ty === 1) {
        const n = name(o) || "Untitled project"; const pr = addProject(p, n, areaKeyOf(dgtF(o, "folder", "folder_id", "folderId")));
        const st = dgtStatus(o); if (st === "someday") pr.status = "someday"; if (dgtDone(o) || st === "cancelled") pr.status = "archived";
        if (dgtF(o, "note", "notes")) pr.notes = String(dgtF(o, "note", "notes"));
        projByDgt.set(id, pr);
      }
    });
    function dgtStatus(o) { const v = dgtF(o, "status"); if (v == null) return null; if (typeof v === "number" || /^\d+$/.test(String(v))) return DGT_STATUS[Number(v)] || null; return DGT_STATUS_WORD[String(v).toLowerCase()] || null; }
    function dgtDone(o) { const c = dgtF(o, "completed", "completed_date", "completedDate"); return c != null && c !== 0 && c !== "0" && c !== false && c !== "false"; }
    // pass 2: tasks + checklists
    rawTasks.forEach((o) => {
      const ty = typeOf(o); if (ty === 1 || ty === 3) return;
      const title = name(o); if (!title) { noTitle++; return; }
      const t = baseTask(p, title); t.importId = "dgt:" + String(dgtF(o, "id")); t.importIdKind = "dgt";
      const parent = dgtF(o, "parent", "parent_id", "parentId", "project", "project_id");
      const pr = parent != null ? projByDgt.get(String(parent)) : null;
      if (pr) t.projectKey = pr.key;
      else { if (parent != null && parent !== 0 && parent !== "0" && !listByDgt.has(String(parent))) orphans++; const ak = areaKeyOf(dgtF(o, "folder", "folder_id", "folderId")); if (ak) t.areaKey = ak; }
      const note = dgtF(o, "note", "notes", "description"); if (note) t.notes = String(note);
      const pri = Number(dgtF(o, "priority") || 0); t.priority = pri > 0 ? Math.min(4, Math.round(pri)) : 0;
      t.due = dgtDate(dgtF(o, "duedate", "due_date", "dueDate", "due"), bump);
      t.start = dgtDate(dgtF(o, "startdate", "start_date", "startDate", "start"), bump);
      dgtIds(dgtF(o, "context", "contexts", "context_id")).forEach((c) => { if (ctxs.has(c)) t.contexts.push(ctxs.get(c)); });
      dgtIds(dgtF(o, "tag", "tags", "tag_id")).forEach((c) => { if (tags.has(c)) t.tags.push(tags.get(c)); });
      if (dgtF(o, "starred", "star") === true || dgtF(o, "starred", "star") === 1 || dgtF(o, "starred", "star") === "1") t.starred = true;
      const st = dgtStatus(o);
      if (st === "cancelled") { t.status = "archived"; t.cancelled = true; }
      else if (st) t.status = st;
      else t.status = pr ? "next" : "inbox";
      if (dgtDone(o)) { t.status = "done"; const c = dgtF(o, "completed", "completed_date", "completedDate"); const ms = typeof c === "number" ? (c < 1e11 ? c * 1000 : c) : Date.parse(String(c)); t.completedAt = isFinite(ms) ? ms : null; }
      const created = dgtF(o, "created", "created_date"); if (created) { const ms = typeof created === "number" ? (created < 1e11 ? created * 1000 : created) : Date.parse(String(created)); if (isFinite(ms)) t.createdAt = ms; }
      const rep = dgtF(o, "repeat_new", "repeat", "repeatNew", "recurrence");
      if (rep && !/^(none|never|no repeat)$/i.test(String(rep).trim())) { const rule = dgtRepeat(rep); if (rule && (t.due || t.start)) t.recurrence = rule; else { badRepeat++; appendNotes(t, `DGT repeat: ${rep}`); } }
      if (ty === 2) { t.taskMode = "list"; listByDgt.set(String(dgtF(o, "id")), t); }
      p.tasks.push(t);
    });
    // pass 3: checklist items
    rawTasks.forEach((o) => {
      if (typeOf(o) !== 3) return;
      const list = listByDgt.get(String(dgtF(o, "parent", "parent_id", "parentId")));
      const title = name(o); if (!title) return;
      if (!list) { orphans++; const t = baseTask(p, title); t.status = dgtDone(o) ? "done" : "inbox"; p.tasks.push(t); return; }
      addStep(list, title, dgtDone(o));
    });
    if (badRepeat) p.warnings.push(`${plural(badRepeat, "repeat rule")} could not be mapped; the original text was kept in the description and the task imported once.`);
    if (badDate) p.warnings.push(`${plural(badDate, "date value")} could not be read and ${badDate === 1 ? "was" : "were"} skipped.`);
    if (noTitle) p.warnings.push(`${plural(noTitle, "item")} without a title skipped.`);
    if (orphans) p.warnings.push(`${plural(orphans, "item")} whose project or checklist was not found imported as standalone tasks.`);
    if (opts.existingIds) { const before = p.tasks.length; p.tasks = p.tasks.filter((t) => !opts.existingIds.has(t.importId)); if (before - p.tasks.length) p.warnings.push(`${plural(before - p.tasks.length, "task")} already imported earlier skipped.`); }
    return finish(p);
  }

  // ================================================================ MINDWTR CSV
  const MW_COLUMNS = ["title", "description", "status", "project", "section", "area", "contexts", "tags",
    "assigned to", "priority", "energy", "start date", "due date", "review date", "completed at",
    "cancelled at", "created at", "checklist", "location", "order", "id", "recurrence"];
  const MW_STATUSES = ["inbox", "next", "waiting", "someday", "reference", "done", "archived"];
  const MW_PRIORITY = { high: 3, medium: 2, low: 1, 1: 3, 2: 2, 3: 1, urgent: 4 };

  /** The value of a column of one row by its name: trimmed, "" when the file has no such column or it says null. */
  const mwColumn = (idx, row) => k => {
    if (!(k in idx)) return "";
    const v = String(row[idx[k]] == null ? "" : row[idx[k]]).trim();
    return /^null$/i.test(v) ? "" : v;
  };
  /** The header's column names Mindwtr does not write → a warning. */
  function mwUnknownColumns(header, p) {
    const unknown = [];
    header.forEach((h, i) => { const k = String(h).trim().toLowerCase(); if (k && !MW_COLUMNS.includes(k)) unknown.push(`column ${i + 1} (${String(h).trim()})`); });
    if (unknown.length) p.warnings.push(`${plural(unknown.length, "unknown column")} ignored: ${locList(unknown)}.`);
  }
  /** The import id of a row: its ID, or a fingerprint of the file and the row. Null (and counted) for a repeated ID or a
   *  row that was imported before. */
  function mwIdentity(st, col, rowNo) {
    const id = "id" in st.idx && col("id");
    if (!id) {
      const fp = `fp:${st.docHash}:${rowNo}`; if (!st.existingFps.has(fp)) return { importId: fp, importIdKind: "fingerprint" };
      st.skippedExisting++; return null;
    }
    if (st.seenIds.has(id)) { st.dupIds++; return null; }
    st.seenIds.add(id);
    if (!st.existingIds.has(id)) return { importId: id, importIdKind: "id" };
    st.skippedExisting++; return null;
  }
  /** Project, section and area; a section without a project is counted and dropped. */
  function mwPlace(st, t, col) {
    const projectName = col("project"), areaName = col("area"), sectionName = col("section");
    const areaKey = areaName ? ensureArea(st.p, areaName) : undefined;
    if (!projectName) { if (areaKey) t.areaKey = areaKey; if (sectionName) st.orphanSection++; return; }
    const pr = ensureProject(st.p, projectName, areaKey);
    t.projectKey = pr.key; if (sectionName) t.sectionKey = ensureSection(pr, sectionName);
  }
  const mwNames = (text, sigil) => uniqLower(text.split(/[,;]/).map((x) => x.trim().replace(sigil, "")));
  /** Dates and status; without a status it follows from the completion dates and the project. */
  function mwStatus(st, t, col, rowNo) {
    const date = (k, instant) => {
      const raw = col(k); if (!raw) return null;
      const d = parseDate(raw, "YMD"); if (!d) { st.badDates.push(`row ${rowNo} column ${st.idx[k] + 1}`); return null; }
      return instant ? d.ms : d.value;
    };
    t.start = date("start date"); t.due = date("due date"); t.reviewAt = date("review date");
    const completedAt = date("completed at", true), cancelledAt = date("cancelled at", true), createdAt = date("created at", true);
    if (createdAt != null) t.createdAt = createdAt;
    const s = col("status").toLowerCase();
    if (!s) t.status = cancelledAt != null ? "archived" : completedAt != null ? "done" : col("project") ? "next" : "inbox";
    else if (MW_STATUSES.includes(s)) t.status = s;
    else { t.status = "inbox"; st.badStatus++; }
    if (cancelledAt != null && t.status === "archived") { t.cancelled = true; t.archivedAt = cancelledAt; t.completedAt = null; }
    else if (completedAt != null && (t.status === "done" || t.status === "archived")) t.completedAt = completedAt;
  }
  /** Checklist lines ("[x] item", one per line or split by |) as steps. */
  function mwSteps(t, checklist) {
    for (let item of checklist.split(/\r\n|\n|\r|\|/)) {
      item = item.trim(); if (!item) continue;
      const m = /^\[([ xX]?)\]\s*/.exec(item);
      addStep(t, m ? item.slice(m[0].length) : item, !!(m && /x/i.test(m[1])));
    }
    if (checklist && t.steps.length) t.taskMode = "list";
  }
  /** One row of the file → a task in the plan, or a count of why not. */
  function mwRow(st, row, rowNo) {
    const col = mwColumn(st.idx, row), title = col("title"); if (!title) { st.noTitle++; return; }
    const id = mwIdentity(st, col, rowNo); if (!id) return;
    const t = Object.assign(baseTask(st.p, title), id); t.notes = col("description");
    mwPlace(st, t, col);
    t.contexts = mwNames(col("contexts"), /^@/); t.tags = mwNames(col("tags"), /^#/); t.assignee = col("assigned to");
    t.priority = MW_PRIORITY[col("priority").toLowerCase()] || 0;
    const energy = col("energy").toLowerCase(); t.energy = ["low", "medium", "high"].includes(energy) ? energy : null;
    mwStatus(st, t, col, rowNo); mwSteps(t, col("checklist"));
    t.location = col("location"); const order = parseFloat(col("order")); t.order = Number.isFinite(order) ? order : null;
    const rule = col("recurrence"), res = rule && rruleToRule(rule);
    if (res && res.rule) t.recurrence = res.rule; else if (res) st.badRecur.push(rowNo);
    st.p.tasks.push(t);
  }
  /** What could not be taken over as it was. */
  function mwWarnings({ p, badStatus, orphanSection, badRecur, badDates, dupIds, noTitle, skippedExisting }) {
    const warn = (n, text) => { if (n) p.warnings.push(text()); };
    warn(badStatus, () => `${plural(badStatus, "status", "statuses")} could not be mapped and were imported to Inbox.`);
    warn(orphanSection, () => `${plural(orphanSection, "Section value")} ignored because the row had no Project.`);
    warn(badRecur.length, () => `${plural(badRecur.length, "Recurrence rule")} could not be understood; those tasks arrived without a repeat (rows ${badRecur.slice(0, 3).join(", ")}${badRecur.length > 3 ? ", …" : ""}).`);
    warn(badDates.length, () => `${plural(badDates.length, "date value")} could not be parsed and ${badDates.length === 1 ? "was" : "were"} skipped: ${locList(badDates)}.`);
    warn(dupIds, () => `${plural(dupIds, "row")} dropped because the ID repeated an earlier row.`);
    warn(noTitle, () => `${plural(noTitle, "row")} with an empty title skipped.`);
    warn(skippedExisting, () => `${plural(skippedExisting, "row")} skipped because ${skippedExisting === 1 ? "it was" : "they were"} already imported.`);
  }
  /**
   * Mindwtr CSV import.
   * ctx: { existingIds:Set, existingFingerprints:Set, fileName? }
   * Each task carries `importId` (ID value or "fp:<hash>:<row>") and `importIdKind` ("id"|"fingerprint");
   * the app stores these to make re-imports idempotent.
   */
  function mindwtrCSV(text, ctx = {}) {
    text = stripBOM(String(text || ""));
    const rows = parseCSV(text), hi = rows.findIndex((r) => !isBlankRow(r)); if (hi < 0) return { error: "The CSV file is empty." };
    const idx = headerIndex(rows[hi]); if (!("title" in idx)) return { error: "The CSV has no Title column." };
    const p = newPlan(); if (rows.unclosed) p.warnings.push("The CSV ended with an unclosed quoted field and was imported best-effort.");
    mwUnknownColumns(rows[hi], p);
    const st = {
      p, idx, docHash: fnv1a((ctx.fileName ? ctx.fileName + "\n" : "") + text), seenIds: new Set(),
      existingIds: ctx.existingIds || new Set(), existingFps: ctx.existingFingerprints || new Set(),
      badStatus: 0, orphanSection: 0, noTitle: 0, dupIds: 0, skippedExisting: 0, badDates: [], badRecur: [],
    };
    for (let ri = hi + 1; ri < rows.length; ri++) if (!isBlankRow(rows[ri])) mwRow(st, rows[ri], ri + 1);
    mwWarnings(st);
    return finish(p);
  }

  const MW_HEADER = ["ID", "Title", "Description", "Status", "Project", "Section", "Area", "Contexts", "Tags",
    "Assigned To", "Priority", "Energy", "Start Date", "Due Date", "Review Date", "Completed At",
    "Cancelled At", "Created At", "Checklist", "Location", "Order", "Recurrence"];
  const PRIO_WORD = ["", "low", "medium", "high", "urgent", "urgent"];

  /** Export live (non-deleted) tasks as Mindwtr CSV. Sections may live in project.sections
   *  ([{id,title}]) or in a top-level `sections` array ([{id, projectId, title}]). */
  function toMindwtrCSV(data) {
    const { tasks = [], projects = [], areas = [], sections = [] } = data || {};
    const proj = new Map(projects.map((x) => [x.id, x]));
    const area = new Map(areas.map((x) => [x.id, x]));
    const sec = new Map();
    for (const pr of projects) for (const s of pr.sections || []) sec.set(s.id, s.title || s.name);
    for (const s of sections) sec.set(s.id, s.title || s.name);
    const iso = (ms) => (ms == null ? "" : new Date(ms).toISOString());
    const out = [MW_HEADER];
    for (const t of tasks) {
      if (t.deletedAt) continue;
      const pr = t.projectId ? proj.get(t.projectId) : null;
      const ar = pr ? (pr.areaId ? area.get(pr.areaId) : null) : t.areaId ? area.get(t.areaId) : null;
      let rec = "";
      if (t.recurrence && typeof Recur !== "undefined" && Recur.toRRule) {
        try {
          rec = String(Recur.toRRule(t.recurrence) || "").replace(/^RRULE:/i, "");
          if (rec && t.recurrence.strategy === "fluid" && !/X-MINDWTR-STRATEGY/i.test(rec)) rec += ";X-MINDWTR-STRATEGY=FLUID";
        } catch (e) { rec = ""; }
      }
      out.push([
        t.id, t.title, t.notes || "", t.status || "", pr ? pr.name : "", t.sectionId ? sec.get(t.sectionId) || "" : "",
        ar ? ar.name : "", (t.contexts || []).map((c) => "@" + c).join(", "), (t.tags || []).map((c) => "#" + c).join(", "),
        t.assignee || "", PRIO_WORD[t.priority || 0] || "", t.energy || "",
        t.start || "", t.due || "", t.reviewAt || "",
        t.cancelled ? "" : iso(t.completedAt),
        t.cancelled ? iso(t.archivedAt != null ? t.archivedAt : t.updatedAt != null ? t.updatedAt : t.completedAt) : "",
        iso(t.createdAt),
        (t.steps || []).map((s) => `[${s.done ? "x" : " "}] ${s.text}`).join("\n"),
        t.location || "", t.order != null ? String(t.order) : "", rec,
      ]);
    }
    return toCSVText(out, ",");
  }

  // ================================================================ GENERIC CSV (Vikunja-style)
  const FIELD_PATTERNS = [
    ["title", /^(title|task|task name|name|summary|subject|content|todo|item)$/i],
    ["description", /desc|note|detail|body|comment/i],
    ["due", /due|deadline/i],
    ["start", /start|begin/i],
    ["end", /^end|finish|until/i],
    ["priority", /prio|importance|urgency/i],
    ["labels", /label|tag|categor/i],
    ["project", /project|list|folder|board|group/i],
    ["reminder", /remind|alert|alarm/i],
    ["assignee", /assign|owner|responsible/i],
    ["done", /done|complete|status|finished|checked/i],
    ["title", /title|task|name/i],
  ];
  /** Columns never auto-mapped (ids, e-mail addresses, bookkeeping dates): Asana's "Task ID" must not become the title. */
  const SKIP_HEADER = /(^|[\s_-])(id|gid|key|url|e-?mail)$|^(created|modified|last modified|updated)( at| on| date)?$|^parent/i;
  const looksDate = (v) => /^\d{4}-\d{1,2}-\d{1,2}|^\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}/.test(v);

  /** The date order ("YMD", "DMY" or "MDY") a column of dates uses, counted over its values (a part over 12 decides). */
  function detectDateFormat(values, delimiter) {
    let dmy = 0, mdy = 0, ymdN = 0;
    for (const v of values) {
      const m = /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})/.exec(v);
      if (!m) continue;
      if (m[1].length === 4) { ymdN++; continue; }
      if (+m[1] > 12) dmy++;
      else if (+m[2] > 12) mdy++;
    }
    if (dmy || mdy) return dmy >= mdy ? "DMY" : "MDY";
    if (ymdN) return "YMD";
    // ambiguous: semicolon/tab files usually come from European locales
    return delimiter === "," ? "MDY" : "DMY";
  }

  /** -> {delimiter, headers, rows (first 200 raw rows incl. header), allRows, suggestedMap, dateFormat}. opts.skipRows drops
   * that many non-blank lines first (a title or export note above the header), so the delimiter, columns and date order are
   * detected on the rest (round 11, Vikunja bug 2). */
  function csvDetect(text, opts) {
    const skip = Math.max(0, Math.min(50, (opts && opts.skipRows) | 0));
    if (skip) { const lines = String(text || "").split(/\r\n|\n|\r/); let n = 0, k = 0; while (k < lines.length && n < skip) { if (lines[k].trim()) n++; k++; } text = lines.slice(k).join("\n"); }
    const delimiter = detectDelimiter(text);
    const all = parseCSV(text, delimiter).filter((r) => !isBlankRow(r));
    const headers = (all[0] || []).map((h) => String(h).trim());
    const data = all.slice(1);
    const used = new Set();
    const suggestedMap = {};
    headers.forEach((h, i) => { suggestedMap[i] = "ignore"; });
    // pattern by pattern, so an exact "Name" column wins the title over a loose match earlier in the row ("Task ID")
    for (const [field, re] of FIELD_PATTERNS) {
      if (used.has(field)) continue;
      const i = headers.findIndex((h, j) => suggestedMap[j] === "ignore" && !SKIP_HEADER.test(h) && re.test(h));
      if (i >= 0) { suggestedMap[i] = field; used.add(field); }
    }
    const colValues = (i) => data.slice(0, 200).map((r) => String(r[i] == null ? "" : r[i]).trim()).filter(Boolean);
    // value-shape fallbacks
    headers.forEach((h, i) => {
      if (suggestedMap[i] !== "ignore") return;
      const vals = colValues(i);
      if (!vals.length) return;
      if (!used.has("due") && vals.every(looksDate)) { suggestedMap[i] = "due"; used.add("due"); }
    });
    if (!used.has("title")) {
      const i = headers.findIndex((h, j) => suggestedMap[j] === "ignore" && !SKIP_HEADER.test(h) && colValues(j).some((v) => !looksDate(v) && isNaN(+v)));
      if (i >= 0) { suggestedMap[i] = "title"; used.add("title"); }
    }
    const dateVals = [];
    headers.forEach((h, i) => { if (["due", "start", "end", "reminder"].includes(suggestedMap[i])) dateVals.push(...colValues(i)); });
    return {
      delimiter, headers, rows: all.slice(0, 200), allRows: all, suggestedMap,
      dateFormat: detectDateFormat(dateVals, delimiter),
    };
  }

  const PRIO_TEXT = { none: 0, unset: 0, low: 1, medium: 2, normal: 2, high: 3, urgent: 4, "do now": 5, donow: 5 };
  const DONE_RE = /^(true|yes|y|1|done|completed|complete|x|✓)$/i;

  /** rows: raw rows (as from parseCSV); opts {map:{colIndex:field}, skipRows, dateFormat, hasHeader, now} */
  function csvBuild(rows, opts = {}) {
    const map = opts.map || {};
    const fmt = opts.dateFormat || "YMD";
    const now = opts.now || new Date();
    const cols = {};
    for (const [i, f] of Object.entries(map)) if (f && f !== "ignore" && !(f in cols)) cols[f] = +i;
    if (!("title" in cols)) return { error: "Map at least one column to Title." };
    let data = (rows || []).slice(opts.skipRows || 0);
    if (opts.hasHeader !== false) data = data.slice(1);
    data = data.filter((r) => !isBlankRow(r));
    const p = newPlan();
    const get = (r, f) => (f in cols ? String(r[cols[f]] == null ? "" : r[cols[f]]).trim() : "");
    // projects
    const projVals = data.map((r) => get(r, "project"));
    const distinct = uniqLower(projVals.filter(Boolean));
    let single = null;
    if (!("project" in cols) || distinct.length <= 1) {
      const nm = distinct.length === 1 && projVals.every((v) => v) ? projVals.find(Boolean) : "Imported from CSV";
      single = addProject(p, nm);
    }
    let badDate = 0, noTitle = 0, badReminder = 0;
    const d = (raw) => {
      if (!raw) return null;
      const x = parseDate(raw, fmt, { now });
      if (!x) badDate++;
      return x;
    };
    for (const r of data) {
      const title = get(r, "title");
      if (!title) { noTitle++; continue; }
      const t = baseTask(p, title);
      t.projectKey = single ? single.key : ensureProject(p, get(r, "project") || "Imported from CSV").key;
      t.status = "next";
      t.notes = get(r, "description");
      for (const f of ["due", "start", "end"]) { const x = d(get(r, f)); if (x) t[f] = x.value; }
      const pv = get(r, "priority").toLowerCase();
      if (pv) {
        const n = /^\d+$/.test(pv) ? Math.min(5, Math.max(0, +pv)) : PRIO_TEXT[pv];
        t.priority = n == null ? 0 : n;
      }
      t.tags = uniqLower(get(r, "labels").split(",").map((x) => x.trim().replace(/^#/, "")));
      const dv = get(r, "done");
      if (DONE_RE.test(dv)) { t.status = "done"; t.completedAt = now.getTime(); }
      else if (dv && looksDate(dv)) { // "Completed At" (Asana, ClickUp): a date means done on that day
        const x = parseDate(dv, fmt, { now });
        t.status = "done"; t.completedAt = x ? new Date(x.value.length > 10 ? x.value : x.value + "T12:00").getTime() : now.getTime();
      }
      const av = get(r, "assignee");
      if (av) t.assignee = av.split(/(?:(?<!\s)\s+)?[,;]\s*/)[0];
      const rem = get(r, "reminder");
      if (rem) {
        const x = d(rem);
        if (x && x.kind === "datetime") t.reminders.push({ id: `${t.key}-r1`, type: "abs", at: x.value });
        else if (x) badReminder++;
      }
      p.tasks.push(t);
    }
    if (badDate) p.warnings.push(`${plural(badDate, "date value")} could not be parsed with the selected date format.`);
    if (badReminder) p.warnings.push(`${plural(badReminder, "reminder")} skipped because ${badReminder === 1 ? "it has" : "they have"} no time of day.`);
    if (noTitle) p.warnings.push(`${plural(noTitle, "row")} without a title skipped.`);
    return finish(p);
  }

  // ================================================================ BACKUP
  const BACKUP_VERSION = 2;

  /** Validate a Trellis JSON backup (string or object). -> {ok, error?, warnings, summary, data} */
  function backup(json, opts = {}) {
    let data = json;
    if (typeof json === "string") {
      const r = SJ.parse(stripBOM(json), { maxDepth: 1024 }); if (!r.ok) return { ok: false, error: "The file is not valid JSON." }; data = r.value; // no prototype keys (wave 11), depth and size capped
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "The backup must be a JSON object." };
    if (!Array.isArray(data.tasks)) return { ok: false, error: "The backup has no tasks list." };
    { const c = IN.check(data, BACKUP_IN, { maxDepth: 1024, maxNodes: 2e7, maxChars: 256 * 1048576 }); if (!c.ok) { IN.accept("import.backup", data, BACKUP_IN, { maxDepth: 1024, maxNodes: 2e7, maxChars: 256 * 1048576 }); return { ok: false, error: `The backup was refused: ${c.path || "its shape"} is not what a Trellis backup holds.` }; } data = c.value; }
    if (data.projects != null && !Array.isArray(data.projects)) return { ok: false, error: "The backup's projects field is not a list." };
    for (const k of ["areas", "sections"]) if (data[k] != null && !Array.isArray(data[k])) return { ok: false, error: `The backup's ${k} field is not a list.` };
    if (data.settings != null && (typeof data.settings !== "object" || Array.isArray(data.settings))) return { ok: false, error: "The backup's settings field is not an object." };
    for (const [k, list] of [["tasks", data.tasks], ["projects", data.projects || []]]) {
      for (let i = 0; i < list.length; i++) {
        const x = list[i];
        if (!x || typeof x !== "object" || x.id == null || x.id === "") return { ok: false, error: `${k}[${i}] has no id.` };
        const name = k === "tasks" ? x.title : x.name != null ? x.name : x.title;
        if (typeof name !== "string") return { ok: false, error: `${k}[${i}] has no ${k === "tasks" ? "title" : "name"}.` };
      }
    }
    const warnings = [];
    // CU-01: a record whose id can't be one (js/core/ids.js isId: white space, control characters, quotes, backticks, < > &,
    // over 200 characters, not text) is left out, as the store seam would refuse it
    for (const k of ["tasks", "projects"]) if (data[k]) {
      const keep = data[k].filter(x => typeof x.id === "string" && x.id.length <= 200 && !/[\s\u0000-\u001f\u007f-\u009f"'`<>&]/.test(x.id));
      if (keep.length < data[k].length) { warnings.push(`${plural(data[k].length - keep.length, k === "tasks" ? "task" : "project")} with an unusable id left out.`); data[k] = keep; }
    }
    const expected = opts.expectedVersion != null ? opts.expectedVersion : BACKUP_VERSION;
    if (data.version == null) warnings.push("The backup has no version number.");
    else if (data.version !== expected) warnings.push(`Backup version ${data.version} differs from the app's version ${expected}.`);
    const live = (l) => (l || []).filter((x) => !x.deletedAt).length;
    const summary = {
      version: data.version == null ? null : data.version,
      exportedAt: data.exportedAt || data.lastModified || null,
      tasks: live(data.tasks), projects: live(data.projects), areas: live(data.areas),
      deletedTasks: data.tasks.length - live(data.tasks),
      doneTasks: data.tasks.filter((t) => !t.deletedAt && t.status === "done").length,
      hasSettings: !!data.settings,
    };
    // wave 11: document pages and slip-box notes (pages with a `zk` note, js/notes/zettel.js) travel in settings.pages
    const pg = data.settings && data.settings.pages && typeof data.settings.pages === "object" && !Array.isArray(data.settings.pages) ? Object.values(data.settings.pages) : Array.isArray(data.pages) ? data.pages : data.pages && typeof data.pages === "object" ? Object.values(data.pages) : [];
    const livePg = pg.filter(p => p && typeof p === "object" && !p.deletedAt && !(p.zk && p.zk.box));
    summary.notes = livePg.filter(p => p.zk && typeof p.zk === "object").length;
    summary.pages = livePg.length - summary.notes;
    return { ok: true, warnings, summary, data };
  }

  const isRecordList = (v) => Array.isArray(v) && v.every((x) => x && typeof x === "object" && x.id != null);

  /** Merge two backups like sync: per id the newer updatedAt wins (ties keep local);
   *  records deleted locally stay deleted. -> {data, stats:{added, updated, byCollection}} */
  function mergeBackupWithStats(local, incoming) {
    local = local || {}; incoming = incoming || {};
    const data = Object.assign({}, local);
    const stats = { added: 0, updated: 0, byCollection: {} };
    const keys = new Set([...Object.keys(local), ...Object.keys(incoming)]);
    for (const k of keys) {
      const a = local[k], b = incoming[k];
      if (!isRecordList(b)) continue;
      if (a == null) { data[k] = b.slice(); stats.byCollection[k] = { added: b.length, updated: 0 }; if (k === "tasks") stats.added += b.length; continue; }
      if (!isRecordList(a)) continue;
      const out = a.slice();
      const pos = new Map(out.map((x, i) => [String(x.id), i]));
      let added = 0, updated = 0;
      for (const rec of b) {
        const i = pos.get(String(rec.id));
        if (i == null) { pos.set(String(rec.id), out.length); out.push(rec); added++; continue; }
        const mine = out[i];
        if (mine.deletedAt) continue;
        if ((rec.updatedAt || 0) > (mine.updatedAt || 0)) { out[i] = rec; updated++; }
      }
      data[k] = out;
      stats.byCollection[k] = { added, updated };
      if (k === "tasks") { stats.added += added; stats.updated += updated; }
    }
    return { data, stats };
  }
  const mergeBackup = (local, incoming) => mergeBackupWithStats(local, incoming).data;

  return {
    parseCSV, detectDelimiter, detectDateFormat, toCSVText, formulaLike, parseDate,
    todoist, ticktick, mindwtrCSV, toMindwtrCSV, dgtGTD,
    csvDetect, csvBuild, backup, mergeBackup, mergeBackupWithStats, tidy,
    kit: { pad2, plural, appendNotes, isBlankRow }, // shared with js/io/importers-more.js and js/integrations/jira-omni.js
  };
})();
if (typeof module !== "undefined") module.exports = Importers;
