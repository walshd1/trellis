/* Service worker vs the Trellis Sync server's API (test ids SWC-xx).
   Builds the PWA (scripts/build-web.js) into a temp folder and serves it from a real sync server child process at "/"
   (server/src/webapp.js, the one-address setup), so the app and /v1/* share one origin and the service worker sees
   every API request.
   SWC-01  two devices (browser contexts, service workers on) create tasks on both sides over several syncs and reloads:
           nothing disappears, every change arrives, REST changes arrive, the push-device list is fresh.
   SWC-02  no cache holds an API answer (/v1/*), only the app's static files.
   SWC-03  upgrade: a device running the pre-fix service worker (cache-first for every same-origin GET) has a poisoned
           /v1/data entry and gets stale snapshots; after the server is updated to the new build, one reload brings the
           new worker in, the poisoned cache is gone and sync is correct again.
   SWC-04  Todoist #35: in the real PWA build (TRELLIS_PLATFORM = "pwa"), Settings → Reminders offers "Turn on for this
           device" for Notifications with Trellis closed, and turning it on registers the device on the server
           (PushManager.subscribe stubbed: headless Chromium has no push service).
   TRELLIS_SW_TEST_OLD=1 runs the same checks against the pre-fix worker and push gating (shows the failures).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/sw-cache.smoke.js */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..", "..");
const OLD = process.env.TRELLIS_SW_TEST_OLD === "1";
const TOK = "tok-sw-cache-0123456789abcdef";
let n = 0; const fails = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The service worker generated before the fix (scripts/build-web.js at f8b0fa1): cache-first for every same-origin GET. */
const OLD_SW = (cache, shell) => `"use strict";
const CACHE = ${JSON.stringify(cache)};
const SHELL = ${JSON.stringify(shell)};
const FONT_CACHE = "trellis-fonts-v1";
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== FONT_CACHE && k.startsWith("trellis-")).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
try { importScripts("./js/wave10-int.js"); if (typeof W10I !== "undefined") W10I.swInstall(self); } catch (e) { }
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (req.mode === "navigate") { e.respondWith(caches.open(CACHE).then(c => c.match("./index.html").then(hit => hit || fetch(req)))); return; }
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
`;
function copyDir(a, b) { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a, { withFileTypes: true })) { const s = path.join(a, e.name), d = path.join(b, e.name); if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
function oldify(dir, cacheName) {
  const sw = fs.readFileSync(path.join(dir, "sw.js"), "utf8");
  const shell = JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]);
  fs.writeFileSync(path.join(dir, "sw.js"), OLD_SW(cacheName, shell));
  // the pre-fix push gating: any TRELLIS_PLATFORM counted as "the Trellis apps"
  const f = path.join(dir, "js", "wave10-int.js"); const src = fs.readFileSync(f, "utf8");
  fs.writeFileSync(f, src.replace(/const apps = \(\) => \{[\s\S]*?\n  \};/, "const apps = () => !!window.TRELLIS_PLATFORM;"));
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-swc-"));
  const NEW = path.join(tmp, "new"), OLDB = path.join(tmp, "old"), WEB = path.join(tmp, "web"), DATA = path.join(tmp, "data");
  await require(path.join(ROOT, "scripts", "build-web.js")).build("pwa", { out: NEW, quiet: true });
  copyDir(NEW, OLDB); oldify(OLDB, "trellis-2.0.0-prefix0000");
  if (OLD) oldify(NEW, "trellis-2.0.0-prefix1111");
  const newCache = fs.readFileSync(path.join(NEW, "sw.js"), "utf8").match(/const CACHE = "([^"]+)"/)[1];
  copyDir(NEW, WEB);
  const port = 47000 + crypto.randomInt(2000); const base = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ["src/server.js"], { cwd: path.join(ROOT, "server"), stdio: ["ignore", "pipe", "pipe"],
    env: Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOK, TRELLIS_SYNC_DATA_DIR: DATA, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_WEB_DIR: WEB, TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_RATE_MAX: "100000" }) }); // every device installs ~110 files from one IP
  let log = ""; srv.stdout.on("data", d => { log += d; }); srv.stderr.on("data", d => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/healthz")).ok) break; } catch (e) { /* starting */ } await sleep(100); }
  const api = async (m, p, body) => { const r = await fetch(base + p, { method: m, headers: { Authorization: "Bearer " + TOK, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null); };
  const browser = await chromium.launch();

  const T = async (id, fn) => {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
    const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
    const open = [];
    try { await fn({ ok, open }); }
    catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
    finally { for (const c of open) await c.close().catch(() => {}); }
  };
  const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  async function device(open, opt = {}) {
    const ctx = await browser.newContext(Object.assign({ locale: "en-US", serviceWorkers: "allow", viewport: { width: 1280, height: 860 } }, opt.ctx || {})); open.push(ctx);
    await ctx.route(u => !u.href.startsWith(base), r => r.abort()); // offline test: CDN / font hosts fail fast (else "load" waits on them)
    if (opt.init) await ctx.addInitScript(opt.init.fn, opt.init.arg);
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    if (process.env.SWC_DEBUG) { p.on("console", m => console.log("    console." + m.type() + ": " + m.text().slice(0, 200))); p.on("requestfailed", r => console.log("    failed: " + r.url().slice(0, 120) + " " + (r.failure() || {}).errorText)); }
    const dbg = m => { if (process.env.SWC_DEBUG) console.log("    [" + new Date().toISOString().slice(11, 19) + "] " + m); };
    dbg("goto"); await p.goto(base + "/" + (opt.hash || "#inbox"), { waitUntil: "domcontentloaded" }); await ready(p); dbg("ready");
    await p.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 15000))])); await sleep(300); dbg("sw ready " + await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ ctl: !!navigator.serviceWorker.controller, reg: !!r, inst: !!(r && r.installing), wait: !!(r && r.waiting), act: r && r.active && r.active.state, rs: document.readyState }); }));
    if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) { await p.reload({ waitUntil: "domcontentloaded" }); await ready(p); }
    await p.evaluate(([u, tok]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: tok }); TrellisStorage.meta.set("sync", Object.assign({}, TrellisStorage.meta.get("sync", {}) || {}, { provider: "selfhosted-web" })); }, [base, TOK]);
    p.sync = () => p.evaluate(() => syncNow("selfhosted-web").then(() => "ok", e => "ERR " + (e && (e.message || e.code))));
    p.add = title => p.evaluate(t => createTask({ title: t, status: "next" }).id, title);
    p.has = title => p.evaluate(t => !!Object.values(S.tasks).find(x => x.title === t && !x.deletedAt), title);
    p.reloadApp = async () => { await p.reload({ waitUntil: "domcontentloaded" }); await ready(p); };
    p.apiCached = () => p.evaluate(async () => { const out = []; for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) { const u = new URL(r.url); if (u.origin === location.origin && !/^\/(js|lib|css|vendor|assets|locales)\/|^\/(index\.html|offline\.html|manifest\.webmanifest)?$/.test(u.pathname)) out.push(k + " " + u.pathname); } } return out; });
    return p;
  }
  const allHave = async (p, titles) => { const miss = []; for (const t of titles) if (!(await p.has(t))) miss.push(t); return miss; };

  try {
    await T("SWC-01", async ({ ok, open }) => {
      const A = await device(open), B = await device(open);
      ok(await A.evaluate(() => !!navigator.serviceWorker.controller) && await B.evaluate(() => !!navigator.serviceWorker.controller), "both devices are controlled by the PWA service worker (same origin as /v1)");
      const want = [];
      for (let round = 1; round <= 3; round++) {
        want.push(await A.add(`A${round}`).then(() => `A${round}`)); ok(await A.sync() === "ok", `round ${round}: A syncs`);
        want.push(await B.add(`B${round}`).then(() => `B${round}`)); ok(await B.sync() === "ok", `round ${round}: B syncs`);
        ok(await A.sync() === "ok", `round ${round}: A syncs again`);
        ok((await allHave(A, want)).length === 0, `round ${round}: A has every task (missing: ${await allHave(A, want)})`);
        if (round % 2) { await A.reloadApp(); await B.reloadApp(); }
        ok((await allHave(A, want)).length === 0, `round ${round}: after ${round % 2 ? "a reload" : "another sync"}, A still has every task`);
        ok(await B.sync() === "ok" && (await allHave(B, want)).length === 0, `round ${round}: B has every task after its next sync (missing: ${await allHave(B, want)})`);
      }
      const rest = await api("POST", "/v1/tasks", { title: "made by REST" });
      ok(rest && rest.id, "a task added through the REST API");
      ok(await B.sync() === "ok" && await B.has("made by REST") && await A.sync() === "ok" && await A.has("made by REST"), "the REST task arrives on both devices");
      await A.reloadApp();
      ok((await allHave(A, [...want, "made by REST"])).length === 0, "after a reload A keeps everything");
      // the push-device list in Settings asks GET /v1/push: a change made elsewhere shows up
      const n0 = await A.evaluate(async tok => (await (await fetch("/v1/push", { headers: { Authorization: "Bearer " + tok } })).json()).subscriptions.length, TOK);
      await api("POST", "/v1/push/subscriptions", { subscription: { endpoint: `http://127.0.0.1:${port + 1}/push/other`, keys: { p256dh: Buffer.concat([Buffer.from([4]), crypto.randomBytes(64)]).toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") } }, label: "Other device" });
      const n1 = await A.evaluate(async tok => (await (await fetch("/v1/push", { headers: { Authorization: "Bearer " + tok } })).json()).subscriptions.length, TOK);
      ok(n1 === n0 + 1, `device list is fresh (${n0} → ${n1})`);
      await api("DELETE", "/v1/push/subscriptions", { endpoint: `http://127.0.0.1:${port + 1}/push/other` });
      ok(!A.errs.length && !B.errs.length, "no page errors: " + [...A.errs, ...B.errs].join(" | "));
    });

    await T("SWC-02", async ({ ok, open }) => {
      const A = await device(open); await A.add("cache probe"); await A.sync(); await A.sync();
      // plain GETs too: no Authorization header, default cache mode
      await A.evaluate(() => Promise.all(["/healthz", "/v1/data", "/v1/push", "/.well-known/caldav", "/caldav/", "/mcp", "/hooks/in/x", "/push/action/x"].map(u => { const c = new AbortController(); setTimeout(() => c.abort(), 3000); return fetch(u, { signal: c.signal }).then(r => r.text()).catch(() => null); }))); // /mcp GET is an event stream: give up after 3 s
      const bad = await A.apiCached();
      ok(bad.length === 0, "no cache holds an API or other dynamic answer: " + JSON.stringify(bad));
      const keys = await A.evaluate(() => caches.keys());
      ok(keys.includes(newCache), `the precache is the new versioned cache (${keys.join(", ")})`);
    });

    await T("SWC-03", async ({ ok, open }) => {
      copyDir(OLDB, WEB); // the server still has the pre-fix build
      const C = await device(open);
      ok(await C.evaluate(() => caches.keys().then(k => k.includes("trellis-2.0.0-prefix0000"))), "device C runs the pre-fix service worker");
      // the snapshot exchange (GET /v1/data, what the old worker cached): delta sync (js/sync-delta.js) posts /v1/delta, which
      // no worker caches, so device meta deltaSnap makes each of these syncs a snapshot exchange
      const snap = () => C.evaluate(() => TrellisStorage.meta.set("deltaSnap", true));
      await C.add("C1"); await snap(); ok(await C.sync() === "ok", "C syncs (the old worker caches GET /v1/data)");
      // GET /v1/data straight from the page (what the snapshot pull asks; the old worker caches it and answers it from its
      // cache from then on). The sync's own result proves nothing either way: the snapshot exchange may PUT first and take
      // the merged answer of the PUT, and the first sync of a fresh device asks no GET at all.
      const restSeen = () => C.evaluate(tok => fetch("/v1/data", { headers: { Authorization: "Bearer " + tok } }).then(r => r.text()).then(t => t.includes("REST before update")), TOK);
      await restSeen(); // poisons the old worker's cache with the snapshot before the REST task
      await api("POST", "/v1/tasks", { title: "REST before update" });
      await snap(); await C.sync();
      const stale = !(await restSeen());
      const poisoned = (await C.apiCached()).some(x => /\/v1\/data/.test(x));
      ok(stale && poisoned, `before the update: GET /v1/data answers a stale snapshot (stale=${stale}) from a poisoned cache entry (${poisoned})`);
      copyDir(NEW, WEB); // the server is updated
      await C.reloadApp(); // the browser checks sw.js on navigation; the new worker installs, skips waiting and claims
      // Wait for the new worker to reach "activated": a worker gets there only once its activate handler (the old caches'
      // cleanup) has finished, so the caches are checked right after that event, however long the install takes on a
      // loaded machine. (This used to poll caches.keys() for 2 x 40 s; installing the old 190-file, 21 MB precache could
      // take longer than that under a full suite, and "the new cache exists" only meant the install had started.)
      const upgrade = await C.evaluate(newC => new Promise(done => {
        const t = setTimeout(() => done("timeout: no activated worker in 120 s"), 120000);
        const end = v => { clearTimeout(t); done(v); };
        (async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          const settled = w => new Promise(res => { const st = () => (w.state === "activated" || w.state === "redundant") && res(w.state); if (!st()) w.addEventListener("statechange", st); });
          for (let checks = 0; ;) {
            const w = reg.installing || reg.waiting || (reg.active && reg.active.state === "activating" ? reg.active : null);
            if (w) { if ((await settled(w)) === "redundant") return end("the new worker failed to install (redundant)"); continue; }
            if ((await caches.keys()).includes(newC) && reg.active && reg.active.state === "activated") return end("activated");
            if (++checks > 5) return end("no update found");
            // the navigation's own update check may not have started yet: ask for one (joins a running one), wait for it
            await new Promise(res => { reg.addEventListener("updatefound", res, { once: true }); reg.update().then(res, res); });
          }
        })().catch(e => end("error " + e.message));
      }), newCache);
      ok(upgrade === "activated", "the new worker activates after one reload: " + upgrade);
      ok(await C.evaluate(c => caches.keys().then(k => k.includes(c) && !k.includes("trellis-2.0.0-prefix0000")), newCache), "after one reload the new worker is active and the old cache is deleted");
      ok((await C.apiCached()).length === 0, "the poisoned /v1/data entry is gone");
      ok(await restSeen(), "GET /v1/data answers the server's current snapshot");
      await C.reloadApp();
      ok(await C.sync() === "ok" && await C.has("REST before update") && await C.has("C1"), "C syncs correctly again and keeps its own task");
      await api("POST", "/v1/tasks", { title: "REST after update" });
      await C.add("C2"); await C.sync(); await C.reloadApp();
      ok(await C.has("REST after update") && await C.has("C2") && await C.sync() === "ok" && await C.has("C2"), "later changes arrive; C's new task survives sync and reload");
    });

    await T("SWC-04", async ({ ok, open }) => {
      copyDir(NEW, WEB);
      const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
      const sub = { endpoint: `http://127.0.0.1:${port + 2}/push/pwa-1`, p256dh: ua.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") };
      const P = await device(open, { hash: "#settings/reminders", ctx: { permissions: ["notifications"] }, init: { arg: sub, fn: ({ endpoint, p256dh, auth }) => {
        const s = { endpoint, expirationTime: null, toJSON() { return { endpoint, expirationTime: null, keys: { p256dh, auth } }; }, unsubscribe: async () => { window.__hasSub = false; return true; }, options: {} };
        if (window.PushManager) { PushManager.prototype.subscribe = async function (o) { window.__subOpts = { userVisibleOnly: o.userVisibleOnly, keyLen: o.applicationServerKey && o.applicationServerKey.byteLength }; window.__hasSub = true; return s; }; PushManager.prototype.getSubscription = async function () { return window.__hasSub ? s : null; }; }
      } } });
      ok(await P.evaluate(() => window.TRELLIS_PLATFORM) === "pwa", "the real PWA build (TRELLIS_PLATFORM = pwa)");
      await P.evaluate(() => go("settings/reminders")); await sleep(500);
      const text = await P.evaluate(() => { const t = document.body.innerText; const i = t.indexOf("Notifications with Trellis closed"); return i < 0 ? "" : t.slice(i, i + 400).replace(/\s+/g, " "); });
      ok(/Notifications with Trellis closed/.test(text), "Settings → Reminders shows Notifications with Trellis closed");
      ok(!/Nothing to set up here/.test(text) && await P.locator('[data-act="w10i-push-on"]').count() === 1, `"Turn on for this device" is offered, not the native-app note (section: "${text.slice(0, 200)}")`);
      await P.locator('[data-act="w10i-push-on"]').click();
      for (let i = 0; i < 30 && !/Done/.test(await P.evaluate(() => (document.querySelector('[data-w10i-msg="push"]') || {}).textContent || "")); i++) await sleep(200);
      const msg = await P.evaluate(() => (document.querySelector('[data-w10i-msg="push"]') || {}).textContent || "");
      ok(/Done/.test(msg), "turning it on succeeds: " + msg.trim());
      const opts = await P.evaluate(() => window.__subOpts);
      ok(opts && opts.userVisibleOnly === true && opts.keyLen === 65, "subscribed with userVisibleOnly and the server's 65-byte VAPID key");
      const view = await api("GET", "/v1/push");
      ok(view.subscriptions.some(s => s.endpointHost === `127.0.0.1:${port + 2}`), "the server lists this device");
      ok(await P.locator('button[data-act="w10i-push-off"]:not([data-v])').count() === 1, "Turn off on this device is offered");
      await P.locator('button[data-act="w10i-push-off"]:not([data-v])').click(); await sleep(800);
      ok(!(await api("GET", "/v1/push")).subscriptions.some(s => s.endpointHost === `127.0.0.1:${port + 2}`), "turning it off removes the device");
      ok(!P.errs.length, "no page errors: " + P.errs.join(" | "));
    });
  } finally {
    await browser.close(); srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (fails.length) { console.log(log.slice(-800)); console.log(`\n${fails.length} failed, ${n} checks passed:\n` + fails.join("\n")); process.exit(1); }
  console.log(`\nsw-cache: all ${n} checks passed${OLD ? " (OLD worker?!)" : ""}`);
}
main().catch(e => { console.error(e); process.exit(1); });
