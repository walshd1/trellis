/* Unit tests for the data-safety parts of the round-2 fixes (js/core/storage.js db write journal, js/core/parse.js changes).
   Run: node test/fixes-data.test.js */
"use strict";
const assert = require("node:assert");
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); console.log("  ok - " + m); };

/* ---------- fake localStorage + claude db ---------- */
const LS = {}; global.localStorage = { getItem: k => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); }, removeItem: k => { delete LS[k]; } };
const TS = require("../js/core/storage.js");
function fakeDb(remote, { hang = false } = {}) {
  const writes = [];
  const docRef = (path, coll, id) => ({ path, set: d => { writes.push(["set", path, d]); if (coll) coll[id] = d; return hang ? new Promise(() => {}) : Promise.resolve(); }, delete: () => { writes.push(["del", path]); if (coll) delete coll[id]; return hang ? new Promise(() => {}) : Promise.resolve(); } });
  const col = (base, coll) => ({ doc: id => docRef(base + "/" + id, coll, id), onSnapshot: cb => setTimeout(() => cb({ docs: Object.keys(coll).map(id => ({ id, data: () => coll[id] })) }), 0) });
  const db = { doc: path => {
    if (path.endsWith("/ws")) return { collection: name => col(path + "/" + name, name === "tasks" ? remote.tasks : remote.projects) };
    return Object.assign(docRef(path), { onSnapshot: cb => setTimeout(() => cb({ exists: false }), 0) });
  } };
  return { db, writes };
}

(async () => {
  /* FD-U01: a task write that never got acknowledged is journaled on flush() and re-sent on the next load */
  const remote = { tasks: { old: { id: "old", title: "Old", updatedAt: 5 } }, projects: {} };
  const a = fakeDb(remote, { hang: true });
  const s1 = TS.ClaudeDbStorage({ db: a.db, uid: "u1" });
  await s1.init();
  s1.putTask({ id: "new1", title: "Captured just before close", updatedAt: 100 });
  s1.flush(); // pagehide
  const j = JSON.parse(LS["trellis-db-journal-v1:u1"] || "{}");
  ok(Object.values(j).some(e => e.id === "new1" && e.data && e.data.title === "Captured just before close"), "FD-U01: unacknowledged write is in the localStorage journal after flush()");
  const remote2 = { tasks: { old: { id: "old", title: "Old", updatedAt: 5 } }, projects: {} }; // the write never reached the db
  const b = fakeDb(remote2);
  const s2 = TS.ClaudeDbStorage({ db: b.db, uid: "u1" });
  const st = await s2.init();
  ok(st.tasks.new1 && st.tasks.new1.title === "Captured just before close", "FD-U01: the next load shows the journaled task");
  ok(b.writes.some(w => w[0] === "set" && /tasks\/new1$/.test(w[1])), "FD-U01: and re-sends it to the db");
  await new Promise(r => setTimeout(r, 1100));
  ok(!LS["trellis-db-journal-v1:u1"], "FD-U01: the journal empties once the db acknowledged the write");

  /* FD-U02: a journaled write older than what the db has is not replayed */
  LS["trellis-db-journal-v1:u2"] = JSON.stringify({ "data/users/u2/ws/tasks/x": { c: "t", id: "x", data: { id: "x", title: "stale", updatedAt: 1 }, at: 1, seq: 3 } });
  const c = fakeDb({ tasks: { x: { id: "x", title: "newer elsewhere", updatedAt: 50 } }, projects: {} });
  const s3 = TS.ClaudeDbStorage({ db: c.db, uid: "u2" }); const st3 = await s3.init();
  ok(st3.tasks.x.title === "newer elsewhere" && !c.writes.length, "FD-U02: a newer stored copy wins over an old journal entry");

  /* FD-U03: localStorage backend flush() writes synchronously */
  let state = { tasks: { a: { id: "a", title: "A" } }, projects: {}, settings: {} };
  const ls = TS.LocalStorageStorage({ getState: () => state });
  delete LS[TS.LS_KEY]; ls.putTask(state.tasks.a); ok(!LS[TS.LS_KEY], "FD-U03: local writes are debounced");
  ls.flush(); ok(JSON.parse(LS[TS.LS_KEY]).tasks.a.title === "A", "FD-U03: flush() writes them at once");

  /* FD-U04: parse — Mindwtr +NewProject, TickTick #tag search, Todoist overdue includes a past planned date */
  const { QuickAdd, Filter } = require("../js/core/parse.js");
  const now = new Date("2026-11-16T10:00:00");
  const r = QuickAdd.parse("Call vendor +HomeReno", { mode: "mindwtr", now, projects: [] });
  ok(r.title === "Call vendor" && r.newProjectName === "HomeReno", "FD-U04: Mindwtr +Name for a missing project names a new project");
  const r2 = QuickAdd.parse("Call vendor +HomeReno", { mode: "todoist", now, projects: [] });
  ok(!r2.newProjectName, "FD-U04: Todoist style keeps + for people (no project created)");
  const projects = { p1: { name: "Travel" } };
  const tTag = { id: "1", title: "Pack", status: "next", tags: ["travel"], contexts: [] }, tProj = { id: "2", title: "Book", status: "next", tags: [], contexts: [], projectId: "p1" };
  const tt = Filter.search("#travel", { now, projects, mode: "ticktick" });
  ok(tt.test(tTag) && !tt.test(tProj), "FD-U04: TickTick style: #travel in search matches the tag, not the project");
  const tl = Filter.search("~Travel", { now, projects, mode: "ticktick" });
  ok(tl.test(tProj) && !tl.test(tTag), "FD-U04: TickTick style: ~Travel matches the list (project)");
  const past = { id: "3", title: "Date passed", status: "next", tags: [], contexts: [], planned: "2026-11-14" };
  ok(Filter.search("overdue", { now, mode: "todoist" }).test(past), "FD-U04: Todoist style: overdue includes a passed planned date");
  ok(!Filter.search("overdue", { now, mode: "mindwtr" }).test(past), "FD-U04: other styles: overdue is about deadlines only");
  ok(Filter.search("overdue", { now, mode: "mindwtr", plannedOverdue: true }).test(past), "FD-U04: the setting turns it on in any style");

  /* FD-U05: Engine.tagDropped — a task is unavailable only when all its tags/contexts are dropped */
  const Engine = require("../js/core/engine.js");
  const set = { tagDropped: { old: true, "@errands": true } };
  ok(Engine.tagDropped({ tags: ["old"], contexts: [] }, set) && Engine.tagHeld({ tags: ["old"], contexts: [] }, set), "FD-U05: only dropped tags → unavailable");
  ok(Engine.tagDropped({ tags: [], contexts: ["errands/shop"] }, set), "FD-U05: a dropped context drops its sub-contexts");
  ok(!Engine.tagDropped({ tags: ["old", "work"], contexts: [] }, set), "FD-U05: one active tag keeps the task available");
  ok(!Engine.tagDropped({ tags: [], contexts: [] }, set), "FD-U05: untagged tasks are unaffected");

  console.log(`\n${n} passed`);
})().catch(e => { console.error("FAIL " + e.message); process.exit(1); });
