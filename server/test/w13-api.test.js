"use strict";
/* Round 10 clean-room build, wave D, N7: REST API safe concurrent writes and lifecycle endpoints (W13A-xx).
   Per-task versions, list ETag / If-None-Match, If-Match on complete and archive, reopen, restore, people,
   area / section find-or-create, capability flags, and the MCP mappings. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, snap, task, TOKEN_A } = require("./helpers");

const FIXED = new Date(2026, 10, 17, 10, 0, 0);
const clock = () => new Date(FIXED);

describe("W13A N7 task versions and lifecycle", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }, { clock }); });
  after(() => h.close());
  const mk = async (title, props = {}) => (await h.api("POST", "/v1/tasks", { body: { title, props: Object.assign({ status: "next" }, props) } })).json;

  test("W13A-01 list ETag → If-None-Match 304; after a PATCH the same request gives 200 and a new tag", async () => {
    const a = await mk("Alpha"); await mk("Beta");
    const r1 = await h.api("GET", "/v1/tasks");
    assert.equal(r1.status, 200);
    const tag = r1.headers.get("etag");
    assert.match(tag, /^"[a-f0-9]{32}"$/, "a strong tag");
    assert.equal(r1.headers.get("cache-control"), "private, no-cache");
    const r2 = await h.api("GET", "/v1/tasks", { headers: { "If-None-Match": tag } });
    assert.equal(r2.status, 304); assert.equal(r2.text, "");
    assert.equal((await h.api("GET", "/v1/tasks", { headers: { "If-None-Match": `W/${tag}` } })).status, 304, "weak form matches");
    assert.equal((await h.api("GET", "/v1/tasks", { headers: { "If-None-Match": `"zzz", ${tag}` } })).status, 304, "a list matches");
    assert.equal((await h.api("GET", "/v1/tasks", { headers: { "If-None-Match": "*" } })).status, 304, "* matches");
    assert.equal((await h.api("GET", "/v1/tasks", { headers: { "If-None-Match": "not-a-tag" } })).status, 400, "malformed → 400");
    assert.equal((await h.api("GET", "/v1/tasks?status=next", { headers: { "If-None-Match": tag } })).status, 200, "the tag is per query");
    assert.equal((await h.api("PATCH", `/v1/tasks/${a.id}`, { body: { title: "Alpha 2" } })).status, 200);
    const r3 = await h.api("GET", "/v1/tasks", { headers: { "If-None-Match": tag } });
    assert.equal(r3.status, 200); assert.notEqual(r3.headers.get("etag"), tag);
  });

  test("W13A-02 versions[id] equals the ETag of GET /v1/tasks/:id; the task objects are unchanged", async () => {
    const l = (await h.api("GET", "/v1/tasks")).json;
    assert.ok(l.tasks.length >= 2);
    for (const t of l.tasks) {
      const g = await h.api("GET", `/v1/tasks/${t.id}`);
      assert.equal(l.versions[t.id], g.headers.get("etag"));
      assert.deepEqual(g.json, t);
      assert.equal(t.versions, undefined);
    }
  });

  test("W13A-03 complete with a stale If-Match → 412 task_version_conflict; nothing changes, no successor", async () => {
    const rec = await mk("Water plants", { due: "2026-11-17", recurrence: { freq: "daily", interval: 1, ends: { type: "never" } } });
    const g = await h.api("GET", `/v1/tasks/${rec.id}`); const v1 = g.headers.get("etag");
    assert.equal((await h.api("PATCH", `/v1/tasks/${rec.id}`, { body: { notes: "changed" } })).status, 200);
    const before = (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json;
    const r = await h.api("POST", `/v1/tasks/${rec.id}/complete`, { headers: { "If-Match": v1 } });
    assert.equal(r.status, 412); assert.equal(r.json.error, "task_version_conflict");
    const after = (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json;
    assert.equal(after.total, before.total, "no recurring successor");
    assert.equal((await h.api("GET", `/v1/tasks/${rec.id}`)).json.status, "next");
    assert.equal((await h.api("POST", `/v1/tasks/${rec.id}/archive`, { headers: { "If-Match": v1 } })).status, 412, "archive too");
    // the current version works and returns the new ETag
    const cur = (await h.api("GET", `/v1/tasks/${rec.id}`)).headers.get("etag");
    const ok = await h.api("POST", `/v1/tasks/${rec.id}/complete`, { headers: { "If-Match": cur } });
    assert.equal(ok.status, 200); assert.ok(ok.json.next, "successor made");
    assert.equal(ok.headers.get("etag"), (await h.api("GET", `/v1/tasks/${rec.id}`)).headers.get("etag"));
  });

  test("W13A-04 reopen a done task: status next, completedAt null, same id; status choice; cancelled and archived too", async () => {
    const t = await mk("Call Ann");
    await h.api("POST", `/v1/tasks/${t.id}/complete`);
    const r = await h.api("POST", `/v1/tasks/${t.id}/reopen`);
    assert.equal(r.status, 200);
    assert.equal(r.json.id, t.id); assert.equal(r.json.status, "next"); assert.equal(r.json.completedAt, null);
    assert.equal(r.headers.get("etag"), (await h.api("GET", `/v1/tasks/${t.id}`)).headers.get("etag"));
    await h.api("POST", `/v1/tasks/${t.id}/archive`);
    const w = await h.api("POST", `/v1/tasks/${t.id}/reopen`, { body: { status: "waiting" } });
    assert.equal(w.json.status, "waiting"); assert.equal(w.json.archivedAt, null);
    await h.api("PATCH", `/v1/tasks/${t.id}`, { body: { cancelled: true, status: "done" } });
    const c = await h.api("POST", `/v1/tasks/${t.id}/reopen`, { body: { status: "someday" } });
    assert.equal(c.json.status, "someday"); assert.equal(c.json.cancelled, false);
    assert.equal((await h.api("POST", `/v1/tasks/${t.id}/reopen`, { body: { status: "done" } })).status, 400);
    const again = await h.api("POST", `/v1/tasks/${t.id}/reopen`);
    assert.equal(again.status, 200); assert.equal(again.headers.get("x-trellis-unchanged"), "1", "an open task is left as it is");
  });

  test("W13A-05 reopen in Trash → 409; restore brings it back; reopening a finished repeat with a successor → 409", async () => {
    const t = await mk("Old idea");
    await h.api("POST", `/v1/tasks/${t.id}/complete`);
    await h.api("DELETE", `/v1/tasks/${t.id}`);
    const r = await h.api("POST", `/v1/tasks/${t.id}/reopen`);
    assert.equal(r.status, 409); assert.equal(r.json.error, "task_in_trash");
    const back = await h.api("POST", `/v1/tasks/${t.id}/restore`);
    assert.equal(back.status, 200); assert.equal(back.json.deletedAt, null);
    assert.equal((await h.api("GET", `/v1/tasks/${t.id}`)).status, 200);
    assert.equal((await h.api("POST", `/v1/tasks/nope/restore`)).status, 404);
    const rec = await mk("Stretch", { due: "2026-11-17", recurrence: { freq: "daily", interval: 1, ends: { type: "never" } } });
    const done = await h.api("POST", `/v1/tasks/${rec.id}/complete`);
    assert.ok(done.json.next);
    const rr = await h.api("POST", `/v1/tasks/${rec.id}/reopen`);
    assert.equal(rr.status, 409); assert.equal(rr.json.error, "recurring_terminal");
  });

  test("W13A-06 POST /v1/areas \"work\" when \"Work\" exists → same id, existing:true; a deleted match is restored", async () => {
    const a = await h.api("POST", "/v1/areas", { body: { name: "Work" } });
    assert.equal(a.status, 201);
    const b = await h.api("POST", "/v1/areas", { body: { name: "work" } });
    assert.equal(b.status, 200); assert.equal(b.json.id, a.json.id); assert.equal(b.json.existing, true); assert.equal(b.json.name, "Work", "left unchanged");
    // an area the app soft-deleted (deletedAt) comes back with the same id
    const { app } = h;
    const ns = require("../src/store").sha256(TOKEN_A);
    await app.service.mutate(ns, s => { s.settings.areas.push({ id: "oldarea", name: "Home", deletedAt: 1, updatedAt: 1 }); return {}; });
    const c = await h.api("POST", "/v1/areas", { body: { name: "HOME" } });
    assert.equal(c.json.id, "oldarea"); assert.equal(c.json.restored, true); assert.equal(c.json.deletedAt, undefined);
    // sections: create is idempotent by title; a rename collision → 409
    const p = (await h.api("POST", "/v1/projects", { body: { name: "Launch" } })).json;
    const s1 = await h.api("POST", "/v1/sections", { body: { projectId: p.id, title: "Design" } });
    const s2 = await h.api("POST", "/v1/sections", { body: { projectId: p.id, title: "design" } });
    assert.equal(s1.status, 201); assert.equal(s2.status, 200); assert.equal(s2.json.id, s1.json.id); assert.equal(s2.json.existing, true);
    const s3 = await h.api("POST", "/v1/sections", { body: { projectId: p.id, title: "Build" } });
    const ren = await h.api("PATCH", `/v1/sections/${s3.json.id}`, { body: { title: "DESIGN" } });
    assert.equal(ren.status, 409); assert.equal(ren.json.error, "section_name_conflict");
    assert.equal((await h.api("PATCH", `/v1/sections/${s3.json.id}`, { body: { title: "Ship" } })).status, 200);
  });

  test("W13A-07 a limited token reopening a task outside its projects → 403; inside works; /v1/people is not for limited tokens", async () => {
    const pa = (await h.api("POST", "/v1/projects", { body: { name: "Mine" } })).json;
    const pb = (await h.api("POST", "/v1/projects", { body: { name: "Theirs" } })).json;
    const tIn = await mk("In", { projectId: pa.id }); const tOut = await mk("Out", { projectId: pb.id });
    for (const t of [tIn, tOut]) await h.api("POST", `/v1/tasks/${t.id}/complete`);
    const tok = (await h.api("POST", "/v1/api-tokens", { body: { label: "lim", scopes: ["read", "write"], projects: [pa.id] } })).json.token;
    assert.equal((await h.api("POST", `/v1/tasks/${tOut.id}/reopen`, { token: tok })).status, 403);
    assert.equal((await h.api("POST", `/v1/tasks/${tOut.id}/restore`, { token: tok })).status, 403);
    assert.equal((await h.api("POST", `/v1/tasks/${tIn.id}/reopen`, { token: tok })).status, 200);
    assert.equal((await h.api("GET", "/v1/people", { token: tok })).status, 403);
    const ro = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read"] } })).json.token;
    assert.equal((await h.api("POST", `/v1/tasks/${tIn.id}/reopen`, { token: ro })).status, 403, "read-only token can't reopen");
    assert.equal((await h.api("GET", "/v1/people", { token: ro })).status, 200, "read scope lists people");
  });

  test("W13A-08 people (deleted only on request) and capability flags for authenticated callers", async () => {
    const ns = require("../src/store").sha256(TOKEN_A);
    await h.app.service.mutate(ns, s => { s.settings.people = [{ id: "p1", name: "Ann" }, { id: "p2", name: "Bo", deletedAt: 5 }]; return {}; });
    assert.deepEqual((await h.api("GET", "/v1/people")).json.people.map(p => p.name), ["Ann"]);
    assert.deepEqual((await h.api("GET", "/v1/people?deleted=1")).json.people.map(p => p.name), ["Ann", "Bo"]);
    assert.equal((await h.api("POST", "/v1/people", { body: {} })).status, 405);
    const pub = await h.api("GET", "/v1/health", { token: null });
    assert.equal(pub.json.ok, true); assert.equal(pub.json.capabilities, undefined);
    const bad = await h.api("GET", "/v1/health", { token: "wrong-token-0123456789abcdef" });
    assert.equal(bad.status, 200); assert.equal(bad.json.capabilities, undefined);
    const caps = (await h.api("GET", "/v1/health")).json.capabilities;
    for (const k of ["taskVersions", "reopen", "restore", "people", "sectionCreate", "sectionRename"]) assert.equal(caps[k], true, k);
  });
});

describe("W13A N7 MCP mappings", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, { clock }); });
  after(() => h.close());

  test("W13A-09 remote MCP: complete with a stale expectedVersion refused; reopen, restore, list_people", async () => {
    const t = (await h.api("POST", "/v1/tasks", { body: { title: "Pay rent", props: { status: "next" } } })).json;
    const ns = require("../src/store").sha256(TOKEN_A);
    const call = (name, args) => h.app.mcp.callTool(ns, name, args);
    const stale = await call("trellis_complete_task", { id: t.id, expectedVersion: '"0000"' });
    assert.equal(stale.isError, true); assert.equal(stale.structuredContent.status, 412);
    const v = (await h.api("GET", `/v1/tasks/${t.id}`)).headers.get("etag");
    const done = await call("trellis_complete_task", { id: t.id, expectedVersion: v });
    assert.equal(done.isError, false); assert.equal(done.structuredContent.task.status, "done");
    const re = await call("trellis_reopen_task", { id: t.id, status: "inbox" });
    assert.equal(re.structuredContent.task.status, "inbox");
    await h.api("DELETE", `/v1/tasks/${t.id}`);
    assert.equal((await call("trellis_restore_task", { id: t.id })).structuredContent.task.deletedAt, null);
    await h.app.service.mutate(ns, s => { s.settings.people = [{ id: "p1", name: "Ann" }]; return {}; });
    assert.deepEqual((await call("trellis_list_people", {})).structuredContent.people.map(p => p.name), ["Ann"]);
  });

  test("W13A-10 stdio MCP: write tools map to the HTTP endpoints with If-Match", async () => {
    const { createServer, cloudBackend } = require("../src/mcp-stdio");
    const srv = createServer(cloudBackend({ url: h.base, token: TOKEN_A }), { write: true });
    const names = srv.tools.map(x => x.name);
    for (const n of ["trellis_archive_task", "trellis_reopen_task", "trellis_restore_task", "trellis_list_people"]) assert.ok(names.includes(n), n);
    const t = (await h.api("POST", "/v1/tasks", { body: { title: "Book flights", props: { status: "next" } } })).json;
    const r = await srv.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "trellis_archive_task", arguments: { id: t.id, expectedVersion: '"stale"' } } });
    assert.equal(r.result.isError, true);
    const v = (await h.api("GET", `/v1/tasks/${t.id}`)).headers.get("etag");
    const a = await srv.handle({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "trellis_archive_task", arguments: { id: t.id, expectedVersion: v } } });
    assert.equal(a.result.structuredContent.task.status, "archived");
    const o = await srv.handle({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "trellis_reopen_task", arguments: { id: t.id } } });
    assert.equal(o.result.structuredContent.task.status, "next");
  });
});

describe("W13A N1 link-preview rate limit (server half)", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, { clock, previewRateMax: 3 }); });
  after(() => h.close());
  test("W13A-11 link previews are limited per token (429 with Retry-After past the limit)", async () => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await h.api("GET", "/v1/link-preview?url=" + encodeURIComponent("ftp://not-allowed.example/"))).status);
    assert.deepEqual(codes.slice(0, 3).map(c => c !== 429), [true, true, true]);
    const last = await h.api("GET", "/v1/link-preview?url=x");
    assert.equal(last.status, 429); assert.equal(last.headers.get("retry-after"), "60");
  });
});

// keep the helpers import used (snap/task are shared helpers for other suites)
void snap; void task;
