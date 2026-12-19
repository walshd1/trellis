/* Fixture for app/test/html-tag.smoke.js (HT-64): js/projects/activity-log-ui.js exactly as it was before its markup moved
 * to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* The Activity page, loaded on first visit (prefix ox, strings ox.act*). BODY["ox-activity"] draws the feed of
 * OrgX.activityFeed (js/projects/activity-log.js, which stays at start-up for js/plane/dashboards.js and Node) grouped
 * by day, with Show / project filters and Show older activity; ACT ox-act-kind, ox-act-project, ox-act-more.
 * Loads lazily: the "activity" Lazy group of js/projects/activity-log.js, whose stubs keep the route, the sidebar entry
 * (hidden while Settings → Choose how Trellis works → Features → Activity log, featActivity, is off) and a loading body.
 * Tests: test/org-extra.smoke.js OX-S (the page), test/features.smoke.js FT-xx (the group). */
"use strict";
(() => {
  if (!globalThis.OrgWs) return;
  const { IT, ui } = OrgWs._h;
  const ACT_KINDS = [["all", () => IT("actAll", "All events")], ["added", () => IT("actAdded", "Added")], ["completed", () => IT("actCompleted", "Completed")], ["changed", () => IT("actChanged", "Changed")], ["deleted", () => IT("actDeleted", "Deleted")], ["comments", () => IT("actComments", "Project comments")]];
  /** The task field names the feed's "Changed {field}" lines use, in the interface language. */
  const FIELD_NAMES = () => ({ title: IT("fTitle", "name"), status: IT("fStatus", "status"), priority: IT("fPriority", "priority"), due: IT("fDue", "due date"), planned: IT("fPlanned", "planned date"), start: IT("fStart", "start date"), projectId: IT("fProject", "project"), sectionId: IT("fSection", "section"), tags: IT("fTags", "tags"), contexts: IT("fContexts", "contexts"), estimate: IT("fEstimate", "estimate"), assignee: IT("fAssignee", "assignee"), recurrence: IT("fRepeat", "repeat") });
  /** A changed value as the feed shows it: — for empty, the project's name, lists joined, dates formatted, others shortened to 60 characters. */
  const valTxt = (field, v) => { if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "—"; if (field === "projectId") return (S.projects[v] || {}).name || "—"; if (Array.isArray(v)) return v.join(", "); if (typeof v === "object") return IT("actSet", "set"); if (/^(due|planned|start|end|reviewAt)$/.test(field)) return fmtWhen(v); return String(v).slice(0, 60); };
  /** The text of one feed event: project created or completed, a comment, added, completed, deleted, reopened, or Changed {field}: {from} → {to}. */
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
