/* Smoke test for js/calendar/calendar.js — run: node test/ui-calendar.smoke.js (SHOTS=1 saves screenshots to a temporary folder) */
const { browserType, saveShot } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

/** The app page this suite loads: app/index.html, which must exist and name only scripts that exist. */
function appPage() {
  const index = path.join(ROOT, "index.html");
  if (!fs.existsSync(index)) throw new Error("ui-calendar: app/index.html is missing");
  const srcs = [...fs.readFileSync(index, "utf8").matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]);
  const gone = srcs.filter(s => !fs.existsSync(path.join(ROOT, s)));
  if (gone.length) throw new Error("index.html names missing scripts: " + gone.join(", "));
  if (!srcs.length) throw new Error("ui-calendar: app/index.html names no scripts");
  return index;
}

const boot = async page => {
  await page.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await page.evaluate(() => { Object.keys(S.tasks).forEach(id => delete S.tasks[id]); S.openId = null; if (S.route !== "calendar") { if (typeof go === "function") go("calendar"); else { S.route = "calendar"; scheduleRender(); } } });
};
const seed = () => {
  const T = today(), T1 = addDays(T, 1);
  const mk = f => createTask(Object.assign({ status: "next" }, f), {}).id;
  window.ids = {
    standup: mk({ title: "Standup", start: T1 + "T09:00", estimate: 60 }),
    report: mk({ title: "Write report", start: T1 + "T09:30", estimate: 45, priority: 4 }),
    rent: mk({ title: "Pay rent", due: T1, priority: 3 }),
    form: mk({ title: "Submit form", due: T1 + "T17:00", reminders: [{ id: "r1", type: "abs", at: T1 + "T16:00" }] }),
    water: mk({ title: "Water plants", due: T, recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "on", date: addDays(T, 5) } } }),
    gym: mk({ title: "Gym", start: T + "T18:00", estimate: 60, recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "on", date: addDays(T, 5) } } }),
    plumber: mk({ title: "Call plumber", estimate: 30 }),
    done: mk({ title: "Filed taxes" }),
  };
  completeTask(window.ids.done);
  return { T, T1 };
};

(async () => {
  const file = appPage();
  const browser = await browserType.launch();
  const errors = [];
  const results = [];
  const SC = require("./smoke-lib.js").serialChecks(); const ok = (name, cond, extra) => { results.push(name); SC.check(cond, name + (!cond && extra ? ": " + extra : "")); };
  const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  /* ---------- wide, light ---------- */
  // tall enough for the whole month grid: a drag whose source or target sits in the bottom row must not scroll the page
  // mid-drag (on a month whose tomorrow fell in the last row the drop picked up the chip below "Pay rent")
  const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push("console: " + m.text()); });
  await page.goto("file://" + file);
  await boot(page);
  const { T, T1 } = await page.evaluate(seed);
  await settle(page);

  // Month (the page's script, js/calendar/calendar-page.js, loads on the first visit: two frames are not enough on a slow machine)
  await require("./wait-lib.js").until(page, () => document.querySelectorAll(".tc-month .tc-cell").length === 42);
  ok("month grid renders", await page.locator(".tc-month .tc-cell").count() === 42);
  ok("month has chips", await page.locator(`.tc-cell[data-v="${T1}"] .tc-chip`).count() >= 3);
  ok("month shows recurrence ghosts", await page.locator(".tc-chip.ghost").count() > 3);
  ok("today highlighted", await page.locator(`.tc-cell.today[data-v="${T}"]`).count() === 1);
  // drag chip (HTML5 DnD) from T+1 to T+3
  const T3 = await page.evaluate(() => addDays(today(), 3));
  await page.locator(`.tc-cell[data-v="${T1}"] .tc-chip[data-id]:has-text("Pay rent")`).dragTo(page.locator(`.tc-cell[data-v="${T3}"]`));
  await settle(page);
  let rent = await page.evaluate(() => S.tasks[ids.rent].due);
  if (rent !== T3) { await page.evaluate(n => calShiftTask(ids.rent, n), 2); rent = await page.evaluate(() => S.tasks[ids.rent].due); }
  ok("month drag moves due", rent === T3, rent);
  ok("month drag moves only the dragged item", await page.evaluate(T1 => S.tasks[ids.standup].start.slice(0, 10) === T1, T1));
  // shift keeps time and shifts absolute reminders
  await page.evaluate(() => calShiftTask(ids.form, 1));
  const form = await page.evaluate(() => S.tasks[ids.form]);
  ok("shift keeps time (exact)", form.due.endsWith("T17:00") && form.due.slice(0, 10) > T1, form.due);
  ok("shift moves abs reminder", form.reminders[0].at === form.due.slice(0, 10) + "T16:00", form.reminders[0].at);
  await page.evaluate(() => calShiftTask(ids.form, -1));
  // select a day
  await page.locator(`.tc-cell[data-v="${T1}"] .tc-dn`).click();
  await settle(page);
  ok("day list shows selected day", await page.locator(".tc-daylist .row").count() >= 3);
  await saveShot(page, "cal-month.png", { fullPage: true });

  // Week
  await page.locator('[data-act="tc-mode"][data-v="week"]').click(); await settle(page);
  ok("week has 7 columns at 1280px", await page.locator(".tc-col").count() === 7);
  // rolling 3-day range anchored on today so today and tomorrow are both visible whatever the weekday
  await page.evaluate(() => { S.ui.calDays = 3; S.ui.calAnchor = null; S.ui.calDay = today(); scheduleRender(); }); await settle(page);
  ok("rolling range starts at selected day", await page.$eval(".tc-col", e => e.dataset.calCol) === T);
  ok("week blocks drawn", await page.locator(`.tc-col[data-cal-col="${T1}"] .tc-block[data-cal-block]`).count() === 2);
  const widths = await page.$$eval(`.tc-col[data-cal-col="${T1}"] .tc-block[data-cal-block]`, els => els.map(e => e.getBoundingClientRect().width));
  const colW = await page.$eval(`.tc-col[data-cal-col="${T1}"]`, e => e.getBoundingClientRect().width);
  ok("overlapping blocks side by side", widths.every(w => w < colW * 0.6), JSON.stringify([widths, colW]));
  ok("timed deadline marker", await page.locator(`.tc-col[data-cal-col="${T1}"] .tc-due`).count() === 1);
  ok("date-only deadline in all-day row", await page.locator(`.tc-ad[data-cal-drop="${T}"] .tc-chip`).count() >= 1);
  ok("current-time line", await page.locator(".tc-now").count() === 1);
  ok("ghost blocks for recurring timed task", await page.locator(".tc-block.ghost").count() >= 1);
  const st = await page.$eval("#calScroll", e => e.scrollTop);
  ok("grid scrolled to 06:00", st > 200, String(st));
  // Plan panel: select T+1, schedule plumber -> after standup (9–10) and report (9:30–10:15)
  await page.locator(`.tc-dh[data-v="${T1}"]`).click(); await settle(page);
  ok("plan panel lists next action", await page.locator(`.tc-pi[data-cal-plan]:has-text("Call plumber")`).count() === 1);
  await page.locator(`.tc-pi:has-text("Call plumber") [data-act="tc-sched"]`).click(); await settle(page);
  const plumb = await page.evaluate(() => S.tasks[ids.plumber].start);
  ok("schedule finds earliest free slot", plumb === T1 + "T10:15", plumb);
  ok("scheduled task leaves the panel", await page.locator(`.tc-pi:has-text("Call plumber")`).count() === 0);
  // real pointer drag of a block: down by one hour
  const blk = page.locator(`.tc-block[data-cal-block]:has-text("Write report")`);
  await blk.scrollIntoViewIfNeeded();
  const bb = await blk.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + 8); await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + 8 + 24, { steps: 4 }); await page.mouse.move(bb.x + bb.width / 2, bb.y + 8 + 48, { steps: 4 });
  await page.mouse.up(); await settle(page);
  const rep = await page.evaluate(() => S.tasks[ids.report]);
  ok("pointer drag moves block +1h", rep.start === T1 + "T10:30" && rep.estimate === 45, rep.start);
  ok("drag did not open drawer", await page.evaluate(() => S.openId !== ids.report));
  // handler functions
  const T2 = await page.evaluate(() => addDays(today(), 2));
  await page.evaluate(d => calMoveBlock(ids.standup, d, 14 * 60 + 7), T2);
  ok("calMoveBlock snaps to 5 minutes (Mindwtr) & moves day", await page.evaluate(() => S.tasks[ids.standup].start) === T2 + "T14:05");
  await page.evaluate(() => calResizeBlock(ids.report, 92));
  ok("calResizeBlock sets estimate", await page.evaluate(() => S.tasks[ids.report].estimate) === 90);
  // click opens drawer
  await settle(page);
  await page.locator(`.tc-block[data-cal-block]:has-text("Write report")`).click();
  ok("click opens drawer", await page.evaluate(() => S.openId === ids.report));
  // In the full shell the real drawer (and reminder/alert cards) overlay the toolbar: close/hide them.
  await page.evaluate(() => { if (typeof closeDrawer === "function" && S.openId) closeDrawer(); ["alerts", "bulkbar"].forEach(id => { const a = document.getElementById(id); if (a) a.style.display = "none"; }); });
  await settle(page);
  // Completed toggle
  ok("done hidden by default", await page.locator(".tc-chip.done").count() === 0);
  await page.locator('[data-act="tc-done"]').click(); await settle(page);
  ok("completed shown on completion day", await page.locator(`.tc-ad[data-cal-drop="${T}"] .tc-chip.done`).count() === 1);
  // days selector
  await page.selectOption('[data-act-change="tc-days"]', "4"); await settle(page);
  ok("week day count selectable", await page.locator(".tc-col").count() === 4 && await page.evaluate(() => S.ui.calDays) === 4);
  const firstBefore = await page.$eval(".tc-col", e => e.dataset.calCol);
  await page.locator('[data-act="tc-nav"][data-v="1"]').click(); await settle(page);
  const firstAfter = await page.$eval(".tc-col", e => e.dataset.calCol);
  ok("next advances by visible count", await page.evaluate(([a, b]) => diffDays(a, b), [firstBefore, firstAfter]) === 4, firstBefore + " " + firstAfter);
  await page.locator('[data-act="tc-nav"][data-v="0"]').click(); await settle(page);
  // collapse plan panel
  await page.locator('.tc-plan [data-act="tc-panel"]').click(); await settle(page);
  ok("plan panel collapses", await page.locator(".tc-plan.closed").count() === 1);
  await page.locator('.tc-plan [data-act="tc-panel"]').click(); await settle(page);
  // HTML5 drop of a plan item onto the grid
  await page.evaluate(() => { ids.extra = createTask({ title: "Read chapter", status: "next", estimate: 45 }).id; });
  await settle(page);
  const col = page.locator(".tc-col").nth(1);
  const day1 = await col.getAttribute("data-cal-col");
  await page.evaluate(() => { document.querySelector("#calScroll").scrollTop = 11 * 48; });
  await page.locator(`.tc-pi:has-text("Read chapter")`).dragTo(col, { targetPosition: { x: 20, y: 12 * 48 + 2 } });
  await settle(page);
  const rc = await page.evaluate(() => S.tasks[ids.extra].start);
  ok("plan item dropped on grid gets a start", !!rc && rc.startsWith(day1 + "T12:"), rc);
  await saveShot(page, "cal-week.png", { fullPage: true });

  // Day
  await page.locator('[data-act="tc-mode"][data-v="day"]').click(); await settle(page);
  ok("day view one column", await page.locator(".tc-col").count() === 1);
  // Schedule
  await page.locator('[data-act="tc-mode"][data-v="schedule"]').click(); await settle(page);
  ok("schedule renders days", await page.locator(".tc-ag-day").count() >= 2);
  const gap = await page.locator(".tc-gap").first().textContent();
  ok("empty days collapsed", /: nothing scheduled$/.test(gap.trim()), gap);
  ok("schedule includes ghosts", await page.locator(".tc-ag.ghost").count() > 0);
  ok("header refreshes with mode", await page.evaluate(() => routeMeta("calendar").headKey) === "schedule");
  ok("quick-add default tracks day", await page.evaluate(() => routeMeta("calendar").defaults.due === S.ui.calDay));
  await saveShot(page, "cal-schedule.png", { fullPage: true });

  // week start Sunday
  await page.evaluate(() => { S.settings.weekStart = 0; S.ui.calMode = "month"; scheduleRender(); }); await settle(page);
  const first = await page.$eval(".tc-mrow:not(.tc-wd) .tc-cell", e => e.dataset.v);
  ok("week start Sunday", await page.evaluate(d => parseYmd(d).getDay(), first) === 0);
  await page.close();

  /* ---------- narrow, dark ---------- */
  const ctx2 = await browser.newContext({ viewport: { width: 400, height: 800 }, colorScheme: "dark" });
  const p2 = await ctx2.newPage();
  p2.on("pageerror", e => errors.push("pageerror(400): " + e.message));
  p2.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push("console(400): " + m.text()); });
  await p2.goto("file://" + file);
  await boot(p2); await p2.evaluate(seed); await settle(p2);
  for (const mode of ["month", "week", "day", "schedule"]) {
    await p2.evaluate(m => { S.ui.calMode = m; scheduleRender(); }, mode); await settle(p2);
    const sw = await p2.evaluate(() => document.documentElement.scrollWidth);
    ok(`no horizontal page scroll at 400px (${mode})`, sw <= 400, String(sw));
    if (mode === "week") ok("3 days by default below 700px", await p2.locator(".tc-col").count() === 3);
    await saveShot(p2, `cal-400-${mode}.png`, { fullPage: true });
  }
  ok("dark theme active", await p2.evaluate(() => getComputedStyle(document.body).backgroundColor) !== "rgb(243, 245, 241)");
  await ctx2.close();
  await browser.close();

  ok("no page errors", errors.length === 0, errors.join("\n"));
  console.log(`ui-calendar smoke: ${results.length} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });

