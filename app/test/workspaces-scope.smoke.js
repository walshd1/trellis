/* Whole-dataset operations across workspaces (js/projects/workspaces.js scope helpers; CONTRACT.md "Workspaces"). Test ids WS-Sxx.
   Backups, recovery snapshots and full exports hold every workspace and restore every workspace; reminders and
   notifications fire for every workspace and opening one switches; the lifecycle sweep and its hooks see every
   workspace; search / Ctrl+K are scoped with an "all workspaces" toggle; import dedupe looks at every workspace.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/workspaces-scope.smoke.js   (ONLY=WS-S01 runs a subset)
   Network is blocked; the clock is pinned to 2026-11-16 10:00. */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const FX = path.join(__dirname, "fixtures", "io");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "Europe/London" }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof OrgWs !== "undefined");
  await p.waitForFunction(() => typeof IOXUI !== "undefined" && IOXUI.list.length >= 1, null, { timeout: 10000 }).catch(() => {}); // boot backup
  await p.evaluate(() => Lazy.load("flowsdata")); // export and restore are the "flowsdata" Lazy group of js/review/flows.js
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const reload = async () => { await ev(() => { try { TrellisStorage.current && TrellisStorage.current.flush && TrellisStorage.current.flush(); } catch (e) {} }); await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof OrgWs !== "undefined"); await wait(300); };
  try { await fn({ p, ev, wait, ok, go, reload }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
/** Personal: area Home, project Garden, "Home chore"; Work: area Office, project Launch, "Write brief", "Inbox at work". Work is left open. */
const setup = ev => ev(() => {
  S.settings.areas.push({ id: "a-home", name: "Home", color: "#3570C6" }); saveSettings();
  const g = createProject({ name: "Garden", areaId: "a-home" }); createTask({ title: "Home chore", status: "next", projectId: g.id });
  const w = OrgWs.add("Work"); OrgWs.switchTo(w.id);
  S.settings.areas.push({ id: "a-office", name: "Office", color: "#CF3E33" }); saveSettings();
  const pr = createProject({ name: "Launch", areaId: "a-office" }); createTask({ title: "Write brief", status: "next", projectId: pr.id }); createTask({ title: "Inbox at work", status: "inbox" });
  return w.id;
});
const visible = ev => ev(() => Object.values(S.tasks).filter(t => !t.deletedAt).map(t => t.title).sort().join());
const everyTitle = ev => ev(() => Object.values(Store.snapshot().tasks).filter(t => !t.deletedAt).map(t => t.title).sort().join());
const ALL3 = "Home chore,Inbox at work,Write brief";

(async () => {
  /* WS-S01 Backups and full exports hold every workspace; restoring a full backup restores every workspace */
  await T("WS-S01", async ({ p, ev, ok, go, wait, reload }) => {
    const wid = await setup(ev);
    ok(await visible(ev) === "Inbox at work,Write brief", "Work is open: views see only Work");
    await ev(() => { window.__saved = []; CAP.downloads = { save: x => { window.__saved.push(x); return Promise.resolve(); } }; });
    // JSON backup (Settings → Data → Export backup)
    await ev(() => { const el = document.createElement("button"); el.dataset.do = "export-json"; ACT.fl(el); });
    const bk = await ev(() => window.__saved[window.__saved.length - 1]);
    const j = JSON.parse(bk.data);
    ok(j.tasks.map(t => t.title).sort().join() === ALL3, "JSON backup holds both workspaces' tasks: " + j.tasks.map(t => t.title));
    ok(j.projects.map(x => x.name).sort().join() === "Garden,Launch" && j.areas.map(a => a.name).sort().join() === "Home,Office", "…and both workspaces' projects and areas");
    ok((j.settings.workspaces || []).some(w => w.name === "Work"), "…and the workspace list");
    // Mindwtr CSV and TaskNotes
    await ev(() => { const el = document.createElement("button"); el.dataset.do = "export-mwcsv"; ACT.fl(el); });
    const csv = await ev(() => window.__saved[window.__saved.length - 1].data);
    ok(/Home chore/.test(csv) && /Write brief/.test(csv), "Mindwtr CSV export holds both workspaces");
    ok(await ev(() => taskNotesFiles().map(f => f.name).sort().join()) === "TaskNotes/Home chore.md,TaskNotes/Inbox at work.md,TaskNotes/Write brief.md", "TaskNotes export holds both workspaces");
    // TaskPaper / HTML / Todoist ZIP (js/io/export-formats.js), and the per-workspace option
    await ev(() => ACT["io-export-taskpaper"]()); let tp = await ev(() => IOXUI.saved[IOXUI.saved.length - 1].text);
    ok(/Home chore/.test(tp) && /Write brief/.test(tp) && /Garden:/.test(tp) && /Launch:/.test(tp), "TaskPaper export holds both workspaces");
    await ev(() => ACT["io-export-html"]()); const html = await ev(() => IOXUI.saved[IOXUI.saved.length - 1].text);
    ok(/Home chore/.test(html) && /Write brief/.test(html), "HTML export holds both workspaces");
    await ev(() => ACT["io-export-todoist"]());
    const zipNames = await ev(async () => (await Zip.textFiles(IOXUI.saved[IOXUI.saved.length - 1].bytes)).map(f => f.name).sort().join());
    ok(/Garden/.test(zipNames) && /Launch/.test(zipNames), "Todoist CSV ZIP holds both workspaces' projects: " + zipNames);
    await go("settings/data");
    ok(await p.locator('#viewBody input[data-act-change="io-exp-ws"]').count() === 1, "Export formats offers “Only the open workspace”");
    await p.locator('#viewBody input[data-act-change="io-exp-ws"]').check(); await wait(100);
    await ev(() => ACT["io-export-taskpaper"]()); tp = await ev(() => IOXUI.saved[IOXUI.saved.length - 1].text);
    ok(!/Home chore/.test(tp) && /Write brief/.test(tp), "with the option ticked, TaskPaper holds only the open workspace");
    await p.locator('#viewBody input[data-act-change="io-exp-ws"]').uncheck(); await wait(100);
    // automatic/manual backups (IndexedDB)
    await ev(() => ACT["io-bk-now"]()); await p.waitForFunction(() => IOXUI.list[0] && IOXUI.list[0].label === "manual", null, { timeout: 8000 });
    ok(await ev(() => IOXUI.list[0].counts.tasks) === 3, "a manual backup counts every workspace's tasks");
    const autoData = await ev(async () => { const el = document.createElement("button"); el.dataset.v = IOXUI.list[0].id; await ACT["io-bk-dl"](el); return IOXUI.saved[IOXUI.saved.length - 1].text; });
    ok(JSON.parse(autoData).tasks.map(t => t.title).sort().join() === ALL3, "the stored backup holds both workspaces");
    // recovery snapshot
    const rec = await ev(() => recoverySnapshot("WS test"));
    ok(rec.counts.tasks === 3 && Object.keys(rec.data.tasks).length === 3, "a recovery snapshot holds and counts every workspace");
    // lose a task in each workspace, then restore the JSON backup (Replace): both come back
    await ev(() => { const ids = Object.values(Store.snapshot().tasks).filter(t => t.title === "Home chore" || t.title === "Write brief").map(t => t.id); ids.forEach(id => purgeTask(id)); });
    ok(await everyTitle(ev) === "Inbox at work", "a task removed in each workspace");
    await ev(async json => {
      const el = document.createElement("input"); el.type = "file"; el.dataset.do = "restore-file"; Object.defineProperty(el, "files", { value: [new File([json], "backup.json", { type: "application/json" })] });
      await DO_restore(el);
      function DO_restore(x) { return new Promise(res => { ACT.fl(x); setTimeout(res, 300); }); }
    }, bk.data);
    await wait(200);
    await ev(() => { const el = document.createElement("button"); el.dataset.do = "restore-replace"; ACT.fl(el); }); await wait(300);
    ok(await everyTitle(ev) === ALL3, "Replace restores every workspace");
    ok(await visible(ev) === "Inbox at work,Write brief" && await ev(() => OrgWs.active()) === wid, "still in Work, still only Work visible");
    await reload();
    ok(await everyTitle(ev) === ALL3, "the restore is stored for every workspace (after reload)");
    await ev(id => OrgWs.switchTo("default"), wid); await wait(200);
    ok(await visible(ev) === "Home chore" && await ev(() => visibleAreas().map(a => a.name).join()) === "Home", "Personal has its task and area back");
    // recovery snapshot restore also covers every workspace
    await ev(() => { Object.values(Store.snapshot().tasks).forEach(t => purgeTask(t.id)); });
    ok(await everyTitle(ev) === "", "every task removed");
    await ev(id => recRestore(id), rec.id); await wait(200);
    ok(await everyTitle(ev) === ALL3 && await visible(ev) === "Home chore", "restoring the recovery snapshot brings back both workspaces");
    // an older backup with only the open workspace keeps the other workspaces (and their entry in the list)
    await ev(async () => { const el = document.createElement("input"); el.type = "file"; el.dataset.do = "restore-file"; Object.defineProperty(el, "files", { value: [new File([JSON.stringify({ version: 2, tasks: [{ id: "old1", v: 2, title: "Old personal", status: "next", contexts: [], tags: [], relations: [], createdAt: 1, updatedAt: 1 }], projects: [], areas: [], settings: { schema: 2 } })], "old.json")] }); ACT.fl(el); await new Promise(r => setTimeout(r, 300)); });
    await wait(200); await ev(() => { const el = document.createElement("button"); el.dataset.do = "restore-replace"; ACT.fl(el); }); await wait(300);
    ok(await everyTitle(ev) === "Inbox at work,Old personal,Write brief", "a single-workspace backup replaces the open workspace and keeps Work: " + await everyTitle(ev));
    ok(await ev(() => OrgWs.list().some(w => w.name === "Work") && OrgWs.multi()), "the Work workspace entry is kept");
  });

  /* WS-S02 Reminders and notifications fire for every workspace; opening one switches to its workspace */
  await T("WS-S02", async ({ p, ev, ok, wait }) => {
    const wid = await setup(ev);
    await ev(() => OrgWs.switchTo("default"));
    const id = await ev(() => { const t = Object.values(Store.snapshot().tasks).find(x => x.title === "Write brief"); const real = S.tasks[t.id]; real.reminders = [{ id: "r1", type: "abs", at: "2026-11-16T09:58" }]; saveTask(real); return t.id; });
    await ev(() => { window.__notes = []; window.Notification = function (title, o) { this.title = title; this.body = o && o.body; window.__notes.push(this); }; window.Notification.permission = "granted"; });
    await ev(() => checkReminders()); await wait(100);
    ok(await ev(id => S.alerts.some(a => a.id === id) && S.tasks[id].firedKeys["r1@2026-11-16T09:58"], id), "a Work reminder fires while Personal is open");
    const alert = await p.locator("#alerts").innerText();
    ok(/Write brief/.test(alert) && /Work/.test(alert), "the in-page alert names the task and its workspace");
    ok(await ev(() => window.__notes.length === 1 && /Write brief/.test(window.__notes[0].title) && /Work/.test(window.__notes[0].body)), "the system notification fires and names the workspace");
    ok(await ev(() => OrgWs.active()) === "default", "firing does not switch workspace");
    await ev(id => { const r = Object.values(S.tasks).find(t => t.id === id); return !!r; }, id).then(v => ok(!v, "the Work task stays hidden from Personal views"));
    // clicking the system notification opens the task in its workspace
    await ev(() => window.__notes[0].onclick()); await wait(200);
    ok(await ev(wid => OrgWs.active() === wid, wid) && await ev(id => S.openId === id && !document.getElementById("drawer").hidden, id), "clicking the notification switches to Work and opens the task");
    await ev(() => { closeDrawer(); OrgWs.switchTo("default"); });
    // the in-page "Open" button does the same
    await ev(id => { S.alerts = [{ type: "task", id, at: "2026-11-16T09:58", label: "Reminder" }]; renderAlerts(); }, id);
    await p.click(`#alerts [data-act="al-open"][data-id="${id}"]`); await wait(200);
    ok(await ev(wid => OrgWs.active() === wid, wid) && await ev(id => S.openId === id, id), "the alert's Open switches to Work and opens the task");
    // native schedule (desktop/mobile) and digests count every workspace
    await ev(() => { closeDrawer(); OrgWs.switchTo("default"); });
    ok(await ev(() => allWorkspacesData().tasks.some(t => t.title === "Write brief") && remTasks().length === 3), "the reminder list (also handed to the native scheduler) covers every workspace");
    // completing a repeating Work task from the alert keeps the next copy in Work
    const nx = await ev(() => { const t = Object.values(Store.snapshot().tasks).find(x => x.title === "Inbox at work"); const real = S.tasks[t.id]; real.recurrence = { freq: "daily", interval: 1 }; real.due = "2026-11-16"; saveTask(real); completeTask(real.id); return Object.values(Store.snapshot().tasks).filter(x => x.title === "Inbox at work" && x.status !== "done").map(x => x.workspaceId); });
    ok(nx.length === 1 && nx[0] === wid, "a repeat completed while Personal is open keeps its next copy in Work: " + nx);
  });

  /* WS-S03 The lifecycle sweep (auto-archive, trash purge, SWEEP_HOOKS) runs over every workspace */
  await T("WS-S03", async ({ ev, ok }) => {
    const wid = await setup(ev);
    await ev(() => OrgWs.switchTo("default"));
    const r = await ev(() => {
      const all0 = Object.values(Store.snapshot().tasks); const brief = S.tasks[all0.find(x => x.title === "Write brief").id]; const inbox = S.tasks[all0.find(x => x.title === "Inbox at work").id];
      brief.status = "done"; brief.completedAt = Date.now() - 10 * 864e5; saveTask(brief); // auto-archive after 7 days
      inbox.deletedAt = Date.now() - 100 * 864e5; saveTask(inbox); // trash purge after 90 days
      let seen = null, areas = null; SWEEP_HOOKS.push(() => { seen = all().map(t => t.title).sort().join(); areas = S.settings.areas.map(a => a.name).sort().join(); });
      sweep(); SWEEP_HOOKS.pop();
      return { seen, areas, briefStatus: S.tasks[brief.id] && S.tasks[brief.id].status, inboxGone: !S.tasks[inbox.id], after: Object.values(S.tasks).map(t => t.title).join(), afterAreas: visibleAreas().map(a => a.name).join(), json: JSON.parse(JSON.stringify(S.settings.areas)).length };
    });
    ok(r.seen === "Home chore,Write brief", "SWEEP_HOOKS see every workspace's tasks: " + r.seen);
    ok(r.areas === "Home,Office", "…and every workspace's areas");
    ok(r.briefStatus === "archived", "a done Work task is auto-archived while Personal is open");
    ok(r.inboxGone, "a Work task trashed 100 days ago is purged");
    ok(r.after === "Home chore" && r.afterAreas === "Home" && r.json === 2, "after the sweep only Personal is visible again (areas stored in full)");
    // a strict "keep every copy" repeat in Work spawns its missed copies in Work (recurring generation hook)
    const sp = await ev(wid => { if (typeof spvSpawnMissed !== "function") return "skip";
      const t = createTask({ title: "Daily standup", status: "next", due: "2026-11-13", recurrence: { freq: "daily", interval: 1, behind: "all", strategy: "strict" } }); t.workspaceId = wid; saveTask(t); OrgWs.switchTo("default");
      sweep(); return Object.values(Store.snapshot().tasks).filter(x => x.title === "Daily standup").map(x => x.workspaceId === wid).join(); }, wid);
    ok(sp === "skip" || (sp.split(",").length > 1 && !sp.includes("false")), "missed repeat copies of a Work task are made in Work: " + sp);
    ok(await visible(ev) === "Home chore", "Personal views unchanged");
  });

  /* WS-S04 Search and Ctrl+K: the open workspace by default, “Search all workspaces” widens it; import dedupe sees every workspace */
  await T("WS-S04", async ({ p, ev, ok, wait, go }) => {
    const wid = await setup(ev);
    await ev(() => OrgWs.switchTo("default")); await wait(200);
    await p.fill("#search", "brief"); await p.locator("#search").dispatchEvent("input"); await wait(300);
    ok(!/Write brief/.test(await p.locator("#viewBody").innerText()), "search covers the open workspace by default");
    ok(await p.locator('#viewBody input[data-act-change="ox-ws-searchall"]').count() === 1, "the search page offers “Search all workspaces”");
    await p.locator('#viewBody input[data-act-change="ox-ws-searchall"]').check(); await wait(300);
    const body = await p.locator("#viewBody").innerText();
    ok(/Write brief/.test(body) && /Work/.test(body), "with the toggle on, a Work task is found and labelled with its workspace");
    ok(await visible(ev) === "Home chore", "views stay scoped to Personal");
    await p.locator('#viewBody .row:has-text("Write brief") .r-title, #viewBody .row:has-text("Write brief")').first().click(); await wait(300);
    ok(await ev(wid => OrgWs.active() === wid, wid) && await ev(() => S.openId && S.tasks[S.openId].title === "Write brief"), "opening the hit switches to Work and opens it");
    await ev(() => { closeDrawer(); OrgWs.switchTo("default"); lpSet("oxSearchAllWs", null); }); await go("inbox");
    // command palette
    await ev(() => openPalette()); await p.fill("#pl-pal-q", "write brief"); await p.locator("#pl-pal-q").dispatchEvent("input"); await wait(200);
    ok(!/Write brief/.test(await p.locator("#pl-pal-list").innerText()), "Ctrl+K searches the open workspace by default");
    ok(await p.locator('#modalWrap input[data-act-change="ox-ws-searchall"]').count() === 1, "the palette has the “Search all workspaces” toggle");
    await p.locator('#modalWrap input[data-act-change="ox-ws-searchall"]').check(); await wait(200);
    const pal = await p.locator("#pl-pal-list").innerText();
    ok(/Write brief/.test(pal) && /Work/.test(pal), "with the toggle, Ctrl+K finds the Work task with its workspace name");
    await ev(() => closeModal());
    // import dedupe: tasks imported in Work are recognised when the same file is imported in Personal
    await ev(wid => OrgWs.switchTo(wid), wid); await go("settings/data");
    const pick = async () => {
      for (let i = 0; i < 3; i++) {
        await p.clock.runFor(100); await wait(100);
        await p.locator('input[data-act-change="io-import-vikunja"]').first().setInputFiles(path.join(FX, "vikunja-export.zip"));
        if (await p.waitForFunction(() => { const m = document.querySelector("#modalWrap"); return m && !m.hidden && /Import from/.test(m.innerText); }, null, { timeout: 8000 }).then(() => true, () => false)) break;
      }
      await wait(100);
    };
    await pick(); await p.click('#modalWrap [data-act="io-apply"]'); await wait(300); await p.click('#modalWrap [data-act="close-modal"]');
    const inWork = await ev(() => Object.values(S.tasks).filter(t => t.ext && t.ext.system === "vikunja").length);
    ok(inWork === 4, "imported into the open workspace (Work): " + inWork);
    await ev(() => OrgWs.switchTo("default")); await go("settings/data");
    await pick();
    // (red team R11-03: matches in another workspace are skipped, never updated or copied, and the preview names it)
    const pv = await p.locator("#modalWrap").innerText();
    ok(/4\s*in another workspace, skipped/.test(pv) && /another workspace \(Work\): 4/.test(pv) && await p.locator('#modalWrap [data-act="io-apply"]').isDisabled(), "re-importing in Personal recognises the tasks already in Work (skipped, workspace named)");
  });

  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
