/* The start-up part of delta sync (CONTRACT.md "Delta sync"): the device's bookkeeping, which is needed whether or not a sync
 * runs (the node key, a space's own view of the device meta, the records to push whole next time, and the position the
 * server has acknowledged, which keeps unsent op-log entries from being compacted), and load() for the engine
 * (js/sync/sync-delta.js: create). Loaded after crdt.js; a classic script and a CommonJS module.
 * Tests: test/sync-delta-client.test.js, test/sync-channels.test.js, test/delta-sync.smoke.js. */
"use strict";
/** @typedef {{ get(k: string, def?: any): any, set(k: string, v: any): any, all?(): Record<string, any> }} DMeta device meta (js/core/storage.js meta, or a workspace view of it) */
const TrellisDeltaSync = (() => {
  const plain = /** @param {any} o */ o => !!o && typeof o === "object" && !Array.isArray(o);
  /** This device's node key for node (made once per node id, kept in device meta "deltaNodeKey"). */
  /** @param {DMeta} meta @param {string} node */
  function nodeKey(meta, node) {
    const cur = meta.get("deltaNodeKey", null);
    if (plain(cur) && cur.node === node && typeof cur.key === "string" && /^[0-9a-f]{48}$/.test(cur.key)) return cur.key;
    const b = new Uint8Array(24);
    const wc = globalThis.crypto;
    if (wc && wc.getRandomValues) wc.getRandomValues(b);
    // @ts-expect-error: Node only (no @types/node here)
    else { const r = require("node:crypto").randomBytes(24); for (let i = 0; i < 24; i++) b[i] = r[i]; }
    const key = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
    meta.set("deltaNodeKey", { node, key });
    return key;
  }

  /** Device meta keys a workspace engine keeps under "ws:<id>:<key>" (crdt.js writes oplogSeq / oplogTrunc / deltaSnap
      there for the space's entries). */
  const WS_META = ["deltaSync", "deltaNodeKey", "deltaSnap", "oplogSeq", "oplogTrunc", "settingsTrack", "settingsTombstones", "tombstones", "settingsEdits", "syncGroups"];
  /** meta seen from workspace ws: WS_META keys read and write "ws:<id>:<key>". */
  /** @param {DMeta} meta @param {string} ws @returns {DMeta} */
  function wsMeta(meta, ws) {
    const k = /** @param {string} key */ key => (WS_META.includes(key) ? "ws:" + ws + ":" + key : key);
    return {
      get: (key, def) => meta.get(k(key), def),
      set: (key, v) => meta.set(k(key), v),
      all: () => { const o = Object.assign({}, meta.all ? meta.all() : {}); WS_META.forEach(key => { const v = meta.get(k(key), undefined); if (v === undefined) delete o[key]; else o[key] = v; }); return o; },
    };
  }
  /** Add record keys ("coll/id") to the records engine `key` pushes whole next time (plain and encrypted state): a device on
      several channels republishes on this one what it took in on another (js/spaces/peer-sync.js, CONTRACT.md "Peer sync"). */
  /** @param {DMeta} meta @param {string} key @param {Iterable<string>} keys */
  function markFull(meta, key, keys) {
    const list = [...keys]; if (!list.length) return;
    const all = Object.assign({}, meta.get("deltaSync", {}) || {});
    [key, key + "|enc"].forEach(k => { if (!plain(all[k])) return; all[k] = Object.assign({}, all[k], { full: [...new Set([...(all[k].full || []), ...list])] }); });
    meta.set("deltaSync", all);
  }
  /** The op-log sequence number engine `key` has acknowledged (plain: its own node's position in the server's vector;
      enc: the encrypted engine's opAck), or null when that engine has no state yet (sync.js channel cursors, CONTRACT.md
      "Op log"). */
  /** @param {DMeta} meta @param {string} key @param {string} node @param {boolean} [enc] */
  function ackOf(meta, key, node, enc) {
    const st = (meta.get("deltaSync", {}) || {})[enc ? key + "|enc" : key];
    if (!plain(st) || !st.epoch) return null;
    return Math.max(0, Number(enc ? st.opAck : plain(st.vector) ? st.vector[node] : 0) || 0);
  }
  /** The engine (create), loaded once. A sync that needs it and can't load it stops with an error and is tried again later:
   *  it never goes on by another way of syncing. @returns {Promise<any>} */
  const load = async () => {
    if (!API.create) { try { await lzSrc("js/sync/sync-delta.js"); } catch (e) { throw { code: "sync_unavailable", message: "Trellis couldn't load its sync engine. Check your connection; it tries again at the next sync." }; } }
    return API;
  };
  /** @type {any} */ const API = { nodeKey, wsMeta, WS_META, markFull, ackOf, load, plain };
  return API;
})();
if (typeof module === "object" && module) module.exports = TrellisDeltaSync;
