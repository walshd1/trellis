"use strict";
/* node app/test/google-tasks.test.js — Google Tasks two-way sync engine (js/integrations/google-tasks.js GTasks) against the local
   fake Google OAuth + Tasks API (test/fixtures/fake-google.js), with a small in-memory Trellis side. Test ids HGT-Uxx. No
   real network, no real accounts.
   HGT-U01 due mapping (date only; a Trellis time of day is kept) and the fake's scope rule (a calendar-only token is refused)
   HGT-U02 initial import, push of create / edit / complete / delete, pull of remote edits, completion and deletes
   HGT-U03 subtasks both ways (one level in Google), order both ways
   HGT-U04 conflicts: newest wins, the losing version goes to the activity; delete vs later edit
   HGT-U06 a cut-off listing is an error; tasks trashed with their project to stay in Google stay; a list without its project
   HGT-U05 import-only mode never writes to Google; incremental pulls use updatedMin with showDeleted / showHidden */
const assert = require("node:assert");
const GX = require("../js/integrations/sources.js");
const GTasks = require("../js/integrations/google-tasks.js");
const createFakeGoogle = require("./fixtures/fake-google.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);

/** A tiny Trellis for the engine: tasks by id with subtask relations, activity and Trash. */
function makeApp() {
  const S = {}; let nid = 0; let clock = Date.now();
  const tick = () => (clock = Math.max(clock + 1, Date.now()));
  const parentOf = t => { const r = (t.relations || []).find(x => x.kind === "parenttask" && S[x.taskId] && !S[x.taskId].deletedAt); return r ? r.taskId : null; };
  const rel = (a, b, on) => { const A = S[a], B = S[b]; A.relations = A.relations.filter(r => !(r.taskId === b && r.kind === "subtask")); B.relations = B.relations.filter(r => !(r.taskId === a && r.kind === "parenttask")); if (on) { A.relations.push({ kind: "subtask", taskId: b }); B.relations.push({ kind: "parenttask", taskId: a }); } };
  const apply = {
    tasks: () => Object.values(S), get: id => S[id], parent: id => (S[id] ? parentOf(S[id]) : null),
    create: f => { const t = Object.assign({ id: "t" + (++nid), title: "", notes: "", status: "next", projectId: null, due: null, relations: [], activity: [], createdAt: tick(), updatedAt: clock }, f); S[t.id] = t; return t; },
    patch: (id, p) => Object.assign(S[id], p, { updatedAt: tick() }),
    complete: id => Object.assign(S[id], { status: "done", updatedAt: tick() }),
    reopen: id => Object.assign(S[id], { status: "next", updatedAt: tick() }),
    trash: id => Object.assign(S[id], { deletedAt: tick(), updatedAt: clock }),
    setMap: (id, m) => { if (m) S[id].gxTasks = m; else delete S[id].gxTasks; S[id].updatedAt = tick(); },
    setParent: (id, pid) => { const old = parentOf(S[id]); if (old) rel(old, id, false); if (pid) rel(pid, id, true); S[id].updatedAt = tick(); },
    setOrder: (id, n) => { S[id].order = n; S[id].updatedAt = tick(); },
    log: (id, field, from, to) => S[id].activity.push({ field, from, to }),
  };
  /** A local edit made "now" (later than anything Google has). */
  const edit = (id, p) => Object.assign(S[id], p, { updatedAt: tick() + 5000 });
  return { S, apply, edit, rel, byTitle: t => Object.values(S).find(x => x.title === t) };
}
/** The fake with one signed-in account holding scope; → {g, auth, adapter}. */
async function setup(scope = "https://www.googleapis.com/auth/tasks") {
  const g = await createFakeGoogle();
  const p = await GX.pkcePair(); const redirectUri = "http://127.0.0.1/app/index.html";
  const url = GX.authUrl("google", { clientId: g.clientId, redirectUri, challenge: p.challenge, state: p.state, endpoint: g.base + "/o/oauth2/v2/auth", scope });
  const back = new URL((await fetch(url, { redirect: "manual" })).headers.get("location"));
  const tok = await GX.exchangeCode(fetch, "google", { clientId: g.clientId, code: back.searchParams.get("code"), verifier: p.verifier, redirectUri, tokenUrl: g.base + "/token" });
  const auth = GX.makeAuth(Object.assign({ clientId: g.clientId, tokenUrl: g.base + "/token" }, tok), { fetch, provider: "google" });
  return { g, tok, auth, adapter: GTasks.restAdapter({ fetch, auth, base: g.base + "/tasks/v1" }) };
}

test("HGT-U01 due mapping keeps a Trellis time of day; a calendar-only token can't reach the Tasks API", async () => {
  assert.strictEqual(GTasks.dueIn("2026-12-05T00:00:00.000Z", null), "2026-12-05");
  assert.strictEqual(GTasks.dueIn("2026-12-05T00:00:00.000Z", "2026-12-05T14:30"), "2026-12-05T14:30");
  assert.strictEqual(GTasks.dueIn("2026-12-07T00:00:00.000Z", "2026-12-05T14:30"), "2026-12-07T14:30", "a new date keeps the time");
  assert.strictEqual(GTasks.dueIn(null, "2026-12-05"), null);
  assert.strictEqual(GTasks.dueOut("2026-12-05T14:30"), "2026-12-05T00:00:00.000Z");
  const { g, tok, adapter } = await setup("https://www.googleapis.com/auth/calendar.events");
  try {
    assert.strictEqual(tok.scope, "https://www.googleapis.com/auth/calendar.events", "the granted scope is kept with the tokens");
    g.addList("Mine", "L1");
    await assert.rejects(adapter.lists(), e => e && e.code === "forbidden" && /insufficient/i.test(e.message));
  } finally { await g.close(); }
});

test("HGT-U02 import, push create / edit / complete / delete, pull edits / completion / delete", async () => {
  const { g, adapter } = await setup();
  try {
    const L = g.addList("Errands", "L1");
    const a = g.addTask(L, { title: "Buy milk", notes: "2 litres", due: "2026-12-05T00:00:00.000Z" });
    g.addTask(L, { title: "Old done", status: "completed" });
    const app = makeApp(); const cfg = { lists: { [L]: { on: true, target: "P1" } } };
    const run = async () => { const r = await GTasks.run({ adapter, cfg, apply: app.apply }); Object.entries(r.cursors).forEach(([id, c]) => Object.assign(cfg.lists[id], c)); assert.deepStrictEqual(r.errors, []); return r; };
    let r = await run();
    assert.strictEqual(r.imported, 1, JSON.stringify(r));
    const milk = app.byTitle("Buy milk");
    assert.ok(milk && milk.notes === "2 litres" && milk.due === "2026-12-05" && milk.projectId === "P1" && milk.status === "next" && milk.gxTasks.id === a.id);
    assert.ok(!app.byTitle("Old done"), "completed Google tasks are not imported");
    // nothing changed → no writes
    const writes = () => g.state.calls.filter(c => c.method !== "GET").length; const w0 = writes();
    r = await run(); assert.strictEqual(writes(), w0, "a quiet run writes nothing");
    assert.ok(/updatedMin=/.test(g.state.calls.filter(c => c.method === "GET" && /\/lists\/L1\/tasks$/.test(c.path)).pop().search), "the second run is incremental");
    // created here → pushed; edited here (time kept locally) → pushed
    const t2 = app.apply.create({ title: "Post parcel", projectId: "P1", due: "2026-12-06T09:30", notes: "at 9" });
    app.edit(milk.id, { title: "Buy oat milk", due: "2026-12-08T17:00" });
    r = await run(); assert.strictEqual(r.created, 1); assert.strictEqual(r.updatedRemote, 1, JSON.stringify(r));
    const gp = g.state.tasks.get(app.S[t2.id].gxTasks.id);
    assert.ok(gp.title === "Post parcel" && gp.due === "2026-12-06T00:00:00.000Z" && gp.notes === "at 9" && gp.status === "needsAction");
    assert.ok(g.state.tasks.get(a.id).title === "Buy oat milk" && g.state.tasks.get(a.id).due === "2026-12-08T00:00:00.000Z");
    assert.strictEqual(app.S[milk.id].due, "2026-12-08T17:00", "the Trellis time stays");
    // completed here → completed there; trashed here → deleted there
    app.edit(t2.id, { status: "done" }); r = await run();
    assert.strictEqual(g.state.tasks.get(gp.id).status, "completed");
    app.edit(t2.id, { deletedAt: Date.now() }); r = await run();
    assert.strictEqual(r.deletedRemote, 1); assert.ok(g.state.tasks.get(gp.id).deleted && !app.S[t2.id].gxTasks);
    // remote edits come back (fields Google lacks stay); remote completion; remote delete → Trash
    app.S[milk.id].priority = 3; app.S[milk.id].tags = ["shop"];
    g.later(10000); g.editTask(a.id, { title: "Buy milk (oat)", due: "2026-12-09T00:00:00.000Z", notes: "1 litre" });
    r = await run(); assert.strictEqual(r.updatedLocal, 1, JSON.stringify(r));
    let m = app.S[milk.id]; assert.ok(m.title === "Buy milk (oat)" && m.due === "2026-12-09T17:00" && m.notes === "1 litre" && m.priority === 3 && m.tags[0] === "shop", JSON.stringify(m));
    g.later(10000); g.editTask(a.id, { status: "completed" }); await run(); assert.strictEqual(app.S[milk.id].status, "done");
    g.later(10000); g.editTask(a.id, { status: "needsAction" }); await run(); assert.strictEqual(app.S[milk.id].status, "next");
    const b = g.addTask(L, { title: "Return books" }); await run();
    const books = app.byTitle("Return books"); assert.ok(books && books.gxTasks.id === b.id);
    g.later(10000); g.deleteTask(b.id); r = await run();
    assert.strictEqual(r.deletedLocal, 1); assert.ok(app.S[books.id].deletedAt && !app.S[books.id].gxTasks, "deleted in Google → Trellis Trash");
  } finally { await g.close(); }
});

test("HGT-U03 subtasks both ways (one level in Google) and order both ways", async () => {
  const { g, adapter } = await setup();
  try {
    const L = g.addList("Home", "L1");
    const p = g.addTask(L, { title: "Paint room" });
    const k1 = g.addTask(L, { title: "Buy paint" }, { parent: p.id });
    const k2 = g.addTask(L, { title: "Tape edges" }, { parent: p.id, previous: k1.id });
    const app = makeApp(); const cfg = { lists: { [L]: { on: true, target: "" } } };
    const run = async () => { const r = await GTasks.run({ adapter, cfg, apply: app.apply }); Object.entries(r.cursors).forEach(([id, c]) => Object.assign(cfg.lists[id], c)); assert.deepStrictEqual(r.errors, []); return r; };
    await run();
    const P = app.byTitle("Paint room"), K1 = app.byTitle("Buy paint"), K2 = app.byTitle("Tape edges");
    assert.strictEqual(P.status, "inbox", "an Inbox list imports into the Inbox");
    assert.strictEqual(app.apply.parent(K1.id), P.id); assert.strictEqual(app.apply.parent(K2.id), P.id);
    const before = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.createdAt - b.createdAt;
    assert.ok(before(K1, K2) < 0, "Google's order: " + K1.order + " " + K2.order);
    // a subtask made here → nested there; a grandchild here → under the top linked ancestor there
    const K3 = app.apply.create({ title: "Move furniture", status: "inbox" }); app.apply.setParent(K3.id, P.id);
    const G1 = app.apply.create({ title: "Sofa", status: "inbox" }); app.apply.setParent(G1.id, K3.id);
    await run();
    assert.strictEqual(g.state.tasks.get(app.S[K3.id].gxTasks.id).parent, p.id);
    assert.strictEqual(g.state.tasks.get(app.S[G1.id].gxTasks.id).parent, p.id, "flattened to one level");
    // un-nested in Google → un-nested here
    g.later(10000); g.editTask(k2.id, {}, { parent: null });
    await run(); assert.strictEqual(app.apply.parent(K2.id), null);
    // reorder here → moved there
    app.edit(K3.id, { order: -1 });
    const r = await run(); assert.ok(r.moved >= 1, JSON.stringify(r));
    const kids = [...g.state.tasks.values()].filter(t => t.parent === p.id && !t.deleted).sort((a, b) => a.position.localeCompare(b.position)).map(t => t.title);
    assert.strictEqual(kids[0], "Move furniture", JSON.stringify(kids));
    // reorder in Google → order here
    g.later(10000); g.editTask(k1.id, {}, { parent: p.id, previous: app.S[G1.id].gxTasks.id });
    await run();
    const loc = [K1, K3, G1].map(t => app.S[t.id]).filter(t => app.apply.parent(t.id) === P.id || t.id === G1.id);
    assert.ok(app.S[K1.id].order > app.S[G1.id].order, "Buy paint now after Sofa: " + JSON.stringify(loc.map(t => [t.title, t.order])));
  } finally { await g.close(); }
});

test("HGT-U04 conflicts: newest wins, the loser goes to the activity; an edit after a remote delete brings it back", async () => {
  const { g, adapter } = await setup();
  try {
    const L = g.addList("Work", "L1");
    const x = g.addTask(L, { title: "Report" }); const y = g.addTask(L, { title: "Slides" }); const z = g.addTask(L, { title: "Budget" });
    const app = makeApp(); const cfg = { lists: { [L]: { on: true, target: "W" } } };
    const run = async () => { const r = await GTasks.run({ adapter, cfg, apply: app.apply }); Object.entries(r.cursors).forEach(([id, c]) => Object.assign(cfg.lists[id], c)); return r; };
    await run();
    const R = app.byTitle("Report"), Sl = app.byTitle("Slides"), B = app.byTitle("Budget");
    // Report: edited here first, then in Google later → Google wins
    Object.assign(app.S[R.id], { title: "Report v2 (here)", updatedAt: Date.now() });
    g.later(60000); g.editTask(x.id, { title: "Report v2 (Google)" });
    // Slides: edited in Google, then here later → Trellis wins
    g.editTask(y.id, { title: "Slides (Google)" });
    app.edit(Sl.id, { title: "Slides (here)" }); app.S[Sl.id].updatedAt = Date.now() + 3600e3;
    let r = await run();
    assert.strictEqual(r.conflicts, 2, JSON.stringify(r));
    assert.strictEqual(app.S[R.id].title, "Report v2 (Google)");
    assert.ok(app.S[R.id].activity.some(a => /lost the conflict/.test(a.from) && /Report v2 \(here\)/.test(a.from)), JSON.stringify(app.S[R.id].activity));
    assert.strictEqual(g.state.tasks.get(y.id).title, "Slides (here)");
    assert.ok(app.S[Sl.id].activity.some(a => /Slides \(Google\)/.test(a.from)));
    // Budget: deleted in Google, edited here afterwards → put back in Google
    g.deleteTask(z.id); app.edit(B.id, { title: "Budget 2027" }); app.S[B.id].updatedAt = Date.now() + 7200e3;
    r = await run();
    assert.ok(!app.S[B.id].deletedAt && app.S[B.id].gxTasks.id !== z.id && g.state.tasks.get(app.S[B.id].gxTasks.id).title === "Budget 2027", JSON.stringify(r));
  } finally { await g.close(); }
});

test("HGT-U06 a cut-off listing is an error; kept tasks stay in Google; a list whose project is gone takes and gives nothing new", async () => {
  const more = { ok: true, status: 200, headers: new Headers(), text: async () => '{"items":[],"nextPageToken":"x"}', json: async () => ({ items: [], nextPageToken: "x" }) };
  await assert.rejects(GTasks.restAdapter({ fetch: async () => more, auth: { with: fn => fn("t") } }).tasks("L"), e => e.code === "incomplete");
  const { g, adapter } = await setup();
  try {
    const L = g.addList("Errands", "L1"); g.addTask(L, { title: "Stay" }); g.addTask(L, { title: "Go" });
    const app = makeApp(), run = l => GTasks.run({ adapter, cfg: { lists: { [L]: Object.assign({ on: true, target: "P1" }, l) } }, apply: app.apply });
    await run();
    const stay = app.byTitle("Stay"), go = app.byTitle("Go");
    app.edit(stay.id, { deletedAt: 1, trashedWith: "P1" }); stay.gxTasks.keep = "P1"; app.edit(go.id, { deletedAt: 1, trashedWith: "P1" });
    g.addTask(L, { title: "New there" }); app.apply.create({ title: "New here", projectId: "P1" });
    const r = await run({ noNew: true });
    assert.deepStrictEqual([r.deletedRemote, r.imported, r.created], [1, 0, 0], JSON.stringify(r));
    assert.ok(stay.gxTasks, "the kept task keeps its link, so it is not imported again");
    const left = (await adapter.tasks(L)).filter(x => !x.deleted).map(x => x.title).sort();
    assert.deepStrictEqual(left, ["New there", "Stay"]);
  } finally { await g.close(); }
});

test("HGT-U05 import-only mode never writes to Google; pulls are incremental with deleted and hidden tasks", async () => {
  const { g, adapter } = await setup();
  try {
    const L = g.addList("Read", "L1");
    const a = g.addTask(L, { title: "Dune" });
    const app = makeApp(); const cfg = { direction: "import", lists: { [L]: { on: true, target: "" } } };
    const run = async () => { const r = await GTasks.run({ adapter, cfg, apply: app.apply }); Object.entries(r.cursors).forEach(([id, c]) => Object.assign(cfg.lists[id], c)); assert.deepStrictEqual(r.errors, []); return r; };
    await run();
    const D = app.byTitle("Dune");
    app.apply.create({ title: "Local only", status: "inbox" }); app.edit(D.id, { title: "Dune (local)" });
    const w0 = g.state.calls.filter(c => c.method !== "GET").length;
    await run();
    assert.strictEqual(g.state.calls.filter(c => c.method !== "GET").length, w0, "no writes in import-only mode");
    assert.strictEqual(app.S[D.id].title, "Dune (local)", "a local edit is kept until Google changes");
    g.later(10000); g.editTask(a.id, { title: "Dune Messiah" }); await run();
    assert.strictEqual(app.S[D.id].title, "Dune Messiah", "Google's change wins in import-only mode");
    app.edit(D.id, { deletedAt: Date.now() }); await run();
    assert.ok(!g.state.tasks.get(a.id).deleted, "trashing here does not delete in Google");
    const last = g.state.calls.filter(c => c.method === "GET" && /\/lists\/L1\/tasks$/.test(c.path)).pop();
    const q = new URLSearchParams(last.search);
    assert.ok(q.get("updatedMin") && q.get("showDeleted") === "true" && q.get("showHidden") === "true" && q.get("showCompleted") === "true", last.search);
    assert.strictEqual(app.apply.tasks().filter(t => t.title === "Dune Messiah").length, 1, "not imported twice");
  } finally { await g.close(); }
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok - " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + (e && e.stack || e)); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
