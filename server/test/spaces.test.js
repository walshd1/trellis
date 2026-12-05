"use strict";
/* Shared spaces, server part (src/spaces.js, docs/P2P-MULTIUSER-PLAN.md 2.1-2.3, step S1).
   SP-01 off by default; SP-02 create / view / list; SP-03 a namespace per space (data, REST); SP-04 storage quota per
   namespace; SP-05 delta per namespace, node ownership across members, viewers never become known nodes (R6-02);
   SP-06 encrypted relay per namespace; SP-07 CalDAV, MCP, calendar, broker and e-mail-in never resolve to a space;
   SP-08 deleting a space; SP-09 limits and input checks; SP-10 node keys still bind (R6-01) inside a space. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, startSpaces, task, TOKEN_A, TOKEN_B } = require("./helpers");
const { createApp } = require("../src/app");
const { loadConfig } = require("../src/config");
const { createLogger } = require("../src/log");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const nsOf = id => sha("space:" + id);
const plainSnap = (tasks = {}) => ({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks, projects: {}, pages: {}, settings: {}, tombstones: {} });
const env2 = { format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
// step S8: an end-to-end encrypted space takes signed v4 envelopes of the member's own kid (the server checks shape and signer)
const SIG = "A".repeat(86) + "==";
const snap4 = (spaceId, kid) => ({ format: "trellis-sync-enc", v: 4, kind: "snap", ch: "space:" + spaceId, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", kid, sig: SIG });
const batch4 = (spaceId, kid, node, seq) => ({ format: "trellis-sync-enc", v: 4, ch: "space:" + spaceId, epoch: 1, iv: Buffer.from((node + seq + "............").slice(0, 12)).toString("base64"), data: "c2VhbGVk", node, seq, kid, sig: SIG });
const batch = (node, seq) => ({ format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: Buffer.from(node + seq).toString("base64"), data: "c2VhbGVk", node, seq });
const vq = v => Buffer.from(JSON.stringify(v)).toString("base64url");

describe("shared spaces (S1)", () => {
  test("SP-01 off by default: /v1/spaces is 404, a member token is an unknown token, nothing else changes", async () => {
    const on = await startSpaces();
    const sp = await on.mkSpace("Team");
    const dataDir = on.dataDir;
    await new Promise(r => on.app.server.close(r));
    // the same data directory, the flag unset
    const config = loadConfig({ TRELLIS_SYNC_TOKENS: `${TOKEN_A},${TOKEN_B}`, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0" });
    assert.equal(config.spaces, false);
    const app = createApp(config, { logger: createLogger("silent") });
    assert.equal(app.spaces, null, "no space module is built");
    await new Promise(r => app.server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    const call = (m, p, token, body) => fetch(base + p, { method: m, headers: Object.assign(token ? { Authorization: "Bearer " + token } : {}, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
    try {
      assert.equal((await call("POST", "/v1/spaces", TOKEN_A, { name: "x", node: "n1" })).status, 404);
      assert.equal((await call("GET", "/v1/spaces", TOKEN_A)).status, 404);
      assert.equal((await call("GET", "/v1/data", sp.token)).status, 401, "a member token is unknown with the flag off");
      assert.equal((await call("POST", "/v1/join", null, { spaceId: sp.spaceId, secret: "x" })).status, 401, "POST /v1/join is an ordinary unauthenticated /v1 request");
      assert.equal((await call("GET", "/v1/tasks", TOKEN_A)).status, 200);
    } finally { await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true }); }
    // a fresh server without the flag
    const h = await startApp();
    try { assert.equal(h.app.spaces, null); assert.equal((await h.api("POST", "/v1/spaces", { body: { name: "x", node: "n1" } })).status, 404); } finally { await h.close(); }
  });

  describe("with TRELLIS_SYNC_SPACES=1", () => {
    let h; before(async () => { h = await startSpaces(); }); after(() => h.close());

    test("SP-02 create, view and list; space.json (0600) lives in the space's own namespace, which is not a configured one", async () => {
      const r = await h.api("POST", "/v1/spaces", { body: { name: "  Family  ", node: "own1", memberName: "Olive", e2e: false } });
      assert.equal(r.status, 201, r.text);
      assert.match(r.json.spaceId, /^[A-Za-z0-9_-]{22}$/); assert.match(r.json.token, /^tmem_[A-Za-z0-9_-]{43}$/); assert.equal(r.json.role, "owner");
      const ns = nsOf(r.json.spaceId);
      const file = path.join(h.dataDir, ns, "space.json");
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      const stored = JSON.parse(fs.readFileSync(file, "utf8"));
      assert.equal(stored.name, "Family"); assert.equal(stored.ownerId, r.json.memberId); assert.deepEqual(stored.members[r.json.memberId].nodes, ["own1"]);
      assert.ok(!JSON.stringify(stored).includes(r.json.token), "the token is not stored in space.json");
      assert.ok(!h.config.tokenHashes.includes(ns), "a space namespace is never a configured one");
      const secrets = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8"));
      const e = secrets[sha(r.json.token)]; assert.equal(e.kind, "member"); assert.equal(e.ns, ns); assert.equal(e.memberId, r.json.memberId);
      const v = await h.api("GET", "/v1/spaces/" + r.json.spaceId, { token: r.json.token });
      assert.equal(v.status, 200); assert.equal(v.json.myRole, "owner"); assert.deepEqual(v.json.members.map(m => m.name), ["Olive"]); assert.deepEqual(v.json.pending, []);
      assert.equal((await h.api("GET", "/v1/spaces/" + r.json.spaceId, { token: TOKEN_A })).status, 403, "a server token uses the member token for a space");
      const listA = await h.api("GET", "/v1/spaces"); assert.ok(listA.json.spaces.some(s => s.id === r.json.spaceId));
      const listB = await h.api("GET", "/v1/spaces", { token: TOKEN_B }); assert.ok(!listB.json.spaces.some(s => s.id === r.json.spaceId), "only the creator lists it");
      const pend = await h.member(r.json.spaceId, "pending");
      const pv = await h.api("GET", "/v1/spaces/" + r.json.spaceId, { token: pend.token }); assert.equal(pv.json.status, "pending"); assert.equal(pv.json.members, undefined);
      assert.equal((await h.api("GET", "/v1/data", { token: pend.token })).status, 403, "a pending member reads nothing");
      const audit = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8"); assert.match(audit, /"event":"space.create"/); assert.ok(!audit.includes(r.json.token));
    });

    test("SP-03 every space is a namespace of its own: personal data, space A and space B never mix", async () => {
      const a = await h.mkSpace("A"), b = await h.mkSpace("B");
      assert.equal((await h.api("POST", "/v1/tasks", { token: a.token, body: { title: "in A" } })).status, 201);
      assert.equal((await h.api("POST", "/v1/tasks", { token: b.token, body: { title: "in B" } })).status, 201);
      assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "personal" } })).status, 201);
      const titles = async token => (await h.api("GET", "/v1/tasks", { token })).json.tasks.map(t => t.title);
      assert.deepEqual(await titles(a.token), ["in A"]); assert.deepEqual(await titles(b.token), ["in B"]); assert.ok(!(await titles(TOKEN_A)).some(t => t.startsWith("in ")));
      assert.ok(fs.existsSync(path.join(h.dataDir, nsOf(a.spaceId), "data.json")));
      const snap = (await h.api("GET", "/v1/data", { token: a.token })).json; assert.deepEqual(Object.values(snap.tasks).map(t => t.title), ["in A"]);
      assert.equal((await h.api("PUT", "/v1/data", { token: b.token, body: plainSnap({ x1: task("x1", "uploaded to B") }) })).status, 200);
      assert.ok(!(await titles(a.token)).includes("uploaded to B"));
      assert.equal((await h.api("GET", "/v1/spaces/" + b.spaceId, { token: a.token })).status, 404, "another space's id is not found with this token");
    });

    test("SP-04 the storage quota is per namespace", async () => {
      const q = await startSpaces({ TRELLIS_SYNC_STORAGE_QUOTA_BYTES: "1000" });
      try {
        const a = await q.mkSpace("A"), b = await q.mkSpace("B");
        const put = (token, name, n) => q.api("PUT", "/v1/attachments/" + name, { token, raw: Buffer.alloc(n, 1), headers: { "Content-Type": "application/octet-stream" } });
        assert.equal((await put(a.token, "f1", 900)).status, 201);
        assert.equal((await put(a.token, "f2", 200)).status, 507, "space A is full");
        assert.equal((await put(b.token, "f1", 900)).status, 201, "space B has its own budget");
        assert.equal((await put(TOKEN_A, "f1", 900)).status, 201, "and so has the personal library");
        assert.equal((await q.api("GET", "/v1/attachments/f1", { token: a.token })).status, 200);
        const blob = Buffer.from("blob"); const hash = sha(blob);
        const viewer = await q.member(b.spaceId, "viewer");
        assert.equal((await q.api("PUT", "/v1/attachments/blobs/" + hash, { token: viewer.token, raw: blob })).status, 403, "a viewer uploads no blob");
        assert.equal((await q.api("PUT", "/v1/attachments/blobs/" + hash, { token: b.token, raw: blob })).status, 201, "an editor+ stores a blob within space B's budget");
        const big = Buffer.alloc(200, 2);
        assert.equal((await q.api("PUT", "/v1/attachments/blobs/" + sha(big), { token: b.token, raw: big })).status, 507, "space B's budget counts blobs too");
      } finally { await q.close(); }
    });

    test("SP-05 delta sync per namespace; members speak only for their own nodes; viewers pull but never push or become known", async () => {
      const a = await h.mkSpace("Delta A", { node: "aaaa1" }), b = await h.mkSpace("Delta B", { node: "bbbb1" });
      const put = await h.api("PUT", "/v1/data?delta=aaaa1:0&dk=keykeykeykeykeyA1", { token: a.token, body: plainSnap() });
      assert.equal(put.status, 200); const epoch = put.json.delta.epoch;
      const log = () => JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(a.spaceId), "delta.json"), "utf8"));
      assert.ok(log().nodes.aaaa1, "the owner's node is known in space A's log"); assert.ok(log().keys.aaaa1, "and bound to its key");
      assert.ok(!fs.existsSync(path.join(h.dataDir, nsOf(b.spaceId), "delta.json")), "space B has no log");
      const rb = await h.api("POST", "/v1/delta", { token: b.token, body: { v: 1, node: "bbbb1", epoch } });
      assert.equal(rb.json.fallback, "epoch", "space A's epoch means nothing in space B");
      // another member's node: refused before the log is touched
      const ed = await h.member(a.spaceId, "editor", { node: "eeee1" });
      const forged = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, node: "aaaa1", epoch } });
      assert.equal(forged.status, 403); assert.equal(forged.json.code, "node_not_member");
      const claim = await h.api("PUT", "/v1/data?delta=aaaa1:99", { token: ed.token, body: plainSnap() });
      assert.equal(claim.status, 403, "nor can it claim another member's node in a snapshot exchange");
      // a viewer pulls with its own node, is never a known node (R6-02) and cannot push
      const vw = await h.member(a.spaceId, "viewer", { node: "vvvv1" });
      const pull = await h.api("POST", "/v1/delta", { token: vw.token, body: { v: 1, node: "vvvv1", epoch, vector: {} } });
      assert.equal(pull.status, 200); assert.equal(pull.json.ok, true);
      assert.ok(!log().nodes.vvvv1, "a viewer never becomes a known node"); assert.ok(!log().keys.vvvv1, "nor binds a key");
      const push = await h.api("POST", "/v1/delta", { token: vw.token, body: { v: 1, node: "vvvv1", epoch, full: [{ coll: "tasks", id: "t9", rec: task("t9", "x") }] } });
      assert.equal(push.status, 403, "a viewer cannot push");
      assert.equal((await h.api("PUT", "/v1/data?delta=vvvv1:0", { token: vw.token, body: plainSnap() })).status, 403, "nor take the snapshot exchange");
      const cm = await h.member(a.spaceId, "commenter", { node: "cccc1" });
      assert.equal((await h.api("POST", "/v1/delta", { token: cm.token, body: { v: 1, node: "cccc1", epoch, full: [{ coll: "tasks", id: "t9", rec: task("t9", "x") }] } })).status, 403, "a commenter cannot push either");
    });

    test("SP-06 the encrypted relay is per namespace", async () => {
      // end-to-end encrypted spaces (a plain space refuses sealed data since step S4: test/spaces-enforce.test.js SE-07)
      const a = await h.mkSpace("Enc A", { node: "ea001", e2e: true }), b = await h.mkSpace("Enc B", { node: "eb001", e2e: true });
      const pa = await h.api("PUT", "/v1/data?vector=" + vq({}), { token: a.token, body: snap4(a.spaceId, a.kid) }); assert.equal(pa.status, 200);
      const pb = await h.api("PUT", "/v1/data?vector=" + vq({}), { token: b.token, body: snap4(b.spaceId, b.kid) }); assert.equal(pb.status, 200);
      assert.notEqual(pa.json.delta.epoch, pb.json.delta.epoch);
      const post = (token, epoch, body) => h.api("POST", "/v1/delta", { token, body: Object.assign({ v: 1, enc: true, epoch }, body) });
      assert.equal((await post(a.token, pa.json.delta.epoch, { node: "ea001", batch: batch4(a.spaceId, a.kid, "ea001", 1) })).json.applied, 1);
      const inB = await post(b.token, pb.json.delta.epoch, { node: "eb001" }); assert.deepEqual(inB.json.batches, [], "space B's relay holds nothing of A's");
      const vw = await h.member(a.spaceId, "viewer", { node: "ev001" });
      const vb = await post(vw.token, pa.json.delta.epoch, { node: "ev001", batch: batch4(a.spaceId, vw.kid, "ev001", 1) }); assert.equal(vb.status, 403, "a viewer stores no sealed batch");
      const vp = await post(vw.token, pa.json.delta.epoch, { node: "ev001", vector: {} }); assert.equal(vp.status, 200); assert.deepEqual(vp.json.batches.map(x => x.seq), [1], "but reads them");
      const relay = JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(a.spaceId), "delta.json"), "utf8")); assert.ok(!relay.nodes.ev001, "and is never a known node");
    });

    test("SP-07 CalDAV, MCP, calendar, broker and e-mail in never resolve to a space, even with a secret stored for its namespace", async () => {
      const a = await h.mkSpace("Secrets");
      const ns = nsOf(a.spaceId);
      // a member cannot make secret addresses …
      for (const p of ["/v1/calendar-feed", "/v1/mcp-url", "/v1/broker-url", "/v1/email-in", "/v1/api-tokens", "/v1/capture-tokens"]) {
        const r = await h.api("POST", p, { token: a.token, body: {} }); assert.equal(r.status, 403, p); assert.equal(r.json.code, "space_forbidden");
      }
      // … and one planted for the space's namespace (as if by a bug) is refused: the namespace is not a configured one
      const kinds = { calendar: s => `/calendar/${s}.ics`, mcp: s => `/mcp/${s}`, broker: s => `/broker/${s}`, email: s => `/v1/email-in/${s}` };
      for (const [kind, url] of Object.entries(kinds)) {
        const { secret } = await h.app.store.createSecret(ns, kind, { prefix: "tx_" });
        const r = await h.api(kind === "calendar" ? "GET" : "POST", url(secret), { token: null, body: kind === "calendar" ? undefined : {} });
        assert.equal(r.status, 404, kind);
      }
      const dav = await fetch(h.base + "/dav/", { method: "PROPFIND", headers: { Authorization: "Bearer " + a.token } }); assert.equal(dav.status, 401, "CalDAV takes server tokens only");
      const davB = await fetch(h.base + "/dav/", { method: "PROPFIND", headers: { Authorization: "Basic " + Buffer.from(a.token + ":").toString("base64") } }); assert.equal(davB.status, 401);
      assert.equal((await h.api("POST", "/v1/capture", { token: a.token, body: { text: "x" } })).status, 403, "no capture for members");
      assert.equal((await h.api("GET", "/v1/events", { token: a.token })).status, 403, "no personal push channel");
    });

    test("SP-08 the owner deletes a space: its tokens, its namespace directory and its index entry go", async () => {
      const a = await h.mkSpace("Gone");
      const ed = await h.member(a.spaceId, "editor"), ad = await h.member(a.spaceId, "admin");
      await h.api("POST", "/v1/tasks", { token: a.token, body: { title: "x" } });
      assert.equal((await h.api("DELETE", "/v1/spaces/" + a.spaceId, { token: ed.token })).status, 403);
      assert.equal((await h.api("DELETE", "/v1/spaces/" + a.spaceId, { token: ad.token })).status, 403, "an admin cannot delete it");
      const r = await h.api("DELETE", "/v1/spaces/" + a.spaceId, { token: a.token }); assert.equal(r.status, 200);
      assert.ok(!fs.existsSync(path.join(h.dataDir, nsOf(a.spaceId))));
      for (const t of [a.token, ed.token, ad.token]) assert.equal((await h.api("GET", "/v1/data", { token: t })).status, 401, "every member token is gone");
      assert.ok(!(await h.api("GET", "/v1/spaces")).json.spaces.some(s => s.id === a.spaceId));
      const secrets = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8"));
      assert.ok(!Object.values(secrets).some(e => e.spaceId === a.spaceId));
    });

    test("SP-09 limits and input checks", async () => {
      const bad = async (body, code = 400) => assert.equal((await h.api("POST", "/v1/spaces", { body })).status, code, JSON.stringify(body));
      await bad({ node: "n1" }); await bad({ name: "x" }); await bad({ name: "x", node: "Not-A-Node" }); await bad({ name: "x", node: "n1", e2e: "yes" });
      await bad({ name: "x", node: "n1", signPub: "<script>" });
      const lim = await startSpaces({ TRELLIS_SYNC_SPACES_MAX: "1", TRELLIS_SYNC_SPACE_CREATORS: sha(TOKEN_A), TRELLIS_SYNC_SPACE_MAX_MEMBERS: "2" });
      try {
        const s = await lim.mkSpace("one");
        const r = await lim.api("POST", "/v1/spaces", { body: { name: "two", node: "n2" } }); assert.equal(r.status, 409); assert.equal(r.json.code, "spaces_max");
        const nb = await lim.api("POST", "/v1/spaces", { token: TOKEN_B, body: { name: "b", node: "n3" } }); assert.equal(nb.status, 403); assert.equal(nb.json.code, "not_a_creator");
        await lim.member(s.spaceId, "viewer");
        await assert.rejects(lim.member(s.spaceId, "viewer"), e => e.status === 409 && e.extra.code === "members_max");
        await assert.rejects(lim.member(s.spaceId, "viewer", { node: s.node }), e => e.status === 409);
      } finally { await lim.close(); }
    });

    test("SP-10 node keys still bind inside a space (R6-01): the owner's second device token cannot take its node", async () => {
      const a = await h.mkSpace("Keys", { node: "kkkk1" });
      const put = await h.api("PUT", "/v1/data?delta=kkkk1:0&dk=ownerkey-0000000001", { token: a.token, body: plainSnap() });
      const epoch = put.json.delta.epoch;
      const t = { coll: "tasks", id: "t1", rec: task("t1", "x", { updatedAt: Date.now() }) };
      const wrongKey = await h.api("POST", "/v1/delta", { token: a.token, body: { v: 1, node: "kkkk1", key: "otherkey-000000000002", epoch, vector: put.json.delta.vector, full: [t] } });
      assert.equal(wrongKey.json.fallback, "node_key", "a push under the node with another key changes nothing");
      const right = await h.api("POST", "/v1/delta", { token: a.token, body: { v: 1, node: "kkkk1", key: "ownerkey-0000000001", epoch, vector: put.json.delta.vector, full: [t] } });
      assert.equal(right.json.ok, true, JSON.stringify(right.json));
    });
  });
});
