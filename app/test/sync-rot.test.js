/* Signed key changes for the library's sync key (js/sync/sync-rot.js core, the gate in js/sync/sync.js Keyring learn();
   docs/SECURITY-MODEL.md section 5 "Signed key changes"). Node: the pure part and the keyring; the app's flow is in
   test/sync-rot.smoke.js.
     ROT-01 a record's shape: salts, generation, key, signature and signers are checked before anything is verified
     ROT-02 a change signed by a pinned device counts, and its signers become trusted
     ROT-03 a change signed by an unknown device does not count and names the signer; a changed record names nobody
     ROT-04 a record counts only for exactly its salt and generation (a sealed generation far above the signed one does not)
     ROT-05 two changes in a row: the second signer was named by the first
     ROT-06 the keyring asks the gate before it follows a higher generation: refused, it keeps its write key (the
            holder of an old passphrase can no longer move a device to a key of their own)
   Run: node app/test/sync-rot.test.js */
"use strict";
const assert = require("node:assert");
globalThis.TrellisBytes = require("../lib/bytes.js");
const ID = require("../js/spaces/identity.js");
const TS = require("../js/sync/sync.js");
const { core } = require("../js/sync/sync-rot.js");

const tests = []; const test = (n, f) => tests.push([n, f]);
const S = n => Buffer.alloc(16, n).toString("base64");
/** A device: its identity, the fingerprint SyncRot uses for it, and sign(from, to, gen, signers) → a record. */
async function device(n) {
  const id = ID.create({ store: ID.memoryStore() }), g = await id.get(), fp = await ID.fingerprint(g.signPub);
  return { fp, sign: async (from, to, gen, signers = [fp]) => { const r = { v: 1, from, to, gen, spki: g.signPub, n, signers, sig: "" }; r.sig = Buffer.from(await id.sign(core.bytes(r))).toString("base64"); return r; } };
}

test("ROT-01 a record's shape is checked first", async () => {
  const A = await device("A"), r = await A.sign(S(1), S(2), 1);
  assert.ok(core.good(r));
  for (const bad of [{ v: 2 }, { from: "x" }, { to: r.from }, { gen: 0 }, { gen: 1.5 }, { gen: 1e6 + 1 }, { spki: "short" }, { sig: "" }, { signers: "all" }, { signers: ["NOT-A-FINGERPRINT"] }, { signers: Array(17).fill(A.fp) }, { n: 5 }])
    assert.ok(!core.good(Object.assign({}, r, bad)), JSON.stringify(bad).slice(0, 40));
  assert.ok(!core.good(null) && !core.good([r]) && !core.good("r"));
});

test("ROT-02 a pinned signer's change counts and its signers become trusted", async () => {
  const A = await device("A"), B = await device("B");
  const r = await A.sign(S(1), S(2), 1, [B.fp, A.fp]);
  const w = await core.walk([r], S(2), 1, [A.fp], ID);
  assert.strictEqual(w.ok, true); assert.deepStrictEqual(w.by, { id: A.fp, n: "A" }); assert.ok(w.pins.includes(B.fp));
});

test("ROT-03 an unknown signer does not count; a changed record names nobody", async () => {
  const A = await device("A"), X = await device("Mallory");
  const r = await X.sign(S(1), S(2), 1, [X.fp]);
  const w = await core.walk([r], S(2), 1, [A.fp], ID);
  assert.strictEqual(w.ok, false); assert.deepStrictEqual(w.by, { id: X.fp, n: "Mallory" }); assert.ok(!w.pins.includes(X.fp), "seeing a key never pins it");
  // the pinned device's record with another target, name or signer list: the signature no longer verifies
  const a = await A.sign(S(1), S(2), 1);
  for (const ch of [{ to: S(3) }, { gen: 2 }, { n: "B" }, { signers: [X.fp, A.fp] }, { from: S(9) }]) {
    const f = Object.assign({}, a, ch), g = await core.walk([f], f.to, f.gen, [A.fp], ID);
    assert.strictEqual(g.ok, false, JSON.stringify(ch)); assert.strictEqual(g.by, null);
  }
  // X's valid record after A's for the same target does not undo A's, and A's after X's still counts
  assert.strictEqual((await core.walk([a, r], S(2), 1, [A.fp], ID)).ok, true);
  assert.strictEqual((await core.walk([r, a], S(2), 1, [A.fp], ID)).by.id, A.fp);
  assert.strictEqual((await core.walk([], S(2), 1, [A.fp], ID)).ok, false);
  assert.strictEqual((await core.walk(null, S(2), 1, [A.fp], ID)).ok, false);
});

test("ROT-04 a record counts only for its own salt and generation", async () => {
  const A = await device("A"), r = await A.sign(S(1), S(2), 1);
  assert.strictEqual((await core.walk([r], S(2), 1000000, [A.fp], ID)).ok, false, "a sealed generation of a million is not what A signed");
  assert.strictEqual((await core.walk([r], S(3), 1, [A.fp], ID)).ok, false);
});

test("ROT-05 two changes in a row", async () => {
  const A = await device("A"), B = await device("B"), C = await device("C");
  const r1 = await A.sign(S(1), S(2), 1, [B.fp, A.fp]), r2 = await B.sign(S(2), S(3), 2, [A.fp, B.fp]);
  assert.strictEqual((await core.walk([r1, r2], S(3), 2, [A.fp], ID)).ok, true, "B was named by A");
  assert.strictEqual((await core.walk([r2], S(3), 2, [A.fp], ID)).ok, false, "without A's record B is unknown");
  const r3 = await C.sign(S(2), S(3), 2, [C.fp]);
  assert.strictEqual((await core.walk([r1, r3], S(3), 2, [A.fp], ID)).ok, false, "C was named by nobody");
});

test("ROT-06 the keyring follows a higher generation only when the gate allows it", async () => {
  const PASS = "correct horse battery staple one", NEW = "violin harbor cactus maple ostrich lantern";
  const snap = d => JSON.stringify({ format: "trellis-sync", version: 2, deviceId: d, tasks: {}, projects: {}, pages: {}, settings: {} });
  const open = async (r, text, pass) => { try { return await r.decode(text); } catch (e) { if (!e || e.code !== "needs_passphrase") throw e; await r.unlock(pass, e.salts); return r.decode(text); } };
  const A = TS.Keyring({ on: true, auto: true }); await A.unlock(PASS);
  const e0 = await A.encode(snap("devA"), { deviceId: "devA" }); A.committed(); const S1 = A.salt;
  const asked = []; let allow = false;
  const B = TS.Keyring({ on: true, auto: true, mayFollow: (salt, gen, meta) => { asked.push([salt, gen, !!meta]); if (!allow) throw { code: "key_change", message: "check it" }; return true; } });
  await open(B, e0, PASS); assert.strictEqual(B.salt, S1); assert.strictEqual(asked.length, 0, "the same key: no question");
  const S2 = await A.rotateWith(NEW); const e1 = await A.encode(snap("devA"), { deviceId: "devA" });
  await assert.rejects(open(B, e1, NEW), e => e && e.code === "key_change");
  assert.strictEqual(B.salt, S1, "refused: B still writes under its key"); assert.strictEqual(B.gen, 0);
  assert.deepStrictEqual(asked[0], [S2, 1, true]);
  assert.strictEqual(JSON.parse(await B.encode(snap("devB"), { deviceId: "devB" })).salt, S1);
  allow = true; await B.decode(e1);
  assert.strictEqual(B.salt, S2); assert.strictEqual(B.gen, 1);
});

(async () => {
  let failed = 0;
  for (const [n, f] of tests) { try { await f(); console.log("  ok - " + n); } catch (e) { failed++; console.log("FAIL " + n + "\n" + (e && e.stack || e)); } }
  console.log(failed ? "sync-rot.test.js: " + failed + " failed" : "sync-rot.test.js: " + tests.length + " checks passed");
  process.exit(failed ? 1 : 0);
})();
