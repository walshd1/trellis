/* Todoist / Microsoft To Do / TickTick gap closers (js/tasks/todoist-ticktick-extras.js, js/core/parse.js todoistAtom + ticktick mode).
   Test ids TT-xx are cited in docs/benchmarks/FULL-TODOIST.md, FULL-MSTODO.md and FULL-TICKTICK.md.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/todo-tt.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const assert = require("assert");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 860 }, colorScheme: o.dark ? "dark" : "light" }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  if (o.examples !== false) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(200); }
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  await p.evaluate(() => { TTX.noNav = true; });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ev, wait, ok, go }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const titles = ev => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
const noHScroll = ev => ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  /* TT-00 Filter atoms in Node (parse.js): Todoist ##project, /section, before/after, subtask, assigned, created, lists */
  {
    const { Filter, QuickAdd } = require("../js/core/parse.js");
    const now = new Date(2026, 10, 16, 10, 0);
    const projects = { w: { name: "Work" }, m: { name: "Meetings", parentId: "w" }, h: { name: "Home" } };
    const sections = { s1: "Errands", s2: "Admin" };
    const tasks = [
      { id: 1, title: "a", status: "next", projectId: "w", due: "2026-11-15", sectionId: "s1", createdAt: +new Date(2026, 10, 1) },
      { id: 2, title: "b", status: "next", projectId: "m", planned: "2026-11-16", relations: [{ kind: "parenttask", taskId: 1 }], assignee: "Jim", createdAt: +new Date(2026, 10, 15) },
      { id: 3, title: "c", status: "inbox", due: "2026-11-20T15:00", recurrence: { freq: "day", interval: 1 } },
      { id: 4, title: "d", status: "next", projectId: "h", sectionId: "s2", priority: 4 },
    ];
    const run = q => { const c = Filter.compile(q, { now, projects, sections, mode: "todoist" }); assert.deepStrictEqual(c.errors, [], q + " → " + c.errors); return tasks.filter(c.test).map(t => t.id).join(","); };
    const exp = { "##work": "1,2", "#work": "1", "/errands": "1", "/*": "1,4", "!/*": "2,3", "/ad*": "4", "today, overdue": "1,2", "date before: nov 18": "1,2", "due before: nov 20 4pm": "1,2,3",
      "due after: today": "3", "deadline before: nov 21": "1,3", "created after: -7 days": "2", "assigned to: me": "1,3,4", "assigned to: jim": "2", "assigned": "2", "subtask": "2", "!subtask": "1,3,4",
      "no time": "1,2", "no labels": "1,2,3,4", "recurring": "3", "no date": "4", "next 7 days": "2,3", "#inbox": "3", "##work & /errands": "1", "p1 & !/*": "" };
    Object.entries(exp).forEach(([q, want]) => { assert.strictEqual(run(q), want, q); n++; });
    const c = Filter.compile("##work, #home", { now, projects, sections, mode: "todoist" });
    assert.ok(c.parts && c.parts.length === 2 && c.parts.map(x => x.query).join("|") === "##work|#home" && tasks.filter(c.parts[1].test).map(t => t.id).join() === "4"); n++;
    assert.ok(Filter.compile("due before: someday soon", { now, projects, mode: "todoist" }).errors.length === 1, "bad date reports an error"); n++;
    assert.ok(!Filter.compile("status:next,waiting", { now, projects }).parts, "Mindwtr comma lists are not split"); n++;
    assert.strictEqual(Filter.dialect("created after: -7 days"), "trellis"); assert.strictEqual(Filter.dialect("assigned to: me"), "trellis"); n += 2;
    // TickTick quick add (row TickTick 2, 4)
    const qp = [{ id: "w", name: "Work", sections: [{ id: "s1", name: "Admin" }] }];
    const r1 = QuickAdd.parse("Call Bob ~Work ^Admin #phone !high tomorrow", { mode: "ticktick", now, projects: qp });
    assert.ok(r1.title === "Call Bob" && r1.projectId === "w" && r1.sectionId === "s1" && r1.tags.join() === "phone" && r1.priority === 3 && r1.due === "2026-11-17", JSON.stringify(r1)); n++;
    const r2 = QuickAdd.parse("Team sync tomorrow 3pm-4pm", { mode: "ticktick", now, projects: qp });
    assert.ok(r2.start === "2026-11-17T15:00" && r2.end === "2026-11-17T16:00" && r2.estimate === 60 && r2.due === "2026-11-17", JSON.stringify(r2)); n++;
    const r3 = QuickAdd.parse("Lunch 11-1pm", { mode: "ticktick", now, projects: qp });
    assert.ok(r3.start === "2026-11-16T11:00" && r3.end === "2026-11-16T13:00", JSON.stringify(r3)); n++;
    assert.strictEqual(QuickAdd.parse("Read 2-3 chapters", { mode: "ticktick", now }).title, "Read 2-3 chapters"); n++;
    console.log("  ok - TT-00: Todoist filter atoms, comma lists and TickTick quick add in Node");
  }

  /* TT-01 Saved filter and search with Todoist extras: /section, ##project, comma lists shown as one group per part */
  await T("TT-01", async ({ p, ev, ok, go, wait }) => {
    await ev(() => {
      S.settings.quickAddMode = "todoist"; saveSettings();
      const k = Object.values(S.projects).find(x => x.name === "Refresh the kitchen"); const buy = k.sections.find(s => (s.title || s.name) === "Buy");
      updateTask(all().find(t => t.title === "Order paint, primer and brushes").id, { sectionId: buy.id });
      const sub = createProject({ name: "Kitchen lights", parentId: k.id }); createTask({ title: "Fit LED strip", projectId: sub.id, status: "next" });
      S.settings.filters.push({ id: "f-tt", name: "Two lists", query: "today, overdue" }); S.settings.filters.push({ id: "f-sec", name: "Buy section", query: "/Buy" }); saveSettings();
    });
    await go("filter-f-tt");
    const groups = await ev(() => [...document.querySelectorAll("#viewBody .group")].map(g => g.querySelector(".group-h .mono").textContent + ":" + [...g.querySelectorAll(".row[data-id]")].map(r => S.tasks[r.dataset.id].title).join("+")));
    ok(groups.length === 2 && /^today:.*Water the plants/.test(groups[0]) && /^overdue:.*Book a dentist/.test(groups[1]), "comma filter shows one group per part: " + JSON.stringify(groups));
    await go("filter-f-sec");
    ok(JSON.stringify((await titles(ev)).sort()) === JSON.stringify(["Order paint, primer and brushes", "Pick up new cabinet handles"]), "/Buy lists the tasks in the Buy section (sections stored as title)");
    await p.fill("#search", "##Refresh the kitchen"); await p.press("#search", "Enter"); await wait(300);
    const t1 = await titles(ev); ok(t1.includes("Fit LED strip") && t1.includes("Measure the cabinet doors") && !t1.includes("Water the plants"), "##project includes sub-projects in search");
    await p.fill("#search", "#Refresh the kitchen"); await p.press("#search", "Enter"); await wait(300);
    ok(!(await titles(ev)).includes("Fit LED strip"), "#project alone leaves sub-projects out");
    await p.fill("#search", "p4 & /Buy, recurring"); await p.press("#search", "Enter"); await wait(300);
    const g2 = await ev(() => [...document.querySelectorAll("#viewBody .group .group-h .mono")].map(x => x.textContent));
    ok(g2.join("|") === "p4 & /Buy|recurring", "search shows comma parts as groups: " + g2.join("|"));
    await p.fill("#search", "due before: next monday"); await p.press("#search", "Enter"); await wait(300);
    const t3 = await titles(ev); ok(t3.includes("Draft the first issue") && t3.includes("Book a dentist check-up") && !t3.includes("Pay the rent"), "due before: <phrase>");
    await p.fill("#search", "subtask"); await p.press("#search", "Enter"); await wait(300);
    ok((await titles(ev)).length === 0, "subtask atom: no subtasks in the example data");
    await ev(() => { const par = all().find(t => t.title === "Outline the newsletter"); const c = createTask({ title: "List sections", status: "next" }); relateTasks(par.id, c.id, "subtask"); });
    await p.fill("#search", "subtask & search: sections"); await p.press("#search", "Enter"); await wait(300);
    ok(JSON.stringify(await titles(ev)) === JSON.stringify(["List sections"]), "subtask atom finds sub-tasks");
  });

  /* TT-02 Todoist words follow the Todoist "date" (planned), @label in Todoist mode, "#Project /Section" with title-only sections */
  await T("TT-02", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); });
    await go("inbox");
    await p.fill("#qa", "Sand the doors today @diy #Refresh /Paint"); await p.press("#qa", "Enter"); await wait(250);
    const t = await ev(() => { const t = all().find(x => x.title === "Sand the doors"); const pj = t && S.projects[t.projectId]; return t && { pj: pj && pj.name, sec: pj && (pj.sections.find(s => s.id === t.sectionId) || {}).title, planned: t.planned, tags: t.tags }; });
    ok(t && t.pj === "Refresh the kitchen" && t.sec === "Paint" && t.planned === "2026-11-16" && t.tags.includes("diy"), "#Project /Section on example (title-only) sections, date as planned: " + JSON.stringify(t));
    const r = await ev(() => ["today", "@diy", "date: today", "no date"].map(q => all().filter(compileFilter(q).test).map(x => x.title)));
    ok(r[0].includes("Sand the doors") && r[0].includes("Water the plants"), "today matches the planned date and due today");
    ok(r[1].length === 1 && r[1][0] === "Sand the doors", "@label finds Todoist-mode labels");
    ok(r[2].includes("Sand the doors"), "date: today");
    ok(!r[3].includes("Sand the doors") && r[3].includes("Measure the cabinet doors"), "no date");
  });

  /* TT-03 Planned smart list (Microsoft To Do): Earlier / Today / Tomorrow / This week / Later */
  await T("TT-03", async ({ p, ev, ok, go }) => {
    await ev(() => { createTask({ title: "Return the drill", due: "2026-11-17", status: "next" }); createTask({ title: "Gift for Sam", planned: "2026-11-21", status: "next" }); createTask({ title: "Renew passport", due: "2027-02-01", status: "next" }); });
    await go("planned");
    const g = await ev(() => [...document.querySelectorAll("#viewBody .group")].map(x => [...x.querySelector(".group-h").childNodes].filter(c => c.nodeType === 3).map(c => c.textContent).join("").trim() + ":" + [...x.querySelectorAll(".row[data-id]")].map(r => S.tasks[r.dataset.id].title).join("+")));
    ok(/^Earlier:.*Book a dentist/.test(g[0]), "Earlier holds overdue tasks: " + g[0]);
    ok(g.some(x => /^Today:.*Water the plants/.test(x)) && g.some(x => /^Tomorrow:Return the drill/.test(x)), "Today and Tomorrow buckets");
    ok(g.some(x => /^This week:.*Draft the first issue.*Gift for Sam|^This week:.*Gift for Sam/.test(x)), "This week (due or planned) " + JSON.stringify(g));
    ok(g.some(x => /^Later:.*Pay the rent.*Renew passport/.test(x)), "Later bucket, in date order");
    ok(await p.locator('#side .nav[data-route="planned"]').count() === 1 || await ev(() => NAV_EXTRA.some(x => x.route === "planned")), "Planned is a sidebar smart list");
    await p.fill("#qa", "Call the plumber"); await p.press("#qa", "Enter"); await p.waitForTimeout(250);
    ok(await ev(() => (all().find(t => t.title === "Call the plumber") || {}).due === "2026-11-16"), "adding in Planned dates the task today");
  });

  /* TT-04 All and Tomorrow smart lists (Microsoft To Do All, TickTick All / Tomorrow) */
  await T("TT-04", async ({ ev, ok, go }) => {
    await ev(() => { createTask({ title: "Buy stamps", due: "2026-11-17", status: "next" }); createTask({ title: "Prep slides", planned: "2026-11-17T09:00", status: "next" }); createTask({ title: "Gym", start: "2026-11-17T18:00", status: "next" }); });
    await go("tomorrow");
    const t = await titles(ev); ok(["Buy stamps", "Prep slides", "Gym"].every(x => t.includes(x)) && !t.includes("Water the plants"), "Tomorrow lists due, planned and starting tomorrow: " + t.join(", "));
    await go("all");
    const g = await ev(() => [...document.querySelectorAll("#viewBody .group .group-h")].map(h => h.textContent.replace(/\d+$/, "").trim()));
    const tl = await titles(ev);
    ok(g[0] === "No project" && g.includes("Refresh the kitchen") && g.includes("Launch the club newsletter"), "All groups open tasks by list: " + g.join(" | "));
    ok(tl.includes("Learn to bake sourdough") && tl.includes("Call the bank about the card fee") && !tl.includes("Cabin Wi-Fi details"), "All includes inbox and someday, not reference");
  });

  /* TT-05 Promote a checklist step to a task (Microsoft To Do) */
  await T("TT-05", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => { const k = Object.values(S.projects).find(x => x.name === "Refresh the kitchen"); const t = createTask({ title: "Plan the party", status: "next", projectId: k.id, steps: [{ id: "s1", text: "Book the hall", done: false }, { id: "s2", text: "Send invites", done: false }] }); return t.id; });
    await ev(id => openDrawer(id), id); await wait(250);
    await p.click('#drawer [data-act="step-promote"][data-v="s1"]'); await wait(250);
    const r = await ev(id => { const t = S.tasks[id]; const n = all().find(x => x.title === "Book the hall"); return { steps: t.steps.map(s => s.text), n: n && { proj: n.projectId === t.projectId, status: n.status } }; }, id);
    ok(r.steps.join() === "Send invites" && r.n && r.n.proj && r.n.status === "next", "the step becomes a task in the same list and leaves the checklist: " + JSON.stringify(r));
  });

  /* TT-06 Drag a task onto My Day / Important in the sidebar (Microsoft To Do) */
  await T("TT-06", async ({ p, ev, ok, go, wait }) => {
    await go("next"); await ev(() => { const h = lpGet("navHidden", []); lpSet("navFolded", Object.assign({}, lpGet("navFolded", {}), { extras: false })); renderSide(); });
    const drop = (rowTitle, route) => ev(([rt, route]) => { const t = all().find(x => x.title === rt); const src = document.querySelector(`#viewBody .row[data-id="${t.id}"]`); const dst = document.querySelector(`#side .nav[data-route="${route}"]`); const dt = new DataTransfer(); const rr = dst.getBoundingClientRect();
      src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rr.left + 5, clientY: rr.top + 5 }));
      dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rr.left + 5, clientY: rr.top + 5 })); src.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt })); }, [rowTitle, route]);
    ok(await p.locator('#side .nav[data-route="myday"]').count() === 1, "My Day is in the sidebar");
    await drop("Measure the cabinet doors", "myday"); await wait(250);
    ok(await ev(() => all().find(t => t.title === "Measure the cabinet doors").myDay === today()), "dropping on My Day adds the task to My Day");
    await drop("Water the plants", "important"); await wait(250);
    ok(await ev(() => all().find(t => t.title === "Water the plants").starred === true), "dropping on Important stars the task");
  });

  /* TT-07 TickTick quick-add style in the app: ~list ^section #tag !priority and a 3pm-4pm range */
  await T("TT-07", async ({ p, ev, ok, go, wait }) => {
    await go("settings/quickadd");
    ok(await p.locator('input[data-k="quickAddMode"][value="ticktick"]').count() === 1, "TickTick is offered in Settings → Quick add");
    await p.locator('input[data-k="quickAddMode"][value="ticktick"]').check(); await wait(200);
    ok(await ev(() => S.settings.quickAddMode === "ticktick"), "choosing it saves the style");
    await go("inbox");
    await p.fill("#qa", "Buy grout ~Refresh the kitchen ^Buy #diy !high tomorrow 3pm-4pm"); await wait(200);
    const chips = await p.textContent("#qaPreview"); ok(/Refresh the kitchen/.test(chips) && /#diy/.test(chips) && /\/Buy/.test(chips), "preview chips: " + chips);
    await p.press("#qa", "Enter"); await wait(250);
    const t = await ev(() => { const t = all().find(x => x.title === "Buy grout"); const pj = S.projects[t.projectId]; return { pj: pj.name, sec: (pj.sections.find(s => s.id === t.sectionId) || {}).title, tags: t.tags, prio: t.priority, start: t.start, end: t.end, due: t.due, est: t.estimate }; });
    ok(t.pj === "Refresh the kitchen" && t.sec === "Buy" && t.tags.includes("diy") && t.prio === 3, "list, section, tag, priority: " + JSON.stringify(t));
    ok(t.start === "2026-11-17T15:00" && t.end === "2026-11-17T16:00" && t.est === 60 && t.due === "2026-11-17", "time range sets start and end");
    await p.click('[data-act="qa-help"]'); await wait(150);
    ok(/~List/.test(await p.textContent("#viewHead")), "quick-add help shows the TickTick symbols");
  });

  /* TT-08 Countdowns (TickTick): days until / since, yearly repeat */
  await T("TT-08", async ({ p, ev, ok, go, wait }) => {
    await go("countdowns");
    const add = async (title, date, yearly) => { await p.fill('[data-form="tt-cd-add"] [name="title"]', title); await p.fill('[data-form="tt-cd-add"] [name="date"]', date); if (yearly) await p.check('[data-form="tt-cd-add"] [name="yearly"]'); await p.click('[data-form="tt-cd-add"] button.primary'); await wait(250); };
    await add("Trip to Lisbon", "2026-11-26"); await add("Started the job", "2026-11-06"); await add("Mum's birthday", "1960-03-02", true);
    const cards = await ev(() => [...document.querySelectorAll(".tt-cd")].map(c => c.querySelector("b").textContent + "|" + c.querySelector(".tt-cd-n").textContent + "|" + c.querySelector(".muted").textContent));
    ok(cards[0].startsWith("Trip to Lisbon|10|10 days left"), "days until: " + cards[0]);
    ok(cards.some(c => c.startsWith("Mum's birthday|106|106 days left") && /every year/.test(c) && /2027/.test(c)), "yearly countdown counts to the next birthday: " + cards.join(" / "));
    ok(cards[cards.length - 1].startsWith("Started the job|10|10 days ago"), "days since a past date, listed last");
    ok(await ev(() => (S.settings.countdowns || []).length === 3), "three countdowns saved");
    await p.click('.tt-cd[data-cd] [data-act="tt-cd-del"]'); await p.click('.tt-cd[data-cd] [data-act="tt-cd-del"]'); await wait(200);
    ok(await ev(() => S.settings.countdowns.length === 2), "two-click delete");
  });

  /* TT-09 Habits: sections, month calendar with stats, back-filling a past day (TickTick) */
  await T("TT-09", async ({ p, ev, ok, go, wait }) => {
    await go("habits");
    await p.click('[data-act="sp-c-new"]'); await wait(150);
    await p.fill('[data-form="sp-c-save"] [name="title"]', "Stretch"); await p.check('[data-form="sp-c-save"] [name="trackStreaks"]');
    ok(await p.locator('[data-form="sp-c-save"] [name="ttSection"]').count() === 1, "the habit form has a Section field");
    await p.selectOption('[data-form="sp-c-save"] [name="ttSection"]', "morning"); await p.click('[data-form="sp-c-save"] button.primary'); await wait(200);
    await ev(() => { const cs = S.settings.counters; cs.push({ id: "h2", title: "Read", type: "click", countOnDay: { "2026-11-14": 1, "2026-11-15": 1 }, streakMin: 1, trackStreaks: true, streakWeekDays: [0, 1, 2, 3, 4, 5, 6], section: "evening" }); saveSettings(); });
    await wait(200);
    const secs = await ev(() => [...document.querySelectorAll(".tt-hsec")].map(h => h.firstChild.textContent));
    ok(secs.join("|") === "Morning|Evening", "habits are grouped by section: " + secs.join("|"));
    ok(await ev(() => S.settings.counters.find(c => c.title === "Stretch").section === "morning"), "section saved on the habit");
    await p.click('[data-act="tt-hcal"][data-v="h2"]'); await wait(200);
    const tiles = await ev(() => [...document.querySelectorAll("#modalWrap .tt-tile")].map(t => t.textContent));
    ok(tiles.some(t => /^2Current streak/.test(t)) && tiles.some(t => /^2\/16Days met/.test(t)), "stats: current streak and days met this month: " + tiles.join(" / "));
    await p.click('#modalWrap [data-act="tt-hday"][data-v="h2|2026-11-13"]'); await wait(200);
    ok(await ev(() => S.settings.counters.find(c => c.id === "h2").countOnDay["2026-11-13"] === 1), "tapping a past day back-fills a check-in");
    const st = await ev(() => TTX.habitStats(S.settings.counters.find(c => c.id === "h2"), "2026-11", "2026-11-16"));
    ok(st.current === 3 && st.best === 3 && st.met === 3 && st.rate === 19 && st.total === 3, "streak, best streak and completion rate update: " + JSON.stringify(st));
    ok(await p.locator('#modalWrap [data-act="tt-hday"][data-v="h2|2026-11-20"]').isDisabled(), "future days can't be checked in");
    await p.click('#modalWrap [data-act="tt-hmon"][data-v="h2|-1"]'); await wait(150);
    ok(/October 2026/.test(await p.textContent("#modalWrap .tt-hnav")), "month navigation");
  });

  /* TT-10 Focus statistics: daily trend chart, per-task split, notes on focus records (TickTick) */
  await T("TT-10", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { const t = all().find(x => x.title === "Draft the first issue"); S.settings.metrics = { "2026-11-16": { focusSessions: [{ start: +new Date("2026-11-16T09:00"), minutes: 25, mode: "pomodoro", taskId: t.id }, { start: +new Date("2026-11-16T09:30"), minutes: 25, mode: "pomodoro", taskId: t.id }] }, "2026-11-14": { focusSessions: [{ start: +new Date("2026-11-14T14:00"), minutes: 50, mode: "flowtime", taskId: null }] }, "2026-10-01": { focusSessions: [{ start: +new Date("2026-10-01T10:00"), minutes: 30, mode: "pomodoro" }] } }; saveSettings(); });
    await go("focus-stats");
    const tiles = await ev(() => [...document.querySelectorAll(".tt-tile")].map(t => t.textContent));
    ok(tiles[0] === "50mToday" && tiles[1] === "2Sessions today" && tiles[2] === "1h 40mLast 7 days" && tiles[4] === "2h 10mAll time", "totals: " + tiles.join(" / "));
    ok(await p.locator(".tt-chart rect.tt-bar").count() === 7, "a bar per day for the last 7 days");
    const by = await ev(() => [...document.querySelectorAll(".tt-dist-r")].map(r => r.textContent));
    ok(/Draft the first issue50m/.test(by[0]) && /No task50m/.test(by[1]), "per-task split: " + by.join(" / "));
    await p.click('[data-act="tt-fs-range"][data-v="month"]'); await wait(250);
    ok(await p.locator(".tt-chart rect.tt-bar").count() === 30, "30-day range");
    await p.click('.tt-rec [data-act="tt-fnote"]'); await wait(150); await p.fill('#modalWrap [name="note"]', "Wrote the intro"); await p.click("#modalWrap button.primary"); await wait(250);
    ok(await ev(() => S.settings.metrics["2026-11-16"].focusSessions.some(s => s.note === "Wrote the intro")) && /Wrote the intro/.test(await p.textContent(".tt-recs")), "a note on a focus record is saved and shown");
  });

  /* TT-11 Pomodoro: long break length and interval, auto-start breaks and the next session (TickTick) */
  await T("TT-11", async ({ p, ev, ok, go, wait }) => {
    await go("settings/time");
    ok(await p.locator('[data-act-change="tt-pomo-set"][data-k="long"]').count() === 1 && await p.locator('[data-act-change="tt-pomo-set"][data-k="autoWork"]').count() === 1, "settings for long break, interval and auto-start");
    await p.fill('[data-act-change="tt-pomo-set"][data-k="long"]', "20"); await p.dispatchEvent('[data-act-change="tt-pomo-set"][data-k="long"]', "change");
    await p.fill('[data-act-change="tt-pomo-set"][data-k="cycles"]', "2"); await p.dispatchEvent('[data-act-change="tt-pomo-set"][data-k="cycles"]', "change");
    await p.check('[data-act-change="tt-pomo-set"][data-k="autoWork"]'); await wait(150);
    ok(await ev(() => S.settings.pomo.long === 20 && S.settings.pomo.cycles === 2 && S.settings.pomo.autoWork === true), "saved");
    await ev(() => { S.settings.pomo.work = 1; S.settings.pomo.brk = 1; saveSettings(); POMO.kind = "pomodoro"; POMO.cycle = 0; pomoRun("work"); });
    await p.clock.runFor(62000); await wait(100);
    ok(await ev(() => POMO.mode === "brk" && POMO.running), "short break starts after the first session");
    await p.clock.runFor(62000); await wait(100);
    ok(await ev(() => POMO.mode === "work" && POMO.running), "the next focus session starts by itself after the break");
    await p.clock.runFor(62000); await wait(100);
    ok(await ev(() => POMO.mode === "long" && POMO.running && Math.round(pomoLen() / 60) === 20), "long break of 20 minutes after 2 sessions");
    await ev(() => { S.settings.pomo.autoBreak = false; saveSettings(); ACT["pomo-reset"](); pomoRun("work"); });
    await p.clock.runFor(62000); await wait(100);
    ok(await ev(() => POMO.mode === "brk" && !POMO.running), "with auto-start breaks off, the break waits for Start");
  });

  /* TT-12 Calendar Year view */
  await T("TT-12", async ({ p, ev, ok, go, wait }) => {
    await go("calendar"); await p.click('[data-act="tc-mode"][data-v="year"]'); await wait(300);
    ok(await p.locator(".tt-ym").count() === 12 && await p.locator(".tt-yd").count() === 365, "twelve months, 365 days");
    ok(/^#calendar-year-2026-11-16/.test(await ev(() => location.hash)) && (await p.textContent(".tc-title")) === "2026", "year in the title and the URL");
    ok(await ev(() => document.querySelector('.tt-yd[data-v="2026-11-19"]').className.includes("lv")) && !(await ev(() => document.querySelector('.tt-yd[data-v="2026-11-19"]').className.includes("lv0"))), "busy days are marked");
    await p.click('[data-act="tc-nav"][data-v="1"]'); await wait(250);
    ok((await p.textContent(".tc-title")) === "2027", "next year");
    await p.click('.tt-yd[data-v="2027-03-02"]'); await wait(250);
    ok(await ev(() => calMode() === "day" && calDay() === "2027-03-02"), "a day opens Day view");
    await ev(() => { location.hash = "#calendar-year-2026-05-01"; }); await wait(400);
    ok(await ev(() => calMode() === "year") && (await p.textContent(".tc-title")) === "2026", "#calendar-year-<date> opens the Year view");
  });

  /* TT-13 Reschedule all overdue tasks from Today (Todoist) */
  await T("TT-13", async ({ p, ev, ok, go, wait }) => {
    await ev(() => createTask({ title: "File receipts", due: "2026-11-10T09:30", status: "next" }));
    await go("today");
    await p.click('.group-h.overdue [data-act="tt-resched"]'); await wait(200);
    await p.click('#modalWrap [data-act="tt-resched-go"][data-v="2026-11-17"]'); await wait(250);
    const r = await ev(() => ["File receipts", "Book a dentist check-up"].map(x => all().find(t => t.title === x).due));
    ok(r[0] === "2026-11-17T09:30" && r[1] === "2026-11-17", "every overdue task moves to tomorrow, keeping its time: " + r);
    ok(await p.locator(".group-h.overdue").count() === 0, "the Overdue group is empty");
  });

  /* TT-14 Drag a task to another day in Upcoming (Todoist) */
  await T("TT-14", async ({ ev, ok, go, wait }) => {
    await ev(() => { createTask({ title: "Plan menu", due: "2026-11-18", status: "next" }); createTask({ title: "Shop", due: "2026-11-20T11:00", status: "next" }); });
    await go("upcoming");
    await ev(() => { const t = all().find(x => x.title === "Shop"); const src = document.querySelector(`#viewBody .row[data-id="${t.id}"]`); const dst = document.querySelector('#viewBody .group[data-tt-day="2026-11-18"]'); const dt = new DataTransfer();
      src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt })); dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); src.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt })); });
    await wait(250);
    ok(await ev(() => all().find(x => x.title === "Shop").due === "2026-11-18T11:00"), "the task moves to the day it was dropped on, keeping its time");
  });

  /* TT-15 Completion sound, auto-add tasks due today to My Day, hide empty smart lists (Microsoft To Do) */
  await T("TT-15", async ({ p, ev, ok, go, wait }) => {
    await go("settings/general");
    for (const k of ["completeSound", "autoMyDay", "hideEmptySmart"]) ok(await p.locator(`[data-act-change="tt-set"][data-k="${k}"]`).count() === 1, "setting " + k);
    await p.check('[data-act-change="tt-set"][data-k="autoMyDay"]'); await wait(200);
    ok(await ev(() => ["Water the plants", "Book a dentist check-up"].every(x => all().find(t => t.title === x).myDay === today())), "tasks due today and overdue join My Day");
    await ev(() => updateTask(all().find(t => t.title === "Water the plants").id, { myDay: null })); await ev(() => TTX.autoMyDay());
    ok(await ev(() => !all().find(t => t.title === "Water the plants").myDay), "a task taken out stays out today");
    const s0 = await ev(() => TTX.sounds);
    await p.check('[data-act-change="tt-set"][data-k="completeSound"]'); await wait(100);
    await ev(() => completeTask(all().find(t => t.title === "Measure the cabinet doors").id)); await wait(100);
    ok(await ev(() => TTX.sounds) >= s0 + 2, "a sound plays when a task is completed");
    await ev(() => { lpSet("navFolded", Object.assign({}, lpGet("navFolded", {}), { extras: false })); renderSide(); });
    ok(await p.locator('#side .nav[data-route="important"]').count() === 1, "Important shown before");
    await p.check('[data-act-change="tt-set"][data-k="hideEmptySmart"]'); await wait(250);
    ok(await p.locator('#side .nav[data-route="important"]').count() === 0 && await p.locator('#side .nav[data-route="myday"]').count() === 1, "empty Important is hidden, My Day (not empty) stays");
  });

  /* TT-16 Reverse sort order (Microsoft To Do) */
  await T("TT-16", async ({ p, ev, ok, go, wait }) => {
    await go("next"); await ev(() => { lpSet("sort:next", "title"); lpSet("group:next", "none"); headKey = null; scheduleRender(); }); await wait(250);
    const a = await titles(ev);
    if (await p.locator('[data-act="ltb-more"]').isVisible()) { await p.click('[data-act="ltb-more"]'); await wait(100); }
    await p.click('[data-act="tt-rev"]'); await wait(250);
    const b = await titles(ev);
    ok(a.length > 3 && JSON.stringify(b) === JSON.stringify(a.slice().reverse()), "reverse flips the chosen sort");
    ok(await ev(() => lpGet("sortRev", {}).next === true), "remembered per list");
  });

  /* TT-17 Print and email a list (Microsoft To Do, Todoist) */
  await T("TT-17", async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => Object.values(S.projects).find(x => x.name === "Refresh the kitchen").id);
    await go("project-" + pid); await wait(200);
    await p.click('[data-act="tt-print"]'); await wait(100);
    ok(await ev(() => TTX.printed === 1), "Print list");
    ok(await ev(() => [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.media && /print/.test(r.media.mediaText)); } catch (e) { return false; } })), "print styles hide the app chrome");
    await p.click('[data-act="tt-mail"]'); await wait(100);
    const url = await ev(() => TTX.opened[TTX.opened.length - 1]);
    ok(/^mailto:\?subject=Refresh%20the%20kitchen&body=/.test(url) && decodeURIComponent(url).includes("[ ] Measure the cabinet doors"), "Email list opens a mail with the tasks");
  });

  /* TT-18 Ambient noise during focus and estimated pomodoros per task (TickTick) */
  await T("TT-18", async ({ p, ev, ok, go, wait }) => {
    await go("settings/time");
    await p.selectOption('[data-act-change="tt-pomo-set"][data-k="noise"]', "rain"); await wait(100);
    await ev(() => { POMO.kind = "pomodoro"; pomoRun("work"); }); await p.clock.runFor(1500); await wait(100);
    ok(await ev(() => TTX.noise() === "rain"), "rain plays while a focus session runs");
    await ev(() => ACT["pomo-reset"]()); await p.clock.runFor(1500); await wait(100);
    ok(await ev(() => TTX.noise() === null), "and stops with the session");
    const id = await ev(() => all().find(t => t.title === "Draft the first issue").id);
    await ev(id => openDrawer(id), id); await wait(250);
    await p.fill('#drawer [data-act-change="tt-pomos"]', "4"); await p.dispatchEvent('#drawer [data-act-change="tt-pomos"]', "change"); await wait(200);
    await ev(id => { S.settings.metrics = { "2026-11-16": { focusSessions: [{ start: Date.now(), minutes: 25, mode: "pomodoro", taskId: id }] } }; saveSettings(); }, id);
    await ev(() => closeDrawer()); await go("blocked"); // the example data blocks it by "Pick a newsletter tool", so it waits in Blocked, not Next
    ok(await ev(id => S.tasks[id].estimatePomos === 4, id) && /1\/4/.test(await p.textContent(`#viewBody .row[data-id="${id}"]`)), "the row shows pomodoros done / estimated");
  });

  /* TT-19 New pages at phone width, dark theme: no horizontal scroll */
  await T("TT-19", async ({ ev, ok, go }) => {
    await ev(() => { S.settings.countdowns = [{ id: "c1", title: "A very long countdown title that should wrap nicely on a phone", date: "2026-12-24" }]; S.settings.metrics = { "2026-11-16": { focusSessions: [{ start: Date.now(), minutes: 25, mode: "pomodoro" }] } }; saveSettings(); });
    for (const r of ["planned", "all", "tomorrow", "countdowns", "focus-stats", "calendar-year-2026-11-16"]) { await go(r); ok(await noHScroll(ev), r + " fits 400px"); }
  }, { width: 400, dark: true });

  /* TT-20 Re-checks of rows fixed in wave 1: saved start view, open a label from Contexts & Tags, project templates keep heading names */
  await T("TT-20", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { S.settings.quickAddMode = "todoist"; S.settings.homeRoute = "today"; saveSettings(); }); await wait(300);
    await p.goto(APP); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await wait(500);
    ok(await ev(() => S.route === "today"), "the saved start view opens when no page is given in the URL");
    await go("contexts"); await p.click('.fl-node [data-do="search"][data-v="#example"]'); await wait(300);
    ok((await titles(ev)).length > 5, "clicking a tag lists its tasks, also in Todoist mode");
    const r = await ev(() => { const k = Object.values(S.projects).find(x => x.name === "Refresh the kitchen"); const tpl = Template.pure.fromProject(k, all().filter(t => t.projectId === k.id), () => []); const out = applyTemplate(tpl, { name: "Kitchen copy" }); return out.project.sections.map(s => s.title); });
    ok(r.join("|") === "Plan|Buy|Paint", "a template of the example project keeps its section names: " + r.join("|"));
  });

  /* TT-21 Todoist "!" reminders, a date typed in words in the details, completing a parent completes its sub-tasks, TickTick special repeats */
  await T("TT-21", async ({ p, ev, ok, go, wait }) => {
    const { QuickAdd } = require("../js/core/parse.js");
    const r = QuickAdd.parse("Call Sam tomorrow 3pm !30 min before", { mode: "todoist", now: new Date(2026, 10, 16, 10, 0) });
    ok(r.title === "Call Sam" && r.reminders.length === 1 && r.reminders[0].at === "2026-11-17T14:30", "Todoist !30 min before: " + JSON.stringify(r.reminders));
    const r2 = QuickAdd.parse("Water plants friday !9am", { mode: "todoist", now: new Date(2026, 10, 16, 10, 0) });
    ok(r2.reminders[0].at === "2026-11-20T09:00", "Todoist !9am on the task's day");
    const id = await ev(() => createTask({ title: "Write the agenda", status: "next" }).id);
    await ev(id => openDrawer(id), id); await wait(250);
    await p.selectOption(`#drawer [data-tt-nlfield="${id}"]`, "due");
    await p.fill('#drawer [data-act-change="tt-nldate"]', "next fri 3pm"); await p.dispatchEvent('#drawer [data-act-change="tt-nldate"]', "change"); await wait(200);
    ok(await ev(id => S.tasks[id].due === "2026-11-20T15:00", id), "typing next fri 3pm in the details sets the due date and time");
    await ev(() => { S.settings.completeSubtasks = true; saveSettings(); const par = createTask({ title: "Move house", status: "next" }); ["Pack books", "Book van"].forEach(x => { const c = createTask({ title: x, status: "next" }); relateTasks(par.id, c.id, "subtask"); }); completeTask(par.id); });
    ok(await ev(() => ["Move house", "Pack books", "Book van"].every(x => isDoneStatus(all().find(t => t.title === x)))), "with the setting on, completing a parent completes its sub-tasks");
    await p.selectOption('#drawer [data-act-change="tt-srep"]', "ebb"); await wait(150);
    await ev(id => completeTask(id), id); await wait(150);
    let n = await ev(() => all().filter(t => t.title === "Write the agenda" && isOpen(t)).map(t => [t.due, t.ttRepeat.stage]));
    ok(n.length === 1 && n[0][0] === "2026-11-17T15:00" && n[0][1] === 1, "forgetting curve: first review the next day " + JSON.stringify(n));
    await ev(() => { completeTask(all().find(t => t.title === "Write the agenda" && isOpen(t)).id); });
    n = await ev(() => all().filter(t => t.title === "Write the agenda" && isOpen(t)).map(t => [t.due, t.ttRepeat.stage]));
    ok(n[0][0] === "2026-11-17T15:00" && n[0][1] === 2, "second review one day later (counted from today in this test)");
    const lid = await ev(() => createTask({ title: "Grandma's birthday", status: "next", due: "2026-02-17", ttRepeat: { kind: "lunar" } }).id);
    await ev(id => completeTask(id), lid); await wait(150);
    const lr = await ev(() => { const f = d => W7Lunar.monthDayKey(d); /* w7d: embedded lunar table (ICU says 2027-02-07; published Lunar New Year is 2027-02-06) */ const t = all().find(t => t.title === "Grandma's birthday" && isOpen(t)); return t && { due: t.due, same: f(t.due) === f("2026-02-17"), gap: diffDays("2026-02-17", t.due) }; });
    ok(lr && lr.same && lr.gap > 330 && lr.gap < 390 && lr.due === "2027-02-06", "lunar yearly: the next copy falls on the same lunar month and day in 2027: " + JSON.stringify(lr));
  });

  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\n${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
