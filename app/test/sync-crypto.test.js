"use strict";
/* node test/sync-crypto.test.js — end-to-end sync encryption: envelope format, wrong passphrase, encrypted file sync,
   salt adoption between devices, and client-side merge against a server that stores ciphertext opaquely. */
const assert = require("node:assert");
const S = require("../js/sync/sync.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const T0 = Date.UTC(2026, 10, 15, 10, 0);
const task = (id, title, updatedAt, extra = {}) => Object.assign({ id, title, updatedAt, createdAt: 1, deletedAt: null }, extra);
const snap = (deviceId, tasks) => S.buildSnapshotFrom({ tasks, projects: {}, settings: {} }, { deviceId, deviceName: deviceId }, T0).snapshot;

test("envelope: PBKDF2-SHA256 >= 310k, AES-GCM, random salt and iv; round trip", async () => {
  const salt = S.newSalt();
  const key = await S.deriveKey("correct horse battery", salt);
  const e1 = await S.encryptText("hello tasks", key, salt);
  const e2 = await S.encryptText("hello tasks", key, salt);
  assert.strictEqual(e1.format, "trellis-sync-enc"); assert.strictEqual(e1.v, 2); // v2 since wave 11: header bound as AEAD data, meta + counter inside
  assert.deepStrictEqual(e1.kdf, { name: "PBKDF2", hash: "SHA-256", iterations: 310000 });
  assert.ok(e1.iterations === undefined && e1.salt === salt && e1.iv && e1.data);
  assert.notStrictEqual(e1.iv, e2.iv); assert.notStrictEqual(e1.data, e2.data);
  assert.ok(!JSON.stringify(e1).includes("hello"));
  assert.strictEqual(await S.decryptEnvelope(e1, key), "hello tasks");
  assert.notStrictEqual(S.newSalt(), S.newSalt());
});

test("wrong passphrase → bad_passphrase; missing key → needs_passphrase with the salt", async () => {
  const salt = S.newSalt();
  const env = await S.encryptText("secret", await S.deriveKey("right passphrase", salt), salt);
  await assert.rejects(S.decryptEnvelope(env, await S.deriveKey("wrong passphrase", salt)), e => e.code === "bad_passphrase");
  const ring = S.Keyring({ on: true, salt });
  await assert.rejects(ring.decode(JSON.stringify(env)), e => e.code === "needs_passphrase" && e.salts[0] === salt);
  await assert.rejects(ring.encode("x"), e => e.code === "needs_passphrase");
  await assert.rejects(S.PLAIN.decode(JSON.stringify(env)), e => e.code === "needs_passphrase" && e.encryptedOff);
  // wave 11 (red team CRY-01): with encryption on, plain data is refused; round 2 (CRY-R2-01): also on the migrating sync
  await assert.rejects(ring.decode('{"format":"trellis-sync"}'), e => e.code === "plaintext_rejected");
  const mig = S.Keyring({ on: true, salt, migrate: true });
  await assert.rejects(mig.decode('{"format":"trellis-sync"}'), e => e.code === "plaintext_rejected" && e.migrating === true, "plain server data is never read, not even right after turning encryption on");
});

test("two devices sync through an encrypted folder; the files hold only ciphertext", async () => {
  const tr = S.MemoryTransport();
  const A = S.Keyring({ on: true }); await A.unlock("shared passphrase 1");
  const r1 = await S.runFileSync({ transport: tr, local: snap("A", { t1: task("t1", "Buy milk", 100) }), deviceId: "A", now: T0, codec: A });
  assert.ok(r1.fileId);
  const files = await tr.list();
  for (const f of files) { const txt = await tr.read(f.id); assert.ok(!txt.includes("Buy milk")); assert.strictEqual(JSON.parse(txt).format, "trellis-sync-enc"); }
  // Device B turns encryption on without knowing A's salt: the first sync asks for keys for A's salt, B adopts it.
  const B = S.Keyring({ on: true }); await B.unlock("shared passphrase 1");
  const local = snap("B", { t2: task("t2", "Call Ana", 100) });
  let err = null; try { await S.runFileSync({ transport: tr, local, deviceId: "B", now: T0 + 1, codec: B }); } catch (e) { err = e; }
  assert.strictEqual(err && err.code, "needs_passphrase");
  assert.strictEqual((await tr.list()).length, 1, "nothing written while keys are missing");
  await B.unlock("shared passphrase 1", err.salts);
  assert.notStrictEqual(B.salt, A.salt, "a salt the sync data names is only read with until an envelope opened with it (CRY-R2-03)");
  const r2 = await S.runFileSync({ transport: tr, local, deviceId: "B", now: T0 + 2, codec: B });
  assert.strictEqual(B.salt, A.salt, "a fresh device joins the existing salt once A's envelope opened");
  assert.strictEqual(B.savedSalt, A.salt, "and saves it after the write under it succeeded");
  assert.deepStrictEqual(Object.keys(r2.merged.tasks).sort(), ["t1", "t2"]);
  const r3 = await S.runFileSync({ transport: tr, local: snap("A", { t1: task("t1", "Buy milk", 100) }), deviceId: "A", now: T0 + 3, codec: A });
  assert.deepStrictEqual(Object.keys(r3.merged.tasks).sort(), ["t1", "t2"]);
  // A wrong passphrase on a third device never writes
  const C = S.Keyring({ on: true }); await C.unlock("not the passphrase", [A.salt]);
  const before = (await tr.list()).length;
  await assert.rejects(S.runFileSync({ transport: tr, local: snap("C", {}), deviceId: "C", now: T0 + 4, codec: C }), e => e.code === "bad_passphrase");
  assert.strictEqual((await tr.list()).length, before);
  // Plain codec on an encrypted folder asks to turn encryption on
  await assert.rejects(S.runFileSync({ transport: tr, local: snap("D", {}), deviceId: "D", now: T0 + 5, codec: S.PLAIN }), e => e.code === "needs_passphrase");
});

test("writePlain: turning encryption off rewrites plain files after reading encrypted ones", async () => {
  const tr = S.MemoryTransport();
  const A = S.Keyring({ on: true }); await A.unlock("passphrase off test");
  await S.runFileSync({ transport: tr, local: snap("A", { t1: task("t1", "One", 100) }), deviceId: "A", now: T0, codec: A });
  A.configure({ writePlain: true });
  await S.runFileSync({ transport: tr, local: snap("A", { t1: task("t1", "One", 100) }), deviceId: "A", now: T0 + 1, codec: A });
  const [f] = await tr.list();
  assert.strictEqual(JSON.parse(await tr.read(f.id)).format, "trellis-sync");
});

test("server sync: client-side merge, ciphertext on the server, If-Match retry on 412", async () => {
  // A minimal stand-in for PUT/GET /v1/data with the server's encrypted rules (stores the body as-is).
  let stored = { format: "trellis-sync", version: 1, tasks: { s1: task("s1", "Server task", 50) }, projects: {}, settings: {} }; let n = 0; let race = 1;
  const etag = () => `"e${n}"`;
  const client = {
    async pull() { return { snapshot: JSON.parse(JSON.stringify(stored)), etag: etag() }; },
    async push(body, { ifMatch } = {}) {
      if (race > 0) { race--; n++; const e = new Error("changed"); e.status = 412; throw e; } // someone wrote in between
      if (ifMatch !== etag()) { const e = new Error("mismatch"); e.status = 412; throw e; }
      stored = body; n++; return { ok: true };
    },
  };
  const ring = S.Keyring({ on: true, migrate: true }); await ring.unlock("server passphrase"); // just turned on: the plain server copy is replaced, never read (CRY-R2-01)
  const r = await S.runServerSync({ client, local: snap("A", { t1: task("t1", "Local", 100) }), now: T0, codec: ring });
  assert.deepStrictEqual(Object.keys(r.merged.tasks).sort(), ["t1"]);
  assert.strictEqual(stored.format, "trellis-sync-enc");
  assert.ok(!JSON.stringify(stored).includes("Server task"));
  // Second device reads the envelope back and merges
  const ring2 = S.Keyring({ on: true }); await ring2.unlock("server passphrase", [stored.salt]);
  const r2 = await S.runServerSync({ client, local: snap("B", { t2: task("t2", "Other", 100) }), now: T0 + 1, codec: ring2 });
  assert.deepStrictEqual(Object.keys(r2.merged.tasks).sort(), ["t1", "t2"]);
  // Wrong passphrase: rejected, nothing stored
  const bad = S.Keyring({ on: true }); await bad.unlock("nope nope nope", [stored.salt]);
  const keep = JSON.stringify(stored);
  await assert.rejects(S.runServerSync({ client, local: snap("C", {}), now: T0 + 2, codec: bad }), e => e.code === "bad_passphrase");
  assert.strictEqual(JSON.stringify(stored), keep);
});

test("exported keys can be imported (Remember on this device)", async () => {
  const salt = S.newSalt(); const key = await S.deriveKey("remember me please", salt);
  const raw = await S.exportKey(key); const back = await S.importKey(raw);
  const env = await S.encryptText("x", key, salt);
  assert.strictEqual(await S.decryptEnvelope(env, back), "x");
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok  ", name); }
    catch (e) { failed++; console.log("  FAIL", name, "\n", e && e.stack || e); }
  }
  console.log(`\nsync-crypto: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
