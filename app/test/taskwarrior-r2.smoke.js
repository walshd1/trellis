/* Taskwarrior round-2 follow-up (docs/benchmarks/FULL-TASKWARRIOR.md "Round-2 fixes"): the browser parts. Ids TW2S-xx.
   Run: node app/test/taskwarrior-r2.smoke.js   (ONLY=TW2S-01 runs one). */
"use strict";
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" });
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
// four tasks as in the audit's filter probes: a (TWHome, H, due soon, #weekend, blocked by b), b (Garden under TWHome,
// L, #errand), c (no project, Urgent, overdue), d (deferred, a comment)
const seed = ev => ev(() => {
  const home = createProject({ name: "TWHome" }); const garden = createProject({ name: "Garden", parentId: home.id });
  const mk = o => createTask(Object.assign({ status: "next" }, o));
  const a = mk({ title: "foo bar baz", projectId: home.id, priority: 3, due: "2026-11-18", tags: ["weekend"] });
  const b = mk({ title: "dog food", projectId: garden.id, priority: 1, tags: ["errand"] });
  const c = mk({ title: "Pay rent", due: "2026-11-10", priority: 4 });
  const d = mk({ title: "Read book", start: "2026-11-20" });
  relateTasks(a.id, b.id, "blocked");
  return { a: a.id, b: b.id, c: c.id, d: d.id };
});
const runQ = (ev, ids, qs) => ev(([ids, qs]) => { const o = {}; Object.entries(qs).forEach(([k, q]) => { const f = compileSearchQuery(q); o[k] = { hit: Object.keys(ids).filter(x => f.test(S.tasks[ids[x]])).join(""), err: (f.errors || []).join(";") }; }); return o; }, [ids, qs]);

(async () => {
  browser = await chromium.launch();

  /* ---------------- bug 2 / bug 3: one priority table; a context's new tasks match the context ---------------- */
  await T("TW2S-01", async ({ p, ev, ok }) => {
    await ev(() => Lazy.load("importers")); // TWA.toPlan: js/taskwarrior/tw-format.js loads with the importers since the start-up split
    const r = await ev(() => {
      const recs = [{ uuid: "11111111-0000-4000-8000-000000000001", description: "Hot import", priority: "H", status: "pending", entry: "20261101T000000Z" }, { uuid: "11111111-0000-4000-8000-000000000002", description: "Low import", priority: "L", status: "pending", entry: "20261101T000000Z" }];
      const plan = TWA.toPlan(recs, {}); const hot = plan.tasks.find(t => t.title === "Hot import"), low = plan.tasks.find(t => t.title === "Low import");
      const tH = createTask({ title: "H", status: "next", priority: hot.priority }), tL = createTask({ title: "L", status: "next", priority: low.priority });
      const term = t => (TWU.terms(t).find(x => x.key === "priority") || {}).value || 0;
      return { hot: hot.priority, low: low.priority, uH: term(tH), uL: term(tL), ctxH: TwbLib.impliedDefaults("priority:H").priority, filterH: compileSearchQuery("priority:H").test(S.tasks[tH.id]) };
    });
    ok(r.hot === 3 && r.ctxH === 3 && r.filterH, "H is Trellis High in the importer, the context defaults and the filter: " + JSON.stringify(r));
    ok(Math.abs(r.uH - 6) < 0.01 && Math.abs(r.uL - 1.8) < 0.01, "an imported H scores Taskwarrior's 6.0 urgency and L 1.8 (was 3.9 and 0): " + JSON.stringify({ uH: r.uH, uL: r.uL }));
    // every implied write default round-trips through the context's own read filter (bug 3)
    const rt = await ev(() => {
      const job = createProject({ name: "Job" }); const size = TWP.define({ name: "size", type: "select", options: [{ id: "s1", name: "small" }, { id: "s2", name: "large" }] });
      const filters = ["priority:H", "priority:M", "priority:L", "+work", "project:Job", "+work priority:H", "@phone", "project:Job +work priority:L", "size:large"];
      return filters.map(f => { const c = TWC.define("C " + f, f); const okSelf = TWC.selfCheck(c); TWC.activate(c.id); const t = quickAdd("Made in context " + filters.indexOf(f)); const shown = !!t && Object.keys(S.tasks).includes(t.id); TWC.activate(null); return { f, okSelf, shown, priority: t && Store.get("tasks", t.id) && Store.get("tasks", t.id).priority }; });
    });
    await settle(p);
    ok(rt.every(x => x.okSelf && x.shown), "a task quick-added in each context is created and still shown (C2-implied-priority): " + JSON.stringify(rt));
    const warn = await ev(() => { const c = TWC.define("Odd", "priority:H OR +x"); return TWC.selfCheck(c); });
    ok(warn === false, "a filter its defaults cannot satisfy (alternatives) is reported: new tasks would be hidden");
  });

  /* ---------------- bug 4, filter edges: NOT +VIRTUAL, field-dialect negation, xor, == ---------------- */
  await T("TW2S-02", async ({ ev, ok }) => {
    const ids = await seed(ev);
    const r = await runQ(ev, ids, { notOver: "NOT +OVERDUE", notBlocked: "NOT +BLOCKED", minusBlocked: "-BLOCKED", notTag: "NOT +weekend", notVk: "priority >= 3 && NOT project = TWHome", bangVk: "!(project = TWHome)", notGroupVk: "NOT (project = Garden || priority = 4)",
      xor: "#weekend xor #errand", xorVt: "#weekend xor +OVERDUE", xorVk: "priority >= 3 xor project = TWHome", eq: "project = TWHome", eqeq: "project == TWHome", eqCase: "title = pay rent", eqeqCase: "title == pay rent", neqeq: "title !== Pay rent" });
    const want = { notOver: "abd", notBlocked: "bcd", minusBlocked: "bcd", notTag: "bcd", notVk: "c", bangVk: "cd", notGroupVk: "ad", xor: "ab", xorVt: "ac", xorVk: "bc", eq: "ab", eqeq: "a", eqCase: "c", eqeqCase: "", neqeq: "abd" };
    const bad = Object.keys(want).filter(k => r[k].hit !== want[k] || r[k].err);
    ok(!bad.length, "NOT +VIRTUAL negates, ! and NOT work with field conditions, xor, = approximate vs == exact: " + (bad.length ? JSON.stringify(bad.map(k => [k, want[k], r[k]])) : Object.keys(want).map(k => k + "=" + r[k].hit).join(" ")));
  });

  /* ---------------- bug 5: Taskwarrior modifiers on global and project properties ---------------- */
  await T("TW2S-03", async ({ ev, ok }) => {
    const ids = await ev(() => {
      const size = TWP.define({ name: "size", type: "select", options: [{ id: "o1", name: "small" }, { id: "o2", name: "medium" }, { id: "o3", name: "large" }] }); const est = TWP.define({ name: "estimate", type: "duration" });
      const pj = createProject({ name: "Shop" }); pj.fields = (pj.fields || []).concat([{ id: "fcolor", name: "colour", type: "text" }]); saveProject(pj);
      const A = createTask({ title: "A", status: "next", projectId: pj.id, cf: { [size.id]: "o3", [est.id]: 90, fcolor: "Dark blue" } });
      const B = createTask({ title: "B", status: "next", cf: { [size.id]: "o1", [est.id]: 30 } });
      const C = createTask({ title: "C", status: "next" });
      return { A: A.id, B: B.id, C: C.id };
    });
    const r = await runQ(ev, ids, { is: "size.is:large", not: "size.not:large", over: "estimate.over:1h", under: "estimate.under:1h", by: "estimate.by:30m", any: "size.any:", none: "size.none:", isEmpty: "size.is:", notEmpty: "size.not:", after: "size.after:small", before: "size.before:large",
      has: "colour.has:blue", sw: "colour.startswith:dark", word: "colour.word:blue", noword: "colour.noword:blue", plain: "size:large", cmp: "estimate > 1h", mix: "size.is:large && done = false" });
    const want = { is: "A", not: "BC", over: "A", under: "B", by: "B", any: "AB", none: "C", isEmpty: "C", notEmpty: "AB", after: "A", before: "B", has: "A", sw: "A", word: "A", noword: "BC", plain: "A", cmp: "A", mix: "A" };
    const bad = Object.keys(want).filter(k => r[k].hit !== want[k] || r[k].err);
    ok(!bad.length, "name.mod:value on properties has the built-in attributes' meaning (M2-uda-modifiers): " + (bad.length ? JSON.stringify(bad.map(k => [k, want[k], r[k]])) : Object.keys(want).map(k => k + "=" + r[k].hit).join(" ")));
    await ev(ids => { const f = TWP.define({ name: "due-ish", type: "text" }); S.tasks[ids.B].cf[f.id] = "soon"; saveTask(S.tasks[ids.B]); }, ids);
    const hy = await runQ(ev, ids, { hyphen: "due-ish:soon", other: "size:large" });
    ok(hy.hyphen.hit === "B" && hy.other.hit === "A" && !hy.hyphen.err && !hy.other.err, "a property with a hyphen in its name can be filtered on, and does not break other filters: " + JSON.stringify(hy));
    const e = await runQ(ev, ids, { badMod: "size.sortof:x", unknown: "nosuch.is:x" });
    ok(e.badMod.err && e.unknown.err && !e.badMod.hit && !e.unknown.hit, "an unknown modifier or attribute is an error, not a text search: " + JSON.stringify(e));
  });

  /* ---------------- bug 7: colour rules follow the theme right after the switch ---------------- */
  const lum = c => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  await T("TW2S-04", async ({ p, ev, ok, go, wait }) => {
    const id = await ev(() => { const t = createTask({ title: "Tinted row", status: "next", priority: 4 }); S.settings.colorRules = { merge: false, rules: [{ id: "r1", kind: "filter", value: "priority >= 4", fg: "", bg: "#2a78d6", on: true }].concat(TWK.rules().filter(r => r.kind === "state")) }; saveSettings(); return t.id; });
    await go("next"); await settle(p);
    const read = () => ev(id => { const row = document.querySelector(`#viewBody .row[data-id="${id}"]`); const t = row && (row.querySelector(".title,.t-title,.row-title") || row); return row ? { bg: getComputedStyle(row).backgroundColor, fg: getComputedStyle(t).color } : null; }, id);
    const light = await read();
    await ev(() => ACT["set-theme"]({ value: "dark", dataset: {} })); // no render after the switch
    const dark = await read();
    ok(light && dark && ratio(light.bg, light.fg) >= 4.5 && ratio(dark.bg, dark.fg) >= 4.5, "the tint is recomputed at once on an app theme switch (K2-theme-switch-stale): light " + ratio(light.bg, light.fg).toFixed(2) + ", dark " + ratio(dark.bg, dark.fg).toFixed(2));
    await ev(() => ACT["set-theme"]({ value: "system", dataset: {} }));
    await p.emulateMedia({ colorScheme: "dark" }); await wait(150); // the media-query listener runs after the change
    const sys = await read();
    ok(ratio(sys.bg, sys.fg) >= 4.5 && sys.bg !== light.bg, "and when the system colour scheme changes in system mode: " + ratio(sys.bg, sys.fg).toFixed(2));
  });

  /* ---------------- bug 10 / row 68: virtual-tag names are not tags ---------------- */
  await T("TW2S-05", async ({ p, ev, ok }) => {
    const r = await ev(() => { const x = QuickAdd.parse("Paint fence +OVERDUE +garden", { mode: "trellis", now: new Date(), projects: [], settings: S.settings }); return { tags: x.tags, warnings: x.warnings, title: x.title }; });
    ok(!r.tags.includes("overdue") && r.tags.includes("garden") && r.warnings.some(w => /virtual tag/.test(w)), "quick add leaves +OVERDUE out and says why (QA2-virtual-tag-add): " + JSON.stringify(r));
    const lower = await ev(() => QuickAdd.parse("Paint fence +overdue", { mode: "trellis", now: new Date(), projects: [], settings: S.settings }).tags);
    ok(lower.includes("overdue"), "lower-case words stay ordinary tags (Taskwarrior's virtual tags are upper case)");
    const id = await ev(() => createTask({ title: "Tag me", status: "next" }).id);
    await ev(id => openDrawer(id), id); await settle(p);
    await p.fill("#d-newtag", "BLOCKED"); await p.press("#d-newtag", "Enter"); await settle(p);
    const st = await ev(id => ({ tags: S.tasks[id].tags, toast: document.getElementById("toasts").textContent }), id);
    ok(!st.tags.includes("blocked") && /virtual tag/.test(st.toast), "the tag editor refuses it with a message: " + JSON.stringify(st));
  });

  /* ---------------- rows 9, 134, 200, 201: several timers, a timer without a task, intervals ---------------- */
  await T("TW2S-06", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { S.settings.sp = Object.assign({}, S.settings.sp, { idleOn: false, breakOn: false }); saveSettings(); return { a: createTask({ title: "Write", status: "next" }).id, b: createTask({ title: "Call", status: "next" }).id }; });
    await ev(ids => spStart(ids.a, { silent: true }), ids);
    await ev(id => openDrawer(id), ids.b); await settle(p);
    await p.click('#drawer [data-act="tw2-along"]'); await settle(p);
    const act = await ev(ids => ({ timers: TW2.timers().length, active: Object.values(ids).map(id => compileSearchQuery("+ACTIVE").test(S.tasks[id])), urg: TWU.facts(S.tasks[ids.b]).active }), ids);
    ok(act.timers === 1 && act.active.every(Boolean) && act.urg, "a second task tracks alongside: both are +ACTIVE and count as active for urgency: " + JSON.stringify(act));
    await ev(() => closeDrawer()); await p.clock.runFor(30 * 60000); // half an hour
    await go("twactive"); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .tw2-t tbody tr").length >= 2), "the Active timers page lists both running timers");
    await p.fill('form[data-form="tw2-free"] input[name="note"]', "Reading the mail"); await p.fill('form[data-form="tw2-free"] input[name="tags"]', "admin");
    await p.click('form[data-form="tw2-free"] button'); await settle(p);
    ok(await ev(() => TW2.timers().some(x => !x.taskId && x.note === "Reading the mail" && x.tags[0] === "admin")), "a timer without a task starts with a note and tags");
    await p.clock.runFor(15 * 60000);
    const st = await ev(ids => { TW2.timers().forEach(x => TW2.stopTimer(x.id, { silent: true })); spStop({ silent: true }); return null; }, ids);
    await settle(p);
    const r = await ev(ids => ({ ivA: (S.tasks[ids.a].intervals || []).length, ivB: (S.tasks[ids.b].intervals || []).map(x => Math.round((x.e - x.s) / 60000)), secB: Object.values(S.tasks[ids.b].tsd || {}).reduce((a, b) => a + b, 0), log: TW2.timeLog().map(x => [x.note, Math.round((x.e - x.s) / 60000)]) }), ids);
    ok(r.ivA === 1 && r.ivB.length === 1 && r.ivB[0] >= 44 && r.secB >= 44 * 60 && r.log.length === 1 && r.log[0][1] === 15, "stopping leaves start/end intervals per task, the time on the task's day, and the task-less interval in the time log: " + JSON.stringify(r));
    await ev(id => openDrawer(id), ids.b); await settle(p);
    ok(await ev(() => document.querySelectorAll("#drawer .tw2-ivl li").length === 1), "the drawer lists the task's intervals");
    await go("twactive"); await settle(p);
    ok(await ev(() => /Reading the mail/.test(document.getElementById("viewBody").textContent) && /Write/.test(document.getElementById("viewBody").textContent)), "today's intervals list tasks and task-less time");
    const sw = await ev(ids => { TW2.startTimer(ids.a, { silent: true }); spStart(ids.a, { silent: true }); return null; }, ids); await settle(p);
    ok(await ev(ids => TW2.timers().length === 0 && S.settings.tracking.taskId === ids.a, ids), "starting the main timer on a task with an extra timer takes it over (no double count)");
    void st; void sw;
  });

  /* ---------------- row 53: limit:N; rows 65, 67: +TEMPLATE / +INSTANCE / +ORPHAN ---------------- */
  await T("TW2S-07", async ({ p, ev, ok, go }) => {
    await ev(() => { for (let i = 1; i <= 6; i++) createTask({ title: "Lim " + i, status: "next", tags: ["lim"] }); S.settings.filters = (S.settings.filters || []).concat([{ id: "flim", name: "Limited", query: "#lim limit:2" }]); saveSettings(); });
    await go("filter-flim"); await settle(p);
    const vis = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].filter(r => r.style.display !== "none").length);
    ok(await vis() === 2 && await ev(() => !!document.querySelector(".tw2-more")), "a saved filter with limit:2 shows two rows and Show more");
    await p.click(".tw2-more"); await settle(p);
    ok(await vis() === 4, "Show more shows the next two");
    const lim = await ev(() => [Filter.limitOf("#lim limit:2"), compileSearchQuery("#lim limit:page").limit]);
    ok(lim[0].limit === 2 && lim[0].query === "#lim" && lim[1] === "page", "limit:N / limit:page leave the filter and set the cap");
    const vt = await ev(() => {
      const rep = createTask({ title: "Rep", status: "next", due: "2026-11-16", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" } } });
      const plain = createTask({ title: "Plain", status: "next" });
      const orph = createTask({ title: "Orphan", status: "next", cf: { gone123: "x" } });
      const q = s => Object.values(S.tasks).filter(compileSearchQuery(s).test).map(t => t.title).filter(x => ["Rep", "Plain", "Orphan"].includes(x)).sort().join(",");
      return { tpl: q("+TEMPLATE"), inst: q("+INSTANCE"), orph: q("+ORPHAN"), notOrph: q("-ORPHAN") };
    });
    ok(vt.tpl === "Rep" && vt.inst === "Rep" && vt.orph === "Orphan" && vt.notOrph === "Plain,Rep", "+TEMPLATE / +INSTANCE map onto repeating tasks, +ORPHAN finds values of deleted properties: " + JSON.stringify(vt));
  });

  /* ---------------- rows 144, 145: stats and udas reports ---------------- */
  await T("TW2S-08", async ({ p, ev, ok, go }) => {
    await ev(() => { createTask({ title: "S1", status: "next", tags: ["x"] }); const d = createTask({ title: "S2", status: "next" }); completeTask(d.id); TWP.define({ name: "size", type: "text" }); createTask({ title: "S3", status: "next", cf: { lost99: "v" } }); });
    await go("twstats"); await settle(p);
    const s = await ev(() => document.getElementById("viewBody").textContent);
    ok(/Average age of open tasks/.test(s) && /Average time to complete/.test(s) && /Data size/.test(s) && /By status/.test(s), "the Statistics page shows counts, averages and the data size");
    await go("twudas"); await settle(p);
    const u = await ev(() => document.getElementById("viewBody").textContent);
    ok(/size/.test(u) && /Global/.test(u) && /lost99/.test(u), "the Properties report lists properties and orphan values");
  });

  /* ---------------- row 151: a saved filter can ignore the context ---------------- */
  await T("TW2S-09", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const w = createTask({ title: "Work thing", status: "next", tags: ["work"] }); const h = createTask({ title: "Home thing", status: "next", tags: ["home"] });
      S.settings.filters = (S.settings.filters || []).concat([{ id: "fall", name: "All things", query: "thing" }]); saveSettings(); const c = TWC.define("Work", "+work"); TWC.activate(c.id); return { w: w.id, h: h.id }; });
    await go("filter-fall"); await settle(p);
    const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id] ? S.tasks[r.dataset.id].title : Store.get("tasks", r.dataset.id).title).sort().join(","));
    ok(await rows() === "Work thing", "the context narrows the saved filter");
    await p.click(".tw2-ctx"); await settle(p);
    ok(await rows() === "Home thing,Work thing" && await ev(() => document.querySelector(".tw2-ctx").getAttribute("aria-pressed") === "true"), "Ignore context shows every task in that filter");
    await go("next"); await settle(p);
    ok(await ev(ids => !Object.keys(S.tasks).includes(ids.h), ids), "other lists keep the context");
  });

  /* ---------------- row 106: bulk confirmation above a threshold ---------------- */
  await T("TW2S-10", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => [1, 2, 3, 4, 5].map(i => createTask({ title: "Bulk " + i, status: "next" }).id));
    await go("next"); await settle(p);
    await ev(ids => { S.settings.twBulkConfirm = 3; saveSettings(); ids.forEach(id => S.sel.add(id)); renderBulkBar(); }, ids); await settle(p);
    await p.selectOption('#bulkbar [data-act-change="bulk-status"]', "someday"); await settle(p);
    ok(await ev(ids => ids.every(id => S.tasks[id].status === "next") && !!document.querySelector('#modalWrap form[data-form="tw2-bulk"]'), ids), "changing 5 tasks with the limit at 3 asks first");
    await p.click('#modalWrap form[data-form="tw2-bulk"] button.primary'); await settle(p);
    ok(await ev(ids => ids.every(id => Store.get("tasks", id).status === "someday"), ids), "confirming applies the change");
    await ev(ids => { S.sel.clear(); ids.slice(0, 2).forEach(id => S.sel.add(id)); renderBulkBar(); }, ids); await settle(p);
    await p.selectOption('#bulkbar [data-act-change="bulk-status"]', "next"); await settle(p);
    ok(await ev(ids => ids.slice(0, 2).every(id => Store.get("tasks", id).status === "next") && !document.querySelector('#modalWrap form[data-form="tw2-bulk"]'), ids), "two tasks change without asking");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} test(s) failed:\n  ${fails.join("\n  ")}` : `\n# ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
