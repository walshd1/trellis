#!/usr/bin/env node
/* Upgrade fixtures (package k-data): saved data written by OLDER versions of Trellis, through their own code, for
 * test/k-upgrade.smoke.js. Not part of the test run; run it again only to rebuild the fixtures.
 *
 * For each point in history (POINTS) it extracts that commit's app/ (and server/) with `git archive` into a temporary
 * folder, runs it in headless Chromium (served by that commit's own sync server where there is one, else by a small static
 * server), and lets the old app make a representative library with its own functions (populate(): projects and a
 * subproject, areas, sections, tasks in every status, a completed weekly repeat, attachments metadata with a cover, links,
 * checklist, comments, reminders, relations, trash, a document page where the version has pages, settings). Where the
 * version has a sync server, the old app sets up "Trellis Sync Server (direct)" with its own code, turns end-to-end
 * encryption on where asked, and syncs; Node then uploads an attachment file and makes a capture token on that old server.
 * Saved: <id>/client.json = {point, localStorage (every key), indexedDB (every database: version, stores, records; the
 * vault's AES key is made extractable at generation time so it can be stored as a JWK and imported again), sync}, and
 * <id>/server-data/ = the old server's data directory after the sync (the namespace folder is sha256 of the token), and
 * for the round-10 point <id>/cli-config/ = the old `trellis` client's config folder after login, an encrypted add with
 * --store-key and a list (config.json holds the token and the derived key: fixture values only).
 * The first server commit (8c5db0bf, no app sync yet) gets the first app's library uploaded by Node (s0-8c5db0bf).
 * v1/client.json (hand-built: the Trellis 1 format the first commit's own test seeds, migrated by Engine.migrateAll) is
 * written here too.
 * Run (from the repository root, Playwright installed): NODE_PATH=/opt/node22/lib/node_modules node app/test/fixtures/upgrade/generate.js
 */
"use strict";
const { chromium } = require("playwright");
const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const net = require("net");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "../../../..");
const OUT = __dirname;
const VENDOR = path.join(ROOT, "app", "vendor");
const TOKEN = "upgrade-fixture-library-token-0123456789";
const PASS = "upgrade fixture passphrase 2026";
const POINTS = [
  { id: "p1-da257f08", commit: "da257f08", label: "first commit (Trellis 2.0, 2026-11-15)", server: false },
  { id: "p2-736c8834", commit: "736c8834", label: "round 6 (2026-11-17: pages in settings.pages, plain sync)", server: true, enc: false },
  { id: "p3-a1d46dca", commit: "a1d46dca", label: "mid-history (2026-11-22: pages collection, op log, encrypted sync)", server: true, enc: true },
  { id: "p4-19884b22", commit: "19884b22", label: "round 10 (2026-12-01: restructured folders, vault, encrypted sync, command line)", server: true, enc: true, cli: true },
];
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Copy a folder (files and subfolders) skipping *.tmp files. */
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else if (e.isFile() && !e.name.endsWith(".tmp")) fs.copyFileSync(a, b);
  }
}
/** Extract commit's app/ and server/ into a fresh temporary folder → its path. */
function extract(commit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-upg-" + commit + "-"));
  const tar = execFileSync("git", ["-C", ROOT, "archive", "--format=tar", commit, "app", ...(hasServer(commit) ? ["server"] : [])], { maxBuffer: 1 << 30 });
  execFileSync("tar", ["-x", "-C", dir], { input: tar, maxBuffer: 1 << 30 });
  if (fs.existsSync(VENDOR)) copyDir(VENDOR, path.join(dir, "app", "vendor")); // the pinned web libraries (never committed)
  return dir;
}
function hasServer(commit) { try { execFileSync("git", ["-C", ROOT, "cat-file", "-e", commit + ":server/src/server.js"], { stdio: "ignore" }); return true; } catch (e) { return false; } }
/** Start the sync server in srcDir (an old commit's server/) on a free port with dataDir; webDir: the app it serves. */
async function startServer(serverDir, dataDir, webDir) {
  const port = await freePort();
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  if (webDir) env.TRELLIS_SYNC_WEB_DIR = webDir;
  const ch = spawn(process.execPath, [path.join(serverDir, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { if (await fetch(base + "/v1/health").then(r => r.ok, () => false)) return { base, stop: () => new Promise(r => { ch.once("exit", r); ch.kill(); }) }; await sleep(100); }
  ch.kill(); throw new Error("old server did not start: " + log);
}
/** A static file server for dir (the first commit has no sync server to serve its page). */
async function staticServer(dir) {
  const port = await freePort();
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  const srv = http.createServer((req, res) => {
    const p = path.join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": types[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(res);
  });
  await new Promise(r => srv.listen(port, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${port}`, stop: () => new Promise(r => srv.close(r)) };
}

/* ---------- in the old page ---------- */
/** Make the vault's AES key (and any other generated AES key) extractable, so the fixture can carry it as a JWK. */
const INIT = () => {
  const s = crypto.subtle; const g = s.generateKey.bind(s);
  s.generateKey = (alg, extractable, usages) => g(alg, alg && /AES/.test(alg.name) ? true : extractable, usages);
};
/** The library the old app makes with its own functions (each step guarded: a version without a feature skips it). */
async function populate(label) {
  const done = [], skipped = [];
  const step = (name, f) => { try { const r = f(); done.push(name); return r; } catch (e) { skipped.push(name + ": " + (e && e.message || e)); return null; } };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  step("settings", () => {
    const st = S.settings;
    st.theme = "dark"; st.weekStart = 1; st.dailyGoal = 7; st.trashDays = 30;
    st.contexts = Array.from(new Set([].concat(st.contexts || [], ["@garage"])));
    st.areas = [].concat(st.areas || [], [{ id: "areaUpg", name: "Upgrade area", color: "#2C6A55" }]);
    st.tagColors = Object.assign({}, st.tagColors || {}, { upgrade: "#A8901A" });
    st.upgradeMarker = label;
    saveSettings();
  });
  const p = step("project", () => createProject({ name: "Upgrade project", notes: "Project notes from " + label, areaId: "areaUpg", sections: [{ id: "secA", name: "Phase A" }], due: "2027-01-15" }));
  step("subproject", () => createProject({ name: "Upgrade subproject", parentId: p.id }));
  const t1 = step("task", () => createTask({ title: "Upgrade: plain next action", status: "next", projectId: p.id, sectionId: "secA", notes: "Line one\nLine **two** with [a link](https://example.com)", contexts: ["@garage"], tags: ["upgrade"], priority: 3, due: "2026-12-20T17:00", start: "2026-12-10", estimate: 45, energy: "high", location: "Office" }));
  const t2 = step("recurring", () => createTask({ title: "Upgrade: weekly review", status: "next", due: "2026-12-07", recurrence: { freq: "week", interval: 1, byDay: [1], strategy: "strict", ends: { type: "never" } } }));
  step("complete recurring", () => completeTask(t2.id));
  step("attachments", () => createTask({ title: "Upgrade: with attachments", status: "next", attachments: [{ id: "attUpg1", name: "plan.pdf", size: 12345, type: "application/pdf" }, { id: "attUpg2", name: "photo.png", size: 2048, type: "image/png" }], coverId: "attUpg2", links: [{ url: "https://example.com/spec", title: "Spec" }] }));
  step("checklist", () => createTask({ title: "Upgrade: checklist and comments", status: "next", steps: [{ id: "stA", title: "Step A", done: true }, { id: "stB", title: "Step B", done: false }], comments: [{ id: "cmA", at: 1764000000000, by: "you", text: "A comment" }], reminders: [{ id: "rmA", type: "abs", at: "2026-12-11T09:00" }] }));
  const t5 = step("waiting", () => createTask({ title: "Upgrade: waiting", status: "waiting", assignee: "Sam" }));
  step("someday", () => createTask({ title: "Upgrade: someday", status: "someday" }));
  const t7 = step("done", () => createTask({ title: "Upgrade: done", status: "next" }));
  step("complete", () => completeTask(t7.id));
  const t8 = step("trash", () => createTask({ title: "Upgrade: trashed", status: "next" }));
  step("trash it", () => trashTask(t8.id));
  step("inbox", () => createTask({ title: "Upgrade: inbox capture", status: "inbox" }));
  const kid = step("subtask", () => createTask({ title: "Upgrade: subtask", status: "next", projectId: p.id }));
  step("relate subtask", () => relateTasks(kid.id, t1.id, "parenttask"));
  step("relate blocked", () => relateTasks(t1.id, t5.id, "blocked"));
  step("page", () => { if (!(window.AFP && AFP.create)) throw new Error("no pages"); return AFP.create({ title: "Upgrade page", body: "# Heading\n\nParagraph from " + label + "\n\n- item one\n- item two" }); });
  await wait(1200);
  step("flush pages", () => { if (window.W9P && W9P.flush) W9P.flush(); });
  step("flush", () => { const st = window.TrellisStorage && TrellisStorage.current; if (st && st.flush) st.flush(); });
  await wait(600);
  return { done, skipped };
}
/** Set up the sync server with the old app's own code (encryption on when enc) and sync once. */
async function setupSync(o) {
  const M = TrellisStorage.meta;
  M.set("w5dServer", Object.assign({}, M.get("w5dServer", {}) || {}, { url: o.url, token: o.token }));
  M.set("sync", Object.assign({}, M.get("sync", {}) || {}, { provider: "selfhosted-web" }));
  if (o.enc) await SyncEnc.enable(o.pass, { remember: true });
  const r = await syncNow("selfhosted-web").then(x => ({ ok: true, stats: x && x.stats || null }), e => ({ ok: false, err: String(e && (e.code || e.message) || e) }));
  await new Promise(res => setTimeout(res, 800));
  const st = TrellisStorage.current; if (st && st.flush) st.flush();
  if (window.TrellisVault && TrellisVault.flush) await TrellisVault.flush();
  await new Promise(res => setTimeout(res, 400));
  return r;
}
/** Every localStorage key, and every IndexedDB database (version, stores with keyPath, records; CryptoKeys as JWK). */
async function dumpStorage() {
  const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = localStorage.getItem(k); }
  const dbs = {};
  const list = indexedDB.databases ? await indexedDB.databases() : [];
  for (const info of list) {
    const db = await new Promise((res, rej) => { const r = indexedDB.open(info.name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const out = { version: db.version, stores: {} };
    for (const name of Array.from(db.objectStoreNames)) {
      const os = db.transaction(name).objectStore(name);
      const rows = await new Promise((res, rej) => { const keys = os.getAllKeys(), vals = os.getAll(); vals.onsuccess = () => res(keys.result.map((k, i) => [k, vals.result[i]])); vals.onerror = () => rej(vals.error); });
      const enc = [];
      for (const [k, v] of rows) enc.push([k, v instanceof CryptoKey ? { __cryptoKey: { jwk: await crypto.subtle.exportKey("jwk", v), algorithm: v.algorithm, usages: v.usages, extractable: false } } : v]);
      out.stores[name] = { keyPath: os.keyPath, autoIncrement: os.autoIncrement, rows: enc };
    }
    db.close(); dbs[info.name] = out;
  }
  return { localStorage: ls, indexedDB: dbs };
}

/* ---------- Node side ---------- */
/** The old command-line client (serverDir/src/cli.js): login with the token, an encrypted add with the key stored, a
 * list (the working set) → {added, listed}; its config folder (config.json, state.json, trellisrc) is cfgDir. */
function oldCli(serverDir, base, cfgDir) {
  fs.rmSync(cfgDir, { recursive: true, force: true });
  const env = Object.assign({}, process.env, { TRELLIS_CONFIG_DIR: cfgDir, TRELLIS_PASSPHRASE: PASS, NO_COLOR: "1" });
  delete env.TRELLIS_URL; delete env.TRELLIS_TOKEN;
  const run = (args, input) => execFileSync(process.execPath, [path.join(serverDir, "src", "cli.js"), ...args], { env, input: input || "", encoding: "utf8" });
  run(["login", base], TOKEN + "\n");
  run(["--encrypted", "--store-key", "add", "Upgrade: added by the old CLI", "+cli", "project:CLI"]);
  const listed = JSON.parse(run(["--encrypted", "list", "--json"]));
  return { listed: Array.isArray(listed) ? listed.length : null };
}
const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");
async function rest(base, method, p, body, type) {
  const r = await fetch(base + p, { method, headers: Object.assign({ Authorization: "Bearer " + TOKEN }, body ? { "Content-Type": type || "application/json" } : {}), body: body ? (type ? body : JSON.stringify(body)) : undefined });
  let j = null; try { j = await r.json(); } catch (e) { /* not json */ }
  return { status: r.status, json: j };
}
/** Server extras every old server had: an attachment file and a capture token (stored as hashes in _secrets.json). */
async function serverExtras(base) {
  const att = await rest(base, "PUT", "/v1/attachments/upgrade/notes.txt", "attachment bytes from an old server\n", "text/plain");
  const cap = await rest(base, "POST", "/v1/capture-tokens", { label: "Upgrade capture" });
  return { attachment: att.status, capture: cap.status, captureToken: cap.json && cap.json.token || null };
}

async function main() {
  const browser = await chromium.launch();
  const manifest = { generatedAt: new Date().toISOString(), token: TOKEN, passphrase: PASS, ns: sha256(TOKEN), points: [] };
  let firstBlob = null;
  for (const pt of POINTS) {
    console.log("== " + pt.id + " " + pt.label);
    const dir = extract(pt.commit); const appDir = path.join(dir, "app");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-upg-data-"));
    const srv = pt.server ? await startServer(path.join(dir, "server"), dataDir, appDir) : await staticServer(appDir);
    const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage(); const errs = []; page.on("pageerror", e => errs.push(e.message));
    await page.goto(srv.base + "/index.html#inbox");
    await page.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await page.waitForTimeout(800);
    const made = await page.evaluate(populate, pt.label);
    console.log("  made: " + made.done.length + " steps; skipped: " + JSON.stringify(made.skipped));
    let sync = null, extras = null;
    if (pt.server) {
      sync = await page.evaluate(setupSync, { url: srv.base, token: TOKEN, enc: !!pt.enc, pass: PASS });
      console.log("  sync: " + JSON.stringify(sync));
      if (!sync.ok) throw new Error(pt.id + ": the old app's sync failed: " + sync.err);
      extras = await serverExtras(srv.base); console.log("  server extras: " + JSON.stringify(extras));
      if (pt.cli) { extras.cli = oldCli(path.join(dir, "server"), srv.base, path.join(OUT, pt.id + ".cli-tmp")); console.log("  old CLI: " + JSON.stringify(extras.cli)); }
    }
    const dump = await page.evaluate(dumpStorage);
    if (errs.length) console.log("  page errors (old app): " + JSON.stringify(errs.slice(0, 5)));
    await ctx.close(); await srv.stop();
    const outDir = path.join(OUT, pt.id); fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
    const client = { point: { id: pt.id, commit: pt.commit, label: pt.label, enc: !!pt.enc, server: pt.server }, made, sync, extras, origin: srv.base, localStorage: dump.localStorage, indexedDB: dump.indexedDB };
    fs.writeFileSync(path.join(outDir, "client.json"), JSON.stringify(client, null, 1) + "\n");
    if (pt.server) copyDir(dataDir, path.join(outDir, "server-data"));
    if (pt.cli) { fs.renameSync(path.join(OUT, pt.id + ".cli-tmp"), path.join(outDir, "cli-config")); }
    manifest.points.push({ id: pt.id, commit: pt.commit, label: pt.label, server: pt.server, enc: !!pt.enc });
    if (!firstBlob) firstBlob = JSON.parse(dump.localStorage["trellis-tasks-v1"]);
    fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(dataDir, { recursive: true, force: true });
  }
  // the first sync server (8c5db0bf): the first app had no sync, so Node uploads that app's library as a snapshot
  {
    const pt = { id: "s0-8c5db0bf", commit: "8c5db0bf", label: "first sync server (2026-11-15), the first app's library uploaded as a snapshot" };
    console.log("== " + pt.id);
    const dir = extract(pt.commit); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-upg-data-"));
    const srv = await startServer(path.join(dir, "server"), dataDir, null);
    const snap = { tasks: firstBlob.tasks, projects: firstBlob.projects, settings: firstBlob.settings, deviceId: "dUpgradeFirst", deviceName: "First device" };
    const put = await rest(srv.base, "PUT", "/v1/data", snap); if (put.status !== 200) throw new Error("s0 PUT /v1/data: " + put.status + " " + JSON.stringify(put.json));
    const extras = await serverExtras(srv.base); console.log("  server extras: " + JSON.stringify(extras));
    await srv.stop();
    const outDir = path.join(OUT, pt.id); fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "client.json"), JSON.stringify({ point: Object.assign({ server: true, enc: false, serverOnly: true }, pt), uploaded: snap, extras }, null, 1) + "\n");
    copyDir(dataDir, path.join(outDir, "server-data"));
    manifest.points.push({ id: pt.id, commit: pt.commit, label: pt.label, server: true, enc: false, serverOnly: true });
    fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(dataDir, { recursive: true, force: true });
  }
  // Trellis 1 (before the first commit): the v1 format the first commit's own test (test/final.smoke.js) seeds
  {
    const v1 = {
      tasks: { a: { id: "a", title: "Old weekly task", status: "next", due: "2026-11-20", dueTime: "17:00", priority: 1, labels: ["finance"], repeat: { every: 1, unit: "week" }, remindAt: "2026-11-20T16:30", remindFired: true, calEventId: "ev1", focusMin: 25, energy: "med", contexts: ["@desk"], steps: [{ id: "s1", title: "Gather receipts", done: true }], bucket: "Doing", projectId: "p", createdAt: 1, notes: "v1 notes" },
               b: { id: "b", title: "Old waiting", status: "waiting", waitingOn: "Sam", priority: 4, labels: [], contexts: [], steps: [], createdAt: 2 },
               c: { id: "c", title: "Old weekdays", status: "next", repeat: { every: 1, unit: "weekday" }, priority: 2, labels: ["work"], createdAt: 3 } },
      projects: { p: { id: "p", name: "Kitchen refresh", area: "Home", color: "#2C6A55", buckets: ["To do", "Doing", "Done"], view: "kanban", status: "active", createdAt: 1 },
                  q: { id: "q", name: "Old finished project", area: "Work", status: "done", updatedAt: 1700000000000, createdAt: 2 } },
      settings: { labels: [{ name: "finance", color: "#A8901A" }, { name: "work", color: "#3366AA" }], dailyGoal: 5, log: { "2026-11-01": 3 } },
    };
    fs.mkdirSync(path.join(OUT, "v1"), { recursive: true });
    fs.writeFileSync(path.join(OUT, "v1", "client.json"), JSON.stringify({ point: { id: "v1", commit: null, label: "Trellis 1 format (hand-built, as the first commit's test seeds it)", server: false, enc: false }, localStorage: { "trellis-tasks-v1": JSON.stringify(v1) }, indexedDB: {} }, null, 1) + "\n");
    manifest.points.unshift({ id: "v1", commit: null, label: "Trellis 1 format (hand-built)", server: false, enc: false });
  }
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  await browser.close();
  console.log("fixtures written to " + OUT);
}
main().catch(e => { console.error(e); process.exit(1); });
