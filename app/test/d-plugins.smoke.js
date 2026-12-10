/* Plug-ins as a Features switch and the whiteboard's Share button (package d-plugins), ids DPL-xx.
 *   DPL-01 default profile: Features → Plug-ins is on, the group loads when the browser is idle, the plug-in Settings
 *          sections show under Integrations in their old relative order, and the palette / task menu stubs are in place
 *   DPL-02 an installed, enabled plug-in starts at start-up (the group loads as soon as Trellis is ready, without waiting for
 *          idle) with the whole API (trellis.view, trellis.tags, trellis.ui, trellis.hooks, trellis.tasks.page: every
 *          PLUGIN_BOOT part, the hook code last); its command reaches the palette and runs; completing a task reaches it
 *   DPL-03 featPlugins off: no plug-in script is requested, OrgPlugins is undefined, the installed plug-in does not run, the
 *          plug-in Settings sections, palette and task-menu commands are hidden, and completing a task, opening the task
 *          menu and the palette, Settings → Integrations and a render pass throw nothing
 *   DPL-04 turning the switch on in Features loads the group without a reload and starts the allowed plug-ins
 *   DPL-05 bug: the whiteboard's Share button shows only while Publishing (featPublish) is on
 * Run: node app/test/d-plugins.smoke.js (ONLY=DPL-02 runs one). Network is blocked. */
"use strict";
const { browserType: chromium, onLoad, appPath, bundled } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const FILES = ["js/integrations/plugin-runner.js", "js/integrations/plugins-api.js", "js/integrations/plugin-api-folders.js", "js/integrations/plugin-commands.js", "js/integrations/plugin-objects.js", "js/integrations/plugin-packages.js"];
/* A plug-in that reports which API parts its frame has, registers a command and logs completions to its own frame. */
const CODE = `const t = trellis; const parts = [typeof t.view, typeof t.tags, typeof t.ui, typeof t.hooks, typeof t.tasks.page, typeof t.folders].join(",");
t.command("dpl-hello", "DPL hello", () => t.toast("hello from DPL " + parts));
t.on("taskCompleted", x => { document.body.textContent = "done:" + x.title; });
t.toast("DPL started " + parts);`;
const PLG = JSON.stringify({ enabled: true, list: [{ id: "dpl", name: "DPL", code: CODE, on: true }] });
/* A profile (and the device's plug-ins) stored before the page loads */
const init = ([settings, pages, plg]) => { try { if (settings) localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: pages || {}, settings })); if (plg) localStorage.setItem("trellis-plugins-v1", plg); } catch (e) {} };

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    p.loaded = []; await onLoad(p, u => { const r = appPath(u); if (r) p.loaded.push(r); });
    await p.route(/^https?:\/\//, r => r.abort());
    await p.addInitScript(init, [o.settings || null, o.pages || null, o.plugins || null]);
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    const idle = () => ev(() => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(() => setTimeout(r, 50), { timeout: 3000 }) : setTimeout(r, 300))));
    await fn({ p, ok, ev, wait, idle });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
/* through bundled(): in a bundled build (TRELLIS_APP_DIR) a file counts as requested when the bundle that holds it is */
const requested = p => FILES.filter(f => p.loaded.includes(bundled(f)));
const toasts = ev => ev(() => [...document.querySelectorAll("#toasts .toast, .toast")].map(e => e.textContent).join(" | "));

(async () => {
  browser = await chromium.launch();

  await T("DPL-01", async ({ p, ok, ev, wait, idle }) => {
    ok(await ev(() => Lazy.on("plugins") && Lazy.list().find(g => g.id === "plugins").key === "featPlugins"), "Features → Plug-ins (featPlugins) is on by default");
    await idle(); await wait(800);
    ok(await ev(() => Lazy.loaded("plugins") && typeof OrgPlugins === "object" && typeof W9D.modelFields === "function"), "with plug-ins not allowed on this device the group loads when the browser is idle");
    ok(requested(p).length === FILES.length, "all six files, once: " + requested(p).join(", "));
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-plugins", { timeout: 10000 });
    ok(await ev(() => document.querySelector("#cho-F-plugins").checked && /Plug-ins/.test(document.querySelector('[data-cho="F-plugins"]').textContent)), "the Features page shows the Plug-ins switch, on");
    await ev(() => typeof closeModal === "function" && closeModal());
    await ev(() => go("settings/integrations")); await wait(900);
    const text = await ev(() => document.querySelector("#viewBody").textContent);
    const at = ["Allow plugins on this device", "Plug-in sharing and API", "Plug-in commands", "Plug-in catalogue", "Install plug-ins"].map(s => text.indexOf(s));
    ok(at.every(i => i >= 0) && at.every((i, k) => !k || i > at[k - 1]), "Settings → Integrations shows the five plug-in sections in their old order: " + at);
    ok(await ev(() => SETTINGS_CATEGORY_OF["w7d-plgcmd"] === "integrations" && SETTINGS_CATEGORY_OF["w10i-plg"] === "integrations" && SETTINGS_CATEGORY_OF["w7d-catalog"] === "integrations"), "the sections are filed under Integrations before the group loads");
  });

  await T("DPL-02", async ({ p, ok, ev, wait }) => {
    await p.waitForFunction(() => window.OrgPlugins && OrgPlugins.running.dpl, null, { timeout: 5000 });
    ok(await ev(() => Lazy.loaded("plugins")), "plug-ins allowed on this device: the group loads at start-up (eagerWhen), not at idle");
    await p.waitForFunction(() => /DPL started/.test([...document.querySelectorAll(".toast")].map(e => e.textContent).join(" ")), null, { timeout: 5000 });
    ok(/DPL started object,object,object,object,function,object/.test(await toasts(ev)), "the plug-in started at start-up with the whole API (view, tags, ui, hooks, tasks.page, folders): " + await toasts(ev));
    ok(await ev(() => { const s = OrgPlugins.running.dpl.frame.srcdoc; const at = k => s.indexOf(k); return at("t.projects.add=") > 0 && at("t.projects.add=") < at("T.hooks=") && at("T.hooks=") < at("dpl-hello"); }), "PLUGIN_BOOT order as before: the wider API, then the hook code, then the plug-in");
    await p.waitForFunction(() => (OrgPlugins.running.dpl.commands || []).length === 1, null, { timeout: 5000 });
    ok(await ev(() => PAL_EXTRA.some(x => x.w7d && x.label === "DPL hello")), "its command is in the command palette");
    await ev(() => PAL_EXTRA.find(x => x.label === "DPL hello").run());
    await p.waitForFunction(() => /hello from DPL/.test([...document.querySelectorAll(".toast")].map(e => e.textContent).join(" ")), null, { timeout: 5000 });
    ok(true, "running it from the palette reaches the plug-in");
    await ev(() => { const t = createTask({ title: "Plugged task", status: "next" }); completeTask(t.id); });
    ok(await ev(() => !!OrgPlugins.running.dpl), "completing a task while it runs throws nothing");
  }, { plugins: PLG });

  await T("DPL-03", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await wait(1200);
    ok(requested(p).length === 0 && (await ev(() => typeof OrgPlugins === "undefined" && !Lazy.loaded("plugins") && !document.querySelector("#oxPluginHost iframe"))), "off: no plug-in script is requested and the installed plug-in does not run");
    ok(await ev(() => !PAL_EXTRA.some(x => x.w7d)), "no plug-in commands in the palette");
    const tid = await ev(() => { const t = createTask({ title: "Off task", status: "next" }); return t.id; });
    ok(await ev(id => { completeTask(id); return S.tasks[id].status === "done"; }, tid), "completing a task works (the COMPLETE_HOOKS stub does nothing)");
    ok(await ev(() => typeof taskMenuExtrasHTML === "function" && typeof taskMenuExtrasHTML(Object.values(S.tasks)[0], (a, b) => b) === "string"), "the task menu stub draws nothing and throws nothing");
    await ev(() => go("settings/integrations")); await wait(900);
    const text = await ev(() => document.querySelector("#viewBody").textContent);
    ok(!/Allow plugins on this device|Plug-in sharing and API|Plug-in commands|Plug-in catalogue|Install plug-ins/.test(text), "Settings → Integrations hides the plug-in sections");
    ok(requested(p).length === 0, "and opening it loads nothing");
    await ev(() => { go("inbox"); renderBody(); }); await wait(300);
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-plugins", { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#cho-F-plugins").checked), "the Features switch shows off");
  }, { settings: { featPlugins: false }, plugins: PLG });

  await T("DPL-04", async ({ p, ok, ev, wait }) => {
    await wait(600);
    ok(await ev(() => typeof OrgPlugins === "undefined"), "off at start");
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-plugins", { timeout: 10000 });
    await p.click("#cho-F-plugins");
    await p.waitForFunction(() => window.OrgPlugins && OrgPlugins.running.dpl, null, { timeout: 10000 });
    ok(await ev(() => S.settings.featPlugins === true && Lazy.loaded("plugins")), "turning it on saves featPlugins and loads the group without a reload");
    ok(requested(p).length === FILES.length, "every plug-in file, once");
  }, { settings: { featPlugins: false }, plugins: PLG });

  const BOARD = { wb1: { id: "wb1", title: "Plan board", body: "", mode: "edgeless", edgeless: [{ id: "s1", type: "shape", kind: "rect", x: 10, y: 10, w: 80, h: 40, z: "a0", text: "Kick-off" }], createdAt: "2026-01-01T09:00", updatedAt: "2026-01-01T09:00" } };
  for (const pub of [false, true]) {
    await T("DPL-05", async ({ p, ok, ev }) => {
      await ev(() => go("page-wb1")); await p.waitForSelector("#viewBody .edg", { timeout: 10000 }); await p.waitForTimeout(300);
      const n = await ev(() => document.querySelectorAll('#viewBody .edg [data-act="dxp-open"]').length);
      ok(pub ? n === 1 : n === 0, `Publishing ${pub ? "on: the board shows its Share button" : "off: the board has no Share button"} (${n})`);
      if (!pub) ok(!(await ev(() => /Share and publish/.test(document.querySelector("#viewBody").innerHTML))), "and no other publish entry on the board");
    }, { settings: { featPublish: pub }, pages: BOARD });
  }

  await browser.close();
  if (fails.length) { console.log(`d-plugins smoke: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exit(1); }
  console.log(`d-plugins smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
