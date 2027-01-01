"use strict";
/* Per-device credentials, remote removal, pairing and the setup key (package j-devices; src/devices.js, src/auth.js
   authenticate; docs/SECURITY-MODEL.md "5d. Devices").

   DV-01  bootstrap: the library token registers a device; its credential then syncs (snapshot, delta, events, CalDAV with
          Bearer and Basic) and reads the device list (this one marked); rename
   DV-02  the credential is stored only as its SHA-256 (inspect _secrets.json)
   DV-03  remove: 401 device_removed naming the device and wipe (on by default) on every route (sync, delta, events, CalDAV,
          token management); its open event stream ends; the secrets it created are revoked (the others stay)
   DV-04  a removed device can't come back by itself: its credential gets 401, its id and credential are refused even with
          the setup key, a device credential can't register devices directly, a 401 without device_removed is plain
   DV-05  pairing: request → claim → commit → nonce → reveal → approve (box relayed) → complete; both sides compute the same
          comparison code; the new device then syncs; every step once (replay refused); wrong secret, unknown code
   DV-06  pairing failures: commit mismatch cancels, deny, expiry, request rate limit, wrong-code limit per library
   DV-07  removed, asked again, approved: a new id and credential work, labelled "readded" with the old name; the old
          credential still gets 401 device_removed
   DV-08  key rotation: the device replaces its credential (old one stops at once) and every other device is removed with
          wipe false, reason rotated
   DV-09  setup key: POST /v1/setup-key retires the configured token (401) for that library only; the new key works; devices,
          API and capture tokens and secret addresses keep working; only the admin key may rotate it
   DV-10  who may do what: API and capture tokens 403, member tokens 403, the recovery words may register a device (and
          turning phrase sign-in off removes it, not the others nor the device asking: k-data), a device
          replaces only its own credential, "Erase removed devices" off → wipe false; signing out → wipe false, "signed-out"
   DV-11  notices: a removal reaches the other devices' event streams at once (not the removed one's), the activity log
          (an offline device reads it later), and Web Push (names hidden for private previews)
   DV-12  command line: `trellis devices` lists them; `trellis setup-key rotate` prints a new key and retires the token
   Run: cd server && node --test test/devices.test.js */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, startSpaces, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");
const WP = require("../src/webpush");
const { commitOf } = require("../src/devices");

const newId = () => crypto.randomBytes(16).toString("base64url");
const newCred = () => "tdv_" + crypto.randomBytes(32).toString("base64url");
const basic = tok => ({ Authorization: "Basic " + Buffer.from("me:" + tok).toString("base64") });
/** Register a device with the given (default: library) token → {id, credential}. */
async function addDevice(h, name = "Laptop", token = TOKEN_A) {
  const d = { id: newId(), credential: newCred(), name, platform: "test" };
  const r = await h.api("POST", "/v1/devices", { token, body: d });
  assert.equal(r.status, 201, r.text);
  return d;
}
/** Open an event stream with token; resolves {events, ended, close} once it said hello. */
function stream(h, token) {
  return new Promise((resolve, reject) => {
    const u = new URL(h.base + "/v1/events");
    const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname, headers: { Authorization: "Bearer " + token } }, res => {
      const out = { status: res.statusCode, events: [], ended: false, close: () => req.destroy() };
      if (res.statusCode !== 200) { res.resume(); return resolve(out); }
      let buf = "";
      res.on("data", c => { buf += c; let i; while ((i = buf.indexOf("\n\n")) >= 0) { const blk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (\S+)/.exec(blk), da = /data: (.*)/.exec(blk); if (ev) out.events.push({ event: ev[1], data: da ? JSON.parse(da[1]) : null }); if (ev && ev[1] === "hello") resolve(out); } });
      res.on("end", () => { out.ended = true; });
      res.on("close", () => { out.ended = true; });
    });
    req.on("error", reject);
  });
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 2000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(20); } return false; }

/* ---------- the two sides of a pairing, with node:crypto (the app does the same with WebCrypto: app/lib/device-auth.js) ---------- */
const sasOf = (pubN, pubA, nN, nA) => { const d = crypto.createHash("sha256").update(`trellis-pair-sas-v1|${pubN}|${pubA}|${nN}|${nA}`).digest(); return String(d.readUInt32BE(0) % 1000000).padStart(6, "0"); };
async function pairFlow(h, { approver = TOKEN_A, name = "Phone", prev = null, tamper = null } = {}) {
  const n = crypto.createECDH("prime256v1"); n.generateKeys(); const pubN = n.getPublicKey().toString("base64url");
  const a = crypto.createECDH("prime256v1"); a.generateKeys(); const pubA = a.getPublicKey().toString("base64url");
  const req = await h.api("POST", "/v1/devices/pair-request", { token: null, body: Object.assign({ pub: pubN, name, platform: "android" }, prev ? { prev } : {}) });
  assert.equal(req.status, 201, req.text); const { id, secret, code } = req.json; assert.match(code, /^\d{8}$/);
  const N = (method, body) => h.api(method, "/v1/devices/pair-request/" + id, { token: null, headers: { "X-Pair-Secret": secret }, body });
  const A = (method, body) => h.api(method, "/v1/devices/pair/" + id, { token: approver, body });
  const claim = await h.api("POST", "/v1/devices/pair/claim", { token: approver, body: { code: code.slice(0, 4) + "-" + code.slice(4), pub: pubA } });
  assert.equal(claim.status, 200, claim.text); assert.equal(claim.json.pub, pubN); assert.equal(claim.json.name, name);
  const seen1 = await N("GET"); assert.equal(seen1.json.state, "claimed"); assert.equal(seen1.json.pubA, pubA);
  const nN = crypto.randomBytes(32).toString("base64url"), nA = crypto.randomBytes(32).toString("base64url");
  assert.equal((await N("POST", { step: "commit", commit: commitOf(pubN, pubA, nN) })).status, 200);
  assert.equal((await A("GET")).json.state, "committed");
  assert.equal((await A("POST", { step: "nonce", nonce: nA })).status, 200);
  const seen2 = await N("GET"); assert.equal(seen2.json.nonceA, nA);
  const rev = await N("POST", { step: "reveal", nonce: tamper === "nonce" ? crypto.randomBytes(32).toString("base64url") : nN });
  if (tamper === "nonce") return { rev };
  assert.equal(rev.status, 200);
  const ap = await A("GET"); assert.equal(ap.json.nonceN, nN); assert.equal(commitOf(ap.json.pub, pubA, ap.json.nonceN), ap.json.commit, "the approver checks the commitment");
  assert.equal(sasOf(pubN, pubA, nN, nA), sasOf(ap.json.pub, pubA, ap.json.nonceN, nA), "both screens show the same code");
  // the key, sealed to the new device's key (ECDH → HKDF → AES-GCM); the server only relays it
  const k = crypto.hkdfSync("sha256", a.computeSecret(n.getPublicKey()), Buffer.alloc(32), "trellis-pair-box-test", 32);
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv("aes-256-gcm", Buffer.from(k), iv); const ct = Buffer.concat([c.update("the library key"), c.final(), c.getAuthTag()]);
  if (tamper === "deny") { assert.equal((await A("POST", { step: "deny" })).status, 200); return { N, id }; }
  assert.equal((await A("POST", { step: "approve", box: { iv: iv.toString("base64url"), ct: ct.toString("base64url") } })).status, 200);
  const got = await N("GET"); assert.equal(got.json.state, "approved");
  const kk = crypto.hkdfSync("sha256", n.computeSecret(Buffer.from(pubA, "base64url")), Buffer.alloc(32), "trellis-pair-box-test", 32);
  const raw = Buffer.from(got.json.box.ct, "base64url"); const d = crypto.createDecipheriv("aes-256-gcm", Buffer.from(kk), Buffer.from(got.json.box.iv, "base64url")); d.setAuthTag(raw.subarray(raw.length - 16));
  assert.equal(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString(), "the library key", "the new device opens the relayed key");
  const dev = { id: newId(), credential: newCred() };
  const done = await N("POST", Object.assign({ step: "complete" }, dev));
  assert.equal(done.status, 201, done.text);
  return Object.assign({ N, A, reqId: id }, dev);
}

/** A push service stand-in (as test/wave10-int.test.js): decrypts what it gets. */
function fakePush() {
  const got = []; const ua = crypto.createECDH("prime256v1"); ua.generateKeys(); const auth = crypto.randomBytes(16);
  const server = http.createServer((req, res) => { const ch = []; req.on("data", c => ch.push(c)); req.on("end", () => { let payload = null; try { payload = JSON.parse(WP.decrypt(Buffer.concat(ch), { uaPrivate: WP.b64u(ua.getPrivateKey()), auth: WP.b64u(auth) }).toString("utf8")); } catch (e) { payload = { error: e.message }; } got.push({ path: req.url, payload }); res.writeHead(201); res.end(); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => { const base = `http://127.0.0.1:${server.address().port}`; r({ got, sub: id => ({ endpoint: `${base}/push/${id}`, keys: { p256dh: WP.b64u(ua.getPublicKey()), auth: WP.b64u(auth) } }), close: () => new Promise(c => server.close(c)) }); }));
}

describe("devices (/v1/devices)", () => {
  let h, push, clockOff = 0;
  before(async () => {
    push = await fakePush();
    h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_WEB_DIR: "off" }, { clock: () => new Date(Date.now() + clockOff) });
  });
  after(async () => { await h.close(); await push.close(); });

  test("DV-01 bootstrap with the library token, then the credential syncs everywhere", async () => {
    const d = await addDevice(h, "Laptop — Firefox");
    assert.equal((await h.api("POST", "/v1/devices", { body: d })).status, 200, "registering the same device again is a no-op (idempotent migration)");
    assert.equal((await h.api("PUT", "/v1/data", { token: d.credential, body: snap("dev-a", { t1: task("t1", "From the laptop") }) })).status, 200);
    assert.equal((await h.api("GET", "/v1/data")).json.tasks.t1.title, "From the laptop", "the same library as the token's");
    assert.equal((await h.api("POST", "/v1/delta", { token: d.credential, body: { v: 1, node: "gggg1" } })).status, 200);
    assert.equal((await h.api("PROPFIND", "/dav/", { token: d.credential, headers: { Depth: "0" } })).status, 207, "CalDAV with Bearer");
    assert.equal((await h.api("PROPFIND", "/dav/", { token: null, headers: Object.assign({ Depth: "0" }, basic(d.credential)) })).status, 207, "CalDAV with Basic");
    const s = await stream(h, d.credential); assert.equal(s.status, 200, "event stream"); s.close();
    const l = await h.api("GET", "/v1/devices", { token: d.credential });
    assert.equal(l.status, 200); const me = l.json.devices.find(x => x.id === d.id);
    assert.equal(me.current, true); assert.equal(me.name, "Laptop — Firefox"); assert.equal(me.how, "token"); assert.equal(l.json.you, d.id); assert.equal(l.json.settings.wipe, true, "erase removed devices: on by default");
    assert.ok(me.lastSeenAt, "last seen"); assert.match(String(me.lastIp), /^127\.0\.0\.0\/24$/, "coarse network only");
    assert.equal((await h.api("PATCH", "/v1/devices/" + d.id, { token: d.credential, body: { name: "Work laptop‮" } })).json.device.name, "Work laptop", "renamed, bidi controls dropped");
    assert.equal((await h.api("GET", "/v1/data", { token: TOKEN_B })).json.tasks.t1, undefined, "another library is untouched");
  });

  test("DV-02 the credential is hashed at rest", async () => {
    const d = await addDevice(h, "Hash check");
    const raw = fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8");
    assert.ok(!raw.includes(d.credential) && !raw.includes(d.credential.slice(4)), "no plaintext credential on disk");
    assert.ok(raw.includes(crypto.createHash("sha256").update(d.credential).digest("hex")), "its SHA-256 is the key");
  });

  test("DV-03 remove: device_removed everywhere, streams end, its secrets go", async () => {
    const keep = await addDevice(h, "Desktop"); const lost = await addDevice(h, "Lost phone");
    const mine = await h.api("POST", "/v1/api-tokens", { token: lost.credential, body: { label: "from phone", scopes: ["read", "library"] } });
    const cap = await h.api("POST", "/v1/capture-tokens", { token: lost.credential, body: { label: "phone cap" } });
    const own = await h.api("POST", "/v1/api-tokens", { body: { label: "owner", scopes: ["read", "library"] } });
    assert.equal(mine.status, 201); assert.equal(cap.status, 201);
    const s = await stream(h, lost.credential);
    const del = await h.api("DELETE", "/v1/devices/" + lost.id, { token: keep.credential });
    assert.equal(del.status, 200); assert.equal(del.json.revoked, 2); assert.equal(del.json.wipe, true);
    assert.ok(await until(() => s.ended), "its event stream was closed");
    for (const [m, p, extra] of [["GET", "/v1/data"], ["PUT", "/v1/data", { body: snap("x") }], ["POST", "/v1/delta", { body: { v: 1, node: "n1", vector: {} } }], ["GET", "/v1/events"], ["GET", "/v1/api-tokens"], ["GET", "/v1/devices"]]) {
      const r = await h.api(m, p, Object.assign({ token: lost.credential }, extra || {}));
      assert.equal(r.status, 401, m + " " + p); assert.equal(r.json.code, "device_removed"); assert.equal(r.json.device, lost.id); assert.equal(r.json.wipe, true);
    }
    assert.equal((await h.api("PROPFIND", "/dav/", { token: lost.credential, headers: { Depth: "0" } })).status, 401, "CalDAV Bearer");
    assert.equal((await h.api("PROPFIND", "/dav/", { token: null, headers: Object.assign({ Depth: "0" }, basic(lost.credential)) })).status, 401, "CalDAV Basic");
    assert.equal((await h.api("GET", "/v1/data", { token: mine.json.token })).status, 401, "API token it made: revoked");
    assert.equal((await h.api("POST", "/v1/capture", { token: cap.json.token, body: { text: "x" } })).status, 401, "capture token it made: revoked");
    assert.equal((await h.api("GET", "/v1/data", { token: own.json.token })).status, 200, "the owner's token stays");
    assert.equal((await h.api("GET", "/v1/data", { token: keep.credential })).status, 200, "the other device stays");
    const l = (await h.api("GET", "/v1/devices", { token: keep.credential })).json;
    assert.ok(!l.devices.some(x => x.id === lost.id)); assert.ok(l.removed.some(x => x.id === lost.id && x.name === "Lost phone"));
    assert.equal((await h.api("DELETE", "/v1/devices/" + lost.id, { token: keep.credential })).status, 404, "removing twice: gone");
  });

  test("DV-04 a removed device can't come back by itself", async () => {
    const a = await addDevice(h, "A"); const b = await addDevice(h, "B");
    assert.equal((await h.api("POST", "/v1/devices", { token: b.credential, body: { id: newId(), credential: newCred(), name: "self-made" } })).status, 403, "a device credential can't register devices directly");
    await h.api("DELETE", "/v1/devices/" + b.id, { token: a.credential });
    assert.equal((await h.api("POST", "/v1/devices", { token: b.credential, body: { id: newId(), credential: newCred() } })).status, 401, "its credential opens nothing");
    const again = await h.api("POST", "/v1/devices", { body: { id: b.id, credential: b.credential } });
    assert.equal(again.status, 409); assert.equal(again.json.code, "removed", "not even the setup key revives the old id and credential");
    assert.equal((await h.api("POST", "/v1/devices", { body: { id: newId(), credential: b.credential } })).json.code, "removed", "the old credential under a new id");
    assert.equal((await h.api("POST", "/v1/devices", { body: { id: b.id, credential: newCred() } })).json.code, "removed", "the old id with a new credential");
    const plain = await h.api("GET", "/v1/data", { token: newCred() });
    assert.equal(plain.status, 401); assert.equal(plain.json.code, undefined, "an unknown credential is a plain 401 (never device_removed)");
  });

  test("DV-05 pairing: approval, key relay, every step once", async () => {
    const a = await addDevice(h, "Approver");
    const p = await pairFlow(h, { approver: a.credential, name: "Pixel 8 — Chrome" });
    assert.equal((await h.api("GET", "/v1/data", { token: p.credential })).status, 200, "the paired device syncs");
    const me = (await h.api("GET", "/v1/devices", { token: p.credential })).json.devices.find(x => x.id === p.id);
    assert.equal(me.how, "paired"); assert.equal(me.name, "Pixel 8 — Chrome");
    assert.equal((await p.N("POST", { step: "complete", id: newId(), credential: newCred() })).status, 404, "replaying the completion: the request is gone");
    assert.equal((await p.N("GET")).status, 404);
    assert.equal((await h.api("GET", "/v1/devices/pair/" + p.reqId, { token: a.credential })).status, 404);
    const r2 = await h.api("POST", "/v1/devices/pair-request", { token: null, body: { pub: crypto.createECDH("prime256v1").generateKeys().toString("base64url"), name: "X" } });
    assert.equal((await h.api("GET", "/v1/devices/pair-request/" + r2.json.id, { token: null, headers: { "X-Pair-Secret": "wrong" } })).status, 404, "wrong pairing secret");
    assert.equal((await h.api("POST", "/v1/devices/pair-request/" + r2.json.id, { token: null, headers: { "X-Pair-Secret": r2.json.secret }, body: { step: "complete", id: newId(), credential: newCred() } })).status, 409, "no completion before an approval");
    const pubA = crypto.createECDH("prime256v1").generateKeys().toString("base64url");
    assert.equal((await h.api("POST", "/v1/devices/pair/claim", { token: a.credential, body: { code: r2.json.code, pub: pubA } })).status, 200);
    assert.equal((await h.api("POST", "/v1/devices/pair/claim", { token: a.credential, body: { code: r2.json.code, pub: pubA } })).status, 404, "a request is claimed once");
    assert.equal((await h.api("GET", "/v1/devices/pair/" + r2.json.id, { token: TOKEN_A })).status, 404, "only the claiming device follows it");
  });

  test("DV-06 pairing failures: mismatch, deny, expiry, limits", async () => {
    const mm = await pairFlow(h, { tamper: "nonce" });
    assert.equal(mm.rev.status, 400); assert.equal(mm.rev.json.code, "commit_mismatch", "a nonce that doesn't match the commitment cancels it");
    const dn = await pairFlow(h, { tamper: "deny" });
    assert.equal((await dn.N("GET")).json.state, "denied");
    assert.equal((await dn.N("POST", { step: "complete", id: newId(), credential: newCred() })).status, 409, "denied: no completion");
    const ex = await h.api("POST", "/v1/devices/pair-request", { token: null, body: { pub: crypto.createECDH("prime256v1").generateKeys().toString("base64url") } });
    clockOff = 11 * 60 * 1000;
    try {
      assert.equal((await h.api("GET", "/v1/devices/pair-request/" + ex.json.id, { token: null, headers: { "X-Pair-Secret": ex.json.secret } })).status, 404, "expired after 10 minutes");
      assert.equal((await h.api("POST", "/v1/devices/pair/claim", { body: { code: ex.json.code, pub: crypto.createECDH("prime256v1").generateKeys().toString("base64url") } })).status, 404);
    } finally { clockOff = 0; }
    const s = await startApp({ TRELLIS_SYNC_PAIR_RATE_MAX: "3", TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX: "3", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
    try {
      const pub = () => crypto.createECDH("prime256v1").generateKeys().toString("base64url");
      const st = []; for (let i = 0; i < 4; i++) st.push((await s.api("POST", "/v1/devices/pair-request", { token: null, body: { pub: pub() } })).status);
      assert.deepEqual(st, [201, 201, 201, 429], "pairing requests per address");
      const cs = []; for (let i = 0; i < 5; i++) cs.push((await s.api("POST", "/v1/devices/pair/claim", { body: { code: "0000000" + i, pub: pub() } })).status);
      assert.deepEqual(cs, [404, 404, 404, 429, 429], "wrong codes per library");
    } finally { await s.close(); }
  });

  test("DV-07 removed, asked again, approved: back as a new device; the old credential stays dead", async () => {
    const a = await addDevice(h, "Home desktop"); const old = await addDevice(h, "Tablet");
    await h.api("DELETE", "/v1/devices/" + old.id, { token: a.credential });
    const p = await pairFlow(h, { approver: a.credential, name: "Tablet", prev: "Tablet" });
    assert.notEqual(p.id, old.id);
    assert.equal((await h.api("GET", "/v1/data", { token: p.credential })).status, 200);
    const r = await h.api("GET", "/v1/data", { token: old.credential }); assert.equal(r.status, 401); assert.equal(r.json.code, "device_removed");
    const act = (await h.api("GET", "/v1/devices/activity", { token: a.credential })).json.activity;
    const re = act.filter(e => e.kind === "readded").pop(); assert.ok(re, "re-added is recorded"); assert.equal(re.prev, "Tablet"); assert.equal(re.byName, "Home desktop"); assert.match(re.text, /previously removed: Tablet/);
  });

  test("DV-08 key rotation: new credential, every other device removed (no erase)", async () => {
    const s = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
    try {
      const rot = await addDevice(s, "Rotating"); const o1 = await addDevice(s, "Other 1"); const o2 = await addDevice(s, "Other 2");
      const nc = newCred();
      assert.equal((await s.api("PUT", "/v1/devices/" + o1.id + "/credential", { token: rot.credential, body: { credential: nc } })).status, 403, "only its own");
      const r = await s.api("PUT", "/v1/devices/" + rot.id + "/credential", { token: rot.credential, body: { credential: nc, others: "remove" } });
      assert.equal(r.status, 200); assert.equal(r.json.removed, 2);
      assert.equal((await s.api("GET", "/v1/data", { token: rot.credential })).status, 401, "the old credential stops at once");
      assert.equal((await s.api("GET", "/v1/data", { token: nc })).status, 200, "the new one works");
      for (const o of [o1, o2]) { const x = await s.api("GET", "/v1/data", { token: o.credential }); assert.equal(x.json.code, "device_removed"); assert.equal(x.json.wipe, false, "rotation never erases"); assert.equal(x.json.reason, "rotated"); }
    } finally { await s.close(); }
  });

  test("DV-09 the setup key replaces the configured token", async () => {
    const s = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
    try {
      const d = await addDevice(s, "Phone");
      const api = await s.api("POST", "/v1/api-tokens", { body: { label: "script", scopes: ["read", "library"] } });
      const cap = await s.api("POST", "/v1/capture-tokens", { body: { label: "watch" } });
      const cal = await s.api("POST", "/v1/calendar-feed", {});
      assert.equal((await s.api("POST", "/v1/setup-key", { token: d.credential })).status, 403, "a device can't make a setup key");
      const k = await s.api("POST", "/v1/setup-key", {});
      assert.equal(k.status, 201); assert.match(k.json.key, /^tsk_/);
      assert.equal((await s.api("GET", "/v1/data")).status, 401, "the configured token is retired");
      assert.equal((await s.api("PROPFIND", "/dav/", { token: null, headers: Object.assign({ Depth: "0" }, basic(TOKEN_A)) })).status, 401, "also for CalDAV");
      assert.equal((await s.api("GET", "/v1/data", { token: TOKEN_B })).status, 200, "another library's token is untouched");
      assert.equal((await s.api("GET", "/v1/data", { token: k.json.key })).status, 200, "the new setup key works");
      assert.equal((await s.api("GET", "/v1/data", { token: d.credential })).status, 200, "devices keep working");
      assert.equal((await s.api("GET", "/v1/data", { token: api.json.token })).status, 200, "API tokens keep working");
      assert.equal((await s.api("POST", "/v1/capture", { token: cap.json.token, body: { text: "still" } })).status, 201, "capture tokens keep working");
      assert.equal((await s.api("GET", cal.json.calendar.path, { token: null })).status, 200, "secret addresses keep working");
      const k2 = await s.api("POST", "/v1/setup-key", { token: k.json.key }); assert.equal(k2.status, 201);
      assert.equal((await s.api("GET", "/v1/data", { token: k.json.key })).status, 401, "rotating again replaces the previous key");
      assert.ok(!fs.readFileSync(path.join(s.dataDir, "_secrets.json"), "utf8").includes(k2.json.key), "hashed at rest");
    } finally { await s.close(); }
  });

  test("DV-10 who may do what", async () => {
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "rw", scopes: ["read", "write", "library"] } });
    assert.equal((await h.api("GET", "/v1/devices", { token: api.json.token })).status, 403, "API tokens can't");
    const rec = "trp_" + crypto.randomBytes(32).toString("base64url");
    assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: rec } })).status, 201);
    const viaWords = { id: newId(), credential: newCred(), name: "Words" };
    const r = await h.api("POST", "/v1/devices", { token: rec, body: viaWords }); assert.equal(r.status, 201); assert.equal(r.json.device.how, "recovery", "the recovery words add a device");
    const approved = await addDevice(h, "Approved");
    const st = await h.api("GET", "/v1/recovery", {});
    assert.deepEqual(st.json.devices.map(d => d.name), ["Words"], "GET /v1/recovery lists the devices the words added (for the confirmation)");
    const off = await h.api("DELETE", "/v1/recovery", {}); assert.equal(off.status, 200);
    assert.deepEqual(off.json.devices.map(d => d.id), [viaWords.id], "turning phrase sign-in off removes the devices the words added (k-data)");
    const gone = await h.api("GET", "/v1/data", { token: viaWords.credential });
    assert.equal(gone.status, 401); assert.equal(gone.json.code, "device_removed"); assert.equal(gone.json.reason, "phrase-off");
    assert.equal(gone.json.wipe, true, "the removal follows Erase removed devices (on)");
    assert.equal((await h.api("GET", "/v1/data", { token: approved.credential })).status, 200, "a device added otherwise keeps its credential");
    const act = await h.api("GET", "/v1/devices/activity", { token: approved.credential });
    assert.ok(act.json.activity.some(e => e.kind === "removed" && e.device === viaWords.id), "the removal is in the activity log");
    // a device that itself signed in with the words and turns phrase sign-in off keeps its own credential (it is the one acting)
    const rec2 = "trp_" + crypto.randomBytes(32).toString("base64url");
    assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: rec2 } })).status, 201);
    const me = { id: newId(), credential: newCred(), name: "Me" }; const other = { id: newId(), credential: newCred(), name: "Other" };
    assert.equal((await h.api("POST", "/v1/devices", { token: rec2, body: me })).status, 201);
    assert.equal((await h.api("POST", "/v1/devices", { token: rec2, body: other })).status, 201);
    assert.deepEqual((await h.api("GET", "/v1/recovery", { token: me.credential })).json.devices.map(d => d.name), ["Other"], "the asking device is not listed");
    assert.equal((await h.api("DELETE", "/v1/recovery", { token: me.credential })).status, 200);
    assert.equal((await h.api("GET", "/v1/data", { token: me.credential })).status, 200, "the asking device stays");
    assert.equal((await h.api("GET", "/v1/data", { token: other.credential })).status, 401, "the other device the words added is removed");
    await h.api("DELETE", "/v1/devices/" + approved.id, { token: me.credential }); await h.api("DELETE", "/v1/devices/" + me.id, { token: me.credential });
    const a = await addDevice(h, "Keeper");
    assert.equal((await h.api("PATCH", "/v1/devices/settings", { token: a.credential, body: { wipe: false } })).status, 200);
    const x = await addDevice(h, "No erase"); await h.api("DELETE", "/v1/devices/" + x.id, { token: a.credential });
    assert.equal((await h.api("GET", "/v1/data", { token: x.credential })).json.wipe, false, "erase off: wipe false");
    await h.api("PATCH", "/v1/devices/settings", { token: a.credential, body: { wipe: true } });
    const self = await addDevice(h, "Leaving");
    assert.equal((await h.api("DELETE", "/v1/devices/" + self.id, { token: self.credential })).json.wipe, false, "signing out erases nothing");
    assert.equal((await h.api("GET", "/v1/data", { token: self.credential })).json.reason, "signed-out");
    const sp = await startSpaces();
    try {
      const space = await sp.mkSpace("Team"); const m = await sp.member(space.spaceId, "admin");
      assert.equal((await sp.api("GET", "/v1/devices", { token: m.token })).status, 403, "space member tokens can't");
      assert.equal((await sp.api("POST", "/v1/setup-key", { token: m.token })).status, 403);
    } finally { await sp.close(); }
  });

  test("DV-11 notices: live, activity log, push; never to the removed device", async () => {
    const s = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      const open = await addDevice(s, "Open laptop"); const offline = await addDevice(s, "Offline desktop"); const lost = await addDevice(s, "Lost phone");
      assert.equal((await s.api("POST", "/v1/push/subscriptions", { token: open.credential, body: { subscription: push.sub("open"), label: "Laptop" } })).status, 201);
      assert.equal((await s.api("POST", "/v1/push/subscriptions", { token: offline.credential, body: { subscription: push.sub("priv"), label: "Desktop", prefs: { private: true } } })).status, 201);
      assert.equal((await s.api("POST", "/v1/push/subscriptions", { token: lost.credential, body: { subscription: push.sub("lost"), label: "Phone" } })).status, 201);
      const since = new Date(Date.now() - 1000).toISOString();
      const live = await stream(s, open.credential); const gone = await stream(s, lost.credential);
      push.got.length = 0;
      assert.equal((await s.api("DELETE", "/v1/devices/" + lost.id, { token: open.credential })).status, 200);
      assert.ok(await until(() => live.events.some(e => e.event === "devices")), "the open device hears it at once");
      const ev = live.events.find(e => e.event === "devices").data;
      assert.equal(ev.kind, "removed"); assert.equal(ev.name, "Lost phone"); assert.equal(ev.byName, "Open laptop"); assert.equal(ev.wipe, true);
      assert.match(ev.text, /Lost phone was removed from your library by Open laptop/);
      assert.ok(!gone.events.some(e => e.event === "devices"), "the removed device hears nothing");
      const act = await s.api("GET", "/v1/devices/activity?since=" + encodeURIComponent(since), { token: offline.credential });
      assert.ok(act.json.activity.some(e => e.kind === "removed" && e.device === lost.id), "the offline device reads it on its next sync");
      assert.ok(await until(() => push.got.length >= 2));
      const byPath = Object.fromEntries(push.got.map(g => [g.path, g.payload]));
      assert.match(byPath["/push/open"].body, /Lost phone was removed/);
      assert.ok(!/Lost phone|Open laptop/.test(JSON.stringify(byPath["/push/priv"])), "private previews: no device names"); assert.equal(byPath["/push/priv"].private, true);
      assert.equal(byPath["/push/lost"], undefined, "no push to the removed device");
      assert.equal((await s.api("GET", "/v1/push", { token: open.credential })).json.subscriptions.length, 2, "its push subscription was dropped");
      live.close();
    } finally { await s.close(); }
  });

  test("DV-12 command line: devices and setup-key rotate", async () => {
    const { runCli } = require("./cli-helpers");
    const s = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
    try {
      // an escape in a name the API now refuses (the inbound gate) …
      const refused = await s.api("POST", "/v1/devices", { body: { id: newId(), credential: newCred(), name: "CLI laptop \u001b[31mred", platform: "test" } });
      assert.equal(refused.status, 400); assert.equal(refused.json.reason, "control_char");
      // … but one already stored (registered before the gate, or server-side) is still stripped on the terminal
      await s.app.devices.register(require("../src/store").sha256(TOKEN_A), { id: newId(), credential: newCred(), name: "CLI laptop \u001b[31mred", platform: "test", how: "token" });
      const l = await runCli(s, ["devices"]);
      assert.equal(l.code, 0, l.err); assert.match(l.out, /CLI laptop/); assert.ok(!l.out.includes("\u001b"), "terminal escapes stripped");
      const r = await runCli(s, ["setup-key", "rotate", "--yes"]);
      assert.equal(r.code, 0, r.err); const key = /tsk_[A-Za-z0-9_-]+/.exec(r.out)[0];
      assert.equal((await s.api("GET", "/v1/data")).status, 401);
      assert.equal((await s.api("GET", "/v1/data", { token: key })).status, 200);
    } finally { await s.close(); }
  });
});
