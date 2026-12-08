/* Backup and restore drill for the sync server (package k-data; server/README.md "Backup and restore", src/backup.js).
 * Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/.
 *   KBK-01 two devices write to an end-to-end encrypted library (each signs in with its own device credential, j-devices;
 *          one adds a large attachment kept in the server's blob store); `trellis-sync-server backup` copies the data
 *          directory while the server runs; `restore` refuses while the server runs
 *   KBK-02 both devices change things after the backup; the server stops, its data directory is destroyed and restored from
 *          the backup; the server starts again on it
 *   KBK-03 the devices saw sealed copies written after the backup, so the replay protection refuses the restored (older)
 *          copy (docs/SECURITY-MODEL.md "Rollback / replay"); Settings → Sync explains a restored server and, confirmed on
 *          one device, it merges the restored copy with its own data and uploads it; the other device then resyncs without
 *          asking; both with their own credentials: nothing lost (changes from before and after the backup), no
 *          duplicates, both converge; the other device opens the attachment from the restored blob store; a fresh device
 *          gets the same library with the passphrase
 *   KBK-04 a single-device library whose change after the backup went as a relay batch: the new epoch makes it run the
 *          snapshot exchange, which uploads the change again: nothing lost
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/k-backup.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn, spawnSync } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(APP_DIR, "../server/src/server.js");
const TOKEN = "kbk-smoke-library-token-0123456789abcdef";
const TOKEN2 = "kbk-smoke-solo-library-token-0123456789"; // a second library with a single device (KBK-04)
const PASS = "backup drill passphrase 2026";
let n = 0; const fails = []; let id = "KBK-00";
const ok = (c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const envFor = (dataDir, port) => Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN + "," + TOKEN2, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" });
/** The sync server on port with dataDir → {stop}. */
async function startServer(dataDir, port) {
  const ch = spawn(process.execPath, [SERVER], { env: envFor(dataDir, port), stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  for (let i = 0; i < 100; i++) { if (await fetch(`http://127.0.0.1:${port}/v1/health`).then(r => r.ok, () => false)) return { stop: () => new Promise(r => { ch.once("exit", r); ch.kill("SIGTERM"); }) }; await sleep(100); }
  ch.kill(); throw new Error("sync server did not start: " + log);
}
/** The backup tool (server.js backup | restore | verify) → {code, out}. */
const tool = (args, dataDir, port) => { const r = spawnSync(process.execPath, [SERVER, ...args], { env: envFor(dataDir, port), encoding: "utf8" }); return { code: r.status, out: (r.stdout || "") + (r.stderr || "") }; };

(async () => {
  const browser = await chromium.launch();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kbk-"));
  const dataDir = path.join(tmp, "data"), bkDir = path.join(tmp, "backups");
  const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  let srv = null; const devs = [];
  try {
    srv = await startServer(dataDir, port);
    /** A device: its own browser context on the server's page. */
    const dev = async name => {
      const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
      const d = { name, ctx, p, errs: [], ev: (f, a) => p.evaluate(f, a) }; p.on("pageerror", e => d.errs.push(e.message)); devs.push(d);
      await p.route(/^https?:\/\//, r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
      await p.goto(base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      await d.ev(nm => TrellisStorage.meta.set("deviceName", nm), name);
      return d;
    };
    /** Set up the server and the passphrase on a device and sync once (first: turn encryption on; else open it). */
    const join = (d, first, token = TOKEN) => d.ev(async o => {
      TrellisStorage.meta.set("w5dServer", { url: o.base, token: o.token }); TrellisStorage.meta.set("sync", { provider: "selfhosted-web" });
      await SyncEnc.enable(o.pass, { remember: true, derive: o.first });
      const run = () => syncNow("selfhosted-web");
      return (o.first ? run() : SyncEnc.withPassphrase(o.pass, run)).then(() => "ok", e => "err:" + (e && (e.code || e.message)));
    }, { base, token, pass: PASS, first });
    const sync = d => d.ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.status || e.message)) + (e && e.message ? " (" + e.message + ")" : "")));
    const titles = (d, re = "^BK ") => d.ev(re => Object.values(S.tasks).filter(t => !t.deletedAt && new RegExp(re).test(t.title)).map(t => t.title + (t.completedAt ? " (done)" : "")).sort(), re);

    /* KBK-01 */
    id = "KBK-01";
    const A = await dev("Laptop A");
    await A.ev(() => { createTask({ title: "BK A1 with a video", status: "next" }); createTask({ title: "BK A2", status: "next" }); });
    ok((await join(A, true)) === "ok", "device A turns encryption on and syncs");
    const mk = `(name) => { const n = 6 * 1024 * 1024 + 77; const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (i * 7) % 251; return new File([u], name, { type: "video/mp4" }); }`;
    const up = await A.ev(async mk => { const make = eval(mk); const t = Object.values(S.tasks).find(x => x.title === "BK A1 with a video"); await localAttach(t, [make("drill.mp4")]); let n = 0; const att = () => S.tasks[t.id].attachments[0];
      // a background upload can already hold this file when uploadPending runs (it then skips it): retry until the blob is set
      for (let i = 0; i < 60 && !(att() && att().blob); i++) { n += await W10D.uploadPending(); if (!(att() && att().blob)) await new Promise(r => setTimeout(r, 250)); }
      const a = att(); return { n, blob: a && a.blob, enc: !!(a && a.blobEnc) }; }, mk);
    ok(up.n <= 1 && /^[0-9a-f]{64}$/.test(up.blob || "") && up.enc, "A's large attachment is sealed and uploaded to the server's blob store: " + JSON.stringify(up));
    ok((await sync(A)) === "ok", "A syncs the attachment record");
    const B = await dev("Phone B");
    ok((await join(B, false)) === "ok", "device B opens the library with the passphrase");
    await B.ev(() => createTask({ title: "BK B1", status: "next" }));
    ok((await sync(B)) === "ok" && (await sync(A)) === "ok", "B adds a task; both sync");
    const creds = await Promise.all([A, B].map(d => d.ev(() => { const c = TrellisStorage.meta.get("w5dServer", {}) || {}; return /^tdv_/.test(c.token || "") && !!c.deviceId; })));
    ok(creds.every(Boolean), "each device signs in with its own device credential");
    const before = await titles(A);
    ok(JSON.stringify(before) === JSON.stringify(await titles(B)) && before.length === 3, "both hold the same 3 tasks: " + JSON.stringify(before));
    // a second library with one device only (KBK-04): every copy it saw after the backup was its own
    const D = await dev("Solo D");
    await D.ev(() => createTask({ title: "SOLO before the backup", status: "next" }));
    ok((await join(D, true, TOKEN2)) === "ok", "a single-device library (D) syncs encrypted too");
    const bk = tool(["backup", bkDir], dataDir, port);
    const made = fs.existsSync(bkDir) ? fs.readdirSync(bkDir).filter(x => x.startsWith("trellis-backup-")) : [];
    ok(bk.code === 0 && made.length === 1, "backup while the server runs: " + bk.out.trim());
    const bkPath = path.join(bkDir, made[0] || "none");
    const man = JSON.parse(fs.readFileSync(path.join(bkPath, "backup.json"), "utf8"));
    ok(man.files.some(f => f.path === "_secrets.json") && man.files.some(f => /\/attachments\/blobs\//.test(f.path)) && man.files.some(f => /\/data\.json$/.test(f.path)) && !man.files.some(f => f.path === "_server.lock"), "the backup holds the device registry, the blob store and the library (not the lock file)");
    ok(tool(["verify", bkPath], dataDir, port).code === 0, "verify: every file matches its checksum");
    const refused = tool(["restore", bkPath, "--replace"], dataDir, port);
    ok(refused.code === 1 && /is running/.test(refused.out), "restore refuses while the server runs: " + refused.out.trim());

    /* KBK-02 */
    id = "KBK-02";
    await A.ev(() => { createTask({ title: "BK A3 after the backup", status: "next" }); const t = Object.values(S.tasks).find(x => x.title === "BK A2"); t.title = "BK A2 edited after the backup"; saveTask(t); });
    await B.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "BK B1"); completeTask(t.id); createTask({ title: "BK B2 after the backup", status: "next" }); });
    ok((await sync(A)) === "ok" && (await sync(B)) === "ok" && (await sync(A)) === "ok" && (await sync(B)) === "ok", "both change things after the backup and sync");
    await D.ev(() => createTask({ title: "SOLO after the backup", status: "next" }));
    ok((await sync(D)) === "ok", "D changes things after the backup and syncs");
    const after = await titles(A);
    ok(after.length === 5 && JSON.stringify(after) === JSON.stringify(await titles(B)), "they agree on 5 tasks before the loss: " + JSON.stringify(after) + " / B " + JSON.stringify(await titles(B)));
    await srv.stop(); srv = null;
    fs.rmSync(dataDir, { recursive: true, force: true });
    ok(!fs.existsSync(dataDir), "the server stops and its data directory is destroyed");
    const rs = tool(["restore", bkPath], dataDir, port);
    ok(rs.code === 0 && /new epoch/.test(rs.out), "restore: " + rs.out.trim());
    srv = await startServer(dataDir, port);
    ok(true, "the server starts again on the restored directory");

    /* KBK-03 */
    id = "KBK-03";
    // A and B both read sealed copies written after the backup, so the restored copy is older than one each has seen: the
    // replay protection refuses it until the person confirms the server was restored (Settings → Sync)
    const a1 = await sync(A), b1 = await sync(B);
    ok(/^err:rollback/.test(a1) && /^err:rollback/.test(b1), "both devices refuse the restored copy as older than one they saw (replay protection): " + a1.slice(0, 40) + " / " + b1.slice(0, 40));
    ok(JSON.stringify(await titles(A)) === JSON.stringify(after), "a refused sync changes nothing on the device");
    await A.ev(() => go("settings/sync")); await A.p.waitForSelector('[data-act="px-sync-now"]', { timeout: 15000 }); await A.p.click('[data-act="px-sync-now"]');
    await A.p.waitForSelector('[data-act="px-enc-older"]', { timeout: 15000 });
    ok(/restored from a backup/.test(await A.p.textContent("[data-px-older]")), "Settings → Sync explains a restored server and offers to use its copy");
    await A.p.click('[data-act="px-enc-older"]'); await A.p.waitForSelector('#modalWrap [data-act="px-enc-older-go"]');
    ok(/Only do this if you restored/.test(await A.p.textContent("#modalWrap .px-older-dlg")), "the confirmation warns it may be a replay otherwise");
    await A.p.click('#modalWrap [data-act="px-enc-older-go"]');
    await A.p.waitForFunction(() => { const c = TrellisStorage.meta.get("sync", {}) || {}; return !PX.syncBusy && c.lastSyncAt && !c.lastError; }, null, { timeout: 30000 });
    ok(!(await A.ev(() => !!document.querySelector("[data-px-older]"))), "confirmed, A merges the restored copy with its own data and uploads it");
    const r1 = [await sync(B), await sync(A), await sync(B)];
    ok(r1.every(x => x === "ok"), "B then reads A's new copy without being asked, and both resync with their own credentials: " + r1.join(", "));
    const ta = await titles(A), tb = await titles(B);
    ok(JSON.stringify(ta) === JSON.stringify(after), "A has everything, from before and after the backup: " + JSON.stringify(ta));
    ok(JSON.stringify(tb) === JSON.stringify(after), "B too: " + JSON.stringify(tb));
    const dupA = await A.ev(() => { const all = Object.values(S.tasks).filter(t => /^BK /.test(t.title)); return all.length - new Set(all.map(t => t.title)).size; });
    ok(dupA === 0, "no duplicates");
    const got = await B.ev(async () => { const t = Object.values(S.tasks).find(x => x.title === "BK A1 with a video"); const a = t && t.attachments && t.attachments[0]; if (!a) return "no attachment record"; const r = await W10D.download(a, true); return r ? "ok" : String(W10D.blob.err[a.id]); });
    ok(got === "ok", "B opens A's attachment from the restored blob store: " + got);
    const C = await dev("New tablet C");
    ok((await join(C, false)) === "ok" && JSON.stringify(await titles(C)) === JSON.stringify(after), "a fresh device gets the same library with the passphrase: " + JSON.stringify(await titles(C)));
    /* KBK-04 a single device whose change after the backup went as a relay batch (it read no newer sealed copy): the new
       epoch makes it run the snapshot exchange, which merges and uploads, and nothing is lost */
    id = "KBK-04";
    const d1 = await sync(D);
    ok(d1 === "ok" && JSON.stringify(await titles(D, "^SOLO ")) === JSON.stringify(["SOLO after the backup", "SOLO before the backup"]), "D resyncs and keeps everything: " + d1.slice(0, 60));
    const E = await dev("Solo fresh E");
    ok((await join(E, false, TOKEN2)) === "ok" && JSON.stringify(await titles(E, "^SOLO ")) === JSON.stringify(["SOLO after the backup", "SOLO before the backup"]), "the server holds D's change from after the backup again (a fresh device sees it)");
    ok(!/BK /.test(JSON.stringify(await titles(E, "."))), "the two libraries stay apart");
    for (const d of devs) ok(!d.errs.length, d.name + ": no page errors " + d.errs.slice(0, 2).join(" | "));
  } catch (e) { fails.push(id + ": " + (e && e.stack || e)); console.log("FAIL " + id + ": " + (e && e.stack || e)); }
  for (const d of devs) await d.ctx.close().catch(() => 0);
  if (srv) await srv.stop();
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${n} checks, ${fails.length} failed`); process.exit(fails.length ? 1 : 0);
})();
