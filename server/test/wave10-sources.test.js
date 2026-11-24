"use strict";
/* Wave 10 issue providers on the sync server's source runner (SP-D07): Jira Cloud, OpenProject, Azure DevOps, Linear,
   Gitea, Redmine — each against a local fake that follows the service's documented REST / GraphQL shapes and auth.
   Unverified against the real services. Test ids W10I-S0x. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp } = require("./helpers");

const b64 = s => Buffer.from(s).toString("base64");
function fakes(stamp) {
  const calls = [];
  const jira = {
    issues: [
      { id: "10001", key: "OPS-1", fields: { summary: "Rotate TLS certs", description: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: "Before " }, { type: "text", text: "Friday" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "prod" }] }] }] }] }, status: { name: "To Do", statusCategory: { key: "new" } }, duedate: "2026-11-21", labels: ["infra"], priority: { name: "High" }, updated: "2026-11-16T10:00:00.000+0000", project: { key: "OPS", name: "Operations" } } },
      { id: "10002", key: "OPS-2", fields: { summary: "Old ticket", status: { name: "Done", statusCategory: { key: "done" } }, labels: [], updated: "2026-11-01T10:00:00.000+0000", project: { key: "OPS", name: "Operations" } } },
      { id: "10003", key: "WEB-7", fields: { summary: "Fix the footer", status: { name: "In Progress", statusCategory: { key: "indeterminate" } }, labels: [], priority: { name: "Highest" }, updated: "2026-11-16T11:00:00.000+0000", project: { key: "WEB", name: "Website" } } },
    ],
  };
  const op = {
    statuses: [{ id: 1, name: "New", isClosed: false, isDefault: true }, { id: 7, name: "In progress", isClosed: false }, { id: 12, name: "Closed", isClosed: true }],
    wps: [{ id: 42, subject: "Write the release notes", description: { raw: "For **2.1**" }, dueDate: "2026-11-25", updatedAt: "2026-11-16T09:00:00Z", lockVersion: 3, _links: { status: { href: "/api/v3/statuses/7", title: "In progress" }, project: { title: "Docs" }, priority: { title: "High" }, type: { title: "Task" } } }],
  };
  const az = {
    items: { 11: { id: 11, fields: { "System.Title": "Login fails on Safari", "System.State": "Active", "System.WorkItemType": "Bug", "System.TeamProject": "Shop", "System.ChangedDate": "2026-11-16T08:00:00Z", "System.Description": "<div>Repro: <b>open</b> login</div>", "System.Tags": "web; urgent", "Microsoft.VSTS.Common.Priority": 1, "Microsoft.VSTS.Scheduling.DueDate": "2026-11-19T00:00:00Z" } },
      12: { id: 12, fields: { "System.Title": "Spike: caching", "System.State": "Closed", "System.WorkItemType": "Bug", "System.TeamProject": "Shop", "System.ChangedDate": "2026-11-02T08:00:00Z" } } },
    states: [{ name: "New", category: "Proposed" }, { name: "Active", category: "InProgress" }, { name: "Resolved", category: "Resolved" }, { name: "Closed", category: "Completed" }],
  };
  const lin = {
    issues: [
      { id: "lin-a", identifier: "ENG-12", title: "Ship dark mode", description: "Toggle in settings", url: "https://linear.app/acme/issue/ENG-12", dueDate: "2026-11-28", priority: 2, updatedAt: "2026-11-16T07:00:00.000Z", state: { id: "s-todo", name: "Todo", type: "unstarted" }, labels: { nodes: [{ name: "Feature" }] }, team: { id: "team-1", key: "ENG", name: "Engineering" } },
      { id: "lin-b", identifier: "ENG-13", title: "Flaky test", description: null, url: "https://linear.app/acme/issue/ENG-13", dueDate: null, priority: 0, updatedAt: "2026-11-16T07:30:00.000Z", state: { id: "s-prog", name: "In Progress", type: "started" }, labels: { nodes: [] }, team: { id: "team-1", key: "ENG", name: "Engineering" } },
    ],
    states: [{ id: "s-back", name: "Backlog", type: "backlog", position: 0 }, { id: "s-todo", name: "Todo", type: "unstarted", position: 1 }, { id: "s-prog", name: "In Progress", type: "started", position: 2 }, { id: "s-done", name: "Done", type: "completed", position: 3 }, { id: "s-canc", name: "Canceled", type: "canceled", position: 4 }],
  };
  const gt = [{ number: 5, title: "Gitea bug", body: "b", state: "open", html_url: "https://gitea.example/o/r/issues/5", updated_at: "2026-11-16T06:00:00Z", repository: { full_name: "o/r" }, labels: [{ name: "bug" }] }];
  const rm = { issues: [{ id: 77, subject: "Redmine task", description: "d", status: { id: 1, name: "New", is_closed: false }, project: { name: "Infra" }, tracker: { name: "Feature" }, priority: { name: "High" }, updated_on: "2026-11-16T05:00:00Z", due_date: "2026-11-30" }], statuses: [{ id: 1, name: "New", is_closed: false }, { id: 5, name: "Closed", is_closed: true }] };

  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const u = new URL(req.url, "http://x"); const P = u.pathname; const A = req.headers.authorization || "";
      calls.push({ method: req.method, path: P, search: u.search, headers: req.headers, body });
      const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(o === undefined ? "" : JSON.stringify(o)); };
      /* Jira Cloud REST v3: Basic e-mail:API-token */
      if (P.startsWith("/jira/")) {
        if (A !== "Basic " + b64("me@acme.test:jira-tok")) return json(401, { errorMessages: ["Client must be authenticated to access this resource."] });
        if (P === "/jira/rest/api/3/search/jql" && req.method === "GET") {
          if (!/assignee\s*=\s*currentUser\(\)/.test(u.searchParams.get("jql") || "")) return json(400, { errorMessages: ["bad jql"] });
          const tok = u.searchParams.get("nextPageToken");
          return tok === "page-2" ? json(200, { issues: jira.issues.slice(2), isLast: true }) : json(200, { issues: jira.issues.slice(0, 2), nextPageToken: "page-2", isLast: false });
        }
        const wl = /^\/jira\/rest\/api\/3\/issue\/([A-Z]+-\d+)\/worklog$/.exec(P);
        if (wl && req.method === "POST") { const b = JSON.parse(body); if (!(b.timeSpentSeconds > 0) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{4}$/.test(b.started)) return json(400, { errorMessages: ["Worklog must not be null."] }); (jira.worklogs = jira.worklogs || []).push(Object.assign({ issue: wl[1] }, b)); return json(201, { id: "w" + jira.worklogs.length }); }
        const m = /^\/jira\/rest\/api\/3\/issue\/([A-Z]+-\d+)\/transitions$/.exec(P);
        if (m) {
          const is = jira.issues.find(i => i.key === m[1]); if (!is) return json(404, { errorMessages: ["Issue does not exist"] });
          const T = [{ id: "11", name: "To Do", to: { name: "To Do", statusCategory: { key: "new" } } }, { id: "21", name: "In Progress", to: { name: "In Progress", statusCategory: { key: "indeterminate" } } }, { id: "31", name: "Done", to: { name: "Done", statusCategory: { key: "done" } } }];
          if (req.method === "GET") return json(200, { transitions: T });
          if (req.method === "POST") { const t = T.find(x => x.id === JSON.parse(body).transition.id); if (!t) return json(400, {}); is.fields.status = { name: t.to.name, statusCategory: t.to.statusCategory }; is.fields.updated = stamp(); res.writeHead(204); return res.end(); }
        }
      }
      /* OpenProject API v3: Basic apikey:<token>, HAL collections */
      if (P.startsWith("/op/")) {
        if (A !== "Basic " + b64("apikey:op-tok")) return json(401, { _type: "Error", errorIdentifier: "urn:openproject-org:api:v3:errors:Unauthenticated", message: "You need to be authenticated" });
        if (P === "/op/api/v3/statuses") return json(200, { _type: "Collection", total: op.statuses.length, _embedded: { elements: op.statuses.map(s => Object.assign({ _type: "Status" }, s)) } });
        if (P === "/op/api/v3/work_packages" && req.method === "GET") {
          const f = JSON.parse(u.searchParams.get("filters") || "[]");
          if (!f.some(x => x.assignee && x.assignee.values.includes("me"))) return json(400, { message: "filter" });
          return json(200, { _type: "WorkPackageCollection", total: op.wps.length, count: op.wps.length, pageSize: 100, offset: 1, _embedded: { elements: op.wps } });
        }
        const m = /^\/op\/api\/v3\/work_packages\/(\d+)$/.exec(P);
        if (m) {
          const w = op.wps.find(x => String(x.id) === m[1]); if (!w) return json(404, {});
          if (req.method === "GET") return json(200, w);
          if (req.method === "PATCH") { const b = JSON.parse(body); if (b.lockVersion !== w.lockVersion) return json(409, { errorIdentifier: "urn:openproject-org:api:v3:errors:UpdateConflict", message: "Your changes could not be saved because the resource was changed in the meantime." }); const sid = b._links.status.href.split("/").pop(); const st = op.statuses.find(s => String(s.id) === sid); w._links.status = { href: `/api/v3/statuses/${sid}`, title: st.name }; w.lockVersion++; w.updatedAt = stamp(); return json(200, w); }
        }
      }
      /* Azure DevOps REST 7.1: Basic :<PAT>, WIQL + work items, JSON Patch */
      if (P.startsWith("/az/")) {
        if (A !== "Basic " + b64(":az-pat")) return json(401, { message: "TF400813: The user is not authorized" });
        if (u.searchParams.get("api-version") !== "7.1") return json(400, { message: "api-version" });
        if (P === "/az/org/_apis/wit/wiql" && req.method === "POST") { if (!/\[System\.AssignedTo\]\s*=\s*@Me/.test(JSON.parse(body).query)) return json(400, {}); return json(200, { queryType: "flat", workItems: [{ id: 11 }, { id: 12 }] }); }
        if (P === "/az/org/_apis/wit/workitems" && req.method === "GET") { const ids = (u.searchParams.get("ids") || "").split(",").map(Number); return json(200, { count: ids.length, value: ids.map(i => az.items[i]).filter(Boolean) }); }
        if (P === "/az/org/Shop/_apis/wit/workitemtypes/Bug/states") return json(200, { count: az.states.length, value: az.states });
        const m = /^\/az\/org\/_apis\/wit\/workitems\/(\d+)$/.exec(P);
        if (m && req.method === "PATCH") { if (!/application\/json-patch\+json/.test(req.headers["content-type"] || "")) return json(415, {}); const ops = JSON.parse(body); const w = az.items[m[1]]; const op0 = ops.find(o => o.path === "/fields/System.State"); w.fields["System.State"] = op0.value; w.fields["System.ChangedDate"] = stamp(); return json(200, w); }
      }
      /* Linear GraphQL: personal API key in Authorization (no Bearer) */
      if (P === "/lin/graphql" && req.method === "POST") {
        if (A !== "lin_api_secret") return json(400, { errors: [{ message: "Authentication required, not authenticated", extensions: { code: "AUTHENTICATION_ERROR" } }] });
        const q = JSON.parse(body); const v = q.variables || {};
        if (/assignedIssues/.test(q.query)) { const page = v.after === "c1" ? lin.issues.slice(1) : lin.issues.slice(0, 1); return json(200, { data: { viewer: { assignedIssues: { nodes: page, pageInfo: { hasNextPage: v.after !== "c1", endCursor: v.after === "c1" ? null : "c1" } } } } }); }
        if (/team\(id: \$id\)/.test(q.query)) return json(200, { data: { team: v.id === "team-1" ? { states: { nodes: lin.states } } : null } });
        if (/issueUpdate/.test(q.query)) { const is = lin.issues.find(i => i.id === v.id); const st = lin.states.find(s => s.id === v.stateId); if (!is || !st) return json(200, { data: { issueUpdate: { success: false } } }); is.state = { id: st.id, name: st.name, type: st.type }; is.updatedAt = stamp(); return json(200, { data: { issueUpdate: { success: true, issue: { id: is.id, updatedAt: is.updatedAt, state: { type: st.type } } } } }); }
        return json(200, { errors: [{ message: "unknown query" }] });
      }
      /* Gitea API v1: Authorization: token <t> */
      if (P.startsWith("/gt/")) {
        if (A !== "token gt-tok") return json(401, { message: "token is required" });
        if (P === "/gt/api/v1/repos/issues/search") return json(200, gt);
        if (P === "/gt/api/v1/repos/o/r/issues/5" && req.method === "PATCH") { gt[0].state = JSON.parse(body).state; gt[0].updated_at = stamp(); return json(201, gt[0]); }
      }
      /* Redmine REST: X-Redmine-API-Key */
      if (P.startsWith("/rm/")) {
        if (req.headers["x-redmine-api-key"] !== "rm-key") return json(401, {});
        if (P === "/rm/issues.json") return json(200, { issues: rm.issues, total_count: rm.issues.length, offset: 0, limit: 100 });
        if (P === "/rm/issue_statuses.json") return json(200, { issue_statuses: rm.statuses });
        if (P === "/rm/issues/77.json" && req.method === "PUT") { const st = rm.statuses.find(s => s.id === JSON.parse(body).issue.status_id); rm.issues[0].status = Object.assign({}, st); rm.issues[0].updated_on = stamp(); res.writeHead(204); return res.end(); }
      }
      json(404, { message: "not found " + P });
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, calls, jira, op, az, lin, gt, rm, close: () => new Promise(c => server.close(c)) })));
}

describe("W10I-S issue providers on the sync server", () => {
  let h, api, now;
  before(async () => { api = await fakes(() => new Date(now.getTime() - 30000).toISOString()); now = new Date(2026, 10, 17, 9, 0); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" /* local fake APIs (SSRF allow-list) */ }, { clock: () => new Date(now) }); });
  after(async () => { await h.close(); await api.close(); });
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;
  const bySys = async s => (await tasks()).filter(t => t.ext && t.ext.system === s);

  test("W10I-S01 all six providers listed; tokens and the Jira e-mail saved (tokens write-only); assigned items imported with links", async () => {
    const types = (await h.api("GET", "/v1/integrations")).json.sourceTypes;
    for (const t of ["jira", "openproject", "azdo", "linear", "gitea", "redmine"]) assert.ok(types.includes(t), t);
    const p = await h.api("PATCH", "/v1/integrations", { body: { sources: [
      { id: "jira", type: "jira", baseUrl: `${api.base}/jira`, user: "me@acme.test", token: "jira-tok", writeBack: true },
      { id: "op", type: "openproject", baseUrl: `${api.base}/op`, token: "op-tok", writeBack: true },
      { id: "az", type: "azdo", baseUrl: `${api.base}/az/org`, token: "az-pat", writeBack: true },
      { id: "lin", type: "linear", baseUrl: `${api.base}/lin`, token: "lin_api_secret", writeBack: true },
      { id: "gt", type: "gitea", baseUrl: `${api.base}/gt`, token: "gt-tok", writeBack: true },
      { id: "rm", type: "redmine", baseUrl: `${api.base}/rm`, token: "rm-key", writeBack: true },
    ] } });
    assert.equal(p.status, 200);
    assert.equal(p.json.sources[0].user, "me@acme.test");
    for (const tk of ["jira-tok", "op-tok", "az-pat", "lin_api_secret", "gt-tok", "rm-key"]) assert.equal(JSON.stringify(p.json).includes(tk), false);
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.results.map(x => [x.id, x.created, x.error]), [["jira", 2, null], ["op", 1, null], ["az", 1, null], ["lin", 2, null], ["gt", 1, null], ["rm", 1, null]]);
    const [j1, j2] = (await bySys("jira")).sort((a, b) => a.title.localeCompare(b.title));
    assert.equal(j1.title, "Fix the footer (WEB-7)"); assert.equal(j1.priority, 4);
    assert.equal(j2.title, "Rotate TLS certs (OPS-1)"); assert.equal(j2.notes, "Before Friday\n- prod"); assert.equal(j2.due, "2026-11-21"); assert.deepEqual(j2.tags, ["infra"]); assert.equal(j2.priority, 3);
    assert.equal(j2.links[0].url, `${api.base}/jira/browse/OPS-1`);
    assert.ok(!(await tasks()).some(t => /Old ticket/.test(t.title)), "done issues aren't imported");
    const [w] = await bySys("openproject");
    assert.equal(w.title, "Write the release notes (#42)"); assert.equal(w.due, "2026-11-25"); assert.equal(w.notes, "For **2.1**"); assert.equal(w.links[0].url, `${api.base}/op/work_packages/42`);
    const [a] = await bySys("azdo");
    assert.equal(a.title, "Login fails on Safari (Bug 11)"); assert.equal(a.notes, "Repro: open login"); assert.equal(a.due, "2026-11-19"); assert.deepEqual(a.tags.sort(), ["urgent", "web"]); assert.equal(a.priority, 4);
    assert.equal(a.links[0].url, `${api.base}/az/org/Shop/_workitems/edit/11`);
    const lins = await bySys("linear");
    assert.deepEqual(lins.map(t => t.title).sort(), ["Flaky test (ENG-13)", "Ship dark mode (ENG-12)"]);
    const l1 = lins.find(t => /ENG-12/.test(t.title)); assert.equal(l1.due, "2026-11-28"); assert.equal(l1.priority, 3); assert.equal(l1.links[0].url, "https://linear.app/acme/issue/ENG-12");
    assert.equal((await bySys("gitea"))[0].title, "Gitea bug (o/r#5)");
    assert.equal((await bySys("redmine"))[0].title, "Redmine task (#77)");
    const projects = (await h.api("GET", "/v1/projects")).json.projects.map(x => x.name);
    for (const n of ["Jira issues", "OpenProject work packages", "Azure DevOps work items", "Linear issues"]) assert.ok(projects.includes(n), n);
    // a second run changes nothing
    const again = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(again.json.results.map(x => x.created + x.updated + x.completed), [0, 0, 0, 0, 0, 0]);
  });

  test("W10I-S02 status back-sync: completing in Trellis closes / transitions the item there; closing there completes here", async () => {
    now = new Date(2026, 10, 17, 9, 10);
    const pick = async (s, re) => (await bySys(s)).find(t => re.test(t.title));
    for (const [s, re] of [["jira", /OPS-1/], ["openproject", /#42/], ["azdo", /Bug 11/], ["linear", /ENG-12/], ["gitea", /o\/r#5/], ["redmine", /#77/]]) await h.api("POST", `/v1/tasks/${(await pick(s, re)).id}/complete`);
    now = new Date(2026, 10, 17, 9, 15);
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(r.json.results.map(x => [x.id, x.closedRemote || 0, x.error]), [["jira", 1, null], ["op", 1, null], ["az", 1, null], ["lin", 1, null], ["gt", 1, null], ["rm", 1, null]]);
    assert.equal(api.jira.issues[0].fields.status.statusCategory.key, "done");
    assert.ok(api.calls.some(c => c.method === "POST" && c.path === "/jira/rest/api/3/issue/OPS-1/transitions" && JSON.parse(c.body).transition.id === "31"));
    assert.equal(api.op.wps[0]._links.status.title, "Closed"); assert.equal(api.op.wps[0].lockVersion, 4);
    assert.equal(api.az.items[11].fields["System.State"], "Closed");
    assert.equal(api.lin.issues[0].state.type, "completed");
    assert.equal(api.gt[0].state, "closed");
    assert.equal(api.rm.issues[0].status.id, 5);
    // remote close → completed here (Linear ENG-13 moved to Done in Linear)
    api.lin.issues[1].state = { id: "s-done", name: "Done", type: "completed" }; api.lin.issues[1].updatedAt = "2026-11-17T09:20:00.000Z";
    now = new Date(2026, 10, 17, 9, 25);
    const r2 = await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["lin"] } });
    assert.equal(r2.json.results[0].completed, 1);
    assert.equal((await bySys("linear")).find(t => /ENG-13/.test(t.title)).status, "done");
    // reopen in Trellis → Jira transitions back to an open status
    await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["jira"] } }); // records the closed state
    const j = await pick("jira", /OPS-1/);
    now = new Date(2026, 10, 17, 9, 30);
    await h.api("PATCH", `/v1/tasks/${j.id}`, { body: { status: "next" } });
    now = new Date(2026, 10, 17, 9, 35);
    const r3 = await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["jira"] } });
    assert.equal(r3.json.results[0].reopenedRemote, 1);
    assert.equal(api.jira.issues[0].fields.status.statusCategory.key, "new");
  });

  test("W10I-S04 Jira worklog upload (tracked time per day → POST /issue/{key}/worklog, ADF comment)", async () => {
    const GX = require("../vendor/integrations-extra.js"); require("../vendor/tracker-sources.js").installSources(GX, require("../vendor/wave5-big.js"));
    await GX.SOURCES.jira.timeEntry({ baseUrl: `${api.base}/jira`, user: "me@acme.test", token: "jira-tok" }, { key: "OPS-1" }, "2026-11-16", 5400, "Logged from Trellis", { fetch });
    const w = api.jira.worklogs[0];
    assert.deepEqual([w.issue, w.timeSpentSeconds, w.started], ["OPS-1", 5400, "2026-11-16T12:00:00.000+0000"]);
    assert.equal(w.comment.content[0].content[0].text, "Logged from Trellis");
  });

  test("W10I-S03 wrong tokens give a needs_reauth error per source, without stopping the others", async () => {
    await h.api("PATCH", "/v1/integrations", { body: { sources: [
      { id: "jira", type: "jira", token: "nope" }, { id: "op", type: "openproject", token: "nope" }, { id: "az", type: "azdo", token: "nope" }, { id: "lin", type: "linear", token: "lin_api_wrong" }, { id: "gt", type: "gitea" }, { id: "rm", type: "redmine" },
    ] } });
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.equal(r.status, 200);
    const e = Object.fromEntries(r.json.results.map(x => [x.id, x.error]));
    for (const k of ["jira", "op", "az", "lin"]) assert.match(String(e[k]), /needs_reauth/, k);
    assert.equal(e.gt, null); assert.equal(e.rm, null);
  });
});
