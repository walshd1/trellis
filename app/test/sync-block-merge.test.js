"use strict";
/* node test/sync-block-merge.test.js — wave-10 sync fixes in the pure sync core (js/sync/sync.js):
   W10D-02u  two devices editing different blocks of one page: the merged body never gains leading blank lines, over
             many syncs in both orders (FULL-APPFLOWY 162)
   W10D-05u  applying a sync result keeps a record created / edited while the sync was in flight (planApply opts.base),
             and a setting changed meanwhile (FULL-MINDWTR 223 note) */
const assert = require("node:assert");
const TS = require("../js/sync/sync.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);

test("W10D-02u page merge: editing the first block on one device and another block on the other adds no leading blank lines", () => {
  const b0 = "Alpha line\n\nBeta line\n\nGamma line";
  const blk0 = TS.stampPageBlocks("", b0, {}, 1000);
  const mk = (body, at) => ({ id: "p", title: "Plan", body, updatedAt: at, blk: TS.stampPageBlocks(b0, body, blk0, at) });
  // both orders and both "who saved last" cases
  for (const [ta, tb] of [[3000, 2000], [2000, 3000]]) {
    const A = mk(b0.replace("Alpha line", "Alpha line edited on A"), ta), B = mk(b0.replace("Gamma line", "Gamma line edited on B"), tb);
    for (const [x, y] of [[A, B], [B, A]]) {
      const m = TS.mergePageBodies(x, y);
      assert.strictEqual(m.body, "Alpha line edited on A\n\nBeta line\n\nGamma line edited on B", `merge ${ta}/${tb}: ${JSON.stringify(m.body)}`);
    }
  }
  // a block added at the very top on one side while the other edits further down
  const top = mk("New first\n\n" + b0, 4000), down = mk(b0.replace("Beta line", "Beta 2"), 3500);
  const m2 = TS.mergePageBodies(top, down).body;
  assert.ok(!/^\n/.test(m2) && /^New first\n\nAlpha line\n\nBeta 2\n\nGamma line$/.test(m2), JSON.stringify(m2));
});

test("W10D-02u page merge: 40 alternating two-device syncs through full snapshots never accumulate blank lines", () => {
  const T0 = Date.UTC(2026, 10, 15, 10, 0);
  const lines = ["One", "Two", "Three", "Four"];
  let server = { format: "trellis-sync", version: 1, deviceId: "srv", tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} };
  const dev = { A: { pages: {} }, B: { pages: {} } };
  const body0 = lines.join("\n\n");
  dev.A.pages.p = { id: "p", title: "Log", body: body0, createdAt: T0, updatedAt: T0, blk: TS.stampPageBlocks("", body0, {}, T0) };
  let t = T0;
  const sync = name => {
    const snap = Object.assign({}, server, { deviceId: name, pages: JSON.parse(JSON.stringify(dev[name].pages)) });
    server = TS.mergeSnapshots(server, snap, { now: t }).snapshot;
    dev[name].pages = JSON.parse(JSON.stringify(server.pages));
  };
  sync("A"); sync("B");
  for (let i = 0; i < 40; i++) {
    t += 60000;
    // A edits the FIRST block, B edits the LAST one, both before syncing
    for (const [name, idx] of [["A", 0], ["B", 3]]) {
      const p = dev[name].pages.p; const parts = p.body.split("\n\n"); parts[idx] = parts[idx].replace(/( v\d+)?$/, " v" + i);
      const nb = parts.join("\n\n"); p.blk = TS.stampPageBlocks(p.body, nb, p.blk, t + (name === "A" ? 1 : 2)); p.body = nb; p.updatedAt = t + (name === "A" ? 1 : 2);
    }
    const order = i % 2 ? ["A", "B", "A"] : ["B", "A", "B"];
    order.forEach(sync);
    for (const name of ["A", "B"]) {
      const b = dev[name].pages.p.body;
      assert.ok(!/^\s/.test(b) && !/\n{3,}/.test(b) && !/\s$/.test(b), `round ${i} ${name}: ${JSON.stringify(b)}`);
    }
  }
  sync("A");
  assert.strictEqual(dev.A.pages.p.body, dev.B.pages.p.body, "both devices converge");
  assert.strictEqual(dev.A.pages.p.body, "One v39\n\nTwo\n\nThree\n\nFour v39");
});

test("W10D-05u planApply with base: a task created or edited while the sync was in flight survives the apply", () => {
  const T0 = Date.UTC(2026, 10, 15, 10, 0);
  const t = (id, title, at, extra) => Object.assign({ id, title, status: "inbox", createdAt: T0, updatedAt: at }, extra || {});
  const state = { tasks: { a: t("a", "Old", T0) }, projects: {}, pages: {}, settings: { contexts: ["home"] } };
  const base = TS.buildSnapshotFrom(state, { deviceId: "d1" }, T0 + 1000).snapshot; // what the sync uploaded
  // the server copy has a remote edit of a and a remote task r
  const merged = Object.assign({}, base, { tasks: { a: t("a", "Edited elsewhere", T0 + 500), r: t("r", "Remote", T0 + 600) } });
  // meanwhile, on this device: a new task, an edit to a newer than the remote one, and a changed setting
  state.tasks.n = t("n", "Created during sync", T0 + 1500);
  state.tasks.a = t("a", "Edited here meanwhile", T0 + 1600);
  state.settings = { contexts: ["home", "office"] };
  const old = TS.planApply(state, merged, {});
  assert.ok(old.delTasks.some(([id]) => id === "n"), "without base the new task would be deleted (the bug)");
  const plan = TS.planApply(state, merged, { base });
  assert.ok(!plan.delTasks.some(([id]) => id === "n"), "new task kept");
  assert.ok(!plan.putTasks.some(x => x.id === "a"), "local edit newer than the remote one is not overwritten");
  assert.ok(plan.putTasks.some(x => x.id === "r"), "remote task still arrives");
  assert.strictEqual(plan.settings.contexts, undefined, "a setting changed during the sync is not put back");
  // an edit made here meanwhile that is OLDER than the remote one loses as in a normal merge
  state.tasks.a = t("a", "Older local edit", T0 + 400);
  const p2 = TS.planApply(state, merged, { base });
  assert.strictEqual((p2.putTasks.find(x => x.id === "a") || {}).title, "Edited elsewhere");
  // a record deleted elsewhere (tombstone newer than the local copy) is still removed even though base lacks it
  const m3 = Object.assign({}, merged, { tombstones: { n: T0 + 900000 } });
  const p3 = TS.planApply(state, m3, { base });
  assert.ok(p3.delTasks.some(([id]) => id === "n"), "tombstoned record removed");
  // unchanged local records still follow the merged result exactly as before
  const p4 = TS.planApply({ tasks: { a: base.tasks.a }, projects: {}, pages: {}, settings: { contexts: ["home"] } }, merged, { base });
  assert.deepStrictEqual(p4.putTasks.map(x => x.id).sort(), ["a", "r"]);
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok   " + name); }
    catch (e) { failed++; console.log("  FAIL " + name + "\n       " + (e && e.stack ? e.stack.split("\n").slice(0, 3).join("\n       ") : e)); }
  }
  console.log(`\nsync-block-merge.test.js: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
