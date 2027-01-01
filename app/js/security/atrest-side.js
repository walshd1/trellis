/* Encryption at rest, the small stores beside the library (CONTRACT.md "Encryption at rest" → Side values;
 * docs/SECURITY-MODEL.md "App lock"): AI chats, the notifications inbox, calendar feeds kept for offline use, link
 * previews, recent items, mentions seen and the debug log. Each is one localStorage value that its own module reads and
 * writes synchronously, and sealing is asynchronous, so while encryption is on this file answers for those keys: the page
 * reads and writes a copy in memory, and localStorage holds only the sealed text ("tra1.…", associated data "side|<key>")
 * under the same key. The modules are unchanged. A new store with content in it: add its key to KEYS (or PREFIXES).
 *
 * Loaded on demand by js/core/storage.js `loadAtRest`, between lib/atrest.js and js/security/atrest.js, which drives it:
 *   start(mayWrite)   answer for the keys from now on; before open() they read as missing. mayWrite() → false stops writes
 *                     (encryption was turned off in another tab)
 *   open(key)         open the sealed values into memory and seal any plain one → Promise. A stored value wins over one
 *                     written before (its module saw nothing stored)
 *   stop()            give the keys back to localStorage, plain (encryption was turned off)
 *   flush()           resolves once every value is written
 * After an erase (js/security/applock.js wipe, which replaces setItem) nothing is written back.
 * Tests: test/atrest.smoke.js (AR5-15), test/atrest-side.test.js (ARS-xx). */
"use strict";
globalThis.AtRestSide = (() => {
  const KEYS = new Set(["w10a-chats-v1", "trellis-plx-inbox-v1", "trellis-vx-ics-v1", "trellis-ics-cache-v1", "w9p-lp-v1", "w10a-lp-v1", "trellis-w7u-recent-v1", "w9a-men-v1", "trellis-debug-log-v1"]);
  const PREFIXES = ["trellis-plx-pr-last:"];
  const isSide = /** @param {string} k */ k => KEYS.has(k) || PREFIXES.some(p => k.startsWith(p));
  const C = AtRestCore; // lib/atrest.js
  const proto = Storage.prototype, raw = { get: proto.getItem, set: proto.setItem, remove: proto.removeItem };
  /** @type {Map<string, string>} */
  const mem = new Map();
  /** key → the number of its latest write: an older one that finishes sealing later is dropped. @type {Map<string, number>} */
  const turn = new Map();
  /** @type {CryptoKey | null} */ let dataKey = null;
  let mayWrite = () => true, chain = Promise.resolve(), running = false;
  const aad = /** @param {string} k */ k => "side|" + k;
  const mine = /** @param {Storage} s @param {any} k */ (s, k) => s === localStorage && isSide(String(k));
  /** Take a turn for key k, so a seal still under way for it no longer counts. @param {string} k */
  const next = k => { const n = (turn.get(k) || 0) + 1; turn.set(k, n); return n; };

  /** Seal key k's value as it is now and store it, unless it changed again or this page may not write any more. @param {string} k */
  function seal(k) {
    const n = next(k), key = dataKey, text = mem.get(k); if (!key || text === undefined) return;
    chain = chain.then(async () => {
      const s = await C.seal(key, aad(k), text);
      if (turn.get(k) === n && proto.setItem === setItem && mayWrite()) raw.set.call(localStorage, k, s);
    }).catch(e => { console.error(e); }); // storage full: the value lives in memory, as it does without encryption
  }
  /** Read key k's stored value into memory: opened when sealed, sealed when plain. One that does not open reads as missing. @param {string} k */
  async function take(k) {
    const n = next(k), v = raw.get.call(localStorage, k), key = dataKey; if (!key) return;
    if (v === null) { if (mem.has(k)) seal(k); return; } // written before the unlock, and nothing stored
    if (!C.isSealed(v)) { mem.set(k, v); seal(k); return; }
    const text = await C.open(key, aad(k), v).catch(() => null);
    if (turn.get(k) !== n) return; // written meanwhile
    if (text === null) mem.delete(k); else mem.set(k, text);
  }
  /** The side keys localStorage holds. */
  const stored = () => { const out = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && isSide(k)) out.push(k); } return out; };

  /** @this {Storage} @param {string} k */
  function getItem(k) { if (!mine(this, k)) return raw.get.call(this, k); const v = mem.get(String(k)); return v === undefined ? null : v; }
  /** @this {Storage} @param {string} k @param {any} v */
  function setItem(k, v) { if (!mine(this, k)) return raw.set.call(this, k, v); mem.set(String(k), String(v)); seal(String(k)); }
  /** @this {Storage} @param {string} k */
  function removeItem(k) { if (mine(this, k)) { next(String(k)); mem.delete(String(k)); if (!dataKey) return; } raw.remove.call(this, k); }
  /** Another tab wrote a side value: take it. @param {StorageEvent} e */
  const other = e => { if (e.key === null) mem.clear(); else if (e.storageArea === localStorage && isSide(e.key)) { if (e.newValue === null) { next(e.key); mem.delete(e.key); } else take(e.key); } };

  /** Answer for the side keys from now on (see the header). @param {() => boolean} may */
  function start(may) {
    mayWrite = may; if (running) return; running = true;
    Object.assign(proto, { getItem, setItem, removeItem }); addEventListener("storage", other);
  }
  /** Open and seal with key from now on: every stored side value, and those written before. @param {CryptoKey} key */
  async function open(key) { dataKey = key; await Promise.all([...new Set([...stored(), ...mem.keys()])].map(take)); await chain; }
  /** Back to plain localStorage: every open value is written as it is, and one that never opened is removed. */
  async function stop() {
    if (!running) return; await chain; running = false; removeEventListener("storage", other);
    Object.assign(proto, { getItem: raw.get, setItem: raw.set, removeItem: raw.remove });
    stored().forEach(k => { if (!mem.has(k)) localStorage.removeItem(k); });
    mem.forEach((v, k) => { try { localStorage.setItem(k, v); } catch (e) { localStorage.removeItem(k); } }); // no room for it plain: never left sealed without a key
    mem.clear(); dataKey = null;
  }
  return { start, open, stop, flush: () => chain, isSide, KEYS };
})();
