"use strict";
/* The store's lock names (src/lock-keys.js, clean code audit SRV-18): one table of lock kinds, keys built by lockKey,
   and Store.withLock refusing any other key. LK-01 lockKey and isLockKey; LK-02 withLock refuses an unknown or
   misspelt key without running the function, and still runs calls on one key one at a time; LK-03 each sealed state
   file names a known lock kind, and its writer and the re-sealing migration take the same key. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { GLOBAL, KINDS, lockKey, isLockKey } = require("../src/lock-keys");
const { Store } = require("../src/store");
const { SEALED_FILES } = require("../src/sealed-secrets");
const { createNsState } = require("../src/ns-state");

test("LK-01 lockKey builds <kind>:<id> for a known kind; isLockKey accepts only those and the global names", () => {
  assert.equal(lockKey("ns", "abc"), "ns:abc");
  assert.equal(lockKey("billing-seats", "a:b"), "billing-seats:a:b", "an id may hold a colon");
  assert.throws(() => lockKey("nss", "abc"), /unknown lock kind/);
  assert.throws(() => lockKey("ns", ""), /needs an id/);
  assert.throws(() => lockKey("ns", null), /needs an id/);
  for (const g of GLOBAL) assert.ok(isLockKey(g), g);
  for (const k of KINDS) assert.ok(isLockKey(k + ":x"), k);
  for (const bad of ["ns", "ns:", ":x", "nsabc", "secret", "secrets:x:", "dav-ns:x", 7, null, undefined]) assert.equal(isLockKey(bad), false, String(bad));
});

test("LK-02 Store.withLock refuses a key that is not in the table, and serialises calls on a known key", async () => {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), "trellis-lk-")));
  let ran = 0;
  for (const bad of ["ns" + "abc", "quota-abc", "Secrets", ""]) await assert.rejects(store.withLock(bad, async () => { ran++; }), /unknown lock key/, bad);
  assert.equal(ran, 0, "a refused key never runs its function");
  const order = [];
  const slow = store.withLock(lockKey("ns", "n1"), async () => { order.push("a+"); await new Promise(r => setTimeout(r, 20)); order.push("a-"); });
  const fast = store.withLock(lockKey("ns", "n1"), async () => { order.push("b"); });
  await Promise.all([slow, fast]);
  assert.deepEqual(order, ["a+", "a-", "b"], "the second call waits for the first");
  assert.equal(await store.withLock("secrets", async () => 5), 5);
});

test("LK-03 each sealed state file names a known lock kind, and its writer (createNsState) takes the key the migration takes", async () => {
  for (const [name, spec] of Object.entries(SEALED_FILES)) {
    assert.ok(KINDS.includes(spec.lock), name + ": " + spec.lock);
    const keys = [];
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), "trellis-lk3-")));
    const real = store.withLock.bind(store); store.withLock = (k, fn) => { keys.push(k); return real(k, fn); };
    const { update } = createNsState({ store, name, lock: spec.lock, defaults: () => ({}) });
    const ns = "a".repeat(64); // a namespace id: 64 hex characters
    await update(ns, () => {});
    assert.deepEqual(keys, [lockKey(spec.lock, ns)], name);
  }
});
