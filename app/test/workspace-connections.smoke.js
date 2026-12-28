/* Microsoft 365 / Google Workspace in the real page (wave Q, builder qb; js/integrations/workspace.js), served by the real
   Trellis Sync server (a child process) with the local fake Microsoft Graph and a fake Teams receiver from
   server/test/fakes/. No real accounts, no real credentials, no other network (every other request is aborted).
   QWS-S01 the lazily loaded Settings section: loads the connection from the server (connected through the server's own
           begin / callback pages), turns the Outlook calendar on, saves a Teams webhook (never read back) and posts the
           digest; the task menu's Link a cloud file links a SharePoint file to a task through the server.
   Run: NODE_PATH=<repo>/node_modules node app/test/workspace-connections.smoke.js (QB_WEB_DIR: serve the app from another path, e.g.
   a symlink, when the checkout sits under a dot-folder the web server refuses to serve from) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const { createFakeGraph } = require("../../server/test/fakes/qb-graph.js");
const { createFakeWebhook } = require("../../server/test/fakes/qb-webhook.js");
const APP_DIR = path.resolve(__dirname, "..");
const TOKEN = "qb-workspace-token-0123456789abcdef";
let n = 0; const fails = [];

async function startServer(env) {
  const h = await startSyncServer({ tmpPrefix: "qb-ws-", env: ({ port }) => Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: process.env.QB_WEB_DIR || APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_PUBLIC_URL: `http://127.0.0.1:${port}`, TRELLIS_SYNC_INTEGRATIONS_TICK_MS: "0" }, env) });
  const { base } = h;
  const api = (method, p, body) => fetch(base + p, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) }).then(r => r.json());
  return Object.assign(h, { api });
}

(async () => {
  const browser = await chromium.launch();
  const graph = await createFakeGraph(); const hook = await createFakeWebhook();
  const h = await startServer({ TRELLIS_SYNC_MS_CLIENT_ID: "ms-client", TRELLIS_SYNC_MS_CLIENT_SECRET: "ms-secret", TRELLIS_SYNC_MS_AUTHORITY: graph.base, TRELLIS_SYNC_MS_GRAPH_URL: graph.base + "/v1.0", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "Europe/London" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  const SC = require("./smoke-lib.js").serialChecks(); const ok = (c, m) => { n++; SC.check(c, "QWS-S01: " + m); };
  try {
    // connect through the server's own pages, as a browser tab would (the fake approves the consent)
    const r = await h.api("POST", "/v1/workspace/microsoft/connect", { features: ["calendar", "files", "todo"] });
    ok((await fetch(r.url, { redirect: "manual" })).status === 200, "the link alone shows the page that asks for the code");
    const begin = await fetch(r.url + "&c=" + r.code, { redirect: "manual" });
    const cookie = /trellis-ws=[^;]+/.exec(begin.headers.get("set-cookie"))[0];
    const { code, state } = graph.codes.approve(begin.headers.get("location"));
    const cb = await fetch(`${h.base}/oauth/ws/callback?code=${code}&state=${state}`, { headers: { Cookie: cookie } });
    ok(cb.status === 200, "connected through the begin / callback pages");

    await p.route(/^https?:\/\//, rt => (rt.request().url().startsWith(h.base) ? rt.continue() : rt.abort()));
    await p.goto(h.base + "/index.html#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.evaluate(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); }, [h.base, TOKEN]);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    await p.evaluate(() => go("settings/integrations")); await p.waitForTimeout(400);
    await p.waitForSelector('[data-sec="qws-ws"]', { timeout: 8000 });
    ok(await p.evaluate(() => Lazy.loaded("workspace")), "the section loads its Lazy group on first use");
    await p.click('[data-sec="qws-ws"] [data-act="qws-load"]');
    await p.waitForSelector('[data-sec="qws-ws"] [data-act="qws-disconnect"]', { timeout: 8000 });
    ok(/Connected as pat@contoso\.example/.test(await p.locator('[data-sec="qws-ws"]').innerText()), "shows the connected account");
    ok(!(await p.evaluate(() => JSON.stringify(W10IUI.ws))).includes("msat-"), "no token reaches the page");
    await p.locator('input[data-act-change="qws-cal"]').check(); await p.waitForTimeout(500);
    const v = await h.api("GET", "/v1/workspace");
    ok(v.microsoft.calendar.on === true && v.microsoft.calendar.tz === "Europe/London", "Outlook calendar switched on with this device's time zone");
    await p.fill('form[data-form="qws-chat"][data-v="teams"] input[name="url"]', hook.base + "/teams/abc?sig=s3cr3t");
    await p.locator('form[data-form="qws-chat"][data-v="teams"] input[name="digest"]').check();
    await p.click('form[data-form="qws-chat"][data-v="teams"] button.btn'); await p.waitForTimeout(500);
    ok((await h.api("GET", "/v1/workspace")).notify.teams.configured === true, "Teams webhook saved at the server");
    ok(!(await p.evaluate(() => JSON.stringify(W10IUI.ws))).includes("s3cr3t"), "the webhook address is not read back");
    await p.waitForSelector('[data-act="qws-chat-test"][data-v="teams"]', { timeout: 5000 });
    await p.click('[data-act="qws-chat-test"][data-v="teams"]');
    for (let k = 0; k < 40 && !hook.posts.length; k++) await p.waitForTimeout(100);
    ok(hook.posts.length === 1 && hook.posts[0].body.attachments[0].contentType === "application/vnd.microsoft.card.adaptive", "Post the digest now sent an Adaptive Card to Teams");
    const t = await fetch(h.base + "/v1/tasks", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ title: "Budget review" }) }).then(x => x.json());
    const shown = await p.evaluate(() => TASK_MENU.map(m => m.html({ id: "x" }, (cm, label) => `[${cm}:${label}]`)).join(""));
    ok(/\[qws-link:Link a cloud file\]/.test(shown), "the task menu offers Link a cloud file once a files account is connected");
    await p.evaluate(i => { TASK_MENU.slice().reverse().some(m => m.run("qws-link", null, [i])); }, t.id);
    await p.waitForSelector('form[data-form="qws-link"]', { timeout: 5000 });
    await p.fill('form[data-form="qws-link"] input[name="url"]', "https://contoso.sharepoint.com/sites/team/Shared%20Documents/Budget.xlsx");
    await p.click('form[data-form="qws-link"] button.primary'); await p.waitForTimeout(600);
    const task = await fetch(h.base + "/v1/tasks/" + t.id, { headers: { Authorization: "Bearer " + TOKEN } }).then(x => x.json());
    ok(task.links && task.links[0] && task.links[0].title === "Budget.xlsx", "the server linked the SharePoint file to the task");
    // Connect in the app shows the code the sign-in page asks for (pop-ups blocked here: the dialog carries the link)
    await h.api("DELETE", "/v1/workspace/microsoft");
    await p.evaluate(() => { document.querySelectorAll(".modal-back, .modal").forEach(m => m.remove()); ACT["qws-load"](document.querySelector('[data-act="qws-load"]') || document.body); });
    await p.waitForSelector('[data-sec="qws-ws"] [data-act="qws-connect"]', { timeout: 8000 });
    const btn = p.locator('[data-sec="qws-ws"] [data-act="qws-connect"]').first();
    if (await btn.count()) {
      await p.evaluate(() => { window.open = () => null; });
      await btn.click();
      await p.waitForFunction(() => /\b\d{6}\b/.test((document.querySelector(".modal") || document.body).innerText) && !!document.querySelector('a[href*="/oauth/ws/begin"]'), null, { timeout: 8000 });
      const href = await p.getAttribute('a[href*="/oauth/ws/begin"]', "href");
      ok(!/[?&]c=/.test(href), "the link in the dialog does not carry the code");
    } else ok(false, "a provider that is not connected offers Connect");
    if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(e.message); console.log("FAIL QWS-S01: " + e.message + (errs.length ? " (page errors: " + errs.slice(0, 3).join(" | ") + ")" : "")); }
  finally { await ctx.close(); await browser.close(); h.close(); await graph.close(); await hook.close(); }
  console.log(`\n${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})();
