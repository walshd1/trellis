"use strict";
/**
 * Wave O wiring (o-scale × o-ops): `trellis-sync-server control` and `proxy` serve their stats() as trellis_* metrics on
 * the metrics listener (TRELLIS_METRICS=1, token required), the metrics token never appears in their logs, and SIGTERM
 * still exits 0. Ids: OWIRE-01 … OWIRE-02.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");

const SERVER = path.join(__dirname, "..", "src", "server.js");
const NODE_TOKEN = "n".repeat(20) + "0123456789abcdef0123";
const MTOK = "metrics-token-0123456789";
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
async function scrape(port, auth) {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/metrics`, { headers: auth ? { Authorization: `Bearer ${auth}` } : {} }); return { status: r.status, text: await r.text() }; }
    catch (e) { await new Promise(res => setTimeout(res, 100)); }
  }
  throw new Error("metrics listener did not start");
}
async function run(cmd, extraEnv, expect) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "owire-"));
  const mport = await freePort();
  const env = Object.assign({}, process.env, { TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: `127.0.0.1:${mport}`, TRELLIS_METRICS_TOKEN: MTOK, TRELLIS_SHUTDOWN_GRACE_MS: "1000" }, extraEnv(dir));
  const child = spawn(process.execPath, [SERVER, cmd], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; child.stdout.on("data", d => { log += d; }); child.stderr.on("data", d => { log += d; });
  try {
    assert.equal((await scrape(mport, null)).status, 401, "no token → 401");
    const { status, text } = await scrape(mport, MTOK);
    assert.equal(status, 200);
    assert.match(text, new RegExp(`trellis_build_info\\{component="${cmd}"`));
    for (const name of expect) assert.match(text, new RegExp(`^trellis_${name}`, "m"), name);
    const code = await new Promise(r => { child.on("exit", c => r(c)); child.kill("SIGTERM"); });
    assert.equal(code, 0);
    assert.ok(!log.includes(MTOK), "metrics token not logged");
    assert.ok(!log.includes(NODE_TOKEN), "node token not logged");
  } finally { if (child.exitCode === null) child.kill("SIGKILL"); fs.rmSync(dir, { recursive: true, force: true }); }
}

test("OWIRE-01 control: control_* stats on the metrics listener; SIGTERM exits 0", async () => {
  const port = await freePort();
  await run("control", dir => ({ TRELLIS_CONTROL_DATA_DIR: path.join(dir, "c"), TRELLIS_CONTROL_PORT: String(port), TRELLIS_CONTROL_HOST: "127.0.0.1" }),
    ["control_is_leader", "control_nodes", "control_admin_sessions", "control_lease_renew_failures_total"]);
});

test("OWIRE-02 proxy: proxy_* stats on the metrics listener; SIGTERM exits 0", async () => {
  const port = await freePort();
  await run("proxy", dir => { const m = path.join(dir, "map.json"); fs.writeFileSync(m, JSON.stringify({ version: 1, nodes: [], placements: {} })); return { PORT: String(port), TRELLIS_PROXY_HOST: "127.0.0.1", TRELLIS_PROXY_MAP: m }; },
    ["proxy_index_entries", "proxy_map_version", "proxy_sse_connections", "proxy_ratelimited_total"]);
});
