"use strict";
/* Residuals of the server data path: the cost of a small write to a large library (SRV-DATA-01) and which records make a
   shared space's attachment readable (SRV-SPACES-03). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startApp, startSpaces, task } = require("./helpers");
const { Store } = require("../src/store");

const pad36 = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
const hlc = (ms, node, ctr = 0) => pad36(ms, 9) + pad36(ctr, 4) + node;
const clocked = (base, node, ms) => { const clk = { "@": ms }; Object.keys(base).forEach(k => { if (!["id", "updatedAt", "createdAt"].includes(k)) clk[k] = hlc(ms, node); }); return Object.assign({}, base, { updatedAt: ms, createdAt: ms - 10, _clk: clk }); };
const plainSnap = (c = {}) => ({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: c.tasks || {}, projects: c.projects || {}, pages: c.pages || {}, settings: {}, tombstones: {} });
const median = xs => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const ms = t0 => Number(process.hrtime.bigint() - t0) / 1e6;

describe("SRV-DATA-01: a small write costs what it changes", () => {
  let h;
  const N = 45000;
  before(async () => { h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }); });
  after(() => h && h.close());

  test("SRV-DATA-01: a small write to a 45,000-task library does not parse, serialise and diff the whole library", { timeout: 240000 }, async t => {
    const pad = "x".repeat(900); const tasks = {};
    for (let i = 0; i < N; i++) tasks["t" + i] = { id: "t" + i, title: "task " + i, notes: pad, status: "next", contexts: ["c"], tags: ["a"], updatedAt: 1000, createdAt: 1, deletedAt: null };
    const big = plainSnap({ tasks });
    let r = await h.api("PUT", "/v1/data?delta=abc:0", { body: big });
    assert.equal(r.status, 200, r.text);
    // the machine's speed: one parse and one serialisation of the stored library (what every write cost before, several
    // times over: read, parse, serialise, hash, and a diff of every record for the delta log)
    const text = JSON.stringify(big); const base = [];
    for (let k = 0; k < 3; k++) { const t0 = process.hrtime.bigint(); JSON.stringify(JSON.parse(text)); base.push(ms(t0)); }
    const unit = median(base);
    // and the disk's: one write and fsync of the same bytes beside the server's data (every write still stores the whole
    // file; on a runner whose disk is slow that, not the parsing, sets the time, so it is not counted against the code)
    const probe = path.join(h.dataDir, "_probe.tmp"); const disk = [];
    for (let k = 0; k < 3; k++) { const t0 = process.hrtime.bigint(); const fd = fs.openSync(probe, "w"); fs.writeSync(fd, text); fs.fsyncSync(fd); fs.closeSync(fd); disk.push(ms(t0)); }
    fs.rmSync(probe, { force: true }); const io = median(disk);
    const timed = async (label, fn) => {
      const xs = [];
      for (let k = 0; k < 5; k++) { const t0 = process.hrtime.bigint(); const res = await fn(k); xs.push(ms(t0)); assert.ok(res.status < 300, label + " " + res.status + " " + res.text); }
      return { label, ms: median(xs) };
    };
    const runs = [
      await timed("snapshot upload of one task", k => h.api("PUT", "/v1/data", { body: plainSnap({ tasks: { ["n" + k]: { id: "n" + k, title: "new", status: "next", updatedAt: Date.now(), createdAt: 2, deletedAt: null } } }) })),
      await timed("REST create", k => h.api("POST", "/v1/tasks", { body: { title: "rest " + k } })),
      await timed("REST edit", k => h.api("PATCH", "/v1/tasks/t7", { body: { title: "edited " + k } })),
      await timed("delta push of one record", k => h.api("POST", "/v1/delta", { body: { v: 1, node: "abc", epoch: r.json.delta.epoch, vector: {}, full: [{ coll: "tasks", id: "d" + k, rec: { id: "d" + k, title: "delta", status: "next", updatedAt: Date.now(), createdAt: 3, deletedAt: null } }] } })),
      await timed("delta pull", () => h.api("POST", "/v1/delta", { body: { v: 1, node: "abc", epoch: r.json.delta.epoch, vector: {} } })),
    ];
    t.diagnostic(`parse + serialise ${unit.toFixed(0)} ms; write + fsync ${io.toFixed(0)} ms; ` + runs.map(x => `${x.label} ${x.ms.toFixed(0)} ms`).join(", "));
    // before: about five times the unit per write; now about one (the whole file is still written, fsynced and hashed)
    for (const x of runs) assert.ok(x.ms < unit * 2.5 + io * 2, `${x.label}: ${x.ms.toFixed(0)} ms per write, one parse + serialisation of the library takes ${unit.toFixed(0)} ms, one write + fsync of it ${io.toFixed(0)} ms`);
    // and the library is intact: every write landed, nothing else changed
    const d = await h.api("GET", "/v1/data");
    assert.equal(Object.keys(d.json.tasks).length, N + 5 + 5 + 5); assert.ok(d.json.tasks.d4);
    assert.equal(d.json.tasks.t7.title, "edited 4"); assert.equal(d.json.tasks.t44999.notes, pad); assert.ok(d.json.tasks.n4);
    assert.equal(d.headers.get("etag"), (await h.api("GET", "/v1/data")).headers.get("etag"));
  });
});

describe("SRV-DATA-01: the in-memory library copy", () => {
  const snap = () => plainSnap({ tasks: { a: task("a", "A"), b: task("b", "B", { notes: "é   \"q\" \\ \u0001" }), "10": task("10", "Ten") }, projects: { p: { id: "p", name: "P" } } });
  let dir, store;
  before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-libcache-")); store = new Store(dir, { libraryCacheBytes: 64 * 1024 * 1024 }); });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const NS = "a".repeat(64);
  const file = () => path.join(dir, NS, "data.json");

  test("SRV-DATA-01: writes from the copy produce the bytes and ETag a whole serialisation does; a failed write changes nothing", async () => {
    await store.update(NS, () => ({ snapshot: snap() }));
    assert.ok(store.libCache.peek(NS), "kept after a write");
    const r = await store.update(NS, cur => { cur.snapshot.tasks.a.title = "A2"; delete cur.snapshot.tasks.b; cur.snapshot.tasks.c = task("c", "C"); cur.snapshot.settings.k = 1; return { snapshot: cur.snapshot }; });
    const onDisk = fs.readFileSync(file(), "utf8");
    const want = JSON.parse(onDisk);
    assert.equal(onDisk, JSON.stringify(want), "canonical JSON");
    assert.equal(want.tasks.a.title, "A2"); assert.equal(want.tasks.b, undefined); assert.equal(want.tasks.c.title, "C"); assert.equal(want.settings.k, 1);
    assert.equal(r.etag, require("../src/store").etagOf(onDisk));
    // a writer that throws after changing its copy leaves the cached library as it was
    await assert.rejects(store.update(NS, cur => { cur.snapshot.tasks.a.title = "LOST"; cur.snapshot.tasks["10"].title = "LOST"; throw new Error("refused"); }), /refused/);
    const again = await store.read(NS);
    assert.equal(again.snapshot.tasks.a.title, "A2"); assert.equal(again.snapshot.tasks["10"].title, "Ten");
    assert.deepEqual(JSON.parse(JSON.stringify(again.snapshot)), want);
    // a reader's changes stay in its copy
    again.snapshot.tasks.c.title = "reader"; assert.equal((await store.read(NS)).snapshot.tasks.c.title, "C");
  });

  test("SRV-DATA-01: data.json written by anything else is read again from disk", async () => {
    const cur = JSON.parse(fs.readFileSync(file(), "utf8"));
    cur.tasks.a.title = "from a standby";
    const tmp = file() + ".x"; fs.writeFileSync(tmp, JSON.stringify(cur)); fs.renameSync(tmp, file());
    assert.equal((await store.read(NS)).snapshot.tasks.a.title, "from a standby");
    await store.update(NS, c => { c.snapshot.tasks.c.title = "C2"; return { snapshot: c.snapshot }; });
    const d = JSON.parse(fs.readFileSync(file(), "utf8"));
    assert.equal(d.tasks.a.title, "from a standby"); assert.equal(d.tasks.c.title, "C2");
    fs.rmSync(path.join(dir, NS), { recursive: true });
    assert.deepEqual((await store.read(NS)).snapshot.tasks, {});
  });
});

describe("SRV-SPACES-03: an attachment is readable through the record that holds it", () => {
  let h, s, cm, fin;
  const P = sub => `/v1/spaces/${s.spaceId}${sub}`;
  const T0 = Date.now() - 60000;
  before(async () => {
    h = await startSpaces({});
    s = await h.mkSpace("Files", { node: "own1" });
    const r = await h.api("PUT", "/v1/data", { token: s.token, body: plainSnap({
      projects: { pfin: clocked({ id: "pfin", name: "Finance", status: "active" }, "own1", T0), popen: clocked({ id: "popen", name: "Open", status: "active" }, "own1", T0) },
      tasks: {
        tfin: clocked(task("tfin", "Budget", { projectId: "pfin", attachments: [{ id: "attPlan01", name: "plan.txt", type: "text/plain", path: "att/plan-9.txt" }] }), "own1", T0),
        tsay: clocked(task("tsay", "Lunch", { projectId: "popen", notes: "the plan is in att/plan-9.txt (plan-9.txt), see /v1/attachments/att/plan-9.txt" }), "own1", T0),
      } }) });
    assert.equal(r.status, 200, r.text);
    assert.equal((await h.api("PUT", "/v1/attachments/att/plan-9.txt", { token: s.token, raw: "PLAN", headers: { "Content-Type": "text/plain" } })).status, 201);
    assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pfin", restricted: true } })).status, 200);
    cm = await h.member(s.spaceId, "editor", { node: "edi1" });
    fin = await h.member(s.spaceId, "editor", { node: "edi2" });
    assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pfin", member: fin.memberId, role: "viewer" } })).status, 200);
  });
  after(() => h && h.close());
  const get = token => h.api("GET", "/v1/attachments/att/plan-9.txt", { token });
  const page = (body, at) => Object.assign(clocked({ id: "pg1", title: "Notes", body }, "own1", at), { createdAt: T0 });

  test("SRV-SPACES-03: a visible record that mentions the file's name or path does not make it readable", async () => {
    const seen = (await h.api("GET", "/v1/data", { token: cm.token })).json;
    assert.ok(seen.tasks.tsay && !seen.tasks.tfin, "the member sees the record that mentions the file, not the one that holds it");
    assert.equal((await get(cm.token)).status, 404);
    assert.equal((await h.api("HEAD", "/v1/attachments/att/plan-9.txt", { token: cm.token })).status, 404);
    assert.equal((await h.api("DELETE", "/v1/attachments/att/plan-9.txt", { token: cm.token })).status, 404);
    // a member who may see the record that holds it, and the owner, read it
    const f = await get(fin.token); assert.equal(f.status, 200); assert.equal(f.text, "PLAN");
    assert.equal((await get(s.token)).text, "PLAN");
  });

  test("SRV-SPACES-03: a visible page that shows the attachment inline by its id, or a visible record that holds it, makes it readable", async () => {
    let r = await h.api("PUT", "/v1/data", { token: s.token, body: plainSnap({ pages: { pg1: page("![plan](att:attPlan01)", T0 + 1000) } }) });
    assert.equal(r.status, 200, r.text);
    assert.equal((await get(cm.token)).status, 200, "an inline image of a visible page");
    r = await h.api("PUT", "/v1/data", { token: s.token, body: plainSnap({ pages: { pg1: page("gone", T0 + 2000) } }) });
    assert.equal(r.status, 200, r.text);
    assert.equal((await get(cm.token)).status, 404);
    r = await h.api("PUT", "/v1/data", { token: s.token, body: plainSnap({ tasks: { tcopy: clocked(task("tcopy", "Copy", { projectId: "popen", attachments: [{ id: "attCopy01", name: "plan.txt", url: "/v1/attachments/att/plan-9.txt" }] }), "own1", T0 + 3000) } }) });
    assert.equal(r.status, 200, r.text);
    assert.equal((await get(cm.token)).text, "PLAN", "a visible record holds it too");
  });
});
