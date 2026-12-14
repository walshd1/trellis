/* Mindwtr gap closers (mindwtr-gaps.js (now js/io/recovery-snapshots.js, js/projects/project-menu.js, js/views/view-options.js), js/io/zip.js and related call sites). Test ids MG-xx are cited in
   docs/benchmarks/FULL-MINDWTR.md. Run: NODE_PATH=/opt/node22/lib/node_modules node test/mindwtr-gaps.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const fs = require("fs"); const os = require("os"); const path = require("path"); const zlib = require("zlib");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const { until, lazyIdle } = require("./wait-lib"); // MG-08: wait for Settings, the preview, the import, the task
const FX = {"todoist": "TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\nsection,Errands,,,,,,,,\ntask,Pick up parcel @errands,From the post office,4,1,Me (1),,2026-11-20,en,UTC\ntask,Bring ID,,1,2,Me (1),,,en,UTC\nsection,Admin,,,,,,,,\ntask,File taxes,,2,1,Me (1),,,en,UTC\n", "ticktick": "\"Date: 2026-11-15+0000\"\n\"Version: 7.1\"\n\"Folder Name\",\"List Name\",\"Title\",\"Kind\",\"Tags\",\"Content\",\"Is Check list\",\"Start Date\",\"Due Date\",\"Reminder\",\"Repeat\",\"Priority\",\"Status\",\"Created Time\",\"Completed Time\",\"Order\",\"Timezone\",\"Is All Day\",\"Is Floating\",\"Column Name\",\"Column Order\",\"View Mode\",\"taskId\",\"parentId\"\n\"Hobbies\",\"Garden\",\"Plant tulips\",\"TEXT\",\"outdoor\",\"Before frost\",\"N\",\"\",\"2026-11-25T00:00:00+0000\",\"\",\"\",\"3\",\"0\",\"2026-11-01T09:00:00+0000\",\"\",\"1\",\"UTC\",\"true\",\"false\",\"\",\"\",\"list\",\"x1\",\"\"\n", "dgt": "{\"version\":3,\"FOLDER\":[{\"id\":1,\"title\":\"Studio\"}],\"CONTEXT\":[{\"id\":10,\"title\":\"@Desk\"}],\"TAG\":[{\"id\":20,\"title\":\"Art\"}],\n \"TASK\":[{\"id\":100,\"type\":1,\"title\":\"Gallery show\",\"folder\":1,\"status\":2},\n {\"id\":101,\"type\":0,\"title\":\"Frame prints\",\"parent\":100,\"context\":\"10\",\"tag\":\"20\",\"duedate\":\"2026-11-28\",\"status\":1},\n {\"id\":103,\"type\":2,\"title\":\"Supplies\",\"folder\":1},{\"id\":104,\"type\":3,\"title\":\"Wire\",\"parent\":103},{\"id\":105,\"type\":3,\"title\":\"Hooks\",\"parent\":103}]}\n", "omnifocus": "Task ID,Type,Name,Status,Project,Context,Start Date,Due Date,Completion Date,Duration,Flagged,Notes,Tags\n1,Project,Bike tune-up,active,,,,,,,0,,\n1.1,Action,Buy chain oil,active,Bike tune-up,Errands,2026-11-18,2026-11-22,,15m,1,,\n1.2,Action,Clean chain,active,Bike tune-up,Garage,,,,,0,,\n"};
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mg-"));
function makeZip(files) {
  const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const L = [], C = []; let off = 0;
  for (const f of files) { const name = Buffer.from(f.name), raw = Buffer.from(f.data), body = zlib.deflateRawSync(raw), crc = crc32(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    L.push(lh, name, body); C.push(ch, name); off += 30 + name.length + body.length; }
  const cd = Buffer.concat(C), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...L, cd, end]);
}
const zipFile = (name, files) => { const f = path.join(TMP, name); fs.writeFileSync(f, makeZip(files)); return f; };
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return; // ONLY=MG-08 runs one
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 860 } }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await p.evaluate(() => Promise.all([Lazy.load("importers"), Lazy.load("obsidian")])); // Settings → Data draws their sections: loaded first, so it isn't redrawn mid-test
  if (o.examples !== false) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(200); }
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(200));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ev, wait, ok, go }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const drop = (ev, rowSel, sideSel) => ev(([r, s]) => { const src = document.querySelector(r), dst = document.querySelector(s); const dt = new DataTransfer(); const rr = dst.getBoundingClientRect();
  src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rr.left + 5, clientY: rr.top + 5 }));
  dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rr.left + 5, clientY: rr.top + 5 })); src.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt })); }, [rowSel, sideSel]);

(async () => {
  /* MG-01 Mindwtr is the default quick-add style; old data migrates once unless the user chose a style */
  await T("MG-01", async ({ ev, ok, go, p, wait }) => {
    ok(await ev(() => defaultSettings().quickAddMode === "mindwtr" && S.settings.quickAddMode === "mindwtr"), "new data defaults to Mindwtr quick add");
    const r = await ev(() => {
      const run = raw => { S.settings = Object.assign(defaultSettings(), raw); migrateDefaults(raw); return S.settings.quickAddMode + "/" + !!S.settings.quickAddModeMigrated; };
      return [run({ defaultsRev: 1, quickAddMode: "trellis" }), run({ defaultsRev: 1, quickAddMode: "trellis", quickAddModeChosen: true }), run({ defaultsRev: 1, quickAddMode: "trellis", quickAddModeMigrated: true }), run({ quickAddMode: "vikunja" })];
    });
    ok(r[0] === "mindwtr/true", "untouched old default (trellis) migrates to mindwtr once: " + r[0]);
    ok(r[1] === "trellis/true", "an explicit choice is kept: " + r[1]);
    ok(r[2] === "trellis/true", "the migration never repeats: " + r[2]);
    ok(r[3] === "vikunja/true", "other styles are untouched: " + r[3]);
    await ev(() => { S.settings = Object.assign(defaultSettings(), { quickAddMode: "mindwtr" }); saveSettings(); });
    await go("settings/quickadd"); await p.locator('input[data-k="quickAddMode"][value="trellis"]').check();
    ok(await until(p, () => S.settings.quickAddMode === "trellis" && S.settings.quickAddModeChosen === true), "picking a style in Settings marks it as chosen");
  });
  /* MG-02 Mindwtr tokens out of the box (A16); indentation still nests in Mindwtr mode */
  await T("MG-02", async ({ p, ev, ok, go, wait }) => {
    await go("inbox"); await p.fill("#qa", "Call shop #urgent +\"Refresh the kitchen\" !Work %Jim /due:tomorrow"); await p.press("#qa", "Enter"); await wait(250);
    const t = await ev(() => { const t = all().find(x => /^Call shop/.test(x.title)); return t && { title: t.title, tags: t.tags, proj: (S.projects[t.projectId] || {}).name, area: (S.settings.areas.find(a => a.id === t.areaId) || {}).name, who: t.assignee, due: t.due }; });
    ok(t && t.tags.includes("urgent") && t.proj === "Refresh the kitchen" && t.area === "Work" && t.who === "Jim" && t.due === "2026-11-17" && t.title === "Call shop", "default style reads #tag +Project !Area %Person /due: " + JSON.stringify(t));
    await p.fill("#qa", "Plan trip\n  Book flights\n  Book hotel"); await p.press("#qa", "Enter");
    ok(await until(p, () => { const par = all().find(x => x.title === "Plan trip"); return par && all().filter(x => (x.relations || []).some(r => r.kind === "parenttask" && r.taskId === par.id)).length === 2; }), "indented lines become subtasks in Mindwtr mode");
    await ev(() => { $("#qa").value = "One\n\nTwo"; }); await p.press("#qa", "Enter"); await wait(250);
    ok(await ev(() => all().some(x => x.title === "One Two")), "a blank line still joins the lines into one task (Mindwtr)");
    await ev(() => go("inbox")); await p.click('[data-act="process"]'); await p.waitForSelector("#flClTitle");
    await p.fill("#flClTitle", (await p.inputValue("#flClTitle")) + " #travel @computer"); await p.locator('[data-do="cl-go"][data-v="no"]').click(); await p.locator('[data-do="cl-go"][data-v="incubate"]').click(); await p.locator('[data-do="cl-incubate"]').click();
    ok(await until(p, () => all().some(x => x.status === "someday" && x.tags.includes("travel") && x.contexts.includes("computer"))), "clarify accepts Mindwtr tokens (#tag @context)");
  });
  /* MG-03 Search Filters panel (row 186) */
  await T("MG-03", async ({ p, ev, ok, wait }) => {
    await ev(() => { const t = createTask({ title: "Paint the shed", status: "done" }); createTask({ title: "Paint fence", status: "waiting", location: "Garden" }); });
    await p.fill("#search", "paint"); await p.press("#search", "Enter"); await wait(250);
    ok(await p.locator('#viewHead [data-act="fpop"]').count() === 1, "Filters button on the search results");
    await p.click('#viewHead [data-act="fpop"]'); await wait(150);
    const txt = await p.textContent(".fpop"); ok(/Status/.test(txt) && /Scope/.test(txt) && /Area/.test(txt) && /Due date/.test(txt) && /Location/.test(txt) && /Include Done/.test(txt) && /Contexts/.test(txt), "status, scope, area, due, location, context and include Done/Archived");
    const titles = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    ok(!(await titles()).includes("Paint the shed"), "Done left out by default");
    await p.click('.fpop [data-act-change="sf-inc"][data-v="incDone"]'); await wait(200);
    ok((await titles()).includes("Paint the shed"), "Include Done tasks adds matching completed tasks");
    await p.click('.fpop [data-act="sf-status"][data-v="waiting"]'); await wait(200);
    ok(JSON.stringify(await titles()) === '["Paint fence"]', "status filter: " + await titles());
    await p.fill('.fpop [data-act-change="sf-loc"]', "garden"); await p.press('.fpop [data-act-change="sf-loc"]', "Tab"); await wait(200);
    ok(JSON.stringify(await titles()) === '["Paint fence"]', "location filter");
    await p.fill("#search", "kitchen"); await p.press("#search", "Enter"); await wait(250);
    ok(/Refresh the kitchen/.test(await p.textContent("#viewBody .mg-sproj")), "scope Tasks and projects lists matching projects");
  });
  /* MG-04 Contexts browser and saved Context filters (rows 134, 141) */
  await T("MG-04", async ({ p, ev, ok, go, wait }) => {
    await go("contexts");
    await p.click('#viewBody [data-act="cb-pick"][data-v="@home"]'); await wait(150);
    await p.click('#viewBody [data-act="cb-pick"][data-v="@errands"]', { modifiers: ["Control"] }); await wait(150);
    const rows = () => ev(() => [...document.querySelectorAll("#viewBody .mg-cb .row[data-id]")].map(r => S.tasks[r.dataset.id]));
    const any = await rows(); ok(any.length > 0 && any.every(t => t.contexts.some(c => c === "home" || c === "errands")), "Ctrl-click adds a second context (Any): " + any.length);
    await p.click('#viewBody [data-act="cb-mode"][data-v="all"]'); await wait(150);
    ok((await rows()).every(t => t.contexts.includes("home") && t.contexts.includes("errands")), "All requires both");
    await p.click('#viewBody [data-act="cb-mode"][data-v="any"]'); await p.click('#viewBody [data-act="cb-filters"]'); await wait(150);
    await p.click('#viewBody [data-act="cb-status"][data-v="inbox"]'); await wait(150);
    ok((await rows()).every(t => t.status !== "inbox"), "status choices narrow the list");
    const pid = await ev(() => Object.values(S.projects).find(p => p.name === "Refresh the kitchen").id);
    await p.click(`#viewBody [data-act="cb-proj"][data-v="${pid}"]`); await p.click(`#viewBody [data-act="cb-proj"][data-v="${pid}"]`); await wait(150);
    ok((await rows()).every(t => t.projectId !== pid), "project chip cycles to excluded");
    await p.click('#viewBody [data-act="cb-save"]'); await wait(100); await p.fill(".mg-cb-name input", "Home errands"); await p.press(".mg-cb-name input", "Enter"); await wait(200);
    const f = await ev(() => S.settings.filters.find(x => x.name === "Home errands")); ok(f && f.kind === "context", "saved as a Context filter: " + (f && f.query));
    const viaQuery = await ev(q => all().filter(compileFilter(q).test).map(t => t.id).sort().join(), f.query);
    const viaView = (await rows()).map(t => t.id).sort().join();
    ok(viaQuery === viaView && /Home errands/.test(await p.textContent("#side")), "the saved query matches the browser and shows in the sidebar");
  });
  /* MG-05 Drag tasks onto sidebar lists (row 66) */
  await T("MG-05", async ({ ev, ok, go, wait }) => {
    await go("next"); const id = await ev(() => document.querySelector("#viewBody .row[data-id]").dataset.id);
    for (const [route, st] of [["someday", "someday"], ["waiting", "waiting"], ["reference", "reference"], ["inbox", "inbox"]]) {
      await go(route === "inbox" ? "next" : "next"); await ev(i => { const t = S.tasks[i]; if (t.status !== "next") updateTask(i, { status: "next" }); }, id); await wait(150);
      await drop(ev, `#viewBody .row[data-id="${id}"]`, `#side .nav[data-route="${route}"]`); await wait(150);
      ok(await ev(i => S.tasks[i].status, id) === st, "drop on " + route);
    }
    await ev(() => S.lastUndo && S.lastUndo()); await wait(100); ok(await ev(i => S.tasks[i].status, id) === "next", "Undo puts it back");
  });
  /* MG-06 Right-click menu for projects (row 70) and Convert to section (row 124) */
  await T("MG-06", async ({ p, ev, ok, go, wait }) => {
    await go("inbox"); const pid = await ev(() => Object.values(S.projects).find(p => p.name === "Refresh the kitchen").id);
    await p.click(`#side [data-proj-drag="${pid}"]`, { button: "right" }); await wait(150);
    ok(await p.locator("#pjMenu [data-pm]").count() > 8, "right-click opens the project menu");
    await p.keyboard.press("ArrowDown"); ok(await ev(() => !!document.activeElement.closest("#pjMenu")), "arrow keys move inside it");
    await p.click('#pjMenu [data-pm="st-waiting"]'); ok(await until(p, i => S.projects[i].status === "waiting", pid), "set On hold from the menu");
    ok(await p.evaluate(() => /is now On hold/.test(document.getElementById("toasts").textContent)), "the toast names the status from the catalogue (mg.pmSt.waiting)");
    await p.click(`#side [data-proj-drag="${pid}"]`, { button: "right" }); await p.keyboard.press("Escape"); await wait(100); ok(await p.locator("#pjMenu").count() === 0, "Esc closes it");
    const src = await ev(() => { const p = createProject({ name: "Paint plan" }); createTask({ title: "Buy primer", projectId: p.id, status: "next" }); return p.id; });
    await go("project-" + src); await p.click('#viewHead [data-act="pj-pop"]'); await wait(100);
    await p.click('[data-act="pj-to-section"]'); await wait(150);
    await p.selectOption('#modalWrap select[name="dest"]', pid); await p.click('#modalWrap button.primary'); await wait(200);
    const r = await ev(([s, d]) => { const t = all().find(x => x.title === "Buy primer"); const sec = (S.projects[d].sections || []).find(x => x.title === "Paint plan"); return { moved: t.projectId === d && sec && t.sectionId === sec.id, trashed: !!S.projects[s].deletedAt }; }, [src, pid]);
    ok(r.moved && r.trashed, "Convert to section moves the tasks into a new section and trashes the project");
    await ev(() => S.lastUndo && S.lastUndo()); await wait(150); ok(await ev(s => !S.projects[s].deletedAt && all().find(x => x.title === "Buy primer").projectId === s, src), "Undo restores it");
  });
  /* MG-07 Calendar: date in the URL, 5-minute snap, task from an external event (rows 195, 191, 198) */
  await T("MG-07", async ({ p, ev, ok, go, wait }) => {
    await go("calendar"); await ev(() => { S.ui.calMode = "week"; render(); }); await wait(150);
    await p.click('[data-act="tc-nav"][data-v="1"]'); await wait(200);
    const h = await ev(() => location.hash); ok(/^#calendar-week-\d{4}-\d{2}-\d{2}$/.test(h), "view and date in the URL: " + h);
    await p.click('[data-act="tc-mode"][data-v="day"]'); await wait(200);
    const h2 = await ev(() => location.hash); ok(/^#calendar-day-/.test(h2), "changing view updates the URL: " + h2);
    await go("inbox"); await ev(() => { location.hash = "calendar-month-2026-12-25"; });
    ok(await until(p, () => calMode() === "month" && calDay() === "2026-12-25" && /Calendar/.test($("#viewHead").textContent)), "opening a calendar URL restores view and date");
    ok(await ev(() => !!document.querySelector('#side .nav.on[data-route="calendar"]')), "sidebar keeps Calendar selected");
    const id = await ev(() => createTask({ title: "Block", status: "next", start: "2026-11-16T11:00", estimate: 60 }).id);
    await ev(i => calMoveBlock(i, "2026-11-17", 13 * 60 + 7), id); ok(await ev(i => S.tasks[i].start, id) === "2026-11-17T13:05", "blocks snap to 5 minutes");
    await ev(i => calResizeBlock(i, 52), id); ok(await ev(i => S.tasks[i].estimate, id) === 50, "resize snaps to 5 minutes");
    await ev(() => { window.TRELLIS_CALENDAR_OVERLAYS = [() => [{ id: "e1", title: "Dentist", start: "2026-12-25T09:30", end: "2026-12-25T10:15", location: "Main St", description: "Bring card", source: "Work" }]]; render(); }); await wait(200);
    await p.click('#viewBody [data-act="ev-task"][data-v="0"]'); await wait(200);
    const t = await ev(() => { const t = all().find(x => x.title === "Dentist"); return t && [t.start, t.estimate, t.location, t.notes]; });
    ok(t && t[0] === "2026-12-25T09:30" && t[1] === 45 && t[2] === "Main St" && /Bring card/.test(t[3]), "Make task copies title, time, location and notes: " + JSON.stringify(t));
  });
  /* MG-08 ZIP imports: Todoist, TickTick, DGT GTD, OmniFocus (rows 213–216) */
  await T("MG-08", async ({ p, ev, ok, go: go0 }) => {
    const go = async r => { await go0(r); await lazyIdle(p); }; // Settings redraws as its lazy sections arrive: a file given to an input replaced by that redraw was lost
    // each step waits for what it leads to (a busy machine took longer than the old fixed 300 / 500 ms): the preview
    // (reading and unzipping the file, loading the importers), the import's result dialog, the imported task
    const previewed = () => until(p, () => !!document.querySelector('#modalWrap [data-do="imp-apply"], #modalWrap [data-act="int-apply"]') || /Can't import/.test(document.querySelector("#modalWrap").textContent));
    const apply = async () => { await ev(() => { const b = document.querySelector('#modalWrap [data-do="imp-apply"]'); if (b) b.click(); }); await until(p, () => !!document.querySelector('#modalWrap [data-do="imp-undo"]')); await ev(() => closeModal()); };
    await go("settings/data");
    await p.setInputFiles('#viewBody input[data-do="imp-todoist"]', zipFile("todoist-backup.zip", [{ name: "Errands [123].csv", data: FX.todoist }])); await previewed();
    ok(/Import from Todoist/.test(await p.textContent("#modalWrap")), "Todoist backup ZIP previews"); await apply();
    ok(await ev(() => all().some(t => /Pick up parcel/.test(t.title))), "Todoist ZIP imported");
    await go("settings/data"); await p.setInputFiles('#viewBody input[data-do="imp-ticktick"]', zipFile("ticktick.zip", [{ name: "TickTick-backup.csv", data: FX.ticktick }])); await previewed(); await apply();
    ok(await ev(() => { const t = all().find(t => t.title === "Plant tulips"); return t && S.projects[t.projectId].name === "Garden"; }), "TickTick ZIP imported");
    await go("settings/data"); await p.setInputFiles('#viewBody input[data-do="imp-dgt"]', zipFile("dgt.zip", [{ name: "__MACOSX/._x.json", data: "junk" }, { name: "export/dgt.json", data: FX.dgt }])); await previewed(); await apply();
    ok(await ev(() => all().some(t => t.title === "Frame prints")), "DGT GTD ZIP imported");
    await go("settings/integrations"); await p.setInputFiles('#viewBody input[data-act-change="int-file"][data-kind="omnifocus"]', zipFile("omnifocus.zip", [{ name: "OmniFocus.csv", data: FX.omnifocus }])); await previewed();
    await p.click('#modalWrap [data-act="int-apply"]'); await until(p, () => all().some(t => t.title === "Buy chain oil"));
    ok(await ev(() => { const t = all().find(t => t.title === "Buy chain oil"); return t && (t.start || "").startsWith("2026-11-18"); }), "OmniFocus ZIP imported (defer → start)");
    await ev(() => closeModal()); await go("settings/data");
    fs.writeFileSync(path.join(TMP, "bad.zip"), "PK\u0003\u0004fake");
    await p.setInputFiles('#viewBody input[data-do="imp-todoist"]', path.join(TMP, "bad.zip")); await previewed();
    ok(/Can't import from Todoist/.test(await p.textContent("#modalWrap")) && /ZIP/.test(await p.textContent("#modalWrap")), "a damaged ZIP is refused with a reason");
  });
  /* MG-09 Recovery snapshots, archive retention confirmation, debug log (rows 211, 81, 243) */
  await T("MG-09", async ({ p, ev, ok, go, wait }) => {
    // Settings → Data redraws as its lazy sections arrive; a file given to an input a redraw then replaced was lost (MG-09:
    // no import dialog). Wait until no lazy file is loading, then for the dialog.
    await go("settings/data"); await lazyIdle(p);
    await p.setInputFiles('#viewBody input[data-do="imp-todoist"]', zipFile("t.zip", [{ name: "a.csv", data: FX.todoist }]));
    await p.waitForSelector('#modalWrap [data-do="imp-apply"]', { timeout: 10000 });
    await ev(() => { document.querySelector('#modalWrap [data-do="imp-apply"]').click(); }); await wait(300); await ev(() => closeModal());
    ok(await ev(() => recoverySnapshots().some(s => s.label === "Before import")), "a snapshot is taken before an import");
    await go("settings/data"); ok(/Recovery snapshots/.test(await p.textContent("#viewBody")) && await p.locator('#viewBody [data-act="rec-restore"]').count() >= 1, "Settings → Data lists snapshots");
    await p.click('#viewBody [data-act="rec-restore"]'); await p.click('#viewBody [data-act="rec-restore"]'); await wait(300);
    ok(await ev(() => !all().some(t => /Pick up parcel/.test(t.title))), "restoring rolls the import back");
    ok(await ev(() => recoverySnapshots().length <= 5), "at most 5 are kept");
    await go("settings/data"); await p.click('#viewBody [data-act="att-orphans"]'); await wait(300);
    ok(/nothing is left behind|No unused attachments|Removed/.test(await p.textContent("#viewBody")), "row 221: Clean up attachments control reports its result");
    const ids = await ev(() => { const a = createTask({ title: "Old archive", status: "next" }); completeTask(a.id); Object.assign(S.tasks[a.id], { status: "archived", archivedAt: Date.now() - 60 * 864e5 }); saveTask(S.tasks[a.id]); return a.id; });
    await go("settings/data"); await ev(() => { const s = document.querySelector('select[data-k="archiveRetentionDays"]'); s.value = "30"; s.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(250);
    ok(/permanently/.test(await p.textContent("#modalWrap")) && /Old archive/.test(await p.textContent("#modalWrap")) && await ev(i => !!S.tasks[i], ids), "enabling retention asks first and lists eligible items");
    await p.click('#modalWrap [data-act="ret-confirm"]'); await wait(250);
    ok(await ev(i => !S.tasks[i] && S.settings.archiveRetentionDays === 30, ids), "confirming deletes them and turns retention on");
    ok(await ev(() => recoverySnapshots().some(s => s.label === "Before archive cleanup")), "with a snapshot first");
    // 218: Export as TaskNotes
    await go("settings/data"); ok(/Export as TaskNotes/.test(await p.textContent("#viewBody")), "row 218: TaskNotes export control");
    const tn = await ev(async () => { const files = taskNotesFiles(); const back = await Zip.read(Zip.write(files)); const t = back.map(f => new TextDecoder().decode(f.data)).find(x => /title: "Water the plants"/.test(x)); return [files.length === all().length, back.length === files.length, t]; });
    ok(tn[0] && tn[1] && /^---\n/.test(tn[2]) && /status: open/.test(tn[2]) && /contexts: \["home"\]/.test(tn[2]) && /tags: \["task"/.test(tn[2]), "row 218: one Markdown file per task with TaskNotes frontmatter: " + (tn[2] || "").slice(0, 160));
    const dl = p.waitForEvent("download"); await p.click('#viewBody [data-act="export-tasknotes"]'); const d = await dl;
    ok(/tasknotes-.*\.zip$/.test(d.suggestedFilename()), "row 218: downloads a ZIP");
    await go("settings/about"); ok(/Debug log/.test(await p.textContent("#viewBody")), "debug log section");
    await p.click('#viewBody [data-act-change="dlog-toggle"]'); await wait(100); await ev(() => console.warn("probe warning")); await p.click('#viewBody [data-act="dlog-view"]'); await wait(150);
    ok(/probe warning/.test(await p.textContent("#modalWrap .mg-log")), "the log records warnings and can be viewed");
    await p.click('#modalWrap [data-act="dlog-clear"]'); await wait(150); ok(!/probe warning/.test(await p.textContent("#modalWrap .mg-log")), "and cleared");
  });
  /* MG-10 Timeline drag / resize / status filter / reorder (rows 206, 207) */
  await T("MG-10", async ({ p, ev, ok, go, wait }) => {
    const ids = await ev(() => { const k = Object.values(S.projects).find(p => p.name === "Refresh the kitchen"); const ts = all().filter(t => t.projectId === k.id).slice(0, 2); updateTask(ts[0].id, { start: "2026-11-17", due: "2026-11-20" }); updateTask(ts[1].id, { start: "2026-11-18", due: "2026-11-19", status: "waiting" }); return ts.map(t => t.id); });
    await go("timeline");
    const bar = p.locator(`#viewBody [data-tlbar="${ids[0]}"]`); const bb = await bar.boundingBox();
    await p.mouse.move(bb.x + 10, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 70, bb.y + bb.height / 2, { steps: 5 }); await p.mouse.up();
    ok(await until(p, i => S.tasks[i].start === "2026-11-19" && S.tasks[i].due === "2026-11-22", ids[0]), "dragging a bar moves its dates (day zoom: 30px per day)");
    await until(p, ([i, x]) => { const b = document.querySelector(`#viewBody [data-tlbar="${i}"] [data-tlrs]`); return !!b && b.closest("[data-tlbar]").getBoundingClientRect().x - x > 30; }, [ids[0], bb.x]); // the bar is drawn at its new dates
    const bb2 = await p.locator(`#viewBody [data-tlbar="${ids[0]}"] [data-tlrs]`).boundingBox();
    await p.mouse.move(bb2.x + 3, bb2.y + 4); await p.mouse.down(); await p.mouse.move(bb2.x + 63, bb2.y + 4, { steps: 5 }); await p.mouse.up();
    ok(await until(p, i => S.tasks[i].start === "2026-11-19" && S.tasks[i].due === "2026-11-24", ids[0]), "dragging the right edge changes the end");
    await p.selectOption('#viewBody [data-act-change="tl-status"]', "waiting"); await wait(200);
    ok(await ev(([a, b]) => !document.querySelector(`#viewBody [data-tlbar="${a}"]`) && !!document.querySelector(`#viewBody [data-tlbar="${b}"]`), ids), "status filter");
    await p.selectOption('#viewBody [data-act-change="tl-status"]', ""); await wait(200);
    const order = () => ev(() => [...document.querySelectorAll("#viewBody [data-tlrow]")].map(r => r.dataset.tlrow));
    const before = await order(); const second = before[1];
    await p.focus(`#viewBody [data-tlkey="${second}"]`); await p.keyboard.press("Alt+ArrowUp"); await wait(200);
    const after = await order(); ok(after[0] === second && await ev(i => S.tasks[i].order === 0, second), "Alt+Up reorders and stores the shared project order");
  });
  /* MG-11 Row play starts a Pomodoro session in Pomodoro mode; stopwatch otherwise (row 106). Since the round-2 audit the
     row play button only does this with Settings → "Row play button starts: Pomodoro focus session" (default: plain tracking). */
  await T("MG-11", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { S.settings.rowPlay = "pomodoro"; saveSettings(); });
    await go("next"); const id = await ev(() => document.querySelector("#viewBody .row[data-id] .sp-play").dataset.id);
    await p.click(`#viewBody .row[data-id="${id}"] .sp-play`);
    ok(await until(p, i => POMO.running && POMO.kind === "pomodoro" && S.ui.focusTask === i && S.tracking && S.tracking.taskId === i, id), "Pomodoro mode: row play starts a focus session linked to the task (and tracks time)");
    await p.clock.runFor(26 * 60 * 1000); await wait(200);
    ok(await ev(i => focusSessionCount(i) === 1, id) && /1 session/.test(await ev(i => document.querySelector(`#viewBody .row[data-id="${i}"] .sp-play`).title, id)), "hover shows the session count");
    await ev(() => { ACT["pomo-reset"](); if (S.tracking) spStop({ silent: true }); POMO.kind = "flowtime"; render(); }); await wait(150);
    const id2 = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id] .sp-play")][1].dataset.id);
    await p.click(`#viewBody .row[data-id="${id2}"] .sp-play`); await wait(200);
    ok(await ev(i => !POMO.running && S.tracking && S.tracking.taskId === i, id2), "other timer modes keep the stopwatch");
  });
  /* MG-12 Smaller rows */
  await T("MG-12", async ({ p, ev, ok, go, wait }) => {
    // 33: Add to checklist only for title-only Inbox items; 34: reopened items leave the recap
    const ids = await ev(() => [createTask({ title: "Plain", status: "inbox" }).id, createTask({ title: "With notes", status: "inbox", notes: "x" }).id]);
    await ev(i => Interact.openMenu(i, 200, 200), ids[0]); ok(await p.locator('#ctxMenu [data-cm="to-checklist"]').count() === 1, "row 33: offered for a title-only item");
    await ev(() => Interact.closeMenu()); await ev(i => Interact.openMenu(i, 200, 200), ids[1]); ok(await p.locator('#ctxMenu [data-cm="to-checklist"]').count() === 0, "row 33: hidden when notes would be lost"); await ev(() => Interact.closeMenu());
    await go("inbox"); await p.click(`#viewBody .row[data-id="${ids[0]}"] [data-act="toggle"]`); await wait(200);
    ok(/Completed in this session/.test(await p.textContent("#viewBody")), "row 34: recap shows"); await ev(i => reopenTask(i), ids[0]); await wait(200);
    ok(!/Completed in this session/.test(await p.textContent("#viewBody")), "row 34: reopening removes it from the recap");
    // 45: add a link while clarifying
    await p.click('[data-act="process"]'); await p.waitForSelector("#flClLink"); await p.fill("#flClLink", "example.com/a"); await p.click('[data-act="cl-add-link"]');
    ok(await until(p, () => all().some(t => (t.links || []).some(l => l.url === "https://example.com/a"))), "row 45: Add link in the clarify wizard"); await ev(() => closeModal());
    // 161: right-click the complete button
    await go("next"); const tid = await ev(() => document.querySelector("#viewBody .row[data-id]").dataset.id);
    await p.click(`#viewBody .row[data-id="${tid}"] [data-act="toggle"]`, { button: "right" }); await wait(150);
    ok(/as of an earlier time/.test(await p.textContent("#ctxMenu")), "row 161: right-click complete offers Complete as of");
    await p.click('#ctxMenu [data-mg="asof"]'); await wait(150); ok(await p.locator("#d-backdate").count() === 1, "row 161: opens the completion time picker"); await ev(() => { S.ui.backdate = false; closeDrawer(); });
    // 102: exact date on hover; A11: fold Today's Focus
    await ev(() => { const t = createTask({ title: "Hover me", status: "next", due: "2026-11-19", focused: true }); }); await go("focus");
    ok(await ev(() => { const r = [...document.querySelectorAll("#viewBody .row[data-id]")].find(r => S.tasks[r.dataset.id].title === "Hover me"); return r && /Thursday/.test(r.textContent) && /title="Due [^"]*19/.test(r.innerHTML); }), "row 102: weekday label with the exact date on hover");
    await p.click("#viewBody .focus-sec .group-h .twisty"); await wait(150);
    ok(await ev(() => !document.querySelector("#viewBody .focus-sec .row[data-id]") && /\d/.test(document.querySelector("#viewBody .focus-sec .group-h .n").textContent)), "row A11: Today's Focus folds on its own; count stays");
    // row 61: folds remembered after reload
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await ev(() => go("focus")); await wait(200);
    ok(await ev(() => !document.querySelector("#viewBody .focus-sec .row[data-id]")), "row 61: folded group remembered after reload");
    await p.click("#viewBody .focus-sec .group-h .twisty"); await wait(100);
    // 125: create project from task, opt-in expansion
    const pt = await ev(() => createTask({ title: "Plan party", status: "next", tags: ["fun"], due: "2026-12-20", steps: [{ id: "a", text: "Invite", done: true }, { id: "b", text: "Cake", done: false }] }).id);
    await ev(i => openDrawer(i), pt); await ev(() => ACT["d-to-project"]()); await wait(150);
    ok(/Turn checklist items into project tasks/.test(await p.textContent("#modalWrap")) && await ev(() => !document.querySelector('#modalWrap input[name="expand"]').checked), "row 125: expansion offered, unchecked");
    await p.check('#modalWrap input[name="expand"]'); await p.click("#modalWrap button.primary"); await wait(250);
    const pr = await ev(() => { const p = Object.values(S.projects).find(p => p.name === "Plan party"); const ts = all().filter(t => t.projectId === p.id); return { ts: ts.map(t => [t.title, t.status, t.completedAt]), due: p.due, tags: p.tags }; });
    ok(pr.ts.length === 2 && pr.ts.some(x => x[0] === "Invite" && x[1] === "done" && !x[2]) && pr.due === "2026-12-20" && pr.tags.includes("fun") && await ev(i => !!S.tasks[i].deletedAt, pt), "row 125: tasks keep order and checked state (no invented date); dates and tags move to the project");
    // A12: section notes
    const kit = await ev(() => { const k = Object.values(S.projects).find(p => p.name === "Refresh the kitchen"); if (!(k.sections || []).length) { k.sections = [{ id: "s1", title: "Prep" }]; saveProject(k); } return k.id; });
    await go("project-" + kit); await p.click(".pj-sec-h [data-act=\"sec-note\"]"); await p.fill('#modalWrap textarea[name="notes"]', "Order tiles first"); await p.click("#modalWrap button.primary"); await wait(200);
    ok(/Order tiles first/.test(await p.textContent("#viewBody .pj-secnotes")), "row A12: section notes");
    // A02: inline project create from the task menu
    await go("next"); const mid = await ev(() => document.querySelector("#viewBody .row[data-id]").dataset.id);
    await ev(i => Interact.openMenu(i, 200, 200, "project"), mid); await wait(150); await p.fill('#ctxMenu .mg-newproj input', "Brand new"); await p.press('#ctxMenu .mg-newproj input', "Enter");
    ok(await until(p, i => (S.projects[S.tasks[i].projectId] || {}).name === "Brand new", mid), "row A02: Move to project can create a project");
    // A06: Markdown checkboxes in notes only
    const md = await ev(() => createTask({ title: "MD", status: "next", notes: "- item\n[ ] open box\n[x] ticked box" }).id);
    await ev(i => { S.ui.dsec = { details: true }; (S.ui.notesMode = {})[i] = "preview"; openDrawer(i); }, md);
    ok(await until(p, () => document.querySelectorAll('#drawer .md-notes input[type="checkbox"]').length === 2 && document.querySelectorAll('#drawer .md-notes input[type="checkbox"]:checked').length === 1), "row A06: [ ] / [x] render as checkboxes");
    // A01 checklist paste with [x]
    await ev(i => { S.ui.dsec = { details: true }; openDrawer(i); }, md); await wait(100);
    await ev(() => { const n = document.querySelector("#d-newstep"); const dt = new DataTransfer(); dt.setData("text/plain", "- Passport\n- [x] Charger\n3. Socks"); n.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    ok(await until(p, i => JSON.stringify(S.tasks[i].steps.map(s => s.text + (s.done ? "✓" : ""))) === `["Passport","Charger✓","Socks"]`, md), "row A01: pasted lines become checklist items, [x] checked: " + await ev(i => JSON.stringify(S.tasks[i].steps), md));
    // 254/255: local file attachments, pasted image, project links
    await ev(() => { const n = document.querySelector("#d-notes-preview") ? null : null; S.ui.notesMode[S.openId] = "edit"; renderDrawer(); });
    ok(await p.locator("#drawer input[type=file]").count() === 1, "row 254: file attach control without an asset store");
    await p.setInputFiles("#drawer #d-file", { name: "spec.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    ok(await until(p, i => (S.tasks[i].attachments || []).some(a => a.name === "spec.txt" && /^data:/.test(a.data)), md), "row 254: file stored with the task: " + await ev(i => JSON.stringify({ att: (S.tasks[i].attachments || []).map(a => [a.name, String(a.data || "").slice(0, 20), a.ref || ""]), open: S.openId, inp: document.querySelectorAll("#drawer #d-file").length }), md));
    await ev(() => { const n = document.querySelector("#d-notes"); const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], "image.png", { type: "image/png" })); n.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    ok(await until(p, i => (S.tasks[i].attachments || []).some(a => /^pasted-.*\.png$/.test(a.name)), md), "row 255: pasted image saved as an attachment");
    await ev(() => closeDrawer()); await ev(k => ACT["edit-project"]({ dataset: { id: k } }, {}, {}), kit); await wait(150);
    await p.fill("#mgPLink", "example.org/plan"); await p.press("#mgPLink", "Enter");
    ok(await until(p, k => (S.projects[k].links || []).some(l => l.url === "https://example.org/plan"), kit), "row 254: projects take links and files"); await ev(() => closeModal());
    // A05: Done → Archived → Done keeps completion time; 73: archived project to Trash
    const dd = await ev(() => ["D1", "D2"].map(x => { const t = createTask({ title: x, status: "next" }); completeTask(t.id); return t.id; }));
    await ev(() => { S.ui.histTab = "done"; go("history"); }); await ev(i => { S.sel.clear(); i.forEach(x => S.sel.add(x)); render(); }, dd); await wait(150);
    const c0 = await ev(i => S.tasks[i[0]].completedAt, dd);
    await ev(() => { const e = document.querySelector('#bulkbar [data-act-change="bulk-status"]'); e.value = "archived"; e.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(150);
    await ev(() => { S.ui.histTab = "archived"; go("history"); }); await ev(i => { S.sel.clear(); i.forEach(x => S.sel.add(x)); render(); }, dd); await wait(150);
    await ev(() => { const e = document.querySelector('#bulkbar [data-act-change="bulk-status"]'); e.value = "done"; e.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(150);
    ok(await ev(([i, c]) => i.every(x => S.tasks[x].status === "done") && S.tasks[i[0]].completedAt === c, [dd, c0]), "row A05: Archived → Done keeps the completion time");
    // 86: inline destination in bulk
    await ev(i => { S.sel.clear(); i.forEach(x => S.sel.add(x)); render(); }, dd); await wait(100);
    await p.selectOption('#bulkbar [data-act-change="bulk-project"]', "__newproj"); await p.fill('#modalWrap input[name="name"]', "Bulk dest"); await p.click("#modalWrap button.primary");
    ok(await until(p, i => i.every(x => (S.projects[S.tasks[x].projectId] || {}).name === "Bulk dest"), dd), "row 86: bulk destination can be created inline"); await ev(() => { S.sel.clear(); render(); });
    const np = await ev(() => { const p = Object.values(S.projects).find(p => p.name === "Bulk dest"); completeProject(p.id); S.ui.histTab = "projects"; go("history"); return p.id; }); await wait(200);
    await p.click(`#viewBody [data-act="hist-ptrash"][data-id="${np}"]`); await p.click('#modalWrap [data-act="w13b-del"][data-v="trash"]'); await wait(150); // the shared delete chooser (js/projects/project-tools.js)
    ok(await ev(i => !!S.projects[i].deletedAt, np), "row 73: archived project can be moved to Trash");
    // A04: star on Board cards; 54: Someday projects in sections
    const f = await ev(() => { const t = all().find(t => t.focused && t.status === "next") || createTask({ title: "F", status: "next", focused: true }); return t.id; }); await go("board");
    ok(await p.locator(`[data-board-card="${f}"] .mg-fstar`).count() === 1, "row A04: focused tasks show a star on the Board");
    const sp = await ev(() => { S.settings.somedaySections = [{ id: "sx", name: "Books" }]; saveSettings(); return createProject({ name: "Someday proj", status: "someday" }).id; }); await go("someday");
    await p.selectOption(`#viewBody [data-act-change="sdsec-proj"][data-id="${sp}"]`, "sx"); ok(await ev(i => S.projects[i].somedaySection === "sx", sp), "row 54: Someday projects can be placed in sections");
    // 292: estimate token stays in the title when estimates are off
    ok(await ev(() => { S.settings.estimates = false; const r = parseQuick("Memo /estimate:30m"); S.settings.estimates = true; return r.title === "Memo /estimate:30m" && r.estimate === undefined; }), "row 292: estimates off leaves the token in the title");
    // 282, 286, 297: palettes, date format, default schedule time
    await go("settings/appearance"); await p.click('#viewBody [data-act="set-palette"][data-v="nord"]');
    ok(await until(p, () => document.documentElement.dataset.palette === "nord" && /Dracula/.test(document.querySelector("#viewBody").textContent)), "row 282: extra palettes (E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED)");
    await go("settings/general"); await p.selectOption('#viewBody [data-act-change="mg-datefmt"]', "iso"); ok(await ev(() => fmtDate("2026-12-25") === "2026-12-25"), "row 286: date format setting applies");
    await go("settings/calendar"); await p.fill('#viewBody [data-act-change="mg-schedtime"]', "13:30"); await p.dispatchEvent('#viewBody [data-act-change="mg-schedtime"]', "change");
    ok(await ev(() => { const t = createTask({ title: "Sched me", status: "next", estimate: 30 }); return calScheduleTask(t.id, "2026-11-20") === "2026-11-20T13:30"; }), "row 297: default schedule time is where scheduling starts");
    // 276/280: pane keyboard navigation
    await ev(() => document.activeElement.blur()); await go("next"); await ev(() => document.querySelector('#side .nav[data-route="next"]').focus()); await p.keyboard.press("ArrowRight");
    ok(await ev(() => !!document.activeElement.closest("#viewBody .row[data-id]")), "row 276: Arrow Right moves from the sidebar into the list " + await ev(() => [S.route, document.querySelectorAll("#viewBody .row[data-id]").length, document.activeElement.outerHTML.slice(0,80)]));
    const fe = await ev(() => document.activeElement.outerHTML.slice(0, 120)); await p.keyboard.press("ArrowLeft"); ok(await ev(() => !!document.activeElement.closest("#side")), "Arrow Left goes back: " + fe + " -> " + await ev(() => document.activeElement.outerHTML.slice(0, 80)));
    await ev(() => { S.settings.keyPreset = "vim"; }); await p.keyboard.press("l"); ok(await ev(() => !!document.activeElement.closest("#viewBody")), "row 280: Vim l / h panes"); await p.keyboard.press("h"); ok(await ev(() => !!document.activeElement.closest("#side")), "Vim h back");
  });
  /* MG-13 First launch Getting Started project; reflection card (rows 320, 178) */
  await T("MG-13", async ({ p, ev, ok, wait }) => {
    ok(await p.locator('#viewBody [data-act="getting-started"]').count() === 1, "row 320: onboarding offers a Getting Started project");
    await p.click('#viewBody [data-act="getting-started"]');
    ok(await until(p, () => { const p = Object.values(S.projects).find(p => p.name === "Getting Started"); return p && all().filter(t => t.projectId === p.id).length >= 4 && S.route === "project-" + p.id; }), "row 320: it creates and opens the project with hint tasks");
    const blob = await ev(async () => { const ta = document.createElement("textarea"); ta.id = "flReflect"; ta.value = "Good week"; document.body.appendChild(ta); const b = await reflectionCard(); ta.remove(); return b ? [b.type, b.size] : null; });
    ok(blob && blob[0] === "image/png" && blob[1] > 1000, "row 178: reflection card renders a PNG: " + JSON.stringify(blob));
  }, { examples: false });

  fs.rmSync(TMP, { recursive: true, force: true });
  if (fails.length) { console.log("\n" + fails.length + " test(s) failed:\n" + fails.join("\n")); process.exit(1); }
  console.log(`\nmindwtr-gaps smoke: ${n} checks passed`);
})();
