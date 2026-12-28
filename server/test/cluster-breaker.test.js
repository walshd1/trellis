"use strict";
/**
 * Control-node resilience (package o-scale with p-accounts and p-edge): the circuit breaker on peer.control()
 * (src/cluster/peer.js: closed → open after a failure → one half-open probe → closed on success, open again on failure;
 * calls fail fast while open; the shared limiter and the abuse controls fall back to this node at once, so a sign-in's
 * control-node calls stay fast while the control node does not answer), and the shared limits carried over a control
 * leader change (src/cluster/control.js _shared-limits.json, src/edge-abuse.js exportState / importState): counters and
 * abuse windows continue on the new leader after a graceful hand-over and after a crash (the periodic snapshot), and the
 * Lease mirror carries them.
 */
const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const net = require("node:net");
const { createPeer } = require("../src/cluster/peer");
const { createControl, controlConfig, controlAdminApp } = require("../src/cluster/control");
const { createAbuse } = require("../src/edge-abuse");
const { createLimiter } = require("../src/security");
const { createLogger } = require("../src/log");

const TOKEN = "node-token-0123456789-abcdefghijklmnopqrstuv";
const tmp = tag => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-brk-" + tag + "-"));
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) { try { await f(); } catch (e) { /* */ } } });

/** A fake control node: mode "ok" answers the counters / abuse calls, "hang" accepts and never answers, "down" 503. */
async function fakeControl() {
  const st = { mode: "ok", calls: 0 }; const socks = new Set();
  const srv = http.createServer((req, res) => {
    st.calls++;
    if (st.mode === "hang") return; // the client's 2 s time-out
    if (st.mode === "down") { res.writeHead(503, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ error: "no leader", code: "not_leader" })); }
    let b = ""; req.on("data", c => { b += c; }); req.on("end", () => {
      res.writeHead(200, { "Content-Type": "application/json" });
      if (req.url === "/cluster/counters") return res.end(JSON.stringify({ results: JSON.parse(b).ops.map(() => ({ n: 1, retryAfterMs: 0 })) }));
      res.end(JSON.stringify({ action: "allow", reason: "ok" }));
    });
  });
  srv.on("connection", s => { socks.add(s); s.on("close", () => socks.delete(s)); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  cleanup.push(() => new Promise(r => { for (const s of socks) s.destroy(); srv.close(() => r()); }));
  return Object.assign(st, { url: `http://127.0.0.1:${srv.address().port}` });
}
const peerFor = (url, extra = {}, now) => createPeer({ config: { cluster: Object.assign({ nodeId: "n1", nodeToken: TOKEN, controlUrl: url }, extra) }, store: {}, mapc: null, now });

describe("the control-node circuit breaker", () => {
  test("open after a failure (calls fail fast), one half-open probe, closed on success, open again on a failed probe", async () => {
    const c = await fakeControl(); let t = 1000000;
    const peer = peerFor(c.url, { controlBreakerMs: 5000 }, () => t);
    assert.equal((await peer.control("/cluster/counters", { ops: [{ op: "count", key: "x:" + "a".repeat(40), windowMs: 1000 }] })).status, 200);
    assert.equal(peer.breaker().state, "closed");
    c.mode = "down";
    assert.equal((await peer.control("/cluster/abuse", {})).status, 503, "a 5xx answer is returned to the caller");
    assert.equal(peer.breaker().state, "open"); assert.equal(peer.breaker().opens, 1);
    const before = c.calls;
    await assert.rejects(peer.control("/cluster/abuse", {}), e => e.code === "control_open" && e.status === 503);
    assert.equal(c.calls, before, "not even asked while open");
    t += 5001; assert.equal(peer.breaker().state, "half-open");
    // the probe fails: open again for another window
    assert.equal((await peer.control("/cluster/abuse", {})).status, 503);
    assert.equal(peer.breaker().state, "open"); assert.equal(c.calls, before + 1);
    t += 5001; c.mode = "ok";
    // half-open: one probe at a time, the others fail fast meanwhile
    const probe = peer.control("/cluster/abuse", {});
    await assert.rejects(peer.control("/cluster/abuse", {}), e => e.code === "control_open");
    assert.equal((await probe).status, 200);
    assert.equal(peer.breaker().state, "closed"); assert.equal(peer.breaker().opens, 2);
    assert.equal((await peer.control("/cluster/abuse", {})).status, 200);
  });
  test("TRELLIS_CLUSTER_CONTROL_BREAKER_MS=0 turns it off: every call asks the control node", async () => {
    const c = await fakeControl(); c.mode = "down";
    const peer = peerFor(c.url, { controlBreakerMs: 0 });
    for (let i = 0; i < 3; i++) assert.equal((await peer.control("/cluster/abuse", {})).status, 503);
    assert.equal(c.calls, 3); assert.equal(peer.breaker().state, "closed");
  });
  test("a sign-in's control-node calls stay fast while the control node hangs: one time-out, then local decisions", async () => {
    const c = await fakeControl(); c.mode = "hang";
    const peer = peerFor(c.url, { controlBreakerMs: 60000 });
    const abuse = createAbuse({ config: { abuse: true }, dataDir: tmp("abuse") }); abuse.attachPeer(peer);
    const signinIp = peer.limiter("saas-signin-ip", createLimiter(15 * 60000, 3));
    // what a sign-in asks: the abuse controls' verdict, the address limit, then a failure counted
    const signin = async ip => { const v = await abuse.decide("signin", { ip, email: "a@example.org" }); const over = await signinIp.over(ip); await signinIp.hit(ip); abuse.report("signin", { ip, email: "a@example.org", outcome: "fail" }); return { v, over }; };
    let t0 = Date.now(); await signin("198.51.100.7"); const first = Date.now() - t0;
    assert.ok(first >= 1800, "the first call waits for the time-out once (" + first + " ms)");
    t0 = Date.now();
    for (let i = 0; i < 5; i++) await signin("198.51.100.7");
    const five = Date.now() - t0;
    assert.ok(five < 500, "five more sign-ins took " + five + " ms with the breaker open");
    assert.equal(peer.breaker().state, "open");
    // the local fallback still enforces the limit (3 per window here)
    assert.equal((await signin("198.51.100.7")).over, true);
    assert.ok(abuse.stats().fallbacks >= 6);
  });
});

/** Two control processes' worth (in-process) on one data directory with the file lock and abuse controls on. */
async function control(dir, extra = {}) {
  const env = Object.assign({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CONTROL_DATA_DIR: dir, TRELLIS_CONTROL_PORT: "0", TRELLIS_CONTROL_HOST: "127.0.0.1", TRELLIS_CONTROL_LOCK_TTL_MS: "1000", TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS: "100", TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_LIMITS: "signin:3/50/600", TRELLIS_SYNC_RATE_MAX: "0" }, extra);
  const cfg = controlConfig(env);
  const app = controlAdminApp(cfg, env, createLogger("silent"));
  const c = createControl({ cfg, app, logger: process.env.DBG ? createLogger("info") : null });
  await c.start(); cleanup.push(() => c.stop(0));
  const base = `http://127.0.0.1:${c.server.address().port}`;
  const call = async (p, body) => { const r = await fetch(base + p, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; };
  return { c, base, call, cfg };
}
const KEY = "saas-signin-ip:" + "b".repeat(40);
const hit = ctl => ctl.call("/cluster/counters", { ops: [{ op: "hit", key: KEY, windowMs: 600000 }] });
const check = ctl => ctl.call("/cluster/abuse", { op: "check", kind: "signin", ctx: { ip: "203.0.113.9" } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitLeader = async (ctl, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (ctl.c.isLeader()) return; await sleep(50); } throw new Error("never became the leader"); };

describe("shared limits across a control leader change", () => {
  test("a graceful hand-over: the counters and abuse windows continue on the new leader", async () => {
    const dir = tmp("ctl");
    const A = await control(dir); assert.ok(A.c.isLeader());
    const B = await control(dir); assert.ok(!B.c.isLeader());
    for (let i = 0; i < 4; i++) await hit(A);
    for (let i = 0; i < 3; i++) assert.equal((await check(A)).json.action, "allow");
    assert.equal((await check(A)).json.reason, "rate_ip", "the 4th sign-in from the address is refused on A");
    await A.c.stop(0);
    await waitLeader(B);
    assert.equal((await hit(B)).json.results[0].n, 5, "the count continues from 4");
    assert.equal((await check(B)).json.reason, "rate_ip", "the address is still over its limit on B");
  });
  test("a crash: the new leader starts from the last periodic snapshot", async () => {
    const dir = tmp("crash");
    const A = await control(dir);
    for (let i = 0; i < 7; i++) await hit(A);
    for (let i = 0; i < 4; i++) await check(A);
    await sleep(400); // a few snapshot intervals
    // "kill -9": a copy of the shared folder as A left it, without A ever stepping down (its lock expires there)
    const copy = tmp("crash-copy"); fs.cpSync(dir, copy, { recursive: true });
    const snap = JSON.parse(fs.readFileSync(path.join(copy, "_shared-limits.json"), "utf8"));
    assert.equal(snap.v, 1); assert.ok(snap.counters.some(c => c[0].startsWith(KEY) && c[2] === 7));
    const B = await control(copy); await waitLeader(B);
    assert.equal((await hit(B)).json.results[0].n, 8);
    assert.equal((await check(B)).json.reason, "rate_ip");
  });
  test("an idle leader does not rewrite the snapshot every interval; a change is written with a fresh time", async () => {
    const dir = tmp("idle"); const f = path.join(dir, "_shared-limits.json");
    const A = await control(dir);
    await hit(A); await sleep(300);
    const before = fs.statSync(f).ino; const at0 = JSON.parse(fs.readFileSync(f, "utf8")).at;
    await sleep(500); // five snapshot intervals with nothing new
    assert.equal(fs.statSync(f).ino, before, "the unchanged snapshot is not rewritten (each write renames a new file in)");
    await hit(A); await sleep(300);
    const snap = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.notEqual(fs.statSync(f).ino, before, "a new count is written");
    assert.ok(snap.at > at0 && snap.counters.some(c => c[0].startsWith(KEY) && c[2] === 2));
  });
  test("expired windows are dropped from the snapshot; the Lease mirror carries the counts", async () => {
    const A = await control(tmp("mirror"));
    await hit(A);
    await A.call("/cluster/counters", { ops: [{ op: "hit", key: "saas-short:" + "c".repeat(40), windowMs: 1000 }] });
    await sleep(1100);
    const m = await A.call("/cluster/mirror");
    assert.equal(m.status, 200);
    const keys = m.json.limits.counters.map(c => c[0]);
    assert.ok(keys.some(k => k.startsWith(KEY)), "the live window is there");
    assert.ok(!keys.some(k => k.startsWith("saas-short:")), "the expired one is not");
    assert.ok(m.json.limits.abuse && m.json.limits.abuse.v === 1);
  });
});
