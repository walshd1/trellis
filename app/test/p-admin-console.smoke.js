/* The server administration page's hosted-service consoles (server/src/admin-page.js tabs Accounts, Billing, Abuse,
   Status; packages p-accounts, p-billing, p-edge). Ids PACS-xx. The sync server runs in this process in hosted mode with
   billing against a local fake Stripe server, abuse controls and the status page (server/test/p-billing-helpers.js); a
   local fake mailer; never the network.
   PACS-01 enrol the first administrator in the page; the console shows the Accounts, Billing, Abuse and Status tabs
   PACS-02 Accounts: the list, search by e-mail, open one, comp the pro plan, schedule and cancel its deletion
   PACS-03 Billing: the test-mode banner, the plans and the comped payer's row
   PACS-04 Abuse: add a ban, see it listed, lift it; no open reports
   PACS-05 Status: post an incident whose title is markup (shown as text), resolve it
   PACS-06 the page ran under its CSP with no script errors or violations
   Run: node app/test/p-admin-console.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const TOTP = require("../../server/src/totp");
const { startBilling } = require("../../server/test/p-billing-helpers");
const { TOKEN_A } = require("../../server/test/helpers");
let n = 0; let id = "PACS-00";
const ok = (c, m) => { n++; if (!c) throw new Error(id + " check failed: " + m); console.log("  ok - " + id + ": " + m); };

(async () => {
  const browser = await chromium.launch(); let h = null;
  try {
    h = await startBilling({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_STATUS_PAGE: "1" });
    const a = await h.signup("ada@example.org"); await h.signup("bob@example.org");
    const base = h.base.replace("127.0.0.1", "localhost");
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    p.on("dialog", d => d.accept());
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));

    id = "PACS-01";
    await p.goto(base + "/admin");
    await p.waitForSelector('input[name="setupKey"]');
    await p.fill('input[name="setupKey"]', TOKEN_A); await p.fill('input[name="name"]', "alice"); await p.fill('input[name="password"]', "a long admin password");
    await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="totp-secret"]');
    const secret = await p.textContent('[data-test="totp-secret"]');
    await p.fill('input[name="code"]', TOTP.totp(TOTP.base32Decode(secret), h.t.now));
    await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="recovery-codes"]');
    await p.click("text=I have saved them, continue");
    await p.waitForSelector('[data-test="audit-row"]');
    const tabs = await p.$$eval("nav [data-tab]", els => els.map(e => e.dataset.tab));
    ok(["accounts", "billing", "abuse", "status"].every(t => tabs.includes(t)), "the hosted-service tabs show: " + tabs.join(", "));

    id = "PACS-02";
    await p.click('[data-tab="accounts"]'); await p.waitForSelector('[data-test="acct-row"]');
    ok((await p.$$('[data-test="acct-row"]')).length === 2, "both accounts listed");
    await p.fill('[data-test="acct-search"]', "ADA@");
    await p.waitForFunction(() => document.querySelectorAll('[data-test="acct-row"]').length === 1);
    ok((await p.textContent('[data-test="acct-row"]')).includes("ada@example.org"), "search by e-mail (any case)");
    await p.click('[data-test="acct-open"]'); await p.waitForSelector('[data-test="acct-comp"]');
    await p.selectOption('[data-test="acct-plan"]', "pro"); await p.click('[data-test="acct-comp"]');
    await p.waitForFunction(() => /Planpro/.test(document.querySelector("#tab table:last-of-type, #tab").textContent));
    ok((await h.app.accounts.loadAccount(a.ns)).plan === "pro", "the comp set the plan");
    await p.click('[data-test="acct-delete"]'); await p.waitForSelector('[data-test="acct-undelete"]');
    ok(!!(await h.app.accounts.loadAccount(a.ns)).deletion, "deletion scheduled");
    await p.click('[data-test="acct-undelete"]'); await p.waitForSelector('[data-test="acct-delete"]');
    ok(!(await h.app.accounts.loadAccount(a.ns)).deletion, "and cancelled");

    id = "PACS-03";
    await p.click('[data-tab="billing"]'); await p.waitForSelector('[data-test="billing-test-mode"]');
    ok(/Test mode/.test(await p.textContent('[data-test="billing-test-mode"]')), "the test-mode banner");
    ok((await p.textContent("#tab")).includes("price_proMonth01"), "the plans with their prices");
    const row = await p.textContent('[data-test="sub-row"]');
    ok(row.includes("ada@example.org") && row.includes("pro by admin:"), "the comped payer's row: " + row.slice(0, 80));

    id = "PACS-04";
    await p.click('[data-tab="abuse"]'); await p.waitForSelector('[data-test="ban-key"]');
    await p.fill('[data-test="ban-key"]', "ip:192.0.2.9"); await p.click('[data-test="ban-add"]');
    await p.waitForSelector('[data-test="ban-row"]');
    ok((await p.textContent('[data-test="ban-row"]')).includes("ip:192.0.2.9") && h.app.edge.abuse.banned("ip:192.0.2.9"), "a ban is added and listed");
    await p.click('[data-test="ban-lift"]'); await p.waitForFunction(() => !document.querySelector('[data-test="ban-row"]'));
    ok(!h.app.edge.abuse.banned("ip:192.0.2.9"), "and lifted");
    ok(/No reports/.test(await p.textContent("#tab")), "no open reports");

    id = "PACS-05";
    await p.click('[data-tab="status"]'); await p.waitForSelector('[data-test="inc-title"]');
    await p.fill('[data-test="inc-title"]', '<img src=x onerror="window.__pwned=1">Slow sync');
    await p.fill('[data-test="inc-message"]', "Looking into it");
    await p.check('input[type="checkbox"][value="api"]');
    await p.click('[data-test="inc-post"]'); await p.waitForSelector('[data-test="inc-row"]');
    ok((await p.textContent('[data-test="inc-row"]')).includes('<img src=x onerror="window.__pwned=1">Slow sync'), "markup in a title is shown as text");
    ok(!(await p.evaluate(() => window.__pwned)) && !(await p.$('[data-test="inc-row"] img')), "and never runs");
    await p.click('[data-test="inc-resolve"]');
    await p.waitForFunction(() => /resolved/.test(document.querySelector('[data-test="inc-row"]').textContent));
    ok(true, "resolved");

    id = "PACS-06";
    ok(errs.length === 0, "no script errors or CSP violations" + (errs.length ? ": " + errs.join(" | ") : ""));
    console.log(`p-admin-console.smoke.js: ${n} checks passed`);
  } catch (e) { console.error("FAILED " + id + ": " + (e && e.stack || e)); process.exitCode = 1; }
  finally { if (h) await h.close(); await browser.close(); }
})();
