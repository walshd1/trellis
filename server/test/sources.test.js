"use strict";
/* Server-side task sources (SP-D07 GitHub / GitLab issues, MS To Do 47 / 12 / 48 Microsoft Graph) against a local fake API.
   Exercised through REST (/v1/integrations) and the MCP tool trellis_sync_sources. Test ids SRC-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp } = require("./helpers");
const { inertImages, mergeInert } = require("../src/email-in");
// a To Do note planted with a tracking pixel, a raw <img> and a block-editor embed (title "pdf")
const TWO_WAY_NOTE = 'Logo ![l](https://img.example/l.png) and <img src="https://track.example/t.gif"> and [doc](https://x.example/a.pdf "pdf")';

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
  const details = {}, race = {}; // Planner task details (notes) by task id: {description, etag}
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
      { const m = /^\/graph\/me\/todo\/lists\/L1\/tasks\/([^/]+)$/.exec(u.pathname); const t = m && todo.find(x => x.id === m[1]);
        if (t && req.method === "PATCH") { const b = JSON.parse(body); Object.assign(t, b); t.lastModifiedDateTime = new Date(Date.parse(t.lastModifiedDateTime) + 60000).toISOString(); return json(200, t); } }
      if (u.pathname === "/graph/me/messages" && req.method === "GET") return json(200, { value: mail });
      if (u.pathname === "/graph/me/messages/M1" && req.method === "PATCH") { mail[0].flag = JSON.parse(body).flag; mail[0].lastModifiedDateTime = "2026-11-16T09:30:00Z"; return json(200, mail[0]); }
      if (u.pathname === "/graph/me/planner/tasks") return json(200, { value: planner });
      if (u.pathname === "/graph/planner/plans/PL1/tasks") return json(200, { value: planner.filter(t => t.planId === "PL1") });
      if (u.pathname === "/graph/planner/tasks" && req.method === "POST") { const b = JSON.parse(body); const t = Object.assign({ id: "PN" + planner.length, percentComplete: 0, createdDateTime: "2026-11-16T12:00:00Z", "@odata.etag": 'W/"n"' }, b); planner.push(t); details[t.id] = { description: "", etag: 'W/"dn0"' }; return json(201, t); }
      // a task's details (its notes): GET with the details' own ETag; PATCH needs If-Match = that ETag (412 otherwise);
      // race[id]: someone else changes the details once just before this PATCH (its ETag moves on)
      { const m = /^\/graph\/planner\/tasks\/([^/]+)\/details$/.exec(u.pathname); const d = m && details[m[1]];
        if (m && !d) return json(404, { error: { code: "NotFound" } });
        if (d && req.method === "GET") return json(200, { id: m[1], description: d.description, "@odata.etag": d.etag });
        if (d && req.method === "PATCH") {
          if (race[m[1]] > 0) { race[m[1]]--; d.etag = 'W/"' + d.etag.slice(3, -1) + 'r"'; }
          if (req.headers["if-match"] !== d.etag) return json(412, { error: { code: "PreconditionFailed" } });
          d.description = JSON.parse(body).description; { const t = planner.find(x => x.id === m[1]); if (t && "hasDescription" in t) t.hasDescription = !!d.description; } d.etag = 'W/"' + d.etag.slice(3, -1) + '+"'; return json(204, {});
        } }
      if (/^\/graph\/planner\/tasks\/P[2-9]$/.test(u.pathname) && req.method === "PATCH") { const t = planner.find(x => "/graph/planner/tasks/" + x.id === u.pathname); if (!t) return json(404, {}); Object.assign(t, JSON.parse(body)); return json(204, {}); }
      if (u.pathname === "/graph/planner/tasks/P1" && req.method === "PATCH") { if (req.headers["if-match"] !== 'W/"abc"') return json(412, {}); planner[0].percentComplete = JSON.parse(body).percentComplete; return json(204, {}); }
      json(404, { message: "not found " + u.pathname });
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, calls, gh, gl, todo, mail, planner, details, race, close: () => new Promise(c => server.close(c)) })));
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
    assert.equal((await h.api("PATCH", "/v1/integrations", { body: { sources: [{ type: "no-such-tracker" }] } })).status, 400); // w10i: jira, w12u: trello are real source types now (test/issue-providers.test.js, test/issue-sources-more.test.js)
  });

  test("SRC-05 imported text keeps remote images and embeds inert (email-in inertImages), from one-way and two-way sources alike", async () => {
    api.mail.push({ id: "M2", subject: "Newsletter", bodyPreview: "Hi ![pixel](https://track.example/p.gif) <img src=\"https://track.example/q.gif\"> <iframe src=\"https://x.example\"></iframe>", webLink: "https://outlook.example/M2", flag: { flagStatus: "flagged" }, lastModifiedDateTime: "2026-11-16T10:00:00Z" });
    api.gl.push({ iid: 13, project_id: 55, title: "Screenshot", description: "See ![shot](https://img.example/s.png)", state: "opened", web_url: "https://gitlab.example/g/p/-/issues/13", updated_at: "2026-11-16T10:00:00Z", labels: [], references: { full: "g/p#13" } });
    api.todo.push({ id: "T2", title: "Two-way", status: "notStarted", importance: "normal", lastModifiedDateTime: "2026-11-16T10:00:00Z", body: { content: TWO_WAY_NOTE, contentType: "text" } });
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
    assert.ok(two && two.notes.includes("https://track.example/t.gif") && two.notes.includes("Logo"), "a two-way note's text is kept: " + (two && two.notes));
    assert.ok(!/!\[|<img|"pdf"/i.test(two.notes), "a two-way source's pixel and embed are inert too (nothing loads when the task is shown): " + two.notes);
    assert.equal(two.notes, inertImages(TWO_WAY_NOTE));
  });

  test("SRC-06 two-way To Do round trip: an unchanged inert note is never written back; an edit merges back with the remote's own image markup; Planner writes no notes", async () => {
    const patches = id => api.calls.filter(c => c.method === "PATCH" && c.path.endsWith("/tasks/" + id)).map(c => JSON.parse(c.body));
    const two = () => tasks().then(l => l.find(t => t.ext && t.ext.system === "mstodo" && t.ext.id === "T2"));
    const run = async (min) => { now = new Date(2026, 10, 16, 11, min); return (await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["todo"] } })).json.results[0]; };
    await run(0);
    assert.equal(patches("T2").length, 0, "syncing again changes nothing on To Do");
    // a title edit in Trellis: the title goes back, the (unchanged, inert) note does not
    now = new Date(2026, 10, 16, 11, 5); await h.api("PATCH", `/v1/tasks/${(await two()).id}`, { body: { title: "Two-way renamed" } });
    const r1 = await run(10);
    assert.equal(r1.pushed, 1);
    assert.deepEqual(patches("T2").map(b => Object.keys(b).sort()), [["title"]], "only the title is written: " + JSON.stringify(patches("T2")));
    assert.equal(api.todo.find(t => t.id === "T2").body.content, TWO_WAY_NOTE, "the remote note keeps its images");
    // a note edit in Trellis: the remote's image markup is put back where the edit did not touch it
    const edited = (await two()).notes + "\nCall Ann first.";
    now = new Date(2026, 10, 16, 11, 15); await h.api("PATCH", `/v1/tasks/${(await two()).id}`, { body: { notes: edited } });
    await run(20);
    const wrote = patches("T2").pop();
    assert.equal(wrote.body.content, TWO_WAY_NOTE + "\nCall Ann first.", "the edit merges back without rewriting the remote's markup");
    // and the next syncs are quiet: the stored note stays inert and nothing more is written
    const n = patches("T2").length; await run(25); await run(30);
    assert.equal(patches("T2").length, n, "no rewrite loop");
    assert.equal((await two()).notes, edited);
    assert.ok(!/!\[|<img/i.test(edited));
    // Planner, fully two-way with a default plan: a title and note edit write the title to the task and the note to its
    // details (a task without a description is not read: hasDescription false)
    api.planner.push({ id: "P2", title: "Plan item", percentComplete: 0, planId: "PL1", createdDateTime: "2026-11-16T07:00:00Z", "@odata.etag": 'W/"p2"', hasDescription: false });
    api.details.P2 = { description: "", etag: 'W/"d2"' };
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "plan2", type: "planner", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true, planId: "PL1" }] } });
    now = new Date(2026, 10, 16, 11, 35); await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["plan2"] } });
    assert.ok(!api.calls.some(c => c.path === "/graph/planner/tasks/P2/details"), "no description: its details are not read");
    const pt = (await tasks()).find(t => t.ext && t.ext.system === "planner" && t.ext.id === "P2");
    now = new Date(2026, 10, 16, 11, 40); await h.api("PATCH", `/v1/tasks/${pt.id}`, { body: { title: "Plan item renamed", notes: "Mine ![x](https://track.example/mine.gif)" } });
    now = new Date(2026, 10, 16, 11, 45); await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["plan2"] } });
    assert.deepEqual(patches("P2").map(b => Object.keys(b).sort()), [["title"]], "the task gets the title: " + JSON.stringify(patches("P2")));
    assert.equal(api.details.P2.description, "Mine ![x](https://track.example/mine.gif)", "the note goes to the task's details");
    const after = (await tasks()).find(t => t.id === pt.id);
    assert.ok(/^n:/.test(after.ext.sig), "a pushed Planner item's signature includes its notes (GX.itemSig sigNotes): " + after.ext.sig);
  });

  test("SRC-07 a two-way note still stored raw (from before) is made inert on the next sync, without a write to To Do; mergeInert keeps edits elsewhere", async () => {
    const ns = require("node:crypto").createHash("sha256").update(require("./helpers").TOKEN_A).digest("hex");
    const T2 = () => tasks().then(l => l.find(t => t.ext && t.ext.system === "mstodo" && t.ext.id === "T2"));
    const id = (await T2()).id;
    const raw = api.todo.find(t => t.id === "T2").body.content;
    // as an older server stored it: the remote's raw text, synced (not edited here since)
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "todo", type: "mstodo", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true }] } }); // SRC-06 left only the Planner source
    await h.app.service.mutate(ns, (s, n) => { require("../src/trellis").patchTask(s, id, { notes: raw }, n); const t = s.tasks[id]; t.ext = Object.assign({}, t.ext, { syncedAt: (t.updatedAt || 0) + 1 }); return {}; });
    assert.equal((await T2()).notes, raw);
    const before = api.calls.filter(c => c.method === "PATCH" && c.path.endsWith("/tasks/T2")).length;
    now = new Date(2026, 10, 16, 12, 0); await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["todo"] } });
    assert.equal((await T2()).notes, inertImages(raw), "made inert");
    now = new Date(2026, 10, 16, 12, 5); await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["todo"] } });
    assert.equal(api.calls.filter(c => c.method === "PATCH" && c.path.endsWith("/tasks/T2")).length, before, "nothing written to To Do");
    const r = 'A ![a](https://t.example/a.gif) mid [doc](https://x.example/d.pdf "pdf") end <img src="https://t.example/b.gif">';
    const ed = inertImages(r).replace("mid", "middle").replace(" end", "");
    assert.equal(mergeInert(r, ed), 'A ![a](https://t.example/a.gif) middle [doc](https://x.example/d.pdf "pdf") <img src="https://t.example/b.gif">');
    assert.equal(mergeInert(r, inertImages(r)), r, "an unedited note gives the remote text back exactly");
    assert.equal(mergeInert(r, "A middle"), "A middle", "markup the edit removed stays removed");
  });

  test("SRC-08 Planner notes two-way through the task details: read inert, written with the details' ETag (a 412 reads it again once), remote edits seen, own notes kept on the first read, new tasks get theirs", async () => {
    const NOTE = 'Agenda ![p](https://track.example/p3.gif) and <img src="https://track.example/q3.gif">';
    api.planner.push({ id: "P3", title: "Board prep", percentComplete: 0, planId: "PL1", createdDateTime: "2026-11-16T07:00:00Z", "@odata.etag": 'W/"p3"', hasDescription: true });
    api.details.P3 = { description: NOTE, etag: 'W/"d3"' };
    api.planner.push({ id: "P4", title: "Old link", percentComplete: 0, planId: "PL1", createdDateTime: "2026-11-16T07:00:00Z", "@odata.etag": 'W/"p4"', hasDescription: false });
    api.details.P4 = { description: "", etag: 'W/"d4"' };
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "plan3", type: "planner", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true, planId: "PL1", projectName: "Plan three" }] } });
    const run = async (min) => { now = new Date(2026, 10, 17, 9, min); return (await h.api("POST", "/v1/integrations/sources/sync", { body: { ids: ["plan3"] } })).json.results[0]; };
    const P = id => tasks().then(l => l.find(t => t.ext && t.ext.system === "planner" && t.ext.id === id));
    const dPatches = id => api.calls.filter(c => c.method === "PATCH" && c.path === `/graph/planner/tasks/${id}/details`);
    const r0 = await run(0); assert.equal(r0.error, null, JSON.stringify(r0));
    assert.equal((await P("P3")).notes, inertImages(NOTE), "the description is read, its images inert");
    await run(5);
    assert.equal(dPatches("P3").length, 0, "an unchanged note is never written");
    // an edit here: written to the details with their ETag; someone changed them meanwhile (412): read again once, then written
    now = new Date(2026, 10, 17, 9, 6); await h.api("PATCH", `/v1/tasks/${(await P("P3")).id}`, { body: { notes: (await P("P3")).notes + "\nAsk Bo." } });
    api.race.P3 = 1;
    const r1 = await run(10); assert.equal(r1.error, null, JSON.stringify(r1));
    assert.equal(dPatches("P3").length, 2, "one 412, one write after reading the ETag again");
    assert.equal(dPatches("P3")[0].headers["if-match"], 'W/"d3"');
    assert.equal(api.details.P3.description, NOTE + "\nAsk Bo.", "the remote's own image markup is kept where the edit did not touch it");
    await run(15); await run(20);
    assert.equal(dPatches("P3").length, 2, "no rewrite loop");
    // an edit in Planner (no change time on a Planner task: the note is part of its signature) reaches Trellis
    api.details.P3.description = "Rewritten in Planner"; api.details.P3.etag = 'W/"d3x"';
    await run(25);
    assert.equal((await P("P3")).notes, "Rewritten in Planner");
    // a conflict that persists (412 after reading the ETag again): reported, and tried only twice
    now = new Date(2026, 10, 17, 9, 26); await h.api("PATCH", `/v1/tasks/${(await P("P3")).id}`, { body: { notes: "Mine again" } });
    api.race.P3 = 2; const before = dPatches("P3").length;
    const r2 = await run(30);
    assert.match(String(r2.error), /tool_error/); assert.equal(dPatches("P3").length, before + 2);
    api.race.P3 = 0; await run(35);
    assert.equal(api.details.P3.description, "Mine again", "written on the next sync");
    // a task linked before notes were read, with notes of its own: the first read keeps them
    const ns = require("node:crypto").createHash("sha256").update(require("./helpers").TOKEN_A).digest("hex");
    const id4 = (await P("P4")).id;
    await h.app.service.mutate(ns, (s, n) => { require("../src/trellis").patchTask(s, id4, { notes: "My own" }, n); const t = s.tasks[id4]; const ref = Object.assign({}, t.ext.ref); delete ref.nt; t.ext = Object.assign({}, t.ext, { ref, sig: String(t.ext.sig).replace(/^n:/, ""), syncedAt: (t.updatedAt || 0) + 1 }); return {}; }); // a link from before notes were signed (no "n:" signature; older builds: no ref.nt)
    api.details.P4.description = "Theirs"; api.planner.find(t => t.id === "P4").hasDescription = true;
    await run(40);
    assert.equal((await P("P4")).notes, "My own", "not overwritten by the first read");
    assert.equal(api.details.P4.description, "Theirs", "nor written over there without an edit here");
    // a new task in the source's project is created in Planner with its notes in the details
    const proj = (await h.api("GET", "/v1/projects")).json.projects.find(p => p.name === "Plan three");
    now = new Date(2026, 10, 17, 9, 41); assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "Brand new", props: { notes: "Bring slides", projectId: proj.id, status: "next" } } })).status, 201);
    const r3 = await run(45); assert.equal(r3.createdRemote, 1, JSON.stringify(r3));
    const made = api.planner.find(t => t.title === "Brand new");
    assert.equal(api.details[made.id].description, "Bring slides");
    const n = dPatches(made.id).length; await run(50);
    assert.equal(dPatches(made.id).length, n, "quiet afterwards");
  });
});
