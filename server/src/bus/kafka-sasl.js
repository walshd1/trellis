"use strict";
/** SASL mechanisms for the Kafka adapter: PLAIN (RFC 4616) and SCRAM-SHA-256 / SCRAM-SHA-512 (RFC 5802, RFC 7677) as
 *  Kafka uses them (KIP-84: no channel binding, gs2 header "n,,"). The client checks the server nonce, the iteration count
 *  and the server signature (constant-time compare). Passwords are used as given (no SASLprep: keep them ASCII). */
const crypto = require("node:crypto");

const MECHS = { "SCRAM-SHA-256": { hash: "sha256", len: 32 }, "SCRAM-SHA-512": { hash: "sha512", len: 64 } };
const MIN_ITERATIONS = 4096, MAX_ITERATIONS = 1000000;

function plainInitial(username, password) {
  return Buffer.concat([Buffer.from([0]), Buffer.from(String(username), "utf8"), Buffer.from([0]), Buffer.from(String(password), "utf8")]);
}

const saslName = s => String(s).replace(/=/g, "=3D").replace(/,/g, "=2C");
function parseAttrs(s) {
  const out = {};
  for (const part of s.split(",")) { const i = part.indexOf("="); if (i === 1) out[part[0]] = part.slice(2); }
  return out;
}
const hmac = (alg, key, data) => crypto.createHmac(alg, key).update(data).digest();
const xor = (a, b) => { const o = Buffer.alloc(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] ^ b[i]; return o; };

class ScramError extends Error { constructor(m) { super("SCRAM: " + m); this.name = "ScramError"; this.code = "KAFKA_SASL"; } }

/** A SCRAM client conversation: first() -> client-first, final(serverFirst) -> client-final, verify(serverFinal). */
function scramClient(mechanism, username, password, nonce = crypto.randomBytes(24).toString("base64").replace(/[=+/]/g, "")) {
  const m = MECHS[mechanism]; if (!m) throw new ScramError("unknown mechanism " + mechanism);
  const bare = `n=${saslName(username)},r=${nonce}`;
  let expectServerSig = null;
  return {
    first: () => Buffer.from("n,," + bare, "utf8"),
    final(serverFirstBuf) {
      const serverFirst = Buffer.from(serverFirstBuf || []).toString("utf8");
      const a = parseAttrs(serverFirst);
      if (a.e) throw new ScramError("server error " + a.e);
      if (!a.r || !a.r.startsWith(nonce) || a.r.length <= nonce.length) throw new ScramError("bad server nonce");
      const iter = Number(a.i);
      if (!Number.isInteger(iter) || iter < MIN_ITERATIONS || iter > MAX_ITERATIONS) throw new ScramError("bad iteration count");
      if (!a.s) throw new ScramError("missing salt");
      const salt = Buffer.from(a.s, "base64");
      const salted = crypto.pbkdf2Sync(Buffer.from(String(password), "utf8"), salt, iter, m.len, m.hash);
      const clientKey = hmac(m.hash, salted, "Client Key");
      const storedKey = crypto.createHash(m.hash).update(clientKey).digest();
      const withoutProof = `c=biws,r=${a.r}`;
      const authMessage = `${bare},${serverFirst},${withoutProof}`;
      const proof = xor(clientKey, hmac(m.hash, storedKey, authMessage));
      expectServerSig = hmac(m.hash, hmac(m.hash, salted, "Server Key"), authMessage);
      return Buffer.from(`${withoutProof},p=${proof.toString("base64")}`, "utf8");
    },
    verify(serverFinalBuf) {
      const a = parseAttrs(Buffer.from(serverFinalBuf || []).toString("utf8"));
      if (a.e) throw new ScramError("server error " + a.e);
      const got = Buffer.from(a.v || "", "base64");
      if (!expectServerSig || got.length !== expectServerSig.length || !crypto.timingSafeEqual(expectServerSig, got)) throw new ScramError("server signature mismatch");
      return true;
    },
  };
}

module.exports = { plainInitial, scramClient, MECHS, saslName, parseAttrs, ScramError };
