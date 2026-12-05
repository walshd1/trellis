"use strict";
/**
 * Time-based one-time passwords (RFC 6238 TOTP over RFC 4226 HOTP) and single-use recovery codes for the server
 * administrator's second factor (package l-auth; server/README.md "Server administration"; docs/SECURITY-MODEL.md §4).
 * node:crypto only: HMAC-SHA1, 30-second steps, 6 digits, the code of the current step or one step either side accepted.
 * Replay protection is the caller's (src/admin.js keeps the last step used per administrator and accepts only later ones).
 *
 * API: base32Encode(buf), base32Decode(text), hotp(key, counter, digits?), totp(key, timeMs, opts?), verifyTotp(key, code,
 * timeMs, {window, step, lastStep}) → the matched step or -1, newSecret() → base32 (160 bits), otpauthUri({secret, account,
 * issuer}), newRecoveryCodes(n) → ["xxxxx-xxxxx", …], recoveryHash(code), normCode(code).
 */
const crypto = require("node:crypto");

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_S = 30, DIGITS = 6;

/** Bytes → RFC 4648 base32 without padding. */
function base32Encode(buf) {
  let bits = 0, val = 0, out = "";
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
/** RFC 4648 base32 (case, spaces and padding ignored) → bytes; throws on another character. */
function base32Decode(text) {
  const s = String(text).toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, val = 0; const out = [];
  for (const c of s) { const i = B32.indexOf(c); if (i < 0) throw new Error("not base32"); val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
/** RFC 4226 HOTP: the digits-long code of key (bytes) at counter (a safe integer). */
function hotp(key, counter, digits = DIGITS) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac("sha1", key).update(msg).digest();
  const off = mac[mac.length - 1] & 15;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}
/** RFC 6238 TOTP of key at timeMs (opts: step seconds, digits). */
const totp = (key, timeMs, opts = {}) => hotp(key, Math.floor(timeMs / 1000 / (opts.step || STEP_S)), opts.digits || DIGITS);
/** A code as typed: digits only (spaces and dashes dropped). */
const normDigits = code => String(code == null ? "" : code).replace(/[\s-]/g, "");
/**
 * Check a typed code against key at timeMs: the steps from -window to +window around now are tried (constant work: all of
 * them, compared with timingSafeEqual), and only steps after opts.lastStep count (a code is used once). → the matched step,
 * or -1.
 */
function verifyTotp(key, code, timeMs, opts = {}) {
  const c = normDigits(code), step = opts.step || STEP_S, win = opts.window == null ? 1 : opts.window, last = opts.lastStep == null ? -1 : opts.lastStep;
  if (!/^\d{6}$/.test(c)) return -1;
  const now = Math.floor(timeMs / 1000 / step); let hit = -1;
  for (let s = now - win; s <= now + win; s++) {
    const ok = crypto.timingSafeEqual(Buffer.from(hotp(key, s)), Buffer.from(c));
    if (ok && s > last && hit < 0) hit = s;
  }
  return hit;
}
/** A new TOTP secret: 20 random bytes (the HMAC-SHA1 block RFC 4226 recommends), base32. */
const newSecret = () => base32Encode(crypto.randomBytes(20));
/** The otpauth:// URI authenticator apps read from the enrolment QR code. */
function otpauthUri({ secret, account, issuer = "Trellis sync" }) {
  const label = encodeURIComponent(issuer) + ":" + encodeURIComponent(account);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_S}`;
}
/** A recovery code as typed → its canonical form (upper case base32, no separators). */
const normCode = code => String(code == null ? "" : code).toUpperCase().replace(/[^A-Z2-7]/g, "");
/** n single-use recovery codes, 50 random bits each, shown as "XXXXX-XXXXX". */
function newRecoveryCodes(n = 10) {
  const out = [];
  while (out.length < n) { const s = base32Encode(crypto.randomBytes(7)).slice(0, 10); if (!out.includes(s)) out.push(s); }
  return out.map(s => s.slice(0, 5) + "-" + s.slice(5));
}
/** What the server keeps of a recovery code: SHA-256 (hex) of its canonical form. */
const recoveryHash = code => crypto.createHash("sha256").update("trellis-recovery:" + normCode(code)).digest("hex");

module.exports = { base32Encode, base32Decode, hotp, totp, verifyTotp, newSecret, otpauthUri, newRecoveryCodes, recoveryHash, normCode, STEP_S };
