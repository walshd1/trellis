/* lib/applock.js: PIN / passphrase rules, the PBKDF2-SHA256 hash (WebCrypto), verification, the stored record and the
   wrong-attempt back-off (CONTRACT.md "App lock"); LKU-06 to LKU-12 the passkey assertion check (checkAssertion), LKU-13 the count-first rule (begin). Run: node app/test/applock.test.js */
"use strict";
const assert = require("node:assert");
const C = require("../lib/applock.js");
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };

(async () => {
  await ok("LKU-01 PIN and passphrase rules", () => {
    ["1234", "000000", "123456789012"].forEach(p => assert.strictEqual(C.check("pin", p), "", p));
    ["123", "1234567890123", "12a4", " 1234", ""].forEach(p => assert.strictEqual(C.check("pin", p), "pin", p));
    assert.strictEqual(C.check("pass", "correct horse"), ""); assert.strictEqual(C.check("pass", "short"), "pass"); assert.strictEqual(C.check("pass", "      "), "pass");
    assert.strictEqual(C.check("pass", "x".repeat(129)), "pass"); assert.strictEqual(C.check("nope", "1234"), "kind");
  });
  await ok("LKU-02 PBKDF2-SHA256 with at least 310,000 iterations and a random 16-byte salt; the secret is not in the record", async () => {
    const a = await C.hashSecret("4321"); const b = await C.hashSecret("4321");
    assert.deepStrictEqual(a.kdf, { name: "PBKDF2", hash: "SHA-256", iter: C.ITER }); assert.ok(C.ITER >= 310000 && C.MIN_ITER === 310000);
    assert.strictEqual(Buffer.from(a.salt, "base64").length, 16); assert.strictEqual(Buffer.from(a.hash, "base64").length, 32);
    assert.notStrictEqual(a.salt, b.salt); assert.notStrictEqual(a.hash, b.hash);
    assert.ok(!JSON.stringify(a).includes("4321"));
    // the same derivation as Node's own PBKDF2
    const want = require("node:crypto").pbkdf2Sync("4321", Buffer.from(a.salt, "base64"), C.ITER, 32, "sha256").toString("base64");
    assert.strictEqual(a.hash, want);
    const low = await C.hashSecret("4321", a.salt, 1000); assert.strictEqual(low.kdf.iter, C.MIN_ITER, "never fewer than the floor");
  });
  await ok("LKU-03 verify: right and wrong secrets; a broken or weak record is no lock", async () => {
    const rec = Object.assign({ v: 1, kind: "pin", idle: 5, hide: true, fails: 0, until: 0 }, await C.hashSecret("2468"));
    assert.strictEqual(await C.verify(rec, "2468"), true); assert.strictEqual(await C.verify(rec, "2469"), false); assert.strictEqual(await C.verify(rec, ""), false);
    assert.strictEqual(C.norm(null), null); assert.strictEqual(C.norm({ v: 1, salt: "a", hash: "b", kdf: { name: "PBKDF2", hash: "SHA-256", iter: 1000 } }), null, "too few iterations");
    assert.strictEqual(C.norm(Object.assign({}, rec, { v: 2 })), null);
    const n2 = C.norm(Object.assign({}, rec, { idle: 7, hide: undefined, fails: "3" }));
    assert.strictEqual(n2.idle, 5, "unknown idle minutes fall back to 5"); assert.strictEqual(n2.hide, true); assert.strictEqual(n2.fails, 3);
    assert.deepStrictEqual(C.IDLE_CHOICES, [1, 5, 15, 60, 0]);
  });
  await ok("LKU-04 back-off: three free attempts, then 15 s doubling per wrong attempt, at most one hour; stored with the record", () => {
    assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6, 7].map(C.delayFor), [0, 0, 0, 0, 15000, 30000, 60000, 120000]);
    assert.strictEqual(C.delayFor(40), 3600000);
    let r = { v: 1, fails: 0, until: 0 }; const t = 1e12;
    for (let i = 0; i < 5; i++) r = C.afterFail(r, t);
    assert.strictEqual(r.fails, 5); assert.strictEqual(r.until, t + 30000); assert.strictEqual(C.waitLeft(r, t + 10000), 20000); assert.strictEqual(C.waitLeft(r, t + 40000), 0);
    const back = C.norm(Object.assign(JSON.parse(JSON.stringify(r)), { salt: "AAAA", hash: "AAAA", kdf: { name: "PBKDF2", hash: "SHA-256", iter: C.ITER } }));
    assert.strictEqual(back.fails, 5); assert.strictEqual(back.until, t + 30000, "a reload reads the same counter and wait");
    assert.deepStrictEqual([C.afterOk(r).fails, C.afterOk(r).until], [0, 0]);
  });
  await ok("LKU-05 a passkey in the record (round 10): kept when well formed, dropped otherwise; no secret in it", async () => {
    const rec = Object.assign({ v: 1, kind: "pin", idle: 5, hide: true, fails: 0, until: 0 }, await C.hashSecret("2468"));
    const pk = { id: "AbCdEfGhIjKlMnOpQrStUv", spki: "A".repeat(120), alg: -7 };
    assert.deepStrictEqual(C.norm(Object.assign({}, rec, { pk })).pk, pk);
    for (const bad of [{ id: "x", spki: pk.spki, alg: -7 }, { id: pk.id, spki: "<script>", alg: -7 }, { id: pk.id, spki: pk.spki, alg: -8 }, "pk"]) assert.strictEqual(C.norm(Object.assign({}, rec, { pk: bad })).pk, undefined, JSON.stringify(bad));
    assert.strictEqual(await C.verify(Object.assign({}, rec, { pk }), "2468"), true, "the PIN still verifies");
  });

  /* LKU-06…12: checkAssertion, the passkey check of the lock screen (js/security/applock.js pkVerify), against an
     assertion signed here with a node:crypto P-256 key, as a platform authenticator would make it. */
  const nc = require("node:crypto");
  const kp = nc.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const rawId = nc.randomBytes(16);
  const pkRec = { id: rawId.toString("base64url"), spki: kp.publicKey.export({ type: "spki", format: "der" }).toString("base64"), alg: -7 };
  const want = { challenge: nc.randomBytes(32).toString("base64url"), origin: "https://app.example.org", rpId: "app.example.org" };
  /** An assertion for want, with o overriding a part: {cd (client data fields), rpId, flags, id, key, sig}. */
  const assertion = (o = {}) => {
    const cdj = Buffer.from(o.cdRaw != null ? o.cdRaw : JSON.stringify(Object.assign({ type: "webauthn.get", challenge: want.challenge, origin: want.origin }, o.cd || {})));
    const ad = Buffer.concat([nc.createHash("sha256").update(o.rpId || want.rpId).digest(), Buffer.from([o.flags == null ? 0x05 : o.flags]), Buffer.from([0, 0, 0, 1])]);
    const sig = o.sig || nc.sign("sha256", Buffer.concat([ad, nc.createHash("sha256").update(cdj).digest()]), o.key || kp.privateKey); // DER, as authenticators give it
    return { rawId: o.id || rawId, response: { clientDataJSON: cdj, authenticatorData: ad, signature: sig } };
  };
  await ok("LKU-06 a good assertion opens the lock", async () => {
    assert.strictEqual(await C.checkAssertion(pkRec, assertion(), want), "");
    const raw = C.derToRaw(nc.sign("sha256", Buffer.from("x"), kp.privateKey)); assert.strictEqual(raw.length, 64, "DER → r ‖ s");
  });
  await ok("LKU-07 another credential id, or no assertion → id", async () => {
    assert.strictEqual(await C.checkAssertion(pkRec, assertion({ id: nc.randomBytes(16) }), want), "id");
    assert.strictEqual(await C.checkAssertion(pkRec, null, want), "id");
  });
  await ok("LKU-08 not a webauthn.get, or unreadable client data → type", async () => {
    assert.strictEqual(await C.checkAssertion(pkRec, assertion({ cd: { type: "webauthn.create" } }), want), "type");
    assert.strictEqual(await C.checkAssertion(pkRec, assertion({ cdRaw: "{not json" }), want), "type");
  });
  await ok("LKU-09 another challenge → challenge", async () => {
    assert.strictEqual(await C.checkAssertion(pkRec, assertion({ cd: { challenge: nc.randomBytes(32).toString("base64url") } }), want), "challenge");
  });
  await ok("LKU-10 another origin → origin", async () => {
    assert.strictEqual(await C.checkAssertion(pkRec, assertion({ cd: { origin: "https://evil.example.org" } }), want), "origin");
  });
  await ok("LKU-11 another RP id hash, or a short authenticatorData → rp_id; user present or verified missing → flags", async () => {
    assert.strictEqual(await C.checkAssertion(pkRec, assertion({ rpId: "evil.example.org" }), want), "rp_id");
    const short = assertion(); short.response.authenticatorData = short.response.authenticatorData.subarray(0, 36);
    assert.strictEqual(await C.checkAssertion(pkRec, short, want), "rp_id");
    for (const f of [0x01, 0x04, 0x00]) assert.strictEqual(await C.checkAssertion(pkRec, assertion({ flags: f }), want), "flags", "flags " + f);
  });
  await ok("LKU-12 a signature by another key, or over other data → signature", async () => {
    const other = nc.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    assert.strictEqual(await C.checkAssertion(pkRec, assertion({ key: other }), want), "signature");
    const swapped = assertion(); swapped.response.signature = assertion({ cd: { extra: "1" } }).response.signature;
    assert.strictEqual(await C.checkAssertion(pkRec, swapped, want), "signature");
  });
  await ok("LKU-13 begin: the attempt is counted before the check, and nothing is counted during the back-off", () => {
    const r0 = { v: 1, kind: "pin", fails: 0, until: 0 };
    let r = r0;
    for (let i = 1; i <= C.FREE + 1; i++) { const b = C.begin(r, 1000); assert.strictEqual(b.wait, 0); assert.strictEqual(b.rec.fails, i); r = b.rec; }
    assert.ok(r.until > 1000, "past the free attempts a back-off starts");
    const during = C.begin(r, 1000); assert.strictEqual(during.rec, null); assert.strictEqual(during.wait, C.waitLeft(r, 1000));
    const after = C.begin(r, r.until); assert.strictEqual(after.rec.fails, C.FREE + 2, "after the wait the next attempt counts");
    assert.deepStrictEqual(C.afterOk(after.rec), Object.assign({}, after.rec, { fails: 0, until: 0 }), "a right secret resets it");
    assert.strictEqual(r0.fails, 0, "begin does not change the record it is given");
  });
  console.log(`applock.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
