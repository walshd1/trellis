"use strict";
/* node test/integrations-extra.test.js — pure part of js/integrations/sources.js (GX). Test ids GX-Uxx.
   Two-way calendar sync runs against a fake Google Calendar connector built from the connector's tool schemas
   (test/fixtures/gcal-harness.js) and against a local fake Microsoft Graph; Dropbox / OneDrive file sync, OAuth PKCE,
   GitHub / GitLab issues and Microsoft To Do run against local fake HTTP servers. No real network. */
const assert = require("node:assert");
const http = require("node:http");
const GX = require("../js/integrations/sources.js");
const TS = require("../js/sync/sync.js");
const createFakeGcal = require("./fixtures/gcal-harness.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);

/** Local fake HTTP API: handler(req, body, url) → {status, json?, text?, headers?}. */
function fakeServer(handler) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = Buffer.alloc(0); req.on("data", c => (body = Buffer.concat([body, c]))); req.on("end", () => {
      const url = new URL(req.url, "http://x"); calls.push({ method: req.method, path: url.pathname, search: url.search, headers: req.headers, body: body.toString("utf8") });
      let r; try { r = handler(req, body.toString("utf8"), url) || { status: 404, json: { error: "not found" } }; } catch (e) { r = { status: 500, json: { error: String(e) } }; }
      res.writeHead(r.status || 200, Object.assign({ "Content-Type": r.text !== undefined ? "application/octet-stream" : "application/json" }, r.headers || {}));
      res.end(r.text !== undefined ? r.text : r.json === undefined ? "" : JSON.stringify(r.json));
    });
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok({ base: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise(c => server.close(c)) })));
}

/* ---------- a tiny in-memory "app" for the calendar runner ---------- */
function makeApp(tasks, projects) {
  const S = { tasks: Object.fromEntries(tasks.map(t => [t.id, Object.assign({ notes: "", status: "next", updatedAt: 1000 }, t)])), projects };
  let clock = 2000; let nid = 0;
  const apply = {
    get: id => S.tasks[id],
    patch: (id, p) => { Object.assign(S.tasks[id], p, { updatedAt: ++clock }); },
    setMap: (id, m) => { if (m) S.tasks[id].gxCal = m; else delete S.tasks[id].gxCal; },
    create: f => { const t = Object.assign({ id: "new" + (++nid), notes: "", status: "next", updatedAt: ++clock }, f); S.tasks[t.id] = t; return t; },
  };
  return { S, apply, list: () => Object.values(S.tasks), edit: (id, p) => Object.assign(S.tasks[id], p, { updatedAt: Date.now() + 3600e3 }) };
}
const NOW = new Date(2026, 10, 16, 10, 0);

test("GX-U01 Google Calendar connector (fake from the tool schemas): opted-in project tasks become events, both directions update, newest wins, deletes carry over", async () => {
  const g = createFakeGcal({ now: Date.parse("2026-11-16T10:00:00Z") });
  const projects = { work: { id: "work", name: "Work", gxCalSync: true }, home: { id: "home", name: "Home" } };
  const app = makeApp([
    { id: "t1", title: "Write report", projectId: "work", start: "2026-11-17T10:00", estimate: 90 },
    { id: "t2", title: "Pay invoice", projectId: "work", due: "2026-11-18" },
    { id: "t3", title: "Mow lawn", projectId: "home", due: "2026-11-18" },
    { id: "t4", title: "Inbox thing", due: "2026-11-19T15:00" },
    { id: "t5", title: "Undated", projectId: "work" },
  ], projects);
  const run = cfg => GX.cal.run({ adapter: GX.cal.gcalAdapter({ mcp: g.mcp }), tasks: app.list(), projects, cfg: Object.assign({ on: true }, cfg), now: NOW, apply: app.apply });
  let r = await run({});
  assert.strictEqual(r.created, 2, "only the opted-in project's dated tasks");
  assert.strictEqual(r.errors.length, 0, JSON.stringify(r.errors));
  const ev1 = g.events.get(app.S.tasks.t1.gxCal.id);
  assert.strictEqual(ev1.summary, "Write report"); assert.strictEqual(ev1.startTime, "2026-11-17T10:00:00"); assert.strictEqual(ev1.endTime, "2026-11-17T11:30:00");
  assert.strictEqual(ev1.notificationLevel, "NONE"); assert.match(ev1.description, /trellis:task\/t1/);
  const ev2 = g.events.get(app.S.tasks.t2.gxCal.id);
  assert.strictEqual(ev2.allDay, true); assert.strictEqual(ev2.startTime, "2026-11-18T00:00:00"); assert.strictEqual(ev2.endTime, "2026-11-19T00:00:00");
  assert.ok(g.calls.filter(c => c.tool === "create_event").every(c => c.server === "Google Calendar"));
  // idempotent
  r = await run({});
  assert.deepStrictEqual([r.created, r.updatedRemote, r.updatedLocal, r.deletedRemote], [0, 0, 0, 0]);
  // calendar → Trellis: move and rename the event
  g.edit(ev1.id, { summary: "Write the report", startTime: "2026-11-17T14:00:00", endTime: "2026-11-17T15:00:00" });
  r = await run({});
  assert.strictEqual(r.updatedLocal, 1);
  assert.strictEqual(app.S.tasks.t1.title, "Write the report"); assert.strictEqual(app.S.tasks.t1.start, "2026-11-17T14:00"); assert.strictEqual(app.S.tasks.t1.estimate, 60);
  // Trellis → calendar
  app.S.tasks.t2.due = "2026-11-20"; app.S.tasks.t2.updatedAt = Date.now();
  r = await run({});
  assert.strictEqual(r.updatedRemote, 1); assert.strictEqual(g.events.get(ev2.id).startTime, "2026-11-20T00:00:00");
  assert.ok(g.calls.some(c => c.tool === "update_event" && c.args.eventId === ev2.id && c.args.allDay === true));
  // both changed: the calendar edit is newer → calendar wins
  app.S.tasks.t1.title = "Local rename"; app.S.tasks.t1.updatedAt = Date.parse("2026-11-16T09:00:00Z");
  g.edit(ev1.id, { summary: "Calendar rename" });
  r = await run({});
  assert.strictEqual(r.conflicts, 1); assert.strictEqual(app.S.tasks.t1.title, "Calendar rename");
  // both changed: the Trellis edit is newer → Trellis wins
  g.edit(ev1.id, { summary: "Calendar again" });
  app.edit("t1", { title: "Trellis wins" });
  r = await run({});
  assert.strictEqual(r.conflicts, 1); assert.strictEqual(g.events.get(ev1.id).summary, "Trellis wins");
  // completing a task removes its event; deleting an event removes the task's date
  app.S.tasks.t2.status = "done";
  g.remove(ev1.id);
  r = await run({});
  assert.strictEqual(r.deletedRemote, 1); assert.ok(!g.events.has(ev2.id)); assert.strictEqual(app.S.tasks.t2.gxCal, undefined);
  assert.strictEqual(r.unscheduled, 1); assert.strictEqual(app.S.tasks.t1.start, null);
  // tasks without a project opt in with cfg.inbox; a purged task's event is removed; importNew turns new events into tasks
  g.add({ summary: "Dentist", startTime: "2026-11-21T09:00:00", endTime: "2026-11-21T09:45:00", description: "Bring card" });
  const orphan = g.add({ summary: "Ghost", startTime: "2026-11-22T09:00:00", endTime: "2026-11-22T10:00:00", description: "x\n\nTrellis task: trellis:task/gone123" });
  r = await run({ inbox: true, importNew: true, importProjectId: "work" });
  assert.strictEqual(r.created, 1, "t4 (no project)"); assert.ok(g.events.get(app.S.tasks.t4.gxCal.id).startTime === "2026-11-19T15:00:00");
  assert.strictEqual(r.imported, 1); assert.ok(!g.events.has(orphan), "orphan event removed");
  const imp = app.list().find(t => t.title === "Dentist");
  assert.strictEqual(imp.start, "2026-11-21T09:00"); assert.strictEqual(imp.estimate, 45); assert.strictEqual(imp.projectId, "work"); assert.strictEqual(imp.notes, "Bring card");
  assert.match(g.events.get(imp.gxCal.id).description, new RegExp(`trellis:task/${imp.id}`), "imported event marked");
  r = await run({ inbox: true, importNew: true, importProjectId: "work" });
  assert.deepStrictEqual([r.created, r.imported, r.updatedLocal, r.updatedRemote], [0, 0, 0, 0], "stable after import");
  // a connector error stops the run with its code
  const bad = createFakeGcal({ fail: () => ({ code: "needs_reauth", message: "reconnect" }) });
  await assert.rejects(GX.cal.run({ adapter: GX.cal.gcalAdapter({ mcp: bad.mcp }), tasks: app.list(), projects, cfg: { on: true }, now: NOW, apply: app.apply }), e => e.code === "needs_reauth");
  // every call matched the published schemas (the harness throws otherwise)
  assert.ok(g.calls.length > 10);
});

test("GX-U02 Outlook calendar over Microsoft Graph (local fake): create, read back, two-way update, delete", async () => {
  const evs = new Map(); let n = 0;
  const srv = await fakeServer((req, body, url) => {
    if (req.headers.authorization !== "Bearer tok") return { status: 401, json: { error: { message: "bad token" } } };
    if (url.pathname === "/me/calendarView") return { json: { value: [...evs.values()] } };
    if (url.pathname === "/me/events" && req.method === "POST") { const b = JSON.parse(body); const e = Object.assign({ id: "o" + (++n), lastModifiedDateTime: "2026-11-16T10:00:00Z" }, b, { start: { dateTime: b.start.dateTime + ".0000000", timeZone: b.start.timeZone }, end: { dateTime: b.end.dateTime + ".0000000", timeZone: b.end.timeZone } }); evs.set(e.id, e); return { status: 201, json: e }; }
    const m = /^\/me\/events\/(.+)$/.exec(url.pathname);
    if (m && req.method === "PATCH") { const e = evs.get(m[1]); Object.assign(e, JSON.parse(body), { lastModifiedDateTime: "2026-11-16T10:05:00Z" }); return { json: e }; }
    if (m && req.method === "DELETE") { evs.delete(m[1]); return { status: 204 }; }
  });
  try {
    const projects = { p: { id: "p", name: "P", gxCalSync: true } };
    const app = makeApp([{ id: "a", title: "Standup", projectId: "p", start: "2026-11-17T09:00", estimate: 15 }], projects);
    const adapter = GX.cal.graphAdapter({ fetch, auth: GX.makeAuth({ accessToken: "tok" }, { fetch }), base: srv.base, timeZone: "Europe/London" });
    let r = await GX.cal.run({ adapter, tasks: app.list(), projects, cfg: {}, now: NOW, apply: app.apply });
    assert.strictEqual(r.created, 1);
    const post = srv.calls.find(c => c.method === "POST"); const b = JSON.parse(post.body);
    assert.strictEqual(b.subject, "Standup"); assert.strictEqual(b.start.dateTime, "2026-11-17T09:00:00"); assert.strictEqual(b.end.dateTime, "2026-11-17T09:15:00"); assert.strictEqual(b.start.timeZone, "Europe/London"); assert.strictEqual(b.isAllDay, false);
    assert.match(srv.calls.find(c => c.path === "/me/calendarView").headers.prefer, /outlook.timezone="Europe\/London"/);
    const id = app.S.tasks.a.gxCal.id; const e = evs.get(id);
    e.subject = "Daily standup"; e.start.dateTime = "2026-11-17T09:30:00.0000000"; e.end.dateTime = "2026-11-17T09:45:00.0000000"; e.lastModifiedDateTime = "2026-11-16T11:00:00Z";
    r = await GX.cal.run({ adapter, tasks: app.list(), projects, cfg: {}, now: NOW, apply: app.apply });
    assert.strictEqual(r.updatedLocal, 1); assert.strictEqual(app.S.tasks.a.title, "Daily standup"); assert.strictEqual(app.S.tasks.a.start, "2026-11-17T09:30");
    app.S.tasks.a.status = "done";
    r = await GX.cal.run({ adapter, tasks: app.list(), projects, cfg: {}, now: NOW, apply: app.apply });
    assert.strictEqual(r.deletedRemote, 1); assert.strictEqual(evs.size, 0);
  } finally { await srv.close(); }
});

test("GX-U03 Dropbox sync provider transport (API v2 fake): two devices merge through TrellisSync.runFileSync; expired token refreshed once", async () => {
  const files = new Map(); let issued = 0;
  const srv = await fakeServer((req, body, url) => {
    if (url.pathname === "/oauth2/token") { const q = new URLSearchParams(body); if (q.get("grant_type") !== "refresh_token" || q.get("refresh_token") !== "rt" || q.get("client_id") !== "appkey") return { status: 400, json: { error: "invalid_grant" } }; issued++; return { json: { access_token: "fresh" + issued, expires_in: 14400, token_type: "bearer" } }; }
    if (!/^Bearer fresh/.test(req.headers.authorization || "")) return { status: 401, json: { error_summary: "expired_access_token/" } };
    if (url.pathname === "/2/files/list_folder") { const p = JSON.parse(body).path; if (p !== "/Trellis Sync") return { status: 409, json: { error_summary: "path/not_found/" } }; return { json: { entries: [...files.values()].map(f => ({ ".tag": "file", name: f.name, id: f.id, server_modified: f.mod })), has_more: false } }; }
    if (url.pathname === "/2/files/upload") { const a = JSON.parse(req.headers["dropbox-api-arg"]); assert.strictEqual(a.mode, "overwrite"); const name = a.path.split("/").pop(); const id = "id:" + name; files.set(id, { id, name, text: body, mod: "2026-11-16T10:00:00Z" }); return { json: { id, name, path_lower: a.path.toLowerCase() } }; }
    if (url.pathname === "/2/files/download") { const a = JSON.parse(req.headers["dropbox-api-arg"]); const f = files.get(a.path); return f ? { text: f.text } : { status: 409, json: { error_summary: "path/not_found/" } }; }
    if (url.pathname === "/2/files/delete_v2") { files.delete(JSON.parse(body).path); return { json: {} }; }
  });
  try {
    const auth = () => GX.makeAuth({ accessToken: "stale", refreshToken: "rt", clientId: "appkey", tokenUrl: `${srv.base}/oauth2/token` }, { fetch, provider: "dropbox" });
    const tr = () => GX.DropboxTransport({ fetch, auth: auth(), apiBase: srv.base, contentBase: srv.base });
    const mk = (dev, tasks) => ({ format: "trellis-sync", version: 1, deviceId: dev, deviceName: dev, savedAt: 1, tasks, projects: {}, settings: {}, tombstones: {} });
    const t = (id, title, u) => ({ v: 2, id, title, status: "next", createdAt: 1, updatedAt: u, deletedAt: null });
    const a = await TS.runFileSync({ transport: tr(), local: mk("laptop", { x: t("x", "From laptop", 100) }), deviceId: "laptop", now: 1000 });
    assert.strictEqual(Object.keys(a.merged.tasks).length, 1);
    const b = await TS.runFileSync({ transport: tr(), local: mk("phone", { y: t("y", "From phone", 200), x: t("x", "Renamed on phone", 300) }), deviceId: "phone", now: 2000 });
    assert.deepStrictEqual(Object.values(b.merged.tasks).map(z => z.title).sort(), ["From phone", "Renamed on phone"]);
    assert.deepStrictEqual([...files.values()].map(f => f.name).sort(), ["trellis-sync-laptop.json", "trellis-sync-phone.json"]);
    assert.ok(issued >= 1, "token refreshed after 401");
    assert.strictEqual(GX.dbxArg({ path: "/Trellis Sync/é.json" }), '{"path":"/Trellis Sync/\\u00e9.json"}', "Dropbox-API-Arg is ASCII");
    const empty = GX.DropboxTransport({ fetch, auth: GX.makeAuth({ accessToken: "fresh" }, { fetch }), apiBase: srv.base, contentBase: srv.base, folder: "Nope" });
    assert.deepStrictEqual(await empty.list(), [], "missing folder lists as empty");
  } finally { await srv.close(); }
});

test("GX-U04 OneDrive sync provider transport (Graph app folder fake)", async () => {
  const files = new Map(); let n = 0; const dlCalls = []; let contentCalls = 0;
  const srv = await fakeServer((req, body, url) => {
    const p = decodeURIComponent(url.pathname);
    // Pre-authenticated download URL (Graph @microsoft.graph.downloadUrl): no Authorization header expected (w6d).
    let dm = /^\/dl\/([^/]+)$/.exec(p);
    if (dm) { dlCalls.push(req.headers.authorization || ""); return url.searchParams.get("tempauth") === "ok" ? { text: files.get(dm[1]).text } : { status: 401, json: {} }; }
    if (req.headers.authorization !== "Bearer od") return { status: 401, json: { error: { message: "InvalidAuthenticationToken" } } };
    if (p === "/me/drive/special/approot:/Trellis Sync:/children") return files.size ? { json: { value: [...files.values()].map(f => ({ id: f.id, name: f.name, lastModifiedDateTime: f.mod, file: {} })) } } : { status: 404, json: { error: { code: "itemNotFound" } } };
    let m = /^\/me\/drive\/special\/approot:\/Trellis Sync\/(.+):\/content$/.exec(p);
    if (m && req.method === "PUT") { const ex = [...files.values()].find(f => f.name === m[1]); const id = ex ? ex.id : "od" + (++n); files.set(id, { id, name: m[1], text: body, mod: "2026-11-16T10:00:00Z" }); return { status: ex ? 200 : 201, json: { id, name: m[1] } }; }
    // Real Graph: GET /content answers 302 to the download URL (the browser path Microsoft recommends avoiding).
    m = /^\/me\/drive\/items\/([^/]+)\/content$/.exec(p); if (m) { contentCalls++; return { status: 302, headers: { Location: `http://${req.headers.host}/dl/${m[1]}?tempauth=ok` }, text: "" }; }
    m = /^\/me\/drive\/items\/([^/]+)$/.exec(p); if (m && req.method === "DELETE") { files.delete(m[1]); return { status: 204 }; }
    if (m && req.method === "GET") return files.has(m[1]) ? { json: { id: m[1], name: files.get(m[1]).name, "@microsoft.graph.downloadUrl": `http://${req.headers.host}/dl/${m[1]}?tempauth=ok` } } : { status: 404, json: { error: { code: "itemNotFound" } } };
  });
  try {
    const tr = GX.OneDriveTransport({ fetch, auth: GX.makeAuth({ accessToken: "od" }, { fetch }), base: srv.base });
    assert.deepStrictEqual(await tr.list(), []);
    const id = await tr.write("trellis-sync-dev1.json", '{"a":1}');
    assert.strictEqual((await tr.list())[0].name, "trellis-sync-dev1.json");
    assert.strictEqual(await tr.read(id), '{"a":1}');
    assert.deepStrictEqual([dlCalls, contentCalls], [[""], 0], "read uses @microsoft.graph.downloadUrl without the Authorization header, not the 302 /content path");
    const r = await TS.runFileSync({ transport: tr, local: { format: "trellis-sync", version: 1, deviceId: "dev2", savedAt: 1, tasks: {}, projects: {}, settings: {}, tombstones: {} }, deviceId: "dev2", now: 5 });
    assert.deepStrictEqual(r.skipped, ["trellis-sync-dev1.json"], "unreadable file skipped, not fatal");
    assert.strictEqual(files.size, 2);
    await tr.remove(id); assert.strictEqual(files.size, 1);
    const bad = GX.OneDriveTransport({ fetch, auth: GX.makeAuth({ accessToken: "nope" }, { fetch }), base: srv.base });
    await assert.rejects(bad.list(), e => e.code === "needs_reauth");
  } finally { await srv.close(); }
});

test("GX-U05 OAuth PKCE: S256 challenge, authorize URLs for Dropbox and Microsoft, code exchange", async () => {
  const p = await GX.pkcePair();
  assert.match(p.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  const expect = require("node:crypto").createHash("sha256").update(p.verifier).digest("base64url");
  assert.strictEqual(p.challenge, expect);
  const d = new URL(GX.authUrl("dropbox", { clientId: "k", redirectUri: "http://localhost:8080/", challenge: p.challenge, state: p.state }));
  assert.strictEqual(d.origin + d.pathname, "https://www.dropbox.com/oauth2/authorize");
  assert.strictEqual(d.searchParams.get("code_challenge_method"), "S256"); assert.strictEqual(d.searchParams.get("token_access_type"), "offline"); assert.strictEqual(d.searchParams.get("response_type"), "code");
  const m = new URL(GX.authUrl("microsoft", { clientId: "c", redirectUri: "https://app/", challenge: "x", state: "s", tenant: "consumers" }));
  assert.strictEqual(m.pathname, "/consumers/oauth2/v2.0/authorize"); assert.match(m.searchParams.get("scope"), /Files\.ReadWrite\.AppFolder/); assert.match(m.searchParams.get("scope"), /Tasks\.ReadWrite/);
  const srv = await fakeServer((req, body) => { const q = new URLSearchParams(body); if (q.get("grant_type") === "authorization_code" && q.get("code") === "abc" && q.get("code_verifier") === p.verifier) return { json: { access_token: "AT", refresh_token: "RT", expires_in: 3600 } }; return { status: 400, json: { error: "invalid_grant", error_description: "bad verifier" } }; });
  try {
    const tok = await GX.exchangeCode(fetch, "dropbox", { clientId: "k", code: "abc", verifier: p.verifier, redirectUri: "http://localhost:8080/", tokenUrl: srv.base + "/t", now: 1000 });
    assert.deepStrictEqual([tok.accessToken, tok.refreshToken, tok.expiresAt], ["AT", "RT", 1000 + 3600e3]);
    await assert.rejects(GX.exchangeCode(fetch, "dropbox", { clientId: "k", code: "zzz", verifier: "v", redirectUri: "x", tokenUrl: srv.base + "/t" }), e => /bad verifier|invalid_grant/.test(e.message));
  } finally { await srv.close(); }
});

test("GX-U06 GitHub / GitLab / Microsoft To Do sources from the apps (direct fetch, local fake) + planSource rules", async () => {
  const srv = await fakeServer((req, body, url) => {
    if (url.pathname === "/issues") return { json: [{ number: 1, title: "Bug A", state: "open", html_url: "https://gh/x/1", updated_at: "2026-11-15T10:00:00Z", repository: { full_name: "o/r" }, labels: [{ name: "P1" }] }, { number: 2, title: "PR", pull_request: {}, state: "open", repository: { full_name: "o/r" } }] };
    if (url.pathname === "/api/v4/issues") { assert.strictEqual(req.headers["private-token"], "glt"); return { json: [{ iid: 4, project_id: 9, title: "GL issue", state: "opened", updated_at: "2026-11-14T10:00:00Z", references: { full: "g/p#4" }, web_url: "https://gl/4" }] }; }
    if (url.pathname === "/me/todo/lists") return { json: { value: [{ id: "L", displayName: "Tasks" }], "@odata.nextLink": null } };
    if (url.pathname === "/me/todo/lists/L/tasks") return { json: { value: [{ id: "t", title: "Todo item", status: "notStarted", importance: "high", lastModifiedDateTime: "2026-11-15T00:00:00Z" }] } };
  });
  try {
    const gh = await GX.SOURCES.github.fetch({ baseUrl: srv.base, token: "ght" }, { fetch });
    assert.deepStrictEqual(gh.map(i => i.key), ["o/r#1"], "pull requests skipped");
    assert.strictEqual(srv.calls[0].headers.authorization, "Bearer ght"); assert.match(srv.calls[0].search, /filter=assigned/);
    const gl = await GX.SOURCES.gitlab.fetch({ baseUrl: srv.base, token: "glt" }, { fetch });
    assert.strictEqual(gl[0].key, "g/p#4"); assert.match(srv.calls.find(c => c.path === "/api/v4/issues").search, /scope=assigned_to_me/);
    const todo = await GX.SOURCES.mstodo.fetch({ baseUrl: srv.base, token: "ms" }, { fetch });
    assert.strictEqual(todo[0].priority, 3);
  } finally { await srv.close(); }
  // plan rules
  const it = { key: "o/r#1", title: "Bug A (o/r#1)", state: "open", updatedAt: 1000, labels: ["P1"], url: "u" };
  let plan = GX.planSource([it], [], { system: "github", now: 2000 });
  assert.strictEqual(plan.ops[0].type, "create"); assert.deepStrictEqual(plan.ops[0].fields.tags, ["p1"]); assert.strictEqual(plan.ops[0].fields.links[0].url, "u");
  const task = { id: "t", title: it.title, status: "next", updatedAt: 2000, ext: Object.assign({}, plan.ops[0].ext) };
  assert.strictEqual(GX.planSource([it], [task], { system: "github", now: 3000 }).unchanged, 1);
  plan = GX.planSource([Object.assign({}, it, { state: "closed", updatedAt: 5000 })], [task], { system: "github", now: 6000 });
  assert.deepStrictEqual(plan.ops.map(o => o.type), ["complete"], "closed remotely → complete");
  const doneTask = Object.assign({}, task, { status: "done", updatedAt: 4000 });
  assert.deepStrictEqual(GX.planSource([it], [doneTask], { system: "github", now: 6000 }).ops.map(o => o.type), [], "completed here, write-back off: nothing");
  assert.deepStrictEqual(GX.planSource([it], [doneTask], { system: "github", now: 6000, writeBack: true }).ops.map(o => o.type), ["close-remote"]);
  const renamed = Object.assign({}, it, { title: "Bug A renamed (o/r#1)", updatedAt: 3500 });
  assert.deepStrictEqual(GX.planSource([renamed], [Object.assign({}, task, { title: "Mine", updatedAt: 3000 })], { system: "github" }).ops.map(o => o.type + ":" + (o.patch && o.patch.title)), ["update:Bug A renamed (o/r#1)"], "remote newer wins");
  assert.strictEqual(GX.planSource([renamed], [Object.assign({}, task, { title: "Mine", updatedAt: 9000 })], { system: "github" }).conflicts, 1);
  assert.deepStrictEqual(GX.planSource([renamed], [Object.assign({}, task, { title: "Mine", updatedAt: 9000 })], { system: "github" }).ops.filter(o => o.patch && o.patch.title).length, 0, "local newer wins");
});

test("GX-U07 external calendars: category split (≤ 8), colours (pick > feed > auto), Show in Areas", () => {
  const evs = ["Work", "Family", "Work", "Gym"].map((c, i) => ({ title: "e" + i, categories: [c], catColor: c === "Gym" ? "#00ff00" : null }));
  assert.deepStrictEqual(GX.feeds.calendarsOf(evs).map(c => c.name), ["Work", "Family", "Gym"]);
  assert.deepStrictEqual(GX.feeds.calendarsOf(Array.from({ length: 9 }, (_, i) => ({ categories: ["c" + i] }))), [], "more than eight: stays one calendar");
  assert.strictEqual(GX.feeds.keyOf("f", evs[0], true), "f::Work"); assert.strictEqual(GX.feeds.keyOf("f", evs[0], false), "f");
  assert.strictEqual(GX.feeds.colorOf({}, "f", evs[3], true), "#00ff00", "feed's category colour");
  assert.strictEqual(GX.feeds.colorOf({ f: { cats: { Gym: { color: "#123456" } } } }, "f", evs[3], true), "#123456", "user's pick wins");
  assert.strictEqual(GX.feeds.colorOf({}, "f", { feedColor: "#abcdef" }, false), "#abcdef");
  assert.strictEqual(GX.feeds.colorOf({ f: { color: "#111111" } }, "f", { feedColor: "#abcdef" }, false), "#111111");
  assert.strictEqual(GX.feeds.colorOf({}, "f", {}, false), GX.feeds.colorOf({}, "f", {}, false), "stable auto colour");
  assert.ok(GX.feeds.PALETTE.includes(GX.feeds.colorOf({}, "zzz", {}, false)));
  assert.strictEqual(GX.feeds.inAreas([], ["a"], ["a"], []), true, "no areas = all areas");
  assert.strictEqual(GX.feeds.inAreas(["a"], ["a", "b"], ["b"], []), false);
  assert.strictEqual(GX.feeds.inAreas(["a"], ["a", "b"], ["a"], []), true);
  assert.strictEqual(GX.feeds.inAreas(["a"], ["a"], [], ["a"]), false, "excluded area");
  assert.strictEqual(GX.feeds.inAreas(["gone"], ["a"], ["a"], []), true, "deleted areas ignored → all areas");
});

test("GX-U08 auto-sync retry backoff: 1, 2, 4, 8, then 10 minutes", () => {
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 9].map(GX.backoffMs).map(ms => ms / 60000), [0, 1, 2, 4, 8, 10, 10]);
  assert.strictEqual(GX.wall("2026-11-17T09:00:00.0000000"), "2026-11-17T09:00");
  assert.strictEqual(GX.wall({ date: "2026-11-17" }), "2026-11-17");
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { failed++; console.log("FAIL " + name + "\n  " + (e && e.stack || e)); }
  }
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
