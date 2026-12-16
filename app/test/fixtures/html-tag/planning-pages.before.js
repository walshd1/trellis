/* Fixture for app/test/html-tag.smoke.js (HT-69): js/tasks/planning-pages.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* The Forecast (OmniFocus day strip: overdue, a day's tasks and events) and Projects outline (projects → action groups →
 * actions) pages of js/tasks/planning.js. Loads lazily (lazy, loaded by js/tasks/planning.js Lazy.group("pnpages")), not at
 * start-up: when the browser is idle, or on first use (Lazy.body "outline"; BODY.forecast is a lazyBody entry in planning.js,
 * this file sets LZ_BODY.forecast). Uses planning.js's top-level helpers (FC_DAYS, FLOW_L, PN).
 * Tests: test/r10-tasks.smoke.js, test/things-of.smoke.js, test/startup-split.test.js. */
"use strict";
/** The Forecast data (a top-level declaration, so a global as before; test/extension-order.smoke.js XO-21): open tasks by day from today for FC_DAYS days, overdue ones and calendar events (Pipes "forecast" adds more). */
function forecastData() {
  const T = today(); const end = addDays(T, FC_DAYS - 1);
  const ts = heldOut(areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference"));
  const evs = typeof listCalEvents === "function" && typeof calEventsHaveSource === "function" && calEventsHaveSource() ? listCalEvents(T, end) : [];
  const rep = S.settings.upcomingRepeats === false || typeof Recur === "undefined" ? [] : ts.filter(t => t.recurrence && !t.recurrence.paused).flatMap(t => Recur.occurrences(t, addDays(T, 1), end, 20).map(d => ({ t, d: dateOf(d) })));
  const day = d => ({
    due: ts.filter(t => t.due && dateOf(t.due) === d), planned: ts.filter(t => t.planned && Engine.plannedDay(t, T) === d && !(t.due && dateOf(t.due) === d)),
    defer: ts.filter(t => t.start && dateOf(t.start) === d), repeats: rep.filter(x => x.d === d).map(x => x.t),
    events: typeof calEventsOn === "function" ? calEventsOn(d, evs) : [],
  });
  const past = ts.filter(t => t.due && dateOf(t.due) < T);
  return Pipes.run("forecast", { T, end, day, past }); // js/projects/tags.js: the forecast tag
}
{
  LZ_BODY["forecast"] = () => {
    const F = forecastData(); const sel = S.ui.fcDay || F.T;
    const cell = (d, label, top, n, parts, extra) => `<button type="button" class="fc-day ${sel === d ? "on" : ""} ${extra || ""}" data-act="fc-day" data-v="${esc(d)}" aria-pressed="${sel === d}" title="${esc(parts.join(" · "))}"><span class="fc-wd">${esc(top)}</span><b class="fc-num">${esc(label)}</b><span class="fc-n ${n ? "" : "zero"}">${n || "–"}</span><span class="fc-dots">${parts.map(p => `<i class="fc-dot fc-${p.split(" ")[1]}"></i>`).join("")}</span></button>`;
    let strip = cell("past", "!", PN("plan.pastDue", "Past"), F.past.length, F.past.length ? [`${F.past.length} due`] : [], F.past.length ? "fc-over" : "");
    for (let i = 0; i < FC_DAYS; i++) {
      const d = addDays(F.T, i); const x = F.day(d); const dt = parseYmd(d);
      const parts = [x.due.length && I7("fcDue", "{n} due", { n: x.due.length }), x.planned.length && I7("fcPlanned", "{n} planned", { n: x.planned.length }), x.defer.length && I7("fcDefer", "{n} defer", { n: x.defer.length }), x.repeats.length && I7("fcRepeat", "{n} repeat", { n: x.repeats.length }), x.events.length && I7("fcEvents", "{n} events", { n: x.events.length })].filter(Boolean);
      strip += cell(d, String(dt.getDate()), i === 0 ? PN("plan.today", "Today") : dt.toLocaleDateString(undefined, { weekday: "short" }), x.due.length + x.planned.length + x.defer.length + x.repeats.length + x.events.length, parts, i === 0 ? "fc-today" : "");
    }
    let h = `<div class="fc-strip-wrap"><div class="fc-strip" role="group" aria-label="${esc(PN("plan.forecastDays", "Days"))}">${strip}</div></div>`;
    if (sel === "past") return h + (F.past.length ? groupHTML(esc(PN("plan.pastDueH", "Past due")), F.past.sort(byDefault), { cls: "overdue" }) : emptyHTML("forecast", PN("plan.nothingPast", "Nothing past due"), PN("plan.nothingPastText", "Every deadline is still ahead.")));
    const x = F.day(sel);
    h += `<h2 class="fc-h">${esc(sel === F.T ? PN("plan.today", "Today") : fmtDate(sel))} <span class="muted">${esc(calLong(sel, { weekday: "long", month: "long", day: "numeric" }))}</span></h2>`;
    if (sel === F.T && F.past.length) h += groupHTML(esc(PN("plan.pastDueH", "Past due")), F.past.sort(byDefault), { cls: "overdue", key: "fc-past", collapsed: true });
    if (x.events.length && typeof calEventRow === "function") h += `<div class="group"><div class="group-h">${ic("cal")}${esc(PN("plan.events", "Calendar"))}<span class="n">${x.events.length}</span></div><div class="list ev-list" role="list">${x.events.map(e => calEventRow(e, sel)).join("")}</div></div>`;
    h += groupHTML(esc(PN("plan.dueH", "Due")), x.due.sort(byDefault));
    h += groupHTML(esc(PN("plan.plannedH", "Planned")), x.planned.sort(byDefault));
    h += groupHTML(esc(PN("plan.deferH", "Becomes available")), x.defer.sort(byDefault));
    if (x.repeats.length) h += `<div class="group"><div class="group-h">${ic("repeat")}${esc(PN("plan.repeatsH", "Repeats"))}<span class="n">${x.repeats.length}</span></div>${x.repeats.map(t => ghostRowHTML(t, sel)).join("")}</div>`;
    if (!x.due.length && !x.planned.length && !x.defer.length && !x.events.length && !x.repeats.length) h += emptyHTML("forecast", PN("plan.nothingDay", "Nothing on this day"), PN("plan.nothingDayText", "Pick another day in the strip, or add a task due on this day above."));
    return h + onboarding();
  };
  BODY.outline = () => {
    const c = ctx(); const later = Engine.laterMap(S.projects, all(), c); const mode = availMode("outline"); const f = pfocus();
    const live = areaFiltered(all());
    const projs = activeProjects().filter(p => !f || projectInFocus(p, f));
    const kidsOf = id => projs.filter(p => (p.parentId || null) === id).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name));
    const roots = projs.filter(p => !p.parentId || !projs.some(x => x.id === p.parentId));
    const node = (p, depth) => {
      const all0 = live.filter(t => t.projectId === p.id);
      const shown = Engine.availabilityFilter(all0, mode, c, later, S.projects);
      const secIdx = new Map((p.sections || []).map((s, i) => [s.id, i]));
      shown.sort((a, b) => (secIdx.has(a.sectionId) ? secIdx.get(a.sectionId) : 1e6) - (secIdx.has(b.sectionId) ? secIdx.get(b.sectionId) : 1e6) || (a.order ?? 1e9) - (b.order ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0));
      const key = "olp-" + p.id; const open = S.ui.expanded[key] !== false;
      const nAvail = all0.filter(t => Engine.isAvailable(t, c, later)).length, nOpen = all0.filter(t => isOpen(t) && t.status !== "reference").length;
      const deferred = Engine.projectDeferredUntil(p, S.projects, c);
      const chips = [`<span class="chip">${esc(PN("plan.flow." + (p.flow || "parallel"), FLOW_L[p.flow || "parallel"] || p.flow))}</span>`,
        p.status !== "active" ? `<span class="chip warnchip">${esc(p.status === "waiting" ? PN("plan.onHold", "On hold") : PN("plan.somedayChip", "Someday"))}</span>` : "",
        deferred ? `<span class="chip">${ic("play")}${esc(PN("plan.deferredUntil", "Deferred until {day}", { day: fmtDate(deferred) }))}</span>` : "",
        p.due ? `<span class="chip">${ic("today")}${esc(PN("plan.dueOn", "Due {day}", { day: fmtDate(p.due) }))}</span>` : "",
        p.recurrence ? `<span class="chip" title="${esc(Recur.describe(p.recurrence))}">${ic("repeat")}${esc(PN("plan.repeats", "Repeats"))}</span>` : ""].join("");
      let body = "";
      if (open) {
        const groups = new Map(); shown.forEach(t => { const k = secIdx.has(t.sectionId) ? t.sectionId : ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
        groups.forEach((ts, k) => { const s = (p.sections || []).find(x => x.id === k); body += (s ? `<div class="ol-sec">${esc(s.title || s.name || PN("plan.untitledSection", "Untitled section"))}</div>` : "") + listHTML(ts, t => ({ noProject: true, later: !Engine.isAvailable(t, c, later) })); });
        if (!shown.length) body += `<p class="muted pad ol-none">${esc(mode === "available" ? PN("plan.noneAvail", "Nothing available right now.") : PN("plan.noneLeft", "No open actions."))}</p>`;
        kidsOf(p.id).forEach(k => { body += node(k, depth + 1); });
      }
      return `<div class="ol-proj" data-proj="${esc(p.id)}" style="--depth:${depth}"><div class="ol-ph"><button type="button" class="twisty ${open ? "open" : ""}" data-act="twist" data-v="${esc(key)}" data-default="open" aria-expanded="${open}" aria-label="${esc(PN("plan.toggleProject", "Show or hide this project's actions"))}">${ic("arrowr")}</button><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span><button type="button" class="ol-pname" data-act="nav" data-route="project-${esc(p.id)}">${esc(p.name)}</button><span class="ol-cnt muted">${esc(PN("plan.counts", "{a} available · {o} open", { a: nAvail, o: nOpen }))}</span><span class="ol-chips">${chips}</span><button type="button" class="btn sm ol-focus" data-act="pf-project" data-v="${esc(p.id)}" title="${esc(PN("plan.focusThis", "Focus on this project"))}">${ic("scope")}</button></div><div class="ol-pb">${body}</div></div>`;
    };
    const areas = visibleAreas(); let h = "";
    areas.forEach(a => { const rs = roots.filter(p => p.areaId === a.id); if (rs.length) h += `<div class="ol-area"><div class="ol-ah">${ic("area")}${esc(a.name)}</div>${rs.map(p => node(p, 0)).join("")}</div>`; });
    const loose = roots.filter(p => !p.areaId || !areaById(p.areaId)); if (loose.length) h += `<div class="ol-area"><div class="ol-ah">${esc(areas.length ? PN("plan.noArea", "No area") : PN("plan.projects", "Projects"))}</div>${loose.map(p => node(p, 0)).join("")}</div>`;
    const single = Engine.availabilityFilter(live.filter(t => !t.projectId && t.status !== "inbox"), mode, c, later, S.projects).filter(t => !f);
    if (single.length) h += groupHTML(esc(PN("plan.single", "Single actions (no project)")), single.sort(byDefault), { key: "ol-single", collapsed: true });
    return (h || emptyHTML("outline", PN("plan.noProjectsH", "No projects"), f ? PN("plan.noFocusProjects", "Nothing in focus matches. Change or clear the focus.") : PN("plan.noProjectsText", "Create a project to see it here."))) + onboarding();
  };
}
