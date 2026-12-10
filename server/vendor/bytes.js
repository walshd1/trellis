/* Vendored from the Trellis app (lib/bytes.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/bytes.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisBytes = (() => {
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const hex = u => { let o = ""; for (const x of u) o += x.toString(16).padStart(2, "0"); return o; };
const toB64 = u => { let bin = ""; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); const G = (globalThis); return G.btoa ? G.btoa(bin) : G.Buffer.from(bin, "binary").toString("base64"); };
const fromB64 = s => { const G = (globalThis); const bin = G.atob ? G.atob(String(s)) : G.Buffer.from(String(s), "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
const base32 = u => { let out = "", bits = 0, val = 0; for (const b of u) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
function depthOk(text, max) {
  let d = 0, inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inStr) { if (c === 92) i++; else if (c === 34) inStr = false; continue; }
    if (c === 34) inStr = true;
    else if (c === 123 || c === 91) { if (++d > max) return false; }
    else if (c === 125 || c === 93) d--;
  }
  return true;
}

return { cat, hex, toB64, fromB64, base32, depthOk };
})();
if (typeof module === "object" && module) module.exports = TrellisBytes;
