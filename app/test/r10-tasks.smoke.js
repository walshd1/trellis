/* Round-10 tasks package (r10-tasks): bugs and gaps in tasks, recurrence, search and quick add found by the round-10 audit
   (FULL-SUPERPROD / VIKUNJA / TASKWARRIOR / OMNIFOCUS / THINGS / MSTODO / TICKTICK / TODOIST / MINDWTR). Test ids R10T-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/r10-tasks.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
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
  if (o.mode) await p.evaluate(m => { S.settings.quickAddMode = m; saveSettings(); }, o.mode);
  if (o.examples !== false) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(200); }
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const idOf = title => ev(t => (Object.values(S.tasks).find(x => x.title === t && !x.deletedAt && x.status !== "done") || {}).id, title);
  try { await fn({ p, ev, wait, ok, go, idOf }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await chromium.launch();

  /* R10T-01 (HIGH, SP-R04 / VK-D09): the task details' Repeat mode menu switches an existing repeat (it threw "MODES is not defined") */
  await T("R10T-01", async ({ p, ev, wait, ok, idOf }) => {
    const id = await idOf("Water the plants");
    await ev(id => openDrawer(id), id); await wait(300);
    await p.selectOption('#drawer select[data-act-change="w9d-rmode"]', "inPlace"); await wait(250);
    ok(await ev(id => S.tasks[id].recurrence.mode === "inPlace", id), "choosing “Move this task's dates forward” sets mode inPlace");
    await ev(id => completeTask(id), id); await wait(200);
    ok(await ev(id => S.tasks[id].status !== "done" && S.tasks[id].due === "2026-11-19", id), "completing it moves the same task to its next date");
    await p.selectOption('#drawer select[data-act-change="w9d-rmode"]', "byDate"); await wait(250);
    ok(await ev(id => S.tasks[id].recurrence.mode === "byDate", id), "choosing “Add each repeat on its date” sets mode byDate");
    await p.selectOption('#drawer select[data-act-change="w9d-rmode"]', "copy"); await wait(250);
    ok(await ev(id => !S.tasks[id].recurrence.mode, id), "“Keep a done copy” clears the mode");
  });

  /* R10T-02 (HIGH, Taskwarrior bug 1): the next occurrence's planned day moves by the same step as its due date */
  await T("R10T-02", async ({ ev, ok }) => {
    const r = await ev(() => {
      const t = createTask({ title: "Monthly report", status: "next", due: "2026-11-16", planned: "2026-11-14", recurrence: { freq: "month", interval: 1 } });
      completeTask(t.id); const nx = S.tasks[S.tasks[t.id].repeatedTo] || Object.values(S.tasks).find(x => x.copiedFrom === t.id);
      const u = createTask({ title: "Timed weekly", status: "next", due: "2026-11-16T15:00", planned: "2026-11-15T09:30", recurrence: { freq: "week", interval: 1 } });
      completeTask(u.id); const nu = Object.values(S.tasks).find(x => x.copiedFrom === u.id);
      return { due: nx.due, planned: nx.planned, udue: nu.due, uplanned: nu.planned, today: Engine.plannedBy(nx, today()) };
    });
    ok(r.due === "2026-12-16" && r.planned === "2026-12-14", "monthly: due 2026-12-16, planned 2026-12-14: " + JSON.stringify(r));
    ok(r.udue === "2026-11-23T15:00" && r.uplanned === "2026-11-22T09:30", "timed weekly: planned keeps its time and moves a week");
    ok(!r.today, "the new occurrence is not planned for today");
  });

  /* R10T-03 (OmniFocus / Things / MS To Do bug 1): one Ctrl+Z undoes completing a repeating task */
  await T("R10T-03", async ({ p, ev, wait, ok, go, idOf }) => {
    await go("today"); const id = await idOf("Water the plants");
    await p.click(`#viewBody .row[data-id="${id}"] .check`); await wait(400);
    ok(await ev(id => S.tasks[id].status === "done" && Object.values(S.tasks).some(x => x.copiedFrom === id && !x.deletedAt), id), "ticking it completes it and adds the next one");
    await ev(() => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); });
    await p.keyboard.press("Control+z"); await wait(300);
    ok(await ev(id => S.tasks[id].status !== "done" && !Object.values(S.tasks).some(x => x.copiedFrom === id && !x.deletedAt), id), "one Ctrl+Z reopens it and removes the next copy");
  });

  /* R10T-04 (TickTick / Todoist bug 4): dragging a repeating task to another day in Upcoming moves its date */
  await T("R10T-04", async ({ p, ev, wait, ok, go, idOf }) => {
    await go("upcoming"); const id = await idOf("Water the plants");
    // keep the drop target off the window's bottom edge: a scroll between the press and the first move cancels an emulated drag
    await ev(() => document.querySelector('#viewBody [data-tt-day="2026-11-18"]').scrollIntoView({ block: "center" })); await wait(100);
    await p.dragAndDrop(`#viewBody .row[data-id="${id}"]`, '#viewBody [data-tt-day="2026-11-18"]'); await wait(400);
    ok(await ev(id => String(S.tasks[id].due).slice(0, 10) === "2026-11-18", id), "Water the plants moved to Wed 18");
    ok(await ev(() => (Object.values(S.tasks).find(x => x.title === "Draft the first issue") || {}).due === "2026-11-19T17:00"), "the row under the pointer after the page scrolled stays where it was");
  }, { mode: "todoist" });

  /* R10T-05 (Taskwarrior bugs 2, 3, 8): one compiler for the search box, saved filters and contexts */
  await T("R10T-05", async ({ p, ev, wait, ok, go }) => {
    await ev(() => {
      createTask({ title: "Alpha job", status: "next", tags: ["work"], priority: 2 }); createTask({ title: "Beta shop", status: "next", tags: ["errand"] });
      createTask({ title: "Gamma hike", status: "next", tags: ["outdoor", "weekend"] }); createTask({ title: "Delta garden", status: "next", tags: ["outdoor"] });
      createTask({ title: "paint walls", status: "next" }); createTask({ title: "report draft", status: "next" }); createTask({ title: "Old one", status: "done", tags: ["work"] });
    });
    const run = qs => ev(qs => qs.map(q => { const pick = c => Object.values(S.tasks).filter(t => { try { return c.test(t); } catch (e) { return false; } }).map(t => t.title.split(" ")[0]).filter(x => ["Alpha", "Beta", "Gamma", "Delta", "paint", "report", "Old"].includes(x)).sort().join(","); return { q, box: pick(compileSearchQuery(q)), saved: pick(compileFilter(q)), errs: compileSearchQuery(q).errors || [] }; }), qs);
    const want = { "( +work or +errand )": "Alpha,Beta", "(paint or report)": "paint,report", "( +work or +errand ) and priority:M": "Alpha", "(#work OR #errand)": "Alpha,Beta", "+outdoor -weekend": "Delta", "(#work or #errand) -weekend": "Alpha,Beta", "status:completed": "Old" };
    for (const r of await run(Object.keys(want))) ok(r.box === want[r.q] && r.saved === want[r.q] && !r.errs.length, `${r.q} → box ${r.box} · saved filter ${r.saved}`);
    const pend = (await run(["status:pending"]))[0];
    ok(pend.box === "Alpha,Beta,Delta,Gamma,paint,report" && !pend.errs.length, "status:pending (Taskwarrior) lists the open tasks: " + pend.box);
    ok((await run(["zebra -stripes"]))[0].errs.length === 0, "a plain word search keeps -word as a word");
    // the search box itself
    await go("next"); await p.fill("#search", "( +work or +errand )"); await p.press("#search", "Enter"); await wait(400);
    const rows = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    ok(rows.includes("Alpha job") && rows.includes("Beta shop") && !rows.includes("Gamma hike"), "the search box shows both groups: " + rows.join(", "));
    // a context with the same filter
    const ctxHits = await ev(() => { const f = compileSearchQuery("(#work OR #errand)"); return all().filter(f.test).length; });
    ok(ctxHits === 2, "a context's filter (compileSearchQuery) reads (#a OR #b)");
  });

  /* R10T-06 (OmniFocus / MS To Do bug): time<=15 skips tasks without an estimate when "include tasks without a value" is off */
  await T("R10T-06", async ({ ev, wait, ok, go }) => {
    const fid = await ev(() => {
      createTask({ title: "Short phone", status: "next", contexts: ["phone"], estimate: 10 }); createTask({ title: "No estimate phone", status: "next", contexts: ["phone"] }); createTask({ title: "Long phone", status: "next", contexts: ["phone"], estimate: 60 });
      ACT["new-filter"](document.body, new Event("click"), {}); return null;
    });
    await wait(400);
    await ev(() => { const m = document.querySelector("#modalWrap"); m.querySelector('input[name="name"]').value = "Quick calls"; const q = m.querySelector('input[name="q"], textarea[name="query"]'); q.value = "@phone & time<=15"; q.dispatchEvent(new Event("input", { bubbles: true })); m.querySelector('input[name="includeNulls"]').checked = false; m.querySelector("button.primary").click(); });
    await wait(400);
    const f = await ev(() => (S.settings.filters || []).find(x => x.name === "Quick calls"));
    ok(f && f.includeNulls === false, "saved with “include tasks without a value” off");
    await go("filter-" + f.id);
    const rows = await ev(() => [...new Set([...document.querySelectorAll("#viewBody [data-id]")].map(r => (S.tasks[r.dataset.id] || {}).title))]);
    ok(rows.includes("Short phone") && !rows.includes("No estimate phone") && !rows.includes("Long phone"), "only estimates of 15 min or less: " + rows.join(", "));
  });

  /* R10T-07 (Todoist bug 1): a timed task with a duration ("tomorrow 10am for 90 min", planned + estimate) is a block on the time grid */
  await T("R10T-07", async ({ p, ev, wait, ok, go }) => {
    const id = await ev(() => { const t = quickAdd("Deep work tomorrow 10am for 90 min"); return (t && t.id) || (Object.values(S.tasks).find(x => x.title === "Deep work") || {}).id; });
    ok(await ev(id => S.tasks[id].planned === "2026-11-17T10:00" && S.tasks[id].estimate === 90, id), "stored as planned 2026-11-17T10:00 with a 90 min estimate");
    await go("calendar"); await p.click('#viewBody [data-act="tc-mode"][data-v="week"]'); await wait(300);
    const b = await ev(id => { const el = document.querySelector(`#viewBody [data-cal-block="${id}"]`); return el && { day: el.dataset.day, min: +el.dataset.min, dur: +el.dataset.dur, plan: !!document.querySelector(`#calPlan [data-id="${id}"]`) }; }, id);
    ok(b && b.day === "2026-11-17" && b.min === 600 && b.dur === 90, "a 10:00–11:30 block on Tuesday: " + JSON.stringify(b));
    ok(b && !b.plan, "no longer listed as unscheduled in Plan next actions");
    await ev(id => calMoveBlock(id, "2026-11-18", 14 * 60), id);
    ok(await ev(id => S.tasks[id].planned === "2026-11-18T14:00" && !S.tasks[id].start, id), "moving the block moves its planned time");
  }, { mode: "todoist", examples: false });

  /* R10T-08 (Todoist bugs 2, 3; TickTick bug 1; Taskwarrior gap 8): quick add */
  await T("R10T-08", async ({ p, ev, wait, ok, go }) => {
    const r = await ev(() => {
      S.settings.people = [{ name: "Ann Lee" }, { name: "Bob Brown" }, { name: "Bob Stone" }]; const home = createProject({ name: "Home" }); createProject({ name: "Garden", parentId: home.id });
      const P = (m, q) => { S.settings.quickAddMode = m; const x = parseQuick(q); return { title: x.title, project: x.projectId && S.projects[x.projectId].name, np: x.newProjectName || null, due: x.due || null, priority: x.priority, tags: x.tags, assignee: x.assignee || null }; };
      const out = { hash: P("todoist", "Prep #Launch the club newsletter"), hashTrellis: P("trellis", "Prep #Launch the club newsletter"), hashOne: P("todoist", "Prep #Launch"), ann: P("todoist", "Proofread +Ann"), bob: P("todoist", "Proofread +Bob"), annM: P("mindwtr", "Call %Ann"), plusM: P("mindwtr", "Fix +Home") };
      out.tw = ["mindwtr", "todoist", "ticktick", "superprod", "vikunja", "trellis"].map(m => P(m, "Prune roses project:Home.Garden due:tomorrow priority:H +garden"));
      return out;
    });
    ok(r.hash.title === "Prep" && r.hash.project === "Launch the club newsletter", "Todoist: #Launch the club newsletter takes the whole name: " + JSON.stringify(r.hash));
    ok(r.hashTrellis.title === "Prep" && r.hashTrellis.project === "Launch the club newsletter", "Trellis mode too");
    ok(r.hashOne.title === "Prep" && r.hashOne.project === "Launch the club newsletter", "one word still matches a project by its start");
    ok(r.ann.assignee === "Ann Lee" && r.ann.title === "Proofread", "+Ann assigns the only Ann (Ann Lee)");
    ok(r.bob.assignee === "Bob", "+Bob with two Bobs stays as typed");
    ok(r.annM.assignee === "Ann", "Mindwtr %Ann stays as typed (its own documented behaviour)");
    ok(r.plusM.project === "Home" && !r.plusM.tags.length, "without Taskwarrior terms + keeps its meaning (Mindwtr: project)");
    r.tw.forEach((x, i) => ok(x.title === "Prune roses" && x.project === "Garden" && x.due === "2026-11-17" && x.priority === 3 && x.tags.join() === "garden", `Taskwarrior attributes in ${["mindwtr", "todoist", "ticktick", "superprod", "vikunja", "trellis"][i]} mode: ` + JSON.stringify(x)));
    // TickTick look → "Apply all" switches quick add to TickTick syntax
    await ev(() => { S.settings.quickAddMode = "mindwtr"; saveSettings(); }); await go("settings/appearance");
    await p.click('[data-sec="lf-look"] input[value="ticktick"]', { force: true }); await wait(300);
    await p.click('.lf-offer [data-v="both"]'); await wait(300);
    ok(await ev(() => S.settings.quickAddMode === "ticktick" && S.settings.lookFeel === "ticktick"), "TickTick look → Apply all → TickTick quick-add syntax");
  });

  /* R10T-09 (TickTick, OmniFocus, MS To Do imports) */
  await T("R10T-09", async ({ ev, ok }) => {
    await ev(() => Lazy.loadAll && Lazy.loadAll());
    const r = await ev(() => {
      ensureContext && ensureContext("home");
      const tp = IOX.taskpaper("Garden:\n\t- Dig beds @home @flagged\n\t- Plant bulbs @shed\n", { now: new Date(), contexts: allContexts() });
      const dig = tp.tasks.find(t => t.title === "Dig beds"), bulbs = tp.tasks.find(t => t.title === "Plant bulbs");
      const items = GX.normalizeTodo([{ id: "a", title: "Milk" }], "Groceries", "L2", false).concat(GX.normalizeTodo([{ id: "b", title: "Call mum" }], "Tasks", "L1", true));
      const src = { type: "mstodo", writeBack: true };
      const pid = createProject({ name: "Groceries" }).id; const nt = createTask({ title: "Eggs", status: "next", projectId: pid });
      const plan = GX.planSource(items, [nt], { system: "mstodo", writeBack: true, push: true, projectId: null, listProjects: { [pid]: { listId: "L2", list: "Groceries" } } });
      const cr = plan.ops.find(o => o.type === "create-remote");
      return { dig: dig.contexts, digTags: dig.tags, bulbs: bulbs.contexts, bulbTags: bulbs.tags, names: items.map(it => GX.listProjectName(src, it)), named: GX.listProjectName({ type: "mstodo", projectName: "Mine" }, items[0]), hint: cr && cr.hint };
    });
    ok(r.dig.includes("home") && !r.digTags.includes("home"), "TaskPaper @home naming an existing context imports as that context: " + JSON.stringify(r));
    ok(!r.bulbs.length && r.bulbTags.includes("shed"), "an @tag naming no context stays a tag");
    ok(r.names[0] === "Groceries" && r.names[1] === null && r.named === null, "Microsoft To Do: each list gets its own project (the default Tasks list and a named source project don't)");
    ok(r.hint && r.hint.listId === "L2", "a new task in a list's project is created in that list");
    // TickTick backup: a parentId row becomes a subtask, not a checklist item
    const tt = await ev(() => {
      const csv = ['"Date: 2026-11-16"', '"Version: 7.1"', '"Status: \n0 Normal\n1 Completed\n2 Archived"', '"Folder Name","List Name","Title","Kind","Tags","Content","Is Check list","Start Date","Due Date","Reminder","Repeat","Priority","Status","Created Time","Completed Time","Order","Timezone","Is All Day","Is Floating","Column Name","Column Order","View Mode","taskId","parentId"',
        '"","Garden","Plant tulips","TEXT","","","N","","2026-11-20T00:00:00+0000","","","0","0","2026-11-01T09:00:00+0000","","0","UTC","true","false","","","list","1",""',
        '"","Garden","Buy gloves","TEXT","","Size M","N","","2026-11-18T00:00:00+0000","","","5","0","2026-11-01T09:00:00+0000","","1","UTC","true","false","","","list","2","1"'].join("\n");
      const p = Importers.ticktick(csv); const g = p.tasks.find(t => t.title === "Buy gloves"), pa = p.tasks.find(t => t.title === "Plant tulips");
      return { child: g && { parent: g.parentKey === pa.key, due: g.due, priority: g.priority, notes: g.notes }, steps: (pa.steps || []).length };
    }).catch(e => ({ err: e.message }));
    ok(tt.child && tt.child.parent && tt.child.due === "2026-11-18" && tt.child.priority === 3 && tt.steps === 0, "TickTick: Buy gloves is a subtask of Plant tulips with its own date and priority: " + JSON.stringify(tt));
  });

  /* R10T-10 (MS To Do bug 2, OmniFocus bug 4, Mindwtr 251 / 253 / 117): small fixes */
  await T("R10T-10", async ({ p, ev, wait, ok, go, idOf }) => {
    const pid = await ev(() => { const pr = Object.values(S.projects).find(x => x.name === "Refresh the kitchen"); pr.sections = [{ id: "s1", title: "Plan" }, { id: "s2", title: "Do" }]; saveProject(pr); const t = Object.values(S.tasks).find(x => x.projectId === pr.id && !x.deletedAt); t.sectionId = "s1"; saveTask(t); return pr.id; });
    await go("project-" + pid);
    const body = await ev(() => TTX.listText().body);
    ok(/(^|\n)Plan(\n|$)/.test(body) && !/[⋮↑↓]/.test(body), "Email list: plain heading names, no grips or arrows: " + JSON.stringify(body.slice(0, 80)));
    // single-action list on the Projects page
    await ev(() => { const pr = createProject({ name: "Errands list" }); pr.singleActions = true; saveProject(pr); createProject({ name: "Stalled one" }); });
    await go("projects");
    const rows = await ev(() => [...document.querySelectorAll("#viewBody [data-route^='project-'], #viewBody .pjl-row")].map(r => r.textContent.replace(/\s+/g, " ")));
    const sal = rows.find(x => /Errands list/.test(x)), stl = rows.find(x => /Stalled one/.test(x));
    ok(sal && !/No next action/.test(sal), "a single-action list is not marked “No next action”");
    ok(stl && /No next action/.test(stl), "an ordinary empty project still is");
    // Copy task ID: row menu and editor menu
    await ev(() => { window.__copied = []; navigator.clipboard.writeText = s => { window.__copied.push(s); return Promise.resolve(); }; });
    await go("next"); const id = await idOf("Choose a paint colour");
    await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); const bb = r.getBoundingClientRect(); window.Interact.openMenu(id, bb.right - 10, bb.top + 10); }, id); await wait(200);
    await p.click('[data-cm="copy-id"]'); await wait(200);
    await ev(id => openDrawer(id), id); await wait(200); await p.click('#drawer [data-act="d-menu"]'); await wait(150); await p.click('#drawer [data-act="d-copy-id"]'); await wait(200);
    ok(await ev(id => window.__copied.length === 2 && window.__copied.every(x => x === id), id), "Copy task ID in the row menu and in the editor menu");
    // [[task:id|label]] in a row with Details on
    const tgt = await idOf("Pick up new cabinet handles");
    await ev(([id, tgt]) => { updateTask(id, { notes: `See [[task:${tgt}|Target task]] soon` }); closeDrawer(); S.settings.showDetails = true; lpSet("details:next", true); saveSettings(); }, [id, tgt]);
    await go("next");
    // the list redraws after the edit, the closed editor and the settings change: wait for the row to settle on the link
    await p.waitForFunction(id => !!document.querySelector(`#viewBody .row[data-id="${id}"] .row-desc .md-link`), id, { timeout: 10000 }).catch(() => {});
    const desc = await ev(id => { const d = document.querySelector(`#viewBody .row[data-id="${id}"] .row-desc`); return d && { text: d.textContent, link: (d.querySelector(".md-link") || {}).dataset }; }, id);
    ok(desc && desc.text === "See Target task soon" && desc.link && desc.link.id === tgt, "the row shows the label as a link: " + JSON.stringify(desc));
    // project notes as Markdown in the header
    await ev(pid => { S.projects[pid].notes = "Budget is **5k**"; saveProject(S.projects[pid]); }, pid); await go("project-" + pid);
    ok(await ev(() => { const n = document.querySelector("#viewHead .pj-notes, #viewBody .pj-notes"); return !!n && /Budget is 5k/.test(n.textContent) && !!n.querySelector("strong"); }), "project header notes are rendered Markdown");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `r10-tasks.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
