"use strict";
/* node app/test/peer-proto.test.js [fuzz=3000] — the peer session protocol (lib/peer-proto.js; docs/P2P-MULTIUSER-PLAN.md
   1.3, step P2; CONTRACT.md "Peer sync"). Device keys from js/spaces/identity.js, a signed roster from lib/roster.js, envelope v4
   from js/sync/sync.js; WebCrypto is node:crypto's webcrypto. Seeded randomness (fuzz), so a failure replays.
   PP-01 handshake (known), messages both ways, an 8 MB-capped message cut into 64 KB frames, a byte stream re-framed
   PP-02 man in the middle: swapped ephemeral keys fail; a middle device with its own key is not trusted; a relayed
         session gives the middle nothing it can read; a stranger is refused
   PP-03 PSK: the right one pairs (identities learned), a wrong one fails on both sides
   PP-04 SAS: equal codes, messages held until confirmed, rejected codes close; a middle device sees different codes;
         commitment grinding blocked (a changed key after the commit is refused); 3 attempts per 10 minutes
   PP-05 counters: a repeated, reordered or skipped frame kills the session; nothing is accepted after
   PP-06 no plaintext: a handshake frame after the handshake, a sealed frame before it, a forged sealed frame
   PP-07 fuzzed decoder: random and mutated frames in every state only ever raise {code} errors, never a message
   PP-08 messages: shapes and caps (WANT ≤ 200, depth before parse, prototype keys, unknown types, 8 MB)
   PP-09 signed HAVE: verifies; a changed vector or another key does not
   PP-10 verify4: origin-signed batches only (stranger, node not owned, forged, removed past cutoff, other channel)
   PP-11 sealed snapshots: round trip with the sealed vector (trimmed to roster nodes), tamper, wrong key
   PP-12 budgets, the loopback link, the deframer's caps
   PP-13 red team P2P-01: the deframer's work is linear in the bytes, whatever the pieces */
const assert = require("node:assert");
const wc = require("node:crypto").webcrypto;
const P = require("../lib/peer-proto.js");
const I = require("../js/spaces/identity.js");
const R = require("../lib/roster.js");
const S = require("../js/sync/sync.js");
const H = require("../lib/hlc.js");
const PC = require("./perf-calib"); // load-aware timing budgets (PP-13)

const FUZZ = +(process.argv[2] || 3000);
let passed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const T0 = Date.UTC(2026, 10, 22, 9, 0);
const CH = "p2p:grpTest";
let K = {}, ROSTER = null, GKEY = null;
async function dev(name) { const id = I.create({ store: I.memoryStore() }); const p = await id.get(); const signer = await id.signer(); return { name, id, kid: p.kid, signPub: p.signPub, dhPub: p.dhPub, sign: signer.sign, signer }; }
const codeIs = c => e => { assert.strictEqual(e && e.code, c, "expected " + c + ", got " + JSON.stringify(e && (e.code || e.message || String(e)))); return true; };
const isCoded = e => !!e && typeof e === "object" && typeof e.code === "string" && typeof e.message === "string";

/** Two sessions wired directly (no link): run the handshake to completion. mangle(frame, from) → frames (a middle). */
async function pair(a, b, mangle) {
  let qa = await a.start(), qb = [];
  for (let i = 0; i < 20 && (qa.length || qb.length); i++) {
    const toB = qa.splice(0), toA = qb.splice(0);
    for (const f of toB) for (const g of mangle ? mangle(f, "a") : [f]) { const r = await b.receive(g); qb.push(...r.send); }
    for (const f of toA) for (const g of mangle ? mangle(f, "b") : [f]) { const r = await a.receive(g); qa.push(...r.send); }
  }
}
const trustRoster = async p => { const m = ROSTER.member(p.kid); return !!m && m.status === "active" && m.signPub === p.signPub; };
const sess = (who, role, o = {}) => P.session(Object.assign({ role, mode: "known", me: who, gid: "grpTest", trust: trustRoster, crypto: wc }, o));
async function deliver(frames, to) { const msgs = []; for (const f of frames) { const r = await to.receive(f); msgs.push(...r.msgs); } return msgs; }

test("PP-01 known-key handshake, messages both ways, a large message in 64 KB frames, a byte stream re-framed", async () => {
  const a = sess(K.A, "I"), b = sess(K.B, "R");
  await pair(a, b);
  assert.strictEqual(a.state, "open"); assert.strictEqual(b.state, "open");
  assert.strictEqual(a.peer.kid, K.B.kid); assert.strictEqual(b.peer.kid, K.A.kid);
  const m1 = await deliver(await a.send({ t: "PING", n: 7 }), b); assert.deepStrictEqual(m1, [{ t: "PING", n: 7 }]);
  const m2 = await deliver(await b.send({ t: "PONG", n: 7 }), a); assert.deepStrictEqual(m2, [{ t: "PONG", n: 7 }]);
  const big = { t: "SIG", to: K.A.kid, blob: "x".repeat(16000) }; // fits one frame
  assert.deepStrictEqual(await deliver(await a.send(big), b), [big]);
  // a message larger than a frame: cut into ≤ 64 KB frames, reassembled
  const huge = { t: "BATCH", env: { pad: "y".repeat(300000) } };
  const fr = await a.send(huge); assert.ok(fr.length >= 5, "several frames: " + fr.length); fr.forEach(f => assert.ok(f.length <= P.LIMITS.MAX_FRAME + 4));
  // as one byte stream cut at random places (a socket): the deframer gives the frames back
  const stream = Buffer.concat(fr.map(f => Buffer.from(f))); const d = P.deframer(); const r = rng(5); const back = [];
  for (let i = 0; i < stream.length;) { const n = 1 + Math.floor(r() * 9000); back.push(...d.push(new Uint8Array(stream.subarray(i, i + n)))); i += n; }
  assert.strictEqual(back.length, fr.length);
  const got = await deliver(back, b); assert.strictEqual(got.length, 1); assert.strictEqual(got[0].env.pad.length, 300000);
  await assert.rejects(a.send({ t: "BATCH", env: { pad: "z".repeat(P.LIMITS.MAX_MSG) } }), codeIs("too_large"));
});

test("PP-02 man in the middle: swapped ephemeral keys fail, a middle key is not trusted, a relay reads nothing, strangers refused", async () => {
  // M swaps the ephemeral keys in HS1 and HS2 for its own and relays the rest unchanged: the identity boxes no longer open
  const swap = async () => {
    const kp = await wc.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const raw = Buffer.from(await wc.subtle.exportKey("raw", kp.publicKey)).toString("base64");
    return f => { const { kind, body } = P.unframe(f); if (kind !== 1) return [f]; const m = JSON.parse(Buffer.from(body).toString()); if (m.e) m.e = raw; return [P.frame(1, Buffer.from(P.canon(m)))]; };
  };
  for (const side of ["a", "b"]) {
    const a = sess(K.A, "I"), b = sess(K.B, "R"); const sw = await swap();
    let threw = null; try { await pair(a, b, (f, from) => (from === side ? sw(f) : [f])); } catch (e) { threw = e; }
    assert.ok(threw && threw.code === "handshake_failed", "swapped key from " + side + ": " + JSON.stringify(threw));
    assert.ok(a.state !== "open" || b.state !== "open", "no session opened");
  }
  // M runs a session with each side under its own key: in known mode neither trusts it
  { const a = sess(K.A, "I"), m = sess(K.M, "R", { trust: async () => true }); await assert.rejects(pair(a, m), codeIs("unknown_peer")); }
  { const m = sess(K.M, "I", { trust: async () => true }), b = sess(K.B, "R"); await assert.rejects(pair(m, b), codeIs("unknown_peer")); }
  // M relays honestly: the session opens, but its frames are opaque to M (no plaintext of the message appears)
  { const a = sess(K.A, "I"), b = sess(K.B, "R"); const seen = []; await pair(a, b, f => { seen.push(Buffer.from(f)); return [f]; });
    const fr = await a.send({ t: "SIG", to: K.B.kid, blob: "top-secret-blob" }); fr.forEach(f => seen.push(Buffer.from(f)));
    assert.ok(!seen.some(b0 => b0.includes("top-secret-blob")), "nothing readable in transit"); await deliver(fr, b); }
  // a stranger (valid keys, not in the roster)
  { const a = sess(K.stranger, "I", { trust: async () => true }), b = sess(K.B, "R"); await assert.rejects(pair(a, b), codeIs("unknown_peer")); assert.strictEqual(b.state, "closed"); }
  // a removed device's key is not trusted either
  { const a = sess(K.X, "I", { trust: async () => true }), b = sess(K.B, "R"); await assert.rejects(pair(a, b), codeIs("unknown_peer")); }
});

test("PP-03 PSK pairing: the right secret pairs (both identities learned); a wrong one fails", async () => {
  const psk = wc.getRandomValues(new Uint8Array(16));
  const a = sess(K.stranger, "I", { mode: "psk", psk, trust: null }), b = sess(K.B, "R", { mode: "psk", psk, trust: null });
  await pair(a, b); assert.strictEqual(a.state, "open"); assert.strictEqual(a.peer.kid, K.B.kid); assert.strictEqual(b.peer.kid, K.stranger.kid);
  assert.strictEqual(b.peer.dhPub, K.stranger.dhPub, "the new device's keys, for the roster add");
  const bad = new Uint8Array(psk); bad[0] ^= 1;
  const c = sess(K.stranger, "I", { mode: "psk", psk: bad, trust: null }), d = sess(K.B, "R", { mode: "psk", psk, trust: null });
  await assert.rejects(pair(c, d), codeIs("handshake_failed")); assert.notStrictEqual(c.state, "open");
  assert.throws(() => sess(K.A, "I", { mode: "psk", psk: new Uint8Array(8) }), codeIs("bad_psk"));
  // modes must agree
  const e = sess(K.A, "I", { mode: "known" }), f = sess(K.B, "R", { mode: "psk", psk }); await assert.rejects(pair(e, f), codeIs("mode_mismatch"));
});

test("PP-04 SAS: codes agree, messages wait for confirmation, a middle sees different codes, commit grinding blocked, 3 tries per 10 min", async () => {
  const a = sess(K.stranger, "I", { mode: "sas", trust: null }), b = sess(K.B, "R", { mode: "sas", trust: null });
  await pair(a, b);
  assert.strictEqual(a.state, "sas"); assert.strictEqual(b.state, "sas"); assert.match(a.sas, /^\d{6}$/); assert.strictEqual(a.sas, b.sas);
  await assert.rejects(a.send({ t: "PING" }), codeIs("sas_unconfirmed"));
  a.confirmSas(true); const fr = await a.send({ t: "PING", n: 1 });
  assert.deepStrictEqual(await deliver(fr, b), [], "held until B confirms"); assert.deepStrictEqual(b.confirmSas(true), [{ t: "PING", n: 1 }]);
  // a rejected comparison closes
  { const c = sess(K.A, "I", { mode: "sas", trust: null }), d = sess(K.B, "R", { mode: "sas", trust: null }); await pair(c, d); c.confirmSas(false); assert.strictEqual(c.state, "closed"); }
  // a middle device runs one SAS handshake with each side: the two codes differ (it cannot choose its key after seeing
  // both: A committed before seeing M's key, B revealed before seeing M's key), so the users see a mismatch
  { const a1 = sess(K.A, "I", { mode: "sas", trust: null }), m1 = sess(K.M, "R", { mode: "sas", trust: null }), m2 = sess(K.M, "I", { mode: "sas", trust: null }), b1 = sess(K.B, "R", { mode: "sas", trust: null });
    await pair(a1, m1); await pair(m2, b1); assert.notStrictEqual(a1.sas, b1.sas, "different codes on the two honest screens"); }
  // grinding: after seeing R's key, I (or a middle) changes its revealed key; R refuses it against the commitment
  { const c = sess(K.A, "I", { mode: "sas", trust: null }), d = sess(K.B, "R", { mode: "sas", trust: null });
    const kp = await wc.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]); const other = Buffer.from(await wc.subtle.exportKey("raw", kp.publicKey)).toString("base64");
    const grind = (f, from) => { const { kind, body } = P.unframe(f); if (kind !== 1 || from !== "a") return [f]; const m = JSON.parse(Buffer.from(body).toString()); if (m.t !== "HS3") return [f]; m.e = other; return [P.frame(1, Buffer.from(P.canon(m)))]; };
    await assert.rejects(pair(c, d, grind), codeIs("bad_commit")); assert.strictEqual(d.state, "closed"); }
  // HS1 in SAS mode carries no key, only the commitment
  { const c = sess(K.A, "I", { mode: "sas", trust: null }); const [f] = await c.start(); const m = JSON.parse(Buffer.from(P.unframe(f).body).toString()); assert.ok(m.commit && !m.e && !m.n, "commit only"); }
  // the responder allows 3 comparisons per 10 minutes
  let t = T0; const lim = P.sasLimiter({ now: () => t });
  for (let i = 0; i < 3; i++) { const c = sess(K.A, "I", { mode: "sas", trust: null }), d = sess(K.B, "R", { mode: "sas", trust: null, sasLimiter: lim }); await pair(c, d); }
  { const c = sess(K.A, "I", { mode: "sas", trust: null }), d = sess(K.B, "R", { mode: "sas", trust: null, sasLimiter: lim }); await assert.rejects(pair(c, d), codeIs("sas_limited")); }
  t += 600001; { const c = sess(K.A, "I", { mode: "sas", trust: null }), d = sess(K.B, "R", { mode: "sas", trust: null, sasLimiter: lim }); await pair(c, d); assert.strictEqual(d.state, "sas"); }
});

test("PP-05 counters: a repeated, reordered or skipped frame kills the session", async () => {
  for (const kind of ["repeat", "reorder", "skip"]) {
    const a = sess(K.A, "I"), b = sess(K.B, "R"); await pair(a, b);
    const f1 = (await a.send({ t: "PING", n: 1 }))[0], f2 = (await a.send({ t: "PING", n: 2 }))[0], f3 = (await a.send({ t: "PING", n: 3 }))[0];
    if (kind === "repeat") { await b.receive(f1); await assert.rejects(b.receive(f1), codeIs("counter")); }
    if (kind === "reorder") await assert.rejects(b.receive(f2), codeIs("counter"));
    if (kind === "skip") { await b.receive(f1); await assert.rejects(b.receive(f3), codeIs("counter")); }
    assert.strictEqual(b.state, "closed", kind + ": closed"); assert.strictEqual(b.closedBy, "counter");
    await assert.rejects(b.receive(f2), codeIs("closed"), "nothing accepted after");
  }
});

test("PP-06 no plaintext path: handshake frames after the handshake, sealed frames before it, forged sealed frames", async () => {
  { const a = sess(K.A, "I"), b = sess(K.B, "R"); await pair(a, b);
    await assert.rejects(b.receive(P.frame(1, Buffer.from(JSON.stringify({ t: "PING" })))), codeIs("plaintext_rejected")); assert.strictEqual(b.state, "closed"); }
  { const b = sess(K.B, "R"); await assert.rejects(b.receive(P.frame(2, new Uint8Array(40))), codeIs("bad_frame")); }
  { const a = sess(K.A, "I"), b = sess(K.B, "R"); await pair(a, b);
    const f = (await a.send({ t: "PING", n: 1 }))[0]; const g = new Uint8Array(f); g[g.length - 1] ^= 1; await assert.rejects(b.receive(g), codeIs("decrypt")); }
  { const a = sess(K.A, "I"), b = sess(K.B, "R"); await pair(a, b); // a frame sealed by a third session's keys (same counter)
    const c = sess(K.A, "I"), d = sess(K.B, "R"); await pair(c, d); const f = (await c.send({ t: "PING" }))[0]; await assert.rejects(b.receive(f), codeIs("decrypt")); }
  { const a = sess(K.A, "I"), b = sess(K.B, "R"); await pair(a, b); await assert.rejects(b.receive(P.frame(9, new Uint8Array(10))), codeIs("bad_frame")); }
});

test(`PP-07 fuzzed decoder: random and mutated frames in every state raise only {code} errors and never deliver a message [${FUZZ} cases]`, async () => {
  const r = rng(707); const pick = a => a[Math.floor(r() * a.length)];
  const a0 = sess(K.A, "I"), b0 = sess(K.B, "R"); const hs1 = (await a0.start())[0]; const hs2 = (await b0.receive(hs1)).send[0];
  const pa = sess(K.A, "I"), pb = sess(K.B, "R"); await pair(pa, pb); const sealed = []; for (let i = 0; i < 5; i++) sealed.push(...(await pa.send({ t: "PING", n: i })));
  const seeds = [hs1, hs2, ...sealed];
  const mutate = f => {
    const g = new Uint8Array(f); const k = r();
    if (k < 0.3) { const n = 1 + Math.floor(r() * 4); for (let i = 0; i < n; i++) g[Math.floor(r() * g.length)] = Math.floor(r() * 256); return g; }
    if (k < 0.45) return g.subarray(0, Math.floor(r() * g.length));
    if (k < 0.6) { const L = Math.floor(r() * 200); const out = new Uint8Array(L); for (let i = 0; i < L; i++) out[i] = Math.floor(r() * 256); return out; }
    if (k < 0.75) { const body = Buffer.from(JSON.stringify(pick([{ t: "HS1", v: 1, mode: "known", e: "AAAA", n: "AAAA" }, { t: "HS2", e: 5 }, { t: "HS3", box: [] }, { __proto__: { t: "HS1" } }, [1, 2], "x", { t: "HS1", v: 1, mode: "known", e: "A".repeat(88), n: "A".repeat(24) }, JSON.parse("[".repeat(50) + "]".repeat(50))]))); return P.frame(pick([1, 1, 2, 3]), body); }
    const out = new Uint8Array(g.length + 4); out.set(g); new DataView(out.buffer).setUint32(0, Math.floor(r() * 4294967296)); return out;
  };
  let delivered = 0, errors = 0;
  for (let i = 0; i < FUZZ; i++) {
    const st = i % 3; let s;
    if (st === 0) s = sess(K.B, "R"); // fresh responder
    else if (st === 1) { s = sess(K.A, "I"); await s.start(); } // initiator waiting for HS2
    else { const x = sess(K.A, "I"), y = sess(K.B, "R"); if (i % 30 === 2) { await pair(x, y); s = y; } else s = pb; } // an open session (often the same one: its counter moves on)
    if (s === pb && pb.state === "closed") { const x = sess(K.A, "I"), y = sess(K.B, "R"); await pair(x, y); s = y; }
    const f = mutate(pick(seeds));
    try { const res = await s.receive(f); delivered += res.msgs.length; } catch (e) { assert.ok(isCoded(e), "a coded error, not " + String(e && e.stack || e)); errors++; }
  }
  assert.strictEqual(delivered, 0, "no mutated frame was accepted as a message"); assert.ok(errors > FUZZ * 0.9, "errors " + errors);
  // the deframer and validate under random input
  for (let i = 0; i < FUZZ; i++) {
    const L = Math.floor(r() * 64); const b = new Uint8Array(L); for (let j = 0; j < L; j++) b[j] = Math.floor(r() * 256);
    try { P.deframer().push(b); } catch (e) { assert.ok(isCoded(e)); }
    try { P.validate(JSON.parse(JSON.stringify({ t: pick(["HELLO", "HAVE", "WANT", "BATCH", "SNAP", "SIG", "BYE", "X"]), node: pick(["n1", "", 5, "Z"]), from: pick([1, -1, 0.5]), to: pick([1, 300, "a"]), code: pick(["x", 7]) }))); } catch (e) { assert.ok(isCoded(e)); }
  }
});

test("PP-08 message shapes and caps: WANT ≤ 200, depth checked before parsing, prototype keys, unknown types", async () => {
  assert.ok(P.validate({ t: "WANT", node: "n1", from: 1, to: 200 }));
  assert.throws(() => P.validate({ t: "WANT", node: "n1", from: 1, to: 201 }), codeIs("bad_message"));
  assert.throws(() => P.validate({ t: "NOPE" }), codeIs("bad_message"));
  assert.throws(() => P.validate({ t: "constructor" }), codeIs("bad_message"));
  assert.throws(() => P.validate({ t: "BYE", code: "x".repeat(65) }), codeIs("bad_message"));
  assert.throws(() => P.parseJson(Buffer.from("[".repeat(11) + "]".repeat(11)), 1000), codeIs("bad_message"), "depth");
  assert.throws(() => P.parseJson(Buffer.from('{"a":"' + "x".repeat(2000) + '"}'), 1000), codeIs("too_large"));
  const o = P.parseJson(Buffer.from('{"t":"PING","__proto__":{"polluted":1},"constructor":{"x":1}}'), 1000);
  assert.strictEqual(Object.getPrototypeOf(o), Object.prototype); assert.strictEqual(({}).polluted, undefined); assert.strictEqual(Object.keys(o).join(), "t");
  assert.throws(() => P.parseJson(new Uint8Array([0xff, 0xfe]), 10), codeIs("bad_message"), "not UTF-8");
  const have = await P.signHave({ devId: K.A.kid, node: "na", vector: { na: 3 }, low: null, at: T0, ctr: 1 }, K.A);
  assert.ok(P.validate({ t: "HAVE", have }));
  assert.throws(() => P.validate({ t: "HAVE", have: Object.assign({}, have, { vector: { "Bad!": 1 } }) }), codeIs("bad_message"));
  const vec = {}; for (let i = 0; i < 501; i++) vec["n" + i] = 1; assert.throws(() => P.validate({ t: "HAVE", have: Object.assign({}, have, { vector: vec }) }), codeIs("bad_message"), "vector cap");
});

test("PP-09 signed HAVE statements", async () => {
  const h = await P.signHave({ devId: K.A.kid, node: "na", vector: { na: 3, nb: 2 }, low: H.encode(T0, 0, "na"), at: T0, ctr: 4 }, K.A);
  assert.ok(await P.verifyHave(h, K.A.signPub, wc));
  assert.ok(!(await P.verifyHave(Object.assign({}, h, { vector: { na: 3, nb: 9 } }), K.A.signPub, wc)), "a raised vector");
  assert.ok(!(await P.verifyHave(Object.assign({}, h, { ctr: 5 }), K.A.signPub, wc)), "another counter");
  assert.ok(!(await P.verifyHave(h, K.B.signPub, wc)), "another key");
});

test("PP-10 verify4: only origin-signed batches the roster accepts are stored and forwarded", async () => {
  const kr = S.Keyring({}); await kr.channel(CH).setKey(1, GKEY);
  const seal = async (who, node) => { const e = await kr.channel(CH).seal(JSON.stringify({ recs: [] }), { node, vector: {} }, who.signer); kr.channel(CH).accepted(e); return e; };
  const good = await seal(K.A, "na"); assert.strictEqual(await P.verify4(good, CH, ROSTER, wc), true);
  await assert.rejects(P.verify4(await seal(K.stranger, "na"), CH, ROSTER, wc), codeIs("unknown_signer"));
  await assert.rejects(P.verify4(await seal(K.B, "na"), CH, ROSTER, wc), codeIs("node_not_owned"));
  await assert.rejects(P.verify4(Object.assign({}, good, { data: good.data.slice(0, -4) + "AAAA" }), CH, ROSTER, wc), codeIs("bad_signature"));
  await assert.rejects(P.verify4(Object.assign({}, good, { seq: good.seq + 1 }), CH, ROSTER, wc), codeIs("bad_signature"));
  await assert.rejects(P.verify4(good, "p2p:other", ROSTER, wc), codeIs("wrong_channel"));
  await assert.rejects(P.verify4(Object.assign({}, good, { extra: 1 }), CH, ROSTER, wc), codeIs("bad_file"));
  // X was removed with cutoff nx:2
  const kx = S.Keyring({}); await kx.channel(CH).setKey(1, GKEY); const xs = [];
  for (let i = 0; i < 3; i++) { const e = await kx.channel(CH).seal("{}", { node: "nx", vector: {} }, K.X.signer); kx.channel(CH).accepted(e); xs.push(e); }
  assert.ok(await P.verify4(xs[1], CH, ROSTER, wc)); await assert.rejects(P.verify4(xs[2], CH, ROSTER, wc), codeIs("cutoff"));
});

test("PP-11 sealed snapshots: sealed vector (roster nodes only), tamper, wrong key, stranger", async () => {
  const key = await wc.subtle.importKey("raw", GKEY, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  const env = await P.sealSnap({ ch: CH, epoch: 1, key, node: "na", signer: K.A.signer, meta: { vector: { na: 4, nb: 2, zz: 9 }, ivs: { na: "AAAAAAAAAAAAAAAA" }, at: T0 }, text: '{"tasks":{}}' }, wc);
  const o = await P.openSnap(env, { ch: CH, roster: ROSTER, key: async () => key }, wc);
  assert.deepStrictEqual(o.meta.vector, { na: 4, nb: 2 }, "zz is no roster node"); assert.strictEqual(o.meta.ivs.na, "AAAAAAAAAAAAAAAA"); assert.strictEqual(o.text, '{"tasks":{}}');
  await assert.rejects(P.openSnap(Object.assign({}, env, { at: T0 + 1 }), { ch: CH, roster: ROSTER, key: async () => key }, wc), codeIs("bad_signature"));
  const k2 = await wc.subtle.importKey("raw", wc.getRandomValues(new Uint8Array(32)), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  await assert.rejects(P.openSnap(env, { ch: CH, roster: ROSTER, key: async () => k2 }, wc), codeIs("tampered"));
  const bad = await P.sealSnap({ ch: CH, epoch: 1, key, node: "na", signer: K.B.signer, meta: { vector: {}, at: T0 }, text: "{}" }, wc);
  await assert.rejects(P.openSnap(bad, { ch: CH, roster: ROSTER, key: async () => key }, wc), codeIs("unknown_signer"));
});

test("PP-12 budgets, the loopback link, deframer caps", async () => {
  const b = P.budget({ bytes: 100, batches: 2, failures: 2 });
  assert.strictEqual(b.add(60), null); assert.strictEqual(b.add(60), "session_bytes");
  assert.strictEqual(b.batch(), null); assert.strictEqual(b.batch(), null); assert.strictEqual(b.batch(), "session_batches");
  assert.strictEqual(b.fail(), null); assert.strictEqual(b.fail(), "too_many_failures");
  const L = P.loopback({ rng: rng(1) }); const got = [];
  L.b.onmessage = async x => { got.push(Buffer.from(x).toString()); };
  L.a.send(Buffer.from("one")); L.a.send(Buffer.from("two")); assert.strictEqual(L.queued, 2);
  await L.drain(); assert.deepStrictEqual(got, ["one", "two"], "in order per direction");
  let closed = 0; L.a.onclose = () => closed++; L.cut(); assert.strictEqual(L.a.send(Buffer.from("x")), false); assert.strictEqual(closed, 1);
  const big = new Uint8Array(8); new DataView(big.buffer).setUint32(0, P.LIMITS.MAX_FRAME + 1);
  assert.throws(() => P.deframer().push(big), codeIs("bad_frame"));
  assert.throws(() => P.frame(2, new Uint8Array(P.LIMITS.MAX_FRAME)), codeIs("too_large"));
});

test("PP-13 red team P2P-01: the deframer joins pieces once per frame (a trickled 64 KB frame costs linear work); any split gives the same frames", async () => {
  const R0 = rng(13); const frames = [];
  for (let i = 0; i < 40; i++) { const n = i === 7 ? P.LIMITS.MAX_FRAME - 1 : 1 + Math.floor(R0() * 3000); const b = new Uint8Array(n); for (let j = 0; j < n; j++) b[j] = (i * 31 + j) & 255; frames.push(P.frame(2, b)); }
  const all = Buffer.concat(frames.map(f => Buffer.from(f)));
  for (let round = 0; round < 6; round++) {
    const d = P.deframer(); const out = [];
    for (let i = 0; i < all.length;) { const k = round === 0 ? 1 : 1 + Math.floor(R0() * (round * 9000)); out.push(...d.push(new Uint8Array(all.subarray(i, i + k)))); i += k; }
    assert.strictEqual(out.length, frames.length, "every frame, whatever the split");
    out.forEach((f, i) => assert.ok(Buffer.from(f).equals(Buffer.from(frames[i])), "frame " + i));
  }
  // Linear, not quadratic, measured as work rather than time so a busy machine can't fail it: the bytes the deframer copies
  // (Uint8Array set / slice, its only copies) while a 64 KB frame arrives in 1-byte pieces. Linear work copies each byte a
  // couple of times (~2 × 64 KB); joining the buffer at every piece (the bug) copies ~n²/2, about 2 GB. (A time ratio
  // between a 64 KB and a 16 KB frame, tried first, reached 9.5× under parallel load with the linear code.) The absolute
  // time ceiling stays too: the median of 5 runs, scaled by this process's CPU slowness (test/perf-calib.js).
  const trickle = n => { const f = P.frame(2, new Uint8Array(n)); const d = P.deframer(); let got = 0; const t0 = process.hrtime.bigint(); for (let i = 0; i < f.length; i++) got += d.push(f.subarray(i, i + 1)).length; return { ms: Number(process.hrtime.bigint() - t0) / 1e6, got, d }; };
  const copied = fn => { const U = Uint8Array.prototype, set0 = U.set, slice0 = U.slice; let bytes = 0; U.set = function (a, o) { bytes += (a && a.length) || 0; return set0.call(this, a, o); }; U.slice = function (s, e) { const r = slice0.call(this, s, e); bytes += r.length; return r; }; try { fn(); } finally { U.set = set0; U.slice = slice0; } return bytes; };
  const BIG = P.LIMITS.MAX_FRAME - 1; let last = null;
  const bytes = copied(() => { last = trickle(BIG); }); assert.strictEqual(last.got, 1);
  assert.ok(bytes <= 4 * (BIG + 4), `the deframer copied ${bytes} bytes for a ${BIG + 4}-byte frame in 1-byte pieces (linear: a few times the frame; joining at every piece: ~${Math.round((BIG * BIG) / 2 / 1e9)} GB)`);
  trickle(4096); // warm the JIT
  const slow0 = PC.nodeSlowness(); const bigMs = []; for (let r = 0; r < 5; r++) bigMs.push(trickle(BIG).ms); const slow1 = PC.nodeSlowness();
  const ms = PC.median(bigMs), cap = PC.budget(200, slow0.factor >= slow1.factor ? slow0 : slow1);
  assert.ok(ms < cap.ms, "a 64 KB frame in 1-byte pieces took " + ms.toFixed(0) + " ms, median of 5 (budget " + cap.label + "; joining the buffer at every piece took about 400)");
  const d = last.d;
  assert.throws(() => d.push(Uint8Array.from([0, 0, 0, 0])), codeIs("bad_frame"), "a zero length after a good frame");
});

(async () => {
  K = { adm: await dev("admin"), A: await dev("A"), B: await dev("B"), M: await dev("M"), X: await dev("X"), stranger: await dev("stranger") };
  const s = (k, f) => R.signOp(Object.assign({ ch: CH }, f), k.signer);
  const hlc = ms => H.encode(T0 + ms, 0, "t1");
  const add = (k, nodes) => ({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role: "device", nodes });
  const g = await s(K.adm, { at: hlc(0), op: { type: "genesis", admin: K.adm.kid, signPub: K.adm.signPub, dhPub: K.adm.dhPub, name: "", kind: "p2p" } });
  const a = await s(K.adm, { parents: [g.id], at: hlc(1), op: add(K.A, ["na"]) });
  const b = await s(K.adm, { parents: [a.id], at: hlc(2), op: add(K.B, ["nb"]) });
  const x = await s(K.adm, { parents: [b.id], at: hlc(3), op: add(K.X, ["nx"]) });
  const rm = await s(K.adm, { parents: [x.id], at: hlc(4), op: { type: "remove", kid: K.X.kid, cutoff: { nx: 2 } } });
  ROSTER = await R.build(CH, [g, a, b, x, rm]); assert.strictEqual(ROSTER.ignored.size, 0);
  GKEY = wc.getRandomValues(new Uint8Array(32));
  for (const [name, fn] of queue) {
    const t0 = Date.now();
    try { await fn(); passed++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
    catch (e) { console.error(`  not ok - ${name}\n`, e); process.exit(1); }
  }
  console.log(`peer-proto.test.js: ${passed} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
