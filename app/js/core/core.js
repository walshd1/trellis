/* Trellis core, part 1 of 5, DOM and date helpers ($, $$, esc, fmtDate, fmtDateCal …), newId, the icons, the shared
 * helpers (CONTRACT.md section 5 "Shared helpers") and the priority helpers. The other parts, in load order: core-state.js
 * (settings defaults, S, the AI gate), core-persist.js (persistence, initBackend), core-tasks.js (task commands, activity)
 * and core-projects.js (project commands, the sweep, toasts); the five were one file (clean code audit CORE-03 step 2).
 * Loaded by a classic script tag in index.html after engine.js, recur.js, the parser, version.js, storage.js, ids.js and
 * store.js, before the other core parts, ui-base.js and the feature files. No ACT handlers.
 * Tests: test/helpers.test.js, test/ids.test.js, test/calendar-display-dates.test.js, test/html-tag.test.js, test/contract.test.js,
 * test/globals.smoke.js, test/ui-flows.smoke.js. */
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const newId = () => TrellisIds.newId(); // ids.js: 16 random characters; older ids stay valid
const pad = Engine.pad; // "7" → "07" (one declaration, in js/core/engine.js)
const ymd = Engine.ymd, stamp = Engine.stamp, addDays = Engine.addDays, dateOf = Engine.dateOf, hasTime = Engine.hasTime;
/** Today's date. With Settings → "Start of next day" (Super Productivity) set after midnight, the day only turns over then. */
const sondMin = () => { let m = null; try { m = S.settings && /^(\d{1,2}):(\d{2})$/.exec(S.settings.startOfNextDay || ""); } catch (e) { /* S not set up yet */ } const v = m ? +m[1] * 60 + +m[2] : 0; return v > 0 && v < 720 ? v : 0; };
/** Wall-clock "now" in Settings → Time zone (js/i18n/languages.js tzWallNow; default = this device's zone). See CONTRACT.md. */
const wallNow = () => { try { if (typeof tzWallNow === "function") return tzWallNow(); } catch (e) { /* fall back to the device clock */ } return new Date(); };
const today = () => { const off = sondMin(); const n = wallNow(); return ymd(off ? new Date(n.getTime() - off * 60000) : n); };
const nowStr = () => stamp(wallNow());
const parseYmd = Engine.parseYmd; // "YYYY-MM-DD…" → local midnight Date (js/core/engine.js)
const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
/** Add n months to a YYYY-MM-DD date, keeping the day but clamping it to the target month's last day (Jan 31 + 1 → Feb
 * 28/29). */
const addMonths = (s, n) => { const d = parseYmd(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return ymd(d); };
const norm = s => String(s || "").toLowerCase().replace(/[\s_\-]+/g, "");
const clone = o => JSON.parse(JSON.stringify(o));
/* ---------- shared helpers (CONTRACT.md section 5 "Shared helpers"; tests: test/helpers.test.js HLP-xx). One declaration each:
   use these instead of a file's own copy. ---------- */
/** A Promise that resolves after ms milliseconds. */
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Whether o has its own property k (safe on null, on null-prototype objects and on objects that shadow hasOwnProperty). */
const hasOwn = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
/** A non-null object that is not an array (a JSON object). */
const isPlainObj = o => !!o && typeof o === "object" && !Array.isArray(o);
/** Lower-case text of any value (null and undefined → ""); lcTrim also trims. */
const lc = s => String(s ?? "").toLowerCase();
const lcTrim = s => lc(s).trim();
/** "HH:MM" (anything after the minutes is ignored) → minutes after midnight, or null. */
const hmToMin = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; };
/** clone() that lets undefined through (a deep copy of JSON data). */
const cloneOpt = o => (o === undefined ? undefined : clone(o));
/** A localStorage value parsed as JSON (SafeJSON), or d when it is missing, unreadable or not JSON. */
const lsGetJSON = (k, d) => { try { const v = SafeJSON.or(localStorage.getItem(k), null); return v == null ? d : v; } catch (e) { return d; } };
/** Store v under k as JSON. null / undefined remove the key, unless keepNull (then "null" is stored); storage errors are ignored. */
const lsSetJSON = (k, v, keepNull) => { try { if (v == null && !keepNull) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v ?? null)); } catch (e) { /* private mode or full */ } };
/** Base64 of bytes (Uint8Array, ArrayBuffer or array), in chunks so large files don't overflow the call stack. */
const b64FromBytes = b => { const u = b instanceof Uint8Array ? b : new Uint8Array(b); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
/** Bytes of base64 or base64url text (padding optional). Throws on text that is not base64. */
const bytesFromB64 = s => { const p = String(s).replace(/-/g, "+").replace(/_/g, "/").replace(/(?<!=)=+$/, ""); return Uint8Array.from(atob(p + "===".slice((p.length + 3) % 4)), c => c.charCodeAt(0)); };
/** Base64 of text as UTF-8, and back. */
const b64FromText = s => b64FromBytes(new TextEncoder().encode(String(s)));
const textFromB64 = s => new TextDecoder().decode(bytesFromB64(s));
/** Whether the page runs inside claude.ai (window.claude.use is there). */
const isClaudeHost = () => { const c = window.claude; return !!(c && c.use && c.use.call); };
/** Whether el takes typed text (an input, text area, select or editable element). Unlike typingIn(el) (js/core/ui-base.js) it asks about el itself. */
const isTypingEl = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "") || !!el.isContentEditable);
/** The project whose page is open (route project-<id>), or null. */
const curProject = () => { const m = /^project-(.+)$/.exec(S.route || ""); return (m && S.projects[m[1]]) || null; };
/** The task the keyboard is on (js/core/main.js kbTask), else the open one, or null. */
const curTask = () => { let t = null; try { t = kbTask(); } catch (e) { /* js/core/main.js not loaded yet */ } return t || (S.openId && S.tasks[S.openId]) || null; };
/** Put a Settings section under a category (js/review/flows.js SETTINGS_CATEGORY_OF; nothing before flows.js has loaded). */
const settingsCategory = (id, c) => { const m = window.SETTINGS_CATEGORY_OF; if (m) m[id] = c; };
/** Redraw the open Settings page once, after the current task (several calls in a row draw once). */
let rsT = 0;
const refreshSettingsSoon = () => { clearTimeout(rsT); rsT = setTimeout(() => { if (window.refreshSettings) window.refreshSettings(); }, 0); };
/** Redraw the open Settings page now (js/review/flows.js window.refreshSettings; nothing off the Settings page or before flows.js
 *  has loaded), so callers need no typeof guard. At once from the user's own click or key; from a promise, timer or a script's
 *  load the redraw is batched into the next frame (several calls draw once). */
const refreshSettingsPage = () => { if (window.refreshSettings) window.refreshSettings(); };
/** The usual helpers of a Settings module with a state object W ({msg: {}}) and a prefix p (strings, CSS, storage fallback):
 *  {META() (device meta: TrellisStorage.meta, else localStorage under "<p>-"), refresh() (Settings, else the body), say(k, msg,
 *  kind) (a status line under key k, then refresh), msgHTML(k), cat(id, c) (settingsCategory), deviceId()}. */
const settingsKit = (W, p) => {
  const ls = { get: (k, d) => lsGetJSON(p + "-" + k, d), set: (k, v) => lsSetJSON(p + "-" + k, v, true) };
  const META = () => (window.TrellisStorage && TrellisStorage.meta) || ls;
  const refresh = () => { if (window.refreshSettings) window.refreshSettings(); else renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} ${p}-msg" role="status" data-${p}-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const deviceId = () => (window.TrellisStorage && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser");
  return { META, refresh, say, msgHTML, cat: settingsCategory, deviceId };
};
/** Save a file the user asked for: through claude.ai's downloads capability (CAP.downloads) where there is one, else a
 *  download link. data: string, bytes or Blob. → Promise<boolean> (false when it was not saved); the caller says so. */
const saveDownload = (filename, data, type) => {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (CAP.downloads && CAP.downloads.save) return Promise.resolve(CAP.downloads.save(typeof data === "string" ? { filename, data, mimeType: type } : new File([blob], filename, { type }))).then(() => true, () => false);
  try { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); return Promise.resolve(true); } catch (e) { return Promise.resolve(false); }
};
/* ---------- end of shared helpers ---------- */
const ctx = () => Object.assign(Engine.ctxOf(wallNow(), S.settings), { vs: VS });

/** A date for rows: today / tomorrow / yesterday, the weekday within the next week, else the chosen calendar system or
 * date format, else a short month-day (with the year when it is not this year). */
function fmtDate(s) {
  if (!s) return "";
  const n = diffDays(today(), s);
  if (n === 0) return tx("ix.today"); if (n === 1) return tx("ix.tomorrow"); if (n === -1) return tx("ix.yesterday");
  const d = parseYmd(s);
  if (n > 1 && n < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  const c = fmtDateCal(s); if (c) return c;
  if (typeof fmtDateCustom === "function" && S.settings.dateFormat) return fmtDateCustom(s); // Settings → Date format (js/views/view-options.js)
  const o = { month: "short", day: "numeric" }; if (d.getFullYear() !== wallNow().getFullYear()) o.year = "numeric";
  return d.toLocaleDateString(undefined, o);
}
/** Settings → Calendar system, display only (null: Gregorian, or the ISO Date format). o: Intl options; none: the short
 * date, or the dmy/mdy/dmon Date format on that calendar's numbers. */
const CALF = {};
/** Format a date in the chosen non-Gregorian calendar system (formatters cached by calendar and options). */
function fmtDateCal(s, o) {
  const cal = S.settings && S.settings.calendarSystem, f = S.settings.dateFormat; if (!s || !cal || cal === "gregory" || (!o && f === "iso")) return null;
  const n = !o && /^(dmy|mdy|dmon)$/.test(f || ""), k = cal + (o ? JSON.stringify(o) : f);
  try {
    const F = CALF[k] || (CALF[k] = new Intl.DateTimeFormat(undefined, Object.assign({ calendar: cal }, o || { year: "numeric", month: n && f !== "dmon" ? "2-digit" : "short", day: n && f !== "dmon" ? "2-digit" : "numeric" })));
    if (!n) return F.format(parseYmd(s));
    const p = {}; F.formatToParts(parseYmd(s)).forEach(x => { p[x.type] = x.value; }); const Y = (cal === "japanese" ? p.era + " " : "") + (p.year || p.relatedYear);
    return f === "dmy" ? `${p.day}/${p.month}/${Y}` : f === "mdy" ? `${p.month}/${p.day}/${Y}` : `${p.day} ${p.month} ${Y}`;
  } catch (e) { return null; }
}
/** A date with Intl options o on the Calendar system (else Gregorian): calendar headers, Upcoming / Forecast day subtitles. */
const calLong = (d, o) => fmtDateCal(d, o) || parseYmd(d).toLocaleDateString(undefined, o);
/** An "HH:MM" time in the user's locale (hour and minutes). */
function fmtTime(t) { if (!t) return ""; const [h, m] = t.split(":").map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }
function fmtWhen(s) { if (!s) return ""; return fmtDate(s) + (hasTime(s) ? " " + fmtTime(s.slice(11, 16)) : ""); }
/** A time estimate in minutes as 25m / 1h / 1h30m; above 4 hours "4h+" unless the estimate style is exact. */
function fmtEst(m) { if (!(m = +m)) return ""; if (m > 240 && S.settings.estimateStyle !== "exact") return "4h+"; return m >= 60 ? (m % 60 ? `${Math.floor(m / 60)}h${m % 60}m` : `${m / 60}h`) : `${m}m`; }
function fmtSize(b) { if (b == null) return ""; return b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`; }
/** "today", "yesterday" or "N days ago" for a time in ms. */
function fmtAgo(ms) { const d = Math.floor((Date.now() - ms) / 864e5); return d <= 0 ? tx("ix.agoToday") : d === 1 ? tx("ix.agoYesterday") : tx("ix.agoDays", { count: d }); }

const ICONS = {
  inbox: '<path d="M3 13h5l1.5 2.5h5L16 13h5"/><path d="M5.5 5h13L21 13v6H3v-6z"/>',
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h4.5v-5.5h3V20H18V9.5"/>',
  import: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 15v5h14v-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1"/>',
  today: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="1.6"/>',
  upcoming: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  focus: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  next: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  wait: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  someday: '<path d="M7 18.5h10a4 4 0 0 0 .4-8A6 6 0 0 0 6 11.6a3.5 3.5 0 0 0 1 6.9z"/>',
  ref: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>',
  review: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
  chart: '<path d="M4 20V11M10 20V5M16 20v-6M2.5 20h19"/>',
  filter: '<path d="M3.5 5h17l-6.5 7.5V19l-4 2v-8.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  repeat: '<path d="M17 2.5l3 3-3 3"/><path d="M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3"/><path d="M20 13v1.5a4 4 0 0 1-4 4H4"/>',
  note: '<path d="M6 3.5h9l3.5 3.5V20.5H6z"/><path d="M9 11h6M9 14.5h6M9 18h3"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  kanban: '<rect x="3.5" y="4" width="4.5" height="16" rx="1"/><rect x="9.75" y="4" width="4.5" height="10" rx="1"/><rect x="16" y="4" width="4.5" height="13" rx="1"/>',
  table: '<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M3 9.5h18M3 14.5h18M9 4.5v15"/>',
  gantt: '<path d="M4 6h8M8 12h11M6 18h7"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.5l2 2.2h8.5A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  bolt: '<path d="M13 2.5L4.5 13.5h6.5l-1 8 8.5-11H12z"/>',
  steps: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M3.5 6l1 1 1.8-2M3.5 12l1 1 1.8-2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', arrowr: '<path d="M9 6l6 6-6 6"/>', arrowd: '<path d="M6 9l6 6 6-6"/>', play: '<path d="M7 5v14l11-7z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12h4"/>',
  done: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12.3l2.7 2.7L16 9.5"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
  clip: '<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  hourglass: '<path d="M7 3h10M7 21h10M8 3c0 4 8 5 8 9s-8 5-8 9M16 3c0 4-8 5-8 9s8 5 8 9"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11h14V8M10 12h4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  board: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5"/>',
  tag: '<path d="M3 12V4h8l9 9-8 8z"/><circle cx="7.5" cy="8" r="1.3"/>', at: '<circle cx="12" cy="12" r="3.5"/><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.3 6.7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', sweep: '<path d="M14 4l6 6M4 20l8-8M10 10l4 4M3 21l5-1 9-9-4-4-9 9z"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4M12 7.5V12l3 2"/>', area: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
};
const ic = (n, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`;

const STATUS = { inbox: "Inbox", next: "Next action", waiting: "Waiting for", someday: "Someday / Maybe", reference: "Reference", done: "Done", archived: "Archived" };
const PALETTE = ["#2C6A55", "#3570C6", "#8E5BB5", "#C2477A", "#CF3E33", "#DA7B12", "#A8901A", "#3F9A8A", "#6B7A72"];
const ESTIMATES = [5, 10, 15, 30, 60, 120, 180, 240, 300]; // Mindwtr presets (300 = "4hr+")
const LEVELS = [[0, "Seedling"], [250, "Sprout"], [1000, "Sapling"], [2500, "Climber"], [5000, "Trellis"], [10000, "Canopy"], [25000, "Grove"]];
/** Growth level name in the UI language (js/i18n/i18n.js I7, block i7). */
const levelLabel = name => (typeof I7 === "function" ? I7("lvl" + name, name) : name);
/** The three default saved filters keep their stored English names; show them in the UI language until renamed. */
const DEFAULT_FILTER_NAMES = { "f-quick": ["filterQuick", "Quick wins"], "f-week": ["filterWeek", "Due this week"], "f-low": ["filterLow", "Low energy"] };
/** A saved filter's name; a built-in filter that still has its default name shows it translated. */
function filterLabel(f) { const d = f && DEFAULT_FILTER_NAMES[f.id]; return d && f.name === d[1] && typeof I7 === "function" ? I7(d[0], d[1]) : (f && f.name) || ""; }

/* Priority: stored on Vikunja's 0–5 scale; displayed in the chosen style */
const PRIO_NAMES = ["None", "Low", "Medium", "High", "Urgent", "Do now"];
/** The names of the "custom" priority style (settings.prioNames: index 0 is no priority, then 2 to 5 levels), or the built-in names. */
const prioNames = () => { const n = S.settings.prioNames; return Array.isArray(n) && n.length > 2 ? n.slice(0, 6) : PRIO_NAMES; };
/** A priority as text in the chosen style: Vikunja "!n Name", Mindwtr name (capped at Urgent), your own names, else P1–P4. */
function prioLabel(p, style = S.settings.priorityStyle) {
  if (!p) return "";
  if (style === "custom") return prioNames()[p] || PRIO_NAMES[p];
  if (style === "vikunja") return `!${p} ${PRIO_NAMES[p]}`;
  if (style === "mindwtr") return PRIO_NAMES[Math.min(p, 4)];
  return p >= 4 ? "P1" : p === 3 ? "P2" : p === 2 ? "P3" : "P4";
}
const prioClass = p => p >= 4 ? "p1" : p === 3 ? "p2" : p === 2 ? "p3" : "p4";
/** The [value, label] priority choices for the chosen style (Vikunja 0–5, Mindwtr 0–4, else P1–P4 as 4, 3, 2, 0). */
function prioChoices(style = S.settings.priorityStyle) {
  if (style === "custom") return prioNames().map((l, v) => [v, l || PRIO_NAMES[v]]);
  if (style === "vikunja") return [[0, "Unset"], [1, "1 Low"], [2, "2 Medium"], [3, "3 High"], [4, "4 Urgent"], [5, "5 Do now"]];
  if (style === "mindwtr") return [[0, "None"], [1, "Low"], [2, "Medium"], [3, "High"], [4, "Urgent"]];
  return [[4, "P1"], [3, "P2"], [2, "P3"], [0, "P4"]];
}
