/* Features the industry-standard tools document that Trellis lacked (docs/benchmarks/GAPS-INDUSTRY.md, 2026-12), ids IG-xx,
   one per row built: IG-01 the velocity chart on the Cycles page (row T2). Each check failed before its change. Runs in any
   engine (TRELLIS_BROWSER, through docs-lib.js). Covers js/plane/plane-pages.js (velocity).
   Run: node test/industry-gaps.smoke.js */
"use strict";
const { harness } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("industry-gaps.smoke.js", { lazy: ["planeimport", "planepages"] }); // IG-02 reads the pull-request linker (PLI.refsIn), IG-03 the cycle planner (Plane._autoPlan)
const { T } = H;

H.run(async () => {
  /* IG-01: the Cycles page shows a Velocity card for a scope with two or more finished cycles: one bar per cycle, oldest
     first, in estimate points when any cycle completed some (else tasks), with the average of the last three; a scope with
     one finished cycle gets no card; a bar opens its cycle. */
  await T("IG-01", async ({ p, ev, ok }) => {
    await ev(() => {
      const day = n => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
      const mk = (id, name, from, to, pts, projectId) => { S.settings.cycles = (S.settings.cycles || []).concat([{ id, name, start: day(from), end: day(to), projectId: projectId || null }]); pts.forEach((e, i) => { const t = createTask({ title: name + " " + i, status: "next" }); t.cycleId = id; t.points = e; if (i < pts.length - 1 || name === "S3") completeTask(t.id); else saveTask(t); }); };
      const pj = createProject({ name: "Solo" });
      mk("c1", "S1", -40, -31, [3, 5, 8]); mk("c2", "S2", -30, -21, [2, 2, 1]); mk("c3", "S3", -20, -11, [5, 5]); mk("c4", "S4", -10, -1, [8, 3, 13, 1]); mk("c5", "Now", 0, 9, [1]);
      mk("p1", "Only", -10, -1, [1, 1], pj.id);
      saveSettings(); Plane.freezeSnapshots && Plane.freezeSnapshots();
    });
    await ev(() => go("cycles")); await p.waitForSelector(".pl-vel", { timeout: 10000 }).catch(() => {}); await settle(p);
    const v = await ev(() => [...document.querySelectorAll(".pl-vel")].map(c => ({ scope: c.dataset.plVel, bars: [...c.querySelectorAll(".pl-vel-b")].map(b => b.querySelector("small").textContent + "=" + b.querySelector("span").textContent), avg: c.querySelector(".pl-vel-avg").textContent, unit: c.querySelector(".pl-card-h .muted").textContent })));
    ok(v.length === 1 && v[0].scope === "", "one card: the scope with a single finished cycle gets none: " + JSON.stringify(v.map(x => x.scope)));
    ok(v[0] && v[0].bars.join() === "S1=8,S2=4,S3=10,S4=24", "one bar per finished cycle, oldest first, with the points it completed: " + (v[0] && v[0].bars.join()));
    ok(v[0] && /Points/.test(v[0].unit) && /last 3: 12\.7/.test(v[0].avg), "counted in points, with the average of the last three: " + (v[0] && v[0].avg));
    ok(await ev(() => { const x = Plane._velocity([{ id: "a", name: "A", end: "2026-01-02", snapshot: { done: 4, pointsDone: 0 } }, { id: "b", name: "B", end: "2026-01-01", snapshot: { done: 2, pointsDone: 0 } }]); return !x.points && x.rows.map(r => r.name + r.v).join() === "B2,A4" && x.avg === 3; }), "without points it counts completed tasks");
    await p.click('.pl-vel-b[data-route="cycle-c3"]'); await settle(p);
    ok(await ev(() => S.route === "cycle-c3"), "a bar opens its cycle");
  });

  /* IG-02: the task panel of an item with a key has a Copy branch name button beside the key: the key and the title in lower
     case joined by hyphens, accents dropped, at most 60 characters; the pull-request linker finds the item's key in it. */
  await T("IG-02", async ({ p, ev, ok }) => {
    const tid = await ev(() => { const pj = createProject({ name: "Web" }); pj.identifier = "WEB"; saveProject(pj); const t = createTask({ title: "Fix the “Login” page: Zoë's émigré bug!", status: "next", projectId: pj.id }); if (!t.num) { t.num = 12; saveTask(t); } window.__clip = ""; try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: s => { window.__clip = s; return Promise.resolve(); } } }); } catch (e) { /* the page's own clipboard */ } return t.id; });
    await ev(id => openDrawer(id), tid); await p.waitForSelector('#drawer [data-act="copy-branch"]', { timeout: 10000 }).catch(() => {}); await settle(p);
    ok(await ev(() => !!document.querySelector('#drawer [data-act="copy-ident"] + [data-act="copy-branch"]')), "the button sits beside the item's key");
    await p.click('#drawer [data-act="copy-branch"]'); await settle(p);
    const r = await ev(id => ({ clip: window.__clip, want: "web-" + S.tasks[id].num + "-fix-the-login-page-zoe-s-emigre-bug", refs: PLI.refsIn(window.__clip) }), tid);
    ok(r.clip === r.want, "key and title, lower case, hyphens, accents dropped: " + r.clip);
    ok(r.refs.length === 1 && /^WEB-\d+$/.test(r.refs[0]), "the pull-request linker reads the item's key from that branch name: " + r.refs.join());
    ok(await ev(() => { const b = taskBranchName("AB-7", "x".repeat(80) + " tail"); return b.length === 60 && !/-$/.test(b) && taskBranchName("AB-7", "") === "ab-7" && taskBranchName("AB-7", "日本語 タスク") === "ab-7-日本語-タスク"; }), "at most 60 characters; an empty title gives the key alone; other scripts are kept");
  });

  /* IG-03: "Create cycles on a schedule" on the Cycles page keeps upcoming workspace cycles ready: each the chosen length,
     starting on the chosen weekday, after the one before plus the free days; nothing overlaps an existing cycle, project
     cycles are left alone, and nothing is made while the switch is off. */
  await T("IG-03", async ({ p, ev, ok }) => {
    // the plan, as a pure function (2026-11-18 was a Wednesday)
    const plan = await ev(() => { const f = (list, cfg) => Plane._autoPlan(list, cfg, "2026-11-18").map(c => c.start + ".." + c.end); return {
      empty: f([], { weeks: 2, dow: 1, ahead: 2, gap: 0 }),
      after: f([{ id: "x", name: "Cycle 1", start: "2026-11-10", end: "2026-11-20" }, { id: "p", name: "P", start: "2026-12-01", end: "2026-12-30", projectId: "pj" }], { weeks: 1, dow: 1, ahead: 2, gap: 2 }),
      full: f([{ id: "a", name: "A", start: "2026-11-23", end: "2026-11-29" }, { id: "b", name: "B", start: "2026-11-30", end: "2026-12-06" }], { weeks: 1, dow: 1, ahead: 2, gap: 0 }),
      names: Plane._autoPlan([{ id: "x", name: "Cycle 2", start: "2026-11-01", end: "2026-11-05" }], { weeks: 1, dow: 3, ahead: 1, gap: 0 }, "2026-11-18").map(c => c.name + "@" + c.start).join() }; });
    ok(plan.empty.join() === "2026-11-23..2026-12-06,2026-12-07..2026-12-20", "no cycles yet: two-week cycles from the next Monday: " + plan.empty.join());
    ok(plan.after.join() === "2026-11-23..2026-11-29,2026-12-07..2026-12-13", "after the running cycle plus two free days, on a Monday; the project's cycle does not count: " + plan.after.join());
    ok(plan.full.length === 0, "nothing to add when enough upcoming cycles exist");
    ok(plan.names === "Cycle 3@2026-11-18,Cycle 4@2026-11-25", "names that are not taken; a cycle starting today is the current one, so one upcoming cycle follows it: " + plan.names);
    await ev(() => go("cycles")); await p.waitForSelector(".pl-auto input", { timeout: 10000 }).catch(() => {}); await settle(p);
    ok(await ev(() => (S.settings.cycles || []).length === 0 && !document.querySelector(".pl-auto-row")), "off at first: no cycles are made and the options are hidden");
    await p.check(".pl-auto input"); await settle(p);
    await p.selectOption('.pl-auto-row [data-k="ahead"]', "3"); await settle(p);
    const made = await ev(() => (S.settings.cycles || []).map(c => ({ n: c.name, d: (new Date(c.end + "T12:00") - new Date(c.start + "T12:00")) / 864e5 + 1, dow: new Date(c.start + "T12:00").getDay(), auto: c.auto, pj: c.projectId })));
    ok(made.length >= 3 && made.every(c => c.d === 14 && c.dow === 1 && c.auto && !c.pj), "switching it on makes the upcoming cycles: two weeks each, from a Monday: " + JSON.stringify(made));
    ok(await ev(() => { const c = S.settings.cycles.slice().sort((a, b) => a.start.localeCompare(b.start)); return c.every((x, i) => !i || x.start > c[i - 1].end) && document.querySelectorAll(".pl-card").length === c.length; }), "they do not overlap and show on the page");
    const n = made.length; await ev(() => SWEEP_HOOKS.forEach(f => f())); await settle(p);
    ok(await ev(n => S.settings.cycles.length === n, n), "another sweep adds nothing");
  });
});
