/* Vendored from the Trellis app (js/integrations/tracker-sources.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Jira, OpenProject, Azure DevOps, Linear sources (pure: W10I; Node, server vendor) and Settings rows (prefix w10i). Loads at
 * start-up (index.html). Registers: AFTER, SOURCE_LABELS, Layers: act:form:gx-src-add. Tests: test/wave10-int.smoke.js,
 * test/wave10-int.test.js. */
"use strict";
(() => {
  const msOf = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; const n = Date.parse(v); return Number.isFinite(n) ? n : 0; };
  const trim = (s, n = 4000) => String(s == null ? "" : s).slice(0, n);
  /** Plain text of an HTML description (line breaks kept, tags dropped, common entities decoded). */
  const strip = s => String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();
  const base = p => String((p && p.baseUrl) || "").trim().replace(/\/+$/, "");
  const b64 = s => { const bytes = new TextEncoder().encode(String(s)); let bin = ""; bytes.forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };
  const jsonH = (h, ct) => Object.assign({ "Content-Type": ct || "application/json" }, h);
  const need = (cond, msg) => { if (!cond) throw { code: "tool_error", message: msg }; };
  let GXR = null; // the GX object the sources were installed on (its http() wrapper)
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
   * Add the providers to GX.SOURCES. Each: fetch(p, o) → items, close / reopen(p, item, o) (status back-sync). p: the
   * saved source {baseUrl, token, user}; o: {fetch}. W5B (js/integrations/issue-sources.js) gives the Gitea / Redmine normalizers, which the
   * app's browser part already registers; the sync server gets them from here.
   */
  function installSources(GX, W5B) {
    if (!GX || !GX.SOURCES || !GX.http) return [];
    GXR = GX; const S = GX.SOURCES; const added = [];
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
  const NEW_TYPES = ["jira", "openproject", "azdo", "linear"];
  const api = { installSources, NEW_TYPES, normalizeJira, normalizeOpenProject, normalizeAzdo, normalizeLinear, adfText, b64 };
  if (globalThis.window) Object.assign(W10I, api); // the page: W10I is js/platform/web-push.js's
  else module.exports = api; // Node: tests, the server vendor
})();

(function () {
  if (!globalThis.W10IUI) return; // also skips Node (tests, the server vendor)
  const W = W10IUI;
  const { $1, IT, META, api, apps, artifact, refresh, server } = W._h;
  /* ---------------- 2. Issue providers in Settings → Integrations → Issues ---------------- */
  if (typeof GX !== "undefined") {
    const added = W10I.installSources(GX, typeof W5B !== "undefined" ? W5B : null);
    // like js/core/sandbox.js: integrations that reach outside stay off in the sample-data sandbox
    added.forEach(k => { const d = GX.SOURCES[k]; ["fetch", "close", "reopen"].forEach(m => { const fn = d[m]; if (typeof fn === "function" && !d["w5b" + m]) { d[m] = function () { if (window.W5BUI && W5BUI.sandbox) return Promise.reject({ code: "sandbox", message: IT("sandbox", "Sync is off in the sandbox.") }); return fn.apply(this, arguments); }; d["w5b" + m] = true; } }); });
  }
  SOURCE_LABELS.push(() => Object.assign({ jira: IT("srcJira", "Jira issues assigned to me"), openproject: IT("srcOp", "OpenProject work packages assigned to me"), azdo: IT("srcAz", "Azure DevOps work items assigned to me"), linear: IT("srcLin", "Linear issues assigned to me") },
      Object.fromEntries(Object.entries(GX.SOURCES).filter(e => e[1].bw).map(([k, d]) => [k, LX("w12u.srcBw", "{name}: assigned to me", { name: d.webName })])), // lib/bw-sources.js (js/integrations/issue-providers.js)
      (() => { try { return GX.SOURCES.clickup; } catch (e) { return null; } })() ? { clickup: LX("w12u.srcClickup", "ClickUp tasks assigned to me"), trello: LX("w12u.srcTrello", "Trello cards I'm a member of"), deck: LX("w12u.srcDeck", "Nextcloud Deck cards assigned to me") } : {})); // wave 12 (js/integrations/issue-sources-more.js)
  AFTER.push(() => {
    const f = $1('form[data-form="gx-src-add"]'); if (!f || f.querySelector('[name="w10iUser"]')) return;
    const grid = f.querySelector(".fl-grid") || f;
    grid.insertAdjacentHTML("beforeend", `<label class="w10i-user">${esc(IT("srcUser", "Account e-mail (Jira Cloud)"))}<input class="ctl" name="w10iUser" type="email" autocomplete="off" spellcheck="false"></label>`);
    const hint = document.createElement("p"); hint.className = "muted w10i-small w10i-src-hint";
    hint.textContent = IT("srcHint", "Jira Cloud: your site address (https://your-team.atlassian.net), account e-mail and an API token. OpenProject: its address and an API key. Azure DevOps: https://dev.azure.com/your-organization and a personal access token. Linear: a personal API key. Completing a task can close the item there.");
    f.appendChild(hint);
  });
  const sayGX = m => { if (window.GXUI && GXUI.msg) GXUI.msg.src = { msg: m, kind: "err" }; refresh(); };
  {
    if (typeof ACT["form:gx-src-add"] === "function") Layers.add("act:form:gx-src-add", (args, inner) => {
      const f = args[0]; const type = f.type && f.type.value; const def = typeof GX !== "undefined" && GX.SOURCES[type];
      const user = f.w10iUser ? f.w10iUser.value.trim() : "";
      if (def && W10I.NEW_TYPES.includes(type)) {
        if (def.needsBase && !f.baseUrl.value.trim()) { sayGX(IT("srcNeedBase", "Enter the server address for this source.")); return; }
        if (def.needsUser && !user) { sayGX(IT("srcNeedUser", "Enter the e-mail address of your Jira account.")); return; }
      }
      const G = window.GXUI; const before = G && G.srcList ? G.srcList().length : 0;
      const r = inner(args);
      if (user && G && G.srcList && G.srcList().length > before) { const l = G.srcList(); l[l.length - 1].user = user; G.srcSave(l); }
      return r;
    });
  }

  /* ---------------- 2b. Jira / OpenProject in the installed web app (audit round 8) ----------------
     Jira Cloud (API tokens) and OpenProject send no CORS headers for browser requests, so a plain web page can't call them.
     With a Trellis Sync server connected, the page hands these sources to the server's runner (PATCH /v1/integrations once
     with the token, then POST /v1/integrations/sources/sync) and a normal sync brings the tasks here. Without one it says
     plainly that a sync server or the desktop app is needed. The Trellis apps (native fetch) keep calling them directly. */
  const SERVER_ONLY = { jira: "Jira", openproject: "OpenProject" }; // + every provider js/integrations/issue-providers.js loads on first use (def.webName: ClickUp, Trello, Deck, Bugwarrior's trackers)
  const webPage = () => !apps() && !artifact();
  /** For a source that refuses requests from a web page: run it through the user's Trellis Sync server, or throw needs_server when there is none; null when not needed. */
  async function serverRunner(src) {
    const name = src && (SERVER_ONLY[src.type] || (GX.SOURCES[src.type] || {}).webName);
    if (!name || !webPage()) return null;
    const s = await server();
    if (!s) throw { code: "needs_server", message: IT("needsServer", "{name} doesn't accept requests from a web page. Connect a Trellis Sync server (Settings → Sync) and Trellis syncs {name} through it, or use the Trellis desktop app.", { name }) };
    const cur = await api("GET", "/v1/integrations");
    if (cur && cur.sourcesAvailable === false) throw { code: "tool_error", message: IT("srvNoSources", "Your Trellis Sync server can't run task sources yet; update it.") };
    const mine = { id: src.id, type: src.type, baseUrl: src.baseUrl || undefined, user: src.user || undefined, projectName: src.projectName || undefined, writeBack: !!src.writeBack };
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
  if (window.GXUI) window.GXUI.serverRunner = serverRunner;
  W.serverRunner = serverRunner;
})();
