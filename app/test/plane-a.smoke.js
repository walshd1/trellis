/* Plane gap work, part A (docs/benchmarks/FULL-PLANE.md): bugs, state-aware layouts, filters, spreadsheet, cycle and module
   pages. Ids PLA-xx. Real mouse and keyboard for the main action of each test.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/plane-a.smoke.js   (ONLY=PLA-03 runs one). */
"use strict";
const { chromium } = require("playwright");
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

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
