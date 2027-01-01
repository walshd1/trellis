"use strict";
/* POST /v1/delta (src/delta.js; README "Delta sync"; app/CONTRACT.md "Delta sync"): entries since a per-node version vector,
   validated, merged with the snapshot merge, logged (bounded), idempotent; fallbacks; auth and token scopes. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const DL = require("../vendor/sync-delta.js");
const { startApp, task, TOKEN_A } = require("./helpers");

const H = (ms, node) => ms.toString(36).padStart(9, "0") + "0000" + node; // an HLC (vendor/sync-merge.js validClock)
const clone = o => JSON.parse(JSON.stringify(o));

/** A device that pushes like the app: records it holds, an op log with its node id and sequence numbers. */
function device(h, node) {
  const D = { node, seq: 0, recs: {}, epoch: null, vector: {}, log: [] };
  D.write = (coll, rec) => { // a local write: one entry with the patch from the record as it was
    const prev = D.recs[coll + "/" + rec.id]; const op = DL.opFor(coll, rec.id, prev ? JSON.stringify(prev) : undefined, rec);
    D.recs[coll + "/" + rec.id] = clone(rec); if (!op) return null;
    const e = { id: H(Date.now() + D.seq, node), at: Date.now(), node, seq: ++D.seq, ops: [op] }; D.log.push(e); return e;
  };
  D.purge = (coll, id, at) => { delete D.recs[coll + "/" + id]; const e = { id: H(Date.now() + D.seq, node), at, node, seq: ++D.seq, ops: [{ coll, id, kind: "purge", at }] }; D.log.push(e); return e; };
  D.req = extra => Object.assign({ v: 1, node, epoch: D.epoch, vector: D.vector, ack: D.ack || {} }, extra || {});
  D.post = (body, opts = {}) => h.api("POST", "/v1/delta", Object.assign({ body }, opts));
  /** A delta round: push the unacknowledged entries, take what comes back (as js/sync/sync-delta.js does). */
  D.sync = async (extra = {}) => {
    const entries = D.log.filter(e => e.seq > (D.vector[node] || 0));
    const r = await D.post(D.req(Object.assign({ entries }, extra)));
    if (r.status === 200 && r.json.ok && !r.json.need) {
      D.vector = r.json.vector; D.epoch = r.json.epoch;
      for (const e of r.json.entries) for (const op of e.ops) {
        const k = op.coll + "/" + op.id; const cur = D.recs[k];
        const d = DL.incoming(op.coll, op, cur ? JSON.stringify(cur) : undefined, cur);
        if (d.act === "put" || d.act === "merge") D.recs[k] = d.rec; else if (d.act === "delete") delete D.recs[k]; else if (d.act === "unresolved") D.unresolved = (D.unresolved || []).concat(k);
      }
      for (const m of r.json.merged) { if (m.rec) D.recs[m.coll + "/" + m.id] = m.rec; else delete D.recs[m.coll + "/" + m.id]; }
      if (!D.unresolved) D.ack = r.json.vector; // a clean round: the device confirms it with its next request
    }
    return r;
  };
  /** The snapshot exchange a device falls back to: PUT /v1/data?delta=node:seq, then the merged copy. */
  D.snapshot = async () => {
    const snap = { format: "trellis-sync", version: 1, deviceId: node, savedAt: Date.now(), tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} };
    for (const [k, r] of Object.entries(D.recs)) { const [c] = k.split("/"); snap[c][r.id] = r; }
    const put = await h.api("PUT", "/v1/data?delta=" + node + ":" + D.seq, { body: snap });
    assert.equal(put.status, 200, JSON.stringify(put.json));
    assert.ok(put.json.delta && /^[0-9a-f]{16}$/.test(put.json.delta.epoch), "the answer names the log to continue from");
    D.epoch = put.json.delta.epoch; D.vector = put.json.delta.vector;
    const got = (await h.api("GET", "/v1/data")).json; D.recs = {};
    for (const c of ["tasks", "projects", "pages"]) for (const [id, r] of Object.entries(got[c] || {})) D.recs[c + "/" + id] = r;
    return put;
  };
  return D;
}
const t1 = (extra = {}) => task("t1", "Buy milk", Object.assign({ notes: "x".repeat(300), createdAt: 1000, updatedAt: 2000 }, extra));

describe("POST /v1/delta", () => {
  let h; before(async () => { h = await startApp(); }); after(() => h.close());

  test("DS-01 a new device falls back to the snapshot exchange (epoch), which names the log's epoch and vector; then it pulls", async () => {
    const A = device(h, "aaaa1");
    const r = await A.post(A.req());
    assert.equal(r.status, 200); assert.equal(r.json.fallback, "epoch");
    await A.snapshot();
    const p = await A.sync();
    assert.equal(p.status, 200); assert.equal(p.json.ok, true); assert.deepEqual(p.json.entries, []); assert.equal(p.json.applied, 0);
    assert.equal(p.json.vector.aaaa1, 0);
  });

  test("DS-02 a pushed patch is merged into the server's copy and logged; another device gets the server's patch and applies it exactly", async () => {
    const A = device(h, "aaaa2"), B = device(h, "bbbb2");
    A.write("tasks", t1()); await A.snapshot(); await B.snapshot();
    assert.ok(B.recs["tasks/t1"], "B has the task");
    const edited = Object.assign(clone(A.recs["tasks/t1"]), { title: "Buy oat milk", updatedAt: 3000 });
    A.write("tasks", edited);
    const p = await A.sync();
    assert.equal(p.json.applied, 1); assert.deepEqual(p.json.merged, [], "the server's copy is A's");
    assert.equal((await h.api("GET", "/v1/data")).json.tasks.t1.title, "Buy oat milk");
    const q = await B.sync();
    const op = q.json.entries.flatMap(e => e.ops).find(o => o.id === "t1");
    assert.equal(op.kind, "patch", "a patch, not the whole record"); assert.ok(JSON.stringify(op).length < 300);
    assert.deepEqual(B.recs["tasks/t1"], (await h.api("GET", "/v1/data")).json.tasks.t1, "B holds the server's version byte for byte");
    assert.equal(B.unresolved, undefined);
  });

  test("DS-03 idempotent: resending a push changes nothing (data.json, the log, the answer)", async () => {
    const A = device(h, "aaaa3"); await A.snapshot();
    const t = Object.assign(t1(), { id: "t3", title: "Idem" }); A.write("tasks", t);
    const body = A.req({ entries: A.log.slice() });
    const r1 = await A.post(body); assert.equal(r1.json.applied, 1);
    const data1 = fs.readFileSync(path.join(h.dataDir, nsOf(), "data.json"), "utf8"); const log1 = fs.readFileSync(path.join(h.dataDir, nsOf(), "delta.json"), "utf8");
    const r2 = await A.post(body); assert.equal(r2.status, 200); assert.equal(r2.json.applied, 0, "already applied");
    assert.equal(fs.readFileSync(path.join(h.dataDir, nsOf(), "data.json"), "utf8"), data1, "data.json unchanged");
    assert.equal(JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(), "delta.json"), "utf8")).entries.length, JSON.parse(log1).entries.length, "no new log entry");
  });

  test("DS-04 a patch for a version the server does not hold: need [...] and nothing changes; sent whole it is merged", async () => {
    const A = device(h, "aaaa4"); await A.snapshot();
    const t = Object.assign(t1(), { id: "t4" }); A.recs["tasks/t4"] = Object.assign(clone(t), { title: "a version the server never saw" });
    A.write("tasks", Object.assign(clone(t), { title: "edited", updatedAt: 5000 }));
    const etag = (await h.api("GET", "/v1/data")).headers.get("etag");
    const r = await A.sync();
    assert.deepEqual(r.json.need.map(x => [x.coll, x.id, x.why]), [["tasks", "t4", "base"]]);
    assert.equal((await h.api("GET", "/v1/data")).headers.get("etag"), etag, "nothing written");
    const r2 = await A.sync({ full: [{ coll: "tasks", id: "t4", rec: A.recs["tasks/t4"] }] });
    assert.equal(r2.json.applied, 1); assert.equal((await h.api("GET", "/v1/data")).json.tasks.t4.title, "edited");
  });

  test("DS-05 entries that do not follow on from what the server applied: fallback gap", async () => {
    const A = device(h, "aaaa5"); await A.snapshot();
    A.write("tasks", Object.assign(t1(), { id: "t5a" })); A.write("tasks", Object.assign(t1(), { id: "t5b" }));
    const r = await A.post(A.req({ entries: A.log.slice(1) }));
    assert.equal(r.json.fallback, "gap"); assert.equal(r.json.have, A.seq - 2);
  });

  test("DS-06 concurrent edits of one task: the device that pushes second sends it whole and gets the merged copy back (both edits)", async () => {
    const A = device(h, "aaaa6"), B = device(h, "bbbb6");
    const base = task("t6", "Plan", { createdAt: 1000, updatedAt: 2000, notes: "n".repeat(200), _clk: { "@": 2000, title: H(2000, "aaaa6"), notes: H(2000, "aaaa6") } });
    A.write("tasks", base); await A.snapshot(); await B.snapshot();
    A.write("tasks", Object.assign(clone(A.recs["tasks/t6"]), { title: "Plan trip", updatedAt: 3000, _clk: Object.assign(clone(base._clk), { "@": 3000, title: H(3000, "aaaa6") }) }));
    B.write("tasks", Object.assign(clone(B.recs["tasks/t6"]), { due: "2026-12-01", updatedAt: 3100, _clk: Object.assign(clone(base._clk), { "@": 3100, due: H(3100, "bbbb6") }) }));
    assert.equal((await A.sync()).json.applied, 1);
    const n = await B.sync(); assert.equal(n.json.need[0].id, "t6");
    const m = await B.sync({ full: [{ coll: "tasks", id: "t6", rec: B.recs["tasks/t6"] }] });
    assert.equal(m.json.applied, 1);
    assert.equal(B.recs["tasks/t6"].title, "Plan trip"); assert.equal(B.recs["tasks/t6"].due, "2026-12-01");
    await A.sync(); assert.deepEqual(A.recs["tasks/t6"], B.recs["tasks/t6"], "A converges on the same record");
  });

  test("DS-07 REST writes and old clients' snapshot uploads are in the log (node _srv), so delta devices see them", async () => {
    const A = device(h, "aaaa7"); await A.snapshot();
    const c = await h.api("POST", "/v1/tasks", { body: { title: "From REST" } }); assert.equal(c.status, 201);
    const old = { format: "trellis-sync", version: 1, deviceId: "old", savedAt: Date.now(), tasks: { o7: task("o7", "From an old client") }, projects: {}, settings: {}, tombstones: {} };
    assert.equal((await h.api("PUT", "/v1/data", { body: old })).status, 200);
    const r = await A.sync();
    assert.ok(r.json.entries.every(e => e.node === "_srv"));
    assert.ok(A.recs["tasks/" + c.json.id], "the REST task arrived"); assert.equal(A.recs["tasks/o7"].title, "From an old client");
    const del = await h.api("DELETE", "/v1/tasks/o7?purge=1"); assert.ok(del.status < 300, String(del.status));
    await A.sync();
    const srv = (await h.api("GET", "/v1/data")).json;
    assert.equal(!!A.recs["tasks/o7"], !!srv.tasks.o7, "a delete reaches the device as the server holds it");
  });

  test("DS-08 the log is reset (new epoch: devices fall back) when data.json changed without a log entry", async () => {
    const A = device(h, "aaaa8"); await A.snapshot();
    const f = path.join(h.dataDir, nsOf(), "data.json"); const s = JSON.parse(fs.readFileSync(f, "utf8")); s.tasks.zz = task("zz", "behind the log's back"); fs.writeFileSync(f, JSON.stringify(s));
    const r = await A.sync(); assert.equal(r.json.fallback, "epoch"); assert.notEqual(r.json.epoch, A.epoch);
    await A.snapshot(); assert.equal((await A.sync()).json.ok, true);
  });

  test("DS-09 settings keys travel with their stamps and merge like the snapshot merge's per-key rule", async () => {
    const A = device(h, "aaaa9"), B = device(h, "bbbb9"); await A.snapshot(); await B.snapshot();
    const r = await A.sync({ settings: { contexts: { v: ["@home", "@work"], m: Date.now() } } });
    assert.equal(r.json.applied, 0); assert.deepEqual(r.json.mergedSettings, {});
    assert.deepEqual((await h.api("GET", "/v1/data")).json.settings.contexts, ["@home", "@work"]);
    const q = await B.sync(); const st = q.json.entries.map(e => e.st).find(Boolean);
    assert.deepEqual(st.contexts.v, ["@home", "@work"]);
    const older = await B.sync({ settings: { contexts: { v: ["@old"], m: 5 } } });
    assert.deepEqual(older.json.mergedSettings.contexts.v, ["@home", "@work", "@old"], "an older stamp merges per item, the newer order first");
  });
});

describe("POST /v1/delta: validation, caps, scopes", () => {
  let h; before(async () => { h = await startApp({ TRELLIS_SYNC_MAX_MERGE_ITEMS: "50", TRELLIS_SYNC_MAX_ITEMS: "5" }); }); after(() => h.close());

  test("DS-10 malformed requests are refused with code invalid_delta; nothing nested past 64 levels (too_deep); caps (delta_too_large)", async () => {
    const A = device(h, "cccc1"); await A.snapshot();
    const bad = [{}, { v: 2, node: "cccc1" }, { v: 1, node: "BAD!" }, { v: 1, node: "cccc1", vector: [] }, { v: 1, node: "cccc1", vector: { x: -1 } },
      { v: 1, node: "cccc1", epoch: A.epoch, entries: [{ id: "nope", node: "cccc1", seq: 1, ops: [] }] },
      { v: 1, node: "cccc1", epoch: A.epoch, entries: [{ id: H(1, "dddd1"), node: "dddd1", seq: 1, ops: [] }] },
      { v: 1, node: "cccc1", epoch: A.epoch, entries: [{ id: H(1, "cccc1"), node: "cccc1", seq: 1, ops: [{ coll: "tasks", id: "__proto__", kind: "purge", at: 1 }] }] },
      { v: 1, node: "cccc1", epoch: A.epoch, settings: { notASetting: { v: 1, m: 1 } } }, { v: 1, node: "cccc1", epoch: A.epoch, full: [{ coll: "tasks", id: "a", rec: { id: "b" } }] },
      { v: 1, node: "cccc1", epoch: "zz" }];
    for (const b of bad) { const r = await A.post(b); assert.equal(r.status, 400, JSON.stringify(b).slice(0, 120) + " → " + r.status); assert.equal(r.json.code, "invalid_delta"); }
    let deep = {}; const root = deep; for (let i = 0; i < 200; i++) { deep.x = {}; deep = deep.x; }
    const d = await A.post(A.req({ full: [{ coll: "tasks", id: "dp", rec: { id: "dp", title: "x", deep: root } }] }));
    assert.equal(d.status, 400); assert.equal(d.json.code, "too_deep");
    const many = Array.from({ length: DL.MAX_REQ_ENTRIES + 1 }, (_, i) => ({ id: H(1000 + i, "cccc1"), node: "cccc1", seq: i + 1, ops: [] }));
    const m = await A.post(A.req({ entries: many })); assert.equal(m.status, 413); assert.equal(m.json.code, "delta_too_large");
  });

  test("SEC-CU01 an op, a full record or a want whose id holds a quote, angle bracket, ampersand, backtick or whitespace is refused (invalid_delta)", async () => {
    const A = device(h, "cccc4"); await A.snapshot();
    for (const id of ['x"><img src=x onerror=alert(1)>', "a b", "a&b", "a`b", "x'y"]) {
      const bad = [{ entries: [{ id: H(1, "cccc4"), node: "cccc4", seq: 1, ops: [{ coll: "tasks", id, kind: "purge", at: 1 }] }] },
        { full: [{ coll: "tasks", id, rec: task(id, "x") }] }, { want: [{ coll: "tasks", id }] }];
      for (const b of bad) { const r = await A.post(A.req(b)); assert.equal(r.status, 400, JSON.stringify(b).slice(0, 120)); assert.equal(r.json.code, "invalid_delta"); }
    }
  });

  test("DS-11 a pushed record is validated like an upload (_clk shape), the merge-work budget (R5-02) and the record ceiling hold", async () => {
    const A = device(h, "cccc2"); await A.snapshot();
    const r = await A.sync({ full: [{ coll: "tasks", id: "k1", rec: task("k1", "x", { _clk: { "@": 1, title: { not: "a clock" } } }) }] });
    assert.equal(r.status, 400); assert.equal(r.json.code, "invalid_delta"); assert.match(r.json.error, /_clk/);
    const steps = Array.from({ length: 40 }, (_, i) => ({ id: "s" + i, text: "s" + i }));
    const big = task("k2", "big", { steps, _clk: { "@": 1000, "steps$": "a" + "0".repeat(32) }, updatedAt: 1000 });
    assert.equal((await A.sync({ full: [{ coll: "tasks", id: "k2", rec: big }] })).json.applied, 0);
    const big2 = Object.assign(clone(big), { title: "big2", updatedAt: 2000, _clk: { "@": 2000, "steps$": "a" + "1".repeat(32) } });
    const w = await A.sync({ full: [{ coll: "tasks", id: "k2", rec: big2 }] });
    assert.equal(w.status, 413); assert.equal(w.json.code, "merge_budget");
    const full = n => Array.from({ length: n }, (_, i) => ({ coll: "tasks", id: "m" + n + i, rec: task("m" + n + i, "m" + i) }));
    assert.equal((await A.sync({ full: full(4) })).json.ok, true, "up to the ceiling (5 tasks)");
    const c = await A.sync({ full: full(2) }); assert.equal(c.status, 507); assert.equal(c.json.code, "max_items");
  });

  test("DS-12 auth and token scopes: no token 401; capture-only 403; read-only pulls but cannot push; project-limited tokens refused", async () => {
    const A = device(h, "cccc3"); await A.snapshot();
    assert.equal((await A.post(A.req(), { token: null })).status, 401);
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "c" } })).json.token;
    assert.equal((await A.post(A.req(), { token: cap })).status, 403);
    const ro = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read", "library"] } })).json.token;
    assert.equal((await A.post(A.req(), { token: ro })).json.ok, true, "a read-only token pulls");
    A.write("projects", { id: "r1", name: "Project", createdAt: 1, updatedAt: 1 }); // (tasks are at this server's ceiling of 5)
    const pr = await A.post(A.req({ entries: A.log }), { token: ro }); assert.equal(pr.status, 403);
    const wo = (await h.api("POST", "/v1/api-tokens", { body: { label: "wo", scopes: ["write"] } })).json.token;
    assert.equal((await A.post(A.req(), { token: wo })).status, 403, "write without read cannot sync");
    const lim = (await h.api("POST", "/v1/api-tokens", { body: { label: "lim", scopes: ["read", "write"], projects: ["p1"] } })).json.token;
    assert.equal((await A.post(A.req({ entries: A.log }), { token: lim })).status, 403, "a project-limited token cannot read or write other data through deltas");
    const rw = (await h.api("POST", "/v1/api-tokens", { body: { label: "rw", scopes: ["read", "write", "library"] } })).json.token;
    assert.equal((await A.post(A.req({ entries: A.log }), { token: rw })).json.applied, 1);
  });
});

describe("POST /v1/delta: log bounds, encrypted spaces, switched off", () => {
  test("DS-13 the log keeps at most TRELLIS_SYNC_DELTA_MAX_ENTRIES: a device whose vector needs dropped entries falls back (truncated)", async () => {
    const h = await startApp({ TRELLIS_SYNC_DELTA_MAX_ENTRIES: "3" });
    try {
      const A = device(h, "eeee1"), B = device(h, "ffff1"); await A.snapshot(); await B.snapshot();
      for (let i = 0; i < 5; i++) { A.write("tasks", task("x" + i, "x" + i)); assert.equal((await A.sync()).json.applied, 1); }
      const r = await B.sync(); assert.equal(r.json.fallback, "truncated");
      await B.snapshot(); assert.equal((await B.sync()).json.ok, true); assert.ok(B.recs["tasks/x4"]);
      const log = JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(), "delta.json"), "utf8"));
      assert.ok(log.entries.length <= 3); assert.ok(log.floor.eeee1 >= 2);
    } finally { await h.close(); }
  });
  test("DS-14 an encrypted sync space refuses plain deltas (409 encrypted); TRELLIS_SYNC_DELTA=off answers 404 (an older server)", async () => {
    const h = await startApp();
    try {
      const env = { format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
      assert.equal((await h.api("PUT", "/v1/data", { body: env })).status, 200);
      const r = await h.api("POST", "/v1/delta", { body: { v: 1, node: "gggg1" } }); assert.equal(r.status, 409); assert.equal(r.json.code, "encrypted");
    } finally { await h.close(); }
    const g = await startApp({ TRELLIS_SYNC_DELTA: "off" });
    try { assert.equal((await g.api("POST", "/v1/delta", { body: { v: 1, node: "gggg2" } })).status, 404); } finally { await g.close(); }
  });
});

function nsOf() { return require("node:crypto").createHash("sha256").update(TOKEN_A).digest("hex"); }

describe("POST /v1/delta with enc: true (the encrypted relay)", () => {
  const env2 = { format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
  const batch = (node, seq, data = "c2VhbGVk") => ({ format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: Buffer.from(node + seq + data).toString("base64"), data, node, seq });
  const vq = v => Buffer.from(JSON.stringify(v)).toString("base64url");
  async function encSpace(h) {
    const put = await h.api("PUT", "/v1/data?vector=" + vq({}), { body: env2 }); assert.equal(put.status, 200);
    assert.ok(put.json.delta && put.json.delta.epoch, "an encrypted upload with ?vector names the relay");
    return put.json.delta.epoch;
  }
  test("DS-15 sealed batches are stored by node and seq and handed out by vector, never read; resending one changes nothing", async () => {
    const h = await startApp();
    try {
      const epoch = await encSpace(h);
      const post = body => h.api("POST", "/v1/delta", { body: Object.assign({ v: 1, enc: true, epoch }, body) });
      assert.equal((await post({ node: "aaaa1", batch: batch("aaaa1", 1) })).json.applied, 1);
      assert.equal((await post({ node: "aaaa1", vector: { aaaa1: 1 }, batch: batch("aaaa1", 2) })).json.applied, 1);
      const again = await post({ node: "aaaa1", vector: { aaaa1: 2 }, batch: batch("aaaa1", 2) }); assert.equal(again.status, 200); assert.equal(again.json.applied, 0, "the same envelope again: stored once");
      const b = await post({ node: "bbbb1" }); assert.deepEqual(b.json.batches.map(x => [x.node, x.seq]), [["aaaa1", 1], ["aaaa1", 2]]);
      assert.deepEqual(b.json.vector, { aaaa1: 2, bbbb1: 0 }); assert.equal(b.json.snap.etag, (await h.api("GET", "/v1/data")).headers.get("etag"));
      const part = await post({ node: "bbbb1", vector: { aaaa1: 1 } }); assert.deepEqual(part.json.batches.map(x => x.seq), [2], "only what the vector lacks");
    } finally { await h.close(); }
  });
  test("DS-16 replay and gaps from the sender: another envelope under a used seq, or a seq that does not follow on, is refused (409 seq_conflict)", async () => {
    const h = await startApp();
    try {
      const epoch = await encSpace(h);
      const post = body => h.api("POST", "/v1/delta", { body: Object.assign({ v: 1, enc: true, epoch }, body) });
      await post({ node: "aaaa2", batch: batch("aaaa2", 1) });
      const fork = await post({ node: "aaaa2", vector: { aaaa2: 1 }, batch: batch("aaaa2", 1, "b3RoZXI=") }); assert.equal(fork.status, 409); assert.equal(fork.json.code, "seq_conflict"); assert.equal(fork.json.have, 1);
      const gap = await post({ node: "aaaa2", vector: { aaaa2: 1 }, batch: batch("aaaa2", 3) }); assert.equal(gap.status, 409); assert.equal(gap.json.code, "seq_conflict");
      const splice = await post({ node: "aaaa2", batch: batch("bbbb2", 2) }); assert.equal(splice.status, 400, "a batch under another node's name"); assert.equal(splice.json.code, "invalid_delta");
      for (const bad of [Object.assign(batch("aaaa2", 2), { v: 2 }), Object.assign(batch("aaaa2", 2), { extra: 1 }), Object.assign(batch("aaaa2", 2), { data: "not base64!" }), { plain: "object" }]) {
        const r = await post({ node: "aaaa2", vector: { aaaa2: 1 }, batch: bad }); assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 60));
      }
    } finally { await h.close(); }
  });
  test("DS-17 compaction: an encrypted upload with ?vector drops the batches it covers; a vector that needs them falls back (truncated); a full relay refuses (507)", async () => {
    const h = await startApp({ TRELLIS_SYNC_RELAY_MAX_BATCHES: "4" });
    try {
      const epoch = await encSpace(h);
      const post = body => h.api("POST", "/v1/delta", { body: Object.assign({ v: 1, enc: true, epoch }, body) });
      for (let s = 1; s <= 3; s++) { const r = await post({ node: "aaaa3", vector: { aaaa3: s - 1 }, batch: batch("aaaa3", s) }); assert.equal(r.json.compact, s >= 3, "asked to compact past half the bound"); }
      assert.equal((await post({ node: "aaaa3", vector: { aaaa3: 3 }, batch: batch("aaaa3", 4) })).json.applied, 1);
      const full = await post({ node: "aaaa3", vector: { aaaa3: 4 }, batch: batch("aaaa3", 5) }); assert.equal(full.status, 507); assert.equal(full.json.code, "relay_full");
      const etag = (await h.api("GET", "/v1/data")).headers.get("etag");
      const put = await h.api("PUT", "/v1/data?vector=" + vq({ aaaa3: 3, zzzz9: 99 }), { body: Object.assign({}, env2, { iv: "bmV3" }), headers: { "If-Match": etag } });
      assert.equal(put.status, 200); assert.deepEqual(put.json.delta.snap, { aaaa3: 3 }, "never more than the relay holds");
      const lag = await post({ node: "bbbb3", vector: { aaaa3: 1 } }); assert.equal(lag.json.fallback, "truncated");
      const fresh = await post({ node: "bbbb3", vector: { aaaa3: 3 } }); assert.deepEqual(fresh.json.batches.map(x => x.seq), [4]); assert.deepEqual(fresh.json.snap.vector, { aaaa3: 3 });
      assert.equal((await post({ node: "aaaa3", vector: { aaaa3: 4 }, batch: batch("aaaa3", 5) })).json.applied, 1, "room again");
    } finally { await h.close(); }
  });
  test("DS-18 a plain sync space: an encrypted delta falls back (the device's sealed snapshot replaces it first); a stale epoch falls back", async () => {
    const h = await startApp();
    try {
      await h.api("PUT", "/v1/data", { body: { format: "trellis-sync", version: 1, tasks: { t: task("t", "plain") }, projects: {}, settings: {}, tombstones: {} } });
      const r = await h.api("POST", "/v1/delta", { body: { v: 1, enc: true, node: "aaaa4" } }); assert.equal(r.json.fallback, "epoch"); assert.equal(r.json.plain, true);
      const etag = (await h.api("GET", "/v1/data")).headers.get("etag");
      const put = await h.api("PUT", "/v1/data?vector=" + vq({}), { body: env2, headers: { "If-Match": etag } }); assert.equal(put.status, 200);
      const old = await h.api("POST", "/v1/delta", { body: { v: 1, enc: true, node: "aaaa4", epoch: "0123456789abcdef" } }); assert.equal(old.json.fallback, "epoch"); assert.equal(old.json.epoch, put.json.delta.epoch);
    } finally { await h.close(); }
  });
});

describe("POST /v1/delta: known nodes and tombstone collection", () => {
  const tomb = (ms, node) => "~" + H(ms, node) + "~" + H(ms - 1000, node);
  /** A task whose checklist lost item s9 (an item tombstone in its clocks, as CF.stamp writes one). */
  const withTomb = (id, ms) => task(id, "Pack", { createdAt: 1000, updatedAt: ms, steps: [{ id: "s1", text: "passport" }], _clk: { "@": ms, title: H(1000, "aaaa9"), "steps.s1": H(1000, "aaaa9"), "steps.s9": tomb(ms, "aaaa9"), "steps$": "a" + "0".repeat(32) } });
  test("DS-19 an item tombstone every known node has seen is collected (logged under _srv, so every device drops it); an older client's upload holds collection back", async () => {
    let T = Date.UTC(2026, 10, 20, 12); const h = await startApp({}, { clock: () => new Date(T) });
    try {
      const A = device(h, "aaaa9"), B = device(h, "bbbb9"); await A.snapshot(); await B.snapshot(); await A.sync(); await B.sync();
      A.write("tasks", withTomb("g1", T)); await A.sync(); await B.sync(); // both have the tombstone now
      T += 1000; A.write("tasks", task("g0", "a push before B confirmed")); await A.sync();
      assert.ok((await h.api("GET", "/v1/data")).json.tasks.g1._clk["steps.s9"], "kept until B confirms it applied it (its next request's ack)");
      await B.sync(); // B confirms
      assert.ok((await h.api("GET", "/v1/data")).json.tasks.g1._clk["steps.s9"], "stored with its tombstone");
      T += 1000; A.write("tasks", task("g2", "next push")); const r = await A.sync();
      const srv = (await h.api("GET", "/v1/data")).json.tasks.g1;
      assert.equal(srv._clk["steps.s9"], undefined, "collected: every known node had seen it");
      assert.ok(r.json.entries.some(e => e.node === "_srv" && e.ops.some(o => o.id === "g1")), "the pushing device gets the collection too");
      await B.sync(); assert.deepEqual(A.recs["tasks/g1"], srv); assert.deepEqual(B.recs["tasks/g1"], srv, "every device drops it");
      // an older client uploads a snapshot: devices without vectors might still hold the item, so nothing is collected
      await h.api("PUT", "/v1/data", { body: { format: "trellis-sync", version: 1, deviceId: "old", savedAt: T, tasks: { o1: task("o1", "old") }, projects: {}, settings: {}, tombstones: {} } });
      A.write("tasks", withTomb("g3", T)); await A.sync(); await B.sync(); await B.sync(); await A.sync();
      T += 1000; A.write("tasks", task("g4", "push")); await A.sync();
      assert.ok((await h.api("GET", "/v1/data")).json.tasks.g3._clk["steps.s9"], "kept while an older client syncs");
    } finally { await h.close(); }
  });
  test("DS-20 a node that has not synced for TRELLIS_SYNC_DELTA_STALE_DAYS is dropped (it no longer holds collection back) and must take the snapshot exchange when it comes back", async () => {
    let T = Date.UTC(2026, 10, 20, 12); const h = await startApp({ TRELLIS_SYNC_DELTA_STALE_DAYS: "30" }, { clock: () => new Date(T) });
    try {
      const A = device(h, "aaaa8"), B = device(h, "bbbb8"); await A.snapshot(); await B.snapshot(); await B.sync();
      A.write("tasks", withTomb("h1", T)); await A.sync(); // B never sees the tombstone
      T += 1000; A.write("tasks", task("h2", "x")); await A.sync();
      assert.ok((await h.api("GET", "/v1/data")).json.tasks.h1._clk["steps.s9"], "B has not seen it: kept");
      for (let d = 0; d < 4; d++) { T += 8 * 864e5; A.write("tasks", task("h3" + d, "x")); assert.equal((await A.sync()).json.ok, true, "A keeps syncing"); } // B is stale now: dropped
      T += 1000; A.write("tasks", task("h4", "x")); await A.sync();
      assert.equal((await h.api("GET", "/v1/data")).json.tasks.h1._clk["steps.s9"], undefined, "collected once B was dropped");
      const back = await B.sync(); assert.equal(back.json.fallback, "stale");
      await B.snapshot(); const again = await B.sync(); assert.equal(again.json.ok, true, "known again after the snapshot exchange");
      assert.deepEqual(B.recs["tasks/h4"], (await h.api("GET", "/v1/data")).json.tasks.h4);
    } finally { await h.close(); }
  });
});

describe("POST /v1/delta: red team round 6", () => {
  const logOf = h => { const ns = fs.readdirSync(h.dataDir).find(d => fs.existsSync(path.join(h.dataDir, d, "delta.json"))); const f = path.join(h.dataDir, ns, "delta.json"); return { log: JSON.parse(fs.readFileSync(f, "utf8")), bytes: fs.statSync(f).size }; };
  const bigAck = () => { const a = {}; for (let i = 0; i < 1000; i++) a["zz" + i.toString(36)] = i + 1; return a; };
  const emptySnap = () => ({ format: "trellis-sync", version: 1, savedAt: Date.now(), tasks: {}, projects: {}, settings: {}, tombstones: {} });
  test("DS-21 R6-02 the node table is bounded: pulls (read-only or from unknown nodes) add no node, acks keep only the log's nodes, past TRELLIS_SYNC_DELTA_MAX_NODES the least recently seen go (snapshot exchange when they come back)", async () => {
    let T = Date.UTC(2026, 10, 20, 12); const h = await startApp({ TRELLIS_SYNC_DELTA_MAX_NODES: "5" }, { clock: () => new Date(T) });
    try {
      const A = device(h, "aaaa21"); await A.snapshot(); A.write("tasks", t1()); assert.equal((await A.sync()).json.applied, 1);
      const before = logOf(h);
      // a read-only token pulls from many node ids with 1000-key acks: it gets the entries, the log does not change
      const ro = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read", "library"] } })).json.token;
      for (let i = 0; i < 40; i++) {
        const r = await h.api("POST", "/v1/delta", { token: ro, body: { v: 1, node: "ro" + i, epoch: A.epoch, vector: {}, ack: bigAck() } });
        assert.equal(r.json.ok, true, "a read-only device pulls");
        if (i === 0) assert.ok(r.json.entries.some(e => e.ops.some(o => o.id === "t1")), "and gets the changes");
      }
      // the server's own token from node ids the log does not know: snapshot exchange first, nothing stored
      for (let i = 0; i < 40; i++) assert.equal((await h.api("POST", "/v1/delta", { body: { v: 1, node: "un" + i, epoch: A.epoch, vector: {}, ack: bigAck() } })).json.fallback, "stale");
      const mid = logOf(h);
      assert.deepEqual(Object.keys(mid.log.nodes), Object.keys(before.log.nodes), "no node added by pulls");
      assert.ok(mid.bytes <= before.bytes + 64, `delta.json did not grow (${before.bytes} -> ${mid.bytes} bytes)`);
      // nodes registered by the snapshot exchange (write scope), each acking 1000 nodes: the table stays within its bounds
      for (let i = 0; i < 30; i++) {
        T += 1000; const n = "nn" + i;
        const put = await h.api("PUT", "/v1/data?delta=" + n + ":0", { body: emptySnap() }); assert.equal(put.status, 200);
        assert.equal((await h.api("POST", "/v1/delta", { body: { v: 1, node: n, epoch: put.json.delta.epoch, vector: put.json.delta.vector, ack: bigAck() } })).json.ok, true);
      }
      const after = logOf(h);
      assert.ok(Object.keys(after.log.nodes).length <= 5, `at most 5 known nodes (${Object.keys(after.log.nodes).length})`);
      const logNodes = new Set([...Object.keys(after.log.seq), ...Object.keys(after.log.floor)]);
      for (const x of Object.values(after.log.nodes)) assert.ok(Object.keys(x.ack || {}).every(k => logNodes.has(k)), "a stored ack names only nodes the log holds");
      assert.ok(after.bytes < 20000, `delta.json stays small (${after.bytes} bytes)`);
      // A was the least recently seen: evicted, it takes the snapshot exchange and continues
      T += 1000; assert.equal((await A.sync()).json.fallback, "stale");
      await A.snapshot(); A.write("tasks", t1({ title: "back" })); const back = await A.sync(); assert.equal(back.json.ok, true); assert.equal(back.json.applied, 1);
    } finally { await h.close(); }
  });
  test("DS-23 R6-01 a claim (PUT ?delta=<node>:<seq>) never moves the server's seq for a node; a node bound to its key cannot be pushed, acknowledged or revived by anyone else", async () => {
    let T = Date.UTC(2026, 10, 20, 12); const h = await startApp({ TRELLIS_SYNC_DELTA_STALE_DAYS: "30" }, { clock: () => new Date(T) });
    try {
      const HUGE = 900000000000000; const KEY = "k".repeat(24) + "victim";
      const ourKey = (D, k) => { const s0 = D.sync, p0 = D.post; D.post = (body, o) => p0(Object.assign({}, body, { key: k }), o); D.snapshotKeyed = async () => { const put = await h.api("PUT", "/v1/data?delta=" + D.node + ":" + D.seq + "&dk=" + k, { body: { format: "trellis-sync", version: 1, savedAt: T, tasks: {}, projects: {}, settings: {}, tombstones: {} } }); D.epoch = put.json.delta.epoch; D.vector = put.json.delta.vector; return put; }; return s0; };
      const forge = async (node, seq, vector) => h.api("POST", "/v1/delta", { body: { v: 1, node, epoch: V.epoch, vector, entries: [{ id: H(T, node), at: T, node, seq, ops: [DL.opFor("tasks", "x" + seq, undefined, task("x" + seq, "forged"))] }] } });
      // an unbound node (an older client: no key): the claim cannot hurt it
      const U = device(h, "unbound23"); await U.snapshot(); U.write("tasks", task("u1", "one")); assert.equal((await U.sync()).json.applied, 1);
      const cur = await h.api("GET", "/v1/data");
      await h.api("PUT", "/v1/data?delta=unbound23:" + HUGE, { body: cur.json });
      const lg = logOf(h).log; assert.equal(lg.seq.unbound23, 1, "the claim did not move the server's seq for the node");
      U.write("tasks", task("u2", "two")); const up = await U.sync(); assert.equal(up.json.applied, 1, "the device's next push is applied"); assert.equal(up.json.vector.unbound23, 2);
      assert.ok((await h.api("GET", "/v1/data")).json.tasks.u2);
      // a bound node: pushes, acks and revivals under its id need its key
      const V = device(h, "victim23"); ourKey(V, KEY); await V.snapshotKeyed(); V.write("tasks", task("v1", "one")); assert.equal((await V.sync()).json.applied, 1);
      assert.ok(logOf(h).log.keys.victim23, "bound on first use");
      await h.api("PUT", "/v1/data?delta=victim23:" + HUGE, { body: (await h.api("GET", "/v1/data")).json }); // no key
      assert.equal((await forge("victim23", 2, { victim23: 1 })).json.fallback, "node_key", "a push without the key is refused");
      assert.equal((await forge("victim23", HUGE + 1, { victim23: HUGE })).json.fallback, "node_key");
      const ackBefore = clone(logOf(h).log.nodes.victim23.ack);
      await h.api("POST", "/v1/delta", { body: { v: 1, node: "victim23", key: "z".repeat(32), epoch: V.epoch, vector: {}, ack: {} } }); // a pull with a wrong key changes nothing
      assert.deepEqual(logOf(h).log.nodes.victim23.ack, ackBefore, "nor can anyone else acknowledge for it");
      V.write("tasks", task("v2", "two")); const vp = await V.sync(); assert.equal(vp.json.applied, 1, "the victim's push is applied"); assert.equal(vp.json.vector.victim23, 2);
      assert.equal(logOf(h).log.seq.victim23, 2);
      // a stale bound node is not made known again by someone else's claim (it would skip the snapshot exchange it needs)
      for (let d = 0; d < 5; d++) { T += 8 * 864e5; U.write("tasks", task("u3" + d, "x")); await U.sync(); }
      assert.ok(!logOf(h).log.nodes.victim23, "dropped as stale");
      await h.api("PUT", "/v1/data?delta=victim23:3", { body: (await h.api("GET", "/v1/data")).json });
      assert.ok(!logOf(h).log.nodes.victim23, "a claim without its key does not revive it");
      assert.equal((await V.sync()).json.fallback, "stale");
      await V.snapshotKeyed(); assert.equal((await V.sync()).json.ok, true, "its own snapshot exchange does");
    } finally { await h.close(); }
  });
  test("DS-22 R6-02 past TRELLIS_SYNC_DELTA_MAX_LOG_NODES distinct nodes with entries the log starts a new epoch (devices fall back once and continue)", async () => {
    const h = await startApp({ TRELLIS_SYNC_DELTA_MAX_LOG_NODES: "3" });
    try {
      const devs = ["aaaa22", "bbbb22", "cccc22", "dddd22"].map(n => device(h, n));
      for (const D of devs.slice(0, 3)) { await D.snapshot(); D.write("projects", { id: "p" + D.node, name: D.node, createdAt: 1, updatedAt: 1 }); assert.equal((await D.sync()).json.applied, 1); }
      const D = devs[3]; await D.snapshot(); D.write("projects", { id: "p" + D.node, name: D.node, createdAt: 1, updatedAt: 1 }); await D.sync(); // the fourth node in the log
      const r = await devs[0].sync(); assert.equal(r.json.fallback, "epoch", "four nodes with entries: a new epoch");
      assert.ok(Object.keys(logOf(h).log.seq).length <= 3);
      await devs[0].snapshot(); assert.equal((await devs[0].sync()).json.ok, true, "continues from the snapshot exchange");
    } finally { await h.close(); }
  });
});
