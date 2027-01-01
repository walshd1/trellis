/* Calendar subscriptions by iCal URL or .ics file (prefix vx).
 * Loads at start-up (an index.html script): the feeds' cache, refresh (at start, every 10 minutes, the installed app's
 *   background fetch) and calendar overlay. The Settings section's list, form and actions are js/calendar/subscriptions-ui.js
 *   (the "calendar" Lazy group); its Lazy.settings stub stays here, at its place.
 * Registers: SETTINGS_SECTIONS (a Lazy.settings stub), Pipes: cal:cap, Layer points: settings:vx-ics.html. Settings
 *   written: vxIcs (not in SYNC_KEYS). Stored: trellis-vx-ics-v1. Strings: w13c.*.
 * Tests: views-extra.smoke.js, calendar-reload.smoke.js, w13-cal.smoke.js, calendar-lazy.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { VT, curRoute, eventIntervals, hm, lsGet, lsSet, overlap, workHours } = W._h;
  /* ======================================================================
     Calendar subscriptions by iCal URL / .ics file (SP-P11, Things 6)
     ====================================================================== */
  const ICS_KEY = "trellis-vx-ics-v1", ICS_V = 2; // entries cached before v2 (no RECURRENCE-ID overrides) are fetched again
  const icsCache = {}, readCache = () => Object.assign(icsCache, lsGet(ICS_KEY, {})); readCache(); whenReady(readCache); // ready: with encryption at rest it opens only then
  const feeds = () => (S.settings.vxIcs = S.settings.vxIcs || []);
  /* Parsing and recurrence expansion: lib/ics-expand.js (wave 13 C, FULL-MINDWTR N2), loaded on first use. Text that
     arrives before it has loaded waits in pend and is parsed when it has. */
  let IX = window.TrellisIcsExpand || null, ixP = null; const pend = {};
  /** Load lib/ics-expand.js once (TrellisIcsExpand) and parse the feeds that waited for it; a failed load can be retried. */
  const ixLoad = () => IX ? Promise.resolve(IX) : ixP || (ixP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "lib/ics-expand.js"; s.onload = () => ((IX = window.TrellisIcsExpand || null) ? res(IX) : rej(new Error("ics"))); s.onerror = () => { ixP = null; rej(new Error("ics")); }; document.head.appendChild(s); })
    .then(x => { Object.keys(pend).forEach(id => { const f = feeds().find(q => q.id === id); const t = pend[id]; delete pend[id]; if (f) addFeedText(f, t); }); syncOverlay(); return x; }));
  W.icsReady = ixLoad;
  const lazy = fn => function () { if (!IX) { ixLoad().catch(() => {}); return []; } return fn.apply(null, arguments); };
  const parseICS = lazy(t => IX.parse(t)), expandICS = lazy((evs, lo, hi, src, fid, ov) => IX.expand(evs, lo, hi, src, fid, ov));
  W.parseICS = parseICS; W.expandICS = expandICS;
  /** The calendar overlay of subscribed feeds: their events between lo and hi, repeats expanded. */
  function vxOverlay(lo, hi) { const out = []; feeds().forEach(f => { const c = icsCache[f.id]; if (c && c.events) out.push(...expandICS(c.events, lo, hi, f.name || VT("calendar", "Calendar"), f.id, c.overrides)); }); return out; }
  Object.assign(vxOverlay, { id: "vx-ics", label: "Calendar subscriptions" });
  /** Add the feeds overlay to TRELLIS_CALENDAR_OVERLAYS while some feed has events, and take it out when none has. */
  function syncOverlay() {
    const list = window.TRELLIS_CALENDAR_OVERLAYS;
    const i = list.indexOf(vxOverlay); const want = feeds().some(f => icsCache[f.id] && (icsCache[f.id].events || []).length);
    if (want && i < 0) list.push(vxOverlay); else if (!want && i >= 0) list.splice(i, 1);
    if (want && !IX) ixLoad().catch(() => {});
    calEventsDayHTML.cache = null;
    scheduleRender();
  }
  const saveCache = () => { lsSet(ICS_KEY, icsCache); syncOverlay(); };
  /** Parse a feed's .ics text into its cached events (throws when it is not a calendar; waits for the parser when it has not loaded). */
  function addFeedText(f, text) {
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error(VT("notIcs", "That isn't a calendar (.ics) file."));
    if (!IX) { pend[f.id] = text; ixLoad().catch(() => {}); return; }
    const evs = IX.parse(text); icsCache[f.id] = { v: ICS_V, fetchedAt: Date.now(), events: evs, overrides: evs.overrides, warn: evs.warnings.length, error: "" }; saveCache();
  }
  W.addFeedText = (name, text) => { const f = { id: newId(), name, url: "" }; feeds().push(f); saveSettings(); addFeedText(f, text); return f; };
  /** Fetch a subscribed feed again (webcal:// read as https://, through icsFetchText) and update its cache, noting an error on the feed. */
  async function refreshFeed(f) {
    if (!f.url) return;
    const url = String(f.url).trim().replace(/^webcal:\/\//i, "https://");
    try {
      await ixLoad();
      // window.icsFetchText (js/calendar/ics-fetch.js) falls back to the desktop shell / the user's sync server when CORS blocks it.
      if (typeof window.icsFetchText === "function") { addFeedText(f, await window.icsFetchText(url, f)); }
      else {
        const r = await fetch(url, { headers: { Accept: "text/calendar, text/plain, */*" } });
        if (!r.ok) throw new Error("HTTP " + r.status);
        addFeedText(f, await r.text());
      }
    } catch (e) {
      icsCache[f.id] = Object.assign({}, icsCache[f.id] || {}, { error: /HTTP|calendar/.test(e.message) ? e.message : VT("fetchFail", "Couldn't download it. The calendar's server may not allow browser requests, or this page can't reach other sites. Download the .ics file and use Import .ics file instead."), fetchedAt: Date.now() });
      saveCache();
    }
    if (curRoute().startsWith("settings") && typeof window.refreshSettings === "function") window.refreshSettings();
  }
  /** Refresh every feed whose cache is missing, from an older format or more than 30 minutes old (force: all). */
  function refreshAll(force) { feeds().forEach(f => { const c = icsCache[f.id]; if (force || !c || c.v !== ICS_V || Date.now() - (c.fetchedAt || 0) > 30 * 60000) refreshFeed(f); }); }
  W.icsRefreshAll = refreshAll; // the installed app's background refresh (js/platform/pwa-plus.js)
  /** A feed's text fetched at time at by the installed app's service worker (js/platform/pwa-sw.js), used when it is newer than the cache. → true when used */
  W.icsIngest = (id, text, at) => { const f = feeds().find(x => x.id === id), c = icsCache[id]; if (!f || (c && c.fetchedAt >= at && !c.error)) return false; try { addFeedText(f, text); return true; } catch (e) { return false; } };
  /* The section's list, form and actions are js/calendar/subscriptions-ui.js (the "calendar" Lazy group); its place among the
     Settings sections and its "settings:vx-ics.html" layer point (js/calendar/subscription-visibility.js) stay here. */
  W._ics = { feeds, cache: () => icsCache, refreshFeed, addFeedText, saveCache, ixLoad };
  entryLayers(Lazy.settings("calendar", { id: "vx-ics", title: () => VT("icsTitle", "Calendar subscriptions (iCal URL)"), html: () => W.icsSettingsHTML() }), "settings:vx-ics.")("html");
  // Calendar capacity chips: events take time away from the day.
  Pipes.add("cal:cap", (own, d, by, flow) => {
    if (own != null) return own;
    const ev = dayCapacityEventsOnly(d); if (!ev) return null;
    const avail = Math.max(0, calAvailMin() - ev); const planned = calUniq((by[d] || []).filter(i => i.kind === "block" && !i.ghost)).reduce((a, i) => a + i.dur, 0) + ((flow || {})[d] || []).reduce((a, x) => a + x.end - x.start, 0);
    const h = m => (Math.round(m / 6) / 10) + "h";
    return `<span class="tc-cap ${planned > avail ? "over" : ""}" title="${esc(VT("capCal", "Planned {planned} of {avail} available ({events} in calendar events)", { planned: h(planned), avail: h(avail), events: h(ev) }))}">${h(planned)} / ${h(avail)} (${avail ? Math.round(planned / avail * 100) : 100}%)</span>`;
  });
  /** Minutes of day d's working hours taken by timed calendar events. */
  function dayCapacityEventsOnly(d) { const w = workHours(); const a = hm(w.start), b = hm(w.end); if (a == null || b == null || b <= a) return 0; return overlap(eventIntervals(d), a, b); }
  whenReady(() => { syncOverlay(); refreshAll(false); }); // after settings load (start-up may wait for the language file)
  setInterval(() => refreshAll(false), 10 * 60000);

})();
