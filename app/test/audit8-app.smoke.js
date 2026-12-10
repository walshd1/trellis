/* Audit round 8, app side. Test ids A8-xx.
   A8-01 Ctrl+K: exact and prefix command matches rank first ("new project" + Enter runs New project, not a settings hit).
   A8-02 Jira / OpenProject on a plain web page without a sync server: a clear "needs a Trellis Sync server or the
         desktop app" message, and no direct request to the tracker (Jira Cloud refuses browser requests).
   A8-03 …with a Trellis Sync server: the source runs on the server (token sent once, other server sources kept), then
         a sync brings the tasks; server-side errors are shown with the usual wording.
   A8-04 the Trellis apps keep calling the tracker directly; the Slack "Post now" shows the server's generic error.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/audit8-app.smoke.js [id-regex] */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = []; let browser;
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W10IUI !== "undefined" && typeof GXUI !== "undefined", null, { timeout: 20000 });
  if (o.examples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250); }
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ev, wait, ok }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/* An in-page fake Trellis Sync server for /v1/integrations (server/src/integrations.js), plus a spy on direct tracker calls. */
const FAKE_SERVER = () => {
  const st = window.__a8 = { calls: [], direct: [], server: [{ id: "gh-1", type: "github", baseUrl: null, hasToken: true }], result: { created: 2, updated: 1, completed: 0, closedRemote: 0, error: null } };
  W10IUI.test.server = { base: "https://sync.test", token: "tok-a8" };
  GXUI.fetch = async url => { st.direct.push(String(url)); throw new TypeError("Failed to fetch"); };
  W10IUI.fetch = async (url, o) => {
    const u = new URL(url); const body = o.body ? JSON.parse(o.body) : null; st.calls.push({ m: o.method, p: u.pathname, body });
    const R = (status, j) => ({ ok: status < 300, status, json: async () => j });
    if (u.pathname === "/v1/integrations" && o.method === "GET") return R(200, { sources: st.server, sourcesAvailable: true });
    if (u.pathname === "/v1/integrations" && o.method === "PATCH") { st.server = body.sources.map(s => ({ id: s.id, type: s.type, hasToken: true })); return R(200, { sources: st.server }); }
    if (u.pathname === "/v1/integrations/sources/sync") return R(200, { results: body.ids.map(id => Object.assign({ id, type: "jira" }, st.result)) });
    if (u.pathname === "/v1/hooks/slack/test") return R(200, { ok: false, status: 0, error: "the address could not be reached", overdue: 0, today: 0 });
    return R(404, { error: "not found" });
  };
};
const addSource = (h, type) => h.ev(t => { GXUI.srcSave([{ id: "src-" + t, type: t, token: "secret-api-token", baseUrl: t === "jira" ? "https://acme.atlassian.net" : "https://op.acme.test", user: "me@acme.test", projectName: "", writeBack: false }]); }, type);
const srcMsg = h => h.ev(() => (GXUI.msg.src && GXUI.msg.src.msg) || "");

(async () => {
  browser = await chromium.launch();

  await T("A8-01", async ({ p, ev, ok, wait }) => {
    await p.keyboard.press("Control+k"); await wait(250);
    await p.keyboard.type("new project", { delay: 15 }); await wait(300);
    const first = await ev(() => { const on = document.querySelector("#pl-pal-list .pl-pal-item.on"); return on ? on.innerText.replace(/\s+/g, " ") : ""; });
    const all = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.innerText.replace(/\s+/g, " ")));
    ok(first.trim() === "New project", "the highlighted item is New project: " + JSON.stringify(all.slice(0, 4)));
    ok(all.some(x => /Setting/.test(x)), "settings results are still listed, below it");
    await p.keyboard.press("Enter"); await wait(400);
    const r = await ev(() => ({ route: S.route, modal: !!document.querySelector("#modalWrap:not([hidden]) .pj-modal") }));
    ok(!/^settings/.test(r.route) && r.modal, "Enter opens the New project dialog, not Settings " + JSON.stringify(r));
    await p.keyboard.press("Escape"); await wait(200);
    // a prefix of a command also wins over fuzzy settings hits; group headers stay together
    await p.keyboard.press("Control+k"); await wait(250); await p.keyboard.type("new fil", { delay: 15 }); await wait(300);
    ok(await ev(() => document.querySelector("#pl-pal-list .pl-pal-item.on").innerText.trim() === "New filter"), "prefix \"new fil\" highlights New filter");
    const heads = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-g")].map(x => x.textContent));
    ok(new Set(heads).size === heads.length && heads[0] === "Create", "Create group first, each group header once: " + JSON.stringify(heads));
    // a plain page name still lands on the page
    await p.fill("#pl-pal-q", "upcoming"); await wait(250);
    ok(await ev(() => /^Upcoming/.test(document.querySelector("#pl-pal-list .pl-pal-item.on").innerText)), "\"upcoming\" highlights the Upcoming page");
  }, { examples: true });

  await T("A8-02", async ({ ev, ok, wait }) => {
    await ev(() => { W10IUI.test.server = null; window.__direct = []; GXUI.fetch = async url => { window.__direct.push(String(url)); throw new TypeError("Failed to fetch"); }; });
    for (const [type, name] of [["jira", "Jira"], ["openproject", "OpenProject"]]) {
      await addSource({ ev }, type);
      await ev(() => GXUI.syncSources(null, true)); await wait(200);
      const m = await srcMsg({ ev });
      ok(new RegExp(name + " doesn't accept requests from a web page").test(m) && /Trellis Sync server/.test(m) && /desktop app/.test(m), type + ": clear message: " + m);
      ok(!/Couldn't reach|Check the connection/.test(m), type + ": not the generic network error");
      ok(await ev(() => window.__direct.length) === 0, type + ": no direct browser request to the tracker");
    }
    await ev(() => go("settings/integrations")); await wait(300);
    ok(/doesn't accept requests from a web page/.test(await ev(() => document.querySelector("#viewBody").innerText)), "the message is shown in Settings → Integrations");
  });

  await T("A8-03", async ({ ev, ok, wait }) => {
    await ev(FAKE_SERVER); await addSource({ ev }, "jira");
    await ev(() => GXUI.syncSources(null, true)); await wait(200);
    const st = await ev(() => window.__a8);
    const patch = st.calls.find(c => c.m === "PATCH");
    ok(patch && patch.body.sources.some(s => s.id === "gh-1" && !s.token), "the server's other sources are kept (sent by id only)");
    const mine = patch.body.sources.find(s => s.id === "src-jira");
    ok(mine && mine.type === "jira" && mine.token === "secret-api-token" && mine.baseUrl === "https://acme.atlassian.net" && mine.user === "me@acme.test", "the Jira source and its token go to the server: " + JSON.stringify(mine));
    ok(st.calls.some(c => c.p === "/v1/integrations/sources/sync" && JSON.stringify(c.body.ids) === '["src-jira"]'), "the server runs that source");
    ok(st.direct.length === 0, "no direct request to Jira");
    ok(/2 new, 1 updated/.test(await srcMsg({ ev })), "the server's counts are reported: " + await srcMsg({ ev }));
    ok(await ev(() => GXUI.srcList()[0].sentToServer === true && !GXUI.srcList()[0].lastError), "marked as sent; no error");
    // second run: the token isn't sent again; a server-side error uses the usual wording
    await ev(() => { window.__a8.calls = []; window.__a8.result = { created: 0, updated: 0, error: "needs_reauth: Jira answered HTTP 401" }; });
    await ev(() => GXUI.syncSources(null, true)); await wait(200);
    const st2 = await ev(() => window.__a8);
    ok(!st2.calls.find(c => c.m === "PATCH").body.sources.find(s => s.id === "src-jira").token, "the token is sent only once");
    ok(/refused the sign-in/.test(await srcMsg({ ev })), "server-side needs_reauth → sign-in message: " + await srcMsg({ ev }));
  });

  await T("A8-04", async ({ ev, ok, wait }) => {
    await ev(FAKE_SERVER); await ev(() => Lazy.load("trackers")); // serverRunner: js/integrations/tracker-sources.js (the "trackers" Lazy group; a source sync loads it first)
    ok(await ev(async () => { window.TRELLIS_PLATFORM = "desktop"; const r = await W10IUI.serverRunner({ id: "x", type: "jira", baseUrl: "https://acme.atlassian.net", token: "t" }); delete window.TRELLIS_PLATFORM; return r === null; }), "the Trellis apps call Jira directly (no server hand-off)");
    ok(await ev(async () => (await W10IUI.serverRunner({ id: "y", type: "github", token: "t" })) === null), "other providers are unchanged on the web page");
    await ev(() => ACT["w10i-slack-now"]()); await wait(250);
    const m = await ev(() => (W10IUI.msg.hooks && W10IUI.msg.hooks.msg) || "");
    ok(/wasn't posted: the address could not be reached/.test(m) && !/HTTP 0/.test(m), "Post now shows the server's generic error, not \"HTTP 0\": " + m);
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nall ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
