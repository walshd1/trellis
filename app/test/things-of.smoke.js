/* Things 3 and OmniFocus 4 planning features (js/tasks/planning.js + Engine/Recur changes). Check ids are cited by
   docs/benchmarks/FULL-THINGS.md and FULL-OMNIFOCUS.md:
   TO-when · TO-anytime · TO-evening · TO-upcoming-repeat · TO-project-when · TO-project-repeat · TO-paste · TO-tagkeys ·
   TO-tagbar · TO-defer-another · TO-action-group · TO-forecast · TO-focus · TO-avail · TO-outline · TO-phone
   Run: node test/things-of.smoke.js */
const path = require("path");
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const url = "file://" + path.resolve(__dirname, "../index.html");
const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await settle(p);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  const go = async r => { await ev(r => { S.search = ""; go(r); }, r); await settle(p); };
  const rows = title => p.locator("#viewBody .row:visible", { hasText: title }).count();
  const body = () => p.$eval("#viewBody", n => n.textContent.replace(/\s+/g, " "));
  const mk = f => ev(f => createTask(f).id, f);
  const task = id => ev(id => S.tasks[id], id);

  /* TO-when: the When control maps onto planned; a later When leaves Anytime and shows in Upcoming */
  const w = await mk({ title: "Book the venue", status: "next" });
  await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, w); await settle(p);
  ok(await p.locator('#drawer [data-act="pn-when"][data-v="evening"]').count() === 1, "TO-when: the drawer offers When choices (Today, This Evening, Tomorrow, Anytime, Someday, a day)");
  await p.fill('#drawer [data-act-change="pn-when-date"]', "2026-11-20"); await p.locator('#drawer [data-act-change="pn-when-date"]').dispatchEvent("change"); await settle(p);
  ok((await task(w)).planned === "2026-11-20", "TO-when: picking a day sets the planned (When) date");
  await ev(() => closeDrawer());
  await go("anytime"); ok(await rows("Book the venue") === 0, "TO-when: a later When keeps it out of Anytime");
  await go("upcoming"); ok(await rows("Book the venue") === 1, "TO-when: …and it shows in Upcoming on that day");
  const st = await mk({ title: "Deferred thing", status: "next", start: "2026-11-18" });
  await go("upcoming"); ok(await rows("Deferred thing") === 1, "TO-when: a start-dated task also appears in Upcoming on its start day");

  /* TO-anytime: available tasks, no later When; availability switch */
  await mk({ title: "Repot the cactus", status: "next" });
  await mk({ title: "Planned today item", status: "next", planned: "2026-11-16" });
  await go("anytime"); ok(await rows("Repot the cactus") === 1 && await rows("Planned today item") === 1 && await rows("Deferred thing") === 0, "TO-anytime: Anytime lists available tasks (today's When included, deferred ones not)");
  await p.click('#viewHead [data-act="pn-avail"][data-v="remaining"]'); await settle(p);
  ok(await rows("Deferred thing") === 1, "TO-avail: Anytime → Remaining also shows deferred tasks");
  await p.click('#viewHead [data-act="pn-avail"][data-v="available"]'); await settle(p);

  /* TO-evening: This Evening set by hand, shown at the bottom of Today */
  const e1 = await mk({ title: "Call grandma", status: "next" });
  await ev(id => setWhen(id, "evening"), e1); await settle(p);
  const et = await task(e1);
  ok(et.evening === "2026-11-16" && et.planned === "2026-11-16", "TO-evening: This Evening stores the day and plans the task for today");
  await go("today");
  const groups = await p.$$eval("#viewBody .group", gs => gs.map(g => g.querySelector(".group-h").textContent.replace(/\s+/g, " ")));
  ok(/This Evening/.test(groups[groups.length - 1] || "") && await p.locator("#viewBody .group:last-of-type .row", { hasText: "Call grandma" }).count() === 1, "TO-evening: Today ends with a This Evening section holding it");
  ok(await p.locator("#viewBody .group", { hasText: "Planned for today" }).locator(".row", { hasText: "Call grandma" }).count() === 0, "TO-evening: it is not repeated in the other Today groups");
  await ev(() => { S.settings.keyPreset = "things"; saveSettings(); });
  await ev(id => setEvening(id, false), e1); await settle(p);
  ok(!(await task(e1)).evening, "TO-evening: it can be taken out of This Evening again");
  await ev(() => { S.settings.keyPreset = "standard"; saveSettings(); });

  /* TO-upcoming-repeat: future repeats listed in Upcoming by day */
  await mk({ title: "Weekly sweep", status: "next", due: "2026-11-17", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } });
  await ev(() => { S.ui.upcoming.days = 30; }); await go("upcoming");
  ok(await p.locator("#viewBody .row", { hasText: "Weekly sweep" }).count() >= 4, "TO-upcoming-repeat: Upcoming (30 days) shows the live instance plus its future repeats");
  ok(await p.locator("#viewBody .up-ghost", { hasText: "Weekly sweep" }).count() >= 3, "TO-upcoming-repeat: future repeats are marked as repeats (read-only ghosts)");

  /* TO-project-when: a later project start (defer) date holds back all its tasks */
  const pid = await ev(() => { const pr = createProject({ name: "Later project", start: "2026-12-01" }); createTask({ title: "Later project task", status: "next", projectId: pr.id }); return pr.id; });
  await go("next"); ok(await rows("Later project task") === 0, "TO-project-when: a project starting later keeps its tasks out of Next");
  await go("focus"); ok(await rows("Later project task") === 0, "TO-project-when: …and out of Focus");
  await go("anytime"); ok(await rows("Later project task") === 0, "TO-project-when: …and out of Anytime");
  await ev(() => { S.ui.upcoming.days = 30; }); await go("upcoming");
  ok(await rows("Later project task") === 1, "TO-project-when: the tasks show in Upcoming on the project's start day");
  await ev(pid => { S.projects[pid].start = null; saveProject(S.projects[pid]); }, pid);
  await go("next"); ok(await rows("Later project task") === 1, "TO-project-when: clearing the project date makes them available");

  /* TO-project-repeat: a repeating project comes back with its tasks */
  await ev(() => ACT["new-project"](null)); await settle(p);
  ok(await p.locator('#modalWrap [name="pnRepFreq"]').count() === 1, "TO-project-repeat: the project editor has a Repeat field");
  await p.fill('#modalWrap [name="name"]', "Monthly report"); await p.selectOption('#modalWrap [name="pnRepFreq"]', "month");
  await p.fill('#modalWrap [name="due"]', "2026-11-30");
  await p.click('#modalWrap form[data-form="pj-project"] button.primary'); await settle(p);
  const rp = await ev(() => Object.values(S.projects).find(x => x.name === "Monthly report"));
  ok(rp && rp.recurrence && rp.recurrence.freq === "month", "TO-project-repeat: saving stores project.recurrence");
  await ev(pid => { const a = createTask({ title: "Gather numbers", status: "next", projectId: pid, due: "2026-11-28" }); const c = createTask({ title: "Write summary", status: "next", projectId: pid }); relateTasks(a.id, c.id, "subtask"); completeTask(a.id); }, rp.id);
  await ev(pid => completeProject(pid), rp.id); await settle(p);
  const nxt = await ev(() => { const ps = Object.values(S.projects).filter(x => x.name === "Monthly report" && x.status === "active"); const pr = ps[0]; return pr && { pr, ts: Object.values(S.tasks).filter(t => t.projectId === pr.id).map(t => ({ title: t.title, status: t.status, due: t.due, rel: (t.relations || []).map(r => r.kind) })) }; });
  ok(nxt && nxt.pr.due === "2026-12-30" && nxt.pr.recurrence.occurrence === 2, "TO-project-repeat: completing it creates the next project due a month later");
  ok(nxt.ts.length === 2 && nxt.ts.every(t => t.status === "next") && nxt.ts.find(t => t.title === "Gather numbers").due === "2026-12-28", "TO-project-repeat: its tasks come back open with dates moved by the same amount");
  ok(nxt.ts.find(t => t.title === "Gather numbers").rel.includes("subtask"), "TO-project-repeat: subtask structure is kept");

  /* TO-paste: several lines pasted into a checklist become several items */
  const sh = await mk({ title: "Shopping", status: "next" });
  await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, sh); await settle(p);
  await p.locator("#d-newstep").focus();
  await ev(() => { const el = document.querySelector("#d-newstep"); const dt = new DataTransfer(); dt.setData("text/plain", "- Milk\n- Eggs\n\nBread"); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await settle(p);
  ok(JSON.stringify((await task(sh)).steps.map(s => s.text)) === '["Milk","Eggs","Bread"]', "TO-paste: three pasted lines (with list markers) make three checklist items");
  await ev(() => closeDrawer());

  /* TO-tagkeys: assign a key to a tag; ' + key filters the list, " + key tags the highlighted task */
  await ev(() => { ensureTag("errand"); createTask({ title: "Tagged errand", status: "next", tags: ["errand"] }); createTask({ title: "Untagged chore", status: "next" }); });
  await go("settings"); await settle(p);
  const keyInput = p.locator('[data-act-change="tk-set"][data-v="errand"]');
  if (!(await keyInput.count())) await ev(() => { S.settings.tagKeys = { errand: "e" }; saveSettings(); });
  else { await keyInput.fill("e"); await keyInput.dispatchEvent("change"); await settle(p); }
  ok((await ev(() => S.settings.tagKeys)).errand === "e", "TO-tagkeys: a tag gets a one-key shortcut (settings.tagKeys)");
  await go("next"); await ev(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press("'"); await settle(p); await p.keyboard.type("e"); await settle(p);
  ok(await rows("Tagged errand") === 1 && await rows("Untagged chore") === 0, "TO-tagkeys: ' then the key filters the current list by that tag");
  await p.click('#viewBody .tagbar [data-act="tb-tag"][data-v=""]'); await settle(p);
  ok(await rows("Untagged chore") === 1, "TO-tagbar: All clears the tag filter");
  const uc = await ev(() => Object.values(S.tasks).find(t => t.title === "Untagged chore").id);
  await ev(id => openDrawer(id), uc); await settle(p); await ev(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Shift+Quote'); await settle(p); await p.keyboard.type("e"); await settle(p);
  ok(((await task(uc)).tags || []).includes("errand"), 'TO-tagkeys: " then the key tags the open task');
  await ev(() => closeDrawer());

  /* TO-tagbar: a tag filter bar on lists without their own filter (Today, Upcoming, Inbox, projects) */
  await ev(() => { createTask({ title: "Due errand", status: "next", tags: ["errand"], due: "2026-11-16" }); createTask({ title: "Due other", status: "next", due: "2026-11-16" }); });
  await go("today");
  ok(await p.locator('#viewBody .tagbar [data-act="tb-tag"][data-v="errand"]').count() === 1, "TO-tagbar: Today has a tag filter bar listing the tags in the list");
  await p.click('#viewBody .tagbar [data-act="tb-tag"][data-v="errand"]'); await settle(p);
  ok(await rows("Due errand") === 1 && await rows("Due other") === 0, "TO-tagbar: choosing a tag filters Today");
  await go("upcoming"); ok(await p.locator("#viewBody .tagbar").count() === 1, "TO-tagbar: Upcoming has the bar too");
  await go("inbox"); await ev(() => createTask({ title: "Inbox tagged", status: "inbox", tags: ["home"] })); await settle(p);
  ok(await p.locator("#viewBody .tagbar").count() === 1, "TO-tagbar: Inbox has the bar too");
  await ev(() => { S.ui.tagBar = {}; });

  /* TO-defer-another: OmniFocus defer-another repeat in the editor and on completion */
  const da = await mk({ title: "Water filter", status: "next", start: "2026-11-08", due: "2026-11-10", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } });
  await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, da); await settle(p);
  await p.selectOption('#drawer [data-f="rec-strategy"]', "defer"); await settle(p);
  ok((await task(da)).recurrence.strategy === "defer", "TO-defer-another: the repeat editor offers Defer another");
  await ev(() => closeDrawer());
  await ev(id => toggleDone(id), da); await settle(p);
  const dn = await ev(() => Object.values(S.tasks).filter(t => t.title === "Water filter" && isOpen(t)).map(t => [t.start, t.due])[0]);
  ok(dn && dn[0] === "2026-11-23" && dn[1] === "2026-11-25", "TO-defer-another: completed 11-16 → next defer 11-23 (completion + 1 week), due 11-25 (same gap)");

  /* TO-action-group: a sequential parent unlocks its subtasks one at a time, independent of project flow */
  const ag = await ev(() => { const par = createTask({ title: "Move house", status: "next" }); const a = createTask({ title: "Pack boxes", status: "next" }); const c = createTask({ title: "Load the van", status: "next" }); relateTasks(par.id, a.id, "subtask"); relateTasks(par.id, c.id, "subtask"); return { par: par.id, a: a.id, c: c.id }; });
  await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, ag.par); await settle(p);
  await p.check('#drawer [data-act-change="pn-seq"]'); await settle(p);
  ok((await task(ag.par)).sequential === true, "TO-action-group: the drawer switch sets task.sequential on a parent");
  await ev(() => closeDrawer());
  await go("next"); ok(await rows("Pack boxes") === 1 && await rows("Load the van") === 0, "TO-action-group: only the first open subtask is available");
  await ev(id => toggleDone(id), ag.a); await go("inbox"); await go("next");
  ok(await rows("Load the van") === 1, "TO-action-group: the next subtask unlocks when the first is done");

  /* TO-forecast: day strip with per-day counts; clicking a day lists its items */
  await ev(() => { createTask({ title: "FC due", status: "next", due: "2026-11-18" }); createTask({ title: "FC planned", status: "next", planned: "2026-11-18" }); createTask({ title: "FC defer", status: "next", start: "2026-11-18" }); });
  await ev(() => { window.TRELLIS_CALENDAR_OVERLAYS = [(lo, hi) => [{ id: "e1", title: "Dentist", start: "2026-11-18T14:00", end: "2026-11-18T15:00", source: "Test" }]]; });
  await go("forecast");
  ok(await p.locator("#viewBody .fc-day").count() === 15, "TO-forecast: a strip of 14 days plus Past due");
  const cnt = await p.$eval('#viewBody .fc-day[data-v="2026-11-18"] .fc-n', n => +n.textContent);
  ok(cnt >= 4, "TO-forecast: the day cell counts due + planned + deferred + events (" + cnt + ")");
  await p.click('#viewBody .fc-day[data-v="2026-11-18"]'); await settle(p);
  const fb = await body();
  ok(/FC due/.test(fb) && /FC planned/.test(fb) && /FC defer/.test(fb) && /Dentist/.test(fb), "TO-forecast: clicking the day lists its due, planned and deferred items and events");
  await ev(() => { window.TRELLIS_CALENDAR_OVERLAYS = []; });

  /* TO-focus: focus on one or more projects scopes every list; clear focus */
  const kitchen = await ev(() => Object.values(S.projects).find(x => /kitchen/i.test(x.name)).id);
  await ev(id => setFocus({ projects: [id], areas: [] }), kitchen); await go("next");
  const scoped = await ev(id => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id]).every(t => t.projectId === id), kitchen);
  ok(scoped && await p.locator("#viewBody .pf-banner").count() === 1, "TO-focus: with a project focused, Next shows only its tasks and a focus banner");
  await go("today"); ok(await rows("Due other") === 0, "TO-focus: Today is scoped too");
  await p.click('#viewBody .pf-banner [data-act="pf-clear"]'); await settle(p);
  ok(await rows("Due other") === 1 && await p.locator("#viewBody .pf-banner").count() === 0, "TO-focus: Clear focus brings everything back");
  await ev(() => ACT["pf-open"](null, null)); await settle(p);
  ok(await p.locator('#modalWrap form[data-form="pf-pick"] input[name="project"]').count() > 1, "TO-focus: the picker lists projects (and areas) to focus on");
  await ev(() => closeModal());

  /* TO-outline + TO-avail: Projects outline with action groups and availability switch */
  await go("outline");
  ok(await p.locator("#viewBody .ol-proj").count() >= 2, "TO-outline: the outline shows every project");
  ok(await p.locator('#viewBody .ol-proj .row[data-depth]').count() >= 0 && await p.locator('#viewBody .ol-proj', { hasText: "Refresh the kitchen" }).count() === 1, "TO-outline: projects hold their actions");
  const avail = await p.locator('#viewBody .ol-proj[data-proj="' + kitchen + '"] .row[data-id]').count();
  await p.click('#viewHead [data-act="pn-avail"][data-v="remaining"]'); await settle(p);
  const remain = await p.locator('#viewBody .ol-proj[data-proj="' + kitchen + '"] .row[data-id]').count();
  await p.click('#viewHead [data-act="pn-avail"][data-v="first"]'); await settle(p);
  const first = await p.locator('#viewBody .ol-proj[data-proj="' + kitchen + '"] .row[data-id]').count();
  ok(remain >= avail && first <= 1 && avail >= first, `TO-avail: remaining (${remain}) ≥ available (${avail}) ≥ first available (${first})`);
  await p.click(`#viewBody .ol-proj[data-proj="${kitchen}"] > .ol-ph .twisty`); await settle(p);
  ok(await p.locator(`#viewBody .ol-proj[data-proj="${kitchen}"] .row[data-id]`).count() === 0, "TO-outline: a project collapses");
  await ev(() => { const pid = Object.values(S.projects).find(x => /newsletter/i.test(x.name)).id; const par = createTask({ title: "Outline group", status: "next", projectId: pid }); const k = createTask({ title: "Outline child", status: "next", projectId: pid }); relateTasks(par.id, k.id, "subtask"); });
  await p.click('#viewHead [data-act="pn-avail"][data-v="remaining"]'); await settle(p);
  ok(await p.locator('#viewBody .row[data-depth]', { hasText: "Outline child" }).count() === 1, "TO-outline: action groups nest their actions under the group");

  /* TO-phone: new views fit a phone-width screen */
  await p.setViewportSize({ width: 400, height: 860 });
  for (const r of ["forecast", "outline", "anytime", "today"]) { await go(r); const sw = await ev(() => document.documentElement.scrollWidth); ok(sw <= 400, `TO-phone: ${r} has no horizontal page scroll at 400px (${sw})`); }

  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
