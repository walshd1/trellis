"use strict";
/**
 * Cluster operations (package o-scale; docs/OPERATIONS.md "Cluster"): the write pause's time-out and event streams across
 * a move, rebalance and its rate limit, drain and node removal, map versions and the control node's audit chain, the
 * index on a miss and its rebuild at proxy start, per-address limits at the proxy, header spoofing refused (proxy and
 * node), failover to a node's standby behind the proxy, SIGTERM drain of the proxy. Helpers: test/o-cluster-helpers.js.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { spawnSync } = require("node:child_process");
const H = require("./o-cluster-helpers");
const { api, waitUntil, snapWith, fs, path, NODE_TOKEN } = H;

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const SERVER = path.join(__dirname, "..", "src", "server.js");

/** Open an event stream through base → {chunks, node, closed: Promise, close()}. */
function openStream(base, token) {
  return new Promise((resolve, reject) => {
    const req = http.get(base + "/v1/events", { headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" } }, res => {
      const s = { status: res.statusCode, node: res.headers["x-trellis-node"], chunks: [], closed: null, close: () => req.destroy() };
      s.closed = new Promise(r => { res.on("end", r); res.on("close", r); res.on("error", r); });
      res.setEncoding("utf8"); res.on("data", d => s.chunks.push(d));
      resolve(s);
    });
    req.on("error", reject);
  });
}

test("o-cluster-ops A: write pause, streams across a move, rebalance, drain, map history and audit", { timeout: 240000 }, async t => {
  const c = await H.startCluster({
    nodes: 2, tokens: [[H.libToken(1), H.libToken(3), H.libToken(4)], [H.libToken(2)]],
    envNode: { TRELLIS_CLUSTER_PAUSE_MS: "800", TRELLIS_TEST_SLOW_FINAL_MS: "2500" }, nodeArgs: ["--require", require.resolve("./o-cluster-slow-final")],
    envControl: { TRELLIS_CONTROL_REBALANCE_MIN_MS: "60000" },
  });
  t.after(() => c.stop());
  const P = c.proxy.base; const L1 = H.libToken(1);
  for (const i of [1, 3, 4, 2]) assert.equal((await api(P, "PUT", "/v1/data", { token: H.libToken(i), body: snapWith("t" + i, "lib " + i) })).status, 200);
  // a node reports a new library's placement to the control node after its first write, asynchronously (src/cluster/node.js
  // reportPlacement: a 50 ms batch, then the request): a move or a drain only sees placed libraries, so wait for all four
  // (CI: four fast PUTs, then O-OP-01's move of an unplaced L1 answered 404, and O-OP-03's drain found n2 "empty")
  await waitUntil(async () => { const m = (await c.ctl("GET", "/cluster/map")).json.map; return [1, 2, 3, 4].every(i => m.ns[sha(H.libToken(i))] === (i === 2 ? "n2" : "n1")); }, 10000, "the four libraries are placed");

  await t.test("O-OP-01 the write pause ends in 503 + Retry-After within the pause; event streams end with a retry hint and reconnect on the new node", async () => {
    const s1 = await openStream(P, L1);
    assert.equal(s1.status, 200); assert.equal(s1.node, "n1");
    const mv = await c.ctl("POST", "/cluster/moves", { prefix: sha(L1), to: "n2" });
    assert.equal(mv.status, 200, mv.text);
    // wait for the freeze (the final copy is slowed to 2.5 s; the pause is 0.8 s)
    await waitUntil(async () => (await c.ctl("GET", "/cluster/moves")).json.queue.some(m => m.phase === "final"), 20000, "the move reached its final copy");
    await new Promise(r => setTimeout(r, 200));
    const t0 = Date.now();
    const w = await api(P, "POST", "/v1/tasks", { token: L1, body: { title: "during the pause" } });
    const took = Date.now() - t0;
    assert.equal(w.status, 503, w.text); assert.equal(w.headers.get("retry-after"), "1");
    assert.ok(took < 2000, "the request waited at most about the pause (" + took + " ms)");
    await s1.closed;
    assert.match(s1.chunks.join(""), /retry: 1000/, "the stream ended with a retry hint");
    const done = await H.waitMoves(c, 30000);
    assert.equal(done.done[0].phase, "done", JSON.stringify(done.done[0]));
    const s2 = await openStream(P, L1);
    assert.equal(s2.status, 200); assert.equal(s2.node, "n2", "the device reconnects to the new node");
    assert.equal((await api(P, "POST", "/v1/tasks", { token: L1, body: { title: "after the move" } })).status, 201);
    await waitUntil(() => /event: changed|"changed"|data:/.test(s2.chunks.join("").split("hello")[1] || ""), 5000, "the new node's stream sees the write");
    s2.close();
  });

  await t.test("O-OP-02 rebalance moves at most --max-moves libraries and is rate-limited", async () => {
    const before = (await c.ctl("GET", "/cluster/status")).json.nodes;
    const r = await c.ctl("POST", "/cluster/rebalance", { maxMoves: 1 });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.json.planned.length <= 1);
    const again = await c.ctl("POST", "/cluster/rebalance", { maxMoves: 1 });
    assert.equal(again.status, 429); assert.equal(again.json.code, "rate_limited"); assert.ok(Number(again.headers.get("retry-after")) > 0);
    if (r.json.planned.length) await H.waitMoves(c, 30000);
    const after = (await c.ctl("GET", "/cluster/status")).json.nodes;
    const sum = l => l.reduce((a, n) => a + n.libraries, 0);
    assert.equal(sum(after), sum(before), "no library lost or doubled in the map");
  });

  await t.test("O-OP-03 drain empties a node; it can then be removed; every library still answers", async () => {
    const d = await c.ctl("POST", "/cluster/drain", { node: "n2" });
    assert.equal(d.status, 200, d.text);
    await waitUntil(async () => { const s = (await c.ctl("GET", "/cluster/status")).json; return s.queue.length === 0 && s.nodes.find(n => n.id === "n2").libraries === 0; }, 60000, "node 2 drained");
    for (const i of [1, 2, 3, 4]) { const r = await api(P, "GET", "/v1/data", { token: H.libToken(i) }); assert.equal(r.status, 200, "library " + i); assert.equal(r.headers.get("x-trellis-node"), "n1"); assert.ok(r.json.tasks["t" + i], "library " + i + " kept its data"); }
    const st = (await c.ctl("GET", "/cluster/status")).json;
    assert.equal(st.nodes.find(n => n.id === "n2").state, "draining");
    const rm = await c.ctl("DELETE", "/cluster/nodes/n2"); assert.equal(rm.status, 200, rm.text);
    const rm1 = await c.ctl("DELETE", "/cluster/nodes/n1"); assert.equal(rm1.status, 409, "a node with libraries cannot be removed");
  });

  await t.test("O-OP-04 every map change has a version and is in the history; the control node's audit chain verifies", async () => {
    const s0 = (await c.ctl("GET", "/cluster/status")).json.version;
    const w = await c.ctl("POST", "/cluster/weight", { ns: sha(L1), weight: 3 });
    assert.equal(w.json.version, s0 + 1);
    const h = (await c.ctl("GET", "/cluster/history?n=500")).json.history;
    const versions = h.map(o => o.version);
    assert.deepEqual(versions, [...versions].sort((a, b) => b - a), "newest first, strictly ordered");
    assert.equal(new Set(versions).size, versions.length);
    for (const op of ["ns.weight", "node.remove", "ns.set", "move.start", "move.end", "node.set"]) assert.ok(h.some(o => o.op === op), op + " in the history");
    assert.ok(h.every(o => typeof o.at === "string"));
    const v = spawnSync(process.execPath, [SERVER, "audit", "verify", "--data-dir", c.control.dataDir], { encoding: "utf8", env: { PATH: process.env.PATH } });
    assert.equal(v.status, 0, v.stdout + v.stderr);
    const audit = fs.readFileSync(path.join(c.control.dataDir, "_audit.log"), "utf8");
    for (const ev of ["cluster.map", "cluster.move", "cluster.drain", "cluster.rebalance", "cluster.init", "cluster.leader"]) assert.match(audit, new RegExp(`"event":"${ev.replace(".", "\\.")}"`), ev);
    // the map survives a restart of the control node (snapshot + log)
    const m1 = (await c.ctl("GET", "/cluster/map")).json.map;
    await c.control.stop("SIGTERM");
    const c2 = await H.spawnProc(["control"], { TRELLIS_CONTROL_DATA_DIR: c.control.dataDir, TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_CONTROL_LOCK_TTL_MS: "3000" }, { port: c.control.port, readyPath: "/ready", okStatus: s => s === 200 });
    c.control.proc = c2.proc; c.control.stop = c2.stop;
    const m2 = (await c.ctl("GET", "/cluster/map")).json.map;
    assert.deepEqual(m2.ns, m1.ns); assert.equal(m2.version, m1.version);
  });
});

test("o-cluster-ops B: index miss and rebuild, per-address limits, header spoofing", { timeout: 180000 }, async t => {
  const c = await H.startCluster({ nodes: 2 });
  t.after(() => c.stop());
  const P = c.proxy.base; const [L1] = c.tokens[0]; const [L2] = c.tokens[1];
  const extra = [];
  t.after(async () => { for (const p of extra) await p.stop("SIGKILL"); });
  const proxyEnv = e => Object.assign({ TRELLIS_PROXY_MAP: "control", TRELLIS_PROXY_CONTROL_URL: c.control.base, TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_PROXY_HEALTH_MS: "300" }, e);
  assert.equal((await api(P, "PUT", "/v1/data", { token: L2, body: snapWith("a", "a") })).status, 200);

  await t.test("O-OP-05 a secret no index holds yet is found by asking the nodes, then cached", async () => {
    const lp = await H.spawnProc(["proxy"], proxyEnv({ TRELLIS_PROXY_INDEX: "lookup" }), { readyPath: "/ready", okStatus: s => s === 200 }); extra.push(lp);
    const tk = await api(P, "POST", "/v1/api-tokens", { token: L2, body: { label: "x", scopes: ["read"] } });
    const h0 = (await api(lp.base, "GET", "/health")).json;
    assert.equal(h0.indexEntries, 0, "the lookup-only proxy follows no index");
    const r = await api(lp.base, "GET", "/v1/tasks", { token: tk.json.token }); assert.equal(r.status, 200); assert.equal(r.headers.get("x-trellis-node"), "n2");
    const h1 = (await api(lp.base, "GET", "/health")).json; assert.equal(h1.lookupMisses, h0.lookupMisses + 1);
    await api(lp.base, "GET", "/v1/tasks", { token: tk.json.token });
    assert.equal((await api(lp.base, "GET", "/health")).json.lookupMisses, h1.lookupMisses, "cached after the first lookup");
  });

  await t.test("O-OP-06 the index is rebuilt from the nodes when a proxy starts", async () => {
    const before = (await api(P, "GET", "/health")).json.indexEntries;
    assert.ok(before >= 1);
    const p2 = await H.spawnProc(["proxy"], proxyEnv({}), { readyPath: "/ready", okStatus: s => s === 200 }); extra.push(p2);
    await waitUntil(async () => (await api(p2.base, "GET", "/health")).json.indexEntries === before, 10000, "the new proxy holds the same index");
  });

  await t.test("O-OP-07 per-address limits at the proxy: unknown tokens and failed sign-ins (per client address)", async () => {
    const lp = await H.spawnProc(["proxy"], proxyEnv({ TRELLIS_PROXY_TRUSTED_HOPS: "1", TRELLIS_PROXY_UNKNOWN_MAX: "3", TRELLIS_PROXY_AUTH_FAIL_MAX: "2" }), { readyPath: "/ready", okStatus: s => s === 200 }); extra.push(lp);
    const as = ip => ({ "X-Forwarded-For": ip });
    const bad = i => "unknown-token-" + i + "-0123456789abcdef";
    assert.equal((await api(lp.base, "GET", "/v1/tasks", { token: bad(1), headers: as("10.9.0.1") })).status, 401);
    assert.equal((await api(lp.base, "GET", "/v1/tasks", { token: bad(2), headers: as("10.9.0.1") })).status, 401);
    const third = await api(lp.base, "GET", "/v1/tasks", { token: bad(3), headers: as("10.9.0.1") });
    assert.equal(third.status, 429); assert.equal(third.json.code, "auth_fail"); assert.ok(Number(third.headers.get("retry-after")) > 0);
    assert.equal((await api(lp.base, "GET", "/v1/tasks", { token: L1, headers: as("10.9.0.1") })).status, 429, "the address is locked out for every token");
    assert.equal((await api(lp.base, "GET", "/v1/tasks", { token: L1, headers: as("10.9.0.2") })).status, 200, "another address is not");
    // unknown tokens on a secret route (no node answers 401 there: 404) count separately
    for (let i = 0; i < 3; i++) await fetch(lp.base + "/calendar/" + "x".repeat(20) + i + ".ics", { headers: as("10.9.0.3") });
    const r = await fetch(lp.base + "/calendar/" + "y".repeat(22) + ".ics", { headers: as("10.9.0.3") });
    assert.equal(r.status, 429);
  });

  await t.test("O-OP-08 header spoofing: a client's X-Trellis-Client-IP / node token never reaches a node as trusted", async () => {
    // through the proxy (no trusted hops): the node sees the proxy's idea of the client, not the header
    await api(P, "GET", "/v1/tasks", { token: "spoof-unknown-token-0123456789", headers: { "X-Trellis-Client-IP": "203.0.113.77", "X-Forwarded-For": "203.0.113.78" } });
    // straight to a node: a wrong node token is refused and audited; the client address header without it is ignored
    const n1 = c.nodes[0].base;
    const wrong = await api(n1, "GET", "/v1/tasks", { token: L1, headers: { "X-Trellis-Node-Token": "x".repeat(40) } });
    assert.equal(wrong.status, 403); assert.equal(wrong.json.code, "bad_node_token");
    await api(n1, "GET", "/v1/tasks", { token: "spoof-unknown-token-abcdefghij", headers: { "X-Trellis-Client-IP": "198.51.100.9" } });
    assert.equal((await api(n1, "GET", "/_cluster/status", { token: null })).status, 404, "the internal API does not exist without the token");
    assert.equal((await api(n1, "GET", "/_cluster/status", { token: "y".repeat(40) })).status, 403);
    assert.equal((await api(n1, "GET", "/admin/api/libraries", { token: null, headers: { "X-Trellis-Admin-Actor": "root" } })).status, 401, "the admin actor header alone opens nothing");
    const auditText = () => c.nodes.map(n => { try { return fs.readFileSync(path.join(n.dataDir, "_audit.log"), "utf8"); } catch (e) { return ""; } }).join("");
    await waitUntil(() => /"event":"cluster\.token\.fail"/.test(auditText()), 10000, "the bad node token was audited");
    const audits = auditText();
    assert.doesNotMatch(audits, /203\.0\.113|198\.51\.100/, "no spoofed address was believed");
  });
});

test("o-cluster-ops C: failover to a node's standby behind the proxy; SIGTERM drain", { timeout: 180000 }, async t => {
  const REPLICA = "replica-token-0123456789-abcdefghijklmnop";
  const c = await H.startCluster({ nodes: 1, envNode: { TRELLIS_SYNC_REPLICA_TOKEN: REPLICA } });
  t.after(() => c.stop());
  const P = c.proxy.base; const [L1] = c.tokens[0]; const n1 = c.nodes[0];
  assert.equal((await api(P, "PUT", "/v1/data", { token: L1, body: snapWith("f1", "before failover") })).status, 200);
  const sbDir = H.tmpDir("standby");
  const sb = await H.spawnProc(["standby"], { TRELLIS_SYNC_TOKENS: L1, TRELLIS_SYNC_DATA_DIR: sbDir, TRELLIS_SYNC_REPLICA_FROM: n1.base, TRELLIS_SYNC_REPLICA_TOKEN: REPLICA, TRELLIS_NODE_ID: "n1", TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_NODE_CONTROL_URL: c.control.base, TRELLIS_SYNC_PEER_CHECK_MS: "0" });
  t.after(() => sb.stop("SIGKILL"));

  await t.test("O-OP-09 the proxy routes to the standby once it is promoted (no address change)", async () => {
    assert.equal((await c.ctl("POST", "/cluster/nodes/n1", { standby: sb.base })).status, 200);
    await waitUntil(async () => { const r = await api(sb.base, "GET", "/health", { token: null }); return r.json && r.json.role === "standby"; }, 10000);
    await waitUntil(async () => { const s = (await c.ctl("GET", "/cluster/status")).json.nodes[0]; return s.health && s.health.ready; }, 10000);
    // the standby has the data written before the failover (a fixed 1.5 s was not always enough on a loaded runner)
    await waitUntil(() => { try { return fs.readFileSync(path.join(sbDir, sha(L1), "data.json"), "utf8").includes("before failover"); } catch (e) { return false; } }, 30000, "the standby caught up");
    await n1.stop("SIGKILL");
    const down = await api(P, "GET", "/v1/data", { token: L1 });
    assert.equal(down.status, 503, "no ready member: 503"); assert.ok(down.headers.get("retry-after"));
    const pr = await api(sb.base, "POST", "/admin/api/ha/promote", { token: null }); // not allowed without an admin: use the signal
    assert.ok(pr.status >= 400);
    sb.proc.kill("SIGUSR2");
    await waitUntil(async () => (await api(P, "GET", "/v1/data", { token: L1 })).status === 200, 20000, "the promoted standby serves through the proxy");
    const d = await api(P, "GET", "/v1/data", { token: L1 });
    assert.ok(d.json.tasks.f1, "the data written before the failover is there");
    assert.equal((await api(P, "POST", "/v1/tasks", { token: L1, body: { title: "after failover" } })).status, 201);
  });

  await t.test("O-OP-10 SIGTERM: the proxy stops taking requests, ends event streams with a retry hint, exits 0", async () => {
    const s = await openStream(P, L1); assert.equal(s.status, 200);
    const code = c.proxy.stop("SIGTERM");
    await s.closed;
    assert.match(s.chunks.join(""), /retry: 2000/);
    assert.equal(await code, 0, "exit 0");
    await assert.rejects(fetch(P + "/health"), "no longer listening");
  });
});

test("o-cluster-ops D: O-OP-11 open event streams never fill the proxy's pooled connections to a node", { timeout: 120000 }, async t => {
  const c = await H.startCluster({ nodes: 1, tokens: [[H.libToken(1), H.libToken(2)]], envProxy: { TRELLIS_PROXY_MAX_SOCKETS: "2" } });
  t.after(() => c.stop());
  const P = c.proxy.base;
  const streams = [];
  t.after(() => streams.forEach(s => s.close()));
  for (let i = 0; i < 5; i++) { const s = await openStream(P, H.libToken(1 + (i % 2))); assert.equal(s.status, 200); streams.push(s); }
  // five streams are open through a pool of two sockets; ordinary requests still go through at once
  const t0 = Date.now();
  const rs = await Promise.all([1, 2, 1, 2].map(i => api(P, "GET", "/v1/tasks", { token: H.libToken(i) })));
  for (const r of rs) assert.equal(r.status, 200, r.text);
  assert.ok(Date.now() - t0 < 5000, "not queued behind the streams");
});

test("o-cluster-ops F: O-OP-13 a device credential minted for a library not in the map yet routes to its node at once", { timeout: 120000 }, async t => {
  // eight libraries configured on node 1 only, none written yet: the ring would send about half of them to node 2
  const libs = Array.from({ length: 8 }, (_, i) => H.libToken(20 + i));
  const c = await H.startCluster({ nodes: 2, tokens: [libs, [H.libToken(99)]] });
  t.after(() => c.stop());
  const P = c.proxy.base;
  for (const lib of libs) {
    const d = { id: crypto.randomBytes(16).toString("base64url"), credential: "tdv_" + crypto.randomBytes(32).toString("base64url"), name: "Phone", platform: "test" };
    const reg = await api(P, "POST", "/v1/devices", { token: lib, body: d });
    assert.equal(reg.status, 201, reg.text);
    const r = await api(P, "PUT", "/v1/data", { token: d.credential, body: snapWith("t", "first sync") });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.headers.get("x-trellis-node"), "n1", "served by the node that holds the library");
  }
});

test("o-cluster-ops E: O-OP-12 a token is called unknown only when every node answered (a node down: 503, not 401)", { timeout: 120000 }, async t => {
  const c = await H.startCluster({ nodes: 2 });
  t.after(() => c.stop());
  const P = c.proxy.base; const L2 = "o-op-12-a-token-no-node-has-0123456789"; // node 2 could have minted it
  await c.nodes[1].stop("SIGKILL");
  await waitUntil(async () => (await fetch(P + "/ready")).status === 200 && (await api(P, "GET", "/v1/tasks", { token: L2 })).status === 503, 15000, "the proxy notices node 2 is gone");
  const r = await api(P, "GET", "/v1/tasks", { token: L2 });
  assert.equal(r.status, 503, "node 2 might hold it: retry later, never 401 (that signs the device out)");
  assert.ok(r.headers.get("retry-after"));
  // once node 2 is marked down, nobody else can hold it: the token is unknown
  assert.equal((await c.ctl("POST", "/cluster/nodes/n2", { state: "down" })).status, 200);
  await waitUntil(async () => (await api(P, "GET", "/v1/tasks", { token: L2 })).status === 401, 15000, "unknown once every live node answered");
  assert.equal((await api(P, "GET", "/v1/tasks", { token: H.libToken(1) })).status, 200, "node 1's library is unaffected");
});
