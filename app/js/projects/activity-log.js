/* Activity log across projects: the Activity page (pure: OrgX.activityFeed, Node; prefix ox). */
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
  /* 10. Activity log across projects (Todoist 87) */
  ICONS.oxact = '<path d="M3 12h4l3-7 4 14 3-7h4"/>';
  ROUTES.push(route => route === "activity" ? { kind: "ox-activity", title: IT("actTitle", "Activity"), sub: IT("actSub", "Everything added, completed, changed and deleted, across all projects."), noQuickAdd: true, get headKey() { return JSON.stringify(ui().act || {}); } } : null);
  NAV_EXTRA.push({ group: "extras", route: "activity", label: IT("actNav", "Activity"), icon: "oxact" });
  const ACT_KINDS = [["all", () => IT("actAll", "All events")], ["added", () => IT("actAdded", "Added")], ["completed", () => IT("actCompleted", "Completed")], ["changed", () => IT("actChanged", "Changed")], ["deleted", () => IT("actDeleted", "Deleted")], ["comments", () => IT("actComments", "Project comments")]];
  const FIELD_NAMES = () => ({ title: IT("fTitle", "name"), status: IT("fStatus", "status"), priority: IT("fPriority", "priority"), due: IT("fDue", "due date"), planned: IT("fPlanned", "planned date"), start: IT("fStart", "start date"), projectId: IT("fProject", "project"), sectionId: IT("fSection", "section"), tags: IT("fTags", "tags"), contexts: IT("fContexts", "contexts"), estimate: IT("fEstimate", "estimate"), assignee: IT("fAssignee", "assignee"), recurrence: IT("fRepeat", "repeat") });
  const valTxt = (field, v) => { if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "—"; if (field === "projectId") return (S.projects[v] || {}).name || "—"; if (Array.isArray(v)) return v.join(", "); if (typeof v === "object") return IT("actSet", "set"); if (/^(due|planned|start|end|reviewAt)$/.test(field)) return fmtWhen(v); return String(v).slice(0, 60); };
  function actLine(e) {
    if (e.project) return e.kind === "completed" ? IT("actProjDone", "Completed the project {name}", { name: e.title }) : IT("actProjAdded", "Created the project {name}", { name: e.title });
    if (e.kind === "comments") return IT("actComment", "Commented on {name}: {text}", { name: e.title, text: String(e.to || "").slice(0, 120) });
    if (e.kind === "added") return IT("actLineAdded", "Added");
    if (e.kind === "completed") return IT("actLineDone", "Completed");
    if (e.kind === "deleted") return IT("actLineDeleted", "Deleted");
    if (e.kind === "reopened") return IT("actLineReopened", "Reopened");
    const fn = FIELD_NAMES()[e.field] || e.field;
    return IT("actLineChanged", "Changed {field}: {from} → {to}", { field: fn, from: valTxt(e.field, e.from), to: valTxt(e.field, e.to) });
  }
  BODY["ox-activity"] = () => {
    const st = ui().act = ui().act || { kind: "all", project: "", limit: 100 };
    const feed = OrgX.activityFeed(Object.values(S.tasks), Object.values(S.projects), { projectId: st.project || null, kind: st.kind });
    const shown = feed.slice(0, st.limit); const days = {};
    shown.forEach(e => { const d = OrgX.ymd(new Date(e.at)); (days[d] = days[d] || []).push(e); });
    let h = `<div class="filters ox-act-f"><label class="lbl">${esc(IT("actType", "Show"))}<select class="ctl sm" data-act-change="ox-act-kind">${ACT_KINDS.map(([k, l]) => `<option value="${k}" ${st.kind === k ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label><label class="lbl">${esc(IT("actProject", "Project"))}<select class="ctl sm" data-act-change="ox-act-project"><option value="">${esc(IT("actAllProjects", "All projects"))}</option>${activeProjects().concat(Object.values(S.projects).filter(p => p.status === "archived" && !p.deletedAt)).filter((p, i, a) => a.indexOf(p) === i).sort((a, b) => a.name.localeCompare(b.name)).map(p => `<option value="${esc(p.id)}" ${st.project === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label><span class="muted ox-small">${esc(IT("actCount", "{count} events", { count: feed.length }))}</span></div>`;
    if (!shown.length) return h + emptyHTML("history", esc(IT("actEmpty", "No activity yet")), esc(IT("actEmptyText", "Changes to tasks and projects show up here.")));
    Object.keys(days).forEach(d => {
      h += `<div class="group"><div class="group-h">${esc(fmtDate(d))} <span class="muted">${esc(parseYmd(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }))}</span><span class="n">${days[d].length}</span></div><div class="ox-act-list">`;
      h += days[d].map(e => { const t = e.taskId && S.tasks[e.taskId]; const p = e.projectId && S.projects[e.projectId];
        return `<div class="ox-act ox-k-${esc(e.kind)}"><span class="ox-act-t mono">${esc(new Date(e.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</span><span class="ox-act-main">${t && !t.deletedAt ? `<button type="button" class="ox-act-name" data-act="open" data-id="${esc(t.id)}">${esc(e.title || IT("untitled", "Untitled"))}</button>` : e.taskId ? `<span class="ox-act-name">${esc(e.title || IT("untitled", "Untitled"))}</span>` : ""}<span class="ox-act-what">${esc(actLine(e))}</span>${p && !e.project && e.kind !== "comments" ? `<span class="ox-act-proj muted"><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span>${esc(p.name)}</span>` : ""}${e.by && e.by !== "you" ? `<span class="muted ox-small">${esc(IT("actBy", "by {who}", { who: e.by }))}</span>` : ""}</span></div>`; }).join("");
      h += `</div></div>`;
    });
    if (feed.length > shown.length) h += `<button type="button" class="more-toggle" data-act="ox-act-more">${esc(IT("actMore", "Show older activity"))}</button>`;
    return h;
  };
  ACT["ox-act-kind"] = el => { ui().act = Object.assign({}, ui().act, { kind: el.value, limit: 100 }); renderBody(); };
  ACT["ox-act-project"] = el => { ui().act = Object.assign({}, ui().act, { project: el.value, limit: 100 }); renderBody(); };
  ACT["ox-act-more"] = () => { ui().act.limit += 200; renderBody(); };

  addStyle(`
  .ox-act-list{display:flex;flex-direction:column}.ox-act{display:flex;gap:10px;padding:6px 10px;border-bottom:1px solid var(--line);align-items:baseline}.ox-act-t{color:var(--muted);font-size:12px;min-width:64px}
  .ox-act-main{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;min-width:0}.ox-act-name{font-weight:600;background:none;border:0;padding:0;color:var(--fg);cursor:pointer;text-align:left;overflow-wrap:anywhere}
  .ox-act-proj .dot{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:4px}.ox-k-completed .ox-act-what{color:var(--ok)}.ox-k-deleted .ox-act-what{color:var(--warn)}
  `);
})();
