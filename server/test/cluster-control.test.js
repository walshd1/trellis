"use strict";
/**
 * The control node (package o-scale; src/cluster/control.js, lock.js): the file lock, the Kubernetes Lease client against
 * a fake API server (create, renew, take-over after expiry, resourceVersion conflicts, release), hand-over between two
 * control processes on one data directory (kill -9 and SIGTERM), a proxy following whichever replica leads, and the admin
 * API across nodes (merged lists, a library's routes forwarded to its node, cluster status), with an administrator made
 * with `admin create` on the control data directory, and the admin page's Cluster tab (O-CT-05: features, the tab's weight,
 * drain and remove calls, audited; the browser side is app/test/admin-cluster.smoke.js). Helpers: test/cluster-helpers.js.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const H = require("./cluster-helpers");
const { api, waitUntil, snapWith, fs, path, NODE_TOKEN, tmpDir } = H;
const { createFileLock, createLeaseLock } = require("../src/cluster/lock");
const TOTP = require("../src/totp");
const CLI = require("../src/admin-cli");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const sleep = ms => new Promise(r => setTimeout(r, ms));

test("O-CT-01 file lock: one holder, renew, release, take-over after expiry", async () => {
  const f = path.join(tmpDir("lock"), "_control.lock");
  let t = 1e12; const now = () => t; // a fake clock: a slow machine (V8 coverage in CI) cannot expire the lock early
  const a = createFileLock({ file: f, id: "a", url: "http://a", ttlMs: 300, now });
  const b = createFileLock({ file: f, id: "b", url: "http://b", ttlMs: 300, now });
  assert.equal(await a.acquire(), true);
  assert.equal(await b.acquire(), false);
  assert.equal(await a.renew(), true);
  assert.deepEqual((await b.holder()).id, "a");
  await a.release();
  assert.equal(await b.acquire(), true);
  assert.equal(await a.renew(), false, "renew only while holding");
  t += 299;
  assert.equal(await a.acquire(), false, "not yet expired");
  t += 2;
  assert.equal(await a.acquire(), true, "an expired lock is taken over");
  assert.equal(await b.renew(), false);
});

/** A fake Kubernetes API with one namespace's Leases (resourceVersion checked on PUT). */
function fakeK8s() {
  const leases = new Map(); let rv = 1; const seen = { auth: new Set(), conflicts: 0 };
  const server = http.createServer((req, res) => {
    seen.auth.add(req.headers.authorization);
    const m = /^\/apis\/coordination\.k8s\.io\/v1\/namespaces\/trellis\/leases(?:\/([a-z0-9.-]+))?$/.exec(req.url);
    const send = (s, o) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (!m || req.headers.authorization !== "Bearer sa-token-1") return send(m ? 401 : 404, { kind: "Status" });
    let body = ""; req.on("data", d => { body += d; }); req.on("end", () => {
      const name = m[1];
      if (req.method === "GET") { const l = leases.get(name); return l ? send(200, l) : send(404, { kind: "Status", reason: "NotFound" }); }
      const o = JSON.parse(body || "{}");
      if (req.method === "POST") { if (leases.has(o.metadata.name)) return send(409, { reason: "AlreadyExists" }); o.metadata.resourceVersion = String(++rv); leases.set(o.metadata.name, o); return send(201, o); }
      if (req.method === "PUT") {
        const cur = leases.get(name); if (!cur) return send(404, {});
        if (o.metadata.resourceVersion !== cur.metadata.resourceVersion) { seen.conflicts++; return send(409, { reason: "Conflict" }); }
        o.metadata.resourceVersion = String(++rv); leases.set(name, o); return send(200, o);
      }
      send(405, {});
    });
  });
  return { server, leases, seen };
}

test("O-CT-01b file lock: a mutex left by a killed holder is cleared after the lock's lifetime, not after 10 s", async () => {
  const f = path.join(tmpDir("lock-stale"), "_control.lock"), mutex = f + ".mutex";
  const age = ms => { const d = new Date(Date.now() - ms); fs.utimesSync(mutex, d, d); };
  const a = createFileLock({ file: f, id: "a", url: "http://a", ttlMs: 1500 });
  fs.mkdirSync(mutex); age(2000); // as kill -9 inside the mutex leaves it, two seconds ago
  assert.equal(await a.acquire(), true, "the lock is taken although a mutex was left behind, without waiting for it to be 10 s old");
  assert.equal(fs.existsSync(mutex), false);
  // with the default lifetime a mutex of that age may still be in use: it is respected
  const b = createFileLock({ file: f, id: "b", url: "http://b", ttlMs: 15000 });
  fs.mkdirSync(mutex); age(5000);
  assert.equal(await b.acquire(), false, "a 5 s old mutex is not stale for a 15 s lock");
  assert.equal(fs.existsSync(mutex), true); age(10500);
  assert.equal(await b.acquire(), true, "a mutex older than 10 s is cleared; a's lock has expired by now, so b takes it");
  assert.equal(fs.existsSync(mutex), false);
});

test("O-CT-02 Kubernetes Lease client against a fake API server", async () => {
  const k = fakeK8s();
  await new Promise(r => k.server.listen(0, "127.0.0.1", r));
  const dir = tmpDir("sa");
  fs.writeFileSync(path.join(dir, "token"), "sa-token-1\n"); fs.writeFileSync(path.join(dir, "namespace"), "trellis");
  const env = { TRELLIS_K8S_API: `http://127.0.0.1:${k.server.address().port}`, TRELLIS_K8S_TOKEN_FILE: path.join(dir, "token"), TRELLIS_K8S_NAMESPACE_FILE: path.join(dir, "namespace"), TRELLIS_K8S_CA_FILE: path.join(dir, "none") };
  try {
    const a = createLeaseLock({ name: "trellis-control", id: "a", url: "http://a:8788", ttlMs: 1000, env });
    const b = createLeaseLock({ name: "trellis-control", id: "b", url: "http://b:8788", ttlMs: 1000, env });
    assert.equal(await a.acquire(), true, "created");
    assert.equal(k.leases.get("trellis-control").spec.holderIdentity, "a|http://a:8788");
    assert.equal(await b.acquire(), false, "held by a");
    assert.deepEqual(await b.holder(), { id: "a", url: "http://a:8788", expiresAt: (await b.holder()).expiresAt });
    assert.equal(await a.renew(), true);
    // two racing writers: both read the same resourceVersion, only one PUT wins
    await sleep(1100);
    const [ra, rb] = await Promise.all([a.acquire(), b.acquire()]);
    assert.equal(Number(ra) + Number(rb), 1, "exactly one wins a race for an expired lease");
    const winner = ra ? a : b, loser = ra ? b : a;
    assert.equal(await loser.renew(), false);
    await winner.release();
    assert.equal(k.leases.get("trellis-control").spec.holderIdentity, null, "released");
    assert.equal(await loser.acquire(), true, "a released lease is taken at once");
    assert.ok(k.leases.get("trellis-control").spec.leaseTransitions >= 1);
    assert.deepEqual([...k.seen.auth], ["Bearer sa-token-1"], "the mounted token on every call");
    assert.throws(() => createLeaseLock({ name: "Bad_Name", id: "x", env }), /Kubernetes object name/);
  } finally { k.server.close(); }
});

test("O-CT-03 control hand-over on one data directory: kill -9, then SIGTERM; a proxy follows the leader", { timeout: 120000 }, async t => {
  const dir = tmpDir("control-ha");
  const env = { TRELLIS_CONTROL_DATA_DIR: dir, TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_CONTROL_LOCK_TTL_MS: "1500", TRELLIS_CONTROL_HEALTH_MS: "300" };
  const c1 = await H.spawnProc(["control"], env, { readyPath: "/ready", okStatus: s => s === 200 });
  const c2 = await H.spawnProc(["control"], env, { readyPath: "/health" });
  const procs = [c1, c2]; t.after(async () => { for (const p of procs) await p.stop("SIGKILL"); });
  assert.equal((await api(c2.base, "GET", "/ready", { token: null })).status, 503, "the second replica follows");
  const nl = await api(c2.base, "GET", "/cluster/map", { token: NODE_TOKEN });
  assert.equal(nl.status, 503); assert.equal(nl.json.code, "not_leader");
  const node = await H.startNode("n1", { tokens: [H.libToken(1)], controlUrl: c1.base }); procs.push(node);
  assert.equal((await api(c1.base, "POST", "/cluster/init", { token: NODE_TOKEN, body: { node: "n1", url: node.base } })).status, 200);
  const proxy = await H.spawnProc(["proxy"], { TRELLIS_PROXY_MAP: "control", TRELLIS_PROXY_CONTROL_URL: c1.base + "," + c2.base, TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_PROXY_HEALTH_MS: "300", TRELLIS_PROXY_MAP_POLL_MS: "300" }, { readyPath: "/ready", okStatus: s => s === 200 });
  procs.push(proxy);
  assert.equal((await api(proxy.base, "PUT", "/v1/data", { token: H.libToken(1), body: snapWith("x", "x") })).status, 200);
  const refused = await api(c1.base, "GET", "/cluster/status", { token: "wrong-<b>token</b>-0123456789-0123456789" });
  assert.deepEqual([refused.status, refused.headers.get("content-type"), refused.headers.get("x-content-type-options"), /<b>/.test(refused.text)], [403, "application/json; charset=utf-8", "nosniff", false], "an error reply is JSON a browser never reads as a page, and repeats nothing sent");
  const v1 = (await api(c1.base, "GET", "/cluster/status", { token: NODE_TOKEN })).json.version;
  await c1.stop("SIGKILL");
  const t0 = Date.now();
  await waitUntil(async () => (await api(c2.base, "GET", "/ready", { token: null })).status === 200, 10000, "the follower takes over after the lock expires");
  const took = Date.now() - t0;
  assert.ok(took < 5000, "take-over within a few lock periods (" + took + " ms)");
  const st = (await api(c2.base, "GET", "/cluster/status", { token: NODE_TOKEN })).json;
  assert.equal(st.version, v1, "the new leader has the same map"); assert.equal(st.nodes[0].id, "n1");
  // the proxy keeps working and follows the new leader's map changes
  assert.equal((await api(c2.base, "POST", "/cluster/nodes/n1", { token: NODE_TOKEN, body: { weight: 2 } })).status, 200);
  await waitUntil(async () => (await api(proxy.base, "GET", "/health", { token: null })).json.mapVersion === v1 + 1, 10000, "the proxy follows the new leader");
  assert.equal((await api(proxy.base, "GET", "/v1/data", { token: H.libToken(1) })).status, 200);
  // a third replica, then SIGTERM on the leader: the lock is released at once
  const c3 = await H.spawnProc(["control"], env, { readyPath: "/health" }); procs.push(c3);
  const t1 = Date.now();
  assert.equal(await c2.stop("SIGTERM"), 0, "the leader exits 0");
  await waitUntil(async () => (await api(c3.base, "GET", "/ready", { token: null })).status === 200, 10000, "take-over after a graceful stop");
  assert.ok(Date.now() - t1 < 3000, "a released lock is taken without waiting for its expiry");
  const audit = fs.readFileSync(path.join(dir, "_audit.log"), "utf8");
  assert.ok((audit.match(/"event":"cluster\.leader"/g) || []).length >= 3);
  const v = require("node:child_process").spawnSync(process.execPath, [path.join(__dirname, "..", "src", "server.js"), "audit", "verify", "--data-dir", dir], { encoding: "utf8", env: { PATH: process.env.PATH } });
  assert.equal(v.status, 0, "one audit chain across the replicas: " + v.stdout + v.stderr);
});

test("O-CT-04 administrators on the control node: cluster status, lists merged from the nodes, a library's routes on its node", { timeout: 120000 }, async t => {
  const controlDir = tmpDir("control-admin");
  const PW = "correct horse battery staple";
  const io = { env: {}, out: () => {}, err: () => {}, readSecret: async () => PW };
  assert.equal(await CLI.main(["admin", "create", "root", "--data-dir", controlDir], io), 0);
  const c = await H.startCluster({ nodes: 2, controlDir });
  t.after(() => c.stop());
  const P = c.proxy.base;
  for (let i = 0; i < 2; i++) assert.equal((await api(P, "PUT", "/v1/data", { token: c.tokens[i][0], body: snapWith("t" + i, "x") })).status, 200);
  const tk = await api(P, "POST", "/v1/api-tokens", { token: c.tokens[1][0], body: { label: "bot", scopes: ["read"] } });
  // sign in through the proxy (the admin page lives at the same address as the devices' server)
  const adm = (method, p, { body, session } = {}) => api(P, method, "/admin/api/" + p, { token: null, body, headers: session ? { Authorization: "Bearer " + session } : {} });
  assert.equal((await adm("GET", "cluster/status")).status, 401, "no session, no cluster view");
  const l = await adm("POST", "login", { body: { name: "root", password: PW, bearer: true } });
  assert.equal(l.status, 200, l.text); assert.equal(l.json.stage, "enrol");
  const n = await adm("POST", "totp/new", { session: l.json.token, body: {} });
  const cf = await adm("POST", "totp/confirm", { session: l.json.token, body: { code: TOTP.totp(TOTP.base32Decode(n.json.secret), Date.now()) } });
  assert.equal(cf.status, 200, cf.text);
  const S = cf.json.token;
  const st = await adm("GET", "cluster/status", { session: S });
  assert.equal(st.status, 200, st.text); assert.equal(st.json.nodes.length, 2); assert.equal(st.json.leader, true);
  const libs = await adm("GET", "libraries", { session: S });
  assert.equal(libs.status, 200, libs.text);
  assert.deepEqual(libs.json.libraries.map(x => x.node).sort(), ["n1", "n2"], "one library from each node");
  const L2 = sha(c.tokens[1][0]);
  const one = await adm("GET", "libraries/" + L2.slice(0, 12), { session: S });
  assert.equal(one.status, 200, one.text); assert.deepEqual(one.json.tokens.map(x => x.kind), ["api"]);
  const rv = await api(P, "DELETE", `/admin/api/libraries/${L2}/tokens/api/${tk.json.id}`, { token: null, headers: { Authorization: "Bearer " + S, "Content-Type": "application/json" } });
  assert.equal(rv.status, 200, rv.text);
  await waitUntil(async () => (await api(P, "GET", "/v1/tasks", { token: tk.json.token })).status === 401, 5000, "a token revoked through the control node stops working");
  const nodeAudit = fs.readFileSync(path.join(c.nodes[1].dataDir, "_audit.log"), "utf8");
  assert.match(nodeAudit, /"actor":"admin:[^"]+"/, "the node audits the change under the administrator");
  const h = await adm("GET", "cluster/history", { session: S }); assert.equal(h.status, 200); assert.ok(h.json.history.length > 0);
  const na = await adm("GET", "cluster/nodes/n2/audit", { session: S }); assert.equal(na.status, 200); assert.ok(Array.isArray(na.json.entries));
  // a forged actor header through the proxy opens nothing
  const forged = await api(P, "GET", "/admin/api/libraries", { token: null, headers: { "X-Trellis-Admin-Actor": "root", "X-Trellis-Node-Token": NODE_TOKEN.replace(/.$/, "x") } });
  assert.equal(forged.status, 401);
});

test("O-CT-05 the admin page's Cluster tab: features says cluster on the control node only; the tab's actions (weight, drain, remove) work behind the admin session and CSRF rules and are audited", { timeout: 120000 }, async t => {
  const controlDir = tmpDir("control-admin-tab");
  const PW = "correct horse battery staple";
  const io = { env: {}, out: () => {}, err: () => {}, readSecret: async () => PW };
  assert.equal(await CLI.main(["admin", "create", "root", "--data-dir", controlDir], io), 0);
  const c = await H.startCluster({ nodes: 2, controlDir });
  t.after(() => c.stop());
  const P = c.proxy.base;
  for (let i = 0; i < 2; i++) assert.equal((await api(P, "PUT", "/v1/data", { token: c.tokens[i][0], body: snapWith("t" + i, "x") })).status, 200);
  const adm = (method, p, { body, session, headers = {} } = {}) => api(P, method, "/admin/api/" + p, { token: null, body, headers: Object.assign(session ? { Authorization: "Bearer " + session } : {}, headers) });
  const l = await adm("POST", "login", { body: { name: "root", password: PW, bearer: true } });
  const nt = await adm("POST", "totp/new", { session: l.json.token, body: {} });
  const S = (await adm("POST", "totp/confirm", { session: l.json.token, body: { code: TOTP.totp(TOTP.base32Decode(nt.json.secret), Date.now()) } })).json.token;
  const f = await adm("GET", "features", { session: S });
  assert.equal(f.status, 200, f.text); assert.equal(f.json.cluster, true, "the control node's admin page offers the Cluster tab");
  const nodeF = await api(c.nodes[0].base, "GET", "/admin/api/features", { token: null });
  assert.equal(nodeF.status, 401, "a node's own admin page needs its own session (and says cluster: false; test/admin-consoles.test.js PAC-01)");
  const js = await (await fetch(P + "/admin/app.js")).text();
  assert.ok(js.includes('["cluster", "Cluster"]') && js.includes("cluster/drain") && js.includes("cluster/nodes/"), "the page script has the Cluster tab");
  assert.match(String((await fetch(P + "/admin")).headers.get("content-security-policy")), /script-src 'self'/, "under the page's CSP");
  // the tab's writes: no session, no change; a write that is not JSON is refused (the CSRF rule for every admin write)
  assert.equal((await adm("POST", "cluster/drain", { body: { node: "n2" } })).status, 401);
  assert.equal((await api(P, "POST", "/admin/api/cluster/drain", { token: null, body: "node=n2", headers: { Authorization: "Bearer " + S, "Content-Type": "application/x-www-form-urlencoded" } })).status, 415);
  // Weight…, Drain, then Remove, as the tab sends them
  const w = await adm("POST", "cluster/nodes/n2", { session: S, body: { weight: 2 } });
  assert.equal(w.status, 200, w.text); assert.equal(w.json.node.weight, 2);
  const d = await adm("POST", "cluster/drain", { session: S, body: { node: "n2" } });
  assert.equal(d.status, 200, d.text); assert.equal(d.json.queued, 1);
  await H.waitMoves(c);
  const st = (await adm("GET", "cluster/status", { session: S })).json;
  const n2 = st.nodes.find(n => n.id === "n2");
  assert.equal(n2.state, "draining"); assert.equal(n2.libraries, 0); assert.equal(st.nodes.find(n => n.id === "n1").libraries, 2);
  assert.ok(st.recent.some(m => m.to === "n1" && m.phase === "done"), "the move is listed as done");
  const rm = await adm("DELETE", "cluster/nodes/n2", { session: S, headers: { "Content-Type": "application/json" } });
  assert.equal(rm.status, 200, rm.text);
  assert.deepEqual((await adm("GET", "cluster/status", { session: S })).json.nodes.map(n => n.id), ["n1"]);
  await waitUntil(async () => (await api(P, "GET", "/v1/data", { token: c.tokens[1][0] })).status === 200, 10000, "the moved library is served from n1");
  const audit = fs.readFileSync(path.join(controlDir, "_audit.log"), "utf8");
  for (const ev of ["cluster.drain", "cluster.move", "cluster.map"]) assert.match(audit, new RegExp('"event":"' + ev.replace(".", "\\.") + '"[^\\n]*"actor":"admin:'), ev + " is audited under the administrator");
});
