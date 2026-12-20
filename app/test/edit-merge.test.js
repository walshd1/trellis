/* Open editors and synced changes (round-3 audit fix, docs/benchmarks/FULL-PLANE.md bug 2): lib/crdt-fields.js rebaseText
   and js/sync/edit-merge.js on the real js/core/store.js and js/sync/crdt.js stamper. Each failed before the fix (no rebaseText, no seam).
   EM-01 rebaseText: changes of different blocks both survive (the auditor's trace); the same block: the editor's later
         write wins the block; a block removed on one side and edited on the other stays; a block both sides added once
   EM-02 a stale editor (it cannot show the synced text) saves its whole old text: only the block the user changed is
         written, the merged remote paragraph stays; the stamper sees the rebased value
   EM-03 an editor that shows synced changes takes them in (set) and saves its unsaved changes on top (write); its own
         saves never trigger a take
   Run: node app/test/edit-merge.test.js */
"use strict";
const { timeLimit } = require("./wait-lib.js"); // TST-14
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SM = require("../lib/sync-merge.js");
const CF = require("../lib/crdt-fields.js");
const C = require("../js/sync/crdt.js");

let n = 0;
const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
const T0 = Date.UTC(2026, 10, 21, 12, 0, 0);
function device() {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); Store.commitAtLoad("pages"); Store.commitAtLoad("tasks");
  const m = {}; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  let wall = T0; const c = C.create({ store: Store, meta, now: () => wall }); c.install();
  const box = { Store, TrellisCrdtFields: CF, queueMicrotask, console };
  vm.createContext(box);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/sync/edit-merge.js"), "utf8") + "\n;this.__E = EditMerge;", box);
  return { Store, S, E: box.__E, tick: ms => { wall += ms; } };
}
const tick = () => new Promise(r => setTimeout(r, 0));

ok("EM-01 rebaseText: other blocks survive, the same block takes the editor's text, edit beats removal, a shared add is kept once", () => {
  assert.strictEqual(CF.rebaseText("Intro\n\nMiddle\n\nEnd", "Intro (Alice) more\n\nMiddle\n\nEnd", "Intro (Alice)\n\nMiddle\n\nEnd (Bob)"), "Intro (Alice) more\n\nMiddle\n\nEnd (Bob)", "the auditor's trace: Bob's paragraph stays");
  assert.strictEqual(CF.rebaseText("Intro\n\nMiddle\n\nEnd", "Intro\n\nMiddle alpha\n\nEnd", "Intro\n\nMiddle beta\n\nEnd"), "Intro\n\nMiddle alpha\n\nEnd", "the same block: per-block last writer (the editor's save is the later write)");
  assert.strictEqual(CF.rebaseText("A\n\nB\n\nC", "A\n\nC", "A\n\nB2\n\nC"), "A\n\nB2\n\nC", "removed here, edited there: the edit stays");
  assert.strictEqual(CF.rebaseText("A\n\nB\n\nC", "A\n\nB3\n\nC", "A\n\nC"), "A\n\nB3\n\nC", "edited here, removed there: the edit stays");
  assert.strictEqual(CF.rebaseText("A\n\nB", "A\n\nX\n\nB", "A\n\nX\n\nB"), "A\n\nX\n\nB", "the same block added on both sides is one block");
  assert.strictEqual(CF.rebaseText("# T\n\n- a\n- b\n\nC", "# T\n\n- a\n- b\n- c\n\nC", "# T2\n\n- a\n- b\n\nC"), "# T2\n\n- a\n- b\n- c\n\nC", "a heading changed there, a list item added here");
  assert.strictEqual(CF.rebaseText("x", "x", "y"), "y"); assert.strictEqual(CF.rebaseText("x", "z", "x"), "z");
});

ok("EM-02 a stale editor's save writes only the block the user changed", async () => {
  const d = device();
  const p = { id: "p1", title: "Plan", body: "Intro\n\nMiddle\n\nEnd", updatedAt: 1 };
  d.Store.withOrigin("load", () => d.Store.replaceAll({ pages: { p1: p } }));
  let shown = p.body;
  const h = d.E.track("pages", "p1", "body", { value: p.body, get: () => shown, set: () => { /* an editor that cannot show it */ } });
  // a sync merges Bob's edit of paragraph 3
  d.Store.applyRemote([{ coll: "pages", rec: Object.assign({}, p, { body: "Intro\n\nMiddle\n\nEnd (Bob)", updatedAt: 2 }) }]);
  assert.strictEqual(d.Store.get("pages", "p1").body, "Intro\n\nMiddle\n\nEnd (Bob)");
  assert.strictEqual(h.base, "Intro\n\nMiddle\n\nEnd", "the editor did not show it: its base stays");
  // Alice types in paragraph 1 of the stale editor; the page is saved from it (whole body)
  d.tick(1000); shown = "Intro (Alice)\n\nMiddle\n\nEnd";
  const cur = d.Store.get("pages", "p1"); cur.body = shown; d.Store.put("pages", cur);
  assert.strictEqual(d.Store.get("pages", "p1").body, "Intro (Alice)\n\nMiddle\n\nEnd (Bob)", "Bob's paragraph survives Alice's save");
  assert.strictEqual(JSON.parse(d.Store.committed("pages", "p1")).body, "Intro (Alice)\n\nMiddle\n\nEnd (Bob)", "committed (and stamped) as rebased");
  const st = CF.state("pages", "body", JSON.parse(d.Store.committed("pages", "p1")));
  assert.ok(st && [...st.values()].some(b => b.v === "End (Bob)"), "the block entries describe the rebased body");
  await tick(); h.close();
  assert.strictEqual(d.E.open("pages", "p1"), 0);
});

ok("EM-03 an open editor takes synced text in and saves its unsaved changes on top; its own saves are not taken", async () => {
  const d = device();
  const t = { id: "t1", title: "Task", notes: "One\n\nTwo", updatedAt: 1 };
  d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { t1: t } }));
  let ed = t.notes; const sets = [];
  const h = d.E.track("tasks", "t1", "notes", { value: ed, get: () => ed, set: v => { sets.push(v); ed = v; }, write: v => { const x = d.Store.get("tasks", "t1"); x.notes = v; d.Store.put("tasks", x); } });
  // own save: no take
  d.tick(10); ed = "One!\n\nTwo"; let x = d.Store.get("tasks", "t1"); x.notes = ed; d.Store.put("tasks", x);
  assert.deepStrictEqual(sets, [], "its own save is not taken in"); assert.strictEqual(h.base, "One!\n\nTwo");
  // unsaved typing, then a sync changes the other paragraph
  ed = "One!!\n\nTwo";
  d.Store.applyRemote([{ coll: "tasks", rec: Object.assign({}, d.Store.get("tasks", "t1"), { notes: "One!\n\nTwo (phone)", updatedAt: 5 }) }]);
  assert.deepStrictEqual(sets, ["One!!\n\nTwo (phone)"], "the editor shows the synced paragraph with its unsaved typing kept");
  await tick();
  assert.strictEqual(d.Store.get("tasks", "t1").notes, "One!!\n\nTwo (phone)", "and the unsaved typing is saved on top");
  assert.strictEqual(h.base, "One!!\n\nTwo (phone)");
  h.close();
});

ok("EM-04 a page over the block merge's limit (red-team R10-04): a synced edit of another paragraph is never written over", async () => {
  const N = 501, paras = Array.from({ length: N }, (_, i) => "Paragraph " + i), join = a => a.join("\n\n");
  assert.strictEqual(CF.rebaseText(join(paras), "x", "y"), null, "premise: rebaseText gives up over MAX_ITEMS blocks");
  // the PoC: an open editor that shows synced text, unsaved typing in paragraph 0, Bob's synced edit of the last paragraph
  const d = device();
  const p = { id: "p1", title: "Handbook", body: join(paras), updatedAt: 1 };
  d.Store.withOrigin("load", () => d.Store.replaceAll({ pages: { p1: p } }));
  let ed = p.body;
  d.E.track("pages", "p1", "body", { value: ed, get: () => ed, set: v => { ed = v; }, write: v => { const x = d.Store.get("pages", "p1"); x.body = v; d.Store.put("pages", x); } });
  ed = ed.replace("Paragraph 0", "Paragraph 0 (Alice typing)");
  const remote = paras.slice(); remote[N - 1] += " (Bob's synced edit)";
  d.Store.applyRemote([{ coll: "pages", rec: Object.assign({}, p, { body: join(remote), updatedAt: 2 }) }]);
  await tick();
  const body = d.Store.get("pages", "p1").body;
  assert.ok(/Bob's synced edit/.test(body) && /Alice typing/.test(body), "both edits survive: " + body.slice(0, 60) + " … " + body.slice(-60));
  assert.strictEqual(ed, body, "the editor shows the merged text");
  // a stale editor (cannot show synced text) saves its whole old text: only its paragraph is written
  const d2 = device(); d2.Store.withOrigin("load", () => d2.Store.replaceAll({ pages: { p1: Object.assign({}, p) } }));
  let shown = p.body; d2.E.track("pages", "p1", "body", { value: shown, get: () => shown, set: () => {} });
  d2.Store.applyRemote([{ coll: "pages", rec: Object.assign({}, p, { body: join(remote), updatedAt: 2 }) }]);
  d2.tick(1000); shown = p.body.replace("Paragraph 3", "Paragraph 3 (Alice)"); const cur = d2.Store.get("pages", "p1"); cur.body = shown; d2.Store.put("pages", cur);
  const b2 = d2.Store.get("pages", "p1").body;
  assert.ok(/Bob's synced edit/.test(b2) && /Paragraph 3 \(Alice\)/.test(b2), "the stale editor's save keeps Bob's paragraph");
  // both changed the same paragraph: neither is lost, the person is told
  const E = d.E; const c0 = E.test.conflicts;
  const both = E.rebase(join(paras), join(paras).replace("Paragraph 7", "Paragraph 7 mine"), join(paras).replace("Paragraph 7", "Paragraph 7 theirs"));
  assert.ok(both.includes("Paragraph 7 theirs") && both.includes("Paragraph 7 mine") && E.test.conflicts === c0 + 1, "same paragraph: both versions kept, one conflict noted");
  // the line merge on its own: no size cap, either order, same-place insertions refused
  assert.strictEqual(E.lineMerge("a\nb\nc", "a2\nb\nc", "a\nb\nc3"), "a2\nb\nc3");
  assert.strictEqual(E.lineMerge("a\nb\nc", "a\nb\nc3", "a2\nb\nc"), "a2\nb\nc3");
  assert.strictEqual(E.lineMerge("a\nb", "a\nX\nb", "a\nY\nb"), null);
  assert.strictEqual(E.lineMerge("a\nb\nc", "a\nB\nc", "a\nB2\nc"), null);
  const big = Array.from({ length: 20000 }, (_, i) => "L" + i); const t0 = Date.now();
  const bm = big.slice(); bm[5] = "mine"; const bc = big.slice(); bc[19990] = "theirs";
  const r = E.lineMerge(big.join("\n"), bm.join("\n"), bc.join("\n"));
  assert.ok(r && r.includes("mine") && r.includes("theirs") && Date.now() - t0 < timeLimit(500), "20 000 lines merge quickly");
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`edit-merge.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
