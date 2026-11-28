/* Vendored from the Trellis app (lib/peer-proto.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis peer session protocol (docs/P2P-MULTIUSER-PLAN.md 1.3; CONTRACT.md "Peer sync"). Pure: no I/O and no globals
 * besides its own name and WebCrypto (globalThis.crypto, or the `crypto` option: Node tests pass node:crypto's webcrypto).
 * A classic script in the page and a CommonJS module in Node. Transport-agnostic: a session turns bytes from any reliable,
 * ordered link (a WebRTC data channel, a native socket, the in-memory loopback() below) into authenticated messages.
 * Clean-room: built from the plan's description of a SIGMA-I style handshake, not from any other implementation.
 *
 * Frames. frame = u32 big-endian length L (1..MAX_FRAME, 64 KB) + L bytes: kind (1 byte) + body.
 *   kind 1 (handshake): body = UTF-8 JSON of one handshake message (≤ MAX_HS bytes). Accepted only while the handshake runs.
 *   kind 2 (sealed): body = counter (8 bytes, big-endian) + AES-256-GCM(key of this direction, nonce = direction byte + 3
 *     zero bytes + counter, associated data = "tp1" + direction byte + counter, plaintext = more-flag byte + chunk).
 *   An app message (UTF-8 JSON, ≤ MAX_MSG, 8 MB) is cut into chunks (flag 1 = more follow, 0 = the last); the receiver
 *   reassembles under the same cap, checks the nesting depth on the text before parsing (red team R4-01) and the shape of
 *   the message (validate) before handing it over. Each direction's counter starts at 0 and must be exactly the next
 *   number: a repeated, skipped or reordered counter, a frame that does not decrypt, a handshake frame after the handshake
 *   (no plaintext path at all: red team CRY-01), or a sealed frame before it kills the session (state "closed"). Any error
 *   thrown by receive() is a plain {code, message} object; nothing else escapes, whatever the bytes (the fuzzed decoder test).
 *
 * Handshake (I = initiator, R = responder; e = ephemeral ECDH P-256 public key, raw 65 bytes; n = 16 random bytes):
 *   known / psk:  I→R HS1 {t, v, mode, e_I, n_I}
 *                 R→I HS2 {t, e_R, n_R, box: AEAD_k1(ident_R)}
 *                 I→R HS3 {t, box: AEAD_k2(ident_I)}
 *   sas:          I→R HS1 {t, v, mode, commit: SHA-256(e_I || n_I)}        (I is bound before it sees e_R)
 *                 R→I HS2 {t, e_R, n_R}                                    (R reveals first, without seeing e_I)
 *                 I→R HS3 {t, e_I, n_I, box: AEAD_k2(ident_I)}             (R checks the commitment)
 *                 R→I HS4 {t, box: AEAD_k1(ident_R)}
 *   transcript T = canon(HS1) + "\n" + canon({e_R, n_R}) [+ "\n" + canon({e_I, n_I}) in sas mode]; th = SHA-256(T)
 *   k1 | k2 | k_IR | k_RI = HKDF-SHA256(ikm = ECDH(e_I, e_R) || (psk mode: psk) || (bind?), salt = th, info = "trellis-p2p-v1 keys")
 *   (bind: step P7a's optional binding secret, >= 16 bytes, any mode; both ends must pass the same or the boxes don't open)
 *   ident = {signPub, dhPub, devId, sig}: the static device keys (js/spaces/identity.js), devId = their fingerprint (checked), sig =
 *     ECDSA P-256 over "trellis-p2p-hs-v1\n" + role + "\n" + hex(th) + "\n" + gid. The boxes are AES-GCM under one-time keys
 *     (zero IV, associated data "HS2" / "HS3" / "HS4"), so opening one confirms the key; a wrong PSK or a swapped ephemeral
 *     key (a man in the middle) fails there. mode "known": the peer's key must be trusted (trust(peer) → true: pinned in the
 *     roster as active), else "unknown_peer". mode "psk": possession of the PSK (≥ 16 bytes, from the pairing QR)
 *     authenticates the first contact. mode "sas": both sides show sas = 6 decimal digits of HKDF(th, "sas"); the session
 *     carries no app message until confirmSas(true) on this side (messages that arrive earlier wait, at most 64), and a
 *     SasLimiter allows 3 attempts per 10 minutes on the responder.
 *
 * Messages (validate(): shapes and caps; anything else is "bad_message"):
 *   HELLO {gid, devId, node, rosterHead, caps: [..], have: HAVE}   HAVE {have: signed HAVE}   ROSTER {want?: [id], ops?: [op]}
 *   WANT {node, from, to} (≤ 200 seqs)   BATCH {env: envelope v4}   SNAPW {}   SNAP {env: sealed snapshot}
 *   SIG {to: kid, blob}   PING / PONG {n?}   BYE {code}
 *   HAVES {haves: [signed HAVE]} (step P5: other devices' statements, forwarded as they are; ≤ 64)
 *   signed HAVE {devId, node, vector: {node: seq}, low, at, ctr, gc?, cnt?, legacyAt?, ch?, rv?, sig}: sig = ECDSA over
 *   "trellis-p2p-have-v1\n" + canon of the other fields (the optional ones only when present) (signHave / verifyHave); ctr
 *   only grows per device, so an old statement cannot be replayed as new. Step P5 (lib/gc-mark.js): low = {node: ms} (the
 *   time up to which this device has applied every operation of that node; null, or an HLC from before P5, says nothing),
 *   gc = {node: ms} the watermark it collects tombstones below (cnt: how many devices it counted), legacyAt = when it last saw a legacy participant (file
 *   sync), ch = the channel (statements relayed through a server: e2e spaces), rv = the roster protocol the device speaks
 *   (e2e spaces: the server's checkpoint gate takes it only from a statement whose signature it verified, red team R17-01).
 *
 * Also here: verify4(env, roster) (the checks of js/sync/sync.js Keyring open() that need no key: shape, roster membership,
 * node ownership, cutoff, signature, so a peer stores and forwards only origin-signed batches), sealSnap / openSnap (a
 * snapshot sealed under the group key with its sealed coverage vector, signed by its producer), budget() (per-session caps),
 * sasLimiter(), deframer() for byte streams, and loopback(): an in-memory link pair for tests.
 *
 * API: TrellisPeerProto.session({role: "I" | "R", mode, me: {kid, signPub, dhPub, sign(bytes)}, gid?, psk?, bind?, trust?(peer),
 *        sasLimiter?, crypto?}) → {start() → frames, receive(frame) → {send: frames, msgs}, send(msg) → frames,
 *        confirmSas(ok), close(), state, peer, sas, closedBy}
 *      frame(kind, body), deframer(), validate(msg), canon(x), depthOk(text, max), parseJson(bytes, max), signHave, verifyHave,
 *      verify4, sealSnap, openSnap, budget(o), sasLimiter(o), loopback(o), fingerprint(signPub, dhPub, crypto), LIMITS */
"use strict";
const TrellisPeerProto = (() => {
  // @ts-ignore: a page global (lib/sync-merge.js loads first), required in Node
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("./sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js)
  const V = 1;
  const LIMITS = { MAX_FRAME: 65536, MAX_MSG: 8 * 1048576, MAX_HS: 8192, MAX_DEPTH: 10, MAX_HELD: 64, MAX_WANT: 200, MAX_VECTOR: 500, MAX_HAVES: 64, MAX_ROSTER_OPS: 2000, MAX_SIG_BLOB: 16384,
    SESSION_BYTES: 50 * 1048576, SESSION_BATCHES: 2000, SESSION_FAILURES: 5, SAS_TRIES: 3, SAS_WINDOW_MS: 600000 };
  const KIND_HS = 1, KIND_SEALED = 2;
  const CHUNK = LIMITS.MAX_FRAME - 1 - 8 - 16 - 1; // kind, counter, GCM tag, flag
  const KID_RE = /^[a-z2-7]{26}$/, NODE_RE = /^[0-9a-z]{1,16}$/, CH_RE = /^(p2p|space):[A-Za-z0-9_-]{1,64}$/, B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
  const IV_RE = /^[A-Za-z0-9+/]{16}$/, SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/, HLC_RE = /^[0-9a-z]{13}[0-9a-z]{1,16}$/;
  const MODES = ["known", "psk", "sas"];
  const ENC_FORMAT = "trellis-sync-enc", SNAP_FORMAT = "trellis-sync-snap", PT_SNAP = "TRELLIS-SNAP4\n";
  const te = new TextEncoder();
  const err = (/** @type {string} */ code, /** @type {string} */ message, /** @type {any} */ extra) => Object.assign({ code, message }, extra || {});
  const isFn = (/** @type {any} */ f) => f instanceof Function;
  const plain = (/** @type {any} */ o) => !!o && typeof o === "object" && !Array.isArray(o);
  const own = (/** @type {any} */ o, /** @type {string} */ k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);

  /* ---------- bytes ---------- */
  /** @param {Uint8Array[]} parts */
  const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  /** @param {Uint8Array} u */
  const toB64 = u => { let bin = ""; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); return btoa(bin); };
  /** @param {string} s */
  const fromB64 = s => { if (typeof s !== "string" || !B64_RE.test(s)) throw err("bad_message", "Not base64."); const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  /** @param {Uint8Array} u */
  const hex = u => Array.from(u, x => x.toString(16).padStart(2, "0")).join("");
  /** Constant-time comparison. @param {Uint8Array} a @param {Uint8Array} b */
  const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
  const enc = (/** @type {any} */ s) => (s instanceof Uint8Array ? s : te.encode(String(s)));
  /** Canonical JSON: object keys sorted, undefined dropped. @param {any} x @returns {string} */
  function canon(x) {
    if (Array.isArray(x)) return "[" + x.map(v => canon(v === undefined ? null : v)).join(",") + "]";
    if (x && typeof x === "object") return "{" + Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => JSON.stringify(k) + ":" + canon(x[k])).join(",") + "}";
    return JSON.stringify(x === undefined ? null : x);
  }
  /** Nesting depth of JSON text ≤ max, checked before parsing (R4-01). @param {string} text @param {number} max */
  function depthOk(text, max) {
    let d = 0, inStr = false;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (inStr) { if (c === 92) i++; else if (c === 34) inStr = false; continue; }
      if (c === 34) inStr = true; else if (c === 123 || c === 91) { if (++d > max) return false; } else if (c === 125 || c === 93) d--;
    }
    return true;
  }
  /** UTF-8 JSON bytes → a plain object (size, UTF-8, depth and prototype keys checked); {code: "bad_message"} otherwise.
      @param {Uint8Array} bytes @param {number} max */
  function parseJson(bytes, max) {
    if (!(bytes instanceof Uint8Array) || bytes.length > max) throw err("too_large", "A peer message is too large.");
    let text; try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (e) { throw err("bad_message", "A peer message is not UTF-8."); }
    if (!depthOk(text, LIMITS.MAX_DEPTH)) throw err("bad_message", "A peer message is nested too deeply.");
    const pr = SJ.parse(text, { maxBytes: max, maxDepth: LIMITS.MAX_DEPTH }); if (!pr.ok) throw err("bad_message", "A peer message is not JSON."); const o = pr.value;
    if (!plain(o)) throw err("bad_message", "A peer message is not an object.");
    return o;
  }

  /* ---------- crypto ---------- */
  /** @param {any} c @returns {any} */
  const wc = c => { const x = c || /** @type {any} */ (globalThis).crypto; if (!x || !x.subtle) throw err("no_crypto", "WebCrypto is unavailable."); return x; };
  /** @param {any} c @param {number} n */
  const rand = (c, n) => wc(c).getRandomValues(new Uint8Array(n));
  /** @param {any} c @param {Uint8Array} b */
  const sha256 = async (c, b) => new Uint8Array(await wc(c).subtle.digest("SHA-256", b));
  /** @param {any} c @param {Uint8Array} ikm @param {Uint8Array} salt @param {string} info @param {number} len */
  async function hkdf(c, ikm, salt, info, len) {
    const k = await wc(c).subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await wc(c).subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: te.encode(info) }, k, len * 8));
  }
  /** @param {any} c @param {Uint8Array} raw @param {string[]} uses */
  const aesKey = (c, raw, uses) => wc(c).subtle.importKey("raw", raw, { name: "AES-GCM" }, false, uses);
  /** @param {any} c @param {any} key @param {Uint8Array} iv @param {Uint8Array} aad @param {Uint8Array} pt */
  const seal = async (c, key, iv, aad, pt) => new Uint8Array(await wc(c).subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, pt));
  /** @param {any} c @param {any} key @param {Uint8Array} iv @param {Uint8Array} aad @param {Uint8Array} ct */
  const open = async (c, key, iv, aad, ct) => new Uint8Array(await wc(c).subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, key, ct));
  const pubCache = new Map();
  /** ECDSA P-256 / SHA-256 verify (false on any malformed input). @param {any} c @param {string} spki @param {Uint8Array} bytes @param {string} sigB64 */
  async function verifySig(c, spki, bytes, sigB64) {
    try {
      let k = pubCache.get(spki);
      if (!k) { k = await wc(c).subtle.importKey("spki", fromB64(spki), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]); if (pubCache.size > 1000) pubCache.clear(); pubCache.set(spki, k); }
      return !!(await wc(c).subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, fromB64(sigB64), bytes));
    } catch (e) { return false; }
  }
  const B32 = "abcdefghijklmnopqrstuvwxyz234567";
  /** @param {Uint8Array} u */
  const base32 = u => { let out = "", bits = 0, val = 0; for (const b of u) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
  /** The identity fingerprint (js/spaces/identity.js): base32(SHA-256(spki(sign) || spki(dh)))[0..26]. @param {string} signPub @param {string} dhPub @param {any} [c] */
  async function fingerprint(signPub, dhPub, c) { return base32(await sha256(c, cat(fromB64(signPub), dhPub ? fromB64(dhPub) : new Uint8Array(0)))).slice(0, 26); }
  /** @param {any} s */
  const sigText = s => (typeof s === "string" ? s : toB64(new Uint8Array(s)));

  /* ---------- frames ---------- */
  /** One frame: length prefix, kind, body. @param {number} kind @param {Uint8Array} body */
  function frame(kind, body) {
    const L = body.length + 1; if (L > LIMITS.MAX_FRAME) throw err("too_large", "A peer frame is too large.");
    const out = new Uint8Array(4 + L); new DataView(out.buffer).setUint32(0, L); out[4] = kind; out.set(body, 5); return out;
  }
  /** Split one received frame into {kind, body}; {code: "bad_frame"} when the length prefix does not match. @param {Uint8Array} f */
  function unframe(f) {
    if (!(f instanceof Uint8Array) || f.length < 5 || f.length > LIMITS.MAX_FRAME + 4) throw err("bad_frame", "Not a peer frame.");
    const L = new DataView(f.buffer, f.byteOffset, f.byteLength).getUint32(0);
    if (L !== f.length - 4) throw err("bad_frame", "A peer frame's length is wrong.");
    return { kind: f[4], body: f.subarray(5) };
  }
  /** For byte-stream transports: push(chunk) → complete frames (each still with its prefix, for session.receive).
      Red team P2P-01: the bytes wait as a list of pieces and are joined once per frame, so a peer that trickles a frame
      in tiny pieces costs linear work (joining the buffer at every piece was quadratic: ~0.3 s per 64 KB frame in
      4-byte pieces, on the page's thread, from anyone who could open a local-network connection). */
  function deframer() {
    /** @type {Uint8Array[]} */ let parts = []; let head = 0, len = 0, need = 0;
    /** The next n bytes, removed. @param {number} n */
    const take = n => {
      const out = new Uint8Array(n); let o = 0;
      while (o < n) { const p = parts[head]; const k = Math.min(p.length, n - o); out.set(p.subarray(0, k), o); o += k; if (k === p.length) head++; else parts[head] = p.subarray(k); }
      len -= n; if (head > 64 && head * 2 > parts.length) { parts = parts.slice(head); head = 0; }
      return out;
    };
    const peekLen = () => { const h = new Uint8Array(4); let o = 0; for (let i = head; o < 4; i++) { const k = Math.min(parts[i].length, 4 - o); h.set(parts[i].subarray(0, k), o); o += k; } return new DataView(h.buffer).getUint32(0); };
    return {
      /** @param {Uint8Array} chunk */
      push(chunk) {
        if (chunk.length) { parts.push(chunk.slice()); len += chunk.length; }
        const out = [];
        while (len >= 4) {
          if (!need) { const L = peekLen(); if (L < 1 || L > LIMITS.MAX_FRAME) throw err("bad_frame", "A peer frame's length is out of range."); need = 4 + L; }
          if (len < need) break;
          out.push(take(need)); need = 0;
        }
        if (!len) { parts = []; head = 0; }
        return out;
      },
    };
  }

  /* ---------- messages ---------- */
  const str = (/** @type {any} */ s, /** @type {number} */ max) => typeof s === "string" && s.length <= max;
  const int = (/** @type {any} */ n) => Number.isSafeInteger(n) && n >= 0;
  /** A {node: seq} map with well-formed keys (at most MAX_VECTOR). @param {any} v */
  const vectorOk = v => plain(v) && Object.keys(v).length <= LIMITS.MAX_VECTOR && Object.keys(v).every(k => NODE_RE.test(k) && Number.isSafeInteger(v[k]) && v[k] > 0);
  /** A {node: ms} map (step P5: low, gc; at most MAX_VECTOR). @param {any} v */
  const msMapOk = v => plain(v) && Object.keys(v).length <= LIMITS.MAX_VECTOR && Object.keys(v).every(k => NODE_RE.test(k) && int(v[k]));
  /** @param {any} h */
  const haveOk = h => plain(h) && KID_RE.test(String(h.devId)) && typeof h.devId === "string" && typeof h.node === "string" && NODE_RE.test(h.node) && vectorOk(h.vector) &&
    (h.low === null || (typeof h.low === "string" && HLC_RE.test(h.low)) || msMapOk(h.low)) && Number.isSafeInteger(h.at) && int(h.ctr) && typeof h.sig === "string" && SIG_RE.test(h.sig) &&
    (h.gc === undefined || msMapOk(h.gc)) && (h.cnt === undefined || int(h.cnt)) && (h.legacyAt === undefined || int(h.legacyAt)) && (h.ch === undefined || (typeof h.ch === "string" && CH_RE.test(h.ch))) && (h.rv === undefined || (int(h.rv) && h.rv < 1000));
  const SHAPES = {
    HELLO: (/** @type {any} */ m) => str(m.gid, 64) && typeof m.devId === "string" && KID_RE.test(m.devId) && typeof m.node === "string" && NODE_RE.test(m.node) && str(m.rosterHead, 128) &&
      Array.isArray(m.caps) && m.caps.length <= 16 && m.caps.every((/** @type {any} */ c) => str(c, 16)) && haveOk(m.have),
    HAVE: (/** @type {any} */ m) => haveOk(m.have),
    // step P5: other devices' signed HAVEs, forwarded as they are (the group watermark needs every device's low)
    HAVES: (/** @type {any} */ m) => Array.isArray(m.haves) && m.haves.length <= LIMITS.MAX_HAVES && m.haves.every(haveOk),
    ROSTER: (/** @type {any} */ m) => (m.want === undefined || (Array.isArray(m.want) && m.want.length <= 64 && m.want.every((/** @type {any} */ x) => str(x, 64)))) &&
      (m.ops === undefined || (Array.isArray(m.ops) && m.ops.length <= LIMITS.MAX_ROSTER_OPS && m.ops.every(plain))),
    WANT: (/** @type {any} */ m) => typeof m.node === "string" && NODE_RE.test(m.node) && Number.isSafeInteger(m.from) && m.from >= 1 && Number.isSafeInteger(m.to) && m.to >= m.from && m.to - m.from < LIMITS.MAX_WANT,
    BATCH: (/** @type {any} */ m) => plain(m.env),
    SNAPW: () => true,
    SNAP: (/** @type {any} */ m) => plain(m.env),
    SIG: (/** @type {any} */ m) => typeof m.to === "string" && KID_RE.test(m.to) && str(m.blob, LIMITS.MAX_SIG_BLOB),
    PING: (/** @type {any} */ m) => m.n === undefined || int(m.n),
    PONG: (/** @type {any} */ m) => m.n === undefined || int(m.n),
    BYE: (/** @type {any} */ m) => str(m.code, 64),
    // step P4, pairing sessions only (js/spaces/p2p-app.js): the joiner's node and name, then the admin's answer (the roster
    // travels in ROSTER); adminWrap: the group's admin key sealed under the recovery code (useless without it)
    PAIR: (/** @type {any} */ m) => str(m.gid, 64) && (m.node === undefined || (typeof m.node === "string" && NODE_RE.test(m.node))) && (m.name === undefined || str(m.name, 64)) &&
      (m.ok === undefined || typeof m.ok === "boolean") && (m.adminWrap === undefined || (str(m.adminWrap, 1024) && /^[A-Za-z0-9_.-]+$/.test(m.adminWrap))) && (m.code === undefined || str(m.code, 64)),
  };
  /** The message if it is well formed, else {code: "bad_message"}. @param {any} m */
  function validate(m) {
    if (!plain(m) || typeof m.t !== "string" || !own(SHAPES, m.t)) throw err("bad_message", "Unknown peer message.");
    let ok = false; try { ok = !!/** @type {any} */ (SHAPES)[m.t](m); } catch (e) { ok = false; }
    if (!ok) throw err("bad_message", "A peer message (" + m.t + ") is malformed.");
    return m;
  }
  /** @param {any} h */
  const HAVE_OPT = ["gc", "cnt", "legacyAt", "ch", "rv"]; // step P5: signed when present (a HAVE without them reads as before); rv: red team R17-01
  /** @param {any} h */
  const haveBody = h => { /** @type {any} */ const o = { devId: h.devId, node: h.node, vector: h.vector, low: h.low, at: h.at, ctr: h.ctr }; HAVE_OPT.forEach(k => { if (h[k] !== undefined) o[k] = h[k]; }); return "trellis-p2p-have-v1\n" + canon(o); };
  /** Sign a HAVE statement. @param {any} h {devId, node, vector, low, at, ctr, gc?, cnt?, legacyAt?, ch?} @param {{sign: (b: Uint8Array) => any}} signer */
  async function signHave(h, signer) {
    /** @type {any} */ const o = { devId: h.devId, node: h.node, vector: Object.assign({}, h.vector), low: h.low || null, at: h.at, ctr: h.ctr };
    HAVE_OPT.forEach(k => { if (h[k] !== undefined && h[k] !== null) o[k] = h[k]; });
    return Object.assign(o, { sig: sigText(await signer.sign(te.encode(haveBody(o)))) });
  }
  /** @param {any} h @param {string} signPub @param {any} [c] */
  async function verifyHave(h, signPub, c) { return haveOk(h) && verifySig(c, signPub, te.encode(haveBody(h)), h.sig); }

  /* ---------- envelope v4 checks without the key (as js/sync/sync.js Keyring open() does them, in the same order) ---------- */
  const ENV4_KEYS = ["format", "v", "ch", "epoch", "iv", "data", "node", "seq", "kid", "sig"];
  /** @param {any} env */
  const sigInput4 = async (env, /** @type {any} */ c) => cat(te.encode(JSON.stringify([env.format, env.v, env.ch, env.epoch, env.iv, env.node, env.seq, env.kid])), await sha256(c, te.encode(env.data)));
  /** An origin-signed v4 batch of channel ch that the roster accepts (shape, member, node owner, cutoff, signature) →
      true; {code} otherwise. @param {any} env @param {string} ch @param {any} roster @param {any} [c] */
  async function verify4(env, ch, roster, c) {
    if (!plain(env) || env.format !== ENC_FORMAT || env.v !== 4 || !Object.keys(env).every(k => ENV4_KEYS.includes(k))) throw err("bad_file", "Not a signed Trellis sync batch.");
    if (typeof env.ch !== "string" || env.ch !== ch || !Number.isSafeInteger(env.epoch) || env.epoch < 1 || typeof env.iv !== "string" || !IV_RE.test(env.iv) || typeof env.data !== "string" ||
      typeof env.node !== "string" || !NODE_RE.test(env.node) || !Number.isSafeInteger(env.seq) || env.seq < 1 || typeof env.kid !== "string" || !KID_RE.test(env.kid) || typeof env.sig !== "string" || !SIG_RE.test(env.sig))
      throw err(env.ch !== ch ? "wrong_channel" : "bad_file", "Not a signed Trellis sync batch of this group.");
    if (env.data.length > LIMITS.MAX_MSG) throw err("too_large", "A sync batch is too large.");
    const mem = roster.member(env.kid);
    if (!mem || (mem.status !== "active" && mem.status !== "removed")) throw err("unknown_signer", "A sync batch was signed by a device that isn't in this group.", { node: env.node, seq: env.seq });
    if (roster.nodeOwner(env.node) !== env.kid) throw err("node_not_owned", "A sync batch claims to come from another device than the one that signed it.", { node: env.node, seq: env.seq });
    if (mem.status === "removed") { const cut = Number(roster.cutoffFor(env.node)) || 0; if (env.seq > cut) throw err("cutoff", "A sync batch from a removed device was written after it was removed.", { node: env.node, seq: env.seq }); }
    if (!(await verifySig(c, mem.signPub, await sigInput4(env, c), env.sig))) throw err("bad_signature", "A sync batch's signature doesn't match the device that sent it.", { node: env.node, seq: env.seq });
    return true;
  }

  /* ---------- sealed snapshots (SNAP) ---------- */
  const SNAP_KEYS = ["format", "v", "ch", "epoch", "iv", "data", "node", "kid", "sig", "at"];
  /** @param {any} env */
  const snapAad = env => te.encode(JSON.stringify([env.format, env.v, env.ch, env.epoch, env.iv, env.node, env.kid, env.at]));
  /** Seal a snapshot under the group key: o {ch, epoch, key (AES-GCM CryptoKey), node, signer {kid, sign}, meta {vector, ivs, low?, at}, text}. */
  async function sealSnap(o, /** @type {any} */ c) {
    const iv = rand(c, 12);
    const env = { format: SNAP_FORMAT, v: 4, ch: o.ch, epoch: o.epoch, iv: toB64(iv), data: "", node: o.node, kid: o.signer.kid, sig: "", at: Number(o.meta.at) || 0 };
    env.data = toB64(await seal(c, o.key, iv, snapAad(env), te.encode(PT_SNAP + JSON.stringify(o.meta) + "\n" + o.text)));
    env.sig = sigText(await o.signer.sign(cat(snapAad(env), await sha256(c, te.encode(env.data)))));
    return env;
  }
  /** Open a sealed snapshot: o {ch, roster, key(epoch) → CryptoKey | null} → {meta: {vector (trimmed to roster nodes), ivs, at}, text, kid}. */
  async function openSnap(env, /** @type {any} */ o, /** @type {any} */ c) {
    if (!plain(env) || env.format !== SNAP_FORMAT || env.v !== 4 || !Object.keys(env).every(k => SNAP_KEYS.includes(k)) || env.ch !== o.ch || !Number.isSafeInteger(env.epoch) || env.epoch < 1 ||
      typeof env.iv !== "string" || !IV_RE.test(env.iv) || typeof env.data !== "string" || typeof env.node !== "string" || !NODE_RE.test(env.node) || typeof env.kid !== "string" || !KID_RE.test(env.kid) ||
      typeof env.sig !== "string" || !SIG_RE.test(env.sig) || !Number.isSafeInteger(env.at)) throw err("bad_file", "Not a sealed Trellis snapshot of this group.");
    if (env.data.length > LIMITS.MAX_MSG * 1.4) throw err("too_large", "A sealed snapshot is too large.");
    const mem = o.roster.member(env.kid);
    if (!mem || mem.status !== "active" || o.roster.nodeOwner(env.node) !== env.kid) throw err("unknown_signer", "A snapshot was sealed by a device that isn't in this group.");
    if (!(await verifySig(c, mem.signPub, cat(snapAad(env), await sha256(c, te.encode(env.data))), env.sig))) throw err("bad_signature", "A snapshot's signature doesn't match the device that sent it.");
    const key = await o.key(env.epoch); if (!key) throw err("needs_key", "This device doesn't hold the key for that snapshot.", { epoch: env.epoch });
    let text; try { text = new TextDecoder().decode(await open(c, key, fromB64(env.iv), snapAad(env), fromB64(env.data))); } catch (e) { throw err("tampered", "A sealed snapshot did not decrypt under the group key."); }
    const a = text.indexOf("\n", PT_SNAP.length); if (!text.startsWith(PT_SNAP) || a < 0) throw err("tampered", "A sealed snapshot is malformed.");
    let meta; try { const mt = text.slice(PT_SNAP.length, a); if (!depthOk(mt, 4)) throw 0; const pr = SJ.parse(mt, { maxDepth: 4 }); if (!pr.ok) throw 0; meta = pr.value; } catch (e) { throw err("tampered", "A sealed snapshot's header is malformed."); }
    if (!plain(meta)) throw err("tampered", "A sealed snapshot's header is malformed.");
    const vector = {}, ivs = {}; const v0 = plain(meta.vector) ? meta.vector : {}, i0 = plain(meta.ivs) ? meta.ivs : {};
    for (const n of Object.keys(v0)) if (NODE_RE.test(n) && Number.isSafeInteger(v0[n]) && v0[n] > 0 && o.roster.nodeOwner(n)) { vector[n] = v0[n]; if (own(i0, n) && typeof i0[n] === "string" && IV_RE.test(i0[n])) ivs[n] = i0[n]; }
    return { meta: { vector, ivs, low: typeof meta.low === "string" ? meta.low : null, at: Number(meta.at) || 0 }, text: text.slice(a + 1), kid: env.kid };
  }

  /* ---------- per-session caps ---------- */
  /** o {bytes, batches, failures}: add(bytes) / batch() / fail() → null or the code of the cap just passed. */
  function budget(o = {}) {
    const max = { bytes: o.bytes || LIMITS.SESSION_BYTES, batches: o.batches || LIMITS.SESSION_BATCHES, failures: o.failures || LIMITS.SESSION_FAILURES };
    const used = { bytes: 0, batches: 0, failures: 0 };
    return {
      used,
      add: (/** @type {number} */ n) => ((used.bytes += n) > max.bytes ? "session_bytes" : null),
      batch: () => (++used.batches > max.batches ? "session_batches" : null),
      fail: () => (++used.failures >= max.failures ? "too_many_failures" : null),
    };
  }
  /** SAS attempts: at most `max` (3) per `windowMs` (10 minutes). attempt() → true when allowed. */
  function sasLimiter(o = {}) {
    const max = o.max || LIMITS.SAS_TRIES, win = o.windowMs || LIMITS.SAS_WINDOW_MS, now = o.now || (() => Date.now());
    /** @type {number[]} */ let tries = [];
    return { attempt() { const t = now(); tries = tries.filter(x => t - x < win); if (tries.length >= max) return false; tries.push(t); return true; }, get tries() { return tries.length; } };
  }

  /* ---------- the session ---------- */
  /** @param {any} o */
  function session(o) {
    const c = o.crypto || null;
    const role = o.role === "R" ? "R" : "I", mode = o.mode;
    if (!MODES.includes(mode)) throw err("bad_mode", "Unknown handshake mode.");
    if (mode === "psk" && !(o.psk instanceof Uint8Array && o.psk.length >= 16)) throw err("bad_psk", "A pairing secret of at least 128 bits is needed.");
    // step P7a: an optional binding secret (>= 16 bytes) both ends mix into the key derivation in any mode; the local-network
    // transport passes one derived from the group id, so a stranger on the network can't open the identity boxes (HS2
    // carries the responder's identity before it knows who connected) and learns no device id (js/spaces/p2p-lan.js)
    if (o.bind !== undefined && !(o.bind instanceof Uint8Array && o.bind.length >= 16)) throw err("bad_bind", "A binding secret of at least 128 bits is needed.");
    const me = o.me; const gid = String(o.gid || "");
    let state = "hs", step = 0, closedBy = null, sas = null, sasOk = mode !== "sas";
    /** @type {any} */ let peer = null;
    let eKey = null, eRaw = null, nMe = null, hs1 = null, eR = null, nR = null, eI = null, nI = null, commit = null;
    let thS = null, k1 = null, k2 = null, sendKey = null, recvKey = null, sendCtr = 0, recvCtr = 0;
    /** @type {Uint8Array[]} */ let parts = []; let partBytes = 0;
    /** @type {any[]} */ const held = [];
    const me_dir = role === "I" ? 0x49 : 0x52, peer_dir = role === "I" ? 0x52 : 0x49;
    const kill = (/** @type {any} */ e) => { if (state !== "closed") { state = "closed"; closedBy = e && e.code ? e.code : "error"; } return e && e.code ? e : err("error", "The peer session failed."); };
    const hsFrame = (/** @type {any} */ m) => { const b = te.encode(canon(m)); if (b.length > LIMITS.MAX_HS) throw err("too_large", "Handshake message too large."); return frame(KIND_HS, b); };
    async function ephemeral() {
      const kp = await wc(c).subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
      eKey = kp.privateKey; eRaw = new Uint8Array(await wc(c).subtle.exportKey("raw", kp.publicKey)); nMe = rand(c, 16);
    }
    /** @param {Uint8Array} peerRaw */
    async function ecdh(peerRaw) {
      let pk; try { pk = await wc(c).subtle.importKey("raw", peerRaw, { name: "ECDH", namedCurve: "P-256" }, false, []); } catch (e) { throw err("handshake_failed", "The peer's ephemeral key is not a P-256 point."); }
      return new Uint8Array(await wc(c).subtle.deriveBits({ name: "ECDH", public: pk }, eKey, 256));
    }
    /** @param {string} T */
    async function keys(T, /** @type {Uint8Array} */ shared) {
      const th = await sha256(c, te.encode(T));
      const ikm = cat(shared, mode === "psk" ? o.psk : new Uint8Array(0), o.bind || new Uint8Array(0));
      const b = await hkdf(c, ikm, th, "trellis-p2p-v1 keys", 128);
      k1 = await aesKey(c, b.slice(0, 32), ["encrypt", "decrypt"]); k2 = await aesKey(c, b.slice(32, 64), ["encrypt", "decrypt"]);
      const kIR = await aesKey(c, b.slice(64, 96), ["encrypt", "decrypt"]), kRI = await aesKey(c, b.slice(96, 128), ["encrypt", "decrypt"]);
      sendKey = role === "I" ? kIR : kRI; recvKey = role === "I" ? kRI : kIR;
      if (mode === "sas") { const s = await hkdf(c, th, new Uint8Array(32), "trellis-p2p-v1 sas", 4); sas = String(new DataView(s.buffer).getUint32(0) % 1000000).padStart(6, "0"); }
      return th;
    }
    const sigMsg = (/** @type {string} */ r, /** @type {Uint8Array} */ th) => te.encode("trellis-p2p-hs-v1\n" + r + "\n" + hex(th) + "\n" + gid);
    const ZERO_IV = new Uint8Array(12);
    /** @param {any} key @param {string} label @param {Uint8Array} th */
    async function myBox(key, label, th) {
      const ident = { signPub: me.signPub, dhPub: me.dhPub, devId: me.kid, sig: sigText(await me.sign(sigMsg(role, th))) };
      return toB64(await seal(c, key, ZERO_IV, te.encode(label), te.encode(canon(ident))));
    }
    /** Open and check the peer's identity box. @param {any} key @param {string} label @param {string} box @param {Uint8Array} th */
    async function peerBox(key, label, box, th) {
      let pt; try { pt = await open(c, key, ZERO_IV, te.encode(label), fromB64(box)); } catch (e) { throw err("handshake_failed", mode === "psk" ? "The pairing secret doesn't match (or someone is in the middle)." : "The handshake didn't verify: someone may be in the middle."); }
      const id = parseJson(pt, LIMITS.MAX_HS);
      if (typeof id.signPub !== "string" || typeof id.dhPub !== "string" || typeof id.devId !== "string" || !KID_RE.test(id.devId) || typeof id.sig !== "string") throw err("handshake_failed", "The peer's identity is malformed.");
      let fp; try { fp = await fingerprint(id.signPub, id.dhPub, c); } catch (e) { fp = null; }
      if (fp !== id.devId) throw err("handshake_failed", "The peer's keys don't match its device id.");
      if (id.devId === me.kid) throw err("handshake_failed", "The peer presented this device's own identity.");
      if (!(await verifySig(c, id.signPub, sigMsg(role === "I" ? "R" : "I", th), id.sig))) throw err("handshake_failed", "The peer's handshake signature doesn't verify.");
      const p = { kid: id.devId, devId: id.devId, signPub: id.signPub, dhPub: id.dhPub };
      if (mode === "known" && !(isFn(o.trust) && (await o.trust(p)))) throw err("unknown_peer", "That device isn't paired with this group.");
      peer = p;
    }
    const b64Key = (/** @type {any} */ s) => { const u = fromB64(s); if (u.length !== 65) throw err("handshake_failed", "Malformed ephemeral key."); return u; };
    const b64Nonce = (/** @type {any} */ s) => { const u = fromB64(s); if (u.length !== 16) throw err("handshake_failed", "Malformed nonce."); return u; };
    const opened = () => { state = sasOk ? "open" : "sas"; };
    /** One handshake message from the peer → frames to send back. @param {any} m */
    async function onHs(m) {
      const t = m.t;
      if (role === "R" && step === 0 && t === "HS1") {
        if (m.v !== V || m.mode !== mode) throw err("mode_mismatch", "The peer uses another pairing mode or version.");
        if (mode === "sas") { if (o.sasLimiter && !o.sasLimiter.attempt()) throw err("sas_limited", "Too many code comparisons: wait 10 minutes."); const cm = fromB64(m.commit); if (cm.length !== 32) throw err("handshake_failed", "Malformed commitment."); commit = cm; hs1 = { t, v: m.v, mode, commit: m.commit }; }
        else { eI = b64Key(m.e); nI = b64Nonce(m.n); hs1 = { t, v: m.v, mode, e: m.e, n: m.n }; }
        await ephemeral(); eR = eRaw; nR = nMe;
        const r2 = { e: toB64(eR), n: toB64(nR) };
        if (mode === "sas") { step = 1; return [hsFrame(Object.assign({ t: "HS2" }, r2))]; }
        const th = await keys(canon(hs1) + "\n" + canon(r2), await ecdh(eI)); step = 2; thS = th;
        return [hsFrame(Object.assign({ t: "HS2" }, r2, { box: await myBox(k1, "HS2", th) }))];
      }
      if (role === "I" && step === 1 && t === "HS2") {
        eR = b64Key(m.e); nR = b64Nonce(m.n); const r2 = { e: m.e, n: m.n };
        if (mode === "sas") {
          const r3 = { e: toB64(eI), n: toB64(nI) };
          const th = await keys(canon(hs1) + "\n" + canon(r2) + "\n" + canon(r3), await ecdh(eR)); thS = th; step = 3;
          return [hsFrame(Object.assign({ t: "HS3" }, r3, { box: await myBox(k2, "HS3", th) }))];
        }
        if (typeof m.box !== "string") throw err("handshake_failed", "The handshake answer has no identity.");
        const th = await keys(canon(hs1) + "\n" + canon(r2), await ecdh(eR)); thS = th;
        await peerBox(k1, "HS2", m.box, th);
        const out = [hsFrame({ t: "HS3", box: await myBox(k2, "HS3", th) })]; step = 4; opened(); return out;
      }
      if (role === "R" && t === "HS3" && ((mode === "sas" && step === 1) || (mode !== "sas" && step === 2))) {
        if (typeof m.box !== "string") throw err("handshake_failed", "The handshake answer has no identity.");
        if (mode === "sas") {
          eI = b64Key(m.e); nI = b64Nonce(m.n);
          if (!same(await sha256(c, cat(eI, nI)), commit)) throw err("bad_commit", "The peer's key doesn't match what it committed to: the comparison code could have been forced.");
          const r2 = { e: toB64(eR), n: toB64(nR) }, r3 = { e: m.e, n: m.n };
          const th = await keys(canon(hs1) + "\n" + canon(r2) + "\n" + canon(r3), await ecdh(eI)); thS = th;
          await peerBox(k2, "HS3", m.box, th);
          const out = [hsFrame({ t: "HS4", box: await myBox(k1, "HS4", th) })]; step = 4; opened(); return out;
        }
        await peerBox(k2, "HS3", m.box, thS); step = 4; opened(); return [];
      }
      if (role === "I" && mode === "sas" && step === 3 && t === "HS4") {
        if (typeof m.box !== "string") throw err("handshake_failed", "The handshake answer has no identity.");
        await peerBox(k1, "HS4", m.box, thS); step = 4; opened(); return [];
      }
      throw err("handshake_failed", "Unexpected handshake message.");
    }
    const nonce = (/** @type {number} */ dir, /** @type {number} */ n) => { const iv = new Uint8Array(12); iv[0] = dir; const dv = new DataView(iv.buffer); dv.setUint32(4, Math.floor(n / 4294967296)); dv.setUint32(8, n >>> 0); return iv; };
    const aadOf = (/** @type {number} */ dir, /** @type {Uint8Array} */ ctrB) => cat(te.encode("tp1"), new Uint8Array([dir]), ctrB);
    /** @param {Uint8Array} body */
    async function onSealed(body) {
      if (body.length < 8 + 16 + 1) throw err("bad_frame", "A sealed peer frame is too short.");
      const ctrB = body.subarray(0, 8); const dv = new DataView(ctrB.buffer, ctrB.byteOffset, 8); const n = dv.getUint32(0) * 4294967296 + dv.getUint32(4);
      if (n !== recvCtr) throw err("counter", n < recvCtr ? "A peer frame was replayed (its counter was used before)." : "A peer frame is out of order or missing.");
      let pt; try { pt = await open(c, recvKey, nonce(peer_dir, n), aadOf(peer_dir, ctrB), body.subarray(8)); } catch (e) { throw err("decrypt", "A peer frame did not decrypt: the session was ended."); }
      recvCtr++;
      if (pt.length < 1 || pt[0] > 1) throw err("bad_frame", "A sealed peer frame is malformed.");
      partBytes += pt.length - 1; if (partBytes > LIMITS.MAX_MSG) throw err("too_large", "A peer message is larger than 8 MB.");
      parts.push(pt.subarray(1));
      if (pt[0] === 1) return null;
      const all = cat(...parts); parts = []; partBytes = 0;
      return validate(parseJson(all, LIMITS.MAX_MSG));
    }
    const api = {
      get state() { return state; }, get peer() { return peer; }, get sas() { return sas; }, get closedBy() { return closedBy; }, get mode() { return mode; },
      /** The first frames (the initiator's HS1). */
      async start() {
        if (role !== "I" || step !== 0) return [];
        await ephemeral(); eI = eRaw; nI = nMe;
        hs1 = mode === "sas" ? { t: "HS1", v: V, mode, commit: toB64(await sha256(c, cat(eI, nI))) } : { t: "HS1", v: V, mode, e: toB64(eI), n: toB64(nI) };
        step = 1; return [hsFrame(hs1)];
      },
      /** One received frame → {send: frames to send back, msgs: app messages}. Throws {code} (and closes) on any failure. */
      async receive(/** @type {Uint8Array} */ f) {
        if (state === "closed") throw err("closed", "The peer session is closed.");
        try {
          const { kind, body } = unframe(f);
          if (kind === KIND_HS) {
            if (state !== "hs") throw err("plaintext_rejected", "A plaintext frame arrived inside the encrypted session: refused.");
            const m = parseJson(body, LIMITS.MAX_HS);
            return { send: await onHs(m), msgs: [] };
          }
          if (kind !== KIND_SEALED || state === "hs") throw err("bad_frame", "Unexpected peer frame.");
          const m = await onSealed(body);
          if (!m) return { send: [], msgs: [] };
          if (state === "sas") { if (held.length >= LIMITS.MAX_HELD) throw err("too_large", "Too many messages before the code was confirmed."); held.push(m); return { send: [], msgs: [] }; }
          return { send: [], msgs: [m] };
        } catch (e) { throw kill(e && e.code ? e : err("bad_frame", "The peer sent something unreadable.")); }
      },
      /** Frames carrying one app message. */
      async send(/** @type {any} */ msg) {
        if (state !== "open") throw err(state === "sas" ? "sas_unconfirmed" : "not_open", "The peer session isn't open.");
        validate(msg);
        const b = te.encode(JSON.stringify(msg)); if (b.length > LIMITS.MAX_MSG) throw err("too_large", "A peer message is larger than 8 MB.");
        const out = [];
        for (let i = 0; i === 0 || i < b.length; i += CHUNK) {
          const chunk = b.subarray(i, i + CHUNK); const last = i + CHUNK >= b.length;
          const ctrB = new Uint8Array(8); const dv = new DataView(ctrB.buffer); dv.setUint32(0, Math.floor(sendCtr / 4294967296)); dv.setUint32(4, sendCtr >>> 0);
          const ct = await seal(c, sendKey, nonce(me_dir, sendCtr), aadOf(me_dir, ctrB), cat(new Uint8Array([last ? 0 : 1]), chunk)); sendCtr++;
          out.push(frame(KIND_SEALED, cat(ctrB, ct)));
          if (last) break;
        }
        return out;
      },
      /** SAS mode: the user compared the codes (ok) or not. → the messages held until now. */
      confirmSas(/** @type {boolean} */ ok) {
        if (state !== "sas") return [];
        if (!ok) { kill(err("sas_rejected", "The codes didn't match.")); return []; }
        sasOk = true; state = "open"; return held.splice(0);
      },
      close(/** @type {string} */ code) { kill(err(code || "closed", "Closed.")); },
    };
    return api;
  }

  /* ---------- an in-memory link pair (tests; P2 runs every session over it) ---------- */
  /** loopback({mangle?(bytes, dir) → bytes[], rng?}) → {a, b, step(), drain(between?, max?), cut(), queued}. Each end:
      {send(bytes) → bool, close(), closed, onmessage(bytes) → promise, onclose()}. step() delivers one queued frame (in
      order per direction; which direction goes next is the rng's choice) and waits for its handler. mangle lets a test
      duplicate, drop, reorder or change frames in flight. */
  function loopback(o = {}) {
    /** @type {Uint8Array[][]} */ const q = [[], []]; let closed = false; const rng = o.rng || Math.random;
    const ends = [0, 1].map(i => {
      const e = {
        /** @type {any} */ onmessage: null, /** @type {any} */ onclose: null,
        get closed() { return closed; },
        send(/** @type {Uint8Array} */ bytes) {
          if (closed) return false;
          const list = o.mangle ? o.mangle(bytes.slice(), i) : [bytes.slice()];
          (list || []).forEach((/** @type {Uint8Array} */ b) => q[1 - i].push(b)); return true;
        },
        close() { cut(); },
      };
      return e;
    });
    function cut() { if (closed) return; closed = true; q[0].length = 0; q[1].length = 0; ends.forEach(e => { try { if (e.onclose) e.onclose(); } catch (x) { /* ignore */ } }); }
    async function step() {
      const ready = [0, 1].filter(i => q[i].length);
      if (!ready.length || closed) return false;
      const i = ready.length === 2 ? (rng() < 0.5 ? 0 : 1) : ready[0];
      const bytes = q[i].shift(); const e = ends[i];
      if (e.onmessage) await e.onmessage(bytes);
      return true;
    }
    return {
      a: ends[0], b: ends[1], step, cut, get closed() { return closed; }, get queued() { return q[0].length + q[1].length; },
      /** Deliver until nothing is queued (between(n) runs after each delivery: edits, cuts). → frames delivered. */
      async drain(/** @type {any} */ between, max = 1e6) { let n = 0; while (n < max && (await step())) { n++; if (between) await between(n); } return n; },
    };
  }

  return { V, LIMITS, KIND_HS, KIND_SEALED, MODES, canon, depthOk, parseJson, frame, unframe, deframer, validate, signHave, verifyHave, verify4, sealSnap, openSnap,
    budget, sasLimiter, session, loopback, fingerprint, toB64, fromB64 };
})();
if (typeof module === "object" && module) module.exports = TrellisPeerProto;
