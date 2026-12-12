"use strict";
/**
 * Node removal and drain see libraries a node holds but hasn't reported yet (src/cluster/control.js placeHeld): the
 * control node asks the node first, so the map's "still holds libraries" rule applies to them too; a node that can't be
 * asked is removed only with ?force=1 (CLI --force). Ids: O-RM-01 … O-RM-02.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const H = require("./o-cluster-helpers");
const { fs, path } = H;
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

test("o-cluster-remove: unreported libraries block removal; unreachable nodes need force", { timeout: 120000 }, async t => {
  const c = await H.startCluster({ nodes: 2, tokens: [[H.libToken(1)], [H.libToken(2)]] });
  t.after(() => c.stop());

  await t.test("O-RM-01 a library folder on a node that the map doesn't know yet stops its removal, and is placed", async () => {
    const ns = sha("o-rm-unreported-library");
    fs.mkdirSync(path.join(c.nodes[1].dataDir, ns), { recursive: true }); // e.g. created a moment ago, its placement report in flight
    const before = (await c.ctl("GET", "/cluster/map")).json.map;
    assert.equal(before.ns[ns], undefined, "not placed yet");
    const r = await c.ctl("DELETE", "/cluster/nodes/n2");
    assert.notEqual(r.status, 200, "n2 still holds a library: " + r.text);
    assert.match(r.text, /still holds libraries/);
    assert.equal((await c.ctl("GET", "/cluster/map")).json.map.ns[ns], "n2", "the unreported library is placed on n2");
  });

  await t.test("O-RM-02 a node that can't be asked is removed only with ?force=1", async () => {
    assert.equal((await c.ctl("POST", "/cluster/nodes", { id: "n9", url: "http://127.0.0.1:9" })).status, 200);
    const r = await c.ctl("DELETE", "/cluster/nodes/n9");
    assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "node_unreachable");
    assert.ok((await c.ctl("GET", "/cluster/map")).json.map.nodes.n9, "still in the map");
    const f = await c.ctl("DELETE", "/cluster/nodes/n9?force=1");
    assert.equal(f.status, 200, f.text);
    assert.equal((await c.ctl("GET", "/cluster/map")).json.map.nodes.n9, undefined, "removed");
  });
});
