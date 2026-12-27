/* Settings → Sync: choose which settings groups this device sends and receives (meta syncGroups; prefix ox).
 * Loads at start-up (index.html). Registers: SETTINGS_SECTIONS ox-sync. Tests: test/org-extra.smoke.js. */
"use strict";
(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, TS } = OrgWs._h;
  /* 2. Settings sync groups (Mindwtr 230) */
  const GROUP_LABEL = {
    tags: () => IT("sgTags", "Contexts and tags (colours, details, order, on hold, Forecast tag)"),
    filters: () => IT("sgFilters", "Saved filters and perspectives"),
    stats: () => IT("sgStats", "Daily log and stats"),
    gtd: () => IT("sgGtd", "GTD preferences (Focus limit, review interval, archiving, clarify steps, start page)"),
    appearance: () => IT("sgLook", "Language and display (priority style, date format, density)"),
    calendar: () => IT("sgCal", "Calendar (week start, repeats, holidays)"),
    choices: () => L("cho.sg"),
  };
  const syncGroups = () => (TS() && TS().meta.get("syncGroups", null)) || {};
  const groupOn = g => (g.id in syncGroups() ? !!syncGroups()[g.id] : g.on);
  // Settings → Sync → Settings that sync: its HTML is in js/sync/settings-sync-groups-section.js, loaded when the section is first drawn
  Lazy.group("ox-sync", { files: ["js/sync/settings-sync-groups-section.js"], area: "sync", kb: 1, ctx: { GROUP_LABEL, groupOn } });
  Lazy.settings("ox-sync", { id: "ox-sync", title: () => IT("sgTitle", "Choose which settings sync") });
  ACT["ox-sync-group"] = el => { if (!TS()) return; TS().meta.set("syncGroups", Object.assign({}, syncGroups(), { [el.dataset.v]: !!el.checked })); toast(IT("sgSaved", "Saved. The next sync uses this choice.")); };
})();
