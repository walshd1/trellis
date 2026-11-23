/* Flush pending writes before the page goes away (window.flushPendingWrites; FDX: merged test hook; prefix fd). */
"use strict";
(() => {
  const FD = LXP("fd.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.FDX = { flushes: [], recorded: 0 }; // test hooks
  const refreshSettingsPage = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "fd-del": "general", "fd-dates": "general", "fd-proj": "general", "fd-play": "time" });
  const sw = (k, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="fd-set" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub muted" style="font-size:12px">${esc(sub)}</div>` : ""}</span></label>`;
  ACT["fd-set"] = el => { S.settings[el.dataset.k] = el.checked; saveSettings(); scheduleRender(); };
  ACT["fd-set-sel"] = el => { const k = el.dataset.k; S.settings[k] = el.dataset.num ? +el.value : el.value; saveSettings(); scheduleRender(); };

  /* ======================================================================
     1. Flush pending writes before the page goes away
     ====================================================================== */
  function flushPending(reason) {
    W.flushes.push(reason || "manual");
    try { if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { clearTimeout(debTimers[id]); delete debTimers[id]; const t = S.tasks[id]; if (t) saveTask(t); }); } catch (e) {}
    try { if (typeof store !== "undefined" && store && typeof store.flush === "function") store.flush(); } catch (e) {}
  }
  window.flushPendingWrites = flushPending;
  window.addEventListener("pagehide", () => flushPending("pagehide"));
  window.addEventListener("beforeunload", () => flushPending("beforeunload"));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPending("hidden"); });
  W._h = { $1, $all, sw }; // shared with the other fd files
})();
