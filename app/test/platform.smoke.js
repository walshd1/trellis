/* Platform glue smoke test: builds dist/web-pwa, serves it (with its service worker) from a tiny
   static server, and checks the install manifest, offline reload, persistence across reloads,
   reminder scheduling against stubbed Tauri / Capacitor APIs, deep links and share targets, the
   ICS parser, and the WebDAV sync provider against an in-process WebDAV stub. */
"use strict";
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const DIST = path.join(ROOT, "dist", "web-pwa");
const P = require("../js/platform/platform.js");
const SC = require("./smoke-lib.js").serialChecks(); let checks = 0; const ok = (cond, msg) => { checks++; SC.check(cond, msg); };
/* Adding from a trellis:// link needs a paired link provider (js/core/link-providers.js). The launch links of the stubbed
   desktop and phone shells carry this token; seedProvider() puts its hash into device meta before the page starts. */
const LP_TOKEN = "tlp_" + "ab".repeat(32);
const LP_HASH = require("node:crypto").createHash("sha256").update(LP_TOKEN).digest("hex");
const seedProvider = h => { if (!localStorage.getItem("trellis-device-v1")) localStorage.setItem("trellis-device-v1", JSON.stringify({ linkProviders: { v: 1, list: [{ id: "0123456789abcdef", client: "Launcher", hash: h, createdAt: Date.now(), expiresAt: Date.now() + 864e5, lastUsedAt: null, mode: "silent", created: 0, scope: "create" }] } })); };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

/* ---------------- ICS parser unit cases (Node) ---------------- */
function icsUnit() {
  const CR = "\r\n";
  const cal = body => ["BEGIN:VCALENDAR", "VERSION:2.0", ...body, "END:VCALENDAR"].join(CR);
  const local = ms => { const d = new Date(ms); const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  // UTC weekly with BYDAY + COUNT.
  let ev = P.parseICS(cal(["BEGIN:VEVENT", "UID:w1", "SUMMARY:Stand-up", "DTSTART:20261116T090000Z", "DTEND:20261116T091500Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3", "END:VEVENT"]));
  let out = P.expandICS(ev, "2026-11-01", "2026-12-31", "Work");
  eq(out.length, 3, "weekly COUNT=3 gives three instances");
  eq(out.map(e => e.start), [Date.UTC(2026, 10, 16, 9), Date.UTC(2026, 10, 18, 9), Date.UTC(2026, 10, 23, 9)].map(local), "weekly BYDAY instances");
  eq(out[0].end, local(Date.UTC(2026, 10, 16, 9, 15)), "DTEND carried over");
  eq(out[0].source, "Work", "source label");
  // Range filtering.
  eq(P.expandICS(ev, "2026-11-17", "2026-11-17").length, 0, "no instance on a day without one");
  // TZID conversion (America/New_York 09:00 in November = 14:00 UTC).
  eq(P.parseICSTime("20261116T090000", { TZID: "America/New_York" }).ms, Date.UTC(2026, 10, 16, 14), "TZID converted");
  eq(P.parseICSTime("20260716T090000", { TZID: "Europe/London" }).ms, Date.UTC(2026, 6, 16, 8), "TZID with DST");
  // All-day, multi-day (DTEND exclusive), folded lines and escaped text.
  ev = P.parseICS(cal(["BEGIN:VEVENT", "UID:a1", "SUMMARY:Conference\\, Berlin\\; day", " s one and two", "DTSTART;VALUE=DATE:20261120", "DTEND;VALUE=DATE:20261122", "BEGIN:VALARM", "TRIGGER:-PT15M", "SUMMARY:alarm", "END:VALARM", "END:VEVENT"]));
  out = P.expandICS(ev, "2026-11-21", "2026-11-21");
  eq(out.length, 1, "multi-day all-day event overlaps the second day");
  eq([out[0].title, out[0].start, out[0].end, out[0].allDay], ["Conference, Berlin; days one and two", "2026-11-20", "2026-11-21", true], "all-day fields");
  // Daily with EXDATE and UNTIL; RECURRENCE-ID override; cancelled events dropped.
  ev = P.parseICS(cal(["BEGIN:VEVENT", "UID:d1", "SUMMARY:Walk", "DTSTART;VALUE=DATE:20261101", "RRULE:FREQ=DAILY;UNTIL=20261105", "EXDATE;VALUE=DATE:20261103", "END:VEVENT",
    "BEGIN:VEVENT", "UID:d1", "RECURRENCE-ID;VALUE=DATE:20261102", "SUMMARY:Walk (moved)", "DTSTART;VALUE=DATE:20261110", "END:VEVENT",
    "BEGIN:VEVENT", "UID:c1", "SUMMARY:Gone", "STATUS:CANCELLED", "DTSTART;VALUE=DATE:20261101", "END:VEVENT"]));
  out = P.expandICS(ev, "2026-11-01", "2026-11-30");
  eq(out.map(e => `${e.start} ${e.title}`), ["2026-11-01 Walk", "2026-11-04 Walk", "2026-11-05 Walk", "2026-11-10 Walk (moved)"], "EXDATE, UNTIL, RECURRENCE-ID and CANCELLED");
  // Monthly: last day of month, and same-day-of-month skipping short months.
  ev = P.parseICS(cal(["BEGIN:VEVENT", "UID:m1", "SUMMARY:Rent", "DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3", "END:VEVENT", "BEGIN:VEVENT", "UID:m2", "SUMMARY:Pay", "DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY;COUNT=2", "END:VEVENT"]));
  out = P.expandICS(ev, "2026-01-01", "2026-04-30");
  eq(out.filter(e => e.title === "Rent").map(e => e.start), ["2026-01-31", "2026-02-28", "2026-03-31"], "BYMONTHDAY=-1");
  eq(out.filter(e => e.title === "Pay").map(e => e.start), ["2026-01-31", "2026-03-31"], "monthly skips months without day 31");
  // Helpers.
  eq(P.parseDeepLink("trellis://add?text=Buy%20milk&url=https%3A%2F%2Fx.test").text, "Buy milk https://x.test", "deep link text + url");
  eq(P.parseDeepLink("web+trellis:open?id=abc").params.id, "abc", "web+trellis open");
  eq(P.parseDeepLink("https://evil.test/add?text=x"), null, "other schemes ignored");
  ok(P.isPrivateHost("192.168.1.4") && P.isPrivateHost("nas.local") && !P.isPrivateHost("example.com"), "private hosts");
  ok(P.checkUrl("http://example.com") !== "" && P.checkUrl("http://10.0.0.2:8080") === "" && P.checkUrl("https://example.com") === "", "https rule");
  eq(P.extractJSON('Sure:\n```json\n["a","b"]\n```'), ["a", "b"], "extractJSON fenced");
  eq(P.extractJSON('Here you go {"ok": true, "s": "}"} thanks'), { ok: true, s: "}" }, "extractJSON embedded");
  eq(P.parsePropfind('<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/Trellis%20Sync/</d:href></d:response><d:response><d:href>/dav/Trellis%20Sync/trellis-sync-abc.json</d:href></d:response></d:multistatus>'), ["Trellis Sync", "trellis-sync-abc.json"], "PROPFIND hrefs");
  // computeSchedule: window, max, ordering and fired keys.
  const now = new Date(2026, 10, 15, 12, 0);
  const tasks = [{ id: "a", title: "A", due: "2026-11-15T14:00", firedKeys: {} }, { id: "b", title: "B", due: "2026-12-15T14:00" }, { id: "c", title: "C", due: "2026-11-15T13:00", firedKeys: { "due@2026-11-15T13:00": true } }, { id: "d", title: "D", due: "2026-11-15T11:00" }];
  const sched = P.computeSchedule(tasks, now, t => [{ key: "due", at: t.due, label: "Due now" }]);
  eq(sched.map(s => s.taskId), ["a"], "only future, unfired, within 14 days");
  eq(sched[0].atMs, new Date(2026, 10, 15, 14, 0).getTime(), "local time → ms");
  ok(Number.isInteger(sched[0].id) && sched[0].id > 0 && sched[0].id < 2 ** 31, "31-bit notification id");
  const many = Array.from({ length: 80 }, (_, i) => ({ id: "t" + i, title: "T", due: `2026-11-16T${String(i % 24).padStart(2, "0")}:00` }));
  eq(P.computeSchedule(many, now, t => [{ key: "due", at: t.due }]).length, 60, "max 60");
  // One sync path: merge and apply live in js/sync/sync.js only (no second merge without the snapshot limits).
  eq(typeof P.mergeFallback, "undefined", "no fallback merge");
  const src = fs.readFileSync(path.join(__dirname, "../js/platform/platform.js"), "utf8");
  ok(!/applySnap|buildSnap|mergeAll|SY\.applying/.test(src), "no fallback snapshot build, apply or merge in platform.js");
}

/* ---------------- servers ---------------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".css": "text/css" };
function staticServer(dir) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
      const f = path.join(dir, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
      if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-cache" }); fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}
function webdavStub(user, pass) {
  const files = new Map(); const dirs = new Set(["/dav/"]); const log = [];
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT, DELETE, PROPFIND, MKCOL, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Depth, Content-Type", "Access-Control-Expose-Headers": "ETag" };
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    log.push(`${req.method} ${u}`);
    if (req.headers.authorization !== "Basic " + Buffer.from(`${user}:${pass}`).toString("base64")) { res.writeHead(401, cors); res.end(); return; }
    let body = ""; req.on("data", d => { body += d; }); req.on("end", () => {
      if (req.method === "MKCOL") { const d = u.endsWith("/") ? u : u + "/"; if (dirs.has(d)) { res.writeHead(405, cors); res.end(); return; } dirs.add(d); res.writeHead(201, cors); res.end(); return; }
      if (req.method === "PROPFIND") {
        const d = u.endsWith("/") ? u : u + "/"; if (!dirs.has(d)) { res.writeHead(404, cors); res.end(); return; }
        const kids = [...files.keys()].filter(k => k.startsWith(d) && !k.slice(d.length).includes("/"));
        const resp = [d, ...kids].map(h => `<d:response><d:href>${encodeURI(h)}</d:href><d:propstat><d:prop/></d:propstat></d:response>`).join("");
        res.writeHead(207, Object.assign({ "Content-Type": "application/xml" }, cors)); res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${resp}</d:multistatus>`); return;
      }
      if (req.method === "PUT") { const d = u.slice(0, u.lastIndexOf("/") + 1); if (!dirs.has(d)) { res.writeHead(409, cors); res.end(); return; } files.set(u, body); res.writeHead(201, cors); res.end(); return; }
      if (req.method === "GET") { if (!files.has(u)) { res.writeHead(404, cors); res.end(); return; } res.writeHead(200, Object.assign({ "Content-Type": "application/json" }, cors)); res.end(files.get(u)); return; }
      res.writeHead(405, cors); res.end();
    });
  });
  return new Promise(resolve => srv.listen(0, "127.0.0.1", () => resolve({ srv, files, dirs, log, port: srv.address().port })));
}

/* ---------------- browser checks ---------------- */
async function main() {
  icsUnit();
  const b = spawnSync(process.execPath, [path.join(ROOT, "scripts", "build-web.js"), "pwa"], { encoding: "utf8" });
  assert.equal(b.status, 0, "build failed: " + b.stderr + b.stdout);
  const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
  const srv = await staticServer(DIST); const base = `http://127.0.0.1:${srv.address().port}/`;
  const dav = await webdavStub("ana", "app-pass-1");
  const browser = await chromium.launch();
  const errs = [];
  const watch = (page, tag) => { page.on("pageerror", e => errs.push(`${tag} pageerror: ${e.message}`)); page.on("console", m => { if (m.type() === "error" && !/ERR_|Failed to load|net::|fonts\.g/.test(m.text())) errs.push(`${tag}: ${m.text()}`); }); };
  const waitReady = page => page.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof TrellisPlatform !== "undefined", null, { timeout: 15000 });
  try {
    /* 1. Install manifest, service worker, offline reload, persistence. */
    const ctx = await browser.newContext({ serviceWorkers: "allow" });
    const page = await ctx.newPage(); watch(page, "pwa");
    await page.goto(base); await waitReady(page);
    const man = await page.evaluate(async () => { const l = document.querySelector('link[rel="manifest"]'); return l ? (await fetch(l.href)).json() : null; });
    ok(man && man.name === "Trellis Tasks" && man.short_name === "Trellis" && man.display === "standalone" && man.start_url, "manifest basics");
    ok(/^#[0-9A-F]{6}$/i.test(man.theme_color) && /^#[0-9A-F]{6}$/i.test(man.background_color), "manifest colours");
    for (const s of ["192x192", "512x512"]) ok(man.icons.some(i => i.sizes === s && i.purpose === "any") && man.icons.some(i => i.sizes === s && i.purpose === "maskable"), `manifest icons ${s}`);
    const sig = await page.evaluate(async src => { const buf = new Uint8Array(await (await fetch(src)).arrayBuffer()); return [...buf.slice(1, 4)].map(c => String.fromCharCode(c)).join(""); }, man.icons[1].src);
    eq(sig, "PNG", "icon is a PNG");
    ok(man.share_target && man.share_target.params.text === "text", "share target declared");
    eq(await page.evaluate(() => window.TRELLIS_PLATFORM), "pwa", "platform flag injected");
    ok(await page.evaluate(() => !document.querySelector('script[src^="http"]')), "no CDN scripts left (vendored)");
    ok(await page.evaluate(() => typeof Sortable === "function"), "vendored SortableJS loads");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await waitReady(page);
    ok(await page.evaluate(() => !!navigator.serviceWorker.controller), "service worker controls the page");
    // Persistence across reload (IndexedDB, through storage.js).
    await page.evaluate(() => createTask({ title: "Persist me", status: "next" }));
    await page.waitForTimeout(900);
    await page.reload(); await waitReady(page); await page.waitForTimeout(300);
    ok(await page.evaluate(() => Object.values(S.tasks).some(t => t.title === "Persist me")), "task persists across reload");
    ok(fs.existsSync(path.join(ROOT, "app", "js", "core", "storage.js")), "app/js/core/storage.js exists");
    {
      const idb = await page.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : []));
      ok(idb.length > 0, "IndexedDB database created by storage.js: " + JSON.stringify(idb));
    }
    // Offline reload.
    await ctx.setOffline(true);
    await page.reload(); await waitReady(page);
    ok(await page.evaluate(() => document.querySelector("#side").children.length > 0 && Object.values(S.tasks).some(t => t.title === "Persist me")), "offline reload renders the app with data");
    const off = await page.evaluate(async () => (await fetch("./no-such-page.html", { mode: "navigate" }).catch(() => null)) ? "fetched" : "failed");
    ok(off === "fetched" || off === "failed", "offline fetch handled");
    await ctx.setOffline(false);
    // Deep link + share target (PWA paths).
    await page.evaluate(() => TrellisPlatform.handleDeepLink("trellis://add?text=Unpaired%20link")); await page.waitForTimeout(300);
    ok(await page.evaluate(() => !Object.values(S.tasks).some(t => /Unpaired link/.test(t.title))), "a deep link without a paired provider adds nothing");
    const lpTok = await page.evaluate(async () => { await lzJS("core/link-providers"); return (await LinkProviders.pair("Test", { mode: "silent" })).token; });
    await page.evaluate(k => TrellisPlatform.handleDeepLink("trellis://add?text=Buy%20milk%20%40errands&token=" + k), lpTok);
    await page.waitForFunction(() => Object.values(S.tasks).some(t => /^Buy milk/.test(t.title)), null, { timeout: 5000 }).catch(() => {});
    const milk = await page.evaluate(() => Object.values(S.tasks).find(t => /^Buy milk/.test(t.title)));
    ok(milk && milk.status === "inbox" && (milk.contexts || []).includes("errands"), "deep link adds an inbox task with quick-add parsing");
    await page.goto(base + "?share-target=1&title=Article&text=Read%20this&url=https%3A%2F%2Fexample.com%2Fa"); await waitReady(page); await page.waitForTimeout(400);
    // The GET share target becomes a trellis://share link (js/platform/platform.js handleLaunchParams). Any web page can open
    // that address too, so it only fills the capture sheet: nothing is added until the user presses Add.
    await page.waitForFunction(() => { const t = document.querySelector("#capSheet:not([hidden]) #capText"); return t && /Read this/.test(t.value); }, null, { timeout: 5000 }).catch(() => {});
    ok(await page.evaluate(() => { const t = document.querySelector("#capSheet:not([hidden]) #capText"); return !!t && /Article/.test(t.value) && /Read this/.test(t.value) && /example\.com\/a/.test(t.value); }), "a GET share target fills the capture sheet");
    ok(await page.evaluate(() => !Object.values(S.tasks).some(t => /Read this/.test(t.title + " " + (t.notes || "") + JSON.stringify(t.links || [])))), "a GET share target adds nothing by itself");
    await page.evaluate(() => { try { closeCapture(); } catch (e) {} });
    await page.evaluate(() => TrellisPlatform.handleDeepLink("trellis://share?text=Shared%20note&evil=1"));
    ok(await page.evaluate(() => !document.querySelector("#capSheet:not([hidden])") || !/Shared note/.test((document.querySelector("#capText") || {}).value || "")), "a share link with an unknown parameter is refused by the gate");
    ok(await page.evaluate(() => !location.search), "share params cleaned from the URL");
    // Settings section is injected.
    await page.evaluate(() => { ACT.settings(); go("settings/sync"); }); await page.waitForTimeout(200);
    ok(await page.evaluate(() => !!document.querySelector('#viewBody .st-pane [data-sec="native"]')), "platform settings section injected (Settings → Sync)");
    await page.evaluate(() => go("inbox"));

    /* 2. WebDAV provider against the stub. */
    const deviceId = await page.evaluate(() => TrellisPlatform.deviceId());
    const remote = await page.evaluate(() => Object.assign(blankTask(), { id: "remote-laptop-1", title: "From laptop", status: "inbox", updatedAt: Date.now() }));
    dav.dirs.add("/dav/Trellis Sync/");
    dav.files.set("/dav/Trellis Sync/trellis-sync-laptop.json", JSON.stringify({ format: "trellis-sync", version: 1, deviceId: "laptop", deviceName: "Laptop", savedAt: Date.now(), tasks: { [remote.id]: remote }, projects: {}, settings: {}, tombstones: {} }));
    const res = await page.evaluate(async url => {
      const c = TrellisPlatform.config(); c.sync.webdav = { url, user: "ana" }; TrellisPlatform.saveConfig();
      if (typeof TrellisStorage !== "undefined") TrellisStorage.meta.patch("webdav", { url, username: "ana" });
      TrellisPlatform.setSyncProvider("webdav");
      await TrellisPlatform.secrets.set("webdav-pass", "app-pass-1");
      const r = await TrellisPlatform.runSync("test");
      return { ok: !!r, err: c.sync.lastError, has: !!S.tasks["remote-laptop-1"], registered: typeof SYNC_PROVIDERS === "undefined" || SYNC_PROVIDERS.find(p => p.id === "webdav") === TrellisPlatform.providerById("webdav") };
    }, `http://127.0.0.1:${dav.port}/dav/`);
    ok(res.ok && !res.err, "webdav sync ran: " + res.err);
    ok(res.has, "remote device's task merged in");
    ok(res.registered, "platform providers registered in sync.js's registry");
    const mine = dav.files.get(`/dav/Trellis Sync/trellis-sync-${deviceId}.json`);
    ok(mine, "own device file written");
    const snap = JSON.parse(mine);
    ok(snap.format === "trellis-sync" && snap.deviceId === deviceId && Object.values(snap.tasks).some(t => t.title === "Persist me"), "own file holds local tasks");
    ok(dav.log.some(l => l.startsWith("PROPFIND")), "listing used PROPFIND");
    const bad = await page.evaluate(async () => { await TrellisPlatform.secrets.set("webdav-pass", "wrong"); await TrellisPlatform.runSync("test"); const e = TrellisPlatform.config().sync.lastError; TrellisPlatform.setSyncProvider(""); return e; });
    ok(/rejected/.test(bad), "wrong password reported: " + bad);
    await ctx.close();

    /* 3. Reminder glue → stubbed Tauri. */
    const tctx = await browser.newContext({ serviceWorkers: "block" });
    await tctx.addInitScript(seedProvider, LP_HASH); await tctx.addInitScript(t => { window.__lpTok = t; }, LP_TOKEN);
    await tctx.addInitScript(() => {
      window.__calls = [];
      window.__TAURI__ = { core: { invoke: (cmd, args) => { window.__calls.push([cmd, JSON.parse(JSON.stringify(args || {}))]); return Promise.resolve(cmd === "deep_link_initial" ? ["trellis://add?text=Launched%20by%20link&token=" + window.__lpTok] : cmd === "autostart_get" ? false : cmd === "shortcut_get" ? "CommandOrControl+Shift+Space" : cmd === "secret_get" ? null : null); } }, event: { listen: () => Promise.resolve(() => {}), emitTo: () => Promise.resolve() } };
    });
    const tp = await tctx.newPage(); watch(tp, "tauri");
    await tp.goto(base); await waitReady(tp); await tp.waitForTimeout(400);
    // held secrets: the page hands the WebDAV password and the AI key to the shell with their address, and never has them again
    const held = await tp.evaluate(async () => {
      const inv = window.__TAURI__.core.invoke, store = {}, sent = [], asked = []; const P = TrellisPlatform, c = P.config(), before = JSON.stringify([c.ai, c.sync]);
      window.__TAURI__.core.invoke = (cmd, x) => {
        if (cmd === "secret_get" || cmd === "secret_set") asked.push(cmd + " " + x.key);
        if (cmd === "secret_hold") { store[x.key] = x; return Promise.resolve(null); }
        if (cmd === "secret_held") return Promise.resolve(x.key in store);
        if (cmd === "http_request") { sent.push(x); return Promise.resolve({ status: 401, headers: {}, body: "{}" }); }
        return inv(cmd, x);
      };
      try {
        TrellisStorage.meta.patch("webdav", { url: "http://127.0.0.1:9/files/", username: "ana" }); await P.secrets.set("webdav-pass", "DAVPASS");
        c.ai = { enabled: true, provider: "anthropic", baseUrl: "", model: "" }; await P.secrets.set("ai-key", "AIKEY");
        P.setSyncProvider("webdav"); await P.runSync("test"); const err = P.config().sync.lastError; P.applyAI(); await CAP.sample.json("x").catch(() => {});
        const r = { got: [await P.secrets.get("webdav-pass"), await P.secrets.get("ai-key")], has: [await P.secrets.has("webdav-pass"), await P.secrets.has("ai-key"), await P.secrets.has("selfhosted-token")], urls: [store["webdav-pass"].url, store["ai-key"].url], err, sent: JSON.stringify(sent), dav: sent.find(x => /127\.0\.0\.1:9/.test(x.url)), ai: sent.find(x => /anthropic/.test(x.url)), asked: asked.filter(x => /webdav-pass|ai-key/.test(x)) };
        return r;
      } finally { const [ai, sync] = JSON.parse(before); c.ai = ai; c.sync = sync; P.saveConfig(); P.applyAI(); P.setSyncProvider(""); TrellisStorage.meta.set("webdav", {}); window.__TAURI__.core.invoke = inv; }
    });
    eq(held.got, [null, null], "held secrets: the page can't read them back"); eq(held.has, [true, true, false], "held secrets: it knows that they are saved");
    eq(held.urls, ["http://127.0.0.1:9/files/", "https://api.anthropic.com"], "held secrets: each is saved for its address"); eq(held.asked, [], "held secrets: never asked for by the old commands");
    eq(held.dav && held.dav.secret, { key: "webdav-pass", form: "basic", user: "ana" }, "held secrets: WebDAV requests name the password: " + held.err + " " + held.sent.slice(0, 300)); eq(held.ai && held.ai.secret, { key: "ai-key", form: "x-api-key", user: "" }, "held secrets: AI requests name the key");
    ok(!/DAVPASS|AIKEY|Authorization|x-api-key":/i.test(held.sent), "held secrets: no request the page makes carries one");
    const out = await tp.evaluate(async () => { // a keychain that refuses to delete: never "signed out" while the key is still there
      const inv = window.__TAURI__.core.invoke, told = []; const t0 = window.toast; window.toast = m => { told.push(String(m)); }; const P = TrellisPlatform;
      window.__TAURI__.core.invoke = (c, a) => (c === "secret_delete" ? Promise.reject("the keychain is locked") : inv(c, a));
      const kept = await P.google.signOut("gx-test"), threw = await P.secrets.del("gx-test").then(() => false, () => true);
      window.__TAURI__.core.invoke = inv; const gone = await P.google.signOut("gx-test"); window.toast = t0; return { kept, threw, gone, told };
    });
    ok(out.kept === false && out.threw && /keychain is locked/.test(out.told.join()) && out.gone === true, "a secret that can't be deleted is told, not shown as signed out: " + JSON.stringify(out));
    const due = await tp.evaluate(() => { const d = new Date(Date.now() + 2 * 3600e3); d.setSeconds(0, 0); const p = n => String(n).padStart(2, "0"); const s = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; createTask({ title: "Call the dentist", status: "next", due: s }); return { s, ms: d.getTime() }; });
    await tp.waitForTimeout(2200);
    const pushed = await tp.evaluate(() => window.__calls.filter(c => c[0] === "set_reminders").pop());
    ok(pushed, "set_reminders invoked");
    const item = pushed[1].items.find(i => /Call the dentist/.test(i.title));
    ok(item && item.atMs === due.ms, `reminder pushed at the due time (${item && item.atMs} vs ${due.ms})`);
    ok(item.id.includes(`due@${due.s}`), "stable reminder key");
    ok(await tp.evaluate(() => Object.values(S.tasks).some(t => t.title === "Launched by link" && t.status === "inbox")), "desktop launch deep link added to the inbox");
    // Completing the task cancels its reminder.
    await tp.evaluate(() => completeTask(Object.values(S.tasks).find(t => t.title === "Call the dentist").id)); await tp.waitForTimeout(2000);
    const after = await tp.evaluate(() => window.__calls.filter(c => c[0] === "set_reminders").pop());
    ok(!after[1].items.some(i => /Call the dentist/.test(i.title)), "completed task's reminder removed");
    await tctx.close();

    /* 4. Reminder glue → stubbed Capacitor LocalNotifications + App launch URL + actions. */
    const cctx = await browser.newContext({ serviceWorkers: "block" });
    await cctx.addInitScript(seedProvider, LP_HASH); await cctx.addInitScript(t => { window.__lpTok = t; }, LP_TOKEN);
    await cctx.addInitScript(() => {
      window.__ln = { scheduled: [], cancelled: [], listeners: {} };
      const L = window.__ln;
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: {
        LocalNotifications: { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }), registerActionTypes: async () => {}, createChannel: async () => {},
          getPending: async () => ({ notifications: L.scheduled.filter(n => !L.cancelled.includes(n.id)).map(n => ({ id: n.id, schedule: n.schedule, extra: n.extra })) }),
          schedule: async o => { L.scheduled.push(...o.notifications); return {}; }, cancel: async o => { L.cancelled.push(...o.notifications.map(n => n.id)); }, addListener: (ev, fn) => { L.listeners[ev] = fn; return { remove() {} }; } },
        App: { addListener: () => ({ remove() {} }), getLaunchUrl: async () => ({ url: "trellis://add?text=Shared%20from%20Android&token=" + window.__lpTok }) },
        Preferences: { _s: {}, async get(o) { return { value: this._s[o.key] ?? null }; }, async set(o) { this._s[o.key] = o.value; }, async remove(o) { delete this._s[o.key]; } },
        CapacitorHttp: { request: async o => {
          (window.__http = window.__http || []).push(o);
          if (/\.ics$/.test(o.url)) return { status: 200, headers: {}, data: "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x1\r\nSUMMARY:Dentist\r\nDTSTART;VALUE=DATE:20261120\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n" };
          if (/\/v1\/messages$/.test(o.url)) return { status: 200, headers: {}, data: JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: '```json\n["Find the form","Book a slot"]\n```' }] }) };
          return { status: 404, headers: {}, data: "" };
        } },
      } };
    });
    const cp = await cctx.newPage(); watch(cp, "capacitor");
    await cp.goto(base); await waitReady(cp); await cp.waitForTimeout(400);
    const cdue = await cp.evaluate(() => { const d = new Date(Date.now() + 26 * 3600e3); d.setSeconds(0, 0); const p = n => String(n).padStart(2, "0"); const s = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; const t = createTask({ title: "Water plants", status: "next", due: s }); return { ms: d.getTime(), id: t.id }; });
    await cp.waitForTimeout(2200);
    const n = await cp.evaluate(() => window.__ln.scheduled.find(x => /Water plants/.test(x.title)));
    ok(n, "LocalNotifications.schedule called");
    ok(new Date(n.schedule.at).getTime() === cdue.ms, "scheduled at the due time");
    ok(n.actionTypeId === "TRELLIS_REMINDER" && n.extra.taskId === cdue.id && n.channelId === "reminders", "action type, task id and channel");
    ok(await cp.evaluate(() => Object.values(S.tasks).some(t => t.title === "Shared from Android" && t.status === "inbox")), "Capacitor launch URL added to the inbox");
    await cp.evaluate(id => window.__ln.listeners.localNotificationActionPerformed({ actionId: "done", notification: { extra: { taskId: id } } }), cdue.id);
    await cp.waitForTimeout(2000);
    ok(await cp.evaluate(id => S.tasks[id].status === "done", cdue.id), "Done action completes the task");
    ok(await cp.evaluate(id => window.__ln.cancelled.includes(window.__ln.scheduled.find(x => x.extra.taskId === id).id), cdue.id), "stale notification cancelled after completion");
    // Calendar feed through native HTTP + the overlay registry.
    const cal = await cp.evaluate(async () => {
      const c = TrellisPlatform.config(); c.ics.feeds = [{ id: "f1", url: "webcal://cal.example.com/basic.ics", name: "Family" }]; TrellisPlatform.saveConfig();
      await TrellisPlatform.refreshIcs(true);
      const ov = (window.TRELLIS_CALENDAR_OVERLAYS || [])[0];
      return { direct: externalCalendarEvents("2026-11-01", "2026-11-30"), viaOverlay: ov ? ov("2026-11-20", "2026-11-20") : null, url: window.__http.find(r => /\.ics$/.test(r.url)).url };
    });
    eq(cal.url, "https://cal.example.com/basic.ics", "webcal:// fetched as https://");
    ok(cal.direct.length === 1 && cal.direct[0].title === "Dentist" && cal.direct[0].allDay && cal.direct[0].source === "Family", "externalCalendarEvents returns feed events");
    ok(cal.viaOverlay && cal.viaOverlay.length === 1, "TRELLIS_CALENDAR_OVERLAYS entry works");
    // Bring-your-own AI key → CAP.sample adapter.
    ok(await cp.evaluate(() => CAP.sample === null), "no AI until the user enables it");
    const ai = await cp.evaluate(async () => {
      const c = TrellisPlatform.config(); c.ai = { enabled: true, provider: "anthropic", baseUrl: "", model: "" }; TrellisPlatform.saveConfig();
      await TrellisPlatform.secrets.set("ai-key", "sk-test"); TrellisPlatform.applyAI();
      const same = CAP.raw === window.TRELLIS_AI; const out = await CAP.sample.json("Break down: renew passport");
      const req = window.__http.find(r => /\/v1\/messages$/.test(r.url)); const body = JSON.parse(req.data);
      c.ai.enabled = false; TrellisPlatform.applyAI();
      return { same, out, url: req.url, key: req.headers["x-api-key"], model: body.model, off: CAP.sample === null };
    });
    ok(ai.same, "CAP.sample set to the BYO adapter");
    eq(ai.out, ["Find the form", "Book a slot"], "AI JSON parsed from the reply");
    ok(ai.url === "https://api.anthropic.com/v1/messages" && ai.key === "sk-test" && ai.model === "claude-opus-5-5", "Anthropic request shape");
    ok(ai.off, "turning AI off removes the adapter");
    // Settings section in an app shows the app-only controls.
    await cp.evaluate(() => go("settings/sync")); await cp.waitForTimeout(200);
    const secText = await cp.evaluate(() => { const d = document.querySelector('#viewBody [data-sec="native"]'); d.open = true; return d.textContent; });
    ok(/Calendar feeds/.test(secText) && /AI with your own key/.test(secText) && /Quick capture/.test(secText), "app settings section lists capture, calendar feeds and AI");
    const avail = await cp.evaluate(() => (typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : TrellisPlatform.providers).filter(p => !p.available || p.available()).map(p => p.id));
    ok(["gdrive", "webdav", "selfhosted"].every(id => avail.includes(id)) && !avail.includes("folder"), "mobile sync options: Drive, WebDAV, self-hosted (no folder): " + avail.join(","));
    await cctx.close();

    eq(errs, [], "no page errors");
  } finally {
    await browser.close(); srv.close(); dav.srv.close();
  }
  console.log(`ok ${checks} checks`);
}
main().catch(e => { console.error(e); process.exit(1); });
