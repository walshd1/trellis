/* Wave-7 UI fixes (js/calendar/week-numbers.js, js/tasks/task-names-in-views.js, js/tasks/break-message.js, js/tasks/checklist.js, js/settings/quick-tour.js, js/tasks/template-gallery.js, js/tasks/starred-top.js, js/views/quick-open-recent.js, js/projects/sidebar-nest-hover.js plus small edits in ui-calendar, ui-plane, wave6-ui). Test ids W7U-xx are cited in
   docs/benchmarks/FULL-*.md. Run: node app/test/wave7-ui.smoke.js [id-regex] */
"use strict";
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const { lazyIdle, until } = require("./wait-lib"); // W7U-11: wait for Settings to finish loading, the sidebar to redraw
let n = 0; const fails = [];
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, colorScheme: o.dark ? "dark" : "light", locale: o.locale || "en-US" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.init) await p.addInitScript(o.init);
  await p.clock.install({ time: new Date(o.time || "2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W7U !== "undefined");
  if (!o.noExamples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250); }
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const blur = () => ev(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
  try { await fn({ p, ctx, ev, wait, ok, go, blur }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const calMode = async (ev, wait, m) => { await ev(m => { S.ui.calMode = m; render(); }, m); await wait(250); };

(async () => {
  /* W7U-01 TickTick: week numbers in the calendar (ISO by default, by locale, or off) */
  await T("W7U-01", async ({ p, ev, ok, go, wait }) => {
    await ev(() => Lazy.load("calendar")); // week numbers: the calendar page's Lazy group
    ok(await ev(() => [W7U.weekNumber("2027-01-01"), W7U.weekNumber("2026-12-28"), W7U.weekNumber("2021-01-03"), W7U.weekNumber("2026-11-16")].join()) === "53,53,53,47", "ISO 8601 week numbers (2026 has 53 weeks)");
    ok(await ev(() => W7U.weekNumber("2027-01-01", { first: 0, minDays: 1 }) === 1 && W7U.weekNumber("2026-12-26", { first: 0, minDays: 1 }) === 52), "US-style rule: the week with 1 January is week 1");
    await go("calendar"); await calMode(ev, wait, "month");
    const wk = await ev(() => [...document.querySelectorAll("#viewBody .tc-month .w7u-wknum")].map(x => x.textContent).join(","));
    ok(wk === "W44,W45,W46,W47,W48,W49", "month view: one week number per row " + wk);
    ok(await ev(() => /\bW47\b/.test(document.querySelector("#viewBody").innerText) && document.querySelector(".w7u-wknum").getAttribute("aria-label") === "Week 44"), "readable label and full name for screen readers");
    await calMode(ev, wait, "week");
    ok(await ev(() => (document.querySelector("#viewBody .tc-wk-head .w7u-wknum") || {}).textContent) === "W47", "week view shows the week number");
    await calMode(ev, wait, "schedule");
    ok(await ev(() => [...document.querySelectorAll("#viewBody .tc-agenda .w7u-wknum")].length) >= 1, "schedule view marks the weeks");
    await go("settings/calendar");
    ok(await ev(() => /week numbers/i.test(document.querySelector("#viewBody").innerText) && !!document.querySelector('select[data-act-change="w7u-wk"]')), "Settings → Calendar has the week-number option");
    await ev(() => { const s = document.querySelector('select[data-act-change="w7u-wk"]'); s.value = "off"; s.dispatchEvent(new Event("change", { bubbles: true })); }); await settle(p);
    await go("calendar"); await calMode(ev, wait, "month");
    ok(await ev(() => !document.querySelector("#viewBody .w7u-wknum")), "off hides them");
    await ev(() => { S.settings.calWeekNumbers = "locale"; S.settings.weekStart = 0; saveSettings(); render(); }); await settle(p);
    ok(await ev(() => (document.querySelector("#viewBody .tc-month .w7u-wknum") || {}).textContent) === "W45", "by language and region (en-US, Sunday start): the row of 1 Nov 2026 is week 45");
  });

  /* W7U-02 TickTick: holidays show in the schedule view even on days with nothing planned */
  await T("W7U-02", async ({ p, ev, ok, go }) => {
    await ev(() => { S.settings.holidayCountry = "US"; saveSettings(); });
    await go("calendar"); await ev(() => { S.ui.calMode = "schedule"; S.ui.calDay = "2026-12-20"; render(); }); await settle(p);
    const sch = await ev(() => [...document.querySelectorAll("#viewBody .tc-ag-day .w6u-hol")].map(x => x.closest(".tc-ag-day").dataset.day + ":" + x.textContent));
    ok(sch.some(x => /^2026-12-25:Christmas/.test(x)) && sch.some(x => /^2027-01-01:New Year/.test(x)), "Christmas and New Year's Day on empty days " + JSON.stringify(sch));
    ok(await ev(() => !document.querySelector('#viewBody .tc-ag-day[data-day="2026-12-25"] .tc-ag')), "no fake items on the holiday");
    ok(await ev(() => /Dec 2[0-4]/.test(document.querySelector("#viewBody .tc-gap").textContent)), "plain empty days still collapse into a gap line");
    await ev(() => { S.settings.calHolidays = false; saveSettings(); render(); }); await settle(p);
    ok(await ev(() => !document.querySelector('#viewBody .tc-ag-day[data-day="2026-12-25"]')), "with holidays off the empty day collapses again");
  });

  /* W7U-03 Todoist #145: Markdown names in calendar chips/blocks/schedule, Gantt and Timeline bars, notifications, window title */
  await T("W7U-03", async ({ p, ev, ok, go, wait }) => {
    const id = await ev(() => createTask({ title: "Pay **rent** [link](https://example.com)", status: "next", planned: "2026-11-17T09:00" }).id);
    await go("calendar"); await calMode(ev, wait, "month");
    const chip = await ev(id => { const c = document.querySelector(`#viewBody .tc-chip[data-id="${id}"]`); return c && { html: c.querySelector(".tc-cn").innerHTML, a: !!c.querySelector("a"), label: c.getAttribute("aria-label") }; }, id);
    ok(chip && /<strong>rent<\/strong>/.test(chip.html) && !chip.a && !/\*\*|\]\(/.test(chip.label), "month chip renders bold, no nested link, plain aria-label " + JSON.stringify(chip));
    await ev(() => { S.ui.calDay = "2026-11-17"; S.ui.calMode = "schedule"; render(); }); await settle(p);
    ok(await ev(id => /<strong>rent<\/strong>/.test(document.querySelector(`#viewBody .tc-ag[data-id="${id}"] .tc-ag-n`).innerHTML), id), "schedule row renders bold");
    await ev(id => { S.tasks[id].start = "2026-11-17T09:00"; S.tasks[id].estimate = 60; saveTask(S.tasks[id]); S.ui.calMode = "week"; render(); }, id); await settle(p);
    ok(await ev(id => { const b = document.querySelector(`#viewBody .tc-block[data-id="${id}"] .tc-bt`); return !!b && /<strong>rent<\/strong>/.test(b.innerHTML); }, id), "week-view block renders bold");
    const pid = await ev(id => { const p = createProject({ name: "Gantt md" }); const g = p.views.find(v => v.kind === "gantt"); p.viewId = g.id; saveProject(p); updateTask(id, { projectId: p.id, start: "2026-11-17", due: "2026-11-20" }); return p.id; }, id);
    await go("project-" + pid); await settle(p);
    ok(await ev(id => { const b = document.querySelector(`#viewBody .g-bar[data-gbar="${id}"] .g-lbl`); return !!b && /<strong>rent<\/strong>/.test(b.innerHTML) && !/\*\*/.test(b.closest(".g-bar").title); }, id), "Gantt bar label renders bold; its tooltip is plain");
    await go("timeline"); await settle(p);
    ok(await ev(id => { const b = document.querySelector(`#viewBody [data-tlbar="${id}"] .g-lbl`); return !b || /<strong>rent<\/strong>/.test(b.innerHTML); }, id), "Timeline bar label renders bold (when shown)");
    await ev(() => { window.__notes = []; window.Notification = function (t, o) { window.__notes.push(t + " | " + (o && o.body)); }; window.Notification.permission = "granted"; });
    await ev(id => sysNotify("Reminder: " + S.tasks[id].title, "Due **today**", id), id);
    ok(await ev(() => window.__notes[0] === "Reminder: Pay rent link | Due today"), "notification text has no Markdown markers: " + await ev(() => window.__notes[0]));
    await ev(id => { spStart(id, { silent: true }); if (typeof spTitle === "function") spTitle(); }, id); await settle(p);
    ok(await ev(() => /Pay rent/.test(document.title) && !/\*\*/.test(document.title)), "window title while tracking is plain: " + await ev(() => document.title));
    await ev(() => { S.settings.mdTitles = false; saveSettings(); go("calendar"); S.ui.calMode = "month"; render(); }); await settle(p);
    ok(await ev(id => !document.querySelector(`#viewBody .tc-chip[data-id="${id}"] strong`), id), "the Markdown switch also turns it off in the calendar");
  });

  /* W7U-04 Super Productivity: ${duration} in the break message */
  await T("W7U-04", async ({ p, ev, ok, go }) => {
    await ev(() => { window.__notes = []; window.Notification = function (t, o) { window.__notes.push(t + " | " + (o && o.body)); }; window.Notification.permission = "granted"; });
    await ev(() => { S.settings.sp = Object.assign({}, S.settings.sp, { breakMsg: "You worked ${duration} - stretch!" }); saveSettings(); SPX.noBreak = 5400; SPX.breakAlert = true; renderAlerts(); });
    const card = await ev(() => (document.querySelector(".alert.sp-break .w5u-brkmsg") || {}).textContent || "");
    const hm = await ev(() => SP.fmtHM(5400));
    ok(card && !/\$\{duration\}/.test(card) && card === "You worked " + hm + " - stretch!", "break card fills in the worked time: " + card);
    await ev(() => spBreakAlertFx(SP.fmtHM(5400)));
    ok(await ev(() => window.__notes.some(x => /You worked .+ - stretch!/.test(x) && !/\$\{/.test(x))), "system notification too: " + await ev(() => window.__notes.join(" / ")));
    ok(await ev(() => S.settings.sp.breakMsg === "You worked ${duration} - stretch!"), "the stored message keeps the placeholder");
    await go("settings/time"); await settle(p);
    ok(await ev(() => /\$\{duration\}/.test((document.querySelector(".w7u-brkhint") || {}).textContent || "")), "Settings explains the placeholder");
  });

  /* W7U-05 Mindwtr A23: checklist item menu (Move to top / bottom, Add item below) and keys */
  await T("W7U-05", async ({ p, ev, ok, wait }) => {
    // the step actions focus the moved item again 0 and 60 ms later (js/tasks/checklist.js focusStep), so they keep a
    // fixed wait: focusing another item sooner would have its keys stolen (WebKit, CI cross-browser webkit 3/4)
    const id = await ev(() => createTask({ title: "Trip prep", status: "next", steps: [{ id: "k1", text: "Alpha", done: false }, { id: "k2", text: "Bravo", done: true }, { id: "k3", text: "Charlie", done: false }, { id: "k4", text: "Delta", done: false }] }).id);
    await ev(id => openDrawer(id), id); await settle(p);
    const order = () => ev(id => S.tasks[id].steps.map(s => s.text + (s.done ? "✓" : "")).join(","), id);
    ok(await ev(() => document.querySelectorAll("#drawer .w7u-stepmore").length) === 4, "every item has a More button");
    await p.click('#drawer .w7u-stepmore[data-v="k3"]'); await settle(p);
    const menu = await ev(() => [...document.querySelectorAll("#drawer .w7u-stepmenu .w7u-smi")].map(b => b.textContent.replace(/\s+/g, " ").trim()));
    ok(menu.length === 3 && /Move to top/.test(menu[0]) && /Move to bottom/.test(menu[1]) && /Add item below/.test(menu[2]), "menu " + JSON.stringify(menu));
    ok(await ev(() => document.activeElement && document.activeElement.classList.contains("w7u-smi") && document.querySelector('#drawer .w7u-stepmore[data-v="k3"]').getAttribute("aria-expanded") === "true"), "focus moves into the menu");
    await p.keyboard.press("Escape"); await settle(p);
    ok(await ev(() => !document.querySelector("#drawer .w7u-stepmenu") && document.activeElement && document.activeElement.dataset.v === "k3" && !!S.openId), "Esc closes the menu, focus back on its button, drawer stays open");
    await p.click('#drawer .w7u-stepmore[data-v="k3"]'); await settle(p); await p.click('#drawer .w7u-smi[data-v="top"]'); await wait(200);
    ok(await order() === "Charlie,Alpha,Bravo✓,Delta", "Move to top: " + await order());
    await p.click('#drawer .w7u-stepmore[data-v="k1"]'); await settle(p); await p.click('#drawer .w7u-smi[data-v="bottom"]'); await wait(200);
    ok(await order() === "Charlie,Bravo✓,Delta,Alpha", "Move to bottom (checkmark stays with its item): " + await order());
    await p.focus('#drawer .w6u-grip[data-v="k4"]'); await p.keyboard.press("Alt+Shift+ArrowUp"); await wait(200);
    ok(await order() === "Delta,Charlie,Bravo✓,Alpha" && await ev(() => document.activeElement && document.activeElement.dataset.v === "k4"), "Alt+Shift+↑ on the handle moves to the top and keeps focus: " + await order());
    await p.focus('#drawer input[data-f="stepText"][data-sid="k3"]'); await p.keyboard.press("Alt+Shift+ArrowDown"); await wait(200);
    ok(await order() === "Delta,Bravo✓,Alpha,Charlie", "Alt+Shift+↓ in the item text moves to the bottom: " + await order());
    await p.focus('#drawer input[data-f="stepText"][data-sid="k4"]'); await p.keyboard.press("Alt+Enter"); await wait(200);
    ok(await ev(id => { const st = S.tasks[id].steps; const a = document.activeElement; return st.length === 5 && st[1].text === "" && a && a.dataset.sid === st[1].id; }, id), "Alt+Enter adds an empty item below and focuses it");
    await p.keyboard.type("Echo"); await settle(p); await p.keyboard.press("Tab"); await settle(p);
    ok(await order() === "Delta,Echo,Bravo✓,Alpha,Charlie", "the new item keeps its text: " + await order());
    await p.click('#drawer .w7u-stepmore[data-v="k1"]'); await settle(p); await p.click('#drawer .w7u-smi[data-v="below"]'); await wait(200);
    await ev(() => document.activeElement.blur()); await settle(p);
    ok(await order() === "Delta,Echo,Bravo✓,Alpha,Charlie", "an added item left empty goes away again: " + await order());
  });

  /* W7U-06 Super Productivity SP-X04: quick tour (first run, Help, palette; focus, Esc) */
  await T("W7U-06", async ({ p, ev, ok, wait, blur }) => {
    ok(await p.waitForSelector("#w7u-tour-card", { timeout: 15000 }).then(() => true, () => false), "first run with an empty library opens the tour");
    ok(await ev(() => document.querySelector("#w7u-tour").dataset.target === "capture" && document.activeElement && !!document.activeElement.closest("#w7u-tour-card")), "step 1 points at quick add; focus is in the tour");
    const card = await ev(() => document.querySelector("#w7u-tour-card").getAttribute("role") + "/" + document.querySelector("#w7u-tour-card").getAttribute("aria-modal"));
    ok(card === "dialog/true", "it is a modal dialog for assistive tech");
    const steps = []; // wave 9: time tracking and Planner steps after "details" (SP-X04)
    for (let i = 0; i < 9; i++) { steps.push(await ev(() => document.querySelector("#w7u-tour").dataset.target + ":" + document.querySelector("#w7u-tour-h").textContent)); if (i < 8) { await p.keyboard.press("Enter"); await wait(120); } }
    const targets = steps.map(x => x.split(":")[0]);
    ok(steps.map(x => x.split(":")[1]).join() === "Capture,Lists,Sidebar,Task details,Time tracking,Planner,Search,Settings,Help", "steps in order: " + steps.join());
    ok(targets[5] === "planner" && targets.join().endsWith("search,settings,help"), "the Planner step points at its sidebar entry: " + targets.join());
    // The highlight animates into place (0.18 s transition): wait until its box stops moving before comparing (robust under load).
    await p.waitForFunction(() => { const s = document.querySelector("#w7u-tour-spot").getBoundingClientRect(); const k = [s.left, s.top, s.width, s.height].map(Math.round).join(); const same = window.__spotK === k; window.__spotK = k; return same; }, null, { polling: 100, timeout: 5000 });
    const spot = await ev(() => { const s = document.querySelector("#w7u-tour-spot").getBoundingClientRect(); const h = document.querySelector('.top [data-act="help"]').getBoundingClientRect(); return s.left <= h.left + 0.5 && s.right >= h.right - 0.5 && s.top <= h.top + 0.5 && s.bottom >= h.bottom - 0.5; });
    ok(spot, "the highlight surrounds the real Help button");
    await p.keyboard.press("Escape"); await wait(150);
    ok(await ev(() => !document.querySelector("#w7u-tour")), "Esc skips the tour");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await wait(1200);
    ok(await ev(() => !document.querySelector("#w7u-tour")), "not shown again on this device");
    await blur(); await p.keyboard.press("?"); await wait(250);
    ok(await ev(() => !!document.querySelector('#modalWrap [data-act="w7u-tour"][data-v="start"]')), "Help has a Quick tour button");
    await p.click('#modalWrap [data-act="w7u-tour"][data-v="start"]'); await p.waitForSelector("#w7u-tour-card", { timeout: 15000 }).catch(() => {});
    ok(await ev(() => !!document.querySelector("#w7u-tour-card") && document.querySelector("#modalWrap").hidden), "Help → Quick tour reopens it");
    await p.click("#w7u-tour-card .w7u-tour-skip"); await wait(150);
    ok(await ev(() => !document.querySelector("#w7u-tour") && document.activeElement && document.activeElement !== document.body), "Skip closes it and puts focus back");
    await blur(); await p.keyboard.press("Control+k"); await wait(250); await p.keyboard.type("tour"); await wait(200);
    ok(await ev(() => /Quick tour/.test(document.querySelector("#modalWrap").innerText)), "the command palette offers Quick tour");
    await p.keyboard.press("Enter"); await wait(250);
    ok(await ev(() => !!document.querySelector("#w7u-tour-card")), "and runs it");
    await p.keyboard.press("Tab"); await p.keyboard.press("Tab"); await p.keyboard.press("Tab"); await wait(50);
    ok(await ev(() => !!document.activeElement.closest("#w7u-tour-card")), "Tab stays inside the tour");
  }, { noExamples: true, init: "window.W7U_TOUR_AUTO = true;" });

  /* W7U-07 SP-X04: tour at 400 px in Arabic (RTL), dark */
  await T("W7U-07", async ({ p, ev, ok }) => {
    await ev(() => { S.settings.language = "ar"; saveSettings(); if (typeof I18n !== "undefined" && I18n.setLang) I18n.setLang("ar"); render(); }); await settle(p);
    await ev(() => W7U.startTour()); await settle(p);
    for (let i = 0; i < 9; i++) { // 9 steps since wave 9 (time tracking, Planner)
      const r = await ev(() => { const c = document.querySelector("#w7u-tour-card").getBoundingClientRect(); return { l: c.left, r: c.right, t: c.top, b: c.bottom, vw: innerWidth, vh: innerHeight, sx: document.documentElement.scrollWidth - document.documentElement.clientWidth, dir: document.documentElement.dir, tgt: document.querySelector("#w7u-tour").dataset.target }; });
      ok(r.tgt && r.l >= 0 && r.r <= r.vw && r.t >= 0 && r.b <= r.vh && r.sx <= 1, `step ${i + 1} (${r.tgt}) fits at 400 px, dir=${r.dir} ` + JSON.stringify(r));
      await ev(() => ACT["w7u-tour"](null, null, { v: "next" })); await settle(p);
    }
  }, { width: 400, height: 800, dark: true, noExamples: true });

  /* W7U-08 Todoist #147: template gallery */
  await T("W7U-08", async ({ p, ev, ok, go }) => {
    await ev(() => Lazy.load("gallery")); await go("templates");
    const cards = await ev(() => [...document.querySelectorAll("#viewBody .w7u-gal-card b")].map(b => b.textContent));
    ok(["Weekly review", "Trip planning", "Moving house", "Product launch", "Reading list"].every(x => cards.includes(x)), "gallery cards " + JSON.stringify(cards));
    await p.click('#viewBody [data-act="w7u-gal-use"][data-v="gallery-trip"]'); await settle(p);
    await p.fill('#modalWrap form[data-form="w7u-gal"] input[name="name"]', "Lisbon trip"); await p.fill('#modalWrap form[data-form="w7u-gal"] input[name="anchor"]', "2026-12-01");
    await p.click('#modalWrap form[data-form="w7u-gal"] button.primary'); await settle(p);
    const r = await ev(() => { const pr = Object.values(S.projects).find(x => x.name === "Lisbon trip"); if (!pr) return null; const ts = Object.values(S.tasks).filter(t => t.projectId === pr.id && !t.deletedAt); const pack = ts.find(t => t.title === "Pack"); return { route: S.route === "project-" + pr.id, secs: pr.sections.length, n: ts.length, packDue: pack && pack.due, steps: pack && pack.steps.length, first: (ts.find(t => t.title === "Book flights or trains") || {}).due, inSec: ts.every(t => t.sectionId) }; });
    ok(r && r.route && r.secs === 3 && r.n === 7 && r.first === "2026-12-01" && r.packDue === "2026-12-21" && r.steps === 4 && r.inSec, "Trip planning → project with sections, tasks, checklist, dates from the start day " + JSON.stringify(r));
    await go("templates"); await p.click('#viewBody [data-act="w7u-gal-copy"][data-v="gallery-weekly"]'); await settle(p);
    ok(await ev(() => (S.settings.templates || []).some(t => t.name === "Weekly review" && t.kind === "project" && !t.gallery) && !!document.querySelector('#viewBody .tpl-card')), "Save a copy puts it in your own templates");
    await ev(() => ACT["new-project"](document.createElement("button"))); await settle(p);
    ok(await ev(() => !!document.querySelector('#modalWrap .w7u-galbtn')), "New project dialog offers the gallery");
    await p.click('#modalWrap .w7u-galbtn'); await settle(p);
    ok(await ev(() => document.querySelectorAll('#modalWrap .w7u-gal-pick .choice').length >= 40), "gallery picker lists every template (five originals plus the wave-10 gallery, js/wave10-ai.js)");
    await p.click('#modalWrap .w7u-gal-pick [data-v="gallery-reading"]'); await settle(p); await p.click('#modalWrap form[data-form="w7u-gal"] button.primary'); await settle(p);
    ok(await ev(() => { const pr = Object.values(S.projects).find(x => x.name === "Reading list"); return !!pr && Object.values(S.tasks).filter(t => t.projectId === pr.id).length === 3; }), "undated template creates its project right away");
  });

  /* W7U-09 Microsoft To Do #77: move starred tasks to the top */
  await T("W7U-09", async ({ p, ev, ok, go }) => {
    let hit = "";
    for (const r of ["settings", "settings/general"]) { await go(r); const t = await ev(() => { const m = document.querySelector("#viewBody").textContent.match(/[^.]{0,40}(starred|important)[^.]{0,40}(top|first)[^.]{0,20}/i); return m ? m[0].trim() : ""; }); if (t) { hit = r + ": " + t; break; } }
    ok(!!hit, "setting found: " + hit);
    const pid = await ev(() => createProject({ name: "Errands" }).id);
    await ev(pid => { ["A", "B", "C"].forEach((n, i) => createTask({ title: "Task " + n, status: "next", projectId: pid, starred: i === 2 })); go("project-" + pid); }, pid); await settle(p);
    const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title).join(","));
    ok(await rows() === "Task A,Task B,Task C", "off (default): manual order " + await rows());
    await go("settings/general"); await ev(() => { const x = document.querySelector('input[data-act-change="w7u-set"][data-k="starredTop"]'); x.click(); }); await settle(p);
    await go("project-" + pid);
    ok(await rows() === "Task C,Task A,Task B", "on: the starred task goes first, the rest keep their order " + await rows());
    await go("next");
    const nx = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id]).filter(t => /^Task /.test(t.title)).map(t => t.title).join(","));
    ok(nx.startsWith("Task C"), "also in other lists (Next): " + nx);
  });

  /* W7U-10 OmniFocus Quick Open: exact > prefix > partial whatever the type; recent places first */
  await T("W7U-10", async ({ p, ev, ok, go, blur }) => {
    await ev(() => { createProject({ name: "Homework" }); createProject({ name: "Home" }); createProject({ name: "Big home plan" }); createTask({ title: "x", status: "next", tags: ["homeoffice"] }); });
    await blur(); await p.keyboard.press("Control+o"); await settle(p); await p.fill("#w6u-qo-q", "home"); await settle(p);
    const items = await ev(() => [...document.querySelectorAll("#w6u-qo-list .w6u-qo-l")].map(x => x.textContent));
    const iHome = items.indexOf("Home"), iWork = items.indexOf("Homework"), iTag = items.indexOf("#homeoffice"), iBig = items.indexOf("Big home plan");
    ok(iHome === 0 && iWork > 0 && iTag > 0 && iBig > Math.max(iWork, iTag), "exact first, then prefixes (project or tag), then word matches " + JSON.stringify(items.slice(0, 6)));
    await ev(() => closeModal());
    const pid = await ev(() => Object.values(S.projects).find(x => x.name === "Big home plan").id);
    await go("project-" + pid); await go("waiting"); await go("inbox"); await blur();
    await p.keyboard.press("Control+o"); await settle(p);
    const first = await ev(() => [...document.querySelectorAll("#w6u-qo-list .w6u-qo-l")].slice(0, 3).map(x => x.textContent));
    ok(first[0] === "Inbox" && /^Waiting/.test(first[1]) && first[2] === "Big home plan", "empty query: most recent places first " + JSON.stringify(first));
  });

  /* W7U-11 Things: nesting needs a short hover on the middle (quick drop reorders); Convert to project default explained */
  await T("W7U-11", async ({ p, ev, ok, wait }) => {
    const r = await ev(() => { const a = S.settings.areas[0]; const x = createProject({ name: "Alpha side", areaId: a.id }); const y = createProject({ name: "Omega side", areaId: a.id }); const z = createProject({ name: "Zeta side", areaId: a.id }); render(); return { x: x.id, y: y.id, z: z.id }; }); await settle(p);
    const order = () => ev(() => [...document.querySelectorAll("#side [data-proj-drag]")].map(e => e.innerText.trim().split("\n")[0]).filter(x => /side$/.test(x)));
    // The 600 ms hover delay runs on the page clock (Date.now and a timer). On a busy machine a "quick" drag took longer than
    // that in real time, and the hold hint's moment passed before it was checked: the clock is paused during the drags and
    // moved on only by the test (runFor), so "quick" and "held for 700 ms" mean the same however slow the machine is.
    const pause = async () => p.clock.pauseAt(await ev(() => Date.now() + 1000));
    const box = await p.locator(`#side [data-proj-drag="${r.z}"]`).boundingBox();
    await pause();
    await p.locator(`#side [data-proj-drag="${r.x}"]`).dragTo(p.locator(`#side [data-proj-drag="${r.z}"]`), { targetPosition: { x: 20, y: box.height * 0.6 } });
    await p.clock.resume();
    await until(p, () => [...document.querySelectorAll("#side [data-proj-drag]")].map(e => e.innerText.trim().split("\n")[0]).filter(x => /side$/.test(x)).join() === "Omega side,Zeta side,Alpha side"); // the sidebar redrawn
    ok(await ev(r => !S.projects[r.x].parentId, r) && (await order()).join() === "Omega side,Zeta side,Alpha side", "a quick drop on the middle reorders instead of nesting " + (await order()).join());
    // slow: hover on the middle of Zeta for longer than the delay, then drop → sub-project
    // (the sidebar may redraw while a box is read: a detached row has none, so read until there is one; the layout is the same)
    const boxOf = async id => { for (let i = 0; i < 50; i++) { const b = await p.locator(`#side [data-proj-drag="${id}"]`).boundingBox().catch(() => null); if (b) return b; await settle(p); } return null; };
    const src = await boxOf(r.y), dst = await boxOf(r.z);
    await pause();
    await p.mouse.move(src.x + 20, src.y + src.height / 2); await p.mouse.down(); await p.mouse.move(src.x + 24, src.y + src.height / 2 + 6, { steps: 3 });
    await p.mouse.move(dst.x + 20, dst.y + dst.height / 2, { steps: 5 });
    await until(p, z => { const el = document.querySelector(`#side [data-proj-drag="${z}"]`); return !!el && el.classList.contains("w7u-sd-wait") && /Hold/.test(el.getAttribute("data-w7u-hold")); }, r.z, 5000);
    ok(await ev(z => { const el = document.querySelector(`#side [data-proj-drag="${z}"]`); return el.classList.contains("w7u-sd-wait") && /Hold/.test(el.getAttribute("data-w7u-hold")); }, r.z), "while waiting the row shows the reorder line and a hold hint");
    await p.clock.runFor(700); await p.mouse.move(dst.x + 22, dst.y + dst.height / 2, { steps: 2 });
    await until(p, z => { const el = document.querySelector(`#side [data-proj-drag="${z}"]`); return !!el && el.classList.contains("w6u-sd-in"); }, r.z, 5000);
    ok(await ev(z => document.querySelector(`#side [data-proj-drag="${z}"]`).classList.contains("w6u-sd-in"), r.z), "after the delay the nest outline appears");
    await p.mouse.up(); await p.clock.resume(); await settle(p);
    ok(await ev(r => S.projects[r.y].parentId === r.z, r), "drop after hovering nests it");
    // Convert to project: default follows the keys preset and says so
    const tid = await ev(() => createTask({ title: "Pack list", status: "next", steps: [{ id: "a", text: "Socks", done: false }] }).id);
    await ev(tid => { S.settings.keyPreset = "things"; saveSettings(); openDrawer(tid); ACT["d-to-project"](); }, tid); await settle(p);
    ok(await ev(() => document.querySelector('#modalWrap input[name="expand"]').checked && /Things keys/.test(document.querySelector("#modalWrap .w7u-tpdef").textContent)), "Things keys: on, with the reason shown");
    // the section's redraw comes later than the old fixed 120 ms delay, as on a slow machine: the link must wait for the control
    await ev(() => { const f = Flows.refreshSettings; window.__w7uRs = f; Flows.refreshSettings = () => setTimeout(f, 400); });
    await p.click('#modalWrap [data-act="w7u-tp-set"]');
    await p.waitForFunction(() => document.querySelector('#viewBody select[data-k="toProjExpand"]'), null, { timeout: 5000 }).catch(() => {});
    await ev(() => { Flows.refreshSettings = window.__w7uRs; delete window.__w7uRs; });
    // the link focuses the setting from a timer; then lazy Settings sections arriving redraw the page (each must keep that focus)
    const jumped = () => S.route === "settings/general" && document.activeElement && document.activeElement.dataset.k === "toProjExpand";
    await p.waitForFunction(jumped, null, { timeout: 5000 }).catch(() => {});
    await lazyIdle(p); // every lazy file the page asked for has loaded and redrawn
    await ev(() => window.refreshSettings()); // one more async redraw, as a lazy section arriving late makes
    ok(await ev(jumped), "Change the default jumps to the setting (and keeps it while the page's lazy sections arrive)");
    await ev(tid => { S.settings.keyPreset = "standard"; saveSettings(); openDrawer(tid); ACT["d-to-project"](); }, tid); await settle(p);
    ok(await ev(() => !document.querySelector('#modalWrap input[name="expand"]').checked && /Mindwtr/.test(document.querySelector("#modalWrap .w7u-tpdef").textContent)), "other keys: off, with the reason shown");
  }, { height: 1600 });

  /* W7U-12 Layout at 400 px (light, dark, RTL): pages and dialogs added in waves 5–7 */
  for (const mode of ["light", "dark", "rtl"]) {
    await T("W7U-12-" + mode, async ({ p, ev, ok, go, wait }) => {
      if (mode === "rtl") { await ev(() => { S.settings.language = "ar"; saveSettings(); if (typeof I18n !== "undefined" && I18n.setLang) I18n.setLang("ar"); render(); }); await settle(p); }
      const sx = () => ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const bad = [];
      const id = await ev(() => createTask({ title: "Pay **rent** [link](https://example.com) with a long name that should wrap or cut", status: "next", planned: "2026-11-17T09:00", steps: [{ id: "s1", text: "One", done: false }, { id: "s2", text: "Two", done: false }] }).id);
      const routes = ["inbox", "today", "upcoming", "next", "templates", "filters", "summary", "planner", "timeline", "activity", "calendar", "settings", "settings/general", "settings/appearance", "settings/calendar", "settings/time", "settings/data", "settings/sync", "settings/integrations", "settings/keyboard", "settings/about", "settings/quickadd", "settings/reminders", "settings/focus"];
      for (const r of routes) { await go(r); const x = await sx(); if (x > 1) bad.push(r + ":" + x); }
      await go("calendar"); for (const m of ["month", "week", "day", "schedule"]) { await calMode(ev, wait, m); const x = await sx(); if (x > 1) bad.push("cal-" + m + ":" + x); }
      ok(!bad.length, "no horizontal page scroll on " + (routes.length + 4) + " pages " + JSON.stringify(bad));
      const dlg = async (name, open, sel) => { await go("inbox"); await open(); await settle(p); const r = await ev(sel => { const m = document.querySelector(sel); if (!m) return null; const b = m.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), vw: innerWidth, sx: document.documentElement.scrollWidth - document.documentElement.clientWidth }; }, sel); ok(r && r.l >= 0 && r.r <= r.vw && r.sx <= 1, name + " fits " + JSON.stringify(r)); await ev(() => { if (typeof closeModal === "function") closeModal(); if (typeof closeDrawer === "function") closeDrawer(); W7U.endTour(false); }); };
      await dlg("template gallery dialog", () => ev(() => Lazy.load("gallery").then(() => W7U.galleryModal())), "#modalWrap .modal");
      await dlg("gallery 'use' dialog", () => ev(() => ACT["w7u-gal-use"](null, null, { v: "gallery-move" })), "#modalWrap .modal");
      await dlg("quick tour", () => ev(() => W7U.startTour()), "#w7u-tour-card");
      await dlg("Quick Open", () => ev(() => openQuickOpen()), "#modalWrap .modal");
      await dlg("help", () => ev(() => helpModal()), "#modalWrap .modal");
      await dlg("checklist item menu", async () => { await ev(id => openDrawer(id), id); await settle(p); await p.click('#drawer .w7u-stepmore[data-v="s2"]'); }, "#drawer .w7u-stepmenu");
      await dlg("break card", () => ev(() => { S.settings.sp = Object.assign({}, S.settings.sp, { breakMsg: "You worked ${duration} - stretch!" }); SPX.noBreak = 3600; SPX.breakAlert = true; renderAlerts(); }), ".alert.sp-break");
    }, { width: 400, height: 860, dark: mode === "dark" });
  }

  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
