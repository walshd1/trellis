/* Freshness signals in the browser (js/sync/freshness.js; docs/SECURITY-MODEL.md section 5 "Withholding and freezing"): two
   devices with sync encryption on, per-device credentials, the real Trellis Sync server as a child process (as
   test/delta-sync.smoke.js), page clocks moved with clock.setSystemTime (no sleeps), the threshold shortened to 1 hour
   (device meta syncFreshCfg.ms).
   SFS-01 normal case: after a few syncs each device's Settings → Sync → "Last confirmed writes" lists the other with a recent
          end-to-end confirmed write (lock icon) and the server's last-seen claim; no warning
   SFS-02 withholding: a test proxy in front of device A drops B's sealed batches (and freezes A's view of the snapshot) while
          the server keeps listing B as recently seen; once A's clock is past the threshold, A's sync status area warns
          ("silent"), naming B and the possibilities; B, whose writes A's sealed marks never acknowledge, warns too ("own")
   SFS-03 resuming: with the proxy gone, A's next sync takes B's heartbeat and the warning clears; withholding again raises a new
          incident, Dismiss hides it and it stays hidden after another sync
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/sync-freshness.smoke.js */
"use strict";
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const APP_DIR = path.resolve(__dirname, "..");
const TOKEN = "fresh-smoke-token-0123456789abcdef";
const PASS = "correct horse battery staple fresh";
const MIN = 60000, HOUR = 3600000;
let n = 0; const fails = []; let browser;
let id = "SFS-00"; const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };

(async () => {
  browser = await browserType.launch();
  const h = await startSyncServer({ tmpPrefix: "fresh-smoke-", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" } });
  const devs = [];
  /** A device: its own context and page clock, named name, set up for the server with the library token and the threshold. */
  async function device(name) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage(); const D = { p, ctx, name, errs: [], ev: (f, a) => p.evaluate(f, a) }; devs.push(D);
    p.on("pageerror", e => D.errs.push(e.message));
    await p.clock.install();
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    // The withholding below is played by a proxy in front of the server. A real withholding server signs its own answers
    // (docs/SECURITY-MODEL.md 5h stops a network attacker, not the server), so the devices meet it as a server without a
    // key document (unpinned) and the proxy's edits stand in for the server's own.
    await p.route("**/.well-known/trellis-server-key", r => r.fulfill({ status: 404, contentType: "application/json", body: "{\"error\":\"not found\"}" }));
    await p.goto(h.base + "/index.html#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    await D.ev(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); TrellisStorage.meta.set("syncFreshCfg", { ms: 3600000 }); }, [h.base, TOKEN, name]);
    return D;
  }
  const settle = async D => { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); };
  const sync = async D => { const r = await D.ev(pp => SyncEnc.withPassphrase(pp, () => syncNow("selfhosted-web")).then(() => "ok", e => "err:" + ((e && (e.code || e.message)) || e)), PASS); await settle(D); await D.ev(() => new Promise(r => setTimeout(r, 50))); if (r !== "ok") throw new Error(D.name + ": sync " + r); };
  /** Move the device's clock on by ms (Date.now only: no timers are run for the skipped time). */
  const later = async (D, ms) => { const now = await D.ev(() => Date.now()); await D.p.clock.setSystemTime(now + ms); };
  const both = async ms => { for (const D of devs) await later(D, ms); };
  /** Settings → Sync drawn afresh → {warn: [{kind, text}], rows: [{dev, auth, text}]}. */
  const view = async D => {
    await D.ev(() => { go("inbox"); go("settings/sync"); });
    await D.p.waitForSelector('[data-sec="sfr-fresh"] .sfr-list', { timeout: 15000 });
    return D.ev(() => ({ warn: [...document.querySelectorAll(".sfr-warn")].map(e => ({ kind: e.dataset.sfr, text: e.textContent })), rows: [...document.querySelectorAll('[data-sec="sfr-fresh"] .sfr-row')].map(e => ({ dev: e.dataset.sfrDev, auth: e.querySelector("[data-sfr-auth]").dataset.sfrAuth, text: e.textContent })) }));
  };
  try {
    const A = await device("Laptop A"), B = await device("Phone B");
    await A.ev(pp => SyncEnc.enable(pp, { remember: true }), PASS); await B.ev(pp => SyncEnc.enable(pp, { remember: true }), PASS);
    await A.ev(() => saveTask(createTask({ title: "Fresh one", status: "next" })));

    id = "SFS-01";
    for (let i = 0; i < 3; i++) { await sync(A); await sync(B); }
    const ids = await Promise.all([A, B].map(D => D.ev(() => TrellisStorage.meta.get("w5dServer", {}).deviceId || "")));
    ok(ids[0] && ids[1] && ids[0] !== ids[1], "both devices sync with credentials of their own");
    ok(await B.ev(() => Object.values(S.tasks).some(t => t.title === "Fresh one")), "B has A's task");
    await both(25 * MIN); await sync(B); await sync(A); await sync(B); // the device list is read again (every T / 3)
    let va = await view(A), vb = await view(B);
    const rowB = va.rows.find(r => r.dev === ids[1]);
    ok(rowB && rowB.auth === "e2e" && /last confirmed write: (now|this minute|\d+ minutes? ago)/.test(rowB.text) && /server says last seen/.test(rowB.text), "A lists B: confirmed end to end, recently, and the server's claim apart: " + (rowB && rowB.text));
    ok(vb.rows.some(r => r.dev === ids[0] && r.auth === "e2e"), "B lists A the same way");
    ok(!va.warn.length && !vb.warn.length, "no warning in the normal case");

    id = "SFS-02";
    const nodeB = await B.ev(() => TrellisCrdt.node);
    let frozen = null; const dropped = { batches: 0 };
    const withhold = async () => {
      const g = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + (await A.ev(() => TrellisStorage.meta.get("w5dServer", {}).token)) } }));
      frozen = { body: await g.text(), etag: g.headers.get("etag") };
      await A.p.route("**/v1/delta", async r => { const res = await r.fetch(); let j = null; try { j = JSON.parse(await res.text()); } catch (e) { j = null; } if (j && Array.isArray(j.batches)) { const k = j.batches.length; j.batches = j.batches.filter(b => b && b.node !== nodeB); dropped.batches += k - j.batches.length; } await r.fulfill({ response: res, body: JSON.stringify(j) }); });
      await A.p.route("**/v1/data*", r => (r.request().method() === "GET" ? r.fulfill({ status: 200, contentType: "application/json", headers: { etag: frozen.etag || "\"f\"" }, body: frozen.body }) : r.fulfill({ status: 200, contentType: "application/json", headers: { etag: frozen.etag || "\"f\"" }, body: "{\"ok\":true}" })));
    };
    await withhold();
    await B.ev(() => saveTask(createTask({ title: "Hidden from A", status: "next" }))); await sync(B);
    await both(15 * MIN); await sync(A); // A pulls well after B's write was stored, and gets nothing of it
    await both(2 * HOUR); // past the 1-hour threshold
    await sync(B); await sync(A); await sync(B); await sync(A);
    ok(dropped.batches > 0, `the proxy dropped ${dropped.batches} of B's sealed batches`);
    ok(!(await A.ev(() => Object.values(S.tasks).some(t => t.title === "Hidden from A"))), "A did not get B's change");
    va = await view(A);
    const w = va.warn.find(x => x.kind === "silent");
    ok(w && /Phone B/.test(w.text) && /holding back/.test(w.text) && /Check Phone B/.test(w.text), "A warns: the server says B synced, nothing confirmed from it: " + (w && w.text));
    ok(await A.ev(() => !document.querySelector("#modalWrap .modal")), "a quiet warning, no dialog");
    vb = await view(B);
    ok(vb.warn.some(x => x.kind === "own" && /Laptop A/.test(x.text)), "B warns its changes haven't reached A: " + JSON.stringify(vb.warn));

    id = "SFS-03";
    await A.p.unroute("**/v1/delta"); await A.p.unroute("**/v1/data*");
    await sync(A); await sync(A);
    ok(await A.ev(() => Object.values(S.tasks).some(t => t.title === "Hidden from A")), "resumed: A gets B's change");
    va = await view(A);
    ok(!va.warn.some(x => x.kind === "silent"), "and the warning clears: " + JSON.stringify(va.warn));
    await withhold(); await both(2 * HOUR); await sync(B); await sync(A); await sync(B); await sync(A);
    va = await view(A);
    ok(va.warn.some(x => x.kind === "silent"), "withheld again: a new incident shows");
    await A.p.click('.sfr-warn[data-sfr="silent"] [data-act="sfr-x"]');
    await A.p.waitForFunction(() => !document.querySelector('.sfr-warn[data-sfr="silent"]'), null, { timeout: 5000 });
    await both(10 * MIN); await sync(B); await sync(A);
    va = await view(A);
    ok(!va.warn.some(x => x.kind === "silent"), "dismissed: it stays hidden for that incident");
    const errs = [].concat(...devs.map(D => D.errs)); ok(!errs.length, "no page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); await browser.close(); }
  console.log(fails.length ? `sync-freshness.smoke.js: ${fails.length} failed of ${n + fails.length}` : `sync-freshness.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
