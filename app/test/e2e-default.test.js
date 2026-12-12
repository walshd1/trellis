/* End-to-end encryption by default for remote sync providers: the decision logic (js/sync/sync.js SyncE2E; docs/SECURITY-MODEL.md
 * section 5, "End-to-end encryption by default").
 *   E2D-01 which providers count as remote: servers and WebDAV by address (loopback is this device), Dropbox, OneDrive,
 *          Google Drive and the connector always; the folder provider and unknown ids are not covered; no address, no key
 *   E2D-02 the destination key: one per provider and address (trailing slashes ignored), so a new server asks again
 *   E2D-03 decide(): setup gate for a new remote destination, the one-time offer for an existing plain sync, nothing after a
 *          recorded skip; the marker stays "plain" until encryption is on, "locked" while sealed or locked; never for local
 *   E2D-04 status() with device meta: the address each provider uses, a skip recorded per destination (device-local meta
 *          e2eChoice, no secret in it), "seen" after a plain sync, existing installs get the offer instead of the gate
 *   E2D-05 turning encryption on (SyncEnc.enable, keys derived later) clears the gate and the marker; the meta never holds
 *          the passphrase
 * Run: node app/test/e2e-default.test.js */
"use strict";
const assert = require("node:assert");

const store = {};
const meta = { get: (k, d) => (k in store ? JSON.parse(store[k]) : d), set: (k, v) => { store[k] = JSON.stringify(v); }, patch: (k, p) => meta.set(k, Object.assign({}, meta.get(k, {}), p)) };
global.TrellisStorage = { meta, deviceId: () => "devE2E" };
const { SyncE2E, SyncEnc } = require("../js/sync/sync.js");

let n = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const reset = () => Object.keys(store).forEach(k => delete store[k]);

test("E2D-01 which providers count as remote", () => {
  const R = (id, url) => SyncE2E.classify(id, url).remote;
  for (const u of ["https://sync.example.com", "http://192.168.1.20:8787", "http://nas.tail1234.ts.net:8787", "https://10.0.0.5", "http://[fd00::1]:8787", "https://localhost.example.com"]) {
    assert.strictEqual(R("selfhosted-web", u), true, "remote: " + u); assert.strictEqual(R("selfhosted", u), true); assert.strictEqual(R("webdav", u + "/dav"), true);
  }
  for (const u of ["http://127.0.0.1:8787", "http://localhost:8787", "http://LOCALHOST.", "http://sync.localhost:9", "http://127.8.9.10", "http://[::1]:8787", "http://[::ffff:127.0.0.1]:1"]) {
    assert.strictEqual(R("selfhosted-web", u), false, "this device: " + u); assert.strictEqual(R("webdav", u), false);
  }
  for (const id of ["dropbox", "onedrive", "gdrive", "trellis-connector"]) assert.deepStrictEqual([R(id, ""), SyncE2E.classify(id).key], [true, id], id);
  assert.strictEqual(SyncE2E.classify("dropbox").where, "Dropbox");
  for (const id of ["folder", "mem-test", "", "__proto__", "constructor"]) assert.deepStrictEqual(SyncE2E.classify(id, "https://x.example"), { remote: false, key: null, where: "" }, id);
  for (const u of ["", "not a url", "ftp://sync.example.com", "javascript:alert(1)"]) assert.strictEqual(SyncE2E.classify("selfhosted-web", u).key, null, "no usable address: " + u);
  assert.ok(SyncE2E.loopback("127.0.0.1") && !SyncE2E.loopback("127.0.0.1.nip.io") && !SyncE2E.loopback("1270.0.0.1") && !SyncE2E.loopback("localhost.evil.com"));
});

test("E2D-02 one key per provider and address", () => {
  const K = (id, u) => SyncE2E.classify(id, u).key;
  assert.strictEqual(K("selfhosted-web", "https://sync.example.com/"), "selfhosted-web|https://sync.example.com");
  assert.strictEqual(K("selfhosted-web", " https://SYNC.example.com "), K("selfhosted-web", "https://sync.example.com"));
  assert.notStrictEqual(K("selfhosted-web", "https://a.example"), K("selfhosted-web", "https://b.example"));
  assert.notStrictEqual(K("webdav", "https://cloud.example/dav/me"), K("webdav", "https://cloud.example/dav/other"));
  assert.notStrictEqual(K("webdav", "https://cloud.example"), K("selfhosted-web", "https://cloud.example"));
  assert.strictEqual(SyncE2E.classify("selfhosted-web", "https://sync.example.com:8443/x").where, "sync.example.com:8443");
});

test("E2D-03 decide(): gate and marker", () => {
  const D = s => SyncE2E.decide(Object.assign({ remote: true, on: false, unlocked: false, sealed: false, rec: null, existing: false }, s));
  assert.deepStrictEqual(D({}), { gate: "setup", marker: "plain" }, "a new remote destination waits for a choice");
  assert.deepStrictEqual(D({ existing: true }), { gate: "prompt", marker: "plain" }, "a plain sync from before: the offer, not the gate");
  assert.deepStrictEqual(D({ rec: { seen: 1 } }), { gate: "prompt", marker: "plain" }, "seen here before: still offered until a choice");
  assert.deepStrictEqual(D({ rec: { skip: 1 } }), { gate: "none", marker: "plain" }, "skipped: no gate, no offer, the marker stays");
  assert.deepStrictEqual(D({ rec: { skip: 1, seen: 2 }, existing: true }), { gate: "none", marker: "plain" });
  assert.deepStrictEqual(D({ on: true, unlocked: true }), { gate: "none", marker: null }, "encrypted: nothing");
  assert.deepStrictEqual(D({ on: true }), { gate: "none", marker: "locked" }, "encrypted but locked here");
  assert.deepStrictEqual(D({ sealed: true }), { gate: "none", marker: "locked" }, "another device turned it on: enter the passphrase");
  for (const s of [{}, { existing: true }, { on: true }, { sealed: true }]) assert.deepStrictEqual(D(Object.assign({ remote: false }, s)), { gate: "none", marker: null }, "local: no change");
});

test("E2D-04 status() reads the provider's address and the choices recorded on this device", () => {
  reset();
  assert.strictEqual(SyncE2E.status().key, null, "no provider: nothing");
  meta.set("sync", { provider: "selfhosted-web" });
  assert.strictEqual(SyncE2E.status().gate, "none", "no address yet: no gate (the sync asks for the address)");
  meta.set("w5dServer", { url: "http://127.0.0.1:8787", token: "t" });
  assert.deepStrictEqual([SyncE2E.status().remote, SyncE2E.status().gate, SyncE2E.status().marker], [false, "none", null], "loopback: no change");
  meta.set("w5dServer", { url: "https://sync.example.com", token: "t" });
  let st = SyncE2E.status();
  assert.deepStrictEqual([st.remote, st.key, st.where, st.gate, st.marker], [true, "selfhosted-web|https://sync.example.com", "sync.example.com", "setup", "plain"]);
  SyncE2E.record(st.key, "skip");
  st = SyncE2E.status(); assert.deepStrictEqual([st.gate, st.marker, typeof st.rec.skip], ["none", "plain", "number"], "the skip is recorded for this destination");
  assert.deepStrictEqual(Object.keys(meta.get("e2eChoice", {})), ["selfhosted-web|https://sync.example.com"]);
  meta.set("w5dServer", { url: "https://other.example.com", token: "t" });
  assert.strictEqual(SyncE2E.status().gate, "setup", "another server asks again");
  meta.set("webdav", { url: "https://cloud.example/dav" });
  assert.strictEqual(SyncE2E.status("webdav").key, "webdav|https://cloud.example/dav", "an explicit provider id");
  assert.strictEqual(SyncE2E.status("dropbox").gate, "setup");
  SyncE2E.record(SyncE2E.status("dropbox").key, "seen");
  assert.strictEqual(SyncE2E.status("dropbox").gate, "prompt", "seen: the offer");
  // an install that synced in plain before this existed (nothing recorded): the one-time offer, not the gate
  reset(); meta.set("sync", { provider: "webdav", lastSyncAt: 5, lastProvider: "webdav" }); meta.set("webdav", { url: "https://cloud.example/dav" });
  assert.strictEqual(SyncE2E.status().gate, "prompt");
  meta.set("sync", { provider: "webdav", lastSyncAt: 5, lastProvider: "dropbox" });
  assert.strictEqual(SyncE2E.status().gate, "setup", "the last sync went elsewhere: a new setup");
  meta.set("sync", { provider: "folder", lastSyncAt: 5 });
  assert.deepStrictEqual([SyncE2E.status().gate, SyncE2E.status().marker], ["none", null], "the folder provider: no change");
  SyncE2E.record(null, "skip"); SyncE2E.record("", "skip");
  assert.strictEqual(meta.get("e2eChoice", null), null, "no key, nothing recorded");
});

test("E2D-05 encryption on clears the gate and the marker; the passphrase is not stored", async () => {
  reset(); meta.set("sync", { provider: "dropbox" });
  assert.strictEqual(SyncE2E.status().marker, "plain");
  const PASS = "violin harbor cactus maple ostrich lantern";
  await SyncEnc.enable(PASS, { derive: false });
  let st = SyncE2E.status(); assert.deepStrictEqual([st.gate, st.marker], ["none", "locked"], "on, no key yet: locked");
  await SyncEnc.ring.unlock(PASS, []);
  st = SyncE2E.status(); assert.deepStrictEqual([st.gate, st.marker], ["none", null], "on and unlocked: no marker");
  assert.ok(!JSON.stringify(store).includes(PASS) && !JSON.stringify(store).includes("violin"), "no passphrase in device meta");
  await SyncEnc.disable();
  assert.deepStrictEqual([SyncE2E.status().gate, SyncE2E.status().marker], ["setup", "plain"], "off again: the gate and the marker come back");
  SyncEnc.markRemoteSealed(true);
  assert.deepStrictEqual([SyncE2E.status().gate, SyncE2E.status().marker], ["none", "locked"], "a sealed sync location: the passphrase, not the gate");
  SyncEnc.markRemoteSealed(false);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of queue) { try { await fn(); n++; console.log("  ok - " + name); } catch (e) { failed++; console.log("  FAIL - " + name + "\n    " + (e && e.stack)); } }
  console.log(`e2e-default.test.js: ${n} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
