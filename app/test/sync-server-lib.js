/* The real Trellis Sync server (server/src/server.js) as a child process, for the smoke suites that sync or are served
 * by it: one copy of the "free port, fresh data folder, spawn, wait until it answers, kill and delete" steps each suite
 * used to carry.
 *
 * freePort() → a TCP port on 127.0.0.1 that was free a moment ago.
 * startSyncServer({env, tmpPrefix, probe, port}) → {base, port, dataDir, log(), close()}
 *   env       what the suite configures (tokens, TRELLIS_SYNC_WEB_DIR, limits …): an object, or a function of
 *             {port, base, dataDir} for values that name the server's own address or folder. It is laid over process.env
 *             and the three settings this file owns (TRELLIS_SYNC_PORT, TRELLIS_SYNC_HOST=127.0.0.1,
 *             TRELLIS_SYNC_DATA_DIR), so a suite can still override those.
 *   tmpPrefix the data folder's name prefix under the system temp folder (tells a leftover folder's suite).
 *   probe     the path polled until the server answers (any HTTP status counts): "/index.html" when the suite serves the
 *             app from it, "/health" otherwise. 100 tries, 100 ms apart, then it throws with the server's output.
 *   port      a port the suite picked itself (default: freePort()).
 *   log()     everything the server has written to stdout and stderr; close() kills it (SIGKILL) and deletes the data folder
 *             (and again once the process has gone). A server that never answers is closed before the throw.
 * Nothing here launches a browser: a suite keeps its own require("./browser-lib.js") (browser-lib.test.js BRL-03/07).
 * Used by: the *.smoke.js suites that start one server the plain way. Tests: test/sync-server-lib.test.js (SSL-01…05). */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TRIES = 100, TRY_GAP_MS = 100;

const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The child's environment: process.env, then this file's three settings, then the suite's own (see the header). */
function serverEnv(env, at, parent = process.env) {
  const own = { TRELLIS_SYNC_PORT: String(at.port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: at.dataDir };
  const e = Object.assign({}, parent, own, typeof env === "function" ? env(at) : env);
  // a bundled-build run (TRELLIS_APP_DIR, test/browser-lib.js appDir): serve that folder where the suite serves app/
  if (parent.TRELLIS_APP_DIR && e.TRELLIS_SYNC_WEB_DIR && path.resolve(e.TRELLIS_SYNC_WEB_DIR) === path.resolve(__dirname, "..")) e.TRELLIS_SYNC_WEB_DIR = path.resolve(parent.TRELLIS_APP_DIR);
  return e;
}

/** Whether anything answers HTTP at url within TRIES polls. */
async function answers(url) {
  for (let i = 0; i < TRIES; i++) { if (await fetch(url).catch(() => null)) return true; await sleep(TRY_GAP_MS); }
  return false;
}

async function startSyncServer({ env = {}, tmpPrefix = "trellis-smoke-", probe = "/index.html", port } = {}) {
  port = port || await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), tmpPrefix));
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { env: serverEnv(env, { port, base, dataDir }), stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; child.stdout.on("data", d => (log += d)); child.stderr.on("data", d => (log += d));
  // the killed server may still be writing: retry the delete instead of failing with ENOTEMPTY
  // SIGKILL: the folder is thrown away, so the server gets no graceful shutdown that could write into it (and make it
  // again) after it was deleted; the folder is deleted once more when the process has gone
  const rm = () => fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  const close = () => { child.once("exit", () => { try { rm(); } catch (e) { /* best effort */ } }); child.kill("SIGKILL"); rm(); };
  if (!(await answers(base + probe))) { close(); throw new Error("sync server did not start: " + log); }
  return { base, port, dataDir, log: () => log, close };
}

module.exports = { freePort, startSyncServer, serverEnv };
