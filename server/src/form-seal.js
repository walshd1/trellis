"use strict";
/**
 * Form answers of an end-to-end encrypted library, sealed before they are stored (docs/SECURITY-MODEL.md section 5). The server
 * receives a visitor's answer readable, but the person's device may fetch it an hour or a week later: until then a stolen disk or
 * backup held it in the clear. Now the device publishes the form with a key pair made for it (app/js/notes/form-seal.js): the
 * public half, and the private half sealed under the library's sync key, which the server does not have. Each answer is kept
 * as ciphertext with that sealed private half beside it, so every device that holds the sync key opens it, whatever happened to
 * the form since. This protects what is stored; whoever controls the running server still sees answers as they arrive.
 *
 * Form: seal = {v: 1, pub: <P-256 SPKI, base64>, salt: <of the sync key>, priv: <sealed private half, base64>}.
 * Answer: {id, at, sealed: {v: 1, pub, salt, priv, epk: <SPKI>, iv, data}}: a fresh P-256 pair for each answer; HKDF-SHA256 of the
 * shared secret (salt: both public keys, info "trellis-form-answer-v1") gives an AES-256-GCM key; associated data
 * "<form id>|<answer id>|<at>"; plaintext JSON {fields}.
 *
 * API: cleanSeal(v) → the seal, checked, or null, sealAnswer(seal, formId, sub) → what to store.
 * Used by: src/publish.js. Tests: server/test/e2e-leftovers.test.js ELO-02.
 */
const crypto = require("node:crypto");

const INFO = "trellis-form-answer-v1", B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const text = (v, max) => typeof v === "string" && v.length <= max && B64.test(v);
/** A P-256 public key from its SPKI in base64, or null. */
function pubOf(b64) {
  try { const k = crypto.createPublicKey({ key: Buffer.from(b64, "base64"), format: "der", type: "spki" }); return k.asymmetricKeyType === "ec" && k.asymmetricKeyDetails.namedCurve === "prime256v1" ? k : null; } catch (e) { return null; }
}
/** The seal a device sent with a form, rebuilt field by field, or null when it is not one. */
function cleanSeal(v) {
  if (!v || typeof v !== "object" || v.v !== 1 || !text(v.pub, 200) || !text(v.salt, 200) || !text(v.priv, 1000) || !pubOf(v.pub)) return null;
  return { v: 1, pub: v.pub, salt: v.salt, priv: v.priv };
}
/** The answer sub ({id, at, fields}) as it is stored: sealed to seal.pub. */
function sealAnswer(seal, formId, sub) {
  const e = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }), epk = e.publicKey.export({ type: "spki", format: "der" }), pub = Buffer.from(seal.pub, "base64"), iv = crypto.randomBytes(12);
  const key = Buffer.from(crypto.hkdfSync("sha256", crypto.diffieHellman({ privateKey: e.privateKey, publicKey: pubOf(seal.pub) }), Buffer.concat([epk, pub]), INFO, 32));
  const c = crypto.createCipheriv("aes-256-gcm", key, iv); c.setAAD(Buffer.from(`${formId}|${sub.id}|${sub.at}`));
  const data = Buffer.concat([c.update(JSON.stringify({ fields: sub.fields }), "utf8"), c.final(), c.getAuthTag()]);
  return { id: sub.id, at: sub.at, sealed: Object.assign({}, seal, { epk: epk.toString("base64"), iv: iv.toString("base64"), data: data.toString("base64") }) };
}

module.exports = { cleanSeal, sealAnswer };
