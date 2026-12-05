/* Public holidays, holiday-aware workday repeats; the drawer's Inbox section, skip holidays, workspace (pure: OrgX; prefix ox).
 * Loads at start-up (an index.html script).
 * ACT handlers: ox-hol-country, form:ox-hol-add, ox-hol-del, ox-skip-hol. Registers: DRAWER_SECTIONS,
 *   SETTINGS_SECTIONS, COMPLETE_HOOKS. Settings written: holidayCountry, holidayDates.
 * Tests: org-extra.smoke.js.
 */
"use strict";
(() => {
  // dup-ok: Node-required by test/org-extra.test.js (no core.js there)
  const pad2 = n => String(n).padStart(2, "0");
  // dup-ok: Node-required by test/org-extra.test.js (no core.js there)
  const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const parse = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  /** Gregorian Easter Sunday (anonymous Gregorian algorithm). */
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  /** nth weekday of a month (m 0-based, wd 0=Sun); n = -1 → the last one. */
  function nthWeekday(y, m, wd, n) {
    if (n > 0) { const first = new Date(y, m, 1); return new Date(y, m, 1 + ((wd - first.getDay() + 7) % 7) + 7 * (n - 1)); }
    const last = new Date(y, m + 1, 0); return new Date(y, m, last.getDate() - ((last.getDay() - wd + 7) % 7));
  }
  const fixed = (m, d) => y => new Date(y, m - 1, d);
  const E = off => y => addD(easter(y), off);
  const N = (m, wd, n) => y => nthWeekday(y, m - 1, wd, n);
  // obs: "us" = Saturday → Friday, Sunday → Monday; "sub" = weekend (or a clash) → next free weekday; from = first year
  const COUNTRIES = {
    US: { name: "United States", rules: [[fixed(1, 1), "us"], [N(1, 1, 3)], [N(2, 1, 3)], [N(5, 1, -1)], [fixed(6, 19), "us", 2021], [fixed(7, 4), "us"], [N(9, 1, 1)], [N(10, 1, 2)], [fixed(11, 11), "us"], [N(11, 4, 4)], [fixed(12, 25), "us"]] },
    GB: { name: "United Kingdom (England and Wales)", rules: [[fixed(1, 1), "sub"], [E(-2)], [E(1)], [N(5, 1, 1)], [N(5, 1, -1)], [N(8, 1, -1)], [fixed(12, 25), "sub"], [fixed(12, 26), "sub"]] },
    CA: { name: "Canada (federal)", rules: [[fixed(1, 1), "sub"], [E(-2)], [y => { const d = new Date(y, 4, 24); return addD(d, -((d.getDay() + 6) % 7)); }], [fixed(7, 1), "sub"], [N(9, 1, 1)], [fixed(9, 30), "sub", 2021], [N(10, 1, 2)], [fixed(11, 11), "sub"], [fixed(12, 25), "sub"], [fixed(12, 26), "sub"]] },
    AU: { name: "Australia (national)", rules: [[fixed(1, 1), "sub"], [fixed(1, 26), "sub"], [E(-2)], [E(1)], [fixed(4, 25)], [N(6, 1, 2)], [fixed(12, 25), "sub"], [fixed(12, 26), "sub"]] },
    DE: { name: "Germany (national)", rules: [[fixed(1, 1)], [E(-2)], [E(1)], [fixed(5, 1)], [E(39)], [E(50)], [fixed(10, 3)], [fixed(12, 25)], [fixed(12, 26)]] },
    FR: { name: "France", rules: [[fixed(1, 1)], [E(1)], [fixed(5, 1)], [fixed(5, 8)], [E(39)], [E(50)], [fixed(7, 14)], [fixed(8, 15)], [fixed(11, 1)], [fixed(11, 11)], [fixed(12, 25)]] },
    ES: { name: "Spain (national)", rules: [[fixed(1, 1)], [fixed(1, 6)], [E(-2)], [fixed(5, 1)], [fixed(8, 15)], [fixed(10, 12)], [fixed(11, 1)], [fixed(12, 6)], [fixed(12, 8)], [fixed(12, 25)]] },
    NL: { name: "Netherlands", rules: [[fixed(1, 1)], [E(1)], [y => { const d = new Date(y, 3, 27); return d.getDay() === 0 ? new Date(y, 3, 26) : d; }], [E(39)], [E(50)], [fixed(12, 25)], [fixed(12, 26)]] },
  };
  const memo = {};
  /** Public holidays of `country` falling in `year` (observed days included). */
  function holidays(country, year) {
    const C = COUNTRIES[country]; if (!C) return new Set();
    const key = country + year; if (memo[key]) return memo[key];
    const out = new Set();
    [year - 1, year, year + 1].forEach(y => {
      const set = new Set(); const subs = [];
      C.rules.forEach(([fn, obs, from]) => { if (from && y < from) return; const d = fn(y); if (obs === "sub") subs.push(d); else { set.add(ymd(d)); if (obs === "us") { if (d.getDay() === 6) set.add(ymd(addD(d, -1))); if (d.getDay() === 0) set.add(ymd(addD(d, 1))); } } });
      subs.sort((a, b) => a - b).forEach(d => { // the day itself, then a substitute weekday when it falls on a weekend or another holiday
        const clash = set.has(ymd(d)); set.add(ymd(d)); let s = d;
        if (d.getDay() === 0 || d.getDay() === 6 || clash) { do { s = addD(s, 1); } while (s.getDay() === 0 || s.getDay() === 6 || set.has(ymd(s))); set.add(ymd(s)); }
      });
      set.forEach(x => { if (+x.slice(0, 4) === year) out.add(x); });
    });
    return (memo[key] = out);
  }
  /** Country code from a locale ("en-US" → "US", "de" → "DE"), or "" when there are no bundled rules for it. */
  function holidayCountryFor(locale) {
    const m = /^([a-z]{2,3})(?:[-_]([A-Za-z]{2}))?/i.exec(String(locale || "")); if (!m) return "";
    const region = (m[2] || "").toUpperCase(); if (COUNTRIES[region]) return region;
    if (region === "UK") return "GB";
    return region ? "" : ({ de: "DE", fr: "FR", es: "ES", nl: "NL" }[m[1].toLowerCase()] || "");
  }
  /** cfg {country, dates: ["YYYY-MM-DD" | "MM-DD" (every year)]} */
  function isHoliday(date, cfg = {}) {
    const d = String(date).slice(0, 10);
    if ((cfg.dates || []).some(x => x === d || (/^\d{2}-\d{2}$/.test(x) && d.slice(5) === x))) return true;
    return !!cfg.country && holidays(cfg.country, +d.slice(0, 4)).has(d);
  }
  /** "Every weekday" (weekly on Mon–Fri) repeats are workday repeats; any rule can opt in with skipHolidays: true. */
  function isWorkdayRule(r) {
    if (!r) return false; if (r.skipHolidays === true) return true; if (r.skipHolidays === false) return false;
    return r.freq === "week" && (r.interval || 1) === 1 && Array.isArray(r.byDay) && r.byDay.length === 5 && [1, 2, 3, 4, 5].every(x => r.byDay.includes(x));
  }
  const DATE_FIELDS = ["due", "start", "planned", "end", "reviewAt"];
  /** Move every date field by `days` (date-only stays date-only, times kept). Returns a patch. */
  function shiftDates(t, days) {
    const out = {};
    DATE_FIELDS.forEach(k => { const v = t[k]; if (!v) return; out[k] = ymd(addD(parse(v), days)) + String(v).slice(10); });
    return out;
  }
  /** For the next instance of a workday repeat that landed on a holiday: how far to move it (to the next allowed day). */
  function skipHolidays(t, cfg = {}) {
    const r = t && t.recurrence; if (!isWorkdayRule(r)) return null;
    const anchor = t.due || t.planned || t.start; if (!anchor) return null;
    const from = String(anchor).slice(0, 10); if (!isHoliday(from, cfg)) return null;
    const allowed = r.freq === "week" && Array.isArray(r.byDay) && r.byDay.length ? r.byDay : [1, 2, 3, 4, 5];
    let d = parse(from), n = 0;
    do { d = addD(d, 1); n++; } while (n < 370 && (!allowed.includes(d.getDay()) || isHoliday(ymd(d), cfg)));
    return n >= 370 ? null : { delta: n, from, to: ymd(d) };
  }
  const api = { easter, nthWeekday, holidays, COUNTRIES, holidayCountryFor, isHoliday, isWorkdayRule, shiftDates, skipHolidays, ymd };
  Object.assign(this.document ? OrgX : this, api); // this: window, or exports in Node
})();

(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, blurBody, liveInboxSecs, moveSelHTML, multi, wsOf } = OrgWs._h;
  /* 8. Holiday-aware workday repeats (TickTick) */
  function holCfg() {
    const st = S.settings; let c = st.holidayCountry;
    if (c === undefined || c === null || c === "" || c === "auto") { try { c = OrgX.holidayCountryFor(navigator.language || ""); } catch (e) { c = ""; } }
    if (c === "none" || !OrgX.COUNTRIES[c]) c = "";
    return { country: c, dates: Array.isArray(st.holidayDates) ? st.holidayDates : [] };
  }
  window.holidayConfig = holCfg;
  const holName = () => { const c = holCfg().country; return c ? OrgX.COUNTRIES[c].name : IT("holCustomOnly", "your own dates"); };
  COMPLETE_HOOKS.push((t, nxt) => {
    if (!nxt) return; const r = OrgX.skipHolidays(nxt, holCfg()); if (!r) return;
    Object.assign(nxt, OrgX.shiftDates(nxt, r.delta)); saveTask(nxt); remindersChanged(nxt);
    toast(IT("holMoved", "The next one falls on a holiday, so it moved to {when}", { when: fmtDate(r.to) }));
  });
  ACT["ox-hol-country"] = el => { S.settings.holidayCountry = el.value; saveSettings(); renderBody(); };
  ACT["form:ox-hol-add"] = f => { const v = f.d.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return; const yearly = f.yearly && f.yearly.checked; const x = yearly ? v.slice(5) : v; const list = (S.settings.holidayDates || []).filter(d => d !== x).concat([x]).sort(); S.settings.holidayDates = list; saveSettings(); blurBody(); };
  ACT["ox-hol-del"] = (el, e, c) => { S.settings.holidayDates = (S.settings.holidayDates || []).filter(d => d !== c.v); saveSettings(); renderBody(); };
  SETTINGS_SECTIONS.push({ id: "ox-hol", title: () => IT("holTitle", "Holidays and workdays"), html: () => {
    const st = S.settings; const cur = st.holidayCountry || "auto"; const auto = OrgX.holidayCountryFor(navigator.language || "");
    const y = +today().slice(0, 4); const cfg = holCfg(); const up = cfg.country ? [...OrgX.holidays(cfg.country, y), ...OrgX.holidays(cfg.country, y + 1)].filter(d => d >= today()).sort().slice(0, 6) : [];
    return `<p class="muted ox-small">${esc(IT("holHelp", "“Every weekday” repeats (and any repeat with Skip public holidays on) skip these days: the next occurrence moves to the following workday."))}</p>
      <div class="fl-grid"><label class="lbl">${esc(IT("holCountry", "Holiday calendar"))}<select class="ctl" data-act-change="ox-hol-country"><option value="auto" ${cur === "auto" ? "selected" : ""}>${esc(IT("holAuto", "Automatic ({name})", { name: auto ? I7s(OrgX.COUNTRIES[auto].name) : IT("none", "None") }))}</option><option value="none" ${cur === "none" ? "selected" : ""}>${esc(IT("holOff", "None (only my dates)"))}</option>${Object.keys(OrgX.COUNTRIES).map(k => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(I7s(OrgX.COUNTRIES[k].name))}</option>`).join("")}</select></label></div>
      ${up.length ? `<p class="muted ox-small">${esc(IT("holNext", "Next: {list}", { list: up.map(d => fmtDate(d)).join(", ") }))}</p>` : ""}
      <form class="fl-inline" data-form="ox-hol-add"><input class="ctl sm" type="date" name="d" aria-label="${esc(IT("holAddDate", "Holiday date"))}"><label class="switch"><input type="checkbox" name="yearly"><span>${esc(IT("holYearly", "Every year"))}</span></label><button class="btn sm">${ic("plus")}${esc(IT("holAdd", "Add a day off"))}</button></form>
      ${(st.holidayDates || []).length ? `<div class="ox-chips">${st.holidayDates.map(d => `<span class="chip">${esc(/^\d{2}-\d{2}$/.test(d) ? IT("holEvery", "{date} every year", { date: d }) : d)}<button type="button" class="icon-btn sm" data-act="ox-hol-del" data-v="${esc(d)}" aria-label="${esc(IT("holDel", "Remove {date}", { date: d }))}">${ic("x")}</button></span>`).join("")}</div>` : ""}`;
  } });


  /* 7. Drawer: workspace, Inbox section, skip holidays */
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    let h = "";
    if (t.status === "inbox" && !t.projectId && liveInboxSecs().length) h += `<label class="lbl">${esc(IT("isecField", "Inbox section"))}<select class="ctl sm" data-act-change="ox-isec-pick" data-id="${esc(t.id)}"><option value="">${esc(IT("isecNone", "No section"))}</option>${liveInboxSecs().map(s => `<option value="${esc(s.id)}" ${t.sectionId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>`;
    if (t.recurrence) { const on = OrgX.isWorkdayRule(t.recurrence); h += `<label class="switch ox-hol-sw"><input type="checkbox" data-act-change="ox-skip-hol" data-id="${esc(t.id)}" ${on ? "checked" : ""}><span>${esc(IT("holSkip", "Skip public holidays"))}<div class="sub muted ox-small">${esc(holCfg().country || (S.settings.holidayDates || []).length ? IT("holSkipSub", "The next occurrence moves past holidays ({name}).", { name: holName() }) : IT("holSkipNone", "Pick a holiday calendar in Settings → Calendar."))}</div></span></label>`; }
    if (multi()) h += moveSelHTML("task", t.id, wsOf(t));
    return h ? `<div class="ox-drawer">${h}</div>` : "";
  });
  ACT["ox-skip-hol"] = el => { const t = S.tasks[el.dataset.id]; if (!t || !t.recurrence) return; t.recurrence = Object.assign({}, t.recurrence, { skipHolidays: !!el.checked }); saveTask(t); };

  addStyle(`
  .ox-drawer{display:flex;flex-direction:column;gap:8px;margin-top:8px}
  .ox-chips{display:flex;gap:6px;flex-wrap:wrap}.ox-chips .chip{display:inline-flex;align-items:center;gap:4px}
  `);
})();
