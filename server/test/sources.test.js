"use strict";
/* Server-side task sources (SP-D07 GitHub / GitLab issues, MS To Do 47 / 12 / 48 Microsoft Graph) against a local fake API.
   Exercised through REST (/v1/integrations) and the MCP tool trellis_sync_sources. Test ids SRC-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp } = require("./helpers");

function fakeApi() {
  const calls = [];
  const gh = [
    { number: 7, title: "Crash on save", body: "Steps…", state: "open", html_url: "https://github.example/acme/app/issues/7", updated_at: "2026-11-15T10:00:00Z", repository_url: "https://api.github.com/repos/acme/app", labels: [{ name: "Bug" }], milestone: { due_on: "2026-11-30T08:00:00Z" } },
    { number: 9, title: "A pull request", state: "open", pull_request: {}, updated_at: "2026-11-15T10:00:00Z", repository_url: "https://api.github.com/repos/acme/app" },
    { number: 3, title: "Old closed", state: "closed", updated_at: "2026-11-01T10:00:00Z", repository_url: "https://api.github.com/repos/acme/app" },
  ];
  const gl = [{ iid: 12, project_id: 55, title: "Docs typo", description: "fix it", state: "opened", web_url: "https://gitlab.example/g/p/-/issues/12", updated_at: "2026-11-15T09:00:00Z", due_date: "2026-11-20", labels: ["docs"], references: { full: "g/p#12" } }];
  const todo = [{ id: "T1", title: "Renew passport", status: "notStarted", importance: "high", lastModifiedDateTime: "2026-11-15T08:00:00Z", dueDateTime: { dateTime: "2026-12-01T00:00:00.0000000", timeZone: "UTC" }, body: { content: "Form B", contentType: "text" }, categories: ["Personal"], checklistItems: [{ displayName: "Photo", isChecked: true }] }];
  const mail = [{ id: "M1", subject: "Contract review", bodyPreview: "Please check by Friday", webLink: "https://outlook.example/M1", flag: { flagStatus: "flagged" }, lastModifiedDateTime: "2026-11-15T07:00:00Z" }];
  const planner = [{ id: "P1", title: "Q4 plan", percentComplete: 50, createdDateTime: "2026-11-10T07:00:00Z", dueDateTime: "2026-11-25T00:00:00Z", "@odata.etag": 'W/"abc"' }];
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const u = new URL(req.url, "http://x"); calls.push({ method: req.method, path: u.pathname, search: u.search, headers: req.headers, body });
      const json = (code, o, h = {}) => { res.writeHead(code, Object.assign({ "Content-Type": "application/json" }, h)); res.end(JSON.stringify(o)); };
      if (u.pathname === "/gh/issues") { if (req.headers.authorization !== "Bearer gh-token") return json(401, { message: "Bad credentials" }); return json(200, gh); }
      if (u.pathname === "/gh/repos/acme/app/issues/7" && req.method === "PATCH") { gh[0].state = JSON.parse(body).state; gh[0].updated_at = "2026-11-16T09:30:00Z"; return json(200, gh[0]); }
      if (u.pathname === "/gl/api/v4/issues") { if (req.headers["private-token"] !== "gl-token") return json(401, { message: "401 Unauthorized" }); return json(200, gl); }
      if (u.pathname === "/graph/me/todo/lists") return json(200, { value: [{ id: "L1", displayName: "Tasks" }] });
      if (u.pathname === "/graph/me/todo/lists/L1/tasks" && req.method === "GET") return json(200, { value: todo });
      if (u.pathname === "/graph/me/todo/lists/L1/tasks/T1" && req.method === "PATCH") { todo[0].status = JSON.parse(body).status; todo[0].lastModifiedDateTime = "2026-11-16T09:30:00Z"; return json(200, todo[0]); }
      if (u.pathname === "/graph/me/messages" && req.method === "GET") return json(200, { value: mail });
      if (u.pathname === "/graph/me/messages/M1" && req.method === "PATCH") { mail[0].flag = JSON.parse(body).flag; mail[0].lastModifiedDateTime = "2026-11-16T09:30:00Z"; return json(200, mail[0]); }
      if (u.pathname === "/graph/me/planner/tasks") return json(200, { value: planner });
      if (u.pathname === "/graph/planner/tasks/P1" && req.method === "PATCH") { if (req.headers["if-match"] !== 'W/"abc"') return json(412, {}); planner[0].percentComplete = JSON.parse(body).percentComplete; return json(204, {}); }
      json(404, { message: "not found " + u.pathname });
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, calls, gh, gl, todo, mail, planner, close: () => new Promise(c => server.close(c)) })));
}

describe("server-side task sources", () => {
  let h, api, now;
  before(async () => {
    api = await fakeApi();
    now = new Date(2026, 10, 16, 9, 0);
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" /* local fake APIs (SSRF allow-list) */ }, { clock: () => new Date(now) });
  });
  after(async () => { await h.close(); await api.close(); });
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;

  test("SRC-01 GitHub + GitLab: tokens saved write-only, assigned open issues imported into a project, PRs and old closed issues skipped", async () => {
    const p = await h.api("PATCH", "/v1/integrations", { body: { sources: [
      { id: "gh", type: "github", baseUrl: `${api.base}/gh`, token: "gh-token", writeBack: true },
      { id: "gl", type: "gitlab", baseUrl: `${api.base}/gl`, token: "gl-token", projectName: "Work issues" },
    ] } });
    assert.equal(p.status, 200);
    assert.equal(JSON.stringify(p.json).includes("gh-token"), false, "tokens are never returned");
    assert.equal(p.json.sources[0].hasToken, true);
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.results.map(x => [x.id, x.created, x.error]), [["gh", 1, null], ["gl", 1, null]]);
    const list = await tasks();
    const ghT = list.find(t => t.ext && t.ext.system === "github");
    assert.equal(ghT.title, "Crash on save (acme/app#7)");
    assert.deepEqual(ghT.tags, ["bug"]); assert.equal(ghT.due, "2026-11-30");
    assert.equal(ghT.links[0].url, "https://github.example/acme/app/issues/7");
    const projects = (await h.api("GET", "/v1/projects")).json.projects;
    assert.equal(projects.find(x => x.id === ghT.projectId).name, "GitHub issues");
    const glT = list.find(t => t.ext && t.ext.system === "gitlab");
    assert.equal(projects.find(x => x.id === glT.projectId).name, "Work issues");
    assert.equal(glT.due, "2026-11-20");
    assert.ok(!list.some(t => /pull request|Old closed/.test(t.title)));
    // second run changes nothing
    const again = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(again.json.results.map(x => x.created + x.updated), [0, 0]);
  });

  test("SRC-02 status sync: closed remotely → completed; completed in Trellis → issue closed (write-back on); bad token → error, no crash", async () => {
    let t = (await tasks()).find(x => x.ext && x.ext.system === "gitlab");
    api.gl[0].state = "closed"; api.gl[0].updated_at = "2026-11-16T08:00:00Z"; api.gl[0].title = "Docs typo fixed";
    now = new Date(2026, 10, 16, 9, 5);
    await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["gl"] } });
    t = (await h.api("GET", `/v1/tasks/${t.id}`)).json;
    assert.equal(t.status, "done"); assert.equal(t.title, "Docs typo fixed (g/p#12)");
    const gh = (await tasks()).find(x => x.ext && x.ext.system === "github");
    now = new Date(2026, 10, 16, 9, 10);
    await h.api("POST", `/v1/tasks/${gh.id}/complete`);
    now = new Date(2026, 10, 16, 9, 15);
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["gh"] } });
    assert.equal(r.json.results[0].closedRemote, 1);
    assert.equal(api.gh[0].state, "closed");
    assert.ok(api.calls.some(c => c.method === "PATCH" && c.path === "/gh/repos/acme/app/issues/7"));
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "gh", type: "github", token: "wrong" }, { id: "gl", type: "gitlab" }] } });
    const bad = await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["gh"] } });
    assert.equal(bad.status, 200); assert.match(bad.json.results[0].error, /needs_reauth/);
    assert.match((await h.api("GET", "/v1/integrations")).json.sources[0].lastError, /needs_reauth/);
  });

  test("SRC-03 Microsoft Graph via the MCP tool: To Do tasks, flagged mail and Planner imported; completing writes back", async () => {
    const mcpUrl = (await h.api("POST", "/v1/mcp-url")).json.mcp.path;
    const call = async args => (await (await fetch(h.base + mcpUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "trellis_sync_sources", arguments: args } }) })).json()).result;
    const res = await call({ sources: [
      { id: "todo", type: "mstodo", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true },
      { id: "mail", type: "outlookMail", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true },
      { id: "plan", type: "planner", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true },
    ] });
    assert.equal(res.isError, false);
    assert.deepEqual(res.structuredContent.results.map(x => [x.type, x.created]), [["mstodo", 1], ["outlookMail", 1], ["planner", 1]]);
    assert.ok(api.calls.some(c => c.headers.authorization === "Bearer ms"));
    const list = await tasks();
    const todo = list.find(t => t.ext && t.ext.system === "mstodo");
    assert.equal(todo.title, "Renew passport"); assert.equal(todo.priority, 3); assert.equal(todo.due, "2026-12-01"); assert.deepEqual(todo.tags, ["personal"]);
    assert.equal(todo.steps[0].text, "Photo"); assert.equal(todo.steps[0].done, true);
    const mail = list.find(t => t.ext && t.ext.system === "outlook-mail");
    assert.equal(mail.title, "Contract review"); assert.equal(mail.links[0].url, "https://outlook.example/M1");
    const plan = list.find(t => t.ext && t.ext.system === "planner");
    assert.equal(plan.due, "2026-11-25");
    now = new Date(2026, 10, 16, 9, 20);
    for (const t of [todo, mail, plan]) await h.api("POST", `/v1/tasks/${t.id}/complete`);
    now = new Date(2026, 10, 16, 9, 25);
    const r2 = await call({});
    assert.deepEqual(r2.structuredContent.results.map(x => x.closedRemote), [1, 1, 1]);
    assert.equal(api.todo[0].status, "completed"); assert.equal(api.mail[0].flag.flagStatus, "complete"); assert.equal(api.planner[0].percentComplete, 100);
    assert.equal(JSON.stringify(r2).includes('"ms"'), false, "tokens not echoed");
  });

  test("SRC-04 scheduled source sync runs from the scheduler when sourcesAuto is set", async () => {
    await h.api("PATCH", "/v1/integrations", { body: { sourcesAuto: 30, sources: [{ id: "gl", type: "gitlab", baseUrl: `${api.base}/gl`, token: "gl-token" }] } });
    const n0 = api.calls.length;
    const r = await h.app.integrations.tick(new Date(Date.now() + 3600e3));
    assert.equal(r.sources, 1);
    assert.ok(api.calls.length > n0);
    assert.equal((await h.api("PATCH", "/v1/integrations", { body: { sources: [{ type: "no-such-tracker" }] } })).status, 400); // w10i: jira, w12u: trello are real source types now (test/wave10-sources.test.js, test/w12-sources.test.js)
  });

  test("SRC-05 imported text from a one-way source keeps remote images and embeds inert (email-in inertImages); a two-way source's notes are left as they are", async () => {
    api.mail.push({ id: "M2", subject: "Newsletter", bodyPreview: "Hi ![pixel](https://track.example/p.gif) <img src=\"https://track.example/q.gif\"> <iframe src=\"https://x.example\"></iframe>", webLink: "https://outlook.example/M2", flag: { flagStatus: "flagged" }, lastModifiedDateTime: "2026-11-16T10:00:00Z" });
    api.gl.push({ iid: 13, project_id: 55, title: "Screenshot", description: "See ![shot](https://img.example/s.png)", state: "opened", web_url: "https://gitlab.example/g/p/-/issues/13", updated_at: "2026-11-16T10:00:00Z", labels: [], references: { full: "g/p#13" } });
    api.todo.push({ id: "T2", title: "Two-way", status: "notStarted", importance: "normal", lastModifiedDateTime: "2026-11-16T10:00:00Z", body: { content: "Logo ![l](https://img.example/l.png)", contentType: "text" } });
    now = new Date(2026, 10, 16, 10, 5);
    const r = await h.api("PATCH", "/v1/integrations", { body: { sources: [
      { id: "mail", type: "outlookMail", baseUrl: `${api.base}/graph`, token: "ms" },
      { id: "gl", type: "gitlab", baseUrl: `${api.base}/gl`, token: "gl-token" },
      { id: "todo", type: "mstodo", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true },
    ] } });
    assert.equal(r.status, 200);
    await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    const list = await tasks();
    const mail = list.find(t => t.title === "Newsletter");
    assert.ok(mail && mail.notes.includes("track.example"), "the text is kept");
    assert.ok(!/!\[|<img|<iframe/i.test(mail.notes), "no markdown image or raw embed tag survives: " + mail.notes);
    const gl = list.find(t => /Screenshot/.test(t.title));
    assert.ok(gl && /!\\\[shot\]/.test(gl.notes), "a GitLab image stays text: " + (gl && gl.notes));
    const two = list.find(t => t.title === "Two-way");
    assert.ok(two && two.notes.includes("![l](https://img.example/l.png)"), "a two-way source's notes are not rewritten (they would be written back); the app holds its images until clicked");
  });
});
