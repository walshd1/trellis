/* lib/crdt-fields.js: nested arrays merged per item (CRDT step 2; CONTRACT.md "Nested arrays and block text").
   Each device is the real code: its own js/store.js (records committed at load), js/crdt.js stamper, lib/sync-merge.js
   buildSnapshotFrom / mergeSnapshots / planApply and Store.applyRemote.
   Run: node app/test/crdt-fields.test.js */
"use strict";
const assert = require("node:assert");
const SM = require("../lib/sync-merge.js");
const CF = require("../lib/crdt-fields.js");
const C = require("../js/crdt.js");
const H = require("../lib/hlc.js");
const OLD = require("./fixtures/sync-merge-pre-crdt.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const T0 = Date.UTC(2026, 10, 18, 12, 0, 0);
const clone = o => JSON.parse(JSON.stringify(o));
const realNow = Date.now;
let W = T0;
const empty = () => ({ format: "trellis-sync", version: 1, deviceId: "srv", savedAt: 0, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
let srv = empty();

/** A device: Store + stamper (+ old: no stamper, the pre-CRDT merge). */
function device(name, opts = {}) {
  delete require.cache[require.resolve("../js/store.js")]; const Store = require("../js/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); ["tasks", "projects", "pages"].forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  const D = { name, Store, S, m, lib: opts.old ? OLD : SM, old: !!opts.old };
  if (!opts.old) { D.crdt = C.create({ store: Store, meta, now: () => W, backend: () => null }); D.crdt.install(); }
  const run = fn => { Date.now = () => W; try { return fn(); } finally { Date.now = realNow; } };
  const state = () => ({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings });
  D.edit = (coll, id, fn) => run(() => { W += 1000; const r = Store.get(coll, id) || { id, createdAt: W }; fn(r); Store.put(coll, r); return r; });
  D.get = (coll, id) => Store.get(coll, id);
  D.sync = () => run(() => {
    W += 1000; const b = D.lib.buildSnapshotFrom(state(), m, W); Object.assign(m, b.meta);
    const merged = SM.mergeSnapshots(clone(srv), clone(b.snapshot), { now: W }).snapshot; srv = clone(merged);
    const plan = D.lib.planApply(state(), merged, { base: b.snapshot }); const ops = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    Store.applyRemote(ops); Object.assign(m, D.lib.trackAfterApply(m, merged));
  });
  return D;
}
const reset = () => { srv = empty(); W = T0; };
const texts = a => (a || []).map(s => (typeof s === "string" ? s : s.text + (s.done ? "+" : "")));

ok("CF-01 two devices tick different checklist steps of one task offline: both ticks survive (and the server has them)", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.title = "Pack"; t.steps = [{ id: "s1", text: "passport", done: false }, { id: "s2", text: "charger", done: false }, { id: "s3", text: "socks", done: false }]; });
  A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.steps[0].done = true; });
  B.edit("tasks", "t", t => { t.steps[2].done = true; });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(texts(D.get("tasks", "t").steps), ["passport+", "charger", "socks+"], D.name);
  assert.deepStrictEqual(texts(srv.tasks.t.steps), ["passport+", "charger", "socks+"], "server");
  assert.strictEqual(JSON.stringify(A.get("tasks", "t")), JSON.stringify(B.get("tasks", "t")), "identical records");
  const clk = A.get("tasks", "t")._clk; assert.ok(H.valid(clk["steps.s1"]) && H.valid(clk["steps.s3"]) && clk["steps$"] === CF.digest(A.get("tasks", "t").steps), "item clocks and digest");
});

ok("CF-02 concurrent add and delete: an edit (or add) the remover never saw wins; a delete of the version it saw wins", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.steps = [{ id: "s1", text: "one" }, { id: "s2", text: "two" }, { id: "s3", text: "three" }]; });
  A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.steps = t.steps.filter(s => s.id !== "s1" && s.id !== "s2"); }); // removes s1 and s2
  B.edit("tasks", "t", t => { t.steps[0].text = "one (edited)"; t.steps.push({ id: "s4", text: "four" }); }); // edits s1, adds s4
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(texts(D.get("tasks", "t").steps), ["one (edited)", "three", "four"], D.name + ": s1 survives with B's edit, s2 goes, s4 stays");
  const c = A.get("tasks", "t")._clk; assert.ok(/^~/.test(c["steps.s2"]), "s2 leaves a tombstone"); assert.ok(H.valid(c["steps.s1"]), "s1 is live");
  // deleting the edited version afterwards (it was seen) removes it everywhere
  B.edit("tasks", "t", t => { t.steps = t.steps.filter(s => s.id !== "s1"); });
  B.sync(); A.sync();
  assert.deepStrictEqual(texts(A.get("tasks", "t").steps), ["three", "four"]);
});

ok("CF-03 tags are an add-wins set: concurrent adds both stay, a concurrent re-add of a removed tag wins", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.tags = ["home", "errand"]; }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.tags = t.tags.filter(x => x !== "errand").concat("urgent"); });
  B.edit("tasks", "t", t => { t.tags = t.tags.concat("weekend"); });
  A.sync(); B.sync(); A.sync();
  assert.deepStrictEqual(A.get("tasks", "t").tags.slice().sort(), ["home", "urgent", "weekend"]);
  assert.deepStrictEqual(A.get("tasks", "t").tags, B.get("tasks", "t").tags);
  // B removes "home" and re-adds it in a later save, while A removes "home": the re-add is concurrent with A's removal
  A.edit("tasks", "t", t => { t.tags = t.tags.filter(x => x !== "home"); });
  B.edit("tasks", "t", t => { t.tags = t.tags.filter(x => x !== "home"); });
  B.edit("tasks", "t", t => { t.tags = t.tags.concat("home"); });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.ok(D.get("tasks", "t").tags.includes("home"), D.name + ": the re-add wins");
  // the same tag added on both devices is one item
  A.edit("tasks", "t", t => { t.tags.push("same"); }); B.edit("tasks", "t", t => { t.tags.push("same"); });
  A.sync(); B.sync(); A.sync();
  assert.strictEqual(A.get("tasks", "t").tags.filter(x => x === "same").length, 1);
});

ok("CF-04 order: a reorder on one device and an add on the other both survive; concurrent reorders: the later one wins", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.steps = ["a", "b", "c", "d"].map(x => ({ id: x, text: x })); }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.steps = [t.steps[3], t.steps[0], t.steps[1], t.steps[2]]; }); // d a b c
  B.edit("tasks", "t", t => { t.steps.splice(2, 0, { id: "x", text: "x" }); }); // a b x c d
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(texts(D.get("tasks", "t").steps), ["d", "a", "b", "x", "c"], D.name);
  A.edit("tasks", "t", t => { t.steps.reverse(); });
  B.edit("tasks", "t", t => { t.steps.push(t.steps.shift()); });
  A.sync(); B.sync(); A.sync();
  assert.deepStrictEqual(texts(A.get("tasks", "t").steps), texts(B.get("tasks", "t").steps));
  assert.deepStrictEqual(texts(A.get("tasks", "t").steps), ["a", "b", "x", "c", "d"], "B's reorder (the later HLC) wins");
});

ok("CF-05 ids: legacy id-less items get the same deterministic id on every device; new id-less items get random ids", () => {
  reset(); const A = device("A"), B = device("B");
  // a legacy task (no clocks, links without ids) on both devices
  const legacy = { id: "t", title: "L", links: [{ title: "a", url: "https://a" }, { title: "b", url: "https://b" }, { title: "a", url: "https://a" }], updatedAt: T0 };
  for (const D of [A, B]) D.Store.withOrigin("load", () => D.Store.replaceAll({ tasks: { t: clone(legacy) } }));
  A.edit("tasks", "t", t => { t.links.splice(1, 1); }); // removes b
  B.edit("tasks", "t", t => { t.links.push({ title: "c", url: "https://c" }); });
  const ia = A.get("tasks", "t").links.map(l => l.id), ib = B.get("tasks", "t").links.map(l => l.id);
  assert.strictEqual(ia[0], ib[0]); assert.strictEqual(ia[1], ib[2], "the second 'a' has the same id on both"); assert.notStrictEqual(ia[0], ia[1], "two equal legacy items get distinct ids");
  assert.ok(/^h[0-9a-z]+-\d+$/.test(ia[0]), "legacy ids are 'h' + hash + occurrence: " + ia[0]);
  assert.ok(/^[a-z][0-9a-z]{15}$/.test(ib[3]), "a new id-less item gets a js/ids.js id: " + ib[3]);
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(D.get("tasks", "t").links.map(l => l.title), ["a", "a", "c"], D.name + ": b removed by A, c added by B");
});

ok("CF-06 stale clocks (an older client edited the copy): exactly the whole-record rule, as before", () => {
  const NOW = T0 + 1e6; const h = (ms, node) => H.encode(ms, 0, node);
  const base = { id: "t", steps: [{ id: "a", text: "a" }, { id: "b", text: "b" }], updatedAt: NOW - 9000 };
  const x = clone(base); x.steps[0].done = true; x.updatedAt = NOW - 5000; x._clk = { steps: h(NOW - 5000, "x"), "steps.a": h(NOW - 5000, "x"), "steps$": CF.digest(x.steps), "@": NOW - 5000 };
  const y = clone(base); y.steps[1].done = true; y.updatedAt = NOW - 3000; y._clk = { steps: h(NOW - 3000, "y"), "steps.b": h(NOW - 3000, "y"), "steps$": CF.digest(y.steps), "@": NOW - 4000 }; // stale: "@" ≠ updatedAt
  assert.strictEqual(SM.pickRecord(x, y, "tasks"), SM.pick(x, y), "stale copy: pick()");
  y._clk["@"] = y.updatedAt; // current
  const m = SM.pickRecord(x, y, "tasks"); assert.deepStrictEqual(m.steps.map(s => !!s.done), [true, true], "current: per item");
  // a copy whose digest does not describe its value (changed without stamping) merges the field as one value (step 1)
  const z = clone(y); z.steps.push({ id: "c", text: "c" });
  const mz = SM.pickRecord(x, z, "tasks"); assert.deepStrictEqual(mz.steps, z.steps, "undescribed: the field clock decides, whole value");
  assert.strictEqual(mz._clk["steps$"], z._clk["steps$"], "its entries follow the value they came with");
});

ok("CF-07 task activity: both devices' entries are kept (union, by time, capped)", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.activity = [{ at: 1, field: "created" }]; }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.activity = t.activity.concat({ at: 5, field: "title" }); t.title = "A"; });
  B.edit("tasks", "t", t => { t.activity = t.activity.concat({ at: 3, field: "due" }); t.due = "2026-12-01"; });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(D.get("tasks", "t").activity.map(a => a.field), ["created", "due", "title"], D.name);
  const big = Array.from({ length: 300 }, (_, i) => ({ at: i, field: "f" + i }));
  const r = CF.mergeField("tasks", "activity", { activity: big.slice(0, 250) }, { activity: big.slice(100) }, new Map(), new Map(), () => "x");
  assert.strictEqual(r.value.length, CF.LOG_CAP); assert.strictEqual(r.value[r.value.length - 1].field, "f299");
});

ok("CF-08 tombstones: older than the TTL go at the next stamp; at most MAX_TOMBS per field (newest)", () => {
  reset(); const A = device("A");
  A.edit("tasks", "t", t => { t.steps = Array.from({ length: CF.MAX_TOMBS + 20 }, (_, i) => ({ id: "s" + i, text: "s" + i })); });
  A.edit("tasks", "t", t => { t.steps = t.steps.slice(0, 10); });
  let c = A.get("tasks", "t")._clk; let tombs = Object.keys(c).filter(k => /^steps\./.test(k) && c[k][0] === "~");
  assert.strictEqual(tombs.length, CF.MAX_TOMBS, "capped");
  A.edit("tasks", "t", t => { t.steps = t.steps.slice(0, 9); }); // one more removal: still capped, the new one kept
  c = A.get("tasks", "t")._clk; assert.ok(/^~/.test(c["steps.s9"]));
  W += CF.TOMB_TTL + 864e5;
  A.edit("tasks", "t", t => { t.steps = t.steps.slice(0, 8); });
  c = A.get("tasks", "t")._clk; tombs = Object.keys(c).filter(k => /^steps\./.test(k) && c[k][0] === "~");
  assert.deepStrictEqual(tombs, ["steps.s8"], "expired tombstones are collected lazily, at the next stamp");
});

ok("CF-09 merge laws on random item states: symmetric, idempotent, absorbing", () => {
  let seed = 7; const R = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const NOW = T0 + 1e6; let pairs = 0;
  for (let i = 0; i < 300; i++) {
    const mk = node => {
      const steps = []; const clk = { "@": NOW - 1000 + Math.floor(R() * 10) };
      ["a", "b", "c", "d", "e"].forEach((id, j) => {
        const r = R(); const h = H.encode(NOW - 5000 + Math.floor(R() * 4), Math.floor(R() * 3), node);
        if (r < 0.6) { steps.push({ id, text: id + Math.floor(R() * 2) }); if (R() < 0.8) clk["steps." + id] = h; }
        else if (r < 0.85) clk["steps." + id] = "~" + h + (R() < 0.7 ? "~" + H.encode(NOW - 6000 + j, 0, "z") : "");
      });
      if (R() < 0.5) steps.reverse(); if (R() < 0.5) clk["steps^"] = H.encode(NOW - 5000 + Math.floor(R() * 4), 0, node);
      clk["steps$"] = CF.digest(steps); clk.steps = H.encode(NOW - 4000, 0, node);
      return { id: "t", steps, updatedAt: clk["@"], _clk: clk };
    };
    const x = mk("x"), y = mk("y"); pairs++;
    const s = r => JSON.stringify(r);
    const m1 = SM.pickRecord(x, y, "tasks"), m2 = SM.pickRecord(y, x, "tasks");
    assert.strictEqual(s(m1), s(m2), "symmetric");
    assert.strictEqual(s(SM.pickRecord(m1, x, "tasks")), s(m1), "absorbs x"); assert.strictEqual(s(SM.pickRecord(m1, y, "tasks")), s(m1), "absorbs y");
    assert.strictEqual(s(SM.pickRecord(m1, m1, "tasks")), s(m1), "idempotent");
    assert.strictEqual(m1._clk["steps$"], CF.digest(m1.steps), "the result's digest describes it");
  }
  assert.ok(pairs >= 300);
});

console.log(`crdt-fields.test.js: ${n} checks passed`);
