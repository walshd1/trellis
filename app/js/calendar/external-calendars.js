/* External calendars: categories, colours, areas, project link, event → task (prefix gx).
 * Loads at start-up (an index.html script).
 * ACT handlers: gx-cal-toggle, gx-feed-color, gx-feed-auto, gx-cat-color, gx-cat-show, gx-feed-area, gx-plink-pick,
 *   gx-plink-set, gx-plink-clear. Registers: AFTER ×3, Hooks: event:toTask, Pipes: cal:events, px:events, Layers:
 *   act:ev-task. Settings written: gxFeeds (not in SYNC_KEYS). Stored: trellis-gx-hidden-cal-v1.
 * Tests: integrations-extra.smoke.js, wave9-data.smoke.js.
 */
"use strict";
(function () {
  if (!window.GXUI) return;
  const W = GXUI;
  const { IT, areas, refresh } = W._h;
  /* ---------------- External calendars: categories, colours, Show in Areas (Mindwtr 199 / 200) ---------------- */
  const HID_KEY = "trellis-gx-hidden-cal-v1";
  const hidden = () => { try { return SafeJSON.or(localStorage.getItem(HID_KEY), {}) || {}; } catch (e) { return {}; } };
  const setHidden = h => { try { localStorage.setItem(HID_KEY, JSON.stringify(h)); } catch (e) {} };
  const feedCfg = () => S.settings.gxFeeds || {};
  const feedCfgW = (id, patch) => { const all = Object.assign({}, feedCfg()); all[id] = Object.assign({}, all[id] || {}, patch); S.settings.gxFeeds = all; saveSettings(); };
  /** The feed an event comes from: its feedId, "gcal" for Google Calendar events, else "src:<source>". */
  const feedIdOf = e => e.feedId || (/Google Calendar/.test(e.source || "") || (typeof PX !== "undefined" && PX.gcal && (PX.gcal.events || []).includes(e)) ? "gcal" : null) || (e.source ? "src:" + e.source : null);
  /** Feeds known to the page: ICS subscriptions (js/calendar/subscriptions.js) + the Google Calendar overlay. */
  function feedsList() {
    const out = (S.settings.vxIcs || []).map(f => ({ id: f.id, name: f.name || IT("calendar", "Calendar") }));
    if (S.settings.gcalOverlay) out.push({ id: "gcal", name: "Google Calendar" });
    return out;
  }
  const splitCache = new WeakMap(); // event list → {feedId: split?}
  /** Whether a feed's events in this list split into category calendars (GX.feeds.calendarsOf), cached per list. Round 10
   *  (Mindwtr 200): a cache shared across lists let a range holding only an uncategorised repeat decide for every range, so
   *  hiding a category did nothing until it expired. */
  function splitOf(feedId, list) {
    if (!Array.isArray(list)) return false;
    let m = splitCache.get(list); if (!m) { m = {}; splitCache.set(list, m); }
    if (!(feedId in m)) m[feedId] = GX.feeds.calendarsOf(list.filter(e => feedIdOf(e) === feedId)).length > 0;
    return m[feedId];
  }
  /** Decorate and filter events: colour, calendar key; hide per-device hidden calendars; apply Show in Areas (not for capacity). */
  function filterEvents(list) {
    if (!Array.isArray(list) || !list.length) return list;
    const cfg = feedCfg(); const hid = hidden(); const af = S.ui.areaFilter || {};
    const sel = Object.keys(af).filter(k => af[k] === "in"), exc = Object.keys(af).filter(k => af[k] === "out");
    const live = areas().map(a => a.id);
    const out = [];
    for (const e of list) {
      const fid = feedIdOf(e); if (!fid) { out.push(e); continue; }
      const split = splitOf(fid, list); const key = GX.feeds.keyOf(fid, e, split);
      if (hid[fid] || hid[key]) continue;
      if (!W.hiddenAreaCap && !calCapDepth && (sel.length || exc.length) && !GX.feeds.inAreas((cfg[fid] || {}).areas, live, sel, exc)) continue;
      out.push(Object.assign({}, e, { calKey: key, color: GX.feeds.colorOf(cfg, fid, e, split), calName: split && e.categories && e.categories[0] ? e.categories[0] : e.source }));
    }
    return out;
  }
  W.filterEvents = filterEvents;
  Pipes.add("cal:events", list => filterEvents(list));
  Pipes.add("px:events", list => filterEvents(list));
  // Area choices never change free-time / capacity (calCapDepth > 0): events hidden by the Area filter still block time.
  // Paint rendered event chips with their calendar colour (matched on title + calendar name in their label).
  AFTER.push(() => {
    const root = document.getElementById("viewBody"); if (!root) return;
    const els = root.querySelectorAll(".gc-chip,.gc-row,.gc-block,.ev-row,.vx-ev"); if (!els.length) return;
    let evs = []; try { const T0 = typeof today === "function" ? today() : GX.addDays(new Date().toISOString().slice(0, 10), 0); const d0 = typeof calDay === "function" && /^calendar/.test(S.route || "") ? calDay() : T0; evs = typeof listCalEvents === "function" ? listCalEvents(GX.addDays(d0, -40), GX.addDays(d0, 70)) : []; } catch (e) { evs = []; }
    if (!evs.some(e => e.color)) return;
    els.forEach(el => {
      const lab = el.getAttribute("title") || el.getAttribute("aria-label") || "";
      const e = evs.find(x => x.color && lab.includes(x.title) && (!x.source || lab.includes(x.source)));
      if (e) { el.style.setProperty("--gx-ev", e.color); el.classList.add("gx-col"); el.dataset.gxCal = e.calKey || ""; }
    });
  });
  // Calendar view: one toggle chip per calendar (per device), like Mindwtr's calendar list.
  AFTER.push(meta => {
    if (!meta || meta.kind !== "calendar") return;
    const root = document.querySelector("#viewBody .tcal"); const bar = root && root.querySelector(".tc-bar"); if (!bar || root.querySelector(".gx-cals")) return;
    const cals = calendarsShown(); if (cals.length < 2) return;
    const hid = hidden();
    bar.insertAdjacentHTML("afterend", `<div class="gx-cals filters" role="group" aria-label="${esc(IT("calendars", "Calendars"))}">${cals.map(c => `<button type="button" class="chip btnchip gx-calchip ${hid[c.key] ? "" : "on"}" data-act="gx-cal-toggle" data-v="${esc(c.key)}" aria-pressed="${!hid[c.key]}" style="--gx-ev:${esc(c.color)}"><span class="dot" style="background:${esc(c.color)}"></span>${esc(c.name)}</button>`).join("")}</div>`);
  });
  /** Every calendar of every feed with its colour, area and whether it is shown (read with hidden calendars counted). */
  function calendarsShown() {
    const cfg = feedCfg(); const out = [];
    let raw = []; try { const d = typeof today === "function" ? today() : "2026-01-01"; W.hiddenAreaCap++; const h = hidden(); setHidden({}); try { raw = typeof listCalEvents === "function" ? listCalEvents(GX.addDays(d, -45), GX.addDays(d, 120)) : []; } finally { setHidden(h); W.hiddenAreaCap--; } } catch (e) { raw = []; }
    for (const f of feedsList()) {
      const evs = raw.filter(e => feedIdOf(e) === f.id); const cats = GX.feeds.calendarsOf(evs);
      if (cats.length) cats.forEach(c => out.push({ key: `${f.id}::${c.name}`, name: c.name, color: GX.feeds.colorOf(cfg, f.id, { categories: [c.name], catColor: c.color }, true), feed: f.id }));
      else out.push({ key: f.id, name: f.name, color: GX.feeds.colorOf(cfg, f.id, evs[0] || {}, false), feed: f.id });
    }
    return out;
  }
  W.calendarsShown = calendarsShown;
  ACT["gx-cal-toggle"] = el => { const h = hidden(); if (h[el.dataset.v]) delete h[el.dataset.v]; else h[el.dataset.v] = true; setHidden(h); if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null; scheduleRender(); };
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

  /* ---------------- Project ↔ calendar event link (Mindwtr 128) ---------------- */
  function upcomingEvents() {
    const d = typeof today === "function" ? today() : new Date().toISOString().slice(0, 10);
    let l = []; try { l = typeof listCalEvents === "function" ? listCalEvents(d, GX.addDays(d, 90)) : []; } catch (e) { l = []; }
    const nowS = typeof nowStr === "function" ? nowStr() : d;
    return l.filter(e => (e.end || e.start) >= nowS.slice(0, (e.end || e.start).length)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  }
  const evIdentity = e => String(e.id || e.title).replace(/@\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "");
  /** Current details of a project's linked event: follows the event's identity (UID) when it moves; else last-known. */
  function linkedNow(p) {
    const L = p.calLink; if (!L) return null;
    const evs = upcomingEvents().filter(e => evIdentity(e) === L.uid && (e.source || "") === (L.source || ""));
    const cur = evs[0];
    return cur ? { live: true, title: cur.title, start: cur.start, end: cur.end, source: cur.source || L.source } : { live: false, title: L.title, start: L.start, end: L.end, source: L.source };
  }
  W.linkedNow = linkedNow;
  /** An event's date (and time) as shown in the event → task dialog. */
  const fmtEvWhen = e => (String(e.start).length > 10 ? `${typeof fmtDate === "function" ? fmtDate(e.start.slice(0, 10)) : e.start.slice(0, 10)} ${typeof fmtTime === "function" ? fmtTime(e.start.slice(11, 16)) : e.start.slice(11, 16)}` : (typeof fmtDate === "function" ? fmtDate(e.start) : e.start));
  AFTER.push(meta => {
    if (!meta || meta.kind !== "project" || !/^project-/.test(S.route || "")) return;
    const p = S.projects[String(S.route).slice(8)]; const body = document.getElementById("viewBody"); if (!p || !body || body.querySelector(".gx-plink")) return;
    const cur = linkedNow(p);
    const html = cur
      ? `<div class="gx-plink card" role="note">${ic("cal")}<span><span class="lbl">${esc(IT("nextCommit", "Next scheduled commitment"))}</span> <b>${esc(cur.title)}</b> · ${esc(fmtEvWhen(cur))}${cur.source ? ` <span class="muted">(${esc(cur.source)})</span>` : ""}${cur.live ? "" : ` <span class="chip warnchip">${esc(IT("lastKnown", "Last known details"))}</span>`}</span><span style="flex:1"></span><button type="button" class="btn sm" data-act="gx-plink-pick">${esc(IT("replace", "Replace"))}</button><button type="button" class="btn sm" data-act="gx-plink-clear">${esc(IT("unlink", "Unlink"))}</button></div>`
      : `<div class="gx-plink gx-plink-empty"><button type="button" class="btn sm" data-act="gx-plink-pick">${ic("cal")}${esc(IT("linkEvent", "Link calendar event"))}</button></div>`;
    body.insertAdjacentHTML("afterbegin", html);
  });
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

  /* ---------------- Event → task copies the calendar's name (Mindwtr 198) ---------------- */
  if (typeof window.eventToTask === "function") {
    Hooks.on("event:toTask", ({ event: e, task: t }) => {
      const cal = e && (e.calName || e.source);
      if (t && cal && S.tasks[t.id] && !String(S.tasks[t.id].notes || "").includes(cal)) updateTask(t.id, { notes: [IT("fromCal", "Calendar: {name}", { name: cal }), S.tasks[t.id].notes || ""].filter(Boolean).join("\n\n") });
    });
    if (ACT["ev-task"]) Layers.add("act:ev-task", (args, inner) => {
      const [el, e, c] = args; const before = new Set(Object.keys(S.tasks)); inner([el, e, c]);
      const ev = (typeof MG !== "undefined" && MG.evs) ? MG.evs[+el.dataset.v] : null;
      const evs = ev ? [ev] : []; try { if (!ev && typeof calDay === "function" && typeof listCalEvents === "function") evs.push(...calEventsOn(calDay(), listCalEvents(calDay(), calDay()))); } catch (x) {}
      const id = Object.keys(S.tasks).find(k => !before.has(k)); const t = id && S.tasks[id];
      const src = evs.find(x => x && t && String(x.title || "").slice(0, 300) === t.title);
      const cal = src && (src.calName || src.source);
      if (t && cal && !String(t.notes || "").includes(cal)) { updateTask(t.id, { notes: [IT("fromCal", "Calendar: {name}", { name: cal }), t.notes || ""].filter(Boolean).join("\n\n"), location: t.location || src.location || "" }); if (S.openId === t.id && typeof renderDrawer === "function") renderDrawer(); }
    });
  }
  Object.assign(W._h, { feedsHTML });

  addStyle(`
.gx-plink{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;padding:8px 12px;font-size:13px}
.gx-plink-empty{padding:0}
.gx-pick-list{max-height:60vh;overflow:auto}
.gx-pick-ev{justify-content:flex-start;text-align:left;white-space:normal}
.gx-cals{margin:6px 0}
.gx-calchip:not(.on){opacity:.55;text-decoration:line-through}
.gx-col{border-left:3px solid var(--gx-ev)!important}
.gc-block.gx-col{background:color-mix(in srgb,var(--gx-ev) 18%,var(--surface))!important}
`);
})();
