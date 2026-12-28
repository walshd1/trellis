/* Admin passkeys on the server administration page (package m-webauthn; server/src/admin.js, admin-page.js, webauthn.js;
 * docs/SECURITY-MODEL.md §4). Chromium's virtual authenticator (CDP WebAuthn.enable / addVirtualAuthenticator: ctap2,
 * internal, resident keys, user verification) stands in for a passkey. The page is served by the sync server itself (no
 * web-app folder), at http://localhost:<port> (a WebAuthn RP id must be a host name, not an IP address).
 *   MWA-01 a fresh server: bootstrap, then "Use a passkey or security key instead" of TOTP: the passkey is made, 10 recovery
 *          codes are shown, the console opens; the audit log shows admin.passkey-add
 *   MWA-02 sign out, sign in: name and password, then "Use passkey": the console opens; the header and the Sessions tab say
 *          how (password + security key); the Account tab lists the passkey
 *   MWA-03 the policy switch on the Account tab; a recovery code then opens a limited session: the warning banner, only the
 *          Account tab; "Sign in with a passkey to open the console" lifts the limits
 *   MWA-04 no page errors or CSP violations
 * Firefox / WebKit (TRELLIS_BROWSER, test/browser-lib.js): Playwright has no virtual authenticator there, so MWA-01…03 stop
 * at the bootstrap form offering the passkey (a "skip - …: needs Chromium" line says what was not checked); MWA-04 runs.
 * Run: node app/test/admin-passkeys.smoke.js */
"use strict";
const { browserType, isChromium, launchOptions, skipChromiumOnly } = require("./browser-lib.js");
const { startSyncServer } = require("./sync-server-lib.js");
let n = 0;
const ok0 = id => (c, m) => { n++; if (!c) throw new Error(id + " check failed: " + m); console.log("  ok - " + id + ": " + m); };
const TOKEN = "mwa-smoke-owner-0123456789abcdef";
const PW = "a long admin password";

/** Start the sync server on a free port with a fresh data folder → {base, close, dataDir}. */
async function startServer() {
  const h = await startSyncServer({ tmpPrefix: "mwa-smoke-", probe: "/health", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" } });
  return { base: `http://localhost:${h.port}`, dataDir: h.dataDir, close: h.close };
}

(async () => {
  // Firefox and WebKit resolve localhost to the loopback address themselves: the resolver flag is for Chromium only
  const browser = await browserType.launch(launchOptions(["--host-resolver-rules=MAP localhost 127.0.0.1"])); let h = null; let id = "MWA-01";
  try {
    h = await startServer();
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    p.on("dialog", d => d.accept());
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    let cdp = null, authenticatorId = null;
    if (isChromium) {
      cdp = await ctx.newCDPSession(p);
      await cdp.send("WebAuthn.enable");
      ({ authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }));
    }
    let ok = ok0(id);
    await p.goto(h.base + "/admin");
    await p.waitForSelector('input[name="setupKey"]');
    await p.fill('input[name="setupKey"]', TOKEN); await p.fill('input[name="name"]', "alice"); await p.fill('input[name="password"]', PW);
    await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="use-passkey"]');
    if (!isChromium) { // no virtual authenticator: the bootstrap offers the passkey; the passkey steps need Chromium
      ok(true, "the bootstrap offers a passkey instead of TOTP");
      for (const sid of ["MWA-01", "MWA-02", "MWA-03"]) skipChromiumOnly(sid, "CDP virtual authenticator");
      id = "MWA-04"; ok = ok0(id);
      ok(errs.length === 0, "no page errors or CSP violations: " + errs.join(" | "));
      await ctx.close();
      console.log(`admin-passkeys.smoke.js: ${n} checks passed`);
      return;
    }
    await p.click('[data-test="use-passkey"]');
    await p.fill('input[name="pkname"]', "Laptop");
    await p.click('[data-test="pk-enrol"]');
    await p.waitForSelector('[data-test="recovery-codes"]');
    const codes = await p.$$eval('[data-test="recovery-codes"] code', els => els.map(e => e.textContent));
    ok(codes.length === 10, "the passkey is made and 10 recovery codes are shown");
    const creds = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
    ok(creds.credentials.length === 1 && creds.credentials[0].rpId === "localhost", "the authenticator holds one credential for RP id localhost");
    await p.click("text=I have saved them, continue");
    await p.waitForSelector('[data-test="audit-row"]');
    const events = await p.$$eval('[data-test="audit-row"] td:nth-child(3)', els => els.map(e => e.textContent));
    ok(events.includes("admin.passkey-add") && events.includes("admin.mfa-enrol"), "the audit log shows the enrolment: " + events.slice(0, 4).join(", "));

    id = "MWA-02"; ok = ok0(id);
    await p.click('[data-tab="account"]'); await p.waitForSelector('[data-test="passkey-row"]');
    ok((await p.textContent('[data-test="passkey-row"]')).includes("Laptop"), "the Account tab lists the passkey");
    await p.click("button:has-text('Sign out')");
    await p.waitForSelector('h2:has-text("Sign in")');
    await p.fill('input[name="name"]', "alice"); await p.fill('input[name="password"]', PW); await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="pk-signin"]');
    await p.click('[data-test="pk-signin"]');
    await p.waitForSelector('nav [data-tab="audit"]');
    ok(/password \+ security key/.test(await p.textContent("#who")), "the header says how: " + (await p.textContent("#who")));
    await p.click('[data-tab="sessions"]'); await p.waitForSelector('[data-test="session-amr"]');
    ok((await p.$$eval('[data-test="session-amr"]', els => els.map(e => e.textContent))).includes("password + security key"), "the Sessions tab shows how each session signed in");

    id = "MWA-03"; ok = ok0(id);
    await p.click('[data-tab="account"]'); await p.waitForSelector('[data-test="policy-switch"]');
    await p.check('[data-test="policy-switch"]');
    await p.waitForFunction(() => document.querySelector('[data-test="policy-switch"]') && document.querySelector('[data-test="policy-switch"]').checked);
    const st = await p.evaluate(async () => (await fetch("/admin/api/settings")).json());
    ok(st.requirePhishingResistant === true, "the switch writes the server setting");
    await p.click("button:has-text('Sign out')");
    await p.waitForSelector('h2:has-text("Sign in")');
    await p.fill('input[name="name"]', "alice"); await p.fill('input[name="password"]', PW); await p.click('button[type="submit"]');
    await p.waitForSelector("text=Use a recovery code instead");
    await p.click("text=Use a recovery code instead");
    await p.fill('input[name="recovery"]', codes[0]); await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="recovery-banner"]');
    ok(true, "a recovery code under the policy shows the warning banner");
    ok((await p.$$("nav [data-tab]")).length === 1 && !!(await p.$('nav [data-tab="account"]')), "only the Account tab is offered");
    const e0 = errs.length; ok((await p.evaluate(async () => (await fetch("/admin/api/audit")).status)) === 403, "the server refuses the other tabs' routes"); errs.splice(e0); // the probe's own 403 console line
    await p.click('[data-test="pk-leave-recovery"]');
    await p.waitForSelector('nav [data-tab="audit"]');
    ok(!(await p.$('[data-test="recovery-banner"]')), "signing in with the passkey lifts the limits");
    await p.click('[data-tab="audit"]'); await p.waitForSelector('[data-test="audit-row"]');
    const ev2 = await p.$$eval('[data-test="audit-row"] td:nth-child(3)', els => els.map(e => e.textContent));
    ok(ev2.includes("admin.recovery-used") && ev2.includes("admin.policy"), "the bypass and the policy change are in the audit log");

    id = "MWA-04"; ok = ok0(id);
    ok(errs.length === 0, "no page errors or CSP violations: " + errs.join(" | "));
    await ctx.close();
    console.log(`admin-passkeys.smoke.js: ${n} checks passed`);
  } catch (e) { console.error(`FAIL ${id}: ${e.stack || e}`); process.exitCode = 1; }
  finally { await browser.close(); if (h) h.close(); }
})();
