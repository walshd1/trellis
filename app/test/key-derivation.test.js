/* Package l-crypto: Argon2id key derivation with migration from PBKDF2, passphrase strength rules, and key generations for
   complete passphrase changes (js/sync/sync.js Keyring, lib/kdf.js, lib/pass-strength.js; docs/SECURITY-MODEL.md section 5).
     LCR-01 Argon2id known answer (PHC reference vector) and the sync key round trip (deriveKey → seal → open)
     LCR-02 the Argon2id parameters are bound into the associated data: a changed m, t or p does not open (v2 and v3)
     LCR-03 strict validation of an envelope's Argon2id parameters: out of range, extra keys or non-integers are refused
     LCR-04 migration from the upgrade fixtures (p3, p4: PBKDF2 310,000 envelopes): two new devices join, the next write moves
            the library to Argon2id; a device holding the old PBKDF2 key with the passphrase follows; without it, it is asked
     LCR-05 the previous version (base commit's js/sync/sync.js) refuses an Argon2id envelope clearly (bad_file) and pushes
            nothing over it (runServerSync)
     LCR-06 no WebAssembly: new salts use PBKDF2 at 600,000 iterations, Argon2id data says kdf_unavailable, PBKDF2 data opens
     LCR-07 strength rules: 12 characters, common passwords, names and e-mail addresses refused; generated phrases accepted (drawn again when one hides a name across two words);
            an existing short passphrase still unlocks
     LCR-08 complete rotation: A changes the passphrase, B (offline) unlocks with the new one and follows the newest generation,
            writes only the new salt; "Forget old keys"; the onSwitch hook fires for follow, not for rotate
     LCR-09 a server replaying an older generation, and an old key's holder claiming a newer generation or retiring the
            current salt, never move a device's write key
   Run: node app/test/key-derivation.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { execFileSync } = require("node:child_process");
const TS = require("../js/sync/sync.js");
const K = require("../lib/kdf.js");
const PS = require("../lib/pass-strength.js");

const FIX = path.join(__dirname, "fixtures", "upgrade");
const MAN = JSON.parse(fs.readFileSync(path.join(FIX, "manifest.json"), "utf8"));
const PASS = MAN.passphrase;
const NEWPASS = "violin harbor cactus maple ostrich lantern";
const fixtureEnv = id => JSON.parse(fs.readFileSync(path.join(FIX, id, "server-data", MAN.ns, "data.json"), "utf8"));
const snap = (dev, title) => JSON.stringify({ format: "trellis-sync", version: 2, deviceId: dev, tasks: title ? { t1: { id: "t1", title } } : {}, projects: {}, pages: {}, settings: {} });
const hex = u => Buffer.from(u).toString("hex");
/** A Keyring as the app's SyncEnc makes it (Argon2id for new salts, upgrades on), with switch events recorded. */
function ring(extra = {}) { const sw = []; const r = TS.Keyring(Object.assign({ on: true, auto: true, onSwitch: s => sw.push(s) }, extra)); r.sw = sw; return r; }
/** decode text; a needs_passphrase answer unlocks with pass and the key ids it names, then decodes again. */
async function open(r, text, pass) {
  try { return await r.decode(text); } catch (e) { if (!e || e.code !== "needs_passphrase") throw e; await r.unlock(pass, e.salts); return r.decode(text); }
}
const rejects = async (p, code) => { let err = null; try { await p; } catch (e) { err = e; } assert.ok(err, "expected a refusal (" + code + ")"); assert.strictEqual(err.code, code, JSON.stringify(err)); return err; };

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("LCR-01 Argon2id known answer (PHC reference vector) and the sync key round trip", async () => {
  // reference vector from the Argon2 reference implementation (phc-winner-argon2 test suite): argon2id v=19 m=65536 t=2 p=1
  const out = await K.derive("password", new TextEncoder().encode("somesalt"), { name: "argon2id", m: 65536, t: 2, p: 1 });
  assert.strictEqual(hex(out), "09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7");
  assert.strictEqual(K.lastEngine(), "node");
  assert.deepStrictEqual(K.DEFAULT, { name: "argon2id", m: 65536, t: 3, p: 1 });
  const salt = TS.newSalt(); const key = await TS.deriveKey(PASS, salt, K.DEFAULT);
  const env = await TS.encryptText(snap("a", "hello"), key, salt, K.DEFAULT, { gen: 0 });
  assert.deepStrictEqual(env.kdf, { name: "argon2id", m: 65536, t: 3, p: 1 });
  assert.strictEqual(env.v, 2, "Argon2id keeps envelope v2 (older versions refuse it by its kdf)");
  const key2 = await TS.deriveKey(PASS, salt, env.kdf);
  assert.strictEqual(JSON.parse((await TS.openEnvelope(env, key2)).text).tasks.t1.title, "hello");
  await rejects(TS.openEnvelope(env, await TS.deriveKey("another passphrase", salt, env.kdf)), "bad_passphrase");
});

test("LCR-02 the Argon2id parameters are bound into the associated data (v2 and v3)", async () => {
  const salt = TS.newSalt(); const key = await TS.deriveKey(PASS, salt, K.DEFAULT);
  const env = await TS.encryptText("x", key, salt, K.DEFAULT, {});
  for (const ch of [{ m: 65537 }, { t: 4 }, { p: 2 }]) {
    const bad = Object.assign({}, env, { kdf: Object.assign({}, env.kdf, ch) });
    await rejects(TS.openEnvelope(bad, key), "bad_passphrase");
  }
  await rejects(TS.openEnvelope(Object.assign({}, env, { kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 } }), key), "bad_passphrase");
  const b = await TS.encryptBatch("{}", key, salt, K.DEFAULT, { node: "n1", seq: 1, prev: "", vector: {} });
  assert.strictEqual((await TS.openBatch(b, key)).meta.seq, 1);
  await rejects(TS.openBatch(Object.assign({}, b, { kdf: Object.assign({}, b.kdf, { t: 2 }) }), key), "tampered");
});

test("LCR-03 strict validation of an envelope's Argon2id parameters", async () => {
  const ok = { name: "argon2id", m: 19456, t: 2, p: 1 };
  assert.deepStrictEqual(K.argonOf(ok), ok);
  assert.deepStrictEqual(K.argonOf({ name: "argon2id", m: 262144, t: 8, p: 4 }), { name: "argon2id", m: 262144, t: 8, p: 4 });
  const bad = [
    { name: "argon2id", m: 19455, t: 2, p: 1 }, { name: "argon2id", m: 262145, t: 2, p: 1 }, { name: "argon2id", m: 4194304, t: 3, p: 1 },
    { name: "argon2id", m: 65536, t: 1, p: 1 }, { name: "argon2id", m: 65536, t: 9, p: 1 }, { name: "argon2id", m: 65536, t: 3, p: 0 },
    { name: "argon2id", m: 65536, t: 3, p: 5 }, { name: "argon2id", m: 65536.5, t: 3, p: 1 }, { name: "argon2id", m: "65536", t: 3, p: 1 },
    { name: "argon2id", m: 65536, t: 3 }, { name: "argon2id", m: 65536, t: 3, p: 1, v: 19 }, { name: "argon2i", m: 65536, t: 3, p: 1 },
    [65536, 3, 1], null,
  ];
  for (const k of bad) {
    assert.strictEqual(K.argonOf(k), null, JSON.stringify(k));
    await rejects(TS.kdfOf({ format: "trellis-sync-enc", v: 2, kdf: k, salt: "c2FsdHNhbHRzYWx0", iv: "AAAAAAAAAAAAAAAA", data: "" }), "bad_file");
  }
  // a keyring never derives for refused settings (no memory blow-up from a hostile server)
  const r = ring(); const env = { format: "trellis-sync-enc", v: 2, kdf: { name: "argon2id", m: 4194304, t: 3, p: 1 }, salt: "c2FsdHNhbHRzYWx0", iv: "AAAAAAAAAAAAAAAA", data: "AAAA" };
  const e = await rejects(r.decode(JSON.stringify(env)), "bad_file");
  assert.match(e.message, /newer version of Trellis/);
});

test("LCR-04 migration from the upgrade fixtures (p3, p4): two devices, the next write moves to Argon2id", async () => {
  for (const id of ["p3-a1d46dca", "p4-19884b22"]) {
    const old = fixtureEnv(id); const text = JSON.stringify(old);
    assert.deepStrictEqual(old.kdf, { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, id);
    // device A: new (no salt yet), joins the library's PBKDF2 salt, then its first write moves the library to Argon2id
    const A = ring(); const t = await open(A, text, PASS);
    assert.ok(JSON.parse(t).format, id + " opens");
    assert.strictEqual(A.salt, old.salt, "joined the library's salt (CRY-R2-03)");
    const w = JSON.parse(await A.encode(snap("devA", "after"), { deviceId: "devA", savedAt: 1 })); A.committed();
    assert.deepStrictEqual(w.kdf, K.DEFAULT, id + ": the next write is Argon2id");
    assert.notStrictEqual(w.salt, old.salt, "under a new salt");
    assert.strictEqual(A.gen, 1); assert.strictEqual(A.sw.length, 1); assert.strictEqual(A.sw[0].via, "upgrade");
    assert.ok(A.state().retired.includes(old.salt), "the PBKDF2 salt is retired: never written again");
    // device B: has remembered the PBKDF2 key (as before this version) and unlocks with the passphrase → follows A
    const B = ring({ salt: old.salt, iterations: 310000 }); B.setKey(old.salt, await TS.deriveKey(PASS, old.salt, 310000));
    await B.decode(text);
    await rejects(B.decode(JSON.stringify(w)), "needs_passphrase"); // a remembered PBKDF2 key alone can't open Argon2id data
    await open(B, JSON.stringify(w), PASS);
    assert.strictEqual(B.salt, w.salt); assert.strictEqual(B.gen, 1); assert.deepStrictEqual(B.kdf, K.DEFAULT);
    assert.strictEqual(B.sw[0].via, "follow");
    const wb = JSON.parse(await B.encode(snap("devB", "b"), { deviceId: "devB", savedAt: 2 }));
    assert.strictEqual(wb.salt, w.salt); assert.deepStrictEqual(wb.kdf, K.DEFAULT);
    assert.strictEqual(JSON.parse(await A.decode(JSON.stringify(wb))).deviceId, "devB");
    // the old envelope still opens on both (read-only key)
    assert.ok(await B.decode(text));
  }
  // an existing device with the passphrase upgrades by itself (its PBKDF2 key is compared, so a wrong passphrase prepares nothing)
  const old = fixtureEnv("p4-19884b22");
  const C = ring({ salt: old.salt, iterations: 310000 });
  await C.unlock("not the passphrase of this library"); await rejects(C.decode(JSON.stringify(old)), "bad_passphrase");
  const D = ring({ salt: old.salt, iterations: 310000 }); D.setKey(old.salt, await TS.deriveKey(PASS, old.salt, 310000));
  await D.unlock("wrong passphrase entirely"); const wd = JSON.parse(await D.encode(snap("devD"), { deviceId: "devD" }));
  assert.deepStrictEqual(wd.kdf, old.kdf, "a wrong passphrase prepares no upgrade: PBKDF2 stays");
  await D.unlock(PASS); const wd2 = JSON.parse(await D.encode(snap("devD"), { deviceId: "devD" }));
  assert.deepStrictEqual(wd2.kdf, K.DEFAULT, "the right one does");
  // a bare Keyring (low-level callers, no auto) keeps the legacy behaviour
  const L = TS.Keyring({ on: true }); await L.unlock(PASS); assert.strictEqual(L.kdf.name, "PBKDF2");
});

test("LCR-05 the previous version refuses an Argon2id envelope clearly and pushes nothing over it", async () => {
  let src; // the pre-Argon2id sync.js comes from git history; a source copy without .git (git archive) skips this check
  try { src = execFileSync("git", ["show", "419661ca:app/js/sync/sync.js"], { cwd: path.join(__dirname, ".."), encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }); }
  catch { console.log("# skip LCR-05: no git history here"); return; }
  const file = path.join(__dirname, "..", "js", "sync", "sync-base-419661ca.js");
  const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
  const OLD = m.exports; assert.ok(OLD.Keyring && OLD.runServerSync, "base sync.js loaded");
  const salt = TS.newSalt(); const key = await TS.deriveKey(PASS, salt, K.DEFAULT);
  const env = await TS.encryptText(snap("new", "secret"), key, salt, K.DEFAULT, { deviceId: "new", ctr: Date.now(), gen: 1 });
  const r = OLD.Keyring({ on: true, salt: TS.newSalt() });
  const e = await rejects(r.decode(JSON.stringify(env)), "bad_file");
  assert.match(e.message, /key-derivation settings Trellis doesn't accept/);
  await r.unlock(PASS); // even with the passphrase
  await rejects(r.decode(JSON.stringify(env)), "bad_file");
  const pushes = []; const client = { pull: async () => ({ snapshot: env, etag: "1" }), push: async b => { pushes.push(b); } };
  await rejects(OLD.runServerSync({ client, local: JSON.parse(snap("old")), codec: r }), "bad_file");
  assert.strictEqual(pushes.length, 0, "the old version writes nothing over the newer data");
  const b = await TS.encryptBatch("{}", key, salt, K.DEFAULT, { node: "n1", seq: 1, prev: "", vector: {} });
  await rejects(r.openBatch(b, 0), "bad_file");
});

test("LCR-06 no WebAssembly: PBKDF2 600,000 for new salts; Argon2id data says kdf_unavailable", async () => {
  const salt = TS.newSalt(); const key = await TS.deriveKey(PASS, salt, K.DEFAULT);
  const env = JSON.stringify(await TS.encryptText(snap("x"), key, salt, K.DEFAULT, { deviceId: "x", ctr: 1, gen: 0 }));
  const old = fixtureEnv("p3-a1d46dca");
  K.setEngine("none");
  try {
    const A = ring(); await A.unlock(PASS);
    assert.deepStrictEqual(A.kdf, { name: "PBKDF2", hash: "SHA-256", iterations: TS.ENC_ITER_NEW });
    assert.strictEqual(TS.ENC_ITER_NEW, 600000);
    const w = JSON.parse(await A.encode(snap("a"), { deviceId: "a" }));
    assert.deepStrictEqual(w.kdf, { name: "PBKDF2", hash: "SHA-256", iterations: 600000 });
    const B = ring(); await open(B, JSON.stringify(w), PASS); // opens elsewhere without WebAssembly
    await rejects(open(ring(), env, PASS), "kdf_unavailable");
    const C = ring({ salt: old.salt, iterations: 310000 }); await open(C, JSON.stringify(old), PASS);
    const wc = JSON.parse(await C.encode(snap("c"), { deviceId: "c" }));
    assert.deepStrictEqual(wc.kdf, old.kdf, "no upgrade where Argon2id can't run");
  } finally { K.setEngine(null); }
  assert.ok(await open(ring(), env, PASS), "the engine back: Argon2id opens");
});

test("LCR-07 strength rules for new passphrases; existing short ones still unlock", async () => {
  const words = fs.readFileSync(path.join(__dirname, "..", "js", "security", "recovery-phrase.js"), "utf8").match(/const WORDS = "([a-z ]+)"/)[1].split(" ");
  assert.strictEqual(words.length, 2048);
  const ctx = { names: ["sync.example.org", "sync", "Kitchen laptop", "Garden plans", "alice@example.org", "alice"], words };
  const code = pw => PS.check(pw, ctx).code;
  assert.strictEqual(PS.MIN, 12);
  assert.strictEqual(code("short pass"), "short");
  assert.strictEqual(code("password1234"), "common");
  assert.strictEqual(code("P@ssw0rd2024!"), "common");
  assert.strictEqual(code("qwertyuiop12"), "common");
  assert.strictEqual(code("aaaaaaaaaaaaaaaa"), "weak");
  assert.strictEqual(code("alice@example.org rocks"), "email");
  assert.strictEqual(code("my sync.example.org key"), "name");
  assert.strictEqual(code("Garden plans 2026!!"), "name");
  assert.strictEqual(code("kitchen laptop secret word"), "name");
  assert.strictEqual(code("purple otter jumps quietly"), "");
  for (let i = 0; i < 20; i++) {
    const g = PS.generate(words, 6, x => PS.check(x, ctx).ok); assert.strictEqual(g.split("-").length, 6); assert.ok(PS.check(g, ctx).ok, g);
  }
  // a phrase that hides a known name across two words is refused, so the generator draws again (as the page asks it to)
  assert.strictEqual(code("cricket-erode-describe-camera-license-owner"), "name");
  let draws = 0; const g2 = PS.generate(words, 6, x => ++draws > 2 && PS.check(x, ctx).ok);
  assert.ok(draws >= 3 && PS.check(g2, ctx).ok, "drawn again until accepted");
  assert.throws(() => PS.generate(words, 6, () => false), /no generated phrase was accepted/);
  assert.strictEqual(PS.generate(words, 3).split("-").length, 5, "never fewer than five words");
  // an existing passphrase of 8 characters (made before this version) still unlocks and syncs
  const salt = TS.newSalt(); const key = await TS.deriveKey("short8ch", salt, 310000);
  const env = JSON.stringify(await TS.encryptText(snap("o", "kept"), key, salt, 310000, { deviceId: "o", ctr: 1 }));
  const r = ring(); assert.strictEqual(JSON.parse(await open(r, env, "short8ch")).tasks.t1.title, "kept");
});

test("LCR-08 complete rotation: B follows the newest generation, writes only the new salt; Forget old keys", async () => {
  const A = ring(); await A.unlock(PASS);
  const e0 = await A.encode(snap("devA", "v0"), { deviceId: "devA" }); A.committed();
  const S1 = A.salt; assert.strictEqual(A.gen, 0); assert.deepStrictEqual(A.kdf, K.DEFAULT);
  const B = ring(); await open(B, e0, PASS); const eb = await B.encode(snap("devB", "b0"), { deviceId: "devB" }); B.committed();
  assert.strictEqual(JSON.parse(eb).salt, S1); await A.decode(eb);
  // A changes the passphrase (SyncEnc.rotate → Keyring.rotateWith): generation 1, S1 retired
  const S2 = await A.rotateWith(NEWPASS);
  assert.ok(A.getKey(S1) && A.getKey(S2) && A.getKey(S1) !== A.getKey(S2), "the older key is found by its salt alone, as large files name it"); assert.strictEqual(A.getKey(S1.slice(0, 8)), null, "not by a part of it");
  assert.notStrictEqual(S2, S1); assert.strictEqual(A.gen, 1); assert.strictEqual(A.sw.length, 0, "rotate: the caller re-registers");
  const e1 = JSON.parse(await A.encode(snap("devA", "v1"), { deviceId: "devA" }));
  assert.strictEqual(e1.salt, S2);
  // B was offline; it has S1 only → asked for the passphrase, given the new one, follows
  await rejects(B.decode(JSON.stringify(e1)), "needs_passphrase");
  await open(B, JSON.stringify(e1), NEWPASS);
  assert.strictEqual(B.salt, S2); assert.strictEqual(B.gen, 1); assert.strictEqual(B.sw.length, 1); assert.strictEqual(B.sw[0].via, "follow");
  assert.ok(B.state().retired.includes(S1));
  const e2 = JSON.parse(await B.encode(snap("devB", "b1"), { deviceId: "devB" })); assert.strictEqual(e2.salt, S2);
  const b2 = await B.sealBatch("{}", { node: "nb", vector: {} }); assert.strictEqual(b2.salt, S2);
  // Forget old keys: S1 data no longer opens and says why
  assert.strictEqual(B.oldKeys().count, 1); assert.strictEqual(B.forgetOld(), 1); assert.strictEqual(B.oldKeys().count, 0);
  const g = await rejects(B.decode(e0), "bad_file"); assert.strictEqual(g.old, true);
  assert.ok(B.hasKey(S2) && !B.hasKey(S1 + "#argon2id:65536:3:1"));
  // the state a device saves carries the generation, settings and retired salts (SyncEnc persists it)
  const st = B.state(); assert.strictEqual(st.gen, 1); assert.deepStrictEqual(st.kdf, K.DEFAULT); assert.deepStrictEqual(st.retired, [S1]);
});

test("LCR-09 replayed older generations and old-key holders' claims never move the write key", async () => {
  const A = ring(); await A.unlock(PASS);
  const e0 = await A.encode(snap("devA", "v0"), { deviceId: "devA" }); A.committed(); const S1 = A.salt;
  const B = ring(); await open(B, e0, PASS); await B.encode(snap("devB"), { deviceId: "devB" }); B.committed();
  const S2 = await A.rotateWith(NEWPASS); const e1 = await A.encode(snap("devA", "v1"), { deviceId: "devA" });
  await open(B, e1, NEWPASS); assert.strictEqual(B.salt, S2);
  // 1. the server replays A's generation-0 snapshot: refused as a rollback, the write key stays
  await rejects(B.decode(e0), "rollback");
  assert.strictEqual(B.salt, S2); assert.strictEqual(B.gen, 1);
  // 2. someone holding only the old passphrase (old key S1) seals a snapshot claiming generation 99 and retiring S2
  const k1 = await TS.deriveKey(PASS, S1, K.DEFAULT);
  const evil = await TS.encryptText(snap("evil", "x"), k1, S1, K.DEFAULT, { deviceId: "evil", ctr: Date.now() + 1, gen: 99, retired: [S2] });
  await B.decode(JSON.stringify(evil)); // it opens (old key, read-only) but changes nothing
  assert.strictEqual(B.salt, S2); assert.strictEqual(B.gen, 1); assert.ok(!(B.state().retired || []).includes(S2));
  // 3. a fresh salt under the old passphrase claiming generation 99: no key for it here (the old passphrase is not derived again)
  const S3 = TS.newSalt(); const k3 = await TS.deriveKey(PASS, S3, K.DEFAULT);
  const evil3 = await TS.encryptText(snap("evil"), k3, S3, K.DEFAULT, { deviceId: "evil3", ctr: Date.now() + 2, gen: 99 });
  await rejects(B.decode(JSON.stringify(evil3)), "needs_passphrase");
  await B.unlock(NEWPASS, [S3 + "#argon2id:65536:3:1"]); await rejects(B.decode(JSON.stringify(evil3)), "bad_passphrase");
  assert.strictEqual(B.salt, S2);
  // 4. A's own retired list is honoured from the current salt, and A writing again keeps S2
  const w = JSON.parse(await B.encode(snap("devB"), { deviceId: "devB" })); assert.strictEqual(w.salt, S2);
  // 5. an equal generation under another salt: the tie goes to the greater salt string on every device (they converge)
  const Sx = TS.newSalt(); const kx = await TS.deriveKey(NEWPASS, Sx, K.DEFAULT);
  const tie = await TS.encryptText(snap("devC"), kx, Sx, K.DEFAULT, { deviceId: "devC", ctr: Date.now() + 3, gen: 1 });
  await open(B, JSON.stringify(tie), NEWPASS);
  assert.strictEqual(B.salt, Sx > S2 ? Sx : S2);
});

(async () => {
  let pass = 0, fail = 0;
  for (const [name, fn] of tests) {
    const t0 = Date.now();
    try { await fn(); pass++; console.log(`  ok   ${name} (${Date.now() - t0} ms)`); }
    catch (e) { fail++; console.log(`  FAIL ${name}\n       ${e && e.stack ? e.stack : JSON.stringify(e)}`); }
  }
  console.log(`\nkey-derivation.test.js: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
