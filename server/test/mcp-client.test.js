"use strict";
/* The MCP endpoint (src/mcp.js: initialize, tools/list, tools/call, the token's namespace, refused secrets and origins)
 * and the client helper's self-hosted and connector providers. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");
const TrellisSyncHttp = require("../client/trellis-sync-http.js");

describe("MCP endpoint", () => {
  let h, mcpPath;
  const rpc = async (body, headers = {}) => {
    const r = await fetch(h.base + mcpPath, { method: "POST", headers: Object.assign({ "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, headers), body: JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, json: text ? JSON.parse(text) : null, headers: r.headers };
  };
  before(async () => {
    h = await startApp();
    const g = await h.api("POST", "/v1/mcp-url");
    assert.equal(g.status, 201);
    mcpPath = g.json.mcp.path;
    assert.match(mcpPath, /^\/mcp\/tmcp_/);
  });
  after(() => h.close());

  test("initialize negotiates the protocol version and returns a session id", async () => {
    const r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    assert.equal(r.status, 200);
    assert.equal(r.json.result.protocolVersion, "2025-06-18");
    assert.equal(r.json.result.serverInfo.title, "Trellis Sync");
    assert.ok(r.json.result.capabilities.tools);
    assert.ok(r.headers.get("mcp-session-id"));
    const old = await rpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2024-11-05" } });
    assert.equal(old.json.result.protocolVersion, "2024-11-05");
    const future = await rpc({ jsonrpc: "2.0", id: 3, method: "initialize", params: { protocolVersion: "2099-01-01" } });
    assert.equal(future.json.result.protocolVersion, "2025-06-18");
    const note = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(note.status, 202);
    assert.equal((await rpc({ jsonrpc: "2.0", id: 4, method: "ping" }, { "MCP-Protocol-Version": "2025-06-18" })).json.result && true, true);
    assert.equal((await rpc({ jsonrpc: "2.0", id: 5, method: "ping" }, { "MCP-Protocol-Version": "1999-01-01" })).status, 400);
  });

  test("tools/list exposes the Trellis tools", async () => {
    const r = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    assert.deepEqual(r.json.result.tools.map(t => t.name).sort(), ["trellis_add_project", "trellis_add_task", "trellis_archive_task", "trellis_capture", "trellis_complete_task", "trellis_delete_task", "trellis_get_data", "trellis_get_task", "trellis_list_people", "trellis_list_projects", "trellis_list_tasks", "trellis_notifications", "trellis_put_data", "trellis_reopen_task", "trellis_restore_task", "trellis_search", "trellis_sync_sources", "trellis_update_project", "trellis_update_task"]);
    for (const t of r.json.result.tools) { assert.equal(t.inputSchema.type, "object"); assert.equal(t.outputSchema.type, "object", t.name + " declares an outputSchema"); }
  });

  test("tools/call: put, get, capture, search", async () => {
    const put = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "trellis_put_data", arguments: { snapshot: snap("claude", { m1: task("m1", "From claude.ai", { updatedAt: Date.now() }) }) } } });
    assert.equal(put.json.result.isError, false);
    assert.equal(put.json.result.structuredContent.ok, true);
    assert.equal(put.json.result.structuredContent.stats.tasksAdded, 1);
    const get = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "trellis_get_data", arguments: {} } });
    const data = get.json.result.structuredContent;
    assert.equal(data.tasks.m1.title, "From claude.ai");
    assert.ok(data.etag);
    assert.deepEqual(JSON.parse(get.json.result.content[0].text).tasks.m1.title, "From claude.ai");
    // string snapshots are accepted too, and the etag guard works
    const stale = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "trellis_put_data", arguments: { snapshot: JSON.stringify(snap("c", {})), ifMatch: '"deadbeef"' } } });
    assert.equal(stale.json.result.isError, true);
    assert.equal(stale.json.result.structuredContent.status, 412);
    const cap = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "trellis_capture", arguments: { text: "Captured via MCP" } } });
    assert.equal(cap.json.result.structuredContent.task.status, "inbox");
    const s = await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "trellis_search", arguments: { query: "captured" } } });
    assert.equal(s.json.result.structuredContent.taskTotal, 1);
    const bad = await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "nope", arguments: {} } });
    assert.equal(bad.json.error.code, -32602);
    assert.equal((await rpc({ jsonrpc: "2.0", id: 7, method: "unknown/method" })).json.error.code, -32601);
  });

  test("the MCP namespace is the token that minted it; bad/revoked secrets are 404; foreign origins 403", async () => {
    const viaRest = await h.api("GET", "/v1/data", { token: TOKEN_A });
    assert.ok(viaRest.json.tasks.m1);
    assert.equal((await h.api("GET", "/v1/data", { token: TOKEN_B })).json.tasks.m1, undefined);
    assert.equal((await fetch(h.base + "/mcp/tmcp_notarealsecret_0000000000", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 404);
    assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, { Origin: "https://evil.example" })).status, 403);
    assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, { Origin: "https://claude.ai" })).status, 200);
    assert.equal((await fetch(h.base + mcpPath)).status, 405);
    await h.api("DELETE", "/v1/mcp-url");
    assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" })).status, 404);
  });
});

describe("client helper", () => {
  let h;
  before(async () => { h = await startApp(); });
  after(() => h.close());

  test("self-hosted provider: health, pull, push, 412 on stale etag, 401 on bad token", async () => {
    const p = TrellisSyncHttp.createSelfHostedProvider({ baseUrl: h.base + "/v1", token: TOKEN_A });
    assert.equal((await p.health()).ok, true);
    const first = await p.pull();
    assert.equal(first.snapshot.format, "trellis-sync");
    const r = await p.push(snap("web", { w1: task("w1", "from web", { updatedAt: Date.now() }) }), { ifMatch: first.etag });
    assert.equal(r.ok, true);
    assert.ok(r.etag && r.etag !== first.etag);
    await assert.rejects(p.push(snap("web", {}), { ifMatch: first.etag }), e => e.status === 412);
    const bad = TrellisSyncHttp.createSelfHostedProvider({ baseUrl: h.base, token: "wrong-token-0123456789abcdef" });
    await assert.rejects(bad.pull(), e => e.status === 401);
    const down = TrellisSyncHttp.createSelfHostedProvider({ baseUrl: "http://127.0.0.1:1", token: TOKEN_A });
    await assert.rejects(down.pull(), e => e.status === 0);
  });

  test("connector provider drives the MCP tools through an mcp.callTool adapter", async () => {
    const g = await h.api("POST", "/v1/mcp-url");
    const url = h.base + g.json.mcp.path;
    let id = 0;
    const calls = [];
    // Stand-in for the artifact `mcp` capability: forwards callTool to our MCP endpoint.
    const mcp = {
      async callTool(serverName, name, args) {
        calls.push(serverName);
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }) });
        return (await r.json()).result;
      },
    };
    const c = TrellisSyncHttp.createConnectorProvider(mcp);
    const pulled = await c.pull();
    assert.ok(pulled.snapshot.tasks.w1);
    assert.equal(pulled.snapshot.etag, undefined);
    const res = await c.push(snap("claude", { c1: task("c1", "via connector", { updatedAt: Date.now() }) }));
    assert.equal(res.stats.tasksAdded, 1);
    await assert.rejects(c.push(snap("claude", {}), { ifMatch: '"stale"' }), e => e.status === 412);
    assert.equal((await c.health()).ok, true);
    assert.ok(calls.every(n => n === "Trellis Sync"));
  });
});
