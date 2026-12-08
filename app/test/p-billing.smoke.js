/* The Plan part of Settings → Sync → Account (package p-billing; js/sync/account.js, strings acct.bill*). Ids PBS-xx.
   The sync server runs in this process in hosted mode with billing against a local fake Stripe server
   (server/test/p-billing-helpers.js), serving this app/ through a symbolic link; the provider's pages are never opened
   (TrellisAccount.test.go records the link instead); never the network.
   PBS-01 signed in: the Plan part shows the free plan, test mode and one upgrade button per paid plan and interval
   PBS-02 an upgrade button asks the server for a checkout link and leaves for it
   PBS-03 back with #trellis-billing=done after the webhooks: a note, then the paid plan, its renewal date and "Manage
          billing", which leaves for the portal link
   Run: node app/test/p-billing.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP_DIR = path.resolve(__dirname, "..");
const { startBilling, subObj } = require("../../server/test/p-billing-helpers");
const { PASS } = require("../../server/test/p-accounts-helpers");
let n = 0; let id = "PBS-00";
const ok = (c, m) => { n++; if (!c) throw new Error(id + " check failed: " + m); console.log("  ok - " + id + ": " + m); };

(async () => {
  const browser = await chromium.launch();
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pbs-")), "app");
  fs.symlinkSync(APP_DIR, link, "dir");
  let h = null; const errs = [];
  try {
    h = await startBilling({ TRELLIS_SYNC_WEB_DIR: link });
    const acct = await h.signup("plan@example.org");
    const base = h.base.replace("127.0.0.1", "localhost");
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage();
    p.on("pageerror", e => errs.push(String(e && e.message)));
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
    const ready = async () => { await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 }); await p.evaluate(async () => { await Lazy.load("acct"); await TrellisAccount.probe(); window.__went = []; TrellisAccount.test.go = u => window.__went.push(u); }); };
    const sec = sel => `#viewBody [data-sec="acct"] ${sel}`;
    const section = async () => { await p.evaluate(() => openSettingsAt("acct")); await p.waitForSelector(sec(".acct"), { timeout: 10000 }); };

    id = "PBS-01";
    await p.goto(base + "/"); await ready(); await section();
    await p.fill(sec('form[data-form="acct-signin"] input[name="email"]'), "plan@example.org");
    await p.fill(sec('form[data-form="acct-signin"] input[name="passphrase"]'), PASS);
    await p.click(sec('form[data-form="acct-signin"] button.primary'));
    await p.waitForSelector(sec('[data-act="acct-buy"]'), { timeout: 15000 });
    const txt = await p.textContent(sec(".acct"));
    ok(/Plan: Free/.test(txt) && /Test mode/.test(txt), "the free plan and the test-mode note");
    const buttons = await p.$$eval(sec('[data-act="acct-buy"]'), els => els.map(e => e.dataset.v + "/" + e.dataset.i));
    ok(buttons.join(",") === "pro/month,pro/year", "one button per paid personal plan and interval: " + buttons.join(","));
    ok(!(await p.$(sec('[data-act="acct-portal"]'))), "nothing to manage yet");

    id = "PBS-02";
    await p.click(sec('[data-act="acct-buy"][data-i="year"]'));
    await p.waitForFunction(() => window.__went.length === 1, null, { timeout: 10000 });
    ok(/^https:\/\/checkout\.stripe\.test\//.test((await p.evaluate(() => window.__went))[0]), "leaves for the checkout link");
    ok(h.stripe.last("/v1/checkout/sessions").form["line_items[0][price]"] === "price_proYear01", "for the yearly price");

    id = "PBS-03";
    const cus = h.stripe.last("/v1/checkout/sessions").form.customer;
    await h.deliver("checkout.session.completed", { id: "cs_test_smoke0001", object: "checkout.session", mode: "subscription", customer: cus, subscription: "sub_smoke000001", client_reference_id: "account:" + acct.account.id, payment_status: "paid", metadata: { trellis_plan: "pro" } });
    await h.deliver("customer.subscription.created", subObj({ id: "sub_smoke000001", customer: cus, price: "price_proYear01" }));
    await p.goto(base + "/#trellis-billing=done"); await ready();
    await p.waitForFunction(() => /Thank you/.test((document.querySelector('#viewBody [data-sec="acct"] [data-acct-msg]') || {}).textContent || ""), null, { timeout: 15000 });
    ok(!/trellis-billing/.test(await p.evaluate(() => location.href)), "the note shows and the address is cleaned");
    await p.waitForFunction(() => /Plan: Pro/.test((document.querySelector('#viewBody [data-sec="acct"] .acct') || {}).textContent || ""), null, { timeout: 15000 });
    ok(/Renews on 2027-01-04/.test(await p.textContent(sec(".acct"))) && !(await p.$(sec('[data-act="acct-buy"]'))), "the paid plan with its renewal date; no upgrade buttons while subscribed");
    await p.click(sec('[data-act="acct-portal"]'));
    await p.waitForFunction(() => window.__went.length === 1, null, { timeout: 10000 });
    ok(/^https:\/\/billing\.stripe\.test\//.test((await p.evaluate(() => window.__went))[0]), "Manage billing leaves for the portal link");
    ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
    console.log(`p-billing.smoke.js: ${n} checks passed`);
  } catch (e) { console.error("FAILED " + id + ": " + (e && e.stack || e)); process.exitCode = 1; }
  finally { if (h) await h.close(); await browser.close(); fs.rmSync(path.dirname(link), { recursive: true, force: true }); }
})();
