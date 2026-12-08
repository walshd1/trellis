/* Red team R16-07 in a real browser (js/spaces/spaces-ui.js): an end-to-end encrypted space whose roster holds an operation of a type
   this version does not know shows "update the app" on its members screen.
   R16S-07  a space record with e2eUpdate (js/spaces/spaces-e2e.js warnOf: flags.update, set by refresh() on an unknown op type)
            shows the warning, in English and in another language; without it, none.
   Run: node app/test/r16.smoke.js   (ONLY=R16S-07 to run one case) */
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
  return { p, ctx, ev: (f, a) => p.evaluate(f, a) };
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
    await T("R16S-07", async ({ ok, dev }) => {
      const A = await dev();
      const ws = "spAAAAAAAAAAAAAAAAAAAAAA";
      const put = upd => A.ev(([ws, upd]) => { const c = TrellisStorage.meta.get("spaces", null) || { on: true, list: {} }; c.on = true; c.list[ws] = Object.assign({ host: "http://127.0.0.1:9", spaceId: ws.slice(2), name: "Team", memberId: "m0123456789abcdef", role: "editor", status: "active", e2e: true, genesis: "a".repeat(64), members: [] }, upd ? { e2eUpdate: true } : {}); TrellisStorage.meta.set("spaces", c); }, [ws, upd]);
      await put(true);
      await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await A.p.waitForSelector("[data-spu]", { timeout: 10000 });
      await A.p.waitForSelector("[data-spu-update]", { timeout: 10000 });
      ok(/newer version of Trellis/.test(await A.p.textContent("[data-spu-update]")), "the members screen asks to update the app");
      await put(false); await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await A.p.waitForTimeout(300);
      ok(!(await A.p.$("[data-spu-update]")), "without the flag, no warning");
      const de = await A.ev(async () => (await (await fetch("locales/de.json")).json())["sp.e2eUpdateWarn"] || "");
      ok(/neuere Version/.test(de), "the German catalogue has it: " + de);
      ok(await A.ev(() => I18n.t("sp.e2eUpdateWarn") === I18n.EN["sp.e2eUpdateWarn"] && /newer version/.test(I18n.EN["sp.e2eUpdateWarn"])), "the page's English block has it");
    });
  } finally { await browser.close(); }
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nr16.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
