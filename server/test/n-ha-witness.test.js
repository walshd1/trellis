"use strict";
/**
 * Warm standby, part 3 (package n-ha): the witness and its write lease (src/witness.js, src/ha.js). The witness's rules
 * (acquire, held, superseded, takeover, renew, release, a monotonic epoch, a restart keeps the last lease live); clock-skew
 * safety (the holder's lease ends before the witness's, with a holder clock 15 % slow and a slow network); a partition
 * simulated with in-process servers and a cuttable link to the witness: only one side accepts writes at any moment, a
 * promotion is refused while the old primary holds the lease and granted once it lapsed, the old primary fences itself
 * when the link heals; lease expiry and recovery (writes and the onLease hook); a planned stop releases the lease; the
 * `promote` command asks the witness; no witness configured keeps the pair as before. Two regressions found by the model
 * check (test/n-ha-model.test.js): a write that passed the gate is refused at commit once the lease ran out (a slow
 * upload), and the app restarted in place after a promotion keeps the lease it took (no late release ends it).
 * Run: `cd server && node --test test/n-ha-witness.test.js`.
 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { createWitness, createLeaseClient, HOLDER_FRACTION } = require("../src/witness");
const { loadConfig } = require("../src/config");
const { createApp } = require("../src/app");
const { createLogger } = require("../src/log");
const { readEpochFile } = require("../src/ha");
const { waitUntil, snapWith, TOKEN } = require("./n-ha-helpers");

const WTOKEN = "witness-token-0123456789-abcdefghijklmnop";
const tmp = tag => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-witness-" + tag + "-"));
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) { try { await f(); } catch (e) { /* */ } } });

/** A TCP relay to target whose link can be cut (every connection dropped, new ones refused) and healed. */
async function cuttableLink(targetPort) {
  const socks = new Set(); let cut = false;
  const srv = net.createServer(c => {
    if (cut) { c.destroy(); return; }
    const u = net.connect(targetPort, "127.0.0.1");
    socks.add(c); socks.add(u);
    c.pipe(u); u.pipe(c);
    const end = () => { c.destroy(); u.destroy(); socks.delete(c); socks.delete(u); };
    c.on("error", end); u.on("error", end); c.on("close", end); u.on("close", end);
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  cleanup.push(() => new Promise(r => { for (const s of socks) s.destroy(); srv.close(() => r()); }));
  return { url: `http://127.0.0.1:${srv.address().port}`, cut() { cut = true; for (const s of socks) s.destroy(); socks.clear(); }, heal() { cut = false; } };
}

/** An in-process sync server (its HA part started) with its own lease holder id. */
async function server(env, holder, hooks = {}) {
  const dataDir = tmp("data");
  const config = loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, env));
  config.witnessHolder = holder; config.integrationsTickMs = 0;
  const app = createApp(config, { logger: createLogger("silent") });
  fs.writeFileSync(path.join(dataDir, "_server.lock"), JSON.stringify({ pid: process.pid })); // /ready checks it (server.js writes it)
  await app.ha.start(hooks);
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  cleanup.push(async () => { app.ha.stop(); await new Promise(r => { app.server.close(() => r()); app.server.closeAllConnections(); }); });
  const put = async (id, title) => { const r = await fetch(base + "/v1/data", { method: "PUT", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(snapWith(id, title)) }); return { status: r.status, json: await r.json().catch(() => null) }; };
  const get = async p => { const r = await fetch(base + p, { headers: { Authorization: "Bearer " + TOKEN } }); return { status: r.status, json: await r.json().catch(() => null) }; };
  return { app, ha: app.ha, base, dataDir, put, get };
}
/** A witness on a free loopback port (stopped after the suite) → the witness with {port, url, dataDir}. */
async function startWitness(dataDir = tmp("w"), opts = {}) {
  const w = createWitness(Object.assign({ token: WTOKEN, dataDir }, opts));
  const port = await w.start(0, "127.0.0.1"); cleanup.push(() => w.stop());
  return Object.assign(w, { port, url: `http://127.0.0.1:${port}`, dataDir });
}

describe("the witness's rules", () => {
  let t = 0; const now = () => t;
  const H1 = "holder-one-aaaa", H2 = "holder-two-bbbb";
  test("acquire, held, renew, takeover after expiry, superseded, release; the epoch only grows", () => {
    const w = createWitness({ token: WTOKEN, dataDir: tmp("rules"), now });
    assert.deepEqual(w.decide({ op: "acquire", holder: H1, epoch: 0, ttlMs: 1000 }), { granted: true, epoch: 0, ttlMs: 1000 });
    const held = w.decide({ op: "acquire", holder: H2, epoch: 0, ttlMs: 1000, takeover: true });
    assert.equal(held.granted, false); assert.equal(held.code, "held"); assert.equal(held.retryAfterMs, 1000);
    t = 900; assert.equal(w.decide({ op: "renew", holder: H1, epoch: 0, ttlMs: 1000 }).granted, true);
    t = 1800; assert.equal(w.decide({ op: "acquire", holder: H2, epoch: 1, ttlMs: 1000, takeover: true }).code, "held", "renewed: still live");
    t = 2000; const tk = w.decide({ op: "acquire", holder: H2, epoch: 1, ttlMs: 1000, takeover: true });
    assert.deepEqual(tk, { granted: true, epoch: 1, ttlMs: 1000 }, "expired: the takeover is granted at a higher epoch");
    assert.equal(w.decide({ op: "renew", holder: H1, epoch: 0, ttlMs: 1000 }).code, "superseded", "the old holder learns it was superseded");
    t = 5000; assert.equal(w.decide({ op: "acquire", holder: H1, epoch: 0, ttlMs: 1000 }).code, "superseded", "even after expiry an older epoch can't come back");
    assert.equal(w.decide({ op: "renew", holder: H2, epoch: 1, ttlMs: 1000 }).granted, true, "the holder renews after expiry: nobody took it");
    assert.equal(w.decide({ op: "release", holder: H2, epoch: 1 }).released, true);
    const again = w.decide({ op: "acquire", holder: H1, epoch: 1, ttlMs: 1000, takeover: true });
    assert.equal(again.granted, true); assert.equal(again.epoch, 2, "released: a takeover needs no wait, and the epoch still grows");
    assert.throws(() => w.decide({ op: "acquire", holder: "x", epoch: 0 }), /holder/);
  });
  test("a restarted witness keeps the last holder's lease live for one more ttl (unless it was released)", () => {
    const dir = tmp("restart"); t = 0;
    const w1 = createWitness({ token: WTOKEN, dataDir: dir, now });
    w1.decide({ op: "acquire", holder: H1, epoch: 3, ttlMs: 2000 });
    t = 100000; // long after: the new process does not know when the lease was last renewed
    const w2 = createWitness({ token: WTOKEN, dataDir: dir, now });
    assert.equal(w2.decide({ op: "acquire", holder: H2, epoch: 4, takeover: true, ttlMs: 2000 }).code, "held");
    assert.equal(w2.decide({ op: "renew", holder: H1, epoch: 3, ttlMs: 2000 }).granted, true);
    w2.decide({ op: "release", holder: H1, epoch: 3 });
    const w3 = createWitness({ token: WTOKEN, dataDir: dir, now });
    assert.equal(w3.decide({ op: "acquire", holder: H2, epoch: 4, takeover: true, ttlMs: 2000 }).granted, true);
  });
  test("the HTTP API needs the token", async () => {
    const w = await startWitness();
    assert.equal((await fetch(w.url + "/health")).status, 200);
    const bad = await fetch(w.url + "/witness/lease", { method: "POST", headers: { Authorization: "Bearer " + "x".repeat(40) }, body: "{}" });
    assert.equal(bad.status, 401);
    const c = createLeaseClient({ url: w.url, token: WTOKEN, ttlMs: 2000, holder: H1 });
    assert.equal((await c.acquire({ minEpoch: 0 })).granted, true); assert.ok(c.valid());
    const st = await (await fetch(w.url + "/witness/status", { headers: { Authorization: "Bearer " + WTOKEN } })).json();
    assert.equal(st.live, true); assert.equal(st.holder, H1.slice(0, 8));
  });
});

describe("clock-skew safety", () => {
  test("wrong tokens count per network (an IPv6 /64 shares one budget); the answers are no-store; an unreachable witness reads as unreachable", async () => {
    const w = createWitness({ token: WTOKEN, dataDir: tmp("w-net"), allowHttp: true });
    const call = async (ip, auth) => {
      const res = { status: 0, headers: {}, headersSent: false, writeHead(s, h) { this.status = s; this.headers = h; this.headersSent = true; }, end() {} };
      const req = { url: "/witness/status", method: "GET", headers: { authorization: auth }, socket: { remoteAddress: ip, encrypted: false } };
      await w.handle(req, res); return res;
    };
    for (let i = 0; i < 20; i++) assert.equal((await call(`2001:db8:1:2::${(i + 1).toString(16)}`, "Bearer " + "x".repeat(40))).status, 401);
    const r = await call("2001:db8:1:2::ffff", "Bearer " + WTOKEN);
    assert.equal(r.status, 429, "a new address in the same /64 is still over the limit");
    const ok = await call("2001:db8:9:9::1", "Bearer " + WTOKEN);
    assert.equal(ok.status, 200); assert.equal(ok.headers["Cache-Control"], "no-store");
    const c = createLeaseClient({ url: "http://127.0.0.1:9", token: WTOKEN, ttlMs: 2000, holder: "holder-one-aaaa" });
    await assert.rejects(c.acquire({ minEpoch: 0 })); assert.match(c.state().lastError, /unreachable|timeout/);
  });
  test("the holder's lease ends before the witness's, with a holder clock 12 % slow, a witness clock 5 % fast and 200 ms of network delay", async () => {
    let real = 0; const TTL = 10000, DELAY = 200;
    const w = createWitness({ token: WTOKEN, dataDir: tmp("skew"), now: () => real * 1.05 + 5000 }); // the witness's own clock: 5 % fast and offset
    const holderNow = () => real * 0.88 - 777; // the holder's clock: 12 % slow, another offset (rate ratio 0.84 > 0.8)
    const request = async body => { real += DELAY; const r = w.decide(body); real += DELAY; return r; };
    const c = createLeaseClient({ url: "http://unused", token: WTOKEN, ttlMs: TTL, holder: "holder-skew-1", now: holderNow, request });
    const sentAt = real;
    assert.equal((await c.acquire({ minEpoch: 0 })).granted, true);
    // walk real time: whenever the holder still believes it holds the lease, the witness must still refuse anyone else
    let lastValid = null;
    for (real = sentAt; real < sentAt + 3 * TTL; real += 5) {
      const other = w.decide({ op: "acquire", holder: "holder-skew-2", epoch: 1, takeover: true, ttlMs: TTL });
      if (other.granted) { assert.ok(!c.valid(), "the witness handed the lease on while the holder still wrote, at real " + real); break; }
      if (c.valid()) lastValid = real;
    }
    assert.ok(lastValid !== null && lastValid > sentAt, "the holder held it for a while");
    assert.ok(HOLDER_FRACTION < 1);
  });
  test("a lease the holder could not renew lapses on its own; a denial ends it at once", async () => {
    let t = 0; let fail = false;
    const w = createWitness({ token: WTOKEN, dataDir: tmp("lapse"), now: () => t });
    const c = createLeaseClient({ url: "http://unused", token: WTOKEN, ttlMs: 1000, holder: "holder-lapse-1", now: () => t, request: async b => { if (fail) throw new Error("ECONNREFUSED"); return w.decide(b); } });
    await c.acquire(); assert.ok(c.valid()); assert.equal(c.remainingMs(), 1000 * HOLDER_FRACTION);
    fail = true; t = 500; await assert.rejects(c.renew(0)); assert.ok(c.valid(), "still valid until it runs out");
    t = 800; assert.ok(!c.valid());
    fail = false; t = 900; assert.equal((await c.renew(0)).granted, true); assert.ok(c.valid(), "renewed: nobody took it");
    t = 3000; w.decide({ op: "acquire", holder: "holder-lapse-2", epoch: 1, takeover: true, ttlMs: 1000 });
    t = 3001; const r = await c.renew(0); assert.equal(r.code, "superseded"); assert.ok(!c.valid());
  });
});

describe("a partition between a primary / standby pair (in-process servers)", () => {
  let w, linkA, linkB, A, B; const LEASE = 1500;
  before(async () => {
    w = await startWitness();
    linkA = await cuttableLink(w.port); linkB = await cuttableLink(w.port);
    const env = { TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN, TRELLIS_SYNC_WITNESS_LEASE_MS: String(LEASE) };
    A = await server(Object.assign({ TRELLIS_SYNC_WITNESS_URL: linkA.url }, env), "holder-server-A");
    B = await server(Object.assign({ TRELLIS_SYNC_WITNESS_URL: linkB.url, TRELLIS_SYNC_ROLE: "standby" }, env), "holder-server-B");
  });
  test("the primary takes writes once it holds the lease; the standby takes none", async () => {
    assert.equal(A.ha.writable(), true);
    assert.equal((await A.put("p1", "before the partition")).status, 200);
    const sb = await B.put("p2", "x"); assert.equal(sb.status, 503); assert.equal(sb.json.code, "standby");
    const h = await A.get("/v1/health"); assert.equal(h.json.lease, true); assert.equal(h.json.ready, true);
  });
  test("promote is refused while the old primary holds the lease (409 lease_held, recorded)", async () => {
    await assert.rejects(B.ha.promote("test"), e => e.status === 409 && e.extra.code === "lease_held");
    assert.equal(B.ha.role(), "standby");
    assert.equal(readEpochFile(B.dataDir).promoteRefused.code, "lease_held");
  });
  test("cut off from the witness, the old primary stops taking writes before the standby can be promoted; never both", async () => {
    linkA.cut();
    const rounds = []; let promoted = null; let i = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      const [a, b] = await Promise.all([A.put("a" + i, "on A " + i), B.put("b" + i, "on B " + i)]);
      rounds.push([a.status, b.status, a.json && a.json.reason]);
      if (a.status !== 200 && w.state().live) rounds.firstRefusedWhileWitnessLive = true;
      if (!promoted && B.ha.role() === "standby") promoted = await B.ha.promote("test").then(r => r, () => null);
      if (b.status === 200 && rounds.filter(r => r[1] === 200).length >= 3) break;
      i++; await new Promise(r => setTimeout(r, 25));
    }
    assert.ok(promoted && promoted.epoch === 1, "the promotion was granted once the lease lapsed: epoch 1");
    assert.ok(rounds.some(r => r[0] === 200), "A wrote at first");
    assert.ok(rounds.some(r => r[1] === 200), "B writes after its promotion");
    assert.equal(rounds.filter(r => r[0] === 200 && r[1] === 200).length, 0, "never both sides at once");
    assert.ok(rounds.firstRefusedWhileWitnessLive, "A stopped while the witness still counted its lease");
    const refused = rounds.find(r => r[0] === 503); assert.equal(refused[2], "no_lease");
    const ready = await A.get("/ready"); assert.equal(ready.status, 503); assert.equal(ready.json.reason, "lease");
    assert.equal(A.ha.role(), "primary", "A does not know yet: it just refuses writes");
  });
  test("when the link heals the old primary learns it was superseded and fences itself", async () => {
    linkA.heal();
    await A.ha.leaseTick();
    assert.equal(A.ha.role(), "fenced");
    const r = await A.put("late", "after the heal"); assert.equal(r.status, 503); assert.equal(r.json.code, "fenced");
    assert.equal((await B.put("b-after", "still fine")).status, 200);
  });
});

describe("lease expiry and recovery on one primary", () => {
  test("writes stop when the witness is unreachable and start again with the lease; onLease follows", async () => {
    const w = await startWitness(); const link = await cuttableLink(w.port);
    const seen = [];
    const P = await server({ TRELLIS_SYNC_WITNESS_URL: link.url, TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN, TRELLIS_SYNC_WITNESS_LEASE_MS: "1200" }, "holder-single-P", { onLease: held => seen.push(held) });
    assert.equal((await P.put("e1", "ok")).status, 200);
    link.cut();
    await waitUntil(async () => (await P.put("e2", "x")).status === 503, 5000, "refused once the lease ran out");
    // writes stop as soon as the lease is no longer valid; onLease(false) comes from the expiry timer, a moment later on a
    // loaded machine (it was read too early in a full-suite run)
    await waitUntil(() => seen.length > 0, 5000, "onLease reported the loss");
    assert.deepEqual(seen, [false]);
    assert.equal(P.ha.view().lease.held, false);
    assert.equal((await P.get("/v1/data")).status, 200, "reads still work");
    link.heal();
    await waitUntil(async () => (await P.put("e3", "back")).status === 200, 5000, "writes again");
    await waitUntil(() => seen.length > 1, 5000, "onLease reported the lease back");
    assert.deepEqual(seen, [false, true]);
    assert.equal(P.ha.role(), "primary");
  });
  test("a planned stop releases the lease: the standby is promoted at once", async () => {
    const w = await startWitness();
    const env = { TRELLIS_SYNC_WITNESS_URL: w.url, TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN, TRELLIS_SYNC_WITNESS_LEASE_MS: "60000" };
    const P = await server(env, "holder-planned-P");
    const S = await server(Object.assign({ TRELLIS_SYNC_ROLE: "standby" }, env), "holder-planned-S");
    await assert.rejects(S.ha.promote("test"), e => e.status === 409);
    P.ha.stop();
    await waitUntil(() => !w.state().live, 3000, "released");
    const r = await S.ha.promote("test"); assert.equal(r.epoch, 1);
    assert.equal((await S.put("s1", "new primary")).status, 200);
  });
  test("no witness configured: the pair as before (no lease field, writes without a lease)", async () => {
    const P = await server({}, "holder-none-P");
    assert.equal(P.ha.lease, null); assert.equal(P.ha.writable(), true);
    const h = await P.get("/v1/health"); assert.equal(h.json.lease, undefined);
    assert.equal((await P.put("n1", "x")).status, 200);
  });
});

describe("a primary's start with a silent peer", () => {
  test("the lease is asked for at once, not after the peer check's 5 s time-out", async () => {
    const http = require("node:http"); const w = await startWitness(); let firstLeaseAt = 0;
    const held = new Set(); const hang = net.createServer(c => { held.add(c); c.on("error", () => {}); }); // accepts and never answers
    await new Promise(r => hang.listen(0, "127.0.0.1", r));
    cleanup.push(() => new Promise(r => { for (const c of held) c.destroy(); hang.close(() => r()); }));
    const proxy = http.createServer((req, res) => { if (!firstLeaseAt) firstLeaseAt = Date.now(); req.pipe(http.request({ port: w.port, host: "127.0.0.1", path: req.url, method: req.method, headers: req.headers }, up => { res.writeHead(up.statusCode, up.headers); up.pipe(res); })); });
    await new Promise(r => proxy.listen(0, "127.0.0.1", r)); cleanup.push(() => new Promise(r => { proxy.close(() => r()); proxy.closeAllConnections(); }));
    const t0 = Date.now();
    const P = await server({ TRELLIS_SYNC_WITNESS_URL: `http://127.0.0.1:${proxy.address().port}`, TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN, TRELLIS_SYNC_REPLICA_ALLOW_HTTP: "1", TRELLIS_SYNC_PEER: `http://127.0.0.1:${hang.address().port}` }, "holder-start-pppp");
    assert.ok(firstLeaseAt && firstLeaseAt - t0 < 2000, `the lease was asked for after ${firstLeaseAt - t0} ms`);
    assert.equal(P.ha.writable(), true);
  });
});

describe("the promote command with a witness", () => {
  const SERVER = path.join(__dirname, "..", "src", "server.js");
  const run = (args, env) => new Promise(resolve => {
    const p = spawn(process.execPath, [SERVER, ...args], { env: Object.assign({ PATH: process.env.PATH }, env) });
    let out = "", err = ""; p.stdout.on("data", d => { out += d; }); p.stderr.on("data", d => { err += d; });
    p.on("exit", status => resolve({ status, stdout: out, stderr: err }));
  });
  test("refused while another holder has the lease; granted (and released) once it is free", async () => {
    const w = await startWitness();
    const holder = createLeaseClient({ url: w.url, token: WTOKEN, ttlMs: 60000, holder: "holder-cli-primary" });
    await holder.acquire({ minEpoch: 0 });
    const dir = tmp("cli"); fs.writeFileSync(path.join(dir, "_epoch.json"), JSON.stringify({ epoch: 0, role: "standby" }));
    const env = { TRELLIS_SYNC_WITNESS_URL: w.url, TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN };
    const no = await run(["promote", "--data", dir], env);
    assert.equal(no.status, 1); assert.match(no.stderr, /still holds the write lease/);
    assert.equal(readEpochFile(dir).role, "standby");
    await holder.release(0);
    const yes = await run(["promote", "--data", dir], env);
    assert.equal(yes.status, 0, yes.stderr); assert.match(yes.stdout, /epoch 1/);
    assert.equal(readEpochFile(dir).epoch, 1);
    assert.equal(w.state().live, false, "released for the server to take under its own id");
    assert.equal((await holder.renew(0)).code, "superseded");
  });
});

describe("found by the model check (test/n-ha-model.test.js)", () => {
  const http = require("node:http");
  /** A PUT /v1/data whose body is sent in two halves: send(rest) finishes it → {status, json}. */
  function slowPut(base, snap) {
    const body = Buffer.from(JSON.stringify(snap)); const half = Math.floor(body.length / 2);
    const u = new URL(base + "/v1/data");
    let answer;
    const done = new Promise((resolve, reject) => { answer = { resolve, reject }; });
    const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: "PUT", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", "Content-Length": body.length } }, res => {
      let text = ""; res.on("data", d => { text += d; }); res.on("end", () => { let json = null; try { json = JSON.parse(text); } catch (e) { /* */ } answer.resolve({ status: res.statusCode, json }); });
    });
    req.on("error", e => answer.reject(e));
    req.write(body.subarray(0, half));
    return { finish: () => { req.end(body.subarray(half)); return done; } };
  }
  test("bug 1: a write that passed the gate does not commit after the lease ran out and another holder took it", async () => {
    const w = await startWitness(); const link = await cuttableLink(w.port);
    const P = await server({ TRELLIS_SYNC_WITNESS_URL: link.url, TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN, TRELLIS_SYNC_WITNESS_LEASE_MS: "1200" }, "holder-slow-write-P");
    assert.equal(P.ha.writable(), true);
    const slow = slowPut(P.base, snapWith("slow-1", "a slow upload"));
    await new Promise(r => setTimeout(r, 150)); // the headers arrived: the gate let it through while the lease was valid
    link.cut();
    await waitUntil(() => !w.state().live, 5000, "the witness's lease lapsed");
    const other = createLeaseClient({ url: w.url, token: WTOKEN, ttlMs: 60000, holder: "holder-slow-write-other" });
    const g = await other.acquire({ minEpoch: 1, takeover: true });
    assert.equal(g.granted, true, "the witness handed the lease on (a promotion)");
    const r = await slow.finish();
    assert.notEqual(r.status, 200, "P must not acknowledge a write once another holder has the lease");
    assert.equal(r.status, 503); assert.equal(r.json.reason, "no_lease");
    const data = await P.get("/v1/data");
    assert.ok(!JSON.stringify(data.json).includes("a slow upload"), "nothing was written");
  });
  test("bug 2: the app restarted after a promotion does not release the lease it took (a late release would end the new app's lease)", async () => {
    const w = await startWitness();
    const held = []; let releases = 0;
    // a relay to the witness that holds release requests back until told (a slow network path)
    const relay = http.createServer((req, res) => {
      const chunks = []; req.on("data", c => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        const forward = () => { const up = http.request({ host: "127.0.0.1", port: w.port, path: req.url, method: req.method, headers: req.headers }, ur => { res.writeHead(ur.statusCode, ur.headers); ur.pipe(res); }); up.end(body); };
        if (/"op":"release"/.test(body.toString())) { releases++; held.push(forward); } else forward();
      });
    });
    await new Promise(r => relay.listen(0, "127.0.0.1", r));
    cleanup.push(() => new Promise(r => { relay.close(() => r()); relay.closeAllConnections(); }));
    const dataDir = tmp("restart");
    const env = { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WITNESS_URL: `http://127.0.0.1:${relay.address().port}`, TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN, TRELLIS_SYNC_WITNESS_LEASE_MS: "60000", TRELLIS_SYNC_ROLE: "standby" };
    const appFor = () => { const config = loadConfig(env); config.witnessHolder = "holder-restart-same"; config.integrationsTickMs = 0; return createApp(config, { logger: createLogger("silent") }); };
    const a1 = appFor();
    await a1.ha.start({ onPromoted: () => {} }); // as server.js: the promotion restarts the app in place
    assert.equal((await a1.ha.promote("test")).epoch, 1);
    a1.ha.stop(); // server.js restart(): the old app stops
    await new Promise(r => setTimeout(r, 200));
    const a2 = appFor(); cleanup.push(() => a2.ha.stop());
    await a2.ha.start({});
    assert.equal(a2.ha.writable(), true, "the fresh app holds the lease");
    for (const f of held.splice(0)) f(); // a late release reaches the witness only now
    await new Promise(r => setTimeout(r, 200));
    const other = createLeaseClient({ url: w.url, token: WTOKEN, ttlMs: 60000, holder: "holder-restart-other" });
    const g = await other.acquire({ minEpoch: 2, takeover: true });
    assert.ok(!(g.granted && a2.ha.writable()), "two holders would take writes at once");
    assert.equal(g.code, "held"); assert.equal(releases, 0, "no release while a promotion restarts the app");
  });
});
