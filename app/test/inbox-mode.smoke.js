/* Inbox mode in the real page: the Inbox works as a status (GTD, default) or as a project (the setting in js/projects/inbox-sections.js,
   js/projects/inbox-project.js; CONTRACT.md "Inbox mode"). Test ids IBX-xx.
   IBX-01 status mode (default, unchanged): quick add, counts, filters, URL scheme, importer; nothing extra loads.
   IBX-02 switch to a project from Settings → General: confirmation with counts, tasks and Inbox sections move, sidebar,
          route, quick add, counts and badge, processing, filters, rename, delete refused, rules for status/project edits.
   IBX-03 undo of the switch (both ways) and the switch back to a status (processed tasks keep their status).
   IBX-04 project mode: capture paths respect it (capture sheet, Mind sweep, URL scheme, importer, paste list).
   IBX-05 convergence: tasks that arrive by sync (an older app, a server capture) land in the Inbox project; a switch back
          made elsewhere moves the Inbox project's tasks out; a retired Inbox project stays hidden.
   IBX-06 400 px wide in dark mode.
   Run: node app/test/inbox-mode.smoke.js   (ONLY=IBX-02 runs one) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.dark ? "dark" : "light", locale: "en-US" }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof OrgWs !== "undefined");
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const reload = async () => { await ev(() => { try { TrellisStorage.current && TrellisStorage.current.flush && TrellisStorage.current.flush(); } catch (e) {} }); await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof OrgWs !== "undefined"); await wait(400); };
  const toProject = async () => {
    await go("settings/general"); await p.selectOption('select[data-act-change="ibx-mode"]', "project"); await p.waitForSelector('[data-act="ibx-go"]');
    const txt = await p.locator(".modal").innerText(); await p.click('[data-act="ibx-go"]'); await wait(300); return txt;
  };
  try { await fn({ p, ev, wait, ok, go, reload, toProject }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const qa = async (p, text) => { await p.fill("#qa", text); await p.press("#qa", "Enter"); await p.waitForTimeout(150); if (await p.inputValue("#qa")) { await p.press("#qa", "Enter"); await p.waitForTimeout(150); } };
const byTitle = (ev, title) => ev(t => { const x = Object.values(S.tasks).find(k => k.title === t && !k.deletedAt); return x ? { status: x.status, projectId: x.projectId || null, sectionId: x.sectionId || null } : null; }, title);
const filterTitles = (ev, q) => ev(q => all().filter(compileFilter(q).test).map(t => t.title).sort().join("|"), q);

(async () => {
  await T("IBX-01", async ({ p, ev, ok, go }) => {
    ok(await ev(() => typeof TrellisInbox === "undefined" && !document.querySelector('script[src$="inbox-project.js"]')), "status mode: the project-mode module is not loaded at start-up");
    await qa(p, "Call the plumber");
    ok(JSON.stringify(await byTitle(ev, "Call the plumber")) === JSON.stringify({ status: "inbox", projectId: null, sectionId: null }), "quick add in the Inbox: status inbox, no project");
    // the list redraws in the next frame after quick add (WebKit in CI read it before that): wait for it, don't read at once
    ok(await p.waitForFunction(() => counts().inbox === 1 && /Call the plumber/.test(document.querySelector("#viewBody").innerText), null, { timeout: 5000 }).then(() => true, () => false), "Inbox count and list");
    ok(await ev(() => S.route) === "inbox" && await ev(() => !Object.values(S.projects).length), "route stays #inbox and no project was made");
    ok(await filterTitles(ev, "#inbox") === "Call the plumber" && await filterTitles(ev, "status:inbox") === "Call the plumber", "#inbox and status:inbox");
    ok(await ev(async () => { await lzJS("core/link-providers"); const token = (await LinkProviders.pair("Test", { mode: "silent" })).token; trellisUrlAction("add", { title: "From a link", list: "inbox", token }); await FixesUI.lastLink; const t = Object.values(S.tasks).find(x => x.title === "From a link"); return t.status === "inbox" && !t.projectId; }), "URL scheme add list=inbox");
    await ev(() => Lazy.load("importers")); // IOXUI.parseKind (Lazy group "importers")
    ok(await ev(() => { const plan = IOXUI.parseKind("taskpaper", [{ name: "a.taskpaper", text: "- Loose item\n" }]); IOXUI.applyPlan(plan, { src: "Test" }); const t = Object.values(S.tasks).find(x => x.title === "Loose item"); return t && t.status === "inbox" && !t.projectId; }), "importer: a loose item lands in the Inbox status");
    ok(await ev(() => { ACT.process(); const i = document.querySelector("#flClTitle"); const t = i ? i.value : ""; closeModal(); render(); return t === "Call the plumber"; }), "Process inbox starts with the oldest Inbox item");
    await go("settings/general");
    ok(await p.locator('select[data-act-change="ibx-mode"]').inputValue() === "status", "Settings → General: Inbox works as a status");
  });

  await T("IBX-02", async ({ p, ev, ok, go, wait, reload, toProject }) => {
    await ev(() => {
      S.settings.inboxSections = [{ id: "sec-err", name: "Errands" }]; saveSettings();
      createTask({ title: "Buy stamps", status: "inbox", sectionId: "sec-err" }); createTask({ title: "Idea", status: "inbox" });
      const k = createProject({ name: "Kitchen" }); createTask({ title: "Paint wall", status: "next", projectId: k.id });
    });
    const modal = await toProject();
    ok(/project/i.test(modal) && /: 2\b/.test(modal), "confirmation names the count (2): " + modal.replace(/\s+/g, " ").slice(0, 120));
    const st = await ev(() => { const p = S.projects.inbox; return p && { inbox: p.inbox, status: p.status, name: p.name, secs: (p.sections || []).map(s => s.id + ":" + s.title).join() }; });
    ok(st && st.inbox === true && st.status === "active" && st.name === "Inbox" && st.secs === "sec-err:Errands", "system project 'inbox' made with the Inbox section: " + JSON.stringify(st));
    ok(JSON.stringify(await byTitle(ev, "Buy stamps")) === JSON.stringify({ status: "inbox", projectId: "inbox", sectionId: "sec-err" }), "unprocessed task moved, keeps status inbox and its section");
    ok((await byTitle(ev, "Paint wall")).projectId !== "inbox", "tasks in other projects stay");
    ok(await ev(() => TrellisInbox.mode() === "project"), "mode is project");
    await go("inbox");
    ok(await ev(() => S.route === "project-inbox" && location.hash === "#project-inbox"), "#inbox opens the Inbox project");
    ok(await ev(() => { const b = document.querySelector('#side .nav[data-route="project-inbox"]'); return !!b && b.classList.contains("on") && /Inbox/.test(b.innerText) && /2/.test(b.innerText); }), "sidebar Inbox entry opens the project, active, count 2");
    ok(await ev(() => !document.querySelector('#side .pnav [data-route="project-inbox"]')), "not listed again among the projects");
    ok(/Process inbox/.test(await p.locator("#viewBody").innerText()), "the project header has Process inbox / Mind sweep");
    await qa(p, "Renew passport");
    ok(JSON.stringify(await byTitle(ev, "Renew passport")) === JSON.stringify({ status: "inbox", projectId: "inbox", sectionId: null }), "quick add in the Inbox project: unprocessed, in the project");
    ok(await ev(() => counts().inbox) === 3, "Inbox count = unprocessed in the project (3)");
    ok(await ev(() => { ACT.process(); const i = document.querySelector("#flClTitle"); const t = i ? i.value : ""; closeModal(); render(); return /Buy stamps|Idea|Renew passport/.test(t); }), "Process inbox works on the project's tasks");
    await qa(p, "Fix tap +Kitchen");
    const fx = await byTitle(ev, "Fix tap");
    ok(fx && fx.status === "next" && fx.projectId !== "inbox", "filed in another project from the Inbox: processed (next) " + JSON.stringify(fx));
    ok(await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Paint wall"); updateTask(t.id, { status: "inbox" }); return S.tasks[t.id].projectId === "inbox" && S.tasks[t.id].status === "inbox"; }), "set status Inbox on a project task: back in the Inbox project");
    ok(await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Idea"); updateTask(t.id, { projectId: null }); return S.tasks[t.id].projectId === "inbox"; }), "an unprocessed task can't drop out to 'no project'");
    ok(await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Idea"); updateTask(t.id, { status: "next" }); const ok1 = S.tasks[t.id].projectId === "inbox" && counts().inbox === 3; updateTask(t.id, { status: "inbox" }); return ok1; }), "processed in place: stays in the Inbox project, no longer counted");
    // sections, rename, filters
    ok(await ev(() => { const p = S.projects.inbox; p.name = "Eingang"; saveProject(p); render(); return true; }), "rename");
    await wait(200);
    ok(await ev(() => /Eingang/.test(document.querySelector('#side .nav[data-route="project-inbox"]').innerText)), "the sidebar shows the new name");
    ok((await filterTitles(ev, "#inbox")).split("|").includes("Renew passport"), "#inbox still finds the renamed Inbox project's tasks");
    ok((await filterTitles(ev, "status:inbox")).split("|").length === 4, "status:inbox = the unprocessed tasks");
    // can't delete or archive
    await ev(() => createTask({ title: "Kept processed", status: "next", projectId: "inbox" }));
    ok(await ev(() => { trashProject("inbox", false); trashProject("inbox", true); archiveProject("inbox", true); const p = S.projects.inbox; return !p.deletedAt && p.status === "active"; }), "the Inbox project can't be deleted or archived");
    await wait(100);
    ok(await ev(() => Object.values(S.tasks).filter(t => t.status === "inbox" && !t.deletedAt).length === 4 && Object.values(S.tasks).filter(t => t.status === "inbox" && !t.deletedAt).every(t => t.projectId === "inbox")), "its unprocessed tasks stay in it (none trashed)");
    ok(JSON.stringify(await byTitle(ev, "Kept processed")) === JSON.stringify({ status: "next", projectId: "inbox", sectionId: null }), "a processed task in it stays too");
    await reload();
    ok(await ev(() => typeof TrellisInbox === "object" && TrellisInbox.mode() === "project" && S.route === "project-inbox"), "after a reload: project mode, module loaded, Inbox route");
    await qa(p, "After reload");
    ok((await byTitle(ev, "After reload")).projectId === "inbox", "quick add after a reload");
  });

  await T("IBX-03", async ({ p, ev, ok, go, wait, toProject }) => {
    await ev(() => { createTask({ title: "One", status: "inbox" }); createTask({ title: "Two", status: "inbox" }); });
    await toProject();
    ok((await byTitle(ev, "One")).projectId === "inbox", "switched");
    await ev(() => { const u = [...document.querySelectorAll('#toasts .toast button')].pop(); if (u) u.click(); });
    await wait(300);
    const undone = await ev(() => ({ mode: TrellisInbox.mode(), one: S.tasks[Object.values(S.tasks).find(t => t.title === "One").id].projectId || null }));
    ok(undone.mode === "status" && undone.one === null, "Undo puts the tasks back and the Inbox is a status again " + JSON.stringify(undone));
    // the sidebar is redrawn on a later frame than the store change (WebKit in CI was still showing the project row after 300 ms)
    const side = await p.waitForFunction(() => !document.querySelector('#side .nav[data-route="project-inbox"]'), null, { timeout: 10000 }).then(() => true, () => false);
    ok(side && await ev(() => Object.values(S.projects).length === 1), "status mode again: the sidebar Inbox is the status list " + JSON.stringify(await ev(() => ({ nav: [...document.querySelectorAll("#side .nav[data-route]")].map(x => x.dataset.route).filter(r => /inbox/.test(r)), projects: Object.values(S.projects).map(x => [x.id, x.status, !!x.deletedAt]) }))));
    await go("projects"); await ev(() => { S.ui.pjl = { status: "archived", q: "", tag: "" }; renderBody(); });
    ok(!/Inbox/.test(await p.locator("#viewBody").innerText()), "the retired Inbox project is not listed among archived projects");
    // again, then back to a status from Settings
    await toProject();
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Two"); updateTask(t.id, { status: "next" }); }); // processed, left in the Inbox project
    await go("settings/general"); await p.selectOption('select[data-act-change="ibx-mode"]', "status"); await p.waitForSelector('[data-act="ibx-go"]');
    const txt = await p.locator(".modal").innerText();
    ok(/: 2\b/.test(txt) && /\(1\)/.test(txt), "confirmation counts 2 leaving, 1 unprocessed, 1 processed: " + txt.replace(/\s+/g, " ").slice(0, 160));
    await p.click('[data-act="ibx-go"]'); await wait(300);
    ok(JSON.stringify(await byTitle(ev, "One")) === JSON.stringify({ status: "inbox", projectId: null, sectionId: null }), "unprocessed: back in the Inbox status");
    ok(JSON.stringify(await byTitle(ev, "Two")) === JSON.stringify({ status: "next", projectId: null, sectionId: null }), "processed: keeps its status, no project");
    ok(await ev(() => S.projects.inbox.status === "archived" && TrellisInbox.mode() === "status"), "the project is archived (kept for a later switch)");
    await go("project-inbox"); ok(await ev(() => S.route) === "inbox", "the retired project's route opens the Inbox");
    await ev(() => { const u = [...document.querySelectorAll('#toasts .toast button')].pop(); if (u) u.click(); }); await wait(300);
    ok(await ev(() => TrellisInbox.mode() === "project" && S.tasks[Object.values(S.tasks).find(t => t.title === "One").id].projectId === "inbox"), "Undo of the switch back: project mode again");
  });

  await T("IBX-04", async ({ p, ev, ok, go, toProject }) => {
    await toProject(); await go("inbox");
    ok(/Inbox zero/.test(await p.locator("#viewBody").innerText()), "an empty Inbox project says Inbox zero");
    ok(await ev(async () => { await lzJS("core/link-providers"); const token = (await LinkProviders.pair("Test", { mode: "silent" })).token; trellisUrlAction("add", { title: "Via URL", list: "inbox", token }); await FixesUI.lastLink; trellisOpenLink("trellis://add?title=Second%20link%20task&token=" + token); await FixesUI.lastLink; const r = ["Via URL", "Second link task"].map(n => { const t = Object.values(S.tasks).find(x => x.title === n); return t ? t.status + "/" + t.projectId : "none"; }); return r.every(x => x === "inbox/inbox"); }), "URL scheme add (list=inbox and no list) lands in the Inbox project");
    await ev(() => Lazy.load("importers")); // IOXUI.parseKind (Lazy group "importers")
    ok(await ev(() => { const plan = IOXUI.parseKind("taskpaper", [{ name: "a.taskpaper", text: "- Loose item\nGarden:\n\t- Dig bed\n" }]); IOXUI.applyPlan(plan, { src: "Test" }); const t = Object.values(S.tasks).find(x => x.title === "Loose item"); const d = Object.values(S.tasks).find(x => x.title === "Dig bed"); return t && t.projectId === "inbox" && t.status === "inbox" && d && d.projectId !== "inbox"; }), "importer: a loose item lands in the Inbox project, project items in their project");
    ok(await ev(() => { quickAdd("Line A\nLine B", { status: "inbox" }); return ["Line A", "Line B"].every(n => Object.values(S.tasks).find(x => x.title === n).projectId === "inbox"); }), "paste list (batch add) lands in the Inbox project");
    ok(await ev(() => { createTask({ title: "Mind sweep item", status: "inbox" }); return Object.values(S.tasks).find(x => x.title === "Mind sweep item").projectId === "inbox"; }), "any capture with status inbox (Mind sweep, share target) lands in it");
    ok(await filterTitles(ev, "project:Inbox") !== "" && (await filterTitles(ev, "project:Inbox")).includes("Loose item"), "project:Inbox filter");
  });

  await T("IBX-05", async ({ p, ev, ok, wait, toProject }) => {
    await toProject();
    await ev(() => Store.applyRemote([{ coll: "tasks", rec: Object.assign(blankTask(), { id: "rem-1", title: "From an older app", status: "inbox", projectId: null }) }]));
    await wait(1200);
    ok(JSON.stringify(await byTitle(ev, "From an older app")) === JSON.stringify({ status: "inbox", projectId: "inbox", sectionId: null }), "a synced capture with no project is moved into the Inbox project");
    // the switch back made on another device: project archived remotely; its tasks move out here
    await ev(() => Store.applyRemote([{ coll: "projects", rec: Object.assign(JSON.parse(JSON.stringify(S.projects.inbox)), { status: "archived", archivedAt: Date.now() }) }]));
    await wait(1200);
    ok(await ev(() => TrellisInbox.mode() === "status" && !Object.values(S.tasks).some(t => t.projectId === "inbox" && !t.deletedAt)), "after a remote switch back: no task is left in the hidden project");
    ok(JSON.stringify(await byTitle(ev, "From an older app")) === JSON.stringify({ status: "inbox", projectId: null, sectionId: null }), "the capture is back in the Inbox status");
    ok(await ev(() => { counts(); return counts().inbox; }) === 1, "count follows");
  });

  await T("IBX-06", async ({ p, ev, ok, go, toProject }) => {
    await ev(() => { createTask({ title: "Phone item", status: "inbox" }); });
    await go("settings/general");
    ok(await ev(() => { const s = document.querySelector('select[data-act-change="ibx-mode"]'); return !!s && !!s.closest("label") && document.documentElement.scrollWidth <= 400; }), "400 px, dark: the setting is a labelled select and nothing scrolls sideways");
    await toProject(); await go("inbox");
    ok(await ev(() => S.route === "project-inbox" && document.documentElement.scrollWidth <= 400 && getComputedStyle(document.body).backgroundColor !== "rgb(255, 255, 255)"), "400 px, dark: the Inbox project fits");
    ok(await ev(() => { const b = document.querySelector('#tabbar .tab-b[data-route="inbox"]'); return !!b && b.classList.contains("on") && /1/.test(b.innerText); }), "phone tab bar: the Inbox tab is active on the Inbox project, with its count");
  }, { width: 400, dark: true });

  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
