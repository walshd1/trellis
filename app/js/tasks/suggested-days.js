/* Suggested days by load in the task details (w5u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-sugg. Registers: DRAWER_SECTIONS.
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const W = W5U;
  const mode = () => S.settings.quickAddMode || "mindwtr";
  const shortDay = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

  /* ======================================================================
     3. SUGGESTED DAYS BY LOAD (Todoist)
     ====================================================================== */
  const dayField = () => plainDateField(1);
  /** Open tasks per day for the next 7 days (skipId left out), for suggesting light days. */
  function dayLoads(skipId) {
    const T = today(); const days = Array.from({ length: 7 }, (_, i) => addDays(T, i)); const n = {}; days.forEach(d => { n[d] = 0; });
    all().forEach(t => { if (t.id === skipId || !isOpen(t) || t.status === "reference") return; const d = dateOf(t.planned || t.due || ""); if (d && d in n) n[d]++; });
    return days.map(d => ({ d, n: n[d] }));
  }
  W.dayLoads = dayLoads;
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt || !isOpen(t) || S.settings.suggestDays === false) return "";
    const loads = dayLoads(t.id); const light = loads.slice().sort((a, b) => a.n - b.n || (a.d < b.d ? -1 : 1)).slice(0, 2).map(x => x.d);
    const field = dayField(); const cur = t[field] ? dateOf(t[field]) : "";
    return `<div class="w5u-sugg"><div class="section-t">${esc(IT("suggTitle", "Suggested days"))}</div><div class="w5u-sugg-days" role="group" aria-label="${esc(IT("suggAria", "Tasks per day this week"))}">${loads.map(x => `<button type="button" class="w5u-day ${light.includes(x.d) ? "light" : ""} ${cur === x.d ? "on" : ""}" data-act="w5u-sugg" data-id="${esc(t.id)}" data-v="${x.d}" aria-pressed="${cur === x.d}" title="${esc(IT("suggDayTitle", "{day}: {count} tasks", { day: fmtDate(x.d), count: x.n }))}"><span>${esc(shortDay(x.d))}</span><b class="mono">${x.n}</b>${light.includes(x.d) ? `<i>${esc(IT("suggLight", "least busy"))}</i>` : ""}</button>`).join("")}</div><p class="muted w5u-small">${esc(IT("suggHint", "Number of open tasks planned or due each day. A click sets the {field} date.", { field: field === "planned" ? IT("fPlanned", "planned") : IT("fDue", "due") }))}</p></div>`;
  });
  ACT["w5u-sugg"] = (el, e, c) => {
    const t = S.tasks[el.dataset.id]; if (!t) return; const f = dayField(); const old = t[f] || null;
    const v = el.dataset.v + (old && old.length > 10 ? old.slice(10) : "");
    const patch = { [f]: v }; if (t.status === "inbox" || t.status === "someday") patch.status = "next";
    updateTask(t.id, patch); toast(IT("suggSet", "Planned for {day}", { day: fmtDate(el.dataset.v) }), () => updateTask(t.id, { [f]: old }));
    if (typeof renderDrawer === "function") renderDrawer();
  };

  addStyle(`
  .w5u-sugg{margin-top:10px}.w5u-sugg-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-top:6px}
  .w5u-day{display:flex;flex-direction:column;align-items:center;min-width:0;padding:5px 2px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg);font:inherit;font-size:12px;cursor:pointer;line-height:1.25}
  .w5u-day b{font-size:14px}.w5u-day i{font-style:normal;font-size:10px;color:var(--ok)}.w5u-day.light{border-color:var(--ok)}.w5u-day.on{background:var(--accent-soft);border-color:var(--accent)}
  .w5u-small{font-size:12px}.w5u-grow{flex:1;min-width:0}
  `);
})();
