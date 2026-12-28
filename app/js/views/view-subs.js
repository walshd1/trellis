"use strict";
/* Trellis: subscribe to a saved view (docs/benchmarks/GAPS-INDUSTRY.md row T28).
 *
 * What it is: a saved filter can notify you. Its page gains a "Notify me" choice: never, when a task enters the view,
 * a daily summary, or both. A notice goes to the Notifications inbox (js/plane/work-items.js, "trellis:notify" kind
 * "view") and opens the view.
 *   Enters: the tasks a view holds are remembered on this device (in memory); after a change, also one that arrives by
 *   sync, the tasks that are new to the view are named in one notice per view. The first look after start-up only
 *   remembers, so opening the app notifies of nothing.
 *   Daily: once a day, while the app is open, one notice with the number of tasks in the view (none when it is empty).
 *   The day it ran is kept on the filter, which syncs, so a second device that opens later does not repeat it.
 * The choice is the new field `sub` = {enter, daily, ran} of an entry of settings.filters.
 * What loads it: the Lazy group "filterbuilder" (js/projects/project-views.js; eager "idle"), so it is no start-up code; notices start
 * once the group has loaded. Adds an AFTER entry (the choice on a saved filter's page), a Store "change" listener, a
 * timer for the daily summary and the action vsub-set.
 * API: ViewSubs.diff(before, now) → the ids in now that are not in before; ViewSubs.scan() (the "enters" notices);
 * ViewSubs.daily(day) (the summaries); ViewSubs.changed(changeSet) (the listener).
 * Tests: test/industry-gaps.smoke.js (IG-29), test/industry-gaps.test.js (IGU-24).
 */
const ViewSubs = (function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("vsub.");
  const subOf = f => f.sub || {}, filters = () => (Array.isArray(S.settings.filters) ? S.settings.filters : []);
  /** The ids of the tasks a saved filter holds now; none when its query does not compile. */
  function idsOf(f) { try { const c = compileFilter(f.query || ""); return all().filter(c.test).map(t => t.id); } catch (e) { return []; } }
  const diff = (before, now) => now.filter(id => !before.has(id));
  const notify = (f, text) => document.dispatchEvent(new CustomEvent("trellis:notify", { detail: { kind: "view", route: "filter-" + f.id, title: f.name, text } }));
  const seen = new Map(); // filter id → Set of task ids, on this device only
  /** Notify of the tasks that entered each subscribed view since the last look; the first look of a view only remembers. */
  function scan() {
    filters().forEach(f => { if (!subOf(f).enter) { seen.delete(f.id); return; }
      const now = idsOf(f), before = seen.get(f.id); seen.set(f.id, new Set(now)); if (!before) return;
      const fresh = diff(before, now); if (!fresh.length) return;
      const names = fresh.slice(0, 3).map(id => (S.tasks[id] || {}).title || "").filter(Boolean).join(", ");
      notify(f, fresh.length > 3 ? T("enterMore", "{n} tasks entered this view: {names} and more", { n: fresh.length, names }) : T("enter", "Entered this view: {names}", { names })); });
  }
  /** The daily summaries for a day: one notice per subscribed view that holds tasks, once per day. */
  function daily(day) {
    let touched = false;
    const next = filters().map(f => { const s = subOf(f); if (!s.daily || s.ran === day) return f; touched = true;
      const n = idsOf(f).length; if (n) notify(f, T("daily", "{n} tasks in this view today", { n }));
      return Object.assign({}, f, { sub: Object.assign({}, s, { ran: day }) }); });
    if (touched) setSetting("filters", next);
  }
  let timer = 0;
  /** A change to the tasks (any device's, but not a load, a restore or an import) asks for a look shortly after. */
  function changed(cs) {
    if (Store.from(cs, "load", "migrate", "restore", "sandbox", "import") || !cs.ops.some(op => op.coll === "tasks") || !filters().some(f => subOf(f).enter)) return;
    clearTimeout(timer); timer = setTimeout(scan, 800);
  }
  Store.on("change", changed);
  setTimeout(() => { scan(); daily(today()); }, 20000); // after start-up and a first sync: remember what each view holds, then today's summaries
  setInterval(() => daily(today()), 30 * 60000);
  const MODES = { "": () => T("never", "Never"), enter: () => T("mEnter", "When a task enters this view"), daily: () => T("mDaily", "A daily summary"), both: () => T("mBoth", "Both") };
  const modeOf = f => { const s = subOf(f); return s.enter && s.daily ? "both" : s.enter ? "enter" : s.daily ? "daily" : ""; };
  AFTER.push(() => {
    const r = String(S.route || ""), body = document.getElementById("viewBody"), f = r.startsWith("filter-") && filters().find(x => x.id === r.slice(7)); if (!f || !body || body.querySelector(".vsub-bar")) return;
    body.insertAdjacentHTML("afterbegin", String(html`<div class="hstack vsub-bar"><label class="lbl">${T("label", "Notify me")} <select class="ctl sm" data-act-change="vsub-set" data-v="${f.id}">${Object.keys(MODES).map(k => html`<option value="${k}" ${modeOf(f) === k ? "selected" : ""}>${MODES[k]()}</option>`)}</select></label><span class="muted vsub-help">${T("help", "Notices go to the Notifications inbox, while the app is open.")}</span></div>`));
  });
  ACT["vsub-set"] = el => { const v = el.value, f = filters().find(x => x.id === el.dataset.v); if (!f) return;
    const sub = { enter: v === "enter" || v === "both", daily: v === "daily" || v === "both", ran: v === "daily" || v === "both" ? today() : null }; // a summary starts tomorrow: today's view is on screen
    setSetting("filters", filters().map(x => (x === f ? Object.assign({}, f, { sub }) : x))); seen.delete(f.id); scan(); toast(v ? T("on", "You will be notified about “{name}”.", f) : T("off", "Notices for “{name}” are off.", f)); };
  addStyle(`.vsub-bar{gap:10px;flex-wrap:wrap;margin-bottom:10px}.vsub-help{font-size:12px}`);
  return { diff, scan, daily, changed, _seen: seen };
})();
try { module.exports = ViewSubs; } catch (e) { /* browser */ }
