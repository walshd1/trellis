// @ts-check
/* Trellis direct sync: rendezvous ids and sealed signalling messages (docs/P2P-MULTIUSER-PLAN.md 1.2 and step P6; CONTRACT.md
 * "Peer sync", "Signalling"). Pure: WebCrypto only (globalThis.crypto, or the `crypto` option: Node tests pass node:crypto's
 * webcrypto), safe JSON from lib/sync-merge.js and base64 from lib/bytes.js. A classic script loaded on demand by
 * js/spaces/p2p.js after those two (never at start-up) and a CommonJS module.
 *
 * Devices of one direct-sync group find each other through a relay that must learn as little as possible: a Trellis sync
 * server's /v1/signal (server/src/signal.js) or another device of the group (the SIG message of lib/peer-proto.js).
 *   room   = base64url(HKDF-SHA256(ikm = K_g of epoch e, salt = gid (16 bytes), info = "trellis-rdv-v1\n" + e + "\n" + slot, 32))
 *            slot = floor(time / 1 day): the id changes every day and with every key rotation (a removed device has no key
 *            for the new epoch, so it can neither compute the room nor seal for it); devices listen on the current slot and,
 *            within 10 minutes of a slot boundary, on the neighbouring one (clock skew).
 *   key    = HKDF-SHA256(K_g, salt = gid, info = "trellis-sig-v1\n" + e) → AES-256-GCM.
 *   blob   = base64url([1 version = 1][12 IV][AES-GCM(key, IV, associated data = "trellis-sig-v1\n" + room, plaintext)])
 *   plaintext = UTF-8 JSON {p: msg, s: sig} padded with spaces to a multiple of 512 bytes (offers, answers and hellos look
 *            alike), sig = base64 ECDSA P-256 / SHA-256 by the sender's device key over "trellis-sig-v1\n" + room + "\n" +
 *            canon(msg).
 *   msg    = {k: "hello" | "offer" | "answer", from: kid, to: kid | "*", n: 16 random bytes (base64url), at: ms, re?: the
 *            offer's n (answers), sdp?: base64url of js/spaces/peer-rtc.js minimise() bytes (offers, answers)}
 * open() refuses, with a {code}: a blob that is not of this shape (bad_blob), one that does not decrypt under any room this
 * device knows (bad_seal: tampered, another group, an old epoch), a sender that is not an active member of the roster
 * (stranger), a bad signature (bad_sig), a time more than TTL_MS from now (stale), a nonce seen before (replay), the
 * device's own message (self) and one addressed to another device (not_mine). The relay sees the room, the blob's size and
 * when it was sent: never who sent it, to whom, or the connection details.
 *
 * API: TrellisRdv.room(raw, gid, epoch, slot, c?) → id; rooms(raw, gid, epoch, now, c?) → [{room, slot}] (current first);
 *      slotOf(now); seal({raw, gid, epoch, slot, msg, sign(bytes) → Uint8Array, crypto?}) → blob;
 *      open(blob, {keys: [{raw, gid, epoch, slot}], member(kid) → {signPub} | null, me, now, seen, crypto?}) → {msg, room, epoch};
 *      replayCache(ttl?) → {has(n), add(n), size}; nonce(c?); canon(x); shapeOk(msg); b64u / fromB64u;
 *      V, TTL_MS, SLOT_MS, EDGE_MS, MAX_BLOB */
"use strict";
const TrellisRdv = (() => {
  // @ts-ignore: a page global (lib/sync-merge.js loads first), required in Node
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("./sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js)
  // @ts-ignore: a page global (lib/bytes.js loads first), required in Node
  const { toB64, fromB64 } = /** @type {any} */ ((typeof TrellisBytes === "object" && TrellisBytes) || require("./bytes.js")); // lib/bytes.js
  const V = 1, TTL_MS = 120000, SLOT_MS = 86400000, EDGE_MS = 600000, PAD = 512, MAX_BLOB = 16384;
  const KID_RE = /^[a-z2-7]{26}$/, N_RE = /^[A-Za-z0-9_-]{22}$/, B64U_RE = /^[A-Za-z0-9_-]*$/, KINDS = ["hello", "offer", "answer"];
  const te = new TextEncoder(), td = new TextDecoder("utf-8", { fatal: true });
  const err = (/** @type {string} */ code, /** @type {string} */ message) => ({ code, message });
  /** @param {any} c */
  const wc = c => c || /** @type {any} */ (globalThis).crypto;
  /** base64url without padding. @param {Uint8Array} u @returns {string} */
  const b64u = u => toB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  /** Bytes of base64url text; {code: "bad_blob"} for anything else. @param {string} s @returns {Uint8Array} */
  const fromB64u = s => { if (typeof s !== "string" || !B64U_RE.test(s) || s.length % 4 === 1) throw err("bad_blob", "Not base64url."); const t = s.replace(/-/g, "+").replace(/_/g, "/"); return fromB64(t + "===".slice((t.length + 3) % 4)); };
  /** Canonical JSON (sorted keys). @param {any} x @returns {string} */
  const canon = x => (Array.isArray(x) ? "[" + x.map(canon).join(",") + "]" : x && typeof x === "object" ? "{" + Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => JSON.stringify(k) + ":" + canon(x[k])).join(",") + "}" : JSON.stringify(x));
  const slotOf = (/** @type {number} */ now) => Math.floor(now / SLOT_MS);
  /** HKDF-SHA256 → bytes. @param {any} c @param {Uint8Array} raw @param {string} gid @param {string} info @param {number} len */
  async function hkdf(c, raw, gid, info, len) {
    const salt = fromB64u(gid); if (salt.length !== 16) throw err("bad_group", "Not a group id.");
    const base = await wc(c).subtle.importKey("raw", raw, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await wc(c).subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: te.encode(info) }, base, len * 8));
  }
  /** The rendezvous id of one epoch and day. @param {Uint8Array} raw @param {string} gid @param {number} epoch @param {number} slot @param {any} [c] */
  const room = async (raw, gid, epoch, slot, c) => b64u(await hkdf(c, raw, gid, "trellis-rdv-v1\n" + epoch + "\n" + slot, 32));
  /** The rooms to listen on now: the current day's, and the neighbouring day's within EDGE_MS of the boundary. */
  async function rooms(/** @type {Uint8Array} */ raw, /** @type {string} */ gid, /** @type {number} */ epoch, /** @type {number} */ now, /** @type {any} */ c) {
    const s = slotOf(now); const out = [{ room: await room(raw, gid, epoch, s, c), slot: s }];
    if (now - s * SLOT_MS < EDGE_MS) out.push({ room: await room(raw, gid, epoch, s - 1, c), slot: s - 1 });
    if ((s + 1) * SLOT_MS - now < EDGE_MS) out.push({ room: await room(raw, gid, epoch, s + 1, c), slot: s + 1 });
    return out;
  }
  /** @param {any} c @param {Uint8Array} raw @param {string} gid @param {number} epoch */
  const sigKey = async (c, raw, gid, epoch) => wc(c).subtle.importKey("raw", await hkdf(c, raw, gid, "trellis-sig-v1\n" + epoch, 32), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  const nonce = (/** @type {any} */ c) => b64u(wc(c).getRandomValues(new Uint8Array(16)));
  /** The associated data that ties a sealed blob to its room. @param {string} rm */
  const sealAad = rm => te.encode("trellis-sig-v1\n" + rm);
  const sigText = (/** @type {string} */ rm, /** @type {any} */ msg) => te.encode("trellis-sig-v1\n" + rm + "\n" + canon(msg));
  /** The message's shape (also on the sending side). @param {any} m */
  function shapeOk(m) {
    if (!m || typeof m !== "object" || Array.isArray(m)) return false;
    const keys = Object.keys(m); if (keys.some(k => !["k", "from", "to", "n", "at", "re", "sdp"].includes(k))) return false;
    if (!KINDS.includes(m.k) || !KID_RE.test(String(m.from)) || !(m.to === "*" || KID_RE.test(String(m.to))) || !N_RE.test(String(m.n)) || !Number.isSafeInteger(m.at)) return false;
    if (m.k === "hello") return m.re === undefined && m.sdp === undefined;
    if (m.to === "*" || typeof m.sdp !== "string" || m.sdp.length > 2048 || !B64U_RE.test(m.sdp)) return false;
    return m.k === "offer" ? m.re === undefined : typeof m.re === "string" && N_RE.test(m.re);
  }
  /** Seal one message for a room. @param {{raw: Uint8Array, gid: string, epoch: number, slot: number, msg: any, sign: (b: Uint8Array) => Promise<Uint8Array>, crypto?: any}} o */
  async function seal(o) {
    if (!shapeOk(o.msg)) throw err("bad_message", "Not a signalling message.");
    const c = o.crypto, rm = await room(o.raw, o.gid, o.epoch, o.slot, c);
    const sig = toB64(await o.sign(sigText(rm, o.msg)));
    let pt = JSON.stringify({ p: o.msg, s: sig }); pt += " ".repeat((PAD - (te.encode(pt).length % PAD)) % PAD);
    const iv = wc(c).getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await wc(c).subtle.encrypt({ name: "AES-GCM", iv, additionalData: sealAad(rm) }, await sigKey(c, o.raw, o.gid, o.epoch), te.encode(pt)));
    const out = new Uint8Array(13 + ct.length); out[0] = V; out.set(iv, 1); out.set(ct, 13);
    return b64u(out);
  }
  /** ECDSA verify, false on anything malformed. @param {any} c @param {string} spki @param {Uint8Array} bytes @param {string} sig */
  async function verify(c, spki, bytes, sig) {
    try { const k = await wc(c).subtle.importKey("spki", fromB64(spki), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]); return !!(await wc(c).subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, fromB64(sig), bytes)); }
    catch (e) { return false; }
  }
  /** Open and check one blob. @param {string} blob
      @param {{keys: {raw: Uint8Array, gid: string, epoch: number, slot: number}[], member: (kid: string) => any, me: string, now: number, seen?: {has: (n: string) => boolean, add: (n: string) => void}, crypto?: any}} o */
  async function open(blob, o) {
    if (typeof blob !== "string" || blob.length > Math.ceil(MAX_BLOB * 4 / 3)) throw err("bad_blob", "Not a sealed signalling message.");
    const u = fromB64u(blob); if (u.length < 13 + 16 + PAD || u[0] !== V) throw err("bad_blob", "Not a sealed signalling message.");
    const c = o.crypto; let pt = null, rm = "", epoch = 0;
    for (const k of o.keys || []) {
      const r = await room(k.raw, k.gid, k.epoch, k.slot, c);
      try { pt = new Uint8Array(await wc(c).subtle.decrypt({ name: "AES-GCM", iv: u.subarray(1, 13), additionalData: sealAad(r) }, await sigKey(c, k.raw, k.gid, k.epoch), u.subarray(13))); rm = r; epoch = k.epoch; break; }
      catch (e) { /* not this room */ }
    }
    if (!pt) throw err("bad_seal", "The message does not open with this group's key (tampered, another group, or an old key).");
    let x; try { x = SJ.parse(td.decode(pt), { maxBytes: 262144, maxDepth: 16 }); } catch (e) { x = null; } if (!x || !x.ok) throw err("bad_blob", "Not a sealed signalling message."); x = x.value;
    const m = x && x.p;
    if (!x || typeof x !== "object" || typeof x.s !== "string" || x.s.length > 200 || !shapeOk(m)) throw err("bad_blob", "Not a signalling message.");
    if (m.from === o.me) throw err("self", "This device's own message.");
    const mem = o.member(m.from); if (!mem || typeof mem.signPub !== "string") throw err("stranger", "The sender is not an active device of this group.");
    if (!(await verify(c, mem.signPub, sigText(rm, m), x.s))) throw err("bad_sig", "The sender's signature does not verify.");
    if (Math.abs(o.now - m.at) > TTL_MS) throw err("stale", "The message is too old (or from the future).");
    if (o.seen && o.seen.has(m.n)) throw err("replay", "The message was seen before.");
    if (m.to !== "*" && m.to !== o.me) throw err("not_mine", "The message is for another device.");
    if (o.seen) o.seen.add(m.n);
    return { msg: m, room: rm, epoch };
  }
  /** Nonces seen in the last 2 × TTL (messages older than TTL are refused as stale anyway). */
  function replayCache(ttl = 2 * TTL_MS) {
    /** @type {Map<string, number>} */ const seen = new Map();
    const prune = (/** @type {number} */ now) => { for (const [n, t] of seen) if (now - t > ttl) seen.delete(n); else break; };
    // (kept by arrival time, so the oldest come first; at most 5,000)
    return { has: (/** @type {string} */ n) => seen.has(n), add: (/** @type {string} */ n) => { const t = Date.now(); prune(t); if (seen.size >= 5000) seen.delete(/** @type {string} */ (seen.keys().next().value)); seen.set(n, t); }, get size() { return seen.size; } };
  }
  return { V, TTL_MS, SLOT_MS, EDGE_MS, MAX_BLOB, room, rooms, slotOf, seal, open, replayCache, nonce, canon, b64u, fromB64u, shapeOk };
})();
if (typeof module === "object" && module) module.exports = TrellisRdv;
