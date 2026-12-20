/* The calendar page as a Lazy group (deferred-items wave, package d-calendar): js/calendar/calendar-page.js, lunar-festivals.js,
   holidays.js, week-numbers.js and subscriptions-ui.js load on first use (or when the browser is idle); state, items,
   mutations, subscription refresh and the Today / Upcoming event lines stay at start-up. Pages here start with requestIdleCallback held back, so nothing loads the
   group except what is under test. Ids DCAL-xx.
     DCAL-01 the group's files are not start-up scripts; the page, its decorations and Settings sections are registered lazily
     DCAL-02 cold start straight onto a calendar deep link (#calendar-week-<date>): the week grid draws without Lazy.loadAll,
             the route and day are kept
     DCAL-03 first open from the sidebar: the month grid, toolbar, week numbers and a holiday draw; drag-to-move still works
     DCAL-04 a subscribed calendar still shows after a reload (Today and the calendar page), with the page not loaded first
     DCAL-05 Upcoming's calendar-event lines and the planned-time block helpers work while the page is not loaded
     DCAL-06 Settings → Calendar: the subscriptions, holidays, week-number and External calendars sections keep their places before the page has
             loaded, and they draw and work (form, feed switch, week numbers, lunar dates, feed colour)
     DCAL-07 (f-split) the project-link picker loads the "calendar" group on first use through its Lazy.act stub
   Run: NODE_PATH=<repo>/node_modules node app/test/calendar-lazy.smoke.js   (ONLY=DCAL-02 runs one) */
"use strict";
const path = require("path");
const fs = require("fs");
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const URL = "file://" + path.join(__dirname, "..", "index.html");
const HOLD_IDLE = () => { window.requestIdleCallback = () => 0; }; // the group's idle load never fires
let n = 0, fails = 0; const failed = [];

/** Run test id with a fresh page (idle held back) unless ONLY names another; failures are counted, not thrown. */
async function T(b, id, fn) {
  if (process.env.ONLY && process.env.ONLY !== id) return;
  const ctx = await b.newContext({ locale: "en-US", timezoneId: "UTC" }); await ctx.addInitScript(HOLD_IDLE);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  const ok = (c, m) => { n++; if (c) console.log("  ok - " + id + ": " + m); else { fails++; failed.push(id); console.log("FAIL " + id + ": " + m); } };
  const ev = (f, a) => p.evaluate(f, a);
  const ready = () => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 60000 });
  const open = async hash => { await p.goto(URL + "#" + hash, { timeout: 60000 }); await ready(); };
  try { await fn({ p, ok, ev, ready, open }); ok(!errs.length, "no page errors " + errs.join("; ")); }
  catch (e) { ok(false, e.message); }
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  try {
    await T(b, "DCAL-01", async ({ ok, ev, open }) => {
      const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
      const files = ["calendar-page", "lunar-festivals", "holidays", "week-numbers", "subscriptions-ui", "external-calendars-ui"];
      ok(files.every(f => !html.includes(`src="js/calendar/${f}.js"`) && !html.includes(`href="js/calendar/${f}.js"`)), "no script or preload tag for the group's files");
      ok(["calendar.js", "subscriptions.js", "external-calendars.js", "subscription-visibility.js", "ics-fetch.js", "lunar.js"].every(f => html.includes(`src="js/calendar/${f}"`)), "state, subscriptions, feeds and lunar dates stay at start-up");
      await open("inbox");
      const g = await ev(() => { const x = Lazy.list().find(y => y.id === "calendar"); return x && { files: x.files, key: x.key || null, eager: x.eager, on: Lazy.on("calendar"), loaded: Lazy.loaded("calendar") }; });
      ok(g && g.files.length === 6 && g.files[0] === "js/calendar/calendar-page.js" && g.files[5] === "js/calendar/external-calendars-ui.js" && g.key === null && g.eager === "idle" && g.on, "Lazy group \"calendar\": six files, no switch, idle");
      ok(g && !g.loaded, "not loaded while the browser has not been idle and the page has not been drawn");
      ok(await ev(() => typeof calToolbar === "undefined" && typeof calMode === "function" && typeof calItems === "function" && typeof calScheduleTask === "function" && typeof W7U === "object" && typeof W7Lunar === "object"), "page code absent; state, items, mutations, W7U and W7Lunar present");
      ok(await ev(() => !GXUI._h.feedsHTML && typeof GXUI.filterEvents === "function" && typeof GXUI.calendarsShown === "function" && typeof GXUI.linkedNow === "function" && typeof ACT["gx-plink-pick"] === "function" && typeof ACT["gx-feed-color"] === "function"), "f-split: the External calendars Settings UI is not loaded yet; the event filter, toggle bar helpers and ACT stubs are");
    });

    await T(b, "DCAL-02", async ({ p, ok, ev, open }) => {
      await open("calendar-week-2026-11-17");
      await p.waitForSelector("#viewBody .tcal[data-mode=week] .tc-col", { timeout: 20000 });
      const r = await ev(() => ({ route: S.route, mode: S.ui.calMode, day: S.ui.calDay, cols: document.querySelectorAll("#viewBody .tc-col[data-cal-col]").length, title: document.querySelector("#viewBody .tc-title").textContent, hash: location.hash, all: Lazy.list().filter(g => g.done).map(g => g.id) }));
      ok(r.mode === "week" && r.day === "2026-11-17" && r.route === "calendar-week-2026-11-17", "the deep link's mode and day are kept: " + [r.route, r.mode, r.day].join(" "));
      ok(r.cols >= 2 && /Nov/.test(r.title), "the week grid drew: " + r.cols + " columns, " + r.title);
      ok(r.hash === "#calendar-week-2026-11-17", "the hash is kept: " + r.hash);
      ok(r.all.includes("calendar") && !r.all.includes("office"), "only what was needed loaded (not Lazy.loadAll): " + r.all.join(","));
      ok(await ev(() => !!document.querySelector("#viewBody .w7u-wknum")), "week numbers decorate the first draw");
      await ev(() => ACT["tc-nav"]({ dataset: { v: "1" } })); await p.waitForTimeout(300);
      ok(await ev(() => location.hash === "#calendar-week-2026-11-24"), "Next moves the hash on");
    });

    await T(b, "DCAL-03", async ({ p, ok, ev, open }) => {
      await open("inbox");
      const id = await ev(() => { S.settings.holidayCountry = "US"; S.settings.calHolidays = true; saveSettings(); S.ui.calMode = "month"; S.ui.calDay = "2026-12-10"; return createTask({ title: "Block probe", status: "next", start: "2026-12-10T09:00", estimate: 60 }).id; });
      ok(await ev(() => !Lazy.loaded("calendar")), "the page is not loaded before the first open");
      await p.click('#side [data-act="nav"][data-route="calendar"]');
      await p.waitForSelector("#viewBody .tcal .tc-month", { timeout: 20000 });
      const r = await ev(() => ({ cells: document.querySelectorAll("#viewBody .tc-cell[data-v]").length, title: document.querySelector("#viewBody .tc-title").textContent, modes: [...document.querySelectorAll('#viewBody [data-act="tc-mode"]')].map(x => x.dataset.v).join(","), hol: !!document.querySelector('#viewBody .tc-cell[data-v="2026-12-25"] .w6u-hol'), wk: document.querySelectorAll("#viewBody .tc-month .w7u-wknum").length, chip: !!document.querySelector('#viewBody .tc-cell[data-v="2026-12-10"] .tc-chip') }));
      ok(r.cells === 42 && /December/.test(r.title), "the month grid drew: " + r.cells + " cells, " + r.title);
      ok(/month,week,day,schedule/.test(r.modes), "the toolbar's modes: " + r.modes);
      ok(r.hol, "Christmas Day is named on the 25th");
      ok(r.wk >= 5, "week numbers on each row: " + r.wk);
      ok(r.chip, "the task shows on its day");
      await ev(() => { S.ui.calMode = "day"; render(); }); await p.waitForSelector(`#viewBody [data-cal-block="${id}"]`, { timeout: 10000 });
      const box = await p.locator(`#viewBody [data-cal-block="${id}"]`).boundingBox();
      await p.mouse.move(box.x + 20, box.y + 8); await p.mouse.down(); await p.mouse.move(box.x + 20, box.y + 40, { steps: 4 }); await p.mouse.move(box.x + 20, box.y + 8 + 48, { steps: 4 }); await p.mouse.up();
      await p.waitForTimeout(300);
      ok(await ev(i => S.tasks[i].start, id) === "2026-12-10T10:00", "dragging the block an hour down moves it to 10:00 (the grid's pointer binding): " + await ev(i => S.tasks[i].start, id));
    });

    await T(b, "DCAL-04", async ({ p, ok, ev, open }) => {
      await open("today");
      const d = await ev(() => today().replace(/-/g, ""));
      const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:dcal1\r\nDTSTART:${d}T150000\r\nDTEND:${d}T160000\r\nSUMMARY:Standup meeting\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
      await ev(i => VX.addFeedText("Work", i), ics);
      await p.waitForFunction(() => /Standup/.test(document.getElementById("viewBody").innerText), null, { timeout: 10000 });
      await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 60000 });
      const vis = await p.waitForFunction(() => { if (S.route !== "today") go("today"); return /Standup/.test(document.getElementById("viewBody").innerText); }, null, { timeout: 10000 }).then(() => true, () => false);
      ok(vis, "after a reload the subscribed event shows in Today");
      ok(await ev(() => !Lazy.loaded("calendar")), "… without the calendar page loaded");
      ok(await ev(() => listCalEvents(today(), today()).some(e => /Standup/.test(e.title))), "listCalEvents still has it");
      await ev(() => { S.ui.calMode = "day"; S.ui.calDay = today(); go("calendar"); });
      const onPage = await p.waitForFunction(() => document.querySelector("#viewBody .tcal") && /Standup/.test(document.getElementById("viewBody").innerText), null, { timeout: 20000 }).then(() => true, () => false);
      ok(onPage, "the calendar page shows it on its first open after the reload");
    });

    await T(b, "DCAL-05", async ({ p, ok, ev, open }) => {
      await open("inbox");
      const d = await ev(() => addDays(today(), 1).replace(/-/g, ""));
      await ev(i => VX.addFeedText("Home", i), `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:dcal2\r\nDTSTART:${d}T090000\r\nDTEND:${d}T100000\r\nSUMMARY:Dentist visit\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`);
      await ev(() => go("upcoming"));
      const vis = await p.waitForFunction(() => /Dentist visit/.test(document.getElementById("viewBody").innerText), null, { timeout: 10000 }).then(() => true, () => false);
      ok(vis, "Upcoming shows the calendar event line for tomorrow");
      ok(await ev(() => typeof calEventsDayHTML === "function" && /Dentist/.test(calEventsDayHTML(addDays(today(), 1)))), "calEventsDayHTML draws it");
      const r = await ev(() => {
        const D = addDays(today(), 2); const t = createTask({ title: "Planned block", status: "next", planned: D + "T10:00", estimate: 90 });
        const items = calItems(D, D).filter(i => i.id === t.id).map(i => i.kind + "@" + i.min + "+" + i.dur);
        calMoveBlock(t.id, D, 14 * 60);
        return { block: calPlannedBlock(S.tasks[t.id]), items, planned: S.tasks[t.id].planned, start: S.tasks[t.id].start || "" };
      });
      ok(r.block && r.items.join() === "block@600+90", "a timed planned date with an estimate is a block: " + r.items.join());
      ok(/T14:00$/.test(r.planned) && !r.start, "calMoveBlock moves its planned time: " + r.planned);
      ok(await ev(() => !Lazy.loaded("calendar")), "the calendar page is still not loaded");
    });

    await T(b, "DCAL-06", async ({ p, ok, ev, open }) => {
      await open("inbox");
      const ids = await ev(() => SETTINGS_SECTIONS.filter(x => SETTINGS_CATEGORY_OF[x.id] === "calendar").map(x => x.id));
      ok(ids.slice(-2).join() === "w6u-cal,w7u-wk", "the two sections are last in Settings → Calendar: " + ids.join(","));
      ok(ids.indexOf("vx-ics") >= 0 && ids.indexOf("vx-ics") < ids.indexOf("ox-hol"), "the subscriptions section keeps its place (before Holidays and workdays)");
      await ev(() => { S.settings.vxIcs = [{ id: "f1", name: "Team", url: "" }]; S.settings.w9dCalHide = {}; go("settings/calendar"); });
      await p.waitForSelector('select[data-act-change="w7u-wk"]', { timeout: 20000 });
      ok(await ev(() => /Week numbers/.test(document.body.innerText) && /Holidays and lunar dates/.test(document.body.innerText)), "their titles show");
      ok(await ev(() => !!document.querySelector('form[data-form="vx-ics-add"] input[name="url"]') && !!document.querySelector('input[data-act-change="vx-ics-file"]')), "the subscriptions form and Import .ics file show");
      ok(await ev(() => !!document.querySelector('.vx-feed[data-w9d-feed="f1"] input[data-act-change="w9d-cal-show"]')), "the feed row carries its Show in Today and Upcoming switch (the settings:vx-ics.html layer)");
      await p.fill('form[data-form="vx-ics-add"] input[name="url"]', "ftp://nope"); await p.click('form[data-form="vx-ics-add"] button[type="submit"]'); await p.waitForTimeout(200);
      ok(await ev(() => (S.settings.vxIcs || []).length === 1), "a bad address is refused (the form's action is there)");
      await p.selectOption('select[data-act-change="w7u-wk"]', "off"); await p.waitForTimeout(200);
      ok(await ev(() => S.settings.calWeekNumbers === "off"), "choosing Off saves calWeekNumbers");
      await p.click('input[data-act-change="w6u-set"][data-k="calLunar"]'); await p.waitForTimeout(200);
      ok(await ev(() => S.settings.calLunar === true), "the lunar switch saves calLunar");
      ok(ids.indexOf("gx-feeds") >= 0 && ids.indexOf("gx-feeds") === ids.indexOf("gx-cal") + 1, "f-split: External calendars keeps its place (right after Two-way calendar sync): " + ids.join(","));
      ok(await ev(() => !!document.querySelector('.gx-feed[data-gx-feed="f1"] input[data-act-change="gx-feed-color"]')), "f-split: the External calendars section draws the feed (lazy, js/calendar/external-calendars-ui.js)");
      await p.locator('.gx-feed[data-gx-feed="f1"] input[data-act-change="gx-feed-color"]').evaluate(el => { el.value = "#22aa44"; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(200);
      ok(await ev(() => (S.settings.gxFeeds || {}).f1 && S.settings.gxFeeds.f1.color === "#22aa44"), "f-split: its colour picker saves gxFeeds");
    });

    /* DCAL-07 (f-split): before the group has loaded, the project's Link calendar event button (eager AFTER card) loads the
       picker through its Lazy.act stub and opens it. */
    await T(b, "DCAL-07", async ({ p, ok, ev, open }) => {
      await open("inbox");
      const pid = await ev(() => { const pr = createProject({ name: "Launch" }); go("project-" + pr.id); return pr.id; });
      await p.waitForSelector('#viewBody .gx-plink [data-act="gx-plink-pick"]', { timeout: 20000 });
      ok(await ev(() => !Lazy.loaded("calendar")), "the linked-event card draws before the group is loaded");
      await p.click('#viewBody [data-act="gx-plink-pick"]');
      await p.waitForSelector("#modalWrap .gx-pick", { timeout: 20000 });
      ok(await ev(() => Lazy.loaded("calendar") && /Link calendar event/.test(document.querySelector("#modalWrap .gx-pick").innerText)), "the picker loads the group and opens");
      ok(await ev(p => !S.projects[p].calLink, pid), "nothing is linked until an event is picked");
    });
  } catch (e) { fails++; console.log("FAIL " + e.message); }
  await b.close();
  console.log(`calendar-lazy.smoke.js: ${n} checks, ${fails} failed${failed.length ? " (" + [...new Set(failed)].join(", ") + ")" : ""}`);
  process.exit(fails ? 1 : 0);
})();
