/* A full store on the plain web page says "Storage is full", not "Check your connection" (round-9 audit, Todoist:
   core.js saveErr only recognised the app's own "quota_exceeded" code, while browsers throw code 22 / QuotaExceededError).
   Wave 12: a full localStorage now moves the data to IndexedDB (js/core/storage.js; test/live-upload-switch.smoke.js W12C-01), so
   "Storage is full" is only right when IndexedDB fails too: this test makes IndexedDB refuse to open. */
const path = require("path");
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
(async () => {
  const b = await chromium.launch(); let fails = 0, n = 0;
  const ok = (c, m) => { n++; if (c) console.log("  ok - " + m); else { fails++; console.log("FAIL " + m); } };
  try {
    const ctx = await b.newContext({ locale: "en-US" }); const p = await ctx.newPage();
    await p.addInitScript(() => { const fake = { open() { const q = {}; setTimeout(() => { q.error = new DOMException("full", "QuotaExceededError"); if (q.onerror) q.onerror({ target: q }); }, 0); return q; } }; Object.defineProperty(window, "indexedDB", { value: fake, configurable: true }); });
    await p.goto("file://" + path.join(__dirname, "..", "index.html") + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const msg = await p.evaluate(async () => {
      // fill the remaining quota with a filler key, then make an edit
      const chunk = "x".repeat(512 * 1024); let i = 0;
      try { for (; i < 40; i++) localStorage.setItem("filler-" + i, chunk); } catch (e) { /* full */ }
      try { for (let j = 0; j < 64; j++) localStorage.setItem("fillsmall-" + j, "y".repeat(16 * 1024)); } catch (e) { /* full */ }
      const seen = []; const o = window.toast; window.toast = function (m) { seen.push(String(m)); return o.apply(this, arguments); };
      const t = createTask({ title: "x".repeat(200000), status: "inbox" }); saveTask(t);
      await new Promise(r => setTimeout(r, 1500));
      if (TrellisStorage.current && TrellisStorage.current.flush) { try { TrellisStorage.current.flush(); } catch (e) {} }
      await new Promise(r => setTimeout(r, 600));
      const bar = document.getElementById("w10u-savebar"); if (bar) seen.push(bar.textContent); // a failed write raises the save-failure banner (Hooks "save:failed")
      window.toast = o; for (let k = 0; k < 40; k++) localStorage.removeItem("filler-" + k); for (let k = 0; k < 64; k++) localStorage.removeItem("fillsmall-" + k);
      return seen;
    });
    ok(msg.some(m => /Storage is full/.test(m)), "a full store shows the storage-full message: " + JSON.stringify(msg.map(m => m.slice(0, 60))));
    ok(!msg.some(m => /connection/i.test(m)), "it does not blame the connection");
    ok(await p.evaluate(() => isQuotaErr({ name: "QuotaExceededError", code: 22 }) && isQuotaErr({ code: 1014 }) && !isQuotaErr(new Error("x"))), "quota errors are recognised across browsers");
    await ctx.close();
  } catch (e) { fails++; console.log("FAIL " + e.message); }
  await b.close(); console.log(`${n} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
