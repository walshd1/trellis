/* Settings → Data → Workspace sync: the section's HTML (section w5b-wssync), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/projects/workspace-isolation.js, which hands the names it needs over in Lazy.ctx("w5b-wssync"). Loads lazily: the Lazy group
 * "w5b-wssync" (js/projects/workspace-isolation.js), when Settings first draws the section. Tests: test/features.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w5b.");
  const C = Lazy.ctx("w5b-wssync");
  const { hasWs, activeWs, isIso, isoIds } = C;
  C["w5b-wssync"] = () => {
    if (!hasWs() || !OrgWs.multi()) return `<p class="muted w5b-small">${esc(IT("wsSyncOne", "Every workspace uses the sync target above."))}</p>`;
    const a = activeWs();
    return isIso(a) ? `<p class="callout w5b-iso">${esc(IT("wsSyncIso", "{name} has its own sync target: the choices above apply to it only, and only its tasks sync while it is open.", { name: OrgWs.name(a) }))}</p>`
      : `<p class="muted w5b-small">${esc(IT("wsSyncShared2", "The open workspace ({name}) syncs with the shared target above, together with every workspace that is not isolated.", { name: OrgWs.name(a) }))}${isoIds().size ? " " + esc(IT("wsSyncSkip", "Isolated workspaces ({names}) are left out.", { names: [...isoIds()].map(id => OrgWs.name(id)).join(", ") })) : ""}</p>`;
  };
})();
