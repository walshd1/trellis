/* The Upcoming page greets by time of day and lists recently viewed projects (spv).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Overview extras (Vikunja home): greeting and recently viewed projects on the Upcoming page; notification history
     ====================================================================== */
  const recent = () => { const r = lpGet("spvRecent", []); return Array.isArray(r) ? r : []; };
  AFTER.push(m => {
    const r = String(S.route || "");
    if (r.startsWith("project-") && S.projects[r.slice(8)]) { const id = r.slice(8); const cur = recent(); if (cur[0] !== id) lpSet("spvRecent", [id].concat(cur.filter(x => x !== id)).slice(0, 8)); }
    if (!m || m.kind !== "upcoming" || S.search || $("#viewBody .spv-home")) return;
    const h = new Date().getHours(); const greet = T(h < 5 ? "greetNight" : h < 12 ? "greetMorning" : h < 18 ? "greetAfternoon" : "greetEvening");
    const ps = recent().map(id => S.projects[id]).filter(p => p && !p.deletedAt && p.status !== "archived").slice(0, 6);
    const hidden = !!lpGet("spvRecentHidden", false);
    $("#viewBody").insertAdjacentHTML("afterbegin", `<div class="spv-home"><p class="spv-greet">${esc(greet)}</p>${ps.length ? `<div class="spv-recent"><span class="muted spv-small">${esc(T("recentTitle"))}</span>${hidden ? "" : ps.map(p => `<button type="button" class="chip btnchip" data-act="nav" data-route="project-${esc(p.id)}"><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}</button>`).join("")}<button type="button" class="btn sm" data-act="spv-recent-tog">${esc(T(hidden ? "recentShow" : "recentHide"))}</button></div>` : ""}</div>`);
  });
  ACT["spv-recent-tog"] = () => { lpSet("spvRecentHidden", lpGet("spvRecentHidden", false) ? null : true); renderBody(); };

  addStyle(`
  .spv-home{margin:0 0 12px}
  .spv-greet{font-family:var(--f-display);font-size:20px;margin:0 0 6px}
  .spv-recent{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  `);
})();
