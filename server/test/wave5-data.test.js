"use strict";
/* Wave-5 server fixes (round-3 audits). Test ids W5S-xx, cited in docs/benchmarks/FULL-*.md.
   W5S-01 quick-add style of the user (REST input, MCP, capture webhook, e-mail-in); W5S-02 digest and reminders read planned
   dates; W5S-03 MCP trellis_notifications; W5S-04 CalDAV namespace scoping; W5S-05 Microsoft To Do / Planner two-way. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp, snap } = require("./helpers");
const { digestOf, reminderTimes } = require("../src/integrations");

const FIXED = new Date(2026, 10, 16, 9, 0, 0);

describe("W5S-01 quick add uses the user's syntax style (default Mindwtr, like the app)", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_INBOUND: "on" }, { clock: () => new Date(FIXED) }); });
  after(() => h.close());

  test("REST input: Mindwtr by default (#tag, +Project, @context)", async () => {
    const c = await h.api("POST", "/v1/tasks", { body: { input: "Call mom tomorrow 5pm @phone #urgent +Family" } });
    assert.equal(c.status, 201);
    assert.equal(c.json.title, "Call mom");
    assert.deepEqual(c.json.tags, ["urgent"]);
    assert.deepEqual(c.json.contexts, ["phone"]);
    assert.equal(c.json.due, "2026-11-17T17:00");
    const projects = (await h.api("GET", "/v1/projects")).json.projects;
    assert.ok(projects.some(p => p.name === "Family" && p.id === c.json.projectId), "+Family is the project");
    assert.ok(!projects.some(p => p.name === "urgent"), "#urgent is not a project");
  });

  test("the synced quickAddMode setting switches the style (Todoist: date → planned, #Project, @label)", async () => {
    const put = await h.api("PUT", "/v1/data", { body: snap("dev-a", {}, { settings: { quickAddMode: "todoist" }, settingsMeta: { quickAddMode: FIXED.getTime() } }) });
    assert.equal(put.status, 200);
    const c = await h.api("POST", "/v1/tasks", { body: { input: "Leg day tomorrow at 7am #Gym @fitness" } });
    assert.equal(c.json.title, "Leg day");
    assert.equal(c.json.planned, "2026-11-17T07:00", "Todoist dates are planned dates");
    assert.equal(c.json.due, null);
    assert.deepEqual(c.json.tags, ["fitness"]);
    assert.ok((await h.api("GET", "/v1/projects")).json.projects.some(p => p.name === "Gym" && p.id === c.json.projectId));
    await h.api("PUT", "/v1/data", { body: snap("dev-a", {}, { settings: { quickAddMode: "mindwtr" }, settingsMeta: { quickAddMode: FIXED.getTime() + 10 } }) });
  });

  test("capture webhook and MCP trellis_capture read the first line with the style; the task stays in the Inbox", async () => {
    const j = await h.api("POST", "/v1/capture", { body: { text: "Pay invoice friday @office\nAsk about the discount" } });
    assert.equal(j.status, 201);
    const t = j.json.task || j.json;
    assert.equal(t.title, "Pay invoice"); assert.deepEqual(t.contexts, ["office"]); assert.equal(t.due, "2026-11-20"); assert.equal(t.status, "inbox");
    assert.match(t.notes, /Ask about the discount/);
  });

  test("MCP tool description names the user's style", async () => {
    const { TOOLS } = (() => { const src = require("node:fs").readFileSync(require.resolve("../src/mcp-stdio.js"), "utf8"); return { TOOLS: src }; })();
    assert.match(TOOLS, /user's chosen style/);
    assert.doesNotMatch(TOOLS, /Send `input` to use Trellis quick-add syntax/);
  });
});

describe("W5S-02 digest and e-mail reminders include planned dates (Todoist 36 / 96)", () => {
  const T = (id, f) => Object.assign({ id, status: "next", contexts: [], tags: [] }, f, { title: id });
  test("planned today / earlier is listed for today; past planned dates are overdue in the Todoist style", () => {
    const s = { tasks: { a: T("a", { due: "2026-11-16" }), b: T("b", { planned: "2026-11-16T07:00" }), c: T("c", { planned: "2026-11-09" }), d: T("d", { due: "2026-11-10" }), e: T("e", { planned: "2026-11-20" }) }, projects: {}, settings: {} };
    let d = digestOf(s, FIXED);
    assert.deepEqual(d.overdue.map(t => t.id), ["d"]);
    assert.deepEqual(d.today.map(t => t.id).sort(), ["a", "b", "c"]);
    d = digestOf(Object.assign({}, s, { settings: { quickAddMode: "todoist" } }), FIXED);
    assert.deepEqual(d.overdue.map(t => t.id).sort(), ["c", "d"]);
    assert.deepEqual(d.today.map(t => t.id).sort(), ["a", "b"]);
  });
  test("a timed planned date reminds at that time unless the task's reminders are off", () => {
    assert.deepEqual(reminderTimes(T("x", { planned: "2026-11-17T07:00" })).map(r => [r.at, r.label]), [["2026-11-17T07:00", "Planned"]]);
    assert.equal(reminderTimes(T("y", { planned: "2026-11-17T07:00", remindMode: "skip" })).length, 0);
    assert.equal(reminderTimes(T("z", { planned: "2026-11-17" })).length, 0);
  });
});

describe("W5S-03 MCP trellis_notifications (Vikunja VK-D04 from the app over the connector)", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { clock: () => new Date(FIXED) }); });
  after(() => h.close());
  test("read, change and validate e-mail settings over MCP", async () => {
    const path = (await h.api("POST", "/v1/mcp-url")).json.mcp.path;
    const rpc = async (id, name, args) => (await h.api("POST", path, { token: null, headers: { Accept: "application/json, text/event-stream" }, body: { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } } })).json;
    await h.api("POST", path, { token: null, headers: { Accept: "application/json, text/event-stream" }, body: { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } } });
    let r = await rpc(1, "trellis_notifications", {});
    assert.equal(r.result.structuredContent.smtpConfigured, false);
    assert.equal(r.result.structuredContent.email.reminders, false);
    r = await rpc(2, "trellis_notifications", { email: { to: "me@example.com", digest: true, digestTime: "07:30" } });
    assert.equal(r.result.structuredContent.email.digest, true);
    assert.equal(r.result.structuredContent.email.digestTime, "07:30");
    assert.equal((await h.api("GET", "/v1/integrations")).json.email.to, "me@example.com", "same settings as the REST API");
    r = await rpc(3, "trellis_notifications", { email: { to: "nope" } });
    assert.equal(r.result.isError, true);
    r = await rpc(4, "trellis_notifications", { test: true });
    assert.equal(r.result.isError, true, "no SMTP configured: the test mail is refused");
  });
});

describe("W5S-04 CalDAV: a child element that re-declares the d: prefix", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { clock: () => new Date(FIXED) }); });
  after(() => h.close());
  test("each property is answered under its own (scoped) namespace", async () => {
    const body = `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:getctag xmlns:d="http://calendarserver.org/ns/"/><d:resourcetype/></d:prop></d:propfind>`;
    const list = await h.api("PROPFIND", "/dav/calendars/", { headers: { Depth: "1", "Content-Type": "application/xml" }, raw: body });
    assert.equal(list.status, 207);
    const href = (/<d:href>([^<]*\/calendars\/[^<]+\/)<\/d:href>/.exec(list.text) || [])[1];
    assert.ok(href, "a calendar collection is listed: " + list.text.slice(0, 300));
    const r = await h.api("PROPFIND", href, { headers: { Depth: "0", "Content-Type": "application/xml" }, raw: body });
    assert.equal(r.status, 207);
    assert.match(r.text, /<cs:getctag>[^<]+<\/cs:getctag>/, "getctag answered in the calendarserver namespace: " + r.text.slice(0, 600));
    assert.doesNotMatch(r.text, /<d:getctag/);
    assert.match(r.text, /<d:displayname>/);
  });
});

describe("W5S-05 Microsoft To Do / Planner two-way on the server", () => {
  let h, api, now;
  function fake() {
    const calls = []; const todo = [{ id: "T1", title: "Renew passport", status: "notStarted", importance: "normal", lastModifiedDateTime: "2026-11-15T08:00:00Z" }, { id: "T2", title: "Old errand", status: "notStarted", importance: "normal", lastModifiedDateTime: "2026-11-15T08:00:00Z" }];
    const planner = [{ id: "P1", title: "Q4 plan", percentComplete: 0, createdDateTime: "2026-11-10T07:00:00Z", "@odata.etag": 'W/"abc"' }];
    let n = 0;
    const server = http.createServer((req, res) => {
      let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
        const u = new URL(req.url, "http://x"); calls.push({ m: req.method, path: u.pathname, body });
        const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(o === undefined ? "" : JSON.stringify(o)); };
        if (req.headers.authorization !== "Bearer ms") return json(401, { error: { message: "bad" } });
        if (u.pathname === "/graph/me/todo/lists") return json(200, { value: [{ id: "L1", displayName: "Tasks", wellknownListName: "defaultList" }] });
        if (u.pathname === "/graph/me/todo/lists/L1/tasks" && req.method === "GET") return json(200, { value: todo });
        if (u.pathname === "/graph/me/todo/lists/L1/tasks" && req.method === "POST") { const t = Object.assign({ id: "N" + (++n), status: "notStarted", lastModifiedDateTime: "2026-11-16T09:10:00Z" }, JSON.parse(body)); todo.push(t); return json(201, t); }
        let m = /^\/graph\/me\/todo\/lists\/L1\/tasks\/(\w+)$/.exec(u.pathname);
        if (m && req.method === "PATCH") { const t = todo.find(x => x.id === m[1]); Object.assign(t, JSON.parse(body), { lastModifiedDateTime: "2026-11-16T09:20:00Z" }); return json(200, t); }
        if (m && req.method === "DELETE") { const i = todo.findIndex(x => x.id === m[1]); if (i >= 0) todo.splice(i, 1); return json(204); }
        if (u.pathname === "/graph/me/planner/tasks") return json(200, { value: planner });
        m = /^\/graph\/planner\/tasks\/(\w+)$/.exec(u.pathname);
        if (m && req.method === "PATCH") { if (req.headers["if-match"] !== 'W/"abc"') return json(412, {}); Object.assign(planner[0], JSON.parse(body)); return json(204); }
        json(404, { error: { message: "nf " + u.pathname } });
      });
    });
    return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, calls, todo, planner, close: () => new Promise(c => server.close(c)) })));
  }
  before(async () => { api = await fake(); now = new Date(2026, 10, 16, 9, 0); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" /* local fake APIs (SSRF allow-list) */ }, { clock: () => new Date(now) }); });
  after(async () => { await h.close(); await api.close(); });
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;

  test("renames, edits, new tasks and deletions in Trellis reach To Do; Planner title edits reach Planner", async () => {
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "td", type: "mstodo", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true }, { id: "pl", type: "planner", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true }] } });
    let r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(r.json.results.map(x => [x.id, x.created, x.error]), [["td", 2, null], ["pl", 1, null]]);
    let ts = await tasks();
    const pass = ts.find(t => t.title === "Renew passport"), old = ts.find(t => t.title === "Old errand"), q4 = ts.find(t => t.title === "Q4 plan");
    now = new Date(2026, 10, 16, 9, 30);
    await h.api("PATCH", `/v1/tasks/${pass.id}`, { body: { title: "Renew passport (urgent)", priority: 4, due: "2026-12-01" } });
    await h.api("PATCH", `/v1/tasks/${q4.id}`, { body: { title: "Q4 plan v2" } });
    await h.api("POST", "/v1/tasks", { body: { title: "Made in Trellis", props: { projectId: pass.projectId, status: "next" } } });
    await h.api("DELETE", `/v1/tasks/${old.id}`);
    now = new Date(2026, 10, 16, 9, 40);
    r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    const td = r.json.results.find(x => x.id === "td");
    assert.equal(td.error, null);
    assert.equal(td.pushed, 1); assert.equal(td.createdRemote, 1); assert.equal(td.deletedRemote, 1);
    const t1 = api.todo.find(x => x.id === "T1");
    assert.equal(t1.title, "Renew passport (urgent)"); assert.equal(t1.importance, "high"); assert.equal(t1.dueDateTime.dateTime.slice(0, 10), "2026-12-01");
    assert.ok(api.todo.some(x => x.title === "Made in Trellis"), "new task created in To Do");
    assert.ok(!api.todo.some(x => x.id === "T2"), "deleted task removed from To Do");
    assert.equal(api.planner[0].title, "Q4 plan v2");
    // a further sync changes nothing and doesn't re-create or re-import anything
    now = new Date(2026, 10, 16, 9, 50);
    r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    const td2 = r.json.results.find(x => x.id === "td");
    assert.deepEqual([td2.created, td2.pushed || 0, td2.createdRemote || 0, td2.deletedRemote || 0], [0, 0, 0, 0]);
    ts = await tasks();
    assert.equal(ts.filter(t => t.title === "Made in Trellis").length, 1);
    assert.ok(!ts.some(t => t.title === "Old errand" && !t.deletedAt));
  });
});
