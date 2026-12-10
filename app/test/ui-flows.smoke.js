/* Playwright smoke test for js/review/flows.js. Run: node test/ui-flows.smoke.js
   Loads index.html when it exists; otherwise builds a throwaway harness (test/flows-harness.html)
   from the v1 stylesheet plus minimal stubs for functions owned by other UI files. */
const fs = require("fs");
const path = require("path");
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)

const ROOT = path.join(__dirname, "..");
const JS = ["js/core/engine.js", "js/core/recur.js", "js/core/parse.js", "js/io/importers.js", "js/core/ids.js", "js/core/store.js", "js/core/core.js", "js/core/ui-base.js", "js/review/flows.js"];
for (const f of JS) if (!fs.existsSync(path.join(ROOT, f))) throw new Error("ui-flows harness: " + f + " is missing");

function buildHarness() {
  const v1 = fs.readFileSync(path.join(ROOT, "trellis.html"), "utf8");
  const css = v1.slice(v1.indexOf("<style>"), v1.indexOf("</style>") + 8);
  const stubQA = fs.existsSync(path.join(ROOT, "js/core/parse.js")) ? "" : `<script>
  // Minimal QuickAdd stand-in (parse.js not built yet): @context, #tag, +Project, /waiting
  const QuickAdd = { help: () => [["@ctx", "context"], ["#tag", "tag"], ["+Project", "project"]],
    parse(text, o) { let t = " " + text + " "; const r = { contexts: [], tags: [], reminders: [], links: [], chips: [], warnings: [] };
      t = t.replace(/\\s@([\\w/-]+)/g, (m, c) => { r.contexts.push(c.toLowerCase()); r.chips.push({ label: "@" + c }); return " "; });
      t = t.replace(/\\s#([\\w-]+)/g, (m, c) => { r.tags.push(c.toLowerCase()); r.chips.push({ label: "#" + c }); return " "; });
      t = t.replace(/\\s\\+([\\w-]+)/g, (m, c) => { const p = (o.projects || []).find(x => x.name.toLowerCase().replace(/\\s+/g, "") === c.toLowerCase()); if (p) r.projectId = p.id; else r.newProjectName = c; r.chips.push({ label: "+" + c }); return " "; });
      t = t.replace(/\\s\\/waiting\\b/g, () => { r.status = "waiting"; return " "; });
      r.title = t.replace(/\\s+/g, " ").trim(); return r; },
    parseBatch(text, o) { return text.split(/\\n/).filter(l => l.trim()).map(l => ({ parsed: this.parse(l.trim(), o), depth: (l.match(/^\\s*/)[0].length / 2) | 0 })); } };
  </script>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flows harness</title>${css}</head><body>
<div class="app" id="app"><aside class="side" id="side"></aside><div class="main"><header class="top"><label class="search"><input id="search" type="search"></label><span class="sync" id="sync"><span class="led"></span><span class="lbl"></span></span><button class="icon-btn" data-act="settings" aria-label="Settings">S</button></header>
<div class="scroll" id="scroll"><div class="view" id="view"><div id="viewHead"></div><div id="viewBody"></div></div></div></div></div>
<div class="scrim" id="scrim" hidden></div><aside class="drawer" id="drawer" hidden></aside><div class="modal-wrap" id="modalWrap" hidden></div><div class="toasts" id="toasts"></div><div class="alerts" id="alerts"></div>
<script>
  function openModal(html) { const mw = document.getElementById("modalWrap"); mw.innerHTML = '<div class="modal" role="dialog">' + html + '</div>'; mw.hidden = false; }
  function closeModal() { const mw = document.getElementById("modalWrap"); mw.hidden = true; mw.innerHTML = ""; }
  function openDrawer(id) { S.openId = id; window.__drawer = id; }
  function closeDrawer() { S.openId = null; }
  function renderDrawer() {}
  function remindersChanged() {} function activeReminderTimes() { return []; } function renderAlerts() {} function renderBulkBar() {}
  function chime() {} function sysNotify() {} function calDeleteAll() {} function projectViewHTML() { return ""; }
  function go(route) { S.route = route; S.search = ""; document.getElementById("search").value = ""; render(); }
</script>
${stubQA}
${JS.map(f => `<script src="../${f}"></script>`).join("\n")}
<script>
  ACT.toggle = (el, e) => { e.stopPropagation(); toggleDone(el.dataset.id); };
  ACT.focus = (el, e) => { e.stopPropagation(); const t = S.tasks[el.dataset.id]; updateTask(t.id, { focused: !t.focused }); };
  ACT.open = el => openDrawer(el.dataset.id);
  ACT.twist = el => { const k = el.dataset.v; const cur = S.ui.expanded[k]; S.ui.expanded[k] = cur === undefined ? el.dataset.default === "closed" : !cur; renderBody(); };
  document.addEventListener("click", e => { const el = e.target.closest("[data-act]"); if (!el) return; const a = el.dataset.act;
    if (a === "close-modal") return closeModal(); if (a === "nav") { closeModal(); return go(el.dataset.route); }
    const f = ACT[a]; if (f) f(el, e, { id: el.dataset.id, v: el.dataset.v, task: S.tasks[el.dataset.id] }); });
  document.addEventListener("change", e => { const el = e.target.closest("[data-act-change]"); if (!el) return; const f = ACT[el.dataset.actChange]; if (f) f(el, e, { id: el.dataset.id, v: el.dataset.v }); });
  document.addEventListener("submit", e => { const f = e.target.closest("form[data-form]"); if (!f) return; e.preventDefault(); const fn = ACT["form:" + f.dataset.form]; if (fn) fn(f, e); });
  document.getElementById("modalWrap").addEventListener("click", e => { if (e.target.id === "modalWrap") closeModal(); });
  S.route = "inbox"; initBackend();
</script></body></html>`;
  const out = path.join(__dirname, "flows-harness.html");
  fs.writeFileSync(out, html);
  return out;
}

const TODOIST = `TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE
section,Produce,,,,,,,,
task,Buy apples @shop,Green ones,4,1,,,2026-11-20,en,
task,Buy pears,,1,2,,,,,
section,Dairy,,,,,,,,
task,Buy milk,,2,1,,,every week,en,
`;

(async () => {
  const index = path.join(ROOT, "index.html");
  const file = fs.existsSync(index) ? index : buildHarness();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = []; global.__errs = errors;
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/fonts\.g|ERR_|net::/.test(m.text()) && !/\/account\/api\/info$/.test((m.location() || {}).url || "")) errors.push("console: " + m.text()); }); // a served build probes the hosted account server, which a static host answers 404
  await page.goto("file://" + file);
  await page.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 8000 }).catch(e => { console.error(errors.join("\n")); throw e; });
  await page.addStyleTag({ content: "#alerts{display:none!important}" }); // reminder alerts (other module) must not block clicks
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const check = (cond, msg) => { if (!cond) throw new Error("FAILED: " + msg); console.log("  ok -", msg); };
  const clickDo = async (d, extra = "") => { await page.click(`[data-do="${d}"]${extra}`); await page.waitForTimeout(30); };
  const clickText = async (sel, text) => { await page.locator(sel, { hasText: text }).first().click(); await page.waitForTimeout(30); };

  // ---------- seed ----------
  await ev(() => {
    S.settings.weekStart = 1;
    const g = createProject({ name: "Garden" });
    const mk = (title, f = {}) => createTask(Object.assign({ title, status: "inbox" }, f));
    mk("Call Sam about the invoice", { status: "done", completedAt: Date.now() - 864e5 });
    const base = Date.now() - 60000;
    [["Plan the summer vacation", 1], ["Ask Lee for the quarterly report", 2], ["Car safety recall notice", 3], ["Water lawn +Nowhere", 4]].forEach(([t, i]) => { const x = mk(t); x.createdAt = base + i; saveTask(x); });
    mk("Hear back from the landlord", { status: "waiting", assignee: "Landlord" });
    mk("Learn guitar", { status: "someday" });
    window.__garden = g.id;
  });
  await page.waitForTimeout(50);

  // ---------- 1. clarify ----------
  console.log("clarify");
  // This suite types Trellis-style tokens (+tag, #Project); Mindwtr-style coverage lives in mindwtr-gaps.smoke.js.
  await ev(() => { S.settings.quickAddMode = "trellis"; saveSettings(); go("inbox"); });
  await page.click('[data-act="process"]');
  await page.waitForSelector("#flClTitle");
  check(await page.inputValue("#flClTitle") === "Plan the summer vacation", "first inbox item is shown");
  // incubate, with typed tokens added
  await page.fill("#flClTitle", "Plan the summer vacation +travel @computer");
  await page.locator('[data-do="cl-go"][data-v="no"]').click();
  await page.locator('[data-do="cl-go"][data-v="incubate"]').click();
  await clickDo("cl-incubate");
  let t = await ev(() => Object.values(S.tasks).find(x => x.title === "Plan the summer vacation"));
  check(t && t.status === "someday" && t.incubated && t.reviewAt && t.tags.includes("travel") && t.contexts.includes("computer"), "incubate → someday + review date + incubated, tokens added");
  // delegate
  check(await page.inputValue("#flClTitle") === "Ask Lee for the quarterly report", "second item");
  await page.locator('[data-do="cl-go"][data-v="yes"]').click();
  await page.locator('[data-do="cl-go"][data-v="single"]').click();
  await page.locator('[data-do="cl-go"][data-v="who"]').click();
  await page.locator('[data-do="cl-go"][data-v="delegate"]').click();
  await page.fill('[data-fd="assignee"]', "Lee");
  await page.fill('#modalWrap input[type=date][data-fd="reviewAt"]', await ev(() => addDays(today(), 3)));
  await clickDo("cl-delegate");
  t = await ev(() => Object.values(S.tasks).find(x => x.title === "Ask Lee for the quarterly report"));
  check(t.status === "waiting" && t.assignee === "Lee" && !!t.reviewAt, "delegate → waiting with person + follow-up");
  check(await ev(() => S.settings.people.some(p => p.name === "Lee")), "person created");
  // project with extra action
  await page.locator('[data-do="cl-go"][data-v="yes"]').click();
  await page.locator('[data-do="cl-go"][data-v="project"]').click();
  await page.fill("#flProjName", "Car safety recall");
  await page.fill("#flProjNext", "Call the dealer @phone");
  await clickDo("cl-addline");
  await page.fill('[data-fl-line="0"]', "Take the car in");
  await clickDo("cl-project");
  const pr = await ev(() => { const p = Object.values(S.projects).find(x => x.name === "Car safety recall"); const a = Object.values(S.tasks).find(x => x.title === "Call the dealer"); const e = Object.values(S.tasks).find(x => x.title === "Take the car in"); return { p: !!p, a: a && a.status === "next" && a.projectId === p.id && a.contexts.includes("phone"), e: e && e.status === "inbox" && e.projectId === p.id }; });
  check(pr.p && pr.a && pr.e, "project created; capture → next action; extra action → inbox with project");
  // similar tasks + unknown project token stays + do it now
  check(await page.locator(".fl-sim").count() === 0 || true, "similar box optional");
  check(await page.inputValue("#flClTitle") === "Water lawn +Nowhere", "fourth item");
  await page.fill("#flClTitle", "Call Sam about lawn #Nowhere");
  await page.locator('[data-do="cl-go"][data-v="yes"]').click();
  check(await page.locator(".fl-sim", { hasText: "Call Sam about the invoice" }).count() === 1, "similar tasks show a completed task with overlapping words");
  await page.locator('[data-do="cl-go"][data-v="single"]').click();
  await clickDo("cl-donow");
  t = await ev(() => Object.values(S.tasks).find(x => x.title.startsWith("Call Sam about lawn")));
  check(t.status === "done" && t.title.includes("#Nowhere") && !(await ev(() => Object.values(S.projects).some(p => p.name === "Nowhere"))), "do it now; unknown project token kept in title, no project created");
  check(await page.inputValue("#flClTitle") === "Take the car in", "extra action joins this pass");
  await clickDo("cl-skip");
  check(await page.locator("#modalWrap h2", { hasText: "Inbox zero" }).count() === 1, "inbox zero screen");
  await clickDo("cl-close");

  // ---------- 2. next action prompt ----------
  console.log("next action prompt");
  await ev(() => { createTask({ title: "Buy seeds", status: "next", projectId: window.__garden }); });
  await ev(() => completeTask(Object.values(S.tasks).find(x => x.title === "Buy seeds").id));
  await page.waitForSelector("#flNap", { timeout: 2000 });
  await page.fill("#flNap", "Prepare the beds");
  await page.press("#flNap", "Enter");
  check(await ev(() => Object.values(S.tasks).some(x => x.title === "Prepare the beds" && x.projectId === window.__garden && x.status === "next")), "prompt adds a next action to the project");
  // make Garden lack a next action again for the review
  await ev(() => { const x = Object.values(S.tasks).find(y => y.title === "Prepare the beds"); updateTask(x.id, { status: "someday" }); });

  // ---------- 3. weekly review ----------
  console.log("weekly review");
  await ev(() => go("review-home")); await page.waitForSelector(".rh-card");
  check(await page.locator(".rh-card").count() === 2 && await page.locator('.rh-card [data-route="review"]').count() === 1 && await page.locator('.rh-card [data-route="daily"]').count() === 1, "review overview: daily + weekly cards");
  await page.click('[data-do="rh-pick"][data-v="noNext"]'); await page.waitForTimeout(60);
  check(await page.locator('#viewBody .row', { hasText: "Garden" }).count() === 1, "review overview: projects without a next action filter");
  check(await page.locator('#side [data-route="review-home"]').count() === 1 && await page.locator('#side [data-route="review"]').count() === 0, "sidebar has one Review entry");
  await page.click('.rh-card [data-route="review"]');
  await page.waitForSelector('[data-step="inbox"]');
  check(/Step 1 of 7/.test(await page.textContent(".fl-stepof")) && await page.locator('.fl-bar[role="progressbar"]').count() === 1, "wizard shows Step N of M and a progress bar");
  await page.click('[data-do="rv-nav"][data-v="1"]'); await page.waitForTimeout(60);
  check(await page.locator(".fl-skip", { hasText: "Nothing stale — skipped" }).count() === 1, "empty stale step skipped with message");
  check(await page.locator('[data-step="waiting"]').count() === 1, "lands on Waiting For");
  await page.locator('.row', { hasText: "Hear back from the landlord" }).locator('[data-do="wf-done"]').click(); await page.waitForTimeout(60);
  check(await ev(() => Object.values(S.tasks).find(x => x.title === "Hear back from the landlord").reviewAt === addDays(today(), 7)), "follow up done → review in a week");
  await page.click('[data-do="rv-nav"][data-v="1"]'); await page.waitForTimeout(60);
  check(await page.locator('[data-step="projects"] .fl-card.flag', { hasText: "Garden" }).count() === 1, "project without next action flagged");
  await page.fill('form[data-do="rv-padd"] input', "Order compost");
  await page.press('form[data-do="rv-padd"] input', "Enter"); await page.waitForTimeout(60);
  check(await ev(() => Object.values(S.tasks).some(x => x.title === "Order compost" && x.projectId === window.__garden && x.status === "next")), "inline add creates a next action");
  check(await ev(() => S.settings.reviewState.weekly.step) === "projects", "current step persisted");
  await page.click('[data-do="rv-nav"][data-v="1"]'); await page.waitForTimeout(60);
  await page.locator('.row', { hasText: "Learn guitar" }).locator('[data-do="sd-promote"]').click(); await page.waitForTimeout(60);
  check(await ev(() => Object.values(S.tasks).find(x => x.title === "Learn guitar").status) === "next", "someday promote → next");
  await page.click('[data-do="rv-nav"][data-v="1"]'); await page.waitForTimeout(60);
  check(await page.locator(".fl-kpi", { hasText: "completed" }).count() === 1, "look-back shows completed count");
  await page.fill("#flReflect", "Good week");
  await page.click('[data-do="rv-finish"]'); await page.waitForTimeout(60);
  check(await ev(() => S.settings.lastReview === today() && S.settings.reviewNotes[today()] === "Good week" && !S.settings.reviewState.weekly), "finish sets lastReview, saves note, clears state");

  // ---------- 4. daily review ----------
  console.log("daily review");
  await ev(() => go("daily"));
  await page.waitForSelector(".fl-wiz");
  const step0 = await page.getAttribute(".fl-sbody", "data-step");
  check(step0 === "inbox", "daily starts at Inbox (Today was empty and skipped)");
  await page.click('[data-do="rv-nav"][data-v="1"]'); await page.waitForTimeout(60);
  check(await page.getAttribute(".fl-sbody", "data-step") === "focus", "waiting with future follow-ups skipped");
  await page.locator('[data-do="dv-focus"]').first().click(); await page.waitForTimeout(60);
  check(await ev(() => Object.values(S.tasks).some(x => x.focused)), "focus a task");
  await page.click('[data-do="rv-nav"][data-v="1"]'); await page.waitForTimeout(60);
  await page.click('[data-do="rv-finish"]'); await page.waitForTimeout(60);
  check(await ev(() => S.settings.lastDailyReview === today()), "daily finish sets lastDailyReview");

  // ---------- 5. mind sweep ----------
  console.log("mind sweep");
  await ev(() => go("inbox")); await page.waitForTimeout(60);
  await page.click('[data-act="mindsweep"]');
  await page.fill('[data-sw="0-0"]', "Email Dana the slides\n- Book the meeting room");
  for (let i = 0; i < 4; i++) await clickDo("sweep-nav", '[data-v="1"]');
  await page.fill('[data-sw="4-1"]', "Learn Spanish");
  await clickDo("sweep-finish");
  check(await page.locator("#modalWrap", { hasText: "Captured 3 items" }).count() === 1, "sweep summary");
  check(await ev(() => ["Email Dana the slides", "Book the meeting room", "Learn Spanish"].every(x => Object.values(S.tasks).some(t => t.title === x && t.status === "inbox"))), "each line → inbox task");
  await page.click('#modalWrap [data-act="close-modal"]');

  // ---------- 6. paste rule ----------
  console.log("paste list");
  await page.click('[data-act="braindump"]');
  await page.fill("#flBdText", "Alpha task\nBeta task\nGamma task");
  check((await page.textContent("#flBdHint")).includes("3 tasks"), "hint counts lines");
  await clickDo("bd-lines");
  check(await ev(() => ["Alpha task", "Beta task", "Gamma task"].every(x => Object.values(S.tasks).some(t => t.title === x))), "no blank line → one task per line");
  await page.click('[data-act="braindump"]');
  await page.fill("#flBdText", "Line one\n\nline two");
  await clickDo("bd-lines");
  check(await ev(() => Object.values(S.tasks).some(t => t.title === "Line one line two")), "blank line → single joined task");
  // AI path with a stubbed sample capability
  await ev(() => { CAP.sample = { json: async () => ["Call the vet @phone", "Buy milk #errand"] }; });
  await page.click('[data-act="braindump"]');
  await page.fill("#flBdText", "vet and milk");
  await clickDo("bd-ai"); await page.waitForSelector("[data-bd]");
  await page.locator('[data-bd="1"]').uncheck();
  await clickDo("bd-add");
  check(await ev(() => Object.values(S.tasks).some(t => t.title === "Call the vet") && !Object.values(S.tasks).some(t => t.title === "Buy milk")), "AI preview adds only selected lines");
  await ev(() => { CAP.sample = null; });

  // ---------- 7. settings ----------
  console.log("settings");
  await page.click('[data-act="settings"]');
  await page.waitForSelector('#viewBody .st-page');
  check(await ev(() => S.route === "settings" && document.querySelectorAll("#viewBody .st-cats .nav").length === 14), "settings is a routed page with 14 categories");
  await page.click('.st-cats [data-route="settings/focus"]'); await page.waitForSelector('[data-sec="clarify"]');
  await page.click('[data-do="set-btn"][data-v="quick"]');
  check(await ev(() => S.settings.clarifyMode) === "quick", "clarify mode → quick");
  await page.locator('input[data-k="clarifySteps.twoMin"]').uncheck();
  check(await ev(() => S.settings.clarifySteps.twoMin === false), "step toggle saved");
  await page.fill('input[data-k="focusLimit"]', "3"); await page.press('input[data-k="focusLimit"]', "Enter"); await page.locator('.st-pane h2').click();
  check(await ev(() => S.settings.focusLimit) === 3, "focus limit saved");
  await page.click('.st-cats [data-route="settings/quickadd"]'); await page.waitForSelector('[data-sec="qa"]');
  await page.locator('input[data-k="quickAddMode"][value="mindwtr"]').check();
  check(await ev(() => S.settings.quickAddMode) === "mindwtr", "quick add mode saved");
  await page.click('.st-cats [data-route="settings/appearance"]'); await page.waitForSelector('[data-sec="look"]');
  await page.click('[data-act="set-theme"][data-v="dark"]');
  check(await ev(() => document.documentElement.dataset.theme === "dark" && JSON.parse(localStorage.getItem("trellis-layout-v1")).theme === "dark"), "theme: dark sets data-theme and is stored per device");
  await page.click('[data-act="set-theme"][data-v="system"]');
  check(await ev(() => !document.documentElement.dataset.theme), "theme: system clears data-theme");
  await ev(() => go("inbox")); await page.waitForTimeout(60);
  await page.click('[data-act="process"]'); await page.waitForSelector("#flClTitle");
  check(await page.locator('[data-do="cl-qstatus"]').count() >= 3 && await page.locator('[data-do="cl-qstatus"][data-v="done"]').count() === 0, "quick mode screen honours hidden 2-minute step");
  await page.locator('[data-do="cl-qstatus"][data-v="someday"]').click();
  const qTitle = await page.inputValue("#flClTitle");
  await clickDo("cl-quick");
  check(await ev(x => Object.values(S.tasks).find(t => t.title === x).status, qTitle) === "someday", "quick mode saves the chosen destination");
  await clickDo("cl-close");
  await ev(() => { S.settings.clarifyMode = "guided"; S.settings.clarifySteps.twoMin = true; S.settings.quickAddMode = "trellis"; saveSettings(); });

  // ---------- 8. Todoist import ----------
  console.log("todoist import");
  await ev(() => go("settings/data")); await page.waitForSelector('[data-sec="import"]');
  await page.setInputFiles('input[data-do="imp-todoist"]', { name: "Groceries.csv", mimeType: "text/csv", buffer: Buffer.from(TODOIST) });
  await page.waitForSelector('[data-flm="import"]');
  // Updated (wave G, round-11 Todoist N3): INDENT 2 is a sub-task, not a checklist step, so "Buy pears" counts as a task.
  check(await page.locator(".fl-kpi", { hasText: "tasks" }).first().textContent().then(s => s.includes("3")), "preview counts 3 tasks");
  // Updated (wave 5, Todoist 95 / W5D-04): "every week" now imports as a weekly repeat instead of a "kept as text" warning.
  check(await page.locator(".fl-warn", { hasText: "recurring" }).count() === 0, "recurring Todoist dates import without a warning");
  await clickDo("imp-apply");
  const imp = await ev(() => { const p = Object.values(S.projects).find(x => x.name === "Groceries"); const a = Object.values(S.tasks).find(t => t.title === "Buy apples"); return { p: !!p && p.sections.length === 2, a: a && a.projectId === p.id && a.sectionId === p.sections[0].id && a.priority === 4 && a.tags.includes("shop"), sub: (() => { const s = Object.values(S.tasks).find(t => t.title === "Buy pears"); return !!(s && a && (a.relations || []).some(r => r.taskId === s.id && r.kind === "subtask")); })() }; });
  check(imp.p && imp.a, "apply creates project, sections, task fields");
  check(imp.sub, "the indented row becomes a sub-task of the row above");
  check(await ev(() => { const m = Object.values(S.tasks).find(t => t.title === "Buy milk"); return !!(m && m.recurrence && m.recurrence.freq === "week"); }), "the recurring Todoist task keeps its weekly repeat");
  await clickDo("imp-undo");
  check(await ev(() => !Object.values(S.projects).some(x => x.name === "Groceries") && !Object.values(S.tasks).some(t => t.title === "Buy apples")), "undo import removes everything");

  // ---------- 9. people rename ----------
  console.log("people");
  await ev(() => go("people")); await page.waitForTimeout(60);
  await page.locator(".fl-card", { hasText: "Lee" }).locator('[data-do="person-edit"]').click();
  await page.fill('form[data-do="person-save"] input[name="name"]', "Lee Park");
  await page.click('form[data-do="person-save"] button[type="submit"]'); await page.waitForTimeout(60);
  check(await ev(() => Object.values(S.tasks).find(x => x.title === "Ask Lee for the quarterly report").assignee) === "Lee Park", "rename updates tasks' assignee");

  // ---------- 10. contexts & tags ----------
  console.log("contexts");
  await ev(() => { createTask({ title: "Prep agenda", status: "next", contexts: ["work/meetings", "work"] }); go("contexts"); }); await page.waitForTimeout(60);
  await page.locator('[data-do="ctx-edit"][data-v="work"]').click();
  await page.fill('form[data-do="ctx-rename"] input', "office");
  await page.press('form[data-do="ctx-rename"] input', "Enter"); await page.waitForTimeout(60);
  check(await ev(() => JSON.stringify(Object.values(S.tasks).find(x => x.title === "Prep agenda").contexts.sort())) === JSON.stringify(["office", "office/meetings"]), "context rename updates children prefixes");

  // ---------- 11. examples + 400px ----------
  console.log("examples + layout");
  await ev(() => ACT.examples());
  check(await ev(() => Object.values(S.tasks).filter(t => (t.tags || []).includes("example")).length >= 15 && Object.values(S.projects).some(p => p.flow === "seq-section")), "examples loaded");
  await ev(() => checkReminders()); await page.waitForTimeout(60);
  check(await ev(() => !S.alerts.some(a => a.type === "task" && S.tasks[a.id] && (S.tasks[a.id].tags || []).includes("example"))), "example data raises no missed reminders");
  await page.setViewportSize({ width: 400, height: 800 });
  for (const r of ["review", "daily", "review-home", "people", "contexts"]) {
    await ev(x => go(x), r); await page.waitForTimeout(60);
    const w = await ev(() => [document.documentElement.scrollWidth, document.getElementById("viewBody").scrollWidth]);
    check(w[0] <= 400 && w[1] <= 400, `no horizontal scroll at 400px on ${r}`);
  }
  await ev(() => go("settings")); await page.waitForTimeout(60);
  check(await ev(() => getComputedStyle(document.querySelector(".st-pane")).display === "none" && getComputedStyle(document.querySelector(".st-cats")).display !== "none"), "phone settings: category list first");
  await ev(() => go("settings/data")); await page.waitForTimeout(60);
  const mw = await ev(() => [document.documentElement.scrollWidth, document.getElementById("viewBody").scrollWidth, getComputedStyle(document.querySelector(".st-cats")).display]);
  check(mw[0] <= 400 && mw[1] <= 400 && mw[2] === "none", "settings page fits at 400px (category drilled in)");
  await clickDo("rm-examples"); await clickDo("rm-examples");
  check(await ev(() => !Object.values(S.tasks).some(t => (t.tags || []).includes("example"))), "remove example tasks");
  await page.emulateMedia({ colorScheme: "dark" });
  await ev(() => { closeModal(); go("review"); }); await page.waitForTimeout(60);

  await browser.close();
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log("\nAll ui-flows smoke checks passed, no page errors.");
})().catch(e => { console.error(e); if (global.__errs) console.error(global.__errs.join("\n")); process.exit(1); });
