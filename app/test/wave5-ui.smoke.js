/* Wave-5 UI fixes (js/tasks/pinned-group.js, quick-add.js, suggested-days.js, quick-add-bar.js, confirm-delete.js, task-key-actions.js, break-and-done-sounds.js, js/projects/project-complete.js, habits-and-focus.js, magic-plus.js, when-typed.js, js/settings/things-evening-keys.js, js/projects/project-from-task.js, js/settings/adding-and-planning.js, js/ai/dictation.js, js/review/next-action-fed.js plus small edits in core, parse, ui-calendar, ui-extra, ui-sp, ui-todo-tt).
   Test ids W5U-xx are cited in docs/benchmarks/FULL-*.md. Run: node app/test/wave5-ui.smoke.js */
"use strict";
const { browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, colorScheme: o.dark ? "dark" : "light" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.init) await p.addInitScript(o.init);
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  if (!o.noExamples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250); }
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].filter(r => r.offsetParent).map(r => S.tasks[r.dataset.id] && S.tasks[r.dataset.id].title));
  const blur = () => ev(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
  const qa = async text => { const before = await ev(() => Object.keys(S.tasks)); await p.fill("#qa", text); await wait(60); await p.press("#qa", "Enter"); await wait(250); return ev(b => Object.values(S.tasks).find(t => !b.includes(t.id)) || null, before); };
  try { await fn({ p, ctx, ev, wait, ok, go, rows, blur, qa }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};

(async () => {
  /* W5U-01 TickTick #39: pinned tasks lead sectioned and grouped lists in a "Pinned" group */
  await T("W5U-01", async ({ p, ev, ok, go, rows }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Pins" }); pj.sections = [{ id: "sA", title: "Alpha" }, { id: "sB", title: "Beta" }]; saveProject(pj);
      ["A1", "A2"].forEach(t => createTask({ title: t, status: "next", projectId: pj.id, sectionId: "sA" })); ["B1", "B2"].forEach(t => createTask({ title: t, status: "next", projectId: pj.id, sectionId: "sB" })); return pj.id; });
    const b2 = await ev(() => Object.values(S.tasks).find(t => t.title === "B2").id);
    await go("project-" + pid); ok((await rows())[0] === "A1", "unpinned: sections in order");
    await p.click(`#viewBody .row[data-id="${b2}"]`, { button: "right" }); await p.waitForTimeout(200); await p.click('#ctxMenu [data-cm="vx-pin"]'); await p.waitForTimeout(300);
    let r = await rows(); ok(r[0] === "B2" && r.filter(x => x === "B2").length === 1, "pinned task is the first row of the sectioned project, shown once");
    ok(await ev(() => !!document.querySelector("#viewBody .w5u-pinned .group-h") && /Pinned/.test(document.querySelector("#viewBody .w5u-pinned .group-h").textContent)), "a Pinned group heads the list");
    ok(await ev(() => document.querySelector('#viewBody .group.pj-sec .n') !== null), "section groups remain");
    await ev(() => { S.ui.nextGroup = "context"; createTask({ title: "Ctx one", status: "next", contexts: ["home"] }); createTask({ title: "Ctx two", status: "next", contexts: ["work"] }); const t = Object.values(S.tasks).find(x => x.title === "Ctx two"); updateTask(t.id, { pinned: true }); });
    await go("next"); r = await rows(); ok(r[0] === "B2" || r[0] === "Ctx two", "Next: a pinned task is first (" + r.slice(0, 3).join(", ") + ")");
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "B2"); updateTask(t.id, { pinned: false }); }); await go("project-" + pid);
    ok((await rows())[0] === "A1" && await ev(() => !document.querySelector("#viewBody .w5u-pinned")), "unpinned again: back in its section, no Pinned group");
  });

  /* W5U-02 TickTick: "Clean up date text" off keeps the date words in the TickTick style */
  await T("W5U-02", async ({ ev, ok, qa, go }) => {
    await ev(() => { S.settings.quickAddMode = "ticktick"; saveSettings(); }); await go("inbox");
    let t = await qa("Call mom tomorrow"); ok(t.title === "Call mom" && t.due === "2026-11-17", "default: date words removed, due set");
    await ev(() => { S.settings.cleanDates = false; saveSettings(); });
    t = await qa("Email Ana tomorrow"); ok(t.title === "Email Ana tomorrow" && t.due === "2026-11-17", "switch off: title keeps 'tomorrow', due still set");
    t = await qa("Pay rent tomorrow !high"); ok(t.title === "Pay rent tomorrow" && t.priority === 3, "other tokens still removed");
  });

  /* W5U-03 Todoist 136: Add task above / below in the Inbox */
  await T("W5U-03", async ({ p, ev, ok, go, rows }) => {
    for (const t of ["Ab 1", "Ab 2", "Ab 3"]) await ev(t => createTask({ title: t, status: "inbox" }), t);
    await go("inbox"); const id2 = await ev(() => Object.values(S.tasks).find(t => t.title === "Ab 2").id);
    await p.click(`#viewBody .row[data-id="${id2}"]`, { button: "right" }); await settle(p); await p.click('#ctxMenu [data-cm="fx-add-below"]'); await settle(p);
    await p.keyboard.type("Ab 2b"); await p.keyboard.press("Enter"); await settle(p);
    let r = (await rows()).join("/"); ok(/Ab 1\/Ab 2\/Ab 2b\/Ab 3/.test(r), "below: " + r);
    const id1 = await ev(() => Object.values(S.tasks).find(t => t.title === "Ab 1").id);
    await p.click(`#viewBody .row[data-id="${id1}"]`, { button: "right" }); await settle(p); await p.click('#ctxMenu [data-cm="fx-add-above"]'); await settle(p);
    await p.keyboard.type("Ab 0"); await p.keyboard.press("Enter"); await settle(p);
    r = (await rows()).join("/"); ok(/Ab 0\/Ab 1\/Ab 2\/Ab 2b\/Ab 3/.test(r), "above: " + r);
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await go("inbox");
    r = (await rows()).join("/"); ok(/Ab 0\/Ab 1\/Ab 2\/Ab 2b\/Ab 3/.test(r), "order kept after reload");
  }, { noExamples: true });

  /* W5U-04 Todoist 132: "#Inbox /Reading" files the task in the Inbox section */
  await T("W5U-04", async ({ ev, ok, qa, go }) => {
    const sid = await ev(() => { S.settings.quickAddMode = "todoist"; S.settings.inboxSections = [{ id: "isR", name: "Reading", updatedAt: Date.now() }, { id: "isL", name: "Long reads", updatedAt: Date.now() }]; saveSettings(); return "isR"; });
    await go("today");
    let t = await qa("Short read #Inbox /Reading p2"); ok(t.title === "Short read" && t.sectionId === sid && t.status === "inbox" && !t.projectId && t.priority === 3, "section, inbox, title stripped, other tokens kept: " + JSON.stringify([t.title, t.sectionId, t.status, t.priority]));
    t = await qa("Essay #inbox /Long reads"); ok(t.title === "Essay" && t.sectionId === "isL", "multi-word section name");
    t = await qa("Plain #Inbox"); ok(t.title === "Plain" && t.status === "inbox" && !t.sectionId && !t.projectId && !(await ev(() => Object.values(S.projects).some(p => p.name === "Inbox"))), "#Inbox alone: no project named Inbox is created");
    await go("inbox"); ok(await ev(() => [...document.querySelectorAll('#viewBody [data-ox-isec="isR"] .row[data-id]')].some(r => S.tasks[r.dataset.id].title === "Short read")), "listed under the Reading section");
  }, { noExamples: true });

  /* W5U-05 Todoist: a task added on a day picked in the calendar gets the planned date */
  await T("W5U-05", async ({ ev, ok, qa, go }) => {
    await go("calendar"); await ev(() => { S.ui.calDay = "2026-11-19"; render(); });
    let t = await qa("Mindwtr cal task"); ok(t.due === "2026-11-19" && !t.planned, "Mindwtr style: due on the picked day");
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); render(); });
    t = await qa("Todoist cal task"); ok(t.planned === "2026-11-19" && !t.due, "Todoist style: planned (Todoist date), no deadline");
    t = await qa("Todoist with deadline {nov 25}"); ok(t.due === "2026-11-25", "a typed deadline still sets due");
  }, { noExamples: true });

  /* W5U-06 Todoist 142: "* " makes an uncompletable task */
  await T("W5U-06", async ({ ev, ok, qa, go, p }) => {
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); }); await go("inbox");
    const t = await qa("* Packing list header"); ok(t.title === "Packing list header" && t.uncompletable === true, "title stripped, uncompletable");
    ok(await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); return !!r && !r.querySelector('.check[data-act="toggle"]') && !!r.querySelector(".w5u-nocheck"); }, t.id), "row has no checkbox");
    await ev(id => completeTask(id), t.id); ok(await ev(id => S.tasks[id].status === "inbox", t.id), "completeTask leaves it open");
    await ev(id => openDrawer(id), t.id); await settle(p);
    ok(await ev(() => !document.querySelector('#drawer .d-title .check[data-act="toggle"]')), "no checkbox in the details either");
    await p.click('#drawer input[data-act-change="w5u-unc"]'); await settle(p);
    ok(await ev(id => !S.tasks[id].uncompletable, t.id), "the details switch makes it completable again");
    await ev(id => completeTask(id), t.id); ok(await ev(id => isDoneStatus(S.tasks[id]), t.id), "then it completes");
    await ev(() => { S.settings.quickAddMode = "mindwtr"; saveSettings(); }); const u = await qa("* not special in Mindwtr"); ok(!u.uncompletable, "other styles leave * alone");
  }, { noExamples: true });

  /* W5U-07 Todoist 24: suggested days by load */
  await T("W5U-07", async ({ ev, ok, p }) => {
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); ["2026-11-16", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-18", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21"].forEach((d, i) => createTask({ title: "Load " + i, status: "next", planned: d })); });
    const id = await ev(() => createTask({ title: "Where to put me", status: "next" }).id);
    await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, id); await settle(p);
    const days = await ev(() => [...document.querySelectorAll('#drawer [data-act="w5u-sugg"]')].map(b => b.dataset.v + ":" + b.querySelector("b").textContent + (b.classList.contains("light") ? ":L" : "")));
    ok(days.length === 7 && days[0] === "2026-11-16:2" && days[2] === "2026-11-18:3", "7 days with counts: " + days.join(" "));
    ok(days.filter(d => d.endsWith(":L")).join() === "2026-11-17:1:L,2026-11-22:0:L", "the two lightest days are suggested (" + days.filter(d => d.endsWith(":L")) + ")");
    ok(/Suggested days/.test(await p.textContent("#drawer")) && /least busy/.test(await p.textContent("#drawer")), "labelled Suggested days / least busy");
    await p.click('#drawer [data-act="w5u-sugg"][data-v="2026-11-22"]'); await settle(p);
    ok(await ev(id => S.tasks[id].planned === "2026-11-22" && !S.tasks[id].due, id), "Todoist style: a click sets the planned date");
    await ev(() => { S.settings.quickAddMode = "mindwtr"; saveSettings(); renderDrawer(); }); await settle(p); await p.click('#drawer [data-act="w5u-sugg"][data-v="2026-11-20"]');
    ok(await until(p, id => S.tasks[id].due === "2026-11-20", id), "Mindwtr style: a click sets the due date");
  }, { noExamples: true });

  /* W5U-08 MS To Do 75: due / reminder / repeat buttons on the add-task bar */
  await T("W5U-08", async ({ ev, ok, p, go }) => {
    await go("inbox"); await p.click("#qa");
    ok(await until(p, () => ["due", "rem", "rep"].every(k => { const b = document.querySelector(`#qaForm [data-act="w5u-qa-pop"][data-v="${k}"]`); return b && b.offsetParent; })), "three buttons visible while typing");
    await p.click('#qaForm [data-act="w5u-qa-pop"][data-v="due"]'); await settle(p); await p.click('.w5u-qapop [data-act="w5u-qa-set-due"]:nth-child(2)'); await settle(p);
    await p.click('#qaForm [data-act="w5u-qa-pop"][data-v="rem"]'); await settle(p); await p.click('.w5u-qapop [data-act="w5u-qa-set-rem"][data-v="2026-11-17T09:00"]'); await settle(p);
    await p.click('#qaForm [data-act="w5u-qa-pop"][data-v="rep"]'); await settle(p); await p.click('.w5u-qapop [data-act="w5u-qa-set-rep"][data-v="week"]'); await settle(p);
    ok(/Due/.test(await p.textContent("#w5uQaChips")) && /Weekly/.test(await p.textContent("#w5uQaChips")), "chips show the choices");
    await p.fill("#qa", "Water plants"); await p.press("#qa", "Enter"); await settle(p);
    const t = await ev(() => Object.values(S.tasks).find(x => x.title === "Water plants"));
    ok(t.due === "2026-11-17" && t.reminders.some(r => r.at === "2026-11-17T09:00") && t.recurrence && t.recurrence.freq === "week", "the task gets due, reminder and repeat: " + JSON.stringify([t.due, t.reminders, t.recurrence && t.recurrence.freq]));
    ok(await ev(() => !document.querySelector("#w5uQaChips") || document.querySelector("#w5uQaChips").hidden), "choices clear after adding");
    const u = await (async () => { await p.fill("#qa", "Next one"); await p.press("#qa", "Enter"); await settle(p); return ev(() => Object.values(S.tasks).find(x => x.title === "Next one")); })();
    ok(!u.due && !u.recurrence, "the next task is plain");
  }, { noExamples: true });
  await T("W5U-08n", async ({ ev, ok, p }) => {
    await p.click("#qa"); await settle(p); await p.click('#qaForm [data-act="w5u-qa-pop"][data-v="rem"]');
    ok(await until(p, () => document.documentElement.scrollWidth <= innerWidth + 1 && (() => { const r = document.querySelector(".w5u-qapop").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()), "400px dark: bar and popover fit");
  }, { width: 400, dark: true });

  /* W5U-09 MS To Do 39/54: the To Do key preset turns on confirm-before-delete the first time */
  await T("W5U-09", async ({ ev, ok, p, go }) => {
    ok(await ev(() => S.settings.confirmDelete !== true), "off by default (Mindwtr)");
    await go("settings/keyboard"); await p.selectOption('#viewBody select[data-k="keyPreset"]', "mstodo"); await settle(p);
    ok(await ev(() => S.settings.keyPreset === "mstodo" && S.settings.confirmDelete !== true), "choosing Microsoft To Do doesn't switch it on by itself (C65)");
    await p.waitForSelector('#toasts .ol-toast button', { state: "attached" }); await ev(() => document.querySelector("#toasts .ol-toast button").click()); await p.waitForSelector('#modalWrap [data-cho-pick]');
    await p.click('#modalWrap [data-act="cho-apply"]');
    ok(await until(p, () => S.settings.confirmDelete === true), "confirming the offer turns it on");
    await ev(() => { S.settings.confirmDelete = false; saveSettings(); }); await go("settings/keyboard");
    await p.selectOption('#viewBody select[data-k="keyPreset"]', "standard"); await settle(p); await p.selectOption('#viewBody select[data-k="keyPreset"]', "mstodo"); await settle(p);
    ok(await ev(() => S.settings.confirmDelete === false), "only the first time: a later switch keeps the user's choice");
  }, { noExamples: true });

  /* W5U-10 SP-K07: SP task keys are rebindable */
  await T("W5U-10", async ({ ev, ok, p, go, blur }) => {
    await ev(() => { S.settings.keyPreset = "superprod"; saveSettings(); });
    const a = await ev(() => createTask({ title: "Rebind me", status: "next" }).id);
    await go("settings/keyboard");
    const ids = await ev(() => [...document.querySelectorAll('#viewBody [data-act="ux-rebind"]')].map(b => b.dataset.v));
    ok(["spTrack", "spEstimate", "spSchedule", "spTags", "spMoveProject", "spSubtask", "spNotes", "spBacklog", "spMoveUp", "spMoveTop"].every(k => ids.includes(k)), "SP task keys listed: " + ids.filter(i => /^sp/.test(i)).join(","));
    ok(await ev(() => /Start or stop time tracking/.test(document.querySelector('#viewBody [data-kact="spTrack"]').textContent) && /\bY\b/.test(document.querySelector('#viewBody [data-kact="spTrack"] .ux-kkey').textContent)), "default key Y shown");
    await p.click('#viewBody [data-act="ux-rebind"][data-v="spTrack"]'); await settle(p); await p.keyboard.press("Shift+KeyQ");
    ok(await until(p, () => S.settings.keyMap.spTrack === "Q"), "recorded Shift+Q");
    await go("next"); const sel = () => ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(r => r.dataset.id === id) - 1; kbMove(1); }, a);
    await sel(); await blur(); await p.keyboard.press("y"); await settle(p); ok(await ev(() => !S.settings.tracking), "old key Y no longer starts tracking");
    await sel(); await blur(); await p.keyboard.press("Shift+KeyQ"); ok(await until(p, id => S.settings.tracking && S.settings.tracking.taskId === id, a), "new key starts tracking");
    await p.keyboard.press("Shift+KeyQ"); await settle(p); ok(await ev(() => !S.settings.tracking), "and stops it");
    await sel(); await blur(); await p.keyboard.press("g"); ok(await until(p, id => S.openId === id && document.activeElement && document.activeElement.id === "d-newtag", a), "G edits tags in the SP preset");
  }, { noExamples: true });

  /* W5U-11 SP: break message and sound, rising pitch, complete-project flow */
  await T("W5U-11", async ({ ev, ok, p, go, wait, blur }) => {
    await go("settings/time");
    ok(await p.locator('#viewBody input[data-k="sp.breakMsg"]').count() === 1 && await p.locator('#viewBody select[data-act-change="w5u-brk-sound"]').count() === 1, "break message and break sound in Settings → Time");
    await p.fill('#viewBody input[data-k="sp.breakMsg"]', "Stretch and refill your water"); await p.locator('#viewBody input[data-k="sp.breakMsg"]').dispatchEvent("change");
    await p.selectOption('#viewBody select[data-act-change="w5u-brk-sound"]', "bell"); await settle(p); await blur();
    ok(await ev(() => S.settings.sp.breakMsg === "Stretch and refill your water" && S.settings.sp.breakSound === "bell"), "saved");
    await ev(() => { W5U.sounds.length = 0; window.__n = []; window.sysNotify = (t, b) => window.__n.push(t + "|" + b); spBreakAlertFx("1h 0m"); SPX.breakAlert = true; renderAlerts(); });
    ok(await ev(() => W5U.sounds.includes("break:bell") && window.__n[0] === "Time for a break|Stretch and refill your water"), "break plays its own sound and shows the message in the notification");
    ok(await ev(() => /Stretch and refill your water/.test(document.querySelector("#alerts").textContent)), "message on the break card");
    await ev(() => { SPX.breakAlert = false; renderAlerts(); });
    const pitches = await ev(() => [w5uDonePitch(), w5uDonePitch(), w5uDonePitch()]);
    ok(pitches[0] < pitches[1] && pitches[1] < pitches[2], "pitch rises for completions in a row: " + pitches.map(x => x.toFixed(3)));
    await p.clock.fastForward(180000); ok(await ev(() => w5uDonePitch()) === 1, "back to normal after a pause");
    await ev(() => { S.settings.doneSoundRise = false; saveSettings(); }); ok(await ev(() => [w5uDonePitch(), w5uDonePitch()].every(x => x === 1)), "switch off: constant pitch");
    ok(await ev(() => /pitch/.test(String(SOUNDS.chime))), "chime() takes a pitch"); // the sound itself: a build strips the comment in chime()
    // complete project: choose what happens to open tasks, then a summary
    const r = await ev(() => { const pj = createProject({ name: "Garage" }); const other = createProject({ name: "House" }); const a = createTask({ title: "Sweep", status: "next", projectId: pj.id }); const b = createTask({ title: "Sort tools", status: "next", projectId: pj.id }); const c = createTask({ title: "Buy shelves", status: "next", projectId: pj.id }); completeTask(c.id); return { pj: pj.id, other: other.id, a: a.id, b: b.id }; });
    await ev(() => closeModal()); await go("project-" + r.pj);
    await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await wait(); await p.click('.pj-pop [data-act="pj-complete-ask"]'); await wait();
    ok(/What should happen to the open tasks/.test(await p.textContent(".pj-pop")), "asks what happens to the 2 open tasks");
    await p.selectOption('.pj-pop select[data-act-change="w5u-pc-open"]', "inbox"); await settle(p);
    ok(/move to the Inbox/.test(await p.textContent(".pj-pop .pj-confirm")), "confirmation text follows the choice");
    await p.click('.pj-pop [data-act="pj-complete"]'); await settle(p);
    const st = await ev(r => ({ p: S.projects[r.pj].status, a: [S.tasks[r.a].status, S.tasks[r.a].projectId], b: S.tasks[r.b].status }), r);
    ok(st.p === "archived" && st.a[0] === "inbox" && !st.a[1] && st.b === "inbox", "project complete; open tasks moved to the Inbox: " + JSON.stringify(st));
    const sum = await p.textContent("#modalWrap"); ok(/“Garage” is complete/.test(sum) && /tasks done/.test(sum) && /2 open tasks moved to the Inbox/.test(sum), "summary shown: " + sum.replace(/\s+/g, " ").slice(0, 120));
    await p.click('#modalWrap [data-act="close-modal"]');
    // mark done (default) still works with the old inline text
    const r2 = await ev(() => { const pj = createProject({ name: "Shed" }); createTask({ title: "Paint", status: "next", projectId: pj.id }); return pj.id; });
    await go("project-" + r2); await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await wait(); await p.click('.pj-pop [data-act="pj-complete-ask"]'); await wait();
    ok(/1 open task will be marked done/.test(await p.textContent(".pj-pop .pj-confirm")), "default text unchanged");
    await p.click('.pj-pop [data-act="pj-complete"]'); await settle(p);
    ok(await ev(id => all().filter(t => t.projectId === id).every(t => isDoneStatus(t)), r2) && /1/.test(await p.textContent("#modalWrap .w5u-tile")), "mark done: tasks done, summary counts them");
  }, { noExamples: true });

  /* W5U-12 TickTick: habit archive, focus records by hand, monthly lunar repeat, more ambient sounds */
  await T("W5U-12", async ({ ev, ok, p, go }) => {
    await ev(() => { S.settings.counters = [{ id: "h1", title: "Water", type: "click", countOnDay: { "2026-11-15": 3 } }, { id: "h2", title: "Read", type: "click", remindAt: "09:00" }]; saveSettings(); });
    await go("habits"); await p.click('#viewBody [data-act="w5u-habit-archive"][data-v="h1"]'); await settle(p);
    ok(await ev(() => !/Water/.test([...document.querySelectorAll("#viewBody .sp-counter")].map(x => x.textContent).join()) && /Archived habits \(1\)/.test(document.querySelector("#viewBody").textContent)), "archived habit leaves the cards; Archived habits (1)");
    ok(await ev(() => { const h = S.settings.counters.find(c => c.id === "h1"); return h.archived && h.countOnDay["2026-11-15"] === 3 && S.settings.counters.length === 2; }), "history kept");
    await ev(() => { const h = S.settings.counters.find(c => c.id === "h2"); h.title = "Read more"; saveSettings(); }); // editing a live habit keeps the archived one
    await p.click('#viewBody [data-act="w5u-habit-showarch"]'); await settle(p); await p.click('#viewBody [data-act="w5u-habit-unarchive"][data-v="h1"]'); await settle(p);
    ok(await ev(() => /Water/.test(document.querySelector("#viewBody").textContent) && S.settings.counters.length === 2 && !S.settings.counters.find(c => c.id === "h1").archived), "unarchive brings it back");
    // focus records
    const tid = await ev(() => createTask({ title: "Write report", status: "next" }).id);
    await go("focus-stats"); await p.click('#viewBody [data-act="w5u-frec-add"]'); await settle(p);
    await p.fill('#modalWrap input[name="day"]', "2026-11-15"); await p.fill('#modalWrap input[name="start"]', "14:00"); await p.fill('#modalWrap input[name="minutes"]', "40");
    await p.selectOption('#modalWrap select[name="task"]', tid); await p.fill('#modalWrap textarea[name="note"]', "Draft done"); await p.click("#modalWrap button.primary"); await settle(p);
    let rec = await ev(() => (S.settings.metrics["2026-11-15"] || {}).focusSessions || []);
    ok(rec.length === 1 && rec[0].minutes === 40 && rec[0].note === "Draft done" && new Date(rec[0].start).getHours() === 14, "record added by hand");
    ok(/40m/.test(await p.textContent("#viewBody")) && /Write report/.test(await p.textContent("#viewBody")), "listed in Focus records and By task");
    await p.click('#viewBody [data-act="w5u-frec-edit"]'); await settle(p); await p.fill('#modalWrap input[name="minutes"]', "55"); await p.fill('#modalWrap input[name="day"]', "2026-11-14"); await p.click("#modalWrap button.primary"); await settle(p);
    rec = await ev(() => [((S.settings.metrics["2026-11-15"] || {}).focusSessions || []).length, ((S.settings.metrics["2026-11-14"] || {}).focusSessions || [])[0]]);
    ok(rec[0] === 0 && rec[1].minutes === 55 && rec[1].note === "Draft done", "edit moves it to the new day with the new length");
    await p.click('#viewBody [data-act="w5u-frec-del"]'); await settle(p); await p.click('#viewBody [data-act="w5u-frec-del"]'); await settle(p);
    ok(await ev(() => !((S.settings.metrics["2026-11-14"] || {}).focusSessions || []).length), "delete needs a second click, then removes it");
    // monthly lunar repeat
    const nx = await ev(() => [W5U.lunarMonthNext("2026-11-16"), W5U.lunarMonthNext("2026-12-15")]);
    const ld = await ev(d => d.map(x => new Intl.DateTimeFormat("en-u-ca-chinese", { day: "numeric" }).format(parseYmd(x))), [nx[0], "2026-11-16"]);
    ok(nx[0] > "2026-12-05" && nx[0] < "2026-12-25" && ld[0] === ld[1], "next month, same lunar day: " + nx[0] + " (" + ld.join("/") + ")");
    const lid = await ev(() => createTask({ title: "Lunar monthly", status: "next", due: "2026-11-16" }).id);
    await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, lid); await settle(p);
    await p.selectOption('#drawer select[data-act-change="tt-srep"]', "lunarM"); await settle(p);
    await ev(id => completeTask(id), lid); await settle(p);
    const nt = await ev(() => Object.values(S.tasks).find(t => t.title === "Lunar monthly" && isOpen(t)));
    ok(nt && nt.due === nx[0] && nt.ttRepeat.kind === "lunarM", "completing creates the next monthly lunar occurrence: " + (nt && nt.due));
    // ambient sounds
    await go("settings/time"); const opts = await ev(() => [...document.querySelectorAll('#viewBody select[data-k="noise"] option')].map(o => o.value));
    ok(["white", "rain", "brown", "ocean", "wind", "fire", "stream"].every(k => opts.includes(k)), "ambient sounds: " + opts.join(","));
    ok(await ev(() => { const ac = new OfflineAudioContext(1, 8000, 8000); return W5U.noiseKinds().every(k => { const b = w5uNoiseBuffer(ac, k); const d = b.getChannelData(0); let e = 0; for (let i = 0; i < d.length; i += 97) e += Math.abs(d[i]); return b.duration === 12 && e > 0; }); }), "each new sound renders a 12 s loop");
  }, { noExamples: true });

  /* W5U-13 Things: Magic Plus, type a day into When, Cmd+E / Shift+Cmd+M, Convert to project default */
  await T("W5U-13", async ({ ev, ok, p, go, rows, blur }) => {
    const r0 = await ev(() => { const k = createProject({ name: "Order test" }); k.sections = [{ id: "sh1", title: "First" }]; saveProject(k); const ids = ["One", "Two", "Three", "Four"].map((t, i) => createTask({ title: t, projectId: k.id, sectionId: "sh1", status: "next", order: i }).id); return { k: k.id, ids }; });
    await go("project-" + r0.k);
    ok(await p.locator(".magic-plus:visible").count() === 1, "floating + on a project list");
    const drag = async (id, dy, dx) => { await p.locator(`#viewBody .row[data-id="${id}"]`).evaluate(el => el.scrollIntoView({ block: "center" })); await settle(p); // a taller header (more toolbar rows) can push the row below the fold
      // condition waits, not fixed ones: on a slow runner (WebKit in CI) the row or the button can still be drawing, and
      // the drop's form can take longer than 200 ms to appear
      const plus = p.locator(".magic-plus"), target = p.locator(`#viewBody .row[data-id="${id}"]`);
      await plus.waitFor({ state: "visible", timeout: 5000 }); await target.waitFor({ state: "visible", timeout: 5000 });
      const b = await plus.boundingBox(); const row = await target.boundingBox();
      await p.mouse.move(b.x + 24, b.y + 24); await p.mouse.down(); await p.mouse.move(b.x + 10, b.y + 10, { steps: 3 });
      await p.mouse.move(dx != null ? row.x + dx : row.x + row.width / 2, row.y + row.height / 2 + dy, { steps: 8 });
      const line = await p.waitForFunction(() => !!document.querySelector(".w5u-mp-line"), null, { timeout: 3000 }).then(() => true, () => false);
      await p.mouse.up(); await settle(p); return line; };
    /** Whether selector shows up within 5 s (the form a drop opens). */
    const appears = sel => p.waitForSelector(sel, { timeout: 5000 }).then(() => true, () => false);
    ok(await drag(r0.ids[2], -8), "an insertion line follows the drag");
    ok(await appears("#viewBody form.fx-ins input"), "dropping above Three opens an inline to-do there");
    await p.keyboard.type("Two and a half"); await p.keyboard.press("Enter"); await settle(p);
    ok((await rows()).join() === "One,Two,Two and a half,Three,Four", "inserted at the drop point: " + (await rows()).join());
    await drag(r0.ids[2], 8, 10); // left edge, below Three: a heading
    ok(await appears("#viewBody form.w5u-hd-ins input"), "left edge: heading form");
    await p.keyboard.type("Later"); await p.keyboard.press("Enter"); await settle(p);
    const hd = await ev(r => { const pj = S.projects[r.k]; const s = pj.sections.find(x => x.title === "Later"); return { order: pj.sections.map(x => x.title), four: S.tasks[r.ids[3]].sectionId === (s && s.id), three: S.tasks[r.ids[2]].sectionId }; }, r0);
    ok(hd.order.join() === "First,Later" && hd.four && hd.three === "sh1", "heading added after First; Four moved under it: " + JSON.stringify(hd));
    await p.click(".magic-plus"); ok(await until(p, () => document.activeElement && document.activeElement.id === "qa"), "a plain click focuses quick add");
    await go("settings"); ok(await p.locator(".magic-plus:visible").count() === 0, "hidden on Settings");
    // When: type a day
    const id = await ev(() => createTask({ title: "When typed", status: "inbox" }).id); await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, id); await settle(p);
    await p.fill("#drawer .w5u-when-nl", "in 3 days"); await p.press("#drawer .w5u-when-nl", "Enter");
    ok(await until(p, id => S.tasks[id].planned === "2026-11-19" && S.tasks[id].status === "next", id), "typing 'in 3 days' sets When (planned)");
    await p.fill("#drawer .w5u-when-nl", "someday"); await p.press("#drawer .w5u-when-nl", "Enter");
    ok(await until(p, id => S.tasks[id].status === "someday", id), "'someday' works too");
    await ev(() => closeDrawer());
    // Things keys
    await ev(() => { S.settings.keyPreset = "things"; saveSettings(); }); const e1 = await ev(() => createTask({ title: "Evening one", status: "next" }).id);
    await go("next"); await ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(r => r.dataset.id === id) - 1; kbMove(1); }, e1); await blur();
    await p.keyboard.press("Control+e"); await settle(p); ok(await ev(id => !!S.tasks[id].evening, e1), "Ctrl/Cmd+E puts it in This Evening");
    await ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(r => r.dataset.id === id) - 1; kbMove(1); }, e1); await blur();
    await p.keyboard.press("Control+Shift+M"); await settle(p); ok(await p.locator("#modalWrap .fx-qm-q").count() === 1, "Ctrl/Cmd+Shift+M opens Quick Move");
    await ev(() => closeModal());
    // Convert to project: checklist → to-dos on by default with the Things keys
    const cid = await ev(() => createTask({ title: "Plan party", status: "next", steps: [{ id: "a", text: "Invite", done: false }, { id: "b", text: "Cake", done: true }] }).id);
    await ev(id => openDrawer(id), cid); await ev(() => ACT["d-to-project"]());
    ok(await until(p, () => document.querySelector('#modalWrap input[name="expand"]').checked), "Things keys: expansion checked by default");
    await ev(() => { closeModal(); S.settings.keyPreset = "standard"; saveSettings(); ACT["d-to-project"](); }); await settle(p);
    ok(await ev(() => !document.querySelector('#modalWrap input[name="expand"]').checked), "Standard (Mindwtr): unchecked each time");
    await ev(() => { closeModal(); S.settings.toProjExpand = "on"; saveSettings(); ACT["d-to-project"](); });
    ok(await until(p, () => document.querySelector('#modalWrap input[name="expand"]').checked), "Settings can make it always on");
  }, { noExamples: true });
  await T("W5U-13n", async ({ ev, ok, go }) => {
    const pid = await ev(() => { const k = createProject({ name: "Phone" }); createTask({ title: "Row", status: "next", projectId: k.id }); return k.id; });
    await go("project-" + pid);
    ok(await ev(() => { const b = document.querySelector(".magic-plus").getBoundingClientRect(); return b.right <= innerWidth && b.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth + 1; }), "400px dark: + inside the screen, no horizontal scroll");
  }, { width: 400, dark: true, noExamples: true });

  /* W5U-14 Voice dictation through the Web Speech API (fake recogniser), and nothing when it's absent */
  const FAKE_SR = () => { window.__srs = []; window.webkitSpeechRecognition = class { constructor() { window.__srs.push(this); } start() { setTimeout(() => this.onstart && this.onstart(), 10); setTimeout(() => { const res = [Object.assign([{ transcript: "buy milk tomorrow" }], { isFinal: true })]; this.onresult && this.onresult({ resultIndex: 0, results: res }); }, 40); } stop() { setTimeout(() => this.onend && this.onend(), 10); } }; delete window.SpeechRecognition; };
  await T("W5U-14", async ({ ev, ok, p, wait, go }) => {
    await go("inbox");
    // the button is drawn by the lazily loaded "ai" group (js/ai/speech-and-suggestions.js): wait for it rather than look once
    await p.waitForSelector('#qaForm [data-act="px-dict"]', { state: "attached", timeout: 10000 }).catch(() => {});
    ok(await p.locator('#qaForm [data-act="px-dict"]').count() === 1, "microphone button in quick add");
    await p.click('#qaForm [data-act="px-dict"]'); await wait(150);
    ok(await p.inputValue("#qa") === "buy milk tomorrow", "dictated text lands in quick add");
    await p.click('#qaForm [data-act="px-dict"]'); await wait(100);
    ok(await ev(() => DICT.state === "idle" && !DICT.target), "stop ends dictation");
    const id = await ev(() => createTask({ title: "Notes here", status: "next" }).id); await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, id); await wait(250);
    await p.click('#drawer [data-act="px-dict"][data-v="notes"]');
    ok(await until(p, id => /buy milk tomorrow/.test(S.tasks[id].notes || ""), id), "dictation into task notes");
  }, { init: FAKE_SR, noExamples: true });
  await T("W5U-14b", async ({ ok, p, go }) => {
    await go("inbox"); ok(await p.locator('#qaForm [data-act="px-dict"]').count() === 0, "no Web Speech API: no button, no errors");
  }, { init: () => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; }, noExamples: true });

  /* W5U-15 The next-action prompt only appears in context */
  await T("W5U-15", async ({ ev, ok, p, go, wait }) => {
    const r = await ev(() => { const pj = createProject({ name: "Solo" }); const a = createTask({ title: "Only step", status: "next", projectId: pj.id }); const b = createTask({ title: "Last step", status: "next", projectId: createProject({ name: "Other" }).id }); return { pj: pj.id, a: a.id, b: b.id, pb: b.projectId }; });
    await go("settings/general"); await p.clock.fastForward(3000); await ev(id => completeTask(id), r.a); await wait(600);
    ok(await ev(() => document.querySelector("#modalWrap").hidden), "completed through the API on an unrelated page: no prompt");
    await go("project-" + r.pb); await p.click(`#viewBody .row[data-id="${r.b}"] [data-act="toggle"]`); await wait(700);
    ok(/next action for Other/.test(await p.textContent("#modalWrap")), "completed by hand on its project page: the prompt appears");
    await ev(() => closeModal());
    const c = await ev(pid => createTask({ title: "Again", status: "next", projectId: pid }).id, r.pb); await go("project-" + r.pb);
    await ev(id => completeTask(id), c); await ev(() => go("progress")); await wait(600);
    ok(await ev(() => document.querySelector("#modalWrap").hidden), "the page changed before the prompt was due: no prompt");
  }, { noExamples: true });

  console.log(fails.length ? `\n${fails.length} failed, ${n} checks passed` : `\nwave5-ui: all ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
