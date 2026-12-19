/* Calendar subscriptions survive a reload (round-9 audit regression: views-extra registered its calendar overlay in a
   setTimeout(0) at load, which ran before saved settings arrived once start-up began waiting for the language file).
   Fixed with whenReady() in core.js. */
const path = require("path");
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
(async () => {
  const b = await browserType.launch(); let fails = 0, n = 0;
  const ok = (c, m) => { n++; if (c) console.log("  ok - " + m); else { fails++; console.log("FAIL " + m); } };
  try {
    const url = "file://" + path.join(__dirname, "..", "index.html");
    for (const locale of ["en-US", "de-DE"]) {
      const ctx = await b.newContext({ locale }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
      const ready = () => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      await p.goto(url + "#today"); await ready();
      const d = new Date(); const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
      const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:x1\r\nDTSTART:${ymd}T150000\r\nDTEND:${ymd}T160000\r\nSUMMARY:Standup meeting\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
      await p.evaluate(i => VX.addFeedText("Work", i), ics);
      const vis = () => p.waitForFunction(() => { if (S.route !== "today") go("today"); return /Standup/.test(document.getElementById("viewBody").innerText); }, null, { timeout: 8000 }).then(() => true, () => false);
      ok(await vis(), locale + ": the imported event shows in Today");
      await p.reload(); await ready();
      ok(await vis(), locale + ": it still shows after a reload");
      ok(await p.evaluate(() => (window.TRELLIS_CALENDAR_OVERLAYS || []).length > 0), locale + ": the calendar overlay is registered after a reload");
      ok(!errs.length, locale + ": no page errors " + errs.join("; "));
      await ctx.close();
    }
  } catch (e) { fails++; console.log("FAIL " + e.message); }
  await b.close();
  console.log(`${n} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
