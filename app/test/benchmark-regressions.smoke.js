/* Regression checks for the bugs found by the full benchmark (docs/benchmarks/FULL-*.md). Each check names its bug:
   B1 quick add "#Project /Section" on title-only sections · B2 start page applied on open · B3 tag links / #tag search ·
   B4 date words see planned, @ = label in Todoist mode · B5 sidebar project order · B6/B12 project templates keep section
   names · B7 Gantt double-click · B8 Review Due takes Next tasks · B9 person: matches @Name · B10 My Day uses planned and
   start of next day · B11 subtasks follow their parent's project (Undo) · B13 SP "C" key, past-midnight blocks, undated
   Gantt parents.
   Run: node test/benchmark-regressions.smoke.js */
const path = require("path");
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const url = "file://" + path.resolve(__dirname, "../index.html");
const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await settle(p);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  const mode = m => ev(m => { S.settings.quickAddMode = m; saveSettings(); }, m);
  const qa = async (text, route = "inbox") => {
    await ev(r => { S.search = ""; go(r); }, route); await settle(p);
    const before = await ev(() => Object.keys(S.tasks));
    await p.fill("#qa", text); await settle(p);
    if (await ev(() => { const s = document.getElementById("qaTokens"); return !!s && !s.hidden; })) await p.press("#qa", "Escape");
    await p.press("#qa", "Enter"); await settle(p);
    return ev(b => Object.values(S.tasks).filter(z => !b.includes(z.id)).sort((a, c) => a.createdAt - c.createdAt)[0] || null, before);
  };
  const search = async q => { await ev(q => { S.search = q; render(); }, q); await settle(p); const r = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(x => S.tasks[x.dataset.id].title)); await ev(() => { S.search = ""; render(); }); return r; };
  const kitchen = await ev(() => Object.values(S.projects).find(x => x.name === "Refresh the kitchen").id);

  /* ---------- B1 quick add "#Project /Section" (sections with title only) ---------- */
  await mode("todoist");
  await ev(pid => { const pr = S.projects[pid]; pr.sections.forEach(s => { delete s.name; }); saveProject(pr); }, kitchen); // example/imported sections: title only
  let e0 = errs.length;
  let t = await qa("Pick tiles #Refresh /Buy");
  const buyId = await ev(pid => S.projects[pid].sections.find(s => s.title === "Buy").id, kitchen);
  ok(t && t.projectId === kitchen && t.sectionId === buyId && t.title === "Pick tiles" && errs.length === e0, "B1: '#Refresh /Buy' files the task in the title-only section, no page error");
  await mode("trellis");

  /* ---------- B4 date words see the planned day; Todoist @label ---------- */
  await mode("todoist");
  t = await qa("Call the plumber today @errands");
  ok(t && t.planned === "2026-11-16" && (t.tags || []).includes("errands"), "B4: Todoist quick add stores the date as planned and @ as a label");
  ok((await search("today")).includes("Call the plumber"), "B4: 'today' finds a task planned today");
  await ev(() => { createTask({ title: "Planned tmrw", status: "next", planned: "2026-11-17" }); createTask({ title: "Old planned", status: "next", planned: "2026-11-10" }); createTask({ title: "Old bill", status: "next", due: "2026-11-10" }); });
  ok((await search("tomorrow")).includes("Planned tmrw"), "B4: 'tomorrow' finds a planned-tomorrow task");
  ok((await search("7 days")).includes("Planned tmrw"), "B4: '7 days' finds planned tasks");
  const od = await search("overdue");
  // Round-2 audit (Todoist R73b/R23b): in the Todoist style a passed *date* (stored as planned) is overdue too, as in Todoist
  // (Settings → "Treat past planned dates as overdue", default on for this style). This replaces "'overdue' is about deadlines only".
  ok(od.includes("Old bill") && od.includes("Old planned"), "B4: Todoist style: 'overdue' finds past deadlines and passed dates");
  ok((await search("today")).includes("Old planned"), "B4: an earlier planned day rolls into 'today'");
  ok(!(await search("no date")).includes("Planned tmrw"), "B4: 'no date' leaves planned tasks out");
  ok((await search("@errands")).includes("Call the plumber"), "B4: '@errands' matches the label in Todoist mode");
  ok(await ev(() => compileFilter("today & @errands").test(Object.values(S.tasks).find(x => x.title === "Call the plumber"))), "B4: saved-filter compile honours the mode too");
  await mode("trellis");
  ok(!(await search("@errands")).includes("Call the plumber"), "B4: in Trellis mode @ stays a context");

  /* ---------- B3 tag links and #tag search ---------- */
  await ev(() => createTask({ title: "Label me", status: "next", tags: ["waiting-on"] }));
  for (const m of ["trellis", "todoist", "mindwtr", "vikunja"]) {
    await mode(m);
    await ev(() => { S.search = ""; go("contexts"); }); await settle(p);
    await p.click('#viewBody button.nm[data-v="#waiting-on"]'); await settle(p);
    const rows = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(x => S.tasks[x.dataset.id].title));
    ok(rows.includes("Label me"), `B3: tag link on Contexts & Tags lists the tagged task (${m} mode)`);
  }
  await ev(() => { S.search = ""; go("contexts"); }); await settle(p);
  await p.click('#viewBody button.nm[data-v="@errands"]'); await settle(p);
  ok((await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(x => S.tasks[x.dataset.id].title))).includes("Pick up new cabinet handles"), "B3: context link lists its tasks");
  await mode("mindwtr");
  ok((await search("#example")).includes("Water the plants"), "B3: Mindwtr mode: '#example' in search means the tag");
  await ev(() => createTask({ title: "Health diet", status: "next", tags: ["health/diet"] }));
  ok((await search("#health")).includes("Health diet"), "B3: '#tag' search includes sub-tags");
  ok((await search("+Refresh")).includes("Measure the cabinet doors"), "B3: Mindwtr mode: '+Project' in search means the project");
  await mode("trellis");
  ok((await search("#Refresh")).includes("Measure the cabinet doors"), "B3: Trellis mode: '#Project' still means the project");

  /* ---------- B9 person: matches assignee or an @Name context ---------- */
  const pr = await ev(() => { createTask({ title: "Ask Tom", status: "waiting", assignee: "Tom" }); createTask({ title: "Agenda Tom", status: "next", contexts: ["tom"] }); const f = compileFilter('person:"Tom"'); return Object.values(S.tasks).filter(f.test).map(t => t.title); });
  ok(pr.includes("Ask Tom") && pr.includes("Agenda Tom"), "B9: person:\"Tom\" matches the assignee and the @tom context");

  /* ---------- B8 Review Due takes Next tasks whose review date arrived ---------- */
  await ev(() => createTask({ title: "Next with review", status: "next", reviewAt: "2026-11-16" }));
  const sec = await ev(() => { const s = Engine.focusSections(Object.values(S.tasks), S.projects, ctx()); return { rv: s.reviewDue.map(t => t.title), nx: s.next.map(t => t.title) }; }).catch(() => null);
  await ev(() => go("focus")); await settle(p);
  const rvRows = await ev(() => { const g = [...document.querySelectorAll("#viewBody .group")].find(x => /Review due/.test(x.querySelector(".group-h") ? x.querySelector(".group-h").textContent : "")); return g ? [...g.querySelectorAll(".row[data-id]")].map(x => S.tasks[x.dataset.id].title) : []; });
  ok(rvRows.includes("Next with review"), "B8: a Next task with a due review date shows in Review due");
  if (sec) ok(!sec.nx.includes("Next with review"), "B8: …and not twice in Next Actions");

  /* ---------- B5 sidebar honours dragged order of projects without an area ---------- */
  await ev(() => { createProject({ name: "Alpha P" }); createProject({ name: "Beta P" }); });
  await ev(() => { const a = Object.values(S.projects).find(x => x.name === "Alpha P"), bb = Object.values(S.projects).find(x => x.name === "Beta P"); ProjectUI.projectsReorder(bb.id, null, 0); render(); });
  await settle(p);
  const side = await ev(() => [...document.querySelectorAll("#side .pnav .nav .t")].map(x => x.textContent).filter(n => /^(Alpha|Beta) P$/.test(n)).join());
  ok(side === "Beta P,Alpha P", "B5: sidebar shows the dragged order for projects without an area: " + side);

  /* ---------- B6 / B12 project templates keep section names (title-only sections) ---------- */
  await ev(pid => go("project-" + pid), kitchen); await settle(p);
  await ev(() => ACT["tpl-save-project"]()); await settle(p);
  await p.fill('#modalWrap input[name="name"]', "Kitchen tpl"); await p.locator("#modalWrap form").evaluate(f => f.requestSubmit()); await settle(p);
  const made = await ev(() => { const tpl = S.settings.templates.find(x => x.name === "Kitchen tpl"); const r = applyTemplate(tpl, { name: "Kitchen copy" }); return { secs: tpl.project.sections.map(s => s.name), made: (r.project.sections || []).map(s => s.title) }; });
  ok(made.secs.join() === "Plan,Buy,Paint" && made.made.join() === "Plan,Buy,Paint", "B6/B12: template from an example project keeps its headings: " + JSON.stringify(made));
  await ev(() => go("project-" + Object.values(S.projects).find(x => x.name === "Kitchen copy").id)); await settle(p);
  ok(!(await ev(() => document.querySelector("#viewBody").textContent.includes("Untitled section"))), "B6: no 'Untitled section' headings");

  /* ---------- B11 subtasks follow their parent to another project (with Undo) ---------- */
  const ids = await ev(() => { const par = createTask({ title: "Parent mv", status: "next" }), k1 = createTask({ title: "Kid mv 1", status: "next" }), k2 = createTask({ title: "Kid mv 2", status: "next" }); relateTasks(par.id, k1.id, "subtask"); relateTasks(k1.id, k2.id, "subtask"); return [par.id, k1.id, k2.id]; });
  await ev(([pid, id]) => updateTask(id, { projectId: pid }), [kitchen, ids[0]]);
  ok(await ev(([pid, ids]) => ids.every(id => S.tasks[id].projectId === pid), [kitchen, ids]), "B11: moving a parent moves its subtasks and their subtasks");
  ok(await ev(() => typeof S.lastUndo === "function"), "B11: the move offers Undo");
  await ev(() => S.lastUndo());
  ok(await ev(ids => !S.tasks[ids[1]].projectId && !S.tasks[ids[2]].projectId, ids), "B11: Undo puts the subtasks back");

  /* ---------- B10 My Day: later today / tomorrow use planned; start of next day ---------- */
  await ev(() => { createTask({ title: "Planned 4pm", status: "next", planned: "2026-11-16T16:00" }); createTask({ title: "Planned tomorrow md", status: "next", planned: "2026-11-17" }); });
  await ev(() => go("myday")); await settle(p);
  const md = await ev(() => { const g = [...document.querySelectorAll("#viewBody .group")].find(x => /Later today/.test(x.textContent)); return { later: g ? [...g.querySelectorAll(".row[data-id]")].map(x => S.tasks[x.dataset.id].title) : [], tm: (document.querySelector('[data-act="sp-md-tomorrow"]') || {}).textContent || "" }; });
  ok(md.later.includes("Planned 4pm"), "B10: a task planned for 16:00 sits in Later today");
  ok(/planned for tomorrow/.test(md.tm), "B10: tasks planned for tomorrow are offered: " + md.tm);
  await p.click('[data-act="sp-md-tomorrow"]'); await settle(p);
  ok(await ev(() => Object.values(S.tasks).find(x => x.title === "Planned tomorrow md").myDay === today()), "B10: 'Add tomorrow's tasks' adds the planned task");
  const sond = await ev(() => { const d0 = today(); S.settings.startOfNextDay = "11:00"; const d1 = today(); S.settings.startOfNextDay = "00:00"; return [d0, d1]; });
  ok(sond[0] === "2026-11-16" && sond[1] === "2026-11-15", "B10: today() honours start of next day (10:00 with a day starting 11:00 is still yesterday)");

  /* ---------- B7 Gantt double-click opens the task; B13 undated parent groups its subtasks ---------- */
  const g = await ev(() => { const pj = createProject({ name: "Gantt P" }); const x = createTask({ title: "Bar", status: "next", projectId: pj.id, start: "2026-11-17", end: "2026-11-19" });
    const par = createTask({ title: "Undated par", status: "next", projectId: pj.id }), kid = createTask({ title: "Kid2", status: "next", projectId: pj.id, start: "2026-11-18", end: "2026-11-19" }); relateTasks(par.id, kid.id, "subtask");
    return { pj: pj.id, x: x.id, par: par.id }; });
  await ev(pid => go("project-" + pid), g.pj); await settle(p);
  await ev(pid => { const pr = S.projects[pid]; const v = pr.views.find(v => v.kind === "gantt"); pr.viewId = v.id; saveProject(pr); render(); }, g.pj); await settle(p);
  await ev(() => { if (S.openId) closeDrawer(); });
  await p.locator(`[data-gbar="${g.x}"]`).dblclick(); await settle(p);
  ok(await ev(x => S.openId === x, g.x), "B7: double-clicking a Gantt bar opens the task");
  await ev(() => closeDrawer()); await settle(p);
  ok(await ev(par => !!document.querySelector(`#viewBody .g-sum[data-gsum="${par}"]`), g.par), "B13 (VK-V14): an undated parent heads its dated subtasks with a summary bar");
  // a drag still moves the bar
  const bb = await p.locator(`[data-gbar="${g.x}"]`).boundingBox();
  const dw = await ev(() => { const h = document.querySelector(".g-days span, .g-days div"); return h ? h.getBoundingClientRect().width : 0; });
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + bb.width / 2 + (dw || 40) * 2 + 2, bb.y + bb.height / 2, { steps: 8 }); await p.mouse.up(); await settle(p);
  ok(await ev(x => S.tasks[x].start > "2026-11-17", g.x), "B7: dragging a bar still moves it");

  /* ---------- B13 Super Productivity "C" key; blocks past midnight ---------- */
  await ev(() => { S.settings.keyPreset = "superprod"; saveSettings(); go("next"); }); await settle(p);
  await ev(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await p.keyboard.press("c"); await settle(p);
  ok(await ev(() => !!(S.ui.ltbOpen || S.ui.fpop)), "B13 (SP-K10): C opens the list's sort/group/filter menu");
  await ev(() => { S.ui.ltbOpen = null; S.ui.fpop = null; S.settings.keyPreset = "standard"; saveSettings(); });
  await ev(() => createTask({ title: "Late shift", status: "next", start: "2026-11-16T23:00", estimate: 120 }));
  const items = await ev(() => calItems("2026-11-16", "2026-11-17").filter(i => i.t.title === "Late shift").map(i => [i.day, i.min, i.dur, !!i.cont]));
  ok(JSON.stringify(items) === JSON.stringify([["2026-11-16", 1380, 120, false], ["2026-11-17", 0, 60, true]]), "B13 (SP-P04): a block past midnight continues on the next day: " + JSON.stringify(items));

  /* ---------- B2 start page applied when the app opens without a hash ---------- */
  await ev(() => { S.settings.homeRoute = "upcoming"; saveSettings(); }); await settle(p);
  await p.goto(url); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
  ok(await ev(() => S.route) === "upcoming", "B2: the saved start page opens when there is no hash");
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
  ok(await ev(() => S.route) === "inbox", "B2: a hash still wins over the start page");
  const fid = await ev(() => { S.search = "today"; render(); ACT["save-search"](); return S.route.slice(7); }); await settle(p);
  await ev(() => ACT["pj-f-home"]()); await settle(p);
  await p.goto(url); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
  ok(await ev(() => S.route) === "filter-" + fid, "B2: a saved filter set as home opens on start");
  await ev(() => { S.settings.homeRoute = "filter-gone"; saveSettings(); }); await settle(p);
  await p.goto(url); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
  ok(await ev(() => S.route) === "focus", "B2: a start page that no longer exists falls back to Focus");

  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
