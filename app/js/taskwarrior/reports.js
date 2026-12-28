/* Taskwarrior gap wave B, items 10 and 11 (startup part; prefix twr, strings twb.r.*): registers the Report view kind
 * (custom reports: columns with labels and formats, a multi-key sort with a direction per key, a row limit) for every
 * project and saved filter, and the History and burndown page (any filter or project, per day / week / month / year).
 * Both are drawn by reports-ui.js, loaded on first use to keep startup light (through Lazy.load, which loads the html tag
 * first). It is one file of the "taskwarrior" Lazy group
 * (with timers-and-stats-ui.js and shortcuts.js, which virtual-tags-and-timers.js loads): Settings → Choose how Trellis works →
 * Features → Taskwarrior tools (featTaskwarrior, on by default; the Taskwarrior preset turns it on) hides their sidebar
 * entries and Settings section while off. Tests: test/features.smoke.js FT-xx.
 * View data (project.views[] / filter.views[], kind "report"): v.report = {cols: [{key, label?, fmt?}], sort: [{key, dir}],
 * limit}. API: TWR = {load()}. Tests: test/twb.test.js TWL-02..06, test/taskwarrior-b.smoke.js TWB-6x. */
"use strict";
const TWR = (() => {
  if (!globalThis.document) return {};
  const T = LXP("twb.r.");
  let P = null;
  const UI = () => globalThis.TWRUI || null;
  Lazy.group("taskwarrior", { files: ["js/taskwarrior/reports-ui.js", "js/taskwarrior/timers-and-stats-ui.js", "js/taskwarrior/shortcuts.js"], key: "featTaskwarrior", kb: 41, area: "taskwarrior", tools: ["taskwarrior"],
    label: () => LX("lzf.tw", "Taskwarrior tools"), help: () => LX("lzf.twH", "Reports, burndown and history, timer and statistics pages, user shortcuts 1–9.") });
  const load = () => P || (P = Lazy.load("taskwarrior").then(() => UI() || Promise.reject(new Error("tw-reports-ui")), e => { P = null; throw e; }));
  /** "Loading…" while reports-ui.js loads (then the body redraws; a failure toasts). */
  const loading = () => { load().then(() => renderBody(), () => toast(LX("om.loadFail", "That part of Trellis didn't load. Try again."))); return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`; };
  ProjectUI.KINDS.push(["report", T("kind", "Report")]);
  ProjectUI.VIEW_KINDS_EXT.report = (R, v, tasks) => (UI() ? UI().reportHTML(R, v, tasks) : loading());
  ROUTES.push(r => (r === "twhistory" ? { kind: "twr-history", title: T("histTitle", "Burndown and history"), get sub() { return T("histSub", "Tasks added, completed and deleted, and what is left, for any filter or project."); }, noQuickAdd: true, wide: true } : null));
  BODY["twr-history"] = m => (UI() ? UI().historyHTML(m) : loading());
  NAV_EXTRA.push({ group: "extras", route: "twhistory", lazy: "taskwarrior", get label() { return T("histTitle", "Burndown and history"); }, icon: "chart", count: () => "" });
  ACT.twr = (el, e) => { const u = UI(); if (u) u.act(el, e); else load().then(x => x.act(el, e)); };
  ACT["form:twr"] = (f, e) => { const u = UI(); if (u) u.form(f, e); };
  return { load };
})();
