"use strict";
/* Wave Q (builder qd): government sign-in presets (src/int-gov-oidc.js) against local fakes of GOV.UK One Login, EU Login,
   FranceConnect and a Keycloak broker (test/fakes/qd-oidc-provider.js). No real provider, no real credentials.
   GO-01 One Login: private_key_jwt, vtr Cl.Cm → vot, userinfo e-mail, eIDAS substantial; the JWKS Trellis publishes
   GO-02 refusals: wrong vot, a client key the provider does not know, LoA below the minimum, userinfo about someone else,
         nonce mismatch, reused state, another browser
   GO-03 back-channel logout: verified, jti once, nonce refused, wrong audience, too old, no sub / sid
   GO-04 EU Login acr mapping and acr_values; Keycloak broker (BundID) client_secret_post and STORK levels; FranceConnect
         signed userinfo; operator LoA map; misconfiguration fails at start-up
   GO-05 end to end through /admin: start → callback → full session; /admin/oidc/jwks.json; back-channel logout ends it
   GO-06 one TRELLIS_SYNC_OIDC_PRESET for both sets: suite presets (src/int-suites.js) and government presets each load,
         only government ones (or government settings) pick src/int-gov-oidc.js, an unknown name lists both sets */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { loadConfig } = require("../src/config");
const { createGovOidc, wantsGovOidc, levelOf } = require("../src/int-gov-oidc");
const { startProvider } = require("./fakes/qd-oidc-provider");
const { startApp } = require("./helpers");

const clientKey = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const PEM = clientKey.privateKey.export({ type: "pkcs8", format: "pem" });
const cfg = env => loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: "token-alpha-0123456789abcdef", TRELLIS_SYNC_DATA_DIR: require("node:os").tmpdir() + "/qd-oidc-unused", TRELLIS_SYNC_OIDC_ALLOW_HOSTS: "127.0.0.1" }, env));
const REDIRECT = "https://trellis.example.org/admin/oidc/callback";
async function signIn(gov, idp, approve = {}, tweak = {}) {
  const s = await gov.start({ redirectUri: REDIRECT });
  const { code, state } = idp.approve(s.url, approve);
  return gov.callback({ state: tweak.state || state, code, bind: tweak.bind || s.bind });
}

describe("qd GOV.UK One Login", () => {
  let idp, gov;
  before(async () => {
    idp = await startProvider({ alg: "ES256", clientId: "trellis-onelogin" });
    gov = createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "govuk-one-login", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-onelogin", TRELLIS_SYNC_OIDC_PRIVATE_KEY: PEM, TRELLIS_SYNC_OIDC_ALLOWED: "admin@example.gov.uk", TRELLIS_SYNC_OIDC_UI_LOCALES: "cy" }) });
    idp.clientJwk = gov.jwks().keys[0]; // the operator registers this public key (or the /admin/oidc/jwks.json address)
  });
  after(() => idp.close());

  test("GO-01 private_key_jwt, vtr, userinfo, LoA; the published JWKS holds only the public key", async () => {
    const who = await signIn(gov, idp, { claims: { vot: "Cl.Cm", sid: "sess-1" }, userinfo: { email: "Admin@Example.gov.uk", email_verified: true } });
    assert.equal(who.sub, "urn:fdc:example:user-1"); assert.equal(who.email, "admin@example.gov.uk");
    assert.equal(who.vot, "Cl.Cm"); assert.equal(who.loa, "substantial"); assert.equal(who.sid, "sess-1");
    const q = idp.lastAuthQuery;
    assert.equal(q.vtr, '["Cl.Cm"]'); assert.equal(q.scope, "openid email"); assert.equal(q.code_challenge_method, "S256"); assert.ok(q.nonce && q.state); assert.equal(q.ui_locales, "cy");
    const call = idp.calls[idp.calls.length - 1].form;
    assert.equal(call.client_assertion_type, "urn:ietf:params:oauth:client-assertion-type:jwt-bearer");
    assert.equal(call.client_secret, undefined, "no shared secret is sent");
    const k = gov.jwks().keys[0];
    assert.equal(k.kty, "EC"); assert.equal(k.alg, "ES256"); assert.equal(k.d, undefined, "never the private part");
    assert.equal(wantsGovOidc({ oidcPreset: "govuk-one-login" }), true); assert.equal(wantsGovOidc({}), false);
  });

  test("GO-02 refusals", async () => {
    const codeOf = p => p.then(() => null, e => e.code);
    assert.equal(await codeOf(signIn(gov, idp, { claims: { vot: "Cl" }, userinfo: { email: "admin@example.gov.uk", email_verified: true } })), "bad_vot");
    assert.equal(await codeOf(signIn(gov, idp, { claims: { vot: "Cl.Cm" }, userinfo: { email: "admin@example.gov.uk", email_verified: false } })), "not_allowed", "unverified e-mail");
    assert.equal(await codeOf(signIn(gov, idp, { claims: { vot: "Cl.Cm" }, userinfo: { sub: "someone-else", email: "admin@example.gov.uk", email_verified: true } })), "userinfo_mismatch");
    assert.equal(await codeOf(signIn(gov, idp, { claims: { vot: "Cl.Cm" }, nonce: "other-nonce" })), "bad_nonce");
    assert.equal(await codeOf(signIn(gov, idp, { claims: { vot: "Cl.Cm" } }, { bind: "another-browser" })), "bad_state");
    assert.equal(await codeOf(gov.callback({ state: "never-issued", code: "x", bind: "y" })), "bad_state");
    // a forged ID token (signed by a key the provider never published)
    const rogue = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const s = await gov.start({ redirectUri: REDIRECT });
    const q = Object.fromEntries(new URL(s.url).searchParams);
    const forged = idp.sign({ iss: idp.iss, aud: "trellis-onelogin", sub: "x", nonce: q.nonce, vot: "Cl.Cm", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 }, { key: rogue.privateKey });
    const { code } = idp.approve(s.url, { raw: forged });
    assert.equal(await codeOf(gov.callback({ state: q.state, code, bind: s.bind })), "bad_signature");
    // a client key the provider does not know: the token endpoint refuses the assertion
    const other = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });
    const stranger = createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "govuk-one-login", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-onelogin", TRELLIS_SYNC_OIDC_PRIVATE_KEY: other, TRELLIS_SYNC_OIDC_ALLOWED: "admin@example.gov.uk" }) });
    assert.equal(await codeOf(signIn(stranger, idp, { claims: { vot: "Cl.Cm" } })), "provider_answer");
    // a minimum the provider cannot meet
    const strict = createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "govuk-one-login", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-onelogin", TRELLIS_SYNC_OIDC_PRIVATE_KEY: PEM, TRELLIS_SYNC_OIDC_MIN_LOA: "high", TRELLIS_SYNC_OIDC_ALLOWED: "admin@example.gov.uk" }) });
    assert.equal(await codeOf(signIn(strict, idp, { claims: { vot: "Cl.Cm" }, userinfo: { email: "admin@example.gov.uk", email_verified: true } })), "loa_too_low");
  });

  test("GO-03 back-channel logout token checks", async () => {
    const ok = await gov.backchannel(idp.logoutToken({ sub: "urn:fdc:example:user-1", sid: "sess-1" }));
    assert.deepEqual(ok, { iss: idp.iss, sub: "urn:fdc:example:user-1", sid: "sess-1" });
    const codeOf = p => p.then(() => null, e => e.code);
    const t = idp.logoutToken({ sub: "u" });
    assert.equal(await codeOf(gov.backchannel(t)), null);
    assert.equal(await codeOf(gov.backchannel(t)), "replayed");
    assert.equal(await codeOf(gov.backchannel(idp.logoutToken({ sub: "u", nonce: "n" }))), "bad_token");
    assert.equal(await codeOf(gov.backchannel(idp.logoutToken({ sub: "u", aud: "someone-else" }))), "bad_aud");
    assert.equal(await codeOf(gov.backchannel(idp.logoutToken({ sub: "u", iat: Math.floor(Date.now() / 1000) - 3600 }))), "bad_iat");
    assert.equal(await codeOf(gov.backchannel(idp.logoutToken({}))), "bad_token");
    assert.equal(await codeOf(gov.backchannel(idp.logoutToken({ sub: "u", events: {} }))), "bad_token");
    assert.equal(await codeOf(gov.backchannel("not.a.jwt")), "bad_alg");
  });
});

describe("qd EU presets", () => {
  test("GO-04a EU Login: private_key_jwt, acr_values for the minimum, EU Login LoA values", async () => {
    const idp = await startProvider({ alg: "RS256", clientId: "trellis-eu", prefix: "/cas/oauth2" });
    try {
      const gov = createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "eu-login", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-eu", TRELLIS_SYNC_OIDC_PRIVATE_KEY: PEM, TRELLIS_SYNC_OIDC_MIN_LOA: "substantial", TRELLIS_SYNC_OIDC_ALLOWED: "eu-user-7" }) });
      idp.clientJwk = gov.jwks().keys[0];
      const who = await signIn(gov, idp, { claims: { sub: "eu-user-7", acr: "https://ecas.ec.europa.eu/loa/medium" } });
      assert.equal(who.loa, "substantial");
      assert.equal(idp.lastAuthQuery.acr_values, "https://ecas.ec.europa.eu/loa/medium");
      assert.equal(idp.lastAuthQuery.vtr, undefined);
      await assert.rejects(signIn(gov, idp, { claims: { sub: "eu-user-7", acr: "https://ecas.ec.europa.eu/loa/basic" } }), e => e.code === "loa_too_low");
      await assert.rejects(signIn(gov, idp, { claims: { sub: "eu-user-7" } }), e => e.code === "loa_too_low", "no acr = below any minimum");
    } finally { await idp.close(); }
  });

  test("GO-04b Keycloak broker for BundID: client_secret_post, STORK levels, operator LoA map", async () => {
    const idp = await startProvider({ alg: "RS256", clientId: "trellis-kc", clientSecret: "kc-secret-0123456789", prefix: "/realms/bund" });
    try {
      const gov = createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "bundid", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-kc", TRELLIS_SYNC_OIDC_CLIENT_SECRET: "kc-secret-0123456789", TRELLIS_SYNC_OIDC_MIN_LOA: "high", TRELLIS_SYNC_OIDC_ALLOWED: "bund-1", TRELLIS_SYNC_OIDC_LOA_MAP: "eid-ausweis=high" }) });
      assert.equal((await signIn(gov, idp, { claims: { sub: "bund-1", acr: "STORK-QAA-Level-4" } })).loa, "high");
      assert.equal(idp.lastAuthQuery.acr_values, "STORK-QAA-Level-4");
      assert.equal(idp.calls[idp.calls.length - 1].form.client_secret, "kc-secret-0123456789");
      assert.equal((await signIn(gov, idp, { claims: { sub: "bund-1", acr: "eid-ausweis" } })).loa, "high", "operator map");
      await assert.rejects(signIn(gov, idp, { claims: { sub: "bund-1", acr: "STORK-QAA-Level-3" } }), e => e.code === "loa_too_low");
      const basic = createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "keycloak-broker", TRELLIS_SYNC_OIDC_CLIENT_AUTH: "client_secret_basic", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-kc", TRELLIS_SYNC_OIDC_CLIENT_SECRET: "kc-secret-0123456789", TRELLIS_SYNC_OIDC_ALLOWED: "bund-1" }) });
      assert.equal((await signIn(basic, idp, { claims: { sub: "bund-1", acr: "http://eidas.europa.eu/LoA/substantial" } })).loa, "substantial");
      assert.match(idp.calls[idp.calls.length - 1].auth, /^Basic /);
    } finally { await idp.close(); }
  });

  test("GO-04c FranceConnect: signed userinfo (application/jwt), eidas levels", async () => {
    const idp = await startProvider({ alg: "ES256", clientId: "trellis-fc", clientSecret: "fc-secret-0123456789", userinfoJwt: true, prefix: "/api/v2" });
    try {
      const gov = createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "franceconnect", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-fc", TRELLIS_SYNC_OIDC_CLIENT_SECRET: "fc-secret-0123456789", TRELLIS_SYNC_OIDC_ALLOWED: "marie@example.fr" }) });
      const who = await signIn(gov, idp, { claims: { acr: "eidas1" }, userinfo: { email: "marie@example.fr", email_verified: true, given_name: "Marie", family_name: "Curie" } });
      assert.equal(who.email, "marie@example.fr"); assert.equal(who.name, "Marie Curie"); assert.equal(who.loa, "low");
    } finally { await idp.close(); }
  });

  test("GO-04d mapping table and start-up checks", () => {
    assert.equal(levelOf("http://eidas.europa.eu/LoA/high"), "high");
    assert.equal(levelOf("https://www.spid.gov.it/SpidL2"), "substantial");
    assert.equal(levelOf("unknown"), null);
    assert.throws(() => createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "nope", TRELLIS_SYNC_OIDC_CLIENT_ID: "x" }) }), /PRESET/);
    assert.throws(() => createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "govuk-one-login", TRELLIS_SYNC_OIDC_CLIENT_ID: "x" }) }), /private_key_jwt needs/);
    assert.throws(() => createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "bundid", TRELLIS_SYNC_OIDC_MIN_LOA: "extreme", TRELLIS_SYNC_OIDC_ISSUER: "https://kc.example", TRELLIS_SYNC_OIDC_CLIENT_ID: "x" }) }), /MIN_LOA/);
    assert.throws(() => createGovOidc({ config: cfg({ TRELLIS_SYNC_OIDC_PRESET: "bundid", TRELLIS_SYNC_OIDC_LOA_MAP: "a=b", TRELLIS_SYNC_OIDC_ISSUER: "https://kc.example", TRELLIS_SYNC_OIDC_CLIENT_ID: "x" }) }), /LOA_MAP/);
    assert.throws(() => cfg({ TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE: "/nonexistent/key.pem" }), /could not be read/);
  });
});

describe("qd One Login through server administration", () => {
  let idp, h;
  before(async () => {
    idp = await startProvider({ alg: "ES256", clientId: "trellis-admin" });
    h = await startApp({ TRELLIS_SYNC_OIDC_PRESET: "govuk-one-login", TRELLIS_SYNC_OIDC_ISSUER: idp.iss, TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-admin", TRELLIS_SYNC_OIDC_PRIVATE_KEY: PEM, TRELLIS_SYNC_OIDC_ALLOWED: "urn:fdc:example:user-1", TRELLIS_SYNC_OIDC_TRUST_MFA: "1", TRELLIS_SYNC_OIDC_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
  });
  after(async () => { await h.close(); await idp.close(); });

  test("GO-05 sign in, publish the JWKS, end the session by back-channel logout", async () => {
    const jw = await fetch(h.base + "/admin/oidc/jwks.json");
    assert.equal(jw.status, 200); const set = await jw.json();
    assert.equal(set.keys.length, 1); assert.equal(set.keys[0].d, undefined);
    idp.clientJwk = set.keys[0];
    const s = await fetch(h.base + "/admin/oidc/start", { redirect: "manual" });
    assert.equal(s.status, 302);
    const bind = /trellis-oidc=([^;]+)/.exec(s.headers.get("set-cookie"))[1];
    const { code, state } = idp.approve(s.headers.get("location"), { claims: { vot: "Cl.Cm", sid: "browser-sess-9" } });
    const cb = await fetch(`${h.base}/admin/oidc/callback?state=${encodeURIComponent(state)}&code=${encodeURIComponent(code)}`, { headers: { Cookie: "trellis-oidc=" + bind }, redirect: "manual" });
    const text = await cb.text();
    assert.equal(cb.status, 200, text);
    const cookie = cb.headers.getSetCookie().find(c => !c.startsWith("trellis-oidc=")).split(";")[0];
    const who = await fetch(h.base + "/admin/api/state", { headers: { Cookie: cookie } });
    const st = await who.json();
    assert.equal(st.session.stage, "full"); assert.equal(st.session.idp.loa, "substantial");
    // a logout token for another session leaves this one alone
    const miss = await fetch(h.base + "/admin/oidc/backchannel-logout", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "logout_token=" + idp.logoutToken({ sid: "other-session" }) });
    assert.equal(miss.status, 200);
    assert.equal((await (await fetch(h.base + "/admin/api/state", { headers: { Cookie: cookie } })).json()).session.stage, "full");
    // a forged token is refused
    const rogue = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const bad = await fetch(h.base + "/admin/oidc/backchannel-logout", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "logout_token=" + idp.logoutToken({ sid: "browser-sess-9" }, { key: rogue.privateKey }) });
    assert.equal(bad.status, 400);
    // the provider's logout for this session ends it
    const out = await fetch(h.base + "/admin/oidc/backchannel-logout", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "logout_token=" + idp.logoutToken({ sid: "browser-sess-9" }) });
    assert.equal(out.status, 200);
    const after1 = await (await fetch(h.base + "/admin/api/state", { headers: { Cookie: cookie } })).json();
    assert.equal(after1.session, null);
    const audit = require("node:fs").readFileSync(require("node:path").join(h.dataDir, "_audit.log"), "utf8");
    assert.match(audit, /"oidc-backchannel"/);
  });
});

describe("qd presets shared with the suite presets", () => {
  test("GO-06 suite and government presets share TRELLIS_SYNC_OIDC_PRESET", () => {
    const kc = cfg({ TRELLIS_SYNC_OIDC_PRESET: "keycloak", TRELLIS_SYNC_OIDC_ISSUER: "https://id.example.org/realms/r" });
    assert.equal(kc.oidcPreset, "keycloak"); assert.equal(wantsGovOidc(kc), false, "a suite preset keeps the standard sign-in");
    const pc = cfg({ TRELLIS_SYNC_OIDC_PRESET: "proconnect", TRELLIS_SYNC_OIDC_ISSUER: "https://id.example.org" });
    assert.deepEqual(pc.oidcRequireAcr, ["eidas1"]); assert.equal(wantsGovOidc(pc), false);
    const uk = cfg({ TRELLIS_SYNC_OIDC_PRESET: "govuk-one-login" });
    assert.equal(uk.oidcPreset, "govuk-one-login"); assert.equal(wantsGovOidc(uk), true);
    // a suite preset with a government setting (a signed client assertion to Keycloak) uses the government sign-in without defaults
    const kcJwt = cfg({ TRELLIS_SYNC_OIDC_PRESET: "keycloak", TRELLIS_SYNC_OIDC_ISSUER: "https://id.example.org/realms/r", TRELLIS_SYNC_OIDC_CLIENT_ID: "c", TRELLIS_SYNC_OIDC_CLIENT_AUTH: "private_key_jwt", TRELLIS_SYNC_OIDC_PRIVATE_KEY: PEM });
    assert.equal(wantsGovOidc(kcJwt), true); assert.doesNotThrow(() => createGovOidc({ config: kcJwt }));
    for (const bad of ["nope", "constructor", "__proto__"]) assert.throws(() => cfg({ TRELLIS_SYNC_OIDC_PRESET: bad }), /keycloak.*govuk-one-login/s, bad);
  });
});
