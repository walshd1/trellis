"use strict";
/* node app/test/identity.test.js — device identity (js/spaces/identity.js; docs/P2P-MULTIUSER-PLAN.md F-A, CONTRACT.md "Device
   identity"): ECDSA P-256 signing, ECDH P-256 key wrapping (HPKE-style), fingerprints, and private keys that are never
   extractable. ID-01…10. */
const assert = require("node:assert");
const I = require("../js/spaces/identity.js");
const R = require("../lib/roster.js");
const subtle = globalThis.crypto.subtle;

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const fresh = () => { const store = I.memoryStore(); return { id: I.create({ store }), store }; };
const bytes = s => new TextEncoder().encode(s);

test("ID-01 get(): P-256 SPKI public keys, a 26-character base32 fingerprint = kid = devId, stable across calls and reloads", async () => {
  const { id, store } = fresh();
  const a = await id.get(), b = await id.get();
  assert.deepStrictEqual(a, b);
  assert.match(a.fp, /^[a-z2-7]{26}$/); assert.strictEqual(a.kid, a.fp); assert.strictEqual(a.devId, a.fp);
  const sk = await subtle.importKey("spki", Buffer.from(a.signPub, "base64"), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
  const dk = await subtle.importKey("spki", Buffer.from(a.dhPub, "base64"), { name: "ECDH", namedCurve: "P-256" }, true, []);
  assert.strictEqual(sk.algorithm.namedCurve, "P-256"); assert.strictEqual(dk.algorithm.name, "ECDH");
  assert.strictEqual(await I.fingerprint(a.signPub, a.dhPub), a.fp);
  assert.strictEqual(await R.fingerprint(a.signPub, a.dhPub), a.fp, "the roster computes the same kid");
  // the same store gives the same identity (a reload); another store another one
  const again = I.create({ store }); assert.deepStrictEqual(await again.get(), a);
  assert.notStrictEqual((await fresh().id.get()).fp, a.fp);
});

test("ID-02 private keys are non-extractable CryptoKeys; nothing secret is exposed or serialisable", async () => {
  const { id, store } = fresh(); const pub = await id.get();
  const rec = store.map.get("device");
  for (const k of [rec.sign.privateKey, rec.dh.privateKey]) {
    assert.strictEqual(k.type, "private"); assert.strictEqual(k.extractable, false);
    await assert.rejects(subtle.exportKey("pkcs8", k)); await assert.rejects(subtle.exportKey("jwk", k));
  }
  assert.deepStrictEqual(rec.sign.privateKey.usages, ["sign"]); assert.deepStrictEqual(rec.dh.privateKey.usages, ["deriveBits"]);
  const shown = JSON.stringify(pub); assert.ok(!/"d"|pkcs8|private/i.test(shown));
  assert.deepStrictEqual(Object.keys(pub).sort(), ["devId", "dhPub", "fp", "kid", "signPub"]);
  assert.ok(!("store" in id) && !Object.values(id).some(v => v && typeof v === "object" && v.type === "private"));
});

test("ID-03 sign / verify: ECDSA P-256 SHA-256, 64-byte IEEE P1363 signatures; changed data, another key or a bit flip fail", async () => {
  const { id } = fresh(); const { signPub } = await id.get();
  const sig = await id.sign(bytes("hello roster"));
  assert.ok(sig instanceof Uint8Array); assert.strictEqual(sig.length, 64);
  assert.strictEqual(await I.verify(signPub, bytes("hello roster"), sig), true);
  assert.strictEqual(await I.verify(signPub, bytes("hello roster"), Buffer.from(sig).toString("base64")), true, "base64 signatures too");
  assert.strictEqual(await I.verify(signPub, bytes("hello rosteR"), sig), false);
  const flip = sig.slice(); flip[10] ^= 1; assert.strictEqual(await I.verify(signPub, bytes("hello roster"), flip), false);
  const other = (await fresh().id.get()).signPub; assert.strictEqual(await I.verify(other, bytes("hello roster"), sig), false);
  assert.strictEqual(await I.verify("not a key", bytes("x"), sig), false, "a malformed key verifies nothing (no throw)");
  // strings are signed as UTF-8
  assert.strictEqual(await I.verify(signPub, bytes("é"), await id.sign("é")), true);
  // node:crypto agrees (the server will verify roster ops with it)
  const nc = require("node:crypto");
  const ko = nc.createPublicKey({ key: Buffer.from(signPub, "base64"), format: "der", type: "spki" });
  assert.strictEqual(nc.verify("sha256", Buffer.from("hello roster"), { key: ko, dsaEncoding: "ieee-p1363" }, Buffer.from(sig)), true);
});

test("ID-04 wrapFor / unwrap: the recipient opens it; the AAD (context) is bound; another device can't open it", async () => {
  const A = fresh().id, B = fresh().id; const b = await B.get();
  const key = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const aad = JSON.stringify(["space-1", 2, "member-x", b.kid]);
  const w = await I.wrapFor(b.dhPub, key, aad);
  assert.match(w, /^w2\.[A-Za-z0-9_-]{87}\.[A-Za-z0-9_-]{64}$/, "w2: the 65-byte encapsulated key, then the 32-byte key sealed with a 16-byte tag");
  assert.deepStrictEqual(Buffer.from(await B.unwrap(w, aad)), Buffer.from(key));
  await assert.rejects(B.unwrap(w, JSON.stringify(["space-1", 3, "member-x", b.kid])), e => e.code === "bad_wrap", "another epoch in the context");
  await assert.rejects(A.unwrap(w, aad), e => e.code === "bad_wrap", "another device's key");
  // instance method = static function; each wrap is fresh (ephemeral key and IV)
  const w2 = await A.wrapFor(b.dhPub, key, aad); assert.notStrictEqual(w2, w); assert.deepStrictEqual(Buffer.from(await B.unwrap(w2, aad)), Buffer.from(key));
});

test("ID-05 wrap tampering: each field flipped, truncated, swapped ephemeral key, wrong version → bad_wrap", async () => {
  const B = fresh().id, C = fresh().id; const b = await B.get(), c = await C.get();
  const key = new Uint8Array(32).fill(7); const w = await I.wrapFor(b.dhPub, key, "ctx");
  const parts = w.split(".");
  const flipB64u = s => { const ch = s[5] === "A" ? "B" : "A"; return s.slice(0, 5) + ch + s.slice(6); };
  for (let i = 1; i < 3; i++) { const p = parts.slice(); p[i] = flipB64u(p[i]); await assert.rejects(B.unwrap(p.join("."), "ctx"), e => e.code === "bad_wrap", "field " + i); }
  await assert.rejects(B.unwrap(parts.slice(0, 2).join("."), "ctx"), e => e.code === "bad_wrap");
  for (const v of ["w1", "w3", ""]) await assert.rejects(B.unwrap(v + "." + parts.slice(1).join("."), "ctx"), e => e.code === "bad_wrap", "version " + v);
  await assert.rejects(B.unwrap(w + "." + parts[2], "ctx"), e => e.code === "bad_wrap", "a fourth field");
  await assert.rejects(B.unwrap("w2." + "A".repeat(2100) + "." + parts[2], "ctx"), e => e.code === "bad_wrap", "over the length limit");
  await assert.rejects(B.unwrap(null, "ctx"), e => e.code === "bad_wrap");
  // re-targeting: the encapsulated key of a wrap to C spliced into B's wrap does not open (HPKE's key schedule covers both public keys)
  const wc = (await I.wrapFor(c.dhPub, key, "ctx")).split(".");
  await assert.rejects(B.unwrap([parts[0], wc[1], parts[2]].join("."), "ctx"), e => e.code === "bad_wrap");
  await assert.rejects(I.wrapFor("AAAA", key, "ctx"), e => e.code === "bad_key", "a malformed recipient key");
});

test("ID-11 the wrap is standard HPKE: the npm packages open what wrapFor seals, and unwrap opens what they seal", async () => {
  // the suite of a w2 wrap, built from the packages themselves (not from the generated lib/hpke.js the app loads)
  const H = require("@hpke/core"), suite = new H.CipherSuite({ kem: new H.DhkemP256HkdfSha256(), kdf: new H.HkdfSha256(), aead: new H.Aes256Gcm() });
  const te = new TextEncoder(), info = te.encode("trellis-wrap-v2"), aad = te.encode("ctx-11"), key = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const u = s => new Uint8Array(Buffer.from(s, "base64url")), DH = { name: "ECDH", namedCurve: "P-256" };
  // ours → the packages: a recipient key pair made here, so the test holds the private key
  const kp = await globalThis.crypto.subtle.generateKey(DH, false, ["deriveBits"]);
  const pub = Buffer.from(await globalThis.crypto.subtle.exportKey("spki", kp.publicKey)).toString("base64");
  const [v, e, ct] = (await I.wrapFor(pub, key, "ctx-11")).split(".");
  assert.strictEqual(v, "w2");
  assert.deepStrictEqual(Buffer.from(await suite.open({ recipientKey: kp, enc: u(e), info }, u(ct), aad)), Buffer.from(key));
  // the packages → ours: sealed to a device's public key, opened with its stored non-extractable key
  const B = fresh().id, b = await B.get();
  const to = await globalThis.crypto.subtle.importKey("spki", Buffer.from(b.dhPub, "base64"), DH, true, []);
  const r = await suite.seal({ recipientPublicKey: to, info }, key, aad);
  const w = ["w2", Buffer.from(r.enc).toString("base64url"), Buffer.from(r.ct).toString("base64url")].join(".");
  assert.deepStrictEqual(Buffer.from(await B.unwrap(w, "ctx-11")), Buffer.from(key));
  // another info string is another context: a wrap sealed under it does not open
  const r2 = await suite.seal({ recipientPublicKey: to, info: te.encode("trellis-wrap-v3") }, key, aad);
  await assert.rejects(B.unwrap(["w2", Buffer.from(r2.enc).toString("base64url"), Buffer.from(r2.ct).toString("base64url")].join("."), "ctx-11"), x => x.code === "bad_wrap");
});

test("ID-12 a wrap made before 2.0 (w1) still opens, and tampering with it is still refused", async () => {
  // the w1 construction, written out here as the old wrapFor made it (js/spaces/identity.js header)
  const S = globalThis.crypto.subtle, DH = { name: "ECDH", namedCurve: "P-256" }, te = new TextEncoder();
  const B = fresh().id, b = await B.get(), key = new Uint8Array(32).fill(9), rpk = Buffer.from(b.dhPub, "base64");
  const peer = await S.importKey("spki", rpk, DH, true, []), eph = await S.generateKey(DH, false, ["deriveBits"]);
  const epk = new Uint8Array(await S.exportKey("spki", eph.publicKey));
  const shared = await S.deriveBits({ name: "ECDH", public: peer }, eph.privateKey, 256);
  const bits = await S.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: Buffer.concat([te.encode("trellis-wrap-v1\n"), epk, rpk]) }, await S.importKey("raw", shared, "HKDF", false, ["deriveBits"]), 256);
  const k = await S.importKey("raw", bits, { name: "AES-GCM" }, false, ["encrypt"]), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await S.encrypt({ name: "AES-GCM", iv, additionalData: te.encode("old-ctx") }, k, key));
  const b64u = x => Buffer.from(x).toString("base64url"), w = ["w1", b64u(epk), b64u(iv), b64u(ct)].join(".");
  assert.deepStrictEqual(Buffer.from(await B.unwrap(w, "old-ctx")), Buffer.from(key));
  await assert.rejects(B.unwrap(w, "other-ctx"), e => e.code === "bad_wrap");
  await assert.rejects(B.unwrap(["w1", b64u(epk), b64u(iv), b64u(ct).slice(0, -4) + "AAAA"].join("."), "old-ctx"), e => e.code === "bad_wrap");
  assert.ok((await I.wrapFor(b.dhPub, key, "x")).startsWith("w2."), "no new w1 wrap is written");
});

test("ID-06 deriveShared: both sides get the same bytes; the info separates uses; length is honoured", async () => {
  const A = fresh().id, B = fresh().id; const a = await A.get(), b = await B.get();
  const s1 = await A.deriveShared(b.dhPub, "trellis-test-v1"), s2 = await B.deriveShared(a.dhPub, "trellis-test-v1");
  assert.strictEqual(s1.length, 32); assert.deepStrictEqual(Buffer.from(s1), Buffer.from(s2));
  const s3 = await A.deriveShared(b.dhPub, "trellis-other-v1"); assert.notDeepStrictEqual(Buffer.from(s3), Buffer.from(s1));
  assert.strictEqual((await A.deriveShared(b.dhPub, "x", 64)).length, 64);
  await assert.rejects(A.deriveShared("bad", "x"), e => e.code === "bad_key");
});

test("ID-07 forget(): the next get() makes a new identity", async () => {
  const { id } = fresh(); const a = await id.get(); await id.forget(); const b = await id.get();
  assert.notStrictEqual(a.fp, b.fp);
});

test("ID-08 two instances racing on one store keep one identity (add-if-absent)", async () => {
  const store = I.memoryStore();
  const [a, b] = await Promise.all([I.create({ store }).get(), I.create({ store }).get()]);
  assert.strictEqual(a.fp, b.fp);
});

test("ID-09 an unusable store falls back to memory for the session (no throw); a corrupt record is replaced", async () => {
  const broken = { get: async () => { throw new Error("idb down"); }, add: async () => { throw new Error("idb down"); }, del: async () => {} };
  const id = I.create({ store: broken }); const a = await id.get(); assert.match(a.fp, /^[a-z2-7]{26}$/);
  assert.ok((await id.sign("x")).length === 64);
  const store = I.memoryStore(); store.map.set("device", { v: 1, signPub: "x" });
  const fixed = I.create({ store: { get: store.get, add: async (k, v) => { store.map.set(k, v); return true; }, del: store.del } });
  assert.match((await fixed.get()).fp, /^[a-z2-7]{26}$/);
});

test("ID-10 signer(): {kid, sign} signs roster ops that the roster accepts", async () => {
  const { id } = fresh(); const me = await id.get(); const signer = await id.signer();
  assert.strictEqual(signer.kid, me.kid);
  const g = await R.signOp({ ch: "p2p:grp1", at: "mhx2k3a9b0000x7f3k2q9d", op: { type: "genesis", admin: me.kid, signPub: me.signPub, dhPub: me.dhPub, name: "Mine", kind: "p2p" } }, signer);
  const st = await R.build("p2p:grp1", [g]);
  assert.strictEqual(st.genesis, g.id); assert.strictEqual(st.role(me.kid), "admin");
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok  ", name); }
    catch (e) { failed++; console.log("  FAIL", name, "\n", e && e.stack || e); }
  }
  console.log(`\nidentity: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
