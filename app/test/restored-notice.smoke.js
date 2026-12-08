/* Restored-server notice for automatic syncs (js/sync/restored-notice.js, loaded by syncNow in js/sync/sync.js), ids RSN-xx.
 * A stand-in sync provider refuses like a sync server restored from a backup does ({code: "rollback"}), and the syncs run
 * the automatic way (pxRunSync(false): the 5-minute check, focus, after edits, auto-sync.js on open and its retries).
 *   RSN-01 an automatic sync that is refused raises the banner, without a toast and without moving the focus from an input
 *          being typed in; its button opens the same confirmation as Settings → Sync (px-enc-older)
 *   RSN-02 once per detected restore: retries keep one banner; dismissed, later retries do not bring it back
 *   RSN-03 a sync that succeeds ends that restore (banner gone); the next refusal is a new restore and raises it again
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/restored-notice.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log("FAIL " + m); } else console.log("  ok - " + m); };

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  try {
    await p.goto("file://" + path.resolve(__dirname, "../index.html") + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof pxRunSync === "function", null, { timeout: 30000 });
    const ev = (f, a) => p.evaluate(f, a);
    await ev(() => {
      window.__rsnFail = true; window.__rsnRuns = 0;
      TrellisSync.providers.push({ id: "rsn-fake", label: "Stand-in server", async sync(local) { window.__rsnRuns++; if (window.__rsnFail) throw { code: "rollback", message: "The sync data is older than data this device has already seen, so it may have been rolled back or replayed: it was not used. Sync from a device that has your latest data." }; return { merged: local }; } });
      TrellisStorage.meta.set("sync", { provider: "rsn-fake", auto: true, lastSyncAt: Date.now() - 3600000 }); PX.syncConsent = true;
    });
    const auto = () => ev(async () => { await pxRunSync(false); await new Promise(r => setTimeout(r, 300)); });
    const banners = () => ev(() => document.querySelectorAll("#viewBody .rsn-banner").length);

    /* RSN-01 */
    await ev(() => { const i = document.createElement("input"); i.id = "rsnTyping"; document.body.appendChild(i); i.focus(); i.value = "half a thought"; });
    const toastsBefore = await ev(() => document.querySelectorAll("#toasts .toast").length);
    await auto();
    await p.waitForSelector("#viewBody .rsn-banner", { timeout: 10000 }).catch(() => null);
    ok((await banners()) === 1, "RSN-01 an automatic sync refused as older (a restored server) shows the restored-server banner");
    ok(/restored from a backup/.test(await ev(() => (document.querySelector(".rsn-banner") || {}).textContent || "")), "RSN-01 the banner says what happened and that a restored server's copy can be used");
    ok(await ev(() => document.activeElement && document.activeElement.id === "rsnTyping"), "RSN-01 it does not take the focus from what is being typed");
    ok((await ev(() => document.querySelectorAll("#toasts .toast").length)) === toastsBefore, "RSN-01 no toast for an automatic sync (as before)");
    await p.click('.rsn-banner [data-act="px-enc-older"]');
    await p.waitForSelector("#modalWrap .px-older-dlg", { timeout: 5000 }).catch(() => null);
    ok(/Only do this if you restored/.test(await ev(() => (document.querySelector("#modalWrap .px-older-dlg") || {}).textContent || "")), "RSN-01 its button opens the same confirmation as Settings → Sync");
    await ev(() => closeModal());

    /* RSN-02 */
    await auto(); await auto(); await ev(() => renderBody());
    ok((await banners()) === 1, "RSN-02 retries keep a single banner");
    const at1 = await ev(() => TrellisStorage.meta.get("sync", {}).restoredNotice.at);
    await p.click('.rsn-banner [data-act="rsn-hide"]');
    ok((await banners()) === 0, "RSN-02 Not now hides it");
    await auto(); await auto(); await ev(() => renderBody());
    ok((await banners()) === 0, "RSN-02 later automatic retries of the same restore do not bring it back");
    ok((await ev(() => TrellisStorage.meta.get("sync", {}).restoredNotice.at)) === at1, "RSN-02 the notice stays the one for this restore");

    /* RSN-03 */
    await ev(() => { window.__rsnFail = false; }); await auto(); await ev(() => renderBody());
    ok(await ev(() => !TrellisStorage.meta.get("sync", {}).lastError), "RSN-03 a later sync succeeds");
    await ev(() => { window.__rsnFail = true; }); await auto();
    await p.waitForSelector("#viewBody .rsn-banner", { timeout: 10000 }).catch(() => null);
    ok((await banners()) === 1, "RSN-03 a new refusal after a successful sync (a new restore) raises the banner again");
    ok(await ev(() => window.__rsnRuns >= 7), "the stand-in provider ran for every sync");
    ok(!errs.length, "no page errors: " + errs.slice(0, 2).join(" | "));
  } catch (e) { fails.push(String(e && e.stack || e)); console.log("FAIL " + (e && e.stack || e)); }
  await b.close();
  console.log(`${n} checks, ${fails.length} failed`); process.exit(fails.length ? 1 : 0);
})();
