/* Taskwarrior gap wave B, items 10 and 11 (startup part; prefix twr, strings twb.r.*): registers the Report view kind
 * (custom reports: columns with labels and formats, a multi-key sort with a direction per key, a row limit) for every
 * project and saved filter, and the History and burndown page (any filter or project, per day / week / month / year).
 * Both are drawn by js/tw-reports-ui.js, loaded on first use to keep startup light.
 * View data (project.views[] / filter.views[], kind "report"): v.report = {cols: [{key, label?, fmt?}], sort: [{key, dir}],
 * limit}. API: TWR = {load()}. Tests: test/twb.test.js TWL-02..06, test/taskwarrior-b.smoke.js TWB-6x. */
"use strict";
const TWR = (() => {
  if (!globalThis.document) return {};
  const T = (k, fb, v) => LX("twb.r." + k, fb, v);
  let P = null;
  const UI = () => globalThis.TWRUI || null;
  const load = () => P || (P = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/tw-reports-ui.js"; s.async = true; s.onload = () => (UI() ? res(UI()) : rej(new Error("tw-reports-ui"))); s.onerror = () => { P = null; rej(new Error("tw-reports-ui")); }; document.head.appendChild(s); }));
  const loading = () => { load().then(() => renderBody(), () => toast(LX("om.loadFail", "That part of Trellis didn't load. Try again."))); return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`; };
  ProjectUI.KINDS.push(["report", T("kind", "Report")]);
  ProjectUI.VIEW_KINDS_EXT.report = (R, v, tasks) => (UI() ? UI().reportHTML(R, v, tasks) : loading());
  ROUTES.push(r => (r === "twhistory" ? { kind: "twr-history", title: T("histTitle", "History and burndown"), get sub() { return T("histSub", "Tasks added, completed and deleted, and what is left, for any filter or project."); }, noQuickAdd: true, wide: true } : null));
  BODY["twr-history"] = m => (UI() ? UI().historyHTML(m) : loading());
  NAV_EXTRA.push({ group: "extras", route: "twhistory", get label() { return T("histTitle", "History and burndown"); }, icon: "chart", count: () => "" });
  ACT.twr = (el, e) => { const u = UI(); if (u) u.act(el, e); else load().then(x => x.act(el, e)); };
  ACT["form:twr"] = (f, e) => { const u = UI(); if (u) u.form(f, e); };
  globalThis.PAL_EXTRA = (globalThis.PAL_EXTRA || []).concat([{ group: "Navigate", label: () => T("histTitle", "History and burndown"), run: () => go("twhistory") }]);
  return { load };
})();
