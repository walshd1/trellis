// @ts-check
/* Trellis hybrid logical clock (docs/REFACTOR-PLAN.md section 5, "Where the CRDT step starts"; CONTRACT.md "Per-field
 * clocks"). Pure: no I/O, no globals besides its own name; a classic script in the page (index.html loads it before
 * js/sync/crdt.js) and a CommonJS module in Node.
 *
 * An HLC is a string that sorts in time order (plain string comparison):
 *     TTTTTTTTT CCCC NNN…        e.g. "mhx2k3a9b0000x7f3k2q9d"
 *   T  9 characters: wall-clock milliseconds, base 36, zero-padded (good until the year 5138)
 *   C  4 characters: a counter, base 36, zero-padded, for events in the same millisecond (or while the wall clock is behind)
 *   N  1-16 characters [0-9a-z]: the node id of the device that made the event (device meta "hlcNode", js/sync/crdt.js)
 * Fixed widths make string order = (time, counter, node) order, so two events never compare equal unless they are the
 * same event of the same device. lib/sync-merge.js compares the strings and checks their shape the same way (it vendors
 * nothing; app/test/hlc.test.js checks the two agree).
 *
 *   TrellisHLC.create({node, now?, last?}) → clock {tick(now?) → hlc, recv(hlc, now?) → bool, last() → hlc | "", node}
 *   encode(ms, counter, node) / decode(hlc) → {ms, counter, node} | null / valid(hlc) / compare(a, b) → -1 | 0 | 1
 *   max(a, b) / newNode(rand?) / clamp(hlc, now) → hlc (a time more than MAX_SKEW ahead of now becomes now)
 *   deviceNode(meta) → this device's node id, made once and kept in device meta "hlcNode" (TrellisStorage.meta)
 *
 * Clock skew: recv() never adopts a remote time more than MAX_SKEW (5 minutes, the clampFuture limit of
 * lib/sync-merge.js and server/src/merge.js) ahead of the local wall clock: such a value is ignored (recv returns false),
 * so one device with a fast clock (or a hostile snapshot) cannot drag every later stamp into the future. tick() itself is
 * monotonic: when the wall clock goes back it keeps the last time and counts up. */
"use strict";
const TrellisHLC = (() => {
  const MAX_SKEW = 5 * 60 * 1000, FLOOR_MAX = 864e5;
  const TW = 9, CW = 4, NMAX = 16;
  const CMAX = Math.pow(36, CW) - 1;
  const TMAX = Math.pow(36, TW) - 1;
  const RE = /^[0-9a-z]{13}[0-9a-z]{1,16}$/;
  const NODE_RE = /^[0-9a-z]{1,16}$/;
  /** @param {number} n @param {number} w */
  const pad = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
  /** @param {any} h @returns {h is string} */
  const valid = h => typeof h === "string" && h.length <= TW + CW + NMAX && RE.test(h);
  /** @param {number} ms @param {number} counter @param {string} node */
  function encode(ms, counter, node) {
    if (!NODE_RE.test(String(node))) throw new Error("TrellisHLC: bad node id");
    return pad(Math.min(Math.max(0, ms), TMAX), TW) + pad(Math.min(Math.max(0, counter), CMAX), CW) + node;
  }
  /** @param {any} h @returns {{ms: number, counter: number, node: string} | null} */
  function decode(h) {
    if (!valid(h)) return null;
    return { ms: parseInt(h.slice(0, TW), 36), counter: parseInt(h.slice(TW, TW + CW), 36), node: h.slice(TW + CW) };
  }
  /** @param {string} a @param {string} b */
  const compare = (a, b) => (a === b ? 0 : (a || "") > (b || "") ? 1 : -1);
  /** @param {string} a @param {string} b */
  const max = (a, b) => ((a || "") >= (b || "") ? a || "" : b || "");
  /** A random node id: 10 characters [0-9a-z]. @param {() => number} [rand] */
  function newNode(rand) {
    const r = typeof rand === "function" ? rand : null; let s = "";
    if (!r && typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
      const b = new Uint8Array(10); globalThis.crypto.getRandomValues(b); for (const x of b) s += (x % 36).toString(36);
      return s;
    }
    for (let i = 0; i < 10; i++) s += Math.floor((r || Math.random)() * 36).toString(36);
    return s;
  }
  /** An HLC whose time is more than MAX_SKEW ahead of now, as now (counter 0, same node); anything else unchanged.
   * @param {string} h @param {number} now */
  function clamp(h, now) {
    const d = decode(h); if (!d || d.ms <= now + MAX_SKEW) return h;
    return encode(now, 0, d.node);
  }
  /**
   * @param {{node: string, now?: () => number, last?: string, floor?: string}} opts
   */
  function create(opts) {
    const node = opts && NODE_RE.test(String(opts.node)) ? String(opts.node) : newNode();
    const wall = opts && typeof opts.now === "function" ? opts.now : () => Date.now();
    let ms = 0, counter = 0;
    const init = decode(opts && opts.last);
    if (init && init.ms <= wall() + MAX_SKEW) { ms = init.ms; counter = init.counter; }
    // red team R16-06: a floor (opts.floor, an HLC this device stated as its coverage) holds even past MAX_SKEW, up to a day
    const fl = decode(opts && opts.floor);
    if (fl && fl.ms <= wall() + FLOOR_MAX && (fl.ms > ms || (fl.ms === ms && fl.counter > counter))) { ms = fl.ms; counter = fl.counter; }
    let lastStr = init && ms ? encode(ms, counter, node) : "";
    return {
      node,
      /** The next local event's HLC (strictly greater than every HLC this clock made or received). @param {number} [now] */
      tick(now) {
        const w = typeof now === "number" && isFinite(now) ? now : wall();
        if (w > ms) { ms = w; counter = 0; } else if (counter < CMAX) counter++; else { ms++; counter = 0; }
        return (lastStr = encode(ms, counter, node));
      },
      /** Take a remote (or stored) HLC into account so the next tick is greater than it. Ignored (false) when malformed or
       * more than MAX_SKEW ahead of the wall clock. @param {any} h @param {number} [now] */
      recv(h, now) {
        const d = decode(h); if (!d) return false;
        const w = typeof now === "number" && isFinite(now) ? now : wall();
        if (d.ms > w + MAX_SKEW) return false;
        if (d.ms > ms || (d.ms === ms && d.counter > counter)) { ms = d.ms; counter = d.counter; }
        return true;
      },
      /** The last HLC this clock made ("" before the first tick). */
      last: () => lastStr,
    };
  }
  /** This device's node id, kept in device meta ({get(k), set(k, v)}: TrellisStorage.meta) under "hlcNode": made once,
   * then reused. A stored value that is not a valid node id is replaced. @param {{get: (k: string, d?: any) => any, set: (k: string, v: any) => any} | null} meta */
  function deviceNode(meta) {
    let id = null; try { id = meta ? meta.get("hlcNode", null) : null; } catch (e) { id = null; }
    if (typeof id === "string" && NODE_RE.test(id)) return id;
    id = newNode(); try { if (meta) meta.set("hlcNode", id); } catch (e) { /* no meta: this session only */ }
    return id;
  }
  return { MAX_SKEW, create, encode, decode, valid, compare, max, newNode, clamp, deviceNode, RE };
})();
if (typeof module === "object" && module) module.exports = TrellisHLC;
