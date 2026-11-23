"use strict";
/* node app/test/envelope4.test.js — envelope v4: signed sealed batches on a channel (js/sync/sync.js Keyring channel() /
   sealBatch4 / openBatch4; docs/P2P-MULTIUSER-PLAN.md F-B, CONTRACT.md "Envelope v4"), checked against a signed roster
   (lib/roster.js) with device keys (js/spaces/identity.js). E4-01…13: round trip, tamper, wrong signer, node not owned by the
   signer, removed key past its cutoff, replay, gap, fork, channel isolation (from each other and from the v3 relay
   stream), plaintext and malformed envelopes, epochs, prototype-named nodes, v2/v3 unchanged. */
const assert = require("node:assert");
const S = require("../js/sync/sync.js");
const I = require("../js/spaces/identity.js");
const R = require("../lib/roster.js");
const H = require("../lib/hlc.js");
const subtle = globalThis.crypto.subtle;

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const T0 = Date.UTC(2026, 10, 20, 9, 0);
const hlc = ms => H.encode(T0 + ms, 0, "t1");
const CH = "p2p:grpA", CH2 = "p2p:grpB";
let K = {}, ROSTER = null, GKEY = null, GKEY2 = null;

async function dev(name) { const id = I.create({ store: I.memoryStore() }); const p = await id.get(); return Object.assign({ name, id, signer: await id.signer() }, p); }
const addOp = (k, role, nodes) => ({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role, nodes });
async function setup() {
  K = { adm: await dev("admin"), A: await dev("A"), B: await dev("B"), M: await dev("M"), X: await dev("X"), stranger: await dev("stranger") };
  const s = (k, f) => R.signOp(Object.assign({ ch: CH }, f), k.signer);
  const g = await s(K.adm, { at: hlc(0), op: { type: "genesis", admin: K.adm.kid, signPub: K.adm.signPub, dhPub: K.adm.dhPub, name: "", kind: "p2p" } });
  const a = await s(K.adm, { parents: [g.id], at: hlc(1), op: addOp(K.A, "device", ["na", "constructor"]) });
  const b = await s(K.adm, { parents: [a.id], at: hlc(2), op: addOp(K.B, "device", ["nb"]) });
  const m = await s(K.adm, { parents: [b.id], at: hlc(3), op: addOp(K.M, "device", ["nm"]) });
  const x = await s(K.adm, { parents: [m.id], at: hlc(4), op: addOp(K.X, "device", ["nx", "nx2"]) });
  const rm = await s(K.adm, { parents: [x.id], at: hlc(5), op: { type: "remove", kid: K.X.kid, cutoff: { nx: 2 } } });
  ROSTER = await R.build(CH, [g, a, b, m, x, rm]);
  assert.strictEqual(ROSTER.ignored.size, 0);
  GKEY = globalThis.crypto.getRandomValues(new Uint8Array(32)); GKEY2 = globalThis.crypto.getRandomValues(new Uint8Array(32));
}
/** A device's Keyring with the group key of CH (epoch 1); persisted state goes to `saved`. */
async function ring(extra = {}) {
  const saved = { st: null }; const kr = S.Keyring(Object.assign({ onState: st => { saved.st = st; } }, extra));
  await kr.channel(CH).setKey(1, GKEY); kr.saved = saved; return kr;
}
const payload = n => JSON.stringify({ recs: [{ coll: "tasks", id: "t" + n, rec: { id: "t" + n, title: "secret title " + n } }], settings: [] });
async function sealFrom(kr, who, node, n, extra = {}) { const env = await kr.sealBatch4(CH, payload(n), Object.assign({ node, vector: { [node]: n - 1 } }, extra), who.signer); kr.batchAccepted4(CH, env); return env; }
const ctx = (o = {}) => Object.assign({ roster: ROSTER }, o);
const codeIs = c => e => { assert.strictEqual(e && e.code, c, "expected " + c + ", got " + JSON.stringify(e && (e.code || e.message || e))); return true; };
/** Re-sign an envelope after changing it (what a group-key holder with its own key could do). */
async function resign(env, who) {
  const aad = new TextEncoder().encode(JSON.stringify([env.format, env.v, env.ch, env.epoch, env.iv, env.node, env.seq, env.kid]));
  const h = new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(env.data)));
  const all = new Uint8Array(aad.length + 32); all.set(aad); all.set(h, aad.length);
  return Object.assign({}, env, { sig: Buffer.from(await who.id.sign(all)).toString("base64") });
}
/** Seal by hand: header and sealed meta chosen separately (for the "sealed meta differs" case). */
async function handSeal(who, hdr, meta, text, key = GKEY) {
  const k = await subtle.importKey("raw", key, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const env = { format: "trellis-sync-enc", v: 4, ch: hdr.ch || CH, epoch: hdr.epoch || 1, iv: Buffer.from(iv).toString("base64"), data: "", node: hdr.node, seq: hdr.seq, kid: who.kid, sig: "" };
  const aad = new TextEncoder().encode(JSON.stringify([env.format, env.v, env.ch, env.epoch, env.iv, env.node, env.seq, env.kid]));
  env.data = Buffer.from(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, k, new TextEncoder().encode(text === undefined ? "TRELLIS-ENC4\n" + JSON.stringify(meta) + "\n{}" : text))).toString("base64");
  return resign(env, who);
}

test("E4-01 round trip: header in clear, payload and meta sealed and signed; seq / prev chain; pending resend; v3 stream untouched", async () => {
  const a = await ring(), b = await ring();
  const e1 = await a.sealBatch4(CH, payload(1), { node: "na", vector: { na: 0, nb: 4, ghost: 9, "Bad!": 1 }, low: hlc(9), at: T0 }, K.A.signer);
  assert.deepStrictEqual(Object.keys(e1).sort(), ["ch", "data", "epoch", "format", "iv", "kid", "node", "seq", "sig", "v"]);
  assert.strictEqual(e1.v, 4); assert.strictEqual(e1.ch, CH); assert.strictEqual(e1.epoch, 1); assert.strictEqual(e1.seq, 1); assert.strictEqual(e1.node, "na"); assert.strictEqual(e1.kid, K.A.kid);
  assert.ok(!JSON.stringify(e1).includes("secret title"));
  assert.strictEqual(Buffer.from(e1.sig, "base64").length, 64);
  assert.strictEqual(a.channel(CH).pending(), e1, "kept pending until accepted (a lost send resends it)"); assert.strictEqual(a.channel(CH).state().bseq, 0);
  a.batchAccepted4(CH, e1);
  const e2 = await a.sealBatch4(CH, payload(2), { node: "na" }, K.A.signer); a.batchAccepted4(CH, e2);
  assert.strictEqual(e2.seq, 2);
  const o1 = await b.openBatch4(CH, e1, ctx());
  assert.strictEqual(o1.text, payload(1));
  assert.deepStrictEqual(o1.meta, { node: "na", seq: 1, prev: "", vector: { nb: 4 }, low: hlc(9), at: T0 }, "the vector keeps only roster nodes with a positive seq");
  b.commitBatch4(CH, e1);
  const o2 = await b.openBatch4(CH, e2, ctx()); assert.strictEqual(o2.meta.prev, e1.iv); b.commitBatch4(CH, e2);
  // the v3 relay stream and replay state are separate
  const st = a.state(); assert.strictEqual(st.bseq, 0); assert.strictEqual(st.bprev, ""); assert.deepStrictEqual(st.bseen, {});
  assert.deepStrictEqual(st.ch[CH].bseq, 2); assert.deepStrictEqual(b.state().ch[CH].bseen, { na: 2 });
  assert.deepStrictEqual(a.saved.st.ch[CH].bseen, { na: 2 }, "the channel state reaches onState (device meta syncEnc.ch)");
  // a Keyring made from the saved state continues the stream
  const a2 = S.Keyring(a.saved.st); await a2.channel(CH).setKey(1, GKEY);
  const e3 = await a2.sealBatch4(CH, payload(3), { node: "na" }, K.A.signer); assert.strictEqual(e3.seq, 3);
  assert.strictEqual((await b.openBatch4(CH, e3, ctx())).meta.prev, e2.iv);
});

test("E4-02 tamper: changed ciphertext or header → bad_signature; a signer's own garbage → tampered; sealed node / seq differ → tampered", async () => {
  const a = await ring(), b = await ring(); const e1 = await sealFrom(a, K.A, "na", 1);
  const flip = s => (s[10] === "A" ? s.slice(0, 10) + "B" + s.slice(11) : s.slice(0, 10) + "A" + s.slice(11));
  await assert.rejects(b.openBatch4(CH, Object.assign({}, e1, { data: flip(e1.data) }), ctx()), codeIs("bad_signature"));
  await assert.rejects(b.openBatch4(CH, Object.assign({}, e1, { iv: flip(e1.iv) }), ctx()), codeIs("bad_signature"));
  await assert.rejects(b.openBatch4(CH, Object.assign({}, e1, { epoch: 2 }), ctx()), codeIs("bad_signature"));
  await assert.rejects(b.openBatch4(CH, Object.assign({}, e1, { sig: flip(e1.sig) }), ctx()), codeIs("bad_signature"));
  await assert.rejects(b.openBatch4(CH, Object.assign({}, e1, { node: "constructor" }), ctx()), codeIs("bad_signature"), "moved to another node of the same key");
  // A (a member) signs a changed ciphertext: the signature is A's, but AES-GCM does not authenticate it
  await assert.rejects(b.openBatch4(CH, await resign(Object.assign({}, e1, { data: flip(e1.data) }), K.A), ctx()), codeIs("tampered"));
  // sealed meta that names another position than the header
  const bad = await handSeal(K.A, { node: "na", seq: 1 }, { node: "na", seq: 5, prev: "", vector: {} });
  await assert.rejects(b.openBatch4(CH, bad, ctx()), codeIs("tampered"));
  const bad2 = await handSeal(K.A, { node: "na", seq: 1 }, null, "not the v4 plaintext");
  await assert.rejects(b.openBatch4(CH, bad2, ctx()), codeIs("tampered"));
  // a deeply nested sealed meta is pruned, never walked (R4-01)
  const deep = await handSeal(K.A, { node: "na", seq: 1 }, { node: "na", seq: 1, prev: "", vector: JSON.parse("[".repeat(500) + "]".repeat(500)) });
  const od = await b.openBatch4(CH, deep, ctx()); assert.deepStrictEqual(od.meta.vector, {});
});

test("E4-03 wrong signer: a batch claiming another member's kid fails its signature; an unknown kid is refused before any crypto", async () => {
  const b = await ring();
  const m = await ring(); // M holds the group key, but not B's private key
  const forged = await m.sealBatch4(CH, payload(1), { node: "nb" }, { kid: K.B.kid, sign: bytes => K.M.id.sign(bytes) });
  await assert.rejects(b.openBatch4(CH, forged, ctx()), codeIs("bad_signature"));
  const s = await ring(); const env = await s.sealBatch4(CH, payload(1), { node: "nb" }, K.stranger.signer);
  let verified = 0;
  await assert.rejects(b.openBatch4(CH, env, ctx({ verify: async () => { verified++; return true; } })), codeIs("unknown_signer"));
  assert.strictEqual(verified, 0, "the roster check comes before the signature");
  await assert.rejects(b.openBatch4(CH, Object.assign({}, env, { kid: "a".repeat(26) }), ctx()), codeIs("unknown_signer"));
  assert.strictEqual(b.channel(CH).state().bseen.nb, undefined, "nothing recorded");
});

test("E4-04 node not owned by the signer (R6-01 for peers): M signs as itself for A's node → node_not_owned; nodes nobody owns too", async () => {
  const b = await ring(); const m = await ring();
  const env = await m.sealBatch4(CH, payload(1), { node: "na" }, K.M.signer);
  await assert.rejects(b.openBatch4(CH, env, ctx()), codeIs("node_not_owned"));
  const env2 = await (await ring()).sealBatch4(CH, payload(1), { node: "zz" }, K.M.signer);
  await assert.rejects(b.openBatch4(CH, env2, ctx()), codeIs("node_not_owned"));
  // M's own node opens
  const ok = await (await ring()).sealBatch4(CH, payload(1), { node: "nm" }, K.M.signer);
  assert.strictEqual((await b.openBatch4(CH, ok, ctx())).text, payload(1));
});

test("E4-05 cutoff: a removed key's batches up to cutoff[node] still open (late delivery), later ones and unnamed nodes are refused, even under the old epoch", async () => {
  const x = await ring(), b = await ring();
  const e = []; for (let i = 1; i <= 3; i++) e.push(await sealFrom(x, K.X, "nx", i));
  assert.strictEqual(ROSTER.member(K.X.kid).status, "removed");
  for (const env of e.slice(0, 2)) { await b.openBatch4(CH, env, ctx()); b.commitBatch4(CH, env); }
  await assert.rejects(b.openBatch4(CH, e[2], ctx()), codeIs("cutoff"));
  const y = await ring(); const other = await y.sealBatch4(CH, payload(1), { node: "nx2" }, K.X.signer);
  await assert.rejects(b.openBatch4(CH, other, ctx()), e2 => e2.code === "cutoff" && e2.cutoff === 0);
});

test("E4-06 replay: the same envelope again is a dup; an older seq or another envelope under a used seq → replay", async () => {
  const a = await ring(), b = await ring();
  const e1 = await sealFrom(a, K.A, "na", 1), e2 = await sealFrom(a, K.A, "na", 2);
  await b.openBatch4(CH, e1, ctx()); b.commitBatch4(CH, e1); await b.openBatch4(CH, e2, ctx()); b.commitBatch4(CH, e2);
  assert.deepStrictEqual(await b.openBatch4(CH, e2, ctx()), { dup: true });
  await assert.rejects(b.openBatch4(CH, e1, ctx()), codeIs("replay"));
  // another seq-2 envelope from A (a second device state, or a replayed fork): replay, not a dup
  const a2 = await ring(); await sealFrom(a2, K.A, "na", 1); const alt2 = await sealFrom(a2, K.A, "na", 2);
  await assert.rejects(b.openBatch4(CH, alt2, ctx()), codeIs("replay"));
  // positions carried by an authenticated snapshot (expect) count as seen
  const c = await ring(); await assert.rejects(c.openBatch4(CH, e1, ctx({ expect: 1 })), codeIs("replay"));
});

test("E4-07 gap: a seq past the next one expected is refused (never empty-and-permissive); upTo and anchor() set the start", async () => {
  const a = await ring(), b = await ring();
  const e = []; for (let i = 1; i <= 4; i++) e.push(await sealFrom(a, K.A, "na", i));
  await assert.rejects(b.openBatch4(CH, e[2], ctx()), err => err.code === "gap" && err.expected === 1, "a fresh channel expects seq 1, not anything");
  assert.strictEqual((await b.openBatch4(CH, e[2], ctx({ upTo: 3 }))).meta.seq, 3, "re-anchoring up to upTo");
  b.channel(CH).anchor({ na: 2, constructor: 5, "Bad!": 3, nb: -1 });
  assert.deepStrictEqual(b.channel(CH).state().bseen, { na: 2, constructor: 5 });
  b.channel(CH).anchor({ na: 1 }); assert.strictEqual(b.channel(CH).state().bseen.na, 2, "anchor never lowers a position");
  await assert.rejects(b.openBatch4(CH, e[1], ctx()), codeIs("replay"));
  await assert.rejects(b.openBatch4(CH, e[3], ctx()), codeIs("gap"));
  const o = await b.openBatch4(CH, e[2], ctx()); assert.strictEqual(o.meta.seq, 3); b.commitBatch4(CH, e[2]);
  assert.strictEqual((await b.openBatch4(CH, e[3], ctx())).meta.prev, e[2].iv);
});

test("E4-08 fork: a batch whose sealed prev is not the IV of the node's previous batch → fork", async () => {
  const a = await ring(), b = await ring();
  const e1 = await sealFrom(a, K.A, "na", 1);
  await b.openBatch4(CH, e1, ctx()); b.commitBatch4(CH, e1);
  const fork = await ring(); await sealFrom(fork, K.A, "na", 1); const f2 = await sealFrom(fork, K.A, "na", 2); // a second history of A
  await assert.rejects(b.openBatch4(CH, f2, ctx()), codeIs("fork"));
  const e2 = await sealFrom(a, K.A, "na", 2); assert.strictEqual((await b.openBatch4(CH, e2, ctx())).meta.prev, e1.iv);
});

test("E4-09 channel isolation: another channel's batch is refused here; streams, keys and replay state are per channel; a moved ch fails the signature", async () => {
  const a = await ring(), b = await ring();
  await a.channel(CH2).setKey(1, GKEY2); await b.channel(CH2).setKey(1, GKEY2);
  const x1 = await a.sealBatch4(CH2, payload(1), { node: "na" }, K.A.signer); a.batchAccepted4(CH2, x1);
  const y1 = await sealFrom(a, K.A, "na", 1), y2 = await sealFrom(a, K.A, "na", 2);
  assert.strictEqual(x1.seq, 1); assert.strictEqual(y1.seq, 1, "each channel counts its own batches");
  await assert.rejects(b.openBatch4(CH, x1, ctx()), codeIs("wrong_channel"));
  await assert.rejects(b.openBatch4(CH2, Object.assign({}, y1, { ch: CH2 }), ctx()), codeIs("bad_signature"), "ch is signed and bound");
  await b.openBatch4(CH, y1, ctx()); b.commitBatch4(CH, y1); await b.openBatch4(CH, y2, ctx()); b.commitBatch4(CH, y2);
  assert.strictEqual((await b.openBatch4(CH2, x1, ctx())).meta.seq, 1, "CH's positions do not make CH2's seq 1 a replay");
  // keys are per channel: a ring without CH2's key cannot open it
  const c = await ring(); await assert.rejects(c.openBatch4(CH2, x1, ctx()), codeIs("needs_key"));
  // the v3 relay stream does not see v4 at all
  const v3 = S.Keyring({ on: true }); await v3.unlock("passphrase for v3");
  const env3 = await v3.sealBatch(payload(9), { node: "na", vector: {} }); assert.strictEqual(env3.seq, 1);
  await v3.channel(CH).setKey(1, GKEY); const e4 = await v3.sealBatch4(CH, payload(9), { node: "na" }, K.A.signer); assert.strictEqual(e4.seq, 1);
  v3.batchAccepted(env3); assert.strictEqual(v3.state().bseq, 1); assert.strictEqual(v3.state().ch[CH].bseq, 0);
  await assert.rejects(v3.openBatch(e4, 0), e => e.code === "bad_file" || e.code === "needs_passphrase", "a v4 envelope is never a v3 batch");
  await assert.rejects(b.openBatch4(CH, env3, ctx()), codeIs("bad_file"), "a v3 envelope is never a v4 batch");
  assert.throws(() => b.channel("server"), codeIs("bad_channel")); assert.throws(() => b.channel("p2p:"), codeIs("bad_channel"));
});

test("E4-10 no plaintext path; malformed and oversize envelopes; roster required; keys and epochs", async () => {
  const a = await ring(), b = await ring(); const e1 = await sealFrom(a, K.A, "na", 1);
  await assert.rejects(b.openBatch4(CH, { format: "trellis-sync", tasks: {} }, ctx()), codeIs("plaintext_rejected"));
  await assert.rejects(b.openBatch4(CH, null, ctx()), codeIs("plaintext_rejected"));
  for (const bad of [Object.assign({}, e1, { extra: 1 }), Object.assign({}, e1, { seq: 0 }), Object.assign({}, e1, { seq: "1" }), Object.assign({}, e1, { epoch: 0 }), Object.assign({}, e1, { node: "NA" }), Object.assign({}, e1, { kid: "x" }), Object.assign({}, e1, { iv: "short" }), Object.assign({}, e1, { sig: "" }), Object.assign({}, e1, { vector: {} })])
    await assert.rejects(b.openBatch4(CH, bad, ctx()), codeIs("bad_file"));
  const keep = S.maxSyncBytes(); S.setMaxBytes(1000);
  try { await assert.rejects(b.openBatch4(CH, Object.assign({}, e1, { data: "A".repeat(2000) }), ctx()), codeIs("too_large")); } finally { S.setMaxBytes(keep); }
  await assert.rejects(b.openBatch4(CH, e1, {}), codeIs("no_roster"));
  await assert.rejects(b.openBatch4(CH, e1, { roster: { member: "x" } }), codeIs("no_roster"));
  // epochs: a batch under epoch 2 needs epoch 2's key; minEpoch refuses old ones
  await a.channel(CH).setKey(2, GKEY2); const e2 = await a.sealBatch4(CH, payload(2), { node: "na" }, K.A.signer); a.batchAccepted4(CH, e2);
  assert.strictEqual(e2.epoch, 2, "sealing uses the highest epoch held");
  await b.openBatch4(CH, e1, ctx()); b.commitBatch4(CH, e1);
  await assert.rejects(b.openBatch4(CH, e2, ctx()), codeIs("needs_key"));
  await b.channel(CH).setKey(2, GKEY2); assert.strictEqual((await b.openBatch4(CH, e2, ctx())).meta.seq, 2);
  const c = await ring(); await assert.rejects(c.openBatch4(CH, e1, ctx({ minEpoch: 2 })), codeIs("old_epoch"));
  // sealing needs a key and a signer
  const n = S.Keyring({}); await assert.rejects(n.sealBatch4(CH, "{}", { node: "na" }, K.A.signer), codeIs("needs_key"));
  await assert.rejects(a.sealBatch4(CH, "{}", { node: "na" }, null), codeIs("no_identity"));
  await assert.rejects(a.sealBatch4(CH, "{}", { node: "Bad node" }, K.A.signer), codeIs("bad_file"));
  await assert.rejects(a.channel(CH).setKey(3, new Uint8Array(16)), codeIs("bad_file"));
});

test("E4-11 prototype-named nodes (constructor) are ordinary: own-key reads only, positions per node", async () => {
  const a = await ring(), b = await ring();
  const fresh = await ring();
  const c1 = await fresh.sealBatch4(CH, payload(1), { node: "constructor", vector: { constructor: 0, na: 3, tostring: 2 } }, K.A.signer); fresh.batchAccepted4(CH, c1);
  await assert.rejects(b.openBatch4(CH, Object.assign({}, c1, { seq: 2 }), ctx()), codeIs("bad_signature"));
  const o = await b.openBatch4(CH, c1, ctx()); assert.deepStrictEqual(o.meta.vector, { na: 3 }); b.commitBatch4(CH, c1);
  assert.deepStrictEqual(await b.openBatch4(CH, c1, ctx()), { dup: true });
  const e1 = await sealFrom(a, K.A, "na", 1); assert.strictEqual((await b.openBatch4(CH, e1, ctx())).meta.seq, 1, "na's stream is separate from constructor's");
  assert.strictEqual(Object.getPrototypeOf(b.state().ch[CH].bseen), Object.prototype); assert.strictEqual(({}).constructor, Object);
});

test("E4-12 behaviour-neutral: a Keyring that never used a channel has no ch in its state; v2 snapshots and v3 batches round-trip as before", async () => {
  const kr = S.Keyring({ on: true }); await kr.unlock("correct horse battery");
  assert.ok(!("ch" in kr.state()));
  const text = await kr.encode('{"format":"trellis-sync"}', { deviceId: "d1", savedAt: 1 }); assert.strictEqual(JSON.parse(text).v, 2);
  const other = S.Keyring({ on: true, salt: kr.salt }); await other.unlock("correct horse battery");
  assert.strictEqual(await other.decode(text), '{"format":"trellis-sync"}');
  const b = await kr.sealBatch('{"recs":[]}', { node: "na", vector: {} }); assert.strictEqual(b.v, 3);
  const o = await other.openBatch(b, 0); assert.strictEqual(o.text, '{"recs":[]}'); other.commitBatch(b);
  assert.ok(!("ch" in other.state()));
});

test("E4-13 verify hook and the exported helpers: encryptBatch4 / decryptBatch4 / verifySig", async () => {
  assert.strictEqual(typeof S.encryptBatch4, "function"); assert.strictEqual(typeof S.decryptBatch4, "function");
  const sig = await K.A.id.sign(new TextEncoder().encode("x"));
  assert.strictEqual(await S.verifySig(K.A.signPub, new TextEncoder().encode("x"), Buffer.from(sig).toString("base64")), true);
  assert.strictEqual(await S.verifySig(K.B.signPub, new TextEncoder().encode("x"), Buffer.from(sig).toString("base64")), false);
  assert.strictEqual(await S.verifySig("junk", new TextEncoder().encode("x"), "junk"), false);
  const a = await ring(), b = await ring(); const e1 = await sealFrom(a, K.A, "na", 1);
  await assert.rejects(b.openBatch4(CH, e1, ctx({ verify: async () => false })), codeIs("bad_signature"));
});

(async () => {
  await setup();
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok  ", name); }
    catch (e) { failed++; console.log("  FAIL", name, "\n", e && e.stack || e); }
  }
  console.log(`\nenvelope4: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
