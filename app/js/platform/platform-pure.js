/* Trellis platform glue, part 1 of 4, pure helpers: version compare, notification ids, local times, URL and host
   checks, reminder schedules, deep links, capture mode, JSON out of an AI reply, WebDAV PROPFIND, ICS parse and expand,
   sync file names, the Android secret store (androidSecrets). No window, no network.
   Loaded only in builds made by scripts/build-web.js, before js/platform/platform-ics.js, platform-ai.js and
   platform.js (which spreads these onto TrellisPlatform).
   Globals it adds: TrellisPlatformPure. Node: requiring it gives the same object (platform.js requires it in Node).
   Tests: test/platform.smoke.js, test/inbound.test.js, test/d-integrations.test.js, test/android-secrets.test.js. */
"use strict";
const TrellisPlatformPure = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  // the inbound boundary (lib/inbound.js): every deep link, native event, worker message and AI reply is checked here first
  const IN = (typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js");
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
    while ((m = re.exec(String(xml || "")))) { let h = m[1].trim().replace(/&amp;/g, "&"); try { h = decodeURIComponent(h); } catch (e) { /* not a readable address: left as it is */ } const name = h.replace(/(?<!\/)\/+$/, "").split("/").pop(); if (name) out.push(name); }
    return out;
  }
  const SYNC_FILE_RE = /^trellis-sync-[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}\.json$/;
  const syncFileName = id => `trellis-sync-${String(id).replace(/[^A-Za-z0-9_.-]/g, "").replace(/^\.+/, "").slice(0, 80) || "device"}.json`;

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
  /** Secrets on Android: the plugin @aparajita/capacitor-secure-storage (N; AES-GCM under an Android Keystore key), called through
   *  its native methods, with the calls of the keychain plugin iPhone and iPad use ({key} → {value}): get gives {value: null} when
   *  there is none; every call rejects when it failed (`exact`: a rejected remove did not happen). Tests: test/android-secrets.test.js. */
  function androidSecrets(N) {
    const at = k => ({ prefixedKey: "trellis:" + k, sync: false });
    return {
      exact: true,
      get: async ({ key }) => { const r = await N.internalGetItem(at(key)); return { value: r && typeof r.data === "string" ? r.data : null }; },
      set: async ({ key, value }) => { await N.internalSetItem(Object.assign({ data: String(value) }, at(key))); },
      remove: async ({ key }) => { await N.internalRemoveItem(at(key)); },
    };
  }
  return { androidSecrets, compareVersions, hashId, localToMs, isPrivateHost, checkUrl, computeSchedule, parseDeepLink, captureMode, extractJSON, parsePropfind, parseICS, expandICS, parseICSTime, syncFileName, SYNC_FILE_RE };
})();
if (typeof module === "object" && module.exports) module.exports = TrellisPlatformPure;
