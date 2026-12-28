/* Devices (package j-devices; docs/SECURITY-MODEL.md "5d. Devices"; server routes server/README.md "Devices"). Ids JDS-xx.
   Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/ (as g-collab.smoke.js).
   Pages are on http://localhost:<port> (WebAuthn needs a host name, not an address).
   JDS-01 migration: a device holding the library token registers itself at its next sync: it then keeps only its own id
          and credential (derived from the sync key), the library token is gone from device meta, a one-time notice says
          so, and Settings → Sync → Devices lists it as "This device".
   JDS-02 pairing with the PIN: a new device shows a code; the approving device types it and both show the same 6-digit
          code; Approve asks for the app lock PIN every time (an unlock just before counts for nothing); a wrong PIN sends
          nothing; the right one sends the key end to end and the new device decrypts the library with its own credential.
          The new device then trusts the approving device's signing key for key changes (js/sync/sync-rot.js).
   JDS-03 lockout: repeated wrong PINs bring the app lock's back-off; during it even the right PIN sends nothing; after it
          the right PIN approves.
   JDS-04 passkey: "Use passkey" with a virtual authenticator approves; user verification off, or a cancelled assertion,
          sends nothing.
   JDS-05 no PIN and no passkey: the approving device offers Set a PIN or the recovery words; wrong words send nothing; the
          right words approve.
   JDS-06 notices: an addition shows on an open device at once with "Not you? Remove it".
   JDS-07 remove (erase on by default): the confirmation says the device erases its data when it next connects; an open
          device sees "<name> was removed from your library by <name>" at once, an offline one at its next sync, the
          removed one sees nothing; the removed device's next sync erases its data and shows the notice with "Ask to be added
          again"; its old credential answers 401 device_removed.
   JDS-08 re-add: "Ask to be added again" pairs as a new device; the approver sees "Previously removed: <name>"; approved,
          it decrypts again with a new id; the old credential still 401; the "Not you? Remove it" link removes it.
   JDS-09 erase off: a removed device keeps its data, stops syncing and says so.
   JDS-10 key rotation: the dialog says the other devices will be signed out; afterwards they are (reason rotated, never
          erased) and the rotating device keeps syncing.
   JDS-11 pairing limits (package k-pairrate): wrong codes lock the library's pairing; the claim dialog says how long to
          wait ("Try again in N seconds", from Retry-After) and the open device shows "Several wrong pairing codes were
          entered" (the server here locks after 3 wrong codes).
   JDS-12 CPL-01: a page load whose address carries "#trellis-removed=…&url=…" (a link) changes no sync setting, shows no
          notice and the address is cleared; only this tab's own erase record (history.state from removed()) shows it.
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); JDS-04's passkey needs Chromium's virtual authenticator (CDP),
   so other engines approve that device with the PIN instead (a "skip - JDS-04: needs Chromium" line).
   Run: node app/test/device-pairing.smoke.js */
"use strict";
const { browserType, isChromium, skipChromiumOnly } = require("./browser-lib.js");
const path = require("path");
const { startSyncServer } = require("./sync-server-lib.js");
const APP_DIR = path.resolve(__dirname, "..");
let n = 0; const fails = []; let browser;
const SC = require("./smoke-lib.js").serialChecks(); let id = "JDS-00"; const ok = (c, m) => { n++; SC.check(c, id + ": " + m); };
const TOKEN = "jdv-smoke-library-token-0123456789abcdef";
const PIN = "2468";
/** The sync server serving this app/ on a free port with a fresh data folder → {base, close}. */
async function startServer() {
  const h = await startSyncServer({ tmpPrefix: "jdv-smoke-", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0", TRELLIS_SYNC_PAIR_RATE_MAX: "100", TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX: "3",
    // JDS-11: the wrong codes are counted in a fixed window from the first one (60 s by default); on a starved machine the
    // three wrong codes could straddle its end, the count started again and the fourth code got "no device waiting" instead
    // of the lock. A 10-minute window keeps the three in one (the lock itself still lasts 1 minute)
    TRELLIS_SYNC_RATE_WINDOW_MS: "600000" } });
  return { base: `http://localhost:${h.port}`, api: h.base, close: h.close };
}

(async () => {
  browser = await browserType.launch();
  const ctxs = [], all = []; let h = null;
  const get = (p, tok) => fetch(h.api + p, { headers: { Authorization: "Bearer " + tok } });
  /** A request from device d's page (its fetch adds the proof of its device key: a bound credential works only there, docs/SECURITY-MODEL.md 5h) → status. */
  const viaPage = (d, p, tok) => d.ev(([p, t]) => fetch(location.origin + p, { headers: { Authorization: "Bearer " + t } }).then(r => r.status), [p, tok]);
  /** A device: its own browser context on the server's page, named name. */
  const dev = async (name, o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" }); ctxs.push(ctx);
    const p = await ctx.newPage(); const d = { p, ctx, name, errs: [], ev: (f, a) => p.evaluate(f, a) };
    p.on("pageerror", e => d.errs.push(e.message)); all.push(d);
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    if (isChromium && o.webauthn) { d.cdp = await ctx.newCDPSession(p); await d.cdp.send("WebAuthn.enable"); d.auth = (await d.cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })).authenticatorId; }
    await d.ev(() => 0).catch(() => 0);
    await open(d);
    return d;
  };
  /** (Re)load a device's page and name it. */
  const open = async d => { await d.p.goto(h.base + "/index.html#inbox"); await d.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }); await d.ev(n => TrellisStorage.meta.set("deviceName", n), d.name); };
  const sync = d => d.ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + ((e && (e.status || e.code)) || e)));
  const hasTask = (d, t) => d.ev(t => Object.values(S.tasks).some(x => x.title === t), t);
  const cfgOf = d => d.ev(() => TrellisStorage.meta.get("w5dServer", {}) || {});
  const devicesSection = async d => { await d.ev(() => go("settings/sync")); await d.p.waitForSelector(".dv-list .dv-row, [data-dv-state]", { timeout: 15000 }); };
  /** Pair device nd through approver ap up to the comparison codes → {codeN, codeA}. */
  async function pairToCodes(nd, ap, o = {}) {
    if (!o.again) {
      await nd.ev(() => go("settings/sync")); await nd.p.waitForSelector('[data-act="dv-pair-start"]', { timeout: 15000 }); await nd.p.click('[data-act="dv-pair-start"]');
    }
    await nd.p.waitForSelector('#modalWrap form[data-form="dv-pair-start"]', { timeout: 15000 });
    ok(await nd.p.inputValue('#modalWrap form[data-form="dv-pair-start"] input[name="url"]') === h.base, nd.name + ": the address starts as this page's own");
    await nd.p.fill('#modalWrap form[data-form="dv-pair-start"] input[name="name"]', nd.name);
    await nd.p.click('#modalWrap form[data-form="dv-pair-start"] button.primary');
    await nd.p.waitForSelector("#modalWrap [data-dv-code]", { timeout: 15000 });
    const code = await nd.p.getAttribute("#modalWrap [data-dv-code]", "data-dv-code");
    await devicesSection(ap); await ap.p.click('[data-act="dv-add"]');
    await ap.p.fill('#modalWrap form[data-form="dv-claim"] input[name="code"]', code); await ap.p.click('#modalWrap form[data-form="dv-claim"] button.primary');
    await ap.p.waitForSelector("#modalWrap [data-dv-sas]", { timeout: 20000 }); await nd.p.waitForSelector("#modalWrap [data-dv-sas]", { timeout: 20000 });
    const codes = { codeN: await nd.p.getAttribute("#modalWrap [data-dv-sas]", "data-dv-sas"), codeA: await ap.p.getAttribute("#modalWrap [data-dv-sas]", "data-dv-sas") };
    if (!o.hold) await nd.p.click('#modalWrap [data-act="dv-pair-same"]'); // the new device confirms the code too (o.hold: the case does it)
    return codes;
  }
  /** The new device's request state as the server tells it (its own view, with its secret). */
  const reqState = async nd => { const P = await nd.ev(() => ({ id: DevicesUI._P.id, secret: DevicesUI._P.secret })); const r = await fetch(h.api + "/v1/devices/pair-request/" + P.id, { headers: { "X-Pair-Secret": P.secret } }); return r.status === 200 ? (await r.json()).state : "gone:" + r.status; };
  const sentCount = ap => ap.ev(() => DevicesUI.test.sent.length);
  /** Type pin into the approval's PIN box and wait for the app lock's answer ("ok" | "wrong" | "wait"). */
  const approvePin = async (ap, pin) => { await ap.ev(() => { DevicesUI.test.factor = null; }); await ap.p.fill('#modalWrap form[data-form="dv-approve"] input[name="pin"]', pin); await ap.p.click('#modalWrap form[data-form="dv-approve"] button.primary'); await ap.p.waitForFunction(() => DevicesUI.test.factor !== null, null, { timeout: 15000 }); return ap.ev(() => DevicesUI.test.factor); };
  const waitPaired = async (nd, task) => { await nd.p.waitForFunction(t => !!(TrellisStorage.meta.get("w5dServer", {}) || {}).deviceId && Object.values(S.tasks).some(x => x.title === t), task, { timeout: 30000 }); };
  const notices = d => d.ev(() => [...document.querySelectorAll("#dvNotices .dv-notice")].map(e => ({ kind: e.dataset.kind, dev: e.dataset.dev, text: e.textContent })));

  try {
    h = await startServer();
    // ---------------------------------------------------------------- JDS-01 migration
    id = "JDS-01";
    const A = await dev("Laptop A", { webauthn: true });
    const words = await A.ev(async t => {
      await lzJS("security/recovery-phrase"); const w = await RecoveryPhrase.newPhrase();
      TrellisStorage.meta.set("w5dServer", { url: location.origin, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" });
      await SyncEnc.enable(w, { phrase: true, remember: true }); createTask({ title: "Sealed devices task", status: "next" }); return w;
    }, TOKEN);
    ok(await sync(A) === "ok", "device A syncs with the library token");
    const cA = await cfgOf(A);
    ok(/^tdv_[A-Za-z0-9_-]{43}$/.test(cA.token) && /^[A-Za-z0-9_-]{22}$/.test(cA.deviceId) && !cA.devCred, "A now holds its own id and credential");
    ok(await A.ev(() => !JSON.stringify(TrellisStorage.meta.all()).includes("jdv-smoke-library-token")), "the library token is gone from device meta");
    ok(await A.ev(async () => { const c = TrellisStorage.meta.get("w5dServer", {}); return c.token === await TrellisDeviceAuth.credential(c.devGuid, SyncEnc.ring.getKey(SyncEnc.ring.salt)); }), "the credential is the one the sync key and the device's secret id derive");
    ok(await A.ev(() => /now signs in with its own key/.test(document.body.textContent)) && await A.ev(() => TrellisStorage.meta.get("devNotice", false)) === true, "a one-time notice says so");
    const list0 = await (await get("/v1/devices", TOKEN)).json();
    ok(list0.devices.length === 1 && list0.devices[0].id === cA.deviceId && list0.devices[0].how === "token" && list0.settings.wipe === true, "the server lists it, added with the token; erase is on by default");
    ok(!JSON.stringify(list0).includes(cA.devGuid) && !JSON.stringify(list0).includes(cA.token), "the list holds neither the secret device id nor the credential");
    ok(await viaPage(A, "/v1/data", cA.token) === 200, "the credential signs in (from its own device: it is bound to the device's key)");
    await devicesSection(A);
    ok(await A.ev(id => { const r = document.querySelector(`.dv-row[data-dv-id="${id}"]`); return !!r && /This device/.test(r.textContent) && /Sign out/.test(r.textContent); }, cA.deviceId), "Settings → Sync → Devices lists it as This device");
    // A gets an app lock PIN (and later a passkey)
    await A.ev(() => go("settings/general")); await A.p.waitForSelector('#lkSet form[data-form="lk-on"]', { timeout: 15000 });
    await A.p.fill('#lkSet input[name="a"]', PIN); await A.p.fill('#lkSet input[name="b"]', PIN); await A.p.click('#lkSet form[data-form="lk-on"] button[type="submit"]');
    await A.p.waitForSelector('#lkSet form[data-form="lk-pk-add"]', { timeout: 15000 });

    // ---------------------------------------------------------------- JDS-02 pairing with the PIN
    id = "JDS-02";
    const B = await dev("Phone B");
    ok(await B.ev(() => !Object.values(S.tasks).some(t => t.title === "Sealed devices task")), "(B starts empty)");
    const c2 = await pairToCodes(B, A, { hold: true });
    ok(/^\d{3} \d{3}$/.test(c2.codeA) && c2.codeA === c2.codeN, "both screens show the same 6-digit code: " + c2.codeA);
    ok(/Approve new device: Phone B/.test(await A.p.textContent("#modalWrap .dv-a")), "the approver names the new device");
    // an unlock just before counts for nothing
    await A.ev(() => AppLock.lock()); await A.p.waitForSelector("#appLock #lkIn", { timeout: 10000 }); await A.p.fill("#lkIn", PIN); await A.p.press("#lkIn", "Enter");
    await A.p.waitForFunction(() => !document.getElementById("appLock"), null, { timeout: 15000 });
    await A.p.waitForSelector('#modalWrap [data-act="dv-approve"]', { timeout: 5000 }).catch(() => null);
    if (!(await A.p.$('#modalWrap [data-act="dv-approve"]'))) throw new Error("the approval dialog did not survive the lock");
    await A.p.click('#modalWrap [data-act="dv-approve"]');
    await A.p.waitForSelector('#modalWrap form[data-form="dv-approve"] input[name="pin"]', { timeout: 10000 });
    ok(await sentCount(A) === 0 && await reqState(B) === "revealed", "after an unlock just before, Approve still asks for the PIN; nothing sent");
    ok(await A.ev(() => !!document.querySelector('#modalWrap [data-act="dv-pk"]')) === false, "(no passkey yet: no Use passkey)");
    ok(await approvePin(A, "1357") === "wrong", "(a wrong PIN)");
    ok(/isn't the PIN/.test(await A.p.textContent("#modalWrap [data-dv-ferr]")) && await sentCount(A) === 0 && await reqState(B) === "revealed", "a wrong PIN sends nothing");
    await approvePin(A, PIN); await A.p.waitForSelector("#modalWrap [data-dv-done]", { timeout: 15000 });
    ok(await sentCount(A) === 1, "the right PIN sends the approval");
    // the new device takes the key only after its own person said the codes match: an approval alone (which a server could
    // make up, with a box holding a key of its own) finishes nothing
    await B.p.waitForFunction(() => !!DevicesUI._P.box, null, { timeout: 20000 });
    ok(await B.ev(() => DevicesUI._P.step === "sas" && !!document.querySelector('#modalWrap [data-act="dv-pair-same"]') && !(TrellisStorage.meta.get("w5dServer", {}) || {}).deviceId && !SyncEnc.state().on), "approved, but B has not confirmed its code: no key adopted, nothing registered");
    await B.p.click('#modalWrap [data-act="dv-pair-same"]');
    await waitPaired(B, "Sealed devices task");
    const cB = await cfgOf(B);
    ok(/^tdv_/.test(cB.token) && cB.deviceId && cB.deviceId !== cA.deviceId && await B.ev(() => SyncEnc.state().on && SyncEnc.state().unlocked), "B decrypts the library with its own credential and the key it was sent");
    ok(await B.ev(async () => { const c = TrellisStorage.meta.get("w5dServer", {}); return c.token === await TrellisDeviceAuth.credential(c.devGuid, SyncEnc.ring.getKey(SyncEnc.ring.salt)); }), "B's credential is derived the same way");
    // signed key changes (js/sync/sync-rot.js): the box also carried the fingerprints A trusts, so B follows a key change A signs without asking
    const fpsA = await A.ev(async () => (await SyncRot.pinsOut()).pins.map(p => p.id)), pinsB = await B.ev(() => Object.keys(SyncRot.state().pins));
    ok(fpsA.length >= 1 && fpsA.every(f => pinsB.includes(f)), "B trusts the device that approved it for key changes: " + fpsA.length + " of " + pinsB.length);
    await A.ev(() => closeModal());

    // ---------------------------------------------------------------- JDS-03 lockout
    id = "JDS-03";
    const C = await dev("Tablet C");
    await pairToCodes(C, A); await A.p.click('#modalWrap [data-act="dv-approve"]'); await A.p.waitForSelector('#modalWrap form[data-form="dv-approve"]');
    const tries = []; for (let i = 0; i < 4; i++) tries.push(await approvePin(A, "0000"));
    ok(tries.join() === "wrong,wrong,wrong,wrong", "wrong PINs are refused: " + tries.join());
    ok(await approvePin(A, PIN) === "wait" && /Too many wrong attempts/.test(await A.p.textContent("#modalWrap [data-dv-ferr]")), "then the app lock's back-off starts");
    ok(await sentCount(A) === 1 && await reqState(C) === "revealed", "during the back-off even the right PIN sends nothing");
    await A.p.waitForTimeout(15500);
    await approvePin(A, PIN); await A.p.waitForSelector("#modalWrap [data-dv-done]", { timeout: 15000 });
    await waitPaired(C, "Sealed devices task"); ok(true, "after the back-off the right PIN approves and C decrypts");
    await A.ev(() => closeModal());

    // ---------------------------------------------------------------- JDS-04 passkey
    id = "JDS-04";
    if (isChromium) { // the app lock's passkey: made with the CDP virtual authenticator
      await A.ev(() => go("settings/general")); await A.p.waitForSelector('#lkSet form[data-form="lk-pk-add"]', { timeout: 15000 });
      await A.p.fill('#lkSet form[data-form="lk-pk-add"] input[name="c"]', PIN); await A.p.click('#lkSet form[data-form="lk-pk-add"] button[type="submit"]');
      await A.p.waitForSelector('#lkSet [data-lk-pk="on"]', { timeout: 15000 });
    }
    const Dd = await dev("Desktop D");
    if (isChromium) {
      await pairToCodes(Dd, A); await A.p.click('#modalWrap [data-act="dv-approve"]'); await A.p.waitForSelector('#modalWrap [data-act="dv-pk"]', { timeout: 10000 });
      ok(await A.ev(() => !!document.querySelector('#modalWrap form[data-form="dv-approve"] input[name="pin"]')), "the approver offers Use passkey and Enter PIN");
      await A.cdp.send("WebAuthn.setUserVerified", { authenticatorId: A.auth, isUserVerified: false });
      await A.p.click('#modalWrap [data-act="dv-pk"]'); await A.p.waitForSelector("#modalWrap [data-dv-ferr]", { timeout: 15000 });
      ok(/passkey wasn't confirmed/.test(await A.p.textContent("#modalWrap [data-dv-ferr]")) && await sentCount(A) === 2 && await reqState(Dd) === "revealed", "user verification off: refused, nothing sent");
      await A.cdp.send("WebAuthn.setUserVerified", { authenticatorId: A.auth, isUserVerified: true });
      await A.ev(() => { window.__get0 = navigator.credentials.get; navigator.credentials.get = () => Promise.reject(new DOMException("cancelled", "NotAllowedError")); });
      await A.ev(() => { const e = document.querySelector("#modalWrap [data-dv-ferr]"); if (e) e.remove(); });
      await A.p.click('#modalWrap [data-act="dv-pk"]'); await A.p.waitForSelector("#modalWrap [data-dv-ferr]", { timeout: 15000 });
      ok(await sentCount(A) === 2 && await reqState(Dd) === "revealed", "a cancelled assertion sends nothing");
      await A.ev(() => { navigator.credentials.get = window.__get0; });
      await A.p.click('#modalWrap [data-act="dv-pk"]'); await A.p.waitForSelector("#modalWrap [data-dv-done]", { timeout: 15000 });
      ok(await A.ev(() => DevicesUI.test.factor) === "pk", "a verified passkey assertion approves");
      await waitPaired(Dd, "Sealed devices task"); ok(true, "D decrypts the library");
    } else { // no virtual authenticator: D is approved with the PIN so the later steps have it
      skipChromiumOnly("JDS-04", "CDP virtual authenticator: adding a passkey and approving with it");
      await pairToCodes(Dd, A); await A.p.click('#modalWrap [data-act="dv-approve"]'); await A.p.waitForSelector('#modalWrap form[data-form="dv-approve"] input[name="pin"]', { timeout: 10000 });
      await approvePin(A, PIN); await A.p.waitForSelector("#modalWrap [data-dv-done]", { timeout: 15000 });
      await waitPaired(Dd, "Sealed devices task"); ok(true, "D (approved with the PIN) decrypts the library");
    }
    await A.ev(() => closeModal());

    // ---------------------------------------------------------------- JDS-05 no PIN, no passkey: set one up or the words; JDS-06 the addition notice
    id = "JDS-05";
    const E = await dev("Old phone E");
    await pairToCodes(E, B); await B.p.click('#modalWrap [data-act="dv-approve"]'); await B.p.waitForSelector("#modalWrap [data-dv-nofactor]", { timeout: 10000 });
    ok(await B.ev(() => !!document.querySelector('#modalWrap [data-act="dv-lockset"]') && !!document.querySelector('#modalWrap form[data-form="dv-words"]') && !document.querySelector('#modalWrap input[name="pin"]')), "without a PIN or passkey: Set a PIN, or the recovery words");
    const otherWords = await B.ev(async () => { await lzJS("security/recovery-phrase"); return RecoveryPhrase.newPhrase(); });
    await B.p.fill('#modalWrap form[data-form="dv-words"] textarea', otherWords); await B.p.click('#modalWrap form[data-form="dv-words"] button.primary');
    await B.p.waitForSelector("#modalWrap [data-dv-ferr]", { timeout: 15000 });
    ok(await sentCount(B) === 0 && await reqState(E) === "revealed", "other words send nothing");
    id = "JDS-06";
    await A.p.evaluate(() => document.querySelectorAll("#dvNotices .dv-notice").forEach(e => e.remove()));
    id = "JDS-05";
    await B.p.fill('#modalWrap form[data-form="dv-words"] textarea', words); await B.p.click('#modalWrap form[data-form="dv-words"] button.primary');
    await B.p.waitForSelector("#modalWrap [data-dv-done]", { timeout: 15000 });
    await waitPaired(E, "Sealed devices task"); ok(true, "this library's words approve; E decrypts");
    await B.ev(() => closeModal());
    id = "JDS-06";
    const cE = await cfgOf(E);
    await A.p.waitForFunction(id => [...document.querySelectorAll("#dvNotices .dv-notice")].some(e => e.dataset.kind === "added" && e.dataset.dev === id), cE.deviceId, { timeout: 15000 });
    const nA = (await notices(A)).find(x => x.dev === cE.deviceId);
    ok(/Old phone E was added to your library by Phone B/.test(nA.text) && /Not you\? Remove it/.test(nA.text), "an open device sees the addition at once, with Not you? Remove it: " + nA.text);

    // ---------------------------------------------------------------- JDS-07 remove with erase (the default)
    id = "JDS-07";
    await Dd.p.goto("about:blank"); // D goes offline
    await devicesSection(A); await A.ev(() => { DevicesUI._D.at = 0; }); await A.p.click('[data-act="dv-refresh"]');
    await A.p.waitForSelector(`.dv-row[data-dv-id="${cB.deviceId}"]`, { timeout: 15000 });
    ok(/approved by another device/.test(await A.p.textContent(`.dv-row[data-dv-id="${cB.deviceId}"]`)), "the list says how B was added");
    await A.p.click(`.dv-row[data-dv-id="${cB.deviceId}"] [data-act="dv-rename"]`); await A.p.fill('form[data-form="dv-rename"] input[name="name"]', "Phone B (work)"); await A.p.click('form[data-form="dv-rename"] button');
    await A.p.waitForFunction(id => /Phone B \(work\)/.test((document.querySelector(`.dv-row[data-dv-id="${id}"]`) || {}).textContent || ""), cB.deviceId, { timeout: 15000 });
    ok(true, "Rename");
    // SRV-AUTH-03: a token made with the setup key is tied to no device: listed with Revoke, and the removal offers to revoke it
    const untied = await (await fetch(h.api + "/v1/api-tokens", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ label: "Untied script", scopes: ["read"] }) })).json();
    await A.ev(() => { DevicesUI._D.at = 0; }); await A.p.click('[data-act="dv-refresh"]');
    await A.p.waitForSelector(`[data-dv-untied-id="${untied.id}"]`, { timeout: 15000 });
    ok(/Untied script/.test(await A.p.textContent(`[data-dv-untied-id="${untied.id}"]`)) && !!(await A.p.$(`[data-dv-untied-id="${untied.id}"] [data-act="dv-untied-x"]`)), "Not tied to a device: the token, with Revoke");
    await A.p.click(`.dv-row[data-dv-id="${cB.deviceId}"] [data-act="dv-remove"]`); await A.p.waitForSelector("#modalWrap [data-dv-confirm]");
    ok(!!(await A.p.$("#modalWrap input[data-dv-untied-also]")), "the removal offers to revoke the tokens tied to no device");
    await A.p.check("#modalWrap input[data-dv-untied-also]");
    const conf = await A.p.textContent("#modalWrap [data-dv-confirm]");
    ok(/Remove Phone B \(work\)\?/.test(conf) && /erase its Trellis data \(tasks, notes, keys\) the next time it connects/.test(conf), "the confirmation says the device erases its data when it next connects: " + conf);
    await A.p.click('#modalWrap [data-act="dv-remove-go"]');
    await A.p.waitForFunction(id => !document.querySelector(`.dv-row[data-dv-id="${id}"]`), cB.deviceId, { timeout: 15000 });
    ok((await get("/v1/data", untied.token)).status === 401, "and, ticked, revokes them with the device");
    const rm = await get("/v1/data", cB.token);
    const rmBody = await rm.json();
    ok(rm.status === 401 && rmBody.code === "device_removed" && rmBody.device === cB.deviceId && rmBody.wipe === true, "B's credential now answers 401 device_removed with wipe");
    await C.p.waitForFunction(id => [...document.querySelectorAll("#dvNotices .dv-notice")].some(e => e.dataset.kind === "removed" && e.dataset.dev === id), cB.deviceId, { timeout: 15000 });
    const nC = (await notices(C)).find(x => x.kind === "removed");
    ok(/Phone B \(work\) was removed from your library by Laptop A/.test(nC.text) && /erase its Trellis data/.test(nC.text), "an open device sees it at once: " + nC.text);
    await B.p.waitForTimeout(1500);
    ok(!(await notices(B)).some(x => x.kind === "removed"), "the removed device gets no notice of its own removal");
    await open(Dd); ok(await sync(Dd) === "ok", "(D comes back and syncs)");
    await Dd.p.waitForFunction(id => [...document.querySelectorAll("#dvNotices .dv-notice")].some(e => e.dataset.kind === "removed" && e.dataset.dev === id), cB.deviceId, { timeout: 15000 });
    ok(true, "a device that was offline sees it at its next sync");
    const bSync = sync(B).catch(() => "reloaded");
    await B.p.waitForURL(/index\.html/, { timeout: 15000 }); await bSync;
    await B.p.waitForSelector('#modalWrap [data-dv-notice="wiped"]', { timeout: 30000 });
    ok(/This device was removed/.test(await B.p.textContent("#modalWrap [data-dv-notice]")) && /were erased/.test(await B.p.textContent("#modalWrap [data-dv-notice]")), "B's next sync erases it and shows the notice");
    ok(!(await hasTask(B, "Sealed devices task")) && await B.ev(() => { const c = TrellisStorage.meta.get("w5dServer", {}) || {}; return !c.token && !c.deviceId && !c.devGuid; }) && await B.ev(() => !SyncEnc.state().on || !SyncEnc.state().unlocked), "its tasks, credential and keys are gone");
    ok(await B.ev(() => !!document.querySelector('#modalWrap [data-act="dv-again"]')), "the notice offers Ask to be added again");

    // ---------------------------------------------------------------- JDS-08 re-add
    id = "JDS-08";
    const re = await fetch(h.api + "/v1/devices", { method: "POST", headers: { Authorization: "Bearer " + cB.token, "Content-Type": "application/json" }, body: JSON.stringify({ id: cB.deviceId, credential: cB.token, name: "x" }) });
    ok(re.status === 401, "the old credential cannot bring itself back: " + re.status);
    await B.p.click('#modalWrap [data-act="dv-again"]');
    const c8 = await pairToCodes(B, A, { again: true });
    ok(c8.codeA === c8.codeN, "the codes match again");
    ok(/Previously removed: Phone B/.test(await A.p.textContent("#modalWrap .dv-a")), "the approver sees Previously removed: <old name>");
    await A.p.click('#modalWrap [data-act="dv-approve"]'); await A.p.waitForSelector('#modalWrap form[data-form="dv-approve"] input[name="pin"]', { timeout: 10000 });
    await approvePin(A, PIN); await A.p.waitForSelector("#modalWrap [data-dv-done]", { timeout: 15000 });
    await waitPaired(B, "Sealed devices task");
    const cB2 = await cfgOf(B);
    ok(cB2.deviceId !== cB.deviceId && cB2.token !== cB.token, "B is back with a new id and credential and decrypts");
    ok((await get("/v1/data", cB.token)).status === 401, "the old credential still answers 401");
    await A.ev(() => closeModal());
    await C.p.waitForFunction(id => [...document.querySelectorAll("#dvNotices .dv-notice")].some(e => e.dataset.kind === "readded" && e.dataset.dev === id), cB2.deviceId, { timeout: 15000 });
    ok(/added to your library again by Laptop A/.test((await notices(C)).find(x => x.kind === "readded").text), "the open device sees the re-addition");
    await C.p.click(`#dvNotices .dv-notice[data-dev="${cB2.deviceId}"] [data-act="dv-remove"]`); await C.p.waitForSelector("#modalWrap [data-dv-confirm]", { timeout: 15000 });
    ok(/Remove Phone B/.test(await C.p.textContent("#modalWrap [data-dv-confirm]")), "Not you? Remove it opens the Remove confirmation");
    await C.p.click('#modalWrap [data-act="dv-remove-go"]');
    await C.p.waitForFunction(() => !document.querySelector("#modalWrap [data-dv-confirm]"), null, { timeout: 15000 });
    ok((await get("/v1/data", cB2.token)).status === 401, "and it removes the device");

    // ---------------------------------------------------------------- JDS-09 erase off
    id = "JDS-09";
    await devicesSection(A); await A.p.waitForSelector('[data-act-change="dv-wipe"]', { timeout: 15000 });
    ok(await A.p.isChecked('[data-act-change="dv-wipe"]'), "Erase removed devices is on");
    await A.p.uncheck('[data-act-change="dv-wipe"]'); await A.p.waitForFunction(() => DevicesUI._D.settings.wipe === false, null, { timeout: 10000 });
    await A.ev(() => { DevicesUI._D.at = 0; }); await A.p.click('[data-act="dv-refresh"]');
    await A.p.waitForSelector(`.dv-row[data-dv-id="${cE.deviceId}"]`, { timeout: 15000 });
    await A.p.click(`.dv-row[data-dv-id="${cE.deviceId}"] [data-act="dv-remove"]`); await A.p.waitForSelector("#modalWrap [data-dv-confirm]");
    ok(/keeps the data it already has/.test(await A.p.textContent("#modalWrap [data-dv-confirm]")), "with erase off the confirmation says it keeps its data");
    await A.p.click('#modalWrap [data-act="dv-remove-go"]'); await A.p.waitForFunction(id => !document.querySelector(`.dv-row[data-dv-id="${id}"]`), cE.deviceId, { timeout: 15000 });
    await sync(E); await E.p.waitForSelector('#modalWrap [data-dv-notice="removed"]', { timeout: 15000 });
    ok(await hasTask(E, "Sealed devices task") && await E.ev(() => !(TrellisStorage.meta.get("w5dServer", {}) || {}).token && !!(TrellisStorage.meta.get("w5dServer", {}) || {}).removed), "E keeps its data, forgets its credential and says so");
    ok(await E.ev(() => !!document.querySelector('#modalWrap [data-act="dv-again"]')), "and offers Ask to be added again");

    // ---------------------------------------------------------------- JDS-10 key rotation
    id = "JDS-10";
    const cC = await cfgOf(C), cD = await cfgOf(Dd);
    await A.ev(() => go("settings/sync")); await A.p.waitForSelector("[data-dv-rotwarn]", { timeout: 15000 });
    ok(/other devices will be signed out/.test(await A.p.textContent("[data-dv-rotwarn]")), "the rotation section warns first");
    await A.p.fill('form[data-form="w11x-rot"] input[name="pass"]', "a brand new passphrase 42"); await A.p.click('form[data-form="w11x-rot"] button');
    await A.p.waitForFunction(() => !(TrellisStorage.meta.get("w5dServer", {}) || {}).rekey && /Passphrase changed/.test(document.body.textContent), null, { timeout: 20000 });
    const cA2 = await cfgOf(A);
    ok(cA2.token !== cA.token && cA2.deviceId === cA.deviceId && await viaPage(A, "/v1/data", cA2.token) === 200 && (await get("/v1/data", cA.token)).status === 401, "the rotating device re-registered its new credential");
    const rC = await (await get("/v1/data", cC.token)).json();
    ok(rC.code === "device_removed" && rC.reason === "rotated" && rC.wipe === false && (await get("/v1/data", cD.token)).status === 401, "the other devices are signed out, never erased");
    await sync(C); await C.p.waitForSelector('#modalWrap [data-dv-notice="removed"]', { timeout: 15000 });
    ok(/encryption key was changed/.test(await C.p.textContent("#modalWrap [data-dv-notice]")) && await hasTask(C, "Sealed devices task"), "C says why and keeps its data");
    ok(await sync(A) === "ok", "A keeps syncing");

    // ---------------------------------------------------------------- JDS-11 pairing limits
    id = "JDS-11";
    await A.ev(() => document.querySelectorAll("#dvNotices .dv-notice").forEach(e => e.remove()));
    await devicesSection(A); await A.p.click('[data-act="dv-add"]');
    for (let i = 0; i < 4; i++) {
      await A.p.waitForSelector('#modalWrap form[data-form="dv-claim"] input[name="code"]', { timeout: 10000 });
      // drop the previous answer first, so the wait below is for this code's answer (the text is the same each time)
      await A.p.evaluate(() => document.querySelectorAll("#modalWrap .dv-a .afa-err").forEach(e => e.remove()));
      await A.p.fill('#modalWrap form[data-form="dv-claim"] input[name="code"]', "9999000" + i); await A.p.click('#modalWrap form[data-form="dv-claim"] button.primary');
      await A.p.waitForSelector("#modalWrap .dv-a .afa-err", { timeout: 10000 });
    }
    // the error box from the previous wrong code stays up until the answer to this one arrives: wait for the new text
    await A.p.waitForFunction(() => /Too many attempts/.test((document.querySelector("#modalWrap .dv-a .afa-err") || {}).textContent || ""), null, { timeout: 10000 }).catch(() => {});
    const lockMsg = await A.p.textContent("#modalWrap .dv-a .afa-err");
    ok(/^Too many attempts\. Try again in \d+ seconds\.$/.test(lockMsg.trim()), "the claim dialog says how long to wait: " + lockMsg);
    await A.p.waitForFunction(() => [...document.querySelectorAll("#dvNotices .dv-notice")].some(e => e.dataset.kind === "pair-locked"), null, { timeout: 15000 });
    const nL = (await notices(A)).find(x => x.kind === "pair-locked");
    ok(/Several wrong pairing codes were entered\. Adding devices is paused for 1 minute\./.test(nL.text) && !/9999000/.test(nL.text), "the device is told, without the codes");
    await A.ev(() => closeModal());

    // ---------------------------------------------------------------- JDS-12 a "#trellis-removed" address from a link (CPL-01)
    id = "JDS-12";
    const F = await dev("Tablet F");
    await F.ev(b => { TrellisStorage.meta.set("w5dServer", { url: b, token: "jdv-f-credential-0123456789", deviceId: "dvF" }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); }, h.base);
    const cF = await cfgOf(F);
    await F.p.goto("about:blank");
    await F.p.goto(h.base + "/index.html#trellis-removed=wiped&reason=rotated&prev=Phone&url=" + encodeURIComponent("http://127.0.0.1:9/evil"));
    await F.p.waitForFunction(() => typeof S !== "undefined" && S.ready && !/trellis-removed/.test(location.hash), null, { timeout: 20000 });
    await F.p.waitForTimeout(500);
    const cF2 = await cfgOf(F);
    ok(cF2.url === h.base && cF2.token === cF.token && cF2.deviceId === "dvF" && !cF2.removed, "CPL-01: the address changes no sync setting: " + cF2.url);
    ok(await F.ev(() => !document.querySelector("#modalWrap [data-dv-notice]") && !/trellis-removed/.test(location.href)), "CPL-01: no removal notice, and the address is cleared");
    await F.ev(() => TrellisStorage.meta.set("w5dServer", {}));
    ok(await F.ev(() => DevicesUI.afterWipe(null) === false && DevicesUI.afterWipe({}) === false && !(TrellisStorage.meta.get("w5dServer", {}) || {}).url), "CPL-01: even with no credential, the notice needs this tab's own erase record");

    const errs = all.flatMap(d => d.errs); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) {
    fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message));
    for (const d of all) { const s = await d.ev(() => ({ modal: ((document.querySelector("#modalWrap") || {}).textContent || "").slice(0, 300), cfg: Object.keys(TrellisStorage.meta.get("w5dServer", {}) || {}), P: window.DevicesUI ? DevicesUI._P.step + " " + DevicesUI._P.err : "" })).catch(x => String(x)); console.log("  [" + d.name + "] " + JSON.stringify(s) + " errs: " + d.errs.join(" | ")); }
  }
  finally { for (const c of ctxs) await c.close().catch(() => {}); if (h) h.close(); }
  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
