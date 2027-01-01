/* Wave 10 integrations UI (wave10-int.js (now js/integrations/automation.js, js/integrations/plugin-packages.js, js/integrations/tracker-sources.js, js/platform/web-push-settings.js, js/platform/web-push.js)): Settings → Reminders → Notifications with Trellis closed, the new issue
   providers in Settings → Integrations, Automation (webhooks / incoming / Slack) and plug-in install (ZIP, URL, catalogue).
   The sync server and the browser's push stack are replaced by in-page fakes. Test ids W10I-Sxx.
   Run: node app/test/wave10-int.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { lazyIdle } = require("./wait-lib");
const path = require("path");
const Zip = require(path.join(__dirname, "..", "js", "io", "zip.js"));
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }).then(() => p.evaluate(() => Lazy.load("plugins"))); // + the "plugins" Lazy group (start-up scripts before d-plugins)
async function page(ctx, o = {}) {
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.init) await p.addInitScript(o.init);
  await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  return p;
}
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 900 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" }, o.ctx || {}));
  let p;
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    p = await page(ctx, o); const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/* In-page fake Trellis Sync server (the REST routes of server/src/push-hooks.js) and push stack. */
const FAKE = () => {
  const st = window.__fk = { calls: [], subs: [], unsub: 0, perm: "default", hooks: { events: ["task.created", "task.completed", "task.updated", "task.deleted"], outgoing: [], incoming: [], slack: { configured: false, digest: false, time: "08:00" }, deliveries: [], queued: 0 } };
  W10IUI.test.server = { base: "https://sync.test", token: "tok-123" };
  W10IUI.fetch = async (url, o) => {
    const u = new URL(url); const body = o.body ? JSON.parse(o.body) : null; st.calls.push({ m: o.method, p: u.pathname, body, auth: o.headers.Authorization });
    const R = (status, j) => ({ ok: status < 300, status, text: async () => JSON.stringify(j )});
    const P = u.pathname, M = o.method;
    if (P === "/v1/push" && M === "GET") return R(200, { publicKey: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", subscriptions: st.subs });
    if (P === "/v1/push/subscriptions" && M === "POST") { st.subs = [{ id: "sub1", label: body.label, endpointHost: "push.example", createdAt: "2026-11-17" }]; return R(201, { id: "sub1", subscriptions: st.subs }); }
    if (P.startsWith("/v1/push/subscriptions") && M === "DELETE") { st.subs = []; return R(200, { removed: 1, subscriptions: [] }); }
    if (P === "/v1/push/test") return R(200, { sent: st.subs.length });
    if (P === "/v1/hooks" && M === "GET") return R(200, st.hooks);
    if (P === "/v1/hooks" && M === "PATCH") {
      const secrets = {};
      if (body.outgoing) st.hooks.outgoing = body.outgoing.map((h, i) => { const id = h.id || "h" + (i + 1); if (!h.id) secrets[id] = "whsec_test_secret_123"; return { id, url: h.url, events: h.events, active: true, label: h.label }; });
      if (body.slack) st.hooks.slack = { configured: "url" in body.slack ? !!body.slack.url : st.hooks.slack.configured, digest: body.slack.digest, time: body.slack.time || st.hooks.slack.time };
      return R(200, Object.assign({}, st.hooks, { secrets }));
    }
    if (P === "/v1/hooks/incoming" && M === "POST") { const e = { id: "in1", label: body.label, createdAt: "2026-11-17T09:00:00Z" }; st.hooks.incoming.push(e); return R(201, Object.assign({ url: "https://sync.test/hooks/in/thin_secretsecretsecret" }, e)); }
    if (P === "/v1/hooks/test") return R(200, { ok: true, status: 200 });
    if (P === "/v1/hooks/slack/test") return R(200, { ok: true, status: 200, overdue: 2, today: 1 });
    return R(404, { error: "not found " + P });
  };
  const pushManager = { sub: null, getSubscription: async () => pushManager.sub, subscribe: async o => { st.subscribeOpts = { userVisibleOnly: o.userVisibleOnly, keyLen: o.applicationServerKey.length }; pushManager.sub = { endpoint: "https://push.example/send/abc", toJSON: () => ({ endpoint: "https://push.example/send/abc", keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } }), unsubscribe: async () => { st.unsub++; pushManager.sub = null; return true; } }; return pushManager.sub; } };
  W10IUI.env = { supported: () => true, permission: () => st.perm, requestPermission: async () => (st.perm = "granted"), registration: async () => ({ pushManager }) };
};

(async () => {
  browser = await chromium.launch();

  /* W10I-S01 Todoist #35 / Mindwtr 170: turn push reminders on for this device (permission, VAPID key, subscription sent
     with translated button labels), see the device list, send a test, turn off (unsubscribe + server copy removed). */
  await T("W10I-S01", async ({ p, ev, ok, go, wait }) => {
    await ev(FAKE);
    await go("settings/reminders");
    const sec = p.locator('[data-act="w10i-push-on"]');
    ok(await sec.count() === 1, "Settings → Reminders shows “Turn on for this device”");
    ok(await p.getByText("Notifications with Trellis closed").count() > 0, "section titled Notifications with Trellis closed");
    await sec.click(); await wait(400);
    const st = await ev(() => window.__fk);
    ok(st.perm === "granted" && st.subscribeOpts.userVisibleOnly === true && st.subscribeOpts.keyLen === 65, "asked for permission; subscribed with the server's 65-byte VAPID key");
    const post = st.calls.find(c => c.p === "/v1/push/subscriptions" && c.m === "POST");
    ok(post && post.auth === "Bearer tok-123" && post.body.subscription.endpoint === "https://push.example/send/abc" && post.body.labels.complete === "Complete" && post.body.labels.snooze === "Snooze 10 min", "subscription + button labels sent to the sync server");
    ok(await p.locator('[data-act="w10i-push-off"]').first().count() === 1 && await p.locator(".w10i-row .chip.on").count() === 1, "device list marks this device");
    await p.locator('[data-act="w10i-push-test"]').click(); await wait(250);
    ok(/test notification to 1 device\./.test(await p.locator('[data-w10i-msg="push"]').innerText()), "test notification sent");
    await p.locator('button[data-act="w10i-push-off"]:not([data-v])').click(); await wait(300);
    const st2 = await ev(() => window.__fk);
    ok(st2.unsub === 1 && st2.calls.some(c => c.m === "DELETE" && c.body && c.body.endpoint === "https://push.example/send/abc"), "turn off: unsubscribed in the browser and on the server");
    ok(await p.locator('[data-act="w10i-push-on"]').count() === 1, "back to Turn on");
  });

  /* W10I-S02 graceful degradation: the claude.ai page (window.claude) and a browser without push explain what to do. */
  await T("W10I-S02", async ({ p, ev, ok, go }) => {
    if (await ev(() => location.protocol !== "file:")) { await ev(() => { delete window.PushManager; }); await go("settings/integrations"); } // a served build is a secure context with push: take it away
    await go("settings/reminders");
    ok(/can't receive push notifications here/.test(await p.locator("[data-w10i-why]").innerText()), "file:// page without push support: explains (no button)");
    await ev(() => { window.claude = { use: () => null }; });
    await go("settings/integrations"); await go("settings/reminders");
    ok(/claude\.ai page can't receive notifications/.test(await p.locator("[data-w10i-why]").innerText()), "claude.ai page: points to the installed web app or the apps");
    await go("settings/integrations");
    ok(/installed web app or the Trellis apps/.test(await p.locator("#viewBody").innerText()), "Automation explains it can't be managed from the claude.ai page");
  });

  /* W10I-S03 SP-D07: Jira / OpenProject / Azure DevOps / Linear in the Issues source form; Jira needs the account e-mail. */
  await T("W10I-S03", async ({ p, ev, ok, go, wait }) => {
    await go("settings/integrations"); await lazyIdle(p); // a section draws again when its lazy file arrives
    const opts = await p.locator('form[data-form="gx-src-add"] select[name="type"] option').evaluateAll(os => os.map(o => o.value));
    ok(["jira", "openproject", "azdo", "linear", "gitea", "redmine"].every(t => opts.includes(t)), "source types include Jira, OpenProject, Azure DevOps, Linear (+ Gitea, Redmine)");
    ok(await p.locator('form[data-form="gx-src-add"] input[name="w10iUser"]').count() === 1, "account e-mail field added");
    const f = p.locator('form[data-form="gx-src-add"]');
    await f.locator('select[name="type"]').selectOption("jira");
    await f.locator('input[name="token"]').fill("jira-api-token"); await f.locator('input[name="baseUrl"]').fill("https://acme.atlassian.net");
    await f.locator('button[type="submit"]').click(); await wait(200);
    ok(await ev(() => GXUI.srcList().length) === 0 && /e-mail address of your Jira account/.test(await p.locator("#viewBody").innerText()), "Jira without e-mail is refused");
    await f.locator('select[name="type"]').selectOption("jira");
    await f.locator('input[name="token"]').fill("jira-api-token"); await f.locator('input[name="baseUrl"]').fill("https://acme.atlassian.net"); await f.locator('input[name="w10iUser"]').fill("me@acme.test");
    await f.locator('button[type="submit"]').click(); await wait(200);
    const l = await ev(() => GXUI.srcList());
    ok(l.length === 1 && l[0].type === "jira" && l[0].user === "me@acme.test" && l[0].baseUrl === "https://acme.atlassian.net", "Jira source saved with its e-mail");
    ok(/Jira issues assigned to me/.test(await p.locator(".gx-src").first().innerText()), "listed with its label");
  });

  /* W10I-S04 Todoist #101: Automation — add a signed webhook (secret shown once), test it, create an incoming address, save the Slack digest. */
  await T("W10I-S04", async ({ p, ev, ok, go, wait }) => {
    await ev(FAKE);
    await go("settings/integrations");
    await p.locator('[data-act="w10i-hooks-load"]').click(); await wait(300);
    const f = p.locator('form[data-form="w10i-hook-add"]');
    await f.locator('input[name="url"]').fill("https://hooks.zapier.com/hooks/catch/1/abc"); await f.locator('input[name="label"]').fill("Zapier");
    await f.locator("button").click(); await wait(300);
    const st = await ev(() => window.__fk);
    const patch = st.calls.find(c => c.m === "PATCH" && c.body.outgoing);
    ok(patch && patch.body.outgoing[0].url === "https://hooks.zapier.com/hooks/catch/1/abc" && patch.body.outgoing[0].events.join() === "task.created,task.completed,task.updated", "webhook sent with the default events");
    ok((await p.locator("[data-w10i-secret]").innerText()) === "whsec_test_secret_123", "signing secret shown once");
    await p.locator('[data-act="w10i-hook-test"]').click(); await wait(300);
    ok(/Test event delivered/.test(await p.locator('[data-w10i-msg="hooks"]').innerText()), "test delivery reported");
    await p.locator('form[data-form="w10i-in-add"] input[name="label"]').fill("IFTTT"); await p.locator('form[data-form="w10i-in-add"] button').click(); await wait(300);
    ok(/\/hooks\/in\/thin_/.test(await p.locator("[data-w10i-inurl]").innerText()), "incoming address shown once");
    const sf = p.locator('form[data-form="w10i-slack"]');
    await sf.locator('input[name="url"]').fill("https://hooks.slack.com/services/T/B/X"); await sf.locator('input[name="digest"]').check(); await sf.locator('input[name="time"]').fill("07:45");
    await sf.locator("button").first().click(); await wait(300);
    const sp = (await ev(() => window.__fk)).calls.filter(c => c.m === "PATCH" && c.body.slack).pop();
    ok(sp && sp.body.slack.url === "https://hooks.slack.com/services/T/B/X" && sp.body.slack.digest === true && sp.body.slack.time === "07:45", "Slack digest saved");
    await p.locator('[data-act="w10i-slack-now"]').click(); await wait(250);
    ok(/Digest posted to Slack \(2 overdue, 1 today\)/.test(await p.locator('[data-w10i-msg="hooks"]').innerText()), "Post now works");
  }, { width: 400, dark: true });

  /* W10I-S05 SP-D15: install a plug-in from a ZIP (manifest checked, SHA-256 + code shown first), then it runs. */
  await T("W10I-S05", async ({ p, ev, ok, go, wait }) => {
    await go("settings/integrations");
    await p.locator('input[data-act-change="ox-plg-enable"]').check(); await wait(200);
    const zip = Buffer.from(Zip.write([{ name: "manifest.json", data: JSON.stringify({ manifestVersion: 1, id: "com.example.hello", name: "Hello package", version: "1.0.0", main: "plugin.js", permissions: ["ui.commands"] }) }, { name: "plugin.js", data: 'trellis.command("hi", "Say hi", () => trellis.toast("hi from the package"));' }]));
    await p.locator('input[data-act-change="w10i-plg-file"]').setInputFiles({ name: "hello.zip", mimeType: "application/zip", buffer: zip });
    await wait(400);
    const sha = require("crypto").createHash("sha256").update(zip).digest("hex");
    ok(await p.locator('[data-w10i-review="com.example.hello"]').count() === 1, "review card for the package");
    ok((await p.locator("[data-w10i-sha]").innerText()) === sha, "SHA-256 of the ZIP shown");
    ok(/trellis\.command\("hi"/.test(await p.locator(".w10i-code").innerText()), "code shown before install");
    await p.locator('[data-act="w10i-plg-install"]').click(); await wait(800);
    const rec = await ev(() => JSON.parse(localStorage.getItem("trellis-plugins-v1")).list.find(x => x.id === "pkg-com.example.hello"));
    ok(rec && rec.v === "1.0.0" && rec.pkg.sha256 === sha && rec.pkg.source.kind === "zip", "installed with version, hash and source");
    await p.waitForFunction(() => window.OrgPlugins && OrgPlugins.running["pkg-com.example.hello"], null, { timeout: 5000 });
    ok(true, "the installed plug-in runs in the sandbox");
    // a broken package is refused with the reason
    const bad = Buffer.from(Zip.write([{ name: "manifest.json", data: JSON.stringify({ id: "x", name: "Bad", version: "one" }) }]));
    await p.locator('input[data-act-change="w10i-plg-file"]').setInputFiles({ name: "bad.zip", mimeType: "application/zip", buffer: bad }); await wait(300);
    ok(/can't be installed: .*version must look like 1\.0\.0/.test(await p.locator('[data-w10i-msg="plg"]').innerText()), "bad manifest refused with reasons");
  });

  /* W10I-S06 SP-D15: built-in curated catalogue; a catalogue at a URL (downloaded through the server / apps); SHA-256 must match;
     install from a manifest.json URL. */
  await T("W10I-S06", async ({ p, ev, ok, go, wait }) => {
    await go("settings/integrations"); await wait(300);
    ok(await p.locator('[data-w10i-cat="trellis.inbox-zero"]').count() === 1, "built-in catalogue listed");
    await p.locator('[data-w10i-cat="trellis.inbox-zero"] button').click(); await wait(300);
    await p.locator('[data-act="w10i-plg-install"]').click(); await wait(300);
    ok(await p.locator('[data-w10i-cat="trellis.inbox-zero"] .chip.on').count() === 1, "catalogue entry shows installed");
    const zip = Array.from(Zip.write([{ name: "manifest.json", data: JSON.stringify({ id: "org.community.timer", name: "Timer", version: "2.0.0" }) }, { name: "plugin.js", data: "trellis.toast('t')" }]));
    const goodSha = require("crypto").createHash("sha256").update(Buffer.from(zip)).digest("hex");
    await ev(({ zip, goodSha }) => {
      const enc = s => new TextEncoder().encode(s);
      window.__dl = [];
      W10IUI.test.download = async url => { window.__dl.push(url); if (url === "https://plugins.example/index.json") return { bytes: enc(JSON.stringify({ format: "trellis-plugin-index", name: "Community list", plugins: [{ id: "org.community.timer", name: "Timer", version: "2.0.0", url: "https://plugins.example/timer.zip", sha256: goodSha }, { id: "org.community.evil", name: "Evil", version: "1.0.0", url: "https://plugins.example/evil.zip", sha256: "0".repeat(64) }] })), url };
        if (/timer\.zip|evil\.zip/.test(url)) return { bytes: new Uint8Array(zip), url };
        if (url === "https://x.example/p/manifest.json") return { bytes: enc(JSON.stringify({ id: "net.x.m", name: "From manifest", version: "0.1.0", main: "main.js" })), url };
        if (url === "https://x.example/p/main.js") return { bytes: enc("trellis.toast('m')"), url };
        throw { message: "404" }; };
    }, { zip, goodSha });
    await p.locator('form[data-form="w10i-idx"] input[name="url"]').fill("https://plugins.example/index.json"); await p.locator('form[data-form="w10i-idx"] button').first().click(); await wait(400);
    ok(/Community list/.test(await p.locator("#viewBody").innerText()) && await p.locator('[data-w10i-cat="org.community.timer"]').count() === 1, "catalogue loaded from the user's URL");
    await p.locator('[data-w10i-cat="org.community.evil"] button').click(); await wait(300);
    ok(/doesn't match the catalogue's SHA-256/.test(await p.locator('[data-w10i-msg="plg"]').innerText()) && await p.locator("[data-w10i-review]").count() === 0, "hash mismatch refused");
    await p.locator('[data-w10i-cat="org.community.timer"] button').click(); await wait(300);
    ok((await p.locator("[data-w10i-sha]").innerText()) === goodSha, "matching download goes to review");
    await p.locator('[data-act="w10i-plg-install"]').click(); await wait(300);
    await p.locator('form[data-form="w10i-plg-url"] input[name="url"]').fill("https://x.example/p/manifest.json"); await p.locator('form[data-form="w10i-plg-url"] button').click(); await wait(400);
    ok(await p.locator('[data-w10i-review="net.x.m"]').count() === 1 && (await ev(() => window.__dl)).includes("https://x.example/p/main.js"), "manifest.json URL: main file fetched next to it");
    await p.locator('[data-act="w10i-plg-install"]').click(); await wait(300);
    const ids = await ev(() => JSON.parse(localStorage.getItem("trellis-plugins-v1")).list.map(x => x.id).sort());
    ok(["pkg-net.x.m", "pkg-org.community.timer", "pkg-trellis.inbox-zero"].every(i => ids.includes(i)), "three packages installed");
    const sw = await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    ok(sw, "no horizontal scroll");
  }, { width: 400 });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\n${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
