"use strict";
/**
 * A library's state file for an integration (clean code audit EXT-04 step 1): one loader and one writer instead of a copy
 * in every module. createNsState({store, name, lock, defaults, shape, sealed, sealer, maxDepth}) → {file, load, update}:
 *  - file(ns): DATA_DIR/<ns>/<name> (store.nsDir refuses a library that moved to another node; that guard stays).
 *  - load(ns): the parsed file with safeJsonParse (prototype keys dropped, depth limit), laid over defaults(), then
 *    shape(c) for nested defaults, then the sealed fields opened (src/sealed-secrets.js openFields). Only a missing file
 *    (ENOENT) gives defaults(); a damaged file, an unreadable sealed field or any other error is thrown, so a later
 *    update can never write defaults over what was there (audit finding A1).
 *  - update(ns, fn): under the per-library lock "<lock>:<ns>": load, fn(c) changes c, write c atomically (sealed fields
 *    sealed again; src/store.js atomicWrite) → fn's result, or c when fn returns undefined.
 * Without sealed paths the file is plain JSON (owner-only mode, as every state file).
 *
 * Loaded by: src/int-chat-notify.js, int-gov-notify.js, int-nextcloud.js, int-omniproject.js, int-ws.js, push-hooks.js.
 * Tests: server/test/ns-state.test.js (NSS-01 to NSS-05) and the suites of those modules.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { atomicWrite } = require("./store");
const { safeJsonParse } = require("./security");
const { openFields, sealedText } = require("./sealed-secrets");
const { lockKey, KINDS } = require("./lock-keys"); // the lock names (SRV-18)

/** @param {{store: any, name: string, lock: string, defaults: () => any, shape?: (c: any) => any, sealed?: string[], sealer?: any, maxDepth?: number}} o */
function createNsState({ store, name, lock, defaults, shape = c => c, sealed = [], sealer = null, maxDepth }) {
  if (!/^[a-z0-9-]+\.json$/.test(String(name))) throw new Error("ns-state: a state file is named <word>.json");
  if (sealed.length && !sealer) throw new Error("ns-state: sealed fields need a sealer");
  if (!KINDS.includes(lock)) throw new Error("ns-state: lock must be a lock kind of src/lock-keys.js");
  const file = ns => path.join(store.nsDir(ns), name);
  async function load(ns) {
    let text;
    try { text = await fsp.readFile(file(ns), "utf8"); } catch (e) { if (e && e.code === "ENOENT") return shape(defaults()); throw e; }
    const c = shape(Object.assign(defaults(), safeJsonParse(text, maxDepth ? { maxDepth } : undefined)));
    return sealed.length ? openFields(c, ns, sealed, sealer, name) : c;
  }
  const text = (ns, c) => (sealed.length ? sealedText(c, ns, sealed, sealer) : JSON.stringify(c));
  const update = (ns, fn) => store.withLock(lockKey(lock, ns), async () => { const c = await load(ns); const r = await fn(c); await atomicWrite(file(ns), text(ns, c)); return r === undefined ? c : r; });
  return { file, load, update };
}

module.exports = { createNsState };
