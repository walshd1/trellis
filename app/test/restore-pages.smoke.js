/* Regression: a "Replace" backup restore puts document pages back exactly (AppFlowy row 126, round-3 audit R7-P11/P12).
   Since wave 9 pages live in S.pages and backups carry them as settings.pages; the one-time migration used to keep
   newer local copies and skip purged pages. Run: NODE_PATH=/opt/node22/lib/node_modules node test/restore-pages.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const { lazyIdle, until } = require("./wait-lib"); // RP-04, RP-06: wait for Settings to finish loading, and for the restore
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
  // Settings → Data redraws as its lazy sections arrive (first visit in a fresh profile): an input marked before the last
  // redraw was gone, and setInputFiles waited 30 s for it. Wait until no lazy file is loading, then pick the input.
  await h.ev(() => go("settings/data")); await lazyIdle(h.p);
  await h.ev(() => { const lab = [...document.querySelectorAll("#viewBody label")].find(l => /Restore from backup/.test(l.textContent)); lab.querySelector("input[type=file]").setAttribute("data-rp", 1); });
  await h.p.setInputFiles("[data-rp]", { name: "backup.json", mimeType: "application/json", buffer: buf });
  await h.p.waitForSelector('#modalWrap button:has-text("' + mode + '")', { timeout: 8000 });
  await h.p.click('#modalWrap button:has-text("' + mode + '")');
  await until(h.p, () => !!document.querySelector('#modalWrap [data-do="restore-undo"]')); // done: the dialog offers Undo restore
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
  /* RP-04 (Zettelkasten audit bug 1): a Merge restore used to drop every page; now pages merge per id, newer updatedAt wins. */
  await T("RP-04", async h => {
    const a = await h.ev(() => AppflowyPages.create({ title: "Kept local edit", body: "backed text A" }).id);
    const b = await h.ev(() => AppflowyPages.create({ title: "Older here", body: "backed text B" }).id);
    const c = await h.ev(() => AppflowyPages.create({ title: "Purged later", body: "backed text C" }).id); await h.wait(300);
    const buf = await exportBackup(h);
    // a fresh profile: Merge brings every page in, and they survive a reload
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
    try {
      const p2 = await ctx2.newPage(); p2.errs = []; p2.on("pageerror", e => p2.errs.push(e.message)); await p2.route(/^https?:\/\//, r => r.abort());
      await p2.goto(APP + "#inbox"); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
      await p2.addStyleTag({ content: "#alerts{display:none!important}" });
      const h2 = { p: p2, ok: h.ok, ev: (f, x) => p2.evaluate(f, x), wait: (ms = 150) => p2.waitForTimeout(ms) };
      const mine = await h2.ev(() => AppflowyPages.create({ title: "Only in profile 2", body: "mine" }).id); await h2.wait(300);
      await restore(h2, buf, "Merge");
      h.ok(await state(h2, a) === "live: backed text A" && await state(h2, b) === "live: backed text B" && await state(h2, c) === "live: backed text C", "Merge into a fresh profile adds every backed-up page");
      h.ok(await state(h2, mine) === "live: mine", "Merge keeps the profile's own pages");
      h.ok(/Merged: 3 added/.test(await h2.ev(() => document.querySelector("#modalWrap").innerText)), "the summary counts the added pages");
      await p2.reload(); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready);
      h.ok(await state(h2, a) === "live: backed text A" && await state(h2, mine) === "live: mine", "merged pages survive a reload");
      if (p2.errs.length) throw new Error("page errors (profile 2): " + p2.errs.join(" | "));
    } finally { await ctx2.close(); }
    // the same device: a newer local edit wins, an older local copy takes the backup's, a page purged after the backup stays purged
    await h.wait(50);
    await h.ev(id => AppflowyPages.update(id, { body: "newer local A" }), a);
    await h.ev(id => AppflowyPages.purge(id), c); await h.wait(300);
    const json = JSON.parse(buf.toString()); json.settings.pages[b].body = "backup is newer B"; json.settings.pages[b].updatedAt = Date.now() + 60000;
    const extra = "pgFromElsewhere1"; json.settings.pages[extra] = Object.assign({}, json.settings.pages[b], { id: extra, title: "Made on another device", body: "from elsewhere", updatedAt: Date.now() });
    await restore(h, Buffer.from(JSON.stringify(json)), "Merge");
    h.ok(await state(h, a) === "live: newer local A", "Merge keeps a page edited here after the backup: " + await state(h, a));
    h.ok(await state(h, b) === "live: backup is newer B", "Merge takes the backup's copy when it is newer: " + await state(h, b));
    h.ok(await state(h, c) === "gone", "Merge respects a purge made after the backup (tombstone): " + await state(h, c));
    h.ok(await state(h, extra) === "live: from elsewhere", "Merge adds a page this device never had");
    await h.p.click('#modalWrap button:has-text("Undo restore")'); await h.wait(600);
    h.ok(await state(h, extra) === "gone" && await state(h, b) === "live: backed text B", "Undo restore takes the merge back, pages included: " + await state(h, extra) + " / " + await state(h, b));
    await h.p.reload(); await h.p.waitForFunction(() => typeof S !== "undefined" && S.ready);
    h.ok(await state(h, extra) === "gone" && await state(h, a) === "live: newer local A", "the undone merge survives a reload");
  });
  /* Slip-box notes (pages with a zk sub-object) restore like any page: Zettelkasten audit bugs 1 and 2. */
  const seedNotes = h => h.ev(() => { ZK.setCfg({ on: true }); const lit = ZK.createNote({ title: "Ahrens on slip boxes", type: "literature", body: "Write in your own words.", src: { author: "Ahrens" } }); const perm = ZK.createNote({ title: "Elaboration", type: "permanent", body: `Builds on [[${lit.zk.id}]].` }); const hub = ZK.createNote({ title: "Hub", type: "structure", body: "- [[Ahrens on slip boxes]]" }); ZK.newRelated(perm.id, "branch"); W9P.flush(); return { lit: lit.id, perm: perm.id, hub: hub.id, litZk: lit.zk.id }; });
  const noteState = (h, id) => h.ev(id => { const p = AppflowyPages.get(id); return p ? (p.deletedAt ? "trash: " : "live: ") + p.body + " | " + (p.zk && p.zk.type) + " | bl " + ZK.backlinks(id).length : "gone"; }, id);
  /* RP-05: Replace on the same device undoes a note edit and a purge, also with the edited note open in the editor. */
  await T("RP-05", async h => {
    const s = await seedNotes(h); await h.wait(300);
    const buf = await exportBackup(h);
    await h.wait(1100);
    await h.ev(([lit, perm]) => { AppflowyPages.update(lit, { body: "EDITED AFTER BACKUP" }); AppflowyPages.trash(perm); AppflowyPages.purge(perm); W9P.flush(); }, [s.lit, s.perm]);
    await h.ev(id => go("page-" + id), s.lit); await h.wait(400); // the note is open (and its "seen" stamp is written) during the restore
    await restore(h, buf, "Replace");
    h.ok(await noteState(h, s.lit) === "live: Write in your own words. | literature | bl 2", "Replace returns an edited note to its backed-up text with type and backlinks: " + await noteState(h, s.lit));
    h.ok(/^live: Builds on/.test(await noteState(h, s.perm)), "Replace brings back a purged note: " + await noteState(h, s.perm));
    await h.ev(() => go("zk")); await h.wait(300); await h.ev(id => go("page-" + id), s.lit); await h.wait(500);
    h.ok(await noteState(h, s.lit) === "live: Write in your own words. | literature | bl 2", "opening the restored note doesn't bring the edit back");
    await h.p.reload(); await h.p.waitForFunction(() => typeof S !== "undefined" && S.ready); await h.wait(300);
    h.ok(await noteState(h, s.lit) === "live: Write in your own words. | literature | bl 2" && /^live/.test(await noteState(h, s.perm)), "the restored notes survive a reload");
    await restore(h, buf, "Replace");
    await h.p.click('#modalWrap button:has-text("Undo restore")'); await h.wait(600);
    h.ok(await noteState(h, s.lit) === "live: Write in your own words. | literature | bl 2", "Undo restore after a no-op restore keeps the notes");
  });
  /* RP-06: Merge brings slip-box notes into a fresh profile with IDs, types, links and Folgezettel; Undo removes them again. */
  await T("RP-06", async h => {
    const s = await seedNotes(h); await h.wait(300);
    const buf = await exportBackup(h);
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
    try {
      const p2 = await ctx2.newPage(); p2.errs = []; p2.on("pageerror", e => p2.errs.push(e.message)); await p2.route(/^https?:\/\//, r => r.abort());
      await p2.goto(APP + "#inbox"); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
      const h2 = { p: p2, ok: h.ok, ev: (f, x) => p2.evaluate(f, x), wait: (ms = 150) => p2.waitForTimeout(ms) };
      await h2.ev(() => ZK.setCfg({ on: true }));
      await restore(h2, buf, "Merge");
      const r = await h2.ev(() => ({ n: ZK.index().ns.length, up: ZK.index().ns.filter(p => p.zk.up).length, tree: ZK.tree().roots.length }));
      h.ok(r.n === 4 && r.up === 1, "Merge brings all 4 notes into a fresh profile, with the Folgezettel branch: " + JSON.stringify(r));
      h.ok(await noteState(h2, s.lit) === "live: Write in your own words. | literature | bl 2", "merged notes keep type and backlinks: " + await noteState(h2, s.lit));
      await p2.reload(); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready); await h2.wait(300);
      h.ok(await h2.ev(() => ZK.index().ns.length) === 4, "the merged notes survive a reload");
      await restore(h2, buf, "Merge");
      h.ok(/Merged: 0 added, 0 updated/.test(await h2.ev(() => document.querySelector("#modalWrap").innerText)), "merging the same backup again changes nothing");
      await h2.p.click('#modalWrap button:has-text("Undo restore")'); await h2.wait(600);
      h.ok(await h2.ev(() => ZK.index().ns.length) === 4, "undoing that no-op merge keeps the notes");
      if (p2.errs.length) throw new Error("page errors (profile 2): " + p2.errs.join(" | "));
    } finally { await ctx2.close(); }
    // the same device: a note edited after the backup keeps the edit; Undo of a merge that added a note removes it
    await h.ev(id => AppflowyPages.update(id, { body: "Newer local note" }), s.hub);
    const json = JSON.parse(buf.toString()); const add = "zkFromOtherDevice"; json.settings.pages[add] = Object.assign({}, json.settings.pages[s.perm], { id: add, title: "From the other device", zk: { id: "209901010000", type: "permanent" }, body: `See [[${s.litZk}]]`, updatedAt: Date.now() });
    await restore(h, Buffer.from(JSON.stringify(json)), "Merge");
    const linked = () => h.ev(([lit, add]) => ZK.backlinks(lit).some(x => x.p.id === add), [s.lit, add]);
    h.ok(/^live: Newer local note/.test(await noteState(h, s.hub)) && /^live: See/.test(await noteState(h, add)) && await linked(), "Merge keeps the newer local note and adds the other device's note with its link: " + await noteState(h, s.lit));
    await h.p.click('#modalWrap button:has-text("Undo restore")'); await h.wait(600);
    h.ok(await noteState(h, add) === "gone" && !(await linked()) && /^live: Newer local note/.test(await noteState(h, s.hub)), "Undo restore removes the merged note again and keeps the local edit");
  });
  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})();
