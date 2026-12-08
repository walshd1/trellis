/* Warm standby failover drill for a device (package n-ha; docs/OPERATIONS.md "High availability (warm standby)",
 * js/sync/trellis-sync-http.js createFailoverProvider, js/sync/server-on-web.js).
 * Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/.
 *   NHA-01 a primary serves the page and a standby follows it (TRELLIS_SYNC_ROLE=standby, the replica token); a device
 *          with the server address and the backup address syncs to the primary; the standby copies the library
 *   NHA-02 the primary is killed; while the standby is still a standby the device's sync fails and it stays on the main
 *          address; `trellis-sync-server promote` turns the standby into the primary (epoch 1) and the device's next sync
 *          goes through it: Settings → Sync and the sync label say "Synced through the backup server"
 *   NHA-03 the old primary restarts with TRELLIS_SYNC_PEER and fences itself (503 fenced); the device keeps syncing through
 *          the backup, and "Use the main server again" refuses to go back to it; nothing was lost
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/n-ha.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(APP_DIR, "../server/src/server.js");
const TOKEN = "nha-smoke-library-token-0123456789abcdef";
const REPLICA = "nha-smoke-replica-token-0123456789abcdefghij";
const NS = crypto.createHash("sha256").update(TOKEN).digest("hex");
let n = 0; const fails = []; let id = "NHA-00";
const ok = (c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const envFor = (dataDir, port, extra) => Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_REPLICA_TOKEN: REPLICA, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" }, extra || {});
/** The sync server on port with dataDir (extra env) → {stop}. */
async function startServer(dataDir, port, extra) {
  const ch = spawn(process.execPath, [SERVER], { env: envFor(dataDir, port, extra), stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  for (let i = 0; i < 100; i++) { if (await fetch(`http://127.0.0.1:${port}/health`).then(r => r.ok, () => false)) return { stop: () => new Promise(r => { if (ch.exitCode !== null || ch.signalCode !== null) return r(); ch.once("exit", r); ch.kill("SIGTERM"); }), kill: () => new Promise(r => { ch.once("exit", r); ch.kill("SIGKILL"); }), log: () => log }; await sleep(100); }
  ch.kill(); throw new Error("sync server did not start: " + log);
}
const health = base => fetch(base + "/v1/health", { headers: { Authorization: "Bearer " + REPLICA } }).then(r => r.json(), () => null);
const until = async (f, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await sleep(150); } return null; };
const read = f => { try { return fs.readFileSync(f, "utf8"); } catch (e) { return ""; } };

(async () => {
  const browser = await chromium.launch();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nha-"));
  const dataP = path.join(tmp, "primary"), dataS = path.join(tmp, "standby");
  const portP = await freePort(), portS = await freePort();
  const baseP = `http://127.0.0.1:${portP}`, baseS = `http://127.0.0.1:${portS}`;
  const srv = [];
  try {
    /* NHA-01 */
    id = "NHA-01";
    let P = await startServer(dataP, portP); srv.push(P);
    const SB = await startServer(dataS, portS, { TRELLIS_SYNC_ROLE: "standby", TRELLIS_SYNC_REPLICA_FROM: baseP, TRELLIS_SYNC_CORS_ORIGINS: baseP }); srv.push(SB);
    ok((await health(baseS)).role === "standby", "the second server runs as a standby");
    const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", e => errs.push(e.message));
    await p.route(/^https?:\/\//, r => { const u = r.request().url(); return (u.startsWith(baseP) || u.startsWith(baseS) ? r.continue() : r.abort()); });
    await p.goto(baseP + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const ev = (f, a) => p.evaluate(f, a);
    const sync = () => ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.status || e.message)) + (e && e.message ? " (" + e.message + ")" : "")));
    const titles = () => ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && /^HA /.test(t.title)).map(t => t.title).sort());
    await ev(o => { TrellisStorage.meta.set("w5dServer", { url: o.p, backupUrl: o.s, token: o.t }); TrellisStorage.meta.set("sync", { provider: "selfhosted-web" }); createTask({ title: "HA one", status: "next" }); }, { p: baseP, s: baseS, t: TOKEN });
    ok((await sync()) === "ok", "the device syncs to the primary");
    ok(await ev(() => !W5D.viaBackup()), "through the main address");
    // loads Settings → Sync while the page's own server is up, with its lazily loaded parts (the app lock section loads
    // lib/applock.js and js/security/applock.js): killing the server while they were still loading failed those loads
    await ev(() => go("settings/sync")); await p.waitForFunction(() => typeof AppLock !== "undefined", null, { timeout: 30000 }).catch(() => {}); await sleep(500);
    ok(await ev(() => !!document.querySelector('input[data-act-change="w5d-srv"][data-k="backupUrl"]')), "Settings → Sync has the backup server address field");
    ok(!!(await until(() => read(path.join(dataS, NS, "data.json")).includes("HA one"))), "the standby copied the library");

    /* NHA-02 */
    id = "NHA-02";
    await P.kill();
    await ev(() => { createTask({ title: "HA two", status: "next" }); });
    ok((await sync()).startsWith("err"), "with the primary down and the standby not promoted the sync fails");
    ok(await ev(() => !W5D.viaBackup()), "and the device stays on the main address");
    const pr = spawnSync(process.execPath, [SERVER, "promote", "--data", dataS], { env: envFor(dataS, portS), encoding: "utf8", timeout: 30000 });
    ok(pr.status === 0, "`promote` succeeds on the running standby: " + (pr.stdout || "").trim() + (pr.stderr || "").trim());
    ok(!!(await until(async () => { const h = await health(baseS); return h && h.role === "primary" && h.epoch === 1; })), "the standby is now the primary at epoch 1");
    const s2 = await sync(); ok(s2 === "ok", "the device's next sync goes through the backup: " + s2);
    ok(await ev(() => W5D.viaBackup()), "the device remembers the backup");
    ok(read(path.join(dataS, NS, "data.json")).includes("HA two"), "the change made while the primary was down reached the new primary");
    await ev(() => { go("settings/sync"); }); await sleep(500);
    ok(await ev(() => { const el = document.querySelector('[data-w5d-ha="backup"]'); return !!el && /Synced through the backup server/.test(el.textContent) && !!el.querySelector('[data-act="w5d-ha-main"]'); }), "Settings → Sync says “Synced through the backup server” with “Use the main server again”");
    await ev(() => go("inbox")); await sleep(400);
    ok(await ev(() => /Synced through the backup server/.test((document.getElementById("sync") || {}).textContent || "")), "the sync label (read by the sync live region) says so too");

    /* NHA-03 */
    id = "NHA-03";
    P = await startServer(dataP, portP, { TRELLIS_SYNC_PEER: baseS }); srv.push(P);
    const hp = await until(async () => { const h = await health(baseP); return h && h.role === "fenced" && h; });
    ok(!!hp, "the old primary restarts fenced (its peer is a primary with a higher epoch)");
    await ev(() => createTask({ title: "HA three", status: "next" }));
    ok((await sync()) === "ok" && await ev(() => W5D.viaBackup()), "the device keeps syncing through the backup");
    await ev(() => go("settings/sync")); await sleep(500);
    await p.click('[data-act="w5d-ha-main"]'); await sleep(800);
    ok(await ev(() => W5D.viaBackup()), "“Use the main server again” does not go back to the fenced server");
    ok(await ev(() => /isn't answering as the main server yet/.test(document.body.textContent)), "and says why");
    const onP = read(path.join(dataP, NS, "data.json"));
    ok(!onP.includes("HA two") && !onP.includes("HA three"), "nothing was written to the old primary");
    const onS = read(path.join(dataS, NS, "data.json"));
    ok(["HA one", "HA two", "HA three"].every(t => onS.includes(t)), "the new primary has every change");
    ok(JSON.stringify(await titles()) === JSON.stringify(["HA one", "HA three", "HA two"]), "and so does the device");
    ok(errs.length === 0, "no page errors: " + errs.join(" | "));
    await ctx.close();
  } catch (e) {
    fails.push(id + ": " + (e && e.stack || e)); console.log("FAIL " + id + ": " + (e && e.stack || e));
  } finally {
    for (const s of srv) await s.stop().catch(() => {});
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\nn-ha smoke: ${n - fails.length}/${n} passed`);
  process.exit(fails.length ? 1 : 0);
})();
