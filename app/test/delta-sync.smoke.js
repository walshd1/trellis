/* Delta sync in the browser (CONTRACT.md "Delta sync"; js/sync/sync-delta.js through syncNow, the selfhosted-web provider, the
   real Trellis Sync server as a child process: node server/src/server.js).
   DSS-01 two browser contexts: after the first syncs (snapshot exchanges: no log epoch yet), an edit travels by delta: only
          POST /v1/delta, a few hundred bytes each way for a one-field edit in a 300-task library (no PUT or GET of /v1/data),
          and the other device gets it; both hold the same records as the server; Settings → Sync shows what was saved
   DSS-02 a forced truncation (the server keeps 3 log entries): the device that was away falls back to the snapshot exchange,
          converges, and its next sync is a delta again
   DSS-03 with sync encryption on (the same passphrase on both): edits travel as sealed batches through the relay; the server
          holds nothing readable
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/delta-sync.smoke.js */
"use strict";
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "delta-smoke-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "delta-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" }, extra);
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** A device: its own browser context; every sync request it makes is recorded with its size. */
async function device(h, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  const wire = []; p.on("requestfinished", async rq => { const u = rq.url(); if (!/\/v1\/(delta|data)/.test(u)) return; let rb = 0; try { const res = await rq.response(); rb = res ? (await res.body()).length : 0; } catch (e) { rb = 0; } wire.push({ method: rq.method(), path: new URL(u).pathname, sent: (rq.postData() || "").length, received: rb }); });
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); }, [h.base, TOKEN, name]);
  return { p, ctx, name, wire, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const sync = async (D, pp) => { D.wire.length = 0; const r = await D.ev(pp => (pp ? SyncEnc.withPassphrase(pp, () => syncNow("selfhosted-web")) : syncNow("selfhosted-web")).then(x => ({ stats: x.stats, delta: x.delta || null }), e => ({ err: String((e && (e.message || e.code)) || e) })), pp || null); await settle(D); await D.p.waitForTimeout(150); if (r.err) throw new Error(D.name + ": sync failed: " + r.err); return r; };
const records = D => D.ev(() => { const o = {}; ["tasks", "projects", "pages"].forEach(c => { o[c] = {}; Object.keys(Store.all(c)).sort().forEach(id => { o[c][id] = JSON.parse(Store.committed(c, id) || "null"); }); }); return o; });
const stable = v => (Array.isArray(v) ? "[" + v.map(stable).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}" : JSON.stringify(v === undefined ? null : v));
const serverRecords = async h => { const g = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).json(); const o = {}; ["tasks", "projects", "pages"].forEach(c => { o[c] = g[c] || {}; }); return o; };

const T = async (id, fn, opts = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(opts.env || {}); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async name => { const D = await device(h, name); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await browserType.launch();
  await T("DSS-01", async ({ h, ok, dev }) => {
    const A = await dev("A"), B = await dev("B");
    await A.ev(() => { for (let i = 0; i < 300; i++) { const t = createTask({ title: "Delta task " + i, status: "next", notes: "Some notes for task " + i + ". ".repeat(20) }); saveTask(t); } });
    let r = await sync(A); ok(r.delta && r.delta.mode === "snapshot" && r.delta.fallback === "epoch", "the first sync is a snapshot exchange (no log epoch yet): " + JSON.stringify(r.delta && { mode: r.delta.mode, fallback: r.delta.fallback }));
    r = await sync(B); ok(r.delta && r.delta.mode === "snapshot", "so is the other device's");
    r = await sync(A); ok(r.delta && r.delta.mode === "delta", "then delta");
    const id = await A.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Delta task 42"); t.title = "Delta task 42 (edited)"; saveTask(t); return t.id; });
    r = await sync(A);
    const up = A.wire.filter(w => w.path === "/v1/delta"), full = A.wire.filter(w => w.path === "/v1/data");
    const sentA = up.reduce((x, w) => x + w.sent, 0), recvA = up.reduce((x, w) => x + w.received, 0);
    ok(r.delta.mode === "delta" && full.length === 0, `A's edit went by delta only (requests: ${A.wire.map(w => w.method + " " + w.path).join(", ")})`);
    ok(sentA < 2000 && recvA < 2000, `a one-field edit: ${sentA} bytes sent, ${recvA} received`);
    r = await sync(B);
    const sentB = B.wire.reduce((x, w) => x + w.sent, 0), recvB = B.wire.reduce((x, w) => x + w.received, 0);
    ok(B.wire.every(w => w.path === "/v1/delta") && recvB < 2000, `B got it by delta: ${sentB} bytes sent, ${recvB} received`);
    ok(await B.ev(id => S.tasks[id].title, id) === "Delta task 42 (edited)", "B has the edit");
    const snapBytes = JSON.stringify(await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).json()).length;
    ok(snapBytes > 50 * (sentA + recvA), `the snapshot it replaced is ${snapBytes} bytes`);
    const ra = await records(A), rb = await records(B), rs = await serverRecords(h);
    ok(stable(ra) === stable(rb) && stable(ra) === stable(rs), "both devices hold the server's records");
    const shown = await B.ev(() => { go("settings"); return new Promise(res => setTimeout(() => res(typeof pxSyncHTML === "function" ? pxSyncHTML() : ""), 50)); });
    ok(/Changes only: .* sent, .* saved/.test(shown), "Settings → Sync shows what the delta saved");
    ok((await A.ev(async () => (await TrellisCrdt.oplog.read()).length)) === 0, "A's op log is compacted once the server acknowledged it");
  });
  await T("DSS-02", async ({ h, ok, dev }) => {
    const A = await dev("A"), B = await dev("B");
    await A.ev(() => { const t = createTask({ title: "Shared", status: "next" }); saveTask(t); });
    await sync(A); await sync(B); await sync(A); await sync(B);
    // B goes away: no live channel. Once connected (within a few seconds, sooner or later depending on the machine), the
    // server's "changed" nudges made B sync in the background after each of A's syncs, so its vector never fell behind
    await B.p.route(/\/v1\/events/, r => r.abort()); await B.ev(() => W10D.disconnect());
    for (let i = 0; i < 5; i++) { await A.ev(i => { const t = createTask({ title: "Made while B was away " + i, status: "next" }); saveTask(t); }, i); const r = await sync(A); if (r.delta.mode !== "delta") throw new Error("A did not sync by delta"); }
    const r = await sync(B);
    ok(r.delta.mode === "snapshot" && r.delta.fallback === "truncated", "B's vector needs entries the server dropped: snapshot exchange (" + r.delta.fallback + ")");
    ok(B.wire.some(w => w.method === "PUT" && w.path === "/v1/data"), "B uploaded its snapshot");
    ok(await B.ev(() => Object.values(S.tasks).filter(t => /^Made while B was away/.test(t.title)).length) === 5, "B has everything");
    const again = await sync(B); ok(again.delta.mode === "delta", "the vector was reset: the next sync is a delta");
    await sync(A);
    const ra = await records(A), rb = await records(B), rs = await serverRecords(h);
    ok(stable(ra) === stable(rb) && stable(ra) === stable(rs), "both devices and the server converge");
  }, { env: { TRELLIS_SYNC_DELTA_MAX_ENTRIES: "3" } });
  await T("DSS-03", async ({ h, ok, dev }) => {
    const A = await dev("A"), B = await dev("B");
    for (const D of [A, B]) await D.ev(() => SyncEnc.enable("delta smoke passphrase"));
    await A.ev(() => { for (let i = 0; i < 20; i++) { const t = createTask({ title: "Secret task " + i, status: "next" }); saveTask(t); } });
    const PP = "delta smoke passphrase";
    await sync(A, PP); await sync(B, PP); await sync(A, PP); await sync(B, PP);
    ok(await B.ev(() => Object.values(S.tasks).some(t => t.title === "Secret task 7")), "B opened A's sealed data (and joined its salt)");
    const id = await B.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Secret task 7"); t.title = "Secret task 7 (edited)"; saveTask(t); return t.id; });
    let r = await sync(B, PP); ok(r.delta && r.delta.mode === "delta" && r.delta.enc && r.delta.pushed === 1, "B's edit went as one sealed batch: " + JSON.stringify({ mode: r.delta.mode, enc: r.delta.enc, pushed: r.delta.pushed }));
    ok(B.wire.every(w => w.path === "/v1/delta"), "by delta only");
    r = await sync(A, PP); ok(await A.ev(id => S.tasks[id].title, id) === "Secret task 7 (edited)", "A opened the batch");
    const ns = fs.readdirSync(h.dataDir).find(d => /^[0-9a-f]{64}$/.test(d));
    ok(["data.json", "delta.json"].every(f => !/Secret task/.test(fs.readFileSync(path.join(h.dataDir, ns, f), "utf8"))), "the server holds nothing readable");
    const ra = await records(A), rb = await records(B); ok(stable(ra) === stable(rb), "both devices hold the same records");
  });
  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
