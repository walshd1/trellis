/* Round-10 package "collab": sharing, roles and account gaps (FULL-ANYTYPE, FULL-APPFLOWY, FULL-AFFINE, FULL-PLANE,
   FULL-MINDWTR round 10). The real Trellis Sync server as a child process serving the app; several browser contexts are
   several people (or devices).
   R10C-01 recovery phrase on a fresh device (Anytype bug 2): A turns encryption on with a generated phrase and syncs; B (a
           new browser, same server) syncs, Settings → Sync shows the location as encrypted with "Use your recovery
           phrase"; typing the 12 words turns encryption on there and restores A's page.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/r10-collab.smoke.js (ONLY=R10C-01,… runs some) */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "r10c-smoke-alice-0123456789abcdef", TOKEN_B = "r10c-smoke-bob-0123456789abcdef", TOKEN_C = "r10c-smoke-carol-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

/** The sync server with shared spaces, the live channel and publishing on, serving the app from app/. */
async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "r10c-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B, TOKEN_C].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_LIVE: "1" }, extra);
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** A browser context (one person or device) with the server set as its sync provider. */
async function device(h, name, token, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }).catch(e => { throw new Error("app did not start: " + p.errs.join(" | ")); });
  await p.evaluate(([u, t, nm, spaces]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); if (spaces) { TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; } }, [h.base, token, name, opts.spaces !== false]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncTry = async D => { const r = await D.ev(() => syncNow("selfhosted-web").then(() => ({}), e => ({ err: String((e && (e.code || e.message)) || e) }))); await settle(D); return r; };
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token, o) => { const D = await device(h, name, token, o); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await chromium.launch();

  await T("R10C-01", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A, { spaces: false });
    const pid = await A.ev(() => AFP.create({ title: "Secret plans", body: "The hidden treasure is under the oak" }).id);
    const phrase = await A.ev(() => lzJS("security/recovery-phrase").then(() => RecoveryPhrase.newPhrase()));
    await A.ev(ph => SyncEnc.enable(ph, {}).then(() => SyncEnc.withPassphrase(ph, () => syncNow("selfhosted-web"))), phrase); await settle(A);
    const B = await dev("Alice's laptop", TOKEN_A, { spaces: false });
    const r = await syncTry(B);
    ok(r.err === "needs_passphrase", "a fresh device's sync finds the location sealed: " + r.err);
    await B.ev(() => go("settings/sync")); await B.p.waitForSelector('#pxEnc [data-act="rp-open"][data-v="restore"]', { timeout: 10000 });
    const txt = await B.p.textContent("#pxEnc");
    ok(/end-to-end encrypted/.test(txt) && /Locked/.test(txt) && !(await B.p.$('#pxEnc form[data-form="px-enc-on"]')), "Settings → Sync says the location is encrypted and offers the recovery phrase instead of Turn on: " + txt.replace(/\s+/g, " ").slice(0, 140));
    await B.p.click('#pxEnc [data-act="rp-open"][data-v="restore"]'); await B.p.waitForSelector("#modalWrap .rp-in");
    await B.p.click("#modalWrap .rp-in"); await B.p.keyboard.type(phrase.split(" ").map(w => w.slice(0, 4)).join(" "));
    await B.p.click("#modalWrap button.primary");
    await B.p.waitForFunction(id => !!S.pages[id], pid, { timeout: 20000 }); await settle(B);
    const got = await B.ev(id => ({ body: S.pages[id].body, st: SyncEnc.state() }), pid);
    ok(/hidden treasure/.test(got.body) && got.st.on && got.st.unlocked && !got.st.remoteSealed, "the 12 words (first four letters each) turn encryption on and restore the page: " + JSON.stringify(got.st));
    ok(!(await B.ev(ph => JSON.stringify(localStorage).includes(ph), phrase)), "the phrase is not stored on the device");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nall ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
