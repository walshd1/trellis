/* Trellis platform glue, part 2 of 4, calendar feeds: fetch ICS feeds (webcal:// as https, URL checked), cache their
   events, expand them into a date range and register them as the "Calendar feeds" overlay. Apps only.
   Loaded only in builds made by scripts/build-web.js, after js/platform/platform-pure.js and before platform.js, which
   calls TrellisPlatformIcs(ctx) once with its runtime (window, settings, HTTP, environment).
   Globals it adds: TrellisPlatformIcs; at run time externalCalendarEvents and TRELLIS_CALENDAR_OVERLAYS (when
   registerCalendarOverlay is absent). Tests: test/platform.smoke.js, test/redteam-client.smoke.js. */
"use strict";
/** @param {{ W: any, cfg: () => any, saveCfg: () => void, http: (url: string, o?: object) => Promise<any>,
 * secrets: any, env: () => any, has: (name: string) => boolean, hasS: () => boolean, SJ: any, IN: any, pure: any }} ctx
 * platform.js's runtime, the safe JSON parser, the inbound checks and the pure helpers */
function TrellisPlatformIcs(ctx) {
  const { W, saveCfg, http, env, has, SJ } = ctx, { checkUrl, parseICS, expandICS } = ctx.pure;
  /* =====================================================================
     External calendars (ICS feeds; apps only)
     ===================================================================== */
  const ICS_KEY = "trellis-ics-cache-v1";
  const icsCache = {}, readIcs = () => { try { Object.assign(icsCache, SJ.or(W.localStorage.getItem(ICS_KEY), {})); } catch (e) { /* storage blocked: the default */ } };
  readIcs(); if (W.whenReady) W.whenReady(readIcs); // ready: with encryption at rest it opens only then
  const saveIcs = () => { try { W.localStorage.setItem(ICS_KEY, JSON.stringify(icsCache)); } catch (e) { /* storage full or blocked: it holds until the page closes */ } };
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
    for (const f of ctx.cfg().ics.feeds) {
      const c = icsCache[f.id]; if (!force && c && Date.now() - c.fetchedAt < 30 * 60000) continue;
      try { await refreshFeed(f); f.error = ""; } catch (e) { f.error = e.message || String(e); }
    }
    saveCfg(); if (has("scheduleRender")) scheduleRender();
  }
  /** The cached feed events expanded into the range (with their feed id and name), sorted by start: the calendar
   * overlay. */
  function externalCalendarEvents(rangeStart, rangeEnd) {
    const out = [];
    for (const f of ctx.cfg().ics.feeds) { const c = icsCache[f.id]; if (c && c.events) out.push(...expandICS(c.events, rangeStart, rangeEnd, f.name || "Calendar").map(e => Object.assign(e, { feedId: f.id, color: f.color || "" }))); }
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }
  /** Expose externalCalendarEvents and register it as the "Calendar feeds" overlay (registerCalendarOverlay, else
   * TRELLIS_CALENDAR_OVERLAYS). */
  function defineOverlay() {
    W.externalCalendarEvents = externalCalendarEvents;
    const ov = (a, b) => externalCalendarEvents(a, b);
    Object.assign(ov, { id: "ics", label: "Calendar feeds", events: ov });
    if (typeof W.registerCalendarOverlay === "function") { try { W.registerCalendarOverlay(ov); return; } catch (e) { /* the calendar refused it: added to the list below */ } }
    W.TRELLIS_CALENDAR_OVERLAYS = W.TRELLIS_CALENDAR_OVERLAYS || [];
    if (!W.TRELLIS_CALENDAR_OVERLAYS.includes(ov)) W.TRELLIS_CALENDAR_OVERLAYS.push(ov);
  }

  return { icsCache, saveIcs, refreshFeed, refreshIcs, externalCalendarEvents, defineOverlay };
}
if (typeof module === "object" && module.exports) module.exports = TrellisPlatformIcs;
