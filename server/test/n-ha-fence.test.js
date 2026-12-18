"use strict";
/**
 * Warm standby, part 2 (package n-ha): fencing and the admin page. A standby refuses to follow an old primary with a lower
 * epoch; a primary with TRELLIS_SYNC_PEER fences itself at start and while running when the peer is a primary with a
 * higher epoch (writes stop, 503 fenced, /ready 503, audited, kept across restarts); a device's X-Trellis-Min-Epoch above
 * the server's epoch is refused (409 stale_epoch); a fenced old primary re-seeded with `standby` keeps its own files aside
 * and follows the new primary; the admin page's Availability API shows the standby and promotes it (signed-in
 * administrator, full session, kept across the promotion), account changes are refused on a standby; a fenced node keeps
 * the epoch it was fenced by when promoted again or re-seeded (found by test/n-ha-model.test.js).
 * Run: `cd server && node --test test/n-ha-fence.test.js`.
 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const http = require("node:http");
const { spawnServer, waitUntil, api, cli, snapWith, TOKEN, REPLICA } = require("./n-ha-helpers");
const A = require("../src/admin");

const NS = crypto.createHash("sha256").update(TOKEN).digest("hex");
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) { try { await f(); } catch (e) { /* */ } } });
const health = async (s, token = null) => (await api(s.base, "GET", "/v1/health", { token })).json;

describe("fencing", () => {
  let oldP, newP;
  before(async () => {
    oldP = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }); cleanup.push(() => oldP.stop());
    await api(oldP.base, "PUT", "/v1/data", { body: snapWith("f1", "on the old primary") });
    // a second data directory promoted offline: the new primary at epoch 1
    const sb = await spawnServer({ TRELLIS_SYNC_ROLE: "standby", TRELLIS_SYNC_REPLICA_FROM: oldP.base, TRELLIS_SYNC_REPLICA_TOKEN: REPLICA });
    await waitUntil(() => fs.existsSync(path.join(sb.dataDir, NS, "data.json")), 10000);
    await sb.stop();
    const r = cli(["promote", "--data", sb.dataDir]); assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /epoch 1/);
    newP = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }, { dataDir: sb.dataDir }); cleanup.push(() => newP.stop());
    assert.equal((await health(newP)).epoch, 1);
  });
  test("a standby that followed the epoch-1 primary refuses the old epoch-0 primary (alert, nothing written)", async () => {
    const c = await spawnServer({ TRELLIS_SYNC_ROLE: "standby", TRELLIS_SYNC_REPLICA_FROM: newP.base, TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }); cleanup.push(() => c.stop());
    await waitUntil(async () => (await health(c, REPLICA)).ha.epoch === 1 && fs.existsSync(path.join(c.dataDir, NS, "data.json")) && (await health(c, REPLICA)).ha.replica.following, 10000, "learnt epoch 1 and copied");
    await c.stop();
    const marker = path.join(c.dataDir, NS, "data.json"); const before = fs.readFileSync(marker, "utf8");
    await api(oldP.base, "PUT", "/v1/data", { body: snapWith("f2", "split brain write") });
    const c2 = await spawnServer({ TRELLIS_SYNC_ROLE: "standby", TRELLIS_SYNC_REPLICA_FROM: oldP.base, TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }, { dataDir: c.dataDir }); cleanup.push(() => c2.stop());
    const h = await waitUntil(async () => { const x = (await health(c2, REPLICA)).ha; return x.replica && x.replica.alert === "primary_epoch_lower" && x; }, 10000, "alert");
    assert.ok(h.alerts.some(a => a.code === "primary_epoch_lower"));
    assert.equal(fs.readFileSync(marker, "utf8"), before, "nothing from the old primary was written");
    assert.match(c2.logs(), /primary_epoch_lower/);
  });
  test("a device that saw epoch 1 is refused by a server with a lower epoch (409 stale_epoch); equal is fine", async () => {
    const r = await api(oldP.base, "GET", "/v1/data", { headers: { "X-Trellis-Min-Epoch": "1" } });
    assert.equal(r.status, 409); assert.equal(r.json.code, "stale_epoch"); assert.equal(r.json.epoch, 0);
    assert.equal((await api(newP.base, "GET", "/v1/data", { headers: { "X-Trellis-Min-Epoch": "1" } })).status, 200);
    assert.equal((await api(newP.base, "PUT", "/v1/data", { body: snapWith("f3", "x"), headers: { "X-Trellis-Min-Epoch": "2" } })).status, 409);
  });
  test("the old primary restarted with TRELLIS_SYNC_PEER fences itself: 503 fenced, /ready 503, audited, kept after a restart", async () => {
    await oldP.stop();
    oldP = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA, TRELLIS_SYNC_PEER: newP.base }, { dataDir: oldP.dataDir, port: oldP.port }); cleanup.push(() => oldP.stop());
    const h = await health(oldP); assert.equal(h.role, "fenced"); assert.equal(h.ready, false);
    const r = await api(oldP.base, "GET", "/ready", { token: null }); assert.equal(r.status, 503); assert.equal(r.json.reason, "fenced");
    const d = await api(oldP.base, "PUT", "/v1/data", { body: snapWith("f4", "after the fence") }); assert.equal(d.status, 503); assert.equal(d.json.code, "fenced");
    assert.match(fs.readFileSync(path.join(oldP.dataDir, "_audit.log"), "utf8"), /"event":"ha.fenced"/);
    assert.ok(JSON.parse(fs.readFileSync(path.join(oldP.dataDir, "_epoch.json"), "utf8")).fenced);
    await oldP.stop();
    oldP = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }, { dataDir: oldP.dataDir }); cleanup.push(() => oldP.stop()); // no peer configured now
    assert.equal((await health(oldP)).role, "fenced", "the fence is kept");
  });
  test("a running primary fences itself when its peer becomes a primary with a higher epoch", async () => {
    let peer = { ok: true, service: "trellis-sync", role: "standby", epoch: 0 };
    const fake = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(peer)); });
    await new Promise(r => fake.listen(0, "127.0.0.1", r)); cleanup.push(() => new Promise(r => fake.close(r)));
    const p = await spawnServer({ TRELLIS_SYNC_PEER: `http://127.0.0.1:${fake.address().port}`, TRELLIS_SYNC_PEER_CHECK_MS: "200", TRELLIS_SYNC_INTEGRATIONS_TICK_MS: "200" }); cleanup.push(() => p.stop());
    assert.equal((await health(p)).role, "primary");
    assert.equal((await api(p.base, "PUT", "/v1/data", { body: snapWith("g1", "fine") })).status, 200);
    peer = { ok: true, role: "primary", epoch: 3 };
    await waitUntil(async () => (await health(p)).role === "fenced", 5000, "fenced while running");
    assert.equal((await api(p.base, "GET", "/v1/data")).status, 503);
  });
  test("the fenced old primary re-seeded with `standby`: its own files are kept aside and it follows the new primary", async () => {
    await oldP.stop();
    const s = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }, { dataDir: oldP.dataDir, args: ["standby", "--from", newP.base] }); cleanup.push(() => s.stop());
    assert.equal((await health(s)).role, "standby");
    // the folder is made first and the files are moved into it after: wait for the library's data, not just the folder
    const asideOf = () => fs.readdirSync(s.dataDir).find(n => n.startsWith("_before-standby-") && fs.existsSync(path.join(s.dataDir, n, NS, "data.json")));
    await waitUntil(asideOf, 10000, "moved aside");
    const aside = asideOf();
    assert.match(fs.readFileSync(path.join(s.dataDir, aside, NS, "data.json"), "utf8"), /split brain write/, "the split-brain copy is kept for a manual look");
    await waitUntil(() => { try { return fs.readFileSync(path.join(s.dataDir, NS, "data.json"), "utf8") === fs.readFileSync(path.join(newP.dataDir, NS, "data.json"), "utf8"); } catch (e) { return false; } }, 10000, "follows the new primary");
    assert.equal((await health(s, REPLICA)).ha.epoch, 1);
  });
});

describe("the admin page on a standby", () => {
  let p, s; const tok = "tads_" + crypto.randomBytes(32).toString("base64url");
  before(async () => {
    p = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }); cleanup.push(() => p.stop());
    const j = A.loadDb(p.dataDir); const a = A.newAdmin("ops", A.hashPassword("ops-password-123"), { totp: { secret: "JBSWY3DPEHPK3PXP", confirmedAt: new Date().toISOString(), lastStep: 0 } }); j.admins[a.id] = a; A.saveDb(p.dataDir, j);
    await api(p.base, "PUT", "/v1/data", { body: snapWith("h1", "admin test") });
    s = await spawnServer({ TRELLIS_SYNC_ROLE: "standby", TRELLIS_SYNC_REPLICA_FROM: p.base, TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }); cleanup.push(() => s.stop());
    await waitUntil(() => fs.existsSync(path.join(s.dataDir, "_admin.json")), 10000);
    // a full session the standby keeps locally (as its own sign-in would write it)
    const t = Date.now();
    fs.writeFileSync(path.join(s.dataDir, "_admin-local.json"), JSON.stringify({ v: 1, sessions: { [crypto.createHash("sha256").update(tok).digest("hex")]: { id: "s1", adminId: a.id, stage: "full", via: "pwd", amr: ["pwd", "otp"], createdAt: t, lastSeenAt: t, expiresAt: t + 3600000, csrf: "c".repeat(32) } } }));
  });
  const admin = (method, part, body) => api(s.base, method, "/admin/api/" + part, { token: tok, body });
  test("the Availability API shows the standby with its lag; account changes are refused there; the session file is never replicated", async () => {
    const h = await waitUntil(async () => { const x = await admin("GET", "ha"); return x.status === 200 && x.json.replica && typeof x.json.replica.lagChanges === "number" && x; }, 10000, "lag known");
    assert.equal(h.json.role, "standby");
    const add = await admin("POST", "admins", { name: "other", password: "other-password-1" });
    assert.equal(add.status, 409); assert.equal(add.json.code, "standby");
    assert.ok(!fs.existsSync(path.join(p.dataDir, "_admin-local.json")));
    const v = await api(s.base, "GET", "/v1/health", { token: tok }); assert.ok(v.json.ha, "an administrator's /v1/health shows the lag");
    assert.equal((await api(s.base, "GET", "/admin/api/ha", { token: null })).status, 401);
  });
  test("Promote (confirmed) makes the standby the primary; the administrator stays signed in; audited", async () => {
    assert.equal((await admin("POST", "ha/promote", {})).status, 400, "needs {confirm: true}");
    await p.stop();
    const r = await admin("POST", "ha/promote", { confirm: true });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.epoch, 1);
    await waitUntil(async () => (await health(s)).role === "primary", 10000, "primary");
    await waitUntil(async () => (await api(s.base, "GET", "/v1/data")).status === 200, 5000);
    const h = await admin("GET", "ha"); assert.equal(h.status, 200, "the session moved into _admin.json"); assert.equal(h.json.role, "primary");
    assert.ok(!fs.existsSync(path.join(s.dataDir, "_admin-local.json")));
    assert.match(fs.readFileSync(path.join(s.dataDir, "_audit.log"), "utf8"), /"event":"ha.promote"/);
  });
});

describe("a fenced node keeps the epoch it was fenced by (found by test/n-ha-model.test.js, bug 3)", () => {
  const { promoteDir, markStandby, readEpochFile, writeEpochFile } = require("../src/ha");
  test("promoted again, it goes above the peer's epoch; re-seeded as a standby, it remembers it", () => {
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "trellis-fenced-epoch-"));
    cleanup.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    // the old primary at epoch 0 saw the promoted standby as primary at epoch 1 and fenced itself (ha.js fence)
    const fenced = () => writeEpochFile(dir, { epoch: 0, fenced: { at: new Date().toISOString(), reason: "peer", peerEpoch: 1 } });
    fenced(); markStandby(dir);
    assert.equal(readEpochFile(dir).epoch, 1, "re-seeded: the epoch it was fenced by is kept");
    fenced();
    assert.equal(promoteDir(dir).epoch, 2, "promoted again: above the other primary's epoch 1, never equal to it");
  });
});
describe("createHa without a server: readiness, the promotion lease, the min-epoch check, the gate, the peer check (mutation-pinned)", () => {
  const H = require("../src/ha");
  const os = require("node:os");
  const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-ha-unit-")); cleanup.push(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
  const capture = () => { const out = {}; return { out, send: (res, status, body, headers) => Object.assign(out, { status, body, headers }) }; };
  test("readiness: the lock file must name this process; the answers' status and headers; standby and fenced", async () => {
    const dir = tmpDir(); const ha = H.createHa({ config: { dataDir: dir, role: "primary" } });
    assert.deepEqual(await ha.readyAnswer(), { ready: false, role: "primary", reason: "lock" });
    fs.writeFileSync(path.join(dir, "_server.lock"), JSON.stringify({ pid: process.pid + 1 }));
    assert.deepEqual(await ha.readyAnswer(), { ready: false, role: "primary", reason: "lock" }, "another process's lock");
    fs.writeFileSync(path.join(dir, "_server.lock"), JSON.stringify({ pid: process.pid }));
    assert.deepEqual(await ha.readyAnswer(), { ready: true, role: "primary" });
    let c = capture(); await ha.readyRoute(null, c.send);
    assert.deepEqual(c.out, { status: 200, body: { ready: true, role: "primary" }, headers: { "Cache-Control": "no-store" } });
    assert.deepEqual(await ha.healthFields(), { role: "primary", epoch: 0, ready: true });
    ha.fence("test", { peerEpoch: 3 });
    c = capture(); await ha.readyRoute(null, c.send);
    assert.deepEqual(c.out, { status: 503, body: { ready: false, role: "fenced", reason: "fenced" }, headers: { "Cache-Control": "no-store", "Retry-After": "5" } });
    assert.equal(H.readEpochFile(dir).fenced.reason, "test");
    assert.equal(H.effectiveRole(dir, "primary"), "fenced", "the fence outlives the process");
    const sb = H.createHa({ config: { dataDir: tmpDir(), role: "standby" } });
    assert.deepEqual(await sb.readyAnswer(), { ready: false, role: "standby", reason: "standby" });
  });
  test("acquireForPromotion: a takeover above every epoch seen; refused → lease_held (with the witness's fields); no answer → witness_unreachable", async () => {
    const dir = tmpDir(); H.writeEpochFile(dir, { epoch: 4, role: "standby" });
    fs.writeFileSync(path.join(dir, H.REPLICA_FILE), JSON.stringify({ epoch: 6 }));
    const asked = []; let answer;
    const lease = { acquire: async o => { asked.push(o); if (answer instanceof Error) throw answer; return answer; } };
    answer = { granted: true, epoch: 9, ttlMs: 1000 };
    assert.deepEqual(await H.acquireForPromotion(dir, lease), { granted: true, epoch: 9, ttlMs: 1000 });
    assert.deepEqual(asked[0], { minEpoch: 7, takeover: true }, "the followed primary's epoch 6 + 1");
    answer = { granted: false, code: "held", retryAfterMs: 1500, epoch: 6 };
    assert.deepEqual(await H.acquireForPromotion(dir, lease), { granted: false, code: "lease_held", retryAfterMs: 1500, epoch: 6 });
    answer = new Error("ECONNREFUSED");
    assert.deepEqual(await H.acquireForPromotion(dir, lease), { granted: false, code: "witness_unreachable" });
  });
  test("the min-epoch header: only a whole number above this server's epoch refuses", () => {
    const dir = tmpDir(); H.writeEpochFile(dir, { epoch: 2, role: "primary" });
    const ha = H.createHa({ config: { dataDir: dir, role: "primary" } });
    const q = v => ha.minEpoch({ headers: v === undefined ? {} : { "x-trellis-min-epoch": v } });
    for (const v of [undefined, "-1", "1.5", "3.5", "1e400", "x", "2", "0"]) assert.equal(q(v), null, String(v));
    assert.deepEqual(q("3"), { error: "this device has seen a newer server than this one; it will not sync here", code: "stale_epoch", epoch: 2, seen: 3 });
  });
  test("the gate: what a standby, a fenced node and a primary without a write lease answer, path by path", () => {
    const g = (ha, method, p, api) => { const c = capture(); const answered = ha.gate({ method }, null, p, c.send, api); return answered ? [c.out.status, c.out.body.code, c.out.body.reason, c.out.body.primary, c.out.headers["Retry-After"]] : false; };
    const sb = H.createHa({ config: { dataDir: tmpDir(), role: "standby", primaryUrl: "https://primary.example" } });
    assert.deepEqual(g(sb, "GET", "/v1/data", true), [503, "standby", undefined, "https://primary.example", "30"]);
    assert.deepEqual(g(sb, "GET", "/p/page", false), [503, "standby", undefined, "https://primary.example", "30"], "a public page is the primary's");
    for (const p of ["/health", "/v1/health", "/ready", "/admin", "/admin/ha"]) assert.equal(g(sb, "POST", p, true), false, p);
    assert.equal(g(sb, "GET", "/index.html", false), false, "the web app's own files");
    assert.equal(g(sb, "GET", "/adminx", false), false);
    assert.deepEqual(g(sb, "GET", "/adminx", true), [503, "standby", undefined, "https://primary.example", "30"], "only /admin and /admin/… are open");
    const fe = H.createHa({ config: { dataDir: tmpDir(), role: "primary" } }); fe.fence("test"); fe.fence("again");
    assert.equal(fe.view().alerts.filter(a => a.code === "fenced").length, 1, "fenced once");
    assert.deepEqual(g(fe, "GET", "/v1/data", true), [503, "fenced", undefined, undefined, "30"]);
    const pr = H.createHa({ config: { dataDir: tmpDir(), role: "primary" } });
    for (const [m, p] of [["PUT", "/v1/data"], ["GET", "/p/x"]]) assert.equal(g(pr, m, p, true), false, "a primary without a witness serves everything");
    const nl = H.createHa({ config: { dataDir: tmpDir(), role: "primary", witnessUrl: "http://127.0.0.1:9", witnessToken: "w".repeat(32), witnessLeaseMs: 2000 } });
    assert.deepEqual(g(nl, "PUT", "/v1/data", true), [503, "standby", "no_lease", undefined, "5"], "no write lease: writes refused");
    for (const [m, p, api] of [["GET", "/v1/data", true], ["HEAD", "/v1/data", true], ["OPTIONS", "/v1/data", true], ["POST", "/admin/ha", true], ["POST", "/ready", true], ["POST", "/x", false]]) assert.equal(g(nl, m, p, api), false, m + " " + p);
  });
  test("promote on a primary: already; the peer check fences on a higher epoch, alerts once on the same, and notes an unreachable peer", async () => {
    const pr = H.createHa({ config: { dataDir: tmpDir(), role: "primary" } });
    assert.deepEqual(await pr.promote(), { epoch: 0, already: true });
    let answer = { role: "standby", epoch: 9 };
    const srv = http.createServer((q, s) => { s.writeHead(200, { "Content-Type": "application/json" }); s.end(JSON.stringify(answer)); });
    await new Promise(r => srv.listen(0, "127.0.0.1", r)); cleanup.push(() => new Promise(r => srv.close(r)));
    const peer = "http://127.0.0.1:" + srv.address().port + "/";
    const dir = tmpDir(); H.writeEpochFile(dir, { epoch: 2, role: "primary" });
    const ha = H.createHa({ config: { dataDir: dir, role: "primary", peer } });
    await ha.checkPeer(); assert.equal(ha.role(), "primary", "a standby peer");
    assert.deepEqual([ha.view().peer.role, ha.view().peer.epoch, ha.view().peer.error], ["standby", 9, null]);
    answer = { role: "primary", epoch: 2 }; await ha.checkPeer(); await ha.checkPeer();
    assert.equal(ha.role(), "primary"); assert.equal(ha.view().alerts.filter(a => a.code === "two_primaries").length, 1, "the same epoch: one alert");
    answer = { role: "primary", epoch: "3" }; await ha.checkPeer(); assert.equal(ha.role(), "primary", "an epoch that is not a number");
    assert.equal(ha.view().peer.epoch, null);
    answer = { role: 7, epoch: 3 }; await ha.checkPeer(); assert.equal(ha.role(), "primary", "a role that is not a string");
    answer = null; await ha.checkPeer(); assert.deepEqual([ha.view().peer.role, ha.view().peer.epoch, ha.view().peer.error], [null, null, null], "JSON null: no role, but the peer answered");
    answer = { role: "primary", epoch: 3 }; await ha.checkPeer(); assert.equal(ha.role(), "fenced");
    assert.equal(H.readEpochFile(dir).fenced.peerEpoch, 3);
    const off = H.createHa({ config: { dataDir: tmpDir(), role: "primary", peer: "http://127.0.0.1:9" } });
    await off.checkPeer(); assert.equal(off.view().peer.error, "unreachable"); assert.equal(off.role(), "primary");
    const sbp = H.createHa({ config: { dataDir: tmpDir(), role: "standby", peer } }); answer = { role: "primary", epoch: 99 };
    await sbp.checkPeer(); assert.equal(sbp.view().peer.lastCheck, null, "a standby does not ask");
  });
  test("a lease never held is not a lease lost: no alert while the witness has not answered yet", async () => {
    const nl = H.createHa({ config: { dataDir: tmpDir(), role: "primary", witnessUrl: "http://127.0.0.1:9", witnessToken: "w".repeat(32), witnessLeaseMs: 2000 } });
    await nl.leaseTick(true);
    assert.equal(nl.writable(), false); assert.deepEqual(nl.view().alerts, []); assert.notEqual(nl.view().lease.lastError, null);
    nl.stop();
  });
  test("a failing fence hook is logged, not swallowed (clean code audit EXT-09)", async () => {
    const lines = [], logger = { info() {}, warn() {}, debug() {}, error: (msg, f) => lines.push([msg, f]) };
    const ha = H.createHa({ config: { dataDir: tmpDir(), role: "primary" }, logger });
    await ha.start({ onFenced: () => { throw new Error("stop failed"); } });
    ha.fence("test");
    assert.equal(ha.fenced(), true);
    const hit = lines.find(([m]) => /fence hook failed/.test(m));
    assert.ok(hit, "the hook's failure is logged");
    assert.equal(hit[1].err, "stop failed");
    ha.stop();
  });
});
