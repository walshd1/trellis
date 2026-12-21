/* Countdowns (tt): days until or since a date, optionally every year; their page is in js/views/smart-list-pages.js.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  /* ======================================================================
     Countdowns (TickTick): days until or since a date, optionally every year
     ====================================================================== */
  const cds = () => (S.settings.countdowns = S.settings.countdowns || []);
  /** {date: next occurrence (or the date), days: signed days from today} */
  function cdNext(c, T = today()) {
    let d = c.date;
    if (c.yearly && d < T) { const p = parseYmd(d), ty = parseYmd(T).getFullYear(); for (let y = ty; y <= ty + 1; y++) { const md = new Date(y, p.getMonth(), Math.min(p.getDate(), new Date(y, p.getMonth() + 1, 0).getDate())); d = ymd(md); if (d >= T) break; } }
    return { date: d, days: diffDays(T, d) };
  }
  W.cdNext = cdNext;
  /** A countdown's day label: "Today", "{n} days left" or "{n} days ago". */
  const cdLabel = n => (n === 0 ? TT("cdToday", "Today") : n > 0 ? TT("cdLeft", "{count, plural, one {# day left} other {# days left}}", { count: n }) : TT("cdAgo", "{count, plural, one {# day ago} other {# days ago}}", { count: -n }));
  const fmtPlural = (s, n) => I18n.format(s, { count: n });
  ROUTES.push(route => route === "countdowns" ? { kind: "tt-countdowns", title: TT("cdTitle", "Countdowns"), sub: TT("cdSub", "Days until, or since, the dates that matter."), noQuickAdd: true } : null);

  Object.assign(TTX._h, { cdLabel, cdNext, cds, fmtPlural });

  addStyle(`
  .tt-cd-form{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:14px}
  .tt-cd-form .lbl{flex:1 1 160px}
  .tt-cds{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
  .tt-cd{display:flex;align-items:center;gap:12px}
  .tt-cd-n{font-size:28px;font-weight:700;min-width:56px;text-align:center;color:var(--accent)}
  .tt-cd.past .tt-cd-n{color:var(--muted)} .tt-cd.now .tt-cd-n{color:var(--ok)}
  .tt-cd-t{display:flex;flex-direction:column;flex:1;min-width:0} .tt-cd-t b{overflow:hidden;text-overflow:ellipsis}
  `);
})();
