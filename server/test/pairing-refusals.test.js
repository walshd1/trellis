/* Device pairing refusals, one case per reason (src/devices.js pairRoute and the new device's side), for the clean code
   audit's item on the server's long handlers: before the pairing callbacks are split up, each refusal is pinned by its
   status, its code and its message, and each case checks that the request did not move (the state both sides read
   afterwards is the one before) and that no device was added.
   PRF-01 every step out of turn, at every state of a request, is refused with pair_state naming the state
   PRF-02 malformed steps: an unknown step on either side, a commit, nonce or box of the wrong shape, a pub that is no key;
          a code no request has (pair_code)
   PRF-03 who may do what: an API token cannot claim, a device cannot make a setup key (devices_forbidden), no one but the
          device itself binds or replaces its credential (devices_forbidden)
   PRF-04 deny: the approver can deny at every waiting state (claimed to approved), after which the new device cannot
          go on; a second deny is refused with pair_state (it used to be accepted in any state)
   The accepted flow and the other failures (mismatch, deny, expiry, limits) are in test/devices.test.js (DV-05, DV-06).
   Run: cd server && node --test test/pairing-refusals.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");
const { commitOf } = require("../src/devices");

const newId = () => crypto.randomBytes(16).toString("base64url");
const newCred = () => "tdv_" + crypto.randomBytes(32).toString("base64url");
const pub = () => crypto.createECDH("prime256v1").generateKeys().toString("base64url");
const b64 = () => crypto.randomBytes(32).toString("base64url");

describe("device pairing refusals", () => {
  let h, approver;
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_PAIR_STEP_MAX: "1000", TRELLIS_SYNC_PAIR_POLL_MAX: "1000", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
    approver = { id: newId(), credential: newCred(), name: "Approver", platform: "test" };
    assert.equal((await h.api("POST", "/v1/devices", { body: approver })).status, 201);
  });
  after(() => h.close());
  const devices = async () => JSON.stringify((await h.api("GET", "/v1/devices")).json.devices.map(d => d.id).sort());

  /** A pairing request and both sides' calls. */
  async function request() {
    const pubN = pub(), pubA = pub();
    const r = await h.api("POST", "/v1/devices/pair-request", { token: null, body: { pub: pubN, name: "Phone", platform: "android" } });
    assert.equal(r.status, 201, r.text);
    const { id, secret, code } = r.json;
    const N = (method, body) => h.api(method, "/v1/devices/pair-request/" + id, { token: null, headers: { "X-Pair-Secret": secret }, body });
    const A = (method, body) => h.api(method, "/v1/devices/pair/" + id, { token: approver.credential, body });
    return { id, code, pubN, pubA, N, A, nN: b64() };
  }
  /** Checks one refusal: status, code, message; the request's state on both sides and the device list are unchanged. */
  async function refuses(p, name, call, { status, code, msg, state }) {
    const before = { n: (await p.N("GET")).json, d: await devices() };
    const r = await call();
    const what = name + " → " + r.status + " " + r.text.slice(0, 160);
    assert.equal(r.status, status, what);
    assert.equal(r.json && r.json.code, code, what);
    if (msg) assert.match(r.json.error, msg, what);
    if (state) assert.equal(r.json.state, state, what);
    const after = (await p.N("GET")).json;
    if (before.n && before.n.state) assert.equal(after.state, before.n.state, name + ": the request did not move");
    assert.equal(await devices(), before.d, name + ": no device was added");
  }
  const outOfTurn = state => ({ status: 409, code: "pair_state", msg: new RegExp(`not expected now \\(the request is ${state}\\)`), state });

  test("PRF-01 every step out of turn is refused with pair_state, at every state", async () => {
    const p = await request();
    const steps = {
      commit: () => p.N("POST", { step: "commit", commit: commitOf(p.pubN, p.pubA, p.nN) }),
      reveal: () => p.N("POST", { step: "reveal", nonce: p.nN }),
      complete: () => p.N("POST", { step: "complete", id: newId(), credential: newCred() }),
      nonce: () => p.A("POST", { step: "nonce", nonce: b64() }),
      approve: () => p.A("POST", { step: "approve", box: { iv: "aXY", ct: "Y3Q" } }),
    };
    // open: the approver has not claimed it, so only the new device's steps can be tried
    for (const s of ["commit", "reveal", "complete"]) await refuses(p, "open: " + s, steps[s], outOfTurn("open"));
    assert.equal((await h.api("POST", "/v1/devices/pair/claim", { token: approver.credential, body: { code: p.code, pub: p.pubA } })).status, 200);
    const order = [["claimed", "commit"], ["committed", "nonce"], ["nonce", "reveal"], ["revealed", "approve"], ["approved", null]];
    for (const [state, next] of order) {
      for (const s of Object.keys(steps).filter(x => x !== next && !(state === "approved" && x === "complete"))) await refuses(p, state + ": " + s, steps[s], outOfTurn(state));
      if (next) { const r = await steps[next](); assert.equal(r.status, 200, next + ": " + r.text); }
    }
    const done = await steps.complete(); assert.equal(done.status, 201, "the right step at the end still works: " + done.text);
  });

  test("PRF-04 deny at every waiting state, and not twice", async () => {
    const order = [["claimed", null], ["committed", "commit"], ["nonce", "nonce"], ["revealed", "reveal"], ["approved", "approve"]];
    for (let i = 0; i < order.length; i++) {
      const p = await request();
      const go = {
        commit: () => p.N("POST", { step: "commit", commit: commitOf(p.pubN, p.pubA, p.nN) }),
        nonce: () => p.A("POST", { step: "nonce", nonce: b64() }),
        reveal: () => p.N("POST", { step: "reveal", nonce: p.nN }),
        approve: () => p.A("POST", { step: "approve", box: { iv: "aXY", ct: "Y3Q" } }),
      };
      assert.equal((await h.api("POST", "/v1/devices/pair/claim", { token: approver.credential, body: { code: p.code, pub: p.pubA } })).status, 200);
      for (let j = 1; j <= i; j++) { const r = await go[order[j][1]](); assert.equal(r.status, 200, order[j][1] + ": " + r.text); }
      const state = order[i][0];
      assert.equal((await p.N("GET")).json.state, state);
      const d = await p.A("POST", { step: "deny" });
      assert.equal(d.status, 200, state + ": deny → " + d.text);
      assert.equal((await p.N("GET")).json.state, "denied", state + ": the new device sees denied");
      await refuses(p, state + ": deny again", () => p.A("POST", { step: "deny" }), outOfTurn("denied"));
      await refuses(p, state + ": complete after deny", () => p.N("POST", { step: "complete", id: newId(), credential: newCred() }), outOfTurn("denied"));
    }
  });

  test("PRF-02 malformed steps and an unknown code", async () => {
    const p = await request();
    await refuses(p, "a code no request has", () => h.api("POST", "/v1/devices/pair/claim", { token: approver.credential, body: { code: "0000-0000", pub: p.pubA } }),
      { status: 404, code: "pair_code", msg: /no pairing request with that code/ });
    await refuses(p, "a code that is too short", () => h.api("POST", "/v1/devices/pair/claim", { token: approver.credential, body: { code: p.code.slice(0, 7), pub: p.pubA } }),
      { status: 404, code: "pair_code" });
    await refuses(p, "a claim whose pub is no key", () => h.api("POST", "/v1/devices/pair/claim", { token: approver.credential, body: { code: p.code, pub: "not-a-key" } }),
      { status: 400, code: undefined, msg: /`pub` must be a P-256 public key/ });
    await refuses(p, "an unknown step of the new device", () => p.N("POST", { step: "approve" }), { status: 400, code: undefined, msg: /`step` must be commit, reveal or complete/ });
    assert.equal((await h.api("POST", "/v1/devices/pair/claim", { token: approver.credential, body: { code: p.code, pub: p.pubA } })).status, 200);
    await refuses(p, "an unknown step of the approver", () => p.A("POST", { step: "commit" }), { status: 400, code: undefined, msg: /`step` must be nonce, approve or deny/ });
    await refuses(p, "a commit of the wrong length", () => p.N("POST", { step: "commit", commit: "short" }), { status: 400, code: undefined, msg: /`commit` must be 43 base64url characters/ });
    assert.equal((await p.N("POST", { step: "commit", commit: commitOf(p.pubN, p.pubA, p.nN) })).status, 200);
    await refuses(p, "an approver nonce of the wrong length", () => p.A("POST", { step: "nonce", nonce: "short" }), { status: 400, code: undefined, msg: /`nonce` must be 43 base64url characters/ });
    assert.equal((await p.A("POST", { step: "nonce", nonce: b64() })).status, 200);
    await refuses(p, "a new device nonce of the wrong length", () => p.N("POST", { step: "reveal", nonce: "short" }), { status: 400, code: undefined, msg: /`nonce` must be 43 base64url characters/ });
    assert.equal((await p.N("POST", { step: "reveal", nonce: p.nN })).status, 200);
    for (const [name, box] of [["no box", undefined], ["a box with no ct", { iv: "aXY" }], ["a box whose iv is too long", { iv: "a".repeat(33), ct: "Y3Q" }], ["a box that is a string", "box"]])
      await refuses(p, name, () => p.A("POST", { step: "approve", box }), { status: 400, code: undefined, msg: /`box` must be \{iv, ct\}/ });
  });

  test("PRF-03 who may do what: devices_forbidden", async () => {
    const p = await request();
    const api = (await h.api("POST", "/v1/api-tokens", { body: { label: "rw", scopes: ["read", "write"] } })).json.token;
    const other = { id: newId(), credential: newCred(), name: "Other", platform: "test" };
    assert.equal((await h.api("POST", "/v1/devices", { body: other })).status, 201);
    const forbidden = msg => ({ status: 403, code: "devices_forbidden", msg });
    // an API token is stopped before the devices routes (src/app.js), with no code
    await refuses(p, "an API token claiming a request", () => h.api("POST", "/v1/devices/pair/claim", { token: api, body: { code: p.code, pub: p.pubA } }),
      { status: 403, code: undefined, msg: /API tokens can't manage tokens/ });
    await refuses(p, "a device making a new setup key", () => h.api("POST", "/v1/setup-key", { token: approver.credential, body: {} }),
      forbidden(/only the setup key .* can make a new setup key/));
    await refuses(p, "a device binding another device's credential", () => h.api("PUT", "/v1/devices/" + other.id + "/proof-key", { token: approver.credential, body: { proofKey: "x" } }),
      forbidden(/a device binds only its own credential/));
    await refuses(p, "the setup key binding a device's credential", () => h.api("PUT", "/v1/devices/" + other.id + "/proof-key", { token: TOKEN_A, body: { proofKey: "x" } }),
      forbidden(/a device binds only its own credential/));
    await refuses(p, "a device replacing another device's credential", () => h.api("PUT", "/v1/devices/" + other.id + "/credential", { token: approver.credential, body: { credential: newCred() } }),
      forbidden(/a device replaces only its own credential/));
    assert.equal((await h.api("GET", "/v1/data", { token: other.credential })).status, 200, "the other device's credential still works");
  });
});
