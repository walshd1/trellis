/* Vendored from the Trellis app (lib/bytes.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Byte and text helpers shared by the signed roster (lib/roster.js), the peer protocol (lib/peer-proto.js), signalling
 * (lib/p2p-rdv.js), device identities (js/spaces/identity.js) and peer links (js/spaces/peer-rtc.js): concatenation, hex, base64, RFC 4648 base32 and the JSON
 * nesting-depth check that runs before parsing (red team R4-01). Pure, no state; a classic script in the page (TrellisBytes,
 * loaded on first use ahead of those files by js/spaces/p2p.js and js/spaces/spaces.js), module.exports in Node, and vendored to the server
 * next to roster.js and peer-proto.js (server/scripts/vendor.js). Tests: test/bytes.test.js, test/roster.test.js,
 * test/peer-proto.test.js, test/identity.test.js. */
"use strict";
const TrellisBytes = (() => {
  /** One Uint8Array holding the parts in order. @param {Uint8Array[]} parts @returns {Uint8Array} */
  const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  /** Lower-case hex of the bytes. @param {Uint8Array} u @returns {string} */
  const hex = u => { let o = ""; for (const x of u) o += x.toString(16).padStart(2, "0"); return o; };
  /** Standard base64 (padded), in 32 KB chunks so a large buffer never overflows the call stack; btoa, else Node's Buffer.
   *  @param {Uint8Array} u @returns {string} */
  const toB64 = u => { let bin = ""; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); const G = /** @type {any} */ (globalThis); return G.btoa ? G.btoa(bin) : G.Buffer.from(bin, "binary").toString("base64"); };
  /** Bytes of standard base64 text (atob, else Node's Buffer); no validation: lib/peer-proto.js keeps its strict reader for
   *  network input. @param {string} s @returns {Uint8Array} */
  const fromB64 = s => { const G = /** @type {any} */ (globalThis); const bin = G.atob ? G.atob(String(s)) : G.Buffer.from(String(s), "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const B32 = "abcdefghijklmnopqrstuvwxyz234567";
  /** RFC 4648 base32, lower case, no padding (identity fingerprints: kid). @param {Uint8Array} u @returns {string} */
  const base32 = u => { let out = "", bits = 0, val = 0; for (const b of u) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
  /** Whether the nesting of [ and { in a JSON text, outside strings, never goes above max: checked before parsing so a deeply
   *  nested message can't exhaust the parser (red team R4-01). @param {string} text @param {number} max @returns {boolean} */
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
