"use strict";
/**
 * Helpers for the cluster tests (package o-scale): real node, control and proxy processes on temporary folders and free
 * ports. spawnProc(args, env, {readyPath, nodeArgs (Node options, e.g. a --require preload)}) → {base, port, proc, logs(), stop(signal), exited()}; startCluster({nodes, tokens,
 * control, standby, env, nodeArgs}) → {nodes: [{id, base, dataDir, proc}], control, proxy, stop()}; NODE_TOKEN; libToken(i);
 * KEY_FILE (the shared server key, passed to every process).
 * Tests: test/o-cluster*.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { freePort, waitUntil, api, tmpDir, snapWith } = require("./n-ha-helpers");

const SERVER = path.join(__dirname, "..", "src", "server.js");
const NODE_TOKEN = "cluster-node-token-0123456789-abcdefghijklmnopqrstuv";
const libToken = i => `cluster-library-token-${String(i).padStart(4, "0")}-abcdefghij`;
// the server identity key every node of a test cluster shares (a cluster node refuses to start without one: src/config.js)
const KEY_FILE = path.join(tmpDir("cluster-key"), "server-key.json");
require("../src/server-key").init(KEY_FILE);
const BASE_ENV = { TRELLIS_SYNC_SERVER_KEY_FILE: KEY_FILE, TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_LOG_LEVEL: "warn", TRELLIS_SYNC_LIBREOFFICE: "", TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_PROXY_HOST: "127.0.0.1", TRELLIS_CONTROL_HOST: "127.0.0.1" };

/** Start one process of the server binary (args: e.g. ["proxy"]) and wait until readyPath answers (any status < 500). */
async function spawnProc(args, env, { readyPath = "/health", port = null, portVar = "PORT", okStatus = s => s < 500, nodeArgs = [] } = {}) {
  port = port || await freePort();
  const out = [];
  const proc = spawn(process.execPath, [...nodeArgs, SERVER, ...args], { env: Object.assign({ PATH: process.env.PATH }, BASE_ENV, env, { [portVar]: String(port) }), stdio: ["ignore", "pipe", "pipe"] });
  proc.stdout.on("data", d => out.push(String(d))); proc.stderr.on("data", d => out.push(String(d)));
  let exited = null; proc.on("exit", (code, sig) => { exited = code === null ? sig : code; });
  const base = `http://127.0.0.1:${port}`;
  await waitUntil(async () => { if (exited !== null) throw new Error(args.join(" ") + " exited " + exited + ": " + out.join("").slice(-1500)); const r = await fetch(base + readyPath); return okStatus(r.status); }, 20000, (args[0] || "serve") + " did not start");
  return {
    base, port, proc, logs: () => out.join(""), exited: () => exited,
    async stop(signal = "SIGTERM") { if (exited !== null) return exited; const done = new Promise(r => proc.once("exit", c => r(c))); proc.kill(signal); return done; },
  };
}

/** A node process in cluster mode. */
async function startNode(id, { tokens, controlUrl, dataDir = tmpDir("node-" + id), env = {}, port = null, nodeArgs = [] } = {}) {
  const p = await spawnProc([], Object.assign({ TRELLIS_SYNC_TOKENS: tokens.join(","), TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_NODE_ID: id, TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_NODE_CONTROL_URL: controlUrl || "", TRELLIS_CLUSTER_GRACE_MS: "60000", TRELLIS_CLUSTER_MAP_POLL_MS: "500" }, env), { port, nodeArgs });
  return Object.assign(p, { id, dataDir });
}

/**
 * A cluster: a control node, n nodes (node i holds libraries tokens[i] at start), cluster init with node 1 and add-node
 * for the others, a proxy following the control node. opts.env* add environment variables per component.
 */
async function startCluster({ nodes = 2, tokens = null, envNode = {}, envProxy = {}, envControl = {}, controlDir = tmpDir("control"), nodeArgs = [] } = {}) {
  tokens = tokens || Array.from({ length: nodes }, (_, i) => [libToken(i + 1)]);
  const control = await spawnProc(["control"], Object.assign({ TRELLIS_CONTROL_DATA_DIR: controlDir, TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_CONTROL_LOCK_TTL_MS: "3000", TRELLIS_CONTROL_MOVE_GAP_MS: "100", TRELLIS_CONTROL_REBALANCE_MIN_MS: "0", TRELLIS_CONTROL_HEALTH_MS: "300" }, envControl), { readyPath: "/ready", okStatus: s => s === 200 });
  control.dataDir = controlDir;
  const list = [];
  for (let i = 0; i < nodes; i++) list.push(await startNode("n" + (i + 1), { tokens: tokens[i], controlUrl: control.base, env: envNode, nodeArgs }));
  const ctl = (method, p, body) => api(control.base, method, p, { token: NODE_TOKEN, body });
  let r = await ctl("POST", "/cluster/init", { node: list[0].id, url: list[0].base });
  if (r.status !== 200) throw new Error("init: " + r.status + " " + r.text);
  for (const n of list.slice(1)) { r = await ctl("POST", "/cluster/nodes", { id: n.id, url: n.base }); if (r.status !== 200) throw new Error("add-node: " + r.text); }
  const proxy = await spawnProc(["proxy"], Object.assign({ TRELLIS_PROXY_MAP: "control", TRELLIS_PROXY_CONTROL_URL: control.base, TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_PROXY_HEALTH_MS: "300", TRELLIS_PROXY_MAP_POLL_MS: "300" }, envProxy), { readyPath: "/ready", okStatus: s => s === 200 });
  return {
    nodes: list, control, proxy, ctl, tokens,
    async stop() { for (const p of [proxy, ...list, control]) { try { await p.stop("SIGKILL"); } catch (e) { /* */ } } },
  };
}

/** Wait until the control node's queue is empty and return the last finished move. */
async function waitMoves(c, ms = 30000) {
  return waitUntil(async () => { const r = await c.ctl("GET", "/cluster/moves"); return r.json && r.json.queue.length === 0 && r.json.done.length ? r.json : null; }, ms, "moves did not finish");
}

module.exports = { spawnProc, startNode, startCluster, waitMoves, NODE_TOKEN, KEY_FILE, libToken, api, waitUntil, tmpDir, freePort, snapWith, fs, path };
