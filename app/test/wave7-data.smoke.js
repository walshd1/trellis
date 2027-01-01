/* Wave-7 data / sync / integration fixes (wave7-data.js (now js/calendar/lunar-festivals.js, js/integrations/plugin-commands.js, js/io/trello-handoff.js, js/settings/list-backgrounds.js, js/tasks/attachments-large.js, js/tasks/duplicate-done.js, js/tasks/tracking-presence.js), js/calendar/lunar.js and targeted fixes in earlier modules).
   Test ids W7D-xx are cited in docs/benchmarks/FULL-*.md. Run: node app/test/wave7-data.smoke.js */
"use strict";
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const http = require("http");
const fs = require("fs");
const os = require("os");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }).then(() => p.evaluate(() => Lazy.load("plugins"))); // + the "plugins" Lazy group (start-up scripts before d-plugins)
async function page(ctx, o = {}) {
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (o.allowLocal && /^https?:\/\/127\.0\.0\.1[:/]/.test(r.request().url()) ? r.continue() : r.abort()));
  if (o.routes) await o.routes(p);
  if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto((o.url || APP) + "#" + (o.hash || "inbox")); await ready(p);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  return p;
}
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US" }, o.ctx || {}));
  if (o.init) await ctx.addInitScript(o.init);
  let p; const errs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    p = await page(ctx, o); const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(200));
    await fn({ p, ctx, ev, wait, ok, go, errs });
    const all = p.errs.concat(errs); if (all.length) throw new Error("page errors: " + all.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const listen = srv => new Promise(r => srv.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${srv.address().port}`)));
const until = async (p, fn, arg, ms = 5000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };

(async () => {
  browser = await chromium.launch();

  /* W7D-01 MS To Do 48: Planner fake that follows Graph (GET /me/planner/tasks = tasks assigned to me). A task created in
     Trellis is assigned to the signed-in user, stays in the feed, and its completion and deletion reach Planner. */
  await T("W7D-01", async ({ p, ev, ok, go }) => {
    await ev(() => {
      const G = window.__G = { calls: [], me: "U-me", tasks: [{ id: "P1", title: "Q4 plan", percentComplete: 50, priority: 5, planId: "PLAN1", createdDateTime: "2026-11-10T07:00:00Z", "@odata.etag": 'W/"e1"', assignments: { "U-me": { orderHint: " !" } } }, { id: "P9", title: "Someone else's", percentComplete: 0, planId: "PLAN1", "@odata.etag": 'W/"e9"', assignments: { "U-ann": {} } }], n: 10 };
      TrellisStorage.meta.set("gxMs", { accessToken: "ms-token" });
      TrellisStorage.meta.set("gxSources", [{ id: "pl1", type: "planner", projectName: "Planner", writeBack: true, planId: "PLAN1", bucketId: "B2", planTitle: "Marketing" }]);
      GXUI.fetch = async (url, o = {}) => {
        const u = new URL(url); const m = o.method || "GET"; const h = o.headers || {}; G.calls.push({ m, path: u.pathname, body: o.body || "", ifMatch: h["If-Match"] || "" });
        const J = (b, s = 200) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        if (h.Authorization !== "Bearer ms-token") return J({ error: { code: "InvalidAuthenticationToken" } }, 401);
        const pth = u.pathname.replace(/^\/v1\.0/, "");
        if (pth === "/me") return J({ id: G.me, displayName: "Me" });
        if (pth === "/me/planner/tasks") return J({ value: G.tasks.filter(t => t.assignments && t.assignments[G.me]) });
        if (pth === "/planner/plans/PLAN1/tasks") return J({ value: G.tasks.filter(t => t.planId === "PLAN1") });
        if (pth === "/planner/tasks" && m === "POST") { const b = JSON.parse(o.body); if (!b.planId || !b.title) return J({ error: { code: "BadRequest" } }, 400); const t = Object.assign({ id: "N" + (++G.n), percentComplete: 0, createdDateTime: "2026-11-16T10:00:00Z", assignments: {} }, b, { "@odata.etag": 'W/"n' + G.n + '"' }); G.tasks.push(t); return J(t, 201); }
        const mm = /^\/planner\/tasks\/([^/]+)$/.exec(pth);
        if (mm && m === "DELETE") { const i = G.tasks.findIndex(x => x.id === mm[1]); if (i < 0) return J({}, 404); if (h["If-Match"] !== G.tasks[i]["@odata.etag"]) return J({ error: { code: "PreconditionFailed" } }, 412); G.tasks.splice(i, 1); return new Response(null, { status: 204 }); }
        if (mm && m === "PATCH") { const t = G.tasks.find(x => x.id === mm[1]); if (!t) return J({}, 404); if (h["If-Match"] !== t["@odata.etag"]) return J({}, 412); Object.assign(t, JSON.parse(o.body)); t["@odata.etag"] = 'W/"e' + (++G.n) + '"'; return new Response(null, { status: 204 }); }
        return J({ error: { code: "NotFound", message: pth } }, 404);
      };
    });
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => all().some(t => t.title === "Q4 plan")), "assigned Planner task imported");
    const mk = await ev(() => { const pj = Object.values(S.projects).find(x => x.name === "Planner"); return [createTask({ title: "Launch blog post", status: "next", projectId: pj.id }).id, createTask({ title: "Order banners", status: "next", projectId: pj.id }).id]; });
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    const posts = await ev(() => __G.calls.filter(c => c.m === "POST").map(c => JSON.parse(c.body)));
    ok(posts.length === 2 && posts.every(b => b.assignments && b.assignments["U-me"] && b.planId === "PLAN1" && b.bucketId === "B2"), "new Planner tasks are assigned to the signed-in user: " + JSON.stringify(posts[0]));
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(ids => ids.every(id => S.tasks[id] && !S.tasks[id].deletedAt && S.tasks[id].ext && S.tasks[id].ext.id) && all().filter(t => /Launch blog post|Order banners/.test(t.title)).length === 2, mk), "they stay linked after the next sync (still in the feed), no duplicates");
    // completion round trip
    await ev(id => completeTask(id), mk[0]); await ev(() => GXUI.syncSources(null, true)); await settle(p);
    const done = await ev(() => __G.tasks.find(t => t.title === "Launch blog post"));
    ok(done && done.percentComplete === 100, "completing it in Trellis completes it in Planner: " + JSON.stringify(done && done.percentComplete));
    // delete round trip
    await ev(id => trashTask(id, { silent: true }), mk[1]); await ev(() => GXUI.syncSources(null, true)); await settle(p);
    const del = await ev(() => __G.calls.filter(c => c.m === "DELETE"));
    ok(del.length === 1 && /^W\//.test(del[0].ifMatch) && !(await ev(() => __G.tasks.some(t => t.title === "Order banners"))), "deleting it in Trellis deletes it in Planner with the current ETag: " + JSON.stringify(del));
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => !all().some(t => t.title === "Order banners" && !t.deletedAt) && !all().some(t => t.title === "Someone else's" && !t.deletedAt)), "not re-imported; plan tasks assigned to someone else are not imported as mine");
    // the plan's own tasks are read too (a Planner task created elsewhere, unassigned, in the default plan)
    await ev(() => __G.tasks.push({ id: "P20", title: "Unassigned in plan", percentComplete: 0, planId: "PLAN1", "@odata.etag": 'W/"e20"', assignments: {} }));
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    // wave 9 (W9D-09, MS To Do 11): unassigned plan tasks import only when the source opts in
    ok(await ev(() => !all().some(t => t.title === "Unassigned in plan")), "an unassigned plan task stays out by default (wave 9)");
    await ev(() => GXUI.srcSave(GXUI.srcList().map(s => Object.assign({}, s, { includeUnassigned: true }))));
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => all().some(t => t.title === "Unassigned in plan")), "with a default plan and the opt-in, the plan's own tasks (/planner/plans/{id}/tasks) are read too");
    // GET /me unavailable: the user id comes from the assignments in /me/planner/tasks
    const id2 = await ev(() => { __G.noMe = true; const f0 = GXUI.fetch; GXUI.fetch = (url, o) => (new URL(url).pathname.replace(/^\/v1\.0/, "") === "/me" ? Promise.resolve(new Response("{}", { status: 404 })) : f0(url, o)); const pj = Object.values(S.projects).find(x => x.name === "Planner"); return createTask({ title: "Third", status: "next", projectId: pj.id }).id; });
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => { const b = __G.calls.filter(c => c.m === "POST").map(c => JSON.parse(c.body)).find(x => x.title === "Third"); return !!(b && b.assignments && b.assignments["U-me"]); }), "without GET /me the user id comes from the feed's assignments");
    void id2;
  });

  /* W7D-02 Vikunja VK-S05: Trello sign-in, both tab flows. Plain web app over http: same tab (location.assign). Installed web
     app (TRELLIS_PLATFORM set): Trello opens in a new tab (noopener: no sessionStorage); the pending marker is in localStorage,
     the new tab stores the token and hands it back to the original tab (BroadcastChannel / storage event). */
  {
    const stat = http.createServer((req, res) => { const f = path.join(APP_DIR, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (!f.startsWith(APP_DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } const ext = path.extname(f); res.writeHead(200, { "Content-Type": { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" }[ext] || "application/octet-stream" }); fs.createReadStream(f).pipe(res); });
    const base = await listen(stat);
    const TOKEN = "ATTA" + "0123456789abcdef".repeat(4) + "1A2B3C4D";
    const trRoutes = async p => {
      await p.route(/^https:\/\/trello\.com\/1\/authorize/, r => { r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>Trello</title><button id="allow">Allow</button><script>document.getElementById("allow").onclick = () => location.href = new URL(location.href).searchParams.get("return_url") + "#token=${TOKEN}";</script>` }); });
      await p.route(/^https:\/\/api\.trello\.com\/1\/members\/me\/boards/, r => { const u = new URL(r.request().url()); r.fulfill({ status: u.searchParams.get("token") === TOKEN ? 200 : 401, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{ id: "b1", name: "Roadmap", closed: false }]) }); });
    };
    await T("W7D-02", async ({ p, ctx, ev, ok, go }) => {
      // same tab
      await go("settings/data"); await p.fill('#viewBody form[data-form="w5b-tr-key"] input[name="key"]', "0123456789abcdef0123456789abcdef"); await p.evaluate(() => document.querySelector('#viewBody form[data-form="w5b-tr-key"]').requestSubmit()); await settle(p);
      await Promise.all([p.waitForURL(/trello\.com\/1\/authorize/), p.click('#viewBody [data-act="w5b-tr-signin"]')]);
      await Promise.all([p.waitForURL(new RegExp("127\\.0\\.0\\.1")), p.click("#allow")]); await ready(p); await settle(p);
      const st = await ev(() => ({ token: (TrellisStorage.meta.get("w5bTrello", {}) || {}).token, hash: location.hash, pend: localStorage.getItem("w5bTrelloPendingAt") }));
      ok(st.token && st.token.length > 60 && !/token/.test(st.hash) && !st.pend, "same tab: token stored, fragment and pending marker removed");
      // an unsolicited #token= (no pending sign-in in this browser) is still ignored
      const q = await ctx.newPage(); await q.route(/^https?:\/\//, r => (/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
      await q.evaluate !== undefined; await q.goto(base + "/index.html"); await ready(q); await q.evaluate(() => { TrellisStorage.meta.set("w5bTrello", {}); localStorage.removeItem("w5bTrelloHandoff"); });
      await q.goto(base + "/index.html#token=ATTA" + "f".repeat(70)); await q.reload(); await ready(q);
      ok(!(await q.evaluate(() => (TrellisStorage.meta.get("w5bTrello", {}) || {}).token)), "a crafted #token= link without a pending sign-in is ignored");
      await q.close();
    }, { url: base + "/index.html", hash: "settings/data", clock: false, allowLocal: true, routes: trRoutes });
    await T("W7D-02b", async ({ p, ctx, ev, ok, go }) => {
      await go("settings/data"); await p.fill('#viewBody form[data-form="w5b-tr-key"] input[name="key"]', "0123456789abcdef0123456789abcdef"); await p.evaluate(() => document.querySelector('#viewBody form[data-form="w5b-tr-key"]').requestSubmit()); await settle(p);
      await ctx.route(/^https:\/\/trello\.com\/1\/authorize/, r => { r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>Trello</title><button id="allow">Allow</button><script>document.getElementById("allow").onclick = () => location.href = new URL(location.href).searchParams.get("return_url") + "#token=${TOKEN}";</script>` }); });
      const popP = ctx.waitForEvent("page", { timeout: 6000 }); await p.click('#viewBody [data-act="w5b-tr-signin"]'); const pop = await popP;
      ok(!!pop && await ev(() => !!localStorage.getItem("w5bTrelloPendingAt")), "installed web app: Trello opens in a new tab; the pending marker is in localStorage");
      await pop.waitForLoadState(); await Promise.all([pop.waitForURL(/127\.0\.0\.1/), pop.click("#allow")]); await ready(pop); await pop.waitForTimeout(300);
      const popState = await pop.evaluate(() => ({ token: (TrellisStorage.meta.get("w5bTrello", {}) || {}).token, banner: (document.querySelector("#w7dTrDone") || {}).textContent || "", hash: location.hash }));
      ok(popState.token && /close this tab/i.test(popState.banner) && !/token/.test(popState.hash), "the new tab accepts the token and says to go back: " + popState.banner.slice(0, 80));
      ok(await until(p, t => (TrellisStorage.meta.get("w5bTrello", {}) || {}).token === t, TOKEN), "the original tab got the token without a reload (hand-off)");
      await go("settings/data"); await p.click('#viewBody [data-act="w5b-tr-boards"]');
      await until(p, () => /1 boards found|Roadmap/.test(document.querySelector("#viewBody").textContent), null, 8000); // the list comes from the fake server
      ok(/1 boards found|Roadmap/.test(await p.textContent("#viewBody")), "boards load in the original tab with the handed-back token");
      await pop.close(); await p.reload(); await ready(p);
      ok(await ev(t => (TrellisStorage.meta.get("w5bTrello", {}) || {}).token === t && !localStorage.getItem("w5bTrelloPendingAt"), TOKEN), "token survives a reload; the marker is cleared");
      // a token posted on the channel is taken only while this tab waits for one (js/io/trello-handoff.js)
      const other = await ctx.newPage(); await other.goto(base + "/index.html"); await ready(other);
      const post = t => other.evaluate(x => { const c = new BroadcastChannel("trellis-trello"); c.postMessage({ type: "token", token: x }); setTimeout(() => c.close(), 100); }, t);
      const planted = "ATTA" + "bad0".repeat(16), asked = "ATTA" + "c0de".repeat(16), tok = () => ev(() => (TrellisStorage.meta.get("w5bTrello", {}) || {}).token);
      await ev(() => { window.__heard = 0; const c = new BroadcastChannel("trellis-trello"); c.onmessage = () => { window.__heard++; }; });
      await post(planted); await until(p, () => window.__heard === 1);
      ok(await tok() === TOKEN, "a token nobody asked for is not taken");
      await ev(() => sessionStorage.setItem("w5bTrelloPending", "1")); await post(asked); await until(p, () => window.__heard === 2);
      ok(await tok() === asked && await ev(() => !sessionStorage.getItem("w5bTrelloPending")), "the tab that waits for its sign-in takes it, once");
      await other.close();
    }, { url: base + "/index.html", hash: "settings/data", clock: false, allowLocal: true, routes: trRoutes, init: "window.TRELLIS_PLATFORM = 'pwa';" });
    stat.close();
  }

  /* W7D-03 SP-X05: tracking presence with two pages and the real sync server: B shows "Tracking on <device>", can take
     over (A stops and gives back the overlap) or stop A's timer; simultaneous starts resolve to the later one. */
  {
    const { loadConfig } = require("../../server/src/config"); const { createApp } = require("../../server/src/app"); const { createLogger } = require("../../server/src/log");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "w7d-srv-"));
    const TOKEN = "w7d-test-token-0123456789abcdef";
    const app = createApp(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_CORS_ORIGINS: "*", TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_RATE_MAX: "0" }), { logger: createLogger("silent") });
    const srv = await listen(app.server);
    await T("W7D-03", async ({ p: A, ctx, ok, errs }) => {
      const ctxB = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
      try {
        const B = await page(ctxB, { allowLocal: true, clock: false });
        const setup = (P, name) => P.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); }, [srv, TOKEN, name]);
        await setup(A, "Laptop"); await setup(B, "Phone");
        const sync = async P => { await P.evaluate(() => syncNow("selfhosted-web")); await P.evaluate(() => { render(); W7D.presenceCheck(); }); await P.waitForTimeout(150); };
        const tid = await A.evaluate(() => createTask({ title: "Write report", status: "next" }).id);
        await sync(A); await sync(B);
        ok(await B.evaluate(id => !!S.tasks[id], tid), "task synced to B");
        await A.evaluate(id => spStart(id, { silent: true }), tid); await A.evaluate(() => W7D.presenceCheck());
        await sync(A); await sync(B);
        const bTxt = await B.evaluate(() => (document.querySelector("#w7dPresence") || {}).textContent || "");
        ok(/Tracking on Laptop/.test(bTxt) && /Write report/.test(bTxt) && await B.evaluate(() => !S.settings.tracking), "B shows the running timer: " + bTxt.slice(0, 90));
        // B takes over
        await A.waitForTimeout(1100);
        await B.click('#w7dPresence [data-act="w7d-pres-here"]'); await B.waitForTimeout(100);
        ok(await B.evaluate(id => S.settings.tracking && S.settings.tracking.taskId === id, tid), "Track here starts tracking on B");
        await sync(B); await sync(A);
        const aState = await A.evaluate(() => ({ tr: S.settings.tracking, last: W7D.lastPresence, txt: (document.querySelector("#w7dPresence") || {}).textContent || "" }));
        ok(!aState.tr && aState.last === "moved" && /Tracking on Phone/.test(aState.txt), "A stopped (tracking moved) and now shows B's timer: " + aState.txt.slice(0, 80));
        // A stops B's timer remotely
        await A.click('#w7dPresence [data-act="w7d-pres-stop"]'); await A.waitForTimeout(100);
        ok(await A.evaluate(() => !document.querySelector("#w7dPresence")), "A hides the banner after Stop");
        await sync(A); await sync(B);
        ok(await B.evaluate(() => !S.settings.tracking && W7D.lastPresence === "stopped"), "B's timer stops on its next sync");
        await sync(A);
        ok(await A.evaluate(() => !document.querySelector("#w7dPresence")) && await B.evaluate(() => !document.querySelector("#w7dPresence")), "no device shows a timer any more");
        // simultaneous starts while not syncing: the later start wins after the merge
        await A.evaluate(id => { spStart(id, { silent: true }); W7D.presenceCheck(); }, tid); await A.waitForTimeout(60);
        await B.evaluate(id => { spStart(id, { silent: true }); W7D.presenceCheck(); }, tid);
        await sync(A); await sync(B); await sync(A);
        const fin = await Promise.all([A.evaluate(() => !!S.settings.tracking), B.evaluate(() => !!S.settings.tracking), A.evaluate(() => Object.keys(S.settings.trackPresence || {}).length)]);
        ok(!fin[0] && fin[1] && fin[2] >= 2, "both started offline → after syncing only the later start (B) keeps tracking; both entries kept: " + JSON.stringify(fin));
        errs.push(...B.errs);
      } finally { await ctxB.close(); }
    }, { allowLocal: true, clock: false });
    await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true });
  }

  /* W7D-04 OmniFocus 60: plug-in commands from the command palette, the task context menu (declared by the plug-in) and a
     rebindable key; a plug-in shared through sync shows and runs its commands on the second device once allowed. */
  const HELLO = `trellis.command("hello", "Say hello", async () => { await trellis.tasks.add({ title: "Hello from plug-in" }); });
trellis.command("flag", "Flag this task", async t => { if (t) await trellis.tasks.update(t.id, { tags: (t.tags || []).concat(["flagged"]) }); }, { context: "task" });`;
  await T("W7D-04", async ({ p, ctx, ev, ok, go, errs }) => {
    await ev(code => { localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [{ id: "pl1", name: "Hello", code, on: true }] })); OrgPlugins.sync(); }, HELLO);
    ok(await until(p, () => W7D.cmdList().length === 2 && W7D.cmdList().some(c => c.id === "flag" && c.context === "task")), "commands registered, one for the task menu");
    // command palette
    await ev(() => openPalette()); await settle(p); await p.fill("#pl-pal-q", "Say hello"); await p.dispatchEvent("#pl-pal-q", "input"); await settle(p);
    const palTxt = await p.textContent("#pl-pal-list");
    ok(/Commands/.test(palTxt) && /Say hello/.test(palTxt), "palette lists the plug-in command under Commands");
    await p.press("#pl-pal-q", "Enter");
    ok(await until(p, () => all().some(t => t.title === "Hello from plug-in")), "running it from the palette works");
    // task context menu
    const tid = await ev(() => createTask({ title: "Context target", status: "next" }).id); await go("next");
    await p.click(`#viewBody .row[data-id="${tid}"] .row-title`, { button: "right" }); await settle(p);
    const item = p.locator('#ctxMenu [data-cm="w7d-plg"]'); ok(await item.count() === 1 && /Flag this task/.test(await item.textContent()), "task menu shows the plug-in's task command (and not the other one)");
    await item.click(); ok(await until(p, id => (S.tasks[id].tags || []).includes("flagged"), tid), "the task command gets the task and changes it");
    // keyboard shortcut through the rebinding system
    await go("settings/integrations");
    const sec = await p.textContent("#viewBody"); ok(/Plug-in commands/.test(sec), "Settings lists plug-in commands");
    await p.click('#viewBody [data-act="ux-rebind"][data-v="plg.pl1.hello"]'); await settle(p); await p.keyboard.press("Alt+h"); await settle(p);
    ok(await ev(() => (S.settings.keyMap || {})["plg.pl1.hello"] === "Alt+h"), "Alt+H recorded for the command (settings.keyMap, synced)");
    await go("inbox"); await p.click("#viewHead", { position: { x: 5, y: 5 } }).catch(() => {}); await ev(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await p.keyboard.press("Alt+h");
    ok(await until(p, () => all().filter(t => t.title === "Hello from plug-in").length === 2), "the key runs the command");
    const keysTxt = await ev(() => { go("settings/keyboard"); return new Promise(r => setTimeout(() => r(document.querySelector("#viewBody").textContent), 250)); });
    ok(/Plug-in: Say hello/.test(keysTxt) || /Say hello/.test(keysTxt), "the command is listed with the other shortcuts");
    // shared through sync: second device
    await go("settings/integrations");
    await ev(() => { const b = document.querySelector('[data-act="w5b-plg-share"]'); b.click(); document.querySelector('[data-act="w5b-plg-share"]').click(); });
    const synced = await ev(() => JSON.parse(JSON.stringify(S.settings.syncedPlugins || [])));
    ok(synced.length === 1, "plug-in shared");
    const ctx2 = await browser.newContext({ locale: "en-US" });
    try {
      const q = await page(ctx2, { hash: "settings/integrations" });
      await q.evaluate(sp => { localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [] })); S.settings.syncedPlugins = sp; saveSettings(); OrgPlugins.sync(); render(); }, synced); await q.waitForTimeout(400);
      ok(await q.evaluate(() => W7D.cmdList().length === 0), "device B: nothing runs before it is allowed");
      await q.evaluate(() => go("settings/integrations")); await q.waitForTimeout(200);
      await q.click('[data-act="w5b-plg-allow"]'); await q.waitForTimeout(100); await q.click('[data-act="w5b-plg-allow"]');
      ok(await until(q, () => W7D.cmdList().length === 2), "device B: after allowing, its commands are registered");
      await q.evaluate(() => go("settings/integrations")); await q.waitForTimeout(250);
      ok(await q.locator('#viewBody [data-act="ox-plg-run"][data-v="hello"]').count() >= 1, "device B: run button for the shared plug-in's command");
      await q.click('#viewBody [data-act="ox-plg-run"][data-v="hello"]');
      ok(await until(q, () => all().some(t => t.title === "Hello from plug-in")), "device B: the shared command runs");
      const pal = await q.evaluate(async () => { openPalette(); await new Promise(r => setTimeout(r, 100)); const i = document.querySelector("#pl-pal-q"); i.value = "Say hello"; i.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 200)); const t = document.querySelector("#modalWrap").innerText; closeModal(); return t; });
      ok(/Say hello/.test(pal), "device B: in the command palette");
      errs.push(...q.errs);
    } finally { await ctx2.close(); }
  });

  /* W7D-05 SP-D15: plug-in catalogue — bundled, reviewed plug-ins installed from Settings (review + confirm), sandboxed like
     pasted plug-ins; each one works. */
  await T("W7D-05", async ({ p, ev, ok, go }) => {
    await go("settings/integrations");
    ok(await p.locator("#viewBody .w7d-cat-item").count() >= 3, "catalogue lists the bundled plug-ins");
    await p.click('#viewBody input[data-act-change="ox-plg-enable"]'); await settle(p);
    for (const k of ["sort-priority", "archive-old", "daily-summary", "snooze-week"]) {
      await p.click(`#viewBody [data-act="w7d-cat-install"][data-v="${k}"]`); await settle(p);
      ok(await p.locator(`#viewBody .w7d-cat-item[data-cat="${k}"] details[open] pre`).count() === 1, k + ": the code is shown before installing");
      await p.click(`#viewBody [data-act="w7d-cat-install"][data-v="${k}"]`); await settle(p);
    }
    ok(await ev(() => JSON.parse(localStorage.getItem("trellis-plugins-v1")).list.filter(x => x.catalog).length === 4), "installed into this device's plug-ins");
    ok(await until(p, () => W7D.cmdList().length === 4), "all four run (sandboxed frames)");
    ok(await ev(() => [...document.querySelectorAll("iframe[data-plugin]")].every(f => f.getAttribute("sandbox") === "allow-scripts")), "same sandbox as pasted plug-ins");
    // archive done older than N days
    const ids = await ev(() => { const a = createTask({ title: "Old done", status: "next" }); completeTask(a.id); S.tasks[a.id].completedAt = Date.now() - 40 * 864e5; saveTask(S.tasks[a.id]); const b = createTask({ title: "Recent done", status: "next" }); completeTask(b.id); S.tasks[b.id].completedAt = Date.now() - 5 * 864e5; saveTask(S.tasks[b.id]); return [a.id, b.id]; });
    await ev(() => W7D.runCommand("cat-archive-old", "archive-old"));
    ok(await until(p, () => !!document.querySelector('#modalWrap form[data-form="w5b-plg-form"] input[name="value"]')), "it asks for the number of days");
    await p.fill('#modalWrap form[data-form="w5b-plg-form"] input[name="value"]', "30"); await p.click('#modalWrap form[data-form="w5b-plg-form"] button.primary');
    ok(await until(p, ([a]) => S.tasks[a].status === "archived", ids), "the 40-day-old done task is archived");
    ok(await ev(([, b]) => S.tasks[b].status === "done", ids), "the recent one stays done");
    // sort by priority
    await go("next"); await ev(() => W7D.runCommand("cat-sort-priority", "sort-priority"));
    ok(await until(p, () => lpGet("sort:next") === "priority"), "Sort by priority sorts the open list");
    // snooze from the task menu
    const tid = await ev(() => createTask({ title: "Snooze me", status: "next" }).id); await go("next");
    await p.click(`#viewBody .row[data-id="${tid}"] .row-title`, { button: "right" }); await settle(p);
    await p.click('#ctxMenu [data-cm="w7d-plg"]:has-text("Snooze a week")');
    ok(await until(p, id => S.tasks[id].start === "2026-11-23", tid), "Snooze a week (task menu) starts the task in 7 days");
    // daily summary
    await ev(() => W7D.runCommand("cat-daily-summary", "daily-summary"));
    ok(await until(p, () => /Daily summary 2026-11-16/.test((document.querySelector("#modalWrap") || {}).textContent || "") && /Done today: 0/.test(document.querySelector("#modalWrap").textContent)), "Daily summary shows today's work");
  });

  /* W7D-06 Vikunja VK-P06: Unsplash search for backgrounds with the user's access key (fake API), hotlinked photo,
     download endpoint pinged, attribution under the list; graceful on the claude.ai page. */
  await T("W7D-06", async ({ p, ev, ok, go }) => {
    const pid = await ev(() => createProject({ name: "Trip" }).id); await go("project-" + pid);
    await ev(id => ACT["ux-theme"]({ dataset: { route: "project-" + id } }), pid); await settle(p);
    ok(await p.locator('#modalWrap form[data-form="w7d-uns-key"]').count() === 1, "theme dialog offers Unsplash with a key form");
    await p.fill('#modalWrap form[data-form="w7d-uns-key"] input[name="key"]', "unsplash-key-1234567890"); await p.press('#modalWrap form[data-form="w7d-uns-key"] input[name="key"]', "Enter"); await settle(p);
    await p.fill('#modalWrap form[data-form="w7d-uns-q"] input[name="q"]', "mountains"); await p.press('#modalWrap form[data-form="w7d-uns-q"] input[name="q"]', "Enter");
    ok(await until(p, () => document.querySelectorAll('#modalWrap [data-act="w7d-uns-use"]').length === 2), "search results shown");
    const reqs = await ev(() => window.__uns);
    ok(reqs[0].auth === "Client-ID unsplash-key-1234567890" && /query=mountains/.test(reqs[0].url), "API called with Client-ID: " + reqs[0].url);
    ok(/Jane Doe/.test(await p.textContent("#modalWrap .w7d-uns")), "photographer names under the thumbnails");
    await p.click('#modalWrap [data-act="w7d-uns-use"][data-v="ph1"]'); await settle(p);
    const th = await ev(id => S.projects[id].theme, pid);
    ok(th && th.bg === "url:https://images.unsplash.com/photo-1?ixid=abc&w=1080" && th.credit && th.credit.author === "Jane Doe", "theme uses the hotlinked Unsplash URL with credit: " + JSON.stringify(th));
    ok(await until(p, () => window.__uns.some(r => /\/photos\/ph1\/download/.test(r.url) && r.auth === "Client-ID unsplash-key-1234567890")), "download endpoint triggered (Unsplash guideline)");
    await ev(() => closeModal()); await settle(p);
    const cr = await ev(() => { const c = document.querySelector("#w7dCredit"); return c ? { t: c.textContent, links: [...c.querySelectorAll("a")].map(a => a.href) } : null; });
    ok(cr && /Photo by Jane Doe on Unsplash/.test(cr.t) && cr.links.every(h => /utm_source=trellis/.test(h)), "attribution under the list with UTM links: " + JSON.stringify(cr));
    ok(await ev(() => document.body.classList.contains("ux-themed") && /images\.unsplash\.com/.test(document.querySelector("#scroll").style.getPropertyValue("--ux-bg"))), "the background shows");
    // the claude.ai page can't reach Unsplash: the dialog says so
    await ev(id => { window.claude = { use: () => null }; ACT["ux-theme"]({ dataset: { route: "project-" + id } }); }, pid); await settle(p);
    ok(/needs the Trellis apps/.test(await p.textContent("#modalWrap .w7d-uns")) && !(await p.locator('#modalWrap form[data-form="w7d-uns-q"]').count()), "artifact: a note instead of the search");
    await ev(() => { delete window.claude; closeModal(); });
    // a non-Unsplash url: background is refused
    ok(await ev(() => UX.resolveBg("url:https://evil.example/x.jpg") === null && UX.resolveBg('url:https://images.unsplash.com/a")') === null), "only images.unsplash.com URLs are used");
  }, {
    routes: async p => {
      await p.addInitScript(() => { window.__uns = []; });
      await p.route(/^https:\/\/api\.unsplash\.com\//, async r => {
        const u = r.request().url(); const h = r.request().headers(); await r.request().frame().evaluate(([url, auth]) => window.__uns.push({ url, auth }), [u, h.authorization || ""]).catch(() => {});
        const cors = { "access-control-allow-origin": "*" };
        if (/\/search\/photos/.test(u)) return r.fulfill({ status: h.authorization === "Client-ID unsplash-key-1234567890" ? 200 : 401, contentType: "application/json", headers: cors, body: JSON.stringify({ total: 2, results: [
          { id: "ph1", alt_description: "snowy peaks", urls: { regular: "https://images.unsplash.com/photo-1?ixid=abc&w=1080", small: "https://images.unsplash.com/photo-1?ixid=abc&w=400", thumb: "https://images.unsplash.com/photo-1?w=200" }, user: { name: "Jane Doe", links: { html: "https://unsplash.com/@jane" } }, links: { download_location: "https://api.unsplash.com/photos/ph1/download?ixid=abc" } },
          { id: "ph2", urls: { regular: "https://images.unsplash.com/photo-2?w=1080", small: "https://images.unsplash.com/photo-2?w=400" }, user: { name: "Max Roe", links: { html: "https://unsplash.com/@max" } }, links: {} },
          { id: "bad", urls: { regular: "https://evil.example/x.jpg", small: "https://evil.example/y.jpg" }, user: { name: "X" } }] }) });
        return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: "{}" });
      });
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
      await p.route(/^https:\/\/images\.unsplash\.com\//, r => r.fulfill({ status: 200, contentType: "image/png", body: png }));
    },
  });

  /* W7D-07 TickTick 37: files over 5 MB go to IndexedDB in chunks (cap per device, default 50 MB, configurable) with clear
     messages; the task keeps only a record (syncs), the file stays on this device; other devices say where it is. */
  await T("W7D-07", async ({ p, ev, ok, go }) => {
    const id = await ev(() => createTask({ title: "Design files", status: "next" }).id);
    await ev(async id => { const small = new File([new Uint8Array(1024)], "note.txt", { type: "text/plain" }); const big = new File([new Uint8Array(8 * 1024 * 1024).fill(7)], "mockups.psd", { type: "image/vnd.adobe.photoshop" }); await localAttach(S.tasks[id], [small, big]); }, id);
    const at = await ev(id => S.tasks[id].attachments.map(a => ({ name: a.name, data: !!a.data, local: a.local || null, size: a.size, dev: a.device === TrellisStorage.deviceId() })), id);
    ok(at.length === 2 && at[0].data && !at[0].local && at[1].local === "idb" && !at[1].data && at[1].dev, "small file inline, 8 MB file kept in IndexedDB (no data in the task): " + JSON.stringify(at));
    ok(await ev(() => W7D.lastAttMsg === "local"), "the user is told it stays on this device");
    const size = await ev(async id => { const a = S.tasks[id].attachments[1]; const b = await (await fetch(attSrc(a))).blob(); return b.size; }, id);
    ok(size === 8 * 1024 * 1024, "the file opens from the attachment link (blob URL): " + size);
    const chunks = await ev(async id => { const a = S.tasks[id].attachments[1]; const db = await new Promise(r => { const q = indexedDB.open("trellis-w7d-files"); q.onsuccess = () => r(q.result); }); const keys = await new Promise(r => { const q = db.transaction("chunks").objectStore("chunks").getAllKeys(); q.onsuccess = () => r(q.result); }); db.close(); return keys.filter(k => k.startsWith(a.id + ":")).length; }, id);
    ok(chunks === 2, "stored in 4 MB chunks: " + chunks);
    const snap = await ev(id => JSON.stringify(buildSnapshot().tasks[id].attachments[1]).length, id);
    ok(snap < 400, "the synced task carries only the record, not the file (" + snap + " bytes)");
    await p.reload(); await ready(p); await p.waitForTimeout(300);
    ok(await until(p, id => W7D.files.urls.has(S.tasks[id].attachments[1].id), id), "after a reload the file is available again");
    // drawer note
    await ev(id => openDrawer(id), id); await settle(p);
    ok(/on this device only/.test(await p.textContent("#drawer")), "drawer says it is on this device only");
    // cap
    await go("settings/data"); await p.fill('#viewBody input[data-act-change="w7d-att-cap"]', "10"); await p.dispatchEvent('#viewBody input[data-act-change="w7d-att-cap"]', "change"); await settle(p);
    ok(await ev(() => W7D.files.capMB() === 10), "cap configurable (10 MB)");
    await ev(async id => { await localAttach(S.tasks[id], [new File([new Uint8Array(12 * 1024 * 1024)], "video.mp4", { type: "video/mp4" })]); }, id);
    ok(await ev(id => W7D.lastAttMsg === "cap" && S.tasks[id].attachments.length === 2, id), "a 12 MB file over the cap is refused with a message");
    // another device sees where the file is
    await ev(id => { const t = S.tasks[id]; t.attachments[1] = Object.assign({}, t.attachments[1], { device: "dOther", deviceName: "Desk PC" }); saveTask(t); openDrawer(id); }, id); await settle(p);
    ok(/stored on Desk PC only/.test(await p.textContent("#drawer")), "other devices: “stored on Desk PC only”");
    ok(await ev(id => attSrc(S.tasks[id].attachments[1]).startsWith("data:text/plain"), id), "its link explains instead of failing");
    // cleanup of orphaned files
    const aid = await ev(id => { const t = S.tasks[id]; const a = t.attachments[1]; t.attachments = t.attachments.slice(0, 1); saveTask(t); return a.id; }, id);
    await ev(() => W7D.sweepFiles());
    ok(await ev(async a => !(await W7D.files.getFile(a)), aid), "files no task refers to are removed by the sweep");
  }, { clock: false });

  /* W7D-08 Mindwtr A21: Duplicate leaves file attachments behind and gives checklist items new ids; done rows (History)
     offer a copy button. */
  await T("W7D-08", async ({ p, ev, ok, go }) => {
    const id = await ev(() => createTask({ title: "Packing list", status: "someday", steps: [{ id: "s1", text: "Passport", done: true }, { id: "s2", text: "Charger", done: false }], links: [{ title: "visa", url: "https://example.org/visa" }], attachments: [{ id: "a1", name: "map.pdf", type: "application/pdf", size: 3, data: "data:application/pdf;base64,AAA=" }] }).id);
    const c = await ev(id => { const c = duplicateTaskAction(id); return { att: (c.attachments || []).length, steps: c.steps.map(s => [s.id, s.text, s.done]), links: c.links.length, srcAtt: S.tasks[id].attachments.length }; }, id);
    ok(c.att === 0 && c.srcAtt === 1, "file attachments stay with the original");
    ok(c.steps.length === 2 && c.steps.every(s => s[0] !== "s1" && s[0] !== "s2") && c.steps[0][2] === true && c.steps[1][2] === false, "checklist items: new ids, checked state kept " + JSON.stringify(c.steps));
    ok(c.links === 1, "links are copied");
    const did = await ev(() => { const t = createTask({ title: "Weekly report", status: "next" }); completeTask(t.id); return t.id; });
    await go("history"); await settle(p);
    const btn = p.locator(`#viewBody .row[data-id="${did}"] [data-act="w7d-dup"]`);
    ok(await btn.count() === 1, "done row has a duplicate button");
    await p.hover(`#viewBody .row[data-id="${did}"]`); await btn.click(); await settle(p);
    ok(await ev(id => all().some(t => t.title === "Weekly report" && t.id !== id && t.status === "inbox"), did), "it makes an open copy in the Inbox");
  });

  /* W7D-09 TickTick lunar: embedded table (Lunar New Year 2027 = Feb 6), festivals and solar terms in the calendar, lunar repeats. */
  await T("W7D-09", async ({ p, ev, ok, go }) => {
    await ev(() => Lazy.load("calendar")); // lunar labels in the grid: the calendar page's Lazy group (lunar-festivals.js, holidays.js)
    await ev(() => { S.settings.calLunar = true; S.settings.calHolidays = false; saveSettings(); S.ui.calMode = "month"; S.ui.calDay = "2027-02-10"; go("calendar"); }); await settle(p);
    const cell = d => ev(d => { const c = document.querySelector(`#viewBody .tc-cell[data-v="${d}"] .w6u-lunar`); return c ? [c.textContent, c.title] : null; }, d);
    const ny = await cell("2027-02-06"); const eve = await cell("2027-02-05"); const plain = await cell("2027-02-10");
    ok(ny && /Spring Festival/.test(ny[0]) && /正月 初一/.test(ny[1]), "Feb 6 2027 is Lunar New Year: " + JSON.stringify(ny));
    ok(eve && /New Year's Eve/.test(eve[0]), "Feb 5 2027 is New Year's Eve: " + JSON.stringify(eve));
    ok(plain && plain[0] === "5" && /初五/.test(plain[1]), "an ordinary day shows the lunar day (a number in the English UI since wave 10, W10U-08): " + JSON.stringify(plain));
    await ev(() => { S.ui.calDay = "2026-12-10"; render(); }); await settle(p);
    const ws = await cell("2026-12-22"); ok(ws && /Winter Solstice/.test(ws[0]) && /冬至/.test(ws[1]), "solar term on Dec 22 2026: " + JSON.stringify(ws));
    await ev(() => { S.ui.calDay = "2026-09-10"; render(); }); await settle(p);
    const ma = await cell("2026-09-25"); ok(ma && /Mid-Autumn/.test(ma[0]), "Mid-Autumn festival 2026-09-25: " + JSON.stringify(ma));
    // yearly lunar repeat: 2026-02-17 (lunar 1/1) → 2027-02-06
    const id = await ev(() => { const t = createTask({ title: "Visit family", status: "next", due: "2026-02-17" }); updateTask(t.id, { ttRepeat: { kind: "lunar" } }); return t.id; });
    await ev(id => completeTask(id), id); await settle(p);
    ok(await ev(() => all().some(t => t.title === "Visit family" && t.due === "2027-02-06" && t.status !== "done")), "yearly lunar repeat: next Lunar New Year is 2027-02-06");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
