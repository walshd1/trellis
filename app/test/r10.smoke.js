/* Red-team round-10 fixes in the browser (js/notes/docs-publish.js, js/spaces/spaces.js; the real Trellis Sync server as a child process
   with TRELLIS_SYNC_SPACES=1 serving the app). Every test failed before its fix.
   R10S-01 (R10-01) a viewer's personal saved-filter view never carries the space's tasks: published from Personal it holds
           personal tasks only; with the space's workspace open a teammate's synced task does not re-upload it, the header
           has no Share, a direct publish is refused with a notice and nothing changes on the server; back in Personal the
           copy updates with personal tasks only.
   R10S-05 (R10-05) a commenter cannot type into modal editors of a space page (the Peek view) nor into an embedded space
           page shown in a personal page (the record decides); the comment box stays usable; promoted to editor, the same
           open Peek takes typing at once.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/r10.smoke.js   (ONLY=R10S-01,… runs some) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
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
    ok((await B.ev(fid => DXP.mayPublish("view:filter:" + fid), fid)) === false, "mayPublish is false for it inside the space");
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

  await T("R10S-05", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), V = await dev("Vic", TOKEN_B);
    const ws = await ownerWithSpace(A, "Docs");
    const { p: pid, t: tid, j: pjid } = await A.ev(() => { const j = createProject({ name: "Launch", notes: "Plan" }); const t = createTask({ title: "Review", status: "next" }); saveTask(t); const p = AFP.create({ title: "Spec", body: "Original text" }); W9P.flush(); return { p: p.id, t: t.id, j: j.id }; });
    await spSync(A, ws);
    await joinWith(V, await inviteLink(A, ws, "commenter", "link"), ws);
    await spSync(V, ws); await V.ev(ws => OrgWs.switchTo(ws), ws);
    const PEEK = "#modalWrap .dxr-peek-b [contenteditable=true]";
    const typePeek = async txt => { await V.ev(pid => DocsR2.peek(pid), pid); await V.p.waitForSelector(PEEK, { timeout: 10000 }); await V.p.click(PEEK); await V.p.keyboard.press("End"); await V.p.keyboard.type(txt, { delay: 5 }); await V.p.waitForTimeout(500); return V.ev(([sel, pid]) => ({ dom: document.querySelector(sel).innerText, store: (W9P.flush(), AFP.get(pid).body) }), [PEEK, pid]); };
    const r = await typePeek(" PEEK-TYPED");
    ok(!/PEEK-TYPED/.test(r.dom) && r.store === "Original text", "a commenter's typing in the Peek view of a space page changes nothing: " + JSON.stringify(r));
    await V.ev(() => closeModal());
    // a synced embed of the space page, in a PERSONAL page, opened from Personal: the record decides, not the open workspace
    await V.ev(() => OrgWs.switchTo("default")); await V.p.waitForTimeout(300);
    const host = await V.ev(pid => { const p = AFP.create({ title: "Mine", body: "My notes" }); W9P.flush(); return p.id; }, pid);
    await V.ev(() => { const el = document.createElement("div"); el.id = "r10host"; el.innerHTML = '<div class="w11n-embed" data-w11n-src=""><div class="w11n-emb-b"><div class="dxr-synced"></div></div></div><div class="dxr-peek" data-pid=""><div class="r10pers"></div></div>'; el.style.cssText = "position:fixed;top:80px;left:300px;width:400px;z-index:99999;background:#fff"; document.body.appendChild(el); });
    await V.ev(([pid, host]) => { const e = document.querySelector("#r10host .w11n-embed"); e.dataset.w11nSrc = pid; AFE.mount(e.querySelector(".dxr-synced"), { value: "Original text" }); const q = document.querySelector("#r10host .dxr-peek"); q.dataset.pid = host; AFE.mount(q.querySelector(".r10pers"), { value: "My notes" }); }, [pid, host]);
    const typeIn = async (sel, txt) => { const s = `#r10host ${sel} [contenteditable=true]`; await V.p.click(s); await V.p.keyboard.press("End"); await V.p.keyboard.type(txt, { delay: 5 }); return V.ev(s => document.querySelector(s).innerText, s); };
    ok(!/EMB/.test(await typeIn(".w11n-embed", " EMB")), "an embedded space page in a personal page is read-only for a commenter");
    ok(/MINE/.test(await typeIn(".dxr-peek", " MINE")), "a personal page's editor in the same place takes typing");
    await V.ev(() => document.getElementById("r10host").remove());
    await V.ev(ws => OrgWs.switchTo(ws), ws); await V.p.waitForTimeout(300);
    // the project dialog of a space project: its notes take no typing
    await V.ev(id => ACT["edit-project"]({ dataset: { id } }), pjid);
    await V.p.waitForSelector(`#modalWrap form[data-form="pj-project"] textarea[name="notes"]`, { timeout: 10000 });
    await V.p.click(`#modalWrap form[data-form="pj-project"] textarea[name="notes"]`); await V.p.keyboard.press("End"); await V.p.keyboard.type(" NOTE", { delay: 5 });
    ok((await V.ev(() => document.querySelector(`#modalWrap form[data-form="pj-project"] textarea[name="notes"]`).value)) === "Plan", "the project dialog's notes of a space project take no typing from a commenter");
    await V.ev(() => closeModal());
    // the comment box stays usable for the commenter
    await V.ev(id => { go("next"); openDrawer(id); }, tid);
    await V.p.waitForSelector("#drawer #d-cmt", { timeout: 10000 });
    await V.p.click("#drawer #d-cmt"); await V.p.keyboard.type("Fine by me", { delay: 5 });
    ok(await V.ev(() => /Fine by me/.test(document.querySelector("#drawer #d-cmt").value || document.querySelector("#drawer #d-cmt").textContent)), "the commenter's comment box takes typing");
    await V.ev(() => closeDrawer());
    // promoted to editor: the Peek takes typing at once (no reload, no new mount)
    await V.ev(pid => DocsR2.peek(pid), pid); await V.p.waitForSelector(PEEK, { timeout: 10000 });
    const vid = await V.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    await api(h, "POST", `/v1/spaces/${ws.slice(2)}/members/${vid}`, await tokenOf(A, ws), { role: "editor" });
    await V.ev(ws => { TrellisSpaces.test.roleMs = 0; return TrellisSpaces.sync(ws); }, ws);
    for (let i = 0; i < 50 && (await V.ev(ws => TrellisSpaces.get(ws).role, ws)) !== "editor"; i++) await V.p.waitForTimeout(100);
    await V.p.click(PEEK); await V.p.keyboard.press("End"); await V.p.keyboard.type(" EDITED", { delay: 5 }); await V.p.waitForTimeout(600);
    ok(/EDITED/.test(await V.ev(pid => (W9P.flush(), AFP.get(pid).body), pid)), "the promoted member's typing in the open Peek is saved");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
