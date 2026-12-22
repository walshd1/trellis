/* Settings → Calendar → Holidays and workdays (prefix ox, part of OrgWs): the section's HTML and its handlers (ACT
 * ox-hol-country, form:ox-hol-add, ox-hol-del). Skipping holidays in repeats stays at start-up in
 * js/calendar/holiday-repeats.js, which shares holidayConfig through Lazy.ctx("ox-hol"). Loads lazily: the Lazy group "ox-hol"
 * (js/calendar/holiday-repeats.js), when Settings first draws the section or one of its actions runs. Tests:
 * test/org-extra.smoke.js, test/calendar-lazy.smoke.js. */
"use strict";
(function () {
  const { IT, blurBody } = OrgWs._h;
  const C = Lazy.ctx("ox-hol");
  const { holCfg } = C;
  ACT["ox-hol-country"] = el => { setSetting("holidayCountry", el.value); renderBody(); };
  ACT["form:ox-hol-add"] = f => { const v = f.d.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return; const yearly = f.yearly && f.yearly.checked; const x = yearly ? v.slice(5) : v; const list = (S.settings.holidayDates || []).filter(d => d !== x).concat([x]).sort(); setSetting("holidayDates", list); blurBody(); };
  ACT["ox-hol-del"] = (el, e, c) => { setSetting("holidayDates", (S.settings.holidayDates || []).filter(d => d !== c.v)); renderBody(); };
  C["ox-hol"] = () => {
    const st = S.settings; const cur = st.holidayCountry || "auto"; const auto = OrgX.holidayCountryFor(navigator.language || "");
    const y = +today().slice(0, 4); const cfg = holCfg(); const up = cfg.country ? [...OrgX.holidays(cfg.country, y), ...OrgX.holidays(cfg.country, y + 1)].filter(d => d >= today()).sort().slice(0, 6) : [];
    return `<p class="muted ox-small">${esc(IT("holHelp", "“Every weekday” repeats (and any repeat with Skip public holidays on) skip these days: the next occurrence moves to the following workday."))}</p>
      <div class="fl-grid"><label class="lbl">${esc(IT("holCountry", "Holiday calendar"))}<select class="ctl" data-act-change="ox-hol-country"><option value="auto" ${cur === "auto" ? "selected" : ""}>${esc(IT("holAuto", "Automatic ({name})", { name: auto ? I7s(OrgX.COUNTRIES[auto].name) : IT("none", "None") }))}</option><option value="none" ${cur === "none" ? "selected" : ""}>${esc(IT("holOff", "None (only my dates)"))}</option>${Object.keys(OrgX.COUNTRIES).map(k => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(I7s(OrgX.COUNTRIES[k].name))}</option>`).join("")}</select></label></div>
      ${up.length ? `<p class="muted ox-small">${esc(IT("holNext", "Next: {list}", { list: up.map(d => fmtDate(d)).join(", ") }))}</p>` : ""}
      <form class="fl-inline" data-form="ox-hol-add"><input class="ctl sm" type="date" name="d" aria-label="${esc(IT("holAddDate", "Holiday date"))}"><label class="switch"><input type="checkbox" name="yearly"><span>${esc(IT("holYearly", "Every year"))}</span></label><button class="btn sm">${ic("plus")}${esc(IT("holAdd", "Add a day off"))}</button></form>
      ${(st.holidayDates || []).length ? `<div class="ox-chips">${st.holidayDates.map(d => `<span class="chip">${esc(/^\d{2}-\d{2}$/.test(d) ? IT("holEvery", "{date} every year", { date: d }) : d)}<button type="button" class="icon-btn sm" data-act="ox-hol-del" data-v="${esc(d)}" aria-label="${esc(IT("holDel", "Remove {date}", { date: d }))}">${ic("x")}</button></span>`).join("")}</div>` : ""}`;
  };

  addStyle(`
  .ox-chips{display:flex;gap:6px;flex-wrap:wrap}.ox-chips .chip{display:inline-flex;align-items:center;gap:4px}
  `);
})();
