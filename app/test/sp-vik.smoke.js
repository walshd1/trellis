/* Super Productivity and Vikunja gap closers (js/tasks/sp-vikunja-extras.js and its call sites). Test ids SV-xx are cited in
   docs/benchmarks/FULL-SUPERPROD.md and FULL-VIKUNJA.md. Run: NODE_PATH=/opt/node22/lib/node_modules node test/sp-vik.smoke.js */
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
  await p.goto(APP + (o.query || "") + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  if (o.examples !== false) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(200); }
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(200));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
  const hl = title => ev(t => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); const rs = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rs.findIndex(r => S.tasks[r.dataset.id].title === t); }, title);
  const mode = m => ev(m => { S.settings.quickAddMode = m; saveSettings(); }, m);
  try { await fn({ p, ev, wait, ok, go, rows, hl, mode }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await chromium.launch();

  /* ---------- Super Productivity ---------- */
  await T("SV-01", async ({ p, ev, wait, ok, go, rows, hl }) => { // SP-K06 move up / down / top / bottom; SP-T03 order kept
    await ev(() => { ["Mv A", "Mv B", "Mv C", "Mv D"].forEach((x, i) => createTask({ title: x, status: "inbox", createdAt: Date.now() + i })); });
    await go("inbox");
    const mine = async () => (await rows()).filter(x => /^Mv /.test(x)).join();
    ok(await mine() === "Mv A,Mv B,Mv C,Mv D", "starting order");
    await hl("Mv A"); await p.keyboard.press("Control+Shift+ArrowDown"); await wait();
    ok(await mine() === "Mv B,Mv A,Mv C,Mv D", "Ctrl+Shift+Down moves the highlighted task down");
    ok(await ev(() => S.tasks[Object.keys(S.tasks).find(k => S.tasks[k].title === "Mv A")] === kbTask()), "highlight follows the moved task");
    await hl("Mv D"); await p.keyboard.press("Control+Alt+ArrowUp"); await wait();
    ok((await rows())[0] === "Mv D", "Ctrl+Alt+Up moves it to the top of the list");
    await hl("Mv B"); await p.keyboard.press("Control+Alt+ArrowDown"); await wait();
    const r = await rows(); ok(r[r.length - 1] === "Mv B", "Ctrl+Alt+Down moves it to the bottom");
    await hl("Mv C"); await p.keyboard.press("Control+Shift+ArrowUp"); await wait();
    const before = await mine();
    await go("next"); await go("inbox");
    ok(await mine() === before, "the hand-made order is kept when the list is shown again: " + before);
    // My Day (SP Today list) keeps a manual order too
    await ev(() => ["Day 1", "Day 2", "Day 3"].forEach((x, i) => createTask({ title: x, status: "next", myDay: today(), createdAt: Date.now() + i }))); await go("myday");
    const day = async () => (await rows()).filter(x => /^Day /.test(x)).join();
    const d0 = await day(); await hl(d0.split(",")[2]); await p.keyboard.press("Control+Alt+ArrowUp"); await wait();
    ok((await day()).split(",")[0] === d0.split(",")[2], "My Day: a task moved to the top stays there");
    // a sorted list refuses with a hint instead of silently doing nothing
    await ev(() => { lpSet("sort:inbox", "title"); headKey = null; }); await go("inbox"); await hl("Mv A");
    await p.keyboard.press("Control+Shift+ArrowUp"); await wait();
    ok(await ev(() => [...document.querySelectorAll("#toasts .toast")].some(x => /sorted by/.test(x.textContent))), "a sorted list explains why the task didn't move");
    await ev(() => lpSet("sort:inbox", null));
  });

  await T("SV-02", async ({ p, ev, wait, ok, go, rows, hl }) => { // SP-K06 in a project (manual order) and in Focus
    const pid = await ev(() => { const pr = createProject({ name: "Move P" }); ["P1", "P2", "P3"].forEach((x, i) => createTask({ title: x, status: "next", projectId: pr.id, createdAt: Date.now() + i })); return pr.id; });
    await go("project-" + pid);
    const mine = async () => (await rows()).filter(x => /^P\d$/.test(x)).join();
    const r0 = await mine(); await hl(r0.split(",")[2]); await p.keyboard.press("Control+Alt+ArrowUp"); await wait(250);
    ok((await mine()).split(",")[0] === r0.split(",")[2], "project list: moved to the top with the project's own manual order");
    ok(await ev(([pid, t]) => { const p = S.projects[pid]; const x = Object.values(S.tasks).find(z => z.title === t); return x.pos[p.viewId] === 0; }, [pid, r0.split(",")[2]]), "stored as the list view's position (same order drag uses)");
    await ev(() => ["F1", "F2"].forEach((x, i) => createTask({ title: x, status: "next", focused: true, focusOrder: i }))); await go("focus");
    const f = async () => (await rows()).filter(x => /^F\d$/.test(x)).join();
    await hl("F2"); await p.keyboard.press("Control+Shift+ArrowUp"); await wait();
    ok(await f() === "F2,F1", "Focus: Today's Focus order changes");
    ok(await ev(() => Object.values(S.tasks).find(z => z.title === "F2").focusOrder === 0), "…stored as the focus order");
  });

  await T("SV-03", async ({ p, ev, wait, ok, go, rows, hl }) => { // SP-S04 reorder subtasks within the parent
    const ids = await ev(() => { const par = createTask({ title: "Parent S", status: "next" }); const k = ["Kid 1", "Kid 2", "Kid 3"].map(x => createTask({ title: x, status: "next" })); k.forEach(c => relateTasks(par.id, c.id, "subtask")); return [par.id, ...k.map(c => c.id)]; });
    await go("next");
    await hl("Kid 3"); await p.keyboard.press("Control+Alt+ArrowUp"); await wait();
    const kids = await ev(id => Engine.childrenOf(S.tasks[id], S.tasks).map(t => t.title).join(), ids[0]);
    ok(kids === "Kid 3,Kid 1,Kid 2", "the parent's subtask order changes: " + kids);
    const shown = (await rows()).filter(x => /^Kid/.test(x)).join();
    ok(shown === "Kid 3,Kid 1,Kid 2", "rows show the new order under the parent: " + shown);
    ok(await ev(ids => { S.tasks[ids[0]].sequential = true; const m = Engine.laterMap(S.projects, all()); const r = !m.has(ids[3]) && m.has(ids[1]); S.tasks[ids[0]].sequential = false; return r; }, ids), "a sequential group follows the new order: Kid 3 is available first, Kid 1 is later in sequence");
    await hl("Kid 3"); await p.keyboard.press("Control+Shift+ArrowDown"); await wait();
    ok((await ev(id => Engine.childrenOf(S.tasks[id], S.tasks).map(t => t.title).join(), ids[0])) === "Kid 1,Kid 3,Kid 2", "Ctrl+Shift+Down moves a subtask one place");
  });

  await T("SV-04", async ({ p, ev, wait, ok, go, rows }) => { // SP-C18…C21 add bar extras
    await ev(() => { S.settings.quickAddMode = "mindwtr"; saveSettings(); }); await go("inbox");
    await p.click("#qa");
    ok(await ev(() => document.querySelector("#spvQaBar").classList.contains("on")), "add bar options show while the add bar is focused");
    // Alt+3 top
    await p.keyboard.press("Alt+Digit3"); await wait();
    ok(await ev(() => S.settings.spvAddTop === true), "Alt+3 switches new tasks to the top");
    await p.fill("#qa", "Newest on top"); await p.press("#qa", "Enter"); await wait(250);
    ok((await rows())[0] === "Newest on top", "the new task is added at the top of the list");
    await p.click("#qa"); await p.keyboard.press("Alt+Digit3"); await wait();
    // Alt+4 project, Alt+6 tags, Alt+7 estimate, Alt+5 plan, Alt+9 deadline, Alt+8 repeat
    const pick = async (key, fill) => { await p.click("#qa"); await p.keyboard.press(key); await wait(); await fill(); await p.locator("#modalWrap form").evaluate(f => f.requestSubmit()); await wait(); };
    const pid = await ev(() => Object.values(S.projects).find(x => x.name === "Refresh the kitchen").id);
    await pick("Alt+Digit4", () => p.selectOption('#modalWrap select[name="v"]', pid));
    await pick("Alt+Digit6", () => p.fill('#modalWrap input[name="v"]', "errands, home"));
    await pick("Alt+Digit7", () => p.fill('#modalWrap input[name="v"]', "45m"));
    await pick("Alt+Digit5", () => p.fill('#modalWrap input[name="d"]', "2026-11-18"));
    await pick("Alt+Digit9", async () => { await p.fill('#modalWrap input[name="d"]', "2026-11-20"); await p.fill('#modalWrap input[name="tm"]', "17:00"); });
    await pick("Alt+Digit8", () => p.selectOption('#modalWrap select[name="v"]', "week"));
    ok(await ev(() => document.querySelectorAll("#spvQaBar .spv-qa-chips .chip").length) === 6, "picked fields show as chips in the add bar");
    ok(await ev(() => document.activeElement && document.activeElement.id === "qa"), "focus returns to the add bar after a picker");
    // Alt+2 note, Ctrl+Enter in the note adds the task
    await p.keyboard.press("Alt+Digit2"); await wait();
    await p.fill("#qa", "Buy grout");
    await p.fill("#spvQaNote", "Grey, 2 kg"); await p.press("#spvQaNote", "Control+Enter"); await wait(250);
    const t = await ev(() => Object.values(S.tasks).find(x => x.title === "Buy grout"));
    ok(t && t.projectId === pid && t.tags.includes("errands") && t.tags.includes("home") && t.estimate === 45 && t.planned === "2026-11-18" && t.due === "2026-11-20T17:00" && t.recurrence && t.recurrence.freq === "week", "the task gets the picked project, tags, estimate, plan date, deadline and repeat: " + JSON.stringify(t && [t.projectId === pid, t.tags, t.estimate, t.planned, t.due, t.recurrence && t.recurrence.freq]));
    ok(t.notes === "Grey, 2 kg", "the note field becomes the task's notes");
    ok(await ev(() => !document.querySelectorAll("#spvQaBar .spv-qa-chips .chip").length), "picked fields reset after adding");
    // Alt+1 search mode adds an existing task to the current list (My Day)
    await go("myday"); await p.click("#qa"); await p.keyboard.press("Alt+Digit1"); await wait();
    ok(await ev(() => document.querySelector("#qa").placeholder.includes("existing")), "Alt+1 switches the add bar to search mode");
    await p.fill("#qa", "grout"); await wait();
    ok(await ev(() => [...document.querySelectorAll("#spvQaRes .spv-res")].some(b => /Buy grout/.test(b.textContent))), "matching tasks are listed");
    await p.press("#qa", "Enter"); await wait(250);
    ok(await ev(() => Object.values(S.tasks).find(x => x.title === "Buy grout").myDay === today()), "Enter adds the existing task to My Day (no new task)");
    ok(await ev(() => Object.values(S.tasks).filter(x => x.title === "grout").length === 0), "no new task was created");
  });

  await T("SV-05", async ({ p, ev, wait, ok, go, mode }) => { // SP-C24 re-parse short syntax when a title is edited; SP-TT12 default estimate
    await mode("mindwtr");
    const id = await ev(() => createTask({ title: "Plain", status: "next" }).id);
    await ev(id => openDrawer(id), id); await wait();
    await p.fill("#d-title", "Call the plumber #home @phone"); await p.press("#d-title", "Enter"); await wait(250);
    const t = await ev(id => S.tasks[id], id);
    ok(t.title === "Call the plumber" && t.tags.includes("home") && t.contexts.includes("phone"), "tokens in an edited title become tags and contexts: " + JSON.stringify([t.title, t.tags, t.contexts]));
    await mode("superprod");
    await ev(id => openDrawer(id), id); await wait();
    await p.fill("#d-title", "Call the plumber 30m"); await p.press("#d-title", "Enter"); await wait(250);
    ok(await ev(id => S.tasks[id].estimate === 30 && S.tasks[id].title === "Call the plumber", id), "Super Productivity syntax: an estimate typed into the title is applied");
    await ev(() => { S.settings.spvReparse = false; saveSettings(); }); await ev(id => openDrawer(id), id); await wait();
    await p.fill("#d-title", "Keep #literal"); await p.press("#d-title", "Enter"); await wait(250);
    ok(await ev(id => S.tasks[id].title === "Keep #literal", id), "the setting turns re-reading off");
    // default estimates
    await ev(() => { S.settings.spvEstTask = 25; S.settings.spvEstSub = 10; saveSettings(); S.settings.keyPreset = "superprod"; }); await go("inbox");
    await p.fill("#qa", "Estimated by default"); await p.press("#qa", "Enter"); await wait(250);
    ok(await ev(() => Object.values(S.tasks).find(x => x.title === "Estimated by default").estimate === 25), "a new task gets the default estimate");
    await ev(() => { const r = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = r.findIndex(x => S.tasks[x.dataset.id].title === "Estimated by default"); document.activeElement.blur(); });
    await p.keyboard.press("a"); await wait(); await p.fill('#modalWrap input[name="title"]', "Child est"); await p.locator("#modalWrap form").evaluate(f => f.requestSubmit()); await wait(200);
    ok(await ev(() => Object.values(S.tasks).find(x => x.title === "Child est").estimate === 10), "a new subtask gets the subtask default estimate");
    ok(await ev(() => { const par = Object.values(S.tasks).find(x => x.title === "Estimated by default"); return [...document.querySelectorAll(`#viewBody .row[data-id="${par.id}"] .spv-est`)].length === 1; }), "SP-S06: the parent row shows its subtasks' estimate sum");
  });

  await T("SV-06", async ({ p, ev, wait, ok, go }) => { // SP-R06 keep every missed copy; SP-R11 template; SP-R12 inherit subtasks
    const id = await ev(() => createTask({ title: "Water garden", status: "next", due: addDays(today(), -21), recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1, behind: "all", tpl: { tags: ["garden"], priority: 3, estimate: 20 } } }).id);
    const made = await ev(() => spvSpawnMissed());
    const copies = await ev(() => Object.values(S.tasks).filter(t => t.title === "Water garden" && !t.deletedAt).map(t => [t.due, t.status, (t.tags || []).join(), t.priority, t.estimate]).sort());
    ok(made === 3 && copies.length === 4, "three missed weeks become three open copies (plus the original): " + JSON.stringify(copies));
    ok(copies.map(c => c[0]).join() === "2026-10-26,2026-11-02,2026-11-09,2026-11-16", "one copy per missed date, up to today");
    ok(copies.filter(c => c[2] === "garden" && c[3] === 3 && c[4] === 20).length === 3, "new copies get the repeat's tags, priority and estimate");
    ok(await ev(() => spvSpawnMissed()) === 0, "running again adds nothing");
    await ev(id => completeTask(id), id); await wait();
    ok(await ev(() => Object.values(S.tasks).filter(t => t.title === "Water garden" && !t.deletedAt).length) === 4, "completing an old copy adds no extra copy (its successor exists)");
    // inherit subtasks
    const rid = await ev(() => { const t = createTask({ title: "Weekly review SP", status: "next", due: today(), recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 } }); ["Clear desk", "Plan week"].forEach(x => relateTasks(t.id, createTask({ title: x, status: "next" }).id, "subtask")); return t.id; });
    await ev(id => openDrawer(id), rid); await wait();
    await p.check(`#drawer [data-act-change="spv-rep-inherit"]`); await wait();
    await p.fill(`#drawer [data-act-change="spv-rep-tpl"][data-k="notes"]`, "Use the checklist"); await p.locator(`#drawer [data-act-change="spv-rep-tpl"][data-k="notes"]`).evaluate(e => e.dispatchEvent(new Event("change", { bubbles: true }))); await wait();
    await ev(id => { closeDrawer(); completeTask(id); }, rid); await wait();
    const nx = await ev(id => { const n = Object.values(S.tasks).find(t => t.copiedFrom === id); return n && { kids: Engine.childrenOf(n, S.tasks).map(k => k.title + ":" + k.status).join(), notes: n.notes, due: n.due }; }, rid);
    ok(nx && nx.kids === "Clear desk:next,Plan week:next", "the next copy gets fresh copies of the subtasks: " + JSON.stringify(nx));
    ok(nx.notes === "Use the checklist" && nx.due === "2026-11-23", "…and the default notes");
  });

  await T("SV-07", async ({ p, ev, wait, ok, go }) => { // SP-R08 skip a single coming date / separate task; SP-R14 overview
    const id = await ev(() => createTask({ title: "Gym", status: "next", due: today(), recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 } }).id);
    await ev(id => openDrawer(id), id); await wait();
    const dates = await ev(() => [...document.querySelectorAll('#drawer [data-act="spv-rep-skip"]')].map(b => b.dataset.v));
    ok(dates[0] === "2026-11-23" && dates.length === 6, "the details panel lists the coming dates: " + dates.join());
    await p.click('#drawer [data-act="spv-rep-skip"][data-v="2026-11-23"]'); await wait();
    ok(await ev(id => S.tasks[id].recurrence.skipDates.includes("2026-11-23"), id), "Skip stores that one date");
    ok(await ev(id => !Recur.occurrences(S.tasks[id], "2026-11-17", "2026-12-31").map(d => d.slice(0, 10)).includes("2026-11-23"), id), "future repeats (Upcoming, Forecast) leave the skipped date out");
    await go("upcoming"); ok(await ev(() => ![...document.querySelectorAll("#viewBody [data-ghost]")].some(g => { const day = g.closest(".group"); return day && /23/.test(day.querySelector(".group-h").textContent) && S.tasks[g.dataset.ghost].title === "Gym"; })), "Upcoming shows no ghost row on the skipped day");
    await ev(id => { closeDrawer(); completeTask(id); }, id); await wait();
    ok(await ev(id => Object.values(S.tasks).find(t => t.copiedFrom === id).due === "2026-11-30", id), "completing the current copy jumps over the skipped date");
    const nid = await ev(id => Object.values(S.tasks).find(t => t.copiedFrom === id).id, id);
    await ev(id => openDrawer(id), nid); await wait();
    await p.click('#drawer [data-act="spv-rep-sep"][data-v="2026-12-07"]'); await wait();
    ok(await ev(() => Object.values(S.tasks).some(t => t.title === "Gym" && !t.recurrence && t.due === "2026-12-07")), "Separate task adds a normal task on that date");
    ok(await ev(id => S.tasks[id].recurrence.skipDates.includes("2026-12-07"), nid), "…and the series skips that day");
    await ev(() => closeDrawer()); await go("recurring");
    ok(await ev(() => document.querySelector("#viewBody .spv-rec") && /Gym/.test(document.querySelector("#viewBody .spv-rec").textContent) && /Every week|week/i.test(document.querySelector("#viewBody .spv-rec").textContent)), "Recurring tasks page lists the series with its rule and next date");
    ok(await ev(() => [...document.querySelectorAll("#side .nav")].some(b => b.dataset.route === "recurring")), "the page is in the sidebar extras");
  });

  await T("SV-08", async ({ p, ev, wait, ok, go }) => { // SP-A04 markdown checklist progress in notes
    const id = await ev(() => createTask({ title: "Pack", status: "next", notes: "Trip list\n- [x] Passport\n- [ ] Charger\n- [ ] Socks" }).id);
    await go("next");
    ok(await ev(id => /1\/3/.test((document.querySelector(`#viewBody .row[data-id="${id}"] .spv-ck`) || {}).textContent || ""), id), "the row shows checklist progress 1/3");
    await ev(id => openDrawer(id), id); await wait();
    await p.click('#drawer [data-act-change="spv-ck"][data-v="1"]'); await wait();
    ok(await ev(id => S.tasks[id].notes.includes("- [x] Charger"), id), "ticking an item in the details panel updates the notes");
    await p.click('#drawer [data-act="spv-ck-all"][data-v="1"]'); await wait();
    ok(await ev(id => (S.tasks[id].notes.match(/\[x\]/g) || []).length === 3, id), "Check all");
    await p.click('#drawer [data-act="spv-ck-all"][data-v="0"]'); await wait();
    ok(await ev(id => (S.tasks[id].notes.match(/\[ \]/g) || []).length === 3, id), "Uncheck all");
    await p.click('#drawer [data-act-change="spv-ck"][data-v="0"]'); await wait();
    await p.click('#drawer [data-act="spv-ck-clear"]'); await wait();
    ok(await ev(id => S.tasks[id].notes === "Trip list\n- [ ] Charger\n- [ ] Socks", id), "Clear completed drops ticked items and keeps prose");
  });

  await T("SV-09", async ({ p, ev, wait, ok, go }) => { // SP-RM03 global reminder switch; SP-W07 time per tag
    const id = await ev(() => createTask({ title: "Remind me", status: "next", reminders: [{ id: "r1", type: "abs", at: "2026-11-16T10:05" }] }).id);
    ok(await ev(id => activeReminderTimes(S.tasks[id]).length === 1, id), "a reminder is active");
    await go("settings/reminders"); await p.check('#viewBody [data-act-change="spv-set"][data-k="spvRemOff"]'); await wait();
    ok(await ev(id => S.settings.spvRemOff === true && activeReminderTimes(S.tasks[id]).length === 0, id), "the switch turns every reminder off, including reminders on tasks");
    await p.clock.fastForward(10 * 60000); await ev(() => checkReminders()); await wait();
    ok(await ev(id => !S.alerts.some(a => a.id === id), id), "no reminder fires while it is on");
    await ev(id => { const t = S.tasks[id]; t.tags = ["deep"]; spAddSec(t, today(), 1800); saveTask(t); const u = createTask({ title: "Other", status: "next", tags: ["admin", "deep"] }); spAddSec(u, today(), 600); saveTask(u); }, id);
    await go("worklog");
    const txt = await ev(() => (document.querySelector("#viewBody .spv-wl-tags") || {}).textContent || "");
    ok(/Time per tag/.test(txt) && /#deep/.test(txt) && /#admin/.test(txt), "Worklog shows time per tag: " + txt.slice(0, 80));
  });

  /* ---------- Vikunja ---------- */
  await T("SV-10", async ({ p, ev, wait, ok }) => { // VK-T24 bookmarklet / URL prefill
    ok(await ev(() => !!document.querySelector('#modalWrap form[data-form="spv-bm"]')), "?title=&url=&description= opens the add dialog");
    ok(await ev(() => document.querySelector('#modalWrap input[name="title"]').value === "Call the dentist" && /https:\/\/example\.com\/page/.test(document.querySelector('#modalWrap textarea[name="notes"]').value) && /Bring the card/.test(document.querySelector('#modalWrap textarea[name="notes"]').value)), "title, link and description are filled in");
    ok(await ev(() => !Object.values(S.tasks).some(t => t.title === "Call the dentist")), "nothing is created before Enter");
    ok(await ev(() => !location.search), "the parameters are removed from the address");
    await p.press('#modalWrap input[name="title"]', "Enter"); await wait(250);
    const t = await ev(() => Object.values(S.tasks).find(t => t.title === "Call the dentist"));
    ok(t && t.status === "inbox" && /example\.com\/page/.test(t.notes) && /Bring the card/.test(t.notes) && t.links.some(l => l.url === "https://example.com/page"), "Enter adds it to the Inbox with the link and description");
    await ev(() => go("settings/integrations")); await wait(250);
    ok(await ev(() => /^javascript:/.test((document.querySelector("#viewBody .spv-bm-link") || {}).getAttribute ? document.querySelector("#viewBody .spv-bm-link").getAttribute("href") : "")), "Settings offers a bookmarklet to drag to the bookmarks bar");
  }, { query: "?title=Call%20the%20dentist&url=https%3A%2F%2Fexample.com%2Fpage&description=Bring%20the%20card", examples: false });

  await T("SV-11", async ({ p, ev, wait, ok }) => { // VK-F07 filter editor autocomplete
    await ev(() => ACT["new-filter"]()); await wait();
    await p.fill('#modalWrap textarea[name="query"]', ""); await p.type('#modalWrap textarea[name="query"]', "pri"); await wait();
    ok(await ev(() => [...document.querySelectorAll("#modalWrap .spv-ac-o")].some(o => /^priority/.test(o.textContent))), "typing a field name suggests fields");
    await p.keyboard.press("Tab"); await wait();
    ok(await ev(() => document.querySelector('#modalWrap textarea[name="query"]').value === "priority "), "Tab accepts the suggestion");
    ok(await ev(() => [...document.querySelectorAll("#modalWrap .spv-ac-o")].some(o => /^>=/.test(o.textContent))), "after a field, operators are suggested");
    await p.type('#modalWrap textarea[name="query"]', ">= 3 && labels in "); await wait();
    const labels = await ev(() => [...document.querySelectorAll("#modalWrap .spv-ac-o")].map(o => o.firstChild.textContent));
    const tags = await ev(() => allTags());
    ok(labels.length && labels.every(l => tags.includes(l.replace(/"/g, ""))), "after 'labels in', label names are suggested: " + labels.join());
    await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter"); await wait();
    const q = await ev(() => document.querySelector('#modalWrap textarea[name="query"]').value);
    ok(q.startsWith("priority >= 3 && labels in ") && q.length > "priority >= 3 && labels in ".length, "Arrow + Enter inserts a label: " + q);
    ok(await ev(() => /matching task/.test(document.querySelector("#modalWrap [data-pj-fq-out]").textContent)), "the query still validates live");
    await p.fill('#modalWrap textarea[name="query"]', "done = false && project in "); await p.type('#modalWrap textarea[name="query"]', "Ref"); await wait();
    ok(await ev(() => [...document.querySelectorAll("#modalWrap .spv-ac-o")].some(o => /Refresh the kitchen/.test(o.textContent))), "project names are suggested (quoted when they have spaces)");
  });

  await T("SV-12", async ({ p, ev, wait, ok, go }) => { // VK-V29 filter-based Kanban buckets
    const pid = await ev(() => { const pr = createProject({ name: "Board P" }); createTask({ title: "Urgent card", status: "next", projectId: pr.id, priority: 4 }); createTask({ title: "Calm card", status: "next", projectId: pr.id, priority: 1 }); createTask({ title: "Done card", status: "next", projectId: pr.id }); return pr.id; });
    await ev(pid => { const p = S.projects[pid]; const v = p.views.find(x => x.kind === "kanban"); p.viewId = v.id; saveProject(p); completeTask(Object.values(S.tasks).find(t => t.title === "Done card").id); }, pid);
    await go("project-" + pid);
    const v = await ev(pid => S.projects[pid].views.find(x => x.kind === "kanban").buckets.map(b => b.id), pid);
    await p.click(`#viewBody .kb-col[data-bucket="${v[1]}"] [data-act="pj-pop"]`); await wait();
    await p.click(`#viewBody .kb-col[data-bucket="${v[1]}"] [data-act="spv-kb-mode"]`); await wait(250);
    ok(await ev(pid => S.projects[pid].views.find(x => x.kind === "kanban").bucketMode === "filter", pid), "a column menu switches the board to filter-based buckets");
    await p.click(`#viewBody .kb-col[data-bucket="${v[1]}"] [data-act="pj-pop"]`); await wait();
    await p.fill(`#viewBody .kb-col[data-bucket="${v[1]}"] form[data-form="spv-kb-filter"] input`, "priority >= 3 && done = false");
    await p.locator(`#viewBody .kb-col[data-bucket="${v[1]}"] form[data-form="spv-kb-filter"]`).evaluate(f => f.requestSubmit()); await wait(250);
    const cols = await ev(() => [...document.querySelectorAll("#viewBody .kb-col[data-bucket]")].map(c => [...c.querySelectorAll(".kb-card")].map(k => S.tasks[k.dataset.id].title).sort().join("|")));
    ok(cols[1] === "Urgent card", "the bucket is filled by its filter: " + JSON.stringify(cols));
    ok(cols[0].includes("Urgent card") && cols[0].includes("Calm card") && cols[2] === "Done card", "other buckets get default filters (open / done): " + JSON.stringify(cols));
    ok(await ev(() => !!document.querySelector("#viewBody .spv-kb-note") && document.querySelectorAll("#viewBody .spv-kbq").length === 3), "the board says buckets come from filters and shows each filter");
    const moved = await ev(([pid, b]) => { const p = S.projects[pid]; const v = p.views.find(x => x.kind === "kanban"); return ProjectUI.kanbanMove("project", pid, v.id, Object.values(S.tasks).find(t => t.title === "Calm card").id, b, 0); }, [pid, v[1]]);
    ok(moved === false, "cards can't be dragged between filter-based buckets");
    await p.click(`#viewBody .kb-col[data-bucket="${v[1]}"] [data-act="pj-pop"]`); await wait();
    await p.click(`#viewBody .kb-col[data-bucket="${v[1]}"] [data-act="spv-kb-mode"]`); await wait(250);
    ok(await ev(pid => !S.projects[pid].views.find(x => x.kind === "kanban").bucketMode, pid), "and back to manual buckets");
  });

  await T("SV-13", async ({ p, ev, wait, ok, mode }) => { // VK-K02 scoped search in the Ctrl+K palette
    await mode("vikunja");
    await p.keyboard.press("Control+k"); await wait();
    await p.fill("#pl-pal-q", "+Refresh"); await p.locator("#pl-pal-q").dispatchEvent("input"); await wait();
    const g1 = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-g")].map(x => x.textContent));
    const it1 = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.textContent));
    ok(g1.includes("Projects") && it1.some(x => /Refresh the kitchen/.test(x)), "+Project lists the project: " + g1.join());
    ok(g1.includes("Tasks") && it1.some(x => /Measure the cabinet doors/.test(x)), "…and its tasks");
    await p.fill("#pl-pal-q", "+Refresh measure"); await p.locator("#pl-pal-q").dispatchEvent("input"); await wait();
    const it2 = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.textContent));
    ok(it2.length >= 1 && it2.every(x => /Measure/i.test(x)), "+Project words narrows to that project's matching tasks: " + it2.join(" / "));
    const tag = await ev(() => { const t = createTask({ title: "Labelled for palette", status: "next", tags: ["palettelabel"] }); return t.id; });
    await p.fill("#pl-pal-q", "*palettelabel"); await p.locator("#pl-pal-q").dispatchEvent("input"); await wait();
    const it3 = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.textContent));
    ok(it3.some(x => /#palettelabel/.test(x)) && it3.some(x => /Labelled for palette/.test(x)), "*label lists the label and its tasks");
    await p.fill("#pl-pal-q", "+Refresh measure"); await p.locator("#pl-pal-q").dispatchEvent("input"); await wait();
    await p.press("#pl-pal-q", "Enter"); await wait();
    ok(await ev(() => S.openId && /Measure/.test(S.tasks[S.openId].title)), "Enter opens the task");
    await ev(() => closeDrawer()); await mode("todoist"); await p.keyboard.press("Control+k"); await wait();
    await p.fill("#pl-pal-q", "#Refresh"); await p.locator("#pl-pal-q").dispatchEvent("input"); await wait();
    ok(await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].some(x => /Refresh the kitchen/.test(x.textContent))), "Todoist mode: #Project scopes to a project");
    await p.fill("#pl-pal-q", "kitchen"); await p.locator("#pl-pal-q").dispatchEvent("input"); await wait();
    ok(await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-g")].some(x => x.textContent === "Navigate")), "an unscoped query keeps the normal palette");
  });

  await T("SV-14", async ({ p, ev, wait, ok }) => { // VK-K11 landmarks + skip link
    ok(await ev(() => document.querySelectorAll('[role="main"], main').length === 1), "one main landmark");
    ok(await ev(() => !!document.querySelector('aside[aria-label], nav[aria-label]')), "navigation landmarks are labelled");
    await ev(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Tab");
    ok(await ev(() => document.activeElement && document.activeElement.classList.contains("spv-skip") && document.activeElement.getBoundingClientRect().top >= 0), "the first Tab reaches a visible Skip to content link");
    await p.keyboard.press("Enter"); await wait();
    ok(await ev(() => document.activeElement && document.activeElement.id === "view" && S.route === "inbox"), "activating it moves focus to the content without changing the page");
  });

  await T("SV-15", async ({ p, ev, wait, ok, go }) => { // VK-P08 duplicate with sub-projects; VK-P10 sub-project count; VK-TR06 trash notice
    const pid = await ev(() => { const a = createProject({ name: "Parent proj" }); const b = createProject({ name: "Child proj", parentId: a.id }); const c = createProject({ name: "Grandchild proj", parentId: b.id }); createTask({ title: "Child task", status: "next", projectId: b.id }); createTask({ title: "Grand task", status: "next", projectId: c.id }); return a.id; });
    const np = await ev(pid => { const n = duplicateProject(pid); return n && n.id; }, pid);
    const tree = await ev(np => { const kids = Object.values(S.projects).filter(p => p.parentId === np); const gk = kids.length ? Object.values(S.projects).filter(p => p.parentId === kids[0].id) : []; return { name: S.projects[np].name, kids: kids.map(k => k.name), gk: gk.map(k => k.name), kt: kids.length ? Object.values(S.tasks).filter(t => t.projectId === kids[0].id).map(t => t.title) : [], gt: gk.length ? Object.values(S.tasks).filter(t => t.projectId === gk[0].id).map(t => t.title) : [] }; }, np);
    ok(tree.name === "Parent proj (Copy)" && tree.kids.join() === "Child proj" && tree.gk.join() === "Grandchild proj", "Duplicate copies the sub-projects under the copy: " + JSON.stringify(tree));
    ok(tree.kt.join() === "Child task" && tree.gt.join() === "Grand task", "…with their tasks");
    ok(await ev(pid => Object.values(S.projects).filter(p => p.parentId === pid).length === 1, pid), "the original keeps its own sub-project only");
    await go("project-" + pid);
    await p.click('[data-act="pj-pop"][data-v="menu"]'); await wait(); await p.click('[data-act="pj-del-ask"]'); await wait(250);
    const txt = await ev(() => (document.querySelector("#modalWrap .sub") || {}).textContent || ""); await ev(() => closeModal());
    ok(/Its 2 sub-projects/.test(txt), "the delete confirmation counts the sub-projects: " + txt.slice(0, 80));
    const tid = await ev(() => { const t = createTask({ title: "Binned", status: "next" }); trashTask(t.id, { silent: true }); S.tasks[t.id].deletedAt = Date.now() - 10 * 864e5; saveTask(S.tasks[t.id]); return t.id; });
    await ev(id => openDrawer(id), tid); await wait();
    const note = await ev(() => (document.querySelector("#drawer .spv-trash") || {}).textContent || "");
    ok(/In the Trash since/.test(note) && /80 days/.test(note), "a deleted task shows when it was deleted and the days left: " + note);
    await p.click('#drawer [data-act="spv-restore"]'); await wait();
    ok(await ev(id => !S.tasks[id].deletedAt, tid), "Restore from the notice");
  });

  await T("SV-17", async ({ p, ev, wait, ok, go, hl }) => { // SP-A23 Ctrl+C markdown checklist (SP preset); SP-TT13 tracking reminder; VK-F06 include-nulls default
    await ev(() => { S.settings.keyPreset = "superprod"; const par = createTask({ title: "Trip prep", status: "next" }); const a = createTask({ title: "Book train", status: "next" }); const b = createTask({ title: "Pack bag", status: "next" }); relateTasks(par.id, a.id, "subtask"); relateTasks(par.id, b.id, "subtask"); completeTask(a.id); });
    await go("next"); await hl("Trip prep"); await p.keyboard.press("Control+c"); await wait();
    const md = await ev(() => window.__lastCopied);
    ok(md === "- [ ] Trip prep\n  - [x] Book train\n  - [ ] Pack bag", "Ctrl+C copies the task and its subtasks as a Markdown checklist: " + JSON.stringify(md));
    await ev(() => { S.settings.spvTrackRemind = 1; S.settings.tracking = null; saveSettings(); spvTrackRemindTick(); });
    await p.clock.fastForward(65000); await ev(() => spvTrackRemindTick()); await wait();
    ok(await ev(() => [...document.querySelectorAll("#toasts .toast")].some(x => /No task has been tracked for 1 minute\./.test(x.textContent))), "a reminder appears when nothing has been tracked for the set minutes");
    await ev(() => ACT["new-filter"]()); await wait();
    ok(await ev(() => !document.querySelector('#modalWrap [name="includeNulls"]').checked && !!document.querySelector("#modalWrap .pj-nulls-hint")), "a new saved filter leaves out tasks without a value by default, with the switch explained (Plane audit bug 3)");
  });

  await T("SV-18", async ({ p, ev, wait, ok, go }) => { // VK-V18 Gantt keyboard move / resize
    const g = await ev(() => { const pj = createProject({ name: "Gantt K" }); const x = createTask({ title: "Kbar", status: "next", projectId: pj.id, start: "2026-11-17", end: "2026-11-19" }); const v = pj.views.find(v => v.kind === "gantt"); pj.viewId = v.id; saveProject(pj); return { pj: pj.id, x: x.id }; });
    await go("project-" + g.pj);
    ok(await ev(x => { const b = document.querySelector(`[data-gbar="${x}"]`); return b && b.tabIndex === 0 && /Kbar/.test(b.getAttribute("aria-label")); }, g.x), "bars are keyboard focusable and labelled");
    await p.focus(`[data-gbar="${g.x}"]`); await p.keyboard.press("ArrowRight"); await wait(250);
    ok(await ev(x => S.tasks[x].start === "2026-11-18" && S.tasks[x].end === "2026-11-20", g.x), "→ moves the bar a day later");
    ok(await ev(x => document.activeElement && document.activeElement.dataset.gbar === x, g.x), "focus stays on the bar");
    await p.keyboard.press("Shift+ArrowRight"); await wait(250);
    ok(await ev(x => S.tasks[x].start === "2026-11-18" && S.tasks[x].end === "2026-11-21", g.x), "Shift+→ extends the end");
    await p.keyboard.press("Shift+ArrowLeft"); await wait(250);
    ok(await ev(x => S.tasks[x].start === "2026-11-17" && S.tasks[x].end === "2026-11-21", g.x), "Shift+← extends the start");
    await p.keyboard.press("Control+ArrowLeft"); await wait(250);
    ok(await ev(x => S.tasks[x].end === "2026-11-20", g.x), "Ctrl+← shrinks from the end");
    await p.keyboard.press("Control+ArrowRight"); await wait(250);
    ok(await ev(x => S.tasks[x].start === "2026-11-18", g.x), "Ctrl+→ shrinks from the start");
    await p.keyboard.press("ArrowLeft"); await wait(250);
    ok(await ev(x => S.tasks[x].start === "2026-11-17" && S.tasks[x].end === "2026-11-19", g.x), "← moves it a day earlier");
  });

  await T("SV-19", async ({ p, ev, wait, ok, go }) => { // VK-H03 greeting, VK-H04 recently viewed projects, VK-K10 notification history
    const pid = await ev(() => Object.values(S.projects).find(x => x.name === "Refresh the kitchen").id);
    await go("project-" + pid); await go("upcoming");
    ok(await ev(() => /Good morning/.test((document.querySelector("#viewBody .spv-greet") || {}).textContent || "")), "the overview greets by time of day (10:00 → Good morning)");
    ok(await ev(() => [...document.querySelectorAll("#viewBody .spv-recent [data-route]")].some(b => /Refresh the kitchen/.test(b.textContent))), "recently viewed projects are listed");
    await p.click('#viewBody [data-act="spv-recent-tog"]'); await wait();
    ok(await ev(() => !document.querySelector("#viewBody .spv-recent [data-route]")), "they can be hidden");
    const id = await ev(() => createTask({ title: "Ring the bank", status: "next", reminders: [{ id: "rb", type: "abs", at: "2026-11-16T10:01" }] }).id);
    await p.clock.fastForward(2 * 60000); await ev(() => checkReminders()); await wait();
    await ev(() => { S.alerts = []; renderAlerts(); }); await wait();
    ok(await ev(() => document.querySelector("#spvBell").classList.contains("on")), "the bell marks unread notifications");
    await p.click("#spvBell"); await wait();
    ok(await ev(() => [...document.querySelectorAll("#modalWrap .spv-notes li")].some(li => /Ring the bank/.test(li.textContent))), "the bell lists fired reminders after they were dismissed");
    await p.click('#modalWrap [data-act="spv-note-open"]'); await wait();
    ok(await ev(id => S.openId === id, id), "a notification opens its task");
  });

  await T("SV-20", async ({ p, ev, wait, ok, go }) => { // SP-A03 default notes template; SP-A15 hide one project from the sidebar
    await ev(() => { S.settings.spvNotesTpl = "## Goal\n\n## Steps\n- [ ] "; saveSettings(); }); await go("inbox");
    await p.fill("#qa", "Template me"); await p.press("#qa", "Enter"); await wait(250);
    ok(await ev(() => Object.values(S.tasks).find(t => t.title === "Template me").notes.startsWith("## Goal")), "a new task starts with the default notes");
    const pid = await ev(() => Object.values(S.projects).find(x => x.name === "Refresh the kitchen").id);
    await go("project-" + pid); await p.click('[data-act="spv-sidehide"]'); await wait(); await go("inbox");
    ok(await ev(pid => !document.querySelector(`#side .pnav[data-proj-drag="${pid}"]`) && S.projects[pid].status === "active", pid), "the project leaves the sidebar but stays active");
    await go("projects");
    ok(await ev(() => /Refresh the kitchen/.test(document.querySelector("#viewBody").textContent)), "it is still on the Projects page");
    await go("project-" + pid); await p.click('[data-act="spv-sidehide"]'); await wait(); await go("inbox");
    ok(await ev(pid => !!document.querySelector(`#side .pnav[data-proj-drag="${pid}"]`), pid), "Show in sidebar brings it back");
  });

  await T("SV-16", async ({ p, ev, wait, ok, go }) => { // layout: 400px, no horizontal scroll with the add bar options open
    await go("inbox"); await p.click("#qa"); await p.keyboard.press("Alt+Digit2"); await wait();
    ok(await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no horizontal page scroll at 400px with the add bar options open");
  }, { width: 400 });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} test(s) failed:\n` + fails.join("\n") : `\n${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
