/* Import / export / backup extras in the real page (io-extra.js (now js/io/backups.js, js/io/export-formats.js, js/io/import-ui.js, js/io/importers-more.js)). Test ids IO-Sxx.
   Run: node app/test/io-extra.smoke.js
   Fixtures: test/fixtures/io/ (made-up sample exports). Network is blocked; the clock is pinned. */
"use strict";
const { browserType: chromium, saveShot, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const FX = path.join(__dirname, "fixtures", "io");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.dark ? "dark" : "light", timezoneId: "Europe/London" }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await p.evaluate(() => Lazy.load("importers")); // the parsers, preview and export formats (Lazy group "importers", js/io/import-ui.js)
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  if (!o.noBootWait) await p.waitForFunction(() => typeof IOXUI !== "undefined" && IOXUI.list.length >= 1, null, { timeout: 10000 }).catch(() => {}); // boot backup re-renders Settings
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const modal = () => p.locator("#modalWrap").innerText();
  const pick = async (kind, files, nth = 0) => { // let pending (fake-clock) renders run first: a re-render would detach the input mid-upload
    for (let i = 0; i < 3; i++) {
      if (o.clock !== false) await p.clock.runFor(100); await wait(100);
      await p.locator(`input[data-act-change="io-import-${kind}"]`).nth(nth).setInputFiles(files);
      if (await p.waitForFunction(() => { const m = document.querySelector("#modalWrap"); return m && !m.hidden && /Import from|Can't import/.test(m.innerText); }, null, { timeout: 8000 }).then(() => true, () => false)) break;
    }
    await wait(100);
  };
  try { await fn({ p, ev, wait, ok, go, ctx, modal, pick }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const fx = f => path.join(FX, f);
const count = (ev, sys) => ev(s => Object.values(S.tasks).filter(t => !t.deletedAt && t.ext && t.ext.system === s).length, sys);

(async () => {
  /* IO-S01 Settings → Data lists the importers (VK-S02, VK-S05, Things 60, Mindwtr 247), export formats (OF 64/71, Todoist 95) and
     automatic backups (Todoist 114, SP-D03); #settings/import opens the Data page; works at 400 px in dark mode */
  await T("IO-S01", async ({ p, ev, ok, go }) => {
    await go("settings/import");
    // the backups section (Lazy.settings, js/io/backups-settings.js) is drawn once its group has loaded
    await p.waitForFunction(() => /Back up automatically/.test(document.querySelector("#viewBody").textContent), null, { timeout: 10000 }).catch(() => {});
    const t = await p.locator("#viewBody").innerText();
    ok(/Vikunja export/.test(t) && /Trello/.test(t) && /Microsoft To Do/.test(t) && /WeKan/.test(t) && /Planka/.test(t), "Vikunja, Trello, Microsoft To Do, WeKan and Planka importers on #settings/import");
    ok(/Apple Reminders/.test(t) && /TaskPaper/.test(t) && /Obsidian/.test(t), "Apple Reminders, TaskPaper and Obsidian importers");
    ok(/Automatic backups/.test(t) && /Back up automatically/.test(t), "automatic backups section");
    await go("settings/data");
    const btns = await ev(() => [...document.querySelectorAll("#viewBody button")].map(x => (x.dataset.act || "") + ":" + x.textContent.trim()).filter(t => /export/i.test(t)));
    ok(btns.some(x => /todoist/i.test(x)) && btns.some(x => /template/i.test(x)) && btns.some(x => /html/i.test(x)) && btns.some(x => /taskpaper/i.test(x)), "export buttons: " + btns.filter(x => /io-/.test(x)).join(" | "));
    const acts = await ev(() => Object.keys(ACT).filter(k => /taskpaper|export.*html/i.test(k)));
    ok(acts.includes("io-export-taskpaper") && acts.includes("io-import-taskpaper") && acts.includes("io-export-html"), "ACT names " + acts.join(", "));
    ok(await ev(() => ["vikunja", "trello", "wekan", "planka", "msTodo", "ics", "remindersCSV", "taskpaper", "obsidian"].every(k => typeof Importers[k] === "function")), "parsers available on Importers");
    const wide = await ev(() => document.documentElement.scrollWidth <= innerWidth + 1);
    ok(wide, "no horizontal scroll at 400 px");
    await saveShot(p, "io-extra-settings-400-dark.png");
  }, { width: 400, dark: true });

  /* IO-S02 Vikunja export ZIP: preview with counts + mapping, import, re-import dedupe (skip / update), undo (VK-S02) */
  await T("IO-S02", async ({ p, ev, ok, go, modal, pick }) => {
    await go("settings/data");
    await pick("vikunja", fx("vikunja-export.zip"));
    let m = await modal();
    ok(/Import from Vikunja/.test(m) && /4\s*new tasks/.test(m) && /How fields map/.test(m) && /Kanban buckets/.test(m) && /Sections/.test(m), "preview: counts and field mapping");
    ok(/attachment/.test(m) && /Fix the leaking tap/.test(m), "warnings and sample rows");
    ok(await ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && t.ext).length) === 0, "nothing added before confirming");
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p);
    ok(await count(ev, "vikunja") === 4, "4 tasks imported");
    const r = await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Fix the leaking tap"); const sub = Object.values(S.tasks).find(x => x.title === "Buy washers"); const pr = S.projects[t.projectId]; const g = Object.values(S.projects).find(x => x.name === "Garden");
      return { proj: pr.name, sec: (pr.sections.find(s => s.id === t.sectionId) || {}).title, tags: t.tags, star: t.starred, prio: t.priority, sub: (sub.relations || []).some(x => x.kind === "parenttask" && x.taskId === t.id), subDone: sub.status, gardenParent: g && S.projects[g.parentId] && S.projects[g.parentId].name }; });
    ok(r.proj === "Home" && r.sec === "Doing" && r.tags.join() === "diy,urgent stuff" && r.star && r.prio === 3, "project, section, tags, star, priority: " + JSON.stringify(r));
    ok(r.sub && r.subDone === "done" && r.gardenParent === "Home", "subtask relation and child project");
    ok(/Undo import/.test(await modal()), "result offers undo");
    await p.click('#modalWrap [data-act="close-modal"]');
    // re-import: dedupe
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Fix the leaking tap"); t.title = "Fix the tap (edited here)"; saveTask(t); });
    await pick("vikunja", fx("vikunja-export.zip"));
    m = await modal();
    ok(/4\s*already imported/.test(m) && /existing projects/.test(m), "re-import preview recognises imported tasks and projects");
    ok(await p.locator('#modalWrap [data-act="io-apply"]').isDisabled(), "nothing new to import by default");
    await p.click('#modalWrap [data-act="io-dupes"][data-v="update"]'); await settle(p);
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p);
    ok(await count(ev, "vikunja") === 4 && await ev(() => Object.values(S.projects).filter(x => !x.deletedAt && x.name === "Home").length) === 1, "no duplicates after re-import");
    ok(await ev(() => Object.values(S.tasks).some(x => x.title === "Fix the leaking tap")), "update restored the title from the file");
    await p.click('#modalWrap [data-act="io-undo"]'); await settle(p);
    ok(await ev(() => Object.values(S.tasks).some(x => x.title === "Fix the tap (edited here)")), "undo of the update brings the local edit back");
  });

  /* IO-S03 Trello, WeKan, Planka, Microsoft To Do (VK-S05); a file picked under the wrong button is detected */
  await T("IO-S03", async ({ p, ev, ok, go, modal, pick }) => {
    await go("settings/data");
    for (const [kind, file, sys, nTasks] of [["trello", "trello-board.json", "trello", 3], ["wekan", "wekan-board.json", "wekan", 2], ["planka", "planka-board.json", "planka", 2], ["mstodo", "mstodo-lists.json", "mstodo", 3]]) {
      await pick(kind, fx(file));
      ok(new RegExp(`${nTasks}\\s*new tasks`).test(await modal()), `${kind}: preview shows ${nTasks} tasks`);
      await p.click('#modalWrap [data-act="io-apply"]'); await settle(p); await p.click('#modalWrap [data-act="close-modal"]');
      ok(await count(ev, sys) === nTasks, `${kind}: imported`);
    }
    const r = await ev(() => { const c = Object.values(S.tasks).find(t => t.title === "Draft homepage copy"); const d = Object.values(S.tasks).find(t => t.title === "Call the dentist"); return { steps: c.steps.length, sec: S.projects[c.projectId].sections.find(s => s.id === c.sectionId).title, dentist: [d.status, d.starred, d.projectId] }; });
    ok(r.steps === 2 && r.sec === "Backlog" && r.dentist[0] === "inbox" && r.dentist[1] && !r.dentist[2], "Trello sections/checklist and To Do inbox/important mapped: " + JSON.stringify(r));
    await pick("wekan", fx("trello-board.json"));
    ok(/Import from Trello/.test(await modal()) && /read as one/.test(await modal()), "Trello file under the WeKan button is read as Trello");
    await p.click('#modalWrap [data-act="close-modal"]');
    await pick("trello", fx("reminders.csv"));
    ok(/Can't import from Trello/.test(await modal()) && /not valid JSON/.test(await modal()), "wrong file explained, nothing imported");
  });

  /* IO-S04 Apple Reminders: .ics and CSV (Things "Import from Apple Reminders") */
  await T("IO-S04", async ({ p, ev, ok, go, modal, pick }) => {
    await go("settings/data");
    await pick("reminders", fx("reminders.ics"));
    ok(/Import from Apple Reminders/.test(await modal()) && /3\s*new tasks/.test(await modal()) && /Errands/.test(await modal()), "ics preview");
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p); await p.click('#modalWrap [data-act="close-modal"]');
    const r = await ev(() => { const a = Object.values(S.tasks).find(t => t.title === "Pick up dry cleaning"); const id = Object.values(S.tasks).find(t => t.title === "Bring ID"); return { due: a.due, prio: a.priority, rem: a.reminders.length, proj: S.projects[a.projectId].name, idSub: (id.relations || []).some(x => x.kind === "parenttask"), idDone: id.status }; });
    ok(r.due === "2026-11-20" && r.prio === 3 && r.rem === 1 && r.proj === "Errands" && r.idSub && r.idDone === "done", "reminder fields: " + JSON.stringify(r));
    await pick("reminders", fx("reminders.csv"));
    ok(/3\s*new tasks/.test(await modal()) && /existing projects/.test(await modal()), "CSV preview reuses the Errands project");
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p);
    ok(await ev(() => Object.values(S.projects).filter(x => !x.deletedAt && x.name === "Errands").length) === 1 && await count(ev, "reminders") === 3, "CSV imported into the existing list project");
  });

  /* IO-S05 TaskPaper import + TaskPaper and HTML export (OmniFocus 64, 71) */
  await T("IO-S05", async ({ p, ev, ok, go, modal, pick }) => {
    await go("settings/data");
    await pick("taskpaper", fx("omnifocus.taskpaper"));
    ok(/Import from TaskPaper/.test(await modal()) && /7\s*new tasks/.test(await modal()), "TaskPaper preview");
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p); await p.click('#modalWrap [data-act="close-modal"]');
    const r = await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Choose tiles"); const pr = S.projects[t.projectId]; return { proj: pr.name, flow: pr.flow, sec: pr.sections.find(s => s.id === t.sectionId).title, ctx: t.contexts, inbox: Object.values(S.tasks).find(x => x.title === "Call the plumber").status }; });
    ok(r.proj === "Renovation" && r.flow === "sequential" && r.sec === "Kitchen" && r.ctx.join() === "errands,phone" && r.inbox === "inbox", "imported structure " + JSON.stringify(r));
    await p.click('#viewBody [data-act="io-export-taskpaper"]'); await settle(p);
    const tp = await ev(() => IOXUI.saved[IOXUI.saved.length - 1]);
    ok(/\.taskpaper$/.test(tp.filename) && /^Renovation: .*@parallel\(false\)/m.test(tp.text) && /\t\t- Choose tiles .*@tags\(errands, phone\)/.test(tp.text), "TaskPaper export file");
    await p.click('#viewBody [data-act="io-export-html"]'); await settle(p);
    const h = await ev(() => IOXUI.saved[IOXUI.saved.length - 1]);
    ok(/\.html$/.test(h.filename) && /<h3>Renovation/.test(h.text) && /Choose tiles/.test(h.text) && /@media print/.test(h.text), "HTML export file");
    const reparsed = await ev(t => Importers.taskpaper(t, { now: new Date() }).tasks.length, tp.text);
    ok(reparsed >= 4, "exported TaskPaper parses again (" + reparsed + " open tasks)");
  });

  /* IO-S06 Obsidian vault folder and ZIP, required-tag option re-parses the preview, re-import picks up completions (Mindwtr 247) */
  await T("IO-S06", async ({ p, ev, ok, go, modal, pick }) => {
    await go("settings/data");
    await pick("obsidian", fx("vault"), 0);
    let m = await modal();
    ok(/Import from Obsidian/.test(m) && /10\s*new tasks/.test(m) && /Put tasks in/.test(m), "folder preview with options");
    await p.fill('#modalWrap input[data-k="requiredTag"]', "#task"); await p.press('#modalWrap input[data-k="requiredTag"]', "Tab"); await settle(p);
    m = await modal();
    ok(/2\s*new tasks/.test(m) && /without the required tag/.test(m), "required tag narrows the preview");
    await p.fill('#modalWrap input[data-k="requiredTag"]', ""); await p.press('#modalWrap input[data-k="requiredTag"]', "Tab"); await settle(p);
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p); await p.click('#modalWrap [data-act="close-modal"]');
    const r = await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Write press release"); const q = Object.values(S.tasks).find(x => x.title === "Get quotes from the team"); return { proj: S.projects[t.projectId].name, link: t.links[0].url, due: t.due, nested: (q.relations || []).some(x => x.kind === "parenttask" && x.taskId === t.id) }; });
    ok(r.proj === "Launch" && r.link === "obsidian://open?vault=vault&file=Projects%2FLaunch" && r.due === "2026-11-25" && r.nested, "vault tasks " + JSON.stringify(r));
    await pick("obsidian", fx("vault.zip"), 1);
    m = await modal();
    ok(/10\s*already imported/.test(m), "the ZIP of the same vault is recognised as already imported");
    await p.click('#modalWrap [data-act="close-modal"]');
  });

  /* IO-S07 Todoist CSV (ZIP of projects) and project template export, re-imported with the Todoist importer (Todoist 95) */
  await T("IO-S07", async ({ p, ev, ok, go }) => {
    await ev(() => { const pr = createProject({ name: "Moving", sections: [{ id: "sx", title: "Packing", flow: "parallel" }] }); createTask({ title: "Buy boxes", status: "next", projectId: pr.id, priority: 4, due: "2026-11-20", tags: ["shop"] }); createTask({ title: "Pack books", status: "next", projectId: pr.id, sectionId: "sx", steps: [{ id: "s1", text: "Shelf 1", done: false }] }); createTask({ title: "Loose idea", status: "inbox" }); });
    await go("settings/data");
    await p.click('#viewBody [data-act="io-export-todoist"]'); await settle(p);
    const z = await ev(async () => { const s = IOXUI.saved[IOXUI.saved.length - 1]; const files = await Zip.textFiles(s.bytes); return { name: s.filename, files: files.map(f => f.name), plan: Importers.todoist(files, { now: new Date() }) }; });
    ok(/trellis-todoist-.*\.zip$/.test(z.name) && z.files.includes("Moving.csv") && z.files.includes("Inbox.csv"), "ZIP with one CSV per project: " + z.files.join(", "));
    const bt = z.plan.tasks.find(t => t.title === "Buy boxes"); const pb = z.plan.tasks.find(t => t.title === "Pack books");
    ok(bt.priority === 4 && bt.due === "2026-11-20" && bt.tags.join() === "shop" && z.plan.tasks.some(t => t.title === "Shelf 1" && t.parentKey === pb.key), "Todoist importer reads the export back (the step as a sub-task)");
    await p.selectOption("#viewBody [data-io-tpl]", { label: "Moving" });
    await p.click('#viewBody [data-act="io-export-template"]'); await settle(p);
    const tpl = await ev(() => IOXUI.saved[IOXUI.saved.length - 1]);
    ok(tpl.filename === "Moving.csv" && /^TYPE,CONTENT/.test(tpl.text) && /section,Packing/.test(tpl.text) && !/2026-11-20/.test(tpl.text), "template CSV without dates");
  });

  /* IO-S08 Automatic periodic backups: first on load, daily by default, identical data skipped, rotation, restore, download,
     survive a reload (IndexedDB) (Todoist 114, SP-D03) */
  await T("IO-S08", async ({ p, ev, ok, go }) => {
    await p.waitForFunction(() => IOXUI.list.length >= 1, null, { timeout: 15000 }).catch(() => {});
    ok(await ev(() => IOXUI.idb === true && IOXUI.list.length === 1 && IOXUI.list[0].label === "auto"), "an automatic backup is taken when the app opens");
    const before = await ev(() => IOXUI.backups);
    await p.clock.fastForward(2 * 3600e3); await settle(p);
    ok(await ev(() => IOXUI.list.length) === 1, "not again two hours later (daily)");
    await p.clock.fastForward(23 * 3600e3); await settle(p);
    ok(await ev(() => IOXUI.list.length) === 1 && await ev(() => IOXUI.backups) === before, "a day later with no changes: skipped (identical data)");
    await ev(() => createTask({ title: "Second day task", status: "next" }));
    await p.clock.fastForward(25 * 3600e3); await p.waitForFunction(() => IOXUI.list.length >= 2, null, { timeout: 10000 }).catch(() => {}); // the backup is written to IndexedDB: async
    ok(await ev(() => IOXUI.list.length) === 2, "a day later with changes: a second backup");
    await go("settings/data");
    await p.selectOption('#viewBody select[data-act-change="io-bk-set"][data-k="every"]', "hour");
    ok(await ev(() => JSON.parse(localStorage.getItem("trellis-layout-v1")).ioBackup.every === "hour"), "frequency setting saved (per device)");
    for (let i = 0; i < 4; i++) { await ev(i => createTask({ title: "Hourly " + i, status: "next" }), i); await p.clock.fastForward(3600e3 + 60e3); await p.clock.fastForward(10 * 60e3); await p.waitForFunction(n => IOXUI.list.length >= n, 3 + i, { timeout: 10000 }).catch(() => {}); }
    ok(await ev(() => IOXUI.list.length) === 6, "hourly backups accumulate: " + await ev(() => IOXUI.list.length));
    await p.selectOption('#viewBody select[data-act-change="io-bk-set"][data-k="keep"]', "3"); await p.waitForFunction(() => IOXUI.list.length <= 3, null, { timeout: 10000 }).catch(() => {});
    ok(await ev(() => IOXUI.list.length) === 3, "keep 3 rotates out the oldest");
    await go("settings/data");
    ok(/Automatic backup/.test(await p.locator("#viewBody").innerText()) && await p.locator('#viewBody [data-act="io-bk-restore"]').count() === 3, "listed in Settings with Restore");
    await p.click('#viewBody [data-act="io-bk-now"]'); await p.waitForFunction(() => IOXUI.list.length && IOXUI.list[0].label === "manual", null, { timeout: 10000 }).catch(() => {});
    ok(await ev(() => IOXUI.list.length === 3 && IOXUI.list[0].label === "manual"), "Back up now");
    await p.locator('#viewBody [data-act="io-bk-dl"]').first().click(); await settle(p);
    const dl = await ev(() => { const s = IOXUI.saved[IOXUI.saved.length - 1]; const v = Importers.backup(s.text); return { name: s.filename, ok: v.ok, n: v.summary && v.summary.tasks }; });
    ok(/^trellis-backup-.*\.json$/.test(dl.name) && dl.ok && dl.n >= 5, "download is a valid Trellis backup " + JSON.stringify(dl));
    // restore the oldest kept backup (before "Hourly 3")
    const target = await ev(() => IOXUI.list[IOXUI.list.length - 1].id);
    await ev(() => { Object.values(S.tasks).filter(t => /Hourly|Second day/.test(t.title)).forEach(t => purgeTask(t.id)); });
    // purging redraws Settings: a first click on the button before that redraw armed a button the redraw then replaced, and
    // the second click only armed the new one. Wait for the restore after the confirm (it reads IndexedDB and loads the
    // importers first)
    const sel = `#viewBody [data-act="io-bk-restore"][data-v="${target}"]`;
    // both clicks go in inside the page on the same element, one after the other: a redraw between two separate Playwright
    // clicks (or the 3.5 s confirm window running out on a slow machine) replaced the armed button with an unarmed one, and
    // CI timed out waiting for it. The first click must arm it; the second, on the armed button, restores.
    await p.waitForSelector(sel, { timeout: 10000 });
    const armed = await ev(s => { const el = document.querySelector(s); if (!el) return "no button"; el.click(); const a = !!el.dataset.confirm; el.click(); return a; }, sel);
    ok(armed === true, "the first Restore click asks for confirmation (" + armed + ")");
    await p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Second day task") && Object.values(S.tasks).some(t => t.title === "Hourly 0"), null, { timeout: 10000 }).catch(() => {});
    ok(await ev(() => Object.values(S.tasks).some(t => t.title === "Second day task") && Object.values(S.tasks).some(t => t.title === "Hourly 0")), "restore brings deleted tasks back (two-click confirm)");
    ok(await ev(() => (recoverySnapshots() || []).some(s => /restoring a backup/.test(s.label))), "a recovery snapshot is taken before restoring");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await p.waitForFunction(() => IOXUI.list.length >= 3, null, { timeout: 10000 }).catch(() => {});
    ok(await ev(() => IOXUI.list.length) >= 3, "backups survive a reload (IndexedDB)");
    await ev(() => { lpSet("ioBackup", Object.assign({}, lpGet("ioBackup", {}), { on: false })); });
    const c0 = await ev(() => IOXUI.backups); await ev(() => createTask({ title: "No backup now", status: "next" })); await p.clock.fastForward(2 * 3600e3); await settle(p);
    ok(await ev(() => IOXUI.backups) === c0, "turning automatic backups off stops them");
  });

  console.log(fails.length ? `io-extra.smoke.js: ${fails.length} failed\n${fails.join("\n")}` : `io-extra.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
