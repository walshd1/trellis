/* Security review of the deferred-items wave (package e-sec), the page side. Ids ESEC-Px.
 *   ESEC-P1 turning Features → Plug-ins off while a plug-in runs stops it at once: its frame goes, OrgPlugins.running is
 *           empty, and a call it had queued is not answered with data; turning the switch on again starts it again
 * Run: node app/test/lazy-features-security.smoke.js (ONLY=ESEC-P1 or ESEC-P* selects, test/smoke-lib.js). Network is blocked. Server-side tests: server/test/lazy-features-security.test.js. */
"use strict";
const { suite } = require("./smoke-lib.js"); // the shared runner: blocked network, page errors fail a case
const { T, run } = suite("lazy-features-security.smoke.js");
/* A plug-in that lists tasks every 100 ms and counts the answers it got in its own frame (window.got). */
const CODE = `window.got = 0; window.errs = []; setInterval(() => trellis.tasks.list("").then(() => { window.got++; }, e => window.errs.push(e.message)), 100); trellis.toast("ESEC started");`;
const PLG = JSON.stringify({ enabled: true, list: [{ id: "esec", name: "ESEC", code: CODE, on: true }] });
const init = plg => { try { localStorage.setItem("trellis-plugins-v1", plg); } catch (e) { /* no storage */ } };

run(async () => {
  await T("ESEC-P1", async ({ p, ok, ev }) => {
    await p.waitForFunction(() => window.OrgPlugins && OrgPlugins.running.esec, null, { timeout: 8000 });
    const frame = () => p.frames().find(f => f !== p.mainFrame() && f.parentFrame() === p.mainFrame());
    await p.waitForFunction(() => true); await p.waitForTimeout(600);
    ok((await frame().evaluate(() => window.got)) > 0, "the plug-in runs and its calls are answered");
    // capture the frame's window before the switch goes off: a frame kept alive must get no more answers
    await ev(() => { window.__esecWin = OrgPlugins.running.esec.frame.contentWindow; });
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-plugins", { timeout: 10000 });
    await p.click("#cho-F-plugins");
    await p.waitForFunction(() => S.settings.featPlugins === false, null, { timeout: 5000 });
    await p.waitForTimeout(300);
    ok(await ev(() => Object.keys(OrgPlugins.running).length === 0 && !document.querySelector("#oxPluginHost iframe")), "Features → Plug-ins off stops the running plug-in at once (no frame left)");
    const answered = await ev(() => new Promise(res => { const out = []; const on = e => { if (e.data && e.data.oxReply === 777) out.push(e.data); }; window.addEventListener("message", on); window.dispatchEvent(new MessageEvent("message", { data: { oxCall: "tasks.list", id: 777, args: [""] }, source: window.__esecWin })); setTimeout(() => { window.removeEventListener("message", on); res(out.length); }, 300); }));
    ok(answered === 0, "a call from the stopped plug-in's window is not answered");
    await p.click("#cho-F-plugins");
    await p.waitForFunction(() => S.settings.featPlugins === true && OrgPlugins.running.esec, null, { timeout: 8000 });
    ok(true, "turning it on again starts the allowed plug-in again");
  }, { init: [init, PLG] });

  await T("ESEC-P2", async ({ p, ok, ev }) => {
    await ev(() => Lazy.load("ai"));
    await ev(() => { window.__asked = 0; CAP.sample = { json: async () => { window.__asked++; return { contexts: [], tags: [], estimateMinutes: null }; } }; S.settings.aiSuggest = true; S.settings.contexts = (S.settings.contexts || []).concat(["phone"]); });
    const type = text => ev(t => { const q = document.getElementById("qa"); q.value = t; q.dispatchEvent(new Event("input", { bubbles: true })); }, text);
    await type("call the plumber about the sink"); await p.waitForTimeout(1500);
    ok((await ev(() => window.__asked)) === 1, "with Features → AI on, a pause in quick add asks the model (the setup works)");
    await ev(() => { S.settings.featAI = false; Hooks.emit("settings:saved"); });
    await type("email the landlord about the rent"); await p.waitForTimeout(1500);
    ok((await ev(() => window.__asked)) === 1, "after Features → AI is turned off, typing in quick add sends nothing to the model");
    const passes = await ev(() => { const box = document.createElement("textarea"); box.id = "d-notes"; document.getElementById("drawer").appendChild(box); const r = box.dispatchEvent(new KeyboardEvent("keydown", { key: "j", ctrlKey: true, bubbles: true, cancelable: true })); box.remove(); return r; });
    ok(passes === true, "Ctrl+J in notes is no longer taken by the AI writer");
  });

});

