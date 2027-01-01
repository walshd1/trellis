/* What opens the library from outside (js/sync/access-ui.js; docs/ASSUMED-BREACH.md stages 1 to 3), on a real sync server.
 *   ACS-01 a token made elsewhere: the open device is told at once; "Not you? Pause it" pauses it on the server; the list names
 *          it, what it read, and resumes and revokes it
 *   ACS-02 "Cut everything off": one confirmation; tokens stop, this device goes on syncing, "Let them run again" resumes what
 *          the server sends out
 *   ACS-03 a secret's name is text, whatever it holds
 *   ACS-04 making a token offers the whole library apart from Read, unticked
 *   ACS-05 a decoy: made, shown once, marked in the list; when it is tried the open device is told and goes on working
 * Run: node app/test/access-ui.smoke.js */
"use strict";
const { browserType, until } = require("./browser-lib.js");
const path = require("path");
const { startSyncServer } = require("./sync-server-lib.js");
const TOKEN = "acs-smoke-library-token-0123456789abcdef";
let n = 0, id = "ACS-00"; const SC = require("./smoke-lib.js").serialChecks(); const ok = (c, m) => { n++; SC.check(c, id + ": " + m); };
const fails = [];

(async () => {
  const browser = await browserType.launch();
  const h = await startSyncServer({ tmpPrefix: "acs-smoke-", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: path.resolve(__dirname, ".."), TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" } });
  const base = `http://localhost:${h.port}`;
  const call = async (method, p, token, body) => { const r = await fetch(h.base + p, { method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; };
  try {
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" })).newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
    await p.goto(base + "/index.html#inbox"); await until(p, () => typeof S !== "undefined" && S.ready === true);
    await p.evaluate(async t => {
      await lzJS("security/recovery-phrase"); const w = await RecoveryPhrase.newPhrase(); TrellisStorage.meta.set("deviceName", "Laptop");
      TrellisStorage.meta.set("w5dServer", { url: location.origin, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" });
      await SyncEnc.enable(w, { phrase: true, remember: true }); createTask({ title: "Plan", status: "next" }); await syncNow("selfhosted-web");
    }, TOKEN);
    await until(p, () => !!(TrellisStorage.meta.get("w5dServer", {}) || {}).deviceId);

    id = "ACS-01";
    const t = (await call("POST", "/v1/api-tokens", TOKEN, { label: "Old <b>script</b>", scopes: ["read"] })).json;
    await p.evaluate(() => syncNow("selfhosted-web")); // the log is read after each sync; the event stream is checked below
    await until(p, () => !!document.querySelector('#dvNotices [data-kind="secret-made"]'));
    const note = await p.evaluate(() => { const e = document.querySelector('#dvNotices [data-kind="secret-made"]'); return { text: e.textContent, b: !!e.querySelector("b"), role: e.getAttribute("role") }; });
    ok(/Old <b>script<\/b>/.test(note.text) && /API token/.test(note.text) && note.role === "status", "the open device is told what was made: " + note.text);
    const status = tok => call("GET", "/v1/tasks", tok).then(r => r.status);
    const first = await status(t.token); await p.click('#dvNotices [data-kind="secret-made"] [data-act="acs-act"]'); await until(p, () => !document.querySelector('#dvNotices [data-kind="secret-made"]'));
    ok(first !== 401 && (await call("GET", "/v1/tasks", t.token)).json.code === "secret_paused", "paused from the notice");
    await p.evaluate(() => go("settings/sync")); const row = `[data-acs-id="${t.id}"]`; await p.waitForSelector(row);
    ok(/Paused/.test(await p.textContent(row)) && /ends /.test(await p.textContent(row)), "the list says so, and when it ends");
    await p.click(row + ' [data-do="resume"]'); await until(p, s => !/Paused/.test(document.querySelector(s).textContent), row); ok((await call("GET", "/v1/tasks", t.token)).json.code !== "secret_paused", "resumed");
    p.once("dialog", d => d.accept()); await p.click(row + ' [data-do="revoke"]'); await until(p, s => !document.querySelector(s), row); ok(await status(t.token) === 401, "revoked");
    id = "ACS-03"; ok(!note.b && await p.evaluate(() => !document.querySelector("#acsList ~ .dv-list b b")), "the name is shown as text");

    id = "ACS-02";
    await until(p, () => ServerFeatures.push.state === "live"); await p.evaluate(() => { const f = DevicesUI.notices; window.__live = []; DevicesUI.notices = (l, live) => { if (live) window.__live.push(...l.map(e => e.name)); return f(l, live); }; });
    const u = (await call("POST", "/v1/api-tokens", TOKEN, { label: "Backup", scopes: ["read"] })).json;
    await until(p, () => /Backup/.test((document.querySelector('#dvNotices [data-kind="secret-made"]') || {}).textContent)); ok(await p.evaluate(() => window.__live.includes("Backup")), "told at once, through the event stream: " + await p.evaluate(() => JSON.stringify([ServerFeatures.push.state, ServerFeatures.push.lastError, window.__live])));
    await p.click('[data-act="acs-cut"]'); await p.waitForSelector('#modalWrap form[data-form="acs-cut"]'); ok((await call("GET", "/v1/tasks", u.token)).status !== 401, "nothing happens before the confirmation");
    await p.click('#modalWrap form[data-form="acs-cut"] button.danger'); await until(p, () => !document.querySelector('#modalWrap form[data-form="acs-cut"]'));
    ok(await status(u.token) === 401, "the token stopped");
    ok(await p.evaluate(() => syncNow("selfhosted-web").then(() => "ok", e => String(e && e.message))) === "ok", "this device still syncs");
    await p.waitForSelector('[data-act="acs-out"]'); await p.click('[data-act="acs-out"]'); await until(p, () => !document.querySelector('[data-act="acs-out"]')); ok(true, "the server may send out again");

    id = "ACS-04";
    await until(p, () => !!document.querySelector('input[name="scope"][value="library"]')); ok(await p.evaluate(() => !document.querySelector('input[name="scope"][value="library"]').checked && document.querySelector('input[name="scope"][value="read"]').checked), "Read alone is ticked");

    id = "ACS-05";
    await p.click('[data-act="acs-decoy"]'); await p.fill('[data-form="acs-decoy"] input[name="label"]', "Old <i>note</i>"); await p.click('[data-form="acs-decoy"] .btn.primary'); await p.waitForSelector("#acsDecoy");
    const decoy = await p.inputValue("#acsDecoy"); ok(/^tapi_/.test(decoy), "shown once, and it looks like a token"); await p.keyboard.press("Escape"); await until(p, () => !document.querySelector("#acsDecoy"));
    const dRow = await p.evaluate(() => { const e = [...document.querySelectorAll("[data-acs-id]")].find(x => /Old <i>note<\/i>/.test(x.textContent)); return e && { t: e.textContent, i: !!e.querySelector("i"), pause: !!e.querySelector('[data-do="pause"]') }; });
    ok(dRow && /opens nothing/.test(dRow.t) && !dRow.i && !dRow.pause, "marked as a decoy in the list");
    const tried = await status(decoy); await until(p, () => !!document.querySelector('#dvNotices [data-kind="secret-decoy"]')); ok(tried === 401 && /Someone tried your decoy .Old <i>note<\/i>/.test(await p.textContent('#dvNotices [data-kind="secret-decoy"]')), "tried: the open device is told at once");
    await p.evaluate(() => syncNow("selfhosted-web")); ok(await p.evaluate(async () => (await DevicesUI.request("/v1/access")).status === 200), "this device goes on working from the same address");
    await p.click('#dvNotices [data-kind="secret-decoy"] [data-act="acs-show"]'); await p.click('[data-act="acs-release"]'); ok(await until(p, () => /accepted from every address/.test(document.querySelector("#toasts").textContent)), "and tokens can be let back in");
    ok(errs.length === 0, "no page errors: " + errs.join("; "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message.slice(0, 600)); }
  await browser.close(); await h.close();
  console.log(`access-ui smoke: ${n} checks, ${fails.length} failed`); process.exit(fails.length ? 1 : 0);
})();
