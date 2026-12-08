/* Inbox mode across devices and server entry points, with the real Trellis Sync server (a child process: node
   server/src/server.js). CONTRACT.md "Inbox mode". Test ids IBXS-xx.
   IBXS-01 one device makes the Inbox a project and syncs: the other device follows (mode, module, tasks, quick add).
   IBXS-02 both devices switch to a project while offline and capture: after syncing, one Inbox project, every task in it,
           nothing lost or duplicated.
   IBXS-03 server captures (POST /v1/capture, e-mail in, REST POST /v1/tasks) land in the Inbox project; a switch back on
           one device while the other captured offline into the project: both converge on the Inbox status.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/inbox-sync.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "inbox-sync-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "inbox-sync-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_PUBLIC_URL: `http://127.0.0.1:${port}` });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  const api = (method, p, body, type = "application/json") => fetch(base + p, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": type }, body: body == null ? undefined : type === "application/json" ? JSON.stringify(body) : body }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }));
  return { base, api, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
async function device(h, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#inbox");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); }, [h.base, TOKEN, name]);
  return { p, ctx, name, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const sync = async D => { await D.ev(() => syncNow("selfhosted-web")); await settle(D); await D.p.waitForTimeout(1100); }; // + the reconcile delay
const state = D => D.ev(() => ({
  mode: typeof TrellisInbox === "object" ? TrellisInbox.mode() : "status",
  inboxProjects: Object.values(S.projects).filter(p => p.inbox === true && !p.deletedAt).map(p => p.id + ":" + p.status),
  tasks: Object.values(S.tasks).filter(t => !t.deletedAt).map(t => t.title + "|" + t.status + "|" + (t.projectId || "-")).sort(),
}));
const switchTo = (D, to) => D.ev(to => TrellisInbox.run(to), to);
const visitSettings = D => D.ev(() => { go("settings/general"); return lzJS("projects/inbox-project"); }); // Settings → General loads the module (also for a switch made offline)

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async name => { const D = await device(h, name); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await chromium.launch();

  await T("IBXS-01", async ({ ok, dev }) => {
    const A = await dev("A"), B = await dev("B"); await visitSettings(A);
    await A.ev(() => { createTask({ title: "Call Sam", status: "inbox" }); createTask({ title: "Buy milk", status: "inbox" }); });
    await sync(A); await sync(B);
    ok((await state(B)).tasks.join() === "Buy milk|inbox|-,Call Sam|inbox|-", "B has A's Inbox (status mode)");
    await switchTo(A, "project"); await sync(A); await sync(B);
    const b = await state(B);
    ok(b.mode === "project" && b.inboxProjects.join() === "inbox:active", "B follows: the Inbox is a project (its module loaded by itself) " + JSON.stringify(b));
    ok(b.tasks.join() === "Buy milk|inbox|inbox,Call Sam|inbox|inbox", "B: the tasks are in the Inbox project, still unprocessed");
    ok(await B.ev(() => { go("settings/general"); return document.querySelector('select[data-act-change="ibx-mode"]').value; }) === "project", "B's Settings show 'a project'");
    await B.ev(() => quickAdd("From B", { status: "inbox" })); await sync(B); await sync(A);
    ok((await state(A)).tasks.includes("From B|inbox|inbox"), "B's capture reaches A in the Inbox project");
  });

  await T("IBXS-02", async ({ ok, dev }) => {
    const A = await dev("A"), B = await dev("B"); await visitSettings(A); await visitSettings(B);
    await A.ev(() => createTask({ title: "Shared old", status: "inbox" })); await sync(A); await sync(B);
    await A.ctx.setOffline(true); await B.ctx.setOffline(true);
    await switchTo(A, "project"); await switchTo(B, "project");
    await A.ev(() => quickAdd("A offline", { status: "inbox" })); await B.ev(() => quickAdd("B offline", { status: "inbox" }));
    await A.ctx.setOffline(false); await B.ctx.setOffline(false);
    await sync(A); await sync(B); await sync(A);
    const a = await state(A), b = await state(B);
    const want = "A offline|inbox|inbox,B offline|inbox|inbox,Shared old|inbox|inbox";
    ok(a.tasks.join() === want && b.tasks.join() === want, "both devices: every task once, all in the Inbox project " + JSON.stringify([a.tasks, b.tasks]));
    ok(a.inboxProjects.join() === "inbox:active" && b.inboxProjects.join() === "inbox:active", "one Inbox project (the same id on both devices)");
  });

  await T("IBXS-03", async ({ h, ok, dev }) => {
    const A = await dev("A"), B = await dev("B"); await visitSettings(A);
    await switchTo(A, "project"); await sync(A); await sync(B);
    const cap = await h.api("POST", "/v1/capture", "Captured on the watch", "text/plain");
    ok(cap.status === 201 || cap.status === 200, "capture accepted " + cap.status);
    const rest = await h.api("POST", "/v1/tasks", { title: "From the REST API" });
    const em = await h.api("POST", "/v1/email-in");
    const mail = await fetch(h.base + em.json.email.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ Subject: "Mailed in", TextBody: "x", From: "a@example.com", MessageID: "m-1" }) });
    ok(mail.status === 201, "e-mail in accepted");
    const list = await h.api("GET", "/v1/tasks?projectId=inbox");
    const titles = (list.json.tasks || list.json.items || []).map(t => t.title).sort().join();
    ok(titles === "Captured on the watch,From the REST API,Mailed in", "server: captures land in the Inbox project: " + titles);
    await sync(A);
    { const a0 = (await state(A)).tasks; ok(["Captured on the watch|inbox|inbox", "Mailed in|inbox|inbox", "From the REST API|inbox|inbox"].every(x => a0.includes(x)), "A gets them in the Inbox project"); }
    ok(await h.api("DELETE", "/v1/projects/inbox").then(r => r.status) === 409, "the REST API refuses to delete the Inbox project");
    // A switches back while B captures into the project offline
    await B.ctx.setOffline(true);
    await B.ev(() => quickAdd("B offline capture", { status: "inbox" }));
    await switchTo(A, "status"); await sync(A);
    await B.ctx.setOffline(false); await sync(B); await sync(A);
    const a = await state(A), b = await state(B);
    ok(a.mode === "status" && b.mode === "status", "both devices: the Inbox is a status");
    ok(a.tasks.join() === b.tasks.join() && a.tasks.every(x => !/\|inbox$/.test(x)) && a.tasks.includes("B offline capture|inbox|-") && a.tasks.length === 4, "no task left in the hidden project, nothing lost: " + JSON.stringify(a.tasks));
    const c2 = await h.api("POST", "/v1/capture", "Status mode capture", "text/plain");
    const t2 = await h.api("GET", "/v1/tasks/" + (c2.json.id || (c2.json.task || {}).id));
    ok(t2.json && t2.json.status === "inbox" && !t2.json.projectId, "server capture in status mode: no project");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(async e => { console.error(e); try { await browser.close(); } catch (x) { /* closed */ } process.exit(1); });
