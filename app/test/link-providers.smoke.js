/* URL-scheme link providers in the real page (js/core/url-scheme.js, js/core/link-providers.js). Test ids LPS-xx:
   LPS-01 an unpaired add is refused; the pair dialog (escaped name, Allow armed after a pause, 30 days / Add silently),
          the token back to an app callback, an add with it (marked by "link"), nothing of it in the sync snapshot, the
          export, the backup data or the settings file
   LPS-02 Ask each time in the real dialog (Don't add / Add), the Settings list (lazy: mode, counts, Revoke, Revoke all)
          and the manual pair that shows the token once
   Run: NODE_PATH=… node test/link-providers.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn) => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  await p.evaluate(() => { window.__toasts = []; const t0 = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return t0.apply(this, arguments); }; });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ev, wait, ok }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const count = ev => ev(() => Object.keys(S.tasks).length);

(async () => {
  await T("LPS-01", async ({ p, ev, wait, ok }) => {
    const n0 = await count(ev);
    await ev(() => trellisOpenLink("trellis://add?text=Sneaky")); await wait(300);
    ok(await count(ev) === n0 && await ev(() => window.__toasts.some(m => /Settings/.test(m))), "an add without a token is refused, toast points to Settings");
    ok(await ev(() => typeof LinkProviders === "undefined"), "the link providers code is not loaded at start-up");
    await ev(() => trellisOpenLink("trellis://pair?client=%3Cb%3ERaycast%3C%2Fb%3E&x-success=raycast%3A%2F%2Fcb%3Fx%3D1"));
    await p.waitForSelector("#modalWrap [data-lp-pair]");
    ok(await ev(() => { const h = document.querySelector("#modalWrap h2"); return h.textContent.includes("<b>Raycast</b>") && !h.querySelector("b"); }), "the client name is shown as text, not markup");
    ok(await ev(() => document.querySelector("#modalWrap [data-lp-allow]").disabled), "Allow starts disabled");
    await ev(() => trellisOpenLink("trellis://pair?client=Other")); await wait(100);
    ok(await ev(() => document.querySelector("#modalWrap h2").textContent.includes("Raycast")), "a second pair request is ignored while the dialog is open");
    await ev(() => { window.__opened = []; LinkProviders.openUrl = u => window.__opened.push(u); });
    await p.selectOption('#modalWrap [name="days"]', "30"); await p.check('#modalWrap [name="mode"][value="silent"]');
    await p.waitForFunction(() => !document.querySelector("#modalWrap [data-lp-allow]").disabled);
    await p.click("#modalWrap [data-lp-allow]"); await p.waitForFunction(() => window.__opened.length === 1);
    const back = new URL(await ev(() => window.__opened[0]));
    const tok = back.searchParams.get("token");
    ok(back.protocol === "raycast:" && /^tlp_[0-9a-f]{64}$/.test(tok) && back.searchParams.get("client") === "<b>Raycast</b>" && back.searchParams.get("x") === "1", "the token goes back to the app callback");
    const st = await ev(() => TrellisStorage.meta.get("linkProviders").list[0]);
    ok(st.mode === "silent" && st.scope === "create" && st.expiresAt - st.createdAt === 30 * 864e5 && /^[0-9a-f]{64}$/.test(st.hash), "stored: hash, mode, scope, 30 days");
    await ev(t => trellisOpenLink("trellis://add?title=From%20Raycast&tags=ext&token=" + t), tok);
    await p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "From Raycast"));
    ok(await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "From Raycast"); return t.activity[0].by === "link" && t.activity[0].via === "<b>Raycast</b>" && RTC.ext(t) && t.tags.includes("ext"); }), "the task is marked by link and treated as external");
    ok(await ev(() => TrellisStorage.meta.get("linkProviders").list[0].created === 1), "the provider's count went up");
    await ev(t => trellisOpenLink("trellis://add?title=x&token=" + t + "&__proto__=1"), tok); await wait(200);
    ok(await ev(() => !Object.values(S.tasks).some(t => t.title === "x") && window.__toasts.some(m => /refused that link/.test(m))), "the gate refuses a prototype parameter");
    // never in a sync snapshot, the export, the backup data or the settings file
    await ev(async () => { if (typeof SettingsFile.text !== "function") await lzJS("io/settings-file"); });
    const leaks = await ev(([t, h]) => { const out = []; const chk = (name, s) => { if (s.includes(h) || s.includes(t) || s.includes("linkProviders")) out.push(name); };
      chk("snapshot", JSON.stringify(buildSnapshot())); chk("export", JSON.stringify(allWorkspacesData())); chk("settings", JSON.stringify(S.settings)); chk("settings file", SettingsFile.text());
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k !== "trellis-device-v1") chk("localStorage " + k, localStorage.getItem(k) || ""); }
      return out; }, [tok, st.hash]);
    ok(!leaks.length, "nothing of the provider in the sync snapshot, export, settings or other storage " + JSON.stringify(leaks));
  });

  await T("LPS-02", async ({ p, ev, wait, ok }) => {
    await ev(() => go("settings/integrations")); await p.waitForSelector("[data-lp-list]", { timeout: 8000 });
    ok(await ev(() => /No app can add tasks/.test(document.querySelector("[data-lp-list]").textContent)), "the lazily loaded list starts empty");
    await p.fill('[data-form="lp-manual"] [name="client"]', "Shortcuts"); await p.click('[data-form="lp-manual"] button[type="submit"]');
    await p.waitForSelector("#modalWrap [data-lp-pair]"); await p.waitForFunction(() => !document.querySelector("#modalWrap [data-lp-allow]").disabled);
    await p.click("#modalWrap [data-lp-allow]"); await p.waitForSelector("#modalWrap [data-lp-tok]");
    const tok = await ev(() => document.querySelector("#modalWrap [data-lp-tok]").value);
    ok(/^tlp_[0-9a-f]{64}$/.test(tok) && /shown only this once/.test(await p.textContent("#modalWrap")), "manual pair shows the token once, with a warning");
    await p.click('#modalWrap [data-act="close-modal"]');
    await p.waitForFunction(() => /Shortcuts/.test((document.querySelector("[data-lp-list]") || {}).textContent || ""));
    ok(await ev(t => !document.querySelector("[data-lp-list]").innerHTML.includes(t) && !document.querySelector("[data-lp-list]").innerHTML.includes(t.slice(4, 20)), tok), "the list shows the app, never the token");
    // Ask each time (the default)
    const n0 = await count(ev);
    await ev(t => trellisOpenLink("trellis://add?title=%3Cimg%20src%3Dx%3EAsk%20me&token=" + t), tok);
    await p.waitForSelector("#modalWrap [data-lp-ask]");
    ok(await ev(() => { const li = document.querySelector("#modalWrap .lp-items li"); return li.textContent === "<img src=x>Ask me" && !li.querySelector("img"); }), "the confirmation shows the task as text");
    await p.click('#modalWrap [data-act="lp-ask-no"]'); await wait(200);
    ok(await count(ev) === n0, "Don't add adds nothing");
    await ev(t => trellisOpenLink("trellis://add?title=Ask%20yes&token=" + t), tok);
    await p.waitForSelector("#modalWrap [data-lp-ask]"); await p.waitForFunction(() => !document.querySelector("#modalWrap [data-lp-ask-ok]").disabled);
    await p.click("#modalWrap [data-lp-ask-ok]"); await p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Ask yes"));
    ok(await count(ev) === n0 + 1, "Add adds it");
    await ev(() => go("settings/integrations")); await p.waitForSelector("[data-lp-list] tr[data-lp-id]");
    ok(await ev(() => { const r = document.querySelector("[data-lp-list] tr[data-lp-id]"); return /Shortcuts/.test(r.textContent) && r.cells[5].textContent === "1" && r.querySelector('select[data-act-change="lp-mode"]').value === "ask"; }), "the row: app, mode Ask each time, 1 task added");
    await p.selectOption('[data-lp-list] select[data-act-change="lp-mode"]', "silent"); await wait(200);
    ok(await ev(() => TrellisStorage.meta.get("linkProviders").list[0].mode === "silent"), "the mode can be changed in the list");
    await ev(t => trellisOpenLink("trellis://add?title=Silent%20now&token=" + t), tok);
    await p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Silent now"));
    ok(await ev(() => !document.querySelector("#modalWrap [data-lp-ask]")), "silent mode adds without asking");
    await ev(() => LinkProviders.pair("Second", { mode: "silent" })); await ev(() => go("settings/integrations")); await wait(300);
    ok(await ev(() => document.querySelectorAll("[data-lp-list] tr[data-lp-id]").length === 2), "two providers listed");
    await p.click('[data-lp-list] [data-act="lp-revoke"]'); await wait(300);
    ok(await ev(() => document.querySelectorAll("[data-lp-list] tr[data-lp-id]").length === 1), "Revoke removes one");
    await ev(t => trellisOpenLink("trellis://add?title=After%20revoke&token=" + t), tok); await wait(300);
    ok(await ev(() => !Object.values(S.tasks).some(t => t.title === "After revoke")), "the revoked token adds nothing");
    await p.click('[data-lp-list] [data-act="lp-revoke-all"]'); await wait(300);
    ok(await ev(() => !document.querySelector("[data-lp-list] tr[data-lp-id]") && TrellisStorage.meta.get("linkProviders").list.length === 0), "Revoke all");
  });

  console.log(`link-providers.smoke.js: ${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
