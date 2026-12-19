/* Trellis encryption at rest, pure part (CONTRACT.md "Encryption at rest"; docs/SECURITY-MODEL.md "App lock"). The local
 * library is sealed under a random AES-256-GCM data key; the data key is wrapped (AES-GCM key wrap) by a key derived from
 * the app lock's passphrase. js/security/atrest.js (the page side) keeps the wrap record in localStorage and the sealed
 * records in IndexedDB "trellis-atrest".
 *
 * A classic script in the page (loaded on demand by js/core/storage.js `loadAtRest`) and a CommonJS module in Node
 * (test/l-atrest.test.js). WebCrypto only (globalThis.crypto.subtle, in browsers and in Node 22). No primitive of its own:
 * PBKDF2-SHA256, AES-GCM and AES-GCM key wrapping.
 *
 * Wrap record (localStorage KEY, never synced, never in a backup):
 *   {v: 1, kdf: {name: "PBKDF2", hash: "SHA-256", iter, salt (16 bytes, base64)}, wrap: {iv, ct} (base64: the data key
 *    wrapped with AES-GCM under the derived key, associated data WRAP_AAD), state: "enabling" | "on" | "disabling", at,
 *    wraps? ([{kind: "prf", id (the lock passkey's credential id, base64url), salt (the 32-byte WebAuthn PRF input, base64),
 *    iv, ct}]: the same data key wrapped under HKDF-SHA256(PRF output, salt, info PRF_INFO); associated data
 *    WRAP_AAD + "|prf|" + id)}
 * The passphrase wrap is always there (the fallback); a passkey wrap is added only by someone who can open it with the
 * passphrase (addPrf), a re-wrap for a new passphrase keeps it (same data key), and dropPrf removes it with the passkey.
 * `kdf.name` picks the key derivation from KDFS. Only PBKDF2 is built in; a memory-hard helper (Argon2id) can register
 * itself as KDFS.argon2id = async (passphrase, kdf) → CryptoKey (AES-GCM, usages wrapKey + unwrapKey) and records made with
 * it then say kdf.name "argon2id"; a record naming a KDF this build lacks is refused ("kdf_unavailable"), never guessed.
 * The data key is unwrapped as a non-extractable CryptoKey, so its bytes never reach script.
 *
 * Sealed text: "tra1." + base64(iv (12 random bytes) ‖ AES-GCM ciphertext), with caller-chosen associated data (the
 * record's collection and id) so a sealed record can't be moved to another id or collection.
 *
 *   KEY, DB, ITER, MIN_ITER, KDFS, create(passphrase, {iter}) → {rec, key}, unlock(rec, passphrase) → key (throws
 *   {code: "wrong" | "bad_record" | "kdf_unavailable"}), rewrap(rec, oldPassphrase, newPassphrase) → rec, norm(rec),
 *   seal(key, aad, text) → string, open(key, aad, sealed) → text, sealBytes / openBytes, isSealed(x), b64 / unb64,
 *   prfSalt() → a new PRF input, addPrf(rec, passphrase, {id, salt, out}) → rec, unlockPrf(rec, id, out) → key (throws
 *   {code: "no_wrap" | "wrong" | "bad_record"}), prfWrap(rec, id) → wrap | null, dropPrf(rec) → rec */
const KEY = "trellis-atrest-v1";
const DB = "trellis-atrest";
const ITER = 600000; // OWASP's 2023 figure for PBKDF2-HMAC-SHA256, as the lock's own hash
const MIN_ITER = 310000;
const PREFIX = "tra1.";
const TE = new TextEncoder(), TD = new TextDecoder();
const WRAP_AAD = TE.encode("trellis-atrest-v1|data-key");
const subtle = () => { const c = globalThis.crypto; if (!c || !c.subtle) throw err("no_crypto"); return c.subtle; };
const rand = (/** @type {number} */ n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
/** @param {string} code */
const err = code => Object.assign(new Error(code), { code });
/** Base64 of bytes, in 32 KB chunks so a large buffer does not overflow the argument list. @param {Uint8Array} u */
const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, /** @type {any} */ (u.subarray(i, i + 0x8000))); return btoa(s); };
// dup-ok: lib/ module, self-contained (lib/applock.js unb64 is loaded only with the lock)
const unb64 = (/** @type {string} */ s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aadOf = (/** @type {string} */ a) => TE.encode("trellis-atrest-v1|" + a);

/** Key derivations by kdf.name → an AES-GCM key that wraps and unwraps the data key. @type {Record<string, (p: string, kdf: any) => Promise<CryptoKey>>} */
const KDFS = {
  async PBKDF2(passphrase, kdf) {
    const base = await subtle().importKey("raw", TE.encode(String(passphrase).normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(kdf.salt), iterations: kdf.iter }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
  },
};
/** The wrapping key for kdf (a record's kdf object), or throws "kdf_unavailable". @param {string} passphrase @param {any} kdf */
async function kek(passphrase, kdf) { const f = Object.prototype.hasOwnProperty.call(KDFS, kdf.name) ? KDFS[kdf.name] : null; if (!f) throw err("kdf_unavailable"); return f(passphrase, kdf); }
/** A stored wrap record, checked; null when it is not one. PBKDF2 records need at least MIN_ITER iterations. @param {any} r */
function norm(r) {
  if (!r || typeof r !== "object" || r.v !== 1 || !r.kdf || typeof r.kdf !== "object" || !r.wrap || typeof r.wrap.iv !== "string" || typeof r.wrap.ct !== "string") return null;
  const k = r.kdf; if (typeof k.name !== "string" || typeof k.salt !== "string") return null;
  if (k.name === "PBKDF2" && (k.hash !== "SHA-256" || !(k.iter >= MIN_ITER && k.iter <= 10000000))) return null;
  const wraps = normWraps(r.wraps);
  return Object.assign({ v: 1, kdf: Object.assign({}, k), wrap: { iv: r.wrap.iv, ct: r.wrap.ct }, state: ["enabling", "on", "disabling"].includes(r.state) ? r.state : "on", at: +r.at || 0 }, wraps.length ? { wraps } : {});
}
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** The well-formed passkey (PRF) wraps of a record, at most 4; anything else is dropped. @param {any} list @returns {any[]} */
const normWraps = list => (Array.isArray(list) ? list : []).filter(w => w && w.kind === "prf" && typeof w.id === "string" && /^[A-Za-z0-9_-]{16,1400}$/.test(w.id) && [w.salt, w.iv, w.ct].every(x => typeof x === "string" && x.length <= 200 && B64.test(x))).slice(0, 4).map(w => ({ kind: "prf", id: w.id, salt: w.salt, iv: w.iv, ct: w.ct }));
/** Unwrap the data key of wrap w with kek k (extractable only for a re-wrap) and associated data aad (the passphrase
 * wrap's by default). @param {any} w @param {CryptoKey} k @param {boolean} extractable @param {Uint8Array<ArrayBuffer>} [aad] */
const unwrapWith = (w, k, extractable, aad = WRAP_AAD) => subtle().unwrapKey("raw", unb64(w.ct), k, { name: "AES-GCM", iv: unb64(w.iv), additionalData: aad }, { name: "AES-GCM", length: 256 }, extractable, ["encrypt", "decrypt"]);
/** The data key of normalised record r opened with the passphrase, extractable (to wrap it again); throws
 * "kdf_unavailable" or "wrong". @param {any} r @param {string} passphrase */
async function openExtractable(r, passphrase) {
  try { return await unwrapWith(r.wrap, await kek(passphrase, r.kdf), true); } catch (/** @type {any} */ e) { throw err(e && e.code === "kdf_unavailable" ? e.code : "wrong"); }
}
/** Wrap data key dk under a new salt for passphrase → {kdf, wrap}. @param {CryptoKey} dk @param {string} passphrase @param {number} [iter] */
async function wrapNew(dk, passphrase, iter) {
  const kdf = { name: "PBKDF2", hash: "SHA-256", iter: Math.max(MIN_ITER, Math.floor(iter || ITER)), salt: b64(rand(16)) };
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().wrapKey("raw", dk, await kek(passphrase, kdf), { name: "AES-GCM", iv, additionalData: WRAP_AAD }));
  return { kdf, wrap: { iv: b64(iv), ct: b64(ct) } };
}
/** A new data key wrapped for passphrase → {rec (without state), key (the data key, non-extractable)}. @param {string} passphrase @param {{iter?: number}} [o] */
async function create(passphrase, o = {}) {
  const dk = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const rec = Object.assign({ v: 1 }, await wrapNew(dk, passphrase, o.iter));
  return { rec, key: await unlock(rec, passphrase) };
}
/** norm(rec), or throws {code: "bad_record"}. @param {any} rec */
const usable = rec => { const r = norm(rec); if (!r) throw err("bad_record"); return r; };
/** The data key of rec for passphrase (non-extractable); throws {code: "wrong"} when the passphrase does not open it.
 * @param {any} rec @param {string} passphrase */
async function unlock(rec, passphrase) {
  const r = usable(rec);
  const k = await kek(passphrase, r.kdf);
  try { return await unwrapWith(r.wrap, k, false); } catch (e) { throw err("wrong"); }
}
/** The same data key wrapped for a new passphrase (new salt) → the record with new kdf and wrap; passkey wraps stay
 * valid (same data key) and are kept. @param {any} rec @param {string} oldP @param {string} newP */
async function rewrap(rec, oldP, newP) {
  const r = usable(rec);
  return Object.assign({}, rec, await wrapNew(await openExtractable(r, oldP), newP, r.kdf.iter));
}
/* ---- passkey wraps (WebAuthn PRF extension) */
const PRF_INFO = TE.encode("trellis-atrest-v1|prf-kek");
const prfAad = (/** @type {string} */ id) => TE.encode("trellis-atrest-v1|data-key|prf|" + id);
/** The wrapping key from a PRF output: HKDF-SHA256 with the PRF input as salt; outputs shorter than 32 bytes are refused.
 * @param {Uint8Array<ArrayBuffer>} out @param {string} salt base64 */
async function prfKek(out, salt) {
  if (!(out instanceof Uint8Array) || out.length < 32) throw err("wrong");
  const base = await subtle().importKey("raw", out, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: unb64(salt), info: PRF_INFO }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
}
/** A new PRF input (32 random bytes, base64) for a passkey wrap. */
const prfSalt = () => b64(rand(32));
/** The passkey wrap of rec for credential id, or null. @param {any} rec @param {string} id */
const prfWrap = (rec, id) => { const r = norm(rec); return (r && r.wraps && r.wraps.find((/** @type {any} */ w) => w.id === id)) || null; };
/** Wrap rec's data key (opened with the passphrase, which must be right: a passkey wrap is a new way in) under the key
 * from a PRF output → the record with that wrap in place of any earlier one for the same credential.
 * @param {any} rec @param {string} passphrase @param {{id: string, salt: string, out: Uint8Array<ArrayBuffer>}} p */
async function addPrf(rec, passphrase, p) {
  const r = usable(rec);
  const dk = await openExtractable(r, passphrase);
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().wrapKey("raw", dk, await prfKek(p.out, p.salt), { name: "AES-GCM", iv, additionalData: prfAad(p.id) }));
  const w = normWraps([{ kind: "prf", id: p.id, salt: p.salt, iv: b64(iv), ct: b64(ct) }]); if (!w.length) throw err("bad_record");
  return Object.assign({}, rec, { wraps: (r.wraps || []).filter((/** @type {any} */ x) => x.id !== p.id).concat(w).slice(-4) });
}
/** The data key of rec (non-extractable) from the PRF output of passkey id. @param {any} rec @param {string} id @param {Uint8Array<ArrayBuffer>} out */
async function unlockPrf(rec, id, out) {
  usable(rec);
  const w = prfWrap(rec, id); if (!w) throw err("no_wrap");
  const k = await prfKek(out, w.salt);
  try { return await unwrapWith(w, k, false, prfAad(id)); } catch (e) { throw err("wrong"); }
}
/** rec without passkey wraps (the passkey was removed). @param {any} rec */
const dropPrf = rec => { const r = Object.assign({}, rec); delete r.wraps; return r; };
/** Seal bytes under key with associated data aad → iv ‖ ciphertext. @param {CryptoKey} key @param {string} aad @param {Uint8Array<ArrayBuffer>} bytes */
async function sealBytes(key, aad, bytes) {
  const iv = rand(12); const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aadOf(aad) }, key, bytes));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12); return out;
}
/** Open iv ‖ ciphertext made by sealBytes (throws when it does not authenticate). @param {CryptoKey} key @param {string} aad @param {Uint8Array<ArrayBuffer>} u */
async function openBytes(key, aad, u) { return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: u.subarray(0, 12), additionalData: aadOf(aad) }, key, u.subarray(12))); }
/** @param {CryptoKey} key @param {string} aad @param {string} text */
const seal = async (key, aad, text) => PREFIX + b64(await sealBytes(key, aad, TE.encode(text)));
/** @param {CryptoKey} key @param {string} aad @param {string} s */
async function open(key, aad, s) { if (!isSealed(s)) throw err("not_sealed"); return TD.decode(await openBytes(key, aad, unb64(s.slice(PREFIX.length)))); }
const isSealed = (/** @type {any} */ x) => typeof x === "string" && x.startsWith(PREFIX);
/**
 * What the start does with the wrap record r (js/security/atrest.js boot): "plain" (no record: load the plain copy),
 * "interrupted" (turning it on stopped before its commit: the plain copy is whole, drop the half-sealed one and the
 * record) or "sealed" (on, or turning off stopped before its commit: wait for the key and load the sealed copy).
 * @param {any} r
 */
const bootPlan = r => (!r ? "plain" : r.state === "enabling" ? "interrupted" : "sealed");
/**
 * The record to store once the sealed start has the key, or null to keep r: turning it off stopped before its commit,
 * so the sealed copy is still the whole one and the record goes back to "on". @param {any} r
 */
const afterUnlock = r => (r && r.state === "disabling" ? Object.assign({}, r, { state: "on" }) : null);
export { KEY, DB, ITER, MIN_ITER, PREFIX, KDFS, create, unlock, rewrap, norm, seal, open, sealBytes, openBytes, isSealed, b64, unb64, prfSalt, prfWrap, addPrf, unlockPrf, dropPrf, bootPlan, afterUnlock };
export default { KEY, DB, ITER, MIN_ITER, PREFIX, KDFS, create, unlock, rewrap, norm, seal, open, sealBytes, openBytes, isSealed, b64, unb64, prfSalt, prfWrap, addPrf, unlockPrf, dropPrf, bootPlan, afterUnlock };
