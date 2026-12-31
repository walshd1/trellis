/* The AI Features switch (js/settings/ai-switch.js, Features → AI, featAI; the "ai" Lazy group = the js/ai/ folder; CONTRACT.md
 * section 5 "Lazy groups"), ids DAI-xx. On (the default): no js/ai/ file is a start-up script, the group loads when idle, and
 * the first use works without Lazy.loadAll (the chat page, Settings → AI, the AI overview in search, Ask AI in the slash menu,
 * the drawer's AI button and meeting notes). Off: no js/ai/ file is requested, no errors across the main pages, and every AI
 * entry point is hidden while the theme files and mentions (moved out of js/ai/ai-writer.js) keep working.
 * Run: node app/test/ai-switch.smoke.js (ONLY=DAI-03 runs one) */
"use strict";
const { browserType: chromium, onLoad, appPath, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const APP = "file://" + path.join(ROOT, "index.html");
const AI_FILES = ["js/ai/speech-and-suggestions.js", "js/ai/dictation.js", "js/ai/ai-writer.js", "js/ai/copilot.js", "js/ai/ramble.js", "js/ai/chat.js", "js/ai/voice-capture.js",
  "js/ai/ai-build.js", "js/ai/ai-canvas.js", "js/ai/ai-context.js", "js/ai/stt-offline.js", "js/ai/stt-local.js", "js/ai/stt-native.js", "js/ai/stt-whisper-worker.js"];
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
/* A profile stored before the page loads (the plain page keeps its data in localStorage) */
const profile = ([s]) => { try { if (!sessionStorage.getItem("dai-set")) { sessionStorage.setItem("dai-set", "1"); localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: {}, settings: s })); } } catch (e) {} };

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.cons = [];
    p.on("pageerror", e => p.errs.push(e.message));
    p.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::|CORS request did not succeed/.test(m.text())) p.cons.push(m.text()); });
    p.loaded = []; await onLoad(p, u => { const r = appPath(u); if (r) p.loaded.push(r); });
    await p.route(/^https?:\/\//, r => r.abort());
    if (o.settings) await p.addInitScript(profile, [o.settings]);
    if (o.noIdle) await p.addInitScript(() => { window.requestIdleCallback = () => 0; }); // only first use loads the group
    await p.goto(APP + "#inbox"); await ready(p);
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    const idle = () => ev(() => new Promise(r => setTimeout(r, 400)));
    await fn({ p, ok, ev, wait, idle });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
    ok(p.cons.length === 0, "no console errors" + (p.cons.length ? ": " + p.cons.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
const aiReq = p => p.loaded.filter(f => f.startsWith("js/ai/") || /^b\/(lz-ai[.-]|f-js-ai-)/.test(f)); // a bundled build loads the group's bundle(s)
/* Visit the main pages, a search, a task drawer and a page; returns nothing (errors are caught by T) */
async function tour(ev, wait) {
  for (const r of ["inbox", "today", "upcoming", "next", "projects", "mentions", "settings", "settings/appearance", "settings/quickadd", "settings/choices"]) { await ev(r => go(r), r); await wait(120); }
  await ev(() => { S.search = "milk"; renderBody(); }); await wait(150); await ev(() => { S.search = ""; go("inbox"); });
  await ev(() => { const t = createTask({ title: "Buy milk for the weekend", status: "next", notes: "Some notes" }); openDrawer(t.id); }); await wait(250);
  await ev(() => { const pg = AFP.create({ title: "Plan", body: "Hello" }); go("page-" + pg.id); }); await wait(400);
}

(async () => {
  browser = await chromium.launch();
  console.log("ai-switch.smoke.js");

  await T("DAI-01", async ({ p, ok, ev }) => {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    ok(!/src="js\/ai\//.test(html) && !/href="js\/ai\//.test(html), "no js/ai/ file is a start-up script or preload of index.html");
    ok(await ev(() => { const g = Lazy.list().find(x => x.id === "ai"); return !!g && g.key === "featAI" && g.eager === "idle" && !!g.label && Lazy.on("ai"); }), "the ai group is a keyed, idle-loaded feature, on by default");
    await p.waitForFunction(() => Lazy.loaded("ai"), null, { timeout: 15000 });
    ok(await ev(() => typeof AFA.status === "function" && typeof AFA.ask === "function" && typeof W10A.persist === "function" && typeof DICT === "object" && typeof W9A.openRamble === "function"), "loaded when idle: AFA, W10A, DICT and Ramble are there");
    ok(await ev(() => !!document.querySelector('#side [data-route="ai-chat"]')), "the AI chat sidebar entry shows");
    await ev(() => go("settings")); await settle(p);
    ok(await ev(() => !!document.querySelector('.st-cats [data-route="settings/ai"]')), "Settings lists the AI category");
  });

  await T("DAI-02", async ({ p, ok, ev }) => {
    await settle(p);
    ok(!(await ev(() => Lazy.loaded("ai"))) && aiReq(p).length === 0, "without an idle moment the group is not loaded: " + aiReq(p).join(", "));
    ok(await ev(() => !!document.querySelector('#side [data-route="ai-chat"]')), "the AI chat entry shows before the load");
    await ev(() => go("ai-chat"));
    await p.waitForSelector("#viewBody .w10a-chatwrap .afa-chat-form", { timeout: 15000 });
    ok(await ev(() => Lazy.loaded("ai") && !!document.querySelector("#viewBody .w10a-chatwrap") && !!document.querySelector("#viewBody .aib-mode")), "first visit to the AI chat loads the group and draws the page with saved chats and Make changes");
  }, { noIdle: true });

  await T("DAI-03", async ({ p, ok, ev }) => {
    await ev(() => go("settings/ai")); await settle(p);
    await ev(() => new Promise(r => { const t0 = Date.now(); const k = () => (document.querySelector("#viewBody .afa-st") || Date.now() - t0 > 10000 ? r() : setTimeout(k, 100)); k(); }));
    ok(await ev(() => Lazy.loaded("ai") && !!document.querySelector("#viewBody .afa-st") && /Voice capture/.test(document.querySelector("#viewBody").textContent)), "first visit to Settings → AI loads the group and shows the AI provider and Voice capture sections");
  }, { noIdle: true });

  await T("DAI-04", async ({ p, ok, ev }) => {
    await ev(() => { createTask({ title: "Garden hose", status: "next" }); go("inbox"); S.search = "garden"; renderBody(); });
    await ev(() => new Promise(r => { const t0 = Date.now(); const k = () => (document.querySelector("#viewBody .afa-ov") || Date.now() - t0 > 10000 ? r() : setTimeout(k, 100)); k(); }));
    ok(await ev(() => !!document.querySelector("#viewBody .afa-ov")), "a search before the load gets the AI overview card once the group is in");
    await ev(() => { S.search = ""; go("inbox"); });
    ok(await ev(() => AFE._k.EXTRA_SLASH.some(x => x.id === "ask-ai" && (!x.when || x.when()))), "Ask AI is in the slash menu");
    ok(await ev(() => Lazy.loaded("ai") && typeof AFA.slashAsk === "function"), "and the group behind it is loaded");
    await ev(() => { const t = createTask({ title: "Write the report", status: "next", notes: "Draft" }); openDrawer(t.id); }); await settle(p);
    ok(await ev(() => !!document.querySelector("#drawer .afa-btn[data-act='afa-open']") && !!document.querySelector("#drawer .afa-meet")), "the drawer has the AI button on the notes heading and the meeting notes section");
    await ev(() => ACT["afa-open"]()); await settle(p);
    ok(await ev(() => !!document.querySelector("#modalWrap .afa-writer")), "the AI writer opens from the drawer");
    await ev(() => closeModal());
    ok(await ev(() => Plane.palAll().some(x => /Starter space/.test(typeof x.label === "function" ? x.label() : x.label))), "the Starter space (AI) palette row is listed");
  }, { noIdle: true });

  await T("DAI-05", async ({ p, ok, ev, wait }) => {
    await ev(() => new Promise(r => setTimeout(r, 1500)));
    ok(aiReq(p).length === 0, "with Features → AI off no js/ai/ file is requested: " + aiReq(p).join(", "));
    ok(await ev(() => !Lazy.on("ai") && !Lazy.loaded("ai") && typeof AFA.status === "undefined" && typeof DICT === "undefined" && typeof W10A.persist === "undefined"), "the group is off and none of its code ran");
    ok(await ev(() => !Lazy.on("docsai")), "Page AI tools are off with it");
    await tour(ev, wait);
    ok(aiReq(p).length === 0, "visiting the main pages, a search, a drawer and a page loads none: " + aiReq(p).join(", "));
  }, { settings: { featAI: false } });

  await T("DAI-06", async ({ p, ok, ev }) => {
    await ev(() => go("inbox")); await settle(p);
    ok(await ev(() => !document.querySelector('#side [data-route="ai-chat"]')), "no AI chat sidebar entry");
    ok(await ev(() => !routeMeta("ai-chat") || routeMeta("ai-chat").kind !== "afa-chat"), "the ai-chat route is not served");
    ok(await ev(() => !document.querySelector("#w9aRambleBtn, #qaForm .dict-btn, #w13cMic")), "no Ramble or microphone in quick add");
    await ev(() => go("settings")); await settle(p);
    ok(await ev(() => !document.querySelector('.st-cats [data-route="settings/ai"]')), "Settings has no AI category");
    await ev(() => go("settings/ai")); await settle(p);
    ok(await ev(() => !document.querySelector('#viewBody [data-sec="afa-ai"], #viewBody [data-sec="w10a-voice"], #viewBody [data-sec="ai"]')), "and none of its sections (AI provider, Voice capture, quick-add suggestions) even by address");
    await ev(() => { createTask({ title: "Garden hose", status: "next" }); go("inbox"); S.search = "garden"; renderBody(); }); await settle(p);
    ok(await ev(() => !document.querySelector("#viewBody .afa-ov")), "no AI overview in search");
    await ev(() => { S.search = ""; go("inbox"); const t = createTask({ title: "Write the report", status: "next", notes: "Draft" }); openDrawer(t.id); }); await settle(p);
    ok(await ev(() => !document.querySelector("#drawer .afa-btn, #drawer .afa-meet, #drawer #w9aCop, #drawer .ai-btn")), "the drawer has no AI button, meeting notes, copilot or AI breakdown");
    ok(await ev(() => !AFE._k.EXTRA_SLASH.some(x => /^(ask-ai|dxa-)/.test(x.id) && (!x.when || x.when()))), "no AI items in the slash menu");
    ok(await ev(() => !Plane.palAll().some(x => /Starter space/.test(typeof x.label === "function" ? x.label() : x.label))), "no Starter space (AI) palette row");
    await ev(() => { const pg = AFP.create({ title: "Plan", body: "Hello" }); go("page-" + pg.id); }); await settle(p);
    ok(await ev(() => !document.querySelector("#viewBody .afa-btn, #viewBody .dxa-btn")), "a page has no AI buttons");
    ok(await ev(() => typeof AFA.applyLook === "function" && typeof AFA.allMentions === "function"), "theme files and mentions stay (AFA.applyLook, allMentions)");
    await ev(() => go("settings/appearance")); await settle(p);
    ok(await ev(() => !!document.querySelector('#viewBody [data-act="afa-theme-export"]')), "Settings → Appearance still has the theme file buttons");
    ok(await ev(() => typeof AFA.importTheme === "function"), "and theme files can be imported (js/settings/theme-files-ui.js)");
    await ev(() => go("mentions")); await settle(p);
    ok(await ev(() => routeMeta("mentions").kind === "afa-mentions" && !!document.querySelector("#viewBody .filters")), "the Mentions page still works");
  }, { settings: { featAI: false } });

  await T("DAI-07", async ({ p, ok, ev }) => {
    await settle(p);
    ok(aiReq(p).length === 0, "off at start: nothing loaded");
    await ev(() => { S.settings.featAI = true; saveSettings(); Hooks.emit("settings:saved"); });
    await p.waitForFunction(() => Lazy.loaded("ai"), null, { timeout: 15000 });
    await settle(p);
    ok(await ev(() => typeof AFA.status === "function" && !!document.querySelector('#side [data-route="ai-chat"]')), "turning AI on loads it at once, without a reload, and the chat entry shows");
  }, { settings: { featAI: false } });

  await T("DAI-08", async ({ p, ok, ev }) => {
    await ev(() => go("settings/choices")); await settle(p);
    await ev(() => new Promise(r => { const t0 = Date.now(); const k = () => (document.querySelector('[data-cho-area="features"]') || Date.now() - t0 > 8000 ? r() : setTimeout(k, 100)); k(); }));
    ok(await ev(() => /\bAI\b/.test((document.querySelector('[data-cho-area="features"]') || {}).textContent || "") && /Ramble and voice capture/.test(document.querySelector('[data-cho-area="features"]').textContent)), "Settings → Choose how Trellis works → Features has the AI switch with its help");
  });

  await browser.close();
  if (fails.length) { console.log(`\n${fails.length} failed:\n` + fails.join("\n")); process.exit(1); }
  console.log(`ai-switch.smoke.js: ${n} checks passed`);
})();
