/* Unit tests for js/core/ids.js (collision-safe record ids; docs/REFACTOR-PLAN.md section 5). Run: node app/test/ids.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Ids = require("../js/core/ids.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("ID-01 new ids are 16 characters: a letter, then [0-9a-z]", () => {
  for (let i = 0; i < 2000; i++) {
    const id = Ids.newId();
    assert.strictEqual(id.length, 16, id); assert.ok(/^[a-z][0-9a-z]{15}$/.test(id), id);
    assert.ok(Ids.isNew(id) && Ids.isId(id));
  }
  assert.strictEqual(Ids.LEN, 16);
});

ok("ID-02 no collisions in 200,000 ids; every symbol is used at every position (no stuck characters)", () => {
  const seen = new Set(); const perPos = Array.from({ length: 16 }, () => new Set());
  for (let i = 0; i < 200000; i++) { const id = Ids.newId(); assert.ok(!seen.has(id), "collision " + id); seen.add(id); for (let j = 0; j < 16; j++) perPos[j].add(id[j]); }
  assert.strictEqual(perPos[0].size, 26); for (let j = 1; j < 16; j++) assert.strictEqual(perPos[j].size, 36, "position " + j);
});

ok("ID-03 unbiased: each symbol of a later position is drawn about equally often", () => {
  const N = 72000, c = {}; for (let i = 0; i < N; i++) { const ch = Ids.newId()[5]; c[ch] = (c[ch] || 0) + 1; }
  const exp = N / 36; for (const k of Object.keys(c)) assert.ok(Math.abs(c[k] - exp) < exp * 0.15, k + " " + c[k]);
});

ok("ID-04 random source is crypto.getRandomValues (not Math.random)", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "core", "ids.js"), "utf8");
  let calls = 0; const mathCalls = { n: 0 };
  const sandbox = { crypto: { getRandomValues: a => { calls++; for (let i = 0; i < a.length; i++) a[i] = (i * 7 + calls) & 255; return a; } }, Math: Object.assign(Object.create(Math), { random: () => { mathCalls.n++; return 0.5; } }) };
  sandbox.globalThis = sandbox; vm.createContext(sandbox); vm.runInContext(src + "\nthis.TrellisIds = TrellisIds;", sandbox);
  const id = sandbox.TrellisIds.newId(); assert.strictEqual(id.length, 16); assert.ok(calls > 0); assert.strictEqual(mathCalls.n, 0);
});

ok("ID-05 every existing id format stays valid", () => {
  const old = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); // the old core.js newId
  const server = Date.now().toString(36) + "0a1b2c3d";                          // server/src/trellis.js
  for (const id of [old, server, "pg" + old, "a", "t1", "5f2b3c4d5e6f7a8b9c0d1e2f", "8123456789", "todoist_123", "x.y-z", "Ünïcødé"]) assert.ok(Ids.isId(id), id);
  assert.ok(!Ids.isNew(old), "an old id is not the new shape, and that is fine");
  for (const bad of ["", null, undefined, 5, {}, "a\nb", "x".repeat(201)]) assert.ok(!Ids.isId(bad), String(bad));
});

ok("SEC-CU01 isId refuses ids holding quotes, angle brackets, ampersands, backticks, whitespace or control characters", () => {
  for (const bad of ['x"y', "x'y", "a<b", "a>b", "a&b", "a`b", "a b", "a\tb", "a\u0000b", "a\u0085b", "a\u00a0b", '"><img src=x onerror=alert(1)>']) assert.ok(!Ids.isId(bad), JSON.stringify(bad));
  for (const good of ["a:b", "x.y-z", "todoist_123", "pg/1", "a=b", "Ünïcødé"]) assert.ok(Ids.isId(good), good);
});

ok("ID-06 core.js newId comes from js/core/ids.js, which index.html loads before store.js and core.js", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const order = [...html.matchAll(/<script\b[^>]*\bsrc="js\/([^"]+)"/g)].map(m => m[1]);
  assert.ok(order.indexOf("core/ids.js") >= 0 && order.indexOf("core/ids.js") < order.indexOf("core/store.js") && order.indexOf("core/store.js") < order.indexOf("core/core.js"), order.slice(0, 15).join(","));
  const core = fs.readFileSync(path.join(__dirname, "..", "js", "core", "core.js"), "utf8");
  assert.ok(/const newId = \(\) => TrellisIds\.newId\(\)/.test(core));
  assert.ok(!/Date\.now\(\)\.toString\(36\) \+ Math\.random/.test(core), "the old generator is gone from core.js");
});

console.log(`ids.test.js: ${n} checks passed`);
