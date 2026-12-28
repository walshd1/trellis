/* js/core/tab-writer.js writer election, in Node with a stubbed Web Locks API whose answers come after a later task (as in
 * some engines). The page-level behaviour (two real tabs, notices) is in test/tab-writer.smoke.js.
 *   TWU-01 a free lock answered late: the tab counts as the writer while it waits for the answer, then is the writer
 *   TWU-02 a held lock: the tab waits (not the writer), and becomes the writer when the holder lets go
 *   TWU-03 without Web Locks every tab is the writer (fallback)
 * Run: node app/test/tab-writer.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "core", "tab-writer.js"), "utf8");
const later = (ms = 20) => new Promise(r => setTimeout(r, ms));
let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

/** A lock manager for one lock name that answers each request after `delay` ms. held: the lock is taken by another tab. */
function fakeLocks(delay, held) {
  const st = { held, queue: [], release: null };
  const grant = cb => { st.held = true; return Promise.resolve(cb({ name: "trellis-writer" })); };
  return {
    st,
    free() { st.held = false; const next = st.queue.shift(); if (next) next(); },
    request(name, opts, cb) {
      if (typeof opts === "function") { cb = opts; opts = {}; }
      return new Promise(res => setTimeout(() => {
        if (!st.held) { res(grant(cb)); return; }
        if (opts.ifAvailable) { res(cb(null)); return; }
        st.queue.push(() => res(grant(cb)));
      }, delay));
    },
  };
}
function load(locks) {
  const box = { globalThis: null, navigator: locks ? { locks } : {}, setTimeout, Promise, console, Sandbox: { active: false }, TrellisStorage: { idbReq() {} }, Store: { on() {}, PRIO: { OBSERVE: 0 } }, TrellisInbound: null };
  box.globalThis = box; vm.createContext(box); vm.runInContext(SRC, box);
  return box.TrellisTabs;
}

ok("TWU-01 a free lock answered late: writer while waiting for the answer, then writer", async () => {
  const L = fakeLocks(30, false); const T = load(L);
  await later(5); assert.equal(T.state(), "pending"); assert.equal(T.writer(), true, "a trigger before the answer is not lost");
  await later(60); assert.equal(T.state(), "writer"); assert.equal(T.writer(), true);
});
ok("TWU-02 a held lock: waiting (not the writer), then the writer when the holder lets go", async () => {
  const L = fakeLocks(10, true); const T = load(L);
  await later(40); assert.equal(T.state(), "waiting"); assert.equal(T.writer(), false);
  L.free(); await later(40); assert.equal(T.state(), "writer"); assert.equal(T.writer(), true);
});
ok("TWU-03 without Web Locks every tab is the writer", async () => {
  const T = load(null); assert.equal(T.state(), "fallback"); assert.equal(T.writer(), true);
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`tab-writer.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
