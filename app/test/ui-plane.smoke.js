/* Smoke test for js/plane/plane.js on the real app (local mode). Run: node test/ui-plane.smoke.js */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const assert = require("node:assert");

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/ERR_|Failed to load|net::/.test(m.text())) errs.push(m.text()); });
  const url = "file://" + path.resolve(__dirname, "../index.html");
  const results = [];
  const ok = (name, cond, extra) => { results.push([name, !!cond]); if (!cond) console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); };
  const wait = ms => p.waitForTimeout(ms);
  const nav = async r => { await p.evaluate(r => { location.hash = r; }, r); await wait(200); };
  const ev = (fn, arg) => p.evaluate(fn, arg);

  /* ---- seed local data ---- */
  await p.goto(url); await wait(300);
  await ev(() => {
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10).replace(/^(\d+)-(\d+)-(\d+)$/, (m, y, mo, da) => `${y}-${mo}-${da}`); };
    const ymd = n => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
    const now = Date.now(), old = now - 70 * 864e5;
    const base = (id, f) => Object.assign({ v: 2, id, title: id, notes: "", status: "next", cancelled: false, projectId: null, sectionId: null, areaId: null, contexts: [], tags: [], priority: 0, energy: null, assignee: "", estimate: null, start: null, due: null, end: null, reviewAt: null, relStart: null, recurrence: null, reminders: [], firedKeys: {}, calEvents: {}, steps: [], taskMode: "task", links: [], attachments: [], relations: [], comments: [], buckets: {}, focused: false, starred: false, myDay: null, percent: 0, pushCount: 0, timeSpent: 0, createdAt: now, updatedAt: now, completedAt: null, archivedAt: null, deletedAt: null }, f);
    const proj = (id, name, f) => Object.assign({ v: 2, id, name, color: "#3570C6", areaId: null, parentId: null, notes: "", status: "active", cancelled: false, flow: "parallel", sections: [], views: [{ id: "v-" + id, kind: "list", title: "List", filter: "done = false" }], viewId: "v-" + id, nextNum: 1, createdAt: now }, f);
    const tasks = {};
    [base("Alpha task", { projectId: "p1", tags: ["ui"], priority: 4, due: ymd(3) }), base("Beta task", { projectId: "p1", tags: ["ui", "api"] }),
      base("Old done", { projectId: "p1", status: "done", completedAt: old, updatedAt: old }), base("Old open", { projectId: "p1", updatedAt: old }),
      base("Sprint leftover", { cycleId: "c-past" }), base("Sprint finished", { cycleId: "c-past", status: "done", completedAt: now - 9 * 864e5 }),
      base("Inbox one", { status: "inbox" }), base("Inbox two", { status: "inbox" }), base("Inbox three", { status: "inbox" }),
    ].forEach(t => { t.id = t.title.toLowerCase().replace(/\s+/g, "-"); tasks[t.id] = t; });
    const settings = { schema: 2, cycles: [{ id: "c-past", name: "Sprint 1", start: ymd(-14), end: ymd(-2), projectId: null, archivedAt: null, snapshot: null }, { id: "c-next", name: "Sprint 3", start: ymd(20), end: ymd(30), projectId: null, archivedAt: null, snapshot: null }] };
    localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks, projects: { p1: proj("p1", "Website", { automation: { archiveMonths: 1, closeMonths: 1 } }), p2: proj("p2", "Mobile app") }, settings }));
  });
  await p.reload(); await wait(700);

  /* 5. stale automations ran on load */
  const stale = await ev(() => ({ done: S.tasks["old-done"].status, open: [S.tasks["old-open"].status, S.tasks["old-open"].cancelled], by: (S.tasks["old-open"].activity || []).slice(-1)[0], alpha: S.tasks["alpha-task"].status }));
  ok("5 stale: done task auto-archived", stale.done === "archived", stale);
  ok("5 stale: open task auto-closed by automation", stale.open[0] === "archived" && stale.open[1] === true && stale.by && stale.by.by === "automation", stale);
  ok("5 stale: fresh task untouched", stale.alpha === "next");
  ok("3 cycle: snapshot frozen for completed cycle", await ev(() => !!S.settings.cycles.find(c => c.id === "c-past").snapshot));

  /* 1. project settings button + enable states */
  await nav("project-p1");
  await p.click('#view [data-act="pl-ps"]'); await wait(150);
  ok("5 settings modal sections", await ev(() => ["States", "Estimates", "Automations"].every(h => [...document.querySelectorAll("#modalWrap h3")].some(x => x.textContent === h))));
  ok("5 automation selects reflect project", await p.$eval('#modalWrap [data-k="archiveMonths"]', el => el.value) === "1");
  await p.selectOption('#modalWrap [data-k="closeMonths"]', "6"); await wait(100);
  ok("5 automation change saved", await ev(() => S.projects.p1.automation.closeMonths === 6));
  await p.check('#modalWrap [data-act-change="pl-ps-states"]'); await wait(150);
  const st = await ev(() => S.projects.p1.states.map(s => s.name));
  ok("1 default states created", JSON.stringify(st) === JSON.stringify(["Backlog", "Todo", "In Progress", "Done", "Cancelled"]), st);
  ok("1 existing tasks got states", await ev(() => planeStateOf(S.tasks["alpha-task"]) && planeStateOf(S.tasks["alpha-task"]).group === "unstarted"));
  // add a state in Started
  await p.fill('#modalWrap form[data-form="pl-ps-st-add"]:has(input[value="started"]) input[name="name"]', "In Review");
  await p.press('#modalWrap form[data-form="pl-ps-st-add"]:has(input[value="started"]) input[name="name"]', "Enter"); await wait(150);
  ok("1 state added to group", await ev(() => S.projects.p1.states.some(s => s.name === "In Review" && s.group === "started")));
  // rename
  const reviewId = await ev(() => S.projects.p1.states.find(s => s.name === "In Review").id);
  await p.fill(`#modalWrap input[data-act-change="pl-ps-st-name"][data-v="${reviewId}"]`, "Code review");
  await p.press(`#modalWrap input[data-act-change="pl-ps-st-name"][data-v="${reviewId}"]`, "Tab"); await wait(150);
  ok("1 state renamed", await ev(id => S.projects.p1.states.find(s => s.id === id).name === "Code review", reviewId));
  // estimates: invalid then Fibonacci
  await p.click('#modalWrap [data-act="pl-ps-est-edit"]'); await wait(100);
  await p.fill('#modalWrap .pl-est input[name="values"]', "1, 1"); await p.click('#modalWrap .pl-est button.primary'); await wait(120);
  ok("2 estimate validation error shown", /unique/.test(await p.$eval("#modalWrap .pl-est .pl-err", e => e.textContent)));
  await p.click('#modalWrap [data-act="pl-ps-est-tpl"][data-v="fib"]'); await wait(80);
  await p.click('#modalWrap .pl-est button.primary'); await wait(150);
  ok("2 Fibonacci estimates saved", await ev(() => JSON.stringify(S.projects.p1.estimate) === JSON.stringify({ type: "points", values: [1, 2, 3, 5, 8, 13] })));
  await p.click('#modalWrap [data-act="close-modal"]'); await wait(100);

  /* drawer: state, estimate, cycle, modules, relations, copy */
  await ev(() => openDrawer("alpha-task")); await wait(150);
  const doneId = await ev(() => S.projects.p1.states.find(s => s.name === "Done").id);
  await p.selectOption("#pl-d-state", doneId); await wait(150);
  ok("1 picking Done state completes the task", await ev(() => S.tasks["alpha-task"].status === "done"));
  const bkId = await ev(() => S.projects.p1.states.find(s => s.name === "Backlog").id);
  await p.selectOption("#pl-d-state", bkId); await wait(150);
  ok("1 picking Backlog reopens to Someday", await ev(() => S.tasks["alpha-task"].status === "someday" && S.tasks["alpha-task"].state === S.projects.p1.states.find(s => s.name === "Backlog").id));
  await ev(() => updateTask("alpha-task", { status: "next" })); await wait(80);
  ok("1 reverse sync: status next → unstarted state", await ev(() => planeStateOf(S.tasks["alpha-task"]).name === "Todo"));
  await ev(() => completeTask("alpha-task")); await wait(80);
  ok("1 reverse sync: completeTask → Done state", await ev(() => planeStateOf(S.tasks["alpha-task"]).name === "Done"));
  await ev(() => reopenTask("alpha-task")); await wait(80);
  ok("1 reverse sync: reopen → open state", await ev(() => ["unstarted", "started"].includes(planeGroupOf(S.tasks["alpha-task"]))));
  await ev(() => cancelTask("beta-task")); await wait(80);
  ok("1 reverse sync: cancelTask → Cancelled state", await ev(() => planeStateOf(S.tasks["beta-task"]).group === "cancelled"));
  await ev(() => reopenTask("beta-task"));
  // estimate
  await p.selectOption("#pl-d-pts", { label: "5" }); await wait(120);
  ok("2 points set from drawer", await ev(() => S.tasks["alpha-task"].points === 5));
  // relations dropdown contains new kinds
  const relOpts = await p.$$eval("#d-relkind option", os => os.map(o => o.textContent));
  ok("9 extra relation kinds offered", ["Starts before", "Starts after", "Finishes before", "Finishes after", "Implements", "Implemented by"].every(x => relOpts.includes(x)), relOpts);
  await ev(() => relateTasks("alpha-task", "beta-task", "start_before"));
  ok("9 relation inverse stored", await ev(() => S.tasks["beta-task"].relations.some(r => r.kind === "start_after" && r.taskId === "alpha-task")));
  // copy to project
  await p.selectOption("#pl-d-copy", "p2"); await wait(150);
  const copy = await ev(() => Object.values(S.tasks).find(t => t.projectId === "p2" && t.title === "Alpha task"));
  ok("10 copied to other project with dates cleared", copy && copy.due === null && copy.assignee === "" && copy.relations.some(r => r.kind === "copiedfrom"), copy && { due: copy.due });
  // drawer cycle picker
  await p.selectOption("#pl-d-cycle", "c-next"); await wait(120);
  ok("3 drawer cycle picker sets cycleId", await ev(() => S.tasks["alpha-task"].cycleId === "c-next"));
  // row chips
  await p.keyboard.press("Escape"); await wait(100);
  await nav("project-p1"); await wait(150);
  const chips = await p.$$eval("#viewBody .row .pl-chip", cs => cs.map(c => c.textContent.trim()));
  ok("1/2 row chips show state and points", chips.some(c => /Todo|In Progress|Code review/.test(c)) && chips.includes("5"), chips);

  /* delete a state with tasks → moved to default */
  await ev(() => { const s = S.projects.p1.states.find(x => x.name === "Todo"); S.tasks["alpha-task"].state = s.id; saveTask(S.tasks["alpha-task"]); });
  await nav("project-settings-p1"); await wait(150);
  const todoId = await ev(() => S.projects.p1.states.find(x => x.name === "Todo").id);
  await p.click(`#viewBody [data-act="pl-ps-st-del"][data-v="${todoId}"]`); await wait(100);
  await p.click(`#viewBody [data-act="pl-ps-st-del"][data-v="${todoId}"]`); await wait(150);
  const afterDel = await ev(() => ({ names: S.projects.p1.states.map(s => s.name), st: planeStateOf(S.tasks["alpha-task"]) && planeStateOf(S.tasks["alpha-task"]).name, status: S.tasks["alpha-task"].status }));
  ok("1 deleting a state moves its tasks to the default", !afterDel.names.includes("Todo") && afterDel.st === "Backlog" && afterDel.status === "someday", afterDel);

  /* 3. cycles */
  await nav("focus");
  await p.keyboard.press("g"); await p.keyboard.press("c"); await wait(200);
  ok("7 g c opens cycles", await ev(() => S.route === "cycles"));
  ok("3 cycles grouped by status", await p.$$eval("#viewBody .group-h", hs => hs.map(h => h.textContent)).then(x => x.some(t => /Completed/.test(t)) && x.some(t => /Upcoming/.test(t))));
  await p.click("#viewBody"); await p.keyboard.press("Escape");
  await p.keyboard.press("n"); await p.keyboard.press("c"); await wait(200);
  ok("7 n c opens new-cycle modal", await p.$('#modalWrap form[data-form="pl-cycle"]') !== null);
  const pastStart = await ev(() => S.settings.cycles.find(c => c.id === "c-past").start);
  await p.fill('#modalWrap input[name="name"]', "Clash"); await p.fill('#modalWrap input[name="start"]', pastStart); await p.fill('#modalWrap input[name="end"]', pastStart);
  await p.click("#modalWrap button.primary"); await wait(120);
  ok("3 overlap error", (await p.$eval("#pl-err", e => e.textContent)) === "Cycle dates overlap with another cycle. Clear both dates to save it as a draft instead.");
  const T = await ev(() => today());
  await p.fill('#modalWrap input[name="name"]', "Sprint 2"); await p.fill('#modalWrap input[name="start"]', await ev(() => addDays(today(), -1))); await p.fill('#modalWrap input[name="end"]', await ev(() => addDays(today(), 5)));
  await p.click("#modalWrap button.primary"); await wait(250);
  const cur = await ev(() => S.settings.cycles.find(c => c.name === "Sprint 2"));
  ok("3 cycle created and opened", cur && (await ev(() => S.route)) === "cycle-" + cur.id);
  ok("3 current cycle shows days left", /days? left/.test(await p.$eval("#viewHead .sub", e => e.textContent)));
  await p.fill("#qa", "Cycle quick add task"); await p.press("#qa", "Enter"); await wait(200);
  ok("3 quick add defaults cycleId", await ev(id => Object.values(S.tasks).some(t => t.title === "Cycle quick add task" && t.cycleId === id), cur.id));
  await ev(id => { const t = Object.values(S.tasks).find(t => t.title === "Cycle quick add task"); updateTask(t.id, { priority: 4, tags: ["ui"] }); completeTask("alpha-task"); updateTask("alpha-task", { cycleId: id }); }, cur.id); await wait(450);
  await ev(() => { if (!document.getElementById("modalWrap").hidden) closeModal(); }); // Mindwtr next-action prompt after the project's last next action

  ok("3 burndown chart rendered", await p.$("#viewBody svg.pl-chart polyline.pl-ideal") !== null && await p.$("#viewBody svg.pl-chart polyline.pl-actual") !== null);
  await p.click('#viewBody [data-act="pl-burn"][data-v="points"]').catch(() => {}); await wait(120);
  ok("2/3 points progress text", /points done/.test(await p.$eval("#viewBody .pl-sec", e => e.textContent)));
  ok("3 cycle views + breakdown by assignee, label and state (Plane gap 5, replaces the fixed high-priority and tag lists)", await p.$("#viewBody .plp-an .plp-tabs") !== null && await p.$('#viewBody .pv[data-ok="cycle"]') !== null);
  // completed cycle: transfer
  await nav("cycle-c-past");
  await p.click('#viewBody [data-act="pl-transfer"]'); await wait(120);
  await p.selectOption("#pl-transfer-to", "c-next"); await p.click('#viewBody [data-act="pl-transfer-go"]'); await wait(150);
  ok("3 transfer incomplete tasks", await ev(() => S.tasks["sprint-leftover"].cycleId === "c-next" && S.tasks["sprint-finished"].cycleId === "c-past"));
  await p.click('#viewBody [data-act="pl-cycle-archive"]'); await wait(120);
  ok("3 completed cycle archived", await ev(() => !!S.settings.cycles.find(c => c.id === "c-past").archivedAt));
  // auto rollover
  await ev(() => { S.settings.cycles.find(c => c.id === "c-past").archivedAt = null; const t = S.tasks["sprint-leftover"]; t.cycleId = "c-past"; saveTask(t); S.settings.cycleAutoRollover = true; sweep(); }); await wait(120);
  const roll = await ev(() => ({ c: S.tasks["sprint-leftover"].cycleId, by: S.tasks["sprint-leftover"].activity.slice(-1)[0].by }));
  ok("3 auto-rollover moves unfinished tasks to the next cycle (automation)", roll.c === cur.id && roll.by === "automation", roll);

  /* 4. modules */
  await nav("focus"); await p.keyboard.press("g"); await p.keyboard.press("m"); await wait(200);
  ok("7 g m opens modules", await ev(() => S.route === "modules"));
  await p.keyboard.press("n"); await p.keyboard.press("m"); await wait(150);
  await p.fill('#modalWrap input[name="name"]', "Checkout redesign"); await p.fill('#modalWrap input[name="target"]', await ev(() => addDays(today(), 30)));
  await p.click("#modalWrap button.primary"); await wait(250);
  const mod = await ev(() => S.settings.modules.find(m => m.name === "Checkout redesign"));
  ok("4 module created (default planned)", mod && mod.status === "planned" && (await ev(() => S.route)) === "module-" + mod.id);
  await p.fill("#qa", "Module quick add"); await p.press("#qa", "Enter"); await wait(200);
  ok("4 quick add defaults modules", await ev(id => Object.values(S.tasks).some(t => t.title === "Module quick add" && (t.modules || []).includes(id)), mod.id));
  ok("4 archive hidden until completed", await p.$('#viewBody [data-act="pl-mod-archive"]') === null);
  await p.selectOption('#viewBody [data-act-change="pl-mod-status"]', "completed"); await wait(150);
  await p.click('#viewBody [data-act="pl-mod-archive"]'); await wait(120);
  ok("4 completed module archived", await ev(id => !!S.settings.modules.find(m => m.id === id).archivedAt, mod.id));
  await ev(() => openDrawer("beta-task")); await wait(120);
  await ev(id => { S.settings.modules.find(m => m.id === id).archivedAt = null; saveSettings(); }, mod.id); await wait(120);
  await p.selectOption("#pl-d-mod", mod.id); await wait(120);
  ok("4 drawer module multi-picker", await ev(id => S.tasks["beta-task"].modules.includes(id), mod.id));
  await p.keyboard.press("Escape");
  await nav("modules"); await p.click('#viewBody [data-act="pl-mod-view"][data-v="gallery"]'); await wait(120);
  ok("4 gallery view with progress", await p.$("#viewBody .pl-cards .pl-card .pl-bar") !== null && /of \d+ done/.test(await p.$eval("#viewBody .pl-card", e => e.textContent)));

  /* 6. analytics */
  await nav("focus"); await p.keyboard.press("g"); await p.keyboard.press("a"); await wait(200);
  ok("7 g a opens analytics (not quick add)", await ev(() => S.route === "analytics" && document.activeElement.id !== "qa"));
  ok("6 summary tiles", (await p.$$("#viewBody .pl-tile")).length === 5);
  ok("6 bar chart drawn", (await p.$$("#viewBody svg.pl-bars rect.pl-bar-r")).length > 0);
  await p.selectOption('#viewBody [data-act-change="pl-ax"][data-k="x"]', "tag"); await wait(150);
  const tagBars = await p.$$eval("#viewBody svg.pl-bars rect title", ts => ts.map(t => t.textContent));
  ok("6 x = tag", tagBars.some(t => t.startsWith("#ui:")), tagBars);
  await p.selectOption('#viewBody [data-act-change="pl-ax"][data-k="y"]', "points"); await wait(150);
  { const pb = await p.$$eval("#viewBody svg.pl-bars rect title", ts => ts.map(t => t.textContent)); ok("6 y = points sum", pb.some(t => /: 5$/.test(t)), [pb, await ev(() => Object.values(S.tasks).filter(t => t.points != null).map(t => [t.title, t.points, t.tags, t.deletedAt]))]); }
  for (const x of ["status", "priority", "context", "project", "area", "points", "cycle", "module", "completedWeek", "dueWeek", "createdWeek"]) { await p.selectOption('#viewBody [data-act-change="pl-ax"][data-k="x"]', x); await wait(40); }
  ok("6 every x axis renders without errors", errs.length === 0, errs);

  /* 7. command palette */
  await p.keyboard.press("Control+k"); await wait(150);
  ok("7 palette opens on Ctrl+K", await p.$("#pl-pal-q") !== null);
  ok("7 palette groups", await p.$$eval(".pl-pal-g", gs => gs.map(g => g.textContent)).then(g => ["Navigate", "Create"].every(x => g.includes(x))));
  await p.fill("#pl-pal-q", "stickies"); await wait(80); await p.keyboard.press("Enter"); await wait(200);
  ok("7 palette navigates", await ev(() => S.route === "stickies"));
  await ev(() => openDrawer("beta-task")); await wait(120);
  await p.keyboard.press("Control+k"); await wait(120);
  await p.fill("#pl-pal-q", "priority"); await wait(80);
  ok("7 contextual commands when drawer open", await p.$$eval(".pl-pal-g", gs => gs.map(g => g.textContent)).then(g => g.includes("Contextual")));
  await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("Enter"); await wait(150);
  ok("7 contextual priority applied", await ev(() => S.tasks["beta-task"].priority > 0));
  await p.keyboard.press("Escape"); await wait(80);
  await p.keyboard.press("Control+k"); await wait(120); await p.fill("#pl-pal-q", "Inbox two"); await wait(80);
  ok("7 task search group", await p.$$eval(".pl-pal-g", gs => gs.map(g => g.textContent)).then(g => g.includes("Tasks")));
  await p.keyboard.press("Escape"); await wait(80);

  /* 8. stickies */
  await nav("stickies");
  await p.click('#viewHead [data-act="pl-st-add"]'); await wait(150);
  ok("8 sticky added and focused", (await ev(() => S.settings.stickies.length)) === 1 && await ev(() => document.activeElement.classList.contains("pl-st-title")));
  await p.click('#viewHead [data-act="pl-st-add"]'); await wait(150);
  ok("8 only one empty sticky", (await ev(() => S.settings.stickies.length)) === 1);
  await p.fill(".pl-st-title", "Groceries"); await p.press(".pl-st-title", "Tab"); await wait(150);
  await p.fill(".pl-sticky:first-child .pl-st-body", "milk, eggs"); await p.click("#viewHead h1"); await wait(150);
  await p.click('#viewHead [data-act="pl-st-add"]'); await wait(150);
  await p.fill(".pl-sticky:first-child .pl-st-title", "Ideas"); await p.click("#viewHead h1"); await wait(150);
  ok("8 two stickies, new one first", JSON.stringify(await p.$$eval(".pl-st-title", is => is.map(i => i.value))) === JSON.stringify(["Ideas", "Groceries"]));
  await p.click('.pl-sticky:first-child [data-act="pl-st-move"][data-k="1"]'); await wait(150);
  ok("8 reorder", JSON.stringify(await p.$$eval(".pl-st-title", is => is.map(i => i.value))) === JSON.stringify(["Groceries", "Ideas"]));
  await p.fill("#pl-sticky-q", "groc"); await wait(80);
  ok("8 search by title", (await p.$$eval(".pl-sticky", s => s.filter(x => !x.hidden).length)) === 1);
  await p.fill("#pl-sticky-q", ""); await p.click('.pl-sticky:last-child [data-act="pl-st-color"]'); await wait(100);
  await p.click('.pl-sticky:last-child [data-act="pl-st-del"]'); await wait(150);
  ok("8 delete sticky", (await ev(() => S.settings.stickies.length)) === 1);

  /* 11. intake */
  await nav("inbox");
  await ev(() => openDrawer("inbox-one")); await wait(150);
  await p.click('.pl-intake [data-act="pl-snooze"][data-v]'); await wait(150);
  ok("11 snooze sets snoozedUntil", await ev(() => S.tasks["inbox-one"].snoozedUntil === addDays(today(), 1)));
  await p.keyboard.press("Escape"); await wait(150);
  const inboxTitles = await p.$$eval("#viewBody > .list .row-title", rs => rs.map(r => r.textContent));
  ok("11 snoozed hidden from Inbox list", !inboxTitles.includes("inbox-one") && !inboxTitles.some(t => /Inbox one/.test(t)), inboxTitles);
  ok("11 Snoozed group with days to go", /Snoozed/.test(await p.$eval("#viewBody", e => e.textContent)));
  await p.click('#viewBody [data-v="pl-snoozed"]'); await wait(120);
  ok("11 days to go label", /1 day to go/.test(await p.$eval("#viewBody", e => e.textContent)));
  await ev(() => { S.tasks["inbox-one"].snoozedUntil = today(); sweep(); }); await wait(80);
  ok("11 sweep clears expired snooze", await ev(() => S.tasks["inbox-one"].snoozedUntil === null));
  await ev(() => openDrawer("inbox-two")); await wait(150);
  await p.fill("#pl-dup-q", "Inbox one"); await wait(100);
  await p.click('#pl-dup-hits [data-act="pl-dup"]'); await wait(150);
  ok("11 mark as duplicate (relation + archive)", await ev(() => S.tasks["inbox-two"].status === "archived" && S.tasks["inbox-two"].relations.some(r => r.kind === "duplicateof" && r.taskId === "inbox-one")));
  await ev(() => openDrawer("inbox-three")); await wait(150);
  await p.click('.pl-intake [data-act="pl-decline"]'); await wait(100); await p.click('.pl-intake [data-act="pl-decline"]'); await wait(150);
  ok("11 decline archives with declined flag", await ev(() => S.tasks["inbox-three"].status === "archived" && S.tasks["inbox-three"].declined === true));
  await p.keyboard.press("Escape"); await nav("history"); await p.click('[data-act="hist-tab"][data-v="archived"]'); await wait(150);
  ok("11 declined shown in History", (await p.$eval("#viewBody", e => e.textContent)).includes("Declined"));

  /* 400px + dark mode: no horizontal page scroll */
  await p.setViewportSize({ width: 400, height: 860 }); await p.emulateMedia({ colorScheme: "dark" });
  const overflow = {};
  for (const r of ["cycles", "cycle-c-next", "modules", "module-" + mod.id, "analytics", "stickies", "project-settings-p1", "inbox"]) { await nav(r); overflow[r] = await ev(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.getElementById("scroll").scrollWidth > document.getElementById("scroll").clientWidth + 1); }
  ok("400px: no horizontal scroll", Object.values(overflow).every(v => !v), overflow);
  await nav("cycle-" + cur.id); await p.screenshot({ path: path.resolve(__dirname, "ui-plane-cycle-dark.png"), fullPage: false });
  await ev(() => openDrawer("alpha-task")); await wait(150);
  ok("400px: drawer fits", await ev(() => { const d = document.getElementById("drawer"); return d.scrollWidth <= d.clientWidth + 1; }));
  await p.screenshot({ path: path.resolve(__dirname, "ui-plane-drawer-dark.png") });
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 1280, height: 900 }); await p.emulateMedia({ colorScheme: "light" });
  await nav("analytics"); await p.screenshot({ path: path.resolve(__dirname, "ui-plane-analytics.png") });

  ok("no page errors", errs.length === 0, errs);
  const failed = results.filter(r => !r[1]);
  console.log(`ui-plane smoke: ${results.length - failed.length}/${results.length} passed`);
  await b.close();
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
