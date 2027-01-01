/* Lazy groups (js/core/ui-base.js Lazy; CONTRACT.md section 5 "Lazy groups"), ids LZ-xx: files load in order and once,
 * settings decide what loads at start-up, idle or on a settings change, stubs load on first use, failures can be retried.
 * LZ-11: js/core/html-tag.js loads before a group's files. Uses app/test/fixtures/lazy-a.js and lazy-b.js as a test group. Run: node app/test/lazy.smoke.js (ONLY=LZ-03 runs one) */
"use strict";
const { browserType: chromium, appPath, appUrl, serveApp } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const fs = require("fs");
const path = require("path");
let base = ""; // the app over http on 127.0.0.1: WebKit lets no test answer a script of a file:// page
const FIX = ["js/test-fixtures/lazy-a.js", "js/test-fixtures/lazy-b.js"];
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    p.loaded = []; p.on("request", r => { const f = appPath(r.url(), base); if (f) p.loaded.push(f); });
    await p.route(/^https?:\/\/(?!127\.0\.0\.1:)/, r => r.abort());
    // the page loads scripts from the app's own folders only (js/security/no-code.js), so the fixtures answer under js/
    await p.route(/\/js\/test-fixtures\//, r => { const f = path.join(__dirname, "fixtures", path.basename(new URL(r.request().url()).pathname)); return fs.existsSync(f) ? r.fulfill({ path: f, contentType: "text/javascript" }) : r.abort(); });
    if (o.init) await p.addInitScript(o.init);
    await p.goto(base + "/index.html#inbox"); await ready(p);
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    await fn({ p, ok, ev, wait });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
const tags = (ev, f) => ev(f => document.querySelectorAll(`script[src="${f}"]`).length, f);

(async () => {
  browser = await chromium.launch(); base = appUrl() || "http://127.0.0.1:" + (await serveApp(path.resolve(__dirname, ".."))).address().port;

  await T("LZ-01", async ({ ok, ev }) => {
    await ev(f => Lazy.group("lzt", { files: f }), FIX);
    ok(!(await ev(() => Lazy.loaded("lzt"))), "a group without eager does not load by itself");
    await ev(() => Promise.all([Lazy.load("lzt"), Lazy.load("lzt")]));
    await ev(() => Lazy.load("lzt"));
    ok(JSON.stringify(await ev(() => window.__lzOrder)) === '["a","b"]', "files load in the order given, each once");
    ok((await tags(ev, FIX[0])) === 1 && (await tags(ev, FIX[1])) === 1 && (await ev(() => window.__lzRuns)) === 1, "one script tag per file, run once");
    ok(await ev(() => Lazy.loaded("lzt")), "loaded() after load");
    ok(await ev(() => Lazy.load("nope").then(() => false, e => /no group/.test(e.message))), "an unknown group rejects");
  });

  await T("LZ-02", async ({ ok, ev, wait }) => {
    await ev(f => { Lazy.group("lzoff", { files: [f[0]], key: "lzTestOn", def: () => false, eager: "boot" }); Lazy.group("lzidle", { files: [f[1]], def: () => true, eager: "idle" }); }, FIX);
    await wait(600);
    ok(!(await ev(() => Lazy.loaded("lzoff"))) && (await tags(ev, FIX[0])) === 0, "a group whose setting is off does not load");
    ok(await ev(() => Lazy.loaded("lzidle")), "an on group with eager idle loads when the browser is idle");
    ok(!(await ev(() => Lazy.on("lzoff"))) && (await ev(() => Lazy.on("lzidle"))), "on() follows the key, then def()");
    await ev(() => { S.settings.lzTestOn = true; saveSettings(); }); await wait(300);
    ok(await ev(() => Lazy.loaded("lzoff")), "turning the setting on loads the group at once (settings:saved), without a reload");
    await ev(() => { S.settings.lzTestOn = false; saveSettings(); });
    ok(await ev(() => Lazy.loaded("lzoff") && !Lazy.on("lzoff")), "turning it off keeps what is loaded until the next start");
  });

  await T("LZ-03", async ({ ok, ev, wait }) => {
    await ev(f => { Lazy.group("lzs", { files: f }); Lazy.act("lzs", "lz-t"); }, FIX);
    ok(!(await ev(() => Lazy.loaded("lzs"))), "registering stubs loads nothing");
    await ev(() => ACT["lz-t"](null, null, { v: "first" })); await wait(300);
    ok((await ev(() => window.__lzActed)) === "first", "an action stub loads the group and runs the real action with the same arguments");
    await ev(() => ACT["lz-t"](null, null, { v: "second" }));
    ok((await ev(() => window.__lzActed)) === "second" && (await ev(() => window.__lzRuns)) === 1, "after the load the real action runs directly; the files ran once");
  });

  await T("LZ-04", async ({ ok, ev, p }) => {
    await ev(f => { Lazy.group("lzb", { files: f }); Lazy.body("lzb", "lz-k"); ROUTES.push(r => (r === "lzk" ? { kind: "lz-k", title: "LZ" } : null)); }, FIX);
    await ev(() => go("lzk"));
    ok(/Loading/.test(await ev(() => document.querySelector("#viewBody").textContent)) || !!(await p.$("#lz-real")), "a body stub shows Loading… first");
    await p.waitForSelector("#lz-real", { timeout: 5000 });
    ok(true, "then the group's own body replaces it");
  });

  await T("LZ-05", async ({ ok, ev, wait }) => {
    await ev(f => {
      Lazy.group("lzset", { files: f, key: "lzSetOn" });
      Lazy.settings("lzset", { id: "lz-sec", title: () => "LZ section", html: () => LZFIX.settingsHTML() });
      Lazy.nav("lzset", { group: "extras", route: "lzk", label: "LZ nav", icon: "chart" });
    }, FIX);
    await ev(() => { S.settings.lzSetOn = false; saveSettings(); renderSide(); });
    ok(!(await ev(() => !!document.querySelector('#side [data-route="lzk"], #side [href="#lzk"]'))) && !(await ev(() => /LZ nav/.test(document.querySelector("#side").textContent))), "a nav item of an off group is hidden");
    await ev(() => go("settings")); await wait(400);
    ok(!(await ev(() => /LZ section/.test(document.body.textContent))), "a settings section of an off group is hidden");
    ok(!(await ev(() => Lazy.loaded("lzset"))), "and nothing loaded");
    await ev(() => { S.settings.lzSetOn = true; saveSettings(); renderSide(); });
    ok(await ev(() => /LZ nav/.test(document.querySelector("#side").textContent)), "the nav item shows once the group is on");
    await ev(() => go("settings")); await wait(300); await ev(() => go("settings")); await wait(600);
    ok(await ev(() => !!document.querySelector("#lz-set")), "the settings section loads the group and shows its real content");
  });

  await T("LZ-06", async ({ ok, ev, wait }) => {
    await ev(() => { Lazy.group("lzbad", { files: ["js/test-fixtures/lazy-missing.js"] }); Lazy.act("lzbad", "lz-bad"); });
    ok(await ev(() => Lazy.load("lzbad").then(() => false, () => true)), "a missing file rejects");
    ok(!(await ev(() => Lazy.loaded("lzbad"))) && (await ev(() => !document.querySelector(`link[data-lz][href="js/test-fixtures/lazy-missing.js"]`))), "the group is not marked loaded and its download hint is gone");
    await ev(() => ACT["lz-bad"]()); await wait(300);
    ok(/didn't load/.test(await ev(() => document.body.innerText)), "an action stub that fails says so (om.loadFail)");
    await ev(() => { Lazy.list().find(g => g.id === "lzbad").files = ["js/test-fixtures/lazy-a.js"]; });
    ok(await ev(() => Lazy.load("lzbad").then(() => true, () => false)), "a failed load can be retried");
  });

  await T("LZ-07", async ({ ok, ev }) => {
    await ev(f => { Lazy.group("lza1", { files: [f[0]] }); Lazy.group("lza2", { files: [f[1]] }); }, FIX);
    await ev(() => Lazy.loadAll());
    ok(await ev(() => Lazy.list().every(g => Lazy.loaded(g.id))), "loadAll() loads every group");
    ok(await ev(() => lzJS("review/contexts-step").then(() => lzSrc("js/review/contexts-step.js")).then(() => document.querySelectorAll(`script[src="${(window.TRELLIS_BUNDLES || {})["js/review/contexts-step.js"] || "js/review/contexts-step.js"}"]`).length === 1)), "lzJS and Lazy share one memo per file (its bundle's, in a build)");
  });

  await T("LZ-08", async ({ ok, ev, wait }) => {
    await ev(f => {
      Lazy.group("lzw-off", { files: [f[0]], key: "lzWOn", def: () => false, eagerWhen: () => true });
      Lazy.group("lzw-yes", { files: [f[1]], eagerWhen: s => s.lzW === 1 });
      Lazy.group("lzw-err", { files: [f[1]], eagerWhen: () => { throw Error("x"); } });
    }, FIX);
    await wait(400);
    ok(!(await ev(() => Lazy.loaded("lzw-off"))) && (await tags(ev, FIX[0])) === 0, "eagerWhen true does not load a group whose feature is off");
    ok(!(await ev(() => Lazy.loaded("lzw-yes"))) && (await tags(ev, FIX[1])) === 0, "eagerWhen false leaves the group to first use");
    await ev(() => { S.settings.lzW = 1; saveSettings(); }); await wait(400);
    ok(await ev(() => Lazy.loaded("lzw-yes")), "once eagerWhen returns true (checked on settings:saved) the group loads");
    ok(!(await ev(() => Lazy.loaded("lzw-err"))), "an eagerWhen that throws counts as false");
    await ev(f => Lazy.group("lzw-now", { files: [f[1]], eagerWhen: () => true }), FIX); await wait(300);
    ok(await ev(() => Lazy.loaded("lzw-now")), "a group whose eagerWhen is true at start loads at once (boot)");
  });

  await T("LZ-09", async ({ ok, ev, wait }) => {
    await ev(f => {
      S.settings.lzLOn = false;
      Lazy.group("lzl", { files: f, key: "lzLOn" });
      lazyLayer("lzl", "lz:sync", (args, inner) => inner(args) + "+L", () => { window.__lzAfter = (window.__lzAfter || 0) + 1; });
    }, FIX);
    const run = () => ev(() => Layers.run("lz:sync", x => x, ["x"]));
    ok((await run()) === "x" && !(await ev(() => Lazy.loaded("lzl"))), "off: the layer passes through and loads nothing");
    await ev(() => { S.settings.lzLOn = true; });
    ok((await run()) === "x", "on but not loaded: passes through now (synchronous points)");
    await wait(400);
    ok((await ev(() => Lazy.loaded("lzl") && window.__lzAfter)) === 1, "the group loads, then after() runs once");
    ok((await run()) === "x+L", "loaded: the layer's own fn runs at the stub's place");
    await ev(f => { Lazy.group("lzl2", { files: [f[1]] }); lazyLayer("lzl2", "lz:wait", (args, inner) => "P" + inner(args)); }, FIX);
    ok((await ev(() => Layers.run("lz:wait", x => x, ["y"]))) === "Py", "without after: the layer loads the group, then runs (a Promise)");
  });

  await T("LZ-10", async ({ ok, ev }) => {
    await ev(f => { Lazy.group("lzdep", { files: [f[0]] }); Lazy.group("lzneed", { files: [f[1]], needs: ["lzdep"] }); }, FIX);
    await ev(() => Lazy.load("lzneed"));
    ok(JSON.stringify(await ev(() => window.__lzOrder)) === '["a","b"]' && (await ev(() => Lazy.loaded("lzdep") && Lazy.loaded("lzneed"))), "a group's needs load first, then its own files");
    await ev(f => { Lazy.group("lzpar", { files: [f[1], f[0]] }); }, ["js/test-fixtures/lazy-c.js", "js/test-fixtures/lazy-d.js"]);
    const hinted = await ev(() => { const p = Lazy.load("lzpar"); const h = [...document.querySelectorAll(`link[data-lz][href^="js/test-fixtures/"]`)].map(l => l.getAttribute("href")); return p.then(() => h); });
    ok(JSON.stringify(hinted) === '["js/test-fixtures/lazy-d.js","js/test-fixtures/lazy-c.js"]', "every file of the group is asked for up front (download hints, in order): " + JSON.stringify(hinted));
    ok(JSON.stringify(await ev(() => window.__lzOrder)) === '["a","b","d","c"]' && (await ev(() => !document.querySelector(`link[data-lz][href^="js/test-fixtures/"]`))), "then they run in the listed order and the hints go");
  });

  await T("LZ-11", async ({ ok, ev }) => { // js/core/html-tag.js before any group's files, so they can use the html tag
    await ev(f => Lazy.group("lztag", { files: [f] }), FIX[0]);
    await ev(() => Lazy.load("lztag"));
    // the tag's own file, or in a bundled build the bundle it is in (window.TRELLIS_BUNDLES, scripts/bundle.js)
    const [srcs, want] = await ev(() => [[...document.scripts].map(x => x.getAttribute("src") || ""), (window.TRELLIS_BUNDLES || {})["js/core/html-tag.js"] || "js/core/html-tag.js"]);
    const tag = srcs.findIndex(x => x === want || x.endsWith("/" + want)), a = srcs.indexOf(FIX[0]);
    ok(tag >= 0 && a > tag && (await ev(() => typeof HtmlTag === "object" && typeof HtmlTag.html === "function")), "a group's files load after the html tag: " + JSON.stringify([tag, a]));
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
