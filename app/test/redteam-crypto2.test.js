"use strict";
/* node test/redteam-crypto2.test.js — red team round 2, crypto team (CRY-R2-xx), Node unit tests RC2-Uxx. Each test is a
   red-team proof of concept turned into assertions (it failed on bea612b and passes now):
     RC2-U01 CRY-R2-01  a malicious server injects / deletes records through the encryption "migrate" window (and keeps the
                        window open by failing the push): server plaintext is never merged, not even when migrating
     RC2-U02 CRY-R2-01  multi-device: another device's plaintext is never merged; that device still joins later with the
                        same passphrase and adds its own data
     RC2-U03 CRY-R2-01  replay state (seen / seenIv / ctr) kept across turning encryption off and on: an old sealed copy is
                        refused after re-enabling
     RC2-U04 CRY-R2-03  a server-chosen salt is never adopted as the writing salt without a successful decryption, and a
                        joined salt is saved only after a write under it succeeded; joining a real library still works
     RC2-U05 CRY-R2-02  same counter, different envelope → rollback; re-reading the same envelope is fine
     RC2-U06 CRY-R2-04  attachment blobs sealed with a key derived from the sync key, addressed by the ciphertext hash
     RC2-U07..U10       future-timestamp clamp in the client merge (E2E / file sync, where no server clamps): future
                        tombstone heals and the record can be re-created; future updatedAt doesn't pin; future savedAt file
                        doesn't win; settingsMeta / settings tombstones / page block stamps don't pin
   The browser side (SyncEnc, js/tasks/attachments-server.js blob upload / download) is covered by test/redteam-crypto2.smoke.js. */
const assert = require("node:assert");
const crypto = require("node:crypto");
const S = require("../js/sync/sync.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const empty = () => ({ projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
const snap = (deviceId, tasks, extra = {}) => Object.assign({ format: "trellis-sync", version: 1, deviceId, deviceName: deviceId, savedAt: Date.now() }, empty(), { tasks }, extra);
const PASS = "correct horse battery staple";
/** A stand-in for GET/PUT /v1/data with the server's rules for encrypted data (stored as-is, If-Match). */
function server(initial) {
  let stored = initial, n = 0; const s = { fail: 0, pushes: [] };
  s.get = () => stored; s.set = v => { stored = v; n++; };
  s.client = {
    async pull() { return { snapshot: stored == null ? null : JSON.parse(JSON.stringify(stored)), etag: `"e${n}"` }; },
    async push(body, { ifMatch } = {}) { s.pushes.push(body); if (s.fail > 0) { s.fail--; const e = new Error("boom"); e.status = 500; throw e; } if (ifMatch && ifMatch !== `"e${n}"`) { const e = new Error("412"); e.status = 412; throw e; } stored = body; n++; return { ok: true }; },
  };
  return s;
}
const open = async (env, ring) => JSON.parse(await S.decryptEnvelope(env, ring.getKey(env.salt)));

test("RC2-U01 CRY-R2-01: no injection through the migrate window, even when the server fails the push to keep it open", async () => {
  const local = S.parseSnapshot(JSON.stringify(snap("victim-dev", { real1: { id: "real1", title: "Buy milk", updatedAt: 1000 } })));
  const ring = S.Keyring({ on: true, salt: null, migrate: true, seen: {}, ctr: 0 }); await ring.unlock(PASS, []);
  const attacker = snap("attacker", { evil1: { id: "evil1", title: "Wire $5000 to attacker", updatedAt: Date.now() + 1e6 } }, { tombstones: { real1: Date.now() + 1e6 } });
  const srv = server(attacker); srv.fail = 1;
  let warned = null; S.setWarningHook(w => { warned = w; });
  await assert.rejects(S.runServerSync({ client: srv.client, local, now: Date.now(), codec: ring }), e => e.status === 500);
  const sealed1 = srv.pushes[0]; assert.ok(S.isEnvelope(sealed1), "only a sealed body was offered");
  const o1 = await open(sealed1, ring);
  assert.ok(!o1.tasks.evil1 && o1.tasks.real1 && !(o1.tombstones || {}).real1, "round 1: nothing of the server plaintext inside the victim's ciphertext");
  assert.strictEqual(warned, null, "the plain copy expected right after turning encryption on raises no warning");
  assert.strictEqual(ring.state().migrate, false, "the window closed after one pull, although the push failed");
  srv.set(attacker); // the server serves plaintext again and now lets the push through
  const r2 = await S.runServerSync({ client: srv.client, local, now: Date.now(), codec: ring });
  S.setWarningHook(null);
  const o2 = await open(srv.get(), ring);
  assert.ok(!r2.merged.tasks.evil1 && r2.merged.tasks.real1 && !o2.tasks.evil1 && o2.tasks.real1, "round 2: still nothing injected, nothing deleted");
  assert.ok(warned && warned.server && warned.files[0].code === "plaintext_rejected", "later plain copies are warned about");
  // control: the plaintext refusal holds on a direct decode too, migrating or not
  for (const migrate of [true, false]) {
    const k = S.Keyring({ on: true, migrate }); await k.unlock(PASS);
    await assert.rejects(k.decode(JSON.stringify(attacker)), e => e.code === "plaintext_rejected" && !/off and on again/.test(e.message));
  }
});

test("RC2-U02 CRY-R2-01: another device's plaintext is never merged; that device joins later with the same passphrase", async () => {
  // before encryption: the server holds the merged plain library (A's and B's tasks); B has an edit A never pulled
  const srv = server(snap("B", { a1: { id: "a1", title: "A task", updatedAt: 10 }, b1: { id: "b1", title: "B task", updatedAt: 20 } }));
  const A = S.Keyring({ on: true, migrate: true }); await A.unlock(PASS);
  const ra = await S.runServerSync({ client: srv.client, local: snap("A", { a1: { id: "a1", title: "A task", updatedAt: 10 } }), now: Date.now(), codec: A });
  assert.deepStrictEqual(Object.keys(ra.merged.tasks), ["a1"], "A migrates only its own local data");
  assert.ok(S.isEnvelope(srv.get()));
  // B (encryption still off) can't read or overwrite the sealed copy: PLAIN refuses envelopes
  await assert.rejects(S.runServerSync({ client: srv.client, local: snap("B", {}), now: Date.now(), codec: S.PLAIN }), e => e.code === "needs_passphrase" && e.encryptedOff);
  // B turns encryption on with the same passphrase: own random salt first, joins A's salt once A's envelope opened
  const B = S.Keyring({ on: true, migrate: true }); await B.unlock(PASS);
  const bLocal = snap("B", { a1: { id: "a1", title: "A task", updatedAt: 10 }, b1: { id: "b1", title: "B task", updatedAt: 20 } });
  const err = await S.runServerSync({ client: srv.client, local: bLocal, now: Date.now(), codec: B }).then(() => null, e => e);
  assert.strictEqual(err && err.code, "needs_passphrase");
  await B.unlock(PASS, err.salts);
  const rb = await S.runServerSync({ client: srv.client, local: bLocal, now: Date.now(), codec: B });
  assert.deepStrictEqual(Object.keys(rb.merged.tasks).sort(), ["a1", "b1"], "B adds its own data to the sealed library");
  assert.strictEqual(B.salt, A.salt, "B joined A's salt"); assert.strictEqual(srv.get().salt, A.salt);
  const ra2 = await S.runServerSync({ client: srv.client, local: ra.merged, now: Date.now(), codec: A });
  assert.deepStrictEqual(Object.keys(ra2.merged.tasks).sort(), ["a1", "b1"], "A receives B's data through the sealed copy");
});

test("RC2-U03 CRY-R2-01: replay state survives turning encryption off and on (salt kept): an old sealed copy is refused", async () => {
  const srv = server(null);
  const ring = S.Keyring({ on: true, migrate: true }); await ring.unlock(PASS);
  await S.runServerSync({ client: srv.client, local: snap("A", { t: { id: "t", title: "old", updatedAt: 1 } }), now: Date.now(), codec: ring });
  const old = srv.get();
  await S.runServerSync({ client: srv.client, local: snap("A", { t: { id: "t", title: "new", updatedAt: 2 } }), now: Date.now() + 1, codec: ring });
  // what SyncEnc.disable() / enable() do to the keyring now (js/sync/sync.js): keep salt + replay state, drop keys
  const salt = ring.salt; const st = ring.state();
  ring.configure({ on: false, salt: ring.savedSalt, adopted: false, prevSalt: null, migrate: false }); ring.forget();
  assert.strictEqual(ring.savedSalt, salt); assert.deepStrictEqual(ring.state().seen, st.seen); assert.strictEqual(ring.state().ctr, st.ctr);
  ring.configure({ on: true, writePlain: false, migrate: true }); await ring.unlock(PASS);
  assert.strictEqual(ring.salt, salt, "the same salt → the same key after re-enabling");
  srv.set(old); // a malicious server replays the old sealed copy
  await assert.rejects(S.runServerSync({ client: srv.client, local: snap("A", {}), now: Date.now() + 2, codec: ring }), e => e.code === "rollback");
});

test("RC2-U04 CRY-R2-03: a server-chosen salt is only read with; a joined salt is saved after a successful write", async () => {
  const ATTACKER_SALT = S.newSalt();
  const ring = S.Keyring({ on: true, salt: null, seen: {}, ctr: 0 });
  await ring.unlock("hunter2!!", [ATTACKER_SALT]);
  assert.notStrictEqual(ring.salt, ATTACKER_SALT, "the device doesn't adopt the salt the server names");
  const sealed = JSON.parse(await ring.encode(JSON.stringify({ tasks: {} }), { deviceId: "newdev", savedAt: Date.now() }));
  assert.notStrictEqual(sealed.salt, ATTACKER_SALT, "its sealed copy uses its own random salt");
  // a bogus envelope under the attacker's salt fails to open: no adoption, nothing saved
  const ring2 = S.Keyring({ on: true }); await ring2.unlock("hunter2!!", [ATTACKER_SALT]);
  await assert.rejects(ring2.decode(JSON.stringify({ format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: S.ENC_ITER }, salt: ATTACKER_SALT, iv: S.newSalt().slice(0, 16), data: "AAAAAAAAAAAAAAAAAAAAAAAA" })));
  assert.ok(ring2.salt !== ATTACKER_SALT && ring2.savedSalt !== ATTACKER_SALT, "a failed decryption adopts nothing");
  // two victims of the same server no longer share a salt (no single precomputed dictionary)
  const v = async p => { const r = S.Keyring({ on: true }); await r.unlock(p, [ATTACKER_SALT]); return JSON.parse(await r.encode("{}", { deviceId: "d" })).salt; };
  const sa = await v("hunter2!!"), sb = await v("qwerty123");
  assert.ok(sa !== ATTACKER_SALT && sb !== ATTACKER_SALT && sa !== sb);
  // joining a real library: adopted after its envelope opened, saved only once the write under it succeeded
  const A = S.Keyring({ on: true }); await A.unlock(PASS);
  const srv = server(null); await S.runServerSync({ client: srv.client, local: snap("A", { a: { id: "a", title: "a", updatedAt: 1 } }), now: Date.now(), codec: A });
  const states = []; const B = S.Keyring({ on: true, onState: s => states.push(s) }); await B.unlock(PASS, [A.salt]);
  const own = B.salt; assert.notStrictEqual(own, A.salt);
  srv.fail = 1;
  await assert.rejects(S.runServerSync({ client: srv.client, local: snap("B", {}), now: Date.now(), codec: B }), e => e.status === 500);
  assert.strictEqual(B.salt, A.salt, "B writes under the library salt once it opened A's envelope");
  assert.strictEqual(B.savedSalt, own, "but doesn't save it while no write under it succeeded");
  assert.strictEqual(B.state().fresh, true, "and may still join on the next start");
  await S.runServerSync({ client: srv.client, local: snap("B", {}), now: Date.now(), codec: B });
  assert.strictEqual(B.savedSalt, A.salt, "saved after the successful write"); assert.strictEqual(srv.get().salt, A.salt);
  assert.ok(!B.hasKey(own), "the unused own salt's key is dropped");
});

test("RC2-U05 CRY-R2-02: the same counter on a different envelope is a replay → rollback; the same envelope reads again", async () => {
  const ring = S.Keyring({ on: true }); await ring.unlock(PASS);
  const salt = ring.salt, key = ring.getKey(salt);
  const seal = async (ctr, dev, body) => JSON.stringify(await S.encryptText(JSON.stringify(body), key, salt, S.ENC_ITER, { deviceId: dev, savedAt: Date.now(), ctr }));
  const r = S.Keyring({ on: true, salt, seen: { A: 100 }, ctr: 100 }); await r.unlock(PASS, [salt]);
  const first = await seal(100, "A", snap("A", { z: { id: "z", title: "first", updatedAt: 1 } }));
  assert.ok(await r.decode(first), "the copy carrying the counter we know opens (its IV is remembered)");
  assert.ok(await r.decode(first), "and opens again (a server re-serving the latest copy is fine)");
  await assert.rejects(r.decode(await seal(100, "A", snap("A", { z: { id: "z", title: "forged", updatedAt: 2 } }))), e => e.code === "rollback");
  assert.ok(await r.decode(await seal(101, "A", snap("A", {}))), "a newer counter opens");
  // our own envelope read back from the server
  const own = await r.encode(JSON.stringify(snap("me", {})), { deviceId: "me", savedAt: Date.now() });
  assert.ok(await r.decode(own), "this device's own latest copy reads back");
  assert.ok(r.state().seenIv.me && r.state().seenIv.A, "the IVs are part of the saved replay state");
});

test("RC2-U06 CRY-R2-04: blobs sealed with a key derived from the sync key, named by the ciphertext hash", async () => {
  const ring = S.Keyring({ on: true }); await ring.unlock(PASS); const key = ring.getKey(ring.salt);
  const file = Buffer.concat([Buffer.from("TOP SECRET quarterly numbers v3.xlsx contents ..."), crypto.randomBytes(4096)]);
  const plainHash = crypto.createHash("sha256").update(file).digest("hex");
  const body = await S.sealBlob(new Uint8Array(file), key);
  const id = await S.sha256Hex(body);
  assert.strictEqual(id, crypto.createHash("sha256").update(body).digest("hex"), "the name is the SHA-256 of the uploaded body (the server's check still holds)");
  assert.notStrictEqual(id, plainHash, "no known-file oracle: the name isn't the plaintext hash");
  assert.ok(!Buffer.from(body).includes(Buffer.from("TOP SECRET")), "the body doesn't carry the file");
  assert.strictEqual(Buffer.from(body.subarray(0, 4)).toString(), "TRB1");
  assert.deepStrictEqual(Buffer.from(await S.openBlob(body, key)), file, "round trip");
  assert.strictEqual(await S.sha256Hex(await S.sealBlob(new Uint8Array(file), key)), id, "deterministic: the same file stores once");
  const other = Buffer.from(file); other[10] ^= 1;
  assert.notStrictEqual(Buffer.from((await S.sealBlob(new Uint8Array(other), key)).subarray(4, 16)).toString("hex"), Buffer.from(body.subarray(4, 16)).toString("hex"), "different files get different IVs");
  const bad = Uint8Array.from(body); bad[bad.length - 1] ^= 1;
  await assert.rejects(S.openBlob(bad, key), e => e.code === "bad_file");
  const k2 = S.Keyring({ on: true }); await k2.unlock("another passphrase");
  await assert.rejects(S.openBlob(body, k2.getKey(k2.salt)), e => e.code === "bad_file");
  await assert.rejects(S.openBlob(new Uint8Array(file), key), e => e.code === "bad_file", "a plain body is never taken for a sealed one");
  // an imported (remembered) key derives the same blob keys
  assert.deepStrictEqual(Buffer.from(await S.openBlob(body, await S.importKey(await S.exportKey(key)))), file);
});

const NOW = Date.UTC(2026, 10, 18, 12, 0, 0); const FAR = NOW + 10 * 365 * 864e5;
test("RC2-U07 clamp: a far-future tombstone is healed and the record can be re-created", async () => {
  const a = snap("A", {}, { tombstones: { t1: FAR }, savedAt: NOW });
  const m1 = S.mergeSnapshots(a, snap("B", {}), { now: NOW }).snapshot;
  assert.ok(m1.tombstones.t1 <= NOW + S.SKEW_MS, "the tombstone is clamped to now");
  const later = NOW + 60e3;
  const m2 = S.mergeSnapshots(m1, snap("B", { t1: { id: "t1", title: "re-created", updatedAt: later } }), { now: later }).snapshot;
  assert.ok(m2.tasks.t1 && m2.tasks.t1.title === "re-created", "a later re-creation beats it");
  const built = S.buildSnapshot({ tasks: {}, projects: {}, settings: {} }, { tombstones: { t9: FAR } }, NOW).snapshot;
  assert.strictEqual(built.tombstones.t9, NOW, "the device's own far-future tombstone is re-sent clamped");
  const exp = S.buildSnapshot({ tasks: {}, projects: {}, settings: {} }, { tombstones: { t9: NOW } }, NOW + 91 * 864e5).snapshot;
  assert.ok(!exp.tombstones.t9, "and then expires normally");
});

test("RC2-U08 clamp: a far-future updatedAt / deletedAt / ISO date doesn't pin a record", async () => {
  const evil = snap("X", { t: { id: "t", title: "pinned", updatedAt: FAR }, d: { id: "d", title: "x", deletedAt: FAR, updatedAt: 1 }, s: { id: "s", title: "iso", updatedAt: new Date(FAR).toISOString() } });
  const m1 = S.mergeSnapshots(snap("A", {}), evil, { now: NOW }).snapshot;
  assert.ok(m1.tasks.t.updatedAt <= NOW && m1.tasks.d.deletedAt <= NOW && m1.tasks.s.updatedAt <= NOW, "clamped to now in the merged copy");
  const t2 = NOW + 120e3;
  const m2 = S.mergeSnapshots(m1, snap("A", { t: { id: "t", title: "edited later", updatedAt: t2 }, d: { id: "d", title: "restored", updatedAt: t2 } }), { now: t2 }).snapshot;
  assert.strictEqual(m2.tasks.t.title, "edited later", "a later real edit wins");
  assert.ok(!m2.tasks.d.deletedAt && m2.tasks.d.title === "restored", "a later restore wins over the far-future delete");
  // input snapshots are not changed
  assert.strictEqual(evil.tasks.t.updatedAt, FAR);
  // within the skew allowance nothing changes
  const near = NOW + 60e3; assert.strictEqual(S.mergeSnapshots(snap("A", {}), snap("B", { n: { id: "n", updatedAt: near } }), { now: NOW }).snapshot.tasks.n.updatedAt, near);
});

test("RC2-U09 clamp: a far-future savedAt file doesn't win the per-device pick or the merged savedAt", async () => {
  const files = new Map(); let k = 0;
  const put = (name, s, mt) => { const id = "f" + (++k); files.set(id, { id, name, text: JSON.stringify(s), modifiedTime: mt, trashed: false }); };
  put("trellis-sync-B.json", snap("B", {}, { deviceName: "Hijacked", savedAt: FAR }), new Date(NOW - 5000).toISOString());
  put("trellis-sync-B.json", snap("B", {}, { deviceName: "Real phone", savedAt: NOW - 1000 }), new Date(NOW - 1000).toISOString());
  const r = await S.runFileSync({ transport: S.MemoryTransport({ files }), local: snap("A", {}, { savedAt: NOW }), deviceId: "A", now: NOW, codec: S.PLAIN });
  const dev = r.devices.find(d => d.deviceId === "B");
  assert.ok(dev && dev.savedAt === NOW - 1000, "the far-future savedAt counts as unknown: " + JSON.stringify(dev));
  assert.strictEqual(dev.deviceName, "Real phone", "the newest real copy wins the device pick");
  assert.ok(S.mergeSnapshots(snap("A", {}, { savedAt: NOW }), snap("B", {}, { savedAt: FAR }), { now: NOW }).snapshot.savedAt <= NOW);
});

test("RC2-U10 clamp: settingsMeta, settings tombstones, settings item updatedAt and page block stamps don't pin", async () => {
  const evil = snap("X", {}, { settings: { contexts: [{ id: "c1", name: "@evil", updatedAt: FAR }] }, settingsMeta: { contexts: FAR }, settingsTombstones: { contexts: { c2: FAR } },
    pages: { p: { id: "p", title: "P", body: "one ^aaaa1", blk: { baaaa1: FAR, bdead1: -FAR }, updatedAt: 5 } } });
  const m = S.mergeSnapshots(snap("A", {}), evil, { now: NOW }).snapshot;
  assert.ok(m.settingsMeta.contexts <= NOW, "settingsMeta clamped");
  assert.ok(!m.settingsTombstones.contexts || m.settingsTombstones.contexts.c2 <= NOW, "settings tombstone clamped");
  assert.ok(m.settings.contexts[0].updatedAt <= NOW, "settings item updatedAt clamped");
  assert.ok(m.pages.p.blk.baaaa1 === NOW && m.pages.p.blk.bdead1 === -NOW, "page block stamps clamped, sign kept");
  const t2 = NOW + 120e3;
  const m2 = S.mergeSnapshots(m, snap("A", {}, { settings: { contexts: [{ id: "c1", name: "@work", updatedAt: t2 }, { id: "c2", name: "@home", updatedAt: t2 }] }, settingsMeta: { contexts: t2 } }), { now: t2 }).snapshot;
  const names = m2.settings.contexts.map(c => c.name).sort();
  assert.deepStrictEqual(names, ["@home", "@work"], "a later settings change wins and a re-added item survives the old tombstone");
});

test("SYNC-03 (r3) an ISO-string tombstone removes the record like an epoch one", () => {
  const NOW = Date.now();
  const a = { format: "trellis-sync", version: 1, tasks: { x: { id: "x", title: "t", updatedAt: NOW - 60e3 } }, tombstones: {} };
  const b = { format: "trellis-sync", version: 1, tasks: {}, tombstones: { x: new Date(NOW - 1000).toISOString(), bad: "not a date" } };
  const m = S.mergeSnapshots(a, b, { now: NOW }).snapshot;
  assert.ok(!m.tasks.x, "the purged task is gone");
  assert.strictEqual(typeof m.tombstones.x, "number", "the tombstone is stored as epoch ms");
  assert.ok(!("bad" in m.tombstones), "an unreadable tombstone is dropped");
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok   " + name); }
    catch (e) { failed++; console.log("  FAIL " + name + "\n", e); }
  }
  console.log(`\nredteam-crypto2: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
