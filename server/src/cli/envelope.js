"use strict";
/**
 * The app's end-to-end sync encryption (app/js/sync/sync.js, "end-to-end encryption"; CONTRACT.md "Encrypted relay"),
 * re-implemented byte-compatibly with node:crypto webcrypto for the command-line client:
 *   envelope v2 {format:"trellis-sync-enc", v:2, kdf, salt, iv, data} (base64), kdf one of
 *     {name:"PBKDF2", hash:"SHA-256", iterations}: key = PBKDF2-SHA256(passphrase, salt, iterations), iterations in
 *       [310000, 10000000]; associated data = JSON [format, v, kdf.name, kdf.hash, kdf.iterations, salt, iv];
 *     {name:"argon2id", m, t, p} (package l-crypto): key = Argon2id(passphrase, salt, m KiB, t passes, p lanes) → 32 bytes,
 *       through the app's lib/kdf.js and hash-wasm's argon2 build (vendor/kdf.js, vendor/argon2.umd.min.js, copied by
 *       scripts/vendor.js), whose argonOf limits apply (anything else is refused, never clamped); associated data = JSON
 *       [format, v, "argon2id", m, t, p, salt, iv];
 *   → AES-256-GCM; plaintext = "TRELLIS-ENC2\n" + JSON meta {deviceId, savedAt, ctr, vector?, partial?, gen?, retired?} +
 *   "\n" + snapshot JSON.
 * The client writes under the key (and settings) of the copy it read, so it reads and writes both kinds; it keeps the
 * sealed key generation (gen, retired) of that copy in what it writes. v1 envelopes (no associated data, no meta) are read,
 * never written. The test server/test/cli-encrypted.test.js checks the format against the app's own sync.js in both
 * directions.
 */
const { webcrypto } = require("node:crypto");
const { safeJsonParse } = require("../security");
const { CliError } = require("./config");

const subtle = webcrypto.subtle;
const ENC_FORMAT = "trellis-sync-enc", ENC_ITER = 310000, ENC_ITER_MAX = 10000000, PT2 = "TRELLIS-ENC2\n";
const iterOf = n => (Number.isInteger(n) && n >= ENC_ITER && n <= ENC_ITER_MAX ? n : null);
const b64 = u => Buffer.from(u).toString("base64");
const unb64 = s => new Uint8Array(Buffer.from(String(s), "base64"));
const isEnvelope = o => !!o && typeof o === "object" && o.format === ENC_FORMAT;
/** The app's lib/kdf.js (vendored next to the server), loaded on the first Argon2id envelope. */
const kdfLib = () => { try { return require("../../vendor/kdf.js"); } catch { throw new CliError("this copy of the server has no Argon2id code (vendor/kdf.js); run `npm run vendor`"); } };
const kdfAad = k => (k && k.name === "argon2id" ? [k.name, k.m, k.t, k.p] : [k && k.name, k && k.hash, k && k.iterations]);
const aadOf = env => new TextEncoder().encode(JSON.stringify([env.format, env.v, ...kdfAad(env.kdf), env.salt, env.iv]));

/** The key id of an envelope: {salt, iterations} (PBKDF2) or {salt, kdf: {name: "argon2id", m, t, p}}, plus id (a string
 * naming both); refuses KDF settings the app refuses. */
function kdfOf(env) {
  if (!isEnvelope(env) || (env.v !== 1 && env.v !== 2)) throw new CliError(env && env.v === 4 ? "this sync space is an end-to-end encrypted shared space (signed v4 data); the command-line client can't open it" : "the encrypted sync data was made by a newer version of Trellis");
  if (typeof env.salt !== "string" || typeof env.iv !== "string" || typeof env.data !== "string") throw new CliError("the encrypted sync data is damaged");
  if (env.v === 2 && env.kdf && env.kdf.name === "argon2id") {
    const a = kdfLib().argonOf(env.kdf); if (!a) throw new CliError("the encrypted sync data uses key-derivation settings Trellis doesn't accept");
    return { salt: env.salt, kdf: a, id: `${env.salt}#argon2id:${a.m}:${a.t}:${a.p}` };
  }
  const it = env.v === 1 && (!env.kdf || env.kdf.iterations == null) ? ENC_ITER : iterOf(env.kdf && env.kdf.iterations);
  if (!it || (env.v === 2 && (env.kdf.name !== "PBKDF2" || env.kdf.hash !== "SHA-256"))) throw new CliError("the encrypted sync data uses key-derivation settings Trellis doesn't accept");
  return { salt: env.salt, iterations: it, id: `${env.salt}#${it}` };
}
/** The AES-256-GCM key (extractable) for passphrase and salt: k an iteration count (PBKDF2) or {name: "argon2id", m, t, p}. */
async function deriveKey(passphrase, salt, k) {
  if (!passphrase) throw new CliError("the sync passphrase is empty", 2);
  if (k && typeof k === "object" && k.name === "argon2id") return subtle.importKey("raw", await kdfLib().derive(String(passphrase), unb64(salt), k), { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
  const base = await subtle.importKey("raw", new TextEncoder().encode(String(passphrase)), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: k }, base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}
const exportKey = async key => b64(new Uint8Array(await subtle.exportKey("raw", key)));
const importKey = raw => subtle.importKey("raw", unb64(raw), { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);

/** Decrypt → {text, meta, v}. A wrong passphrase fails AES-GCM authentication. */
async function open(env, key, { maxBytes = 80 * 1024 * 1024 } = {}) {
  kdfOf(env);
  if (env.data.length > maxBytes * 1.4) throw new CliError("the encrypted sync data is too large");
  let pt;
  try { pt = await subtle.decrypt(env.v === 2 ? { name: "AES-GCM", iv: unb64(env.iv), additionalData: aadOf(env) } : { name: "AES-GCM", iv: unb64(env.iv) }, key, unb64(env.data)); }
  catch { throw new CliError("the sync passphrase is wrong, so the encrypted sync data couldn't be opened", 3); }
  const text = new TextDecoder().decode(pt);
  if (env.v === 1) return { text, meta: null, v: 1 };
  const a = text.indexOf("\n", PT2.length);
  if (!text.startsWith(PT2) || a < 0) throw new CliError("the encrypted sync data is damaged");
  let meta = null; try { meta = safeJsonParse(text.slice(PT2.length, a), { maxBytes: 1048576, maxDepth: 32 }); } catch { meta = null; }
  return { text: text.slice(a + 1), meta: meta && typeof meta === "object" && !Array.isArray(meta) ? meta : {}, v: 2 };
}
/** Encrypt a snapshot text as a v2 envelope under the key id kdfOf gave ({salt, iterations} or {salt, kdf}). */
async function seal(text, key, { salt, iterations, kdf }, meta) {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const k = kdf && kdf.name === "argon2id" ? { name: "argon2id", m: kdf.m, t: kdf.t, p: kdf.p } : { name: "PBKDF2", hash: "SHA-256", iterations: iterOf(iterations) || ENC_ITER };
  const env = { format: ENC_FORMAT, v: 2, kdf: k, salt, iv: b64(iv) };
  env.data = b64(new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aadOf(env) }, key, new TextEncoder().encode(PT2 + JSON.stringify(meta || {}) + "\n" + text))));
  return env;
}

module.exports = { ENC_FORMAT, ENC_ITER, isEnvelope, kdfOf, deriveKey, exportKey, importKey, open, seal };
