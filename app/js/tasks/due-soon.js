/* Due soon threshold: row colour, Forecast, the Due soon view (window.isDueSoon; prefix fd).
 * Loads at start-up (an index.html script).
 * Registers: ROUTES, AFTER ×2, NAV_EXTRA, SETTINGS_SECTIONS, BODY, Layers: body:forecast. Routes: duesoon.
 * Tests: fixes-data.smoke.js.
 */
"use strict";
(() => {
  const W = FDX;
  const FD = LXP("fd.");
  const { $all, sw } = W._h;

  /* ======================================================================
     7b. Due soon threshold (OmniFocus): row colour, Forecast, Due soon view
     ====================================================================== */
  const SOON_OPTS = [[0, () => FD("soonToday", "Today")], [1, () => FD("soon1", "24 hours")], [2, () => FD("soonN", "{n} days", { n: 2 })], [3, () => FD("soonN", "{n} days", { n: 3 })], [4, () => FD("soonN", "{n} days", { n: 4 })], [5, () => FD("soonN", "{n} days", { n: 5 })], [7, () => FD("soonWeek", "1 week")]];
  const soonDays = () => { const n = S.settings.dueSoonDays; return Number.isFinite(+n) && n !== null && n !== "" ? Math.max(0, Math.min(14, +n)) : 2; };
  const soonEnd = () => addDays(today(), soonDays());
  window.isDueSoon = t => { if (!t || !t.due || !isOpen(t)) return false; const d = dateOf(t.due), T = today(); return d >= T && d <= soonEnd(); };
  /** Tasks due soon (references left out), by due date then default order; area filter and held tasks applied. */
  const soonTasks = () => heldOut(areaFiltered(all()).filter(t => isDueSoon(t) && t.status !== "reference")).sort((a, b) => (a.due || "").localeCompare(b.due || "") || byDefault(a, b));
  /** Open overdue tasks (due or planned before today, references left out) in default order; area filter and held tasks applied. */
  const overdueTasks = () => heldOut(areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference" && ((t.due && dateOf(t.due) < today()) || isPlannedOverdue(t)))).sort(byDefault);
  AFTER.push(() => {
    const T = today();
    $all("#viewBody .row[data-id]").forEach(r => { const t = S.tasks[r.dataset.id]; r.classList.toggle("fd-soon", !!t && isDueSoon(t) && dateOf(t.due) > T); });
  });
  ROUTES.push(route => route === "duesoon" ? { kind: "fd-duesoon", title: FD("soonTitle", "Due soon"), get sub() { return FD("soonSub", "Overdue tasks and tasks due within {when}. Change the window in Settings → General.", { when: (SOON_OPTS.find(o => o[0] === soonDays()) || [0, () => FD("soonN", "{n} days", { n: soonDays() })])[1]().toLowerCase() }); }, get defaults() { return { due: today(), status: "next" }; }, placeholder: FD("soonPh", "Add a task due today") } : null);
  BODY["fd-duesoon"] = () => {
    const over = overdueTasks(), soon = soonTasks();
    if (!over.length && !soon.length) return emptyHTML("clock", esc(FD("soonEmpty", "Nothing due soon")), esc(FD("soonEmptyText", "No deadlines inside the due-soon window."))) + onboarding();
    return groupHTML(esc(FD("overdueH", "Overdue")), over, { cls: "overdue", key: "fd-over" }) + groupHTML(esc(FD("soonH", "Due soon")), soon, { key: "fd-soon" }) + onboarding();
  };
  NAV_EXTRA.push({ group: "extras", route: "duesoon", label: FD("soonNav", "Due soon"), icon: "clock", count: () => soonTasks().length || "" });
  if (BODY.forecast) Layers.add("body:forecast", (args, inner) => {
      const m = args[0]; let h = inner([m]); const T = today(); const sel = S.ui.fcDay || T;
      if (sel !== T) return h;
      const later = soonTasks().filter(t => dateOf(t.due) > T); if (!later.length) return h;
      const g = groupHTML(esc(FD("soonGroup", "Due soon (next {n} days)", { n: soonDays() })), later, { key: "fc-soon", cls: "fd-soon-g" });
      const i = h.indexOf("</h2>"); return i < 0 ? h + g : h.slice(0, i + 5) + g + h.slice(i + 5);
  });
  AFTER.push(meta => {
    if (!meta || meta.kind !== "forecast") return;
    const T = today(), end = soonEnd();
    $all("#viewBody .fc-day[data-v]").forEach(b => { const d = b.dataset.v; b.classList.toggle("fc-soon", /^\d{4}-/.test(d) && d > T && d <= end); });
  });
  SETTINGS_SECTIONS.push({ id: "fd-dates", title: () => FD("datesTitle", "Overdue and due soon"), html: () =>
    sw("plannedOverdue", pastPlannedOverdue(), FD("pOverSet", "Treat past planned dates as overdue"), FD("pOverSetSub", "Like Todoist, a task whose date has passed shows under Overdue and matches the “overdue” filter. On by default in the Todoist quick-add style, which stores a task's date as its planned date."))
    + `<label class="lbl">${esc(FD("soonSet", "Due soon means due within"))}<select class="ctl" data-act-change="fd-set-sel" data-k="dueSoonDays" data-num="1" style="max-width:200px">${SOON_OPTS.map(([n, l]) => `<option value="${n}" ${soonDays() === n ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(FD("soonSetSub", "Used by the Due soon view, the Forecast and the orange due date on task rows."))}</p>` });

  addStyle(`
  .row.fd-soon .row-meta [title^="Due "]{color:var(--warn)}
  .fc-day.fc-soon{box-shadow:inset 0 -3px 0 var(--warn)}
  `);
})();
