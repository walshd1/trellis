"use strict";
/* Shared bits of the wave Q (qb) local fakes: a tiny HTTP server with JSON helpers, an OAuth code store with a PKCE check,
   RS256 ID-token signing and a JWKS. Never contacts anything but loopback; no real credentials. */
const http = require("node:http");
const crypto = require("node:crypto");

const b64u = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const JWKS = { keys: [Object.assign(rsa.publicKey.export({ format: "jwk" }), { kid: "fk1", alg: "RS256", use: "sig" })] };
/** Sign claims as an RS256 compact JWS with the fake's key. */
function signJwt(claims, kid = "fk1") {
  const input = b64u({ alg: "RS256", kid, typ: "JWT" }) + "." + b64u(claims);
  return input + "." + crypto.sign("sha256", Buffer.from(input), rsa.privateKey).toString("base64url");
}
/** Start a loopback server; handler(req, res, {u, body, json, text}) where body is the raw request text. → {server, base, close} */
async function serve(handler) {
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => { body += c; });
    req.on("end", () => {
      const u = new URL(req.url, "http://x");
      const json = (s, o, h = {}) => { res.writeHead(s, Object.assign({ "Content-Type": "application/json" }, h)); res.end(o === undefined ? "" : JSON.stringify(o)); };
      const text = (s, t, h = {}) => { res.writeHead(s, Object.assign({ "Content-Type": "text/plain" }, h)); res.end(t); };
      Promise.resolve(handler(req, res, { u, body, json, text })).catch(e => { try { json(500, { error: String(e && e.message || e) }); } catch { /* closed */ } });
    });
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base, close: () => new Promise(r => server.close(r)) };
}
/** OAuth code store: approve(authUrl, extra) mints a code for an authorization URL (as the provider would after consent). */
function codeStore() {
  const codes = new Map();
  return {
    codes,
    approve(authUrl, extra = {}) {
      const q = new URL(authUrl).searchParams; const code = "code-" + crypto.randomBytes(8).toString("hex");
      codes.set(code, Object.assign({ challenge: q.get("code_challenge"), method: q.get("code_challenge_method"), redirectUri: q.get("redirect_uri"), clientId: q.get("client_id"), scope: q.get("scope"), nonce: q.get("nonce") }, extra));
      return { code, state: q.get("state"), redirectUri: q.get("redirect_uri") };
    },
    /** Take a code for a token request form → the stored entry, or an error string. */
    take(f, { clientId, clientSecret }) {
      const c = codes.get(f.get("code")); codes.delete(f.get("code"));
      if (!c) return "invalid_grant";
      if (c.method !== "S256" || crypto.createHash("sha256").update(f.get("code_verifier") || "").digest("base64url") !== c.challenge) return "invalid_grant";
      if (f.get("redirect_uri") !== c.redirectUri || f.get("client_id") !== clientId || c.clientId !== clientId) return "invalid_grant";
      if (clientSecret && f.get("client_secret") !== clientSecret) return "invalid_client";
      return c;
    },
  };
}
const rid = () => crypto.randomBytes(8).toString("hex");

module.exports = { serve, codeStore, signJwt, JWKS, b64u, rid };
