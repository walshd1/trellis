/* Calendar subscriptions by iCal URL or .ics file (prefix vx).
 * Loads at start-up (an index.html script).
 * ACT handlers: form:vx-ics-add, vx-ics-refresh, vx-ics-del, vx-ics-file. Registers: SETTINGS_SECTIONS, Pipes:
 *   cal:cap, Layer points: settings:vx-ics.html. Settings written: vxIcs (not in SYNC_KEYS). Stored:
 *   trellis-vx-ics-v1. Strings: w13c.*.
 * Tests: views-extra.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { VT, curRoute, eventIntervals, hm, lsGet, lsSet, overlap, workHours } = W._h;
  /* ======================================================================
     4. Calendar subscriptions by iCal URL / .ics file (SP-P11, Things 6)
     ====================================================================== */
  const ICS_KEY = "trellis-vx-ics-v1", ICS_V = 2; // entries cached before v2 (no RECURRENCE-ID overrides) are fetched again
  let icsCache = lsGet(ICS_KEY, {});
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
    if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null;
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
  SETTINGS_SECTIONS.push({ id: "vx-ics", title: () => VT("icsTitle", "Calendar subscriptions (iCal URL)"), html: () => {
    const fs = feeds();
    return `<p class="muted vx-note">${esc(VT("icsSub", "Subscribe to a calendar by its iCal URL (an .ics URL from Google, Outlook, iCloud, Fastmail…) or import an .ics file. Events show read-only in Calendar, Today, Upcoming and the Planner, and their time counts as busy in capacity and free time. Subscriptions refresh every 30 minutes while Trellis is open."))}</p>
      ${fs.map(f => { const c = icsCache[f.id] || {}; return `<div class="vx-feed"><b>${esc(f.name || VT("calendar", "Calendar"))}</b><span class="muted mono vx-feed-url">${esc(f.url ? f.url.replace(/^((?:https?|webcal):\/\/[^/]+).*/i, "$1/…") : VT("fromFile", "Imported file"))}</span>${c.error ? `<span class="chip warnchip">${esc(c.error)}</span>` : `<span class="muted">${esc(VT("nEvents", "{count, plural, one {# event} other {# events}}", { count: (c.events || []).length }))}</span>`}${c.warn ? `<span class="chip warnchip">${esc(LX("w13c.badRules", "{count, plural, one {# repeat rule could not be read} other {# repeat rules could not be read}}", { count: c.warn }))}</span>` : ""}${f.url ? `<button type="button" class="btn sm" data-act="vx-ics-refresh" data-v="${esc(f.id)}">${esc(VT("refresh", "Refresh"))}</button>` : ""}<button type="button" class="btn sm danger" data-act="vx-ics-del" data-v="${esc(f.id)}">${esc(VT("remove", "Remove"))}</button></div>`; }).join("")}
      <form class="hstack vx-feed-add" data-form="vx-ics-add"><input class="ctl" name="name" placeholder="${esc(VT("feedName", "Name"))}" aria-label="${esc(VT("feedName", "Name"))}" style="max-width:140px"><input class="ctl" name="url" placeholder="https://… or webcal://… (.ics URL)" aria-label="${esc(VT("feedUrl", "iCal URL"))}" style="flex:1;min-width:180px"><button class="btn sm" type="submit">${esc(VT("subscribe", "Subscribe"))}</button></form>
      <div><label class="btn sm" style="cursor:pointer">${ic("cal")}${esc(VT("importIcs", "Import .ics file"))}<input type="file" hidden accept=".ics,text/calendar" data-act-change="vx-ics-file"></label></div>`;
  } });
  entryLayers(SETTINGS_SECTIONS.find(x => x.id === "vx-ics"), "settings:vx-ics.")("html");
  ACT["form:vx-ics-add"] = f => {
    const url = f.url.value.trim(); if (!/^(https?|webcal):\/\//i.test(url)) { toast(VT("badUrl", "Paste an address that starts with https:// or webcal://")); return; }
    const feed = { id: newId(), name: f.name.value.trim() || url.replace(/^\w+:\/\/([^/]+).*/, "$1"), url }; feeds().push(feed); saveSettings(); f.reset(); refreshFeed(feed); toast(VT("subscribed", "Subscribed. Loading its events…"));
  };
  ACT["vx-ics-refresh"] = (el, e, c) => { const f = feeds().find(x => x.id === c.v); if (f) refreshFeed(f); };
  ACT["vx-ics-del"] = (el, e, c) => { S.settings.vxIcs = feeds().filter(x => x.id !== c.v); delete icsCache[c.v]; saveSettings(); saveCache(); if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  ACT["vx-ics-file"] = el => {
    const file = el.files && el.files[0]; if (!file) return;
    Promise.all([file.text(), ixLoad().catch(() => null)]).then(([text]) => { const f = { id: newId(), name: file.name.replace(/\.ics$/i, ""), url: "" }; try { feeds().push(f); addFeedText(f, text); saveSettings(); toast(VT("imported", "Imported {count, plural, one {# event} other {# events}}", { count: icsCache[f.id].events.length })); } catch (e) { delete icsCache[f.id]; S.settings.vxIcs = feeds().filter(x => x.id !== f.id); toast(e.message); } if (typeof window.refreshSettings === "function") window.refreshSettings(); });
  };
  // Calendar capacity chips: events take time away from the day.
  Pipes.add("cal:cap", (own, d, by, flow) => {
    if (own != null) return own;
    const ev = dayCapacityEventsOnly(d); if (!ev || typeof calAvailMin !== "function") return null;
    const avail = Math.max(0, calAvailMin() - ev); const planned = calUniq((by[d] || []).filter(i => i.kind === "block" && !i.ghost)).reduce((a, i) => a + i.dur, 0) + ((flow || {})[d] || []).reduce((a, x) => a + x.end - x.start, 0);
    const h = m => (Math.round(m / 6) / 10) + "h";
    return `<span class="tc-cap ${planned > avail ? "over" : ""}" title="${esc(VT("capCal", "Planned {planned} of {avail} available ({events} in calendar events)", { planned: h(planned), avail: h(avail), events: h(ev) }))}">${h(planned)} / ${h(avail)} (${avail ? Math.round(planned / avail * 100) : 100}%)</span>`;
  });
  /** Minutes of day d's working hours taken by timed calendar events. */
  function dayCapacityEventsOnly(d) { const w = workHours(); const a = hm(w.start), b = hm(w.end); if (a == null || b == null || b <= a) return 0; return overlap(eventIntervals(d), a, b); }
  whenReady(() => { syncOverlay(); refreshAll(false); }); // after settings load (start-up may wait for the language file)
  setInterval(() => refreshAll(false), 10 * 60000);

  addStyle(`
  .vx-feed{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13px}.vx-feed-url{overflow-wrap:anywhere}.vx-feed-add{flex-wrap:wrap}
  `);
})();
