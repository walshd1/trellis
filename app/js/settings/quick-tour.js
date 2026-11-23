/* Quick tour: the time tracking and Planner steps (window.tourExtraSteps, used by wave7-ui.js's tour; prefix w9u). */
"use strict";
(() => {
  const IT = LXP("w9u.");
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     8. QUICK TOUR: TIME TRACKING AND PLANNER STEPS (Super Productivity SP-X04)
     ====================================================================== */
  // js/wave7-ui.js builds the tour; these two steps go in after "Task details".
  window.tourExtraSteps = (firstVisible, narrow) => [
    { after: "details", id: "tracking", title: IT("tTrackT", "Time tracking"), text: IT("tTrack", "Press the play button on a task to track time on it. The bar at the top shows what is running; press Y to pause or resume. Pomodoro and break reminders are in Settings."),
      target: () => firstVisible(["#viewBody .row[data-id] .sp-play", ".sp-cur", "#viewBody .row[data-id]", "#viewBody .list", "#viewBody"]) },
    { after: "details", id: "planner", title: IT("tPlanT", "Planner"), text: IT("tPlan", "Planner, under Extras in the sidebar, lays out the coming days side by side. Drag a task onto a day to plan it; Today and Upcoming follow your plan."),
      target: () => {
        if (narrow()) return firstVisible(['#tabbar [data-route="planner"]', '#tabbar [data-act="menu"]', ".menu-btn"]);
        // The entry (or the folded Extras group) may sit below the sidebar's fold: scroll it into view first.
        const cand = ['#side .nav[data-route="planner"]', '#side [data-nav-group="extras"] .nav-fold']; for (const c of cand) { const el = $1(c); if (el && el.getClientRects().length && el.offsetParent) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} break; } }
        return firstVisible(cand.concat(['#side [data-nav-group="extras"]', '#tabbar [data-act="menu"]', ".menu-btn"]));
      }, more: true },
  ];
})();
