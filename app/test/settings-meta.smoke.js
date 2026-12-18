/* settingsMeta edit times in the app (refactor step 1.6; js/sync/sync.js recordSettingsEdits, lib/sync-merge.js buildSnapshotFrom):
 * a settings save records the edit time of each synced key it changed (from the Store's op.keys) and the next sync snapshot
 * stamps the key with that time; a sync apply and a write without a save do not record one. Run: node app/test/settings-meta.smoke.js */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const assert = require("node:assert");

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto("file://" + path.resolve(__dirname, "../index.html"));
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
  await p.waitForTimeout(400);
  const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };
  const ev = (f, a) => p.evaluate(f, a);

  // a first build gives every key a track entry; then edit, wait, and build again: the stamp is the edit time
  const r = await ev(async () => {
    buildSnapshot();
    const t0 = Date.now(); S.settings.forecastTag = "deep"; saveSettings();
    const edits = Object.assign({}, TrellisStorage.meta.get("settingsEdits", {}));
    await new Promise(res => setTimeout(res, 80));
    const snap = buildSnapshot();
    return { t0, edit: edits.forecastTag, stamp: snap.settingsMeta.forecastTag, built: snap.savedAt, left: TrellisStorage.meta.get("settingsEdits", {}) };
  });
  ok(r.edit >= r.t0 && r.edit < r.built, "saveSettings records the key's edit time in device meta");
  ok(r.stamp === r.edit, "the next snapshot stamps the key with its edit time, not the time of the sync");
  ok(!("forecastTag" in r.left), "building the snapshot consumes the edit time");

  // only synced keys, only real changes, and not a sync apply
  const r2 = await ev(() => {
    TrellisStorage.meta.set("settingsEdits", {});
    S.settings.someLocalOnlyKey = 1; saveSettings();          // not a sync key
    saveSettings();                                          // nothing changed
    const snap = buildSnapshot(); snap.settings.forecastTag = "from-elsewhere"; snap.settingsMeta.forecastTag = Date.now();
    applySnapshot(snap);                                     // "remote"
    return { edits: TrellisStorage.meta.get("settingsEdits", {}), applied: S.settings.forecastTag };
  });
  ok(r2.applied === "from-elsewhere" && Object.keys(r2.edits).length === 0, "local-only keys, unchanged saves and sync applies record no edit time");

  // a write without a save is still caught by the hash at the next build (stamped with the build time, as before)
  const r3 = await ev(() => { S.settings.forecastTag = "quiet"; const snap = buildSnapshot(); return { stamp: snap.settingsMeta.forecastTag, built: snap.savedAt }; });
  ok(r3.stamp === r3.built, "a write without a save is stamped with the build time");

  await b.close();
  assert.deepStrictEqual(errs, [], "page errors: " + errs.join("; "));
  console.log(`settings-meta.smoke.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
