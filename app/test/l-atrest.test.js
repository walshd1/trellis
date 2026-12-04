/* lib/atrest.js: the wrap record and sealed records of encryption at rest (CONTRACT.md "Encryption at rest";
   docs/SECURITY-MODEL.md "App lock"). Run: node app/test/l-atrest.test.js
     ARU-01 a new data key: PBKDF2-SHA256 600,000 iterations, a random salt, wrapped with AES-GCM; non-extractable once open;
            the passphrase is not in the record
     ARU-02 the right passphrase opens the key, a wrong one fails with code "wrong"; a damaged record fails
     ARU-03 sealed text opens only with the same key and the same associated data (collection | id); a changed byte fails
     ARU-04 re-wrapping for a new passphrase keeps the same data key (old sealed records open); the old passphrase no longer does
     ARU-05 the KDF hook: a record naming a KDF this build lacks is refused ("kdf_unavailable"); a registered one is used
     ARU-06 norm refuses records below 310,000 iterations, other hashes and missing fields */
"use strict";
const assert = require("node:assert");
const C = require("../lib/atrest.js");
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const code = async (p, c) => { try { await p; } catch (e) { assert.strictEqual(e.code, c); return; } assert.fail("expected " + c); };

(async () => {
  const PASS = "correct horse battery";
  const { rec, key } = await C.create(PASS);
  await ok("ARU-01 the wrap record and the data key", async () => {
    assert.strictEqual(rec.v, 1); assert.deepStrictEqual(Object.keys(rec.kdf).sort(), ["hash", "iter", "name", "salt"]);
    assert.strictEqual(rec.kdf.name, "PBKDF2"); assert.strictEqual(rec.kdf.hash, "SHA-256"); assert.strictEqual(rec.kdf.iter, 600000);
    assert.strictEqual(Buffer.from(rec.kdf.salt, "base64").length, 16); assert.strictEqual(Buffer.from(rec.wrap.iv, "base64").length, 12);
    assert.strictEqual(Buffer.from(rec.wrap.ct, "base64").length, 32 + 16);
    assert.ok(!JSON.stringify(rec).includes(PASS)); assert.strictEqual(key.extractable, false);
    await assert.rejects(crypto.subtle.exportKey("raw", key));
    const b = await C.create(PASS); assert.notStrictEqual(b.rec.kdf.salt, rec.kdf.salt); assert.notStrictEqual(b.rec.wrap.ct, rec.wrap.ct);
  });
  await ok("ARU-02 unlock with the right and a wrong passphrase", async () => {
    const k = await C.unlock(rec, PASS); const s = await C.seal(key, "tasks|a", "hello"); assert.strictEqual(await C.open(k, "tasks|a", s), "hello");
    await code(C.unlock(rec, "wrong"), "wrong");
    const bad = JSON.parse(JSON.stringify(rec)); const ct = Buffer.from(bad.wrap.ct, "base64"); ct[3] ^= 1; bad.wrap.ct = ct.toString("base64");
    await code(C.unlock(bad, PASS), "wrong"); await code(C.unlock({ v: 2 }, PASS), "bad_record");
  });
  await ok("ARU-03 sealed text is bound to its key and associated data", async () => {
    const s = await C.seal(key, "tasks|t1", JSON.stringify({ id: "t1", title: "Zanzibar" }));
    assert.ok(C.isSealed(s) && s.startsWith("tra1.") && !s.includes("Zanzibar"));
    assert.notStrictEqual(await C.seal(key, "tasks|t1", "x"), await C.seal(key, "tasks|t1", "x")); // random IV
    await assert.rejects(C.open(key, "tasks|t2", s)); await assert.rejects(C.open(key, "projects|t1", s));
    await assert.rejects(C.open((await C.create("other pass")).key, "tasks|t1", s));
    const u = Buffer.from(s.slice(5), "base64"); u[20] ^= 1; await assert.rejects(C.open(key, "tasks|t1", "tra1." + u.toString("base64")));
    const b = await C.sealBytes(key, "file|f|0", new Uint8Array([1, 2, 3])); assert.deepStrictEqual([...(await C.openBytes(key, "file|f|0", b))], [1, 2, 3]);
    assert.ok(!C.isSealed("plain") && !C.isSealed(null));
  });
  await ok("ARU-04 re-wrap for a new passphrase", async () => {
    const s = await C.seal(key, "settings|s", "{}");
    const r2 = await C.rewrap(rec, PASS, "a new passphrase");
    assert.notStrictEqual(r2.kdf.salt, rec.kdf.salt);
    assert.strictEqual(await C.open(await C.unlock(r2, "a new passphrase"), "settings|s", s), "{}");
    await code(C.unlock(r2, PASS), "wrong"); await code(C.rewrap(rec, "nope", "x y z w"), "wrong");
  });
  await ok("ARU-05 the KDF hook (for Argon2id once it is merged)", async () => {
    const r = JSON.parse(JSON.stringify(rec)); r.kdf = { name: "argon2id", salt: rec.kdf.salt, m: 65536, t: 3, p: 1 };
    await code(C.unlock(r, PASS), "kdf_unavailable");
    let called = 0; C.KDFS.argon2id = async (p, kdf) => { called++; return C.KDFS.PBKDF2(p, { salt: kdf.salt, iter: 600000 }); };
    try { assert.strictEqual(await C.open(await C.unlock(r, PASS), "tasks|a", await C.seal(key, "tasks|a", "hi")), "hi"); assert.strictEqual(called, 1); }
    finally { delete C.KDFS.argon2id; }
    const proto = JSON.parse(JSON.stringify(rec)); proto.kdf.name = "constructor"; await code(C.unlock(proto, PASS), "kdf_unavailable");
  });
  await ok("ARU-06 norm", async () => {
    assert.ok(C.norm(rec)); assert.strictEqual(C.norm(rec).state, "on");
    assert.strictEqual(C.norm(Object.assign({}, rec, { kdf: Object.assign({}, rec.kdf, { iter: 1000 }) })), null);
    assert.strictEqual(C.norm(Object.assign({}, rec, { kdf: Object.assign({}, rec.kdf, { hash: "SHA-1" }) })), null);
    assert.strictEqual(C.norm(Object.assign({}, rec, { wrap: null })), null); assert.strictEqual(C.norm(null), null);
    assert.strictEqual(C.norm(Object.assign({}, rec, { state: "enabling" })).state, "enabling");
  });
  console.log(`l-atrest.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
