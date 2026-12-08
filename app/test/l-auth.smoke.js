/* Server administration page (package l-auth; server/src/admin.js, server/src/admin-page.js; docs/SECURITY-MODEL.md §4).
 * The page is served by the sync server itself (no web-app folder needed), so this runs from the worktree too.
 *   LAS-01 a fresh server: the bootstrap form; the setup key, a name and a password create the first administrator
 *   LAS-02 TOTP enrolment: a QR code and the key as text; a code this test computes (RFC 6238) confirms it; 10 recovery
 *          codes are shown once; the console opens on the audit log, whose rows include the enrolment
 *   LAS-03 sign out, sign in again: name and password, then the code step (a recovery code here: no 30 s wait); the chain
 *          check says intact; the audit log filters by action; Libraries lists the library; Sessions marks this one
 *   LAS-04 the page runs under its CSP (no inline script) without errors or CSP violations; the session cookie is HttpOnly
 *          (document.cookie never shows it); the setup key no longer rotates (403 admin_required)
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/l-auth.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const crypto = require("crypto");
const { spawn } = require("child_process");
const TOTP = require("../../server/src/totp");
let n = 0;
const ok0 = id => (c, m) => { n++; if (!c) throw new Error(id + " check failed: " + m); console.log("  ok - " + id + ": " + m); };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
const TOKEN = "las-smoke-owner-0123456789abcdef";
const PW = "a long admin password";

/** Start the sync server on a free port with a fresh data folder → {base, close, dataDir}. */
async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "las-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [path.resolve(__dirname, "../../server/src/server.js")], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/health").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

(async () => {
  const browser = await chromium.launch(); let h = null; let id = "LAS-01";
  try {
    h = await startServer();
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    p.on("dialog", d => d.accept());
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    let ok = ok0(id);
    await p.goto(h.base + "/admin");
    await p.waitForSelector('input[name="setupKey"]');
    ok(await p.isVisible("text=Create the first administrator"), "a fresh server shows the bootstrap form");
    await p.fill('input[name="setupKey"]', TOKEN); await p.fill('input[name="name"]', "alice"); await p.fill('input[name="password"]', PW);
    await p.click('button[type="submit"]');

    id = "LAS-02"; ok = ok0(id);
    await p.waitForSelector('[data-test="totp-secret"]');
    const secret = await p.textContent('[data-test="totp-secret"]');
    ok(/^[A-Z2-7]{32}$/.test(secret), "the key is shown as text");
    ok(await p.evaluate(() => { const i = document.querySelector("img.qr"); return !!i && i.naturalWidth > 100; }), "and as a QR code image");
    await p.fill('input[name="code"]', TOTP.totp(TOTP.base32Decode(secret), Date.now()));
    await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="recovery-codes"]');
    const codes = await p.$$eval('[data-test="recovery-codes"] code', els => els.map(e => e.textContent));
    ok(codes.length === 10 && codes.every(c => /^[A-Z2-7]{5}-[A-Z2-7]{5}$/.test(c)), "10 recovery codes shown");
    await p.click("text=I have saved them, continue");
    await p.waitForSelector('[data-test="audit-row"]');
    const events = await p.$$eval('[data-test="audit-row"] td:nth-child(3)', els => els.map(e => e.textContent));
    ok(events.includes("admin.mfa-enrol") && events.includes("admin.create") && events.includes("setup-key.use"), "the audit log shows the bootstrap and enrolment: " + events.slice(0, 5).join(", "));

    id = "LAS-03"; ok = ok0(id);
    await p.click('[data-tab="account"]'); await p.waitForSelector("text=Sign out");
    await p.click("button:has-text('Sign out')");
    await p.waitForSelector('h2:has-text("Sign in")'); // not input[name=name]: the Account tab's "Add an administrator" form has one too
    ok(!(await p.isVisible('input[name="setupKey"]')), "after enrolment the sign-in form shows, not the bootstrap one");
    await p.fill('input[name="name"]', "alice"); await p.fill('input[name="password"]', PW); await p.click('button[type="submit"]');
    await p.waitForSelector("text=Two-step verification");
    await p.click("text=Use a recovery code instead");
    await p.fill('input[name="recovery"]', codes[0].toLowerCase()); await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="audit-row"]');
    ok(true, "signed in with the password and a recovery code");
    await p.click("text=Check the chain"); await p.waitForFunction(() => /Chain intact/.test(document.querySelector('[data-test="audit-verify"]').textContent));
    ok(true, "the chain check says intact");
    await p.fill('input[aria-label="Action starts with"]', "admin.signin"); await p.click("button:has-text('Filter')");
    await p.waitForFunction(() => [...document.querySelectorAll('[data-test="audit-row"] td:nth-child(3)')].every(t => t.textContent === "admin.signin"));
    ok((await p.$$('[data-test="audit-row"]')).length >= 2, "filtered to sign-ins");
    await p.click('[data-tab="libraries"]'); await p.waitForSelector("table code");
    const lib = crypto.createHash("sha256").update(TOKEN).digest("hex").slice(0, 12);
    ok((await p.textContent("table")).includes(lib), "Libraries lists the configured library");
    await p.click('[data-tab="sessions"]'); await p.waitForSelector("text=this session");
    ok(true, "Sessions marks this session");

    id = "LAS-04"; ok = ok0(id);
    ok(!(await p.evaluate(() => document.cookie)).includes("tads_"), "the session cookie is HttpOnly");
    ok(!(await p.evaluate(() => document.querySelector("script:not([src])"))), "no inline script on the page");
    ok(errs.length === 0, "no page errors or CSP violations: " + errs.join(" | "));
    const r = await fetch(h.base + "/v1/setup-key", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: "{}" });
    ok(r.status === 403 && (await r.json()).code === "admin_required", "the setup key no longer rotates itself");
    await ctx.close();
    console.log(`l-auth smoke: ${n} checks passed`);
  } catch (e) { console.error(`FAIL ${id}: ${e.stack || e}`); process.exitCode = 1; }
  finally { await browser.close(); if (h) h.close(); }
})();
