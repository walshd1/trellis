/* Round 10 views (package r10-views): Things, Todoist board, Mindwtr and calendar gaps. Ids R10V-xx.
   Covers js/tasks/planning.js (Upcoming weeks / months), js/projects/area-page.js (area to-dos), js/projects/sidebar-drag.js
   (area drag), js/tasks/task-menu.js (Quick Move to an area, Someday sections), js/tasks/things-extras.js (deadline
   countdown), js/projects/project-pages.js (board columns from sections), js/calendar/external-calendars.js (category hide
   with an uncategorised repeat), js/review/review-wizard.js (All tasks pill), js/core/main.js (reference search, Vim help,
   bulk Move to… Undo), js/settings/choices.js + presets (Mindwtr defaults), js/settings/look-and-feel.js (Mindwtr look →
   In-row) and index.html (viewport meta on the plain page).
   Run: NODE_PATH=/opt/node22/lib/node_modules node app/test/r10-views.smoke.js   (ONLY=R10V-03 runs one). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const { lazyIdle, until } = require("./wait-lib"); // R10V-07
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
/** Run one check group in a fresh browser context (clock fixed at 2026-11-17 10:00, network off unless o.route). */
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    if (o.route) await o.route(p); else await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    const body = () => ev(() => document.querySelector("#viewBody").innerText);
    await fn({ p, ctx, ev, wait, ok, go, body });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await chromium.launch();

  /* R10V-01 (Things #4): Upcoming goes on past the day range: week groups, then month groups, then Later; on by default in the
     Things look (other looks keep the plain range and offer the Later chip); the Later chip hides them. */
  await T("R10V-01", async ({ p, ev, ok, go, body }) => {
    await ev(() => createTask({ title: "Far future", status: "next", planned: "2027-02-10" })); await go("upcoming");
    ok(!/Far future/.test(await body()) && (await ev(() => !!document.querySelector('input[data-v="later"]'))), "Trellis look: the range only, with a Later chip");
    await ev(() => { all().filter(t => t.title === "Far future").forEach(t => purgeTask(t.id)); LF.setMode("things", { force: true }); });
    await ev(() => { [["Near week", "2026-12-22"], ["Mid January", "2027-01-20"], ["Far future", "2027-02-10"], ["Next year", "2028-03-01"]].forEach(([title, planned]) => createTask({ title, status: "next", planned })); });
    await go("upcoming"); await p.click('[data-act="up-days"][data-v="30"]'); await p.waitForTimeout(250);
    const heads = await ev(() => [...document.querySelectorAll("#viewBody .up-later .group-h")].map(h => h.innerText.split("\n")[0].trim()));
    const t = await body();
    ok(/Far future/.test(t) && heads.includes("February 2027"), "a to-do 3 months out shows under its month: " + JSON.stringify(heads));
    ok(heads.some(h => /^Week of Dec 21/.test(h)) && heads.includes("Rest of January") && heads.includes("Later"), "weeks first, then Rest of January, then Later");
    const order = await ev(() => [...document.querySelectorAll("#viewBody .up-later .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    ok(JSON.stringify(order) === JSON.stringify(["Near week", "Mid January", "Far future", "Next year"]), "in date order: " + order);
    await p.click('label.chip:has(input[data-v="later"])'); await p.waitForTimeout(250);
    ok(!(await ev(() => !!document.querySelector("#viewBody .up-later"))) && !/Far future/.test(await body()), "the Later chip turns them off");
  });

  /* R10V-02 (Things #12): the area page lists the area's own to-dos; its quick add puts a to-do in the area. */
  await T("R10V-02", async ({ p, ev, ok, go, body }) => {
    const aid = await ev(() => { S.settings.areas = [{ id: "arH", name: "Home" }]; saveSettings(); createProject({ name: "Kitchen", areaId: "arH" }); createTask({ title: "Loose area todo", status: "next", areaId: "arH" }); createTask({ title: "Elsewhere", status: "next" }); return "arH"; });
    await go("area-" + aid); const t = await body();
    ok(/To-dos/.test(t) && /Loose area todo/.test(t) && !/Elsewhere/.test(t) && /Kitchen/.test(t), "to-dos above the projects");
    await p.fill("#qa", "Fix the tap"); await p.press("#qa", "Enter"); await p.waitForTimeout(300);
    const nt = await ev(() => { const x = all().find(t => t.title === "Fix the tap"); return x && { areaId: x.areaId, projectId: x.projectId || null }; });
    ok(nt && nt.areaId === "arH" && !nt.projectId && /Fix the tap/.test(await body()), "quick add on the area page: " + JSON.stringify(nt));
  });

  /* R10V-03 (Things #66): an area header drags before another area in the sidebar. */
  await T("R10V-03", async ({ p, ev, ok, wait }) => {
    await ev(() => { S.settings.areas = [{ id: "arH", name: "Home" }, { id: "arW", name: "Work" }]; saveSettings(); createProject({ name: "Garden", areaId: "arH" }); createProject({ name: "Payroll", areaId: "arW" }); render(); }); await wait(300);
    ok(await ev(() => document.querySelector('#side [data-area-drop="arW"]').draggable), "area headers are draggable");
    await p.locator('#side [data-area-drop="arW"]').dragTo(p.locator('#side [data-area-drop="arH"]'), { targetPosition: { x: 20, y: 2 } }); await wait(400);
    const r = await ev(() => ({ st: S.settings.areas.map(a => a.name), side: [...document.querySelectorAll("#side .area-name[data-area-drop]")].map(e => e.innerText.trim().split("\n")[0]) }));
    ok(r.st[0] === "Work" && /Work/.test(r.side[0]), "Work now comes first: " + JSON.stringify(r));
  });

  /* R10V-04 (Things #64): Quick Move lists areas; picking one moves the to-do out of its project into the area, with Undo. */
  await T("R10V-04", async ({ p, ev, ok, go, wait }) => {
    const id = await ev(() => { S.settings.areas = [{ id: "arF", name: "Family" }]; saveSettings(); const pr = createProject({ name: "Trip" }); return createTask({ title: "Book flights", status: "next", projectId: pr.id }).id; });
    await go("next"); await ev(id => { S.sel.clear(); S.sel.add(id); FixesUI.quickMove(); }, id); await wait(200);
    await p.fill("#modalWrap .fx-qm-q", "fami"); await wait(100);
    ok(/Family/.test(await ev(() => document.querySelector("#modalWrap .fx-qm-i.on").innerText)), "the area is offered");
    await p.press("#modalWrap .fx-qm-q", "Enter"); await wait(250);
    ok(await ev(id => S.tasks[id].areaId === "arF" && !S.tasks[id].projectId, id), "moved to the area");
    await p.click("#toasts .toast button"); await wait(200);
    ok(await ev(id => !S.tasks[id].areaId && !!S.tasks[id].projectId, id), "Undo puts it back in its project");
  });

  /* R10V-05 (Things #26): in the Things look a deadline says "N days left" / "N days ago"; other looks keep the date only. */
  await T("R10V-05", async ({ ev, ok, go }) => {
    await ev(() => { createTask({ title: "Soon", status: "next", due: "2026-11-21" }); createTask({ title: "Late", status: "next", due: "2026-11-15" }); });
    const rows = () => ev(() => Object.fromEntries([...document.querySelectorAll("#viewBody .row[data-id]")].map(r => [S.tasks[r.dataset.id].title, r.innerText.replace(/\s+/g, " ")])));
    await go("next"); let r = await rows(); ok(!/days left|days ago/.test(r.Soon + r.Late), "Trellis look: no countdown");
    await ev(() => LF.setMode("things", { force: true })); await go("next"); r = await rows();
    ok(/4 days left/.test(r.Soon) && /2 days ago/.test(r.Late), "Things look: " + r.Soon + " | " + r.Late);
  });

  /* R10V-06 (Todoist gap 6): a project board can take its columns from the sections; status columns stay the default. */
  await T("R10V-06", async ({ p, ev, ok, go, wait }) => {
    const ids = await ev(() => {
      const pr = createProject({ name: "Kitchen" }); pr.sections = [{ id: "sP", title: "Plan", name: "Plan" }, { id: "sB", title: "Buy", name: "Buy" }]; saveProject(pr);
      const a = createTask({ title: "Measure", status: "next", projectId: pr.id, sectionId: "sP" }); const b = createTask({ title: "Loose", status: "next", projectId: pr.id });
      let kv = (pr.views || []).find(v => v.kind === "kanban"); if (!kv) { kv = ProjectUI.makeView("Kanban", "kanban"); pr.views = (pr.views || []).concat([kv]); }
      pr.viewId = kv.id; saveProject(pr); return { pid: pr.id, vid: kv.id, a: a.id, b: b.id };
    });
    await go("project-" + ids.pid);
    const cols = () => ev(() => [...document.querySelectorAll("#viewBody .kb-col:not(.kb-new) .kb-name")].map(e => e.textContent.trim()));
    const c0 = await cols(); ok(!c0.includes("Plan") && (await ev(() => document.querySelector('[data-act="pj-kb-src"][data-v=""]').classList.contains("on"))), "status columns by default: " + c0);
    await p.click('[data-act="pj-kb-src"][data-v="sections"]'); await wait(250);
    const c1 = await cols(); ok(JSON.stringify(c1) === JSON.stringify(["No section", "Plan", "Buy"]), "section columns: " + c1);
    ok(await ev(() => /Measure/.test(document.querySelector('#viewBody .kb-col[data-bucket="sec:sP"]').innerText) && /Loose/.test(document.querySelector('#viewBody .kb-col[data-bucket="sec:"]').innerText)), "cards sit in their section's column");
    ok(await ev(i => ProjectUI.kanbanMove("project", i.pid, i.vid, i.b, "sec:sB", 0) && S.tasks[i.b].sectionId === "sB", ids), "moving a card changes its section");
    await p.fill('#viewBody [data-form="pj-add-card"][data-v="sec:sP"] input', "Pick tiles"); await p.press('#viewBody [data-form="pj-add-card"][data-v="sec:sP"] input', "Enter"); await wait(300);
    ok(await ev(() => (all().find(t => t.title === "Pick tiles") || {}).sectionId === "sP"), "a card added in a column joins that section");
    await p.fill('#viewBody .kb-new [data-form="pj-add-sec"] input', "Install"); await p.press('#viewBody .kb-new [data-form="pj-add-sec"] input', "Enter"); await wait(300);
    ok((await cols()).includes("Install"), "+ Add a section adds a column");
    await p.click('[data-act="pj-kb-src"][data-v=""]'); await wait(250);
    ok(!(await cols()).includes("Plan") && (await ev(i => !S.projects[i.pid].views.find(v => v.id === i.vid).bucketMode, ids)), "back to status columns");
  });

  /* R10V-07 (Mindwtr 200, bug 1): hiding a category calendar works when the feed also has an uncategorised repeating event. */
  const ICS = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:e1@test\r\nDTSTART:20261117T130000\r\nDTEND:20261117T140000\r\nSUMMARY:Dentist visit\r\nCATEGORIES:Work\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:e2@test\r\nDTSTART;VALUE=DATE:20261118\r\nDTEND;VALUE=DATE:20261119\r\nSUMMARY:Kid birthday\r\nCATEGORIES:Family\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:e3@test\r\nDTSTART:20261102T090000\r\nDTEND:20261102T093000\r\nRRULE:FREQ=MONTHLY;BYDAY=3MO\r\nSUMMARY:No category event\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
  await T("R10V-07", async ({ p, ok, go, body, wait }) => {
    // Settings → Calendar redraws as its lazy sections arrive: a form filled before that was emptied under the test (and
    // nothing was subscribed). Wait for them, then for the feed to be stored, then for the week to show it.
    await go("settings/calendar"); await lazyIdle(p); await p.fill('#viewBody input[name="name"]', "F"); await p.fill('#viewBody input[name="url"]', "https://feed.example.org/c.ics");
    await p.locator("#viewBody button").filter({ hasText: /^Subscribe$/ }).click();
    await until(p, () => /Kid birthday/.test(String(localStorage.getItem("trellis-vx-ics-v1"))));
    const shownBoth = () => /Kid birthday/.test(document.querySelector("#viewBody").innerText) && /No category event/.test(document.querySelector("#viewBody").innerText);
    await go("calendar"); await p.click('[data-act="tc-mode"][data-v="week"]'); await until(p, shownBoth);
    ok(/Kid birthday/.test(await body()) && /No category event/.test(await body()), "Family event and the repeat shown");
    await p.locator('[data-act="gx-cal-toggle"]').filter({ hasText: "Family" }).click(); await until(p, () => !/Kid birthday/.test(document.querySelector("#viewBody").innerText));
    ok(!/Kid birthday/.test(await body()) && /Dentist visit/.test(await body()), "hiding Family hides only its events at once");
  }, { route: p => p.route(/^https?:\/\//, r => /feed\.example/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: "text/calendar", headers: { "access-control-allow-origin": "*" }, body: ICS }) : r.abort()) });

  /* R10V-08 (Mindwtr 54): Someday sections — New section… in the bulk picker, Move to section… in the task menu, Undo. */
  await T("R10V-08", async ({ p, ev, ok, go, wait }) => {
    const ids = await ev(() => [createTask({ title: "SD a", status: "someday" }).id, createTask({ title: "SD b", status: "someday" }).id]);
    await go("someday"); await p.click(`#viewBody .row[data-id="${ids[0]}"]`, { modifiers: ["Control"] }); await p.click(`#viewBody .row[data-id="${ids[1]}"]`, { modifiers: ["Control"] }); await wait(200);
    ok(await ev(() => [...document.querySelector('#bulkbar [data-act-change="bulk-project"]').options].some(o => o.value === "sd:new" && /New section/.test(o.text))), "the bulk picker offers New section…");
    await p.selectOption('#bulkbar [data-act-change="bulk-project"]', "sd:new"); await wait(200);
    await p.fill('#modalWrap [data-form="fx-sd-new"] input', "Hobbies"); await p.press('#modalWrap [data-form="fx-sd-new"] input', "Enter"); await wait(300);
    const sec = await ev(() => (S.settings.somedaySections.find(x => x.name === "Hobbies") || {}).id);
    ok(sec && (await ev(a => a.ids.every(id => S.tasks[id].somedaySection === a.sec), { ids, sec })), "the section is made and both move into it");
    ok(/Hobbies/.test(await ev(() => document.querySelector("#toasts").innerText)), "the notice names it");
    await p.click("#toasts .toast:last-child button"); await wait(200);
    ok(await ev(ids => ids.every(id => !S.tasks[id].somedaySection), ids), "Undo takes them back out");
    await ev(() => { S.sel.clear(); render(); }); await wait(200);
    await p.click(`#viewBody .row[data-id="${ids[0]}"]`, { button: "right" }); await wait(200);
    const item = p.locator('#ctxMenu [data-cm="fx-sd-move"], #ctxMenu button').filter({ hasText: "Move to section…" });
    ok(await item.count() === 1, "the task menu has Move to section…");
    await item.click(); await wait(250);
    await p.locator("#modalWrap .fx-qm-i").filter({ hasText: "Hobbies" }).click(); await wait(250);
    ok(await ev(a => S.tasks[a.ids[0]].somedaySection === a.sec, { ids, sec }), "picked from the menu");
    await p.keyboard.press("Escape"); await ev(() => { S.sel.clear(); render(); }); await wait(150);
    await p.click(`#viewBody .row[data-id="${ids[0]}"]`, { modifiers: ["Control"] }); await p.click(`#viewBody .row[data-id="${ids[1]}"]`, { modifiers: ["Control"] }); await wait(150);
    await p.click(`#viewBody .row[data-id="${ids[1]}"]`, { button: "right" }); await wait(200);
    const multi = p.locator("#ctxMenu button").filter({ hasText: "Move to section…" }); ok(await multi.count() === 1, "the menu for a selection of someday tasks has it too");
    await multi.click(); await wait(250); await p.locator("#modalWrap .fx-qm-i").filter({ hasText: "Unsorted" }).click(); await wait(250);
    ok(await ev(ids => ids.every(id => !S.tasks[id].somedaySection), ids), "both moved to Unsorted");
    await ev(id => { S.tasks[id].status = "next"; saveTask(S.tasks[id]); S.sel.clear(); S.sel.add(id); render(); }, ids[1]); await wait(200);
    await p.selectOption('#bulkbar [data-act-change="bulk-project"]', "__none"); await wait(200);
    ok(/Undo/.test(await ev(() => document.querySelector("#toasts .toast:last-child").innerText)), "the plain Moved notice has Undo too");
  });

  /* R10V-09 (Mindwtr 181): the review page opens on All tasks, each row with its status pill. */
  await T("R10V-09", async ({ ev, ok, go }) => {
    await ev(() => { createTask({ title: "In inbox", status: "inbox" }); createTask({ title: "A next one", status: "next" }); createTask({ title: "Wait on Sam", status: "waiting" }); });
    await go("review-home");
    const r = await ev(() => ({ on: (document.querySelector("#viewBody .rh-pill.on") || {}).dataset.v, rows: [...document.querySelectorAll("#viewBody .row[data-id]")].map(x => x.innerText.replace(/\s+/g, " ")) }));
    ok(r.on === "all" && r.rows.length === 3, "All tasks first: " + r.on + " " + r.rows.length);
    ok(r.rows.some(x => /In inbox/.test(x) && /Inbox/.test(x.replace("In inbox", ""))) && r.rows.some(x => /Wait on Sam/.test(x) && /Waiting/.test(x)) && r.rows.some(x => /A next one/.test(x) && /Next/.test(x.replace("A next one", ""))), "status pills, Next too: " + JSON.stringify(r.rows));
  });

  /* R10V-10 (Mindwtr 57): Reference search narrows while typing and keeps the caret. */
  await T("R10V-10", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { createTask({ title: "Router manual", notes: "Model XZ sticker", status: "reference" }); createTask({ title: "Gate code", notes: "4411", status: "reference" }); });
    await go("reference"); await p.click("#refSearch"); await p.keyboard.type("sticker xz", { delay: 20 }); await wait(500);
    const r = await ev(() => ({ rows: [...document.querySelectorAll("#viewBody .row[data-id]")].map(x => S.tasks[x.dataset.id].title), focus: document.activeElement && document.activeElement.id, val: document.querySelector("#refSearch").value }));
    ok(JSON.stringify(r.rows) === JSON.stringify(["Router manual"]) && r.focus === "refSearch" && r.val === "sticker xz", "narrowed without Enter: " + JSON.stringify(r));
  });

  /* R10V-11 (Mindwtr 12, 103, A37): the Mindwtr preset turns Clean up date text and Pomodoro off; the Mindwtr look card switches to In-row. */
  await T("R10V-11", async ({ p, ev, ok, go, wait }) => {
    await ev(() => lzJS("settings/choices").then(() => lzJS("io/settings-file")).then(() => lzJS("settings/presets")));
    ok(await ev(() => S.settings.cleanDates !== false && S.settings.pomo.enabled !== false), "Trellis defaults: both on");
    await ev(() => Presets.apply("mindwtr")); await wait(200);
    ok(await ev(() => S.settings.cleanDates === false && S.settings.pomo.enabled === false && S.settings.pomo.work === 25), "Mindwtr preset: Clean up off, Pomodoro off (other timer settings kept)");
    await ev(() => Presets.apply("trellis")); await wait(200);
    ok(await ev(() => S.settings.cleanDates !== false && S.settings.pomo.enabled !== false), "Trellis defaults put them back");
    await ev(() => { LF.setMode("trellis", { force: true }); S.settings.editorLayout = { mode: "panel" }; saveSettings(); }); await go("settings/appearance");
    await p.locator('.lf-card:has(input[value="mindwtr"])').click(); await wait(400);
    ok(await ev(() => document.body.classList.contains("lf-mindwtr") && S.settings.editorLayout.mode === "inrow"), "the Mindwtr look card switches the editor to In-row");
  });

  /* R10V-12 (Mindwtr 280): the Vim help sheet lists h / l. */
  await T("R10V-12", async ({ ev, ok, wait }) => {
    await ev(() => { S.settings.keyPreset = "vim"; saveSettings(); helpSheet(); }); await wait(200);
    ok(/h \/ l\s*Move between the sidebar and the list/.test(await ev(() => document.querySelector("#modalWrap").innerText)), "h / l listed");
  });

  /* R10V-13 (Mindwtr bug 5): the plain file:// page in phone emulation has a viewport meta and lays out at device width. */
  await T("R10V-13", async ({ ev, ok }) => {
    const r = await ev(() => ({ meta: (document.querySelector('meta[name="viewport"]') || {}).content, w: window.innerWidth, n: document.querySelectorAll('meta[name="viewport"]').length }));
    ok(r.n === 1 && /width=device-width/.test(r.meta || "") && r.w === 400, "viewport " + JSON.stringify(r));
  }, { width: 400, height: 800, ctx: { isMobile: true, hasTouch: true } });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})();
