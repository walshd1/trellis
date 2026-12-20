"use strict";
/**
 * Cluster: attachment deletes and a move's write pause (package o-scale; src/cluster/node.js freeze; src/app.js attachments).
 * Every unlink of a library's attachment passes the move guard under the namespace lock, so a delete that started before
 * a freeze cannot change the library's files during the pause (after the destination's final copy, an acknowledged
 * delete would be lost: the file would come back on the new node). One node process, the move API called directly.
 * Helpers: test/o-cluster-helpers.js.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const H = require("./o-cluster-helpers");
const { api, NODE_TOKEN, waitUntil, fs, path } = H;

const sha = s => crypto.createHash("sha256").update(s).digest("hex");

test("O-CL-ATT-01 an orphan clean-up in flight does not delete files during a move's write pause", { timeout: 120000 }, async t => {
  const L = H.libToken(7);
  const n = await H.startNode("n1", { tokens: [L], controlUrl: "" });
  t.after(() => n.stop("SIGKILL"));
  const ns = sha(L);
  // many old files no record names: orphans (older than the clean-up's grace period). Made before the first request:
  // writing them blocks this process for seconds on a loaded machine, and a keep-alive connection left idle meanwhile is
  // closed by the server (its keep-alive timeout) while fetch, whose event loop was blocked, still sends the next request
  // on it ("fetch failed", other side closed).
  const dir = path.join(n.dataDir, ns, "attachments");
  fs.mkdirSync(dir, { recursive: true });
  const N = 6000; const old = new Date(Date.now() - 3600e3);
  for (let i = 0; i < N; i++) { const f = path.join(dir, "o" + i + ".bin"); fs.writeFileSync(f, "x"); fs.utimesSync(f, old, old); }
  assert.equal((await api(n.base, "PUT", "/v1/data", { token: L, body: H.snapWith("a", "a") })).status, 200);
  const count = () => fs.readdirSync(dir).length;

  const del = api(n.base, "DELETE", "/v1/attachments/orphans", { token: L });
  await waitUntil(async () => count() < N, 30000, "the clean-up started deleting");
  const fr = await api(n.base, "POST", "/_cluster/move/freeze", { token: NODE_TOKEN, body: { move: "attmove-0001", ns: [ns] } });
  assert.equal(fr.status, 200, fr.text);
  const c1 = count();
  assert.ok(c1 > 0, "the freeze landed while the clean-up was still deleting (raise N if this fails)");
  await new Promise(r => setTimeout(r, 400));
  assert.equal(count(), c1, "no attachment of the paused library was deleted during the pause");
  const ab = await api(n.base, "POST", "/_cluster/move/abort", { token: NODE_TOKEN, body: { move: "attmove-0001" } });
  assert.equal(ab.status, 200, ab.text);
  const r = await del;
  assert.equal(r.status, 200, r.text);
  assert.equal(count(), 0, "after the pause the clean-up finished");
});
