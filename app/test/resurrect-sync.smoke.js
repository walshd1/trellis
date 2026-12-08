/* A delete made after a sync is never undone by that device's next sync (CONTRACT.md "Per-field clocks", "Deletes"), with
   the real Trellis Sync server (a child process: node server/src/server.js) and a file provider (TrellisSync.runFileSync
   with an in-memory transport, the path WebDAV, Dropbox, Drive and the folder providers share).
   Before the fix, a record edited less than 30 s before it was trashed came back live at the next sync: the trash stamps
   fields (activity, focused, trashedWith), so the deleted copy's clocks differed from the server's live copy and the
   delete-vs-live window rule took that for a concurrent edit on another device.
   RES-01 self-hosted, snapshot exchange: a task trashed within 30 s of a sync stays trashed after the next sync (device and
          server); a project trashed with its tasks likewise
   RES-02 self-hosted, delta exchange (the op log path after the first snapshot syncs): the same
   RES-03 file provider (runFileSync): the same
   RES-04 two devices: an edit made on another device after the other device's sync and before its trash (a genuine
          concurrent edit, within 30 s) still survives the delete, as the CONTRACT's window rule says; an older edit that
          the trashing device had already seen does not
   RES-05 restore from trash within 30 s of the trash, then sync: the task stays live; trash, then empty the trash
          (purge) within 30 s of the last sync, then sync: the task stays gone on the device and the server
   RES-06 pages: a page trashed within 30 s of a sync stays trashed
   RES-07 items: a checklist step and a comment removed within 30 s of a sync stay removed
   Other record kinds: objects, whiteboards and synced comments are pages or fields of records, so they follow the same
   rule (RES-06 for pages); a removed comment, whiteboard element, checklist step or block is an item tombstone inside
   the record (lib/crdt-fields.js), which removes the version it saw and has no time window (RES-07).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/resurrect-sync.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "resurrect-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "resurrect-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/** A device: its own browser context (own storage, device id and HLC node), the app served by the sync server.
    mode "snapshot" turns the delta exchange off on this device (the provider's snapshot exchange every time); "files" adds a
    files provider "res-mem" whose transport keeps the shared file in this test process (page.exposeFunction). */
async function device(h, name, mode, files) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  if (mode === "files") {
    // the shared files live in this test process, so every context syncs through the same "folder"
    await p.exposeFunction("resFiles", (op, k, v) => { if (op === "list") return [...files.keys()]; if (op === "read") return files.has(k) ? files.get(k) : null; files.set(k, v); return k; });
  }
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm, mode]) => {
    TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm);
    if (mode === "snapshot") { const P = TrellisSync.providers.find(x => x.id === "selfhosted-web"); if (P) delete P.deltaClient; }
    if (mode === "files") {
      const tr = { kind: "memory", list: async () => (await window.resFiles("list")).map(k => ({ id: k, name: k, modifiedTime: "" })), read: id => window.resFiles("read", id),
        write: (name, text) => window.resFiles("write", name, text), remove: async () => {} };
      registerSyncProvider({ id: "res-mem", label: "res memory", kind: "files", sync: (local, ctx) => TrellisSync.runFileSync({ transport: tr, local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }) });
      TrellisStorage.meta.patch("sync", { provider: "res-mem" });
    }
  }, [h.base, TOKEN, name, mode]);
  return { p, ctx, name, mode, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const sync = async D => {
  const r = await D.ev(id => syncNow(id).then(x => ({ delta: !!(x && x.delta) }), e => ({ err: String((e && (e.message || e.code)) || e) })), D.mode === "files" ? "res-mem" : "selfhosted-web");
  await settle(D); if (r.err) throw new Error(D.name + ": sync failed: " + r.err); return r;
};
const serverRec = async (h, coll, id) => { const g = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).json(); return (g[coll] || {})[id] || null; };
const local = (D, coll, id) => D.ev(([c, i]) => JSON.parse(Store.committed(c, i) || "null"), [coll, id]);

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = []; const files = new Map();
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, mode) => { const D = await device(h, name, mode, files); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

/** Trash a task and a project with its tasks within seconds of a sync, sync twice more: everything stays trashed. */
async function trashAfterSync({ h, ok, dev }, mode, label) {
  const D = await dev("solo", mode);
  const ids = await D.ev(() => {
    const t = createTask({ title: "Lone task", status: "next" });
    const p = createProject({ name: "Doomed project" });
    const a = createTask({ title: "Child A", status: "next", projectId: p.id }), b = createTask({ title: "Child B", status: "next", projectId: p.id });
    return { t: t.id, p: p.id, a: a.id, b: b.id };
  });
  await sync(D); const r2 = await sync(D); // the second sync: a delta exchange when the device has one (the first one sets the log epoch up)
  if (mode === "delta") ok(r2.delta, "the device syncs by delta");
  if (mode === "snapshot") ok(!r2.delta, "the device syncs by the snapshot exchange");
  await D.ev(i => { trashTask(i.t, { silent: true }); trashProject(i.p, true); }, ids);
  await sync(D); await sync(D);
  for (const [coll, id, what] of [["tasks", ids.t, "the lone task"], ["projects", ids.p, "the project"], ["tasks", ids.a, "child A"], ["tasks", ids.b, "child B"]]) {
    const l = await local(D, coll, id); const s = h ? await serverRec(h, coll, id) : null;
    ok(l && l.deletedAt, label + ": " + what + " stays trashed on the device");
    if (mode !== "files") ok(s && s.deletedAt, label + ": " + what + " is trashed on the server");
  }
}

(async () => {
  browser = await chromium.launch();

  await T("RES-01", ctx => trashAfterSync(ctx, "snapshot", "self-hosted snapshot"));
  await T("RES-02", ctx => trashAfterSync(ctx, "delta", "self-hosted delta"));
  await T("RES-03", ctx => trashAfterSync(ctx, "files", "file provider"));

  await T("RES-04", async ({ h, ok, dev }) => {
    const A = await dev("laptop"), B = await dev("phone");
    const ids = await A.ev(() => ({ x: createTask({ title: "Shared X", status: "next" }).id, y: createTask({ title: "Shared Y", status: "next" }).id }));
    await sync(A); await sync(B); await sync(A);
    // B edits X after A's last sync (A never sees it before trashing): a concurrent edit; Y's edit A has seen
    await B.ev(i => { const t = S.tasks[i.y]; t.title = "Y seen by laptop"; saveTask(t); }, ids);
    await sync(B); await sync(A);
    await B.ev(i => { const t = S.tasks[i.x]; t.title = "X edited on phone"; saveTask(t); }, ids);
    await sync(B);
    await A.ev(i => { trashTask(i.x, { silent: true }); trashTask(i.y, { silent: true }); }, ids);
    await sync(A); await sync(B); await sync(A);
    const xa = await local(A, "tasks", ids.x), xb = await local(B, "tasks", ids.x), ya = await local(A, "tasks", ids.y), yb = await local(B, "tasks", ids.y);
    ok(xa && !xa.deletedAt && xa.title === "X edited on phone" && xb && !xb.deletedAt, "a concurrent edit on another device survives the trash (window rule)");
    ok(ya && ya.deletedAt && yb && yb.deletedAt, "a task whose last edit the trashing device had seen stays trashed on both devices");
    ok((await serverRec(h, "tasks", ids.y)).deletedAt && !(await serverRec(h, "tasks", ids.x)).deletedAt, "the server agrees");
  });

  await T("RES-05", async ({ h, ok, dev }) => {
    const D = await dev("solo", "snapshot");
    const ids = await D.ev(() => ({ r: createTask({ title: "Restored", status: "next" }).id, g: createTask({ title: "Purged", status: "next" }).id }));
    await sync(D);
    await D.ev(i => { trashTask(i.r, { silent: true }); trashTask(i.g, { silent: true }); }, ids);
    await sync(D);
    await D.ev(i => { restoreTask(i.r); purgeTask(i.g); }, ids);
    await sync(D); await sync(D);
    const r = await local(D, "tasks", ids.r), g = await local(D, "tasks", ids.g);
    ok(r && !r.deletedAt && !(await serverRec(h, "tasks", ids.r)).deletedAt, "a task restored within 30 s of its trash stays live");
    ok(!g && !(await serverRec(h, "tasks", ids.g)), "a task purged from the trash within 30 s stays gone (device and server)");
    // purge straight after a trash, the server still holding the live copy
    const k = await D.ev(() => createTask({ title: "Trash then purge", status: "next" }).id);
    await sync(D);
    await D.ev(i => { trashTask(i, { silent: true }); purgeTask(i); }, k);
    await sync(D); await sync(D);
    ok(!(await local(D, "tasks", k)) && !(await serverRec(h, "tasks", k)), "trash then purge before the next sync: gone on the device and the server");
  });

  await T("RES-06", async ({ h, ok, dev }) => {
    const D = await dev("solo");
    const id = await D.ev(() => AFP.create({ title: "Short-lived page", body: "Hello" }).id);
    await sync(D); await sync(D);
    await D.ev(i => AFP.trash(i), id);
    await sync(D); await sync(D);
    const l = await local(D, "pages", id); const s = await serverRec(h, "pages", id);
    ok(l && l.deletedAt && s && s.deletedAt, "a page trashed within 30 s of a sync stays trashed (device and server)");
  });

  await T("RES-07", async ({ h, ok, dev }) => {
    const D = await dev("solo");
    const id = await D.ev(() => { const t = createTask({ title: "Items", status: "next" }); t.steps = [{ id: "sa", text: "A", done: false }, { id: "sb", text: "B", done: false }]; t.comments = [{ id: "c1", text: "hello", at: Date.now(), by: "me" }]; saveTask(t); return t.id; });
    await sync(D); await sync(D);
    await D.ev(i => { const t = S.tasks[i]; t.steps = t.steps.filter(s => s.id !== "sa"); t.comments = []; saveTask(t); }, id);
    await sync(D); await sync(D);
    const l = await local(D, "tasks", id), s = await serverRec(h, "tasks", id);
    ok(l.steps.map(x => x.id).join() === "sb" && s.steps.map(x => x.id).join() === "sb", "a checklist step removed within 30 s of a sync stays removed (device and server)");
    ok(!(l.comments || []).length && !(s.comments || []).length, "a comment removed within 30 s of a sync stays removed (device and server)");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failures`);
  if (fails.length) { fails.forEach(f => console.log("  " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
