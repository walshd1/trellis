"use strict";
/* Server identity, signed answers, device proofs, HSTS and plain-http refusal (docs/SECURITY-MODEL.md "5h. Server
   identity, signed answers and proof of possession"; src/server-key.js, src/transport-sec.js, app/lib/transport-sig.js).

   MB-01  the server key: made on first start (mode 0600), kept across restarts, the key document is signed by itself; a cluster
          node refuses to start without the shared key file (or when it is missing) and never makes one; `key init` makes it
   MB-02  rotation: `key rotate` writes a statement signed by the old and the new key that a pinned client follows;
          --compromised writes none (a pinned client stays on the old key and must ask its user)
   MB-03  every answer to the API, the pairing routes and /health carries X-Trellis-Sig over status, method, target, the
          request's nonce, the body hash and the ETag; a changed body, status, target or nonce fails; unsigned routes stay so
   MB-04  Server-Sent Events: the head is signed in stream mode, every frame carries a sig line over nonce, counter and frame
   MB-05  device proofs: a device registered with a key needs X-Trellis-Proof (valid → 200); missing, another key, another
          token, stale, replayed, another target, a changed body, a challenge that differs → 401 with the reason's code
   MB-06  policy: "enrolled" (default) lets bearer-only credentials through; "all" refuses full credentials without a key
          except to register a device; "off" ignores proofs
   MB-07  binding later: PUT /v1/devices/:id/proof-key (proven with that key) binds once; afterwards bearer use is refused,
          another key 409; Basic (CalDAV) with a bound credential is refused (no downgrade); the device list says bound;
          a credential change (PUT …/credential) keeps the key bound: the new credential needs the proof
   MB-08  HSTS: none on plain http to loopback; max-age=63072000 behind a trusted https proxy or with an https public URL;
          includeSubDomains; preload only with TRELLIS_SYNC_HSTS_PRELOAD=1
   MB-09  426 https_required for an authenticated request over plain http from a public address (through a trusted proxy
          that says http); private and loopback addresses, unauthenticated requests and TRELLIS_SYNC_ALLOW_HTTP=1 pass
   MB-10  inbound gate: well-formed X-Trellis-Proof / X-Trellis-Challenge pass, malformed ones are refused (400)
   MB-11  command line: pins on first contact (prints the fingerprint), stops (exit 3) on a changed answer, an unsigned
          answer or a new key without a rotation statement, follows a signed rotation, --trust-new-key accepts once
   SRV-AUTH-01 / CC-01  v2 answers (asked for with X-Trellis-Sig-Version: 2, offered by the key document) are bound to the
          request's credential and the epoch; older clients still get v1; a cluster node signs no epoch; the command line
          pins v2 and then refuses an answer for another credential or a v1 one
   Run: cd server && node --test test/mitm-binding.test.js */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const H = require("./helpers");
const { TOKEN_A } = H;
// these tests cover v1 answers too: v1 on (a new data directory has it off by default; test/sec-residuals.test.js SRV-AUTH-01)
const startApp = (env = {}, o) => H.startApp(Object.assign({ TRELLIS_SYNC_SIG_V1: "on" }, env), o);
const { runCli, tmpConfig } = require("./cli-helpers");
const TS = require("../vendor/transport-sig.js");
const SK = require("../src/server-key");
const { createTransportSec, isPrivateAddr } = require("../src/transport-sec");

const sha = b => crypto.createHash("sha256").update(b).digest("base64url");
const newId = () => crypto.randomBytes(16).toString("base64url");
const newCred = () => "tdv_" + crypto.randomBytes(32).toString("base64url");
const basic = tok => ({ Authorization: "Basic " + Buffer.from("me:" + tok).toString("base64") });

/** A device key pair → {spki, keyId, key}. */
function devKey() {
  const p = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const der = p.publicKey.export({ type: "spki", format: "der" });
  return { spki: der.toString("base64url"), keyId: crypto.createHash("sha256").update(der).digest().subarray(0, 16).toString("base64url"), key: p.privateKey };
}
/** X-Trellis-Proof for a request. o: t, nonce, bodyHash (override), tokenFor (sign over another token). */
function proof(k, method, target, body, token, o = {}) {
  const t = o.t != null ? o.t : Math.floor(Date.now() / 1000), nonce = o.nonce || TS.nonce();
  const bodyHash = o.bodyHash || (body == null ? TS.EMPTY : sha(Buffer.from(body)));
  const text = TS.proofText({ method, target, bodyHash, t, nonce, tokenHash: sha(Buffer.from(o.tokenFor || token)) });
  const sig = crypto.sign("sha256", Buffer.from(text), { key: k.key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return { header: TS.fmtProof({ keyId: k.keyId, t, nonce, bodyHash, sig }), nonce };
}
/** A request with a device proof. o: as proof() plus headers, sendBody (a body other than the signed one), challenge. */
async function proven(h, k, token, method, p, body, o = {}) {
  const b = body === undefined ? null : JSON.stringify(body);
  const pr = proof(k, method, p, b, token, o);
  const headers = Object.assign({ Authorization: "Bearer " + token, "X-Trellis-Proof": pr.header, "X-Trellis-Challenge": o.challenge || pr.nonce }, b != null ? { "Content-Type": "application/json" } : {}, o.headers || {});
  const res = await fetch(h.base + p, { method, headers, body: o.sendBody !== undefined ? o.sendBody : b });
  const bytes = Buffer.from(await res.arrayBuffer());
  let json = null; try { json = JSON.parse(bytes.toString("utf8")); } catch { json = null; }
  return { status: res.status, json, bytes, headers: res.headers, nonce: pr.nonce, header: pr.header };
}
/** Whether an answer verifies with the server key doc d for (method, target, nonce). o.bytes / o.status override. */
function answerOk(d, res, bytes, { method, target, nonce }) {
  const s = TS.parseSig(res.headers.get("x-trellis-sig"));
  if (!s || s.kid !== d.kid || s.mode !== "b") return false;
  return SK.verifyWith(d.publicKey, TS.respText({ kid: s.kid, status: res.status, method, target, nonce: s.nonce, t: s.t, mode: "b", bodyHash: sha(bytes), etag: res.headers.get("etag") || "" }), s.sig) && s.nonce === (nonce || null);
}
async function keyDoc(h) { const r = await fetch(h.base + "/.well-known/trellis-server-key"); return { res: r, bytes: Buffer.from(await r.arrayBuffer()) }; }
async function register(h, extra = {}, token = TOKEN_A) {
  const d = Object.assign({ id: newId(), credential: newCred(), name: "Laptop", platform: "test" }, extra);
  const r = await h.api("POST", "/v1/devices", { token, body: d });
  assert.equal(r.status, 201, r.text);
  return d;
}

describe("MB-01..02 the server identity key", () => {
  test("MB-01 made on first start with mode 0600, kept across restarts; the key document is signed by itself", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sk-"));
    try {
      const a = SK.createServerKey({ config: { dataDir: dir } });
      const k1 = a.get();
      assert.match(k1.kid, TS.RE.kid);
      const file = path.join(dir, SK.FILE);
      if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      assert.equal(SK.createServerKey({ config: { dataDir: dir } }).get().kid, k1.kid, "the same key after a restart");
      assert.equal(await TS.kidOf(k1.publicKey), k1.kid, "kid = SHA-256(SPKI)[0..16] in Node and in the lib");
      assert.equal(await TS.fingerprintOf(k1.publicKey), a.fingerprint());
      assert.equal(SK.createServerKey({ config: { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sk-")) }, canCreate: () => false }).get(), null, "a standby makes no key of its own");
      fs.chmodSync(file, 0o644);
      SK.createServerKey({ config: { dataDir: dir } }).get();
      if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600, "a loose mode is tightened");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }

    const h = await startApp();
    try {
      const nonce = TS.nonce();
      const r = await fetch(h.base + "/.well-known/trellis-server-key", { headers: { "X-Trellis-Challenge": nonce } });
      const bytes = Buffer.from(await r.arrayBuffer());
      assert.equal(r.status, 200);
      const d = JSON.parse(bytes);
      assert.equal(d.alg, "ES256"); assert.equal(d.kid, h.app.serverKey.kid()); assert.equal(d.fingerprint, h.app.serverKey.fingerprint());
      assert.ok(!("privateKey" in d) && !bytes.toString().includes("privateKey"));
      assert.ok(answerOk(d, r, bytes, { method: "GET", target: "/.well-known/trellis-server-key", nonce }));
      const feat = h.app.serverKey.document();
      assert.deepEqual(feat.previous, []); assert.deepEqual(feat.rotation, []);
    } finally { await h.close(); }
    // a cluster node refuses to start without the shared key file, or when that file is missing: one node signing with a key
    // of its own would look like an interception the moment a library moved; with the file, every node signs with the same key
    const NODE = { TRELLIS_NODE_ID: "mb-node", TRELLIS_PROXY_NODE_TOKEN: "mb-node-token-0123456789abcdef0123456789" };
    await assert.rejects(startApp(NODE), /needs TRELLIS_SYNC_SERVER_KEY_FILE/);
    const kdir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sk-cluster-")); const kf = path.join(kdir, "key.json");
    try {
      await assert.rejects(startApp(Object.assign({ TRELLIS_SYNC_SERVER_KEY_FILE: kf }, NODE)), /no server identity key at .*key init/);
      assert.ok(!fs.existsSync(kf), "a cluster node makes no key of its own");
      const made = SK.init(kf);
      assert.throws(() => SK.init(kf), /already exists/);
      const n1 = await startApp(Object.assign({ TRELLIS_SYNC_SERVER_KEY_FILE: kf }, NODE));
      const n2 = await startApp(Object.assign({ TRELLIS_SYNC_SERVER_KEY_FILE: kf }, NODE, { TRELLIS_NODE_ID: "mb-node-2" }));
      try {
        assert.equal(n1.app.serverKey.kid(), made.kid); assert.equal(n2.app.serverKey.kid(), made.kid);
        const r = await fetch(n2.base + "/.well-known/trellis-server-key");
        assert.equal(r.status, 200); assert.equal((await r.json()).fingerprint, made.fingerprint);
      } finally { await n1.close(); await n2.close(); }
    } finally { fs.rmSync(kdir, { recursive: true, force: true }); }
  });

  test("MB-02 rotation: a statement signed by both keys that a pinned client follows; --compromised writes none", async () => {
    const h = await startApp();
    try {
      const old = (await (await fetch(h.base + "/.well-known/trellis-server-key")).json());
      let out = ""; const code = SK.main(["rotate", "--file", h.app.serverKey.file, "--overlap-days", "7"], { out: s => { out += s + "\n"; }, err: s => { out += s; } });
      assert.equal(code, 0, out); assert.match(out, /new key/);
      h.app.serverKey.load();
      const nonce = TS.nonce();
      const r = await fetch(h.base + "/.well-known/trellis-server-key", { headers: { "X-Trellis-Challenge": nonce } });
      const bytes = Buffer.from(await r.arrayBuffer()); const d = JSON.parse(bytes);
      assert.notEqual(d.kid, old.kid);
      assert.ok(answerOk(d, r, bytes, { method: "GET", target: "/.well-known/trellis-server-key", nonce }), "signed by the new key");
      assert.equal(d.previous[0].kid, old.kid);
      assert.equal(d.rotation.length, 1);
      const st = d.rotation[0];
      assert.equal(st.oldKid, old.kid); assert.equal(st.newKid, d.kid);
      assert.ok(Date.parse(st.overlapUntil) - Date.now() > 6 * 86400000);
      const reached = await TS.checkRotation({ kid: old.kid, publicKey: old.publicKey }, d.rotation, Date.now());
      assert.equal(reached.kid, d.kid, "the pinned client reaches the new key");
      // forged or stale statements are not followed
      assert.equal((await TS.checkRotation(old, [Object.assign({}, st, { newPublicKey: devKey().spki })], Date.now())).kid, old.kid, "another new key");
      assert.equal((await TS.checkRotation(old, [Object.assign({}, st, { sigOld: st.sigNew })], Date.now())).kid, old.kid, "not signed by the old key");
      assert.equal((await TS.checkRotation(old, d.rotation, Date.parse(st.overlapUntil) + 1000)).kid, old.kid, "after the overlap");
      // compromised: no statement for the new key, the compromised key's statements withdrawn
      const mid = d;
      assert.equal(SK.main(["rotate", "--compromised", "--file", h.app.serverKey.file], { out: () => {}, err: () => {} }), 0);
      h.app.serverKey.load();
      const d2 = await (await fetch(h.base + "/.well-known/trellis-server-key")).json();
      assert.notEqual(d2.kid, mid.kid);
      assert.ok(!d2.rotation.some(x => x.oldKid === mid.kid || x.newKid === mid.kid), "the compromised key vouches for nothing");
      assert.equal((await TS.checkRotation(mid, d2.rotation, Date.now())).kid, mid.kid);
    } finally { await h.close(); }
  });
});

describe("MB-03..07 signed answers and device proofs", () => {
  let h, d;
  before(async () => { h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }); d = await (await fetch(h.base + "/.well-known/trellis-server-key")).json(); });
  after(() => h.close());

  test("MB-03 answers to the API, pairing and /health are signed over status, method, target, nonce, body and ETag", async () => {
    const nonce = TS.nonce();
    const get = async (p, headers = {}, method = "GET", body) => { const r = await fetch(h.base + p, { method, headers: Object.assign({ "X-Trellis-Challenge": nonce }, headers), body }); return { r, bytes: Buffer.from(await r.arrayBuffer()) }; };
    let { r, bytes } = await get("/v1/tasks?limit=50", { Authorization: "Bearer " + TOKEN_A });
    assert.equal(r.status, 200);
    assert.ok(answerOk(d, r, bytes, { method: "GET", target: "/v1/tasks?limit=50", nonce }), "an authenticated answer");
    assert.ok(!answerOk(d, r, Buffer.concat([bytes, Buffer.from(" ")]), { method: "GET", target: "/v1/tasks?limit=50", nonce }), "a changed body fails");
    assert.ok(!answerOk(d, r, bytes, { method: "GET", target: "/v1/tasks", nonce }), "another target fails");
    assert.ok(!answerOk(d, r, bytes, { method: "POST", target: "/v1/tasks?limit=50", nonce }), "another method fails");
    assert.ok(!answerOk(d, r, bytes, { method: "GET", target: "/v1/tasks?limit=50", nonce: TS.nonce() }), "another nonce (a replayed answer) fails");
    const fake = { status: 500, headers: r.headers };
    assert.ok(!answerOk(d, fake, bytes, { method: "GET", target: "/v1/tasks?limit=50", nonce }), "another status fails");
    ({ r, bytes } = await get("/v1/tasks", {}));
    assert.equal(r.status, 401); assert.ok(answerOk(d, r, bytes, { method: "GET", target: "/v1/tasks", nonce }), "a refusal is signed too");
    ({ r, bytes } = await get("/health"));
    assert.ok(answerOk(d, r, bytes, { method: "GET", target: "/health", nonce }), "/health");
    ({ r, bytes } = await get("/v1/devices/pair-request", { "Content-Type": "application/json" }, "POST", JSON.stringify({ name: "Phone", platform: "test" })));
    assert.ok(r.status < 500, String(r.status));
    assert.ok(answerOk(d, r, bytes, { method: "POST", target: "/v1/devices/pair-request", nonce }), "the pairing route (" + r.status + ")");
    // an ETag is covered
    const c = await h.api("POST", "/v1/tasks", { body: { title: "signed" } });
    ({ r, bytes } = await get("/v1/tasks/" + c.json.id, { Authorization: "Bearer " + TOKEN_A }));
    assert.ok(r.headers.get("etag"), "this answer has an ETag");
    assert.ok(answerOk(d, r, bytes, { method: "GET", target: "/v1/tasks/" + c.json.id, nonce }));
    const swapped = { status: r.status, headers: new Headers([...r.headers].map(([k, v]) => [k, k === "etag" ? '"other"' : v])) };
    assert.ok(!answerOk(d, swapped, bytes, { method: "GET", target: "/v1/tasks/" + c.json.id, nonce }), "a changed ETag fails");
    // no challenge: n=-
    const plain = await fetch(h.base + "/health");
    assert.equal(TS.parseSig(plain.headers.get("x-trellis-sig")).nonce, null);
    // the web app and the admin page are not API answers
    assert.equal((await fetch(h.base + "/")).headers.get("x-trellis-sig"), null);
    // the capture address is made by the app (signed); the mail webhook a mail service posts to is not
    const ei = await fetch(h.base + "/v1/email-in", { method: "POST", headers: { Authorization: "Bearer " + TOKEN_A } });
    assert.equal(ei.status, 201); assert.ok(TS.parseSig(ei.headers.get("x-trellis-sig")), "POST /v1/email-in is signed");
    const hook = await fetch(h.base + "/v1/email-in/tmail_doesnotexist000000", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{\"subject\":\"x\"}" });
    assert.equal(hook.headers.get("x-trellis-sig"), null, "the mail webhook is not");
    // CORS lets a browser read the signature and send the proof
    const c2 = await startApp({ TRELLIS_SYNC_CORS_ORIGINS: "https://app.example" });
    try {
      const pre = await fetch(c2.base + "/v1/tasks", { method: "OPTIONS", headers: { Origin: "https://app.example", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-trellis-proof,x-trellis-challenge" } });
      assert.match(String(pre.headers.get("access-control-allow-headers")), /X-Trellis-Proof, X-Trellis-Challenge/);
      const g = await fetch(c2.base + "/v1/tasks", { headers: { Origin: "https://app.example", Authorization: "Bearer " + TOKEN_A } });
      assert.match(String(g.headers.get("access-control-expose-headers")), /X-Trellis-Sig/);
    } finally { await c2.close(); }
  });

  test("MB-04 Server-Sent Events: a signed head in stream mode and a signed, counted frame each", async () => {
    const nonce = TS.nonce();
    const frames = await new Promise((resolve, reject) => {
      const u = new URL(h.base + "/v1/events");
      const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname, headers: { Authorization: "Bearer " + TOKEN_A, "X-Trellis-Challenge": nonce } }, res => {
        const sig = TS.parseSig(res.headers["x-trellis-sig"]);
        let buf = ""; const out = [];
        res.setEncoding("utf8");
        res.on("data", c => { buf += c; const s = TS.splitFrames(buf); buf = s.rest; out.push(...s.frames.filter(Boolean)); if (out.length >= 1) { req.destroy(); resolve({ sig, status: res.statusCode, out, etag: res.headers.etag }); } });
        // trigger a second frame
        setTimeout(() => h.api("POST", "/v1/tasks", { body: { title: "event" } }).catch(() => {}), 50);
      });
      req.on("error", e => { if (!/aborted|socket hang up/.test(e.message)) reject(e); });
    });
    assert.equal(frames.status, 200);
    assert.equal(frames.sig.mode, "s"); assert.equal(frames.sig.nonce, nonce);
    assert.ok(SK.verifyWith(d.publicKey, TS.respText({ kid: d.kid, status: 200, method: "GET", target: "/v1/events", nonce, t: frames.sig.t, mode: "s", etag: frames.etag || "" }), frames.sig.sig), "the head");
    const f = TS.frameSig(frames.out[0]);
    assert.ok(f.sig, "the frame carries a sig line");
    assert.ok(SK.verifyWith(d.publicKey, TS.sseText({ kid: d.kid, nonce, seq: 1, frameHash: sha(Buffer.from(f.body)) }), f.sig), "frame 1");
    assert.ok(!SK.verifyWith(d.publicKey, TS.sseText({ kid: d.kid, nonce, seq: 2, frameHash: sha(Buffer.from(f.body)) }), f.sig), "the counter is covered (no reordering, no replay)");
    assert.ok(!SK.verifyWith(d.publicKey, TS.sseText({ kid: d.kid, nonce, seq: 1, frameHash: sha(Buffer.from(f.body + "x")) }), f.sig), "the frame is covered");
  });

  test("MB-05 a device with a key needs a valid proof; each failure is refused with its code", async () => {
    const k = devKey();
    const dev = await register(h, { proofKey: k.spki });
    let r = await proven(h, k, dev.credential, "GET", "/v1/devices");
    assert.equal(r.status, 200, r.bytes.toString());
    assert.equal(r.json.devices.find(x => x.id === dev.id).bound, true);
    assert.ok(answerOk(d, r, r.bytes, { method: "GET", target: "/v1/devices", nonce: r.nonce }), "the answer echoes the proof's nonce");
    const nope = async (res, code, msg) => { assert.equal(res.status, 401, msg + ": " + (res.bytes || res.text)); assert.equal((res.json || {}).code, code, msg); };
    await nope(await h.api("GET", "/v1/devices", { token: dev.credential }), "proof_required", "bearer only");
    await nope(await proven(h, devKey(), dev.credential, "GET", "/v1/devices"), "proof_invalid", "another key");
    const k2 = Object.assign({}, devKey(), { keyId: k.keyId });
    await nope(await proven(h, k2, dev.credential, "GET", "/v1/devices"), "proof_invalid", "another key claiming this key id");
    await nope(await proven(h, k, dev.credential, "GET", "/v1/devices", undefined, { tokenFor: newCred() }), "proof_invalid", "signed over another token");
    const stale = await proven(h, k, dev.credential, "GET", "/v1/devices", undefined, { t: Math.floor(Date.now() / 1000) - 600 });
    await nope(stale, "proof_stale", "ten minutes old"); assert.ok(Number.isInteger(stale.json.serverTime));
    await nope(await proven(h, k, dev.credential, "GET", "/v1/devices", undefined, { t: Math.floor(Date.now() / 1000) + 600 }), "proof_stale", "from the future");
    const within = await proven(h, k, dev.credential, "GET", "/v1/devices", undefined, { t: Math.floor(Date.now() / 1000) - 100 });
    assert.equal(within.status, 200, "inside the ±120 s window");
    // replay: the same header again
    const once = proof(k, "GET", "/v1/devices", null, dev.credential);
    const send = () => fetch(h.base + "/v1/devices", { headers: { Authorization: "Bearer " + dev.credential, "X-Trellis-Proof": once.header } }).then(async x => ({ status: x.status, json: await x.json() }));
    assert.equal((await send()).status, 200);
    await nope(await send(), "proof_replayed", "the same proof twice");
    // another target (a proof for a read used on a write)
    const pr = proof(k, "GET", "/v1/devices", null, dev.credential);
    const other = await fetch(h.base + "/v1/tasks", { headers: { Authorization: "Bearer " + dev.credential, "X-Trellis-Proof": pr.header } });
    assert.equal(other.status, 401); assert.equal((await other.json()).code, "proof_invalid");
    // body: the signed one works, another is refused before the handler acts
    r = await proven(h, k, dev.credential, "POST", "/v1/tasks", { title: "proven" });
    assert.equal(r.status, 201, r.bytes.toString());
    const proven0 = (await h.api("GET", "/v1/tasks?limit=50")).json.tasks.filter(t => t.title === "proven").length; // (titles: MB-04 posts "event" on a timer)
    r = await proven(h, k, dev.credential, "POST", "/v1/tasks", { title: "proven" }, { sendBody: JSON.stringify({ title: "evil!!" }) });
    await nope(r, "proof_body", "a changed body");
    const after = (await h.api("GET", "/v1/tasks?limit=50")).json.tasks;
    assert.ok(!after.some(t => t.title === "evil!!") && after.filter(t => t.title === "proven").length === proven0, "no task was made from the changed body");
    r = await proven(h, k, dev.credential, "GET", "/v1/devices", undefined, { sendBody: undefined, bodyHash: sha(Buffer.from("x")) });
    await nope(r, "proof_invalid", "a proof over a body the request lacks");
    await nope(await proven(h, k, dev.credential, "GET", "/v1/devices", undefined, { challenge: TS.nonce() }), "proof_invalid", "challenge ≠ proof nonce");
    // a bad key at registration
    const bad = await h.api("POST", "/v1/devices", { body: { id: newId(), credential: newCred(), name: "X", platform: "t", proofKey: crypto.generateKeyPairSync("ec", { namedCurve: "secp384r1" }).publicKey.export({ type: "spki", format: "der" }).toString("base64url") } });
    assert.equal(bad.status, 400); assert.equal(bad.json.code, "bad_proof_key");
  });

  test("MB-07 binding later, once; then no bearer use and no Basic downgrade", async () => {
    const dev = await register(h);
    assert.equal((await h.api("PROPFIND", "/dav/", { token: null, headers: Object.assign({ Depth: "0" }, basic(dev.credential)) })).status, 207, "Basic works while bearer-only");
    let list = (await h.api("GET", "/v1/devices", { token: dev.credential })).json.devices;
    assert.equal(list.find(x => x.id === dev.id).bound, false);
    const k = devKey();
    // the binding request must be proven with the key it registers
    let r = await h.api("PUT", `/v1/devices/${dev.id}/proof-key`, { token: dev.credential, body: { proofKey: k.spki } });
    assert.equal(r.status, 401, r.text); assert.equal(r.json.code, "proof_invalid", "no proof with the key it registers");
    r = await proven(h, devKey(), dev.credential, "PUT", `/v1/devices/${dev.id}/proof-key`, { proofKey: k.spki });
    assert.equal(r.status, 401, "proven with another key");
    const other = await register(h);
    r = await proven(h, k, other.credential, "PUT", `/v1/devices/${dev.id}/proof-key`, { proofKey: k.spki });
    assert.equal(r.status, 403, "only the device itself");
    r = await proven(h, k, dev.credential, "PUT", `/v1/devices/${dev.id}/proof-key`, { proofKey: k.spki });
    assert.equal(r.status, 200, r.bytes.toString()); assert.equal(r.json.keyId, k.keyId);
    assert.equal((await h.api("GET", "/v1/devices", { token: dev.credential })).json.code, "proof_required", "no bearer use any more");
    assert.equal((await h.api("PROPFIND", "/dav/", { token: null, headers: Object.assign({ Depth: "0" }, basic(dev.credential)) })).status, 401, "no Basic downgrade");
    assert.equal((await h.api("PROPFIND", "/dav/", { token: dev.credential, headers: { Depth: "0" } })).status, 401, "CalDAV Bearer without proof");
    r = await proven(h, k, dev.credential, "PUT", `/v1/devices/${dev.id}/proof-key`, { proofKey: k.spki });
    assert.equal(r.status, 200); assert.equal(r.json.already, true);
    const k3 = devKey();
    r = await proven(h, k, dev.credential, "PUT", `/v1/devices/${dev.id}/proof-key`, { proofKey: k3.spki });
    assert.equal(r.status, 409); assert.equal(r.json.code, "key_exists");
    list = (await proven(h, k, dev.credential, "GET", "/v1/devices")).json.devices;
    assert.equal(list.find(x => x.id === dev.id).bound, true);
    // a credential change (key rotation, newer key generation) keeps the device key: the new credential needs its proof
    const cred2 = newCred();
    r = await proven(h, k, dev.credential, "PUT", `/v1/devices/${dev.id}/credential`, { credential: cred2 });
    assert.equal(r.status, 200, r.bytes.toString());
    assert.equal((await h.api("GET", "/v1/devices", { token: cred2 })).json.code, "proof_required", "the new credential alone is not enough");
    r = await proven(h, k, cred2, "GET", "/v1/devices");
    assert.equal(r.status, 200, r.bytes.toString()); assert.equal(r.json.devices.find(x => x.id === dev.id).bound, true);
    assert.equal((await proven(h, k, dev.credential, "GET", "/v1/devices")).status, 401, "the old credential is gone");
  });
});

describe("MB-06 proof policy", () => {
  test("MB-06 all: full credentials without a key are refused except to register; off: proofs ignored", async () => {
    const h = await startApp({ TRELLIS_SYNC_REQUIRE_PROOF: "all" });
    try {
      let r = await h.api("GET", "/v1/tasks");
      assert.equal(r.status, 401); assert.equal(r.json.code, "proof_required");
      const k = devKey();
      const dev = await register(h, { proofKey: k.spki }); // the library token may still register a device
      assert.equal((await proven(h, k, dev.credential, "GET", "/v1/tasks")).status, 200);
      const legacy = await register(h);
      assert.equal((await h.api("GET", "/v1/tasks", { token: legacy.credential })).json.code, "proof_required", "a device without a key");
      const kk = devKey();
      r = await proven(h, kk, legacy.credential, "PUT", `/v1/devices/${legacy.id}/proof-key`, { proofKey: kk.spki });
      assert.equal(r.status, 200, "it may bind a key under all");
      assert.equal((await proven(h, kk, legacy.credential, "GET", "/v1/tasks")).status, 200);
    } finally { await h.close(); }
    const o = await startApp({ TRELLIS_SYNC_REQUIRE_PROOF: "off" });
    try {
      const k = devKey();
      const dev = await register(o, { proofKey: k.spki });
      assert.equal((await o.api("GET", "/v1/tasks", { token: dev.credential })).status, 200, "off: bearer use of a bound credential");
    } finally { await o.close(); }
    assert.throws(() => require("../src/config").loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_REQUIRE_PROOF: "sometimes" }));
  });
});

describe("MB-08..10 transport", () => {
  test("MB-08 HSTS by transport and configuration", async () => {
    let h = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1" });
    try {
      assert.equal((await fetch(h.base + "/health")).headers.get("strict-transport-security"), null, "plain http to loopback");
      assert.equal((await fetch(h.base + "/health", { headers: { "X-Forwarded-Proto": "https" } })).headers.get("strict-transport-security"), "max-age=63072000", "a trusted https proxy");
    } finally { await h.close(); }
    h = await startApp();
    try { assert.equal((await fetch(h.base + "/health", { headers: { "X-Forwarded-Proto": "https" } })).headers.get("strict-transport-security"), null, "an untrusted proxy's word does not count"); } finally { await h.close(); }
    h = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.com" });
    try { assert.equal((await fetch(h.base + "/health")).headers.get("strict-transport-security"), "max-age=63072000", "an https public address"); } finally { await h.close(); }
    h = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.com", TRELLIS_SYNC_HSTS_PRELOAD: "1" });
    try { assert.equal((await fetch(h.base + "/health")).headers.get("strict-transport-security"), "max-age=63072000; includeSubDomains; preload"); } finally { await h.close(); }
  });

  test("MB-09 426 for authenticated plain http from a public address; private, unauthenticated and ALLOW_HTTP pass", async () => {
    const h = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1" });
    try {
      const at = (ip, proto, headers = {}) => fetch(h.base + "/v1/tasks", { headers: Object.assign({ "X-Forwarded-For": ip, "X-Forwarded-Proto": proto, Authorization: "Bearer " + TOKEN_A }, headers) });
      let r = await at("8.8.8.8", "http");
      assert.equal(r.status, 426); const j = await r.json(); assert.equal(j.code, "https_required"); assert.match(r.headers.get("upgrade"), /TLS/);
      assert.ok(!JSON.stringify(j).includes(TOKEN_A));
      assert.equal((await at("8.8.8.8", "https")).status, 200, "https through the proxy");
      for (const ip of ["192.168.1.5", "10.1.2.3", "172.20.0.1", "100.100.1.1", "fd00::1", "127.0.0.1"]) assert.equal((await at(ip, "http")).status, 200, ip);
      assert.equal((await fetch(h.base + "/health", { headers: { "X-Forwarded-For": "8.8.8.8", "X-Forwarded-Proto": "http" } })).status, 200, "no credentials: not refused");
      r = await fetch(h.base + "/v1/devices/pair-request", { method: "POST", headers: { "X-Forwarded-For": "8.8.8.8", "X-Forwarded-Proto": "http", "Content-Type": "application/json" }, body: "{}" });
      assert.equal(r.status, 426, "pairing over public plain http");
    } finally { await h.close(); }
    const a = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_ALLOW_HTTP: "1" });
    try { assert.equal((await fetch(a.base + "/v1/tasks", { headers: { "X-Forwarded-For": "8.8.8.8", "X-Forwarded-Proto": "http", Authorization: "Bearer " + TOKEN_A } })).status, 200); } finally { await a.close(); }
    for (const [ip, priv] of [["8.8.8.8", false], ["::ffff:10.0.0.1", true], ["fe80::1%eth0", true], ["2001:db8::1", false], ["172.32.0.1", false], ["100.63.0.1", false]]) assert.equal(isPrivateAddr(ip), priv, ip);
    const ts = createTransportSec({ config: { host: "0.0.0.0", publicUrl: "", trustProxy: false }, serverKey: { get: () => null } });
    assert.match(ts.startupWarning(), /426/);
    assert.match(createTransportSec({ config: { host: "0.0.0.0", allowHttp: true }, serverKey: { get: () => null } }).startupWarning(), /ALLOW_HTTP/);
    assert.equal(createTransportSec({ config: { host: "127.0.0.1" }, serverKey: { get: () => null } }).startupWarning(), null);
  });

  test("MB-10 the inbound gate checks the new headers' shapes", async () => {
    const h = await startApp();
    try {
      const k = devKey();
      const good = proof(k, "GET", "/health", null, TOKEN_A);
      assert.equal((await fetch(h.base + "/health", { headers: { "X-Trellis-Proof": good.header, "X-Trellis-Challenge": good.nonce } })).status, 200, "well formed");
      for (const bad of ["v2;" + good.header.slice(3), good.header + "x", good.header.replace(/;s=.*/, ";s=short"), good.header.replace(/k=[^;]+/, "k=../../etc")]) {
        const r = await fetch(h.base + "/health", { headers: { "X-Trellis-Proof": bad } });
        assert.equal(r.status, 400, bad);
      }
      for (const bad of ["short", "a".repeat(65), "has space in it padding", "x/y_zzzzzzzzzzzzzzzz"]) assert.equal((await fetch(h.base + "/health", { headers: { "X-Trellis-Challenge": bad } })).status, 400, bad);
    } finally { await h.close(); }
  });
});

describe("MB-11 command line pinning", () => {
  let h, cfg;
  before(async () => { h = await startApp(); cfg = tmpConfig(); await h.api("POST", "/v1/tasks", { body: { title: "pinned" } }); });
  after(() => h.close());

  test("MB-11 pins on first contact, stops on tampering, follows a signed rotation, --trust-new-key", async () => {
    let r = await runCli(h, ["list"], { config: cfg });
    assert.equal(r.code, 0, r.err);
    assert.ok((r.err + r.out).includes(h.app.serverKey.fingerprint()), "prints the fingerprint it pinned");
    const pins = JSON.parse(fs.readFileSync(path.join(cfg, "pins.json"), "utf8"));
    assert.equal(Object.values(pins)[0].kid, h.app.serverKey.kid());
    if (process.platform !== "win32") assert.equal(fs.statSync(path.join(cfg, "pins.json")).mode & 0o777, 0o600);
    assert.equal((await runCli(h, ["list"], { config: cfg })).code, 0, "pinned and signed");
    // a tampering proxy: the body changed on the way
    const tamper = async (u, init) => { const res = await fetch(u, init); const t = await res.text(); return new Response(t.replace(/\}$/, ',"x":1}') || t, { status: res.status, headers: res.headers }); };
    r = await runCli(h, ["list"], { config: cfg, fetchImpl: tamper });
    assert.equal(r.code, 3, r.err); assert.match(r.err, /does not match its signature/);
    // a proxy that strips the signature
    const strip = async (u, init) => { const res = await fetch(u, init); const hd = new Headers(res.headers); hd.delete("x-trellis-sig"); return new Response(await res.arrayBuffer(), { status: res.status, headers: hd }); };
    r = await runCli(h, ["list"], { config: cfg, fetchImpl: strip });
    assert.equal(r.code, 3); assert.match(r.err, /not signed/);
    // the cluster proxy's own unsigned 503 (a library moving): an error, not a stop, and its body is not shown
    const busy = async (u, init) => (u.includes("/.well-known/") ? fetch(u, init) : new Response('{"error":"INJECTED"}', { status: 503, headers: { "content-type": "application/json" } }));
    r = await runCli(h, ["list"], { config: cfg, fetchImpl: busy });
    assert.equal(r.code, 1, r.err); assert.match(r.err, /busy or unavailable \(HTTP 503\)/); assert.ok(!r.err.includes("INJECTED"));
    // an interceptor with a key of its own, re-signing everything
    const fake = SK.createServerKey({ config: { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mitm-")) } });
    const resign = async (u, init) => {
      const res = await fetch(u, init); const bytes = Buffer.from(await res.arrayBuffer()); const hd = new Headers(res.headers);
      const url = new URL(u); const k = fake.get(); const nonce = (init.headers || {})["X-Trellis-Challenge"]; const t = Math.floor(Date.now() / 1000);
      let body = bytes;
      if (url.pathname === "/.well-known/trellis-server-key") body = Buffer.from(JSON.stringify(fake.document()));
      const text = TS.respText({ kid: k.kid, status: res.status, method: init.method || "GET", target: url.pathname + url.search, nonce, t, mode: "b", bodyHash: sha(body), etag: hd.get("etag") || "" });
      hd.set("x-trellis-sig", TS.fmtSig({ kid: k.kid, t, nonce, mode: "b", sig: SK.signWith(k.key, text) })); hd.delete("content-length");
      return new Response(body, { status: res.status, headers: hd });
    };
    r = await runCli(h, ["list"], { config: cfg, fetchImpl: resign });
    assert.equal(r.code, 3, r.err); assert.match(r.err, /identity key changed/); assert.ok(r.err.includes(h.app.serverKey.fingerprint()) && r.err.includes(fake.fingerprint()), "both fingerprints");
    assert.match(r.err, /--trust-new-key/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(cfg, "pins.json"), "utf8"))[h.base].kid, h.app.serverKey.kid(), "the pin is unchanged");
    // a signed rotation is followed without asking
    const oldFp = h.app.serverKey.fingerprint();
    SK.rotate(h.app.serverKey.file, { overlapDays: 7 }); h.app.serverKey.load();
    r = await runCli(h, ["list"], { config: cfg });
    assert.equal(r.code, 0, r.err); assert.match(r.err + r.out, /rotated/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(cfg, "pins.json"), "utf8"))[h.base].kid, h.app.serverKey.kid());
    assert.notEqual(h.app.serverKey.fingerprint(), oldFp);
    // replaced as compromised: no statement → stop, then --trust-new-key once
    SK.rotate(h.app.serverKey.file, { compromised: true }); h.app.serverKey.load();
    r = await runCli(h, ["list"], { config: cfg });
    assert.equal(r.code, 3, r.err); assert.match(r.err, /identity key changed/);
    r = await runCli(h, ["--trust-new-key", "list"], { config: cfg });
    assert.equal(r.code, 0, r.err); assert.match(r.err + r.out, /Trusting the server's new identity key/);
    assert.equal((await runCli(h, ["list"], { config: cfg })).code, 0, "the new pin holds");
  });
});

describe("SRV-AUTH-01 / CC-01 answers bound to the credential, signed epoch", () => {
  let h;
  before(async () => { h = await startApp(); await h.api("POST", "/v1/tasks", { body: { title: "bound" } }); });
  after(() => h.close());
  /** GET p with token, asking for v2 unless v1 → {res, bytes, nonce, s}. */
  async function get(p, token, v1) {
    const nonce = TS.nonce();
    const res = await fetch(h.base + p, { headers: Object.assign({ Authorization: "Bearer " + token, "X-Trellis-Challenge": nonce }, v1 ? {} : { "X-Trellis-Sig-Version": "2" }) });
    return { res, bytes: Buffer.from(await res.arrayBuffer()), nonce, s: TS.parseSig(res.headers.get("x-trellis-sig")) };
  }
  const text = (a, o) => TS.respText(Object.assign({ v: a.s.v, kid: a.s.kid, status: a.res.status, method: "GET", target: "/v1/data", nonce: a.nonce, t: a.s.t, mode: "b", bodyHash: sha(a.bytes), etag: a.res.headers.get("etag") || "", cred: sha(Buffer.from(TOKEN_A)), epoch: a.res.headers.get("x-trellis-epoch") }, o || {}));

  test("SRV-AUTH-01 a v2 answer verifies only for the credential that asked; older clients still get v1; the key document offers v2", async () => {
    const d = JSON.parse((await keyDoc(h)).bytes);
    assert.equal(d.sig, 2);
    const a = await get("/v1/data", TOKEN_A);
    assert.equal(a.res.status, 200); assert.equal(a.s.v, 2);
    assert.ok(SK.verifyWith(d.publicKey, text(a), a.s.sig), "bound to TOKEN_A's hash and the epoch");
    assert.ok(!SK.verifyWith(d.publicKey, text(a, { cred: sha(Buffer.from("token-bravo-0123456789abcdef")) }), a.s.sig), "not valid for another credential");
    assert.ok(!SK.verifyWith(d.publicKey, text(a, { cred: null }), a.s.sig), "nor for no credential");
    assert.ok(!SK.verifyWith(d.publicKey, text(a, { v: 1 }), a.s.sig), "a v2 signature is no v1 one");
    const old = await get("/v1/data", TOKEN_A, true);
    assert.equal(old.s.v, 1, "a request without X-Trellis-Sig-Version (an older client) gets v1");
    assert.ok(answerOk(d, old.res, old.bytes, { method: "GET", target: "/v1/data", nonce: old.nonce }));
    // the inbound gate takes the request header's shape
    assert.equal((await fetch(h.base + "/health", { headers: { "X-Trellis-Sig-Version": "two" } })).status, 400);
  });
  test("CC-01 the epoch is under the v2 signature; a cluster node (whose proxy drops the header) signs none", async () => {
    const d = JSON.parse((await keyDoc(h)).bytes);
    const a = await get("/v1/data", TOKEN_A);
    assert.equal(a.res.headers.get("x-trellis-epoch"), "0");
    assert.ok(SK.verifyWith(d.publicKey, text(a), a.s.sig));
    assert.ok(!SK.verifyWith(d.publicKey, text(a, { epoch: "999999999999999" }), a.s.sig), "a changed epoch fails");
    // a cluster node: the epoch header is dropped before signing (the routing proxy never passes it on)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-cc01-"));
    const serverKey = SK.createServerKey({ config: { dataDir: dir } });
    const tsec = createTransportSec({ config: { cluster: { nodeId: "n1" } }, serverKey });
    const srv = http.createServer((req, res) => { res.setHeader("X-Trellis-Epoch", "3"); tsec.signAnswers(req, res); res.writeHead(200, { "Content-Type": "application/json", "X-Trellis-Epoch": "3" }); res.end("{}"); });
    await new Promise(r => srv.listen(0, "127.0.0.1", r));
    try {
      const nonce = TS.nonce();
      const r = await fetch(`http://127.0.0.1:${srv.address().port}/v1/data`, { headers: { Authorization: "Bearer x", "X-Trellis-Challenge": nonce, "X-Trellis-Sig-Version": "2" } });
      const bytes = Buffer.from(await r.arrayBuffer()); const s = TS.parseSig(r.headers.get("x-trellis-sig"));
      assert.equal(r.headers.get("x-trellis-epoch"), null);
      const k = serverKey.get();
      assert.ok(SK.verifyWith(k.publicKey, TS.respText({ v: 2, kid: k.kid, status: 200, method: "GET", target: "/v1/data", nonce, t: s.t, mode: "b", bodyHash: sha(bytes), etag: "", cred: sha(Buffer.from("x")), epoch: null }), s.sig));
    } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test("SRV-AUTH-01 command line: pins v2, stops on an answer for another credential, never takes v1 again", async () => {
    const cfg = tmpConfig();
    let r = await runCli(h, ["list"], { config: cfg });
    assert.equal(r.code, 0, r.err);
    assert.equal(JSON.parse(fs.readFileSync(path.join(cfg, "pins.json"), "utf8"))[h.base].b, true);
    const swap = async (u, init) => fetch(u, Object.assign({}, init, { headers: Object.assign({}, init.headers, { Authorization: "Bearer token-bravo-0123456789abcdef" }) }));
    r = await runCli(h, ["list"], { config: cfg, fetchImpl: swap });
    assert.equal(r.code, 3, r.err); assert.match(r.err, /does not match its signature/);
    const down = async (u, init) => { const hd = Object.assign({}, init.headers, { Authorization: "Bearer token-bravo-0123456789abcdef" }); delete hd["X-Trellis-Sig-Version"]; return fetch(u, Object.assign({}, init, { headers: hd })); };
    r = await runCli(h, ["list"], { config: cfg, fetchImpl: down });
    assert.equal(r.code, 3, r.err);
    // a pin made before the server offered v2 learns it from the key document
    const pins = JSON.parse(fs.readFileSync(path.join(cfg, "pins.json"), "utf8")); delete pins[h.base].b; fs.writeFileSync(path.join(cfg, "pins.json"), JSON.stringify(pins));
    assert.equal((await runCli(h, ["list"], { config: cfg })).code, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(cfg, "pins.json"), "utf8"))[h.base].b, true);
  });
});
