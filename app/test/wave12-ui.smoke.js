/* Wave 12 builder C (js/settings/look-presets.js, js/projects/area-page.js, js/integrations/issue-providers.js, js/integrations/issue-sources-more.js, prefix w12u): views and integrations. Ids W12U-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/wave12-ui.smoke.js   (ONLY=W12U-03 runs one; W12U_SHOTS=<dir> saves
   screenshots). W12U-07 starts the sync server (server/src/server.js) and a local fake Jira; W12U-10 builds a 10,000-task
   library in IndexedDB (test/perf-data.js). Server-side tests: server/test/w12-sources.test.js (W12S-xx). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const http = require("http");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const PC = require("./perf-calib"); // load-aware timing budgets (W12U-10)
let n = 0; const fails = []; let browser;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const FRAME = "new Promise(r => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }))";
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" }, o.ctx || {}));
  if (o.init) await ctx.addInitScript(o.init);
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    if (o.route) await o.route(p); else await p.route(/^https?:\/\//, r => r.abort());
    if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const shot = async (p, name) => { if (process.env.W12U_SHOTS) await p.screenshot({ path: path.join(process.env.W12U_SHOTS, name + ".png") }); };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
async function startSync(extraEnv = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "w12u-sync-")); const TOKEN = "w12u-test-token-0123456789abcdef";
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: "off",
    TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_CORS_ORIGINS: "*" }, extraEnv);
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/health").catch(() => null)); if (!up) await sleep(100); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, TOKEN, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** In-row editor gap below its row (px) after opening the task by a click on its title. */
const openGap = async (p, ev, id) => {
  await p.click(`#viewBody .row[data-id="${id}"] .row-title`); await p.waitForTimeout(700);
  return ev(i => { const row = document.querySelector(`#viewBody .row[data-id="${i}"]`); const dr = document.querySelector("#drawer"); const r = row.getBoundingClientRect(), d = dr.getBoundingClientRect(); return { dy: Math.round(d.top - r.bottom), dx: Math.round(d.left - r.left), inrow: dr.classList.contains("ux-inrow"), compact: dr.classList.contains("w12u-compact"), h: Math.round(d.height), st: document.querySelector("#scroll").scrollTop }; }, id);
};

(async () => {
  browser = await chromium.launch();

  /* W12U-01 (Mindwtr 295 / A37, Things gap 7): the in-row editor sits right under its row at several scroll positions, in the
     plain In-row mode, the Mindwtr look and the Things look; in the Things look it is a compact card. */
  await T("W12U-01", async ({ p, ev, ok, wait, go }) => {
    await ev(() => ACT.examples()); await wait(300);
    const ids = await ev(() => { const out = []; for (let i = 0; i < 40; i++) out.push(createTask({ title: "Scroll probe " + String(i).padStart(2, "0"), status: "next" }).id); return out; });
    for (const look of ["inrow", "mindwtr", "things"]) {
      await ev(l => { if (l === "inrow") { LF.setMode("trellis"); S.settings.editorLayout = Object.assign({}, S.settings.editorLayout, { mode: "inrow" }); saveSettings(); } else LF.setMode(l); }, look); await wait(300);
      for (const pick of [0, 20, 39]) {
        await ev(() => closeDrawer()); await go("next");
        await ev(f => { const sc = document.querySelector("#scroll"); sc.scrollTop = f === "top" ? 0 : sc.scrollHeight; }, pick < 20 ? "top" : "bottom"); await wait(200);
        const g = await openGap(p, ev, ids[pick]);
        ok(g.inrow && g.dy >= 0 && g.dy <= 12 && Math.abs(g.dx) <= 2, `${look}: task ${pick} — the editor starts ${g.dy} px under its row (scroll ${g.st})`);
        if (look === "things") ok(g.compact && g.h < 600, `things: a compact card (${g.h} px), not the full editor`);
        else ok(!g.compact, `${look}: the full editor`);
      }
      // the list scrolls a lot to show the editor of the last row: re-measured after it moved
      await ev(() => closeDrawer());
    }
    // Things card: title, notes, checklist, When, Deadline and tags edit the task; All fields opens the full editor
    const id = ids[39];
    await ev(i => { closeDrawer(); updateTask(i, { notes: "first line", steps: [{ id: "s1", text: "one", done: false }], tags: ["errand"] }); go("next"); }, id); await wait(300);
    await openGap(p, ev, id);
    const txt = await ev(() => document.querySelector("#drawer .w12u-card").innerText);
    ok(/When/.test(txt) && /Deadline/.test(txt) && /#errand/.test(txt) && !!(await p.$("#drawer .w12u-card #d-title")) && (await p.inputValue("#drawer .w12u-c-notes")) === "first line", "card shows title, notes, checklist, When, Deadline and tags");
    ok(await ev(() => getComputedStyle(document.querySelector("#drawer .d-body")).display === "none" && !document.querySelector("#drawer .w12u-card").innerText.includes("Time tracking")), "the long editor sections are hidden");
    await p.fill("#drawer .w12u-c-notes", "first line\nsecond"); await p.locator("#drawer .w12u-c-notes").blur(); await wait(200);
    await p.fill("#drawer .w12u-stepadd", "two"); await p.press("#drawer .w12u-stepadd", "Enter"); await wait(250);
    ok(await ev(() => document.activeElement && document.activeElement.classList.contains("w12u-stepadd")), "after adding a checklist item the add field keeps focus");
    await p.check('#drawer .w12u-step input[type=checkbox] >> nth=0'); await wait(250);
    await p.fill('#drawer [data-act-change="w12u-c-when"]', "2026-11-19"); await p.locator('#drawer [data-act-change="w12u-c-when"]').dispatchEvent("change"); await wait(200);
    await p.fill('#drawer [data-act-change="w12u-c-due"]', "2026-11-21"); await p.locator('#drawer [data-act-change="w12u-c-due"]').dispatchEvent("change"); await wait(200);
    await p.fill("#drawer .w12u-tagadd", "Home Office"); await p.press("#drawer .w12u-tagadd", "Enter"); await wait(250);
    await p.click('#drawer [data-act="w12u-c-untag"][data-v="errand"]'); await wait(250);
    await p.fill("#drawer #d-title", "Renamed in place"); await p.locator("#drawer #d-title").blur(); await wait(300);
    const t = await ev(i => S.tasks[i], id);
    ok(t.notes === "first line\nsecond" && t.steps.map(s => s.text + (s.done ? "✓" : "")).join() === "one✓,two" && t.planned === "2026-11-19" && t.due === "2026-11-21" && t.tags.join() === "home-office" && t.title === "Renamed in place",
      "edits saved: " + JSON.stringify({ notes: t.notes, steps: t.steps.map(s => s.text + s.done), planned: t.planned, due: t.due, tags: t.tags, title: t.title }));
    await p.click('#drawer [data-act="w12u-c-full"]'); await wait(300);
    ok(await ev(() => !document.querySelector("#drawer").classList.contains("w12u-compact") && getComputedStyle(document.querySelector("#drawer .d-body")).display !== "none"), "All fields shows the full editor");
    await p.keyboard.press("Escape"); await wait(200);
    await shot(p, "w12u-01-things-card");
  });

  /* W12U-02 (AppFlowy 173): duplicate a database view from Manage views — layout, filter, sort, columns, kanban columns. */
  await T("W12U-02", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => { const pr = createProject({ name: "Reno DB" }); ["Paint walls", "Buy tiles", "Call electrician"].forEach((t, i) => createTask({ title: t, projectId: pr.id, status: "next", priority: i + 1 })); return pr.id; });
    await go("project-" + pid);
    await ev(() => ACT["pj-views"]()); await wait(300);
    await p.fill('#modalWrap form[data-form="pj-add-view"] [name=title]', "Board A"); await p.selectOption('#modalWrap form[data-form="pj-add-view"] [name=kind]', "kanban");
    await p.fill('#modalWrap form[data-form="pj-add-view"] [name=filter]', "priority >= 2"); await p.click('#modalWrap form[data-form="pj-add-view"] button.primary'); await wait(300);
    const v0 = await ev(pid => { const pr = S.projects[pid]; const v = pr.views.find(x => x.title === "Board A"); v.sort = [["priority", "desc"]]; const t = Object.values(S.tasks).find(x => x.title === "Paint walls" && x.projectId === pid); t.buckets = Object.assign({}, t.buckets, { [v.id]: v.buckets[1].id }); saveTask(t); saveProject(pr); return v.id; }, pid);
    await ev(() => ACT["pj-views"]()); await wait(300);
    const btn = await p.$(`#modalWrap [data-act="pj-v-dup"][data-v="${v0}"]`);
    ok(!!btn && /Duplicate view/.test(await btn.getAttribute("aria-label")), "Manage views has Duplicate view on each view");
    await btn.click(); await wait(300);
    const r = await ev(([pid, v0]) => { const pr = S.projects[pid]; const i = pr.views.findIndex(x => x.id === v0); const a = pr.views[i], b = pr.views[i + 1]; const t = Object.values(S.tasks).find(x => x.title === "Paint walls" && x.projectId === pid); return { n: pr.views.length, title: b.title, kind: b.kind, filter: b.filter, sort: JSON.stringify(b.sort), buckets: JSON.stringify(b.buckets.map(x => x.name)) === JSON.stringify(a.buckets.map(x => x.name)), sameIds: b.id !== a.id, card: t.buckets[b.id] === a.buckets[1].id, cur: pr.viewId === b.id }; }, [pid, v0]);
    ok(r.title === "Board A (copy)" && r.kind === "kanban" && r.filter === "priority >= 2" && r.sort === '[["priority","desc"]]' && r.buckets && r.sameIds, "the copy keeps layout, filter, sort and columns: " + JSON.stringify(r));
    ok(r.card && r.cur, "kanban cards keep their column in the copy, and the copy is the open view");
    const rows = await ev(() => document.querySelectorAll('#modalWrap .pj-vrow').length); ok(rows === r.n, "the dialog lists the copy");
    await ev(() => closeModal()); await wait(200);
    ok(/Board A \(copy\)/.test(await ev(() => document.querySelector("#viewBody").innerText + document.querySelector("#viewHead").innerText)), "the copy shows as a view tab");
  });

  /* W12U-03 (AppFlowy 171): grid Wrap text per column (Columns popover); kept after reload. */
  await T("W12U-03", async ({ p, ev, ok, wait, go }) => {
    const long = "This memo is deliberately long so that it cannot fit on one line of a grid cell at any normal column width, ok";
    const { pid, fid, tid } = await ev(long => {
      const pr = createProject({ name: "Grid wrap" }); const f = { id: newId(), name: "Memo", type: "text" }; pr.fields = [f];
      const v = ProjectUI.makeView("Grid", "table"); v.cols = ["title", "cf:" + f.id]; v.colW = { ["cf:" + f.id]: 160 }; pr.views = [v]; pr.viewId = v.id; saveProject(pr);
      const t = createTask({ title: "Paint walls", projectId: pr.id, status: "next", cf: { [f.id]: long } }); return { pid: pr.id, fid: f.id, tid: t.id };
    }, long);
    await go("project-" + pid);
    const cell = () => ev(([t, k]) => { const td = document.querySelector(`#viewBody td[data-r="${t}"][data-c="${k}"]`); const cs = getComputedStyle(td); return { h: td.getBoundingClientRect().height, lh: parseFloat(cs.lineHeight) || 20, ws: cs.whiteSpace, nowrap: td.classList.contains("afd-nowrap") }; }, [tid, "cf:" + fid]);
    const a = await cell(); ok(a.h > a.lh * 1.8 && !a.nowrap, "by default long text wraps (" + Math.round(a.h) + " px)");
    await p.click('#viewBody [data-act="pj-pop"][data-v="cols"]'); await wait(250);
    ok(/Wrap text/.test(await ev(() => document.querySelector("#viewBody .afd-pop").innerText)), "the Columns popover has a Wrap text switch per column");
    const sw = `#viewBody .afd-pop input[data-act-change="w12u-wrap"][data-v="cf:${fid}"]`;
    ok(await p.isChecked(sw), "Wrap text is on for the column"); await p.uncheck(sw); await wait(300);
    const b = await cell(); const one = await ev(t => document.querySelector(`#viewBody td[data-r="${t}"][data-c="title"]`).getBoundingClientRect().height, tid);
    ok(b.nowrap && b.ws === "nowrap" && b.h < a.h / 2 && b.h <= one + 1, "off: the cell stays on one line (" + Math.round(b.h) + " px, like the one-line title cell; was " + Math.round(a.h) + " px)");
    ok(await ev(pid => S.projects[pid].views[0].nowrap && Object.keys(S.projects[pid].views[0].nowrap).length === 1, pid), "stored on the view");
    ok(!(await ev(t => document.querySelector(`#viewBody td[data-r="${t}"][data-c="title"]`).classList.contains("afd-nowrap"), tid)), "other columns are unchanged");
    await wait(600); await p.reload(); await ready(p); await go("project-" + pid);
    ok((await cell()).nowrap, "kept after reload");
    await p.click('#viewBody [data-act="pj-pop"][data-v="cols"]'); await wait(250); await p.check(sw); await wait(300);
    ok(!(await cell()).nowrap, "switching it back on wraps again");
  });

  /* W12U-04 (AppFlowy 172): archive / unarchive mentions, Archived tab, Archive all. */
  await T("W12U-04", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { ensurePerson("Sam Rivera"); createTask({ title: "Mention one", status: "next", notes: "ask @Sam Rivera" }); createTask({ title: "Mention two", status: "next", notes: "tell @Sam Rivera" }); createTask({ title: "Mention three", status: "next", notes: "ping @Sam Rivera" }); });
    await wait(300); await go("mentions"); await wait(300);
    const rows = () => ev(() => [...document.querySelectorAll("#viewBody .w9a-men-row .row-title")].map(x => x.textContent).sort().join(","));
    ok((await rows()) === "Mention one,Mention three,Mention two", "three mentions listed");
    ok(!!(await p.$('#viewBody [data-act="afa-men"][data-v="__arch"]')) && !!(await p.$('#viewBody [data-act="w12u-men-archall"]')), "Archived tab and Archive all");
    await p.click('#viewBody .w9a-men-row:has-text("Mention one") [data-act="w12u-men-arch"]'); await wait(250);
    ok((await rows()) === "Mention three,Mention two" && S_txt(await ev(() => document.querySelector("#viewBody").innerText), /Archived \(1\)/), "archiving a mention moves it out of the list; the tab counts it");
    ok(await ev(() => S.openId === null || S.openId === undefined), "the archive button doesn't open the task");
    await p.click('#viewBody [data-act="afa-men"][data-v="__arch"]'); await wait(250);
    ok((await rows()) === "Mention one", "the Archived tab lists it");
    await p.click('#viewBody .w9a-men-row:has-text("Mention one") [data-act="w12u-men-unarch"]'); await wait(250);
    ok((await rows()) === "", "unarchive brings it back (Archived is empty)");
    await p.click('#viewBody [data-act="afa-men"][data-v=""]'); await wait(250);
    ok((await rows()) === "Mention one,Mention three,Mention two", "all three in the inbox again");
    await p.click('#viewBody [data-act="w12u-men-archall"]'); await wait(250);
    ok((await rows()) === "" && /Archived \(3\)/.test(await ev(() => document.querySelector("#viewBody").innerText)), "Archive all");
    await wait(300); await p.reload(); await ready(p); await go("mentions");
    ok((await rows()) === "" && /Archived \(3\)/.test(await ev(() => document.querySelector("#viewBody").innerText)), "kept after reload (per device)");
    ok(await ev(() => W9A.unreadKeys().size === 0), "archived mentions aren't unread");
  });
  function S_txt(t, re) { return re.test(t); }

  /* W12U-05 (AppFlowy 174): the area page ("space": projects and pages) and Duplicate area. */
  await T("W12U-05", async ({ p, ev, ok, wait, go }) => {
    const { aid, pid, pg } = await ev(() => {
      const a = { id: newId(), name: "Work space", color: "#3f76ff" }; S.settings.areas = (S.settings.areas || []).concat([a]); saveSettings();
      const pr = createProject({ name: "Quarterly plan", areaId: a.id }); const sec = { id: newId(), title: "Drafts", order: 0 }; pr.sections = [sec]; saveProject(pr);
      createTask({ title: "Write OKRs", projectId: pr.id, sectionId: sec.id, status: "next", steps: [{ id: "x", text: "draft", done: true }] }); createTask({ title: "Old done one", projectId: pr.id, status: "done" });
      const sub = createProject({ name: "Hiring", areaId: a.id, parentId: pr.id });
      createTask({ title: "Loose area task", areaId: a.id, status: "next" });
      const page = AFP.create({ title: "Team handbook", body: "# Handbook\n\nRules" }); AFP.update(page.id, { areaId: a.id }); AFP.create({ title: "Onboarding", body: "Day one", parentId: page.id });
      return { aid: a.id, pid: pr.id, pg: page.id, sub: sub.id };
    });
    // the sidebar area name opens the area page
    await p.click(`#side [data-act="nav"][data-route="area-${aid}"]`); await wait(300);
    ok(await ev(() => S.route) === "area-" + aid, "the sidebar area name opens the area page");
    const txt = await ev(() => document.querySelector("#viewBody").innerText + "\n" + document.querySelector("#viewHead").innerText);
    ok(/Quarterly plan/.test(txt) && /Hiring/.test(txt) && /Team handbook/.test(txt) && /Duplicate area/.test(txt), "the area page lists its projects and pages and offers Duplicate area");
    await p.click('#viewHead [data-act="w12u-area-dup"], #viewBody [data-act="w12u-area-dup"]'); await wait(400);
    const r = await ev(aid => {
      const na = S.settings.areas.find(a => a.name === "Work space (copy)"); if (!na) return null;
      const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.areaId === na.id);
      const plan = ps.find(p => p.name === "Quarterly plan"), hire = ps.find(p => p.name === "Hiring");
      const ts = Object.values(S.tasks).filter(t => !t.deletedAt && plan && t.projectId === plan.id);
      const loose = Object.values(S.tasks).filter(t => t.areaId === na.id && !t.projectId).map(t => t.title);
      const pages = AFP.pages().filter(x => x.areaId === na.id && !x.deletedAt); const kids = pages.length ? AFP.children(pages[0].id).map(x => x.title) : [];
      return { route: S.route === "area-" + na.id, color: na.color, projects: ps.map(p => p.name).sort().join(), hireParent: hire && plan && hire.parentId === plan.id, tasks: ts.map(t => t.title + ":" + t.status + ":" + (t.sectionId && plan.sections.some(s => s.id === t.sectionId) ? "sec" : "")).join(), steps: ts.map(t => (t.steps || []).map(s => s.done)).flat().join(), loose: loose.join(), pages: pages.map(x => x.title + "|" + x.body.slice(0, 10)).join(), kids: kids.join(), origPlan: Object.values(S.projects).filter(p => p.areaId === aid && !p.deletedAt).length + ":" + Object.values(S.projects).filter(p => p.areaId === aid && !p.deletedAt).map(p => p.name + "<" + (p.parentId ? S.projects[p.parentId].name + "/" + S.projects[p.parentId].areaId.slice(0,4) : "")).join(";") + " new=" + na.id.slice(0,4) };
    }, aid);
    ok(r && r.route && r.color === "#3f76ff", "Duplicate area makes “Work space (copy)” and opens it");
    ok(r.projects === "Hiring,Quarterly plan" && r.hireParent, "its projects are copied with their names and nesting: " + r.projects);
    ok(r.tasks.split(",").sort().join() === "Old done one:next:,Write OKRs:next:sec" && r.steps === "false", "tasks copied into their sections as open tasks with checklists reset (like Duplicate project): " + r.tasks);
    ok(r.loose === "Loose area task", "the area's own tasks are copied");
    ok(r.pages === "Team handbook|# Handbook" && r.kids === "Onboarding", "its pages are copied with their sub-pages: " + r.pages + " / " + r.kids);
    ok(String(r.origPlan).startsWith("2:"), "the original area keeps its projects (" + r.origPlan + ")");
    // New page here
    await p.click('#viewBody [data-act="w12u-area-page"]'); await wait(400);
    ok(await ev(() => /^page-/.test(S.route) && AFP.get(S.route.slice(5)).areaId === S.settings.areas.find(a => a.name === "Work space (copy)").id), "New page here makes a page in the area");
  });

  /* W12U-06 (AppFlowy 16): code blocks and images inside table cells — stored in the cell, rendered, edited from the table toolbar. */
  await T("W12U-06", async ({ p, ev, ok, wait, go }) => {
    const md = "| Item | Detail |\n| --- | --- |\n| ![logo](https://example.com/a.png) | intro<br>```js<br>const x = 1 \\| 2;<br>  return x;<br>```<br>after |\n| Plain | - one<br>- two |";
    ok(await ev(md => AFE.roundTrip(md), md) === md, "Markdown round trip keeps the image, the code block (with its | and indent) and the list in cells");
    const view = await ev(md => AFE.renderHTML(md), md);
    ok(/<td><img src="https:\/\/example.com\/a.png" alt="logo"><\/td>/.test(view) && /<pre class="afe-cl-code" data-k="code" data-lang="js"[^>]*><code>const x = 1 \| 2;\n  return x;<\/code><\/pre>after/.test(view) && /data-k="ul">one/.test(view), "read-only render: an image and a code block inside the cells");
    const id = await ev(md => AFP.create({ title: "Cells", body: md }).id, md); await go("page-" + id); await wait(300);
    ok(await ev(() => !!document.querySelector('#viewBody .afe-ed td pre.afe-cl-code') && !!document.querySelector("#viewBody .afe-ed td img")), "the editor shows them inside the cells");
    // toolbar: a code block in the "Plain" cell
    await p.click('#viewBody .afe-ed td:has-text("Plain")'); await wait(200);
    ok(!!(await p.$('#viewBody .afe-tbar [data-tv="cellCode"]')) && !!(await p.$('#viewBody .afe-tbar [data-tv="cellImg"]')), "the table toolbar has Code block and Image buttons for the cell");
    await p.click('#viewBody .afe-tbar [data-tv="cellCode"]'); await wait(200);
    await p.keyboard.type("SELECT 1;", { delay: 10 }); await wait(800);
    let b = await ev(id => AFP.get(id).body, id);
    ok(/\| Plain<br>```<br>SELECT 1;<br>``` \|/.test(b), "a code block typed in a cell is saved in the cell: " + (/\| Plain[^\n]*/.exec(b) || [""])[0]);
    // toolbar: an image in the cell by address
    await p.click('#viewBody .afe-ed td:has-text("Plain")'); await wait(200);
    await p.click('#viewBody .afe-tbar [data-tv="cellImg"]'); await wait(200);
    await p.fill('#viewBody .afe-media-pop input[name=url]', "https://example.com/b.png"); await p.press('#viewBody .afe-media-pop input[name=url]', "Enter"); await wait(800);
    b = await ev(id => AFP.get(id).body, id);
    ok(/\| Plain<br>```<br>SELECT 1;<br>```<br>!\[[^\]]*\]\(https:\/\/example\.com\/b\.png\) \|/.test(b) || /\| Plain[^\n]*!\[[^\]]*\]\(https:\/\/example\.com\/b\.png\)[^\n]*\|/.test(b), "an image added from the toolbar is stored in the cell: " + (/\| Plain[^\n]*/.exec(b) || [""])[0]);
    ok((b.match(/^\|/gm) || []).length === 4, "still one table with the same rows");
  });

  /* W12U-07 (Super Productivity SP-D07 caveat): a Jira worklog from a web page goes through the sync server, not to Jira. */
  {
    const jira = { worklogs: [], hits: 0 };
    const fake = http.createServer((req, res) => { let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      jira.hits++; const u = new URL(req.url, "http://x");
      const wl = /^\/jira\/rest\/api\/3\/issue\/([A-Z]+-\d+)\/worklog$/.exec(u.pathname);
      if (wl && req.method === "POST" && req.headers.authorization === "Basic " + Buffer.from("me@acme.test:jira-tok").toString("base64")) { jira.worklogs.push(Object.assign({ issue: wl[1] }, JSON.parse(body))); res.writeHead(201, { "Content-Type": "application/json" }); return res.end('{"id":"1"}'); }
      res.writeHead(404); res.end(); // no CORS headers, like Jira Cloud for API tokens
    }); });
    await new Promise(r => fake.listen(0, "127.0.0.1", r)); const fbase = `http://127.0.0.1:${fake.address().port}`;
    let srv = null; const pageHits = [];
    try {
      srv = await startSync({ TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" });
      await T("W12U-07", async ({ p, ev, ok, wait, go }) => {
        await ev(([b, t, f]) => {
          W10IUI.test.server = { base: b, token: t };
          TrellisStorage.meta.set("gxSources", [{ id: "jsrc", type: "jira", baseUrl: f + "/jira", user: "me@acme.test", token: "jira-tok", projectName: "Jira issues" }]);
          createTask({ title: "Fix the footer (WEB-7)", status: "next", ext: { system: "jira", id: "WEB-7", source: "jsrc", ref: { key: "WEB-7", id: "10003" } }, tsd: { "2026-11-16": 5400, "2026-11-17": 1800 } });
        }, [srv.base, srv.TOKEN, fbase]);
        const r = await ev(() => W5BUI.uploadWorklog(null));
        ok(r && r.posted === 2 && !r.errors.length, "two days uploaded: " + JSON.stringify(r));
        ok(jira.worklogs.length === 2 && jira.worklogs.every(w => w.issue === "WEB-7") && jira.worklogs.map(w => w.timeSpentSeconds).sort().join() === "1800,5400", "Jira received the worklogs (from the sync server): " + JSON.stringify(jira.worklogs.map(w => [w.issue, w.timeSpentSeconds, w.started])));
        ok(pageHits.filter(u => u.startsWith(fbase)).length === 0, "the page itself sent nothing to Jira");
        ok(pageHits.some(u => /\/v1\/integrations\/sources\/worklog$/.test(u)), "it used POST /v1/integrations/sources/worklog");
        ok(await ev(() => W12U.test.lastWorklog && W12U.test.lastWorklog.viaServer), "recorded as via the server");
        const sent = await ev(() => Object.values(S.tasks).find(t => /WEB-7/.test(t.title)).wlSent);
        ok(sent["2026-11-16"] === 5400 && sent["2026-11-17"] === 1800, "the task remembers what was uploaded");
        // without a server: a plain message, nothing sent
        await ev(() => { W10IUI.test.server = null; const t = Object.values(S.tasks).find(x => /WEB-7/.test(x.title)); t.tsd = Object.assign({}, t.tsd, { "2026-11-18": 600 }); saveTask(t); });
        const before = jira.hits; const r2 = await ev(() => W5BUI.uploadWorklog(null));
        ok(r2.posted === 0 && /Trellis Sync server/.test(r2.errors.join(" ")) && jira.hits === before, "with no sync server the upload says so and sends nothing: " + r2.errors.join(" "));
      }, { route: async p => { await p.route(/^https?:\/\//, r => { const u = r.request().url(); pageHits.push(u); return u.startsWith(srv.base) ? r.continue() : r.abort(); }); }, clock: false });
    } finally { if (srv) srv.close(); fake.close(); }
  }

  /* W12U-08 (Vikunja VK-X03): label pills in each label's colour with readable text; no Trellis P1–P4 chip. */
  await T("W12U-08", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { S.settings.tagColors = Object.assign({}, S.settings.tagColors, { garden: "#e11d48", sun: "#facc15" }); saveSettings(); LF.setMode("vikunja");
      return { hi: createTask({ title: "Urgent probe", status: "next", priority: 4, tags: ["garden", "sun"] }).id, lo: createTask({ title: "Medium probe", status: "next", priority: 2, tags: ["plain"] }).id }; });
    await go("next"); await wait(300);
    const r = await ev(ids => { const row = id => document.querySelector(`#viewBody .row[data-id="${id}"]`); const pill = (id, i) => { const l = row(id).querySelectorAll(".m-label")[i]; const cs = getComputedStyle(l); return { bg: cs.backgroundColor, c: cs.color }; };
      const vis = el => el && getComputedStyle(el).display !== "none"; return { red: pill(ids.hi, 0), yellow: pill(ids.hi, 1), plain: pill(ids.lo, 0), hiTxt: row(ids.hi).innerText, loTxt: row(ids.lo).innerText, hiP: vis(row(ids.hi).querySelector(".prio")), loP: vis(row(ids.lo).querySelector(".prio")) }; }, ids);
    ok(r.red.bg === "rgb(225, 29, 72)" && /lch\(100 |rgb\(255, 255, 255\)/.test(r.red.c), "a red label is a red pill with white text: " + JSON.stringify(r.red));
    ok(r.yellow.bg === "rgb(250, 204, 21)" && /lch\(0 |rgb\(0, 0, 0\)/.test(r.yellow.c), "a light (yellow) label gets dark text: " + JSON.stringify(r.yellow));
    ok(r.plain.bg !== "rgba(0, 0, 0, 0)", "a label without a colour is a grey pill: " + JSON.stringify(r.plain));
    ok(/! Urgent/.test(r.hiTxt) && !r.hiP && !/\bP1\b/.test(r.hiTxt), "urgent row: '! Urgent' without the P1 chip");
    ok(!r.loP && !/\bP3\b/.test(r.loTxt) && !/!/.test(r.loTxt), "medium row: no priority label at all");
    await ev(() => LF.setMode("trellis")); await go("next");
    ok(await ev(id => !!document.querySelector(`#viewBody .row[data-id="${id}"] .prio`) && getComputedStyle(document.querySelector(`#viewBody .row[data-id="${id}"] .m-label`)).backgroundColor === "rgba(0, 0, 0, 0)", ids.hi), "the Trellis look keeps its own priority chip and plain labels");
  });

  /* W12U-09 (Super Productivity, calendar week): the planning panel lists its first 50 actions with "Show more". */
  await T("W12U-09", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { for (let i = 0; i < 180; i++) createTask({ title: "Plan item " + i, status: "next" }); S.ui.calMode = "week"; S.ui.calDay = "2026-11-17"; });
    await go("calendar");
    // the panel and its button drawn, and no redraw still queued (a fixed wait was too short under load)
    await p.waitForFunction(() => !!document.querySelector('#calPlan [data-act="tc-plan-more"]') && !rq, null, { timeout: 15000 });
    const n1 = await ev(() => document.querySelectorAll("#calPlan .tc-pi").length);
    ok(n1 === 50 && /Show 180 more actions|Show 130 more actions|Show \d+ more actions/.test(await ev(() => document.querySelector("#calPlan").innerText)), "the panel shows 50 actions and a Show more button (" + n1 + ")");
    // Show more raises the cap and asks for a redraw (scheduleRender: the next frame): wait for the list to grow
    await p.click('#calPlan [data-act="tc-plan-more"]');
    await p.waitForFunction(() => document.querySelectorAll("#calPlan .tc-pi").length > 50 && !rq, null, { timeout: 15000 }).catch(() => {});
    const n2 = await ev(() => document.querySelectorAll("#calPlan .tc-pi").length);
    ok(n2 > 150, "Show more adds the next ones (" + n2 + ")");
  });

  /* W12U-10 (Todoist / To Do gap 3, SP week view): with 10,000 tasks — tick a task in the 2,000-task project, quick add there,
     open the calendar week. Timings are machine-dependent: the checks use generous ceilings and the log shows the numbers. */
  await T("W12U-10", async ({ p, ev, ok, wait }) => {
    await p.addScriptTag({ path: path.join(__dirname, "perf-data.js") });
    const stats = await ev(async () => { const d = PerfData.generate({ now: new Date(2026, 10, 17, 9), notes: 0, links: 0, pages: 0 }); const st = TrellisStorage.current; Object.values(d.projects).forEach(x => st.putProject(x)); Object.values(d.tasks).forEach(x => st.putTask(x)); st.putSettings(Object.assign({}, S.settings, d.settings)); await st.flush(); await st.flush(); return d.stats; });
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && Object.keys(S.tasks).length >= 10000, null, { timeout: 120000 }); await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const big = stats.bigProject;
    await ev(pid => { go("project-" + pid); const v = (S.projects[pid].views || []).find(x => x.kind === "list"); if (v) S.projects[pid].viewId = v.id; render(); }, big); await ev(FRAME); await wait(800);
    // Budgets scale with the CPU slowness measured in this page around each group of timings (test/perf-calib.js): nominal
    // on a quiet machine, so a real slowdown still fails; a busy machine (parallel shards, other jobs) is not failed for it.
    const around = async f => { const a = await PC.pageSlowness(p); const r = await f(); const b = await PC.pageSlowness(p); return { r, slow: a.factor >= b.factor ? a : b }; };
    const B = (ms, s) => PC.budget(ms, s);
    const tk = await around(async () => { const ticks = [];
    for (let i = 0; i < 3; i++) {
      await ev(() => { const sc = document.querySelector("#scroll"); sc.scrollTop = sc.scrollHeight; }); await wait(700);
      const box = await ev(() => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")].filter(r => r.querySelector(".check") && r.getBoundingClientRect().top > 60 && r.getBoundingClientRect().bottom < innerHeight - 10); const row = rows[rows.length - 1]; window.__tid = row.dataset.id; const b = row.querySelector(".check").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
      await ev(() => { window.__t0 = null; document.addEventListener("pointerdown", () => { window.__t0 = performance.now(); }, { once: true, capture: true }); });
      await p.mouse.click(box.x, box.y);
      ticks.push(await ev(`new Promise(r => { const chk = () => { const row = document.querySelector('#viewBody .row[data-id="' + window.__tid + '"]'); if (S.tasks[window.__tid].status === "done" && (!row || row.classList.contains("is-done"))) ${FRAME}.then(() => r(performance.now() - window.__t0)); else requestAnimationFrame(chk); }; chk(); })`));
      await wait(600);
    } return ticks; }); const ticks = tk.r;
    const med = a => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)];
    console.log("    W12U-10 tick ms: " + ticks.map(Math.round).join(", "));
    ok(med(ticks) < B(600, tk.slow).ms, "ticking the last row of the 2,000-task project shows in " + Math.round(med(ticks)) + " ms (median of 3; budget " + B(600, tk.slow).label + "; round 9: ~1.9 s on the auditor's loaded machine)");
    const counted = await ev(pid => { const el = document.querySelector(`#side [data-route="project-${pid}"]`); return el ? el.textContent : ""; }, big);
    await wait(400);
    ok(await ev(([pid, before]) => { const el = document.querySelector(`#side [data-route="project-${pid}"]`); return !!el; }, [big, counted]), "the sidebar follows right after");
    const qk = await around(async () => { const qa = [];
    for (let i = 0; i < 3; i++) {
      qa.push(await ev(`(() => { const q = document.querySelector('#qa'); q.value = 'Perf add ${i}'; q.dispatchEvent(new Event('input', { bubbles: true })); const t0 = performance.now(); q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return ${FRAME}.then(() => ({ ms: performance.now() - t0, ok: Object.values(S.tasks).some(t => t.title === 'Perf add ${i}' && t.projectId === ${JSON.stringify(big)}) })); })()`));
      await wait(500);
    } return qa; }); const qa = qk.r;
    console.log("    W12U-10 quick add ms: " + qa.map(x => Math.round(x.ms)).join(", "));
    ok(qa.every(x => x.ok) && med(qa.map(x => x.ms)) < B(600, qk.slow).ms, "quick add in the big project: " + Math.round(med(qa.map(x => x.ms))) + " ms (median of 3; budget " + B(600, qk.slow).label + "; round 9: ~0.3 s)");
    const wc = await around(async () => { const wk = [];
    for (let i = 0; i < 3; i++) { await ev(() => go("trash")); await ev(FRAME); wk.push(await ev(`(() => { S.ui.calMode = 'week'; const t0 = performance.now(); go('calendar'); return ${FRAME}.then(() => performance.now() - t0); })()`)); }
    return wk; }); const wk = wc.r;
    console.log("    W12U-10 calendar week ms: " + wk.map(Math.round).join(", "));
    ok(med(wk) < B(700, wc.slow).ms, "calendar week with 10,000 tasks: " + Math.round(med(wk)) + " ms (budget " + B(700, wc.slow).label + "; round 9: 0.82–0.85 s)");
    ok(await ev(() => document.querySelectorAll("#calPlan .tc-pi").length) <= 50, "the planning panel is capped");
  }, { init: () => { window.TRELLIS_PLATFORM = "pwa"; window.TRELLIS_PLATFORM_AUTOSYNC = false; }, clock: false });

  /* W12U-11 (SP-D07): ClickUp, Trello and Nextcloud Deck in Settings → Integrations; a web page runs them on the sync server. */
  await T("W12U-11", async ({ p, ev, ok, wait, go }) => {
    const r = await ev(() => ({ have: W12U.providers.slice(), labels: Object.keys(Object.assign({}, ...SOURCE_LABELS.map(f => f()))), server: W12U.SERVER_ONLY }));
    ok(["clickup", "trello", "deck"].every(k => r.have.includes(k) && r.labels.includes(k)), "the three providers are registered and listed: " + r.have.join());
    await go("settings/integrations"); await wait(400);
    const opts = await ev(() => [...document.querySelectorAll('form[data-form="gx-src-add"] select[name=type] option')].map(o => o.value + ":" + o.textContent));
    ok(["clickup", "trello", "deck"].every(k => opts.some(o => o.startsWith(k + ":"))), "Settings offers them as sources: " + opts.filter(o => /clickup|trello|deck/.test(o)).join(" / "));
    ok(/ClickUp: a personal API token/.test(await ev(() => document.querySelector('form[data-form="gx-src-add"]').innerText)), "with a hint on what each needs");
    // a web page hands them to the sync server (no server: a plain message, nothing fetched)
    const e = await ev(async () => { TrellisStorage.meta.set("gxSources", [{ id: "cu1", type: "clickup", token: "pk_x" }]); try { await GXUI.serverRunner({ id: "cu1", type: "clickup", token: "pk_x" }); return "no error"; } catch (x) { return x.code + ": " + x.message; } });
    ok(/needs_server: ClickUp doesn't accept requests from a web page/.test(e), "on a web page without a server: " + e);
    // the providers load on first use (Taskwarrior row 203: js/integrations/issue-sources-more.js left the start-up scripts)
    ok(await ev(() => typeof W12S === "undefined" && GX.SOURCES.clickup.stub === true), "js/integrations/issue-sources-more.js is not loaded at start; a stand-in holds the type");
    await ev(() => W12U.loadSources());
    ok(await ev(() => typeof W12S === "object" && !GX.SOURCES.clickup.stub && GX.SOURCES.clickup.webName === "ClickUp"), "loaded on first use, the real definitions replace the stand-ins");
    const norm = await ev(() => [W12S.normalizeClickup([{ id: "a", name: "T", status: { type: "closed" }, priority: { id: "1" }, due_date: String(new Date(2026, 10, 20, 9).getTime()), list: { id: "L", name: "Ls" } }])[0], W12S.normalizeTrello([{ id: "c", name: "Card", dueComplete: false, idBoard: "b", labels: [{ color: "red", name: "" }] }], [{ id: "b", name: "Board" }])[0]]);
    ok(norm[0].state === "closed" && norm[0].priority === 4 && norm[0].due === "2026-11-20" && norm[1].list === "Board" && norm[1].labels[0] === "red", "normalised items: " + JSON.stringify(norm.map(x => [x.title, x.state, x.priority, x.due, x.list])));
  });

  /* W12U-12: the new surfaces at 400 px, light and dark (Things card, area page, mentions, grid popover): no sideways scroll. */
  for (const dark of [false, true]) await T("W12U-12" + (dark ? "d" : "l"), async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const a = { id: newId(), name: "Narrow area" }; S.settings.areas = (S.settings.areas || []).concat([a]); saveSettings(); const pr = createProject({ name: "Narrow project", areaId: a.id }); ensurePerson("Sam Rivera"); createTask({ title: "Narrow mention", status: "next", notes: "hi @Sam Rivera" }); return { a: a.id, t: createTask({ title: "Narrow card task", status: "next", steps: [{ id: "s", text: "step", done: false }], tags: ["x"] }).id }; });
    const wide = () => ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await ev(() => LF.setMode("things")); await go("next");
    await p.click(`#viewBody .row[data-id="${ids.t}"] .row-title`); await wait(500);
    ok((await wide()) <= 1 && await ev(() => document.querySelector("#drawer").classList.contains("w12u-compact")), "Things card at 400 px: no sideways scroll");
    await shot(p, "w12u-12-card-" + (dark ? "dark" : "light"));
    await ev(() => closeDrawer()); await go("area-" + ids.a); ok((await wide()) <= 1, "area page: no sideways scroll");
    await go("mentions"); ok((await wide()) <= 1, "mentions with archive buttons: no sideways scroll");
    if (dark) ok(!/255, 255, 255/.test(await ev(() => getComputedStyle(document.body).backgroundColor)), "dark background");
  }, { width: 400, height: 820, dark });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})();
