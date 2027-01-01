"use strict";
/* Named, scoped MCP secrets in the Authorization header, batches, audit records and the narrow read tools
   (src/mcp.js, src/app.js; state-of-the-art suggestions 4 and 5; server/README.md "MCP connector").

   MK-01  POST /v1/mcp-keys: read only unless asked; scopes, projects and dates checked; listed without the secret;
          API tokens and members can't manage them; revoked with DELETE
   MK-02  Bearer on /mcp: no or a wrong secret is 401 (and counts as a failed sign-in); the legacy connector secret works
          as a bearer too; a named secret is refused in the path form unless made with pathForm: true; expiry is 401
   MK-03  scopes are enforced on the server: tools/list shows what the secret may call; a read-only secret can't capture
          or write (403 tool error); capture-only captures only; a project-limited secret sees and changes only its
          projects and is refused the whole-library tools; for both, capture text is the title as sent (no quick add)
   MK-04  the path form keeps every scope (nothing breaks for existing connectors)
   MK-05  JSON-RPC batches are refused for protocol 2025-06-18 (header, or an initialize inside), kept for older ones
   MK-06  every tools/call writes one audit record: secret name, tool, a digest of the arguments, outcome, size; never
          the argument text
   MK-07  the narrow tools: trellis_list_tasks (view, project, date range, cursor, limit, concise / detailed),
          trellis_get_task, trellis_list_projects; records carry an origin; a cursor bound to other filters is refused
   MK-08  Origin check and the encrypted-library refusal hold on the bearer form too
   MK-09  changes to one record: trellis_add_task (fields, a checklist, a section, quick add), trellis_update_task (with
          expectedVersion), trellis_delete_task (to Trash, restorable), trellis_add_project and trellis_update_project
          (sections); the field checks of the REST API apply; a created task's origin is mcp
   MK-10  those tools need the write scope, and a project-limited secret is held to its projects: a new task lands in
          one, quick add can't file elsewhere or make a project, no move out, no project tools
   Run: cd server && node --test test/mcp-keys.test.js */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, TOKEN_A } = require("./helpers");

const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } };
const call = (name, args = {}, id = 1) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

describe("named MCP secrets", () => {
  let h;
  const mcp = async (body, { bearer, path: p = "/mcp", headers = {} } = {}) => {
    const r = await fetch(h.base + p, { method: "POST", headers: Object.assign({ "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, bearer ? { Authorization: "Bearer " + bearer } : {}, headers), body: typeof body === "string" ? body : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, json: text ? JSON.parse(text) : null, headers: r.headers };
  };
  const key = async body => { const r = await h.api("POST", "/v1/mcp-keys", { body }); assert.equal(r.status, 201, JSON.stringify(r.json)); return r.json; };
  const audit = () => fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").trim().split("\n").map(l => JSON.parse(l));

  before(async () => {
    h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
    // a library to read: two projects, tasks with dates, one captured, one from a task source
    await h.api("PUT", "/v1/data", { body: { format: "trellis-sync", version: 1, deviceId: "t", tasks: {
      a1: { id: "a1", title: "Alpha one", status: "next", projectId: "pA", due: "2026-03-01", createdAt: 1, updatedAt: 1 },
      a2: { id: "a2", title: "Alpha two", status: "next", projectId: "pA", due: "2026-03-15T09:00", createdAt: 2, updatedAt: 2 },
      a3: { id: "a3", title: "Alpha done", status: "done", projectId: "pA", createdAt: 3, updatedAt: 3 },
      b1: { id: "b1", title: "Beta one", status: "waiting", projectId: "pB", start: "2026-04-01", createdAt: 4, updatedAt: 4, ext: { system: "github", id: "7" } },
      n1: { id: "n1", title: "Loose", status: "inbox", createdAt: 5, updatedAt: 5 },
    }, projects: { pA: { id: "pA", name: "Alpha", createdAt: 1, updatedAt: 1 }, pB: { id: "pB", name: "Beta", createdAt: 2, updatedAt: 2 } }, settings: {}, tombstones: {} } });
  });
  after(() => h.close());

  test("MK-01 creating, listing and revoking named secrets", async () => {
    const k = await key({ name: "laptop agent" });
    assert.match(k.token, /^tmcp_/);
    assert.deepEqual(k.scopes, ["read"], "read only by default");
    assert.ok(Math.abs(Date.parse(k.expiresAt) - Date.now() - 90 * 864e5) < 60000, "90 days unless asked otherwise (AW-10)");
    assert.ok(k.url.endsWith("/mcp"));
    assert.equal(k.pathUrl, undefined);
    for (const bad of [{}, { name: "x", scopes: [] }, { name: "x", scopes: ["admin"] }, { name: "x", projects: ["bad id!"] }, { name: "x", expiresAt: "2001-01-01" }, { name: "x", expiresAt: "not a date" }, { name: "x", expiresInDays: 0 }]) {
      assert.equal((await h.api("POST", "/v1/mcp-keys", { body: bad })).status, 400, JSON.stringify(bad));
    }
    const list = await h.api("GET", "/v1/mcp-keys");
    assert.equal(list.status, 200);
    const mine = list.json.keys.find(x => x.id === k.id);
    assert.equal(mine.name, "laptop agent");
    assert.ok(!JSON.stringify(list.json).includes(k.token), "the secret is shown once only");
    // an API token can't manage MCP secrets
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "r", scopes: ["read", "write"] } });
    assert.equal((await h.api("POST", "/v1/mcp-keys", { token: api.json.token, body: { name: "y" } })).status, 403);
    assert.equal((await h.api("DELETE", "/v1/mcp-keys/" + k.id)).status, 200);
    assert.equal((await h.api("DELETE", "/v1/mcp-keys/" + k.id)).status, 404);
    assert.equal((await mcp(INIT, { bearer: k.token })).status, 401, "a revoked secret no longer works");
  });

  test("MK-02 the bearer form: 401 without a valid secret; legacy secret as bearer; path form only when asked; expiry", async () => {
    const none = await mcp(INIT);
    assert.equal(none.status, 401);
    assert.match(none.headers.get("www-authenticate"), /^Bearer realm="trellis-mcp"/);
    assert.equal((await mcp(INIT, { bearer: "tmcp_" + "x".repeat(40) })).status, 401);
    assert.equal((await mcp(INIT, { bearer: TOKEN_A })).status, 401, "the library token is not an MCP secret");
    const legacy = (await h.api("POST", "/v1/mcp-url")).json.mcp.path.split("/").pop();
    assert.equal((await mcp(INIT, { bearer: legacy })).status, 200, "the connector URL's secret also works as a bearer");
    const k = await key({ name: "header only" });
    assert.equal((await mcp(INIT, { bearer: k.token })).status, 200);
    assert.equal((await mcp(INIT, { path: "/mcp/" + k.token })).status, 404, "not in the path unless made with pathForm");
    const kp = await key({ name: "path ok", pathForm: true });
    assert.ok(kp.pathUrl.endsWith("/mcp/" + kp.token));
    assert.equal((await mcp(INIT, { path: "/mcp/" + kp.token })).status, 200);
    const soon = await key({ name: "short", expiresInDays: 1, pathForm: true });
    const ns = require("node:crypto").createHash("sha256").update(TOKEN_A).digest("hex");
    await h.app.store.updateSecret(ns, "mcpkey", soon.id, { expiresAt: new Date(Date.now() - 1000).toISOString() }); // a day later
    const r = await mcp(INIT, { bearer: soon.token });
    assert.equal(r.status, 401); assert.match(r.json.error.message, /expired/);
    assert.equal((await mcp(INIT, { path: "/mcp/" + soon.token })).status, 404, "expired in the path form too");
  });

  test("MK-03 scopes and project limits are enforced on the server", async () => {
    const ro = await key({ name: "reader" });
    const tools = (await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { bearer: ro.token })).json.result.tools.map(t => t.name);
    assert.ok(tools.includes("trellis_list_tasks") && tools.includes("trellis_get_data"));
    assert.ok(!tools.includes("trellis_capture") && !tools.includes("trellis_put_data") && !tools.includes("trellis_complete_task"));
    const cap = await mcp(call("trellis_capture", { text: "nope" }), { bearer: ro.token });
    assert.equal(cap.json.result.isError, true); assert.equal(cap.json.result.structuredContent.status, 403);
    const done = await mcp(call("trellis_complete_task", { id: "a1" }), { bearer: ro.token });
    assert.equal(done.json.result.structuredContent.status, 403);
    assert.equal((await h.api("GET", "/v1/tasks/a1")).json.status, "next", "nothing changed");

    const co = await key({ name: "capture only", scopes: ["capture"] });
    assert.equal((await mcp(call("trellis_capture", { text: "Captured by a capture-only secret" }), { bearer: co.token })).json.result.isError, false);
    assert.equal((await mcp(call("trellis_search", { query: "alpha" }), { bearer: co.token })).json.result.structuredContent.status, 403);

    const pa = await key({ name: "alpha only", scopes: ["read", "write"], projects: ["pA"] });
    const lt = (await mcp(call("trellis_list_tasks", { view: "all" }), { bearer: pa.token })).json.result.structuredContent;
    assert.deepEqual(lt.tasks.map(t => t.id).sort(), ["a1", "a2", "a3"]);
    assert.equal((await mcp(call("trellis_get_task", { id: "b1" }), { bearer: pa.token })).json.result.structuredContent.status, 404);
    assert.equal((await mcp(call("trellis_complete_task", { id: "b1" }), { bearer: pa.token })).json.result.structuredContent.status, 404);
    assert.equal((await mcp(call("trellis_get_data"), { bearer: pa.token })).json.result.structuredContent.status, 403, "the whole library is outside a project limit");
    const s = (await mcp(call("trellis_search", { query: "one" }), { bearer: pa.token })).json.result.structuredContent;
    assert.deepEqual(s.tasks.map(t => t.id).sort(), ["a1", "a3"], "Beta one is outside the limit");
    const lp = (await mcp(call("trellis_list_projects"), { bearer: pa.token })).json.result.structuredContent;
    assert.deepEqual(lp.projects.map(p => p.id), ["pA"]);

    // capture text is not read as quick add for a capture-only or project-limited secret (as for a capture-only API token,
    // REST /v1/capture): "+Beta" can't file the task into a project outside the limit, "+Gamma" can't create a project
    const before = Object.keys((await h.api("GET", "/v1/data")).json.projects).sort();
    for (const [tok, text] of [[pa.token, "Limited into +Beta"], [pa.token, "Limited makes +Gamma"], [co.token, "Capture-only into +Beta"]]) {
      const r = (await mcp(call("trellis_capture", { text }), { bearer: tok })).json.result;
      assert.equal(r.isError, false, text);
      assert.equal(r.structuredContent.task.title, text, "the text is the title as sent");
      assert.equal((await h.api("GET", "/v1/tasks/" + r.structuredContent.task.id)).json.projectId ?? null, null, text);
    }
    assert.deepEqual(Object.keys((await h.api("GET", "/v1/data")).json.projects).sort(), before, "no project created");
  });

  test("MK-04 the path form keeps every scope", async () => {
    const p = (await h.api("POST", "/v1/mcp-url")).json.mcp.path;
    const tools = (await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { path: p })).json.result.tools;
    assert.equal(tools.length, 19);
    const cap = await mcp(call("trellis_capture", { text: "Path form capture" }), { path: p });
    assert.equal(cap.json.result.isError, false);
    assert.equal(cap.json.result.structuredContent.task.origin, "capture");
  });

  test("MK-05 batches are refused from protocol 2025-06-18", async () => {
    const k = await key({ name: "batcher" });
    const batch = [{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: 2, method: "ping" }];
    const refused = await mcp(batch, { bearer: k.token, headers: { "MCP-Protocol-Version": "2025-06-18" } });
    assert.equal(refused.status, 400); assert.match(refused.json.error.message, /batches/);
    assert.equal((await mcp([INIT, { jsonrpc: "2.0", id: 2, method: "ping" }], { bearer: k.token })).status, 400, "an initialize for 2025-06-18 inside a batch");
    const old = await mcp(batch, { bearer: k.token, headers: { "MCP-Protocol-Version": "2025-03-26" } });
    assert.equal(old.status, 200); assert.equal(old.json.length, 2);
    const plain = await mcp(batch, { bearer: k.token });
    assert.equal(plain.status, 200, "no version named: the 2025-03-26 default keeps batches");
  });

  test("MK-06 one audit record per call, with a digest and never the arguments", async () => {
    const k = await key({ name: "audited", scopes: ["read"] });
    const secretText = "a very private search phrase zebraquokka"; // letters outside hex, so no digest or id can contain them
    await mcp(call("trellis_search", { query: secretText }), { bearer: k.token });
    await mcp(call("trellis_capture", { text: secretText }), { bearer: k.token });
    const lines = audit().filter(l => l.event === "mcp.call" && l.key === "audited");
    assert.equal(lines.length, 2);
    assert.equal(lines[0].tool, "trellis_search"); assert.equal(lines[0].outcome, "ok"); assert.match(lines[0].args, /^[a-f0-9]{64}$/); assert.ok(lines[0].size > 0);
    assert.equal(lines[0].keyId, k.id); assert.equal(lines[0].form, "bearer");
    assert.equal(lines[1].tool, "trellis_capture"); assert.equal(lines[1].outcome, "denied"); assert.equal(lines[1].result, "fail");
    const raw = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    assert.ok(!raw.includes("zebraquokka") && !raw.includes(k.token), "no argument text and no secret in the audit log");
  });

  test("MK-07 narrow tools: views, projects, date ranges, cursors, formats, origin", async () => {
    const k = await key({ name: "lists" });
    const lt = async args => (await mcp(call("trellis_list_tasks", args), { bearer: k.token })).json.result;
    const open = (await lt({})).structuredContent;
    assert.ok(open.tasks.every(t => t.status !== "done"));
    assert.deepEqual(Object.keys(open.tasks[0]).sort(), ["completedAt", "contexts", "due", "id", "origin", "priority", "projectId", "start", "status", "tags", "title"], "concise by default");
    assert.deepEqual((await lt({ view: "done" })).structuredContent.tasks.map(t => t.id), ["a3"]);
    assert.deepEqual((await lt({ projectId: "pB" })).structuredContent.tasks.map(t => t.id), ["b1"]);
    assert.deepEqual((await lt({ from: "2026-03-10", to: "2026-03-31" })).structuredContent.tasks.map(t => t.id), ["a2"]);
    assert.deepEqual((await lt({ dateField: "start", from: "2026-04-01", to: "2026-04-01" })).structuredContent.tasks.map(t => t.id), ["b1"]);
    assert.equal((await lt({ from: "March" })).structuredContent.status, 400);
    // paging
    const p1 = (await lt({ view: "all", limit: 2 })).structuredContent;
    assert.equal(p1.tasks.length, 2); assert.ok(p1.nextCursor); assert.ok(p1.total >= 5);
    const p2 = (await lt({ view: "all", limit: 2, cursor: p1.nextCursor })).structuredContent;
    assert.notDeepEqual(p2.tasks.map(t => t.id), p1.tasks.map(t => t.id));
    const wrong = (await lt({ view: "done", limit: 2, cursor: p1.nextCursor })).structuredContent;
    assert.equal(wrong.status, 400, "a cursor from other filters is refused");
    // detailed, get one, origin
    const det = (await lt({ projectId: "pB", format: "detailed" })).structuredContent.tasks[0];
    assert.equal(det.origin, "source:github"); assert.equal(det.ext.system, "github");
    const one = (await mcp(call("trellis_get_task", { id: "b1" }), { bearer: k.token })).json.result.structuredContent;
    assert.equal(one.task.title, "Beta one"); assert.match(one.version, /^"[a-f0-9]{32}"$/); assert.equal(one.origin, "source:github");
    assert.equal((await mcp(call("trellis_get_task", { id: "zz" }), { bearer: k.token })).json.result.structuredContent.status, 404);
    const projects = (await mcp(call("trellis_list_projects", { limit: 1 }), { bearer: k.token })).json.result.structuredContent;
    assert.equal(projects.projects.length, 1); assert.ok(projects.nextCursor); assert.equal(projects.projects[0].openTasks, 2);
    // every tool's structuredContent has the declared outputSchema's top-level type, and the text mirrors it
    const r = await lt({});
    assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent);
  });

  test("MK-08 Origin check and the encrypted-library refusal on the bearer form", async () => {
    const k = await key({ name: "origin" });
    assert.equal((await mcp(INIT, { bearer: k.token, headers: { Origin: "https://evil.example" } })).status, 403);
    assert.equal((await mcp(INIT, { bearer: k.token, headers: { Origin: "https://claude.ai" } })).status, 200);
    assert.equal((await fetch(h.base + "/mcp", { headers: { Authorization: "Bearer " + k.token } })).status, 405);
    // an encrypted library: the tools refuse (409, encrypted)
    const h2 = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    try {
      await h2.api("PUT", "/v1/data", { body: { format: "trellis-sync-enc", v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdHNhbHRzYWx0c2FsdA==", iv: "aXZpdml2aXZpdml2", data: "QUJDRA==" } });
      const k2 = (await h2.api("POST", "/v1/mcp-keys", { body: { name: "enc" } })).json;
      const r = await fetch(h2.base + "/mcp", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + k2.token }, body: JSON.stringify(call("trellis_list_tasks")) });
      const j = await r.json();
      assert.equal(j.result.isError, true); assert.equal(j.result.structuredContent.status, 409);
    } finally { await h2.close(); }
  });

  test("MK-09 structured changes to one task or project", async () => {
    const k = await key({ name: "writer", scopes: ["read", "write"] });
    const run = async (name, args) => (await mcp(call(name, args), { bearer: k.token })).json.result;
    // a project with sections, then a task in one of them with a checklist
    const pr = (await run("trellis_add_project", { name: "Launch", notes: "Spring", due: "2026-05-01", sections: ["Plan", " Build "] })).structuredContent;
    assert.equal(pr.ok, true); assert.deepEqual(pr.project.sections.map(x => x.name), ["Plan", "Build"]); assert.equal(pr.project.due, "2026-05-01");
    const sec = pr.project.sections[1].id;
    const made = await run("trellis_add_task", { title: "Write the page", notes: "Draft first", projectId: pr.project.id, sectionId: sec, due: "2026-04-20", tags: ["#Web"], contexts: ["@desk"], priority: 3, checklist: ["Outline", "Review"] });
    assert.equal(made.isError, false, JSON.stringify(made.structuredContent));
    const t = made.structuredContent.task;
    assert.equal(t.title, "Write the page"); assert.equal(t.projectId, pr.project.id); assert.equal(t.sectionId, sec); assert.equal(t.due, "2026-04-20");
    assert.deepEqual(t.tags, ["web"]); assert.deepEqual(t.contexts, ["desk"]); assert.equal(t.priority, 3); assert.equal(t.origin, "mcp");
    assert.deepEqual(t.steps.map(x => [x.text, x.done]), [["Outline", false], ["Review", false]]); assert.ok(t.steps.every(x => typeof x.id === "string" && x.id));
    assert.match(made.structuredContent.version, /^"[a-f0-9]{32}"$/);
    // quick add; a section that is not the project's; bad values
    assert.equal((await run("trellis_add_task", { input: "Ring the printer +Launch" })).structuredContent.task.projectId, pr.project.id);
    for (const bad of [{}, { title: "  " }, { title: "x", sectionId: sec }, { title: "x", projectId: "pA", sectionId: sec }, { title: "x", projectId: "nope" }, { title: "x", due: "someday soon" }, { title: "x", checklist: ["ok", ""] }, { title: "x", checklist: "one" }, { title: "x", checklist: Array(201).fill("s") }, { input: "y".repeat(2001) }]) {
      const r = await run("trellis_add_task", bad);
      assert.equal(r.isError, true, JSON.stringify(bad).slice(0, 80)); assert.equal(r.structuredContent.status, 400);
    }
    assert.equal((await mcp(call("trellis_add_task", { title: "x", unknown: 1 }), { bearer: k.token })).json.result.structuredContent.task.unknown, undefined, "a key the tool does not name is not stored");
    // update: fields, a stale version is refused and changes nothing, a move clears the section
    const up = (await run("trellis_update_task", { id: t.id, fields: { title: "Write the landing page", status: "waiting" }, expectedVersion: made.structuredContent.version })).structuredContent;
    assert.equal(up.task.title, "Write the landing page"); assert.equal(up.task.status, "waiting");
    const stale = await run("trellis_update_task", { id: t.id, fields: { title: "Lost" }, expectedVersion: made.structuredContent.version });
    assert.equal(stale.isError, true); assert.equal(stale.structuredContent.status, 412);
    assert.equal((await h.api("GET", "/v1/tasks/" + t.id)).json.title, "Write the landing page");
    assert.equal((await run("trellis_update_task", { id: t.id, fields: { sectionId: "nope" } })).structuredContent.status, 400);
    assert.equal((await run("trellis_update_task", { id: t.id, fields: { priority: 9 } })).structuredContent.status, 400);
    assert.equal((await run("trellis_update_task", { id: t.id })).structuredContent.status, 400);
    assert.equal((await run("trellis_update_task", { id: "nope", fields: {} })).structuredContent.status, 404);
    const moved = (await run("trellis_update_task", { id: t.id, fields: { projectId: "pA" } })).structuredContent.task;
    assert.equal(moved.projectId, "pA"); assert.equal(moved.sectionId, null);
    // delete goes to Trash and comes back
    const del = (await run("trellis_delete_task", { id: t.id })).structuredContent;
    assert.equal(del.ok, true); assert.ok(del.task.deletedAt);
    assert.equal((await h.api("GET", "/v1/tasks/" + t.id)).status, 404);
    assert.equal((await run("trellis_restore_task", { id: t.id })).isError, false);
    assert.equal((await h.api("GET", "/v1/tasks/" + t.id)).json.title, "Write the landing page", "nothing was removed for good");
    // projects: update fields, add sections, bad input
    const pu = (await run("trellis_update_project", { id: pr.project.id, fields: { name: "Launch 2" }, addSections: ["Ship"] })).structuredContent.project;
    assert.equal(pu.name, "Launch 2"); assert.deepEqual(pu.sections.map(x => x.name), ["Plan", "Build", "Ship"]);
    assert.equal(pu.sections[1].id, sec, "existing sections keep their ids");
    const stored = (await h.api("GET", "/v1/projects/" + pr.project.id)).json.sections[2];
    assert.equal(stored.title, "Ship"); assert.equal(stored.name, "Ship");
    const listed = (await run("trellis_list_projects", { query: "Launch 2" })).structuredContent.projects[0];
    assert.deepEqual(listed.sections.map(x => x.name), ["Plan", "Build", "Ship"]);
    for (const [name, bad] of [["trellis_add_project", {}], ["trellis_add_project", { name: "x", sections: [""] }], ["trellis_add_project", { name: "x", sections: Array(51).fill("s") }], ["trellis_add_project", { name: "x", due: "later" }], ["trellis_update_project", { fields: {} }], ["trellis_update_project", { id: pr.project.id, fields: [] }]]) {
      assert.equal((await run(name, bad)).structuredContent.status, 400, name + " " + JSON.stringify(bad).slice(0, 60));
    }
    assert.equal((await run("trellis_update_project", { id: "nope", fields: {} })).structuredContent.status, 404);
  });

  test("MK-10 the change tools need the write scope and keep to a project limit", async () => {
    const CHANGE = ["trellis_add_task", "trellis_update_task", "trellis_delete_task", "trellis_add_project", "trellis_update_project"];
    const names = async tok => (await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { bearer: tok })).json.result.tools.map(t => t.name);
    const ro = await key({ name: "reader2" }), co = await key({ name: "capture2", scopes: ["capture"] });
    for (const k of [ro, co]) {
      assert.ok(!(await names(k.token)).some(n => CHANGE.includes(n)), k.name);
      for (const [n, a] of [["trellis_add_task", { title: "No" }], ["trellis_update_task", { id: "a1", fields: { title: "No" } }], ["trellis_delete_task", { id: "a1" }], ["trellis_add_project", { name: "No" }], ["trellis_update_project", { id: "pA", fields: { name: "No" } }]]) {
        const r = await mcp(call(n, a), { bearer: k.token });
        assert.equal(r.json.result.structuredContent.status, 403, k.name + " " + n);
      }
    }
    assert.equal((await h.api("GET", "/v1/tasks/a1")).json.title, "Alpha one"); assert.equal((await h.api("GET", "/v1/projects/pA")).json.name, "Alpha");
    // limited to project pA
    const pa = await key({ name: "alpha writer", scopes: ["read", "write"], projects: ["pA"] });
    const run = async (name, args) => (await mcp(call(name, args), { bearer: pa.token })).json;
    const list = await names(pa.token);
    assert.ok(["trellis_add_task", "trellis_update_task", "trellis_delete_task"].every(n => list.includes(n)) && !list.includes("trellis_add_project") && !list.includes("trellis_update_project"));
    assert.equal((await run("trellis_add_project", { name: "Mine" })).result.structuredContent.status, 403);
    assert.equal((await run("trellis_update_project", { id: "pA", fields: { name: "Mine" } })).result.structuredContent.status, 403);
    const before = Object.keys((await h.api("GET", "/v1/data")).json.projects).sort();
    assert.equal((await run("trellis_add_task", { title: "Lands in Alpha" })).result.structuredContent.task.projectId, "pA", "no project named: the secret's first project");
    assert.equal((await run("trellis_add_task", { title: "Into Beta", projectId: "pB" })).result.structuredContent.status, 403);
    assert.equal((await run("trellis_add_task", { input: "Quick into +Beta" })).result.structuredContent.status, 403);
    assert.equal((await run("trellis_add_task", { input: "Quick makes +Gamma2" })).result.structuredContent.status, 403);
    assert.deepEqual(Object.keys((await h.api("GET", "/v1/data")).json.projects).sort(), before, "no project created");
    assert.equal((await run("trellis_update_task", { id: "b1", fields: { title: "Reached" } })).result.structuredContent.status, 404);
    assert.equal((await run("trellis_delete_task", { id: "b1" })).result.structuredContent.status, 404);
    assert.equal((await run("trellis_update_task", { id: "a1", fields: { projectId: "pB" } })).result.structuredContent.status, 403);
    assert.equal((await run("trellis_update_task", { id: "a1", fields: { projectId: null } })).result.structuredContent.status, 403);
    assert.equal((await run("trellis_update_task", { id: "a1", fields: { priority: 2 } })).result.structuredContent.task.priority, 2);
    const b1 = (await h.api("GET", "/v1/tasks/b1")).json; assert.equal(b1.title, "Beta one"); assert.equal(b1.deletedAt ?? null, null);
    assert.equal((await h.api("GET", "/v1/tasks/a1")).json.projectId, "pA");
    // every call is in the audit log, the refused ones as denied
    const lines = audit().filter(l => l.event === "mcp.call" && l.key === "alpha writer");
    assert.ok(lines.some(l => l.tool === "trellis_add_project" && l.outcome === "denied") && lines.some(l => l.tool === "trellis_add_task" && l.outcome === "ok"));
  });
});
