/* Hosted accounts in the app (package p-accounts; js/sync/account.js, Lazy group "acct"; docs/saas.md). Ids PAS-xx.
   The sync server runs in this process in hosted mode (TRELLIS_SYNC_SAAS=1) with a local fake mailer, serving this app/
   through a symbolic link in the temp folder (the server never serves paths with a dot folder such as .claude/).
   PAS-01 off: a file:// page (no server) loads the group but shows no Account section and calls nothing.
   PAS-02 sign-up: Settings → Sync → Account offers sign in / create account; creating one says to check the e-mail.
   PAS-03 the verification link (#trellis-verify=) asks for the passphrase again, signs in and cleans the address.
   PAS-04 "Sync this device with my account" registers a device credential of its own and turns on the server provider.
   PAS-05 an organisation: create it, open it, invite by e-mail (the invite mail arrives).
   PAS-06 sign out and sign in again with the passphrase; a wrong one says so without telling whether the address exists.
   Run: node app/test/p-accounts.smoke.js */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP_DIR = path.resolve(__dirname, "..");
const { startSaas, tokenIn, PASS } = require("../../server/test/p-accounts-helpers");
let n = 0; const fails = []; let browser;
let id = "PAS-00"; const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };

(async () => {
  browser = await chromium.launch();
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pas-")), "app");
  fs.symlinkSync(APP_DIR, link, "dir");
  let h = null, ctx = null; const errs = [];
  try {
    // ---------------------------------------------------------------- PAS-01 off without a hosted server
    id = "PAS-01";
    {
      const c0 = await browser.newContext(); const p0 = await c0.newPage();
      await p0.goto("file://" + path.join(APP_DIR, "index.html"));
      await p0.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      const r = await p0.evaluate(async () => { await Lazy.load("acct"); await TrellisAccount.probe(); return { info: TrellisAccount.info(), calls: TrellisAccount.test.calls, sec: SETTINGS_SECTIONS.some(s => s.id === "acct") }; });
      ok(r.info === null && r.calls === 0 && !r.sec, "no Account section and no request on a file:// page");
      await c0.close();
    }
    h = await startSaas({ TRELLIS_SYNC_WEB_DIR: link, TRELLIS_SYNC_SPACES: "1" });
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
    if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) {
    fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message));
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    if (h) await h.close();
    fs.rmSync(path.dirname(link), { recursive: true, force: true });
  }
  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
