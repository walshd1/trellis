/* Fixture for app/test/html-tag.smoke.js (HT-47): js/calendar/external-calendars-ui.js exactly as it was before its markup
 * moved to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and
 * requires the same markup. Never loaded by the app. The original header follows. */
/* External calendars, the on-demand UI (prefix gx): Settings → External calendars (feed colours, categories, Show in Areas)
 * and the project ↔ calendar event link picker.
 * Loads lazily (lazy, loaded by js/calendar/calendar.js Lazy.group("calendar")), not at start-up: when the browser is idle, the
 *   first time the "gx-feeds" Settings section is drawn (its Lazy.settings stub and its place among the sections stay in
 *   js/sync/auto-sync.js) or on one of its ACT names (Lazy.act stubs in js/calendar/external-calendars.js, which keeps the
 *   event filter, the toggle bar, the linked-event card and event → task, and shares its helpers as GXUI._h.xcal).
 * ACT handlers: gx-feed-color, gx-feed-auto, gx-cat-color, gx-cat-show, gx-feed-area, gx-plink-pick, gx-plink-set,
 *   gx-plink-clear. Gives GXUI._h.feedsHTML. Settings written: gxFeeds (not in SYNC_KEYS). Stored: trellis-gx-hidden-cal-v1.
 * Tests: integrations-extra.smoke.js, wave9-data.smoke.js.
 */
"use strict";
(function () {
  if (!window.GXUI || !GXUI._h || !GXUI._h.xcal) return;
  const W = GXUI;
  const { IT, areas, refresh } = W._h;
  const { feedsList, feedCfg, hidden, setHidden, upcomingEvents, evIdentity, fmtEvWhen } = W._h.xcal;
  const calendarsShown = () => W.calendarsShown();
  const feedCfgW = (id, patch) => { const all = Object.assign({}, feedCfg()); all[id] = Object.assign({}, all[id] || {}, patch); setSetting("gxFeeds", all); };
  /** Settings → calendar feeds: per feed its colour, auto-refresh, area and project link, and its categories to show or hide with their colours. */
  function feedsHTML() {
    const fl = feedsList(); if (!fl.length) return `<p class="muted gx-note">${esc(IT("feedsNone", "Subscribe to a calendar (iCal URL) or show Google Calendar first; then choose its colour, its categories and the areas it shows in here."))}</p>`;
    const cfg = feedCfg(); const cals = calendarsShown(); const hid = hidden();
    return `<p class="muted gx-note">${esc(IT("feedsSub", "Show in Areas: with an Area filter on, a calendar shows only in the areas you pick (none = all areas); hidden events still count as busy time. A feed whose events carry up to eight CATEGORIES is split into one calendar per category, each with its own colour and switch. Feed colours (COLOR, Apple calendar colour) are used unless you pick one."))}</p>` + fl.map(f => {
      const c = cfg[f.id] || {}; const mine = cals.filter(x => x.feed === f.id); const split = mine.some(x => x.key !== f.id);
      return `<div class="gx-feed" data-gx-feed="${esc(f.id)}"><div class="hstack"><b>${esc(f.name)}</b>${!split ? `<input type="color" class="gx-color" aria-label="${esc(IT("feedColor", "Colour of {name}", { name: f.name }))}" data-act-change="gx-feed-color" data-v="${esc(f.id)}" value="${esc(c.color || (mine[0] && mine[0].color) || "#3B7DD8")}">${c.color ? `<button type="button" class="btn sm" data-act="gx-feed-auto" data-v="${esc(f.id)}">${esc(IT("auto", "Auto"))}</button>` : ""}` : ""}</div>
        ${split ? `<div class="gx-cats">${mine.map(x => { const cat = x.key.split("::")[1]; return `<span class="gx-cat"><label class="switch"><input type="checkbox" data-act-change="gx-cat-show" data-v="${esc(x.key)}" ${hid[x.key] ? "" : "checked"}><span>${esc(cat)}</span></label><input type="color" class="gx-color" aria-label="${esc(IT("feedColor", "Colour of {name}", { name: cat }))}" data-act-change="gx-cat-color" data-v="${esc(x.key)}" value="${esc(x.color)}"></span>`; }).join("")}</div>` : ""}
        <div class="gx-areas" role="group" aria-label="${esc(IT("showInAreas", "Show in Areas"))}"><span class="lbl">${esc(IT("showInAreas", "Show in Areas"))}</span>${areas().length ? areas().map(a => `<label class="switch"><input type="checkbox" data-act-change="gx-feed-area" data-v="${esc(f.id)}" data-area="${esc(a.id)}" ${(c.areas || []).includes(a.id) ? "checked" : ""}><span>${esc(a.name)}</span></label>`).join("") : `<span class="muted">${esc(IT("noAreas", "No areas yet"))}</span>`}<span class="muted">${esc((c.areas || []).filter(x => areas().some(a => a.id === x)).length ? "" : IT("allAreas", "All areas"))}</span></div></div>`;
    }).join("");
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
    openModal(`<div class="modal gx-pick"><h2>${esc(IT("linkEvent", "Link calendar event"))}</h2><p class="sub">${esc(IT("linkSub", "Pick an event in the next 90 days as this project's next scheduled commitment. Nothing is created: the calendar keeps the event."))}</p>
      <div class="stack gx-pick-list">${evs.length ? evs.slice(0, 80).map((e, i) => `<button type="button" class="btn gx-pick-ev" data-act="gx-plink-set" data-v="${i}"><span class="mono">${esc(fmtEvWhen(e))}</span> ${esc(e.title)}${e.source ? ` <span class="muted">(${esc(e.source)})</span>` : ""}</button>`).join("") : `<p class="muted">${esc(IT("noEvents", "No upcoming events. Subscribe to a calendar in Settings → Calendar first."))}</p>`}</div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div></div>`);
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
