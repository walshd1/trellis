/* Service worker vs the Trellis Sync server's API (test ids SWC-xx).
   Builds the PWA (scripts/build-web.js) into a temp folder and serves it from a real sync server child process at "/"
   (server/src/webapp.js, the one-address setup), so the app and /v1/* share one origin and the service worker sees
   every API request.
   SWC-01  two devices (browser contexts, service workers on) create tasks on both sides over several syncs and reloads:
           nothing disappears, every change arrives, REST changes arrive, the push-device list is fresh.
   SWC-02  no cache holds an API answer (/v1/*), only the app's static files (the content-hashed bundles under b/ too).
   SWC-03  upgrade: a device running the pre-fix service worker (cache-first for every same-origin GET) has a poisoned
           /v1/data entry and gets stale snapshots; after the server is updated to the new build, one reload brings the
           new worker in, the poisoned cache is gone and sync is correct again; an old cache written anew after the
           cleanup (the replaced worker finishing a write) is deleted on the next page load; unchanged lazily loaded files
           (a bundle keeps its content-hashed name while its bytes are the same) move over into the runtime cache.
   SWC-05  precache trimming (rev 3): a first visit precaches the app shell only (the start-up bundles, not the files
           they hold); offline right after it the task app
           starts and works, in the browser's language (warmed at install); a lazily loaded file fetched once online is
           there offline, one never fetched is not (it was not precached).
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
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)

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
try { importScripts("./js/platform/web-push.js"); if (typeof W10I !== "undefined") W10I.swInstall(self); } catch (e) { }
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
const listFiles = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? listFiles(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join("/")]);
function oldify(dir, cacheName) {
  // the pre-fix worker precached every file of its build
  const shell = ["./", ...listFiles(dir).filter(f => f !== "sw.js" && f !== ".nojekyll").map(f => "./" + f)];
  fs.writeFileSync(path.join(dir, "sw.js"), OLD_SW(cacheName, shell));
  // the pre-fix push gating: any TRELLIS_PLATFORM counted as "the Trellis apps"
  const f = path.join(dir, "js", "platform", "web-push-settings.js"); const src = fs.readFileSync(f, "utf8");
  fs.writeFileSync(f, src.replace(/const apps = \(\) => \{[\s\S]*?\n  \};/, "const apps = () => !!window.TRELLIS_PLATFORM;"));
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-swc-"));
  const NEW = path.join(tmp, "new"), OLDB = path.join(tmp, "old"), WEB = path.join(tmp, "web"), DATA = path.join(tmp, "data");
  await require(path.join(ROOT, "scripts", "build-web.js")).build("pwa", { out: NEW, quiet: true });
  copyDir(NEW, OLDB); oldify(OLDB, "trellis-2.0.0-prefix0000");
  if (OLD) oldify(NEW, "trellis-2.0.0-prefix1111");
  const newSw = fs.readFileSync(path.join(NEW, "sw.js"), "utf8");
  const newCache = newSw.match(/const CACHE = "([^"]+)"/)[1];
  const runtimeCache = (newSw.match(/const RUNTIME = "([^"]+)"/) || [])[1];
  const lazyHash = JSON.parse((newSw.match(/const LAZY = (\{.*\});/) || [0, "{}"])[1]);
  // the build bundles its scripts (scripts/bundle.js): the file that holds app file f is its bundle (b/<name>.<hash>.js)
  const bman = JSON.parse(fs.readFileSync(path.join(NEW, "b", "manifest.json"), "utf8"));
  const holder = f => bman.map[f] || (Object.entries(bman.bundles).find(([, v]) => v.files.includes(f)) || [f])[0];
  copyDir(NEW, WEB);
  // A port the system hands out (listen on 0), not a random one in 47000-49000: that range is inside Linux's ephemeral
  // ports, so under load it was sometimes taken (EADDRINUSE: the server exited and every page load was refused). Wait for
  // /health (the old loop asked /healthz, a 404, and always went on after 10 s) or the server's exit; on an exit (the port
  // taken in between) start again on another port.
  const freePort = () => new Promise((res, rej) => { const s = require("node:net").createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
  let port, base, srv, log = "";
  for (let attempt = 1; ; attempt++) {
    port = await freePort(); base = `http://127.0.0.1:${port}`; log = "";
    srv = spawn(process.execPath, ["src/server.js"], { cwd: path.join(ROOT, "server"), stdio: ["ignore", "pipe", "pipe"],
      env: Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOK, TRELLIS_SYNC_DATA_DIR: DATA, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_WEB_DIR: WEB, TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_RATE_MAX: "100000" }) }); // every device installs ~110 files from one IP
    srv.stdout.on("data", d => { log += d; }); srv.stderr.on("data", d => { log += d; });
    let gone = false; const exited = new Promise(r => srv.once("exit", () => { gone = true; r("exit"); }));
    const up = (async () => { for (let i = 0; i < 600 && !gone; i++) { try { if ((await fetch(base + "/health")).ok) return "up"; } catch (e) { /* starting */ } await sleep(100); } return "slow"; })();
    const st = await Promise.race([up, exited]);
    if (st === "up") break;
    srv.kill(); if (st === "slow" || attempt >= 3) throw new Error(`sync server did not start (${st}): ` + log.slice(-400));
  }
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
    // the worker installed and this page controlled (clients.claim in activate), not a fixed 15 s + 300 ms: installing the
    // pre-fix worker's whole-build precache can take longer than that on a loaded machine
    await p.evaluate(() => new Promise(res => { const t = setTimeout(res, 120000); const done = () => { clearTimeout(t); res(); }; navigator.serviceWorker.ready.then(() => { if (navigator.serviceWorker.controller) done(); else navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }); }); })); dbg("sw ready " + await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ ctl: !!navigator.serviceWorker.controller, reg: !!r, inst: !!(r && r.installing), wait: !!(r && r.waiting), act: r && r.active && r.active.state, rs: document.readyState }); }));
    if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) { await p.reload({ waitUntil: "domcontentloaded" }); await ready(p); }
    await p.evaluate(([u, tok]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: tok }); TrellisStorage.meta.set("sync", Object.assign({}, TrellisStorage.meta.get("sync", {}) || {}, { provider: "selfhosted-web" })); }, [base, TOK]);
    p.sync = () => p.evaluate(() => syncNow("selfhosted-web").then(() => "ok", e => "ERR " + (e && (e.message || e.code))));
    p.add = title => p.evaluate(t => createTask({ title: t, status: "next" }).id, title);
    p.has = title => p.evaluate(t => !!Object.values(S.tasks).find(x => x.title === t && !x.deletedAt), title);
    // The PWA build stores in IndexedDB, whose writes are queued (TrellisStorage flush() is the queue's promise): a reload
    // right after a change could cut off a write still in flight and the next load missed the task now and then under load
    // (SWC-03 "C's new task survives sync and reload", SWC-05 "offline: a new task is kept across a reload"). Wait for the
    // queue first; what the checks prove (the change is stored and survives the reload) is unchanged.
    p.reloadApp = async () => { await p.evaluate(() => TrellisStorage.current && TrellisStorage.current.flush ? TrellisStorage.current.flush() : null); await p.reload({ waitUntil: "domcontentloaded" }); await ready(p); };
    p.apiCached = () => p.evaluate(async () => { const out = []; for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) { const u = new URL(r.url); if (u.origin === location.origin && !/^\/(js|lib|b|css|vendor|assets|locales)\/|^\/(index\.html|offline\.html|manifest\.webmanifest)?$/.test(u.pathname)) out.push(k + " " + u.pathname); } } return out; });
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
      // The pre-fix worker answers every same-origin GET itself, the live-push event stream too (GET /v1/events,
      // js/sync/live-push.js; it even tries to cache that endless answer). While such a stream runs through it, from this page
      // or from the one a reload replaced, the browser keeps the new worker "waiting" however long the test waits: Chromium
      // activates a successor only once the old worker has no fetch in flight. Whether the stream was open when the new worker
      // finished installing was a race lost under load. A real old device runs its old app code from that precache, so nothing
      // in today's app can change this; the new worker never answers authorised requests (no stream runs through it), so later
      // updates are not affected. Device C keeps the stream closed (sync is driven by hand below), like a page without live push.
      const noStream = () => { const f = window.fetch; window.fetch = function (u) { if (/\/v1\/events\b/.test(String((u && u.url) || u))) return Promise.reject(new TypeError("SWC-03: no event stream through the pre-fix worker")); return f.apply(this, arguments); }; };
      const C = await device(open, { init: { fn: noStream } });
      ok(await C.evaluate(() => caches.keys().then(k => k.includes("trellis-2.0.0-prefix0000"))), "device C runs the pre-fix service worker");
      // the snapshot exchange (GET /v1/data, what the old worker cached): delta sync (js/sync/sync-delta.js) posts /v1/delta, which
      // no worker caches, so device meta deltaSnap makes each of these syncs a snapshot exchange
      const snap = () => C.evaluate(() => TrellisStorage.meta.set("deltaSnap", true));
      await C.add("C1"); await snap(); ok(await C.sync() === "ok", "C syncs (the old worker caches GET /v1/data)");
      // GET /v1/data straight from the page (what the snapshot pull asks; the old worker caches it and answers it from its
      // cache from then on). The sync's own result proves nothing either way: the snapshot exchange may PUT first and take
      // the merged answer of the PUT, and the first sync of a fresh device asks no GET at all.
      // A stale answer the old worker replays from its cache fails today's signature check (docs/SECURITY-MODEL.md 5h: it
      // answers an earlier request's nonce), so the page refuses it (stale_answer, like a lost connection): refused counts as not seen.
      const restSeen = () => C.evaluate(tok => fetch("/v1/data", { headers: { Authorization: "Bearer " + tok } }).then(r => r.text()).then(t => t.includes("REST before update"), e => { if (e && e.code === "stale_answer") return false; throw e; }), TOK);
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
      if (!OLD) {
        const rt = await C.evaluate(rc => caches.open(rc).then(c => c.keys()).then(ks => ks.map(r => new URL(r.url).pathname)), runtimeCache);
        // bundles are named by their content, so an unchanged one keeps its name and its bytes: it moves over (adopt()), and a
        // changed one is a new name the old cache never held
        const rep = "/" + holder("js/taskwarrior/reports-ui.js");
        ok(rt.includes(rep) && !rt.some(x => /^\/locales\//.test(x)), `unchanged lazily loaded files move over from the old precache (${rep}; other languages do not): ` + rt.length + " files");
      }
      // the replaced worker can finish a cache write after the cleanup, which creates its cache anew; the new worker deletes
      // such a cache again 2 s after it activates (sw.js sweepStale)
      let left = await C.apiCached(); for (let i = 0; i < 50 && left.length; i++) { await C.waitForTimeout(200); left = await C.apiCached(); }
      ok(left.length === 0, "the poisoned /v1/data entry is gone: " + JSON.stringify(left));
      ok(await restSeen(), "GET /v1/data answers the server's current snapshot");
      // a cache of the old build created anew after the cleanup (the replaced worker finishing a write) is deleted on the next page load
      await C.evaluate(() => caches.open("trellis-2.0.0-prefix0000").then(c => c.put("/v1/data", new Response("stale"))));
      await C.reloadApp();
      let back = true; for (let i = 0; i < 25 && back; i++) { back = await C.evaluate(() => caches.keys().then(k => k.includes("trellis-2.0.0-prefix0000"))); if (back) await C.waitForTimeout(200); }
      ok(!back && (await C.apiCached()).length === 0, "an old build's cache that came back after the cleanup is gone after the next page load");
      await C.reloadApp();
      ok(await C.sync() === "ok" && await C.has("REST before update") && await C.has("C1"), "C syncs correctly again and keeps its own task");
      await api("POST", "/v1/tasks", { title: "REST after update" });
      await C.add("C2"); await C.sync(); await C.reloadApp();
      ok(await C.has("REST after update") && await C.has("C2") && await C.sync() === "ok" && await C.has("C2"), "later changes arrive; C's new task survives sync and reload");
    });

    await T("SWC-05", async ({ ok, open }) => {
      if (OLD) return;
      copyDir(NEW, WEB);
      const D = await device(open, { ctx: { locale: "de-DE" } }); const ctx = D.context();
      const pre = await D.evaluate(c => caches.open(c).then(x => x.keys()).then(ks => ks.map(r => new URL(r.url).pathname)), newCache);
      const core = "/" + holder("js/core/core.js"); // a start-up bundle
      ok(pre.includes(core) && pre.includes("/index.html") && pre.includes("/vendor/Sortable.min.js"), `the precache holds the app shell (${core}, ${pre.length} entries)`);
      ok(!pre.some(x => bman.covered.includes(x.slice(1))), "the files a bundle holds are not precached on their own");
      ok(!pre.some(x => /^\/locales\/|\/js\/(live|live-edit|tw-reports-ui|objects-graph)\.js$/.test(x)), "no lazily loaded module or language is precached: " + pre.filter(x => /^\/locales\//.test(x)).join(" "));
      const swLangs = await D.evaluate(rc => caches.open(rc).then(c => c.match("/locales/de.json")).then(r => r && r.headers.get("x-trellis-hash")), runtimeCache);
      ok(swLangs === lazyHash["locales/de.json"], "install warmed the browser's language (de) in the runtime cache, tagged with this build's hash: " + swLangs);
      const rel = holder("js/taskwarrior/reports-ui.js"), never = holder("js/objects/objects-graph.js"); // what the page loads for them
      const lazyText = await D.evaluate(u => fetch(u).then(r => r.ok ? r.text() : "HTTP " + r.status), rel);
      ok(lazyText.length > 1000, "a lazily loaded module is fetched once online (" + rel + ")");
      const tag = await D.evaluate(([rc, u]) => caches.open(rc).then(c => c.match("/" + u)).then(r => r && r.headers.get("x-trellis-hash")), [runtimeCache, rel]);
      ok(tag && tag === lazyHash[rel], "it is now in the runtime cache with this build's hash");
      await ctx.setOffline(true);
      try {
        ok(await D.evaluate(u => fetch(u).then(r => r.text(), e => "ERR " + e.message), rel) === lazyText, "offline: the module fetched once is served from the cache");
        ok(await D.evaluate(u => fetch(u).then(r => "HTTP " + r.status, () => "failed"), never) !== "HTTP 200", "offline: a module never fetched is not there (it was not precached): " + never);
        D.errs.length = 0;
        await D.reload({ waitUntil: "domcontentloaded" }); await ready(D);
        ok(await D.evaluate(() => !!navigator.serviceWorker.controller && navigator.onLine === false), "offline reload: the app starts from the precache");
        await D.add("offline task"); await D.reloadApp();
        ok(await D.has("offline task"), "offline: a new task is kept across a reload");
        for (let i = 0; i < 25 && await D.evaluate(() => I18n.lang) !== "de"; i++) await sleep(200);
        ok(await D.evaluate(() => I18n.lang === "de" && I18n.t("nav.inbox") !== "Inbox"), "offline: the interface is in German (" + await D.evaluate(() => I18n.lang + " / " + I18n.t("nav.inbox")) + ")");
        ok(!D.errs.length, "no page errors offline: " + D.errs.join(" | "));
      } finally { await ctx.setOffline(false); }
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
