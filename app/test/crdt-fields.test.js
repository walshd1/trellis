/* lib/crdt-fields.js: nested arrays merged per item (CRDT step 2; CONTRACT.md "Nested arrays and block text").
   Each device is the real code: its own js/core/store.js (records committed at load), js/sync/crdt.js stamper, lib/sync-merge.js
   buildSnapshotFrom / mergeSnapshots / planApply and Store.applyRemote.
   Run: node app/test/crdt-fields.test.js */
"use strict";
const { timeLimit } = require("./wait-lib.js"); // TST-14
const assert = require("node:assert");
const SM = require("../lib/sync-merge.js");
const CF = require("../lib/crdt-fields.js");
const C = require("../js/sync/crdt.js");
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
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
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
/** An item entry "<hlc>" or "<hlc>+<evidence hlc>" (R5-03). */
const liveClock = v => typeof v === "string" && v.split("+").length <= 2 && v.split("+").every(H.valid);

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
  const clk = A.get("tasks", "t")._clk; assert.ok(liveClock(clk["steps.s1"]) && liveClock(clk["steps.s3"]) && clk["steps$"] === CF.digest(A.get("tasks", "t").steps), "item clocks and digest");
});

ok("CF-02 concurrent add and delete: an edit (or add) the remover never saw wins; a delete of the version it saw wins", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.steps = [{ id: "s1", text: "one" }, { id: "s2", text: "two" }, { id: "s3", text: "three" }]; });
  A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.steps = t.steps.filter(s => s.id !== "s1" && s.id !== "s2"); }); // removes s1 and s2
  B.edit("tasks", "t", t => { t.steps[0].text = "one (edited)"; t.steps.push({ id: "s4", text: "four" }); }); // edits s1, adds s4
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(texts(D.get("tasks", "t").steps), ["one (edited)", "three", "four"], D.name + ": s1 survives with B's edit, s2 goes, s4 stays");
  const c = A.get("tasks", "t")._clk; assert.ok(/^~/.test(c["steps.s2"]), "s2 leaves a tombstone"); assert.ok(liveClock(c["steps.s1"]), "s1 is live");
  // deleting the edited version afterwards (it was seen) removes it everywhere
  B.edit("tasks", "t", t => { t.steps = t.steps.filter(s => s.id !== "s1"); });
  B.sync(); A.sync();
  assert.deepStrictEqual(texts(A.get("tasks", "t").steps), ["three", "four"]);
});

ok("PLB-60 assignees are a set merged per name: two devices adding different people keep both; the legacy field follows the first", () => {
  reset(); const A = device("A"), B = device("B");
  const PLW = require("../js/plane/work-items.js");
  A.edit("tasks", "t", t => { Object.assign(t, PLW.assigneeFields(["Priya"])); }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { Object.assign(t, PLW.assigneeFields(PLW.assigneesOf(t).concat("Sam"))); });
  B.edit("tasks", "t", t => { Object.assign(t, PLW.assigneeFields(PLW.assigneesOf(t).concat("Ana"))); });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(D.get("tasks", "t").assignees.slice().sort(), ["Ana", "Priya", "Sam"], D.name);
  assert.deepStrictEqual(A.get("tasks", "t").assignees, B.get("tasks", "t").assignees);
  // an older client that only knows "assignee" replaces the first person; the set reads that back
  assert.deepStrictEqual(PLW.assigneesOf({ assignees: ["Priya", "Sam"], assignee: "Lee" }), ["Lee", "Sam"]);
  assert.deepStrictEqual(PLW.assigneesOf({ assignees: ["Priya", "Sam"], assignee: "" }), ["Sam"]);
  assert.deepStrictEqual(PLW.assigneesOf({ assignee: "Priya" }), ["Priya"], "migration: the single person becomes the set");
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
  assert.ok(/^[a-z][0-9a-z]{15}$/.test(ib[3]), "a new id-less item gets a js/core/ids.js id: " + ib[3]);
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

/* ---------- text: per Markdown block ---------- */
const NOTES = "Intro paragraph.\n\n- first item\n- second item\n\n## Plan\n\nClosing words.";

ok("CT-01 two devices edit different paragraphs of one task's notes offline: both edits survive; no ids enter the text", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.title = "Notes"; t.notes = NOTES; }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.notes = t.notes.replace("Intro paragraph.", "Intro paragraph, edited on A."); });
  B.edit("tasks", "t", t => { t.notes = t.notes.replace("Closing words.", "Closing words from B."); });
  assert.strictEqual(A.get("tasks", "t").notes, NOTES.replace("Intro paragraph.", "Intro paragraph, edited on A."), "the stamper leaves the text exactly as typed");
  A.sync(); B.sync(); A.sync();
  const want = NOTES.replace("Intro paragraph.", "Intro paragraph, edited on A.").replace("Closing words.", "Closing words from B.");
  for (const D of [A, B]) assert.strictEqual(D.get("tasks", "t").notes, want, D.name);
  assert.strictEqual(srv.tasks.t.notes, want, "server");
  const c = A.get("tasks", "t")._clk; const blocks = Object.keys(c).filter(k => /^notes#/.test(k));
  assert.strictEqual(blocks.length, 5, "one entry per block: " + blocks.join()); assert.ok(!/\^/.test(want), "no block ids in the text");
});

ok("CT-02 the same block edited on both devices: the higher clock wins; other blocks still merge", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.notes = NOTES; }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.notes = t.notes.replace("Closing words.", "Closing (A)."); });
  B.edit("tasks", "t", t => { t.notes = t.notes.replace("Closing words.", "Closing (B).").replace("## Plan", "## Plan B"); }); // later: wins the shared block
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.strictEqual(D.get("tasks", "t").notes, NOTES.replace("Closing words.", "Closing (B).").replace("## Plan", "## Plan B"), D.name);
  // an edited block keeps its id across further edits
  const id0 = Object.keys(A.get("tasks", "t")._clk).filter(k => /^notes#/.test(k) && A.get("tasks", "t")._clk[k].endsWith(":" + CF.hash("Closing (B).")))[0];
  A.edit("tasks", "t", t => { t.notes = t.notes.replace("Closing (B).", "Closing, third version."); });
  const c = A.get("tasks", "t")._clk; assert.ok(c[id0] && c[id0].endsWith(":" + CF.hash("Closing, third version.")), "the block's id moved with its text: " + id0);
});

ok("CT-03 add, remove, move: a paragraph added on one device and another removed on the other; an edit beats a concurrent removal", () => {
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.notes = "P1\n\nP2\n\nP3\n\nP4"; }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.notes = "P1\n\nP2\n\nNew after P2\n\nP3\n\nP4"; });
  B.edit("tasks", "t", t => { t.notes = "P1\n\nP2\n\nP4"; }); // removes P3
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.strictEqual(D.get("tasks", "t").notes, "P1\n\nP2\n\nNew after P2\n\nP4", D.name);
  A.edit("tasks", "t", t => { t.notes = "P1\n\nP2\n\nNew after P2"; }); // removes P4
  B.edit("tasks", "t", t => { t.notes = "P1\n\nP2\n\nNew after P2\n\nP4 edited"; }); // edits P4 (A never saw it)
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.strictEqual(D.get("tasks", "t").notes, "P1\n\nP2\n\nNew after P2\n\nP4 edited", D.name + ": the edit wins (update-wins)");
  A.edit("tasks", "t", t => { t.notes = "P2\n\nP1\n\nNew after P2\n\nP4 edited"; }); // moves P1 after P2
  B.edit("tasks", "t", t => { t.notes = "P1\n\nP2\n\nNew after P2 (B)\n\nP4 edited"; });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.strictEqual(D.get("tasks", "t").notes, "P2\n\nP1\n\nNew after P2 (B)\n\nP4 edited", D.name + ": the move and the edit");
});

ok("CT-04 page bodies: different paragraphs edited on two devices both survive; ` ^id` blocks keep their ids; blk still kept", () => {
  reset(); const A = device("A"), B = device("B");
  const body = "# Title\n\nFirst block ^aaaa1\n\nSecond block\n\nThird block";
  A.edit("pages", "g", p => { p.title = "Page"; p.body = body; }); A.sync(); B.sync();
  A.edit("pages", "g", p => { p.body = p.body.replace("First block", "First block (A)"); });
  B.edit("pages", "g", p => { p.body = p.body.replace("Third block", "Third block (B)"); });
  A.sync(); B.sync(); A.sync();
  const want = body.replace("First block", "First block (A)").replace("Third block", "Third block (B)");
  for (const D of [A, B]) assert.strictEqual(D.get("pages", "g").body, want, D.name);
  const c = A.get("pages", "g")._clk; assert.ok(c["body#baaaa1"], "the explicit block is keyed by its own id");
});

ok("CT-05 legacy text (no clocks yet): both devices give its blocks the same ids, so their first edits merge per block", () => {
  reset(); const A = device("A"), B = device("B");
  const legacy = { id: "t", title: "L", notes: "Alpha\n\nBeta\n\nGamma\n\nBeta", updatedAt: T0 };
  for (const D of [A, B]) D.Store.withOrigin("load", () => D.Store.replaceAll({ tasks: { t: clone(legacy) } }));
  A.edit("tasks", "t", t => { t.notes = "Alpha (A)\n\nBeta\n\nGamma\n\nBeta"; });
  B.edit("tasks", "t", t => { t.notes = "Alpha\n\nBeta\n\nGamma\n\nBeta (B)"; }); // the second "Beta"
  const ka = Object.keys(A.get("tasks", "t")._clk).filter(k => /^notes#h/.test(k)).sort(), kb = Object.keys(B.get("tasks", "t")._clk).filter(k => /^notes#h/.test(k)).sort();
  assert.deepStrictEqual(ka, kb, "the same block ids on both devices");
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.strictEqual(D.get("tasks", "t").notes, "Alpha (A)\n\nBeta\n\nGamma\n\nBeta (B)", D.name);
});

ok("CT-06 text merge laws on random block edits: symmetric, idempotent, absorbing; results describe themselves", () => {
  let seed = 11; const R = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296); const int = (a, b) => a + Math.floor(R() * (b - a + 1));
  for (let i = 0; i < 200; i++) {
    reset(); const A = device("A"), B = device("B"); let k = 0;
    A.edit("tasks", "t", t => { t.notes = ["a", "b", "c", "d"].map(x => "para " + x).join("\n\n"); }); A.sync(); B.sync();
    for (const D of [A, B]) for (let e = 0; e < int(1, 4); e++) D.edit("tasks", "t", t => {
      const ps = t.notes ? t.notes.split("\n\n") : []; const r = R();
      if (!ps.length || r < 0.3) ps.splice(int(0, ps.length), 0, "new " + D.name + (++k)); else if (r < 0.5) ps.splice(int(0, ps.length - 1), 1);
      else if (r < 0.8) { const j = int(0, ps.length - 1); ps[j] = ps[j] + " +" + D.name + (++k); } else { const s = ps.splice(int(0, ps.length - 1), 1)[0]; ps.splice(int(0, ps.length), 0, s); }
      t.notes = ps.join("\n\n");
    });
    const x = A.get("tasks", "t"), y = B.get("tasks", "t"); const s = r => JSON.stringify(r);
    const m1 = SM.pickRecord(x, y, "tasks"), m2 = SM.pickRecord(y, x, "tasks");
    assert.strictEqual(s(m1), s(m2), "symmetric");
    assert.strictEqual(s(SM.pickRecord(m1, x, "tasks")), s(m1), "absorbs x"); assert.strictEqual(s(SM.pickRecord(m1, y, "tasks")), s(m1), "absorbs y");
    assert.ok(CF.state("tasks", "notes", m1), "described");
  }
});

/* ---------- untrusted input (CRDT step 2 caps; mirrors the step-1 handling) ---------- */
ok("CF-10 malicious item and block entries: strict keys and values, prototype keys, forged ids, duplicates, huge arrays, tombstone floods", () => {
  const NOW = T0 + 1e6; const h = (ms, node) => H.encode(ms, 0, node || "evil");
  const clean = c => SM.cleanClk(c, NOW);
  // strict key patterns and value grammar
  const c1 = clean({ "@": 5, title: h(NOW), "steps.a": h(NOW), "steps.b": "~" + h(NOW) + "~" + h(NOW - 9), "notes#k1": h(NOW) + ":abc", "notes#k2": "0:abc", "steps^": h(NOW), "steps$": "a1b2",
    "steps.a b": h(NOW), "steps.": h(NOW), "1steps.a": h(NOW), "steps.a": h(NOW), "steps.x": "~not-a-clock", "notes#k3": "nohash", "steps$x": "a", "steps.y": h(NOW) + ":abc", "notes#k4": "x".repeat(70),
    "__proto__.a": h(NOW), "constructor.a": h(NOW), "steps.__proto__": h(NOW), "prototype$": "a1", ["steps.k" + "z".repeat(40)]: h(NOW) });
  assert.deepStrictEqual(Object.keys(c1).sort(), ["@", "notes#k1", "notes#k2", "steps$", "steps.a", "steps.b", "steps^", "title"], "only well-formed entries stay: " + Object.keys(c1).join());
  assert.ok(!Object.prototype.hasOwnProperty.call(c1, "__proto__") && Object.getPrototypeOf(c1) === Object.prototype, "no prototype pollution");
  // far-future clocks inside tombstones and blocks are clamped like any clock
  const far = h(NOW + 365 * 864e5); const c2 = clean({ "@": 5, "steps.a": "~" + far + "~" + far, "notes#b": far + ":abc", "steps^": far });
  assert.strictEqual(c2["steps.a"], "~" + h(NOW) + "~" + h(NOW)); assert.strictEqual(c2["notes#b"], h(NOW) + ":abc"); assert.strictEqual(c2["steps^"], h(NOW));
  // tombstone flood: more entries than a record may hold → no clocks at all (whole-record rule); many in one field → capped (newest)
  const flood = { "@": 5 }; for (let i = 0; i < 5000; i++) flood["steps.t" + i] = "~" + h(NOW - i); assert.strictEqual(clean(flood), undefined, "an oversized _clk is dropped");
  const many = { "@": 5 }; for (let i = 0; i < 300; i++) many["steps.t" + i] = "~" + h(NOW - i);
  const c3 = clean(many); const kept = Object.keys(c3).filter(k => k !== "@");
  assert.strictEqual(kept.length, CF.MAX_TOMBS, "at most MAX_TOMBS per field"); assert.ok(kept.includes("steps.t0") && !kept.includes("steps.t299"), "the newest kept");
  const wide = { "@": 5 }; for (let i = 0; i < CF.MAX_FIELD_ENTRIES + 5; i++) wide["steps.i" + i] = h(NOW - i); wide.title = h(NOW);
  assert.deepStrictEqual(Object.keys(clean(wide)).sort(), ["@", "title"], "a field with more entries than any value needs loses them all");
  // forged / odd / duplicate ids and huge arrays: the field merges as one value (step-1 rule), never per item
  const rec = (steps, node, at) => { const r = { id: "t", steps, updatedAt: at }; r._clk = { steps: h(at, node), "steps$": CF.digest(steps), "@": at }; steps.forEach(s => { if (s && s.id) r._clk["steps." + CF.keyOf("id", s)] = h(at, node); }); return r; };
  const x = rec([{ id: "a", text: "x" }], "x", NOW - 5000);
  const dup = rec([{ id: "a", text: "1" }, { id: "a", text: "2" }], "y", NOW - 4000);
  assert.deepStrictEqual(SM.pickRecord(x, dup, "tasks").steps, dup.steps, "duplicate ids: whole value by the field clock");
  const noId = rec([{ text: "no id" }], "y", NOW - 4000);
  assert.deepStrictEqual(SM.pickRecord(x, noId, "tasks").steps, noId.steps, "an item without id: whole value");
  const huge = rec(Array.from({ length: CF.MAX_ITEMS + 1 }, (_, i) => ({ id: "h" + i })), "y", NOW - 4000);
  const t0 = Date.now(); const mh = SM.pickRecord(x, huge, "tasks"); assert.strictEqual(mh.steps.length, CF.MAX_ITEMS + 1, "huge arrays: whole value"); assert.ok(Date.now() - t0 < timeLimit(1000), "and cheap");
  const odd = rec([{ id: "__proto__", text: "p" }, { id: "has space/and:colon", text: "s" }, { id: 7, text: "n" }], "y", NOW - 4000);
  const mo = SM.pickRecord(x, odd, "tasks"); assert.deepStrictEqual(mo.steps.map(s => s.text).sort(), ["n", "p", "s", "x"], "odd ids are keyed by their hash and merge per item");
  assert.ok(Object.keys(mo._clk).every(k => !/__proto__|\s|:/.test(k)), "no odd id reaches a clock key");
  // set items cannot pollute either
  const tg = { id: "t", tags: ["__proto__", "constructor"], updatedAt: NOW - 3000, _clk: { tags: h(NOW - 3000), "@": NOW - 3000 } }; tg._clk["tags$"] = CF.digest(tg.tags);
  const tg2 = Object.assign({}, tg, { tags: ["prototype"], updatedAt: NOW - 2000, _clk: { tags: h(NOW - 2000, "z"), "tags$": CF.digest(["prototype"]), "@": NOW - 2000 } });
  assert.deepStrictEqual(SM.pickRecord(tg, tg2, "tasks").tags.slice().sort(), ["__proto__", "constructor", "prototype"]);
});

/* ---------- red team R5-01: idempotence and symmetry for hostile and stale copies ---------- */
ok("CF-11 hostile copies (stale digests, seen-less tombstones, tombstones for items the value holds, unstamped edits, item evidence): merge(merge(X,Y),X) = merge(X,Y), symmetric, on the client and the server", () => {
  const NOW = T0 + 1e6; let seed = 11; const R = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const pick = a => a[Math.floor(R() * a.length)];
  const hc = () => H.encode(NOW + pick([-30 * 60000, -60000, 0, 60000, 10 * 60000]), Math.floor(R() * 3), pick(["n1", "n2", "a", "zzzz"]));
  let SRV = null; try { SRV = require("../../server/src/merge.js"); } catch { SRV = null; }
  /** A copy: honest (stamped) or hostile (any value with any entries: stale or forged digests, seen-less tombstones,
   * tombstones for items it holds, unstamped edits after the stamp, a stale "@"). */
  const copy = hostile => {
    const rec = { id: "t", title: hostile ? "h" : "u", updatedAt: NOW - Math.floor(R() * 500000) }; const clk = { "@": rec.updatedAt };
    const steps = []; ["s0", "s1", "s2", "s3"].forEach(id => { if (R() < 0.5) steps.push({ id, t: Math.floor(R() * 3) }); }); rec.steps = steps;
    rec.tags = ["work", "home", "x"].filter(() => R() < 0.4);
    rec.notes = ["Alpha.", "Beta ^b1", "Gamma.", "Delta ^b2"].filter(() => R() < 0.6).join("\n\n");
    if (!hostile) {
      ["steps", "tags", "notes"].forEach(f => CF.stamp("tasks", f, undefined, rec, clk, hc(), { newId: () => "r" + Math.floor(R() * 1e9), now: NOW }));
      if (R() < 0.3) { rec.tags = rec.tags.concat(["late"]); } // an unstamped edit (REST / MCP / capture): the digest goes stale
      rec._clk = clk; return rec;
    }
    const fam = (f, ids, t) => {
      const d = R(); if (d < 0.4) clk[f + "$"] = CF.digest(rec[f]); else if (d < 0.7) clk[f + "$"] = CF.digest(f === "notes" ? "other" : ["other"]);
      if (R() < 0.5) clk[f + "^"] = hc();
      ids.forEach(id => { const r = R(); if (r < 0.35) clk[f + t + id] = t === "." ? (R() < 0.4 ? hc() + "+" + hc() : hc()) : hc() + ":" + CF.hash(pick(["Alpha.", "Beta ^b1", "Gamma."])); else if (r < 0.65) clk[f + t + id] = "~" + hc() + (R() < 0.5 ? "~" + hc() : ""); });
    };
    fam("steps", ["s0", "s1", "s2", "s3", "s9"], "."); fam("tags", ["work", "home", "x"].map(v => CF.keyOf("set", v)), "."); fam("notes", ["b1", "b2", "hz-0"], "#");
    clk["@"] = R() < 0.85 ? rec.updatedAt : NOW; rec._clk = clk; return rec;
  };
  const snap = r => ({ format: "trellis-sync", version: 1, tasks: { t: r }, projects: {}, pages: {} });
  const content = r => { if (!r) return "ABSENT"; const o = Object.assign({}, r); delete o._clk; delete o.updatedAt; return JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])); };
  const engines = [["client", (a, b) => SM.mergeSnapshots(snap(clone(a)), snap(clone(b)), { now: NOW }).snapshot.tasks.t], ["pickRecord", (a, b) => SM.pickRecord(clone(a), clone(b), "tasks")]];
  if (SRV) engines.push(["server", (a, b) => SRV.mergeSnapshots(snap(clone(a)), snap(clone(b)), { now: NOW }).snapshot.tasks.t]);
  let pairs = 0;
  for (let i = 0; i < 1500; i++) {
    const x = copy(R() < 0.5), y = copy(true);
    for (const [name, m] of engines) {
      const xy = m(x, y), yx = m(y, x);
      assert.strictEqual(content(xy), content(yx), `${name} #${i}: symmetric`);
      assert.strictEqual(content(m(xy, x)), content(xy), `${name} #${i}: merge(merge(X,Y),X) = merge(X,Y)`);
      assert.strictEqual(content(m(xy, y)), content(xy), `${name} #${i}: merge(merge(X,Y),Y) = merge(X,Y)`);
      assert.strictEqual(content(m(xy, xy)), content(xy), `${name} #${i}: idempotent`);
    }
    pairs++;
  }
  assert.ok(pairs >= 1500);
  // the red team's case: a tag carried with a tombstone for it, taken whole once, then merged per item, stays
  const kw = CF.keyOf("set", "work"); const at = NOW - 1000;
  const X = { id: "t", title: "Buy milk", updatedAt: at, tags: ["work"], _clk: { "@": at, "tags$": CF.digest(["work"]), ["tags." + kw]: "~" + H.encode(NOW - 5000, 0, "atk") } };
  const Y = { id: "t", title: "Buy milk", updatedAt: NOW - 2000, tags: ["work", "home"], _clk: { "@": NOW - 2000, "tags$": CF.digest(["work"]) } };
  const m1 = SM.mergeSnapshots(snap(X), snap(Y), { now: NOW }).snapshot.tasks.t;
  assert.deepStrictEqual(m1.tags, ["work"]); assert.ok(!(("tags." + kw) in m1._clk), "no tombstone for a tag the value holds");
  const ed = clone(m1); ed.title = "Buy oat milk"; ed.updatedAt = NOW - 500; ed._clk["@"] = NOW - 500;
  assert.deepStrictEqual(SM.mergeSnapshots(snap(ed), snap(X), { now: NOW }).snapshot.tasks.t.tags, ["work"], "the tag survives the next merge");
  assert.deepStrictEqual(Object.keys(SM.cleanClk(X._clk, NOW, "tasks", X)).sort(), ["@", "tags$"], "cleanClk drops the contradicting tombstone");
  if (SRV) {
    assert.match(String(SRV.validateSnapshot(snap(X))), /tombstone for an item tags holds/, "the server refuses entries that describe the value and contradict it");
    const stale = clone(X); stale.tags = ["work", "late"]; assert.strictEqual(SRV.validateSnapshot(snap(stale)), null, "stale entries (an unstamped edit since) still sync");
  }
});

/* ---------- red team R5-03: a removed checklist item needs evidence to come back ---------- */
ok("CF-12 a copy that shows a removed step with a fresh clock (clamped to now) does not bring it back; edits of the removed version and re-adds over a known removal still do", () => {
  const NOW = T0 + 1e6; const h = (ms, node) => H.encode(ms, 0, node);
  const snap = r => ({ format: "trellis-sync", version: 1, tasks: { t: r }, projects: {}, pages: {} });
  let SRV = null; try { SRV = require("../../server/src/merge.js"); } catch { SRV = null; }
  const engines = [(a, b) => SM.mergeSnapshots(snap(clone(a)), snap(clone(b)), { now: NOW }).snapshot.tasks.t];
  if (SRV) engines.push((a, b) => SRV.mergeSnapshots(snap(clone(a)), snap(clone(b)), { now: NOW }).snapshot.tasks.t);
  // the user removed s1 (it saw the version added at userAdd); a peer shows s1 again with its own content and a clock of now
  const userAdd = h(NOW - 100000, "u"), userDel = h(NOW - 50000, "u");
  const user = { id: "t", title: "t", updatedAt: NOW - 50000, steps: [], _clk: { "@": NOW - 50000, "steps$": CF.digest([]), "steps.s1": "~" + userDel + "~" + userAdd } };
  const forged = steps => ({ id: "t", title: "t", updatedAt: NOW - 10, steps, _clk: { "@": NOW - 10, "steps$": CF.digest(steps), "steps.s1": h(NOW + 3600e3, "atk") } }); // far future: clamped to now
  const atk = forged([{ id: "s1", secret: "resurrected" }]);
  for (const m of engines) { assert.deepStrictEqual(m(user, atk).steps, [], "no resurrection"); assert.deepStrictEqual(m(atk, user).steps, [], "either order"); }
  // a concurrent edit of the version the removal saw wins (evidence = that version's clock)
  const edit = forged([{ id: "s1", text: "one (edited)" }]); edit._clk["steps.s1"] = h(NOW - 20000, "b") + "+" + userAdd;
  for (const m of engines) assert.deepStrictEqual(m(user, edit).steps, [{ id: "s1", text: "one (edited)" }], "update-wins for a real edit");
  // through the devices: a step removed on A, re-added (undo) on A after syncing, wins over B still holding the removal
  reset(); const A = device("A"), B = device("B");
  A.edit("tasks", "t", t => { t.steps = [{ id: "s1", text: "one" }, { id: "s2", text: "two" }]; }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.steps = t.steps.filter(s => s.id !== "s1"); }); A.sync(); B.sync();
  A.edit("tasks", "t", t => { t.steps.unshift({ id: "s1", text: "one" }); });
  assert.ok(/\+/.test(A.get("tasks", "t")._clk["steps.s1"]), "the re-add names the removal it overrides: " + A.get("tasks", "t")._clk["steps.s1"]);
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(texts(D.get("tasks", "t").steps), ["one", "two"], D.name + ": the re-added step is back");
  // two devices: A removes s2 while B (offline) edits it: B's edit wins (CF-02 checks the same with a different order)
  B.edit("tasks", "t", t => { t.steps[1].text = "two (B)"; }); A.edit("tasks", "t", t => { t.steps = t.steps.filter(s => s.id !== "s2"); });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(texts(D.get("tasks", "t").steps), ["one", "two (B)"], D.name);
  // evidence must be below its clock; anything else is dropped (the entry keeps its clock)
  const cl = SM.cleanClk({ "@": 5, "steps.a": h(NOW - 9, "x") + "+" + h(NOW, "y"), "steps.b": h(NOW, "x") + "+" + h(NOW - 9, "y"), "steps.c": h(NOW) + "+bad" }, NOW);
  assert.deepStrictEqual([cl["steps.a"], cl["steps.b"], cl["steps.c"]], [h(NOW - 9, "x"), h(NOW, "x") + "+" + h(NOW - 9, "y"), undefined]);
  // the bound (CONTRACT.md): a peer that read the removal can name it as evidence; tags stay an add-wins set
  const informed = forged([{ id: "s1", secret: "x" }]); informed._clk["steps.s1"] = h(NOW, "atk") + "+" + userAdd;
  assert.strictEqual(engines[0](user, informed).steps.length, 1, "residual: evidence copied from the removal itself is accepted");
});

/* ---------- red team R5-04: 128-bit identity for set items, odd ids and digests ---------- */
ok("CF-13 set keys, odd-id keys and digests use 128 bits of SHA-256 (pure JS, equal to node:crypto); legacy ids keep their FNV form; old digests fall back once", () => {
  const crypto = require("node:crypto"); const sha = s => crypto.createHash("sha256").update(Buffer.from(new TextEncoder().encode(s))).digest("hex").slice(0, 32);
  let seed = 13; const R = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const samples = ["", "a", "abc", "work", "x".repeat(55), "x".repeat(56), "x".repeat(64), "x".repeat(119), "é€😀", "\ud800x", "x\udc00", "\ud83d", "__proto__"];
  for (let i = 0; i < 400; i++) { let s = ""; const L = Math.floor(R() * 300); for (let j = 0; j < L; j++) s += String.fromCharCode(R() < 0.8 ? 32 + Math.floor(R() * 90) : Math.floor(R() * 65536)); samples.push(s); }
  samples.forEach(s => assert.strictEqual(CF.hash128(s), sha(s), "SHA-256 prefix of " + JSON.stringify(s.slice(0, 20))));
  assert.strictEqual(CF.keyOf("set", "work"), "v" + sha("work")); assert.strictEqual(CF.keyOf("set", { b: 1, a: 2 }), "v" + sha('{"a":2,"b":1}'));
  assert.strictEqual(CF.keyOf("id", { id: "has space" }), "x" + sha("has space")); assert.strictEqual(CF.keyOf("id", { id: "plain_id-1" }), "plain_id-1");
  assert.strictEqual(CF.digest(["work"]), "a" + sha('["work"]')); assert.strictEqual(CF.digest("Text."), "t" + sha("Text."));
  // ids already issued to id-less items stay: the deterministic legacy id is still "h" + the FNV pair + "-" + occurrence
  const rec = { id: "t", reminders: [{ at: 5, text: "call" }, { at: 5, text: "call" }] }; const clk = {};
  CF.stamp("tasks", "reminders", clone(rec.reminders), rec, clk, H.encode(T0, 0, "n1"), { newId: () => "NEW", now: T0 });
  assert.deepStrictEqual(rec.reminders.map(r => r.id), ["h19b5m74illgpd-0", "h19b5m74illgpd-1"]);
  // a family written before the switch (an FNV digest) no longer describes its value: the field merges as one value, and
  // the next local stamp describes it again (every item takes that write's clock, as for any unstamped change)
  const old = { id: "t", tags: ["work"], updatedAt: T0, _clk: { "@": T0, tags: H.encode(T0, 0, "n1"), "tags$": "a" + CF.hash('["work"]'), ["tags.v" + CF.hash("work")]: H.encode(T0, 0, "n1") } };
  assert.strictEqual(CF.state("tasks", "tags", old), null, "not described");
  const next = clone(old); next.tags = ["work", "home"]; CF.stamp("tasks", "tags", old.tags, next, next._clk, H.encode(T0 + 1000, 0, "n1"), { newId: () => "NEW", now: T0 });
  assert.ok(CF.state("tasks", "tags", next), "described again after the next stamp");
  assert.deepStrictEqual([...CF.state("tasks", "tags", next).keys()].sort(), [CF.keyOf("set", "home"), CF.keyOf("set", "work")].sort());
  // speed (reported, loosely bounded): a short tag and a 15 KB note
  const text = Array.from({ length: 500 }, (_, i) => "block a_" + i + " lorem ipsum dolor").join("\n\n");
  const time = (fn, n) => { for (let i = 0; i < 20; i++) fn(); const t0 = process.hrtime.bigint(); for (let i = 0; i < n; i++) fn(); return Number(process.hrtime.bigint() - t0) / 1e3 / n; };
  const tag = time(() => CF.hash128("work"), 20000), note = time(() => CF.hash128(text), 200);
  console.log(`    hash128: ${tag.toFixed(2)} µs per tag, ${note.toFixed(0)} µs per ${text.length}-character note (FNV pair: ${time(() => CF.hash(text), 200).toFixed(0)} µs)`);
  assert.ok(tag < 200 && note < 20000, "fast enough to run synchronously in every merge");
});

ok("CF-14 edgeless whiteboards: page.edgeless merges element by element up to 2,000 elements (concurrent moves of different elements, an add and a delete all survive; the newer move of one element wins; the server agrees)", () => {
  reset(); const A = device("A"), B = device("B");
  const el = (i, x) => ({ id: "e" + i, type: "shape", kind: "rect", x, y: i * 10, w: 100, h: 60, z: "a" + i });
  A.edit("pages", "pg1", p => { p.title = "Board"; p.mode = "edgeless"; p.edgeless = Array.from({ length: 1500 }, (_, i) => el(i, 0)); });
  A.sync(); B.sync();
  assert.strictEqual(B.get("pages", "pg1").edgeless.length, 1500, "B has the board");
  A.edit("pages", "pg1", p => { p.edgeless[3].x = 111; p.edgeless[7].x = 70; p.edgeless.push(el(1500, 5)); });
  B.edit("pages", "pg1", p => { p.edgeless[5].x = 222; p.edgeless[7].x = 77; p.edgeless = p.edgeless.filter(e => e.id !== "e9"); });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) {
    const m = new Map(D.get("pages", "pg1").edgeless.map(e => [e.id, e]));
    assert.strictEqual(m.get("e3").x, 111, D.name + ": A's move"); assert.strictEqual(m.get("e5").x, 222, D.name + ": B's move");
    assert.strictEqual(m.get("e7").x, 77, D.name + ": the newer move of e7 (B edited later) wins");
    assert.ok(m.has("e1500") && !m.has("e9"), D.name + ": A's add and B's delete");
    assert.strictEqual(m.size, 1500, D.name);
  }
  assert.strictEqual(JSON.stringify(A.get("pages", "pg1")), JSON.stringify(B.get("pages", "pg1")), "identical records");
  assert.strictEqual(srv.pages.pg1.edgeless.length, 1500, "server");
  const clk = A.get("pages", "pg1")._clk;
  assert.ok(liveClock(clk["edgeless.e3"]) && /^~/.test(clk["edgeless.e9"]) && clk["edgeless$"] === CF.digest(A.get("pages", "pg1").edgeless), "per-element clocks, a tombstone, the digest");
  assert.ok(Object.keys(clk).length > CF.MAX_CLK_KEYS && Object.keys(clk).length <= CF.clkCap("pages") + 1, "a page may hold more clock entries than a task (bounded)");
  // the caps: tasks keep 500 items per field; a board over 2,000 elements merges as one value
  assert.strictEqual(CF.itemCap("tasks", "steps"), 500); assert.strictEqual(CF.itemCap("pages", "edgeless"), 2000); assert.strictEqual(CF.itemCap("tasks", "edgeless"), 500);
  const big = { id: "p", edgeless: Array.from({ length: 2001 }, (_, i) => el(i, 0)) }; const c2 = {};
  CF.stamp("pages", "edgeless", undefined, big, c2, H.encode(T0, 0, "n1"), { newId: () => "N", now: T0 });
  assert.ok(!Object.keys(c2).some(k => k.startsWith("edgeless.")), "over the cap: no per-element entries");
  // a forged clock map past the page cap is dropped (whole-record rule); a task's cap stays 1,024
  const forged = {}; for (let i = 0; i < CF.clkCap("pages") + 5; i++) forged["edgeless.f" + i] = H.encode(T0, 0, "n1"); forged["@"] = T0;
  assert.strictEqual(SM.cleanClk(forged, T0, "pages", { id: "p", updatedAt: T0 }), undefined, "too many entries for a page");
  const taskClk = {}; for (let i = 0; i < 1100; i++) taskClk["f" + i] = H.encode(T0, 0, "n1"); taskClk["@"] = T0;
  assert.strictEqual(SM.cleanClk(taskClk, T0, "tasks", { id: "t", updatedAt: T0 }), undefined, "a task keeps 1,024");
});

ok("OMC-01 property values (cf maps) merge per property on tasks and pages: different properties set on two devices both survive; the newer edit of one property wins; a removal of a seen value wins, an unseen edit beats it; old-format devices converge", () => {
  for (const coll of ["tasks", "pages"]) {
    reset(); const A = device("A"), B = device("B"), O = device("O", { old: true });
    A.edit(coll, "r", r => { r.title = "Dune"; r.cf = { pRating: 4 }; }); A.sync(); B.sync(); O.sync();
    A.edit(coll, "r", r => { r.cf = Object.assign({}, r.cf, { pGenre: "sf" }); });
    B.edit(coll, "r", r => { r.cf = Object.assign({}, r.cf, { pPages: 412, pRating: 5 }); });
    A.sync(); B.sync(); A.sync();
    for (const D of [A, B]) assert.deepStrictEqual(D.get(coll, "r").cf, { pRating: 5, pPages: 412, pGenre: "sf" }, coll + " " + D.name);
    assert.strictEqual(JSON.stringify(A.get(coll, "r")), JSON.stringify(B.get(coll, "r")), coll + ": identical records");
    const c = A.get(coll, "r")._clk; assert.ok(liveClock(c["cf.pGenre"]) && liveClock(c["cf.pPages"]) && c["cf$"] === CF.digest(A.get(coll, "r").cf), coll + ": per-property clocks and digest");
    // removal vs concurrent edit of another property, and remove-vs-unseen-edit of the same property
    A.edit(coll, "r", r => { const cf = Object.assign({}, r.cf); delete cf.pGenre; delete cf.pPages; r.cf = cf; });
    B.edit(coll, "r", r => { r.cf = Object.assign({}, r.cf, { pPages: 500 }); });
    A.sync(); B.sync(); A.sync();
    for (const D of [A, B]) assert.deepStrictEqual(D.get(coll, "r").cf, { pRating: 5, pPages: 500 }, coll + " " + D.name + ": the seen pGenre goes, the unseen edit of pPages survives");
    // an old-format device edits the whole map: it merges as one value, and everyone converges
    O.sync(); O.edit(coll, "r", r => { r.cf = Object.assign({}, r.cf, { pOld: true }); }); O.sync(); A.sync(); B.sync(); O.sync(); A.sync();
    assert.deepStrictEqual(A.get(coll, "r").cf, B.get(coll, "r").cf, coll + ": A and B agree after an old client's edit");
    assert.strictEqual(A.get(coll, "r").cf.pOld, true, coll + ": the old client's value arrives");
  }
  // a copy without cf counts as an empty map; an empty merge result with no entries leaves the field out
  assert.strictEqual(CF.kindOf("tasks", "cf"), "map"); assert.strictEqual(CF.kindOf("pages", "cf"), "map"); assert.strictEqual(CF.kindOf("pages", "props"), "set");
  const st = {}; CF.stamp("tasks", "cf", undefined, { cf: { a: 1 } }, st, H.encode(T0, 0, "n1"), { newId: () => "N", now: T0 });
  assert.ok(liveClock(st["cf.a"]) && st["cf$"] === CF.digest({ a: 1 }), "stamp of a new map");
  assert.strictEqual(CF.described(undefined, undefined), true, "no field, no entries: described");
});

ok("OMC-02 object types and library properties across devices: properties added to a type on two devices both stay, a removal of a seen one wins; option edits merge per option; a type change on one device and a value set on another both survive; old-format devices converge", () => {
  reset(); const A = device("A"), B = device("B"), O = device("O", { old: true });
  A.edit("pages", "ty", r => { Object.assign(r, { otype: "type", title: "Book", layout: "basic", props: ["pA"] }); });
  A.edit("pages", "pS", r => { Object.assign(r, { otype: "prop", title: "Stage", ptype: "select", options: [{ id: "o1", name: "Idea", color: "#888" }] }); });
  A.edit("pages", "obj", r => { Object.assign(r, { title: "Dune", body: "" }); });
  A.sync(); B.sync(); O.sync();
  A.edit("pages", "ty", r => { r.props = r.props.concat(["pB"]); });
  B.edit("pages", "ty", r => { r.props = r.props.filter(x => x !== "pA").concat(["pC"]); r.icon = "📘"; });
  A.edit("pages", "pS", r => { r.options = r.options.concat([{ id: "o2", name: "Done", color: "#2a78d6" }]); });
  B.edit("pages", "pS", r => { r.options = r.options.map(o => (o.id === "o1" ? Object.assign({}, o, { name: "Draft" }) : o)); });
  A.edit("pages", "obj", r => { r.typeId = "ty"; });
  B.edit("pages", "obj", r => { r.cf = { pB: "x" }; });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) {
    assert.deepStrictEqual(D.get("pages", "ty").props, ["pB", "pC"], D.name + ": pB and pC added on two devices stay; pA removed (seen) goes");
    assert.strictEqual(D.get("pages", "ty").icon, "📘", D.name + ": the icon change");
    assert.deepStrictEqual(D.get("pages", "pS").options.map(o => o.name), ["Draft", "Done"], D.name + ": a renamed option and a new option");
    const o = D.get("pages", "obj"); assert.ok(o.typeId === "ty" && o.cf.pB === "x", D.name + ": type change and property value");
  }
  O.sync(); O.edit("pages", "ty", r => { r.plural = "Books"; }); O.sync(); A.sync(); B.sync(); O.sync(); A.sync();
  for (const D of [A, B, O]) assert.strictEqual(JSON.stringify(D.get("pages", "ty")), JSON.stringify(A.get("pages", "ty")), D.name + ": all devices end identical");
  assert.strictEqual(A.get("pages", "ty").plural, "Books");
});

console.log(`crdt-fields.test.js: ${n} checks passed`);
