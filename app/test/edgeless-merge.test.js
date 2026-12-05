/* Whiteboard elements merge one by one (docs/P2P-MULTIUSER-PLAN.md step S9, the per-element merge check; CONTRACT.md
   "Edgeless whiteboards"): page.edgeless is an "id" array of lib/crdt-fields.js, so concurrent edits of different
   elements by different devices all survive, and every device converges on the same board whatever order the copies
   meet in. Each device is the real code: its own js/core/store.js, js/sync/crdt.js stamper, lib/sync-merge.js buildSnapshotFrom /
   mergeSnapshots / planApply and Store.applyRemote (the same harness as app/test/crdt-fields.test.js).
   EM-01 property: 3 devices, 60 seeds × 3 rounds of random concurrent edits (move, resize, restyle, retext, add, delete),
         copies exchanged through a server in random order with repeats: every device and the server hold the identical
         board; an element changed by one device holds that change; an element changed by several holds the newest
         change; a removal loses to a concurrent change it never saw; untouched elements stay as they were.
   EM-02 the same property with the copies exchanged device to device (no server: the order of P2P sync), 40 seeds.
   EM-03 one element changed on two devices at once: the newer change wins as a whole element on every device (there is
         no merge per key inside an element; see CONTRACT.md), and the two copies agree.
   Run: node app/test/edgeless-merge.test.js */
"use strict";
const assert = require("node:assert");
const SM = require("../lib/sync-merge.js");
const C = require("../js/sync/crdt.js");
const M = require("../lib/edgeless-model.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const T0 = Date.UTC(2026, 10, 22, 12, 0, 0);
const clone = o => JSON.parse(JSON.stringify(o));
const realNow = Date.now;
let W = T0;
const empty = () => ({ format: "trellis-sync", version: 1, deviceId: "srv", savedAt: 0, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
let srv = empty();

function device(name) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); ["tasks", "projects", "pages"].forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  const D = { name, Store };
  const crdt = C.create({ store: Store, meta, now: () => W, backend: () => null }); crdt.install();
  const run = fn => { Date.now = () => W; try { return fn(); } finally { Date.now = realNow; } };
  const state = () => ({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings });
  D.edit = (id, fn) => run(() => { W += 1000; const r = Store.get("pages", id) || { id, createdAt: W }; fn(r); Store.put("pages", r); return W; });
  D.board = id => (Store.get("pages", id) || {}).edgeless || [];
  D.snapshot = () => run(() => { W += 1000; const b = SM.buildSnapshotFrom(state(), m, W); Object.assign(m, b.meta); return b.snapshot; });
  /** Merge another copy (the server's or a device's snapshot) into this device; returns the merged snapshot. */
  D.take = (other, mine) => run(() => {
    W += 1000; const local = mine || D.snapshot();
    const merged = SM.mergeSnapshots(clone(other), clone(local), { now: W }).snapshot;
    const plan = SM.planApply(state(), merged, { base: local }); const ops = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    Store.applyRemote(ops); Object.assign(m, SM.trackAfterApply(m, merged));
    return merged;
  });
  D.sync = () => { srv = clone(D.take(srv)); };
  return D;
}
/** A small seeded generator (mulberry32). */
const rng = seed => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const el = (id, i) => ({ id, type: i % 3 === 0 ? "sticky" : "shape", kind: i % 3 === 0 ? undefined : "rect", x: i * 40, y: i * 25, w: 120, h: 80, z: "a" + String(i).padStart(3, "0"), text: "n" + i, style: { fill: "white" } });
const tidy = e => JSON.parse(JSON.stringify(e)); // undefined keys gone (as stored)
const byId = list => new Map(list.map(e => [e.id, e]));

/** Random edits on every device, then an exchange; checks the outcome against what each device did. */
function property(seeds, rounds, exchange, label) {
  let edits = 0, sameEl = 0, revived = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const R = rng(seed * 7919); srv = empty(); W = T0;
    const devs = ["A", "B", "C"].map(device); const [A] = devs;
    A.edit("pg", p => { p.title = "Board"; p.mode = "edgeless"; p.edgeless = Array.from({ length: 12 }, (_, i) => tidy(el("e" + i, i))); });
    exchange(devs, R, true);
    let fresh = 100;
    for (let round = 0; round < rounds; round++) {
      const base = byId(A.board("pg"));
      const did = new Map(); // element id -> [{dev, at, val | null (removed)}]
      const note = (id, dev, at, val) => { if (!did.has(id)) did.set(id, []); did.get(id).push({ dev, at, val: val && tidy(val) }); };
      for (const D of devs) {
        const k = 1 + Math.floor(R() * 3);
        for (let i = 0; i < k; i++) {
          const list = D.board("pg");
          const r = R();
          if (r < 0.12) { // add
            const id = "n" + fresh++; const e = tidy(el(id, fresh)); const at = D.edit("pg", p => { p.edgeless = p.edgeless.concat([e]); }); note(id, D.name, at, e); continue;
          }
          const pick = list[Math.floor(R() * list.length)]; if (!pick) continue;
          const gone = (did.get(pick.id) || []).some(x => x.dev === D.name && !x.val); if (gone) continue;
          if (r < 0.2 && !(did.get(pick.id) || []).some(x => x.dev === D.name)) { // remove (only what this device did not touch this round)
            const at = D.edit("pg", p => { p.edgeless = p.edgeless.filter(e => e.id !== pick.id); }); note(pick.id, D.name, at, null); continue;
          }
          let after = null, before = "";
          const at = D.edit("pg", p => { const e = p.edgeless.find(x => x.id === pick.id); if (!e) return; before = JSON.stringify(e);
            if (r < 0.45) { e.x = Math.round(R() * 2000); e.y = Math.round(R() * 1500); }
            else if (r < 0.6) { e.w = 20 + Math.round(R() * 300); e.h = 20 + Math.round(R() * 200); }
            else if (r < 0.8) { e.style = Object.assign({}, e.style, { fill: ["red", "blue", "green", "yellow"][Math.floor(R() * 4)] }); }
            else e.text = "t" + Math.floor(R() * 1e6);
            after = clone(e); });
          if (after && JSON.stringify(after) !== before) note(pick.id, D.name, at, after); // (a change to the same value is no change)
        }
      }
      exchange(devs, R, false);
      // every copy identical, and as valid as before
      const want = JSON.stringify(A.board("pg"));
      for (const D of devs) assert.strictEqual(JSON.stringify(D.board("pg")), want, `${label} seed ${seed} round ${round}: ${D.name} differs from A`);
      if (srv.pages.pg) assert.strictEqual(JSON.stringify(srv.pages.pg.edgeless), want, `${label} seed ${seed} round ${round}: the server differs`);
      assert.strictEqual(M.validateBoard(A.board("pg")), null, "a valid board");
      const out = byId(A.board("pg"));
      for (const [id, e] of base) if (!did.has(id)) assert.deepStrictEqual(out.get(id), e, `${label} seed ${seed}: untouched ${id} unchanged`);
      for (const [id, acts] of did) {
        edits += acts.length;
        const changes = acts.filter(x => x.val); const devsOn = new Set(acts.map(x => x.dev));
        if (devsOn.size > 1) sameEl++;
        if (!changes.length) { assert.ok(!out.has(id), `${label} seed ${seed}: ${id} removed`); continue; }
        const newest = changes.reduce((a, b) => (b.at > a.at ? b : a));
        // a removal loses to a concurrent change (by another device) it never saw
        if (acts.some(x => !x.val)) revived++;
        assert.deepStrictEqual(out.get(id), newest.val, `${label} seed ${seed} round ${round}: ${id} holds the newest change (${newest.dev})`);
      }
    }
  }
  return { edits, sameEl, revived };
}
/** Through a server: every device syncs in a random order, twice over, with a repeat thrown in; then once more in order. */
const viaServer = (devs, R) => {
  const order = []; for (let k = 0; k < 2; k++) devs.slice().sort(() => R() - 0.5).forEach(D => order.push(D));
  order.splice(Math.floor(R() * order.length), 0, order[Math.floor(R() * order.length)]);
  order.forEach(D => D.sync()); devs.forEach(D => D.sync()); devs.forEach(D => D.sync());
};
/** Device to device: random pairs take each other's copy (both directions, in a random order), until each has met each. */
const meshed = (devs, R) => {
  const pairs = []; for (let i = 0; i < devs.length; i++) for (let j = 0; j < devs.length; j++) if (i !== j) pairs.push([devs[i], devs[j]]);
  for (let k = 0; k < 3; k++) pairs.slice().sort(() => R() - 0.5).forEach(([a, b]) => a.take(b.snapshot()));
};

ok("EM-01 property, through a server: concurrent edits of different elements all survive, the newest change of one element wins, a removal loses to an unseen change, every copy is identical", () => {
  const r = property(60, 3, viaServer, "server");
  console.log(`    ${r.edits} element edits; ${r.sameEl} elements changed on two or more devices at once; ${r.revived} removals that met a concurrent change`);
  assert.ok(r.sameEl > 20 && r.revived > 5, "the seeds reach the interesting cases");
});

ok("EM-02 property, device to device (P2P order, no server): the same outcome on every device", () => {
  const r = property(40, 3, (devs, R) => { srv = empty(); meshed(devs, R); }, "mesh");
  console.log(`    ${r.edits} element edits; ${r.sameEl} elements changed on two or more devices at once`);
});

ok("EM-03 one element changed on two devices at once: the newer change wins as a whole element, everywhere (no merge per key inside an element)", () => {
  srv = empty(); W = T0; const A = device("A"), B = device("B");
  A.edit("pg", p => { p.mode = "edgeless"; p.edgeless = [tidy(el("e1", 1)), tidy(el("e2", 2))]; });
  A.sync(); B.sync();
  A.edit("pg", p => { p.edgeless[0].x = 999; p.edgeless[1].text = "A's text"; });
  B.edit("pg", p => { p.edgeless[0].style = { fill: "red" }; });
  A.sync(); B.sync(); A.sync();
  const a = byId(A.board("pg")), b = byId(B.board("pg"));
  assert.strictEqual(JSON.stringify(A.board("pg")), JSON.stringify(B.board("pg")), "the two copies agree");
  assert.strictEqual(a.get("e1").style.fill, "red", "B changed e1 later: its version of e1 wins");
  assert.strictEqual(a.get("e1").x, 40, "with B's x (the element is one item: A's concurrent move of it is not kept)");
  assert.strictEqual(b.get("e2").text, "A's text", "A's change of another element survives");
});

console.log(`${n} tests passed`);
