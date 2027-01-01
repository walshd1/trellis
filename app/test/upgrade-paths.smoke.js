/* Upgrade paths (package k-data): data saved by older versions of Trellis opens in this version with nothing lost, a
 * second open changes nothing, and the sync server's data directory and the command line's config from those versions
 * keep working. Fixtures: test/fixtures/upgrade/ (made by the old versions' own code: fixtures/upgrade/generate.js; points
 * in manifest.json: Trellis 1 format, the first commit, round 6, mid-history, round 10, and the first sync server).
 * Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/.
 *   KUP-01 each client point opens: every task, project and page record keeps every field it had (recurrence, attachments
 *          metadata and cover, links, checklist, comments, reminders, relations, trash, completed repeats), the v1 format
 *          is migrated (Engine.migrateAll), pages kept in settings.pages move to the pages collection, every settings key
 *          is kept (except the documented one-off default changes), the device meta (sync provider, server address,
 *          encryption state and its replay counters) is kept, the vault still opens (sync token, remembered keys)
 *   KUP-02 a second open is idempotent: the stored library, the device meta and the state are byte-for-byte the same
 *   KUP-03 the old server's data directory, read by this server: the snapshot (plain records field by field, or the sealed
 *          envelope unchanged), the attachment file, the capture token (hashed in _secrets.json); restarting the server
 *          rewrites nothing
 *   KUP-04 the upgraded device syncs with this server reading the old directory: no task is lost or duplicated, changes
 *          made meanwhile by the old command line arrive, a second sync changes nothing; a fresh device then gets the same
 *          library (decrypting the old sealed copy with the passphrase)
 *   KUP-05 the old command line's config (token, stored derived key, working set) works with this command line, against
 *          the server and in local mode (--data-dir) on the old directory; once a device with the passphrase moved the
 *          library to Argon2id (package l-crypto), the stored PBKDF2 key is refused with a clear message and the passphrase
 *          given once with --store-key stores the new key
 * Run: node app/test/upgrade-paths.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const { freePort } = require("./sync-server-lib.js");
const { spawn, execFileSync } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER_DIR = path.resolve(APP_DIR, "../server");
const FIX = path.join(__dirname, "fixtures", "upgrade");
const MAN = JSON.parse(fs.readFileSync(path.join(FIX, "manifest.json"), "utf8"));
const TOKEN = MAN.token, PASS = MAN.passphrase;
let n = 0; const fails = []; let id = "KUP-00";
const ok = (c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const readFix = (pid, f) => JSON.parse(fs.readFileSync(path.join(FIX, pid, f), "utf8"));
/** Copy a folder recursively. */
function copyDir(from, to) { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b); } }
/** Every file under dir → {relative path: contents}, without the running server's lock file (_server.lock, src/backup.js) and its
 *  identity key (_server-key.json: made on the first start of this version, a new file, not a rewrite). */
function filesOf(dir, base = dir, out = {}) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) filesOf(f, base, out); else if (!["_server.lock", "_server-key.json", "_transport.json", "_untied-tokens.json"].includes(path.relative(base, f))) out[path.relative(base, f)] = fs.readFileSync(f, "utf8"); } return out; }
/** This version's sync server on dataDir, serving this app/ → {base, stop}. */
async function startServer(dataDir) {
  const port = await freePort();
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" });
  const ch = spawn(process.execPath, [path.join(SERVER_DIR, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { if (await fetch(base + "/v1/health").then(r => r.ok, () => false)) return { base, stop: () => new Promise(r => { ch.once("exit", r); ch.kill(); }) }; await sleep(100); }
  ch.kill(); throw new Error("sync server did not start: " + log);
}
const api = (base, method, p, body, tok = TOKEN) => fetch(base + p, { method, headers: Object.assign({ Authorization: "Bearer " + tok }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Paths where `old` has a value that `cur` lacks or holds otherwise (keys `cur` adds are fine, also inside arrays of the
 * same length). */
function lost(old, cur, at = "", out = []) {
  if (Array.isArray(old) && Array.isArray(cur) && old.length === cur.length && old.some(x => x && typeof x === "object")) { old.forEach((x, i) => lost(x, cur[i], at + "[" + i + "]", out)); return out; }
  if (old && typeof old === "object" && !Array.isArray(old)) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) { out.push(at || "(root)"); return out; }
    for (const k of Object.keys(old)) lost(old[k], cur[k], at ? at + "." + k : k, out);
    return out;
  }
  if (!same(old, cur)) out.push(at + "=" + JSON.stringify(old).slice(0, 60) + "→" + JSON.stringify(cur === undefined ? "(missing)" : cur).slice(0, 60));
  return out;
}

/* ---------- in the page ---------- */
/** Put a fixture's storage in place (on a same-origin page that runs no app code): localStorage, and every IndexedDB
 * database with its version, stores and records (CryptoKeys imported again, non-extractable). url: the server moved. */
async function restore({ ls, idb, url }) {
  localStorage.clear();
  for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
  for (const [name, d] of Object.entries(idb)) {
    await new Promise(res => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    const db = await new Promise((res, rej) => { const r = indexedDB.open(name, d.version); r.onupgradeneeded = () => { for (const [s, st] of Object.entries(d.stores)) r.result.createObjectStore(s, Object.assign({}, st.keyPath != null ? { keyPath: st.keyPath } : {}, st.autoIncrement ? { autoIncrement: true } : {})); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    for (const [s, st] of Object.entries(d.stores)) {
      const rows = []; for (const [k, v] of st.rows) rows.push([k, v && v.__cryptoKey ? await crypto.subtle.importKey("jwk", v.__cryptoKey.jwk, v.__cryptoKey.algorithm, false, v.__cryptoKey.usages) : v]);
      await new Promise((res, rej) => { const tx = db.transaction(s, "readwrite"); const os = tx.objectStore(s); rows.forEach(([k, v]) => (st.keyPath != null ? os.put(v) : os.put(v, k))); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
    }
    db.close();
  }
  if (url) { const m = JSON.parse(localStorage.getItem("trellis-device-v1") || "null"); if (m && m.w5dServer) { m.w5dServer.url = url; localStorage.setItem("trellis-device-v1", JSON.stringify(m)); } }
}
/** The app's state once loaded and settled (vault decrypted, debounced writes flushed). */
async function stateOf() {
  if (window.TrellisVault && TrellisVault.ready) { try { await TrellisVault.ready; } catch (e) { /* none */ } }
  await new Promise(r => setTimeout(r, 1500));
  if (window.W9P && W9P.flush) W9P.flush();
  const st = TrellisStorage.current; if (st && st.flush) await st.flush();
  if (window.TrellisVault && TrellisVault.flush) await TrellisVault.flush();
  await new Promise(r => setTimeout(r, 600));
  const enc = typeof SyncEnc === "object" && SyncEnc ? SyncEnc.state() : null;
  const settings = JSON.parse(JSON.stringify(S.settings)); if (settings.digestFired && !Object.keys(settings.digestFired).length) delete settings.digestFired; // in-memory only (reminders.js checkDigests)
  return { tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings, meta: TrellisStorage.meta.all(), enc, blob: localStorage.getItem("trellis-tasks-v1"), metaRaw: localStorage.getItem("trellis-device-v1"), token: (TrellisStorage.meta.get("w5dServer", {}) || {}).token || null, nodeKey: (TrellisStorage.meta.get("deltaNodeKey", {}) || {}).key || null };
}

/* Settings keys this version changes on purpose at the first open (core.js migrateDefaults / migrateQuickAddMode,
   js/notes/pages-store.js W9P.migrate: settings.pages moves to the pages collection) */
const SETTINGS_MIGRATED = { trashDays: (o, c, raw) => o === 30 && !raw.trashDaysSet && c === 90, quickAddMode: (o, c, raw) => o === "trellis" && !raw.quickAddModeChosen && c === "mindwtr", pages: () => true };
/* Device meta this version changes on purpose: the per-device credential migration happens at the next sync, not at open */
const META_VOLATILE = new Set([]);

(async () => {
  const browser = await chromium.launch();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kup-"));
  try {
    for (const pt of MAN.points) {
      const fx = readFix(pt.id, "client.json");
      const hasData = fs.existsSync(path.join(FIX, pt.id, "server-data"));
      const dataDir = path.join(tmp, pt.id); if (hasData) copyDir(path.join(FIX, pt.id, "server-data"), dataDir); else fs.mkdirSync(dataDir);
      const before = hasData ? filesOf(dataDir) : null;
      let srv = await startServer(dataDir);
      console.log("== " + pt.id + ": " + pt.label);

      /* KUP-03 the old server directory, read by this server */
      if (hasData) {
        id = "KUP-03";
        const ns = MAN.ns; const oldSnap = JSON.parse(before[path.join(ns, "data.json")]);
        const r = await api(srv.base, "GET", "/v1/data"); const got = await r.json();
        ok(r.status === 200, pt.id + ": GET /v1/data answers 200");
        if (oldSnap.format === "trellis-sync-enc") ok(same(got, oldSnap), pt.id + ": the sealed envelope comes back exactly as the old server stored it");
        else {
          const bad = []; for (const c of ["tasks", "projects", "pages"]) for (const [rid, rec] of Object.entries(oldSnap[c] || {})) bad.push(...lost(rec, (got[c] || {})[rid], c + "." + rid));
          ok(!bad.length, pt.id + ": every record of the old snapshot, field by field (" + Object.keys(oldSnap.tasks || {}).length + " tasks)" + (bad.length ? ": " + bad.slice(0, 6).join("; ") : ""));
          ok(!lost(oldSnap.settings || {}, got.settings || {}).length, pt.id + ": the synced settings: " + lost(oldSnap.settings || {}, got.settings || {}).slice(0, 4).join("; "));
        }
        const att = await api(srv.base, "GET", "/v1/attachments/upgrade/notes.txt");
        ok(att.status === 200 && (await att.text()) === before[path.join(ns, "attachments", "upgrade", "notes.txt")], pt.id + ": the attachment file the old server stored");
        await srv.stop(); srv = await startServer(dataDir);
        // What a whole copy by a token of no known device adds: the access record, the notice for the person's devices and the audit
        // entry (server/src/access-watch.js), and the decoy planted at start (server/src/decoy.js). Nothing else; an audit log only grows.
        const after = filesOf(dataDir), NEW = [path.join(ns, "access.json"), path.join(ns, "devices.json"), "_admin-token.txt", "_audit.head", "_audit.log"];
        const added = Object.keys(after).filter(f => !(f in before) && !NEW.includes(f)), changed = Object.keys(before).filter(f => after[f] !== before[f] && !(f === "_audit.log" && String(after[f]).startsWith(before[f])));
        ok(!added.length && !changed.length, pt.id + ": reading and restarting the server rewrote nothing of the old server's files: " + added.concat(changed).join(", "));
        const cap = fx.extras && fx.extras.captureToken;
        if (cap) {
          const c = await api(srv.base, "POST", "/v1/capture", { text: "Captured after the upgrade" }, cap); const cj = await c.json().catch(() => ({}));
          if (pt.enc) ok(c.status === 409 && cj.encrypted === true, pt.id + ": the capture token the old server made is still known; an end-to-end encrypted library refuses plain captures as before (" + c.status + ")");
          else ok(c.status === 201, pt.id + ": the capture token the old server made still captures (" + c.status + ")");
        }
      }
      if (pt.serverOnly) { await srv.stop(); continue; }

      /* KUP-01 the client data opens */
      id = "KUP-01";
      const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } });
      // the fixtures are frozen in time: run the page a minute after they were made, so date-driven sweeps (auto-archive
      // after N days, reminders falling due) don't change them as the calendar moves on
      await ctx.clock.install({ time: new Date(Date.parse(MAN.generatedAt) + 60000) });
      const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
      await p.route(/^https?:\/\//, r => (r.request().url() === srv.base + "/__restore" ? r.fulfill({ contentType: "text/html", body: "<!doctype html><title>restore</title>" }) : r.request().url().startsWith(srv.base) ? r.continue() : r.abort()));
      await p.goto(srv.base + "/__restore"); // a same-origin page that runs no app code
      await p.evaluate(restore, { ls: fx.localStorage, idb: fx.indexedDB || {}, url: srv.base });
      const open = async () => { await p.goto(srv.base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 }); return p.evaluate(stateOf); };
      const A = await open();
      const old = JSON.parse(fx.localStorage["trellis-tasks-v1"]);
      if (pt.id === "v1") {
        const a = A.tasks.a, b = A.tasks.b, c = A.tasks.c, pj = A.projects.p, q = A.projects.q;
        ok(a && a.v === 2 && a.due === "2026-11-20T17:00" && same(a.tags, ["finance"]) && a.priority === 4 && a.energy === "medium" && a.timeSpent === 25, "v1 task: due time folded in, labels → tags, priority mapped, energy, focus minutes");
        ok(a && a.recurrence && a.recurrence.freq === "week" && a.recurrence.interval === 1 && c && same(c.recurrence.byDay, [1, 2, 3, 4, 5]), "v1 repeats → recurrence (weekly, weekdays)");
        ok(a && a.reminders.length === 1 && a.reminders[0].at === "2026-11-20T16:30" && Object.keys(a.firedKeys).length === 1 && a.calEvents["ra"] === "ev1", "v1 reminder → reminders with its fired key and calendar event");
        ok(b && b.assignee === "Sam" && a.notes === "v1 notes" && same(a.steps, old.tasks.a.steps) && same(a.contexts, ["@desk"]), "waitingOn → assignee; notes, checklist and contexts kept");
        const home = (A.settings.areas || []).find(x => x.name === "Home");
        ok(pj && pj.v === 2 && home && pj.areaId === home.id && pj.views.some(v => v.kind === "kanban") && pj.viewId === "v-kanban", "v1 project: area → areaId (area created), buckets → kanban view, view kept");
        const kv = pj && pj.views.find(v => v.kind === "kanban");
        ok(kv && a.buckets[kv.id] === kv.buckets.find(x => x.name === "Doing").id, "the task's bucket name → the kanban view's bucket id");
        ok(q && q.status === "archived" && q.completedAt === 1700000000000, "a done v1 project → archived with its completion time");
        ok(A.settings.schema === 2 && A.settings.tagColors.finance === "#A8901A" && A.settings.dailyGoal === 5 && same(A.settings.log, old.settings.log), "settings: schema 2, label colours → tag colours, goal and log kept");
      } else {
        for (const c of ["tasks", "projects"]) {
          const bad = []; for (const [rid, rec] of Object.entries(old[c] || {})) bad.push(...lost(rec, A[c][rid], c + "." + rid));
          ok(!bad.length, pt.id + ": every " + c.slice(0, -1) + " keeps every field (" + Object.keys(old[c] || {}).length + ")" + (bad.length ? ": " + bad.slice(0, 8).join("; ") : ""));
        }
        const rec = Object.values(A.tasks);
        const t = title => rec.find(x => x.title === title) || {};
        ok(rec.filter(x => x.title === "Upgrade: weekly review").length === 2 && rec.some(x => x.title === "Upgrade: weekly review" && x.recurrence && x.recurrence.freq === "week" && !x.completedAt), pt.id + ": the completed repeat and its next occurrence");
        ok(t("Upgrade: with attachments").attachments.length === 2 && t("Upgrade: with attachments").coverId === "attUpg2", pt.id + ": attachments metadata and cover");
        ok(!!t("Upgrade: trashed").deletedAt && !!t("Upgrade: done").completedAt, pt.id + ": trash and completion");
        const pagesOld = Object.assign({}, old.pages || {}, (old.settings && old.settings.pages) || {});
        const pbad = []; for (const [gid, g] of Object.entries(pagesOld)) { const cur = A.pages[gid]; if (!cur) pbad.push(gid + " missing"); else if (cur.title !== g.title || cur.body !== g.body) pbad.push(gid + " changed"); }
        ok(!pbad.length, pt.id + ": document pages (" + Object.keys(pagesOld).length + (old.settings && old.settings.pages && Object.keys(old.settings.pages).length ? ", from settings.pages into the collection" : "") + ")" + (pbad.length ? ": " + pbad.join("; ") : ""));
        const sbad = lost(old.settings, A.settings).filter(x => { const k = x.split(/[.=]/)[0]; const f = SETTINGS_MIGRATED[k]; return !(f && f(old.settings[k], A.settings[k], old.settings)); });
        ok(!sbad.length, pt.id + ": every settings key kept" + (sbad.length ? ": " + sbad.slice(0, 8).join("; ") : ""));
        if (fx.localStorage["trellis-device-v1"]) {
          const om = JSON.parse(fx.localStorage["trellis-device-v1"]); if (om.w5dServer) om.w5dServer.url = srv.base;
          // the sync token and (wave L) the delta node key move from plain device meta into the vault
          // (js/security/secrets-and-allowlists.js SECRET_META): kept if they still read back
          const mbad = lost(om, JSON.parse(A.metaRaw)).filter(x => !META_VOLATILE.has(x.split(/[.=]/)[0]) && !(x.startsWith("w5dServer.token=") && A.token === om.w5dServer.token) && !(x.startsWith("deltaNodeKey.key=") && A.nodeKey === om.deltaNodeKey.key));
          ok(!mbad.length, pt.id + ": the device meta (sync provider, server address, encryption state, op-log and delta bookkeeping) is kept" + (mbad.length ? ": " + mbad.slice(0, 6).join("; ") : ""));
          ok(A.meta.sync && A.meta.sync.provider === "selfhosted-web" && A.token === TOKEN, pt.id + ": the sync server and its token (" + (fx.localStorage["trellis-vault-v1"] ? "from the old vault" : "plain device meta") + ")");
          if (pt.enc) ok(A.enc && A.enc.on && A.enc.unlocked && A.enc.salt === om.syncEnc.salt, pt.id + ": encryption on, same salt, and unlocked by the remembered key");
        }
      }
      ok(!errs.length, pt.id + ": no page errors: " + errs.slice(0, 3).join(" | "));

      /* KUP-02 a second open is idempotent */
      id = "KUP-02";
      const B = await open();
      ok(A.blob === B.blob, pt.id + ": the stored library is byte-for-byte the same after a second open");
      ok(A.metaRaw === B.metaRaw, pt.id + ": the device meta too");
      const ab = lost({ tasks: A.tasks, projects: A.projects, pages: A.pages, settings: A.settings }, { tasks: B.tasks, projects: B.projects, pages: B.pages, settings: B.settings }).concat(lost({ tasks: B.tasks, projects: B.projects, pages: B.pages, settings: B.settings }, { tasks: A.tasks, projects: A.projects, pages: A.pages, settings: A.settings }));
      ok(!ab.length, pt.id + ": and the loaded state" + (ab.length ? ": " + ab.slice(0, 6).join("; ") : ""));

      /* KUP-04 sync with this server reading the old directory */
      if (hasData) {
        id = "KUP-04";
        const titles = s => Object.values(s.tasks).filter(x => !x.deletedAt || x.title === "Upgrade: trashed").map(x => x.title).sort();
        const sync = () => p.evaluate(() => syncNow("selfhosted-web").then(r => ({ ok: true, stats: r && r.stats }), e => ({ ok: false, err: String(e && (e.code || e.message) || e) })));
        const r1 = await sync(); ok(r1.ok, pt.id + ": the upgraded device syncs with this server: " + JSON.stringify(r1.err || ""));
        const C = await p.evaluate(stateOf);
        const want = titles(B).concat(pt.id === "p4-19884b22" ? ["Upgrade: added by the old CLI"] : []).concat(fx.extras && fx.extras.captureToken && !pt.enc ? ["Captured after the upgrade"] : []).sort();
        ok(same(titles(C), want), pt.id + ": no task lost or duplicated, what the old CLI and the capture token added arrived (" + titles(C).length + " tasks)" + (same(titles(C), want) ? "" : ": got " + JSON.stringify(titles(C)) + " want " + JSON.stringify(want)));
        const r2 = await sync(); const D = await p.evaluate(stateOf);
        ok(r2.ok && same(titles(C), titles(D)) && same(Object.keys(C.tasks).sort(), Object.keys(D.tasks).sort()), pt.id + ": a second sync changes nothing");
        // a fresh device gets the same library from the server
        const ctx2 = await browser.newContext({ locale: "en-US" }); const p2 = await ctx2.newPage();
        await p2.route(/^https?:\/\//, r => (r.request().url().startsWith(srv.base) ? r.continue() : r.abort()));
        await p2.goto(srv.base + "/index.html#inbox"); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
        const j = await p2.evaluate(async o => {
          TrellisStorage.meta.set("w5dServer", { url: o.url, token: o.token }); TrellisStorage.meta.set("sync", { provider: "selfhosted-web" });
          const run = () => syncNow("selfhosted-web");
          if (o.enc) await SyncEnc.enable(o.pass, { remember: true, derive: false }); // as Settings → Sync "open it on this device" (pxEncRun)
          return (o.enc ? SyncEnc.withPassphrase(o.pass, run) : run()).then(() => "ok", e => "err:" + (e && (e.code || e.message)));
        }, { url: srv.base, token: TOKEN, enc: !!pt.enc, pass: PASS });
        const E = await p2.evaluate(stateOf);
        ok(j === "ok" && same(titles(E), titles(D)), pt.id + ": a fresh device " + (pt.enc ? "(passphrase) " : "") + "gets the same library: " + j + " " + titles(E).length + "/" + titles(D).length);
        ok(same(Object.values(E.pages).map(g => g.title).sort(), Object.values(D.pages).map(g => g.title).sort()), pt.id + ": with the same pages");
        await ctx2.close();
      }
      await ctx.close();

      /* KUP-05 the old command line's config */
      const cliDir = path.join(FIX, pt.id, "cli-config");
      if (fs.existsSync(cliDir)) {
        id = "KUP-05";
        const cfg = path.join(tmp, pt.id + "-cli"); copyDir(cliDir, cfg); fs.chmodSync(cfg, 0o700); for (const f of fs.readdirSync(cfg)) fs.chmodSync(path.join(cfg, f), 0o600);
        const c = JSON.parse(fs.readFileSync(path.join(cfg, "config.json"), "utf8")); c.url = srv.base; fs.writeFileSync(path.join(cfg, "config.json"), JSON.stringify(c, null, 2)); // the server moved
        const env = Object.assign({}, process.env, { TRELLIS_CONFIG_DIR: cfg, NO_COLOR: "1" }); delete env.TRELLIS_PASSPHRASE; delete env.TRELLIS_URL; delete env.TRELLIS_TOKEN;
        const cli = (args, e = env) => { try { return { code: 0, out: execFileSync(process.execPath, [path.join(SERVER_DIR, "src", "cli.js"), ...args], { env: e, encoding: "utf8", input: "" }) }; } catch (x) { return { code: x.status, out: String(x.stdout || "") + String(x.stderr || "") }; } };
        // package l-crypto: the fresh device of KUP-04 gave the passphrase, so its first write moved the library to an Argon2id
        // key under a new salt. The stored PBKDF2 key no longer fits: the client says so, and the passphrase given once
        // (--store-key) stores the new key, after which it lists without it again.
        const moved = (() => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, MAN.ns, "data.json"), "utf8")).kdf.name === "argon2id"; } catch (e) { return false; } })();
        if (moved) {
          const s0 = cli(["list", "--json"]);
          ok(s0.code === 2 && /newer key than the one stored/.test(s0.out), pt.id + ": the library moved to Argon2id: the stored PBKDF2 key's config says to give the passphrase once (" + s0.code + ")");
          const s1 = cli(["--store-key", "list", "--json"], Object.assign({}, env, { TRELLIS_PASSPHRASE: PASS }));
          ok(s1.code === 0 && /"argon2id"/.test(fs.readFileSync(path.join(cfg, "config.json"), "utf8")), pt.id + ": with it (and --store-key) the new key is stored (" + s1.code + ")");
        }
        const l = cli(["list", "--json"]); let rows = []; try { rows = JSON.parse(l.out); } catch (e) { /* not json */ }
        ok(l.code === 0 && rows.some(x => x.title === "Upgrade: added by the old CLI") && rows.some(x => x.title === "Upgrade: plain next action"), pt.id + ": the " + (moved ? "updated" : "old") + " config (token, stored key) lists the encrypted library with no passphrase: " + l.code + " " + rows.length);
        const one = cli(["1", "info", "--json"]); ok(one.code === 0, pt.id + ": the old working set's short ids still resolve (" + one.code + ")");
        const local = cli(["--data-dir", dataDir, "list", "--json"], Object.assign({}, env, { TRELLIS_PASSPHRASE: PASS, TRELLIS_CONFIG_DIR: path.join(tmp, pt.id + "-cli-empty") }));
        let lrows = []; try { lrows = JSON.parse(local.out); } catch (e) { /* not json */ }
        ok(local.code === 0 && lrows.some(x => x.title === "Upgrade: added by the old CLI"), pt.id + ": local mode reads the old data directory (" + local.code + " " + lrows.length + ")");
      }
      await srv.stop();
    }
  } catch (e) { fails.push(id + ": " + (e && e.stack || e)); console.log("FAIL " + id + ": " + (e && e.stack || e)); }
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${n} checks, ${fails.length} failed`); process.exit(fails.length ? 1 : 0);
})();
