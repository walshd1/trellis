/* The op log of local change sets (CRDT step 1; js/crdt.js TrellisCrdt.oplog, js/storage.js putOps / delOps / readOps;
   CONTRACT.md "Op log"). IndexedDB (schema v3 upgrade) is covered in the browser by test/crdt-sync.smoke.js.
   Run: node app/test/oplog.test.js */
"use strict";
const assert = require("node:assert");

const LS = {}; global.localStorage = { getItem: k => (k in LS ? LS[k] : null), setItem: (k, v) => { if (global.__lsFull && k === "trellis-oplog-v1") { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; } LS[k] = String(v); }, removeItem: k => { delete LS[k]; } };
const TS = require("../js/storage.js");
const H = require("../lib/hlc.js");
const C = require("../js/crdt.js");

let n = 0;
const T0 = Date.UTC(2026, 10, 18, 12, 0, 0);
const wait = ms => new Promise(r => setTimeout(r, ms));
const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
function device(backend) {
  delete require.cache[require.resolve("../js/store.js")]; const Store = require("../js/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); Store.commitAtLoad("tasks");
  const m = {}; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  let wall = T0; const c = C.create({ store: Store, meta, now: () => wall, backend: () => backend }); c.install();
  return { Store, S, m, c, log: c.oplog, tick: ms => { wall += ms; } };
}
function memBackend() {
  const rows = new Map(); const calls = [];
  return { rows, calls, putOps(es) { calls.push(["put", es.length]); es.forEach(e => rows.set(e.id, JSON.parse(JSON.stringify(e)))); }, delOps(ids) { calls.push(["del", ids.length]); ids.forEach(id => rows.delete(id)); }, readOps: async () => [...rows.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) };
}

ok("OL-01 a stamped change set is one entry keyed by its HLC: changed values, removed fields, local purges", async () => {
  const be = memBackend(); const d = device(be);
  const t = { id: "t", title: "a", notes: "n", due: "2026-12-01", updatedAt: 1 };
  d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { t } }));
  t.title = "b"; delete t.due; d.Store.put("tasks", t);
  const [e] = await d.log.read();
  assert.strictEqual(e.id, t._clk.title); assert.ok(H.valid(e.id)); assert.strictEqual(e.node, d.c.node);
  assert.deepStrictEqual(e.ops, [{ coll: "tasks", id: "t", kind: "put", set: { title: "b" }, unset: ["due"] }]);
  assert.strictEqual(be.rows.size, 0, "not written yet (250 ms)");
  await wait(300); assert.deepStrictEqual(be.rows.get(e.id), e, "written to the backend");
  d.tick(5); d.Store.delete("tasks", { id: "t", deletedAt: T0 + 5 });
  const all = await d.log.read(); assert.strictEqual(all.length, 2); assert.deepStrictEqual(all[1].ops, [{ coll: "tasks", id: "t", kind: "delete", at: T0 + 5 }]);
  assert.ok(all[1].id > all[0].id, "entries in HLC order");
  // not logged: remote / load / migrate / restore writes, saves that change nothing, settings
  d.Store.applyRemote([{ coll: "tasks", rec: { id: "r", title: "x" } }, { coll: "tasks", kind: "delete", id: "zz" }]);
  d.Store.withOrigin("migrate", () => d.Store.put("tasks", { id: "m" }, { touch: false, place: true }));
  const u = { id: "u", title: "x", updatedAt: 1 }; d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { u } })); d.Store.put("tasks", u);
  d.Store.put("settings", d.S.settings);
  assert.strictEqual((await d.log.read()).length, 2);
});

ok("OL-02 mark / compact: a successful sync acknowledges every entry up to the mark; later entries stay", async () => {
  const be = memBackend(); const d = device(be);
  const t = { id: "t", title: "a" }; d.Store.put("tasks", t);
  const mark = d.log.mark(); assert.strictEqual(mark, t._clk.title);
  d.tick(10); t.title = "b"; d.Store.put("tasks", t); // made while the sync was in flight
  d.log.flush();
  assert.strictEqual(await d.log.compact(mark), 1);
  const left = await d.log.read(); assert.strictEqual(left.length, 1); assert.strictEqual(left[0].id, t._clk.title);
  assert.strictEqual(be.rows.size, 1, "removed from the backend too");
  assert.strictEqual(await d.log.compact("not an hlc"), 0); assert.strictEqual(await d.log.compact(mark), 0);
  assert.strictEqual(device(null).log.mark(), "", "empty log: no mark");
});

ok("OL-03 the log loads what the backend kept from an earlier session (malformed rows dropped) and compacts it too", async () => {
  const be = memBackend(); const old = { id: H.encode(T0 - 5000, 0, "prev"), at: T0 - 5000, node: "prev", ops: [{ coll: "tasks", id: "o", kind: "delete", at: 1 }] };
  be.rows.set(old.id, old); be.rows.set("junk", { id: "junk", ops: [] }); be.rows.set(H.encode(T0, 0, "x"), { id: H.encode(T0, 0, "x"), ops: "nope" });
  const d = device(be); d.Store.put("tasks", { id: "t", title: "a" });
  const all = await d.log.read(); assert.deepStrictEqual(all.map(e => e.node), ["prev", d.c.node]);
  await d.log.compact(d.log.mark()); assert.strictEqual(be.rows.has(old.id), false);
});

ok("OL-04 bounded: past MAX_ENTRIES / MAX_CHARS the oldest entries go and truncatedBefore says from where; huge entries keep field names", async () => {
  const be = memBackend(); const d = device(be); const L = d.log;
  await L.load();
  const t = { id: "t", n: 0 }; let first = null;
  for (let i = 0; i < L.MAX_ENTRIES + 5; i++) { d.tick(1); t.n = i; d.Store.put("tasks", t, { touch: false }); if (!first) first = t._clk.n; }
  const st = L.stats(); assert.strictEqual(st.entries, L.MAX_ENTRIES); assert.ok(st.truncatedBefore >= first); assert.strictEqual(d.m.oplogTrunc, st.truncatedBefore);
  L.flush(); assert.strictEqual(be.rows.size, L.MAX_ENTRIES, "only what the bounds kept is written");
  assert.deepStrictEqual(be.calls.filter(c => c[0] === "del"), [], "entries dropped before they were written cost no storage write");
  d.tick(1); t.n = -1; d.Store.put("tasks", t, { touch: false }); L.flush();
  assert.strictEqual(be.rows.size, L.MAX_ENTRIES, "a written entry the bounds drop is deleted from the backend");
  d.tick(1); t.big = "x".repeat(L.MAX_ENTRY_CHARS + 10); d.Store.put("tasks", t, { touch: false });
  const last = (await L.read()).pop(); assert.deepStrictEqual(last.ops, [{ coll: "tasks", id: "t", kind: "put", fields: ["big"], big: true }]);
  for (let i = 0; i < 12; i++) { d.tick(1); t.big = String(i).repeat(L.MAX_ENTRY_CHARS / 2); d.Store.put("tasks", t, { touch: false }); }
  assert.ok(L.stats().chars <= L.MAX_CHARS, "the character bound holds");
});

ok("OL-05 no backend (the sandbox's, or before load): nothing is logged; clocks are still stamped", async () => {
  const d = device(null); const t = { id: "t", title: "a" }; d.Store.put("tasks", t);
  assert.ok(t._clk.title); assert.deepStrictEqual(await d.log.read(), []);
  const d2 = device({ putTask() {} }); d2.Store.put("tasks", { id: "x" }); assert.deepStrictEqual(await d2.log.read(), [], "a backend without an op log (NOOP_STORE)");
  const d3 = device(memBackend()); d3.c.setEnabled(false); d3.Store.put("tasks", { id: "y" }); assert.deepStrictEqual(await d3.log.read(), [], "clocks off: no log");
});

ok("OL-06 localStorage backend: own key, written 250 ms after a change and on flush; a full localStorage never reports an error", async () => {
  delete LS["trellis-oplog-v1"]; const errs = [];
  const st = TS.LocalStorageStorage({ indexedDB: null, onWriteError: e => errs.push(e) });
  const e1 = { id: H.encode(T0, 0, "a"), at: 1, ops: [] }, e2 = { id: H.encode(T0, 1, "a"), at: 2, ops: [] };
  st.putOps([e1, e2]); assert.strictEqual(LS["trellis-oplog-v1"], undefined, "debounced");
  await wait(300); assert.deepStrictEqual(JSON.parse(LS["trellis-oplog-v1"]).map(e => e.id), [e1.id, e2.id]);
  st.delOps([e1.id]); st.flush(); assert.deepStrictEqual(JSON.parse(LS["trellis-oplog-v1"]).map(e => e.id), [e2.id], "flush writes at once");
  assert.deepStrictEqual((await st.readOps()).map(e => e.id), [e2.id]);
  const st2 = TS.LocalStorageStorage({ indexedDB: null }); assert.deepStrictEqual((await st2.readOps()).map(e => e.id), [e2.id], "a new session reads the key");
  st.putOps([{ id: "x", ops: "bad" }, null]); st.delOps([e2.id]); st.flush(); assert.strictEqual(LS["trellis-oplog-v1"], undefined, "empty log: the key goes");
  global.__lsFull = true; st.putOps([e1]); st.flush(); global.__lsFull = false;
  assert.deepStrictEqual(errs, [], "no save error for the log");
});

ok("OL-07 claude.ai db backend: entries are docs of ws/oplog (id = HLC); readOps takes one snapshot", async () => {
  const docs = {}; const writes = []; let subs = 0, unsubs = 0;
  const col = base => ({ doc: id => ({ path: base + "/" + id, set: d => { writes.push(["set", base + "/" + id]); docs[id] = d; return Promise.resolve(); }, delete: () => { writes.push(["del", base + "/" + id]); delete docs[id]; return Promise.resolve(); } }),
    onSnapshot: cb => { subs++; setTimeout(() => cb({ docs: Object.keys(docs).map(id => ({ id, data: () => docs[id] })) }), 0); return () => { unsubs++; }; } });
  const db = { doc: path => (path.endsWith("/ws") ? { collection: name => col(path + "/" + name) } : { path, set: () => Promise.resolve(), delete: () => Promise.resolve(), onSnapshot: cb => setTimeout(() => cb({ exists: false }), 0) }) };
  const st = TS.ClaudeDbStorage({ db, uid: "u9" });
  const e1 = { id: H.encode(T0, 0, "a"), at: 1, ops: [] };
  st.putOps([e1, { id: 5 }]); await wait(5);
  assert.deepStrictEqual(writes, [["set", "data/users/u9/ws/oplog/" + e1.id]]);
  const got = await st.readOps(); assert.deepStrictEqual(got.map(e => e.id), [e1.id]); assert.ok(subs >= 1 && unsubs >= 1, "the subscription ends");
  st.delOps([e1.id]); await wait(5); assert.deepStrictEqual(writes[writes.length - 1], ["del", "data/users/u9/ws/oplog/" + e1.id]);
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`oplog.test.js: ${n} checks passed`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
