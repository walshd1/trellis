/* Red team R13 in the browser: the live channel and the members screen of an end-to-end encrypted space against a hostile
   server (the real Trellis Sync server as a child process, behind a localhost proxy that rewrites its answers).
   R13S-01 (R13-08a) the server's hello says e2e:false: the member still posts only sealed live messages
   R13S-02 (R13-08b) plain presence, cursor, op and sync events, and peers in hello, written into an e2e space's stream by
           the server, are dropped (only sealed messages that open are taken)
   R13S-03 (R13-08c) when sealing fails (and the hello says e2e:false), nothing is sent (never the message in the clear)
   R13S-04 (R13-09) the server swaps two members' keys in its member list: the owner's members screen shows the roster's
           keys and fingerprints; "Remove" on Bo's row removes Bo's key (and the confirm names its fingerprint)
   R13S-05 a batch signed by a device that is not in the signed roster is spliced into the delta answer: the member
           drops it (its content ignored, its place passed) and keeps syncing, and its own data is intact
   Run: node app/test/e2e-spaces-hostile.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path"), http = require("http");
const { freePort, startSyncServer } = require("./sync-server-lib.js");
const { openServedApp } = require("./device-lib.js");
const APP_DIR = path.resolve(__dirname, "..");
const TOKENS = ["r13s-alice-0123456789abcdef01", "r13s-bob-0123456789abcdef0123", "r13s-carol-0123456789abcdef01"];
let n = 0; const fails = []; let browser;
const MODE = { downgrade: false, swap: null, posts: [], streams: [] };

async function startServer() {
  const real = await startSyncServer({ tmpPrefix: "r13-smoke-", env: { TRELLIS_SYNC_TOKENS: TOKENS.join(","), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" } });
  const up = real.base, port = real.port;
  // the hostile server: records live POSTs; rewrites hello (downgrade), the member list (swap); can write into streams
  const pport = await freePort();
  const proxy = http.createServer((req, res) => {
    // a hostile server signs its own rewrites (docs/SECURITY-MODEL.md 5h stops a network attacker, not the server): the
    // proxy plays one, so the devices meet it as a server without a key document (unpinned) and its edits stand in for its own
    if (req.url.startsWith("/.well-known/trellis-server-key")) { req.resume(); res.writeHead(404, { "content-type": "application/json" }); res.end('{"error":"not found"}'); return; }
    const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", () => {
      const body = Buffer.concat(chunks);
      if (req.method === "POST" && req.url.startsWith("/v1/live")) { try { MODE.posts.push(JSON.parse(body.toString())); } catch (e) { /* not JSON */ } }
      const pr = http.request(up + req.url, { method: req.method, headers: Object.assign({}, req.headers, { host: "127.0.0.1:" + port, "accept-encoding": "identity" }) }, r2 => {
        const live = req.method === "GET" && req.url.startsWith("/v1/live") && /event-stream/.test(r2.headers["content-type"] || "");
        const view = req.method === "GET" && /^\/v1\/spaces\/[A-Za-z0-9_-]+$/.test(req.url.split("?")[0]) && MODE.swap;
        // splice a batch from a device that is not in the signed roster into the delta answer, to prove one such batch
        // never stops the member's sync.
        const inject = req.method === "POST" && req.url.split("?")[0] === "/v1/delta" && MODE.injectBatch;
        if (inject) {
          const parts = []; r2.on("data", c => parts.push(c)); r2.on("end", () => {
            let text = Buffer.concat(parts).toString();
            try { const j = JSON.parse(text); if (Array.isArray(j.batches)) { j.batches.push(MODE.injectBatch); text = JSON.stringify(j); } } catch (e) { /* as it is */ }
            const h2 = Object.assign({}, r2.headers); delete h2["content-length"]; delete h2.etag; res.writeHead(r2.statusCode, h2); res.end(text);
          });
        } else if (live) {
          res.writeHead(r2.statusCode, r2.headers);
          MODE.streams.push(res); res.on("close", () => { MODE.streams = MODE.streams.filter(x => x !== res); });
          r2.on("data", c => { let s = c.toString(); if (MODE.downgrade) s = s.replace(/"e2e":true/g, '"e2e":false'); res.write(s); });
          r2.on("end", () => res.end());
        } else if (view) {
          const parts = []; r2.on("data", c => parts.push(c)); r2.on("end", () => {
            let text = Buffer.concat(parts).toString();
            try { const j = JSON.parse(text); const [a, b] = MODE.swap; (j.members || []).forEach(x => { if (x.kid === a) x.kid = b; else if (x.kid === b) x.kid = a; }); text = JSON.stringify(j); } catch (e) { /* as it is */ }
            const h2 = Object.assign({}, r2.headers); delete h2["content-length"]; delete h2.etag; res.writeHead(r2.statusCode, h2); res.end(text);
          });
        } else { res.writeHead(r2.statusCode, r2.headers); r2.pipe(res); }
      });
      pr.on("error", () => { try { res.writeHead(502); res.end(); } catch (e) { /* closed */ } });
      pr.end(body);
    });
  });
  await new Promise(r => proxy.listen(pport, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${pport}`, close: () => { proxy.close(); real.close(); } };
}
async function device(h, name, token) {
  const { ctx, p } = await openServedApp(browser, h.base);
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
async function openMembers(D, ws) { await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await D.p.waitForSelector("[data-spu]", { timeout: 10000 }); }
async function makeSpace(A) {
  await openMembers(A, null);
  await A.p.fill('form[data-form="spu-create"] input[name="name"]', "Sealed team");
  await A.p.check('form[data-form="spu-create"] input[name="e2e"]');
  await A.p.click('form[data-form="spu-create"] button.primary');
  await A.p.waitForFunction(() => TrellisSpaces.list().some(s => s.e2e && s.genesis), null, { timeout: 20000 });
  const ws = await A.ev(() => TrellisSpaces.list().find(s => s.e2e).wsId);
  await A.ev(ws => { closeModal(); OrgWs.switchTo(ws); saveTask(createTask({ title: "Merger plan", status: "next" })); }, ws);
  await spSync(A, ws);
  return ws;
}
async function inviteLink(D, ws, role, mode) {
  await openMembers(D, ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode);
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 15000 });
  return D.p.inputValue("#spu-link");
}
async function joinWith(D, link, ws) {
  await D.p.goto(link); await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && (s.status === "active" || s.status === "pending"); }, ws, { timeout: 20000 });
}
/** a member joined by link and let in by the owner's device (the owner reads the space: its maintain adds it) */
async function linkMember(A, D, ws) {
  const link = await inviteLink(A, ws, "editor", "link"); await joinWith(D, link, ws);
  for (let i = 0; i < 40; i++) {
    await A.ev(ws => TrellisSpaces.refresh(ws).then(() => new Promise(r => setTimeout(r, 150))), ws);
    const st = await D.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.refresh(true)).then(s => TrellisSpaces.e2eOf(ws).then(h => h.me()).then(me => s.role(me.kid))), ws);
    if (st === "editor") break;
  }
  await spSync(D, ws);
}
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = []; MODE.downgrade = false; MODE.swap = null; MODE.posts = []; MODE.injectBatch = null;
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token) => { const D = await device(h, name, token); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};
const liveOn = (D, ws) => D.ev(ws => { closeModal(); OrgWs.switchTo(ws); TrellisSpaces.test.noLive = false; return TrellisSpaces.loadLive(); }, ws);
const waitLive = async (D, ws) => { for (let i = 0; i < 80; i++) { if (await D.ev(ws => TrellisLive.isLive ? TrellisLive.isLive(ws) : TrellisLive.state(ws) === "live", ws)) return true; await D.p.waitForTimeout(150); } return false; };

(async () => {
  browser = await chromium.launch();
  try {
    await T("R13S-01", async ({ ok, dev }) => {
      const A = await dev("Alice", TOKENS[0]), C = await dev("Carol", TOKENS[2]);
      const ws = await makeSpace(A); await linkMember(A, C, ws);
      MODE.downgrade = true; MODE.posts = [];
      await liveOn(C, ws); ok(await waitLive(C, ws), "the stream is up (hello said e2e:false)");
      ok(await C.ev(ws => TrellisLive.e2e(ws), ws) === true, "the device keeps its own record: the space is end-to-end encrypted");
      const tid = await C.ev(ws => Object.values(Store.all("tasks")).find(t => t.workspaceId === ws).id, ws);
      await C.ev(id => openDrawer(id), tid);
      for (let i = 0; i < 60 && !MODE.posts.length; i++) { await C.p.waitForTimeout(150); await C.ev(() => TrellisLive.test && TrellisLive.test.tick ? TrellisLive.test.tick() : null).catch(() => {}); }
      ok(MODE.posts.length > 0, "the member posted live messages (" + MODE.posts.length + ")");
      ok(MODE.posts.every(m => m.kind === "sealed" && typeof m.data === "string" && !("view" in m) && !("rec" in m)), "every post is sealed: " + JSON.stringify(MODE.posts.map(m => m.kind)));
    });
    await T("R13S-02", async ({ ok, dev }) => {
      const A = await dev("Alice", TOKENS[0]), C = await dev("Carol", TOKENS[2]);
      const ws = await makeSpace(A); await linkMember(A, C, ws);
      const aS = await A.ev(ws => TrellisSpaces.get(ws), ws);
      await liveOn(C, ws); ok(await waitLive(C, ws), "the stream is up");
      await C.ev(() => { window.__ops = 0; window.__syncs = 0; TrellisLive.onOp(() => { window.__ops++; }); TrellisLive.onSync(() => { window.__syncs++; }); });
      const tid = await C.ev(ws => Object.values(Store.all("tasks")).find(t => t.workspaceId === ws).id, ws);
      const forged = { member: aS.memberId, name: "Alice", tab: "zz", on: true, view: "forged-by-server", rec: { coll: "tasks", id: tid }, at: Date.now() };
      const w = s => MODE.streams.forEach(r => r.write(s));
      w("event: presence\ndata: " + JSON.stringify(forged) + "\n\n");
      w("event: cursor\ndata: " + JSON.stringify(Object.assign({}, forged, { field: "body", a: { b: "hx", i: 0, o: 0 } })) + "\n\n");
      w("event: op\ndata: " + JSON.stringify({ member: aS.memberId, tab: "zz", rec: { coll: "tasks", id: tid }, field: "notes", ops: [] }) + "\n\n");
      w("event: sync\ndata: " + JSON.stringify({ member: aS.memberId, tab: "zz", rec: { coll: "tasks", id: tid } }) + "\n\n");
      w("event: hello\ndata: " + JSON.stringify({ me: "x", e2e: false, peers: [Object.assign({}, forged, { view: "hello-forged" })], cursors: [] }) + "\n\n");
      await C.p.waitForTimeout(600);
      const peers = await C.ev(ws => TrellisLive.peers(ws), ws);
      ok(!peers.some(p => /forged/.test(p.view || (p.presence && p.presence.view) || "")), "no forged presence among the peers: " + JSON.stringify(peers));
      ok(await C.ev(() => window.__ops + window.__syncs) === 0, "no plain op or sync reached the editor hooks");
    });
    await T("R13S-03", async ({ ok, dev }) => {
      const A = await dev("Alice", TOKENS[0]);
      const ws = await makeSpace(A);
      MODE.downgrade = true; // (and the server's hello says e2e:false)
      await liveOn(A, ws); ok(await waitLive(A, ws), "the stream is up");
      MODE.posts = [];
      await A.ev(() => { TrellisSpaces.e2eSeal = () => Promise.reject(new Error("no key")); });
      const r = await A.ev(ws => TrellisLive.send(ws, { kind: "presence", view: "secret-view", rec: null }), ws);
      await A.p.waitForTimeout(300);
      ok(r === false, "send reports nothing sent");
      ok(!MODE.posts.some(m => m.kind !== "sealed"), "nothing posted in the clear: " + JSON.stringify(MODE.posts));
    });
    await T("R13S-04", async ({ ok, dev }) => {
      const A = await dev("Alice", TOKENS[0]), B = await dev("Bo", TOKENS[1]), C = await dev("Ann", TOKENS[2]);
      const ws = await makeSpace(A); await linkMember(A, B, ws); await linkMember(A, C, ws);
      const kb = await B.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.me()).then(m => m.kid), ws), kc = await C.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.me()).then(m => m.kid), ws);
      MODE.swap = [kb, kc];
      await openMembers(A, ws); await A.p.waitForSelector("[data-spu-roster]", { timeout: 15000 });
      const rows = await A.p.$$eval("[data-spu-roster] tr", trs => trs.map(t => ({ kid: t.dataset.kid, text: t.textContent })));
      const fp = k => k.match(/.{1,5}/g).join(" ");
      ok(rows.some(r => r.kid === kb && r.text.includes("Bo") && r.text.includes(fp(kb))), "Bo's row is Bo's roster key, with its fingerprint");
      ok(rows.some(r => r.kid === kc && r.text.includes("Ann") && r.text.includes(fp(kc))), "Ann's row is Ann's roster key");
      await A.p.click(`[data-spu-roster] tr[data-kid="${kb}"] button[data-act="spu-remove"]`);
      await A.p.waitForFunction(k => { const b = document.querySelector(`[data-spu-roster] tr[data-kid="${k}"] button[data-act="spu-remove"]`); return b && b.textContent.includes(k.slice(0, 5)); }, kb, { timeout: 5000 });
      ok(true, "the confirm step names the key's fingerprint");
      await A.p.click(`[data-spu-roster] tr[data-kid="${kb}"] button[data-act="spu-remove"]`);
      await A.p.waitForFunction(k => !document.querySelector(`[data-spu-roster] tr[data-kid="${k}"]`), kb, { timeout: 20000 });
      const st = await A.ev(([ws, kb, kc]) => TrellisSpaces.e2eOf(ws).then(h => h.refresh(true)).then(s => [s.member(kb).status, s.member(kc).status, s.epoch, !!s.wrapFor(kb, s.epoch)]), [ws, kb, kc]);
      ok(st[0] === "removed" && st[1] === "active", "Bo's key is removed, Ann's stays: " + JSON.stringify(st));
      ok(st[2] === 2 && st[3] === false, "the new epoch is not wrapped to Bo");
    });
    await T("R13S-05", async ({ ok, dev }) => {
      const A = await dev("Ann", TOKENS[0]);
      const ws = await makeSpace(A);
      const sid = await A.ev(ws => TrellisSpaces.get(ws).spaceId, ws);
      // a shape-valid v4 batch signed by a kid that is not in the signed roster: the channel rejects it as an unknown
      // signer, and openBatch drops it (content dropped, its position taken) rather than letting it stop the sync.
      MODE.injectBatch = { format: "trellis-sync-enc", v: 4, ch: "space:" + sid, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "c2VhbGVk", node: "atk1node", seq: 1, kid: "aaaaaaaaaaaaaaaaaaaaaaaaaa", sig: "a".repeat(43) };
      let threw = false;
      for (let i = 0; i < 3; i++) { try { await spSync(A, ws); } catch (e) { threw = true; } }
      ok(!threw, "the member keeps syncing despite a batch from a device not in the roster");
      const safe = await A.ev(ws => Object.values(Store.all("tasks")).some(t => t.workspaceId === ws && /Merger/.test(t.title || "")), ws);
      ok(safe, "the member's own data is intact");
    });
  } finally { await browser.close(); }
  console.log(fails.length ? `\ne2e-spaces-hostile.smoke.js: ${fails.length} failed\n` + fails.join("\n") : `\ne2e-spaces-hostile.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
