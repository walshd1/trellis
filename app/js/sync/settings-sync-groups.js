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
  SETTINGS_SECTIONS.push({ id: "ox-sync", title: () => IT("sgTitle", "Choose which settings sync"), html: () => {
    const G = typeof TrellisSync !== "undefined" && TrellisSync.SYNC_GROUPS ? TrellisSync.SYNC_GROUPS : [];
    return `<p class="muted ox-small">${esc(IT("sgHelp", "Projects, areas, tasks and workspaces always sync. Pick which settings this device sends and takes from your other devices; turn a group off to keep it different here."))}</p>
      <div class="st-check">${G.map(g => `<label class="switch"><input type="checkbox" data-act-change="ox-sync-group" data-k="syncGroup.${esc(g.id)}" data-v="${esc(g.id)}" ${groupOn(g) ? "checked" : ""}><span>${esc((GROUP_LABEL[g.id] || (() => g.id))())}</span></label>`).join("")}</div>`;
  } });
  ACT["ox-sync-group"] = el => { if (!TS()) return; TS().meta.set("syncGroups", Object.assign({}, syncGroups(), { [el.dataset.v]: !!el.checked })); toast(IT("sgSaved", "Saved. The next sync uses this choice.")); };
})();
