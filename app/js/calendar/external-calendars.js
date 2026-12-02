/* External calendars: the event filter every calendar view needs (prefix gx): feed colours, hidden calendars, Show in Areas,
 * colouring of event chips, the calendar toggle bar, the project's linked-event card and event → task.
 * Loads at start-up (an index.html script). The on-demand UI is js/calendar/external-calendars-ui.js (Lazy group "calendar"):
 *   the Settings feeds section (gx-feeds, a Lazy.settings stub in js/sync/auto-sync.js) and the project-link picker; its ACT
 *   names are Lazy.act stubs here. Event → task stays here: window.eventToTask is public API and its result is read at once.
 * ACT handlers: gx-cal-toggle (+ Lazy.act stubs gx-feed-color, gx-feed-auto, gx-cat-color, gx-cat-show, gx-feed-area,
 *   gx-plink-pick, gx-plink-set, gx-plink-clear). Registers: AFTER ×3, Hooks: event:toTask, Pipes: cal:events, px:events,
 *   Layers: act:ev-task. Shares GXUI._h.xcal (feed and event helpers) with the lazy file. Stored: trellis-gx-hidden-cal-v1.
 * Tests: integrations-extra.smoke.js, wave9-data.smoke.js, r10-views.smoke.js.
 */
"use strict";
(function () {
  if (!window.GXUI) return;
  const W = GXUI;
  const { IT, areas } = W._h;
  /* ---------------- External calendars: categories, colours, Show in Areas (Mindwtr 199 / 200) ---------------- */
  const HID_KEY = "trellis-gx-hidden-cal-v1";
  const hidden = () => { try { return SafeJSON.or(localStorage.getItem(HID_KEY), {}) || {}; } catch (e) { return {}; } };
  const setHidden = h => { try { localStorage.setItem(HID_KEY, JSON.stringify(h)); } catch (e) {} };
  const feedCfg = () => S.settings.gxFeeds || {};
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

  /* ---------------- Project ↔ calendar event link (Mindwtr 128) ---------------- */
  /** Calendar events from now to 90 days ahead (read-only overlays, through listCalEvents), soonest first. */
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
  // Shared with js/calendar/external-calendars-ui.js (the Settings feeds section and the project-link picker; Lazy group "calendar").
  W._h.xcal = { feedsList, feedCfg, hidden, setHidden, upcomingEvents, evIdentity, fmtEvWhen };
  Lazy.act("calendar", "gx-feed-color", "gx-feed-auto", "gx-cat-color", "gx-cat-show", "gx-feed-area", "gx-plink-pick", "gx-plink-set", "gx-plink-clear");

  addStyle(`
.gx-plink{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;padding:8px 12px;font-size:13px}
.gx-plink-empty{padding:0}
.gx-cals{margin:6px 0}
.gx-calchip:not(.on){opacity:.55;text-decoration:line-through}
.gx-col{border-left:3px solid var(--gx-ev)!important}
.gc-block.gx-col{background:color-mix(in srgb,var(--gx-ev) 18%,var(--surface))!important}
`);
})();
