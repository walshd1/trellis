/* Vendored from the Trellis app (js/integrations/tracker-sources.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Jira, OpenProject, Azure DevOps, Linear sources (pure: W10I; Node, server vendor) and Settings rows (prefix w10i).
 * Loads lazily (lazy, loaded by js/integrations/task-sources.js Lazy.group("trackers")), not at start-up: at boot once the
 * device has a task source or a task linked to one of these trackers, else when the browser is idle, and before any source
 * sync, worklog upload or the Task sources section. Registers: AFTER, Layers: act:form:gx-src-add; ACT: form:bwt-save (title /
 * project templates and label map per issue source; SourcesUI.tplItems / tplProps, used by js/integrations/task-sources.js). Tests: test/wave10-int.smoke.js,
 * test/wave10-int.test.js, test/html-tag.smoke.js (HT-61). */
"use strict";
(() => {
  const msOf = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; const n = Date.parse(v); return Number.isFinite(n) ? n : 0; };
  const trim = (s, n = 4000) => String(s == null ? "" : s).slice(0, n);
  /** Plain text of an HTML description (line breaks kept, tags dropped, common entities decoded). */
  const strip = s => String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d)>/gi, "\n").split(/<(?<!<[^>]*?<)[^>]+>/).join("").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();
  const base = p => String((p && p.baseUrl) || "").trim().replace(/(?<!\/)\/+$/, "");
  const b64 = s => { const bytes = new TextEncoder().encode(String(s)); let bin = ""; bytes.forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };
  const jsonH = (h, ct) => Object.assign({ "Content-Type": ct || "application/json" }, h);
  const need = (cond, msg) => { if (!cond) throw { code: "tool_error", message: msg }; };
  let GXR = null; // the Sources object the sources were installed on (its http() wrapper)
  const H = (f, url, o) => GXR.http(f, url, o);

  /* ---------------- Jira Cloud (REST API v3, e-mail + API token) ---------------- */
  /** Atlassian Document Format (Jira v3 rich text) → plain text: paragraphs, headings, list items and hard breaks become lines. */
  function adfText(doc) {
    if (doc == null) return "";
    if (typeof doc === "string") return doc;
    const out = [];
    const walk = (n, depth) => {
      if (!n || typeof n !== "object") return;
      if (n.type === "text") { out.push(n.text || ""); return; }
      if (n.type === "hardBreak") { out.push("\n"); return; }
      if (n.type === "mention") { out.push((n.attrs && n.attrs.text) || ""); return; }
      if (n.type === "listItem") out.push("- ");
      (n.content || []).forEach(c => walk(c, depth + 1));
      if (["paragraph", "heading", "listItem", "codeBlock", "blockquote"].includes(n.type)) out.push("\n");
    };
    walk(doc, 0);
    return out.join("").replace(/\n{3,}/g, "\n\n").trim();
  }
  const JIRA_PRI = { highest: 4, high: 3, medium: 2, low: 1, lowest: 1 };
  /** Jira issues as source items {key, title, notes, url, state, updatedAt, due, labels, list, ref} (b: the site base URL). */
  function normalizeJira(list, b) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.key).map(i => {
      const f = i.fields || {}; const cat = f.status && f.status.statusCategory && f.status.statusCategory.key;
      const proj = (f.project && (f.project.name || f.project.key)) || String(i.key).split("-")[0];
      return { key: i.key, title: `${f.summary || "Issue"} (${i.key})`, notes: trim(adfText(f.description)), url: b ? `${b}/browse/${i.key}` : "", state: cat === "done" ? "closed" : "open", updatedAt: msOf(f.updated),
        due: f.duedate ? String(f.duedate).slice(0, 10) : null, labels: (f.labels || []).map(String), priority: f.priority ? JIRA_PRI[String(f.priority.name || "").toLowerCase()] || 0 : 0, list: proj, ref: { key: i.key, id: i.id || null } };
    });
  }
  const jiraH = p => ({ Accept: "application/json", Authorization: p.user ? "Basic " + b64(`${p.user}:${p.token}`) : "Bearer " + p.token });
  /** Move a Jira issue through the first available transition into a status of the wanted category (done, else to do). */
  async function jiraTransition(p, item, o, cats) {
    const b = base(p); const JH = jiraH(p); const k = encodeURIComponent(item.ref.key);
    const r = await H(o.fetch, `${b}/rest/api/3/issue/${k}/transitions`, { headers: JH });
    const list = (r.json && r.json.transitions) || [];
    const t = cats.map(c => list.find(x => x.to && x.to.statusCategory && x.to.statusCategory.key === c)).find(Boolean);
    need(t, cats[0] === "done" ? "This Jira issue has no transition to a done status." : "This Jira issue has no transition back to an open status.");
    await H(o.fetch, `${b}/rest/api/3/issue/${k}/transitions`, { method: "POST", headers: jsonH(JH), body: JSON.stringify({ transition: { id: t.id } }) });
  }

  /* ---------------- OpenProject (API v3, API key) ---------------- */
  function normalizeOpenProject(list, b, statuses) {
    const closed = new Set((statuses || []).filter(s => s.isClosed).map(s => String(s.id)));
    const idOf = href => String(href || "").split("/").pop();
    return (Array.isArray(list) ? list : []).filter(w => w && w.id != null).map(w => {
      const L = w._links || {}; const st = L.status || {};
      const isClosed = closed.size ? closed.has(idOf(st.href)) : /closed|rejected|done|resolved/i.test(st.title || "");
      const pri = String((L.priority && L.priority.title) || "").toLowerCase();
      return { key: String(w.id), title: `${w.subject || "Work package"} (#${w.id})`, notes: trim((w.description && w.description.raw) || ""), url: b ? `${b}/work_packages/${w.id}` : "", state: isClosed ? "closed" : "open", updatedAt: msOf(w.updatedAt),
        due: w.dueDate || null, labels: [L.type && L.type.title].filter(Boolean), priority: /immediate/.test(pri) ? 4 : /urgent/.test(pri) ? 4 : /high/.test(pri) ? 3 : 0, list: (L.project && L.project.title) || "OpenProject", ref: { id: w.id } };
    });
  }
  const opH = p => ({ Accept: "application/hal+json", Authorization: "Basic " + b64(`apikey:${p.token}`) });
  /** The OpenProject statuses as {id, name, isClosed, isDefault}. */
  async function opStatuses(p, o) { const r = await H(o.fetch, `${base(p)}/api/v3/statuses`, { headers: opH(p) }); return ((r.json && r.json._embedded && r.json._embedded.elements) || []).map(s => ({ id: s.id, name: s.name, isClosed: !!s.isClosed, isDefault: !!s.isDefault })); }
  /** Set an OpenProject work package to a closed status, or to the default (else any) open one. */
  async function opSetStatus(p, item, o, wantClosed) {
    const st = await opStatuses(p, o);
    const target = wantClosed ? st.find(s => s.isClosed) : (st.find(s => s.isDefault && !s.isClosed) || st.find(s => !s.isClosed));
    need(target, wantClosed ? "OpenProject has no closed status." : "OpenProject has no open status.");
    const u = `${base(p)}/api/v3/work_packages/${encodeURIComponent(item.ref.id)}`;
    const cur = await H(o.fetch, u, { headers: opH(p) }); // lockVersion changes on every edit: read it fresh
    await H(o.fetch, u, { method: "PATCH", headers: jsonH(opH(p)), body: JSON.stringify({ lockVersion: (cur.json && cur.json.lockVersion) || 0, _links: { status: { href: `/api/v3/statuses/${target.id}` } } }) });
  }

  /* ---------------- Azure DevOps (WIQL + work items, personal access token) ---------------- */
  const AZ_FIELDS = ["System.Id", "System.Title", "System.State", "System.WorkItemType", "System.TeamProject", "System.ChangedDate", "System.Description", "System.Tags", "Microsoft.VSTS.Scheduling.DueDate", "Microsoft.VSTS.Scheduling.TargetDate", "Microsoft.VSTS.Common.Priority"];
  const azH = p => ({ Accept: "application/json", Authorization: "Basic " + b64(`:${p.token}`) });
  const azCache = {};
  /** States of a work item type → [{name, category}] (category: Proposed, InProgress, Resolved, Completed, Removed). Cached 10 min. */
  async function azStates(p, o, project, type) {
    const k = `${base(p)}|${project}|${type}`; const c = azCache[k];
    if (c && Date.now() - c.at < 600000) return c.list;
    const r = await H(o.fetch, `${base(p)}/${encodeURIComponent(project)}/_apis/wit/workitemtypes/${encodeURIComponent(type)}/states?api-version=7.1`, { headers: azH(p) });
    const list = ((r.json && r.json.value) || []).map(s => ({ name: s.name, category: s.category }));
    azCache[k] = { at: Date.now(), list }; return list;
  }
  /** Azure DevOps work items as source items (closedStates decide which are done). */
  function normalizeAzdo(list, b, closedStates) {
    return (Array.isArray(list) ? list : []).filter(w => w && w.id != null).map(w => {
      const f = w.fields || {}; const proj = f["System.TeamProject"] || ""; const type = f["System.WorkItemType"] || "Work item"; const state = f["System.State"] || "";
      const closed = closedStates ? closedStates.has(`${proj}|${type}|${state}`) : /^(closed|done|removed|resolved)$/i.test(state);
      const due = f["Microsoft.VSTS.Scheduling.DueDate"] || f["Microsoft.VSTS.Scheduling.TargetDate"] || null;
      const pr = f["Microsoft.VSTS.Common.Priority"];
      return { key: String(w.id), title: `${f["System.Title"] || type} (${type} ${w.id})`, notes: trim(strip(f["System.Description"])), url: b && proj ? `${b}/${encodeURIComponent(proj)}/_workitems/edit/${w.id}` : "", state: closed ? "closed" : "open", updatedAt: msOf(f["System.ChangedDate"]),
        due: due ? String(due).slice(0, 10) : null, labels: String(f["System.Tags"] || "").split(";").map(s => s.trim()).filter(Boolean), priority: pr === 1 ? 4 : pr === 2 ? 3 : 0, list: proj || "Azure DevOps", ref: { id: w.id, project: proj, type } };
    });
  }
  /** Set an Azure DevOps work item to the first state of the wanted category (Completed, else Proposed / New) with a JSON Patch. */
  async function azSetState(p, item, o, cats) {
    const st = await azStates(p, o, item.ref.project, item.ref.type);
    const target = cats.map(c => st.find(s => s.category === c)).find(Boolean);
    need(target, `Azure DevOps has no ${cats[0] === "Completed" ? "completed" : "new"} state for ${item.ref.type}.`);
    await H(o.fetch, `${base(p)}/_apis/wit/workitems/${encodeURIComponent(item.ref.id)}?api-version=7.1`, { method: "PATCH", headers: jsonH(azH(p), "application/json-patch+json"), body: JSON.stringify([{ op: "add", path: "/fields/System.State", value: target.name }]) });
  }

  /* ---------------- Linear (GraphQL, personal API key or OAuth token) ---------------- */
  const LIN = p => (base(p) || "https://api.linear.app").replace(/\/graphql$/, "") + "/graphql";
  const linH = p => ({ Accept: "application/json", Authorization: /^lin_api_/.test(String(p.token || "")) ? p.token : "Bearer " + p.token }); // personal keys go bare, OAuth tokens as Bearer
  /** Run a Linear GraphQL query; a GraphQL error throws needs_reauth (authentication) or tool_error. → data */
  async function gql(p, o, query, variables) {
    const r = await H(o.fetch, LIN(p), { method: "POST", headers: jsonH(linH(p)), body: JSON.stringify({ query, variables: variables || {} }), okStatus: [400] }); // Linear answers GraphQL errors (auth too) with HTTP 400 + errors[]
    if (r.json && Array.isArray(r.json.errors) && r.json.errors.length) {
      const e = r.json.errors[0]; const auth = /auth/i.test(String((e.extensions && e.extensions.code) || e.message || ""));
      throw { code: auth ? "needs_reauth" : "tool_error", message: String(e.message || "Linear refused the request").slice(0, 200) };
    }
    if (r.status === 400) throw { code: "tool_error", status: 400, message: "Linear refused the request" };
    return (r.json && r.json.data) || {};
  }
  const LIN_ISSUES = "query TrellisAssigned($after: String) { viewer { assignedIssues(first: 100, after: $after, includeArchived: false) { nodes { id identifier title description url dueDate priority updatedAt state { id name type } labels { nodes { name } } team { id key name } } pageInfo { hasNextPage endCursor } } } }";
  const LIN_STATES = "query TrellisStates($id: String!) { team(id: $id) { states { nodes { id name type position } } } }";
  const LIN_UPDATE = "mutation TrellisSetState($id: String!, $stateId: String!) { issueUpdate(id: $id, input: { stateId: $stateId }) { success issue { id updatedAt state { type } } } }";
  /** Linear issues as source items (state type completed or canceled = done). */
  function normalizeLinear(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.id).map(i => {
      const t = i.state && i.state.type;
      return { key: i.id, title: `${i.title || "Issue"} (${i.identifier || i.id})`, notes: trim(i.description || ""), url: i.url || "", state: t === "completed" || t === "canceled" ? "closed" : "open", updatedAt: msOf(i.updatedAt),
        due: i.dueDate || null, labels: ((i.labels && i.labels.nodes) || []).map(l => l && l.name).filter(Boolean), priority: { 1: 4, 2: 3, 3: 2, 4: 1 }[i.priority] || 0, list: (i.team && i.team.name) || "Linear", ref: { id: i.id, identifier: i.identifier || "", teamId: (i.team && i.team.id) || "" } };
    });
  }
  /** Set a Linear issue to its team's first workflow state (by position) of the first wanted type that exists. */
  async function linSetState(p, item, o, types) {
    const d = await gql(p, o, LIN_STATES, { id: item.ref.teamId });
    const st = ((d.team && d.team.states && d.team.states.nodes) || []).slice().sort((a, b) => (a.position || 0) - (b.position || 0));
    const target = types.map(t => st.find(s => s.type === t)).find(Boolean);
    need(target, "This Linear team has no matching workflow state.");
    const r = await gql(p, o, LIN_UPDATE, { id: item.ref.id, stateId: target.id });
    need(r.issueUpdate && r.issueUpdate.success, "Linear didn't change the issue.");
  }

  /**
   * Add the providers to Sources.SOURCES. Each: fetch(p, o) → items, close / reopen(p, item, o) (status back-sync). p: the
   * saved source {baseUrl, token, user}; o: {fetch}. W5B (js/integrations/issue-sources.js) gives the Gitea / Redmine normalizers, which the
   * app's browser part already registers; the sync server gets them from here.
   */
  function installSources(Sources, W5B) {
    if (!Sources || !Sources.SOURCES || !Sources.http) return [];
    GXR = Sources; const S = Sources.SOURCES; const added = [];
    const def = (k, d) => { if (S[k]) return; S[k] = d; added.push(k); };
    def("jira", {
      label: "Jira issues", system: "jira", needsToken: true, needsBase: true, needsUser: true,
      async fetch(p, o) {
        need(base(p), "Enter your Jira site address, like https://your-team.atlassian.net");
        const out = []; let tok = "";
        const jql = encodeURIComponent(p.jql || "assignee = currentUser() ORDER BY updated DESC");
        for (let i = 0; i < 10; i++) {
          const r = await H(o.fetch, `${base(p)}/rest/api/3/search/jql?jql=${jql}&fields=summary,status,duedate,labels,priority,description,updated,project&maxResults=100${tok ? "&nextPageToken=" + encodeURIComponent(tok) : ""}`, { headers: jiraH(p) });
          out.push(...((r.json && r.json.issues) || []));
          tok = r.json && !r.json.isLast && r.json.nextPageToken; if (!tok) break;
        }
        return normalizeJira(out, base(p));
      },
      /** Worklog upload (js/integrations/issue-sources.js): tracked time of one day as a Jira worklog on the issue. */
      async timeEntry(p, ref, day, seconds, comment, o) {
        await H(o.fetch, `${base(p)}/rest/api/3/issue/${encodeURIComponent(ref.key)}/worklog`, { method: "POST", headers: jsonH(jiraH(p)), body: JSON.stringify({ timeSpentSeconds: Math.max(60, Math.round(seconds / 60) * 60), started: `${day}T12:00:00.000+0000`, comment: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: String(comment || "Logged from Trellis").slice(0, 255) }] }] } }) });
      },
      close(p, item, o) { return jiraTransition(p, item, o, ["done"]); },
      reopen(p, item, o) { return jiraTransition(p, item, o, ["new", "indeterminate"]); },
    });
    def("openproject", {
      label: "OpenProject work packages", system: "openproject", needsToken: true, needsBase: true,
      async fetch(p, o) {
        need(base(p), "Enter your OpenProject address");
        const filters = encodeURIComponent(JSON.stringify([{ assignee: { operator: "=", values: ["me"] } }, { status: { operator: "*", values: [] } }]));
        const out = [];
        for (let page = 1; page <= 10; page++) {
          const r = await H(o.fetch, `${base(p)}/api/v3/work_packages?filters=${filters}&sortBy=${encodeURIComponent('[["updatedAt","desc"]]')}&pageSize=100&offset=${page}`, { headers: opH(p) });
          const l = (r.json && r.json._embedded && r.json._embedded.elements) || []; out.push(...l);
          if (l.length < 100 || out.length >= ((r.json && r.json.total) || 0)) break;
        }
        const st = await opStatuses(p, o).catch(() => []);
        return normalizeOpenProject(out, base(p), st);
      },
      close(p, item, o) { return opSetStatus(p, item, o, true); },
      reopen(p, item, o) { return opSetStatus(p, item, o, false); },
    });
    def("azdo", {
      label: "Azure DevOps work items", system: "azdo", needsToken: true, needsBase: true,
      async fetch(p, o) {
        need(base(p), "Enter your Azure DevOps organization address, like https://dev.azure.com/your-org");
        const q = "SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.State] <> 'Removed' ORDER BY [System.ChangedDate] DESC";
        const w = await H(o.fetch, `${base(p)}/_apis/wit/wiql?$top=500&api-version=7.1`, { method: "POST", headers: jsonH(azH(p)), body: JSON.stringify({ query: q }) });
        const ids = ((w.json && w.json.workItems) || []).map(x => x.id).filter(x => x != null).slice(0, 500);
        const items = [];
        for (let i = 0; i < ids.length; i += 200) {
          const r = await H(o.fetch, `${base(p)}/_apis/wit/workitems?ids=${ids.slice(i, i + 200).join(",")}&fields=${AZ_FIELDS.join(",")}&errorPolicy=omit&api-version=7.1`, { headers: azH(p) });
          items.push(...((r.json && r.json.value) || []).filter(Boolean));
        }
        const closed = new Set(); const pairs = new Set(items.map(x => `${(x.fields || {})["System.TeamProject"]}|${(x.fields || {})["System.WorkItemType"]}`));
        for (const pt of pairs) { const [proj, type] = pt.split("|"); if (!proj || !type) continue; try { (await azStates(p, o, proj, type)).forEach(s => { if (s.category === "Completed" || s.category === "Removed") closed.add(`${proj}|${type}|${s.name}`); }); } catch (e) { /* fall back to state names */ } }
        return normalizeAzdo(items, base(p), closed.size ? closed : null);
      },
      close(p, item, o) { return azSetState(p, item, o, ["Completed"]); },
      reopen(p, item, o) { return azSetState(p, item, o, ["Proposed", "InProgress"]); },
    });
    def("linear", {
      label: "Linear issues", system: "linear", needsToken: true,
      async fetch(p, o) {
        const out = []; let after = null;
        for (let i = 0; i < 10; i++) {
          const d = await gql(p, o, LIN_ISSUES, { after });
          const c = d.viewer && d.viewer.assignedIssues; if (!c) break;
          out.push(...(c.nodes || []));
          if (!c.pageInfo || !c.pageInfo.hasNextPage) break; after = c.pageInfo.endCursor;
        }
        return normalizeLinear(out);
      },
      close(p, item, o) { return linSetState(p, item, o, ["completed"]); },
      reopen(p, item, o) { return linSetState(p, item, o, ["unstarted", "backlog", "started"]); },
    });
    // Gitea / Redmine for the sync server (the app's own definitions live in js/integrations/issue-sources.js and win when present).
    if (W5B && W5B.normalizeGitea) {
      const gtH = tok => ({ Accept: "application/json", Authorization: "token " + tok });
      def("gitea", {
        label: "Gitea issues", system: "gitea", needsToken: true, needsBase: true,
        async fetch(p, o) { need(base(p), "Enter the Gitea address"); const out = []; for (let page = 1; page <= 10; page++) { const r = await H(o.fetch, `${base(p)}/api/v1/repos/issues/search?type=issues&assigned=true&state=all&limit=50&page=${page}`, { headers: gtH(p.token) }); const l = Array.isArray(r.json) ? r.json : []; out.push(...l); if (l.length < 50) break; } return W5B.normalizeGitea(out); },
        async close(p, item, o) { await H(o.fetch, `${base(p)}/api/v1/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: jsonH(gtH(p.token)), body: JSON.stringify({ state: "closed" }) }); },
        async reopen(p, item, o) { await H(o.fetch, `${base(p)}/api/v1/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: jsonH(gtH(p.token)), body: JSON.stringify({ state: "open" }) }); },
      });
    }
    if (W5B && W5B.normalizeRedmine) {
      const rmH = tok => ({ Accept: "application/json", "X-Redmine-API-Key": tok });
      const rmSet = async (p, item, o, closed) => { const r = await H(o.fetch, `${base(p)}/issue_statuses.json`, { headers: rmH(p.token) }); const st = ((r.json && r.json.issue_statuses) || []).find(s => !!s.is_closed === closed); need(st, closed ? "Redmine has no closed status" : "Redmine has no open status"); await H(o.fetch, `${base(p)}/issues/${item.ref.id}.json`, { method: "PUT", headers: jsonH(rmH(p.token)), body: JSON.stringify({ issue: { status_id: st.id } }) }); };
      def("redmine", {
        label: "Redmine issues", system: "redmine", needsToken: true, needsBase: true,
        async fetch(p, o) { need(base(p), "Enter the Redmine address"); const out = []; for (let off = 0; off < 1000; off += 100) { const r = await H(o.fetch, `${base(p)}/issues.json?assigned_to_id=me&status_id=*&limit=100&offset=${off}&sort=updated_on:desc`, { headers: rmH(p.token) }); const l = (r.json && r.json.issues) || []; out.push(...l); if (l.length < 100 || out.length >= ((r.json && r.json.total_count) || 0)) break; } return W5B.normalizeRedmine(out, base(p)); },
        close(p, item, o) { return rmSet(p, item, o, true); },
        reopen(p, item, o) { return rmSet(p, item, o, false); },
      });
    }
    return added;
  }
  /* ---------------- Title / project templates and label mapping (Bugwarrior's templates, FULL-TASKWARRIOR row 230) ----------------
     A source's settings may hold titleTpl ("{title} ({repo}#{number})"), projectTpl ("{repo}") and labelMap
     ([{label, to}]: "tag:<name>" renames the tag (empty: no tag), "priority:H|M|L|0–5", "prop:<Property>=<value>").
     Applied to an issue source's items (not the two-way lists: Microsoft To Do, Planner) before they become or update tasks. */
  const TPL_KEYS = ["title", "repo", "number", "id", "state", "labels", "url"];
  const PRI_WORD = { h: 3, high: 3, m: 2, medium: 2, l: 1, low: 1, none: 0 };
  /** The placeholder values of a source item. The normalizers end every title with " (<identifier>)": that is cut off for {title}. */
  function tplVars(it) {
    const ref = (it && it.ref) || {}; const full = String((it && it.title) || "");
    const m = /^([\s\S]*\S) \(([^()]+)\)$/.exec(full); const ident = m ? m[2] : "";
    const num = ref.number != null ? ref.number : ref.iid != null ? ref.iid : (/(?<!\d)(\d+)$/.exec(ident) || /(?<!\d)(\d+)$/.exec(String(it.key || "")) || [])[1] || "";
    return { title: m ? m[1] : full, repo: String(it.list || ""), number: String(num), id: ident || String(it.key || ""), state: it.state || "", labels: (it.labels || []).join(", "), url: it.url || "" };
  }
  /** A template filled from vars; an unknown placeholder stays as typed. */
  const fillTpl = (tpl, vars) => String(tpl || "").replace(/\{(\w+)\}/g, (all, k) => (TPL_KEYS.includes(k) ? vars[k] : all));
  /** The placeholders of a template that are not known (the settings preview flags them). */
  const unknownPlaceholders = tpl => [...new Set((String(tpl || "").match(/\{(\w+)\}/g) || []).filter(x => !TPL_KEYS.includes(x.slice(1, -1))))];
  /** A label map from its text, one "label = target" (or →, ->) per line; lines that don't read are returned in bad. */
  function parseLabelMap(text) {
    const map = [], bad = [];
    String(text || "").split(/\r?\n/).forEach(line => {
      const l = line.trim(); if (!l || l.startsWith("#")) return;
      let pos = -1, len = 0; // the first separator
      for (const sep of ["=", "->", "→"]) { const i = l.indexOf(sep); if (i > 0 && (pos < 0 || i < pos)) { pos = i; len = sep.length; } }
      const label = pos > 0 ? l.slice(0, pos).trim() : "", to = pos > 0 ? l.slice(pos + len).trim() : "";
      if (!label || !labelTarget(to)) { bad.push(l); return; }
      map.push({ label: label.slice(0, 100), to: to.slice(0, 200) });
    });
    return { map: map.slice(0, 50), bad };
  }
  const labelMapText = map => (Array.isArray(map) ? map : []).map(x => `${x.label} = ${x.to}`).join("\n");
  /** What a label map target means: {tag} (a name, empty = no tag), {priority: 0–5} or {prop, value}; null when it does not read. */
  function labelTarget(to) {
    const v = String(to == null ? "" : to).trim(); let m;
    if ((m = /^priority:\s*(\S+)$/i.exec(v))) { const w = m[1].toLowerCase(); const n = Object.hasOwn(PRI_WORD, w) ? PRI_WORD[w] : /^[0-5]$/.test(w) ? +w : null; return n == null ? null : { priority: n }; }
    if (/^prop:/i.test(v) && v.indexOf("=") > 5) { const name = v.slice(5, v.indexOf("=")).trim(); if (name) return { prop: name, value: v.slice(v.indexOf("=") + 1).trim() }; }
    if (/^(?:priority|prop):/i.test(v)) return null;
    return { tag: v.replace(/^tag:\s*/i, "").replace(/^#/, "").trim() };
  }
  /** The source's templates and label map applied to its items: new item objects with title, labels, priority, tplProject
   *  (the project name from projectTpl) and props ({property name: value}) set. Items pass unchanged when nothing is set. */
  function applyTemplates(items, src) {
    const s = src || {}; const map = Array.isArray(s.labelMap) ? s.labelMap : [];
    if (!s.titleTpl && !s.projectTpl && !map.length) return items;
    const rules = map.map(x => ({ label: String(x.label || "").toLowerCase(), t: labelTarget(x.to) })).filter(x => x.label && x.t);
    return (items || []).map(it => {
      if (!it) return it;
      const v = tplVars(it); const out = Object.assign({}, it);
      if (s.titleTpl) { const t = fillTpl(s.titleTpl, v).replace(/\s+/g, " ").trim(); if (t) out.title = t.slice(0, 500); }
      if (s.projectTpl) { const p = fillTpl(s.projectTpl, v).replace(/\s+/g, " ").trim(); if (p) out.tplProject = p.slice(0, 120); }
      if (rules.length) {
        const labels = []; const props = {}; let pri = null;
        (it.labels || []).forEach(l => {
          const r = rules.find(x => x.label === String(l).toLowerCase());
          if (!r) { labels.push(l); return; }
          if (r.t.tag != null) { if (r.t.tag) labels.push(r.t.tag); }
          else if (r.t.priority != null) pri = Math.max(pri == null ? 0 : pri, r.t.priority); // the highest mapped priority wins
          else props[r.t.prop] = r.t.value;
        });
        out.labels = labels; if (pri != null) out.priority = pri; if (Object.keys(props).length) out.props = props;
      }
      return out;
    });
  }

  const NEW_TYPES = ["jira", "openproject", "azdo", "linear"];
  const api = { installSources, NEW_TYPES, normalizeJira, normalizeOpenProject, normalizeAzdo, normalizeLinear, adfText, b64, TPL_KEYS, tplVars, fillTpl, unknownPlaceholders, parseLabelMap, labelMapText, labelTarget, applyTemplates };
  if (globalThis.window) Object.assign(W10I, api); // the page: W10I is js/platform/web-push.js's
  else module.exports = api; // Node: tests, the server vendor
})();

(function () {
  if (!globalThis.W10IUI) return; // also skips Node (tests, the server vendor)
  const W = W10IUI;
  const { $1, IT, META, api, apps, artifact, refresh, server } = W._h;
  const { html } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  /* ---------------- Issue providers in Settings → Integrations → Issues ---------------- */
  if (typeof Sources !== "undefined") {
    const added = W10I.installSources(Sources, typeof W5B !== "undefined" ? W5B : null);
    // like js/core/sandbox.js: integrations that reach outside stay off in the sample-data sandbox
    added.forEach(k => { const d = Sources.SOURCES[k]; ["fetch", "close", "reopen"].forEach(m => { const fn = d[m]; if (typeof fn === "function" && !d["w5b" + m]) { d[m] = function () { if (window.W5BUI && W5BUI.sandbox) return Promise.reject({ code: "sandbox", message: IT("sandbox", "Sync is off in the sandbox.") }); return fn.apply(this, arguments); }; d["w5b" + m] = true; } }); });
    // A web page sends Jira / OpenProject worklogs through the sync server. js/integrations/issue-providers.js routes them
    // at start-up, but that ran before this file (lazy since the start-up split), so route the entries added here now.
    if (typeof W12U !== "undefined" && typeof W12U.routeWorklogs === "function") W12U.routeWorklogs(); // W12U: a top-level const (js/settings/look-presets.js)
  }
  AFTER.push(() => {
    const f = $1('form[data-form="gx-src-add"]'); if (!f || f.querySelector('[name="w10iUser"]')) return;
    const grid = f.querySelector(".fl-grid") || f;
    grid.insertAdjacentHTML("beforeend", String(html`<label class="w10i-user">${IT("srcUser", "Account e-mail (Jira Cloud)")}<input class="ctl" name="w10iUser" type="email" autocomplete="off" spellcheck="false"></label>`));
    const hint = document.createElement("p"); hint.className = "muted w10i-small w10i-src-hint";
    hint.textContent = IT("srcHint", "Jira Cloud: your site address (https://your-team.atlassian.net), account e-mail and an API token. OpenProject: its address and an API key. Azure DevOps: https://dev.azure.com/your-organization and a personal access token. Linear: a personal API key. Completing a task can close the item there.");
    f.appendChild(hint);
  });
  const sayGX = m => { if (window.SourcesUI && SourcesUI.msg) SourcesUI.msg.src = { msg: m, kind: "err" }; refresh(); };
  {
    if (typeof ACT["form:gx-src-add"] === "function") Layers.add("act:form:gx-src-add", (args, inner) => {
      const f = args[0]; const type = f.type && f.type.value; const def = typeof Sources !== "undefined" && Sources.SOURCES[type];
      const user = f.w10iUser ? f.w10iUser.value.trim() : "";
      if (def && W10I.NEW_TYPES.includes(type)) {
        if (def.needsBase && !f.baseUrl.value.trim()) { sayGX(IT("srcNeedBase", "Enter the server address for this source.")); return; }
        if (def.needsUser && !user) { sayGX(IT("srcNeedUser", "Enter the e-mail address of your Jira account.")); return; }
      }
      const G = window.SourcesUI; const before = G && G.srcList ? G.srcList().length : 0;
      const r = inner(args);
      if (user && G && G.srcList && G.srcList().length > before) { const l = G.srcList(); l[l.length - 1].user = user; G.srcSave(l); }
      return r;
    });
  }

  /* ---------------- Jira / OpenProject in the installed web app (audit round 8) ----------------
     Jira Cloud (API tokens) and OpenProject send no CORS headers for browser requests, so a plain web page can't call them.
     With a Trellis Sync server connected, the page hands these sources to the server's runner (PATCH /v1/integrations once
     with the token, then POST /v1/integrations/sources/sync) and a normal sync brings the tasks here. Without one it says
     plainly that a sync server or the desktop app is needed. The Trellis apps (native fetch) keep calling them directly. */
  const SERVER_ONLY = { jira: "Jira", openproject: "OpenProject" }; // + every provider js/integrations/issue-providers.js loads on first use (def.webName: ClickUp, Trello, Deck, Bugwarrior's trackers)
  const webPage = () => !apps() && !artifact();
  /** For a source that refuses requests from a web page: run it through the user's Trellis Sync server, or throw needs_server when there is none; null when not needed. */
  async function serverRunner(src) {
    const name = src && (SERVER_ONLY[src.type] || (Sources.SOURCES[src.type] || {}).webName);
    if (!name || !webPage()) return null;
    const s = await server();
    if (!s) throw { code: "needs_server", message: IT("needsServer", "{name} doesn't accept requests from a web page. Connect a Trellis Sync server (Settings → Sync) and Trellis syncs {name} through it, or use the Trellis desktop app.", { name }) };
    const cur = await api("GET", "/v1/integrations");
    if (cur && cur.sourcesAvailable === false) throw { code: "tool_error", message: IT("srvNoSources", "Your Trellis Sync server can't run task sources yet; update it.") };
    const mine = { id: src.id, type: src.type, baseUrl: src.baseUrl || undefined, user: src.user || undefined, projectName: src.projectName || undefined, writeBack: !!src.writeBack, titleTpl: src.titleTpl || "", projectTpl: src.projectTpl || "", labelMap: src.labelMap || [] };
    if (!src.sentToServer && src.token) mine.token = src.token;
    const others = ((cur && cur.sources) || []).filter(x => x.id !== src.id).map(x => ({ id: x.id, type: x.type }));
    await api("PATCH", "/v1/integrations", { sources: others.concat([mine]) });
    src.sentToServer = true;
    const res = await api("POST", "/v1/integrations/sources/sync", { ids: [src.id] });
    const r = ((res && res.results) || []).find(x => x.id === src.id) || {};
    if (r.error) { const m = /^([a-z_]+):\s*(?!\s)(.*)$/.exec(String(r.error)); throw { code: m ? m[1] : "tool_error", message: m ? m[2] : String(r.error), viaServer: true }; }
    W.lastServerRun = { id: src.id, at: Date.now() };
    if (typeof syncNow === "function") { const pv = (META().get("sync", {}) || {}).provider; if (pv) { try { await syncNow(pv); } catch (e) { /* the tasks arrive with the next sync */ } } }
    return { created: r.created || 0, updated: r.updated || 0, completed: r.completed || 0, reopened: r.reopened || 0, closedRemote: r.closedRemote || 0, reopenedRemote: r.reopenedRemote || 0, unchanged: r.unchanged || 0, conflicts: r.conflicts || 0, viaServer: true };
  }
  if (window.SourcesUI) window.SourcesUI.serverRunner = serverRunner;
  W.serverRunner = serverRunner;

  /* ---------------- Title / project templates and label mapping per issue source (strings bwt.*) ----------------
     js/integrations/task-sources.js passes each sync's items through SourcesUI.tplItems, takes the project from item.tplProject
     and sets mapped properties with SourcesUI.tplProps. The fields are added to each issue source's row in Settings → Task sources. */
  const BT = LXP("bwt.");
  /** An issue source: one-way items (not the two-way Microsoft lists, which keep their own titles). */
  const issueSource = type => { const d = Sources.SOURCES[type]; return !!d && !d.update && !d.graph; }; // Sources: js/integrations/sources.js, a start-up file
  const SAMPLE = { key: "acme/web#42", title: "Fix the login page (acme/web#42)", list: "acme/web", ref: { repo: "acme/web", number: 42 }, labels: ["bug", "ui"], state: "open", url: "https://example.com/acme/web/issues/42" };
  if (window.SourcesUI) {
    SourcesUI.tplItems = (items, src, def) => (def && (def.update || def.graph) ? items : W10I.applyTemplates(items, src));
    /** Mapped label properties on a new task: the source project's property of that name (a choice by its option's name). */
    SourcesUI.tplProps = (id, props) => {
      const t = S.tasks[id]; const p = t && S.projects[t.projectId]; if (!p || !Array.isArray(p.fields)) return;
      const cf = Object.assign({}, t.cf); let n = 0;
      Object.entries(props || {}).forEach(([name, v]) => {
        const f = p.fields.find(x => String(x.name || "").toLowerCase() === String(name).toLowerCase()); if (!f) return;
        if (f.type === "select") { const o = (f.options || []).find(x => String(x.name || "").toLowerCase() === String(v).toLowerCase()); if (!o) return; cf[f.id] = o.id; }
        else if (f.type === "number") { if (!isFinite(+v)) return; cf[f.id] = +v; }
        else cf[f.id] = String(v);
        n++;
      });
      if (n) updateTask(id, { cf }, { by: "sources" });
    };
  }
  /** The preview line under the fields: the sample issue's title and project, unknown placeholders and unreadable map lines flagged. */
  function tplPreview(f) {
    const src = { titleTpl: f.titleTpl.value.trim(), projectTpl: f.projectTpl.value.trim(), labelMap: W10I.parseLabelMap(f.labelMap.value).map };
    const it = W10I.applyTemplates([SAMPLE], src)[0];
    const out = [BT("prev", "Example: “{title}” in project {project}, tags {tags}", { title: it.title, project: it.tplProject || f.dataset.proj || "", tags: (it.labels || []).join(", ") || "—" })];
    const unk = W10I.unknownPlaceholders(src.titleTpl + " " + src.projectTpl);
    if (unk.length) out.push(BT("unknown", "Unknown placeholders, shown as typed: {list}", { list: unk.join(" ") }));
    const bad = W10I.parseLabelMap(f.labelMap.value).bad;
    if (bad.length) out.push(BT("badMap", "Lines that don't read: {lines}", { lines: bad.join("; ") }));
    const el = f.querySelector(".bwt-prev"); el.textContent = out.join(" · "); el.classList.toggle("warn", !!(unk.length || bad.length));
  }
  /** The "Title, project and labels" fields for source s's row (proj: the project its tasks go into without a template). */
  const tplHTML = (s, proj) => String(html`<details class="bwt"><summary>${BT("sum", "Title, project and labels")}</summary>
    <form class="bwt-form" data-form="bwt-save" data-v="${s.id}" data-proj="${proj}"><div class="fl-grid">
      <label>${BT("title", "Title template")}<input class="ctl" name="titleTpl" value="${s.titleTpl || ""}" placeholder="{title} ({repo}#{number})" spellcheck="false" autocomplete="off"></label>
      <label>${BT("project", "Project template")}<input class="ctl" name="projectTpl" value="${s.projectTpl || ""}" placeholder="{repo}" spellcheck="false" autocomplete="off"></label></div>
      <label>${BT("labels", "Label map, one per line: label = tag:name, priority:H or prop:Property=value")}<textarea class="ctl" name="labelMap" rows="3" spellcheck="false" placeholder="bug = tag:defect">${W10I.labelMapText(s.labelMap)}</textarea></label>
      <p class="muted">${BT("keys", "Placeholders: {keys}. Empty fields keep the source's own titles and project.", { keys: W10I.TPL_KEYS.map(k => "{" + k + "}").join(" ") })}</p>
      <p class="muted bwt-prev" aria-live="polite"></p>
      <div class="fl-inline"><button class="btn sm" type="submit">${BT("save", "Save templates")}</button></div></form></details>`);
  AFTER.push(() => {
    const G = window.SourcesUI; if (!G || !G.srcList) return;
    document.querySelectorAll(".gx-src[data-gx-src]").forEach(row => {
      if (row.querySelector(".bwt")) return;
      const s = G.srcList().find(x => x.id === row.dataset.gxSrc); if (!s || !issueSource(s.type)) return;
      row.insertAdjacentHTML("beforeend", tplHTML(s, s.projectName || Sources.SOURCES[s.type].label));
      const f = row.querySelector("form.bwt-form"); f.addEventListener("input", () => tplPreview(f)); tplPreview(f);
    });
  });
  ACT["form:bwt-save"] = f => {
    const G = window.SourcesUI; if (!G || !G.srcList) return;
    const lm = W10I.parseLabelMap(f.labelMap.value);
    if (lm.bad.length) { G.msg.src = { msg: BT("badMap", "Lines that don't read: {lines}", { lines: lm.bad.join("; ") }), kind: "err" }; refresh(); return; }
    G.srcSave(G.srcList().map(s => (s.id === f.dataset.v ? Object.assign(s, { titleTpl: f.titleTpl.value.trim().slice(0, 300), projectTpl: f.projectTpl.value.trim().slice(0, 200), labelMap: lm.map }) : s)));
    G.msg.src = { msg: BT("saved", "Templates saved. They apply from the next sync."), kind: "ok" }; refresh();
  };
})();
