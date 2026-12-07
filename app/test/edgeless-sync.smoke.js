/* Edgeless whiteboards with the real Trellis Sync server (a child process: node server/src/server.js).
   EDG-S1 two browser contexts move different elements of the same board with the mouse while offline, then sync: both
          moves survive on both devices and on the server; one context's later move of a shared element wins.
   EDG-S2 the server refuses malicious boards (unknown element types, script-like keys, non-finite numbers, element and
          stroke-point floods) with 400, and a forged board that reaches a device anyway draws only its valid elements.
   Run: NODE_PATH=/opt/node22/lib/node_modules node app/test/edgeless-sync.smoke.js */
"use strict";
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "edgeless-sync-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edg-sync-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
async function device(h, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#inbox");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(() => Lazy.load("whiteboard")); // the canvas is a Lazy group
  await p.addStyleTag({ content: "#alerts{display:none!important}.local-banner{display:none!important}" });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); }, [h.base, TOKEN, name]);
  const ev = (f, a) => p.evaluate(f, a);
  const scr = (x, y) => ev(([x, y]) => { const s = Edgeless.state; const r = s.svg.getBoundingClientRect(); return { x: r.left + x * s.view.s + s.view.tx, y: r.top + y * s.view.s + s.view.ty }; }, [x, y]);
  const drag = async (a, b) => { await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150); };
  return { p, ctx, name, ev, scr, drag };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const sync = async D => { await D.ev(() => { W9P.flush(); return syncNow("selfhosted-web"); }); await settle(D); await D.p.waitForTimeout(200); };
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async name => { const D = await device(h, name); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await browserType.launch();

  await T("EDG-S1", async ({ h, ok, dev }) => {
    const A = await dev("A"), B = await dev("B");
    const pid = await A.ev(() => { const p = AFP.create({ title: "Shared board" }); go("page-" + p.id); return p.id; });
    await A.p.waitForTimeout(300); await A.p.click(`#viewBody [data-act="edg-mode"][data-v="edgeless"]`); await A.p.waitForTimeout(300);
    // A draws three shapes with the mouse
    for (const [x, y] of [[100, 200], [400, 200], [700, 200]]) { await A.p.keyboard.press("s"); await A.drag(await A.scr(x, y), await A.scr(x + 120, y + 80)); }
    await sync(A); await sync(B);
    await B.ev(pid => go("page-" + pid), pid); await B.p.waitForTimeout(500);
    let LB = await B.ev(pid => AFP.get(pid).edgeless, pid); ok(LB && LB.length === 3, "B received the board with its three shapes");
    const [s1, s2, s3] = LB;
    // offline: A moves shape 1 and shape 3, B moves shape 2 and shape 3 (later)
    await A.ev(pid => go("page-" + pid), pid); await A.p.waitForTimeout(300);
    const c = (D, e) => D.scr(e.x + e.w / 2, e.y + e.h / 2);
    await A.drag(await c(A, s1), await A.scr(s1.x + s1.w / 2 + 30, s1.y + s1.h / 2 + 200));
    await A.drag(await c(A, s3), await A.scr(s3.x + s3.w / 2, s3.y + s3.h / 2 + 100));
    await B.p.waitForTimeout(1100);
    await B.drag(await c(B, s2), await B.scr(s2.x + s2.w / 2, s2.y + s2.h / 2 + 300));
    await B.drag(await c(B, s3), await B.scr(s3.x + s3.w / 2 + 50, s3.y + s3.h / 2));
    await sync(A); await sync(B); await sync(A);
    const get = D => D.ev(pid => Object.fromEntries(AFP.get(pid).edgeless.map(e => [e.id, [Math.round(e.x), Math.round(e.y)]])), pid);
    const a = await get(A), b = await get(B);
    ok(JSON.stringify(a) === JSON.stringify(b), "both devices hold the same board: " + JSON.stringify(a));
    // the moves are real mouse drags: B's board opens fitted to its shapes (zoom about x1.18) and Firefox and WebKit send
    // whole-pixel pointer positions, so a drag lands within one board unit of its target there (Chromium: exactly on it)
    const near = (v, want) => Math.abs(v - want) <= 1;
    ok(near(a[s1.id][0], Math.round(s1.x) + 30) && near(a[s1.id][1], Math.round(s1.y) + 200), "A's move of shape 1 survives");
    ok(near(a[s2.id][1], Math.round(s2.y) + 300), "B's move of shape 2 survives: " + a[s2.id][1]);
    ok(near(a[s3.id][0], Math.round(s3.x) + 50) && near(a[s3.id][1], Math.round(s3.y)), "shape 3: B's later move wins");
    const srv = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).json();
    const sp = ((srv.snapshot || srv).pages || {})[pid];
    ok(sp && sp.edgeless && sp.edgeless.length === 3 && Math.round(sp.edgeless.find(e => e.id === s2.id).y) === a[s2.id][1], "the server holds the merged board");
    // the open board on A redrew with B's moves (remote change)
    ok(await A.ev(id => { const s = Edgeless.state; return !!s && s.els.get(id) && Math.round(s.els.get(id).y) === Math.round(AFP.get(s.pid).edgeless.find(e => e.id === id).y); }, s2.id), "A's open board shows B's move without a reload");
  });

  await T("EDG-S2", async ({ h, ok, dev }) => {
    const put = async body => { const r = await fetch(h.base + "/v1/data", { method: "PUT", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, text: await r.text() }; };
    const snap = edgeless => ({ format: "trellis-sync", version: 1, deviceId: "x", savedAt: Date.now(), tasks: {}, projects: {}, settings: {}, tombstones: {}, pages: { pg1: { id: "pg1", title: "Evil", body: "", mode: "edgeless", edgeless, updatedAt: Date.now() } } });
    const cases = [
      ["unknown type", [{ id: "a", type: "iframe", src: "https://evil.example" }]],
      ["event attribute", [{ id: "a", type: "shape", onclick: "alert(1)" }]],
      ["non-finite number", [{ id: "a", type: "shape", x: "1e999" }]],
      ["huge number", [{ id: "a", type: "shape", w: 1e300 }]],
      ["element flood", Array.from({ length: 2001 }, (_, i) => ({ id: "e" + i, type: "shape" }))],
      ["stroke point flood", [{ id: "k", type: "stroke", pts: new Array(5000).fill(1) }]],
      ["text flood", [{ id: "t", type: "text", text: "x".repeat(10001) }]],
      ["bad colour", [{ id: "s", type: "shape", style: { fill: "url(javascript:alert(1))" } }]],
    ];
    for (const [name, els] of cases) { const r = await put(snap(els)); ok(r.status === 400 && /edgeless|element/.test(r.text), "the server refuses a board with a " + name + " (" + r.status + ")"); }
    const good = await put(snap([{ id: "a", type: "shape", kind: "rect", x: 1, y: 2, w: 3, h: 4 }])); ok(good.status === 200, "and accepts a valid one (" + good.status + ")");
    // a forged board in a device's own storage (no server in the way) draws only its valid elements, quickly, without errors
    const D = await dev("D");
    const t = await D.ev(() => {
      const evil = [{ id: "ok1", type: "shape", kind: "rect", x: 0, y: 0, w: 700, h: 80, text: "<img src=x onerror=alert(1)>" },
        { id: "x1", type: "text", text: "a", x: NaN }, { id: "x2", type: "image", att: "a1" }, { id: "x3", type: "script" }, { id: "x4", type: "shape", style: { fill: "red;background:url(//evil)" } },
        { id: "x5", type: "connector", from: { id: "x5" }, to: { id: "x5" } }, { id: "m1", type: "mindmap", text: "root" }, { id: "m2", type: "mmnode", map: "m1", parent: "m3" }, { id: "m3", type: "mmnode", map: "m1", parent: "m2" },
        { id: "g1", type: "group" }, { id: "ok2", type: "shape", group: "g1" }, { id: "k1", type: "stroke", pts: new Array(3998).fill(0).map((v, i) => i % 7) }].concat(Array.from({ length: 2500 }, (_, i) => ({ id: "f" + i, type: "shape", x: i, y: 0, w: 5, h: 5 })));
      const p = AFP.create({ title: "Forged" }); p.mode = "edgeless"; p.edgeless = evil; p.attachments = [{ id: "a1", name: "x.svg", type: "image/svg+xml", data: "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+" }]; W9P.save(p);
      const t0 = performance.now(); go("page-" + p.id); return { t0, id: p.id };
    });
    await D.p.waitForTimeout(800);
    const r = await D.ev(id => { const s = Edgeless.state; const L = document.querySelector(".edg-layer"); return { n: s.els.size, imgs: L.querySelectorAll("image").length, foreign: L.querySelectorAll("foreignObject,script,img").length, on: [...L.querySelectorAll("*")].some(x => [...x.attributes].some(a => /^on/i.test(a.name))), text: L.textContent.includes("<img src=x onerror=alert(1)>"), stored: AFP.get(id).edgeless.length }; }, t.id);
    ok(r.n <= 2000 && r.n > 3, "a forged 2,512-element board renders at most 2,000 valid elements (" + r.n + ")");
    ok(r.imgs === 0 && r.foreign === 0 && !r.on, "no SVG-data image, script, img or event attribute reaches the canvas");
    ok(r.text, "HTML in a shape's text shows as text");
    ok(r.stored === 2512, "the invalid elements stay stored untouched (never drawn, never dropped by this device)");
    ok(await D.ev(() => Edgeless._.lastDrawMs < 1500), "drawing the forged board stays fast (" + Math.round(await D.ev(() => Edgeless._.lastDrawMs)) + " ms)");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n  ${fails.join("\n  ")}` : `\nedgeless-sync.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
