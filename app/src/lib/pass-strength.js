/* Passphrase strength rules for NEW sync and app-lock passphrases (package l-crypto; docs/SECURITY-MODEL.md section 5).
 * Pure, no state but a memo of the list; a classic script in the page (TrellisPassStrength, Lazy group "passcheck" with
 * lib/common-passwords.js and js/security/pass-ui.js) and module.exports in Node (test/key-derivation.test.js LCR-07).
 *
 * check(pw, ctx) refuses, in this order:
 *   short   fewer than 12 characters (MIN);
 *   email   an e-mail-like string (x@y.z) anywhere in it;
 *   name    a name the page knows (ctx.names: the library or workspace names, the sync server's host, e-mail addresses from
 *           settings, and "trellis"), 4 letters or more, inside it (case and common digit-for-letter swaps ignored);
 *   common  one of the 10,000 most common passwords (lib/common-passwords.js) once case, digit-for-letter swaps and digits or
 *           symbols at either end are stripped, or such a word repeated;
 *   weak    an estimate under 40 bits (BLOCK_BITS).
 * The estimate (bits) walks the passphrase: a run of 4+ characters that is a common password costs log2 of its rank (+1 for
 * capitals, +1 for swaps), a separator after it 1 bit, a repeated or next-in-sequence character 1 bit, any other character
 * log2 of its character pool (lower, upper, digits, symbols, other). A passphrase of 5+ words all from ctx.words (the
 * generator's list, the 2048 BIP-39 words) is counted as 11 bits a word when that is more. Score 0…4: < 28, < 40, < 60,
 * < 80, 80+ bits. Existing passphrases are never checked: shorter ones keep unlocking.
 * generate(words, n = 6) → n words picked with crypto.getRandomValues (unbiased: 2048 divides 2^32), joined by "-"
 * (66 bits with the BIP-39 list; at least 5 words are required).
 * API: TrellisPassStrength = {MIN, BLOCK_BITS, check(pw, ctx?) → {ok, code, bits, score}, estimate(pw, ctx?), generate(words, n?)}. */
import commonPasswords from "./common-passwords.js";
const MIN = 12, BLOCK_BITS = 40;
const G = /** @type {any} */ (globalThis);
/** @type {Map<string, number> | null} */ let rank = null;
/** The common-password list as word → rank (1 = most common). */
function list() {
  if (rank) return rank;
  const src = typeof G.TRELLIS_COMMON_PW === "string" ? G.TRELLIS_COMMON_PW : commonPasswords;
  rank = new Map(String(src || "").split("\n").filter(Boolean).map((w, i) => [w, i + 1]));
  return rank;
}
/** @type {Record<string, string>} */
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i", "|": "l" };
const unleet = (/** @type {string} */ s) => s.replace(/[013457@$!|]/g, c => LEET[c]);
const SEP = /[\s\-_.,+:;/]/;
/** The size of the character pool the passphrase draws from. @param {string} pw */
function pool(pw) {
  let n = 0;
  if (/[a-z]/.test(pw)) n += 26; if (/[A-Z]/.test(pw)) n += 26; if (/[0-9]/.test(pw)) n += 10;
  if (/[\x20-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/.test(pw)) n += 33; if (/[^\x00-\x7e]/.test(pw)) n += 100;
  return Math.max(n, 10);
}
/** Estimated guessing entropy in bits (see the header). @param {string} pw @param {{words?: string[]}} [ctx] */
function estimate(pw, ctx = {}) {
  pw = String(pw || ""); const s = pw.toLowerCase(), u = unleet(s), R = list(), P = Math.log2(pool(pw));
  let bits = 0, i = 0, afterWord = false;
  while (i < s.length) {
    let len = 0, r = 0;
    for (let L = Math.min(24, s.length - i); L >= 4; L--) { const a = R.get(s.substr(i, L)) || R.get(u.substr(i, L)); if (a) { len = L; r = a; break; } }
    if (len) { bits += Math.log2(r + 1) + (pw.substr(i, len) !== s.substr(i, len) ? 1 : 0) + (s.substr(i, len) !== u.substr(i, len) ? 1 : 0); i += len; afterWord = true; continue; }
    const c = s.charCodeAt(i), p = i ? s.charCodeAt(i - 1) : -9;
    bits += afterWord && SEP.test(s[i]) ? 1 : c === p || Math.abs(c - p) === 1 ? 1 : P;
    afterWord = false; i++;
  }
  const ws = s.split(SEP).filter(Boolean), W = Array.isArray(ctx.words) ? new Set(ctx.words) : null;
  if (W && ws.length >= 5 && ws.every(w => W.has(w))) bits = Math.max(bits, ws.length * Math.log2(W.size));
  return Math.round(bits * 10) / 10;
}
/** pw without case, swaps and digits or symbols at its ends → whether it is a common password (or one repeated). @param {string} pw */
function common(pw) {
  const R = list(), raw = pw.toLowerCase(), base = unleet(raw.replace(/^[^a-z]+|(?<![^a-z])[^a-z]+$/g, ""));
  if (R.has(raw) || R.has(unleet(raw)) || R.has(base) || R.has(raw.replace(/(?<![^a-z0-9])[^a-z0-9]+$/g, ""))) return true;
  for (let L = 3; L <= base.length / 2; L++) if (base.length % L === 0 && base.slice(0, L).repeat(base.length / L) === base && R.has(base.slice(0, L))) return true;
  return false;
}
/** Whether pw contains a known name (4+ letters) or "trellis". @param {string} pw @param {string[]} names */
function hasName(pw, names) {
  const s = unleet(pw.toLowerCase()).replace(/[^a-z0-9]/g, ""), t = pw.toLowerCase();
  return ["trellis", ...names].some(n => { const x = unleet(String(n || "").toLowerCase()).replace(/[^a-z0-9]/g, ""); return x.length >= 4 && (s.includes(x) || t.includes(String(n).toLowerCase())); });
}
/** Check a new passphrase → {ok, code ("" | short | email | name | common | weak), bits, score 0…4}.
 *  @param {string} pw @param {{names?: string[], words?: string[]}} [ctx] */
function check(pw, ctx = {}) {
  pw = String(pw || ""); const bits = estimate(pw, ctx);
  const score = bits < 28 ? 0 : bits < BLOCK_BITS ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  const code = pw.length < MIN ? "short" : /(?<![^\s@])[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(pw) ? "email" : hasName(pw, (ctx.names || []).map(String)) ? "name" : common(pw) ? "common" : bits < BLOCK_BITS ? "weak" : "";
  return { ok: !code, code, bits, score: code ? Math.min(score, 1) : score };
}
/** n (at least 5) random words from words, joined by "-". accept(phrase) → whether the page takes it: a phrase it refuses
 *  (a known name that only appears across two words, as "alice" in "camera-license") is drawn again, at most 50 times.
 *  @param {string[]} words @param {number} [n] @param {((p: string) => boolean) | undefined} [accept] */
function generate(words, n = 6, accept = undefined) {
  if (!Array.isArray(words) || words.length < 1024) throw new Error("a word list of at least 1024 words is needed");
  const k = Math.max(5, Math.floor(n) || 6), buf = new Uint32Array(1), lim = Math.floor(0x100000000 / words.length) * words.length;
  for (let tries = 0; ; tries++) {
    const out = [];
    while (out.length < k) { G.crypto.getRandomValues(buf); if (buf[0] < lim) out.push(words[buf[0] % words.length]); }
    const p = out.join("-");
    if (!accept || accept(p)) return p;
    if (tries >= 49) throw new Error("no generated phrase was accepted");
  }
}
export { MIN, BLOCK_BITS, check, estimate, generate };
export default { MIN, BLOCK_BITS, check, estimate, generate };
