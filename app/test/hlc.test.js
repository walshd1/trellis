/* app/lib/hlc.js: the hybrid logical clock behind per-field clocks (CONTRACT.md "Per-field clocks").
   Run: node app/test/hlc.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const H = require("../lib/hlc.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const T0 = Date.UTC(2026, 10, 18, 12, 0, 0);

ok("HLC-01 encoding: fixed widths, decodes back, sorts in time order", () => {
  const h = H.encode(T0, 5, "abc");
  assert.strictEqual(h.length, 9 + 4 + 3);
  assert.deepStrictEqual(H.decode(h), { ms: T0, counter: 5, node: "abc" });
  assert.ok(H.valid(h));
  const list = [H.encode(T0 + 1, 0, "a"), H.encode(T0, 2, "a"), H.encode(T0, 0, "zz"), H.encode(T0, 0, "b"), H.encode(9, 0, "a"), H.encode(T0 + 36 ** 3, 0, "a")];
  const byTime = list.slice().sort((x, y) => { const a = H.decode(x), b = H.decode(y); return a.ms - b.ms || a.counter - b.counter || (a.node < b.node ? -1 : 1); });
  assert.deepStrictEqual(list.slice().sort(), byTime, "string order = (time, counter, node) order");
  assert.strictEqual(H.compare(list[0], list[1]), 1); assert.strictEqual(H.compare(list[1], list[1]), 0); assert.strictEqual(H.compare("", list[1]), -1);
  assert.strictEqual(H.max(list[0], list[1]), list[0]); assert.strictEqual(H.max("", list[1]), list[1]);
  assert.throws(() => H.encode(T0, 0, "Bad-Node"), /node/);
});

ok("HLC-02 validation rejects anything else (type, length, characters)", () => {
  for (const bad of [null, 5, {}, "", "short", H.encode(T0, 0, "a").toUpperCase(), H.encode(T0, 0, "a") + "-", H.encode(T0, 0, "a".repeat(16)) + "x", "0".repeat(13)]) assert.ok(!H.valid(bad), String(bad));
  assert.strictEqual(H.decode("nope"), null);
  assert.ok(H.valid(H.encode(T0, 0, "a".repeat(16))));
});

ok("HLC-03 tick is strictly monotonic: same millisecond, clock going back, counter overflow", () => {
  let wall = T0; const c = H.create({ node: "n1", now: () => wall });
  const a = c.tick(), b = c.tick(); assert.ok(b > a); assert.deepStrictEqual(H.decode(b), { ms: T0, counter: 1, node: "n1" });
  wall = T0 - 60000; const d = c.tick(); assert.ok(d > b, "wall clock went back: the counter goes on"); assert.strictEqual(H.decode(d).ms, T0);
  wall = T0 + 10; const e = c.tick(); assert.deepStrictEqual(H.decode(e), { ms: T0 + 10, counter: 0, node: "n1" });
  const f = H.create({ node: "n1", now: () => T0, last: H.encode(T0, 36 ** 4 - 1, "n1") });
  const g = f.tick(); assert.deepStrictEqual(H.decode(g), { ms: T0 + 1, counter: 0, node: "n1" }, "counter overflow moves to the next millisecond");
  assert.strictEqual(c.last(), e); assert.strictEqual(c.node, "n1");
});

ok("HLC-04 recv: a later tick follows a remote event; a remote time beyond the clampFuture limit is never adopted", () => {
  const c = H.create({ node: "aa", now: () => T0 });
  const remote = H.encode(T0 + 60000, 3, "bb"); // a device one minute ahead: within the limit
  assert.strictEqual(c.recv(remote), true);
  const t = c.tick(); assert.ok(t > remote); assert.deepStrictEqual(H.decode(t), { ms: T0 + 60000, counter: 4, node: "aa" });
  const far = H.encode(T0 + H.MAX_SKEW + 1, 0, "cc");
  assert.strictEqual(c.recv(far), false, "more than MAX_SKEW ahead: ignored");
  assert.ok(c.tick() < far);
  assert.strictEqual(c.recv("garbage"), false); assert.strictEqual(c.recv(undefined), false);
  assert.strictEqual(H.MAX_SKEW, require("../lib/sync-merge.js").SKEW_MS, "the same limit as clampFuture");
  // a stored last value from the far future is not resumed either
  const d = H.create({ node: "aa", now: () => T0, last: far }); assert.strictEqual(H.decode(d.tick()).ms, T0);
  const e = H.create({ node: "aa", now: () => T0, last: H.encode(T0 + 5, 7, "zz") }); assert.deepStrictEqual(H.decode(e.tick()), { ms: T0 + 5, counter: 8, node: "aa" }, "a stored last value is resumed");
});

ok("HLC-05 clamp: a time more than MAX_SKEW ahead becomes now (counter 0, same node); others unchanged", () => {
  const far = H.encode(T0 + 10 * 864e5, 9, "evil");
  assert.strictEqual(H.clamp(far, T0), H.encode(T0, 0, "evil"));
  const near = H.encode(T0 + 1000, 9, "ok"); assert.strictEqual(H.clamp(near, T0), near);
  assert.strictEqual(H.clamp("bad", T0), "bad");
});

ok("HLC-06 node ids: 10 characters [0-9a-z], random", () => {
  const a = H.newNode(), b = H.newNode(); assert.match(a, /^[0-9a-z]{10}$/); assert.notStrictEqual(a, b);
  assert.match(H.newNode(() => 0.5), /^[0-9a-z]{10}$/);
  const c = H.create({ node: "BAD node" }); assert.match(c.node, /^[0-9a-z]{10}$/, "a bad node id is replaced by a random one");
});

ok("HLC-07 a classic script in a page: defines only TrellisHLC", () => {
  const LIB = path.join(__dirname, "..", "lib", "hlc.js");
  const box = {}; vm.createContext(box);
  vm.runInContext(fs.readFileSync(LIB, "utf8") + "\n;this.__H = TrellisHLC;", box);
  assert.strictEqual(typeof box.__H.create, "function");
  assert.ok(!/\brequire\(/.test(fs.readFileSync(LIB, "utf8")), "the lib requires nothing");
  // lib/sync-merge.js checks and clamps clocks itself (it vendors nothing): it must agree with this lib
  const SM = require("../lib/sync-merge.js");
  for (const h of [H.encode(T0, 0, "a"), H.encode(T0, 1, "a".repeat(16)), "x", "", H.encode(T0, 0, "a") + "A", H.encode(T0, 0, "a".repeat(16)) + "b"]) assert.strictEqual(SM.validClock(h), H.valid(h), h);
  for (const h of [H.encode(T0 + 864e5, 3, "q"), H.encode(T0 + 1000, 3, "q")]) assert.strictEqual(SM.clampClock(h, T0), H.clamp(h, T0));
});

ok("HLC-08 deviceNode: made once and kept in device meta (hlcNode); a bad stored value is replaced", () => {
  const store = {}; const meta = { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => (store[k] = v) };
  const a = H.deviceNode(meta); assert.match(a, /^[0-9a-z]{10}$/); assert.strictEqual(store.hlcNode, a);
  assert.strictEqual(H.deviceNode(meta), a, "reused");
  store.hlcNode = "Not Valid!"; const b = H.deviceNode(meta); assert.notStrictEqual(b, "Not Valid!"); assert.strictEqual(store.hlcNode, b);
  assert.match(H.deviceNode(null), /^[0-9a-z]{10}$/, "no meta: a session-only id");
  assert.match(H.deviceNode({ get() { throw new Error("x"); }, set() { throw new Error("y"); } }), /^[0-9a-z]{10}$/);
});

console.log(`hlc.test.js: ${n} checks passed`);
