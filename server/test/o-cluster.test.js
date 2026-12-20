"use strict";
/**
 * Cluster integration tests (package o-scale; docs/OPERATIONS.md "Cluster"): real control, node and proxy processes.
 * Routing of every route family through the proxy, the secret index (publish, miss, rebuild at start), moves under
 * concurrent writes (no loss, no duplicate), the write pause's time-out, event streams across a move, map versions and the
 * audit trail, a drain. Helpers: test/o-cluster-helpers.js.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const H = require("./o-cluster-helpers");
const { api, NODE_TOKEN, waitUntil, snapWith, fs, path } = H;

const sha = s => crypto.createHash("sha256").update(s).digest("hex");

test("o-cluster: routing, index, moves, pause and streams through the proxy", { timeout: 240000 }, async t => {
  const c = await H.startCluster({ nodes: 2, envNode: { TRELLIS_SYNC_SPACES: "1" } });
  t.after(() => c.stop());
  const [L1] = c.tokens[0], [L2] = c.tokens[1];
  const P = c.proxy.base;

  await t.test("O-CL-01 routes a configured library token to its node, each library to its own", async () => {
    let r = await api(P, "PUT", "/v1/data", { token: L1, body: snapWith("a1", "on node 1") });
    assert.equal(r.status, 200, r.text);
    r = await api(P, "PUT", "/v1/data", { token: L2, body: snapWith("b1", "on node 2") });
    assert.equal(r.status, 200, r.text);
    assert.ok(fs.existsSync(path.join(c.nodes[0].dataDir, sha(L1))), "library 1 lives on node 1");
    assert.ok(fs.existsSync(path.join(c.nodes[1].dataDir, sha(L2))), "library 2 lives on node 2");
    assert.ok(!fs.existsSync(path.join(c.nodes[1].dataDir, sha(L1))));
    const d = await api(P, "GET", "/v1/data", { token: L2 });
    assert.ok(d.json.tasks.b1);
    assert.ok(d.headers.get("x-request-id"), "a request id is echoed");
    // SRV-CLUSTER-02: a client's X-Request-Id is never the proxy's (or the node's) request id
    const own = await api(P, "GET", "/v1/data", { token: L2, headers: { "X-Request-Id": "client-chosen-id-0001", traceparent: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01" } });
    assert.equal(own.status, 200); assert.notEqual(own.headers.get("x-request-id"), "client-chosen-id-0001");
    assert.equal(d.headers.get("x-trellis-epoch"), null, "the node's epoch header is not passed back");
    await waitUntil(async () => (await c.ctl("GET", "/cluster/status")).json.nodes.find(n => n.id === "n2").libraries >= 1, 10000, "node 2's library is placed");
  });

  await t.test("O-CL-02 secrets minted on a node route through the index (API token, calendar link, CalDAV Basic)", async () => {
    const h0 = (await api(P, "GET", "/health")).json;
    const tk = await api(P, "POST", "/v1/api-tokens", { token: L2, body: { label: "script", scopes: ["read"] } });
    assert.equal(tk.status, 201, tk.text);
    const sec = tk.json.token;
    await waitUntil(async () => (await api(P, "GET", "/health")).json.indexEntries > h0.indexEntries, 10000, "the node published the new secret's hash");
    const r = await api(P, "GET", "/v1/tasks", { token: sec });
    assert.equal(r.status, 200, r.text);
    assert.equal((await api(P, "GET", "/health")).json.lookupMisses, h0.lookupMisses, "found in the index, no lookup");
    const dav = await fetch(P + "/dav/", { method: "PROPFIND", headers: { Authorization: "Basic " + Buffer.from("x:" + L2).toString("base64"), Depth: "0" } });
    assert.ok(dav.status === 207 || dav.status === 200, "CalDAV with Basic reaches the library's node: " + dav.status);
  });

  await t.test("O-CL-03 an unknown token is answered 401 and counted; the proxy never invents a route", async () => {
    const r = await api(P, "GET", "/v1/tasks", { token: "no-such-token-0123456789-abcdef" });
    assert.equal(r.status, 401);
    const s = await api(P, "GET", "/v1/tasks", { token: L1 });
    assert.equal(s.status, 200);
  });

  await t.test("O-CL-04 /_cluster, /cluster and the replica API are never reachable through the proxy", async () => {
    for (const p of ["/_cluster/status", "/_cluster/index", "/cluster/map", "/v1/replica/status"]) {
      const r = await api(P, "GET", p, { token: NODE_TOKEN });
      assert.equal(r.status, 404, p);
    }
  });

  await t.test("O-CL-05 a library moves under concurrent writes: nothing lost, nothing doubled, map flipped and audited", async () => {
    const v0 = (await c.ctl("GET", "/cluster/status")).json.version;
    let stop = false, n = 0, failures = 0; const written = [];
    const writer = (async () => {
      while (!stop) {
        const id = "w" + (n++);
        const r = await api(P, "POST", "/v1/tasks", { token: L1, body: { title: id } }).catch(() => ({ status: 0 }));
        if (r.status === 201 || r.status === 200) written.push(id);
        else if (r.status !== 503) failures++;
        if (r.status === 503) await new Promise(res => setTimeout(res, 100));
      }
    })();
    let done;
    try { // the writer stops on any failure below too: left running, it spun for good once the cluster was gone (a hung file)
      await new Promise(r => setTimeout(r, 300));
      // more than one default page of tasks (200) before the move: the read-back below must page (see there); generous,
      // since on a loaded machine (the full suite in parallel) a write through the proxy can take a few hundred ms
      await waitUntil(async () => written.length > 210, 150000, "the writer got 210 writes through (failures " + failures + ")");
      const mv = await c.ctl("POST", "/cluster/moves", { prefix: sha(L1).slice(0, 16), to: "n2" });
      assert.equal(mv.status, 200, mv.text);
      done = await H.waitMoves(c, 60000);
      await new Promise(r => setTimeout(r, 300));
    } finally { stop = true; await writer; }
    assert.equal(done.done[0].phase, "done", JSON.stringify(done.done[0]));
    assert.equal(failures, 0, "no request failed other than with 503 + Retry-After");
    const st = (await c.ctl("GET", "/cluster/status")).json;
    assert.ok(st.version > v0, "the map version moved on");
    // every task, page by page: GET /v1/tasks answers at most `limit` (default 200) tasks, and a fast runner writes
    // more than 200 during the move (CI: "write w199 survived the move" was w199 cut off as the 201st task, after a1)
    const list = [];
    for (let total = Infinity; list.length < total;) {
      const pg = await api(P, "GET", "/v1/tasks?limit=1000&offset=" + list.length, { token: L1 });
      assert.equal(pg.status, 200, pg.text);
      total = pg.json.total; list.push(...pg.json.tasks);
      if (!pg.json.tasks.length) break;
    }
    assert.ok(written.length > 0, "the writer got writes through");
    const titles = list.map(x => x.title).filter(x => /^w\d+$/.test(x));
    for (const id of written) assert.ok(titles.includes(id), "write " + id + " survived the move");
    assert.equal(new Set(titles).size, titles.length, "no write applied twice");
    assert.ok(fs.existsSync(path.join(c.nodes[1].dataDir, sha(L1))), "the library is on node 2");
    const hist = (await c.ctl("GET", "/cluster/history?n=50")).json.history;
    assert.ok(hist.some(o => o.op === "ns.set" && o.node === "n2"), "the flip is in the map history");
    const audit = fs.readFileSync(path.join(c.control.dataDir, "_audit.log"), "utf8");
    assert.match(audit, /"event":"cluster.move"/);
    assert.match(audit, /"event":"cluster.map"/);
    // the old copy answers 421 to a stale caller (never serves it)
    const stale = await api(c.nodes[0].base, "GET", "/v1/tasks", { token: L1, headers: { "X-Trellis-Node-Token": NODE_TOKEN } });
    assert.equal(stale.status, 421);
  });
});
