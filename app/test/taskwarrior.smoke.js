/* Taskwarrior gap wave A in the running app (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes"). Check ids TWS-xx.
   Run: node test/taskwarrior.smoke.js */
const path = require("path");
const fs = require("fs");
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const url = "file://" + path.resolve(__dirname, "../index.html");
const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") }); // a Monday
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await p.evaluate(() => Lazy.load("importers")); // the importers and Settings → Data sections (Lazy group "importers")
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await settle(p);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  const go = async r => { await ev(r => { S.search = ""; go(r); render(); }, r); await settle(p); };
  const rowIds = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => r.dataset.id));

  /* TWS-01 (bug 2): quick add "/done" logs a finished task with a completion time */
  await go("inbox");
  const before = await ev(() => Object.keys(S.tasks));
  await ev(() => { S.settings.quickAddMode = "trellis"; saveSettings(); });
  await p.fill("#qa", "Mowed the lawn /done"); await settle(p);
  if (await ev(() => { const s = document.getElementById("qaTokens"); return !!s && !s.hidden; })) await p.press("#qa", "Escape");
  await p.press("#qa", "Enter"); await settle(p);
  const lg = await ev(b => { const t = Object.values(S.tasks).find(x => !b.includes(x.id)); return t ? { title: t.title, status: t.status, completedAt: t.completedAt } : null; }, before);
  ok(lg && lg.title === "Mowed the lawn" && lg.status === "done" && typeof lg.completedAt === "number" && lg.completedAt > 0, "TWS-01: quick add /done sets completedAt");

  /* TWS-02 (bug 1): NOT in the search box works like - */
  const notq = await ev(() => { const r = {}; for (const q of ["NOT #weekend", "-#weekend"]) { S.search = q; go("inbox"); render(); r[q] = document.querySelectorAll("#viewBody .row[data-id]").length; } S.search = ""; render(); return r; });
  ok(notq["NOT #weekend"] > 0 && notq["NOT #weekend"] === notq["-#weekend"], "TWS-02: NOT #tag in the search box finds the same tasks as -#tag " + JSON.stringify(notq));

  /* TWS-03 (bug 4): Blocked by blocks; the Blocked view; a done blocker frees the task */
  const bl = await ev(() => {
    const x = createTask({ title: "Paint fence TW", status: "next", due: today() }), y = createTask({ title: "Buy paint TW", status: "next" });
    relateTasks(x.id, y.id, "blocked"); return { x: x.id, y: y.id };
  });
  await go("next"); let ids = await rowIds();
  ok(!ids.includes(bl.x) && ids.includes(bl.y), "TWS-03: a blocked task leaves Next (its blocker stays)");
  await go("today"); ok(!(await rowIds()).includes(bl.x), "TWS-03: …and Today");
  await go("blocked");
  ok((await rowIds()).includes(bl.x) && /Waiting on/.test(await p.textContent("#viewBody")) && await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); const by = r && r.nextElementSibling; return !!by && by.classList.contains("twa-by") && by.textContent.includes("Buy paint TW"); }, bl.x), "TWS-03: the Blocked view lists it with the task it waits on");
  const fb = await ev(() => { const f = compileSearchQuery("blocked"); return Object.values(S.tasks).filter(t => f.test(t)).map(t => t.id); });
  ok(fb.includes(bl.x) && !fb.includes(bl.y), "TWS-03: the filter word blocked finds it");
  await p.evaluate(() => { document.querySelectorAll("#alerts,.toasts,#toasts").forEach(e => e.setAttribute("style", "")); });
  await ev(id => completeTask(id), bl.y); await settle(p);
  ok(/Now available: Paint fence TW/.test(await p.textContent("#toasts")), "TWS-03: completing the blocker says the task is available now");
  await go("next"); ok((await rowIds()).includes(bl.x), "TWS-03: …and it is back in Next");

  /* TWS-04 (gap 2): import the Taskwarrior fixture through Settings → Data, then import it again */
  const fixture = path.resolve(__dirname, "fixtures", "tw-export.json");
  await go("settings/data"); await settle(p);
  ok(await p.locator('[data-sec="io-import"] input[data-act-change="io-import-taskwarrior"]').count() === 1 && await p.locator('[data-sec="twa"]').count() === 1, "TWS-04: More importers and the Taskwarrior section offer the importer");
  await p.setInputFiles('[data-sec="io-import"] input[data-act-change="io-import-taskwarrior"]', fixture); await settle(p);
  ok(/Import from Taskwarrior/.test(await p.textContent("#modalWrap")) && /Repeating series/.test(await p.textContent("#modalWrap")), "TWS-04: the preview names the source and the series / dependency notes");
  await p.click('#modalWrap [data-act="io-apply"]'); await settle(p);
  const im = await ev(() => {
    const tw = Object.values(S.tasks).filter(t => !t.deletedAt && t.ext && t.ext.system === "taskwarrior");
    const by = n => tw.find(t => t.title === n);
    const fence = by("Paint the fence"), buy = by("Buy paint"), rent = by("Pay rent"), taxes = by("File taxes");
    const garden = S.projects[fence.projectId], home = garden && S.projects[garden.parentId];
    const est = (garden.fields || []).find(f => f.name === "estimate"); const opt = est && (est.options || []).find(o => o.id === (fence.cf || {})[est.id]);
    return { n: tw.length, tree: home && home.name + "." + garden.name, blocked: Engine.isBlocked(fence, S.tasks) && (fence.relations || []).some(r => r.kind === "blocked" && r.taskId === buy.id),
      ann: (fence.comments || []).map(c => c.text), rec: rent.recurrence && rent.recurrence.freq + "/" + rent.recurrence.ends.type, rents: tw.filter(t => t.title === "Pay rent").length,
      done: taxes.status === "done" && !!taxes.completedAt, est: est && est.type + ":" + (opt && opt.name), tags: fence.tags.join(","), prio: fence.priority, start: buy.start };
  });
  ok(im.n === 5 && im.tree === "Home.Garden" && im.blocked && im.ann[0] === "Check the colour with Sam" && im.rec === "month/on" && im.rents === 1 && im.done && im.est === "select:large" && im.tags === "weekend,outdoor" && im.prio === 3 && /^2026-11-20/.test(im.start || ""),
    "TWS-04: tasks, nested projects, depends, annotations, one repeating task per series, completion, UDA property, tags, priority, wait " + JSON.stringify(im));
  await ev(() => closeModal());
  await p.setInputFiles('[data-sec="io-import"] input[data-act-change="io-import-taskwarrior"]', fixture); await settle(p);
  await p.click('#modalWrap [data-act="io-apply"]'); await settle(p); await ev(() => closeModal());
  ok(await ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && t.ext && t.ext.system === "taskwarrior").length) === 5, "TWS-04: importing the same file again updates by uuid (no duplicates)");

  /* TWS-05 (gap 2): export Taskwarrior JSON and compare with the fixture (urgency, id, modified are computed) */
  const exp = await ev(() => ACT["twa-export"]());
  const orig = JSON.parse(fs.readFileSync(fixture, "utf8"));
  const drop = r => { const o = Object.assign({}, r); delete o.urgency; delete o.id; delete o.modified; return o; };
  const byU = Object.fromEntries(exp.filter(r => r.uuid).map(r => [r.uuid, drop(r)]));
  const diffs = orig.map(drop).filter(r => JSON.stringify(Object.keys(r).sort().map(k => [k, r[k]])) !== JSON.stringify(Object.keys(byU[r.uuid] || {}).sort().map(k => [k, (byU[r.uuid] || {})[k]])));
  ok(diffs.length === 0 && orig.every(r => byU[r.uuid]), "TWS-05: import → export round trip keeps every record and field " + JSON.stringify(diffs.map(d => [d.uuid, byU[d.uuid]])).slice(0, 600));

  /* TWS-06 (gap 15): short working-set ids, Quick Open #n / n-m, filters */
  await ev(() => { S.settings.twaShortIds = true; saveSettings(); });
  await go("next"); await settle(p);
  const sids = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].slice(0, 4).map(r => [r.dataset.id, (r.querySelector(".twa-sid") || {}).textContent]));
  ok(sids.length >= 3 && sids.every((x, i) => x[1] === String(i + 1)), "TWS-06: rows are numbered 1, 2, 3… " + JSON.stringify(sids));
  await ev(() => openQuickOpen()); await settle(p);
  await p.fill("#w6u-qo-q", "#2"); await settle(p);
  ok(await p.locator("#w6u-qo-list .twa-qo").count() === 1, "TWS-06: Quick Open offers task #2");
  await p.press("#w6u-qo-q", "Enter"); await settle(p);
  ok(await ev(() => S.openId) === sids[1][0], "TWS-06: Enter opens it");
  await ev(() => closeDrawer());
  await ev(() => openQuickOpen()); await settle(p); await p.fill("#w6u-qo-q", "1-3"); await settle(p); await p.press("#w6u-qo-q", "Enter"); await settle(p);
  ok(await ev(ids => S.sel.size === 3 && ids.every(id => S.sel.has(id)), sids.slice(0, 3).map(x => x[0])), "TWS-06: 1-3 selects three tasks for bulk actions");
  await ev(() => { S.sel = new Set(); });
  const f13 = await ev(() => { const f = compileSearchQuery("#1,#3"); return Object.values(S.tasks).filter(t => f.test(t)).map(t => t.id); });
  ok(f13.length === 2 && f13.includes(sids[0][0]) && f13.includes(sids[2][0]), "TWS-06: filters accept #1,#3");
  await go("inbox"); await go("next");
  ok(await ev(() => TWAUI.sid.route === "next" && document.querySelector("#viewBody .row[data-id] .twa-sid").textContent === "1"), "TWS-06: numbers start again when the view opens");
  await ev(() => { S.settings.twaShortIds = null; saveSettings(); render(); });

  /* TWS-07 (gap 14): an expired task moves to the Trash (or Archive), undoably; until ends a series */
  const ex = await ev(() => { const t = createTask({ title: "Expiring TW", status: "next", expires: "2026-11-15" }); const r = createTask({ title: "Series TW", status: "next", due: "2026-11-10", expires: "2026-11-15T09:00", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" } } }); return [t.id, r.id]; });
  const swept = await ev(() => TWAUI.expireSweep());
  const ex1 = await ev(ids => ids.map(id => ({ del: !!S.tasks[id].deletedAt, ends: S.tasks[id].recurrence && S.tasks[id].recurrence.ends })), ex);
  ok(swept.length === 2 && ex1[0].del && ex1[1].del && ex1[1].ends.type === "on", "TWS-07: expired tasks go to the Trash; the series ends at its expiry");
  await ev(() => S.lastUndo && S.lastUndo()); await settle(p);
  ok(await ev(ids => ids.every(id => !S.tasks[id].deletedAt), ex), "TWS-07: Undo brings them back");
  await ev(() => { S.settings.twaExpire = "archive"; S.lastUndo = null; }); await ev(() => TWAUI.expireSweep());
  ok(await ev(id => S.tasks[id].status === "archived" && !S.tasks[id].deletedAt, ex[0]), "TWS-07: with the Archive setting the expired task is archived instead");
  const exf = await ev(() => { const f = compileSearchQuery("until.any:"); return Object.values(S.tasks).filter(t => f.test(t)).length; });
  ok(exf === 0, "TWS-07: until.any: filter (archived ones are hidden like done tasks)");

  /* TWS-08 (gap 13): N occurrences ahead create real tasks, bounded */
  const s8 = await ev(() => createTask({ title: "Standup TW", status: "next", due: "2026-11-16", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" } } }).id);
  await ev(id => { openDrawer(id); }, s8); await settle(p);
  await p.fill(`#drawer input[data-act-change="twa-ahead"]`, "3"); await p.locator(`#drawer input[data-act-change="twa-ahead"]`).dispatchEvent("change"); await settle(p);
  const open8 = () => ev(() => Object.values(S.tasks).filter(t => t.title === "Standup TW" && !t.deletedAt && isOpen(t)).map(t => t.due).sort());
  let o8 = await open8();
  ok(o8.join() === "2026-11-16,2026-11-17,2026-11-18,2026-11-19", "TWS-08: 3 occurrences ahead are real open tasks " + o8.join());
  await ev(() => closeDrawer());
  await ev(() => { const t = Object.values(S.tasks).find(t => t.title === "Standup TW" && t.due === "2026-11-18"); completeTask(t.id); }); await settle(p);
  o8 = await open8();
  ok(o8.length === 4 && o8.includes("2026-11-20") && !o8.includes("2026-11-18"), "TWS-08: completing one early keeps three ahead " + o8.join());
  ok(await ev(() => TWAUI.fillAhead()) === 0, "TWS-08: a second pass adds nothing");

  /* TWS-09 (gap 8): comment lines under titles; word search finds comment text */
  await ev(() => { S.settings.twaComments = true; saveSettings(); });
  await go("blocked");
  const ann = await ev(() => { const r = [...document.querySelectorAll("#viewBody .row[data-id]")].find(r => S.tasks[r.dataset.id].title === "Paint the fence"); return r && (r.querySelector(".twa-ann") || {}).textContent; });
  ok(/Check the colour with Sam/.test(ann || ""), "TWS-09: the comment shows under the title");
  const fa = await ev(() => { const f = compileSearchQuery("colour"); return Object.values(S.tasks).filter(t => f.test(t)).map(t => t.title); });
  ok(fa.includes("Paint the fence"), "TWS-09: a word search finds comment text");
  await ev(() => { S.settings.twaComments = null; saveSettings(); });

  /* TWS-10 (gap 4): Taskwarrior date words in the quick-add box and in the date field */
  await go("inbox");
  const b10 = await ev(() => Object.keys(S.tasks));
  await p.fill("#qa", "Pay invoice due eom+2d"); await settle(p);
  if (await ev(() => { const s = document.getElementById("qaTokens"); return !!s && !s.hidden; })) await p.press("#qa", "Escape");
  await p.press("#qa", "Enter"); await settle(p);
  const t10 = await ev(b => Object.values(S.tasks).find(x => !b.includes(x.id)), b10);
  ok(t10 && t10.title === "Pay invoice" && t10.due === "2026-12-02", "TWS-10: quick add reads due eom+2d " + JSON.stringify(t10 && [t10.title, t10.due]));

  ok(errs.length === 0, "no page errors: " + errs.slice(0, 3).join(" | "));
  await b.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
