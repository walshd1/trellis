/* Hosted accounts in the app (package p-accounts; js/sync/account.js, Lazy group "acct"; docs/saas.md). Ids PAS-xx.
   The sync server runs in this process in hosted mode (TRELLIS_SYNC_SAAS=1) with a local fake mailer, serving this app/
   through a symbolic link in the temp folder (the server never serves paths with a dot folder such as .claude/).
   PAS-01 off: a file:// page (no server) loads the group but shows no Account section and calls nothing.
   PAS-02 sign-up: Settings → Sync → Account offers sign in / create account; creating one says to check the e-mail.
   PAS-03 the verification link (#trellis-verify=) asks for the passphrase again, signs in and cleans the address.
   PAS-04 "Sync this device with my account" registers a device credential of its own and turns on the server provider.
   PAS-05 an organisation: create it, open it, invite by e-mail (the invite mail arrives).
   PAS-06 sign out and sign in again with the passphrase; a wrong one says so without telling whether the address exists.
   PAS-07 the app on another origin (a plain static server, listed in TRELLIS_SYNC_SAAS_APP_ORIGINS) with the sync server
          set in Settings: the Account section appears, sign-in works with a bearer session in sessionStorage, no cookie.
   Run: node app/test/accounts.smoke.js */
"use strict";
const { browserType: chromium, appDir } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP_DIR = path.resolve(__dirname, "..");
const { startSaas, tokenIn, PASS } = require("../../server/test/accounts-helpers");
let n = 0; const fails = []; let browser;
let id = "PAS-00"; const SC = require("./smoke-lib.js").serialChecks(); const ok = (c, m) => { n++; SC.check(c, id + ": " + m); };

(async () => {
  browser = await chromium.launch();
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pas-")), "app");
  fs.symlinkSync(APP_DIR, link, "dir");
  let h = null, ctx = null, statics = null; const errs = [];
  try {
    // ---------------------------------------------------------------- PAS-01 off without a hosted server
    id = "PAS-01";
    {
      const c0 = await browser.newContext(); const p0 = await c0.newPage();
      await p0.goto("file://" + path.join(appDir() || APP_DIR, "index.html")); // a build's own folder is not mapped to the served origin, so this stays a real file:// page
      await p0.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      const r = await p0.evaluate(async () => { await Lazy.load("acct"); await TrellisAccount.probe(); return { info: TrellisAccount.info(), calls: TrellisAccount.test.calls, sec: SETTINGS_SECTIONS.some(s => s.id === "acct") }; });
      ok(r.info === null && r.calls === 0 && !r.sec, "no Account section and no request on a file:// page");
      await c0.close();
    }
    // a plain static server for the app on another origin (PAS-07)
    statics = require("http").createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
      const f = path.join(APP_DIR, rel);
      if (!f.startsWith(APP_DIR + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
      const ty = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" }[path.extname(f)] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": ty }); fs.createReadStream(f).pipe(res);
    });
    await new Promise(ok2 => statics.listen(0, "127.0.0.1", ok2));
    const appOrigin = "http://127.0.0.1:" + statics.address().port;
    h = await startSaas({ TRELLIS_SYNC_WEB_DIR: link, TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_SAAS_APP_ORIGINS: appOrigin });
    const base = h.base.replace("127.0.0.1", "localhost");
    ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage();
    p.on("pageerror", e => errs.push(String(e && e.message)));
    const ready = async () => { await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 }); await p.evaluate(async () => { await Lazy.load("acct"); await TrellisAccount.probe(); }); };
    const section = async () => { await p.evaluate(() => openSettingsAt("acct")); await p.waitForSelector('#viewBody [data-sec="acct"] .acct', { timeout: 10000 }); };
    const sec = sel => `#viewBody [data-sec="acct"] ${sel}`;

    // ---------------------------------------------------------------- PAS-02 sign-up
    id = "PAS-02";
    await p.goto(base + "/");
    await ready();
    ok(await p.evaluate(() => !!(TrellisAccount.info() && TrellisAccount.info().saas)), "the page's server says it runs hosted accounts");
    await section();
    ok(await p.isVisible(sec('form[data-form="acct-signin"]')), "signed out: the sign-in form");
    await p.click(sec('[data-act="acct-view"][data-v="signup"]'));
    await p.fill(sec('form[data-form="acct-signup"] input[name="email"]'), "Smoke@Example.org");
    await p.fill(sec('form[data-form="acct-signup"] input[name="passphrase"]'), PASS);
    await p.fill(sec('form[data-form="acct-signup"] input[name="again"]'), PASS);
    await p.click(sec('form[data-form="acct-signup"] button.primary'));
    await p.waitForSelector(sec("[data-acct-msg]"), { timeout: 10000 });
    ok(/Check your e-mail/.test(await p.textContent(sec("[data-acct-msg]"))), "creating an account says to check the e-mail");
    const m = await h.waitMail({ to: "smoke@example.org", kind: "account-verify" });

    // ---------------------------------------------------------------- PAS-03 the verification link
    id = "PAS-03";
    await p.goto(base + "/#trellis-verify=" + tokenIn(m.text, "verify"));
    await ready();
    await p.waitForSelector('#modalWrap form[data-form="acct-verify"]', { timeout: 10000 }).catch(async e => { console.log(await p.evaluate(() => ({ href: location.href, route: S.route, modal: document.querySelector("#modalWrap").innerHTML.slice(0, 300), info: TrellisAccount.info() }))); throw e; });
    ok(!/trellis-verify/.test(await p.evaluate(() => location.href)), "the token is gone from the address at once");
    await p.fill('#modalWrap form[data-form="acct-verify"] input[name="passphrase"]', PASS);
    await p.click('#modalWrap form[data-form="acct-verify"] button.primary');
    await p.waitForFunction(() => TrellisAccount.me() && TrellisAccount.me().email === "smoke@example.org", null, { timeout: 15000 });
    await section();
    ok(/Signed in as smoke@example\.org/.test(await p.textContent(sec(".acct"))), "signed in after the passphrase");
    const cookies = await ctx.cookies();
    ok(cookies.some(c => c.name === "trellis-acct" && c.httpOnly && c.sameSite === "Strict"), "the session is an HttpOnly, SameSite=Strict cookie");

    // ---------------------------------------------------------------- PAS-04 sync this device
    id = "PAS-04";
    await p.click(sec('[data-act="acct-use"]'));
    await p.waitForFunction(() => { const c = TrellisStorage.meta.get("w5dServer", {}) || {}; return !!c.deviceId && /^tdv_/.test(c.token || ""); }, null, { timeout: 15000 });
    const cfg = await p.evaluate(() => ({ s: TrellisStorage.meta.get("w5dServer", {}), prov: (TrellisStorage.meta.get("sync", {}) || {}).provider }));
    ok(cfg.prov === "selfhosted-web" && cfg.s.url === base, "the web page's server provider is on with this server's address");
    const r = await h.api("GET", "/v1/tasks", { token: cfg.s.token });
    ok(r.status === 200, "the device credential opens the account's library");
    await p.waitForSelector(sec('[data-act="acct-dev-rm"]'), { timeout: 10000 });
    ok((await p.$$(sec('[data-act="acct-dev-rm"]'))).length === 1 &&!(await p.$(sec('[data-act="acct-use"]'))), "the device is listed; the button is gone");

    // ---------------------------------------------------------------- PAS-05 an organisation
    id = "PAS-05";
    await p.fill(sec('form[data-form="acct-org-new"] input[name="name"]'), "Smoke Ltd");
    await p.click(sec('form[data-form="acct-org-new"] button'));
    await p.waitForSelector(sec('[data-act="acct-org"]'), { timeout: 10000 });
    await p.click(sec('[data-act="acct-org"]'));
    await p.waitForSelector("#modalWrap .acct-org", { timeout: 10000 });
    ok(/Smoke Ltd/.test(await p.textContent("#modalWrap h2")) && /1 of/.test(await p.textContent("#modalWrap .acct-org")), "the organisation opens with its seats");
    await p.fill('#modalWrap form[data-form="acct-invite"] input[name="email"]', "friend@example.org");
    await p.click('#modalWrap form[data-form="acct-invite"] button');
    await h.waitMail({ to: "friend@example.org", kind: "account-invite" });
    await p.waitForFunction(() => /friend@example\.org/.test((document.querySelector("#modalWrap .acct-org") || {}).textContent || ""), null, { timeout: 10000 });
    ok(true, "the invitation is sent and listed");
    await p.evaluate(() => closeModal());

    // ---------------------------------------------------------------- PAS-06 sign out, sign in
    id = "PAS-06";
    await p.click(sec('[data-act="acct-signout"]'));
    await p.waitForSelector(sec('form[data-form="acct-signin"]'), { timeout: 10000 });
    await p.fill(sec('form[data-form="acct-signin"] input[name="email"]'), "smoke@example.org");
    await p.fill(sec('form[data-form="acct-signin"] input[name="passphrase"]'), "a wrong passphrase");
    await p.click(sec('form[data-form="acct-signin"] button.primary'));
    await p.waitForFunction(() => /don't match an account/.test((document.querySelector('#viewBody [data-sec="acct"] [data-acct-msg]') || {}).textContent || ""), null, { timeout: 10000 });
    ok(true, "a wrong passphrase: the same answer as an unknown address");
    await p.fill(sec('form[data-form="acct-signin"] input[name="passphrase"]'), PASS);
    await p.click(sec('form[data-form="acct-signin"] button.primary'));
    await p.waitForFunction(() => !!TrellisAccount.me(), null, { timeout: 10000 });
    ok(true, "signed in again");

    // ---------------------------------------------------------------- PAS-07 the app on another origin
    id = "PAS-07";
    {
      const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" }); const q = await c2.newPage();
      q.on("pageerror", e => errs.push(String(e && e.message)));
      await q.goto(appOrigin + "/");
      await q.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      const before = await q.evaluate(async (srv) => { await Lazy.load("acct"); const i = await TrellisAccount.probe(); TrellisStorage.meta.set("w5dServer", { url: srv }); return i; }, h.base);
      ok(before === null, "no account server on the app's own origin and none set yet");
      await q.reload();
      await q.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      await q.evaluate(async () => { await Lazy.load("acct"); await TrellisAccount.probe(); });
      ok(await q.evaluate(() => !!(TrellisAccount.info() && TrellisAccount.info().bearer)), "the configured sync server answers as the account server");
      await q.evaluate(() => openSettingsAt("acct")); await q.waitForSelector(sec('form[data-form="acct-signin"]'), { timeout: 10000 });
      await q.fill(sec('form[data-form="acct-signin"] input[name="email"]'), "smoke@example.org");
      await q.fill(sec('form[data-form="acct-signin"] input[name="passphrase"]'), PASS);
      await q.click(sec('form[data-form="acct-signin"] button.primary'));
      await q.waitForFunction(() => TrellisAccount.me() && TrellisAccount.me().email === "smoke@example.org", null, { timeout: 15000 }).catch(async e => {
        // say what the page shows, so a failure names its cause (an emptied field, a refused request, a click that reached nothing)
        const seen = await q.evaluate(() => { const f = document.querySelector('#viewBody [data-sec="acct"] form[data-form="acct-signin"]'); return { form: !!f, email: f ? f.email.value : null, passLen: f ? f.passphrase.value.length : null, msg: (document.querySelector('#viewBody [data-sec="acct"] [data-acct-msg]') || {}).textContent || "", calls: TrellisAccount.test.calls, route: S.route }; }).catch(x => String(x));
        throw new Error(e.message.split("\n")[0] + " " + JSON.stringify(seen));
      });
      const kept = await q.evaluate(srv => sessionStorage.getItem("trellis-acct:" + srv) || "", h.base);
      ok(/^tas_/.test(kept) && (await c2.cookies()).length === 0, "a bearer session in sessionStorage, no cookie");
      await q.click(sec('[data-act="acct-signout"]'));
      await q.waitForSelector(sec('form[data-form="acct-signin"]'), { timeout: 10000 });
      ok(await q.evaluate(srv => !sessionStorage.getItem("trellis-acct:" + srv), h.base), "signing out forgets the token");
      await c2.close();
    }
    if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) {
    fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message));
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    if (h) await h.close();
    if (statics) statics.close();
    fs.rmSync(path.dirname(link), { recursive: true, force: true });
  }
  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
