/* The plan an importer fills (ImportPlan; split out of js/io/importers.js, whose header gives its shape): a new plan, its areas,
 * projects, sections, tasks and steps made on first use, and its counts at the end. Pure: each function changes only the plan
 * it is given.
 * Loads lazily in the Lazy group "importers" (js/io/import-ui.js) before js/io/importers.js; Node: required by it.
 * Tests: test/importers.test.js, test/tracker-importers.test.js. */
globalThis.ImportPlan = (() => {
  "use strict";
  // ---------------------------------------------------------------- plan helpers
  function newPlan() {
    return { areas: [], projects: [], tasks: [], warnings: [], counts: {}, _a: new Map(), _p: new Map(), _n: 0 };
  }
  /** The plan's area with that name (case-insensitive), made on first use; returns its key. */
  function ensureArea(p, name) {
    const k = name.trim().toLowerCase();
    if (!p._a.has(k)) { const a = { key: "a" + (p.areas.length + 1), name: name.trim() }; p.areas.push(a); p._a.set(k, a); }
    return p._a.get(k).key;
  }
  /** Add a project to the plan (a new key, active, no sections) and return it. */
  function addProject(p, name, areaKey) {
    const pr = { key: "p" + (p.projects.length + 1), name: name.trim(), sections: [], status: "active" };
    if (areaKey) pr.areaKey = areaKey;
    p.projects.push(pr);
    return pr;
  }
  /** The plan's project with that name in that area, made on first use. */
  function ensureProject(p, name, areaKey) {
    const k = name.trim().toLowerCase();
    if (!p._p.has(k)) p._p.set(k, addProject(p, name, areaKey));
    const pr = p._p.get(k);
    if (areaKey && !pr.areaKey) pr.areaKey = areaKey;
    return pr;
  }
  /** A plan project's section with that title, made on first use; returns its key. */
  function ensureSection(pr, title) {
    const k = title.trim().toLowerCase();
    let s = pr.sections.find((x) => x.title.toLowerCase() === k);
    if (!s) { s = { key: `${pr.key}-s${pr.sections.length + 1}`, title: title.trim() }; pr.sections.push(s); }
    return s.key;
  }
  /** Add a task with the importer defaults to the plan and return it. */
  function baseTask(p, title) {
    p._n++;
    return {
      key: "t" + p._n, title, notes: "", status: "inbox", cancelled: false, priority: 0,
      contexts: [], tags: [], energy: null, assignee: "", estimate: null,
      start: null, due: null, end: null, reviewAt: null, recurrence: null, reminders: [],
      steps: [], taskMode: "task", location: "", createdAt: null, completedAt: null,
    };
  }
  const addStep = (t, text, done) => t.steps.push({ id: `${t.key}-c${t.steps.length + 1}`, text, done: !!done });
  const appendNotes = (t, text) => { if (text) t.notes = t.notes ? t.notes + "\n\n" + text : text; };

  /** Fill a plan's counts and drop empty fields; returns the plan. */
  function finish(p) {
    delete p._a; delete p._p; delete p._n;
    p.counts = {
      projects: p.projects.length, tasks: p.tasks.length, areas: p.areas.length,
      sections: p.projects.reduce((n, x) => n + x.sections.length, 0),
      steps: p.tasks.reduce((n, t) => n + (t.steps ? t.steps.length : 0), 0),
    };
    return p;
  }
  function locList(locs) {
    const shown = locs.slice(0, 5).join(", ");
    return locs.length > 5 ? `${shown} (+${locs.length - 5} more)` : shown;
  }

  /** Header name (lower case, trimmed) → column index for a CSV header row. */
  function headerIndex(row) {
    const idx = {};
    row.forEach((h, i) => { const k = String(h).trim().toLowerCase(); if (k && !(k in idx)) idx[k] = i; });
    return idx;
  }

  return { newPlan, ensureArea, addProject, ensureProject, ensureSection, baseTask, addStep, appendNotes, finish, locList, headerIndex };
})();
if (!globalThis.window) module.exports = globalThis.ImportPlan;
