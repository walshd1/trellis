"use strict";
/* Trellis: filter queries over a task's history (docs/benchmarks/GAPS-INDUSTRY.md row T44).
 *
 * What it is: three more words in a filter or search query, answered from the task's own change log (task.activity,
 * the last 200 changes of its tracked fields, written by js/core/core-tasks.js and the state moves of js/plane/plane.js):
 *   was:<field>=<value>       the field had this value at some time, or has it now   was:state=Review   was:assignee="Dana K"
 *   changed:<field>           the field was changed at some time                      changed:due
 *   changed:<field>><date>    … after the date; < for before                          changed:state>2026-12-01
 *                             the date is YYYY-MM-DD or a number of days ago: 7d      changed:priority>7d
 * A state is named as the log wrote it (its name at the time), and a task that never had a state counts as having
 * been in the state its status stood for. Fields are the log's names (state, status, priority, due, planned, start, assignee, tags, title, points, estimate,
 * sectionId, cycleId, …), in any letter case; project stands for projectId. Values compare without regard to case; for tags and contexts
 * any one of the list counts. The words join the rest of the query with "and": they are taken out, the rest compiles
 * as before, and a task must pass both. They are not understood inside brackets or after "or".
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code: a filter
 * or search drawn before the group has loaded is drawn again once it has (no other view is redrawn). Adds a Layers "filter:compile" and "filter:search"
 * layer.
 * API: Plane.historyTerms(query) → {rest, terms}; Plane.historyMatch(task, term, now) → boolean.
 * Tests: test/industry-gaps.smoke.js (IG-44), test/industry-gaps.test.js (IGU-38).
 */
(function () {
  const P = Plane, DAY = 86400e3;
  const ATOM = /(^|\s)(was|changed):([a-z]+)(?:([=<>])("[^"]*"|\S+))?(?=\s|$)/gi;
  /** Take the history words out of a query: {rest: the query without them, terms: [{kind, field, op, value}]}. */
  function historyTerms(q) {
    const terms = [];
    const rest = String(q || "").replace(ATOM, (m, lead, kind, field, op, value) => { kind = kind.toLowerCase(); value = value == null ? "" : value.replace(/^"|"$/g, "");
      if (kind === "was" ? op !== "=" || !value : op === "=" || (op && !value)) return m; // not one of ours: left for the rest of the query
      field = field.toLowerCase(); terms.push({ kind, field: field === "project" ? "projectid" : field, op: op || "", value }); return lead; });
    return { rest: rest.replace(/\s+/g, " ").trim(), terms };
  }
  const low = v => String(v ?? "").toLowerCase().trim();
  const has = (v, want) => (Array.isArray(v) ? v.some(x => low(x) === want) : v != null && low(v) === want);
  /** The time a changed: bound names: a day (its start) or a number of days before now; NaN when it is neither. */
  const boundOf = (value, now) => (/^\d+d$/i.test(value) ? now - parseInt(value, 10) * DAY : /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(value + "T00:00:00").getTime() : NaN);
  /** Whether a task's history answers one term; see the file header. */
  function historyMatch(t, term, now) {
    const log = (Array.isArray(t.activity) ? t.activity : []).filter(a => a && low(a.field) === term.field);
    if (term.kind === "was") { const want = low(term.value), key = Object.keys(t).find(k => k.toLowerCase() === term.field); return (key && has(t[key], want)) || log.some(a => has(a.from, want) || has(a.to, want)); }
    if (!term.op) return log.length > 0;
    const at = boundOf(term.value, now); return log.some(a => (term.op === ">" ? a.at >= at : a.at < at));
  }
  Object.assign(P, { historyTerms, historyMatch });
  /** The layer around the filter compilers: compile the query without the history words, then test both. */
  const layer = (a, inner) => { const h = historyTerms(a[0]); if (!h.terms.length) return inner(a);
    const c = inner([h.rest, a[1]].concat([].slice.call(a, 2))), now = Date.now(), ok = t => h.terms.every(term => historyMatch(t, term, now));
    const bad = h.terms.filter(term => term.kind === "changed" && term.op && isNaN(boundOf(term.value, now))).map(term => "changed:" + term.field + term.op + term.value);
    return Object.assign({}, c, { test: t => (!h.rest || c.test(t)) && ok(t), errors: (c.errors || []).concat(bad) }, c.parts ? { parts: c.parts.map(p => Object.assign({}, p, { test: t => p.test(t) && ok(t) })) } : {}); };
  Layers.add("filter:compile", layer); Layers.add("filter:search", layer);
  if (S.search || /^filter-/.test(String(S.route || ""))) scheduleRender(); // a filter drawn before this file loaded did not know the words; other views are left alone
})();
