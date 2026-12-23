"use strict";
/* Trellis: billable time and the weekly timesheet (docs/benchmarks/GAPS-INDUSTRY.md row T27).
 *
 * What it is: tracked time can be billable. A project can carry an hourly rate (new project field `rate`); there is a
 * default rate and a currency code for everything else (new settings `billRate`, `billCur`). A task is billable when it
 * is marked so, or, left on "Project default", when its rate is above zero (new task field `billable`: true, false or
 * absent). The Worklog page gains a Timesheet: one week as a grid of tasks by days, with the hours of each cell to
 * edit, a row total, the billable amount, the week's totals, earlier / later week buttons and a CSV export. The
 * drawer's Time tracking section gains a Billable choice; project settings gain the hourly rate.
 * What loads it: the Lazy group "timetracking" (js/tasks/time-tracking.js; loaded when idle while Features → Worklog
 * and Finish day is on, and on first use), so it is no start-up code. Adds an AFTER entry (the Timesheet), a
 * DRAWER_AFTER entry (the Billable choice), a Plane.psSections entry (the rate) and the actions bill-week, bill-cell,
 * bill-task, bill-rate, bill-cur, bill-prate, bill-csv.
 * API: SP.billRate(task, projects, settings) → rate per hour; SP.isBillable(task, projects, settings) → boolean;
 * SP.weekOf(day, weekStart) → the first day of that week; SP.timesheet(tasks, projects, settings, start) →
 * {days, rows: [{id, title, project, billable, rate, secs, total, amount}], secs, total, billable, amount};
 * SP.timesheetCSV(sheet, currency) → text.
 * Tests: test/industry-gaps.smoke.js (IG-28), test/industry-gaps.test.js (IGU-23).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("bill.");
  const num = v => { const x = +v; return isFinite(x) && x > 0 ? x : 0; };
  const billRate = (t, projects, st) => num((projects[t.projectId] || {}).rate) || num(st.billRate);
  const isBillable = (t, projects, st) => (t.billable == null ? billRate(t, projects, st) > 0 : !!t.billable);
  /** The first day of the week that holds a day; weekStart is 0 (Sunday), 1 (Monday) or 6 (Saturday). */
  const weekOf = (day, weekStart) => SP.addDays(day, -((parseYmd(day).getDay() - weekStart + 7) % 7));
  /** One week of tracked time: a row per task with time in it, its seconds per day, and the billable amount. */
  function timesheet(tasks, projects, st, start) {
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => SP.addDays(start, i)), sheet = { days, rows: [], secs: days.map(() => 0), total: 0, billable: 0, amount: 0 };
    tasks.forEach(t => { const tsd = SP.tsdOf(t), secs = days.map(d => Math.max(0, tsd[d] || 0)), total = secs.reduce((a, b) => a + b, 0); if (!total) return;
      const billable = isBillable(t, projects, st), rate = billRate(t, projects, st), amount = billable ? Math.round(total / 3600 * rate * 100) / 100 : 0;
      sheet.rows.push({ id: t.id, title: t.title || "", project: (projects[t.projectId] || {}).name || "", billable, rate, secs, total, amount });
      secs.forEach((s, i) => { sheet.secs[i] += s; }); sheet.total += total; if (billable) { sheet.billable += total; sheet.amount += amount; } });
    sheet.rows.sort((a, b) => a.project.localeCompare(b.project) || a.title.localeCompare(b.title)); sheet.amount = Math.round(sheet.amount * 100) / 100;
    return sheet;
  }
  const hours = sec => String(Math.round(sec / 36) / 100);
  /** A timesheet as CSV text: a row per task, hours per day, the total, the rate and the amount; then the totals. */
  function timesheetCSV(sheet, cur) {
    const line = cells => cells.map(SP.csvCell).join(";");
    return [line(["Task", "Project", "Billable"].concat(sheet.days, ["Hours", "Rate", "Amount", "Currency"]))]
      .concat(sheet.rows.map(r => line([r.title, r.project, r.billable ? "yes" : "no"].concat(r.secs.map(hours), [hours(r.total), r.rate, r.amount, cur]))))
      .concat([line(["Total", "", ""].concat(sheet.secs.map(hours), [hours(sheet.total), "", sheet.amount, cur]))]).join("\n");
  }
  Object.assign(SP, { billRate, isBillable, weekOf, timesheet, timesheetCSV });
  const cur = () => String(S.settings.billCur || "").toUpperCase();
  /** An amount in the chosen currency, or a plain number when no currency code is set or the browser does not know it. */
  function money(v) {
    const c = cur();
    try { if (/^[A-Z]{3}$/.test(c)) return new Intl.NumberFormat(undefined, { style: "currency", currency: c }).format(v); } catch (e) { /* unknown code: the plain number */ }
    return v.toFixed(2) + (c ? " " + c : "");
  }
  const start = () => S.ui.billWeek || weekOf(today(), calWeekStart());
  const sheetNow = () => timesheet(all(), S.projects, S.settings, start());
  /** The Timesheet block of the Worklog page. */
  function block() {
    const sh = sheetNow(), wd = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
    return html`<div class="card bill-box"><div class="hstack bill-head"><div class="section-t">${T("title", "Timesheet")}</div><span class="chip bill-range">${fmtDate(sh.days[0])} – ${fmtDate(sh.days[6])}</span>
      <button class="btn sm" data-act="bill-week" data-v="-7" aria-label="${T("prev", "Earlier week")}">‹</button><button class="btn sm" data-act="bill-week" data-v="0">${L("vx.thisWeek")}</button><button class="btn sm" data-act="bill-week" data-v="7" aria-label="${T("next", "Later week")}">›</button>
      <span class="grow"></span><label class="lbl">${T("rate", "Default hourly rate")} <input type="number" min="0" step="any" class="ctl sm bill-n" data-act-change="bill-rate" value="${num(S.settings.billRate)}"></label>
      <label class="lbl">${T("cur", "Currency code")} <input class="ctl sm bill-n" maxlength="3" data-act-change="bill-cur" value="${cur()}"></label>
      <button class="btn sm" data-act="bill-csv" ${sh.rows.length ? "" : "disabled"}>${L("afd.csv")}</button></div>
      ${sh.rows.length ? html`<div class="sp-tw"><table class="sp-table bill-t"><thead><tr><th>${L("plx.task")}</th><th>${T("billable", "Billable")}</th>${sh.days.map(d => html`<th>${wd(d)}</th>`)}<th>${T("hours", "Hours")}</th><th>${T("amount", "Amount")}</th></tr></thead><tbody>
        ${sh.rows.map(r => html`<tr data-bill="${r.id}"><td><a href="#" data-act="open" data-id="${r.id}">${r.title}</a>${r.project ? html`<div class="muted pl-small">${r.project}</div>` : ""}</td>
          <td><input type="checkbox" data-act-change="bill-task" data-id="${r.id}" ${r.billable ? "checked" : ""} aria-label="${T("billableA", "“{title}” is billable", r)}"></td>
          ${r.secs.map((s, i) => html`<td><input type="number" min="0" max="24" step="any" class="ctl sm bill-cell" data-act-change="bill-cell" data-id="${r.id}" data-v="${sh.days[i]}" value="${s ? hours(s) : ""}" aria-label="${T("cellA", "Hours on {day} for “{title}”", { day: fmtDate(sh.days[i]), title: r.title })}"></td>`)}
          <td class="mono">${hours(r.total)}</td><td class="mono bill-amt">${r.billable ? money(r.amount) : "–"}</td></tr>`)}
        </tbody><tfoot><tr><th>${L("plx.total")}</th><th></th>${sh.secs.map(s => html`<th class="mono">${s ? hours(s) : ""}</th>`)}<th class="mono bill-total">${hours(sh.total)}</th><th class="mono bill-sum">${money(sh.amount)}</th></tr></tfoot></table></div>
        <div class="muted pl-small bill-note">${T("note", "{billable} of {total} hours are billable. A task with no rate of its own uses its project's rate, then the default.", { billable: hours(sh.billable), total: hours(sh.total) })}</div>`
      : html`<div class="muted bill-empty">${T("empty", "No tracked time in this week.")}</div>`}</div>`;
  }
  AFTER.push(m => { const body = document.getElementById("viewBody"); if (!m || m.kind !== "worklog" || !body) return; const old = body.querySelector(".bill-box"); if (old) old.remove(); body.insertAdjacentHTML("afterbegin", String(block())); });
  DRAWER_AFTER.push((t, dr) => { const box = t && dr && dr.querySelector(".sp-dr"); if (!box || box.querySelector(".bill-dr")) return;
    const v = t.billable == null ? "" : t.billable ? "1" : "0", rate = billRate(t, S.projects, S.settings);
    box.insertAdjacentHTML("beforeend", String(html`<label class="lbl bill-dr">${T("billable", "Billable")} <select class="ctl sm" data-act-change="bill-task" data-id="${t.id}"><option value="" ${v === "" ? "selected" : ""}>${rate > 0 ? T("defYes", "Project default (billable)") : T("defNo", "Project default (not billable)")}</option><option value="1" ${v === "1" ? "selected" : ""}>${L("afd.yes")}</option><option value="0" ${v === "0" ? "selected" : ""}>${L("edg.tpl.no")}</option></select></label>`)); });
  Plane.psSections.push(p => String(html`<section class="bill-ps"><h3>${T("ps", "Billing")}</h3><label class="lbl">${T("prate", "Hourly rate for this project's time (0: use the default rate)")} <input type="number" min="0" step="any" class="ctl sm bill-n" data-act-change="bill-prate" data-pid="${p.id}" value="${num(p.rate)}"></label></section>`));
  Object.assign(ACT, {
    "bill-week": el => { const d = +el.dataset.v; S.ui.billWeek = d ? SP.addDays(start(), d) : null; renderBody(); },
    "bill-cell": el => { const t = S.tasks[el.dataset.id], day = el.dataset.v; if (!t) return; const sec = Math.round(Math.min(24, num(el.value)) * 3600);
      SP._h.spAddSec(t, day, sec - (SP.tsdOf(t)[day] || 0)); saveTask(t); renderBody(); },
    "bill-task": el => { const t = S.tasks[el.dataset.id]; if (!t) return; const v = el.type === "checkbox" ? (el.checked ? "1" : "0") : el.value;
      updateTask(t.id, { billable: v === "" ? null : v === "1" }); renderBody(); },
    "bill-rate": el => { setSetting("billRate", num(el.value)); renderBody(); },
    "bill-cur": el => { setSetting("billCur", el.value.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase()); renderBody(); },
    "bill-prate": el => { const p = S.projects[el.dataset.pid]; if (!p) return; p.rate = num(el.value); saveProject(p); },
    "bill-csv": () => { const sh = sheetNow(); saveDownload("timesheet-" + sh.days[0] + ".csv", timesheetCSV(sh, cur()), "text/csv"); },
  });
  addStyle(`.bill-box{margin-bottom:14px}.bill-head{flex-wrap:wrap;gap:8px;margin-bottom:8px}.bill-head .grow{flex:1}.bill-n{width:90px}.bill-cell{width:64px;text-align:right}.bill-t td,.bill-t th{white-space:nowrap}.bill-t td:first-child{white-space:normal;min-width:160px}.bill-note{margin-top:6px}.bill-dr{margin-top:6px}`);
})();
