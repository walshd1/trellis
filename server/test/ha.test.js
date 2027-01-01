"use strict";
/**
 * Warm standby (package n-ha; src/ha.js, src/ha-feed.js, src/replica-pull.js) with real server processes: readiness in
 * each state, a base-commit data directory starting unchanged, initial and incremental replication (writes, attachments,
 * deletes), the lock and temporary files never served or copied, the replica API's token, lock-out and https rules,
 * traversal attempts on file?path, the standby refusing client routes and running no jobs, gap and instance-change
 * resync, a checksum mismatch refused, lag reporting, promotion (command line on a running standby), backup verify on the
 * promoted standby, and two processes on one data directory refused.
 * Fencing (old primary, peer self-fencing, device epochs) and the admin page: test/ha-fence.test.js.
 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const http = require("node:http");
const H = require("./ha-helpers");
const { spawnServer, waitUntil, api, tmpDir, cli, snapWith, TOKEN, REPLICA } = H;
const HAF = require("../src/ha-feed");
const RP = require("../src/replica-pull");

const NS = crypto.createHash("sha256").update(TOKEN).digest("hex");
const sha = f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const FIXTURE = path.join(__dirname, "..", "..", "app", "test", "fixtures", "upgrade", "n0-fd8ba34c", "server-data");
const copyDir = (from, to) => fs.cpSync(from, to, { recursive: true });
const rep = (base, p, token = REPLICA, headers = {}) => api(base, "GET", "/v1/replica/" + p, { token, headers });
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) { try { await f(); } catch (e) { /* */ } } });

describe("readiness and a data directory from the base commit", () => {
  test("starts unchanged as a primary: /health, /ready, /v1/health role and epoch, nothing new written, data readable", async () => {
    const dir = tmpDir("fixture"); copyDir(FIXTURE, dir);
    const before = fs.readdirSync(dir).sort();
    const s = await spawnServer({}, { dataDir: dir }); cleanup.push(() => s.stop());
    const h = await api(s.base, "GET", "/health", { token: null });
    assert.equal(h.status, 200); assert.equal(h.json.role, "primary"); assert.equal(h.json.epoch, 0); assert.equal(h.json.ready, true);
    const r = await api(s.base, "GET", "/ready", { token: null });
    assert.equal(r.status, 200); assert.deepEqual(r.json, { ready: true, role: "primary" });
    const d = await api(s.base, "GET", "/v1/data");
    assert.equal(d.status, 200); assert.equal(d.json.tasks.t1.title, "Written by the base commit");
    assert.equal(d.headers.get("x-trellis-epoch"), "0");
    const att = await api(s.base, "GET", "/v1/attachments/base/hello.txt"); assert.equal(att.text, "hello from base");
    assert.ok(!fs.existsSync(path.join(dir, "_epoch.json")), "no epoch file is written for a plain primary");
    assert.deepEqual(fs.readdirSync(dir).filter(n => n !== "_server.lock" && n !== "_server-key.json" && n !== "_untied-tokens.json" && n !== "_admin-token.txt" && !before.includes(n)), [], "no new files"); // _admin-token.txt: the decoy (src/decoy.js); _untied-tokens.json: when this version first ran (src/untied-tokens.js)
    assert.equal((await rep(s.base, "changes?since=0")).status, 404, "the replica API is off without a token");
    // the answer names no path or secret
    assert.ok(!/\/tmp|trellis-ha|token/i.test(r.text));
  });
  test("/ready is 503 with reason disk when the probe write fails", { skip: process.getuid && process.getuid() === 0 ? "root ignores folder permissions" : false }, async () => {
    const s = await spawnServer({}); cleanup.push(() => s.stop());
    fs.chmodSync(s.dataDir, 0o500);
    await new Promise(r => setTimeout(r, 1200)); // the start-up wait's probe answer is reused for a second (src/ha.js)
    try { const r = await api(s.base, "GET", "/ready", { token: null }); assert.equal(r.status, 503); assert.equal(r.json.reason, "disk"); }
    finally { fs.chmodSync(s.dataDir, 0o700); }
  });
  test("a second server on the same data directory is refused", async () => {
    const s = await spawnServer({}); cleanup.push(() => s.stop());
    const port = await H.freePort();
    const r = cli([], { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: s.dataDir, PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1" });
    assert.equal(r.status, 1); assert.match(r.stderr, /another sync server .* is running/);
  });
  test("config: bad role, short replica token, plain-http replica address refused", () => {
    const { loadConfig } = require("../src/config");
    const base = { TRELLIS_SYNC_TOKENS: TOKEN };
    assert.throws(() => loadConfig(Object.assign({ TRELLIS_SYNC_ROLE: "leader" }, base)), /TRELLIS_SYNC_ROLE/);
    assert.throws(() => loadConfig(Object.assign({ TRELLIS_SYNC_REPLICA_TOKEN: "short" }, base)), /32 to 512/);
    assert.throws(() => loadConfig(Object.assign({ TRELLIS_SYNC_REPLICA_FROM: "http://primary.example.com" }, base)), /https/);
    assert.equal(loadConfig(Object.assign({ TRELLIS_SYNC_REPLICA_FROM: "http://127.0.0.1:9/" }, base)).replicaFrom, "http://127.0.0.1:9");
    assert.equal(loadConfig(Object.assign({ TRELLIS_SYNC_REPLICA_FROM: "http://10.0.0.2", TRELLIS_SYNC_REPLICA_ALLOW_HTTP: "1" }, base)).replicaFrom, "http://10.0.0.2");
  });
});

describe("the replica API: token, lock-out, https, paths", () => {
  let p;
  before(async () => {
    p = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA, TRELLIS_SYNC_TRUST_PROXY: "1" }); cleanup.push(() => p.stop());
    await api(p.base, "PUT", "/v1/data", { body: snapWith("a1", "one") });
    fs.writeFileSync(path.join(p.dataDir, "stray.tmp"), "temp");
    fs.writeFileSync(path.join(path.dirname(p.dataDir), "outside-secret.txt"), "outside");
    fs.symlinkSync(path.join(path.dirname(p.dataDir), "outside-secret.txt"), path.join(p.dataDir, "link.txt"));
    fs.mkdirSync(path.join(p.dataDir, NS, "attachments"), { recursive: true });
    fs.symlinkSync(path.dirname(p.dataDir), path.join(p.dataDir, NS, "attachments", "up"));
  });
  test("manifest lists data files, never the lock, temporary files or symlinks", async () => {
    const r = await rep(p.base, "manifest");
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "application/x-ndjson; charset=utf-8");
    const lines = r.text.trim().split("\n").map(l => JSON.parse(l));
    const header = RP.parseManifestHeader(lines[0]); assert.equal(header.epoch, 0);
    const files = lines.slice(1, -1).map(RP.parseManifestEntry);
    assert.deepEqual(lines[lines.length - 1], { end: true, count: files.length });
    const paths = files.map(f => f.path);
    assert.ok(paths.includes(NS + "/data.json"), "data.json listed");
    assert.ok(!paths.some(x => /_server\.lock|\.tmp$|link\.txt|\/up/.test(x)), "no lock, temporary file or symlink: " + paths.join(","));
    assert.equal(files.find(f => f.path === NS + "/data.json").sha256, sha(path.join(p.dataDir, NS, "data.json")));
  });
  test("file?path returns the bytes with their sha256; traversal and excluded paths are refused", async () => {
    const ok = await fetch(p.base + "/v1/replica/file?path=" + encodeURIComponent(NS + "/data.json"), { headers: { Authorization: "Bearer " + REPLICA } });
    const buf = Buffer.from(await ok.arrayBuffer());
    assert.equal(ok.status, 200); assert.equal(ok.headers.get("x-trellis-sha256"), crypto.createHash("sha256").update(buf).digest("hex"));
    const bad = ["../outside-secret.txt", "..%2Foutside-secret.txt", "/etc/passwd", NS + "/../../outside-secret.txt", "./_secrets.json", "_server.lock", "stray.tmp", "_replica.json", "_epoch.json",
      "link.txt", NS + "/attachments/up/outside-secret.txt", NS + "\\data.json", NS + "//data.json", "%00", "", ".hidden", NS + "/attachments/up"];
    for (const b of bad) {
      const r = await fetch(p.base + "/v1/replica/file?path=" + (b.includes("%") ? b : encodeURIComponent(b)), { headers: { Authorization: "Bearer " + REPLICA } });
      const t = await r.text();
      assert.ok(r.status === 400 || r.status === 404, b + " → " + r.status);
      assert.ok(!/outside|"pid"/.test(t), b + " leaked: " + t.slice(0, 80));
    }
    assert.equal(HAF.safeRel("a/b/c.json"), "a/b/c.json");
    for (const b of ["a/../b", "../a", "/a", "a//b", "a/./b", "a\\b", ".git/x", "x.tmp", "_server.lock", "_before-restore-1/x", "models/x", "a\0b"]) assert.equal(HAF.safeRel(b), null, b);
  });
  test("wrong tokens: 401, audited replica.fail, then a lock-out (429) even for the right token", async () => {
    const q = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }); cleanup.push(() => q.stop());
    assert.equal((await rep(q.base, "status", null)).status, 401);
    for (let i = 0; i < 9; i++) assert.equal((await rep(q.base, "status", "wrong-token-0123456789-0123456789-xx")).status, 401);
    const locked = await rep(q.base, "status");
    assert.equal(locked.status, 429); assert.ok(Number(locked.headers.get("retry-after")) > 0);
    const audit = fs.readFileSync(path.join(q.dataDir, "_audit.log"), "utf8");
    assert.match(audit, /"event":"replica.fail"/); assert.ok(!audit.includes("wrong-token"), "the wrong token is not logged");
  });
  test("plain http from a non-loopback client is refused (403 https_required); https through a trusted proxy works; connect audited", async () => {
    const far = { "X-Forwarded-For": "203.0.113.7" };
    const r = await rep(p.base, "status", REPLICA, far);
    assert.equal(r.status, 403); assert.equal(r.json.code, "https_required");
    const s = await rep(p.base, "status", REPLICA, Object.assign({ "X-Forwarded-Proto": "https" }, far));
    assert.equal(s.status, 200); assert.equal(s.json.role, "primary");
    assert.match(fs.readFileSync(path.join(p.dataDir, "_audit.log"), "utf8"), /"event":"replica.connect"/);
  });
  test("changes: instance mismatch and a seq past the head ask for a resync; writes appear with sha256", async () => {
    const st = (await rep(p.base, "status")).json;
    assert.equal((await rep(p.base, `changes?since=0&instance=other`)).json.resync, true);
    assert.equal((await rep(p.base, `changes?since=${st.seq + 99}&instance=${st.instance}`)).json.resync, true);
    const waiting = rep(p.base, `changes?since=${st.seq}&instance=${st.instance}&wait=10`);
    await new Promise(r => setTimeout(r, 200));
    await api(p.base, "PUT", "/v1/data", { body: snapWith("a2", "two") });
    // the long poll wakes on the first change, which can be the audit head the PUT writes first: read on until data.json shows
    let c = RP.parseChanges((await waiting).json), seen = c.changes.slice(), d;
    for (let i = 0; i < 20 && !(d = seen.find(x => x.path === NS + "/data.json")); i++) {
      c = RP.parseChanges((await rep(p.base, `changes?since=${c.seq}&instance=${st.instance}&wait=2`)).json); seen = seen.concat(c.changes);
    }
    assert.ok(d, "data.json in the feed: " + JSON.stringify(seen));
    assert.match(d.sha256, /^[a-f0-9]{64}$/);
  });
});

describe("replication to a standby, promotion", () => {
  let p, s;
  before(async () => {
    p = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA, TRELLIS_SYNC_INTEGRATIONS_TICK_MS: "200", TRELLIS_SYNC_REPLICA_SCAN_MS: "300" }); cleanup.push(() => p.stop());
    await api(p.base, "PUT", "/v1/data", { body: snapWith("r1", "before the standby") });
    await api(p.base, "PUT", "/v1/attachments/keep/a.txt", { body: "attachment A" });
    await api(p.base, "PUT", "/v1/attachments/gone/b.txt", { body: "attachment B" });
    fs.writeFileSync(path.join(p.dataDir, "x.tmp"), "never copied");
    s = await spawnServer({ TRELLIS_SYNC_ROLE: "standby", TRELLIS_SYNC_REPLICA_FROM: p.base, TRELLIS_SYNC_REPLICA_TOKEN: REPLICA, TRELLIS_SYNC_PRIMARY_URL: "https://sync.example.com", TRELLIS_SYNC_INTEGRATIONS_TICK_MS: "200" }); cleanup.push(() => s.stop());
  });
  const same = rel => { try { return sha(path.join(p.dataDir, rel)) === sha(path.join(s.dataDir, rel)); } catch (e) { return false; } };
  test("initial copy: data, attachments, secrets, audit log; never the lock or temporary files", async () => {
    await waitUntil(() => same(NS + "/data.json") && same(NS + "/attachments/gone/b.txt") && same("_audit.log") && fs.existsSync(path.join(s.dataDir, "_replica.json")), 30000, () => "initial copy; still different or missing: " + [NS + "/data.json", NS + "/attachments/gone/b.txt", "_audit.log"].filter(r => !same(r)).concat(fs.existsSync(path.join(s.dataDir, "_replica.json")) ? [] : ["_replica.json"]).join(", ") + "; _audit.log bytes primary/standby: " + [p, s].map(n => { try { return fs.statSync(path.join(n.dataDir, "_audit.log")).size; } catch (e) { return "none"; } }).join("/") + "; standby log: " + s.logs().slice(-600)); // generous: the full suite runs many servers at once; the position is written after the files land
    assert.ok(same("_secrets.json") || !fs.existsSync(path.join(p.dataDir, "_secrets.json")));
    assert.ok(!fs.existsSync(path.join(s.dataDir, "x.tmp")));
    assert.notEqual(fs.readFileSync(path.join(s.dataDir, "_server.lock"), "utf8"), fs.readFileSync(path.join(p.dataDir, "_server.lock"), "utf8"), "each keeps its own lock");
    const rj = JSON.parse(fs.readFileSync(path.join(s.dataDir, "_replica.json"), "utf8"));
    assert.ok(rj.instance && Number.isInteger(rj.seq) && rj.lastOk); assert.equal(rj.epoch, 0);
  });
  test("incremental: a sync, a new attachment and a delete reach the standby", async () => {
    await api(p.base, "PUT", "/v1/data", { body: snapWith("r2", "after the standby") });
    await api(p.base, "PUT", "/v1/attachments/keep/c.txt", { body: "attachment C" });
    assert.equal((await api(p.base, "DELETE", "/v1/attachments/gone/b.txt")).status, 200);
    await waitUntil(() => same(NS + "/data.json") && same(NS + "/attachments/keep/c.txt") && !fs.existsSync(path.join(s.dataDir, NS, "attachments/gone/b.txt")), 30000, "incremental");
    assert.match(fs.readFileSync(path.join(s.dataDir, NS, "data.json"), "utf8"), /after the standby/);
  });
  test("a file written by another process on the primary (the host's command line) arrives through the scan", async () => {
    fs.writeFileSync(path.join(p.dataDir, "_outside.json"), JSON.stringify({ by: "outside" }));
    await waitUntil(() => same("_outside.json"), 30000, "the scan reported it"); // generous, as above: many servers at once
    fs.rmSync(path.join(p.dataDir, "_outside.json"));
    await waitUntil(() => !fs.existsSync(path.join(s.dataDir, "_outside.json")), 30000, "and its removal");
  });
  test("the standby refuses client routes (503 standby + primary + Retry-After), serves /health; /ready 503; lag reported", async () => {
    const d = await api(s.base, "GET", "/v1/data");
    assert.equal(d.status, 503); assert.equal(d.json.code, "standby"); assert.equal(d.json.primary, "https://sync.example.com"); assert.equal(d.headers.get("retry-after"), "30");
    assert.equal((await api(s.base, "PUT", "/v1/data", { body: snapWith("x", "write to standby") })).status, 503);
    assert.equal((await api(s.base, "POST", "/v1/capture", { body: { text: "x" } })).status, 503);
    assert.equal((await api(s.base, "GET", "/p/whatever", { token: null })).status, 503);
    const h = await api(s.base, "GET", "/health", { token: null }); assert.equal(h.status, 200); assert.equal(h.json.role, "standby"); assert.equal(h.json.ready, false);
    const r = await api(s.base, "GET", "/ready", { token: null }); assert.equal(r.status, 503); assert.equal(r.json.reason, "standby");
    // caught up and following: lagChanges keeps its last value while a round that failed (following false) backs off
    const v = await waitUntil(async () => { const x = await api(s.base, "GET", "/v1/health", { token: REPLICA }); const r = x.json.ha && x.json.ha.replica; return r && r.lagChanges === 0 && r.following === true && r; }, 30000, "lag");
    assert.equal(typeof v.lagSeconds, "number"); assert.ok(v.lagSeconds < 30); assert.equal(v.following, true);
    assert.equal((await api(s.base, "GET", "/v1/health", { token: null })).json.ha, undefined, "no lag for anonymous callers");
    // the scheme is case-insensitive (RFC 9110), as on every other route
    const lower = await fetch(s.base + "/v1/health", { headers: { Authorization: "bearer " + REPLICA } }).then(r => r.json());
    assert.ok(lower.ha && lower.ha.replica, "a lower-case \"bearer\" with the replica token also gets the ha view");
    assert.equal((await rep(s.base, "status")).status, 503, "a standby has no replica API");
  });
  test("the standby runs no background jobs and writes nothing of its own into the replicated files", async () => {
    await new Promise(r => setTimeout(r, 800)); // several job ticks
    assert.match(s.logs(), /standby: serving no clients/);
    const own = (await HAF.listFiles(s.dataDir)).map(f => f.rel).filter(rel => !fs.existsSync(path.join(p.dataDir, rel)));
    assert.deepEqual(own, [], "files only the standby has");
    assert.ok(!fs.existsSync(path.join(s.dataDir, "_audit.log")) || same("_audit.log"));
  });
  test("primary restart (new instance): the standby resyncs and keeps up", async () => {
    await p.stop();
    p = await spawnServer({ TRELLIS_SYNC_REPLICA_TOKEN: REPLICA }, { dataDir: p.dataDir, port: p.port }); cleanup.push(() => p.stop());
    await api(p.base, "PUT", "/v1/data", { body: snapWith("r3", "after restart") });
    // the standby's retries back off (1, 2, 4 … 30 s) while the primary is down, and a restart under the full suite's load
    // can take several seconds: allow one whole back-off step past the restart
    await waitUntil(() => same(NS + "/data.json"), 45000, "after primary restart");
    // the resync count is updated when the resync finishes, which can be just after its files land
    const v = await waitUntil(async () => { const r = (await api(s.base, "GET", "/v1/health", { token: REPLICA })).json.ha.replica; return r && r.resyncs >= 2 && r; }, 10000, "resync counted").catch(async () => (await api(s.base, "GET", "/v1/health", { token: REPLICA })).json.ha.replica);
    assert.ok(v.resyncs >= 2, "resynced again: " + v.resyncs);
  });
  test("promote on the command line: the running standby becomes the primary (epoch 1), serves sync, devices re-push", async () => {
    await waitUntil(() => same(NS + "/data.json"), 10000);
    await p.stop();
    const r = cli(["promote", "--data", s.dataDir]);
    assert.equal(r.status, 0, r.stderr + r.stdout); assert.match(r.stdout, /now the primary, epoch 1/);
    const h = await waitUntil(async () => { const x = await api(s.base, "GET", "/health", { token: null }); return x.json.role === "primary" && x.json; }, 10000, "role primary");
    assert.equal(h.epoch, 1);
    assert.equal((await api(s.base, "GET", "/ready", { token: null })).status, 200);
    const d = await api(s.base, "GET", "/v1/data"); assert.equal(d.status, 200); assert.ok(d.json.tasks.r3, "the replicated data is served");
    assert.equal(d.headers.get("x-trellis-epoch"), "1");
    // a device re-pushes what the standby lacked: merged, nothing lost
    const put = await api(s.base, "PUT", "/v1/data", { body: snapWith("late", "only on the device") });
    assert.equal(put.status, 200);
    const d2 = await api(s.base, "GET", "/v1/data"); assert.ok(d2.json.tasks.late && d2.json.tasks.r1 && d2.json.tasks.r3);
    const ep = JSON.parse(fs.readFileSync(path.join(s.dataDir, "_epoch.json"), "utf8")); assert.equal(ep.epoch, 1); assert.equal(ep.role, "primary");
    assert.match(fs.readFileSync(path.join(s.dataDir, "_audit.log"), "utf8"), /"event":"ha.promote"/);
    assert.equal(cli(["audit", "verify", "--data-dir", s.dataDir]).status, 0, "the audit chain is intact on the promoted standby");
  });
  test("backup and verify are clean on the promoted standby", async () => {
    const dest = tmpDir("bk");
    const b = cli(["backup", dest, "--data-dir", s.dataDir]); assert.equal(b.status, 0, b.stderr);
    const dirName = fs.readdirSync(dest)[0];
    const v = cli(["verify", path.join(dest, dirName)]); assert.equal(v.status, 0, v.stderr + v.stdout);
    const m = JSON.parse(fs.readFileSync(path.join(dest, dirName, "backup.json"), "utf8"));
    assert.ok(m.files.some(f => f.path === "_epoch.json"), "the epoch and fence file is in the backup (docs/OPERATIONS.md \"Damaged state files\" restores it from there)");
  });
});

describe("the standby's parsers and puller against a fake primary", () => {
  /** A fake primary: manifest with one file whose bytes do not match the sha it sends. */
  function fakePrimary(files, { lie = false, epoch = 0 } = {}) {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      if (u.pathname === "/v1/replica/manifest") { res.writeHead(200); res.write(JSON.stringify({ epoch, instance: "fake1", seq: 1 }) + "\n"); for (const [p, b] of Object.entries(files)) res.write(JSON.stringify({ path: p, sha256: crypto.createHash("sha256").update(b).digest("hex"), size: b.length }) + "\n"); return res.end(JSON.stringify({ end: true, count: Object.keys(files).length }) + "\n"); }
      if (u.pathname === "/v1/replica/file") { const b = files[u.searchParams.get("path")]; if (!b) { res.writeHead(404); return res.end("{}"); } const h = crypto.createHash("sha256").update(lie ? "other" : b).digest("hex"); res.writeHead(200, { "X-Trellis-Sha256": h, "Content-Length": b.length }); return res.end(b); }
      if (u.pathname === "/v1/replica/changes") { res.writeHead(200, { "Content-Type": "application/json" }); return setTimeout(() => res.end(JSON.stringify({ epoch, instance: "fake1", seq: 1, changes: [] })), 100); }
      res.writeHead(404); res.end("{}");
    });
    cleanup.push(() => new Promise(c => { srv.closeAllConnections(); srv.close(() => c()); }));
    return new Promise(r => srv.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise(c => { srv.closeAllConnections(); srv.close(c); }) })));
  }
  test("a checksum mismatch is refused and nothing is written", async () => {
    const f = await fakePrimary({ "aa/data.json": Buffer.from("{\"x\":1}") }, { lie: true });
    const dir = tmpDir("sb");
    const alerts = [];
    const pl = RP.createPuller({ dataDir: dir, from: f.base, token: REPLICA, onAlert: c => alerts.push(c) });
    await assert.rejects(pl.resyncNow(), e => e.code === "sha_mismatch");
    assert.ok(!fs.existsSync(path.join(dir, "aa", "data.json"))); assert.equal(pl.status().refused, 1);
    assert.ok(!fs.existsSync(path.join(dir, "aa")) || !fs.readdirSync(path.join(dir, "aa")).some(n => n.endsWith(".tmp")), "no temporary file left");
    await f.close();
  });
  test("a primary with a lower epoch than the standby's is not followed (alert), a good one is", async () => {
    const f = await fakePrimary({ "bb/data.json": Buffer.from("{}") }, { epoch: 1 });
    const dir = tmpDir("sb2"); const alerts = [];
    const lower = RP.createPuller({ dataDir: dir, from: f.base, token: REPLICA, ownEpoch: () => 2, onAlert: c => alerts.push(c) });
    assert.equal(await lower.resyncNow(), false); assert.deepEqual(alerts, ["primary_epoch_lower"]);
    assert.ok(!fs.existsSync(path.join(dir, "bb")));
    let learnt = null;
    const ok = RP.createPuller({ dataDir: dir, from: f.base, token: REPLICA, ownEpoch: () => 0, setEpoch: e => { learnt = e; } });
    assert.equal(await ok.resyncNow(), true); assert.equal(learnt, 1); assert.equal(fs.readFileSync(path.join(dir, "bb", "data.json"), "utf8"), "{}");
    await f.close();
  });
  test("first seeding moves a data directory's own files aside; a manifest with an unsafe path is refused", async () => {
    const f = await fakePrimary({ "cc/data.json": Buffer.from("{\"p\":1}") });
    const dir = tmpDir("sb3"); fs.mkdirSync(path.join(dir, "old")); fs.writeFileSync(path.join(dir, "old", "data.json"), "mine");
    const pl = RP.createPuller({ dataDir: dir, from: f.base, token: REPLICA });
    assert.equal(await pl.resyncNow(), true);
    const aside = fs.readdirSync(dir).find(n => n.startsWith("_before-standby-"));
    assert.ok(aside); assert.equal(fs.readFileSync(path.join(dir, aside, "old", "data.json"), "utf8"), "mine");
    assert.ok(!fs.existsSync(path.join(dir, "old")));
    await f.close();
    assert.throws(() => RP.parseManifestEntry({ path: "../x", sha256: "a".repeat(64), size: 1 }), /invalid/);
    assert.throws(() => RP.parseChanges({ epoch: 0, instance: "i", seq: 2, changes: [{ seq: 1, path: "a/../../b", deleted: true }] }), /invalid/);
    assert.throws(() => RP.parseChanges({ epoch: 0, instance: "i", seq: 1, changes: [{ seq: 2, path: "a", sha256: "a".repeat(64), size: 1 }] }), /invalid/, "seq past the head");
    assert.throws(() => RP.parseChanges({ epoch: -1, instance: "i", seq: 1, changes: [] }), /invalid/);
  });
  test("feed: a gap past the ring asks for a resync; deletes and folder removal are entries", async () => {
    const dir = tmpDir("feed");
    const feed = HAF.createFeed(dir, { max: 3, scanMs: 0, instance: "inst" });
    try {
      for (let i = 0; i < 5; i++) { const f = path.join(dir, "f" + i + ".json"); fs.writeFileSync(f, String(i)); HAF.noteWrite(f); }
      // on a time-out, say how far the feed got (it failed once in CI with no more than "timed out")
      const where = () => "the feed did not reach seq 5: " + JSON.stringify(Object.assign({ noted: feed.noted() }, feed.stats()));
      await waitUntil(() => feed.seq() === 5, 10000, where);
      assert.equal(feed.since(0, "inst").resync, true, "seq 1 left the ring");
      const c = feed.since(2, "inst"); assert.deepEqual(c.changes.map(x => x.path), ["f2.json", "f3.json", "f4.json"]);
      fs.rmSync(path.join(dir, "f4.json")); HAF.noteDelete(path.join(dir, "f4.json"));
      HAF.noteWrite(path.join(dir, "_server.lock")); HAF.noteWrite(path.join(dir, "a.tmp")); HAF.noteWrite("/elsewhere/x.json");
      await waitUntil(() => feed.seq() === 6, 10000, () => where().replace("seq 5", "seq 6"));
      assert.deepEqual(feed.since(5, "inst").changes, [{ seq: 6, path: "f4.json", deleted: true }]);
      fs.writeFileSync(path.join(dir, "g.json"), "new"); assert.equal(await feed.scan(), 1, "the scan reports an unreported file");
    } finally { feed.close(); }
  });
  test("feed: a file written while a scan is listing the folder is not reported as deleted", async () => {
    // The scan lists the folder, then takes every known file missing from that list as removed. A file written and
    // noted after the list was read, and hashed before the scan got to that step, was reported as a delete: a standby
    // removed a file the primary has until the next scan (this is what made the test above fail in CI now and then).
    const dir = tmpDir("feed-race");
    const fsp = require("node:fs/promises"), realDir = fsp.readdir;
    const feed = HAF.createFeed(dir, { scanMs: 0, instance: "inst" });
    try {
      await feed.scan(); // the first scan only learns what is there
      const late = path.join(dir, "late.json"); let once = true;
      fsp.readdir = async function (p, ...a) {
        const list = await realDir.call(this, p, ...a);
        if (once && p === dir) { once = false; fs.writeFileSync(late, "x"); HAF.noteWrite(late); await waitUntil(() => feed.seq() === 1, 10000); }
        return list; // read before the write: the file is not in it
      };
      assert.equal(await feed.scan(), 0, "the scan adds no entry for the file");
      assert.deepEqual(feed.since(0, "inst").changes.map(x => [x.path, !!x.deleted]), [["late.json", false]]);
      fsp.readdir = realDir;
      assert.equal(await feed.scan(), 0, "and the next scan knows the file");
      fs.rmSync(late); assert.equal(await feed.scan(), 1, "a file really removed without a note is still reported");
      await waitUntil(() => feed.seq() === 2, 10000);
      assert.deepEqual(feed.since(1, "inst").changes, [{ seq: 2, path: "late.json", deleted: true }]);
    } finally { fsp.readdir = realDir; feed.close(); }
  });
  test("feed: a file that is there but cannot be read now (EMFILE) is never reported or listed as deleted", async () => {
    const dir = tmpDir("feed-emfile");
    const fsp = require("node:fs/promises"), realRead = fsp.readFile, realStat = fsp.stat;
    const target = path.join(dir, "keep.json"); let fail = 0;
    const emfile = () => Object.assign(new Error("too many open files"), { code: "EMFILE" });
    fsp.readFile = function (p, ...a) { if (p === target && fail > 0) { fail--; return Promise.reject(emfile()); } return realRead.call(this, p, ...a); };
    const feed = HAF.createFeed(dir, { scanMs: 0, instance: "inst" });
    try {
      fs.writeFileSync(target, "kept"); fail = 2; HAF.noteWrite(target);
      await waitUntil(() => feed.seq() === 1, 10000, "the entry is read again after the error");
      const [e] = feed.since(0, "inst").changes;
      assert.equal(e.deleted, undefined, "not a delete: " + JSON.stringify(e)); assert.equal(e.size, 4); assert.match(e.sha256, /^[a-f0-9]{64}$/);
      // the manifest ends early (the standby tries again) instead of leaving the file out, which a standby takes as a delete
      fail = 1e9; fs.writeFileSync(target, "changed");
      await assert.rejects(async () => { for await (const x of feed.manifest()) void x; }, /too many open files/);
      fail = 0;
      fsp.stat = function (p, ...a) { return p === target ? Promise.reject(emfile()) : realStat.call(this, p, ...a); };
      await assert.rejects(() => HAF.listFiles(dir), /too many open files/, "the scan's walk fails rather than miss the file");
      fsp.stat = realStat;
      fs.rmSync(target); HAF.noteWrite(target); // written then gone: that is a delete
      await waitUntil(() => feed.seq() === 2);
      assert.equal(feed.since(1, "inst").changes[0].deleted, true);
    } finally { fsp.readFile = realRead; fsp.stat = realStat; feed.close(); }
  });
});
