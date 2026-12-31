"use strict";
/**
 * The ways a library move (src/cluster/control.js runMove) ends, one check each, against two fake nodes: small HTTP
 * servers on 127.0.0.1 that answer /ready and the node's internal move routes (src/cluster/node.js) from a script, so a
 * failure can be put at any step. Each check asserts the move's end (done / failed, its error), where the map points
 * after it, and which node calls were made (no copy started after a failed preflight; abort on both nodes after a
 * failure before the flip; activate and release after it). The real end-to-end move runs in cluster.test.js O-CL-05.
 *   CMV-01 a move that goes through: done, the map points at the destination, activated there, released at the source
 *   CMV-02 a destination that is not ready: failed in preflight, nothing copied, the map unchanged
 *   CMV-03 a shared key file that differs between the nodes: failed in preflight, nothing copied
 *   CMV-04 a shared space whose creating library lives on the source: refused (the space moves with that library)
 *   CMV-05 the copy reports an error: failed, abort sent to both nodes, the map unchanged and not left "moving"
 *   CMV-06 the copy never catches up: failed after the copy time-out, aborted on both nodes
 *   CMV-07 the final check refuses (the copy differs): failed, aborted, the map still at the source
 *   CMV-08 activation fails after the flip: done with the error noted ("after the flip"), the map at the destination,
 *          activation retried (never rolled back once the map has flipped)
 * Run: cd server && node --test test/cluster-move-refusals.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { createControl, controlConfig } = require("../src/cluster/control");

const TOKEN = "node-token-" + "x".repeat(32);
const NS = "ab".repeat(32);
const tmp = p => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "cmv-" + p + "-"));
const cleanup = [];
test.after(async () => { for (const f of cleanup.reverse()) await f(); });

/** A fake node: answers /ready and the move routes; script[route] overrides an answer ({status, json} or a function). */
async function fakeNode(id) {
  const n = { id, calls: [], ready: true, script: {} };
  const def = {
    "/_cluster/keys": () => ({ keys: { "_secrets.key": "same" } }),
    "/_cluster/companions": () => ({ spaces: [] }),
    "/_cluster/move/in": () => ({ ok: true }),
    "/_cluster/move/status": () => ({ copied: true, lag: 0, files: 3, bytes: 300 }),
    "/_cluster/move/freeze": () => ({ seq: 7, instance: "inst-1", exports: {}, digest: "d1" }),
    "/_cluster/move/final": () => ({ files: 3, bytes: 300 }),
    "/_cluster/move/check": () => ({ ok: true }),
    "/_cluster/move/activate": () => ({ ok: true }),
    "/_cluster/move/release": () => ({ ok: true }),
    "/_cluster/move/abort": () => ({ ok: true }),
  };
  n.server = http.createServer((req, res) => {
    const p = req.url.split("?")[0]; let body = "";
    req.on("data", c => { body += c; });
    req.on("end", () => {
      if (p === "/ready") { res.writeHead(n.ready ? 200 : 503); return res.end(); }
      n.calls.push(p);
      const f = [n.script, def].filter(o => Object.hasOwn(o, p)).map(o => o[p]).find(x => typeof x === "function");
      let out = f ? f(body ? JSON.parse(body) : undefined) : {};
      if (!out || typeof out.status !== "number") out = { status: 200, json: out || {} };
      res.writeHead(out.status, { "content-type": "application/json" }); res.end(JSON.stringify(out.json || {}));
    });
  });
  await new Promise(r => n.server.listen(0, "127.0.0.1", r));
  n.url = `http://127.0.0.1:${n.server.address().port}`;
  cleanup.push(() => new Promise(r => n.server.close(r)));
  return n;
}

/** A control node with two fake nodes, NS placed on n1. */
async function cluster(env = {}) {
  const [n1, n2] = [await fakeNode("n1"), await fakeNode("n2")];
  const cfg = controlConfig(Object.assign({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CONTROL_DATA_DIR: tmp("ctl"), TRELLIS_CONTROL_PORT: "0", TRELLIS_CONTROL_HOST: "127.0.0.1", TRELLIS_CLUSTER_ALLOW_HTTP: "1", TRELLIS_CONTROL_MOVE_GAP_MS: "0", TRELLIS_CONTROL_HEALTH_MS: "100" }, env));
  const c = createControl({ cfg });
  await c.start(); cleanup.push(() => c.stop(0));
  const base = `http://127.0.0.1:${c.server.address().port}`;
  const call = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; };
  for (const n of [n1, n2]) assert.equal((await call("POST", "/cluster/nodes", { id: n.id, url: n.url })).status, 200);
  assert.equal((await call("POST", "/cluster/place", { ns: NS, node: "n1" })).json.node, "n1");
  /** Move NS to n2 and wait for its end → the finished move. */
  const move = async () => {
    const q = await call("POST", "/cluster/moves", { prefix: NS.slice(0, 16), to: "n2" });
    assert.equal(q.status, 200, JSON.stringify(q.json)); const id = q.json.queued[0];
    const end = Date.now() + 20000;
    for (;;) {
      const d = (await call("GET", "/cluster/moves")).json.done.find(m => m.id === id);
      if (d) return d;
      if (Date.now() > end) throw new Error("the move never ended");
      await new Promise(r => setTimeout(r, 50));
    }
  };
  const where = () => c.map().lookup(NS);
  const moving = () => c.map().moving(NS);
  return { c, n1, n2, call, move, where, moving };
}
const aborted = X => X.n1.calls.includes("/_cluster/move/abort") && X.n2.calls.includes("/_cluster/move/abort");

test("CMV-01 a move that goes through: done, the map flipped, activated at the destination and released at the source", async () => {
  const X = await cluster();
  const m = await X.move();
  assert.equal(m.phase, "done"); assert.ok(!m.error, m.error);
  assert.equal(X.where(), "n2"); assert.ok(!X.moving());
  assert.ok(X.n2.calls.includes("/_cluster/move/activate")); assert.ok(X.n1.calls.includes("/_cluster/move/release"));
  assert.ok(!aborted(X));
});

test("CMV-02 a destination that is not ready: failed in preflight, nothing copied, the map unchanged", async () => {
  const X = await cluster(); X.n2.ready = false;
  await new Promise(r => setTimeout(r, 300)); // a health round sees it
  const m = await X.move();
  assert.equal(m.phase, "failed"); assert.match(m.error, /destination node n2 is not ready/);
  assert.equal(X.where(), "n1"); assert.ok(!X.moving());
  assert.ok(!X.n2.calls.includes("/_cluster/move/in"), "no copy started");
});

test("CMV-03 a shared key file that differs between the nodes: failed in preflight, nothing copied", async () => {
  const X = await cluster(); X.n2.script["/_cluster/keys"] = () => ({ keys: { "_secrets.key": "other" } });
  const m = await X.move();
  assert.equal(m.phase, "failed"); assert.match(m.error, /shared key file _secrets\.key differs between n1 and n2/);
  assert.equal(X.where(), "n1"); assert.ok(!X.n2.calls.includes("/_cluster/move/in"));
});

test("CMV-04 a shared space whose creating library lives on the source is refused: it moves with that library", async () => {
  const X = await cluster(); const lib = "cd".repeat(32);
  assert.equal((await X.call("POST", "/cluster/place", { ns: lib, node: "n1" })).json.node, "n1");
  X.n1.script["/_cluster/companions"] = () => ({ spaceOf: lib, spaces: [] });
  const m = await X.move();
  assert.equal(m.phase, "failed"); assert.match(m.error, /moves with the library that created it/);
  assert.equal(X.where(), "n1"); assert.ok(!X.n2.calls.includes("/_cluster/move/in"));
});

test("CMV-05 the copy reports an error: failed, aborted on both nodes, the map unchanged and not left moving", async () => {
  const X = await cluster(); X.n2.script["/_cluster/move/status"] = () => ({ error: "disk full" });
  const m = await X.move();
  assert.equal(m.phase, "failed"); assert.match(m.error, /copy failed: disk full/);
  assert.equal(X.where(), "n1"); assert.ok(!X.moving(), "the move.end was recorded"); assert.ok(aborted(X));
  assert.ok(!X.n1.calls.includes("/_cluster/move/freeze"), "the source was never paused");
});

test("CMV-06 the copy never catches up: failed after the copy time-out, aborted on both nodes", async () => {
  const X = await cluster({ TRELLIS_CONTROL_COPY_TIMEOUT_MS: "1000" });
  X.n2.script["/_cluster/move/status"] = () => ({ copied: true, lag: 500, files: 1, bytes: 1 });
  const m = await X.move();
  assert.equal(m.phase, "failed"); assert.match(m.error, /did not catch up in time/);
  assert.equal(X.where(), "n1"); assert.ok(aborted(X));
});

test("CMV-07 the final check refuses: failed, aborted, the map still at the source", async () => {
  const X = await cluster(); X.n1.script["/_cluster/move/check"] = () => ({ status: 409, json: { code: "digest_mismatch" } });
  const m = await X.move();
  assert.equal(m.phase, "failed"); assert.match(m.error, /move\/check: 409 digest_mismatch/);
  assert.equal(X.where(), "n1"); assert.ok(!X.moving()); assert.ok(aborted(X));
  assert.ok(!X.n2.calls.includes("/_cluster/move/activate"), "never activated");
});

test("CMV-08 activation fails after the flip: done with the error noted, the map at the destination, retried, never rolled back", async () => {
  const X = await cluster(); X.n2.script["/_cluster/move/activate"] = () => ({ status: 500, json: { code: "boom" } });
  const m = await X.move();
  assert.equal(m.phase, "done"); assert.match(m.error, /after the flip: .*activate: 500 boom/);
  assert.equal(X.where(), "n2", "the map stays flipped"); assert.ok(!X.moving());
  assert.ok(X.n2.calls.filter(p => p === "/_cluster/move/activate").length >= 5, "activation retried");
  assert.ok(!aborted(X), "no abort after the flip");
});
