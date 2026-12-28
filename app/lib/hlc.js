// Generated from app/src/lib/hlc.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisHLC = (() => {
const MAX_SKEW = 5 * 60 * 1000, FLOOR_MAX = 864e5;
const TW = 9, CW = 4, NMAX = 16;
const CMAX = Math.pow(36, CW) - 1;
const TMAX = Math.pow(36, TW) - 1;
const RE = /^[0-9a-z]{13}[0-9a-z]{1,16}$/;
const NODE_RE = /^[0-9a-z]{1,16}$/;
const pad = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
const valid = h => typeof h === "string" && h.length <= TW + CW + NMAX && RE.test(h);
function encode(ms, counter, node) {
  if (!NODE_RE.test(String(node))) throw new Error("TrellisHLC: bad node id");
  return pad(Math.min(Math.max(0, ms), TMAX), TW) + pad(Math.min(Math.max(0, counter), CMAX), CW) + node;
}
function decode(h) {
  if (!valid(h)) return null;
  return { ms: parseInt(h.slice(0, TW), 36), counter: parseInt(h.slice(TW, TW + CW), 36), node: h.slice(TW + CW) };
}
const compare = (a, b) => (a === b ? 0 : (a || "") > (b || "") ? 1 : -1);
const max = (a, b) => ((a || "") >= (b || "") ? a || "" : b || "");
function newNode(rand) {
  const r = typeof rand === "function" ? rand : null; let s = "";
  if (!r && typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    const b = new Uint8Array(10); globalThis.crypto.getRandomValues(b); for (const x of b) s += (x % 36).toString(36);
    return s;
  }
  for (let i = 0; i < 10; i++) s += Math.floor((r || Math.random)() * 36).toString(36);
  return s;
}
function clamp(h, now) {
  const d = decode(h); if (!d || d.ms <= now + MAX_SKEW) return h;
  return encode(now, 0, d.node);
}
function create(opts) {
  const node = opts && NODE_RE.test(String(opts.node)) ? String(opts.node) : newNode();
  const wall = opts && typeof opts.now === "function" ? opts.now : () => Date.now();
  let ms = 0, counter = 0;
  const init = decode(opts && opts.last);
  if (init && init.ms <= wall() + MAX_SKEW) { ms = init.ms; counter = init.counter; }
  const fl = decode(opts && opts.floor);
  if (fl && fl.ms <= wall() + FLOOR_MAX && (fl.ms > ms || (fl.ms === ms && fl.counter > counter))) { ms = fl.ms; counter = fl.counter; }
  let lastStr = init && ms ? encode(ms, counter, node) : "";
  return {
    node,
    tick(now) {
      const w = typeof now === "number" && isFinite(now) ? now : wall();
      if (w > ms) { ms = w; counter = 0; } else if (counter < CMAX) counter++; else { ms++; counter = 0; }
      return (lastStr = encode(ms, counter, node));
    },
    recv(h, now) {
      const d = decode(h); if (!d) return false;
      const w = typeof now === "number" && isFinite(now) ? now : wall();
      if (d.ms > w + MAX_SKEW) return false;
      if (d.ms > ms || (d.ms === ms && d.counter > counter)) { ms = d.ms; counter = d.counter; }
      return true;
    },
    last: () => lastStr,
  };
}
function deviceNode(meta) {
  let id = null; try { id = meta ? meta.get("hlcNode", null) : null; } catch (e) { id = null; }
  if (typeof id === "string" && NODE_RE.test(id)) return id;
  id = newNode(); try { if (meta) meta.set("hlcNode", id); } catch (e) { }
  return id;
}

return { MAX_SKEW, create, encode, decode, valid, compare, max, newNode, clamp, deviceNode, RE };
})();
if (typeof module === "object" && module) module.exports = TrellisHLC;
