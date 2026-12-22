/* External calendars, the on-demand UI (prefix gx): Settings → External calendars (feed colours, categories, Show in Areas)
 * and the project ↔ calendar event link picker.
 * Loads lazily (lazy, loaded by js/calendar/calendar.js Lazy.group("calendar")), not at start-up: when the browser is idle, the
 *   first time the "gx-feeds" Settings section is drawn (its Lazy.settings stub and its place among the sections stay in
 *   js/sync/auto-sync.js) or on one of its ACT names (Lazy.act stubs in js/calendar/external-calendars.js, which keeps the
 *   event filter, the toggle bar, the linked-event card and event → task, and shares its helpers as SourcesUI._h.xcal).
 * ACT handlers: gx-feed-color, gx-feed-auto, gx-cat-color, gx-cat-show, gx-feed-area, gx-plink-pick, gx-plink-set,
 *   gx-plink-clear. Gives SourcesUI._h.feedsHTML. Settings written: gxFeeds (not in SYNC_KEYS). Stored: trellis-gx-hidden-cal-v1.
 * Tests: integrations-extra.smoke.js, wave9-data.smoke.js, html-tag.smoke.js (HT-47).
 */
"use strict";
(function () {
  if (!window.SourcesUI || !SourcesUI._h || !SourcesUI._h.xcal) return;
  const W = SourcesUI;
  const { IT, areas, refresh } = W._h;
  const { html } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const { feedsList, feedCfg, hidden, setHidden, upcomingEvents, evIdentity, fmtEvWhen } = W._h.xcal;
  const calendarsShown = () => W.calendarsShown();
  const feedCfgW = (id, patch) => { const all = Object.assign({}, feedCfg()); all[id] = Object.assign({}, all[id] || {}, patch); setSetting("gxFeeds", all); };
  /** Settings → calendar feeds: per feed its colour, auto-refresh, area and project link, and its categories to show or hide with their colours. */
  function feedsHTML() {
    const fl = feedsList(); if (!fl.length) return String(html`<p class="muted gx-note">${IT("feedsNone", "Subscribe to a calendar (iCal URL) or show Google Calendar first; then choose its colour, its categories and the areas it shows in here.")}</p>`);
    const cfg = feedCfg(); const cals = calendarsShown(); const hid = hidden();
    return String(html`<p class="muted gx-note">${IT("feedsSub", "Show in Areas: with an Area filter on, a calendar shows only in the areas you pick (none = all areas); hidden events still count as busy time. A feed whose events carry up to eight CATEGORIES is split into one calendar per category, each with its own colour and switch. Feed colours (COLOR, Apple calendar colour) are used unless you pick one.")}</p>${fl.map(f => {
      const c = cfg[f.id] || {}; const mine = cals.filter(x => x.feed === f.id); const split = mine.some(x => x.key !== f.id);
      return html`<div class="gx-feed" data-gx-feed="${f.id}"><div class="hstack"><b>${f.name}</b>${!split ? html`<input type="color" class="gx-color" aria-label="${IT("feedColor", "Colour of {name}", { name: f.name })}" data-act-change="gx-feed-color" data-v="${f.id}" value="${c.color || (mine[0] && mine[0].color) || "#3B7DD8"}">${c.color ? html`<button type="button" class="btn sm" data-act="gx-feed-auto" data-v="${f.id}">${IT("auto", "Auto")}</button>` : ""}` : ""}</div>
        ${split ? html`<div class="gx-cats">${mine.map(x => { const cat = x.key.split("::")[1]; return html`<span class="gx-cat"><label class="switch"><input type="checkbox" data-act-change="gx-cat-show" data-v="${x.key}" ${hid[x.key] ? "" : "checked"}><span>${cat}</span></label><input type="color" class="gx-color" aria-label="${IT("feedColor", "Colour of {name}", { name: cat })}" data-act-change="gx-cat-color" data-v="${x.key}" value="${x.color}"></span>`; })}</div>` : ""}
        <div class="gx-areas" role="group" aria-label="${IT("showInAreas", "Show in Areas")}"><span class="lbl">${IT("showInAreas", "Show in Areas")}</span>${areas().length ? areas().map(a => html`<label class="switch"><input type="checkbox" data-act-change="gx-feed-area" data-v="${f.id}" data-area="${a.id}" ${(c.areas || []).includes(a.id) ? "checked" : ""}><span>${a.name}</span></label>`) : html`<span class="muted">${IT("noAreas", "No areas yet")}</span>`}<span class="muted">${(c.areas || []).filter(x => areas().some(a => a.id === x)).length ? "" : IT("allAreas", "All areas")}</span></div></div>`;
    })}`);
  }
  ACT["gx-feed-color"] = el => { feedCfgW(el.dataset.v, { color: el.value }); scheduleRender(); };
  ACT["gx-feed-auto"] = el => { feedCfgW(el.dataset.v, { color: null }); refresh(); scheduleRender(); };
  ACT["gx-cat-color"] = el => { const [fid, cat] = el.dataset.v.split("::"); const cats = Object.assign({}, (feedCfg()[fid] || {}).cats || {}); cats[cat] = Object.assign({}, cats[cat] || {}, { color: el.value }); feedCfgW(fid, { cats }); scheduleRender(); };
  ACT["gx-cat-show"] = el => { const h = hidden(); if (el.checked) delete h[el.dataset.v]; else h[el.dataset.v] = true; setHidden(h); scheduleRender(); };
  ACT["gx-feed-area"] = el => { const c = feedCfg()[el.dataset.v] || {}; const set = new Set(c.areas || []); if (el.checked) set.add(el.dataset.area); else set.delete(el.dataset.area); feedCfgW(el.dataset.v, { areas: [...set] }); refresh(); scheduleRender(); };
  W._h.feedsHTML = feedsHTML;

  /* ---------------- Project ↔ calendar event link: the picker (Mindwtr 128) ---------------- */
  ACT["gx-plink-pick"] = () => {
    const p = S.projects[String(S.route).slice(8)]; if (!p) return;
    const evs = upcomingEvents(); W.pickEvents = evs;
    openModal(String(html`<div class="modal gx-pick"><h2>${IT("linkEvent", "Link calendar event")}</h2><p class="sub">${IT("linkSub", "Pick an event in the next 90 days as this project's next scheduled commitment. Nothing is created: the calendar keeps the event.")}</p>
      <div class="stack gx-pick-list">${evs.length ? evs.slice(0, 80).map((e, i) => html`<button type="button" class="btn gx-pick-ev" data-act="gx-plink-set" data-v="${i}"><span class="mono">${fmtEvWhen(e)}</span> ${e.title}${e.source ? html` <span class="muted">(${e.source})</span>` : ""}</button>`) : html`<p class="muted">${IT("noEvents", "No upcoming events. Subscribe to a calendar in Settings → Calendar first.")}</p>`}</div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${IT("cancel", "Cancel")}</button></div></div>`));
  };
  ACT["gx-plink-set"] = el => {
    const p = S.projects[String(S.route).slice(8)]; const e = (W.pickEvents || [])[+el.dataset.v]; if (!p || !e) return;
    p.calLink = { uid: evIdentity(e), title: e.title, start: e.start, end: e.end || null, source: e.source || "", linkedAt: Date.now() }; saveProject(p); closeModal();
    toast(IT("linked", "Linked “{title}” to the project.", { title: String(e.title).slice(0, 40) }));
  };
  ACT["gx-plink-clear"] = () => { const p = S.projects[String(S.route).slice(8)]; if (!p) return; delete p.calLink; saveProject(p); scheduleRender(); };

  addStyle(`
.gx-pick-list{max-height:60vh;overflow:auto}
.gx-pick-ev{justify-content:flex-start;text-align:left;white-space:normal}
`);
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/integrations/accounts.js until 2026-12).
addStyle(`
  .gx-feed{flex-direction:column;align-items:stretch}
  .gx-cat{display:inline-flex;gap:6px;align-items:center}
  .gx-color{width:34px;height:26px;padding:0;border:1px solid var(--line);border-radius:6px;background:var(--surface)}
`);
