/* Planning views, boards and reports (views-extra.js (now js/calendar/subscriptions.js, js/projects/project-views.js, js/tasks/row-order.js, js/views/boards.js, js/views/filter-builder.js, js/views/focus-page.js, js/views/logbook-and-badge.js, js/views/planner.js, js/views/reports.js)). Test ids VX-xx are cited in docs/benchmarks/FULL-*.md.
   Run: node app/test/views-extra.smoke.js */
"use strict";
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = []; let browser;
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 860 } }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  if (o.examples !== false) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(200); }
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(200));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
  const mk = f => ev(f => createTask(Object.assign({ status: "next" }, f)).id, f);
  const tk = id => ev(id => S.tasks[id], id);
  const body = () => ev(() => document.querySelector("#viewBody").innerText);
  const drag = async (src, dst, o2 = {}) => { const a = await p.locator(src).first().boundingBox(); await p.locator(dst).first().scrollIntoViewIfNeeded(); const b = await p.locator(dst).first().boundingBox(); const s = await p.locator(src).first().boundingBox() || a;
    await p.mouse.move(s.x + Math.min(60, s.width / 2), s.y + s.height / 2); await p.mouse.down(); await p.mouse.move(s.x + 70, s.y + s.height / 2 + 10, { steps: 4 });
    await p.mouse.move(b.x + (o2.x != null ? o2.x : b.width / 2), b.y + (o2.y != null ? o2.y : Math.min(40, b.height / 2)), { steps: 10 }); await p.mouse.up(); await wait(300); };
  try { await fn({ p, ev, wait, ok, go, rows, mk, tk, body, drag }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const ICS = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:a1", "SUMMARY:Team sync", "DTSTART:20261117T130000", "DTEND:20261117T150000", "END:VEVENT",
  "BEGIN:VEVENT", "UID:w1", "SUMMARY:Weekly review", "DTSTART:20261116T160000", "DTEND:20261116T163000", "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3", "END:VEVENT",
  "BEGIN:VEVENT", "UID:d1", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261119", "DTEND;VALUE=DATE:20261120", "END:VEVENT", "END:VCALENDAR"].join("\r\n");

(async () => {
  browser = await chromium.launch();

  await T("VX-01", async ({ drag, ev, ok, go, rows, mk, wait, p }) => { // Todoist 43: filter popover in Today, Upcoming and project pages
    const pid = await ev(() => createProject({ name: "Filt P" }).id);
    await mk({ title: "Hi today", due: "2026-11-16", priority: 4, assignee: "Ana" }); await mk({ title: "Lo today", due: "2026-11-16", priority: 1 });
    await mk({ title: "Hi later", due: "2026-11-18", priority: 4 }); await mk({ title: "Lo later", due: "2026-11-18", priority: 1 });
    await mk({ title: "P hi", projectId: pid, priority: 4 }); await mk({ title: "P lo", projectId: pid, priority: 1 });
    for (const r of ["today", "upcoming", "project-" + pid]) { await go(r); ok(await ev(() => !!document.querySelector('#viewBody [data-act="fpop"]')), r + ": Filters button"); }
    await go("today"); await p.click('#viewBody [data-act="fpop"]'); await settle(p);
    await p.locator('#viewBody .fpop [data-act="f-prio"][data-v="4"]').click(); await settle(p);
    let r = await rows(); ok(r.includes("Hi today") && !r.includes("Lo today"), "Today: priority filter keeps the urgent task only");
    await ev(() => { filterState("vx-today").prio = []; }); await p.selectOption('#viewBody .fpop select[data-act-change="vx-f-assignee"]', "Ana"); await settle(p);
    r = await rows(); ok(r.includes("Hi today") && !r.includes("Lo today"), "Today: assignee filter");
    await go("upcoming"); await ev(() => { filterState("vx-upcoming").prio = [4]; renderBody(); }); await settle(p);
    r = await rows(); ok(r.includes("Hi later") && !r.includes("Lo later"), "Upcoming honours its own filter");
    await go("project-" + pid); await ev(() => { filterState("vx-project").prio = [4]; renderBody(); }); await settle(p);
    const vis = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].filter(x => !x.hidden).map(x => S.tasks[x.dataset.id].title));
    ok(vis.includes("P hi") && !vis.includes("P lo"), "project page: rows that don't match are hidden");
  });

  await T("VX-02", async ({ drag, ev, ok, go, mk, wait, p, tk }) => { // Todoist 128: board layout for Today and Upcoming
    const a = await mk({ title: "Board A", due: "2026-11-17" }); await mk({ title: "Board today", due: "2026-11-16" });
    await go("today");
    const tg = await ev(() => [...document.querySelectorAll("#viewBody .listbar [data-act]")].map(x => x.dataset.act + ":" + x.textContent.trim()).filter(s => /board/i.test(s)));
    ok(tg.length > 0, "Today offers a Board layout toggle: " + tg.join());
    await p.click('#viewBody [data-act="vx-layout"][data-v="board"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody [data-vx-col]").length >= 1 && [...document.querySelectorAll("#viewBody .vx-card")].some(c => S.tasks[c.dataset.id].title === "Board today")), "Today renders as columns of cards");
    await go("upcoming"); await p.click('#viewBody [data-act="vx-layout"][data-v="board"]'); await settle(p);
    const cols = await ev(() => [...document.querySelectorAll("#viewBody [data-vx-col]")].map(c => c.dataset.vxDay));
    ok(cols.includes("2026-11-17") && cols.includes("2026-11-20"), "Upcoming board: one column per day");
    await drag(`#viewBody [data-vx-card="${a}"]`, '#viewBody [data-vx-col][data-vx-day="2026-11-18"]');
    ok(await ev(id => upcomingDay(S.tasks[id], today()), a) === "2026-11-18", "dragging a card to another day moves it there");
    ok(await ev(() => lpGet("vxLayout:upcoming") === "board"), "the layout choice is remembered per view on this device");
  });

  await T("VX-03", async ({ drag, ev, ok, go, mk, wait, p, tk, body }) => { // SP-P01 / SP-P08 planner
    const tray = await mk({ title: "Tray task", estimate: 60 }); await mk({ title: "Tue task", planned: "2026-11-17", estimate: 120 });
    await go("planner");
    const cols = await ev(() => [...document.querySelectorAll("#viewBody [data-vx-col]")].map(c => c.dataset.vxDay));
    ok(cols[0] === "" && cols[1] === "2026-11-16" && cols.length === 6, "Unplanned tray + 5 side-by-side day columns: " + cols.join(","));
    ok(await ev(() => !!document.querySelector('#viewBody [data-vx-col][data-vx-day=""] [data-vx-card]')), "the tray lists unplanned next actions");
    const b = await body(); ok(/Free time left today/.test(b), "tray shows a free-time line for today");
    ok(/Planned 2h/.test(await ev(() => document.querySelector('#viewBody [data-vx-col][data-vx-day="2026-11-17"] .vx-cap').textContent)), "a day's capacity counts the planned estimates");
    await drag(`#viewBody [data-vx-card="${tray}"]`, '#viewBody [data-vx-col][data-vx-day="2026-11-18"]');
    ok((await tk(tray)).planned === "2026-11-18", "drag from the tray onto a day plans the task for that day");
    ok(await ev(() => !!document.querySelector('#viewBody [data-vx-col][data-vx-day="2026-11-18"] [data-vx-card]')), "…and it shows in that column");
    await p.click('#viewBody [data-act="vx-pl-nav"][data-v="1"]'); await wait();
    ok(await ev(() => document.querySelector("#viewBody [data-vx-col]:nth-child(2)").dataset.vxDay) === "2026-11-21", "› shows the next days");
    await go("calendar"); await ev(() => ACT["tc-mode"]({ dataset: { v: "day" } }, {}, { v: "day" })); await wait(300);
    ok(/free time|time left/i.test(await body()), "Calendar Day view: the Plan panel shows the free time left");
  });

  await T("VX-04", async ({ drag, ev, ok, go, mk, wait, p, tk }) => { // SP-P12 / SP-B06 keyboard on cards
    await ev(() => { S.settings.keyPreset = "superprod"; saveSettings(); });
    const a = await mk({ title: "Key A", planned: "2026-11-17" }); await mk({ title: "Key B", planned: "2026-11-17" }); await mk({ title: "Key C", planned: "2026-11-18" });
    await go("planner"); await ev(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("j"); await wait();
    ok(await ev(() => !!document.activeElement.closest("[data-board-card]")), "J focuses the first card");
    await ev(id => document.querySelector(`[data-board-card="${id}"]`).focus(), a);
    await p.keyboard.press("ArrowDown"); await wait();
    ok(await ev(() => S.tasks[document.activeElement.dataset.boardCard].title) === "Key B", "↓ moves to the next card in the column");
    await p.keyboard.press("ArrowRight"); await wait();
    ok(await ev(() => S.tasks[document.activeElement.dataset.boardCard].title) === "Key C", "→ moves to the next column");
    await ev(id => document.querySelector(`[data-board-card="${id}"]`).focus(), a);
    await p.keyboard.press("Control+Shift+ArrowRight"); await wait(300);
    ok((await tk(a)).planned === "2026-11-18", "Ctrl+Shift+→ moves the card a day later");
    ok(await ev(id => document.activeElement && document.activeElement.dataset.boardCard === id, a), "focus stays on the moved card");
    await p.keyboard.press("Control+Shift+ArrowLeft"); await wait(300);
    ok((await tk(a)).planned === "2026-11-17", "Ctrl+Shift+← moves it back");
    // rule-based board (SP)
    await go("boards"); await p.locator("#viewBody button", { hasText: /Kanban/ }).first().click(); await wait(300);
    await ev(() => { const b = S.settings.boards[S.settings.boards.length - 1]; b.panels[0].done = "any"; b.panels[0].includeTags = []; saveSettings(); }); await wait();
    await ev(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("j"); await wait();
    ok(await ev(() => !!(document.activeElement && document.activeElement.closest(".board-card, .kb-card, [data-board-card]"))), "board page: J focuses a card");
    await p.keyboard.press(" "); await wait(200);
    ok(await ev(() => !!S.openId), "Space opens the focused card");
    await ev(() => { closeDrawer(); S.settings.keyPreset = "standard"; saveSettings(); }); await wait();
    await ev(() => document.querySelector("#viewBody [data-board-card]").focus()); await p.keyboard.press("Enter"); await wait(200);
    ok(await ev(() => !!S.openId), "Enter opens it (Standard keys)");
  });

  await T("VX-05", async ({ drag, ev, ok, go, mk, wait, p, body }) => { // SP-P11 / Things 6: iCal subscriptions
    await go("settings/calendar");
    ok(/iCal URL/.test(await body()) && /Subscribe/.test(await body()), "Settings → Calendar: subscribe by iCal URL");
    await p.fill('#viewBody form[data-form="vx-ics-add"] input[name="url"]', "https://calendar.example.com/feed.ics"); await p.click('#viewBody form[data-form="vx-ics-add"] button[type="submit"]'); await wait(600);
    ok(await ev(() => { const f = S.settings.vxIcs[0]; const c = JSON.parse(localStorage.getItem("trellis-vx-ics-v1") || "{}")[f.id]; return !!(c && c.error); }), "a feed the browser can't fetch keeps a readable error instead of failing");
    ok(/Import \.ics file/.test(await body()), "an .ics file import is offered for when the URL can't be fetched");
    const before = await ev(() => VX.dayCapacity("2026-11-17").free);
    await ev(ics => VX.addFeedText("Work cal", ics), ICS); await wait(300);
    const after = await ev(() => VX.dayCapacity("2026-11-17"));
    ok(before - after.free === 120 && after.events === 120, `a 2-hour event takes 2h of capacity (${before} → ${after.free})`);
    const weekly = await ev(ics => VX.expandICS(VX.parseICS(ics), "2026-11-01", "2026-12-31", "x").filter(e => e.title === "Weekly review").map(e => e.start), ICS);
    ok(weekly.join() === "2026-11-16T16:00,2026-11-23T16:00,2026-11-30T16:00", "weekly RRULE with COUNT expands: " + weekly.join());
    await go("upcoming"); ok(/Team sync/.test(await body()) && /Holiday/.test(await body()), "events show read-only in Upcoming");
    await go("today"); ok(/Weekly review/.test(await body()), "and in Today");
    await go("planner"); ok(await ev(() => /Team sync/.test(document.querySelector('[data-vx-col][data-vx-day="2026-11-17"]').innerText)), "and in the Planner's day column");
    await go("calendar"); await ev(() => { S.ui.calMode = "week"; S.ui.calDay = "2026-11-17"; render(); }); await wait(300);
    ok(/Team sync/.test(await body()), "and in the Calendar");
    const cap = await ev(() => { const el = [...document.querySelectorAll(".tc-cap")].find(x => /2h in calendar events/.test(x.title)); return el ? el.title : ""; });
    ok(/2h in calendar events/.test(cap), "calendar capacity subtracts event time: " + cap);
  });

  await T("VX-06", async ({ drag, ev, ok, go, mk, wait, p, body }) => { // SP-B04 / SP-B05 board rules, list layout, save as view
    await go("boards"); await p.locator("#viewBody button", { hasText: /Kanban/ }).first().click(); await wait(300);
    const h = await ev(() => document.querySelector("#viewBody").innerHTML.toLowerCase());
    ok(/time spent above/.test(h) && /estimate above/.test(h) && /parent only/.test(h) && /backlog/.test(h) && /due date/.test(h), "board panels offer estimate, time spent, due, backlog and parent-only rules");
    const bid = await ev(() => S.settings.boards[S.settings.boards.length - 1].id);
    const big = await mk({ title: "Big est", estimate: 120, tags: ["in-progress"] }); const small = await mk({ title: "Small est", estimate: 10, tags: ["in-progress"] });
    const kid = await mk({ title: "Kid est", estimate: 120, tags: ["in-progress"] }); await ev(([a, b]) => relateTasks(a, b, "subtask"), [big, kid]);
    await go("board-" + bid);
    const pIdx = await ev(() => { const b = S.settings.boards[S.settings.boards.length - 1]; return b.panels.findIndex(p => (p.includeTags || []).includes("in-progress")); });
    ok(pIdx >= 0, "kanban preset has an In progress panel");
    await ev(i => { const el = document.querySelectorAll(".vx-rules-p")[i].querySelector('[data-k="estMin"]'); el.value = "60"; el.dispatchEvent(new Event("change", { bubbles: true })); }, pIdx); await settle(p);
    await ev(i => { const el = document.querySelectorAll(".vx-rules-p")[i].querySelector('[data-k="parentOnly"]'); el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); }, pIdx); await settle(p);
    const inPanel = await ev(i => { const b = S.settings.boards[S.settings.boards.length - 1]; const pid = b.panels[i].id; return [...document.querySelectorAll(`[data-sp-panel="${pid}"] [data-sp-card]`)].map(c => S.tasks[c.dataset.spCard].title); }, pIdx);
    ok(inPanel.includes("Big est") && !inPanel.includes("Small est") && !inPanel.includes("Kid est"), "estimate-above and parent-only rules filter the panel: " + inPanel.join());
    await p.click('#viewBody [data-act="vx-b-layout"][data-v="list"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .vx-lrow .group").length >= 2 && !document.querySelector("#viewBody .sp-board")), "List layout shows panels as sections of rows");
    await go("boards"); ok(/list layout/i.test(await body()) && /Save as view/.test(await body()), "Boards page explains list layout and Save as view");
    // Save as view from Today's filters
    await mk({ title: "Urgent today", due: "2026-11-16", priority: 4 }); await go("today");
    await ev(() => { filterState("vx-today").prio = [4]; S.ui.fpop = "vx-today"; renderBody(); }); await settle(p);
    await p.click('#viewBody [data-act="vx-save-view"]'); await wait(300);
    const b = await ev(() => S.settings.boards[S.settings.boards.length - 1]);
    ok(b.layout === "list" && b.panels[0].priority === 4 && b.panels[0].dueRange === "today", "Save as view makes a list-layout board from the filters");
    ok(/Urgent today/.test(await body()), "…which lists the matching task");
  });

  await T("VX-07", async ({ drag, ev, ok, go, mk, wait, p, body }) => { // SP-FD09/10/11, SP-W06, TickTick 24
    await ev(() => Lazy.load("reports")); // the "reports" Lazy group (js/views/boards.js)
    await ev(() => { S.settings.metrics = { "2026-11-14": { impact: 2, energy: 1 }, "2026-11-15": { impact: 4, energy: 3 } }; saveSettings(); });
    await go("progress");
    ok(await ev(() => document.querySelectorAll('#viewBody svg[role="img"]').length === 2), "Progress has impact and energy trend charts (SVG, role=img)");
    ok(/Impact trend/.test(await body()) && /average 3\.0 of 4/.test(await body()), "charts are titled and summarised in text");
    ok(await ev(() => document.querySelectorAll("#viewBody .vx-tbl tbody tr").length === 2), "a table view of the same data");
    // summary report
    const pid = await ev(() => createProject({ name: "Home" }).id);
    const a = await mk({ title: "Fixed sink", projectId: pid }); const b = await mk({ title: "Sent invoice" });
    await ev(([a, b]) => { completeTask(a); completeTask(b); }, [a, b]); await settle(p);
    await go("summary");
    let txt = await ev(() => document.querySelector("#vxSumOut").value);
    ok(/2 tasks completed/.test(txt) && /Home \(1\)\n- Fixed sink/.test(txt) && /No list \(1\)\n- Sent invoice/.test(txt), "summary groups completed work by list");
    await p.selectOption('#viewBody select[data-k="group"]', "date"); await settle(p);
    txt = await ev(() => document.querySelector("#vxSumOut").value);
    ok(/Monday \(2\)/.test(txt), "…or by date");
    await ev(() => { window.__copied = null; navigator.clipboard.writeText = s => { window.__copied = s; return Promise.resolve(); }; });
    await ev(() => document.querySelector('#viewBody [data-act="vx-sum-copy"]').click()); await settle(p);
    ok(await ev(() => /Summary:/.test(window.__copied || "")), "Copy puts the report on the clipboard");
    // worklog share + per-row export
    await ev(() => closeModal()); await mk({ title: "W", tsd: { "2026-11-16": 3600 } }); await go("worklog");
    ok(/share/i.test(await ev(() => document.querySelector("#viewHead").innerText)), "Worklog header has Share summary");
    ok(await ev(() => document.querySelectorAll('#viewBody [data-act="vx-wl-export"]').length >= 2), "month and week rows have Export buttons");
    await p.locator('#viewBody [data-act="vx-wl-export"]').first().click(); await wait(300);
    ok(await ev(() => !document.querySelector("#modalWrap").hidden && S.ui.spEx.from === "2026-11-01" && S.ui.spEx.to === "2026-11-30"), "a month row's Export opens the export for that month");
    await ev(() => closeModal());
    // celebration
    await go("finish-day");
    ok(/confetti/i.test(await ev(() => document.querySelector("#viewBody").innerHTML)), "Finish day has a celebration option");
    await p.click('#viewBody [data-act="sp-fd-save"]'); await wait(300);
    ok(await ev(() => VX.celebrations) === 1, "Save and go home celebrates");
    await ev(() => { S.settings.vxCelebrate = false; }); await go("finish-day"); await p.click('#viewBody [data-act="sp-fd-save"]'); await wait(300);
    ok(await ev(() => VX.celebrations) === 1, "…unless it is turned off");
  });

  await T("VX-08", async ({ drag, ev, ok, go, mk, wait, p, tk }) => { // SP-F10, SP-F07, SP-TT14, SP-TT15
    const a = await mk({ title: "FT", notes: "UNIQUE-NOTE-XYZ" }); await ev(a => { S.ui.focusTask = a; }, a); await go("focus");
    ok(await ev(() => [...document.querySelectorAll("#viewBody textarea")].some(e => /UNIQUE-NOTE-XYZ/.test(e.value))), "focus page shows the linked task's notes in an editable box");
    await p.fill("#vxFocusNotes", "Edited in focus"); await wait(900);
    ok((await tk(a)).notes === "Edited in focus", "typing there saves the task's notes");
    ok(await ev(() => /tick/i.test(document.querySelector("#viewBody").innerHTML) && /ambient/i.test(document.querySelector("#viewBody").innerHTML)), "ticking and ambient sounds are offered");
    await p.selectOption('#viewBody select[data-k="kind"]', "tick"); await p.click('#viewBody [data-act="vx-snd-play"]'); await settle(p);
    ok(await ev(() => VX.sound) === "tick", "Play now starts the ticking sound (WebAudio)");
    await p.click('#viewBody [data-act="vx-snd-play"]'); await settle(p); ok(await ev(() => VX.sound) === null, "…and stops it");
    // tracking off
    await go("next"); const hadPlay = await ev(() => document.querySelectorAll('#viewBody [data-act="sp-play"]').length);
    await ev(() => { S.settings.timeTracking = false; saveSettings(); render(); }); await settle(p);
    ok(hadPlay > 0 && await ev(() => document.querySelectorAll('#viewBody [data-act="sp-play"]').length) === 0, "time tracking off removes the play buttons");
    await ev(id => spStart(id), a); ok(await ev(() => !S.settings.tracking), "…and tracking can't start");
    await ev(() => { S.settings.timeTracking = true; S.settings.dominaMode = { on: true, every: 5, text: "Now: ${title}" }; saveSettings(); });
    await ev(id => spStart(id), a); await settle(p);
    ok(await ev(() => VX.dominaTick(Date.now())) && await ev(() => VX.spoken[VX.spoken.length - 1]) === "Now: FT", "Domina mode speaks the tracked task");
    ok(await ev(() => !VX.dominaTick(Date.now() + 60000)) && await ev(() => VX.dominaTick(Date.now() + 6 * 60000)), "…again after the chosen interval");
  });

  await T("VX-09", async ({ drag, ev, ok, go, mk, wait, p, tk }) => { // Todoist 54: calendar layout in a project
    const pid = await ev(() => createProject({ name: "Cal P" }).id);
    const a = await mk({ title: "Dated", projectId: pid, due: "2026-11-20" }); const u = await mk({ title: "Undated", projectId: pid });
    await go("project-" + pid);
    const kinds = await ev(() => [...document.querySelectorAll("#viewHead [data-act], #viewBody [data-act]")].filter(x => /pj-view|pj-kind|view/.test(x.dataset.act)).map(x => x.textContent.trim()));
    ok(kinds.some(k => /calendar/i.test(k)), "project page offers a Calendar layout: " + kinds.join("|"));
    await p.click('#viewBody [data-act="vx-add-view"][data-v="calendar"]'); await wait(300);
    ok(await ev(() => /Calendar/.test(document.querySelector("#viewHead").innerText)), "the Calendar view becomes a tab");
    ok(await ev(id => !!document.querySelector(`[data-vx-day="2026-11-20"] [data-vx-card="${id}"]`), a), "dated task shows on its day");
    ok(await ev(id => !!document.querySelector(`[data-vx-day=""] [data-vx-card="${id}"]`), u), "undated task shows under No date");
    await drag(`[data-vx-card="${u}"]`, '[data-vx-day="2026-11-24"]');
    ok((await tk(u)).planned === "2026-11-24", "drag onto a day plans it");
    await ev(() => ACT["pj-views"]()); await settle(p);
    ok(await ev(() => !!document.querySelector('#modalWrap select[name="kind"] option[value="calendar"]')), "Views → Add a view offers Calendar");
  });

  await T("VX-10", async ({ drag, ev, ok, go, mk, wait, p, tk, body }) => { // TickTick 12 / 42: note lists, convert task <-> note
    ok(await ev(() => Object.keys(ACT).filter(k => /note-?list|to-?note/i.test(k)).length >= 2), "note-list and convert actions exist");
    await go("projects"); await p.click('#viewHead [data-act="new-note-list"]'); await wait(300);
    const pid = await ev(() => S.route.slice(8)); ok(await ev(id => S.projects[id].noteList, pid), "New note list creates a note list");
    await p.fill("#qa", "Gift ideas"); await p.keyboard.press("Enter"); await wait(300);
    const n1 = await ev(() => Object.values(S.tasks).find(t => t.title === "Gift ideas"));
    ok(n1 && n1.note && n1.status === "reference" && n1.projectId === pid, "adding in a note list makes a note (not an action)");
    ok(await ev(() => !!document.querySelector("#viewBody .vx-note")), "note list shows note cards");
    const t = await mk({ title: "Turn me", status: "next" });
    await ev(id => ACT["task-to-note"](null, null, { id }), t); ok((await tk(t)).note && (await tk(t)).status === "reference", "Convert to note");
    await go("next"); ok(!(await body()).includes("Turn me"), "a note leaves Next Actions");
    await ev(id => ACT["note-to-task"](null, null, { id }), t); ok(!(await tk(t)).note && (await tk(t)).status === "next", "Convert to task");
  });

  await T("VX-11", async ({ drag, ev, ok, go, mk, wait, p, rows }) => { // Todoist 125 drag reorder in every list; TickTick 39 pin
    await mk({ title: "Ord A", status: "inbox" }); await mk({ title: "Ord B", status: "inbox" }); await mk({ title: "Ord C", status: "inbox" });
    await go("inbox"); const o0 = (await rows()).filter(x => /^Ord/.test(x));
    const id = t => ev(t => Object.values(S.tasks).find(x => x.title === t).id, t);
    const c = await id("Ord C"), a = await id("Ord A");
    await drag(`#viewBody .row[data-id="${c}"]`, `#viewBody .row[data-id="${a}"]`, { x: 20, y: 2 });
    const o1 = (await rows()).filter(x => /^Ord/.test(x));
    ok(o0.join() === "Ord A,Ord B,Ord C" && o1.join() === "Ord C,Ord A,Ord B", `drag reorders the Inbox: ${o0} → ${o1}`);
    await go("next"); await go("inbox"); ok((await rows()).filter(x => /^Ord/.test(x)).join() === "Ord C,Ord A,Ord B", "the order is kept");
    // pin
    ok(await ev(() => Object.keys(ACT).some(k => /pin-task/.test(k))), "pin-task action exists");
    const b = await id("Ord B"); await ev(id => ACT["pin-task"](null, null, { id }), b); await settle(p);
    ok((await rows())[0] === "Ord B", "a pinned task moves to the top of its list");
    await ev(id => updateTask(id, { status: "next" }), b); await go("next"); ok(await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); return r && r.parentElement.querySelector(".row[data-id]") === r; }, b), "…in other lists too");
    await ev(id => openDrawer(id), b); await settle(p); ok(await ev(() => /Unpin/.test(document.querySelector("#drawer").innerText)), "details panel has Unpin");
  });

  await T("VX-12", async ({ drag, ev, ok, go, wait, p }) => { // VK-V22 drag Kanban bucket headers
    const pid = await ev(() => { const pr = createProject({ name: "KB" }); return pr.id; }); await go("project-" + pid);
    await ev(id => { const p = S.projects[id]; const v = p.views.find(x => x.kind === "kanban"); p.viewId = v.id; saveProject(p); headKey = null; render(); }, pid); await wait(300);
    const names = () => ev(() => [...document.querySelectorAll("#viewBody .kb-col[data-bucket]:not(.kb-new) .kb-name")].map(x => x.textContent.trim()));
    const n0 = await names(); ok(await ev(() => [...document.querySelectorAll("#viewBody .kb-col .kb-h")].some(h => h.getAttribute("draggable") === "true")), "bucket headers are draggable");
    await drag("#viewBody .kb-col[data-bucket] .kb-h", "#viewBody .kb-col[data-bucket]:not(.kb-new):nth-child(3)", { x: 250, y: 40 });
    const n1 = await names(); ok(n1[n1.length - 1] === n0[0] && n1.length === n0.length, `dragging the first header past the last column moves it: ${n0} → ${n1}`);
  });

  await T("VX-13", async ({ drag, ev, ok, wait, p, mk }) => { // VK-T14 attachment previews
    const a = await ev(() => createTask({ title: "Media", status: "next", attachments: [{ id: "i1", name: "a.png", type: "image/png", size: 70, data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" }, { id: "v1", name: "v.mp4", type: "video/mp4", size: 10, data: "data:video/mp4;base64,AAAA" }, { id: "p1", name: "d.pdf", type: "application/pdf", size: 10, data: "data:application/pdf;base64,AAAA" }] }).id);
    await ev(id => openDrawer(id), a); await wait(300);
    const r = await ev(() => ({ video: document.querySelectorAll("#drawer video").length, pdf: document.querySelectorAll("#drawer iframe, #drawer embed, #drawer object").length }));
    ok(r.video === 1 && r.pdf === 1, "video player and inline PDF preview: " + JSON.stringify(r));
    await p.click("#drawer .file img"); await settle(p);
    ok(await ev(() => !document.querySelector("#modalWrap").hidden && !!document.querySelector("#vxLbImg")), "clicking an image opens a zoom view");
    await p.click('#modalWrap [data-act="vx-zoom-step"][data-v="1"]'); ok(await ev(() => document.querySelector("#vxLbImg").style.width === "150%"), "Zoom in enlarges it");
  });

  await T("VX-14", async ({ drag, ev, ok, go, wait, p, mk }) => { // TickTick 28 point-and-click filter builder
    await mk({ title: "Urgent one", priority: 4 }); await mk({ title: "Calm one", priority: 1 });
    await ev(() => ACT["new-filter"]()); await settle(p);
    ok(await ev(() => document.querySelectorAll("#modalWrap select").length >= 2), "New saved filter dialog has dropdowns to build the filter");
    await p.click("#modalWrap [data-vx-fbadd]"); await settle(p);
    await p.selectOption('#modalWrap select[data-vx-fb="op"][data-i="1"]', ">="); await p.selectOption('#modalWrap select[data-vx-fb="v"][data-i="1"]', "4"); await settle(p);
    ok(await ev(() => document.querySelector('#modalWrap textarea[name="query"]').value) === "done = false && priority >= 4", "choices write the query");
    await p.selectOption('#modalWrap select[data-vx-fb="f"][data-i="1"]', "dueDate"); await settle(p);
    ok(/^done = false && dueDate < now\/d$/.test(await ev(() => document.querySelector('#modalWrap textarea[name="query"]').value)), "changing the field resets the condition");
    ok(await ev(() => /matching task/.test(document.querySelector("#modalWrap [data-pj-fq-out]").textContent)), "the query is valid");
    await p.selectOption('#modalWrap select[data-vx-fb="f"][data-i="1"]', "priority"); await p.selectOption('#modalWrap select[data-vx-fb="v"][data-i="1"]', "4");
    await p.fill('#modalWrap input[name="name"]', "Built"); await ev(() => document.querySelector('#modalWrap form').requestSubmit()); await wait(300);
    const f = await ev(() => S.settings.filters.find(x => x.name === "Built")); ok(f && /priority >= 4/.test(f.query), "saving keeps the built query");
    await go("filter-" + f.id); const t = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/Urgent one/.test(t) && !/Calm one/.test(t), "the saved filter lists matching tasks");
    await ev(() => ACT["edit-filter"]({ dataset: {} })); await settle(p);
    ok(await ev(() => document.querySelectorAll("#modalWrap .vx-fb-row").length) === 2, "editing reads the query back into the builder");
  });

  await T("VX-15", async ({ drag, ev, ok, go, mk, wait, p, rows }) => { // Things 61 logbook timing, Things 11 badge
    await ev(() => { S.settings.logbookMove = "daily"; saveSettings(); });
    const a = await mk({ title: "Just finished" }); await go("next");
    await p.click(`#viewBody .row[data-id="${a}"] [data-act="toggle"]`); await wait(400);
    ok((await rows()).includes("Just finished"), "daily: a completed item stays in the list until the end of the day");
    ok(await ev(() => /moves to the Logbook tonight/.test(document.querySelector("#viewBody").innerText)), "…under a heading that says so");
    await p.clock.setSystemTime(new Date("2026-11-17T09:00:00")); await ev(() => render()); await wait(300);
    ok(!(await rows()).includes("Just finished"), "the next day it has moved to the Logbook");
    await ev(() => { S.settings.logbookMove = "manual"; saveSettings(); }); const b = await mk({ title: "Manual one" }); await go("next");
    await p.click(`#viewBody .row[data-id="${b}"] [data-act="toggle"]`); await wait(300);
    ok((await rows()).includes("Manual one"), "manual: stays");
    await p.click('#viewBody [data-act="vx-logbook-now"]'); await settle(p); ok(!(await rows()).includes("Manual one"), "Move to Logbook clears it");
    await ev(() => { window.__badge = []; navigator.setAppBadge = n => { window.__badge.push(n); return Promise.resolve(); }; createTask({ title: "Due now", status: "next", due: today() }); render(); });
    await p.clock.runFor(65000); await wait(300);
    const bd = await ev(() => window.__badge); ok(bd.length > 0 && bd[bd.length - 1] >= 1, "the app badge shows the Today count: " + bd.join());
    await ev(() => { S.settings.badgeCount = "off"; navigator.clearAppBadge = () => { window.__cleared = true; return Promise.resolve(); }; VX.updateBadge(true); });
    ok(await ev(() => window.__cleared === true), "Off clears the badge");
  });

  await T("VX-16", async ({ drag, ev, ok, go, mk, wait }) => { // layout at phone width, dark theme
    await mk({ title: "Phone card", planned: "2026-11-17" });
    await ev(() => { document.documentElement.dataset.theme = "dark"; });
    for (const r of ["planner", "summary", "progress"]) { await go(r); ok(await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1), r + ": no horizontal page scroll at 400px"); }
  }, { width: 400 });

  await browser.close();
  if (fails.length) { console.log(`\n${fails.length} failed:\n` + fails.join("\n")); process.exit(1); }
  console.log(`\n${n} checks passed`);
})();
