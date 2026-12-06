"use strict";
/* The account screen on another origin (src/accounts.js appOrigin; TRELLIS_SYNC_SAAS_APP_ORIGINS): exact listed origins get
 * CORS without credentials and bearer sessions; cookies never count for them and a bearer counts from nowhere else.
 * Local fakes only (mailer, software passkey, fake Stripe).
 *   PX-01 the setting is validated (no "*", no path, plain http only on a loopback host, no file: / data:)
 *   PX-02 preflight and info: CORS for listed origins only, never Access-Control-Allow-Credentials
 *   PX-03 sign-in from a listed origin hands the session back in the body (no cookie); requests authenticate with the bearer
 *         and still need the CSRF header; a bearer from an unlisted origin or none, and a cookie from a listed origin, don't
 *   PX-04 sign-up and verification from a listed origin; sign-out revokes the bearer session; the export streams with its
 *         file name exposed
 *   PX-05 passkeys: from a listed origin under the relying-party id they work end to end; from a native shell's scheme
 *         they are refused (and info says so)
 *   PX-06 billing sends people back to the listed https app origin
 * Run: cd server && node --test test/p-accounts-cross-origin.test.js */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startSaas, tokenIn, newDevice, PASS } = require("./p-accounts-helpers");
const { appOrigins, readZip } = require("../src/account-util");
const { softKey } = require("./webauthn-soft");

const APP = "http://app.localhost:5173", SHELL = "capacitor://localhost", WEB = "https://tasks.example.net";
/** A client of the account API from page origin (null: none), holding a bearer session and the CSRF value it was given. */
function from(h, origin) {
  const c = { bearer: null, csrf: null, origin };
  c.call = async (method, p, body, o = {}) => {
    const headers = Object.assign({}, origin ? { Origin: origin } : {}, c.bearer ? { Authorization: "Bearer " + c.bearer } : {}, c.csrf && !o.noCsrf ? { "X-Trellis-CSRF": c.csrf } : {}, o.headers || {});
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const r = await fetch(h.base + "/account/api" + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf.toString("utf8")); } catch { json = null; }
    if (json && typeof json.csrf === "string") c.csrf = json.csrf;
    if (json && typeof json.session === "string") c.bearer = json.session;
    return { status: r.status, json, text: buf.toString("utf8"), buf, headers: r.headers };
  };
  return c;
}

test("PX-01 TRELLIS_SYNC_SAAS_APP_ORIGINS is validated", () => {
  assert.deepEqual(appOrigins(" https://App.Example.com/ ,capacitor://localhost,http://tauri.localhost,http://127.0.0.1:8080"), ["https://app.example.com", "capacitor://localhost", "http://tauri.localhost", "http://127.0.0.1:8080"]);
  for (const bad of ["*", "null", "https://a.example/path", "http://app.example.com", "file://x", "data://x", "javascript://x", "https://", "app.example.com"]) assert.throws(() => appOrigins(bad), /TRELLIS_SYNC_SAAS_APP_ORIGINS/, bad);
  assert.deepEqual(appOrigins(""), []);
});

describe("the account API from other origins", () => {
  let h;
  before(async () => { h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SAAS_APP_ORIGINS: [APP, SHELL, WEB].join(","), TRELLIS_SYNC_SAAS_RP_ID: "localhost" }); });
  after(() => h.close());

  test("PX-02 preflight and info answer CORS for listed origins only, without credentials", async () => {
    const pre = await fetch(h.base + "/account/api/signin", { method: "OPTIONS", headers: { Origin: SHELL, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type, authorization, x-trellis-csrf" } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), SHELL);
    assert.match(pre.headers.get("access-control-allow-headers"), /Authorization/); assert.match(pre.headers.get("access-control-allow-headers"), /X-Trellis-CSRF/);
    assert.equal(pre.headers.get("access-control-allow-credentials"), null, "never credentials");
    assert.match(pre.headers.get("vary") || "", /Origin/);
    const evil = await fetch(h.base + "/account/api/signin", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } });
    assert.equal(evil.headers.get("access-control-allow-origin"), null);
    const info = await from(h, WEB).call("GET", "/info");
    assert.equal(info.status, 200); assert.equal(info.json.saas, true); assert.equal(info.json.bearer, true);
    assert.equal(info.headers.get("access-control-allow-origin"), WEB);
    const info2 = await from(h, "https://evil.example").call("GET", "/info");
    assert.equal(info2.headers.get("access-control-allow-origin"), null); assert.equal(info2.json.bearer, undefined);
  });

  test("PX-03 bearer sessions for listed origins; cookies and unlisted bearers don't count", async () => {
    const same = await h.signup("xo@example.org"); // a same-origin (cookie) account
    const c = from(h, SHELL);
    const r = await c.call("POST", "/signin", { email: "xo@example.org", passphrase: PASS });
    assert.equal(r.status, 200, r.text);
    assert.match(r.json.session, /^tas_/); assert.equal(r.headers.get("set-cookie"), null, "no cookie for another origin");
    assert.equal(r.headers.get("access-control-allow-origin"), SHELL);
    const me = await c.call("GET", "/me"); assert.equal(me.status, 200, me.text); assert.equal(me.json.email, "xo@example.org");
    // writes still need the CSRF header
    assert.equal((await c.call("POST", "/devices", newDevice(), { noCsrf: true })).status, 403);
    assert.equal((await c.call("POST", "/devices", newDevice())).status, 201);
    // the same bearer from an unlisted origin, or with no Origin at all, is not a session
    const stolen = c.bearer;
    for (const o of ["https://evil.example", null]) {
      const x = from(h, o); x.bearer = stolen; x.csrf = c.csrf;
      assert.equal((await x.call("GET", "/me")).status, 401, "origin " + o);
    }
    // a cookie session sent from a listed origin is ignored (no ambient credential there)
    const withCookie = await fetch(h.base + "/account/api/me", { headers: { Origin: WEB, Cookie: same.cookie } });
    assert.equal(withCookie.status, 401);
    assert.equal((await same.call("GET", "/account/api/me")).status, 200, "the cookie still works on the server's own origin");
    // an unlisted origin still can't sign in at all (login CSRF)
    assert.equal((await from(h, "https://evil.example").call("POST", "/signin", { email: "xo@example.org", passphrase: PASS })).status, 403);
  });

  test("PX-04 sign-up and verification from a listed origin; sign-out; export", async () => {
    const c = from(h, WEB);
    assert.equal((await c.call("POST", "/signup", { email: "new-xo@example.org", passphrase: PASS })).status, 202);
    const m = await h.waitMail({ to: "new-xo@example.org", kind: "account-verify" });
    const v = await c.call("POST", "/verify", { token: tokenIn(m.text, "verify"), passphrase: PASS });
    assert.equal(v.status, 201, v.text); assert.match(v.json.session, /^tas_/); assert.equal(v.headers.get("set-cookie"), null);
    const ex = await c.call("POST", "/export", { passphrase: PASS });
    assert.equal(ex.status, 200); assert.match(ex.headers.get("access-control-expose-headers"), /Content-Disposition/);
    assert.ok(readZip(ex.buf).some(f => f.name === "account.json"));
    assert.equal((await c.call("POST", "/signout", {})).status, 200);
    assert.equal((await c.call("GET", "/me")).status, 401, "the bearer session was revoked");
  });

  test("PX-05 passkeys from a listed origin under the relying-party id; never from a native shell's scheme", async () => {
    const c = from(h, APP);
    assert.equal((await c.call("GET", "/info")).json.passkeys, true);
    await h.signup("pk-xo@example.org");
    assert.equal((await c.call("POST", "/signin", { email: "pk-xo@example.org", passphrase: PASS })).status, 200);
    const o = await c.call("POST", "/passkeys/options", { passphrase: PASS });
    assert.equal(o.status, 200, o.text); assert.equal(o.json.publicKey.rp.id, "localhost");
    const k = softKey();
    const add = await c.call("POST", "/passkeys", { name: "Laptop", credential: k.create(o.json.publicKey, APP) });
    assert.equal(add.status, 201, add.text);
    const fresh = from(h, APP);
    const so = await fresh.call("POST", "/signin/passkey/options", {});
    assert.equal(so.status, 200);
    const sin = await fresh.call("POST", "/signin/passkey", { credential: k.get(so.json.publicKey, APP) });
    assert.equal(sin.status, 200, sin.text); assert.match(sin.json.session, /^tas_/);
    assert.equal((await fresh.call("GET", "/me")).json.email, "pk-xo@example.org");
    // a native shell's own scheme can't be a WebAuthn origin: info says so and the ceremony is refused
    const shell = from(h, SHELL);
    assert.equal((await shell.call("GET", "/info")).json.passkeys, false);
    const no = await shell.call("POST", "/signin/passkey/options", {});
    assert.equal(no.status, 403); assert.equal(no.json.code, "passkeys_origin");
    const so2 = await fresh.call("POST", "/signin/passkey/options", {});
    assert.equal((await from(h, SHELL).call("POST", "/signin/passkey", { credential: k.get(so2.json.publicKey, SHELL) })).status, 401, "an assertion made for the shell's origin is refused");
  });
});

test("PX-06 billing sends people back to the listed https app origin", async () => {
  const { startBilling } = require("./p-billing-helpers");
  const h = await startBilling({ TRELLIS_SYNC_SAAS_APP_ORIGINS: WEB + "," + SHELL });
  try {
    await h.signup("buyer@example.org");
    const c = from(h, WEB);
    assert.equal((await c.call("POST", "/signin", { email: "buyer@example.org", passphrase: PASS })).status, 200);
    assert.equal((await c.call("POST", "/billing/checkout", { plan: "pro" })).status, 200);
    assert.equal(h.stripe.last("/v1/checkout/sessions").form.success_url, WEB + "/#trellis-billing=done");
    const s = from(h, SHELL);
    assert.equal((await s.call("POST", "/signin", { email: "buyer@example.org", passphrase: PASS })).status, 200);
    assert.equal((await s.call("POST", "/billing/checkout", { plan: "pro", interval: "year" })).status, 200);
    assert.ok(!h.stripe.last("/v1/checkout/sessions").form.success_url.startsWith(SHELL), "a native scheme is no return address");
  } finally { await h.close(); }
});
