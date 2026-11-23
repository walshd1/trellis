/* The op log of local change sets (CRDT step 1; js/sync/crdt.js TrellisCrdt.oplog, js/core/storage.js putOps / delOps / readOps;
   CONTRACT.md "Op log"). IndexedDB (schema v3 upgrade) is covered in the browser by test/crdt-sync.smoke.js.
   Run: node app/test/oplog.test.js */
"use strict";
const assert = require("node:assert");

const LS = {}; global.localStorage = { getItem: k => (k in LS ? LS[k] : null), setItem: (k, v) => { if (global.__lsFull && k === "trellis-oplog-v1") { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; } LS[k] = String(v); }, removeItem: k => { delete LS[k]; } };
const TS = require("../js/core/storage.js");
const H = require("../lib/hlc.js");
const C = require("../js/sync/crdt.js");
const DL = require("../lib/sync-delta.js");

let n = 0;
const T0 = Date.UTC(2026, 10, 18, 12, 0, 0);
const wait = ms => new Promise(r => setTimeout(r, ms));
const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
function device(backend) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); Store.commitAtLoad("tasks");
  const m = {}; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  let wall = T0; const c = C.create({ store: Store, meta, now: () => wall, backend: () => backend }); c.install();
  return { Store, S, m, c, log: c.oplog, tick: ms => { wall += ms; } };
}
function memBackend() {
  const rows = new Map(); const calls = [];
  return { rows, calls, putOps(es) { calls.push(["put", es.length]); es.forEach(e => rows.set(e.id, JSON.parse(JSON.stringify(e)))); }, delOps(ids) { calls.push(["del", ids.length]); ids.forEach(id => rows.delete(id)); }, readOps: async () => [...rows.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) };
}

ok("OL-01 a stamped change set is one entry keyed by its HLC, with this device's node and sequence number: a patch of what changed (lib/sync-delta.js), local purges", async () => {
  const be = memBackend(); const d = device(be);
  const t = { id: "t", title: "a", notes: "n".repeat(400), due: "2026-12-01", updatedAt: 1 };
  d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { t } }));
  const before = JSON.stringify(t);
  t.title = "b"; delete t.due; d.Store.put("tasks", t);
  const [e] = await d.log.read();
  assert.strictEqual(e.id, t._clk.title); assert.ok(H.valid(e.id)); assert.strictEqual(e.node, d.c.node); assert.strictEqual(e.seq, 1);
  assert.strictEqual(e.ops.length, 1); const op = e.ops[0];
  assert.strictEqual(op.kind, "patch"); assert.strictEqual(op.coll, "tasks"); assert.strictEqual(op.id, "t");
  assert.strictEqual(op.b, DL.rhash(before)); assert.strictEqual(op.h, DL.rhash(JSON.stringify(t)));
  assert.deepStrictEqual(op.p.u, ["due"]); assert.deepStrictEqual(op.p.s.find(x => x[0] === "title"), ["title", "b"]);
  assert.strictEqual(JSON.stringify(DL.patch("tasks", JSON.parse(before), op.p)), JSON.stringify(t), "the patch rebuilds the record byte for byte");
  assert.ok(!op.p.s.some(x => x[0] === "notes"), "unchanged fields do not travel");
  assert.strictEqual(be.rows.size, 0, "not written yet (250 ms)");
  await wait(300); assert.deepStrictEqual(be.rows.get(e.id), e, "written to the backend");
  d.tick(5); d.Store.delete("tasks", { id: "t", deletedAt: T0 + 5 });
  const all = await d.log.read(); assert.strictEqual(all.length, 2); assert.deepStrictEqual(all[1].ops, [{ coll: "tasks", id: "t", kind: "purge", at: T0 + 5 }]);
  assert.ok(all[1].id > all[0].id, "entries in HLC order"); assert.strictEqual(all[1].seq, 2, "sequence numbers count up");
  // a new record travels whole; a time-tracking tick (no stamped field) is logged too
  d.tick(5); const n = { id: "n", title: "new" }; d.Store.put("tasks", n);
  let last = (await d.log.read()).pop(); assert.strictEqual(last.ops[0].kind, "rec"); assert.strictEqual(last.ops[0].b, ""); assert.deepStrictEqual(last.ops[0].rec, JSON.parse(JSON.stringify(n)));
  d.tick(5); n.notes = "x".repeat(400); d.Store.put("tasks", n); d.tick(5); n.tsd = { "2026-11-18": 60 }; n.tsdAt = T0; d.Store.put("tasks", n, { touch: false });
  last = (await d.log.read()).pop(); assert.strictEqual(last.ops[0].kind, "patch"); assert.ok(last.ops[0].p.s.some(x => x[0] === "tsd"), "tracked time is logged");
  const count = (await d.log.read()).length;
  // not logged: remote / load writes, saves that change nothing; a migration's record write asks for a snapshot exchange
  assert.strictEqual(d.m.deltaSnap, undefined);
  d.Store.applyRemote([{ coll: "tasks", rec: { id: "r", title: "x" } }, { coll: "tasks", kind: "delete", id: "zz" }]);
  const u = { id: "u", title: "x", updatedAt: 1 }; d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { u } })); d.Store.put("tasks", u, { touch: false });
  assert.strictEqual((await d.log.read()).length, count);
  d.Store.withOrigin("migrate", () => d.Store.put("tasks", { id: "m" }, { touch: false, place: true }));
  assert.strictEqual(d.m.deltaSnap, true, "a migration's write is not in the log: the next delta sync exchanges snapshots");
  // settings writes name their keys (the values travel with the push)
  d.S.settings.contexts = ["@home"]; d.Store.put("settings", d.S.settings);
  last = (await d.log.read()).pop(); assert.deepStrictEqual(last.ops, [{ coll: "settings", kind: "keys", keys: ["contexts"] }]);
  // clocks off: nothing logged, and the next delta sync must exchange snapshots
  const d4 = device(memBackend()); d4.c.setEnabled(false); d4.Store.put("tasks", { id: "y" });
  assert.deepStrictEqual(await d4.log.read(), []); assert.strictEqual(d4.m.deltaSnap, true);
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

ok("OL-04 bounded: past MAX_ENTRIES / MAX_CHARS the oldest entries go and truncatedBefore says from where; huge entries keep only which record to send", async () => {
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
  const last = (await L.read()).pop(); assert.deepStrictEqual(last.ops, [{ coll: "tasks", id: "t", kind: "full" }], "too large to keep: the sender sends the record");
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

ok("OL-08 shared spaces: a space's records are stamped and logged under its own node and sequence (entries carry ws); mark / compact / truncation stay within one log", async () => {
  const be = memBackend(); const d = device(be);
  d.c.setSpaceOf((coll, rec, prev) => ((rec && rec.workspaceId) === "spX" || (prev && prev.includes('"workspaceId":"spX"')) ? "spX" : null));
  const node = d.c.wsNode("spX"); assert.ok(/^[0-9a-z]{1,16}$/.test(node) && node !== d.c.node, "a node of its own for the space");
  assert.strictEqual(d.m["ws:spX:hlcNode"], node, "kept in device meta ws:<id>:hlcNode"); assert.strictEqual(d.c.wsNode("spX"), node, "made once");
  d.Store.put("tasks", { id: "p1", title: "personal" });
  d.tick(5); d.Store.put("tasks", { id: "s1", title: "shared", workspaceId: "spX" });
  d.tick(5); d.Store.batch(() => { d.Store.put("tasks", { id: "p2", title: "personal 2" }); d.Store.put("tasks", { id: "s2", title: "shared 2", workspaceId: "spX" }); });
  const es = await d.log.read();
  const mine = es.filter(e => !e.ws), sp = es.filter(e => e.ws === "spX");
  assert.deepStrictEqual(mine.map(e => [e.seq, e.node]), [[1, d.c.node], [2, d.c.node]], "personal entries: the personal node and sequence");
  assert.deepStrictEqual(sp.map(e => [e.seq, e.node]), [[1, node], [2, node]], "space entries: the space's node and its own sequence");
  assert.strictEqual(d.m.oplogSeq, 2); assert.strictEqual(d.m["ws:spX:oplogSeq"], 2);
  assert.ok(d.Store.get("tasks", "s1")._clk.title.endsWith(node) && d.Store.get("tasks", "p1")._clk.title.endsWith(d.c.node), "each record's clocks name its side's node");
  assert.deepStrictEqual(sp[1].ops.map(o => o.id), ["s2"], "one change set touching both logs one entry per side");
  // a purge of a space record (the stub has no workspace: its committed copy names it)
  d.tick(5); d.Store.delete("tasks", { id: "s1", deletedAt: T0 + 99 });
  assert.strictEqual((await d.log.read()).filter(e => e.ws === "spX").pop().ops[0].kind, "purge", "a space purge is a space entry");
  // mark / compact: a personal sync never acknowledges space entries, nor the other way round
  assert.strictEqual(d.log.mark(), mine[1].id); assert.strictEqual(d.log.mark("spX"), (await d.log.read()).filter(e => e.ws === "spX").pop().id);
  assert.strictEqual(await d.log.compact("zzzzzzzzzzzzzzzzzzz"), 2, "compact(mark) drops personal entries only");
  assert.strictEqual((await d.log.read()).filter(e => e.ws === "spX").length, 3, "the space's entries stay");
  assert.strictEqual(await d.log.compact("zzzzzzzzzzzzzzzzzzz", "spX"), 3); assert.deepStrictEqual(await d.log.read(), []);
  // undescribed writes and truncation are per side
  d.c.setEnabled(false); d.Store.put("tasks", { id: "s3", workspaceId: "spX" });
  assert.strictEqual(d.m["ws:spX:deltaSnap"], true); assert.strictEqual(d.m.deltaSnap, undefined, "the personal library is not affected");
  d.c.setEnabled(true);
  const L = d.log; for (let i = 0; i < L.MAX_ENTRIES + 5; i++) { d.tick(1); d.Store.put("tasks", { id: "f" + i, title: "x" + i, workspaceId: "spX" }); }
  assert.ok(d.m["ws:spX:oplogTrunc"] && !d.m.oplogTrunc, "dropped space entries mark the space's log only");
  assert.strictEqual(L.stats("spX").truncatedBefore, d.m["ws:spX:oplogTrunc"]);
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`oplog.test.js: ${n} checks passed`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
