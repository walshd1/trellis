/* Show or hide one subscribed calendar in Today and Upcoming (W9D; prefix w9d). */
"use strict";
(() => {
  if (!window.W9D) return;
  const IT = LXP("w9d.");

  /* ======================================================================
     3. SHOW OR HIDE ONE SUBSCRIBED CALENDAR IN TODAY AND UPCOMING (Things 68)
        settings.w9dCalHide {feedId: true} (synced). The calendar stays subscribed and keeps showing in Calendar,
        the Planner and free-time counts; only the Today and Upcoming lists leave its events out.
     ====================================================================== */
  const calHide = () => S.settings.w9dCalHide || {};
  let inLists = 0;
  if (typeof listCalEvents === "function") {
    const lc0 = listCalEvents;
    listCalEvents = function () { // eslint-disable-line no-global-assign
      const r = lc0.apply(this, arguments);
      if (!inLists || !Array.isArray(r)) return r;
      const h = calHide(); return Object.keys(h).length ? r.filter(e => !(e && e.feedId && h[e.feedId])) : r;
    };
  }
  ["calEventsTodayHTML", "calEventsDayHTML"].forEach(name => {
    if (typeof window[name] !== "function") return;
    const f0 = window[name];
    const f = function () { inLists++; try { return f0.apply(this, arguments); } finally { inLists--; } };
    Object.defineProperty(f, "cache", { get: () => f0.cache, set: v => { f0.cache = v; }, configurable: true });
    window[name] = f;
  });
  const vxSec = SETTINGS_SECTIONS.find(x => x && x.id === "vx-ics");
  if (vxSec) {
    const h0 = vxSec.html;
    vxSec.html = function () {
      const html = h0.apply(this, arguments); const fs = S.settings.vxIcs || []; let i = 0; const h = calHide();
      return html.replace(/<div class="vx-feed"><b>([\s\S]*?)<\/b>/g, (m, name) => {
        const f = fs[i++]; if (!f) return m;
        return `<div class="vx-feed" data-w9d-feed="${esc(f.id)}"><b>${name}</b><label class="switch w9d-calshow"><input type="checkbox" data-act-change="w9d-cal-show" data-v="${esc(f.id)}" ${h[f.id] ? "" : "checked"}><span>${esc(IT("calShow", "Show in Today and Upcoming"))}</span></label>`;
      });
    };
  }
  ACT["w9d-cal-show"] = el => {
    const h = Object.assign({}, calHide()); if (el.checked) delete h[el.dataset.v]; else h[el.dataset.v] = true;
    S.settings.w9dCalHide = h; if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null; saveSettings();
  };

  addStyle(`.w9d-calshow{font-size:12px;margin-left:auto}`);
})();
