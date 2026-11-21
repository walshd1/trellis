/* Red-team round-10 fixes in the browser (js/docs-publish.js, js/spaces.js; the real Trellis Sync server as a child process
   with TRELLIS_SYNC_SPACES=1 serving the app). Every test failed before its fix.
   R10S-01 (R10-01) a viewer's personal saved-filter view never carries the space's tasks: published from Personal it holds
           personal tasks only; with the space's workspace open a teammate's synced task does not re-upload it, the header
           has no Share, a direct publish is refused with a notice and nothing changes on the server; back in Personal the
           copy updates with personal tasks only.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/r10.smoke.js   (ONLY=R10S-01,… runs some) */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "r10fix-alice-0123456789abcdef01", TOKEN_B = "r10fix-bob-0123456789abcdef0123";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "r10-smoke-"));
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


const pubText = async url => { const r = await fetch(url); return r.ok ? r.text() : ""; };

(async () => {
  browser = await chromium.launch();

  await T("R10S-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Secret team");
    await A.ev(() => { const p = createProject({ name: "Confidential" }); saveTask(createTask({ title: "SECRET-merger", status: "next", projectId: p.id })); });
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "viewer", "link"), ws);
    await spSync(B, ws);
    // Bob publishes a personal saved filter from Personal
    const fid = await B.ev(() => { saveTask(createTask({ title: "bob-personal-task", status: "next" })); const f = { id: newId(), name: "Personal next", query: "status:next" }; S.settings.filters = (S.settings.filters || []).concat([f]); saveSettings(); return f.id; });
    const it = await B.ev(fid => DXP.publish("view:filter:" + fid).then(x => ({ url: x.url }), e => ({ err: e.message })), fid);
    ok(!!it.url, "a personal saved filter publishes from Personal: " + JSON.stringify(it));
    const h0 = await pubText(it.url);
    ok(/bob-personal-task/.test(h0) && !/SECRET/.test(h0), "the copy holds the personal task only");
    // Bob opens the space; Alice adds a space task; the sync brings it in: no re-upload
    await B.ev(() => { DXP.test.autoDelay = 150; });
    await B.ev(ws => OrgWs.switchTo(ws), ws);
    const n0 = await B.ev(() => DXP.autoUpdates || 0);
    await A.ev(() => { saveTask(createTask({ title: "SECRET-q3-numbers", status: "next" })); });
    await spSync(A, ws); await spSync(B, ws);
    await B.p.waitForTimeout(1200);
    const h1 = await pubText(it.url);
    ok(!/SECRET/.test(h1) && /bob-personal-task/.test(h1), "with the space open, a teammate's synced task does not reach the public copy");
    ok((await B.ev(() => DXP.autoUpdates || 0)) === n0, "and nothing was re-uploaded");
    ok((await B.ev(fid => DXP.docFor("view:filter:" + fid).doc.rows.length, fid)) === 0, "the copy built inside the space leaves the space's tasks out");
    // the saved-filter header inside the space: no Share
    await B.ev(fid => go("filter-" + fid), fid);
    await B.p.waitForSelector("#viewBody .pj-actions, #viewHead .pj-actions", { timeout: 10000 }); await B.p.waitForTimeout(200);
    ok(!(await B.p.$(".dxp-share")), "the saved-filter header has no Share inside the space");
    // a direct publish inside the space is refused with a notice; nothing changes on the server
    const r = await B.ev(fid => DXP.publish("view:filter:" + fid).then(x => ({ url: x && x.url }), e => ({ err: e.message, cross: !!e.cross })), fid);
    ok(r.cross && /personal tasks only/.test(r.err), "a direct publish inside the space is refused: " + JSON.stringify(r));
    ok(await B.ev(() => [...document.querySelectorAll("#toasts .toast")].some(t => /personal tasks only/.test(t.textContent))), "with a notice");
    const fresh = await B.ev(() => { const f = { id: newId(), name: "In space", query: "status:next" }; S.settings.filters = (S.settings.filters || []).concat([f]); saveSettings(); return f.id; });
    const r2 = await B.ev(fid => DXP.publish("view:filter:" + fid).then(x => ({ url: x && x.url }), e => ({ err: e.message })), fresh);
    ok(!r2.url, "a new saved filter made inside the space is refused too");
    const list = await api(h, "GET", "/v1/publish", TOKEN_B);
    ok(list.json.items.length === 1 && !(await pubText(it.url)).includes("SECRET"), "the server holds only the first copy, without the space's tasks");
    // the dialog says why
    await B.ev(fid => DXP.open("view:filter:" + fid), fid);
    await B.p.waitForSelector("#modalWrap .dxp", { timeout: 5000 });
    ok(await B.ev(() => !document.querySelector('#modalWrap [data-act="dxp-publish"],#modalWrap [data-act="dxp-update"]') && /personal tasks only/.test(document.querySelector("#modalWrap .dxp").textContent)), "the Share dialog offers no Publish / Update inside the space and says why");
    await B.ev(() => closeModal());
    // touches(): a space task op is not a change of the personal copy
    ok(await B.ev(([fid, ws]) => { const m = DXP.mine(); return !!m["view:filter:" + fid] && !m["view:filter:" + fid].ws; }, [fid, ws]), "the copy is remembered as personal");
    // back in Personal: personal changes update the copy, with personal tasks only
    await B.ev(() => OrgWs.switchTo("default"));
    await B.ev(() => { saveTask(createTask({ title: "bob-second", status: "next" })); });
    await B.p.waitForTimeout(1200);
    const h2 = await pubText(it.url);
    ok(/bob-second/.test(h2) && !/SECRET/.test(h2), "back in Personal the copy updates with personal tasks only");
    // the server cannot verify a client-built copy (best-effort, documented): an unmappable ref is accepted
    const raw = await api(h, "POST", "/v1/publish", TOKEN_B, { kind: "view", ref: "view:filter:x", title: "t", doc: { columns: ["Task"], rows: [["row"]] } });
    ok(raw.status === 201, "the server accepts a client-built view copy (the client enforces): HTTP " + raw.status);
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
