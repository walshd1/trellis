"use strict";
/* Single sign-on for the server administrator (package l-auth; src/oidc.js, src/admin/single-sign-on.js oidcRoute). Against a local fake
   identity provider (discovery, JWKS, token endpoint with a PKCE check); never a real provider or real credentials.

   LO-01  good flow (RS256): start → the provider's URL with state, nonce, S256 challenge; callback → the token exchange with
          the verifier; an HttpOnly session cookie and a same-site page to /admin; TOTP still asked (enrol) by default;
          the admin account is created once; audit lines
   LO-02  ES256 tokens and TRELLIS_SYNC_OIDC_TRUST_MFA=1 (the provider's MFA counts: a full session)
   LO-03  refused: bad signature, wrong aud, expired, wrong nonce, wrong iss, alg none / HS256, unknown kid, state mismatch
          (unknown, reused, another browser), subject not allowed, unverified e-mail; each audited as a failure
   LO-04  discovery: another issuer in the document, plain http to a non-loopback provider, SSO off → 404
   LO-05  the provider is reached through the SSRF-safe fetcher: one on a private address (here loopback) is refused
          without TRELLIS_SYNC_OIDC_ALLOW_HOSTS, and nothing is asked of it
   Run: cd server && node --test test/admin-oidc.test.js */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp } = require("./helpers");
const { createOidc } = require("../src/oidc");

const b64u = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const ec = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = (k, kid, alg) => Object.assign(k.publicKey.export({ format: "jwk" }), { kid, alg, use: "sig" });

/** The fake provider: per-code claims chosen by the test (idp.next = {claims?, alg?, kid?, key?, raw?}). */
const idp = { codes: new Map(), next: null, docIssuer: null, tokenCalls: [] };
let server, ISS;
/** Sign claims as a compact JWS (alg RS256 / ES256 / none / HS256). */
function sign(claims, { alg = "RS256", kid = "rs1", key } = {}) {
  const h = b64u({ alg, kid, typ: "JWT" }), p = b64u(claims), input = h + "." + p;
  if (alg === "none") return input + ".";
  if (alg === "HS256") return input + "." + crypto.createHmac("sha256", "secret").update(input).digest("base64url");
  const k = key || (alg === "ES256" ? ec.privateKey : rsa.privateKey);
  return input + "." + crypto.sign("sha256", Buffer.from(input), alg === "ES256" ? { key: k, dsaEncoding: "ieee-p1363" } : k).toString("base64url");
}
before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const json = (s, o) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/.well-known/openid-configuration") return json(200, { issuer: idp.docIssuer || ISS, authorization_endpoint: ISS + "/authorize", token_endpoint: ISS + "/token", jwks_uri: ISS + "/jwks" });
    if (u.pathname === "/jwks") return json(200, { keys: [jwk(rsa, "rs1", "RS256"), jwk(ec, "ec1", "ES256")] });
    if (u.pathname === "/token" && req.method === "POST") {
      let body = ""; req.on("data", c => { body += c; }); req.on("end", () => {
        const f = new URLSearchParams(body); idp.tokenCalls.push(Object.fromEntries(f));
        const c = idp.codes.get(f.get("code")); idp.codes.delete(f.get("code"));
        if (!c) return json(400, { error: "invalid_grant" });
        const challenge = crypto.createHash("sha256").update(f.get("code_verifier") || "").digest("base64url");
        if (challenge !== c.challenge) return json(400, { error: "invalid_grant", error_description: "PKCE" });
        if (f.get("redirect_uri") !== c.redirectUri || f.get("client_id") !== "trellis-admin") return json(400, { error: "invalid_grant" });
        const t = c.spec || {};
        return json(200, { access_token: "at", token_type: "Bearer", id_token: t.raw || sign(Object.assign({ iss: ISS, aud: "trellis-admin", sub: "user-1", email: "admin@example.org", email_verified: true, nonce: c.nonce, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 }, t.claims || {}), t) });
      });
      return;
    }
    json(404, { error: "not found" });
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  ISS = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(r => server.close(r)));

const ENV = () => ({ TRELLIS_SYNC_OIDC_ISSUER: ISS, TRELLIS_SYNC_OIDC_ALLOW_HOSTS: "127.0.0.1" /* the local fake provider */, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-admin", TRELLIS_SYNC_OIDC_ALLOWED: "user-1,boss@example.org", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
/** GET a path without following redirects → {status, headers, text}. */
async function get(h, p, cookie) {
  const r = await fetch(h.base + p, { redirect: "manual", headers: cookie ? { Cookie: cookie } : {} });
  return { status: r.status, headers: r.headers, text: await r.text() };
}
/** Run start; the "provider" approves with spec (claims / alg / kid / raw) → the callback answer and the parts used. */
async function flow(h, spec = {}, tweak = {}) {
  const s = await get(h, "/admin/oidc/start");
  assert.equal(s.status, 302, s.text);
  const loc = new URL(s.headers.get("location"));
  const bind = /trellis-oidc=([^;]+)/.exec(s.headers.get("set-cookie"))[1];
  const q = Object.fromEntries(loc.searchParams);
  const code = "code-" + crypto.randomBytes(8).toString("hex");
  idp.codes.set(code, { challenge: q.code_challenge, nonce: tweak.nonce || q.nonce, redirectUri: q.redirect_uri, spec });
  const state = tweak.state || q.state;
  const cb = await get(h, `/admin/oidc/callback?code=${code}&state=${encodeURIComponent(state)}`, tweak.cookie === undefined ? `trellis-oidc=${bind}` : tweak.cookie);
  return { s, loc, q, cb, bind, state: q.state, code };
}

test("LO-00 over https the binding cookie is __Host-trellis-oidc, and no other name is read", async () => {
  const h = await startApp(Object.assign(ENV(), { TRELLIS_SYNC_TRUST_PROXY: "1" }));
  try {
    const tls = { "X-Forwarded-Proto": "https" };
    const s = await fetch(h.base + "/admin/oidc/start", { redirect: "manual", headers: tls }); assert.equal(s.status, 302);
    assert.match(s.headers.get("set-cookie"), /^__Host-trellis-oidc=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Secure; Max-Age=600$/);
    const bind = /=([^;]+)/.exec(s.headers.get("set-cookie"))[1];
    const q = Object.fromEntries(new URL(s.headers.get("location")).searchParams);
    const code = "code-" + crypto.randomBytes(8).toString("hex");
    idp.codes.set(code, { challenge: q.code_challenge, nonce: q.nonce, redirectUri: q.redirect_uri, spec: {} });
    // the same value under the unprefixed name (which a sibling host or a plain-http page could have set): refused
    const cb = await fetch(h.base + `/admin/oidc/callback?code=${code}&state=${encodeURIComponent(q.state)}`, { redirect: "manual", headers: Object.assign({ Cookie: "trellis-oidc=" + bind }, tls) });
    assert.match(await cb.text(), /bad_state/);
  } finally { await h.close(); }
});

test("LO-01 the good flow: PKCE, state, nonce; TOTP still asked by default", async () => {
  const h = await startApp(ENV());
  try {
    assert.equal((await h.api("GET", "/admin/api/state", { token: null })).json.oidc, true);
    const f = await flow(h);
    assert.equal(f.loc.origin + f.loc.pathname, ISS + "/authorize");
    assert.equal(f.q.response_type, "code"); assert.equal(f.q.client_id, "trellis-admin"); assert.equal(f.q.code_challenge_method, "S256"); assert.equal(f.q.scope, "openid email profile");
    assert.equal(f.q.redirect_uri, h.base + "/admin/oidc/callback");
    assert.match(f.q.state, /^[A-Za-z0-9_-]{43}$/); assert.match(f.q.nonce, /^[A-Za-z0-9_-]{43}$/); assert.match(f.q.code_challenge, /^[A-Za-z0-9_-]{43}$/);
    assert.match(f.s.headers.get("set-cookie"), /^trellis-oidc=[A-Za-z0-9_-]{43}; Path=\/admin\/oidc; HttpOnly; SameSite=Lax; Max-Age=600$/);
    assert.equal(f.cb.status, 200, f.cb.text); assert.match(f.cb.text, /http-equiv="refresh" content="0;url=\/admin"/);
    const call = idp.tokenCalls[idp.tokenCalls.length - 1]; assert.equal(call.grant_type, "authorization_code"); assert.ok(call.code_verifier && call.code_verifier.length >= 43); assert.equal(call.client_secret, undefined, "a public client");
    const cookies = f.cb.headers.getSetCookie();
    const sess = cookies.find(c => c.startsWith("trellis-admin=")); assert.match(sess, /HttpOnly; SameSite=Strict/);
    assert.ok(cookies.some(c => /^trellis-oidc=; .*Max-Age=0/.test(c)), "the binding cookie is cleared");
    const st = await h.api("GET", "/admin/api/state", { token: null, headers: { Cookie: sess.split(";")[0] } });
    assert.equal(st.json.session.stage, "enrol", "single sign-on is step one: TOTP is still set up and asked"); assert.equal(st.json.session.name, "admin@example.org");
    assert.equal(st.json.enrolled, false, "single sign-on alone does not make the setup key bootstrap-only");
    const again = await flow(h); assert.equal(again.cb.status, 200);
    const db = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_admin.json"), "utf8")); assert.equal(Object.keys(db.admins).length, 1, "one account for the subject");
    assert.deepEqual(Object.values(db.admins)[0].oidc, [ISS + "|user-1"]); assert.equal(Object.values(db.admins)[0].pw, null);
    const log = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    assert.match(log, /"event":"admin.create"[^\n]*"via":"oidc"/); assert.match(log, /"event":"admin.signin"[^\n]*"step":"oidc"/);
    assert.ok(!log.includes(f.code) && !log.includes(f.q.nonce) && !log.includes(f.state), "no code, nonce or state in the audit log");
    // a reused state is refused (one use)
    const reuse = await get(h, `/admin/oidc/callback?code=x&state=${f.state}`, `trellis-oidc=${f.bind}`); assert.equal(reuse.status, 400); assert.match(reuse.text, /bad_state/);
  } finally { await h.close(); }
});

test("LO-02 ES256 and a provider trusted for MFA", async () => {
  const h = await startApp(Object.assign(ENV(), { TRELLIS_SYNC_OIDC_TRUST_MFA: "1", TRELLIS_SYNC_OIDC_CLIENT_SECRET: "client-secret-for-tests" }));
  try {
    const f = await flow(h, { alg: "ES256", kid: "ec1", claims: { sub: "someone-else", email: "Boss@Example.org", email_verified: true } });
    assert.equal(f.cb.status, 200, f.cb.text);
    assert.equal(idp.tokenCalls[idp.tokenCalls.length - 1].client_secret, "client-secret-for-tests", "client_secret_post when configured");
    const sess = f.cb.headers.getSetCookie().find(c => c.startsWith("trellis-admin=")).split(";")[0];
    const st = await h.api("GET", "/admin/api/state", { token: null, headers: { Cookie: sess } });
    assert.equal(st.json.session.stage, "full"); assert.equal(st.json.enrolled, true, "a trusted provider's sign-in counts as the second factor");
    assert.equal((await h.api("GET", "/admin/api/audit", { token: null, headers: { Cookie: sess } })).status, 200);
    assert.equal((await h.api("POST", "/v1/setup-key", { body: {} })).json.code, "admin_required");
  } finally { await h.close(); }
});

test("LO-03 every bad token, state or subject is refused", async () => {
  const h = await startApp(ENV());
  const now = Math.floor(Date.now() / 1000);
  try {
    const bad = {
      "bad signature": [{ key: other.privateKey }, "bad_signature"],
      "wrong aud": [{ claims: { aud: "someone-else" } }, "bad_aud"],
      "several aud, other azp": [{ claims: { aud: ["trellis-admin", "x"], azp: "x" } }, "bad_aud"],
      expired: [{ claims: { exp: now - 120 } }, "expired"],
      "issued in the future": [{ claims: { iat: now + 3600 } }, "bad_iat"],
      "wrong iss": [{ claims: { iss: "https://evil.example" } }, "bad_iss"],
      "alg none": [{ alg: "none" }, "bad_token"], // an empty signature part: refused as not a compact JWS (test/oidc-tokens.test.js OT-03)
      "alg HS256": [{ alg: "HS256" }, "bad_alg"],
      "unknown kid": [{ kid: "nope" }, "unknown_key"],
      "not a JWS": [{ raw: "abc.def" }, "bad_token"],
      "subject not allowed": [{ claims: { sub: "intruder", email: "intruder@example.org" } }, "not_allowed"],
      "e-mail allowed but unverified": [{ claims: { sub: "x2", email: "boss@example.org", email_verified: false } }, "not_allowed"],
    };
    for (const [name, [spec, code]] of Object.entries(bad)) {
      const f = await flow(h, spec);
      assert.ok(f.cb.status === 400 || f.cb.status === 403, name + ": " + f.cb.status);
      assert.match(f.cb.text, new RegExp(`\\(${code}\\)`), name);
      assert.ok(!f.cb.headers.getSetCookie().some(c => c.startsWith("trellis-admin=")), name + ": no session");
    }
    const wn = await flow(h, {}, { nonce: "another-nonce-" + "x".repeat(30) }); assert.match(wn.cb.text, /\(bad_nonce\)/, "wrong nonce");
    const ws = await flow(h, {}, { state: "x".repeat(43) }); assert.match(ws.cb.text, /\(bad_state\)/, "unknown state");
    const wb = await flow(h, {}, { cookie: "trellis-oidc=" + "y".repeat(43) }); assert.match(wb.cb.text, /\(bad_state\)/, "state from another browser");
    const nb = await flow(h, {}, { cookie: "" }); assert.match(nb.cb.text, /\(bad_state\)/, "no binding cookie");
    const err = await get(h, "/admin/oidc/callback?error=access_denied&state=x"); assert.equal(err.status, 403);
    assert.ok(!fs.existsSync(path.join(h.dataDir, "_admin.json")) || Object.keys(JSON.parse(fs.readFileSync(path.join(h.dataDir, "_admin.json"), "utf8")).admins).length === 0, "no account was made");
    const fails = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(l => /"event":"admin.signin"[^\n]*"result":"fail"[^\n]*"via":"oidc"/.test(l));
    assert.ok(fails.length >= Object.keys(bad).length + 4, "each failure audited: " + fails.length);
  } finally { await h.close(); }
});

test("LO-04 discovery checks and SSO off", async () => {
  idp.docIssuer = "https://evil.example";
  const h = await startApp(ENV());
  try { const s = await get(h, "/admin/oidc/start"); assert.ok(s.status >= 500 || s.status === 400 || s.status === 502, String(s.status)); }
  finally { await h.close(); idp.docIssuer = null; }
  const o = createOidc({ config: { oidcIssuer: "http://idp.example.org", oidcClientId: "c" } });
  await assert.rejects(o.start({ redirectUri: "https://x/cb" }), e => e.code === "provider_url", "plain http to a non-loopback provider");
  const h2 = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  try { assert.equal((await get(h2, "/admin/oidc/start")).status, 404); assert.equal((await h2.api("GET", "/admin/api/state", { token: null })).json.oidc, false); }
  finally { await h2.close(); }
});

test("LO-05 a provider on a private address needs TRELLIS_SYNC_OIDC_ALLOW_HOSTS", async () => {
  const seen = [];
  const o = createOidc({ config: { oidcIssuer: ISS, oidcClientId: "trellis-admin" } });
  const count = req => seen.push(req.url); server.on("request", count);
  try { await assert.rejects(o.start({ redirectUri: "https://x/cb" }), e => e.code === "provider_unreachable"); }
  finally { server.off("request", count); }
  assert.deepEqual(seen, [], "no request reached the provider");
  const allowed = createOidc({ config: { oidcIssuer: ISS, oidcClientId: "trellis-admin", oidcAllowHosts: ["127.0.0.1"] } });
  assert.match((await allowed.start({ redirectUri: "https://x/cb" })).url, /\/authorize\?/);
});
