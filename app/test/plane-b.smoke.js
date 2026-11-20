/* Plane gap work, part B (docs/benchmarks/FULL-PLANE.md): work items, types and epics, analytics and home, importers, the
   Plane look. Ids PLB-xx. Real mouse and keyboard for the main action of each test.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/plane-b.smoke.js   (ONLY=PLB-61 runs one). */
"use strict";
const { chromium } = require("playwright");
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

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
