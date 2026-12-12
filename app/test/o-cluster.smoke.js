/* A device syncing through the routing proxy before, during and after its library moves to another node (package o-scale;
 * docs/OPERATIONS.md "Cluster", server/src/cluster/). Real processes: a control node, two sync nodes serving the page, a
 * routing proxy in front; the browser only ever talks to the proxy's address.
 * Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/.
 *   OCL-01 the page loads through the proxy; the device syncs its library (on node 1) with the proxy as its server
 *   OCL-02 the library moves to node 2 while the device keeps editing and syncing every 150 ms: every sync either
 *          succeeds or fails softly (the next one catches up), none loses an edit
 *   OCL-03 after the move the device syncs through the same address; node 2 holds every edit, node 1's old copy refuses
 *          to serve; no page errors
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/o-cluster.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const { freePort } = require("./sync-server-lib.js");
const crypto = require("crypto");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(APP_DIR, "../server/src/server.js");
// the server identity key both nodes share (a cluster node refuses to start without one)
const KEY_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ocl-key-")), "server-key.json");
require(path.resolve(APP_DIR, "../server/src/server-key.js")).init(KEY_FILE);
const TOKEN = "ocl-smoke-library-token-0123456789abcdef";
const NODE_TOKEN = "ocl-smoke-node-token-0123456789-abcdefghijklmnop";
const NS = crypto.createHash("sha256").update(TOKEN).digest("hex");
let n = 0; const fails = []; let id = "OCL-00";
const ok = (c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => { try { return fs.readFileSync(f, "utf8"); } catch (e) { return ""; } };
const until = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await sleep(150); } return null; };

/** One process of the server binary (args) with env; waits for readyPath to answer 200. */
async function start(args, env, port, readyPath = "/health") {
  const ch = spawn(process.execPath, [SERVER, ...args], { env: Object.assign({}, process.env, { TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_PROXY_HOST: "127.0.0.1", TRELLIS_CONTROL_HOST: "127.0.0.1", TRELLIS_PROXY_NODE_TOKEN: NODE_TOKEN, TRELLIS_SYNC_SERVER_KEY_FILE: KEY_FILE }, env), stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  for (let i = 0; i < 150; i++) { if (await fetch(`http://127.0.0.1:${port}${readyPath}`).then(r => r.status === 200, () => false)) return { stop: () => new Promise(r => { if (ch.exitCode !== null || ch.signalCode !== null) return r(); ch.once("exit", r); ch.kill("SIGTERM"); }), log: () => log }; await sleep(100); }
  ch.kill(); throw new Error((args[0] || "node") + " did not start: " + log);
}
const ctl = (base, method, p, body) => fetch(base + p, { method, headers: { Authorization: "Bearer " + NODE_TOKEN, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

(async () => {
  const browser = await chromium.launch();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ocl-"));
  const d1 = path.join(tmp, "n1"), d2 = path.join(tmp, "n2"), dc = path.join(tmp, "control");
  const [pc, p1, p2, pp] = [await freePort(), await freePort(), await freePort(), await freePort()];
  const C = `http://127.0.0.1:${pc}`, B1 = `http://127.0.0.1:${p1}`, B2 = `http://127.0.0.1:${p2}`, P = `http://127.0.0.1:${pp}`;
  const srv = [];
  try {
    /* OCL-01 */
    id = "OCL-01";
    srv.push(await start(["control"], { TRELLIS_CONTROL_DATA_DIR: dc, TRELLIS_CONTROL_PORT: String(pc), TRELLIS_CONTROL_MOVE_GAP_MS: "100", TRELLIS_CONTROL_HEALTH_MS: "300" }, pc, "/ready"));
    // the library is configured on node 1 only (today's server becoming node 1); node 2 has a library of its own
    const node = (dir, port, nid) => start([], { TRELLIS_SYNC_TOKENS: nid === "n1" ? TOKEN : "ocl-smoke-other-library-0123456789abc", TRELLIS_SYNC_DATA_DIR: dir, PORT: String(port), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_NODE_ID: nid, TRELLIS_NODE_CONTROL_URL: C, TRELLIS_CLUSTER_MAP_POLL_MS: "300" }, port);
    srv.push(await node(d1, p1, "n1"));
    srv.push(await node(d2, p2, "n2"));
    ok((await ctl(C, "POST", "/cluster/init", { node: "n1", url: B1 })).node === "n1", "cluster init with node 1");
    ok(!!(await ctl(C, "POST", "/cluster/nodes", { id: "n2", url: B2 })).ok, "node 2 added");
    srv.push(await start(["proxy"], { PORT: String(pp), TRELLIS_PROXY_MAP: "control", TRELLIS_PROXY_CONTROL_URL: C, TRELLIS_PROXY_HEALTH_MS: "300", TRELLIS_PROXY_MAP_POLL_MS: "300" }, pp, "/ready"));
    const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", e => errs.push(e.message));
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(P) ? r.continue() : r.abort()));
    await p.goto(P + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    ok(true, "the page loads through the proxy");
    const ev = (f, a) => p.evaluate(f, a);
    const sync = () => ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.status || e.message))));
    await ev(o => { TrellisStorage.meta.set("w5dServer", { url: o.p, token: o.t }); TrellisStorage.meta.set("sync", { provider: "selfhosted-web" }); createTask({ title: "OCL before", status: "next" }); }, { p: P, t: TOKEN });
    ok((await sync()) === "ok", "the device syncs through the proxy");
    ok(read(path.join(d1, NS, "data.json")).includes("OCL before"), "the library is on node 1");

    /* OCL-02 */
    id = "OCL-02";
    let stop = false; const results = []; let k = 0;
    const loop = (async () => { while (!stop) { await ev(i => createTask({ title: "OCL during " + i, status: "next" }), k++); results.push(await sync()); await sleep(150); } })();
    await sleep(500);
    const mv = await ctl(C, "POST", "/cluster/moves", { prefix: NS.slice(0, 16), to: "n2" });
    ok(Array.isArray(mv.queued) && mv.queued.length === 1, "a move of the library to node 2 is queued");
    const done = await until(async () => { const m = await ctl(C, "GET", "/cluster/moves"); return m.queue.length === 0 && m.done.length ? m.done[0] : null; }, 60000);
    ok(done && done.phase === "done", "the move finished: " + JSON.stringify(done && { phase: done.phase, error: done.error }));
    await sleep(800); stop = true; await loop;
    ok(results.length >= 5, "the device kept syncing during the move (" + results.length + " syncs)");
    ok(results.filter(r => r === "ok").length >= results.length - 3, "at most a few syncs during the pause failed softly: " + results.filter(r => r !== "ok").join(", "));

    /* OCL-03 */
    id = "OCL-03";
    await ev(() => createTask({ title: "OCL after", status: "next" }));
    ok((await sync()) === "ok", "the device syncs through the same address after the move");
    const on2 = read(path.join(d2, NS, "data.json"));
    const want = ["OCL before", "OCL after"].concat(Array.from({ length: k }, (_, i) => "OCL during " + i));
    const missing = want.filter(t => !on2.includes(t));
    ok(missing.length === 0, "node 2 holds every edit (" + want.length + "): missing " + missing.join(", "));
    const stale = await fetch(B1 + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN, "X-Trellis-Node-Token": NODE_TOKEN } });
    ok(stale.status === 421, "node 1's old copy refuses to serve (" + stale.status + ")");
    ok(errs.length === 0, "no page errors: " + errs.join(" | "));
    await ctx.close();
  } catch (e) {
    fails.push(id + ": " + (e && e.stack || e)); console.log("FAIL " + id + ": " + (e && e.stack || e));
  } finally {
    for (const s of srv.reverse()) await s.stop().catch(() => {});
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\no-cluster smoke: ${n - fails.length}/${n} passed`);
  process.exit(fails.length ? 1 : 0);
})();
