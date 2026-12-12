/* Flush pending writes before the page goes away (window.flushPendingWrites; FDX: merged test hook; prefix fd).
 * Loaded by a classic script tag in index.html after core.js. On pagehide, beforeunload and when the page is hidden it
 * saves tasks with a pending debounced save and flushes the store. Also defines ACT fd-set / fd-set-sel (boolean and
 * select settings rows used by the other fd files, which reuse FDX._h) and maps the fd-* Settings sections to their
 * categories. Tests: test/fixes-data.smoke.js. */
"use strict";
(() => {
  const FD = LXP("fd.");
  /** @type {any} open namespace: other code adds members (window.FDX is any in app/types/globals.d.ts) */ const W = window.FDX = { flushes: [], recorded: 0 }; // test hooks
  const refreshSettingsPage = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "fd-del": "general", "fd-dates": "general", "fd-proj": "general", "fd-play": "time" });
  /** A settings switch row: a checkbox for boolean setting k (ACT fd-set) with its label and optional sub text. */
  const sw = (k, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="fd-set" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub muted" style="font-size:12px">${esc(sub)}</div>` : ""}</span></label>`;
  ACT["fd-set"] = el => { S.settings[el.dataset.k] = el.checked; saveSettings(); scheduleRender(); };
  ACT["fd-set-sel"] = el => { const k = el.dataset.k; S.settings[k] = el.dataset.num ? +el.value : el.value; saveSettings(); scheduleRender(); };

  /* ======================================================================
     1. Flush pending writes before the page goes away
     ====================================================================== */
  function flushPending(reason) {
    W.flushes.push(reason || "manual");
    const bad = e => reportSaveError(e, "flush"); // never throws (pagehide)
    try { Object.keys(debTimers).forEach(id => { clearTimeout(debTimers[id]); delete debTimers[id]; const t = S.tasks[id]; if (t) saveTask(t); }); } catch (e) { bad(e); }
    try { if (store && typeof store.flush === "function") Promise.resolve(store.flush()).catch(bad); } catch (e) { bad(e); }
  }
  window.flushPendingWrites = flushPending;
  window.addEventListener("pagehide", () => flushPending("pagehide"));
  window.addEventListener("beforeunload", () => flushPending("beforeunload"));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPending("hidden"); });
  W._h = { $1: $, $all: $$, sw }; // shared with the other fd files
})();
