"use strict";
/* node test/render-safety.test.js — wave 11 security pass, Node unit tests (W11X-Uxx):
   E2E sync integrity (red team CRY-01 plaintext injection through a server and through a files provider, rollback /
   replay, v1 compatibility, the one-time migration), header binding and KDF validation (CRY-04), download size caps
   (CRY-03: sync texts, the HTTP client, WebDAV reads; U09: the client's time limit covers the answer), ZIP-bomb and entry caps (js/io/zip.js). The CRY tests are the red
   team's PoCs turned into assertions: they fail on 41aa02e and pass now. */
const { timeLimit } = require("./wait-lib.js"); // TST-14
const assert = require("node:assert");
const S = require("../js/sync/sync.js");
const Http = require("../js/sync/trellis-sync-http.js");
const Zip = require("../js/io/zip.js");
const zlib = require("node:zlib");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const empty = () => ({ projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
const snap = (deviceId, tasks, extra = {}) => Object.assign({ format: "trellis-sync", version: 1, deviceId, deviceName: deviceId, savedAt: Date.now() }, empty(), { tasks }, extra);
const unlocked = async (pass = "correct horse battery staple", salts = []) => { const r = S.Keyring({ on: true }); await r.unlock(pass, salts); return r; };

test("W11X-U01 CRY-01 server: a plaintext snapshot served to an encrypted client is refused: nothing is merged, a warning is raised, the sealed copy replaces it", async () => {
  const ring = await unlocked();
  let pushed = null;
  const evil = { async pull() { return { snapshot: snap("attacker", { evil: { id: "evil", title: "Pay attacker", updatedAt: Date.now() + 1e9 } }, { tombstones: { real1: Date.now() + 1e9 } }), etag: 'W/"1"' }; }, async push(b) { pushed = b; return {}; } };
  const local = snap("victim", { real1: { id: "real1", title: "My private task", updatedAt: 1000 } });
  let warned = null; S.setWarningHook(w => { warned = w; });
  const r = await S.runServerSync({ client: evil, local, now: Date.now(), codec: ring });
  S.setWarningHook(null);
  assert.ok(!r.merged.tasks.evil && r.merged.tasks.real1, "nothing of the plain copy is merged");
  assert.ok(warned && warned.server && warned.files[0].code === "plaintext_rejected", "a visible warning is raised");
  assert.strictEqual(pushed.format, "trellis-sync-enc", "only a sealed copy was uploaded");
  const pt = JSON.parse(await S.decryptEnvelope(pushed, ring.getKey(ring.salt)));
  assert.ok(!pt.tasks.evil && pt.tasks.real1 && !pt.tombstones.real1, "the sealed copy holds only the victim's data");
});

test("W11X-U02 CRY-01 files provider: a plaintext file in an encrypted folder is skipped, reported, and never reaches the encrypted copy", async () => {
  const ring = await unlocked("my sync passphrase");
  const files = new Map();
  files.set("evil", { id: "evil", name: "trellis-sync-attacker.json", trashed: false, modifiedTime: new Date().toISOString(), text: JSON.stringify(snap("attacker", { ev: { id: "ev", title: "EXFIL", updatedAt: Date.now() + 1e9 } })) });
  const tr = S.MemoryTransport({ files });
  let warned = null; S.setWarningHook(w => { warned = w; });
  const r = await S.runFileSync({ transport: tr, local: snap("victim", { mine: { id: "mine", title: "secret", updatedAt: 10 } }), deviceId: "victim", now: Date.now(), codec: ring });
  S.setWarningHook(null);
  assert.ok(!r.merged.tasks.ev, "the injected task is not merged");
  assert.deepStrictEqual(r.rejected.map(x => x.code), ["plaintext_rejected"]);
  assert.ok(warned && warned.files.length === 1, "a visible warning is raised");
  const own = [...files.values()].find(f => f.name === "trellis-sync-victim.json" && !f.trashed);
  const pt = JSON.parse(await S.decryptEnvelope(JSON.parse(own.text), ring.getKey(ring.salt)));
  assert.ok(!pt.tasks.ev && pt.tasks.mine, "the encrypted file holds only the victim's data");
});

test("W11X-U03 migration: the sync right after turning encryption on uploads this device's data sealed and never reads the plain server copy", async () => {
  let stored = snap("old", { s1: { id: "s1", title: "from before", updatedAt: 5 } }); let n = 0;
  const client = { async pull() { return { snapshot: JSON.parse(JSON.stringify(stored)), etag: `"${n}"` }; }, async push(b) { stored = b; n++; return {}; } };
  const states = []; const ring = S.Keyring({ on: true, migrate: true, onState: s => states.push(s) }); await ring.unlock("migrating passphrase");
  let warned = null; S.setWarningHook(w => { warned = w; });
  const r = await S.runServerSync({ client, local: snap("A", { a1: { id: "a1", title: "mine", updatedAt: 6 } }), now: Date.now(), codec: ring });
  assert.ok(!r.merged.tasks.s1 && r.merged.tasks.a1, "only this device's own data is migrated (CRY-R2-01)"); assert.strictEqual(stored.format, "trellis-sync-enc");
  assert.strictEqual(warned, null, "a plain copy is expected on the migrating sync: no warning");
  assert.strictEqual(ring.state().migrate, false, "the migration ended with the encrypted write"); assert.ok(states.length, "state changes are reported for saving");
  stored = snap("attacker", { x: { id: "x", title: "injected", updatedAt: Date.now() } });
  const r2 = await S.runServerSync({ client, local: r.merged, now: Date.now(), codec: ring });
  S.setWarningHook(null);
  assert.ok(!r2.merged.tasks.x && warned && warned.server, "later plain copies are never merged and are warned about");
});

test("W11X-U04 rollback / replay: an older envelope from the same writer is refused; v1 after v2 is refused; equal is fine", async () => {
  const A = await unlocked("shared passphrase 9");
  const old = await A.encode(JSON.stringify(snap("A", { t: { id: "t", title: "v1", updatedAt: 1 } })), { deviceId: "A", savedAt: 1 });
  const cur = await A.encode(JSON.stringify(snap("A", { t: { id: "t", title: "v2", updatedAt: 2 } })), { deviceId: "A", savedAt: 2 });
  const B = await unlocked("shared passphrase 9", [A.salt]);
  assert.match(await B.decode(cur), /"v2"/);
  assert.match(await B.decode(cur), /"v2"/, "the same copy read again is fine");
  await assert.rejects(B.decode(old), e => e.code === "rollback" && e.device === "A");
  // a genuine but old v1 envelope (no counter) served after v2 was seen
  const key = A.getKey(A.salt);
  const iv = new Uint8Array(12); globalThis.crypto.getRandomValues(iv);
  const ct = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(snap("A", {}))));
  const v1 = JSON.stringify({ format: "trellis-sync-enc", v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: A.salt, iv: Buffer.from(iv).toString("base64"), data: Buffer.from(ct).toString("base64") });
  await assert.rejects(B.decode(v1), e => e.code === "rollback");
  const fresh = await unlocked("shared passphrase 9", [A.salt]);
  assert.match(await fresh.decode(v1), /trellis-sync/, "v1 envelopes still open on a device that never saw v2 (backward compatible)");
  // server variant: the server serves the older blob again → visible error, nothing written
  let stored = JSON.parse(cur); const client = { async pull() { return { snapshot: JSON.parse(old), etag: '"o"' }; }, async push(b) { stored = b; } };
  await assert.rejects(S.runServerSync({ client, local: snap("B", {}), now: Date.now(), codec: B }), e => e.code === "rollback");
  assert.deepStrictEqual(stored, JSON.parse(cur));
});

test("W11X-U05 CRY-04: the header is authenticated (salt / iv / kdf / v changes fail), iterations are validated, meta stays inside", async () => {
  const A = await unlocked("header passphrase 1");
  const env = JSON.parse(await A.encode(JSON.stringify(snap("devA", {})), { deviceId: "devA", savedAt: 5 }));
  assert.strictEqual(env.v, 2); assert.ok(!JSON.stringify(env).includes("devA"), "the device id is not visible to the server");
  const B = await unlocked("header passphrase 1", [A.salt]);
  const tamper = async (patch, code) => { const e = Object.assign(JSON.parse(JSON.stringify(env)), patch); await assert.rejects(B.decode(JSON.stringify(e)), x => x.code === code, JSON.stringify(patch)); };
  await tamper({ kdf: Object.assign({}, env.kdf, { name: "PBKDF2", hash: "SHA-512" }) }, "bad_file");
  await tamper({ kdf: Object.assign({}, env.kdf, { iterations: 2 ** 31 + 5 }) }, "bad_file");
  await tamper({ kdf: Object.assign({}, env.kdf, { iterations: 1000 }) }, "bad_file");
  await tamper({ kdf: Object.assign({}, env.kdf, { iterations: 400000 }) }, "needs_passphrase"); // another iteration count needs its own key …
  const it2 = await unlocked("header passphrase 1", [A.salt + "#400000"]);
  await assert.rejects(it2.decode(JSON.stringify(Object.assign({}, env, { kdf: Object.assign({}, env.kdf, { iterations: 400000 }) }))), x => x.code === "bad_passphrase", "… and a changed count then fails authentication");
  await tamper({ v: 1 }, "bad_passphrase"); // downgrade: the v1 path has no associated data, so the tag fails
  const iv2 = Buffer.from(env.iv, "base64"); iv2[0] ^= 1; await tamper({ iv: iv2.toString("base64") }, "bad_passphrase");
  await assert.rejects(S.deriveKey("x", A.salt, 2 ** 32 + 7), e => e.code === "bad_file", "no silent clamp of huge iteration counts");
  assert.match(await B.decode(JSON.stringify(env)), /devA/);
});

test("W11X-U06 CRY-03: oversized sync data is refused before parsing (sync text, HTTP client, WebDAV read)", async () => {
  const keep = S.maxSyncBytes(); S.setMaxBytes(1024 * 1024);
  try {
    const big = JSON.stringify(snap("x", { t: { id: "t", title: "x".repeat(1024 * 1024 + 10), updatedAt: 1 } }));
    assert.throws(() => S.parseSnapshot(big), e => e.code === "too_large");
    await assert.rejects(S.PLAIN.decode(big), e => e.code === "too_large");
    const ring = await unlocked(); await assert.rejects(ring.decode(big), e => e.code === "too_large");
    const many = {}; for (let i = 0; i < 200001; i++) many["t" + i] = 1; // record-count cap (objects not yet stringified)
    assert.throws(() => S.parseSnapshot({ format: "trellis-sync", version: 1, tasks: many }), e => e.code === "too_large");
    // file sync skips an oversized file instead of crashing
    const files = new Map(); files.set("b", { id: "b", name: "trellis-sync-big.json", trashed: false, modifiedTime: "", text: big });
    const r = await S.runFileSync({ transport: S.MemoryTransport({ files }), local: snap("me", {}), deviceId: "me", now: Date.now(), codec: S.PLAIN });
    assert.deepStrictEqual(r.skipped, ["trellis-sync-big.json"]);
    // readCapped: declared Content-Length, then streamed bytes
    const resp = (body, len) => new Response(body, { headers: len != null ? { "content-length": String(len) } : {} });
    await assert.rejects(S.readCapped(resp("x", 5 * 1024 * 1024)), e => e.code === "too_large");
    await assert.rejects(S.readCapped(resp("y".repeat(1024 * 1024 + 1))), e => e.code === "too_large");
    assert.strictEqual(await S.readCapped(resp("ok")), "ok");
  } finally { S.setMaxBytes(keep); }
  // the self-hosted HTTP client: maxBytes (default 50 MB)
  const fetchBig = async () => new Response("z".repeat(2048), { status: 200, headers: { "content-type": "application/json" } });
  const p = Http.createSelfHostedProvider({ baseUrl: "https://sync.test", token: "t", fetch: fetchBig, maxBytes: 1024 });
  await assert.rejects(p.pull(), e => e.status === 413 && e.body.code === "too_large");
  const lying = async () => new Response("{}", { status: 200, headers: { "content-length": String(60 * 1024 * 1024) } });
  await assert.rejects(Http.createSelfHostedProvider({ baseUrl: "https://s.test", token: "t", fetch: lying }).pull(), e => e.status === 413, "a declared 60 MB answer is refused by the default cap");
});

test("W11X-U09 the HTTP client's time limit covers reading the answer: one that stalls halfway fails instead of hanging", async () => {
  // headers and half a body, then nothing: the timer used to stop once the headers came, so the read (and every space sync
  // queued behind it) waited for ever
  const stall = async (url, init) => new Response(new ReadableStream({ start(c) {
    c.enqueue(new TextEncoder().encode('{"snapshot": {"format": "trellis-sync", "tasks": {'));
    init.signal.addEventListener("abort", () => c.error(new Error("aborted")));
  } }), { status: 200, headers: { "content-type": "application/json" } });
  const p = Http.createSelfHostedProvider({ baseUrl: "https://sync.test", token: "t", fetch: stall, timeoutMs: 200 });
  const t0 = Date.now();
  const r = await Promise.race([p.pull().then(() => "answered", e => "failed " + e.status), new Promise(res => setTimeout(() => res("still waiting"), 3000))]);
  assert.strictEqual(r, "failed 0", "the stalled answer fails as unreachable within the time limit (" + (Date.now() - t0) + " ms)");
});

test("W11X-U07 ZIP bombs and entry floods are capped (js/io/zip.js read options; plug-in installs use tight ones)", async () => {
  const bombData = zlib.deflateRawSync(Buffer.alloc(8 * 1024 * 1024)); // 8 MB of zeros → a few kB
  const entry = (name, data, method, size) => ({ name, data, method, size });
  const build = list => { // minimal ZIP writer with chosen methods and declared sizes
    const parts = [], cd = []; let off = 0;
    for (const e of list) {
      const nm = Buffer.from(e.name); const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(e.method, 8); h.writeUInt32LE(e.data.length, 18); h.writeUInt32LE(e.size, 22); h.writeUInt16LE(nm.length, 26);
      parts.push(h, nm, e.data);
      const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 6); c.writeUInt16LE(e.method, 10); c.writeUInt32LE(e.data.length, 20); c.writeUInt32LE(e.size, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
      cd.push(c, nm); off += 30 + nm.length + e.data.length;
    }
    const cdb = Buffer.concat(cd); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length, 8); end.writeUInt16LE(list.length, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(off, 16);
    return new Uint8Array(Buffer.concat([...parts, cdb, end]));
  };
  const honest = build([entry("a.txt", bombData, 8, 8 * 1024 * 1024)]);
  await assert.rejects(Zip.read(honest, { maxTotal: 1024 * 1024 }), e => e.code === "zip_limit", "declared size over the cap");
  const liar = build([entry("a.txt", bombData, 8, 10)]); // directory claims 10 bytes
  await assert.rejects(Zip.read(liar, { maxTotal: 1024 * 1024 }), e => e.code === "zip_limit", "inflation is capped even when the directory lies");
  assert.throws(() => Zip.inflateRaw(bombData, 1024), e => e.code === "zip_limit", "the pure-JS inflater too");
  const flood = build(Array.from({ length: 300 }, (_, i) => entry(`f${i}.txt`, Buffer.from("x"), 0, 1)));
  await assert.rejects(Zip.read(flood, { maxEntries: 200 }), e => e.code === "zip_limit");
  assert.strictEqual((await Zip.read(flood)).length, 300, "default caps leave normal archives alone");
  assert.ok(Zip.LIMITS.maxEntries >= 10000 && Zip.LIMITS.maxTotal >= 64 * 1024 * 1024);
  // NAT-02 (nat/poc/zip_bomb.js): the client defaults fit a tab — a ~150 KB archive declaring 150 MB, or a 1000:1 entry
  // under the size caps, is refused by the DEFAULT limits, fast and without allocating the output
  assert.ok(Zip.LIMITS.maxTotal <= 256 * 1024 * 1024 && Zip.LIMITS.maxEntry <= 128 * 1024 * 1024 && Zip.LIMITS.maxRatio > 0 && Zip.LIMITS.maxRatio <= 1000, JSON.stringify(Zip.LIMITS));
  const big = zlib.deflateRawSync(Buffer.alloc(150 * 1024 * 1024)); // 150 MB of zeros → ~150 KB
  const t0 = Date.now();
  await assert.rejects(Zip.read(build([entry("big.csv", big, 8, 150 * 1024 * 1024)])), e => e.code === "zip_limit", "150 MB declared: over the per-file default");
  await assert.rejects(Zip.read(build([entry("big.csv", big, 8, 1000)])), e => e.code === "zip_limit", "150 MB behind a lying directory: the ratio cap stops inflation early");
  assert.ok(Date.now() - t0 < timeLimit(3000), "refused quickly: " + (Date.now() - t0) + " ms");
  await assert.rejects(Zip.read(honest), e => e.code === "zip_limit" && /tightly/.test(e.message), "8 MB from 8 KB (1000:1) is a bomb even under the size caps");
  const ok = zlib.deflateRawSync(Buffer.from(Array.from({ length: 40000 }, (_, i) => `row ${i},${(i * 7919) % 1000},Groceries`).join("\n")));
  const okLen = zlib.inflateRawSync(ok).length;
  assert.strictEqual((await Zip.read(build([entry("t.csv", ok, 8, okLen)])))[0].data.length, okLen, "an ordinary export still reads");
  const tiny = zlib.deflateRawSync(Buffer.alloc(512 * 1024)); // small files may compress far better than the ratio
  assert.strictEqual((await Zip.read(build([entry("blank.txt", tiny, 8, 512 * 1024)])))[0].data.length, 512 * 1024);
});

test("W11X-U08 a device asked for the new passphrase after a key rotation keeps the working key of its own salt (k-data)", async () => {
  const OLD = "the first passphrase 2026", NEW = "the rotated passphrase 2026";
  const c = await unlocked(OLD), d = S.Keyring({ on: true, salt: c.salt }); await d.unlock(OLD); // two devices on one salt
  const oldSalt = c.salt, oldKey = d.getKey(oldSalt);
  const newSalt = S.newSalt(); c.setKey(newSalt, await S.deriveKey(NEW, newSalt, S.ENC_ITER)); c.configure({ salt: newSalt }); // C rotates
  await d.unlock(NEW, [newSalt]); // D meets the new salt and is given the new passphrase
  assert.strictEqual(d.getKey(oldSalt), oldKey, "the key of D's own salt is the one it had");
  assert.ok(d.hasKey(newSalt), "the new salt's key is derived");
  const sealed = await d.encode(JSON.stringify(snap("d", { t: { id: "t", title: "from D", updatedAt: 5 } })), { deviceId: "d" });
  assert.strictEqual(JSON.parse(sealed).salt, oldSalt, "D still writes under its own salt");
  assert.strictEqual(JSON.parse(await c.decode(sealed)).tasks.t.title, "from D", "and C opens it (it failed with bad_passphrase)");
  const e = S.Keyring({ on: true, salt: oldSalt }); await e.unlock("a wrong passphrase 2026"); // a locked device: derived as before
  assert.notStrictEqual(e.getKey(oldSalt), null);
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok   " + name); }
    catch (e) { failed++; console.log("  FAIL " + name + "\n", e); }
  }
  console.log(`\nrender-safety.test.js: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
