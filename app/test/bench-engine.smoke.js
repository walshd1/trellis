/* Smoke test for the cross-tool gaps (js/tasks/outline.js + engine/core/ui-base hooks): paused projects and tags,
   nested subtasks (nesting, collapse, hide done, Tab/Shift+Tab, menu indent/outdent, duplicate, trash, complete),
   planned date, per-project review intervals, repeat pause/resume/detach/skip, Undo toasts.
   Run: node test/bench-engine.smoke.js */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const FILE = "file://" + path.resolve(__dirname, "../index.html");
let n = 0;
const SC = require("./smoke-lib.js").serialChecks(); const ok = (name, cond, info) => { n++; SC.check(cond, name + (!cond && info !== undefined ? ": " + JSON.stringify(info) : "")); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push("console: " + m.text()); });
  await page.clock.install({ time: new Date(2026, 10, 18, 10, 0) }); // Wed 18 Nov 2026 10:00
  await page.goto(FILE);
  await page.clock.runFor(1500);
  await page.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (fn, a) => page.evaluate(fn, a);
  const tick = async (ms = 300) => { await page.clock.runFor(ms); };
  const go = async r => { await ev(r => go(r), r); await tick(); };
  const rowIds = () => ev(() => $$("#viewBody .row[data-id]").map(r => r.dataset.id));
  const row = id => page.locator(`#viewBody .row[data-id="${id}"]`).first();
  const toastBtn = async label => { const b = page.locator("#toasts .toast button", { hasText: label }).last(); await b.click(); await tick(); };
  const menuItem = async (id, cm) => { await row(id).click({ button: "right" }); await tick(100); await page.locator(`.cm [data-cm="${cm}"]`).first().click(); await tick(); };

  /* ---------- 1. paused projects and on-hold tags ---------- */
  const P = await ev(() => {
    const garden = createProject({ name: "Garden" }); const home = createProject({ name: "Home" });
    const mk = f => createTask(Object.assign({ status: "next" }, f)).id;
    return { garden: garden.id, home: home.id, mow: mk({ title: "Mow lawn", projectId: garden.id, due: today() }), fix: mk({ title: "Fix tap", projectId: home.id }), stamps: mk({ title: "Buy stamps", tags: ["errand"] }), call: mk({ title: "Call Sam", contexts: ["work/calls"] }) };
  });
  await go("next");
  ok("project task available while active", (await rowIds()).includes(P.mow));
  await go("project-" + P.garden);
  await ev(id => ACT["edit-project"]({ dataset: { id } }), P.garden); await tick();
  await page.selectOption('#modalWrap select[name="status"]', "someday");
  await page.locator('#modalWrap form[data-form="pj-project"] button.primary').click(); await tick();
  ok("project set to someday through the editor", await ev(id => S.projects[id].status === "someday", P.garden));
  ok("someday project's task still listed in the project", (await rowIds()).includes(P.mow));
  await go("next");
  ok("someday project hides its task from Next", !(await rowIds()).includes(P.mow));
  await go("today");
  ok("someday project hides its due task from Today", !(await rowIds()).includes(P.mow));
  await go("focus");
  ok("someday project hides its task from Focus", !(await rowIds()).includes(P.mow));
  await go("someday");
  // poll: under load the Someday view can draw after the first read
  let sd = false;
  for (let i = 0; i < 20 && !sd; i++) { sd = await ev(() => { const v = document.querySelector("#viewBody"); return !!v && v.innerText.includes("Garden"); }); if (!sd) { await tick(); await new Promise(r => setTimeout(r, 100)); } }
  ok("project shows under Someday projects", sd);
  await ev(id => { S.projects[id].status = "waiting"; saveProject(S.projects[id]); }, P.home); await tick();
  await go("next");
  ok("on-hold (waiting) project hides its task", !(await rowIds()).includes(P.fix));
  await go("contexts");
  ok("hold toggles injected on Contexts & Tags", await page.locator('#viewBody .ol-hold[data-v="errand"]').count() === 1 && await page.locator('#viewBody .ol-hold[data-v="@work"]').count() === 1);
  await page.locator('#viewBody .ol-hold[data-v="errand"]').click(); await tick();
  await page.locator('#viewBody .ol-hold[data-v="@work"]').click(); await tick();
  ok("tagHold saved", await ev(() => !!S.settings.tagHold.errand && !!S.settings.tagHold["@work"]));
  ok("held toggle shows pressed", await page.locator('#viewBody .ol-hold.on[data-v="errand"]').count() === 1);
  await go("next");
  let ids = await rowIds();
  ok("on-hold tag and context hide tasks from Next", !ids.includes(P.stamps) && !ids.includes(P.call), ids);
  await go("contexts");
  await page.locator('#viewBody .ol-hold[data-v="errand"]').click(); await tick();
  await toastBtn("Undo");
  ok("hold toggle has Undo", await ev(() => !!S.settings.tagHold.errand));
  await page.locator('#viewBody .ol-hold[data-v="errand"]').click(); await tick();
  await go("next");
  ok("reactivated tag returns to Next", (await rowIds()).includes(P.stamps));

  /* ---------- 2. nested subtasks ---------- */
  await ev(() => quickAdd("Plan trip\n  Book flights\n  Pack bag\n    Socks", { status: "next" }));
  await tick();
  const Q = await ev(() => { const f = n => all().find(t => t.title === n).id; return { trip: f("Plan trip"), book: f("Book flights"), pack: f("Pack bag"), socks: f("Socks"), car: createTask({ title: "Rent car", status: "next" }).id }; });
  await go("next");
  ids = await rowIds();
  ok("children follow their parent", ids.indexOf(Q.book) === ids.indexOf(Q.trip) + 1 && ids.indexOf(Q.socks) === ids.indexOf(Q.pack) + 1, ids);
  ok("depth attributes", await row(Q.book).getAttribute("data-depth") === "1" && await row(Q.socks).getAttribute("data-depth") === "2");
  ok("child count badge on parent", (await row(Q.trip).locator(".m-sub").innerText()).trim() === "0/2");
  await row(Q.trip).locator('[data-act="sub-twist"]').click(); await tick();
  ids = await rowIds();
  ok("collapse hides subtasks", !ids.includes(Q.book) && !ids.includes(Q.socks) && ids.includes(Q.trip));
  ok("collapse remembered on this device", await ev(id => JSON.parse(localStorage.getItem("trellis-layout-v1")).subCollapsed[id] === true, Q.trip));
  await row(Q.trip).locator('[data-act="sub-twist"]').click(); await tick();
  ok("expand shows them again", (await rowIds()).includes(Q.socks));
  // Tab / Shift+Tab on the keyboard-selected row
  await ev(id => { S.kb = $$("#viewBody .row[data-id]").findIndex(r => r.dataset.id === id); }, Q.car);
  await page.locator("body").press("Tab"); await tick();
  ok("Tab makes the selected row a subtask of the row above", await ev(o => Engine.parentOf(S.tasks[o.car], S.tasks) === o.trip, Q));
  ok("keyboard selection follows the task", await ev(id => { const r = $("#viewBody .row.kb"); return !!r && r.dataset.id === id; }, Q.car));
  await page.locator("body").press("Shift+Tab"); await tick();
  ok("Shift+Tab outdents", await ev(id => Engine.parentOf(S.tasks[id], S.tasks) === null, Q.car));
  await menuItem(Q.car, "ol-indent");
  ok("menu: Make subtask of previous", await ev(o => Engine.parentOf(S.tasks[o.car], S.tasks) === o.trip, Q));
  await toastBtn("Undo");
  ok("indent has Undo", await ev(id => Engine.parentOf(S.tasks[id], S.tasks) === null, Q.car));
  await ev(o => makeSubtask(o.car, o.trip, { silent: true }), Q); await tick();
  await menuItem(Q.car, "ol-outdent");
  ok("menu: Outdent", await ev(id => Engine.parentOf(S.tasks[id], S.tasks) === null, Q.car));
  // search keeps matching children, with a breadcrumb
  await ev(() => { S.search = "Socks"; $("#search").value = "Socks"; headKey = null; renderBody(); }); await tick();
  // under a loaded machine the filtered list can need a few more clock steps to draw; poll instead of reading once
  let crumb = "";
  for (let i = 0; i < 30 && !crumb.includes("Plan trip › Pack bag"); i++) { crumb = await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"] .sub-crumb`); return r ? r.innerText : ""; }, Q.socks); if (!crumb.includes("Plan trip › Pack bag")) { await tick(); await new Promise(r => setTimeout(r, 100)); } }
  ok("search result shows the parent breadcrumb", crumb.includes("Plan trip › Pack bag"));
  await ev(() => { S.search = ""; $("#search").value = ""; headKey = null; }); await go("next");
  // complete parent with open subtasks → offer
  await row(Q.trip).locator('[data-act="toggle"]').click(); await tick();
  ok("completing a parent offers to complete its subtasks", await page.locator("#toasts .toast", { hasText: "subtasks are still open" }).count() === 1);
  await toastBtn("Complete them");
  ok("subtasks completed", await ev(o => [o.book, o.pack, o.socks].every(id => S.tasks[id].status === "done"), Q));
  await toastBtn("Undo");
  ok("completing subtasks has Undo", await ev(o => [o.book, o.pack, o.socks].every(id => S.tasks[id].status === "next"), Q));
  await ev(id => reopenTask(id), Q.trip); await tick();
  // hide done subtasks (list toolbar, per device): search results include done tasks
  await ev(o => { [o.trip, o.book, o.pack, o.socks].forEach(id => updateTask(id, { tags: ["trip"] })); completeTask(o.book); }, Q); await tick();
  await ev(() => { S.search = "labels in trip && (done = true || done = false)"; $("#search").value = S.search; headKey = null; renderBody(); }); await tick();
  ok("done subtask listed under its parent in search", (await rowIds()).includes(Q.book) && await row(Q.book).getAttribute("data-depth") === "1");
  if (!(await page.locator('[data-act="sub-hide-done"]').first().isVisible())) { await page.locator('#viewBody [data-act="ltb-more"]').first().click(); await tick(); }
  await page.locator('[data-act="sub-hide-done"]').first().click(); await tick();
  ok("hide done subtasks saved per device", await ev(() => lpGet("hideDoneSub", false) === true));
  ids = await rowIds();
  ok("done subtask hidden, open ones stay", !ids.includes(Q.book) && ids.includes(Q.pack), ids);
  // read the badge from the page (no locator wait) and poll: under load the list can redraw once more after the hide
  let badge = "";
  for (let i = 0; i < 20 && badge !== "1/2"; i++) { badge = await ev(id => { const b = document.querySelector(`#viewBody .row[data-id="${id}"] .m-sub`); return b ? b.innerText.trim() : "(no badge)"; }, Q.trip); if (badge !== "1/2") { await tick(); await new Promise(r => setTimeout(r, 100)); } }
  ok("parent badge still counts all subtasks", badge === "1/2", badge);
  await ev(() => { lpSet("hideDoneSub", null); S.search = ""; $("#search").value = ""; headKey = null; reopenTask(Object.values(S.tasks).find(t => t.title === "Book flights").id); }); await go("next");
  // auto-complete parent (setting)
  await go("settings");
  const auto = page.locator('[data-act-change="ol-set"][data-k="autoCompleteParent"]');
  if (await auto.count()) { await auto.check(); await tick(); } else await ev(() => { S.settings.autoCompleteParent = true; saveSettings(); });
  ok("autoCompleteParent setting on", await ev(() => S.settings.autoCompleteParent === true));
  await go("next");
  await row(Q.socks).locator('[data-act="toggle"]').click(); await tick();
  ok("completing the last open subtask completes its parent", await ev(o => S.tasks[o.socks].status === "done" && S.tasks[o.pack].status === "done" && S.tasks[o.trip].status !== "done", Q));
  await row(Q.book).locator('[data-act="toggle"]').click(); await tick();
  ok("auto-complete climbs when every direct subtask is done", await ev(o => S.tasks[o.trip].status === "done", Q));
  await ev(o => { S.settings.autoCompleteParent = false; [o.trip, o.pack, o.socks, o.book].forEach(id => reopenTask(id)); }, Q); await tick();
  // duplicate parent duplicates subtasks
  const before = await ev(() => all().length);
  await menuItem(Q.trip, "dup");
  ok("duplicate copies the parent and 3 subtasks", await ev(b => all().length === b + 4, before));
  ok("copied subtasks nest under the copy", await ev(() => { const cps = all().filter(t => t.title === "Plan trip"); const cp = cps.find(t => t.relations.some(r => r.kind === "copiedfrom")); return Engine.childrenOf(cp, S.tasks).map(t => t.title).sort().join() === "Book flights,Pack bag"; }));
  await toastBtn("Undo");
  ok("duplicate has Undo", await ev(b => all().length === b, before));
  // trash parent asks about subtasks
  await ev(id => openDrawer(id), Q.trip); await tick();
  await ev(() => ACT["d-trash"]()); await tick();
  ok("trash parent asks inline", await page.locator("#toasts .toast", { hasText: "subtasks were kept" }).count() === 1);
  ok("subtasks kept until asked", await ev(o => !S.tasks[o.book].deletedAt, Q));
  await toastBtn("Trash subtasks too");
  ok("subtasks trashed too", await ev(o => [o.book, o.pack, o.socks].every(id => !!S.tasks[id].deletedAt), Q));
  await toastBtn("Undo");
  ok("trash with subtasks has Undo", await ev(o => [o.trip, o.book, o.pack, o.socks].every(id => !S.tasks[id].deletedAt), Q));

  /* ---------- 3. planned date ---------- */
  const D = await ev(() => createTask({ title: "Draft talk", status: "next", due: addDays(today(), 5) }).id);
  await ev(id => openDrawer(id), D); await tick();
  await ev(() => { const s = $('#drawer .dsec[data-dsec="scheduling"]'); if (s && !s.classList.contains("open")) s.querySelector(".dsec-h").click(); }); await tick();
  ok("Planned field in Scheduling", await page.locator("#d-planned").count() === 1);
  await page.locator("#d-planned").fill("2026-11-18"); await page.locator("#d-planned").dispatchEvent("change"); await tick();
  ok("planned saved as a date", await ev(id => S.tasks[id].planned === "2026-11-18", D));
  await ev(() => closeDrawer()); await go("today");
  ok("Today lists tasks planned for today", (await page.locator("#viewBody").innerText()).includes("Planned for today") && (await rowIds()).includes(D));
  await go("focus");
  ok("Focus Today section includes the planned task", await ev(id => Engine.focusSections(all(), S.projects, ctx()).today.some(t => t.id === id), D) && (await rowIds()).includes(D));
  ok("row shows a Planned chip", (await row(D).innerText()).includes("Planned"));
  await ev(id => updateTask(id, { planned: addDays(today(), 2) }), D); await tick();
  await go("next");
  ok("a future planned date does not hide the task", (await rowIds()).includes(D));
  await go("upcoming");
  ok("Upcoming places it on its planned day", await ev(id => { const g = $$("#viewBody .group").find(x => x.querySelector(`.row[data-id="${id}"]`)); return !!g && g.querySelector(".group-h").textContent.includes("Fri"); }, D));
  ok("due stays the deadline", await ev(id => S.tasks[id].due === addDays(today(), 5), D));

  /* ---------- 4. per-project review intervals ---------- */
  await go("project-" + P.home);
  await ev(id => ACT["edit-project"]({ dataset: { id } }), P.home); await tick();
  await page.fill('#modalWrap input[name="reviewN"]', "2"); await page.selectOption('#modalWrap select[name="reviewUnit"]', "week");
  await page.locator('#modalWrap form[data-form="pj-project"] button.primary').click(); await tick();
  ok("reviewEvery saved from the project editor", await ev(id => JSON.stringify(S.projects[id].reviewEvery) === '{"n":2,"unit":"week"}', P.home));
  await page.locator('#viewHead [data-act="ol-reviewed"], #viewBody [data-act="ol-reviewed"]').first().click(); await tick();
  ok("Mark reviewed sets reviewAt = today + interval", await ev(id => S.projects[id].reviewAt === addDays(today(), 14), P.home));
  await toastBtn("Undo");
  ok("Mark reviewed has Undo", await ev(id => !S.projects[id].reviewAt, P.home));
  const R = await ev(() => { const a = createProject({ name: "Taxes", reviewAt: addDays(today(), -2) }); const b = createProject({ name: "Blog", reviewAt: addDays(today(), 9) }); return { a: a.id, b: b.id }; });
  await go("review-projects");
  // poll the drawn list (one read right after the route change can land before the view draws under load)
  let rp = null;
  for (let i = 0; i < 20 && !(rp && rp.due && rp.taxes && !rp.blog); i++) { rp = await ev(a => { const l = document.querySelector("#viewBody .list"); const t = l ? l.innerText : ""; return { due: !!document.querySelector(`#viewBody .ol-rp[data-proj="${a}"]`), taxes: t.includes("Taxes"), blog: t.includes("Blog") }; }, R.a); if (!(rp.due && rp.taxes && !rp.blog)) { await tick(); await new Promise(r => setTimeout(r, 100)); } }
  ok("review-projects lists due projects only", rp.due && rp.taxes && !rp.blog, rp);
  await page.locator(`#viewBody .ol-rp[data-proj="${R.a}"] [data-act="ol-reviewed"]`).first().click(); await tick();
  ok("reviewed project leaves the due list (default 1 week)", await ev(id => S.projects[id].reviewAt === addDays(today(), 7) && !Engine.projectsDueForReview(S.projects, ctx()).some(p => p.id === id), R.a));
  await ev(() => { S.settings.reviewState = { weekly: { step: "projects", date: today(), started: Date.now() } }; });
  await ev(id => { S.projects[id].reviewAt = addDays(today(), -1); saveProject(S.projects[id]); }, R.a);
  await go("review");
  ok("weekly review Projects step shows review status + Mark reviewed", await page.locator(`#viewBody .fl-card[data-proj="${R.a}"] .ol-rv [data-act="ol-reviewed"]`).count() === 1);

  /* ---------- 5. repeat controls ---------- */
  const W = await ev(() => createTask({ title: "Water plants", status: "next", due: today(), recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 } }).id);
  await go("next");
  await menuItem(W, "ol-pause");
  ok("menu: Pause repeat", await ev(id => S.tasks[id].recurrence.paused === true, W));
  await row(W).locator('[data-act="toggle"]').click(); await tick();
  ok("completing a paused series creates no successor", await ev(() => all().filter(t => t.title === "Water plants").length === 1));
  await ev(id => openDrawer(id), W); await tick();
  await ev(() => { const s = $('#drawer .dsec[data-dsec="scheduling"]'); if (s && !s.classList.contains("open")) s.querySelector(".dsec-h").click(); }); await tick();
  await page.locator('#drawer [data-act="ol-pause"][data-v="0"]').click(); await tick();
  const nxt = await ev(() => all().find(t => t.title === "Water plants" && isOpen(t)));
  ok("Resume repeat (editor) adds the next occurrence without backfill", nxt && nxt.due === "2026-11-25" && !nxt.recurrence.paused, nxt && nxt.due);
  await ev(() => closeDrawer());
  const X = await ev(() => createTask({ title: "Weekly report", status: "next", due: today(), recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 } }).id);
  await go("next");
  await menuItem(X, "ol-detach");
  ok("detach: this occurrence becomes a one-off", await ev(id => S.tasks[id].recurrence === null && S.tasks[id].due === today(), X));
  ok("detach: series moves to the next occurrence", await ev(() => all().some(t => t.title === "Weekly report" && t.recurrence && t.due === addDays(today(), 7))));
  await toastBtn("Undo");
  ok("detach has Undo", await ev(id => !!S.tasks[id].recurrence && all().filter(t => t.title === "Weekly report").length === 1, X));
  await menuItem(X, "ol-skip");
  ok("menu: Skip this occurrence", await ev(id => S.tasks[id].skipped === true && all().some(t => t.title === "Weekly report" && isOpen(t) && t.due === addDays(today(), 7)), X));
  await toastBtn("Undo");
  ok("skip has Undo", await ev(id => !S.tasks[id].skipped && isOpen(S.tasks[id]) && all().filter(t => t.title === "Weekly report").length === 1, X));
  await ev(id => openDrawer(id), X); await tick();
  await ev(() => { const s = $('#drawer .dsec[data-dsec="scheduling"]'); if (s && !s.classList.contains("open")) s.querySelector(".dsec-h").click(); }); await tick();
  ok("editor shows Skip, Pause and Detach", await page.locator('#drawer [data-act="d-skip"]').count() === 1 && await page.locator('#drawer [data-act="ol-pause"]').count() === 1 && await page.locator('#drawer [data-act="ol-detach"]').count() === 1);
  await page.locator('#drawer [data-act="d-skip"]').click(); await tick();
  ok("editor Skip this occurrence works", await ev(id => S.tasks[id].skipped === true, X));

  /* ---------- 6. narrow layout + errors ---------- */
  await page.setViewportSize({ width: 400, height: 800 }); await go("next"); await tick();
  ok("no horizontal scroll at 400px with nested rows", await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ok("no page errors", errors.length === 0, errors);
  await browser.close();
  console.log(`bench-engine smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
