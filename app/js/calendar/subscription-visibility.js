/* Show or hide one subscribed calendar in Today and Upcoming (W9D; prefix w9d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w9d-cal-show. Registers: Pipes: cal:events, Layers: settings:vx-ics.html. Settings written:
 *   w9dCalHide (not in SYNC_KEYS).
 * Tests: wave9-data.smoke.js.
 */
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
  // opts.lists: the Today / Upcoming lists
  Pipes.add("cal:events", (r, lo, hi, opts) => {
    if (!(opts && opts.lists) || !Array.isArray(r)) return r;
    const h = calHide(); return Object.keys(h).length ? r.filter(e => !(e && e.feedId && h[e.feedId])) : r;
  });
  const vxSec = SETTINGS_SECTIONS.find(x => x && x.id === "vx-ics");
  if (vxSec) Layers.add("settings:vx-ics.html", (args, inner) => {
      const html = inner(args); const fs = S.settings.vxIcs || []; let i = 0; const h = calHide();
      return html.replace(/<div class="vx-feed"><b>([\s\S]*?)<\/b>/g, (m, name) => {
        const f = fs[i++]; if (!f) return m;
        return `<div class="vx-feed" data-w9d-feed="${esc(f.id)}"><b>${name}</b><label class="switch w9d-calshow"><input type="checkbox" data-act-change="w9d-cal-show" data-v="${esc(f.id)}" ${h[f.id] ? "" : "checked"}><span>${esc(IT("calShow", "Show in Today and Upcoming"))}</span></label>`;
      });
  });
  ACT["w9d-cal-show"] = el => {
    const h = Object.assign({}, calHide()); if (el.checked) delete h[el.dataset.v]; else h[el.dataset.v] = true;
    S.settings.w9dCalHide = h; if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null; saveSettings();
  };

  addStyle(`.w9d-calshow{font-size:12px;margin-left:auto}`);
})();
