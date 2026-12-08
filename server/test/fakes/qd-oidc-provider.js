"use strict";
/* A local fake OpenID provider for the wave Q government presets (test/qd-gov-oidc.test.js): it stands in for GOV.UK One
   Login, EU Login, FranceConnect and a Keycloak broker (BundID, SPID, CIE behind it). Written from the providers' public
   OIDC documentation; never a real provider.
   Endpoints: discovery, JWKS, /token (authorization_code with PKCE; client auth by private_key_jwt — the assertion is
   checked against the client's registered public JWK, aud = the token endpoint, iss = sub = client id, exp, unique jti — or
   by client_secret_post / client_secret_basic), /userinfo (JSON, or a signed JWT when userinfoJwt is set).
   The test plays the browser: provider.approve(authUrl, claims) gives a code for the authorization URL Trellis built. */
const http = require("node:http");
const crypto = require("node:crypto");

const b64u = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");

async function startProvider({ alg = "ES256", prefix = "", clientId = "trellis", clientJwk = null, clientSecret = null, userinfoJwt = false } = {}) {
  const key = alg === "ES256" ? crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }) : crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "idp-" + alg.toLowerCase();
  const P = { codes: new Map(), tokens: new Map(), jtis: new Set(), calls: [], clientJwk, clientSecret, userinfo: {}, lastAuthQuery: null, iss: "" };
  function sign(claims, o = {}) {
    const h = b64u({ alg: o.alg || alg, kid: o.kid || kid, typ: o.typ || "JWT" }), p = b64u(claims), input = h + "." + p;
    const k = o.key || key.privateKey;
    return input + "." + crypto.sign("sha256", Buffer.from(input), (o.alg || alg) === "ES256" ? { key: k, dsaEncoding: "ieee-p1363" } : k).toString("base64url");
  }
  P.sign = sign;
  /** Check a private_key_jwt client assertion → null when good, else the reason. */
  function checkAssertion(jwt, tokenUrl) {
    if (!P.clientJwk) return "no client key registered";
    const parts = String(jwt || "").split(".");
    if (parts.length !== 3) return "not a JWS";
    const h = JSON.parse(Buffer.from(parts[0], "base64url")), c = JSON.parse(Buffer.from(parts[1], "base64url"));
    const pub = crypto.createPublicKey({ key: P.clientJwk, format: "jwk" });
    const ok = crypto.verify("sha256", Buffer.from(parts[0] + "." + parts[1]), h.alg === "ES256" ? { key: pub, dsaEncoding: "ieee-p1363" } : pub, Buffer.from(parts[2], "base64url"));
    if (!ok) return "bad signature";
    if (h.kid !== P.clientJwk.kid) return "unknown kid";
    if (c.iss !== clientId || c.sub !== clientId) return "iss/sub";
    if (c.aud !== tokenUrl) return "aud";
    const now = Math.floor(Date.now() / 1000);
    if (!(c.exp > now && c.exp - now <= 600)) return "exp";
    if (!c.jti || P.jtis.has(c.jti)) return "jti";
    P.jtis.add(c.jti);
    return null;
  }
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const path = u.pathname.slice(prefix.length);
    const json = (s, o, type = "application/json") => { res.writeHead(s, { "Content-Type": type }); res.end(typeof o === "string" ? o : JSON.stringify(o)); };
    if (path === "/.well-known/openid-configuration") return json(200, { issuer: P.iss, authorization_endpoint: P.iss + "/authorize", token_endpoint: P.iss + "/token", jwks_uri: P.iss + "/jwks", userinfo_endpoint: P.iss + "/userinfo", backchannel_logout_supported: true, token_endpoint_auth_methods_supported: ["private_key_jwt", "client_secret_post", "client_secret_basic"] });
    if (path === "/jwks") return json(200, { keys: [Object.assign(key.publicKey.export({ format: "jwk" }), { kid, alg, use: "sig" })] });
    if (path === "/userinfo") {
      const m = /^Bearer (\S+)$/.exec(req.headers.authorization || ""); const t = m && P.tokens.get(m[1]);
      if (!t) return json(401, { error: "invalid_token" });
      const info = Object.assign({ sub: t.sub }, t.userinfo);
      return userinfoJwt ? json(200, sign(Object.assign({ iss: P.iss, aud: clientId }, info)), "application/jwt") : json(200, info);
    }
    if (path === "/token" && req.method === "POST") {
      let body = ""; req.on("data", c => { body += c; }); req.on("end", () => {
        const f = new URLSearchParams(body); P.calls.push({ form: Object.fromEntries(f), auth: req.headers.authorization || null });
        if (f.get("client_assertion_type")) { const why = checkAssertion(f.get("client_assertion"), P.iss + "/token"); if (why) return json(401, { error: "invalid_client", error_description: why }); }
        else if (P.clientSecret) {
          const basic = /^Basic (\S+)$/.exec(req.headers.authorization || "");
          const given = basic ? decodeURIComponent(Buffer.from(basic[1], "base64").toString().split(":")[1] || "") : f.get("client_secret");
          if (given !== P.clientSecret) return json(401, { error: "invalid_client" });
        } else return json(401, { error: "invalid_client", error_description: "no client authentication" });
        const c = P.codes.get(f.get("code")); P.codes.delete(f.get("code"));
        if (!c) return json(400, { error: "invalid_grant" });
        if (crypto.createHash("sha256").update(f.get("code_verifier") || "").digest("base64url") !== c.challenge) return json(400, { error: "invalid_grant", error_description: "PKCE" });
        if (f.get("redirect_uri") !== c.redirectUri) return json(400, { error: "invalid_grant" });
        const now = Math.floor(Date.now() / 1000);
        const at = "at-" + crypto.randomBytes(12).toString("hex");
        P.tokens.set(at, { sub: c.claims.sub, userinfo: c.userinfo });
        return json(200, { access_token: at, token_type: "Bearer", id_token: c.raw || sign(Object.assign({ iss: P.iss, aud: clientId, nonce: c.nonce, iat: now, exp: now + 300 }, c.claims)) });
      });
      return;
    }
    json(404, { error: "not found" });
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  P.iss = `http://127.0.0.1:${server.address().port}${prefix}`;
  /** The browser step: approve the authorization URL Trellis built → a code. claims: the ID token's (sub, vot, acr, sid …);
      userinfo: extra userinfo claims; raw: an ID token to send as is; nonce: override. */
  P.approve = (authUrl, { claims = {}, userinfo = {}, raw = null, nonce = null } = {}) => {
    const q = Object.fromEntries(new URL(authUrl).searchParams); P.lastAuthQuery = q;
    const code = "code-" + crypto.randomBytes(8).toString("hex");
    P.codes.set(code, { challenge: q.code_challenge, nonce: nonce || q.nonce, redirectUri: q.redirect_uri, claims: Object.assign({ sub: "urn:fdc:example:user-1" }, claims), userinfo, raw });
    return { code, state: q.state };
  };
  /** A back-channel logout token (OpenID Connect Back-Channel Logout 1.0). */
  P.logoutToken = (claims = {}, o = {}) => sign(Object.assign({ iss: P.iss, aud: clientId, iat: Math.floor(Date.now() / 1000), jti: crypto.randomUUID(), events: { "http://schemas.openid.net/event/backchannel-logout": {} } }, claims), o);
  P.close = () => new Promise(r => server.close(r));
  return P;
}

module.exports = { startProvider };
