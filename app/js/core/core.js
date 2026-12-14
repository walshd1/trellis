/* Trellis core: helpers, icons, state, persistence (claude.ai db or browser), mutations.
 * Loaded by a classic script tag in index.html after engine.js, recur.js, parse.js, version.js, storage.js, ids.js and
 * store.js, before ui-base.js and the feature files; nearly every feature file uses its globals (S, the shared helpers,
 * createTask / updateTask / completeTask …, saveTask, toast, fmtDate …). initBackend() is called by js/core/main.js at
 * the end of start-up. Fires hooks task:save / task:saved, task:beforeComplete, task:complete / task:completed,
 * task:reopened, task:beforeTrash, project:complete / project:completed, settings:saved, toast:show, save:failed; pipes task:patch,
 * project:new, contexts:all, tags:all, toast:msg; layer duplicateProject. Registers Store.on("change") for persistence
 * and re-render. No ACT handlers. Tests: test/helpers.test.js, test/contract.test.js, test/wave12-core.test.js,
 * test/ids.test.js, test/ui-flows.smoke.js, test/storage-full.smoke.js, test/globals.smoke.js, test/save-errors.smoke.js. */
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
const bytesFromB64 = s => { const p = String(s).replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, ""); return Uint8Array.from(atob(p + "===".slice((p.length + 3) % 4)), c => c.charCodeAt(0)); };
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
/** A priority as text in the chosen style: Vikunja "!n Name", Mindwtr name (capped at Urgent), else P1–P4. */
function prioLabel(p, style = S.settings.priorityStyle) {
  if (!p) return "";
  if (style === "vikunja") return `!${p} ${PRIO_NAMES[p]}`;
  if (style === "mindwtr") return PRIO_NAMES[Math.min(p, 4)];
  return p >= 4 ? "P1" : p === 3 ? "P2" : p === 2 ? "P3" : "P4";
}
const prioClass = p => p >= 4 ? "p1" : p === 3 ? "p2" : p === 2 ? "p3" : "p4";
/** The [value, label] priority choices for the chosen style (Vikunja 0–5, Mindwtr 0–4, else P1–P4 as 4, 3, 2, 0). */
function prioChoices(style = S.settings.priorityStyle) {
  if (style === "vikunja") return [[0, "Unset"], [1, "1 Low"], [2, "2 Medium"], [3, "3 High"], [4, "4 Urgent"], [5, "5 Do now"]];
  if (style === "mindwtr") return [[0, "None"], [1, "Low"], [2, "Medium"], [3, "High"], [4, "Urgent"]];
  return [[4, "P1"], [3, "P2"], [2, "P3"], [0, "P4"]];
}

/* -- state -- */
const defaultSettings = () => ({
  schema: 2,
  contexts: ["home", "computer", "phone", "errands", "office", "anywhere"],
  tagColors: { urgent: "#CF3E33", health: "#3F9A8A", finance: "#A8901A", learning: "#8E5BB5" },
  areas: [], people: [], somedaySections: [],
  filters: [
    { id: "f-quick", name: "Quick wins", query: "time<=15 & (next | inbox)" },
    { id: "f-week", name: "Due this week", query: "done = false && dueDate < now+7d/d" },
    { id: "f-low", name: "Low energy", query: "energy:low & next" },
  ],
  quickAddMode: "mindwtr", priorityStyle: "todoist", priorities: true, cleanDates: true, detectDates: true, defaultDueTime: null, weekStart: 1,
  focusLimit: 5, includeStartingToday: true, autoArchiveDays: 7, trashDays: 90, archiveRetentionDays: null,
  clarifyMode: "guided", clarifySteps: { twoMin: true, projectEarly: true, contexts: true, schedule: true, reference: true },
  remindAtStart: true, remindAtDue: true, digests: { morning: "", evening: "", weeklyDay: "", weeklyTime: "17:00" },
  dailyGoal: 5, log: {}, lastReview: null, lastDailyReview: null, reviewState: {}, sound: true, gcal: false,
  pomo: { enabled: true, work: 25, brk: 5, custom: { work: 45, brk: 10 } },
  showFutureRecurrence: true, alwaysShowBucketCount: false, homeRoute: "focus", keyPreset: "standard", estimateStyle: "presets",
  timeline: false, wipWarn: true,
  autoCompleteParent: false, reviewEvery: { n: 1, unit: "week" }, // js/tasks/outline.js (tagHold: {tag|"@context": true} is created on first use)
  timeZone: "", // js/i18n/languages.js: "" = this device's zone (see CONTRACT.md "Time zone"); language: "auto" when unset
  confirmDelete: false, rowPlay: "track", dueSoonDays: 2, tagDropped: {}, // js/tasks/delete-confirm-setting.js, play-button.js, due-soon.js; js/projects/dropped-tags.js (plannedOverdue: unset = on in the Todoist quick-add style)
});
/** @type {AppState} */
const S = {
  settings: defaultSettings(), mode: "loading", ready: false, openId: null, route: "focus", search: "",
  alerts: [], sel: new Set(), dragging: false, calStatus: "",
  ui: { showDone: {}, expanded: {}, nextFilter: { ctx: [], ctxMode: "any", energy: null, time: null }, focusGroup: "none", focusRange: "any", areaFilter: {}, qaHelp: false, calMonth: null, calDay: null, calMode: "month", focusTask: null, bd: null, upcoming: { days: 7, overdue: true, undated: false }, sorts: {}, histTab: "done", trashTab: "tasks" },
};
/* S.tasks / S.projects / S.pages are store.js views (CONTRACT.md "Store contract"): every workspace's records live in the
   Store's canonical maps; a view lists the open workspace's records and finds any record by id. Write through the Store. */
Store.bind(() => S); Store.expose(S);
/* Tasks and projects are recorded at load (as field digests, store.js): the first local edit of a loaded record knows
   which fields it changed (op.prev / op.fields), so js/sync/crdt.js stamps only those. */
Store.commitAtLoad("tasks"); Store.commitAtLoad("projects");
/** The AI gate: no model call in the sample-data sandbox or while the app is locked; secrets redacted from the prompt (a
 * string or [{role, content}]; js/security/redaction.js). Throws {code: "off"}. → the prompt to send */
const aiGate = x => {
  if (Sandbox.active || isLocked()) throw Object.assign(new Error(LX("aib.off")), { code: "off" });
  const r = window.W11X && W11X.redact;
  return !r ? x : typeof x == "string" ? r(x) : Array.isArray(x) ? x.map(m => (m && typeof m.content == "string" ? Object.assign({}, m, { content: r(m.content) }) : m)) : x;
};
/* The model sampler: whoever installs one (claude.ai's "sample" below, the apps' adapter in js/platform/platform.js, the
   own-key adapter in js/ai/ai-writer.js) sets CAP.sample; CAP.raw keeps it, and CAP.sample reads it back behind aiGate (the
   call itself, json and text), so no caller can skip the gate. Compare installed samplers through CAP.raw. */
const CAP = { raw: null, gated: null, assets: null, downloads: null,
  get sample() { return this.gated; },
  set sample(s) { this.raw = s; this.gated = s && Object.assign(typeof s == "function" ? (x, o) => s(aiGate(x), o) : {}, s, ...["json", "text"].filter(k => typeof s[k] == "function").map(k => ({ [k]: (x, o) => s[k](aiGate(x), o) }))); } };
/* all(): the live tasks. During a render pass js/core/render-perf.js sets ALL_MEMO.on, and repeated calls reuse one scan of
   S.tasks (a fresh copy each time, so callers may sort it); saves, deletes and workspace scope changes drop the scan. */
const ALL_MEMO = { on: 0, list: null, tasks: null };
/** Every task that is not in Trash (a copy of a memoised list while ALL_MEMO is on and S.tasks is unchanged). */
const all = () => {
  if (ALL_MEMO.on && ALL_MEMO.list && ALL_MEMO.tasks === S.tasks) return ALL_MEMO.list.slice();
  const l = Object.values(S.tasks).filter(t => !t.deletedAt);
  if (ALL_MEMO.on) { ALL_MEMO.list = l; ALL_MEMO.tasks = S.tasks; return l.slice(); }
  return l;
};
/* Render passes (CONTRACT.md section 5), the outermost part of each function that uses them, around every hook in it:
   RenderPass.pass(fn) runs fn as one render pass (render, renderBody, renderSide, renderDrawer: enter(), then leave() in a
   finally); RenderPass.write(fn) runs a task writer or a workspace scope between two drop() calls (the second in a finally:
   saveTask, saveTaskSoon, persistTask, createTask, trashTask, restoreTask, purgeTask, applySnapshot, migrateIfNeeded,
   inAllWorkspaces, wsAllScope), so a write drops the pass memos even inside a pass; RenderPass.outer(name, inner, a, b) runs
   the layer RenderPass[name] (body, side, row, counts, kb: outside renderBody's / renderSide's pass, around rowHTML, counts,
   kbMove) as layer(inner, a, b), or inner() while it is null. js/core/render-perf.js sets enter / leave / drop and the layers. */
const RenderPass = {
  enter() {}, leave() {}, drop() {}, body: null, side: null, row: null, counts: null, kb: null,
  pass(fn) { RenderPass.enter(); try { return fn(); } finally { RenderPass.leave(); } },
  write(fn) { RenderPass.drop(); try { return fn(); } finally { RenderPass.drop(); } },
  outer(name, inner, a, b) { const l = RenderPass[name]; return l ? l(inner, a, b) : inner(); },
};
const isOpen = Engine.isOpen;
const activeProjects = () => Object.values(S.projects).filter(p => !p.deletedAt && p.status !== "archived");
const areaById = id => visibleAreas().find(a => a.id === id);
/** The open workspace's areas (store.js view filter, Store.visible): S.settings.areas holds every workspace's areas
 *  (CONTRACT.md "Workspaces"); lists, pickers and lookups that show areas use this. Inside inAllWorkspaces: every area. */
function visibleAreas() { const a = S.settings && S.settings.areas; return Array.isArray(a) ? a.filter(x => x && Store.visible("areas", x)) : []; }
const tagColor = n => (S.settings.tagColors || {})[n] || "var(--muted)";
/** Colour c as text that stays readable on the theme: the same hue, its lightness kept between the theme's --ink-min and
 *  --ink-max (index.html), so tag and priority colours meet WCAG AA contrast in light, dark and every look (k-a11y). */
const inkColor = c => `oklch(from ${c} clamp(var(--ink-min, 0), l, var(--ink-max, 1)) c h)`;
const tagInk = n => inkColor(tagColor(n)); // tag n's colour for text (inkColor)

/* -- persistence (storage seam: storage.js) -- */
const tx = (k, v) => (typeof I18n !== "undefined" ? I18n.t(k, v) : k); // i18n lookup; see js/i18n/i18n.js for how to migrate strings
const LS_KEY = "trellis-tasks-v1";
const debTimers = {};
/** @type {StorageBackend | null} */
let store = null; // active TrellisStorage backend
/* The sample-data sandbox (js/core/sandbox.js): active while it is open (W5BUI.sandbox reads and sets it); then syncNow is refused
   (its "sync:before" listener), no recovery snapshot is taken and no reminder or digest fires (js/io/recovery-snapshots.js,
   js/tasks/reminders.js check it where the snapshot is taken and the reminders checked). useStore(s) swaps the storage backend
   for s and returns the one it replaced. */
const Sandbox = { active: false, useStore(s) { const was = store; store = s; return was; } };
/** Browsers report a full store as code 22 / QuotaExceededError (Chromium, Safari) or 1014 / NS_ERROR_DOM_QUOTA_REACHED (Firefox). */
const isQuotaErr = e => !!e && (e.code === "quota_exceeded" || e.code === 22 || e.code === 1014 || e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED");
/** An array for test hooks that keeps whole only its last 20 entries: older ones are blanked ("" or {}), so prompts and
 * exported files do not pile up in page memory; the length still counts every entry. Tests: test/test-recorders.test.js */
function recentLog() { const a = /** @type {any} */ ([]); a.push = function (x) { const n = Array.prototype.push.call(this, x); if (n > 20) this[n - 21] = typeof this[n - 21] == "string" ? "" : {}; return n; }; return a; }
/** Report a failed write (where: a short place name; quiet: the caller shows its own state, no save-failure banner). Logs
 * the place and the error's name or code only, never content, and emits Hooks "save:failed" {where, quota, quiet, code};
 * the save-failure banner (js/core/save-safety.js) listens. Never throws (also before ui-base.js defines Hooks). */
function reportSaveError(e, where, quiet) {
  const code = (e && (e.name || e.code)) || "error";
  try { console.warn("save failed", where, code); Hooks.emit("save:failed", { where, quota: isQuotaErr(e), quiet: !!quiet, code }); } catch (x) { /* Hooks not loaded yet */ }
}
const saveErr = e => reportSaveError(e, "store");
if (typeof TrellisStorage != "undefined") TrellisStorage.reportWrite = reportSaveError; // storage.js meta / journal writes
/* Fallback when storage.js isn't loaded (test harnesses): the original single-blob localStorage store. */
function fallbackLocalStore() {
  let timer = null; const save = () => { clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(Store.state())); } catch (e) {} }, 250); };
  return { kind: "local", init: () => { let o = null; try { o = SafeJSON.or(localStorage.getItem(LS_KEY), null); } catch (e) {} return Promise.resolve({ tasks: (o && o.tasks) || {}, projects: (o && o.projects) || {}, pages: (o && o.pages) || {}, settings: (o && o.settings) || null }); }, putTask: save, deleteTask: save, putProject: save, deleteProject: save, putPage: save, deletePage: save, putSettings: save };
}
/* Storage is a store.js listener (refactor step 1.3; CONTRACT.md "Store contract"). Every write goes through Store.put /
   Store.delete, with the origin the caller set (Store.withOrigin; default "local"): interceptors first, then this adapter
   at priority PERSIST writes the backend (synchronously, so the claude.ai db's echo suppression and keepLocal see the write
   as before; a backend that throws makes the write throw), then the OBSERVE listeners, then a redraw after saves (RENDER).
   persistTask / persistProject / persistPage / persistSettings are compat shims: "write this record as it is" (no
   updatedAt, the caller has placed it in S). React to writes with Store.on("change", fn) / Store.intercept, not by
   wrapping these. */
function persistOp(op) {
  if (op.stored) return; // Store.note: already written
  if (!store) store = fallbackLocalStore();
  const r = op.rec, del = op.kind === "delete";
  if (op.coll === "tasks") { if (del) store.deleteTask(r.id, r.deletedAt || Date.now()); else store.putTask(r); }
  else if (op.coll === "projects") { if (del) store.deleteProject(r.id, r.deletedAt || Date.now()); else store.putProject(r); }
  else if (op.coll === "pages") { if (del) { if (store.deletePage) store.deletePage(r.id, r.deletedAt || Date.now()); } else if (store.putPage) store.putPage(r); }
  else if (op.coll === "settings") store.putSettings(r);
}
Store.on("change", cs => cs.ops.forEach(persistOp), Store.PRIO.PERSIST);
Store.on("change", cs => { if (cs.ops.some(op => op.touch) && typeof scheduleRender === "function") scheduleRender(); }, Store.PRIO.RENDER);
const storePut = (coll, rec, del) => (del ? Store.delete(coll, rec) : Store.put(coll, rec, { touch: false }));
function persistTask(t, del) { return RenderPass.write(() => { storePut("tasks", t, del); }); }
function persistProject(p, del) { storePut("projects", p, del); }
function persistSettings() { Store.put("settings", S.settings, { touch: false }); }
/** Document pages are a record collection (S.pages, js/notes/pages-store.js): put / delete one page in the storage backend. */
function persistPage(g, del) { storePut("pages", g, del); }
/** Place a record in S and write it as it is (no updatedAt): sync apply, migration. */
function placeRecord(coll, rec) { Store.put(coll, rec, { touch: false, place: true }); }

/** When any record (every workspace) or the settings are not schema 2 yet, migrate them all with Engine.migrateAll
 * under origin "migrate" (as one write). */
function migrateIfNeeded() { return RenderPass.write(() => {
  const needs = Store.records("tasks").some(t => t.v !== 2) || Store.records("projects").some(p => p.v !== 2) || S.settings.schema !== 2; // every workspace
  if (!needs) return;
  Store.withOrigin("migrate", () => {
    const m = Engine.migrateAll({ tasks: Store.all("tasks"), projects: Store.all("projects"), settings: S.settings }, newId);
    Store.replaceAll({ settings: Object.assign(defaultSettings(), m.settings) });
    Object.values(m.projects).forEach(p => placeRecord("projects", p));
    Object.values(m.tasks).forEach(t => placeRecord("tasks", t));
    persistSettings();
  });
}); }
/** One-off default changes for existing users (rev 1: Trash keeps items 90 days like Mindwtr, unless the user chose a value). */
function migrateDefaults(raw) {
  if (raw && (raw.defaultsRev || 0) >= 1) { if (migrateQuickAddMode(raw)) persistSettings(); return; }
  if (raw && raw.trashDays === 30 && !raw.trashDaysSet) S.settings.trashDays = 90;
  S.settings.defaultsRev = 1;
  migrateQuickAddMode(raw);
  if (raw) persistSettings();
}
/** Mindwtr is the default quick-add style. Existing data that still carries the old "trellis" default, and where the
 *  user never picked a style in Settings (no quickAddModeChosen), moves to "mindwtr" once (quickAddModeMigrated). */
function migrateQuickAddMode(raw) {
  if (!raw || raw.quickAddModeMigrated) return false;
  S.settings.quickAddModeMigrated = true;
  if (raw.quickAddMode === "trellis" && !raw.quickAddModeChosen) S.settings.quickAddMode = "mindwtr";
  return true;
}
/** Run fn once saved data and settings are loaded (S.ready); at once (next tick) when they already are. Modules that read
    settings at load must use this: start-up can wait for the saved language, so a plain setTimeout(0) runs too early. */
const READY_Q = [];
function whenReady(fn) { if (S.ready) setTimeout(fn, 0); else READY_Q.push(fn); }

/** Start-up: pick the storage backend (claude.ai db, IndexedDB or localStorage; TrellisStorage.choose), load the
 * library into the Store, wait briefly for the saved language's catalogue, apply the start page, mark the app ready,
 * migrate, sweep and render, run READY_Q, and subscribe to live snapshots from the backend. A load failure or a 10 s db
 * timeout shows the load error. */
async function initBackend() {
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  const platform = (typeof window !== "undefined" && window.TRELLIS_PLATFORM) || null; // native/PWA builds set "desktop"|"android"|"ios"|"pwa"
  let db = null, user = null, uid = null;
  if (!platform) {
    try { if (window.claude && window.claude.use) [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]); } catch (e) {}
    try { uid = user ? await user.id() : null; } catch (e) {}
  }
  if (window.claude && window.claude.use) Promise.all(["sample", "assets", "downloads"].map(n => Promise.resolve(window.claude.use(n)).catch(() => null))).then(([s, a, d]) => { CAP.sample = s; CAP.assets = a; CAP.downloads = d; invalidateHeader(); scheduleRender(); if (S.openId) renderDrawer(); });
  store = TS ? TS.choose({ platform, db, uid, getState: Store.state, current: Store.state, keepLocal: id => !!debTimers[id], onWriteError: saveErr, onError: () => { if (!S.ready) { S.loadError = true; render(); } } }) : fallbackLocalStore();
  if (TS) TS.current = store;
  S.mode = store.kind === "db" ? "db" : store.kind === "indexeddb" ? "device" : "local";
  const timer = store.kind === "db" ? setTimeout(() => { if (!S.ready) { S.loadError = true; render(); } }, 10000) : null;
  let data;
  try { data = await store.init(); }
  catch (e) { clearTimeout(timer); S.loadError = true; render(); return; }
  clearTimeout(timer);
  Store.withOrigin("load", () => {
    Store.replaceAll({ tasks: data.tasks || {}, projects: data.projects || {}, pages: data.pages || {}, settings: Object.assign(defaultSettings(), data.settings || {}) });
    migrateDefaults(data.settings);
  });
  // Interface language: wait (briefly) for the saved language's catalogue so the first screen is not English (js/i18n/languages.js
  // loads it on demand; wave 11). With a fast store the page may still be loading its scripts here: then wait for them first,
  // but only when the language is not English.
  const wantLang = S.settings.language && S.settings.language !== "auto" ? S.settings.language : (typeof navigator !== "undefined" && navigator.language) || "en";
  if (!/^en\b/i.test(wantLang) && typeof I18nX === "undefined" && typeof document !== "undefined" && document.readyState === "loading") {
    await new Promise(r => { const done = () => { document.removeEventListener("DOMContentLoaded", done); window.removeEventListener("trellis-i18nx", done); r(); }; document.addEventListener("DOMContentLoaded", done); window.addEventListener("trellis-i18nx", done); });
  }
  if (typeof I18nX !== "undefined" && I18nX.preload) { try { await I18nX.preload(); } catch (e) { /* English */ } }
  // Start page (Settings → General, or a saved filter set as home): apply once saved settings are known, unless the
  // app was opened with a hash or the user has already navigated.
  if (S._homePending != null) { const home = S.settings.homeRoute; if (home && S.route === S._homePending && home !== S.route) { S.route = home; invalidateHeader(); } S._homePending = null; }
  // The whole English catalogue (js/i18n/i18n-en.js, preloaded beside the start-up scripts; I18n.whenFull) runs before the
  // first screen, waiting briefly as for a language's catalogue above: a look, layout or feature can show strings beyond
  // the first screens' subset in js/i18n/i18n.js, and drawing without them would show them late.
  try { if (!I18n.full) await I18n.whenFull(4000); } catch (e) { /* no i18n.js: nothing to wait for */ }
  S.ready = true; S.loadError = false; migrateIfNeeded(); sweep(); render();
  { const q = READY_Q.splice(0); q.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
  if (store.subscribe) store.subscribe(part => Store.withOrigin("load", () => { // a live snapshot from the storage backend
    const next = {};
    ["tasks", "projects", "pages"].forEach(k => { if (part[k]) next[k] = part[k]; });
    if ("settings" in part) next.settings = part.settings ? Object.assign(defaultSettings(), part.settings) : defaultSettings();
    Store.replaceAll(next);
    if (part.tasks && Object.values(part.tasks).some(t => t.v !== 2)) migrateIfNeeded();
    scheduleRender();
  }));
}

/* -- mutations -- */
/* Saves (store.js Store.put with touch): stamp updatedAt, place the record in S, store it, redraw. */
/* Hooks "task:save" {t} before the write, "task:saved" after it (skipped on a throw); saveTaskBase is the write alone (CONTRACT.md section 5) */
function saveTask(t) { return RenderPass.write(() => { const c = { t }; Hooks.emit("task:save", c); saveTaskBase(t); Hooks.emit("task:saved", c); }); }
function saveTaskBase(t) { clearTimeout(debTimers[t.id]); delete debTimers[t.id]; Store.put("tasks", t); }
/* (a sync that replaced the record in the meantime wins: the stale copy is not written over it, round-3 audit fix; an open
   notes editor saves its own unsaved text again through js/sync/edit-merge.js) */
function saveTaskSoon(t) { return RenderPass.write(() => { clearTimeout(debTimers[t.id]); Store.place("tasks", t); debTimers[t.id] = setTimeout(() => { delete debTimers[t.id]; if (Store.get("tasks", t.id) !== t) return; saveTask(t); }, 450); }); }
function saveProject(p) { Store.put("projects", p); }
function saveSettings() { Store.put("settings", S.settings); Hooks.emit("settings:saved"); }
/** Set one top-level setting and save (the usual pair "S.settings[key] = value; saveSettings()"; ARCH-9). */
function setSetting(key, value) { S.settings[key] = value; saveSettings(); }

/** A new empty task record with every field at its default (schema 2, status inbox, new id, created now). */
function blankTask() {
  return { v: 2, id: newId(), title: "", notes: "", status: "inbox", cancelled: false, projectId: null, sectionId: null, areaId: null, contexts: [], tags: [], priority: 0, energy: null, assignee: "",
    estimate: null, start: null, due: null, end: null, reviewAt: null, relStart: null, recurrence: null, reminders: [], firedKeys: {}, calEvents: {}, remindMode: "default", nagMin: 0,
    steps: [], taskMode: "task", links: [], attachments: [], relations: [], comments: [], buckets: {}, pos: {}, focused: false, starred: false, myDay: null, location: "", color: null,
    percent: 0, pushCount: 0, timeSpent: 0, createdAt: Date.now(), updatedAt: Date.now(), completedAt: null, archivedAt: null, deletedAt: null };
}
/** Kanban views a task belongs to (project views + saved-filter views) */
function kanbanViewsFor(t) {
  const out = [];
  const p = S.projects[t.projectId];
  if (p) (p.views || []).filter(v => v.kind === "kanban" && !v.bucketFilter).forEach(v => out.push(v));
  return out;
}
/** Put task t into the right bucket of each kanban view that shows it: the default bucket for a new or reopened task
 * (unless it already has one), the done bucket on completion. */
function placeInBuckets(t, mode) { // mode: "new" | "done" | "reopen"
  t.buckets = t.buckets || {};
  kanbanViewsFor(t).forEach(v => {
    if (!v.buckets || !v.buckets.length) return;
    const def = v.defaultBucket || v.buckets[0].id;
    if (mode === "done" && v.doneBucket) t.buckets[v.id] = v.doneBucket;
    else if (mode === "reopen") { if (!v.doneBucket || t.buckets[v.id] === v.doneBucket || !t.buckets[v.id]) t.buckets[v.id] = def; }
    else if (mode === "new" && !t.buckets[v.id]) t.buckets[v.id] = isDoneStatus(t) && v.doneBucket ? v.doneBucket : def;
  });
}
const isDoneStatus = Engine.isDone; // "done" or "archived" (one declaration, in js/core/engine.js)
/** Create and save a task from fields (activity starts with "created"; edit rules applied; a task created done gets a
 * completion time unless completedAt: null is passed), place it in buckets and number it in its project. opts: by,
 * implicitStatus. Returns the task. */
function createTask(fields, opts = {}) { return RenderPass.write(() => {
  const t = Object.assign(blankTask(), fields);
  t.activity = [{ at: Date.now(), field: "created", from: null, to: null, by: opts.by || "you" }];
  Engine.applyEditRules(null, t, !!fields.status && !opts.implicitStatus);
  // A task created already done (quick add /done, Taskwarrior "log", imports) gets a completion time unless the caller
  // passed completedAt: null on purpose (checklist items turned into tasks keep "no invented date").
  if (isDoneStatus(t) && !t.completedAt && !t.cancelled && !("completedAt" in fields && fields.completedAt === null)) { t.completedAt = Date.now(); if (t.status === "done") logCompletion(1); }
  placeInBuckets(t, "new");
  const p = S.projects[t.projectId];
  if (p) { p.nextNum = (p.nextNum || 1); t.num = p.nextNum; p.nextNum++; saveProject(p); }
  saveTask(t);
  if (t.reminders.length) remindersChanged(t);
  return t;
}); }
/* -- activity history (Plane-style field log) -- */
const TRACKED = ["title", "status", "priority", "due", "planned", "start", "end", "reviewAt", "projectId", "sectionId", "assignee", "tags", "contexts", "estimate", "points", "cycleId", "modules", "recurrence", "percent"];
/** Append an entry {at, field, from, to, by} to the task's activity log (last 200 kept). */
function logActivity(t, field, from, to, by = "you") {
  t.activity = (t.activity || []).concat([{ at: Date.now(), field, from: from === undefined ? null : from, to: to === undefined ? null : to, by }]).slice(-200);
}
/** Log every tracked field that differs between prev and t (percent excepted). */
function diffActivity(prev, t, by) {
  TRACKED.forEach(k => { const a = JSON.stringify(prev[k] ?? null), b = JSON.stringify(t[k] ?? null); if (a !== b && k !== "percent") logActivity(t, k, prev[k], t[k], by); });
}
/** Generic edit with Mindwtr status rules. */
function clearBoardPos(t) { if (t.pos && t.pos.board != null) { t.pos = Object.assign({}, t.pos); delete t.pos.board; } }
/** Apply patch to a task (after the task:patch pipe): a patch to done goes through completeTask; otherwise edit rules,
 * activity log, board order and bucket changes, saving (soon with opts.soon), reminders, and moving subtasks with a
 * moved task. Returns the task or null. */
function updateTask(id, patch, opts = {}) {
  const t = S.tasks[id]; if (!t) return null;
  patch = Pipes.run("task:patch", patch, t, opts); // js/tasks/default-times.js: default times
  const prev = clone(t);
  if (patch.status === "done" && !isDoneStatus(t)) { Object.assign(t, Object.assign({}, patch, { status: t.status })); return completeTask(id); }
  Object.assign(t, patch);
  Engine.applyEditRules(prev, t, "status" in patch);
  if (t.status !== prev.status) clearBoardPos(t); // Mindwtr: a status change clears the card's old column order
  if (!opts.soon) diffActivity(prev, t, opts.by);
  const moved = "projectId" in patch && patch.projectId !== prev.projectId;
  if (moved) { t.buckets = {}; t.sectionId = null; placeInBuckets(t, "new"); }
  if (prev.status === "done" && t.status !== "done" && t.status !== "archived") placeInBuckets(t, "reopen");
  if (opts.soon) saveTaskSoon(t); else saveTask(t);
  if (["due", "start", "end", "reminders", "status", "title", "remindMode"].some(k => k in patch)) remindersChanged(t);
  if (moved && !opts.noCascade) moveSubtasksWith(t);
  return t;
}
/** Subtasks follow their parent to its new project (Super Productivity); one toast offers Undo for the subtasks. */
function moveSubtasksWith(t) {
  const kids = Engine.subtreeIds(t.id, S.tasks).slice(1).map(k => S.tasks[k]).filter(k => k && !k.deletedAt && (k.projectId || null) !== (t.projectId || null));
  if (!kids.length) return;
  const before = kids.map(k => clone(k));
  kids.forEach(k => { const p = clone(k); k.projectId = t.projectId || null; k.sectionId = null; if (!t.projectId && t.areaId !== undefined) k.areaId = t.areaId || null; k.buckets = {}; placeInBuckets(k, "new"); diffActivity(p, k); saveTask(k); });
  toast(tx("toast.subtasksMoved", { count: kids.length }), () => before.forEach(b => { const k = S.tasks[b.id]; if (!k) return; Object.assign(k, { projectId: b.projectId, sectionId: b.sectionId, areaId: b.areaId, buckets: b.buckets }); saveTask(k); }));
}
/** Add delta to today's completion count in settings.log (never below 0) and save. */
function logCompletion(delta) { const k = today(); S.settings.log = S.settings.log || {}; S.settings.log[k] = Math.max(0, (S.settings.log[k] || 0) + delta); saveSettings(); }
/* Hooks "task:beforeComplete" (false: return c.result), then completeTaskNow (below the guards): "task:complete", the completion,
   "task:completed", c.after (CONTRACT.md section 5). */
function completeTask(id, opts = {}) { const c = { id, opts }; return Hooks.ask("task:beforeComplete", c) ? completeTaskNow(id, opts) : c.result; }
/** Complete a task between the task:complete and task:completed hooks, then run the c.after callbacks in reverse order. */
function completeTaskNow(id, opts) {
  const c = { id, opts, after: [] }; Hooks.emit("task:complete", c);
  try { const r = c.result = completeTaskCore(id, opts); Hooks.emit("task:completed", c); return r; } finally { for (let i = c.after.length - 1; i >= 0; i--) c.after[i](); }
}
/** Mark a task done (Engine.complete): buckets, activity, save; create the next copy of a repeating task (numbered,
 * relations copied); log the completion; toast with Undo (which also removes the next copy); run COMPLETE_HOOKS within
 * the same undo step; advance a sequential project. */
function completeTaskCore(id, opts = {}) {
  const t = S.tasks[id]; if (!t || isDoneStatus(t)) return;
  const before = clone(t);
  const r = Engine.complete(t, { now: new Date(), newId, completedAt: opts.completedAt });
  Object.assign(t, r.task); clearBoardPos(t); placeInBuckets(t, "done"); logActivity(t, "status", before.status, "done"); saveTask(t);
  let nxt = null;
  if (r.next) { nxt = r.next; placeInBuckets(nxt, "new"); const p = S.projects[nxt.projectId]; if (p) { nxt.num = p.nextNum || 1; p.nextNum = nxt.num + 1; saveProject(p); } saveTask(nxt); const [a, b] = Engine.relate(nxt, t, "copiedfrom"); Object.assign(nxt, a); Object.assign(t, b); saveTask(nxt); saveTask(t); remindersChanged(nxt); }
  remindersChanged(t);
  logCompletion(1);
  S.alerts = S.alerts.filter(x => x !== id);
  toast(nxt ? (nxt.due ? tx("toast.doneNextDue", { when: fmtWhen(nxt.due).toLowerCase() }) : nxt.start ? tx("toast.doneNextStarts", { when: fmtWhen(nxt.start).toLowerCase() }) : tx("toast.doneNextReady")) : r.ended ? tx("toast.doneLast") : r.paused ? (typeof LX === "function" ? LX("toast.donePaused", "Completed. The repeat is paused, so no next occurrence was added.") : "Completed. The repeat is paused, so no next occurrence was added.") : tx("toast.completed", { title: t.title.slice(0, 40) }), () => {
    Object.assign(t, before); saveTask(t); if (nxt) { delete S.tasks[nxt.id]; persistTask(nxt, true); } logCompletion(-1); remindersChanged(t);
  });
  COMPLETE_HOOKS.forEach(fn => { try { fn(t, nxt); } catch (e) { console.error(e); } });
  if (UNDO_JOIN) UNDO_JOIN(); // the hooks' writes (a reset timer on the next copy, …) join the completion's undo step: one Ctrl+Z undoes it
  afterProjectStepDone(t);
  return t;
}
/** Reopen a done task (Engine.reopen), put it back in its buckets, log it, and take back today's completion count if it
 * was completed today. */
function reopenTask(id) {
  const t = S.tasks[id]; if (!t) return;
  const wasToday = t.completedAt && ymd(new Date(t.completedAt)) === today();
  const was = t.status; Object.assign(t, Engine.reopen(t, new Date())); placeInBuckets(t, "reopen"); logActivity(t, "status", was, t.status); saveTask(t); remindersChanged(t);
  if (wasToday) logCompletion(-1);
  Hooks.emit("task:reopened", { id });
}
function toggleDone(id) { const t = S.tasks[id]; if (!t) return; if (isDoneStatus(t)) reopenTask(id); else completeTask(id); }
/** Mindwtr: when the last next action of a project (or section, in section scope) is completed, ask for the next action. */
function afterProjectStepDone(t) {
  const p = S.projects[t.projectId]; if (!p || p.status !== "active") return;
  const scopeSection = p.flow === "seq-section" || (p.flow === "per-section");
  const rest = all().filter(x => x.projectId === p.id && x.status === "next" && !x.cancelled && (!scopeSection || x.sectionId === t.sectionId));
  if (rest.length) return;
  // Only in context (js/review/next-action-fed.js napInContext): not when a completion made elsewhere (API, sync) would pop over an unrelated page.
  const ok = typeof napInContext === "function" ? napInContext(p, t) : () => true;
  if (typeof nextActionPrompt === "function") setTimeout(() => { if (ok()) nextActionPrompt(p, scopeSection ? t.sectionId : null); }, 350);
}
/** Cancel a task (archived with cancelled: true, its previous status kept) with an Undo toast. */
function cancelTask(id) { const t = S.tasks[id]; if (!t) return; const prev = clone(t); Object.assign(t, { prevStatus: t.status, status: "archived", cancelled: true, archivedAt: Date.now(), focused: false }); saveTask(t); remindersChanged(t); toast(tx("toast.cancelled"), () => { Object.assign(t, prev); saveTask(t); remindersChanged(t); }); }
/** Archive a task now and update its reminders. */
function archiveTask(id) { const t = S.tasks[id]; if (!t) return; Object.assign(t, { status: "archived", archivedAt: Date.now(), focused: false }); saveTask(t); remindersChanged(t); }
/** Move a task to Trash (unless a task:beforeTrash hook refuses), closing it in the drawer; may offer to trash its
 * subtasks too. opts.silent: no toast. */
function trashTask(id, opts = {}) { return RenderPass.write(() => {
  if (!Hooks.ask("task:beforeTrash", { id, opts })) return;
  const t = S.tasks[id]; if (!t) return;
  t.deletedAt = Date.now(); t.focused = false; logActivity(t, "deleted", null, true); saveTask(t); remindersChanged(t);
  if (S.openId === id) closeDrawer();
  if (!opts.silent && typeof trashSubtasksPrompt === "function" && trashSubtasksPrompt(t)) return; // js/tasks/outline.js: inline "also trash subtasks?" toast
  if (!opts.silent) toast(tx("toast.trashed"), () => restoreTask(id));
}); }
/** Restore a task from Trash into its buckets; refused (with a toast) while its project is in Trash. */
function restoreTask(id) { return RenderPass.write(() => {
  const t = S.tasks[id]; if (!t) return;
  const p = S.projects[t.projectId];
  if (p && p.deletedAt) { toast(tx("toast.restoreProjectFirst")); return; }
  t.deletedAt = null; placeInBuckets(t, isDoneStatus(t) ? "done" : "reopen"); saveTask(t); remindersChanged(t);
}); }
/* A permanent delete must still reach other devices (wave 11, FULL-APPFLOWY observation 1). The merge keeps a live copy
   edited within 30 s of a tombstone (lib/sync-merge.js liveSurvives: a tombstone carries no clocks), so every purge's
   tombstone is stamped just past that window after this device's newest operation on the record: every copy this device
   has seen loses, the live copy a server holds when the record was trashed and purged soon after a sync too (the
   "resurrect" bug, test/resurrect-sync.smoke.js RES-05); an edit made elsewhere later than that still wins. */
function purgeStamp(r) {
  const n = v => (typeof v === "number" ? v : Date.parse(v) || 0);
  return Math.max(Date.now(), Math.max(n(r && r.updatedAt), n(r && r.createdAt), n(r && r.deletedAt)) + 31000);
}
/** Delete a task for good: a tombstone that wins over every copy, its calendar events and stored attachments removed,
 * and relations to it dropped from other tasks. */
function purgeTask(id) { return RenderPass.write(() => {
  const t = S.tasks[id]; if (!t) return;
  t.deletedAt = purgeStamp(t); // the tombstone (persistTask(t, true)) must win over every copy this device has seen
  calDeleteAll(t);
  (t.attachments || []).forEach(a => { if (CAP.assets) Promise.resolve(CAP.assets.delete(a.id)).catch(() => {}); });
  (t.relations || []).forEach(r => { const o = S.tasks[r.taskId]; if (o) { o.relations = (o.relations || []).filter(x => x.taskId !== id); saveTask(o); } });
  delete S.tasks[id]; persistTask(t, true); scheduleRender();
}); }
/** Duplicate a task (with its subtasks when it has any or is one), numbered in its project, with an Undo toast. */
function duplicateTaskAction(id) {
  const t = S.tasks[id]; if (!t) return;
  if (typeof duplicateWithSubtasks === "function" && (Engine.childrenOf(t, S.tasks).length || Engine.parentOf(t, S.tasks))) return duplicateWithSubtasks(id); // js/tasks/outline.js
  const { copy, source } = Engine.duplicateTask(t, new Date(), newId);
  const p = S.projects[copy.projectId]; if (p) { copy.num = p.nextNum || 1; p.nextNum = copy.num + 1; saveProject(p); }
  copy.title = t.title; copy.activity = [{ at: Date.now(), field: "created", from: null, to: "duplicate of " + t.title, by: "you" }]; saveTask(copy); Object.assign(t, source); saveTask(t); remindersChanged(copy);
  toast(tx("toast.duplicated"), () => purgeTask(copy.id));
  return copy;
}
/** Skip the current occurrence of a fixed repeating task (Recur.skip; refused for fluid repeats): moves it to its next
 * date or creates the next copy, with an Undo toast. */
function skipOccurrence(id) {
  const t = S.tasks[id]; if (!t || !t.recurrence || typeof Recur === "undefined") return;
  if (t.recurrence.strategy === "fluid") { toast(tx("toast.skipFixedOnly")); return; }
  const r = Recur.skip(t, { now: new Date() });
  const before = clone(t); let nxt = null;
  const undo = () => { if (nxt && S.tasks[nxt.id]) purgeTask(nxt.id); Object.keys(t).forEach(k => { if (!(k in before)) delete t[k]; }); Object.assign(t, before); saveTask(t); remindersChanged(t); };
  Object.assign(t, { status: "archived", archivedAt: Date.now(), skipped: true, focused: false }); saveTask(t); remindersChanged(t);
  if (r && !r.ended) {
    nxt = Object.assign(clone(t), { id: newId(), status: t.prevStatus && t.prevStatus !== "done" ? t.prevStatus : "next", skipped: false, archivedAt: null, start: r.start || null, due: r.due || null, end: r.end || null, reviewAt: r.reviewAt || null,
      recurrence: Object.assign({}, t.recurrence, { occurrence: r.occurrence }, r.anchorDay ? { anchorDay: r.anchorDay } : {}), steps: (t.steps || []).map(s => ({ ...s, done: false })), firedKeys: {}, calEvents: {}, relations: [], createdAt: Date.now() });
    if (nxt.status === "archived") nxt.status = "next";
    saveTask(nxt); remindersChanged(nxt); toast(nxt.due ? tx("toast.skippedNextDue", { when: fmtWhen(nxt.due).toLowerCase() }) : tx("toast.skippedNext"), undo);
  } else toast(tx("toast.skippedLast"), undo);
}
/** End a repeating task's series: the task is cancelled and its recurrence marked cancelledSeries. */
function cancelSeries(id) { const t = S.tasks[id]; if (!t) return; Object.assign(t, { status: "archived", archivedAt: Date.now(), cancelled: true, focused: false }); t.recurrence = Object.assign({}, t.recurrence, { cancelledSeries: true }); saveTask(t); remindersChanged(t); toast(tx("toast.seriesCancelled")); }
/** Relate two tasks (Engine.relate with kind) and save both. */
function relateTasks(aId, bId, kind) { const a = S.tasks[aId], b = S.tasks[bId]; if (!a || !b) return; const [x, y] = Engine.relate(a, b, kind); Object.assign(a, x); Object.assign(b, y); saveTask(a); saveTask(b); }
/** Remove the relation of kind between two tasks and save them; when b is gone, just drop a's relations to it. */
function unrelateTasks(aId, bId, kind) { const a = S.tasks[aId], b = S.tasks[bId]; if (!a || !b) { if (a) { a.relations = a.relations.filter(r => r.taskId !== bId); saveTask(a); } return; } const [x, y] = Engine.unrelate(a, b, kind); Object.assign(a, x); Object.assign(b, y); saveTask(a); saveTask(b); }

/* -- projects -- */
function defaultViews() {
  const b = [{ id: newId(), name: "To-Do", limit: 0 }, { id: newId(), name: "Doing", limit: 0 }, { id: newId(), name: "Done", limit: 0 }];
  return [
    { id: newId(), kind: "list", title: "List", filter: "done = false" },
    { id: newId(), kind: "gantt", title: "Gantt", showUndated: false },
    { id: newId(), kind: "table", title: "Table", cols: ["done", "title", "priority", "tags", "due", "start", "end", "percent"] },
    { id: newId(), kind: "kanban", title: "Kanban", buckets: b, doneBucket: b[2].id, defaultBucket: b[0].id },
  ];
}
/** Create and save a project from fields (after the project:new pipe): the first unused palette colour, default views
 * and the default flow. Returns it. */
function createProject(fields) {
  fields = Pipes.run("project:new", fields); // js/projects/project-completion.js: autoComplete
  const used = Object.values(S.projects).map(p => p.color);
  const color = PALETTE.find(c => !used.includes(c)) || PALETTE[Object.keys(S.projects).length % PALETTE.length];
  const views = defaultViews();
  const p = Object.assign({ v: 2, id: newId(), name: "New project", color, areaId: null, parentId: null, notes: "", status: "active", cancelled: false, flow: S.settings.defaultProjectFlow === "seq-all" ? "seq-all" : "parallel", sections: [], focused: false, favorite: false,
    reviewAt: null, start: null, due: null, identifier: "", nextNum: 1, views, viewId: views[0].id, createdAt: Date.now() }, fields);
  saveProject(p); return p;
}
function projectTasks(pid, includeDone = true) { return all().filter(t => t.projectId === pid && (includeDone || !isDoneStatus(t))); }
/** The ids of every sub-project below project pid, at any depth. */
function projectDescendants(pid) { const out = []; const walk = id => Object.values(S.projects).forEach(p => { if (p.parentId === id && !out.includes(p.id)) { out.push(p.id); walk(p.id); } }); walk(pid); return out; }
/** Complete a project: its open tasks are completed (marked completedBy), the project archived as completed, with an
 * Undo toast (project:complete hook first). */
function completeProject(pid) {
  const c = { pid }; Hooks.emit("project:complete", c);
  const p = S.projects[pid];
  if (p) {
    projectTasks(pid, false).filter(t => t.status !== "reference").forEach(t => { const r = Engine.complete(t, { now: new Date(), newId }); Object.assign(t, r.task, { completedBy: pid }); placeInBuckets(t, "done"); saveTask(t); remindersChanged(t); });
    Object.assign(p, { status: "archived", completedAt: Date.now(), cancelled: false }); saveProject(p);
    toast(tx("toast.projectCompleted", { name: p.name }), () => reactivateProject(pid));
  }
  Hooks.emit("project:completed", c);
}
/** Cancel a project and its open tasks (marked cancelledBy), with an Undo toast that reactivates it. */
function cancelProject(pid) {
  const p = S.projects[pid]; if (!p) return;
  projectTasks(pid, false).filter(t => t.status !== "reference").forEach(t => { Object.assign(t, { prevStatus: t.status, status: "archived", cancelled: true, archivedAt: Date.now(), cancelledBy: pid, focused: false }); saveTask(t); remindersChanged(t); });
  Object.assign(p, { status: "archived", cancelled: true, completedAt: null, archivedAt: Date.now() }); saveProject(p);
  toast(tx("toast.projectCancelled", { name: p.name }), () => reactivateProject(pid));
}
/** Reactivate a completed or cancelled project and reopen the tasks it closed. */
function reactivateProject(pid) {
  const p = S.projects[pid]; if (!p) return;
  all().filter(t => t.cancelledBy === pid || t.completedBy === pid).forEach(t => { Object.assign(t, Engine.reopen(t, new Date())); delete t.cancelledBy; delete t.completedBy; placeInBuckets(t, "reopen"); saveTask(t); remindersChanged(t); });
  Object.assign(p, { status: "active", cancelled: false, completedAt: null, archivedAt: null }); saveProject(p);
}
/** Vikunja archive: read-only, cascades to descendants; a child can't be unarchived under an archived parent. */
function archiveProject(pid, on) {
  const p = S.projects[pid]; if (!p) return;
  if (!on && p.parentId && S.projects[p.parentId] && S.projects[p.parentId].status === "archived") { toast(tx("toast.unarchiveParent")); return; }
  [pid, ...(on ? projectDescendants(pid) : [])].forEach(id => { const x = S.projects[id]; Object.assign(x, on ? { status: "archived", archivedAt: Date.now() } : { status: "active", archivedAt: null }); saveProject(x); });
}
/** Duplicate project: Mindwtr resets tasks (next, dates cleared, checklists unchecked) and keeps sections; Vikunja copies views. */
function duplicateProject(pid) { return Layers.run("duplicateProject", duplicateProjectBase, arguments, this); }
/** Copy a project with its views, buckets, sections and open tasks (reset to next, dates and progress cleared, buckets
 * and sections remapped) as "<name> (Copy)". Returns the new project. */
function duplicateProjectBase(pid) {
  const src = S.projects[pid]; if (!src) return;
  const vmap = {}, bmap = {}, smap = {};
  const views = (src.views || []).map(v => { const nv = clone(v); nv.id = newId(); vmap[v.id] = nv.id; if (nv.buckets) nv.buckets = nv.buckets.map(b => { const nb = Object.assign({}, b, { id: newId() }); bmap[b.id] = nb.id; return nb; }); if (nv.doneBucket) nv.doneBucket = bmap[nv.doneBucket]; if (nv.defaultBucket) nv.defaultBucket = bmap[nv.defaultBucket]; return nv; });
  const sections = (src.sections || []).map(s => { const ns = Object.assign({}, s, { id: newId() }); smap[s.id] = ns.id; return ns; });
  const p = createProject(Object.assign(clone(src), { id: newId(), name: `${src.name} (Copy)`, views, viewId: vmap[src.viewId] || views[0].id, sections, status: "active", completedAt: null, archivedAt: null, deletedAt: null, cancelled: false, focused: false, identifier: "", nextNum: 1, createdAt: Date.now() }));
  projectTasks(pid).filter(t => !t.cancelled).forEach(t => {
    const buckets = {}; Object.entries(t.buckets || {}).forEach(([v, b]) => { if (vmap[v]) buckets[vmap[v]] = bmap[b] || b; });
    createTask(Object.assign(clone(t), { id: newId(), projectId: p.id, sectionId: smap[t.sectionId] || null, status: t.status === "reference" ? "reference" : "next", start: null, due: null, end: null, reviewAt: null, reminders: [], firedKeys: {}, calEvents: {},
      steps: (t.steps || []).map(s => ({ ...s, id: newId(), done: false })), completedAt: null, archivedAt: null, relations: [], comments: [], focused: false, myDay: null, percent: 0, timeSpent: 0, pushCount: 0, buckets, createdAt: Date.now() }), { implicitStatus: true });
  });
  toast(tx("toast.projectDuplicated", { name: p.name }));
  return p;
}
/** Delete project → trash. `withTasks`: Vikunja (tasks go to trash) vs Mindwtr (tasks detached, kept). */
function trashProject(pid, withTasks) {
  const ids = [pid, ...projectDescendants(pid)]; const now = Date.now();
  const touched = [];
  ids.forEach(id => { const p = S.projects[id]; p.deletedAt = now; p.trashedWith = pid; saveProject(p); });
  all().filter(t => ids.includes(t.projectId)).forEach(t => {
    if (withTasks) { t.deletedAt = now; t.trashedWith = pid; } else { t.prevProjectId = t.projectId; t.projectId = null; t.sectionId = null; t.buckets = {}; }
    touched.push(t.id); saveTask(t); remindersChanged(t);
  });
  toast(tx("toast.projectTrashed", { name: S.projects[pid].name }), () => restoreProject(pid));
  return touched.length;
}
/** Restore a project from Trash with the sub-projects and tasks trashed with it; refused while its parent is in Trash. */
function restoreProject(pid) {
  const p = S.projects[pid]; if (!p) return;
  if (p.parentId && S.projects[p.parentId] && S.projects[p.parentId].deletedAt) { toast(tx("toast.restoreParent")); return; }
  const ids = Object.values(S.projects).filter(x => x.deletedAt && (x.id === pid || x.trashedWith === pid || projectDescendants(pid).includes(x.id))).map(x => x.id);
  ids.forEach(id => { const x = S.projects[id]; x.deletedAt = null; delete x.trashedWith; saveProject(x); });
  Object.values(S.tasks).filter(t => t.trashedWith === pid).forEach(t => { t.deletedAt = null; delete t.trashedWith; placeInBuckets(t, isDoneStatus(t) ? "done" : "reopen"); saveTask(t); remindersChanged(t); });
}
/** Delete a project for good with the tasks and sub-projects trashed with it (tombstones that win over every copy). */
function purgeProject(pid) {
  Object.values(S.tasks).filter(t => t.trashedWith === pid || (t.projectId === pid && t.deletedAt)).forEach(t => purgeTask(t.id));
  Object.values(S.projects).filter(x => x.id === pid || x.trashedWith === pid).forEach(x => { delete S.projects[x.id]; x.deletedAt = purgeStamp(x); persistProject(x, true); });
  scheduleRender();
}
/** Add a context (lower case, without @) to the settings list when new. Returns the normalised context. */
function ensureContext(c) { c = c.toLowerCase().replace(/^@/, ""); if (!S.settings.contexts.includes(c)) { S.settings.contexts.push(c); saveSettings(); } return c; }
/** Give a tag (lower case, without # + *) a palette colour in settings when new. Returns the normalised tag. */
function ensureTag(l) { l = l.toLowerCase().replace(/^[#+*]/, ""); S.settings.tagColors = S.settings.tagColors || {}; if (!S.settings.tagColors[l]) { S.settings.tagColors[l] = PALETTE[Object.keys(S.settings.tagColors).length % PALETTE.length]; saveSettings(); } return l; }
/** Add a person by name to settings.people when no one has that name yet (case-insensitive). Returns the trimmed name. */
function ensurePerson(name) { name = (name || "").trim(); if (!name) return ""; S.settings.people = S.settings.people || []; if (!S.settings.people.some(p => p.name.toLowerCase() === name.toLowerCase())) { S.settings.people.push({ id: newId(), name, note: "", link: "" }); saveSettings(); } return name; }
/** opts → Pipes "tags:all" / "contexts:all" (js/projects/dropped-tags.js leaves dropped ones out unless opts.withDropped). */
function allTags(opts) { const set = new Set(Object.keys(S.settings.tagColors || {})); all().forEach(t => (t.tags || []).forEach(x => set.add(x))); return Pipes.run("tags:all", [...set].sort(), opts); }
/** A project's own labels (Plane 104: project.labels, tag names; [] when it has none). */
const projectLabelList = p => (p && Array.isArray(p.labels) ? p.labels.filter(x => typeof x === "string" && x) : []);
/** Add tag l to project p's own labels (does not save). */
function addProjectLabel(p, l) { if (p && l && !projectLabelList(p).includes(l)) p.labels = projectLabelList(p).concat([l]); }
/** The labels a task's picker offers: every tag, or with "Labels belong to a project" (settings.projectLabels, C41) and a
 * project that has labels, that project's labels plus the task's own tags, sorted. */
function taskLabelChoices(t) {
  const p = t && t.projectId ? S.projects[t.projectId] : null; const own = projectLabelList(p);
  if (!S.settings.projectLabels || !own.length) return allTags();
  return [...new Set(own.concat((t && t.tags) || []))].sort();
}
/** Every context in settings and on tasks, with the parents of nested contexts (a/b gives a), sorted, through the
 * contexts:all pipe. */
function allContexts(opts) { const set = new Set(S.settings.contexts || []); all().forEach(t => (t.contexts || []).forEach(x => { set.add(x); const parts = x.split("/"); for (let i = 1; i < parts.length; i++) set.add(parts.slice(0, i).join("/")); })); return Pipes.run("contexts:all", [...set].sort(), opts); }

/* -- lifecycle sweep (auto-archive, trash purge) -- */
/** @type {(() => void)[]} */
const SWEEP_HOOKS = []; // fns() run on each sweep (hourly + on load)
/** @type {((task: Task, next: Task | null) => void)[]} */
const COMPLETE_HOOKS = []; // fns(task, nextInstance|null) after a task is completed
let sweepDepth = 0;
/** True while the lifecycle sweep runs: its writes are housekeeping, not user actions (js/taskwarrior/undo.js does not journal them). */
const sweepRunning = () => sweepDepth > 0;
/** A shared space's record (personal sweeps leave it alone or use the defaults: CONTRACT.md "Choose how Trellis works") */
const spaceRec = r => typeof TrellisSpaces === "object" && TrellisSpaces.isSpaceRec(r);
/** A task's myDay, focused, focusOrder, pinned or pos as this member sees it: a space record's are the member's own (C68, js/spaces/spaces.js vsGet) */
const VS = (t, k) => (spaceRec(t) ? TrellisSpaces.vsGet(t, k) : t[k]);
/** Periodic housekeeping over every workspace: run SWEEP_HOOKS, then Engine.lifecycle archives and purges tasks and
 * projects past their retention (shared space records with default settings). */
function sweep() {
  if (!S.ready) return;
  sweepDepth++;
  try { inAllWorkspaces(() => { // js/projects/workspaces.js: the sweep and its hooks see every workspace, not only the open one
    SWEEP_HOOKS.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
    const ts = Object.values(S.tasks), ps = Object.values(S.projects);
    [[x => !spaceRec(x), S.settings], [spaceRec, {}]].forEach(([f, s]) => {
      const l = Engine.lifecycle(ts.filter(f), ps.filter(f), new Date(), s);
      l.archive.forEach(id => { const t = S.tasks[id]; t.status = "archived"; t.archivedAt = Date.now(); saveTask(t); });
      l.purge.forEach(purgeTask);
      l.purgeProjects.forEach(purgeProject);
    });
  }); } finally { sweepDepth--; }
}

/* -- every workspace (S.tasks & co. list the open workspace: store.js views, js/projects/workspaces.js filter) -- */
/** {tasks, projects, areas, settings} of every workspace: backups, full exports, reminders, import dedupe. */
function allWorkspacesData() {
  const d = typeof wsAllData === "function" ? wsAllData() : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings };
  // Document pages (S.pages) of every workspace; backups carry them as settings.pages, which a restore migrates back (js/notes/pages-store.js)
  const pages = ownRecords(S.pages); d.pages = pages;
  if (pages.length) { const map = {}; pages.forEach(g => { map[g.id] = g; }); d.settings = Object.assign({}, d.settings, { pages: map }); }
  return d;
}
/** Run fn synchronously with every workspace visible to Object.values(S.tasks), all() and S.settings.areas. */
function inAllWorkspaces(fn) { return RenderPass.write(() => (typeof wsAllScope === "function" ? wsAllScope(fn) : fn())); }
/** Every record of a collection, every workspace: S.tasks / S.projects / S.pages (or a name) → the Store's canonical map. */
const ownRecords = coll => { const name = typeof coll === "string" ? coll : Store.collOf(coll); return Object.values(name ? Store.all(name) : coll || {}).filter(x => x && typeof x === "object"); };
/** Before a restore replaces S[name] with `incoming`: keeps other workspaces' records when the backup only has the open one. */
function keepOtherWorkspaces(name, incoming) { return typeof wsCarryOver === "function" ? wsCarryOver(name, incoming) : incoming; }

/* -- toasts -- */
const UNDO_WRAP = []; // fns(undo) → undo: wrap a toast's Undo action (js/taskwarrior/undo.js ties it to its journal entry)
let UNDO_JOIN = null; // () → void: writes since the last toast join that toast's undo step (js/taskwarrior/undo.js sets it)
/* Pipes "toast:msg" first (js/security/redaction.js's SECURITY stage: secrets redacted before any "toast:show" listener sees
   the text), then Hooks.ask("toast:show", {msg, undo, keep}): false shows nothing */
function toast(msg, undo, keep) {
  msg = Pipes.run("toast:msg", msg);
  const c = { msg, undo, keep }; if (!Hooks.ask("toast:show", c)) { if (c.error) throw c.error; return; } // c.error: a guard that failed
  if (undo) undo = UNDO_WRAP.reduce((u, w) => w(u), undo);
  if (undo && window.lpGet && lpGet("undoToasts") === false) { S.lastUndo = undo; if (!keep) return; undo = null; } // Undo notices off: Ctrl+Z / z still undo; keep: a notice to show anyway, without the button
  const el = document.createElement("div"); el.className = "toast"; el.innerHTML = `<span>${esc(typeof msg === "string" && typeof I7s === "function" ? I7s(msg) : msg)}</span>${undo ? `<button>${esc(tx("toast.undo"))}</button>` : ""}`;
  if (undo) { S.lastUndo = () => { undo(); el.remove(); }; el.querySelector("button").onclick = () => { undo(); el.remove(); S.lastUndo = null; }; }
  $("#toasts").appendChild(el); setTimeout(() => el.remove(), undo ? 7000 : 3800);
  while ($("#toasts").children.length > 3) $("#toasts").firstChild.remove();
}
