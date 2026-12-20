/* Fixture for app/test/html-tag.smoke.js (HT-81): js/objects/objects-dates.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Dates as objects (object-model wave, item 5; prefix om): route date-<YYYY-MM-DD> lists what was created, edited, due or dated,
 * and mentioned that day, with links to the days around it. Part of the object-model UI: js/objects/objects-ui.js loads first and
 * OM.ui() (js/objects/objects.js) loads this file with it, on first use. Tests: test/objects.smoke.js (OBJ-xx). */
"use strict";
(() => {
  const U = OMUI;
  const { M, IT, ico, fdate } = U.h;
  /** Every object with its dates for the day index: created, modified, its edit times (task activity, page history), the dates on it (a task's due / start / planned / end, a project's due / start, date properties) and its text for mentions. */
  function dayObjects() {
    const dateProps = OM.props().filter(f => f.type === "date").map(f => f.id);
    return OM.objects().map(rw => { const r = rw.rec; const dates = rw.coll === "tasks" ? [r.due, r.start, r.planned, r.end] : rw.coll === "projects" ? [r.due, r.start] : []; dateProps.forEach(id => { const v = (r.cf || {})[id]; if (v) dates.push(v); });
      const edits = rw.coll === "tasks" ? (r.activity || []).map(a => a.at) : (r.hist || []).map(h => h.at); return { id: rw.id, created: r.createdAt, modified: r.updatedAt, edits: edits.filter(Boolean), dates: dates.filter(Boolean), text: rw.coll === "tasks" ? r.notes : rw.coll === "pages" ? r.body : r.notes }; });
  }
  /** The page of a day (route date-<YYYY-MM-DD>): links to the days before and after, then sections for created, edited, due or dated and mentioned that day. @param {string} day YYYY-MM-DD */
  function dateBody(day) {
    const ix = M.dayIndex(dayObjects(), day); const prev = M.shiftDay(day, -1), next = M.shiftDay(day, 1);
    const sec = (title, ids) => `<section class="om-sec"><h3>${esc(title)} <span class="muted">${ids.length}</span></h3>${ids.length ? `<div class="list">${ids.map(OM.row).filter(Boolean).map(rw => `<div class="row" data-act="nav" data-route="${esc(OM.route(rw))}"><div class="row-main"><div class="row-title">${ico(OM.icon(rw))} ${esc(OM.title(rw))}</div><div class="row-meta"><span>${esc((OM.type(OM.typeIdOf(rw.rec, rw.coll)) || {}).name || "")}</span></div></div></div>`).join("")}</div>` : `<p class="muted">${esc(IT("nothingDay", "Nothing."))}</p>`}</section>`;
    const first = parseYmd(day.slice(0, 7) + "-01"); const ws = calWeekStart(); const lead = (first.getDay() - ws + 7) % 7; const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    let mini = ""; for (let k = 0; k < lead; k++) mini += `<span></span>`; for (let d = 1; d <= n; d++) { const k = day.slice(0, 7) + "-" + String(d).padStart(2, "0"); mini += `<button type="button" class="om-md ${k === day ? "on" : ""} ${k === today() ? "now" : ""}" data-act="nav" data-route="date-${k}" aria-label="${esc(fmtDate(k))}">${d}</button>`; }
    const daily = (() => { try { const p = Object.values(Store.all("pages")).find(x => x && !x.deletedAt && x.daily === day); return p ? `<button type="button" class="btn sm" data-act="nav" data-route="page-${esc(p.id)}">${ic("w11nday")}${esc(LX("w11n.stDaily", "Daily note"))}</button>` : `<button type="button" class="btn sm" data-act="nav" data-route="w11n-day-${day}">${ic("w11nday")}${esc(LX("w11n.stDaily", "Daily note"))}</button>`; } catch (e) { return ""; } })();
    return `<div class="hstack om-dnav"><button type="button" class="btn sm" data-act="nav" data-route="date-${prev}" aria-label="${esc(LX("w11n.prevDay", "Previous day"))}">‹ ${esc(fdate(prev))}</button><button type="button" class="btn sm" data-act="nav" data-route="date-${today()}">${esc(LX("afd.today", "Today"))}</button><button type="button" class="btn sm" data-act="nav" data-route="date-${next}" aria-label="${esc(LX("w11n.nextDay", "Next day"))}">${esc(fdate(next))} ›</button>${daily}</div>
      <div class="om-dgrid"><div>${sec(LX("dx.ed.p.created", "Created"), ix.created)}${sec(IT("dEdited", "Edited"), ix.edited)}${sec(IT("dDue", "Due or dated"), ix.due)}${sec(IT("dMentioned", "Mentioned"), ix.mentioned)}</div><div class="card om-mini"><b>${esc(first.toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</b><div class="om-minig">${mini}</div></div></div>`;
  }
  U.dayIndex = day => M.dayIndex(dayObjects(), day);
  U.bodies["om-date"] = m => dateBody(m.day);

})();
