/* Karma penalty for overdue tasks, filter colours and favourites (prefix w5d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5d-filter-color, w5d-filter-fav. Registers: ROUTES, AFTER, NAV_EXTRA, SIDE_AFTER, BODY. Routes:
 *   filters.
 * Tests: wave5-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W5D) return;
  const W = W5D;
  const W5 = LXP("w5d.");
  const { $1, $all, META } = W._h;

  /* ======================================================================
     6. TODOIST: KARMA PENALTY FOR OVERDUE TASKS, FILTER COLOURS
     ====================================================================== */
  // Todoist takes karma away for tasks that stay overdue (4 days or more). Each day the app sees such tasks it records
  // 2 points per task for that day (the day's highest count wins); the total is subtracted from the karma score.
  const KARMA_DAYS = 4, KARMA_PTS = 2;
  // w6d (Todoist 89): a passed Todoist date (planned, no deadline) counts too whenever past planned dates count as overdue.
  const plannedCounts = () => S.settings.plannedOverdue == null ? S.settings.quickAddMode === "todoist" : !!S.settings.plannedOverdue;
  /** How many open tasks have been overdue (or planned and missed) for KARMA_DAYS days or more. */
  const overdueLong = () => { const T = today(); const lim = addDays(T, -KARMA_DAYS); const pc = plannedCounts(); return all().filter(t => isOpen(t) && !["someday", "reference"].includes(t.status) && (t.due ? dateOf(t.due) <= lim : pc && !!t.planned && dateOf(t.planned) <= lim)).length; };
  /** Today's karma penalty for long-overdue tasks, kept per day in device meta (w5dKarma, the last 400 days). → the ledger */
  function karmaLedger() {
    const T = today(); const led = Object.assign({}, META().get("w5dKarma", {}) || {});
    const n = overdueLong() * KARMA_PTS;
    if (n > (led[T] || 0)) { led[T] = n; const keys = Object.keys(led).sort(); while (keys.length > 400) delete led[keys.shift()]; META().set("w5dKarma", led); }
    return led;
  }
  window.karmaPenalty = () => { try { return Object.values(karmaLedger()).reduce((a, b) => a + (+b || 0), 0); } catch (e) { return 0; } };
  window.karmaPenaltyNote = () => { const p = window.karmaPenalty(); return ", " + I7("karmaNote", "minus {pts} a day for each task overdue {days}+ days", { pts: KARMA_PTS, days: KARMA_DAYS }) + (p ? " " + I7("karmaSoFar", "(−{n} so far)", { n: p }) : "") + "."; };
  setInterval(() => { if (S.ready) { try { karmaLedger(); } catch (e) {} } }, 10 * 60000);

  const FILTER_COLORS = ["#D1453B", "#EB8909", "#E7B008", "#7ECC49", "#299438", "#14AAF5", "#4073FF", "#884DFF", "#AF38EB", "#E05194", "#808080"];
  const filters = () => S.settings.filters || [];
  ROUTES.push(route => route === "filters" ? { kind: "w5d-filters", title: W5("filtersTitle", "Filters"), sub: W5("filtersSub", "Saved filters: colour, favourite and open them."), noQuickAdd: true } : null);
  BODY["w5d-filters"] = () => {
    const fs = filters().slice().sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || String(a.name).localeCompare(String(b.name)));
    if (!fs.length) return emptyHTML("filter", esc(W5("filtersEmpty", "No saved filters yet")), esc(W5("filtersEmptyText", "Search for something, then choose Save as filter.")));
    return `<div class="w5d-filters">${fs.map(f => `<div class="w5d-frow" data-w5d-filter="${esc(f.id)}"><span class="w5d-fdot" style="background:${esc(f.color || "var(--muted)")}"></span>
      <button type="button" class="w5d-fname" data-act="nav" data-route="filter-${esc(f.id)}">${esc(typeof filterLabel === "function" ? filterLabel(f) : f.name)}</button><span class="mono muted w5d-fq">${esc(f.query || "")}</span>
      <label class="w5d-fcol">${esc(W5("colour", "Colour"))}<select class="ctl sm" data-act-change="w5d-filter-color" data-id="${esc(f.id)}" aria-label="${esc(W5("colourOf", "Colour of {name}", { name: f.name }))}"><option value="">${esc(W5("noColour", "None"))}</option>${FILTER_COLORS.map(c => `<option value="${c}" ${f.color === c ? "selected" : ""} style="color:${c}">● ${c}</option>`).join("")}</select></label>
      <button type="button" class="icon-btn ${f.favorite ? "on" : ""}" data-act="w5d-filter-fav" data-id="${esc(f.id)}" aria-label="${esc(W5("fav", "Favourite"))}" title="${esc(W5("fav", "Favourite"))}">${ic("star")}</button></div>`).join("")}</div>`;
  };
  ACT["w5d-filter-color"] = el => { const f = filters().find(x => x.id === el.dataset.id); if (!f) return; if (el.value) f.color = el.value; else delete f.color; saveSettings(); if (typeof renderSide === "function") renderSide(); renderBody(); };
  ACT["w5d-filter-fav"] = el => { const f = filters().find(x => x.id === el.dataset.id); if (!f) return; f.favorite = !f.favorite; saveSettings(); if (typeof renderSide === "function") renderSide(); renderBody(); };
  if (typeof NAV_EXTRA !== "undefined") NAV_EXTRA.push({ group: "extras", route: "filters", label: W5("filtersNav", "Filters"), icon: "filter", count: () => "" });
  /** Colour each saved filter's sidebar icon with the filter's colour. */
  const paintFilters = () => {
    $all('#side .nav[data-route^="filter-"]').forEach(b => { const f = filters().find(x => x.id === b.dataset.route.slice(7)); const i = b.querySelector("svg, .ic-glyph, .ic"); if (i) i.style.color = f && f.color ? f.color : ""; });
  };
  SIDE_AFTER.push(() => { try { paintFilters(); } catch (e) {} });
  AFTER.push(m => { if (!m || m.kind !== "savedfilter") return; const f = filters().find(x => x.id === m.fid); const i = $1("#viewHead .pj-ficon, #viewBody .pj-ficon"); if (i) i.style.color = f && f.color ? f.color : ""; });

  const st = document.createElement("style");
  st.textContent = `.w5d-filters{display:flex;flex-direction:column;gap:6px}.w5d-frow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
.w5d-fdot{width:12px;height:12px;border-radius:50%;flex:none}.w5d-fname{background:none;border:0;padding:0;font:inherit;font-weight:600;color:var(--ink);cursor:pointer;text-align:left}
.w5d-fq{font-size:12px;flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.w5d-fcol{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}`;
  document.head.appendChild(st);
})();
