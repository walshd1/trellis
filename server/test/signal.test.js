"use strict";
/* The signalling relay of direct sync (src/signal.js, docs/P2P-MULTIUSER-PLAN.md step P6; app/CONTRACT.md "Signalling").
   The blobs here are shaped like app/lib/p2p-rdv.js's (version byte, IV, ciphertext); the relay cannot tell them apart from
   real ones, which is the point (app/test/p2p-rdv.test.js covers the sealing, app/test/p2p-signal.smoke.js the browsers).
   SG-01 off by default (404); TRELLIS_SYNC_SIGNAL=1: a blob posted to a room reaches a reader of that room, with a cursor
   SG-02 auth: no token 401; capture, API and shared-space member tokens 403 signal_forbidden; rooms are per token
          (namespace): another token reading the same room id sees nothing
   SG-03 sealed payloads only: extra fields, a missing field, a bad room id, plain JSON or SDP text as the blob, a blob of
          the wrong version, too short or over 16 KB are refused (400 signal_bad / 413) and nothing is relayed
   SG-04 a replayed blob is refused (409 signal_replay) within the 2-minute TTL; after the TTL the room is empty
   SG-05 caps: TRELLIS_SYNC_SIGNAL_RATE posts per minute per token (429 signal_rate, the minute after it is open again),
          100 rooms per namespace (429 signal_rooms), 64 blobs per room (the oldest go), 4 rooms per read, waiting reads
   SG-06 long poll: a waiting read returns as soon as a blob arrives in one of its rooms, and empty after `wait`
   SG-07 nothing is stored: DATA_DIR is unchanged after a burst of posts
   SG-08 TRELLIS_SYNC_SIGNAL_ONLY=1: the relay answers, every other route (data, delta, tasks, CalDAV, MCP…) is 404 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, startSpaces, TOKEN_A, TOKEN_B } = require("./helpers");

const room = (n = 1) => crypto.createHash("sha256").update("room" + n).digest("base64url");
/** A blob shaped like a sealed signalling message: [1][12 IV][≥ 528 bytes]. */
const blob = (len = 13 + 16 + 512) => { const u = crypto.randomBytes(len); u[0] = 1; return u.toString("base64url"); };
const ON = { TRELLIS_SYNC_SIGNAL: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" };
const listing = dir => { const out = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(path.relative(dir, p) + ":" + fs.readFileSync(p).length); } })(dir); return out.sort(); };

describe("signalling relay", () => {
  test("SG-01 off by default; on: a blob posted to a room reaches its readers", async () => {
    const off = await startApp({});
    try { assert.equal((await off.api("POST", "/v1/signal", { body: { room: room(), blob: blob() } })).status, 404); assert.equal((await off.api("GET", "/v1/signal?rooms=" + room())).status, 404); }
    finally { await off.close(); }
    const h = await startApp(ON);
    try {
      const b = blob();
      const p = await h.api("POST", "/v1/signal", { body: { room: room(), blob: b } }); assert.equal(p.status, 202, p.text); assert.ok(p.json.id > 0);
      const r = await h.api("GET", "/v1/signal?rooms=" + room()); assert.equal(r.status, 200);
      assert.deepEqual(r.json.msgs.map(m => [m.room, m.blob]), [[room(), b]]); assert.equal(r.json.cursor, p.json.id);
      assert.deepEqual(Object.keys(r.json.msgs[0]).sort(), ["at", "blob", "id", "room"], "the relay hands back the blob as it got it, and nothing about the sender");
      const again = await h.api("GET", `/v1/signal?rooms=${room()}&after=${r.json.cursor}`); assert.deepEqual(again.json.msgs, [], "after the cursor: nothing new");
      assert.deepEqual((await h.api("GET", "/v1/signal?rooms=" + room(2))).json.msgs, [], "another room is empty");
    } finally { await h.close(); }
  });

  describe("with spaces on", () => {
    let h;
    before(async () => { h = await startSpaces(ON); });
    after(async () => { await h.close(); });
    test("SG-02 full tokens only; rooms are per namespace", async () => {
      assert.equal((await h.api("GET", "/v1/signal?rooms=" + room(), { token: null })).status, 401);
      const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "c" } })).json.token;
      const api = (await h.api("POST", "/v1/api-tokens", { body: { label: "rw", scopes: ["read", "write"] } })).json.token;
      const sp = await h.mkSpace("Team"); const mem = await h.member(sp.spaceId, "editor");
      for (const [name, tok] of [["capture", cap], ["API", api], ["owner member", sp.token], ["editor member", mem.token]]) {
        const p = await h.api("POST", "/v1/signal", { token: tok, body: { room: room(), blob: blob() } }); assert.equal(p.status, 403, name); if (!/member/.test(name)) assert.equal(p.json.code, "signal_forbidden", name);
        const g = await h.api("GET", "/v1/signal?rooms=" + room(), { token: tok }); assert.equal(g.status, 403, name);
      }
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(7), blob: blob() } })).status, 202);
      assert.equal((await h.api("GET", "/v1/signal?rooms=" + room(7))).json.msgs.length, 1);
      assert.deepEqual((await h.api("GET", "/v1/signal?rooms=" + room(7), { token: TOKEN_B })).json.msgs, [], "another token's namespace never sees the room");
    });
  });

  describe("shape, replay, caps", () => {
    let h, t = Date.UTC(2026, 10, 22, 12);
    before(async () => { h = await startApp(Object.assign({ TRELLIS_SYNC_SIGNAL_RATE: "300" }, ON), { clock: () => new Date(t) }); });
    after(async () => { await h.close(); });
    test("SG-03 sealed payloads only", async () => {
      const sdp = Buffer.from("v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\na=ice-ufrag:abcd\r\na=ice-pwd:" + "x".repeat(600)).toString("base64url");
      const plain = Buffer.from(JSON.stringify({ k: "offer", from: "a".repeat(26), sdp: "x".repeat(600) })).toString("base64url");
      const v2 = Buffer.from(blob(), "base64url"); v2[0] = 2;
      const bad = [
        ["extra field", { room: room(3), blob: blob(), from: "a".repeat(26) }], ["no blob", { room: room(3) }], ["no room", { blob: blob() }],
        ["short room", { room: "abc", blob: blob() }], ["room with padding", { room: room(3).slice(0, 42) + "=", blob: blob() }],
        ["SDP text as the blob", { room: room(3), blob: sdp }], ["plain JSON as the blob", { room: room(3), blob: plain }], ["an object as the blob", { room: room(3), blob: { sdp: "v=0" } }],
        ["version 2", { room: room(3), blob: v2.toString("base64url") }], ["too short", { room: room(3), blob: blob(100) }], ["over 16 KB", { room: room(3), blob: blob(16385) }],
        ["standard base64", { room: room(3), blob: blob().replace(/-/g, "+") + "==" }], ["an array", [room(3), blob()]],
      ];
      for (const [name, body] of bad) { const r = await h.api("POST", "/v1/signal", { body }); assert.ok(r.status === 400 || r.status === 413, name + ": " + r.status); if (r.status === 400 && body && !Array.isArray(body) && typeof body.blob !== "object") assert.equal(r.json.code, "signal_bad", name); }
      assert.equal((await h.api("POST", "/v1/signal", { raw: "x".repeat(30000), headers: { "Content-Type": "application/json" } })).status, 413, "a body over the cap");
      assert.deepEqual((await h.api("GET", "/v1/signal?rooms=" + room(3))).json.msgs, [], "nothing was relayed");
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(3), blob: blob(16384) } })).status, 202, "16 KB exactly is fine");
    });
    test("SG-04 replays refused; the TTL empties the room", async () => {
      const b = blob();
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(4), blob: b } })).status, 202);
      const r = await h.api("POST", "/v1/signal", { body: { room: room(4), blob: b } }); assert.equal(r.status, 409); assert.equal(r.json.code, "signal_replay");
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(5), blob: b } })).status, 409, "also into another room");
      assert.equal((await h.api("GET", "/v1/signal?rooms=" + room(4))).json.msgs.length, 1);
      t += 121000;
      assert.deepEqual((await h.api("GET", "/v1/signal?rooms=" + room(4))).json.msgs, [], "gone after 2 minutes");
    });
    test("SG-05 caps: rooms per namespace, blobs per room, rooms per read", async () => {
      t += 121000;
      for (let i = 0; i < 70; i++) assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(6), blob: blob() } })).status, 202);
      const r = await h.api("GET", "/v1/signal?rooms=" + room(6)); assert.equal(r.json.msgs.length, 64, "64 per room: the oldest went");
      t += 61000;
      for (let i = 0; i < 99; i++) { const x = await h.api("POST", "/v1/signal", { body: { room: room(100 + i), blob: blob() } }); assert.equal(x.status, 202, "room " + i); }
      const full = await h.api("POST", "/v1/signal", { body: { room: room(999), blob: blob() } }); assert.equal(full.status, 429); assert.equal(full.json.code, "signal_rooms");
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(6), blob: blob() } })).status, 202, "an existing room still takes blobs");
      assert.equal((await h.api("GET", "/v1/signal?rooms=" + [1, 2, 3, 4, 5].map(room).join(","))).status, 400, "at most 4 rooms per read");
      assert.equal((await h.api("GET", "/v1/signal?rooms=")).status, 400);
      t += 121000;
    });
  });

  test("SG-05b the post rate per token (default 30 a minute)", async () => {
    let t = Date.UTC(2026, 10, 22, 12);
    const h = await startApp(ON, { clock: () => new Date(t) });
    try {
      for (let i = 0; i < 30; i++) assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(1), blob: blob() } })).status, 202, "post " + i);
      const r = await h.api("POST", "/v1/signal", { body: { room: room(1), blob: blob() } }); assert.equal(r.status, 429); assert.equal(r.json.code, "signal_rate");
      assert.equal((await h.api("POST", "/v1/signal", { token: TOKEN_B, body: { room: room(1), blob: blob() } })).status, 202, "another token has its own budget");
      t += 61000; assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(1), blob: blob() } })).status, 202, "a minute later");
    } finally { await h.close(); }
  });

  test("SG-06 long poll", async () => {
    const h = await startApp(ON);
    try {
      const t0 = Date.now(); const waiting = h.api("GET", `/v1/signal?rooms=${room(1)},${room(2)}&wait=10`);
      await new Promise(r => setTimeout(r, 300)); const b = blob();
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(2), blob: b } })).status, 202);
      const r = await waiting; assert.equal(r.status, 200); assert.equal(r.json.msgs[0].blob, b); assert.ok(Date.now() - t0 < 5000, "woken at once");
      const t1 = Date.now(); const e = await h.api("GET", `/v1/signal?rooms=${room(3)}&wait=1`); assert.deepEqual(e.json.msgs, []); assert.ok(Date.now() - t1 >= 900, "empty after wait");
      const w = []; for (let i = 0; i < 8; i++) w.push(h.api("GET", `/v1/signal?rooms=${room(9)}&wait=5`));
      await new Promise(r => setTimeout(r, 300));
      const over = await h.api("GET", `/v1/signal?rooms=${room(9)}&wait=5`); assert.equal(over.status, 429); assert.equal(over.json.code, "signal_waiting");
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(9), blob: blob() } })).status, 202);
      for (const x of await Promise.all(w)) assert.equal(x.json.msgs.length, 1);
    } finally { await h.close(); }
  });

  test("SG-07 nothing is stored", async () => {
    const h = await startApp(ON);
    try {
      await h.api("GET", "/v1/data"); const before = listing(h.dataDir);
      for (let i = 0; i < 20; i++) await h.api("POST", "/v1/signal", { body: { room: room(i % 3), blob: blob(2000) } });
      await h.api("GET", "/v1/signal?rooms=" + room(1));
      const kept = l => l.filter(f => !/_audit\.|devices\.json/.test(f)); // devices.json: the notice of the full copy above (src/access-watch.js)
      assert.deepEqual(kept(listing(h.dataDir)), kept(before), "DATA_DIR unchanged");
    } finally { await h.close(); }
  });

  test("SG-08 TRELLIS_SYNC_SIGNAL_ONLY: the relay and nothing else", async () => {
    const h = await startApp({ TRELLIS_SYNC_SIGNAL_ONLY: "1" });
    try {
      assert.equal((await h.api("POST", "/v1/signal", { body: { room: room(), blob: blob() } })).status, 202);
      assert.equal((await h.api("GET", "/v1/signal?rooms=" + room())).json.msgs.length, 1);
      assert.equal((await h.api("GET", "/health", { token: null })).status, 200);
      for (const [m, p] of [["GET", "/v1/data"], ["POST", "/v1/delta"], ["GET", "/v1/tasks"], ["GET", "/v1/events"], ["POST", "/v1/capture"], ["GET", "/dav/"], ["POST", "/mcp/abcdefghijklmnop0123"], ["GET", "/v1/api-tokens"]])
        assert.equal((await h.api(m, p, { body: m === "POST" ? {} : undefined })).status, 404, m + " " + p);
      assert.ok(!fs.readdirSync(h.dataDir).some(d => /^[0-9a-f]{64}$/.test(d)), "no namespace directory was made");
    } finally { await h.close(); }
  });
});
