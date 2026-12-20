"use strict";
/**
 * Web Push with Node's built-in crypto only (wave 10, Todoist #35 / Mindwtr 170).
 *   - VAPID (RFC 8292): an ES256 JWT signed with the server's P-256 key; header `Authorization: vapid t=<jwt>, k=<key>`.
 *   - Message encryption (RFC 8291) with the aes128gcm content coding (RFC 8188): one record, ECDH P-256 + HKDF-SHA-256.
 * Written from the RFC texts. encrypt() takes optional {salt, asPrivate} so tests can replay the RFC 8291 test vector.
 */
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security"); // safe JSON (app/lib/sync-merge.js safeJSON)

const b64u = buf => Buffer.from(buf).toString("base64url");
const unb64u = s => Buffer.from(String(s || "").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_"), "base64url");
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();
/** HKDF (RFC 5869) with one expand block (L ≤ 32), as RFC 8291 uses it. */
const hkdf = (salt, ikm, info, len) => hmac(hmac(salt, ikm), Buffer.concat([info, Buffer.from([1])])).subarray(0, len);

/** A new VAPID key pair as {publicKey (65-byte uncompressed point, base64url), privateKey (32 bytes, base64url)}. */
function generateVapidKeys() {
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}
/** KeyObject for a raw P-256 private key + its public point. */
function privateKeyObject(publicKey, privateKey) {
  const pub = unb64u(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID public key must be an uncompressed P-256 point");
  return crypto.createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: b64u(unb64u(privateKey)) }, format: "jwk" });
}
function publicKeyObject(publicKey) {
  const pub = unb64u(publicKey);
  return crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: "jwk" });
}

/** VAPID JWT for a push endpoint: aud = the endpoint's origin, exp ≤ 24 h ahead (12 h by default), sub = contact. */
function vapidJwt(endpoint, { publicKey, privateKey, subject = "mailto:admin@localhost", now = Date.now(), ttlSec = 12 * 3600 }) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + ttlSec, sub: subject }));
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key: privateKeyObject(publicKey, privateKey), dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64u(sig)}`;
}
/** Check a VAPID JWT against a public key (used by tests and the fake push service). → claims or null. */
function verifyVapidJwt(jwt, publicKey) {
  const [h, b, s] = String(jwt || "").split(".");
  if (!h || !b || !s) return null;
  const ok = crypto.verify("sha256", Buffer.from(`${h}.${b}`), { key: publicKeyObject(publicKey), dsaEncoding: "ieee-p1363" }, unb64u(s));
  if (!ok) return null;
  try { return safeJsonParse(unb64u(b).toString("utf8"), { maxDepth: 8 }); } catch { return null; }
}

/**
 * RFC 8291 encryption → the aes128gcm body (salt ‖ rs ‖ idlen ‖ keyid ‖ ciphertext).
 * sub: {keys: {p256dh, auth}} (base64url, as PushSubscription.toJSON() gives them).
 */
function encrypt(plaintext, sub, { salt = crypto.randomBytes(16), asPrivate = null, rs = 4096, pad = 0 } = {}) {
  const uaPublic = unb64u(sub && sub.keys && sub.keys.p256dh);
  const authSecret = unb64u(sub && sub.keys && sub.keys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("subscription p256dh must be a 65-byte P-256 point");
  if (authSecret.length < 16) throw new Error("subscription auth secret must be 16 bytes");
  const ecdh = crypto.createECDH("prime256v1");
  if (asPrivate) ecdh.setPrivateKey(unb64u(asPrivate)); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const data = Buffer.concat([Buffer.from(plaintext), Buffer.from([2]), Buffer.alloc(pad)]); // 0x02: last (only) record
  if (data.length + 16 > rs) throw new Error("push payload too large for one record");
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ct = Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); Buffer.from(salt).copy(head, 0); head.writeUInt32BE(rs, 16); head[20] = asPublic.length;
  return Buffer.concat([head, asPublic, ct]);
}
/** RFC 8291 decryption with the user agent's keys (tests / fake push service). → Buffer. */
function decrypt(body, { uaPrivate, uaPublic, auth }) {
  body = Buffer.from(body);
  const salt = body.subarray(0, 16); const idlen = body[20]; const asPublic = body.subarray(21, 21 + idlen); const ct = body.subarray(21 + idlen);
  const ecdh = crypto.createECDH("prime256v1"); ecdh.setPrivateKey(unb64u(uaPrivate));
  const ua = uaPublic ? unb64u(uaPublic) : ecdh.getPublicKey();
  const ikm = hkdf(unb64u(auth), ecdh.computeSecret(asPublic), Buffer.concat([Buffer.from("WebPush: info\0"), ua, asPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = plain.length - 1; while (end >= 0 && plain[end] === 0) end--;
  if (plain[end] !== 2) throw new Error("bad record delimiter");
  return plain.subarray(0, end);
}

/**
 * Send one push message. → {status, ok, gone} (gone: 404/410, the subscription is dead and should be removed).
 * opts: {vapid: {publicKey, privateKey, subject}, fetchImpl (required: the caller's SSRF-safe fetcher, src/safe-fetch.js;
 * there is no fall-back to the built-in fetch), ttl, urgency, topic, now}
 */
async function sendPush(sub, payload, { vapid, fetchImpl, ttl = 3600, urgency = "high", topic = null, now = Date.now() } = {}) {
  if (typeof fetchImpl !== "function") throw new TypeError("sendPush needs opts.fetchImpl (the server's safe fetcher)");
  const { headers, body } = preparePush(sub, payload, { vapid, ttl, urgency, topic, now });
  const r = await fetchImpl(sub.endpoint, { method: "POST", headers, body });
  try { await r.arrayBuffer(); } catch { /* ignore */ }
  return { status: r.status, ok: r.status >= 200 && r.status < 300, gone: r.status === 404 || r.status === 410 };
}

/**
 * The request sendPush makes, without sending it: {endpoint, headers, body: Buffer} (encrypted for the subscription,
 * VAPID-signed with these keys). The message bus carries it as a trellis.job.push job (src/push-hooks.js pushVia), so the
 * node that sends it needs neither the subscription's keys nor this server's VAPID key.
 */
function preparePush(sub, payload, { vapid, ttl = 3600, urgency = "high", topic = null, now = Date.now() } = {}) {
  const body = encrypt(typeof payload === "string" ? payload : JSON.stringify(payload), sub);
  const headers = {
    "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", TTL: String(ttl), Urgency: urgency,
    Authorization: `vapid t=${vapidJwt(sub.endpoint, Object.assign({ now }, vapid))}, k=${vapid.publicKey}`,
  };
  if (topic) headers.Topic = String(topic).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  return { endpoint: sub.endpoint, headers, body };
}

module.exports = { generateVapidKeys, vapidJwt, verifyVapidJwt, encrypt, decrypt, sendPush, preparePush, b64u, unb64u, hkdf };
