"use strict";
/* Before-write hook (Taskwarrior on-add / on-modify hooks, wave B item 7). Test ids TWH-xx.
   One optional URL per account, off by default; REST / MCP / CalDAV writes send their new and changed tasks to it before
   they are stored; it may change them or reject the write; round 3 (bug 6): a hook that gives no 2xx answer within the
   write's deadline (3 s) refuses the write (503), any other 2xx answer lets it through; the address passes the webhook
   SSRF guard. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");

function hookServer() {
  const got = []; let mode = "ok";
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const json = (() => { try { return JSON.parse(body); } catch { return null; } })(); got.push({ headers: req.headers, body, json });
      const reply = o => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      if (mode === "reject") return reply({ reject: "no tasks on Sundays" });
      if (mode === "change") return reply({ tasks: (json.changes || []).map(c => ({ id: c.task.id, title: c.task.title.toUpperCase(), tags: ["hooked"] })) });
      if (mode === "slow") return setTimeout(() => reply({ reject: "too late" }), 3600);
      if (mode === "error") { res.writeHead(500); return res.end("boom"); }
      if (mode === "garbage") { res.writeHead(200); return res.end("not json"); }
      res.writeHead(204); res.end();
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, got, mode: m => { mode = m; }, close: () => new Promise(c => server.close(c)) })));
}

describe("TWH before-write hook", () => {
  let h, hk;
  before(async () => { hk = await hookServer(); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" }); });
  after(async () => { await h.close(); await hk.close(); });

  test("TWH-01 off by default: writes go straight through and nothing is called", async () => {
    const g = await h.api("GET", "/v1/hooks/before"); assert.equal(g.status, 200); assert.equal(g.json.before, null);
    const r = await h.api("POST", "/v1/tasks", { body: { title: "Plain" } }); assert.equal(r.status, 201); assert.equal(hk.got.length, 0);
  });
  test("TWH-02 set up: a signing secret is shown once; the call carries the new task and its signature", async () => {
    const s = await h.api("PUT", "/v1/hooks/before", { body: { url: hk.base + "/before" } });
    assert.equal(s.status, 200); assert.equal(s.json.before.url, hk.base + "/before"); assert.match(s.json.secrets.before, /^whsec_/);
    hk.mode("ok");
    const r = await h.api("POST", "/v1/tasks", { body: { title: "Call Ana" } }); assert.equal(r.status, 201);
    const call = hk.got[hk.got.length - 1];
    assert.equal(call.json.event, "beforeWrite"); assert.equal(call.json.changes[0].event, "beforeAdd"); assert.equal(call.json.changes[0].task.title, "Call Ana"); assert.equal(call.json.changes[0].old, null);
    const ts = call.headers["x-trellis-timestamp"]; const want = "sha256=" + crypto.createHmac("sha256", s.json.secrets.before).update(`${ts}.${call.body}`).digest("hex");
    assert.equal(call.headers["x-trellis-signature"], want, "HMAC-SHA-256 like the outgoing webhooks");
    const again = await h.api("GET", "/v1/hooks/before"); assert.equal(again.json.before.secret, undefined, "the secret is never shown again");
  });
  test("TWH-03 the hook can change a task before it is stored, and sees the old copy on a change", async () => {
    hk.mode("change");
    const r = await h.api("POST", "/v1/tasks", { body: { title: "write report" } });
    assert.equal(r.status, 201); assert.equal(r.json.title, "WRITE REPORT"); assert.deepEqual(r.json.tags, ["hooked"]);
    hk.mode("ok");
    const p = await h.api("PATCH", "/v1/tasks/" + r.json.id, { body: { priority: 3 } }); assert.equal(p.status, 200);
    const call = hk.got[hk.got.length - 1]; assert.equal(call.json.changes[0].event, "beforeModify"); assert.equal(call.json.changes[0].old.priority, 0); assert.equal(call.json.changes[0].task.priority, 3);
  });
  test("TWH-04 the hook can reject a write: 409 and nothing is stored", async () => {
    hk.mode("reject");
    const r = await h.api("POST", "/v1/tasks", { body: { title: "Sunday job" } });
    assert.equal(r.status, 409); assert.match(r.json.error, /before-write hook/); assert.equal(r.json.reason, "no tasks on Sundays");
    hk.mode("ok");
    const l = await h.api("GET", "/v1/tasks?query=Sunday"); assert.equal(l.json.total, 0);
  });
  test("TWH-05 round 3 (bug 6): a slow or failing hook refuses the write within the deadline; a garbled 2xx answer refuses it (R12: fail closed)", async () => {
    for (const [m, want] of [["slow", 503], ["error", 503], ["garbage", 409]]) {
      hk.mode(m); const t0 = Date.now();
      const r = await h.api("POST", "/v1/tasks", { body: { title: "Through " + m } });
      assert.equal(r.status, want, m + " " + r.text); assert.ok(Date.now() - t0 < 3500, m + " answered within the deadline");
      const l = await h.api("GET", "/v1/tasks?query=" + encodeURIComponent("Through " + m)); assert.equal(l.json.total, want === 201 ? 1 : 0, m + ": stored only when the hook answered");
      if (want === 503) assert.match(r.json.error, /did not answer/);
    }
    const g = await h.api("GET", "/v1/hooks/before"); assert.equal(g.json.before.lastResult, "rejected");
    hk.mode("ok");
  });
  test("TWH-06 SSRF guard: a private address is refused unless the operator allows it; turning it off stops the calls", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      const bad = await h2.api("PUT", "/v1/hooks/before", { body: { url: hk.base + "/before" } });
      assert.equal(bad.status, 400); assert.match(bad.json.error, /private network/);
      const bad2 = await h2.api("PUT", "/v1/hooks/before", { body: { url: "file:///etc/passwd" } }); assert.equal(bad2.status, 400);
    } finally { await h2.close(); }
    const off = await h.api("DELETE", "/v1/hooks/before"); assert.equal(off.json.before, null);
    const n = hk.got.length; const r = await h.api("POST", "/v1/tasks", { body: { title: "After off" } }); assert.equal(r.status, 201); assert.equal(hk.got.length, n);
  });
  test("TWH-07 MCP writes (capture) go through the hook too", async () => {
    await h.api("PUT", "/v1/hooks/before", { body: { url: hk.base + "/before" } }); hk.mode("reject");
    const g = await h.api("POST", "/v1/mcp-url"); const mcpPath = g.json.mcp.path;
    const r = await fetch(h.base + mcpPath, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "trellis_capture", arguments: { text: "From MCP" } } }) });
    const txt = await r.text(); assert.ok(/before-write hook|no tasks on Sundays/.test(txt), txt.slice(0, 300));
    hk.mode("ok"); await h.api("DELETE", "/v1/hooks/before");
    const l = await h.api("GET", "/v1/tasks?query=From%20MCP"); assert.equal(l.json.total, 0);
  });
});
