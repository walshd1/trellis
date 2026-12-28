/* Settings → Sync → Settings that sync: the section's HTML (section ox-sync), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/sync/settings-sync-groups.js, which hands the names it needs over in Lazy.ctx("ox-sync"). Loads lazily: the Lazy group
 * "ox-sync" (js/sync/settings-sync-groups.js), when Settings first draws the section. Tests: test/org-extra.smoke.js. */
"use strict";
(function () {
  const { IT } = OrgWs._h;
  const C = Lazy.ctx("ox-sync");
  const { GROUP_LABEL, groupOn } = C;
  C["ox-sync"] = () => {
    const G = typeof TrellisSync !== "undefined" && TrellisSync.SYNC_GROUPS ? TrellisSync.SYNC_GROUPS : [];
    return `<p class="muted ox-small">${esc(IT("sgHelp", "Projects, areas, tasks and workspaces always sync. Pick which settings this device sends and takes from your other devices; turn a group off to keep it different here."))}</p>
      <div class="st-check">${G.map(g => `<label class="switch"><input type="checkbox" data-act-change="ox-sync-group" data-k="syncGroup.${esc(g.id)}" data-v="${esc(g.id)}" ${groupOn(g) ? "checked" : ""}><span>${esc((GROUP_LABEL[g.id] || (() => g.id))())}</span></label>`).join("")}</div>`;
  };
})();
