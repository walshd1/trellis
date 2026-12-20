/* lib/transport-sig.js: the canonical strings, header formats, fingerprints, ES256 verification (WebCrypto) and rotation
   statements shared by the app and the server (docs/SECURITY-MODEL.md "5h"; server/src/transport-sec.js signs with
   node:crypto, so these checks also pin the two implementations together). Run: node app/test/transport-sig.test.js */
"use strict";
const assert = require("node:assert");
const crypto = require("node:crypto");
const TS = require("../lib/transport-sig.js");
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const pair = () => { const p = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }); return { spki: p.publicKey.export({ type: "spki", format: "der" }).toString("base64url"), key: p.privateKey }; };
const sign = (key, text) => crypto.sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");

(async () => {
  await ok("TSG-01 canonical strings: fixed field order, newline-joined, '-' for absent values", () => {
    assert.strictEqual(TS.respText({ kid: "K", status: 200, method: "get", target: "/v1/x?a=1", nonce: "N", t: 5, mode: "b", bodyHash: "H", etag: '"e"' }), 'trellis-sig-v1\nK\n200\nGET\n/v1/x?a=1\nN\n5\nb\nH\n"e"');
    assert.strictEqual(TS.respText({ kid: "K", status: 200, method: "GET", target: "/v1/events", nonce: null, t: 5, mode: "s", bodyHash: "ignored" }), "trellis-sig-v1\nK\n200\nGET\n/v1/events\n-\n5\ns\n-\n-");
    assert.strictEqual(TS.proofText({ method: "post", target: "/v1/tasks", bodyHash: "B", t: 7, nonce: "N", tokenHash: "T" }), "trellis-proof-v1\nPOST\n/v1/tasks\nB\n7\nN\nT");
    assert.strictEqual(TS.sseText({ kid: "K", nonce: "N", seq: 3, frameHash: "F" }), "trellis-sse-v1\nK\nN\n3\nF");
    assert.strictEqual(TS.rotationText({ oldKid: "a", newKid: "b", newPublicKey: "c", issuedAt: "d", overlapUntil: "e" }), "trellis-rotate-v1\na\nb\nc\nd\ne");
    assert.strictEqual(TS.EMPTY, crypto.createHash("sha256").update("").digest("base64url"));
  });
  await ok("TSG-02 headers: strict parse, format round trip, malformed ones refused", () => {
    const sig = "A".repeat(86), kid = "k".repeat(22), nonce = "n".repeat(22), b = "b".repeat(43);
    const s = { v: 1, kid, t: 1700000000, nonce, mode: "b", sig };
    assert.deepStrictEqual(TS.parseSig(TS.fmtSig(s)), s);
    assert.deepStrictEqual(TS.parseSig(TS.fmtSig(Object.assign({}, s, { nonce: null, mode: "s" }))), Object.assign({}, s, { nonce: null, mode: "s" }));
    const p = { keyId: kid, t: 1700000000, nonce, bodyHash: b, sig };
    assert.deepStrictEqual(TS.parseProof(TS.fmtProof(p)), p);
    for (const bad of ["", "v2;k=" + kid, TS.fmtSig(s) + ";x=1", TS.fmtSig(Object.assign({}, s, { sig: "short" })), TS.fmtSig(Object.assign({}, s, { kid: "../" + kid.slice(3) })), TS.fmtSig(s).replace("m=b", "m=x"), TS.fmtSig(s).replace("v1;", "v3;")]) assert.strictEqual(TS.parseSig(bad), null, bad);
    for (const bad of [TS.fmtProof(Object.assign({}, p, { nonce: "short" })), TS.fmtProof(Object.assign({}, p, { bodyHash: "x" })), TS.fmtProof(p).replace("t=", "t=-")]) assert.strictEqual(TS.parseProof(bad), null, bad);
  });
  await ok("SRV-AUTH-01 / CC-01: a v2 answer signature covers the credential's hash and the epoch; v1 stays as it was", () => {
    const o = { kid: "K", status: 200, method: "get", target: "/v1/data", nonce: "N", t: 5, mode: "b", bodyHash: "H", etag: "" };
    assert.strictEqual(TS.respText(Object.assign({ v: 2, cred: "C", epoch: 3 }, o)), "trellis-sig-v2\nK\n200\nGET\n/v1/data\nN\n5\nb\nH\n-\nC\n3");
    assert.strictEqual(TS.respText(Object.assign({ v: 2 }, o)), "trellis-sig-v2\nK\n200\nGET\n/v1/data\nN\n5\nb\nH\n-\n-\n-", "no credential, no epoch: '-'");
    assert.strictEqual(TS.respText(Object.assign({ cred: "C", epoch: 3 }, o)), "trellis-sig-v1\nK\n200\nGET\n/v1/data\nN\n5\nb\nH\n-", "v1 never carries them");
    assert.notStrictEqual(TS.respText(Object.assign({ v: 2, cred: "C", epoch: 3 }, o)), TS.respText(Object.assign({ v: 2, cred: "D", epoch: 3 }, o)));
    assert.notStrictEqual(TS.respText(Object.assign({ v: 2, cred: "C", epoch: 3 }, o)), TS.respText(Object.assign({ v: 2, cred: "C", epoch: 4 }, o)));
    const sig = "A".repeat(86), kid = "k".repeat(22);
    assert.deepStrictEqual(TS.parseSig(TS.fmtSig({ v: 2, kid, t: 1700000000, nonce: null, mode: "b", sig })), { v: 2, kid, t: 1700000000, nonce: null, mode: "b", sig });
  });
  await ok("TSG-03 kid and fingerprint: the same in WebCrypto and node:crypto; 6 groups of 4 base32 characters", async () => {
    const { spki } = pair();
    const der = Buffer.from(spki, "base64url");
    assert.strictEqual(await TS.kidOf(spki), crypto.createHash("sha256").update(der).digest().subarray(0, 16).toString("base64url"));
    assert.match(await TS.fingerprintOf(spki), /^[a-z2-7]{4}( [a-z2-7]{4}){5}$/);
    assert.notStrictEqual(await TS.fingerprintOf(spki), await TS.fingerprintOf(pair().spki));
    assert.strictEqual(TS.fmtFingerprint("abcdefgh"), "abcd efgh");
  });
  await ok("TSG-04 verify: a node:crypto ES256 signature verifies; another text, key or a broken signature does not; never throws", async () => {
    const k = pair();
    const sig = sign(k.key, "hello");
    assert.strictEqual(sig.length, 86);
    assert.strictEqual(await TS.verify(k.spki, "hello", sig), true);
    assert.strictEqual(await TS.verify(k.spki, "hellO", sig), false);
    assert.strictEqual(await TS.verify(pair().spki, "hello", sig), false);
    assert.strictEqual(await TS.verify(k.spki, "hello", sig.slice(0, 10) + (sig[10] === "A" ? "g" : "A") + sig.slice(11)), false); // (a middle character: the last one carries 4 unused bits)
    assert.strictEqual(await TS.verify("not-a-key", "hello", sig), false);
    assert.strictEqual(await TS.verify(k.spki, "hello", "x"), false);
  });
  await ok("TSG-05 checkRotation: follows a chain signed by both keys inside the window; stops at a bad link", async () => {
    const a = pair(), b = pair(), c = pair();
    const kid = async x => TS.kidOf(x.spki);
    const now = Date.now();
    const stmt = async (from, to, o = {}) => { const r = Object.assign({ oldKid: await kid(from), newKid: await kid(to), newPublicKey: to.spki, issuedAt: new Date(now - 1000).toISOString(), overlapUntil: new Date(now + 86400000).toISOString() }, o); const t = TS.rotationText(r); return Object.assign(r, { sigOld: sign(from.key, t), sigNew: sign(to.key, t) }, o.sigs || {}); };
    const pinA = { kid: await kid(a), publicKey: a.spki };
    const ab = await stmt(a, b), bc = await stmt(b, c);
    assert.strictEqual((await TS.checkRotation(pinA, [bc, ab], now)).kid, await kid(c), "a two-step chain, in any order");
    assert.strictEqual((await TS.checkRotation(pinA, [ab], now)).kid, await kid(b));
    assert.strictEqual((await TS.checkRotation(pinA, [bc], now)).kid, pinA.kid, "no link from the pin");
    assert.strictEqual((await TS.checkRotation(pinA, [Object.assign({}, ab, { sigNew: ab.sigOld })], now)).kid, pinA.kid, "the new key did not sign");
    assert.strictEqual((await TS.checkRotation(pinA, [Object.assign({}, ab, { newKid: bc.newKid })], now)).kid, pinA.kid, "a kid that is not the key's");
    assert.strictEqual((await TS.checkRotation(pinA, [ab], now + 2 * 86400000)).kid, pinA.kid, "after the overlap");
    assert.strictEqual((await TS.checkRotation(pinA, [await stmt(a, b, { issuedAt: new Date(now + 3600000).toISOString() })], now)).kid, pinA.kid, "issued in the future");
    assert.strictEqual((await TS.checkRotation(pinA, "junk", now)).kid, pinA.kid);
  });
  await ok("TSG-06 frames: splitFrames keeps the rest; frameSig takes only a well-formed last sig line", () => {
    assert.deepStrictEqual(TS.splitFrames("a\n\nb\nc\n\nrest"), { frames: ["a", "b\nc"], rest: "rest" });
    const sig = "s".repeat(86);
    assert.deepStrictEqual(TS.frameSig("event: x\ndata: 1\nsig: " + sig), { body: "event: x\ndata: 1", sig });
    assert.deepStrictEqual(TS.frameSig("event: x\nsig: short"), { body: "event: x\nsig: short", sig: null });
    assert.match(TS.nonce(), TS.RE.nonce);
  });
  console.log(`transport-sig: ${n} passed`);
})().catch(e => { console.error(e); process.exit(1); });
