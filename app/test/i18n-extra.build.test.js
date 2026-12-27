/* Interface languages in the browser builds (scripts/build-web.js): every page loads locales/<code>.json on demand
   (wave 11: the plain app/index.html / artifact no longer embeds the catalogues either; where it cannot fetch its own files
   it loads the generated locales/<code>.js). The builds fetch only and ship the JSON files.
   Run: node test/i18n-extra.build.test.js */
"use strict";
// js/core/ui-base.js's render(): Hooks "render:before" / "render:after" around the body (js/i18n/languages.js listens)
const UI_BASE = "var H = {}; var Hooks = { on: (k, f) => { (H[k] = H[k] || []).push(f); }, emit: k => (H[k] || []).forEach(f => { try { f(); } catch (e) { console.error(e); } }) }; function invalidateHeader() {} ";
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

    /* IX-B1: the builds ship a small js/i18n/languages.js (fetch only) plus one JSON file per language; the plain page's copy is
       small too and adds the locales/<code>.js fallback. (Updated in wave 11: the plain page used to keep the embedded copy.) */
    await T("IX-B1 builds load locales/*.json on demand; the page embeds no catalogue", () => {
      const art = path.join(ROOT, "js/i18n/languages.js");
      const artSrc = fs.readFileSync(art, "utf8");
      assert.ok(!/CATS\.__keys\s*=/.test(artSrc) && /CATS\.__script = true/.test(artSrc), "the page copy embeds nothing and can fall back to locales/<code>.js");
      assert.ok(kb(art) < 80, `page i18n-extra.js is ${kb(art)} KB`);
      for (const t of Object.keys(outs)) {
        const f = path.join(outs[t], "js/i18n/languages.js"); const src = fs.readFileSync(f, "utf8");
        assert.ok(!/CATS\.__keys\s*=/.test(src) && !/CATS\["/.test(src), t + ": no embedded catalogue left");
        assert.ok(/CATS\.__fetch = true/.test(src) && !/__script = true/.test(src), t + ": fetch mode on, no script fallback");
        assert.ok(kb(f) < 80, `${t}: i18n-extra.js is ${kb(f)} KB`);
        for (const c of ["en"].concat(Embed.CODES)) assert.ok(fs.existsSync(path.join(outs[t], "locales", c + ".json")), `${t}: locales/${c}.json`);
        assert.ok(!fs.readdirSync(path.join(outs[t], "locales")).some(x => x.endsWith(".js")), t + ": the locales/<code>.js fallbacks are not shipped");
        assert.strictEqual(src, require("../../scripts/strip-comments.js").strip(Embed.strip(artSrc)), t + ": everything but the catalogue block (and the comments every build strips) is unchanged");
      }
      const sw = fs.readFileSync(path.join(outs.pwa, "sw.js"), "utf8");
      const lazy = JSON.parse(sw.match(/const LAZY = (\{.*\});/)[1]), shell = JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]);
      for (const c of Embed.CODES) assert.ok(lazy["locales/" + c + ".json"] && !shell.includes("./locales/" + c + ".json"), "PWA caches locales/" + c + ".json on first use (offline from then on), not at install");
      console.log(`  note: js/i18n/languages.js page ${kb(art)} KB, builds ${kb(path.join(outs.web, "js/i18n/languages.js"))} KB`);
    });

    /* IX-B2: in a build, choosing a language fetches its JSON once, registers it and re-renders; English never fetches. */
    await T("IX-B2 a build loads a language on demand and re-renders", async () => {
      const dir = outs.web; const fetched = []; let renders = 0;
      const warns = [];
      const ctx = vm.createContext({ console: Object.assign({}, console, { warn: (...a) => warns.push(a.join(" ")) }), Intl, Promise, setTimeout, navigator: { language: "en-US", languages: ["en-US"] } });
      ctx.fetch = async url => { fetched.push(url); const f = path.join(dir, url); if (!fs.existsSync(f)) return { ok: false, status: 404 }; const txt = fs.readFileSync(f, "utf8"); return { ok: true, status: 200, json: async () => JSON.parse(txt) }; };
      ctx.__render = () => { renders++; };
      vm.runInContext(fs.readFileSync(path.join(dir, "js/i18n/i18n.js"), "utf8"), ctx, { filename: "i18n.js" });
      vm.runInContext(UI_BASE + "var S = { settings: { language: 'auto' }, route: 'inbox' }; function render() { Hooks.emit('render:before'); __render(); Hooks.emit('render:after'); }", ctx);
      vm.runInContext(fs.readFileSync(path.join(dir, "js/i18n/languages.js"), "utf8"), ctx, { filename: "i18n-extra.js" });
      vm.runInContext("var I18nX = Languages;", ctx); // the page's alias (js/core/legacy-globals.js) is not loaded here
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

    /* IX-B3: the plain page (the artifact) fetches its published locales/<code>.json; where fetch fails it loads the
       generated locales/<code>.js with a script tag; English needs neither, only its own whole catalogue (js/i18n/i18n-en.js,
       one script, run when start-up asks). (Updated in wave 11: it used to embed them.) */
    await T("IX-B3 the plain page loads a language by fetch, else by script", async () => {
      const mk = fetchImpl => {
        const fetched = [], scripts = [];
        const ctx = vm.createContext({ console: Object.assign({}, console, { warn: () => {}, error: () => {} /* no DOM here for translateLiterals() */ }), Intl, Promise, setTimeout, navigator: { language: "en-US", languages: ["en-US"] }, location: { protocol: "https:" } });
        ctx.window = ctx;
        ctx.document = { querySelectorAll: () => [], head: { appendChild: el => { scripts.push(el.src); setTimeout(() => { try { vm.runInContext(fs.readFileSync(path.join(ROOT, el.src), "utf8"), ctx); el.onload(); } catch (e) { el.onerror(e); } }, 0); } }, createElement: () => ({}) };
        if (fetchImpl) ctx.fetch = async url => { fetched.push(url); return fetchImpl(url); };
        vm.runInContext(fs.readFileSync(path.join(ROOT, "js/i18n/i18n.js"), "utf8"), ctx);
        vm.runInContext(UI_BASE + "var S = { settings: { language: 'auto' } }; function render() { Hooks.emit('render:before'); Hooks.emit('render:after'); }", ctx);
        vm.runInContext(fs.readFileSync(path.join(ROOT, "js/i18n/languages.js"), "utf8"), ctx);
        vm.runInContext("var I18nX = Languages;", ctx); // as above
        // the whole English catalogue (js/i18n/i18n-en.js) is one script the page always runs at start; the rest are languages
        return { run: c => vm.runInContext(c, ctx), fetched, scripts, langs: () => scripts.filter(s => s !== "js/i18n/i18n-en.js") };
      };
      const ok = url => { const txt = fs.readFileSync(path.join(ROOT, url), "utf8"); return { ok: true, status: 200, json: async () => JSON.parse(txt) }; };
      let a = mk(ok);
      assert.strictEqual(a.run("I18n.t('nav.today')"), "Today"); assert.deepStrictEqual(a.fetched, [], "English fetches nothing");
      assert.ok(await a.run("I18n.whenFull(2000)") && a.run("I18n.t('sync.devices', { count: 2 })") === "2 devices", "asked for (core.js initBackend does), English runs its whole catalogue");
      assert.deepStrictEqual(a.scripts, ["js/i18n/i18n-en.js"], "one script, once");
      a.run("S.settings.language = 'es'; render();"); await a.run("I18nX.fetching.es");
      assert.strictEqual(a.run("I18n.t('nav.today')"), "Hoy"); assert.deepStrictEqual(a.fetched, ["locales/es.json"]); assert.deepStrictEqual(a.langs(), []);
      a = mk(async () => { throw new TypeError("Failed to fetch"); });
      a.run("S.settings.language = 'de'; render();"); await a.run("I18nX.fetching.de");
      assert.strictEqual(a.run("I18n.t('nav.inbox')"), "Eingang", "fetch refused → locales/de.js"); assert.deepStrictEqual(a.langs(), ["locales/de.js"]);
      a = mk(null); // no fetch at all
      assert.strictEqual(await a.run("S.settings.language = 'fr'; I18nX.preload()"), "fr", "preload waits for the catalogue");
      assert.strictEqual(a.run("render(); I18n.t('nav.inbox')"), "Boîte de réception", "the first render after start-up is French"); assert.deepStrictEqual(a.langs(), ["locales/fr.js"]);
    });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(fails.length ? `\n${fails.length} failed, ${n} passed` : `i18n-extra.build.test.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
