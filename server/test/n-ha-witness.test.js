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
// Edges that scripts/mutate.js showed no test held (docs/testing.md "Mutation testing").
describe("the witness's edges (mutation-pinned)", () => {
  const H1 = "holder-one-aaaa", H2 = "holder-two-bbbb";
  const { witnessConfig, witnessTokenOk } = require("../src/witness");
  const logs = () => { const out = []; const l = lvl => (msg, f) => out.push([lvl, msg, f]); return { out, logger: { info: l("info"), warn: l("warn"), error: l("error") } }; };
  test("witnessTokenOk / witnessConfig: 32 to 512 characters, a port from 0 to 65535, the defaults", () => {
    assert.equal(witnessTokenOk("t".repeat(32)), true); assert.equal(witnessTokenOk("t".repeat(31)), false);
    assert.equal(witnessTokenOk("t".repeat(512)), true); assert.equal(witnessTokenOk("t".repeat(513)), false);
    assert.equal(witnessTokenOk("t".repeat(31) + " x"), false); assert.equal(witnessTokenOk(12345678901234567890123456789012345), false);
    const tok = "w".repeat(40);
    assert.deepEqual(witnessConfig({ TRELLIS_SYNC_WITNESS_TOKEN: "  " + tok + " " }), { token: tok, port: 8789, host: "0.0.0.0", dataDir: path.resolve("./witness-data"), allowHttp: false });
    assert.deepEqual(witnessConfig({ TRELLIS_SYNC_WITNESS_TOKEN: tok, TRELLIS_WITNESS_PORT: "65535", TRELLIS_WITNESS_HOST: "127.0.0.1", TRELLIS_WITNESS_DATA_DIR: "/tmp/w", TRELLIS_SYNC_REPLICA_ALLOW_HTTP: "1" }),
      { token: tok, port: 65535, host: "127.0.0.1", dataDir: path.resolve("/tmp/w"), allowHttp: true });
    assert.equal(witnessConfig({ TRELLIS_SYNC_WITNESS_TOKEN: tok, TRELLIS_WITNESS_PORT: "0" }).port, 0);
    assert.equal(witnessConfig({ TRELLIS_SYNC_WITNESS_TOKEN: tok, TRELLIS_SYNC_REPLICA_ALLOW_HTTP: "true" }).allowHttp, false);
    for (const p of ["-1", "65536", "1.5", "port"]) assert.throws(() => witnessConfig({ TRELLIS_SYNC_WITNESS_TOKEN: tok, TRELLIS_WITNESS_PORT: p }), /PORT/, p);
    assert.throws(() => witnessConfig({}), /TOKEN/); assert.throws(() => witnessConfig({ TRELLIS_SYNC_WITNESS_TOKEN: "short" }), /TOKEN/);
    assert.throws(() => createWitness({ token: "t".repeat(31), dataDir: tmp("tok") }), /token/);
    assert.ok(createWitness({ token: "t".repeat(32), dataDir: tmp("tok") }));
  });
  test("decide: malformed requests are 400; a lease ends exactly at its expiry; renew / release only for the holder at its epoch", () => {
    let t = 0; const L = logs(); const w = createWitness({ token: WTOKEN, dataDir: tmp("edge"), now: () => t, logger: L.logger });
    for (const b of [null, { op: "steal", holder: H1, epoch: 0 }, { op: "acquire", holder: "short", epoch: 0 }, { op: "acquire", holder: H1, epoch: -1 }, { op: "acquire", holder: H1, epoch: 1.5 }, { op: "acquire", holder: H1, epoch: "x" }])
      assert.throws(() => w.decide(b), e => e.status === 400, JSON.stringify(b));
    assert.equal(w.decide({ op: "acquire", holder: H1, epoch: 0, ttlMs: 1000 }).granted, true, "epoch 0 is fine");
    assert.deepEqual(L.out.map(x => [x[0], x[1], x[2].why, x[2].holder]), [["warn", "witness: lease granted", "acquire", H1.slice(0, 8)]], "a new holder is logged");
    assert.equal(w.decide({ op: "renew", holder: H1, epoch: 0, ttlMs: 1000 }).granted, true); assert.equal(L.out.length, 1, "a renewal is not");
    assert.equal(w.decide({ op: "renew", holder: H2, epoch: 0, ttlMs: 1000 }).code, "held", "another holder cannot renew a live lease at the same epoch");
    assert.deepEqual(w.decide({ op: "release", holder: H2, epoch: 0 }), { released: false, epoch: 0 }, "nor release it");
    assert.deepEqual(w.decide({ op: "release", holder: H1, epoch: 7 }), { released: false, epoch: 0 }, "the holder at another epoch cannot either");
    assert.equal(w.decide({ op: "acquire", holder: H2, epoch: 0, ttlMs: 1000 }).code, "held", "so it is still held");
    t = 999; assert.equal(w.decide({ op: "acquire", holder: H2, epoch: 0, ttlMs: 1000 }).code, "held");
    t = 1000; assert.equal(w.decide({ op: "renew", holder: H2, epoch: 0, ttlMs: 1000 }).code, "not_holder", "at its expiry the lease is over: not held, and the same epoch is not superseded");
    assert.deepEqual(w.decide({ op: "acquire", holder: H2, epoch: 0, ttlMs: 1000 }), { granted: true, epoch: 0, ttlMs: 1000 }, "at exactly its expiry another holder may take it");
    t = 5000; assert.equal(w.decide({ op: "acquire", holder: H2, epoch: 0, ttlMs: 1000, takeover: true }).epoch, 1, "a takeover of one's own expired lease still moves the epoch on");
    assert.equal(w.decide({ op: "acquire", holder: H2, epoch: 0, ttlMs: 1000, takeover: true }).epoch, 1, "of one's own live lease: it keeps the epoch");
  });
  test("what a restart reads back: every change of epoch, holder or ttl is saved, and a lease taken again after a release", () => {
    const dir = tmp("save"); let t = 0;
    const w1 = createWitness({ token: WTOKEN, dataDir: dir, now: () => t });
    w1.decide({ op: "acquire", holder: H1, epoch: 0, ttlMs: 1000 });
    w1.decide({ op: "renew", holder: H1, epoch: 0, ttlMs: 2000 });
    assert.equal(createWitness({ token: WTOKEN, dataDir: dir, now: () => t }).state().ttlMs, 2000, "a new ttl is saved");
    w1.decide({ op: "acquire", holder: H1, epoch: 5, ttlMs: 2000 });
    assert.equal(createWitness({ token: WTOKEN, dataDir: dir, now: () => t }).state().epoch, 5, "a new epoch is saved");
    w1.decide({ op: "release", holder: H1, epoch: 5 });
    assert.equal(createWitness({ token: WTOKEN, dataDir: dir, now: () => t }).state().live, false, "released");
    w1.decide({ op: "acquire", holder: H1, epoch: 5, ttlMs: 2000 }); // same holder, epoch and ttl: only the release changed
    const w2 = createWitness({ token: WTOKEN, dataDir: dir, now: () => t });
    assert.deepEqual(w2.state(), { epoch: 5, holder: H1.slice(0, 8), live: true, remainingMs: 2000, ttlMs: 2000 }, "taken again after a release: live after a restart");
    t = 10000; // H1's lease ran out unreleased; H2 takes it at the same epoch and ttl: only the holder changed
    assert.equal(w2.decide({ op: "acquire", holder: H2, epoch: 5, ttlMs: 2000 }).granted, true);
    assert.equal(createWitness({ token: WTOKEN, dataDir: dir, now: () => t }).state().holder, H2.slice(0, 8), "a new holder is saved");
  });
  test("the state file: bad values are ignored field by field; an unreadable file is logged, a missing one is not", () => {
    const at = j => { const dir = tmp("file"); if (j !== undefined) fs.writeFileSync(path.join(dir, "witness.json"), j); const L = logs(); const w = createWitness({ token: WTOKEN, dataDir: dir, now: () => 0, logger: L.logger }); return { st: w.state(), warns: L.out.filter(x => x[0] === "warn").length }; };
    assert.deepEqual(at(undefined), { st: { epoch: 0, holder: null, live: false, remainingMs: 0, ttlMs: 120000 }, warns: 0 });
    assert.equal(at("{oops").warns, 1);
    assert.deepEqual(at("null"), { st: { epoch: 0, holder: null, live: false, remainingMs: 0, ttlMs: 120000 }, warns: 0 }, "valid JSON that is not an object: empty, silently");
    assert.deepEqual(at(JSON.stringify({ epoch: -5, holder: "bad holder!", ttlMs: "x" })).st, { epoch: 0, holder: null, live: false, remainingMs: 0, ttlMs: 120000 });
    assert.deepEqual(at(JSON.stringify({ epoch: 4, holder: H1, ttlMs: 5000 })).st, { epoch: 4, holder: H1.slice(0, 8), live: true, remainingMs: 5000, ttlMs: 5000 });
    assert.deepEqual(at(JSON.stringify({ epoch: 4, holder: H1, ttlMs: 999999, released: true })).st, { epoch: 4, holder: H1.slice(0, 8), live: false, remainingMs: 0, ttlMs: 120000 }, "ttl clamped; released: not live");
  });
});

describe("the witness's HTTP edges and the lease client (mutation-pinned)", () => {
  const H1 = "holder-one-aaaa";
  /** A fake request / response pair for handle(): method, path, address, TLS, Authorization; → {status, body}. */
  async function call(w, { method = "GET", url = "/", ip = "127.0.0.1", encrypted = false, auth = WTOKEN } = {}) {
    const req = { method, url, socket: { remoteAddress: ip, encrypted }, headers: auth ? { authorization: "Bearer " + auth } : {} };
    let status = 0, raw = "";
    const res = { headersSent: false, setHeader() {}, writeHead(s) { status = s; this.headersSent = true; return this; }, write(d) { raw += d; return true; }, end(d) { if (d) raw += d; this.done = true; }, getHeader() {}, removeHeader() {} };
    await w.handle(req, res);
    return { status, body: raw ? JSON.parse(raw) : null };
  }
  test("handle(): /health, 404, https only off loopback (unless allowed or over TLS), 405 for the wrong method", async () => {
    const w = createWitness({ token: WTOKEN, dataDir: tmp("handle") });
    assert.deepEqual(await call(w, { url: "/health" }), { status: 200, body: { ok: true, component: "witness" } });
    assert.equal((await call(w, { url: "/nope" })).status, 404);
    const far = await call(w, { url: "/witness/status", ip: "10.1.2.3" }); assert.equal(far.status, 403); assert.equal(far.body.code, "https_required");
    assert.equal((await call(w, { url: "/witness/status", ip: "10.1.2.3", encrypted: true })).status, 200, "over TLS");
    assert.equal((await call(createWitness({ token: WTOKEN, dataDir: tmp("handle"), allowHttp: true }), { url: "/witness/status", ip: "10.1.2.3" })).status, 200, "allowed on a trusted network");
    assert.equal((await call(w, { url: "/witness/status", auth: "x".repeat(40) })).status, 401);
    assert.equal((await call(w, { url: "/witness/lease", method: "GET" })).status, 405);
    assert.equal((await call(w, { url: "/witness/status", method: "POST" })).status, 405);
  });
  test("state() at exactly the expiry: not live; a malformed lease request over HTTP answers 400 with the reason", async () => {
    let t = 0; const w = createWitness({ token: WTOKEN, dataDir: tmp("st"), now: () => t });
    w.decide({ op: "acquire", holder: H1, epoch: 0, ttlMs: 1000 });
    t = 999; assert.equal(w.state().live, true); t = 1000; assert.deepEqual([w.state().live, w.state().remainingMs], [false, 0]);
    const s = await startWitness();
    const r = await fetch(s.url + "/witness/lease", { method: "POST", headers: { Authorization: "Bearer " + WTOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ op: "nope" }) });
    assert.equal(r.status, 400); assert.match((await r.json()).error, /send \{op/);
  });
  test("the lease client: what it sends, which answers count as a grant, the granted ttl, the exact end of its lease", async () => {
    let t = 0; const sent = []; let answer = null;
    const c = createLeaseClient({ holder: H1, ttlMs: 10000, now: () => t, request: async b => { sent.push(b); return answer; } });
    answer = { granted: true, epoch: 2, ttlMs: 10000 }; await c.acquire();
    assert.deepEqual(sent[0], { holder: H1, ttlMs: 10000, op: "acquire", epoch: 0, takeover: false }, "acquire() asks without takeover");
    t = 10000 * HOLDER_FRACTION - 1; assert.equal(c.valid(), true); t = 10000 * HOLDER_FRACTION; assert.equal(c.valid(), false, "valid until exactly sent + 0.8 ttl, not at it");
    t = 0; answer = { granted: true, epoch: 2, ttlMs: 5000 }; await c.renew(2); assert.equal(c.remainingMs(), 4000, "a shorter granted ttl counts");
    answer = { granted: true, epoch: 2, ttlMs: "x" }; await c.renew(2); assert.equal(c.remainingMs(), 8000, "no granted ttl: its own");
    answer = { granted: false, code: "held" }; await c.renew(2); assert.equal(c.valid(), false, "a denial ends the lease at once");
    for (const a of [{ granted: "yes", epoch: 3 }, { granted: true, epoch: "3" }]) { answer = a; await c.acquire({ minEpoch: 3 }); assert.equal(c.valid(), false, JSON.stringify(a)); }
    answer = { granted: true, epoch: 4 }; await c.acquire({ minEpoch: 4, takeover: true }); assert.equal(c.epoch(), 4); assert.equal(sent[sent.length - 1].takeover, true);
    answer = { released: true, epoch: 4 }; await c.release(4); assert.equal(c.valid(), false);
    answer = { granted: true, epoch: 5 }; await c.acquire({ minEpoch: 5 }); assert.equal(c.valid(), false, "after release, later grants are ignored"); assert.equal(c.epoch(), 4);
  });
  test("the lease client's state: held up to the exact end, the last error (timeout, message, unknown) and the last denial", async () => {
    let t = 0; let answer = null; let fail = null;
    const c = createLeaseClient({ holder: H1, ttlMs: 10000, now: () => t, request: async () => { if (fail !== null) throw fail; return answer; } });
    answer = { granted: true, epoch: 1 }; await c.acquire();
    t = 10000 * HOLDER_FRACTION - 1; assert.equal(c.state().held, true); t = 10000 * HOLDER_FRACTION; assert.equal(c.state().held, false);
    for (const [err, want] of [[Object.assign(new Error("slow"), { code: "timeout" }), "timeout"], [new Error("ECONNREFUSED"), "ECONNREFUSED"], [Object.assign(new Error(""), { code: "x" }), "unreachable"]]) {
      fail = err; await assert.rejects(c.renew(1)); assert.equal(c.state().lastError, want);
    }
    fail = null; answer = { granted: false }; await c.renew(1);
    assert.deepEqual([c.state().lastError, c.state().lastDenied], [null, "denied"], "a denial without a code");
    answer = { granted: false, code: "superseded" }; await c.renew(1); assert.equal(c.state().lastDenied, "superseded");
    answer = { granted: true, epoch: 1 }; await c.renew(1); assert.equal(c.state().lastDenied, null);
  });
  test("the lease client refuses an answer that is not a JSON object with status 200", async () => {
    const http = require("node:http");
    for (const [status, body] of [[200, "[1]"], [200, "null"], [500, "{}"]]) {
      const srv = http.createServer((q, s) => { s.writeHead(status, { "Content-Type": "application/json" }); s.end(body); });
      await new Promise(r => srv.listen(0, "127.0.0.1", r));
      const c = createLeaseClient({ url: "http://127.0.0.1:" + srv.address().port, token: WTOKEN, holder: H1, ttlMs: 2000 });
      await assert.rejects(c.acquire(), /the witness answered/, status + " " + body);
      await new Promise(r => srv.close(r));
    }
  });
  test("runWitness: listens on the configured port and host and returns the witness", async () => {
    const { runWitness } = require("../src/witness");
    const before = { term: process.listeners("SIGTERM"), int: process.listeners("SIGINT") };
    const L = []; const w = await runWitness({ TRELLIS_SYNC_WITNESS_TOKEN: WTOKEN, TRELLIS_WITNESS_PORT: "0", TRELLIS_WITNESS_HOST: "127.0.0.1", TRELLIS_WITNESS_DATA_DIR: tmp("run") }, { info: (m, f) => L.push([m, f]), warn() {}, error() {} });
    try {
      assert.equal(L[0][0], "witness listening"); assert.equal(L[0][1].host, "127.0.0.1");
      assert.equal((await fetch("http://127.0.0.1:" + L[0][1].port + "/health")).status, 200);
      assert.equal(typeof w.decide, "function");
    } finally {
      for (const [sig, had] of [["SIGTERM", before.term], ["SIGINT", before.int]]) for (const f of process.listeners(sig)) if (!had.includes(f)) process.removeListener(sig, f);
      await w.stop();
    }
  });
});
