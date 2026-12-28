"use strict";
/* The snapshot merge (src/merge.js over the vendored sync-merge, and the fallback engine): records, tracked time,
 * deletes against edits, ties, tombstones, log and metrics, future timestamps and settings. */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const M = require("../src/merge");
const { validateSnapshot, emptySnapshot, TOMBSTONE_TTL_MS } = M;
const { snap, task } = require("./helpers");

const NOW = Date.UTC(2026, 10, 15, 12, 0, 0);

test("server uses the Trellis app's own merge when vendor/sync-merge.js is present", () => {
  assert.equal(M.engine, require("node:fs").existsSync(require("node:path").join(__dirname, "../vendor/sync-merge.js")) ? "trellis-app" : "fallback");
});

// Record-level rules must hold for both engines: the app's merge (vendor/sync-merge.js) and the fallback.
for (const engine of ["default", "fallback"]) {
const mergeSnapshots = (a, b, o) => M.mergeSnapshots(a, b, Object.assign({ engine }, o));
describe(`record merge (${engine} engine)`, () => {

test("record only on one side is kept; newest updatedAt wins", () => {
  const a = snap("A", { t1: task("t1", "old", { updatedAt: 100 }), t2: task("t2", "only A") });
  const b = snap("B", { t1: task("t1", "new", { updatedAt: 200 }), t3: task("t3", "only B") });
  const { snapshot, stats } = mergeSnapshots(a, b, { now: NOW });
  assert.equal(snapshot.tasks.t1.title, "new");
  assert.ok(snapshot.tasks.t2 && snapshot.tasks.t3);
  assert.equal(stats.tasksAdded, 1);
  assert.equal(stats.tasksUpdated, 1);
  assert.equal(stats.conflicts, 1);
  // symmetric result
  assert.deepEqual(mergeSnapshots(b, a, { now: NOW }).snapshot.tasks, snapshot.tasks);
});

test("w10d: tracked time (tsd + timeSpent) merges on task.tsdAt, whichever copy wins the record; never goes back (SP-X06)", () => {
  const T0 = 1000000;
  const stale = task("t1", "Long session", { updatedAt: T0, timeSpent: 9, tsd: { "2026-11-15": 540 }, tsdAt: T0 + 540e3 });
  const fresh = task("t1", "Long session", { updatedAt: T0, timeSpent: 10, tsd: { "2026-11-15": 600 }, tsdAt: T0 + 600e3 });
  for (const [x, y] of [[stale, fresh], [fresh, stale]]) {
    const m = mergeSnapshots(snap("A", { t1: x }), snap("B", { t1: y }), { now: NOW }).snapshot.tasks.t1;
    assert.deepEqual([m.tsd, m.timeSpent, m.tsdAt], [{ "2026-11-15": 600 }, 10, T0 + 600e3]);
  }
  // the other device renamed the task later (wins the record) but its time is older: the title comes from it, the time does not
  const renamed = task("t1", "Renamed on B", { updatedAt: T0 + 650e3, timeSpent: 9, tsd: { "2026-11-15": 540 }, tsdAt: T0 + 540e3 });
  for (const [x, y] of [[fresh, renamed], [renamed, fresh]]) {
    const m = mergeSnapshots(snap("A", { t1: x }), snap("B", { t1: y }), { now: NOW }).snapshot.tasks.t1;
    assert.equal(m.title, "Renamed on B");
    assert.deepEqual([m.tsd, m.timeSpent, m.tsdAt], [{ "2026-11-15": 600 }, 10, T0 + 600e3]);
  }
  // no stamps (older clients): the record winner's time, as before
  const a0 = task("t1", "x", { updatedAt: 100, timeSpent: 3 }), b0 = task("t1", "x", { updatedAt: 200, timeSpent: 5 });
  assert.equal(mergeSnapshots(snap("A", { t1: a0 }), snap("B", { t1: b0 }), { now: NOW }).snapshot.tasks.t1.timeSpent, 5);
  // a deleted winner keeps its own fields
  const del = task("t1", "x", { updatedAt: T0 + 900e3, deletedAt: T0 + 900e3, timeSpent: 1, tsdAt: 1 });
  assert.equal(mergeSnapshots(snap("A", { t1: fresh }), snap("B", { t1: del }), { now: NOW }).snapshot.tasks.t1.timeSpent, 1);
});

test("deletedAt wins over edits more than 30 s older and loses to newer ones (Mindwtr delete-vs-live window)", () => {
  const live = task("t1", "edited", { updatedAt: 100000 });
  const del = task("t1", "x", { updatedAt: 50000, deletedAt: 150000 });
  assert.equal(mergeSnapshots(snap("A", { t1: live }), snap("B", { t1: del }), { now: NOW }).snapshot.tasks.t1.deletedAt, 150000);
  const later = task("t1", "edited later", { updatedAt: 300000 });
  assert.equal(mergeSnapshots(snap("A", { t1: later }), snap("B", { t1: del }), { now: NOW }).snapshot.tasks.t1.deletedAt, null);
  const r = mergeSnapshots(snap("A", { t1: live }), snap("B", { t1: del }), { now: NOW });
  assert.equal(r.stats.tasksDeleted, 1);
  // inside 30 s a concurrent live edit is preserved
  const close = task("t1", "edited 10 s before the delete", { updatedAt: 140000 });
  assert.equal(mergeSnapshots(snap("A", { t1: close }), snap("B", { t1: del }), { now: NOW }).snapshot.tasks.t1.deletedAt, null);
});

test("exact ties converge deterministically", () => {
  const x = task("t1", "x", { updatedAt: 100 }), y = task("t1", "y", { updatedAt: 100 });
  const r1 = mergeSnapshots(snap("A", { t1: x }), snap("B", { t1: y }), { now: NOW }).snapshot.tasks.t1.title;
  const r2 = mergeSnapshots(snap("A", { t1: y }), snap("B", { t1: x }), { now: NOW }).snapshot.tasks.t1.title;
  assert.equal(r1, r2);
});

test("tombstones drop purged records, are unioned, and expire after 90 days", () => {
  const a = snap("A", { t1: task("t1", "purged elsewhere", { updatedAt: NOW - 60000 }), t2: task("t2", "edited after purge", { updatedAt: NOW - 10 }) });
  const b = snap("B", {}, { tombstones: { t1: NOW - 5000, t2: NOW - 1000, old: NOW - TOMBSTONE_TTL_MS - 1 } });
  const { snapshot, stats } = mergeSnapshots(a, b, { now: NOW });
  assert.equal(snapshot.tasks.t1, undefined);
  assert.ok(snapshot.tasks.t2, "newer edit survives an older tombstone");
  assert.equal(snapshot.tombstones.t1, NOW - 5000);
  assert.equal(snapshot.tombstones.old, undefined);
  assert.equal(stats.tasksDeleted, 1);
});

test("log / metrics merge by date key taking the max", () => {
  const a = snap("A", {}, { settings: { log: { "2026-11-01": 3, "2026-11-02": 1 }, metrics: { "2026-11-01": { focusMin: 30 } } } });
  const b = snap("B", {}, { settings: { log: { "2026-11-01": 2, "2026-11-03": 4 }, metrics: { "2026-11-01": { focusMin: 45 } } } });
  const s = mergeSnapshots(a, b, { now: NOW }).snapshot.settings;
  assert.deepEqual(s.log, { "2026-11-01": 3, "2026-11-02": 1, "2026-11-03": 4 });
  assert.equal(s.metrics["2026-11-01"].focusMin, 45);
});

test("future timestamps are clamped and counted", () => {
  const a = snap("A", { t1: task("t1", "honest edit", { updatedAt: NOW - 1000 }) });
  const b = snap("B", { t1: task("t1", "clock from the future", { updatedAt: NOW + 3600e3 }) });
  const { stats } = mergeSnapshots(a, b, { now: NOW });
  assert.equal(stats.futureTimestampClamps, 1);
  assert.ok(stats.maxClockSkewMs >= 3600e3 - 1);
});
});
}

test("fallback settings: arrays by id newest wins, log/metrics by date max, scalars from newer snapshot", () => {
  const a = snap("A", {}, { savedAt: 100, settings: {
    areas: [{ id: "a1", name: "Work", updatedAt: 10 }, { id: "a2", name: "Home" }],
    contexts: ["home", "phone"], log: { "2026-11-01": 3, "2026-11-02": 1 }, metrics: { "2026-11-01": { focusMin: 30, sessions: [1] } }, theme: "dark", dailyGoal: 5,
  } });
  const b = snap("B", {}, { savedAt: 200, settings: {
    areas: [{ id: "a1", name: "Work (renamed)", updatedAt: 20 }, { id: "a3", name: "Health" }],
    contexts: ["home"], log: { "2026-11-01": 2, "2026-11-03": 4 }, metrics: { "2026-11-01": { focusMin: 45, sessions: [] } }, theme: "light",
  } });
  const s = M.mergeSnapshotsFallback(a, b, { now: NOW }).snapshot.settings;
  assert.deepEqual(s.areas.map(x => x.name).sort(), ["Health", "Home", "Work (renamed)"]);
  assert.deepEqual(s.contexts, ["home"]);
  assert.deepEqual(s.log, { "2026-11-01": 3, "2026-11-02": 1, "2026-11-03": 4 });
  assert.equal(s.metrics["2026-11-01"].focusMin, 45);
  assert.deepEqual(s.metrics["2026-11-01"].sessions, [1]);
  assert.equal(s.theme, "light");
  assert.equal(s.dailyGoal, 5);
});

test("validateSnapshot rejects malformed input", () => {
  assert.equal(validateSnapshot(emptySnapshot()), null);
  assert.match(validateSnapshot([]), /object/);
  assert.match(validateSnapshot({ format: "other" }), /format/);
  assert.match(validateSnapshot({ version: 2 }), /version/);
  assert.match(validateSnapshot({ tasks: { a: { id: "b" } } }), /equal its key/);
  assert.match(validateSnapshot({ tasks: { a: { id: "a", title: 5 } } }), /title/);
  assert.match(validateSnapshot({ tasks: { a: { id: "a" }, b: { id: "b" } } }, { maxItems: 1 }), /more than/);
});

/* CRDT step 1 (app/CONTRACT.md "Per-field clocks"): the app's merge, vendored, merges records per field when both copies
   carry current clocks; the server validates and clamps _clk like every other time. */
const H = (n, node = "dev") => n.toString(36).padStart(9, "0") + "0000" + node; // an HLC at ms n
test("per-field clocks: concurrent edits to different fields of a task both survive the server merge (either order)", () => {
  if (M.engine !== "trellis-app") return;
  const base = { id: "t1", title: "old", notes: "n", due: null, updatedAt: 100 };
  const a = Object.assign({}, base, { title: "A title", updatedAt: 200, _clk: { title: H(200, "a"), "@": 200 } });
  const b = Object.assign({}, base, { due: "2026-12-01", updatedAt: 300, _clk: { due: H(300, "b"), "@": 300 } });
  for (const [x, y] of [[a, b], [b, a]]) {
    const t = M.mergeSnapshots(snap("X", { t1: x }), snap("Y", { t1: y }), { now: NOW }).snapshot.tasks.t1;
    assert.equal(t.title, "A title"); assert.equal(t.due, "2026-12-01"); assert.equal(t.updatedAt, 301, "merged: 1 ms past both copies");
    assert.deepEqual(t._clk, { title: H(200, "a"), due: H(300, "b"), "@": 301 });
  }
  // a copy without clocks (an older client) merges by the whole-record rule, exactly as before
  const old = Object.assign({}, base, { notes: "old client", updatedAt: 400 });
  const t = M.mergeSnapshots(snap("X", { t1: a }), snap("Y", { t1: old }), { now: NOW }).snapshot.tasks.t1;
  assert.deepEqual(t, old);
});

test("per-field clocks: validateSnapshot refuses a malformed _clk; the merge clamps future clocks and drops bad entries", () => {
  const rec = c => ({ tasks: { a: { id: "a", updatedAt: 5, _clk: c } } });
  assert.equal(validateSnapshot(rec({ title: H(5), "@": 5 })), null);
  assert.match(validateSnapshot(rec([H(5)])), /_clk must be an object/);
  assert.match(validateSnapshot(rec("x")), /_clk must be an object/);
  assert.match(validateSnapshot(rec({ title: 5 })), /clock strings/);
  assert.match(validateSnapshot(rec({ title: "x".repeat(41) })), /clock strings/);
  assert.match(validateSnapshot(rec({ "@": "5" })), /"@"/);
  const huge = { "@": 5 }; for (let i = 0; i < 1100; i++) huge["f" + i] = H(5);
  assert.match(validateSnapshot(rec(huge)), /more than 1025/);
  if (M.engine !== "trellis-app") return;
  const evil = { id: "a", title: "evil", updatedAt: 9, _clk: { title: H(NOW + 365 * 864e5, "evil"), bogus: "NOT-A-CLOCK", "@": 9 } };
  const good = { id: "a", title: "mine", updatedAt: 8, _clk: { title: H(NOW - 1000, "good"), "@": 8 } };
  const r = M.mergeSnapshots(snap("X", { a: good }), snap("Y", { a: evil }), { now: NOW }).snapshot.tasks.a;
  assert.equal(r._clk.title, H(NOW, "evil"), "a clock a year ahead is clamped to now");
  assert.ok(!("bogus" in r._clk), "a malformed entry is dropped");
  // clamped to now it still beats an older edit, but a later edit (after now) wins over it again
  const later = { id: "a", title: "later", updatedAt: 10, _clk: { title: H(NOW + 1, "good"), "@": 10 } };
  assert.equal(M.mergeSnapshots(snap("X", { a: later }), snap("Y", { a: r }), { now: NOW + 1 }).snapshot.tasks.a.title, "later");
});

test("CRDT step 2: validateSnapshot checks item and block entries strictly; the merge keeps both devices' checklist ticks", () => {
  const rec = c => ({ tasks: { a: { id: "a", updatedAt: 5, _clk: Object.assign({ "@": 5 }, c) } } });
  assert.equal(validateSnapshot(rec({ "steps.s1": H(5), "steps.s3": `${H(5)}+${H(4)}`, "steps.s2": `~${H(5)}~${H(4)}`, "notes#b1": `${H(5)}:abc`, "notes#b2": "0:abc", "steps^": H(5), "steps$": "a1b2" })), null);
  for (const bad of [{ "steps.a b": H(5) }, { "__proto__.x": H(5) }, { "constructor.x": H(5) }, { "steps.__proto__": H(5) }, { "steps.": H(5) }, { "steps$x": "a" }])
    assert.match(validateSnapshot(rec(bad)), /malformed item or block key/, JSON.stringify(bad));
  for (const bad of [{ "steps.a": "nope" }, { "steps.a": `${H(5)}+x` }, { "steps.a": `${H(5)}+${H(4)}+${H(3)}` }, { "steps.a": `${H(5)}:abc` }, { "notes#a": H(5) }, { "steps^": "~" + H(5) }, { "steps$": "UPPER" }, { "steps.a": 5 }, { "notes#a": "x".repeat(70) }])
    assert.match(validateSnapshot(rec(bad)), /malformed item or block entry/, JSON.stringify(bad));
  const flood = {}; for (let i = 0; i < 101; i++) flood["steps.t" + i] = "~" + H(5);
  assert.match(validateSnapshot(rec(flood)), /more than 100 tombstones for steps/);
  const wide = {}; for (let i = 0; i < 603; i++) wide["steps.i" + i] = H(5);
  assert.match(validateSnapshot(rec(wide)), /more than 602 entries for steps/);
  if (M.engine !== "trellis-app") return;
  // two devices ticked different steps of the same task: the server keeps both
  const digest = require("../vendor/crdt-fields.js").digest;
  const mk = (done, at, node) => { const steps = [{ id: "s1", text: "a", done: done === 1 }, { id: "s2", text: "b", done: done === 2 }]; return { id: "a", title: "T", steps, updatedAt: at, _clk: { steps: H(at, node), ["steps.s" + done]: H(at, node), "steps$": digest(steps), "@": at } }; };
  const r = M.mergeSnapshots(snap("X", { a: mk(1, NOW - 5000, "x") }), snap("Y", { a: mk(2, NOW - 4000, "y") }), { now: NOW }).snapshot.tasks.a;
  assert.deepEqual(r.steps.map(s => s.done), [true, true]);
});

test("red team R5-01: a tombstone for an item the value holds is refused when the entries describe the value, dropped by the merge otherwise", () => {
  if (M.engine !== "trellis-app") return;
  const digest = require("../vendor/crdt-fields.js").digest;
  const steps = [{ id: "s1", text: "call bank" }];
  const poison = { id: "a", title: "T", steps, updatedAt: NOW - 1000, _clk: { "@": NOW - 1000, "steps$": digest(steps), "steps.s1": "~" + H(NOW - 5000, "atk") } };
  assert.match(validateSnapshot({ tasks: { a: poison } }), /tombstone for an item steps holds/);
  // the same entries after an unstamped edit (REST / MCP) no longer describe the value: accepted, and the merge keeps s1
  const stale = Object.assign({}, poison, { steps: steps.concat([{ id: "s2", text: "x" }]) });
  assert.equal(validateSnapshot({ tasks: { a: stale } }), null);
  const m1 = M.mergeSnapshots(snap("X", { a: stale }), snap("Y", { a: poison }), { now: NOW }).snapshot.tasks.a;
  const ed = JSON.parse(JSON.stringify(m1)); ed.title = "renamed"; ed.updatedAt = NOW - 500; ed._clk["@"] = NOW - 500;
  const m2 = M.mergeSnapshots(snap("X", { a: ed }), snap("Y", { a: poison }), { now: NOW }).snapshot.tasks.a;
  assert.ok(m2.steps.some(s => s.id === "s1"), "s1 survives the second merge");
});

test("edgeless whiteboards: validateSnapshot checks page.mode and every element of page.edgeless (allow-list, finite numbers, caps); a board merges element by element", () => {
  const page = (edgeless, extra = {}) => ({ pages: { p: Object.assign({ id: "p", title: "Board", body: "", mode: "edgeless", edgeless, updatedAt: 5 }, extra) } });
  const el = (i, o = {}) => Object.assign({ id: "e" + i, type: "shape", kind: "rect", x: i, y: 0, w: 10, h: 10, z: "a" + i }, o);
  assert.equal(validateSnapshot(page([el(1), { id: "c", type: "connector", from: { id: "e1" }, to: { x: 1, y: 2 }, ea: "arrow" }, { id: "k", type: "stroke", pts: [0, 0, 5, 5] }])), null);
  assert.match(validateSnapshot(page([{ id: "x", type: "iframe", src: "https://evil" }])), /pages\.p\.element 0: unknown element type/);
  assert.match(validateSnapshot(page([el(1, { onload: "x" })])), /unknown key onload/);
  assert.match(validateSnapshot(page([el(1, { x: 1e300 })])), /bad x/);
  assert.match(validateSnapshot(page([el(1, { text: "x".repeat(10001) })])), /bad text/);
  assert.match(validateSnapshot(page([{ id: "k", type: "stroke", pts: new Array(4002).fill(0) }])), /stroke points/);
  assert.match(validateSnapshot(page(Array.from({ length: 2001 }, (_, i) => el(i)))), /more than 2000 elements/);
  assert.match(validateSnapshot(page([el(1), el(1)])), /duplicate id/);
  assert.match(validateSnapshot(page([], { mode: "canvas" })), /mode must be/);
  assert.match(validateSnapshot(page("x")), /edgeless must be an array/);
  // clock entries: a page may carry a full board's entries (2,102 for edgeless), a task still only 602 per field
  const ents = {}; for (let i = 0; i < 1500; i++) ents["edgeless.e" + i] = H(5);
  const recClk = { pages: { p: { id: "p", updatedAt: 5, _clk: Object.assign({ "@": 5 }, ents) } } };
  assert.equal(validateSnapshot(recClk), null, "1,500 element entries on a page are fine");
  const tooMany = {}; for (let i = 0; i < 2103; i++) tooMany["edgeless.e" + i] = H(5);
  assert.match(validateSnapshot({ pages: { p: { id: "p", updatedAt: 5, _clk: Object.assign({ "@": 5 }, tooMany) } } }), /more than 2102 entries for edgeless/);
  assert.match(validateSnapshot({ tasks: { a: { id: "a", updatedAt: 5, _clk: Object.assign({ "@": 5 }, ents) } } }), /more than 10\d\d entries|more than 602 entries/);
  if (M.engine !== "trellis-app") return;
  // two devices moved different elements of one board: the server keeps both moves
  const digest = require("../vendor/crdt-fields.js").digest;
  const mk = (moved, at, node) => { const edgeless = [el(1), el(2), el(3)]; edgeless[moved - 1].x = 100 + moved; return { id: "p", title: "B", mode: "edgeless", edgeless, updatedAt: at, _clk: { edgeless: H(at, node), ["edgeless.e" + moved]: H(at, node), "edgeless$": digest(edgeless), "@": at } }; };
  const r = M.mergeSnapshots(snap("X", {}, { pages: { p: mk(1, NOW - 5000, "x") } }), snap("Y", {}, { pages: { p: mk(3, NOW - 4000, "y") } }), { now: NOW }).snapshot.pages.p;
  assert.deepEqual(r.edgeless.map(e => e.x), [101, 2, 103]);
  assert.ok(M.mergeWork({ pages: { p: mk(1, 1, "x") } }, { pages: { p: mk(3, 2, "y") } }) === 6, "merge budget counts board elements");
});
