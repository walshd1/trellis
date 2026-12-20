"use strict";
/**
 * Every route family through the routing proxy reaches the node that holds the library (package o-scale; src/cluster/
 * proxy.js header). Two nodes; the library under test lives on node 2 (not the node the map was built from), so a request
 * that reached the wrong node would answer 401 / 404. Each answer carries X-Trellis-Node (set by the node on proxied
 * requests). Helpers: test/o-cluster-helpers.js.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const H = require("./o-cluster-helpers");
const { api, waitUntil, snapWith, fs, path } = H;

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const pubKey = () => crypto.createECDH("prime256v1").generateKeys().toString("base64url");

test("o-cluster-routes: every route family", { timeout: 180000 }, async t => {
  const c = await H.startCluster({ nodes: 2, envNode: { TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0" } });
  t.after(() => c.stop());
  const [L1] = c.tokens[0], [L2] = c.tokens[1];
  const P = c.proxy.base;
  const node = r => r.headers.get("x-trellis-node");
  assert.equal((await api(P, "PUT", "/v1/data", { token: L2, body: snapWith("t1", "on node 2") })).status, 200);
  assert.equal((await api(P, "PUT", "/v1/data", { token: L1, body: snapWith("t0", "on node 1") })).status, 200);

  await t.test("O-RT-01 bearer library token, and HTTP Basic for CalDAV (password or user name)", async () => {
    const r = await api(P, "GET", "/v1/data", { token: L2 }); assert.equal(r.status, 200); assert.equal(node(r), "n2");
    for (const cred of ["x:" + L2, L2 + ":"]) {
      const d = await fetch(P + "/dav/", { method: "PROPFIND", headers: { Authorization: "Basic " + Buffer.from(cred).toString("base64"), Depth: "0" } });
      assert.ok(d.status < 400, "CalDAV " + d.status); assert.equal(node(d), "n2");
    }
  });

  await t.test("O-RT-02 secrets in paths: calendar feed, MCP, e-mail in, incoming webhook", async () => {
    const cal = await api(P, "POST", "/v1/calendar-feed", { token: L2 }); assert.equal(cal.status, 201);
    const g = await fetch(P + cal.json.calendar.path); assert.equal(g.status, 200); assert.equal(node(g), "n2");
    const mcp = await api(P, "POST", "/v1/mcp-url", { token: L2 }); assert.equal(mcp.status, 201);
    const m = await api(P, "POST", mcp.json.mcp.path, { token: null, body: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } } }, headers: { Accept: "application/json, text/event-stream" } });
    assert.equal(m.status, 200, m.text); assert.equal(node(m), "n2");
    const em = await api(P, "POST", "/v1/email-in", { token: L2 }); assert.equal(em.status, 201);
    const e = await api(P, "POST", em.json.email.path, { token: null, body: { from: "a@example.org", subject: "From mail", text: "body" } });
    assert.ok(e.status === 201 || e.status === 200, e.text); assert.equal(node(e), "n2");
    const hk = await api(P, "POST", "/v1/hooks/incoming", { token: L2, body: { label: "ci" } }); assert.equal(hk.status, 201, hk.text);
    const h = await api(P, "POST", new URL(hk.json.url).pathname, { token: null, body: { title: "From a webhook" } });
    assert.ok(h.status < 400, h.text); assert.equal(node(h), "n2");
  });

  await t.test("O-RT-03 published pages by slug hash", async () => {
    const pb = await api(P, "POST", "/v1/publish", { token: L2, body: { kind: "form", ref: "x", title: "Ask", doc: { fields: [{ label: "Question", type: "text", required: true }] } } });
    assert.equal(pb.status, 201, pb.text);
    await waitUntil(async () => (await fetch(P + pb.json.path)).status === 200, 10000, "the published page through the proxy");
    const g = await fetch(P + pb.json.path); assert.equal(node(g), "n2");
    const miss = await fetch(P + "/p/" + "A".repeat(30)); assert.equal(miss.status, 404);
  });

  await t.test("O-RT-04 shared spaces: member token and join by space id", async () => {
    const sp = await api(P, "POST", "/v1/spaces", { token: L2, body: { name: "Family", node: "dev1", memberName: "Olive" } });
    assert.equal(sp.status, 201, sp.text);
    await waitUntil(async () => (await c.ctl("GET", "/cluster/status")).json.nodes.find(n => n.id === "n2").libraries >= 2, 10000, "the space is placed on node 2");
    const g = await api(P, "GET", `/v1/spaces/${sp.json.spaceId}`, { token: sp.json.token }); assert.equal(g.status, 200, g.text); assert.equal(node(g), "n2");
    const inv = await api(P, "POST", `/v1/spaces/${sp.json.spaceId}/invites`, { token: sp.json.token, body: { role: "editor", mode: "approve" } });
    assert.equal(inv.status, 201, inv.text);
    const j = await api(P, "POST", "/v1/join", { token: null, body: { spaceId: sp.json.spaceId, secret: inv.json.secret, name: "Joiner", node: "jn1" } });
    assert.equal(j.status, 201, j.text); assert.equal(node(j), "n2");
  });

  await t.test("O-RT-05 device pairing: request, poll, claim on a library held by another node (hand-over)", async () => {
    // the new device's request lands on some node; the claim comes from library 1's or 2's device: whichever node is the
    // other one forces a hand-over
    const rq = await api(P, "POST", "/v1/devices/pair-request", { token: null, body: { pub: pubKey(), name: "New phone", platform: "test" } });
    assert.equal(rq.status, 201, rq.text);
    const at = node(rq);
    const poll = await api(P, "GET", "/v1/devices/pair-request/" + rq.json.id, { token: null, headers: { "X-Pair-Secret": rq.json.secret } });
    assert.equal(poll.status, 200); assert.equal(node(poll), at);
    const lib = at === "n1" ? L2 : L1; const other = at === "n1" ? "n2" : "n1";
    const cl = await api(P, "POST", "/v1/devices/pair/claim", { token: lib, body: { code: rq.json.code, pub: pubKey() } });
    assert.equal(cl.status, 200, cl.text); assert.equal(node(cl), other, "the claim ran on the library's node");
    const poll2 = await api(P, "GET", "/v1/devices/pair-request/" + rq.json.id, { token: null, headers: { "X-Pair-Secret": rq.json.secret } });
    assert.equal(poll2.status, 200, poll2.text); assert.equal(node(poll2), other, "the new device follows its request");
    assert.equal(poll2.json.state, "claimed");
  });

  await t.test("O-RT-06 push action token: routed by the namespace inside it (the node checks the signature)", async () => {
    const body = Buffer.from(JSON.stringify([sha(L2), "t1", Date.now() + 1e6])).toString("base64url");
    const r = await fetch(P + `/push/action/${body}.${"A".repeat(24)}`, { method: "POST" });
    assert.equal(node(r), "n2"); assert.ok(r.status >= 400 && r.status < 500, "a bad signature is refused by the node: " + r.status);
  });

  await t.test("O-RT-07 the proxy's own answers: /health, /ready; other paths go to a ready node", async () => {
    const h = await api(P, "GET", "/health", { token: null }); assert.equal(h.json.component, "proxy");
    const rd = await api(P, "GET", "/ready", { token: null }); assert.equal(rd.status, 200); assert.equal(rd.json.nodesReady, 2);
    const s = await fetch(P + "/no-such-file.txt"); assert.ok(s.status < 500); assert.ok(["n1", "n2"].includes(node(s)));
    assert.ok(fs.existsSync(path.join(c.nodes[1].dataDir, sha(L2))));
  });
});
