/* Wave Q (builder qa): the Nextcloud Settings section in the real page, served by the real Trellis Sync server (a child
   process), against the local fake Nextcloud (server/test/fakes/nextcloud.js). No real accounts or credentials; every other
   request is aborted. Test ids QA-Sxx.
   QA-S01 the section loads its Lazy group on first use; "Sign in with Nextcloud" runs Login Flow v2 (the page opens the
          sign-in page, the server polls) and the account appears with its calendars; no app password reaches the page
   QA-S02 choosing Tasks for a list and Sync now imports its tasks at the server
   QA-S03 the task menu's "Link a Nextcloud file" browses folders and adds the file's link to the task
   QA-S04 Matrix notices are saved from the form and the access token is not read back
   Run: NODE_PATH=<repo>/node_modules node app/test/qa-nextcloud.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const { startFakeNextcloud } = require("../../server/test/fakes/nextcloud.js");
const APP_DIR = process.env.QA_WEB_DIR || path.resolve(__dirname, ".."); // QA_WEB_DIR: serve the page from a path with no dot-folder (the server refuses those)
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "qa-nextcloud-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "qa-nc-"));
  const e = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1",
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_PUBLIC_URL: `http://127.0.0.1:${port}` });
  const ch = spawn(process.execPath, [SERVER], { env: e, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  const api = (method, p, body) => fetch(base + p, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) }).then(r => r.json());
  return { base, api, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

(async () => {
  browser = await chromium.launch();
  const nc = await startFakeNextcloud(); const h = await startServer();
  nc.putItem("tasks", "r1.ics", "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:r1\r\nSUMMARY:Water the plants\r\nEND:VTODO\r\nEND:VCALENDAR\r\n");
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "Europe/London" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message)); if (process.env.QA_DEBUG) { p.on("console", m => console.log("console:", m.text().slice(0, 200))); p.on("requestfailed", r => console.log("failed:", r.url().slice(0, 120))); p.on("response", r => { if (r.status() >= 400) console.log("http", r.status(), r.url().slice(0, 120)); }); }
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 200) => p.waitForTimeout(ms);
  const T = async (id, fn) => {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
    const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
    try { await fn(ok); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  };
  try {
    await p.goto(h.base + "/index.html#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W10IUI !== "undefined", null, { timeout: 20000 });
    await ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); }, [h.base, TOKEN]);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });

    await T("QA-S01", async ok => {
      await ev(() => go("settings/integrations")); await wait(400);
      await p.waitForSelector('[data-sec="qnc-nextcloud"]', { timeout: 8000 });
      await p.click('[data-sec="qnc-nextcloud"] [data-act="qnc-load"]', { timeout: 8000 });
      ok(await ev(() => Lazy.loaded("nextcloud")), "the section loads its group on first use");
      await p.waitForSelector('form[data-form="qnc-login"]', { timeout: 8000 });
      await ev(() => { window.open = () => { const w = { opener: 1, location: {} }; window.__win = w; return w; }; W10IUI.qncPollMs = 100; });
      await p.fill('form[data-form="qnc-login"] input[name="server"]', nc.base);
      await p.click('form[data-form="qnc-login"] button');
      await p.waitForSelector(".qnc-acct, .callout", { timeout: 8000 });
      nc.approve();
      await p.waitForSelector(".qnc-acct", { timeout: 8000 });
      ok((await p.locator(".qnc-acct").innerText()).includes("Errands"), "the account shows its calendars");
      ok(await ev(b => window.__win.location.href === b + "/index.php/login/v2/flow/abc" && window.__win.opener === null, nc.base), "the page opened Nextcloud's sign-in page (no opener)");
      ok(!(await ev(() => JSON.stringify(W10IUI.qnc))).includes(nc.appPassword), "no app password reaches the page");
    });
    await T("QA-S02", async ok => {
      const sel = p.locator('select[data-act-change="qnc-mode"]').first();
      await sel.selectOption("tasks"); await wait(500);
      const a = (await h.api("GET", "/v1/nextcloud")).accounts[0];
      ok(a.calendars.find(c => c.name === "Errands").mode === "tasks", "the list's mode is saved at the server");
      await p.click('[data-act="qnc-sync"]'); await wait(1200);
      const d = await h.api("GET", "/v1/data");
      ok(Object.values(d.tasks || {}).some(t => t.title === "Water the plants"), "Sync now imports the list's tasks");
    });
    await T("QA-S03", async ok => {
      const id = await ev(() => createTask({ title: "Read the plan", status: "next" }).id);
      const shown = await ev(i => TASK_MENU.map(m => m.html(S.tasks[i], (cm, label) => `[${cm}:${label}]`)).join(""), id);
      ok(/\[qnc-file:Link a Nextcloud file\]/.test(shown), "the task menu offers Link a Nextcloud file");
      await ev(i => { TASK_MENU.some(m => m.run("qnc-file", null, [i])); }, id);
      await p.waitForSelector('[data-act="qnc-pick-dir"][data-v="/Documents"]', { timeout: 8000 });
      await p.click('[data-act="qnc-pick-dir"][data-v="/Documents"]');
      await p.waitForSelector('[data-act="qnc-pick-file"]', { timeout: 8000 });
      await p.click('[data-act="qnc-pick-file"]'); await wait(600);
      const links = await ev(i => S.tasks[i].links, id);
      ok(links.length === 1 && /\/index\.php\/f\/\d+$/.test(links[0].url) && links[0].title === "Plan A.pdf", "the file's link is on the task");
    });
    await T("QA-S04", async ok => {
      await ev(() => go("settings/integrations")); await wait(400);
      await p.fill('form[data-form="qnc-mx"] input[name="homeserver"]', "https://matrix.example.org");
      await p.fill('form[data-form="qnc-mx"] input[name="room"]', "#team:example.org");
      await p.fill('form[data-form="qnc-mx"] input[name="token"]', "syt_secret_value");
      await p.click('form[data-form="qnc-mx"] button.btn'); await wait(600);
      const c = await h.api("GET", "/v1/chat-notify");
      ok(c.matrix && c.matrix.room === "#team:example.org" && c.matrix.hasToken, "Matrix saved at the server");
      ok(!(await ev(() => JSON.stringify(W10IUI.qnc))).includes("syt_secret_value"), "the access token is not read back");
    });
  } finally { await ctx.close(); await browser.close(); h.close(); await nc.close(); }
  console.log(`${n} checks, ${fails.length} failures`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
