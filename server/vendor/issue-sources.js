/* Vendored from the Trellis app (js/integrations/issue-sources.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Gitea and Redmine issue sources; worklog upload to GitHub / GitLab / Gitea comments and Redmine time entries (pure: W5B; Node,
 * server vendor; prefix w5b). Loads at start-up (index.html). ACT: w5b-wl-up, w5b-wl-task. Registers: DRAWER_SECTIONS,
 * SETTINGS_SECTIONS, SOURCE_LABELS (also the labels of the lazily loaded trackers), Sources.SOURCES: gitea, redmine. Tests: test/wave5-big.smoke.js, test/worklog-sandbox.test.js. */
"use strict";
(() => {
  const msOf = s => { const n = Date.parse(s || ""); return isNaN(n) ? 0 : n; };
  const trimNotes = s => String(s || "").slice(0, 4000);
  /** Gitea issues (pull requests left out) → source items {id, title, url, state, due, labels, repo, updated}. */
  function normalizeGitea(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.number != null && !i.pull_request).map(i => {
      const repo = (i.repository && (i.repository.full_name || ((i.repository.owner || "") + "/" + (i.repository.name || "")))) || "";
      return { key: `${repo}#${i.number}`, title: `${i.title || "Issue"} (${repo}#${i.number})`, notes: trimNotes(i.body), url: i.html_url || "", state: i.state === "closed" ? "closed" : "open", updatedAt: msOf(i.updated_at),
        due: i.due_date ? String(i.due_date).slice(0, 10) : null, labels: (i.labels || []).map(l => (l && l.name) || "").filter(Boolean), list: repo, ref: { repo, number: i.number } };
    });
  }
  const RM_CLOSED = /closed|resolved|rejected|done|fixed|erledigt|geschlossen|ferm/i;
  /** Redmine issues → source items (closed by the status's is_closed), with links under base. */
  function normalizeRedmine(list, base) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.id != null).map(i => {
      const closed = i.status && (i.status.is_closed === true || (i.status.is_closed === undefined && RM_CLOSED.test(i.status.name || "")));
      const proj = (i.project && i.project.name) || "Redmine";
      return { key: String(i.id), title: `${i.subject || "Issue"} (#${i.id})`, notes: trimNotes(i.description), url: base ? `${base.replace(/\/+$/, "")}/issues/${i.id}` : "", state: closed ? "closed" : "open", updatedAt: msOf(i.updated_on),
        due: i.due_date || null, labels: [i.tracker && i.tracker.name].filter(Boolean), priority: i.priority && /urgent|immediate/i.test(i.priority.name || "") ? 4 : i.priority && /high/i.test(i.priority.name || "") ? 3 : 0, list: proj, ref: { id: i.id } };
    });
  }

  const durText = sec => { const m = Math.round(sec / 60); const h = Math.floor(m / 60); return h ? `${h}h${m % 60 ? " " + (m % 60) + "m" : ""}` : `${m}m`; };
  /** Days with tracked time not yet uploaded: tsd {day: seconds}, sent {day: seconds}. Only whole new minutes count. */
  function worklogDelta(tsd, sent) {
    const out = [];
    Object.keys(tsd || {}).sort().forEach(d => { const add = (tsd[d] || 0) - ((sent || {})[d] || 0); if (add >= 60) out.push({ day: d, seconds: Math.floor(add / 60) * 60 }); });
    return out;
  }
  const worklogComment = (day, seconds, title) => `Worked ${durText(seconds)} on ${day}${title ? ` (${title})` : ""}. Logged from Trellis.`;
  const api = { normalizeGitea, normalizeRedmine, worklogDelta, worklogComment, durText };
  Object.assign(this.document ? W5B : this, api); // this: window (page) or module.exports (Node)
})();

(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { IT, META, directNet, everyTask, msgHTML, net, say, sbGuard } = W._h;
  /* Gitea and Redmine issue sources: same contract as GitHub / GitLab in js/integrations/sources.js (Sources.SOURCES). */
  if (typeof Sources !== "undefined" && Sources.SOURCES && Sources.http) {
    const base = p => String(p.baseUrl || "").replace(/\/+$/, "");
    const gtH = tok => ({ Accept: "application/json", Authorization: "token " + tok });
    const rmH = tok => ({ Accept: "application/json", "X-Redmine-API-Key": tok });
    const json = (h, extra) => Object.assign({ "Content-Type": "application/json" }, h, extra || {});
    Sources.SOURCES.gitea = {
      label: "Gitea issues", system: "gitea", needsToken: true, needsBase: true,
      async fetch(p, o) { if (!base(p)) throw { code: "tool_error", message: "Enter the Gitea address" }; const out = []; for (let page = 1; page <= 10; page++) { const r = await Sources.http(o.fetch, `${base(p)}/api/v1/repos/issues/search?type=issues&assigned=true&state=all&limit=50&page=${page}`, { headers: gtH(p.token) }); const l = Array.isArray(r.json) ? r.json : []; out.push(...l); if (l.length < 50) break; } return W5B.normalizeGitea(out); },
      async close(p, item, o) { await Sources.http(o.fetch, `${base(p)}/api/v1/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: json(gtH(p.token)), body: JSON.stringify({ state: "closed" }) }); },
      async reopen(p, item, o) { await Sources.http(o.fetch, `${base(p)}/api/v1/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: json(gtH(p.token)), body: JSON.stringify({ state: "open" }) }); },
      async comment(p, ref, body, o) { await Sources.http(o.fetch, `${base(p)}/api/v1/repos/${ref.repo}/issues/${ref.number}/comments`, { method: "POST", headers: json(gtH(p.token)), body: JSON.stringify({ body }) }); },
    };
    /** The Redmine server's issue statuses (to find a closed one for completions). */
    const rmStatuses = async (p, o) => { const r = await Sources.http(o.fetch, `${base(p)}/issue_statuses.json`, { headers: rmH(p.token) }); return (r.json && r.json.issue_statuses) || []; };
    Sources.SOURCES.redmine = {
      label: "Redmine issues", system: "redmine", needsToken: true, needsBase: true,
      async fetch(p, o) { if (!base(p)) throw { code: "tool_error", message: "Enter the Redmine address" }; const out = []; for (let off = 0; off < 1000; off += 100) { const r = await Sources.http(o.fetch, `${base(p)}/issues.json?assigned_to_id=me&status_id=*&limit=100&offset=${off}&sort=updated_on:desc`, { headers: rmH(p.token) }); const l = (r.json && r.json.issues) || []; out.push(...l); if (l.length < 100 || out.length >= ((r.json && r.json.total_count) || 0)) break; } return W5B.normalizeRedmine(out, base(p)); },
      async close(p, item, o) { const st = (await rmStatuses(p, o)).find(s => s.is_closed); if (!st) throw { code: "tool_error", message: "Redmine has no closed status" }; await Sources.http(o.fetch, `${base(p)}/issues/${item.ref.id}.json`, { method: "PUT", headers: json(rmH(p.token)), body: JSON.stringify({ issue: { status_id: st.id } }) }); },
      async reopen(p, item, o) { const st = (await rmStatuses(p, o)).find(s => !s.is_closed); if (!st) throw { code: "tool_error", message: "Redmine has no open status" }; await Sources.http(o.fetch, `${base(p)}/issues/${item.ref.id}.json`, { method: "PUT", headers: json(rmH(p.token)), body: JSON.stringify({ issue: { status_id: st.id } }) }); },
      async timeEntry(p, ref, day, seconds, comment, o) { await Sources.http(o.fetch, `${base(p)}/time_entries.json`, { method: "POST", headers: json(rmH(p.token)), body: JSON.stringify({ time_entry: { issue_id: ref.id, spent_on: day, hours: Math.round(seconds / 36) / 100, comments: String(comment || "").slice(0, 255) } }) }); },
    };
    const ghBase = p => (p.baseUrl || "https://api.github.com").replace(/\/+$/, "");
    const glBase = p => (p.baseUrl || "https://gitlab.com").replace(/\/+$/, "").replace(/\/api\/v4$/, "");
    if (Sources.SOURCES.github && !Sources.SOURCES.github.comment) Sources.SOURCES.github.comment = async (p, ref, body, o) => { await Sources.http(o.fetch, `${ghBase(p)}/repos/${ref.repo}/issues/${ref.number}/comments`, { method: "POST", headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + p.token, "Content-Type": "application/json" }, body: JSON.stringify({ body }) }); };
    if (Sources.SOURCES.gitlab && !Sources.SOURCES.gitlab.comment) Sources.SOURCES.gitlab.comment = async (p, ref, body, o) => { await Sources.http(o.fetch, `${glBase(p)}/api/v4/projects/${encodeURIComponent(ref.projectId)}/issues/${ref.iid}/notes`, { method: "POST", headers: { "PRIVATE-TOKEN": p.token, "Content-Type": "application/json" }, body: JSON.stringify({ body }) }); };
    if (sbGuard) ["gitea", "redmine"].forEach(k => { const d = Sources.SOURCES[k]; ["fetch", "close", "reopen"].forEach(m => { d[m] = sbGuard(d[m]); }); });
  }
  SOURCE_LABELS.push(() => ({ gitea: IT("srcGitea", "Gitea issues assigned to me"), redmine: IT("srcRedmine", "Redmine issues assigned to me") }));
  // The Jira / OpenProject / Azure DevOps / Linear, Bugwarrior-style and wave 12 labels: here at start-up, after Gitea and
  // Redmine as before, because js/integrations/tracker-sources.js (their runners) loads lazily and Add source lists them all.
  const IT10 = LXP("w10i."); // their strings keep tracker-sources.js's w10i.* keys
  SOURCE_LABELS.push(() => Object.assign({ jira: IT10("srcJira", "Jira issues assigned to me"), openproject: IT10("srcOp", "OpenProject work packages assigned to me"), azdo: IT10("srcAz", "Azure DevOps work items assigned to me"), linear: IT10("srcLin", "Linear issues assigned to me") },
      Object.fromEntries(Object.entries(Sources.SOURCES).filter(e => e[1].bw).map(([k, d]) => [k, LX("w12u.srcBw", "{name}: assigned to me", { name: d.webName })])), // lib/bw-sources.js (js/integrations/issue-providers.js)
      (() => { try { return Sources.SOURCES.clickup; } catch (e) { return null; } })() ? { clickup: LX("w12u.srcClickup", "ClickUp tasks assigned to me"), trello: LX("w12u.srcTrello", "Trello cards I'm a member of"), deck: LX("w12u.srcDeck", "Nextcloud Deck cards assigned to me") } : {})); // wave 12 (js/integrations/issue-sources-more.js)

  /* Worklog upload: tracked time per day (task.tsd, js/tasks/time-tracking.js) on tasks linked to an issue goes up once:
     GitHub / GitLab / Gitea as a comment, Redmine as a time entry. Sent amounts live on the task (task.wlSent {day: seconds}). */
  const srcList = () => META().get("gxSources", []) || [];
  const WL_SYS = ["github", "gitlab", "gitea", "redmine", "jira"]; // w10i: Jira worklogs (Sources.SOURCES.jira.timeEntry, js/integrations/tracker-sources.js)
  /** The task source a task came from (its ext.source, else the first of its system). */
  const srcFor = t => { const l = srcList(); return l.find(s => s.id === (t.ext && t.ext.source)) || l.find(s => Sources.SOURCES[s.type] && Sources.SOURCES[s.type].system === (t.ext && t.ext.system)); };
  const wlTasks = () => everyTask().filter(t => !t.deletedAt && t.ext && WL_SYS.includes(t.ext.system) && t.ext.ref && t.tsd && W5B.worklogDelta(t.tsd, t.wlSent).length);
  /** Upload the tracked time of tasks (ids, else every task with unsent time) as comments or time entries to their trackers. → {posted, tasks, errors} */
  async function uploadWorklog(ids) {
    // the sample-data sandbox never writes to a real tracker
    if (Sandbox.active) { say("wl", IT("wlSandbox", "Worklog upload is off in the sandbox.")); return null; }
    if (W.wlBusy) return null; W.wlBusy = true; const res = { posted: 0, tasks: 0, errors: [] };
    try {
      if (window.SourcesUI && SourcesUI.trackersReady) await SourcesUI.trackersReady(); // Jira's timeEntry (js/integrations/tracker-sources.js, the "trackers" Lazy group)
      for (const t0 of wlTasks().filter(t => !ids || ids.includes(t.id))) {
        const src = srcFor(t0); const def = src && Sources.SOURCES[src.type]; if (!def) { res.errors.push(IT("wlNoSrc", "{title}: its issue source was removed", { title: t0.title.slice(0, 40) })); continue; }
        const o = { fetch: net() }; const delta = W5B.worklogDelta(t0.tsd, t0.wlSent); let did = 0;
        for (const d of delta) {
          try {
            if (def.timeEntry) await def.timeEntry(src, t0.ext.ref, d.day, d.seconds, IT("wlRmComment", "Logged from Trellis"), o);
            else if (def.comment) await def.comment(src, t0.ext.ref, W5B.worklogComment(d.day, d.seconds, ""), o);
            else break;
            const t = S.tasks[t0.id] || t0; t.wlSent = Object.assign({}, t.wlSent || {}, { [d.day]: ((t.wlSent || {})[d.day] || 0) + d.seconds }); saveTask(t); res.posted++; did++;
          } catch (e) { res.errors.push(`${t0.title.slice(0, 40)}: ${(e && (e.message || e.code)) || "error"}`); break; }
        }
        if (did) res.tasks++;
      }
    } finally { W.wlBusy = false; }
    say("wl", res.errors.length ? IT("wlErr", "Uploaded {posted} entries; problems: {errors}", { posted: res.posted, errors: res.errors.slice(0, 3).join("; ") }) : IT("wlOk", "Uploaded {posted} worklog entries for {tasks} tasks.", res), res.errors.length ? "err" : "ok");
    return res;
  }
  W.uploadWorklog = uploadWorklog;
  ACT["w5b-wl-up"] = () => uploadWorklog(null);
  ACT["w5b-wl-task"] = () => { if (S.openId) uploadWorklog([S.openId]).then(() => renderDrawer()); };
  SETTINGS_SECTIONS.push({ id: "w5b-wl", title: () => IT("wlTitle", "Worklog upload to issues"), html: () => {
    const n = wlTasks().length; const can = directNet();
    return `<p class="muted w5b-small">${esc(IT("wlHelp", "Time you track on tasks that came from GitHub, GitLab or Gitea issues goes up as a comment on the issue (“Worked 1h 30m on 2026-11-16”); on Redmine it becomes a time entry. Each day's time is uploaded once; more time later uploads only the difference. Gitea and Redmine sources are added above under Issues, with their server address."))}</p>
      <div class="fl-inline"><button type="button" class="btn" data-act="w5b-wl-up" ${n && can && !W.wlBusy ? "" : "disabled"}>${esc(IT("wlBtn", "Upload tracked time ({n} tasks)", { n }))}</button></div>${can ? "" : `<p class="muted w5b-small">${esc(IT("wlPage", "This page can't reach issue trackers. Use the Trellis apps or the installed web app."))}</p>`}${msgHTML("wl")}`;
  } });
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.ext || !WL_SYS.includes(t.ext.system) || !t.tsd) return "";
    const d = W5B.worklogDelta(t.tsd, t.wlSent); const sent = Object.values(t.wlSent || {}).reduce((a, b) => a + b, 0);
    return `<div class="w5b-wl"><div class="section-t">${esc(IT("wlDrawer", "Worklog on the issue"))}</div><p class="muted w5b-small">${esc(IT("wlState", "Uploaded {sent}; waiting: {wait}.", { sent: W5B.durText(sent), wait: W5B.durText(d.reduce((a, x) => a + x.seconds, 0)) }))}</p>${d.length ? `<button type="button" class="btn sm" data-act="w5b-wl-task" ${directNet() ? "" : "disabled"}>${esc(IT("wlTaskBtn", "Upload tracked time"))}</button>` : ""}</div>`;
  });
})();
