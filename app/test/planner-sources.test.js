"use strict";
/* node test/planner-sources.test.js — the Microsoft Planner task source of js/integrations/sources.js (GX.SOURCES.planner)
   against a local fake Microsoft Graph (no credentials, no real network). Test ids PLN-xx.
     PLN-01 a sync: my tasks, the plan's tasks and /me together; plan / bucket names and the notes together; every task's
            details read once, at most 8 in flight in a rolling pool (a slow one holds up no batch); the details' ETag kept
            on the item (ref.detailsEtag), with no per-item notes flag on ref.
     PLN-02 a note edit with the details' ETag known: one PATCH (If-Match that ETag), no details GET; a title edit and a
            note edit go out together.
     PLN-03 a stale details ETag: the 412 reads the ETag and tries once more (two PATCHes, one GET); a conflict that
            persists fails after two attempts.
     PLN-04 remove sends the task's ETag; create POSTs once even when the token is refreshed and the call retried.
     PLN-05 notes in the signature as a source-level declaration (SOURCES.planner.sigNotes), and the first-read migration. */
const assert = require("node:assert");
const http = require("node:http");
const GX = require("../js/integrations/sources.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const wait = ms => new Promise(r => setTimeout(r, ms));

/** A fake Graph for Planner: tasks (with details), one plan with buckets. Every request is logged with its start and end
 *  time; delay(path, method) → ms before it answers. */
function fakeGraph({ tasks, plan = "PL1", delay = () => 5, me = "U1", hook = () => null }) {
  const calls = []; let inFlight = 0;
  const details = Object.fromEntries(tasks.map(t => [t.id, { description: t.notes || "", etag: `W/"d-${t.id}-1"` }]));
  const answer = (req, body, url) => {
    const pth = url.pathname.replace(/^\/v1\.0/, ""), m = req.method;
    const hooked = hook(req, pth, body); if (hooked) return hooked;
    if (m === "GET" && pth === "/me") return { json: { id: me } };
    if (m === "GET" && pth === "/me/planner/tasks") return { json: { value: tasks.filter(t => t.assignments[me]) } };
    if (m === "GET" && pth === `/planner/plans/${plan}/tasks`) return { json: { value: tasks } };
    if (m === "GET" && pth === "/me/planner/plans") return { json: { value: [{ id: plan, title: "Launch" }] } };
    if (m === "GET" && pth === `/planner/plans/${plan}/buckets`) return { json: { value: [{ id: "B1", name: "To do" }] } };
    const d = /^\/planner\/tasks\/([^/]+)\/details$/.exec(pth);
    if (d && details[d[1]]) {
      const x = details[d[1]];
      if (m === "GET") return { json: { id: d[1], description: x.description, "@odata.etag": x.etag } };
      if (m === "PATCH") {
        if (req.headers["if-match"] !== x.etag) return { status: 412, json: { error: { message: "precondition failed" } } };
        x.description = JSON.parse(body).description; x.etag = x.etag.replace(/-(\d+)"$/, (s, n) => `-${+n + 1}"`);
        return { status: 204 };
      }
    }
    const t = /^\/planner\/tasks\/([^/]+)$/.exec(pth);
    if (t && (m === "PATCH" || m === "DELETE")) return { status: 204 };
    if (m === "POST" && pth === "/planner/tasks") { const n = Object.assign({ id: "NEW" + (calls.filter(c => c.method === "POST").length - 1), "@odata.etag": 'W/"t-new"' }, JSON.parse(body)); return { status: 201, json: n }; }
    return { status: 404, json: { error: { message: "not found " + pth } } };
  };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", async () => {
      const url = new URL(req.url, "http://x"), c = { method: req.method, path: url.pathname.replace(/^\/v1\.0/, ""), headers: req.headers, body, start: performance.now(), end: 0, peak: ++inFlight };
      calls.push(c);
      await wait(delay(c.path, c.method));
      let r; try { r = answer(req, body, url); } catch (e) { r = { status: 500, json: { error: String(e) } }; }
      c.end = performance.now(); inFlight--;
      res.writeHead(r.status || 200, { "Content-Type": "application/json" });
      res.end(r.json === undefined ? "" : JSON.stringify(r.json));
    });
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok({ base: `http://127.0.0.1:${server.address().port}/v1.0`, calls, details, close: () => new Promise(c => server.close(c)) })));
}
const task = (id, extra = {}) => Object.assign({ id, title: "Task " + id, planId: "PL1", bucketId: "B1", assignments: { U1: {} }, "@odata.etag": `W/"t-${id}"`, createdDateTime: "2026-11-01T09:00:00Z" }, extra);
const overlap = (a, b) => a.start < b.end && b.start < a.end;
const P = base => ({ token: "tok-" + base, graphBase: base, planId: "PL1" });
const o = { fetch: (u, i) => fetch(u, i) };

test("PLN-01 a sync reads in parallel: a rolling pool of 8 details reads, names alongside, the details' ETag kept", async () => {
  const tasks = Array.from({ length: 20 }, (_, i) => task("T" + i, { notes: "note " + i }));
  tasks.push(task("PX", { assignments: {} })); // unassigned, from the plan: left out (includeUnassigned off)
  const g = await fakeGraph({ tasks, delay: (pth, m) => (pth === "/planner/tasks/T0/details" ? 250 : /\/details$/.test(pth) ? 15 : pth.includes("/plans") ? 60 : 30) });
  try {
    const items = await GX.SOURCES.planner.fetch(P(g.base), o);
    assert.strictEqual(items.length, 20);
    const by = p => g.calls.filter(c => c.path === p);
    const det = g.calls.filter(c => /\/details$/.test(c.path));
    assert.strictEqual(det.length, 20, "each task's details once");
    assert.deepStrictEqual(["/me/planner/tasks", "/planner/plans/PL1/tasks", "/me", "/me/planner/plans", "/planner/plans/PL1/buckets"].map(p => by(p).length), [1, 1, 1, 1, 1], "one request each");
    assert.strictEqual(g.calls.length, 25, "no other request: " + g.calls.map(c => c.method + " " + c.path).join(", "));
    // my tasks, the plan's tasks and my id together
    const [a, b, c] = ["/me/planner/tasks", "/planner/plans/PL1/tasks", "/me"].map(p => by(p)[0]);
    assert.ok(overlap(a, b) && overlap(a, c) && overlap(b, c), "the three first reads are in flight together");
    // names and notes together
    assert.ok(det.some(d => overlap(d, by("/me/planner/plans")[0])), "the details reads do not wait for the plan names");
    // a rolling pool: never more than 8 details reads in flight, and the slow one holds up nobody else
    let peak = 0; for (const d of det) peak = Math.max(peak, det.filter(x => x.start <= d.start && x.end > d.start).length);
    assert.strictEqual(peak, 8, "8 details reads in flight at most (and at some point)");
    const slow = by("/planner/tasks/T0/details")[0];
    assert.ok(det.filter(d => d !== slow).every(d => d.start < slow.end), "every other read starts while the slow one is still out (no fixed batches)");
    const t3 = items.find(i => i.key === "T3");
    assert.strictEqual(t3.notes, "note 3");
    assert.strictEqual(t3.ref.detailsEtag, 'W/"d-T3-1"', "the details' ETag rides on ref");
    assert.strictEqual(t3.ref.etag, 'W/"t-T3"');
    assert.ok(!("nt" in t3.ref), "no per-item notes flag on ref");
    assert.strictEqual(t3.ref.plan, "Launch"); assert.strictEqual(t3.ref.bucket, "To do");
  } finally { await g.close(); }
});

test("PLN-01b a task Planner says has no description is not read; a failing details read fails the sync", async () => {
  const g = await fakeGraph({ tasks: [task("A", { hasDescription: false }), task("B")], hook: (req, pth) => (pth === "/planner/tasks/B/details" ? { status: 500, json: { error: { message: "down" } } } : null) });
  try {
    await assert.rejects(GX.SOURCES.planner.fetch(P(g.base), o), e => e.code === "server_unavailable");
    assert.deepStrictEqual(g.calls.filter(c => /\/details$/.test(c.path)).map(c => c.path), ["/planner/tasks/B/details"]);
  } finally { await g.close(); }
});

test("PLN-02 a note edit with the details' ETag known: no details GET; title and note PATCHes go out together", async () => {
  const g = await fakeGraph({ tasks: [task("A", { notes: "old" })], delay: () => 40 });
  try {
    const [item] = await GX.SOURCES.planner.fetch(P(g.base), o);
    const n0 = g.calls.length;
    await GX.SOURCES.planner.update(P(g.base), item, { notes: "new note" }, o);
    const after = g.calls.slice(n0);
    assert.deepStrictEqual(after.map(c => c.method + " " + c.path), ["PATCH /planner/tasks/A/details"], "one PATCH, no GET first");
    assert.strictEqual(after[0].headers["if-match"], 'W/"d-A-1"');
    assert.strictEqual(g.details.A.description, "new note");
    // title + note: both in flight together, each with its own ETag
    const [item2] = await GX.SOURCES.planner.fetch(P(g.base), o);
    const n1 = g.calls.length;
    await GX.SOURCES.planner.update(P(g.base), item2, { title: "Renamed", notes: "again" }, o);
    const w = g.calls.slice(n1);
    assert.deepStrictEqual(w.map(c => c.method + " " + c.path).sort(), ["PATCH /planner/tasks/A", "PATCH /planner/tasks/A/details"]);
    assert.ok(overlap(w[0], w[1]), "the task and details PATCHes run in parallel");
    assert.strictEqual(w.find(c => c.path === "/planner/tasks/A").headers["if-match"], 'W/"t-A"');
    assert.strictEqual(w.find(c => c.path.endsWith("/details")).headers["if-match"], 'W/"d-A-2"');
  } finally { await g.close(); }
});

test("PLN-03 a stale details ETag: the 412 reads it and tries once more; a conflict that persists stops after two attempts", async () => {
  let race = 0;
  const g = await fakeGraph({ tasks: [task("A", { notes: "old" })], hook: (req, pth) => (req.method === "PATCH" && pth.endsWith("/details") && race > 0 ? (race--, { status: 412, json: { error: { message: "changed" } } }) : null) });
  try {
    const [item] = await GX.SOURCES.planner.fetch(P(g.base), o);
    g.details.A.etag = 'W/"d-A-7"'; // edited in Planner since the read
    let n0 = g.calls.length;
    await GX.SOURCES.planner.update(P(g.base), item, { notes: "mine" }, o);
    let w = g.calls.slice(n0);
    assert.deepStrictEqual(w.map(c => c.method + " " + c.path), ["PATCH /planner/tasks/A/details", "GET /planner/tasks/A/details", "PATCH /planner/tasks/A/details"]);
    assert.deepStrictEqual(w.filter(c => c.method === "PATCH").map(c => c.headers["if-match"]), ['W/"d-A-1"', 'W/"d-A-7"']);
    assert.strictEqual(g.details.A.description, "mine");
    // without a known ETag (an item from before ETags were kept): read first, as before
    n0 = g.calls.length;
    await GX.SOURCES.planner.update(P(g.base), Object.assign({}, item, { ref: Object.assign({}, item.ref, { detailsEtag: undefined }) }), { notes: "mine 2" }, o);
    assert.deepStrictEqual(g.calls.slice(n0).map(c => c.method), ["GET", "PATCH"]);
    // persisting conflict: two PATCHes, then the error
    race = 5; n0 = g.calls.length;
    await assert.rejects(GX.SOURCES.planner.update(P(g.base), item, { notes: "x" }, o), e => e.status === 412);
    w = g.calls.slice(n0);
    assert.deepStrictEqual(w.map(c => c.method), ["PATCH", "GET", "PATCH"], "bounded: two attempts");
  } finally { await g.close(); }
});

test("PLN-04 remove sends the task's ETag; create POSTs once when a token refresh retries the call", async () => {
  let refused = 0;
  const g = await fakeGraph({ tasks: [task("A")], hook: (req, pth) => (req.method === "GET" && /^\/planner\/tasks\/NEW\d+\/details$/.test(pth) && req.headers.authorization === "Bearer first" ? (refused++, { status: 401, json: { error: { message: "expired" } } }) : null) });
  try {
    const [item] = await GX.SOURCES.planner.fetch(P(g.base), o);
    await GX.SOURCES.planner.remove(P(g.base), item, o);
    const del = g.calls.find(c => c.method === "DELETE");
    assert.strictEqual(del.headers["if-match"], 'W/"t-A"');
    g.details.NEW0 = { description: "", etag: 'W/"d-new"' };
    const auth = { async with(fn) { try { return await fn("first"); } catch (e) { if (e && e.code === "needs_reauth") return fn("second"); throw e; } } };
    const made = await GX.SOURCES.planner.create(P(g.base), { title: "Brand new", notes: "Bring slides" }, Object.assign({ auth }, o));
    assert.strictEqual(refused, 1, "the first token was refused at the notes step");
    assert.strictEqual(g.calls.filter(c => c.method === "POST").length, 1, "the task is created once");
    assert.strictEqual(made.key, "NEW0"); assert.strictEqual(made.notes, "Bring slides");
    assert.strictEqual(g.details.NEW0.description, "Bring slides");
  } finally { await g.close(); }
});

test("PLN-05 notes in the signature: declared on the source, passed to itemSig / planSource; first read keeps own notes", () => {
  assert.strictEqual(GX.SOURCES.planner.sigNotes, true);
  assert.ok(!GX.SOURCES.mstodo.sigNotes && !GX.SOURCES.github.sigNotes);
  const it = { key: "A", title: "Task", due: null, state: "open", notes: "Theirs", updatedAt: 0, ref: { id: "A", etag: "e" } };
  assert.notStrictEqual(GX.itemSig(it, true), GX.itemSig(Object.assign({}, it, { notes: "Other" }), true), "notes count with sigNotes");
  assert.strictEqual(GX.itemSig(it), GX.itemSig(Object.assign({}, it, { notes: "Other" })), "and not without");
  const linked = sig => ({ id: "t1", title: "Task", notes: "My own", status: "next", updatedAt: 100, ext: { system: "planner", id: "A", sig, updatedAt: 0, syncedAt: 200, state: "open", ref: { id: "A" } } });
  // a link signed with notes (this version): a remote note edit reaches Trellis, with sigNotes taken from the source
  let plan = GX.planSource([it], [linked(GX.itemSig(Object.assign({}, it, { notes: "Before" }), true))], { system: "planner", now: 300 });
  assert.deepStrictEqual(plan.ops.map(x => x.type + ":" + (x.patch && x.patch.notes)), ["update:Theirs"]);
  assert.strictEqual(plan.ops[0].ext.sig, GX.itemSig(it, true));
  // a link stored before the source signed its notes: the first read keeps the task's own notes (migration)
  plan = GX.planSource([it], [linked(GX.itemSig(it))], { system: "planner", now: 300 });
  assert.deepStrictEqual(plan.ops.map(x => x.type + ":" + JSON.stringify(x.patch)), ["update:{}"], "restamped, own notes kept");
  assert.strictEqual(plan.ops[0].ext.sig, GX.itemSig(it, true), "and signed with notes from now on");
  // another source: no notes in the signature, no migration
  plan = GX.planSource([Object.assign({}, it, { updatedAt: 500 })], [Object.assign(linked(GX.itemSig(it)), { ext: Object.assign(linked("").ext, { system: "mstodo", sig: GX.itemSig(it) }) })], { system: "mstodo", now: 600 });
  assert.deepStrictEqual(plan.ops.map(x => x.type + ":" + (x.patch && x.patch.notes)), ["update:Theirs"]);
  // an explicit opts.sigNotes wins over the source's own
  assert.strictEqual(GX.planSource([it], [], { system: "planner", sigNotes: false }).ops[0].ext.sig, GX.itemSig(it));
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { failed++; console.log("FAIL " + name + "\n  " + (e && e.stack || JSON.stringify(e))); }
  }
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
