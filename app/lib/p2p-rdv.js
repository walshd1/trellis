// Generated from app/src/lib/p2p-rdv.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisRdv = (() => {
const { safeJSON: SJ } = typeof TrellisSyncMerge !== "undefined" ? TrellisSyncMerge : typeof require === "function" ? require("./sync-merge.js") : undefined;
const { toB64, fromB64 } = typeof TrellisBytes !== "undefined" ? TrellisBytes : typeof require === "function" ? require("./bytes.js") : undefined;
const V = 1, TTL_MS = 120000, SLOT_MS = 86400000, EDGE_MS = 600000, PAD = 512, MAX_BLOB = 16384;
const KID_RE = /^[a-z2-7]{26}$/, N_RE = /^[A-Za-z0-9_-]{22}$/, B64U_RE = /^[A-Za-z0-9_-]*$/, KINDS = ["hello", "offer", "answer"];
const te = new TextEncoder(), td = new TextDecoder("utf-8", { fatal: true });
const err = ( code, message) => ({ code, message });
const wc = c => c || (globalThis).crypto;
const b64u = u => toB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, "");
const fromB64u = s => { if (typeof s !== "string" || !B64U_RE.test(s) || s.length % 4 === 1) throw err("bad_blob", "Not base64url."); const t = s.replace(/-/g, "+").replace(/_/g, "/"); return fromB64(t + "===".slice((t.length + 3) % 4)); };
const canon = x => (Array.isArray(x) ? "[" + x.map(canon).join(",") + "]" : x && typeof x === "object" ? "{" + Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => JSON.stringify(k) + ":" + canon(x[k])).join(",") + "}" : JSON.stringify(x));
const slotOf = ( now) => Math.floor(now / SLOT_MS);
async function hkdf(c, raw, gid, info, len) {
  const salt = fromB64u(gid); if (salt.length !== 16) throw err("bad_group", "Not a group id.");
  const base = await wc(c).subtle.importKey("raw", raw, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await wc(c).subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: te.encode(info) }, base, len * 8));
}
const room = async (raw, gid, epoch, slot, c) => b64u(await hkdf(c, raw, gid, "trellis-rdv-v1\n" + epoch + "\n" + slot, 32));
async function rooms( raw, gid, epoch, now, c) {
  const s = slotOf(now); const out = [{ room: await room(raw, gid, epoch, s, c), slot: s }];
  if (now - s * SLOT_MS < EDGE_MS) out.push({ room: await room(raw, gid, epoch, s - 1, c), slot: s - 1 });
  if ((s + 1) * SLOT_MS - now < EDGE_MS) out.push({ room: await room(raw, gid, epoch, s + 1, c), slot: s + 1 });
  return out;
}
const sigKey = async (c, raw, gid, epoch) => wc(c).subtle.importKey("raw", await hkdf(c, raw, gid, "trellis-sig-v1\n" + epoch, 32), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
const nonce = ( c) => b64u(wc(c).getRandomValues(new Uint8Array(16)));
const sealAad = rm => te.encode("trellis-sig-v1\n" + rm);
const sigText = ( rm, msg) => te.encode("trellis-sig-v1\n" + rm + "\n" + canon(msg));
function shapeOk(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return false;
  const keys = Object.keys(m); if (keys.some(k => !["k", "from", "to", "n", "at", "re", "sdp"].includes(k))) return false;
  if (!KINDS.includes(m.k) || !KID_RE.test(String(m.from)) || !(m.to === "*" || KID_RE.test(String(m.to))) || !N_RE.test(String(m.n)) || !Number.isSafeInteger(m.at)) return false;
  if (m.k === "hello") return m.re === undefined && m.sdp === undefined;
  if (m.to === "*" || typeof m.sdp !== "string" || m.sdp.length > 2048 || !B64U_RE.test(m.sdp)) return false;
  return m.k === "offer" ? m.re === undefined : typeof m.re === "string" && N_RE.test(m.re);
}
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
async function verify(c, spki, bytes, sig) {
  try { const k = await wc(c).subtle.importKey("spki", fromB64(spki), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]); return !!(await wc(c).subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, fromB64(sig), bytes)); }
  catch (e) { return false; }
}
async function open(blob, o) {
  if (typeof blob !== "string" || blob.length > Math.ceil(MAX_BLOB * 4 / 3)) throw err("bad_blob", "Not a sealed signalling message.");
  const u = fromB64u(blob); if (u.length < 13 + 16 + PAD || u[0] !== V) throw err("bad_blob", "Not a sealed signalling message.");
  const c = o.crypto; let pt = null, rm = "", epoch = 0;
  for (const k of o.keys || []) {
    const r = await room(k.raw, k.gid, k.epoch, k.slot, c);
    try { pt = new Uint8Array(await wc(c).subtle.decrypt({ name: "AES-GCM", iv: u.subarray(1, 13), additionalData: sealAad(r) }, await sigKey(c, k.raw, k.gid, k.epoch), u.subarray(13))); rm = r; epoch = k.epoch; break; }
    catch (e) { }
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
function replayCache(ttl = 2 * TTL_MS) {
 const seen = new Map();
  const prune = ( now) => { for (const [n, t] of seen) if (now - t > ttl) seen.delete(n); else break; };
  return { has: ( n) => seen.has(n), add: ( n) => { const t = Date.now(); prune(t); if (seen.size >= 5000) seen.delete( (seen.keys().next().value)); seen.set(n, t); }, get size() { return seen.size; } };
}

return { V, TTL_MS, SLOT_MS, EDGE_MS, MAX_BLOB, room, rooms, slotOf, seal, open, replayCache, nonce, canon, b64u, fromB64u, shapeOk };
})();
if (typeof module === "object" && module) module.exports = TrellisRdv;
