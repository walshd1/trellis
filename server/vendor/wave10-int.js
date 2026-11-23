/* Vendored from the Trellis app (js/wave10-int.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis wave 10 — integrations (builder D, prefix w10i).
 *   1. Web Push reminders with Trellis closed (Todoist #35, Mindwtr 170): the service-worker side (W10I.swInstall), and
 *      Settings → Reminders → Notifications with Trellis closed (subscribe / unsubscribe this device on the sync server).
 *   2. Issue providers on the GX.SOURCES contract (Super Productivity SP-D07): Jira Cloud (REST v3), OpenProject (API v3),
 *      Azure DevOps (WIQL + work items), Linear (GraphQL); plus Gitea / Redmine for the sync server's own runner.
 *   3. Automation hooks (Todoist #101): Settings → Integrations → Automation (outgoing signed webhooks, incoming
 *      webhook URLs, Slack daily digest) on the user's Trellis Sync server.
 *   4. Plug-in install (SP-D15): from a ZIP file, from a URL (through the sync server or a native build) and from a
 *      curated catalogue (a JSON index file the user can point at a URL); manifest checked, SHA-256 shown before install.
 * Clean-room: written from the services' public API documentation (Atlassian Jira Cloud REST v3, OpenProject API v3,
 * Azure DevOps REST 7.1, Linear GraphQL, Gitea API v1, Redmine REST) and the W3C Push API / Notifications API. No code
 * copied from Super Productivity, Mindwtr, Vikunja or any other app.
 *
 * Pure part (global W10I, also module.exports; the sync server vendors this file):
 *   installSources(GX, W5B)                  adds jira, openproject, azdo, linear (and gitea, redmine when missing)
 *   normalizeJira/normalizeOpenProject/normalizeAzdo/normalizeLinear(list, …) → source items
 *   adfText(doc)                              Atlassian Document Format → plain text
 *   swInstall(self)                           service worker: show pushed reminders with Complete / Snooze actions
 *   checkManifest(m, files) / unzipPlugin(bytes, Zip) / parseIndex(json) / sha256Hex(bytes)   plug-in install
 */
"use strict";
const W10I = (() => {
  const msOf = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; const n = Date.parse(v); return Number.isFinite(n) ? n : 0; };
  const trim = (s, n = 4000) => String(s == null ? "" : s).slice(0, n);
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
  function normalizeJira(list, b) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.key).map(i => {
      const f = i.fields || {}; const cat = f.status && f.status.statusCategory && f.status.statusCategory.key;
      const proj = (f.project && (f.project.name || f.project.key)) || String(i.key).split("-")[0];
      return { key: i.key, title: `${f.summary || "Issue"} (${i.key})`, notes: trim(adfText(f.description)), url: b ? `${b}/browse/${i.key}` : "", state: cat === "done" ? "closed" : "open", updatedAt: msOf(f.updated),
        due: f.duedate ? String(f.duedate).slice(0, 10) : null, labels: (f.labels || []).map(String), priority: f.priority ? JIRA_PRI[String(f.priority.name || "").toLowerCase()] || 0 : 0, list: proj, ref: { key: i.key, id: i.id || null } };
    });
  }
  const jiraH = p => ({ Accept: "application/json", Authorization: p.user ? "Basic " + b64(`${p.user}:${p.token}`) : "Bearer " + p.token });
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
  async function opStatuses(p, o) { const r = await H(o.fetch, `${base(p)}/api/v3/statuses`, { headers: opH(p) }); return ((r.json && r.json._embedded && r.json._embedded.elements) || []).map(s => ({ id: s.id, name: s.name, isClosed: !!s.isClosed, isDefault: !!s.isDefault })); }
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
  async function azSetState(p, item, o, cats) {
    const st = await azStates(p, o, item.ref.project, item.ref.type);
    const target = cats.map(c => st.find(s => s.category === c)).find(Boolean);
    need(target, `Azure DevOps has no ${cats[0] === "Completed" ? "completed" : "new"} state for ${item.ref.type}.`);
    await H(o.fetch, `${base(p)}/_apis/wit/workitems/${encodeURIComponent(item.ref.id)}?api-version=7.1`, { method: "PATCH", headers: jsonH(azH(p), "application/json-patch+json"), body: JSON.stringify([{ op: "add", path: "/fields/System.State", value: target.name }]) });
  }

  /* ---------------- Linear (GraphQL, personal API key or OAuth token) ---------------- */
  const LIN = p => (base(p) || "https://api.linear.app").replace(/\/graphql$/, "") + "/graphql";
  const linH = p => ({ Accept: "application/json", Authorization: /^lin_api_/.test(String(p.token || "")) ? p.token : "Bearer " + p.token }); // personal keys go bare, OAuth tokens as Bearer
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
  function normalizeLinear(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.id).map(i => {
      const t = i.state && i.state.type;
      return { key: i.id, title: `${i.title || "Issue"} (${i.identifier || i.id})`, notes: trim(i.description || ""), url: i.url || "", state: t === "completed" || t === "canceled" ? "closed" : "open", updatedAt: msOf(i.updatedAt),
        due: i.dueDate || null, labels: ((i.labels && i.labels.nodes) || []).map(l => l && l.name).filter(Boolean), priority: { 1: 4, 2: 3, 3: 2, 4: 1 }[i.priority] || 0, list: (i.team && i.team.name) || "Linear", ref: { id: i.id, identifier: i.identifier || "", teamId: (i.team && i.team.id) || "" } };
    });
  }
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
   * saved source {baseUrl, token, user}; o: {fetch}. W5B (js/wave5-big.js) gives the Gitea / Redmine normalizers, which the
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
      /** Worklog upload (js/wave5-big.js): tracked time of one day as a Jira worklog on the issue. */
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
    // Gitea / Redmine for the sync server (the app's own definitions live in js/wave5-big.js and win when present).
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

  /* ---------------- service worker: pushed reminders ---------------- */
  /**
   * Install push + notificationclick handlers on a service worker global. Payload (JSON, from the sync server):
   * {title, body, tag, taskId, at, actionUrl, openUrl, labels: {complete, snooze}, snoozeMin}.
   * Complete / Snooze POST to actionUrl (a per-reminder secret URL on the sync server, no other credentials) with
   * mode "no-cors", so it works from any origin; a plain click focuses or opens Trellis on the task.
   */
  function swInstall(sw) {
    if (!sw || typeof sw.addEventListener !== "function") return false;
    sw.addEventListener("push", e => {
      let d = {};
      try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text ? e.data.text() : "" }; }
      const L = d.labels || {};
      const actions = d.actionUrl ? [{ action: "complete", title: L.complete || "Complete" }, { action: "snooze", title: L.snooze || "Snooze 10 min" }] : [];
      const opts = { body: String(d.body || ""), tag: String(d.tag || d.taskId || "trellis"), renotify: true, data: d, actions, timestamp: d.at ? Date.parse(d.at) || Date.now() : Date.now(), icon: d.icon || "assets/icons/icon-192.png", badge: d.badge || undefined };
      e.waitUntil(sw.registration.showNotification(String(d.title || "Trellis"), opts));
    });
    sw.addEventListener("notificationclick", e => {
      const n = e.notification; const d = (n && n.data) || {};
      if (n && n.close) n.close();
      if ((e.action === "complete" || e.action === "snooze") && d.actionUrl) {
        const u = `${d.actionUrl}${d.actionUrl.includes("?") ? "&" : "?"}a=${e.action}${e.action === "snooze" ? "&m=" + (d.snoozeMin || 10) : ""}`;
        e.waitUntil(sw.fetch(u, { method: "POST", mode: "no-cors", credentials: "omit", keepalive: true }).catch(() => null));
        return;
      }
      const target = d.openUrl || (d.taskId ? `./#task/${encodeURIComponent(d.taskId)}` : "./");
      e.waitUntil(sw.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
        const c = list && list[0];
        if (c) { try { c.postMessage({ type: "trellis-open-task", id: d.taskId || null }); } catch (err) { /* */ } return c.focus ? c.focus() : c; }
        return sw.clients.openWindow ? sw.clients.openWindow(target) : null;
      }));
    });
    return true;
  }

  /* ---------------- plug-in packages ---------------- */
  const PLUGIN_MAX = 200000;
  const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
  const VER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
  const cmpVer = (a, b) => { const x = String(a).split(/[.+-]/).map(n => parseInt(n, 10) || 0), y = String(b).split(/[.+-]/).map(n => parseInt(n, 10) || 0); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
  const PERMS = ["tasks.read", "tasks.write", "projects.read", "projects.write", "ui.commands", "ui.panel", "network"];
  /**
   * Check a plug-in manifest (manifest.json) and its files. m: parsed manifest; files: {name: text}.
   * Required: id (letters, digits, . _ -), name, version (x.y.z); main defaults to plugin.js and must be a file in the
   * package; manifestVersion 1 if given; minTrellis (x.y.z) not newer than this app. → {ok, errors[], warnings[], plugin}
   */
  function checkManifest(m, files, { appVersion = "0.0.0" } = {}) {
    const errors = [], warnings = [];
    if (!m || typeof m !== "object" || Array.isArray(m)) return { ok: false, errors: ["manifest.json is missing or isn't a JSON object."], warnings, plugin: null };
    if (m.manifestVersion != null && m.manifestVersion !== 1) errors.push(`manifestVersion ${m.manifestVersion} isn't supported (use 1).`);
    if (typeof m.id !== "string" || !ID_RE.test(m.id)) errors.push("id must be 2-64 letters, digits, dots, dashes or underscores.");
    if (typeof m.name !== "string" || !m.name.trim() || m.name.length > 60) errors.push("name is required (at most 60 characters).");
    if (typeof m.version !== "string" || !VER_RE.test(m.version)) errors.push("version must look like 1.0.0.");
    if (m.minTrellis != null && (!VER_RE.test(String(m.minTrellis)) || cmpVer(m.minTrellis, appVersion) > 0)) errors.push(`needs Trellis ${m.minTrellis} or newer (this is ${appVersion}).`);
    const main = typeof m.main === "string" && m.main ? m.main.replace(/^\.\//, "") : "plugin.js";
    if (/(^|\/)\.\.(\/|$)|^\//.test(main) || !/\.js$/i.test(main)) errors.push("main must be a .js file inside the package.");
    const code = files ? files[main] : undefined;
    if (typeof code !== "string") errors.push(`the package has no ${main}.`);
    else if (!code.trim()) errors.push(`${main} is empty.`);
    else if (code.length > PLUGIN_MAX) errors.push(`${main} is larger than ${PLUGIN_MAX / 1000} kB.`);
    const perms = Array.isArray(m.permissions) ? m.permissions.map(String) : [];
    perms.filter(x => !PERMS.includes(x)).forEach(x => warnings.push(`unknown permission “${x}” is ignored`));
    Object.keys(files || {}).filter(f => f !== main && f !== "manifest.json" && /\.js$/i.test(f)).forEach(f => warnings.push(`${f} isn't loaded (only ${main} runs)`));
    if (m.homepage != null && !/^https:\/\//i.test(String(m.homepage))) warnings.push("homepage isn't an https address and is ignored");
    const ok = !errors.length;
    return { ok, errors, warnings, plugin: ok ? { id: m.id, name: m.name.trim(), version: m.version, main, code, description: trim(m.description || "", 500), author: trim(m.author || "", 120), homepage: /^https:\/\//i.test(String(m.homepage || "")) ? String(m.homepage).slice(0, 300) : "", permissions: perms.filter(x => PERMS.includes(x)) } : null };
  }
  /** Read a plug-in ZIP (manifest.json at the root or inside one top folder) with js/io/zip.js → {manifest, files}. */
  async function unzipPlugin(bytes, Zip) {
    if (!Zip || !Zip.isZip(bytes)) throw new Error("That file isn't a ZIP archive.");
    const ents = await Zip.read(bytes, { maxEntries: 200, maxTotal: 4e6, maxEntry: 2e6 }); // zip-bomb caps (wave 11): a plug-in is small
    const names = ents.map(e => e.name);
    let prefix = "";
    if (!names.includes("manifest.json")) { const m = names.find(n => /^[^/]+\/manifest\.json$/.test(n)); if (!m) throw new Error("The ZIP has no manifest.json."); prefix = m.slice(0, m.indexOf("/") + 1); }
    const dec = new TextDecoder("utf-8"); const files = {};
    let total = 0;
    for (const e of ents) { if (!e.name.startsWith(prefix)) continue; const n = e.name.slice(prefix.length); if (!n || !/\.(js|json|md|txt|css|html)$/i.test(n)) continue; total += e.data.length; if (total > 2e6) throw new Error("The package is too large."); files[n] = dec.decode(e.data); }
    let manifest = null; try { manifest = JSON.parse(files["manifest.json"]); } catch (e) { throw new Error("manifest.json isn't valid JSON."); }
    return { manifest, files };
  }
  /** Curated catalogue index → {name, plugins: [{id, name, version, description, author, url, sha256, homepage, code?, manifest?}], errors}.
   * sha256 pins what runs: the ZIP file for a ZIP url, manifest.json followed by its main file for a manifest.json url
   * (SUP-R2-03), the code for an inline entry. */
  function parseIndex(j) {
    const errors = [];
    if (typeof j === "string") { try { j = JSON.parse(j); } catch (e) { return { name: "", plugins: [], errors: ["The catalogue isn't valid JSON."] }; } }
    if (!j || typeof j !== "object" || j.format !== "trellis-plugin-index" || !Array.isArray(j.plugins)) return { name: "", plugins: [], errors: ['The catalogue must be {"format": "trellis-plugin-index", "plugins": [...]}.'] };
    const plugins = [];
    j.plugins.slice(0, 200).forEach((p, i) => {
      if (!p || typeof p.id !== "string" || !ID_RE.test(p.id) || typeof p.name !== "string" || typeof p.version !== "string" || !VER_RE.test(p.version)) { errors.push(`entry ${i + 1} needs id, name and version`); return; }
      const hasUrl = typeof p.url === "string" && /^https?:\/\//i.test(p.url); const inline = p.manifest && typeof p.code === "string";
      if (!hasUrl && !inline) { errors.push(`${p.id}: needs an http(s) url or inline manifest and code`); return; }
      if (p.sha256 != null && !/^[a-f0-9]{64}$/i.test(String(p.sha256))) { errors.push(`${p.id}: sha256 must be 64 hex digits`); return; }
      plugins.push({ id: p.id, name: trim(p.name, 60), version: p.version, description: trim(p.description || "", 500), author: trim(p.author || "", 120), url: hasUrl ? p.url : "", sha256: p.sha256 ? String(p.sha256).toLowerCase() : "", homepage: /^https:\/\//i.test(String(p.homepage || "")) ? p.homepage : "", manifest: inline ? p.manifest : null, code: inline ? p.code : null });
    });
    return { name: trim(j.name || "", 80), plugins, errors };
  }
  /** SHA-256 of bytes or text → hex (Web Crypto: browsers and Node ≥ 19). */
  async function sha256Hex(data) {
    const c = typeof crypto !== "undefined" && crypto.subtle ? crypto : (typeof globalThis !== "undefined" && globalThis.crypto) || null;
    if (!c || !c.subtle) return "";
    const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const h = await c.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  /** The catalogue that ships with Trellis (inline plug-ins, so it works offline and on the claude.ai page). */
  const DEFAULT_INDEX = {
    format: "trellis-plugin-index", version: 1, name: "Trellis curated plug-ins",
    plugins: [
      { id: "trellis.inbox-zero", name: "Inbox zero badge", version: "1.0.0", author: "Trellis", description: "Adds a command that tells you how many tasks wait in the Inbox, and cheers when it is empty.",
        manifest: { manifestVersion: 1, id: "trellis.inbox-zero", name: "Inbox zero badge", version: "1.0.0", main: "plugin.js", permissions: ["tasks.read", "ui.commands"] },
        code: "trellis.command(\"inbox-count\", \"Count Inbox tasks\", async () => {\n  const list = await trellis.tasks.list(\"status = inbox\");\n  trellis.toast(list.length ? list.length + \" tasks in the Inbox\" : \"Inbox zero\");\n});" },
      { id: "trellis.overdue-digest", name: "Overdue digest", version: "1.0.0", author: "Trellis", description: "A command that lists your overdue tasks in one message.",
        manifest: { manifestVersion: 1, id: "trellis.overdue-digest", name: "Overdue digest", version: "1.0.0", main: "plugin.js", permissions: ["tasks.read", "ui.commands"] },
        code: "trellis.command(\"overdue\", \"Show overdue tasks\", async () => {\n  const list = await trellis.tasks.list(\"overdue\");\n  trellis.toast(list.length ? \"Overdue: \" + list.slice(0, 5).map(t => t.title).join(\", \") : \"Nothing is overdue\");\n});" },
    ],
  };

  return { installSources, NEW_TYPES, normalizeJira, normalizeOpenProject, normalizeAzdo, normalizeLinear, adfText, swInstall, checkManifest, unzipPlugin, parseIndex, sha256Hex, cmpVer, DEFAULT_INDEX, PLUGIN_MAX, b64 };
})();
if (typeof module !== "undefined") module.exports = W10I;

/* ======================================================================================================================
   Browser part
   ====================================================================================================================== */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof ACT === "undefined" || typeof S === "undefined") return;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w10i." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W10IUI = { msg: {}, busy: {}, push: { subs: null, here: null }, hooks: null, plg: { review: null, index: null }, fetch: null, env: null, newSecret: null, newIncoming: null, test: {} };
  const $1 = (s, r = document) => r.querySelector(s);
  const META = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("w10i-meta-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w10i-meta-" + k, JSON.stringify(v)); } catch (e) {} } });
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w10i-msg" role="status" data-w10i-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const PF = () => (typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null);
  // The native Trellis apps only: desktop (Tauri) and mobile (Capacitor). The installed web app (TRELLIS_PLATFORM "pwa") is a
  // browser page with the push-capable sw.js, so it is not one of them.
  const apps = () => {
    const w = window;
    if ((w.__TAURI__ && w.__TAURI__.core) || (w.Capacitor && typeof w.Capacitor.isNativePlatform === "function" && w.Capacitor.isNativePlatform())) return true;
    return ["desktop", "android", "ios", "mobile"].includes(w.TRELLIS_PLATFORM);
  };
  const artifact = () => !apps() && !!(window.claude && window.claude.use);
  const errMsg = e => (e && e.code === "no_server" ? IT("noServer", "Connect a Trellis Sync server first (Settings → Sync → Trellis Sync Server, direct).") : String((e && (e.message || e.code)) || e || "error").slice(0, 200));

  /* ---------------- sync server REST ---------------- */
  async function server() {
    if (W.test.server) return W.test.server;
    try { return window.W6D && typeof W6D.syncServer === "function" ? await W6D.syncServer() : null; } catch (e) { return null; }
  }
  async function api(method, path, body) {
    const s = await server(); if (!s) throw { code: "no_server" };
    const f = W.fetch || (typeof fetch === "function" ? fetch.bind(window) : null);
    let r; try { r = await f(s.base + path, { method, headers: Object.assign({ Authorization: "Bearer " + s.token, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw { code: "server_unavailable", message: IT("srvDown", "Your Trellis Sync server couldn't be reached.") }; }
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) throw { status: r.status, message: r.status === 404 && !(j && j.error) ? IT("srvOld", "Your Trellis Sync server doesn't support this yet; update it.") : (j && j.error) || "HTTP " + r.status };
    return j;
  }

  /* ---------------- 1. Notifications with Trellis closed (Web Push) ---------------- */
  const b64ToBytes = s => { const p = String(s).replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(p + "===".slice((p.length + 3) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
  const env = () => W.env || {
    supported: () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && /^https?:$/.test(location.protocol),
    permission: () => (typeof Notification !== "undefined" ? Notification.permission : "denied"),
    requestPermission: () => Notification.requestPermission(),
    registration: () => Promise.race([navigator.serviceWorker.getRegistration().then(r => r || navigator.serviceWorker.ready), new Promise(res => setTimeout(() => res(null), 4000))]),
  };
  /** Why push can't work on this device, or "" when it can. */
  function pushBlocker() {
    if (artifact()) return IT("pushArtifact", "The claude.ai page can't receive notifications while it is closed. Open Trellis as an installed web app (from your Trellis Sync server's address) or use the Trellis apps.");
    if (apps()) return IT("pushApps", "The Trellis apps schedule reminders on this device, so they show even when the app is closed. Nothing to set up here.");
    if (!env().supported()) return IT("pushNoSupport", "This browser can't receive push notifications here. Install Trellis as a web app (Add to Home Screen / Install) from an https address and try again.");
    return "";
  }
  const labels = () => ({ complete: IT("pushComplete", "Complete"), snooze: IT("pushSnooze", "Snooze 10 min"), due: IT("pushDue", "Due"), starts: IT("pushStarts", "Starts"), planned: IT("pushPlanned", "Planned"), reminder: IT("pushReminder", "Reminder"), dueToday: IT("pushDueToday", "Due today"), startsToday: IT("pushStartsToday", "Starts today") });
  /** This device's reminder preferences, which the server applies to what it pushes here (server/src/push-reminders.js). */
  const pushPrefs = () => { const st = S.settings || {}; const d = st.w10dDateRem; return { remindAtStart: st.remindAtStart !== false, remindAtDue: st.remindAtDue !== false, off: !!st.spvRemOff, dateRem: d && typeof d === "object" && /^\d{2}:\d{2}$/.test(d.time || "") ? { time: d.time, start: d.start !== false, due: d.due !== false } : null }; };
  /** Re-send this device's subscription when its reminder preferences changed since they were last sent. */
  async function pushPrefsSync() {
    const mine = META().get("w10iPush", null); if (!mine || W.busy.push || pushBlocker()) return;
    const prefs = pushPrefs(); if (JSON.stringify(prefs) === JSON.stringify(mine.prefs || null)) return;
    try {
      const reg = await env().registration(); const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; if (!sub) return;
      const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
      await api("POST", "/v1/push/subscriptions", { subscription: json, labels: labels(), prefs });
      META().set("w10iPush", Object.assign({}, mine, { prefs }));
    } catch (e) { /* tried again on the next settings change or start */ }
  }
  W.pushPrefs = pushPrefs; W.pushPrefsSync = pushPrefsSync;
  if (typeof window.saveSettings === "function") { const prevSave = window.saveSettings; window.saveSettings = function () { const r = prevSave.apply(this, arguments); clearTimeout(W.prefsTimer); W.prefsTimer = setTimeout(pushPrefsSync, 1500); return r; }; }
  setTimeout(pushPrefsSync, 5000);
  async function pushLoad() { try { const v = await api("GET", "/v1/push"); W.push.subs = v.subscriptions || []; W.push.key = v.publicKey; } catch (e) { W.push.subs = null; W.push.err = errMsg(e); } refresh(); }
  async function pushSubscribe() {
    if (W.busy.push) return; W.busy.push = true; say("push", IT("pushWorking", "Setting up…"));
    try {
      const why = pushBlocker(); if (why) throw { message: why };
      if (!(await server())) throw { code: "no_server" };
      const perm = env().permission() === "granted" ? "granted" : await env().requestPermission();
      if (perm !== "granted") throw { message: IT("pushDenied", "Notifications are blocked for Trellis. Allow them in the browser's site settings, then try again.") };
      const reg = await env().registration(); if (!reg || !reg.pushManager) throw { message: IT("pushNoSw", "The Trellis service worker isn't running. Reload the installed web app and try again.") };
      const v = await api("GET", "/v1/push");
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(v.publicKey) });
      const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
      const name = (navigator.userAgentData && navigator.userAgentData.platform) || (/Android/.test(navigator.userAgent) ? "Android" : /iPhone|iPad/.test(navigator.userAgent) ? "iOS" : /Mac/.test(navigator.userAgent) ? "Mac" : /Windows/.test(navigator.userAgent) ? "Windows" : "Browser");
      const r = await api("POST", "/v1/push/subscriptions", { subscription: json, label: IT("pushDevice", "{name} web app", { name }), labels: labels(), prefs: pushPrefs() });
      META().set("w10iPush", { endpoint: json.endpoint, id: r.id, at: Date.now(), prefs: pushPrefs() });
      W.push.subs = r.subscriptions; W.push.here = true;
      say("push", IT("pushOn", "Done. Reminders now reach this device even when Trellis is closed."), "ok");
    } catch (e) { say("push", errMsg(e), "err"); }
    finally { W.busy.push = false; refresh(); }
  }
  async function pushUnsubscribe(id) {
    W.busy.push = true; refresh();
    try {
      const mine = META().get("w10iPush", null);
      if (!id || (mine && mine.id === id)) {
        let ep = mine && mine.endpoint;
        try { const reg = !pushBlocker() ? await env().registration() : null; const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; if (sub) { ep = sub.endpoint || ep; await sub.unsubscribe(); } } catch (e) { /* the server copy is removed anyway */ }
        const r = await api("DELETE", "/v1/push/subscriptions" + (id ? "/" + encodeURIComponent(id) : ""), id ? undefined : { endpoint: ep || "" });
        META().set("w10iPush", null); W.push.here = false; W.push.subs = r.subscriptions;
      } else { const r = await api("DELETE", "/v1/push/subscriptions/" + encodeURIComponent(id)); W.push.subs = r.subscriptions; }
      say("push", IT("pushOff", "Turned off. That device no longer gets reminders while Trellis is closed."), "ok");
    } catch (e) { say("push", errMsg(e), "err"); }
    finally { W.busy.push = false; refresh(); }
  }
  ACT["w10i-push-on"] = () => pushSubscribe();
  ACT["w10i-push-off"] = el => pushUnsubscribe(el && el.dataset.v ? el.dataset.v : null);
  ACT["w10i-push-load"] = () => pushLoad();
  ACT["w10i-push-test"] = async () => { try { const r = await api("POST", "/v1/push/test"); say("push", IT("pushTested", "{n, plural, one {Sent a test notification to # device.} other {Sent a test notification to # devices.}}", { n: r.sent }), r.sent ? "ok" : "err"); } catch (e) { say("push", errMsg(e), "err"); } };
  SETTINGS_SECTIONS.push({ id: "w10i-push", title: () => IT("pushTitle", "Notifications with Trellis closed"), html: () => {
    const why = pushBlocker(); const mine = META().get("w10iPush", null); const on = !!mine;
    const list = W.push.subs;
    return `<p class="muted w10i-small">${esc(IT("pushHelp", "Your Trellis Sync server sends due reminders to this device as push notifications, so they appear even when Trellis is closed. Each notification has Complete and Snooze buttons."))}</p>
      ${why ? `<p class="callout w10i-note" data-w10i-why>${esc(why)}</p>` : `<div class="fl-inline"><button type="button" class="btn ${on ? "" : "primary"}" data-act="${on ? "w10i-push-off" : "w10i-push-on"}" ${W.busy.push ? "disabled" : ""}>${esc(on ? IT("pushTurnOff", "Turn off on this device") : IT("pushTurnOn", "Turn on for this device"))}</button>${on ? `<button type="button" class="btn sm" data-act="w10i-push-test">${esc(IT("pushTest", "Send a test notification"))}</button>` : ""}<button type="button" class="btn sm" data-act="w10i-push-load">${esc(IT("pushDevices", "Show devices"))}</button></div>`}
      ${Array.isArray(list) ? (list.length ? `<div class="stack w10i-list">${list.map(s => `<div class="hstack w10i-row"><span class="w10i-grow">${esc(s.label || s.endpointHost)}${mine && mine.id === s.id ? ` <span class="chip on">${esc(IT("pushThis", "this device"))}</span>` : ""}</span><span class="muted w10i-small">${esc(s.lastError ? IT("pushErr", "last send failed: {e}", { e: s.lastError }) : s.lastOk ? IT("pushOk", "working") : IT("pushNew", "no reminders yet"))}</span><button type="button" class="btn sm" data-act="w10i-push-off" data-v="${esc(s.id)}">${esc(IT("remove", "Remove"))}</button></div>`).join("")}</div>` : `<p class="muted w10i-small">${esc(IT("pushNone", "No device gets push reminders yet."))}</p>`) : ""}
      ${msgHTML("push")}`;
  } });
  cat("w10i-push", "reminders");
  // A click on a pushed reminder (service worker → page): open the task.
  try { if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener("message", e => { const d = e && e.data; if (d && d.type === "trellis-open-task" && d.id && S.tasks[d.id] && typeof openDrawer === "function") openDrawer(d.id); }); } catch (e) { /* */ }
  (function openFromHash() { const m = /^#task\/([^/?#]+)/.exec(location.hash || ""); if (m && typeof openDrawer === "function") setTimeout(() => { const id = decodeURIComponent(m[1]); if (S.tasks[id]) openDrawer(id); }, 400); })();

  /* ---------------- 2. Issue providers in Settings → Integrations → Issues ---------------- */
  if (typeof GX !== "undefined") {
    const added = W10I.installSources(GX, typeof W5B !== "undefined" ? W5B : null);
    // like js/wave5-big.js: integrations that reach outside stay off in the sample-data sandbox
    added.forEach(k => { const d = GX.SOURCES[k]; ["fetch", "close", "reopen"].forEach(m => { const fn = d[m]; if (typeof fn === "function" && !d["w5b" + m]) { d[m] = function () { if (window.W5BUI && W5BUI.sandbox) return Promise.reject({ code: "sandbox", message: IT("sandbox", "Sync is off in the sandbox.") }); return fn.apply(this, arguments); }; d["w5b" + m] = true; } }); });
  }
  {
    const prev = window.GX_SRC_LABELS;
    window.GX_SRC_LABELS = () => Object.assign({}, typeof prev === "function" ? prev() : {}, { jira: IT("srcJira", "Jira issues assigned to me"), openproject: IT("srcOp", "OpenProject work packages assigned to me"), azdo: IT("srcAz", "Azure DevOps work items assigned to me"), linear: IT("srcLin", "Linear issues assigned to me") },
      Object.fromEntries(Object.entries(GX.SOURCES).filter(e => e[1].bw).map(([k, d]) => [k, LX("w12u.srcBw", "{name}: assigned to me", { name: d.webName })])), // lib/bw-sources.js (js/wave12-ui.js)
      (() => { try { return GX.SOURCES.clickup; } catch (e) { return null; } })() ? { clickup: LX("w12u.srcClickup", "ClickUp tasks assigned to me"), trello: LX("w12u.srcTrello", "Trello cards I'm a member of"), deck: LX("w12u.srcDeck", "Nextcloud Deck cards assigned to me") } : {}); // wave 12 (js/integrations/issue-sources-more.js)
  }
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
    const orig = ACT["form:gx-src-add"];
    if (typeof orig === "function") ACT["form:gx-src-add"] = function (f) {
      const type = f.type && f.type.value; const def = typeof GX !== "undefined" && GX.SOURCES[type];
      const user = f.w10iUser ? f.w10iUser.value.trim() : "";
      if (def && W10I.NEW_TYPES.includes(type)) {
        if (def.needsBase && !f.baseUrl.value.trim()) { sayGX(IT("srcNeedBase", "Enter the server address for this source.")); return; }
        if (def.needsUser && !user) { sayGX(IT("srcNeedUser", "Enter the e-mail address of your Jira account.")); return; }
      }
      const G = window.GXUI; const before = G && G.srcList ? G.srcList().length : 0;
      const r = orig.apply(this, arguments);
      if (user && G && G.srcList && G.srcList().length > before) { const l = G.srcList(); l[l.length - 1].user = user; G.srcSave(l); }
      return r;
    };
  }

  /* ---------------- 2b. Jira / OpenProject in the installed web app (audit round 8) ----------------
     Jira Cloud (API tokens) and OpenProject send no CORS headers for browser requests, so a plain web page can't call them.
     With a Trellis Sync server connected, the page hands these sources to the server's runner (PATCH /v1/integrations once
     with the token, then POST /v1/integrations/sources/sync) and a normal sync brings the tasks here. Without one it says
     plainly that a sync server or the desktop app is needed. The Trellis apps (native fetch) keep calling them directly. */
  const SERVER_ONLY = { jira: "Jira", openproject: "OpenProject" }; // + every provider js/wave12-ui.js loads on first use (def.webName: ClickUp, Trello, Deck, Bugwarrior's trackers)
  const webPage = () => !apps() && !artifact();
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
    if (r.error) { const m = /^([a-z_]+):\s*(.*)$/.exec(String(r.error)); throw { code: m ? m[1] : "tool_error", message: m ? m[2] : String(r.error), viaServer: true }; }
    W.lastServerRun = { id: src.id, at: Date.now() };
    if (typeof syncNow === "function") { const pv = (META().get("sync", {}) || {}).provider; if (pv) { try { await syncNow(pv); } catch (e) { /* the tasks arrive with the next sync */ } } }
    return { created: r.created || 0, updated: r.updated || 0, completed: r.completed || 0, reopened: r.reopened || 0, closedRemote: r.closedRemote || 0, reopenedRemote: r.reopenedRemote || 0, unchanged: r.unchanged || 0, conflicts: r.conflicts || 0, viaServer: true };
  }
  if (window.GXUI) window.GXUI.serverRunner = serverRunner;
  W.serverRunner = serverRunner;

  /* ---------------- 3. Automation: webhooks, incoming URLs, Slack digest ---------------- */
  const EV = () => ({ "task.created": IT("evCreated", "Task created"), "task.completed": IT("evCompleted", "Task completed"), "task.updated": IT("evUpdated", "Task changed"), "task.deleted": IT("evDeleted", "Task deleted") });
  async function hooksLoad() { W.busy.hooks = true; refresh(); try { W.hooks = await api("GET", "/v1/hooks"); } catch (e) { W.hooks = null; say("hooks", errMsg(e), "err"); } finally { W.busy.hooks = false; refresh(); } }
  const outBody = list => list.map(h => ({ id: h.id, url: h.url, events: h.events, active: h.active, label: h.label }));
  ACT["w10i-hooks-load"] = () => hooksLoad();
  ACT["form:w10i-hook-add"] = async f => {
    const url = f.url.value.trim(); const events = Object.keys(EV()).filter(k => f["ev-" + k] && f["ev-" + k].checked);
    if (!/^https?:\/\//i.test(url)) { say("hooks", IT("hookBadUrl", "Paste the webhook address from Zapier, Make, IFTTT or your own service (https://…)."), "err"); return; }
    if (!events.length) { say("hooks", IT("hookNoEv", "Pick at least one event."), "err"); return; }
    try {
      const cur = (W.hooks && W.hooks.outgoing) || [];
      const r = await api("PATCH", "/v1/hooks", { outgoing: outBody(cur).concat([{ url, events, label: f.label.value.trim() || null }]) });
      const added = r.outgoing.find(h => !cur.some(c => c.id === h.id));
      W.hooks = r; W.newSecret = added && r.secrets ? { id: added.id, secret: r.secrets[added.id] } : null; f.reset();
      say("hooks", IT("hookAdded", "Webhook added. Copy its signing secret now: it is shown only once."), "ok");
    } catch (e) { say("hooks", errMsg(e), "err"); }
  };
  ACT["w10i-hook-del"] = async el => { try { W.hooks = await api("PATCH", "/v1/hooks", { outgoing: outBody(W.hooks.outgoing.filter(h => h.id !== el.dataset.v)) }); W.newSecret = null; say("hooks", IT("hookRemoved", "Webhook removed."), "ok"); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["w10i-hook-test"] = async el => { try { const r = await api("POST", "/v1/hooks/test", { id: el.dataset.v }); say("hooks", r.ok ? IT("hookTestOk", "Test event delivered (HTTP {status}).", { status: r.status }) : IT("hookTestFail", "The test event wasn't accepted: {e}", { e: r.error || "HTTP " + r.status }), r.ok ? "ok" : "err"); await hooksLoad(); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["form:w10i-in-add"] = async f => { try { const r = await api("POST", "/v1/hooks/incoming", { label: f.label.value.trim() || null }); W.newIncoming = r; f.reset(); await hooksLoad(); say("hooks", IT("inAdded", "Incoming webhook created. Copy the address now: it is shown only once."), "ok"); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["w10i-in-del"] = async el => { try { await api("DELETE", "/v1/hooks/incoming/" + encodeURIComponent(el.dataset.v)); W.newIncoming = null; await hooksLoad(); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["form:w10i-slack"] = async f => {
    const body = { slack: { digest: !!f.digest.checked, time: f.time.value || "08:00" } }; const u = f.url.value.trim(); if (u) body.slack.url = u;
    try { W.hooks = await api("PATCH", "/v1/hooks", body); f.url.value = ""; say("hooks", IT("slackSaved", "Slack digest saved."), "ok"); } catch (e) { say("hooks", errMsg(e), "err"); }
  };
  ACT["w10i-slack-now"] = async () => { try { const r = await api("POST", "/v1/hooks/slack/test"); say("hooks", r.ok ? IT("slackSent", "Digest posted to Slack ({overdue} overdue, {today} today).", r) : r.status ? IT("slackFail", "Slack didn't accept the digest (HTTP {status}).", r) : IT("slackUnreach", "The digest wasn't posted: {e}", { e: r.error || "error" }), r.ok ? "ok" : "err"); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["w10i-slack-off"] = async () => { try { W.hooks = await api("PATCH", "/v1/hooks", { slack: { url: "", digest: false } }); refresh(); } catch (e) { say("hooks", errMsg(e), "err"); } };
  SETTINGS_SECTIONS.push({ id: "w10i-hooks", title: () => IT("hooksTitle", "Automation (Zapier, Make, IFTTT, Slack)"), html: () => {
    const intro = `<p class="muted w10i-small">${esc(IT("hooksHelp", "Your Trellis Sync server can tell other apps when tasks are created, changed or completed (signed webhooks, retried when the other side is down), take new tasks from them through a private address, and post a daily digest to a Slack channel. Recipes: docs/automation.md."))}</p>`;
    if (artifact()) return intro + `<p class="callout w10i-note">${esc(IT("hooksArtifact", "Set this up from the installed web app or the Trellis apps, connected to your Trellis Sync server. The claude.ai page can't manage it."))}</p>`;
    const h = W.hooks;
    if (!h) return intro + `<div class="fl-inline"><button type="button" class="btn" data-act="w10i-hooks-load" ${W.busy.hooks ? "disabled" : ""}>${esc(IT("hooksLoad", "Load automation settings from the server"))}</button></div>${msgHTML("hooks")}`;
    const evs = EV();
    const secret = W.newSecret ? `<div class="callout w10i-secret"><span>${esc(IT("hookSecret", "Signing secret (shown once):"))}</span> <code class="mono" data-w10i-secret>${esc(W.newSecret.secret)}</code></div>` : "";
    const newIn = W.newIncoming ? `<div class="callout w10i-secret"><span>${esc(IT("inUrl", "New incoming address (shown once):"))}</span> <code class="mono w10i-wrap" data-w10i-inurl>${esc(W.newIncoming.url)}</code></div>` : "";
    return intro + `<h4 class="w10i-h">${esc(IT("hooksOut", "When something happens in Trellis"))}</h4>
      ${(h.outgoing || []).map(x => `<div class="hstack w10i-row" data-w10i-hook="${esc(x.id)}"><span class="w10i-grow mono w10i-wrap">${esc(x.label ? x.label + " · " : "")}${esc(x.url)}</span><span class="muted w10i-small">${esc((x.events || []).map(e => evs[e] || e).join(", "))}${x.lastStatus != null ? " · " + esc(x.lastError ? IT("hookLastErr", "last: {e}", { e: x.lastError }) : IT("hookLastOk", "last: HTTP {s}", { s: x.lastStatus })) : ""}</span><button type="button" class="btn sm" data-act="w10i-hook-test" data-v="${esc(x.id)}">${esc(IT("hookTest", "Send test"))}</button><button type="button" class="btn sm" data-act="w10i-hook-del" data-v="${esc(x.id)}">${esc(IT("remove", "Remove"))}</button></div>`).join("")}${secret}
      <form class="stack w10i-form" data-form="w10i-hook-add" autocomplete="off"><div class="fl-grid"><label>${esc(IT("hookUrl", "Webhook address"))}<input class="ctl" name="url" type="url" placeholder="https://hooks.zapier.com/hooks/catch/…" spellcheck="false"></label><label>${esc(IT("hookLabel", "Name (optional)"))}<input class="ctl" name="label" maxlength="80"></label></div>
        <div class="fl-inline w10i-evs">${Object.entries(evs).map(([k, l]) => `<label class="w10i-ev"><input type="checkbox" name="ev-${k}" ${k !== "task.deleted" ? "checked" : ""}> ${esc(l)}</label>`).join("")}</div>
        <div class="fl-inline"><button class="btn sm">${esc(IT("hookAdd", "Add webhook"))}</button></div></form>
      <h4 class="w10i-h">${esc(IT("hooksIn", "New tasks from other apps"))}</h4>
      ${(h.incoming || []).map(x => `<div class="hstack w10i-row"><span class="w10i-grow">${esc(x.label || IT("inUnnamed", "Incoming webhook"))}</span><span class="muted w10i-small">${esc(String(x.createdAt || "").slice(0, 10))}</span><button type="button" class="btn sm" data-act="w10i-in-del" data-v="${esc(x.id)}">${esc(IT("revoke", "Revoke"))}</button></div>`).join("")}${newIn}
      <form class="fl-inline w10i-form" data-form="w10i-in-add" autocomplete="off"><input class="ctl sm" name="label" placeholder="${esc(IT("inLabelPh", "Name, like Zapier or IFTTT"))}" aria-label="${esc(IT("inLabel", "Incoming webhook name"))}" maxlength="80"><button class="btn sm">${esc(IT("inAdd", "Create incoming address"))}</button></form>
      <p class="muted w10i-small">${esc(IT("inHelp", "Send a POST with JSON fields title (read like Quick add) and, if you like, notes, due (YYYY-MM-DD) and project. IFTTT's value1, value2 and value3 work too."))}</p>
      <h4 class="w10i-h">${esc(IT("slackTitle", "Slack daily digest"))}</h4>
      <form class="stack w10i-form" data-form="w10i-slack" autocomplete="off"><div class="fl-grid"><label>${esc(h.slack && h.slack.configured ? IT("slackUrlSet", "Slack webhook address (saved; paste to replace)") : IT("slackUrl", "Slack incoming-webhook address"))}<input class="ctl" name="url" type="password" placeholder="https://hooks.slack.com/services/…" spellcheck="false"></label><label>${esc(IT("slackTime", "Time"))}<input class="ctl" name="time" type="time" value="${esc((h.slack && h.slack.time) || "08:00")}"></label></div>
        <label class="switch"><input type="checkbox" name="digest" ${h.slack && h.slack.digest ? "checked" : ""}><span>${esc(IT("slackOn", "Post overdue and due-today tasks every day"))}</span></label>
        <div class="fl-inline"><button class="btn sm">${esc(IT("save", "Save"))}</button>${h.slack && h.slack.configured ? `<button type="button" class="btn sm" data-act="w10i-slack-now">${esc(IT("slackNow", "Post now"))}</button><button type="button" class="btn sm" data-act="w10i-slack-off">${esc(IT("slackRemove", "Remove Slack"))}</button>` : ""}</div></form>
      ${msgHTML("hooks")}`;
  } });
  cat("w10i-hooks", "integrations");

  /* ---------------- 4. Plug-in install: ZIP, URL, catalogue ---------------- */
  const PKEY = "trellis-plugins-v1";
  const pstate = () => { try { return JSON.parse(localStorage.getItem(PKEY) || "null") || { enabled: false, list: [] }; } catch (e) { return { enabled: false, list: [] }; } };
  const psave = s => { try { localStorage.setItem(PKEY, JSON.stringify(s)); return true; } catch (e) { return false; } };
  const appVersion = () => (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "0.0.0");
  const b64bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  /** Download for plug-ins: the apps' native HTTP, else the user's sync server (pages can't reach other hosts). → {bytes, contentType, url} */
  async function download(url) {
    if (W.test.download) return W.test.download(url);
    const P = PF();
    if (apps() && P && P.nativeFetch) {
      const r = await P.nativeFetch(url, { method: "GET", headers: { Accept: "application/zip, application/json, */*" } });
      if (!r.ok) throw { message: IT("dlHttp", "The address answered HTTP {s}.", { s: r.status }) };
      return { bytes: new Uint8Array(await r.arrayBuffer()), contentType: (r.headers && r.headers.get && r.headers.get("content-type")) || "", url };
    }
    if (!(await server())) throw { message: artifact() ? IT("dlArtifact", "The claude.ai page can't download plug-ins. Use a ZIP file, or the installed web app or Trellis apps with a Trellis Sync server.") : IT("dlNeedServer", "Downloading plug-ins needs the Trellis apps or a connected Trellis Sync server. You can install from a ZIP file instead.") };
    const r = await api("POST", "/v1/plugins/fetch", { url });
    return { bytes: b64bytes(r.base64), contentType: r.contentType || "", url: r.url || url };
  }
  const txt = b => new TextDecoder("utf-8").decode(b);
  const isZip = b => b && b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
  /** A package from bytes: a ZIP, or a manifest.json whose "main" is fetched next to it. */
  async function packageFrom(bytes, url) {
    if (isZip(bytes)) { if (typeof Zip === "undefined") throw { message: "ZIP support missing" }; return W10I.unzipPlugin(bytes, Zip); }
    let m; try { m = JSON.parse(txt(bytes)); } catch (e) { throw { message: IT("notPkg", "That isn't a plug-in package (a ZIP with manifest.json, or a manifest.json address).") }; }
    if (!url) throw { message: IT("notPkg", "That isn't a plug-in package (a ZIP with manifest.json, or a manifest.json address).") };
    const main = (m && typeof m.main === "string" ? m.main : "plugin.js").replace(/^\.\//, "");
    if (/(^|\/)\.\.(\/|$)|^\/|^[a-z]+:/i.test(main)) throw { message: "main must be a .js file inside the package." };
    const d = await download(new URL(main, url).href);
    // SUP-R2-03: the code that runs comes in a second download, so the fingerprint covers manifest.json and that file
    // (their bytes one after the other: the SHA-256 of "manifest.json then plugin.js"), never the manifest alone.
    const both = new Uint8Array(bytes.length + d.bytes.length); both.set(bytes, 0); both.set(d.bytes, bytes.length);
    return { manifest: m, files: { "manifest.json": txt(bytes), [main]: txt(d.bytes) }, hashBytes: both, covers: "manifest.json + " + main };
  }
  /** pkg (+ the downloaded bytes) → the review card. The fingerprint is always over what runs: the ZIP, manifest.json + the
   * main file (packageFrom's hashBytes) or the inline code. A pinned catalogue sha256 that doesn't match, or can't be
   * computed, stops the install (fail closed). */
  async function review(pkg, source, wantSha, rawBytes) {
    const r = W10I.checkManifest(pkg.manifest, pkg.files, { appVersion: appVersion() });
    if (!r.ok) throw { message: IT("badPkg", "This plug-in can't be installed: {e}", { e: r.errors.join(" ") }) };
    const zip = !!(rawBytes && isZip(rawBytes));
    const sha = await W10I.sha256Hex(zip ? rawBytes : pkg.hashBytes || r.plugin.code);
    if (wantSha && (!sha || sha !== wantSha)) throw /* rtc (SUP-01): fail closed when the hash can't be computed */ { message: IT("shaBad", "The download doesn't match the catalogue's SHA-256, so it wasn't installed. It may have been changed.") };
    const covers = zip ? "zip" : pkg.hashBytes ? pkg.covers || "manifest.json" : "code";
    W.plg.review = Object.assign({}, r.plugin, { warnings: r.warnings, sha, source, shaCovers: covers, shaPinned: !!wantSha });
    say("plg", "");
  }
  ACT["w10i-plg-file"] = async el => {
    const file = el.files && el.files[0]; if (!file) return;
    try { const bytes = new Uint8Array(await file.arrayBuffer()); await review(await packageFrom(bytes, null), { kind: "zip", name: file.name }, null, bytes); }
    catch (e) { W.plg.review = null; say("plg", errMsg(e), "err"); }
    el.value = "";
  };
  ACT["form:w10i-plg-url"] = async f => {
    const url = f.url.value.trim(); if (!/^https?:\/\//i.test(url)) { say("plg", IT("urlBad", "Enter an http(s) address of a plug-in ZIP or manifest.json."), "err"); return; }
    say("plg", IT("dlWorking", "Downloading…"));
    try { const d = await download(url); await review(await packageFrom(d.bytes, d.url), { kind: "url", url: d.url }, null, d.bytes); }
    catch (e) { W.plg.review = null; say("plg", errMsg(e), "err"); }
  };
  ACT["w10i-plg-cancel"] = () => { W.plg.review = null; refresh(); };
  ACT["w10i-plg-install"] = () => {
    const p = W.plg.review; if (!p) return;
    const s = pstate(); const id = "pkg-" + p.id; const rec = { id, name: p.name, code: p.code, on: true, v: p.version, pkg: { id: p.id, version: p.version, sha256: p.sha, author: p.author, homepage: p.homepage, permissions: p.permissions, source: p.source, installedAt: Date.now() } };
    const i = s.list.findIndex(x => x.id === id); if (i >= 0) s.list[i] = Object.assign({}, s.list[i], rec); else s.list.push(rec);
    if (!psave(s)) { say("plg", IT("saveFail", "Couldn't save the plug-in on this device."), "err"); return; }
    W.plg.review = null;
    if (window.OrgPlugins && OrgPlugins.sync) try { OrgPlugins.sync(); } catch (e) { /* */ }
    say("plg", s.enabled ? IT("installed", "{name} {v} is installed and running.", { name: p.name, v: p.version }) : IT("installedOff", "{name} {v} is installed. Turn on “Allow plugins on this device” under Plugins to run it.", { name: p.name, v: p.version }), "ok");
  };
  const indexUrl = () => META().get("w10iIndexUrl", "") || "";
  async function loadIndex() {
    const u = indexUrl();
    try {
      let j = W10I.DEFAULT_INDEX;
      if (u) { const d = await download(u); j = txt(d.bytes); }
      const r = W10I.parseIndex(j); W.plg.index = Object.assign({ from: u || "" }, r);
      say("cat", r.errors.length ? IT("idxWarn", "Some catalogue entries were skipped: {e}", { e: r.errors.slice(0, 3).join("; ") }) : "", r.errors.length ? "err" : "");
    } catch (e) { W.plg.index = null; say("cat", errMsg(e), "err"); }
  }
  // The built-in catalogue is parsed once here (no network); a catalogue at a URL loads only when the user asks (Load / Use).
  if (!indexUrl()) { const r0 = W10I.parseIndex(W10I.DEFAULT_INDEX); W.plg.index = Object.assign({ from: "" }, r0); }
  ACT["form:w10i-idx"] = async f => { META().set("w10iIndexUrl", f.url.value.trim()); W.plg.index = null; await loadIndex(); };
  ACT["w10i-idx-load"] = async () => { if (W.busy.idx) return; W.busy.idx = true; refresh(); try { await loadIndex(); } finally { W.busy.idx = false; refresh(); } };
  ACT["w10i-idx-reset"] = async () => { META().set("w10iIndexUrl", ""); await loadIndex(); };
  ACT["w10i-cat-pick"] = async el => {
    const e = W.plg.index && W.plg.index.plugins.find(x => x.id === el.dataset.v); if (!e) return;
    try {
      if (e.code != null) { const main = String((e.manifest && e.manifest.main) || "plugin.js").replace(/^\.\//, ""); await review({ manifest: e.manifest, files: { [main]: e.code } }, { kind: "catalog", index: W.plg.index.from || "built-in" }, e.sha256 || null, null); }
      else { say("plg", IT("dlWorking", "Downloading…")); const d = await download(e.url); await review(await packageFrom(d.bytes, d.url), { kind: "catalog", url: d.url, index: W.plg.index.from }, e.sha256 || null, d.bytes); }
    } catch (err) { W.plg.review = null; say("plg", errMsg(err), "err"); }
  };
  SETTINGS_SECTIONS.push({ id: "w10i-plg", title: () => IT("plgTitle", "Install plug-ins"), html: () => {
    const p = W.plg.review; const s = pstate(); const pk = s.list.filter(x => x.pkg);
    const idx = W.plg.index;
    const rev = p ? `<div class="card w10i-review" data-w10i-review="${esc(p.id)}"><div class="hstack"><b data-ix-skip>${esc(p.name)}</b> <span class="muted">${esc(p.version)}</span><span class="w10i-grow"></span><span class="muted mono w10i-small">${esc(p.id)}</span></div>
        ${p.description ? `<p class="w10i-small" data-ix-skip>${esc(p.description)}</p>` : ""}${p.author ? `<p class="muted w10i-small">${esc(IT("by", "By {a}", { a: p.author }))}</p>` : ""}
        <p class="muted w10i-small">${esc(IT("perms", "Asks for: {p}", { p: p.permissions.length ? p.permissions.join(", ") : IT("permsNone", "nothing special") }))}</p>
        <p class="muted w10i-small">SHA-256 <code class="mono w10i-wrap" data-w10i-sha>${esc(p.sha || "—")}</code> <span data-w10i-sha-covers="${esc(p.shaCovers || "")}">${esc(p.shaCovers === "zip" ? IT("shaOfZip", "(of the ZIP file)") : p.shaCovers === "code" ? IT("shaOfCode", "(of the code)") : IT("shaOfFiles", "(of {files})", { files: p.shaCovers || "manifest.json" }))}</span>${p.shaPinned ? ` <span class="chip on" data-w10i-sha-ok>${esc(IT("shaPinOk", "matches the catalogue"))}</span>` : ""}</p>
        ${p.warnings.length ? `<p class="px-msg err w10i-small">${esc(p.warnings.join("; "))}</p>` : ""}
        <details open><summary>${esc(IT("code", "Code ({n} characters)", { n: p.code.length }))}</summary><pre class="code w10i-code">${esc(p.code.slice(0, 20000))}</pre></details>
        <div class="row-btns"><button type="button" class="btn" data-act="w10i-plg-cancel">${esc(IT("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="w10i-plg-install">${esc(IT("install", "I read the code: install"))}</button></div></div>` : "";
    return `<p class="muted w10i-small">${esc(IT("plgHelp", "Install a plug-in package: a ZIP with manifest.json (id, name, version, main) and its code. Trellis checks the manifest and shows the code and its SHA-256 before anything is installed. Installed plug-ins run in the same sandbox as pasted ones."))}</p>
      <div class="fl-inline"><label class="btn sm w10i-file">${esc(IT("fromZip", "Choose a ZIP file"))}<input type="file" accept=".zip,application/zip" data-act-change="w10i-plg-file" class="w10i-hidden"></label></div>
      <form class="fl-inline w10i-form" data-form="w10i-plg-url" autocomplete="off"><input class="ctl sm w10i-grow" name="url" type="url" placeholder="https://example.org/my-plugin.zip" aria-label="${esc(IT("urlLbl", "Plug-in address"))}" spellcheck="false"><button class="btn sm">${esc(IT("fromUrl", "Download and review"))}</button></form>
      ${artifact() ? `<p class="muted w10i-small">${esc(IT("urlArtifact", "Downloading from an address works in the Trellis apps and the installed web app with a Trellis Sync server; here, use a ZIP file."))}</p>` : ""}
      ${rev}${msgHTML("plg")}
      ${pk.length ? `<p class="muted w10i-small" data-ix-skip>${esc(IT("pkgInstalled", "Installed packages: {list}", { list: pk.map(x => `${x.name} ${x.v || ""}`).join(", ") }))}</p>` : ""}
      <h4 class="w10i-h">${esc(IT("catTitle", "Curated catalogue"))}${idx && idx.name ? ` <span class="muted w10i-small" data-ix-skip>${esc(idx.name)}</span>` : ""}</h4>
      ${idx ? `<div class="stack w10i-cat">${idx.plugins.map(e => { const inst = s.list.find(x => x.id === "pkg-" + e.id); const upd = inst && W10I.cmpVer(e.version, inst.v || "0.0.0") > 0; return `<div class="hstack w10i-row" data-w10i-cat="${esc(e.id)}"><span class="w10i-grow" data-ix-skip><b>${esc(e.name)}</b> <span class="muted">${esc(e.version)}</span><br><span class="muted w10i-small">${esc(e.description)}</span></span>${inst && !upd ? `<span class="chip on">${esc(IT("isInst", "installed"))}</span>` : `<button type="button" class="btn sm" data-act="w10i-cat-pick" data-v="${esc(e.id)}">${esc(upd ? IT("catUpdate", "Review update") : IT("catReview", "Review"))}</button>`}</div>`; }).join("") || `<p class="muted w10i-small">${esc(IT("catEmpty", "This catalogue lists no plug-ins."))}</p>`}</div>` : `<div class="fl-inline"><button type="button" class="btn sm" data-act="w10i-idx-load" ${W.busy.idx ? "disabled" : ""}>${esc(W.busy.idx ? IT("catLoading", "Loading the catalogue…") : IT("idxUse", "Use this catalogue"))}</button></div>`}
      <form class="fl-inline w10i-form" data-form="w10i-idx" autocomplete="off"><input class="ctl sm w10i-grow" name="url" type="url" value="${esc(indexUrl())}" placeholder="${esc(IT("idxPh", "Catalogue address (JSON index); empty: the built-in one"))}" aria-label="${esc(IT("idxLbl", "Catalogue address"))}" spellcheck="false"><button class="btn sm">${esc(IT("idxUse", "Use this catalogue"))}</button>${indexUrl() ? `<button type="button" class="btn sm" data-act="w10i-idx-reset">${esc(IT("idxReset", "Built-in catalogue"))}</button>` : ""}</form>${msgHTML("cat")}`;
  } });
  cat("w10i-plg", "integrations");

  addStyle(`.w10i-small{font-size:12px}.w10i-grow{flex:1;min-width:0}.w10i-wrap{overflow-wrap:anywhere;word-break:break-word}.w10i-row{gap:8px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--line);border-radius:8px}
    .w10i-list,.w10i-cat{gap:6px}.w10i-h{margin:12px 0 4px;font-size:13px}.w10i-evs{flex-wrap:wrap;gap:10px}.w10i-ev{font-size:12px;display:inline-flex;gap:4px;align-items:center}
    .w10i-secret{display:block;overflow-wrap:anywhere}.w10i-code{max-height:240px;overflow:auto;font-size:11px;white-space:pre-wrap}.w10i-review{display:flex;flex-direction:column;gap:6px;border-color:var(--accent)}
    .w10i-hidden{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden}.w10i-file{position:relative;cursor:pointer}.w10i-note{font-size:12px}`);
})();
