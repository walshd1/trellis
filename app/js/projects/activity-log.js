/* Activity log across projects, the feed and the Activity page's start-up stubs (Todoist 87, prefix ox, strings ox.act*). Two parts:
 * - pure, at start-up and in Node: OrgX.activityFeed(tasks, projects, opts), one feed of task and project history (also
 *   used by js/plane/dashboards.js's Your work → Activity tab);
 * - the Activity page's registrations: ROUTES "activity", its sidebar entry (Lazy.nav) and icon, and the "activity" Lazy
 *   group (Settings → Choose how Trellis works → Features → Activity, featActivity, on by default) whose file,
 *   js/projects/activity-log-ui.js, draws BODY["ox-activity"] on first visit (Lazy.body shows "Loading…" until then).
 * Tests: test/org-extra.test.js (the feed), test/org-extra.smoke.js OX-S11 (the page), test/features.smoke.js FT-xx. */
"use strict";
(() => {
  const DONE_ST = ["done", "archived"];
  /** One feed of task history across projects (Todoist activity log). opts {projectId, kind: all|added|completed|changed|deleted|comments, limit, before} */
  function activityFeed(tasks, projects, opts = {}) {
    const out = [];
    const kindOf = e => e.field === "created" ? "added" : e.field === "deleted" ? "deleted" : e.field === "status" && DONE_ST.includes(e.to) && e.to === "done" ? "completed" : e.field === "status" && e.from === "done" ? "reopened" : "changed";
    (Array.isArray(tasks) ? tasks : Object.values(tasks || {})).forEach(t => {
      if (!t) return;
      if (opts.projectId && t.projectId !== opts.projectId) return;
      const acts = Array.isArray(t.activity) ? t.activity : [];
      acts.forEach(e => { if (e && e.at) out.push({ at: e.at, kind: kindOf(e), field: e.field, from: e.from, to: e.to, by: e.by || "you", taskId: t.id, title: t.title || "", projectId: t.projectId || null }); });
      if (!acts.some(e => e.field === "created") && t.createdAt) out.push({ at: t.createdAt, kind: "added", field: "created", taskId: t.id, title: t.title || "", projectId: t.projectId || null, by: "you" });
      if (t.completedAt && !acts.some(e => e.field === "status" && e.to === "done")) out.push({ at: t.completedAt, kind: "completed", field: "status", to: "done", taskId: t.id, title: t.title || "", projectId: t.projectId || null, by: "you" });
    });
    (Array.isArray(projects) ? projects : Object.values(projects || {})).forEach(p => {
      if (!p || (opts.projectId && p.id !== opts.projectId)) return;
      (p.comments || []).forEach(c => { if (c && c.at) out.push({ at: c.at, kind: "comments", field: "comment", to: c.text, projectId: p.id, title: p.name || "", by: c.by || "you" }); });
      if (p.createdAt) out.push({ at: p.createdAt, kind: "added", field: "project", projectId: p.id, title: p.name || "", by: "you", project: true });
      if (p.completedAt) out.push({ at: p.completedAt, kind: "completed", field: "project", projectId: p.id, title: p.name || "", by: "you", project: true });
    });
    const k = opts.kind && opts.kind !== "all" ? opts.kind : null;
    const list = out.filter(e => !k || e.kind === k || (k === "changed" && e.kind === "reopened")).filter(e => !opts.before || e.at < opts.before).sort((a, b) => b.at - a.at);
    return opts.limit ? list.slice(0, opts.limit) : list;
  }
  const api = { activityFeed };
  Object.assign(this.document ? OrgX : this, api); // this: window, or exports in Node
})();

(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, ui } = OrgWs._h;
  /* 10. Activity log across projects (Todoist 87): the route, its sidebar entry and icon stay here; the page is
     js/projects/activity-log-ui.js, the "activity" Lazy group (Features → Activity log, featActivity, on by default). */
  Lazy.group("activity", { files: ["js/projects/activity-log-ui.js"], key: "featActivity", kb: 5, area: "projects",
    label: () => LX("lzf.activity", "Activity"), help: () => LX("lzf.activityH", "Everything added, completed, changed and deleted, across all projects.") });
  ICONS.oxact = '<path d="M3 12h4l3-7 4 14 3-7h4"/>';
  ROUTES.push(route => route === "activity" ? { kind: "ox-activity", title: IT("actTitle", "Activity"), sub: IT("actSub", "Everything added, completed, changed and deleted, across all projects."), noQuickAdd: true, get headKey() { return JSON.stringify(ui().act || {}); } } : null);
  Lazy.nav("activity", { group: "extras", route: "activity", label: IT("actNav", "Activity"), icon: "oxact" });
  Lazy.body("activity", "ox-activity");
})();
