"use strict";
/**
 * Package o-ops: graceful SIGTERM drain of the node (src/drain.js, src/server.js): readiness turns 503, live-update
 * streams end with a retry hint, a request in flight finishes (its write lands), the lock is released, exit code 0; past
 * TRELLIS_SHUTDOWN_GRACE_MS the rest is cut and the exit is still 0; a second signal exits at once.
 * Ids: OOPS-D01 … OOPS-D05.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { createDrain, graceFromEnv } = require("../src/drain");
const { spawnServer, api, snapWith, TOKEN, waitUntil } = require("./n-ha-helpers");

test("OOPS-D01 graceFromEnv: default 20 s, bounded, numbers only", () => {
  assert.equal(graceFromEnv({}), 20000); assert.equal(graceFromEnv({ TRELLIS_SHUTDOWN_GRACE_MS: "1500" }), 1500);
  assert.equal(graceFromEnv({ TRELLIS_SHUTDOWN_GRACE_MS: "x" }), 20000); assert.equal(graceFromEnv({ TRELLIS_SHUTDOWN_GRACE_MS: "99999999" }), 600000);
});

test("OOPS-D02 helper: waits for in-flight work, runs the hooks in order, exits 0; a second signal exits 1", async () => {
  const order = []; let inflight = 2; const codes = [];
  const server = { close: cb => { order.push("close"); setTimeout(cb, 5); }, closeIdleConnections: () => {} };
  const d = createDrain({ server, graceMs: 2000, inFlight: () => inflight, onDrain: () => order.push("drain"), onClosed: () => order.push("closed"), exit: c => codes.push(c) });
  const p = d.start("SIGTERM");
  assert.equal(d.draining(), true);
  setTimeout(() => { inflight = 0; }, 100);
  d.start("SIGINT"); // second signal
  await p;
  assert.deepEqual(order, ["drain", "close", "closed"]);
  assert.deepEqual(codes, [1, 0]);
});

test("OOPS-D03 real node: SIGTERM finishes the in-flight write, ends streams with a retry hint, releases the lock, exits 0", async () => {
  const s = await spawnServer({ TRELLIS_SHUTDOWN_GRACE_MS: "8000" });
  // an open live-update stream
  let opened; const isOpen = new Promise(r => { opened = r; });
  const ssePromise = new Promise((resolve) => {
    const req = http.get(s.base + "/v1/events", { headers: { Authorization: "Bearer " + TOKEN } }, res => { opened(); let buf = ""; res.on("data", c => { buf += c; }); res.on("end", () => resolve(buf)); res.on("close", () => resolve(buf)); });
    req.on("error", e => { opened(); resolve("error: " + e.message); });
  });
  await isOpen; // the stream is open (its headers arrived) before the signal, not after a fixed 200 ms
  // a slow PUT: headers and half the body now, the rest after SIGTERM
  const body = Buffer.from(JSON.stringify(snapWith("t-drain", "written while draining")));
  const put = new Promise((resolve, reject) => {
    const req = http.request(s.base + "/v1/data", { method: "PUT", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", "Content-Length": body.length } }, res => { let b = ""; res.on("data", c => { b += c; }); res.on("end", () => resolve({ status: res.statusCode, conn: res.headers.connection, rid: res.headers["x-request-id"], body: b })); });
    req.on("error", reject);
    req.write(body.subarray(0, 20));
    setTimeout(() => { s.proc.kill("SIGTERM"); setTimeout(() => req.end(body.subarray(20)), 400); }, 100);
  });
  const exit = new Promise(r => s.proc.once("exit", (code, signal) => r({ code, signal })));
  const r = await put;
  assert.equal(r.status, 200, r.body); assert.equal(r.conn, "close", "answers while draining close the connection");
  assert.ok(r.rid);
  const streamText = await ssePromise;
  assert.match(streamText, /retry: 1000/, "the stream ends with a short retry hint");
  assert.match(streamText, /event: bye/);
  const e = await exit;
  assert.deepEqual(e, { code: 0, signal: null });
  assert.ok(!fs.existsSync(path.join(s.dataDir, "_server.lock")), "lock released");
  const data = JSON.parse(fs.readFileSync(path.join(s.dataDir, require("node:crypto").createHash("sha256").update(TOKEN).digest("hex"), "data.json"), "utf8"));
  assert.ok(JSON.stringify(data).includes("written while draining"), "the in-flight write landed");
  assert.match(s.logs(), /"msg":"shutting down: draining"/); assert.match(s.logs(), /"msg":"stopped".*"cut":0/);
});

test("OOPS-D04 real node: past the grace the stuck request is cut and the exit is still 0", async () => {
  const s = await spawnServer({ TRELLIS_SHUTDOWN_GRACE_MS: "300" });
  const stuck = new Promise(resolve => {
    const req = http.request(s.base + "/v1/data", { method: "PUT", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", "Content-Length": 1000 } }, res => resolve("answered " + res.statusCode));
    req.on("error", e => resolve("cut: " + e.code));
    req.write("{");
  });
  await new Promise(r => setTimeout(r, 100));
  const t0 = Date.now();
  const exit = new Promise(r => s.proc.once("exit", code => r(code)));
  s.proc.kill("SIGTERM");
  assert.equal(await exit, 0);
  assert.ok(Date.now() - t0 < 4000, "bounded by the grace");
  assert.match(await stuck, /^cut/);
  assert.match(s.logs(), /shutdown grace over/);
});

test("OOPS-D05 draining app: /ready answers 503 draining; /health stays 200", async () => {
  const s = await spawnServer({});
  try {
    assert.equal((await api(s.base, "GET", "/ready", { token: null })).status, 200);
    const { createApp } = require("../src/app");
    const { loadConfig } = require("../src/config");
    const os = require("node:os");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oops-d-"));
    const app = createApp(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_WEB_DIR: "off" }), { logger: { debug() {}, info() {}, warn() {}, error() {} } });
    await new Promise(r => app.server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    app.setDraining(true);
    const r = await api(base, "GET", "/ready", { token: null });
    assert.equal(r.status, 503); assert.equal(r.json.reason, "draining"); assert.equal(r.headers.get("connection"), "close");
    assert.equal((await api(base, "GET", "/health", { token: null })).status, 200);
    await new Promise(res => app.server.close(res));
  } finally { await s.stop(); }
  await waitUntil(() => s.exited() !== null, 5000);
  assert.equal(s.exited(), 0);
});
