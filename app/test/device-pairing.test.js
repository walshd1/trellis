/* Devices (package j-devices; docs/SECURITY-MODEL.md "5d. Devices"): lib/device-auth.js (the credential derivation, the
 * public id, the pairing commitment, comparison code and sealed box, checked against the server's own formula in
 * server/src/devices.js), js/sync/devices.js removal() (only a 401 with code device_removed naming this device's own id
 * removes or erases anything) and the app lock's attempt back-off that approving a device reuses (lib/applock.js).
 * The browser flows are in test/device-pairing.smoke.js. Run: node app/test/device-pairing.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const DA = require("../lib/device-auth.js");
const { commitOf } = require("../../server/src/devices.js");
const C = require("../lib/applock.js");
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };

/** js/sync/devices.js in a small page stand-in with device meta w5dServer = server → TrellisDevices. */
function loadStub(server) {
  const meta = { w5dServer: server, sync: { provider: "selfhosted-web" } };
  const ctx = {
    console, setTimeout, Date, Promise, URLSearchParams,
    TrellisStorage: { meta: { get: (k, d) => (k in meta ? meta[k] : d), set: (k, v) => { meta[k] = v; }, patch: () => {} } },
    LX: (k, fb) => fb, LXP: () => (k, fb) => fb, esc: s => String(s), Layers: { add: () => () => {} }, Hooks: { on: () => {} },
    Lazy: { group: () => {}, act: () => {}, load: () => Promise.resolve() }, SETTINGS_SECTIONS: [], SETTINGS_CATEGORY_OF: {},
    location: { hash: "" }, S: { ready: true }, SafeJSON: { or: (t, d) => { try { return JSON.parse(t); } catch (e) { return d; } } }
  };
  ctx.globalThis = ctx; ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../js/sync/devices.js"), "utf8") + "\n;globalThis.TrellisDevices = TrellisDevices;", ctx);
  const T = ctx.TrellisDevices; const removal = e => { const r = T.removal(e); return r && JSON.parse(JSON.stringify(r)); }; // a plain object from the other realm
  return { D: Object.assign({}, T, { removal }), meta, ctx };
}

(async () => {
  await ok("JDV-01 credential = tdv_ + HMAC-SHA256(HKDF(sync key, zero salt, \"trellis-device-auth-v1\"), device id); a new key or id gives another", async () => {
    const raw = crypto.randomBytes(32); const guid = DA.newGuid();
    assert.match(guid, /^[A-Za-z0-9_-]{22}$/);
    const kAuth = Buffer.from(crypto.hkdfSync("sha256", raw, Buffer.alloc(32), "trellis-device-auth-v1", 32));
    const want = "tdv_" + crypto.createHmac("sha256", kAuth).update(Buffer.from(guid, "base64url")).digest("base64url");
    assert.strictEqual(await DA.credential(guid, new Uint8Array(raw)), want);
    const key = await crypto.webcrypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, true, ["encrypt"]);
    assert.strictEqual(await DA.credential(guid, key), want, "the same from the CryptoKey");
    assert.notStrictEqual(await DA.credential(guid, new Uint8Array(crypto.randomBytes(32))), want, "a rotated key gives a new credential");
    assert.notStrictEqual(await DA.credential(DA.newGuid(), new Uint8Array(raw)), want);
    assert.match(want, /^tdv_[A-Za-z0-9_-]{43}$/); assert.match(DA.randomCredential(), /^tdv_[A-Za-z0-9_-]{43}$/);
    assert.notStrictEqual(DA.randomCredential(), DA.randomCredential());
  });
  await ok("JDV-02 the public id is 16 bytes of SHA-256(\"trellis-device-id-v1|\" ‖ id): the secret id is not derivable from it", async () => {
    const guid = DA.newGuid();
    const want = crypto.createHash("sha256").update(Buffer.concat([Buffer.from("trellis-device-id-v1|"), Buffer.from(guid, "base64url")])).digest().subarray(0, 16).toString("base64url");
    assert.strictEqual(await DA.publicId(guid), want); assert.match(want, /^[A-Za-z0-9_-]{22}$/); assert.notStrictEqual(want, guid);
  });
  await ok("JDV-03 pairing: the commitment matches the server's formula; the 6-digit code; a box opens only for its request and keys", async () => {
    const N = await DA.keyPair(), A = await DA.keyPair(), A2 = await DA.keyPair(); const nN = DA.nonce(), nA = DA.nonce();
    assert.match(N.pub, /^[A-Za-z0-9_-]{87}$/);
    assert.strictEqual(await DA.commit(N.pub, A.pub, nN), commitOf(N.pub, A.pub, nN));
    const code = await DA.sas(N.pub, A.pub, nN, nA); assert.match(code, /^\d{3} \d{3}$/);
    assert.strictEqual(await DA.sas(N.pub, A.pub, nN, nA), code, "both sides compute the same");
    assert.notStrictEqual(await DA.sas(N.pub, A2.pub, nN, nA), code, "a substituted key changes the code (with high probability)");
    const ctx = { id: "req1", pubN: N.pub, pubA: A.pub, nonceN: nN, nonceA: nA };
    const box = await DA.seal(A.priv, N.pub, ctx, { v: 1, enc: { salt: "s", keys: { s: "k" } } });
    assert.deepStrictEqual(await DA.open(N.priv, A.pub, ctx, box), { v: 1, enc: { salt: "s", keys: { s: "k" } } });
    await assert.rejects(DA.open(N.priv, A.pub, Object.assign({}, ctx, { id: "req2" }), box), "another request id");
    await assert.rejects(DA.open(N.priv, A2.pub, ctx, box), "another approver key");
    await assert.rejects(DA.open(N.priv, A.pub, Object.assign({}, ctx, { nonceA: DA.nonce() }), box), "other nonces");
    const bad = Object.assign({}, box, { ct: box.ct.slice(0, -2) + (box.ct.endsWith("AA") ? "BA" : "AA") });
    await assert.rejects(DA.open(N.priv, A.pub, ctx, bad), "a changed ciphertext");
  });
  await ok("JDV-04 removal(): only a 401 with code device_removed for this device's own id; wipe only when it says wipe:true", async () => {
    const { D } = loadStub({ url: "https://s.example", token: "tdv_x", deviceId: "AAAAAAAAAAAAAAAAAAAAAA" });
    const me = "AAAAAAAAAAAAAAAAAAAAAA", other = "BBBBBBBBBBBBBBBBBBBBBB";
    assert.deepStrictEqual(D.removal({ status: 401, body: { code: "device_removed", device: me, wipe: true, reason: "removed" } }), { wipe: true, reason: "removed" });
    assert.deepStrictEqual(D.removal({ status: 401, body: { code: "device_removed", device: me, wipe: false } }), { wipe: false, reason: "removed" });
    assert.deepStrictEqual(D.removal({ status: 401, body: { code: "device_removed", device: me, wipe: true, reason: "phrase-off" } }), { wipe: true, reason: "phrase-off" }, "phrase sign-in turned off removes a device the words added (k-data)");
    assert.deepStrictEqual(D.removal({ status: 401, body: { code: "device_removed", device: me, wipe: "true" } }).wipe, false, "only the boolean true erases");
    const never = [
      null, undefined, {}, { status: 0 }, { code: "offline" }, // offline
      { status: 500, body: { code: "device_removed", device: me, wipe: true } }, { status: 503, body: {} }, // 5xx, even with the words
      { status: 401, body: { error: "unauthorized" } }, { status: 401, body: null }, { status: 401, body: "device_removed" }, // a bad / expired token
      { status: 401, body: { code: "device_removed", device: other, wipe: true } }, // another device's removal
      { status: 401, body: { code: "device_removed", wipe: true } }, // no id
      { status: 403, body: { code: "device_removed", device: me, wipe: true } }, { status: 404, body: { code: "device_removed", device: me, wipe: true } }, // wrong address
      { status: 200, body: { code: "device_removed", device: me, wipe: true } }
    ];
    for (const e of never) assert.strictEqual(D.removal(e), null, JSON.stringify(e));
    const { D: D2 } = loadStub({ url: "https://s.example", token: "old-library-token" }); // not registered yet: nothing names it
    assert.strictEqual(D2.removal({ status: 401, body: { code: "device_removed", device: me, wipe: true } }), null);
  });
  await ok("JDV-05 due(): a device on the library token migrates; a failed try waits six hours; a registered one only after a rotation", () => {
    const now = Date.now();
    assert.strictEqual(loadStub({ url: "https://s", token: "t" }).D.due(), true);
    assert.strictEqual(loadStub({ url: "https://s", token: "t", devTryAt: now - 1000 }).D.due(), false);
    assert.strictEqual(loadStub({ url: "https://s", token: "t", devTryAt: now - 7 * 3600e3 }).D.due(), true);
    assert.strictEqual(loadStub({ url: "https://s", token: "tdv_x", deviceId: "A".repeat(22) }).D.due(), false);
    assert.strictEqual(loadStub({ url: "https://s", token: "tdv_x", deviceId: "A".repeat(22), rekey: "1" }).D.due(), true);
    assert.strictEqual(loadStub({ url: "https://s" }).D.due(), false, "nothing to migrate without a token");
    const s = loadStub({ url: "https://s", token: "t" }); s.meta.sync = { provider: "webdav" }; assert.strictEqual(s.D.due(), false, "only the Trellis server provider");
  });
  await ok("JDV-06 the approval's PIN check reuses the lock's counter: wrong attempts count, then a wait; a right PIN resets it", async () => {
    // AppLock.confirm (js/security/applock.js) = waitLeft → afterFail → verify → afterOk; the page test is J-PIN-02
    let r = Object.assign({ v: 1, kind: "pin", idle: 5, hide: true, fails: 0, until: 0 }, await C.hashSecret("2468"));
    const t = Date.now(); const confirm = async (s, at) => { if (C.waitLeft(r, at) > 0) return "wait"; r = C.afterFail(r, at); if (!(await C.verify(r, s))) return "wrong"; r = C.afterOk(r); return "ok"; };
    for (let i = 0; i < 4; i++) assert.strictEqual(await confirm("0000", t), "wrong");
    assert.strictEqual(await confirm("2468", t + 1000), "wait", "even the right PIN waits during the back-off");
    assert.strictEqual(await confirm("2468", t + 20000), "ok"); assert.strictEqual(r.fails, 0);
  });
  console.log(`device-pairing.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
