/* Failed writes are reported, not swallowed (js/core/core.js reportSaveError, Hooks "save:failed"): the Node-loadable
 * parts. The page parts (banner, flush on leaving, pages flush, workspace switch, automatic backups) are in
 * test/save-errors.smoke.js.
 *   SE-U01 storage.js: a failed device-meta write is reported (loud), a missing reporter (Node) is no error
 *   SE-U02 sync.js runFileSync: a duplicate own sync file that cannot be removed is reported quietly; the sync still works
 *   SE-U03 spaces-e2e.js e2eMaintain: failed key upkeep counts on the space (upkeepFails) on every failure in a row
 * Run: node app/test/save-errors.test.js */
"use strict";
const assert = require("node:assert/strict");

let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
const seen = [];
const report = (e, where, quiet) => seen.push([where, !!quiet, (e && (e.name || e.code)) || "error"]);

ok("SE-U01 storage.js: a failed device-meta write is reported", () => {
  const TS = require("../js/core/storage.js");
  let full = false;
  globalThis.localStorage = { getItem: () => null, setItem: () => { if (full) throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); }, removeItem: () => {} };
  try {
    TS.meta.set("seA", 1); // no reporter (as in Node): no throw
    full = true; TS.reportWrite = report; seen.length = 0; // core.js sets it on the page
    TS.meta.set("seB", 2);
    assert.deepEqual(seen, [["meta", false, "QuotaExceededError"]]);
  } finally { delete TS.reportWrite; delete globalThis.localStorage; }
});

ok("SE-U02 sync.js: a duplicate own sync file that cannot be removed is reported quietly", async () => {
  const S = require("../js/sync/sync.js");
  const t = S.MemoryTransport();
  const snap = id => JSON.stringify({ format: "trellis-sync", version: 1, deviceId: id, savedAt: 1, tasks: {}, projects: {}, settings: {}, tombstones: {} });
  await t.write(S.fileName("dev1"), snap("dev1")); await t.write(S.fileName("dev1"), snap("dev1")); // two own files
  t.remove = async () => { throw Object.assign(new Error("denied"), { code: "forbidden" }); };
  globalThis.reportSaveError = report; seen.length = 0;
  try {
    const local = S.buildSnapshotFrom({ tasks: {}, projects: {}, settings: {} }, { deviceId: "dev1" }, 1000).snapshot;
    const r = await S.runFileSync({ transport: t, local, deviceId: "dev1", now: 2000 });
    assert.ok(r && r.fileId, "the sync still wrote its file");
    assert.ok(seen.length >= 1 && seen.every(x => x[0] === "sync-file" && x[1] === true), JSON.stringify(seen));
  } finally { delete globalThis.reportSaveError; }
});

ok("SE-U03 spaces-e2e.js: failed key upkeep counts on the space", async () => {
  const E = require("../js/spaces/spaces-e2e.js");
  const spaces = { w1: { e2e: true, spaceId: "s1", memberId: "m1", node: "n1", genesis: "g1", status: "active", role: "admin" } };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const down = () => Promise.reject(Object.assign(new Error("down"), { status: 503, code: "offline" }));
  const X = { meta: () => ({ get: () => null, set: () => {}, patch: () => {} }), plain: o => !!o && typeof o === "object" && !Array.isArray(o), own, get: id => spaces[id], api: down, call: down,
    httpErr: (s, b) => Object.assign(new Error("http " + s), { status: s, body: b }), roleOf: () => "admin", rank: () => 3, RANK: { admin: 3, editor: 2 }, canEdit: () => true,
    patchSpace: (id, p) => Object.assign(spaces[id], p), stateOf: () => ({}), applySpace: () => {}, refresh: down, toastOnce: () => {}, SP: (k, fb) => fb, myName: () => "me", TS: null, T: {}, Store: { get: () => null },
    Identity: { get: down }, Sync: {}, Roster: {}, sync: down, reseal: () => {} };
  const A = E.app(X);
  const maintain = A.maintain;
  assert.equal(typeof maintain, "function");
  await assert.rejects(maintain("w1", { members: [] }));
  assert.equal(spaces.w1.upkeepFails, 1, "one failure counted");
  await assert.rejects(maintain("w1", { members: [] }));
  assert.equal(spaces.w1.upkeepFails, 2, "a second failure in a row: the members screen warns");
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`save-errors.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
