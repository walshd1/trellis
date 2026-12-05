/* Per-task time zone (task.tz): reminders, the calendar and the row chip in this device's zone (pure: W5B; Node; prefix w5b).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5b-tz. Registers: DRAWER_SECTIONS, ROW_META, Pipes: reminders:times, cal:items. Strings: w6d.*.
 * Tests: wave5-big.smoke.js.
 */
"use strict";
(() => {
  const fmtCache = {};
  /** Whether tz is an IANA time zone this browser knows. */
  function validTz(tz) { if (!tz || typeof tz !== "string") return false; try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; } }
  /** The wall-clock parts {y, mo, d, h, mi, s} of instant ms in zone tz (formatters cached per zone). */
  function parts(tz, ms) {
    const f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    const p = {}; f.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; }); return p;
  }
  /** Minutes the zone is ahead of UTC at instant ms. */
  function offsetMin(tz, ms) { const p = parts(tz, ms); const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second); return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000); }
  /** "YYYY-MM-DDTHH:MM" wall time in tz → epoch ms (DST gaps move forward, overlaps take the first instant). */
  function wallToMs(wall, tz) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(wall || "")); if (!m) return NaN;
    const base = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    let ms = base - offsetMin(tz, base) * 60000; ms = base - offsetMin(tz, ms) * 60000; return ms;
  }
  function msToWall(ms, tz) { const p = parts(tz, ms); return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, "0")}:${p.minute}`; }
  /** Wall time in zone `from` → the same instant as wall time in zone `to`. Date-only values and unknown zones pass through. */
  function convertWall(wall, from, to) {
    if (!wall || String(wall).length <= 10 || !from || !to || from === to || !validTz(from) || !validTz(to)) return wall;
    const ms = wallToMs(wall, from); return isNaN(ms) ? wall : msToWall(ms, to);
  }
  const api = { validTz, offsetMin, wallToMs, msToWall, convertWall };
  Object.assign(this.document ? W5B : this, api); // this: window (page) or module.exports (Node)
})();

(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { IT } = W._h;
  /* 3. Per-task time zone (Todoist 20)
     task.tz: IANA zone or absent. Absent = floating: times follow the time zone this device uses (Settings → Time zone).
     With tz, the task's stored times are wall-clock times in that zone; reminders, the calendar and the row chip show
     them in this device's zone. */
  const devZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; } };
  const appZone = () => (typeof I18nX !== "undefined" && I18nX.zone && I18nX.zone()) || devZone();
  const taskTz = t => (t && t.tz && W5B.validTz(t.tz) ? t.tz : null);
  const toHere = (t, s) => { const z = taskTz(t); return z && s && s.length > 10 ? W5B.convertWall(s, z, appZone()) : s; };
  W.tz = { toHere, appZone };
  Pipes.add("reminders:times", (out, t) => {
    const z = taskTz(t);
    if (!z || !Array.isArray(out) || z === appZone()) return out;
    return out.map(x => Object.assign({}, x, { at: W5B.convertWall(x.at, z, appZone()) })).sort((a, b) => a.at.localeCompare(b.at));
  });
  Pipes.add("cal:items", items => {
    return (items || []).filter(i => !(i.cont && taskTz(i.t))).map(i => {
      const z = taskTz(i.t); if (!z || i.min == null || z === appZone()) return i;
      const hh = String(Math.floor(i.min / 60)).padStart(2, "0"), mm = String(i.min % 60).padStart(2, "0");
      const w = W5B.convertWall(`${i.day}T${hh}:${mm}`, z, appZone());
      return Object.assign({}, i, { day: w.slice(0, 10), min: +w.slice(11, 13) * 60 + +w.slice(14, 16), tz: z });
    });
  });
  /** Every time zone the browser lists (Intl.supportedValuesOf), or a short built-in list where it can't. */
  const zoneList = () => { let l = []; try { l = Intl.supportedValuesOf("timeZone"); } catch (e) { l = []; } if (!l.length) l = ["UTC", "Europe/London", "Europe/Berlin", "Europe/Paris", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney"]; return l; };
  const tzShort = z => String(z).split("/").pop().replace(/_/g, " ");
  const hm = s => (typeof fmtTime === "function" ? fmtTime(s.slice(11, 16)) : s.slice(11, 16));
  DRAWER_SECTIONS.push(t => {
    if (!t || (!taskTz(t) && ![t.due, t.start, t.end, t.planned].some(x => x && x.length > 10))) return ""; /* w6d: planned (Todoist date) too */
    const z = taskTz(t); const here = appZone();
    const opts = [`<option value="">${esc(IT("tzFloat", "Floating: follows your time zone ({zone})", { zone: tzShort(here) }))}</option>`].concat(zoneList().map(x => `<option value="${esc(x)}" ${x === z ? "selected" : ""}>${esc(x.replace(/_/g, " "))}</option>`));
    const lines = z ? ["due", "planned", "start", "end"].filter(k => t[k] && t[k].length > 10).map(k => { const loc = toHere(t, t[k]); return `<div class="w5b-tzline">${esc(IT("tzLine", "{what}: {time} in {zone} = {here} your time", { what: k === "planned" ? (typeof LX === "function" ? LX("w6d.tzPlanned", "Date") : "Date") : IT("tzF." + k, { due: "Due", start: "Start", end: "End" }[k]), time: hm(t[k]), zone: tzShort(z), here: (loc.slice(0, 10) !== t[k].slice(0, 10) ? fmtDate(loc.slice(0, 10)) + " " : "") + hm(loc) }))}</div>`; }).join("") : "";
    return `<div class="w5b-tz"><div class="section-t">${esc(IT("tzTitle", "Time zone"))}</div><select class="ctl sm" data-act-change="w5b-tz" aria-label="${esc(IT("tzTitle", "Time zone"))}">${opts.join("")}</select>${lines}<p class="muted w5b-small">${esc(IT("tzHelp", "A fixed zone keeps the task at that clock time in that place (a call at 9:00 in New York); floating tasks stay at the same clock time wherever you are."))}</p></div>`;
  });
  ACT["w5b-tz"] = el => { const t = S.tasks[S.openId]; if (!t) return; const v = el.value && W5B.validTz(el.value) ? el.value : null; if (v) t.tz = v; else delete t.tz; saveTask(t); if (typeof remindersChanged === "function") remindersChanged(t); renderDrawer(); };
  ROW_META.push(t => {
    const z = taskTz(t); const d = t && t.due && t.due.length > 10 ? t.due : t && t.planned && t.planned.length > 10 ? t.planned : null; /* w6d: planned too */
    if (!z || !d || z === appZone()) return "";
    const loc = toHere(t, d);
    return `<span class="w5b-tzchip" title="${esc(IT("tzChip", "{time} in {zone}", { time: hm(d), zone: z }))}">🌐 ${esc(IT("tzHere", "{time} here", { time: (loc.slice(0, 10) !== d.slice(0, 10) ? fmtDate(loc.slice(0, 10)) + " " : "") + hm(loc) }))}</span>`;
  });

  addStyle(`
    .w5b-tz select{max-width:100%}.w5b-tzline{font-size:12px;margin-top:4px}
    .w5b-tzchip{color:var(--muted)}
  `);
})();
