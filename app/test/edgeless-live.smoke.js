/* Whiteboard presence in an end-to-end encrypted shared space (docs/P2P-MULTIUSER-PLAN.md step S9; CONTRACT.md "Live
   channel"; js/spaces/live-board.js on top of js/spaces/live.js and js/spaces/spaces-e2e.js; the real Trellis Sync server as a child process
   with TRELLIS_SYNC_SPACES=1 serving the app).
   ELV-01 two browsers on one board of an e2e space: js/spaces/live-board.js loads only once the board opens; B's pointer shows
          on A's board at the board point under B's mouse, and stays right when B pans, when B zooms and when A pans and
          zooms; B's selection shows as an outline around the element on A's board; a pointer outside A's visible board
          shows as a disc at the board's edge; B's sends stay under 20 a second; when B leaves the board its pointer and
          outline go; every live message either browser posted is sealed and none carries a coordinate, an element id,
          the page id or a name in the clear; a stream opened with a member token gets no cursor or presence from the
          server.
   ELV-02 a hidden tab's pointer goes and the board heartbeat does not bring it back; a member whose tab goes away without
          a word (the browser closed): its pointer goes from the others' boards once it is stale (js/spaces/live-board.js STALE_MS).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/edgeless-live.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "edg-live-alice-0123456789abcdef", TOKEN_B = "edg-live-bob-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edg-live-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
async function device(h, name, token) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  p.posts = []; p.on("request", r => { if (r.url().endsWith("/v1/live") && r.method() === "POST") p.posts.push({ at: Date.now(), body: r.postData() || "" }); });
  p.scripts = []; p.on("request", r => { if (/\/js\/spaces\/live-board\.js$/.test(r.url())) p.scripts.push(r.url()); });
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(() => Lazy.load("whiteboard")); // the canvas is a Lazy group
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
async function openMembers(D, ws) { await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await D.p.waitForSelector("[data-spu]", { timeout: 10000 }); }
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
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && s.status === "active"; }, ws, { timeout: 20000 });
}
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token) => { const D = await device(h, name, token); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};
const ELS = [
  { id: "elvBox1", type: "shape", kind: "rect", x: 100, y: 100, w: 160, h: 90, style: { fill: "white", stroke: "black", sw: 2 } },
  { id: "elvBox2", type: "shape", kind: "ellipse", x: 420, y: 160, w: 120, h: 120, style: { fill: "white", stroke: "black", sw: 2 } },
];
/** Owner A with an e2e space holding a board, editor B joined by link and in the signed roster; both on the board, live. */
async function boardPair(dev) {
  const A = await dev("Alice Board", TOKEN_A), B = await dev("Bob Board", TOKEN_B);
  await openMembers(A, null);
  await A.p.fill('form[data-form="spu-create"] input[name="name"]', "Sealed boards");
  await A.p.check('form[data-form="spu-create"] input[name="e2e"]');
  await A.p.click('form[data-form="spu-create"] button.primary');
  await A.p.waitForFunction(() => TrellisSpaces.list().some(s => s.e2e && s.genesis), null, { timeout: 20000 });
  const ws = await A.ev(() => TrellisSpaces.list().find(s => s.e2e).wsId);
  const pid = await A.ev(([ws, els]) => { closeModal && closeModal(); OrgWs.switchTo(ws); const id = AFP.create({ title: "Sealed board", body: "", workspaceId: ws }).id; AFP.update(id, { mode: "edgeless", edgeless: els }); return id; }, [ws, ELS]);
  await spSync(A, ws);
  await joinWith(B, await inviteLink(A, ws, "editor", "link"), ws);
  await A.ev(ws => TrellisSpaces.refresh(ws), ws); // the owner's device checks B's join proof and adds it to the roster
  let inRoster = false;
  for (let i = 0; i < 60 && !inRoster; i++) { await A.p.waitForTimeout(100); inRoster = await B.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.refresh(true)).then(() => TrellisSpaces.e2eOf(ws)).then(h => h.me().then(me => h.roster().role(me.kid) === "editor")), ws); if (!inRoster && i % 10 === 9) await A.ev(ws => TrellisSpaces.refresh(ws), ws); }
  if (!inRoster) throw new Error("B never reached the roster");
  await spSync(B, ws); await spSync(A, ws);
  for (const D of [A, B]) {
    await D.ev(([ws, pid]) => { closeModal && closeModal(); OrgWs.switchTo(ws); TrellisSpaces.test.noLive = false; TrellisSpaces.loadLive(); go("page-" + pid); }, [ws, pid]);
    await D.p.waitForFunction(ws => typeof TrellisLive === "object" && TrellisLive && TrellisLive.state(ws) === "live", ws, { timeout: 15000 });
  }
  for (const D of [A, B]) {
    await D.p.waitForSelector("#viewBody .edg-svg", { timeout: 15000 });
    await D.p.waitForFunction(() => !!(TrellisLive.board && Edgeless.state), null, { timeout: 15000 });
  }
  const mb = await B.ev(ws => TrellisSpaces.get(ws).memberId, ws);
  return { A, B, ws, pid, mb };
}
/** B's world point under its mouse at svg-relative (sx, sy). */
const worldAt = (D, sx, sy) => D.ev(([sx, sy]) => Edgeless._.G.toWorld(Edgeless.state.view, sx, sy), [sx, sy]);
/** Where A draws B's pointer, and where the board point (x, y) is on A's screen. */
const ptrOn = (A, mb, x, y) => A.ev(([mb, x, y]) => {
  const el = document.querySelector(`.live-ptr[data-live-member="${mb}"]`); if (!el) return null;
  const r = el.getBoundingClientRect(); const sr = Edgeless.state.svg.getBoundingClientRect(); const s = Edgeless._.toScreen(x, y);
  return { dx: Math.abs(r.left + 2 - (sr.left + s.x)), dy: Math.abs(r.top + 2 - (sr.top + s.y)) };
}, [mb, x, y]);
/** Wait until A shows B's pointer within 3 px of the board point (x, y). */
async function ptrAt(A, mb, x, y, ms = 3000) {
  const t0 = Date.now(); let p = null;
  while (Date.now() - t0 < ms) { p = await ptrOn(A, mb, x, y); if (p && p.dx < 3 && p.dy < 3) return p; await A.p.waitForTimeout(30); }
  throw new Error("pointer not at " + x + "," + y + ": " + JSON.stringify(p));
}

(async () => {
  browser = await chromium.launch();
  await T("ELV-01", async ({ h, ok, dev }) => {
    const { A, B, ws, pid, mb } = await boardPair(dev);
    ok(A.p.scripts.length === 1 && B.p.scripts.length === 1, "js/spaces/live-board.js loaded once on each device, when the shared board opened");
    const box = await B.p.locator("#viewBody .edg-svg").boundingBox();
    // B's pointer at a board point
    await B.p.mouse.move(box.x + 500, box.y + 300); await B.p.mouse.move(box.x + 520, box.y + 310);
    let w = await worldAt(B, 520, 310);
    await A.p.waitForSelector(`.live-ptr[data-live-member="${mb}"]`, { timeout: 3000 });
    ok(!!(await ptrAt(A, mb, w.x, w.y)), `B's pointer shows on A's board at the board point under B's mouse (${w.x.toFixed(1)}, ${w.y.toFixed(1)})`);
    ok((await A.ev(mb => document.querySelector(`.live-name[data-live-member="${mb}"]`).textContent, mb)) === "Bob Board", "labelled with B's name");
    // B pans (wheel) without moving the mouse: B's pointer is over another board point now
    await B.p.mouse.wheel(0, 180); await B.p.mouse.wheel(140, 0);
    const w2 = await worldAt(B, 520, 310);
    ok(Math.abs(w2.y - w.y) > 40 && Math.abs(w2.x - w.x) > 30, "B's pan moved the board under its mouse");
    ok(!!(await ptrAt(A, mb, w2.x, w2.y)), "after B pans, A shows B's pointer at the new board point");
    // B zooms from the keyboard (about the board's centre), the mouse still where it was
    const s0 = await B.ev(() => Edgeless.state.view.s);
    await B.p.focus("#viewBody .edg"); await B.p.keyboard.press("Control+Equal"); await B.p.keyboard.press("Control+Equal");
    const w3 = await worldAt(B, 520, 310);
    const s1z = await B.ev(() => Edgeless.state.view.s);
    ok(s1z > s0 * 1.5 && Math.hypot(w3.x - w2.x, w3.y - w2.y) > 10, `B zoomed in (${s0} → ${s1z})`);
    ok(!!(await ptrAt(A, mb, w3.x, w3.y)), "after B zooms, A shows B's pointer at the right board point");
    // A pans and zooms its own view: the pointer stays on the same board point
    const abox = await A.p.locator("#viewBody .edg-svg").boundingBox();
    await A.p.mouse.move(abox.x + 200, abox.y + 600); await A.p.mouse.wheel(-90, -60);
    const a0 = await A.ev(() => Edgeless.state.view.s);
    await A.p.focus("#viewBody .edg"); await A.p.keyboard.press("Control+Minus");
    ok((await A.ev(() => Edgeless.state.view.s)) < a0 * 0.9, "A zoomed out and panned");
    ok(!!(await ptrAt(A, mb, w3.x, w3.y)), "after A pans and zooms, B's pointer is still drawn at the same board point");
    // B selects an element: A sees it outlined around that element
    await B.p.click('#viewBody [data-act="edg-zoom"][data-v="fit"]');
    const s1 = await B.ev(() => Edgeless._.toScreen(180, 145));
    await B.p.mouse.click(box.x + s1.x, box.y + s1.y);
    ok((await B.ev(() => [...Edgeless.state.sel].join())) === "elvBox1", "B selected the rectangle");
    await A.p.waitForSelector(`.live-esel[data-live-member="${mb}"]`, { timeout: 3000 });
    const out = await A.ev(mb => {
      const o = document.querySelector(`.live-esel[data-live-member="${mb}"]`).getBoundingClientRect(); const sr = Edgeless.state.svg.getBoundingClientRect();
      const a = Edgeless._.toScreen(100, 100), z = Edgeless._.toScreen(260, 190);
      return { encloses: o.left <= sr.left + a.x && o.top <= sr.top + a.y && o.right >= sr.left + z.x && o.bottom >= sr.top + z.y, slack: Math.max(sr.left + a.x - o.left, o.right - sr.left - z.x), n: document.querySelectorAll(`.live-esel[data-live-member="${mb}"]`).length };
    }, mb);
    ok(out.encloses && out.slack < 8 && out.n === 1, "A outlines exactly the element B selected: " + JSON.stringify(out));
    // a pointer outside A's visible board: a disc at the edge
    await A.p.mouse.move(abox.x + 600, abox.y + 500); await A.p.mouse.wheel(4000, 0); // A's view moves far right of B's pointer
    await A.p.waitForSelector(`.lvb-edge[data-live-member="${mb}"]`, { timeout: 3000 });
    const edge = await A.ev(mb => { const e = document.querySelector(`.lvb-edge[data-live-member="${mb}"]`).getBoundingClientRect(); const sr = Edgeless.state.svg.getBoundingClientRect(); return { left: Math.round(e.left - sr.left), right: Math.round(sr.right - e.right), text: document.querySelector(`.lvb-edge[data-live-member="${mb}"]`).textContent, ptr: !!document.querySelector(`.live-ptr[data-live-member="${mb}"]`) }; }, mb);
    ok(edge.left >= 0 && edge.left < 10 && edge.text === "BB" && !edge.ptr, "with B's pointer off A's visible board, a disc with B's initials sits at the left edge: " + JSON.stringify(edge));
    // rate: a quick sweep of the mouse sends at most ~16 messages a second
    const before = B.p.posts.length; const t0 = Date.now();
    for (let i = 0; i < 60; i++) { await B.p.mouse.move(box.x + 300 + i * 6, box.y + 400 + (i % 7) * 5); await B.p.waitForTimeout(8); }
    await B.p.waitForTimeout(200);
    const sent = B.p.posts.slice(before); const secs = Math.max(0.5, (Date.now() - t0) / 1000);
    let peak = 0; sent.forEach(x => { peak = Math.max(peak, sent.filter(y => y.at >= x.at && y.at < x.at + 1000).length); });
    ok(sent.length >= 3 && peak <= 20, `B's pointer sweep sent ${sent.length} messages in ${secs.toFixed(1)} s (at most ${peak} in any second)`);
    // B leaves the board: pointer and outline go from A's screen
    await A.p.mouse.wheel(-4000, 0);
    await A.p.waitForSelector(`.live-ptr[data-live-member="${mb}"]`, { timeout: 3000 });
    await B.ev(() => go("next"));
    await A.p.waitForFunction(mb => !document.querySelector(`[data-live-member="${mb}"].live-ptr, [data-live-member="${mb}"].live-esel, [data-live-member="${mb}"].lvb-edge`), mb, { timeout: 3000 });
    ok(true, "when B leaves the board, its pointer and outline leave A's screen");
    // nothing in the clear
    const bodies = A.p.posts.concat(B.p.posts).map(x => x.body);
    const kinds = new Set(bodies.map(b => { try { return JSON.parse(b).kind; } catch (e) { return "?"; } }));
    ok(bodies.length > 10 && [...kinds].every(k => k === "sealed" || k === "changed"), `every live message posted was sealed (${bodies.length}: ${[...kinds].join(",")})`);
    const leaks = bodies.filter(b => /canvas|cursor|"sel"|elvBox|presence|Bob Board|Alice Board/.test(b) || b.includes(pid));
    ok(!leaks.length, "no live message carries a coordinate, an element id, the page id or a name in the clear" + (leaks.length ? ": " + leaks[0].slice(0, 200) : ""));
    const tok = await B.ev(ws => TrellisVault.peek("space:" + ws), ws);
    const ctl = new AbortController(); const r = await fetch(h.base + "/v1/live?tab=probe", { headers: { Authorization: "Bearer " + tok, Accept: "text/event-stream" }, signal: ctl.signal });
    const rd = r.body.getReader(); let txt = ""; const td = new TextDecoder();
    while (!/event: hello[\s\S]*?\n\n/.test(txt)) { const { value, done } = await rd.read(); if (done) break; txt += td.decode(value); }
    ctl.abort();
    const hello = JSON.parse(/event: hello\ndata: (.*)\n/.exec(txt)[1]);
    ok(hello.e2e === true && hello.peers.length === 0 && hello.cursors.length === 0, "the server keeps no presence or cursor of the space: " + JSON.stringify({ peers: hello.peers.length, cursors: hello.cursors.length }));
  });

  await T("ELV-02", async ({ ok, dev }) => {
    const { A, B, mb } = await boardPair(dev);
    const box = await B.p.locator("#viewBody .edg-svg").boundingBox();
    await B.p.mouse.move(box.x + 400, box.y + 300); await B.p.mouse.move(box.x + 410, box.y + 305);
    await A.p.waitForSelector(`.live-ptr[data-live-member="${mb}"]`, { timeout: 3000 });
    const stale = await A.ev(() => TrellisLive.board.STALE_MS);
    // B's tab is hidden: its presence goes ({on: false}) and its board heartbeat does not bring it back
    await B.ev(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
    await A.p.waitForFunction(mb => !document.querySelector(`.live-ptr[data-live-member="${mb}"]`), mb, { timeout: 3000 });
    await A.p.waitForTimeout(13000); // past BEAT_MS (10 s) and the 2 s check
    ok(!(await A.ev(mb => !!document.querySelector(`.live-ptr[data-live-member="${mb}"]`), mb)), "a hidden tab's pointer goes and stays gone past the heartbeat");
    await B.ev(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); });
    await B.p.mouse.move(box.x + 420, box.y + 310);
    await A.p.waitForSelector(`.live-ptr[data-live-member="${mb}"]`, { timeout: 3000 });
    ok(true, "and comes back when the tab is shown again");
    await B.p.route(/\/v1\/live$/, r => r.abort()); // the tab's last words never reach the server
    const t0 = Date.now(); await B.ctx.close();
    await A.p.waitForFunction(mb => !document.querySelector(`.live-ptr[data-live-member="${mb}"]`), mb, { timeout: stale + 4000 });
    const dt = Date.now() - t0;
    ok(dt <= stale + 3000, `a pointer heard nothing of goes from A's board once stale (${dt} ms; STALE_MS ${stale})`);
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  " + f)); process.exit(1); }
})().catch(async e => { console.error(e); try { await browser.close(); } catch (x) { /* closed */ } process.exit(1); });
