/* Wave 13 C (js/tasks/link-titles.js and its lazy modules, js/ai/stt-local.js, lib/ics-expand.js; prefix w13c). Ids W13C-xx.
   Run: NODE_PATH=<repo>/node_modules node app/test/w13-cal.smoke.js   (ONLY=W13C-03 runs one)
   Every outside service is a local fake: web pages through Playwright routes, the calendar feed, Dropbox (API and content
   hosts) and the speech model files are small HTTP servers on 127.0.0.1; every other http(s) request is aborted.
     W13C-01 N1 page titles for captured web addresses (SPEC acceptance 1–5; 6 is server/test/pages-collection.test.js W9P-S03)
     W13C-02 N2 a moved instance shows on its new day only, in the week view (acceptance 9)
     W13C-03 197 guard: a URL feed survives a reload and is fetched again only after 30 minutes
     W13C-04 200 guard: CATEGORIES calendars after a reload; a hidden one stays hidden after a reload
     W13C-05 N6 Outlook Tasks CSV through Settings → Data: preview, import, re-import, undo, another language (acceptance 1–5)
     W13C-06 225 Dropbox: Test connection reports the API and content hosts separately (acceptance 1)
     W13C-07 225 Dropbox: a large attachment syncs to attachments/<id> and a second device downloads the same bytes; sealed
             (TRB1) with sync encryption on; upload sessions; purge (acceptance 2, 3)
     W13C-08 225 Dropbox: 401 then refresh ok / refresh refused; first sign-in makes Dropbox the provider (acceptance 4, 5)
     W13C-10 owner decision 7: Dropbox sync without sync encryption: the first sync waits for the passphrase step, a hint opens the setting
     W13C-09 29 offline transcription with a fake engine: no request before Download, a wrong checksum is refused, Ramble
             makes "buy milk" due tomorrow with no request while transcribing, Remove model empties the cache (acceptance 1–4)
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); W13C-09's Ramble recording needs Chromium's fake microphone,
   so other engines skip that part (a "skip - W13C-09: needs Chromium" line). */
"use strict";
const { browserType, isChromium, launchOptions, skipChromiumOnly, appPath } = require("./browser-lib.js");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { lazyIdle } = require("./wait-lib");
const { skipE2E } = require("./e2e-lib.js");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const sha = b => crypto.createHash("sha256").update(b).digest("hex");
/** A local HTTP server: handler(req, body, res) → {status, headers, body} | undefined (handler answered). CORS open. */
function serve(handler) {
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      const parts = []; req.on("data", d => parts.push(d)); req.on("end", async () => {
        const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, dropbox-api-arg, accept", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-expose-headers": "retry-after, content-length" };
        if (req.method === "OPTIONS") { rsp.writeHead(204, cors); rsp.end(); return; }
        s.hits.push(req.method + " " + req.url);
        const r = await handler(req, Buffer.concat(parts));
        rsp.writeHead(r.status || 200, Object.assign({}, cors, r.headers || {})); rsp.end(r.body == null ? "" : r.body);
      });
    });
    s.hits = []; s.listen(0, "127.0.0.1", () => { s.base = "http://127.0.0.1:" + s.address().port; res(s); });
  });
}
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const open = async (allow = [], hash = "#inbox") => {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.reqs = []; p.on("request", r => p.reqs.push(r.url()));
    await p.route(/^https?:\/\//, r => { const u = r.request().url(); if (o.pages && o.pages(u, r)) return; return allow.some(a => u.startsWith(a)) ? r.continue() : r.abort(); });
    if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + hash); await ready(p);
    // go: then wait until no lazy file is loading (Settings pages redraw as their lazy sections arrive: W13C-03, W13C-05)
    p.ev = (f, a) => p.evaluate(f, a); p.wait = (ms = 150) => p.waitForTimeout(ms); p.go = r => p.ev(r => go(r), r).then(() => p.wait(250)).then(() => lazyIdle(p));
    return p;
  };
  try { await fn({ ctx, ok, open }); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const p of ctx.pages()) if (p.errs && p.errs.length) { fails.push(id + ": page errors " + p.errs.join(" | ")); console.log("FAIL " + id + ": page errors " + p.errs.join(" | ")); } await ctx.close(); }
};
const cal = evs => ["BEGIN:VCALENDAR", "VERSION:2.0"].concat(...evs.map(e => ["BEGIN:VEVENT"].concat(e, ["END:VEVENT"])), ["END:VCALENDAR"]).join("\r\n") + "\r\n";

(async () => {
  browser = await browserType.launch(launchOptions(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]));

  /* W13C-ASK: page titles ask once; No means no request ever, and nothing asks again */
  const asked = { hits: 0 };
  await T("W13C-ASK", async ({ ok, open }) => {
    const p = await open();
    await p.ev(() => quickAdd("https://article.example/no"));
    await p.waitForSelector("#w13cAsk", { timeout: 3000 });
    ok(/Look up page titles/.test(await p.locator("#w13cAsk").innerText()), "the inline prompt asks before the first lookup");
    await p.wait(400); ok(asked.hits === 0, "no request while the question is open");
    await p.click('#w13cAsk button[data-v="0"]'); await p.wait(400);
    ok(asked.hits === 0 && await p.ev(() => lpGet("lookupTitles") === false), "No: stored as off, the waiting lookup is dropped");
    await p.ev(() => quickAdd("https://article.example/no2")); await p.wait(500);
    ok(asked.hits === 0 && !(await p.$("#w13cAsk")), "after No: no question, no request");
    await p.go("settings/quickadd");
    ok(!(await p.locator('input[data-act-change="w13c"][data-op="look"]').isChecked()), "the Settings switch shows the answer (off)");
    // an existing user who had turned the lookup off keeps it off and is never asked; the default (unset) is asked
    await p.ev(() => { lpSet("lookupTitles", false); }); await p.reload(); await ready(p);
    await p.ev(() => quickAdd("https://article.example/no3")); await p.wait(500);
    ok(asked.hits === 0 && !(await p.$("#w13cAsk")), "an explicit off from before stays off without a question");
  }, { pages: (u, r) => { if (!u.startsWith("https://article.example/")) return false; asked.hits++; r.fulfill({ status: 200, headers: { "content-type": "text/html", "access-control-allow-origin": "*" }, body: "<title>X</title>" }); return true; } });

  /* W13C-01 N1 */
  const article = { delay: 0, hits: 0 };
  await T("W13C-01", async ({ ok, open }) => {
    const p = await open();
    const task = () => p.ev(() => Object.values(S.tasks).filter(t => !t.deletedAt).sort((a, b) => b.createdAt - a.createdAt)[0]);
    await p.ev(() => quickAdd("https://article.example/post"));
    // asked once (owner decision): nothing is fetched before the answer
    await p.waitForSelector("#w13cAsk", { timeout: 3000 });
    ok(article.hits === 0 && await p.ev(() => lpGet("lookupTitles") === undefined), "first captured address: the one-time question shows and no request is made before it is answered");
    await p.click('#w13cAsk button[data-v="1"]');
    ok(await p.ev(() => lpGet("lookupTitles") === true && !document.getElementById("w13cAsk")), "Yes is remembered in the existing setting and the prompt goes away");
    await p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Example Article"), null, { timeout: 2000 });
    let t = await task();
    ok(t.title === "Example Article" && t.links.length === 1 && t.links[0].url === "https://article.example/post" && t.links[0].title === "Example Article" && t.links[0].id, "quick add of a bare address: link added, title and link label become the page title within 2 s");
    // 2: the user edits the title before the (1 s late) answer
    article.delay = 1000; const before = article.hits;
    await p.ev(() => quickAdd("https://article.example/slow"));
    await p.wait(100); await p.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "https://article.example/slow"); updateTask(t.id, { title: "My own title" }); });
    await p.wait(1600);
    t = await p.ev(() => Object.values(S.tasks).find(x => (x.links || []).some(l => l.url === "https://article.example/slow")));
    ok(article.hits === before + 1 && t.title === "My own title" && t.links[0].title === "https://article.example/slow", "an edit made before the answer is kept (the page was asked once)");
    article.delay = 0;
    // 3: lookup off → no request at all, the link is still added
    await p.go("settings/quickadd");
    await p.locator('input[data-act-change="w13c"][data-op="look"]').uncheck(); await p.wait(100);
    ok(await p.ev(() => lpGet("lookupTitles") === false), "Settings → Quick add: “Fetch titles of linked pages” off (per device)");
    const hits3 = article.hits;
    await p.ev(() => quickAdd("https://article.example/off")); await p.wait(800);
    t = await p.ev(() => Object.values(S.tasks).find(x => x.title === "https://article.example/off"));
    ok(article.hits === hits3 && t && t.links.length === 1 && t.links[0].url === "https://article.example/off", "lookup off: no request reaches the site, the link is still added, the title stays the address");
    await p.locator('input[data-act-change="w13c"][data-op="look"]').check(); await p.wait(100);
    // 4: a refused host is never fetched
    await p.ev(() => quickAdd("http://127.0.0.1:9/x")); await p.wait(600);
    ok(!p.reqs.some(u => u.startsWith("http://127.0.0.1:9")), "http://127.0.0.1:9/x: no fetch (loopback refused)");
    ok(await p.ev(() => (Object.values(S.tasks).find(x => x.title === "http://127.0.0.1:9/x").links || []).length === 1), "… and it still gets its link");
    // 5: more than an address → no lookup
    const hits5 = p.reqs.length;
    await p.ev(() => quickAdd("see https://a.example/x")); await p.wait(600);
    ok(!p.reqs.slice(hits5).some(u => u.startsWith("https://a.example")), "“see https://a.example/x” (more than an address) is not looked up");
    ok(await p.ev(url => W13C.lookupLabel(url), "https://article.example/label") === "Example Article", "W13C.lookupLabel (wave A's editor links) answers the page title");
    // offline capture: the lookup fails, is kept for the next start and retried once there
    await p.ev(() => quickAdd("https://article.example/down")); await p.wait(600);
    ok(await p.ev(() => (lpGet("w13cRetry") || []).length === 1), "a failed lookup is remembered for one retry at the next start");
    const r0 = p.reqs.length; await p.reload(); await ready(p); await p.waitForTimeout(800);
    ok(p.reqs.slice(r0).some(u => u === "https://article.example/down") && await p.ev(() => !(lpGet("w13cRetry") || []).length), "the next start retries it once (and forgets it after that)");
  }, { pages: (u, r) => {
    if (!u.startsWith("https://article.example/")) return false;
    if (u.endsWith("/down")) { r.abort(); return true; }
    article.hits++;
    setTimeout(() => r.fulfill({ status: 200, headers: { "content-type": "text/html; charset=utf-8", "access-control-allow-origin": "*" }, body: `<html><head><meta property="og:title" content="  Example
      Article "><title>Fallback</title></head><body></body></html>` }), article.delay);
    return true;
  } });

  /* W13C-02 N2 */
  await T("W13C-02", async ({ ok, open }) => {
    const p = await open();
    const ics = cal([["UID:wk1", "SUMMARY:Weekly", "DTSTART:20261116T090000", "DTEND:20261116T100000", "RRULE:FREQ=WEEKLY;COUNT=4"],
      ["UID:wk1", "RECURRENCE-ID:20261123T090000", "SUMMARY:Weekly (moved)", "DTSTART:20261124T140000", "DTEND:20261124T150000"]]);
    await p.ev(t => VX.addFeedText("Team", t), ics); await p.wait(400);
    await p.go("calendar"); await p.ev(() => { S.ui.calMode = "week"; S.ui.calDay = "2026-11-23"; render(); }); await p.wait(400);
    const col = d => p.ev(d => (document.querySelector(`[data-cal-col="${d}"]`) || {}).innerText || "", d);
    ok(/Weekly \(moved\)/.test(await col("2026-11-24")), "Tuesday shows “Weekly (moved)”");
    ok(!/Weekly/.test(await col("2026-11-23")), "Monday shows nothing of the series");
    ok(await p.ev(() => listCalEvents("2026-11-16", "2026-12-13").map(e => e.title + "@" + e.start).join()) === "Weekly@2026-11-16T09:00,Weekly (moved)@2026-11-24T14:00,Weekly@2026-11-30T09:00,Weekly@2026-12-07T09:00", "four instances in all");
    ok(await p.ev(() => { const c = JSON.parse(localStorage.getItem("trellis-vx-ics-v1")); const f = c[S.settings.vxIcs[0].id]; return f.v === 2 && f.overrides.wk1.length === 1; }), "the cache keeps the overrides per UID (cache version 2)");
    await p.ev(t => VX.addFeedText("Odd", t), cal([["UID:x", "SUMMARY:Odd", "DTSTART:20261118T090000", "RRULE:FREQ=HOURLY"]])); await p.go("settings/calendar");
    ok(/1 repeat rule could not be read/.test(await p.ev(() => document.querySelector('[data-sec="vx-ics"]').innerText)), "an unreadable rule is reported on its feed");
  });

  /* W13C-03 / W13C-04 guards for 197 and 200 (round 9 regressions) */
  const feedSrv = await serve(req => ({ headers: { "content-type": "text/calendar" }, body: cal([["UID:std", "SUMMARY:Standup meeting", "DTSTART:20261117T150000", "DTEND:20261117T153000", "CATEGORIES:Work"],
    ["UID:pno", "SUMMARY:Piano lesson", "DTSTART:20261117T170000", "DTEND:20261117T180000", "CATEGORIES:Family"]]) }));
  await T("W13C-03", async ({ ok, open }) => {
    const p = await open([feedSrv.base]);
    await p.go("settings/calendar");
    await p.fill('form[data-form="vx-ics-add"] input[name="url"]', feedSrv.base + "/team.ics"); await p.click('form[data-form="vx-ics-add"] button[type="submit"]');
    await p.waitForFunction(() => /Standup/.test(JSON.stringify(localStorage.getItem("trellis-vx-ics-v1"))), null, { timeout: 5000 });
    ok(feedSrv.hits.length === 1, "subscribing fetched the feed once");
    await p.reload(); await ready(p); await p.go("today");
    await p.waitForFunction(() => /Standup meeting/.test(document.getElementById("viewBody").innerText), null, { timeout: 10000 }).catch(() => {});
    ok(/Standup meeting/.test(await p.ev(() => document.getElementById("viewBody").innerText)), "after a reload the URL feed's events show in Today");
    ok(feedSrv.hits.length === 1, "… without fetching it again (fresher than 30 minutes)");
    await p.clock.fastForward(31 * 60000);
    for (let i = 0; i < 100 && feedSrv.hits.length < 2; i++) await p.wait(100); // the refetch is a network request: wait for it to arrive
    await p.wait(300); // (and for a third one, which must not come)
    ok(feedSrv.hits.length === 2, "31 minutes later it is fetched again (" + feedSrv.hits.length + " fetches)");
  });
  await T("W13C-04", async ({ ok, open }) => {
    const p = await open([feedSrv.base]);
    await p.go("settings/calendar");
    await p.fill('form[data-form="vx-ics-add"] input[name="url"]', feedSrv.base + "/family.ics"); await p.click('form[data-form="vx-ics-add"] button[type="submit"]');
    await p.waitForFunction(() => /Piano/.test(String(localStorage.getItem("trellis-vx-ics-v1"))), null, { timeout: 5000 });
    await p.reload(); await ready(p); await p.go("calendar"); await p.wait(500);
    const chips = await p.ev(() => [...document.querySelectorAll(".gx-cals .gx-calchip")].map(b => b.textContent.trim()));
    ok(chips.some(c => /Work/.test(c)) && chips.some(c => /Family/.test(c)), "after a reload the category calendars Work and Family are there: " + chips.join(", "));
    await p.locator('.gx-calchip:has-text("Family")').click(); await p.wait(300);
    await p.reload(); await ready(p); await p.go("calendar"); await p.wait(500);
    const titles = await p.ev(() => listCalEvents("2026-11-17", "2026-11-17").map(e => e.title));
    ok(titles.includes("Standup meeting") && !titles.includes("Piano lesson"), "hiding Family still hides its events after a reload: " + titles.join(", "));
  });

  /* W13C-05 N6 */
  await T("W13C-05", async ({ ok, open }) => {
    const p = await open();
    const EN = "Subject,Start Date,Due Date,Date Completed,% Complete,Categories,Notes,Priority,Status\r\nSend the report,11/2/2026,11/6/2026,11/5/2026,100,,Numbers,High,Completed\r\nHear back from the landlord,,11/20/2026,,0,,,Normal,Waiting on someone else\r\nBuy light bulbs,,,,0,Home;Errands,,Low,Not Started\r\n,,,,0,,orphan,Normal,Not Started\r\n";
    const ZH = "主题,开始日期,截止日期,完成日期,完成率,类别,备注,优先级,状态\r\n写周报,2026-11-02,2026-11-06,2026-11-05,100,,,高,已完成\r\n等房东回复,,2026-11-20,,0,,,普通,正在等待其他人\r\n买灯泡,,,,0,Home;Errands,,低,未开始\r\n,,,,0,,,普通,未开始\r\n";
    const pick = async (name, text, enc) => {
      await p.go("settings/data");
      const buf = enc === "utf16" ? Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]) : Buffer.from(text);
      await p.setInputFiles('input[data-act-change="io-import-outlook"]', { name, mimeType: "text/csv", buffer: buf });
      // the importers are a Lazy group: wait for the preview (p.go waited for Settings' own lazy redraws, which used to replace the input)
      await p.waitForFunction(() => { const m = document.querySelector("#modalWrap:not([hidden]) .modal"); return m && /new tasks|rows skipped|nothing/i.test(m.innerText); }, null, { timeout: 15000 }).catch(() => {});
      return p.ev(() => document.querySelector("#modalWrap:not([hidden]) .modal").innerText);
    };
    let m = await pick("Tasks-Work.csv", EN);
    ok(/3\s*new tasks/.test(m) && /1\s*rows skipped/.test(m), "preview: 3 tasks and 1 skipped row");
    await p.click('[data-act="io-apply"]'); await p.ev(() => IOXUI.lastRun); await p.wait(300);
    const got = await p.ev(() => { const pr = Object.values(S.projects).find(x => x.name === "Tasks-Work" && !x.deletedAt); const ts = Object.values(S.tasks).filter(t => t.projectId === (pr && pr.id) && !t.deletedAt); return { pr: !!pr, st: ts.map(t => t.status).sort(), tags: (ts.find(t => t.tags.length) || {}).tags, done: (ts.find(t => t.status === "done") || {}).completedAt }; });
    const d = new Date(got.done);
    ok(got.pr && got.st.join() === "done,next,waiting" && JSON.stringify(got.tags) === '["home","errands"]' && d.getFullYear() === 2026 && d.getMonth() === 10 && d.getDate() === 5, "project Tasks-Work with 3 tasks (done, waiting, next), tags home + errands, completedAt on its date");
    await p.click('#modalWrap [data-act="close-modal"]').catch(() => {});
    m = await pick("Tasks-Work.csv", EN);
    ok(/3\s*already imported/.test(m) && !/new tasks/.test(m), "re-importing the same file: 3 unchanged, nothing new");
    await p.click('[data-act="io-apply"]').catch(() => {}); await p.wait(200);
    ok(await p.ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && /outlook-csv:Tasks-Work:/.test(t.importId || "")).length) === 3, "… adds 0");
    await p.ev(() => closeModal());
    m = await pick("Aufgaben.csv", "Betreff,Fällig am,Status\r\nBericht,,Nicht begonnen\r\n");
    ok(/Subject \/ 主题/.test(m) && /Due Date \/ 截止日期/.test(m), "a German export: an error naming the expected headers");
    await p.ev(() => closeModal());
    m = await pick("Chinese.csv", ZH, "utf16");
    ok(/3\s*new tasks/.test(m) && /1\s*rows skipped/.test(m), "a UTF-16 file with the Chinese headers previews the same");
    await p.click('[data-act="io-apply"]'); await p.ev(() => IOXUI.lastRun); await p.wait(300);
    ok(await p.ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && /outlook-csv:Chinese:/.test(t.importId || "")).map(t => t.status).sort().join()) === "done,next,waiting", "… and imports the same");
    await p.click('#modalWrap [data-act="io-undo"]'); await p.wait(400);
    ok(await p.ev(() => !Object.values(S.tasks).some(t => !t.deletedAt && /outlook-csv:Chinese:/.test(t.importId || "")) && !Object.values(S.projects).some(x => x.name === "Chinese" && !x.deletedAt)), "Undo import removes the 3 tasks and the new project");
  });

  /* Dropbox fake: one server answers the API host and the content host (apiBase / contentBase overrides). */
  const dbx = { files: new Map(), tokens: new Set(["at1"]), refreshOk: true, refreshes: 0, sessions: new Map(), n: 0 };
  const dbxSrv = await serve((req, body) => {
    const u = new URL(req.url, "http://x"); const out = (status, j) => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(j) });
    if (u.pathname === "/oauth2/token") { dbx.refreshes++; if (!dbx.refreshOk) return out(400, { error: "invalid_grant" }); const t = "at" + (++dbx.n + 100); dbx.tokens.add(t); return out(200, { access_token: t, expires_in: 14400, token_type: "bearer" }); }
    const tok = String(req.headers.authorization || "").replace(/^Bearer /, ""); if (!dbx.tokens.has(tok)) return out(401, { error_summary: "expired_access_token/" });
    const arg = req.headers["dropbox-api-arg"] ? JSON.parse(req.headers["dropbox-api-arg"]) : null; const j = body.length && /json/.test(req.headers["content-type"] || "") ? JSON.parse(body) : null;
    const put = (path, b) => { const id = "id:" + sha(path).slice(0, 10); dbx.files.set(path.toLowerCase(), { path, b, id, at: new Date().toISOString() }); return out(200, { id, path_lower: path.toLowerCase(), name: path.split("/").pop() }); };
    switch (u.pathname) {
      case "/2/users/get_current_account": return out(200, { account_id: "dbid:x" });
      case "/2/files/upload": return put(arg.path, body);
      case "/2/files/upload_session/start": { const sid = "s" + dbx.sessions.size; dbx.sessions.set(sid, [body]); return out(200, { session_id: sid }); }
      case "/2/files/upload_session/append_v2": dbx.sessions.get(arg.cursor.session_id).push(body); return out(200, null);
      case "/2/files/upload_session/finish": { const parts = dbx.sessions.get(arg.cursor.session_id); parts.push(body); dbx.finished = (dbx.finished || 0) + 1; return put(arg.commit.path, Buffer.concat(parts)); }
      case "/2/files/download": { const f = dbx.files.get(String(arg.path).toLowerCase()) || [...dbx.files.values()].find(x => x.id === arg.path); return f ? { headers: { "content-type": "application/octet-stream" }, body: f.b } : out(409, { error_summary: "path/not_found/" }); }
      case "/2/files/list_folder": case "/2/files/list_folder/continue": {
        const dir = (j.path || "/Trellis Sync").toLowerCase(); const entries = [...dbx.files.values()].filter(f => f.path.toLowerCase().startsWith(dir + "/") && !f.path.slice(dir.length + 1).includes("/")).map(f => ({ ".tag": "file", name: f.path.split("/").pop(), id: f.id, path_lower: f.path.toLowerCase(), server_modified: f.at }));
        return entries.length || dir === "/trellis sync" ? out(200, { entries, has_more: false, cursor: "c" }) : out(409, { error_summary: "path/not_found/" });
      }
      case "/2/files/delete_v2": dbx.files.delete(String(j.path).toLowerCase()); dbx.deleted = (dbx.deleted || 0) + 1; return out(200, {});
      case "/2/files/create_folder_v2": return out(200, {});
      case "/2/auth/token/revoke": dbx.tokens.delete(tok); dbx.revoked = (dbx.revoked || 0) + 1; return out(200, null); // Wave 13 E3
    }
    return out(404, { error: "no such endpoint" });
  });
  const dbxAcct = (extra = {}) => Object.assign({ clientId: "appkey", accessToken: "at1", refreshToken: "rt1", tokenUrl: dbxSrv.base + "/oauth2/token", apiBase: dbxSrv.base, contentBase: dbxSrv.base }, extra);
  // Dropbox as the provider; the end-to-end step (a first sync to a remote provider waits for a choice) is answered with the
  // confirmed skip unless ask (W13C-10 tests the step itself)
  const useDbx = async (p, acct, ask) => { await p.ev(a => { TrellisStorage.meta.set("gxDropbox", a); TrellisStorage.meta.patch("sync", { provider: "dropbox" }); }, acct); if (!ask) await skipE2E(p, "dropbox"); };
  const closed = await serve(() => ({})); const closedBase = closed.base; await new Promise(r => closed.close(r));

  await T("W13C-06", async ({ ok, open }) => {
    const p = await open([dbxSrv.base]);
    await useDbx(p, dbxAcct({ contentBase: closedBase }));
    await p.go("settings/sync"); await p.wait(400);
    ok(await p.locator('button[data-act="w13c"][data-op="dbxTest"]').count() === 1 && /attachments/.test(await p.ev(() => document.getElementById("viewBody").innerText)), "Settings → Sync → Dropbox: Test connection and the attachments folder documented");
    await p.click('button[data-act="w13c"][data-op="dbxTest"]');
    await p.waitForSelector('[data-w13c-test="content"]', { timeout: 8000 });
    const api = await p.locator('[data-w13c-test="api"]').innerText(), content = await p.locator('[data-w13c-test="content"]').innerText();
    ok(/works/.test(api) && !/works/.test(content) && /can't be reached/.test(content), "API host works, the blocked content host is reported separately: " + api + " / " + content);
  });

  await T("W13C-07", async ({ ok, open }) => {
    const A = await open([dbxSrv.base]); await useDbx(A, dbxAcct());
    const tid = await A.ev(async () => {
      const t = createTask({ title: "Photo task", status: "next" }); const n = 5.5 * 1048576; const b = new Uint8Array(n); let x = 7; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; b[i] = x >>> 24; }
      await localAttach(S.tasks[t.id], [new File([b], "photo.png", { type: "image/png" })]); return t.id;
    });
    await A.ev(() => syncNow("dropbox")); await A.wait(200);
    const att = await A.ev(id => S.tasks[id].attachments[0], tid);
    const remote = dbx.files.get(("/Trellis Sync/attachments/" + att.id).toLowerCase());
    ok(att.local === "idb" && att.dbx === 1 && remote && remote.b.length === att.size, "the large file went to …/Trellis Sync/attachments/<id> and the record says so");
    ok(att.blob === sha(remote.b) && !att.blobEnc, "the record carries the SHA-256 of what was uploaded");
    await A.ev(() => syncNow("dropbox")); await A.wait(200);
    const B = await open([dbxSrv.base]); await useDbx(B, dbxAcct());
    await B.ev(() => syncNow("dropbox")); await B.wait(200);
    ok(await B.ev(id => !!(S.tasks[id] && S.tasks[id].attachments[0].dbx), tid), "the second device has the task and its Dropbox attachment record");
    await B.ev(id => openDrawer(id), tid);
    await B.waitForFunction(id => W7D.files.urls.has(S.tasks[id].attachments[0].id), tid, { timeout: 10000 });
    const hB = await B.ev(async id => { const b = await W7D.files.getFile(S.tasks[id].attachments[0].id); return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, "0")).join(""); }, tid);
    const hA = await A.ev(async id => { const b = await W7D.files.getFile(S.tasks[id].attachments[0].id); return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, "0")).join(""); }, tid);
    ok(hA === hB, "opening the task on the second device downloads identical bytes");
    ok(await B.ev(id => /synced through Dropbox/.test(document.getElementById("drawer").innerText) && attSrc(S.tasks[id].attachments[0]).startsWith("blob:"), tid), "the drawer says so and the attachment opens from the downloaded copy");
    // sealed with sync encryption on; a file over the single-request limit goes up in an upload session
    const t2 = await A.ev(async () => {
      await SyncEnc.enable("dropbox smoke passphrase", { remember: true }); W13CM.dbx.single = 2 * 1048576; W13CM.dbx.chunk = 1048576;
      const t = createTask({ title: "Sealed", status: "next" }); const b = new Uint8Array(5.2 * 1048576).fill(42);
      await localAttach(S.tasks[t.id], [new File([b], "notes.bin", { type: "application/octet-stream" })]); return t.id;
    });
    await A.ev(() => syncNow("dropbox")); await A.wait(200);
    const att2 = await A.ev(id => S.tasks[id].attachments[0], t2);
    const r2 = dbx.files.get(("/Trellis Sync/attachments/" + att2.id).toLowerCase());
    ok(r2 && r2.b.slice(0, 4).toString() === "TRB1" && att2.blobEnc && att2.blobEnc.v === 1, "with sync encryption on the uploaded bytes start with TRB1");
    ok(dbx.finished >= 1, "over the single-request limit: an upload session");
    // purge: a file no record names any more goes once it is a day old
    dbx.files.set("/trellis sync/attachments/oldgone1", { path: "/Trellis Sync/attachments/oldgone1", b: Buffer.from("x"), id: "id:old", at: "2026-11-01T00:00:00Z" });
    dbx.files.set("/trellis sync/attachments/newgone1", { path: "/Trellis Sync/attachments/newgone1", b: Buffer.from("x"), id: "id:new", at: new Date().toISOString() });
    await A.ev(() => syncNow("dropbox")); await A.wait(200);
    ok(!dbx.files.has("/trellis sync/attachments/oldgone1") && dbx.files.has("/trellis sync/attachments/newgone1") && dbx.files.has(("/Trellis Sync/attachments/" + att.id).toLowerCase()), "an unreferenced file older than a day is deleted; a new one and used ones stay");
  }, { clock: false });

  await T("W13C-08", async ({ ok, open }) => {
    const p = await open([dbxSrv.base]);
    dbx.files.clear(); dbx.refreshOk = true; const r0 = dbx.refreshes; // a fresh Dropbox account (W13C-07 left encrypted files)
    await useDbx(p, dbxAcct({ accessToken: "stale-token" }));
    let r = await p.ev(() => syncNow("dropbox").then(() => "ok", e => e.message || e.code));
    ok(r === "ok" && dbx.refreshes === r0 + 1, "401, then a refresh that works: the sync is fine (" + r + ", " + (dbx.refreshes - r0) + " refresh)");
    dbx.refreshOk = false;
    await useDbx(p, dbxAcct({ accessToken: "stale-token" }));
    await p.go("settings/sync"); await p.ev(() => pxRunSync(true)); await p.wait(300);
    const msg = await p.ev(() => PX.syncMsg);
    ok(/sign-in expired or was revoked; reconnect/.test(msg), "401, then a refused refresh: the reconnect message (" + msg + ")");
    // first sign-in: the PKCE redirect comes back, the first sync runs, Dropbox becomes the provider with automatic sync
    dbx.refreshOk = true;
    const q = await p.ev(base => { TrellisStorage.meta.set("gxDropbox", { clientId: "appkey", tokenUrl: base + "/oauth2/token", apiBase: base, contentBase: base }); TrellisStorage.meta.patch("sync", { provider: "webdav" }); TrellisStorage.meta.set("gxPkce", { k: "gxDropbox", provider: "dropbox", verifier: "v", state: "st1", clientId: "appkey", tenant: "", redirectUri: location.href }); return location.href; }, dbxSrv.base);
    await p.route("https://api.dropboxapi.com/oauth2/token", rt => rt.fulfill({ status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: JSON.stringify({ access_token: "at1", refresh_token: "rt9", expires_in: 14400 }) }));
    await p.ev(() => { history.replaceState(null, "", location.pathname + "?code=CODE&state=st1" + location.hash); return GXUI.finishSignIn(); });
    await p.waitForFunction(() => (TrellisStorage.meta.get("sync", {}) || {}).provider === "dropbox", null, { timeout: 8000 });
    ok(await p.ev(() => { const s = TrellisStorage.meta.get("sync", {}); return s.provider === "dropbox" && s.auto === true && !!s.lastSyncAt; }), "after the first sign-in a successful first sync makes syncProvider === \"dropbox\" with automatic sync on");
    void q;
    // Disconnect: this device's tokens go, the Dropbox files stay
    const files0 = dbx.files.size; await p.go("settings/sync"); await p.wait(300);
    await p.click('[data-act="gx-signout"][data-v="gxDropbox"]'); await p.wait(200);
    ok(await p.ev(() => { const a = TrellisStorage.meta.get("gxDropbox", {}); return !a.accessToken && !a.refreshToken && a.clientId === "appkey"; }) && dbx.files.size === files0 && files0 > 0, "Sign out clears this device's tokens and leaves the Dropbox files alone");
  }, { clock: false });

  /* W13C-10 (owner decision 7, now end-to-end encryption by default, docs/SECURITY-MODEL.md section 5): Dropbox sync with sync
     encryption off: the first sync waits for a passphrase or a confirmed "without" (js/sync/e2e-setup.js) and writes nothing
     before; a hint in the Dropbox section opens the encryption setting while it stays off; nothing is turned on by itself */
  await T("W13C-10", async ({ ok, open }) => {
    const p = await open([dbxSrv.base]);
    dbx.files.clear(); dbx.refreshOk = true; dbx.tokens.add("at1");
    await useDbx(p, dbxAcct(), true);
    await p.go("settings/sync"); await p.wait(500);
    ok(await p.locator("[data-w13c-enc] [data-op=dbxEncOpen]").count() === 1 && /Sync encryption is off/.test(await p.locator("[data-w13c-enc]").innerText()), "the Dropbox section shows the hint with a button while encryption is off");
    const r = await p.ev(() => syncNow("dropbox").then(() => "ok", e => e.code));
    await p.waitForSelector('#modalWrap:not([hidden]) .e2e-dlg[data-e2e="setup"]', { timeout: 5000 });
    ok(r === "e2e_choice" && dbx.files.size === 0 && /Dropbox/.test(await p.locator("#modalWrap").innerText()), "the first sync waits for the passphrase step and writes nothing to Dropbox (" + r + ")");
    await p.click('#modalWrap [data-e2e-skip]'); await p.waitForSelector('#modalWrap [data-e2e-view="skip"]');
    ok(/Dropbox can read and change/.test(await p.locator("#modalWrap [data-e2e-consequence]").innerText()), "going without needs a confirmation that says what it means");
    await p.click('#modalWrap [data-e2e-skip-go]');
    await p.waitForFunction(() => !PX.syncBusy && !!(TrellisStorage.meta.get("sync", {}) || {}).lastSyncAt, null, { timeout: 8000 });
    ok(dbx.files.size > 0 && await p.ev(() => !SyncEnc.state().on), "confirmed: the sync runs; nothing was turned on by itself");
    await p.ev(() => syncNow("dropbox")); await p.wait(400);
    ok(await p.ev(() => document.getElementById("modalWrap").hidden), "the next sync does not ask again (recorded on this device)");
    await p.go("inbox"); await p.go("settings/sync"); await p.wait(400);
    await p.click("[data-w13c-enc] [data-op=dbxEncOpen]"); await p.wait(700);
    ok(await p.ev(() => location.hash === "#settings/sync" && !!document.activeElement && !!document.activeElement.closest("#pxEnc")), "the hint's button opens Settings → Sync at the encryption setting (the passphrase field has focus)");
    await p.ev(() => SyncEnc.enable("dropbox hint passphrase", { remember: true, derive: false }));
    await p.go("inbox"); await p.go("settings/sync"); await p.wait(400);
    ok(await p.locator("[data-w13c-enc]").count() === 0, "with sync encryption on the hint is gone");
  }, { clock: false });

  /* W13C-09 29: offline transcription with a fake engine behind the real interface */
  const ENGINE = Buffer.from(`onmessage = e => { const d = e.data || {}; if (d.type === "init") postMessage(d.model && d.model.byteLength === 4096 ? { type: "ready" } : { type: "error", message: "bad model" }); else if (d.type === "run") postMessage({ type: "text", id: d.id, text: d.pcm && d.pcm.length ? "buy milk tomorrow" : "" }); };`);
  const MODEL = Buffer.alloc(4096, 3);
  const man = (bad) => JSON.stringify({ runtime: { url: "runtime.js", sha256: sha(ENGINE) }, models: { tiny: { url: "tiny.bin", sha256: bad ? sha(Buffer.from("other")) : sha(MODEL), bytes: MODEL.length } } });
  const modelSrv = await serve(req => {
    const u = req.url.replace(/^\/(good|bad)/, ""); const bad = req.url.startsWith("/bad");
    if (u === "/manifest.json") return { headers: { "content-type": "application/json" }, body: man(bad) };
    if (u === "/runtime.js") return { headers: { "content-type": "text/javascript" }, body: ENGINE };
    if (u === "/tiny.bin") return { headers: { "content-type": "application/octet-stream" }, body: MODEL };
    return { status: 404 };
  });
  await T("W13C-09", async ({ ok, open, ctx }) => {
    if (isChromium) await ctx.grantPermissions(["microphone"]);
    const p = await open([modelSrv.base]);
    await p.go("settings/ai"); await p.wait(300);
    const m0 = p.reqs.length; await p.selectOption('select[data-op="sttProv"]', "local"); await p.wait(600);
    const sec = () => p.ev(() => document.querySelector('[data-sec="w10a-voice"]').innerText);
    ok(/tiny/.test(await sec()) && /base/.test(await sec()) && /Download/.test(await sec()), "choosing “On this device (offline)” shows the models with their sizes and a Download button");
    ok(!modelSrv.hits.length && p.reqs.slice(m0).every(u => /^(js|lib|b)\/[\w./-]+\.js$/.test(appPath(u) || "")), "before Download nothing is requested (only the app's own scripts load: " + p.reqs.slice(m0).map(u => u.split("/").pop()).join(", ") + ")");
    await p.fill('input[data-op="sttSrc"]', modelSrv.base + "/bad"); await p.locator('input[data-op="sttSrc"]').dispatchEvent("change");
    await p.click('button[data-op="sttDl"]'); await p.waitForFunction(() => /checksum/.test(document.querySelector('[data-sec="w10a-voice"]').innerText), null, { timeout: 8000 });
    ok(await p.ev(async () => !lpGet("sttLocalReady") && !(await (await caches.open("trellis-stt-v1")).keys()).length), "a model whose hash doesn't match is refused and nothing is kept");
    await p.fill('input[data-op="sttSrc"]', modelSrv.base + "/good"); await p.locator('input[data-op="sttSrc"]').dispatchEvent("change");
    await p.click('button[data-op="sttDl"]'); await p.waitForFunction(() => lpGet("sttLocalReady") === "tiny", null, { timeout: 8000 });
    ok(await p.ev(async () => (await (await caches.open("trellis-stt-v1")).keys()).length === 3), "Download verifies and keeps the runtime, the model and its record in the Cache API store");
    if (isChromium) { // Ramble records from Chromium's fake microphone (launch flags)
      await p.go("inbox"); await p.wait(300);
      await p.click("#w13cMic"); await p.wait(300);
      await p.click('[data-act="w9a-rb-start"]'); await p.waitForTimeout(1500);
      const mark = p.reqs.length;
      await p.click('[data-act="w9a-rb-stop"]');
      await p.waitForSelector('[data-act="w9a-rb-add"]', { timeout: 15000 });
      ok(p.reqs.length === mark, "transcribing and finding the tasks made no request (" + p.reqs.slice(mark).join(", ") + ")");
      await p.click('[data-act="w9a-rb-add"]'); await p.wait(300);
      const t = await p.ev(() => Object.values(S.tasks).find(x => x.title === "buy milk"));
      ok(t && t.due === "2026-11-18", "the recording became the task “buy milk” due 2026-11-18");
    } else skipChromiumOnly("W13C-09", "fake microphone: Ramble transcribes offline into a task");
    await p.go("settings/ai"); await p.wait(300);
    await p.click('button[data-op="sttRm"]'); await p.wait(500);
    ok(await p.ev(async () => !lpGet("sttLocalReady") && !(await (await caches.open("trellis-stt-v1")).keys()).length), "Remove model deletes the cache entries");
  });

  await browser.close(); feedSrv.close(); dbxSrv.close(); modelSrv.close();
  console.log(`${n} checks, ${fails.length} failed`); if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
