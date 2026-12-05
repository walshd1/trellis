"use strict";
/* node app/test/p2p-rdv.test.js — rendezvous ids and sealed signalling messages of direct sync (lib/p2p-rdv.js;
   docs/P2P-MULTIUSER-PLAN.md step P6; CONTRACT.md "Peer sync", "Signalling"). The relay (server/src/signal.js, or a device
   forwarding SIG) is treated as hostile: it may drop, delay, replay or change blobs, and must learn nothing but sizes and
   timing.
   RDV-01 room ids: HKDF of the group key, worked out independently here with node:crypto; they differ per epoch, per day and
          per group, carry nothing of gid or key, and the neighbouring day's room is listened on only near the boundary
   RDV-02 seal / open round trip; the plaintext is padded (hello, offer and answer blobs have the same size); nothing of the
          message (kids, nonce, SDP) is in the blob
   RDV-03 a hostile relay: a flipped bit anywhere, a blob moved to another room or day, another group's key, the previous
          epoch's key (a removed device) all fail as bad_seal; a replayed blob fails as replay; truncation as bad_blob
   RDV-04 a group member cannot speak as another (bad_sig), a removed member is a stranger, a stale or future time is
          refused, a message for another device is not_mine, the device's own message is self
   RDV-05 message shapes: unknown fields, a hello with SDP, an answer without re, an offer to "*" are refused when sealing
   RDV-06 fuzz: random changes to a blob either open as the original message or throw a {code} */
const assert = require("node:assert");
const nodeCrypto = require("node:crypto");
const { webcrypto } = nodeCrypto;
const R = require("../lib/p2p-rdv.js");

let passed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const C = webcrypto;
const b64u = u => Buffer.from(u).toString("base64url");
const gidOf = n => b64u(Buffer.alloc(16, n));
async function device() {
  const kp = await C.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const signPub = Buffer.from(await C.subtle.exportKey("spki", kp.publicKey)).toString("base64");
  const h = nodeCrypto.createHash("sha256").update(signPub).digest(); let kid = ""; for (let i = 0; i < 26; i++) kid += "abcdefghijklmnopqrstuvwxyz234567"[h[i] & 31];
  return { kid, signPub, sign: async b => new Uint8Array(await C.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, b)) };
}
const NOW = Date.UTC(2026, 10, 22, 12, 0, 0);
const msgOf = (k, from, to, extra = {}) => Object.assign({ k, from: from.kid, to: to === "*" ? "*" : to.kid, n: R.nonce(C), at: NOW }, extra);
const SDP = b64u(nodeCrypto.randomBytes(150));

test("RDV-01 room ids are HKDF(K_g) per epoch and day, unlinkable to the group id and key", async () => {
  const raw = new Uint8Array(32).fill(7), gid = gidOf(1), slot = R.slotOf(NOW);
  const want = b64u(nodeCrypto.hkdfSync("sha256", Buffer.from(raw), Buffer.alloc(16, 1), Buffer.from("trellis-rdv-v1\n1\n" + slot), 32));
  assert.strictEqual(await R.room(raw, gid, 1, slot, C), want, "matches an independent HKDF");
  assert.match(want, /^[A-Za-z0-9_-]{43}$/);
  const ids = new Set([await R.room(raw, gid, 1, slot, C), await R.room(raw, gid, 2, slot, C), await R.room(raw, gid, 1, slot + 1, C), await R.room(raw, gidOf(2), 1, slot, C), await R.room(new Uint8Array(32).fill(8), gid, 1, slot, C)]);
  assert.strictEqual(ids.size, 5, "epoch, day, group and key each change the id");
  assert.ok(!want.includes(gid.slice(0, 8)));
  const mid = await R.rooms(raw, gid, 1, slot * R.SLOT_MS + R.SLOT_MS / 2, C); assert.deepStrictEqual(mid.map(x => x.slot), [slot]);
  const early = await R.rooms(raw, gid, 1, slot * R.SLOT_MS + 60000, C); assert.deepStrictEqual(early.map(x => x.slot), [slot, slot - 1]);
  const late = await R.rooms(raw, gid, 1, (slot + 1) * R.SLOT_MS - 60000, C); assert.deepStrictEqual(late.map(x => x.slot), [slot, slot + 1]);
});

test("RDV-02 seal / open round trip; same-size padded blobs that show nothing of the message", async () => {
  const A = await device(), B = await device(); const raw = new Uint8Array(32).fill(3), gid = gidOf(4), slot = R.slotOf(NOW);
  const member = kid => ({ [A.kid]: A, [B.kid]: B }[kid] || null);
  const keys = [{ raw, gid, epoch: 1, slot }];
  const hello = msgOf("hello", A, "*"), offer = msgOf("offer", A, B, { sdp: SDP }), answer = msgOf("answer", B, A, { sdp: SDP, re: offer.n });
  const bh = await R.seal({ raw, gid, epoch: 1, slot, msg: hello, sign: A.sign, crypto: C });
  const bo = await R.seal({ raw, gid, epoch: 1, slot, msg: offer, sign: A.sign, crypto: C });
  const ba = await R.seal({ raw, gid, epoch: 1, slot, msg: answer, sign: B.sign, crypto: C });
  assert.ok(bh.length === bo.length && bo.length === ba.length, `padded to one size: ${bh.length}, ${bo.length}, ${ba.length}`);
  for (const [blob, m] of [[bh, hello], [bo, offer]]) {
    const r = await R.open(blob, { keys, member, me: B.kid, now: NOW + 5000, seen: R.replayCache(), crypto: C });
    assert.deepStrictEqual(r.msg, m); assert.strictEqual(r.epoch, 1); assert.strictEqual(r.room, await R.room(raw, gid, 1, slot, C));
  }
  const r = await R.open(ba, { keys, member, me: A.kid, now: NOW, crypto: C }); assert.strictEqual(r.msg.re, offer.n);
  const bytes = Buffer.from(bo, "base64url").toString("latin1");
  for (const s of [A.kid, B.kid, offer.n, SDP, Buffer.from(SDP, "base64url").toString("latin1").slice(0, 12), "offer", "trellis"]) assert.ok(!bo.includes(s) && !bytes.includes(s), "the blob shows nothing of " + s.slice(0, 12));
});

test("RDV-03 a hostile relay: tampering, another room, group or epoch → bad_seal; a replay → replay", async () => {
  const A = await device(), B = await device(); const raw = new Uint8Array(32).fill(5), raw2 = new Uint8Array(32).fill(6), gid = gidOf(9), slot = R.slotOf(NOW);
  const member = kid => (kid === A.kid ? A : null);
  const blob = await R.seal({ raw, gid, epoch: 1, slot, msg: msgOf("offer", A, B, { sdp: SDP }), sign: A.sign, crypto: C });
  const opts = keys => ({ keys, member, me: B.kid, now: NOW, seen: R.replayCache(), crypto: C });
  const code = async (b, o) => { try { await R.open(b, o); return "opened"; } catch (e) { return e.code; } };
  const u = Buffer.from(blob, "base64url");
  for (const at of [1, 5, 13, 20, 100, u.length - 1]) { const t = Buffer.from(u); t[at] ^= 1; assert.strictEqual(await code(b64u(t), opts([{ raw, gid, epoch: 1, slot }])), "bad_seal", "a flipped bit at " + at); }
  const v = Buffer.from(u); v[0] = 2; assert.strictEqual(await code(b64u(v), opts([{ raw, gid, epoch: 1, slot }])), "bad_blob", "an unknown version");
  assert.strictEqual(await code(b64u(u.subarray(0, 200)), opts([{ raw, gid, epoch: 1, slot }])), "bad_blob", "truncated");
  assert.strictEqual(await code(blob, opts([{ raw, gid, epoch: 1, slot: slot + 1 }])), "bad_seal", "moved to another day's room");
  assert.strictEqual(await code(blob, opts([{ raw, gid: gidOf(10), epoch: 1, slot }])), "bad_seal", "another group");
  assert.strictEqual(await code(blob, opts([{ raw: raw2, gid, epoch: 2, slot }])), "bad_seal", "the epoch after a rotation (the old key's room is not listened on)");
  const old = await R.seal({ raw, gid, epoch: 1, slot, msg: msgOf("hello", A, "*"), sign: A.sign, crypto: C });
  assert.strictEqual(await code(old, opts([{ raw: raw2, gid, epoch: 2, slot }])), "bad_seal", "a removed device sealing with the old key");
  const o = opts([{ raw, gid, epoch: 1, slot }]);
  assert.strictEqual(await code(blob, o), "opened"); assert.strictEqual(await code(blob, o), "replay", "the same blob again");
  assert.strictEqual(await code(42, o), "bad_blob"); assert.strictEqual(await code("not!base64", o), "bad_blob");
});

test("RDV-04 signatures, membership, time and address", async () => {
  const A = await device(), B = await device(), M = await device(); const raw = new Uint8Array(32).fill(1), gid = gidOf(2), slot = R.slotOf(NOW), keys = [{ raw, gid, epoch: 1, slot }];
  const all = { [A.kid]: A, [B.kid]: B, [M.kid]: M };
  const code = async (b, o) => { try { await R.open(b, Object.assign({ keys, member: k => all[k] || null, me: B.kid, now: NOW, seen: R.replayCache(), crypto: C }, o)); return "opened"; } catch (e) { return e.code; } };
  const forged = await R.seal({ raw, gid, epoch: 1, slot, msg: msgOf("offer", A, B, { sdp: SDP }), sign: M.sign, crypto: C });
  assert.strictEqual(await code(forged), "bad_sig", "a member signing as another");
  const fromM = await R.seal({ raw, gid, epoch: 1, slot, msg: msgOf("hello", M, "*"), sign: M.sign, crypto: C });
  assert.strictEqual(await code(fromM, { member: k => (k === M.kid ? null : all[k]) }), "stranger", "a removed member (not active in the roster)");
  const ok = await R.seal({ raw, gid, epoch: 1, slot, msg: msgOf("hello", A, "*"), sign: A.sign, crypto: C });
  assert.strictEqual(await code(ok, { now: NOW + R.TTL_MS + 1 }), "stale"); assert.strictEqual(await code(ok, { now: NOW - R.TTL_MS - 1 }), "stale", "from the future");
  assert.strictEqual(await code(ok, { me: A.kid }), "self");
  const toM = await R.seal({ raw, gid, epoch: 1, slot, msg: msgOf("offer", A, M, { sdp: SDP }), sign: A.sign, crypto: C });
  assert.strictEqual(await code(toM), "not_mine"); assert.strictEqual(await code(toM, { me: M.kid }), "opened");
});

test("RDV-05 message shapes", async () => {
  const A = await device(), B = await device(); const raw = new Uint8Array(32), gid = gidOf(3), slot = 1;
  const bad = [msgOf("hello", A, "*", { sdp: SDP }), msgOf("offer", A, "*", { sdp: SDP }), msgOf("answer", A, B, { sdp: SDP }), msgOf("offer", A, B), msgOf("offer", A, B, { sdp: SDP, x: 1 }), msgOf("bye", A, B), Object.assign(msgOf("hello", A, "*"), { n: "short" }), Object.assign(msgOf("hello", A, "*"), { at: 1.5 })];
  for (const m of bad) await assert.rejects(R.seal({ raw, gid, epoch: 1, slot, msg: m, sign: A.sign, crypto: C }), e => e.code === "bad_message", JSON.stringify(m));
});

test("RDV-06 fuzz: a changed blob opens as the original or throws a {code}", async () => {
  const A = await device(), B = await device(); const raw = new Uint8Array(32).fill(2), gid = gidOf(5), slot = R.slotOf(NOW);
  const m = msgOf("offer", A, B, { sdp: SDP });
  const blob = await R.seal({ raw, gid, epoch: 1, slot, msg: m, sign: A.sign, crypto: C });
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const AL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_!="; let refused = 0;
  for (let i = 0; i < 400; i++) {
    let s = blob; const at = Math.floor(rnd() * s.length); const op = rnd();
    s = op < 0.5 ? s.slice(0, at) + AL[Math.floor(rnd() * AL.length)] + s.slice(at + 1) : op < 0.75 ? s.slice(0, at) + s.slice(at + 1) : s.slice(0, at);
    try { const r = await R.open(s, { keys: [{ raw, gid, epoch: 1, slot }], member: k => (k === A.kid ? A : null), me: B.kid, now: NOW, crypto: C }); assert.deepStrictEqual(r.msg, m); }
    catch (e) { assert.strictEqual(typeof e.code, "string", String(e && e.stack)); refused++; }
  }
  assert.ok(refused > 300, "almost every change is refused (" + refused + ")");
});

(async () => {
  for (const [name, fn] of queue) { await fn(); passed++; console.log("  ok - " + name); }
  console.log(`p2p-rdv.test.js: ${passed} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
