"use strict";
/**
 * Helpers for the warm-standby tests (package n-ha): real server processes on temporary data directories and free ports.
 * spawnServer(env, {dataDir, args}) → {base, port, dataDir, proc, logs(), stop(signal), waitFor(fn)}; freePort();
 * waitUntil(fn, ms); api(base, method, path, {token, body, headers}). Tests: test/n-ha.test.js, test/n-ha-fence.test.js.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");

const SERVER = path.join(__dirname, "..", "src", "server.js");
const TOKEN = "upgrade-fixture-library-token-0123456789";
const REPLICA = "replica-token-0123456789-abcdefghijklmnop";

/** A free TCP port on 127.0.0.1. */
function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); }); }
/** Poll fn (async, truthy = done) every 50 ms for up to ms; throws with msg on time-out (msg may be a function, called
 * then, to say what was still missing). */
async function waitUntil(fn, ms = 10000, msg = "timed out") {
  const t0 = Date.now(); let last;
  while (Date.now() - t0 < ms) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } await new Promise(r => setTimeout(r, 50)); }
  throw new Error((typeof msg === "function" ? msg() : msg) + (last instanceof Error ? ": " + last.message : ""));
}
/** One JSON request → {status, json, text, headers}. */
async function api(base, method, p, { token = TOKEN, body, headers = {} } = {}) {
  const h = Object.assign({}, token ? { Authorization: "Bearer " + token } : {}, headers);
  let payload;
  if (body !== undefined) { if (Buffer.isBuffer(body) || typeof body === "string") payload = body; else { payload = JSON.stringify(body); h["Content-Type"] = "application/json"; } }
  const r = await fetch(base + p, { method, headers: h, body: payload });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { json = null; }
  return { status: r.status, json, text, headers: r.headers };
}
/** A new temporary folder. */
const tmpDir = tag => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-ha-" + tag + "-"));
/** Start a server process (env added to a minimal test env) and wait for /health. */
async function spawnServer(env = {}, { dataDir = tmpDir("data"), args = [], port = null } = {}) {
  port = port || await freePort();
  const out = [];
  const proc = spawn(process.execPath, [SERVER, ...args], { env: Object.assign({ PATH: process.env.PATH, TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_LOG_LEVEL: "info", TRELLIS_SYNC_LIBREOFFICE: "" }, env), stdio: ["ignore", "pipe", "pipe"] });
  proc.stdout.on("data", d => out.push(String(d))); proc.stderr.on("data", d => out.push(String(d)));
  let exited = null; proc.on("exit", code => { exited = code; });
  const base = `http://127.0.0.1:${port}`;
  await waitUntil(async () => { if (exited !== null) throw new Error("server exited " + exited + ": " + out.join("").slice(-800)); const r = await fetch(base + "/health"); return r.ok; }, 15000, "server did not start");
  await waitUntil(() => fs.existsSync(path.join(dataDir, "_server.lock")), 5000, "no lock file");
  return {
    base, port, dataDir, proc, logs: () => out.join(""), exited: () => exited,
    async stop(signal = "SIGTERM") { if (exited !== null) return; const done = new Promise(r => proc.once("exit", r)); proc.kill(signal); await done; },
  };
}
/** Run the server's command line (promote, standby …) synchronously → {status, stdout, stderr}. */
function cli(args, env = {}) { return spawnSync(process.execPath, [SERVER, ...args], { env: Object.assign({ PATH: process.env.PATH }, env), encoding: "utf8", timeout: 30000 }); }
/** A device snapshot with one task. */
function snapWith(id, title, updatedAt = Date.now()) {
  return { format: "trellis-sync", version: 1, deviceId: "dev-" + id, deviceName: "dev", savedAt: updatedAt, tasks: { [id]: { v: 2, id, title, notes: "", status: "next", contexts: [], tags: [], priority: 0, createdAt: 1, updatedAt, deletedAt: null } }, projects: {}, settings: {}, tombstones: {} };
}

module.exports = { spawnServer, freePort, waitUntil, api, tmpDir, cli, snapWith, TOKEN, REPLICA };
