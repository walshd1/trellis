/* Trellis platform glue: native notifications, sync providers, capture, calendar feeds and
   bring-your-own AI for the desktop (Tauri), mobile (Capacitor) and installable web (PWA) builds.
   Loaded only in builds made by scripts/build-web.js (right after core.js); the claude.ai
   artifact never loads it. Every integration with optional modules (storage.js, sync.js, the
   self-hosted sync client) is guarded, so this file works whether or not they exist.

   Globals it adds:  TrellisPlatform, externalCalendarEvents(rangeStart, rangeEnd),
                     TRELLIS_CALENDAR_OVERLAYS (when registerCalendarOverlay is absent),
                     TRELLIS_AI (when the user turns on their own AI key).
   Also: the native Settings section (injected before Data), secrets in the OS keychain, deep links (trellis://), the
   Google Drive / WebDAV / folder / self-hosted sync providers, the PWA build's Lazy group "pwaplus" (js/platform/pwa-sw.js,
   pwa-plus.js) and js/platform/native-shell.js on first native use. ACT: pf (data-do: sync-now, folder-pick, gdrive-signin,
   selfhosted-test, test-notify, ics-refresh …), pf-set, pf-secret, pf-provider, pf-webdav, pf-autostart, pf-shortcut,
   form:pf-ics. Registers: Lazy.group pwaplus, Store.on change (reschedule reminders, sync after edits).
   Node: requiring it gives TrellisPlatform. Tests: test/platform.smoke.js, test/redteam-client.smoke.js,
   test/d-integrations.test.js, test/link-preview-net.test.js, test/wave10-ai.smoke.js. */
"use strict";
const TrellisPlatform = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  // the inbound boundary (lib/inbound.js): every deep link, native event, worker message and AI reply is checked here first
  const IN = (typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js");
  /** Safe JSON that throws a SyntaxError on failure, as JSON.parse did (web API answers). @param {string} t @param {object} [o] */
  const gj = (t, o) => { const r = SJ.parse(t, o || { maxBytes: 16777216, maxDepth: 64 }); if (!r.ok) throw new SyntaxError(r.error.message); return r.value; };
  const W = typeof window !== "undefined" ? window : null;
  const pad2 = n => String(n).padStart(2, "0");

  /* =====================================================================
     Pure helpers (unit-tested in Node)
     ===================================================================== */
  /** Positive 31-bit FNV-1a hash: stable notification ids for Capacitor (Java int). */
  function hashId(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 1) || 1; }
  /** Local wall-clock string "YYYY-MM-DDTHH:MM" (or date-only) → epoch ms in this device's zone. */
  function localToMs(s) {
    const m = String(s || "").match(/^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/); if (!m) return NaN;
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime();
  }
  const ymdOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const stampOf = d => `${ymdOf(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

  /** Private / LAN hosts may use plain http (same rule as Mindwtr's self-hosted sync). */
  function isPrivateHost(host) {
    const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
    if (h === "localhost" || /\.(localhost|local|lan|home\.arpa)$/.test(h)) return true;
    const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (v4) { const [a, b] = [+v4[1], +v4[2]]; return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); }
    if (h.includes(":")) return h === "::1" || /^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h);
    return false;
  }
  /** Returns an error message, or "" when the URL is allowed. allowInsecure: the user's "Allow insecure connections (HTTP)"
   *  override (Mindwtr): plain http to any host (VPN / Tailscale names), used for sync servers only. */
  function checkUrl(raw, allowInsecure) {
    let u; try { u = new URL(raw); } catch (e) { return "Enter a full address that starts with https://"; }
    if (u.protocol === "https:") return "";
    if (u.protocol === "http:") return isPrivateHost(u.hostname) || allowInsecure ? "" : "Use an https:// address. Plain http only works for addresses on your local network, or turn on “Allow insecure connections (HTTP)”.";
    return "Enter a full address that starts with https://";
  }

  /** Upcoming reminder moments to hand to the OS: open tasks, next `days`, at most `max`. */
  function computeSchedule(tasks, now, timesFn, o = {}) {
    const days = o.days ?? 14, max = o.max ?? 60, fmt = o.format || (s => s);
    const nowMs = +now, endMs = nowMs + days * 864e5; const out = [];
    for (const t of tasks || []) {
      if (!t || t.deletedAt) continue;
      let xs = []; try { xs = timesFn(t) || []; } catch (e) { xs = []; }
      for (const x of xs) {
        if (!x || !x.at || x.key === "nag") continue;
        const ms = localToMs(x.at); if (!(ms > nowMs && ms <= endMs)) continue;
        const fk = `${x.key}@${x.at}`; if (t.firedKeys && t.firedKeys[fk]) continue;
        const key = `${t.id}|${fk}`;
        out.push({ key, id: hashId(key), taskId: t.id, at: x.at, atMs: ms, title: `${x.label || "Reminder"}: ${t.title || "Task"}`.slice(0, 200), body: t.due ? `Due ${fmt(t.due)}` : "Trellis Tasks" });
      }
    }
    out.sort((a, b) => a.atMs - b.atMs || a.key.localeCompare(b.key));
    return out.slice(0, max);
  }

  /** trellis://add?text=…  |  web+trellis:add?…  |  trellis://open?id=…  → {action, params} or null */
  function parseDeepLink(raw) {
    const link = IN.deepLink(raw); // inbound boundary: scheme, parameter names and values checked; null when anything is off
    if (!link) return null;
    const { params, action } = link;
    if (action === "add" || action === "capture" || action === "new") {
      const text = [params.text || params.title || "", params.url || ""].filter(Boolean).join(" ").trim();
      return { action: "add", text, notes: params.notes || "", params };
    }
    // share: what the system share sheet or the share target hands over; it only fills the capture sheet (handleDeepLink)
    if (action === "share") return { action, text: [params.title || "", params.text || "", params.url || ""].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" ").trim(), params };
    return { action, params };
  }

  /** What a capture deep link without text asks for: "voice" (trellis://capture?voice=1: the Android quick-settings tile's long
   *  press and the "Voice capture" launcher shortcut), "sheet" (?sheet=1: the tile and "New task"), else null (add the text). */
  function captureMode(d) {
    if (!d || d.action !== "add" || d.text) return null;
    const on = v => v != null && v !== "" && v !== "0" && v !== "false";
    return on(d.params && d.params.voice) ? "voice" : on(d.params && d.params.sheet) ? "sheet" : null;
  }

  /** Pull the first JSON value out of a model reply (handles code fences and chatter). */
  function extractJSON(text) {
    const s = String(text || "").trim(); const fence = s.match(/```(?:json)?([\s\S]*?)```/i); const body = fence ? fence[1].trim() : s;
    { const r = SJ.parse(body, { maxBytes: 4194304, maxDepth: 64 }); if (r.ok) return r.value; }
    const i = body.search(/[[{]/); if (i < 0) throw new Error("The AI reply had no JSON in it.");
    const open = body[i], close = open === "[" ? "]" : "}"; let depth = 0, inStr = false, esc = false;
    for (let j = i; j < body.length; j++) {
      const c = body[j];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === open) depth++; else if (c === close && --depth === 0) { const r = SJ.parse(body.slice(i, j + 1), { maxBytes: 4194304, maxDepth: 64 }); if (!r.ok) throw new Error(r.error.message); return r.value; }
    }
    throw new Error("The AI reply had incomplete JSON.");
  }

  /** File names from a WebDAV PROPFIND multistatus body. */
  function parsePropfind(xml) {
    const out = []; const re = /<(?:[a-z0-9]+:)?href>([^<]*)<\/(?:[a-z0-9]+:)?href>/gi; let m;
    while ((m = re.exec(String(xml || "")))) { let h = m[1].trim().replace(/&amp;/g, "&"); try { h = decodeURIComponent(h); } catch (e) {} const name = h.replace(/\/+$/, "").split("/").pop(); if (name) out.push(name); }
    return out;
  }
  const SYNC_FILE_RE = /^trellis-sync-[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}\.json$/;
  const syncFileName = id => `trellis-sync-${String(id).replace(/[^A-Za-z0-9_.-]/g, "").replace(/^\.+/, "").slice(0, 80) || "device"}.json`;

  /** Minimal last-writer-wins merge, used only when sync.js (mergeSnapshots) isn't loaded.
      Snapshot shape: {format:"trellis-sync", version:1, deviceId, deviceName, savedAt,
      tasks:{id:Task}, projects:{id:Project}, settings, tombstones:{id:ms}} (arrays accepted too). */
  function mergeFallback(local, remotes) {
    const toMap = x => Array.isArray(x) ? Object.fromEntries(x.filter(Boolean).map(o => [o.id, o])) : Object.assign({}, x || {});
    const stamp = o => Math.max(+o.updatedAt || 0, +o.deletedAt || 0, +o.completedAt || 0);
    const out = Object.assign({}, local, { tasks: toMap(local.tasks), projects: toMap(local.projects), tombstones: Object.assign({}, local.tombstones || {}) });
    let settingsAt = +local.settingsUpdatedAt || +local.savedAt || 0;
    for (const r of remotes) {
      if (!r || (r.format && r.format !== "trellis-sync")) continue;
      for (const k of ["tasks", "projects"]) for (const o of Object.values(toMap(r[k]))) { if (!o || !o.id) continue; const cur = out[k][o.id]; if (!cur || stamp(o) > stamp(cur)) out[k][o.id] = o; }
      Object.entries(r.tombstones || {}).forEach(([id, at]) => { out.tombstones[id] = Math.max(+out.tombstones[id] || 0, +at || 0); });
      const rAt = +r.settingsUpdatedAt || +r.savedAt || 0; if (r.settings && Object.keys(r.settings).length && rAt > settingsAt) { out.settings = r.settings; settingsAt = rAt; }
    }
    for (const [id, at] of Object.entries(out.tombstones)) for (const k of ["tasks", "projects"]) if (out[k][id] && stamp(out[k][id]) <= at) delete out[k][id];
    return out;
  }

  /* ---------- ICS (iCalendar) ---------- */
  const tzFmt = {};
  /** The offset of time zone tz from UTC at instant ms, in milliseconds (formatter cached per zone). */
  function tzOffsetMs(ms, tz) {
    const f = tzFmt[tz] || (tzFmt[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    const p = {}; f.formatToParts(new Date(ms)).forEach(x => { p[x.type] = +x.value; });
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - ms;
  }
  /** The instant of a wall-clock time in time zone tz (two passes so DST changes land right); the device's local time
   * when the zone is unknown. */
  function zonedToMs(y, mo, d, h, mi, s, tz) {
    const guess = Date.UTC(y, mo - 1, d, h, mi, s);
    try { const o1 = tzOffsetMs(guess, tz); const r = guess - o1; const o2 = tzOffsetMs(r, tz); return o1 === o2 ? r : guess - o2; }
    catch (e) { return new Date(y, mo - 1, d, h, mi, s).getTime(); }
  }
  /** → {date:"YYYY-MM-DD"} (all-day) or {ms} (an instant). */
  function parseICSTime(v, params = {}) {
    const val = String(v || "").trim();
    let m = val.match(/^(\d{4})(\d\d)(\d\d)$/);
    if (m || params.VALUE === "DATE") { m = m || val.match(/^(\d{4})(\d\d)(\d\d)/); return m ? { date: `${m[1]}-${m[2]}-${m[3]}` } : null; }
    m = val.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z)?$/i); if (!m) return null;
    const [y, mo, d, h, mi, s] = [+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0)];
    if (m[7]) return { ms: Date.UTC(y, mo - 1, d, h, mi, s) };
    const tz = params.TZID ? String(params.TZID).replace(/^"|"$/g, "").replace(/^\//, "") : "";
    if (tz) return { ms: zonedToMs(y, mo, d, h, mi, s, tz) };
    return { ms: new Date(y, mo - 1, d, h, mi, s).getTime() };
  }
  /** An iCalendar DURATION ("P1DT2H", "-PT15M", weeks) in milliseconds; 0 when it does not parse. */
  function parseDuration(v) {
    const m = String(v || "").match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i); if (!m) return 0;
    const ms = (((+m[2] || 0) * 7 + (+m[3] || 0)) * 86400 + (+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0)) * 1000;
    return m[1] === "-" ? -ms : ms;
  }
  const icsText = v => String(v || "").replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
  /** Parse VEVENTs from an .ics body. */
  function parseICS(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
    const events = []; let cur = null, nested = 0;
    for (const line of lines) {
      if (/^BEGIN:VEVENT$/i.test(line)) { cur = { exdates: [] }; nested = 0; continue; }
      if (/^END:VEVENT$/i.test(line)) { if (cur && cur.start && !/^CANCELLED$/i.test(cur.status || "") && !cur.ownPush) events.push(cur); cur = null; continue; }
      if (!cur) continue;
      if (/^BEGIN:/i.test(line)) { nested++; continue; }
      if (/^END:/i.test(line)) { nested = Math.max(0, nested - 1); continue; }
      if (nested) continue;
      let q = false, idx = -1; for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; else if (c === ":" && !q) { idx = i; break; } }
      if (idx < 0) continue;
      const [name, ...ps] = line.slice(0, idx).split(";"); const value = line.slice(idx + 1);
      const params = {}; ps.forEach(p => { const [k, v] = p.split("="); if (k) params[k.toUpperCase()] = v; });
      switch (name.toUpperCase()) {
        case "UID": cur.uid = value; break;
        case "SUMMARY": cur.summary = icsText(value); break;
        case "LOCATION": cur.location = icsText(value); break;
        case "URL": cur.url = value; if (/^trellis:task\//.test(value)) cur.ownPush = true; break; // round 10 (201): our own pushed event
        case "X-TRELLIS-TASK": cur.ownPush = true; break;
        case "STATUS": cur.status = value; break;
        case "DTSTART": cur.start = parseICSTime(value, params); break;
        case "DTEND": cur.end = parseICSTime(value, params); break;
        case "DURATION": cur.duration = parseDuration(value); break;
        case "RECURRENCE-ID": cur.recurrenceId = parseICSTime(value, params); break;
        case "RRULE": cur.rrule = Object.fromEntries(value.split(";").map(kv => kv.split("=")).filter(a => a[0]).map(([k, v]) => [k.toUpperCase(), v])); break;
        case "EXDATE": value.split(",").forEach(v => { const t = parseICSTime(v, params); if (t) cur.exdates.push(t); }); break;
      }
    }
    // Moved / edited instances replace their original occurrence.
    for (const e of events) if (e.recurrenceId) { const master = events.find(x => x !== e && x.uid === e.uid && x.rrule); if (master) master.exdates.push(e.recurrenceId); }
    return events;
  }
  const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const parseYmdLocal = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  /** A calendar range bound (Date, YYYY-MM-DD as local midnight, the next midnight for end, or any date string) in
   * milliseconds. */
  const toRangeMs = (v, end) => { if (v instanceof Date) return +v; const s = String(v); if (/^\d{4}-\d\d-\d\d$/.test(s)) { const d = parseYmdLocal(s); if (end) d.setDate(d.getDate() + 1); return +d; } return localToMs(s); };
  /** Expand parsed events into instances overlapping [rangeStart, rangeEnd] (dates inclusive). */
  function expandICS(events, rangeStart, rangeEnd, source = "ics", o = {}) {
    const rs = toRangeMs(rangeStart, false), re = toRangeMs(rangeEnd, true); const out = []; const cap = o.max || 2000;
    for (const ev of events || []) {
      const allDay = !!ev.start.date;
      const startD = allDay ? parseYmdLocal(ev.start.date) : new Date(ev.start.ms);
      let durMs;
      if (ev.end) durMs = allDay ? (ev.end.date ? +parseYmdLocal(ev.end.date) - +startD : 864e5) : (ev.end.ms != null ? ev.end.ms - ev.start.ms : 0);
      else durMs = ev.duration || (allDay ? 864e5 : 0);
      const exKeys = new Set((ev.exdates || []).map(x => x.date ? x.date : stampOf(new Date(x.ms))));
      const keyOf = d => allDay ? ymdOf(d) : stampOf(d);
      const emit = d => {
        if (exKeys.has(keyOf(d)) || (allDay && exKeys.has(ymdOf(d)))) return;
        const s = +d, e = s + Math.max(durMs, 0);
        if (!(e > rs || (durMs <= 0 && s >= rs)) || s >= re) return;
        let endStr;
        if (allDay) { const last = new Date(d); last.setDate(last.getDate() + Math.max(1, Math.round(durMs / 864e5)) - 1); endStr = ymdOf(last); }
        else endStr = stampOf(new Date(e));
        out.push({ id: `${source}:${ev.uid || ev.summary}:${keyOf(d)}`, title: ev.summary || "(No title)", start: keyOf(d), end: endStr, allDay, url: ev.url || "", location: ev.location || "", source });
      };
      const r = ev.rrule;
      if (!r || !r.FREQ) { emit(startD); continue; }
      const freq = r.FREQ.toUpperCase(), interval = Math.max(1, +r.INTERVAL || 1), count = r.COUNT ? +r.COUNT : Infinity;
      const until = r.UNTIL ? (t => t ? (t.date ? +parseYmdLocal(t.date) + 864e5 - 1 : t.ms) : Infinity)(parseICSTime(r.UNTIL, {})) : Infinity;
      const byDay = r.BYDAY ? r.BYDAY.split(",").map(x => DAY_CODES.indexOf(x.replace(/^[+-]?\d+/, "").toUpperCase())).filter(x => x >= 0) : null;
      const byMonthDay = r.BYMONTHDAY ? r.BYMONTHDAY.split(",").map(Number).filter(Boolean) : null;
      let n = 0, guard = 0;
      const take = d => { if (+d < +startD) return true; if (+d > until || n >= count) return false; n++; emit(d); return true; };
      const at = (base, f) => { const d = new Date(base); f(d); return d; };
      if (freq === "DAILY" || freq === "YEARLY" || (freq === "MONTHLY" && !byMonthDay)) {
        for (let i = 0; guard++ < 20000; i++) {
          const d = at(startD, x => { if (freq === "DAILY") x.setDate(x.getDate() + i * interval); else if (freq === "MONTHLY") { x.setDate(1); x.setMonth(x.getMonth() + i * interval); const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); if (startD.getDate() > last) x.setTime(NaN); else x.setDate(startD.getDate()); } else { x.setFullYear(x.getFullYear() + i * interval); } });
          if (isNaN(+d)) continue;
          if (+d >= re || !take(d) || out.length >= cap) break;
        }
      } else if (freq === "MONTHLY") {
        for (let i = 0; guard++ < 5000; i++) {
          const monthStart = at(startD, x => { x.setDate(1); x.setMonth(x.getMonth() + i * interval); });
          if (+monthStart >= re) break;
          const last = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
          let stop = false;
          for (const md of [...byMonthDay].map(v => v < 0 ? last + 1 + v : v).filter(v => v >= 1 && v <= last).sort((a, b) => a - b)) {
            const d = at(monthStart, x => x.setDate(md)); if (!take(d)) { stop = true; break; }
          }
          if (stop || out.length >= cap) break;
        }
      } else if (freq === "WEEKLY") {
        const days = byDay && byDay.length ? byDay : [startD.getDay()];
        const wkst = 1; const weekStart = at(startD, x => x.setDate(x.getDate() - ((x.getDay() - wkst + 7) % 7)));
        const order = [...days].sort((a, b) => ((a - wkst + 7) % 7) - ((b - wkst + 7) % 7));
        let stop = false;
        for (let w = 0; !stop && guard++ < 5000; w++) {
          const ws = at(weekStart, x => x.setDate(x.getDate() + w * 7 * interval));
          if (+ws >= re) break;
          for (const wd of order) { const d = at(ws, x => x.setDate(x.getDate() + ((wd - wkst + 7) % 7))); if (!take(d)) { stop = true; break; } }
          if (out.length >= cap) break;
        }
      } else emit(startD);
    }
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }

  /** Compare dotted versions ("v2.1.0" vs "2.0.9"): 1 when a is newer, -1 when older, 0 when equal. A pre-release is
   *  older than its release and pre-releases order by their identifiers (2.0.0-beta.1 < 2.0.0-beta.2 < 2.0.0-rc.1 < 2.0.0);
   *  build metadata (+…) is ignored. */
  function compareVersions(a, b) {
    const parts = v => { const s = String(v || "").trim().replace(/^v/i, "").split("+")[0]; const i = s.indexOf("-"); return [(i < 0 ? s : s.slice(0, i)).split(".").slice(0, 3).map(x => parseInt(x, 10) || 0), i < 0 ? null : s.slice(i + 1).split(".")]; };
    const [x, xp] = parts(a), [y, yp] = parts(b);
    for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; }
    if (!xp || !yp) return xp === yp ? 0 : xp ? -1 : 1;
    for (let i = 0; i < Math.max(xp.length, yp.length); i++) {
      const p = xp[i], q = yp[i]; if (p === q) continue; if (p == null) return -1; if (q == null) return 1;
      const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
      if (pn && qn) return +p > +q ? 1 : -1; if (pn !== qn) return pn ? -1 : 1; return p > q ? 1 : -1;
    }
    return 0;
  }
  const pure = { compareVersions, hashId, localToMs, isPrivateHost, checkUrl, computeSchedule, parseDeepLink, captureMode, extractJSON, parsePropfind, mergeFallback, parseICS, expandICS, parseICSTime, syncFileName, SYNC_FILE_RE };
  if (!W || typeof document === "undefined") return pure;

  /* =====================================================================
     Runtime (browser / webview only)
     ===================================================================== */
  const env = () => {
    const tauri = !!(W.__TAURI__ && W.__TAURI__.core && W.__TAURI__.core.invoke);
    const cap = !!(W.Capacitor && typeof W.Capacitor.isNativePlatform === "function" && W.Capacitor.isNativePlatform());
    const kind = tauri ? "desktop" : cap ? (W.Capacitor.getPlatform && W.Capacitor.getPlatform() === "ios" ? "ios" : "android") : (W.TRELLIS_PLATFORM || "web");
    return { tauri, cap, kind, app: tauri || cap, mobile: cap };
  };
  const invoke = (cmd, args) => W.__TAURI__.core.invoke(cmd, args || {});
  const capPlugin = name => (W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins[name]) || null;
  const tauriListen = (ev, fn) => { try { return W.__TAURI__.event.listen(ev, e => fn(e.payload)); } catch (e) { return null; } };
  const has = name => { try { return typeof W[name] === "function"; } catch (e) { return false; } };
  const hasS = () => typeof S !== "undefined";
  const toastSafe = msg => { if (has("toast")) toast(msg); };
  const esc2 = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const log = (...a) => { if (W.TRELLIS_DEBUG) console.log("[platform]", ...a); };

  /* ---------- LibreOffice on this computer (desktop/src-tauri/src/office.rs; js/notes/office-export.js "… via LibreOffice") ----------
     CAP.office = {status() → {available, formats}, convert(bytes, kind, to) → Uint8Array}. The ODF file the export just wrote is
     re-packed through the shared sanitiser (lib/odf.js clean(): stored entries, no active or external content) and sent as the
     raw IPC body; the shell checks the same rules again before soffice runs (any script in the window could call it). */
  const officeBridge = () => {
    let status = null;
    return {
      status: () => (status = status || invoke("office_status").catch(() => ({ available: false }))),
      async convert(bytes, kind, to) {
        await Lazy.load("office"); // lib/docmodel.js and lib/odf.js (js/notes/docs-io.js)
        const body = TrellisDocModel.zip(TrellisOdf.clean(await Zip.read(bytes)).files);
        return new Uint8Array(await W.__TAURI__.core.invoke("office_convert", body, { headers: { "X-Trellis-Kind": kind, "X-Trellis-To": to } }));
      },
    };
  };

  /* ---------- per-device config (never synced) ---------- */
  /* Workspace isolation (js/core/storage.js wsPrefix, js/projects/workspace-isolation.js): a workspace with its own sync target keeps its own copy of
     this config and its own secrets; it starts from the shared config with sync turned off. Switching to or from it reloads. */
  const WS_NS = (() => { try { const t = W.TrellisStorage || (typeof TrellisStorage !== "undefined" ? TrellisStorage : null); return t && t.meta && t.meta.wsPrefix ? t.meta.wsPrefix() : ""; } catch (e) { return ""; } })(); // eslint-disable-line no-undef
  const CFG_KEY = "trellis-platform-v1" + (WS_NS ? ":" + WS_NS : "");
  try { if (WS_NS && !W.localStorage.getItem(CFG_KEY)) { const o = SJ.or(W.localStorage.getItem("trellis-platform-v1"), null); if (o) { delete o.sync; W.localStorage.setItem(CFG_KEY, JSON.stringify(o)); } } } catch (e) {}
  /** The default platform configuration: a new device id, notifications on, no sync provider, capture off, no calendar
   * feeds, AI off. */
  const defaults = () => ({
    deviceId: Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), x => (x % 36).toString(36)).join(""),
    deviceName: "",
    notify: { enabled: true },
    sync: { provider: "", webdav: { url: "", user: "" }, gdrive: { clientId: "", clientSecretSet: false, fullDrive: false, folderId: "", email: "" }, selfhosted: { url: "", backupUrl: "", ha: null }, lastSync: 0, lastError: "" },
    capture: { http: false, port: 0 },
    ics: { feeds: [] },
    ai: { enabled: false, provider: "anthropic", baseUrl: "", model: "" },
  });
  let cfg = defaults();
  try { const raw = W.localStorage.getItem(CFG_KEY); if (raw) { const o = SJ.or(raw, {}, { maxDepth: 32 }); cfg = Object.assign(defaults(), o); for (const k of ["notify", "sync", "capture", "ics", "ai"]) cfg[k] = Object.assign(defaults()[k], o[k] || {}); for (const k of ["webdav", "gdrive", "selfhosted"]) cfg.sync[k] = Object.assign(defaults().sync[k], (o.sync || {})[k] || {}); } } catch (e) {}
  if (!cfg.deviceName) cfg.deviceName = ({ desktop: "Desktop", android: "Android", ios: "iPhone or iPad", pwa: "Web app" })[env().kind] || "Trellis";
  const saveCfg = () => { try { W.localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} };
  saveCfg();

  /* ---------- secrets: OS keychain (desktop), secure storage / Preferences (mobile) ---------- */
  const secrets = {
    async get(k) {
      k = WS_NS + k;
      const e = env();
      try {
        if (e.tauri) return await invoke("secret_get", { key: k });
        const SS = capPlugin("SecureStoragePlugin"); if (SS) { try { return (await SS.get({ key: k })).value; } catch (x) { return null; } }
        const P = capPlugin("Preferences"); if (P) return (await P.get({ key: "secret:" + k })).value || null;
      } catch (x) { return null; }
      // browser / PWA: AES-GCM vault with a non-extractable IndexedDB key (js/security/secrets-and-allowlists.js), never plain localStorage
      if (W.TrellisVault) return W.TrellisVault.get("pf:" + k);
      return null;
    },
    async set(k, v) {
      if (v == null || v === "") return this.del(k);
      k = WS_NS + k;
      const e = env();
      if (e.tauri) return invoke("secret_set", { key: k, value: v });
      const SS = capPlugin("SecureStoragePlugin"); if (SS) return SS.set({ key: k, value: v });
      const P = capPlugin("Preferences"); if (P) return P.set({ key: "secret:" + k, value: v });
      if (W.TrellisVault) return W.TrellisVault.set("pf:" + k, v);
    },
    async del(k) {
      k = WS_NS + k;
      const e = env();
      try {
        if (e.tauri) return await invoke("secret_delete", { key: k });
        const SS = capPlugin("SecureStoragePlugin"); if (SS) return await SS.remove({ key: k });
        const P = capPlugin("Preferences"); if (P) return await P.remove({ key: "secret:" + k });
      } catch (x) {}
      try { W.localStorage.removeItem("trellis-secret:" + k); } catch (x) {} // a plain copy from before the vault
      if (W.TrellisVault) return W.TrellisVault.del("pf:" + k);
    },
  };

  /* ---------- Dropbox and Microsoft refresh tokens in the keychain (owner decision 6) ----------
     The secret store above keeps WebDAV and sync-server secrets; the vault (js/security/secrets-and-allowlists.js) hands it
     the refresh tokens of device meta gxDropbox / gxMs too (any workspace), under the fixed key "vault:<name>" (not WS_NS:
     the name carries its workspace). "trellis-vault-native" lists the names (never the values) so they are read back at
     start; a refresh token sealed in the vault before moves here once and leaves the vault. A failed keychain write leaves
     the value in the vault (moved at the next start); a failed delete is listed in "trellis-vault-native-del" and retried
     at every start, and never read back. TrellisVault.wipeNative() deletes everything Trellis keeps in the keychain
     (js/security/applock.js "Forgot it?"). */
  (function vaultHome() {
    const V = W.TrellisVault; const SS = capPlugin("SecureStoragePlugin"); let K = null;
    if (env().tauri) K = { get: k => invoke("secret_get", { key: k }), set: (k, v) => invoke("secret_set", { key: k, value: v }), del: k => invoke("secret_delete", { key: k }) };
    // a refused remove of a key that isn't there counts as done
    else if (SS) K = { get: k => SS.get({ key: k }).then(r => r && r.value, () => null), set: (k, v) => SS.set({ key: k, value: v }), del: k => SS.remove({ key: k }).catch(e => SS.get({ key: k }).then(r => { if (r && r.value) throw e; }, () => null)) };
    if (!V || !K || V.home) return;
    // wave L: the remembered sync keys and this device's sync-server credential go to the keychain too
    const NAT = /^meta:(ws:[^:]+:)?(?:(?:gxDropbox|gxMs)#refreshToken|syncEncKeys|w5dServer#(?:token|devCred|devGuid))$/, IDX = "trellis-vault-native", DEL = IDX + "-del";
    const list = key => { try { const a = SJ.or(W.localStorage.getItem(key), []); return Array.isArray(a) ? a.filter(n => NAT.test(n)) : []; } catch (e) { return []; } };
    const put = (key, n, on) => { const a = list(key).filter(x => x !== n); if (on) a.push(n); try { if (a.length) W.localStorage.setItem(key, JSON.stringify(a)); else W.localStorage.removeItem(key); } catch (e) { /* */ } };
    const idx = () => list(IDX);
    const N = {
      set: (n, v) => Promise.resolve().then(() => K.set("vault:" + n, v)).then(() => { put(IDX, n, true); put(DEL, n, false); }, e => { put(IDX, n, false); throw e; }),
      del: n => { put(IDX, n, false); return Promise.resolve().then(() => K.del("vault:" + n)).then(() => put(DEL, n, false), e => { put(DEL, n, true); throw e; }); },
    };
    V.home = n => (NAT.test(String(n)) ? N : null);
    V.wipeNative = async () => {
      const ws = ["", ...Object.keys((W.TrellisStorage && W.TrellisStorage.meta.get("wsConf", null)) || {}).map(w => "ws:" + w + ":")];
      const keys = [...idx(), ...list(DEL)].map(n => "vault:" + n).concat(...ws.map(p => ["webdav-pass", "gdrive-refresh", "gcal-refresh", "gdrive-client-secret", "selfhosted-token", "ai-key", "capture-token"].map(k => p + k)));
      await Promise.all(keys.map(k => Promise.resolve().then(() => K.del(k)).catch(() => null)));
      return keys.length;
    };
    V.ready = Promise.resolve(V.ready).then(async mode => {
      for (const n of list(DEL)) await N.del(n).catch(() => null);
      for (const n of idx()) { try { const v = await K.get("vault:" + n); if (v) V.adopt(n, v); } catch (e) { /* not there */ } }
      const known = idx(); for (const n of V.names()) if (NAT.test(n) && !known.includes(n)) await V.set(n, V.peek(n));
      try { W.dispatchEvent(new CustomEvent("trellis-vault-change")); } catch (e) { /* readers that started earlier (js/sync/sync.js SyncEnc) read again */ }
      return mode;
    });
  })();

  /* ---------- native HTTP (no CORS in the apps) ---------- */
  const lowerKeys = h => Object.fromEntries(Object.entries(h || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  /** An HTTP request that works in every build: the desktop app's http_request command, Capacitor's native HTTP, else
   * fetch. Resolves {status, headers (lower-case), text, url?}; credentials sent this way are taught to the redaction. */
  async function http(url, o = {}) {
    const method = (o.method || "GET").toUpperCase(), headers = o.headers || {}, body = o.body == null ? null : o.body;
    const e = env();
    try { W.W11X.learn(url, o); } catch (x) { /* redaction learns credentials sent this way too (js/security/redaction.js) */ }
    if (e.tauri) { const r = await invoke("http_request", { method, url, headers, body }); return { status: r.status, headers: lowerKeys(r.headers), text: r.body }; }
    const CH = e.cap && capPlugin("CapacitorHttp");
    if (CH) {
      const r = await CH.request(Object.assign({ url, method, headers, data: body == null ? undefined : body, responseType: "text" }, o.noRedirect ? { disableRedirects: true } : {}));
      return { status: r.status, headers: lowerKeys(r.headers), text: typeof r.data === "string" ? r.data : r.data == null ? "" : JSON.stringify(r.data), url: r.url || url }; // url: after redirects (NET-05)
    }
    const r = await fetch(url, { method, headers, body: body == null ? undefined : body });
    const hs = {}; r.headers.forEach((v, k) => { hs[k.toLowerCase()] = v; });
    return { status: r.status, headers: hs, text: await r.text() };
  }
  /* ---------- public web pages from the mobile app (link titles and previews) ----------
     CapacitorHttp resolves and connects natively with no address check, so a public name that points into the local network
     would be fetched. Here, before every hop: the caller's host check (`ok`, W10A.hostOk), then the name resolved by the app's
     TrellisNet plugin (mobile/native: Android InetAddress, iOS getaddrinfo) and every address put through `ok` too; redirects
     are followed here (disableRedirects), at most 5, each hop checked again. An app build without the plugin asks the person
     once per host, only for a lookup the person started (`o.ask`: a captured address, a pasted link, "Show preview" on a
     card); otherwise the result is `{ask: true}` and nothing is fetched. A yes is remembered on this device for 30 days
     (`trellis-net-hosts-v2`, {host: time}; Settings → Quick capture → Forget… clears it), a no for this session.
     Residual: resolve-then-fetch. CapacitorHttp resolves the name again when it connects, so a name with a very short DNS
     lifetime could answer differently the second time (DNS rebinding). The connection can't be pinned to the checked address:
     https needs the name for TLS and SNI, and neither platform's stack lets a Host header steer it. The desktop shell pins. */
  const NET_KEY = "trellis-net-hosts-v2", NET_TTL = 30 * 864e5, netNo = new Set(); let netQ = Promise.resolve();
  try { W.localStorage.removeItem("trellis-net-hosts-v1"); } catch (x) {} // the first version kept approvals for ever
  /** The remembered network failures (localStorage NET_KEY) that are still within NET_TTL, by key. */
  const netMap = () => { try { const v = SJ.or(W.localStorage.getItem(NET_KEY), {}), now = Date.now(), o = {}; for (const k in v) if (now - v[k] < NET_TTL) o[k] = v[k]; return o; } catch (x) { return {}; } };
  const netOk = host => Object.prototype.hasOwnProperty.call(netMap(), host);
  const netForget = () => { netNo.clear(); try { W.localStorage.removeItem(NET_KEY); } catch (x) {} };
  const netPlugin = () => { const P = capPlugin("TrellisNet"), C = W.Capacitor; return P && (!C.isPluginAvailable || C.isPluginAvailable("TrellisNet")) ? P : null; }; // (a lookup that fails refuses)
  /** Every address `host` resolves to passes `ok` (or, without the plugin, the person allows the host) → true / false /
   *  "ask" (no plugin, not allowed yet, and the person did not start this lookup). */
  async function addrsOk(host, ok, asked) {
    if (/^[\d.]+$/.test(host) || host.includes(":")) return true; // a literal address: `ok` has checked it
    const P = netPlugin();
    if (P) {
      let a; try { a = ((await P.resolve({ host })) || {}).addresses; } catch (x) { return false; }
      return Array.isArray(a) && a.length > 0 && a.every(ip => { ip = String(ip).replace(/%.*$/, ""); return ok("https://" + (ip.includes(":") ? "[" + ip + "]" : ip) + "/"); });
    }
    if (netOk(host)) return true;
    if (netNo.has(host)) return false;
    if (!asked) return "ask";
    const ask = netQ.then(async () => {
      if (netOk(host)) return true; if (netNo.has(host)) return false;
      let msg; try { msg = I18n.t("w10a.netAsk", { host }); } catch (x) { msg = ""; } // eslint-disable-line no-undef
      if (!msg || msg === "w10a.netAsk") msg = `Trellis wants to fetch the page title from ${host}. This version of the app can't check whether that name points into your local network. Allow it?`;
      const yes = !!(await pub.confirm(msg));
      if (yes) { const m = netMap(); m[host] = Date.now(); const keep = Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, 200); try { W.localStorage.setItem(NET_KEY, JSON.stringify(Object.fromEntries(keep.map(k => [k, m[k]])))); } catch (x) {} } else netNo.add(host);
      return yes;
    });
    netQ = ask.catch(() => false); return ask.catch(() => false);
  }
  /** GET a public web page → the http() result (with `url`: the last hop), null when a hop is refused, or {ask: true} when
   *  a host needs the person's yes and `o.ask` is not set. Desktop: the shell resolves, checks and pins every hop itself (and
   *  asks before a new host); a browser has no app HTTP. */
  async function httpPublic(url, o, ok) {
    if (!env().cap) return http(url, o);
    for (let hop = 0; hop <= 5; hop++) {
      let host; try { host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, ""); } catch (x) { return null; }
      const a = ok(url) && (await addrsOk(host, ok, o && o.ask));
      if (a === "ask") return { ask: true };
      if (!a) return null;
      const r = await http(url, Object.assign({}, o, { noRedirect: true }));
      const loc = r.status >= 300 && r.status < 400 && r.headers.location;
      if (!loc) return Object.assign(r, { url });
      try { url = new URL(loc, url).href; } catch (x) { return null; }
    }
    return null;
  }
  /** Native builds: ask GitHub for the latest release (native HTTP, no CORS) and compare it with this build's version. */
  const RELEASES_API = "https://api.github.com/repos/walshd1/trellis/releases/latest";
  /** Ask GitHub for the latest release and compare it with this build's version: {current, latest, newer, url}. A 404
   * (no releases) gives latest null; other errors throw. */
  async function checkForUpdates() {
    const current = (W.TRELLIS_BUILD && W.TRELLIS_BUILD.version) || (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "");
    const r = await http(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
    if (r.status === 404) return { current, latest: null, newer: false, url: "https://github.com/walshd1/trellis/releases" };
    if (r.status < 200 || r.status >= 300) throw new Error(`GitHub answered HTTP ${r.status}`);
    const j = SJ.or(r.text || "{}", {}, { maxBytes: 16777216, maxDepth: 64 }) || {}; const latest = String(j.tag_name || j.name || "").replace(/^v/i, "");
    return { current, latest, newer: !!latest && compareVersions(latest, current) > 0, url: j.html_url || "https://github.com/walshd1/trellis/releases" };
  }
  /** fetch()-compatible wrapper over http(), handed to the self-hosted client. */
  function nativeFetch(url, init = {}) {
    const headers = init.headers && typeof init.headers.forEach === "function" && !Array.isArray(init.headers) ? Object.fromEntries([...init.headers.entries()]) : Object.assign({}, init.headers || {});
    return http(String(url), { method: init.method, headers, body: init.body }).then(r => ({
      ok: r.status >= 200 && r.status < 300, status: r.status, statusText: String(r.status),
      headers: { get: k => r.headers[String(k).toLowerCase()] ?? null, has: k => String(k).toLowerCase() in r.headers },
      text: async () => r.text, json: async () => { const p = SJ.parse(r.text || "null", { maxBytes: 16777216, maxDepth: 64 }); if (!p.ok) throw new SyntaxError(p.error.message); return p.value; },
    }));
  }
  const b64 = s => { const bytes = new TextEncoder().encode(s); let bin = ""; bytes.forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  /** n random characters from the URL-safe set (crypto.getRandomValues). */
  const randomStr = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"[x % 66]).join(""); };

  /* =====================================================================
     Notifications: schedule upcoming reminders with the OS
     ===================================================================== */
  const N = { lastPushed: [], permission: null, inFire: false, timer: null, actionsReady: false };
  /** Capacitor local notifications: ask for permission once, register the reminder actions (Done, Snooze, Open) and the
   * Android channel once. Resolves to whether notifications may be shown. */
  async function capNotifyReady(LN) {
    if (N.permission === null) { try { const p = await LN.checkPermissions(); N.permission = p.display; if (p.display !== "granted") N.permission = (await LN.requestPermissions()).display; } catch (e) { N.permission = "denied"; } }
    if (!N.actionsReady) {
      N.actionsReady = true;
      try { await LN.registerActionTypes({ types: [{ id: "TRELLIS_REMINDER", actions: [{ id: "done", title: "Done" }, { id: "snooze", title: "Snooze 10 min" }, { id: "open", title: "Open", foreground: true }] }] }); } catch (e) {}
      try { if (env().kind === "android" && LN.createChannel) await LN.createChannel({ id: "reminders", name: "Reminders", description: "Task reminders from Trellis", importance: 5, visibility: 1, vibration: true }); } catch (e) {}
    }
    return N.permission === "granted";
  }
  /** The reminders of every workspace due soon (computeSchedule), with task text replaced while the app lock is on. */
  function upcoming() {
    if (!hasS() || !S.ready || !has("activeReminderTimes")) return [];
    const tasks = has("allWorkspacesData") ? W.allWorkspacesData().tasks : Object.values(S.tasks || {}); // every workspace (js/projects/workspaces.js)
    const list = computeSchedule(tasks, new Date(), W.activeReminderTimes, { format: has("fmtWhen") ? W.fmtWhen : undefined });
    return lockOn() ? list.map(x => Object.assign({}, x, { title: "Trellis", body: lockText() })) : list; // the OS shows them while the app may be locked (js/security/applock.js)
  }
  const lockOn = () => { try { return !!localStorage.getItem("trellis-lock-v1"); } catch (e) { return false; } };
  const lockText = () => { try { return I18n.t("lock.notif"); } catch (e) { return "You have a reminder."; } }; // eslint-disable-line no-undef
  /** Hand the upcoming reminders to the system: the desktop app's set_reminders, or Capacitor local notifications
   * (cancelling stale ones and scheduling new ones). Does nothing while notifications are off (the desktop app then
   * gets an empty list). */
  async function reschedule() {
    const e = env(); if (!cfg.notify.enabled && !e.tauri) return;
    const list = cfg.notify.enabled ? upcoming() : [];
    N.lastPushed = list;
    try {
      if (e.tauri) { await invoke("set_reminders", { items: list.map(x => ({ id: x.key, taskId: x.taskId, title: x.title, body: x.body, atMs: x.atMs })) }); return; }
      const LN = e.cap && capPlugin("LocalNotifications");
      if (LN) {
        if (list.length && !(await capNotifyReady(LN))) return;
        const pending = ((await LN.getPending()) || {}).notifications || [];
        const want = new Map(list.map(x => [x.id, x]));
        const stale = pending.filter(p => (p.extra && p.extra.trellis) && (!want.has(+p.id) || (p.schedule && p.schedule.at && Math.abs(+new Date(p.schedule.at) - want.get(+p.id).atMs) > 1000)));
        if (stale.length) await LN.cancel({ notifications: stale.map(p => ({ id: +p.id })) });
        const keep = new Set(pending.filter(p => !stale.includes(p)).map(p => +p.id));
        const add = list.filter(x => !keep.has(x.id));
        if (add.length) await LN.schedule({ notifications: add.map(x => ({ id: x.id, title: x.title, body: x.body, schedule: { at: new Date(x.atMs), allowWhileIdle: true }, actionTypeId: "TRELLIS_REMINDER", channelId: e.kind === "android" ? "reminders" : undefined, extra: { trellis: 1, taskId: x.taskId, key: x.key } })) });
      }
    } catch (err) { log("reschedule failed", err); }
  }
  const rescheduleSoon = () => { clearTimeout(N.timer); N.timer = setTimeout(reschedule, 1500); };
  const NOTIF_ACTION = { type: "object", extra: "drop", keys: { taskId: { type: "id", max: 256 } } };
  /** Run a notification action on its task: done completes, snooze snoozes 10 minutes, anything else opens it; then
   * reschedules. */
  function onNotificationAction(actionId, extra) {
    const x = IN.accept("native.notification", extra, NOTIF_ACTION); if (!x || (actionId != null && IN.text(actionId, { max: 64 }) === null)) return; // inbound boundary
    const id = x.taskId; const t = hasS() && Object.prototype.hasOwnProperty.call(S.tasks, id) ? S.tasks[id] : null; if (!t) return;
    if (actionId === "done") { if (has("completeTask")) completeTask(id); }
    else if (actionId === "snooze") { if (has("snooze")) W.snooze(t, "10"); }
    else { if (has("openDrawer")) openDrawer(id); }
    rescheduleSoon();
  }
  /** Show a system notification now in the desktop app or through Capacitor, with no task text while the app is locked. */
  async function nativeNotify(title, body) {
    const e = env();
    if (W.document.documentElement.hasAttribute("data-lk")) { title = "Trellis"; body = lockText(); } // locked: no task text (js/security/applock.js)
    try {
      if (e.tauri) return await invoke("notify", { title, body });
      const LN = e.cap && capPlugin("LocalNotifications");
      if (LN && await capNotifyReady(LN)) return await LN.schedule({ notifications: [{ id: hashId(title + Date.now()), title, body, channelId: e.kind === "android" ? "reminders" : undefined }] });
    } catch (err) { log("notify failed", err); }
  }

  /* =====================================================================
     Sync providers (folder, WebDAV, Google Drive, self-hosted)
     Plugged into js/sync/sync.js when it is loaded: providers go into its registry (same ids replace
     its app placeholders), file providers run TrellisSync.runFileSync over a transport
     {list → [{id,name,modifiedTime}], read(id), write(name, text, prevId?) → id, remove(id)},
     and syncs run through its syncNow() so merge, apply and device meta stay in one place.
     Without sync.js, a small built-in merge/apply keeps the same file layout working.
     ===================================================================== */
  const syncNs = () => { try { if (typeof TrellisSync !== "undefined") return TrellisSync; } catch (e) {} return W.TrellisSync || null; }; // eslint-disable-line no-undef
  const syncFn = name => { const ns = syncNs(); if (ns && typeof ns[name] === "function") return ns[name].bind(ns); return has(name) ? W[name] : null; };
  const TS = () => { try { if (typeof TrellisStorage !== "undefined") return TrellisStorage; } catch (e) {} return W.TrellisStorage || null; }; // eslint-disable-line no-undef
  const meta = () => { const t = TS(); return t && t.meta ? t.meta : null; };
  /** This device's id: shared with storage.js / sync.js when present. */
  const deviceId = () => { const t = TS(); return t && typeof t.deviceId === "function" ? t.deviceId() : cfg.deviceId; };
  const deviceName = () => (meta() && meta().get("deviceName", "")) || cfg.deviceName;
  /** Chosen provider + sync bookkeeping: TrellisStorage.meta("sync") when available (shared with Settings → Sync). */
  const syncCfg = () => (meta() ? meta().get("sync", {}) || {} : cfg.sync);
  const setSyncCfg = patch => { if (meta()) meta().patch("sync", patch); else { Object.assign(cfg.sync, patch); saveCfg(); } };
  /** The WebDAV settings: address, user and password from device meta, falling back to the old platform config. */
  const webdavCfg = () => { const m = meta() ? meta().get("webdav", {}) || {} : {}; return { url: m.url || cfg.sync.webdav.url || "", username: m.username || cfg.sync.webdav.user || "", password: m.password || "" }; };
  const refreshSettingsUI = () => { if (typeof W.refreshSettings === "function") { try { W.refreshSettings(); } catch (e) {} } refreshSection(); };

  const PROVIDERS = [];
  const providerById = id => PROVIDERS.find(p => p.id === id) || ((W.SYNC_PROVIDERS || (typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : [])).find(p => p.id === id)); // eslint-disable-line no-undef
  /** Merge local with each remote snapshot in turn using sync.js mergeSnapshots (a simple fallback merge when sync.js
   * is missing). */
  function mergeAll(local, remotes) {
    const fn = syncFn("mergeSnapshots");
    if (!fn) return mergeFallback(local, remotes);
    let acc = local; for (const r of remotes) { const out = fn(acc, r); acc = (out && (out.snapshot || out.merged)) || out || acc; }
    return acc;
  }
  /** One file per device: read all, merge, write our own. Uses sync.js's runFileSync when loaded. */
  async function runFiles(transport, local, ctx = {}) {
    const run = syncFn("runFileSync");
    if (run) return run({ transport, local, deviceId: local.deviceId || deviceId(), since: ctx.since, now: ctx.now || Date.now() });
    const files = (await transport.list()).filter(f => f && SYNC_FILE_RE.test(f.name));
    const own = syncFileName(local.deviceId || deviceId()); const remotes = [];
    for (const f of files) { try { const o = SJ.or((await transport.read(f.id)) || "null", null, { maxDepth: 1024 }); if (o && o.format === "trellis-sync") remotes.push(o); } catch (e) { log("skip unreadable", f.name, e); } }
    const merged = Object.assign(mergeAll(local, remotes), { format: "trellis-sync", version: 1, deviceId: local.deviceId || deviceId(), deviceName: local.deviceName || deviceName(), savedAt: Date.now() });
    const prev = files.find(f => f.name === own);
    await transport.write(own, JSON.stringify(merged), prev && prev.id);
    return { merged, stats: { files: files.length } };
  }

  // Folder (desktop): a folder inside Dropbox / iCloud Drive / OneDrive / Google Drive for desktop.
  // Also exposed as window.TrellisNative.folder, the bridge sync.js's built-in folder provider expects.
  const folderBridge = {
    list: async () => (await invoke("sync_folder_list")).map(f => ({ id: f.name, name: f.name, modifiedTime: f.modifiedMs ? new Date(f.modifiedMs).toISOString() : "" })),
    read: id => invoke("sync_folder_read", { name: id }),
    write: async (name, text) => { await invoke("sync_folder_write", { name, contents: text }); return name; },
    remove: id => invoke("sync_folder_remove", { name: id }),
  };
  const folderState = { path: null };
  PROVIDERS.push({
    id: "folder", label: "Folder (Dropbox, iCloud Drive, OneDrive…)", kind: "files", appsOnly: true,
    available: () => env().tauri,
    settingsHTML: () => `<p class="muted pf-note">Pick a folder that Dropbox, iCloud Drive, OneDrive, Syncthing or Google Drive for desktop keeps in sync. Trellis writes one file per device into a “Trellis Sync” folder inside it.</p>
      <div class="pf-inline"><span class="mono pf-path">${folderState.path ? esc2(folderState.path) : "No folder chosen"}</span><button type="button" class="btn sm" data-act="pf" data-do="folder-pick">Choose folder…</button></div>`,
    sync: (local, ctx) => { if (!folderState.path) throw { code: "selection_required", message: "Choose a sync folder first." }; return runFiles(folderBridge, local, ctx); },
  });

  // WebDAV / Nextcloud over native HTTP; the password lives in secure storage.
  async function webdavTransport() {
    const c = webdavCfg(); const base = c.url.trim().replace(/\/+$/, ""); const user = c.username; const pass = (await secrets.get("webdav-pass")) || c.password;
    if (!base) throw { code: "selection_required", message: "Enter your WebDAV address first." };
    const bad = checkUrl(base, !!cfg.sync.allowInsecure); if (bad) throw { code: "selection_required", message: bad };
    const dir = /\/Trellis(%20| )Sync$/i.test(base) ? base.replace(/ /g, "%20") : `${base}/Trellis%20Sync`;
    const H = user || pass ? { Authorization: "Basic " + b64(`${user}:${pass || ""}`) } : {};
    const req = (method, url, extra = {}, body) => http(url, { method, headers: Object.assign({}, H, extra), body });
    const fail = (r, what) => { if (r.status === 401 || r.status === 403) throw { code: "needs_reauth", message: "The WebDAV server rejected the username or app password." }; throw { code: r.status >= 500 ? "server_unavailable" : "tool_error", message: `WebDAV ${what} failed (HTTP ${r.status}).` }; };
    let ensured = false;
    const ensureDir = async () => { if (ensured) return; const r = await req("MKCOL", dir + "/"); if (r.status === 401 || r.status === 403) fail(r, "folder"); ensured = true; };
    const MANIFEST = "trellis-devices.json"; // fallback index for HTTP stacks that can't send PROPFIND
    const url = name => `${dir}/${encodeURIComponent(name)}`;
    return {
      kind: "webdav",
      async list() {
        let r = null;
        try { r = await req("PROPFIND", dir + "/", { Depth: "1", "Content-Type": "application/xml" }, `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getlastmodified/></d:prop></d:propfind>`); } catch (e) { r = null; }
        let names;
        if (r && r.status === 207) names = parsePropfind(r.text);
        else if (r && r.status === 404) { await ensureDir(); names = []; }
        else if (r && (r.status === 401 || r.status === 403)) fail(r, "listing");
        else { const m = await req("GET", url(MANIFEST)); if (m.status === 401 || m.status === 403) fail(m, "listing"); try { names = m.status === 200 ? SJ.or(m.text, {}, { maxBytes: 1048576, maxDepth: 32 }).files || [] : []; } catch (e) { names = []; } }
        return names.filter(n => SYNC_FILE_RE.test(n)).map(n => ({ id: n, name: n, modifiedTime: "" }));
      },
      async read(id) { const r = await req("GET", url(id)); if (r.status === 404) return null; if (r.status !== 200) fail(r, "download"); return r.text; },
      async write(name, text) {
        await ensureDir();
        const r = await req("PUT", url(name), { "Content-Type": "application/json" }, text);
        if (![200, 201, 204].includes(r.status)) fail(r, "upload");
        try { const m = await req("GET", url(MANIFEST)); const files = new Set(m.status === 200 ? (SJ.or(m.text, {}, { maxBytes: 1048576, maxDepth: 32 }).files || []) : []); if (!files.has(name)) { files.add(name); await req("PUT", url(MANIFEST), { "Content-Type": "application/json" }, JSON.stringify({ files: [...files].sort() })); } } catch (e) {}
        return name;
      },
      async remove(id) { const r = await req("DELETE", url(id)); if (r.status >= 400 && r.status !== 404) fail(r, "delete"); },
    };
  }
  PROVIDERS.push({
    id: "webdav", label: "WebDAV / Nextcloud", kind: "files",
    available: () => true,
    settingsHTML: () => { const c = webdavCfg(); return `<p class="muted pf-note">Use a WebDAV folder such as Nextcloud (Files → Settings → WebDAV), ownCloud, Synology or Fastmail. Create an app password rather than using your main password.${env().app ? "" : " In the browser the server must allow cross-origin requests; the desktop and mobile apps don't need that."}</p>
      <div class="fl-grid pf-grid"><label class="fl-field">WebDAV folder address<input class="ctl" type="url" placeholder="https://cloud.example.com/remote.php/dav/files/me/" value="${esc2(c.url)}" data-px-webdav="url" data-act-change="pf-webdav" data-k="url"></label>
      <label class="fl-field">Username<input class="ctl" autocomplete="username" value="${esc2(c.username)}" data-px-webdav="username" data-act-change="pf-webdav" data-k="username"></label>
      <label class="fl-field">App password<input class="ctl" type="password" autocomplete="new-password" placeholder="${S_SET.has("webdav-pass") ? "Saved. Type to replace" : ""}" data-act-change="pf-secret" data-key="webdav-pass"></label></div>${insecureHTML()}`; },
    sync: async (local, ctx) => runFiles(await webdavTransport(), local, ctx),
  });

  // Google Drive (OAuth 2.0 + PKCE; drive.file scope by default).
  const G = { access: null, exp: 0, pending: null };
  const buildClientId = () => { const b = W.TRELLIS_BUILD || {}; return ((b.googleClientIds || {})[env().kind] || b.googleClientId || "").trim(); };
  const gClientId = () => (cfg.sync.gdrive.clientId || buildClientId()).trim();
  const gScope = () => cfg.sync.gdrive.fullDrive ? "https://www.googleapis.com/auth/drive" : "https://www.googleapis.com/auth/drive.file";
  // Google requires the package name (Android) / bundle id (iOS) as the custom scheme.
  const gRedirectMobile = () => (W.TRELLIS_BUILD && W.TRELLIS_BUILD.googleRedirect) || "app.trellis.tasks:/oauth2redirect";
  // Other Google services (two-way calendar sync, js/calendar/google-calendar.js) sign in the same way with their own scope
  // and refresh-token key: o = {scope, key, clientId, force}; each key keeps its own access token in GK.
  const GK = new Map();
  const gCache = o => (o && o.key && o.key !== "gdrive-refresh" ? (GK.get(o.key) || GK.set(o.key, { access: null, exp: 0 }).get(o.key)) : G);
  /** A current Google access token for o.key (default: Drive), refreshed with the stored refresh token (and the desktop client secret). */
  async function gToken(o = {}) {
    const C = gCache(o); const key = o.key || "gdrive-refresh";
    if (!o.force && C.access && Date.now() < C.exp - 60000) return C.access;
    const refresh = await secrets.get(key); if (!refresh) throw Object.assign(new Error(key === "gdrive-refresh" ? "Sign in to Google Drive first." : "Sign in to Google first."), { code: "needs_reauth" });
    const secret = await secrets.get("gdrive-client-secret");
    const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: o.clientId || gClientId() }); if (secret) body.set("client_secret", secret);
    const r = await http("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() });
    const j = SJ.or(r.text || "{}", {}, { maxBytes: 1048576, maxDepth: 32 }) || {}; if (r.status !== 200 || !j.access_token) throw new Error(j.error === "invalid_grant" ? "Google sign-in expired. Sign in again." : `Google token refresh failed (HTTP ${r.status}).`);
    C.access = j.access_token; C.exp = Date.now() + (j.expires_in || 3600) * 1000; return C.access;
  }
  /** Google sign-in (PKCE; loopback redirect on desktop, the app scheme on mobile) for o.scope, keeping the refresh token under o.key. */
  async function gSignIn(o = {}) {
    const e = env(); const clientId = (o.clientId || gClientId()).trim(); if (!clientId) throw new Error("Enter your Google OAuth client ID first (see docs/google-oauth.md).");
    const verifier = randomStr(64); const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))); const state = randomStr(24);
    let redirect;
    if (e.tauri) { const port = await invoke("oauth_loopback"); redirect = `http://127.0.0.1:${port}/oauth2redirect`; }
    else if (e.cap) redirect = gRedirectMobile();
    else throw new Error("Google Drive sign-in is available in the desktop and mobile apps.");
    const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope: o.scope || gScope(), code_challenge: challenge, code_challenge_method: "S256", state, access_type: "offline", prompt: "consent" });
    // one pending sign-in, bound to its state (and so its verifier), used once, for 5 minutes; a new one ends the old one
    const prev = G.pending; if (prev) { G.pending = null; clearTimeout(prev.timer); prev.reject(new Error("Google sign-in was started again.")); }
    const got = new Promise((resolve, reject) => { const p = G.pending = { resolve, reject, redirect, state, exp: Date.now() + 300000, timer: 0 }; p.timer = setTimeout(() => { if (G.pending === p) { G.pending = null; reject(new Error("Google sign-in timed out.")); } }, 300000); });
    if (e.tauri) await invoke("open_url", { url });
    else { const B = capPlugin("Browser"); if (B) await B.open({ url }); else W.open(url, "_system"); }
    const back = new URL(await got); try { const B = capPlugin("Browser"); if (B && e.cap) B.close(); } catch (x) {}
    if (back.searchParams.get("state") !== state) throw new Error("Google sign-in was interrupted. Try again.");
    if (back.searchParams.get("error")) throw new Error(`Google sign-in was cancelled (${back.searchParams.get("error")}).`);
    const secret = await secrets.get("gdrive-client-secret");
    const body = new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code") || "", client_id: clientId, redirect_uri: redirect, code_verifier: verifier }); if (secret) body.set("client_secret", secret);
    const r = await http("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() });
    const j = SJ.or(r.text || "{}", {}, { maxBytes: 1048576, maxDepth: 32 }) || {}; if (r.status !== 200 || !j.access_token) throw new Error(`Google sign-in failed: ${j.error_description || j.error || "HTTP " + r.status}`);
    const C = gCache(o), key = o.key || "gdrive-refresh";
    C.access = j.access_token; C.exp = Date.now() + (j.expires_in || 3600) * 1000; if (j.refresh_token) await secrets.set(key, j.refresh_token);
    S_SET.add(key); if (key === "gdrive-refresh") { cfg.sync.gdrive.folderId = ""; saveCfg(); }
  }
  /** A Google Drive API request with a fresh access token: a 401 clears the token and throws needs_reauth; other
   * failures throw server_unavailable (5xx) or tool_error. */
  async function gApi(method, url, o = {}) {
    const tok = await gToken(); const r = await http(url, { method, headers: Object.assign({ Authorization: `Bearer ${tok}` }, o.headers || {}), body: o.body });
    if (r.status === 401) { G.access = null; throw { code: "needs_reauth", message: "Google Drive needs you to sign in again." }; }
    if (r.status < 200 || r.status >= 300) throw { code: r.status >= 500 ? "server_unavailable" : "tool_error", message: `Google Drive request failed (HTTP ${r.status}).` };
    return r;
  }
  /** The Google Drive files transport for runFileSync: finds or creates the "Trellis Sync" folder (remembered in the
   * config) and lists, reads, writes (update in place or multipart create) and deletes trellis-sync-* files in it. */
  async function gdriveStore() {
    const API = "https://www.googleapis.com/drive/v3", UP = "https://www.googleapis.com/upload/drive/v3";
    let folder = cfg.sync.gdrive.folderId;
    if (!folder) {
      const q = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and name='Trellis Sync' and trashed=false");
      const found = (SJ.or((await gApi("GET", `${API}/files?q=${q}&fields=files(id,name)&spaces=drive`)).text, null, { maxBytes: 16777216, maxDepth: 64 }) || {}).files || [];
      if (found.length) folder = found[0].id;
      else folder = gj((await gApi("POST", `${API}/files?fields=id`, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Trellis Sync", mimeType: "application/vnd.google-apps.folder" }) })).text).id;
      cfg.sync.gdrive.folderId = folder; saveCfg();
    }
    // Transport for TrellisSync.runFileSync: ids are Drive file ids.
    return {
      kind: "gdrive",
      async list() {
        const q = encodeURIComponent(`'${folder}' in parents and trashed=false and name contains 'trellis-sync-'`);
        const files = gj((await gApi("GET", `${API}/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=200`)).text).files || [];
        return files.map(f => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime || "" }));
      },
      async read(id) { return (await gApi("GET", `${API}/files/${encodeURIComponent(id)}?alt=media`)).text; },
      async write(name, text, prevId) {
        if (prevId) { await gApi("PATCH", `${UP}/files/${encodeURIComponent(prevId)}?uploadType=media&fields=id`, { headers: { "Content-Type": "application/json" }, body: text }); return prevId; }
        const boundary = "trellis" + randomStr(16).replace(/[^A-Za-z0-9]/g, "");
        const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder], mimeType: "application/json" })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
        return gj((await gApi("POST", `${UP}/files?uploadType=multipart&fields=id`, { headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body })).text).id;
      },
      async remove(id) { await gApi("DELETE", `${API}/files/${encodeURIComponent(id)}`); },
    };
  }
  PROVIDERS.push({
    id: "gdrive", label: "Google Drive", kind: "files", appsOnly: true,
    available: () => env().app,
    settingsHTML: () => `<p class="muted pf-note">Trellis stores its sync files in a “Trellis Sync” folder in your Drive, the same layout the claude.ai Drive connector uses. You need your own OAuth client ID: see docs/google-oauth.md.</p>
      <div class="fl-grid pf-grid"><label class="fl-field">OAuth client ID<input class="ctl" placeholder="${esc2(buildClientId() || "1234-abc.apps.googleusercontent.com")}" value="${esc2(cfg.sync.gdrive.clientId)}" data-act-change="pf-set" data-k="sync.gdrive.clientId"></label>
      ${env().tauri ? `<label class="fl-field">Client secret (desktop clients only)<input class="ctl" type="password" placeholder="${S_SET.has("gdrive-client-secret") ? "Saved. Type to replace" : "Optional"}" data-act-change="pf-secret" data-key="gdrive-client-secret"></label>` : ""}</div>
      <label class="switch"><input type="checkbox" ${cfg.sync.gdrive.fullDrive ? "checked" : ""} data-act-change="pf-set" data-k="sync.gdrive.fullDrive" data-type="bool"><span>Allow access to all of Drive<div class="sub">Only needed to read sync files written by the claude.ai Drive connector. Otherwise Trellis can only see files it created.</div></span></label>
      <div class="pf-inline">${S_SET.has("gdrive-refresh") ? `<span class="chip">Signed in</span><button type="button" class="btn sm" data-act="pf" data-do="gdrive-signout">Sign out</button>` : `<button type="button" class="btn sm primary" data-act="pf" data-do="gdrive-signin">Sign in with Google</button>`}</div>`,
    sync: async (local, ctx) => runFiles(await gdriveStore(), local, ctx),
  });

  // Self-hosted Trellis Sync Server (server merges; we push, then pull the merged copy).
  async function selfHostedClient() {
    const baseUrl = (cfg.sync.selfhosted.url || "").trim().replace(/\/+$/, ""); const token = await secrets.get("selfhosted-token");
    if (!baseUrl) throw { code: "selection_required", message: "Enter your sync server address first." };
    const bad = checkUrl(baseUrl, !!cfg.sync.allowInsecure); if (bad) throw { code: "selection_required", message: bad };
    const NSH = typeof TrellisSyncHttp !== "undefined" ? TrellisSyncHttp : null; // eslint-disable-line no-undef
    // package n-ha: the optional backup server address (same checks), failover with the highest server epoch remembered
    const backupUrl = (cfg.sync.selfhosted.backupUrl || "").trim().replace(/\/+$/, "");
    const badB = backupUrl ? checkUrl(backupUrl, !!cfg.sync.allowInsecure) : ""; if (badB) throw { code: "selection_required", message: badB };
    if (NSH && NSH.createFailoverProvider && !W.createSelfHostedProvider) return NSH.createFailoverProvider({ mainUrl: baseUrl, backupUrl, token, fetch: env().app ? nativeFetch : undefined, state: haState(baseUrl), onSwitch: () => refreshSettingsUI() });
    const factory = typeof W.createSelfHostedProvider === "function" ? W.createSelfHostedProvider : (NSH && NSH.createSelfHostedProvider) || null;
    if (factory) return factory({ baseUrl, token, fetch: env().app ? nativeFetch : undefined });
    const H = { Authorization: `Bearer ${token || ""}`, "Content-Type": "application/json" };
    const call = async (method, body) => { const r = await http(`${baseUrl}/v1/data`, { method, headers: H, body: body ? JSON.stringify(body) : null }); if (r.status === 401 || r.status === 403) throw { code: "needs_reauth", message: "The sync server rejected the token." }; if (r.status === 404) return null; if (r.status < 200 || r.status >= 300) throw { code: "server_unavailable", message: `Sync server error (HTTP ${r.status}).` }; return r.text ? gj(r.text, { maxDepth: 1024 }) : null; };
    return { pull: async () => ({ snapshot: await call("GET"), etag: null }), push: s => call("PUT", s), health: async () => ({ ok: true }) };
  }
  /** The failover state for the main address base (cfg.sync.selfhosted.ha; a new main address starts over): {get, set}. */
  function haState(base) {
    const get = () => { const h = cfg.sync.selfhosted.ha; return h && h.lib === base ? h : { lib: base, active: "main", epoch: 0 }; };
    return { get, set: p => { cfg.sync.selfhosted.ha = Object.assign({}, get(), p, { lib: base }); saveCfg(); } };
  }
  /** Whether syncs go through the backup server now (package n-ha). */
  const viaBackupNative = () => { const h = cfg.sync.selfhosted.ha; return !!(cfg.sync.selfhosted.backupUrl && h && h.active === "backup" && h.lib === (cfg.sync.selfhosted.url || "").trim().replace(/\/+$/, "")); };
  const HAT = (k, f) => LX("ha." + k, f); // eslint-disable-line no-undef
  /** Mindwtr "Allow insecure connections (HTTP)": per device, off by default, with a warning while on. */
  const insecureHTML = () => `<label class="switch"><input type="checkbox" ${cfg.sync.allowInsecure ? "checked" : ""} data-act-change="pf-set" data-k="sync.allowInsecure" data-type="bool"><span>Allow insecure connections (HTTP)<div class="sub">Lets this device use a plain http:// sync address on any host, such as a VPN or Tailscale name. Your tasks and access token then travel unencrypted: use it only on a network you trust. Local addresses work without it.</div></span></label>${cfg.sync.allowInsecure ? `<p class="px-msg err pf-note" role="alert">Insecure connections are allowed: anyone on the network path can read your tasks and token.</p>` : ""}`;
  const unwrapSnap = r => r && (r.format === "trellis-sync" ? r : (r.snapshot || r.merged || null));
  PROVIDERS.push({
    id: "selfhosted", label: "Trellis Sync Server (self-hosted)", kind: "server",
    available: () => true,
    settingsHTML: () => `<p class="muted pf-note">Run the Trellis Sync Server from the server/ folder on your own machine or VPS. Use https, or plain http only on your local network.${env().app ? "" : " In the browser the server must allow this site (CORS)."}</p>
      <div class="fl-grid pf-grid"><label class="fl-field">Server address<input class="ctl" type="url" placeholder="https://sync.example.com" value="${esc2(cfg.sync.selfhosted.url)}" data-act-change="pf-set" data-k="sync.selfhosted.url"></label>
      <label class="fl-field">Access token<input class="ctl" type="password" placeholder="${S_SET.has("selfhosted-token") ? "Saved. Type to replace" : ""}" data-act-change="pf-secret" data-key="selfhosted-token"></label>
      <label class="fl-field">${esc2(HAT("backupUrl", "Backup server address (optional)"))}<input class="ctl" type="url" placeholder="https://sync2.example.com" value="${esc2(cfg.sync.selfhosted.backupUrl || "")}" data-act-change="pf-set" data-k="sync.selfhosted.backupUrl"></label></div>
      ${viaBackupNative() ? `<div class="px-msg pf-note" role="status" data-pf-ha="backup"><b>${esc2(HAT("via", "Synced through the backup server"))}</b> <button type="button" class="btn sm" data-act="pf" data-do="selfhosted-main">${esc2(HAT("goMain", "Use the main server again"))}</button></div>` : ""}${insecureHTML()}
      <div class="pf-inline"><button type="button" class="btn sm" data-act="pf" data-do="selfhosted-test">Test connection</button></div>`,
    deltaClient: () => selfHostedClient(), // delta sync (js/sync/sync-delta.js) when the client has delta() (TrellisSyncHttp)
    sync: async (local, ctx = {}) => {
      const c = await selfHostedClient();
      const TSy = syncNs();
      if (TSy && typeof TSy.getCodec === "function" && TSy.getCodec().on) return TSy.runServerSync({ client: c, local, since: ctx.since, now: ctx.now }); // encrypted: merge on the device
      const pushed = await c.push(local, ctx.deltaQuery ? { query: ctx.deltaQuery } : {}); // ?delta=<node>:<seq> (delta sync's snapshot exchange)
      const delta = pushed && pushed.delta ? pushed.delta : undefined;
      if (pushed && pushed.upToDate === true) return { merged: local, stats: pushed.stats, delta }; // the server's copy is what we sent (wave 11)
      const remote = unwrapSnap(await c.pull());
      if (!remote) return { merged: local, stats: pushed && pushed.stats, delta };
      return syncFn("runProvider") ? { remoteSnapshot: remote, stats: pushed && pushed.stats, delta } : { merged: mergeAll(local, [remote]), stats: pushed && pushed.stats, delta };
    },
  });

  /** Register the platform's sync providers with sync.js (and, in the desktop app, the folder bridge). Returns false
   * when there is nothing to register with. */
  function registerProviders() {
    if (env().tauri) W.TrellisNative = Object.assign(W.TrellisNative || {}, { folder: folderBridge });
    const reg = typeof W.registerSyncProvider === "function" ? W.registerSyncProvider : (typeof registerSyncProvider === "function" ? registerSyncProvider : null); // eslint-disable-line no-undef
    if (!reg) return false;
    for (const p of PROVIDERS) { try { reg(p); } catch (e) { log("register failed", p.id, e); } }
    return true;
  }

  /* ---------- snapshots + the auto-sync driver ---------- */
  const SY = { busy: false, applying: false, editTimer: null, interval: null, status: "" };
  /** This device's sync snapshot: sync.js buildSnapshot when present, else one made from the store, with the device id
   * and name. */
  function buildSnap() {
    const fn = syncFn("buildSnapshot") ? (has("buildSnapshot") ? W.buildSnapshot : null) : null; // the browser glue in sync.js takes no arguments
    let s = fn ? fn() : null;
    if (!s || !s.tasks) s = { format: "trellis-sync", version: 1, tasks: JSON.parse(JSON.stringify(Store.all("tasks"))), projects: JSON.parse(JSON.stringify(Store.all("projects"))), settings: S.settings, tombstones: {} }; // every workspace (js/core/store.js)
    return Object.assign({ format: "trellis-sync", version: 1, deviceName: deviceName(), savedAt: Date.now() }, s, { deviceId: s.deviceId || deviceId() });
  }
  /** Apply a merged snapshot as a remote change: sync.js applySnapshot when present, else newer tasks and projects and
   * the tombstones in one Store.applyRemote batch. SY.applying keeps the result from scheduling another sync. */
  function applySnap(snap) {
    SY.applying = true;
    try {
      if (has("applySnapshot")) { if (typeof Store !== "undefined") Store.withOrigin("remote", () => W.applySnapshot(snap)); else W.applySnapshot(snap); return; } // js/core/store.js: not local edits
      const list = x => Array.isArray(x) ? x : Object.values(x || {});
      const stamp = o => Math.max(+o.updatedAt || 0, +o.deletedAt || 0);
      const ops = []; // js/core/store.js Store.applyRemote: placed and stored as they are, one "remote" change set
      const put = { tasks: {}, projects: {} }; const now = (coll, id) => put[coll][id] || S[coll][id]; // the copy a put above placed
      list(snap.tasks).forEach(t => { const cur = S.tasks[t.id]; if (!cur || stamp(t) > stamp(cur)) { ops.push({ coll: "tasks", rec: t }); put.tasks[t.id] = t; } });
      list(snap.projects).forEach(p => { const cur = S.projects[p.id]; if (!cur || stamp(p) > stamp(cur)) { ops.push({ coll: "projects", rec: p }); put.projects[p.id] = p; } });
      Object.keys(snap.tombstones || {}).forEach(id => { if (now("tasks", id)) ops.push({ coll: "tasks", kind: "delete", rec: now("tasks", id) }); if (now("projects", id)) ops.push({ coll: "projects", kind: "delete", rec: now("projects", id) }); });
      Store.applyRemote(ops);
      if (has("scheduleRender")) scheduleRender();
    } finally { setTimeout(() => { SY.applying = false; }, 0); }
  }
  const errText = e => (e && (e.message || e.code)) || String(e);
  function setSyncStatus(s) { SY.status = s; const el = document.getElementById("pfSyncStatus"); if (el) el.textContent = s; }
  /** Run one sync with the chosen provider (reason: start, interval, edit, manual …): through syncNow when sync.js is
   * there, else the provider directly; records the status or the error (toasts for a manual run) and reschedules
   * reminders. Resolves to the result, or null. */
  async function runSync(reason = "auto") {
    const id = syncCfg().provider; const p = id && providerById(id);
    if (!p || !hasS() || !S.ready || SY.busy) return null;
    if ((p.available && !p.available()) || (p.paused && p.paused())) return null; // paused: the web folder without its permission (js/sync/folder-fsa.js)
    SY.busy = true; setSyncStatus("Syncing…");
    try {
      let res;
      if (has("syncNow")) { SY.applying = true; try { res = await W.syncNow(id); } finally { setTimeout(() => { SY.applying = false; }, 0); } }
      else { res = await p.sync(buildSnap(), { since: syncCfg().lastSyncAt || null, now: Date.now() }); const merged = res && (res.merged || res.remoteSnapshot); if (merged) applySnap(merged); setSyncCfg({ lastSyncAt: Date.now() }); }
      setSyncCfg({ lastError: null }); cfg.sync.lastError = ""; saveCfg();
      setSyncStatus(`${viaBackupNative() ? HAT("via", "Synced through the backup server") + " · " : ""}Last synced ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`);
      if (reason === "manual") toastSafe("Synced");
      rescheduleSoon(); if (reason !== "auto" && reason !== "interval") refreshSettingsUI();
      return res;
    } catch (e) {
      cfg.sync.lastError = errText(e); saveCfg(); setSyncCfg({ lastError: { code: (e && e.code) || "error", message: cfg.sync.lastError, at: Date.now() } });
      setSyncStatus(`Sync failed: ${cfg.sync.lastError}`);
      if (reason === "manual") toastSafe(`Sync failed: ${cfg.sync.lastError}`);
      return null;
    } finally { SY.busy = false; }
  }
  /** Sync 30 seconds after the last local edit (not for writes a sync applied, nor without a provider or with auto-sync
   * off). */
  const syncAfterEdit = () => { if (SY.applying || !syncCfg().provider || W.TRELLIS_PLATFORM_AUTOSYNC === false) return; clearTimeout(SY.editTimer); SY.editTimer = setTimeout(() => runSync("edit"), 30000); };
  /** Sync 1.5 s after start and every 5 minutes while the page is visible (unless TRELLIS_PLATFORM_AUTOSYNC is false). */
  function startAutoSync() {
    if (W.TRELLIS_PLATFORM_AUTOSYNC === false) return;
    clearInterval(SY.interval); SY.interval = setInterval(() => { if (!document.hidden) runSync("interval"); }, 5 * 60000);
    setTimeout(() => runSync("start"), 1500);
  }
  /** Choose the sync provider; for the desktop folder provider, read the chosen folder and redraw the section. */
  function setSyncProvider(id) { setSyncCfg({ provider: id || null }); if (id === "folder" && env().tauri) invoke("sync_folder_get").then(v => { folderState.path = v; refreshSection(); }, () => {}); }

  /* =====================================================================
     Capture: deep links, share targets, quick capture window, local endpoint
     ===================================================================== */
  const DL = { queue: [], seen: new Map() };
  /** Add text (with optional notes) to the Inbox through quick add and reschedule reminders. Returns the task, or null
   * for empty text. */
  function addToInbox(text, notes) {
    const t = String(text || "").trim(); if (!t) return null;
    const task = W.quickAdd(t.slice(0, 2000), Object.assign({ status: "inbox" }, notes ? { notes } : {}), { shared: true });
    rescheduleSoon(); return task;
  }
  /** Is link s the redirect the pending Google sign-in p waits for? "ours": p's redirect address with p's state, in time;
   * "stray": p's redirect address otherwise (dropped, so a forged or stale link neither finishes nor cancels the sign-in);
   * "": not a redirect. */
  function oauthMatch(s, p) {
    if (!p || !s.startsWith(p.redirect) || !/^($|[?#])/.test(s.slice(p.redirect.length))) return "";
    let st = null; try { st = new URL(s).searchParams.get("state"); } catch (e) { st = null; }
    return st && st === p.state && Date.now() < p.exp ? "ours" : "stray";
  }
  /** Handle a trellis:// link (or the OAuth redirect a pending Google sign-in waits for), ignoring a repeat within 3 s
   * and queueing it until the app is ready: Things-style commands go to js/core/url-scheme.js, capture intents open
   * voice or quick capture, and add / open / go do what they say. */
  function handleDeepLink(url) {
    const s = IN.text(url, { max: 300000 }); if (s === null || !s) return; // inbound boundary: a string, no control characters
    const now = Date.now();
    if (DL.seen.has(s) && now - DL.seen.get(s) < 3000) return; DL.seen.set(s, now);
    const om = oauthMatch(s, G.pending); if (om === "stray") return;
    if (om === "ours") { const p = G.pending; G.pending = null; clearTimeout(p.timer); p.resolve(s); return; }
    const d = parseDeepLink(s); if (!d) return;
    if (!ready()) { if (DL.queue.length < 32) DL.queue.push(s); return; }
    // Things-style commands (update / show / json, and add with when/list/tags…) live in js/core/url-scheme.js.
    if (typeof W.trellisUrlAction === "function" && W.trellisUrlAction(d.action, d.params, s)) return;
    const cm = captureMode(d); // native capture intents: quick-settings tile, launcher shortcuts (mobile/scripts/setup-native.js)
    const ramble = cm === "voice" ? (() => { try { return ACT["w9a-ramble"]; } catch (e) { return null; } })() : null; // js/ai/ramble.js
    if (ramble) { ramble(); return; }
    if (cm && has("openCapture")) { openCapture(""); return; }
    if (d.action === "share") { if (d.text && has("openCapture")) openCapture(d.text.slice(0, 2000)); return; } // the user confirms
    if (d.action === "add") addToInbox(d.text, d.notes);
    else if (d.action === "open" && d.params.id && has("openDrawer")) openDrawer(d.params.id);
    else if ((d.action === "go" || d.action === "view") && d.params.route && has("go")) go(d.params.route);
  }
  const ready = () => hasS() && S.ready && has("quickAdd");
  function drainDeepLinks() { const q = DL.queue.splice(0); DL.seen.clear(); q.forEach(x => (typeof x === "function" ? x() : handleDeepLink(x))); } // a function: trusted native input queued before start-up
  /** The start-up address's launch parameters: ?share-target (GET text, or ?shared=<id> / ?share-error from the installed app's
   *  service worker after a POST share), ?link=, ?pwa=<shortcut action> and ?file-handler (its files come through the launch
   *  queue); the installed app's ones go to js/platform/pwa-plus.js. The parameters then leave the address bar. */
  function handleLaunchParams() {
    const q0 = new URLSearchParams(W.location.search); let used = false; const pq = {};
    // inbound boundary: each launch parameter is text within its cap (link: a whole trellis:// link, checked again by
    // handleDeepLink), else it reads as absent
    const LP = { pwa: 64, shared: 128, "share-error": 64, title: 2000, url: 4096, text: 65536, link: 300000, "share-target": 16, "file-handler": 16 };
    const q = { get: k => { const v = q0.get(k); return v == null ? null : IN.accept("launch", v, { type: "text", max: LP[k] || 0, multiline: k === "text" }) === undefined ? null : v; } };
    ["pwa", "shared", "share-error"].forEach(k => { if (q.get(k) != null) { pq[k] = q.get(k); used = true; } });
    if (pq.pwa === "quick-entry") ["title", "url", "text"].forEach(k => { if (q.get(k)) pq[k] = q.get(k); }); // Quick Entry with Autofill (pwa-plus.js)
    if (q.get("share-target") != null && !pq.shared && !pq["share-error"]) { used = true; const text = [q.get("title"), q.get("text"), q.get("url")].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" "); if (text) DL.queue.push("trellis://share?text=" + encodeURIComponent(text)); } // any page can link here: fill the capture sheet, never add
    if (q.get("link")) { used = true; DL.queue.push(q.get("link")); }
    if (q0.get("file-handler") != null || q0.get("share-target") != null) used = true;
    if (Object.keys(pq).length && PWA.on) Lazy.use("pwaplus", () => PWAX.params(pq)); // eslint-disable-line no-undef
    if (used) { try { history.replaceState(null, "", W.location.pathname + W.location.hash); } catch (e) {} }
  }
  const PWA = { on: false }; // pwaBoot ran (the PWA build with the shell)
  /* ---------- installed web app (PWA build only): the Lazy group "pwaplus" (js/platform/pwa-sw.js, pwa-plus.js) ----------
     Registered here so only the PWA build carries it. At start-up only: the launch-queue consumer (files opened with Trellis,
     launches into the open window), the service worker's messages, the two Settings sections and the layout under the window
     controls overlay; everything else loads when the browser is idle. CONTRACT.md "Installed app (PWA)". */
  /** Register the installed app's Lazy group, its Settings sections, the launch-queue consumer and the worker's message listener (PWA build only, once). */
  function pwaBoot() {
    if (env().kind !== "pwa" || !W.SETTINGS_CATEGORY_OF || PWA.on) return; // the shell (Lazy, Settings) is there
    PWA.on = true; W.TRELLIS_PWA_BOOT_URL = W.location.href; // the launch queue repeats the start-up address: handled here already
    Lazy.group("pwaplus", { files: ["js/platform/pwa-sw.js", "js/platform/pwa-plus.js"], eager: "idle", kb: 35, area: "platform" });
    const use = fn => Lazy.use("pwaplus", () => fn(PWAX)); // eslint-disable-line no-undef
    Lazy.settings("pwaplus", { id: "pwa-installed", title: () => LX("pwa.title", "Installed app"), html: () => PWAX.sectionHTML() }); // eslint-disable-line no-undef
    Lazy.settings("pwaplus", { id: "pwa-storage", title: () => LX("pwa.storeTitle", "Storage on this device"), html: () => PWAX.storageHTML() }); // eslint-disable-line no-undef
    Object.assign(W.SETTINGS_CATEGORY_OF, { "pwa-installed": "about", "pwa-storage": "data" });
    try { if (W.launchQueue && W.launchQueue.setConsumer) W.launchQueue.setConsumer(p => use(x => x.launch(p))); } catch (e) { /* no launch queue */ }
    // the worker's messages (inbound boundary): {type: "trellis-pwa", what} only, and not from another worker than this page's controller
    const SWMSG = { type: "object", extra: "drop", keys: { type: { type: "literal", value: "trellis-pwa" }, what: { type: "enum", values: ["queue", "periodic", "flush"] } } };
    try { if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", IN.guard("sw.pwa", SWMSG, d => use(x => x.onMessage(d)), e => (e && e.source && navigator.serviceWorker.controller && e.source !== navigator.serviceWorker.controller ? undefined : e && e.data))); } catch (e) { /* */ }
    if (has("addStyle")) addStyle("@media (display-mode: window-controls-overlay){.app{margin-top:env(titlebar-area-height,0px);height:calc(100% - env(titlebar-area-height,0px))}}");
  }

  /* =====================================================================
     External calendars (ICS feeds; apps only)
     ===================================================================== */
  const ICS_KEY = "trellis-ics-cache-v1";
  let icsCache = {}; try { icsCache = SJ.or(W.localStorage.getItem(ICS_KEY), {}); } catch (e) {}
  const saveIcs = () => { try { W.localStorage.setItem(ICS_KEY, JSON.stringify(icsCache)); } catch (e) {} };
  /** Fetch one calendar feed (webcal:// as https, URL checked), check it is an .ics file, parse and cache its events. */
  async function refreshFeed(feed) {
    const url = String(feed.url).replace(/^webcal:\/\//i, "https://");
    const bad = checkUrl(url); if (bad) throw new Error(bad);
    const r = await http(url, { headers: { Accept: "text/calendar, text/plain, */*" } });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    if (!/BEGIN:VCALENDAR/i.test(r.text)) throw new Error("That address didn't return a calendar (.ics) file.");
    icsCache[feed.id] = { fetchedAt: Date.now(), events: parseICS(r.text) }; saveIcs();
  }
  /** Refresh the calendar feeds older than 30 minutes (force: all) in the apps, noting each feed's error, then save and
   * redraw. */
  async function refreshIcs(force) {
    if (!env().app) return;
    for (const f of cfg.ics.feeds) {
      const c = icsCache[f.id]; if (!force && c && Date.now() - c.fetchedAt < 30 * 60000) continue;
      try { await refreshFeed(f); f.error = ""; } catch (e) { f.error = e.message || String(e); }
    }
    saveCfg(); if (has("scheduleRender")) scheduleRender();
  }
  /** The cached feed events expanded into the range (with their feed id and name), sorted by start: the calendar
   * overlay. */
  function externalCalendarEvents(rangeStart, rangeEnd) {
    const out = [];
    for (const f of cfg.ics.feeds) { const c = icsCache[f.id]; if (c && c.events) out.push(...expandICS(c.events, rangeStart, rangeEnd, f.name || "Calendar").map(e => Object.assign(e, { feedId: f.id, color: f.color || "" }))); }
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }
  /** Expose externalCalendarEvents and register it as the "Calendar feeds" overlay (registerCalendarOverlay, else
   * TRELLIS_CALENDAR_OVERLAYS). */
  function defineOverlay() {
    W.externalCalendarEvents = externalCalendarEvents;
    const ov = (a, b) => externalCalendarEvents(a, b);
    Object.assign(ov, { id: "ics", label: "Calendar feeds", events: ov });
    if (typeof W.registerCalendarOverlay === "function") { try { W.registerCalendarOverlay(ov); return; } catch (e) {} }
    W.TRELLIS_CALENDAR_OVERLAYS = W.TRELLIS_CALENDAR_OVERLAYS || [];
    if (!W.TRELLIS_CALENDAR_OVERLAYS.includes(ov)) W.TRELLIS_CALENDAR_OVERLAYS.push(ov);
  }

  /* =====================================================================
     Bring-your-own AI key (apps only; off by default)
     ===================================================================== */
  const AI_DEFAULTS = { openai: { baseUrl: "https://api.openai.com/v1", model: "" }, anthropic: { baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5" }, gemini: { baseUrl: "https://generativelanguage.googleapis.com", model: "" } };
  /** A provider's answer checked against its inbound shape (lib/inbound-schemas.js; only the fields read here survive);
   * throws when it is not JSON or does not match. */
  async function aiReply(shape, r) {
    await IN.load();
    const v = IN.json(shape, r.text || "{}", IN.spec(shape), { maxBytes: 4194304, maxDepth: 64 });
    if (v === undefined) throw new Error(`The AI provider's answer was refused: it isn't the reply Trellis expects (HTTP ${r.status}).`);
    return v;
  }
  /** Send a prompt to the user's own AI provider (Anthropic messages, Gemini generateContent, or an OpenAI-compatible
   * chat/completions endpoint) with the key from the secret store; resolves to the reply text. Throws when AI is off,
   * the model or URL is missing or not allowed, or the request fails. */
  async function aiText(prompt, o = {}) {
    const a = cfg.ai; if (!a.enabled) throw new Error("Turn on your AI provider in Settings first.");
    const key = await secrets.get("ai-key"); const def = AI_DEFAULTS[a.provider] || AI_DEFAULTS.openai;
    const base = (a.baseUrl || def.baseUrl).replace(/\/+$/, ""); const model = a.model || def.model;
    if (!model) throw new Error("Enter a model name in Settings → AI.");
    const bad = checkUrl(base); if (bad) throw new Error(bad);
    const system = o.system || "Reply with only the requested output.";
    let r, j;
    if (a.provider === "anthropic") {
      r = await http(`${base}/v1/messages`, { method: "POST", headers: { "content-type": "application/json", "x-api-key": key || "", "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify({ model, max_tokens: o.maxTokens || 16000, system, messages: [{ role: "user", content: prompt }] }) });
      j = await aiReply("ai.anthropic", r); if (r.status !== 200) throw new Error((j.error && j.error.message) || `AI request failed (HTTP ${r.status}).`);
      if (j.stop_reason === "refusal") throw new Error("The model declined this request.");
      return (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    }
    if (a.provider === "gemini") {
      r = await http(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key || "" }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] }) });
      j = await aiReply("ai.gemini", r); if (r.status !== 200) throw new Error((j.error && j.error.message) || `AI request failed (HTTP ${r.status}).`);
      return ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || "").join("");
    }
    r = await http(`${base}/chat/completions`, { method: "POST", headers: Object.assign({ "content-type": "application/json" }, key ? { Authorization: `Bearer ${key}` } : {}), body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }) });
    j = await aiReply("ai.openai", r); if (r.status !== 200) throw new Error((j.error && (j.error.message || j.error)) || `AI request failed (HTTP ${r.status}).`);
    return (((j.choices || [])[0] || {}).message || {}).content || "";
  }
  const aiAdapter = { _trellisByo: true, json: async (prompt, o = {}) => extractJSON(await aiText(prompt, Object.assign({ system: "Reply with only valid JSON, no prose and no code fences." }, o))), text: aiText };
  /** Turn the bring-your-own AI adapter on or off (TRELLIS_AI and CAP.sample) to match the settings in the apps, and
   * redraw. */
  function applyAI() {
    if (typeof CAP === "undefined") return;
    const on = cfg.ai.enabled && env().app;
    if (on) { W.TRELLIS_AI = aiAdapter; if (!CAP.sample) CAP.sample = aiAdapter; }
    else { if (W.TRELLIS_AI === aiAdapter) delete W.TRELLIS_AI; if (CAP.sample === aiAdapter) CAP.sample = null; }
    if (typeof invalidateHeader === "function") invalidateHeader();
    if (has("scheduleRender") && hasS() && S.ready) scheduleRender();
  }

  /* =====================================================================
     Settings UI (injected into the Settings modal as one section)
     ===================================================================== */
  const S_SET = new Set(); // which secrets are saved (names only)
  const UI = { open: false, autostart: null, shortcut: "", capture: null, captureToken: null };
  /** Note which secrets are set (S_SET), without keeping their values, so the settings can show "saved". */
  async function loadSecretFlags() { for (const k of ["webdav-pass", "gdrive-refresh", "gcal-refresh", "gdrive-client-secret", "selfhosted-token", "ai-key", "capture-token"]) { if (await secrets.get(k)) S_SET.add(k); else S_SET.delete(k); } }
  const getPath = (o, k) => k.split(".").reduce((a, p) => a == null ? a : a[p], o);
  const setPath = (o, k, v) => { const ps = k.split("."); const last = ps.pop(); const t = ps.reduce((a, p) => (a[p] = a[p] || {}), o); t[last] = v; };
  /** The native Settings section: notifications, sync provider and its settings, quick capture, calendar feeds and AI
   * with your own key. */
  function sectionHTML() {
    const e = env(); const p = providerById(syncCfg().provider);
    const sw = (k, label, sub) => `<label class="switch"><input type="checkbox" ${getPath(cfg, k) ? "checked" : ""} data-act-change="pf-set" data-k="${k}" data-type="bool"><span>${label}${sub ? `<div class="sub">${sub}</div>` : ""}</span></label>`;
    let h = "";
    // Notifications
    h += `<h4 class="pf-h">Notifications</h4>`;
    h += sw("notify.enabled", "Show reminders as system notifications", e.app ? "Reminders for the next 14 days are handed to your system, so they appear even when Trellis is closed." : "Notifications appear while Trellis is open.");
    if (e.tauri) h += `<label class="switch"><input type="checkbox" ${UI.autostart ? "checked" : ""} data-act-change="pf-autostart"><span>Launch at login<div class="sub">Trellis starts in the tray so reminders fire after a restart. Closing the window keeps it running; use Quit in the tray menu to exit.</div></span></label>`;
    if (e.app) h += `<div class="pf-inline"><button type="button" class="btn sm" data-act="pf" data-do="test-notify">Send a test notification</button><span class="muted pf-note">${N.lastPushed.length} upcoming reminder${N.lastPushed.length === 1 ? "" : "s"} scheduled</span></div>`;
    // Sync (Settings → Sync from js/sync/sync-settings.js owns the picker when it's loaded)
    h += `<h4 class="pf-h">Sync</h4>`;
    if (has("pxSyncHTML")) h += `<p class="muted pf-note">Choose a sync option under Settings → Sync. In the apps Trellis then syncs when it opens, when you come back to it, every 5 minutes and 30 seconds after you make changes.${SY.status ? ` <span id="pfSyncStatus">${esc2(SY.status)}</span>` : ""}</p>`;
    else {
      const cur = syncCfg().provider;
      h += `<div class="fl-grid pf-grid"><label class="fl-field">Sync with<select class="ctl" data-act-change="pf-provider"><option value="">Off (this device only)</option>${PROVIDERS.filter(x => x.available()).map(x => `<option value="${x.id}" ${cur === x.id ? "selected" : ""}>${esc2(x.label)}</option>`).join("")}</select></label>
        <label class="fl-field">This device's name<input class="ctl" value="${esc2(cfg.deviceName)}" data-act-change="pf-set" data-k="deviceName"></label></div>`;
      if (p) h += `<div class="pf-box">${p.settingsHTML ? p.settingsHTML() : ""}<div class="pf-inline"><button type="button" class="btn sm primary" data-act="pf" data-do="sync-now">Sync now</button><span class="muted pf-note" id="pfSyncStatus">${esc2(SY.status || (cfg.sync.lastError ? "Sync failed: " + cfg.sync.lastError : syncCfg().lastSyncAt ? "Last synced " + new Date(syncCfg().lastSyncAt).toLocaleString() : "Not synced yet"))}</span></div><p class="muted pf-note">Syncs when Trellis opens, when you come back to it, every 5 minutes and 30 seconds after you make changes.</p></div>`;
    }
    // Capture
    h += `<h4 class="pf-h">Quick capture</h4>`;
    h += `<p class="muted pf-note">Links like <span class="mono">trellis://add?text=Buy%20milk</span> add a task to your Inbox${e.mobile ? ", and you can share text or links to Trellis from other apps" : ""}. See docs/native.md for an Apple Shortcuts recipe.</p>`;
    if (e.mobile && Object.keys(netMap()).length) { let l; try { l = I18n.t("w10a.netForget"); } catch (x) { l = "Forget sites allowed for page titles"; } h += `<div class="pf-inline"><button type="button" class="btn sm" data-act="pf" data-do="net-forget">${esc2(l)}</button></div>`; } // eslint-disable-line no-undef
    if (e.tauri) {
      h += `<div class="fl-grid pf-grid"><label class="fl-field">Global shortcut<input class="ctl mono" value="${esc2(UI.shortcut)}" placeholder="CommandOrControl+Shift+Space" data-act-change="pf-shortcut"></label></div><div class="pf-inline"><button type="button" class="btn sm" data-act="pf" data-do="open-capture">Open quick capture</button></div>`;
      h += sw("capture.http", "Local capture endpoint for scripts", "Off by default. Listens on 127.0.0.1 only and needs the token below.");
      if (cfg.capture.http && UI.capture && UI.capture.running) h += `<pre class="code pf-code">curl -X POST http://127.0.0.1:${UI.capture.port}/capture \\\n  -H "Authorization: Bearer ${esc2(UI.capture.token)}" \\\n  -H "Content-Type: application/json" -d '{"text":"Call Ana tomorrow @phone"}'</pre>`;
    }
    // Calendar feeds
    if (e.app) {
      h += `<h4 class="pf-h">Calendar feeds</h4><p class="muted pf-note">Show events from other calendars (Google, Outlook, iCloud, Fastmail…) next to your tasks. Paste the calendar's secret iCal / ICS address. Feeds are read-only and refresh every 30 minutes.</p>`;
      h += cfg.ics.feeds.map(f => `<div class="pf-feed"><span class="pf-feed-name">${esc2(f.name || "Calendar")}</span><span class="muted mono pf-feed-url">${esc2(f.url.replace(/^(https?:\/\/[^/]+).*/, "$1/…"))}</span>${f.error ? `<span class="warnchip chip">${esc2(f.error)}</span>` : `<span class="muted pf-note">${(icsCache[f.id] && icsCache[f.id].events || []).length} events</span>`}<button type="button" class="icon-btn" data-act="pf" data-do="ics-remove" data-v="${esc2(f.id)}" aria-label="Remove feed">✕</button></div>`).join("");
      h += `<form class="pf-inline" data-form="pf-ics"><input class="ctl" name="name" placeholder="Name" style="max-width:140px" aria-label="Feed name"><input class="ctl" name="url" type="url" placeholder="https://… or webcal://…" aria-label="Feed address" style="flex:1;min-width:180px"><button class="btn sm" type="submit">Add feed</button>${cfg.ics.feeds.length ? `<button type="button" class="btn sm" data-act="pf" data-do="ics-refresh">Refresh</button>` : ""}</form>`;
    }
    // AI
    if (e.app) {
      const def = AI_DEFAULTS[cfg.ai.provider] || AI_DEFAULTS.openai;
      h += `<h4 class="pf-h">AI with your own key</h4><p class="muted pf-note">Off by default. When on, Suggest steps, Paste list, Clarify and review suggestions send that task's text to the provider you choose, only when you click them. Your key stays on this device${e.tauri ? " in the system keychain" : ""}.</p>`;
      h += sw("ai.enabled", "Use my own AI provider");
      if (cfg.ai.enabled) h += `<div class="fl-grid pf-grid"><label class="fl-field">Provider<select class="ctl" data-act-change="pf-set" data-k="ai.provider">${[["anthropic", "Anthropic"], ["openai", "OpenAI-compatible (OpenAI, Ollama, LM Studio, OpenRouter…)"], ["gemini", "Google Gemini"]].map(([v, l]) => `<option value="${v}" ${cfg.ai.provider === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="fl-field">Base URL<input class="ctl" type="url" placeholder="${esc2(def.baseUrl)}" value="${esc2(cfg.ai.baseUrl)}" data-act-change="pf-set" data-k="ai.baseUrl"></label>
        <label class="fl-field">Model<input class="ctl" placeholder="${esc2(def.model || "model name")}" value="${esc2(cfg.ai.model)}" data-act-change="pf-set" data-k="ai.model"></label>
        <label class="fl-field">API key<input class="ctl" type="password" autocomplete="off" placeholder="${S_SET.has("ai-key") ? "Saved. Type to replace" : ""}" data-act-change="pf-secret" data-key="ai-key"></label></div>
        <div class="pf-inline"><button type="button" class="btn sm" data-act="pf" data-do="ai-test">Test</button><span class="muted pf-note" id="pfAiStatus"></span></div>`;
    }
    h += `<p class="muted pf-note pf-foot">Trellis ${esc2((W.TRELLIS_BUILD && W.TRELLIS_BUILD.version) || "")} · ${esc2(e.kind)} · device ${esc2(cfg.deviceId)}</p>`;
    return `<details class="fl-sec" data-sec="native" ${UI.open ? "open" : ""}><summary>${e.app ? "App: notifications, capture and more" : "Offline app and sync"}</summary><div class="stack">${h}</div></details>`;
  }
  /** The Settings container on screen (the settings modal or the Settings page), or null. */
  function settingsRoot() { const mw = document.getElementById("modalWrap"); return (mw && !mw.hidden ? mw.querySelector('[data-flm="settings"]') : null) || document.querySelector('#viewBody [data-flm="settings"]'); }
  /** Insert the native section into Settings once (before the Data section, else at the end), keeping its open state. */
  function injectSection() {
    const root = settingsRoot(); if (!root || root.querySelector('[data-sec="native"]')) return;
    const anchor = root.querySelector('[data-sec="data"]');
    const tmp = document.createElement("div"); tmp.innerHTML = sectionHTML(); const el = tmp.firstElementChild;
    el.addEventListener("toggle", () => { UI.open = el.open; });
    if (anchor) anchor.parentNode.insertBefore(el, anchor);
    else { const secs = root.querySelectorAll(".fl-sec"); if (secs.length) secs[secs.length - 1].after(el); else root.appendChild(el); }
  }
  /** Redraw the native section in place, keeping whether it was open. */
  function refreshSection() { const root = settingsRoot(); const cur = root && root.querySelector('[data-sec="native"]'); if (cur) { UI.open = cur.open; cur.remove(); } injectSection(); }

  const DO = {
    "sync-now": () => runSync("manual").then(refreshSettingsUI),
    "folder-pick": () => { const pick = async () => { const pth = await invoke("sync_folder_pick"); if (pth) { folderState.path = pth; refreshSettingsUI(); runSync("manual"); } }; return folderState.path ? syncMove({ provider: "folder:" + folderState.path }, pick) : pick(); }, // Wave 13 E4: a new folder holds none of the files
    "gdrive-signin": async () => { try { await gSignIn(); toastSafe("Signed in to Google Drive"); refreshSettingsUI(); runSync("manual"); } catch (e) { toastSafe(errText(e)); } },
    "gdrive-signout": async () => { await secrets.del("gdrive-refresh"); S_SET.delete("gdrive-refresh"); G.access = null; cfg.sync.gdrive.folderId = ""; saveCfg(); refreshSettingsUI(); },
    "selfhosted-main": async () => { try { const r = await (await selfHostedClient()).failover.goMain(); toastSafe(r.ok ? HAT("goMainOk", "Back on the main server.") : HAT("goMainNo", "The main server address isn't answering as the main server yet, so Trellis stays on the backup.")); } catch (e) { toastSafe(errText(e)); } refreshSettingsUI(); }, // package n-ha
    "selfhosted-test": async () => { try { const c = await selfHostedClient(); if (c.health) await c.health(); await c.pull(); toastSafe("Connected to the sync server"); } catch (e) { toastSafe(errText(e)); } },
    "test-notify": () => nativeNotify("Trellis notifications are on", "Reminders will appear like this."),
    "open-capture": () => invoke("open_capture_window"),
    "ics-remove": el => { cfg.ics.feeds = cfg.ics.feeds.filter(f => f.id !== el.dataset.v); delete icsCache[el.dataset.v]; saveIcs(); saveCfg(); refreshSection(); if (has("scheduleRender")) scheduleRender(); },
    "ics-refresh": () => refreshIcs(true).then(refreshSection),
    "net-forget": () => { netForget(); refreshSection(); },
    "ai-test": async () => { const st = document.getElementById("pfAiStatus"); if (st) st.textContent = "Asking…"; try { const r = await aiAdapter.json('Reply with this JSON exactly: {"ok": true}'); if (st) st.textContent = r && r.ok ? "Working" : "Got a reply, but not the expected JSON."; } catch (e) { if (st) st.textContent = e.message; } },
  };
  /** ACT pf-set: store a setting from its control (dataset.k, bool or text) and apply what it affects (AI,
   * notifications, the capture server, a Google Drive scope change that needs a new sign-in). */
  async function onSet(el) {
    const k = el.dataset.k; const v = el.dataset.type === "bool" ? el.checked : el.value.trim();
    setPath(cfg, k, v); saveCfg();
    if (k.startsWith("ai.")) applyAI();
    if (k === "notify.enabled") reschedule();
    if (k === "capture.http") await applyCaptureServer();
    if (k === "sync.gdrive.fullDrive") { await secrets.del("gdrive-refresh"); S_SET.delete("gdrive-refresh"); G.access = null; }
    if (k.startsWith("sync.")) refreshSettingsUI(); else refreshSection();
  }
  /** ACT pf-secret: store a secret from a password field in the secret store (empty deletes it), clear the field and
   * drop an old plain WebDAV password from device meta. */
  async function onSecret(el) {
    const k = el.dataset.key; const v = el.value; await secrets.set(k, v); if (v) S_SET.add(k); else S_SET.delete(k); el.value = "";
    if (k === "webdav-pass" && meta()) { const c = Object.assign({}, meta().get("webdav", {})); if (c.password) { delete c.password; meta().set("webdav", c); } }
    if (k === "ai-key") applyAI(); refreshSettingsUI();
  }
  /** Desktop app: start the local quick-capture HTTP server with a capture token (made on first use) and remember its
   * port, or stop it, to match the setting. */
  async function applyCaptureServer() {
    if (!env().tauri) return;
    try {
      if (cfg.capture.http) {
        let tok = await secrets.get("capture-token"); if (!tok) { tok = randomStr(32).replace(/[^A-Za-z0-9]/g, "x"); await secrets.set("capture-token", tok); }
        UI.capture = await invoke("capture_server_start", { port: cfg.capture.port || null, token: tok });
        if (!cfg.capture.port && UI.capture.port) { cfg.capture.port = UI.capture.port; saveCfg(); }
      } else { await invoke("capture_server_stop"); UI.capture = null; }
    } catch (e) { toastSafe(`Capture endpoint: ${e.message || e}`); }
  }

  /* =====================================================================
     Boot
     ===================================================================== */
  function onDomReady() {
    // Re-schedule after every task save; sync after edits.
    // every task / project / settings write (js/core/store.js listener, as the persist* wrappers were)
    if (typeof Store !== "undefined" && !N.storeOff) N.storeOff = Store.on("change", cs => cs.ops.forEach(op => {
      if (op.stored) return;
      try { if (op.coll === "tasks") { rescheduleSoon(); syncAfterEdit(); } else if (op.coll === "projects" || op.coll === "settings") syncAfterEdit(); } catch (e) { /* */ }
    }));
    // Avoid double OS notifications for task reminders already scheduled natively.
    if (env().app && has("fireReminder") && has("sysNotify")) {
      const origFire = W.fireReminder;
      W.fireReminder = function () { N.inFire = true; try { return origFire.apply(this, arguments); } finally { N.inFire = false; } };
      W.sysNotify = (title, body) => { if (N.inFire && cfg.notify.enabled) return; nativeNotify(title, body); };
    }
    if (typeof ACT !== "undefined") {
      ACT.pf = el => { const fn = DO[el.dataset.do]; if (fn) Promise.resolve(fn(el)).catch(e => toastSafe(e.message || String(e))); };
      ACT["pf-set"] = el => { onSet(el).catch(e => toastSafe(e.message || String(e))); };
      ACT["pf-secret"] = el => { onSecret(el).catch(e => toastSafe(e.message || String(e))); };
      ACT["pf-provider"] = el => { const go = () => { setSyncProvider(el.value); SY.status = ""; refreshSettingsUI(); }; syncMove({ provider: el.value }, go, refreshSettingsUI); }; // Wave 13 E4 (js/core/ui-base.js)
      ACT["pf-webdav"] = el => { const v = el.value.trim(); if (meta()) meta().patch("webdav", { [el.dataset.k]: v }); if (el.dataset.k === "url") cfg.sync.webdav.url = v; else cfg.sync.webdav.user = v; saveCfg(); };
      ACT["pf-autostart"] = el => invoke("autostart_set", { enabled: el.checked }).then(v => { UI.autostart = v; }, e => toastSafe(String(e)));
      ACT["pf-shortcut"] = el => invoke("shortcut_set", { accelerator: el.value.trim() }).then(v => { UI.shortcut = v; toastSafe(v ? `Quick capture shortcut set to ${v}` : "Quick capture shortcut turned off"); }, e => toastSafe(`That shortcut can't be used: ${e}`));
      ACT["form:pf-ics"] = async f => {
        const url = f.url.value.trim(); const name = f.name.value.trim() || "Calendar"; if (!url) return;
        const bad = checkUrl(url.replace(/^webcal:\/\//i, "https://")); if (bad) { toastSafe(bad); return; }
        const feed = { id: "f" + Date.now().toString(36), url, name }; cfg.ics.feeds.push(feed); saveCfg();
        try { await refreshFeed(feed); feed.error = ""; } catch (e) { feed.error = e.message; } saveCfg(); refreshSection(); if (has("scheduleRender")) scheduleRender();
      };
    }
    if (has("addStyle")) addStyle(`.pf-h{margin:10px 0 0;font-size:13px;font-weight:600}.pf-note{font-size:12px;margin:0}.pf-inline{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pf-box{border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;background:var(--surface)}.pf-path{font-size:12px;overflow-wrap:anywhere}.pf-code{font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere;margin:0}.pf-feed{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pf-feed-name{font-weight:500}.pf-feed-url{font-size:11px;overflow-wrap:anywhere}.pf-foot{margin-top:6px}`);
    const mw = document.getElementById("modalWrap");
    if (typeof MutationObserver !== "undefined") [mw, document.getElementById("viewBody")].forEach(n => { if (n) new MutationObserver(() => injectSection()).observe(n, { childList: true, subtree: true }); });

    const e = env();
    // Platform event sources.
    if (e.tauri) {
      // native shell events (inbound boundary): capture text (the shell's own quick capture: trusted IPC, queued as a call, not a link), one link or a short list of links, the OAuth redirect
      tauriListen("trellis://capture", IN.guard("native.capture", { type: "oneOf", of: [{ type: "text", max: 65536, multiline: true }, { type: "object", extra: "drop", keys: { text: { type: "text", max: 65536, multiline: true } } }] }, p => { const text = typeof p === "string" ? p : p.text; if (ready()) addToInbox(text); else if (DL.queue.length < 32) DL.queue.push(() => addToInbox(text)); }, p => p));
      tauriListen("trellis://deeplink", IN.guard("native.deeplink", { type: "oneOf", of: [{ type: "text", max: 300000 }, { type: "array", max: 32, items: { type: "text", max: 300000 } }] }, urls => (Array.isArray(urls) ? urls : [urls]).forEach(handleDeepLink), p => p));
      tauriListen("trellis://oauth", IN.guard("native.oauth", { type: "text", max: 8192 }, url => handleDeepLink(url), p => p));
      tauriListen("trellis://reminder-fired", () => rescheduleSoon());
      invoke("deep_link_initial").then(IN.guard("native.deeplink", { type: "array", max: 32, items: { type: "text", max: 300000 } }, urls => urls.forEach(handleDeepLink), p => p || []), () => {});
      invoke("autostart_get").then(v => { UI.autostart = v; }, () => {});
      invoke("shortcut_get").then(v => { UI.shortcut = v; }, () => {});
      invoke("sync_folder_get").then(v => { folderState.path = v; }, () => {});
      CAP.office = officeBridge(); // "PDF / Word / PowerPoint via LibreOffice" in the export dialog, when soffice is installed
      registerProviders();
    }
    if (e.cap) {
      const App = capPlugin("App"), LN = capPlugin("LocalNotifications");
      if (App) {
        try { App.addListener("appUrlOpen", IN.guard("native.deeplink", { type: "text", max: 300000 }, handleDeepLink, ev => ev && ev.url)); } catch (x) {}
        try { App.addListener("resume", () => { reschedule(); runSync("resume"); refreshIcs(); resumeFns.forEach(f => { try { f(); } catch (y) {} }); }); } catch (x) {}
        try { Promise.resolve(App.getLaunchUrl && App.getLaunchUrl()).then(r => r && r.url && IN.guard("native.deeplink", { type: "text", max: 300000 }, handleDeepLink, x => x)(r.url), () => {}); } catch (x) {}
      }
      if (LN) try { LN.addListener("localNotificationActionPerformed", ev => onNotificationAction(ev && ev.actionId, ev && ev.notification && ev.notification.extra)); } catch (x) {} // checked in onNotificationAction (NOTIF_ACTION)
    }
    pwaBoot(); handleLaunchParams();
    nativeBoot(); // round 10: window frame, device calendar, App Group queue (js/platform/native-shell.js)
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { runSync("resume"); rescheduleSoon(); } });

    // Wait for data, then start.
    const t0 = Date.now();
    const poll = setInterval(() => {
      if (!ready()) { if (Date.now() - t0 > 120000) clearInterval(poll); return; }
      clearInterval(poll);
      registerProviders(); applyAI(); drainDeepLinks(); reschedule(); startAutoSync(); refreshIcs(); applyCaptureServer();
      setInterval(() => refreshIcs(), 30 * 60000);
      setInterval(rescheduleSoon, 60 * 60000);
    }, 150);
  }

  registerProviders();
  defineOverlay();
  loadSecretFlags().then(() => applyAI());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onDomReady); else setTimeout(onDomReady, 0);

  /* ---------- round 10 (wave D): bridges for js/platform/native-shell.js (loaded on first use) ---------- */
  const resumeFns = [];
  /** Install js/platform/native-shell.js, loading it once when it is not there yet. */
  function loadW13D() {
    if (W.W13D && W.W13D.full) { try { W.W13D.install(); } catch (e) {} return; }
    if (document.querySelector('script[data-w13d]')) return;
    const sc = document.createElement("script"); sc.src = "js/platform/native-shell.js"; sc.async = true; sc.dataset.w13d = "1"; document.head.appendChild(sc);
  }
  /** Calendar bridge (201): desktop shells through lib.rs cal_* (macOS, Linux); apps through the TrellisCalendar plugin. */
  const tauriCal = () => ({ available: true, requestAccess: () => invoke("cal_access"), targets: () => invoke("cal_targets"), find: a => invoke("cal_find", { calendarId: a.calendarId, marker: a.marker }),
    upsert: ev => invoke("cal_upsert", { ev }), delete: a => invoke("cal_delete", { calendarId: a.calendarId, eventId: a.eventId, marker: a.marker }) });
  /** Wrap the Capacitor TrellisCalendar plugin as the platform.cal interface (requestAccess, targets, find, upsert,
   * delete). */
  const capCal = pl => ({ available: true, requestAccess: () => pl.requestAccess().then(r => !!(r && r.granted)), targets: () => pl.targets().then(r => (r && r.calendars) || []), find: a => pl.find(a).then(r => (r && r.eventId) || null),
    upsert: ev => pl.upsert(ev).then(r => ({ eventId: r && r.eventId })), delete: a => pl.delete(a).then(r => ({ deleted: !!(r && r.deleted) })) });
  /** iOS App Group files (27, 246) through the TrellisAppGroup plugin: the capture queue and the read snapshot. */
  const capGroup = pl => ({ list: dir => pl.list({ dir }).then(r => (r && r.names) || []), read: name => pl.read({ name }).then(r => (r && r.text) || ""), readFile: name => pl.readFile({ name }).then(r => (r && r.data) || ""),
    write: (name, text) => pl.write({ name, text }), remove: name => pl.remove({ name }), onChange: fn => { try { pl.addListener("queueChanged", () => fn()); } catch (e) {} } });
  /** Native start-up: in the desktop app, the device calendar when supported, the native shell and the built-in title
   * bar for a frameless window; in Capacitor, the calendar and App Group plugins and then the native shell. */
  function nativeBoot() {
    const e = env();
    if (e.tauri) {
      invoke("cal_supported").then(ok => { if (ok) pub.cal = tauriCal(); }, () => {}).finally(loadW13D);
      // built-in window frame (301): the app draws its own title bar when the window started frameless
      invoke("window_prefs_get").then(p => { if (!p || p.activeFrame !== "builtin") return; const add = () => { if (!W.W13D || !W.W13D.titlebarHTML) return setTimeout(add, 200); if (document.querySelector(".w13-tb")) return;
        document.body.insertAdjacentHTML("afterbegin", W.W13D.titlebarHTML()); document.body.classList.add("w13-frameless");
        if (has("addStyle")) addStyle(".w13-tb{position:fixed;top:0;left:0;right:0;height:30px;display:flex;align-items:center;gap:2px;padding-left:12px;background:var(--surface-2);border-bottom:1px solid var(--line);z-index:9999;user-select:none;-webkit-user-select:none}.w13-tb-t{flex:1;font-size:12px;color:var(--muted)}.w13-tb-b{width:40px;height:30px;display:grid;place-items:center}.w13-tb-b:hover{background:var(--line)}.w13-tb-b svg{width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:1.2}body.w13-frameless .app{height:calc(100% - 30px);margin-top:30px}");
        const bar = document.querySelector(".w13-tb");
        bar.addEventListener("click", ev => { const b = ev.target.closest("[data-w13-win]"); if (b) invoke("window_control", { action: b.dataset.w13Win }).catch(() => {}); });
        bar.addEventListener("dblclick", ev => { if (!ev.target.closest("[data-w13-win]")) invoke("window_control", { action: "toggle_maximize" }).catch(() => {}); }); }; add(); }, () => {});
    } else if (e.cap) {
      const cal = capPlugin("TrellisCalendar"), grp = capPlugin("TrellisAppGroup");
      if (cal) pub.cal = capCal(cal);
      if (grp) pub.appGroup = capGroup(grp);
      if (cal || grp) loadW13D();
    }
  }
  const pub = Object.assign({}, pure, {
    invoke: (cmd, args) => (env().tauri ? invoke(cmd, args) : Promise.reject(new Error("desktop only"))), listen: tauriListen,
    onResume: fn => { resumeFns.push(fn); }, confirm: async msg => (env().tauri ? !!(await invoke("plugin:dialog|confirm", { message: String(msg), title: "Trellis", kind: "warning" }).catch(() => W.confirm(msg))) : W.confirm(msg)),
    openLocal: path => invoke("attachment_open_path", { path }), loadW13D,
    env, config: () => cfg, saveConfig: saveCfg, secrets, http, httpPublic, netForget, nativeFetch, selfHostedClient, checkForUpdates, reschedule, upcoming, runSync, setSyncProvider, syncConfig: syncCfg, deviceId, providers: PROVIDERS, providerById, runFiles, webdavTransport, folderBridge,
    google: { signIn: gSignIn, token: gToken, signedIn: key => S_SET.has(key), signOut: async key => { await secrets.del(key); S_SET.delete(key); GK.delete(key); } }, // other Google services (js/calendar/google-calendar.js)
    handleDeepLink, externalCalendarEvents, refreshIcs, ai: aiAdapter, applyAI, buildSnapshot: buildSnap, applySnapshot: applySnap,
  });
  return pub;
})();
if (typeof module !== "undefined" && module.exports) module.exports = TrellisPlatform;
