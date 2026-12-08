/* Red team R15-05 in a real browser (js/spaces/p2p-app.js create, js/spaces/p2p-ui.js): remembering the P2P group's admin key is a choice
   made at creation, off by default (docs/SECURITY-MODEL.md 5c).
   R15S-05a the create form has a "Remember the admin key on this device" switch, unticked, with the help text; a group made
            without ticking it: the recovery code is shown, the admin key works until the page closes, and after a reload the
            device holds no admin key (nothing under "p2p-admin:" in IndexedDB "trellis-identity"), so a pairing offer is
            refused until the recovery code is typed.
   R15S-05b ticked: after a reload the device still holds the admin key and can show a pairing offer.
   R15S-01  a junk roster op persisted in IndexedDB "trellis-peer" (correct id, no valid signature: what a paired device
            could pass on before R15-01) is refused on load and deleted from storage.
   Run: node app/test/r15.smoke.js   (ONLY=R15S-05a to run one case) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const http = require("http");
const APP_DIR = path.resolve(__dirname, "..");
let n = 0; const fails = []; let browser;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

function fileServer() {
  const sockets = new Set(); let srv = null; let port = 0;
  const handler = (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p === "/") p = "/index.html";
    const f = path.join(APP_DIR, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
    if (!f.startsWith(APP_DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(f).pipe(res);
  };
  return {
    get base() { return `http://127.0.0.1:${port}`; },
    start: () => new Promise(r => { srv = http.createServer(handler); srv.on("connection", s => { sockets.add(s); s.on("close", () => sockets.delete(s)); }); srv.listen(0, "127.0.0.1", () => { port = srv.address().port; r(); }); }),
    stop: () => new Promise(r => { if (!srv) return r(); sockets.forEach(s => s.destroy()); srv.close(() => r()); srv = null; }),
  };
}
async function device(fsrv) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(fsrv.base) ? r.continue() : r.abort()));
  await p.goto(fsrv.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(() => { TrellisStorage.meta.set("deviceName", "Laptop"); TrellisStorage.meta.set("p2p", { on: true }); });
  return { p, ctx, ev: (f, a) => p.evaluate(f, a) };
}
const openP2p = async D => { await D.ev(() => TrellisP2P.open()); await D.p.waitForSelector("[data-p2p]", { timeout: 15000 }); await D.p.waitForFunction(() => typeof TrellisP2PApp === "object" && !!TrellisP2PApp.current, null, { timeout: 15000 }); };
const reload = async D => { await D.p.reload(); await D.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }); await D.ev(() => TrellisP2P.load()); };
const adminRecords = D => D.ev(() => new Promise(res => { const q = indexedDB.open("trellis-identity"); q.onsuccess = () => { const d = q.result; const names = [...d.objectStoreNames]; if (!names.length) return res([]); const t = d.transaction(names, "readonly"); const out = []; let left = names.length; names.forEach(nm => { const k = t.objectStore(nm).getAllKeys(); k.onsuccess = () => { out.push(...k.result.map(String)); if (!--left) res(out.filter(x => /^p2p-admin:/.test(x))); }; }); }; q.onerror = () => res([]); }));
const pairOffer = D => D.ev(async () => { const a = await TrellisP2P.load(); try { const t = await a.pairOffer(); a.cancel(); return t.slice(0, 12); } catch (e) { return "refused:" + (e.code || e); } });
async function create(D, tick) {
  await openP2p(D);
  await D.p.fill('form[data-form="p2p-create"] input[name="name"]', "Home");
  if (tick) await D.p.check('form[data-form="p2p-create"] input[name="remember"]');
  await D.p.click('form[data-form="p2p-create"] button.primary');
  await D.p.waitForSelector("[data-p2p-code]", { timeout: 20000 });
  return (await D.p.textContent("[data-p2p-code]")).trim();
}

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const fsrv = fileServer(); await fsrv.start(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ ok, dev: async () => { const D = await device(fsrv); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); await fsrv.stop(); }
};

(async () => {
  browser = await chromium.launch();
  try {
    await T("R15S-05a", async ({ ok, dev }) => {
      const A = await dev(); await openP2p(A);
      const box = await A.p.$('form[data-form="p2p-create"] input[type="checkbox"][name="remember"]');
      ok(!!box && !(await box.isChecked()), "the create form has a remember switch, unticked by default");
      const help = await A.p.textContent('form[data-form="p2p-create"] p.muted');
      ok(/recovery code/.test(help || "") && /never be changed/.test(help || ""), "with a help text: the recovery code is needed once the page closes; the admin key never changes");
      const code = await create(A, false);
      ok(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){6}$/.test(code), "the recovery code is shown once");
      ok(/^TRELLIS-P2P:/.test(await pairOffer(A)), "until the page closes the admin key is at hand (a pairing offer)");
      ok((await adminRecords(A)).length === 0, "nothing of the admin key is stored in IndexedDB");
      await reload(A);
      ok(await A.ev(async () => !(await (await TrellisP2P.load()).hasAdmin())), "after a reload the device holds no admin key");
      ok(await pairOffer(A) === "refused:needs_admin", "a pairing offer needs the recovery code first");
      ok(await A.ev(async c => (await TrellisP2P.load()).unlockAdmin(c, false), code), "the recovery code unlocks it again");
    });
    await T("R15S-05b", async ({ ok, dev }) => {
      const A = await dev(); await create(A, true);
      ok((await adminRecords(A)).length === 1, "ticked: the admin key is kept (non-extractable) in IndexedDB");
      await reload(A);
      ok(await A.ev(async () => (await TrellisP2P.load()).hasAdmin()), "after a reload the device still holds it");
      ok(/^TRELLIS-P2P:/.test(await pairOffer(A)), "and shows a pairing offer without the code");
    });
    await T("R15S-01", async ({ ok, dev }) => {
      const A = await dev(); await create(A, false);
      // junk a paired device passed on before ops were verified on arrival: a well-formed op with a correct id and no valid
      // signature, persisted in IndexedDB "trellis-peer"
      const junkId = await A.ev(async () => {
        const app = await TrellisP2P.load(); const g = app.group(); const gen = app.conf().genesis; const me = await TrellisIdentity.get();
        const body = { v: 1, ch: g.ch, parents: [gen], at: "0000000000000zzzzjunk", by: me.kid, op: { type: "nodes", kid: me.kid, add: ["junk1"] } };
        const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(TrellisRoster.canon(body))))].map(x => x.toString(16).padStart(2, "0")).join("");
        const db = TrellisP2PApp.peerDb(); await db.put("roster", id, Object.assign({}, body, { id, sig: "AAAA" })); await db.flush(); return id;
      });
      await reload(A);
      const r = await A.ev(async id => { const app = await TrellisP2P.load(); const all = await TrellisP2PApp.peerDb().all("roster"); return { inDb: all.some(o => o && o.id === id), inRoster: app.roster().has(id), size: app.roster().size }; }, junkId);
      ok(!r.inRoster && r.size === 2, "on load the roster refuses the persisted junk op (its signature does not verify)");
      ok(!r.inDb, "and it is deleted from IndexedDB");
    });
  } finally { await browser.close(); }
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nr15.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
