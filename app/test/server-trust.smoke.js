/* Server identity and device proofs in the browser (docs/SECURITY-MODEL.md "5h"; js/sync/server-trust.js,
   lib/transport-sig.js; server/src/transport-sec.js). Ids STS-xx. The sync server serves this app/.
   STS-01 first sync: the page pins the server's key (its fingerprint is the server's), Settings → Sync shows it, and the
          device's own credential is bound to its key: a copy of it used elsewhere is refused (401 proof_required)
   STS-02 pairing: both screens show the server's fingerprint; the new device's credential is bound at once
   STS-03 sync works both ways between the paired devices
   STS-04 a tampering proxy (answers changed on the way) is a hard stop: the sync fails, nothing of the changed answer is
          used, a warning says so; without the proxy the device syncs again
   STS-05 a replaced key without a rotation statement: a warning with both fingerprints, "Trust the new key" only after the
          confirmation box; then the device syncs with the new key pinned
   STS-06 a signed rotation (`trellis-sync-server key rotate`) is followed without asking
   Run: node app/test/server-trust.smoke.js */
"use strict";
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const { execFileSync } = require("child_process");
const { startSyncServer } = require("./sync-server-lib.js");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
let n = 0; let browser;
const SC = require("./smoke-lib.js").serialChecks(); let id = "STS-00"; const ok = (c, m) => { n++; SC.check(c, id + ": " + m); };
const TOKEN = "sts-smoke-library-token-0123456789abcdef";
const PIN = "2468";

(async () => {
  browser = await browserType.launch();
  let h = null; const ctxs = [];
  const keyDoc = async () => (await fetch(h.base + "/.well-known/trellis-server-key")).json();
  const dev = async name => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" }); ctxs.push(ctx);
    const p = await ctx.newPage(); const d = { p, ctx, name, errs: [], ev: (f, a) => p.evaluate(f, a) };
    p.on("pageerror", e => d.errs.push(e.message));
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    await p.goto(h.base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    await d.ev(nm => TrellisStorage.meta.set("deviceName", nm), name);
    return d;
  };
  const sync = d => d.ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + ((e && (e.code || e.status)) || e)));
  const cfgOf = d => d.ev(() => TrellisStorage.meta.get("w5dServer", {}) || {});
  const devices = async () => (await (await fetch(h.base + "/v1/devices", { headers: { Authorization: "Bearer " + TOKEN } })).json()).devices;
  const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise(r => setTimeout(r, 200)); } };
  try {
    h = await startSyncServer({ tmpPrefix: "sts-smoke-", probe: "/index.html", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0", TRELLIS_SYNC_PAIR_RATE_MAX: "100" } });
    const doc0 = await keyDoc();

    // ---------------------------------------------------------------- STS-01 first sync pins, binds
    id = "STS-01";
    const A = await dev("Laptop A");
    await A.ev(async t => {
      await lzJS("security/recovery-phrase"); const w = await RecoveryPhrase.newPhrase();
      TrellisStorage.meta.set("w5dServer", { url: location.origin, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" });
      await SyncEnc.enable(w, { phrase: true, remember: true }); createTask({ title: "Pinned task", status: "next" });
    }, TOKEN);
    ok(await sync(A) === "ok", "device A syncs");
    ok(await A.ev(() => !!globalThis.TrellisTrust), "the trust group loaded with the first request to the server");
    ok(await A.ev(() => TrellisTrust.fp(location.origin)) === doc0.fingerprint, "the page pinned the server's key: " + doc0.fingerprint);
    ok(await A.ev(() => TrellisTrust.test.verified) > 0, "answers were checked");
    const cA = await cfgOf(A);
    ok(/^tdv_/.test(cA.token), "A signs in with its own credential");
    await A.ev(() => syncNow("selfhosted-web")).catch(() => 0);
    ok(await until(async () => ((await devices()).find(x => x.id === cA.deviceId) || {}).bound === true), "the server lists A's credential as bound to A's key");
    const stolen = await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + cA.token } });
    ok(stolen.status === 401 && (await stolen.json()).code === "proof_required", "A's credential copied off the wire is refused elsewhere");
    ok(await sync(A) === "ok", "A itself still syncs (with proofs)");
    await A.ev(() => go("settings/sync"));
    await A.p.waitForSelector(`[data-tt-pinned="${doc0.fingerprint}"]`, { timeout: 15000 });
    ok(true, "Settings → Sync shows the fingerprint");
    ok(await A.p.$("[data-tt-bound]") !== null, "and says the credential is bound to this device's key");
    // A gets an app lock PIN to approve devices
    await A.ev(() => go("settings/general")); await A.p.waitForSelector('#lkSet form[data-form="lk-on"]', { timeout: 15000 });
    await A.p.fill('#lkSet input[name="a"]', PIN); await A.p.fill('#lkSet input[name="b"]', PIN); await A.p.click('#lkSet form[data-form="lk-on"] button[type="submit"]');
    await A.p.waitForFunction(() => typeof AppLock !== "undefined" && AppLock.factors && AppLock.factors().pin, null, { timeout: 15000 });

    // ---------------------------------------------------------------- STS-02 pairing shows the fingerprint
    id = "STS-02";
    const B = await dev("Phone B");
    await B.ev(() => go("settings/sync")); await B.p.waitForSelector('[data-act="dv-pair-start"]', { timeout: 15000 }); await B.p.click('[data-act="dv-pair-start"]');
    await B.p.waitForSelector('#modalWrap form[data-form="dv-pair-start"]', { timeout: 15000 });
    await B.p.fill('#modalWrap form[data-form="dv-pair-start"] input[name="name"]', "Phone B");
    await B.p.click('#modalWrap form[data-form="dv-pair-start"] button.primary');
    await B.p.waitForSelector("#modalWrap [data-dv-code]", { timeout: 15000 });
    ok(await B.p.getAttribute("#modalWrap [data-dv-srvfp]", "data-dv-srvfp") === doc0.fingerprint, "the new device's code screen shows the server's fingerprint");
    const code = await B.p.getAttribute("#modalWrap [data-dv-code]", "data-dv-code");
    await A.ev(() => go("settings/sync")); await A.p.waitForSelector('[data-act="dv-add"]', { timeout: 15000 }); await A.p.click('[data-act="dv-add"]');
    await A.p.fill('#modalWrap form[data-form="dv-claim"] input[name="code"]', code); await A.p.click('#modalWrap form[data-form="dv-claim"] button.primary');
    await A.p.waitForSelector("#modalWrap [data-dv-sas]", { timeout: 20000 }); await B.p.waitForSelector("#modalWrap [data-dv-sas]", { timeout: 20000 });
    ok(await A.p.getAttribute("#modalWrap [data-dv-srvfp]", "data-dv-srvfp") === doc0.fingerprint && await B.p.getAttribute("#modalWrap [data-dv-srvfp]", "data-dv-srvfp") === doc0.fingerprint, "both comparison screens show the same server fingerprint");
    await B.p.click('#modalWrap [data-act="dv-pair-same"]'); // the new device confirms the code too
    await A.p.click('#modalWrap [data-act="dv-approve"]');
    await A.p.waitForSelector('#modalWrap form[data-form="dv-approve"] input[name="pin"]', { timeout: 10000 });
    await A.p.fill('#modalWrap form[data-form="dv-approve"] input[name="pin"]', PIN); await A.p.click('#modalWrap form[data-form="dv-approve"] button.primary');
    await A.p.waitForSelector("#modalWrap [data-dv-done]", { timeout: 15000 });
    await B.p.waitForFunction(() => !!(TrellisStorage.meta.get("w5dServer", {}) || {}).deviceId && Object.values(S.tasks).some(x => x.title === "Pinned task"), null, { timeout: 30000 });
    const cB = await cfgOf(B);
    ok(((await devices()).find(x => x.id === cB.deviceId) || {}).bound === true, "B's credential is bound to B's key from the start");
    ok(await B.ev(() => TrellisTrust.fp(location.origin)) === doc0.fingerprint, "B pinned the same key");
    await A.ev(() => closeModal());

    // ---------------------------------------------------------------- STS-03 sync works
    id = "STS-03";
    await B.ev(() => createTask({ title: "From B", status: "next" }));
    ok(await sync(B) === "ok", "B syncs");
    ok(await sync(A) === "ok" && await A.ev(() => Object.values(S.tasks).some(t => t.title === "From B")), "A receives B's task");

    // ---------------------------------------------------------------- STS-04 a tampering proxy
    id = "STS-04";
    const errsBefore = A.errs.length;
    await A.p.route(u => /\/v1\//.test(u.pathname), async r => {
      const res = await r.fetch(); const body = await res.body();
      const t = body.toString("latin1"); const alt = t.length > 2 ? t.slice(0, -2) + (t.slice(-2, -1) === " " ? "\t" : " ") + t.slice(-1) : t + " ";
      await r.fulfill({ status: res.status(), headers: res.headers(), body: Buffer.from(alt, "latin1") });
    });
    await A.ev(() => createTask({ title: "During the attack", status: "next" }));
    const res4 = await sync(A);
    ok(/server_untrusted/.test(res4), "the sync fails with server_untrusted: " + res4);
    await A.p.waitForSelector("#ttAlert[data-code]", { timeout: 10000 });
    ok(await A.p.getAttribute("#ttAlert", "role") === "alertdialog" && /intercept/i.test(await A.p.textContent("#ttAlert")), "a warning says someone may be intercepting the connection");
    ok(await A.ev(() => TrellisTrust.test.refused) > 0, "the changed answer was refused");
    await A.p.unroute(u => /\/v1\//.test(u.pathname)).catch(() => 0);
    await A.p.unrouteAll({ behavior: "ignoreErrors" }); await A.p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    await A.p.click('#ttAlert [data-tt="later"]');
    ok(await sync(A) === "ok", "without the proxy, A syncs again");
    ok(A.errs.length === errsBefore, "no page errors");

    // ---------------------------------------------------------------- STS-05 a replaced key
    id = "STS-05";
    execFileSync(process.execPath, [SERVER, "key", "rotate", "--compromised", "--data", h.dataDir], { stdio: "pipe" });
    const doc1 = await until(async () => { const d = await keyDoc(); return d.kid !== doc0.kid ? d : null; }, 15000);
    ok(doc1 && doc1.fingerprint !== doc0.fingerprint, "the server serves its new key");
    const res5 = await sync(A);
    ok(/server_untrusted/.test(res5), "A stops: " + res5);
    await A.p.waitForSelector('#ttAlert[data-code="key_changed"]', { timeout: 10000 });
    ok(await A.p.textContent('#ttAlert [data-tt-fp="pinned"]') === doc0.fingerprint && await A.p.textContent('#ttAlert [data-tt-fp="seen"]') === doc1.fingerprint, "the warning shows both fingerprints");
    ok(await A.p.isDisabled('#ttAlert [data-tt="trust"]'), "Trust the new key is off until the confirmation box is ticked");
    await A.p.click('#ttAlert [data-tt="later"]');
    await A.ev(() => go("settings/sync"));
    await A.p.waitForSelector('[data-tt-alert="key_changed"] [data-act="tt-show"]', { timeout: 15000 });
    await A.p.click('[data-tt-alert="key_changed"] [data-act="tt-show"]');
    await A.p.waitForSelector('#ttAlert[data-code="key_changed"]', { timeout: 10000 });
    ok(true, "Keep blocking closes the warning; Settings → Sync keeps saying so and Details opens it again");
    ok(await sync(A) !== "ok", "still blocked");
    await A.p.check('#ttAlert [data-tt="confirm"]');
    await A.p.click('#ttAlert [data-tt="trust"]');
    await A.p.waitForFunction(() => !document.getElementById("ttAlert"), null, { timeout: 10000 });
    ok(await A.ev(() => TrellisTrust.fp(location.origin)) === doc1.fingerprint, "the new key is pinned");
    ok(await sync(A) === "ok", "A syncs with the new key");

    // ---------------------------------------------------------------- STS-06 a signed rotation
    id = "STS-06";
    execFileSync(process.execPath, [SERVER, "key", "rotate", "--data", h.dataDir], { stdio: "pipe" });
    const doc2 = await until(async () => { const d = await keyDoc(); return d.kid !== doc1.kid ? d : null; }, 15000);
    ok(await sync(A) === "ok", "A follows the rotation statement without asking");
    ok(await A.ev(() => TrellisTrust.pin(location.origin).how) === "rotation" && await A.ev(() => TrellisTrust.fp(location.origin)) === doc2.fingerprint, "and pins the new key");
    // B is still on the first key, which was retired as compromised: nothing it trusts vouches for the new ones
    ok(/server_untrusted/.test(await sync(B)) && await B.ev(() => (TrellisTrust.alert(location.origin) || {}).reason || TrellisTrust.alert(location.origin).code) === "key_changed", "B, pinned to the compromised key, stops and asks");
  } catch (e) {
    console.error(e); if (h) console.error(h.log().slice(-3000));
    process.exitCode = 1;
  } finally {
    for (const c of ctxs) await c.close().catch(() => 0);
    await browser.close().catch(() => 0);
    if (h) await h.close();
  }
  console.log(`server-trust.smoke: ${n} checks${process.exitCode ? " (FAILED)" : " passed"}`);
})();
