/* Wave-5 data / sync / integration fixes (wave5-data.js (now js/calendar/bookmark-hash.js, js/projects/single-action-lists.js, js/sync/server-on-web.js, js/tasks/email-reminders.js, js/tasks/tracking-switch.js, js/views/karma-and-filter-colors.js) and targeted fixes in earlier modules). Test ids W5D-xx are
   cited in docs/benchmarks/FULL-*.md. Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); W5D-01's recordings
   need Chromium's fake microphone, so other engines check its button only (a "skip - W5D-01: needs Chromium" line).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/wave5-data.smoke.js */
"use strict";
const { browserType, isChromium, launchOptions, skipChromiumOnly } = require("./browser-lib.js");
const path = require("path");
const { skipE2E, skipFixedE2E } = require("./e2e-lib.js"); // remote providers: answer the encryption step "without" (suites from before encryption by default)
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = []; let browser;
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 } }, o.perms ? { permissions: o.perms } : {})); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.init) await p.addInitScript(o.init);
  if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await skipFixedE2E(p);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(200)).then(() => (/^settings/.test(r) ? settle(p) : null));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const body = () => ev(() => document.querySelector("#viewBody").innerText);
  try { await fn({ p, ctx, ev, wait, ok, go, body }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/* Settings finishes after its first render: modules loaded on first use (js/core/ui-base.js lzJS), the backups list, user
   shortcuts and other async parts each redraw the page when they arrive. Wait until the started loads are in and the page
   has not changed for 400 ms, so a file is not set on an input that a late redraw is about to replace. (A choice made in a
   form meanwhile is kept by the page itself: js/review/flows.js; W5D-15 checks that.) */
const settle = async p => {
  await p.evaluate(() => Promise.all(Object.values(typeof lzP === "object" ? lzP : {})).catch(() => {}));
  await p.evaluate(() => { if (window.__w5dQuiet) return; window.__w5dQuiet = { at: performance.now() }; new MutationObserver(() => { window.__w5dQuiet.at = performance.now(); }).observe(document.getElementById("viewBody"), { childList: true, subtree: true, attributes: true }); });
  await p.waitForFunction(() => performance.now() - window.__w5dQuiet.at > 400, null, { timeout: 15000, polling: 100 });
};
const CLAUDE = `window.__mcpCalls = []; window.claude = { use: async cap => cap === "mcp" ? { callTool: async (server, tool, args) => { window.__mcpCalls.push([server, tool, args]); if (tool === "trellis_notifications") { const e = Object.assign({ to: "", reminders: false, digest: false, digestTime: "08:00", lastDigest: null }, (window.__mail = Object.assign(window.__mail || {}, (args && args.email) || {}))); return { structuredContent: { ok: true, smtpConfigured: true, email: e, test: args && args.test ? { ok: true, to: e.to } : undefined } }; } return { structuredContent: {} }; } } : null };`;

(async () => {
  browser = await browserType.launch(launchOptions(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]));

  /* W5D-01 Mindwtr 30: recording from the quick-add bar creates the Inbox task with the audio attached (no page error) */
  await T("W5D-01", async ({ p, ev, ok, go, wait }) => {
    await go("inbox");
    const b = p.locator('#qaForm [data-act="fd-record"]'); ok(await b.count() === 1, "record button in the quick-add bar");
    if (!isChromium) return skipChromiumOnly("W5D-01", "fake microphone: recording from the quick-add bar");
    await p.fill("#qa", "Voice memo about the garage"); await b.click(); await wait(1500); await b.click(); await wait(1500);
    const t = await ev(() => { const t = all().find(x => /garage/.test(x.title)); return t && { title: t.title, status: t.status, att: (t.attachments || []).map(a => a.name) }; });
    ok(t && t.status === "inbox" && t.att.length === 1 && /\.(webm|ogg|m4a)$/.test(t.att[0]), "task created in the Inbox with the recording: " + JSON.stringify(t));
    await b.click(); await wait(1200); await b.click(); await wait(1500);
    ok(await ev(() => all().some(x => /^Voice note/.test(x.title) && (x.attachments || []).length === 1)), "with an empty bar the recording becomes a “Voice note” Inbox task");
  }, { perms: isChromium ? ["microphone"] : null, clock: false });

  /* W5D-02 Mindwtr bug 232/250: the quick-add style syncs so the server parses captures the same way */
  await T("W5D-02", async ({ ev, ok }) => {
    ok(await ev(() => TrellisSync.SYNC_KEYS.includes("quickAddMode") && !TrellisSync.SYNC_GROUPS.some(g => g.keys.includes("quickAddMode"))), "quickAddMode is a synced setting (always on)");
    const snap = await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); return buildSnapshot(); });
    ok(snap.settings && snap.settings.quickAddMode === "todoist", "the sync snapshot carries the style");
  });

  /* W5D-03 Todoist 96/97: Todoist-style dates (planned) reach the calendar sync; event moves update the planned date */
  await T("W5D-03", async ({ p, ev, ok, wait }) => {
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); const g = createProject({ name: "Gym" }); g.gxCalSync = true; saveProject(g); go("inbox"); });
    await ev(() => Lazy.load("calsync")); // GX.cal's engine is js/integrations/sources-cal.js, in the "calsync" Lazy group since it left start-up
    await wait(200); await p.fill("#qa", "Arm day tomorrow at 7am for 1h #Gym"); await p.press("#qa", "Escape").catch(() => {}); await p.press("#qa", "Enter"); await wait(300);
    const r = await ev(() => {
      const t = all().find(x => x.title === "Arm day"); if (!t) return null;
      const elig = GX.cal.eligible(t, {}, S.projects); const e = GX.cal.taskToEvent(t);
      const plan = GX.cal.plan({ tasks: [t], projects: S.projects, events: [], cfg: {}, lo: "2026-11-01", hi: "2026-12-31" });
      const patch = GX.cal.eventToPatch({ title: "Arm day", start: "2026-11-18T18:00", end: "2026-11-18T19:00" }, t, e.field);
      const dated = GX.cal.taskToEvent({ id: "x", title: "D", planned: "2026-11-20" });
      return { planned: t.planned, due: t.due, elig, field: e.field, start: e.start, end: e.end, ops: (Array.isArray(plan) ? plan : plan.ops).map(o => o.type), patch, dated: [dated.field, dated.allDay, dated.start] };
    });
    ok(r && r.planned === "2026-11-17T07:00" && !r.due, "Todoist syntax stores the date as planned: " + JSON.stringify(r && [r.planned, r.due]));
    ok(r.elig && r.field === "plannedTime" && r.start === "2026-11-17T07:00" && r.end === "2026-11-17T08:00" && r.ops.includes("create"), "planned task is eligible and becomes an event 07:00–08:00: " + JSON.stringify(r));
    ok(r.patch.planned === "2026-11-18T18:00" && !("due" in r.patch) && !("start" in r.patch), "moving the event moves the planned date: " + JSON.stringify(r.patch));
    ok(r.dated[0] === "planned" && r.dated[1] === true && r.dated[2] === "2026-11-20", "a date-only planned date is an all-day event");
  });

  /* W5D-04 Todoist 95: a recurring task survives the Todoist CSV round trip with its date and repeat */
  await T("W5D-04", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { const h = createProject({ name: "Home" }); createTask({ title: "Exp weekly", status: "next", projectId: h.id, priority: 4, planned: "2026-11-23", recurrence: { freq: "week", interval: 1, byDay: [1], strategy: "strict", ends: { type: "never" } } }); createTask({ title: "Standup", status: "next", projectId: h.id, due: "2026-11-17T09:30", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" } } }); });
    await go("settings/data"); await p.click('#viewBody [data-act="io-export-todoist"]'); await wait(300);
    const z = await ev(async () => { const s = IOXUI.saved[IOXUI.saved.length - 1]; const files = await Zip.textFiles(s.bytes); const home = files.find(f => f.name === "Home.csv"); const plan = Importers.todoist(files, { now: new Date() }); const pick = n => { const t = plan.tasks.find(x => x.title === n); return t && { date: t.planned || t.due, rec: t.recurrence, notes: t.notes }; }; return { csv: home.text, a: pick("Exp weekly"), b: pick("Standup"), warn: plan.warnings }; });
    ok(/every monday starting 2026-11-23/.test(z.csv) && /every day at 09:30 starting 2026-11-17/.test(z.csv), "exported DATE texts: " + (z.csv.match(/every[^,]*/g) || []).join(" | "));
    ok(z.a && z.a.date === "2026-11-23" && z.a.rec && z.a.rec.freq === "week" && JSON.stringify(z.a.rec.byDay) === "[1]", "weekly task re-imports with its date and repeat: " + JSON.stringify(z.a));
    ok(z.b && z.b.date === "2026-11-17T09:30" && z.b.rec && z.b.rec.freq === "day", "timed daily task keeps its time: " + JSON.stringify(z.b));
    ok(!z.warn.some(w => /recurring task/.test(w)), "no 'recurrence kept as text' warning");
  });

  /* W5D-05 Microsoft To Do 47/48: renames, edits, new tasks and deletions go to To Do (local Graph fake, plain web page) */
  await T("W5D-05", async ({ p, ev, ok, go, wait }) => {
    await ev(() => {
      const G = window.__G = { calls: [], lists: [{ id: "L1", displayName: "Tasks" }], tasks: { L1: [{ id: "T1", title: "Renew passport", status: "notStarted", importance: "normal", lastModifiedDateTime: "2026-11-15T08:00:00Z", dueDateTime: { dateTime: "2026-12-01T00:00:00.0000000", timeZone: "UTC" } }, { id: "T2", title: "Old errand", status: "notStarted", importance: "normal", lastModifiedDateTime: "2026-11-15T08:00:00Z" }] }, planner: [{ id: "P1", title: "Q4 plan", percentComplete: 0, createdDateTime: "2026-11-10T07:00:00Z", "@odata.etag": 'W/"abc"' }], n: 0 };
      GXUI.fetch = async (url, o = {}) => {
        const u = new URL(url); const m = o.method || "GET"; const h = o.headers || {}; G.calls.push([m, u.pathname, o.body || ""]);
        const J = (b, s = 200) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        if (h.Authorization !== "Bearer ms-token") return J({ error: { message: "bad token" } }, 401);
        const pth = u.pathname.replace(/^\/v1\.0/, "");
        if (pth === "/me/todo/lists") return J({ value: G.lists });
        let mm = /^\/me\/todo\/lists\/(\w+)\/tasks$/.exec(pth);
        if (mm && m === "GET") return J({ value: G.tasks[mm[1]] });
        if (mm && m === "POST") { const t = Object.assign({ id: "N" + (++G.n), status: "notStarted", lastModifiedDateTime: "2026-11-16T10:01:00Z" }, JSON.parse(o.body)); G.tasks[mm[1]].push(t); return J(t, 201); }
        mm = /^\/me\/todo\/lists\/(\w+)\/tasks\/(\w+)$/.exec(pth);
        if (mm && m === "PATCH") { const t = G.tasks[mm[1]].find(x => x.id === mm[2]); Object.assign(t, JSON.parse(o.body), { lastModifiedDateTime: "2026-11-16T10:02:00Z" }); return J(t); }
        if (mm && m === "DELETE") { G.tasks[mm[1]] = G.tasks[mm[1]].filter(x => x.id !== mm[2]); return new Response(null, { status: 204 }); }
        if (pth === "/me/planner/tasks") return J({ value: G.planner });
        mm = /^\/planner\/tasks\/(\w+)$/.exec(pth);
        if (mm && m === "PATCH") { Object.assign(G.planner[0], JSON.parse(o.body)); return new Response(null, { status: 204 }); }
        return J({ error: { message: "not found " + pth } }, 404);
      };
    });
    await go("settings/integrations");
    for (const type of ["mstodo", "planner"]) {
      await p.selectOption('form[data-form="gx-src-add"] select[name="type"]', type); await p.click('form[data-form="gx-src-add"] button[type="submit"]');
      await p.waitForFunction(type => (GXUI.srcList ? GXUI.srcList() : []).some(s => s.type === type), type, { timeout: 5000 }).catch(() => {}); await settle(p);
    }
    await p.fill('[data-gx-acct="gxMs"] input[data-gx-acct-f="gxMs:accessToken"]', "ms-token"); await p.locator('[data-gx-acct="gxMs"] input[data-gx-acct-f="gxMs:accessToken"]').dispatchEvent("change"); await settle(p);
    await ev(() => document.querySelectorAll('input[data-act-change="gx-src-wb"]').forEach(x => { if (!x.checked) x.click(); })); await wait(200);
    ok(await p.locator('button[data-act="gx-src-sync"]').count() === 1, "Sync now offered on the plain web page (Graph allows browser CORS)");
    const sync = async () => { await p.click('button[data-act="gx-src-sync"]'); await p.waitForFunction(() => !GXUI.busy.src, null, { timeout: 8000 }); await wait(300); };
    await sync();
    let ts = await ev(() => all().filter(t => t.ext).map(t => t.title));
    ok(ts.includes("Renew passport") && ts.includes("Old errand") && ts.includes("Q4 plan"), "imported: " + ts.join(", "));
    await p.clock.fastForward(60000);
    await ev(() => { const f = n => all().find(x => x.title === n); const a = f("Renew passport"); updateTask(a.id, { title: "Renew passport (urgent)", priority: 4, notes: "Bring the old one" }); createTask({ title: "Made in Trellis", status: "next", projectId: a.projectId, due: "2026-11-20" }); trashTask(f("Old errand").id); updateTask(f("Q4 plan").id, { title: "Q4 plan v2" }); });
    await p.clock.fastForward(60000);
    await sync();
    const G = await ev(() => ({ L1: __G.tasks.L1, planner: __G.planner[0], calls: __G.calls.filter(c => c[0] !== "GET").map(c => c[0] + " " + c[1]) }));
    const t1 = G.L1.find(x => x.id === "T1");
    ok(t1 && t1.title === "Renew passport (urgent)" && t1.importance === "high" && t1.body && t1.body.content === "Bring the old one", "rename, priority and notes pushed to To Do: " + JSON.stringify(t1));
    const made = G.L1.find(x => x.title === "Made in Trellis");
    ok(made && made.dueDateTime && made.dueDateTime.dateTime.startsWith("2026-11-20"), "task created in Trellis is created in To Do: " + JSON.stringify(made));
    ok(!G.L1.some(x => x.id === "T2"), "task deleted in Trellis is deleted in To Do; calls: " + G.calls.join(", "));
    ok(G.planner.title === "Q4 plan v2", "Planner title edit written back");
    const linked = await ev(() => { const t = all().find(x => x.title === "Made in Trellis"); return t && t.ext && t.ext.system === "mstodo" && !!t.ext.id; });
    ok(linked, "the new task is linked to its To Do copy");
    const before = G.calls.length; await p.clock.fastForward(60000); await sync();
    const again = await ev(() => ({ n: __G.calls.filter(c => c[0] !== "GET").length, made: all().filter(t => t.title === "Made in Trellis").length, old: all().filter(t => t.title === "Old errand" && !t.deletedAt).length }));
    ok(again.n === before && again.made === 1 && again.old === 0, "a second sync writes nothing and re-imports nothing: " + JSON.stringify(again));
  });

  /* W5D-06 Vikunja VK-D04: Settings → Reminders → E-mail notifications configures the server (REST on the web page) */
  await T("W5D-06", async ({ p, ev, ok, go, wait }) => {
    const srv = { email: { to: "", reminders: false, digest: false, digestTime: "08:00", lastDigest: null }, patches: [], tests: 0 };
    await p.route("https://sync.example.test/**", async r => {
      const u = new URL(r.request().url()); const m = r.request().method(); const H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (m === "OPTIONS") return r.fulfill({ status: 204, headers: H });
      if (u.pathname === "/.well-known/trellis-server-key") return r.fulfill({ status: 404, headers: H, body: "{}" }); // an older server: used unpinned
      if (r.request().headers().authorization !== "Bearer tok-1") return r.fulfill({ status: 401, headers: H, body: '{"error":"bad token"}' });
      const J = b => r.fulfill({ status: 200, headers: Object.assign({ "content-type": "application/json" }, H), body: JSON.stringify(b) });
      if (u.pathname === "/v1/integrations" && m === "PATCH") { const b = JSON.parse(r.request().postData()); srv.patches.push(b); Object.assign(srv.email, b.email); }
      if (u.pathname === "/v1/integrations/email/test") { srv.tests++; return J({ ok: true, to: srv.email.to }); }
      return J({ smtpConfigured: true, email: srv.email, sources: [] });
    });
    await ev(() => TrellisStorage.meta.set("w5dServer", { url: "https://sync.example.test", token: "tok-1" }));
    await go("settings/reminders");
    ok(/E-mail notifications/.test(await p.textContent("#viewBody")), "section in Settings → Reminders");
    await p.click('[data-act="w5d-mail-load"]'); await p.waitForFunction(() => !W5D.busy.mail); await wait(200);
    await p.fill('form[data-form="w5d-mail"] input[name="to"]', "me@example.com"); await p.check('form[data-form="w5d-mail"] input[name="reminders"]'); await p.check('form[data-form="w5d-mail"] input[name="digest"]'); await p.fill('form[data-form="w5d-mail"] input[name="digestTime"]', "07:30");
    await p.click('form[data-form="w5d-mail"] button[type="submit"]'); await p.waitForFunction(() => !W5D.busy.mail); await wait(200);
    ok(srv.patches.length === 1 && JSON.stringify(srv.patches[0]) === JSON.stringify({ email: { to: "me@example.com", reminders: true, digest: true, digestTime: "07:30" } }), "PATCH /v1/integrations sent: " + JSON.stringify(srv.patches));
    ok(/Saved on your sync server/.test(await p.textContent("#viewBody")), "confirmation shown");
    await p.click('[data-act="w5d-mail-test"]'); await p.waitForFunction(() => !W5D.busy.mail); await wait(200);
    ok(srv.tests === 1 && /Test e-mail sent to me@example.com/.test(await p.textContent("#viewBody")), "test e-mail through the server");
  });

  /* W5D-06b the same section over the claude.ai "Trellis Sync" connector (MCP trellis_notifications) */
  await T("W5D-06b", async ({ p, ev, ok, go, wait }) => {
    await go("settings/reminders");
    await p.click('[data-act="w5d-mail-load"]'); await p.waitForFunction(() => !W5D.busy.mail); await wait(200);
    await p.fill('form[data-form="w5d-mail"] input[name="to"]', "me@example.com"); await p.check('form[data-form="w5d-mail"] input[name="digest"]');
    await p.click('form[data-form="w5d-mail"] button[type="submit"]'); await p.waitForFunction(() => !W5D.busy.mail); await wait(200);
    const calls = await ev(() => window.__mcpCalls.filter(c => c[1] === "trellis_notifications").map(c => c[2]));
    ok(calls.length === 2 && JSON.stringify(calls[1]) === JSON.stringify({ email: { to: "me@example.com", reminders: false, digest: true, digestTime: "08:00" } }), "connector calls: " + JSON.stringify(calls));
  }, { init: CLAUDE });

  /* W5D-07 Super Productivity SP-TT14 / SP-F06: tracking off blocks the Y key; "start a focus session whenever tracking starts" */
  await T("W5D-07", async ({ p, ev, ok, go, wait }) => {
    const id = await ev(() => { S.settings.keyPreset = "superprod"; S.settings.timeTracking = false; saveSettings(); return createTask({ title: "Track me", status: "next" }).id; });
    await go("next");
    const sel = () => ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(r => r.dataset.id === id) - 1; kbMove(1); return kbTask() && kbTask().id === id; }, id);
    ok(await sel(), "row highlighted"); await p.keyboard.press("y"); await wait(200);
    ok(await ev(() => !S.settings.tracking), "Y doesn't start tracking while Time tracking is off");
    await ev(id => { spStart(id); if (typeof pomoStartFor === "function") pomoStartFor(id, "pomodoro"); }, id); await wait(200);
    ok(await ev(() => !S.settings.tracking), "nor does any other start path (focus timer, spStart)");
    await ev(() => { if (typeof POMO !== "undefined") { POMO.running = false; } S.settings.timeTracking = true; saveSettings(); });
    await go("settings/time"); ok(/Start a focus session whenever tracking starts/.test(await p.textContent("#viewBody")), "option in Settings → Time tracking");
    await p.check('input[data-act-change="w5d-set"][data-k="trackFocus"]'); await wait(100);
    await go("next"); await sel(); await p.keyboard.press("y"); await wait(300);
    ok(await ev(id => !!S.settings.tracking && POMO.running && S.ui.focusTask === id, id), "Y starts tracking and a focus session");
  });

  /* W5D-08 Things 6 / TickTick 68: the first .ics file imported shows its events at once */
  await T("W5D-08", async ({ p, ev, ok, go, wait }) => {
    await go("settings/calendar");
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:w5-1", "SUMMARY:Dentist visit", "DTSTART:20261116T140000", "DTEND:20261116T150000", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    await p.setInputFiles('input[data-act-change="vx-ics-file"]', { name: "mine.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
    const listed = () => listCalEvents(today(), today()).some(e => e.title === "Dentist visit");
    await p.waitForFunction(listed, null, { timeout: 10000 }).catch(() => {});
    ok(await ev(listed), "events listed without a reload");
    await go("calendar-day-2026-11-16"); ok(/Dentist visit/.test(await p.textContent("#viewBody")), "shown on the calendar");
  });

  /* W5D-09 Mindwtr 195: a freshly opened calendar bookmark keeps its own view and date */
  await T("W5D-09", async ({ ctx, ok }) => {
    const a = await ctx.newPage(); await a.route(/^https?:\/\//, r => r.abort()); await a.goto(APP + "#calendar-month-2026-12-01"); await a.waitForFunction(() => typeof S !== "undefined" && S.ready);
    const b = await ctx.newPage(); await b.route(/^https?:\/\//, r => r.abort());
    await b.goto(APP + "#calendar-week-2027-01-11"); await b.waitForFunction(() => typeof S !== "undefined" && S.ready);
    // state arriving from elsewhere right after opening (another window, a sync: drawn as it comes, like every arrival; without
    // the draw, the page's timed checks alone had to catch it, and on a busy machine they had all run before it came)
    await b.evaluate(() => { S.ui.calMode = "month"; S.ui.calDay = "2026-12-01"; render(); });
    const own = () => calMode() === "week" && calDay() === "2027-01-11" && /calendar-week-2027-01-11/.test(location.hash);
    await b.waitForFunction(own, null, { timeout: 5000 }).catch(() => {}); // put back by the page's own checks in its first seconds
    ok(await b.evaluate(own), "the bookmark's own window wins");
    await b.click('[data-act="tc-mode"][data-v="month"]'); await b.waitForFunction(() => calMode() === "month", null, { timeout: 5000 }).catch(() => {});
    await b.waitForTimeout(2000); // past the page's remaining checks: the person's choice must not be put back
    ok(await b.evaluate(() => calMode() === "month"), "after the person changes view, their choice stays");
    await a.close(); await b.close();
  });

  /* W5D-10 Mindwtr A19: Trellis Sync Server on the web page with "Allow insecure connections (HTTP)" */
  await T("W5D-10", async ({ p, ev, ok, go, wait }) => {
    await go("settings/sync");
    await p.selectOption('select[data-act-change="px-sync-provider"]', "selfhosted-web"); await wait(200);
    ok(/Allow insecure connections \(HTTP\)/.test(await p.textContent("#viewBody")), "override offered for the self-hosted server");
    ok(await ev(() => W5D.checkSyncUrl("http://nas.tail1234.ts.net:8787", false) !== "" && W5D.checkSyncUrl("http://nas.tail1234.ts.net:8787", true) === "" && W5D.checkSyncUrl("http://192.168.1.4", false) === "" && W5D.checkSyncUrl("https://sync.example.com", false) === ""), "http to a non-private host only with the override");
    const srv = { puts: 0 };
    await p.route("http://nas.example.test/**", async r => { const m = r.request().method(); const H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
      if (m === "OPTIONS") return r.fulfill({ status: 204, headers: H });
      if (/\/\.well-known\/trellis-server-key$/.test(r.request().url())) return r.fulfill({ status: 404, headers: H, body: "{}" }); // an older server: used unpinned
      if (m === "PUT") { srv.puts++; return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ ok: true, stats: { added: 1 } }) }); }
      return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ format: "trellis-sync", version: 1, tasks: {}, projects: {}, settings: {}, tombstones: {} }) }); });
    await p.fill('input[data-act-change="w5d-srv"][data-k="url"]', "http://nas.example.test"); await p.locator('input[data-act-change="w5d-srv"][data-k="url"]').dispatchEvent("change");
    await p.fill('input[data-act-change="w5d-srv"][data-k="token"]', "tok"); await p.locator('input[data-act-change="w5d-srv"][data-k="token"]').dispatchEvent("change"); await wait(200);
    ok(/Plain http only works/.test(await p.textContent("#viewBody")), "plain http to a non-private host is refused by default");
    await skipE2E(p, "selfhosted-web"); // the encryption step answered "without": this checks the http override
    let err = await ev(() => syncNow("selfhosted-web").then(() => "", e => e.message || e.code));
    ok(/https/.test(err) && srv.puts === 0, "sync refused without the override: " + err);
    await p.check('input[data-act-change="w5d-srv-insecure"]'); await wait(200);
    ok(/anyone on the network path can read your tasks/.test(await p.textContent("#viewBody")), "clear warning while it is on");
    err = await ev(() => syncNow("selfhosted-web").then(() => "", e => e.message || e.code));
    ok(!err && srv.puts === 1, "sync works over http with the override: " + err);
  });

  /* W5D-11 SP gap 10 / MS To Do gap 4: Dropbox and OneDrive sync on the plain web page; OneDrive exercised with a Graph fake */
  await T("W5D-11", async ({ p, ev, ok, go, wait }) => {
    await go("settings/sync");
    const opts = await ev(() => [...document.querySelectorAll('select[data-act-change="px-sync-provider"] option')].map(o => o.value + (o.disabled ? ":off" : "") + "=" + o.textContent));
    ok(opts.some(o => o.startsWith("dropbox=")) && opts.some(o => o.startsWith("onedrive=")) && !opts.some(o => /apps only/.test(o) && /dropbox|onedrive/.test(o)), "available here: " + opts.join(" | "));
    await ev(() => {
      const files = window.__od = new Map(); TrellisStorage.meta.set("gxMs", { accessToken: "od-token" });
      GXUI.fetch = async (url, o = {}) => {
        const u = new URL(url); const m = o.method || "GET"; const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        if (u.hostname === "dl.onedrive.test") { const f = files.get(decodeURIComponent(u.pathname.slice(1))); return f && !(o.headers || {}).Authorization ? new Response(f.text) : J({}, 401); } // pre-authenticated download URL (w6d)
        if ((o.headers || {}).Authorization !== "Bearer od-token") return J({ error: { code: "InvalidAuthenticationToken" } }, 401);
        const pth = decodeURIComponent(u.pathname.replace(/^\/v1\.0/, ""));
        if (/^\/me\/drive\/special\/approot:\/Trellis Sync:\/children$/.test(pth)) return J({ value: [...files.values()].map(f => ({ id: f.id, name: f.name, lastModifiedDateTime: "2026-11-16T10:00:00Z", file: {} })) });
        let mm = /^\/me\/drive\/special\/approot:\/Trellis Sync\/(.+):\/content$/.exec(pth);
        if (mm && m === "PUT") { const f = { id: "id-" + mm[1], name: mm[1], text: o.body }; files.set(f.id, f); return J({ id: f.id, name: f.name }); }
        mm = /^\/me\/drive\/items\/(.+)\/content$/.exec(pth); if (mm) return new Response("", { status: 302, headers: { Location: "https://dl.onedrive.test/" + encodeURIComponent(mm[1]) } }); // real Graph: 302
        mm = /^\/me\/drive\/items\/([^/]+)$/.exec(pth); if (mm && m === "GET") { const f = files.get(mm[1]); return f ? J({ id: f.id, name: f.name, "@microsoft.graph.downloadUrl": "https://dl.onedrive.test/" + encodeURIComponent(f.id) }) : J({}, 404); }
        return J({ error: { code: "itemNotFound", message: pth } }, 404);
      };
      createTask({ title: "Synced via OneDrive", status: "next" });
    });
    const err = await ev(() => syncNow("onedrive").then(() => "", e => JSON.stringify(e)));
    const names = await ev(() => [...__od.values()].map(f => f.name));
    ok(!err && names.length === 1 && /^trellis-sync-.+\.json$/.test(names[0]) && await ev(() => /Synced via OneDrive/.test([...__od.values()][0].text)), "this device's file written to OneDrive (app folder): " + names + " " + err);
  });
  await T("W5D-11b", async ({ ev, ok, go }) => {
    await go("settings/sync");
    const opts = await ev(() => [...document.querySelectorAll('select[data-act-change="px-sync-provider"] option')].filter(o => /dropbox|onedrive/.test(o.value)).map(o => o.value + (o.disabled ? ":off" : "")));
    ok(opts.includes("dropbox:off") && opts.includes("onedrive:off"), "on the claude.ai page they stay apps-only: " + opts.join(","));
  }, { init: CLAUDE });

  /* W5D-12 OmniFocus: Forecast tag respects availability; badge Due soon / Flagged; single-action lists; paste; defer by a week */
  await T("W5D-12", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { S.settings.forecastTag = "today"; saveSettings(); createTask({ title: "Tagged now", status: "next", tags: ["today"] }); createTask({ title: "Tagged later", status: "next", tags: ["today"], start: "2026-11-20" }); });
    await go("forecast"); const fc = await p.textContent("#viewBody");
    ok(/Tagged now/.test(fc) && !/Tagged later/.test(fc), "Forecast tag lists available actions only (deferred one hidden)");
    const counts = await ev(() => { createTask({ title: "Over", status: "next", due: "2026-11-10" }); createTask({ title: "Soon", status: "next", due: "2026-11-17" }); createTask({ title: "Far", status: "next", due: "2026-12-30" }); createTask({ title: "Flag A", status: "next", starred: true }); createTask({ title: "Flag done", status: "done", starred: true });
      const r = {}; for (const m of ["duesoon", "flagged"]) { S.settings.badgeCount = m; VX.updateBadge(true); r[m] = VX.badge[VX.badge.length - 1]; } return r; });
    ok(counts.duesoon === 2 && counts.flagged === 1, "badge counts: " + JSON.stringify(counts));
    await go("settings/appearance"); const bopts = await ev(() => [...document.querySelectorAll('select[data-k="badgeCount"] option')].map(o => o.value));
    ok(bopts.includes("duesoon") && bopts.includes("flagged"), "badge options: " + bopts.join(","));
    const pid = await ev(() => createProject({ name: "Errands list" }).id);
    await ev(pid => ACT["edit-project"]({ dataset: { id: pid } }), pid); await wait(200);
    await p.check('#modalWrap input[name="w5dSingle"]'); await p.locator('#modalWrap form[data-form="pj-project"]').evaluate(f => f.requestSubmit()); await wait(200);
    ok(await ev(pid => S.projects[pid].singleActions === true && Engine.projectHasNextAction(S.projects[pid], all()), pid), "single-action list: never stalled");
    await go("review"); // Weekly review "no next action" list leaves it out
    const stalled = await ev(() => typeof Engine !== "undefined" && Object.values(S.projects).filter(p => !p.deletedAt && p.status === "active" && !Engine.projectHasNextAction(p, all())).map(p => p.name));
    ok(!stalled.includes("Errands list"), "not in the stalled list: " + stalled.join(","));
    // paste creates tasks, so it needs a paired link provider (js/core/link-providers.js)
    const lpTok = await ev(async () => { await lzJS("core/link-providers"); return (await LinkProviders.pair("Test", { mode: "silent" })).token; });
    await ev(async k => { window.trellisOpenLink("trellis://paste?target=Shopping&token=" + k + "&content=" + encodeURIComponent("- Buy milk @due(2026-11-20)\n- Call Ana @flagged")); await FixesUI.lastLink; }, lpTok); await wait(200);
    const pasted = await ev(() => { const sp = Object.values(S.projects).find(x => x.name === "Shopping"); return all().filter(t => /Buy milk|Call Ana/.test(t.title)).map(t => [t.title, t.due, !!t.starred, t.projectId === (sp && sp.id)]); });
    ok(pasted.length === 2 && pasted.every(x => x[3]) && pasted.some(x => x[0] === "Buy milk" && x[1] === "2026-11-20") && pasted.some(x => x[0] === "Call Ana" && x[2]), "paste command imports TaskPaper text into the target project: " + JSON.stringify(pasted));
    const id = await ev(() => createTask({ title: "Defer me", status: "next" }).id);
    const id2 = await ev(() => createTask({ title: "Defer more", status: "next", start: "2026-11-20" }).id);
    for (const x of [id, id2]) { await ev(x => Interact.openMenu(x, 200, 200, "dates"), x); await wait(150); await p.click('#cmenu [data-cm="date"][data-v="start:+7"], [data-cm="date"][data-v="start:+7"]'); await wait(150); }
    ok(await ev(([a, b]) => S.tasks[a].start === "2026-11-23" && S.tasks[b].start === "2026-11-27", [id, id2]), "Defer by a week: from today, or a week after the current defer date");
  });

  /* W5D-13 Vikunja VK-S02: export ZIP import brings attachments (local store) and saved filters */
  await T("W5D-13", async ({ p, ev, ok, go, wait }) => {
    const zip = await ev(() => {
      const data = [{ id: 1, title: "Home", tasks: [{ id: 10, title: "Fix tap", description: "<p>Kitchen</p>", attachments: [{ id: 5, task_id: 10, file: { id: 77, name: "tap.txt", mime: "text/plain", size: 9 } }] }, { id: 11, title: "Paint fence" }] }];
      const filters = [{ id: 3, title: "Urgent open", filters: { filter: "done = false && priority >= 3" }, is_favorite: true }];
      const bytes = Zip.write([{ name: "data.json", data: JSON.stringify(data) }, { name: "filters.json", data: JSON.stringify(filters) }, { name: "VERSION", data: "v0.24" }, { name: "files/77", data: new TextEncoder().encode("drip drip") }]);
      return Array.from(bytes);
    });
    await go("settings/data");
    await p.setInputFiles('input[data-act-change="io-import-vikunja"]', { name: "vikunja-export.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
    await p.waitForSelector('#modalWrap [data-act="io-apply"]', { timeout: 10000 }).catch(() => {});
    ok(/attachment/.test(await p.textContent("#modalWrap")), "preview mentions the attachment");
    await p.click('#modalWrap [data-act="io-apply"]'); await wait(300);
    await p.waitForFunction(() => IOXUI.last && (!IOXUI.last.attachP || IOXUI.last.attachments >= 1), null, { timeout: 5000 }).catch(() => {}); await wait(300);
    const r = await ev(() => { const t = all().find(x => x.title === "Fix tap"); const f = (S.settings.filters || []).find(x => x.name === "Urgent open"); return { att: t && (t.attachments || []).map(a => [a.name, a.size]), filter: f && [f.query, !!f.favorite] }; });
    ok(r.att && r.att.length === 1 && r.att[0][0] === "tap.txt", "attachment copied into the task: " + JSON.stringify(r.att));
    ok(r.filter && r.filter[0] === "done = false && priority >= 3" && r.filter[1], "saved filter imported: " + JSON.stringify(r.filter));
  });

  /* W5D-14 Todoist 89 / 82: karma drops for overdue tasks; filters get colours */
  await T("W5D-14", async ({ p, ev, ok, go, wait }) => {
    await go("progress"); const pts = async () => +((await p.textContent("#viewBody")).match(/(\d+) pts/) || [])[1];
    await ev(() => { for (let i = 0; i < 6; i++) completeTask(createTask({ title: "Done " + i, status: "next" }).id); }); await go("inbox"); await go("progress");
    const k0 = await pts();
    await ev(() => { for (let i = 0; i < 5; i++) createTask({ title: "Overdue k" + i, status: "next", due: "2026-11-0" + (i + 1) }); }); await go("inbox"); await go("progress");
    const k1 = await pts();
    await p.clock.fastForward(24 * 3600e3); await go("inbox"); await go("progress");
    const k2 = await pts();
    ok(k0 > 0 && k1 === k0 - 10 && k2 === k1 - 10, `karma ${k0} → ${k1} (five tasks overdue 4+ days) → ${k2} after another day`);
    ok(/overdue 4\+ days/.test(await p.textContent("#viewBody")), "the rule is explained");
    const fid = await ev(() => { const f = { id: newId(), name: "Work urgent", query: "#work" }; S.settings.filters = (S.settings.filters || []).concat([f]); saveSettings(); renderSide(); return f.id; });
    await go("filters");
    const sel = `#viewBody select[data-act-change="w5d-filter-color"][data-id="${fid}"]`;
    ok(await p.locator(sel).count() === 1, "Filters page with a colour control per filter");
    await p.selectOption(sel, "#D1453B"); await wait(200);
    ok(await ev(fid => S.settings.filters.find(f => f.id === fid).color === "#D1453B", fid), "colour saved on the filter (synced setting)");
    ok(await ev(fid => { const s = document.querySelector(`#side .nav[data-route="filter-${fid}"] svg`); return !!s && /209, 69, 59|#D1453B/i.test(s.style.color); }, fid), "sidebar shows the colour");
  });

  /* W5D-15 a choice made in a Settings form just after opening it survives the page's late async redraws (a lazy module, the
     backups list, user shortcuts arriving): the source type picked, a box ticked, a file being picked */
  await T("W5D-15", async ({ p, ev, ok, wait }) => {
    const lateRedraw = () => ev(() => new Promise(res => setTimeout(() => { window.refreshSettings(); render(); res(); }, 0))); // async: no event being handled
    await ev(() => go("settings/integrations")); await wait(50);
    await p.selectOption('form[data-form="gx-src-add"] select[name="type"]', "mstodo"); await lateRedraw(); await wait(50);
    ok(await ev(() => document.querySelector('form[data-form="gx-src-add"] select[name="type"]').value) === "mstodo", "the picked source type is still picked after a late redraw");
    await p.click('form[data-form="gx-src-add"] button[type="submit"]'); await wait(150);
    ok(await ev(() => (GXUI.srcList ? GXUI.srcList() : []).map(s => s.type).join()) === "mstodo", "and Add source adds that type");
    await lateRedraw(); await wait(50);
    ok(await ev(() => !!document.querySelector('[data-gx-acct="gxMs"]')), "once submitted, the page redraws again (the Microsoft account block appears)");
    await ev(() => { W5D.mail = { smtpConfigured: true, email: { to: "", reminders: false, digest: false, digestTime: "08:00" } }; go("settings/reminders"); }); await wait(50);
    await p.check('form[data-form="w5d-mail"] input[name="reminders"]'); await lateRedraw(); await wait(50);
    ok(await ev(() => document.querySelector('form[data-form="w5d-mail"] input[name="reminders"]').checked), "a ticked box is still ticked after a late redraw");
    // SRV-OUTBOUND-05: an unconfirmed address says so, offers "send it again" and a code field; test and digest wait for it
    await ev(() => { W5D.mail = { smtpConfigured: true, email: { to: "me@example.com", verified: false, verifyPending: true, reminders: true, digest: false, digestTime: "08:00" } }; go("settings/calendar"); go("settings/reminders"); }); await wait(50);
    ok(await ev(() => { const f = document.querySelector('form[data-form="w5d-mail"]'); return !!f && /me@example\.com/.test(f.querySelector(".w5d-unconf").textContent) && !!f.querySelector('[data-act="w5d-mail-verify"]') && !!f.querySelector('input[name="code"]') && f.querySelector('[data-act="w5d-mail-test"]').disabled && f.querySelector('[data-act="w5d-mail-digest"]').disabled; }), "the unconfirmed address: notice, resend, code field; test and digest off");
    await ev(() => { W5D.mail.email.verified = true; go("settings/calendar"); go("settings/reminders"); }); await wait(50);
    ok(await ev(() => !document.querySelector('form[data-form="w5d-mail"] .w5d-unconf') && !document.querySelector('form[data-form="w5d-mail"] [data-act="w5d-mail-test"]').disabled), "confirmed: no notice, test on");
    await ev(() => go("settings/calendar")); await wait(50);
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:w5-15", "SUMMARY:Picked late", "DTSTART:20261116T140000", "DTEND:20261116T150000", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const [chooser] = await Promise.all([p.waitForEvent("filechooser", { timeout: 10000 }), p.locator('input[data-act-change="vx-ics-file"]').evaluate(i => i.click())]);
    await lateRedraw(); await chooser.setFiles({ name: "late.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
    const listed = () => listCalEvents(today(), today()).some(e => e.title === "Picked late");
    await p.waitForFunction(listed, null, { timeout: 10000 }).catch(() => {});
    ok(await ev(listed), "a file picked while a late redraw came in is still imported");
  });

  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
