"use strict";
/* Red team round 11, R11-04: the before-write hook (src/push-hooks.js beforeWrite, src/service.js checkWrite) runs for
   snapshot uploads (PUT /v1/data) and delta pushes (POST /v1/delta) made with API tokens and for MCP's put_data, and
   sees every change: batches of 50, more than 500 changes in one write refused (413), never passed through unchecked.
   The app's own sync with the full token is exempt (documented in the README). Every test failed before the fix.
   Test ids R11H-xx. Every receiver is on 127.0.0.1. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const DL = require("../vendor/sync-delta.js");
const T = require("../src/trellis.js");
const { startApp, snap, task, TOKEN_A } = require("./helpers");

function hookServer() {
  const got = []; let mode = "ok";
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const json = (() => { try { return JSON.parse(body); } catch { return null; } })(); got.push({ json });
      const reply = o => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      if (mode === "reject") return reply({ reject: "policy: refused" });
      if (mode === "rejectBad") return reply((json.changes || []).some(c => /BAD/.test(c.task.title)) ? { reject: "a BAD task" } : {});
      if (mode === "change") return reply({ tasks: (json.changes || []).map(c => ({ id: c.task.id, title: "hooked" })) });
      res.writeHead(204); res.end();
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, got, mode: m => { mode = m; }, close: () => new Promise(c => { if (server.closeAllConnections) server.closeAllConnections(); server.close(c); }) })));
}
const H = (ms, node) => ms.toString(36).padStart(9, "0") + "0000" + node;
/** A delta device (as test/delta.test.js) that talks with one token. */
function device(h, node, token) {
  const D = { node, seq: 0, recs: {}, epoch: null, vector: {}, log: [] };
  D.write = (coll, rec) => { const prev = D.recs[coll + "/" + rec.id]; const op = DL.opFor(coll, rec.id, prev ? JSON.stringify(prev) : undefined, rec); D.recs[coll + "/" + rec.id] = JSON.parse(JSON.stringify(rec)); if (!op) return null; const e = { id: H(Date.now() + D.seq, node), at: Date.now(), node, seq: ++D.seq, ops: [op] }; D.log.push(e); return e; };
  D.sync = () => h.api("POST", "/v1/delta", { token, body: { v: 1, node, epoch: D.epoch, vector: D.vector, ack: {}, entries: D.log.filter(e => e.seq > (D.vector[node] || 0)) } });
  D.snapshot = async () => {
    const s = { format: "trellis-sync", version: 1, deviceId: node, savedAt: Date.now(), tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} };
    for (const [k, r] of Object.entries(D.recs)) { const [c] = k.split("/"); s[c][r.id] = r; }
    const put = await h.api("PUT", "/v1/data?delta=" + node + ":" + D.seq, { token, body: s });
    assert.equal(put.status, 200, JSON.stringify(put.json)); D.epoch = put.json.delta.epoch; D.vector = put.json.delta.vector; return put;
  };
  return D;
}
const nsOf = tok => crypto.createHash("sha256").update(tok).digest("hex");

describe("R11 before-write hook coverage", () => {
  let h, hk, api;
  before(async () => {
    hk = await hookServer(); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
    const s = await h.api("PUT", "/v1/hooks/before", { body: { url: hk.base + "/before" } }); assert.equal(s.status, 200, s.text);
    api = (await h.api("POST", "/v1/api-tokens", { body: { label: "integration", scopes: ["read", "write", "library"] } })).json.token;
  });
  after(async () => { await h.close(); await hk.close(); });
  const titles = async q => (await h.api("GET", "/v1/tasks?limit=1000&query=" + encodeURIComponent(q))).json.tasks.map(t => t.title);

  test("R11H-01 an API token's PUT /v1/data runs the hook: a rejection refuses the upload (409) and stores nothing", async () => {
    hk.mode("reject"); const n0 = hk.got.length;
    const r = await h.api("PUT", "/v1/data", { token: api, body: snap("dev-x", { bypass1: task("bypass1", "BYPASS via PUT", { updatedAt: Date.now() }) }) });
    assert.equal(r.status, 409, r.text); assert.match(r.json.error, /before-write hook/);
    assert.equal(hk.got.length - n0, 1); assert.equal(hk.got[hk.got.length - 1].json.changes[0].task.title, "BYPASS via PUT");
    assert.deepEqual(await titles("BYPASS"), []);
  });

  test("R11H-02 only the tasks an upload adds or changes are sent, and the hook's changes are stored", async () => {
    hk.mode("ok");
    const base = (await h.api("GET", "/v1/data", { token: api })).json;
    hk.mode("change"); const n0 = hk.got.length;
    const tasks = Object.assign({}, base.tasks, { up2: task("up2", "via PUT, changed by the hook", { updatedAt: Date.now() }) });
    const r = await h.api("PUT", "/v1/data", { token: api, body: snap("dev-x", tasks) });
    assert.equal(r.status, 200, r.text);
    assert.equal(hk.got.length - n0, 1); assert.deepEqual(hk.got[hk.got.length - 1].json.changes.map(c => c.task.id), ["up2"]);
    assert.equal((await h.api("GET", "/v1/tasks/up2")).json.title, "hooked");
  });

  test("R11H-03 an API token's delta push runs the hook: a rejection refuses it, an accepted one is stored", async () => {
    hk.mode("ok");
    const D = device(h, "apid1", api);
    assert.equal((await D.sync()).json.fallback, "epoch"); await D.snapshot();
    hk.mode("rejectBad"); const n0 = hk.got.length;
    D.write("tasks", task("dl1", "BAD via delta", { updatedAt: Date.now() }));
    const r = await D.sync();
    assert.equal(r.status, 409, r.text); assert.equal(hk.got.length - n0, 1, "the hook was called for the delta push");
    assert.deepEqual(await titles("BAD via delta"), []);
    const D2 = device(h, "apid2", api); await D2.sync(); await D2.snapshot();
    hk.mode("change"); D2.write("tasks", task("dl2", "good via delta", { updatedAt: Date.now() }));
    const ok = await D2.sync(); assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.applied, 1);
    assert.equal((await h.api("GET", "/v1/tasks/dl2")).json.title, "hooked", "the hook's change is stored");
    assert.ok(ok.json.merged.some(m => m.id === "dl2" && m.rec.title === "hooked"), "and goes back to the device");
  });

  test("R11H-04 MCP's put_data runs the hook too", async () => {
    hk.mode("reject");
    const r = await h.app.service.putData(nsOf(TOKEN_A), snap("mcp", { mcp1: task("mcp1", "via MCP put", { updatedAt: Date.now() }) }), { hook: true }).catch(e => e);
    assert.equal(r.status, 409);
    const src = require("node:fs").readFileSync(require.resolve("../src/mcp.js"), "utf8");
    assert.match(src, /putData\(ns, snap, \{ hook: true/, "the MCP tool asks for the hook");
  });

  test("R11H-05 the app's own sync with the full token is exempt (README): the hook is not called", async () => {
    hk.mode("reject"); const n0 = hk.got.length;
    const cur = (await h.api("GET", "/v1/data")).json;
    const r = await h.api("PUT", "/v1/data", { body: snap("app", Object.assign({}, cur.tasks, { app1: task("app1", "app sync", { updatedAt: Date.now() }) })) });
    assert.equal(r.status, 200, r.text); assert.equal(hk.got.length - n0, 0);
  });

  test("R11H-06 a server-side write with 60 changes: two hook calls (50 + 10), every task checked", async () => {
    hk.mode("change"); const n0 = hk.got.length;
    await h.app.service.mutate(nsOf(TOKEN_A), (s, now) => { for (let i = 0; i < 60; i++) T.createTask(s, { title: "bulk-" + i, status: "next" }, now); return null; });
    const calls = hk.got.slice(n0).map(c => c.json.changes.length);
    assert.deepEqual(calls, [50, 10]); assert.equal(hk.got[hk.got.length - 1].json.batches, 2);
    assert.equal((await titles("bulk-")).length, 0, "no task stored unchecked");
    const l = (await h.api("GET", "/v1/tasks?limit=1000")).json.tasks; assert.ok(l.filter(t => t.title === "hooked").length >= 60);
  });

  test("R11H-07 a rejection in a later batch refuses the whole write", async () => {
    hk.mode("rejectBad");
    const r = await h.app.service.mutate(nsOf(TOKEN_A), (s, now) => { for (let i = 0; i < 60; i++) T.createTask(s, { title: (i === 55 ? "BAD-" : "ok-") + i, status: "next" }, now); return null; }).catch(e => e);
    assert.equal(r.status, 409); assert.equal((await titles("ok-")).length, 0);
  });

  test("R11H-08 more than 500 changes in one write are refused (413), nothing stored, the hook not bypassed", async () => {
    hk.mode("ok"); const n0 = hk.got.length;
    const r = await h.app.service.mutate(nsOf(TOKEN_A), (s, now) => { for (let i = 0; i < 501; i++) T.createTask(s, { title: "many-" + i, status: "next" }, now); return null; }).catch(e => e);
    assert.equal(r.status, 413); assert.equal(hk.got.length - n0, 0); assert.equal((await titles("many-")).length, 0);
  });
});
