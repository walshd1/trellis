"use strict";
/**
 * One table of bad ID tokens and bad provider answers, run against both administrator sign-in clients: src/oidc.js and
 * src/int-gov-oidc.js (clean code audit EXT-05 step 1). Both must refuse every row with the same code, and accept the
 * good tokens; a difference between the two clients fails here. Against an in-memory provider (discovery and JWKS
 * through fetchImpl); never a real provider. Run: node --test test/oidc-tokens.test.js
 *   OT-01  good RS256 and ES256 tokens are accepted by both clients
 *   OT-02  claims: wrong issuer, wrong audience, several audiences without the client as azp, expired, no expiry, issued
 *          or valid in the future, wrong or missing nonce, no subject
 *   OT-03  form: not three parts, an empty part, a part that is not base64url, a claims part that is a JSON array, alg
 *          none, HS256, a signature by another key
 *   OT-04  keys: an unknown key id is refused after one fresh JWKS; a key that rotated in is found with one fresh JWKS;
 *          two keys that fit a token without a key id are refused after one fresh JWKS
 * The flows around these checks (state, PKCE, the token request, the allowed list) are in l-oidc, qb-oidc and
 * qd-gov-oidc.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createOidc } = require("../src/oidc");
const { createGovOidc } = require("../src/int-gov-oidc");

const ISS = "https://idp.test", CLIENT = "trellis-admin", NONCE = "nonce-1";
const b64u = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const rsa2 = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const ec = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = (k, kid, alg) => Object.assign(k.publicKey.export({ format: "jwk" }), { kid, alg, use: "sig" });

/** The in-memory provider: discovery and a JWKS the test can change; counts JWKS fetches. */
function provider() {
  const p = { keys: [jwk(rsa, "rs1", "RS256"), jwk(ec, "ec1", "ES256")], jwksCalls: 0 };
  p.fetch = async url => {
    const u = String(url);
    const json = o => new Response(JSON.stringify(o), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u === ISS + "/.well-known/openid-configuration") return json({ issuer: ISS, authorization_endpoint: ISS + "/authorize", token_endpoint: ISS + "/token", jwks_uri: ISS + "/jwks" });
    if (u === ISS + "/jwks") { p.jwksCalls++; return json({ keys: p.keys }); }
    return new Response("{}", { status: 404 });
  };
  return p;
}
const config = { oidcIssuer: ISS, oidcClientId: CLIENT, oidcAllowed: ["user-1"] };
const clients = () => {
  const a = provider(), b = provider();
  return [["oidc", createOidc({ config, fetchImpl: a.fetch }), a], ["gov-oidc", createGovOidc({ config, fetchImpl: b.fetch }), b]];
};

const now = () => Math.floor(Date.now() / 1000);
const claims = (o = {}) => Object.assign({ iss: ISS, aud: CLIENT, sub: "user-1", nonce: NONCE, iat: now(), exp: now() + 300 }, o);
/** A compact JWS: header fields and claims as given; alg RS256 / ES256 / none / HS256; signer: another key pair. */
function sign(c, { alg = "RS256", kid = alg === "ES256" ? "ec1" : "rs1", signer, header } = {}) {
  const h = b64u(Object.assign({ alg, typ: "JWT" }, kid ? { kid } : {}, header)), p = b64u(c), input = h + "." + p;
  if (alg === "none") return input + ".";
  if (alg === "HS256") return input + "." + crypto.createHmac("sha256", "secret").update(input).digest("base64url");
  const k = (signer || (alg === "ES256" ? ec : rsa)).privateKey; // signer: a key pair from this file
  return input + "." + crypto.sign("sha256", Buffer.from(input), alg === "ES256" ? { key: k, dsaEncoding: "ieee-p1363" } : k).toString("base64url");
}
async function refusal(client, token, nonce = NONCE) {
  try { await client.verifyIdToken(token, nonce); return "accepted"; } catch (e) { return e.code || String(e.message); }
}

test("OT-01 good tokens are accepted by both clients", async () => {
  for (const [name, client] of clients()) {
    assert.equal((await client.verifyIdToken(sign(claims()), NONCE)).sub, "user-1", name + " RS256");
    assert.equal((await client.verifyIdToken(sign(claims(), { alg: "ES256" }), NONCE)).sub, "user-1", name + " ES256");
    assert.equal((await client.verifyIdToken(sign(claims({ aud: [CLIENT, "other"], azp: CLIENT })), NONCE)).sub, "user-1", name + " azp");
  }
});

const CLAIM_ROWS = [
  ["wrong issuer", () => sign(claims({ iss: "https://evil.test" })), "bad_iss"],
  ["wrong audience", () => sign(claims({ aud: "other" })), "bad_aud"],
  ["several audiences, azp another client", () => sign(claims({ aud: [CLIENT, "other"] })), "bad_aud"],
  ["expired", () => sign(claims({ exp: now() - 3600 })), "expired"],
  ["no expiry", () => sign(claims({ exp: undefined })), "expired"],
  ["issued in the future", () => sign(claims({ iat: now() + 3600 })), "bad_iat"],
  ["not valid yet", () => sign(claims({ nbf: now() + 3600 })), "bad_iat"],
  ["wrong nonce", () => sign(claims({ nonce: "other" })), "bad_nonce"],
  ["no nonce", () => sign(claims({ nonce: undefined })), "bad_nonce"],
  ["no subject", () => sign(claims({ sub: "" })), "bad_token"],
];
test("OT-02 claims that are refused, with the same code by both clients", async () => {
  for (const [name, client] of clients()) for (const [row, token, code] of CLAIM_ROWS) assert.equal(await refusal(client, token()), code, `${name}: ${row}`);
});

const good = () => sign(claims());
const FORM_ROWS = [
  ["two parts", () => good().split(".").slice(0, 2).join("."), "bad_token"],
  ["four parts", () => good() + ".x", "bad_token"],
  ["empty signature", () => good().split(".").slice(0, 2).join(".") + ".", "bad_token"],
  ["empty header", () => "." + good().split(".").slice(1).join("."), "bad_token"],
  ["a part that is not base64url", () => { const [h, p, s] = good().split("."); return h + "." + p + "." + s.slice(0, -2) + "+/"; }, "bad_token"],
  ["claims part that is a JSON array", () => sign([claims()]), "bad_alg"],
  ["alg none", () => sign(claims(), { alg: "none", kid: "rs1" }), "bad_token"],
  ["HS256", () => sign(claims(), { alg: "HS256" }), "bad_alg"],
  ["signed by another key", () => sign(claims(), { signer: rsa2 }), "bad_signature"],
];
test("OT-03 tokens of the wrong form are refused before any other check", async () => {
  for (const [name, client, idp] of clients()) {
    for (const [row, token, code] of FORM_ROWS) assert.equal(await refusal(client, token()), code, `${name}: ${row}`);
    assert.equal(idp.jwksCalls, 1, name + ": only the signature row needed the provider's keys");
  }
});

test("OT-04 key lookup: unknown key id, rotation, and a key id left out", async () => {
  for (const [name, client, idp] of clients()) {
    assert.equal(await refusal(client, sign(claims(), { kid: "nope" })), "unknown_key", name + ": unknown kid");
    const before = idp.jwksCalls;
    idp.keys = [...idp.keys, jwk(rsa2, "rs2", "RS256")]; // the provider rotates a key in
    assert.equal(await refusal(client, sign(claims(), { kid: "rs2", signer: rsa2 })), "accepted", name + ": rotated key");
    assert.equal(idp.jwksCalls, before + 1, name + ": one fresh JWKS for the new key");
    const n = idp.jwksCalls;
    assert.equal(await refusal(client, sign(claims(), { kid: null })), "unknown_key", name + ": two RSA keys fit a token with no kid");
    assert.equal(idp.jwksCalls, n + 1, name + ": one fresh JWKS before refusing");
  }
});
