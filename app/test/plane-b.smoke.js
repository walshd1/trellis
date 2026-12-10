/* Plane gap work, part B (docs/benchmarks/FULL-PLANE.md): work items, types and epics, analytics and home, importers, the
   Plane look. Ids PLB-xx. Real mouse and keyboard for the main action of each test.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/plane-b.smoke.js   (ONLY=PLB-61 runs one). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light", acceptDownloads: true });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const SEED = () => {
  const p = createProject({ name: "Web app" }); p.identifier = "WEB"; p.states = Plane.defaultStates(newId); p.estimate = { type: "points", values: [1, 2, 3, 5, 8] }; saveProject(p);
  const mk = (title, f) => createTask(Object.assign({ title, status: "next", projectId: p.id }, f)).id;
  return { pid: p.id, a: mk("Signup API", { priority: 3, points: 3 }), b: mk("Login page", { priority: 2, points: 5 }), c: mk("Billing form", { priority: 4, points: 8 }) };
};
const openTask = async (p, ev, wait, id) => { await ev(id => openDrawer(id), id); await wait(300); };

(async () => {
  browser = await chromium.launch();

  /* ---------------- group 6: work items ---------------- */
  await T("PLB-60", async ({ p, ev, wait, ok, go }) => { // several assignees: drawer, filters, assigned to me
    const s = await ev(SEED); await ev(() => { S.settings.myName = "Sam"; saveSettings(); });
    await openTask(p, ev, wait, s.a);
    for (const name of ["Priya", "Sam"]) { await p.click("#plx-asg-add"); await p.keyboard.type(name); await p.keyboard.press("Enter"); await wait(250); }
    const t = await ev(id => ({ a: S.tasks[id].assignees, legacy: S.tasks[id].assignee }), s.a);
    ok(JSON.stringify(t.a) === '["Priya","Sam"]' && t.legacy === "Priya", "two assignees are kept as a set, the legacy field holds the first: " + JSON.stringify(t));
    ok(await ev(() => document.querySelectorAll("#drawer .plw-person").length === 2), "the panel shows both as chips");
    await p.click(`#drawer .plw-person:has-text("Priya") [data-act="plw-asg-del"]`); await wait(250);
    ok(await ev(id => JSON.stringify(S.tasks[id].assignees) === '["Sam"]' && S.tasks[id].assignee === "Sam", s.a), "removing one keeps the other");
    await ev(id => { const t = S.tasks[id]; updateTask(id, PLW.assigneeFields(["Priya", "Sam"])); }, s.a);
    ok(await ev(id => W9D.assignedToMe(S.tasks[id]), s.a), "Assigned to me matches any of the assignees (me = Sam, second)");
    ok(await ev(() => { const c = compileFilter("assignees in Sam"); return Object.values(S.tasks).filter(c.test).map(t => t.title).join(); }) === "Signup API", "the filter language matches any assignee");
    await ev(id => { const t = S.tasks[id]; t.assignee = "Lee"; saveTask(t); }, s.b); // an older client writes only the single field
    ok(await ev(id => JSON.stringify(S.tasks[id].assignees) === '["Lee"]', s.b), "a task with only the single field is migrated on save");
  });

  await T("PLB-61", async ({ p, ev, wait, ok }) => { // comments: rich text, edit; reactions on the item
    const s = await ev(SEED); await openTask(p, ev, wait, s.a);
    await ev(() => { const h = document.querySelector('#drawer .dsec[data-dsec="details"]:not(.open) .dsec-h'); if (h) h.click(); }); await wait(200);
    await p.click("#d-cmt"); await p.keyboard.type("Ship **today** with `flag`"); await p.keyboard.press("Control+Enter"); await wait(300);
    ok(await ev(() => !!document.querySelector("#drawer .cmt strong") && !!document.querySelector("#drawer .cmt code")), "a comment renders its Markdown");
    await p.click('#drawer .cmt [data-act="cmt-edit"]'); await wait(200);
    await p.keyboard.press("Control+a"); await p.keyboard.type("Ship *tomorrow*"); await p.keyboard.press("Control+Enter"); await wait(300);
    const c = await ev(id => S.tasks[id].comments[0], s.a);
    ok(c.text === "Ship *tomorrow*" && c.editedAt, "the comment is edited in place: " + c.text);
    ok(await ev(() => !!document.querySelector("#drawer .cmt em") && /edited/.test(document.querySelector("#drawer .cmt .when").textContent)), "and marked edited");
    await p.click('#drawer [data-act="plw-react-pick"]'); await wait(200);
    await p.click('#drawer .plw-pick [data-v="👍"]'); await wait(250);
    ok(await ev(id => JSON.stringify(S.tasks[id].reactions) === '{"👍":["you"]}', s.a), "a reaction on the item itself");
    await p.click('#drawer .plw-react[data-v="👍"]'); await wait(250);
    ok(await ev(id => !Object.keys(S.tasks[id].reactions || {}).length, s.a), "clicking it again removes it");
  });

  await T("PLB-62", async ({ p, ev, wait, ok, go }) => { // subscribe and the notifications inbox (local and synced changes)
    const s = await ev(SEED);
    ok(await ev(id => S.tasks[id].subscribed === true, s.a), "an item you create is subscribed");
    await openTask(p, ev, wait, s.b); await p.click('#drawer [data-act="plw-sub"]'); await wait(250);
    ok(await ev(id => S.tasks[id].subscribed === false, s.b), "the Subscribe button toggles it off");
    await ev(() => closeDrawer());
    // a change arriving by sync (another device)
    await ev(id => { const r = JSON.parse(JSON.stringify(S.tasks[id])); r.priority = 4; r.title = "Signup API v2"; r.updatedAt = Date.now() + 5; Store.applyRemote([{ coll: "tasks", rec: r }]); }, s.a); await wait(200);
    await ev(id => updateTask(id, { priority: 1 }), s.b); // not subscribed: nothing
    await ev(id => updateTask(id, { due: "2026-11-20" }), s.c); // your own edit: hidden unless asked for
    await p.click('#side [data-route="inbox-notifications"]').catch(async () => { await go("inbox-notifications"); }); await wait(300);
    if (!(await ev(() => S.route === "inbox-notifications"))) await go("inbox-notifications");
    const rows = await ev(() => [...document.querySelectorAll("#viewBody .plw-n")].map(r => r.textContent.replace(/\s+/g, " ")));
    ok(rows.length === 1 && /Signup API v2/.test(rows[0]) && /From sync/.test(rows[0]) && /Title|Priority/.test(rows[0]), "the synced change is listed: " + rows.join(" | "));
    await p.check('#viewBody [data-act-change="plw-n-mine"]'); await wait(250);
    ok(await ev(() => document.querySelectorAll("#viewBody .plw-n").length === 2), "Include my own edits shows the local change too");
    await p.click('#viewBody .plw-n [data-act="plw-n-read"] >> nth=0'); await wait(200);
    await p.click('#viewBody [data-act="plw-n-tab"][data-v="all"]'); await wait(200);
    await p.click('#viewBody .plw-n [data-act="plw-n-snooze"] >> nth=0'); await wait(200);
    await p.click('#viewBody [data-act="plw-n-tab"][data-v="snoozed"]'); await wait(200);
    ok(await ev(() => document.querySelectorAll("#viewBody .plw-n").length === 1), "an entry can be snoozed");
    await p.click('#viewBody .plw-n [data-act="plw-n-arch"]'); await wait(200);
    await p.click('#viewBody [data-act="plw-n-tab"][data-v="archived"]'); await wait(200);
    ok(await ev(() => document.querySelectorAll("#viewBody .plw-n").length === 1), "and archived");
  });

  await T("PLB-63", async ({ p, ev, wait, ok, go }) => { // drafts
    const s = await ev(SEED); await go("project-" + s.pid);
    await p.click("#qa"); await p.keyboard.type("Half-written idea !2"); await wait(100);
    await p.click('[data-act="plw-qa-draft"]'); await wait(300);
    ok(await ev(() => (S.settings.drafts || []).length === 1 && S.settings.drafts[0].text === "Half-written idea !2"), "Save as draft keeps the unfinished item, with the page's project");
    ok(await ev(pid => S.settings.drafts[0].projectId === pid && !$("#qa").value, s.pid), "and clears quick add");
    await go("drafts");
    await p.fill('#viewBody .plw-draft [name="text"]', "Finished idea !2"); await p.click('#viewBody .plw-draft button.primary'); await wait(300);
    const pub = await ev(() => Object.values(S.tasks).filter(t => /Finished idea/.test(t.title)).map(t => [t.title, t.projectId, t.priority, (S.settings.drafts || []).length]));
    ok(pub.length === 1 && pub[0][1] === s.pid && pub[0][3] === 0, "Publish creates the item in the chosen project and removes the draft: " + JSON.stringify(pub));
  });

  await T("PLB-64", async ({ p, ev, wait, ok, go }) => { // Ctrl+/ shortcut sheet and the Plane preset's property keys
    const s = await ev(SEED); await go("project-" + s.pid);
    await p.keyboard.press("Control+/"); await wait(250);
    ok(await ev(() => !document.getElementById("modalWrap").hidden && /shortcut/i.test(document.getElementById("modalWrap").textContent)), "Ctrl+/ opens the shortcut list");
    await p.keyboard.press("Escape"); await wait(150);
    await ev(() => { S.settings.keyPreset = "plane"; saveSettings(); render(); }); await wait(200);
    await p.keyboard.press("j"); await wait(100);
    await p.keyboard.press("s"); await wait(400);
    ok(await ev(() => document.activeElement && document.activeElement.id === "pl-d-state"), "S on the highlighted item opens its state picker");
    await p.keyboard.press("Escape"); await ev(() => { document.activeElement.blur(); }); await wait(150);
    await p.keyboard.press("a"); await wait(400);
    ok(await ev(() => document.activeElement && document.activeElement.id === "plx-asg-add"), "A opens the assignee picker");
    await ev(() => document.activeElement.blur());
    await p.keyboard.press("Control+/"); await wait(250);
    ok(await ev(() => /State of the highlighted item/.test(document.getElementById("modalWrap").textContent)), "the sheet lists the Plane keys");
  });

  /* ---------------- group 7: work-item types, epics, initiatives ---------------- */
  await T("PLB-70", async ({ p, ev, wait, ok, go }) => { // types with their own properties and icon
    const s = await ev(SEED);
    await ev(pid => { const pj = S.projects[pid]; pj.fields = [{ id: "fSev", name: "Severity", type: "text" }, { id: "fPts", name: "Story value", type: "number" }]; saveProject(pj); go("project-" + pid); }, s.pid); await wait(300);
    await p.click('#view [data-act="pl-ps"]'); await wait(300);
    await p.check('#modalWrap [data-act-change="plt-on"]'); await wait(250);
    await p.click('#modalWrap [data-form="plt-add"] [name="name"]'); await p.keyboard.type("Bug"); await p.keyboard.press("Enter"); await wait(250);
    const bug = await ev(pid => S.projects[pid].itemTypes.find(x => x.name === "Bug"), s.pid);
    ok(bug && bug.icon, "a Bug type with an icon: " + JSON.stringify(bug));
    await p.uncheck(`#modalWrap [data-plt="${bug.id}"] [data-f="fPts"]`); await wait(250);
    ok(await ev(([pid, id]) => JSON.stringify(S.projects[pid].itemTypes.find(x => x.id === id).fields) === '["fSev"]', [s.pid, bug.id]), "the Bug type keeps only Severity");
    await p.click('#modalWrap [data-act="close-modal"]'); await wait(150);
    await openTask(p, ev, wait, s.a);
    await p.selectOption("#plt-d-type", bug.id); await wait(300);
    const props = await ev(() => [...document.querySelectorAll("#drawer .afd-dprop .afd-dlab")].map(x => x.lastChild.textContent.trim()));
    ok(props.join() === "Severity", "a Bug shows its own properties: " + props.join());
    await p.selectOption("#plt-d-type", ""); await wait(300);
    ok(await ev(() => document.querySelectorAll("#drawer .afd-dprop").length === 2), "without a type every property shows");
    await p.selectOption("#plt-d-type", bug.id); await wait(200); await ev(() => closeDrawer());
    await go("project-" + s.pid);
    ok(await ev(id => /Bug/.test(document.querySelector(`#viewBody .row[data-id="${id}"]`).textContent), s.a), "the row shows the type");
    ok(await ev(() => { const c = compileFilter("type = Bug"); return Object.values(S.tasks).filter(c.test).map(t => t.title).join(); }) === "Signup API", "filter by type");
  });

  await T("PLB-71", async ({ p, ev, wait, ok, go }) => { // epics with roll-up progress; initiatives
    const s = await ev(SEED);
    await openTask(p, ev, wait, s.a);
    await p.selectOption("#plt-d-type", "epic"); await wait(300);
    await ev(([a, b, c]) => { relateTasks(a, b, "subtask"); relateTasks(b, c, "subtask"); completeTask(c); }, [s.a, s.b, s.c]); await wait(300);
    ok(await ev(id => /1 of 2 done/.test(document.querySelector("#drawer .plt-epic").textContent), s.a), "the epic's progress rolls up from its sub-items at every level");
    await ev(() => closeDrawer()); await go("epics");
    ok(await ev(() => /Signup API/.test(document.querySelector("#viewBody").textContent) && !!document.querySelector("#viewBody .plt-prog")), "the Epics page lists it with progress");
    await go("initiatives");
    await p.click('#view [data-act="plt-init-new"]'); await wait(250);
    await p.fill('#modalWrap [name="name"]', "Launch v2");
    await p.check(`#modalWrap [name="ep"][value="${s.a}"]`); await p.selectOption('#modalWrap [name="status"]', "active");
    await p.click("#modalWrap button.primary"); await wait(350);
    ok(await ev(() => /^initiative-/.test(S.route) && /1 of 2 done/.test(document.querySelector("#viewBody").textContent)), "an initiative rolls up its epics' progress");
    await p.selectOption('#viewBody [data-act-change="plt-init-status"]', "completed"); await wait(250);
    ok(await ev(() => S.settings.initiatives[0].status === "completed"), "and has a status");
  });

  /* ---------------- group 8: analytics, Home, project features ---------------- */
  await T("PLB-82", async ({ p, ev, wait, ok, go }) => { // analytics segment and CSV / XLSX export
    const s = await ev(SEED); await go("analytics");
    await p.selectOption('#viewBody [data-act-change="plh-ax"][data-k="x"]', "stateGroup"); await wait(250);
    await p.selectOption('#viewBody [data-act-change="plh-ax"][data-k="seg"]', "priority"); await wait(300);
    ok(await ev(() => document.querySelectorAll("#viewBody .plh-chart rect.plh-seg").length >= 3), "stacked bars per segment");
    const head = await ev(() => [...document.querySelectorAll("#viewBody .plh-table thead th")].map(th => th.textContent));
    ok(head.length >= 4 && /Count/.test(head[head.length - 1]), "the table has a column per segment and a total: " + head.join("|"));
    const dl = p.waitForEvent("download"); await p.click('#viewBody [data-act="plh-csv"]'); const d = await dl;
    const csv = fs.readFileSync(await d.path(), "utf8");
    ok(/^State group,/.test(csv) && csv.split("\r\n").length >= 3, "CSV export of the table: " + csv.split("\r\n")[0]);
    const dl2 = p.waitForEvent("download"); await p.click('#viewBody [data-act="plh-xlsx"]'); const d2 = await dl2;
    const buf = fs.readFileSync(await d2.path());
    ok(d2.suggestedFilename().endsWith(".xlsx") && buf[0] === 0x50 && buf[1] === 0x4b && buf.includes("xl/worksheets/sheet1.xml"), "XLSX export (an Office Open XML package)");
  });

  await T("PLB-83", async ({ p, ev, wait, ok, go }) => { // Home widgets
    const s = await ev(SEED);
    await ev(([a]) => { S.settings.myName = "Priya"; S.settings.stickies = [{ id: "st1", title: "Remember", body: "Standup at 10", color: "#fde68a" }]; S.settings.cycles = [{ id: "cy1", name: "Sprint 9", start: "2026-11-09", end: "2026-11-22" }]; saveSettings(); updateTask(a, Object.assign({ cycleId: "cy1" }, PLW.assigneeFields(["Priya"]))); }, [s.a]);
    await p.click('#side [data-route="home"]').catch(() => go("home")); await wait(300); if (!(await ev(() => S.route === "home"))) await go("home");
    const ws = await ev(() => [...document.querySelectorAll("#viewBody .plh-w .plh-wh b")].map(b => b.textContent));
    ok(["Assigned to me", "Created by me", "Cycle progress", "Recent", "Stickies", "Your work"].every(x => ws.includes(x)), "Home widgets: " + ws.join(", "));
    ok(await ev(() => /Signup API/.test(document.querySelector('[data-plh-w="assigned"]').textContent) && /Sprint 9/.test(document.querySelector('[data-plh-w="cycles"]').textContent) && /Standup/.test(document.querySelector('[data-plh-w="stickies"]').textContent)), "they show assigned items, the current cycle and stickies");
    ok(await ev(() => document.querySelectorAll('[data-plh-w="created"] .row').length === 3), "Created by me lists the items made here");
    await p.click('#view [data-act="plh-edit"]'); await wait(250);
    await p.uncheck('#viewBody [data-plh-w="recent"] [data-act-change="plh-show"]'); await wait(200);
    await p.click('#viewBody [data-plh-w="stickies"] [data-act="plh-move"][data-d="-1"]'); await wait(200);
    await p.click('#view [data-act="plh-edit"]'); await wait(250);
    const after = await ev(() => [...document.querySelectorAll("#viewBody .plh-w")].map(w => w.dataset.plhW));
    ok(!after.includes("recent") && after.indexOf("stickies") < after.indexOf("work") && after.indexOf("stickies") === after.length - 2, "a widget can be hidden and moved: " + after.join(","));
  });

  await T("PLB-84", async ({ p, ev, wait, ok, go }) => { // per-project feature switches
    const s = await ev(SEED); await ev(() => { S.settings.cycles = [{ id: "cy1", name: "Sprint 9", start: "2026-11-09", end: "2026-11-22" }]; S.settings.modules = [{ id: "md1", name: "Payments", status: "planned" }]; saveSettings(); });
    await go("project-" + s.pid); await p.click('#view [data-act="pl-ps"]'); await wait(300);
    await p.uncheck('#modalWrap [data-act-change="plh-feat"][data-k="cycles"]'); await wait(200);
    await p.uncheck('#modalWrap [data-act-change="plh-feat"][data-k="intake"]'); await wait(200);
    await p.click('#modalWrap [data-act="close-modal"]'); await wait(150);
    ok(await ev(pid => S.projects[pid].features.cycles === false, s.pid), "the switch is saved on the project");
    await openTask(p, ev, wait, s.a);
    ok(await ev(() => !document.getElementById("pl-d-cycle") && !!document.getElementById("pl-d-mod")), "the item panel hides Cycle but keeps Modules");
    await ev(() => closeDrawer());
    ok(await ev(pid => !AFDB.groupables({ kind: "project", o: S.projects[pid] }).some(g => g[0] === "pl:cycle"), s.pid), "group by cycle is not offered in that project");
    await p.click('#viewBody [data-act="plv-pop"][data-v^="filt:"]'); await wait(200);
    ok(await ev(() => !document.querySelector('#viewBody [data-plv-sec="cycle"]') && !!document.querySelector('#viewBody [data-plv-sec="module"]')), "nor filter by cycle");
    const it = await ev(pid => createTask({ title: "Triage me", status: "inbox", projectId: pid }).id, s.pid); await openTask(p, ev, wait, it);
    ok(await ev(() => !document.querySelector("#drawer .pl-intake")), "intake actions are hidden for its inbox items");
  });

  /* ---------------- group 9: importers, pull requests ---------------- */
  await T("PLB-93", async ({ p, ev, wait, ok, go }) => { // Jira import with state, priority, label and user mapping steps
    const f = path.join(os.tmpdir(), "plb-jira-" + process.pid + ".csv");
    fs.writeFileSync(f, "Summary,Issue key,Issue id,Issue Type,Status,Priority,Assignee,Labels,Labels,Due date,Parent,Project name\nCheckout times out,WEB-42,10001,Bug,In Progress,High,Priya Shah,payments,urgent,2026-11-28,,Web\nRetry the gateway,WEB-43,10002,Sub-task,Ready,Medium,,payments,,,WEB-42,Web\nShip it,WEB-44,10003,Task,Closed,Low,Sam,,,,,Web\n");
    await go("settings/import"); await wait(300);
    let inp = await p.$("[data-pli-entry] input[type=file]"); if (!inp) { await go("settings"); inp = await p.$("[data-pli-entry] input[type=file]"); }
    ok(!!inp, "Settings → Import offers Jira, Linear or Asana");
    // a redraw after the input was found (lazy sections arriving; WebKit has more of them) must not leave it detached: the kept
    // file input goes back in place of the one the importer's late AFTER fn adds (AFTER_LAST, js/review/flows.js)
    await ev(() => renderBody());
    ok(await inp.evaluate(el => el.isConnected), "the import's file input is still on the page after a redraw");
    await inp.setInputFiles(f);
    // the importer is loaded on demand: wait for the wizard (WebKit in CI took longer than a fixed 400 ms) rather than a set time
    const wiz = () => /Import from Jira/.test(document.getElementById("modalWrap").textContent) && document.querySelectorAll("#modalWrap .pli-step").length === 5;
    await p.waitForFunction(wiz, null, { timeout: 10000 }).catch(() => {}); fs.unlinkSync(f);
    ok(await ev(wiz), "the wizard shows the five mapping steps");
    await p.selectOption('#modalWrap [data-act-change="pli-map"][data-k="stateGroup"][data-v="Ready"]', "backlog"); await wait(100);
    await p.selectOption('#modalWrap [data-act-change="pli-map"][data-k="prio"][data-v="High"]', "4"); await wait(100);
    await p.fill('#modalWrap [data-k="label"][data-v="urgent"]', ""); await p.press('#modalWrap [data-k="label"][data-v="urgent"]', "Tab");
    await p.fill('#modalWrap [data-k="user"][data-v="Priya Shah"]', "Priya"); await p.press('#modalWrap [data-k="user"][data-v="Priya Shah"]', "Tab");
    await p.click('#modalWrap [data-act="pli-go"]'); await wait(500);
    const r = await ev(() => { const p = S.projects[S.route.slice(8)]; const ts = Object.values(S.tasks).filter(t => t.projectId === p.id); const by = n => ts.find(t => t.title === n); const st = t => (planeStateOf(t) || {}).name + "/" + (planeStateOf(t) || {}).group;
      return { name: p.name, a: [st(by("Checkout times out")), by("Checkout times out").priority, by("Checkout times out").tags.join(), (by("Checkout times out").assignees || []).join()], b: [st(by("Retry the gateway")), Engine.parentOf(by("Retry the gateway"), S.tasks) === by("Checkout times out").id], c: [st(by("Ship it")), isDoneStatus(by("Ship it"))] }; });
    ok(r.name === "Web" && JSON.stringify(r.a) === JSON.stringify(["In Progress/started", 4, "payments", "Priya"]), "statuses, priorities, labels and people follow the mapping: " + JSON.stringify(r));
    ok(r.b[0] === "Ready/backlog" && r.b[1] && r.c[0] === "Closed/completed" && r.c[1], "a remapped status, the parent link and a completed item");
  });

  await T("PLB-94", async ({ p, ev, wait, ok, go }) => { // GitHub PR linking with state mapping (network faked)
    const s = await ev(SEED);
    await ev(() => Lazy.load("planeimport")); // PLI (js/plane/importers.js) loads on first use since the start-up split (js/plane/pr-links.js)
    await ev(() => { PLI.fetchImpl = async url => ({ ok: true, json: async () => [{ id: 1, number: 7, title: "WEB-1 signup", body: "", head: { ref: "a" }, state: "closed", merged_at: "2026-11-15T10:00:00Z", html_url: "https://github.com/acme/web/pull/7" }, { id: 2, number: 8, title: "Login polish", body: "Closes WEB-2", head: { ref: "b" }, state: "open", merged_at: null, html_url: "https://github.com/acme/web/pull/8" }] }); });
    await ev(pid => { const pj = S.projects[pid]; pj.identifier = "WEB"; saveProject(pj); go("project-" + pid); }, s.pid); await wait(300);
    const nums = await ev(ids => ids.map(id => S.tasks[id].num), [s.a, s.b]);
    await p.click('#view [data-act="pl-ps"]'); await wait(300);
    await p.fill('#modalWrap [data-act-change="pli-pr"][data-k="repo"]', "acme/web"); await p.press('#modalWrap [data-act-change="pli-pr"][data-k="repo"]', "Tab"); await wait(100);
    await p.fill('#modalWrap [data-act-change="pli-tok"]', "secret"); await p.press('#modalWrap [data-act-change="pli-tok"]', "Tab"); await wait(100);
    const done = await ev(pid => S.projects[pid].states.find(x => x.group === "completed").id, s.pid);
    const prog = await ev(pid => S.projects[pid].states.find(x => x.group === "started").id, s.pid);
    await p.selectOption('#modalWrap [data-act-change="pli-pr-map"][data-k="merged"]', done); await wait(100);
    await p.selectOption('#modalWrap [data-act-change="pli-pr-map"][data-k="open"]', prog); await wait(100);
    await p.click('#modalWrap [data-act="pli-pr-run"]'); await wait(500);
    const r = await ev(ids => ids.map(id => { const t = S.tasks[id]; return [(t.prs || []).map(x => x.number + ":" + x.state).join(), (planeStateOf(t) || {}).group, (t.links || []).length]; }), [s.a, s.b]);
    ok(nums.join() === "1,2" && r[0][0] === "7:merged" && r[0][1] === "completed" && r[0][2] === 1, "a merged PR naming WEB-1 links and completes it: " + JSON.stringify(r));
    ok(r[1][0] === "8:open" && r[1][1] === "started", "an open PR moves WEB-2 to In Progress");
    ok(await ev(pid => !JSON.stringify(S.projects[pid]).includes("secret"), s.pid), "the token is not stored on the (synced) project");
  });

  /* ---------------- group 10: the Plane look ---------------- */
  for (const dark of [false, true]) await T("PLB-100" + (dark ? "-dark" : ""), async ({ p, ev, wait, ok, go }) => {
    const s = await ev(SEED);
    await go("settings/appearance");
    await p.click('[data-sec="lf-look"] .lf-card:has(input[value="plane"])'); await wait(300);
    ok(await ev(() => LF.mode() === "plane" && document.body.classList.contains("lf-plane")), "Settings → Appearance → Plane-style applies the look");
    await go("project-" + s.pid);
    const r = await ev(() => { const row = document.querySelector("#viewBody .row[data-id]"); const cs = getComputedStyle(row); const side = document.getElementById("side").getBoundingClientRect().width; return { icon: !!row.querySelector(".lf-pstate .plv-si"), pad: cs.paddingTop, side: Math.round(side), bg: getComputedStyle(document.body).backgroundColor, accent: getComputedStyle(document.body).getPropertyValue("--accent").trim() }; });
    ok(r.icon && r.pad === "6px" && r.side === 248, "compact rows with the state icon, 248 px sidebar: " + JSON.stringify(r));
    ok(dark ? /rgb\((1\d|2\d), /.test(r.bg) : r.bg === "rgb(255, 255, 255)", (dark ? "dark" : "light") + " colours: " + r.bg + " accent " + r.accent);
    const groups = await ev(() => [...document.querySelectorAll("#side .lf-group")].map(g => g.dataset.lfGroup || g.className));
    ok(groups.length >= 2, "the sidebar is regrouped into the Plane sections: " + groups.join(","));
  }, { dark });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
