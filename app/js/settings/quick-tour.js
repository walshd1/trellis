/* Quick tour (prefix w7u / w9u; on the W7U hook of js/tasks/task-names-in-views.js): a spotlight walk through the main screen,
 * opened from Help (?), the command palette or on first run with an empty library (once per device, localStorage), plus the
 * time tracking and Planner steps (window.tourExtraSteps). Loads at start-up (index.html). Exposes W7U.startTour / endTour /
 * maybeAutoTour and window.startQuickTour. ACT: w7u-tour. Registers: HELP_SECTIONS, PALETTE_PROVIDERS, keydown (capture),
 * resize and scroll listeners. Tests: test/wave7-ui.smoke.js, test/wave9-ui.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = W7U;
  const lsGet = lsGetJSON, lsSet = lsSetJSON; // js/core/core.js shared helpers
  /** Whether an element is in the page, has a size, lies at least partly inside the viewport and is not hidden by CSS. */
  const visible = el => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none"; };

  /* ======================================================================
     5. QUICK TOUR (Super Productivity SP-X04)
     ====================================================================== */
  const TOUR_KEY = "trellis-w7u-tour-v1";
  const narrow = () => innerWidth < 760;
  const firstVisible = sels => { for (const s of sels) { const el = typeof s === "function" ? s() : $1(s); if (el && visible(el)) return el; } return null; };
  const TOUR = () => [
    { id: "capture", title: IT("tCapT", "Capture"), text: IT("tCap", "Type a task here and press Enter. Quick add understands dates, #tags, @contexts and !priority as you type."), target: () => firstVisible(["#qaForm", "#qa", '[data-act="mp-add"]', ".magic-plus", "#tabbar"]) },
    { id: "lists", title: IT("tListsT", "Lists"), text: IT("tLists", "Inbox, Today, Upcoming and your other lists. Everything you capture lands in the Inbox until you sort it."), target: () => firstVisible(['#side .nav [data-route="inbox"]', '#side [data-route="inbox"]', "#tabbar", "#side"]) },
    { id: "sidebar", title: IT("tSideT", "Sidebar"), text: IT("tSide", "Projects, areas, tags and saved filters live in the sidebar. Drag projects to reorder them."), target: () => firstVisible(narrow() ? ['.menu-btn', '#tabbar [data-act="menu"]', "#side"] : ["#side", ".menu-btn", '#tabbar [data-act="menu"]']) },
    { id: "details", title: IT("tDetT", "Task details"), text: IT("tDet", "Click a task to open its details: dates, checklist, notes, reminders and repeats."), target: () => firstVisible(["#viewBody .row[data-id]", "#viewBody .list", "#viewBody"]) },
    { id: "search", title: IT("tSearchT", "Search"), text: IT("tSearch", "Search titles and notes, or type a filter such as due:today. Press / to jump here."), target: () => firstVisible(["#search", ".search-btn"]) },
    { id: "settings", title: IT("tSetT", "Settings"), text: IT("tSet", "Language, theme, keyboard shortcuts, sync and backups."), target: () => firstVisible([".top-settings", '#side [data-route="settings"]', '#tabbar [data-act="menu"]']), more: true },
    { id: "help", title: IT("tHelpT", "Help"), text: IT("tHelp", "Keyboard shortcuts and this tour are under Help (?). Open it any time to see the tour again."), target: () => firstVisible(['.top [data-act="help"]', '[data-act="help"]', '#tabbar [data-act="menu"]']), more: true },
  ].reduce((out, st, i, all) => { out.push(st); (typeof window.tourExtraSteps === "function" ? window.tourExtraSteps(firstVisible, narrow) : []).filter(x => x.after === st.id).forEach(x => out.push(x)); return out; }, []); // wave 9 adds time tracking and Planner after "details" (js/settings/quick-tour.js)
  W.TOUR = TOUR;
  const TS = { on: false, i: 0, back: null };
  /** Position the spotlight around the current step's target (scrolled into view) and place the card next to it inside
   * the viewport; without a target the card is centred. */
  function tourPlace() {
    const box = $1("#w7u-tour"); if (!box) return; const steps = TOUR(); const st = steps[TS.i]; if (!st) return;
    const target = st.target(); const spot = $1("#w7u-tour-spot"), card = $1("#w7u-tour-card");
    const M = 16, vw = document.documentElement.clientWidth, vh = innerHeight;
    if (target) {
      try { target.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (e) {}
      const r = target.getBoundingClientRect(); const pad = 4;
      const x = Math.max(2, r.left - pad), y = Math.max(2, r.top - pad), w = Math.min(vw - 4, r.right + pad) - x, h = Math.min(vh - 4, r.bottom + pad) - y;
      Object.assign(spot.style, { display: "block", left: x + "px", top: y + "px", width: Math.max(0, w) + "px", height: Math.max(0, h) + "px" });
      box.classList.remove("w7u-tour-center");
      const cw = Math.min(340, vw - 2 * M); card.style.width = cw + "px"; const ch = card.offsetHeight || 180;
      let top = r.bottom + 12; if (top + ch > vh - M) top = r.top - ch - 12; if (top < M) top = Math.max(M, Math.min(vh - ch - M, r.top + 12));
      const rtl = document.documentElement.dir === "rtl";
      let left = rtl ? r.right - cw : r.left; left = Math.max(M, Math.min(vw - cw - M, left));
      Object.assign(card.style, { left: left + "px", top: top + "px" });
      box.dataset.target = st.id;
    } else {
      spot.style.display = "none"; box.classList.add("w7u-tour-center"); const cw = Math.min(340, vw - 2 * M); card.style.width = cw + "px";
      Object.assign(card.style, { left: Math.round((vw - cw) / 2) + "px", top: Math.max(M, Math.round((vh - (card.offsetHeight || 180)) / 2)) + "px" });
      box.dataset.target = "";
    }
  }
  /** Draw the current tour step's card (step n of count, title, text, Skip / Back / Next or Done) and focus Next. */
  function tourRender() {
    const steps = TOUR(); const st = steps[TS.i]; const card = $1("#w7u-tour-card"); if (!card || !st) return;
    const last = TS.i === steps.length - 1;
    card.innerHTML = `<p class="w7u-tour-n muted">${esc(IT("tStep", "Step {n} of {count}", { n: TS.i + 1, count: steps.length }))}</p><h2 id="w7u-tour-h">${esc(st.title)}</h2><p id="w7u-tour-p">${esc(st.text)}${st.more && (st.target() || {}).closest && st.target().closest("#tabbar") ? " " + esc(IT("tPhoneMore", "On a small screen, open More to find it.")) : ""}</p>
      <div class="w7u-tour-btns"><button type="button" class="btn sm w7u-tour-skip" data-act="w7u-tour" data-v="skip">${esc(last ? IT("tClose", "Close") : IT("tSkip", "Skip tour"))}</button><span class="w7u-tour-sp"></span>${TS.i ? `<button type="button" class="btn sm" data-act="w7u-tour" data-v="back">${esc(IT("tBack", "Back"))}</button>` : ""}<button type="button" class="btn sm primary w7u-tour-next" data-act="w7u-tour" data-v="next">${esc(last ? IT("tDone", "Done") : IT("tNext", "Next"))}</button></div>`;
    tourPlace();
    const nb = $1("#w7u-tour-card .w7u-tour-next"); if (nb) nb.focus();
  }
  /** Start the quick tour from step one (from: where it was opened): closes a modal and the phone sidebar, remembers
   * the focused element, adds the overlay and marks the tour as seen in localStorage. */
  function startTour(from) {
    if (TS.on) endTour(false);
    if (typeof closeModal === "function" && $1("#modalWrap") && !$1("#modalWrap").hidden) closeModal();
    if (typeof S !== "undefined" && S.ui) { const mw = $1("#side"); if (mw && document.body.classList.contains("side-open")) document.body.classList.remove("side-open"); }
    TS.on = true; TS.i = 0; TS.back = document.activeElement && document.activeElement !== document.body ? document.activeElement : null; TS.from = from || "help";
    const d = document.createElement("div"); d.id = "w7u-tour"; d.className = "w7u-tour";
    d.innerHTML = `<div class="w7u-tour-back" data-act="w7u-tour" data-v="noop"></div><div id="w7u-tour-spot" class="w7u-tour-spot" aria-hidden="true"></div><div id="w7u-tour-card" class="w7u-tour-card" role="dialog" aria-modal="true" aria-labelledby="w7u-tour-h" aria-describedby="w7u-tour-p"></div>`;
    document.body.appendChild(d); tourRender();
    lsSet(TOUR_KEY, { seen: Date.now() });
  }
  /** Remove the tour overlay; with restore, give focus back to the element that had it before (or the Help button). */
  function endTour(restore = true) {
    const d = $1("#w7u-tour"); if (d) d.remove(); const was = TS.on; TS.on = false;
    if (was && restore) { const b = TS.back; if (b && b.isConnected && b.focus) b.focus(); else { const h = $1('.top [data-act="help"]'); if (h) h.focus(); } }
  }
  W.startTour = startTour; W.endTour = endTour; window.startQuickTour = startTour;
  ACT["w7u-tour"] = (el, e, c) => {
    const v = c.v; const n = TOUR().length;
    if (v === "noop") return;
    if (v === "start") { if (typeof closeModal === "function") closeModal(); setTimeout(() => startTour("help"), 0); return; }
    if (v === "skip") return endTour();
    if (v === "back") { TS.i = Math.max(0, TS.i - 1); return tourRender(); }
    if (v === "next") { if (TS.i >= n - 1) return endTour(); TS.i++; return tourRender(); }
  };
  window.addEventListener("keydown", e => {
    if (!TS.on) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); endTour(); return; }
    if (e.key === "Tab") { // keep focus inside the tour card
      const f = $all("#w7u-tour-card button:not([disabled])"); if (!f.length) return; const i = f.indexOf(document.activeElement);
      e.preventDefault(); e.stopImmediatePropagation(); (f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length] || f[0]).focus(); return;
    }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const fwd = (e.key === "ArrowRight") !== (document.documentElement.dir === "rtl"); e.preventDefault(); e.stopImmediatePropagation(); ACT["w7u-tour"](null, e, { v: fwd ? "next" : "back" }); return; }
    if (!e.target || !e.target.closest || !e.target.closest("#w7u-tour")) { e.stopImmediatePropagation(); if (e.key !== "Enter" && e.key !== " ") e.preventDefault(); }
  }, true);
  window.addEventListener("resize", () => { if (TS.on) tourPlace(); });
  document.addEventListener("scroll", () => { if (TS.on) tourPlace(); }, true);
  // Help (?) gets a "Quick tour" button; the command palette a "Quick tour" command.
  HELP_SECTIONS.push(() => {
    try {
      const m = $1("#modalWrap .modal") || $1("#modalWrap"); if (m && !m.querySelector(".w7u-tourbtn")) {
        const h2 = m.querySelector("h2"); const html = `<div class="w7u-tourbtn"><button type="button" class="btn sm" data-act="w7u-tour" data-v="start">${esc(IT("tOpen", "Quick tour"))}</button><span class="muted w7u-small">${esc(IT("tOpenSub", "A short walk through capture, lists, the sidebar, details, search and settings."))}</span></div>`;
        if (h2) h2.insertAdjacentHTML("afterend", html); else m.insertAdjacentHTML("afterbegin", html);
      }
    } catch (e) { console.error(e); }
  });
  PALETTE_PROVIDERS.push(() => [{ group: "Help", label: () => IT("tOpen", "Quick tour"), hint: () => IT("tPalHint", "Getting started"), run: () => setTimeout(() => startTour("palette"), 0) }]);
  // First run: an empty library on a device that has not seen the tour (not under automation unless asked).
  function maybeAutoTour() {
    try {
      if (TS.on || lsGet(TOUR_KEY, null)) return; if (navigator.webdriver && !window.W7U_TOUR_AUTO) return;
      if (S.settings && S.settings.tourOff) return;
      const any = Object.values(S.tasks || {}).some(t => !t.deletedAt) || Object.values(S.projects || {}).some(p => !p.deletedAt); if (any) return;
      if ($1("#modalWrap") && !$1("#modalWrap").hidden) return;
      startTour("first-run");
    } catch (e) {}
  }
  W.maybeAutoTour = maybeAutoTour;
  (function waitReady(n) { if (typeof S !== "undefined" && S.ready) setTimeout(maybeAutoTour, 700); else if (n < 200) setTimeout(() => waitReady(n + 1), 100); })(0);

  addStyle(`
  .w7u-tour{position:fixed;inset:0;z-index:1000}
  .w7u-tour-back{position:absolute;inset:0;background:transparent}
  .w7u-tour.w7u-tour-center .w7u-tour-back{background:rgba(0,0,0,.45)}
  .w7u-tour-spot{position:fixed;border-radius:10px;box-shadow:0 0 0 2px var(--accent),0 0 0 9999px rgba(0,0,0,.45);pointer-events:none;transition:all .18s ease}
  .w7u-tour-card{position:fixed;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow);padding:14px 16px;max-width:calc(100vw - 32px);box-sizing:border-box}
  .w7u-tour-card h2{margin:2px 0 6px;font-size:17px;font-family:var(--f-display)} .w7u-tour-card p{margin:0 0 10px;overflow-wrap:anywhere}
  .w7u-tour-n{font-size:12px}
  .w7u-tour-btns{display:flex;gap:6px;align-items:center;flex-wrap:wrap} .w7u-tour-sp{flex:1}
  @media (prefers-reduced-motion: reduce){.w7u-tour-spot{transition:none}}
  .w7u-tourbtn{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px}
  `);
})();
(() => {
  const IT = LXP("w9u.");
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     8. QUICK TOUR: TIME TRACKING AND PLANNER STEPS (Super Productivity SP-X04)
     ====================================================================== */
  // the tour above; these two steps go in after "Task details".
  window.tourExtraSteps = (firstVisible, narrow) => [
    { after: "details", id: "tracking", title: IT("tTrackT", "Time tracking"), text: IT("tTrack", "Press the play button on a task to track time on it. The bar at the top shows what is running; press Y to pause or resume. Pomodoro and break reminders are in Settings."),
      target: () => firstVisible(["#viewBody .row[data-id] .sp-play", ".sp-cur", "#viewBody .row[data-id]", "#viewBody .list", "#viewBody"]) },
    { after: "details", id: "planner", title: IT("tPlanT", "Planner"), text: IT("tPlan", "Planner, under Extras in the sidebar, lays out the coming days side by side. Drag a task onto a day to plan it; Today and Upcoming follow your plan."),
      target: () => {
        if (narrow()) return firstVisible(['#tabbar [data-route="planner"]', '#tabbar [data-act="menu"]', ".menu-btn"]);
        // The entry (or the folded Extras group) may sit below the sidebar's fold: scroll it into view first.
        const cand = ['#side .nav[data-route="planner"]', '#side [data-nav-group="extras"] .nav-fold']; for (const c of cand) { const el = $1(c); if (el && el.getClientRects().length && el.offsetParent) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} break; } }
        return firstVisible(cand.concat(['#side [data-nav-group="extras"]', '#tabbar [data-act="menu"]', ".menu-btn"]));
      }, more: true },
  ];
})();
