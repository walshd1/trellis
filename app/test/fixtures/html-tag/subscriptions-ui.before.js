/* Fixture for app/test/html-tag.smoke.js (HT-52): js/calendar/subscriptions-ui.js exactly as it was before its markup moved
 * to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires
 * the same markup. Never loaded by the app. The original header follows. */
/* Calendar subscriptions in Settings: the feed list, the Subscribe form, Import .ics file and their actions (prefix vx).
 * Loads lazily (lazy, loaded by js/calendar/calendar.js Lazy.group("calendar")), not at start-up: with the calendar page, or
 *   the first time the "vx-ics" Settings section is drawn (its Lazy.settings stub, its place among the sections and its
 *   "settings:vx-ics.html" layer point stay in js/calendar/subscriptions.js, with the feeds' refresh and cache: VX._ics).
 * ACT handlers: form:vx-ics-add, vx-ics-refresh, vx-ics-del, vx-ics-file. Strings: vx.*, w13c.*.
 * Tests: views-extra.smoke.js, w13-cal.smoke.js, d-calendar.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { VT } = W._h;
  const { feeds, refreshFeed, addFeedText, saveCache, ixLoad } = W._ics;
  /** The "Calendar subscriptions (iCal URL)" Settings section: each feed (events, errors, unreadable repeat rules, Refresh,
   *  Remove), the Subscribe form and Import .ics file (its Lazy.settings stub and layer point are in subscriptions.js). */
  W.icsSettingsHTML = () => {
    const fs = feeds();
    return `<p class="muted vx-note">${esc(VT("icsSub", "Subscribe to a calendar by its iCal URL (an .ics URL from Google, Outlook, iCloud, Fastmail…) or import an .ics file. Events show read-only in Calendar, Today, Upcoming and the Planner, and their time counts as busy in capacity and free time. Subscriptions refresh every 30 minutes while Trellis is open."))}</p>
      ${fs.map(f => { const c = W._ics.cache()[f.id] || {}; return `<div class="vx-feed"><b>${esc(f.name || VT("calendar", "Calendar"))}</b><span class="muted mono vx-feed-url">${esc(f.url ? f.url.replace(/^((?:https?|webcal):\/\/[^/]+).*/i, "$1/…") : VT("fromFile", "Imported file"))}</span>${c.error ? `<span class="chip warnchip">${esc(c.error)}</span>` : `<span class="muted">${esc(VT("nEvents", "{count, plural, one {# event} other {# events}}", { count: (c.events || []).length }))}</span>`}${c.warn ? `<span class="chip warnchip">${esc(LX("w13c.badRules", "{count, plural, one {# repeat rule could not be read} other {# repeat rules could not be read}}", { count: c.warn }))}</span>` : ""}${f.url ? `<button type="button" class="btn sm" data-act="vx-ics-refresh" data-v="${esc(f.id)}">${esc(VT("refresh", "Refresh"))}</button>` : ""}<button type="button" class="btn sm danger" data-act="vx-ics-del" data-v="${esc(f.id)}">${esc(VT("remove", "Remove"))}</button></div>`; }).join("")}
      <form class="hstack vx-feed-add" data-form="vx-ics-add"><input class="ctl" name="name" placeholder="${esc(VT("feedName", "Name"))}" aria-label="${esc(VT("feedName", "Name"))}" style="max-width:140px"><input class="ctl" name="url" placeholder="https://… or webcal://… (.ics URL)" aria-label="${esc(VT("feedUrl", "iCal URL"))}" style="flex:1;min-width:180px"><button class="btn sm" type="submit">${esc(VT("subscribe", "Subscribe"))}</button></form>
      <div><label class="btn sm" style="cursor:pointer">${ic("cal")}${esc(VT("importIcs", "Import .ics file"))}<input type="file" hidden accept=".ics,text/calendar" data-act-change="vx-ics-file"></label></div>`;
  };
  ACT["form:vx-ics-add"] = f => {
    const url = f.url.value.trim(); if (!/^(https?|webcal):\/\//i.test(url)) { toast(VT("badUrl", "Paste an address that starts with https:// or webcal://")); return; }
    const feed = { id: newId(), name: f.name.value.trim() || url.replace(/^\w+:\/\/([^/]+).*/, "$1"), url }; feeds().push(feed); saveSettings(); f.reset(); refreshFeed(feed); toast(VT("subscribed", "Subscribed. Loading its events…"));
  };
  ACT["vx-ics-refresh"] = (el, e, c) => { const f = feeds().find(x => x.id === c.v); if (f) refreshFeed(f); };
  ACT["vx-ics-del"] = (el, e, c) => { S.settings.vxIcs = feeds().filter(x => x.id !== c.v); delete W._ics.cache()[c.v]; saveSettings(); saveCache(); if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  ACT["vx-ics-file"] = el => {
    const file = el.files && el.files[0]; if (!file) return;
    Promise.all([file.text(), ixLoad().catch(() => null)]).then(([text]) => { const f = { id: newId(), name: file.name.replace(/\.ics$/i, ""), url: "" }; try { feeds().push(f); addFeedText(f, text); saveSettings(); toast(VT("imported", "Imported {count, plural, one {# event} other {# events}}", { count: W._ics.cache()[f.id].events.length })); } catch (e) { delete W._ics.cache()[f.id]; S.settings.vxIcs = feeds().filter(x => x.id !== f.id); toast(e.message); } if (typeof window.refreshSettings === "function") window.refreshSettings(); });
  };
  addStyle(`
  .vx-feed{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13px}.vx-feed-url{overflow-wrap:anywhere}.vx-feed-add{flex-wrap:wrap}
  `);
})();
