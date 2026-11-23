// @ts-check
/* Trellis device identity (docs/P2P-MULTIUSER-PLAN.md "F-A"; CONTRACT.md "Device identity"). A classic script and a
 * CommonJS module (app/test/identity.test.js). Nothing runs at load: the keys are made on the first call that needs them
 * (the first use of a Labs feature), and no page code calls this yet (step P1 has no UI).
 *
 * Each device has two WebCrypto key pairs, both P-256 (available in every browser and WebView Trellis runs in: WKWebView,
 * Android WebView, WebView2; Ed25519 / X25519 can be added later as a second alg):
 *   - ECDSA P-256 / SHA-256 for signing (signatures are IEEE P1363 r||s, 64 bytes);
 *   - ECDH P-256 for key wrapping and handshakes.
 * The private keys are generated non-extractable and kept as CryptoKey objects in IndexedDB (database "trellis-identity",
 * store "keys", record "device"), the scheme TrellisVault uses for its device key (js/security/secrets-and-allowlists.js): never in localStorage,
 * meta, backups or sync (red team WEB-03, SUP-05). Script in the app's origin can use them while it runs, but cannot copy
 * them out. Without IndexedDB the keys live in memory for the session only (create({store}) takes any {get, add} store).
 *
 * fingerprint (kid) = base32(SHA-256(spki(signPub) || spki(dhPub)))[0..26], lower case: 130 bits, the id the signed roster
 *   (lib/roster.js) and envelope v4 (js/sync/sync.js) use for this device. devId = the fingerprint.
 *
 * API (TrellisIdentity.*, the device's own identity; TrellisIdentity.create(opts) makes a separate one):
 *   get() → {devId, kid, fp, signPub, dhPub}       (public keys as base64 SPKI)
 *   sign(bytes) → Uint8Array(64)                    ECDSA P-256 / SHA-256 with the device key
 *   verify(signPub, bytes, sig) → boolean           (static: any P-256 SPKI)
 *   deriveShared(peerDhPub, info, length = 32) → Uint8Array   ECDH(device key, peer) → HKDF-SHA256(salt 0³², info)
 *   wrapFor(peerDhPub, keyBytes, aad) → "w1.<epk>.<iv>.<ct>"   (static) HPKE-style base mode, see below
 *   unwrap(wrapped, aad) → Uint8Array               with the device's ECDH key; {code: "bad_wrap"} when it does not open
 *   fingerprint(signPub, dhPub?) → kid               (static)
 *   forget()                                         drop the stored keys (a new identity next time)
 * Wrapping: an ephemeral ECDH P-256 key pair per wrap; shared = ECDH(ephemeral, recipient); key = HKDF-SHA256(ikm = shared,
 *   salt = 32 zero bytes, info = "trellis-wrap-v1\n" + spki(ephemeral) + spki(recipient)) → AES-256-GCM with a random
 *   96-bit IV and the caller's context as associated data (e.g. [spaceId, epoch, memberId, kid]). The info binds both
 *   public keys (as HPKE's KEM context does), so a wrap cannot be re-targeted. Output fields are base64url. */
"use strict";
const TrellisIdentity = (() => {
  const SIGN = { name: "ECDSA", namedCurve: "P-256" }, SIGALG = { name: "ECDSA", hash: "SHA-256" }, DH = { name: "ECDH", namedCurve: "P-256" };
  const WRAP_INFO = "trellis-wrap-v1\n", WRAP_V = "w1";
  /** @returns {any} */
  const subtle = () => { const c = /** @type {any} */ (globalThis).crypto; if (!c || !c.subtle) throw { code: "no_crypto", message: "This browser can't make device keys (WebCrypto is unavailable)." }; return c.subtle; };
  const enc = (/** @type {any} */ s) => (s instanceof Uint8Array ? s : ArrayBuffer.isView(s) ? new Uint8Array(s.buffer, s.byteOffset, s.byteLength) : s instanceof ArrayBuffer ? new Uint8Array(s) : new TextEncoder().encode(String(s == null ? "" : s)));
  const toB64 = (/** @type {Uint8Array} */ u) => { let bin = ""; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); const G = /** @type {any} */ (globalThis); return G.btoa ? G.btoa(bin) : G.Buffer.from(bin, "binary").toString("base64"); };
  const fromB64 = (/** @type {string} */ s) => { const G = /** @type {any} */ (globalThis); const bin = G.atob ? G.atob(String(s)) : G.Buffer.from(String(s), "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const toB64u = (/** @type {Uint8Array} */ u) => toB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const fromB64u = (/** @type {string} */ s) => { const t = String(s).replace(/-/g, "+").replace(/_/g, "/"); return fromB64(t + "===".slice((t.length + 3) % 4)); };
  const cat = (/** @type {Uint8Array[]} */ ...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const B32 = "abcdefghijklmnopqrstuvwxyz234567";
  const base32 = (/** @type {Uint8Array} */ u) => { let out = "", bits = 0, val = 0; for (const b of u) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
  const badKey = () => ({ code: "bad_key", message: "That device key isn't a valid P-256 public key." });
  const badWrap = () => ({ code: "bad_wrap", message: "The wrapped key didn't open with this device's key." });

  /** kid of a key pair (dhPub may be absent: a signing-only key). @param {string} signPub @param {string} [dhPub] */
  async function fingerprint(signPub, dhPub) {
    const h = new Uint8Array(await subtle().digest("SHA-256", cat(fromB64(signPub), dhPub ? fromB64(dhPub) : new Uint8Array(0))));
    return base32(h).slice(0, 26);
  }
  /** @param {string} spki @param {any} alg @param {string[]} uses */
  async function importPub(spki, alg, uses) { try { return await subtle().importKey("spki", fromB64(spki), alg, true, uses); } catch (e) { throw badKey(); } }
  /** @param {string} signPub @param {any} bytes @param {Uint8Array | string} sig */
  async function verify(signPub, bytes, sig) {
    try { const k = await importPub(signPub, SIGN, ["verify"]); return !!(await subtle().verify(SIGALG, k, typeof sig === "string" ? fromB64(sig) : sig, enc(bytes))); } catch (e) { return false; }
  }
  /** HKDF-SHA256 → bytes. @param {Uint8Array} ikm @param {Uint8Array} info @param {number} len */
  async function hkdf(ikm, info, len) {
    const base = await subtle().importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info }, base, len * 8));
  }
  /** @param {Uint8Array} epk @param {Uint8Array} rpk @param {Uint8Array} shared */
  async function wrapKey(epk, rpk, shared) {
    const bits = await hkdf(shared, cat(enc(WRAP_INFO), epk, rpk), 32);
    return subtle().importKey("raw", bits, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  }
  /** Wrap keyBytes to a peer's ECDH public key (anyone can; only the holder of the private key unwraps).
      @param {string} peerDhPub @param {Uint8Array} keyBytes @param {any} aad */
  async function wrapFor(peerDhPub, keyBytes, aad) {
    const peer = await importPub(peerDhPub, DH, []);
    const eph = await subtle().generateKey(DH, false, ["deriveBits"]);
    const epk = new Uint8Array(await subtle().exportKey("spki", eph.publicKey)), rpk = fromB64(peerDhPub);
    const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: peer }, eph.privateKey, 256));
    const k = await wrapKey(epk, rpk, shared);
    const iv = new Uint8Array(12); /** @type {any} */ (globalThis).crypto.getRandomValues(iv);
    const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: enc(aad) }, k, enc(keyBytes)));
    return [WRAP_V, toB64u(epk), toB64u(iv), toB64u(ct)].join(".");
  }

  /* ---------- key storage ---------- */
  /** IndexedDB store of CryptoKey records (structured clone keeps them non-extractable). @param {string} [dbName] */
  function idbStore(dbName = "trellis-identity") {
    const idb = /** @type {any} */ (globalThis).indexedDB;
    let dbP = null;
    const db = () => dbP || (dbP = new Promise((res, rej) => {
      let r; try { r = idb.open(dbName, 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = () => r.result.createObjectStore("keys");
      r.onerror = () => rej(r.error || new Error("idb")); r.onsuccess = () => res(r.result);
    }));
    const req = (/** @type {string} */ mode, /** @type {(s: any) => any} */ fn) => db().then(d => new Promise((res, rej) => {
      const tx = d.transaction("keys", mode); const q = fn(tx.objectStore("keys")); let out;
      q.onsuccess = () => { out = q.result; }; tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    }));
    return {
      get: (/** @type {string} */ k) => req("readonly", s => s.get(k)),
      /** Store only if absent (two tabs making keys at once keep the first). */
      add: (/** @type {string} */ k, /** @type {any} */ v) => req("readwrite", s => s.add(v, k)).then(() => true, () => false),
      del: (/** @type {string} */ k) => req("readwrite", s => s.delete(k)),
    };
  }
  function memoryStore() {
    const m = new Map();
    return { get: async (/** @type {string} */ k) => m.get(k), add: async (/** @type {string} */ k, /** @type {any} */ v) => { if (m.has(k)) return false; m.set(k, v); return true; }, del: async (/** @type {string} */ k) => { m.delete(k); }, map: m };
  }

  /** An identity backed by a store ({get(k), add(k, v) → stored?, del(k)}). @param {{store?: any}} [opts] */
  function create(opts = {}) {
    let store = opts.store || null;
    const st = () => store || (store = /** @type {any} */ (globalThis).indexedDB ? idbStore() : memoryStore());
    /** @type {Promise<any> | null} */ let recP = null;
    const ok = (/** @type {any} */ r) => r && r.v === 1 && r.sign && r.sign.privateKey && r.dh && r.dh.privateKey && typeof r.signPub === "string" && typeof r.dhPub === "string" && typeof r.fp === "string";
    async function make() {
      const sign = await subtle().generateKey(SIGN, false, ["sign", "verify"]); // private key non-extractable
      const dh = await subtle().generateKey(DH, false, ["deriveBits"]);
      const signPub = toB64(new Uint8Array(await subtle().exportKey("spki", sign.publicKey)));
      const dhPub = toB64(new Uint8Array(await subtle().exportKey("spki", dh.publicKey)));
      return { v: 1, sign, dh, signPub, dhPub, fp: await fingerprint(signPub, dhPub), createdAt: Date.now() };
    }
    async function load() {
      let rec = null; try { rec = await st().get("device"); } catch (e) { rec = null; }
      if (ok(rec)) return rec;
      const fresh = await make();
      let stored = false; try { stored = await st().add("device", fresh); } catch (e) { stored = false; }
      if (stored) return fresh;
      try { rec = await st().get("device"); } catch (e) { rec = null; } // another tab won the race: use its keys
      if (ok(rec)) return rec;
      store = memoryStore(); await store.add("device", fresh); return fresh; // storage unusable: this session only
    }
    const rec = () => recP || (recP = load().catch(e => { recP = null; throw e; }));
    const id = {
      async get() { const r = await rec(); return { devId: r.fp, kid: r.fp, fp: r.fp, signPub: r.signPub, dhPub: r.dhPub }; },
      /** @param {any} bytes */
      async sign(bytes) { const r = await rec(); return new Uint8Array(await subtle().sign(SIGALG, r.sign.privateKey, enc(bytes))); },
      /** A signer for lib/roster.js signOp and js/sync/sync.js sealBatch4: {kid, sign(bytes)}. */
      async signer() { const r = await rec(); return { kid: r.fp, sign: (/** @type {any} */ b) => id.sign(b) }; },
      /** @param {string} peerDhPub @param {any} info @param {number} [length] */
      async deriveShared(peerDhPub, info, length = 32) {
        const r = await rec(); const peer = await importPub(peerDhPub, DH, []);
        const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: peer }, r.dh.privateKey, 256));
        return hkdf(shared, enc(info), length);
      },
      wrapFor,
      /** @param {string} wrapped @param {any} aad */
      async unwrap(wrapped, aad) {
        const r = await rec(); const parts = typeof wrapped === "string" ? wrapped.split(".") : [];
        if (parts.length !== 4 || parts[0] !== WRAP_V || wrapped.length > 2048) throw badWrap();
        try {
          const epk = fromB64u(parts[1]), iv = fromB64u(parts[2]), ct = fromB64u(parts[3]);
          if (iv.length !== 12) throw badWrap();
          const pubE = await subtle().importKey("spki", epk, DH, true, []);
          const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: pubE }, r.dh.privateKey, 256));
          const k = await wrapKey(epk, fromB64(r.dhPub), shared);
          return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv, additionalData: enc(aad) }, k, ct));
        } catch (e) { throw badWrap(); }
      },
      async forget() { recP = null; try { await st().del("device"); } catch (e) { /* nothing stored */ } },
    };
    return id;
  }
  /** @type {any} */ let dflt = null;
  const device = () => dflt || (dflt = create());
  return {
    create, memoryStore, idbStore, fingerprint, verify, wrapFor, base32,
    get: () => device().get(), sign: (/** @type {any} */ b) => device().sign(b), signer: () => device().signer(),
    deriveShared: (/** @type {string} */ p, /** @type {any} */ i, /** @type {number} */ n) => device().deriveShared(p, i, n),
    unwrap: (/** @type {string} */ w, /** @type {any} */ a) => device().unwrap(w, a), forget: () => device().forget(),
  };
})();
if (typeof module === "object" && module) module.exports = TrellisIdentity;
