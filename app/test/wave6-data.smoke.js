/* Wave-6 data / sync / integration fixes (wave6-data.js (now js/calendar/ics-fetch.js, js/integrations/planner-plan-bucket.js, js/integrations/plugin-api-folders.js, js/review/next-action-fed.js, js/sync/http-banner.js) and targeted fixes in earlier modules). Test ids W6D-xx are
   cited in docs/benchmarks/FULL-*.md. Run: node app/test/wave6-data.smoke.js */
"use strict";
const { browserType: chromium, settle, until } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const { skipFixedE2E } = require("./e2e-lib.js"); // remote providers: answer the encryption step "without" (suites from before encryption by default)
const http = require("http");
const fs = require("fs");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
let n = 0; const fails = []; let browser;
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US" }, o.tz ? { timezoneId: o.tz } : {})); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  // Network is off except the local servers a test starts (127.0.0.1).
  await p.route(/^https?:\/\//, r => (o.allowLocal && /^https?:\/\/127\.0\.0\.1[:/]/.test(r.request().url()) ? r.continue() : r.abort()));
  if (o.routes) await o.routes(p);
  if (o.init) await p.addInitScript(o.init, o.initArg);
  if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto((o.url || APP) + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await p.evaluate(() => Lazy.load("plugins")); await skipFixedE2E(p);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(200));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ctx, ev, wait, ok, go }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const qa = async (p, text) => { await p.fill("#qa", text); await p.waitForTimeout(80); if (await p.evaluate(() => { const s = document.getElementById("qaTokens"); return !!s && !s.hidden; })) await p.press("#qa", "Escape"); await p.press("#qa", "Enter"); await p.waitForTimeout(250); };
const listen = srv => new Promise(r => srv.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${srv.address().port}`)));
const ICS = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:w6d-1\r\nDTSTART:20261118T090000\r\nDTEND:20261118T100000\r\nSUMMARY:Board meeting\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

(async () => {
  browser = await chromium.launch();

  /* W6D-01 Todoist 20: a Todoist date (planned) gets the time-zone picker; calendar, row chip and reminders follow the zone */
  await T("W6D-01", async ({ p, ev, ok, go }) => {
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); go("inbox"); }); await settle(p);
    await qa(p, "Call New York office tomorrow at 9am");
    const id = await ev(() => (all().find(t => t.title === "Call New York office") || {}).id);
    const t0 = await ev(id => [S.tasks[id].planned, S.tasks[id].due], id);
    ok(t0[0] === "2026-11-17T09:00" && !t0[1], "Todoist quick add stores the date as planned: " + JSON.stringify(t0));
    await ev(id => { S.tasks[id].reminders = [{ id: "r1", type: "abs", at: "2026-11-17T08:30" }]; S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, id); await settle(p);
    ok(await ev(() => !!document.querySelector('#drawer select[data-act-change="w5b-tz"]')), "the time-zone picker is in its details");
    await p.selectOption('#drawer select[data-act-change="w5b-tz"]', "America/New_York"); await settle(p);
    const line = await ev(() => (document.querySelector("#drawer .w5b-tzline") || {}).textContent || "");
    ok(/Date: 9:00 AM in New York = 2:00 PM your time/.test(line), "panel line: " + line);
    const cal = await ev(id => calItems("2026-11-17", "2026-11-17").filter(i => i.id === id).map(i => i.day + " " + i.min), id);
    ok(cal.includes("2026-11-17 840"), "calendar puts it at 14:00 London: " + cal);
    const rem = await ev(id => activeReminderTimes(S.tasks[id]).map(x => x.at), id);
    ok(JSON.stringify(rem) === JSON.stringify(["2026-11-17T13:30"]), "a reminder at 8:30 New York fires at 13:30 London: " + JSON.stringify(rem));
    await ev(() => closeDrawer()); await go("inbox");
    const chip = await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"] .w5b-tzchip`); return r ? r.textContent.trim() : ""; }, id);
    ok(/2:00 PM here/.test(chip), "row chip: " + chip);
  }, { tz: "Europe/London" });

  /* W6D-02 Todoist 89: karma penalty also counts passed Todoist dates (planned) in the Todoist style */
  await T("W6D-02", async ({ ev, ok }) => {
    const k = () => ev(() => karmaPenalty());
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); });
    const k0 = await k();
    await ev(() => { for (let i = 0; i < 3; i++) createTask({ title: "Late date " + i, status: "next", planned: "2026-11-05" }); createTask({ title: "Recent date", status: "next", planned: "2026-11-14" }); });
    const k1 = await k();
    ok(k1 === k0 + 6, `3 tasks whose date passed 11 days ago cost 6 points (2 each), the 2-day-old one nothing: ${k0} → ${k1}`);
    const other = await ev(() => { localStorage.clear(); S.settings.quickAddMode = "mindwtr"; S.settings.plannedOverdue = false; saveSettings(); TrellisStorage.meta.set("w5dKarma", {}); return karmaPenalty(); });
    ok(other === 0, "with past planned dates not counted as overdue (other styles), planned dates cost nothing: " + other);
  });

  /* W6D-03 Todoist 2: bare weekday abbreviations in the Todoist style */
  await T("W6D-03", async ({ p, ev, ok }) => {
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); go("inbox"); }); await settle(p);
    for (const s of ["Dentist wed at 3pm", "Call mum sun", "Buy sun cream", "Update sat nav", "Gym mon 7am"]) await qa(p, s);
    const r = await ev(() => Object.fromEntries(all().map(t => [t.title, t.planned || t.due || null])));
    ok(r["Dentist"] === "2026-11-18T15:00", "“Dentist wed at 3pm” → Wednesday 15:00: " + JSON.stringify(r));
    ok(r["Call mum"] === "2026-11-22" && r["Gym"] === "2026-11-23T07:00", "at the end or before a time they are dates (sun → Sunday, mon 7am → next Monday)");
    ok(r["Buy sun cream"] === null && r["Update sat nav"] === null, "followed by another word they stay words (“sun cream”, “sat nav”)");
    const mw = await ev(() => { const x = QuickAdd.parse("Dentist wed at 3pm", { mode: "mindwtr", now: new Date(2026, 10, 16, 10) }); return [x.title, x.due]; });
    ok(mw[0] === "Dentist wed", "other styles keep the old rule (bare wed is a word): " + JSON.stringify(mw));
  });

  /* W6D-04: no "What's the next action?" prompt for projects fed by an integration */
  await T("W6D-04", async ({ ev, ok, wait }) => {
    const ids = await ev(() => {
      const a = createProject({ name: "Flagged email (Outlook)" }); const b = createProject({ name: "Kitchen" }); const c = createProject({ name: "Calendar imports" });
      TrellisStorage.meta.set("gxSources", [{ id: "s1", type: "outlookMail", projectName: "", writeBack: false }]);
      S.settings.gxCal = { importProjectId: c.id }; saveSettings();
      const t1 = createTask({ title: "Contract review", status: "next", projectId: a.id, ext: { system: "outlook-mail", id: "M1", source: "s1", syncedAt: 1 } });
      const t2 = createTask({ title: "Paint wall", status: "next", projectId: b.id });
      const t3 = createTask({ title: "Dentist", status: "next", projectId: c.id, gxCal: { id: "E1" } });
      return { a: a.id, b: b.id, t1: t1.id, t2: t2.id, t3: t3.id };
    });
    const modal = () => ev(() => { const m = document.querySelector("#modalWrap"); return m && !m.hidden && getComputedStyle(m).display !== "none" ? m.innerText : ""; });
    await ev(id => { go("project-" + S.tasks[id].projectId); completeTask(id); }, ids.t1); await wait(700);
    const m1 = await modal(); await ev(id => { go("project-" + S.tasks[id].projectId); completeTask(id); }, ids.t3); await wait(700);
    const m3 = await modal();
    ok(!/next action/i.test(m1) && !/next action/i.test(m3) && await ev(() => W6D.skippedPrompt === 2), "Outlook-fed and calendar-import projects: no prompt (" + JSON.stringify([m1.slice(0, 60), m3.slice(0, 60)]) + ")");
    await ev(id => { go("project-" + S.tasks[id].projectId); completeTask(id); }, ids.t2); await wait(700);
    ok(/next action/i.test(await modal()), "an ordinary project still asks for the next action");
    ok(await ev(() => !W6D.fedByIntegration(createProject({ name: "Imported once" })) && W6D.fedByIntegration(Object.assign(createProject({ name: "Issues" }), { gxCalSync: true }))), "rule: one-time imports still prompt; calendar-synced projects don't");
  });

  /* W6D-05: calendar URL feeds whose host sends no CORS headers load through the user's Trellis Sync server
     (real server process code, SSRF-safe /v1/fetch-ics) and through the desktop shell (Tauri fetch_ics) */
  {
    const feed = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/calendar" }); res.end(ICS); }); // no CORS headers
    const feedBase = await listen(feed);
    const { loadConfig } = require("../../server/src/config"); const { createApp } = require("../../server/src/app"); const { createLogger } = require("../../server/src/log");
    const dataDir = fs.mkdtempSync(path.join(require("os").tmpdir(), "w6d-srv-"));
    const TOKEN = "w6d-test-token-0123456789abcdef";
    const app = createApp(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_CORS_ORIGINS: "*", TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_RATE_MAX: "0" }), { logger: createLogger("silent") });
    const srvBase = await listen(app.server);
    await T("W6D-05", async ({ p, ev, ok, go, wait }) => {
      const direct = await ev(u => fetch(u).then(() => "read", e => "blocked: " + e.message), feedBase + "/cal.ics");
      ok(/^blocked/.test(direct), "the browser can't read the feed itself (no CORS): " + direct);
      await ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); }, [srvBase, TOKEN]);
      await go("settings/calendar"); await p.fill('form[data-form="vx-ics-add"] input[name="name"]', "Board"); await p.fill('form[data-form="vx-ics-add"] input[name="url"]', feedBase + "/cal.ics"); await p.press('form[data-form="vx-ics-add"] input[name="url"]', "Enter");
      await p.waitForFunction(() => Object.values(W6D.icsVia).length > 0, null, { timeout: 5000 }).catch(() => {});
      const r = await ev(() => { const f = S.settings.vxIcs.find(x => x.name === "Board"); return { via: W6D.icsVia[f.id], events: (window.externalCalendarEvents ? [] : []).length, ev: (TRELLIS_CALENDAR_OVERLAYS || []).flatMap(o => o("2026-11-18", "2026-11-18")).map(e => e.title) }; });
      ok(r.via === "server" && r.ev.includes("Board meeting"), "fetched through the sync server and shown: " + JSON.stringify(r));
      // Server refuses a private address that the operator didn't allow, and the app shows the reason
      const res = await ev(([u, t]) => fetch(u + "/v1/fetch-ics?url=" + encodeURIComponent("http://169.254.169.254/latest/meta-data"), { headers: { Authorization: "Bearer " + t } }).then(r => r.status + " " + r.statusText), [srvBase, TOKEN]);
      ok(/^403/.test(res), "metadata address refused by the server: " + res);
    }, { allowLocal: true, clock: false });
    await T("W6D-05b", async ({ p, ev, ok, go }) => {
      await go("settings/calendar"); await p.fill('form[data-form="vx-ics-add"] input[name="url"]', "https://calendar.example.org/team.ics"); await p.press('form[data-form="vx-ics-add"] input[name="url"]', "Enter");
      await p.waitForFunction(() => Object.values(W6D.icsVia).length > 0, null, { timeout: 5000 }).catch(() => {});
      const r = await ev(() => ({ via: Object.values(W6D.icsVia)[0], calls: window.__tauriCalls, ev: (TRELLIS_CALENDAR_OVERLAYS || []).flatMap(o => o("2026-11-18", "2026-11-18")).map(e => e.title) }));
      ok(r.via === "desktop" && r.calls.length === 1 && r.calls[0][0] === "fetch_ics" && r.calls[0][1].url === "https://calendar.example.org/team.ics" && r.ev.includes("Board meeting"), "desktop shell: Tauri command fetch_ics used when the browser fetch fails: " + JSON.stringify(r));
    }, { clock: false, initArg: ICS, init: ics => { window.__tauriCalls = []; window.__TAURI__ = { core: { invoke: async (cmd, args) => { window.__tauriCalls.push([cmd, args]); if (cmd === "fetch_ics") return ics; throw new Error("unknown command " + cmd); } } }; } });
    await T("W6D-05c", async ({ p, ev, ok, go }) => {
      await go("settings/calendar"); await p.fill('form[data-form="vx-ics-add"] input[name="url"]', "https://calendar.example.org/team.ics"); await p.press('form[data-form="vx-ics-add"] input[name="url"]', "Enter");
      await p.waitForTimeout(800); const txt = await p.textContent("#viewBody");
      ok(/Download the \.ics file|Import \.ics file instead/.test(txt), "without a server or desktop shell the old hint stays (file import)");
    }, { clock: false });
    await new Promise(r => app.server.close(r)); feed.close(); fs.rmSync(dataDir, { recursive: true, force: true });
  }

  /* W6D-06 Microsoft To Do 48: Planner default plan + bucket → tasks created in Trellis are created in Planner; deletions too */
  await T("W6D-06", async ({ p, ev, ok, go }) => {
    await ev(() => {
      const G = window.__G = { calls: [], tasks: [{ id: "P1", title: "Q4 plan", percentComplete: 50, priority: 5, createdDateTime: "2026-11-10T07:00:00Z", dueDateTime: "2026-11-25T00:00:00Z", "@odata.etag": 'W/"e1"' }], n: 1 };
      TrellisStorage.meta.set("gxMs", { accessToken: "ms-token" });
      TrellisStorage.meta.set("gxSources", [{ id: "pl1", type: "planner", projectName: "Planner", writeBack: false }]);
      GXUI.fetch = async (url, o = {}) => {
        const u = new URL(url); const m = o.method || "GET"; const h = o.headers || {}; G.calls.push({ m, path: u.pathname, body: o.body || "", ifMatch: h["If-Match"] || "" });
        const J = (b, s = 200) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        if (h.Authorization !== "Bearer ms-token") return J({ error: { code: "InvalidAuthenticationToken" } }, 401);
        const pth = u.pathname.replace(/^\/v1\.0/, "");
        if (pth === "/me/planner/tasks") return J({ value: G.tasks });
        if (pth === "/me/planner/plans") return J({ value: [{ id: "PLAN1", title: "Marketing" }, { id: "PLAN2", title: "Home" }] });
        if (pth === "/planner/plans/PLAN1/buckets") return J({ value: [{ id: "B1", name: "To do" }, { id: "B2", name: "Doing" }] });
        if (pth === "/planner/tasks" && m === "POST") { const b = JSON.parse(o.body); if (!b.planId || !b.title) return J({ error: { code: "BadRequest" } }, 400); const t = Object.assign({ id: "P" + (++G.n), percentComplete: 0, createdDateTime: "2026-11-16T10:00:00Z", "@odata.etag": 'W/"n' + G.n + '"' }, b); G.tasks.push(t); return J(t, 201); }
        let mm = /^\/planner\/tasks\/([^/]+)$/.exec(pth);
        if (mm && m === "DELETE") { const i = G.tasks.findIndex(x => x.id === mm[1]); if (i < 0) return J({}, 404); if (h["If-Match"] !== G.tasks[i]["@odata.etag"]) return J({ error: { code: "PreconditionFailed" } }, 412); G.tasks.splice(i, 1); return new Response(null, { status: 204 }); }
        if (mm && m === "PATCH") { const t = G.tasks.find(x => x.id === mm[1]); if (h["If-Match"] !== t["@odata.etag"]) return J({}, 412); Object.assign(t, JSON.parse(o.body)); t["@odata.etag"] = 'W/"e' + (++G.n) + '"'; return new Response(null, { status: 204 }); }
        return J({ error: { code: "NotFound", message: pth } }, 404);
      };
    });
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => all().some(t => t.title === "Q4 plan" && S.projects[t.projectId].name === "Planner")), "Planner task imported into the Planner project");
    await go("settings/integrations");
    await p.click('#viewBody [data-act="w6d-pl-load"][data-v="pl1"]'); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="w6d-pl-plan"][data-v="pl1"]', "PLAN1"); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="w6d-pl-bucket"][data-v="pl1"]', "B2"); await settle(p);
    const src = await ev(() => TrellisStorage.meta.get("gxSources", [])[0]);
    ok(src.planId === "PLAN1" && src.bucketId === "B2" && src.writeBack === true && src.planTitle === "Marketing", "default plan and bucket saved on the source: " + JSON.stringify(src));
    const id = await ev(() => { const pj = Object.values(S.projects).find(x => x.name === "Planner"); return createTask({ title: "Launch blog post", status: "next", projectId: pj.id, due: "2026-11-30", priority: 3 }).id; });
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    const post = await ev(() => __G.calls.filter(c => c.m === "POST")); const made = await ev(() => __G.tasks.find(t => t.title === "Launch blog post"));
    ok(post.length === 1 && made && made.planId === "PLAN1" && made.bucketId === "B2" && /^2026-11-30/.test(made.dueDateTime) && made.priority === 3, "new Trellis task created in Planner: " + JSON.stringify(made));
    const ext = await ev(id => S.tasks[id].ext, id);
    ok(ext && ext.system === "planner" && ext.id === made.id && ext.ref && ext.ref.etag, "the Trellis task is linked to it: " + JSON.stringify(ext));
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => __G.calls.filter(c => c.m === "POST").length === 1 && __G.tasks.filter(t => t.title === "Launch blog post").length === 1 && all().filter(t => t.title === "Launch blog post").length === 1), "no duplicates on the next sync");
    await ev(id => trashTask(id, { silent: true }), id); await ev(() => GXUI.syncSources(null, true)); await settle(p);
    const del = await ev(() => __G.calls.filter(c => c.m === "DELETE"));
    ok(del.length === 1 && /^W\//.test(del[0].ifMatch) && !(await ev(() => __G.tasks.some(t => t.title === "Launch blog post"))), "deleting it in Trellis deletes it in Planner (If-Match): " + JSON.stringify(del));
    await ev(() => { TrellisStorage.meta.set("gxSources", TrellisStorage.meta.get("gxSources", []).map(s => Object.assign(s, { planId: "" }))); const pj = Object.values(S.projects).find(x => x.name === "Planner"); createTask({ title: "Stays local", status: "next", projectId: pj.id }); });
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => !__G.tasks.some(t => t.title === "Stays local")), "without a default plan new tasks stay in Trellis (edits still flow back)");
  });

  /* W6D-07 SP gap 6: OneDrive reads files through @microsoft.graph.downloadUrl (no Authorization header), not the 302 /content */
  await T("W6D-07", async ({ p, ev, ok }) => {
    const r = await ev(async () => {
      const calls = []; const files = new Map();
      const other = buildSnapshot(); const tpl = createTask({ title: "tmp", status: "next" }); const t = JSON.parse(JSON.stringify(tpl)); purgeTask && purgeTask(tpl.id);
      Object.assign(t, { id: "other-1", title: "From the other device", updatedAt: Date.now() + 1000 });
      Object.assign(other, { deviceId: "other-device", deviceName: "Laptop", savedAt: Date.now() + 1000, tasks: { "other-1": t }, tombstones: {} });
      files.set("od-other", { id: "od-other", name: "trellis-sync-other-device.json", text: JSON.stringify(other) });
      TrellisStorage.meta.set("gxMs", { accessToken: "od-token" });
      GXUI.fetch = async (url, o = {}) => {
        const u = new URL(url); const m = o.method || "GET"; const auth = (o.headers || {}).Authorization || ""; calls.push(m + " " + u.host + u.pathname + (auth ? " +auth" : ""));
        const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        if (u.hostname === "dl.onedrive.test") { const f = files.get(decodeURIComponent(u.pathname.slice(1))); return f && !auth && u.searchParams.get("tempauth") ? new Response(f.text) : J({}, 401); }
        if (auth !== "Bearer od-token") return J({}, 401);
        const pth = decodeURIComponent(u.pathname.replace(/^\/v1\.0/, ""));
        if (/^\/me\/drive\/special\/approot:\/Trellis Sync:\/children$/.test(pth)) return J({ value: [...files.values()].map(f => ({ id: f.id, name: f.name, lastModifiedDateTime: "2026-11-16T10:00:00Z", file: {} })) });
        let mm = /^\/me\/drive\/special\/approot:\/Trellis Sync\/(.+):\/content$/.exec(pth);
        if (mm && m === "PUT") { const f = { id: "id-" + mm[1], name: mm[1], text: o.body }; files.set(f.id, f); return J({ id: f.id, name: f.name }); }
        mm = /^\/me\/drive\/items\/([^/]+)\/content$/.exec(pth); if (mm) return new Response("", { status: 302, headers: { Location: "https://dl.onedrive.test/" + mm[1] + "?tempauth=x" } });
        mm = /^\/me\/drive\/items\/([^/]+)$/.exec(pth); if (mm && m === "GET") { const f = files.get(mm[1]); return f ? J({ id: f.id, name: f.name, "@microsoft.graph.downloadUrl": "https://dl.onedrive.test/" + encodeURIComponent(f.id) + "?tempauth=x" }) : J({}, 404); }
        return J({ error: { code: "itemNotFound" } }, 404);
      };
      let err = ""; try { await syncNow("onedrive"); } catch (e) { err = JSON.stringify(e); }
      return { err, calls, got: all().some(x => x.title === "From the other device") };
    });
    await settle(p);
    ok(!r.err && r.got, "the other device's task arrived through OneDrive: " + r.err);
    ok(r.calls.some(c => /^GET dl\.onedrive\.test\/od-other$/.test(c)) && !r.calls.some(c => /\/content$/.test(c) && /^GET/.test(c)), "download URL fetched without the Authorization header; GET /content never used: " + r.calls.join(" | "));
  });

  /* W6D-08 OmniFocus 60: plug-in API folders, tag hierarchy, perspective rules (sandboxed, checked calls) */
  await T("W6D-08", async ({ ev, ok, wait }) => {
    const code = `(async () => { const out = {};
      try {
        const f = await trellis.folders.add({ name: "Errands folder", color: "#336699" });
        const p = await trellis.projects.add({ name: "Shopping" });
        await trellis.folders.move(p.id, f.id);
        out.folders = (await trellis.folders.list()).map(x => x.name + ":" + x.projects.map(y => y.name).join(","));
        out.renamed = (await trellis.folders.update(f.id, { name: "Errands" })).name;
        try { await trellis.folders.move(p.id, "nope"); out.badMove = "allowed"; } catch (e) { out.badMove = e.message; }
        await trellis.tags.setParent("milk", "shopping");
        out.tree = (await trellis.tags.tree()).filter(x => ["milk", "shopping"].includes(x.name)).map(x => x.name + "@" + x.depth + ":" + (x.parent || ""));
        try { await trellis.tags.setParent("shopping", "milk"); out.cycle = "allowed"; } catch (e) { out.cycle = e.message; }
        const v = await trellis.perspectives.add({ name: "Shop", query: "tag:shopping" });
        const u = await trellis.perspectives.update(v.id, { name: "Shop soon", rules: { match: "all", rules: [{ field: "tag", value: "milk" }, { field: "due", op: "<=", value: "3d" }] } });
        out.q = u.query; out.rules = await trellis.perspectives.rules(v.id);
        out.ptasks = (await trellis.perspectives.tasks(v.id)).map(t => t.title);
        try { await trellis.perspectives.update(v.id, { rules: { rules: [{ field: "bogus", value: "x" }] } }); out.bad = "allowed"; } catch (e) { out.bad = e.message; }
        out.persp = v.id;
      } catch (e) { out.err = e.message; }
      await trellis.tasks.add({ title: "W6 plug-in result", notes: JSON.stringify(out) }); trellis.toast("W6:done"); })();`;
    await ev(code => {
      window.__toasts = []; const o = toast; toast = function (m) { window.__toasts.push(String(m)); return o.apply(this, arguments); }; // eslint-disable-line no-global-assign
      createTask({ title: "Buy milk", status: "next", tags: ["milk"], due: "2026-11-17" }); createTask({ title: "Buy bread", status: "next", tags: ["shopping"] }); createTask({ title: "Milk later", status: "next", tags: ["milk"], due: "2026-12-20" });
      localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [{ id: "plW6", name: "Organiser", code, on: true }] })); OrgPlugins.sync();
    }, code);
    await ev(() => new Promise(r => { const t0 = Date.now(); const k = () => (window.__toasts.some(x => /W6:/.test(x)) || Date.now() - t0 > 5000 ? r() : setTimeout(k, 100)); k(); }));
    const out = await ev(() => { const t = all().find(x => x.title === "W6 plug-in result"); return t ? JSON.parse(t.notes) : { err: "no result" }; });
    ok(!out.err, "plug-in ran without errors: " + (out.err || ""));
    ok(out.folders.includes("Errands folder:Shopping") && out.renamed === "Errands" && /folder not found/.test(out.badMove) && await ev(() => { const a = S.settings.areas.find(x => x.name === "Errands"); return !!a && Object.values(S.projects).some(p => p.name === "Shopping" && p.areaId === a.id); }), "folders: add, move a project in, rename; bad ids refused: " + JSON.stringify([out.folders, out.badMove]));
    ok(JSON.stringify(out.tree) === JSON.stringify(["shopping@0:", "milk@1:shopping"]) && /inside itself/.test(out.cycle) && await ev(() => S.settings.tagMeta.milk.parent === "shopping"), "tag hierarchy: milk under shopping; a cycle is refused: " + JSON.stringify([out.tree, out.cycle]));
    ok(out.q === "tag:milk due:<=3d" && out.rules && out.rules.match === "all" && out.rules.rules.length === 2 && JSON.stringify(out.ptasks) === JSON.stringify(["Buy milk"]) && /field must be one of/.test(out.bad), "perspective rules → query, stored and readable; its tasks follow: " + JSON.stringify([out.q, out.ptasks, out.bad]));
    ok(await ev(id => { const f = S.settings.filters.find(x => x.id === id); return f.name === "Shop soon" && f.query === "tag:milk due:<=3d"; }, out.persp), "the saved perspective changed in Trellis");
  });

  /* W6D-08b: a plug-in shared through sync needs approval on the second device (simulated: settings arrive by sync) */
  await T("W6D-08b", async ({ p, ev, ok, go }) => {
    const code = 'trellis.toast("shared plug-in ran")';
    await ev(code => {
      window.__toasts = []; const o = toast; toast = function (m) { window.__toasts.push(String(m)); return o.apply(this, arguments); }; // eslint-disable-line no-global-assign
      localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [] }));
      // what device A's sync delivers: the shared plug-in in settings.syncedPlugins
      const incoming = buildSnapshot(); incoming.deviceId = "device-a"; incoming.settings = Object.assign({}, incoming.settings, { syncedPlugins: [{ id: "shp1", name: "Shared helper", code, hash: W5B.fnv(code), by: "Desktop", updatedAt: Date.now() + 5000 }] });
      incoming.settingsMeta = Object.assign({}, incoming.settingsMeta || {}, { syncedPlugins: Date.now() + 5000 });
      if (typeof applySnapshot === "function") applySnapshot(TrellisSync.merge ? TrellisSync.merge(buildSnapshot(), incoming).snapshot || TrellisSync.merge(buildSnapshot(), incoming) : incoming);
      if (!(S.settings.syncedPlugins || []).length) { S.settings.syncedPlugins = incoming.settings.syncedPlugins; saveSettings(); }
      OrgPlugins.sync();
    }, code);
    await settle(p);
    ok(await ev(() => !OrgPlugins.running.shp1 && !window.__toasts.some(x => /shared plug-in ran/.test(x))), "arrived through sync but does not run before approval");
    await go("settings/integrations");
    ok(/Shared helper/.test(await p.textContent("#viewBody")), "listed under shared plug-ins with its code to read");
    await p.click('#viewBody [data-act="w5b-plg-allow"][data-v="shp1"]'); await settle(p); await p.click('#viewBody [data-act="w5b-plg-allow"][data-v="shp1"]'); await settle(p);
    ok(await ev(() => !!OrgPlugins.running.shp1 && window.__toasts.some(x => /shared plug-in ran/.test(x))), "allowed on this device (two clicks) → it runs");
    await ev(() => { const c2 = 'trellis.toast("changed code")'; S.settings.syncedPlugins = S.settings.syncedPlugins.map(x => Object.assign({}, x, { code: c2, hash: W5B.fnv(c2), updatedAt: Date.now() + 9000 })); saveSettings(); });
    await settle(p);
    ok(await ev(() => !OrgPlugins.running.shp1 && !window.__toasts.some(x => /changed code/.test(x))), "changed code from the other device stops it until approved again");
  }, { clock: false });

  /* W6D-09 Mindwtr A19: separate dismissible banner while syncing over plain HTTP (per destination) */
  await T("W6D-09", async ({ p, ev, ok, go }) => {
    await ev(() => { TrellisStorage.meta.set("sync", Object.assign({}, TrellisStorage.meta.get("sync", {}), { provider: "selfhosted-web" })); TrellisStorage.meta.set("w5dServer", { url: "http://nas.tail1234.ts.net:8787", token: "x", allowInsecure: true }); });
    await go("inbox");
    const b = () => ev(() => (document.querySelector("#viewBody > .w6d-http") || {}).innerText || "");
    ok(/nas\.tail1234\.ts\.net:8787/.test(await b()) && /plain HTTP/.test(await b()), "banner on the main views: " + await b());
    await go("next"); ok(!!(await b()), "also on other lists");
    await p.click('#viewBody [data-act="w6d-http-hide"]'); await settle(p); ok(!(await b()), "dismissed");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await p.evaluate(() => Lazy.load("plugins")); await settle(p); await go("inbox");
    ok(!(await b()), "stays dismissed for this server after reload");
    await ev(() => TrellisStorage.meta.set("w5dServer", { url: "http://192.168.1.20:8787", token: "x" })); await go("focus");
    ok(/192\.168\.1\.20/.test(await b()), "a different server shows it again (LAN http is unencrypted too)");
    await ev(() => TrellisStorage.meta.set("w5dServer", { url: "https://sync.example.com", token: "x" })); await go("inbox");
    ok(!(await b()), "no banner for https");
    await ev(() => TrellisStorage.meta.set("w5dServer", { url: "http://localhost:8787", token: "x" })); await go("inbox");
    ok(!(await b()), "no banner for this computer (localhost)");
  }, { width: 400 });

  /* W6D-10 VK-D04 bug: the e-mail settings form keeps ticked boxes after "Enter the address" */
  await T("W6D-10", async ({ p, ev, ok, go }) => {
    await ev(() => { W5D.mail = { smtpConfigured: true, email: { to: "", reminders: false, digest: false, digestTime: "08:00" } }; });
    await go("settings/reminders");
    await p.check('form[data-form="w5d-mail"] input[name="reminders"]'); await p.check('form[data-form="w5d-mail"] input[name="digest"]'); await p.fill('form[data-form="w5d-mail"] input[name="digestTime"]', "07:30");
    await p.click('form[data-form="w5d-mail"] button[type="submit"]'); await settle(p);
    const r = await ev(() => ({ msg: (document.querySelector('[data-w5d-msg="mail"]') || {}).textContent || "", rem: document.querySelector('form[data-form="w5d-mail"] input[name="reminders"]').checked, dig: document.querySelector('form[data-form="w5d-mail"] input[name="digest"]').checked, time: document.querySelector('form[data-form="w5d-mail"] input[name="digestTime"]').value }));
    ok(/Enter the address/.test(r.msg) && r.rem && r.dig && r.time === "07:30", "error shown, boxes and time kept: " + JSON.stringify(r));
  });

  /* W6D-11 Mindwtr 247: Obsidian watch keeps inline #tags visible in titles (ids stay stable for earlier imports) */
  await T("W6D-11", async ({ ev, ok }) => {
    const r = await ev(async () => {
      const text = { v: "# Garden\n- [ ] Buy seeds #garden\n- [ ] Plant tulips 📅 2026-11-20\n" };
      const fileH = name => ({ kind: "file", name, getFile: async () => new File([text.v], name, { lastModified: text.v.length }) });
      const dir = { kind: "directory", name: "MyVault", entries: async function* () { yield ["Garden.md", fileH("Garden.md")]; }, queryPermission: async () => "granted" };
      // an earlier one-time import (tags taken out of the title)
      await Lazy.load("importers"); // IOX (Lazy group "importers")
      const once = IOX.obsidian([{ path: "Garden.md", name: "Garden.md", text: text.v }], { vault: "MyVault", now: new Date() });
      IOXUI.applyPlan(once, { update: true, src: "Obsidian" });
      const before = all().filter(t => t.ext && t.ext.system === "obsidian").map(t => t.title);
      await Lazy.load("obsidian"); // js/integrations/obsidian-vault.js: the vault watch is a Lazy group
      Object.assign(W5BUI.obs, { handle: dir, perm: "granted", sigs: null }); await W5BUI.obsScan(true);
      const after = all().filter(t => !t.deletedAt && t.ext && t.ext.system === "obsidian").map(t => ({ title: t.title, tags: t.tags }));
      return { before, after };
    });
    ok(JSON.stringify(r.before) === JSON.stringify(["Buy seeds", "Plant tulips"]), "one-time import as before: " + JSON.stringify(r.before));
    const seeds = r.after.filter(t => /Buy seeds/.test(t.title));
    ok(seeds.length === 1 && seeds[0].title === "Buy seeds #garden" && seeds[0].tags.includes("garden"), "watched vault: the #tag stays in the title (and is a tag), no duplicate: " + JSON.stringify(r.after));
  });

  /* W6D-12 VK-S05: Trello sign-in redirect (authorize → return_url#token=…) in the web app served over http */
  {
    const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
    const stat = http.createServer((req, res) => { const u = decodeURIComponent(new URL(req.url, "http://x").pathname); const f = path.join(APP_DIR, u === "/" ? "index.html" : u); if (!f.startsWith(APP_DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res); });
    const base = await listen(stat);
    const TOKEN = "ATTA" + "a1b2c3d4".repeat(8) + "0F1E2D3C";
    let authReq = null;
    await T("W6D-12", async ({ p, ev, ok, go }) => {
      await go("settings/data");
      await p.fill('form[data-form="w5b-tr-key"] input[name="key"]', "0123456789abcdef0123456789abcdef"); await p.click('form[data-form="w5b-tr-key"] button'); await settle(p);
      await Promise.all([p.waitForURL(u => /#settings\/data$|\/index\.html$/.test(String(u)) && !/token=/.test(String(u)), { timeout: 8000 }).catch(() => {}), p.click('#viewBody [data-act="w5b-tr-signin"]')]);
      await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 8000 }); await settle(p);
      const q = new URL(authReq || "https://x/");
      ok(q.host === "trello.com" && q.searchParams.get("key") === "0123456789abcdef0123456789abcdef" && q.searchParams.get("response_type") === "token" && q.searchParams.get("callback_method") === "fragment" && q.searchParams.get("scope") === "read" && q.searchParams.get("return_url") === base + "/index.html", "authorize request: " + authReq);
      const st = await ev(() => ({ token: (TrellisStorage.meta.get("w5bTrello", {}) || {}).token, hash: location.hash, pending: sessionStorage.getItem("w5bTrelloPending") }));
      ok(st.token && st.token.length === TOKEN.length && !/token=/.test(st.hash) && !st.pending, "the token from the #token= fragment is stored and the fragment removed: " + JSON.stringify({ len: (st.token || "").length, hash: st.hash }));
      await go("settings/data"); await p.click('#viewBody [data-act="w5b-tr-boards"]');
      await until(p, () => /1 boards found|Roadmap/.test(document.querySelector("#viewBody").textContent), null, 8000); // the list comes from the fake server
      ok(/1 boards found|Roadmap/.test(await p.textContent("#viewBody")), "boards load with the new token");
    }, {
      url: base + "/index.html", hash: "settings/data", clock: false, allowLocal: true,
      routes: async p => {
        await p.route(/^https:\/\/trello\.com\/1\/authorize/, r => { authReq = r.request().url(); const ret = new URL(authReq).searchParams.get("return_url"); r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>Trello</title><script>location.replace(${JSON.stringify(ret)} + "#token=${TOKEN}")</script>` }); });
        await p.route(/^https:\/\/api\.trello\.com\/1\/members\/me\/boards/, r => { const u = new URL(r.request().url()); r.fulfill({ status: u.searchParams.get("token") === TOKEN ? 200 : 401, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{ id: "b1", name: "Roadmap", closed: false }]) }); });
      },
    });
    stat.close();
  }

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
