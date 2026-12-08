/* Taskwarrior round-3 fixes (docs/benchmarks/FULL-TASKWARRIOR.md "Round-3 fixes"): the browser parts. Ids TW3S-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/taskwarrior-r3.smoke.js   (ONLY=TW3S-01 runs one). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.cons = [];
    p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) p.cons.push(m.text()); });
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const modal = ev => ev(() => !!document.querySelector('#modalWrap form[data-form="tw2-bulk"]'));

(async () => {
  browser = await chromium.launch();

  /* ---------------- bug 1 / bug 12: limit:N acts on the rows it shows ---------------- */
  await T("TW3S-01", async ({ p, ev, wait, ok, go }) => {
    await ev(() => { for (let i = 1; i <= 6; i++) createTask({ title: "Lim " + i, status: "next", tags: ["lim"] }); S.settings.filters = (S.settings.filters || []).concat([{ id: "flim", name: "Limited", query: "#lim limit:2" }, { id: "fzero", name: "Zero", query: "#lim limit:0" }]); saveSettings(); });
    await go("filter-flim");
    const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => r.dataset.id));
    ok((await rows()).length === 2 && await ev(() => /hidden by limit: 4/.test((document.querySelector(".tw2-more") || {}).textContent || "")), "two rows and Show more (4 hidden)");
    const first = (await rows())[0];
    await ev(id => { S.sel.add(id); render(); }, first); await wait(200);
    await p.keyboard.press("Control+a"); await wait(250);
    ok(await ev(() => S.sel.size) === 2, "Ctrl+A selects the 2 rows the limit shows, not 6");
    await p.click('#bulkbar [data-act="bulk-done"]'); await wait(300);
    ok(await ev(() => Object.values(Store.all("tasks")).filter(t => /^Lim /.test(t.title) && t.status === "done").length) === 2, "bulk Done completes the 2 shown tasks only");
    await ev(() => { S.sel.clear(); render(); }); await wait(200);
    // j / k stay on the rows the limit shows
    await p.mouse.click(5, 400); await ev(() => { S.kb = -1; });
    for (let i = 0; i < 5; i++) { await p.keyboard.press("j"); await wait(60); }
    const kb = await ev(() => { const r = document.querySelector("#viewBody .row.kb[data-id]"); return r ? { id: r.dataset.id, n: [...document.querySelectorAll("#viewBody .row[data-id]")].indexOf(r), rows: document.querySelectorAll("#viewBody .row[data-id]").length } : null; });
    ok(!kb || (kb.n < kb.rows && kb.rows === 2), "j never walks onto a hidden row: " + JSON.stringify(kb));
    await p.click(".tw2-more"); await wait(300);
    ok((await rows()).length === 4, "Show more adds the next rows to the list");
    await go("filter-fzero");
    const z = { more: await ev(() => !!document.querySelector(".tw2-more")), banner: await ev(() => [...document.querySelectorAll("#viewBody .banner")].map(b => b.textContent).join(" | ")), cons: p.cons.slice(0, 2) };
    ok(z.cons.length === 0 && !z.more && /limit:0 would hide every row/.test(z.banner), "limit:0 throws nothing and the saved filter says why it shows nothing: " + JSON.stringify(z));
    const bad = await ev(() => ["limit:0", "limit:abc", "#lim limit:-1"].map(q => (compileSearchQuery(q).errors || []).join(";")));
    ok(bad.every(e => /limit:/.test(e)), "limit:0, limit:abc and limit:-1 report a clear error: " + bad.join(" | "));
  });

  /* ---------------- bug 2: every multi-task change goes through the one gate ---------------- */
  await T("TW3S-02", async ({ p, ev, wait, ok, go }) => {
    const ids = await ev(() => { S.settings.twBulkConfirm = 3; saveSettings(); return [1, 2, 3, 4, 5].map(i => createTask({ title: "Bulk " + i, status: "next" }).id); });
    await go("next");
    const sel = async () => { await ev(ids => { closeModal(); S.sel.clear(); ids.forEach(id => S.sel.add(id)); render(); renderBulkBar(); }, ids); await wait(200); };
    const count = f => ev(([ids, f]) => ids.filter(id => new Function("t", "return " + f)(Store.get("tasks", id) || {})).length, [ids, f]);
    // right-click menu → Priority: asks; Cancel changes nothing; Change all changes all five
    await sel(); await p.click(`#viewBody .row[data-id="${ids[0]}"]`, { button: "right" }); await wait(250);
    await p.click('#ctxMenu [data-cm="panel"][data-v="prio"]'); await wait(150); await p.click('#ctxMenu [data-cm="prio"][data-v="3"]'); await wait(250);
    ok(await modal(ev) && await count("t.priority === 3") === 0, "the right-click menu asks before changing 5 tasks");
    await p.click('#modalWrap [data-act="close-modal"]'); await wait(200);
    ok(await count("t.priority === 3") === 0, "Cancel changes nothing");
    await sel(); await p.click(`#viewBody .row[data-id="${ids[0]}"]`, { button: "right" }); await wait(250);
    await p.click('#ctxMenu [data-cm="panel"][data-v="prio"]'); await wait(150); await p.click('#ctxMenu [data-cm="prio"][data-v="3"]'); await wait(250);
    await p.click('#modalWrap form[data-form="tw2-bulk"] button.primary'); await wait(250);
    ok(await count("t.priority === 3") === 5 && !await ev(() => { const m = document.getElementById("ctxMenu"); return m && !m.hidden; }), "Change all applies it to all five and closes the menu");
    // the bulk-bar Archive button (Plane) and the trash button ask too
    await sel(); ok(await ev(() => !!document.querySelector('#bulkbar [data-act="plv-b-archive"]')), "the bulk bar has Archive");
    await p.click('#bulkbar [data-act="plv-b-archive"]'); await wait(250);
    ok(await modal(ev) && await count("t.status === 'archived'") === 0, "Archive asks before archiving 5 tasks");
    await sel(); await p.click('#bulkbar [data-act="bulk-trash"]'); await wait(250);
    ok(await modal(ev) && await count("!!t.deletedAt") === 0, "the trash button asks before trashing 5 tasks");
    await p.click('#modalWrap form[data-form="tw2-bulk"] button.primary'); await wait(250);
    ok(await count("!!t.deletedAt") === 5, "confirming trashes them");
    // under the limit nothing asks
    await ev(ids => { ids.forEach(restoreTask); S.sel.clear(); ids.slice(0, 2).forEach(id => S.sel.add(id)); render(); renderBulkBar(); }, ids); await wait(250);
    await p.click(`#viewBody .row[data-id="${ids[0]}"]`, { button: "right" }); await wait(250);
    await p.click('#ctxMenu [data-cm="panel"][data-v="prio"]'); await wait(150); await p.click('#ctxMenu [data-cm="prio"][data-v="2"]'); await wait(250);
    ok(!await modal(ev) && await count("t.priority === 2") === 2, "two tasks change without asking");
  });

  /* ---------------- bug 7: a timer on a trashed task keeps its time ---------------- */
  await T("TW3S-03", async ({ p, ev, wait, ok }) => {
    const r = await ev(() => { S.settings.sp = Object.assign({}, S.settings.sp, { idleOn: false, breakOn: false }); saveSettings(); const a = createTask({ title: "Main", status: "next" }), c = createTask({ title: "Timed then trashed", status: "next" }); spStart(a.id, { silent: true }); const x = TW2.startTimer(c.id, { silent: true }); trashTask(c.id, { silent: true }); return { c: c.id, x: x.id }; });
    await p.clock.runFor(20 * 60000);
    const s = await ev(r => { TW2.stopTimer(r.x, { silent: true }); const log = TW2.timeLog().map(x => ({ note: x.note, taskId: x.taskId || null, min: Math.round((x.e - x.s) / 60000) })); restoreTask(r.c); const c = S.tasks[r.c]; return { log, after: TW2.timeLog().length, iv: (c.intervals || []).length, sec: Object.values(c.tsd || {}).reduce((a, b) => a + b, 0) }; }, r);
    ok(s.log.length === 1 && s.log[0].taskId === r.c && s.log[0].note === "Timed then trashed" && s.log[0].min === 20, "the log entry names the trashed task: " + JSON.stringify(s.log));
    await p.clock.runFor(50); s.after = await ev(() => TW2.timeLog().length);
    ok(s.iv === 1 && Math.round(s.sec / 60) === 20 && s.after === 0, "restoring the task gives it back its 20 minutes (interval and time) and empties the entry: " + JSON.stringify(s));
  });

  /* ---------------- bug 9: +ORPHAN after a global property is deleted ---------------- */
  await T("TW3S-04", async ({ p, ev, wait, ok, go }) => {
    const r = await ev(async () => {
      const sl = ms => new Promise(res => setTimeout(res, ms));
      const size = TWP.define({ name: "size", type: "select", options: [{ id: "o1", name: "small" }, { id: "o3", name: "large" }] });
      const pj = createProject({ name: "Shop" }); TWP.ensure(); await sl(30);
      const A = createTask({ title: "A in Shop", status: "next", projectId: pj.id, cf: { [size.id]: "o3" } }), B = createTask({ title: "B loose", status: "next", cf: { [size.id]: "o1" } });
      const marked = (S.projects[pj.id].fields || []).some(f => f.id === size.id && f.twpGlobal);
      const rec = Store.get("pages", size.id); rec.deletedAt = Date.now(); Store.put("pages", rec);
      const orph = [A, B].filter(t => compileSearchQuery("+ORPHAN").test(S.tasks[t.id])).map(t => t.title[0]).join("");
      await sl(60);
      const copyGone = !(S.projects[pj.id].fields || []).some(f => f.id === size.id);
      const kept = S.tasks[A.id].cf[size.id] === "o3" && S.tasks[B.id].cf[size.id] === "o1";
      return { marked, orph, copyGone, kept, size: size.id, pj: pj.id };
    });
    ok(r.marked, "project copies of a global property are marked");
    ok(r.orph === "AB", "+ORPHAN matches the loose task and the task in a project alike: " + r.orph);
    ok(r.copyGone && r.kept, "the project copy is taken out; the values stay on the tasks");
    await go("twudas"); await wait(800);
    ok(await ev(id => [...document.querySelectorAll("#viewBody td.mono")].some(td => td.textContent.trim() === id), r.size), "the Properties report lists the orphaned values");
    const back = await ev(async r => { const rec = Store.get("pages", r.size); delete rec.deletedAt; rec.updatedAt = Date.now(); Store.put("pages", rec); TWP.ensure(); await new Promise(res => setTimeout(res, 60)); return { copy: (S.projects[r.pj].fields || []).some(f => f.id === r.size), orph: Object.values(S.tasks).filter(t => compileSearchQuery("+ORPHAN").test(t)).length }; }, r);
    ok(back.copy && back.orph === 0, "restoring the property brings the copy and the values back: " + JSON.stringify(back));
  });

  /* ---------------- bug 11: occurrences ahead survive the carrier going away or moving back ---------------- */
  await T("TW3S-05", async ({ ev, ok }) => {
    const r = await ev(async () => {
      const sl = ms => new Promise(res => setTimeout(res, ms));
      const mk = title => { const s = createTask({ title, status: "next", due: "2026-11-16", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, ahead: 3 } }); S.tasks[s.id].recurrence.series = s.id; saveTask(S.tasks[s.id]); TWAUI.fillAhead(); return s.id; };
      const open = title => Object.values(Store.all("tasks")).filter(t => t.title === title && !t.deletedAt && t.status !== "done").map(t => t.due.slice(5) + (t.recurrence ? "*" : "")).sort();
      // (a) trash the carrier
      const sid = mk("Trash carrier"); await sl(30);
      const initial = open("Trash carrier");
      const mid = Object.values(S.tasks).find(t => t.title === "Trash carrier" && t.due === "2026-11-17"); trashTask(mid.id, { silent: true }); purgeTask(mid.id); TWAUI.fillAhead(); await sl(30);
      const car = Object.values(S.tasks).find(t => t.title === "Trash carrier" && t.recurrence && !t.deletedAt); const carDay = car.due.slice(5); trashTask(car.id, { silent: true }); TWAUI.fillAhead(); await sl(30);
      const afterTrash = open("Trash carrier");
      const trashedRule = !!(Store.get("tasks", car.id) || {}).recurrence;
      const first = Object.values(S.tasks).find(t => t.title === "Trash carrier" && t.due === "2026-11-16" && !t.deletedAt); completeTask(first.id); await sl(50); TWAUI.fillAhead(); await sl(30);
      const afterComplete = open("Trash carrier");
      const ids = Object.values(Store.all("tasks")).filter(t => t.title === "Trash carrier").map(t => t.id);
      // (b) move the carrier back a day
      mk("Move carrier"); await sl(30);
      const c2 = Object.values(S.tasks).find(t => t.title === "Move carrier" && t.recurrence); updateTask(c2.id, { due: "2026-11-18" }); await sl(30);
      const f2 = Object.values(S.tasks).find(t => t.title === "Move carrier" && t.due === "2026-11-16"); completeTask(f2.id); await sl(50); TWAUI.fillAhead(); await sl(30);
      return { sid, initial, afterTrash, trashedRule, afterComplete, ids, carDay, moved: open("Move carrier") };
    });
    ok(r.initial.join(",") === "11-16,11-17,11-18,11-19*", "start: three ahead and the carrier: " + r.initial);
    ok(r.afterTrash.some(x => x.endsWith("*")) && !r.trashedRule, "trashing the carrier hands the rule on (the series continues): " + r.afterTrash);
    ok(!r.afterTrash.concat(r.afterComplete).some(x => x.startsWith("11-17")), "the purged 17th is never made again (R11-02)");
    ok(!r.afterTrash.concat(r.afterComplete).some(x => x.startsWith(r.carDay)), "nor the trashed carrier's day (" + r.carDay + ")");
    ok(r.afterComplete.filter(x => !x.endsWith("*")).length === 3 && r.afterComplete.some(x => x.endsWith("*")), "completing one tops the series up again: " + r.afterComplete);
    ok(r.ids.every(id => id === r.sid || id.startsWith(r.sid + "o")), "occurrence ids stay deterministic");
    ok(r.moved.filter(x => !x.endsWith("*")).length === 3 && r.moved.length === 4, "a carrier moved back a day: the fill steps over its id and tops up to 4 open: " + r.moved);
  });

  /* ---------------- bugs 3, 4, 10 and the +tag gap, through the app ---------------- */
  await T("TW3S-06", async ({ ev, wait, ok }) => {
    const r = await ev(async () => {
      const sl = ms => new Promise(res => setTimeout(res, ms));
      const job = createProject({ name: "Job" });
      const A = createTask({ title: "A work high in Job", status: "next", tags: ["work"], priority: 3, projectId: job.id }), B = createTask({ title: "B work low", status: "next", tags: ["work"], priority: 1 }), U = createTask({ title: "Urgent thing", status: "next", priority: 4 }), X = createTask({ title: "XOR cipher notes", status: "next" });
      const ids = { A: A.id, B: B.id, U: U.id, X: X.id };
      const hit = q => { const f = compileSearchQuery(q); return Object.keys(ids).filter(k => f.test(S.tasks[ids[k]])).join("") + ((f.errors || []).length ? " ERR" : ""); };
      const out = { mode: S.settings.quickAddMode || "mindwtr" };
      ["+work priority:H", "+work project:Job", "+work", "+work -BLOCKED", "+job", "priority:H", "cipher xor", "xor cipher", "#work and", "+work or priority:urgent"].forEach(q => { out[q] = hit(q); });
      const c = TWC.define("Hot", "priority:H"); TWC.activate(c.id); await sl(40); out.ctxH = ["U", "A"].map(k => Object.keys(S.tasks).includes(ids[k])); out.ctxSelf = TWC.selfCheck(c); TWC.activate(null);
      S.settings.quickAddMode = "trellis"; saveSettings(); const w = TWC.define("Work", "+work"); TWC.activate(w.id); await sl(40); out.ctxTrellis = Object.keys(ids).filter(k => Object.keys(S.tasks).includes(ids[k])).join(""); TWC.activate(null);
      return out;
    });
    ok(r["+work priority:H"] === "A" && r["+work project:Job"] === "A" && r["+work"] === "AB" && r["+work -BLOCKED"] === "AB", "+tag works in the search box next to Taskwarrior terms: " + JSON.stringify(r));
    ok(r["+job"] === "A", "an existing +project search still finds the project");
    ok(r["priority:H"] === "AU" && r.ctxH.every(Boolean) && r.ctxSelf, "priority:H (and a priority:H context) includes Urgent");
    ok(r["cipher xor"] === "X" && r["xor cipher"] === "X", "a plain search with the word xor stays a text search");
    ok(/ERR/.test(r["#work and"]) && r["+work or priority:urgent"] === "ABU", "and / or are operators in filters; a dangling one is an error");
    ok(r.ctxTrellis === "AB", "a +work context in Trellis mode means the tag (it used to read #work as a project)");
  });

  /* ---------------- bug 8: virtual-tag names in quick add ---------------- */
  await T("TW3S-07", async ({ p, ev, wait, ok, go }) => {
    await go("inbox");
    for (const src of ["Paint fence +OVERDUE", "Paint shed #OVERDUE"]) {
      const qa = await p.$("#qa"); await qa.fill(src); await wait(250);
      const chip = await ev(() => [...document.querySelectorAll(".warnchip")].map(x => x.textContent).join(" "));
      await qa.press("Enter"); await wait(300);
      const r = await ev(t => ({ toast: (document.getElementById("toasts") || {}).textContent || "", task: (Object.values(S.tasks).find(x => x.title === t) || null), proj: Object.values(S.projects).some(x => /overdue/i.test(x.name)) }), src.replace(/ [#+]OVERDUE$/, ""));
      ok(/virtual tag/.test(chip) && /virtual tag/.test(r.toast) && r.task && !(r.task.tags || []).some(x => /overdue/i.test(x)) && !r.proj, `${src}: refused with the warning (preview chip and a toast on adding), no tag, no project (${JSON.stringify({ chip, toast: r.toast.slice(0, 80) })})`);
    }
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} test(s) failed:\n  ${fails.join("\n  ")}` : `\n# ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
