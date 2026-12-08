/* Tracked time with the real Trellis Sync server (a child process: node server/src/server.js), SP-X05 / SP-X06.
   The page clock is faked (Playwright clock, 1-second steps) so a 13-minute session runs in seconds, but every sync is a
   real HTTP round trip to the server through the app's own code path (wave-9 background polls, wave-7 presence).
   TS-01 one device tracks 13 min with background syncs every 60 s: time never goes backwards and ends exact (± 2 s);
         a second device gets the same total.
   TS-02 two devices: 10 min on A, "Track here" on B, 5 more min on B: both end with 15 min (± 3 s), no double count.
   TS-03 a "Replace" backup restore beats a purge made on another device: the restored task and page are not deleted
         again by the purge tombstones at the next sync, on either device.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/track-sync.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "track-sync-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "track-sync-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/** A device: its own browser context (own storage → own device id), the app served by the sync server, a paused fake clock. */
async function device(h, name, t0) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.clock.install({ time: t0 }); await p.clock.pauseAt(t0);
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(() => Lazy.load("flowsdata")); // restore (TS-03) is the "flowsdata" Lazy group of js/review/flows.js
  await p.evaluate(([u, t, nm]) => {
    TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm);
    S.settings.sp = Object.assign({}, S.settings.sp, { idleOn: false, breakOn: false }); saveSettings();
  }, [h.base, TOKEN, name]);
  return { p, ctx, name, ev: (f, a) => p.evaluate(f, a) };
}
/** Let an in-flight sync finish (real network time) before the fake clock moves on, as on a real device. */
async function settle(D) { for (let i = 0; i < 400; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
/** Advance every device's clock by `sec` seconds in 1-second steps. */
async function run(devs, sec, each) {
  for (let s = 0; s < sec; s++) {
    for (const D of devs) { await D.p.clock.runFor(1000); }
    await devs[0].p.waitForTimeout(4);
    for (const D of devs) await settle(D);
    if (each) await each(s + 1);
  }
}
const sync = async D => { await D.ev(() => syncNow("selfhosted-web")); await D.ev(() => { if (window.W7D) W7D.presenceCheck(); }); await settle(D); };
const total = (D, id) => D.ev(id => (S.tasks[id] ? Math.round(SP.sumTsd(SP.tsdOf(S.tasks[id]))) : -1), id);
const exact = (D, id) => D.ev(id => (S.tasks[id] ? SP.sumTsd(SP.tsdOf(S.tasks[id])) : -1), id);

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, t0) => { const D = await device(h, name, t0); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await chromium.launch();
  // Fake page clocks start 40 minutes in the past: the server clamps record times more than 5 minutes ahead of its own
  // (real) clock, and no test here runs a page clock past the real time.
  const T0 = Math.floor(Date.now() / 1000) * 1000 - 40 * 60000;

  await T("TS-01", async ({ ok, dev }) => {
    const A = await dev("Laptop", T0);
    const id = await A.ev(() => createTask({ title: "Long session", status: "next" }).id);
    await sync(A);
    await A.ev(id => go("next"), id); await A.p.waitForTimeout(200);
    await A.p.locator(`#viewBody .row[data-id="${id}"] [data-act="sp-play"]`).first().click();
    const polls0 = await A.ev(() => W9D.polls);
    const samples = []; let prev = 0, back = null;
    await run([A], 13 * 60, async s => {
      const v = await exact(A, id);
      if (v + 1e-6 < prev && !back) back = `at ${s} s: ${prev.toFixed(1)} → ${v.toFixed(1)}`;
      prev = v; if (s % 60 === 0) samples.push(Math.round(v));
    });
    const polls = (await A.ev(() => W9D.polls)) - polls0;
    ok(polls >= 10, `background syncs ran while tracking (${polls} polls in 13 min)`);
    await A.ev(() => spStop({ silent: true })); await sync(A);
    const here = await total(A, id);
    ok(Math.abs(here - 780) <= 2, `13 min tracked are stored as ${here} s (expected 780 ± 2); per-minute ${samples.join(",")}`);
    ok(!back, "tracked time never went backwards" + (back ? ": " + back : ""));
    const B = await dev("Phone", T0 + 13 * 60000 + 5000);
    await sync(B);
    const there = await total(B, id);
    ok(there === here, `the other device gets the same total (${there} s)`);
  });

  await T("TS-02", async ({ ok, dev }) => {
    const A = await dev("Laptop", T0), B = await dev("Phone", T0);
    const id = await A.ev(() => createTask({ title: "Write report", status: "next" }).id);
    await sync(A); await sync(B);
    ok(await B.ev(id => !!S.tasks[id], id), "task reached B");
    await A.ev(id => spStart(id, { silent: true }), id);
    await sync(A); await sync(B);
    ok(await B.ev(() => !!document.querySelector('#w7dPresence [data-act="w7d-pres-here"]')), "B shows A's timer with Track here");
    let prevA = 0, backA = null;
    await run([A, B], 10 * 60, async s => { const v = await exact(A, id); if (v + 1e-6 < prevA && !backA) backA = `${s} s: ${prevA.toFixed(1)} → ${v.toFixed(1)}`; prevA = v; });
    const a10 = await total(A, id), b10 = await total(B, id);
    ok(Math.abs(a10 - 600) <= 2, `A has 10 min after 10 min (${a10} s; B's synced copy has ${b10} s)`);
    await B.ev(() => { render(); W7D.presenceCheck(); });
    await B.p.click('#w7dPresence [data-act="w7d-pres-here"]');
    ok(await B.ev(id => S.settings.tracking && S.settings.tracking.taskId === id, id), "Track here starts tracking on B");
    let prevB = 0, backB = null;
    await run([A, B], 5 * 60, async s => { const v = await exact(B, id); if (v + 1e-6 < prevB && !backB) backB = `${s} s: ${prevB.toFixed(1)} → ${v.toFixed(1)}`; prevB = v; });
    ok(await A.ev(() => !S.settings.tracking && W7D.lastPresence === "moved"), "A stopped: tracking moved to B");
    await B.ev(() => spStop({ silent: true }));
    await sync(B); await sync(A); await sync(B);
    const ta = await total(A, id), tb = await total(B, id);
    ok(Math.abs(ta - 900) <= 3 && Math.abs(tb - 900) <= 3, `10 min on A + 5 min on B = 15 min on both devices (A ${ta} s, B ${tb} s)`);
    ok(!backA, "A's time never went backwards while tracking with B polling" + (backA ? ": " + backA : ""));
    ok(!backB, "B's time never went backwards after the takeover" + (backB ? ": " + backB : ""));
  });

  await T("TS-03", async ({ ok, dev }) => {
    const A = await dev("Laptop", T0), B = await dev("Phone", T0);
    const ids = await A.ev(() => ({ t: createTask({ title: "Keep me", status: "next" }).id, g: AppflowyPages.create({ title: "Trip notes", body: "Passport and charger" }).id }));
    await A.p.clock.runFor(2000); await A.p.waitForTimeout(100); await sync(A); await sync(B);
    const has = (D) => D.ev(ids => ({ t: !!(S.tasks[ids.t] && !S.tasks[ids.t].deletedAt), g: !!(S.pages && S.pages[ids.g] && !S.pages[ids.g].deletedAt) }), ids);
    ok(JSON.stringify(await has(B)) === '{"t":true,"g":true}', "task and page reached B");
    const backup = await A.ev(() => { const d = allWorkspacesData(); return JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }); });
    ok(backup.includes("Passport and charger") && backup.includes("Keep me"), "A's backup holds the task and the page");
    // five minutes later B purges both and syncs
    for (const D of [A, B]) await D.p.clock.runFor(5 * 60000);
    await B.ev(ids => { purgeTask(ids.t); AppflowyPages.purge(ids.g); }, ids); await B.p.clock.runFor(2000); await B.p.waitForTimeout(100);
    ok(JSON.stringify(await has(B)) === '{"t":false,"g":false}', "B purged the task and the page");
    await sync(B);
    // a minute later A restores its backup with Replace, then syncs
    for (const D of [A, B]) await D.p.clock.runFor(60000);
    await A.ev(async json => {
      const el = document.createElement("input"); el.type = "file"; el.dataset.do = "restore-file"; Object.defineProperty(el, "files", { value: [new File([json], "backup.json", { type: "application/json" })] });
      ACT.fl(el);
    }, backup);
    for (let i = 0; i < 20 && !(await A.ev(() => !!document.querySelector('[data-do="restore-replace"]'))); i++) { await A.p.clock.runFor(100); await A.p.waitForTimeout(50); }
    await A.ev(() => { const el = document.createElement("button"); el.dataset.do = "restore-replace"; ACT.fl(el); }); await A.p.clock.runFor(1000); await A.p.waitForTimeout(100);
    ok(JSON.stringify(await has(A)) === '{"t":true,"g":true}', "Replace put the task and the page back on A");
    await sync(A); await A.p.clock.runFor(1000);
    ok(JSON.stringify(await has(A)) === '{"t":true,"g":true}', "the next sync on A keeps the restored task and page (B's purge does not delete them again): " + JSON.stringify(await has(A)));
    await sync(B); await B.p.clock.runFor(1000);
    ok(JSON.stringify(await has(B)) === '{"t":true,"g":true}', "B gets them back too: " + JSON.stringify(await has(B)));
    await sync(A); await sync(B);
    ok(JSON.stringify(await has(A)) === '{"t":true,"g":true}' && JSON.stringify(await has(B)) === '{"t":true,"g":true}', "and they stay after another round of syncs");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
