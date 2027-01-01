/* POST /v1/delta refusals, one case per reason (src/delta.js validate, handle, handleEnc), for the clean code audit's item on
   the server's long handlers: before any of them is split up, every refusal is pinned by its status, its code and its message,
   and each case checks that nothing was written (data.json, delta.json and haves.json of the library are byte for byte as before).
   DRF-01 the plain envelope: version, node, vector, entries (shape, own node, order, count, ops), full, settings, ack, want, epoch
   DRF-02 the plain push: a read-only token, an invalid record, the merge-work budget, the record ceiling, an encrypted space
   DRF-03 the encrypted relay: version, node, vector, epoch, batch (shape, own node, size, write permission), seq replay and gaps,
          a full relay
   The tests that show the accepted paths are in test/delta.test.js (DS-01..23); HAVE statements are in test/delta-haves.test.js.
   Run: cd server && node --test test/delta-refusals.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const DL = require("../vendor/sync-delta.js");
const { startApp, task, TOKEN_A } = require("./helpers");

const H = (ms, node) => ms.toString(36).padStart(9, "0") + "0000" + node; // an HLC (vendor/sync-merge.js validClock)

/** A fingerprint of every state file the delta handler writes, in every library of the data directory. */
function stateOf(dataDir) {
  const out = {};
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (["data.json", "delta.json", "haves.json"].includes(e.name)) out[path.relative(dataDir, p)] = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
    }
  };
  walk(dataDir);
  return out;
}

/** Sends each case and checks its status, code and message, and that no state file changed. */
async function refuses(h, cases, send) {
  for (const c of cases) {
    const before = stateOf(h.dataDir);
    const r = await send(c);
    const name = c.name + " → " + r.status + " " + r.text.slice(0, 160);
    assert.equal(r.status, c.status, name);
    assert.equal(r.json && r.json.code, c.code, name);
    if (c.msg) assert.match(r.json.error, c.msg, name);
    assert.deepEqual(stateOf(h.dataDir), before, c.name + ": nothing was written");
  }
}

describe("POST /v1/delta refusals (plain sync space)", () => {
  let h, epoch;
  const node = "rrrr1";
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_MAX_MERGE_ITEMS: "50", TRELLIS_SYNC_MAX_ITEMS: "3" });
    const snap = { format: "trellis-sync", version: 1, deviceId: node, savedAt: Date.now(), tasks: { t0: task("t0", "Kept") }, projects: {}, pages: {}, settings: {}, tombstones: {} };
    const put = await h.api("PUT", "/v1/data?delta=" + node + ":0", { body: snap });
    assert.equal(put.status, 200, put.text); epoch = put.json.delta.epoch;
  });
  after(() => h.close());
  const req = extra => Object.assign({ v: 1, node, epoch, vector: {} }, extra);
  const entry = (seq, extra) => Object.assign({ id: H(1000 + seq, node), at: 1000 + seq, node, seq, ops: [{ coll: "tasks", id: "t9", kind: "purge", at: 1 }] }, extra || {});
  const inv = (name, body, msg) => ({ name, body, status: 400, code: "invalid_delta", msg });

  test("DRF-01 the plain envelope: each malformed part is refused with invalid_delta (or delta_too_large) and its own message", async () => {
    const settingsT = { tagColors: { v: {}, m: 1, t: { a: "late" } } };
    await refuses(h, [
      inv("an array body", [], /send a JSON object/),
      inv("version 2", { v: 2, node }, /unsupported delta protocol version/),
      inv("no version", { node }, /unsupported delta protocol version/),
      inv("a node that is not an HLC node id", { v: 1, node: "BAD!" }, /node must be this device's HLC node id/),
      inv("a vector that is an array", req({ vector: [] }), /vector must be an object/),
      inv("a negative vector seq", req({ vector: { [node]: -1 } }), /vector must be an object/),
      inv("a vector key that is no node id", req({ vector: { "BAD!": 1 } }), /vector must be an object/),
      inv("a vector with more than 1000 nodes", req({ vector: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => ["n" + String(i).padStart(4, "0"), 1])) }), /vector must be an object/),
      { name: "entries that is no array", body: req({ entries: {} }), status: 413, code: "delta_too_large" },
      { name: "more entries than the cap", body: req({ entries: Array.from({ length: DL.MAX_REQ_ENTRIES + 1 }, (_, i) => entry(i + 1)) }), status: 413, code: "delta_too_large", msg: /at most \d+ entries/ },
      inv("an entry whose id is no HLC", req({ entries: [entry(1, { id: "nope" })] }), /entry\.id must be an HLC/),
      inv("an entry of another node", req({ entries: [entry(1, { id: H(1001, "ssss1"), node: "ssss1" })] }), /entries must be this device's own/),
      inv("entries out of order", req({ entries: [entry(2), entry(1)] }), /entries must be in sequence order/),
      inv("a repeated seq", req({ entries: [entry(1), entry(1)] }), /entries must be in sequence order/),
      inv("an op for __proto__", req({ entries: [entry(1, { ops: [{ coll: "tasks", id: "__proto__", kind: "purge", at: 1 }] })] })),
      inv("full that is no array", req({ full: {} }), /full must list at most 1000 records/),
      inv("full with an unknown collection", req({ full: [{ coll: "users", id: "a", rec: { id: "a" } }] }), /full must list \{coll, id, rec\}/),
      inv("full with a record of another id", req({ full: [{ coll: "tasks", id: "a", rec: { id: "b" } }] }), /full\.rec must be the record with that id/),
      inv("full with a record that is no object", req({ full: [{ coll: "tasks", id: "a", rec: "text" }] }), /full\.rec must be the record with that id/),
      inv("settings that is an array", req({ settings: [] }), /settings must be \{key: \{v, m, t\?\}\}/),
      inv("a setting that does not sync", req({ settings: { notASetting: { v: 1, m: 1 } } }), /settings\.notASetting is not a synced setting/),
      inv("a setting with no stamp", req({ settings: { tagColors: { v: {} } } }), /settings\.tagColors must be \{v, m, t\?\}/),
      inv("a setting with a negative stamp", req({ settings: { tagColors: { v: {}, m: -1 } } }), /settings\.tagColors must be \{v, m, t\?\}/),
      inv("a setting with item stamps that are not numbers", req({ settings: settingsT }), /settings\.tagColors\.t must be/),
      inv("ack that is an array", req({ ack: [] }), /ack must be an object of \{node: seq\}/),
      inv("ack with a fractional seq", req({ ack: { [node]: 1.5 } }), /ack must be an object of \{node: seq\}/),
      inv("want with an unknown collection", req({ want: [{ coll: "users", id: "a" }] }), /want must list at most 2000/),
      inv("want with more than 2000 items", req({ want: Array.from({ length: 2001 }, (_, i) => ({ coll: "tasks", id: "w" + i })) }), /want must list at most 2000/),
      inv("an epoch that is not 16 hex digits", req({ epoch: "zz" }), /epoch must be the epoch the server named/),
      inv("an epoch that is a number", req({ epoch: 12 }), /epoch must be the epoch the server named/),
    ], c => h.api("POST", "/v1/delta", { body: c.body }));
  });

  test("DRF-02 the plain push: read-only token (forbidden), invalid record, merge-work budget, record ceiling; nothing is applied", async () => {
    const ro = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read", "library"] } })).json.token;
    const steps = n => Array.from({ length: n }, (_, i) => ({ id: "s" + i, text: "s" + i }));
    const big = (title, at) => task("k2", title, { steps: steps(40), _clk: { "@": at, "steps$": "a" + String(at).padStart(32, "0") }, updatedAt: at });
    // the budget counts the merge work of a record the server already holds: store one first (this push is accepted)
    const first = await h.api("POST", "/v1/delta", { body: req({ full: [{ coll: "tasks", id: "k2", rec: big("big", 1000) }] }) });
    assert.equal(first.status, 200, first.text);
    const fresh = (await h.api("POST", "/v1/delta", { body: req({}) })).json; // the epoch and vector after that push
    const req2 = extra => Object.assign({ v: 1, node, epoch: fresh.epoch, vector: fresh.vector }, extra);
    const full = n => Array.from({ length: n }, (_, i) => ({ coll: "tasks", id: "m" + i, rec: task("m" + i, "m" + i) }));
    await refuses(h, [
      { name: "a read-only token pushing an entry", token: ro, body: req2({ entries: [entry(1)] }), status: 403, code: "forbidden", msg: /no write permission/ },
      { name: "a read-only token pushing a record", token: ro, body: req2({ full: [{ coll: "tasks", id: "x1", rec: task("x1", "x") }] }), status: 403, code: "forbidden" },
      { name: "a read-only token pushing a setting", token: ro, body: req2({ settings: { tagColors: { v: { a: "red" }, m: 5 } } }), status: 403, code: "forbidden" },
      inv("a record with a malformed clock", req2({ full: [{ coll: "tasks", id: "k1", rec: task("k1", "x", { _clk: { "@": 1, title: { not: "a clock" } } }) }] }), /a pushed record is not valid: .*_clk/),
      { name: "a push past the merge-work budget", body: req2({ full: [{ coll: "tasks", id: "k2", rec: Object.assign(big("big2", 2000), { title: "big2" }) }] }), status: 413, code: "merge_budget", msg: /too much merge work/ },
      { name: "a push past the record ceiling", body: req2({ full: full(3) }), status: 507, code: "max_items", msg: /^internal error$/ }, // (5xx messages are not exposed: the code says it),
    ], c => h.api("POST", "/v1/delta", { body: c.body, token: c.token }));
  });
});

describe("POST /v1/delta refusals (encrypted sync space)", () => {
  const env2 = { format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
  const batch = (node, seq, data = "c2VhbGVk") => ({ format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: Buffer.from(node + seq + data).toString("base64"), data, node, seq });
  const vq = v => Buffer.from(JSON.stringify(v)).toString("base64url");
  let h, epoch, ro;
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_RELAY_MAX_BATCHES: "3", TRELLIS_SYNC_DELTA_MAX_BODY: "4096" });
    const put = await h.api("PUT", "/v1/data?vector=" + vq({}), { body: env2 });
    assert.equal(put.status, 200, put.text); epoch = put.json.delta.epoch;
    ro = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read", "library"] } })).json.token;
  });
  after(() => h.close());
  const post = (body, token) => h.api("POST", "/v1/delta", { body: Object.assign({ v: 1, enc: true, epoch }, body), token });
  const inv = (name, body, msg) => ({ name, body, status: 400, code: "invalid_delta", msg });

  test("DRF-03 the encrypted relay: each malformed part, a batch too large, a read-only token, seq replay and gaps, a full relay", async () => {
    assert.equal((await post({ node: "eeee1", batch: batch("eeee1", 1) })).json.applied, 1);
    await refuses(h, [
      inv("version 2", { v: 2, node: "eeee1" }, /unsupported delta protocol version/),
      inv("a node that is not an HLC node id", { node: "BAD!" }, /node must be this device's HLC node id/),
      inv("a vector that is an array", { node: "eeee1", vector: [] }, /vector must be an object/),
      inv("a vector key that is no node id", { node: "eeee1", vector: { "BAD!": 1 } }, /vector must be an object/),
      inv("an epoch that is not 16 hex digits", { node: "eeee1", epoch: "zz" }, /epoch must be the epoch the server named/),
      inv("a batch of another node", { node: "eeee1", vector: { eeee1: 1 }, batch: batch("ffff1", 2) }, /a batch must be this device's own/),
      inv("a batch of another version", { node: "eeee1", vector: { eeee1: 1 }, batch: Object.assign(batch("eeee1", 2), { v: 2 }) }),
      inv("a batch with an extra field", { node: "eeee1", vector: { eeee1: 1 }, batch: Object.assign(batch("eeee1", 2), { extra: 1 }) }),
      inv("a batch whose data is not base64", { node: "eeee1", vector: { eeee1: 1 }, batch: batch("eeee1", 2, "not base64!") }),
      inv("a batch that is a plain object", { node: "eeee1", vector: { eeee1: 1 }, batch: { plain: "object" } }),
      // the request gate holds the same cap, so over HTTP it answers first; the handler's own check is called directly below
      { name: "a sealed batch past the body cap", body: { node: "eeee1", vector: { eeee1: 1 }, batch: batch("eeee1", 2, "QUFB".repeat(1100)) }, status: 413, code: "input_too_large" },
      { name: "a read-only token sending a batch", token: ro, body: { node: "eeee1", vector: { eeee1: 1 }, batch: batch("eeee1", 2) }, status: 403, code: "forbidden", msg: /no write permission/ },
      { name: "another envelope under a used seq", body: { node: "eeee1", vector: { eeee1: 1 }, batch: batch("eeee1", 1, "b3RoZXI=") }, status: 409, code: "seq_conflict", msg: /batch 1 of this device was already stored with other content/ },
      { name: "a seq that skips one", body: { node: "eeee1", vector: { eeee1: 1 }, batch: batch("eeee1", 3) }, status: 409, code: "seq_conflict", msg: /the next batch of this device must be 2/ },
    ], c => post(c.body, c.token));
    const ns = crypto.createHash("sha256").update(TOKEN_A).digest("hex");
    await refuses(h, [{ name: "a sealed batch past the handler's cap", body: { node: "eeee1", vector: { eeee1: 1 }, batch: batch("eeee1", 2, "QUFB".repeat(1100)) }, status: 413, code: "delta_too_large", msg: /the sealed batch is too large/ }],
      async c => {
        try { await h.app.service.delta(ns, Object.assign({ v: 1, enc: true, epoch }, c.body), { canWrite: true }); return { status: 200, json: {}, text: "accepted" }; }
        catch (e) { const json = Object.assign({ error: e.message }, e.extra); return { status: e.status, json, text: JSON.stringify(json) }; }
      });
    assert.equal((await post({ node: "eeee1", vector: { eeee1: 1 }, batch: batch("eeee1", 2) })).json.applied, 1);
    assert.equal((await post({ node: "eeee1", vector: { eeee1: 2 }, batch: batch("eeee1", 3) })).json.applied, 1);
    await refuses(h, [
      { name: "a batch into a full relay", body: { node: "eeee1", vector: { eeee1: 3 }, batch: batch("eeee1", 4) }, status: 507, code: "relay_full", msg: /^internal error$/ },
      { name: "a plain delta to an encrypted space", plain: true, body: { v: 1, node: "eeee1", epoch, entries: [] }, status: 409, code: "encrypted", msg: /end-to-end encrypted: send sealed batches/ },
    ], c => c.plain ? h.api("POST", "/v1/delta", { body: c.body }) : post(c.body, c.token));
  });
});
