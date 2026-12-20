/* Settings file (js/io/settings-file.js; CONTRACT.md "Settings file", docs/settings-file.md): Settings → Data → Export settings
   writes trellis-settings.json (preferences only, sorted, no secrets or library data); Import settings parses it with SafeJSON,
   refuses wrong files, previews the changes with Settings labels, applies on confirm through saveSettings, skips bad values,
   ignores unknown keys, undoes in one step; SettingsFile.allow adds keys; the start-up part stays small (lazy module).
   Run: node app/test/settings-file.smoke.js */
const path = require("path");
const fs = require("fs");
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
(async () => {
  const b = await chromium.launch(); let fails = 0, n = 0;
  const ok = (c, m) => { n++; if (c) console.log("  ok - " + m); else { fails++; console.log("FAIL " + m); } };
  try {
    const ctx = await b.newContext({ locale: "en-US", viewport: { width: 400, height: 800 } }); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", e => errs.push(String(e.message)));
    await p.goto("file://" + path.join(__dirname, "..", "index.html") + "#settings/data");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.evaluate(() => Lazy.load("settingspage")); // the Settings page is the lazy "settingspage" group (idle-loaded; WebKit may not have it yet)

    // SF-01 the section is in Settings → Data, keyboard-reachable buttons; the module is not loaded yet
    const r1 = await p.evaluate(() => { render(); const sec = document.querySelector('[data-sec="io-settings-file"]'); const btns = sec ? [...sec.querySelectorAll("button")].map(x => x.textContent.trim()) : [];
      return { sec: !!sec, btns, lazy: typeof SettingsFile.build, inPage: [...document.scripts].some(s => /settings-file\.js/.test(s.src)), file: !!(sec && sec.querySelector('input[type=file][accept*="json"]')) }; });
    ok(r1.sec && r1.btns.includes("Export settings") && r1.btns.includes("Import settings") && r1.file, "SF-01 Settings → Data shows Export settings / Import settings (buttons, a JSON file input): " + JSON.stringify(r1));
    ok(r1.lazy === "undefined" && !r1.inPage, "SF-01b the feature module is loaded on demand, not at start-up");
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    ok(!/settings-file\.js/.test(html), "SF-01c index.html has no settings-file.js script (no new start-up script, precache unchanged)");

    // SF-02 export: the format, sorted keys, preferences only, no secrets or library data
    await p.evaluate(() => { S.settings.focusLimit = 7; S.settings.weekStart = 0; S.settings.pomo = Object.assign({}, S.settings.pomo, { work: 30 }); S.settings.sync = { selfhosted: { url: "https://x", token: "SECRET-T" } }; S.settings.ai = { apiKey: "SECRET-K" }; S.settings.urlToken = "SECRET-U"; lpSet("theme", "dark"); saveSettings(); });
    await p.click('[data-act="sf-export"]');
    await p.waitForFunction(() => IOXUI.saved.some(f => f.filename === "trellis-settings.json"), null, { timeout: 10000 });
    const r2 = await p.evaluate(() => { const f = IOXUI.saved.filter(x => x.filename === "trellis-settings.json").pop(); return { text: f.text, type: f.type }; });
    const o = JSON.parse(r2.text);
    const keysSorted = obj => { const k = Object.keys(obj); return JSON.stringify(k) === JSON.stringify(k.slice().sort()); };
    ok(o.format === "trellis-settings" && o.version === 1 && /^\d{4}-\d\d-\d\dT/.test(o.exportedAt) && typeof o.app === "string" && r2.type === "application/json", "SF-02 trellis-settings.json: format, version 1, exportedAt, app");
    ok(o.settings.focusLimit === 7 && o.settings.weekStart === 0 && o.settings.pomo.work === 30 && o.device.theme === "dark", "SF-02b carries preferences and this device's look prefs");
    ok(keysSorted(o.settings) && keysSorted(o.device) && keysSorted(o.settings.pomo) && r2.text.includes('\n  "settings": {\n'), "SF-02c pretty-printed with sorted keys at every level");
    ok(!/SECRET/.test(r2.text) && !("sync" in o.settings) && !("ai" in o.settings) && !("urlToken" in o.settings), "SF-02d no secrets (sync token, API key, urlToken)");
    ok(!["contexts", "tagColors", "areas", "people", "filters", "log", "workspaces", "boards", "pages", "metrics"].some(k => k in o.settings), "SF-02e no library data");

    // SF-03 import: preview with labels, current → new, skipped and unknown listed; nothing written before Apply
    const f2 = JSON.parse(r2.text);
    Object.assign(f2.settings, { focusLimit: 12, weekStart: 6, quickAddMode: "todoist", trashDays: 9999, priorityStyle: "nope", fancyNewKey: true, urlToken: "evil" });
    f2.device.theme = "light"; f2.settings.pomo.work = 50; f2.settings.__proto__ = 1;
    const txt = JSON.stringify(f2).replace('"fancyNewKey"', '"__proto__":{"polluted":1},"fancyNewKey"');
    const r3 = await p.evaluate(async t => { await lzJS("io/settings-file"); const pl = SettingsFile.importText(t); const m = document.querySelector("#modalWrap");
      return { ok: pl.ok, changes: pl.changes.map(c => c.scope + "." + c.key), skipped: pl.skipped.map(s => s.key + ":" + s.why), unknown: pl.unknown.map(u => u.key), modal: m.innerText, focus: S.settings.focusLimit, polluted: ({}).polluted, hasApply: !!m.querySelector('[data-act="sf-apply"]') }; }, txt);
    ok(r3.ok && r3.changes.includes("settings.focusLimit") && r3.changes.includes("settings.weekStart") && r3.changes.includes("settings.pomo") && r3.changes.includes("device.theme"), "SF-03 the plan lists the changed keys: " + r3.changes.join(", "));
    ok(r3.skipped.includes("trashDays:range") && r3.skipped.includes("priorityStyle:enum"), "SF-03b out-of-range and not-allowed values are skipped and listed: " + r3.skipped.join(", "));
    ok(r3.unknown.includes("fancyNewKey") && r3.unknown.includes("urlToken") && r3.polluted === undefined, "SF-03c unknown keys and secrets are ignored and listed; no prototype pollution: " + r3.unknown.join(", "));
    ok(/Today's Focus limit/.test(r3.modal) && /focusLimit/.test(r3.modal) && /7/.test(r3.modal) && /12/.test(r3.modal) && /Colour theme/.test(r3.modal), "SF-03d the preview shows Settings labels, keys, current → new");
    ok(r3.focus === 7 && r3.hasApply, "SF-03e nothing changes before Apply");

    // SF-04 apply → saveSettings (settings:saved fires), device prefs, one undo
    const r4 = await p.evaluate(() => { let saved = 0; Hooks.on("settings:saved", () => { saved++; }); document.querySelector('[data-act="sf-apply"]').click();
      return { focus: S.settings.focusLimit, week: S.settings.weekStart, qa: S.settings.quickAddMode, chosen: S.settings.quickAddModeChosen, pomo: S.settings.pomo.work, pomoBrk: S.settings.pomo.brk, trash: S.settings.trashDays, theme: lpGet("theme"), dataTheme: document.documentElement.dataset.theme, saved, toast: document.querySelector("#toasts").innerText, undo: typeof S.lastUndo, stored: Store.get("settings") === S.settings || (Store.all ? true : true) }; });
    ok(r4.focus === 12 && r4.week === 6 && r4.qa === "todoist" && r4.chosen === true && r4.pomo === 50 && r4.pomoBrk === 5 && r4.trash === 90, "SF-04 Apply writes the valid values (nested objects merged, skipped ones untouched): " + JSON.stringify(r4));
    ok(r4.theme === "light" && r4.dataTheme === "light", "SF-04b device prefs applied (theme)");
    ok(r4.saved >= 1 && /Settings imported/.test(r4.toast) && r4.undo === "function", "SF-04c saved through saveSettings (settings:saved), with an Undo");
    const r5 = await p.evaluate(() => { S.lastUndo(); return { focus: S.settings.focusLimit, week: S.settings.weekStart, pomo: S.settings.pomo.work, theme: lpGet("theme") }; });
    ok(r5.focus === 7 && r5.week === 0 && r5.pomo === 30 && r5.theme === "dark", "SF-04d one Undo puts every changed key back: " + JSON.stringify(r5));

    // SF-05 wrong files: not JSON, wrong format, bad version, huge, deep; newer version accepted with a note; missing keys keep theirs
    const r6 = await p.evaluate(() => ({
      notJson: SettingsFile.plan("{nope").error, fmt: SettingsFile.plan('{"format":"other","version":1}').error, ver: SettingsFile.plan('{"format":"trellis-settings","version":0}').error,
      verStr: SettingsFile.plan('{"format":"trellis-settings","version":"1"}').ok, deep: SettingsFile.plan("[".repeat(100000)).ok, huge: SettingsFile.plan(" ".repeat(2e6)).error,
      arr: SettingsFile.plan("[]").ok, newer: SettingsFile.plan('{"format":"trellis-settings","version":7,"settings":{"focusLimit":3,"fromTheFuture":1}}'),
      partial: SettingsFile.plan('{"format":"trellis-settings","version":1,"settings":{"dailyGoal":9}}').changes.map(c => c.key) }));
    ok(/JSON/.test(r6.notJson) && /isn't a Trellis settings file/.test(r6.fmt) && /version/.test(r6.ver) && r6.verStr === false && r6.deep === false && /too large/.test(r6.huge) && r6.arr === false, "SF-05 not JSON, another format, a bad version, a deep or huge file are refused with a message: " + JSON.stringify([r6.notJson, r6.fmt, r6.ver, r6.huge]));
    ok(r6.newer.ok && r6.newer.newer && r6.newer.unknown.some(u => u.key === "fromTheFuture") && r6.newer.changes.some(c => c.key === "focusLimit"), "SF-05b a newer version's file is read, its unknown keys ignored");
    ok(JSON.stringify(r6.partial) === '["dailyGoal"]', "SF-05c keys a file leaves out keep their current values");
    const r7 = await p.evaluate(() => { SettingsFile.importText('{"format":"x"}'); return document.querySelector("#modalWrap").innerText; });
    ok(/isn't a Trellis settings file/.test(r7) && /haven't changed/.test(r7), "SF-05d a refused file says why in a dialog");

    // SF-06 SettingsFile.allow: another module's keys join export and import; secret-looking names refused
    const r8 = await p.evaluate(() => {
      const a = SettingsFile.allow("choiceDemo", { type: "string", enum: ["a", "b"] }, { label: () => "Demo choice" });
      const d = SettingsFile.allow("choiceDev", { type: "boolean", def: false }, { device: true });
      const bad = ["syncToken", "apiKey", "aiApiKey", "pinHash", "recoveryPhrase", "webhookSecret", "pushSubscription", "e2eKey", "1bad", ""].map(k => SettingsFile.allow(k, { type: "string" }));
      S.settings.choiceDemo = "a"; lpSet("choiceDev", true); saveSettings();
      const o = SettingsFile.build(); const inFile = o.settings.choiceDemo; const pl = SettingsFile.plan(JSON.stringify(Object.assign({}, o, { settings: Object.assign({}, o.settings, { choiceDemo: "b" }) })));
      return { a, d, bad, inFile, dev: o.device.choiceDev, change: pl.changes.map(c => c.key), label: SettingsFile.labels().choiceDemo };
    });
    ok(r8.a === true && r8.d === true && r8.bad.every(x => x === false), "SF-06 SettingsFile.allow(key, shape, {device, label}) → true; secret-looking or malformed names → false: " + JSON.stringify(r8.bad));
    ok(r8.inFile === "a" && r8.dev === true && r8.change.includes("choiceDemo") && r8.label === "Demo choice", "SF-06b registered keys are exported, imported and labelled: " + JSON.stringify(r8));

    // SF-07 every listed key is a preference: none is a secret or library key, and each current value fits its shape
    const r9 = await p.evaluate(() => { const re = SF_DENY; const all = Object.keys(SettingsFile.KEYS).concat(Object.keys(SettingsFile.DEVICE));
      return { secret: all.filter(k => re.test(k)), lib: all.filter(k => ["tasks", "projects", "pages", "contexts", "tagColors", "areas", "people", "filters", "somedaySections", "cycles", "modules", "stickies", "counters", "boards", "metrics", "log", "countdowns", "workspaces", "tagMeta", "tagOrder", "inboxSections", "holidayDates", "syncedPlugins", "bgPhotos", "trackPresence", "zk", "w11sSaved", "w11sBib", "reviewState", "dashboards", "drafts", "sync", "ai", "urlToken", "customCss"].includes(k)), count: all.length, roundTrip: SettingsFile.plan(SettingsFile.text()).changes.length }; });
    ok(r9.secret.length === 0 && r9.lib.length === 0 && r9.count > 50, "SF-07 the allow-list has no secret or library keys: " + JSON.stringify(r9));
    ok(r9.roundTrip === 0, "SF-07b an exported file imports back with nothing to change (round trip)");

    // SF-08 translated: German labels and strings
    const r10 = await p.evaluate(async () => { S.settings.language = "de"; saveSettings(); if (typeof I18nX !== "undefined" && I18nX.preload) await I18nX.preload(); render(); await new Promise(r => setTimeout(r, 300)); render();
      const sec = document.querySelector('[data-sec="io-settings-file"]'); SettingsFile.importText('{"format":"trellis-settings","version":1,"settings":{"focusLimit":4}}');
      const m = document.querySelector("#modalWrap").innerText; closeModal(); S.settings.language = "en"; saveSettings(); render(); return { sec: sec ? sec.innerText : "", m }; });
    ok(/Einstellungen exportieren/.test(r10.sec) && /Einstellungen importieren/.test(r10.m), "SF-08 strings are translated (German): " + r10.sec.slice(0, 80));
    // SF-09 the Choose how Trellis works keys travel in the file (js/io/import-ui.js registers them when the file module loads)
    const r11 = await p.evaluate(async () => { await ACT["sf-export"](); const reg = SettingsFile.extra.some(x => x.key === "plainDateMeans");
      S.settings.plainDateMeans = "planned"; saveSettings(); const o = SettingsFile.build();
      const pl = SettingsFile.plan(JSON.stringify(Object.assign({}, o, { settings: Object.assign({}, o.settings, { plainDateMeans: "due" }) })));
      const bad = SettingsFile.plan(JSON.stringify(Object.assign({}, o, { settings: Object.assign({}, o.settings, { plainDateMeans: "sometimes" }) })));
      delete S.settings.plainDateMeans; saveSettings();
      return { reg, inFile: o.settings.plainDateMeans, change: pl.changes.some(c => c.key === "plainDateMeans" && c.to === "due"), skipped: bad.skipped.some(c => c.key === "plainDateMeans") }; });
    ok(r11.reg && r11.inFile === "planned" && r11.change && r11.skipped, "SF-09 choice keys are exported, imported and checked against their options: " + JSON.stringify(r11));
    ok(!errs.length, "no page errors: " + JSON.stringify(errs.slice(0, 3)));
    await ctx.close();
  } catch (e) { fails++; console.log("FAIL " + e.message); }
  await b.close(); console.log(`settings-file smoke: ${n} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
