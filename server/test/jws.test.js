"use strict";
/* Compact JWS for the server (src/jws.js, over the jose package): what it signs, what it refuses, and that a token made
 * by Node's own crypto (the code this module replaced) still verifies. Run: node --test test/jws.test.js */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const JWS = require("../src/jws");

const b64u = x => Buffer.from(x).toString("base64url");
const ec = () => crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const part = o => b64u(JSON.stringify(o));
/** A token signed without the library: Node's crypto, IEEE P1363 signature. */
const byHand = (key, head, claims) => { const t = part(head) + "." + part(claims); return t + "." + b64u(crypto.sign("sha256", Buffer.from(t), { key, dsaEncoding: "ieee-p1363" })); };
const code = async p => { try { await p; return "ok"; } catch (e) { return e instanceof JwsError ? e.code : "other:" + e.message; } };
const { JwsError } = JWS;

describe("compact JWS (src/jws.js)", () => {
  test("JWS-01 sign then verify: ES256, RS256 and HS256, the header and the claims as given", async () => {
    const e = ec(), r = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const t = await JWS.sign({ sub: "a", n: 1 }, e.privateKey, { alg: "ES256", kid: "k1" });
    const v = await JWS.verify(t, e.publicKey, ["ES256"]);
    assert.deepEqual(v.claims, { sub: "a", n: 1 }); assert.deepEqual(v.header, { alg: "ES256", typ: "JWT", kid: "k1" });
    assert.deepEqual((await JWS.verify(await JWS.sign({ a: 1 }, r.privateKey, { alg: "RS256" }), r.publicKey, ["RS256", "ES256"])).claims, { a: 1 });
    const secret = "s".repeat(40), h = await JWS.sign({ iss: "x" }, secret, { alg: "HS256" }), [hd, body, sig] = h.split(".");
    assert.equal(sig, crypto.createHmac("sha256", secret).update(hd + "." + body).digest("base64url"), "the same bytes Node's HMAC gives");
  });
  test("JWS-02 a token signed by Node's crypto verifies, and a library token verifies with Node's crypto", async () => {
    const e = ec();
    assert.deepEqual((await JWS.verify(byHand(e.privateKey, { alg: "ES256", typ: "JWT" }, { ok: true }), e.publicKey, ["ES256"])).claims, { ok: true });
    const [h, p, s] = (await JWS.sign({ ok: 1 }, e.privateKey, { alg: "ES256" })).split(".");
    assert.equal(crypto.verify("sha256", Buffer.from(h + "." + p), { key: e.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")), true);
  });
  test("JWS-03 refusals: the form, the algorithm, the signature, the payload", async () => {
    const e = ec(), other = ec(), good = byHand(e.privateKey, { alg: "ES256" }, { a: 1 });
    assert.equal(await code(JWS.verify("not.a.jwt", e.publicKey, ["ES256"])), "header");
    for (const bad of ["", "a.b", "a.b.c.d", "a.b.", good + "=", good.replace(".", ". ")]) assert.equal(await code(JWS.verify(bad, e.publicKey, ["ES256"])), "form", JSON.stringify(bad));
    assert.equal(await code(JWS.verify(good, other.publicKey, ["ES256"])), "signature");
    assert.equal(await code(JWS.verify(good.slice(0, -4) + "AAAA", e.publicKey, ["ES256"])), "signature");
    const [h, , s] = good.split(".");
    assert.equal(await code(JWS.verify(h + "." + part({ a: 2 }) + "." + s, e.publicKey, ["ES256"])), "signature", "a changed payload");
    assert.equal(await code(JWS.verify(good, e.publicKey, ["RS256"])), "alg", "an algorithm the caller does not accept");
    assert.equal(await code(JWS.verify(part({ alg: "none" }) + "." + part({ a: 1 }) + ".AA", e.publicKey, ["ES256"])), "alg", "alg none");
    // HS256 with the public key's bytes as the secret (the classic confusion): refused by the caller's list
    const spki = e.publicKey.export({ type: "spki", format: "der" }), t = part({ alg: "HS256" }) + "." + part({ a: 1 });
    assert.equal(await code(JWS.verify(t + "." + crypto.createHmac("sha256", spki).update(t).digest("base64url"), e.publicKey, ["ES256"])), "alg");
    for (const payload of ["[1]", "\"x\"", "not json"]) { const u = part({ alg: "ES256" }) + "." + b64u(payload); assert.equal(await code(JWS.verify(u + "." + b64u(crypto.sign("sha256", Buffer.from(u), { key: e.privateKey, dsaEncoding: "ieee-p1363" })), e.publicKey, ["ES256"])), "form", payload); }
  });
  test("JWS-04 a payload cannot set an object's prototype, and a JWK that is not a key is refused", async () => {
    const e = ec(), u = part({ alg: "ES256" }) + "." + b64u('{"__proto__":{"admin":true},"a":1}');
    const v = await JWS.verify(u + "." + b64u(crypto.sign("sha256", Buffer.from(u), { key: e.privateKey, dsaEncoding: "ieee-p1363" })), e.publicKey, ["ES256"]);
    assert.equal(v.claims.admin, undefined); assert.equal(v.claims.a, 1);
    assert.equal(await code(JWS.keyFromJwk({ kty: "EC", crv: "P-256", x: "AA", y: "AA" }, "ES256")), "key");
    const jwk = e.publicKey.export({ format: "jwk" });
    assert.deepEqual((await JWS.verify(byHand(e.privateKey, { alg: "ES256" }, { j: 1 }), await JWS.keyFromJwk(jwk, "ES256"), ["ES256"])).claims, { j: 1 });
  });
});
