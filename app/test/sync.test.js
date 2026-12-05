"use strict";
/* node test/sync.test.js — pure sync core: snapshots, merge rules, tombstones, settings, transports, providers. */
const assert = require("node:assert");
const S = require("../js/sync/sync.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const DAY = 864e5;
const T0 = Date.UTC(2026, 10, 15, 10, 0);

function device(id, tasks = {}, settings = {}) {
  return { state: { tasks, projects: {}, settings: Object.assign({ contexts: ["home"], tagColors: {}, areas: [], log: {} }, settings) }, meta: { deviceId: id, deviceName: "Dev " + id }, lastSync: null };
}
function applyPlan(state, plan) {
  plan.putTasks.forEach(t => { state.tasks[t.id] = t; }); plan.delTasks.forEach(([id]) => { delete state.tasks[id]; });
  plan.putProjects.forEach(p => { state.projects[p.id] = p; }); plan.delProjects.forEach(([id]) => { delete state.projects[id]; });
  Object.assign(state.settings, plan.settings);
}
async function devSync(dev, transport, now) {
  const b = S.buildSnapshotFrom(dev.state, dev.meta, now); dev.meta = b.meta;
  const r = await S.runFileSync({ transport, local: b.snapshot, deviceId: dev.meta.deviceId, since: dev.lastSync, now });
  applyPlan(dev.state, S.planApply(dev.state, r.merged));
  dev.meta = S.trackAfterApply(dev.meta, r.merged); dev.lastSync = now;
  return r;
}
const task = (id, title, updatedAt, extra = {}) => Object.assign({ id, title, updatedAt, createdAt: 1, deletedAt: null }, extra);

test("two devices converge through one shared folder (MemoryTransport)", async () => {
  const tr = S.MemoryTransport();
  const A = device("A", { t1: task("t1", "Buy milk", 100), t2: task("t2", "Call Ana", 100) });
  const B = device("B", { t3: task("t3", "Book dentist", 100) });
  const r1 = await devSync(A, tr, T0);
  assert.deepStrictEqual(r1.stats.added, 0);
  const r2 = await devSync(B, tr, T0 + 1000);
  assert.deepStrictEqual(Object.keys(B.state.tasks).sort(), ["t1", "t2", "t3"]);
  assert.strictEqual(r2.stats.added, 2);
  assert.deepStrictEqual(r2.devices.map(d => d.deviceId), ["A"]);
  await devSync(A, tr, T0 + 2000);
  assert.deepStrictEqual(Object.keys(A.state.tasks).sort(), ["t1", "t2", "t3"]);
  const live = (await tr.list()).map(f => f.name).sort();
  assert.deepStrictEqual(live, ["trellis-sync-A.json", "trellis-sync-B.json"], "one live file per device, old ones trashed");
});

test("newest updatedAt wins; conflicts counted when both sides edited since last sync", async () => {
  const tr = S.MemoryTransport();
  const A = device("A", { t1: task("t1", "Draft", 100) }); const B = device("B");
  await devSync(A, tr, T0); await devSync(B, tr, T0 + 10);
  A.state.tasks.t1 = task("t1", "Edited on A", T0 + 100);
  B.state.tasks.t1 = task("t1", "Edited on B", T0 + 200);
  await devSync(A, tr, T0 + 300);
  const rb = await devSync(B, tr, T0 + 400);
  assert.strictEqual(B.state.tasks.t1.title, "Edited on B");
  assert.strictEqual(rb.stats.conflicts, 1);
  await devSync(A, tr, T0 + 500);
  assert.strictEqual(A.state.tasks.t1.title, "Edited on B");
});

test("tracked time (tsd) merges on its own stamp tsdAt: the copy that counts further wins, whichever record wins; never back (SP-X06)", () => {
  // same updatedAt (tracking does not bump it); the old content tie-break preferred "timeSpent":9 over "timeSpent":10
  const stale = task("t1", "Long session", T0, { timeSpent: 9, tsd: { "2026-11-15": 540 }, tsdAt: T0 + 540e3 });
  const fresh = task("t1", "Long session", T0, { timeSpent: 10, tsd: { "2026-11-15": 600 }, tsdAt: T0 + 600e3 });
  for (const [a, b] of [[stale, fresh], [fresh, stale]]) {
    const m = S.mergeSnapshots({ tasks: { t1: a } }, { tasks: { t1: b } }, { now: T0 + 700e3 }).snapshot.tasks.t1;
    assert.deepStrictEqual([m.tsd, m.timeSpent, m.tsdAt], [{ "2026-11-15": 600 }, 10, T0 + 600e3]);
  }
  // a newer edit elsewhere (title) keeps its fields, the time comes from the copy that counts further
  const edited = task("t1", "Renamed on B", T0 + 650e3, { timeSpent: 9, tsd: { "2026-11-15": 540 }, tsdAt: T0 + 540e3 });
  const m2 = S.mergeSnapshots({ tasks: { t1: fresh } }, { tasks: { t1: edited } }, { now: T0 + 700e3 }).snapshot.tasks.t1;
  assert.strictEqual(m2.title, "Renamed on B"); assert.strictEqual(m2.tsd["2026-11-15"], 600);
  // planApply keeps time counted locally while the sync was in flight
  const live = { tasks: { t1: task("t1", "Long session", T0, { timeSpent: 10, tsd: { "2026-11-15": 605 }, tsdAt: T0 + 605e3 }) }, projects: {}, settings: {} };
  const plan = S.planApply(live, { tasks: { t1: fresh }, projects: {}, settings: {} });
  assert.strictEqual(plan.putTasks.length, 0);
  // no stamps (older clients): the record winner's time, as before
  const o1 = task("t1", "x", T0 + 1, { tsd: { d: 5 } }), o2 = task("t1", "x", T0 + 2, { tsd: { d: 3 } });
  assert.deepStrictEqual(S.mergeSnapshots({ tasks: { t1: o1 } }, { tasks: { t1: o2 } }, { now: T0 + 10 }).snapshot.tasks.t1.tsd, { d: 3 });
});

test("delete vs live (Mindwtr 30 s window): >30 s apart the newer operation wins; inside the window a concurrent live edit is kept, an unchanged copy lets the delete win", () => {
  const s = 1000;
  const a = { format: "trellis-sync", version: 1, tasks: { x: task("x", "old edit", 100 * s), y: task("y", "new edit", 300 * s), z: task("z", "same", 200 * s), w: task("w", "edited on A", 200 * s), r: task("r", "rev 3", 200 * s, { rev: 3 }) } };
  const b = { format: "trellis-sync", version: 1, tasks: { x: task("x", "x", 100 * s, { deletedAt: 150 * s }), y: task("y", "y", 100 * s, { deletedAt: 200 * s }), z: task("z", "same", 200 * s, { deletedAt: 210 * s }), w: task("w", "w", 190 * s, { deletedAt: 215 * s }), r: task("r", "rev 5", 190 * s, { rev: 5, deletedAt: 215 * s }) } };
  const m = S.mergeSnapshots(a, b, { now: T0 }).snapshot;
  assert.strictEqual(m.tasks.x.deletedAt, 150 * s, "delete 50 s after the edit wins");
  assert.strictEqual(m.tasks.y.deletedAt, null, "edit 100 s after the delete wins");
  assert.strictEqual(m.tasks.z.deletedAt, 210 * s, "inside the window, an unchanged live copy is the same revision: the delete wins");
  assert.strictEqual(m.tasks.w.deletedAt, null, "inside the window a concurrent live edit survives the delete");
  assert.strictEqual(m.tasks.r.deletedAt, 215 * s, "inside the window a higher revision wins");
  const m2 = S.mergeSnapshots(b, a, { now: T0 }).snapshot;
  assert.deepStrictEqual(m2.tasks, m.tasks, "symmetric");
  // tombstones (hard purge) follow the same window
  const c = { format: "trellis-sync", version: 1, tasks: {}, tombstones: { p: T0, q: T0 } };
  const d = { format: "trellis-sync", version: 1, tasks: { p: task("p", "edited 10 s before the purge", T0 - 10 * s), q: task("q", "edited 2 min before", T0 - 120 * s) } };
  const m3 = S.mergeSnapshots(c, d, { now: T0 + 100 }).snapshot;
  assert.ok(m3.tasks.p, "live edit inside the window survives a purge");
  assert.ok(!m3.tasks.q, "older edit outside the window is purged");
});

test("purged records travel as tombstones and remove older copies; edits after the purge survive; tombstones expire after 90 days", () => {
  const a = { format: "trellis-sync", version: 1, tasks: {}, tombstones: { gone: T0, back: T0, old: T0 - 91 * DAY } };
  const b = { format: "trellis-sync", version: 1, tasks: { gone: task("gone", "trashed", T0 - 5000, { deletedAt: T0 - 5000 }), back: task("back", "edited later", T0 + 10), old: task("old", "ancient tomb", 5) } };
  const r = S.mergeSnapshots(a, b, { now: T0 + 100 });
  assert.ok(!r.snapshot.tasks.gone);
  assert.strictEqual(r.snapshot.tasks.back.title, "edited later");
  assert.ok(r.snapshot.tasks.old, "expired tombstone no longer removes");
  assert.ok(!("old" in r.snapshot.tombstones));
  const r2 = S.mergeSnapshots(b, a, { now: T0 + 100 });
  assert.strictEqual(r2.stats.removed, 1);
});

test("device purge propagates through the folder", async () => {
  const tr = S.MemoryTransport();
  const A = device("A", { t1: task("t1", "Keep", 100), t2: task("t2", "Purge me", 100) }); const B = device("B");
  await devSync(A, tr, T0); await devSync(B, tr, T0 + 10);
  delete A.state.tasks.t2; A.meta.tombstones = { t2: T0 + 20 };
  await devSync(A, tr, T0 + 30); const r = await devSync(B, tr, T0 + 40);
  assert.deepStrictEqual(Object.keys(B.state.tasks), ["t1"]);
  assert.strictEqual(r.stats.removed, 1);
});

test("settings: contexts union, deleted area removed elsewhere, tag colours by tag, log/metrics by date (max)", async () => {
  const tr = S.MemoryTransport();
  const A = device("A", {}, { contexts: ["home", "work"], areas: [{ id: "a1", name: "Work" }, { id: "a2", name: "Home" }], tagColors: { urgent: "#f00" }, log: { "2026-11-14": 3 }, metrics: { "2026-11-14": { focusSessions: 2, note: "a" } } });
  const B = device("B", {}, { contexts: ["home", "phone"], log: { "2026-11-14": 5, "2026-11-15": 1 }, metrics: { "2026-11-14": { focusSessions: 1, breaks: 4 } } });
  await devSync(A, tr, T0); await devSync(B, tr, T0 + 10);
  assert.deepStrictEqual(B.state.settings.contexts.slice().sort(), ["home", "phone", "work"]);
  assert.deepStrictEqual(B.state.settings.areas.map(a => a.id), ["a1", "a2"]);
  assert.deepStrictEqual(B.state.settings.log, { "2026-11-14": 5, "2026-11-15": 1 });
  assert.deepStrictEqual(B.state.settings.metrics["2026-11-14"], { focusSessions: 2, note: "a", breaks: 4 });
  // A deletes area a2 and recolours urgent; B adds a context meanwhile
  A.state.settings.areas = [{ id: "a1", name: "Work" }]; A.state.settings.tagColors = { urgent: "#00f" };
  B.state.settings.contexts = B.state.settings.contexts.concat(["errands"]);
  await devSync(A, tr, T0 + 100); await devSync(B, tr, T0 + 200); await devSync(A, tr, T0 + 300);
  for (const D of [A, B]) {
    assert.deepStrictEqual(D.state.settings.areas.map(a => a.id), ["a1"], D.meta.deviceId + " areas");
    assert.strictEqual(D.state.settings.tagColors.urgent, "#00f");
    assert.ok(D.state.settings.contexts.includes("errands"), D.meta.deviceId + " contexts");
  }
});

test("Drive connector transport: empty search returns {}, create-then-trash, base64 download, folder fallback", async () => {
  const calls = []; const files = new Map(); let n = 0; let folderFails = true;
  const mcp = { async callTool(server, tool, args) {
    assert.strictEqual(server, "Google Drive"); calls.push([tool, args]);
    if (tool === "search_files") {
      if (/vnd.google-apps.folder/.test(args.query)) return { payload: {} };
      assert.strictEqual(args.excludeContentSnippets, true);
      const live = [...files.values()].filter(f => !f.trashed);
      return { payload: live.length ? { files: live.map(f => ({ id: f.id, title: f.title, modifiedTime: f.mod })) } : {} };
    }
    if (tool === "create_file") {
      if (args.contentMimeType === "application/vnd.google-apps.folder") { if (folderFails) throw { code: "tool_error", message: "folders unsupported" }; return { payload: { id: "folder000001" } }; }
      assert.strictEqual(args.disableConversionToGoogleType, true); assert.strictEqual(args.contentMimeType, "application/json");
      const id = "file" + String(++n).padStart(8, "0"); files.set(id, { id, title: args.title, text: args.textContent, mod: new Date(T0 + n).toISOString(), parentId: args.parentId });
      return { payload: { id, title: args.title } };
    }
    if (tool === "download_file_content") { const f = files.get(args.fileId); return { payload: { mimeType: "application/json", content: Buffer.from(f.text, "utf8").toString("base64") } }; }
    if (tool === "trash_file") { files.get(args.fileId).trashed = true; return { payload: { id: args.fileId, trashed: true } }; }
    throw { code: "not_in_manifest" };
  } };
  const st = {};
  const tr = S.DriveConnectorTransport({ getMcp: async () => mcp, state: st });
  assert.deepStrictEqual(await tr.list(), []);
  const A = device("A", { t1: task("t1", "Café ✓ unicode", 100) });
  await devSync(A, tr, T0);
  assert.strictEqual(st.folderId, null, "folder creation failed → root");
  const B = device("B");
  await devSync(B, S.DriveConnectorTransport({ getMcp: async () => mcp, state: {} }), T0 + 10);
  assert.strictEqual(B.state.tasks.t1.title, "Café ✓ unicode");
  await devSync(A, tr, T0 + 20);
  const trashed = calls.filter(c => c[0] === "trash_file").length;
  assert.ok(trashed >= 1, "previous own file trashed after the new one was created");
  assert.strictEqual([...files.values()].filter(f => !f.trashed).length, 2);
  folderFails = false;
  const st2 = {}; const tr2 = S.DriveConnectorTransport({ getMcp: async () => mcp, state: st2 });
  await tr2.write("trellis-sync-C.json", "{}");
  assert.strictEqual(st2.folderId, "folder000001");
  assert.strictEqual([...files.values()].find(f => f.title === "trellis-sync-C.json").parentId, "folder000001");
  // auth errors surface instead of silently falling back
  const bad = S.DriveConnectorTransport({ getMcp: async () => ({ callTool: async () => { throw { code: "needs_reauth", server: "Google Drive" }; } }), state: {} });
  await assert.rejects(() => bad.list(), e => e.code === "needs_reauth");
});

test("decodeContent finds base64 or raw JSON defensively; extractFiles handles shapes", () => {
  const json = JSON.stringify({ format: "trellis-sync", version: 1, tasks: {} });
  const b64 = Buffer.from(json).toString("base64");
  assert.strictEqual(S.decodeContent({ data: { blob: b64 } }), json);
  assert.strictEqual(S.decodeContent(b64), json);
  assert.strictEqual(S.decodeContent({ text: json }), json);
  assert.strictEqual(S.decodeContent({ content: [{ type: "text", text: b64.replace(/\+/g, "-").replace(/\//g, "_") }] }), json);
  assert.deepStrictEqual(S.extractFiles({}), []);
  assert.deepStrictEqual(S.extractFiles({ items: [{ id: "1", name: "x", parents: ["p"] }] }), [{ id: "1", name: "x", modifiedTime: "", parentId: "p" }]);
});

test("parseSnapshot rejects foreign or newer files; runFileSync skips them", async () => {
  assert.throws(() => S.parseSnapshot("nope"), e => e.code === "bad_file");
  assert.throws(() => S.parseSnapshot({ format: "trellis-sync", version: 99, tasks: {} }), e => e.code === "bad_file");
  const tr = S.MemoryTransport(); await tr.write("trellis-sync-X.json", "garbage");
  const A = device("A", { t1: task("t1", "a", 1) });
  const r = await devSync(A, tr, T0);
  assert.deepStrictEqual(r.skipped, ["trellis-sync-X.json"]);
});

test("provider registry: replace by id; server provider returning remoteSnapshot is merged by runProvider", async () => {
  const before = S.providers.length;
  S.registerSyncProvider({ id: "test-server", label: "Server", kind: "server", available: () => true, sync: async () => ({ remoteSnapshot: { format: "trellis-sync", version: 1, tasks: { r1: task("r1", "From server", 50) } } }) });
  S.registerSyncProvider({ id: "test-server", label: "Server v2", kind: "server", available: () => true, sync: async (local) => ({ merged: Object.assign({}, local, { tasks: Object.assign({}, local.tasks, { r2: task("r2", "Merged by server", 60) }) }) }) });
  assert.strictEqual(S.providers.length, before + 1);
  assert.strictEqual(S.providers.find(p => p.id === "test-server").label, "Server v2");
  const local = S.buildSnapshotFrom(device("A", { t1: task("t1", "local", 1) }).state, { deviceId: "A" }, T0).snapshot;
  const r = await S.runProvider(S.providers.find(p => p.id === "test-server"), local, { now: T0 });
  assert.deepStrictEqual(Object.keys(r.merged.tasks).sort(), ["r2", "t1"]); assert.strictEqual(r.stats.added, 1);
  const r2 = await S.runProvider({ id: "x", sync: async () => ({ remoteSnapshot: { format: "trellis-sync", version: 1, tasks: { r1: task("r1", "From server", 50) } } }) }, local, { now: T0 });
  assert.deepStrictEqual(Object.keys(r2.merged.tasks).sort(), ["r1", "t1"]);
  assert.throws(() => S.registerSyncProvider({ id: "bad" }));
  assert.ok(["gdrive", "webdav", "folder"].every(id => S.providers.some(p => p.id === id)), "built-ins registered");
});

test("WebDAV transport speaks PROPFIND/GET/PUT/DELETE", async () => {
  const store = new Map(); const log = [];
  const fetch = async (url, o = {}) => {
    const m = o.method || "GET"; log.push(m);
    const res = (status, body = "") => ({ ok: status >= 200 && status < 300, status, text: async () => body });
    if (m === "MKCOL") return res(405);
    if (m === "PROPFIND") return res(207, `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/Trellis%20Sync/</d:href></d:response>${[...store.keys()].map(k => `<d:response><d:href>${new URL(k).pathname}</d:href><d:propstat><d:prop><d:getlastmodified>Sun, 15 Nov 2026 10:00:00 GMT</d:getlastmodified></d:prop></d:propstat></d:response>`).join("")}</d:multistatus>`);
    if (m === "PUT") { store.set(url, o.body); return res(201); }
    if (m === "DELETE") { store.delete(url); return res(204); }
    return store.has(url) ? res(200, store.get(url)) : res(404);
  };
  const tr = S.WebDavTransport({ url: "https://h.example/dav", username: "me", password: "pw", fetch });
  const A = device("A", { t1: task("t1", "via dav", 1) }); const B = device("B");
  await devSync(A, tr, T0); await devSync(B, tr, T0 + 5);
  assert.strictEqual(B.state.tasks.t1.title, "via dav");
  assert.ok(log.includes("PROPFIND") && log.includes("PUT"));
});

test("planApply diff and buildSnapshot stamps settings changes", () => {
  const st = { tasks: { a: task("a", "x", 1), b: task("b", "y", 1) }, projects: {}, settings: { contexts: ["home"] } };
  const merged = { tasks: { a: task("a", "x2", 2), c: task("c", "z", 1) }, projects: {}, tombstones: { b: 77 }, settings: { contexts: ["home", "work"] } };
  const p = S.planApply(st, merged);
  assert.deepStrictEqual(p.putTasks.map(t => t.id).sort(), ["a", "c"]); assert.deepStrictEqual(p.delTasks, [["b", 77]]); assert.deepStrictEqual(p.settings, { contexts: ["home", "work"] });
  const b1 = S.buildSnapshotFrom(st, { deviceId: "A" }, T0);
  assert.strictEqual(b1.snapshot.settingsMeta.contexts, 1);
  st.settings.contexts = ["work"];
  const b2 = S.buildSnapshotFrom(st, b1.meta, T0 + 5);
  assert.strictEqual(b2.snapshot.settingsMeta.contexts, T0 + 5);
  assert.deepStrictEqual(b2.snapshot.settingsTombstones, { contexts: { home: T0 + 5 } });
  assert.strictEqual(b2.snapshot.format, "trellis-sync"); assert.strictEqual(b2.snapshot.deviceId, "A");
});

test("bench fields round-trip: planned, project.reviewEvery, recurrence.paused, subtask relations, settings.tagHold", async () => {
  const tr = S.MemoryTransport();
  const A = device("A", { p: task("p", "Plan trip", 100, { relations: [{ kind: "subtask", taskId: "c" }] }), c: task("c", "Book flights", 100, { relations: [{ kind: "parenttask", taskId: "p" }], planned: "2026-11-18T09:00" }) }, { tagHold: { errand: true } });
  A.state.projects.g = { id: "g", name: "Garden", status: "waiting", reviewEvery: { n: 2, unit: "week" }, reviewAt: "2026-11-29", updatedAt: 100, createdAt: 1 };
  const B = device("B", { w: task("w", "Water plants", 100, { due: "2026-11-18", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, paused: true } }) });
  await devSync(A, tr, T0); await devSync(B, tr, T0 + 1000); await devSync(A, tr, T0 + 2000);
  for (const d of [A, B]) {
    assert.strictEqual(d.state.tasks.c.planned, "2026-11-18T09:00");
    assert.deepStrictEqual(d.state.tasks.c.relations, [{ kind: "parenttask", taskId: "p" }]);
    assert.deepStrictEqual(d.state.tasks.p.relations, [{ kind: "subtask", taskId: "c" }]);
    assert.strictEqual(d.state.tasks.w.recurrence.paused, true);
    assert.deepStrictEqual(d.state.projects.g.reviewEvery, { n: 2, unit: "week" });
    assert.deepStrictEqual(d.state.settings.tagHold, { errand: true });
  }
  // newer edits win: B un-holds the tag and resumes the series; A sees both
  delete B.state.settings.tagHold.errand; B.state.settings.tagHold["@work"] = true;
  B.state.tasks.w = Object.assign({}, B.state.tasks.w, { updatedAt: T0 + 3000, recurrence: Object.assign({}, B.state.tasks.w.recurrence, { paused: false }) });
  await devSync(B, tr, T0 + 4000); await devSync(A, tr, T0 + 5000);
  assert.deepStrictEqual(A.state.settings.tagHold, { "@work": true });
  assert.strictEqual(A.state.tasks.w.recurrence.paused, false);
  // pure merge keeps the fields too
  const m = S.mergeSnapshots({ tasks: { c: A.state.tasks.c }, projects: { g: A.state.projects.g } }, { tasks: {}, projects: {} }, { now: T0 + 6000 }).snapshot;
  assert.strictEqual(m.tasks.c.planned, "2026-11-18T09:00"); assert.deepStrictEqual(m.projects.g.reviewEvery, { n: 2, unit: "week" });
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok  ", name); }
    catch (e) { failed++; console.log("  FAIL", name, "\n", e && e.stack || e); }
  }
  console.log(`\nsync: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
