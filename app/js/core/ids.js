/* Trellis record ids (docs/REFACTOR-PLAN.md section 5, "collision-safe ids"; CONTRACT.md "Store contract"). Classic script,
 * loaded before store.js and core.js; also requireable from Node.
 *
 * New ids are 16 random characters from crypto.getRandomValues: a letter first (an id can start a CSS selector or an
 * HTML id), then 15 of [0-9a-z] — about 82 random bits, so two devices creating records offline do not collide. Unbiased
 * (rejection sampling). Without a crypto source (very old engines) it falls back to Math.random, still 16 characters.
 *
 * Every id format already in data stays valid everywhere: the old newId() (Date.now() in base 36 + 5 random base-36
 * characters, 13 characters), the server's (base 36 time + 8 hex), imported ids (Todoist / Mindwtr / 24-hex), "pg…"
 * page ids, test ids like "a". Nothing parses the shape of an id; TrellisIds.isId checks that a value can be used as one: a
 * non-empty string of at most 200 characters without white space, control characters, quotes, backticks, <, > or &. The
 * store seam (js/security/client-hardening.js, TrellisSafe.shape) refuses records whose id is not.
 *
 *   TrellisIds.newId()      a new 16-character id
 *   TrellisIds.isNew(id)    whether id has the new shape (informational: never use it to reject an id)
 *   TrellisIds.isId(id)     whether id is usable as a record id (any format, old or new, within the characters above) */
"use strict";
const TrellisIds = (() => {
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
  const ALNUM = "0123456789abcdefghijklmnopqrstuvwxyz";
  const LEN = 16;
  /** @type {any} */
  const g = globalThis;
  /** @returns {((a: Uint8Array) => Uint8Array) | null} */
  function source() {
    const c = g.crypto; // browsers, workers and Node 19+ (globalThis.crypto)
    return c && c.getRandomValues ? a => c.getRandomValues(a) : null;
  }
  const rnd = source();
  /** n random indexes below `max` (max <= 256), unbiased. @param {number} n @param {number} max @returns {number[]} */
  function picks(n, max) {
    const out = []; const lim = 256 - (256 % max);
    while (out.length < n) {
      if (!rnd) { out.push(Math.floor(Math.random() * max)); continue; }
      const buf = rnd(new Uint8Array(n * 2));
      for (let i = 0; i < buf.length && out.length < n; i++) if (buf[i] < lim) out.push(buf[i] % max);
    }
    return out;
  }
  /** @returns {string} */
  function newId() {
    let s = LETTERS[picks(1, 26)[0]];
    for (const i of picks(LEN - 1, 36)) s += ALNUM[i];
    return s;
  }
  const NEW_RE = /^[a-z][0-9a-z]{15}$/;
  /** @param {any} id */
  const isNew = id => typeof id === "string" && NEW_RE.test(id);
  // white space, control characters, quotes, backticks, < > & (an id is drawn in markup and attributes): never in an id
  // eslint-disable-next-line no-control-regex
  const BAD = /[\s\u0000-\u001f\u007f-\u009f"'`<>&]/;
  /** @param {any} id */
  const isId = id => typeof id === "string" && id.length > 0 && id.length <= 200 && !BAD.test(id);
  return { newId, isNew, isId, LEN };
})();
if (typeof module === "object" && module) module.exports = TrellisIds;
