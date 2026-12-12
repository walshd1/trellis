"use strict";
/* Taskwarrior round-3 fixes, server side (docs/benchmarks/FULL-TASKWARRIOR.md "Round-3 fixes", bugs 5 and 6). Test ids
   TW3H-xx. The before-write hook: one deadline for the whole write (batches go out together), a batch without an answer
   refuses the write (fail closed), the account lock is held no longer than the deadline, a single client request keeps
   the 500-task bound with an error that says so, and task-source pulls split into hook-sized writes so a pull of more
   than 500 items completes while a hook is set, and a write compares stored tasks without parsing them (TW3H-06). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");
const T = require("../src/trellis");
const LC = require("../src/lib-cache");

function hookServer() {
  const got = []; const st = { mode: "ok", delay: 0, slowLocked: 0 };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      let j = {}; try { j = JSON.parse(body); } catch { j = {}; }
      const changes = j.changes || []; got.push({ n: changes.length, batch: j.batch, batches: j.batches, at: Date.now() });
      const locked = changes.some(c => (c.task.tags || []).includes("locked"));
      const reply = () => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(locked ? { reject: "locked task" } : {})); };
      const d = st.slowLocked && locked ? st.slowLocked : st.delay; if (d) setTimeout(reply, d); else reply();
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, got, st, close: () => new Promise(c => { server.closeAllConnections && server.closeAllConnections(); server.close(c); }) })));
}
function issueApi(n) {
  const items = Array.from({ length: n }, (x, i) => ({ number: i + 1, title: "Issue " + (i + 1), state: "open", html_url: `https://github.example/acme/app/issues/${i + 1}`, updated_at: "2026-11-15T10:00:00Z", repository_url: "https://api.github.com/repos/acme/app", labels: [] }));
  const server = http.createServer((req, res) => { req.resume(); req.on("end", () => { const u = new URL(req.url, "http://x"); if (u.pathname === "/gh/issues") { const page = +(u.searchParams.get("page") || 1), per = +(u.searchParams.get("per_page") || n); const slice = items.slice((page - 1) * per, page * per); res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify(slice)); } res.writeHead(404); res.end("{}"); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(c => server.close(c)) })));
}

describe("TW3H before-write hook limits (round 3)", () => {
  let h, hk; const ns = crypto.createHash("sha256").update(TOKEN_A).digest("hex");
  before(async () => {
    hk = await hookServer();
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" });
    const r = await h.api("PUT", "/v1/hooks/before", { body: { url: hk.base + "/b" } }); assert.equal(r.status, 200, r.text);
  });
  after(async () => { await h.close(); await hk.close(); });
  const pull = async (n, lockedAt, prefix) => { try { await h.app.service.mutate(ns, (s, now) => { for (let i = 1; i <= n; i++) T.createTask(s, { title: prefix + i, tags: i === lockedAt ? ["locked"] : [] }, now); return {}; }); return null; } catch (e) { return e; } };
  const stored = async prefix => Object.values((await h.app.service.getPlain(ns)).snapshot.tasks || {}).filter(t => t && !t.deletedAt && String(t.title).startsWith(prefix));

  test("TW3H-01 a late batch fails closed: the write is refused (503) and nothing is stored", async () => {
    hk.st.slowLocked = 3600; const t0 = Date.now();
    const e = await pull(120, 75, "late-"); hk.st.slowLocked = 0;
    assert.ok(e, "the write is refused"); assert.equal(e.status, 503); assert.match(e.message, /did not answer in time/);
    assert.ok(Date.now() - t0 < 3600, "refused at the write's deadline, not per batch");
    assert.equal((await stored("late-")).length, 0, "no task passes unchecked");
    const g = await h.api("GET", "/v1/hooks/before"); assert.equal(g.json.before.lastResult, "timeout");
  });
  test("TW3H-02 one deadline per write: 10 batches that each take 1.4 s finish in about 1.4 s, and a concurrent write waits less than the deadline", async () => {
    // Calibration: the same 500-task write with a hook that answers at once, timed right before, is this machine's cost of
    // the write without the hook's delay (creating, checking and storing 500 tasks; 10 hook round trips). Batches asked one
    // after another would take 10 × 1.4 s; even two rounds take base + 2.8 s. The budget is base + 1.5 × the delay, and never
    // below the nominal 3 s, so a quiet machine keeps the old ceiling and a busy one (parallel suites) is not failed for its
    // slower writes, while any serialisation of the batches still fails.
    const tb = Date.now(); assert.equal(await pull(500, 0, "calib-"), null); const base = Date.now() - tb;
    // and a one-task write's own cost (the other writer's work before its hook call, slower under V8 coverage)
    const t1 = Date.now(); assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "calib one" } })).status, 201); const one = Date.now() - t1;
    const DELAY = 1400, budget = Math.max(3000, base + 1.5 * DELAY);
    // The write's own time ends when it resolves (not after the other writer, whose own single-task hook call takes the
    // delay again). The other writer starts once all 10 batches are out (the write holds the lock: no fixed sleep that a
    // loaded machine could outrun), and its wait for the lock ends when its own hook call arrives.
    hk.st.delay = DELAY; hk.got.length = 0; const t0 = Date.now();
    let total = null; const p1 = pull(500, 0, "slowok-").then(e => { total = Date.now() - t0; return e; });
    for (const end = Date.now() + 10000; hk.got.filter(g => g.n === 50).length < 10 && total === null && Date.now() < end;) await new Promise(r => setTimeout(r, 5));
    assert.equal(total, null, "the write was still waiting for its batches when the other writer started");
    const tR = Date.now(); const r2 = await h.api("POST", "/v1/tasks", { body: { title: "Waiting writer" } });
    const e = await p1; hk.st.delay = 0;
    assert.equal(e, null, e && e.message); assert.equal((await stored("slowok-")).length, 500);
    assert.ok(total < budget, `the write took ${total} ms (budget ${Math.round(budget)} ms: the write alone took ${base} ms)`);
    assert.equal(r2.status, 201, r2.text);
    const own = hk.got.find(g => g.n === 1); assert.ok(own, "the other writer's task went past the hook");
    const waited = own.at - tR;
    assert.ok(waited < budget + one + 200, `the other writer waited ${waited} ms for the lock (budget ${Math.round(budget + one + 200)} ms)`);
    const calls = hk.got.filter(g => g.n === 50); assert.equal(calls.length, 10, "every batch was asked");
  });
  test("TW3H-06 with a hook set, a one-task write reads only that task: the other stored tasks are compared as stored, not parsed (a whole-library parse under the write lock took seconds on Node 24)", async () => {
    assert.equal(await pull(30, 0, "warm-"), null); // this process wrote the library last: the next write gets a working copy
    let tasks = null;
    await h.app.service.mutate(ns, (s, now) => { tasks = s.tasks; T.createTask(s, { title: "one more" }, now); return {}; });
    const ids = Object.getOwnPropertyNames(tasks);
    assert.ok(ids.length > 30, ids.length + " tasks");
    const read = ids.filter(id => !LC.untouched(tasks, id, true));
    assert.equal(read.length, 1, "only the new task was read: " + read.length);
  });
  test("TW3H-03 a rejection in any batch still refuses the whole write (409)", async () => {
    const e = await pull(120, 110, "rej-");
    assert.equal(e && e.status, 409); assert.equal((await stored("rej-")).length, 0);
  });
  test("TW3H-04 a single client request over 500 changes keeps the bound, and the error says what to do", async () => {
    const e = await pull(501, 0, "many-");
    assert.equal(e && e.status, 413); assert.match(e.message, /one request may change at most 500/); assert.match(e.message, /parts of 500 or fewer/);
    assert.equal((await stored("many-")).length, 0);
  });
  test("TW3H-05 a task-source pull of 900 items (one write would be refused: over 500) completes while a hook is set: hook-sized writes, each checked", async () => {
    const api = await issueApi(900);
    try {
      const p = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "big", type: "github", baseUrl: `${api.base}/gh`, token: "gh-token", projectName: "Big pull" }] } });
      assert.equal(p.status, 200, p.text);
      hk.got.length = 0;
      const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
      assert.equal(r.status, 200, r.text);
      const res = r.json.results.find(x => x.id === "big");
      assert.equal(res.error, null, String(res.error)); assert.equal(res.created, 900);
      assert.equal((await stored("Issue ")).length, 900);
      assert.ok(hk.got.reduce((n, g) => n + g.n, 0) >= 900, "every created task went past the hook");
      assert.ok(hk.got.every(g => g.n <= 50), "50 per call");
      const again = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
      const res2 = again.json.results.find(x => x.id === "big"); assert.equal(res2.created, 0); assert.equal(res2.unchanged, 900);
    } finally { await api.close(); }
  });
});
