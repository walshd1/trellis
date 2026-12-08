/* Taskwarrior gap wave B: urgency, global properties, multi-level undo, synchronous hooks, contexts, history and burndown,
   custom report options, colour rules. Ids TWB-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/taskwarrior-b.smoke.js   (ONLY=TWB-01 runs one). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 }).then(() => p.evaluate(() => Lazy.load("plugins"))); // + the "plugins" Lazy group (start-up scripts before d-plugins)
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" });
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
const rowIds = ev => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => r.dataset.id));

(async () => {
  browser = await chromium.launch();

  /* ---------------- item 3: urgency ---------------- */
  await T("TWB-01", async ({ p, ev, wait, ok, go }) => { // score, Urgent view, sort menu, filter
    const ids = await ev(() => ({
      plain: createTask({ title: "Plain", status: "next" }).id,
      due: createTask({ title: "Due now", status: "next", due: "2026-11-16T10:00" }).id,
      hot: createTask({ title: "Urgent and due", status: "next", due: "2026-11-10", priority: 4, tags: ["next"] }).id,
    }));
    const s = await ev(ids => ({ plain: TWU.of(S.tasks[ids.plain]), due: TWU.of(S.tasks[ids.due]), hot: TWU.of(S.tasks[ids.hot]) }), ids);
    ok(Math.abs(s.due - 8.8) < 0.05 && s.hot > s.due && s.due > s.plain, "scores follow the documented formula: " + JSON.stringify(s));
    await go("urgent");
    const order = await rowIds(ev);
    ok(order[0] === ids.hot && order.indexOf(ids.due) < order.indexOf(ids.plain), "the Urgent view lists the most urgent first");
    ok(await ev(() => !!document.querySelector("#viewBody .row .twu-b")), "rows in the Urgent view show the score");
    await go("next");
    await p.selectOption('#viewHead [data-act-change="ltb-sort"]', "urgency"); await wait(300);
    const nx = await rowIds(ev);
    ok(nx.indexOf(ids.hot) < nx.indexOf(ids.due) && nx.indexOf(ids.due) < nx.indexOf(ids.plain), "the list toolbar's Sort menu offers Urgency and sorts by it");
    const f = await ev(ids => { const q = compileSearchQuery("urgency > 8"); const q2 = compileSearchQuery("urgency < 1 && done = false"); return { hi: Object.keys(ids).filter(k => q.test(S.tasks[ids[k]])), lo: Object.keys(ids).filter(k => q2.test(S.tasks[ids[k]])), err: (q.errors || []).concat(q2.errors || []) }; }, ids);
    ok(JSON.stringify(f.hi) === '["due","hot"]' && JSON.stringify(f.lo) === '["plain"]' && !f.err.length, "filters urgency > N and urgency < N work: " + JSON.stringify(f));
  });
  await T("TWB-02", async ({ p, ev, wait, ok, go }) => { // coefficients in Settings, user weights, inheritance, table column
    const id = await ev(() => createTask({ title: "Weighted", status: "next", tags: ["home"] }).id);
    await go("settings/general"); await wait(200);
    const inp = p.locator('input[data-act-change="twu-coef"][data-k="tags"]');
    ok(await inp.inputValue() === "1", "the tags coefficient shows Taskwarrior's default");
    await inp.fill("3"); await inp.press("Tab"); await wait(200);
    ok(await ev(id => Math.abs(TWU.of(S.tasks[id]) - 2.4) < 0.01, id), "editing a coefficient changes the score (one tag: 3 × 0.8)");
    await p.selectOption('form[data-form="twu-uadd"] select[name="kind"]', "tag");
    await p.fill('form[data-form="twu-uadd"] input[name="name"]', "home"); await p.fill('form[data-form="twu-uadd"] input[name="coef"]', "5");
    await p.click('form[data-form="twu-uadd"] button'); await wait(250);
    ok(await ev(id => Math.abs(TWU.of(S.tasks[id]) - 7.4) < 0.01, id), "a per-tag weight adds to the score");
    await p.check('input[data-act-change="twu-flag"][data-k="inherit"]'); await wait(150);
    const inh = await ev(() => { const a = createTask({ title: "Blocker", status: "next" }); const b = createTask({ title: "Blocked hot", status: "next", priority: 5, due: "2026-11-01" }); const [x, y] = Engine.relate(S.tasks[a.id], S.tasks[b.id], "blocking"); Object.assign(S.tasks[a.id], x); saveTask(S.tasks[a.id]); Object.assign(S.tasks[b.id], y); saveTask(S.tasks[b.id]); return { a: TWU.of(S.tasks[a.id]), b: TWU.of(S.tasks[b.id]) }; });
    ok(inh.a >= inh.b && inh.b > 8, "with inheritance on, the blocking task takes the urgency of what it blocks: " + JSON.stringify(inh));
    ok(await ev(() => !!ProjectUI.TCOLS["tw:urgency"] && AFDB.EXTRA_COLS.includes("tw:urgency") && PLV.ORDER_BY.some(o => o[0] === "urgency")), "table views get an Urgency column and the Display menu's Order by offers Urgency");
  });

  /* ---------------- item 6: multi-level undo and redo ---------------- */
  await T("TWB-10", async ({ p, ev, wait, ok }) => { // Ctrl+Z steps back several actions, Shift+Ctrl+Z redoes
    const ids = await ev(() => { const mk = t => createTask({ title: t, status: "next" }).id; return { a: mk("Undo A"), b: mk("Undo B"), c: mk("Undo C"), d: mk("Undo D") }; });
    await wait(50);
    await ev(ids => { completeTask(ids.a); }, ids); await wait(30);
    await ev(ids => { completeTask(ids.b); }, ids); await wait(30);
    await ev(ids => { trashTask(ids.c); }, ids); await wait(30);
    await ev(ids => { updateTask(ids.d, { title: "Undo D renamed", due: "2026-11-20" }); }, ids); await wait(30);
    await p.click("#viewHead h1"); // focus outside any editor
    const st = () => ev(ids => ({ a: S.tasks[ids.a].status, b: S.tasks[ids.b].status, c: !!S.tasks[ids.c].deletedAt, d: S.tasks[ids.d].title, due: S.tasks[ids.d].due }), ids);
    await p.keyboard.press("Control+z"); await wait(80);
    let s = await st(); ok(s.d === "Undo D" && s.due === null && s.c, "the first Ctrl+Z reverts the last edit only: " + JSON.stringify(s));
    await p.keyboard.press("Control+z"); await wait(80);
    s = await st(); ok(!s.c && s.b === "done", "the second restores the trashed task");
    await p.keyboard.press("Control+z"); await wait(80); await p.keyboard.press("Control+z"); await wait(80);
    s = await st(); ok(s.a === "next" && s.b === "next", "four steps back reopen both completed tasks: " + JSON.stringify(s));
    await p.keyboard.press("Control+Shift+z"); await wait(80);
    s = await st(); ok(s.a === "done" && s.b === "next", "Shift+Ctrl+Z redoes the oldest undone action first (A completed again)");
    ok(await ev(() => TWJ.redoable().length === 3 && TWJ.entries().length >= 2), "three actions remain redoable");
    await ev(ids => updateTask(ids.d, { priority: 3 }), ids); await wait(30);
    ok(await ev(() => TWJ.redoable().length === 0), "a new action clears the redo list");
  });
  await T("TWB-11", async ({ p, ev, wait, ok }) => { // toast Undo tied to its entry; bulk = one action; remote edits are never reverted silently
    const ids = await ev(() => ({ a: createTask({ title: "Toast A", status: "next" }).id, b: createTask({ title: "Toast B", status: "next" }).id }));
    await wait(30); await ev(ids => completeTask(ids.a), ids); await wait(30); await ev(ids => completeTask(ids.b), ids); await wait(30);
    await p.click("#toasts .toast:last-child button"); await wait(80);
    ok(await ev(ids => S.tasks[ids.b].status === "next" && S.tasks[ids.a].status === "done", ids), "the toast's Undo reopens B");
    await p.click("#viewHead h1"); await p.keyboard.press("Control+z"); await wait(80);
    const st2 = await ev(ids => ({ a: S.tasks[ids.a].status, b: S.tasks[ids.b].status, e: TWJ.entries().map(e => e.label), ae: document.activeElement && document.activeElement.tagName }), ids);
    ok(st2.a === "next" && st2.b === "next", "Ctrl+Z then steps back to A instead of undoing B twice: " + JSON.stringify(st2));
    const bulk = await ev(() => { const xs = [1, 2, 3].map(i => createTask({ title: "Bulk " + i, status: "next" }).id); return xs; });
    await wait(30);
    await ev(xs => Store.batch(() => xs.forEach(id => updateTask(id, { priority: 4 }))), bulk); await wait(30);
    const n0 = await ev(() => TWJ.entries().length);
    await ev(() => TWJ.undo()); await wait(50);
    ok(await ev(xs => xs.every(id => !S.tasks[id].priority), bulk), "a bulk change is one action: one undo resets all three");
    const r = await ev(() => { const t = createTask({ title: "Shared", status: "next" }); return t.id; });
    await wait(30); await ev(id => updateTask(id, { title: "Shared local", due: "2026-11-30" }), r); await wait(30);
    await ev(id => { const t = JSON.parse(JSON.stringify(S.tasks[id])); t.title = "Changed on phone"; Store.applyRemote([{ coll: "tasks", rec: t }]); }, r); await wait(30);
    await ev(() => TWJ.undo()); await wait(80);
    const sh = await ev(id => ({ title: S.tasks[id].title, due: S.tasks[id].due, toast: [...document.querySelectorAll("#toasts .toast")].map(x => x.textContent).join(" | ") }), r);
    ok(sh.title === "Changed on phone" && sh.due === null && /changed elsewhere/.test(sh.toast), "undo keeps a field changed on another device, reverts the rest and says so: " + JSON.stringify(sh));
    ok(n0 >= 3, "entries are journaled");
    const two = await ev(() => { const a = createTask({ title: "Row A", status: "next" }), b = createTask({ title: "Row B", status: "next" }); completeTask(a.id); completeTask(b.id); S.lastUndo(); S.lastUndo = null; S.lastUndo(); return [S.tasks[a.id].status, S.tasks[b.id].status]; });
    ok(JSON.stringify(two) === '["next","next"]', "two completions in a row are two undo steps (each toast ends its action)");
    const bulkDone = await ev(async () => { const xs = [1, 2, 3].map(i => createTask({ title: "Sel " + i, status: "next" }).id); await Promise.resolve(); S.sel.clear(); xs.forEach(id => S.sel.add(id)); ACT["bulk-done"](); await Promise.resolve(); const done = xs.every(id => S.tasks[id].status === "done"); TWJ.undo({ quiet: true }); return { done, after: xs.map(id => S.tasks[id].status) }; });
    ok(bulkDone.done && bulkDone.after.every(s => s === "next"), "bulk Done is one undo step: " + JSON.stringify(bulkDone));
    const swept = await ev(async () => { // the lifecycle sweep (on load, hourly) is housekeeping: its writes are not undo steps
      const t = createTask({ title: "Swept", status: "next" }); await Promise.resolve(); const n = TWJ.entries().length;
      SWEEP_HOOKS.push(function hk() { SWEEP_HOOKS.splice(SWEEP_HOOKS.indexOf(hk), 1); updateTask(t.id, { priority: 3 }); });
      sweep(); await Promise.resolve();
      return { pri: S.tasks[t.id].priority, added: TWJ.entries().length - n };
    });
    ok(swept.pri === 3 && swept.added === 0, "writes made by the lifecycle sweep are not journalled: " + JSON.stringify(swept));
  });
  await T("TWB-12", async ({ p, ev, wait, ok }) => { // the Undo history: details and "Undo to here"; the journal survives a reload
    const ids = await ev(() => [1, 2, 3, 4].map(i => createTask({ title: "Hist " + i, status: "next" }).id));
    await wait(30);
    for (let i = 0; i < 4; i++) { await ev(([ids, i]) => updateTask(ids[i], { priority: 2 }), [ids, i]); await wait(20); }
    await p.reload(); await ready(p); await wait(200);
    const nj = await ev(() => [TWJ.entries().length, (localStorage.getItem("trellis-twb-undo-v2:default") || "").length]);
    ok(nj[0] >= 5, "the journal is kept on this device across a reload: " + JSON.stringify(nj));
    await ev(() => go("settings/data")); await wait(250);
    await p.click('[data-act="twj-open"]'); await wait(200);
    ok(await p.locator(".twj-e").count() >= 5, "the Undo history lists the actions");
    await p.click(".twj-e:nth-child(1) summary"); await wait(80);
    ok(/priority/.test(await p.locator(".twj-e:nth-child(1) .twj-ops").textContent()), "an entry shows its field changes");
    await p.click('.twj-e:nth-child(3) [data-act="twj-to"]'); await wait(200);
    const pr = await ev(ids => ids.map(id => S.tasks[id].priority || 0), ids);
    ok(JSON.stringify(pr) === "[2,0,0,0]", "Undo to here reverts that action and every later one: " + JSON.stringify(pr));
  });

  /* ---------------- item 5: global properties (UDAs) ---------------- */
  await T("TWB-20", async ({ p, ev, wait, ok, go }) => { // define in Settings; every project has it; default on add; indicator; filters; sort
    const ids = await ev(() => { const a = createProject({ name: "Alpha" }); const b = createProject({ name: "Beta" }); return { a: a.id, b: b.id }; });
    await go("settings/general"); await wait(200);
    await p.fill('form[data-form="twp-new"] input[name="name"]', "size");
    await p.selectOption('form[data-form="twp-new"] select[name="type"]', "select");
    await p.fill('form[data-form="twp-new"] input[name="values"]', "small, medium, large");
    await p.click('form[data-form="twp-new"] button'); await wait(300);
    const g = await ev(() => TWP.globals().map(f => ({ id: f.id, name: f.name, type: f.type, opts: (f.options || []).map(o => o.name) })));
    ok(g.length === 1 && g[0].name === "size" && g[0].type === "select" && g[0].opts.join() === "small,medium,large", "a global list-of-values property is defined: " + JSON.stringify(g));
    ok(await ev(ids => [ids.a, ids.b].every(id => (S.projects[id].fields || []).some(f => f.name === "size")), ids), "every project carries it (same id), so project views and filters see it");
    await p.fill(`[data-act-change="twp-def"][data-v="${g[0].id}"]`, "medium"); await p.press(`[data-act-change="twp-def"][data-v="${g[0].id}"]`, "Tab"); await wait(200);
    await p.fill(`[data-act-change="twp-ind"][data-v="${g[0].id}"]`, "S"); await p.press(`[data-act-change="twp-ind"][data-v="${g[0].id}"]`, "Tab"); await wait(200);
    const est = await ev(() => TWP.define({ name: "estimate", type: "duration" }).id);
    const t = await ev(([ids, gid]) => {
      const opt = n => TWP.globals().find(f => f.id === gid).options.find(o => o.name === n).id;
      const a = createTask({ title: "Inbox thing", status: "next" }); const b = createTask({ title: "Big job", status: "next", projectId: ids.a });
      const c = createTask({ title: "Small job", status: "next", projectId: ids.b, cf: { [gid]: opt("small") } });
      return { a: a.id, b: b.id, c: c.id, def: S.tasks[a.id].cf && S.tasks[a.id].cf[gid], large: opt("large") };
    }, [ids, g[0].id]);
    ok(typeof t.def === "string" && t.def.length > 0, "a new task gets the default value (no project needed)");
    const cv = await ev(([id, gid]) => [S.tasks[id].cf[gid], TWP.textOf(S.tasks[id], TWP.globals().find(f => f.id === gid))], [t.c, g[0].id]);
    ok(cv[1] === "small", "a value set on add wins over the default: " + JSON.stringify(cv));
    await ev(([b, gid, large]) => updateTask(b, { cf: Object.assign({}, S.tasks[b].cf, { [gid]: large }) }), [t.b, g[0].id, t.large]);
    // the inbox task has no project: its panel edits the global properties
    await ev(id => openDrawer(id), t.a); await wait(250);
    await p.fill(`#drawer #twp-${est}`, "1h30m"); await p.press(`#drawer #twp-${est}`, "Tab"); await wait(200);
    ok(await ev(([id, est]) => S.tasks[id].cf[est] === 90, [t.a, est]), "a task without a project edits global properties in its panel (duration typed as 1h30m)");
    await ev(([b, est]) => { updateTask(b, { cf: Object.assign({}, S.tasks[b].cf, { [est]: 240 }) }); closeDrawer(); }, [t.b, est]);
    const f = await ev(t => { const r = q => { const c = compileSearchQuery(q); return { hit: ["a", "b", "c"].filter(k => c.test(S.tasks[t[k]])).join(""), err: (c.errors || []).join(";") }; };
      return { eq: r("size:large"), small: r("size:small"), cmp: r("size > small"), none: r("estimate:"), dur: r("estimate >= 2h"), mix: r("size:medium || size:large"), vik: r("estimate < 3h && done = false") }; }, t);
    ok(f.eq.hit === "b" && f.small.hit === "c" && f.cmp.hit === "ab" && f.none.hit === "c" && f.dur.hit === "b" && f.mix.hit === "ab" && f.vik.hit === "a" && !Object.values(f).some(x => x.err), "filters name:value, name:, comparisons (list order for values, durations) and mixes: " + JSON.stringify(f));
    await go("next"); await wait(200);
    ok(await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"] .twp-ind`); return !!r && r.textContent === "S"; }, t.b), "rows show the property's mark");
    await p.selectOption('#viewHead [data-act-change="ltb-sort"]', "twp:" + g[0].id); await wait(250);
    const order = (await rowIds(ev)).filter(id => [t.a, t.b, t.c].includes(id));
    ok(JSON.stringify(order) === JSON.stringify([t.c, t.a, t.b]), "the Sort menu sorts by the property in its value order (small, medium, large)");
    ok(await ev(([pid, gid]) => { const v = (S.projects[pid].views || [])[0]; return !!AFDB.colDef("cf:" + gid, { kind: "project", o: S.projects[pid] }); }, [ids.a, g[0].id]), "the property is a column of project table views");
  });

  /* ---------------- item 9: contexts defined by a filter ---------------- */
  await T("TWB-30", async ({ p, ev, wait, ok, go }) => { // define, switch from the page, every list narrowed, write defaults, indicator, clear
    const ids = await ev(() => { const job = createProject({ name: "Job" }); const w = createTask({ title: "Work thing", status: "next", tags: ["work"] }).id; const h = createTask({ title: "Home thing", status: "next", tags: ["home"] }).id; const d = createTask({ title: "Work done", status: "next", tags: ["work"] }).id; completeTask(d); return { job: job.id, w, h, d }; });
    await go("twcontexts");
    await p.fill('form[data-form="twc-new"] input[name="name"]', "Work"); await p.fill('form[data-form="twc-new"] input[name="filter"]', "+work project:Job"); await p.click('form[data-form="twc-new"] button'); await wait(200);
    await ev(() => { const c = TWC.list()[0]; c.filter = "+work"; S.settings.twContexts = [c]; saveSettings(); }); // read filter: the tag only (the write default below still names the project)
    await ev(() => go("twcontexts")); await wait(200);
    await p.click('[data-act="twc-use"]'); await wait(300);
    ok(await ev(() => TWC.active() && TWC.active().name === "Work"), "the context is active");
    await go("next");
    let rows = await rowIds(ev);
    ok(rows.includes(ids.w) && !rows.includes(ids.h), "Next shows only tasks the context matches");
    ok(await ev(() => /Context: Work/.test(document.querySelector("#viewBody .twc-bar").textContent) && [...document.querySelectorAll("#side .nav")].some(b => /Context: Work/.test(b.textContent))), "the list bar and the sidebar entry show the active context");
    await go("history"); await wait(150);
    ok((await rowIds(ev)).includes(ids.d), "completed tasks of the context still show in History");
    await ev(() => { S.settings.twContexts = [Object.assign({}, TWC.list()[0], { filter: "+work project:Job" })]; saveSettings(); });
    await go("inbox");
    await p.fill("#qa", "Write the report"); await p.press("#qa", "Enter"); await wait(300);
    const nt = await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Write the report"); return t && { tags: t.tags, projectId: t.projectId }; });
    ok(nt && nt.tags.includes("work") && nt.projectId === ids.job, "a new task gets the context's tag and project: " + JSON.stringify(nt));
    await ev(() => { S.settings.twContexts = [Object.assign({}, TWC.list()[0], { filter: "+work" })]; saveSettings(); });
    await go("search"); await ev(() => { S.search = "thing"; render(); }); await wait(200);
    rows = await rowIds(ev); ok(rows.includes(ids.w) && !rows.includes(ids.h), "search is narrowed too");
    await ev(() => { S.search = ""; go("next"); }); await wait(200);
    await p.click('#viewBody .twc-bar [data-act="twc-use"]'); await wait(250);
    rows = await rowIds(ev); ok(!(await ev(() => TWC.active())) && rows.includes(ids.h), "Use no context shows everything again");
    const ws = await ev(ids => { const c = TWC.list()[0]; TWC.activate(c.id); const w = OrgWs.add("Side"); OrgWs.switchTo(w.id); const inSide = Object.keys(S.tasks).includes(ids.w); OrgWs.switchTo(OrgWs.list()[0].id); const back = Object.keys(S.tasks).includes(ids.w) && !Object.keys(S.tasks).includes(ids.h); TWC.activate(null); return { inSide, back, member: S.tasks[ids.w].workspaceId || null }; }, ids);
    ok(!ws.inSide && ws.back && !ws.member, "a workspace keeps its explicit membership and the context narrows inside it: " + JSON.stringify(ws));
  });

  /* ---------------- item 7: synchronous hooks ---------------- */
  await T("TWB-40", async ({ p, ev, wait, ok }) => { // in-page beforeAdd / beforeModify: change, reject, budget, strikes, launch / exit
    const r = await ev(() => {
      const out = {};
      const offA = TWH.on("beforeAdd", t => (t.title.startsWith("spam") ? { reject: "no spam" } : { tags: (t.tags || []).concat("checked") }), "guard");
      const a = createTask({ title: "Real task", status: "next" }); out.added = S.tasks[a.id] && S.tasks[a.id].tags;
      const b = createTask({ title: "spam offer", status: "next" }); out.spamStored = !!Store.get("tasks", b.id);
      offA();
      const offM = TWH.on("beforeModify", (old, t) => (t.priority > 3 && old.priority < 3 ? false : undefined), "no-jumps");
      updateTask(a.id, { priority: 5 }); out.prioAfterReject = S.tasks[a.id].priority;
      updateTask(a.id, { priority: 2 }); out.prioAllowed = S.tasks[a.id].priority;
      offM();
      return out;
    });
    ok(JSON.stringify(r.added) === '["checked"]', "beforeAdd can change a new task before it is stored");
    ok(r.spamStored === false, "beforeAdd can reject a new task: it is never stored");
    ok(r.prioAfterReject === 0 && r.prioAllowed === 2, "beforeModify sees the old copy and can refuse a change (the record keeps its old value): " + JSON.stringify(r));
    ok(await ev(() => /refused this change/.test(document.querySelector("#toasts").textContent)), "a refusal is shown");
    const slow = await ev(() => {
      let calls = 0; const busy = ms => { const t = performance.now(); while (performance.now() - t < ms) { /* spin */ } };
      TWH.on("beforeAdd", t => { calls++; busy(70); return { title: "SLOW WON" }; }, "sluggish");
      TWH.on("beforeAdd", () => { throw new Error("broken"); }, "thrower");
      const ids = [1, 2, 3, 4].map(i => createTask({ title: "Budget " + i, status: "next" }).id);
      return { titles: ids.map(id => S.tasks[id].title), calls, log: TWH.log().map(l => l.name + ":" + l.kind) };
    });
    ok(slow.titles.every((x, i) => x === "Budget " + (i + 1)), "a hook over the 50 ms budget is skipped (its change ignored) and a throwing one too");
    ok(slow.log.includes("sluggish:slow") && slow.log.includes("thrower:error") && slow.log.includes("sluggish:disabled") && slow.calls === 3, "they are logged and switched off after three strikes: " + JSON.stringify(slow));
    await ev(() => go("settings/integrations")); await wait(250);
    ok(await ev(() => /sluggish/.test(document.querySelector('[data-sec="twh-hooks"]').textContent)), "Settings → Integrations → Hooks lists the log");
    const le = await ev(() => { const seen = []; TWH.on("launch", () => seen.push("launch")); TWH.on("exit", () => seen.push("exit")); TWH.fire("launch"); window.dispatchEvent(new Event("pagehide")); return seen; });
    ok(JSON.stringify(le) === '["launch","exit"]', "launch and exit hooks run");
  });
  await T("TWB-41", async ({ p, ev, wait, ok }) => { // a sandboxed plug-in's beforeAdd / beforeModify answers within the budget
    await ev(() => { localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [{ id: "plhook", name: "Gatekeeper", on: true, code: 'trellis.hooks.beforeAdd(function (t) { return /^x/i.test(t.title) ? { reject: "no x" } : { tags: (t.tags || []).concat("plg") }; }); trellis.hooks.beforeModify(function (old, t) { return t.priority === 5 ? false : undefined; }); trellis.hooks.onLaunch(function () { trellis.toast("hooked in"); });' }] })); OrgPlugins.sync(); });
    await p.waitForFunction(() => TWH.plgHooks.get("plhook") && TWH.plgHooks.get("plhook").size === 3, null, { timeout: 5000 });
    const ids = await ev(() => ({ a: createTask({ title: "Plug-in checked", status: "next" }).id, b: createTask({ title: "x-rated", status: "next" }).id }));
    await wait(400);
    const s = await ev(ids => ({ tags: S.tasks[ids.a].tags, bGone: !!S.tasks[ids.b].deletedAt, log: TWH.log().map(l => l.name + ":" + l.kind) }), ids);
    ok(JSON.stringify(s.tags) === '["plg"]', "the plug-in's change lands right after the write: " + JSON.stringify(s));
    ok(s.bGone, "the plug-in's rejection takes the new task back out (to the Trash)");
    await ev(id => updateTask(id, { priority: 5 }), ids.a); await wait(400);
    ok(await ev(id => S.tasks[id].priority === 0, ids.a), "a refused change is written back");
    ok(await ev(() => /hooked in/.test(document.querySelector("#toasts").textContent)), "the plug-in's launch hook ran");
  });

  /* ---------------- item 12: colour rules ---------------- */
  const colourTest = dark => async ({ p, ev, wait, ok, go }) => {
    const ids = await ev(() => ({ over: createTask({ title: "Late invoice", status: "next", due: "2026-11-10", tags: ["money"] }).id, kw: createTask({ title: "Invoice draft", status: "next" }).id, plain: createTask({ title: "Plain row", status: "next" }).id }));
    await go("settings/appearance"); await wait(200);
    await p.check('input[data-act-change="twk-on"][data-v="st-overdue"]'); await wait(150);
    await p.selectOption('form[data-form="twk-add"] select[name="kind"]', "keyword"); await p.fill('form[data-form="twk-add"] input[name="value"]', "invoice");
    await p.click('form[data-form="twk-add"] button'); await wait(200);
    await ev(() => { const rs = TWK.rules(); const kw = rs.find(r => r.kind === "keyword"); kw.bg = "#ffee58"; kw.fg = "#ffff00"; S.settings.colorRules = { merge: false, rules: rs }; saveSettings(); }); // a yellow-on-yellow rule must still read
    await go("next"); await wait(200);
    const st = () => ev(ids => { const get = id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); const title = r.querySelector(".row-title"); return { on: r.classList.contains("twk-on"), fg: getComputedStyle(title).color, bg: getComputedStyle(r).backgroundColor }; }; return { over: get(ids.over), kw: get(ids.kw), plain: get(ids.plain) }; }, ids);
    let s = await st();
    ok(!s.plain.on && s.kw.on && s.over.on, "matching rows are coloured, others are not");
    const order = await ev(() => TWK.rules().map(r => r.kind + ":" + r.value).slice(0, 2));
    ok(order[0] === "keyword:invoice", "a new rule goes first (highest precedence)");
    const lum = c => { const m = c.match(/\d+(\.\d+)?/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((q, r) => r - q); return (x + 0.05) / (y + 0.05); };
    ok(ratio(s.kw.fg, s.kw.bg) >= 4.5, `text stays readable on the rule's background in the ${dark ? "dark" : "light"} theme: ${s.kw.fg} on ${s.kw.bg} = ${ratio(s.kw.fg, s.kw.bg).toFixed(2)}`);
    ok(s.over.bg === s.kw.bg, "first match wins: the overdue invoice takes the keyword rule (earlier), not overdue's red text: " + JSON.stringify(s.over));
    await go("settings/appearance"); await wait(150);
    await p.click('[data-act="twk-move"][data-v="st-overdue"][data-d="-1"]'); await wait(150);
    await p.check('input[data-act-change="twk-merge"]'); await wait(150);
    await go("next"); await wait(200); s = await st();
    ok(/^rgb\((19\d|2\d\d), (2\d|3\d|4\d), (2\d|3\d|4\d)\)/.test(s.over.fg) || s.over.fg !== s.kw.fg, "after moving overdue up, its red text wins for the overdue row: " + s.over.fg);
    ok(s.over.bg === s.kw.bg, "and with merge on it still takes the keyword rule's background");
  };
  await T("TWB-50", colourTest(false));
  await T("TWB-51", colourTest(true), { dark: true });

  /* ---------------- item 11: custom report options (the Report view) ---------------- */
  await T("TWB-60", async ({ p, ev, wait, ok }) => {
    const f = await ev(() => {
      const home = createProject({ name: "Home" }); const garden = createProject({ name: "Garden", parentId: home.id });
      const mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o)).id;
      const ids = { a: mk("Prune the apple tree before spring arrives", { projectId: garden.id, priority: 3, due: "2026-11-19" }), b: mk("Buy seeds", { projectId: garden.id, priority: 3, due: "2026-11-17" }), c: mk("Fix the gate", { projectId: home.id, priority: 4 }), d: mk("Rake leaves", { projectId: garden.id, priority: 2, due: "2026-11-30" }) };
      S.tasks[ids.b].comments = [{ id: newId(), text: "check the shop", at: Date.now() }]; saveTask(S.tasks[ids.b]);
      const fl = { id: newId(), name: "Garden work", query: "project:Home", views: [{ id: "rv1", title: "Report", kind: "report" }], viewId: "rv1" };
      S.settings.filters = (S.settings.filters || []).concat([fl]); saveSettings(); go("filter-" + fl.id); return { fid: fl.id, ids };
    });
    await p.waitForSelector(".twr-table", { timeout: 5000 });
    ok(await ev(() => ProjectUI.KINDS.some(k => k[0] === "report")), "Report is a view kind of every project and saved filter");
    await p.click('[data-act="twr"][data-op="opts"]'); await wait(200);
    // sort: priority descending, then due ascending
    await p.selectOption('[data-act-change="twr"][data-op="sortkey"][data-i="0"]', "priority"); await wait(200);
    await p.selectOption('[data-act-change="twr"][data-op="sortdir"][data-i="0"]', "desc"); await wait(200);
    await p.selectOption('[data-act-change="twr"][data-op="addsort"]', "due"); await wait(200);
    const order = await ev(() => [...document.querySelectorAll(".twr-table tbody tr")].map(r => r.dataset.id));
    ok(JSON.stringify(order) === JSON.stringify([f.ids.c, f.ids.b, f.ids.a, f.ids.d]), "a multi-key sort with a direction per key (priority desc, then due asc)");
    // labels and formats
    await p.fill('[data-act-change="twr"][data-op="label"][data-i="0"]', "What"); await p.press('[data-act-change="twr"][data-op="label"][data-i="0"]', "Tab"); await wait(200);
    await p.selectOption('[data-act-change="twr"][data-op="fmt"][data-i="0"]', "truncated"); await wait(150);
    await p.selectOption('[data-act-change="twr"][data-op="fmt"][data-i="1"]', "parent"); await wait(150);
    await p.selectOption('[data-act-change="twr"][data-op="fmt"][data-i="2"]', "iso"); await wait(150);
    const cells = await ev(id => { const r = document.querySelector(`.twr-table tr[data-id="${id}"]`); return { th: document.querySelector(".twr-table th").textContent, cells: [...r.querySelectorAll("td")].slice(0, 3).map(td => td.textContent) }; }, f.ids.a);
    ok(cells.th === "What" && cells.cells[0] === "Prune the apple tree before s…" && cells.cells[1] === "Home" && cells.cells[2] === "2026-11-19", "column label, truncated description, top project and ISO date: " + JSON.stringify(cells));
    await p.selectOption('[data-act-change="twr"][data-op="fmt"][data-i="0"]', "count"); await p.selectOption('[data-act-change="twr"][data-op="fmt"][data-i="2"]', "countdown"); await wait(200);
    const c2 = await ev(id => [...document.querySelector(`.twr-table tr[data-id="${id}"]`).querySelectorAll("td")].slice(0, 3).map(td => td.textContent), f.ids.b);
    ok(c2[0] === "Buy seeds [1]" && c2[2] === "14h", "description with its comment count and a due countdown: " + JSON.stringify(c2));
    // limit
    await p.fill('[data-act-change="twr"][data-op="limit"]', "2"); await p.press('[data-act-change="twr"][data-op="limit"]', "Tab"); await wait(250);
    ok(await ev(() => document.querySelectorAll(".twr-table tbody tr").length === 2), "a row limit shows two rows");
    await p.click('[data-act="twr"][data-op="more"]'); await wait(200);
    ok(await ev(() => document.querySelectorAll(".twr-table tbody tr").length === 4), "Show more shows the rest");
    ok(await ev(fid => { const v = S.settings.filters.find(x => x.id === fid).views[0].report; return v.sort.length === 2 && v.cols[0].label === "What" && v.limit === 2; }, f.fid), "the options are saved with the view");
  });

  /* ---------------- item 10: history and burndown for any filter ---------------- */
  await T("TWB-61", async ({ p, ev, wait, ok }) => {
    const ids = await ev(() => {
      const DAY = 864e5, now = Date.now(); const mk = (title, o) => { const t = createTask(Object.assign({ title, status: "next", tags: ["hist"] }, o)); return t; };
      const a = mk("Old done"); a.createdAt = now - 20 * DAY; a.status = "done"; a.completedAt = now - 9 * DAY; saveTask(a);
      const b = mk("Deleted"); b.createdAt = now - 15 * DAY; b.deletedAt = now - 8 * DAY; saveTask(b);
      const c = mk("Open"); c.createdAt = now - 2 * DAY; saveTask(c);
      const d = mk("Other", { tags: [] }); d.createdAt = now - 2 * DAY; saveTask(d);
      return { a: a.id, b: b.id, c: c.id };
    });
    await ev(() => go("twhistory")); await p.waitForSelector(".twr-hbar", { timeout: 5000 });
    await p.selectOption('[data-act-change="twr"][data-op="scope"]', "q"); await wait(200);
    await p.fill('[data-act-change="twr"][data-op="q"]', "#hist"); await p.press('[data-act-change="twr"][data-op="q"]', "Tab"); await wait(250);
    ok(/Tasks: 3/.test(await p.textContent(".twr-hbar")), "any filter picks the tasks (#hist: 3 tasks, deleted and done ones too)");
    const rows = await ev(() => [...document.querySelectorAll(".twr-hist tbody tr")].map(r => [...r.children].map(td => td.textContent)));
    const tot = await ev(() => [...document.querySelectorAll(".twr-hist tfoot th")].map(x => x.textContent));
    ok(JSON.stringify(tot.slice(1)) === '["3","1","1","1"]', "totals: 3 added, 1 completed, 1 deleted, net 1: " + JSON.stringify(tot));
    ok(rows.length >= 3 && rows.every(r => r.length === 5), "a row per week with added / completed / deleted / net");
    await p.click('[data-act="twr"][data-op="period"][data-v="month"]'); await wait(200);
    ok(await ev(() => document.querySelectorAll(".twr-hist tbody tr").length <= 2), "per month folds the weeks");
    await p.click('[data-act="twr"][data-op="period"][data-v="day"]'); await wait(200);
    ok(await ev(() => document.querySelectorAll(".twr-hist tbody tr").length >= 20 && document.querySelectorAll("svg.twr-chart").length === 2), "per day, with a history chart and a burndown chart");
    const burnLast = await ev(() => { const rs = [...document.querySelectorAll("svg.twr-chart")][1].querySelectorAll("rect title"); return [...rs].slice(-3).map(t => t.textContent); });
    ok(burnLast.some(x => /Pending 1$/.test(x)) && burnLast.some(x => /Completed 1$/.test(x)), "the burndown ends with 1 done and 1 pending: " + JSON.stringify(burnLast));
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} test(s) failed:\n  ${fails.join("\n  ")}` : `\n# ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
