/* Per-field clocks and the op log in the browser (CRDT step 1; CONTRACT.md "Per-field clocks", "Op log"), with the real
   Trellis Sync server (a child process: node server/src/server.js).
   CS-01 IndexedDB schema v3: a v1 or v2 database (tasks, projects, kv / + pages) upgrades in place: every record and the
         settings are kept, the "oplog" store is added, and op log entries round-trip.
   CS-02 the op log in the app: a local edit appends an entry keyed by the HLC of its clocks; a successful sync compacts it.
   CS-03 two browser contexts edit different fields of the same task while offline, then sync: both edits survive on both
         devices and on the server.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/crdt-sync.smoke.js */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "crdt-sync-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "crdt-sync-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/** A device: its own browser context (own storage, device id and HLC node), the app served by the sync server. */
async function device(h, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); }, [h.base, TOKEN, name]);
  return { p, ctx, name, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const sync = async D => { await D.ev(() => syncNow("selfhosted-web")); await settle(D); };

const T = async (id, fn, opts = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = opts.server === false ? null : await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async name => { const D = await device(h, name); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); if (h) h.close(); }
};

(async () => {
  browser = await chromium.launch();

  await T("CS-01", async ({ ok, dev }) => {
    const D = await dev("upgrade");
    const r = await D.ev(async () => {
      const req2p = q => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
      const out = {};
      for (const [name, ver, stores] of [["crdt-upg-v1", 1, ["tasks", "projects"]], ["crdt-upg-v2", 2, ["tasks", "projects", "pages"]]]) {
        // an older app's database: its schema version, its stores, one record of each kind
        const q = indexedDB.open(name, ver);
        q.onupgradeneeded = () => { const d = q.result; stores.forEach(s => d.createObjectStore(s, { keyPath: "id" })); d.createObjectStore("kv"); };
        const d = await req2p(q);
        await new Promise((res, rej) => { const tx = d.transaction(stores.concat("kv"), "readwrite"); tx.objectStore("tasks").put({ id: "t1", title: "kept " + ver, updatedAt: 5 }); tx.objectStore("projects").put({ id: "p1", name: "P" }); if (stores.includes("pages")) tx.objectStore("pages").put({ id: "g1", title: "G", body: "b" }); tx.objectStore("kv").put({ theme: "dark" }, "settings"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
        d.close();
        const st = TrellisStorage.IndexedDbStorage({ name, noMeta: true, adoptLocal: false });
        const data = await st.init();
        const db = await st._open();
        const e = { id: "0mwm2k5c00000aaaa", at: 1, node: "aaaa", ops: [{ coll: "tasks", id: "t1", kind: "put", set: { title: "x" } }] };
        await st.putOps([e]); const back = await st.readOps(); await st.delOps([e.id]); const after = await st.readOps();
        out[name] = { version: db.version, stores: [...db.objectStoreNames].sort(), task: data.tasks.t1 && data.tasks.t1.title, project: !!data.projects.p1, page: data.pages.g1 ? data.pages.g1.body : null, theme: data.settings && data.settings.theme, back: back.map(x => x.id), after: after.length };
        db.close();
      }
      return out;
    });
    for (const [name, ver] of [["crdt-upg-v1", 1], ["crdt-upg-v2", 2]]) {
      const x = r[name];
      ok(x.version === 3 && x.stores.join() === "kv,oplog,pages,projects,tasks", `v${ver} → v3 adds the oplog store (and pages): ${JSON.stringify(x.stores)}`);
      ok(x.task === "kept " + ver && x.project && x.theme === "dark" && (ver === 1 || x.page === "b"), `v${ver}: every record and the settings are kept`);
      ok(x.back.length === 1 && x.after === 0, `v${ver}: op log entries round-trip (put, read, delete)`);
    }
  });

  await T("CS-02", async ({ ok, dev }) => {
    const A = await dev("A");
    const id = await A.ev(() => { const t = createTask({ title: "Log me", status: "next" }); saveTask(t); return t.id; });
    await A.p.waitForTimeout(100);
    const st = await A.ev(async id => { const t = S.tasks[id]; const log = await TrellisCrdt.oplog.read(); return { clk: t._clk, last: log[log.length - 1], node: TrellisCrdt.node, nodeMeta: TrellisStorage.meta.get("hlcNode") }; }, id);
    ok(st.clk && st.clk.title && st.clk["@"] > 0 && st.node === st.nodeMeta, "a new task carries clocks from this device's node (device meta hlcNode)");
    ok(st.last && st.last.ops.some(o => o.id === id && o.set && o.set.title === "Log me"), "the save is in the op log");
    await A.ev(id => { S.tasks[id].title = "Edited"; saveTask(S.tasks[id]); }, id);
    const before = await A.ev(() => TrellisCrdt.oplog.stats().entries);
    await sync(A); await A.p.waitForTimeout(100);
    const after = await A.ev(async () => (await TrellisCrdt.oplog.read()).length);
    ok(before >= 2 && after === 0, `a successful sync compacts the log (${before} → ${after} entries)`);
  });

  await T("CS-03", async ({ h, ok, dev }) => {
    const A = await dev("A"), B = await dev("B");
    const id = await A.ev(() => { const t = createTask({ title: "Shared", status: "next" }); t.notes = "first"; saveTask(t); return t.id; });
    await sync(A); await sync(B);
    ok(await B.ev(id => !!S.tasks[id] && S.tasks[id].title === "Shared", id), "B has the task");
    await A.ctx.setOffline(true); await B.ctx.setOffline(true);
    await A.ev(id => { const t = S.tasks[id]; t.title = "Title from A"; saveTask(t); }, id);
    await A.p.waitForTimeout(30);
    await B.ev(id => { const t = S.tasks[id]; t.notes = "Notes from B"; t.due = "2026-12-24"; saveTask(t); }, id);
    await A.p.waitForTimeout(300);
    ok(await A.ev(id => S.tasks[id].title === "Title from A" && S.tasks[id].notes === "first", id) && await B.ev(id => S.tasks[id].title === "Shared" && S.tasks[id].notes === "Notes from B", id), "offline: each device has only its own edit");
    await A.ctx.setOffline(false); await B.ctx.setOffline(false);
    await sync(A); await sync(B); await sync(A);
    const a = await A.ev(id => S.tasks[id], id), b = await B.ev(id => S.tasks[id], id);
    ok(a.title === "Title from A" && a.notes === "Notes from B" && a.due === "2026-12-24", "A has both edits: " + JSON.stringify({ title: a.title, notes: a.notes, due: a.due }));
    ok(b.title === "Title from A" && b.notes === "Notes from B" && b.due === "2026-12-24", "B has both edits: " + JSON.stringify({ title: b.title, notes: b.notes, due: b.due }));
    const strip = t => JSON.stringify(Object.keys(t).sort().reduce((o, k) => ((o[k] = t[k]), o), {}));
    ok(strip(a) === strip(b), "both devices hold the same record");
    // the server's stored copy (DATA_DIR/<namespace>/data.json, server/src/store.js)
    const ns = fs.readdirSync(h.dataDir).find(f => /^[a-f0-9]{64}$/.test(f));
    const stored = JSON.parse(fs.readFileSync(path.join(h.dataDir, ns, "data.json"), "utf8"));
    const srv = (stored.tasks ? stored : stored.snapshot || {}).tasks[id];
    ok(srv && srv.title === "Title from A" && srv.notes === "Notes from B" && srv.due === "2026-12-24", "the server's copy has both edits too");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(async e => { console.error(e); try { await browser.close(); } catch (x) { /* closed */ } process.exit(1); });
