"use strict";
/* node test/sync-failover.test.js — device failover to a backup sync server (package n-ha), Node unit tests (NHA-Uxx).
   TrellisSyncHttp.createFailoverProvider over two fake servers (a fetch that answers like /v1/health and /v1/data, with
   X-Trellis-Epoch): it switches on a network error, a 502 / 504 or a 503 standby / fenced only to an address that answers as
   a primary with an epoch not below the highest seen; it never flaps (minimum stay, back-off doubling); it goes back to the
   main address only when that is a primary with an epoch at least the current one (on its own or with goMain); it sends
   X-Trellis-Min-Epoch and refuses an answer from a lower epoch (409 stale_epoch). The restored-server case: a promoted
   standby a little behind the old primary is merged with the device's newer data and re-pushed (plain), or refused as a
   rollback until the person confirms the restored server, then merged and re-pushed without losing anything (encrypted). */
const assert = require("node:assert");
const Http = require("../js/sync/trellis-sync-http.js");
const S = require("../js/sync/sync.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const empty = () => ({ projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
const snap = (deviceId, tasks) => Object.assign({ format: "trellis-sync", version: 1, deviceId, deviceName: deviceId, savedAt: Date.now() }, empty(), { tasks });
const task = (id, title, updatedAt) => ({ id, title, updatedAt });

/** A fake sync server: {up, role, epoch, data, puts, seenMin}. */
function fakeServer(o = {}) { return Object.assign({ up: true, role: "primary", epoch: 0, data: null, etag: 1, puts: [], seenMin: [] }, o); }
/** A fetch over fake servers by host ("main", "backup"). */
function fakeFetch(servers) {
  return async (url, init = {}) => {
    const u = new URL(url); const s = servers[u.hostname];
    if (!s || !s.up) throw new TypeError("fetch failed");
    const h = Object.assign({}, init.headers || {});
    const min = h["X-Trellis-Min-Epoch"]; if (min !== undefined) s.seenMin.push(Number(min));
    const send = (status, body, extra = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: Object.assign({ "Content-Type": "application/json", "X-Trellis-Epoch": String(s.epoch) }, extra) });
    if (u.pathname === "/v1/health") return send(200, { ok: true, service: "trellis-sync", role: s.role, epoch: s.epoch, ready: s.role === "primary" });
    if (s.role !== "primary") return send(503, { error: "not the primary", code: s.role });
    if (min !== undefined && Number(min) > s.epoch) return send(409, { error: "stale", code: "stale_epoch", epoch: s.epoch });
    if (u.pathname === "/v1/data" && (init.method || "GET") === "GET") return send(200, s.data || {}, { ETag: `"${s.etag}"` });
    if (u.pathname === "/v1/data" && init.method === "PUT") { s.data = JSON.parse(init.body); s.puts.push(s.data); s.etag++; return send(200, { ok: true }, { ETag: `"${s.etag}"` }); }
    return send(404, { error: "not found" });
  };
}
/** Two servers and a failover client with a controllable clock. */
function setup(o = {}) {
  const servers = { main: fakeServer(o.main), backup: fakeServer(Object.assign({ role: "standby" }, o.backup)) };
  const clock = { t: 1000000 }; const switches = [];
  const state = Http.memoryState();
  const p = Http.createFailoverProvider({ mainUrl: "https://main", backupUrl: "https://backup", token: "t".repeat(40), fetch: fakeFetch(servers), state, now: () => clock.t, minStayMs: 5 * 60000, backoffMs: 60000, onSwitch: (to, e) => switches.push([to, e]) });
  return { servers, clock, switches, state, p };
}

test("NHA-U01 a network error on the main address fails over only once the backup answers as a primary", async () => {
  const { servers, p, switches } = setup();
  servers.main.data = snap("x", { a: task("a", "A", 1) });
  assert.ok((await p.pull()).snapshot.tasks.a); assert.strictEqual(p.failover.active(), "main");
  servers.main.up = false;
  await assert.rejects(p.pull(), e => e.status === 0, "the backup is still a standby: the original error stands");
  assert.strictEqual(p.failover.active(), "main");
  servers.backup.role = "primary"; servers.backup.epoch = 1; servers.backup.data = servers.main.data;
  assert.ok((await p.pull()).snapshot.tasks.a, "the same call is answered by the backup");
  assert.strictEqual(p.failover.active(), "backup"); assert.strictEqual(p.base, "https://backup");
  assert.strictEqual(p.failover.epoch(), 1); assert.deepStrictEqual(switches, [["backup", 1]]);
});

test("NHA-U02 503 standby / fenced and 502 / 504 fail over; other errors (400, 401, 412, 500, plain 503) do not", async () => {
  assert.ok(Http.failoverWorthy({ status: 0 }) && Http.failoverWorthy({ status: 502 }) && Http.failoverWorthy({ status: 504 }));
  assert.ok(Http.failoverWorthy({ status: 503, body: { code: "standby" } }) && Http.failoverWorthy({ status: 503, body: { code: "fenced" } }));
  for (const e of [{ status: 400 }, { status: 401 }, { status: 412 }, { status: 500 }, { status: 503 }, { status: 503, body: { code: "busy" } }, null]) assert.ok(!Http.failoverWorthy(e), JSON.stringify(e));
  const { servers, p } = setup({ backup: { role: "primary", epoch: 2 } });
  servers.main.role = "fenced"; // the old primary fenced itself
  await p.pull(); assert.strictEqual(p.failover.active(), "backup");
});

test("NHA-U03 the highest epoch is remembered and sent as X-Trellis-Min-Epoch; an answer from a lower epoch is refused (409 stale_epoch)", async () => {
  const { servers, p, state } = setup({ main: { epoch: 0 } });
  await p.pull(); assert.deepStrictEqual(servers.main.seenMin, [], "nothing is sent while the epoch is 0 (older servers' CORS does not list the header)");
  servers.main.epoch = 3; await p.pull(); assert.strictEqual(p.failover.epoch(), 3);
  await p.pull(); assert.deepStrictEqual(servers.main.seenMin, [3]);
  // a server answering from a lower epoch than seen (one that does not check the header itself, e.g. an old version)
  const old = Http.createFailoverProvider({ mainUrl: "https://old", token: "t".repeat(40), state, fetch: async () => new Response("{}", { status: 200, headers: { "X-Trellis-Epoch": "1", "Content-Type": "application/json" } }) });
  await assert.rejects(old.pull(), e => e.status === 409 && e.body.code === "stale_epoch" && e.body.epoch === 1);
  assert.strictEqual(state.get().epoch, 3, "the remembered epoch never falls");
});

test("NHA-U04 no flapping: minimum stay, back-off doubling; back to main only as a primary with an epoch at least the current one", async () => {
  const { servers, p, clock, switches, state } = setup({ backup: { role: "primary", epoch: 1 } });
  servers.main.up = false; await p.pull(); assert.strictEqual(p.failover.active(), "backup");
  servers.main.up = true; servers.main.role = "primary"; servers.main.epoch = 0; // the old primary is back, unfenced, older
  clock.t += 60000; await p.pull(); assert.strictEqual(p.failover.active(), "backup", "within the minimum stay");
  clock.t += 5 * 60000; await p.pull(); assert.strictEqual(p.failover.active(), "backup", "a lower epoch is never taken");
  assert.strictEqual(state.get().backoff, 120000, "the back-off doubled");
  servers.main.role = "standby"; servers.main.epoch = 1; clock.t += 130000; await p.pull();
  assert.strictEqual(p.failover.active(), "backup", "a standby is not taken"); assert.strictEqual(state.get().backoff, 240000);
  servers.main.role = "primary"; servers.main.epoch = 2; // promoted back on purpose
  clock.t += 60000; await p.pull(); assert.strictEqual(p.failover.active(), "backup", "not before the back-off ends");
  clock.t += 200000; await p.pull(); assert.strictEqual(p.failover.active(), "main");
  assert.deepStrictEqual(switches.map(s => s[0]), ["backup", "main"]);
});

test("NHA-U05 goMain(): refused while main is unreachable, a standby or older; taken once it is the primary", async () => {
  const { servers, p } = setup({ backup: { role: "primary", epoch: 1 } });
  servers.main.up = false; await p.pull();
  assert.deepStrictEqual(await p.failover.goMain(), { ok: false, reason: "unreachable" });
  servers.main.up = true; servers.main.role = "fenced";
  assert.deepStrictEqual(await p.failover.goMain(), { ok: false, reason: "not_primary" });
  servers.main.role = "primary"; servers.main.epoch = 0;
  assert.deepStrictEqual(await p.failover.goMain(), { ok: false, reason: "older" });
  servers.main.epoch = 1;
  assert.deepStrictEqual(await p.failover.goMain(), { ok: true }); assert.strictEqual(p.failover.active(), "main");
  assert.deepStrictEqual(await p.failover.goMain(), { ok: true }, "already on main");
});

test("NHA-U06 without a backup address it is the plain client (errors pass through, nothing is probed)", async () => {
  let calls = 0;
  const p = Http.createFailoverProvider({ mainUrl: "https://main/", token: "t".repeat(40), fetch: async () => { calls++; throw new TypeError("down"); } });
  await assert.rejects(p.pull(), e => e.status === 0); assert.strictEqual(calls, 1); assert.strictEqual(p.base, "https://main");
  assert.throws(() => Http.createFailoverProvider({ token: "x" }), /baseUrl/);
});

test("NHA-U07 restored-server case, plain library: a promoted standby a little behind is merged with the device's newer data and re-pushed", async () => {
  const { servers, p } = setup();
  const first = await S.runServerSync({ client: p, local: snap("dev", { a: task("a", "A", 10) }), now: 100 });
  servers.backup.data = JSON.parse(JSON.stringify(servers.main.data)); // the standby copied this much
  const second = await S.runServerSync({ client: p, local: Object.assign({}, first.merged, { tasks: Object.assign({}, first.merged.tasks, { b: task("b", "B (not replicated)", 20) }) }), now: 200 });
  assert.ok(servers.main.data.tasks.b && !servers.backup.data.tasks.b, "the last write did not reach the standby");
  servers.main.up = false; servers.backup.role = "primary"; servers.backup.epoch = 1; // promoted
  const third = await S.runServerSync({ client: p, local: second.merged, now: 300 });
  assert.strictEqual(p.failover.active(), "backup");
  assert.ok(third.merged.tasks.a && third.merged.tasks.b, "nothing is lost on the device");
  assert.ok(servers.backup.data.tasks.b, "the device re-pushed what the standby missed");
});

test("NHA-U09 both addresses use the exported factory at call time, so wrappers of it (live-push.js X-Trellis-Device) apply", async () => {
  const c0 = Http.createSelfHostedProvider; const seen = [];
  Http.createSelfHostedProvider = o => { seen.push(o.baseUrl); return c0(o); };
  try {
    const { servers, p } = setup({ backup: { role: "primary", epoch: 1 } });
    await p.pull(); servers.main.up = false; await p.pull();
    assert.deepStrictEqual(seen, ["https://main", "https://backup"]);
  } finally { Http.createSelfHostedProvider = c0; }
});

test("NHA-U08 restored-server case, encrypted library: refused as a rollback (nothing written) until confirmed, then merged and re-pushed", async () => {
  const pass = "failover passphrase 2026";
  const ringB = S.Keyring({ on: true }); await ringB.unlock(pass, []);
  const ringA = S.Keyring({ on: true }); await ringA.unlock(pass, [ringB.salt]);
  const { servers, p } = setup();
  const pB = Http.createFailoverProvider({ mainUrl: "https://main", backupUrl: "https://backup", token: "t".repeat(40), fetch: fakeFetch(servers) });
  // device B writes twice; the standby only copied the first; device A read the second
  const b1 = await S.runServerSync({ client: pB, local: snap("B", { b: task("b", "B1", 10) }), now: 100, codec: ringB });
  servers.backup.data = JSON.parse(JSON.stringify(servers.main.data));
  await S.runServerSync({ client: pB, local: Object.assign({}, b1.merged, { tasks: { b: task("b", "B2", 20) } }), now: 200, codec: ringB });
  const a1 = await S.runServerSync({ client: p, local: snap("A", { a: task("a", "A1", 30) }), now: 300, codec: ringA });
  assert.strictEqual(a1.merged.tasks.b.title, "B2");
  const before = JSON.stringify(servers.backup.data);
  servers.main.up = false; servers.backup.role = "primary"; servers.backup.epoch = 1;
  await assert.rejects(S.runServerSync({ client: p, local: a1.merged, now: 400, codec: ringA }), e => e.code === "rollback");
  assert.strictEqual(JSON.stringify(servers.backup.data), before, "nothing written before the person confirms");
  assert.strictEqual(p.failover.active(), "backup", "the switch itself stands");
  ringA.configure({ seen: {}, seenIv: {} }); // what SyncEnc.acceptOlder() does after "The server was restored"
  const r = await S.runServerSync({ client: p, local: a1.merged, now: 500, codec: ringA });
  assert.strictEqual(r.merged.tasks.b.title, "B2", "the newer copy on the device wins the merge");
  assert.ok(r.merged.tasks.a);
  const onBackup = JSON.parse(await ringB.decode(JSON.stringify(servers.backup.data)));
  assert.strictEqual(onBackup.tasks.b.title, "B2"); assert.ok(onBackup.tasks.a, "re-pushed, sealed, with everything");
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok   " + name); }
    catch (e) { failed++; console.log("  FAIL " + name + "\n", e); }
  }
  console.log(`\nsync-failover.test.js: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
