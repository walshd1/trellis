/* Regression: a "Replace" backup restore puts document pages back exactly (AppFlowy row 126, round-3 audit R7-P11/P12).
   Since wave 9 pages live in S.pages and backups carry them as settings.pages; the one-time migration used to keep
   newer local copies and skip purged pages. Run: NODE_PATH=/opt/node22/lib/node_modules node test/restore-pages.smoke.js */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const T = async (id, fn) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US", acceptDownloads: true });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    await fn({ p, ok, ev: (f, a) => p.evaluate(f, a), wait: (ms = 150) => p.waitForTimeout(ms) });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
async function exportBackup(h) {
  await h.ev(() => go("settings/data")); await h.wait(400);
  const [dl] = await Promise.all([h.p.waitForEvent("download", { timeout: 8000 }), h.p.click('#viewBody button:has-text("Export backup (JSON)")')]);
  return fs.readFileSync(await dl.path());
}
async function restore(h, buf, mode) {
  await h.ev(() => go("settings/data")); await h.wait(400);
  await h.ev(() => { const lab = [...document.querySelectorAll("#viewBody label")].find(l => /Restore from backup/.test(l.textContent)); lab.querySelector("input[type=file]").setAttribute("data-rp", 1); });
  await h.p.setInputFiles("[data-rp]", { name: "backup.json", mimeType: "application/json", buffer: buf });
  await h.p.waitForSelector('#modalWrap button:has-text("' + mode + '")', { timeout: 8000 });
  await h.p.click('#modalWrap button:has-text("' + mode + '")'); await h.wait(800);
}
const state = (h, id) => h.ev(id => { const p = AppflowyPages.get(id); return p ? (p.deletedAt ? "trash: " : "live: ") + p.body : "gone"; }, id);

(async () => {
  browser = await chromium.launch();
  await T("RP-01", async h => {
    const id = await h.ev(() => AppflowyPages.create({ title: "Backed page", body: "Passport and charger" }).id); await h.wait(300);
    const buf = await exportBackup(h);
    h.ok(buf.toString().includes("Passport and charger"), "the backup file holds the page");
    await h.ev(id => AppflowyPages.update(id, { body: "Edited after the backup" }), id); await h.wait(300);
    const extra = await h.ev(() => AppflowyPages.create({ title: "Made after the backup", body: "x" }).id); await h.wait(300);
    await restore(h, buf, "Replace");
    h.ok(await state(h, id) === "live: Passport and charger", "Replace returns an edited page to its backed-up text: " + await state(h, id));
    h.ok(!/^live/.test(await state(h, extra)), "Replace removes a page made after the backup: " + await state(h, extra));
    await h.p.reload(); await h.p.waitForFunction(() => typeof S !== "undefined" && S.ready);
    h.ok(await state(h, id) === "live: Passport and charger", "the restored page survives a reload");
  });
  await T("RP-02", async h => {
    const id = await h.ev(() => AppflowyPages.create({ title: "Backed page", body: "Passport and charger" }).id); await h.wait(300);
    const buf = await exportBackup(h);
    await h.ev(id => AppflowyPages.purge(id), id); await h.wait(300);
    h.ok(await state(h, id) === "gone", "the page is purged");
    await restore(h, buf, "Replace");
    h.ok(await state(h, id) === "live: Passport and charger", "Replace brings back a page purged after the backup: " + await state(h, id));
  });
  await T("RP-03", async h => {
    const id = await h.ev(() => AppflowyPages.create({ title: "Backed page", body: "Passport and charger" }).id); await h.wait(300);
    const buf = await exportBackup(h);
    await h.ev(id => AppflowyPages.update(id, { body: "Edited after the backup" }), id); await h.wait(300);
    await restore(h, buf, "Replace");
    await h.p.click('#modalWrap button:has-text("Undo restore")'); await h.wait(600);
    h.ok(await state(h, id) === "live: Edited after the backup", "Undo restore puts the newer page text back: " + await state(h, id));
  });
  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})();
