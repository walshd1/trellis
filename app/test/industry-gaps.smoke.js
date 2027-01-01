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

  /* IG-04: milestones. Project settings has a Milestones section (add, rename, date, delete, progress); a task of a project
     with milestones gets a Milestone field in its panel; the Gantt and the Timeline draw a diamond per dated milestone on
     the project's row, late when its date passed with work left; deleting a milestone frees its tasks. */
  await T("IG-04", async ({ p, ev, ok }) => {
    const I = await ev(() => { const pj = createProject({ name: "Launch" }); const a = createTask({ title: "Write copy", projectId: pj.id, status: "next" }); const b = createTask({ title: "Ship it", projectId: pj.id, status: "next" }); const o = createTask({ title: "Elsewhere", status: "next" }); return { pid: pj.id, a: a.id, b: b.id, o: o.id }; });
    await ev(id => openDrawer(id), I.a); await settle(p);
    ok(await ev(() => !document.querySelector("#drawer #plm-d")), "no Milestone field while the project has no milestones");
    await ev(() => closeDrawer()); await ev(pid => planeProjectSettings(pid), I.pid); await p.waitForSelector("#modalWrap .plm-ps form", { timeout: 10000 }).catch(() => {});
    const day = n => ev(n => addDays(today(), n), n); const soon = await day(5), past = await day(-3);
    for (const [name, date] of [["Beta", soon], ["Alpha", past]]) { await p.fill('#modalWrap .plm-add [name="name"]', name); await p.fill('#modalWrap .plm-add [name="date"]', date); await p.press('#modalWrap .plm-add [name="name"]', "Enter"); await p.waitForFunction(n => (document.querySelector("#modalWrap .plm-ps") || document).querySelectorAll(".plm-row").length >= n, name === "Beta" ? 1 : 2, { timeout: 5000 }).catch(() => {}); }
    const ms = await ev(pid => (S.projects[pid].milestones || []).map(m => m.name + "@" + m.date), I.pid);
    ok(ms.length === 2 && ms.includes("Beta@" + soon) && ms.includes("Alpha@" + past), "two milestones are saved on the project: " + ms.join());
    ok(await ev(() => [...document.querySelectorAll("#modalWrap .plm-row .plm-name")].map(i => i.value).join()) === "Alpha,Beta", "listed soonest first");
    await ev(() => closeModal()); await ev(id => openDrawer(id), I.a); await p.waitForSelector("#drawer #plm-d", { timeout: 10000 }).catch(() => {});
    const alpha = await ev(pid => S.projects[pid].milestones.find(m => m.name === "Alpha").id, I.pid);
    await p.selectOption("#drawer #plm-d", alpha); await settle(p);
    await ev(([b, id]) => { updateTask(b, { milestoneId: id }); completeTask(b); }, [I.b, alpha]);
    ok(await ev(([a, id]) => S.tasks[a].milestoneId === id && document.querySelector("#drawer #plm-d").value === id, [I.a, alpha]), "the task panel sets the task's milestone");
    await ev(id => openDrawer(id), I.o); await settle(p);
    ok(await ev(() => !document.querySelector("#drawer #plm-d")), "a task outside the project gets no Milestone field");
    await ev(() => closeDrawer());
    const pr = await ev(id => Plane.msProgress({ id, date: addDays(today(), -3) }), alpha);
    ok(pr.total === 2 && pr.done === 1 && pr.late === true, "progress counts the milestone's tasks; late when its date passed with work left: " + JSON.stringify(pr));
    await ev(pid => planeProjectSettings(pid), I.pid); await p.waitForSelector("#modalWrap .plm-row", { timeout: 10000 }).catch(() => {});
    ok(/1 of 2 done/.test(await ev(() => document.querySelector("#modalWrap .plm-row .plm-prog").textContent)) && await ev(() => !!document.querySelector("#modalWrap .plm-row .plm-dia.late")), "the settings row shows the progress and the late mark");
    await ev(() => closeModal());
    await ev(() => go("timeline")); await p.waitForSelector(".tl-wrap .g-ms", { timeout: 10000 }).catch(() => {}); await settle(p);
    const tl = await ev(pid => { const row = document.querySelector('[data-tlprow="' + pid + '"]'); return row ? [...row.querySelectorAll(".g-ms")].map(m => (m.classList.contains("late") ? "late:" : "") + m.title.split(" · ")[0] + ":" + m.title.split(" · ").pop()) : null; }, I.pid);
    ok(tl && tl.length === 2 && tl.includes("late:Alpha:1/2") && tl.includes("Beta:0/0"), "the Timeline draws both diamonds on the project's row (which has no dates of its own): " + JSON.stringify(tl));
    const g = await ev(async pid => { const v = { id: "gv", showUndated: false }; await Lazy.load("gantt"); const h = ProjectUI._gantt.ganttHTML({ kind: "project", o: S.projects[pid] }, v, all().filter(t => t.projectId === pid)); const d = document.createElement("div"); d.innerHTML = h; return d.querySelectorAll(".g-prow .g-ms").length; }, I.pid).catch(e => String(e));
    ok(g === 2, "the project's Gantt draws them on the project row: " + g);
    await ev(pid => planeProjectSettings(pid), I.pid); await p.waitForSelector("#modalWrap .plm-row", { timeout: 10000 }).catch(() => {});
    await p.click('#modalWrap .plm-row [data-act="plm-del"]'); await settle(p);
    ok(await ev(([pid, a, b]) => S.projects[pid].milestones.length === 1 && S.projects[pid].milestones[0].name === "Beta" && !S.tasks[a].milestoneId && !S.tasks[b].milestoneId, [I.pid, I.a, I.b]), "deleting a milestone removes it and frees its tasks");
  });

  /* IG-05: scope changes. A task that joins a running cycle after its first day (made in it, or moved into it) counts from
     that day: the burndown gains a scope line and its ideal line starts from the scope at the start; the Scope card says
     how many were planned, added later, removed, completed, open and carried over. A cycle whose scope never changed
     shows neither. */
  await T("IG-05", async ({ p, ev, ok }) => {
    const r = await ev(() => {
      const day = n => addDays(today(), n), ago = n => Date.now() - n * 864e5;
      S.settings.cycles = [{ id: "cA", name: "Running", start: day(-6), end: day(7), projectId: null }, { id: "cB", name: "Calm", start: day(-6), end: day(7), projectId: null }, { id: "cC", name: "Past", start: day(-30), end: day(-20), projectId: null }];
      const mk = (title, cycleId, made, extra) => { const t = createTask(Object.assign({ title, status: "next", cycleId }, extra)); t.createdAt = ago(made); t.activity = [{ at: ago(made), field: "created", from: null, to: null, by: "you" }]; saveTask(t); return t; };
      const a = mk("planned 1", "cA", 10), b = mk("planned 2", "cA", 10), late = mk("made in the cycle", "cA", 2);
      const moved = mk("moved in", null, 10); moved.cycleId = "cA"; moved.activity.push({ at: ago(1), field: "cycleId", from: null, to: "cA", by: "you" }); saveTask(moved);
      const gone = mk("moved out", null, 10); gone.activity.push({ at: ago(3), field: "cycleId", from: "cA", to: null, by: "you" }); saveTask(gone);
      mk("calm 1", "cB", 10); mk("calm 2", "cB", 10);
      const over = mk("carried", "cA", 40); over.activity.push({ at: ago(19), field: "cycleId", from: "cC", to: "cA", by: "automation" }); saveTask(over); mk("stayed", "cC", 40);
      completeTask(a.id); saveSettings();
      const ts = id => all().filter(t => t.cycleId === id), c = id => S.settings.cycles.find(x => x.id === id);
      const burn = Plane._scopeBurn(ts("cA"), c("cA"), "count", today());
      return { repA: Plane._cycleReport(c("cA"), ts("cA")), repC: Plane._cycleReport(c("cC"), ts("cC")), scope: burn.scopeLine, ideal0: burn.ideal[0], actual: burn.actual, calm: !!Plane._scopeBurn(ts("cB"), c("cB"), "count", today()).scopeLine };
    });
    ok(JSON.stringify(r.repA) === JSON.stringify({ planned: 3, added: 2, removed: 1, done: 1, open: 4, carried: 0 }), "the running cycle: three planned (one rolled in before it began), two added later, one removed: " + JSON.stringify(r.repA));
    ok(r.repC.carried === 1 && r.repC.planned === 2 && r.repC.open === 1, "the finished cycle counts the task that left after its last day as carried over: " + JSON.stringify(r.repC));
    ok(r.scope.join() === "3,3,3,3,4,5,5" && r.ideal0 === 3, "the scope line steps up on the days tasks joined; the ideal line starts from the scope at the start: " + r.scope.join());
    ok(r.actual.length === 7 && r.actual[0] === 3 && r.actual[6] === 4 && !r.calm, "remaining work follows the scope of each day; an unchanged cycle has no scope line: " + r.actual.join());
    await ev(() => go("cycle-cA")); await p.waitForSelector(".pl-rep", { timeout: 10000 }).catch(() => {}); await settle(p);
    const ui = await ev(() => ({ chips: [...document.querySelectorAll(".pl-rep [data-rep]")].map(c => c.dataset.rep + "=" + c.querySelector("b").textContent).join(), line: !!document.querySelector(".pl-chart .pl-scope"), legend: !!document.querySelector(".pl-line-scope") }));
    ok(ui.chips === "planned=3,added=2,removed=1,done=1,open=4" && ui.line && ui.legend, "the cycle page shows the Scope card and the scope line: " + JSON.stringify(ui));
    await ev(() => go("cycle-cB")); await p.waitForSelector(".pl-chart", { timeout: 10000 }).catch(() => {}); await settle(p);
    ok(await ev(() => !!document.querySelector(".pl-chart") && !document.querySelector(".pl-rep") && !document.querySelector(".pl-chart .pl-scope")), "a cycle whose scope did not change shows neither");
  });

  /* IG-06: an item key typed in notes or in a comment (any case) is drawn as a link that opens the item; a key of no item,
     a key inside code or inside a link, and the key of an item in Trash stay text; the named item's panel lists the tasks
     that mention it. Markup in the text cannot ride along: the link's text is the key only. */
  await T("IG-06", async ({ p, ev, ok }) => {
    const I = await ev(() => {
      const pj = createProject({ name: "Web" }); pj.identifier = "WEB"; saveProject(pj);
      const mk = title => { const t = createTask({ title, projectId: pj.id, status: "next" }); if (!t.num) { t.num = pj.nextNum || 1; pj.nextNum = t.num + 1; saveProject(pj); saveTask(t); } return t; };
      const a = mk("Target <b>one</b>"), b = mk("Second"), gone = mk("Binned"); trashTask(gone.id);
      const key = t => "WEB-" + t.num;
      const c = createTask({ title: "Mentions", status: "next", notes: "See " + key(a).toLowerCase() + " and `" + key(b) + "` and WEB-9999 and [x](https://example.org/" + key(b) + ") and " + key(gone) + "." });
      const d = createTask({ title: "Commenter", status: "next" }); d.comments = [{ id: "c1", at: Date.now(), text: "Blocked by " + key(a) + " <img src=x onerror=alert(1)>" }]; saveTask(d);
      return { a: a.id, b: b.id, c: c.id, d: d.id, ka: key(a), kb: key(b) };
    });
    const md = await ev(id => { const d = document.createElement("div"); d.innerHTML = notesMarkdownHTML(S.tasks[id].notes); return { links: [...d.querySelectorAll("a.md-key")].map(a => a.textContent + ">" + a.dataset.id + ">" + a.dataset.act + ">" + a.title), code: d.querySelector("code").innerHTML, ext: d.querySelector('a[href^="https://example.org"]').innerHTML, text: d.textContent }; }, I.c);
    ok(md.links.length === 1 && md.links[0] === I.ka.toLowerCase() + ">" + I.a + ">open>Target <b>one</b>", "the key in the notes is a link to its item, whatever its case: " + JSON.stringify(md.links));
    ok(md.code === I.kb && md.ext === "x" && /WEB-9999/.test(md.text), "a key in code, a key inside a link's address and a key of no item stay as they were");
    await ev(id => openDrawer(id), I.d); await p.waitForSelector("#drawer .cmt-body a.md-key", { timeout: 10000 }).catch(() => {}); await settle(p);
    const cm = await ev(() => { const b = document.querySelector("#drawer .cmt-body"); return { n: b.querySelectorAll("a.md-key").length, img: b.querySelectorAll("img").length, txt: b.textContent }; });
    ok(cm.n === 1 && cm.img === 0 && /<img src=x/.test(cm.txt), "the key in a comment is a link; markup typed in the comment stays text: " + JSON.stringify(cm));
    await p.click("#drawer .cmt-body a.md-key"); await settle(p);
    ok(await ev(id => S.openId === id, I.a), "the link opens the item");
    await p.waitForSelector("#drawer .plk-dr", { timeout: 10000 }).catch(() => {});
    const men = await ev(() => [...document.querySelectorAll("#drawer .plk-dr .plk-m")].map(b => b.textContent.trim()).sort().join("|"));
    ok(men === "Commenter|Mentions", "the item's panel lists the tasks that mention it: " + men);
    ok(await ev(([b, c, d]) => Plane.mentionsOf(S.tasks[b]).map(t => t.id).join() === c && Plane.mentionsOf(S.tasks[d]).length === 0, [I.b, I.c, I.d]), "mentions are read from the text as typed (a key in code counts); a task without a key has none");
  });

  /* IG-07: dependency-driven dates. A follower may start the day after its predecessor ends, plus the relation's lag days.
     Off by default: moving a task moves nothing else, and a follower that now starts too soon is flagged (the panel, the
     Gantt arrow) with a button that moves it. With "Move the tasks that follow too" on, a move pushes each follower that
     would be in conflict by just enough, down the chain; a follower with room to spare stays. */
  await T("IG-07", async ({ p, ev, ok }) => {
    const I = await ev(() => {
      const pj = createProject({ name: "Build" }); const d = n => addDays(today(), n);
      const mk = (title, s, e) => createTask({ title, projectId: pj.id, status: "next", start: d(s), end: d(e) });
      const a = mk("A", 0, 2), b = mk("B", 3, 4), c = mk("C", 5, 6), far = mk("Far", 30, 31);
      const link = (x, y) => { const [nx, ny] = Engine.relate(S.tasks[x.id], S.tasks[y.id], "precedes"); Object.assign(S.tasks[x.id], nx); Object.assign(S.tasks[y.id], ny); saveTask(S.tasks[x.id]); saveTask(S.tasks[y.id]); };
      link(a, b); link(b, c); link(a, far);
      return { pid: pj.id, a: a.id, b: b.id, c: c.id, far: far.id };
    });
    const dates = () => ev(I => ["a", "b", "c", "far"].map(k => diffDays(today(), dateOf(S.tasks[I[k]].start)) + ".." + diffDays(today(), dateOf(S.tasks[I[k]].end))).join(" "), I);
    await ev(id => updateTask(id, { start: addDays(today(), 2), end: addDays(today(), 4) }), I.a); await settle(p);
    ok(await dates() === "2..4 3..4 5..6 30..31", "off by default: moving a task moves nothing else: " + await dates());
    ok(await ev(I => Plane.depConflict(S.tasks[I.a], S.tasks[I.b], S.tasks[I.a].relations[0]) && !Plane.depConflict(S.tasks[I.b], S.tasks[I.c], S.tasks[I.b].relations.find(r => r.kind === "precedes")), I), "the follower that now starts too soon is in conflict; the next one is not");
    const g = await ev(async pid => { await Lazy.load("gantt"); const d = document.createElement("div"); d.innerHTML = ProjectUI._gantt.ganttHTML({ kind: "project", o: S.projects[pid] }, { id: "gv", showUndated: false }, all().filter(t => t.projectId === pid)); return { conf: d.querySelectorAll(".g-arrow.conflict").length, all: d.querySelectorAll(".g-arrow").length, sw: !!d.querySelector('.g-dep input[data-act-change="dep-shift"]:not(:checked)') }; }, I.pid);
    ok(g.conf === 1 && g.all === 3 && g.sw, "the Gantt marks that one arrow and offers the switch, off: " + JSON.stringify(g));
    await ev(id => openDrawer(id), I.b); await p.waitForSelector("#drawer .dep-warn", { timeout: 10000 }).catch(() => {}); await settle(p);
    ok(await ev(() => !!document.querySelector('#drawer .dep-warn [data-act="dep-fix"]') && document.querySelectorAll("#drawer .dep-row").length === 1), "the follower's panel says so, offers to move it, and lists its own follower");
    await p.click('#drawer .dep-warn [data-act="dep-fix"]'); await p.waitForFunction(() => !document.querySelector("#drawer .dep-warn"), null, { timeout: 5000 }).catch(() => {});
    ok(await dates() === "2..4 5..6 5..6 30..31" && await ev(() => !document.querySelector("#drawer .dep-warn")), "Move after it starts it the day after its predecessor ends, keeping its length: " + await dates());
    await ev(() => { closeDrawer(); setSetting("depShift", true); });
    await ev(id => updateTask(id, { start: addDays(today(), 6), end: addDays(today(), 8) }), I.a);
    await p.waitForFunction(id => diffDays(today(), dateOf(S.tasks[id].start)) === 11, I.c, { timeout: 5000 }).catch(() => {});
    ok(await dates() === "6..8 9..10 11..12 30..31", "with the switch on, a move pushes the chain by just enough; the follower with room to spare stays: " + await dates());
    await ev(id => openDrawer(id), I.a); await p.waitForSelector("#drawer .dep-row .dep-lag", { timeout: 10000 }).catch(() => {});
    await p.fill('#drawer .dep-row[data-dep="' + I.b + '"] .dep-lag', "3"); await p.dispatchEvent('#drawer .dep-row[data-dep="' + I.b + '"] .dep-lag', "change");
    await p.waitForFunction(id => diffDays(today(), dateOf(S.tasks[id].start)) === 12, I.b, { timeout: 5000 }).catch(() => {});
    ok(await dates() === "6..8 12..13 14..15 30..31" && await ev(I => S.tasks[I.a].relations.find(r => r.taskId === I.b).lag === 3, I), "lag days are kept on the relation and push the chain: " + await dates());
    await ev(id => { closeDrawer(); completeTask(id); updateTask(id, { end: addDays(today(), 40) }); }, I.a); await settle(p);
    ok(await dates() === "6..40 12..13 14..15 30..31", "a completed predecessor holds nothing back: " + await dates());
  });

  /* IG-08: a current or upcoming cycle says what is planned beside what the finished cycles of its scope completed on average
     (points when they have any), and marks a plan more than a tenth above that; a finished cycle, and a scope with no finished
     cycle, say nothing. */
  await T("IG-08", async ({ p, ev, ok }) => {
    const r = await ev(() => {
      const d = n => addDays(today(), n); const pj = createProject({ name: "Other" });
      S.settings.cycles = [{ id: "o1", name: "Old 1", start: d(-40), end: d(-31), projectId: null, snapshot: { done: 3, pointsDone: 10, total: 3, points: 10 } }, { id: "o2", name: "Old 2", start: d(-30), end: d(-21), projectId: null, snapshot: { done: 3, pointsDone: 14, total: 4, points: 20 } },
        { id: "now", name: "Now", start: d(-2), end: d(8), projectId: null }, { id: "nxt", name: "Next", start: d(9), end: d(19), projectId: null }, { id: "pj", name: "Fresh", start: d(-2), end: d(8), projectId: pj.id }];
      const mk = (cycleId, points, projectId) => { const t = createTask({ title: "t" + points, status: "next", cycleId, projectId: projectId || null }); t.points = points; t.createdAt = Date.now() - 20 * 864e5; saveTask(t); };
      [5, 5, 8].forEach(n => mk("now", n)); [3, 5].forEach(n => mk("nxt", n)); mk("pj", 5, pj.id); saveSettings();
      const c = id => S.settings.cycles.find(x => x.id === id), ts = id => all().filter(t => t.cycleId === id);
      return { now: Plane._capacity(c("now"), ts("now")), nxt: Plane._capacity(c("nxt"), ts("nxt")), pj: Plane._capacity(c("pj"), ts("pj")) };
    });
    ok(JSON.stringify(r.now) === JSON.stringify({ planned: 18, avg: 12, of: 2, points: true, over: true }), "18 points planned against an average of 12 is over: " + JSON.stringify(r.now));
    ok(r.nxt.planned === 8 && r.nxt.over === false && r.pj === null, "a plan within the average is not marked; a scope with no finished cycle has no hint");
    await ev(() => go("cycle-now")); await p.waitForSelector(".pl-cap", { timeout: 10000 }).catch(() => {}); await settle(p);
    ok(await ev(() => { const e = document.querySelector(".pl-cap"); return !!e && e.dataset.cap === "over" && /18/.test(e.textContent) && /12/.test(e.textContent); }), "the running cycle's page shows the hint, marked over");
    await ev(() => go("cycle-o2")); await p.waitForSelector(".pl-sec", { timeout: 10000 }).catch(() => {}); await settle(p);
    ok(await ev(() => S.route === "cycle-o2" && !document.querySelector(".pl-cap")), "a finished cycle shows none");
  });

  /* IG-09: completing a task that blocked others files a Notifications entry for each task it frees ("No longer blocked"),
     which opens that task; a task another open task still blocks gets none until that one is done too; cancelling a
     blocker files none, nor does an import. */
  await T("IG-09", async ({ p, ev, ok }) => {
    const I = await ev(() => {
      const mk = title => createTask({ title, status: "next" }); const a = mk("Blocker A"), a2 = mk("Blocker A2"), b = mk("Freed B"), c = mk("Held C"), x = mk("Dropped X"), y = mk("After X");
      const link = (u, v) => { const [nu, nv] = Engine.relate(S.tasks[u.id], S.tasks[v.id], "blocking"); Object.assign(S.tasks[u.id], nu); Object.assign(S.tasks[v.id], nv); saveTask(S.tasks[u.id]); saveTask(S.tasks[v.id]); };
      link(a, b); link(a, c); link(a2, c); link(x, y);
      return { a: a.id, a2: a2.id, b: b.id, c: c.id, x: x.id, y: y.id };
    });
    const got = [];
    await p.exposeFunction("__ig9", d => got.push(d)); await ev(() => document.addEventListener("trellis:notify", e => { if (e.detail.kind === "unblocked") window.__ig9({ t: e.detail.title, by: e.detail.by }); }));
    await ev(id => completeTask(id), I.a); await settle(p);
    ok(got.length === 1 && got[0].t === "Freed B" && got[0].by === "Blocker A", "one notice: the task with no other open blocker: " + JSON.stringify(got));
    await ev(id => completeTask(id), I.a2); await settle(p);
    ok(got.length === 2 && got[1].t === "Held C", "the other is told when its last blocker is done: " + JSON.stringify(got.slice(1)));
    await ev(id => cancelTask(id), I.x); await settle(p);
    ok(got.length === 2, "cancelling a blocker files none");
    // only the save that completes the blocker counts: a later edit of the done task filed the notice again (the change's
    // previous record is JSON text, which was read as "not done")
    await ev(id => { updateTask(id, { title: "Blocker A, renamed" }); updateTask(id, { priority: 2 }); }, I.a); await settle(p);
    ok(got.length === 2, "editing a completed blocker files no second notice: " + JSON.stringify(got.slice(2)));
    // an import can complete thousands of tasks in one change set: it files no notices (and the big re-import keeps its speed,
    // taskwarrior-big.smoke.js TWBIG-03, which was a third slower with them)
    await ev(() => { const u = createTask({ title: "Imported blocker", status: "next" }), v = createTask({ title: "Imported follower", status: "next" }); relateTasks(u.id, v.id, "blocking"); Store.withOrigin("import", () => completeTask(u.id)); }); await settle(p);
    ok(got.length === 2, "a blocker completed by an import files none: " + JSON.stringify(got.slice(2)));
    await ev(() => go("inbox-notifications")); await p.waitForSelector(".plw-n", { timeout: 10000 }).catch(() => {}); await settle(p);
    const rows = await ev(() => [...document.querySelectorAll(".plw-n .plw-n-t")].map(e => e.textContent));
    ok(rows.some(r => /Freed B/.test(r) && /No longer blocked/.test(r) && /Blocker A/.test(r)) && rows.some(r => /Held C/.test(r)), "both are in the Notifications inbox: " + JSON.stringify(rows));
    await ev(() => { const r = [...document.querySelectorAll(".plw-n")].find(e => /Freed B/.test(e.textContent)); r.querySelector('[data-act="plw-n-open"]').click(); }); await settle(p);
    ok(await ev(id => S.openId === id, I.b), "opening the entry opens the freed task");
  });

  /* IG-10: merging task A into B gives B A's notes (under a "Merged from" line), steps, comments, tags, tracked time, the
     dates B lacks and A's relations (its subtask becomes B's), keeps B's own values, and puts A in Trash as a duplicate of
     B; Undo puts all of them back; the task menu's picker does the same merge. */
  await T("IG-10", async ({ p, ev, ok }) => {
    // each file of the group takes the html tag from HtmlTag itself: the bare name only exists once the task panel's file has
    // loaded, so the picker opened from the task menu before any task panel threw "html is not defined"
    const fs = require("fs"), path = require("path"), dir = path.join(__dirname, "..", "js", "plane");
    const bare = fs.readdirSync(dir).filter(f => /\bhtml`/.test(fs.readFileSync(path.join(dir, f), "utf8")) && !/\bhtml\b[^;\n]*= HtmlTag|\bhtml = /.test(fs.readFileSync(path.join(dir, f), "utf8")));
    ok(!bare.length, "every js/plane file that uses the html tag declares it: " + bare.join(", "));
    const I = await ev(() => {
      const a = createTask({ title: "Fix login", status: "next", notes: "Seen on Safari", tags: ["bug", "web"], due: addDays(today(), 3), priority: 2 });
      const b = createTask({ title: "Login fails", status: "next", notes: "Reported twice", tags: ["bug"], priority: 3 });
      const kid = createTask({ title: "Reproduce", status: "next" }), blk = createTask({ title: "Needs cert", status: "next" });
      Object.assign(a, { steps: [{ id: "s1", text: "Check cookies", done: false }], comments: [{ id: "c1", text: "Also on iOS", at: Date.now() - 5000, by: "Sam" }], timeSpent: 600 });
      Object.assign(b, { steps: [{ id: "s2", text: "Ask support", done: true }], comments: [{ id: "c2", text: "Me too", at: Date.now() - 9000, by: "Ana" }], timeSpent: 300 }); saveTask(a); saveTask(b);
      relateTasks(a.id, kid.id, "subtask"); relateTasks(blk.id, a.id, "blocking"); relateTasks(a.id, b.id, "related");
      return { a: a.id, b: b.id, kid: kid.id, blk: blk.id, due: a.due };
    });
    const snap = () => ev(I => { const a = S.tasks[I.a], b = S.tasks[I.b], rel = t => (t.relations || []).map(r => r.kind + ":" + r.taskId).sort().join(",");
      return { aDel: !!a.deletedAt, aRel: rel(a), bRel: rel(b), kid: rel(S.tasks[I.kid]), blk: rel(S.tasks[I.blk]), notes: b.notes, steps: b.steps.map(s => s.text).join("|"), cm: b.comments.map(c => c.text).join("|"), tags: b.tags.slice().sort().join(","), time: b.timeSpent, due: b.due, pri: b.priority }; }, I);
    ok(await ev(I => Plane.mergeTasks(I.a, I.b) === true && Plane.mergeTasks(I.a, I.b) === false && Plane.mergeTasks(I.b, I.b) === false, I), "merges once; a trashed task or the task itself is refused");
    let s = await snap();
    ok(s.aDel && s.aRel === "duplicateof:" + I.b, "the merged task is in Trash, a duplicate of the kept one: " + s.aRel);
    ok(/^Reported twice\n\nMerged from “Fix login”:\nSeen on Safari$/.test(s.notes) && s.steps === "Ask support|Check cookies" && s.cm === "Me too|Also on iOS" && s.tags === "bug,web" && s.time === 900, "notes, steps, comments (by time), tags and tracked time are joined: " + JSON.stringify(s));
    ok(s.due === I.due && s.pri === 3, "an empty date is filled; the kept task's own priority stays");
    ok(s.bRel === ["blocked:" + I.blk, "duplicates:" + I.a, "subtask:" + I.kid].sort().join(",") && s.kid === "parenttask:" + I.b && s.blk === "blocking:" + I.b, "its subtask and its blocker now belong to the kept task: " + s.bRel);
    await p.click("#toasts .toast:last-child button"); await settle(p);
    s = await snap();
    ok(!s.aDel && s.notes === "Reported twice" && s.time === 300 && s.kid === "parenttask:" + I.a && s.blk === "blocking:" + I.a && /related:/.test(s.aRel), "Undo puts every task back: " + JSON.stringify(s));
    await ev(I => document.querySelector('[data-act="close-modal"]') || ACT["mg-open"](null, null, { id: I.a }), I); await p.waitForSelector("#mg-q", { timeout: 10000 }); await p.fill("#mg-q", "login fa"); await settle(p);
    ok(await ev(() => [...document.querySelectorAll("#mg-res .choice b")].map(e => e.textContent).join("|")) === "Login fails", "the picker finds the other task by title and leaves the task itself out");
    await p.click("#mg-res .choice"); await settle(p);
    ok((await snap()).aDel && await ev(() => document.querySelector("#modalWrap, .modal") === null || document.querySelector(".modal") === null), "picking it merges and closes the dialog");
    ok(await ev(I => /data-cm="mg-merge"/.test(taskMenuExtrasHTML(S.tasks[I.b], (cm, l) => `<button data-cm="${cm}">${l}</button>`)) && !/mg-merge/.test(taskMenuExtrasHTML({ id: "x", deletedAt: 1, relations: [] }, cm => cm)), I), "the task menu offers Merge for a live task, not for one in Trash");
  });

  /* IG-11: time in state adds up the spells between a task's status changes (a state it returned to is counted once), marks
     the one it is in now, gives the lead time of a completed task, and, in a project with workflow states, reads the state
     entries and gives the cycle time from the first Started state; a task that never changed has none. The task panel
     shows it. */
  await T("IG-11", async ({ p, ev, ok }) => {
    const H = 36e5, D = 864e5;
    const r = await ev(([H, D]) => {
      const now = Date.now(), a = createTask({ title: "Timed", status: "inbox" }), fresh = createTask({ title: "Fresh", status: "inbox" });
      a.createdAt = now - 10 * D; a.activity = [{ at: now - 10 * D, field: "created" }, { at: now - 8 * D, field: "status", from: "inbox", to: "next" }, { at: now - 5 * D, field: "status", from: "next", to: "waiting" }, { at: now - 4 * D, field: "status", from: "waiting", to: "next" }, { at: now - 9 * D, field: "priority", from: 0, to: 2 }]; saveTask(a);
      const open = Plane.timeInState(a, now);
      const b = createTask({ title: "Shipped", status: "next" }); b.createdAt = now - 6 * D; b.activity = [{ at: now - 4 * D, field: "status", from: "next", to: "done" }]; Object.assign(b, { status: "done", completedAt: now - 4 * D }); saveTask(b);
      const pj = createProject({ name: "Flow" }); pj.states = [{ id: "s1", name: "Todo", group: "unstarted" }, { id: "s2", name: "Doing", group: "started" }, { id: "s3", name: "Shipped", group: "completed" }]; saveProject(pj);
      const c = createTask({ title: "Staged", status: "next", projectId: pj.id }); c.createdAt = now - 7 * D; c.activity = [{ at: now - 5 * D, field: "state", from: "Todo", to: "Doing" }, { at: now - 5 * D, field: "status", from: "inbox", to: "next" }, { at: now - 2 * D, field: "state", from: "Doing", to: "Shipped" }]; Object.assign(c, { status: "done", completedAt: now - 2 * D, state: "s3" }); saveTask(c);
      return { open, done: Plane.timeInState(b, now), flow: Plane.timeInState(c, now), fresh: Plane.timeInState(fresh, now), id: a.id };
    }, [H, D]);
    const days = x => x.rows.map(y => y.name + ":" + Math.round(y.ms / D) + (y.current ? "*" : "")).join(",");
    ok(r.open.kind === "status" && days(r.open) === "Inbox:2,Next action:7*,Waiting for:1" && r.open.lead === 0, "two spells in Next action are one row of 7 days, marked as the current one: " + days(r.open));
    ok(days(r.done) === "Next action:2" && r.done.lead === 2 * D && r.done.cycle === 0 && r.fresh === null, "a completed task stops counting at completion and has a lead time; an unchanged task has nothing: " + JSON.stringify(r.done));
    ok(r.flow.kind === "state" && days(r.flow) === "Todo:2,Doing:3" && r.flow.lead === 5 * D && r.flow.cycle === 3 * D, "workflow states: the state entries are read; cycle time runs from the first Started state: " + JSON.stringify(r.flow));
    await ev(id => openDrawer(id), r.id); await p.waitForSelector("#drawer .tis-dr", { timeout: 10000 }); await p.click("#drawer .tis-dr summary"); await settle(p);
    const rows = await ev(() => [...document.querySelectorAll("#drawer .tis-row")].map(e => e.querySelector(".tis-n").textContent.trim() + "=" + e.querySelector(".tis-v").textContent));
    ok(rows.length === 3 && /^Next action\s*Now=7 d$/.test(rows[1]) && rows[0] === "Inbox=2 d" && rows[2] === "Waiting for=1 d", "the task panel lists each state with its time: " + JSON.stringify(rows));
    await ev(() => closeDrawer());
  });

  /* IG-12: the cumulative flow counts each task in the state group it was in at the end of each day, read back from its
     history (a task not yet created is not counted; a task in Trash or cancelled never is), and the last day is where the
     tasks are now. The Analytics page draws it as four bands, and its period can be changed. */
  await T("IG-12", async ({ p, ev, ok }) => {
    const D = 864e5;
    const r = await ev(D => {
      const now = Date.now(), pj = createProject({ name: "Flow chart" }), mk = (title, status, age, act) => { const t = createTask({ title, status, projectId: pj.id }); t.createdAt = now - age * D; t.activity = act || []; saveTask(t); return t; };
      mk("Old inbox", "inbox", 20);
      mk("Moved on", "next", 20, [{ at: now - 5 * D, field: "status", from: "inbox", to: "next" }]);
      const done = mk("Finished", "next", 20, [{ at: now - 8 * D, field: "status", from: "inbox", to: "next" }, { at: now - 3 * D, field: "status", from: "next", to: "done" }]); Object.assign(done, { status: "done", completedAt: now - 3 * D }); saveTask(done);
      mk("Parked", "someday", 2);
      const gone = mk("Binned", "next", 20); gone.deletedAt = now; saveTask(gone);
      const d = Plane.cfd(all().filter(t => t.projectId === pj.id).concat([gone]), 14, now);
      const at = back => Object.fromEntries(d.series.map(s => [s.key, s.counts[13 - back]]));
      return { n: d.dates.length, last: d.dates[13] === today(), order: d.series.map(s => s.key).join(","), d0: at(0), d4: at(4), d6: at(6), d10: at(10), pj: pj.id };
    }, D);
    const j = JSON.stringify;
    ok(r.n === 14 && r.last && r.order === "completed,started,unstarted,backlog", "14 days ending today, Completed at the bottom of the stack");
    ok(j(r.d0) === j({ completed: 1, started: 1, unstarted: 1, backlog: 1 }), "today is where the tasks are now, the trashed one left out: " + j(r.d0));
    ok(j(r.d4) === j({ completed: 0, started: 2, unstarted: 1, backlog: 0 }) && j(r.d6) === j({ completed: 0, started: 1, unstarted: 2, backlog: 0 }) && j(r.d10) === j({ completed: 0, started: 0, unstarted: 3, backlog: 0 }), "earlier days are read back from the history; a task not yet created is not counted: " + j([r.d4, r.d6, r.d10]));
    await ev(id => { (S.ui.pl = S.ui.pl || {}).ax = Object.assign({ x: "stateGroup", y: "count" }, (S.ui.pl || {}).ax, { scope: id }); go("analytics"); }, r.pj); await p.waitForSelector(".pl-cfd-card .pl-cfd-band", { timeout: 10000 }); await settle(p);
    const page = await ev(() => ({ bands: [...document.querySelectorAll(".pl-cfd-band")].map(e => e.dataset.g).join(","), now: [...document.querySelectorAll("[data-cfd-now]")].map(e => e.dataset.cfdNow + "=" + e.textContent).join(","), days: document.querySelector('[data-act-change="pl-cfd-days"]').value }));
    ok(page.bands === "completed,started,unstarted,backlog" && page.now === "backlog=1,unstarted=1,started=1,completed=1" && page.days === "30", "the Analytics card draws four bands with today's counts, 30 days by default: " + j(page));
    await p.selectOption('[data-act-change="pl-cfd-days"]', "90"); await settle(p);
    ok(await ev(() => S.ui.pl.cfdDays === 90 && document.querySelector('[data-act-change="pl-cfd-days"]').value === "90" && !!document.querySelector(".pl-cfd-band")), "the period can be changed");
  });

  /* IG-13: a task is sent for approval, then approved, sent back or rejected; a decision needs a pending request, each step
     is recorded with who and when, asking again starts a new round that keeps the log, and a pending request can be
     withdrawn. The task panel's Approval section does the same with its buttons and note. */
  await T("IG-13", async ({ p, ev, ok }) => {
    const r = await ev(() => {
      S.settings.myName = "Robin"; const t = createTask({ title: "Launch page", status: "next" }), out = { id: t.id };
      const mb = (cm, l) => cm + "=" + l; out.menu0 = /apv-ask=Ask for approval/.test(taskMenuExtrasHTML(t, mb)); out.sec0 = DRAWER_SECTIONS.some(f => /apv-dr/.test(String(f(t) || "")));
      out.viaMenu = runTaskMenuExtra("apv-ask", null, [t.id]) === true && Plane.approval(S.tasks[t.id]).state === "pending" && !/apv-ask/.test(taskMenuExtrasHTML(S.tasks[t.id], mb)); Plane.setApproval(t.id, ""); delete S.tasks[t.id].approval; saveTask(S.tasks[t.id]);
      out.early = Plane.setApproval(t.id, "approved"); out.none = Plane.approval(S.tasks[t.id]);
      out.ask = Plane.setApproval(t.id, "pending"); out.twice = Plane.setApproval(t.id, "pending"); out.bad = Plane.setApproval(t.id, "maybe");
      out.back = Plane.setApproval(t.id, "changes", "  Needs the new logo  "); const a = Plane.approval(S.tasks[t.id]); out.a = { state: a.state, by: a.by, note: a.note, log: a.log.map(s => s.state).join(",") };
      out.again = Plane.setApproval(t.id, "pending"); out.wd = Plane.setApproval(t.id, ""); out.gone = Plane.approval(S.tasks[t.id]); out.kept = S.tasks[t.id].approval.log.map(s => s.state).join(",");
      return out;
    });
    ok(r.menu0 && !r.sec0 && r.viaMenu, "a task never sent for approval has no section; the task menu asks, and stops offering while it is pending");
    ok(r.early === false && r.none === null && r.ask === true && r.twice === false && r.bad === false, "a decision needs a request; a request is made once; an unknown state is refused");
    ok(r.back === true && JSON.stringify(r.a) === JSON.stringify({ state: "changes", by: "Robin", note: "Needs the new logo", log: "pending,changes" }), "a decision is recorded with who made it and the note: " + JSON.stringify(r.a));
    ok(r.again === true && r.wd === true && r.gone === null && r.kept === "pending,changes,pending,", "asking again and withdrawing keep the log: " + r.kept);
    await ev(id => openDrawer(id), r.id); await p.waitForSelector("#drawer .apv-dr [data-act='apv-ask']", { timeout: 10000 }); await p.click("#drawer [data-act='apv-ask']"); await p.waitForSelector("#drawer #apv-note", { timeout: 10000 });
    ok(await ev(() => document.querySelector("#drawer .apv-dr").dataset.apv === "pending" && document.querySelectorAll("#drawer [data-act='apv-set']").length === 3), "the panel asks and then offers Approve, Send back and Reject");
    await p.fill("#drawer #apv-note", "Looks good"); await p.click("#drawer [data-act='apv-set'][data-v='approved']"); await p.waitForSelector("#drawer .apv-dr[data-apv='approved']", { timeout: 10000 }); await settle(p);
    const ui = await ev(id => ({ a: Plane.approval(S.tasks[id]), chip: document.querySelector("#drawer .apv-chip").textContent, note: document.querySelector("#drawer .apv-note").textContent, steps: document.querySelectorAll("#drawer .apv-step").length, btn: document.querySelector("#drawer [data-act='apv-ask']").textContent }), r.id);
    ok(ui.a.state === "approved" && ui.a.note === "Looks good" && ui.chip === "Approved" && ui.note === "Looks good" && ui.steps === 6 && ui.btn === "Ask again", "Approve with a note is shown and kept in the history: " + JSON.stringify({ chip: ui.chip, steps: ui.steps, btn: ui.btn }));
    await ev(() => closeDrawer());
  });

  /* IG-14: the workload adds up each assignee's open, dated work per week (by due date, else end, else start; earlier work
     in its own column), in hours, points or tasks; done, Someday and undated tasks are left out; the unassigned row is last.
     The Analytics card marks a week above the capacity and its unit and capacity can be changed. */
  await T("IG-14", async ({ p, ev, ok }) => {
    const r = await ev(() => {
      S.settings.weekStart = 1; const T0 = "2026-11-18", pj = createProject({ name: "Load" }); // a Wednesday: the week starts Monday the 16th
      const mk = (title, assignee, f) => { const t = createTask(Object.assign({ title, status: "next", projectId: pj.id, assignee }, f)); if (f.points != null) { t.points = f.points; saveTask(t); } return t; };
      mk("a1", "Ana", { due: "2026-11-17", estimate: 600, points: 3 }); mk("a2", "Ana", { due: "2026-11-22T10:00", estimate: 1500, points: 5 }); mk("a3", "Ana", { end: "2026-11-25", estimate: 120 });
      mk("a4", "Ana", { due: "2026-11-10", estimate: 90 }); mk("a5", "Ana", { estimate: 300 }); mk("a6", "Ana", { due: "2026-12-20", estimate: 60 });
      mk("b1", "Ben", { start: "2026-12-01", estimate: 240 }); mk("b2", "Ben", { due: "2026-11-19", estimate: 60, status: "someday" }); const d = mk("b3", "Ben", { due: "2026-11-19", estimate: 60 }); completeTask(d.id);
      mk("u1", "", { due: "2026-11-18", estimate: 30 });
      const ts = all().filter(t => t.projectId === pj.id), w = unit => Plane.workload(ts, { unit, today: T0 });
      const h = w("hours"); return { weeks: h.weeks.join(","), h: h.rows.map(x => x.who + ":" + x.cells.join("/") + "=" + x.total).join(" "), pts: w("points").rows.map(x => x.who + ":" + x.cells.join("/")).join(" "), n: w("count").rows.map(x => x.who + ":" + x.total).join(" "), pj: pj.id };
    });
    ok(r.weeks === "2026-11-16,2026-11-23,2026-11-30,2026-12-07", "four weeks from the Monday of this week: " + r.weeks);
    ok(r.h === "Ana:1.5/35/2/0/0=38.5 Ben:0/0/0/4/0=4 :0/0.5/0/0/0=0.5", "hours per week; earlier work first; done, Someday, undated and later work left out; unassigned last: " + r.h);
    ok(r.pts === "Ana:0/8/0/0/0" && r.n === "Ana:4 Ben:1 :1", "points and task counts: " + r.pts + " | " + r.n);
    await ev(id => { S.settings.workloadHours = 30; (S.ui.pl = S.ui.pl || {}).ax = Object.assign({ x: "stateGroup", y: "count" }, (S.ui.pl || {}).ax, { scope: id }); S.ui.pl.wlUnit = "hours"; go("analytics"); }, r.pj);
    await p.waitForSelector(".pl-wl-card .wl-tbl", { timeout: 10000 }); await settle(p);
    const page = await ev(() => ({ rows: [...document.querySelectorAll(".wl-tbl tbody tr")].map(tr => tr.querySelector("th").textContent + ":" + [...tr.querySelectorAll("td")].map(td => td.textContent + (td.classList.contains("wl-over") ? "!" : "")).join("/")), cap: document.querySelector(".wl-cap").value }));
    ok(page.cap === "30" && page.rows.length === 3 && /^Ana:1\.5\/35!\/2\/–\/–\/38\.5$/.test(page.rows[0]) && /^Unassigned:/.test(page.rows[2]), "the card lists the rows and marks the week over a 30-hour capacity (not the earlier column): " + JSON.stringify(page.rows));
    await p.fill(".wl-cap", "40"); await p.dispatchEvent(".wl-cap", "change"); await settle(p);
    ok(await ev(() => S.settings.workloadHours === 40 && !document.querySelector(".wl-over")), "raising the capacity to 40 clears the mark");
    await p.selectOption('[data-act-change="pl-wl-unit"]', "points"); await settle(p);
    ok(await ev(() => !document.querySelector(".wl-cap") && document.querySelectorAll(".wl-tbl tbody tr").length === 1 && /8/.test(document.querySelector(".wl-tbl tbody tr").textContent)), "in points there is no capacity field and only people with points are listed");
  });

  /* IG-15: typing a new task lists the open tasks whose titles share two words with it (or every word of the shorter
     title) under the quick-add field; done and trashed tasks, quick-add tokens and one-word titles do not count; choosing
     one opens it; the list goes when the field is emptied and when the task is added. */
  await T("IG-15", async ({ p, ev, ok }) => {
    const I = await ev(() => {
      const a = createTask({ title: "Renew passport at the embassy", status: "next" }), b = createTask({ title: "Passport photos", status: "next" }), c = createTask({ title: "Renew passport old", status: "next" }), d = createTask({ title: "Renew passport binned", status: "next" }); completeTask(c.id); trashTask(d.id, { silent: true });
      const names = s => Plane.similarOpen(s).map(t => t.title).join("|");
      return { a: a.id, two: names("renew my passport"), one: names("passport"), full: names("passport photos #passport"), tok: names("call #passport @renew"), none: names("buy oat milk") };
    });
    ok(I.two === "Renew passport at the embassy" && I.one === "" && I.none === "", "two shared words match an open task; a one-word title, a done task and a trashed task do not: " + JSON.stringify([I.two, I.one]));
    ok(I.full === "Passport photos" && I.tok === "", "every word of the shorter title matches; #tags and @contexts are not counted: " + JSON.stringify([I.full, I.tok]));
    await ev(() => go("next")); await p.waitForSelector("#qa", { timeout: 10000 }); await p.fill("#qa", "Renew the passport"); await p.waitForSelector("#qaSimilar .qa-sim", { timeout: 10000 });
    ok(await ev(() => [...document.querySelectorAll("#qaSimilar .qa-sim")].map(e => e.textContent).join("|") === "Renew passport at the embassy" && document.getElementById("qaSimilar").previousElementSibling.id === "qaPreview"), "the list appears under the field while typing");
    await p.fill("#qa", ""); await p.waitForFunction(() => !document.getElementById("qaSimilar"), null, { timeout: 10000 });
    await p.fill("#qa", "Renew the passport"); await p.waitForSelector("#qaSimilar .qa-sim", { timeout: 10000 }); await p.click("#qaSimilar .qa-sim"); await settle(p);
    ok(await ev(id => S.openId === id, I.a), "emptying the field removes the list; choosing a task opens it");
    await ev(() => closeDrawer()); await p.fill("#qa", "Renew the passport tomorrow"); await p.waitForSelector("#qaSimilar .qa-sim", { timeout: 10000 }); await p.press("#qa", "Enter");
    ok(await p.waitForFunction(() => !document.getElementById("qaSimilar") && all().some(t => /Renew the passport/.test(t.title)), null, { timeout: 10000 }).then(() => true, () => false), "adding the task removes the list");
  });

  /* IG-16: a checklist step takes an assignee and a due date through its button's dialog; the button then shows them and
     is marked when the step is overdue and not done; Remove both clears them; promoting the step to a task carries both. */
  await T("IG-16", async ({ p, ev, ok }) => {
    const I = await ev(() => { const t = createTask({ title: "Launch checklist", status: "next" }); t.steps = [{ id: "st1", text: "Book venue", done: false }, { id: "st2", text: "Send invites", done: false }]; saveTask(t); openDrawer(t.id); return { id: t.id, past: addDays(today(), -3), soon: addDays(today(), 5) }; });
    await p.waitForSelector('.step [data-act="stp-open"][data-v="st2"]', { timeout: 10000 });
    ok(await ev(() => document.querySelectorAll(".steps .step-info").length === 2 && !document.querySelector(".steps .step-info.chip") && document.querySelector(".steps .step-info").nextElementSibling.dataset.act === "del-step"), "each step has one button, before its remove button, with no text while the step has neither");
    await p.click('.step [data-act="stp-open"][data-v="st1"]'); await p.waitForSelector('form[data-form="stp-save"]', { timeout: 10000 });
    await p.fill('form[data-form="stp-save"] [name="who"]', "Ana"); await p.fill('form[data-form="stp-save"] [name="due"]', I.past); await p.click('form[data-form="stp-save"] button.primary');
    await p.waitForSelector('.step .step-info.chip[data-v="st1"]', { timeout: 10000 });
    const a = await ev(id => { const s = S.tasks[id].steps, b = document.querySelector('.step-info[data-v="st1"]'); return { st: JSON.stringify(s), txt: b.textContent, over: b.classList.contains("step-over"), other: document.querySelector('.step-info[data-v="st2"]').classList.contains("chip"), info: Plane.stepInfo(s[0]) }; }, I.id);
    ok(JSON.parse(a.st)[0].who === "Ana" && JSON.parse(a.st)[0].due === I.past && !("who" in JSON.parse(a.st)[1]), "the dialog saves the assignee and the date on that step only: " + a.st);
    ok(/^Ana · /.test(a.txt) && a.over && !a.other && a.info.overdue, "the button shows both and is marked overdue: " + a.txt);
    ok(await ev(([id, soon]) => { const r = [Plane.setStepDetails(id, "st1", { due: soon }), Plane.setStepDetails(id, "st1", { due: soon }), Plane.setStepDetails(id, "st1", { due: "soon" }), Plane.setStepDetails(id, "nope", { who: "x" })]; renderDrawer(); return r.join() === "true,false,false,false" && S.tasks[id].steps[0].who === "Ana"; }, [I.id, I.soon]) && await ev(() => !document.querySelector(".step-over")), "a later date clears the mark; no change, a bad date and an unknown step are refused");
    await ev(id => { S.tasks[id].steps[1].done = true; Plane.setStepDetails(id, "st2", { due: "2020-01-01" }); renderDrawer(); }, I.id);
    ok(await ev(() => !document.querySelector('.step-info[data-v="st2"]').classList.contains("step-over")), "a done step is not overdue");
    await p.click('.step [data-act="stp-open"][data-v="st2"]'); await p.waitForSelector('[data-act="stp-clear"]', { timeout: 10000 }); await p.click('[data-act="stp-clear"]');
    await p.waitForFunction(() => !document.querySelector('.step-info.chip[data-v="st2"]') && !document.querySelector('form[data-form="stp-save"]'), null, { timeout: 10000 });
    ok(await ev(id => !("due" in S.tasks[id].steps[1]) && !("who" in S.tasks[id].steps[1]), I.id), "Remove both deletes the fields");
    await ev(() => Lazy.load("ttpages")); await p.click('.step [data-act="step-promote"][data-v="st1"]'); await settle(p);
    ok(await ev(([id, soon]) => { const n = all().find(t => t.title === "Book venue"); return !!n && n.assignee === "Ana" && n.due === soon && !S.tasks[id].steps.some(s => s.id === "st1"); }, [I.id, I.soon]), "promoting the step makes a task with its assignee and due date");
  });

  /* IG-17: a comment has a Reply button; a reply is stored with the comment it answers and drawn under it, indented, oldest
     first, in either list order; a reply to a reply joins the same thread; when the answered comment is deleted the reply
     stays as a comment of its own. */
  await T("IG-17", async ({ p, ev, ok }) => {
    const I = await ev(() => { const t = createTask({ title: "Thread me", status: "next" }); t.comments = [{ id: "c1", text: "First point", at: 1000 }, { id: "c2", text: "Second point", at: 2000 }]; saveTask(t); S.ui.cmtNewest = false; openDrawer(t.id); return t.id; });
    await p.waitForSelector('.cmt [data-act="cmr-open"][data-v="c2"]', { timeout: 10000 });
    await p.click('.cmt [data-act="cmr-open"][data-v="c1"]'); await p.waitForSelector("#cmr-text", { timeout: 10000 });
    ok(await ev(() => document.activeElement.id === "cmr-text" && document.querySelector(".cmr-form").previousElementSibling.querySelector('[data-act="cmt-del"]').dataset.v === "c1"), "Reply opens a field under that comment, with the focus in it");
    await p.fill("#cmr-text", "Reply to the first"); await p.click('[data-act="cmr-post"]'); await p.waitForSelector(".cmt.cmt-reply", { timeout: 10000 });
    const order = () => ev(() => [...document.querySelectorAll("#drawer .cmt")].filter(el => el.querySelector(".cmt-body")).map(el => (el.classList.contains("cmt-reply") ? ">" : "") + el.querySelector(".cmt-body").textContent.trim()).join("|"));
    const a = await ev(id => { const c = S.tasks[id].comments; return { n: c.length, re: c[2].re, form: !!document.getElementById("cmr-text"), btns: document.querySelectorAll(".cmr-btn").length }; }, I);
    ok(a.n === 3 && a.re === "c1" && !a.form && a.btns === 2 && await order() === "First point|>Reply to the first|Second point", "the reply is stored with the comment it answers and drawn under it; replies have no Reply button: " + await order());
    await ev(id => { const r = S.tasks[id].comments[2]; const n = Plane.replyTo(id, r.id, "And another"); S.ui.cmtNewest = true; renderDrawer(); return n.re; }, I); await settle(p);
    ok(await ev(id => S.tasks[id].comments[3].re === "c1", I) && await order() === "Second point|First point|>Reply to the first|>And another", "a reply to a reply joins the same thread; newest first keeps replies under their comment, oldest first: " + await order());
    ok(await ev(id => [Plane.replyTo(id, "c1", "   "), Plane.replyTo(id, "nope", "x"), Plane.replyTo("nope", "c1", "x")].every(x => x === null) && Plane.commentThreads(S.tasks[id]).map(th => th.c.id + ":" + th.replies.length).join() === "c1:2,c2:0", I), "empty text, an unknown comment and an unknown task are refused; the threads list");
    await ev(id => { const t = S.tasks[id]; t.comments = t.comments.filter(c => c.id !== "c1"); saveTask(t); S.ui.cmtNewest = false; renderDrawer(); }, I); await settle(p);
    ok(await order() === "Second point|Reply to the first|And another" && await ev(() => document.querySelectorAll(".cmr-btn").length === 3), "when the answered comment is deleted its replies stay as comments of their own: " + await order());
  });

  /* IG-18: the task menu's lazy items keep one order whichever Lazy group loads first: start-up items first, then the lazy
     ones by their `at` (agendas, merge, approvals), also when a group's item is pushed again after the others. */
  await T("IG-18", async ({ ev, ok }) => {
    const r = await ev(async () => {
      await Promise.all(["agendas", "planepages"].map(g => Lazy.load(g)));
      const ats = () => TASK_MENU.map(e => e.at || 0).join(), t = createTask({ title: "Menu order", status: "next" }), labels = () => taskMenuExtrasHTML(t, (cm, label) => "[" + cm + "]").match(/\[(agd-pick|mg-merge|apv-ask)\]/g).join("");
      const first = ats(), l1 = labels(), i = TASK_MENU.findIndex(e => e.at === 10), agd = TASK_MENU.splice(i, 1)[0];
      TASK_MENU.push(agd); const late = labels(); TASK_MENU.sort((a, b) => (a.at || 0) - (b.at || 0)); // what a late-loading group's file does after its push
      return { first, l1, late, again: labels(), lazy: TASK_MENU.filter(e => e.at).length };
    });
    ok(/^(0,)+10,20,30$/.test(r.first) && r.lazy === 3, "start-up items first, then the lazy ones by their position: " + r.first);
    ok(r.l1 === "[agd-pick][mg-merge][apv-ask]" && r.late === "[mg-merge][apv-ask][agd-pick]" && r.again === r.l1, "an item pushed after the others goes back to its place once its file sorts the list: " + r.l1);
  });

  /* IG-19: a Form view question can be shown only when an earlier answer matches. The editor's Logic block sets the rule;
     in the form the question is hidden and disabled until the answer matches, a question that depends on a hidden one
     stays hidden, and a hidden question's answer is not sent. */
  await T("IG-19", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("database"); const p = createProject({ name: "Requests" }), pr = S.projects[p.id];
      const kind = AFDB.addField(pr, "Kind", "select"), cost = AFDB.addField(pr, "Cost", "number"), rush = AFDB.addField(pr, "Rush", "checkbox"), why = AFDB.addField(pr, "Why rush", "text");
      pr.fields.find(f => f.id === kind.id).options = [{ id: "o1", name: "Purchase", color: "#2a78d6" }, { id: "o2", name: "Question", color: "#eb6834" }];
      const v = ProjectUI.makeView("Ask", "form", ""); v.form = { fields: ["cf:" + kind.id, "cf:" + cost.id, "cf:" + rush.id, "cf:" + why.id] }; pr.views.push(v); pr.viewId = v.id; saveProject(pr); go("project-" + p.id);
      return { pid: p.id, vid: v.id, kind: "cf:" + kind.id, cost: "cf:" + cost.id, rush: "cf:" + rush.id, why: "cf:" + why.id, costId: cost.id, whyId: why.id };
    });
    await p.waitForSelector("#viewBody form[data-afd-form]", { timeout: 10000 });
    await p.click('#viewBody [data-act="afd-form-edit"]'); await p.waitForSelector("#viewBody .afl-box .afl-row", { timeout: 10000 });
    ok(await ev(I => [...document.querySelectorAll(".afl-row")].map(r => r.dataset.afl).join() === [I.cost, I.rush, I.why].join() && !document.querySelector('[data-act-change="afl-is"]') && document.querySelectorAll('.afl-row[data-afl="' + I.cost + '"] option').length === 2, I), "the editor lists each question after the first, with only earlier questions to choose from");
    await p.selectOption(`.afl-row[data-afl="${I.cost}"] select`, I.kind); await p.waitForSelector(`.afl-row[data-afl="${I.cost}"] [data-act-change="afl-is"]`, { timeout: 10000 });
    await p.fill(`.afl-row[data-afl="${I.cost}"] [data-act-change="afl-is"]`, "purchase"); await p.dispatchEvent(`.afl-row[data-afl="${I.cost}"] [data-act-change="afl-is"]`, "change"); await settle(p);
    await p.selectOption(`.afl-row[data-afl="${I.why}"] select`, I.rush); await settle(p);
    ok(await ev(I => JSON.stringify(S.projects[I.pid].views.find(v => v.id === I.vid).form.rules) === JSON.stringify({ [I.cost]: { when: I.kind, is: "purchase" }, [I.why]: { when: I.rush, is: "" } }), I), "the rules are saved on the view");
    await p.click('#viewBody [data-act="afd-form-edit"]'); await p.waitForSelector("#viewBody form[data-afd-form]", { timeout: 10000 });
    const state = () => ev(I => [I.kind, I.cost, I.rush, I.why].map(k => { const f = document.querySelector('#viewBody [name="' + k + '"]'); return f.closest(".afd-q").hidden || f.disabled ? "-" : "+"; }).join(""), I);
    ok(await state() === "+-+-", "at first the questions with a rule are hidden and disabled: " + await state());
    await p.selectOption(`#viewBody [name="${I.kind}"]`, "o1"); const s1 = await state(); await p.check(`#viewBody [name="${I.rush}"]`); const s2 = await state();
    ok(s1 === "+++-" && s2 === "++++", "choosing Purchase shows Cost; ticking Rush shows Why rush: " + s1 + " " + s2);
    await p.fill(`#viewBody [name="${I.cost}"]`, "250"); await p.fill(`#viewBody [name="${I.why}"]`, "Event on Friday"); await p.selectOption(`#viewBody [name="${I.kind}"]`, "o2");
    ok(await state() === "+-++", "another choice hides Cost again: " + await state());
    await p.fill('#viewBody [name="__title"]', "New chairs"); await p.click('#viewBody form[data-form="afd-form-submit"] button.primary'); await p.waitForSelector("#viewBody .afd-form-done", { timeout: 10000 });
    ok(await ev(I => { const t = all().find(x => x.title === "New chairs"), cf = (t && t.custom) || (t && t.cf) || {}; const flat = JSON.stringify(t); return !!t && /Event on Friday/.test(flat) && !/250/.test(flat); }, I), "the hidden question's answer is not sent; the shown ones are");
    ok(await ev(I => { const L = AFDB.formLogic, keys = [I.kind, I.cost, I.why]; return L.visible(keys, { [I.cost]: { when: I.kind, is: "x" }, [I.why]: { when: I.cost, is: "" } }, { [I.kind]: ["y"], [I.cost]: ["5"] }).join() === I.kind && L.visible(keys, { [I.kind]: { when: I.cost, is: "" } }, { [I.cost]: ["5"] }).join() === [I.cost, I.why].join(); }, I), "a question that depends on a hidden one stays hidden; a rule naming a later question never shows");
  });

  /* IG-20: a Formula property is worked out from other fields of the same row: it can be added in the property manager,
     its formula is typed there, the grid shows the result per task, a bad formula shows its error, and a task with a
     missing value shows nothing. */
  await T("IG-20", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("database"); const p = createProject({ name: "Budget" }), pr = S.projects[p.id];
      const cost = AFDB.addField(pr, "Cost", "number"), qty = AFDB.addField(pr, "Qty", "number"), kind = AFDB.addField(pr, "Kind", "select"), total = AFDB.addField(pr, "Total", "formula");
      pr.fields.find(f => f.id === kind.id).options = [{ id: "o1", name: "Tools", color: "#2a78d6" }]; saveProject(pr);
      const a = createTask({ title: "Drill", status: "next", projectId: p.id, due: "2026-12-31" }), b = createTask({ title: "Paint", status: "next", projectId: p.id });
      a.cf = { [cost.id]: 40, [qty.id]: 3, [kind.id]: "o1" }; saveTask(a); b.cf = { [cost.id]: 12 }; saveTask(b);
      go("project-" + p.id); return { pid: p.id, total: total.id, a: a.id, b: b.id, type: total.type, types: Object.keys(AFDB.PROP_TYPES).includes("formula") };
    });
    ok(I.type === "formula" && I.types, "Formula is a property type a project can add");
    await ev(I => ACT["afd-pm-open"]({ dataset: { v: I.pid } }), I); await p.waitForSelector('#modalWrap [data-act-change="afx-set"]', { timeout: 10000 });
    const set = async v => { await p.fill('#modalWrap [data-act-change="afx-set"]', v); await p.dispatchEvent('#modalWrap [data-act-change="afx-set"]', "change"); await settle(p); };
    await set("{cost} * {Qty}");
    const vals = () => ev(I => { const f = S.projects[I.pid].fields.find(x => x.id === I.total); return [AFDB.formula.value(S.tasks[I.a], f), AFDB.formula.value(S.tasks[I.b], f)]; }, I);
    ok(JSON.stringify(await vals()) === "[120,null]" && await ev(() => !document.querySelector("#modalWrap .afx-err")), "the formula multiplies two properties (names without case); a task missing one shows nothing: " + JSON.stringify(await vals()));
    await ev(() => closeModal()); await settle(p);
    ok(await ev(I => { const td = document.querySelector('#viewBody td[data-r="' + I.a + '"][data-c="cf:' + I.total + '"]'), tb = document.querySelector('#viewBody td[data-r="' + I.b + '"][data-c="cf:' + I.total + '"]'); return !td || (/120/.test(td.textContent) && tb.textContent.trim() === ""); }, I), "the grid shows the result in the formula column");
    await ev(I => ACT["afd-pm-open"]({ dataset: { v: I.pid } }), I); await p.waitForSelector('#modalWrap [data-act-change="afx-set"]', { timeout: 10000 });
    await set('if({Kind} = "tools", round({Cost} * 1.2, 1) & " with tax", "n/a") & " · " & (days({Created}, {Due}) > -9999)');
    ok(JSON.stringify(await vals()) === '["48 with tax · true","n/a · false"]', "text, a choice by its name, if, round and dates work together (a comparison with a missing date is false): " + JSON.stringify(await vals()));
    await set("{Cost} * {Nope}"); const e1 = await ev(() => (document.querySelector("#modalWrap .afx-err") || {}).textContent || "");
    await set("{Cost} * ("); const e2 = await ev(() => (document.querySelector("#modalWrap .afx-err") || {}).textContent || "");
    await set("{Total} + 1"); const e3 = await ev(() => (document.querySelector("#modalWrap .afx-err") || {}).textContent || "");
    ok(/no property named “Nope”/.test(e1) && /ends too soon/.test(e2) && /refers to itself/.test(e3) && JSON.stringify(await vals()) === "[null,null]", "an unknown name, an unfinished formula and a formula that reads itself each show their error, and the cells are empty: " + [e1, e2, e3].join(" | "));
    await set('alert(1)'); const e4 = await ev(() => (document.querySelector("#modalWrap .afx-err") || {}).textContent || "");
    ok(/no function named “alert”/.test(e4), "only the listed functions exist; nothing is run as code: " + e4);
    await ev(() => closeModal());
  });

  /* IG-21: a module can be released. Its page has a Release block: Mark as released sets today's date, the notes list
     the finished tasks (by work item type when they have one) and the open ones under "Not finished", and Undo clears it. */
  await T("IG-21", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages");
      const mod = { id: "rel" + newId(), name: "Version 2.0", status: "in-progress", description: "Second big release.", start: null, target: "2027-01-15", projectId: null, members: [], links: [] };
      (S.settings.modules = S.settings.modules || []).push(mod); saveSettings();
      const mk = (title, status, extra) => { const t = createTask({ title, status }); Object.assign(t, { modules: [mod.id] }, extra || {}); saveTask(t); if (status === "done") completeTask(t.id); return t.id; };
      mk("Export as PDF", "done"); mk("Dark theme", "done"); mk("Offline maps", "next"); const gone = mk("Dropped idea", "next"); trashTask(gone);
      go("module-" + mod.id); return { id: mod.id };
    });
    await p.waitForSelector("#viewBody .plr-box", { timeout: 10000 });
    const box = () => ev(() => document.querySelector("#viewBody .plr-box").innerText.replace(/\s+/g, " "));
    ok(/Not released yet/.test(await box()) && /2 of 3 tasks finished/.test(await box()) && /1 tasks are not finished/.test(await box()) && await ev(() => document.querySelectorAll("#viewBody .plr-box").length === 1), "a module page has one Release block with its state and counts (a task in Trash is not counted): " + await box());
    await p.click('#viewBody [data-act="plr-release"]'); await p.waitForSelector('#viewBody [data-act="plr-undo"]', { timeout: 10000 });
    ok(await ev(I => S.settings.modules.find(m => m.id === I.id).releasedAt === today(), I) && /Released on/.test(await box()), "Mark as released keeps today's date on the module: " + await box());
    await p.click('#viewBody [data-act="plr-notes"]'); await p.waitForSelector("#modalWrap #plr-text", { timeout: 10000 });
    const notes = await ev(() => document.getElementById("plr-text").value);
    ok(/^# Version 2\.0\n\nReleased on \d{4}-\d\d-\d\d\n\nSecond big release\.\n\n## Completed\n\n- Dark theme\n- Export as PDF\n\n## Not finished\n\n- Offline maps\n$/.test(notes) && !/Dropped/.test(notes), "the notes list finished tasks, then the open ones: " + JSON.stringify(notes));
    ok(await ev(() => !!document.querySelector('#modalWrap [data-act="plr-copy"]')), "the notes dialog has a Copy button");
    await ev(() => closeModal()); await p.click('#viewBody [data-act="plr-undo"]'); await p.waitForSelector('#viewBody [data-act="plr-release"]', { timeout: 10000 });
    ok(await ev(I => S.settings.modules.find(m => m.id === I.id).releasedAt === null, I), "Undo release clears the date");
  });

  /* IG-22: workflow rules. A project can stop tasks moving from one state to another and can ask for a comment on a
     move into a state: a refused move changes nothing, the panel greys the refused state out, and a move that needs a
     comment happens once the comment is written. */
  await T("IG-22", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages"); const pr = createProject({ name: "Ruled" }); Plane.enableStates(S.projects[pr.id]);
      const st = Plane.sortStates(S.projects[pr.id].states), a = st.find(s => s.group === "unstarted"), b = st.find(s => s.group === "started"), c = st.find(s => s.group === "completed");
      const t = createTask({ title: "Ship it", status: "next", projectId: pr.id }); Plane.setTaskState(t.id, a.id);
      ACT["plf-allow"]({ dataset: { pid: pr.id, v: a.id, x: c.id }, checked: false });
      return { pid: pr.id, id: t.id, a: a.id, b: b.id, c: c.id, cName: c.name };
    });
    const state = () => ev(I => S.tasks[I.id].state, I);
    ok(await ev(I => { const pr = S.projects[I.pid]; return !Plane.flowAllows(pr, I.a, I.c) && Plane.flowAllows(pr, I.a, I.b) && Plane.flowAllows(pr, I.b, I.c) && /data-x="[^"]*"\s*aria-label/.test(Plane.psSections.map(f => f(pr)).join("")) && Plane.psSections.map(f => f(pr)).join("").includes("plf-ps"); }, I), "project settings have a Workflow rules section, and unticking one pair refuses only that move");
    await ev(I => Plane.setTaskState(I.id, I.c), I); await settle(p);
    ok(await state() === I.a && await ev(I => !isDoneStatus(S.tasks[I.id]), I), "a refused move changes nothing");
    await ev(I => openDrawer(I.id), I); await p.waitForSelector("#pl-d-state", { timeout: 10000 });
    ok(await p.waitForFunction(I => { const o = [...document.querySelectorAll("#pl-d-state option")]; return o.find(x => x.value === I.c).disabled && !o.find(x => x.value === I.b).disabled; }, I, { timeout: 10000 }).then(() => true, () => false), "the panel's State list greys out the refused state only");
    await p.selectOption("#pl-d-state", I.b); await p.waitForFunction(I => S.tasks[I.id].state === I.b, I, { timeout: 10000 });
    ok(await state() === I.b, "an allowed move still works from the panel");
    await ev(I => { ACT["plf-note"]({ dataset: { pid: I.pid, v: I.c }, checked: true }); Plane.setTaskState(I.id, I.c); }, I);
    await p.waitForSelector('#modalWrap form[data-form="plf-move"]', { timeout: 10000 });
    ok(await state() === I.b, "a move that needs a comment waits for it");
    await p.fill('#modalWrap form[data-form="plf-move"] textarea', "Checked by QA"); await p.click('#modalWrap form[data-form="plf-move"] button.primary');
    await p.waitForFunction(I => S.tasks[I.id].state === I.c, I, { timeout: 10000 });
    ok(await ev(I => { const t = S.tasks[I.id]; return isDoneStatus(t) && (t.comments || []).some(c => c.text === "Checked by QA") && document.getElementById("modalWrap").hidden; }, I), "with the comment written the task moves, and the comment is on the task");
  });

  /* IG-23: a baseline on a project's Gantt. Set baseline keeps each task's planned dates; after a task moves, the
     Gantt draws the planned dates as a strip under the bar and the difference in days after it; Clear removes both. */
  await T("IG-23", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages"); await Lazy.load("gantt"); const pr = createProject({ name: "Planned" }), P0 = S.projects[pr.id];
      const d = k => addDays(today(), k), mk = (title, s, e) => { const t = createTask({ title, status: "next", projectId: pr.id }); updateTask(t.id, { start: s, end: e }); return t.id; };
      const a = mk("Dig", d(1), d(3)), b = mk("Pour", d(4), d(5));
      go("project-" + pr.id); return { pid: pr.id, a, b };
    });
    await p.waitForSelector('#projHead [data-act="pj-view"]', { timeout: 10000 });
    const tab = await ev(I => (S.projects[I.pid].views.find(v => /gantt/i.test([v.kind, v.type, v.name].join(" "))) || {}).id, I);
    await p.click('#projHead [data-act="pj-view"][data-v="' + tab + '"]');
    await p.waitForSelector("#viewBody .g-ctl .plb-ctl", { timeout: 10000 });
    ok(await ev(() => !!document.querySelector('#viewBody [data-act="plb-set"]') && !document.querySelector("#viewBody .g-base") && !document.querySelector('#viewBody [data-act="plb-clear"]')), "the Gantt's toolbar offers Set baseline; without one there are no strips");
    await p.click('#viewBody [data-act="plb-set"]'); await p.waitForSelector("#viewBody .g-base", { timeout: 10000 });
    ok(await ev(I => { const b = S.projects[I.pid].baseline; return b.at === today() && Object.keys(b.dates).length === 2 && document.querySelectorAll("#viewBody .g-base").length === 2 && !document.querySelector("#viewBody .g-drift"); }, I), "Set baseline keeps both tasks' dates and draws a strip under each bar, with no difference yet");
    await ev(I => { const t = S.tasks[I.b]; updateTask(I.b, { start: addDays(t.start, 2), end: addDays(t.end, 3) }); renderBody(); }, I);
    await p.waitForSelector("#viewBody .g-drift.late", { timeout: 10000 });
    const g = await ev(I => { const bar = document.querySelector('#viewBody [data-gbar="' + I.b + '"]'), base = document.querySelector('#viewBody [data-gbase="' + I.b + '"]'), dr = document.querySelector('#viewBody [data-gdrift="' + I.b + '"]');
      return { shift: parseFloat(bar.style.left) - parseFloat(base.style.left), baseW: parseFloat(base.style.width), drift: dr.textContent, info: document.querySelector("#viewBody .plb-info").textContent, others: document.querySelectorAll("#viewBody .g-drift").length, d: Plane.baselineDrift(S.projects[I.pid].baseline, S.tasks[I.b]) }; }, I);
    ok(g.shift === 60 && g.baseW === 60 && g.drift === "+3" && g.others === 1 && /1 later, 0 earlier/.test(g.info) && g.d.start === 2 && g.d.end === 3, "a task moved later keeps its strip at the planned days and shows +3; the toolbar counts it: " + JSON.stringify(g));
    await p.click('#viewBody [data-act="plb-clear"]'); await p.waitForFunction(() => !document.querySelector("#viewBody .g-base"), null, { timeout: 10000 });
    ok(await ev(I => S.projects[I.pid].baseline === null && !!document.querySelector('#viewBody [data-act="plb-set"]'), I), "Clear baseline removes the strips and the baseline");
  });

  /* IG-24: critical path on a project's Gantt. With the tick box on, the chain of linked tasks that sets the project's
     last day is outlined, and a task that could slip shows a dashed line as long as its slack. */
  await T("IG-24", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages"); await Lazy.load("gantt"); const pr = createProject({ name: "Chain" });
      const d = k => addDays(today(), k), mk = (title, s, e) => { const t = createTask({ title, status: "next", projectId: pr.id }); updateTask(t.id, { start: s, end: e }); return t.id; };
      const a = mk("Design", d(1), d(2)), b = mk("Build", d(3), d(6)), c = mk("Docs", d(1), d(2)), e = mk("Ship", d(7), d(8));
      relateTasks(a, b, "precedes"); relateTasks(b, e, "precedes"); relateTasks(c, e, "precedes");
      go("project-" + pr.id); return { pid: pr.id, a, b, c, e };
    });
    await p.waitForSelector('#projHead [data-act="pj-view"]', { timeout: 10000 });
    const tab = await ev(I => (S.projects[I.pid].views.find(v => /gantt/i.test([v.kind, v.type, v.name].join(" "))) || {}).id, I);
    await p.click('#projHead [data-act="pj-view"][data-v="' + tab + '"]'); await p.waitForSelector("#viewBody .g-ctl .plc-ctl", { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#viewBody .g-crit") && !document.querySelector("#viewBody .g-slack") && !document.querySelector('#viewBody [data-act-change="plc-on"]').checked), "the Gantt's toolbar has a Critical path box, off at first, with no marks");
    await p.check('#viewBody [data-act-change="plc-on"]'); await p.waitForSelector("#viewBody .g-crit", { timeout: 10000 });
    const g = await ev(I => { const crit = [...document.querySelectorAll("#viewBody .g-bar.g-crit")].map(x => x.dataset.gbar), sl = [...document.querySelectorAll("#viewBody .g-slack")].map(x => [x.dataset.gslack, parseFloat(x.style.width)]);
      return { crit: [I.a, I.b, I.e].every(id => crit.includes(id)) && crit.length === 3, sl: sl.length === 1 && sl[0][0] === I.c && sl[0][1] === 120, tip: document.querySelector('#viewBody [data-gbar="' + I.c + '"]').title, cp: Plane.criticalPath(all().filter(t => t.projectId === I.pid)).slack[I.c] }; }, I);
    ok(g.crit && g.sl && /^Slack: 4 d/.test(g.tip) && g.cp === 4, "the chain Design → Build → Ship is critical; Docs has 4 days of slack, drawn as a line 4 days long: " + JSON.stringify(g));
    await p.uncheck('#viewBody [data-act-change="plc-on"]'); await p.waitForFunction(() => !document.querySelector("#viewBody .g-crit"), null, { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#viewBody .g-slack")), "unticking the box removes the marks");
  });

  /* IG-25: Gantt handling. Dragging a bar's link handle onto another bar makes the first task precede the second;
     the toolbar saves the Gantt as an SVG image and prints it alone. */
  await T("IG-25", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages"); await Lazy.load("gantt"); const pr = createProject({ name: "Drag <links> & more" });
      const d = k => addDays(today(), k), mk = (title, s, e) => { const t = createTask({ title, status: "next", projectId: pr.id }); updateTask(t.id, { start: s, end: e }); return t.id; };
      const a = mk("Frame", d(1), d(2)), b = mk("Roof", d(4), d(6));
      go("project-" + pr.id); return { pid: pr.id, a, b };
    });
    await p.waitForSelector('#projHead [data-act="pj-view"]', { timeout: 10000 });
    const tab = await ev(I => (S.projects[I.pid].views.find(v => /gantt/i.test([v.kind, v.type, v.name].join(" "))) || {}).id, I);
    await p.click('#projHead [data-act="pj-view"][data-v="' + tab + '"]'); await p.waitForSelector("#viewBody .g-ctl .plg-ctl", { timeout: 10000 });
    ok(await ev(() => document.querySelectorAll("#viewBody .g-bar [data-glink]").length === 2 && !!document.querySelector('#viewBody [data-act="plg-svg"]') && !!document.querySelector('#viewBody [data-act="plg-print"]')), "each bar has a link handle, and the toolbar has Save as image and Print");
    const box = async sel => { const r = await p.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    await p.hover('#viewBody [data-gbar="' + I.a + '"]'); const h = await box('#viewBody [data-gbar="' + I.a + '"] [data-glink]'), to = await box('#viewBody [data-gbar="' + I.b + '"]');
    await p.mouse.move(h.x, h.y); await p.mouse.down(); await p.mouse.move((h.x + to.x) / 2, to.y, { steps: 4 }); await p.mouse.move(to.x, to.y, { steps: 4 });
    ok(await ev(I => document.querySelector('#viewBody [data-gbar="' + I.b + '"]').classList.contains("g-link-to"), I), "while dragging, the bar under the pointer is marked");
    await p.mouse.up(); await p.waitForFunction(I => (S.tasks[I.a].relations || []).some(r => r.taskId === I.b && r.kind === "precedes"), I, { timeout: 10000 });
    ok(await ev(I => (S.tasks[I.b].relations || []).some(r => r.taskId === I.a && r.kind === "follows") && S.tasks[I.a].start === addDays(today(), 1) && document.querySelectorAll("#viewBody .g-arrow").length === 1, I), "dropping on another bar links the two tasks (an arrow is drawn) and moves neither");
    ok(await ev(I => Plane.ganttLink(I.a, I.b) === false && (S.tasks[I.a].relations || []).length === 1, I), "linking the same two tasks again changes nothing");
    const svg = await ev(I => Plane.ganttSVG(Plane.ganttModel(document.getElementById("viewBody"), S.projects[I.pid].name)), I);
    ok(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svg) && /<title>Drag &lt;links&gt; &amp; more<\/title>/.test(svg) && />Frame<\/text>/.test(svg) && />Roof<\/text>/.test(svg) && (svg.match(/<rect x=/g) || []).length === 2 && !/<script|onload=/i.test(svg), "the image is an SVG with a row per task and a bar each, the title escaped");
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }).catch(() => null), p.click('#viewBody [data-act="plg-svg"]')]);
    ok(!dl || /-gantt\.svg$/.test(dl.suggestedFilename()), "Save as image downloads a .svg file" + (dl ? ": " + dl.suggestedFilename() : " (no download event in this browser)"));
    await ev(() => { window.__printed = 0; window.print = () => { window.__printed = document.body.classList.contains("plg-printing") ? 1 : -1; }; });
    await p.click('#viewBody [data-act="plg-print"]');
    ok(await ev(() => window.__printed === 1) && await p.waitForFunction(() => !document.body.classList.contains("plg-printing"), null, { timeout: 5000 }).then(() => true, () => false), "Print prints with the Gantt-only page style on, then takes it off");
  });

  /* IG-26: a measurable target on an initiative. The initiative's page has a Target block: a number target shows its
     progress and takes a new current value; a linked-work target follows the done tasks; the Initiatives page shows
     the progress on each card. */
  await T("IG-26", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages"); const pr = createProject({ name: "Sales push" });
      const a = createTask({ title: "Call list", status: "next", projectId: pr.id }), b = createTask({ title: "Follow up", status: "next", projectId: pr.id }); completeTask(a.id); void b;
      const ini = { id: "ini" + newId(), name: "Win ten customers", description: "", status: "active", lead: null, start: null, target: null, projectIds: [pr.id], epicIds: [], createdAt: Date.now() };
      S.settings.initiatives = (S.settings.initiatives || []).concat([ini]); saveSettings(); go("initiative-" + ini.id); return { id: ini.id };
    });
    await p.waitForSelector("#viewBody .plgo-box", { timeout: 10000 });
    ok(await ev(() => /No target yet/.test(document.querySelector("#viewBody .plgo-box").textContent) && document.querySelectorAll("#viewBody .plgo-box").length === 1 && !document.querySelector("#viewBody .plgo-bar")), "an initiative's page has one Target block, empty at first");
    await p.click('#viewBody [data-act="plgo-edit"]'); await p.waitForSelector('#modalWrap form[data-form="plgo"]', { timeout: 10000 });
    await p.fill('#modalWrap [name="to"]', "10"); await p.fill('#modalWrap [name="unit"]', "customers"); await p.click('#modalWrap form[data-form="plgo"] button.primary');
    await p.waitForSelector("#viewBody .plgo-bar", { timeout: 10000 });
    await p.fill("#viewBody .plgo-now", "4"); await p.dispatchEvent("#viewBody .plgo-now", "change");
    await p.waitForFunction(() => /40%/.test(document.querySelector("#viewBody .plgo-pct").textContent), null, { timeout: 10000 });
    const one = await ev(I => ({ g: S.settings.initiatives.find(x => x.id === I.id).goal, text: document.querySelector("#viewBody .plgo-text").textContent, w: document.querySelector("#viewBody .plgo-bar i").style.width, now: document.querySelector("#viewBody .plgo-bar").getAttribute("aria-valuenow") }), I);
    ok(one.g.kind === "number" && one.g.now === 4 && one.g.to === 10 && one.text === "4 customers of 10 customers" && one.w === "40%" && one.now === "40", "a number target shows 4 of 10 as 40%: " + JSON.stringify(one));
    await p.click('#viewBody [data-act="plgo-edit"]'); await p.waitForSelector('#modalWrap form[data-form="plgo"]', { timeout: 10000 });
    await p.selectOption('#modalWrap [name="kind"]', "work"); await p.click('#modalWrap form[data-form="plgo"] button.primary');
    await p.waitForFunction(() => /50%/.test((document.querySelector("#viewBody .plgo-pct") || {}).textContent || ""), null, { timeout: 10000 });
    ok(await ev(() => /1 of 2 linked tasks done/.test(document.querySelector("#viewBody .plgo-text").textContent) && !document.querySelector("#viewBody .plgo-now")), "a linked-work target follows the done tasks of the initiative's projects and has no value to type");
    await ev(() => go("initiatives")); await p.waitForSelector("#viewBody .plt-icard .plgo-line", { timeout: 10000 });
    ok(await ev(I => /Target: 50% · 1 of 2 linked tasks done/.test(document.querySelector('#viewBody .plt-icard[data-route="initiative-' + I.id + '"] .plgo-line').textContent), I), "the Initiatives page shows the target's progress on the card");
    await ev(I => go("initiative-" + I.id), I); await p.waitForSelector('#viewBody [data-act="plgo-remove"]', { timeout: 10000 }); await p.click('#viewBody [data-act="plgo-remove"]');
    await p.waitForFunction(() => /No target yet/.test(document.querySelector("#viewBody .plgo-box").textContent), null, { timeout: 10000 });
    ok(await ev(I => S.settings.initiatives.find(x => x.id === I.id).goal === null, I), "Remove target clears it");
  });

  /* IG-27: the rule builder. A rule made in the dialog shows in project settings as a sentence; creating a task that
     matches runs it; a rule's change fires a second rule (a chain) but never itself again; a change that arrives by
     sync fires nothing; a rule that is switched off does not run. */
  await T("IG-27", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const pr = createProject({ name: "Support desk" }); return { pid: pr.id }; });
    await ev(I => ACT["plru-new"]({ dataset: { pid: I.pid } }), I); await p.waitForSelector('#modalWrap form[data-form="plru"]', { timeout: 10000 });
    await p.fill('#modalWrap [name="name"]', "Triage bugs"); await p.selectOption('#modalWrap [name="on"]', "created");
    await p.selectOption('#modalWrap [name="cf0"]', "title"); await p.selectOption('#modalWrap [name="co0"]', "has"); await p.fill('#modalWrap [name="cv0"]', "bug");
    await p.selectOption('#modalWrap [name="ad0"]', "priority"); await p.fill('#modalWrap [name="av0"]', "3");
    await p.selectOption('#modalWrap [name="ad1"]', "tag"); await p.fill('#modalWrap [name="av1"]', "triage");
    await p.click('#modalWrap form[data-form="plru"] button.primary');
    await p.waitForFunction(I => (S.projects[I.pid].rules || []).length === 1, I, { timeout: 10000 });
    const row = await ev(I => { const pr = S.projects[I.pid], h = Plane.psSections.map(f => f(pr)).join(""); const d = document.createElement("div"); d.innerHTML = h; const r = d.querySelector(".plru-ps [data-plru]"); return { rule: pr.rules[0], text: r ? r.textContent : "", box: !!(r && r.querySelector('input[data-act-change="plru-on"]:checked')) }; }, I);
    ok(row.rule.on === "created" && row.rule.if.length === 1 && row.rule.then.length === 2 && /Triage bugs/.test(row.text) && /When a task is created/.test(row.text) && /Title contains “bug”/.test(row.text) && /Set priority: High, Add tag: triage/.test(row.text) && row.box, "the dialog saves a rule, and project settings show it as a sentence, switched on: " + row.text);
    await ev(I => { const pr = S.projects[I.pid]; pr.rules = pr.rules.concat([
      { id: "r2", name: "Tagged goes to Sam", on: "field", detail: "tags", if: [{ f: "tag", op: "is", v: "triage" }], then: [{ do: "assignee", v: "Sam" }, { do: "comment", v: "Picked up by the triage rule" }], enabled: true },
      { id: "r3", name: "Loop back", on: "field", detail: "assignee", if: [], then: [{ do: "tag", v: "seen" }], enabled: true },
      { id: "r4", name: "Done makes a follow-up", on: "state", detail: "done", if: [], then: [{ do: "create", v: "Tell the customer" }], enabled: true }]); saveProject(pr); }, I);
    const made = await ev(I => ({ bug: createTask({ title: "Login bug on mobile", status: "next", projectId: I.pid }).id, other: createTask({ title: "Write the guide", status: "next", projectId: I.pid }).id }), I);
    await p.waitForFunction(m => (S.tasks[m.bug].tags || []).includes("seen"), made, { timeout: 10000 });
    const t = await ev(m => { const a = S.tasks[m.bug], b = S.tasks[m.other]; return { pri: a.priority, tags: a.tags, who: a.assignee, cm: (a.comments || []).map(c => c.text), runs: (a.activity || []).filter(x => x.field === "rule").map(x => x.to), oPri: b.priority || 0, oTags: b.tags || [], oRuns: (b.activity || []).filter(x => x.field === "rule").length }; }, made);
    ok(t.pri === 3 && t.tags.join() === "triage,seen" && t.who === "Sam" && t.cm.join() === "Picked up by the triage rule", "creating a matching task runs the rule, whose change fires the next rule, three deep: " + JSON.stringify(t));
    ok(t.runs.join("|") === "Triage bugs|Tagged goes to Sam|Loop back" && t.oPri === 0 && !t.oTags.length && t.oRuns === 0, "each rule ran once (no rule twice in a chain), is in the task's activity, and a task that does not match is untouched: " + t.runs.join("|"));
    const before = await ev(I => all().filter(x => x.projectId === I.pid).length, I);
    await ev(m => completeTask(m.other), made);
    await p.waitForFunction(I => all().some(x => x.projectId === I.pid && x.title === "Tell the customer"), I, { timeout: 10000 });
    ok(await ev(a => all().filter(x => x.projectId === a.I.pid).length === a.before + 1, { I, before }), "a state rule creates one follow-up task when a task is done");
    const remote = await ev(async I => { const r = Object.assign({}, createTask({ title: "placeholder", status: "next" }), { title: "Remote bug", projectId: I.pid }); Store.withOrigin("remote", () => Store.put("tasks", r)); Plane.rulesDrain(); const x = S.tasks[r.id]; return { pri: x.priority || 0, tags: x.tags || [] }; }, I);
    ok(remote.pri === 0 && !remote.tags.length, "a change that arrives by sync fires no rule: " + JSON.stringify(remote));
    const off = await ev(async I => { const pr = S.projects[I.pid]; ACT["plru-on"]({ dataset: { pid: I.pid, v: pr.rules[0].id }, checked: false }); const id = createTask({ title: "Another bug", status: "next", projectId: I.pid }).id; Plane.rulesDrain(); return { en: S.projects[I.pid].rules[0].enabled, pri: S.tasks[id].priority || 0 }; }, I);
    ok(off.en === false && off.pri === 0, "a rule that is switched off does not run");
  });

  /* IG-28: billable time. The Worklog page has a weekly Timesheet: tasks by days with hours to edit, row and week
     totals, and the billable amount from the project's rate or the default; a task can be marked not billable; the
     drawer has a Billable choice; the earlier-week button moves the grid. */
  await T("IG-28", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("timetracking"); const pr = createProject({ name: "Client work" }); pr.rate = 80; saveProject(pr); S.settings.billRate = 50; S.settings.billCur = "EUR"; saveSettings();
      const day = SP.weekOf(today(), calWeekStart()), a = createTask({ title: "Design review", status: "next", projectId: pr.id }), b = createTask({ title: "Inbox tidy", status: "next" });
      SP._h.spAddSec(a, day, 5400); saveTask(a); SP._h.spAddSec(b, SP.addDays(day, 1), 3600); saveTask(b); S.ui.billWeek = null; go("worklog"); return { a: a.id, b: b.id, day, pid: pr.id };
    });
    await p.waitForSelector('#viewBody .bill-box tr[data-bill="' + I.a + '"]', { timeout: 10000 });
    const one = await ev(I => { const q = s => document.querySelector("#viewBody .bill-box " + s), row = id => q('tr[data-bill="' + id + '"]'); return { boxes: document.querySelectorAll("#viewBody .bill-box").length, cell: row(I.a).querySelector('.bill-cell[data-v="' + I.day + '"]').value, amtA: row(I.a).querySelector(".bill-amt").textContent, amtB: row(I.b).querySelector(".bill-amt").textContent, total: q(".bill-total").textContent, sum: q(".bill-sum").textContent, first: document.querySelector("#viewBody").firstElementChild.className }; }, I);
    ok(one.boxes === 1 && /bill-box/.test(one.first) && one.cell === "1.5" && one.total === "2.5", "the Worklog page starts with one Timesheet: 1.5 hours in the cell, 2.5 in the week: " + JSON.stringify(one));
    ok(/120/.test(one.amtA) && /50/.test(one.amtB) && /170/.test(one.sum) && /€|EUR/.test(one.sum), "the project's rate (80) and the default rate (50) give 120 + 50 = 170 in the currency: " + one.amtA + " / " + one.amtB + " / " + one.sum);
    await p.fill('#viewBody tr[data-bill="' + I.a + '"] .bill-cell[data-v="' + I.day + '"]', "2"); await p.dispatchEvent('#viewBody tr[data-bill="' + I.a + '"] .bill-cell[data-v="' + I.day + '"]', "change");
    await p.waitForFunction(() => document.querySelector("#viewBody .bill-total").textContent === "3", null, { timeout: 10000 });
    ok(await ev(I => S.tasks[I.a].tsd[I.day] === 7200 && /160/.test(document.querySelector('#viewBody tr[data-bill="' + I.a + '"] .bill-amt').textContent), I), "typing hours in a cell changes the task's tracked time and the amount");
    await p.uncheck('#viewBody tr[data-bill="' + I.b + '"] input[data-act-change="bill-task"]');
    await p.waitForFunction(I => document.querySelector('#viewBody tr[data-bill="' + I.b + '"] .bill-amt').textContent === "–", I, { timeout: 10000 });
    ok(await ev(I => S.tasks[I.b].billable === false && /160/.test(document.querySelector("#viewBody .bill-sum").textContent) && /2 of 3 hours are billable/.test(document.querySelector("#viewBody .bill-note").textContent), I), "a task marked not billable leaves the amount, and the note counts billable hours");
    const csv = await ev(() => SP.timesheetCSV(SP.timesheet(all(), S.projects, S.settings, SP.weekOf(today(), calWeekStart())), "EUR").split("\n"));
    ok(csv.length === 4 && /^"Task";"Project";"Billable";/.test(csv[0]) && csv.some(l => /^"Design review";"Client work";"yes";.*"2";"80";"160";"EUR"$/.test(l)) && /^"Total";.*"3";"";"160";"EUR"$/.test(csv[3]), "the CSV export has a row per task and the totals: " + csv[1]);
    await p.click('#viewBody [data-act="bill-week"][data-v="-7"]'); await p.waitForSelector("#viewBody .bill-empty", { timeout: 10000 });
    ok(await ev(I => S.ui.billWeek === SP.addDays(I.day, -7) && !document.querySelector("#viewBody tr[data-bill]"), I), "the earlier-week button shows the week before, which is empty");
    await ev(I => { S.ui.billWeek = null; openDrawer(I.a); }, I); await p.waitForSelector("#drawer .bill-dr select", { timeout: 10000 });
    ok(await ev(() => /Project default \(billable\)/.test(document.querySelector("#drawer .bill-dr").textContent) && document.querySelectorAll("#drawer .bill-dr").length === 1), "the drawer has a Billable choice that names the project default");
    await p.selectOption("#drawer .bill-dr select", "0"); await p.waitForFunction(I => S.tasks[I.a].billable === false, I, { timeout: 10000 });
    ok(await ev(I => Plane.psSections.map(f => f(S.projects[I.pid])).join("").includes('data-act-change="bill-prate"') && SP.timesheet(all(), S.projects, S.settings, I.day).amount === 0, I), "choosing No in the drawer stops billing the task; project settings carry the hourly rate");
  });

  /* IG-29: subscribe to a saved view. A saved filter's page has a Notify me choice; with "when a task enters", a task
     that comes to match the filter puts one notice in the Notifications inbox that opens the view; the daily summary
     is sent once a day. */
  await T("IG-29", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("filterbuilder"); createTask({ title: "Old urgent thing", status: "next", tags: ["vsubtest"] });
      const f = { id: "vs" + newId(), name: "Urgent work", query: "#vsubtest" }; setSetting("filters", (S.settings.filters || []).concat([f])); go("filter-" + f.id); return { fid: f.id };
    });
    await p.waitForSelector("#viewBody .vsub-bar select", { timeout: 10000 });
    ok(await ev(() => document.querySelectorAll("#viewBody .vsub-bar").length === 1 && document.querySelector("#viewBody .vsub-bar select").value === "" && /Notify me/.test(document.querySelector("#viewBody .vsub-bar").textContent)), "a saved filter's page has one Notify me choice, set to Never");
    await p.selectOption("#viewBody .vsub-bar select", "enter");
    await p.waitForFunction(I => ((S.settings.filters.find(f => f.id === I.fid) || {}).sub || {}).enter === true, I, { timeout: 10000 });
    const seen = await ev(() => { window.__vs = []; document.addEventListener("trellis:notify", e => { if (e.detail && e.detail.kind === "view") window.__vs.push(e.detail); }); return ViewSubs._seen.size; });
    ok(seen === 1 && (await ev(() => window.__vs.length)) === 0, "choosing the view remembers what it holds and notifies of nothing");
    const made = await ev(() => { const a = createTask({ title: "Server is down", status: "next", tags: ["vsubtest"] }); createTask({ title: "Unrelated", status: "next" }); return a.id; });
    await p.waitForFunction(() => window.__vs.length === 1, null, { timeout: 10000 });
    const n = await ev(() => window.__vs[0]);
    ok(n.route === "filter-" + I.fid && n.title === "Urgent work" && n.text === "Entered this view: Server is down", "a task that enters the view sends one notice that names it: " + JSON.stringify(n));
    await ev(() => go("inbox-notifications")); await p.waitForFunction(() => /Urgent work/.test(document.getElementById("viewBody").textContent), null, { timeout: 10000 });
    ok(await ev(() => /Entered this view: Server is down/.test(document.getElementById("viewBody").textContent)), "the notice is in the Notifications inbox");
    await p.click('#viewBody .plw-n-main'); await p.waitForFunction(I => S.route === "filter-" + I.fid, I, { timeout: 10000 });
    ok(true, "opening the notice opens the view");
    await ev(m => updateTask(m, { title: "Server is down again" }), made); await ev(() => ViewSubs.scan());
    ok((await ev(() => window.__vs.length)) === 1, "a task already in the view does not notify again");
    const day = await ev(I => { ACT["vsub-set"]({ value: "both", dataset: { v: I.fid } }); const d = SP.addDays(today(), 1); ViewSubs.daily(today()); const a = window.__vs.length; ViewSubs.daily(d); const b = window.__vs.length; ViewSubs.daily(d); return { a, b, c: window.__vs.length, text: window.__vs[window.__vs.length - 1].text, ran: S.settings.filters.find(f => f.id === I.fid).sub.ran === d }; }, I);
    ok(day.a === 1 && day.b === 2 && day.c === 2 && day.text === "2 tasks in this view today" && day.ran, "the daily summary starts the next day and is sent once: " + JSON.stringify(day));
  });

  /* IG-30: backlog and cycle planning on one screen. A cycle's page has a Plan this cycle button; the panel shows the
     backlog beside the cycle with running task and point totals; the arrow button and dragging move a task across;
     the search narrows the backlog. */
  await T("IG-30", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages"); const pr = createProject({ name: "Sprint board" }), other = createProject({ name: "Elsewhere" });
      const mk = (title, points, extra) => createTask(Object.assign({ title, status: "next", projectId: pr.id, points }, extra)).id;
      const c = { id: "cy" + newId(), name: "Sprint 12", start: today(), end: SP.addDays(today(), 13), projectId: pr.id }; S.settings.cycles = (S.settings.cycles || []).concat([c]); saveSettings();
      const ids = { a: mk("Login form", 3), b: mk("Password reset", 5), c: mk("Audit log", 8), d: mk("Already planned", 2, { cycleId: c.id }) }; createTask({ title: "Other project task", status: "next", projectId: other.id, points: 13 });
      S.ui.plsp = null; go("cycle-" + c.id); return Object.assign({ cid: c.id }, ids);
    });
    // The drag as its events, sent in one step in the page: a mouse drag can lose its start to a re-render that lands between press and move.
    const drag = (from, to) => p.evaluate(([f, t]) => { const src = document.querySelector(f), dst = document.querySelector(t); if (!src || !dst) return false; const dt = new DataTransfer(); src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); return ["dragover", "drop"].map(k => dst.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt }))).every(x => x === false); }, [from, to]);
    await p.waitForSelector("#viewBody .plsp-open", { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#viewBody .plsp-box") && document.querySelectorAll("#viewBody .plsp-open").length === 1), "a cycle's page has one Plan this cycle button and no panel until it is pressed");
    await p.click("#viewBody .plsp-open"); await p.waitForSelector("#viewBody .plsp-box", { timeout: 10000 });
    const tot = () => ev(() => ({ b: document.querySelector('#viewBody [data-plsp-tot="backlog"]').textContent, c: document.querySelector('#viewBody [data-plsp-tot="cycle"]').textContent, rows: [...document.querySelectorAll('#viewBody [data-plsp="backlog"] .plsp-row')].map(r => r.querySelector(".plsp-t").textContent.trim()) }));
    const one = await tot();
    ok(one.b === "Tasks: 3 · Points: 16" && one.c === "Tasks: 1 · Points: 2" && one.rows.join("|") === "Audit log|Login form|Password reset", "the backlog of the cycle's project is beside the cycle, each with its total: " + JSON.stringify(one));
    await p.click('#viewBody [data-plsp="backlog"] [data-act="plsp-move"][data-id="' + I.b + '"]');
    await p.waitForFunction(() => document.querySelector('#viewBody [data-plsp-tot="cycle"]').textContent === "Tasks: 2 · Points: 7", null, { timeout: 10000 });
    ok((await tot()).b === "Tasks: 2 · Points: 11" && await ev(I => S.tasks[I.b].cycleId === I.cid, I), "the arrow adds a task to the cycle and both totals follow");
    ok(await drag('#viewBody .plsp-row[data-id="' + I.c + '"]', '#viewBody [data-plsp="cycle"]') === true, 'the drag events were delivered');
    await p.waitForFunction(I => S.tasks[I.c].cycleId === I.cid, I, { timeout: 10000 });
    ok((await tot()).c === "Tasks: 3 · Points: 15", "dragging a task into the cycle's list adds it");
    ok(await drag('#viewBody .plsp-row[data-id="' + I.d + '"]', '#viewBody [data-plsp="backlog"]') === true, 'the drag events were delivered');
    await p.waitForFunction(I => !S.tasks[I.d].cycleId, I, { timeout: 10000 });
    ok((await tot()).b === "Tasks: 2 · Points: 5", "dragging a task back puts it in the backlog");
    await p.fill("#viewBody .plsp-q", "login"); await p.dispatchEvent("#viewBody .plsp-q", "change");
    await p.waitForFunction(() => document.querySelectorAll('#viewBody [data-plsp="backlog"] .plsp-row').length === 1, null, { timeout: 10000 });
    ok((await tot()).b === "Tasks: 1 · Points: 3", "the search narrows the backlog and its total");
    await p.click('#viewBody [data-act="plsp-open"][data-v=""]'); await p.waitForSelector("#viewBody .plsp-open", { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#viewBody .plsp-box")), "Close planning puts the button back");
  });

  /* IG-31: every comment has a Quote button that opens its thread's reply field with the comment as quoted lines; the
     posted reply shows the quote as a block quote. The reply field keeps saved replies: save one, insert it from the
     list, remove it. */
  await T("IG-31", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); setSetting("savedReplies", []); const t = createTask({ title: "Quote me", status: "next" }); t.comments = [{ id: "q1", text: "Ship on Friday?\nOr Monday.", at: 1000 }, { id: "q2", text: "Friday works", at: 2000, re: "q1" }, { id: "q3", text: "Unrelated", at: 3000 }]; saveTask(t); S.ui.cmtNewest = false; S.ui.cmtReply = null; openDrawer(t.id); return t.id; });
    await p.waitForSelector('.cmt [data-act="cmr-quote"][data-v="q3"]', { timeout: 10000 });
    ok(await ev(() => document.querySelectorAll("#drawer .cmq-btn").length === 3 && !document.getElementById("cmr-text")), "each comment, replies too, has one Quote button");
    await p.click('.cmt [data-act="cmr-quote"][data-v="q2"]'); await p.waitForSelector("#cmr-text", { timeout: 10000 });
    ok(await ev(() => { const ta = document.getElementById("cmr-text"); return ta.value === "> Friday works\n\n" && document.activeElement === ta && ta.selectionStart === ta.value.length && document.querySelector('[data-act="cmr-post"]').dataset.v === "q1" && !document.getElementById("cmr-pick"); }), "Quote on a reply opens the thread's reply field holding the quoted text, the cursor after it; no list while nothing is saved");
    await p.click('.cmt [data-act="cmr-quote"][data-v="q1"]'); await p.waitForFunction(() => document.getElementById("cmr-text").value.includes("> Or Monday."), null, { timeout: 10000 });
    ok(await ev(() => document.getElementById("cmr-text").value === "> Friday works\n\n> Ship on Friday?\n> Or Monday.\n\n"), "a second quote in the same thread is added under what is already written, each line quoted");
    await p.type("#cmr-text", "Friday it is."); await p.click('[data-act="cmr-save"]'); await p.waitForSelector("#cmr-pick", { timeout: 10000 });
    ok(await ev(() => S.settings.savedReplies.length === 1 && document.getElementById("cmr-text").value.endsWith("Friday it is.") && document.querySelectorAll("#cmr-pick option").length === 2), "Save as a saved reply keeps the text, leaves the field as it was and shows the list");
    await p.click('[data-act="cmr-post"]'); await p.waitForFunction(() => !document.getElementById("cmr-text"), null, { timeout: 10000 });
    ok(await ev(id => { const c = S.tasks[id].comments[3], el = [...document.querySelectorAll("#drawer .cmt")].find(x => x.querySelector('[data-act="cmt-del"][data-v="' + c.id + '"]')); return c.re === "q1" && /Friday works/.test(el.querySelector(".cmt-body blockquote").textContent) && /Or Monday/.test([...el.querySelectorAll(".cmt-body blockquote")].pop().textContent) && [...el.querySelector(".cmt-body").children].pop().textContent.trim() === "Friday it is."; }, I), "the posted reply joins the thread and shows the quotes as block quotes above the answer");
    await ev(() => { setSetting("savedReplies", [{ id: "s1", text: "Thanks, looking into it." }]); }); await p.click('.cmt [data-act="cmr-open"][data-v="q3"]'); await p.waitForSelector("#cmr-pick", { timeout: 10000 });
    await p.fill("#cmr-text", "Hello"); await p.selectOption("#cmr-pick", "s1");
    await p.waitForFunction(() => document.getElementById("cmr-text").value === "Hello\nThanks, looking into it.", null, { timeout: 10000 });
    ok(true, "choosing a saved reply adds it to the field on a new line");
    await p.click('[data-act="cmr-forget"]'); await p.waitForFunction(() => !document.getElementById("cmr-pick"), null, { timeout: 10000 });
    ok(await ev(() => S.settings.savedReplies.length === 0 && document.getElementById("cmr-text").value === "Hello\nThanks, looking into it."), "Remove saved reply removes the chosen one and keeps what is written");
    await ev(() => { ACT["cmr-cancel"](); closeDrawer(); });
  });

  /* IG-32: a project's settings have an Assignment section: a default assignee for new tasks, and "assign to me when I
     start it" (which asks for your name while none is set). A task that already has an assignee is left alone. */
  await T("IG-32", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); setSetting("myName", ""); const pr = createProject({ name: "Auto assign" }); go("project-settings-" + pr.id); return pr.id; });
    await p.waitForSelector('#viewBody .plaa-ps [data-act-change="plaa-def"]', { timeout: 10000 });
    ok(await ev(() => document.querySelectorAll("#viewBody .plaa-ps").length === 1 && !document.querySelector("#viewBody .plaa-need") && !document.querySelector('#viewBody [data-act-change="plaa-self"]').checked), "the project's settings have one Assignment section, both choices off");
    await p.fill('#viewBody [data-act-change="plaa-def"]', "Dana"); await p.dispatchEvent('#viewBody [data-act-change="plaa-def"]', "change");
    await p.waitForFunction(id => S.projects[id].defAssignee === "Dana", I, { timeout: 10000 });
    const made = await ev(id => { const a = createTask({ title: "New one", status: "inbox", projectId: id }).id, b = createTask({ title: "Has an owner", status: "inbox", projectId: id, assignee: "Kim" }).id, c = createTask({ title: "No project", status: "inbox" }).id; return { a, b, c }; }, I);
    await p.waitForFunction(m => S.tasks[m.a].assignee === "Dana", made, { timeout: 10000 });
    ok(await ev(m => S.tasks[m.b].assignee === "Kim" && !S.tasks[m.c].assignee && S.tasks[m.a].activity.some(x => x.field === "assignee" && x.to === "Dana" && x.by === "auto"), made), "a new task of the project gets the default assignee, noted in its activity; one with an assignee and one outside the project are left alone");
    await p.fill('#viewBody [data-act-change="plaa-def"]', ""); await p.dispatchEvent('#viewBody [data-act-change="plaa-def"]', "change"); await p.waitForFunction(id => !S.projects[id].defAssignee, I, { timeout: 10000 });
    await p.check('#viewBody [data-act-change="plaa-self"]'); await p.waitForSelector('#viewBody .plaa-need [data-act-change="plaa-me"]', { timeout: 10000 });
    const t = await ev(id => createTask({ title: "Start me", status: "inbox", projectId: id }).id, I);
    await ev(id => { updateTask(id, { status: "next" }); }, t); await ev(() => new Promise(r => requestAnimationFrame(() => r(0))));
    ok(await ev(id => !S.tasks[id].assignee, t), "with no name set, starting a task assigns nobody and the section asks for your name");
    await p.fill('#viewBody [data-act-change="plaa-me"]', "Robin"); await p.dispatchEvent('#viewBody [data-act-change="plaa-me"]', "change");
    await p.waitForFunction(() => S.settings.myName === "Robin" && !document.querySelector("#viewBody .plaa-need"), null, { timeout: 10000 });
    const u = await ev(id => { const a = createTask({ title: "Start me too", status: "inbox", projectId: id }).id, b = createTask({ title: "Someone else's", status: "inbox", projectId: id, assignee: "Kim" }).id; updateTask(a, { status: "next" }); updateTask(b, { status: "next" }); return { a, b }; }, I);
    await p.waitForFunction(m => S.tasks[m.a].assignee === "Robin", u, { timeout: 10000 });
    ok(await ev(m => S.tasks[m.b].assignee === "Kim", u), "once the name is given, starting an unassigned task assigns it to you; an assigned one keeps its assignee");
    await ev(() => { setSetting("myName", ""); });
  });

  /* IG-33: the task panel has a Vote button with the count; pressing it adds your vote and pressing again takes it
     back; a project's list can be sorted by Votes, most first, tasks without votes last. */
  await T("IG-33", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); setSetting("myName", ""); const pr = createProject({ name: "Vote here" });
      const mk = (title, votes) => createTask({ title, status: "next", projectId: pr.id, votes }).id; const ids = { a: mk("Alpha idea", ["Kim"]), b: mk("Bravo idea", ["Kim", "Lee", "Sam"]), c: mk("Charlie idea") }; openDrawer(ids.a); return Object.assign({ pid: pr.id }, ids); });
    await p.waitForSelector("#drawer .plvt-btn", { timeout: 10000 });
    const btn = () => ev(() => { const b = document.querySelector("#drawer .plvt-btn"); return b.textContent.trim() + "|" + b.getAttribute("aria-pressed") + "|" + document.querySelectorAll("#drawer .plvt-btn").length; });
    ok(await btn() === "▲ Votes: 1|false|1", "the task panel has one Vote button with the count: " + await btn());
    await p.click("#drawer .plvt-btn"); await p.waitForFunction(() => document.querySelector("#drawer .plvt-btn").getAttribute("aria-pressed") === "true", null, { timeout: 10000 });
    ok(await btn() === "▲ Votes: 2|true|1" && await ev(I => S.tasks[I.a].votes.join() === "Kim,me", I), "pressing it adds my vote");
    await p.click("#drawer .plvt-btn"); await p.waitForFunction(() => document.querySelector("#drawer .plvt-btn").getAttribute("aria-pressed") === "false", null, { timeout: 10000 });
    ok(await btn() === "▲ Votes: 1|false|1" && await ev(I => S.tasks[I.a].votes.join() === "Kim", I), "pressing it again takes my vote back and leaves the others");
    const sorted = await ev(I => { closeDrawer(); const H = ProjectUI._h, cmp = d => Object.values(S.tasks).filter(t => t.projectId === I.pid).sort(H.cmpBy([[H.LIST_VAL.votes, d]])).map(t => t.title[0]).join("");
      return { desc: cmp("desc"), asc: cmp("asc"), entry: H.SORTS.filter(s => s[0] === "votes").map(s => s[1]).join() }; }, I);
    ok(sorted.desc === "BAC" && sorted.asc === "ABC" && sorted.entry === "Votes", "the sort menu has one Votes entry; most votes first when descending, tasks without votes last either way: " + JSON.stringify(sorted));
  });

  /* IG-34: one task in several projects. The task panel's Also in row adds and removes extra projects; the task then
     shows in that project's list with a chip naming its home project, stays in its home project, and is the same
     record in both; the other project's own task count does not include it. */
  await T("IG-34", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const a = createProject({ name: "Website" }), b = createProject({ name: "Launch" });
      const t = createTask({ title: "Fix login bug", status: "next", projectId: a.id }).id, own = createTask({ title: "Launch party", status: "next", projectId: b.id }).id; go("project-" + b.id); openDrawer(t); return { a: a.id, b: b.id, t, own }; });
    await p.waitForSelector("#drawer .plmh-row .plmh-add", { timeout: 10000 });
    const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title + (r.querySelector(".plmh-home") ? " [" + r.querySelector(".plmh-home").textContent.trim() + "]" : "")).sort().join("|"));
    ok(await rows() === "Launch party" && await ev(I => !document.querySelector("#drawer .plmh-chip") && ![...document.querySelectorAll("#drawer .plmh-add option")].some(o => o.value === I.a), I), "before: the other project lists only its own task; the Also in list does not offer the home project");
    await p.selectOption("#drawer .plmh-add", I.b); await p.waitForSelector("#drawer .plmh-chip", { timeout: 10000 });
    await p.waitForFunction(() => document.querySelectorAll("#viewBody .row[data-id]").length === 2, null, { timeout: 10000 });
    ok(await rows() === "Fix login bug [↗ Website]|Launch party" && await ev(I => S.tasks[I.t].projectId === I.a && S.tasks[I.t].alsoIn.join() === I.b, I), "choosing a project shows the task there too, with a chip naming its home project; its home project is unchanged: " + await rows());
    ok(await ev(I => { const U = ProjectUI, n = k => U.ownerTasks("project", S.projects[k]).map(t => t.title).sort().join(); return n(I.a) === "Fix login bug" && n(I.b) === "Fix login bug,Launch party" && Object.values(S.tasks).filter(t => t.projectId === I.b).length === 1; }, I), "it is one record listed by both projects; the other project still owns one task");
    await ev(I => { completeTask(I.t); }, I); await p.waitForFunction(I => isDoneStatus(S.tasks[I.t]), I, { timeout: 10000 });
    ok(await ev(I => ProjectUI.ownerTasks("project", S.projects[I.b]).filter(isDoneStatus).length === 1, I), "completing it is seen from the other project as well");
    await p.click("#drawer .plmh-chip"); await p.waitForFunction(() => !document.querySelector("#drawer .plmh-chip"), null, { timeout: 10000 });
    ok(await ev(I => S.tasks[I.t].alsoIn.length === 0 && ProjectUI.ownerTasks("project", S.projects[I.b]).length === 1, I), "pressing the chip removes the task from that project only");
    await ev(() => closeDrawer());
  });

  /* IG-35: a tag's details dialog has the switch "A task takes only one tag of this group". With it on, giving a task
     another tag of the group takes the earlier one off; tags outside the group stay; with it off nothing is removed. */
  await T("IG-35", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const t = createTask({ title: "Sized task", status: "next", tags: ["size/small", "urgent"] }).id; createTask({ title: "Holder", status: "next", tags: ["size", "size/large", "mood", "happy", "sad"] });
      OrgWs._h.setTagMeta("happy", { parent: "mood" }); OrgWs._h.setTagMeta("sad", { parent: "mood" }); ACT["ox-tag-details"](null, null, { v: "size" }); return t; });
    await p.waitForSelector('#modalWrap .pltg-one input', { timeout: 10000 });
    ok(await ev(() => document.querySelectorAll("#modalWrap .pltg-one").length === 1 && !document.querySelector("#modalWrap .pltg-one input").checked), "the tag details dialog has one group switch, off");
    await ev(id => { updateTask(id, { tags: ["size/small", "urgent", "size/large"] }); }, I); await ev(() => new Promise(r => requestAnimationFrame(() => r(0))));
    ok(await ev(id => S.tasks[id].tags.join() === "size/small,urgent,size/large", I), "with the switch off a task can carry two tags of the group");
    await p.check("#modalWrap .pltg-one input"); await p.waitForFunction(() => S.settings.tagMeta.size && S.settings.tagMeta.size.one === true, null, { timeout: 10000 });
    await p.click('#modalWrap form[data-form="ox-tag-details"] button.primary'); await p.waitForFunction(() => !document.querySelector('#modalWrap form[data-form="ox-tag-details"]'), null, { timeout: 10000 });
    ok(await ev(() => S.settings.tagMeta.size.one === true), "saving the dialog keeps the switch");
    await ev(id => { updateTask(id, { tags: ["urgent", "size/large", "size/medium"] }); }, I);
    await p.waitForFunction(id => S.tasks[id].tags.join() === "urgent,size/medium", I, { timeout: 10000 });
    ok(true, "with it on, a new tag of the group replaces the earlier one and other tags stay");
    await ev(id => { OrgWs._h.setTagMeta("mood", { one: true }); updateTask(id, { tags: ["urgent", "size/medium", "happy"] }); updateTask(id, { tags: ["urgent", "size/medium", "happy", "sad"] }); }, I);
    await p.waitForFunction(id => S.tasks[id].tags.join() === "urgent,size/medium,sad", I, { timeout: 10000 });
    ok(true, "tags nested under a group by Nest under follow the same rule");
    await ev(() => { OrgWs._h.setTagMeta("size", { one: false }); OrgWs._h.setTagMeta("mood", { one: false }); });
  });

  /* IG-36: the panel of a completed task with a due date says whether it met the date: on time (also when early), or
     late with the number of days; an open task, one without a due date and a cancelled one say nothing. */
  await T("IG-36", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const day = k => SP.addDays(today(), k), at = k => parseYmd(day(k)).getTime() + 12 * 36e5;
      const mk = (title, f) => createTask(Object.assign({ title, status: "done" }, f)).id;
      const ids = { late: mk("Late one", { due: day(-5), completedAt: at(-2) }), ok: mk("On time", { due: day(-2), completedAt: at(-2) }), early: mk("Early", { due: day(3), completedAt: at(-1) }), nodue: mk("No due", { completedAt: at(-1) }), open: createTask({ title: "Open", status: "next", due: day(-9) }).id };
      openDrawer(ids.late); return ids; });
    await p.waitForSelector("#drawer .plot-row", { timeout: 10000 });
    const line = id => ev(async id => { openDrawer(id); await new Promise(r => requestAnimationFrame(() => r(0))); const el = document.querySelector("#drawer .plot-row"); return el ? el.className.replace("sec-row plot-row ", "") + ":" + el.dataset.plot + ":" + el.textContent.trim() : "none"; }, id);
    ok(await line(I.late) === "late:3:Completed late (days after the due date: 3)", "a task done three days after its due date says so: " + await line(I.late));
    ok(await line(I.ok) === "ok:0:Completed on time" && await line(I.early) === "ok:0:Completed on time", "done on the due day or before it: on time");
    ok(await line(I.nodue) === "none" && await line(I.open) === "none", "no due date, or not completed: nothing is shown");
    ok(await ev(I => { const a = Plane.metDue(S.tasks[I.late]), b = Plane.metDue(Object.assign({}, S.tasks[I.late], { cancelled: true })); return a.late === 3 && b === null; }, I), "a cancelled task says nothing");
    await ev(() => closeDrawer());
  });

  /* IG-37: checking a project's repository also reads its commits (network faked): a commit whose message names an
     item key is recorded on that task and shown on its panel as a chip that opens it; a second check adds nothing. */
  await T("IG-37", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); await Lazy.load("planeimport");
      const pj = createProject({ name: "Commit links" }); pj.identifier = "CMT"; pj.prLink = { provider: "github", repo: "acme/web" }; saveProject(pj);
      const a = createTask({ title: "Named by a commit", status: "next", projectId: pj.id }), b = createTask({ title: "Not named", status: "next", projectId: pj.id });
      const sha = c => c.repeat(40), urls = [];
      PLI.fetchImpl = async url => { urls.push(url.replace(/\?.*/, "")); return { ok: true, text: async () => JSON.stringify((/\/commits$/.test(url.replace(/\?.*/, "")) ? [
        { sha: sha("a"), commit: { message: "Fix sign-in (CMT-" + S.tasks[a.id].num + ")\n\nDetails", author: { date: "2026-12-01T10:00:00Z" } }, html_url: "https://github.com/acme/web/commit/" + sha("a") },
        { sha: sha("b"), commit: { message: "cmt-" + S.tasks[a.id].num + ": follow-up <b>x</b>", author: { date: "2026-12-02T10:00:00Z" } }, html_url: "javascript:alert(1)" },
        { sha: sha("c"), commit: { message: "Unrelated OTHER-1" }, html_url: "" }] : []) )}; };
      const r1 = await PLI.runLinks(pj.id), r2 = await PLI.runLinks(pj.id); openDrawer(a.id);
      return { a: a.id, b: b.id, r1, r2, urls: urls.slice(0, 2) }; });
    await p.waitForSelector("#drawer .plcm-dr .plcm-c", { timeout: 10000 });
    ok(I.r1.commits === 2 && I.r1.prs === 0 && I.r2.commits === 0 && I.urls.join() === "https://api.github.com/repos/acme/web/pulls,https://api.github.com/repos/acme/web/commits", "two commits linked on the first check, none again on the second: " + JSON.stringify([I.r1, I.r2, I.urls]));
    const st = await ev(I => ({ a: S.tasks[I.a].commits.map(c => c.id.slice(0, 3) + ":" + c.title + ":" + c.at.slice(0, 10)), b: S.tasks[I.b].commits || null }), I);
    ok(st.a.join("|") === "aaa:Fix sign-in (CMT-1):2026-12-01|bbb:cmt-1: follow-up <b>x</b>:2026-12-02" && st.b === null, "recorded on the named task only, with the message's first line: " + JSON.stringify(st));
    const chips = await ev(() => [...document.querySelectorAll("#drawer .plcm-dr .plcm-c")].map(a => a.getAttribute("href") + " " + a.textContent.trim() + " " + a.rel));
    ok(chips.join("|") === "# bbbbbbb cmt-1: follow-up <b>x</b> noopener|https://github.com/acme/web/commit/" + "a".repeat(40) + " aaaaaaa Fix sign-in (CMT-1) noopener", "the panel shows them newest first; only an http(s) address is a link: " + JSON.stringify(chips));
    ok(await ev(() => !document.querySelector("#drawer .plcm-dr b")), "markup in a commit message is shown as text");
    ok(await ev(I => { openDrawer(I.b); return !document.querySelector("#drawer .plcm-dr"); }, I), "a task no commit names shows no Commits section");
    await ev(() => closeDrawer());
  });

  /* IG-38: a board column's menu sorts the column once, moves all its cards to another column and archives all its
     cards (after a confirmation); the header shows the column's estimate-point total. */
  await T("IG-38", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const pj = createProject({ name: "Column actions" }), v = ProjectUI.makeView("Board", "kanban"); pj.views = (pj.views || []).concat([v]); pj.viewId = v.id; saveProject(pj);
      const mk = (title, f) => createTask(Object.assign({ title, status: "next", projectId: pj.id }, f)).id;
      const ids = [mk("Charlie", { due: "2027-03-03", priority: 1, points: 3 }), mk("alpha", { priority: 4, points: 5 }), mk("Bravo", { due: "2027-01-01", priority: 2 })];
      location.hash = "#project-" + pj.id; return { pid: pj.id, vid: v.id, b: v.buckets.map(b => b.id), ids }; });
    await p.waitForSelector(`#viewBody .kb-col[data-bucket="${I.b[0]}"] .plca-sum`, { timeout: 10000 });
    const col = i => ev(([I, i]) => [...document.querySelectorAll(`#viewBody .kb-col[data-bucket="${I.b[i]}"] [data-kb-card]`)].map(c => S.tasks[c.dataset.kbCard].title).join(), [I, i]);
    ok(await ev(I => document.querySelector(`#viewBody .kb-col[data-bucket="${I.b[0]}"] .plca-sum`).textContent === "Σ 8" && !document.querySelector(`#viewBody .kb-col[data-bucket="${I.b[1]}"] .plca-sum`), I) && await col(0) === "Charlie,alpha,Bravo", "the header shows the column's points total, and none for an empty column");
    const menu = async act => { await p.click(`#viewBody .kb-col[data-bucket="${I.b[0]}"] [data-act="pj-pop"]`); await p.waitForSelector(`#viewBody .kb-col[data-bucket="${I.b[0]}"] .plca-menu ${act}`, { timeout: 10000 }); };
    const sorted = [];
    for (const k of ["title", "due", "priority"]) { await menu(`[data-act="plca-sort"][data-k="${k}"]`); await p.click(`#viewBody .kb-col[data-bucket="${I.b[0]}"] .plca-menu [data-act="plca-sort"][data-k="${k}"]`); await p.waitForFunction(I => !document.querySelector(`#viewBody .kb-col[data-bucket="${I.b[0]}"] .plca-menu`), I, { timeout: 10000 }); sorted.push(await col(0)); }
    ok(sorted.join("|") === "alpha,Bravo,Charlie|Bravo,Charlie,alpha|alpha,Bravo,Charlie", "sorted once by title, by due date (no date last) and by priority (highest first): " + sorted.join("|"));
    await menu('[data-act-change="plca-move"]'); await p.selectOption(`#viewBody .kb-col[data-bucket="${I.b[0]}"] .plca-menu [data-act-change="plca-move"]`, I.b[1]);
    await p.waitForFunction(I => document.querySelectorAll(`#viewBody .kb-col[data-bucket="${I.b[1]}"] [data-kb-card]`).length === 3, I, { timeout: 10000 });
    ok(await col(0) === "" && await col(1) === "alpha,Bravo,Charlie" && await ev(I => document.querySelector(`#viewBody .kb-col[data-bucket="${I.b[1]}"] .plca-sum`).textContent === "Σ 8", I), "all its cards moved to the other column in order, and the total went with them");
    const m1 = `#viewBody .kb-col[data-bucket="${I.b[1]}"]`;
    await p.click(`${m1} [data-act="pj-pop"]`); await p.click(`${m1} .plca-menu [data-act="plca-arch-ask"]`); await p.waitForSelector(`${m1} .plca-menu [data-act="plca-arch"]`, { timeout: 10000 });
    ok(await ev(I => I.ids.every(id => S.tasks[id].status === "next"), I), "the first press only asks");
    await p.click(`${m1} .plca-menu [data-act="plca-arch"]`); await p.waitForFunction(I => I.ids.every(id => S.tasks[id].status === "archived"), I, { timeout: 10000 });
    await p.waitForFunction(m1 => !document.querySelector(m1 + " [data-kb-card]"), m1, { timeout: 10000 });
    ok(true, "confirming archives every card of the column, and the column is empty");
  });

  /* IG-39: the property types Rating, Progress bar and Auto-number can be chosen for a project property; a table
     shows stars, a bar with the percentage and the task's number; typed values are kept within range. */
  await T("IG-39", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("database"); const pj = createProject({ name: "More types" }); const P = S.projects[pj.id];
      const r = AFDB.addField(P, "Stars", "rating"), g = AFDB.addField(P, "Ready", "progress"), n = AFDB.addField(P, "No", "autonumber");
      const v = ProjectUI.makeView("Grid", "table"); v.cols = ["title", "cf:" + r.id, "cf:" + g.id, "cf:" + n.id]; P.views = (P.views || []).concat([v]); P.viewId = v.id; saveProject(P);
      const a = createTask({ title: "First row", status: "next", projectId: pj.id }), b = createTask({ title: "Second row", status: "next", projectId: pj.id });
      const D = PROP_TYPES; AFDB.set(a.id, r, D.rating.parse("4")); AFDB.set(a.id, g, D.progress.parse("140")); AFDB.set(b.id, r, D.rating.parse("9")); AFDB.set(b.id, g, D.progress.parse("37,4"));
      location.hash = "#project-" + pj.id; return { a: a.id, b: b.id, r: r.id, g: g.id, n: n.id, types: [r.type, g.type, n.type] }; });
    await p.waitForSelector("#viewBody .ptm-rate", { timeout: 10000 });
    const st = await ev(I => ({ cf: [S.tasks[I.a].cf, S.tasks[I.b].cf].map(c => c[I.r] + "/" + c[I.g]), stars: [...document.querySelectorAll("#viewBody .ptm-rate")].map(e => e.getAttribute("aria-label") + ":" + e.textContent), bars: [...document.querySelectorAll("#viewBody .ptm-prog")].map(e => e.querySelector("[role=progressbar]").getAttribute("aria-valuenow") + ":" + e.querySelector("i").style.width + ":" + e.textContent) }), I);
    ok(I.types.join() === "rating,progress,autonumber" && st.cf.join() === "4/100,5/37", "the three types can be added, and typed values stay within 1 to 5 and 0 to 100: " + JSON.stringify(st.cf));
    ok(st.stars.join("|") === "4 of 5:★★★★★|5 of 5:★★★★★" && st.bars.join("|") === "100:100%:100%|37:37%:37%", "the table shows stars and a bar with the percentage: " + JSON.stringify([st.stars, st.bars]));
    const nums = await ev(I => { const f = S.tasks[I.a] && AFDB.fieldsOf(S.projects[S.tasks[I.a].projectId]).find(x => x.id === I.n); AFDB.set(I.a, f, 99); return [AFDB.getV(S.tasks[I.a], f), AFDB.getV(S.tasks[I.b], f), S.tasks[I.a].num, (S.tasks[I.a].cf || {})[I.n] === undefined]; }, I);
    ok(nums[0] === nums[2] && nums[1] === nums[0] + 1 && nums[3], "Auto-number is the task's number in its project and cannot be set: " + JSON.stringify(nums));
    ok(await ev(() => ["rating", "progress", "autonumber"].every(k => PROP_TYPES[k] && typeof AFDB.typeLabel(k) === "string" && AFDB.typeLabel(k) !== k)) && await ev(I => { const f = AFDB.fieldsOf(S.projects[S.tasks[I.a].projectId]).find(x => x.id === I.r); AFDB.set(I.a, f, PROP_TYPES.rating.parse("0")); return (S.tasks[I.a].cf || {})[I.r] === undefined; }, I), "each type has a name in the type list, and a rating of 0 clears the value");
  });

  /* IG-40: Settings → Import has a ClickUp card; picking a ClickUp CSV export shows the preview, and importing it makes
     a project per list with the statuses as sections, the tasks with their fields and the subtask link; importing the
     same file again adds nothing. */
  await T("IG-40", async ({ p, ev, ok }) => {
    const csv = ["Task ID,Task Name,Task Content,Status,Due Date,Parent ID,Assignees,Tags,Priority,List Name,Time Estimated",
      'cu1,Plan the launch,"Agenda, first",in progress,12/24/2026,,"[Kim Lee, Sam Roe]","[launch, Q4]",1,Launch list,5400000',
      "cu2,Book the venue,,to do,,cu1,,,high,Launch list,", "cu3,Send invitations,,complete,,,,,4,Launch list,"].join("\r\n");
    const file = { name: "clickup-export.csv", mimeType: "text/csv", buffer: Buffer.from(csv) }, input = '#viewBody input[data-act-change="io-import-clickup"]';
    await ev(() => { location.hash = "#settings/import"; }); await p.waitForSelector(input, { state: "attached", timeout: 15000 });
    ok(await ev(() => [...document.querySelectorAll("#viewBody .io-imp b")].some(b => b.textContent === "ClickUp")), "Settings → Import has a ClickUp card");
    await p.setInputFiles(input, file); await p.waitForSelector('#modalWrap [data-act="io-apply"]', { timeout: 15000 });
    ok(/ClickUp/.test(await p.locator("#modalWrap").innerText()), "the preview names the source");
    await p.click('#modalWrap [data-act="io-apply"]'); await p.waitForFunction(() => Object.values(S.tasks).filter(t => !t.deletedAt && t.ext && t.ext.system === "clickup").length === 3, null, { timeout: 15000 });
    const st = await ev(() => { const ts = Object.values(S.tasks).filter(t => !t.deletedAt && t.ext && t.ext.system === "clickup").sort((a, b) => a.ext.id.localeCompare(b.ext.id)), pj = S.projects[ts[0].projectId], sec = id => ((pj.sections || []).find(x => x.id === id) || {}).title || "";
      return { pj: pj.name, same: ts.every(t => t.projectId === pj.id), rows: ts.map(t => [t.title, t.status, sec(t.sectionId), String(t.due || "").slice(0, 10), t.priority, (t.tags || []).join("+"), t.assignee || "", t.estimate || 0].join("|")), notes: ts[0].notes, kid: JSON.stringify(ts[1].relations || ts[1].parentId || "").includes(ts[0].id) }; });
    ok(st.pj === "Launch list" && st.same && st.rows.join(" ; ") === "Plan the launch|next|in progress|2026-12-24|4|launch+q4|Kim Lee|90 ; Book the venue|next|to do||3|||0 ; Send invitations|done|||1|||0" && st.notes === "Agenda, first" && st.kid, "one project for the list, statuses as sections, fields read, the complete task done: " + JSON.stringify(st));
    await ev(() => { closeModal(); location.hash = "#inbox"; }); await ev(() => { location.hash = "#settings/import"; }); await p.waitForSelector(input, { state: "attached", timeout: 15000 });
    await p.setInputFiles(input, file); await p.waitForSelector('#modalWrap [data-act="io-apply"]', { timeout: 15000 });
    const again = await ev(() => document.querySelector('#modalWrap [data-act="io-apply"]').disabled); if (!again) { await p.click('#modalWrap [data-act="io-apply"]'); await ev(() => new Promise(r => requestAnimationFrame(() => r(0)))); }
    ok(await ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && t.ext && t.ext.system === "clickup").length) === 3, "importing the same file again adds no second copy");
    await ev(() => { closeModal(); });
  });

  /* IG-41: project settings have Details (lead, health, priority) and "Starts after these projects"; a link that would
     close a loop is not offered; the Projects page shows the fields as a table; the Timeline draws a line between the
     projects' bars, marked late when the project starts before the other ends. */
  await T("IG-41", async ({ p, ev, ok, go }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const day = k => SP.addDays(today(), k), mk = (name, s, e) => { const x = createProject({ name }); x.start = day(s); x.due = day(e); saveProject(x); return x.id; };
      const ids = { a: mk("Dep Alpha", 0, 4), b: mk("Dep Bravo", 6, 9), c: mk("Dep Charlie", 2, 8) }; const c = S.projects[ids.c]; c.after = [ids.a]; saveProject(c); return ids; });
    await go("project-settings-" + I.b); await p.waitForSelector('#viewBody .plpl-ps [data-act-change="plpl-after-add"]', { timeout: 10000 });
    await p.fill('#viewBody [data-act-change="plpl-set"][data-k="lead"]', "Kim Lee"); await p.dispatchEvent('#viewBody [data-act-change="plpl-set"][data-k="lead"]', "change");
    await p.waitForFunction(id => S.projects[id].lead === "Kim Lee", I.b, { timeout: 10000 });
    await p.selectOption('#viewBody [data-act-change="plpl-set"][data-k="health"]', "risk"); await p.waitForFunction(id => S.projects[id].health === "risk", I.b, { timeout: 10000 });
    await p.selectOption('#viewBody [data-act-change="plpl-set"][data-k="priority"]', "4"); await p.waitForFunction(id => S.projects[id].priority === 4, I.b, { timeout: 10000 });
    await p.selectOption('#viewBody [data-act-change="plpl-after-add"]', I.a); await p.waitForFunction(I => (S.projects[I.b].after || []).join() === I.a, I, { timeout: 10000 });
    await p.waitForSelector("#viewBody .plpl-ps .plpl-chip", { timeout: 10000 });
    ok(await ev(() => document.querySelector("#viewBody .plpl-ps .plpl-chip").textContent.trim().startsWith("Dep Alpha")), "lead, health, priority and a project to wait for are set in project settings");
    await go("project-settings-" + I.a); await p.waitForSelector("#viewBody .plpl-ps", { timeout: 10000 });
    const offered = await ev(() => [...document.querySelectorAll('#viewBody [data-act-change="plpl-after-add"] option')].map(o => o.textContent));
    ok(!offered.includes("Dep Bravo") && !offered.includes("Dep Charlie") && !offered.includes("Dep Alpha") && await ev(I => Plane.afterLoops(S.projects, I.a, I.b) && !Plane.afterLoops(S.projects, I.b, I.c), I), "a project that already waits for this one is not offered (no loops): " + JSON.stringify(offered.slice(0, 4)));
    await go("projects"); await p.waitForSelector("#viewBody .plpl-bar [data-act=plpl-table]", { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#viewBody .plpl-tbl")), "the Projects page has a Table switch, off at first");
    await p.click("#viewBody .plpl-bar [data-act=plpl-table]"); await p.waitForSelector("#viewBody .plpl-tbl tbody tr", { timeout: 10000 });
    const row = await ev(I => { const tr = document.querySelector(`#viewBody .plpl-tbl [data-plpl-row="${I.b}"]`), all = [...document.querySelectorAll("#viewBody .plpl-tbl tbody tr")]; return { first: all[0] === tr, cells: [...tr.children].map(c => c.textContent.trim()).filter((x, i) => [0, 1, 2, 4, 7].includes(i)), cls: tr.querySelector(".plpl-h").className, bars: document.querySelectorAll("#viewBody .plpl-bar").length }; }, I);
    ok(row.first && row.cells.join("|") === "Dep Bravo|Kim Lee|At risk|0%|Dep Alpha" && row.cls === "plpl-h risk" && row.bars === 1, "the table lists the project first (highest priority) with its lead, health and what it waits for: " + JSON.stringify(row));
    await p.click("#viewBody .plpl-bar [data-act=plpl-table]"); await p.waitForFunction(() => !document.querySelector("#viewBody .plpl-tbl"), null, { timeout: 10000 });
    await go("timeline"); await p.waitForSelector("#viewBody .plpl-deps path", { timeout: 10000 });
    const deps = await ev(I => [...document.querySelectorAll("#viewBody .plpl-deps path")].map(x => (x.dataset.plplDep === I.a + ">" + I.b ? "a>b" : x.dataset.plplDep === I.a + ">" + I.c ? "a>c" : "?") + ":" + (x.classList.contains("late") ? "late" : "ok") + ":" + x.querySelector("title").textContent).sort(), I);
    ok(deps.join(" | ") === "a>b:ok:Dep Bravo starts after Dep Alpha | a>c:late:Dep Charlie starts after Dep Alpha · it starts before that project ends" && await ev(() => document.querySelectorAll("#viewBody .plpl-deps").length === 1), "the Timeline draws both links, the early starter marked late: " + JSON.stringify(deps));
    await ev(I => { Object.values(I).forEach(id => { const x = S.projects[id]; x.after = []; saveProject(x); }); }, I);
  });

  /* IG-42: states per work item type. Project settings list each type with the project's states; a state a type does
     not use is refused when a task of that type is moved there and greyed out in the task panel; another type still
     moves there; a type keeps at least one state. */
  await T("IG-42", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const pr = createProject({ name: "Typed states" }); Plane.enableStates(S.projects[pr.id]);
      const P0 = S.projects[pr.id]; P0.itemTypes = [{ id: "ty-bug", name: "Bug <b>", icon: "🐞", fields: null }, { id: "ty-story", name: "Story", icon: "📖", fields: null }]; saveProject(P0);
      const st = Plane.sortStates(P0.states), a = st.find(s => s.group === "unstarted"), b = st.find(s => s.group === "started"), c = st.find(s => s.group === "completed");
      const bug = createTask({ title: "Crash", status: "next", projectId: pr.id, typeId: "ty-bug" }), story = createTask({ title: "Login", status: "next", projectId: pr.id, typeId: "ty-story" });
      Plane.setTaskState(bug.id, a.id); Plane.setTaskState(story.id, a.id); go("project-settings-" + pr.id); return { pid: pr.id, a: a.id, b: b.id, c: c.id, bName: b.name, bug: bug.id, story: story.id, n: st.length }; });
    await p.waitForSelector('#viewBody .plts-ps [data-plts="ty-bug"]', { timeout: 10000 });
    const sec = await ev(() => ({ rows: document.querySelectorAll("#viewBody .plts-ps [data-plts]").length, boxes: document.querySelectorAll('#viewBody .plts-ps [data-plts="ty-bug"] input:checked').length, name: document.querySelector('#viewBody .plts-ps [data-plts="ty-bug"] .plts-ty').innerHTML.includes("&lt;b&gt;") }));
    ok(sec.rows === 2 && sec.boxes === I.n && sec.name, "project settings list each type with every state ticked, names escaped: " + JSON.stringify(sec));
    await p.uncheck(`#viewBody .plts-ps [data-plts="ty-bug"] input[data-x="${I.b}"]`); await p.waitForFunction(I => (S.projects[I.pid].itemTypes[0].states || []).length === I.n - 1, I, { timeout: 10000 });
    const moved = await ev(I => { Plane.setTaskState(I.bug, I.b); Plane.setTaskState(I.story, I.b); return { bug: S.tasks[I.bug].state === I.a, story: S.tasks[I.story].state === I.b, toast: [...document.querySelectorAll(".toast")].map(x => x.textContent).join("|"), ok: [Plane.typeAllowsState(S.projects[I.pid], "ty-bug", I.b), Plane.typeAllowsState(S.projects[I.pid], "ty-story", I.b), Plane.typeAllowsState(S.projects[I.pid], "epic", I.b)] }; }, I);
    ok(moved.bug && moved.story && moved.toast.includes(I.bName) && moved.ok.join() === "false,true,true", "a Bug can't move to the unticked state, a Story can: " + JSON.stringify(moved));
    await ev(I => openDrawer(I.bug), I); await p.waitForSelector("#pl-d-state", { timeout: 10000 });
    const opts = await ev(I => [...document.querySelectorAll("#pl-d-state option")].filter(o => o.disabled).map(o => o.value).join() === I.b, I);
    ok(opts, "the task panel greys out the state its type does not use");
    await ev(() => closeDrawer()); await ev(I => go("project-settings-" + I.pid), I); await p.waitForSelector('#viewBody .plts-ps [data-plts="ty-story"]', { timeout: 10000 });
    const one = await ev(I => { const pr = S.projects[I.pid], ids = pr.states.map(s => s.id); ids.slice(1).forEach(x => ACT["plts-set"]({ dataset: { pid: I.pid, v: "ty-story", x }, checked: false })); const kept = pr.itemTypes[1].states.join() === ids[0]; ACT["plts-set"]({ dataset: { pid: I.pid, v: "ty-story", x: ids[0] }, checked: false }); const still = pr.itemTypes[1].states.join() === ids[0];
      ids.forEach(x => ACT["plts-set"]({ dataset: { pid: I.pid, v: "ty-story", x }, checked: true })); return { kept, still, all: !("states" in pr.itemTypes[1]) }; }, I);
    ok(one.kept && one.still && one.all, "a type keeps at least one state, and ticking them all again removes its list: " + JSON.stringify(one));
  });

  /* IG-42b: custom priority levels. Settings → Priorities offers "Your own levels": the number of levels (2 to 5) and
     a name for each; the task panel's priority buttons and a task's priority text use them; the other styles are
     unchanged. */
  await T("IG-42b", async ({ p, ev, ok }) => {
    const was = await ev(() => ({ style: S.settings.priorityStyle, names: S.settings.prioNames, built: [prioLabel(4, "todoist"), prioLabel(4, "mindwtr"), prioChoices("todoist").length, prioLabel(3, "custom"), prioChoices("custom").length] }));
    ok(was.built.join() === "P1,Urgent,4,High,6", "with no names set the custom style uses the built-in names: " + was.built.join());
    await ev(() => openSettingsAt("prio")); await p.waitForSelector('#viewBody [data-sec="prio"] select[data-k="priorityStyle"]', { timeout: 10000 });
    await p.selectOption('#viewBody [data-sec="prio"] select[data-k="priorityStyle"]', "custom");
    await p.waitForSelector("#viewBody .fl-prio-names [data-act-change=prio-levels]", { timeout: 10000 });
    await p.selectOption("#viewBody .fl-prio-names [data-act-change=prio-levels]", "3");
    await p.waitForFunction(() => document.querySelectorAll("#viewBody .fl-prio-names [data-act-change=prio-name]").length === 3, null, { timeout: 10000 });
    await p.fill('#viewBody .fl-prio-names [data-act-change=prio-name][data-v="3"]', "Blocker <b>"); await p.dispatchEvent('#viewBody .fl-prio-names [data-act-change=prio-name][data-v="3"]', "change");
    await p.waitForFunction(() => (S.settings.prioNames || [])[3] === "Blocker <b>", null, { timeout: 10000 });
    await p.fill('#viewBody .fl-prio-names [data-act-change=prio-name][data-v="1"]', "   "); await p.dispatchEvent('#viewBody .fl-prio-names [data-act-change=prio-name][data-v="1"]', "change");
    const set = await ev(() => ({ names: S.settings.prioNames.join("|"), choices: prioChoices().map(x => x.join(":")).join("|"), label: [prioLabel(3), prioLabel(1), prioLabel(0), prioLabel(5)].join("|"), field: document.querySelector('#viewBody .fl-prio-names [data-v="3"]').value }));
    ok(set.names === "None|Low|Medium|Blocker <b>" && set.choices === "0:None|1:Low|2:Medium|3:Blocker <b>" && set.label === "Blocker <b>|Low||Do now" && set.field === "Blocker <b>", "three levels with one renamed; an empty name is not saved; a task above the top level keeps the built-in name: " + JSON.stringify(set));
    await ev(() => { const t = createTask({ title: "Custom prio", status: "next", priority: 3 }); openDrawer(t.id); });
    await p.waitForSelector('#drawer [data-act="d-prio"]', { timeout: 10000 });
    const dr = await ev(() => { const b = [...document.querySelectorAll('#drawer [data-act="d-prio"]')]; return { n: b.length, on: (b.find(x => x.classList.contains("on")) || {}).textContent, raw: b.some(x => x.querySelector("b")) }; });
    ok(dr.n === 4 && dr.on.trim() === "Blocker <b>" && !dr.raw, "the task panel offers the custom levels, the name escaped: " + JSON.stringify(dr));
    await ev(w => { closeDrawer(); setSetting("priorityStyle", w.style); setSetting("prioNames", w.names || null); }, was);
    ok(await ev(() => prioLabel(4) !== "" && S.settings.priorityStyle !== "custom"), "the style is put back");
  });

  /* IG-43: response-time targets. Project settings take hours per priority; an open task counts down in its panel,
     turns late once the target has passed (with a chip on its row), and a completed task says whether it met it. */
  await T("IG-43", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const pr = createProject({ name: "Targets" }), H = 3600e3, mk = (title, priority, ago) => { const t = createTask({ title, status: "next", projectId: pr.id, priority }); const x = S.tasks[t.id]; x.createdAt = Date.now() - ago * H; saveTask(x); return t.id; };
      const ids = { pid: pr.id, fresh: mk("Fresh urgent", 4, 1), soon: mk("Nearly out", 4, 7), late: mk("Too late", 4, 30), none: mk("No target", 2, 30), nopri: mk("No priority", 0, 30) }; go("project-settings-" + pr.id); return ids; });
    await p.waitForSelector('#viewBody .plrt-ps [data-act-change="plrt-set"][data-v="4"]', { timeout: 10000 });
    await p.fill('#viewBody .plrt-ps [data-act-change="plrt-set"][data-v="4"]', "8"); await p.dispatchEvent('#viewBody .plrt-ps [data-act-change="plrt-set"][data-v="4"]', "change");
    await p.waitForFunction(id => (S.projects[id].targets || {})[4] === 8, I.pid, { timeout: 10000 });
    const st = await ev(I => { const pr = S.projects[I.pid], f = id => { const r = Plane.targetOf(S.tasks[id], pr, Date.now()); return r ? r.state : "none"; }; return [f(I.fresh), f(I.soon), f(I.late), f(I.none), f(I.nopri)].join(); }, I);
    ok(st === "ok,soon,late,none,none", "eight hours for the top priority: fresh, nearly out, late; other priorities have no target: " + st);
    await ev(I => openDrawer(I.fresh), I); await p.waitForSelector("#drawer .plrt-row.ok", { timeout: 10000 });
    const fresh = await ev(() => document.querySelector("#drawer .plrt-row").textContent);
    ok(/^(6|7)\D.*left to respond$/.test(fresh), "the panel counts down: " + fresh);
    await ev(I => openDrawer(I.late), I); await p.waitForSelector("#drawer .plrt-row.late", { timeout: 10000 });
    const late = await ev(() => document.querySelector("#drawer .plrt-row").textContent);
    ok(/^Response target missed by /.test(late) && /2[12]\D/.test(late), "a late task says by how much: " + late);
    await ev(I => { closeDrawer(); go("project-" + I.pid); }, I); await p.waitForSelector("#viewBody .plrt-chip.late", { timeout: 10000 });
    const chips = await ev(() => [...document.querySelectorAll("#viewBody .plrt-chip")].map(c => c.className.replace("pl-chip plrt-chip ", "")).sort().join());
    ok(chips === "late,soon", "rows show a chip for the late and the nearly-out task only: " + chips);
    await ev(I => { completeTask(I.fresh); completeTask(I.late); }, I);
    const done = await ev(I => [I.fresh, I.late].map(id => Plane.targetOf(S.tasks[id], S.projects[I.pid], Date.now()).state).join(), I);
    await ev(I => openDrawer(I.late), I); await p.waitForSelector("#drawer .plrt-row.missed", { timeout: 10000 });
    ok(done === "met,missed" && /^Done after the response target \(/.test(await ev(() => document.querySelector("#drawer .plrt-row").textContent)), "completed tasks say whether they met the target: " + done);
    await ev(I => { closeDrawer(); ACT["plrt-set"]({ dataset: { pid: I.pid, v: "4" }, value: "" }); }, I);
    ok(await ev(I => !("targets" in S.projects[I.pid]) && Plane.targetOf(S.tasks[I.soon], S.projects[I.pid], Date.now()) === null, I), "clearing the hours removes the target");
  });

  /* IG-44: queries over history. was:<field>=<value> finds a task that had the value once; changed:<field> and
     changed:<field>><date> find changes; the words join the rest of the query; a saved filter lists the matches. */
  await T("IG-44", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("planepages"); const pr = createProject({ name: "History" }); Plane.enableStates(S.projects[pr.id]);
      const st = Plane.sortStates(S.projects[pr.id].states), a = st.find(s => s.group === "unstarted"), b = st.find(s => s.group === "started"), c = st.find(s => s.group === "completed");
      const mk = title => createTask({ title, status: "next", projectId: pr.id }).id, moved = mk("Hist moved twice"), still = mk("Hist never moved"), old = mk("Hist moved long ago");
      Plane.setTaskState(moved, a.id); Plane.setTaskState(moved, b.id); Plane.setTaskState(moved, a.id); updateTask(moved, { assignee: "Dana K" }); updateTask(moved, { assignee: "Lee" });
      Plane.setTaskState(old, b.id); const o = S.tasks[old]; o.activity.forEach(x => { x.at = Date.now() - 40 * 86400e3; }); saveTask(o);
      const ids = q => { const f = compileFilter(q); return Object.values(S.tasks).filter(t => !t.deletedAt && /^Hist /.test(t.title) && f.test(t)).map(t => t.title.slice(5)).sort().join("|") + (f.errors && f.errors.length ? " !" + f.errors.join(";") : ""); };
      return { pid: pr.id, bName: b.name, was: ids(`was:state="${b.name}"`), wasNow: ids(`was:state="${a.name}"`), who: ids('was:assignee="dana k"'), changed: ids("changed:state"), recent: ids("changed:state>7d"), before: ids("changed:state<7d"), day: ids("changed:state>2020-01-01"), and: ids(`was:state="${b.name}" changed:assignee`), none: ids("changed:due"), bad: ids("changed:state>soon"), plain: ids("was:state") === ids("") }; });
    ok(I.was === "moved long ago|moved twice" && I.wasNow === "moved long ago|moved twice" && I.who === "moved twice", "was: finds a task that had the state or the assignee once: " + JSON.stringify([I.was, I.wasNow, I.who]));
    ok(I.changed === "moved long ago|moved twice" && I.recent === "moved twice" && I.before === "moved long ago" && I.day === "moved long ago|moved twice" && I.none === "", "changed: with and without a date: " + JSON.stringify([I.changed, I.recent, I.before, I.day, I.none]));
    ok(I.and === "moved twice" && /!changed:state>soon$/.test(I.bad), "the words join each other with and; a date that can't be read is reported: " + JSON.stringify([I.and, I.bad]));
    await ev(I => { const f = { id: "f-hist", name: "Was in progress", query: `was:state="${I.bName}" changed:state>7d` }; setSetting("filters", (S.settings.filters || []).filter(x => x.id !== f.id).concat([f])); go("filter-f-hist"); }, I);
    await p.waitForFunction(() => [...document.querySelectorAll("#viewBody .task-row, #viewBody [data-task-id], #viewBody .row")].some(r => /Hist moved twice/.test(r.textContent)), null, { timeout: 10000 });
    const shown = await ev(() => { const txt = document.querySelector("#viewBody").textContent; return [/Hist moved twice/.test(txt), /Hist never moved/.test(txt), /Hist moved long ago/.test(txt)].join(); });
    ok(shown === "true,false,false", "a saved filter with the words lists only the task that matches: " + shown);
    await ev(() => { setSetting("filters", (S.settings.filters || []).filter(x => x.id !== "f-hist")); go("inbox"); });
  });

  /* IG-45: comments pinned to a point on an image attachment. The task panel has a comments button on an image's row;
     a click on the picture picks a point, the comment is saved on the attachment with the point in percent, shows as a
     numbered pin and in the list (escaped), and can be deleted. */
  await T("IG-45", async ({ p, ev, ok }) => {
    const id = await ev(async () => { await Lazy.load("planepages"); const c = document.createElement("canvas"); c.width = 200; c.height = 100; const g = c.getContext("2d"); g.fillStyle = "#268"; g.fillRect(0, 0, 200, 100);
      const t = createTask({ title: "Pinned picture", status: "next", attachments: [{ id: "ip-a", name: "shot <b>.png", type: "image/png", size: 300, data: c.toDataURL("image/png"), addedAt: Date.now() }, { id: "ip-b", name: "notes.txt", type: "text/plain", size: 4, data: "data:text/plain,abcd", addedAt: Date.now() }] }); setSetting("myName", "Kim"); openDrawer(t.id); return t.id; });
    await p.waitForSelector("#drawer .plip-open", { timeout: 10000 });
    const btn = await ev(() => ({ n: document.querySelectorAll("#drawer .plip-open").length, txt: document.querySelector("#drawer .plip-open").textContent.trim(), v: document.querySelector("#drawer .plip-open").dataset.v }));
    ok(btn.n === 1 && btn.txt === "💬 0" && btn.v === "ip-a", "only the image's row has the comments button: " + JSON.stringify(btn));
    await p.click("#drawer .plip-open"); await p.waitForSelector("#modalWrap .plip-img", { timeout: 10000 });
    await p.waitForFunction(() => { const i = document.querySelector("#modalWrap .plip-img"); return i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#modalWrap .plip-form") && document.querySelector("#modalWrap h2").innerHTML.includes("&lt;b&gt;")), "the dialog shows the picture, no form until a point is picked, the name escaped");
    const box = await ev(() => { const r = document.querySelector("#modalWrap .plip-img").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await p.mouse.click(box.x + box.w * 0.25, box.y + box.h * 0.5); await p.waitForSelector("#modalWrap .plip-form input", { timeout: 10000 });
    ok(await ev(() => document.querySelectorAll("#modalWrap .plip-pin.new").length === 1 && document.activeElement.name === "text"), "a click picks a point and the comment field takes the focus");
    await p.fill("#modalWrap .plip-form input", "Logo is <i>off</i> centre"); await p.keyboard.press("Enter");
    await p.waitForFunction(id => ((S.tasks[id].attachments[0].pins) || []).length === 1, id, { timeout: 10000 });
    const one = await ev(id => { const pin = S.tasks[id].attachments[0].pins[0], el = document.querySelector('#modalWrap .plip-pin[data-plip-pin="1"]'), li = document.querySelector("#modalWrap .plip-list li"); return { x: Math.abs(pin.x - 25) < 2, y: Math.abs(pin.y - 50) < 3, by: pin.by, text: pin.text, style: el.style.left === pin.x + "%" && el.style.top === pin.y + "%", safe: !li.querySelector("i") && li.querySelector(".plip-text").textContent === pin.text, who: /Kim/.test(li.textContent), form: !!document.querySelector("#modalWrap .plip-form"), chip: document.querySelector("#drawer .plip-open").textContent.trim() }; }, id);
    ok(one.x && one.y && one.by === "Kim" && one.text === "Logo is <i>off</i> centre" && one.style && one.safe && one.who && !one.form && one.chip === "💬 1", "the comment is saved at the point in percent, pinned and listed with its writer, escaped: " + JSON.stringify(one));
    await p.mouse.click(box.x + box.w * 0.9, box.y + box.h * 0.1); await p.waitForSelector("#modalWrap .plip-form input", { timeout: 10000 }); await p.fill("#modalWrap .plip-form input", "Second"); await p.keyboard.press("Enter");
    await p.waitForFunction(id => S.tasks[id].attachments[0].pins.length === 2, id, { timeout: 10000 });
    await p.click("#modalWrap .plip-list li:first-child [data-act=plip-del]"); await p.waitForFunction(id => S.tasks[id].attachments[0].pins.length === 1, id, { timeout: 10000 });
    const left = await ev(id => ({ text: S.tasks[id].attachments[0].pins[0].text, pins: document.querySelectorAll("#modalWrap .plip-pin").length, other: "pins" in S.tasks[id].attachments[1] }), id);
    ok(left.text === "Second" && left.pins === 1 && !left.other, "a comment can be deleted; the rest keep their points: " + JSON.stringify(left));
    await ev(() => { closeModal(); closeDrawer(); setSetting("myName", ""); });
  });

  /* IG-46: publish a page with its sub-pages as one page. The copy has a contents list and every page under a heading
     with its title, deeper pages one level down; a hidden sub-page (and what is under it) and a page of another
     workspace are left out; the Share dialog offers "With sub-pages" and says how many pages go. */
  await T("IG-46", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("publish"); const mk = (title, body, parentId) => AFP.create({ title, body, parentId }).id;
      const root = mk("Handbook", "Welcome.\n\n# Rules\n\n```\n# not a heading\n```"), a = mk("Onboarding <b>", "# Day one\n\nBring ID.", root), a1 = mk("Laptop", "Pick it up.", a), b = mk("Benefits", "Leave.", root), h = mk("Salaries", "Secret numbers.", root), h1 = mk("Bands", "More secrets.", h), other = mk("Elsewhere", "Other team's page.", root), alone = mk("Alone", "No children.");
      AFP.update(h, { hidden: true }); AFP.update(other, { workspaceId: "ws-other" }); void [a1, b, h1];
      const d = DXP.docFor("tree:" + root), html = TrellisDocRender.render(d.doc.md, { images: d.doc.images });
      return { root, alone, title: d.title, count: d.count, md: d.doc.md, parts: DXP.treeParts(root).map(x => x.title + ":" + x.depth).join("|"), toc: (html.match(/<nav class="toc">[\s\S]*?<\/nav>/) || [""])[0].replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"), safe: !/<b>/.test(html) && html.includes("Onboarding &lt;b&gt;"), secret: /Secret|Bands|Elsewhere/.test(d.doc.md), rec: DXP.recOf("tree:" + root).rec.id === root, none: DXP.docFor("tree:nope"), single: DXP.treeParts(alone).length }; });
    ok(I.title === "Handbook" && I.count === 4 && I.parts === "Handbook:0|Onboarding <b>:1|Laptop:2|Benefits:1" && !I.secret, "the copy holds the page and its sub-pages in tree order, without the hidden branch or another workspace's page: " + I.parts);
    ok(I.md.startsWith("[[toc]]\n\n# Handbook\n\nWelcome.\n\n## Rules\n\n```\n# not a heading\n```\n\n## Onboarding <b>\n\n### Day one\n\nBring ID.\n\n### Laptop\n\nPick it up.\n\n## Benefits"), "each page sits under its title, headings moved down with the tree, code left alone: " + JSON.stringify(I.md.slice(0, 200)));
    ok(I.toc === "|Handbook|Rules|Onboarding &lt;b&gt;|Day one|Laptop|Benefits|" && I.safe && I.rec && I.none === null && I.single === 1, "the rendered page has a contents list, titles escaped; the copy's namespace is its first page's: " + I.toc);
    await ev(I => DXP.open("page:" + I.root), I); await p.waitForSelector('#modalWrap .dxp-mode [data-act="dxp-mode"][data-v^="tree:"]', { timeout: 10000 });
    await p.click('#modalWrap .dxp-mode [data-act="dxp-mode"][data-v^="tree:"]'); await p.waitForSelector("#modalWrap .dxp-tree", { timeout: 10000 });
    const dlg = await ev(() => ({ note: document.querySelector("#modalWrap .dxp-tree").textContent, on: document.querySelector('#modalWrap .dxp-mode .on').dataset.v.split(":")[0] }));
    ok(/\(4 in all\)/.test(dlg.note) && dlg.on === "tree", "the Share dialog offers With sub-pages and says how many pages go: " + dlg.note);
    await ev(I => { closeModal(); DXP.open("page:" + I.alone); }, I); await p.waitForSelector("#modalWrap .dxp", { timeout: 10000 });
    ok(await ev(() => !document.querySelector('#modalWrap [data-v^="tree:"]')), "a page without sub-pages is not offered the choice");
    await ev(() => closeModal());
  });

  /* IG-47: a page verified by an owner until a date. More → "Verify this page…" opens a dialog with the user's name and
     a day 90 days ahead; saving shows "Verified by … until …" in the page header and stores page.verified; once the day
     has passed the chip asks for a review and the page is in AFP.reviewDue(); the mark can be removed. */
  await T("IG-47", async ({ p, ev, ok }) => {
    const id = await ev(async () => { await Lazy.load("editor"); S.settings.myName = "Kim"; return AFP.create({ title: "Runbook", body: "Steps." }).id; });
    await ev(id => go("page-" + id), id); await p.waitForSelector(`[data-afp-title="${id}"]`, { timeout: 15000 });
    ok(await ev(() => !document.querySelector(".pgv-chip")), "a page without the mark shows no chip");
    await ev(id => ACT["afp-more"](document.body, null, { v: id }), id); await p.waitForSelector('#modalWrap [data-act="pgv-open"]', { timeout: 10000 });
    await p.click('#modalWrap [data-act="pgv-open"]'); await p.waitForSelector('#modalWrap form[data-form="pgv-save"]', { timeout: 10000 });
    const f = await ev(() => { const f = document.querySelector('form[data-form="pgv-save"]'); return { by: f.by.value, until: f.until.value, want: AFP.verifyUntil(today(), 90), clear: !!f.querySelector('[data-act="pgv-clear"]') }; });
    ok(f.by === "Kim" && f.until === f.want && !f.clear, "the dialog starts with the user's name and a day 90 days ahead: " + JSON.stringify(f));
    await p.click('#modalWrap [data-act="pgv-span"][data-v="30"]');
    const d30 = await ev(() => [document.querySelector('form[data-form="pgv-save"]').until.value, AFP.verifyUntil(today(), 30)]);
    await p.click('#modalWrap form[data-form="pgv-save"] .btn.primary'); await p.waitForSelector(".pgv-chip.pgv-ok", { timeout: 10000 });
    const a = await ev(id => ({ v: AFP.get(id).verified, chip: document.querySelector(".pgv-chip").textContent, due: AFP.reviewDue().length }), id);
    ok(d30[0] === d30[1] && a.v.by === "Kim" && a.v.until === d30[1] && a.v.at > 0 && /Kim/.test(a.chip) && a.due === 0, "saving stores who and until when and shows it in the header: " + a.chip);
    await ev(id => { const pg = AFP.get(id); AFP.update(id, { verified: { ...pg.verified, until: AFP.verifyUntil(today(), -1) } }); render(); }, id); await p.waitForSelector(".pgv-chip.pgv-due", { timeout: 10000 });
    const b = await ev(id => ({ chip: document.querySelector(".pgv-chip").textContent, due: AFP.reviewDue().map(x => x.id).includes(id) }), id);
    ok(/Review due/.test(b.chip) && b.due, "after that day the header asks for a review and the page is listed as due: " + b.chip);
    await p.click(".pgv-chip"); await p.waitForSelector('#modalWrap [data-act="pgv-clear"]', { timeout: 10000 }); await p.click('#modalWrap [data-act="pgv-clear"]');
    await p.waitForFunction(() => !document.querySelector(".pgv-chip"), null, { timeout: 10000 });
    ok(await ev(id => AFP.get(id).verified === null && AFP.reviewDue().length === 0, id), "removing the mark clears it");
  });

  /* IG-48: hovering a link to a page shows a card with the page's place in the tree, its title and the start of its
     text; moving away or pressing Escape closes it; a trashed page shows none. */
  await T("IG-48", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor"); AFP.test.hoverDelay = 0;
      const top = AFP.create({ title: "Handbook", body: "Top." }).id, target = AFP.create({ title: "Leave policy", body: "# Rules\n\nTwenty-five days a year. " + "More text. ".repeat(60), parentId: top }).id, empty = AFP.create({ title: "Blank", body: "" }).id;
      const src = AFP.create({ title: "Notes", body: "See [[Leave policy]] and [[Blank]]." }).id; return { target, empty, src, zk: Zettel.on() }; });
    await ev(I => go("page-" + I.src), I); await p.waitForSelector(`[data-zk-prev="${I.target}"]`, { timeout: 15000 });
    ok(!I.zk && await ev(() => !document.querySelector("#pgh-pop:not([hidden])")), "no card before hovering");
    await p.hover(`[data-zk-prev="${I.target}"]`); await p.waitForSelector("#pgh-pop:not([hidden])", { timeout: 10000 });
    const a = await ev(() => { const b = document.getElementById("pgh-pop"); return { path: b.querySelector(".pgh-path").textContent, title: b.querySelector(".pgh-h b").textContent, text: b.querySelector(".pgh-b").textContent, role: b.getAttribute("role"), zk: !!document.querySelector("#zk-pop:not([hidden])") }; });
    ok(a.path === "Handbook" && a.title === "Leave policy" && /^Rules Twenty-five days a year\./.test(a.text) && a.text.endsWith("…") && a.text.length <= 321 && a.role === "tooltip" && !a.zk, "the card shows where the page sits, its title and the start of its text: " + JSON.stringify([a.path, a.title, a.text.slice(0, 40), a.text.length]));
    await p.keyboard.press("Escape"); ok(await ev(() => document.getElementById("pgh-pop").hidden), "Escape closes the card");
    await p.hover(`[data-zk-prev="${I.empty}"]`); await p.waitForSelector("#pgh-pop:not([hidden])", { timeout: 10000 });
    ok(await ev(() => /no text yet/.test(document.querySelector("#pgh-pop .pgh-b").textContent) && !document.querySelector("#pgh-pop .pgh-path")), "a page without text says so, a top page shows no path");
    await p.mouse.move(2, 2); await p.waitForFunction(() => document.getElementById("pgh-pop").hidden, null, { timeout: 10000 });
    const gone = await ev(I => { AFP.trash(I.target); const el = document.createElement("span"); el.dataset.zkPrev = I.target; AFP.showHover(el); return document.getElementById("pgh-pop").hidden; }, I);
    ok(gone, "moving away closes the card; a trashed page shows none");
  });

  /* IG-49: a saved version of a page can be given a name and a note saying what changed. The list shows both, the
     named version is kept and closed (the next edit starts a new version), and clearing the name removes it. */
  await T("IG-49", async ({ p, ev, ok }) => {
    const id = await ev(async () => { await Lazy.load("history"); const id = AFP.create({ title: "Spec", body: "First draft." }).id; await DXH.open(id); return id; });
    await p.waitForSelector('#modalWrap form[data-form="dxh-name"]', { timeout: 15000 }); await p.waitForSelector("#modalWrap .dxh-v.on", { timeout: 10000 });
    await p.fill('#modalWrap form[data-form="dxh-name"] [name="name"]', "  Sent to   legal "); await p.fill('#modalWrap form[data-form="dxh-name"] [name="note"]', "Added the liability clause");
    await p.click('#modalWrap form[data-form="dxh-name"] button'); await p.waitForSelector("#modalWrap .dxh-v .dxh-name", { timeout: 10000 });
    const a = await ev(async id => { const v = (await DXH.list(id))[0]; return { name: v.name, note: v.note, keep: v.keep, closed: v.closed, row: document.querySelector("#modalWrap .dxh-v.on").textContent, inp: document.querySelector('form[data-form="dxh-name"] [name="name"]').value }; }, id);
    ok(a.name === "Sent to legal" && a.note === "Added the liability clause" && a.keep === true && a.closed === true && /Sent to legal/.test(a.row) && /liability clause/.test(a.row) && a.inp === "Sent to legal", "the version carries its name and note, is kept and closed, and the list shows them: " + JSON.stringify(a));
    const b = await ev(async id => { closeModal(); AFP.update(id, { body: "Second draft." }); await DXH.record(id, null); const l = await DXH.list(id); return { n: l.length, newest: l[0].name || "", named: l.filter(v => v.name).map(v => v.body) }; }, id);
    ok(b.n === 2 && b.newest === "" && b.named.length === 1 && b.named[0] === "First draft.", "an edit after naming starts a new version; the named one keeps its text: " + JSON.stringify(b));
    const c = await ev(() => { const v = DXH.nameVersion({ name: "x", note: "y", keep: true }, "  ", ""); return [v.name, v.note, v.keep, DXH.nameVersion({}, "n".repeat(200), "t".repeat(900)).name.length, DXH.nameVersion({}, "", "t".repeat(900)).note.length]; });
    ok(c[0] === undefined && c[1] === undefined && c[2] === true && c[3] === 80 && c[4] === 300, "clearing removes the name and the note (the version stays kept); both are cut to their limits: " + JSON.stringify(c));
  });

  /* IG-50: search within a page's subtree or a folder, and for words that sit together. under: keeps the named page
     and the pages below it (or a folder's pages); line: and section: want every word on one line or in one section;
     the terms combine with others and can be negated; the syntax help lists them. */
  await T("IG-50", async ({ p, ev, ok }) => {
    const R = await ev(async () => { await Lazy.load("editor"); const mk = (title, body, parentId) => AFP.create({ title, body, parentId }).id;
      const hb = mk("Zeta Handbook", "Intro about quokka."), leave = mk("Zeta Leave", "# Rules\n\nquokka budget was raised.\nIt was approved later.\n\n# Other\n\nnothing", hb), forms = mk("Zeta Forms", "quokka budget approved on one line", leave), out = mk("Zeta Outside", "quokka budget approved elsewhere");
      const f = DocsOrg.create("folder", "Zeta Folder"); DocsOrg.moveToFolder(out, f.id);
      const run = q => { const div = document.createElement("div"); div.innerHTML = Search.notesGroupHTML(q, 50).html; return [...new Set((div.textContent.match(/Zeta (Handbook|Leave|Forms|Outside)/g) || []).map(x => x.slice(5)))].sort().join(","); };
      return { all: run("quokka"), under: run('quokka under:"Zeta Handbook"'), sub: run("quokka under:" + leave), folder: run('quokka under:"zeta folder"'), not: run('quokka -under:"Zeta Handbook"'), line: run('line:"budget approved"'), section: run('section:"budget approved"'), both: run('section:"budget approved" under:"Zeta Leave" -line:"budget approved"'), fields: SearchQuery.FIELDS.includes("under") }; });
    ok(R.fields && R.all === "Forms,Handbook,Leave,Outside" && R.under === "Forms,Handbook,Leave" && R.sub === "Forms,Leave" && R.folder === "Outside" && R.not === "Outside", "under: keeps a page's subtree or a folder's pages, and can be negated: " + JSON.stringify(R));
    ok(R.line === "Forms,Outside" && R.section === "Forms,Leave,Outside" && R.both === "Leave", "line: wants the words on one line, section: in one section, and they combine: " + JSON.stringify([R.line, R.section, R.both]));
    await ev(() => ACT["w11s-syntax"]()); await p.waitForSelector("#modalWrap .w11s-help", { timeout: 15000 });
    ok(await ev(() => { const t = document.querySelector("#modalWrap .w11s-help").textContent; return /under:Handbook/.test(t) && /section:"budget approved"/.test(t); }), "the search syntax help lists the new terms");
    await ev(() => closeModal());
  });

  /* IG-51: a status chip inside text and a decision block. Both are plain text in the Markdown and survive the
     editor's round trip; the chip's dialog changes its text and colour; the block's dialog changes its state and
     stamps the day; Page More → Decisions lists the decisions of the page and its sub-pages, or of every page. */
  await T("IG-51", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor"); const M = AFP.marks;
      const body = "Launch is " + M.statusMd("green", "On track") + " for now.\n\n" + M.decisionMd("open", "", "Ship on Friday") + "\n\n```\n" + M.decisionMd("decided", "2026-01-02", "inside code") + "\n```";
      const top = AFP.create({ title: "Plan", body }).id, sub = AFP.create({ title: "Sub plan", body: M.decisionMd("decided", "2026-03-04", "Use <b>Postgres</b>"), parentId: top }).id; AFP.create({ title: "Other", body: M.decisionMd("dropped", "2026-05-06", "Rewrite it all") });
      return { top, sub, body, rt: AFE.roundTrip(body), view: AFE.renderHTML(body), mine: AFP.decisions(top).map(d => d.state + ":" + d.text + "@" + d.page.title).join("|"), all: AFP.decisions().length }; });
    ok(I.rt.trim() === I.body && /class="pgm-st"><span class="pgm-chip pgm-green">On track<\/span>/.test(I.view) && /pgm-dec pgm-dec-open/.test(I.view) && !/pgm-dec-edit/.test(I.view), "both are kept as written by the editor and drawn in the reading view: " + I.rt.slice(0, 80));
    ok(I.mine === "open:Ship on Friday@Plan|decided:Use <b>Postgres</b>@Sub plan" && I.all === 3, "the decisions of a page and its sub-pages are found, not the one inside a code block: " + I.mine);
    await ev(I => go("page-" + I.top), I); await p.waitForSelector(".afe-atom.pgm-st", { timeout: 15000 });
    const grey = await ev(() => { const d = document.createElement("span"); d.className = "pgm-chip pgm-gray"; document.querySelector(".afe-ed").appendChild(d); const c = getComputedStyle(d).backgroundColor, bg = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim(), bg2 = getComputedStyle(document.documentElement).getPropertyValue("--surface-2").trim(); d.style.background = bg2; const want = getComputedStyle(d).backgroundColor; d.remove(); return { c, want, bg, bg2 }; });
    ok(grey.c === grey.want && grey.bg !== grey.bg2, "a grey status chip stands on the theme's second surface colour, not the page's: " + grey.c);
    await p.click(".afe-atom.pgm-st"); await p.waitForSelector('#modalWrap form[data-form="pgm-st"]', { timeout: 10000 });
    await p.fill('#modalWrap form[data-form="pgm-st"] [name="text"]', "At (risk)"); await p.click('#modalWrap [data-act="pgm-st-color"][data-v="red"]'); await p.click('#modalWrap form[data-form="pgm-st"] .btn.primary');
    await p.waitForSelector(".afe-atom.pgm-st .pgm-red", { timeout: 10000 });
    await p.click(".pgm-dec-edit"); await p.waitForSelector('#modalWrap form[data-form="pgm-dec"]', { timeout: 10000 });
    await p.selectOption('#modalWrap form[data-form="pgm-dec"] [name="state"]', "decided"); await p.fill('#modalWrap form[data-form="pgm-dec"] [name="text"]', "Ship on Monday"); await p.click('#modalWrap form[data-form="pgm-dec"] .btn.primary');
    await p.waitForSelector(".pgm-dec.pgm-dec-decided", { timeout: 10000 });
    await p.waitForFunction(id => /Ship on Monday/.test(AFP.get(id).body) && /At risk/.test(AFP.get(id).body), I.top, { timeout: 10000 });
    const b = await ev(I => ({ body: AFP.get(I.top).body, day: today() }), I);
    ok(b.body.includes("@status(red|At risk)") && b.body.includes("[[decision:decided|" + b.day + "|Ship on Monday]]") && b.body.includes("inside code"), "the dialogs write the new chip and the decided state with today's date into the page: " + b.body.slice(0, 120));
    await ev(I => ACT["afp-more"](document.body, null, { v: I.top }), I); await p.waitForSelector('#modalWrap [data-act="pgm-list"]', { timeout: 10000 }); await p.click('#modalWrap [data-act="pgm-list"]');
    await p.waitForSelector("#modalWrap .pgm-list .pgm-row", { timeout: 10000 });
    const l1 = await ev(() => [...document.querySelectorAll("#modalWrap .pgm-row")].map(r => r.querySelector(".pgm-dec-t").textContent + "@" + r.querySelector("[data-act=nav]").textContent).join("|"));
    await p.click('#modalWrap .pgm-list input[type="checkbox"]'); await p.waitForFunction(() => document.querySelectorAll("#modalWrap .pgm-row").length === 3, null, { timeout: 10000 });
    const safe = await ev(() => !document.querySelector("#modalWrap .pgm-row b") && /Rewrite it all/.test(document.querySelector("#modalWrap .pgm-list").textContent));
    ok(l1 === "Ship on Monday@Plan|Use <b>Postgres</b>@Sub plan" && safe, "the list shows the page's decisions with their pages, then every page's, text escaped: " + l1);
    await ev(() => closeModal());
  });

  /* IG-52: archive a page. The page and the pages below it leave the page lists and the search but are kept (not in
     the Trash) and still open; the archive dialog lists the page; restoring puts all of them back. */
  await T("IG-52", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor"); const top = AFP.create({ title: "Yak plan", body: "wombat notes" }).id, kid = AFP.create({ title: "Yak budget", body: "wombat numbers", parentId: top }).id, other = AFP.create({ title: "Yak other", body: "wombat elsewhere" }).id; return { top, kid, other }; });
    const seen = () => ev(I => { const div = document.createElement("div"); div.innerHTML = Search.notesGroupHTML("wombat", 50).html; const titles = AFP.pages({ all: true }).map(x => x.title);
      return { search: [...new Set(div.textContent.match(/Yak (plan|budget|other)/g) || [])].sort().join(","), list: ["Yak plan", "Yak budget", "Yak other"].filter(t => titles.includes(t)).join(","), kept: !!AFP.get(I.top) && !AFP.get(I.top).deletedAt && AFP.get(I.kid).body === "wombat numbers", arch: AFP.archived().map(x => x.title).join(",") }; }, I);
    await ev(I => go("page-" + I.top), I); await p.waitForSelector(`[data-afp-title="${I.top}"]`, { timeout: 15000 });
    await ev(I => ACT["afp-more"](document.body, null, { v: I.top }), I); await p.waitForSelector('#modalWrap [data-act="pga-archive"]', { timeout: 10000 });
    ok(await ev(() => !document.querySelector('#modalWrap [data-act="pga-list"]')), "with nothing archived the menu offers Archive only");
    await p.click('#modalWrap [data-act="pga-archive"]'); await p.waitForFunction(id => !!AFP.get(id).archivedAt && S.route === "pages", I.top, { timeout: 10000 });
    const a = await seen();
    ok(a.search === "Yak other" && a.list === "Yak other" && a.kept && a.arch === "Yak plan", "the page and its sub-page leave the lists and the search, are kept, and the archive lists the page once: " + JSON.stringify(a));
    await ev(I => go("page-" + I.kid), I); await p.waitForSelector(".pga-chip", { timeout: 15000 });
    ok(await ev(I => document.querySelector(".pga-chip").dataset.v === I.top && AFP.get(I.kid).archivedWith === I.top, I), "an archived page still opens and says so; a sub-page restores with its parent");
    await ev(I => ACT["afp-more"](document.body, null, { v: I.other }), I); await p.waitForSelector('#modalWrap [data-act="pga-list"]', { timeout: 10000 }); await p.click('#modalWrap [data-act="pga-list"]');
    await p.waitForSelector("#modalWrap .pga-list .pga-row", { timeout: 10000 }); await p.click('#modalWrap .pga-row [data-act="pga-restore"]'); await p.waitForSelector("#modalWrap .pga-none", { timeout: 10000 });
    const b = await seen(); await ev(() => closeModal());
    ok(b.search === "Yak budget,Yak other,Yak plan" && b.list === "Yak plan,Yak budget,Yak other" && b.arch === "" && await ev(I => AFP.get(I.kid).archivedAt === null && AFP.get(I.kid).parentId === I.top, I), "restoring from the archive dialog puts both pages back where they were: " + JSON.stringify(b));
  });

  /* IG-53: page tables. A header column and numbered rows are options in the table's extras line; a cell's colour is
     a comment at the start of the cell; all three survive the editor's round trip. The toolbar sorts the rows by the
     caret's column (numbers by value, then the other way round), colours a cell and switches the numbering off. */
  await T("IG-53", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor");
      const body = "<!-- trellis:table opts=hcol,num -->\n| Name | Qty |\n| --- | --- |\n| pear | 10 |\n| <!-- bg:yellow --> apple | 9 |\n| fig | 100 |";
      const wide = "<!-- trellis:table widths=120,80 opts=num -->\n| A | B |\n| --- | --- |\n| <!-- bg:teal --> x | y |", S = W9U.table.sortOrder;
      return { id: AFP.create({ title: "Table extras", body }).id, body, rt: AFE.roundTrip(body), view: AFE.renderHTML(body), wide: AFE.roundTrip(wide),
        sorts: [S(["b", "", "a10", "a9", "B"]), S(["10", "9", "1,000", ""]), S(["10", "9", "x"]), S(["2", "1", "2"], true), S([])].map(o => o.join("")).join("|") }; });
    ok(I.rt.trim() === I.body && /<table class="ux-table" data-opts="hcol num">/.test(I.view) && /<td class="afe-bg-yellow">apple<\/td>/.test(I.view), "the options and the cell colour are kept by the editor and drawn in the reading view: " + I.rt.slice(0, 60));
    ok(I.wide.trim() === "<!-- trellis:table widths=120,80 opts=num -->\n| A | B |\n| --- | --- |\n| x | y |", "widths and options share the extras line; an unknown colour is dropped: " + I.wide.slice(0, 60));
    ok(I.sorts === "32041|1023|102|021|", "sort order: text with digits as numbers and empty cells last; numbers by value; mixed as text; descending keeps ties in order: " + I.sorts);
    await ev(I => go("page-" + I.id), I); await p.waitForSelector(".afe-ed table.ux-table tbody td", { timeout: 15000 });
    const look = await ev(() => { const t = document.querySelector(".afe-ed table.ux-table"), c = t.tBodies[0].rows[0].cells[0]; return getComputedStyle(c).fontWeight + " " + /counter\(/.test(getComputedStyle(c, "::before").content) + " " + (() => { const d = document.createElement("span"); d.style.background = "var(--surface-2)"; t.after(d); const want = getComputedStyle(d).backgroundColor; d.remove(); return getComputedStyle(c).backgroundColor === want; })(); });
    ok(look === "600 true true", "the first column is drawn as a header (bold, on the theme's second surface colour) and the rows are numbered: " + look);
    const names = () => ev(() => [...document.querySelector(".afe-ed table.ux-table").tBodies[0].rows].map(r => r.cells[0].textContent.trim()).join(","));
    await p.click(".afe-ed table.ux-table tbody tr:nth-child(1) td:nth-child(2)"); await p.waitForSelector(".afe-tbar [data-tv=sort]", { timeout: 10000 });
    await p.click('.afe-tbar [data-tv="sort"]'); const up = await names(); await p.click('.afe-tbar [data-tv="sort"]'); const down = await names();
    ok(up === "apple,pear,fig" && down === "fig,pear,apple", "Sort orders the rows by the caret's column, then the other way round: " + up + " / " + down);
    await p.click(".afe-ed table.ux-table tbody tr:nth-child(2) td:nth-child(1)"); await p.click('.afe-tbar [data-tv="bg"]'); await p.click('.afe-tbar [data-tv="bg-green"]');
    await p.click(".afe-ed table.ux-table tbody tr:nth-child(3) td:nth-child(1)"); await p.click('.afe-tbar [data-tv="bg-none"]'); await p.click('.afe-tbar [data-tv="num"]');
    await p.waitForFunction(id => /bg:green/.test(AFP.get(id).body) && !/opts=hcol,num/.test(AFP.get(id).body), I.id, { timeout: 10000 });
    const b = await ev(I => AFP.get(I.id).body, I);
    ok(b === "<!-- trellis:table opts=hcol -->\n| Name | Qty |\n| --- | --- |\n| fig | 100 |\n| <!-- bg:green --> pear | 10 |\n| apple | 9 |", "the page keeps the new order, the new colour, the cleared colour and the option switched off: " + b.replace(/\n/g, " / "));
  });

  /* IG-54: notes from other tools. An Evernote .enex file, the Keep folder of a Google Takeout archive and the HTML
     export of a Confluence space, all made up here, go through Pages → Import (AFP.importFiles) and one Keep note
     through the Settings button. Each becomes pages under a page of its own; hostile markup in a note is dropped. */
  await T("IG-54", async ({ p, ev, ok }) => {
    const PNG1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    const r = await ev(async PNG1 => {
      await Lazy.load("editor"); const m = await IOPS.core(); await m.isBearZip(new File([Zip.write([{ name: "a.txt", data: new TextEncoder().encode("x") }])], "probe.zip")); // loads js/io/notes-import.js
      const N = IOP.notes, png = Uint8Array.from(atob(PNG1), c => c.charCodeAt(0)), enc = s => new TextEncoder().encode(s), zip = files => Zip.write(files.map(([name, data]) => ({ name, data: typeof data === "string" ? enc(data) : data })));
      const enex = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">\n<en-export export-date="20260101T000000Z" application="Evernote" version="10.0">
<note><title>Trip &amp; plan</title><content><![CDATA[<?xml version="1.0" encoding="UTF-8" standalone="no"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note><div>Pack <b>bags</b></div><div><en-todo checked="true"/>Passport</div><div><en-todo/>Tickets</div><div><en-media type="image/png" hash="${N.md5(png)}"/></div><en-crypt hint="h">AAAA</en-crypt><script>window.pwned = 1</script><img src="x" onerror="window.pwned = 2"></en-note>]]` + `></content><created>20240102T030405Z</created><updated>20240103T030405Z</updated><tag>travel</tag><tag>2024</tag><note-attributes><source-url>https://example.com/a(b)</source-url></note-attributes><resource><data encoding="base64">${PNG1}</data><mime>image/png</mime><resource-attributes><file-name>map.png</file-name></resource-attributes></resource></note>
<note><title>Second</title><content><![CDATA[<en-note><div>Plain words</div></en-note>]]` + `></content></note>\n</en-export>`;
      const keep = zip([["Takeout/archive_browser.html", "<html></html>"], ["Takeout/Keep/Labels.txt", "home"], ["Takeout/Keep/pic.png", png],
        ["Takeout/Keep/Shopping.json", JSON.stringify({ title: "Shopping", textContent: "", listContent: [{ text: "Milk", isChecked: true }, { text: "Eggs", isChecked: false }], labels: [{ name: "home" }], isTrashed: false, isArchived: false, isPinned: true, createdTimestampUsec: 1700000000000000, userEditedTimestampUsec: 1700000001000000, attachments: [{ filePath: "pic.png", mimetype: "image/png" }], annotations: [{ url: "https://example.org/x", title: "Example [1]" }, { url: "javascript:alert(1)", title: "bad" }] })],
        ["Takeout/Keep/Old idea.json", JSON.stringify({ title: "", textContent: "Line one\nLine two", isTrashed: false, isArchived: true, userEditedTimestampUsec: 1700000002000000 })],
        ["Takeout/Keep/Gone.json", JSON.stringify({ title: "Gone note", textContent: "x", isTrashed: true, userEditedTimestampUsec: 1 })]]);
      const page = (title, crumbs, body) => `<html><head><title>Docs Space : ${title}</title></head><body><div id="main-header"><div id="breadcrumb-section"><ol id="breadcrumbs"><li class="first"><span><a href="index.html">Docs Space</a></span></li>${crumbs.map(c => `<li><span><a href="${c[0]}">${c[1]}</a></span></li>`).join("")}</ol></div><h1 id="title-heading" class="pagetitle"><span id="title-text">Docs Space : ${title}</span></h1></div><div id="content" class="view"><div class="page-metadata">Created by someone</div><div id="main-content" class="wiki-content group">${body}</div></div></body></html>`;
      const conf = zip([["DOCS/index.html", "<html><head><title>Docs Space</title></head><body><h2>Available Pages:</h2><ul><li><a href=\"Home_1.html\">Home</a></li></ul></body></html>"],
        ["DOCS/Deep_3.html", page("Deep", [["Home_1.html", "Home"], ["Setup-guide_2.html", "Setup guide"]], "<p>Go <a href=\"Home_1.html\">back home</a> or <a href=\"https://example.org/out.html\">out</a> <img class=\"emoticon emoticon-smile\" src=\"images/icons/emoticons/smile.png\" alt=\"(smile)\"></p><p><img src=\"attachments/3/9.png?version=1&amp;api=v2\"></p><script>window.pwned = 3</script>")],
        ["DOCS/Home_1.html", page("Home", [], "<p>Welcome.</p>")], ["DOCS/Setup-guide_2.html", page("Setup guide", [["Home_1.html", "Home"]], "<h2>Install</h2><p>Install it.</p>")],
        ["DOCS/attachments/3/9.png", png], ["DOCS/styles/site.css", "body{}"]]);
      const a = await AFP.importFiles([new File([enex], "Holiday.enex")], null), b = await AFP.importFiles([new File([keep], "takeout-1.zip")], null), c = await AFP.importFiles([new File([conf], "DOCS.zip")], null);
      let refused = ""; try { await N.importFiles([new File([zip([["readme.txt", "hello"]])], "other.zip")], null); } catch (e) { refused = String(e && e.message); }
      const all = AFP.pages({ all: true, archived: true }), by = t => all.find(x => x.title === t), up = x => (x && x.parentId ? AFP.get(x.parentId).title : ""), trip = by("Trip & plan"), shop = by("Shopping"), old = by("Line one"), deep = by("Deep");
      return { counts: [a.pages.length, b.pages.length, c.pages.length].join(","), refused, pwned: window.pwned || 0,
        trip: trip && trip.body, tripUp: up(trip), tripAt: trip && trip.createdAt === Date.UTC(2024, 0, 2, 3, 4, 5), tripTags: trip ? DocsOrg.tagsOf(trip).sort().join(",") : "", tripMark: trip && String(trip.importId).split(":")[0], second: (by("Second") || {}).body,
        shop: shop && shop.body, shopUp: up(shop), shopAt: shop && shop.createdAt, shopTags: shop ? DocsOrg.tagsOf(shop).join(",") : "", old: old && old.body, oldArch: !!(old && old.archivedAt) && !AFP.pages({ all: true }).includes(old), gone: !!by("Gone note"),
        chain: [deep, deep && AFP.get(deep.parentId), deep && AFP.get(AFP.get(deep.parentId).parentId), deep && AFP.get(AFP.get(AFP.get(deep.parentId).parentId).parentId)].map(x => x && x.title).join(" < "), deep: deep && deep.body, home: (by("Home") || {}).id, setup: (by("Setup guide") || {}).body };
    }, PNG1);
    ok(r.counts === "3,3,4" && r.pwned === 0 && /known export/.test(r.refused), "each file makes a page of its own and its notes under it; no script of a note runs; an unknown ZIP is refused: " + r.counts + " / " + r.refused);
    ok(r.tripUp === "Holiday" && /Pack \*\*bags\*\*/.test(r.trip) && /^- \[x\] Passport$/m.test(r.trip) && /^- \[ \] Tickets$/m.test(r.trip) && /!\[[^\]]*\]\(data:image\/png;base64,/.test(r.trip) && /Encrypted text/.test(r.trip) && !/pwned|onerror|<script/.test(r.trip) && /\(https:\/\/example\.com\/a%28b%29\)/.test(r.trip),
      "Evernote: text, to-dos, the picture, a notice for encrypted text and the source link; hostile markup dropped: " + JSON.stringify((r.trip || "").replace(/data:image[^)]*/g, "data:…").slice(0, 260)));
    ok(r.tripAt && r.tripTags === "2024,travel" && r.tripMark === "evernote" && /Plain words/.test(r.second || ""), "Evernote: the note's date, tags and import mark; a note with nothing but text: " + r.tripTags + " " + r.tripMark);
    ok(r.shopUp === "Google Keep" && /^- \[x\] Milk\n- \[ \] Eggs$/m.test(r.shop) && /- \[Example  1 ?\]\(https:\/\/example\.org\/x\)/.test(r.shop) && !/javascript:/.test(r.shop) && /!\[\]\(data:image\/png;base64,/.test(r.shop) && r.shopAt === 1700000000000 && r.shopTags === "home",
      "Keep: the list as to-dos, its web link (not the javascript: one), its picture, date and label: " + JSON.stringify((r.shop || "").replace(/data:image[^)]*/g, "data:…")));
    ok(r.old === "Line one\nLine two" && r.oldArch && !r.gone, "Keep: a note without a title is named by its first line; an archived note is archived; a trashed one is skipped: " + JSON.stringify(r.old));
    ok(r.chain === "Deep < Setup guide < Home < Docs Space" && r.deep.includes("[[page:" + r.home + "|back home]]") && /\[out\]\(https:\/\/example\.org\/out\.html\)/.test(r.deep) && /\(smile\)/.test(r.deep) && /!\[[^\]]*\]\(data:image\/png;base64,/.test(r.deep) && !/pwned|Created by/.test(r.deep + r.setup) && /Install it\./.test(r.setup),
      "Confluence: the tree from the breadcrumbs, links between pages as page links, the picture from the archive, only the main content: " + r.chain + " / " + JSON.stringify((r.deep || "").replace(/data:image[^)]*/g, "data:…").slice(0, 200)));
    await ev(() => go("settings/data")); await p.waitForSelector('#viewBody input[data-act-change="iop-notes"]', { state: "attached", timeout: 20000 });
    await p.waitForFunction(() => !document.querySelector("script[data-lazy-loading]") && Lazy.loaded("importers") !== false, null, { timeout: 20000 }).catch(() => {});
    await p.setInputFiles('#viewBody input[data-act-change="iop-notes"]', { name: "Note.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ title: "From the button", textContent: "Hello Keep", isTrashed: false, userEditedTimestampUsec: 5 })) });
    await p.waitForFunction(() => AFP.pages({ all: true }).some(x => x.title === "From the button" && x.body === "Hello Keep"), null, { timeout: 15000 });
    ok(true, "the Settings button takes a single Keep note file");
  });

  /* IG-55: present a page as slides. Page More → Present opens the page over the window; the first slide carries the
     title and the lead text; arrow keys, End and Home move through slides cut at top headings and rules; a key that is
     a shortcut elsewhere does nothing; Esc leaves and gives the focus back. */
  await T("IG-55", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor");
      const id = AFP.create({ title: "Quarter plan", body: "Where we stand.\n\n# Goals\n\n- Ship it\n\n## Detail\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n---\n\nA thought on its own.\n\n# Risks\n\n```\n# not a slide\n```" }).id;
      return { id, own: AFP.present(AFP.create({ title: "Same", body: "# Same\n\nbody" }).id), ownN: AFP.presenting().n, none: AFP.present("nope") }; });
    await ev(() => AFP.presentEnd());
    ok(I.own === 1 && I.ownN === 1 && I.none === 0, "a page that starts with its own title as a heading gets no second title slide; an unknown page shows nothing");
    await ev(I => go("page-" + I.id), I); await p.waitForSelector(`[data-afp-title="${I.id}"]`, { timeout: 15000 });
    await ev(I => ACT["afp-more"](document.body, null, { v: I.id }), I); await p.waitForSelector('#modalWrap [data-act="pgp-open"]', { timeout: 10000 }); await p.click('#modalWrap [data-act="pgp-open"]');
    await p.waitForSelector("#pgp .pgp-slide .afe-ed", { timeout: 10000 });
    const at = () => ev(() => ({ n: document.querySelector("#pgp .pgp-n").textContent, t: document.querySelector("#pgp .pgp-slide").innerText.replace(/\s+/g, " ").trim(), h: (document.querySelector("#pgp .pgp-slide h1, #pgp .pgp-slide h2") || {}).textContent || "", ro: document.querySelector("#pgp .afe-ed").isContentEditable, focus: !!document.activeElement.closest("#pgp"), prev: document.querySelector('#pgp [data-act="pgp-prev"]').disabled, next: document.querySelector('#pgp [data-act="pgp-next"]').disabled }));
    const s1 = await at();
    ok(s1.n === "1 / 5" && s1.h === "Quarter plan" && /Where we stand\./.test(s1.t) && !s1.ro && s1.focus && s1.prev && !s1.next && await ev(() => document.querySelector("#pgp").getAttribute("role") === "dialog" && !document.querySelector("#modalWrap .modal") && getComputedStyle(document.querySelector("#pgp .afe-count") || document.body).display !== "block"), "the first slide: the title and the lead text, read-only, focused, in a dialog, without the word count: " + JSON.stringify(s1));
    await p.keyboard.press("ArrowRight"); const s2 = await at(); await p.keyboard.press("Space"); const s3 = await at(); await p.keyboard.press("PageDown"); const s4 = await at();
    ok(s2.n === "2 / 5" && s2.h === "Goals" && /Ship it/.test(s2.t) && !/Detail/.test(s2.t) && s3.h === "Detail" && await ev(() => !!document.querySelector("#pgp .pgp-slide table")) === false && /A thought on its own\./.test(s4.t) && s4.n === "4 / 5", "→, Space and Page Down move on: a slide per top heading, per second-level heading and after a rule: " + [s2.n, s2.h, s3.h, s4.t].join(" | "));
    await p.keyboard.press("ArrowLeft"); const tbl = await ev(() => !!document.querySelector("#pgp .pgp-slide table")); await p.keyboard.press("End"); const s5 = await at(); await p.keyboard.press("ArrowRight"); const s5b = await at(); await p.keyboard.press("Home"); const s0 = await at();
    ok(tbl && s5.n === "5 / 5" && s5.h === "Risks" && /# not a slide/.test(s5.t) && s5.next && s5b.n === "5 / 5" && s0.n === "1 / 5", "← goes back (the table slide); End and Home jump; the last slide is the end; a heading inside code is no slide: " + [s5.n, s5.h, s0.n].join(" | "));
    const route = await ev(() => S.route); await p.keyboard.press("g"); await p.keyboard.press("i"); await p.keyboard.press("/"); await p.keyboard.press("n");
    ok(await ev(r => S.route === r && !!document.querySelector("#pgp") && !document.querySelector("#modalWrap .modal") && !S.search, route), "keys that are shortcuts elsewhere do nothing under the slides");
    await p.click('#pgp [data-act="pgp-next"]'); const s2b = await at(); await p.keyboard.press("Escape");
    ok(s2b.n === "2 / 5" && await ev(() => !document.querySelector("#pgp") && AFP.presenting() === null && S.route.startsWith("page-")), "the Next button works; Esc leaves the presentation and the page is still open");
    ok(await ev(I => AFP.get(I.id).body.startsWith("Where we stand.") && !/pgp/.test(AFP.get(I.id).body), I), "presenting changes nothing in the page");
  });

  /* IG-56: a button block. The slash command adds one; Edit sets the label, what it does and its target; a click sets
     the page's status, makes a sub-page from a template (and opens it) or adds a task to a project (and opens it); a
     button whose target is gone says so; a published page leaves the button out. */
  await T("IG-56", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor");
      const box = NoteTemplates.tplBox(), tpl = AFP.create({ title: "Meeting notes", parentId: box.id, body: "## Agenda\n\n- {{title}}" }).id;
      const proj = createProject({ name: "Bugs" }).id;
      const id = AFP.create({ title: "Team hub", body: "Intro\n\n[[button:status|ready|Mark as ready]]\n\n[[button:page|" + tpl + "|New meeting]]\n\n[[button:task|" + proj + "|Report a bug]]\n\n[[button:page|nope|Broken]]" }).id;
      return { id, tpl, proj }; });
    await ev(I => go("page-" + I.id), I); await p.waitForSelector(".afe-ext-button .pgb-b", { timeout: 15000 });
    const drawn = await ev(() => [...document.querySelectorAll(".afe-ext-button")].map(b => b.querySelector(".pgb-b").textContent + ":" + b.querySelector(".pgb-b").classList.contains("primary") + ":" + !!b.querySelector(".pgb-edit")));
    ok(drawn.join(" | ") === "Mark as ready:true:true | New meeting:true:true | Report a bug:true:true | Broken:false:true", "the four buttons are drawn, the broken one marked: " + drawn.join(" | "));
    await p.click(".afe-ext-button >> nth=0 >> .pgb-b"); await p.waitForFunction(id => AFP.get(id).pstatus === "ready", I.id, { timeout: 10000 });
    await p.waitForSelector(".afp-pst-ready", { timeout: 10000 }).catch(() => {});
    const st = await ev(I => ({ chip: !!document.querySelector(".afp-pst-ready"), body: AFP.get(I.id).body }), I);
    ok(st.chip && st.body.includes("[[button:status|ready|Mark as ready]]"), "a click sets the page's status (the chip shows it); the page's text is unchanged: " + JSON.stringify(st));
    await p.waitForSelector(".afe-ext-button .pgb-b", { timeout: 15000 });
    await p.click(".afe-ext-button >> nth=3 >> .pgb-b");
    const said = await p.waitForFunction(() => [...document.querySelectorAll(".toast")].some(t => /target is gone/.test(t.textContent)), null, { timeout: 10000 }).then(() => true, () => false);
    ok(said && await ev(I => AFP.pages({ all: true }).filter(x => x.parentId === I.id).length === 0 && S.route === "page-" + I.id, I), "the broken button makes nothing and says its target is gone");
    await p.click(".afe-ext-button >> nth=2 >> .pgb-b"); await p.waitForFunction(() => !!S.openId && !document.querySelector("#drawer").hidden, null, { timeout: 10000 });
    ok(await ev(I => S.tasks[S.openId].projectId === I.proj && !S.tasks[S.openId].deletedAt, I), "Report a bug adds a task to the project and opens it");
    await ev(() => closeDrawer());
    // edit the first button: label and action (a template instead of a status)
    await p.click(".afe-ext-button >> nth=0 >> .pgb-edit", { force: true }); await p.waitForSelector('form[data-form="pgb"]', { timeout: 10000 });
    const dlg = await ev(() => { const f = document.querySelector('form[data-form="pgb"]'); return f.label.value + ":" + f.kind.value + ":" + f["t-status"].value + ":" + [...f.querySelectorAll("[data-pgb-for]")].filter(x => !x.hidden).map(x => x.dataset.pgbFor).join(","); });
    await p.fill('form[data-form="pgb"] input[name="label"]', "Start a meeting"); await p.selectOption('form[data-form="pgb"] select[name="kind"]', "page");
    const shown = await ev(() => [...document.querySelectorAll('form[data-form="pgb"] [data-pgb-for]')].filter(x => !x.hidden).map(x => x.dataset.pgbFor).join(","));
    await p.selectOption('form[data-form="pgb"] select[name="t-page"]', I.tpl); await p.click('form[data-form="pgb"] button.primary');
    await p.waitForFunction(I => AFP.get(I.id).body.includes("[[button:page|" + I.tpl + "|Start a meeting]]"), I, { timeout: 10000 });
    ok(dlg === "Mark as ready:status:ready:status" && shown === "page" && await ev(I => !AFP.get(I.id).body.includes("Mark as ready") && AFP.get(I.id).body.startsWith("Intro"), I), "Edit shows the button's settings, switches the target chooser with the action and saves the new line: " + dlg + " → " + shown);
    await p.click(".afe-ext-button >> nth=0 >> .pgb-b"); await p.waitForFunction(I => S.route.startsWith("page-") && S.route !== "page-" + I.id, I, { timeout: 10000 });
    const made = await ev(I => { const n = AFP.get(S.route.slice(5)); return n.parentId === I.id && AFP.titleOf(n) === "Meeting notes" && /## Agenda/.test(n.body) && /- Meeting notes/.test(n.body) && !/\{\{/.test(n.body); }, I);
    ok(made, "the button makes a sub-page from the template, its variables filled in, and opens it");
    // the slash command adds a default button; a published page leaves buttons out
    const r = await ev(async I => { const pub = DocsPublish.pageDoc(I.id); return { pub: pub.md, slash: !!(AFE.slashItems ? AFE.slashItems().find(x => x.id === "pgb-button") : true), md: AFP.buttons.buttonMd("status", "ready", "Mark as ready") }; }, I);
    ok(r.slash && r.md === "[[button:status|ready|Mark as ready]]" && !/button:/.test(r.pub) && /Intro/.test(r.pub), "the slash command is registered; a published page leaves the buttons out: " + JSON.stringify(r.pub));
  });

  /* IG-57: whiteboards as JSON Canvas files. A board's Export menu writes a .canvas file (nodes and edges; a pen stroke
     is left out with a notice); Pages → Import reads one back as a new whiteboard page that passes the board model and
     opens. */
  await T("IG-57", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("whiteboard"); const M = TrellisEdgeless; let z = null; const k = () => (z = M.keyBetween(z, null));
      const doc = AFP.create({ title: "Roadmap", body: "Where we go" }).id, b = AFP.create({ title: "Flow board" }).id;
      const els = [{ id: "fr", type: "frame", x: 0, y: 0, w: 700, h: 400, z: k(), title: "Flow" }, { id: "a", type: "shape", kind: "rounded", x: 40, y: 60, w: 160, h: 80, z: k(), text: "Start", style: { fill: "green" } },
        { id: "b", type: "sticky", x: 320, y: 60, w: 140, h: 140, z: k(), text: "Idea", style: { fill: "yellow" } }, { id: "card", type: "embed", x: 40, y: 220, w: 280, h: 120, z: k(), doc },
        { id: "pen", type: "stroke", tool: "pen", x: 500, y: 300, w: 20, h: 20, z: k(), pts: [0, 0, 20, 20] }, { id: "c", type: "connector", from: { id: "a", a: [1, 0.5] }, to: { id: "b", a: [0, 0.5] }, z: k(), text: "then" }];
      const bad = M.validateBoard(els); AFP.update(b, { mode: "edgeless", edgeless: els }); return { doc, b, bad }; });
    await ev(I => go("page-" + I.b), I); await p.waitForSelector("#viewBody [data-act=edg-export-m]", { timeout: 20000 });
    await p.click("#viewBody [data-act=edg-export-m]");
    const [d] = await Promise.all([p.waitForEvent("download"), p.click('#viewBody .edg-menu [data-act=edg-export][data-v="canvas:board"]')]);
    const text = require("fs").readFileSync(await d.path(), "utf8"), cv = JSON.parse(text);
    ok(I.bad === null && d.suggestedFilename() === "Flow board.canvas" && cv.nodes.map(n => n.type + ":" + n.id).join(",") === "group:fr,text:a,text:b,file:card" && cv.nodes[1].color === "4" && cv.nodes[3].file === "Roadmap.md" && cv.nodes.every(n => [n.x, n.y, n.width, n.height].every(Number.isInteger)),
      "Export → Board as JSON Canvas writes the nodes: " + d.suggestedFilename() + " " + cv.nodes.map(n => n.type + ":" + n.id).join(","));
    ok(cv.edges.length === 1 && cv.edges[0].fromNode === "a" && cv.edges[0].toNode === "b" && cv.edges[0].fromSide === "right" && cv.edges[0].toSide === "left" && cv.edges[0].toEnd === "arrow" && cv.edges[0].label === "then", "and the connector as an edge: " + JSON.stringify(cv.edges));
    const said = await p.waitForFunction(() => [...document.querySelectorAll(".toast")].some(t => /1 elements have no JSON Canvas form/.test(t.textContent)), null, { timeout: 10000 }).then(() => true, () => false);
    ok(said, "the pen stroke has no form in the format: a notice says one element was left out");
    const R = await ev(async text => { const f = new File([text], "Flow copy.canvas", { type: "application/json" });
      let hit = false; for (const i of AFP.importers) { if (i.match && await i.match(f)) { hit = true; const r = await i.run(f, null); const pg = AFP.get(r.pages[0].id);
        return { hit, title: AFP.titleOf(pg), mode: pg.mode, types: pg.edgeless.map(e => e.type).join(","), bad: TrellisEdgeless.validateBoard(pg.edgeless), id: pg.id, fresh: pg.edgeless.every(e => !["fr", "a", "b", "card", "c"].includes(e.id)), conn: pg.edgeless.find(e => e.type === "connector"), ids: pg.edgeless.map(e => e.id), doc: (pg.edgeless.find(e => e.type === "embed") || {}).doc }; } }
      return { hit }; }, text);
    ok(R.hit && R.title === "Flow copy" && R.mode === "edgeless" && R.types === "frame,note,note,embed,connector" && R.bad === null && R.fresh && R.doc === I.doc, "Pages → Import takes the .canvas file as a new whiteboard: " + JSON.stringify([R.title, R.mode, R.types, R.bad]));
    ok(R.conn && R.ids.includes(R.conn.from.id) && R.ids.includes(R.conn.to.id) && R.conn.text === "then" && String(R.conn.from.a) === "1,0.5", "the edge is a connector between the new elements, its side kept");
    await ev(R => go("page-" + R.id), R); await p.waitForSelector("#viewBody .edg", { timeout: 20000 });
    const shown = await p.waitForFunction(() => /Start/.test(document.querySelector("#viewBody .edg").textContent) && /Idea/.test(document.querySelector("#viewBody .edg").textContent), null, { timeout: 15000 }).then(() => true, () => false);
    const junk = await ev(async () => { const f = new File(['{"nodes": "no"}'], "bad.canvas"); const n = AFP.pages({ all: true }).length; let err = ""; for (const i of AFP.importers) { if (i.match && await i.match(f)) { try { await i.run(f, null); } catch (e) { err = String(e.message || e); } break; } } return { err, same: AFP.pages({ all: true }).length === n }; });
    ok(shown && /not a JSON Canvas file/.test(junk.err) && junk.same, "the imported board opens and shows its text; a file that is not a canvas is refused and makes no page: " + junk.err);
  });

  /* IG-58: reading time. A page of 100 words or more shows the minutes it takes to read under its title, following the
     text at the next redraw; a short page shows none; an editor's count line ends with the same figure. */
  await T("IG-58", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor"); const words = n => Array.from({ length: n }, (_, i) => "word" + i).join(" ");
      return { id: AFP.create({ title: "Long read", body: "# Heading\n\n" + words(450) }).id, short: AFP.create({ title: "Short", body: words(99) }).id,
        m: [AFE.readMinutes(""), AFE.readMinutes("# \n\n---"), AFE.readMinutes("one"), AFE.readMinutes(words(200)), AFE.readMinutes(words(201)), AFE.readMinutes(words(1000)), AFE.readMinutes("```\n" + words(400) + "\n```"), AFE.readMinutes(null), AFE.readMinutes("**" + words(200) + "** [x](https://example.org/a/b/c)")], cjk: AFE.readMinutes("今日は良い天気ですね。".repeat(60)),
        rt: [AFP.readTime(null), AFP.readTime({ body: words(99) }), AFP.readTime({ body: words(100) }), AFP.readTime({ body: words(900) })] }; });
    ok(I.m.join(",") === "0,0,1,1,2,5,2,0,2" && I.cjk >= 1 && I.cjk <= 4, "minutes: 200 words a minute, at least one for any text, none without words; markup and addresses do not count; a text without spaces is split into words: " + I.m.join(",") + " / " + I.cjk);
    ok(I.rt.join(",") === "0,0,1,5", "a page's reading time starts at 100 words: " + I.rt.join(","));
    await ev(I => go("page-" + I.id), I); await p.waitForSelector(".pgr-rt", { timeout: 15000 });
    const chip = await ev(() => document.querySelector(".pgr-rt").textContent);
    ok(chip === "3 min read", "the page shows its reading time under the title: " + chip);
    await ev(I => { AFP.update(I.id, { body: AFP.get(I.id).body + " " + Array.from({ length: 160 }, (_, i) => "more" + i).join(" ") }); render(); }, I);
    const later = await p.waitForFunction(() => { const c = document.querySelector(".pgr-rt"); return !!c && c.textContent === "4 min read"; }, null, { timeout: 15000 }).then(() => true, () => false);
    ok(later, "it follows the text at the next redraw");
    await ev(I => go("page-" + I.short), I); await p.waitForFunction(I => S.route === "page-" + I.short && !!document.querySelector(`[data-afp-title="${I.short}"]`), I, { timeout: 15000 });
    const line = await ev(() => { const h = document.createElement("div"); document.body.appendChild(h); AFE.mount(h, { value: Array.from({ length: 450 }, (_, i) => "w" + i).join(" "), readOnly: true }); const t = h.querySelector(".afe-count").textContent; h.remove(); return { none: !document.querySelector(".pgr-rt"), t }; });
    ok(line.none && /^450 words · [\d,.\s]+ characters · 3 min read$/.test(line.t), "a short page shows none; an editor's count line ends with the reading time: " + line.t);
  });

  /* IG-59: move one block to another page from its own menu. The block menu of a block in a page has "Move to…"; picking
     a page moves that block (and only it) to the end of the other page's text; a locked page is not offered. */
  await T("IG-59", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor");
      return { a: AFP.create({ title: "Source page", body: "First paragraph\n\n## Moving heading\n\nLast paragraph" }).id, b: AFP.create({ title: "Target page", body: "Already here" }).id, c: AFP.update(AFP.create({ title: "Target locked", body: "x" }).id, { locked: true }) || 1 }; });
    await ev(I => go("page-" + I.a), I); await p.waitForSelector(".afp-doc .afe-ed h2", { timeout: 15000 });
    await p.hover(".afp-doc .afe-ed h2"); await p.waitForSelector(".afp-doc .afe-grip", { state: "visible", timeout: 10000 }); await p.click(".afp-doc .afe-grip");
    await p.waitForSelector(".afe-block-menu", { timeout: 10000 });
    const item = p.locator(".afe-block-menu [role=menuitem], .afe-block-menu button, .afe-block-menu .afe-mi").filter({ hasText: "Move to…" }).first();
    ok(await item.count() === 1, "the block menu has Move to…");
    await item.click(); await p.waitForSelector("#pgx-mq", { timeout: 10000 }); await p.fill("#pgx-mq", "Target");
    await p.waitForFunction(() => document.querySelectorAll('#pgx-mres [data-act="pgx-move-to"]').length > 0, null, { timeout: 10000 });
    const offered = await ev(() => [...document.querySelectorAll('#pgx-mres [data-act="pgx-move-to"]')].map(b => b.textContent.trim()));
    ok(offered.includes("Target page") && !offered.includes("Target locked") && !offered.includes("Source page"), "the dialog offers other pages by name, not a locked one, not this one: " + offered.join(" | "));
    await p.click('#pgx-mres [data-act="pgx-move-to"][data-k="page"]:has-text("Target page")');
    await p.waitForFunction(I => /Moving heading/.test(AFP.get(I.b).body) && !/Moving heading/.test(AFP.get(I.a).body), I, { timeout: 10000 });
    const r = await ev(I => ({ a: AFP.get(I.a).body, b: AFP.get(I.b).body, shown: !document.querySelector(".afp-doc .afe-ed h2"), toast: [...document.querySelectorAll(".toast")].some(t => /Moved 1 block to Target page/.test(t.textContent)) }), I);
    ok(r.a === "First paragraph\n\nLast paragraph" && r.b === "Already here\n\n## Moving heading" && r.shown && r.toast, "only that block moves, to the end of the other page, as Markdown; a notice names the page: " + JSON.stringify([r.a, r.b]));
  });

  /* IG-60: fold headings and lists. The block menu of a heading folds its section (a page card in it included); a
     list folds its sub-items; the text is not changed; a fold survives a redraw and leaving the page; the "⋯" opens
     it; the caret landing in a fold opens it; Page More folds and unfolds all. */
  await T("IG-60", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor"); localStorage.removeItem("trellis-page-folds-v1");
      const card = AFP.create({ title: "Carded page", body: "x" }).id;
      const id = AFP.create({ title: "Folding", body: "Lead\n\n# One\n\nUnder one\n\n## One A\n\nDeep text\n\n[[page:" + card + "]]\n\nAfter card\n\n# Two\n\n- top\n  - nested item\n- second\n\nEnd text" }).id;
      return { id, card, body: AFP.get(id).body, at: AFP.get(id).updatedAt }; });
    await ev(I => go("page-" + I.id), I); await p.waitForSelector(".afp-body .afe-ed h1", { timeout: 15000 });
    const vis = () => ev(() => { const texts = []; for (const w = document.createTreeWalker(document.querySelector(".afp-body"), NodeFilter.SHOW_TEXT); w.nextNode();) texts.push(w.currentNode);
      const shown = t => texts.some(n => n.nodeValue.trim() === t && n.parentElement.getClientRects().length > 0), card = document.querySelector(".afp-body > :not(.afp-seg)");
      return ["Lead", "One", "Under one", "One A", "Deep text", "After card", "Two", "top", "nested item", "second", "End text"].map(t => (shown(t) ? 1 : 0)).join("") + (card && card.getClientRects().length ? "C" : "c"); });
    const menu = async (sel, label) => { await p.hover(sel); await p.waitForSelector(".afp-doc .afe-grip", { state: "visible", timeout: 10000 }); await p.click(".afp-doc .afe-grip:visible"); await p.waitForSelector(".afe-block-menu", { timeout: 10000 });
      const it = p.locator(".afe-block-menu .afe-mi").filter({ hasText: new RegExp("^\\S*\\s*" + label + "$") }).first(); const n = await it.count(); if (n) await it.click(); else await p.keyboard.press("Escape"); return n; };
    const v0 = await vis();
    ok(v0 === "11111111111C" && await ev(() => !(document.getElementById("pgf-style") || {}).textContent), "nothing is folded at first: " + v0);
    ok(await menu(".afp-body .afe-ed h1 >> nth=0", "Fold") === 1, "a heading's block menu has Fold");
    await p.waitForFunction(() => AFP.folds.keys(document.querySelector(".afp-body").dataset.afpDoc).size === 1, null, { timeout: 10000 });
    const v1 = await vis(), mark = await ev(() => getComputedStyle(document.querySelector(".afp-body .afe-ed h1"), "::after").content);
    ok(v1 === "11000011111c" && /⋯/.test(mark), "folding a top heading hides its section, the lower heading and the page card in it, up to the next top heading; it shows ⋯: " + v1);
    const same = await ev(I => ({ body: AFP.get(I.id).body === I.body, at: AFP.get(I.id).updatedAt === I.at, cls: document.querySelector(".afp-body .afe-ed h1").className, ls: Object.keys(JSON.parse(localStorage.getItem("trellis-page-folds-v1")))[0] === I.id }), I);
    ok(same.body && same.at && !/pgf/.test(same.cls) && same.ls, "the page's text and its edit time are unchanged, the editor's blocks carry no fold marks, the fold is kept on this device under the page: " + JSON.stringify(same));
    await ev(() => { go("inbox"); }); await ev(I => go("page-" + I.id), I); await p.waitForSelector(".afp-body .afe-ed h1", { timeout: 15000 });
    await p.waitForFunction(() => !!(document.getElementById("pgf-style") || {}).textContent, null, { timeout: 10000 });
    ok(await vis() === "11000011111c", "the fold is still there after leaving the page and coming back");
    ok(await menu(".afp-body .afe-ed ul >> nth=0", "Fold") === 1, "a list with sub-items has Fold too");
    await p.waitForFunction(() => AFP.folds.keys(document.querySelector(".afp-body").dataset.afpDoc).size === 2, null, { timeout: 10000 });
    const v2 = await vis();
    ok(v2 === "11000011011c", "folding the list hides its sub-item only: " + v2);
    // the ⋯ after the folded heading opens it
    const box = await ev(() => { const h = document.querySelector(".afp-body .afe-ed h1"), r = document.createRange(); r.selectNodeContents(h); const rs = r.getClientRects(), last = rs[rs.length - 1]; return { x: last.right + 14, y: (last.top + last.bottom) / 2 }; });
    await p.mouse.click(box.x, box.y);
    await p.waitForFunction(() => AFP.folds.keys(document.querySelector(".afp-body").dataset.afpDoc).size === 1, null, { timeout: 10000 });
    ok(await vis() === "11111111011C", "a click on the ⋯ after the heading opens its section");
    // the caret landing inside a folded list opens it
    await ev(() => { const li = [...document.querySelectorAll(".afp-body .afe-ed li")].find(x => x.textContent.trim() === "nested item"), r = document.createRange(); r.selectNodeContents(li); r.collapse(false); document.querySelector(".afp-body .afe-ed ul").closest(".afe-ed").focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await p.waitForFunction(() => AFP.folds.keys(document.querySelector(".afp-body").dataset.afpDoc).size === 0, null, { timeout: 10000 });
    ok(await vis() === "11111111111C" && await ev(() => localStorage.getItem("trellis-page-folds-v1") === null), "a fold opens when the caret lands inside it; with none left the device keeps nothing");
    // Page More: Fold all, then Unfold all
    const more = async label => { await ev(I => ACT["afp-more"](document.body, null, { v: I.id }), I); await p.waitForSelector('#modalWrap [data-act="pgf-all"]', { timeout: 10000 }); const t = (await p.locator('#modalWrap [data-act="pgf-all"]').innerText()).trim(); await p.click('#modalWrap [data-act="pgf-all"]'); return t; };
    const l1 = await more(); await p.waitForFunction(() => AFP.folds.keys(document.querySelector(".afp-body").dataset.afpDoc).size === 4, null, { timeout: 10000 }); const v3 = await vis();
    const l2 = await more(); await p.waitForFunction(() => AFP.folds.keys(document.querySelector(".afp-body").dataset.afpDoc).size === 0, null, { timeout: 10000 }); const v4 = await vis();
    ok(l1 === "Fold all" && v3 === "11000010000c" && l2 === "Unfold all" && v4 === "11111111111C" && await ev(I => AFP.get(I.id).body === I.body, I), "Page More folds every heading and list, then opens them all; the text is still the same: " + [l1, v3, l2, v4].join(" "));
  });

  /* IG-61: unlinked mentions, merge and random page on ordinary pages. A page lists the pages that name it without a
     link, and Link turns the mention into one (undo puts it back); Merge into… moves text, sub-pages and links to the
     other page and puts the old one in the Trash; Open a random page opens another page. */
  await T("IG-61", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor");
      const t = AFP.create({ title: "Heat pump", body: "About the pump." }).id, kid = AFP.create({ title: "Pump kid", parentId: t, body: "k" }).id;
      const a = AFP.create({ title: "Mentions it", body: "Intro line\n\nWe may buy a heat pump next year.\n\n`heat pump` in code" }).id;
      const b = AFP.create({ title: "Links it", body: "See [[page:" + t + "|the pump]] and [[Heat pump#Costs]] and the heat pump." }).id;
      const c = AFP.create({ title: "Other", body: "Nothing here about heating. Heat pumps are plural." }).id;
      const dst = AFP.create({ title: "Heating", body: "Existing text." }).id;
      const task = createTask({ title: "IG-61 task", notes: "Read [[page:" + t + "]] first" }).id;
      return { t, kid, a, b, c, dst, task }; });
    await ev(I => go("page-" + I.t), I); await p.waitForSelector(".pgl-um", { timeout: 15000 });
    const rows = await ev(() => [...document.querySelectorAll(".pgl-um .pgl-row")].map(r => r.querySelector(".afp-kid").innerText.replace(/\s+/g, " ").trim() + (r.querySelector('[data-act="pgl-link"]') ? " +" : "")));
    ok(rows.length === 1 && rows[0] === "Mentions it We may buy a heat pump next year. +", "the page lists the one page that names it without a link, with the line around the mention: " + JSON.stringify(rows));
    await p.click('.pgl-um [data-act="pgl-link"]');
    await p.waitForFunction(I => /\[\[page:/.test(AFP.get(I.a).body), I, { timeout: 10000 });
    const linked = await ev(I => ({ body: AFP.get(I.a).body, gone: !document.querySelector(".pgl-um"), back: [...document.querySelectorAll(".afp-back:not(.pgl-um) .afp-kid")].map(x => x.innerText.trim()) }), I);
    ok(linked.body === "Intro line\n\nWe may buy a [[page:" + I.t + "|heat pump]] next year.\n\n`heat pump` in code" && linked.gone && linked.back.includes("Mentions it"), "Link turns the first plain mention into a link with the words as written; the page moves to Linked from: " + JSON.stringify(linked));
    await p.click(".toast button"); await p.waitForFunction(I => !/\[\[page:/.test(AFP.get(I.a).body), I, { timeout: 10000 });
    await p.waitForSelector(".pgl-um", { timeout: 10000 });
    ok(await ev(I => AFP.get(I.a).body === "Intro line\n\nWe may buy a heat pump next year.\n\n`heat pump` in code", I), "Undo puts the text back and the mention is listed again");
    // merge the page into another
    await ev(I => ACT["afp-more"](document.body, null, { v: I.t }), I); await p.waitForSelector('#modalWrap [data-act="pgl-merge"]', { timeout: 10000 });
    const items = await ev(() => ["pgl-random", "pgl-merge"].map(a => document.querySelector('#modalWrap [data-act="' + a + '"]').innerText.trim()));
    await p.click('#modalWrap [data-act="pgl-merge"]'); await p.waitForSelector("#afp-pq", { timeout: 10000 }); await p.fill("#afp-pq", "Heating");
    await p.click('#afp-pres [data-act="afp-pick"]:has-text("Heating")'); await p.waitForSelector('#modalWrap [data-act="pgl-merge-do"]', { timeout: 10000 });
    const ask = await ev(() => document.querySelector("#modalWrap h2").textContent);
    await p.click('#modalWrap [data-act="pgl-merge-do"]');
    await p.waitForFunction(I => String(S.route) === "page-" + I.dst && !!AFP.get(I.t).deletedAt, I, { timeout: 10000 });
    const m = await ev(I => ({ dst: AFP.get(I.dst).body, kid: AFP.get(I.kid).parentId === I.dst && !AFP.get(I.kid).deletedAt, b: AFP.get(I.b).body, task: S.tasks[I.task].notes, toast: [...document.querySelectorAll(".toast")].some(x => /Merged into Heating/.test(x.textContent)) }), I);
    ok(items.join("|") === "Open a random page|Merge into…" && ask === "Merge “Heat pump” into “Heating”?", "Page More has both entries and the merge asks first: " + items.join("|") + " / " + ask);
    ok(m.dst === "Existing text.\n\n## Heat pump\n\nAbout the pump." && m.kid && m.toast, "the text is added under a heading with the old title, the sub-page moves and is not trashed: " + JSON.stringify(m.dst));
    ok(m.b === "See [[page:" + I.dst + "|the pump]] and [[page:" + I.dst + "#Costs|Heat pump]] and the heat pump." && m.task === "Read [[page:" + I.dst + "]] first", "links by id and by title, in pages and task notes, now point at the other page: " + JSON.stringify([m.b, m.task]));
    ok(await ev(I => AFP.links.merge(I.c, I.c) === false && (AFP.update(I.c, { locked: true }), AFP.links.merge(I.c, I.dst)) === false && !AFP.get(I.c).deletedAt, I), "a page is not merged into itself, and a locked page is not merged");
    // random page: never the current one; the palette has the command
    const rnd = await ev(I => { const seen = new Set(); for (let i = 0; i < 60; i++) seen.add(AFP.links.random(I.dst).id); return { self: seen.has(I.dst), trashed: seen.has(I.t), n: seen.size, pal: PAL_EXTRA.some(x => { try { return (typeof x.label === "function" ? x.label() : x.label) === "Open a random page"; } catch (e) { return false; } }) }; }, I);
    await ev(I => ACT["pgl-random"](document.body, null, { v: I.dst }), I); await p.waitForFunction(I => /^page-/.test(String(S.route)) && String(S.route) !== "page-" + I.dst, I, { timeout: 10000 });
    ok(!rnd.self && !rnd.trashed && rnd.n > 1 && rnd.pal, "a random page is another page, never this one or a trashed one, and the command palette offers it: " + JSON.stringify(rnd));
  });

  /* IG-62: bookmark a heading or block and group bookmarks. The block menu adds and removes a bookmark without
     changing the page's text; the list shows bookmarks by group and page, opens the page at the block, sets a group,
     removes one; a bookmark follows its block when text is added above it and says so when the block is rewritten. */
  await T("IG-62", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor");
      const a = AFP.create({ title: "Bookmarked page", body: "Intro\n\n## Budget\n\nNumbers here\n\n## Risks\n\nSame line\n\nSame line" }).id;
      const b = AFP.create({ title: "Other page", body: "Elsewhere\n\n## Later" }).id;
      return { a, b, body: AFP.get(a).body }; });
    await ev(I => go("page-" + I.a), I); await p.waitForSelector(".afp-body .afe-ed h2", { timeout: 15000 });
    const menu = async (sel, label) => { await p.hover(sel); await p.waitForSelector(".afp-doc .afe-grip", { state: "visible", timeout: 10000 }); await p.click(".afp-doc .afe-grip:visible"); await p.waitForSelector(".afe-block-menu", { timeout: 10000 });
      const it = p.locator(".afe-block-menu .afe-mi").filter({ hasText: new RegExp("^\\S*\\s*" + label + "$") }).first(); const n = await it.count(); if (n) await it.click(); else await p.keyboard.press("Escape"); return n; };
    ok(await menu(".afp-body .afe-ed h2 >> nth=0", "Bookmark") === 1, "a heading's block menu has Bookmark");
    await p.waitForFunction(I => (AFP.get(I.a).bmarks || []).length === 1, I, { timeout: 10000 });
    ok(await menu(".afp-body .afe-ed p >> nth=3", "Bookmark") === 1, "so has any other block");
    await p.waitForFunction(I => (AFP.get(I.a).bmarks || []).length === 2, I, { timeout: 10000 });
    const st = await ev(I => ({ m: AFP.get(I.a).bmarks.map(b => [b.key, b.label, b.group || ""]), body: AFP.get(I.a).body === I.body, toast: [...document.querySelectorAll(".toast")].some(t => /Bookmarked “Same line”/.test(t.textContent)) }), I);
    ok(JSON.stringify(st.m) === JSON.stringify([["h2|Budget|0", "Budget", ""], ["p|Same line|1", "Same line", ""]]) && st.body && st.toast, "the bookmarks are kept on the page by block (the second of two equal lines is told apart); the text is unchanged: " + JSON.stringify(st));
    ok(await menu(".afp-body .afe-ed h2 >> nth=0", "Bookmark") === 0 && await menu(".afp-body .afe-ed h2 >> nth=0", "Remove bookmark") === 1, "a bookmarked block offers Remove bookmark instead");
    await p.waitForFunction(I => AFP.get(I.a).bmarks.length === 1, I, { timeout: 10000 });
    await ev(I => { AFP.bookmarks.add(I.a, "h2|Budget|0", "Budget"); AFP.bookmarks.add(I.b, "h2|Later|0", "Later"); }, I);
    // the list: groups, jump, remove
    await ev(I => ACT["afp-more"](document.body, null, { v: I.a }), I); await p.waitForSelector('#modalWrap [data-act="pgk-open"]', { timeout: 10000 }); await p.click('#modalWrap [data-act="pgk-open"]');
    await p.waitForSelector("#modalWrap .pgk-row", { timeout: 10000 });
    const rowsOf = () => ev(() => [...document.querySelectorAll("#modalWrap .pgk-list > *")].map(x => (x.tagName === "H3" ? "#" + x.textContent : x.querySelector(".afp-kid").innerText.replace(/\s+/g, " ").trim())));
    const r0 = await rowsOf();
    ok(JSON.stringify(r0) === JSON.stringify(["#No group", "Same line Bookmarked page", "Budget Bookmarked page", "Later Other page"]), "the list shows every page's bookmarks, by page: " + JSON.stringify(r0));
    await p.fill('#modalWrap .pgk-row:has-text("Later") .pgk-in', "Money"); await p.locator('#modalWrap .pgk-row:has-text("Later") .pgk-in').blur();
    await p.waitForFunction(() => document.querySelectorAll("#modalWrap .pgk-list h3").length === 2, null, { timeout: 10000 }); // the list is drawn again
    await p.fill('#modalWrap .pgk-row:has-text("Budget") .pgk-in', "Money"); await p.locator('#modalWrap .pgk-row:has-text("Budget") .pgk-in').blur();
    await p.waitForFunction(() => { const h = document.querySelector("#modalWrap .pgk-list h3"); return !!h && h.nextElementSibling.textContent.includes("Budget"); }, null, { timeout: 10000 });
    const r1 = await rowsOf(), opts = await ev(() => [...document.querySelectorAll("#pgk-groups option")].map(o => o.value));
    ok(JSON.stringify(r1) === JSON.stringify(["#Money", "Budget Bookmarked page", "Later Other page", "#No group", "Same line Bookmarked page"]) && opts.join() === "Money", "a bookmark can be put in a group; groups come first and are offered for the next one: " + JSON.stringify([r1, opts]));
    await ev(I => AFP.update(I.a, { body: "A new first line\n\n" + AFP.get(I.a).body }), I);
    await p.click('#modalWrap .pgk-row:has-text("Later") [data-act="pgk-go"]');
    await p.waitForFunction(I => String(S.route) === "page-" + I.b && AFP.bookmarks.at === AFP.get(I.b).bmarks[0].id, I, { timeout: 10000 });
    ok(await ev(() => { const h = document.querySelector(".afp-body .afe-ed h2"); return h.textContent === "Later" && h.classList.contains("afe-flash"); }), "a click opens the other page at the bookmarked heading and flashes it");
    await ev(I => AFP.bookmarks.jump(I.a, AFP.get(I.a).bmarks.find(b => b.label === "Budget").id), I);
    await p.waitForFunction(I => String(S.route) === "page-" + I.a && !!document.querySelector(".afp-body .afe-ed h2.afe-flash"), I, { timeout: 10000 });
    ok(await ev(() => document.querySelector(".afp-body .afe-ed h2.afe-flash").textContent === "Budget"), "the bookmark still finds its heading after a line was added above it");
    await ev(I => { AFP.update(I.b, { body: "Elsewhere\n\n## Much later" }); go("page-" + I.b); }, I); await p.waitForSelector(".afp-body .afe-ed h2", { timeout: 15000 });
    await ev(I => { AFP.bookmarks.at = ""; AFP.bookmarks.jump(I.b, AFP.get(I.b).bmarks[0].id); }, I);
    await p.waitForFunction(() => [...document.querySelectorAll(".toast")].some(t => /has changed or is gone/.test(t.textContent)), null, { timeout: 15000 });
    await ev(() => ACT["pgk-open"]()); await p.waitForSelector("#modalWrap .pgk-row", { timeout: 10000 });
    await p.click('#modalWrap .pgk-row:has-text("Later") [data-act="pgk-del"]'); await p.waitForFunction(I => AFP.get(I.b).bmarks.length === 0, I, { timeout: 10000 });
    const r2 = await rowsOf(), pal = await ev(() => PAL_EXTRA.some(x => { try { return (typeof x.label === "function" ? x.label() : x.label) === "Bookmarks"; } catch (e) { return false; } }));
    ok(JSON.stringify(r2) === JSON.stringify(["#Money", "Budget Bookmarked page", "#No group", "Same line Bookmarked page"]) && pal, "a rewritten block says so when its bookmark is opened; Remove takes a bookmark off the list; the command palette has Bookmarks: " + JSON.stringify(r2));
  });

  /* IG-63: graph time-lapse. The graph has a Time-lapse button; while it runs only the nodes made up to the moment
     shown are drawn (their labels tell), the slider moves through time, Play runs to the end, Close shows all again. */
  await T("IG-63", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor"); const day = 86400000, t0 = Date.UTC(2020, 0, 1);
      const ids = ["Lapse one", "Lapse two", "Lapse three", "Lapse four"].map((title, i) => { const pg = AFP.create({ title, body: "x" }); AFP.update(pg.id, { createdAt: t0 + i * 100 * day }); return pg.id; });
      AFP.update(ids[1], { body: "to [[page:" + ids[0] + "|one]]" }); AFP.update(ids[3], { body: "to [[page:" + ids[2] + "|three]]" });
      return { ids, t0, day }; });
    await ev(() => go("graph")); await p.waitForSelector("#zk-canvas", { timeout: 20000 });
    await p.waitForSelector('.zk-gwrap .zk-lapse', { timeout: 20000 });
    const mine = () => ev(() => ZK.perf.labels.map(l => l.full).filter(t => /^Lapse /.test(t)).sort());
    const lapseAt = t => ev(([t]) => { const g = ZK.graph(); const was = g.lapse; g.lapse = { t }; ZK.drawGraph(document.getElementById("zk-canvas")); const out = ZK.perf.labels.map(l => l.full).filter(x => /^Lapse /.test(x)).sort(); g.lapse = was; ZK.drawGraph(document.getElementById("zk-canvas")); return out; }, [t]);
    await ev(() => { const u = ZK.test.gui ? ZK.test.gui() : null; if (u) u.titles = true; });
    const all0 = await mine();
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.click('.zk-gwrap .zk-lapse'); await p.waitForSelector(".zkl-bar", { timeout: 15000 });
    const s0 = await ev(() => ({ st: ZK.lapse.state(), out: document.querySelector(".zkl-bar output").textContent, btn: document.querySelector('.zkl-bar [data-act="zkl-play"]').getAttribute("aria-label"), focus: document.activeElement === document.querySelector('.zkl-bar [data-act="zkl-play"]') }));
    ok(all0.length === 4 && s0.st && s0.st.playing === false && s0.st.frac === 0 && s0.btn === "Play" && s0.focus && /1 of \d+$/.test(s0.out), "with reduced motion the time-lapse opens paused at the first node, with a bar that has the focus: " + JSON.stringify([all0.length, s0]));
    const mid = await lapseAt(I.t0 + 150 * I.day), early = await lapseAt(I.t0 - 1);
    ok(JSON.stringify(mid) === JSON.stringify(["Lapse one", "Lapse two"]) && early.length === 0, "at a moment in time only what was made by then is drawn: " + JSON.stringify([mid, early]));
    const hit = await ev(I => { const g = ZK.graph(), c = g.cache, cv = document.getElementById("zk-canvas"), r = cv.getBoundingClientRect(), i = c.nodes.findIndex(n => n.p.id === I.ids[3]), x = r.left + c.x[i] * g.view.s + g.view.tx, y = r.top + c.y[i] * g.view.s + g.view.ty;
      const hov = () => { cv.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true })); cv.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: true })); return g.hover; };
      g.lapse = { t: I.t0 + 150 * I.day }; g.hover = null; const hidden = hov(); g.lapse = null; g.hover = null; const shown = hov(); g.hover = null; ZK.lapse.seek(0); return { hidden, shown: shown === I.ids[3] }; }, I);
    ok(hit.hidden === null && hit.shown, "a node not yet shown cannot be hovered or opened: " + JSON.stringify(hit));
    await p.locator(".zkl-range").fill("1000");
    await p.waitForFunction(() => ZK.lapse.state().frac === 1, null, { timeout: 10000 });
    const end = await ev(() => ({ out: document.querySelector(".zkl-bar output").textContent, n: ZK.perf.labels.filter(l => /^Lapse /.test(l.full)).length, st: ZK.lapse.state() }));
    ok(end.n === 4 && new RegExp("(\\d+) of \\1$").test(end.out) && /\d{4}/.test(end.out), "the slider moves through time; at the end everything is there and the bar shows the date and the count: " + JSON.stringify(end));
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await ev(() => { ZK.lapse.seek(0); }); await p.click('.zkl-bar [data-act="zkl-play"]');
    const playing = await ev(() => ({ st: ZK.lapse.state().playing, label: document.querySelector('.zkl-bar [data-act="zkl-play"]').getAttribute("aria-label") }));
    await p.waitForFunction(() => { const s = ZK.lapse.state(); return s && s.frac === 1 && !s.playing; }, null, { timeout: 45000 });
    ok(playing.st === true && playing.label === "Pause", "Play runs the time-lapse to the end and stops there: " + JSON.stringify(playing));
    await ev(() => render()); await p.waitForSelector(".zkl-bar", { timeout: 10000 });
    ok(await ev(() => ZK.lapse.state().frac === 1 && document.querySelectorAll(".zkl-bar").length === 1), "a redraw of the view keeps the bar and its place in time");
    await p.focus(".zkl-range"); await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector(".zkl-bar"), null, { timeout: 10000 });
    const closed = await ev(() => ({ st: ZK.lapse.state(), lapse: ZK.graph().lapse, focus: document.activeElement === document.querySelector(".zk-gwrap .zk-lapse"), n: ZK.perf.labels.filter(l => /^Lapse /.test(l.full)).length }));
    ok(closed.st === null && closed.lapse === null && closed.focus && closed.n === 4, "Esc closes it: the whole graph is back and the focus returns to the button: " + JSON.stringify(closed));
  });

  /* IG-64: news posts. The slash command adds a news block for the page; the block lists the page's sub-pages newest
     first with date, title and the start of the text; New post makes a sub-page dated today; a post's date can be
     changed; twelve posts show ten and "Show all"; another page can show this page's news. */
  await T("IG-64", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor"); const day = 86400000, now = Date.now();
      const par = AFP.create({ title: "Team news", body: "" }).id;
      const mk = (title, body, ago, postAt) => { const x = AFP.create({ title, parentId: par, body }); AFP.update(x.id, Object.assign({ createdAt: now - ago * day }, postAt ? { postAt } : {})); return x.id; };
      const old = mk("Old post", "The oldest text.", 30), mid = mk("Middle post", "# Heading\n\nMiddle **text** with a [link](https://example.org).", 10), neu = mk("Pinned ahead", "Dated in the future.", 20, "2099-01-01");
      const home = AFP.create({ title: "Home", body: "Welcome\n\n[[news:" + par + "]]" }).id;
      return { par, old, mid, neu, home, today: today() }; });
    await ev(I => go("page-" + I.par), I); await p.waitForSelector(".afp-body .afe-ed", { timeout: 15000 });
    await p.click(".afp-body .afe-ed"); await p.keyboard.type("/news"); await p.waitForSelector(".afe-menu, .afe-pop", { timeout: 10000 }); await p.keyboard.press("Enter");
    await p.waitForSelector(".afp-body .pgn", { timeout: 10000 });
    await p.waitForFunction(I => /\[\[news:/.test(AFP.get(I.par).body), I, { timeout: 10000 });
    const posts = () => ev(() => [...document.querySelectorAll(".afp-body .pgn .pgn-post")].map(a => [a.querySelector(".pgn-t").textContent, a.querySelector("time").getAttribute("datetime"), a.querySelector("p").textContent]));
    const first = await posts(), line = await ev(I => AFP.get(I.par).body.trim(), I);
    ok(line === "[[news:" + I.par + "]]", "the slash command writes the block's line for this page: " + line);
    ok(first.length === 3 && first.map(x => x[0]).join("|") === "Pinned ahead|Middle post|Old post" && first[0][1] === "2099-01-01" && first[1][2] === "Middle text with a link." && first[2][2] === "The oldest text.", "the posts are listed newest first by their date, with the start of their text as plain words: " + JSON.stringify(first));
    await p.click('.afp-body .pgn [data-act="pgn-new"]');
    await p.waitForFunction(I => /^page-/.test(String(S.route)) && String(S.route) !== "page-" + I.par, I, { timeout: 10000 });
    const np = await ev(I => { const x = AFP.get(String(S.route).slice(5)); return { id: x.id, parent: x.parentId === I.par, postAt: x.postAt === I.today, title: x.title }; }, I);
    await p.waitForSelector('.afp-doc .pgn-date input[type="date"]', { timeout: 10000 });
    ok(np.parent && np.postAt && np.title === "New post" && await ev(() => document.querySelector(".afp-doc .pgn-date").textContent.trim().startsWith("Posted")), "New post makes a sub-page dated today and opens it; it shows its post date: " + JSON.stringify(np));
    await p.fill('.afp-doc .pgn-date input[type="date"]', "2000-02-03"); await p.locator('.afp-doc .pgn-date input[type="date"]').blur();
    await p.waitForFunction(id => AFP.get(id).postAt === "2000-02-03", np.id, { timeout: 10000 });
    await ev(I => { for (let i = 0; i < 9; i++) { const x = AFP.create({ title: "Filler " + i, parentId: I.par, body: "f" }); AFP.update(x.id, { postAt: "2010-01-0" + (i + 1) }); } go("page-" + I.home); }, I);
    await p.waitForSelector(".afp-body .pgn .pgn-post", { timeout: 15000 });
    const home = await ev(() => ({ n: document.querySelectorAll(".afp-body .pgn .pgn-post").length, chip: (document.querySelector('.afp-body .pgn .pgn-head .chip') || {}).textContent, more: (document.querySelector('.afp-body .pgn [data-act="pgn-all"]') || {}).textContent, last: [...document.querySelectorAll(".afp-body .pgn .pgn-t")].pop().textContent }));
    ok(home.n === 10 && home.chip === "Team news" && home.more === "Show all 13 posts" && home.last !== "New post", "another page shows this page's news by its line: ten posts, the page's name and Show all: " + JSON.stringify(home));
    await p.click('.afp-body .pgn [data-act="pgn-all"]'); await p.waitForFunction(() => document.querySelectorAll(".afp-body .pgn .pgn-post").length === 13, null, { timeout: 10000 });
    const all = await posts();
    ok(all[12][0] === "New post" && all[12][1] === "2000-02-03" && !await ev(() => document.querySelector('.afp-body .pgn [data-act="pgn-all"]')) && await ev(I => AFP.get(I.home).body === "Welcome\n\n[[news:" + I.par + "]]", I), "Show all lists every post, the re-dated one last; the page's text is unchanged");
    await p.click('.afp-body .pgn .pgn-t >> nth=0'); await p.waitForFunction(I => String(S.route) === "page-" + I.neu, I, { timeout: 10000 });
    const pub = await ev(I => ({ gone: (() => { const d = document.createElement("div"); d.innerHTML = AFE.mdToHtml("[[news:nopage123]]"); return /This news block's page is gone/.test(d.textContent); })(), isPost: [AFP.news.isPost(AFP.get(I.old)), AFP.news.isPost(AFP.get(I.home))] }), I);
    ok(pub.gone && pub.isPost[0] === true && pub.isPost[1] === false, "a post's title opens it; a block whose page is gone says so; sub-pages of a news page are posts, other pages are not: " + JSON.stringify(pub));
  });

  /* IG-65: PDF pages and highlights. A PDF file's page has a page number that moves the viewer (#page=n), a link to
     the page to copy, and highlights (pasted passages with their page) that jump to their page; a [[file:id#page=n|…]]
     link in a page is a chip that opens the PDF at that page; other kinds of file have no such section. */
  await T("IG-65", async ({ p, ev, ok }) => {
    await ev(() => { const pdf = "data:application/pdf;base64," + btoa("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
      createTask({ title: "Spec task", status: "next", attachments: [{ id: "igpdf", name: "spec.pdf", type: "application/pdf", size: 50, data: pdf, addedAt: Date.now() }, { id: "igtxt", name: "n.txt", type: "text/plain", size: 4, data: "data:text/plain,abcd", addedAt: Date.now() }] });
      globalThis.__clip = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: t => { globalThis.__clip.push(t); return Promise.resolve(); } } });
      go("file-igpdf"); });
    const data = () => ev(() => (document.querySelector("#foPrev object.fo-pdf") || { data: "" }).data);
    const at = n => p.waitForFunction(n => { const o = document.querySelector("#foPrev object.fo-pdf"); return !!o && (n ? o.data.endsWith("#page=" + n) : !/#page=/.test(o.data)); }, n, { timeout: 15000 });
    await p.waitForSelector(".fo-page .fom [data-fom-n]", { timeout: 15000 }); await at(0);
    ok(/^blob:[^#]+$/.test(await data()) && await ev(() => document.querySelector(".fom .muted").textContent === "No highlights yet."), "a PDF's page has the section; the PDF opens at its start");
    await p.fill(".fom [data-fom-n]", "7"); await p.click('.fom [data-act="fom-go"]'); await at(7);
    await p.fill(".fom [data-fom-n]", "7"); await p.click('.fom-go [data-act="fom-copy"]'); await p.waitForFunction(() => globalThis.__clip.length === 1, null, { timeout: 10000 });
    ok(await ev(() => globalThis.__clip[0]) === "[[file:igpdf#page=7|spec.pdf, p. 7]]", "Go to page shows the PDF at that page; the copied link names the file and the page: " + await ev(() => globalThis.__clip[0]));
    const addMark = async (n, text, count) => { await p.fill(".fom [data-fom-n]", String(n)); await p.fill('.fom form[data-form="fom-add"] textarea', text); await p.click('.fom form[data-form="fom-add"] button[type="submit"]');
      await p.waitForFunction(c => (FilesUI.entry("igpdf").rec && FilesUI.entry("igpdf").rec.marks || []).length === c && document.querySelectorAll(".fom-list li").length === c, count, { timeout: 10000 }); };
    await addMark(3, "A <b>bold</b>   claim", 1); await at(3); await addMark(2, "An earlier point", 2); await at(2);
    const list = await ev(() => [...document.querySelectorAll(".fom-list li")].map(li => [li.querySelector('[data-act="fom-jump"]').textContent, li.querySelector("q").textContent, !!li.querySelector("q b")]));
    ok(JSON.stringify(list) === JSON.stringify([["p. 2", "An earlier point", false], ["p. 3", "A <b>bold</b> claim", false]]) && await ev(() => document.querySelector(".fom [data-fom-n]").value === "2"), "highlights are kept on the file's record and listed by page, their text as text: " + JSON.stringify(list));
    await p.click('.fom-list li:nth-child(2) [data-act="fom-jump"]'); await at(3);
    await p.click('.fom-list li:nth-child(1) [data-act="fom-copy"]'); await p.waitForFunction(() => globalThis.__clip.length === 2, null, { timeout: 10000 });
    ok(await ev(() => globalThis.__clip[1]) === "[[file:igpdf#page=2|spec.pdf, p. 2]]", "a highlight jumps to its page and gives the link to it");
    await p.click('.fom-list li:nth-child(1) [data-act="fom-del"]'); await p.waitForFunction(() => document.querySelectorAll(".fom-list li").length === 1 && FilesUI.entry("igpdf").rec.marks.length === 1, null, { timeout: 10000 });
    ok(await ev(() => FilesUI.entry("igpdf").rec.marks[0].text === "A <b>bold</b> claim" && FilesUI.entry("igpdf").rec.marks[0].page === 3), "Remove takes one highlight away");
    await ev(async () => { await Lazy.load("editor"); const pg = AFP.create({ title: "Reading notes", body: "See [[file:igpdf#page=12|spec.pdf, p. 12]] and [[file:igpdf|spec.pdf]]." }); go("page-" + pg.id); });
    await p.waitForSelector('.afp-body .afe-tlink[data-route="file-igpdf@12"]', { timeout: 15000 });
    const chips = await ev(() => [...document.querySelectorAll(".afp-body .afe-tlink")].map(c => [c.dataset.act, c.dataset.route, c.textContent]));
    const read = await ev(() => { const d = document.createElement("div"); d.innerHTML = AFE.renderHTML("[[file:igpdf#page=4|x <i>y</i>]]"); const a = d.querySelector("a.md-link"); return !!a && a.dataset.route === "file-igpdf@4" && a.dataset.act === "nav" && !a.querySelector("i"); });
    await p.click('.afp-body .afe-tlink[data-route="file-igpdf@12"]'); await at(12);
    ok(read && JSON.stringify(chips) === JSON.stringify([["nav", "file-igpdf@12", "📎 spec.pdf, p. 12"], ["nav", "file-igpdf", "📎 spec.pdf"]]) && await ev(() => S.route === "file-igpdf@12" && document.querySelector(".fom [data-fom-n]").value === "12"), "a link to a page of the PDF is a chip that opens the file at that page: " + JSON.stringify(chips));
    await p.fill(".fom [data-fom-n]", "5"); await p.click('.fom [data-act="fom-go"]'); await at(5);
    await ev(() => renderBody()); await at(5); // a redraw keeps the page shown last, not the one the link asked for
    await ev(() => go("file-igtxt")); await p.waitForSelector("#foPrev pre.fo-text", { timeout: 15000 });
    ok(await ev(() => !document.querySelector(".fom") && !!document.querySelector(".fo-page")), "a file that is not a PDF has no such section");
  });

  /* IG-66: suggested edits. Page More → Suggest edits keeps a changed text beside the page; the chip opens the review
     with each change in place; Accept writes one into the page, Reject drops one; a proposal is carried over when the
     page changes, and a change that no longer fits is left out; a locked page takes no suggestions. */
  await T("IG-66", async ({ p, ev, ok }) => {
    const BODY = "# Policy\n\nStaff may work from home two days a week.\n\nRequests go to the team lead.\n\nLast line stays.";
    const id = await ev(async BODY => { await Lazy.load("editor"); setSetting("myName", "Kim"); const pg = AFP.create({ title: "Policy", body: BODY }); go("page-" + pg.id); return pg.id; }, BODY);
    await p.waitForSelector(".afp-body .afe-ed", { timeout: 15000 });
    await ev(id => ACT["afp-more"](document.body, null, { v: id }), id); await p.waitForSelector('#modalWrap [data-act="sg-edit"]', { timeout: 10000 });
    await p.click('#modalWrap [data-act="sg-edit"]'); await p.waitForSelector("#modalWrap .sg-ed .afe-ed", { timeout: 10000 });
    await p.click("#modalWrap .sg-ed .afe-ed"); await p.keyboard.press("Control+End"); await p.keyboard.type(" More.");
    await p.click('#modalWrap [data-act="sg-save"]'); await p.waitForFunction(id => !!AFP.get(id).sugg, id, { timeout: 10000 });
    await p.waitForSelector(".sg-chip", { timeout: 10000 });
    const one = await ev(id => { const x = AFP.get(id); return { body: x.body, prop: x.sugg.body, by: x.sugg.by, chip: document.querySelector(".sg-chip").textContent, shown: document.querySelector(".afp-body .afe-ed").innerText.includes("More.") }; }, id);
    ok(one.body === BODY && /Last line stays\. More\.\s*$/.test(one.prop) && one.by === "Kim" && one.chip === "✎ Suggested edits: 1" && !one.shown, "what is typed in the suggestion editor is kept beside the page; the page keeps its text and shows a chip: " + JSON.stringify([one.chip, one.by, one.shown]));
    const n2 = await ev(([id, BODY]) => { const n = AFP.suggest.save(id, BODY.replace("two days", "three days").replace("Last line stays.", "A new paragraph.\n\nLast line stays. More.")); render(); return n; }, [id, BODY]);
    await p.waitForFunction(() => (document.querySelector(".sg-chip") || {}).textContent === "✎ Suggested edits: 2", null, { timeout: 10000 });
    await p.click(".sg-chip"); await p.waitForSelector("#modalWrap .sg-hunk", { timeout: 10000 });
    const rev = await ev(() => ({ n: document.querySelectorAll("#modalWrap .sg-hunk").length, del: [...document.querySelectorAll('#modalWrap .sg-hunk[data-sg-k="0"] del')].map(d => d.lastChild.textContent), ins: [...document.querySelectorAll('#modalWrap .sg-hunk[data-sg-k="0"] ins')].map(d => d.lastChild.textContent),
      line: document.querySelector('#modalWrap .sg-hunk[data-sg-k="0"] .sg-text').innerText.replace(/\s+/g, " ").trim(), by: document.querySelector("#modalWrap .sg-by").textContent, same: [...document.querySelectorAll("#modalWrap .sg-same")].map(d => d.textContent), h2: [...document.querySelectorAll('#modalWrap .sg-hunk[data-sg-k="1"] ins')].length }));
    ok(n2 === 2 && rev.n === 2 && rev.del.join() === "two" && rev.ins.join() === "three" && /Staff may work from home Removed: two ?Added: three days a week\./.test(rev.line) && /Suggested by Kim · Suggested edits: 2/.test(rev.by) && rev.same.includes("# Policy") && rev.same.includes("Requests go to the team lead.") && rev.h2 === 3,
      "the review shows the page's lines with each change in place, word by word inside a changed line: " + JSON.stringify(rev));
    await p.click('#modalWrap .sg-hunk[data-sg-k="0"] [data-act="sg-acc"]');
    await p.waitForFunction(id => /three days/.test(AFP.get(id).body) && document.querySelectorAll("#modalWrap .sg-hunk").length === 1 && /three days/.test(document.querySelector(".afp-body .afe-ed").innerText), id, { timeout: 10000 });
    ok(await ev(id => !/A new paragraph/.test(AFP.get(id).body) && AFP.suggest.count(AFP.get(id)) === 1 && document.querySelector(".sg-chip").textContent === "✎ Suggested edits: 1", id), "Accept writes that one change into the page (the page shows it); the other stays proposed");
    await p.click('#modalWrap .sg-hunk[data-sg-k="0"] [data-act="sg-rej"]');
    await p.waitForFunction(id => AFP.get(id).sugg === null && document.getElementById("modalWrap").hidden && !document.querySelector(".sg-chip"), id, { timeout: 10000 });
    ok(await ev(([id, BODY]) => AFP.get(id).body === BODY.replace("two days", "three days"), [id, BODY]), "Reject drops the change; with none left the proposal, the chip and the dialog are gone");
    await ev(id => { const b = AFP.get(id).body; AFP.suggest.save(id, b.replace("three days", "four days").replace("Last line stays.", "Last line stays!")); AFP.update(id, { body: b.replace("Last line stays.", "The last line was rewritten.") }); render(); }, id);
    await p.waitForFunction(() => (document.querySelector(".sg-chip") || {}).textContent === "✎ Suggested edits: 1", null, { timeout: 10000 });
    await p.click(".sg-chip"); await p.waitForSelector("#modalWrap .sg-hunk", { timeout: 10000 });
    const left = await ev(() => document.querySelector("#modalWrap .sg-by").textContent);
    await p.click('#modalWrap [data-act="sg-all"][data-k="1"]'); await p.waitForFunction(id => AFP.get(id).sugg === null && document.getElementById("modalWrap").hidden, id, { timeout: 10000 });
    ok(/Left out because the page changed there: 1/.test(left) && await ev(id => { const b = AFP.get(id).body; return /four days/.test(b) && /The last line was rewritten\./.test(b) && !/stays!/.test(b); }, id), "after the page was edited the proposal is carried over; the change that no longer fits is left out and counted; Accept all writes the rest");
    await ev(id => { AFP.update(id, { locked: true }); ACT["afp-more"](document.body, null, { v: id }); }, id); await p.waitForSelector("#modalWrap .modal", { timeout: 10000 });
    ok(await ev(id => !document.querySelector('#modalWrap [data-act="sg-edit"]') && AFP.suggest.save(id, "x") === -1 && !AFP.get(id).sugg, id), "a locked page takes no suggestions");
    await ev(() => closeModal());
  });

  /* IG-67: zoom on a project's Gantt. Day, Week and Month change the width of a day; the choice is kept on the view;
     bars keep their days when dragged at another zoom; the saved image follows the zoom. */
  await T("IG-67", async ({ p, ev, ok }) => {
    const I = await ev(async () => {
      await Lazy.load("planepages"); await Lazy.load("gantt"); const pr = createProject({ name: "Zoomed" });
      const t = createTask({ title: "Walls", status: "next", projectId: pr.id }); updateTask(t.id, { start: addDays(today(), 2), end: addDays(today(), 4) });
      go("project-" + pr.id); return { pid: pr.id, a: t.id };
    });
    await p.waitForSelector('#projHead [data-act="pj-view"]', { timeout: 10000 });
    const tab = await ev(I => (S.projects[I.pid].views.find(v => /gantt/i.test([v.kind, v.type, v.name].join(" "))) || {}).id, I);
    await p.click('#projHead [data-act="pj-view"][data-v="' + tab + '"]'); await p.waitForSelector("#viewBody .g-ctl .g-zoom", { timeout: 10000 });
    const read = () => ev(I => { const bar = document.querySelector('#viewBody [data-gbar="' + I.a + '"]'), b = document.querySelector("#viewBody .g-body"), from = document.querySelector('#viewBody [data-act-change="pj-grange"][data-v="from"]').value;
      return { dw: ProjectUI._gantt.dayW(document.getElementById("viewBody")), css: b.style.getPropertyValue("--dw"), left: parseFloat(bar.style.left) / diffDays(from, S.tasks[I.a].start), width: parseFloat(bar.style.width), days: document.querySelectorAll("#viewBody .g-days .g-day").length, wk: document.querySelectorAll("#viewBody .g-days .g-wkd").length,
        on: [...document.querySelectorAll("#viewBody .g-zoom button")].filter(x => x.classList.contains("on") && x.getAttribute("aria-pressed") === "true").map(x => x.dataset.v).join(), track: parseFloat(document.querySelector("#viewBody .g-track").style.width) }; }, I);
    const day = await read();
    ok(day.dw === 30 && day.left === 30 && day.width === 90 && day.on === "day" && day.days === day.track / 30 && day.wk === 0, "a Gantt starts at Day: 30 px a day, every day named: " + JSON.stringify(day));
    await p.click('#viewBody .g-zoom [data-v="week"]'); await p.waitForFunction(() => document.querySelector("#viewBody .g-body").style.getPropertyValue("--dw") === "12px", null, { timeout: 10000 });
    const week = await read(), kept = await ev(([I, tab]) => S.projects[I.pid].views.find(v => v.id === tab).ganttZoom, [I, tab]);
    ok(week.dw === 12 && week.left === 12 && week.width === 36 && week.on === "week" && kept === "week" && week.wk === week.days && week.days >= 5 && week.days <= 6 && week.track === day.track / 30 * 12, "Week: 12 px a day, the first day of each week named, the choice kept on the view: " + JSON.stringify(week));
    const r = await p.locator('#viewBody [data-gbar="' + I.a + '"]').boundingBox(), x = r.x + 8, y = r.y + r.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 13, y, { steps: 3 }); await p.mouse.move(x + 25, y, { steps: 3 }); await p.mouse.up();
    await p.waitForFunction(I => S.tasks[I.a].start === addDays(today(), 4), I, { timeout: 10000 });
    ok(await ev(I => S.tasks[I.a].end === addDays(today(), 6), I), "dragging a bar 25 px at Week moves it two days");
    const model = await ev(() => { const m = Plane.ganttModel(document.getElementById("viewBody"), "Zoomed"), bar = m.rows.flatMap(r => r.bars)[0]; return { dw: m.dw, days: m.days, w: bar && bar.w }; });
    await p.click('#viewBody .g-zoom [data-v="month"]'); await p.waitForFunction(() => document.querySelector("#viewBody .g-body").style.getPropertyValue("--dw") === "4px", null, { timeout: 10000 });
    const month = await read();
    ok(month.dw === 4 && month.left === 4 && month.width === 12 && month.days === 0 && await ev(() => document.querySelectorAll("#viewBody .g-months .g-month").length >= 1), "Month: 4 px a day and the month names alone: " + JSON.stringify(month));
    await p.click('#viewBody .g-zoom [data-v="day"]'); await p.waitForFunction(() => document.querySelector("#viewBody .g-body").style.getPropertyValue("--dw") === "30px", null, { timeout: 10000 });
    ok((await read()).width === 90 && model.dw === 12 && model.w === 36 && model.days === week.track / 12, "the saved image is drawn at the zoom in use; back at Day the bars have their old width: " + JSON.stringify(model));
  });

  /* IG-68: the property type Button. Each row shows a button; the property manager chooses what it does; a click does
     it to that row's task; the property holds no value. */
  await T("IG-68", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("database"); const pj = createProject({ name: "Buttons <b>" }); const P = S.projects[pj.id];
      const f = AFDB.addField(P, "Do", "button"); const v = ProjectUI.makeView("Grid", "table"); v.cols = ["title", "cf:" + f.id]; P.views = (P.views || []).concat([v]); P.viewId = v.id; saveProject(P);
      const a = createTask({ title: "First row", status: "next", projectId: pj.id }), b = createTask({ title: "Second row", status: "next", projectId: pj.id });
      setSetting("myName", ""); location.hash = "#project-" + pj.id; return { pid: pj.id, a: a.id, b: b.id, f: f.id, type: f.type }; });
    await p.waitForSelector("#viewBody .ptm-btn", { timeout: 10000 });
    const btn = id => '#viewBody .ptm-btn[data-v="' + id + '"]';
    const first = await ev(I => ({ n: document.querySelectorAll("#viewBody .ptm-btn").length, text: document.querySelector('#viewBody .ptm-btn[data-v="' + I.a + '"]').textContent, label: AFDB.typeLabel("button") }), I);
    await p.click(btn(I.a)); await p.waitForFunction(I => isDoneStatus(S.tasks[I.a]), I, { timeout: 10000 });
    ok(I.type === "button" && first.n === 2 && first.text === "Mark done" && first.label === "Button" && await ev(I => !isDoneStatus(S.tasks[I.b]) && !S.openId, I), "a new button property marks its row's task done, and only that one: " + JSON.stringify(first));
    await ev(I => AFDB.openProperties(I.pid), I); await p.waitForSelector("#modalWrap select.ptm-act", { timeout: 10000 });
    const opts = await ev(() => [...document.querySelectorAll("#modalWrap select.ptm-act option")].map(o => o.value + ":" + o.textContent).join("|"));
    await p.selectOption("#modalWrap select.ptm-act", "today"); await p.waitForFunction(I => (AFDB.fieldsOf(S.projects[I.pid]).find(x => x.id === I.f).button || {}).act === "today", I, { timeout: 10000 });
    await ev(() => closeModal()); await p.waitForFunction(I => (document.querySelector('#viewBody .ptm-btn[data-v="' + I.b + '"]') || {}).textContent === "Due today", I, { timeout: 10000 });
    await p.click(btn(I.b)); await p.waitForFunction(I => S.tasks[I.b].due === today(), I, { timeout: 10000 });
    ok(opts === "done:Mark done|today:Due today|start:Start today|me:Assign to me|dup:Duplicate|open:Open", "the property manager chooses what the button does; the button then sets the due date: " + opts);
    const setAct = act => ev(([I, act]) => { const P = S.projects[I.pid]; P.fields = AFDB.fieldsOf(P).map(f => (f.id === I.f ? Object.assign({}, f, { button: { act } }) : f)); saveProject(P); render(); }, [I, act]);
    await setAct("me"); await p.waitForFunction(I => (document.querySelector('#viewBody .ptm-btn[data-v="' + I.b + '"]') || {}).textContent === "Assign to me", I, { timeout: 10000 });
    await p.click(btn(I.b)); await p.waitForSelector(".toast", { timeout: 10000 });
    const noName = await ev(I => !S.tasks[I.b].assignee, I);
    await ev(() => setSetting("myName", "Kim")); await p.click(btn(I.b)); await p.waitForFunction(I => S.tasks[I.b].assignee === "Kim", I, { timeout: 10000 });
    ok(noName, "Assign to me needs a name in Settings, then assigns the task");
    await setAct("open"); await p.waitForFunction(I => (document.querySelector('#viewBody .ptm-btn[data-v="' + I.b + '"]') || {}).textContent === "Open", I, { timeout: 10000 });
    await p.click(btn(I.b)); await p.waitForFunction(I => S.openId === I.b, I, { timeout: 10000 });
    await ev(() => closeDrawer());
    await setAct("nonsense"); await p.waitForFunction(I => (document.querySelector('#viewBody .ptm-btn[data-v="' + I.b + '"]') || {}).textContent === "Mark done", I, { timeout: 10000 });
    ok(await ev(I => { const f = AFDB.fieldsOf(S.projects[I.pid]).find(x => x.id === I.f); AFDB.set(I.b, f, 5); return (S.tasks[I.b].cf || {})[I.f] === undefined && AFDB.getV(S.tasks[I.b], f) == null; }, I), "Open opens the task; an unknown choice counts as Mark done; the property holds no value");
  });

  /* IG-69: merged cells in a page table. A merged cell carries "<!-- span:2x1 -->" (columns x rows) and the cells it
     covers "<!-- span:0x0 -->"; the editor keeps both and draws one wide cell. The toolbar merges to the right and
     downwards and splits again; a column added inside a merged cell widens it, a deleted row shortens it; rows are
     not sorted while a cell spans rows. */
  await T("IG-69", async ({ p, ev, ok }) => {
    const I = await ev(async () => { await Lazy.load("editor");
      const body = "| A | B | C |\n| --- | --- | --- |\n| <!-- span:2x1 --> one | <!-- span:0x0 --> | c1 |\n| a2 | b2 | c2 |\n| a3 | b3 | c3 |";
      return { id: AFP.create({ title: "Merged cells", body }).id, body, rt: AFE.roundTrip(body), view: AFE.renderHTML(body) }; });
    ok(I.rt.trim() === I.body && /<td colspan="2" rowspan="1">one<\/td><td hidden><\/td><td>c1<\/td>/.test(I.view), "the editor keeps the span comments; the reading view has one cell over two columns: " + I.rt.split("\n")[2]);
    await ev(I => go("page-" + I.id), I); await p.waitForSelector(".afe-ed table.ux-table tbody td", { timeout: 15000 });
    const cellSel = (r, c) => `.afe-ed table.ux-table tbody tr:nth-child(${r}) td:nth-child(${c})`;
    const tool = async (r, c, v) => { await p.click(cellSel(r, c)); await p.waitForSelector(`.afe-tbar [data-tv="${v}"]`, { timeout: 10000 }); await p.click(`.afe-tbar [data-tv="${v}"]`); };
    const rowsMd = () => ev(I => AFP.get(I.id).body.split("\n").slice(2), I), wait = re => p.waitForFunction(([id, re]) => new RegExp(re).test(AFP.get(id).body), [I.id, re], { timeout: 10000 });
    const seen = await ev(() => { const t = document.querySelector(".afe-ed table.ux-table"), r = t.tBodies[0].rows[0]; return [...r.cells].filter(c => c.offsetParent).length + " " + Math.round(r.cells[0].getBoundingClientRect().width) + ">" + Math.round(t.tBodies[0].rows[1].cells[0].getBoundingClientRect().width); });
    ok(/^2 \d+>\d+$/.test(seen) && +seen.split(/[ >]/)[1] > +seen.split(">")[1], "the first row shows two cells, the merged one wider than a plain cell: " + seen);
    await tool(2, 1, "mergeR"); await wait("span:2x1 --> a2 b2");
    await tool(2, 1, "mergeD"); await wait("span:2x2 --> a2 b2 a3 b3");
    const merged = await rowsMd();
    ok(merged.join("\n") === "| <!-- span:2x1 --> one | <!-- span:0x0 --> | c1 |\n| <!-- span:2x2 --> a2 b2 a3 b3 | <!-- span:0x0 --> | c2 |\n| <!-- span:0x0 --> | <!-- span:0x0 --> | c3 |", "Merge right, then Merge down: one cell over two columns and two rows holds the four texts: " + merged.join(" / "));
    await tool(2, 3, "sort"); await p.waitForSelector(".toast", { timeout: 10000 });
    await tool(3, 3, "mergeR"); // nothing to the right of the last column
    ok((await rowsMd()).join("\n") === merged.join("\n"), "rows are not sorted while a cell spans rows, and the last column has nothing to merge with");
    await tool(1, 1, "colRight"); await wait("span:3x1 --> one");
    const wider = await rowsMd();
    ok(wider[0] === "| <!-- span:3x1 --> one | <!-- span:0x0 --> | <!-- span:0x0 --> | c1 |" && /^\| <!-- span:3x2 --> a2 b2 a3 b3 \|/.test(wider[1]) && wider[2] === "| <!-- span:0x0 --> | <!-- span:0x0 --> | <!-- span:0x0 --> | c3 |", "a column added inside the merged cells widens them: " + wider.join(" / "));
    await tool(3, 4, "delRow"); await wait("span:3x1 --> a2 b2 a3 b3");
    await tool(1, 1, "split"); await p.waitForFunction(id => !/span:3x1 --> one/.test(AFP.get(id).body), I.id, { timeout: 10000 });
    const end = await rowsMd();
    ok(end.join("\n") === "| one |  |  | c1 |\n| <!-- span:3x1 --> a2 b2 a3 b3 | <!-- span:0x0 --> | <!-- span:0x0 --> | c2 |", "a deleted row shortens the merged cell; Split gives single cells again, the text in the first: " + end.join(" / "));
  });
});
