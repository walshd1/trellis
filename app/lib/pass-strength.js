// Generated from app/src/lib/pass-strength.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisPassStrength = (() => {
const commonPasswords = typeof TRELLIS_COMMON_PW !== "undefined" ? TRELLIS_COMMON_PW : typeof require === "function" ? require("./common-passwords.js") : undefined;
const MIN = 12, BLOCK_BITS = 40;
const G = (globalThis);
 let rank = null;
function list() {
  if (rank) return rank;
  const src = typeof G.TRELLIS_COMMON_PW === "string" ? G.TRELLIS_COMMON_PW : commonPasswords;
  rank = new Map(String(src || "").split("\n").filter(Boolean).map((w, i) => [w, i + 1]));
  return rank;
}
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i", "|": "l" };
const unleet = ( s) => s.replace(/[013457@$!|]/g, c => LEET[c]);
const SEP = /[\s\-_.,+:;/]/;
function pool(pw) {
  let n = 0;
  if (/[a-z]/.test(pw)) n += 26; if (/[A-Z]/.test(pw)) n += 26; if (/[0-9]/.test(pw)) n += 10;
  if (/[\x20-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/.test(pw)) n += 33; if (/[^\x00-\x7e]/.test(pw)) n += 100;
  return Math.max(n, 10);
}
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
function common(pw) {
  const R = list(), raw = pw.toLowerCase(), base = unleet(raw.replace(/^[^a-z]+|(?<![^a-z])[^a-z]+$/g, ""));
  if (R.has(raw) || R.has(unleet(raw)) || R.has(base) || R.has(raw.replace(/(?<![^a-z0-9])[^a-z0-9]+$/g, ""))) return true;
  for (let L = 3; L <= base.length / 2; L++) if (base.length % L === 0 && base.slice(0, L).repeat(base.length / L) === base && R.has(base.slice(0, L))) return true;
  return false;
}
function hasName(pw, names) {
  const s = unleet(pw.toLowerCase()).replace(/[^a-z0-9]/g, ""), t = pw.toLowerCase();
  return ["trellis", ...names].some(n => { const x = unleet(String(n || "").toLowerCase()).replace(/[^a-z0-9]/g, ""); return x.length >= 4 && (s.includes(x) || t.includes(String(n).toLowerCase())); });
}
function check(pw, ctx = {}) {
  pw = String(pw || ""); const bits = estimate(pw, ctx);
  const score = bits < 28 ? 0 : bits < BLOCK_BITS ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  const code = pw.length < MIN ? "short" : /(?<![^\s@])[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(pw) ? "email" : hasName(pw, (ctx.names || []).map(String)) ? "name" : common(pw) ? "common" : bits < BLOCK_BITS ? "weak" : "";
  return { ok: !code, code, bits, score: code ? Math.min(score, 1) : score };
}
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

return { MIN, BLOCK_BITS, check, estimate, generate };
})();
if (typeof module === "object" && module) module.exports = TrellisPassStrength;
else globalThis.TrellisPassStrength = TrellisPassStrength;
