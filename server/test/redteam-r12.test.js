"use strict";
/* Red team round 12 (server): the before-write hook (src/push-hooks.js beforeWrite, src/service.js checkWrite / mutate).
   R12-03: a task an API token's upload (PUT /v1/data) or delta push (POST /v1/delta) purges with a tombstone reaches
           the hook as a beforeDelete change, counted toward the 500-change bound; the app's own full-token sync stays
           exempt (README).
   Info:   one MCP HTTP request (a JSON-RPC batch) changes at most 500 tasks in all; a 2xx answer that is not a JSON
           object, and a present but falsy `reject`, refuse the write (fail closed).
   Every test failed before the fix. Test ids R12H-xx. Every receiver is on 127.0.0.1. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp, snap, task, TOKEN_A } = require("./helpers");

function hookServer() {
  const st = { mode: "ok", got: [] };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const json = (() => { try { return JSON.parse(body); } catch { return null; } })(); st.got.push(json);
      const reply = (o, type = "application/json") => { res.writeHead(200, { "Content-Type": type }); res.end(typeof o === "string" ? o : JSON.stringify(o)); };
      const m = st.mode;
      if (m === "reject") return reply({ reject: "policy: nothing may change" });
      if (m === "noDeletes") return reply((json.changes || []).some(c => c.event === "beforeDelete") ? { reject: "no deletes" } : {});
      if (m === "html") return reply("<html><body>Sign in to the Wi-Fi</body></html>", "text/html");
      if (m === "emptyreject") return reply({ reject: "" });
      if (m === "falsereject") return reply({ reject: false });
      if (m === "array") return reply([]);
      if (m === "empty200") { res.writeHead(200); return res.end(""); }
      if (m === "obj") return reply({});
      res.writeHead(204); res.end();
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, st, close: () => new Promise(c => { if (server.closeAllConnections) server.closeAllConnections(); server.close(c); }) })));
}
const H = (ms, node) => ms.toString(36).padStart(9, "0") + "0000" + node;

describe("R12 before-write hook: purges, per-request bound, fail closed", () => {
  let h, hk, api, mcpPath;
  before(async () => {
    hk = await hookServer(); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
    api = (await h.api("POST", "/v1/api-tokens", { body: { label: "integration", scopes: ["read", "write", "library"] } })).json.token;
    mcpPath = (await h.api("POST", "/v1/mcp-url")).json.mcp.path;
    const s = await h.api("PUT", "/v1/hooks/before", { body: { url: hk.base + "/before" } }); assert.equal(s.status, 200, s.text);
  });
  after(async () => { await h.close(); await hk.close(); });
  const make = async title => { hk.st.mode = "ok"; const r = await h.api("POST", "/v1/tasks", { body: { title } }); assert.equal(r.status, 201, r.text); return r.json.id; };
  const stored = async id => !!((await h.api("GET", "/v1/data", { token: TOKEN_A })).json.tasks || {})[id];
  const rpc = async body => { const r = await fetch(h.base + mcpPath, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) }); const text = await r.text(); return { status: r.status, json: text ? JSON.parse(text) : null }; };

  test("R12H-01 an API token's PUT /v1/data tombstone is a beforeDelete change: a rejecting hook refuses it (409) and the task stays", async () => {
    const id = await make("Protected contract task");
    hk.st.mode = "reject"; const n0 = hk.st.got.length;
    const cur = await h.api("GET", "/v1/data", { token: api });
    const r = await h.api("PUT", "/v1/data", { token: api, body: snap("dev-x", {}, { tombstones: { [id]: Date.now() + 4 * 60 * 1000 } }), headers: { "If-Match": cur.headers.get("etag") } });
    assert.equal(r.status, 409, r.text);
    assert.ok(await stored(id), "the task is still stored");
    const calls = hk.st.got.slice(n0); assert.equal(calls.length, 1);
    const ch = calls[0].changes.find(c => c.task.id === id); assert.ok(ch, "the hook saw the purged task"); assert.equal(ch.event, "beforeDelete"); assert.equal(ch.old.title, "Protected contract task");
  });

  test("R12H-02 a hook that allows it lets the purge through; the change it saw was the delete", async () => {
    const id = await make("Purge me");
    hk.st.mode = "obj"; const n0 = hk.st.got.length;
    const r = await h.api("PUT", "/v1/data", { token: api, body: snap("dev-x", {}, { tombstones: { [id]: Date.now() + 60 * 1000 } }) });
    assert.equal(r.status, 200, r.text); assert.equal(await stored(id), false);
    assert.ok(hk.st.got.slice(n0).some(j => j.changes.some(c => c.event === "beforeDelete" && c.task.id === id)));
  });

  test("R12H-03 an API token's POST /v1/delta purge op reaches the hook as beforeDelete and is refused", async () => {
    const id = await make("Delta protected");
    hk.st.mode = "noDeletes"; const node = "dx" + Date.now().toString(36);
    const at = Date.now() + 4 * 60 * 1000;
    const put = await h.api("PUT", "/v1/data?delta=" + node + ":0", { token: api, body: snap(node, {}) }); assert.equal(put.status, 200, put.text); // join the delta log
    const { epoch, vector } = put.json.delta;
    const r = await h.api("POST", "/v1/delta", { token: api, body: { v: 1, node, epoch, vector, ack: {}, entries:[{ id: H(Date.now(), node), at: Date.now(), node, seq: 1, ops: [{ coll: "tasks", id, kind: "purge", at }] }] } });
    assert.equal(r.status, 409, r.text);
    assert.ok(await stored(id), "the task is still stored");
  });

  test("R12H-04 deletions count toward the 500-change bound (413)", async () => {
    hk.st.mode = "obj"; const ts = {};
    for (let i = 0; i < 501; i++) ts["bulk" + i] = task("bulk" + i, "Bulk " + i, { updatedAt: Date.now() });
    const put = await h.api("PUT", "/v1/data", { token: TOKEN_A, body: snap("app", ts) }); assert.equal(put.status, 200, put.text); // the app's own sync: exempt
    const tomb = {}; Object.keys(ts).forEach(id => { tomb[id] = Date.now() + 60 * 1000; });
    const r = await h.api("PUT", "/v1/data", { token: api, body: snap("dev-x", {}, { tombstones: tomb }) });
    assert.equal(r.status, 413, r.text); assert.equal(r.json.changes, 501);
    assert.ok(await stored("bulk7"));
  });

  test("R12H-05 the app's own full-token sync stays exempt: its tombstone purges without asking the hook", async () => {
    const id = await make("App purge");
    hk.st.mode = "reject"; const n0 = hk.st.got.length;
    const r = await h.api("PUT", "/v1/data", { token: TOKEN_A, body: snap("app", {}, { tombstones: { [id]: Date.now() + 60 * 1000 } }) });
    assert.equal(r.status, 200, r.text); assert.equal(await stored(id), false); assert.equal(hk.st.got.length - n0, 0);
  });

  test("R12H-06 one MCP HTTP request may change at most 500 tasks in all: the second put_data of a batch is refused (413)", async () => {
    hk.st.mode = "obj"; const n0 = hk.st.got.length;
    const msgs = [0, 1].map(m => { const ts = {}; for (let i = 0; i < 300; i++) { const id = `mcp${m}x${i}`; ts[id] = task(id, `MCP ${m}/${i}`, { updatedAt: Date.now() }); } return { jsonrpc: "2.0", id: m + 1, method: "tools/call", params: { name: "trellis_put_data", arguments: { snapshot: snap("claude", ts) } } }; });
    const r = await rpc(msgs);
    assert.equal(r.status, 200);
    assert.ok(!r.json[0].result.isError, JSON.stringify(r.json[0]).slice(0, 300));
    assert.ok(r.json[1].result.isError, "the second write of the request is refused");
    assert.match(JSON.stringify(r.json[1].result), /too many changes in one request/);
    const changes = hk.st.got.slice(n0).reduce((n, j) => n + j.changes.length, 0); assert.ok(changes <= 500, "the hook saw " + changes + " changes from one request");
    assert.equal(await stored("mcp1x0"), false);
    // a later request has its own budget
    const again = await rpc(msgs[1]); assert.ok(!again.json.result.isError, JSON.stringify(again.json).slice(0, 300));
  });

  test("R12H-07 fail closed: a 2xx answer that is not a JSON object, and a present but falsy reject, refuse the write; 204, an empty body and {} pass", async () => {
    for (const [mode, want] of [["html", 409], ["emptyreject", 409], ["falsereject", 409], ["array", 409], ["none", 201], ["empty200", 201], ["obj", 201]]) {
      hk.st.mode = mode;
      const r = await h.api("POST", "/v1/tasks", { body: { title: "Fail closed " + mode } });
      assert.equal(r.status, want, mode + " " + r.text);
      if (want === 409) assert.match(r.json.error, /before-write hook/);
    }
  });
});
