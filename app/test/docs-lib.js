/* Shared harness for the docs-and-sharing smoke tests (test/docs-*.smoke.js): one browser, one context per test, real mouse
   and keyboard, pinned clock, every outside host blocked; optionally the real sync server (node server/src/server.js) that
   also serves the app, and several devices (contexts) on it. Not a test file itself. */
"use strict";
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "docs-wave-token-0123456789abcdef";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(env = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-wave-"));
  const e = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" }, env);
  const ch = spawn(process.execPath, [SERVER], { env: e, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, token: TOKEN, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/** harness(name, {lazy: ["<group>", …], preload}): every page it opens loads the "editor" group and those Lazy groups first (suites that reach into a group's globals); preload: false loads nothing (first-use tests). */
function harness(name, ho = {}) {
  let n = 0; const fails = []; let browser;
  const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
  async function page(ctx, url, o = {}) {
    if (o.init) await ctx.addInitScript(o.init);
    if (o.meta) await ctx.addInitScript(m => { try { const k = "trellis-device-v1"; const cur = JSON.parse(localStorage.getItem(k) || "{}"); localStorage.setItem(k, JSON.stringify(Object.assign(cur, m))); } catch (e) { /* no storage */ } }, o.meta);
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => (o.allow && o.allow(r.request().url()) ? r.continue() : o.route ? o.route(r) : r.abort()));
    if (o.clock !== false) await p.clock.install({ time: new Date(o.time || "2026-11-18T10:00:00") });
    await p.goto(url); await ready(p);
    if (ho.preload !== false) await p.evaluate(ids => Promise.all(ids.map(id => Lazy.load(id))), ["editor"].concat(ho.lazy || [])); // (preload: false = first use, test/d-notes.smoke.js) the block editor's editing part (Lazy group "editor") first: these suites edit pages
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    await p.evaluate(() => { DX.test.noDownload = true; if (window.AFP) AFP.test.noDownload = true; });
    return p;
  }
  /** T(id, fn, {width, dark, server, serverEnv, devices}) — fn({p, ev, ok, wait, go, h, dev}) */
  const T = async (id, fn, o = {}) => {
    if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id === x)) return;
    const h = o.server ? await startServer(o.serverEnv) : null; const ctxs = []; const pages = [];
    const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
    const newCtx = async () => { const c = await browser.newContext({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light", acceptDownloads: true }); ctxs.push(c); return c; };
    try {
      let p = null;
      if (!o.noPage) {
        const ctx = await newCtx();
        p = await page(ctx, (h ? h.base + "/index.html" : APP) + "#inbox", { allow: h ? u => u.startsWith(h.base) : null, clock: o.clock, route: o.route, init: o.init, meta: h && o.serverCfg !== false ? { w5dServer: { url: h.base, token: TOKEN }, sync: { provider: "selfhosted-web" }, deviceName: "Main" } : null });
        pages.push(p);
      }
      const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => (p ? p.waitForTimeout(ms) : new Promise(r => setTimeout(r, ms)));
      const go = r => ev(r => go(r), r).then(() => wait(300));
      /** A device on the sync server: own context, own storage and device id, sync configured. */
      const dev = async (devName) => {
        const ctx = await newCtx(); const d = await page(ctx, h.base + "/index.html#inbox", { allow: u => u.startsWith(h.base), clock: false, meta: { w5dServer: { url: h.base, token: TOKEN }, sync: { provider: "selfhosted-web" }, deviceName: devName } });
        pages.push(d);
        await d.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); }, [h.base, TOKEN, devName]);
        d.ev = (f, a) => d.evaluate(f, a);
        d.sync = async () => { await d.ev(() => syncNow("selfhosted-web")); for (let i = 0; i < 600; i++) { if (!(await d.ev(() => !!_syncInFlight))) return; await d.waitForTimeout(10); } throw new Error(devName + ": sync did not finish"); };
        return d;
      };
      await fn({ p, ev, ok, wait, go, h, dev });
      const errs = [].concat(...pages.map(x => x.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
    } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
    finally { for (const c of ctxs) await c.close().catch(() => {}); if (h) h.close(); }
  };
  return {
    T,
    async run(body) {
      browser = await browserType.launch();
      try { await body(); } finally { await browser.close(); }
      if (fails.length) { console.log(`\n${name}: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exit(1); }
      console.log(`\n${name}: ${n} checks passed`);
    },
  };
}

const ED = pid => `#viewBody .afp-doc[data-afp-page="${pid}"] .afp-seg [contenteditable=true]`;
/** Click into a page's (last) editor, go to the end and type; key names press keys. */
async function typeIn(p, pid, parts, o = {}) {
  await p.waitForSelector(ED(pid), { timeout: 5000 }); const els = await p.$$(ED(pid)); const el = els[o.first ? 0 : els.length - 1];
  await el.click(); if (!o.here) await p.keyboard.press("Control+End");
  for (const x of [].concat(parts)) { if (/^(Enter|ArrowDown|ArrowUp|ArrowLeft|ArrowRight|Tab|Escape|Backspace|Delete|Home|End|Shift\+.+|Control\+.+)$/.test(x)) await p.keyboard.press(x); else await p.keyboard.type(x, { delay: 15 }); await p.waitForTimeout(40); }
  await p.waitForTimeout(250);
}
const body = (p, id) => p.evaluate(id => { if (window.W9P && W9P.flush) W9P.flush(); return AFP.get(id).body; }, id);
const newPage = (p, title, b) => p.evaluate(([t, b]) => { const pg = AFP.create({ title: t, body: b || "" }); W9P.flush(); go("page-" + pg.id); return pg.id; }, [title, b]);
const noHScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

module.exports = { harness, startServer, typeIn, body, newPage, noHScroll, ED, PNG, TOKEN, APP, APP_DIR };
