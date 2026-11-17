/* Interface languages in the browser builds (scripts/build-web.js): the web/PWA/desktop/mobile builds strip the
   catalogues embedded in js/i18n-extra.js and load locales/<code>.json on demand; the artifact (app/index.html as-is)
   keeps them embedded because it cannot fetch files.
   Run: node test/i18n-extra.build.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..");
const B = require("../../scripts/build-web.js");
const Embed = require("../../scripts/i18n-embed.js");

let n = 0; const fails = [];
const T = async (id, fn) => { try { await fn(); n++; console.log("  ok - " + id); } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); } };
const kb = f => Math.round(fs.statSync(f).size / 1024);

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-ix-build-"));
  const outs = {};
  try {
    for (const t of ["web", "pwa"]) outs[t] = await B.build(t, { out: path.join(tmp, t), quiet: true });

    /* IX-B1: the builds ship a small i18n-extra.js plus one JSON file per language; the artifact keeps the embedded copy. */
    await T("IX-B1 builds strip the embedded catalogues and ship locales/*.json", () => {
      const art = path.join(ROOT, "js/i18n-extra.js");
      const artSrc = fs.readFileSync(art, "utf8");
      assert.ok(/CATS\.__keys = "/.test(artSrc), "the artifact copy keeps the embedded catalogues");
      for (const t of Object.keys(outs)) {
        const f = path.join(outs[t], "js/i18n-extra.js"); const src = fs.readFileSync(f, "utf8");
        assert.ok(!/CATS\.__keys\s*=/.test(src) && !/CATS\["/.test(src), t + ": no embedded catalogue left");
        assert.ok(/CATS\.__fetch = true/.test(src), t + ": fetch mode on");
        assert.ok(kb(f) < 80, `${t}: i18n-extra.js is ${kb(f)} KB`);
        assert.ok(kb(art) > 10 * kb(f), `artifact ${kb(art)} KB vs build ${kb(f)} KB`);
        for (const c of ["en"].concat(Embed.CODES)) assert.ok(fs.existsSync(path.join(outs[t], "locales", c + ".json")), `${t}: locales/${c}.json`);
        assert.strictEqual(src, Embed.strip(artSrc), t + ": everything but the catalogue block is unchanged");
      }
      const sw = fs.readFileSync(path.join(outs.pwa, "sw.js"), "utf8");
      for (const c of Embed.CODES) assert.ok(sw.includes(`"./locales/${c}.json"`), "PWA precaches locales/" + c + ".json for offline use");
      console.log(`  note: js/i18n-extra.js artifact ${kb(art)} KB, builds ${kb(path.join(outs.web, "js/i18n-extra.js"))} KB`);
    });

    /* IX-B2: in a build, choosing a language fetches its JSON once, registers it and re-renders; English never fetches. */
    await T("IX-B2 a build loads a language on demand and re-renders", async () => {
      const dir = outs.web; const fetched = []; let renders = 0;
      const warns = [];
      const ctx = vm.createContext({ console: Object.assign({}, console, { warn: (...a) => warns.push(a.join(" ")) }), Intl, Promise, setTimeout, navigator: { language: "en-US", languages: ["en-US"] } });
      ctx.fetch = async url => { fetched.push(url); const f = path.join(dir, url); if (!fs.existsSync(f)) return { ok: false, status: 404 }; const txt = fs.readFileSync(f, "utf8"); return { ok: true, status: 200, json: async () => JSON.parse(txt) }; };
      ctx.__render = () => { renders++; };
      vm.runInContext(fs.readFileSync(path.join(dir, "js/i18n.js"), "utf8"), ctx, { filename: "i18n.js" });
      vm.runInContext("var S = { settings: { language: 'auto' }, route: 'inbox' }; function render() { __render(); }", ctx);
      vm.runInContext(fs.readFileSync(path.join(dir, "js/i18n-extra.js"), "utf8"), ctx, { filename: "i18n-extra.js" });
      const run = code => vm.runInContext(code, ctx);
      assert.strictEqual(run("I18n.t('nav.inbox')"), "Inbox");
      assert.deepStrictEqual(fetched, [], "English needs no fetch");
      run("S.settings.language = 'de'; render();");
      assert.strictEqual(run("I18n.lang"), "de", "switches at once");
      assert.strictEqual(run("I18n.t('nav.inbox')"), "Inbox", "falls back to English until the catalogue arrives");
      await run("I18nX.fetching.de");
      assert.deepStrictEqual(fetched, ["locales/de.json"]);
      assert.strictEqual(run("I18n.t('nav.inbox')"), "Eingang", "German after the fetch");
      assert.ok(renders >= 2, "re-rendered after the catalogue arrived");
      run("S.settings.language = 'fr'; render(); S.settings.language = 'de'; render();");
      await run("I18nX.fetching.fr");
      assert.deepStrictEqual(fetched, ["locales/de.json", "locales/fr.json"], "each language is fetched once");
      assert.strictEqual(run("I18n.t('nav.today')"), "Heute");
      // a missing file keeps English and does not throw
      run("I18nX.CODES.push('xx'); I18n.register('xx', {}); S.settings.language = 'xx'; render();");
      assert.strictEqual(await run("I18nX.fetching.xx"), null);
      assert.strictEqual(run("I18n.t('nav.inbox')"), "Inbox");
      assert.ok(warns.some(w => /locales\/xx\.json/.test(w)), "the failed fetch is reported once in the console");
    });

    /* IX-B3: the artifact copy never fetches: every catalogue is already there. */
    await T("IX-B3 the artifact copy works without fetch", () => {
      const ctx = vm.createContext({ console, Intl, Promise, navigator: { language: "en-US", languages: ["en-US"] } });
      vm.runInContext(fs.readFileSync(path.join(ROOT, "js/i18n.js"), "utf8"), ctx);
      vm.runInContext("var S = { settings: { language: 'auto' } }; function render() {}", ctx);
      vm.runInContext(fs.readFileSync(path.join(ROOT, "js/i18n-extra.js"), "utf8"), ctx);
      vm.runInContext("S.settings.language = 'es'; render();", ctx);
      assert.strictEqual(vm.runInContext("I18n.t('nav.today')", ctx), "Hoy");
      assert.strictEqual(vm.runInContext("typeof fetch", ctx), "undefined");
    });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(fails.length ? `\n${fails.length} failed, ${n} passed` : `i18n-extra.build.test.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
