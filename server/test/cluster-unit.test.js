"use strict";
/**
 * Unit tests of the cluster building blocks (package o-scale): the ring (src/cluster/ring.js), the node map and its
 * validation (map.js), the map store's persistence (control.js createMapStore), the network helpers (net.js: private
 * addresses, the node token's transport rule), the proxy's settings, the store's secrets journal (store.js) and the
 * reading of a base-commit data directory. In process, no servers.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { buildRing } = require("../src/cluster/ring");
const { createMap, validateMap } = require("../src/cluster/map");
const { createMapStore } = require("../src/cluster/control");
const net = require("../src/cluster/net");
const { proxyConfig } = require("../src/cluster/proxy");
const { controlConfig } = require("../src/cluster/control");
const { Store } = require("../src/store");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const tmp = tag => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-ocu-" + tag + "-"));
const TOKEN = "cluster-node-token-0123456789-abcdefghijklmnopqrstuv";

test("O-UN-01 ring: stable, weighted, only active non-dedicated nodes; adding a node moves no placed library", () => {
  const nodes = [{ id: "a", weight: 1, state: "active" }, { id: "b", weight: 1, state: "active" }, { id: "c", weight: 2, state: "active" }, { id: "d", weight: 1, state: "draining" }, { id: "e", weight: 1, state: "active", dedicated: true }];
  const r = buildRing(nodes, 64);
  const counts = {}; for (let i = 0; i < 20000; i++) { const n = r.place(sha("lib" + i)); counts[n] = (counts[n] || 0) + 1; }
  assert.deepEqual(Object.keys(counts).sort(), ["a", "b", "c"]);
  assert.ok(counts.c > counts.a * 1.5 && counts.c < counts.a * 2.6, "weight 2 takes about twice the share: " + JSON.stringify(counts));
  assert.equal(buildRing(nodes, 64).place(sha("x")), r.place(sha("x")), "deterministic");
  assert.equal(buildRing([], 64).place(sha("x")), null);
  // the map keeps a placement when a node joins the ring
  const m = createMap(); m.apply({ op: "node.add", node: "a", set: { url: "http://10.0.0.1:8787" } });
  const ns = sha("lib-1"); m.apply({ op: "ns.place", ns, node: m.placeHome(ns) });
  m.apply({ op: "node.add", node: "b", set: { url: "http://10.0.0.2:8787" } });
  assert.equal(m.lookup(ns), "a");
});

test("O-UN-02 map: operations bump the version, since() lists them, refusals change nothing, validation is strict", () => {
  const m = createMap();
  const a = m.apply({ op: "node.add", node: "n1", set: { url: "https://n1.internal:8787/" } });
  assert.equal(a.version, 1); assert.equal(m.node("n1").url, "https://n1.internal:8787");
  const ns = sha("L");
  m.apply({ op: "ns.place", ns, node: "n1" });
  assert.equal(m.apply({ op: "ns.place", ns, node: "n1" }), null, "placing a placed namespace is a no-op");
  assert.equal(m.version, 2);
  assert.throws(() => m.apply({ op: "node.remove", node: "n1" }), /drain it first/);
  assert.throws(() => m.apply({ op: "ns.set", ns, node: "nope" }), /no node/);
  assert.throws(() => m.apply({ op: "node.add", node: "BAD ID", set: { url: "http://x" } }), /invalid node/);
  assert.throws(() => m.apply({ op: "node.add", node: "n2", set: { url: "http://user:pw@x" } }), /invalid url/);
  assert.equal(m.version, 2, "a refused operation leaves the version");
  m.apply({ op: "node.add", node: "n2", set: { url: "http://10.1.1.1" } });
  m.apply({ op: "move.start", ns, id: "mv_x", from: "n1", to: "n2" });
  assert.throws(() => m.apply({ op: "move.start", ns, id: "mv_y", from: "n1", to: "n2" }), /moving already/);
  m.apply({ op: "ns.set", ns, node: "n2" }); m.apply({ op: "move.end", ns });
  assert.deepEqual(m.since(2).map(o => o.op), ["node.add", "move.start", "ns.set", "move.end"]);
  assert.equal(m.nsCount("n2"), 1); assert.equal(m.nsCount("n1"), 0);
  const copy = createMap(validateMap(JSON.parse(JSON.stringify(m.toJSON()))));
  copy.applyRemote([]); assert.equal(copy.lookup(ns), "n2");
  assert.throws(() => copy.applyRemote([{ op: "ns.weight", ns, weight: 2, version: copy.version + 2 }]), e => e.code === "gap");
  for (const bad of [{ v: 2 }, { v: 1, version: -1 }, { v: 1, version: 1, nodes: { n1: { url: "ftp://x" } } }, { v: 1, version: 1, nodes: {}, ns: { [ns]: "missing" } }, { v: 1, version: 1, nodes: {}, ns: { "../x": "n1" } }]) assert.throws(() => validateMap(bad));
});

test("O-UN-03 the map store: log appended and replayed, snapshot folding, a torn last line ignored", () => {
  const dir = tmp("mapstore");
  let s = createMapStore(dir, null);
  s.commit({ op: "node.add", node: "n1", set: { url: "http://10.0.0.1" } });
  for (let i = 0; i < 10; i++) s.commit({ op: "ns.place", ns: sha("x" + i), node: "n1" });
  s = createMapStore(dir, null);
  assert.equal(s.map.version, 11); assert.equal(s.map.nsCount("n1"), 10);
  s.compact(); s.commit({ op: "ns.weight", ns: sha("x1"), weight: 5 });
  fs.appendFileSync(path.join(dir, "map.log"), '{"op":"ns.pla');
  s = createMapStore(dir, null);
  assert.equal(s.map.version, 12); assert.equal(s.map.weight(sha("x1")), 5);
});

test("O-UN-04 net: private addresses; the node token over plain http only from a private address; constant-time check", () => {
  for (const ip of ["127.0.0.1", "10.2.3.4", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) assert.ok(net.isPrivateIp(ip), ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2001:db8::1", "::ffff:8.8.8.8", "", "nonsense"]) assert.ok(!net.isPrivateIp(ip), ip);
  const req = (addr, encrypted = false) => ({ socket: { remoteAddress: addr, encrypted } });
  assert.ok(net.plainHttpOk(req("10.0.0.5"), {}));
  assert.ok(!net.plainHttpOk(req("203.0.113.5"), {}));
  assert.ok(net.plainHttpOk(req("203.0.113.5", true), {}));
  assert.ok(net.plainHttpOk(req("203.0.113.5"), { cluster: { allowHttp: true } }));
  assert.ok(net.nodeTokenOk(TOKEN, TOKEN)); assert.ok(!net.nodeTokenOk(TOKEN.slice(0, -1) + "x", TOKEN));
  assert.ok(!net.nodeTokenOk("short", "short")); assert.ok(!net.nodeTokenOk(undefined, TOKEN)); assert.ok(!net.nodeTokenOk(TOKEN, ""));
});

test("O-UN-05 settings: the node token is required and long; the map source is required", () => {
  assert.throws(() => proxyConfig({ TRELLIS_PROXY_MAP: "/x.json" }), /TRELLIS_PROXY_NODE_TOKEN/);
  assert.throws(() => proxyConfig({ TRELLIS_PROXY_NODE_TOKEN: "short", TRELLIS_PROXY_MAP: "/x.json" }), /32 to 512/);
  assert.throws(() => proxyConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN }), /TRELLIS_PROXY_MAP/);
  assert.throws(() => proxyConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_PROXY_MAP: "control" }), /CONTROL_URL/);
  const c = proxyConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_PROXY_WITH_CONTROL: "1" });
  assert.equal(c.mapSource, "control"); assert.deepEqual(c.controlUrls, ["http://127.0.0.1:8788"]); assert.equal(c.port, 8787);
  assert.throws(() => controlConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CONTROL_LOCK: "zookeeper" }), /file or k8s-lease/);
  assert.equal(controlConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN }).port, 8788);
  const { clusterConfig } = require("../src/config");
  assert.deepEqual(clusterConfig({}), { cluster: null });
  assert.throws(() => clusterConfig({ TRELLIS_NODE_ID: "Bad Id", TRELLIS_PROXY_NODE_TOKEN: TOKEN }));
  assert.throws(() => clusterConfig({ TRELLIS_NODE_ID: "n1", TRELLIS_PROXY_NODE_TOKEN: "short" }));
  assert.throws(() => clusterConfig({ TRELLIS_NODE_ID: "n1", TRELLIS_PROXY_NODE_TOKEN: TOKEN }), /TRELLIS_SYNC_SERVER_KEY_FILE/); // the shared server key is required
  assert.equal(clusterConfig({ TRELLIS_NODE_ID: "n1", TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_SYNC_SERVER_KEY_FILE: "/run/k.json" }).cluster.pauseMs, 5000);
});

test("O-UN-06 secrets journal: appends past the threshold, survives a reopen and a torn line, compacts; small files stay whole", async () => {
  const dir = tmp("journal");
  const s = new Store(dir, { secretsJournalMin: 10 });
  const ns = sha("lib");
  const made = [];
  for (let i = 0; i < 30; i++) made.push((await s.createSecret(ns, "api", { label: "t" + i, prefix: "tapi_", max: 100 })).secret);
  assert.ok(fs.existsSync(path.join(dir, "_secrets.journal")), "past 10 secrets, changes are appended");
  await s.revokeSecret(ns, "api", (await s.lookupSecret(made[3])).id);
  fs.appendFileSync(path.join(dir, "_secrets.journal"), '{"h":"ab');
  const s2 = new Store(dir, { secretsJournalMin: 10 });
  assert.equal((await s2.lookupSecret(made[29])).ns, ns);
  assert.equal(await s2.lookupSecret(made[3]), null, "a revocation in the journal holds after a reopen");
  assert.equal(s2.secretsOf(ns, "api").length, 29);
  await s2.compactSecrets();
  const s3 = new Store(dir, { secretsJournalMin: 10 });
  assert.equal((await s3.lookupSecret(made[0])).ns, ns);
  const small = tmp("small"); const s4 = new Store(small, {});
  await s4.createSecret(ns, "api", { label: "x", prefix: "tapi_" });
  assert.ok(!fs.existsSync(path.join(small, "_secrets.journal")), "below the threshold the file is rewritten whole, as before");
});

test("O-UN-07 a data directory written by the base commit opens unchanged (secrets, devices, data)", async () => {
  const fx = path.join(__dirname, "..", "..", "app", "test", "fixtures", "upgrade");
  const src = fs.readdirSync(fx).find(f => fs.existsSync(path.join(fx, f, "server-data", "_secrets.json")));
  assert.ok(src, "a base-commit fixture with secrets exists");
  const dir = path.join(fx, src, "server-data");
  const copy = tmp("upgrade"); fs.cpSync(dir, copy, { recursive: true });
  const s = new Store(copy, { secretsJournalMin: 1 });
  const all = await s.loadSecrets();
  const before = Object.keys(all).length;
  assert.ok(before > 0);
  for (const [h, e] of Object.entries(all)) assert.ok(s.secretsOf(e.ns).some(([x]) => x === h), "indexed by namespace");
  // a change goes to the journal (threshold 1); the old file is untouched until compaction, then folded
  const ns = Object.values(all)[0].ns;
  await s.createSecret(ns, "api", { label: "after upgrade", prefix: "tapi_", max: 100 });
  const s2 = new Store(copy, {});
  assert.equal(Object.keys(await s2.loadSecrets()).length, before + 1);
  assert.ok(fs.existsSync(path.join(copy, "_secrets.journal")), "the change went to the journal");
});

test("O-UN-08 stats(): the contract's names on the proxy and the control node (in process)", async () => {
  const dir = tmp("stats");
  const mapFile = path.join(dir, "map.json");
  fs.writeFileSync(mapFile, JSON.stringify({ v: 1, version: 3, nodes: { n1: { url: "http://127.0.0.1:9" } }, ns: {} }));
  const { createProxy } = require("../src/cluster/proxy");
  const p = createProxy({ cfg: proxyConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_PROXY_MAP: mapFile, PORT: "0", TRELLIS_PROXY_HOST: "127.0.0.1" }) });
  await p.start();
  try {
    const s = p.stats();
    assert.deepEqual(Object.keys(s).sort(), ["proxy_index_entries", "proxy_lookup_misses_total", "proxy_map_version", "proxy_move_lag_seconds", "proxy_moves_in_progress", "proxy_node_ready", "proxy_ratelimited_total", "proxy_requests_total", "proxy_sse_connections", "proxy_upstream_errors_total"]);
    assert.equal(s.proxy_map_version, 3); assert.deepEqual(s.proxy_node_ready, { n1: 0 });
    for (const v of Object.values(s)) assert.ok(typeof v === "number" || (v && typeof v === "object"));
  } finally { await p.stop(0); }
  const { createControl } = require("../src/cluster/control");
  const c = createControl({ cfg: controlConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CONTROL_DATA_DIR: tmp("ctl"), TRELLIS_CONTROL_PORT: "0", TRELLIS_CONTROL_HOST: "127.0.0.1" }) });
  await c.start();
  try {
    const s = c.stats();
    assert.deepEqual(Object.keys(s).sort(), ["control_admin_sessions", "control_is_leader", "control_lease_renew_failures_total", "control_nodes"]);
    assert.equal(s.control_is_leader, 1); assert.deepEqual(s.control_nodes, { active: 0, draining: 0, down: 0 });
  } finally { await c.stop(0); }
});

test("O-UN-09 the entry point sizes libuv's thread pool (16; an operator's UV_THREADPOOL_SIZE wins) before any require", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "server.js"), "utf8");
  const at = src.indexOf('if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = "16";');
  assert.ok(at > 0, "the default is set in src/server.js");
  assert.ok(at < src.indexOf("require("), "before the first require (nothing has used the pool yet)");
});

test("O-UN-10 production code reads no test-only environment variable; the slow final copy is an injected hook", () => {
  const src = path.join(__dirname, "..", "src");
  const hits = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith(".js")) fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => { if (/\benv(?:\.|\[["'])[A-Z0-9_]*_TEST_[A-Z0-9_]*/.test(l)) hits.push(path.relative(src, f) + ":" + (i + 1)); }); } };
  walk(src);
  assert.deepEqual(hits, [], "a test seam is an option (e.g. createApp opts.clusterHooks), not an environment variable");
  const { createClusterNode } = require("../src/cluster/node");
  assert.match(String(createClusterNode).slice(0, 400), /hooks = \{\}/, "createClusterNode takes hooks");
});

test("O-UN-11 a move's forward step keeps one error per step: a release that works never hides a failed activate", async () => {
  const { forwardMove } = require("../src/cluster/control");
  const fail = status => Object.assign(new Error("node down " + status), { status });
  /** A fake nodeCall: answers[path] → a function (attempt) returning a value or throwing. */
  const run = async answers => {
    const calls = [];
    const nodeCall = async (id, p) => { const k = p.split("?")[0]; calls.push(id + " " + k); const n = calls.filter(c => c === id + " " + k).length; return answers[k](n); };
    const mv = { id: "mv_test", from: "n1", to: "n2" };
    let err = null; try { await forwardMove({ nodeCall, sleep: async () => {} }, mv, ["a".repeat(64)], 7); } catch (e) { err = e; }
    return { err, calls };
  };
  const ok = () => ({ ok: true });
  // activate fails every time, release works: the move must not be reported as forwarded
  let r = await run({ "/_cluster/move/activate": () => { throw fail(503); }, "/_cluster/move/release": ok });
  assert.ok(r.err, "a failed activate throws"); assert.match(r.err.message, /503/);
  assert.equal(r.calls.filter(c => c.endsWith("activate")).length, 5, "activate tried 5 times");
  assert.equal(r.calls.filter(c => c.endsWith("release")).length, 1, "release still runs");
  // activate works on the third try, release answers 409 (the source followed the map): no error
  r = await run({ "/_cluster/move/activate": n => { if (n < 3) throw fail(502); return {}; }, "/_cluster/move/release": () => { throw fail(409); } });
  assert.equal(r.err, null);
  // activate works, release fails every time: throws
  r = await run({ "/_cluster/move/activate": ok, "/_cluster/move/release": () => { throw fail(500); } });
  assert.ok(r.err); assert.match(r.err.message, /500/);
  assert.deepEqual((await run({ "/_cluster/move/activate": ok, "/_cluster/move/release": ok })).err, null);
});

test("O-UN-12 knownSource accepts only a node the map lists (a move's source address stays inside the roster)", async t => {
  const nodes = [
    { id: "n1", url: "http://10.0.0.1:8787", standby: "http://10.0.0.9:8787" },
    { id: "n2", url: "https://node2.internal:8443" },
    { id: "n3", url: "https://node3.example/cluster" },
  ];
  // a listed node's url, with or without a trailing slash, and a listed standby
  assert.equal(net.knownSource("http://10.0.0.1:8787", nodes), true);
  assert.equal(net.knownSource("http://10.0.0.1:8787/", nodes), true);
  assert.equal(net.knownSource("https://node2.internal:8443", nodes), true);
  assert.equal(net.knownSource("http://10.0.0.9:8787", nodes), true);
  // an address outside the roster (a different host, port or scheme), and malformed or empty input
  assert.equal(net.knownSource("http://10.0.0.1:9999", nodes), false, "a different port is not the same node");
  assert.equal(net.knownSource("https://10.0.0.1:8787", nodes), false, "a different scheme is not the same node");
  assert.equal(net.knownSource("http://169.254.169.254/latest/meta-data/", nodes), false, "an unlisted host is refused");
  assert.equal(net.knownSource("not a url", nodes), false);
  assert.equal(net.knownSource("http://10.0.0.1:8787", []), false, "an empty roster allows nothing");
  assert.equal(net.knownSource("", null), false);
  assert.equal(net.resolveKnownSource("https://NODE3.example:443/cluster///", nodes), "https://node3.example/cluster");
  assert.equal(net.resolveKnownSource("http://10.0.0.9:8787/", nodes), "http://10.0.0.9:8787", "standby resolves to roster URL");
  assert.equal(net.resolveKnownSource("https://node3.example/other", nodes), null, "different path refused");
  const { createNsPuller } = require("../src/cluster/move-pull");
  const ns = "a".repeat(64);
  for (const invalid of ["https://node3.example/cluster?x=1", "https://node3.example/cluster#part",
    "https://node3.example/cluster?", "https://node3.example/cluster#", "https://user:pass@node3.example/cluster",
    "https://@node3.example/cluster", "file:///cluster", "ftp://node3.example/cluster", "https:///node3.example/cluster",
    "not a url", null]) {
    assert.equal(net.resolveKnownSource(invalid, nodes), null, "invalid base rejected");
    assert.throws(() => createNsPuller({ dataDir: ".", from: invalid, token: TOKEN, ns }), { code: "bad_from" });
  }
  const read = t.mock.method(net, "readNdjson", async () => 418);
  const p = createNsPuller({ dataDir: ".", from: "https://NODE3.example:443/cluster///", token: TOKEN, ns });
  await assert.rejects(p.verify(), /manifest answered 418/);
  assert.equal(read.mock.calls[0].arguments[0], "https://node3.example/cluster/v1/replica/manifest?ns=" + ns);
});
