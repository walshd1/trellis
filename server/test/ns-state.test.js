"use strict";
/**
 * The integration state file helper (src/ns-state.js; clean code audit EXT-04 step 1, finding A1): a missing file gives
 * the defaults, a damaged or unopenable file stops the load and every update instead of being replaced by defaults,
 * sealed fields are sealed on disk and opened on load, prototype keys are dropped, and updates of one library run one
 * at a time. The six modules that use it are covered by their own suites (qa-nextcloud, qb-workspace, qc-omniproject,
 * qd-notify, wave10-int and the chat notice tests). Ids: NSS-01 to NSS-05.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Store } = require("../src/store");
const { createSealer } = require("../src/sealed-secrets");
const { createNsState } = require("../src/ns-state");

const NS = "a".repeat(64);
function setup(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nss-"));
  const store = new Store(dir);
  fs.mkdirSync(store.nsDir(NS), { recursive: true });
  const defaults = () => ({ on: false, inner: { a: 1 }, list: [] });
  const shape = c => { c.inner = Object.assign({ a: 1 }, c.inner); return c; };
  const st = createNsState(Object.assign({ store, name: "thing.json", lock: "govnotify", defaults, shape }, opts));
  return { dir, store, st, file: path.join(store.nsDir(NS), "thing.json"), done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("NSS-01 a missing file gives the defaults (with the nested defaults); an update writes the file", async () => {
  const s = setup();
  try {
    assert.deepStrictEqual(await s.st.load(NS), { on: false, inner: { a: 1 }, list: [] });
    assert.strictEqual(s.st.file(NS), s.file);
    const r = await s.st.update(NS, c => { c.on = true; c.inner = { b: 2 }; });
    assert.deepStrictEqual(r, { on: true, inner: { b: 2 }, list: [] }, "fn returned nothing: the new state");
    assert.strictEqual(await s.st.update(NS, () => 42), 42, "fn's own result");
    assert.deepStrictEqual(await s.st.load(NS), { on: true, inner: { a: 1, b: 2 }, list: [] }, "shape fills nested defaults on load");
  } finally { s.done(); }
});

test("NSS-02 a damaged file stops the load and the update, and the file is left as it was (never replaced by defaults)", async () => {
  const s = setup();
  try {
    for (const bad of ["{\"on\": true,", "not json", "{\"on\": true}\u0000garbage"]) {
      fs.writeFileSync(s.file, bad);
      await assert.rejects(s.st.load(NS), /JSON|Unexpected|syntax/i, JSON.stringify(bad));
      await assert.rejects(s.st.update(NS, c => { c.on = false; }));
      assert.strictEqual(fs.readFileSync(s.file, "utf8"), bad, "the damaged file is kept for the operator");
    }
    // a file that is a folder (or any other read error) is not "missing" either
    fs.rmSync(s.file); fs.mkdirSync(s.file);
    await assert.rejects(s.st.load(NS), e => e.code === "EISDIR");
  } finally { s.done(); }
});

test("NSS-03 sealed fields are sealed on disk and opened on load; a lost key stops the load and the update", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nss-"));
  try {
    const store = new Store(dir); fs.mkdirSync(store.nsDir(NS), { recursive: true });
    const mk = () => createNsState({ store, name: "thing.json", lock: "govnotify", defaults: () => ({ secret: "", inner: {} }), sealed: ["secret", "inner.token"], sealer: createSealer(dir) });
    const st = mk();
    await st.update(NS, c => { c.secret = "hunter2-app-password"; c.inner.token = "tok-123456"; });
    const disk = fs.readFileSync(st.file(NS), "utf8");
    assert.ok(!disk.includes("hunter2") && !disk.includes("tok-123456"), "no plain secret on disk");
    assert.deepStrictEqual(await st.load(NS), { secret: "hunter2-app-password", inner: { token: "tok-123456" } });
    // the key file is replaced: the sealed values cannot be opened, so nothing is read or written
    const keyFile = fs.readdirSync(dir).find(f => /key/i.test(f)); assert.ok(keyFile, "a key file exists");
    fs.rmSync(path.join(dir, keyFile));
    const st2 = mk();
    await assert.rejects(st2.load(NS), e => e.code === "sealed_unreadable");
    await assert.rejects(st2.update(NS, c => { c.secret = ""; }), e => e.code === "sealed_unreadable");
    assert.strictEqual(fs.readFileSync(st.file(NS), "utf8"), disk, "the sealed file is untouched");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("NSS-04 the parser drops prototype keys and keeps the depth limit", async () => {
  const s = setup({ maxDepth: 4 });
  try {
    fs.writeFileSync(s.file, JSON.stringify({ on: true, __proto__x: 1 }).replace("__proto__x", "__proto__"));
    const c = await s.st.load(NS);
    assert.strictEqual(c.on, true); assert.strictEqual(Object.getPrototypeOf(c), Object.prototype); assert.ok(!Object.hasOwn(c, "__proto__"));
    fs.writeFileSync(s.file, JSON.stringify({ list: [[[[[1]]]]] }));
    await assert.rejects(s.st.load(NS), e => e.code === "depth");
  } finally { s.done(); }
});

test("NSS-05 updates of one library run one at a time; a bad name or sealed fields without a sealer stop at start", async () => {
  const s = setup();
  try {
    await Promise.all(Array.from({ length: 10 }, () => s.st.update(NS, async c => { const n = c.list.length; await new Promise(r => setTimeout(r, 2)); c.list[n] = n; })));
    assert.deepStrictEqual((await s.st.load(NS)).list, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.throws(() => createNsState({ store: s.store, name: "../x.json", lock: "dav", defaults: () => ({}) }), /named/);
    assert.throws(() => createNsState({ store: s.store, name: "x.json", lock: "dav", defaults: () => ({}), sealed: ["a"] }), /sealer/);
    assert.throws(() => createNsState({ store: s.store, name: "x.json", lock: "thing", defaults: () => ({}) }), /lock kind/); // SRV-18: an unknown lock name stops at start
  } finally { s.done(); }
});
