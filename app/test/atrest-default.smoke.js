/* Encryption of this device's data by default, in the page: the first-start dialog (js/security/atrest-setup.js), its hook
 * (js/core/ui-render.js atRestAsk) and the marker in Settings → App lock. docs/SECURITY-MODEL.md "App lock"; CONTRACT.md
 * "Encryption at rest" → First start. The dialog does not open under automation by itself: these pages set ATREST_ASK_AUTO.
 *   ARD-01 first start: the dialog opens by itself, before the quick tour; its refusals (different passphrases, a weak one,
 *          an unticked box) change nothing and keep what was typed
 *   ARD-02 a passphrase: locked with it and encrypted; after a reload nothing of the library is readable in storage, the
 *          start waits for the passphrase, and the question does not come back
 *   ARD-03 going without needs a confirmation that says what it means; then nothing is encrypted, the next start does not
 *          ask, and Settings shows "Not encrypted" with a button that opens the dialog again
 *   ARD-04 Escape is no choice: nothing is recorded and the next start asks again
 *   ARD-05 encrypting fails: the new lock is taken away again, the data stays as it was, and the dialog says so
 *   ARD-06 a passphrase lock from before: its passphrase is asked for (a wrong one is refused), then the data is encrypted;
 *          a PIN lock is not asked
 *   ARD-07 (Chromium) after encrypting, a passkey can be added and opens the encrypted data at the next start
 * Run: node app/test/atrest-default.smoke.js   (ONLY=ARD-01 runs one) */
"use strict";
const { isChromium, skipChromiumOnly } = require("./browser-lib.js");
const { suite } = require("./smoke-lib.js");
const { T, run } = suite("atrest-default smoke");
const PASS = "plum kettle orbit sandwich", TITLE = "Zanzibar launch plan";
const ASK = { http: true, init: [() => { window.ATREST_ASK_AUTO = true; }] };
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const view = (p, v) => p.waitForSelector(`#modalWrap:not([hidden]) .ars-dlg[data-ars="${v}"]`, { timeout: 20000 });
const fill = async (p, a, b, ack) => { await p.fill('.ars-dlg [name="pass"]', a); if (b !== null) await p.fill('.ars-dlg [name="pass2"]', b); await p.setChecked('.ars-dlg [name="ack"]', ack); };
const submit = p => p.click('.ars-dlg button[type="submit"]');
const msg = (p, re) => p.waitForFunction(s => new RegExp(s).test((document.querySelector("[data-ars-msg]") || {}).textContent || ""), re, { timeout: 20000 });
const state = p => p.evaluate(() => ({ lock: !!localStorage.getItem("trellis-lock-v1"), sealed: !!localStorage.getItem("trellis-atrest-v1"), ask: localStorage.getItem("trellis-atrest-ask-v1") }));
const encrypted = p => p.waitForFunction(() => localStorage.getItem("trellis-atrest-ask-v1") === '"on"', null, { timeout: 30000 });
const reload = async p => { await p.reload(); await ready(p); };
/** Reload an encrypted page: the lock screen waits, with no library open. */
const reloadSealed = async p => { await p.reload(); await p.waitForFunction(() => !!document.getElementById("lkIn") && typeof TrellisAtRest !== "undefined" && TrellisAtRest.waiting(), null, { timeout: 20000 }); };
/** No dialog comes: the start has asked what it asks (atRestAsk resolves) and none is open. */
const notAsked = p => p.evaluate(async () => { await atRestAsk(); return !document.querySelector(".ars-dlg"); });
/** All of localStorage and every IndexedDB record, as one text. */
const raw = p => p.evaluate(async () => {
  let out = JSON.stringify(Object.assign({}, localStorage));
  for (const d of await indexedDB.databases()) {
    const db = await new Promise(r => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); if (!db) continue;
    for (const s of db.objectStoreNames) out += JSON.stringify(await new Promise(r => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => r([]); }));
    db.close();
  }
  return out;
});

run(async () => {
  await T("ARD-01", async ({ p, ok }) => {
    await view(p, "new"); ok(!(await p.$("#w7u-tour")), "the dialog opens by itself, without the tour");
    ok(await p.evaluate(() => { const d = document.querySelector('#modalWrap [role="dialog"]'); return d.getAttribute("aria-modal") === "true" && d.contains(document.activeElement); }), "a modal dialog with the focus inside");
    await fill(p, PASS, PASS + "x", true); await submit(p); await msg(p, "different");
    await fill(p, "password1234", "password1234", true); await submit(p); await msg(p, "common|easy to guess");
    await fill(p, PASS, PASS, false); await submit(p); await msg(p, "tick the box");
    ok((await p.inputValue('.ars-dlg [name="pass"]')) === PASS, "a refusal keeps what was typed");
    const s = await state(p); ok(!s.lock && !s.sealed && s.ask === null, "refusals set no lock, encrypt nothing and record nothing");
  }, { http: true, init: [() => { window.ATREST_ASK_AUTO = window.W7U_TOUR_AUTO = true; }] });
  await T("ARD-02", async ({ p, ok }) => {
    await view(p, "new"); await p.evaluate(t => { createTask({ title: t, status: "inbox" }); saveSettings(); }, TITLE);
    await fill(p, PASS, PASS, true); await submit(p); await encrypted(p);
    const rec = await p.evaluate(() => AppLock.rec()); ok(rec.kind === "pass" && rec.idle === 15 && rec.hide === false, "locked with the passphrase, after 15 minutes without use");
    await reloadSealed(p); ok(!(await raw(p)).includes(TITLE), "after a reload the task is not readable in storage");
    await p.fill("#lkIn", PASS); await p.keyboard.press("Enter"); await ready(p);
    ok(await p.evaluate(t => Object.values(S.tasks).some(x => x.title === t), TITLE), "the passphrase brings it back"); ok(await notAsked(p), "the question does not come back");
  }, ASK);
  await T("ARD-03", async ({ p, ok }) => {
    await view(p, "new"); await p.click('.ars-dlg [data-v="skip"]'); await view(p, "skip");
    ok(/can then read your tasks/.test(await p.textContent("[data-ars-consequence]")) && (await state(p)).ask === null, "it says what going without means, and nothing is recorded yet");
    await p.click('[data-act="ars-skip-go"]'); const s = await state(p); ok(s.ask === '"skip"' && !s.lock && !s.sealed, "confirmed: recorded, no lock, not encrypted");
    await reload(p); ok(await notAsked(p), "the next start does not ask");
    await p.evaluate(() => go("settings/general")); await p.waitForSelector('#lkSet [data-atr="none"] [data-atr-plain]'); ok(true, "Settings shows that the data is not encrypted");
    await p.click('#lkSet [data-act="ars-open"]'); await view(p, "new"); ok(true, "its button opens the dialog again");
  }, ASK);
  await T("ARD-04", async ({ p, ok }) => {
    await view(p, "new"); await p.keyboard.press("Escape"); await p.waitForFunction(() => document.getElementById("modalWrap").hidden);
    ok((await state(p)).ask === null, "Escape records nothing"); await reload(p); await view(p, "new"); ok(true, "the next start asks again");
  }, ASK);
  await T("ARD-05", async ({ p, ok }) => {
    await view(p, "new"); await p.evaluate(t => { createTask({ title: t, status: "inbox" }); TrellisAtRest.enable = async () => { throw Object.assign(Error("no room"), { code: "verify" }); }; }, TITLE);
    await fill(p, PASS, PASS, true); await submit(p); await msg(p, "wasn't turned on");
    const s = await state(p); ok(!s.lock && !s.sealed && s.ask === null, "no lock is left behind and nothing is recorded"); ok(await p.evaluate(t => Object.values(S.tasks).some(x => x.title === t), TITLE), "the data is as it was");
  }, ASK);
  await T("ARD-06", async ({ p, ok }) => {
    await view(p, "new"); const lock = (kind, secret) => p.evaluate(async ([kind, secret]) => { await AppLock.setLock(kind, secret, { idle: 0, hide: false }); }, [kind, secret]);
    const open = async secret => { await p.reload(); await p.waitForSelector("#lkIn"); await p.fill("#lkIn", secret); await p.keyboard.press("Enter"); await ready(p); await p.waitForFunction(() => !isLocked()); };
    await lock("pin", "4821"); await open("4821"); ok(await notAsked(p), "a PIN lock is not asked");
    await p.evaluate(() => AppLock.clearLock()); await lock("pass", PASS); await open(PASS); await view(p, "have");
    await fill(p, "wrong passphrase", null, true); await submit(p); await msg(p, "wrong"); ok(!(await state(p)).sealed, "a wrong passphrase encrypts nothing");
    await p.evaluate(() => { const k = "trellis-lock-v1", r = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(Object.assign(r, { fails: 0, until: 0 }))); });
    await fill(p, PASS, null, true); await submit(p); await encrypted(p); ok((await state(p)).sealed, "the lock's passphrase encrypts the data");
  }, ASK);
  if (!isChromium) skipChromiumOnly("ARD-07", "CDP virtual authenticator");
  else await T("ARD-07", async ({ p, ok }) => {
    await p.goto(p.url().replace("127.0.0.1", "localhost")); await ready(p); // a passkey needs a host name
    await view(p, "new"); await fill(p, PASS, PASS, true); await submit(p); await view(p, "done");
    await p.click('[data-act="ars-pk"]'); await p.waitForFunction(() => document.getElementById("modalWrap").hidden && !!AppLock.rec().pk, null, { timeout: 20000 }); ok(true, "a passkey is added");
    await reloadSealed(p); await p.click('#lkPk'); await ready(p); ok(true, "the passkey opens the encrypted data");
  }, Object.assign({}, ASK, { allow: u => u.startsWith("http://localhost:"), before: async (p, ctx) => {
    const c = await ctx.newCDPSession(p); await c.send("WebAuthn.enable");
    await c.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } });
  } }));
});
