/* Quick tour, the start-up part: the Help (?) button, the palette command, and the first run with an empty library (once per
 * device, localStorage). The tour is js/settings/quick-tour-ui.js, the Lazy group "tour", loaded when one of them opens it.
 * Exposes W7U.startTour (loads the group, then starts), W7U.maybeAutoTour. ACT: w7u-tour (stub). Registers: HELP_SECTIONS,
 * PALETTE_PROVIDERS. Tests: test/wave7-ui.smoke.js, test/wave9-ui.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const W = W7U;
  Lazy.group("tour", { files: ["js/settings/quick-tour-ui.js"], kb: 11, area: "settings" });
  Lazy.act("tour", "w7u-tour");
  const start = from => Lazy.use("tour", () => W.startTour(from)); // (the group's own once it is in)
  W.startTour = window.startQuickTour = start;
  W.endTour = () => {}; // nothing to end before the group is in
  // Help (?) gets a "Quick tour" button; the command palette a "Quick tour" command.
  HELP_SECTIONS.push(() => {
    try {
      const m = $("#modalWrap .modal") || $("#modalWrap"); if (m && !m.querySelector(".w7u-tourbtn")) {
        const h2 = m.querySelector("h2"); const html = `<div class="w7u-tourbtn"><button type="button" class="btn sm" data-act="w7u-tour" data-v="start">${esc(IT("tOpen", "Quick tour"))}</button><span class="muted w7u-small">${esc(IT("tOpenSub", "A short walk through capture, lists, the sidebar, details, search and settings."))}</span></div>`;
        if (h2) h2.insertAdjacentHTML("afterend", html); else m.insertAdjacentHTML("afterbegin", html);
      }
    } catch (e) { console.error(e); }
  });
  PALETTE_PROVIDERS.push(() => [{ group: "Help", label: () => IT("tOpen", "Quick tour"), hint: () => IT("tPalHint", "Getting started"), run: () => setTimeout(() => start("palette"), 0) }]);
  addStyle(".w7u-tourbtn{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px}");
  // First run: an empty library on a device that has not seen the tour (not under automation unless asked).
  function maybeAutoTour() {
    try {
      if ($("#w7u-tour") || lsGetJSON("trellis-w7u-tour-v1", null)) return; if (navigator.webdriver && !window.W7U_TOUR_AUTO) return;
      if (S.settings && S.settings.tourOff) return;
      const any = Object.values(S.tasks || {}).some(t => !t.deletedAt) || Object.values(S.projects || {}).some(p => !p.deletedAt); if (any) return;
      if ($("#modalWrap") && !$("#modalWrap").hidden) return;
      start("first-run");
    } catch (e) { /* an extra on the page: it works without */ }
  }
  W.maybeAutoTour = maybeAutoTour;
  whenReady(() => atRestAsk().then(() => setTimeout(maybeAutoTour, 700))); // the question about encryption comes first (js/core/ui-render.js)
})();
