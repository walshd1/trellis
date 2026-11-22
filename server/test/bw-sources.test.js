"use strict";
/* Bugwarrior breadth (Taskwarrior audit row 203; app lib/bw-sources.js, vendored as vendor/bw-sources.js) on the sync
   server's source runner. Local fakes only (one HTTP server on 127.0.0.1 that follows each service's documented shapes and
   auth); no real service is contacted.
   BWS-01 YouTrack, Bugzilla, Pagure, Taiga, Phabricator, Todoist, Kanboard, Shortcut and Trac: listed as source types;
          assigned items imported with links, priorities, labels and due dates; closed upstream → completed here; tokens
          write-only; completing here closes there (write-back) with each service's own call.
   BWS-02 the SSRF-safe fetcher: a private tracker address is refused unless the operator allows it; credentials (headers,
          and a form body) never follow a redirect to another host. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp } = require("./helpers");
const { createSafeFetch } = require("../src/safe-fetch");

const b64 = s => Buffer.from(s).toString("base64");
const T = (y, mo, d, h = 9) => new Date(y, mo - 1, d, h).getTime();
function fakes() {
  const calls = [];
  const st = {
    yt: [{ id: "2-1", idReadable: "WEB-1", summary: "Fix login", description: "Redirect loop", updated: T(2026, 11, 15), resolved: null, project: { name: "Web" }, tags: [{ name: "auth" }], customFields: [{ name: "Priority", value: { name: "Critical" } }, { name: "Due Date", value: T(2026, 11, 20, 12) }] },
      { id: "2-2", idReadable: "WEB-2", summary: "Old", updated: T(2026, 11, 1), resolved: T(2026, 11, 2), project: { name: "Web" } }],
    bz: [{ id: 101, summary: "Crash on save", status: "CONFIRMED", is_open: true, last_change_time: "2026-11-15T09:00:00Z", priority: "P1", product: "Editor", component: "Core", keywords: ["crash"], deadline: "2026-11-21" },
      { id: 102, summary: "Done bug", status: "RESOLVED", resolution: "FIXED", is_open: false, last_change_time: "2026-11-01T09:00:00Z", priority: "P3", product: "Editor" }],
    pg: [{ id: 7, title: "Docs typo", content: "In README", status: "Open", last_updated: String(Math.floor(T(2026, 11, 15) / 1000)), tags: ["docs"], project: { name: "tool", fullname: "tool", url_path: "tool" } }],
    tg: { userstories: [{ id: 11, ref: 3, subject: "As a user I can export", is_closed: false, modified_date: "2026-11-15T09:00:00Z", due_date: "2026-11-25", tags: [["export", "#f00"]], project: 5, project_extra_info: { name: "Shop", slug: "alex-shop" }, version: 4, status: 1 }],
      tasks: [], issues: [{ id: 21, ref: 4, subject: "Checkout 500", is_closed: true, modified_date: "2026-11-01T09:00:00Z", tags: [], project: 5, project_extra_info: { name: "Shop", slug: "alex-shop" }, version: 2 }],
      statuses: [{ id: 1, name: "New", is_closed: false, order: 1 }, { id: 9, name: "Done", is_closed: true, order: 5 }] },
    ph: [{ id: 42, phid: "PHID-TASK-42", fields: { name: "Upgrade PHP", description: { raw: "To 8.4" }, status: { value: "open" }, priority: { value: 80 }, dateModified: Math.floor(T(2026, 11, 15) / 1000), dateClosed: null } }],
    td: { open: [{ id: "td1", content: "Buy stamps", description: "", due: { date: "2026-11-19" }, priority: 4, labels: ["errands"], project_id: "p1", updated_at: "2026-11-15T09:00:00Z", responsible_uid: null },
      { id: "td2", content: "Someone else's", project_id: "p1", responsible_uid: "other", updated_at: "2026-11-15T09:00:00Z" }],
      done: [{ id: "td3", content: "Paid rent", project_id: "p1", completed_at: "2026-11-14T09:00:00Z", updated_at: "2026-11-14T09:00:00Z" }], closed: new Set() },
    kb: [{ id: "31", title: "Paint the shed", description: "Green", date_due: String(Math.floor(T(2026, 11, 22) / 1000)), date_modification: String(Math.floor(T(2026, 11, 15) / 1000)), is_active: "1", priority: "2", project_id: "1", owner_id: "4", url: "https://kb.example/t/31" },
      { id: "32", title: "Not mine", is_active: "1", project_id: "1", owner_id: "9", date_modification: "1763000000" }],
    sc: [{ id: 501, name: "Onboarding flow", description: "", app_url: "https://app.shortcut.com/acme/story/501", completed: false, archived: false, updated_at: "2026-11-15T09:00:00Z", deadline: "2026-11-24T00:00:00Z", labels: [{ name: "growth" }], workflow_id: 500000, workflow_state_id: 500001, story_type: "feature" }],
    trac: { 61: [61, { __jsonclass__: ["datetime", "2026-11-10T09:00:00"] }, { __jsonclass__: ["datetime", "2026-11-15T09:00:00"] }, { summary: "Broken link", description: "On /about", status: "new", priority: "major", keywords: "web docs", milestone: "1.2", owner: "alex" }] },
  };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const u = new URL(req.url, "http://x"); const P = u.pathname; const A = req.headers.authorization || ""; const Q = k => u.searchParams.get(k);
      calls.push({ method: req.method, path: P, search: u.search, headers: req.headers, body });
      const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(o === undefined ? "" : JSON.stringify(o)); };
      const jb = () => { try { return JSON.parse(body || "null"); } catch { return null; } };
      if (P.startsWith("/yt/")) {
        if (A !== "Bearer perm:yt-tok") return json(401, { error: "Unauthorized" });
        if (P === "/yt/api/issues") { if (Q("query") !== "for: me" || !/customFields/.test(Q("fields") || "")) return json(400, {}); return json(200, +Q("$skip") ? [] : st.yt); }
        if (P === "/yt/api/commands" && req.method === "POST") { const b = jb(); const i = st.yt.find(x => x.idReadable === b.issues[0].idReadable); if (!i) return json(404, {}); i.resolved = /Fixed/.test(b.query) ? Date.now() : null; i.updated = Date.now() + 60000; return json(200, {}); }
        return json(404, {});
      }
      if (P.startsWith("/bz/")) {
        if (req.headers["x-bugzilla-api-key"] !== "bz-key") return json(401, { error: true, message: "The API key you specified is invalid." });
        if (P === "/bz/rest/whoami") return json(200, { id: 3, name: "alex@acme.test", real_name: "Alex" });
        if (P === "/bz/rest/bug" && req.method === "GET") { if (Q("assigned_to") !== "alex@acme.test") return json(400, { message: "assigned_to" }); return json(200, { bugs: st.bz }); }
        const m = /^\/bz\/rest\/bug\/(\d+)$/.exec(P);
        if (m && req.method === "PUT") { const b = jb(); const x = st.bz.find(y => y.id === +m[1]); x.status = b.status; x.is_open = b.status !== "RESOLVED"; x.last_change_time = new Date(Date.now() + 60000).toISOString(); return json(200, { bugs: [{ id: x.id, changes: {} }] }); }
        return json(404, {});
      }
      if (P.startsWith("/pg/")) {
        if (A !== "token pg-tok") return json(401, { error: "Invalid or expired token" });
        if (P === "/pg/api/0/-/whoami" && req.method === "POST") return json(200, { username: "alex" });
        if (P === "/pg/api/0/user/alex/issues") { if (Q("assignee") !== "1") return json(400, {}); return json(200, { issues_assigned: st.pg, pagination_issues_assigned: { page: 1, pages: 1 } }); }
        const m = /^\/pg\/api\/0\/([\w/-]+)\/issue\/(\d+)\/status$/.exec(P);
        if (m && req.method === "POST") { if (!/^application\/x-www-form-urlencoded/.test(req.headers["content-type"] || "")) return json(400, {}); const i = st.pg.find(x => x.id === +m[2] && x.project.url_path === m[1]); i.status = new URLSearchParams(body).get("status"); i.last_updated = String(Math.floor(Date.now() / 1000) + 60); return json(200, { message: "Successfully edited issue #7" }); }
        return json(404, {});
      }
      if (P.startsWith("/tg/")) {
        if (A !== "Bearer tg-tok") return json(401, { _error_message: "Invalid token" });
        if (P === "/tg/api/v1/users/me") return json(200, { id: 77, username: "alex" });
        const k = /^\/tg\/api\/v1\/(userstories|tasks|issues)$/.exec(P);
        if (k && req.method === "GET") { if (Q("assigned_to") !== "77" || req.headers["x-disable-pagination"] !== "True") return json(400, {}); return json(200, st.tg[k[1]]); }
        if (/^\/tg\/api\/v1\/(userstory|task|issue)-statuses$/.test(P)) return json(200, Q("project") === "5" ? st.tg.statuses : []);
        const one = /^\/tg\/api\/v1\/(userstories|tasks|issues)\/(\d+)$/.exec(P);
        if (one) { const x = st.tg[one[1]].find(y => y.id === +one[2]); if (req.method === "GET") return json(200, x); if (req.method === "PATCH") { const b = jb(); if (b.version !== x.version) return json(400, { version: "conflict" }); const s = st.tg.statuses.find(y => y.id === b.status); Object.assign(x, { status: s.id, is_closed: s.is_closed, version: x.version + 1, modified_date: new Date(Date.now() + 60000).toISOString() }); return json(200, x); } }
        return json(404, {});
      }
      if (P.startsWith("/ph/api/")) {
        const f = new URLSearchParams(body); if (f.get("api.token") !== "api-ph") return json(200, { result: null, error_code: "ERR-INVALID-AUTH", error_info: "API token is not valid." });
        const m = P.slice(8);
        if (m === "user.whoami") return json(200, { result: { phid: "PHID-USER-alex", userName: "alex" } });
        if (m === "maniphest.search") { if (f.get("constraints[assigned][0]") !== "PHID-USER-alex") return json(200, { error_code: "ERR", error_info: "constraint" }); return json(200, { result: { data: st.ph, cursor: { after: null } } }); }
        if (m === "maniphest.edit") { const x = st.ph.find(y => y.phid === f.get("objectIdentifier")); if (f.get("transactions[0][type]") !== "status") return json(200, { error_code: "ERR" }); x.fields.status.value = f.get("transactions[0][value]"); x.fields.dateClosed = x.fields.status.value === "open" ? null : Math.floor(Date.now() / 1000); x.fields.dateModified = Math.floor(Date.now() / 1000) + 60; return json(200, { result: { object: { phid: x.phid } } }); }
        return json(200, { error_code: "ERR-CONDUIT-CALL", error_info: "unknown method" });
      }
      if (P.startsWith("/td/")) {
        if (A !== "Bearer td-tok") return json(401, {});
        if (P === "/td/api/v1/user") return json(200, { id: "me1", full_name: "Alex" });
        if (P === "/td/api/v1/projects") return json(200, { results: [{ id: "p1", name: "Personal" }], next_cursor: null });
        if (P === "/td/api/v1/tasks") return json(200, { results: st.td.open.filter(t => !st.td.closed.has(t.id)), next_cursor: null });
        if (P === "/td/api/v1/tasks/completed/by_completion_date") { if (!Q("since") || !Q("until")) return json(400, {}); return json(200, { items: st.td.done.concat(st.td.open.filter(t => st.td.closed.has(t.id)).map(t => Object.assign({}, t, { completed_at: new Date().toISOString(), updated_at: new Date(Date.now() + 60000).toISOString() }))), next_cursor: null }); }
        const m = /^\/td\/api\/v1\/tasks\/(\w+)\/(close|reopen)$/.exec(P);
        if (m && req.method === "POST") { if (m[2] === "close") st.td.closed.add(m[1]); else st.td.closed.delete(m[1]); res.writeHead(204); return res.end(); }
        return json(404, {});
      }
      if (P === "/kb/jsonrpc.php") {
        if (A !== "Basic " + b64("alex:kb-tok")) return json(401, {});
        const b = jb(); const r = result => json(200, { jsonrpc: "2.0", id: b.id, result });
        if (b.method === "getMe") return r({ id: "4", username: "alex" });
        if (b.method === "getMyProjects") return r([{ id: "1", name: "Home" }]);
        if (b.method === "getAllTasks") return r(st.kb.filter(t => (b.params.status_id === 1) === (t.is_active === "1")));
        if (b.method === "closeTask" || b.method === "openTask") { const t = st.kb.find(x => +x.id === b.params.task_id); if (!t) return r(false); t.is_active = b.method === "closeTask" ? "0" : "1"; t.date_modification = String(Math.floor(Date.now() / 1000) + 60); return r(true); }
        return json(200, { jsonrpc: "2.0", id: b.id, error: { code: -32601, message: "Method not found" } });
      }
      if (P.startsWith("/sc/")) {
        if (req.headers["shortcut-token"] !== "sc-tok") return json(401, { message: "Unauthorized" });
        if (P === "/sc/api/v3/member") return json(200, { id: "uuid-alex", mention_name: "alex" });
        if (P === "/sc/api/v3/search/stories") { if (Q("query") !== "owner:alex") return json(400, {}); return json(200, { data: st.sc, next: null, total: st.sc.length }); }
        if (P === "/sc/api/v3/workflows/500000") return json(200, { id: 500000, states: [{ id: 500001, type: "unstarted", position: 1 }, { id: 500002, type: "started", position: 2 }, { id: 500003, type: "done", position: 3 }] });
        const m = /^\/sc\/api\/v3\/stories\/(\d+)$/.exec(P);
        if (m && req.method === "PUT") { const s = st.sc.find(x => x.id === +m[1]); s.workflow_state_id = jb().workflow_state_id; s.completed = s.workflow_state_id === 500003; s.updated_at = new Date(Date.now() + 60000).toISOString(); return json(200, s); }
        return json(404, {});
      }
      if (P === "/trac/login/rpc") {
        if (A !== "Basic " + b64("alex:trac-pw") || !/^application\/json/.test(req.headers["content-type"] || "")) return json(401, {});
        const b = jb(); const r = result => json(200, { id: b.id, error: null, result });
        if (b.method === "ticket.query") return r(/owner=alex/.test(b.params[0]) ? Object.keys(st.trac).map(Number) : []);
        if (b.method === "system.multicall") return r(b.params[0].map(c => ({ id: null, error: null, result: st.trac[c.params[0]] })));
        if (b.method === "ticket.update") { const t = st.trac[b.params[0]]; const a = b.params[2]; t[3].status = a.action === "resolve" ? "closed" : "reopened"; t[2] = { __jsonclass__: ["datetime", new Date(Date.now() + 60000).toISOString().slice(0, 19)] }; return r(t); }
        return json(200, { id: b.id, error: { message: "unknown method" }, result: null });
      }
      json(404, {});
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, calls, st, close: () => new Promise(c => server.close(c)) })));
}

const SRC = b => [
  { id: "yt", type: "youtrack", baseUrl: `${b}/yt`, token: "perm:yt-tok", writeBack: true },
  { id: "bz", type: "bugzilla", baseUrl: `${b}/bz`, token: "bz-key", writeBack: true },
  { id: "pg", type: "pagure", baseUrl: `${b}/pg`, token: "pg-tok", writeBack: true },
  { id: "tg", type: "taiga", baseUrl: `${b}/tg`, token: "tg-tok", writeBack: true },
  { id: "ph", type: "phabricator", baseUrl: `${b}/ph`, token: "api-ph", writeBack: true },
  { id: "td", type: "todoist", baseUrl: `${b}/td`, token: "td-tok", writeBack: true },
  { id: "kb", type: "kanboard", baseUrl: `${b}/kb`, user: "alex", token: "kb-tok", writeBack: true },
  { id: "sc", type: "shortcut", baseUrl: `${b}/sc`, token: "sc-tok", writeBack: true },
  { id: "tr", type: "trac", baseUrl: `${b}/trac`, user: "alex", token: "trac-pw", writeBack: true },
];

describe("BWS Bugwarrior's trackers on the sync server", () => {
  let h, api, now;
  before(async () => { api = await fakes(); now = new Date(2026, 10, 17, 9, 0); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" /* local fakes (SSRF allow-list) */ }, { clock: () => new Date(now) }); });
  after(async () => { await h.close(); await api.close(); });
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;
  const bySys = async s => (await tasks()).filter(t => t.ext && t.ext.system === s);

  test("BWS-01 nine trackers: listed, assigned items imported (closed ones as done), write-back closes them there", async () => {
    const types = (await h.api("GET", "/v1/integrations")).json.sourceTypes;
    const nine = ["youtrack", "bugzilla", "pagure", "taiga", "phabricator", "todoist", "kanboard", "shortcut", "trac"];
    for (const t of nine) assert.ok(types.includes(t), t);
    assert.ok(types.length >= 23, "source types now: " + types.length + " (" + types.join(", ") + ")");
    const p = await h.api("PATCH", "/v1/integrations", { body: { sources: SRC(api.base) } });
    assert.equal(p.status, 200, JSON.stringify(p.json));
    for (const tk of ["perm:yt-tok", "bz-key", "pg-tok", "tg-tok", "api-ph", "td-tok", "kb-tok", "sc-tok", "trac-pw"]) assert.equal(JSON.stringify(p.json).includes(tk), false, "tokens are write-only: " + tk);
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.results.map(x => [x.id, x.error]), SRC("").map(s => [s.id, null]), JSON.stringify(r.json.results));
    const created = Object.fromEntries(r.json.results.map(x => [x.id, x.created]));
    assert.deepEqual(created, { yt: 1, bz: 1, pg: 1, tg: 1, ph: 1, td: 1, kb: 1, sc: 1, tr: 1 }, "open items assigned to me are imported (closed ones are not created)");

    const [yt] = await bySys("youtrack");
    assert.equal(yt.title, "Fix login (WEB-1)"); assert.equal(yt.notes, "Redirect loop"); assert.equal(yt.priority, 4); assert.equal(yt.due, "2026-11-20"); assert.deepEqual(yt.tags, ["auth"]);
    assert.equal(yt.links[0].url, `${api.base}/yt/issue/WEB-1`);
    const [bz] = await bySys("bugzilla");
    assert.equal(bz.title, "Crash on save (bug 101)"); assert.equal(bz.priority, 4); assert.equal(bz.due, "2026-11-21"); assert.deepEqual(bz.tags, ["crash"]); assert.equal(bz.links[0].url, `${api.base}/bz/show_bug.cgi?id=101`);
    assert.ok(api.calls.some(c => c.path === "/bz/rest/whoami"), "Bugzilla login from whoami when the account field is empty");
    const [pg] = await bySys("pagure");
    assert.equal(pg.title, "Docs typo (tool#7)"); assert.equal(pg.links[0].url, `${api.base}/pg/tool/issue/7`); assert.deepEqual(pg.tags, ["docs"]);
    const [tg] = await bySys("taiga");
    assert.equal(tg.title, "As a user I can export (#3)"); assert.equal(tg.due, "2026-11-25"); assert.deepEqual(tg.tags, ["export"]); assert.equal(tg.links[0].url, `${api.base}/tg/project/alex-shop/us/3`);
    const [ph] = await bySys("phabricator");
    assert.equal(ph.title, "Upgrade PHP (T42)"); assert.equal(ph.notes, "To 8.4"); assert.equal(ph.priority, 3); assert.equal(ph.links[0].url, `${api.base}/ph/T42`);
    const td = await bySys("todoist");
    assert.deepEqual(td.map(t => t.title), ["Buy stamps"], "Todoist: mine or unassigned only; completed ones are not created");
    assert.equal(td[0].priority, 4); assert.equal(td[0].due, "2026-11-19"); assert.equal(td[0].links[0].url, "https://app.todoist.com/app/task/td1");
    const kb = await bySys("kanboard");
    assert.deepEqual(kb.map(t => t.title), ["Paint the shed (#31)"], "Kanboard: tasks I own"); assert.equal(kb[0].priority, 2); assert.equal(kb[0].due, "2026-11-22"); assert.equal(kb[0].links[0].url, "https://kb.example/t/31");
    const [sc] = await bySys("shortcut");
    assert.equal(sc.title, "Onboarding flow (sc-501)"); assert.equal(sc.due, "2026-11-24"); assert.deepEqual(sc.tags, ["growth"]); assert.equal(sc.links[0].url, "https://app.shortcut.com/acme/story/501");
    const [tr] = await bySys("trac");
    assert.equal(tr.title, "Broken link (#61)"); assert.equal(tr.priority, 3); assert.deepEqual(tr.tags.sort(), ["docs", "web"]); assert.equal(tr.links[0].url, `${api.base}/trac/ticket/61`);
    const projects = (await h.api("GET", "/v1/projects")).json.projects.map(x => x.name);
    for (const n of ["YouTrack issues", "Bugzilla bugs", "Pagure issues", "Taiga items", "Phabricator tasks", "Todoist tasks", "Kanboard tasks", "Shortcut stories", "Trac tickets"]) assert.ok(projects.includes(n), n);

    // complete each here → the next run closes it there with the service's own call
    now = new Date(2026, 10, 17, 9, 10);
    for (const x of [yt, bz, pg, tg, ph, td[0], kb[0], sc, tr]) assert.equal((await h.api("POST", `/v1/tasks/${x.id}/complete`)).status, 200);
    now = new Date(2026, 10, 17, 9, 15);
    const r2 = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(r2.json.results.map(x => [x.id, x.closedRemote || 0, x.error]), SRC("").map(s => [s.id, 1, null]), JSON.stringify(r2.json.results));
    assert.ok(api.st.yt[0].resolved, "YouTrack: State Fixed");
    assert.ok(api.calls.some(c => c.path === "/yt/api/commands" && JSON.parse(c.body).query === "State Fixed"));
    assert.equal(api.st.bz[0].status, "RESOLVED");
    assert.equal(api.st.pg[0].status, "Closed");
    assert.equal(api.st.tg.userstories[0].is_closed, true); assert.equal(api.st.tg.userstories[0].status, 9, "Taiga: the project's closed status, with the item's version");
    assert.equal(api.st.ph[0].fields.status.value, "resolved");
    assert.ok(api.st.td.closed.has("td1"), "Todoist: POST /tasks/td1/close");
    assert.equal(api.st.kb[0].is_active, "0", "Kanboard: closeTask");
    assert.equal(api.st.sc[0].workflow_state_id, 500003, "Shortcut: the workflow's done state");
    assert.equal(api.st.trac[61][3].status, "closed", "Trac: action resolve");
    assert.ok(api.calls.filter(c => c.path.startsWith("/ph/")).every(c => !c.search.includes("api-ph")), "the Conduit token travels in the form body, never the URL");
  });

  test("BWS-02 private tracker addresses need the operator's allow-list; credentials never follow a redirect to another host", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      for (const s of SRC(api.base)) { const r = await h2.api("PATCH", "/v1/integrations", { body: { sources: [s] } }); assert.equal(r.status, 400, s.type + ": a private baseUrl is refused when saved"); }
    } finally { await h2.close(); }
    // a redirect to another host: auth headers dropped, a request body (Conduit's api.token) refused
    const seen = [];
    const other = http.createServer((req, res) => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => { seen.push({ h: req.headers, b }); res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); }); });
    await new Promise(r => other.listen(0, "127.0.0.2", r));
    const target = `http://127.0.0.2:${other.address().port}/landing`;
    const redir = http.createServer((req, res) => { res.writeHead(req.method === "POST" ? 307 : 302, { Location: target }); res.end(); });
    await new Promise(r => redir.listen(0, "127.0.0.1", r));
    try {
      const sf = createSafeFetch({ allowHosts: ["127.0.0.1", "127.0.0.2"], redirect: "follow", timeoutMs: 5000 });
      const from = `http://127.0.0.1:${redir.address().port}/api`;
      await sf.fetch(from, { headers: { "X-BUGZILLA-API-KEY": "bz-key", "Shortcut-Token": "sc-tok", Authorization: "Bearer x" } });
      assert.equal(seen.length, 1); for (const k of ["x-bugzilla-api-key", "shortcut-token", "authorization"]) assert.equal(seen[0].h[k], undefined, k + " dropped on the way to another host");
      await assert.rejects(sf.fetch(from, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "api.token=api-ph" }), /redirected a request with a body to another site/);
      assert.equal(seen.length, 1, "the body never reached the other host");
    } finally { await new Promise(r => redir.close(r)); await new Promise(r => other.close(r)); }
  });
});
