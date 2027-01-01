/* Every refusal and fallback of the encrypted delta run (js/sync/sync-delta.js encSync), one check each: the exact code or
   fallback it gives, and that nothing it refused was applied (no record changed, no batch committed, the authenticated
   position not moved). The device is the real code (js/core/store.js, the js/sync/crdt.js op log, the engine); the codec
   and the relay are scripted fakes, so each branch is reached on purpose, including the claim branches only the E2E spaces
   codec (chainClaims) reaches. The end-to-end cases against the real server stay in sync-delta-enc.test.js (DE-xx).
     DR-01 the relay is full (507 relay_full): a forced sealed snapshot (fallback relay_full); nothing of the answer applied
     DR-02 another batch under this device's next number (409 seq_conflict): code rollback; the unacknowledged batch is kept
     DR-03 a refused request (400, 413): fallback refused (a forced sealed snapshot)
     DR-04 no delta route (404): fallback unsupported, remembered (the next run asks nothing for an hour)
     DR-05 any other request error goes up unchanged; the position does not move
     DR-06 the relay asks for a fallback (truncated): the sealed snapshot exchange with the relay's epoch and snapshot
     DR-07 an answer that is not ok: code tool_error, nothing applied
     DR-08 a batch the codec refuses (replay, tampered, gap ...): its code goes up, nothing applied or committed
     DR-09 withheld: a later batch says its sender had a batch the relay does not deliver: code withheld; the position is not saved
     DR-10 rollback: the relay no longer names this device's own batches: code rollback
     DR-11 an op log entry that is not well formed: fallback format; an op log that lost entries: fallback oplogTrunc
     DR-12 claim_chain: a claimed node's batch does not chain to the claim: the claim is dropped (the codec told), the run
           asks again from the authenticated position; claim_chain without a claim goes up
     DR-13 claim_have: a chain-point claim past what the relay holds for the node (or a relay naming no HAVE): dropped
     DR-14 claim_uncorroborated: a claim past every position authenticated batches name for the node: dropped, and the
           withheld check then runs against what this device authenticated
   The sending side, characterised (each also a check the mutation preset enc-sync showed unpinned):
     DR-15 an edit is sealed into one batch with this device's vector; once the relay names its seq the op log is
           acknowledged, the batch accepted and nothing is sent again
     DR-16 a batch the relay does not acknowledge goes again as the same envelope (same iv) and nothing is acknowledged;
           the run stops after MAX_ROUNDS asks
     DR-17 more than 500 changed records: 500 in the first batch, the rest in the next round of the same run
     DR-18 settings: a changed synced key goes in the batch once; acknowledged, it is not sent again until it changes
     DR-19 a deleted record goes as rec null with its tombstone time
     DR-20 a read-only codec (a viewer of a shared space) seals nothing and only pulls; an idle device seals an empty
           heartbeat batch on the first round only when the codec says one is due
     DR-21 a batch the codec holds (defer: its chain goes on past this answer) is offered again after the rest of the
           answer and applied then; one still held at the end is not applied and the next ask starts past it
   Run: node app/test/sync-delta-refusals.test.js (also by scripts/run-tests.js --unit) */
"use strict";
const assert = require("node:assert");
const C = require("../js/sync/crdt.js");
const H = require("../lib/hlc.js");
const DS = require("../js/sync/sync-delta.js");

const COLLS = ["tasks", "projects", "pages"];
const KEY = "srv|https://sync.example";
const X = "nodeX0000000", Y = "nodeY0000000"; // two other devices

/**
 * A device with a scripted relay and codec. answers: functions (body, D) → an answer {ok, ...} or a thrown error, one per
 * request, in order. codec: overrides of the fake codec. state: the engine's stored encrypted state to start from.
 */
function device({ answers = [], answer = null, codec = {}, state = {}, oplog = null } = {}) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); COLLS.forEach(c => Store.commitAtLoad(c));
  // meta.get hands back a copy of deltaSync, as a stored setting reads back: only what the engine saves is kept
  const m = { deviceId: "me", hlcNode: H.newNode(() => Math.random()) };
  const meta = { get: (k, d) => (k in m ? (k === "deltaSync" ? JSON.parse(JSON.stringify(m[k])) : m[k]) : d), set: (k, v) => { m[k] = v; }, all: () => Object.assign({}, m) };
  const ops = new Map(); const crdt = C.create({ store: Store, meta, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }) }); crdt.install();
  const D = { Store, S, m, meta, crdt, requests: [], snaps: [], committed: [], opened: [], dropped: [], accepted: [] };
  let bseq = 0, sealed = 0, unacked = null; D.sealed = [];
  D.codec = Object.assign({
    on: true, readOnly: false,
    pendingBatch: () => unacked, // a sealed batch the relay has not acknowledged goes again as it is
    sealBatch: async (text, mt) => { sealed++; unacked = { v: 3, node: mt.node, seq: bseq + 1, iv: "iv-own-" + sealed, text, meta: mt }; D.sealed.push(unacked); return unacked; },
    batchAccepted: b => { bseq = Math.max(bseq, b.seq); D.accepted.push(b.seq); if (unacked && unacked.iv === b.iv) unacked = null; },
    state: () => ({ bseq }),
    openBatch: async (envB, auth, upTo, o) => { D.opened.push({ node: envB.node, seq: envB.seq, auth, upTo, chain: o && o.chain }); if (envB.refuse) throw { code: envB.refuse }; return { text: envB.text, meta: { vector: envB.vector || {} } }; },
    commitBatch: envB => D.committed.push(envB.node + ":" + envB.seq),
    claimDropped: n => D.dropped.push(n),
  }, codec);
  D.setBseq = n => { bseq = n; };
  const st0 = Object.assign({ epoch: "e1", vector: {}, claim: {}, set: {}, full: [], opAck: 0, snapEtag: null }, state);
  m.deltaSync = { [KEY + "|enc"]: st0 };
  D.engine = DS.create({ store: Store, oplog: oplog ? oplog(crdt.oplog) : crdt.oplog, meta, node: crdt.node, key: KEY, codec: D.codec, applyRemote: o => Store.applyRemote(o),
    request: async body => { D.requests.push(JSON.parse(JSON.stringify(body))); const f = answer || answers.shift(); if (!f) throw new Error("no answer scripted for request " + D.requests.length); return { json: await f(body, D), bytes: 1, sent: 1 }; },
    encSnapshot: async o => { D.snaps.push(o); return { vector: {}, etag: "snap-etag", wrote: !!o.force }; },
    snapshot: async () => { throw new Error("the plain snapshot exchange must never run with encryption on"); },
    settings: () => S.settings, skip: () => [], enabled: () => true });
  D.st = () => m.deltaSync[KEY + "|enc"];
  D.titles = () => Object.values(Store.all("tasks") || {}).map(t => t.title).sort();
  D.recsOf = i => JSON.parse(D.requests[i].batch.text).recs;
  D.settingsOf = i => JSON.parse(D.requests[i].batch.text).settings;
  return D;
}
/** A batch of another device carrying one task. */
const batch = (node, seq, title, extra = {}) => Object.assign({ v: 3, node, seq, iv: `iv-${node}-${seq}`, text: JSON.stringify({ recs: [{ coll: "tasks", id: "t-" + node + seq, rec: { id: "t-" + node + seq, title, updatedAt: 1 } }], settings: {} }) }, extra);
const httpErr = (status, code) => () => { throw { status, body: code ? { code } : {} }; };
const rejects = async (p, code, msg) => { let e = null; try { await p; } catch (x) { e = x; } assert.ok(e && e.code === code, `${msg}: expected code ${code}, got ${e ? e.code || e.message : "no error"}`); return e; };
const answerOk = (o = {}) => () => Object.assign({ ok: true, vector: {}, batches: [], more: false }, o);
/** A relay that stores every batch it is sent: its vector names this device's latest seq. */
const storing = (extra = () => ({})) => { let top = 0; return (body, D) => { if (body.batch) top = Math.max(top, body.batch.seq); return Object.assign({ ok: true, vector: top ? { [body.node]: top } : {}, batches: [], more: false }, extra(body, D)); }; };

const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

ok("DR-01 relay_full (507): a forced sealed snapshot, fallback relay_full; nothing applied", async () => {
  const D = device({ answers: [httpErr(507, "relay_full")] });
  D.Store.put("tasks", { id: "mine", title: "mine" });
  const r = await D.engine.sync();
  assert.strictEqual(r.fallback, "relay_full"); assert.strictEqual(D.snaps.length, 1); assert.strictEqual(D.snaps[0].force, true, "forced");
  assert.deepStrictEqual(D.committed, []); assert.deepStrictEqual(D.titles(), ["mine"]);
});

ok("DR-02 seq_conflict (409): code rollback; the unacknowledged batch is kept for the next run, nothing acknowledged", async () => {
  const D = device({ answers: [httpErr(409, "seq_conflict")] });
  D.Store.put("tasks", { id: "mine", title: "mine" });
  const e = await rejects(D.engine.sync(), "rollback", "a batch under this device's next number");
  assert.match(e.message, /rolled back or replayed/);
  assert.ok(D.st().pend && D.st().pend.iv, "the sealed batch waits to go again as it is"); assert.strictEqual(D.st().opAck, 0, "nothing acknowledged");
  assert.deepStrictEqual(D.accepted, []); assert.strictEqual(D.snaps.length, 0, "no snapshot instead");
});

ok("DR-03 a refused request (400, 413): fallback refused, a forced sealed snapshot", async () => {
  for (const s of [400, 413]) {
    const D = device({ answers: [httpErr(s)] });
    const r = await D.engine.sync();
    assert.strictEqual(r.fallback, "refused", "status " + s); assert.strictEqual(D.snaps.length, 1); assert.strictEqual(D.snaps[0].force, true);
  }
});

ok("DR-04 no delta route (404): fallback unsupported, remembered for an hour (no request next time)", async () => {
  const D = device({ answers: [httpErr(404)] });
  let r = await D.engine.sync();
  assert.strictEqual(r.fallback, "unsupported"); assert.ok(D.st().unsupported > 0, "remembered");
  r = await D.engine.sync();
  assert.strictEqual(r.fallback, "unsupported"); assert.strictEqual(D.requests.length, 1, "the second run asked nothing"); assert.strictEqual(D.snaps.length, 2);
});

ok("DR-05 any other request error goes up unchanged; the position does not move", async () => {
  const D = device({ answers: [() => { throw { status: 503, body: { code: "busy" }, marker: 1 }; }], state: { vector: { [X]: 2 } } });
  let e = null; try { await D.engine.sync(); } catch (x) { e = x; }
  assert.ok(e && e.marker === 1 && e.status === 503, "the same error object"); assert.deepStrictEqual(D.st().vector, { [X]: 2 }); assert.strictEqual(D.snaps.length, 0);
});

ok("DR-06 the relay asks for a fallback (truncated): the sealed snapshot exchange with the relay's epoch and snapshot", async () => {
  const D = device({ answers: [answerOk({ ok: false, fallback: "truncated", epoch: "e1", snap: { etag: "s2", vector: { [X]: 4 } } })] });
  const r = await D.engine.sync();
  assert.strictEqual(r.fallback, "truncated"); assert.strictEqual(D.snaps.length, 1); assert.strictEqual(D.snaps[0].force, true);
  assert.deepStrictEqual(D.snaps[0].claim, { [X]: 4 }, "the relay's coverage is only a claim");
  assert.deepStrictEqual(D.st().vector, {}, "and never authenticated");
});

ok("DR-07 an answer that is not ok: code tool_error, nothing applied", async () => {
  const D = device({ answers: [() => ({ ok: false, batches: [batch(X, 1, "from X")] })] });
  await rejects(D.engine.sync(), "tool_error", "not understood");
  assert.deepStrictEqual(D.titles(), []); assert.deepStrictEqual(D.committed, []); assert.deepStrictEqual(D.opened, [], "no batch was even opened");
});

ok("DR-08 a batch the codec refuses: its code goes up; nothing applied or committed; the position does not move", async () => {
  for (const code of ["replay", "tampered", "gap", "plaintext_rejected"]) {
    const D = device({ answers: [answerOk({ batches: [batch(X, 1, "good"), batch(Y, 1, "bad", { refuse: code })] })] });
    await rejects(D.engine.sync(), code, "refused batch");
    assert.ok(!D.titles().includes("bad"), code + ": the refused batch's record is not applied"); assert.ok(!D.committed.includes(Y + ":1"), code + ": not committed");
    assert.strictEqual(Number(D.st().vector[Y]) || 0, 0, code + ": the position does not move");
  }
});

ok("DR-09 withheld: a later batch names a batch the relay does not deliver: code withheld; the position is not saved", async () => {
  const D = device({ answers: [answerOk({ batches: [batch(X, 1, "from X", { vector: { [Y]: 3 } })] })] });
  const e = await rejects(D.engine.sync(), "withheld", "Y's batches held back");
  assert.strictEqual(e.node, Y);
  assert.deepStrictEqual(D.st().vector, {}, "the authenticated position is not saved");
});

ok("DR-10 rollback: the relay no longer names this device's own batches", async () => {
  const D = device({ answers: [answerOk({ vector: {} })] });
  D.setBseq(5); // this device has sent 5 batches; the relay's vector names none
  await rejects(D.engine.sync(), "rollback", "own batches gone");
});

ok("DR-11 an op log entry that is not well formed: fallback format; an op log that lost entries: fallback oplogTrunc", async () => {
  let D = device({ oplog: real => Object.assign({}, real, { read: async () => [{ seq: 1, ops: [{ coll: "tasks", kind: "nonsense" }] }] }) });
  let r = await D.engine.sync();
  assert.strictEqual(r.fallback, "format"); assert.strictEqual(D.requests.length, 0, "nothing sent");
  D = device({ state: { opAck: 0 } }); D.m.oplogSeq = 3; // entries 1 to 3 were written, and are gone
  r = await D.engine.sync();
  assert.strictEqual(r.fallback, "oplogTrunc"); assert.strictEqual(D.requests.length, 0);
});

ok("DR-12 claim_chain: a claimed node's batch that does not chain drops the claim and asks again; without a claim it goes up", async () => {
  const D = device({ codec: { chainClaims: true, openBatch: async (envB, auth, upTo, o) => { D.opened.push({ node: envB.node, chain: o && o.chain }); if (o && o.chain) throw { code: "claim_chain" }; return { text: envB.text, meta: { vector: {} } }; } },
    state: { claim: { [X]: 5 }, claimIv: { [X]: "iv-claim" } },
    answers: [answerOk({ batches: [batch(X, 6, "after the claim")], have: { [X]: 6 } }), answerOk({ batches: [], have: {} })] });
  const r = await D.engine.sync();
  assert.deepStrictEqual(D.opened[0].chain, { seq: 5, iv: "iv-claim" }, "opened against the chain point");
  assert.deepStrictEqual(r.claimsDropped, [{ node: X, why: "claim_chain" }]); assert.deepStrictEqual(D.dropped, [X], "the codec is told");
  assert.ok(!D.titles().includes("after the claim"), "the batch is not applied"); assert.strictEqual(D.requests.length, 2, "asked again");
  assert.strictEqual(D.requests[1].vector[X], undefined, "from the authenticated position, not the claim");
  const E = device({ codec: { openBatch: async () => { throw { code: "claim_chain" }; } }, answers: [answerOk({ batches: [batch(X, 1, "x")] })] });
  await rejects(E.engine.sync(), "claim_chain", "no claim to drop");
});

ok("DR-13 claim_have: a claim past what the relay holds for the node, or a relay naming no HAVE: dropped", async () => {
  for (const have of [{ [X]: 3 }, undefined]) {
    const D = device({ codec: { chainClaims: true }, state: { claim: { [X]: 5 }, claimIv: { [X]: "iv-claim" } }, answers: [answerOk({ have }), answerOk({ have: {} })] });
    const r = await D.engine.sync();
    assert.deepStrictEqual(r.claimsDropped, [{ node: X, why: "claim_have" }], "HAVE " + JSON.stringify(have)); assert.deepStrictEqual(D.dropped, [X]);
    assert.strictEqual(D.requests[0].vector[X], 5, "the first request fetched from the claim"); assert.strictEqual(D.requests[1].vector[X], undefined, "the second from what was authenticated");
    assert.deepStrictEqual(D.st().claim, {}); assert.deepStrictEqual(D.st().claimIv, {});
  }
});

ok("DR-14 claim_uncorroborated: a claim past every position authenticated batches name: dropped; withheld then checks the authenticated position", async () => {
  const D = device({ codec: { chainClaims: true }, state: { claim: { [X]: 9 }, claimIv: { [X]: "iv-claim" } },
    answers: [answerOk({ batches: [batch(Y, 1, "from Y", { vector: { [X]: 4 } })], have: { [X]: 9, [Y]: 1 } }),
      answerOk({ batches: [batch(Y, 2, "Y again", { vector: { [X]: 4 } })], have: { [Y]: 2 } })] });
  const e = await rejects(D.engine.sync(), "withheld", "after the claim goes, X's batches 1 to 4 are owed");
  assert.strictEqual(e.node, X); assert.deepStrictEqual(D.dropped, [X], "the claim was dropped first");
  const r = D.requests; assert.strictEqual(r.length, 2); assert.strictEqual(r[0].vector[X], 9, "the first round fetched from the claim");
  assert.strictEqual(r[1].vector[X], undefined, "the second from what this device authenticated");
  assert.deepStrictEqual(D.st().claim, {}, "the dropped claim is saved as dropped");
});

ok("DR-15 an edit is sealed into one batch; acknowledged, the op log is acknowledged and nothing is sent again", async () => {
  const D = device({ answer: storing() });
  D.Store.put("tasks", { id: "a1", title: "alpha" });
  await D.engine.sync();
  assert.strictEqual(D.requests.length, 1, "one ask"); assert.ok(D.requests[0].batch, "with a batch");
  assert.deepStrictEqual(D.recsOf(0).map(r => r.id), ["a1"]); assert.strictEqual(D.recsOf(0)[0].rec.title, "alpha");
  assert.deepStrictEqual(D.sealed[0].meta.vector, {}, "sealed over this device's authenticated vector");
  assert.deepStrictEqual(D.accepted, [1]); assert.ok(D.st().opAck >= 1, "the op log is acknowledged"); assert.strictEqual(D.st().pend, null);
  await D.engine.sync();
  assert.strictEqual(D.requests.length, 2); assert.strictEqual(D.requests[1].batch, undefined, "nothing new to send");
});

ok("DR-16 a batch the relay does not acknowledge goes again as the same envelope; nothing is acknowledged; at most MAX_ROUNDS asks", async () => {
  const D = device({ answer: answerOk() });
  D.Store.put("tasks", { id: "a1", title: "alpha" });
  await D.engine.sync();
  assert.strictEqual(D.requests.length, 8, "MAX_ROUNDS asks, then the run ends");
  assert.strictEqual(D.sealed.length, 1, "sealed once"); assert.ok(D.requests.every(r => r.batch && r.batch.iv === D.sealed[0].iv), "the same envelope each time");
  assert.strictEqual(D.st().opAck, 0); assert.deepStrictEqual(D.accepted, []); assert.strictEqual(D.st().pend.iv, D.sealed[0].iv);
  const E = device({ answers: [answerOk(), answerOk({ vector: {} })].concat(Array(8).fill(null)).map((f, i) => f || ((b) => ({ ok: true, vector: { [b.node]: 1 }, batches: [] }))) });
  E.Store.put("tasks", { id: "b1", title: "beta" });
  await E.engine.sync();
  assert.deepStrictEqual(E.accepted, [1], "acknowledged on the third ask"); assert.strictEqual(E.requests[2].batch.iv, E.sealed[0].iv); assert.ok(E.st().opAck >= 1); assert.strictEqual(E.st().pend, null);
});

ok("DR-17 more than 500 changed records: 500 in the first batch, the rest in the next round", async () => {
  const D = device({ answer: storing() });
  for (let i = 0; i < 503; i++) D.Store.put("tasks", { id: "t" + String(i).padStart(4, "0"), title: "t" + i });
  await D.engine.sync();
  const sizes = D.requests.filter(r => r.batch).map((r, i) => JSON.parse(r.batch.text).recs.length);
  assert.deepStrictEqual(sizes, [500, 3]); assert.deepStrictEqual(D.accepted, [1, 2]);
  assert.deepStrictEqual(D.st().full, [], "nothing left over"); assert.strictEqual(D.st().pend, null);
});

ok("DR-18 a changed synced settings key goes once; acknowledged, not again until it changes", async () => {
  const D = device({ answer: storing() });
  D.S.settings.tagColors = { work: "#336699" }; D.Store.put("settings", D.S.settings);
  await D.engine.sync();
  assert.deepStrictEqual(Object.keys(D.settingsOf(0)), ["tagColors"]);
  assert.ok(D.st().set.tagColors, "the acknowledged signature is kept");
  await D.engine.sync();
  assert.strictEqual(D.requests[1].batch, undefined, "unchanged: not sent again");
  D.S.settings.tagColors = { work: "#993366" }; D.Store.put("settings", D.S.settings);
  await D.engine.sync();
  assert.deepStrictEqual(Object.keys(D.settingsOf(2)), ["tagColors"], "changed: sent again");
});

ok("DR-19 a deleted record goes as rec null with its tombstone time", async () => {
  const D = device({ answer: storing() });
  D.Store.put("tasks", { id: "gone1", title: "x" }); await D.engine.sync();
  D.Store.delete("tasks", { id: "gone1", deletedAt: 12345 }); D.m.tombstones = Object.assign({}, D.m.tombstones, { gone1: 12345 });
  await D.engine.sync();
  const r = D.recsOf(1).find(x => x.id === "gone1");
  assert.ok(r, "the delete is sent"); assert.strictEqual(r.rec, null); assert.strictEqual(r.tomb, 12345);
});

ok("DR-20 a read-only codec seals nothing and only pulls; an idle device seals an empty heartbeat on the first round when one is due", async () => {
  const D = device({ codec: { readOnly: true }, answer: answerOk({ batches: [batch(X, 1, "from X")] }) });
  D.Store.put("tasks", { id: "mine", title: "mine" });
  await D.engine.sync();
  assert.ok(D.requests.every(r => !r.batch), "nothing sent"); assert.strictEqual(D.sealed.length, 0);
  assert.ok(D.titles().includes("from X"), "it still pulls");
  let due = 0; const E = device({ codec: { beatDue: () => { due++; return true; } }, answer: storing() });
  await E.engine.sync();
  assert.strictEqual(E.sealed.length, 1, "one heartbeat"); assert.deepStrictEqual(JSON.parse(E.sealed[0].text), { recs: [], settings: {} });
  const F = device({ codec: { beatDue: () => false }, answer: storing() });
  await F.engine.sync();
  assert.strictEqual(F.sealed.length, 0, "no heartbeat when none is due");
});

ok("DR-20b a member made read-only while a sealed batch waited, and the codec no longer holds it: the sync still pulls", async () => {
  const D = device({ codec: { readOnly: true }, state: { pend: { iv: "iv-gone", cover: { opTo: 1, keys: [], settings: {} } } }, answer: answerOk({ batches: [batch(X, 1, "from X")] }) });
  await D.engine.sync();
  assert.ok(D.requests.every(r => !r.batch), "nothing sent"); assert.ok(D.titles().includes("from X"), "it pulls");
});

ok("DR-21 a held batch (defer) is offered again after the rest of the answer and applied then; one still held is not applied and the next ask starts past it", async () => {
  let offers = 0;
  const D = device({ codec: { openBatch: async (envB, auth, upTo, o) => { D.opened.push({ node: envB.node, seq: envB.seq }); if (envB.node === X && offers++ === 0) return { defer: true }; return { text: envB.text, meta: { vector: {} } }; } },
    answers: [answerOk({ batches: [batch(X, 1, "held X"), batch(Y, 1, "from Y")] })] });
  await D.engine.sync();
  assert.deepStrictEqual(D.opened.map(o => o.node + o.seq), [X + "1", Y + "1", X + "1"], "offered again after the rest");
  assert.ok(D.titles().includes("held X") && D.titles().includes("from Y")); assert.deepStrictEqual(D.committed, [Y + ":1", X + ":1"]);
  const E = device({ codec: { openBatch: async envB => (envB.node === X ? { defer: true } : { text: envB.text, meta: { vector: {} } }) },
    answers: [answerOk({ batches: [batch(X, 1, "held X")], more: true }), answerOk()] });
  await E.engine.sync();
  assert.ok(!E.titles().includes("held X"), "never applied while held"); assert.strictEqual(E.st().vector[X], undefined, "nor authenticated");
  assert.strictEqual(E.requests[1].vector[X], 1, "the next ask starts past the held batch");
});

(async () => {
  let n = 0;
  for (const [name, fn] of tests) {
    try { await fn(); n++; console.log("  ok - " + name); }
    catch (e) { console.error("  FAIL - " + name + "\n" + (e && e.stack || e)); process.exitCode = 1; }
  }
  console.log(`sync-delta-refusals.test.js: ${n} of ${tests.length} checks passed`);
})();
