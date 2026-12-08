/* Phrase sign-in follow-up (package i-phrase): off by default, revocable, follows a changed recovery phrase
 * (js/security/recovery-phrase.js, js/sync/sync-settings.js pxRpHTML, js/sync/sync.js SyncEnc.rotate/matches; server
 * /v1/recovery in server/src/app.js; docs/SECURITY-MODEL.md "Recovery phrase as the account").
 * Needs the sync server serving the page, so run it from a folder outside .claude/ (the server refuses dot-folder paths).
 *   IPH-01 turning encryption on with a generated phrase: the "let these words sign in" switch starts unchecked and nothing
 *          is registered on the server; Settings → Sync shows phrase sign-in Off with "Turn on phrase sign-in…"
 *   IPH-02 Turn on…: other words are refused (they don't open the key); the right words register; the server says on and
 *          Settings shows "On since <date>"; a second device signs in with the words
 *   IPH-03 Change recovery phrase…: new words shown and typed back; the key rotates and the sign-in token is replaced: the
 *          old words get 401 (and the key change signs the device added with them out, j-devices), the server copy no longer opens with the old words but
 *          does with the new ones; a third device signs in with the new words and its data decrypts
 *   IPH-04 Turn off (after a confirmation naming the loss of access and listing the devices the words added): the words'
 *          sign-in token gets 401 at once, and the device that signed in with them (it has since registered its own
 *          credential, j-devices) is removed too, reason phrase-off (k-data); its next sync says why
 *   IPH-05 the sign-in update after a phrase change fails (503): the dialog says the key already rotated and the old words
 *          still sign in; Try again replaces the token (old 401, new 200)
 *   IPH-06 a typed passphrase rotation elsewhere: Settings warns the words may be out of date (Update… / Turn off), and
 *          Change recovery phrase… is gone
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/i-phrase.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
let n = 0; const fails = [];
const ok0 = id => (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
const TOKEN = "iph-smoke-owner-0123456789abcdef";
/** Start the sync server serving this app folder on a free port, with a fresh data folder → {base, close}. */
async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "iph-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" });
  const ch = spawn(process.execPath, [path.resolve(APP_DIR, "../server/src/server.js")], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

(async () => {
  const browser = await chromium.launch(); const ctxs = []; let h = null; let id = "IPH-01";
  try {
    h = await startServer();
    const get = (p, tok) => fetch(h.base + p, { headers: { Authorization: "Bearer " + tok } });
    /** A fresh browser context on the server's page (only the server is reachable) → {p, ev}. */
    const dev = async () => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" }); ctxs.push(ctx); const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort())); await p.goto(h.base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }); return { p, ev: (f, a) => p.evaluate(f, a) }; };
    /** Sign a device in with words (Settings → Sync → Sign in with a recovery phrase) → the status the server gave. */
    const signIn = async (D, words) => {
      if (!(await D.ev(() => !!document.querySelector('#modalWrap form[data-form="rp-signin"]')))) { // a refused try leaves the form open
        await D.ev(() => go("settings/sync")); await D.p.waitForSelector('[data-act="rp-open"][data-v="signin"]', { timeout: 10000 });
        await D.p.click('[data-act="rp-open"][data-v="signin"]'); await D.p.waitForSelector('#modalWrap form[data-form="rp-signin"]');
      }
      await D.ev(() => { RecoveryPhrase.test.signin = null; }); await D.p.fill("#modalWrap .rp-in", words); await D.p.click('#modalWrap form[data-form="rp-signin"] button.primary');
      await D.p.waitForFunction(() => RecoveryPhrase.test.signin !== null, null, { timeout: 15000 }); return D.ev(() => RecoveryPhrase.test.signin);
    };
    const rpState = D => D.p.waitForSelector(".px-rp-signin[data-rp-state]:not([data-rp-state=checking])", { timeout: 10000 }).then(() => D.ev(() => document.querySelector(".px-rp-signin").dataset.rpState));

    // IPH-01 default off
    let ok = ok0(id);
    const A = await dev();
    await A.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); createTask({ title: "Sealed phrase task", status: "next" }); }, [h.base, TOKEN]);
    await A.ev(() => go("settings/sync")); await A.p.waitForSelector('[data-act="rp-open"][data-v="new"]', { timeout: 10000 });
    await A.p.click('[data-act="rp-open"][data-v="new"]'); await A.p.waitForSelector('#modalWrap [data-act="rp-next"]', { timeout: 10000 });
    const words = await A.ev(() => RecoveryPhrase.test.phrase);
    await A.p.click('#modalWrap [data-act="rp-next"]'); await A.p.waitForSelector('#modalWrap form[data-form="rp-confirm"]');
    ok(await A.ev(() => { const c = document.querySelector('#modalWrap input[name="signin"]'); return !!c && !c.checked; }), "the phrase sign-in switch is there and starts unchecked");
    await A.p.fill("#modalWrap .rp-in", words); await A.p.click('#modalWrap form[data-form="rp-confirm"] button.primary');
    await A.p.waitForFunction(() => SyncEnc.state().on && SyncEnc.state().unlocked && SyncEnc.state().phrase && !PX.encBusy && !PX.syncBusy, null, { timeout: 30000 });
    ok(await A.ev(() => RecoveryPhrase.test.registered === undefined), "nothing was sent to register a sign-in token");
    ok((await (await get("/v1/recovery", TOKEN)).json()).set === false, "the server has no phrase sign-in");
    ok((await signIn(await dev(), words)) === 401, "the words don't sign in on a new device");
    await A.ev(() => go("settings/sync"));
    ok(await rpState(A) === "off" && await A.ev(() => !!document.querySelector('.px-rp-signin [data-act="rp-open"][data-v="regon"]')), "Settings → Sync: phrase sign-in Off, with Turn on phrase sign-in…");

    // IPH-02 turn on
    id = "IPH-02"; ok = ok0(id);
    await A.p.click('.px-rp-signin [data-act="rp-open"][data-v="regon"]'); await A.p.waitForSelector('#modalWrap form[data-form="rp-regon"]');
    await A.p.fill("#modalWrap .rp-in", await A.ev(() => RecoveryPhrase.newPhrase())); await A.p.click('#modalWrap form[data-form="rp-regon"] button.primary');
    await A.p.waitForSelector("#modalWrap .afa-err", { timeout: 15000 });
    ok(/don't open this library's encryption/.test(await A.p.textContent("#modalWrap .afa-err")) && await A.ev(() => RecoveryPhrase.test.registered === undefined), "other words are refused before anything is registered");
    await A.p.fill("#modalWrap .rp-in", words); await A.p.click('#modalWrap form[data-form="rp-regon"] button.primary');
    await A.p.waitForFunction(() => RecoveryPhrase.test.registered === 201, null, { timeout: 15000 });
    const st = await (await get("/v1/recovery", TOKEN)).json(); ok(st.set === true && !!st.createdAt, "GET /v1/recovery: on since " + st.createdAt);
    await A.ev(() => go("settings/sync")); await A.p.waitForFunction(() => { const e = document.querySelector(".px-rp-signin"); return e && e.dataset.rpState === "on"; }, null, { timeout: 10000 });
    ok(/On since/.test(await A.p.textContent(".px-rp-signin")) && await A.ev(() => !!document.querySelector('.px-rp-signin [data-act="px-rp-off"]')), "Settings shows On since <date> with Turn off phrase sign-in");
    const B = await dev(); ok((await signIn(B, words)) === 200, "a second device signs in with the words");
    await B.p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Sealed phrase task") && !PX.encBusy, null, { timeout: 30000 });
    const bTok = await B.ev(() => TrellisStorage.meta.get("w5dServer", {}).token);

    // IPH-03 change the phrase
    id = "IPH-03"; ok = ok0(id);
    await A.ev(() => go("settings/sync")); await A.p.waitForSelector('[data-act="rp-open"][data-v="change"]', { timeout: 10000 });
    await A.p.click('[data-act="rp-open"][data-v="change"]'); await A.p.waitForSelector('#modalWrap [data-act="rp-next"]');
    const words2 = await A.ev(() => RecoveryPhrase.test.phrase); ok(words2 && words2 !== words, "a new 12-word phrase is shown");
    await A.p.click('#modalWrap [data-act="rp-next"]'); await A.p.waitForSelector('#modalWrap form[data-form="rp-confirm"]');
    await A.p.fill("#modalWrap .rp-in", words); await A.p.click('#modalWrap form[data-form="rp-confirm"] button.primary'); await A.p.waitForSelector("#modalWrap .afa-err");
    ok(await A.ev(() => !RecoveryPhrase.test.rotated), "typing the old words back is refused (the new ones must be written down)");
    await A.p.fill("#modalWrap .rp-in", words2); await A.p.click('#modalWrap form[data-form="rp-confirm"] button.primary');
    await A.p.waitForFunction(() => RecoveryPhrase.test.changed >= 1 && !PX.syncBusy, null, { timeout: 30000 });
    const oldTok = await A.ev(w => RecoveryPhrase.signInToken(w), words); const newTok = await A.ev(w => RecoveryPhrase.signInToken(w), words2);
    ok(/^tdv_/.test(bTok) && bTok !== oldTok, "(the second device signed in with the old words, then registered its own credential: j-devices)");
    ok((await get("/v1/data", oldTok)).status === 401 && (await get("/v1/recovery", oldTok)).status === 401, "the old words no longer sign in (401)");
    ok((await get("/v1/data", bTok)).status === 401, "and the key change signed the second device out (its credential belongs to the old key)");
    ok((await get("/v1/recovery", newTok)).status === 200, "the new words sign in");
    const raw = await (await get("/v1/data", TOKEN)).text();
    const opens = await A.ev(async ([raw, w1, w2]) => {
      const env = TrellisSync.asEnvelope(raw); if (!env) return "no envelope";
      const tryKey = async w => { try { await TrellisSync.openEnvelope(env, await TrellisSync.deriveKey(w, env.salt, env.kdf || TrellisSync.ENC_ITER)); return true; } catch (e) { return false; } };
      return { old: await tryKey(w1), now: await tryKey(w2) };
    }, [raw, words, words2]);
    ok(opens.old === false && opens.now === true, "the server copy opens with the new words, not the old: " + JSON.stringify(opens));
    ok(await A.ev(() => SyncEnc.state().phrase && !document.querySelector("#modalWrap .rp-dlg")), "the dialog closed; encryption still counts as phrase-based");
    const C = await dev();
    ok((await signIn(C, words)) === 401 && /don't sign in to that server/.test(await C.p.textContent("#modalWrap .afa-err")), "a new device with the old words is refused");
    ok((await signIn(C, words2)) === 200, "a new device signs in with the new words");
    await C.p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Sealed phrase task") && !PX.encBusy, null, { timeout: 30000 });
    ok(true, "and its data decrypts with the new phrase");

    // IPH-04 turn off
    id = "IPH-04"; ok = ok0(id);
    const cTok = await C.ev(() => TrellisStorage.meta.get("w5dServer", {}).token);
    ok((await get("/v1/data", cTok)).status === 200, "(the third device is signed in)");
    await A.ev(() => go("settings/sync")); await A.p.waitForSelector('.px-rp-signin [data-act="px-rp-off"]', { timeout: 10000 }); await A.p.click('.px-rp-signin [data-act="px-rp-off"]');
    await A.p.waitForSelector('#modalWrap [data-act="rp-off-go"]');
    const cDev = ((await (await get("/v1/devices", TOKEN)).json()).devices || []).find(d => d.how === "recovery");
    ok(!!cDev, "(the third device is listed as added with the recovery words)");
    await A.p.waitForSelector('#modalWrap [data-rp-off-devices="1"]', { timeout: 10000 });
    const offText = await A.p.textContent("#modalWrap .rp-dlg");
    ok(/lose access at once/.test(offText) && (await get("/v1/data", cTok)).status === 200, "Turn off asks first, saying signed-in devices lose access; nothing changed yet");
    ok(offText.includes(cDev.name) && /will be removed too/.test(offText) && /added by approval/.test(offText), "the confirmation lists the device the words added (" + cDev.name + ") and says approved devices stay");
    await A.p.click('#modalWrap [data-act="rp-off-go"]'); await A.p.waitForFunction(() => RecoveryPhrase.test.unregistered === 200, null, { timeout: 10000 });
    ok((await get("/v1/data", newTok)).status === 401 && (await get("/v1/events", newTok)).status === 401, "the words' sign-in token gets 401 at once");
    const cGone = await get("/v1/data", cTok); const cBody = await cGone.json().catch(() => ({}));
    ok(cGone.status === 401 && cBody.code === "device_removed" && cBody.reason === "phrase-off", "the device the words added is removed with them (k-data): " + cGone.status + " " + cBody.reason);
    ok(await A.ev(() => RecoveryPhrase.test.removedDevices === 1) && (await A.ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + e))) === "ok", "the turning-off device says one device was removed and keeps syncing");
    await C.ev(() => syncNow("selfhosted-web").catch(() => 0));
    await C.p.waitForSelector("#modalWrap [data-dv-notice]", { timeout: 20000 });
    ok(/phrase sign-in was turned off/.test(await C.p.textContent("#modalWrap [data-dv-notice]")), "the removed device says why at its next sync");
    await A.ev(() => go("settings/sync")); await A.p.waitForFunction(() => { const e = document.querySelector(".px-rp-signin"); return e && e.dataset.rpState === "off"; }, null, { timeout: 10000 });
    ok(true, "Settings shows Off again");

    // IPH-05 the sign-in update fails after the key rotated: the dialog says so and Try again finishes it
    id = "IPH-05"; ok = ok0(id);
    await A.p.click('.px-rp-signin [data-act="rp-open"][data-v="regon"]'); await A.p.waitForSelector('#modalWrap form[data-form="rp-regon"]');
    await A.ev(() => { RecoveryPhrase.test.registered = null; }); await A.p.fill("#modalWrap .rp-in", words2); await A.p.click('#modalWrap form[data-form="rp-regon"] button.primary');
    await A.p.waitForFunction(() => RecoveryPhrase.test.registered === 201, null, { timeout: 15000 });
    const fail = r => (r.request().method() === "PUT" ? r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"busy"}' }) : r.continue());
    await A.p.route(h.base + "/v1/recovery", fail);
    await A.ev(() => go("settings/sync")); await A.p.waitForSelector('[data-act="rp-open"][data-v="change"]'); await A.p.click('[data-act="rp-open"][data-v="change"]'); await A.p.waitForSelector('#modalWrap [data-act="rp-next"]');
    const words3 = await A.ev(() => RecoveryPhrase.test.phrase); await A.p.click('#modalWrap [data-act="rp-next"]'); await A.p.waitForSelector('#modalWrap form[data-form="rp-confirm"]');
    await A.p.fill("#modalWrap .rp-in", words3); await A.p.click('#modalWrap form[data-form="rp-confirm"] button.primary');
    await A.p.waitForSelector('#modalWrap [data-act="rp-retry"]', { timeout: 30000 });
    const txt = await A.p.textContent("#modalWrap .rp-dlg");
    ok(/503/.test(txt) && /already uses the new phrase/.test(txt) && /old words still sign in/.test(txt), "the failure is clear: encryption already rotated, the old words still sign in, Try again / Turn off offered");
    const tok2 = await A.ev(w => RecoveryPhrase.signInToken(w), words2); const tok3 = await A.ev(w => RecoveryPhrase.signInToken(w), words3);
    ok((await get("/v1/recovery", tok2)).status === 200 && (await get("/v1/recovery", tok3)).status === 401, "(the server still has the previous words)");
    await A.p.unroute(h.base + "/v1/recovery", fail); await A.p.click('#modalWrap [data-act="rp-retry"]');
    await A.p.waitForFunction(() => RecoveryPhrase.test.changed >= 2 && !document.querySelector("#modalWrap .rp-dlg"), null, { timeout: 30000 });
    ok((await get("/v1/recovery", tok2)).status === 401 && (await get("/v1/recovery", tok3)).status === 200, "Try again replaces the sign-in: the previous words get 401, the new ones sign in");

    // IPH-06 the passphrase changed elsewhere (Change sync passphrase): Settings warns that phrase sign-in may be out of date
    id = "IPH-06"; ok = ok0(id);
    await A.ev(() => SyncEnc.rotate("a typed passphrase, not words")); await A.ev(() => go("settings/sync"));
    await A.p.waitForFunction(() => { const e = document.querySelector(".px-rp-signin"); return e && e.dataset.rpState === "on"; }, null, { timeout: 10000 });
    ok(/encryption key changed/.test(await A.p.textContent(".px-rp-signin")) && await A.ev(() => !SyncEnc.state().phrase && !document.querySelector('[data-act="rp-open"][data-v="change"]')), "the warning shows, and Change recovery phrase… is gone with a typed passphrase");
    ok(await A.ev(() => !!document.querySelector('.px-rp-signin [data-act="rp-open"][data-v="regon"]') && !!document.querySelector('.px-rp-signin [data-act="px-rp-off"]')), "with Update phrase sign-in… and Turn off");
    const errs = [A, B, C].flatMap(D => D.p.errs); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const c of ctxs) await c.close().catch(() => {}); if (h) h.close(); await browser.close(); }
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
