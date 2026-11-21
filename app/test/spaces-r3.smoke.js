/* Round-3 audit fixes for shared spaces in the browser (docs/benchmarks/FULL-PLANE.md and FULL-ANYTYPE.md, "Round-3 fixes";
   js/docs-publish.js, js/spaces.js, js/spaces-ui.js; the real Trellis Sync server as a child process with
   TRELLIS_SYNC_SPACES=1 serving the app). Every test failed before its fix.
   R3S-01 (Plane bug 1) an editor with a personal server token of their own cannot publish the space's project view: no
          Share control, the publish call is refused on the device, nothing lands on any server; the owner publishes it
          into the space's namespace (not her personal one) and the public page shows the space's item.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/spaces-r3.smoke.js   (ONLY=R3S-01,… runs some) */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "spaces-r3-alice-0123456789abcdef", TOKEN_B = "spaces-r3-bob-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "spaces-r3-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, extra);
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** A person's browser: their own context and personal sync server token. */
async function device(h, name, token, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm, live]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = !live; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name, !!o.live]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncP = async D => { const r = await D.ev(() => syncNow("selfhosted-web").then(x => ({ delta: x.delta || null }), e => ({ err: String((e && (e.message || e.code)) || e) }))); await settle(D); if (r.err) throw new Error(D.name + ": personal sync failed: " + r.err); return r; };
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const tokenOf = (D, ws) => D.ev(ws => TrellisVault.peek("space:" + ws), ws);
const api = async (h, method, p, token, body) => { const r = await fetch(h.base + p, { method, headers: Object.assign({ Authorization: "Bearer " + token }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); let json = null; try { json = await r.json(); } catch (e) { json = null; } return { status: r.status, json }; };

/** The owner's members screen: make an invite link (role, mode) and read it from the page. */
async function inviteLink(D, ws, role, mode) {
  await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode);
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 10000 });
  const link = await D.p.inputValue("#spu-link");
  await D.ev(() => closeModal());
  return link;
}
/** Open a #join= link in D's page and join. */
async function joinWith(D, link, ws) {
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && (s.status === "active" || s.status === "pending"); }, ws, { timeout: 15000 });
  await D.ev(() => closeModal());
}

const T = async (id, fn, opts = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(opts.env || {}); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token, o) => { const D = await device(h, name, token, o); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};
/** Owner A with a space: returns its workspace id (the space workspace is open on A). */
async function ownerWithSpace(A, name) {
  const ws = await A.ev(nm => TrellisSpaces.create({ name: nm }).then(r => r.wsId), name);
  await A.ev(ws => OrgWs.switchTo(ws), ws);
  return ws;
}

(async () => {
  browser = await chromium.launch();

  await T("R3S-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Mobile app");
    const pid = await A.ev(() => { const p = createProject({ name: "Mobile app v2" }); const t = createTask({ title: "Login screen", status: "next", projectId: p.id }); saveTask(t); return p.id; });
    ok(await A.ev(([pid, ws]) => S.projects[pid].workspaceId === ws, [pid, ws]), "the project belongs to the space");
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor", "link"), ws);
    await spSync(B, ws); await syncP(B);
    await B.ev(ws => OrgWs.switchTo(ws), ws);
    await B.ev(pid => go("project-" + pid), pid);
    await B.p.waitForSelector("#viewHead .pj-actions, #viewBody .pj-actions", { timeout: 10000 });
    ok(await B.ev(pid => !!S.projects[pid] && Object.values(S.tasks).some(t => t.title === "Login screen"), pid), "Bob (editor) has the space's project and its item");
    ok(!(await B.p.$(".dxp-share")), "no Share button on the space project's header for an editor");
    // the auditor's path: the publish call itself, with Bob's own personal server and token configured
    const r = await B.ev(pid => DXP.publish("view:project:" + pid).then(it => ({ url: it && it.url }), e => ({ err: e.message, denied: !!e.denied })), pid);
    ok(!r.url && r.denied, "the publish call is refused on Bob's device: " + JSON.stringify(r));
    await B.ev(pid => DXP.open("view:project:" + pid), pid);
    await B.p.waitForSelector("#modalWrap .dxp", { timeout: 5000 });
    const dlg = await B.ev(() => ({ note: (document.querySelector("#modalWrap .dxp-admins") || {}).textContent || "", publish: !!document.querySelector('#modalWrap [data-act="dxp-publish"]') }));
    ok(/Only admins of Mobile app/.test(dlg.note) && !dlg.publish, "the Share dialog says only admins publish and has no Publish button: " + JSON.stringify(dlg));
    await B.ev(() => closeModal());
    const pg = await B.ev(() => { const p = AFP.create({ title: "Space notes", body: "Hello" }); return p.id; });
    ok(await B.ev(pg => !AFP.moreItems.map(f => f(AFP.get(pg), (a, i, l) => `<button data-act="${a}" data-v="${pg}">${l}</button>`)).join("").includes("dxp-open"), pg), "no Share and publish… in a space page's More menu for an editor");
    const pB = await api(h, "GET", "/v1/publish", TOKEN_B);
    ok(pB.status === 200 && pB.json.items.length === 0, "nothing was published in Bob's personal namespace");
    // the owner publishes from the app: the space's member token and namespace
    await A.ev(pid => go("project-" + pid), pid);
    await A.p.waitForSelector(".dxp-share", { timeout: 10000 });
    const it = await A.ev(pid => DXP.publish("view:project:" + pid).then(x => ({ url: x.url }), e => ({ err: e.message })), pid);
    ok(!!it.url, "the owner publishes the space's project view: " + JSON.stringify(it));
    const tokA = await tokenOf(A, ws);
    const inSpace = await api(h, "GET", "/v1/publish", tokA), inPersonal = await api(h, "GET", "/v1/publish", TOKEN_A);
    ok(inSpace.json.items.length === 1 && inPersonal.json.items.length === 0, "the copy is in the space's namespace, not the owner's personal one: " + JSON.stringify([inSpace.json.items.length, inPersonal.json.items.length]));
    const html = await (await fetch(it.url)).text();
    ok(/Login screen/.test(html), "the public page shows the space's item");
    ok((await api(h, "GET", "/v1/publish", await tokenOf(B, ws))).status === 403, "Bob's member token still cannot list the space's published items");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
