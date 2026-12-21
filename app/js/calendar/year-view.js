/* Calendar Year view (#calendar-year-<date>, tt): twelve months with a dot per busy day; a day opens Day view.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  const { weekStart } = TTX._h;
  /* ======================================================================
     Calendar: Year view
     ====================================================================== */
  if (typeof CAL_MODES !== "undefined" && !CAL_MODES.some(x => x[0] === "year")) CAL_MODES.push(["year", TT("calYear", "Year")]);
  ROUTES.push(route => {
    const m = /^calendar-year(?:-(\d{4}-\d{2}-\d{2}))?$/.exec(route || ""); if (!m) return null;
    if (W.yearApplied !== route) { W.yearApplied = route; S.ui.calMode = "year"; if (m[1]) S.ui.calDay = m[1]; }
    return routeMeta("calendar");
  });
  /** Tasks per day of year y ({day: count}) from the calendar's items, each task once per day, repeat ghosts left out. */
  function yearCounts(y) {
    const lo = `${y}-01-01`, hi = `${y}-12-31`, c = {};
    const items = typeof calItems === "function" ? calItems(lo, hi) : [];
    const seen = new Set(); items.forEach(i => { const k = i.day + "|" + i.id; if (seen.has(k) || i.ghost) return; seen.add(k); c[i.day] = (c[i.day] || 0) + 1; });
    return c;
  }
  /** The calendar's year mode: twelve month grids with each day's task count shaded, today marked; a day opens the day view. */
  function yearHTML() {
    const d = calDay(), y = parseYmd(d).getFullYear(), T = today(), c = yearCounts(y), ws = weekStart();
    const wd = Array.from({ length: 7 }, (_, i) => parseYmd(addDays("2026-11-15", (i + ws) % 7)).toLocaleDateString(undefined, { weekday: "narrow" })); // 2026-11-15 is a Sunday
    let h = `<div class="tt-year" role="grid" aria-label="${esc(String(y))}">`;
    for (let mo = 0; mo < 12; mo++) {
      const first = new Date(y, mo, 1), n = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() - ws + 7) % 7;
      h += `<section class="tt-ym"><h3>${esc(first.toLocaleDateString(undefined, { month: "long" }))}</h3><div class="tt-yg">${wd.map(x => `<span class="tt-ywd" aria-hidden="true">${esc(x)}</span>`).join("")}${"<span></span>".repeat(lead)}`;
      for (let day = 1; day <= n; day++) {
        const k = ymd(new Date(y, mo, day)), cnt = c[k] || 0, lvl = cnt ? Math.min(3, cnt) : 0;
        h += `<button type="button" class="tt-yd ${k === T ? "today" : ""} ${k === d ? "sel" : ""} lv${lvl}" data-act="tt-yday" data-v="${k}" aria-label="${esc(parseYmd(k).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}${cnt ? ", " + esc(I7p(cnt, TT("item", "item"), TT("items", "items"))) : ""}">${day}</button>`;
      }
      h += `</div></section>`;
    }
    return h + `</div>`;
  }
  Pipes.add("cal:title", v => (calMode() === "year" ? String(parseYmd(calDay()).getFullYear()) : v));
  Layers.add("body:calendar", (a, inner) => {
    if (typeof calMode !== "function" || calMode() !== "year") return inner(a);
    const bar = calToolbar().replace(/Previous undefined/g, esc(TT("prevYear", "Previous year"))).replace(/Next undefined/g, esc(TT("nextYear", "Next year")));
    return `<div class="tcal" data-mode="year">${bar}${yearHTML()}</div>`;
  });
  Layers.add("act:tc-nav", (a, inner) => {
    const el = a[0]; if (calMode() !== "year" || !Number(el.dataset.v)) return inner(a);
    S.ui.calDay = addMonths(calDay(), 12 * Number(el.dataset.v)); scheduleRender(); if (typeof calSyncHash === "function") calSyncHash();
  });
  ACT["tt-yday"] = (el, e, c) => { S.ui.calDay = c.v; S.ui.calMode = "day"; scheduleRender(); if (typeof calSyncHash === "function") calSyncHash(); };
  actLayers("tt-yday");


  addStyle(`
  .tt-year{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px;margin-top:10px}
  .tt-ym{border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:10px}
  .tt-ym h3{margin:0 0 6px;font-size:13px;font-family:var(--f-display)}
  .tt-yg{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}
  .tt-ywd{font-size:10px;color:var(--muted);text-align:center}
  .tt-yd{border:0;background:none;color:var(--fg);font:inherit;font-size:11px;padding:3px 0;border-radius:6px;cursor:pointer;min-width:0}
  .tt-yd:hover{background:var(--surface-2)} .tt-yd.lv1{background:var(--accent-soft)} .tt-yd.lv2{background:var(--accent-soft);font-weight:700} .tt-yd.lv3{background:var(--accent);color:var(--accent-ink);font-weight:700}
  .tt-yd.today{outline:2px solid var(--accent);outline-offset:-2px} .tt-yd.sel{box-shadow:inset 0 -2px 0 var(--fg)}
  `);
})();
