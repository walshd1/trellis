/* Tests for app/test/sync-server-lib.js (the sync server as a child process, shared by the smoke suites).
 *   SSL-01 freePort gives a port this process can listen on.
 *   SSL-02 serverEnv: the suite's settings win over this file's three, which win over the parent environment; a function
 *          gets {port, base, dataDir}.
 *   SSL-03 startSyncServer answers at base on the port it reports, with a fresh data folder under the prefix, and the
 *          suite's environment reaches the server (its token is accepted, another is not).
 *   SSL-04 a port the suite picked is the one used.
 *   SSL-05 close() stops the server and deletes the data folder.
 * Run: node app/test/sync-server-lib.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const { freePort, startSyncServer, serverEnv } = require("./sync-server-lib.js");

const TOKEN = "sync-server-lib-test-0123456789abcdef";
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const health = (base, token) => fetch(base + "/v1/health", { headers: { Authorization: "Bearer " + token } });

(async () => {
  await ok("SSL-01 freePort: a port that can be listened on", async () => {
    const port = await freePort();
    assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
    const s = net.createServer(); await new Promise((res, rej) => { s.on("error", rej); s.listen(port, "127.0.0.1", res); });
    await new Promise(r => s.close(r));
  });

  await ok("SSL-02 serverEnv: suite over own settings over the parent environment", () => {
    const at = { port: 4321, base: "http://127.0.0.1:4321", dataDir: "/tmp/x" };
    const e = serverEnv({ A: "suite", TRELLIS_SYNC_HOST: "0.0.0.0" }, at, { A: "parent", B: "parent", TRELLIS_SYNC_PORT: "1" });
    assert.deepStrictEqual(e, { A: "suite", B: "parent", TRELLIS_SYNC_PORT: "4321", TRELLIS_SYNC_HOST: "0.0.0.0", TRELLIS_SYNC_DATA_DIR: "/tmp/x" });
    assert.strictEqual(serverEnv(a => ({ URL: a.base + "/", DIR: a.dataDir, P: a.port }), at, {}).URL, "http://127.0.0.1:4321/");
    assert.strictEqual(serverEnv({}, at).PATH, process.env.PATH, "the parent defaults to process.env");
  });

  let h;
  await ok("SSL-03 startSyncServer: answers at base, fresh data folder, the suite's settings reach the server", async () => {
    h = await startSyncServer({ env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_LOG_LEVEL: "error" }, tmpPrefix: "ssl-test-", probe: "/health" });
    assert.strictEqual(h.base, `http://127.0.0.1:${h.port}`);
    assert.ok(path.basename(h.dataDir).startsWith("ssl-test-") && path.dirname(h.dataDir) === os.tmpdir() && fs.statSync(h.dataDir).isDirectory());
    assert.strictEqual(typeof h.log(), "string");
    assert.strictEqual((await fetch(h.base + "/health")).status, 200);
    const mine = await health(h.base, TOKEN).then(r => r.json()), other = await health(h.base, TOKEN + "x").then(r => r.json());
    assert.ok(Object.keys(mine).length > Object.keys(other).length, "the configured token sees more of /v1/health than an unknown one");
  });

  await ok("SSL-04 a given port is the one used", async () => {
    const port = await freePort();
    const g = await startSyncServer({ env: at => ({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_PUBLIC_URL: at.base }), probe: "/health", port });
    try { assert.strictEqual(g.port, port); assert.strictEqual((await fetch(`http://127.0.0.1:${port}/health`)).status, 200); assert.notStrictEqual(g.dataDir, h.dataDir); }
    finally { g.close(); }
  });

  await ok("SSL-05 close: the server stops and the data folder is gone", async () => {
    h.close();
    assert.ok(!fs.existsSync(h.dataDir));
    let down = false;
    for (let i = 0; i < 50 && !down; i++) { down = !(await fetch(h.base + "/health").catch(() => null)); if (!down) await new Promise(r => setTimeout(r, 100)); }
    assert.ok(down, "nothing answers after close()");
  });

  await ok("SSL-06 a server that never answers: the data folder is removed before the error (about 10 s)", async () => {
    const os = require("node:os"); const prefix = "ssl06-" + process.pid + "-";
    const mine = () => fs.readdirSync(os.tmpdir()).filter(f => f.startsWith(prefix));
    // no tokens: the server refuses to start
    await assert.rejects(startSyncServer({ env: { TRELLIS_SYNC_TOKENS: "", TRELLIS_SYNC_TOKENS_FILE: "" }, tmpPrefix: prefix, probe: "/health" }), /sync server did not start/);
    assert.deepStrictEqual(mine(), [], "no data folder is left behind");
  });

  console.log(`sync-server-lib.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
