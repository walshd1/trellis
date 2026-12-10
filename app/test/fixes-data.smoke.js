/* Round-2 audit fixes: data safety, capture/parsing, time tracking, tasks (fixes-data.js (now js/core/flush-pending-writes.js, js/projects/dropped-tags.js, js/projects/project-completion.js, js/tasks/attachments.js, js/tasks/delete-confirm-setting.js, js/tasks/due-soon.js, js/tasks/planned-overdue.js, js/tasks/play-button.js) and the small edits it relies
   on in parse.js, engine.js, storage.js, js/tasks/sp-vikunja-extras.js, mindwtr-gaps.js, ui-base.js, js/tasks/todoist-ticktick-extras.js). Test ids FD-xx.
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); FD-07's recordings need Chromium's fake microphone, so other
   engines check its buttons and the no-MediaRecorder message only (a "skip - FD-07: needs Chromium" line).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/fixes-data.smoke.js */
"use strict";
const { browserType, isChromium, launchOptions, skipChromiumOnly } = require("./browser-lib.js");
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  const b = await browserType.launch(launchOptions(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]));
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 860 } }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  if (o.settings) await p.evaluate(s => { Object.assign(S.settings, s); saveSettings(); }, o.settings);
  if (o.examples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(200); }
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(200));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ev, wait, ok, go, ctx }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};

(async () => {
  /* FD-01 Data loss: a task captured ~50 ms before a reload survives (pending writes flush on pagehide) */
  await T("FD-01", async ({ p, ev, ok }) => {
    await p.fill("#qa", "Captured right before reload"); await p.press("#qa", "Enter");
    await p.waitForTimeout(50); await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
    ok(await ev(() => all().some(t => t.title === "Captured right before reload")), "quick-added task is kept across a reload at 50 ms");
    const id = await ev(() => all().find(t => t.title === "Captured right before reload").id);
    await ev(i => openDrawer(i), id); await p.waitForTimeout(100);
    await p.fill("#d-title", "Renamed right before reload"); await p.waitForTimeout(50); await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
    ok(await ev(i => S.tasks[i] && S.tasks[i].title === "Renamed right before reload", id), "a title being typed (debounced save) is kept too");
    ok(await ev(() => FDX.flushes.length === 0 && typeof flushPendingWrites === "function"), "flush hook installed");
  }, { clock: false });

  /* FD-02 Row play: plain tracking by default (idle detection works); Pomodoro only with the setting */
  await T("FD-02", async ({ p, ev, ok, go }) => {
    const id = await ev(() => createTask({ title: "Track me", status: "next" }).id); await go("next");
    await p.click(`#viewBody .row[data-id="${id}"] [data-act="sp-play"]`); await p.waitForTimeout(200);
    ok(await ev(i => S.tracking && S.tracking.taskId === i && !(typeof POMO !== "undefined" && POMO.running), id), "default: row play starts plain tracking, no focus session");
    await p.clock.runFor(75000); await p.mouse.move(300, 300); await p.clock.runFor(300); await p.waitForTimeout(150);
    ok(/You were away for/.test(await p.locator("#modalWrap").innerText()), "idle prompt appears after the idle time while tracking from the row");
    await ev(() => { closeModal(); if (S.tracking) spStop({ silent: true }); });
    await go("settings/time");
    ok(await p.locator('select[data-k="rowPlay"]').count() === 1, "setting shown under Time tracking");
    await p.selectOption('select[data-k="rowPlay"]', "pomodoro"); await p.waitForTimeout(150);
    ok(await ev(() => S.settings.rowPlay === "pomodoro"), "setting saved");
    await go("next"); await p.click(`#viewBody .row[data-id="${id}"] [data-act="sp-play"]`); await p.waitForTimeout(200);
    ok(await ev(i => POMO.running && S.ui.focusTask === i && S.tracking && S.tracking.taskId === i, id), "Pomodoro setting: row play starts a focus session linked to the task");
  }, { settings: { sp: { idleMin: 1, breakOn: false } } });

  /* FD-03 Mindwtr quick add: +NewProject creates the project and assigns it */
  await T("FD-03", async ({ p, ev, ok }) => {
    await p.fill("#qa", "Call vendor +HomeReno"); await p.press("#qa", "Enter"); await p.waitForTimeout(250);
    const t = await ev(() => { const t = all().find(x => /^Call vendor/.test(x.title)); return t && { title: t.title, proj: (S.projects[t.projectId] || {}).name }; });
    ok(t && t.title === "Call vendor" && t.proj === "HomeReno", "creates and assigns HomeReno: " + JSON.stringify(t));
    await p.fill("#qa", "Order tiles +HomeReno"); await p.press("#qa", "Enter"); await p.waitForTimeout(100); // first Enter accepts the +HomeReno suggestion
    if (await ev(() => !!document.querySelector("#qa").value.trim())) { await p.press("#qa", "Enter"); } await p.waitForTimeout(250);
    const t2 = await ev(() => all().filter(x => /tiles/.test(x.title)).map(x => [x.title, (S.projects[x.projectId] || {}).name]));
    ok(await ev(() => Object.values(S.projects).filter(x => x.name === "HomeReno").length === 1) && t2.length === 1 && t2[0][0] === "Order tiles" && t2[0][1] === "HomeReno", "a second capture reuses it: " + JSON.stringify(t2));
  }, { settings: { quickAddMode: "mindwtr" } });

  /* FD-04 Title edit re-reads dates: Todoist natural dates, SP @date; Mindwtr leaves unknown +Name in the title */
  await T("FD-04", async ({ p, ev, ok }) => {
    const id = await ev(() => createTask({ title: "Edit me" }).id); await ev(i => openDrawer(i), id); await p.waitForTimeout(150);
    await p.fill("#d-title", "Edit me tomorrow p1 @home"); await p.press("#d-title", "Enter"); await p.locator("#d-title").dispatchEvent("change"); await p.waitForTimeout(250);
    const t = await ev(i => S.tasks[i], id);
    ok(t.title === "Edit me" && (t.planned || t.due || "").startsWith("2026-11-17") && t.priority === 4 && t.tags.includes("home"), "Todoist: date, priority and label re-read: " + JSON.stringify([t.title, t.planned, t.due, t.priority, t.tags]));
    await ev(() => { S.settings.quickAddMode = "superprod"; saveSettings(); });
    const id2 = await ev(() => createTask({ title: "Plain" }).id); await ev(i => openDrawer(i), id2); await p.waitForTimeout(150);
    await p.fill("#d-title", "Fix sink @tomorrow"); await p.press("#d-title", "Enter"); await p.locator("#d-title").dispatchEvent("change"); await p.waitForTimeout(250);
    const t2 = await ev(i => S.tasks[i], id2);
    ok(t2.title === "Fix sink" && (t2.planned || t2.due || "").startsWith("2026-11-17"), "SP: @date re-read on edit: " + JSON.stringify([t2.title, t2.planned, t2.due]));
    await ev(() => { S.settings.detectDates = false; S.settings.quickAddMode = "todoist"; saveSettings(); });
    const id3 = await ev(() => createTask({ title: "Keep" }).id); await ev(i => openDrawer(i), id3); await p.waitForTimeout(150);
    await p.fill("#d-title", "Call mom tomorrow"); await p.press("#d-title", "Enter"); await p.locator("#d-title").dispatchEvent("change"); await p.waitForTimeout(250);
    ok(await ev(i => S.tasks[i].title === "Call mom tomorrow" && !S.tasks[i].planned && !S.tasks[i].due, id3), "Detect natural dates off: the word stays");
    await ev(() => { S.settings.detectDates = true; S.settings.quickAddMode = "mindwtr"; saveSettings(); });
    const id4 = await ev(() => createTask({ title: "Plan" }).id); await ev(i => openDrawer(i), id4); await p.waitForTimeout(150);
    const np = await ev(() => Object.keys(S.projects).length);
    await p.fill("#d-title", "Plan trip +Holiday #fun"); await p.press("#d-title", "Enter"); await p.locator("#d-title").dispatchEvent("change"); await p.waitForTimeout(250);
    ok(await ev(([i, k]) => S.tasks[i].title === "Plan trip +Holiday" && S.tasks[i].tags.includes("fun") && Object.keys(S.projects).length === k, [id4, np]), "Mindwtr: editing never creates a project from +Name");
  }, { settings: { quickAddMode: "todoist" } });

  /* FD-05 Todoist style: a passed planned date is overdue (Today, filter word, Reschedule) */
  await T("FD-05", async ({ p, ev, ok, go }) => {
    const id = await ev(() => createTask({ title: "Date passed", status: "next", planned: "2026-11-14" }).id);
    await go("today");
    const g = await ev(() => [...document.querySelectorAll("#viewBody .group")].map(g => ({ h: (g.querySelector(".group-h") || {}).textContent || "", rows: [...g.querySelectorAll(".row[data-id]")].map(r => S.tasks[r.dataset.id].title) })));
    ok(g.some(x => /^Overdue/.test(x.h.trim()) && x.rows.includes("Date passed")) && !g.some(x => /Planned for today/.test(x.h) && x.rows.includes("Date passed")), "Today: it sits in Overdue, not Planned for today");
    await ev(() => { go("search"); S.search = "overdue"; render(); }); await p.waitForTimeout(250);
    ok(await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].some(r => S.tasks[r.dataset.id].title === "Date passed")), "\"overdue\" filter word finds it");
    await go("today"); await p.click('#viewBody .group-h.overdue [data-act="tt-resched"]'); await p.waitForTimeout(150);
    await p.click('[data-act="tt-resched-go"]:has-text("Tomorrow")'); await p.waitForTimeout(200);
    ok(await ev(i => S.tasks[i].planned === "2026-11-17" && !S.tasks[i].due, id), "Reschedule moves the planned date (no deadline added)");
    await ev(() => { S.settings.quickAddMode = "mindwtr"; saveSettings(); });
    await ev(i => updateTask(i, { planned: "2026-11-14" }), id); await go("today");
    ok(await ev(() => !document.querySelector("#viewBody .group-h.overdue")), "other styles: a passed planned date rolls into Planned for today (unchanged)");
    await go("settings/general"); await p.check('input[data-k="plannedOverdue"]'); await p.waitForTimeout(100); await go("today");
    ok(await ev(() => !!document.querySelector("#viewBody .group-h.overdue")), "the setting turns it on in any style");
  }, { settings: { quickAddMode: "todoist" } });

  /* FD-06 TickTick style: searching #tag matches tags, not projects */
  await T("FD-06", async ({ ev, ok, p }) => {
    await ev(() => { const pr = createProject({ name: "Travel plans" }); createTask({ title: "Pack bags", tags: ["travel"], status: "next" }); createTask({ title: "Book flights", projectId: pr.id, status: "next" }); });
    await ev(() => { go("search"); S.search = "#travel"; render(); }); await p.waitForTimeout(250);
    const rows = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    ok(rows.includes("Pack bags") && !rows.includes("Book flights"), "#travel finds the tagged task only: " + rows);
  }, { settings: { quickAddMode: "ticktick" } });

  /* FD-07 In-app audio recording kept as a local attachment (task panel and quick-add bar) */
  await T("FD-07", async ({ ev, ok, p }) => {
    const id = await ev(() => createTask({ title: "Voice memo task" }).id); await ev(i => openDrawer(i), id); await p.waitForTimeout(200);
    ok(await p.locator('#drawer [data-act="fd-record"]').count() === 1, "Record audio button next to Attach");
    if (isChromium) { // recording needs Chromium's fake microphone (launch flags)
      await p.click('#drawer [data-act="fd-record"]'); await p.waitForTimeout(1500);
      ok(await ev(() => fdRecorder.state() === "recording"), "recording started");
      await p.click('#drawer [data-act="fd-record"]'); await p.waitForFunction(i => (S.tasks[i].attachments || []).length === 1, id, { timeout: 5000 });
      const a = await ev(i => S.tasks[i].attachments[0], id);
      ok(/^audio\//.test(a.type) && /^Voice note/.test(a.name) && /^data:audio\//.test(a.data || "") && a.size < 5 * 1024 * 1024, "kept as a local audio attachment: " + a.name + " " + a.type + " " + a.size);
      ok(await p.locator("#drawer audio").count() === 1, "drawer shows an audio player");
    } else skipChromiumOnly("FD-07", "fake microphone: recording into a task attachment and a quick-add voice note");
    await ev(() => closeDrawer()); await p.waitForTimeout(100);
    ok(await p.locator('#qaForm [data-act="fd-record"]').count() === 1, "quick-add bar has a voice-note button");
    if (isChromium) {
      await p.click('#qaForm [data-act="fd-record"]'); await p.waitForTimeout(1200); await p.click('#qaForm [data-act="fd-record"]');
      await p.waitForFunction(() => all().some(t => /^Voice note/.test(t.title) && (t.attachments || []).length === 1), null, { timeout: 5000 });
      ok(await ev(() => all().find(t => /^Voice note/.test(t.title)).status === "inbox"), "voice capture makes an Inbox task with the recording");
    }
    await ev(() => { window.__mr = window.MediaRecorder; window.MediaRecorder = undefined; });
    await ev(i => { openDrawer(i); ACT["fd-record"](document.createElement("button"), null); }, id); await p.waitForTimeout(200);
    ok(/Audio recording isn.t available here/.test(await ev(() => document.body.innerText)) && await ev(() => fdRecorder.state() === "idle"), "without MediaRecorder: a clear message, no error");
  }, { clock: false });

  /* FD-08 Drop a file onto the task panel or a task row to attach it */
  await T("FD-08", async ({ ev, ok, go }) => {
    const id = await ev(() => createTask({ title: "Drop target", status: "next" }).id); await ev(i => openDrawer(i), id);
    const dropOn = sel => ev(s => { const dt = new DataTransfer(); dt.items.add(new File(["hello"], "note.txt", { type: "text/plain" })); const tg = document.querySelector(s); const o = { bubbles: true, cancelable: true, dataTransfer: dt }; tg.dispatchEvent(new DragEvent("dragover", o)); tg.dispatchEvent(new DragEvent("drop", o)); }, sel);
    await dropOn("#d-notes, #drawer"); await new Promise(r => setTimeout(r, 400));
    ok(await ev(i => (S.tasks[i].attachments || []).length === 1 && S.tasks[i].attachments[0].name === "note.txt", id), "drop on the details panel attaches the file");
    await ev(() => closeDrawer()); await go("next");
    await dropOn(`#viewBody .row[data-id="${id}"]`); await new Promise(r => setTimeout(r, 400));
    ok(await ev(i => (S.tasks[i].attachments || []).length === 2, id), "drop on a task row attaches it to that task");
  });

  /* FD-09 Confirm before deleting (default on; second click / second key press) */
  await T("FD-09", async ({ ev, ok, p, go }) => {
    await go("settings/general");
    ok(/Confirm before deleting/i.test(await p.locator("#viewBody").innerText()) && await ev(() => S.settings.confirmDelete === false), "toggle in Settings → General, off by default (deletes keep Undo)");
    const id0 = await ev(() => createTask({ title: "Default delete", status: "next" }).id); await ev(i => openDrawer(i), id0); await p.waitForTimeout(150);
    await p.click('#drawer [data-act="d-trash"]'); await p.waitForTimeout(150);
    ok(await ev(i => !!S.tasks[i].deletedAt, id0), "default: one click deletes (with Undo), as before");
    await p.check('input[data-k="confirmDelete"]').catch(() => {}); await ev(() => { S.settings.confirmDelete = true; saveSettings(); });
    const id = await ev(() => createTask({ title: "Delete me", status: "next" }).id); await ev(i => openDrawer(i), id); await p.waitForTimeout(150);
    await p.click('#drawer [data-act="d-trash"]'); await p.waitForTimeout(100);
    ok(await ev(i => !S.tasks[i].deletedAt, id) && /Confirm delete/.test(await p.locator('#drawer [data-act="d-trash"]').innerText()), "first click asks for confirmation");
    await p.click('#drawer [data-act="d-trash"]'); await p.waitForTimeout(150);
    ok(await ev(i => !!S.tasks[i].deletedAt, id), "second click deletes");
    const id2 = await ev(() => createTask({ title: "Menu delete", status: "next" }).id); await go("next");
    await p.click(`#viewBody .row[data-id="${id2}"] .row-title`, { button: "right" }); await p.waitForTimeout(150);
    const menuTrash = () => ev(() => document.querySelector('#ctxMenu [data-cm="trash"]').click()); // the long menu can run past the viewport bottom
    await menuTrash(); await p.waitForTimeout(100);
    ok(await ev(i => !S.tasks[i].deletedAt, id2), "context menu: first click only arms");
    await menuTrash(); await p.waitForTimeout(150);
    ok(await ev(i => !!S.tasks[i].deletedAt, id2), "context menu: second click deletes");
    await ev(() => { S.settings.confirmDelete = false; saveSettings(); });
    const id3 = await ev(() => createTask({ title: "No confirm", status: "next" }).id); await ev(i => openDrawer(i), id3); await p.waitForTimeout(150);
    await p.click('#drawer [data-act="d-trash"]'); await p.waitForTimeout(150);
    ok(await ev(i => !!S.tasks[i].deletedAt, id3), "with the toggle off one click deletes");
    await ev(() => { S.settings.confirmDelete = true; saveSettings(); });
    const id4 = await ev(() => createTask({ title: "Key delete", status: "next" }).id);
    // a delete shortcut calls trashTask from a keydown handler (js/settings/key-presets.js / main.js); simulate exactly that
    const keyDel = () => ev(i => { document.addEventListener("keydown", () => trashTask(i), { once: true }); document.dispatchEvent(new KeyboardEvent("keydown", { key: "F13" })); }, id4);
    await keyDel(); ok(await ev(i => !S.tasks[i].deletedAt, id4), "delete key: first press asks");
    await keyDel(); ok(await ev(i => !!S.tasks[i].deletedAt, id4), "delete key: second press deletes");
  });

  /* FD-10 OmniFocus: dropped tags, due-soon threshold, complete project with its last action */
  await T("FD-10", async ({ ev, ok, p, go }) => {
    await ev(() => { createTask({ title: "Old errand", status: "next", tags: ["oldtag"] }); createTask({ title: "Mixed", status: "next", tags: ["oldtag", "work"] }); });
    await go("contexts");
    ok(await p.locator('#viewBody [data-act="tag-drop"][data-v="oldtag"]').count() === 1, "Contexts & Tags offers Drop for a tag");
    await p.click('#viewBody [data-act="tag-drop"][data-v="oldtag"]'); await p.waitForTimeout(200);
    ok(await ev(() => S.settings.tagDropped.oldtag === true && !allTags().includes("oldtag") && allTags({ withDropped: true }).includes("oldtag")), "dropped tag leaves the pickers");
    ok(await p.locator("#viewBody .fd-dropped").count() === 1, "listed under Dropped tags with Make active");
    await go("next");
    const rows = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    ok(!rows.includes("Old errand") && rows.includes("Mixed"), "a task with only dropped tags is unavailable; one active tag keeps it: " + rows);
    // due soon
    await ev(() => { createTask({ title: "Due in 2 days", status: "next", due: "2026-11-18" }); createTask({ title: "Due in 4 days", status: "next", due: "2026-11-20" }); });
    await go("duesoon");
    let r = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    ok(r.includes("Due in 2 days") && !r.includes("Due in 4 days"), "Due soon view uses the 2-day default: " + r);
    await go("settings/general"); await p.selectOption('select[data-k="dueSoonDays"]', "5"); await p.waitForTimeout(100);
    await go("duesoon"); r = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    ok(S_ok(r), "a 5-day window adds the later task");
    await go("forecast");
    ok(await ev(() => /Due soon/.test(document.querySelector("#viewBody").innerText) && document.querySelectorAll("#viewBody .fc-day.fc-soon").length === 5), "Forecast shows the due-soon group and marks the window");
    await go("next"); ok(await ev(() => !!document.querySelector("#viewBody .row.fd-soon")), "rows due soon get the due-soon colour");
    // project auto-complete
    const pid = await ev(() => createProject({ name: "Tiny proj" }).id);
    await ev(i => ACT["edit-project"]({ dataset: { id: i } }), pid); await p.waitForTimeout(150);
    ok(await p.locator('#modalWrap [name="fdAuto"]').count() === 1, "Edit project has 'Complete when completing the last action'");
    await p.check('#modalWrap [name="fdAuto"]'); await p.click('#modalWrap form[data-form="pj-project"] .btn.primary'); await p.waitForTimeout(150);
    ok(await ev(i => S.projects[i].autoComplete === true, pid), "saved on the project");
    const st = await ev(i => { const t = createTask({ title: "Only action", status: "next", projectId: i }); completeTask(t.id); return S.projects[i].status; }, pid);
    ok(st === "archived" && await ev(i => !!S.projects[i].completedAt, pid), "completing the last action completes the project");
    const pid2 = await ev(() => createProject({ name: "Manual proj" }).id);
    ok(await ev(i => { const t = createTask({ title: "Solo", status: "next", projectId: i }); completeTask(t.id); return S.projects[i].status === "active"; }, pid2), "projects without the option stay active (Mindwtr prompt instead)");
    function S_ok(list) { return list.includes("Due in 4 days"); }
  });

  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
