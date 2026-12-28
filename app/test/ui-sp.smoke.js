/* Smoke test for js/tasks/time-tracking.js (+ focus timer in js/views/views.js, capacity flow in js/calendar/calendar.js).
   Run: node test/ui-sp.smoke.js (SHOTS=1 saves screenshots to a temporary folder) */
const { browserType: chromium, until, saveShot } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const FILE = "file://" + path.resolve(__dirname, "../index.html");
let n = 0;
const SC = require("./smoke-lib.js").serialChecks(); const ok = (name, cond, info) => { n++; SC.check(cond, name + (!cond && info !== undefined ? ": " + JSON.stringify(info) : "")); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR_|Navigated away from page/.test(m.text())) errors.push("console: " + m.text()); });
  // Fixed clock: Wednesday 18 Nov 2026 10:00 local
  await page.clock.install({ time: new Date(2026, 10, 18, 10, 0) });
  await page.goto(FILE);
  await page.clock.runFor(1500);
  await page.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (fn, a) => page.evaluate(fn, a);
  const tick = async ms => { await page.clock.runFor(ms); };
  await ev(() => { ["alerts", "bulkbar"].forEach(() => {}); S.settings.quickAddMode = "superprod"; });

  /* seed */
  const ids = await ev(() => {
    const T = today(); const mk = f => createTask(Object.assign({ status: "next" }, f)).id;
    const p = createProject({ name: "Website" });
    const o = {
      a: mk({ title: "Write copy", myDay: T, estimate: 2, projectId: p.id, tags: ["docs"] }),
      b: mk({ title: "Review PR", myDay: T, estimate: 30 }),
      parent: mk({ title: "Launch", myDay: T }),
      c1: mk({ title: "Sub one" }), c2: mk({ title: "Sub two" }),
      old: mk({ title: "Overdue thing", due: addDays(T, -3) }),
      tom: mk({ title: "Tomorrow thing", due: addDays(T, 1) }),
      later: mk({ title: "Call at 3", myDay: T, due: T + "T15:00" }),
      soon: mk({ title: "Standup", start: T + "T10:08", estimate: 15 }),
      rep: mk({ title: "Water plants", due: addDays(T, -4), recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 } }),
      pid: p.id,
    };
    relateTasks(o.parent, o.c1, "subtask"); relateTasks(o.parent, o.c2, "subtask");
    return o;
  });

  /* 1. time tracker */
  await ev(() => { POMO.kind = "flowtime"; go("myday"); }); await tick(300); // stopwatch mode: in Pomodoro mode the row play starts a focus session (mindwtr-gaps.smoke.js)
  ok("strip shown on My Day", await page.locator("#spStrip").count() === 1);
  ok("row play buttons", await page.locator('#viewBody [data-act="sp-play"]').count() >= 3);
  await page.locator(`#viewBody .row[data-id="${ids.b}"] [data-act="sp-play"]`).click();
  ok("tracking started via row button", await ev(id => S.tracking && S.tracking.taskId === id, ids.b));
  await tick(65000);
  const tsdB = await ev(id => Object.values(S.tasks[id].tsd || {})[0], ids.b);
  ok("ticks add seconds to tsd", tsdB >= 60 && tsdB <= 70, tsdB);
  ok("timeSpent minutes derived", await ev(id => S.tasks[id].timeSpent, ids.b) === 1);
  ok("tab title shows task + time", /▶ 0:01 Review PR/.test(await page.title()), await page.title());
  ok("strip shows current task", (await page.locator("#spStrip").innerText()).includes("Review PR"));
  ok("settings persisted tracking", await ev(() => !!S.settings.tracking && S.settings.tracking.last > 0));
  ok("work day stamped", await ev(() => !!S.settings.workDays[spDay()].s));
  // parent starts first undone subtask
  await ev(id => spStart(id, { silent: true }), ids.parent);
  ok("starting a parent starts its first subtask", await ev(id => S.tracking.taskId === id, ids.c1));
  await tick(30000);
  ok("parent roll-up = sum of subtasks", await ev(o => spTotalSec(S.tasks[o.parent]) === spTotalSec(S.tasks[o.c1]) && spTotalSec(S.tasks[o.parent]) >= 29, ids));
  // Y key toggles tracking for the open task
  await ev(id => { openDrawer(id); }, ids.a); await tick(200);
  ok("drawer time section", await page.locator("#drawer .sp-dr").count() === 1);
  await page.locator("#drawer .d-top").click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Y");
  ok("Y starts tracking the open task", await ev(id => S.tracking && S.tracking.taskId === id, ids.a));
  await tick(125000);
  ok("estimate exceeded flag once", await ev(id => S.tasks[id].estWarned === true, ids.a));
  // Duration dialog via T
  await page.keyboard.press("T"); await tick(200);
  ok("duration dialog opens with T", await page.locator("#spEst").count() === 1);
  await page.fill("#spEst", "1h 30m"); await page.fill("#spToday", "45m");
  await page.click('[data-act="sp-dur-save"]'); await tick(200);
  ok("duration saved", await ev(id => S.tasks[id].estimate === 90 && Math.round((S.tasks[id].tsd[spDay()] || 0) / 60) === 45, ids.a));
  await ev(id => spDurDialog(id), ids.a); await tick(100);
  await page.fill("#spAddDay", "2026-11-16"); await page.fill("#spAddDur", "1:15"); await page.click('[data-act="sp-dur-add"]'); await tick(100);
  ok("add time for another day", await ev(id => S.tasks[id].tsd["2026-11-16"] === 4500, ids.a));
  ok("per-day entry listed", await page.locator('[data-act="sp-dur-del"]').count() === 1);
  await ev(() => closeModal());
  // completing the tracked task stops tracking
  await ev(id => completeTask(id), ids.a); await tick(200);
  ok("completing the tracked task stops tracking", await ev(() => !S.tracking));
  // starting a done task reopens it; auto adds to My Day
  await ev(id => spStart(id, { silent: true }), ids.a);
  ok("starting a done task reopens it", await ev(id => S.tasks[id].status === "next", ids.a));
  await ev(id => spStart(id, { silent: true }), ids.tom);
  ok("starting adds to My Day", await ev(id => S.tasks[id].myDay === today(), ids.tom));
  await ev(() => { S.settings.autoStartNext = true; }); await ev(id => completeTask(id), ids.tom);
  ok("auto-start next My Day task", await ev(() => !!S.tracking));
  await ev(() => { S.settings.autoStartNext = false; spStop({ silent: true }); });
  // reload resume: tracking persisted in settings survives reload
  await ev(id => spStart(id, { silent: true }), ids.b); await tick(11000);
  const before = await ev(id => S.tasks[id].tsd[spDay()], ids.b);
  await page.reload(); await page.clock.runFor(1500); await page.waitForFunction(() => S.ready);
  await tick(5000);
  ok("tracking survives reload and resumes", await ev(([id, b]) => S.tracking && S.tracking.taskId === id && S.tasks[id].tsd[spDay()] > b, [ids.b, before]));

  /* 2. break reminder + idle */
  await ev(() => { SPX.noBreak = 59 * 60 + 58; SPX.lastActivity = Date.now(); }); await tick(4000);
  ok("break banner after 60 min", await page.locator("#alerts .sp-break").count() === 1);
  ok("break banner text", /without a break/.test(await page.locator("#alerts .sp-break").innerText()));
  await ev(() => { document.getElementById("alerts").querySelector('[data-act="sp-brk"][data-v="did"]').click(); });
  ok("already did resets + credits break", await ev(() => SPX.noBreak < 5 && S.settings.workDays[spDay()].bt >= 300));
  // idle: no activity for 5+ minutes
  // Deterministic: the task must hold more tracked time today than the 12 idle minutes subtracted below. Otherwise the
  // subtraction empties the day (tsd entry deleted → undefined) and the check depended on how much time had leaked in
  // from the naturally ticking fake clock across the reload above.
  await ev(id => { const t = S.tasks[id]; t.tsd[spDay()] = (t.tsd[spDay()] || 0) + 30 * 60; }, ids.b);
  const secBefore = await ev(id => S.tasks[id].tsd[spDay()], ids.b);
  await ev(() => { SPX.lastActivity = Date.now() - 12 * 60000; }); await tick(1100);
  ok("idle detected", await ev(() => !!SPX.idle));
  await ev(() => document.dispatchEvent(new Event("pointerdown"))); await tick(200);
  ok("idle dialog shown", /You were away for/.test(await page.locator("#modalWrap").innerText()));
  await page.click('[data-act="sp-idle-choice"][data-v="break"]'); await page.click('[data-act="sp-idle-ok"]'); await tick(200);
  const secAfter = await ev(id => S.tasks[id].tsd[spDay()], ids.b);
  ok("idle as break subtracts time from task", typeof secAfter === "number" && secAfter < secBefore && secBefore - secAfter >= 12 * 60 - 5, [secBefore, secAfter]);
  ok("idle break added to day's breaks", await ev(() => S.settings.workDays[spDay()].b >= 2));

  /* 3. Finish day */
  await ev(() => go("daily")); await tick(300);
  ok("Finish day button in Daily Review", await page.locator('#viewHead [data-route="finish-day"]').count() === 1);
  await ev(() => go("finish-day")); await tick(300);
  ok("finish day page", (await page.locator("#viewBody").innerText()).includes("Time worked"));
  ok("review table", await page.locator("#viewBody .sp-table").count() >= 2);
  await page.fill('[data-act-change="sp-fd-brk"][data-v="bt"]', "0"); await page.locator('[data-act-change="sp-fd-brk"][data-v="bt"]').dispatchEvent("change"); await tick(200);
  ok("break time 0 → count 0", await ev(() => S.settings.workDays[spDay()].b === 0));
  await page.fill('[data-act-change="sp-fd-brk"][data-v="bt"]', "20"); await page.locator('[data-act-change="sp-fd-brk"][data-v="bt"]').dispatchEvent("change"); await tick(200);
  ok("break time > 0 → count ≥ 1", await ev(() => S.settings.workDays[spDay()].b === 1));
  await page.click('[data-act="sp-fd-tab"][data-v="evaluate"]'); await tick(200);
  await page.click('[data-act="sp-fd-met"][data-k="impact"][data-v="3"]'); await tick(100);
  // Commit the textarea before clicking: a change-triggered redraw during the click can replace its button.
  await page.fill("#spReflect", "Shipped the copy");
  await page.locator("#spReflect").blur(); await tick(200);
  ok("metrics stored", await until(page, () => S.settings.metrics[spDay()].impact === 3 && S.settings.metrics[spDay()].reflection === "Shipped the copy"));
  await page.click('[data-act="sp-fd-remind"]'); await tick(200);
  const reminded = await until(page, () => all().some(t => t.title === "Reflection: Shipped the copy" && t.due === addDays(today(), 1) + "T09:00" && t.reminders.length === 1));
  ok("remind me tomorrow task", reminded, reminded ? undefined : await ev(() => all().filter(t => t.title.startsWith("Reflection:")).map(t => ({ title: t.title, due: t.due, reminders: t.reminders }))));
  await page.click('[data-act="sp-fd-tab"][data-v="plan"]'); await tick(200);
  await page.fill('form[data-form="sp-fd-add"] input', "Prepare demo 30m"); await page.press('form[data-form="sp-fd-add"] input', "Enter"); await tick(200);
  ok("plan tomorrow quick add defaults to tomorrow", await ev(() => all().some(t => t.title === "Prepare demo" && t.due === addDays(today(), 1) && t.estimate === 30)));
  await page.click('[data-act="sp-fd-move"]'); await tick(200);
  ok("move unfinished to tomorrow", await ev(id => S.tasks[id].myDay === addDays(today(), 1), ids.later));
  await page.click('[data-act="sp-fd-week"]'); await tick(200);
  ok("finish week variant", (await page.locator("#viewHead h1").innerText()) === "Finish week" && await page.locator('[data-act="sp-fd-day"]').count() > 0);
  await page.click('[data-act="sp-fd-week"]'); await tick(100);
  await ev(id => { reopenTask(id); completeTask(id); }, ids.a);
  await page.click('[data-act="sp-fd-save"]'); await tick(300);
  ok("save and go home archives done + returns to Focus", await ev(id => S.tasks[id].status === "archived" && S.route === "focus", ids.a));
  ok("toast links to history", await page.locator('#toasts button:has-text("View in History")').count() === 1);

  /* 4. Worklog */
  await ev(() => go("worklog")); await tick(300);

  await ev(() => closeModal()); // e.g. ui-flows' next-action prompt after the project's last task completed
  ok("worklog tree", await page.locator("#viewBody .sp-wl").count() >= 3);
  ok("worklog per-project table", /time per project/i.test(await page.locator("#viewBody").innerText()));
  await page.locator('#viewBody [data-act="sp-wl-edit"]').first().click(); await tick(100);
  const inp = page.locator("#viewBody .sp-wl-e input");
  const entry = { id: await inp.getAttribute("data-id"), day: await inp.getAttribute("data-v") };
  await inp.fill("2h"); await inp.blur(); await tick(200);
  ok("inline edit sets day entry", await until(page, ({ id, day }) => S.tasks[id].tsd?.[day] === 7200 && S.ui.wlEdit === null, entry));
  // Worklog order is not a task identity; several archived tasks (or days for one task) can have Restore buttons.
  const restore = page.locator(`#viewBody [data-act="sp-wl-restore"][data-id="${ids.a}"]`);
  ok("restore archived button", await restore.count() >= 1);
  await restore.first().click(); await tick(200);
  const restored = await until(page, id => S.tasks[id].status === "inbox" && S.tasks[id].myDay === today(), ids.a);
  ok("restore → inbox + My Day", restored, restored ? undefined : await ev(id => ({ status: S.tasks[id].status, myDay: S.tasks[id].myDay, day: today(), editing: S.ui.wlEdit }), ids.a));
  await page.click('#viewHead [data-act="sp-export"]'); await tick(200);
  ok("export dialog", await page.locator("#spExOut").count() === 1);
  const csv = await page.inputValue("#spExOut");
  ok("CSV header default columns", csv.split("\n")[0] === '"Date";"Start";"End";"Time (clock)";"Titles"', csv.split("\n")[0]);
  await page.selectOption('[data-act-change="sp-ex"][data-k="groupBy"]', "TASK"); await tick(100);
  await page.selectOption('[data-act-change="sp-ex"][data-k="fmt"]', "text"); await tick(100);
  ok("text export grouped by task", (await page.inputValue("#spExOut")).includes("Review PR"));
  await ev(() => closeModal());
  await ev(() => go("sp-settings")); await tick(200);
  ok("settings route", await page.locator("#viewBody .sp-set section").count() === 6);
  await page.fill('[data-k="sp.idleMin"]', "0"); await page.locator('[data-k="sp.idleMin"]').dispatchEvent("change");
  ok("idle min clamps to 1", await ev(() => S.settings.sp.idleMin === 1));

  /* 5. Focus modes */
  await ev(() => { document.activeElement && document.activeElement.blur(); go("focus"); }); await tick(300);
  ok("timer panel off by default", await page.locator('[data-act="pomo-kind"]').count() === 0);
  await page.click('[data-act="focus-timer"]'); await tick(100);
  ok("focus panel modes", await page.locator('[data-act="pomo-kind"]').count() === 3);
  await ev(id => { S.ui.focusTask = id; spStop({ silent: true }); }, ids.b); await ev(() => renderBody());
  await page.click('[data-act="pomo-toggle"]'); await tick(500);
  ok("pomodoro start tracks linked task", await ev(id => S.tracking && S.tracking.taskId === id, ids.b));
  await tick(25 * 60000 + 1000);
  ok("pomodoro logs session and starts break", await ev(() => (S.settings.metrics[spDay()].focusSessions || []).length === 1 && POMO.mode === "brk"));
  ok("tracking paused during break", await ev(() => !S.tracking));
  await tick(5 * 60000 + 1000);
  ok("break ends and pauses", await ev(() => POMO.mode === "work" && !POMO.running));
  await page.click('[data-act="pomo-kind"][data-v="flowtime"]'); await tick(100);
  await page.click('[data-act="pomo-toggle"]'); await tick(10 * 60000);
  await page.click('[data-act="pomo-stop"]'); await tick(200);
  ok("flowtime logs open-ended session", await ev(() => { const f = S.settings.metrics[spDay()].focusSessions; return f.length === 2 && f[1].mode === "flowtime" && f[1].minutes === 10; }));
  await page.click('[data-act="pomo-kind"][data-v="countdown"]'); await tick(100);
  await page.fill('[data-act-change="pomo-cd-min"]', "7"); await page.locator('[data-act-change="pomo-cd-min"]').dispatchEvent("change"); await tick(100);
  ok("countdown remembers minutes", await ev(() => S.settings.countdownLast === 7) && /07:00/.test(await page.locator("#pomoTime").innerText()));
  await ev(id => { openDrawer(id); }, ids.b); await tick(100);
  await page.click('#drawer [data-act="sp-focus"]'); await tick(500);
  ok("focus session from drawer uses min(remaining estimate, default)", await ev(() => POMO.running && POMO.kind === "countdown" && Math.round((POMO.endsAt - Date.now()) / 60000) <= 7));
  await ev(() => ACT["pomo-reset"]()); await ev(() => spStop({ silent: true }));

  /* 6. Habit counters */
  await ev(() => go("habits")); await tick(200);
  await page.click('#viewHead [data-act="sp-c-new"]'); await tick(100);
  await page.fill('form[data-form="sp-c-save"] [name="title"]', "Water"); await page.check('form[data-form="sp-c-save"] [name="trackStreaks"]');
  await page.click('form[data-form="sp-c-save"] .btn.primary'); await tick(200);
  await ev(() => { const c = S.settings.counters[0]; c.countOnDay = { [addDays(spDay(), -1)]: 2, [addDays(spDay(), -2)]: 1 }; S.settings.counters.push({ id: "sw", title: "Reading", type: "stopwatch", countOnDay: {}, isOn: false, color: "#3570C6" }); saveSettings(); }); await tick(200);
  await page.locator('#viewBody [data-act="sp-c-inc"]').click(); await tick(200);
  ok("click counter +1", await ev(() => S.settings.counters[0].countOnDay[spDay()] === 1));
  ok("streak shown (today counts, history continues)", /3 day streak/.test(await page.locator("#viewBody .sp-counter").first().innerText()));
  ok("sparkline svg 14 bars", await page.locator("#viewBody .sp-spark").first().locator("rect").count() === 14);
  await page.locator('#viewBody [data-act="sp-c-toggle"][data-v="sw"]').click(); await tick(30000);
  ok("stopwatch counts", await ev(() => S.settings.counters[1].countOnDay[spDay()] >= 29));
  await ev(() => { SPX.idle = { start: Date.now(), credited: false }; }); const sw1 = await ev(() => S.settings.counters[1].countOnDay[spDay()]); await tick(5000);
  ok("stopwatch pauses on idle", await ev(v => S.settings.counters[1].countOnDay[spDay()] === v, sw1));
  await ev(() => { SPX.idle = null; S.settings.counters[1].isOn = false; });
  await ev(() => go("focus")); await tick(200);
  ok("compact counters strip on Focus", await page.locator("#spStrip .sp-cchip").count() === 2);

  /* 7. Capacity flow */
  await ev(() => { S.ui.calMode = "day"; S.ui.calDay = today(); S.settings.workHours = { enabled: true, start: "09:00", end: "17:00", lunch: true, lunchStart: "13:00", lunchEnd: "14:00" }; go("calendar"); }); await tick(300);
  ok("non-work hours shaded + lunch", await page.locator(".tc-col .tc-off").count() === 2 && await page.locator(".tc-col .tc-lunch").count() === 1);
  ok("capacity header", /\/ 7h \(/.test(await page.locator(".tc-cap").first().innerText()));
  await page.click('[data-act="tc-flow"]'); await tick(300);
  const ghosts = await page.locator(".tc-flowb").count();
  ok("flow my day ghost blocks", ghosts >= 2, ghosts);
  ok("ghosts start after now", await ev(() => [...document.querySelectorAll(".tc-flowb [data-act=tc-pin]")].every(b => +b.dataset.v.split("|")[1] >= 600)));
  const pinId = await page.locator(".tc-flowb [data-act=tc-pin]").first().getAttribute("data-id");
  await page.locator(".tc-flowb [data-act=tc-pin]").first().click(); await tick(200);
  ok("pin converts ghost into a timed start", await ev(id => hasTime(S.tasks[id].start), pinId));
  await page.locator(".tc-flowb .tc-bt").first().dispatchEvent("click"); await tick(200);
  ok("clicking a ghost opens the task", await ev(() => !!S.openId)); await ev(() => closeDrawer());
  await saveShot(page, "ui-sp-calendar.png");

  /* 8. Boards */
  await ev(() => go("boards")); await tick(200);
  await page.click('[data-act="sp-b-preset"][data-v="eisenhower"]'); await tick(300);
  ok("eisenhower board with 4 panels", await page.locator("[data-sp-panel]").count() === 4);
  const doPanel = await ev(() => S.settings.boards[0].panels[0].id);
  await ev(([id, b, p]) => spApplyPanel(id, b, p), [ids.b, await ev(() => S.settings.boards[0].id), doPanel]); await tick(200);
  ok("drop into Do adds urgent+important", await ev(id => ["urgent", "important"].every(x => S.tasks[id].tags.includes(x)), ids.b));
  await page.locator(`[data-sp-card="${ids.b}"] .sp-move`).selectOption({ label: "Eliminate" }); await tick(200);
  ok("move to Eliminate removes tags", await ev(id => !S.tasks[id].tags.includes("urgent") && !S.tasks[id].tags.includes("important"), ids.b));
  // HTML5 drag & drop into Schedule
  const src = page.locator(`[data-sp-card="${ids.b}"] .row-title`); const dst = page.locator("[data-sp-panel] .col-h").nth(1);
  await ev(() => { $("#alerts").style.visibility = "hidden"; }); // the reminder stack can cover the card (layout depends on start times, which snap to 5 min)
  await src.dragTo(dst); await tick(300);
  await ev(() => { $("#alerts").style.visibility = ""; });
  ok("drag into Schedule adds important", await ev(id => S.tasks[id].tags.includes("important") && !S.tasks[id].tags.includes("urgent"), ids.b));
  await ev(() => go("boards")); await tick(100); await page.click('[data-act="sp-b-preset"][data-v="kanban"]'); await tick(200);
  const kb = await ev(() => S.settings.boards[1]);
  await ev(([id, b, p]) => spApplyPanel(id, b, p), [ids.b, kb.id, kb.panels[2].id]); await tick(200);
  ok("kanban Done completes", await ev(id => S.tasks[id].status === "done", ids.b));
  await ev(([id, b, p]) => spApplyPanel(id, b, p), [ids.b, kb.id, kb.panels[1].id]); await tick(200);
  ok("kanban In Progress reopens + tags", await ev(id => S.tasks[id].status !== "done" && S.tasks[id].tags.includes("in-progress"), ids.b));
  await ev(b => { b.panels[0].includeTags = ["zz"]; b.panels[0].excludeTags = ["zz"]; }, kb);
  await ev(b => { const x = S.settings.boards[1]; x.panels[0].includeTags = ["zz"]; x.panels[0].excludeTags = ["zz"]; }, kb);
  const refused = await ev(([id, b, p]) => spApplyPanel(id, b, p), [ids.b, kb.id, kb.panels[0].id]);
  ok("impossible panel refused", refused === false);
  await page.click('#viewHead [data-act="sp-b-edit"]'); await tick(200);
  ok("board editor modal", await page.locator("#bp-title").count() === 1 && await page.locator(".sp-pform").count() === 3);
  await page.click('[data-act="sp-bp-add"]'); await tick(100); await page.fill("#bp-3-title", "Later"); await page.click('[data-act="sp-b-save"]'); await tick(200);
  ok("board editor saves panel", await ev(() => S.settings.boards[1].panels.length === 4 && S.settings.boards[1].panels[3].title === "Later"));

  /* 9. My Day sections */
  await ev(() => go("myday")); await tick(300);
  // the page may still be loading its lazy files (a slow WebKit runner): wait for the sections themselves
  await until(page, () => { const t = document.getElementById("viewBody").innerText; return t.includes("From previous days") && t.includes("Overdue thing"); }, null, 15000);
  const md = await page.locator("#viewBody").innerText();
  ok("My Day: From previous days", md.includes("From previous days") && md.includes("Overdue thing"));
  ok("My Day: completed group", /Completed/.test(md));
  await page.click('[data-act="sp-md-addall"]'); await tick(200);
  ok("Add all to My Day", await ev(id => S.tasks[id].myDay === today(), ids.old));
  ok("tracked time on rows", await page.locator("#viewBody [data-sp-t]").count() >= 1);
  await ev(() => createTask({ title: "Planned for tomorrow", status: "next", due: addDays(today(), 1) })); await tick(200);
  await page.click('[data-act="sp-md-tomorrow"]'); await tick(200);
  ok("Add tasks planned for tomorrow", await ev(() => all().find(t => t.title === "Planned for tomorrow").myDay === today()));
  await ev(() => createTask({ title: "Later meeting", status: "next", myDay: today(), start: today() + "T16:00" })); await tick(200);
  ok("Later today section", (await page.locator("#viewBody").innerText()).includes("Later today"));

  /* 10. Repeat extras + reminder extras + countdown */
  ids.rep = await ev(() => createTask({ title: "Stretch", status: "next", due: addDays(today(), -3) + "T08:00", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 } }).id);
  await ev(() => spSweep()); await tick(100);
  ok("daily repeat rolled forward to today (latest)", await ev(id => S.tasks[id].due === today() + "T08:00" && S.tasks[id].recurrence.occurrence === 4, ids.rep));
  ok("roll logged by automation", await ev(id => (S.tasks[id].activity || []).some(a => a.by === "automation"), ids.rep));
  await ev(id => openDrawer(id), ids.rep); await tick(100);
  ok("behind select in drawer", await page.locator('#drawer [data-act-change="sp-behind"]').count() === 1);
  await page.selectOption('#drawer [data-act-change="sp-behind"]', "all"); await tick(100);
  ok("behind setting saved", await ev(id => S.tasks[id].recurrence.behind === "all", ids.rep));
  await ev(() => closeDrawer());
  await ev(id => { S.alerts = S.alerts.filter(a => a.id !== id); S.alerts.push({ type: "task", id, at: nowStr(), label: "Due now" }); renderAlerts(); }, ids.old); await tick(100); // one card for this task (its start reminder may already have fired)
  ok("reminder card extras", await page.locator(`#alerts .alert:has([data-act="al-done"][data-id="${ids.old}"]) [data-act="sp-al-start"]`).count() === 1 && await page.locator(`#alerts .alert:has([data-act="al-done"][data-id="${ids.old}"]) [data-act="sp-al-tomorrow"]`).count() === 1);
  await page.locator(`#alerts [data-act="sp-al-tomorrow"][data-id="${ids.old}"]`).click(); await tick(100);
  ok("tomorrow moves due", await ev(id => S.tasks[id].due === addDays(today(), 1), ids.old));
  await ev(id => { S.alerts.push({ type: "task", id, at: nowStr(), label: "Due now" }); renderAlerts(); }, ids.old);
  await page.locator(`#alerts [data-act="sp-al-start"][data-id="${ids.old}"]`).click(); await tick(100);
  ok("start from reminder tracks", await ev(id => S.tracking && S.tracking.taskId === id, ids.old));
  ok("tab title cooperates with reminder count", /▶ /.test(await page.title()));
  await ev(() => spStop({ silent: true }));
  await ev(() => { const t = createTask({ title: "Soon meeting", status: "next", start: Engine.stamp(new Date(Date.now() + 9 * 60000)) }); window._soon = t.id; SPX.lastCd = 0; }); await tick(6000);
  ok("countdown banner before a timed start", await page.locator("#alerts .sp-cd").count() >= 1);

  /* quick add superprod via UI */
  await ev(() => go("inbox")); await tick(200);
  await page.fill("#qa", "Write tests 1h/2h #qa +Web p1"); await page.press("#qa", "Enter"); await tick(200);
  ok("superprod quick add incl. time spent today", await ev(() => { const t = all().find(x => x.title === "Write tests"); return t && t.estimate === 120 && t.tsd[spDay()] === 3600 && t.priority === 3 && t.tags.includes("qa") && S.projects[t.projectId].name === "Website"; }));

  /* 400px + dark */
  const ctx2 = await browser.newContext({ viewport: { width: 400, height: 800 }, colorScheme: "dark" });
  const p2 = await ctx2.newPage();
  p2.on("pageerror", e => errors.push("pageerror(400): " + e.message));
  await p2.goto(FILE); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await p2.evaluate(() => { const T = today(); const t = createTask({ title: "A long task title that should wrap nicely on small screens", status: "next", myDay: T, estimate: 30 }); t.tsd = { [T]: 1200 }; saveTask(t); spStart(t.id, { silent: true }); S.settings.counters = [{ id: "c", title: "Water", type: "click", countOnDay: {}, trackStreaks: true, streakMin: 1 }]; S.settings.boards = [Object.assign({ id: "b1" }, SP.PRESETS.eisenhower())]; S.settings.boards[0].panels.forEach((p, i) => { p.id = "p" + i; }); });
  for (const r of ["myday", "focus", "finish-day", "worklog", "habits", "boards", "board-b1", "sp-settings"]) {
    await p2.evaluate(r => go(r), r); await p2.waitForTimeout(150);
    const sw = await p2.evaluate(() => document.documentElement.scrollWidth);
    ok(`no horizontal scroll at 400px (${r})`, sw <= 400, sw);
    await saveShot(p2, `ui-sp-400-${r}.png`, { fullPage: true });
  }
  await ctx2.close();
  await browser.close();
  ok("no page errors", errors.length === 0, errors);
  console.log(`ui-sp smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
