/* Integrations and sync extras in the real page (integrations-extra.js (now js/calendar/external-calendars.js, js/calendar/two-way-sync.js, js/integrations/accounts.js, js/integrations/task-sources.js, js/sync/auto-sync.js, js/integrations/sources.js)). Test ids GX-Sxx.
   Run: node app/test/integrations-extra.smoke.js
   Network is blocked; connectors are fakes injected as window.claude ("Google Calendar" from test/fixtures/gcal-harness.js, which
   follows the connector's published tool schemas; "Trellis Sync" mimics the sync server's MCP tools). The clock is pinned. */
"use strict";
const { browserType: chromium, until, saveShot, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { lazyIdle } = require("./wait-lib");
const path = require("path");
const { skipFixedE2E } = require("./e2e-lib.js"); // remote providers: answer the encryption step "without" (suites from before encryption by default)
const fs = require("fs");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const HARNESS = fs.readFileSync(path.join(__dirname, "fixtures", "gcal-harness.js"), "utf8");
let n = 0; const fails = [];

/* window.claude with a fake MCP: Google Calendar (schema-checked harness) + Trellis Sync (snapshot store, sources tool). */
const CLAUDE_FAKE = `
  ${HARNESS}
  window.__gcal = createFakeGcal({ now: Date.parse("2026-11-16T10:00:00Z") });
  window.__ts = { snap: null, calls: [], fail: 0 };
  const tsTool = async (tool, args) => {
    __ts.calls.push({ tool, args });
    if (__ts.fail > 0) { __ts.fail--; throw new Error("server_unavailable: the sync server didn't answer"); }
    if (tool === "trellis_put_data") { const s = typeof args.snapshot === "string" ? JSON.parse(args.snapshot) : args.snapshot; const prev = __ts.snap; __ts.snap = s; if (prev) { for (const [k, t] of Object.entries(prev.tasks || {})) if (!s.tasks[k] || (s.tasks[k].updatedAt || 0) < (t.updatedAt || 0)) s.tasks[k] = t; } return { structuredContent: { ok: true, stats: { tasksAdded: 0 } } }; }
    if (tool === "trellis_get_data") return { structuredContent: Object.assign({ format: "trellis-sync", version: 1, tasks: {}, projects: {}, settings: {}, tombstones: {} }, __ts.snap || {}, { etag: '"e1"' }) };
    if (tool === "trellis_sync_sources") {
      __ts.snap = __ts.snap || { format: "trellis-sync", version: 1, tasks: {}, projects: {}, settings: {}, tombstones: {} };
      __ts.snap.tasks.srvIssue = { v: 2, id: "srvIssue", title: "Server issue (o/r#5)", status: "next", contexts: [], tags: [], createdAt: Date.now(), updatedAt: Date.now() + 1000, deletedAt: null, ext: { system: "github", id: "o/r#5" } };
      return { structuredContent: { ok: true, results: [{ id: "x", type: "github", created: 1, updated: 0, completed: 0, error: null }], sources: [] } };
    }
    throw { code: "tool_unavailable" };
  };
  const mcp = { callTool: (server, tool, args) => server === "Trellis Sync" ? tsTool(tool, args) : __gcal.mcp.callTool(server, tool, args), describeTool: (s, t) => __gcal.mcp.describeTool(s, t) };
  window.claude = { use: async cap => (cap === "mcp" ? mcp : null) };
`;

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.dark ? "dark" : "light", timezoneId: "Europe/London" }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.claude) await p.addInitScript(CLAUDE_FAKE);
  if (o.init) await p.addInitScript(o.init);
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof GXUI !== "undefined"); await skipFixedE2E(p);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ev, wait, ok, go, ctx }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const ICS = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-APPLE-CALENDAR-COLOR:#AA3355\r\nBEGIN:VEVENT\r\nUID:standup-1\r\nSUMMARY:Team standup\r\nDTSTART:20261116T140000\r\nDTEND:20261116T143000\r\nCATEGORIES:Work\r\nCOLOR:#1166EE\r\nLOCATION:Room 4\r\nDESCRIPTION:Daily sync\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:swim-1\r\nSUMMARY:Swimming\r\nDTSTART:20261116T180000\r\nDTEND:20261116T190000\r\nCATEGORIES:Family,Sport\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:review-9\r\nSUMMARY:Quarterly review\r\nDTSTART:20261125T100000\r\nDTEND:20261125T110000\r\nCATEGORIES:Work\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;

(async () => {
  /* GX-S01 Settings: the new sections are in their categories; Dropbox / OneDrive are sync choices (apps only on this page);
     works at 400 px in dark mode with no horizontal scroll */
  await T("GX-S01", async ({ p, ev, ok, go }) => {
    await go("settings/integrations"); await lazyIdle(p); // a section draws again when its lazy file arrives
    let t = await p.locator("#viewBody").innerText();
    ok(/Issues and Microsoft 365 tasks/.test(t) && /GitHub issues assigned to me/.test(await p.locator("#viewBody").innerHTML()), "Integrations: issues and Microsoft 365 section");
    ok(/Sync through my Trellis Sync server/.test(t), "page mode offers the server-side fetch");
    await go("settings/calendar"); await lazyIdle(p);
    t = await p.locator("#viewBody").innerText();
    ok(/Two-way calendar sync/.test(t) && /External calendars: areas, categories and colours/.test(t), "Calendar: two-way sync and external calendar settings");
    await go("settings/sync"); await lazyIdle(p);
    const opts = await ev(() => [...document.querySelectorAll('select[data-act-change="px-sync-provider"] option')].map(o => o.value + (o.disabled ? ":off" : "")));
    // Updated (wave 5, SP gap 10 / MS To Do gap 4): the plain web page reaches Dropbox and Microsoft Graph directly (browser CORS),
    // so the providers are available here; on the claude.ai page they stay "apps only" (w5d W5D-11b).
    ok(opts.includes("dropbox") && opts.includes("onedrive"), "Dropbox and OneDrive providers listed and available on the plain web page: " + opts.join(","));
    ok(/Automatic sync on this page/.test(await p.locator("#viewBody").innerText()), "auto-sync section");
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "no horizontal scroll at 400 px");
    await saveShot(p, "integrations-extra-400-dark.png");
  }, { width: 400, dark: true });

  /* GX-S02 Two-way Google Calendar sync through the connector (Todoist 96, TickTick 68): opt in a project, Sync now creates
     events; an event moved in the calendar moves the task; a task edit updates the event; completing removes the event */
  await T("GX-S02", async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => { const pr = createProject({ name: "Launch" }); createTask({ title: "Ship beta", projectId: pr.id, start: "2026-11-18T09:00", estimate: 60, status: "next" }); createTask({ title: "Write notes", projectId: pr.id, due: "2026-11-19", status: "next" }); createTask({ title: "Not synced", due: "2026-11-19", status: "next" }); return pr.id; });
    await go("settings/calendar");
    await p.locator('input[data-act-change="gx-cal-on"]').check(); await settle(p);
    await p.locator(`input[data-act-change="gx-cal-proj"][data-v="${pid}"]`).check(); await settle(p);
    await p.locator('button[data-act="gx-cal-sync"]').click();
    await p.waitForFunction(() => GXUI.calRuns >= 1, null, { timeout: 8000 });
    const evs = await ev(() => [...__gcal.events.values()].map(e => [e.summary, e.startTime, e.endTime, !!e.allDay]));
    ok(evs.length === 2 && evs.some(e => e[0] === "Ship beta" && e[1] === "2026-11-18T09:00:00" && e[2] === "2026-11-18T10:00:00") && evs.some(e => e[0] === "Write notes" && e[3]), "events created for the opted-in project: " + JSON.stringify(evs));
    ok(/2 added to the calendar/.test(await p.locator('[data-gx-msg="cal"]').innerText()), "result message");
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Ship beta"); __gcal.edit(t.gxCal.id, { startTime: "2026-11-18T13:00:00", endTime: "2026-11-18T13:30:00", summary: "Ship beta build" }); });
    await ev(() => GXUI.calSyncNow(true)); await settle(p);
    const t1 = await ev(() => { const t = Object.values(S.tasks).find(x => /Ship beta/.test(x.title)); return [t.title, t.start, t.estimate]; });
    ok(t1[0] === "Ship beta build" && t1[1] === "2026-11-18T13:00" && t1[2] === 30, "calendar change applied to the task: " + t1.join(" "));
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Write notes"); updateTask(t.id, { due: "2026-11-20" }); });
    await ev(() => GXUI.calSyncNow(true));
    ok(await until(p, () => [...__gcal.events.values()].some(e => e.summary === "Write notes" && e.startTime === "2026-11-20T00:00:00")), "task change updated the event");
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Write notes"); completeTask(t.id); });
    await ev(() => GXUI.calSyncNow(true));
    ok(await until(p, () => __gcal.events.size === 1), "completing removed its event");
    ok(await ev(() => __gcal.calls.every(c => c.server === "Google Calendar")), "all calls went to the Google Calendar connector with schema-valid arguments");
    // events that vanish together: the tasks keep their dates, and Settings asks what to do (two-way sync check, January 2027)
    await ev(() => { const pid = Object.values(S.projects).find(x => x.name === "Launch").id; for (const n of [1, 2, 3]) createTask({ title: "Batch " + n, projectId: pid, due: "2026-11-2" + n, status: "next" }); });
    await ev(() => GXUI.calSyncNow(true)); await until(p, () => __gcal.events.size === 4);
    await ev(() => { __gcal.events.clear(); return GXUI.calSyncNow(true); }); await settle(p);
    const held = () => ev(() => Object.values(S.tasks).filter(t => /^Batch/.test(t.title)).map(t => t.due).sort().join());
    ok(await held() === "2026-11-21,2026-11-22,2026-11-23", "the dates stay: " + await held());
    ok(await p.locator('[data-act="gx-cal-missing"]').count() === 2, "two answers are offered");
    await p.click('[data-act="gx-cal-missing"][data-v="recreate"]');
    ok(await until(p, () => __gcal.events.size === 4), "“Add the events again” puts them back"); await settle(p);
    ok(await p.locator('[data-act="gx-cal-missing"]').count() === 0, "answered: the question is gone");
    await go("calendar");
    ok(!(await ev(() => (typeof PX !== "undefined" && PX.gcal.events || []).length)), "own events kept out of the read-only overlay");
  }, { claude: true });

  /* GX-S03 ICS categories split into calendars with colours and per-device switches; Show in Areas with the Area filter;
     capacity still counts hidden events (Mindwtr 199, 200) */
  await T("GX-S03", async ({ p, ev, ok, go }) => {
    await ev(ics => { S.settings.areas = (S.settings.areas || []).concat([{ id: "arW", name: "Work" }, { id: "arH", name: "Home" }]); saveSettings(); VX.addFeedText("Shared", ics); }, ICS);
    await ev(() => VX.icsReady()); // lib/ics-expand.js loads on first use; the feed's text waits for it
    await until(p, () => GXUI.calendarsShown().length >= 2);
    const cals = await ev(() => GXUI.calendarsShown().map(c => c.name + ":" + c.color));
    ok(cals.some(c => c === "Work:#1166EE") && cals.some(c => c.startsWith("Family:")), "feed split into category calendars with the feed's colour: " + cals.join(", "));
    await go("calendar");
    ok(await p.locator(".gx-cals .gx-calchip").count() === 2, "calendar toggles in the Calendar view");
    await p.locator('.gx-calchip:has-text("Family")').click(); await settle(p);
    let titles = await ev(() => listCalEvents(today(), today()).map(e => e.title));
    ok(titles.includes("Team standup") && !titles.includes("Swimming"), "hiding the Family calendar hides its events: " + titles.join(", "));
    await p.locator('.gx-calchip:has-text("Family")').click(); await settle(p);
    await go("settings/calendar");
    const fid = await ev(() => S.settings.vxIcs[0].id);
    await p.locator(`input[data-act-change="gx-feed-area"][data-v="${fid}"][data-area="arW"]`).check();
    ok(await until(p, f => (S.settings.gxFeeds[f].areas || []).join() === "arW", fid), "Show in Areas saved (synced setting)");
    await ev(() => { S.ui.areaFilter = { arH: "in" }; });
    titles = await ev(() => listCalEvents(today(), today()).map(e => e.title));
    ok(!titles.length, "Area filter on Home hides the Work-only calendar");
    await ev(() => { S.ui.areaFilter = { arW: "in" }; });
    ok((await ev(() => listCalEvents(today(), today()).length)) === 2, "Area filter on Work shows it");
    await ev(() => { S.ui.areaFilter = { arH: "in" }; });
    ok(await ev(() => { GXUI.hiddenAreaCap++; try { return listCalEvents(today(), today()).length; } finally { GXUI.hiddenAreaCap--; } }) === 2, "capacity / free-time checks still see events hidden by the Area filter");
    await ev(() => { S.ui.areaFilter = {}; });
    await p.locator(`input[data-act-change="gx-cat-color"][data-v="${fid}::Work"]`).evaluate(el => { el.value = "#22aa44"; el.dispatchEvent(new Event("change", { bubbles: true })); });
    ok(await until(p, () => listCalEvents(today(), today()).find(e => e.title === "Team standup").color === "#22aa44"), "a picked colour beats the feed's colour");
    await go("today"); await settle(p);
    ok(await ev(() => { const el = [...document.querySelectorAll(".ev-row")].find(x => /Team standup/.test(x.textContent)); return !!el && el.classList.contains("gx-col") && el.style.getPropertyValue("--gx-ev") === "#22aa44"; }), "event rows painted with their calendar colour");
  });

  /* GX-S04 Project ↔ calendar event link (Mindwtr 128): pick an upcoming event, it follows the event when it moves, shows last-known
     details when the calendar is gone, and can be unlinked. Event → task copies the calendar name (Mindwtr 198). */
  await T("GX-S04", async ({ p, ev, ok, go }) => {
    const pid = await ev(ics => { VX.addFeedText("Team", ics); return createProject({ name: "Q4 report" }).id; }, ICS);
    await go("project-" + pid); await settle(p);
    await p.locator('button[data-act="gx-plink-pick"]').click(); await settle(p);
    ok(/Quarterly review/.test(await p.locator("#modalWrap").innerText()), "picker lists upcoming events");
    await p.locator('.gx-pick-ev:has-text("Quarterly review")').click(); await settle(p);
    let txt = await p.locator(".gx-plink").innerText();
    ok(/Next scheduled commitment/.test(txt) && /Quarterly review/.test(txt) && !/Last known/.test(txt), "project shows the linked commitment: " + txt.replace(/\s+/g, " "));
    ok(await ev(p => S.projects[p].calLink.uid === "review-9", pid), "link stored by event identity (UID)");
    await ev(ics => { const f = S.settings.vxIcs.find(x => x.name === "Team"); ACT["vx-ics-del"](null, null, { v: f.id }); VX.addFeedText("Team", ics.replace("DTSTART:20261125T100000", "DTSTART:20261126T150000").replace("DTEND:20261125T110000", "DTEND:20261126T160000")); }, ICS);
    await go("inbox"); await go("project-" + pid);
    ok(await until(p, p => GXUI.linkedNow(S.projects[p]).start === "2026-11-26T15:00" && GXUI.linkedNow(S.projects[p]).live, pid), "the link follows the rescheduled event");
    await ev(() => { S.settings.vxIcs.slice().forEach(f => ACT["vx-ics-del"](null, null, { v: f.id })); });
    await go("inbox"); await go("project-" + pid); await settle(p);
    txt = await p.locator(".gx-plink").innerText();
    ok(/Last known details/.test(txt) && /Quarterly review/.test(txt), "calendar gone: last-known details, clearly labelled");
    await p.locator('button[data-act="gx-plink-clear"]').click(); await settle(p);
    ok(await ev(p => !S.projects[p].calLink, pid) && await p.locator(".gx-plink-empty").count() === 1, "unlinked");
    // Event → task copies title, time, location, notes and the calendar's name
    await ev(ics => VX.addFeedText("Family calendar", ics.replace(/CATEGORIES:[^\r]*\r\n/g, "")), ICS);
    const t = await ev(() => { const e = listCalEvents(today(), today()).find(x => x.title === "Team standup"); const t = eventToTask(e); return S.tasks[t.id]; });
    ok(t.title === "Team standup" && t.start === "2026-11-16T14:00" && t.estimate === 30 && t.location === "Room 4" && /Calendar: Family calendar/.test(t.notes) && /Daily sync/.test(t.notes), "event → task: " + JSON.stringify([t.start, t.location, t.notes]));
  });

  /* GX-S05 Auto-sync on the claude.ai page (Mindwtr 228): syncs on open when automatic sync is on and this device synced before;
     failed automatic syncs retry with backoff */
  await T("GX-S05", async ({ p, ev, ok }) => {
    await p.waitForFunction(() => GXUI.autoRuns.length >= 1, null, { timeout: 8000 });
    ok(await ev(() => GXUI.autoRuns[0].reason === "open"), "synced on open without a click");
    // autoRuns records the run when it starts; the upload through the connector follows
    ok(await p.waitForFunction(() => __ts.calls.some(c => c.tool === "trellis_put_data"), null, { timeout: 8000 }).then(() => true, () => false), "through the Trellis Sync connector");
    await ev(() => { __ts.fail = 2; });
    const r = await ev(() => GXUI.autoRun("test"));
    ok(r === false && await ev(() => TrellisStorage.meta.get("gxAutoSync").failures === 1), "a failed automatic sync is counted");
    const next = await ev(() => TrellisStorage.meta.get("gxAutoSync").nextAt - Date.now());
    ok(next > 50000 && next <= 60000, "first retry after about a minute (" + next + " ms)");
    await p.clock.runFor(95000);
    ok(await until(p, () => GXUI.autoRuns.some(x => x.reason === "retry")), "retried by the scheduler");
    ok(await ev(() => TrellisStorage.meta.get("gxAutoSync").failures === 2 && TrellisStorage.meta.get("gxAutoSync").nextAt - Date.now() > 100000), "second failure backs off to two minutes");
    await p.clock.runFor(150000); await settle(p);
    ok(await ev(() => TrellisStorage.meta.get("gxAutoSync").failures === 0), "recovers and resets the backoff");
  }, { claude: true, init: `localStorage.setItem("trellis-device-v1", JSON.stringify({ deviceId: "devA", sync: { provider: "trellis-connector", auto: true, lastSyncAt: Date.parse("2026-11-16T08:00:00") } })); window.GXUI_BOOT = 1;` });

  /* GX-S06 Issues: on the page the sync server fetches them (MCP tool) and a sync brings them in; in the apps GitHub is called
     directly (SP-D07); Microsoft To Do via Graph (MS To Do 47) */
  await T("GX-S06", async ({ p, ev, ok, go }) => {
    await go("settings/integrations");
    await p.locator('form[data-form="gx-src-add"] select[name="type"]').selectOption("github");
    await p.locator('form[data-form="gx-src-add"] input[name="token"]').fill("ghp_test");
    // Settings sections that finish loading later (backups list, user shortcuts) call refreshSettings: while a field has
    // focus that waits instead of redrawing the form under the user (it used to drop the token now and then here)
    ok(await ev(() => new Promise(res => setTimeout(() => { refreshSettings(); const f = document.querySelector('form[data-form="gx-src-add"]'); res(!!f && f.token.value === "ghp_test" && f.type.value === "github"); }, 0))), "a late refreshSettings keeps the half-filled form");
    await p.locator('form[data-form="gx-src-add"] button[type="submit"]').click();
    await p.waitForFunction(() => (TrellisStorage.meta.get("gxSources") || []).length > 0, null, { timeout: 5000 }).catch(() => {});
    ok(await ev(() => (TrellisStorage.meta.get("gxSources") || []).length === 1), "source saved on this device (token not in synced settings)");
    ok(await ev(() => !JSON.stringify(S.settings).includes("ghp_test")), "token not in synced settings");
    await p.locator('button[data-act="gx-src-server"]').click();
    await p.waitForFunction(() => __ts.calls.some(c => c.tool === "trellis_sync_sources"), null, { timeout: 8000 }); await settle(p);
    const call = await ev(() => __ts.calls.find(c => c.tool === "trellis_sync_sources").args);
    ok(call.sources[0].type === "github" && call.sources[0].token === "ghp_test", "server asked to fetch with the saved source");
    await p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Server issue (o/r#5)"), null, { timeout: 8000 });
    ok(true, "the server-imported issue arrived through sync");
    // apps mode: direct calls
    await ev(() => {
      window.TRELLIS_PLATFORM = "pwa";
      GXUI.fetch = async (url, o) => {
        const u = String(url);
        const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        if (u.startsWith("https://api.github.com/issues")) return o.headers.Authorization === "Bearer ghp_test" ? J([{ number: 8, title: "Crash", state: "open", html_url: "https://github.com/o/r/issues/8", updated_at: "2026-11-15T10:00:00Z", repository: { full_name: "o/r" }, labels: [] }]) : J({ message: "Bad credentials" }, 401);
        if (u.startsWith("https://graph.microsoft.com/v1.0/me/todo/lists?") || u === "https://graph.microsoft.com/v1.0/me/todo/lists") return J({ value: [{ id: "L1", displayName: "Tasks" }] });
        if (u.startsWith("https://graph.microsoft.com/v1.0/me/todo/lists/L1/tasks")) return J({ value: [{ id: "T1", title: "Renew passport", status: "notStarted", importance: "high", lastModifiedDateTime: "2026-11-15T00:00:00Z" }] });
        return J({ message: "nope" }, 404);
      };
      TrellisStorage.meta.set("gxMs", { accessToken: "mstoken" });
      const l = TrellisStorage.meta.get("gxSources"); l.push({ id: "todo1", type: "mstodo" }); TrellisStorage.meta.set("gxSources", l);
    });
    await go("settings/integrations");
    await p.locator('button[data-act="gx-src-sync"]').click();
    await p.waitForFunction(() => Object.values(S.tasks).some(t => t.ext && t.ext.system === "mstodo"), null, { timeout: 8000 });
    const got = await ev(() => Object.values(S.tasks).filter(t => t.ext && ["github", "mstodo"].includes(t.ext.system)).map(t => [t.title, S.projects[t.projectId] && S.projects[t.projectId].name, t.priority]));
    ok(got.some(g => g[0] === "Crash (o/r#8)" && g[1] === "GitHub issues") && got.some(g => g[0] === "Renew passport" && g[1] === "Microsoft To Do" && g[2] === 3), "issues and To Do tasks imported into their projects: " + JSON.stringify(got));
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    ok(await ev(() => Object.values(S.tasks).filter(t => t.ext && t.ext.system === "github" && !t.deletedAt).length === 2), "a second sync adds nothing new");
  }, { claude: true });

  /* GX-S07 Dropbox sync provider in the apps (SP-D04): PKCE sign-in URL, finishing the redirect stores the token, Sync now writes
     this device's file to the Dropbox folder */
  await T("GX-S07", async ({ p, ev, ok }) => {
    const files = await ev(async () => {
      window.TRELLIS_PLATFORM = "pwa"; GXUI.noRedirect = true;
      const store = new Map();
      GXUI.fetch = async (url, o) => {
        const u = String(url); const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        if (u === "https://api.dropboxapi.com/oauth2/token") { const q = new URLSearchParams(o.body); return q.get("code") === "CODE1" && q.get("code_verifier") ? J({ access_token: "dbx-at", refresh_token: "dbx-rt", expires_in: 14400 }) : J({ error: "invalid_grant" }, 400); }
        if (o.headers.Authorization !== "Bearer dbx-at") return J({ error_summary: "invalid_access_token/" }, 401);
        if (u.endsWith("/2/files/list_folder")) return J({ entries: [...store.values()], has_more: false });
        if (u.endsWith("/2/files/upload")) { const a = JSON.parse(o.headers["Dropbox-API-Arg"]); const name = a.path.split("/").pop(); store.set(name, { ".tag": "file", name, id: "id:" + name, server_modified: "2026-11-16T10:00:00Z", text: o.body }); return J({ id: "id:" + name }); }
        if (u.endsWith("/2/files/download")) { const a = JSON.parse(o.headers["Dropbox-API-Arg"]); const f = [...store.values()].find(x => x.id === a.path); return new Response(f.text); }
        return J({}, 404);
      };
      window.__dbx = store;
      TrellisStorage.meta.set("gxDropbox", { clientId: "myappkey" });
      return true;
    });
    await ev(() => go("settings/sync")); await settle(p);
    await p.locator('select[data-act-change="px-sync-provider"]').selectOption("dropbox"); await settle(p);
    await p.locator('button[data-act="gx-signin"]').click(); await settle(p);
    const url = new URL(await ev(() => GXUI.lastAuthUrl));
    ok(url.origin === "https://www.dropbox.com" && url.searchParams.get("client_id") === "myappkey" && url.searchParams.get("code_challenge_method") === "S256", "PKCE authorize URL");
    await ev(st => { history.replaceState(null, "", location.pathname + "?code=CODE1&state=" + st + location.hash); return GXUI.finishSignIn(); }, url.searchParams.get("state")); await settle(p);
    ok(await ev(() => TrellisStorage.meta.get("gxDropbox").accessToken === "dbx-at" && TrellisStorage.meta.get("gxDropbox").refreshToken === "dbx-rt" && !location.search), "redirect finished: token stored on this device, URL cleaned");
    await ev(() => createTask({ title: "Synced via Dropbox", status: "next" }));
    await ev(() => syncNow("dropbox")); await settle(p);
    const names = await ev(() => [...__dbx.keys()]);
    ok(names.length === 1 && /^trellis-sync-.+\.json$/.test(names[0]) && /Synced via Dropbox/.test(await ev(() => [...__dbx.values()][0].text)), "this device's sync file written to Dropbox: " + names.join(","));
    void files;
  });

  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
