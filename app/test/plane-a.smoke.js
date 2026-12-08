/* Plane gap work, part A (docs/benchmarks/FULL-PLANE.md): bugs, state-aware layouts, filters, spreadsheet, cycle and module
   pages. Ids PLA-xx. Real mouse and keyboard for the main action of each test.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/plane-a.smoke.js   (ONLY=PLA-03 runs one). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light", acceptDownloads: true });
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
/** A project using workflow states, estimates (points) and two cycles / a module, with five tasks. */
const SEED = () => {
  const p = createProject({ name: "Web app" }); p.identifier = "WEB"; saveProject(p);
  planeProjectSettings(p.id); closeModal();
  const pp = S.projects[p.id]; pp.states = Plane.defaultStates(newId); pp.estimate = { type: "points", values: [1, 2, 3, 5, 8] }; saveProject(pp);
  const st = n => pp.states.find(s => s.name === n).id;
  S.settings.cycles = [{ id: "cy1", name: "Sprint 1", start: "2026-11-09", end: "2026-11-22", projectId: p.id }, { id: "cy2", name: "Sprint 2", start: "2026-11-23", end: "2026-12-06", projectId: p.id }];
  S.settings.modules = [{ id: "md1", name: "Payments", status: "in-progress", projectId: p.id }];
  saveSettings();
  const mk = (title, f) => { const t = createTask(Object.assign({ title, status: "next", projectId: p.id }, f)); return t.id; };
  const ids = {
    a: mk("Signup API", { priority: 3, points: 3, cycleId: "cy1", modules: ["md1"], assignee: "Priya" }),
    b: mk("Login page", { priority: 2, points: 5, cycleId: "cy1" }),
    c: mk("Billing form", { priority: 4, points: 8, cycleId: "cy2", modules: ["md1"] }),
    d: mk("Write docs", { priority: 0 }),
    e: mk("Old spike", { priority: 1 }),
  };
  Object.values(ids).forEach(id => { const t = S.tasks[id]; t.state = st("Todo"); saveTask(t); });
  const t = S.tasks[ids.b]; t.state = st("In Progress"); saveTask(t);
  return { pid: p.id, ids, states: Object.fromEntries(pp.states.map(s => [s.name, s.id])) };
};

(async () => {
  browser = await chromium.launch();

  /* ---------------- group 1: bugs ---------------- */
  await T("PLA-01", async ({ p, ev, wait, ok, go }) => { // bug 1: the Due cell of a table is clickable
    const s = await ev(SEED);
    await go("project-" + s.pid);
    await ev(pid => { const pj = S.projects[pid]; const v = pj.views.find(v => v.kind === "table"); pj.viewId = v.id; v.cols = ["done", "title", "priority", "due"]; saveProject(pj); }, s.pid); await wait(300);
    const sel = `#viewBody td[data-r="${s.ids.a}"][data-c="due"]`;
    const hit = await ev(sel => { const td = document.querySelector(sel); const r = td.getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { inside: td.contains(el), pe: getComputedStyle(td).pointerEvents }; }, sel);
    ok(hit.inside && hit.pe !== "none", "the Due cell receives the pointer: " + JSON.stringify(hit));
    await p.click(sel); await wait(250);
    const di = await p.$("#viewBody input[data-afd-editor][type=date]");
    ok(!!di, "a mouse click on the Due cell opens its date editor");
    await di.fill("2026-11-27"); await p.keyboard.press("Enter"); await wait(300);
    ok(await ev(id => S.tasks[id].due === "2026-11-27", s.ids.a), "the date typed in the cell is saved");
  });

  await T("PLA-02", async ({ p, ev, wait, ok }) => { // bugs 2 and 3: unknown fields are reported; new saved filters leave out empty values
    await p.click('#side [data-act="new-filter"]'); await wait(300);
    ok(await ev(() => !document.querySelector('#modalWrap [name="includeNulls"]').checked), "a new saved filter starts with 'include tasks without a value' off");
    await p.fill('#modalWrap form[data-form="pj-filter"] [name=name]', "Colour filter");
    await p.click('#modalWrap form[data-form="pj-filter"] [name=query]'); await p.keyboard.press("Control+a");
    await p.keyboard.type('colour = "red"'); await wait(300);
    const msg = await ev(() => document.querySelector("#modalWrap [data-pj-fq-out]").textContent);
    ok(/Unknown field 'colour'/.test(msg), "the query status names the unknown field: " + msg.slice(0, 120));
    await p.keyboard.press("Control+a"); await p.keyboard.type("priority >= 3"); await wait(200);
    await p.click('#modalWrap form[data-form="pj-filter"] button.primary'); await wait(400);
    const r = await ev(() => { const f = S.settings.filters.find(x => x.name === "Colour filter"); const c = compileFilter(f.query); return { nulls: f.includeNulls, n: Object.values(S.tasks).filter(t => !t.deletedAt && !isDoneStatus(t) && !(t.priority >= 3)).filter(t => ProjectUI.fCompile(f.query, f.includeNulls).test(t)).length }; });
    ok(r.nulls === false && r.n === 0, "priority >= 3 no longer matches tasks without a priority: " + JSON.stringify(r));
  });

  await T("PLA-03", async ({ p, ev, wait, ok, go }) => { // bug 4: the CSV wizard maps an Asana export
    const f = path.join(os.tmpdir(), "pla-asana-" + process.pid + ".csv");
    fs.writeFileSync(f, "Task ID,Created At,Completed At,Last Modified,Name,Section/Column,Assignee,Assignee Email,Start Date,Due Date,Tags,Notes,Projects,Parent task\n1201,2026-11-01,,2026-11-02,Write launch email,To do,Priya Shah,priya@example.com,2026-11-18,2026-11-20,marketing,Draft it,Launch,\n1202,2026-11-01,2026-11-10,2026-11-10,Book venue,Done,Sam,sam@example.com,,2026-11-12,,,Launch,\n");
    await go("settings/import"); await wait(300);
    let inp = await p.$('input[type=file][data-do="imp-generic"]');
    if (!inp) { await go("settings"); inp = await p.$('input[type=file][data-do="imp-generic"]'); }
    await inp.setInputFiles(f); await wait(500); fs.unlinkSync(f);
    const map = await ev(() => Object.fromEntries([...document.querySelectorAll('#modalWrap select[data-do="csv-map"]')].map(s => [s.closest("tr").cells[0].textContent, s.value])));
    ok(map.Name === "title" && map["Task ID"] === "ignore" && map.Assignee === "assignee" && map["Completed At"] === "done", "suggested mapping: " + JSON.stringify(map));
    await p.click('#modalWrap button:has-text("Continue")'); await wait(400);
    await p.click("#modalWrap button.primary:has-text(\"Import\")"); await wait(500);
    const t = await ev(() => { const x = Object.values(S.tasks).find(t => t.title === "Write launch email"); const y = Object.values(S.tasks).find(t => t.title === "Book venue"); return { a: x && x.assignee, ad: x && x.due, y: y && y.status }; });
    ok(t.a === "Priya Shah" && t.ad === "2026-11-20" && t.y === "done", "imported with assignee, due date, and the completed row done: " + JSON.stringify(t));
  });

  /* ---------------- group 2: state-aware layouts ---------------- */
  const disp = async (p, wait) => { if (!(await p.$("#viewBody .plv-pop:not(.plv-fpop)"))) { await p.click('#viewBody [data-act="plv-pop"][data-v^="disp:"]'); await wait(200); } };
  const kanban = async (ev, wait, pid) => { await ev(pid => { const pj = S.projects[pid]; const v = pj.views.find(v => v.kind === "kanban"); pj.viewId = v.id; saveProject(pj); go("project-" + pid); }, pid); await wait(350); };
  await T("PLA-10", async ({ p, ev, wait, ok }) => { // board grouped by state by default; dragging a card sets the state
    const s = await ev(SEED); await kanban(ev, wait, s.pid);
    const cols = await ev(() => [...document.querySelectorAll("#viewBody .afd-kb > .afd-kbcol .afd-kbh b")].map(b => b.textContent));
    ok(cols.join(",") === "Backlog,Todo,In Progress,Done,Cancelled", "one column per workflow state, in group order: " + cols.join(","));
    ok(await ev(() => !!document.querySelector("#viewBody .afd-kbh .plv-si-started")), "column headers carry the state-group icon");
    const ip = s.states["In Progress"];
    await p.dragAndDrop(`#viewBody [data-afd-card="${s.ids.a}"]`, `#viewBody .afd-kbbody[data-afd-group="${ip}"]`); await wait(300);
    ok(await ev(([id, st]) => S.tasks[id].state === st && S.tasks[id].status === "next", [s.ids.a, ip]), "a card dragged to In Progress takes that state");
    await p.dragAndDrop(`#viewBody [data-afd-card="${s.ids.a}"]`, `#viewBody .afd-kbbody[data-afd-group="${s.states.Done}"]`); await wait(300);
    ok(await ev(id => isDoneStatus(S.tasks[id]), s.ids.a), "dropping a card on a Completed state completes it");
    ok(await ev(() => !!document.querySelector('#viewBody [data-afd-card] .afd-cprop .plv-state')), "cards show the state as a display property");
  }, { width: 1700 });

  await T("PLA-11", async ({ p, ev, wait, ok }) => { // Display menu: sub-group (swimlanes), empty groups, sub-items, properties, order
    const s = await ev(SEED); await kanban(ev, wait, s.pid);
    await disp(p, wait);
    await p.selectOption('#viewBody .plv-pop [data-k="subGroupBy"]', "priority"); await wait(300);
    ok(await ev(() => document.querySelectorAll("#viewBody .afd-lane").length >= 4), "sub-group by priority draws swimlanes");
    const cell = `#viewBody .afd-lane [data-afd-group="${s.states.Todo}"][data-afd-sub="4"] .afd-kbbody`;
    await p.dragAndDrop(`#viewBody [data-afd-card="${s.ids.d}"]`, cell); await wait(300);
    ok(await ev(id => S.tasks[id].priority === 4, s.ids.d), "a card dropped in a swimlane cell takes the lane's value");
    await disp(p, wait);
    await p.uncheck('#viewBody .plv-pop [data-k="showEmpty"]'); await wait(300);
    const lanes = await ev(() => [...document.querySelectorAll("#viewBody .afd-lane-h b")].map(b => b.textContent));
    const heads = await ev(() => [...document.querySelectorAll("#viewBody .afd-swim-head b")].map(b => b.textContent));
    ok(!heads.includes("Cancelled") && !heads.includes("Backlog") && heads.includes("Todo"), "empty groups are hidden: " + heads.join(",") + " | " + lanes.join(","));
    await disp(p, wait);
    await p.selectOption('#viewBody .plv-pop [data-k="subGroupBy"]', ""); await wait(200);
    // sub-items
    await ev(([a, b]) => relateTasks(a, b, "subtask"), [s.ids.a, s.ids.e]); await wait(200);
    ok(await ev(id => !!document.querySelector(`#viewBody [data-afd-card="${id}"]`), s.ids.e), "a sub-work item shows by default");
    await disp(p, wait);
    await p.uncheck('#viewBody .plv-pop [data-k="showSub"]'); await wait(300);
    ok(await ev(id => !document.querySelector(`#viewBody [data-afd-card="${id}"]`), s.ids.e), "Show sub-work items off hides it");
    await disp(p, wait);
    await p.click('#viewBody .plv-pop [data-act="plv-prop"][data-v="pl:state"]'); await wait(300);
    ok(await ev(() => !document.querySelector("#viewBody [data-afd-card] .plv-state")), "turning the State property off removes it from the cards");
    await disp(p, wait);
    await p.selectOption('#viewBody .plv-pop [data-k="orderBy"]', "priority"); await wait(300);
    const order = await ev(st => [...document.querySelectorAll(`#viewBody .afd-kbbody[data-afd-group="${st}"] [data-afd-card]`)].map(c => S.tasks[c.dataset.afdCard].priority), s.states.Todo);
    ok(order.join() === order.slice().sort((a, b) => b - a).join(), "order by priority sorts each column: " + order.join());
    // list layout, grouped by state with sub-groups
    await ev(pid => { const pj = S.projects[pid]; const v = pj.views.find(v => v.kind === "list"); v.subGroupBy = "pl:cycle"; pj.viewId = v.id; saveProject(pj); }, s.pid); await wait(300);
    const lg = await ev(() => [...document.querySelectorAll("#viewBody .afd-glist > .group > .group-h span:not(.n)")].map(x => x.textContent).concat(document.querySelector("#viewBody .afd-subg") ? ["(sub)"] : []));
    ok(lg.includes("Todo") && lg.includes("(sub)"), "the list is grouped by state with cycle sub-groups: " + lg.join(","));
  });

  /* ---------------- group 3: filters ---------------- */
  const shown = ev => ev(() => [...new Set([...document.querySelectorAll("#viewBody [data-id], #viewBody [data-afd-card], #viewBody [data-gantt-id]")].filter(x => x.offsetParent || x.closest("svg")).map(x => x.dataset.id || x.dataset.afdCard || x.dataset.ganttId).filter(id => S.tasks[id]).map(id => S.tasks[id].title))].sort());
  const filt = async (p, wait) => { if (!(await p.$("#viewBody .plv-fpop"))) { await p.click('#viewBody [data-act="plv-pop"][data-v^="filt:"]'); await wait(200); } };
  await T("PLA-20", async ({ p, ev, wait, ok }) => { // Filters menu: state, state group, cycle, module, estimate, assignees, my items, dates; every layout
    const s = await ev(SEED);
    await ev(([pid]) => { S.settings.myName = "Priya"; saveSettings(); const pj = S.projects[pid]; pj.viewId = pj.views.find(v => v.kind === "list").id; saveProject(pj); go("project-" + pid); }, [s.pid]); await wait(300);
    await filt(p, wait);
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="state"][data-v="started:in progress"]`); await wait(300);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Login page"]), "state filter: only In Progress items: " + (await shown(ev)).join(","));
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="state"][data-v="started:in progress"]`); await wait(200);
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="cycle"][data-v="@current"]`); await wait(300);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Login page", "Signup API"]), "cycle = current: " + (await shown(ev)).join(","));
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="module"][data-v="md1"]`); await wait(300);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Signup API"]), "cycle AND module: " + (await shown(ev)).join(","));
    ok(await ev(() => document.querySelectorAll("#viewBody .plv-ap").length === 2), "applied filters show as removable chips");
    for (const kind of ["kanban", "table", "gantt", "calendar"]) {
      await ev(([pid, kind]) => { const pj = S.projects[pid]; let v = pj.views.find(v => v.kind === kind); if (!v) { v = ProjectUI.makeView(kind, kind); pj.views.push(v); } v.pf = { cycle: ["@current"], module: ["md1"] }; v.showUndated = true; pj.viewId = v.id; saveProject(pj); }, [s.pid, kind]); await wait(350);
      const sh = await shown(ev);
      ok(sh.includes("Signup API") && !sh.includes("Billing form") && !sh.includes("Login page") && !sh.includes("Write docs"), kind + " layout honours the filters: " + sh.join(","));
    }
    await ev(pid => { const pj = S.projects[pid]; pj.viewId = pj.views.find(v => v.kind === "list").id; saveProject(pj); }, s.pid); await wait(300);
    await filt(p, wait);
    await p.click('#viewBody .plv-fpop [data-act="plv-fclear"]'); await wait(250);
    await p.check('#viewBody .plv-fpop [data-act-change="plv-fmine"]'); await wait(300);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Signup API"]), "My items: only items assigned to me: " + (await shown(ev)).join(","));
    await p.uncheck('#viewBody .plv-fpop [data-act-change="plv-fmine"]'); await wait(200);
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="points"][data-v="8"]`); await wait(250);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Billing form"]), "estimate filter: " + (await shown(ev)).join(","));
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="points"][data-v="8"]`); await wait(200);
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="stateGroup"][data-v="started"]`); await wait(250);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Login page"]), "state-group filter: " + (await shown(ev)).join(","));
    await p.click(`#viewBody .plv-fpop [data-act="plv-f"][data-k="stateGroup"][data-v="started"]`); await wait(200);
    await ev(id => { const t = S.tasks[id]; t.due = "2026-11-18"; saveTask(t); }, s.ids.c); await wait(100);
    await p.selectOption('#viewBody .plv-fpop [data-act-change="plv-fdate"][data-k="due"]', "next7"); await wait(300);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Billing form"]), "due date range (next 7 days): " + (await shown(ev)).join(","));
    await p.click('#viewBody .plv-fpop [data-act="plv-fsave"]'); await wait(400);
    const sv = await ev(pid => { const pj = S.projects[pid]; const v = pj.views.find(x => x.id === pj.viewId); return { n: pj.views.length, pf: v.pf, title: v.title }; }, s.pid);
    ok(sv.pf && sv.pf.due && sv.pf.due.p === "next7" && /filtered/.test(sv.title), "Save as view keeps the filters in a new project view: " + JSON.stringify(sv));
    await filt(p, wait);
    await p.click('#viewBody .plv-fpop [data-act="plv-fsave-ws"]'); await wait(400);
    const ws = await ev(() => ({ route: S.route, f: S.settings.filters[S.settings.filters.length - 1].query }));
    ok(/^filter-/.test(ws.route) && /dueDate >= 2026-11-16/.test(ws.f), "Save as workspace view makes a saved filter with the same conditions: " + ws.f);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Billing form"]), "the workspace view shows the same items: " + (await shown(ev)).join(","));
    const q = await ev(() => { const r = q => { const c = compileFilter(q); return { e: c.errors, n: Object.values(S.tasks).filter(c.test).map(t => t.title).sort() }; }; return [r('state = "In Progress"'), r("cycle = current && module = Payments"), r("estimate >= 5"), r("assignee = me"), r('state = "Nope"')]; });
    ok(q[0].n.join() === "Login page" && q[1].n.join() === "Signup API" && q[2].n.join() === "Billing form,Login page" && q[3].n.join() === "Signup API" && /Unknown state/.test(q[4].e[0]), "typed queries know state, cycle, module, estimate and me: " + JSON.stringify(q));
  });

  /* ---------------- group 4: spreadsheet ---------------- */
  const PLANE_COLS = ["num", "title", "pl:state", "priority", "pl:assignees", "tags", "start", "due", "pl:points", "pl:cycle", "pl:module", "pl:parent", "pl:subs", "created", "updated"];
  const sheet = (ev, wait, pid) => ev(([pid, cols]) => { const pj = S.projects[pid]; const v = pj.views.find(v => v.kind === "table"); v.cols = cols; pj.viewId = v.id; saveProject(pj); go("project-" + pid); }, [pid, PLANE_COLS]).then(() => wait(350));
  await T("PLA-30", async ({ p, ev, wait, ok }) => { // inline editing of every Plane column, keyboard, columns
    const s = await ev(SEED); await sheet(ev, wait, s.pid);
    const cell = (id, k) => `#viewBody td[data-r="${id}"][data-c="${k}"]`;
    const heads = await ev(() => [...document.querySelectorAll("#viewBody .afd-grid thead th[data-afd-col]")].map(th => th.dataset.afdCol));
    ok(["pl:state", "pl:assignees", "pl:points", "pl:cycle", "pl:module", "pl:parent", "pl:subs", "created", "updated"].every(k => heads.includes(k)), "the grid has the Plane columns: " + heads.join(","));
    await p.click(cell(s.ids.d, "pl:state")); await wait(200);
    await p.selectOption("#viewBody select[data-afd-editor]", s.states["In Progress"]); await wait(300);
    ok(await ev(([id, st]) => S.tasks[id].state === st, [s.ids.d, s.states["In Progress"]]), "State cell: picking a state sets it");
    await p.click(cell(s.ids.d, "pl:assignees")); await wait(200);
    await p.keyboard.press("Control+a"); await p.keyboard.type("Priya, Sam Lee"); await p.keyboard.press("Enter"); await wait(300);
    ok(await ev(id => PLV.assignees(S.tasks[id])[0] === "Priya", s.ids.d), "Assignees cell takes names (several: PLB-6x): " + await ev(id => PLV.assignees(S.tasks[id]).join("|"), s.ids.d));
    await p.click(cell(s.ids.d, "pl:points")); await wait(200); await p.selectOption("#viewBody select[data-afd-editor]", "5"); await wait(300);
    await p.click(cell(s.ids.d, "pl:cycle")); await wait(200); await p.selectOption("#viewBody select[data-afd-editor]", "cy2"); await wait(300);
    await p.click(cell(s.ids.d, "pl:module")); await wait(200); await p.keyboard.press("Control+a"); await p.keyboard.type("Payments"); await p.keyboard.press("Enter"); await wait(300);
    await p.click(cell(s.ids.d, "pl:parent")); await wait(200); await p.selectOption("#viewBody select[data-afd-editor]", s.ids.c); await wait(300);
    const d = await ev(id => { const t = S.tasks[id]; return { pts: t.points, cyc: t.cycleId, mod: t.modules, parent: Engine.parentOf(t, S.tasks) }; }, s.ids.d);
    ok(d.pts === 5 && d.cyc === "cy2" && d.mod.join() === "md1" && d.parent === s.ids.c, "estimate, cycle, module and parent cells edit the item: " + JSON.stringify(d));
    ok(await ev(id => /0\/1/.test(document.querySelector(`#viewBody td[data-r="${id}"][data-c="pl:subs"]`).textContent), s.ids.c), "the parent's sub-item count shows 0/1");
    // keyboard: arrows move the cursor, Enter edits, Escape leaves
    await p.click(cell(s.ids.a, "priority"), { position: { x: 3, y: 3 } }); await wait(150); await p.keyboard.press("Escape"); await wait(100);
    await p.keyboard.press("ArrowLeft"); await p.keyboard.press("Enter"); await wait(200);
    ok(await ev(() => { const e = document.querySelector("#viewBody select[data-afd-editor]"); return !!e && e.closest("td").dataset.c === "pl:state"; }), "arrow keys move to the State cell and Enter opens its editor");
    await p.keyboard.press("Escape"); await wait(150);
    // hide and move columns
    await p.click('#viewBody [data-act="pj-pop"][data-v="cols"]'); await wait(200);
    await p.uncheck('#viewBody .afd-colpick [data-act-change="pj-tcol"][data-v="pl:parent"]'); await wait(300);
    ok(await ev(() => !document.querySelector('#viewBody th[data-afd-col="pl:parent"]')), "a column can be hidden");
    const before = await ev(() => [...document.querySelectorAll("#viewBody thead th[data-afd-col]")].map(th => th.dataset.afdCol).indexOf("pl:cycle"));
    if (!(await p.$("#viewBody .afd-colpick"))) { await p.click('#viewBody [data-act="pj-pop"][data-v="cols"]'); await wait(200); }
    await p.click('#viewBody .afd-colpick [data-act="afd-colmove"][data-v="pl:cycle"][data-d="-1"]'); await wait(300);
    const after = await ev(() => [...document.querySelectorAll("#viewBody thead th[data-afd-col]")].map(th => th.dataset.afdCol).indexOf("pl:cycle"));
    ok(after === before - 1, `a column moves left (${before} -> ${after})`);
  });

  await T("PLA-31", async ({ p, ev, wait, ok }) => { // bulk select and bulk edit of every property
    const s = await ev(SEED); await sheet(ev, wait, s.pid);
    await p.click(`#viewBody tr[data-id="${s.ids.d}"] .afd-selc input`); await wait(200);
    await p.click(`#viewBody tr[data-id="${s.ids.e}"] .afd-selc input`); await wait(200);
    ok(await ev(() => S.sel.size === 2 && !!document.querySelector("#bulkbar .plv-bulk")), "two rows selected; the bulk bar shows the Plane properties");
    const pick = async (act, v) => { await p.selectOption(`#bulkbar [data-act-change="${act}"]`, v); await wait(300); };
    await pick("plv-b-state", "s:started:in progress"); await pick("plv-b-prio", "3"); await pick("plv-b-asg", "+Priya"); await pick("plv-b-cycle", "cy2"); await pick("plv-b-module", "+md1"); await pick("plv-b-est", "2");
    const r = await ev(([a, b, st]) => [a, b].map(id => { const t = S.tasks[id]; return [t.state === st, t.priority, PLV.assignees(t).join(), t.cycleId, (t.modules || []).join(), t.points]; }), [s.ids.d, s.ids.e, s.states["In Progress"]]);
    ok(r.every(x => JSON.stringify(x) === JSON.stringify([true, 3, "Priya", "cy2", "md1", 2])), "bulk state, priority, assignee, cycle, module and estimate: " + JSON.stringify(r));
    await p.click(`#bulkbar [data-act="plv-b-archive"]`); await wait(300);
    ok(await ev(([a, b]) => S.tasks[a].status === "archived" && S.tasks[b].status === "archived", [s.ids.d, s.ids.e]), "bulk archive");
    await p.click('#viewBody .afd-grid thead [data-act="afd-selall"]'); await wait(300);
    ok(await ev(() => S.sel.size >= 3), "the header checkbox selects every row: " + await ev(() => S.sel.size));
  });

  await T("PLA-32", async ({ p, ev, wait, ok }) => { // 2,000 items: virtualised and fast
    const r = await ev(() => {
      const pj = createProject({ name: "Big" }); pj.states = Plane.defaultStates(newId); pj.estimate = { type: "points", values: [1, 2, 3, 5, 8] }; saveProject(pj);
      const ts = {}; const now = Date.now();
      for (let i = 0; i < 2000; i++) { const id = newId(); ts[id] = { id, title: "Item " + i, status: "next", projectId: pj.id, priority: i % 5, points: [1, 2, 3, 5, 8][i % 5], state: pj.states[i % 5].id, tags: [], contexts: [], createdAt: now - i * 1000, updatedAt: now }; }
      Store.replaceAll({ tasks: Object.assign({}, Store.all("tasks"), ts) });
      return pj.id;
    });
    await ev(([pid, cols]) => { const pj = S.projects[pid]; const v = pj.views.find(v => v.kind === "table") || pj.views[0]; v.kind = "table"; v.cols = cols; pj.viewId = v.id; saveProject(pj); go("trash"); }, [r, PLANE_COLS]); await wait(300);
    const ms = await ev(pid => { const t0 = performance.now(); go("project-" + pid); return new Promise(res => requestAnimationFrame(() => setTimeout(() => res(performance.now() - t0), 0))); }, r);
    const rows = await ev(() => document.querySelectorAll("#viewBody .afd-grid tbody tr[data-id]:not(.w11p-ph)").length);
    ok(rows > 0 && rows < 400, "the 2,000-row grid renders a window of rows: " + rows);
    ok(ms < 1500, "and opens in " + Math.round(ms) + " ms");
    await p.mouse.wheel(0, 20000); await wait(400);
    ok(await ev(() => document.querySelectorAll("#viewBody .afd-grid tbody tr[data-id]").length > 0), "scrolling keeps rows rendered");
  });

  /* ---------------- group 5: cycle and module pages ---------------- */
  await T("PLA-40", async ({ p, ev, wait, ok, go }) => { // cycle page: every layout, filters, analytics
    const s = await ev(SEED); await go("cycle-cy1");
    const tabs = await ev(() => [...document.querySelectorAll("#viewBody .plp-tabsbar [data-act=plp-view]")].map(b => b.textContent.trim()));
    ok(tabs.length >= 4, "the cycle page has view tabs: " + tabs.join(","));
    ok(await shown(ev).then(x => x.join() === "Login page,Signup API"), "the list shows the cycle's items");
    for (const k of ["kanban", "table", "gantt"]) {
      await p.click(`#viewBody .plp-tabsbar [data-act=plp-view]:nth-child(${tabs.findIndex(t => new RegExp(k === "kanban" ? "Kanban|Board" : k === "table" ? "Table" : "Gantt").test(t)) + 1})`); await wait(300);
      ok(await ev(k => { const pv = document.querySelector("#viewBody .pv[data-pv]"); return pv && pv.classList.contains("pv-" + k) && pv.dataset.ok === "cycle"; }, k), k + " layout on the cycle page");
    }
    await p.click(`#viewBody .plp-tabsbar [data-act=plp-view]:has-text("Kanban")`); await wait(300);
    const cols = await ev(() => [...document.querySelectorAll("#viewBody .afd-kb > .afd-kbcol .afd-kbh b")].map(b => b.textContent));
    ok(cols.includes("Todo") && cols.includes("In Progress"), "the cycle board groups by the project's states: " + cols.join(","));
    await p.dragAndDrop(`#viewBody [data-afd-card="${s.ids.a}"]`, `#viewBody .afd-kbbody[data-afd-group="${s.states["In Progress"]}"]`); await wait(300);
    ok(await ev(([id, st]) => S.tasks[id].state === st, [s.ids.a, s.states["In Progress"]]), "dragging on the cycle board sets the state");
    await p.click('#viewBody [data-act="plv-pop"][data-v^="filt:"]'); await wait(200);
    await p.click('#viewBody .plv-fpop [data-act="plv-f"][data-k="priority"][data-v="3"]'); await wait(300);
    ok(JSON.stringify(await shown(ev)) === JSON.stringify(["Signup API"]), "filters work on the cycle page: " + (await shown(ev)).join(","));
    ok(await ev(() => /Priya/.test(document.querySelector("#viewBody .plp-an").textContent)), "the breakdown lists assignees");
    await p.click('#viewBody .plp-an [data-act="plp-an"][data-v="labels"]'); await wait(200);
    await p.click('#viewBody .plp-an [data-act="plp-an"][data-v="states"]'); await wait(200);
    const st = await ev(() => [...document.querySelectorAll("#viewBody .plp-an .plp-row")].map(r => r.textContent.replace(/\s+/g, " ").trim()));
    ok(st.some(x => /In Progress/.test(x) && /0\/2/.test(x)), "breakdown by state: " + st.join(" | "));
    await p.click('#viewBody .plp-an [data-act="plp-unit"][data-v="points"]'); await wait(200);
    ok(await ev(() => /0\/8/.test(document.querySelector("#viewBody .plp-an").textContent)), "and by estimate points");
    await p.selectOption("#viewBody .plp-addview", "calendar"); await wait(300);
    ok(await ev(() => !!document.querySelector("#viewBody .pv-calendar[data-ok=cycle]")), "a calendar view can be added to the cycle page");
   }, { width: 1900 });

  await T("PLA-41", async ({ p, ev, wait, ok, go }) => { // modules: lead and members, module page layouts
    const s = await ev(SEED); await go("modules");
    await p.click('#view [data-act="pl-mod-edit"], #viewBody [data-route="module-md1"]').catch(() => {}); await wait(250);
    await go("module-md1");
    await p.click('#view [data-act="pl-mod-edit"]'); await wait(250);
    await p.fill('#modalWrap [name="lead"]', "Priya"); await p.fill('#modalWrap [name="members"]', "Sam, Ana");
    await p.click('#modalWrap button.primary'); await wait(350);
    ok(await ev(() => { const m = S.settings.modules.find(x => x.id === "md1"); return m.lead === "Priya" && m.members.join() === "Sam,Ana"; }), "the module keeps a lead and members");
    ok(await ev(() => /Priya/.test(document.querySelector("#viewBody .pl-people").textContent)), "they show on the module page");
    ok(await shown(ev).then(x => x.join() === "Billing form,Signup API"), "the module page lists its items in a view");
    await go("modules"); await p.selectOption('#viewBody [data-act-change="pl-mod-person"]', "Sam"); await wait(250);
    ok(await ev(() => document.querySelectorAll('#viewBody [data-route="module-md1"]').length === 1), "the modules list filters by lead or member");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
