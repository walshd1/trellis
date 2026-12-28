"use strict";
/* The names of the store's write locks (Store.withLock, src/store.js), in one table. Calls on the same key run one at a
   time, so two writers of one state file must use the same key, and a reader that drains writers (the cluster move
   barrier, src/cluster/node.js) must name them all. Every key comes from lockKey(kind, id) or a GLOBAL name; withLock
   refuses any other key, so a misspelt kind fails at once instead of silently not serialising.
   Loaded by src/store.js and the modules that take a lock. Tests: test/lock-keys.test.js. */

/** Locks with no id: one shared state file each. */
const GLOBAL = Object.freeze(["secrets", "spaces-index", "published-index", "billing-events"]);
/** Locks per namespace (id = the namespace) or per record (id = its id), "<kind>:<id>". */
const KINDS = Object.freeze([
  "ns", // the namespace's data files and blobs (store, attachments, delta, spaces, GDPR)
  "quota", "publish", "imap", "org", "space", "collab", "int", "devices", "device-add", "connect", "billing", "account",
  // integration state files written through createNsState (src/ns-state.js) and re-sealed by src/sealed-secrets.js
  "dav", "ws", "chat", "omni", "w10i", "govnotify",
  // per record: a subscription, a Nextcloud Talk room, a billing account's seats and its deletion
  "subs", "talk", "billing-seats", "billing-del",
]);
const KIND_SET = new Set(KINDS), GLOBAL_SET = new Set(GLOBAL);

/** The lock key of kind for id; throws on an unknown kind or an empty id. */
function lockKey(kind, id) {
  if (!KIND_SET.has(kind)) throw new Error("lockKey: unknown lock kind " + JSON.stringify(kind));
  if (id == null || String(id) === "") throw new Error("lockKey: " + kind + " needs an id");
  return kind + ":" + id;
}
/** Whether key is a GLOBAL name or "<known kind>:<id>". */
function isLockKey(key) {
  if (typeof key !== "string") return false;
  if (GLOBAL_SET.has(key)) return true;
  const i = key.indexOf(":");
  return i > 0 && i < key.length - 1 && KIND_SET.has(key.slice(0, i));
}

module.exports = { GLOBAL, KINDS, lockKey, isLockKey };
