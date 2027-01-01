/* Device credentials and pairing crypto (package j-devices; docs/SECURITY-MODEL.md "5d. Devices"; server/src/devices.js).
 * Pure WebCrypto, no I/O: a classic script in the page (loaded with the "devices" Lazy group, js/sync/devices.js) and a
 * CommonJS module in Node (app/test/device-pairing.test.js).
 *
 *  - Device id: 128 random bits made once per device (crypto.getRandomValues, never a hardware id), kept secret on the
 *    device (the vault / keychain). The server sees only its public id, base64url(SHA-256("trellis-device-id-v1|" ‖ id))
 *    cut to 16 bytes, so a device that learns other devices' ids from the list cannot derive their credentials.
 *  - Credential with end-to-end encryption on: "tdv_" + base64url(HMAC-SHA256(K_auth, id)), K_auth = HKDF-SHA256(the raw
 *    sync key of the current salt, salt 32 zero bytes, info "trellis-device-auth-v1"). Re-derivable from the key and the
 *    device id; a new key (rotation) gives a new credential. Without encryption there is no key: 32 random bytes
 *    (randomCredential), equally strong; a shared per-library secret would let any holder mint any device's credential.
 *  - Pairing: ECDH P-256 key pairs (public keys raw, base64url), 32-byte nonces, the new device's commitment
 *    SHA-256("trellis-pair-commit-v1|pubN|pubA|nonceN") (the server checks the same formula), the 6-digit comparison code
 *    from SHA-256("trellis-pair-sas-v1|pubN|pubA|nonceN|nonceA"), and the sealed box: AES-256-GCM under
 *    HKDF(ECDH secret, salt SHA-256(request id), info "trellis-pair-box-v1|pubN|pubA|nonceN|nonceA"), the request id as
 *    associated data, so a box made for one request or one pair of keys opens for no other.
 * API: TrellisDeviceAuth = {b64u, unb64u, newGuid, publicId, credential, randomCredential, keyPair, nonce, commit, sas,
 *   seal, open}. */
import { safeJSON } from "./sync-merge.js";
const C = globalThis.crypto; const S = () => C.subtle;
const TE = new TextEncoder(); const enc = (/** @type {unknown} */ s) => TE.encode(String(s));
/** Bytes → base64url without padding. @param {Uint8Array | ArrayBuffer} u */
function b64u(u) { const a = u instanceof Uint8Array ? u : new Uint8Array(u); let s = ""; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, ""); }
/** base64url → bytes (throws on characters outside the alphabet). @param {unknown} v */
function unb64u(v) {
  const s = String(v); if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error("not base64url"); // 4n+1 characters: atob's DOMException (fuzzing)
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
const rnd = (/** @type {number} */ n) => { const u = new Uint8Array(n); C.getRandomValues(u); return u; };
const sha = async (/** @type {Uint8Array<ArrayBuffer>} */ u) => new Uint8Array(await S().digest("SHA-256", u));
const cat = (/** @type {Uint8Array[]} */ ...a) => { const n = a.reduce((x, y) => x + y.length, 0); const o = new Uint8Array(n); let i = 0; a.forEach(x => { o.set(x, i); i += x.length; }); return o; };
/** A new secret device id: 16 random bytes, base64url. */
const newGuid = () => b64u(rnd(16));
/** The public id the server lists for device id guid (16 bytes of its SHA-256, base64url: 22 characters). @param {string} guid */
async function publicId(guid) { return b64u((await sha(cat(enc("trellis-device-id-v1|"), unb64u(guid)))).slice(0, 16)); }
/** A random credential (a library without end-to-end encryption). */
const randomCredential = () => "tdv_" + b64u(rnd(32));
/** The credential of device id guid under sync key key (an extractable AES CryptoKey, or its 32 raw bytes).
 *  @param {string} guid @param {CryptoKey | Uint8Array<ArrayBuffer>} key */
async function credential(guid, key) {
  const raw = key instanceof Uint8Array ? key : new Uint8Array(await S().exportKey("raw", key));
  const base = await S().importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const mac = await S().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc("trellis-device-auth-v1") }, base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);
  return "tdv_" + b64u(await S().sign("HMAC", mac, unb64u(guid)));
}
/** A pairing key pair: {priv (CryptoKey), pub (raw public key, base64url)}. */
async function keyPair() { const k = await S().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]); return { priv: k.privateKey, pub: b64u(await S().exportKey("raw", k.publicKey)) }; }
/** A 32-byte random nonce, base64url. */
const nonce = () => b64u(rnd(32));
/** The new device's commitment to its nonce (the server checks the same formula). @param {string} pubN @param {string} pubA @param {string} nonceN */
async function commit(pubN, pubA, nonceN) { return b64u(await sha(enc(`trellis-pair-commit-v1|${pubN}|${pubA}|${nonceN}`))); }
/** The comparison code both screens show: 6 digits ("123 456"). @param {string} pubN @param {string} pubA @param {string} nonceN @param {string} nonceA */
async function sas(pubN, pubA, nonceN, nonceA) { const d = await sha(enc(`trellis-pair-sas-v1|${pubN}|${pubA}|${nonceN}|${nonceA}`)); const n = ((d[0] << 24) >>> 0) + (d[1] << 16) + (d[2] << 8) + d[3]; const s = String(n % 1000000).padStart(6, "0"); return s.slice(0, 3) + " " + s.slice(3); }
/** @typedef {{id: string, pubN: string, pubA: string, nonceN: string, nonceA: string}} PairCtx a pairing request's context */
/** The AES-GCM key of a pairing box: my private key, the other side's public key and the request ctx {id, pubN, pubA, nonceN, nonceA}.
 *  @param {CryptoKey} priv @param {string} otherPub @param {PairCtx} ctx */
async function boxKey(priv, otherPub, ctx) {
  const pub = await S().importKey("raw", unb64u(otherPub), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const bits = await S().deriveBits({ name: "ECDH", public: pub }, priv, 256);
  const base = await S().importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return S().deriveKey({ name: "HKDF", hash: "SHA-256", salt: await sha(enc(ctx.id)), info: enc(`trellis-pair-box-v1|${ctx.pubN}|${ctx.pubA}|${ctx.nonceN}|${ctx.nonceA}`) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
/** Seal obj (JSON) for the other side of the pairing → {iv, ct} (base64url). @param {CryptoKey} priv @param {string} otherPub @param {PairCtx} ctx @param {unknown} obj */
async function seal(priv, otherPub, ctx, obj) {
  const iv = rnd(12); const k = await boxKey(priv, otherPub, ctx);
  return { iv: b64u(iv), ct: b64u(await S().encrypt({ name: "AES-GCM", iv, additionalData: enc(ctx.id) }, k, enc(JSON.stringify(obj)))) };
}
/** Open a box from the other side → the object; throws Error("bad box") when it does not authenticate or is malformed
 * (fuzzing: WebCrypto's DOMExceptions and TypeErrors on a tampered box, key or context reached the pairing screen as
 * "The operation failed for an operation-specific reason").
 * @param {CryptoKey} priv @param {string} otherPub @param {PairCtx} ctx @param {{iv: string, ct: string}} box */
async function open(priv, otherPub, ctx, box) {
  try { return await openBox(priv, otherPub, ctx, box); } catch (e) { throw new Error("bad box"); }
}
/** open() without the error mapping. @param {CryptoKey} priv @param {string} otherPub @param {PairCtx} ctx @param {{iv: string, ct: string}} box */
async function openBox(priv, otherPub, ctx, box) {
  const k = await boxKey(priv, otherPub, ctx);
  const pt = await S().decrypt({ name: "AES-GCM", iv: unb64u(box.iv), additionalData: enc(ctx.id) }, k, unb64u(box.ct));
  const txt = new TextDecoder().decode(pt);
  const SJ = safeJSON;
  const v = SJ.parse(txt, { maxBytes: 65536, maxDepth: 8 });
  if (!v.ok) throw new Error("bad box");
  return v.value;
}
export { b64u, unb64u, newGuid, publicId, credential, randomCredential, keyPair, nonce, commit, sas, seal, open };
export default { b64u, unb64u, newGuid, publicId, credential, randomCredential, keyPair, nonce, commit, sas, seal, open };
