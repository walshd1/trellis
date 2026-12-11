/* Wave-9 UI fixes (js/core/render-fixes.js, js/views/palette-pages.js, js/projects/database-calendar.js, js/notes/editor-tables.js, js/projects/project-cover.js, js/tasks/select-mode.js, js/tasks/quick-add-paste.js, js/settings/things-keys.js, js/tasks/checklist.js, js/settings/quick-tour.js plus small edits in mindwtr-gaps, wave6-ui, wave7-ui, appflowy-pages). Test ids W9U-xx are
   cited in docs/benchmarks/FULL-*.md. Run: NODE_PATH=/opt/node22/lib/node_modules node test/wave9-ui.smoke.js [id-regex] */
"use strict";
const { browserType, grantClipboard, until } = require("./browser-lib.js");
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
let browser;
const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, colorScheme: o.dark ? "dark" : "light", locale: o.locale || "en-US" }); await grantClipboard(ctx); // clipboard permissions in Chromium, a navigator.clipboard stand-in elsewhere (browser-lib.js)
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.init) await p.addInitScript(o.init);
  if (o.clock !== false) await p.clock.install({ time: new Date(o.time || "2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W9U !== "undefined", null, { timeout: 20000 });
  if (!o.noExamples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250); }
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const blur = () => ev(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
  try { await fn({ p, ctx, ev, wait, ok, go, blur }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/* a project with properties and three rows (js/projects/database.js) */
const dbSetup = h => h.ev(() => {
  const p = createProject({ name: "Renovation" });
  const A = AFDB.addField(S.projects[p.id], "Room", "select"), B = AFDB.addField(S.projects[p.id], "Memo", "text"), C = AFDB.addField(S.projects[p.id], "Visit", "date");
  const pr = S.projects[p.id]; pr.fields.find(x => x.id === A.id).options = [{ id: "o1", name: "Kitchen", color: "#2a78d6" }, { id: "o2", name: "Bath", color: "#eb6834" }]; saveProject(pr);
  const mk = (title, cf) => createTask({ title, projectId: p.id, status: "next", cf }).id;
  return { pid: p.id, room: A.id, memo: B.id, visit: C.id, ids: { paint: mk("Paint walls", { [A.id]: "o1", [C.id]: "2026-11-19" }), tiles: mk("Buy tiles", { [A.id]: "o2" }), call: mk("Call electrician", {}) } };
});
const addView = (h, pid, kind, title) => h.ev(([pid, kind, title]) => { const p = S.projects[pid]; const v = ProjectUI.makeView(title, kind, ""); p.views.push(v); p.viewId = v.id; saveProject(p); return v.id; }, [pid, kind, title]);

(async () => {
  browser = await browserType.launch();

  /* W9U-01 AppFlowy row 63 (bug 1): ← in a grid cell moves to the cell on the left, not to the sidebar */
  await T("W9U-01", async ({ p, ev, ok, go, wait }) => {
    const s = await dbSetup({ ev }); await addView({ ev }, s.pid, "table", "Grid"); await go("project-" + s.pid);
    const sel = (id, c) => `#viewBody td[data-r="${id}"][data-c="${c}"]`;
    await ev(q => document.querySelector(q).focus(), sel(s.ids.paint, "cf:" + s.memo)); await wait(80);
    await p.keyboard.press("ArrowDown"); await wait(80); await p.keyboard.press("ArrowLeft"); await wait(80);
    const cur = await ev(() => { const a = document.activeElement; const td = a && a.closest && a.closest("td[data-afd-cell]"); return td ? td.dataset.c + "@" + S.tasks[td.dataset.r].title : "focus: " + (a && (a.className || a.tagName)); });
    ok(cur === "cf:" + s.room + "@Buy tiles", "↓ then ← lands on the Room cell of Buy tiles (" + cur + ")");
    await p.keyboard.press("ArrowRight");
    ok(await until(p, m => document.activeElement.dataset.c === "cf:" + m, s.memo), "→ moves back right");
    await ev(() => document.querySelector("#viewBody .row[data-id]") ? 0 : 0);
  });

  /* W9U-02 AppFlowy row 84 (bug 2): a post from the Feed view shows at once, newest first, and the post box keeps focus */
  await T("W9U-02", async ({ p, ev, ok, go, wait }) => {
    const s = await dbSetup({ ev }); await addView({ ev }, s.pid, "feed", "Feed"); await go("project-" + s.pid);
    ok(await ev(() => document.querySelectorAll("#viewBody .afd-post").length) === 3, "three posts");
    await p.fill('#viewBody form[data-form="afd-feed-add"] input[name=t]', "Ordered the paint"); await p.press('#viewBody form[data-form="afd-feed-add"] input[name=t]', "Enter"); await wait(300);
    const r = await ev(() => ({ n: document.querySelectorAll("#viewBody .afd-post").length, first: document.querySelector("#viewBody .afd-post").textContent, focus: document.activeElement && document.activeElement.name, val: document.activeElement && document.activeElement.value }));
    ok(r.n === 4 && /Ordered the paint/.test(r.first), "the new post is shown first without another re-render " + JSON.stringify(r).slice(0, 120));
    ok(r.focus === "t" && r.val === "", "the post box is empty and keeps focus for the next post");
  });

  /* W9U-03 AppFlowy rows 1, 146 (bug 3): Ctrl+K Enter on a page hit opens it; Ctrl+O Quick Open lists pages */
  await T("W9U-03", async ({ p, ev, ok, wait, blur }) => {
    const id = await ev(() => AFP.create({ title: "Zebra notes", body: "stripes" }).id);
    // Ctrl+K until the palette is open (focus taken by a view a moment after it is drawn catches the first press)
    const palette = async () => { for (let k = 0; k < 3; k++) { await blur(); await p.keyboard.press("Control+k"); if (await until(p, () => !!document.querySelector("#pl-pal-list") && !!document.activeElement && document.activeElement.id === "pl-pal-q", undefined, 2000)) return; } };
    await palette(); await p.keyboard.type("Zebra", { delay: 20 });
    ok(await until(p, () => !!document.querySelector('#pl-pal-list .afp-pal.on[data-act="afp-open-hit"]')), "only a page matches: it is highlighted");
    await p.keyboard.press("Enter");
    ok(await until(p, id => S.route === "page-" + id && document.querySelector("#modalWrap").hidden, id), "Enter opens the page");
    await ev(() => go("inbox")); await wait(200); await blur();
    const id2 = await ev(() => AFP.create({ title: "Inbox rules" }).id);
    await palette(); await p.keyboard.type("inbox", { delay: 20 });
    await until(p, () => /Inbox rules/.test(document.querySelector("#pl-pal-list").textContent));
    const before = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.textContent));
    ok(before.length > 1 && !/Inbox rules/.test(before[0]), "commands come first: " + JSON.stringify(before.slice(0, 3)));
    let steps = 0; while (steps < 30 && !(await ev(() => !!document.querySelector("#pl-pal-list .afp-pal.on")))) { await p.keyboard.press("ArrowDown"); steps++; }
    ok(steps > 0 && steps < 30, "↓ walks into the Pages group (" + steps + " steps)");
    await p.keyboard.press("ArrowUp"); await wait(50);
    ok(await ev(() => !document.querySelector("#pl-pal-list .afp-pal.on")), "↑ walks back out");
    await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter");
    ok(await until(p, id => S.route === "page-" + id, id2), "Enter opens the highlighted page");
    await ev(() => go("inbox")); await wait(200); await blur();
    await p.keyboard.press("Control+o"); await wait(250); await p.keyboard.type("Zebra", { delay: 20 });
    ok(await until(p, () => /Zebra notes/.test(document.querySelector("#w6u-qo-list").textContent) && /Page/.test(document.querySelector("#w6u-qo-list .w6u-qo-it").textContent)), "Quick Open lists the page");
    await p.keyboard.press("Enter");
    ok(await until(p, id => S.route === "page-" + id, id), "and Enter opens it");
  });

  /* W9U-04 AppFlowy bug 4: changing the board's Group by while a column's add-card box has focus regroups at once */
  await T("W9U-04", async ({ p, ev, ok, go, wait }) => {
    const s = await dbSetup({ ev }); const vid = await addView({ ev }, s.pid, "kanban", "Board"); await go("project-" + s.pid);
    await p.selectOption('#viewBody select[data-act-change="afd-groupby"]', "cf:" + s.room); await wait(300);
    await p.click('#viewBody form[data-form="afd-kb-add"] input >> nth=0'); await p.keyboard.type("half"); await wait(100);
    await p.selectOption('#viewBody select[data-act-change="afd-groupby"]', "priority"); await wait(300);
    const r = await ev(vid => ({ g: (document.querySelector("#viewBody [data-afd-board]") || {}).dataset?.afdBoard, saved: S.projects[Object.keys(S.projects).find(k => S.projects[k].views && S.projects[k].views.some(v => v.id === vid))].views.find(v => v.id === vid).groupBy }), vid);
    ok(r.saved === "priority" && r.g === "priority", "board regrouped by priority while the add-card box kept focus " + JSON.stringify(r));
    ok(await ev(() => { const a = document.activeElement; return a && a.name === "t" && a.value === "half" && !!a.closest('form[data-form="afd-kb-add"]'); }), "the add-card box keeps its text and focus");
  });

  /* W9U-05 AppFlowy bug 8: go("page-…") while the caret is in a page editor shows the new page */
  await T("W9U-05", async ({ p, ev, ok, wait, go }) => {
    const [a, b] = await ev(() => [AFP.create({ title: "Alpha page", body: "alpha text" }).id, AFP.create({ title: "Beta page", body: "beta text" }).id]);
    await go("page-" + a); await wait(300);
    const ed = await p.$("#viewBody [contenteditable=true]"); ok(!!ed, "page editor present"); await ed.click(); await p.keyboard.type(" more");
    ok(await until(p, () => document.activeElement && document.activeElement.isContentEditable), "caret in the editor");
    await ev(b => go("page-" + b), b); await wait(400);
    ok(await ev(() => /Beta page/.test(document.querySelector("#viewBody").textContent) && !/Alpha page/.test(document.querySelector("#viewBody").textContent)), "the new page is on screen");
    await wait(600);
    ok(await ev(a => /alpha text more/.test(AFP.get(a).body), a), "the edit to the old page was kept");
  });

  /* W9U-06 TickTick #15 / SP-A15: archived and hidden projects leave the sidebar Recent group */
  await T("W9U-06", async ({ ev, ok, go, wait }) => {
    const [a, b, c] = await ev(() => ["Kitchen refresh", "Secret plan", "Garden"].map(n => createProject({ name: n }).id));
    for (const id of [a, b, c]) await go("project-" + id);
    await go("inbox"); await wait(400);
    const rec = () => ev(() => [...document.querySelectorAll('#side [data-nav-group="afp-recent"] .nav')].map(x => x.textContent.trim()));
    let r = await rec(); ok(["Kitchen refresh", "Secret plan", "Garden"].every(x => r.includes(x)), "visited projects are listed " + JSON.stringify(r));
    await ev(([a, b]) => { archiveProject(a, true); const p = S.projects[b]; p.sideHidden = true; saveProject(p); render(); }, [a, b]); await wait(500);
    r = await rec(); ok(!r.includes("Kitchen refresh") && !r.includes("Secret plan") && r.includes("Garden"), "archived and hidden ones are gone " + JSON.stringify(r));
  });

  /* W9U-07 AppFlowy bug 5: an editor pop-up opened right after typing stays open when the pending save lands */
  await T("W9U-07", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => createTask({ title: "Doc", status: "reference" }).id);
    await ev(id => openDrawer(id), id); await wait(300);
    await p.click('#drawer [data-act="ux-notes-mode"][data-v="rich"]'); await wait(300);
    await p.click("#ux-rich"); await p.keyboard.press("Control+End");
    await p.keyboard.type("/callout", { delay: 10 }); await wait(200); await p.keyboard.press("Enter"); await p.keyboard.type("Mind the gap", { delay: 10 });
    await wait(60); await p.click("#ux-rich .afe-co-ic"); await wait(30);
    ok(await ev(() => !!document.querySelector(".afe-co-pop")), "callout menu opens 0.1 s after typing");
    await wait(1300);
    ok(await ev(() => !!document.querySelector(".afe-co-pop")), "and is still open after the pending save");
    await p.click('.afe-co-pop .afe-co-e[data-e="🔥"]'); await wait(200);
    await ev(() => document.activeElement.blur()); await wait(900);
    ok(await ev(id => /🔥/.test(S.tasks[id].notes) && /Mind the gap/.test(S.tasks[id].notes), id), "the pick is saved: " + JSON.stringify(await ev(id => S.tasks[id].notes, id)));
    // the same in a page
    const pg = await ev(() => AFP.create({ title: "Pop page", body: "> [!NOTE] 💡\n> hello" }).id);
    await ev(pg => { closeDrawer(); go("page-" + pg); }, pg); await wait(400);
    await p.click("#viewBody .afe-callout p, #viewBody .afe-callout"); await p.keyboard.press("End"); await p.keyboard.type(" world", { delay: 10 }); await wait(60);
    await p.click("#viewBody .afe-co-ic"); await wait(1300);
    ok(await ev(() => !!document.querySelector("#viewBody .afe-co-pop")), "in a page too");
  });

  /* W9U-08 AppFlowy row 80 (bug 6): a real mouse drag (Playwright mouse) moves a database calendar chip to another day */
  await T("W9U-08", async ({ p, ev, ok, go, wait }) => {
    const s = await dbSetup({ ev }); await ev(([pid, f]) => { const pr = S.projects[pid]; const v = ProjectUI.makeView("Cal", "calendar", ""); v.dateProp = "cf:" + f; pr.views.push(v); pr.viewId = v.id; saveProject(pr); }, [s.pid, s.visit]);
    await go("project-" + s.pid); await wait(200);
    const src = `#viewBody [data-afd-day="2026-11-19"] [data-id="${s.ids.paint}"]`, dst = '#viewBody [data-afd-day="2026-11-24"]';
    await p.locator(dst).scrollIntoViewIfNeeded(); await p.locator(src).scrollIntoViewIfNeeded();
    const a = await p.locator(src).boundingBox(), b = await p.locator(dst).boundingBox();
    await p.mouse.move(a.x + 6, a.y + 6); await p.mouse.down(); await p.mouse.move(a.x + 20, a.y + 10, { steps: 4 });
    ok(await ev(() => !!document.querySelector(".w9u-ghost")), "a drag ghost follows the pointer");
    await p.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 10 });
    ok(await ev(() => !!document.querySelector('#viewBody [data-afd-day="2026-11-24"].pj-over')), "the day under the pointer is highlighted");
    await p.mouse.up(); await wait(400);
    const t = await ev(id => ({ v: Object.values(S.tasks[id].cf), due: S.tasks[id].due, drawer: !document.querySelector("#drawer").hidden }), s.ids.paint);
    ok(t.v.includes("2026-11-24") && !t.drawer, "the chip's Visit date moved to 24 Nov and no task opened " + JSON.stringify(t));
    ok(await ev(id => !!document.querySelector(`#viewBody [data-afd-day="2026-11-24"] [data-id="${id}"]`), s.ids.paint), "the chip shows on the new day");
    await p.locator(`#viewBody [data-id="${s.ids.paint}"]`).dragTo(p.locator('#viewBody [data-afd-day="2026-11-25"]'));
    ok(await until(p, id => Object.values(S.tasks[id].cf).includes("2026-11-25"), s.ids.paint), "Playwright dragTo works as well");
    await wait(400); // on purpose: a chip click within 400 ms of a drag is swallowed (database-calendar.js chipSwallow)
    await p.click(`#viewBody [data-id="${s.ids.paint}"]`); await wait(300);
    ok(await ev(() => !document.querySelector("#drawer").hidden), "a plain click still opens the task");
  });

  /* W9U-09 AppFlowy bug 7: at 400 px a page has no block-handle gutter (light and dark) */
  for (const dark of [false, true]) await T("W9U-09" + (dark ? "d" : ""), async ({ ev, ok, go, wait }) => {
    const id = await ev(() => AFP.create({ title: "Narrow", body: "Hello there\n\n> [!NOTE] 💡\n> callout text\n\n```\ncode\n```" }).id);
    await go("page-" + id); await wait(400);
    const r = await ev(() => { const vb = document.querySelector("#viewBody").getBoundingClientRect(); const L = s => Math.round(document.querySelector(s).getBoundingClientRect().left - vb.left); return { p: L("#viewBody .afe-ed p"), co: L("#viewBody .afe-callout"), code: L("#viewBody .afe-code"), sx: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
    ok(r.p <= 8 && r.co <= 8 && r.code <= 8 && r.sx <= 1, "text, callout and code start at the page edge, no sideways scroll " + JSON.stringify(r));
  }, { width: 400, height: 800, dark });

  /* W9U-10 AppFlowy row 16: block-editor tables — column resize (widths kept in Markdown), drag rows / columns, blocks in cells */
  await T("W9U-10", async ({ p, ev, ok, wait, go }) => {
    const md = "<!-- trellis:table widths=180,0,0 -->\n| Item | Room | Notes |\n| --- | --- | --- |\n| Paint | Kitchen | - [ ] buy paint<br>- [x] tape |\n| Tiles | Bath | - grout<br>- spacers |\n| Lamp | Hall | plain |";
    ok(await ev(md => AFE.roundTrip(md), md) === md, "Markdown round trip keeps the widths line and the cell blocks");
    const view = await ev(md => AFE.renderHTML(md), md);
    ok(/width:180px/.test(view) && /data-k="todo"><input type="checkbox" checked disabled>tape/.test(view) && /data-k="ul">grout/.test(view) && !/trellis:table/.test(view), "read-only render: width, to-dos and bullets in cells, no comment text");
    const prev = await ev(md => notesMarkdownHTML(md), md);
    ok(!/trellis:table/.test(prev.replace(/<!--[\s\S]*?-->/g, "")) && /<table/.test(prev), "the plain Markdown preview shows an ordinary table (the widths line stays hidden)");
    const id = await ev(md => AFP.create({ title: "Table page", body: md }).id, md); await go("page-" + id); await wait(300);
    const dom = await ev(() => { const t = document.querySelector("#viewBody .afe-ed table"); return { w: t.rows[0].cells[0].style.width, todo: t.querySelectorAll('.afe-cl[data-k="todo"] input').length, ul: t.querySelectorAll('.afe-cl[data-k="ul"]').length }; });
    ok(dom.w === "180px" && dom.todo === 2 && dom.ul === 2, "editor: first column 180 px, two to-dos and two bullets in cells " + JSON.stringify(dom));
    const body = () => ev(id => AFP.get(id).body, id);
    // resize the second column by dragging its right edge
    const c = await p.locator("#viewBody .afe-ed table tr >> nth=0").locator("th >> nth=1").boundingBox();
    await p.mouse.move(c.x + c.width - 2, c.y + c.height / 2);
    ok(await until(p, () => document.querySelector("#viewBody .afe-ed table").classList.contains("w9u-colres")), "the column edge shows a resize cursor");
    await p.mouse.down(); await p.mouse.move(c.x + c.width + 60, c.y + c.height / 2, { steps: 6 }); await p.mouse.up(); await wait(700);
    const w2 = await ev(() => parseInt(document.querySelector("#viewBody .afe-ed table").rows[0].cells[1].style.width, 10));
    let b = await body(); const m = /widths=180,(\d+),0/.exec(b);
    ok(m && Math.abs(+m[1] - w2) <= 1 && w2 >= c.width + 50, "dragging the edge widens the column and saves it: " + b.split("\n")[0]);
    // drag the "Lamp" row above "Paint" with its grip
    const lamp = await p.locator('#viewBody .afe-ed td:has-text("Lamp")').boundingBox();
    await p.mouse.move(lamp.x + 10, lamp.y + lamp.height / 2); await wait(80);
    const g = await p.locator("#viewBody .w9u-tgrip-r").boundingBox(); ok(!!g, "a row grip appears next to the hovered row");
    const paint = await p.locator('#viewBody .afe-ed td >> text=/^Paint$/').boundingBox();
    await p.mouse.move(g.x + 8, g.y + 8); await p.mouse.down(); await p.mouse.move(g.x + 8, paint.y + 4, { steps: 8 }); await p.mouse.up(); await wait(700);
    b = await body(); const order = b.split("\n").slice(3).map(l => l.split("|")[1].trim());
    ok(order.join() === "Lamp,Paint,Tiles", "row moved by dragging: " + order.join());
    // drag the "Notes" column to the front with its grip
    const notes = await p.locator('#viewBody .afe-ed th:has-text("Notes")').boundingBox();
    await p.mouse.move(notes.x + 20, notes.y + notes.height / 2); await wait(80);
    const gc = await p.locator("#viewBody .w9u-tgrip-c").boundingBox(); const item = await p.locator('#viewBody .afe-ed th:has-text("Item")').boundingBox();
    await p.mouse.move(gc.x + 8, gc.y + 8); await p.mouse.down(); await p.mouse.move(item.x + 4, gc.y + 8, { steps: 8 }); await p.mouse.up(); await wait(700);
    b = await body(); ok(/^\| Notes \| Item \| Room \|$/m.test(b) && /widths=0,180,\d+/.test(b), "column moved by dragging, its width goes with it: " + b.split("\n").slice(0, 2).join(" / "));
    // keyboard: Alt+Shift+→ moves the column back
    await p.click('#viewBody .afe-ed th:has-text("Notes")'); await p.keyboard.press("Alt+Shift+ArrowRight"); await wait(700);
    b = await body(); ok(/^\| Item \| Notes \| Room \|$/m.test(b), "Alt+Shift+→ moves the column");
    await p.click('#viewBody .afe-ed td:has-text("Tiles")'); await p.keyboard.press("Alt+Shift+ArrowUp"); await wait(700);
    b = await body(); ok(b.split("\n").slice(3).map(l => l.split("|")[1].trim()).join() === "Lamp,Tiles,Paint", "Alt+Shift+↑ moves the row");
    // tick a to-do in a cell; type a bullet list in a cell
    await p.click('#viewBody .afe-cl[data-k="todo"]:has-text("buy paint") input'); await wait(700);
    b = await body(); ok(/- \[x\] buy paint<br>- \[x\] tape/.test(b), "ticking a to-do in a cell is saved");
    await p.click('#viewBody .afe-ed td:has-text("plain")'); await p.keyboard.press("End"); await p.keyboard.press("Enter"); await p.keyboard.type("- one", { delay: 10 }); await p.keyboard.press("Enter"); await p.keyboard.type("two", { delay: 10 });
    await p.keyboard.press("Enter"); await p.keyboard.press("Enter"); await p.keyboard.type("after", { delay: 10 }); await wait(700);
    b = await body(); ok(/\| plain<br>- one<br>- two<br>after \|/.test(b), "typing \"- \" starts a bullet in a cell, Enter continues it, Enter on an empty item ends it: " + (/\| plain[^\n]*/.exec(b) || [""])[0]);
    await wait(600); await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); // the page save is debounced (0.4 s)
    const back = await p.waitForFunction(() => { const t = document.querySelector("#viewBody .afe-ed table"); return !!t && t.querySelectorAll(".afe-cl").length === 6 && parseInt(t.rows[0].cells[0].style.width, 10) === 180; }, null, { timeout: 8000 }).then(() => true, () => false);
    ok(back, "after reload the widths and cell blocks are back " + (back ? "" : JSON.stringify(await ev(id => [(AFP.get(id) || {}).body, (document.querySelector("#viewBody .afe-ed table") || {}).outerHTML], id))));
  });

  /* W9U-11 AppFlowy row 40: project cover banner (colour, gradient, uploaded image, reposition, remove) */
  for (const w of [1280, 400]) await T("W9U-11" + (w < 500 ? "n" : ""), async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => createProject({ name: "Garden makeover" }).id); await go("project-" + pid);
    await p.click('#viewHead [data-act="pj-pop"][data-v="menu"]'); await wait(200);
    ok(await ev(() => !!document.querySelector('#viewHead .pj-pop [data-act="w9u-cover"]')), "the project menu offers Add cover");
    await p.click('#viewHead .pj-pop [data-act="w9u-cover"]'); await wait(200);
    await p.click('#modalWrap [data-act="w9u-cover-set"][data-k="gradient"] >> nth=1'); await wait(250);
    let r = await ev(pid => ({ c: S.projects[pid].cover, banner: (document.querySelector("#viewBody .w9u-pcover") || {}).getAttribute?.("style") || "" }), pid);
    ok(r.c && r.c.kind === "gradient" && /linear-gradient/.test(r.banner), "a gradient cover is saved and shown as a banner");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGP8z4AATEhsPBwAM9EBBzDn4UwAAAAASUVORK5CYII=", "base64");
    await p.click('#viewBody .w9u-pcover [data-act="w9u-cover"]', { force: true }); await wait(200);
    await p.setInputFiles('#modalWrap input[data-act-change="w9u-cover-file"]', { name: "lawn.png", mimeType: "image/png", buffer: png }); await wait(600);
    r = await ev(pid => S.projects[pid].cover, pid); ok(r && r.kind === "img" && /^data:image\/jpeg;base64,/.test(r.v) && r.y === 50, "an uploaded image becomes the cover (resized to JPEG)");
    await p.click('#viewBody [data-act="w9u-cover-pos"]', { force: true }); await wait(200);
    await ev(() => { const x = document.querySelector("#w9u-cy"); x.value = "20"; x.dispatchEvent(new Event("input")); }); await p.click('#modalWrap [data-act="w9u-cover-pos-ok"]');
    ok(await until(p, pid => S.projects[pid].cover.y === 20 && /center 20%/.test(document.querySelector("#viewBody .w9u-pcover").getAttribute("style")), pid), "Reposition moves the image");
    const box = await ev(() => { const b = document.querySelector("#viewBody .w9u-pcover").getBoundingClientRect(); return { w: b.width, l: b.left, vw: innerWidth, sx: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
    ok(box.l >= 0 && box.l + box.w <= box.vw && box.sx <= 1, "the banner fits the page " + JSON.stringify(box));
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await wait(400);
    ok(await ev(() => !!document.querySelector("#viewBody .w9u-pcover")), "kept after reload");
    await p.click('#viewBody .w9u-pcover [data-act="w9u-cover"]', { force: true }); await wait(200); await p.click('#modalWrap [data-act="w9u-cover-set"][data-k=""]'); await wait(250);
    ok(await ev(pid => !S.projects[pid].cover && !document.querySelector("#viewBody .w9u-pcover"), pid), "Remove cover takes it away");
  }, { width: w, dark: w < 500 });

  /* W9U-12 Mindwtr A23: Alt+Enter then Esc (closing the panel) leaves no empty checklist item; typed text is kept */
  await T("W9U-12", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => createTask({ title: "Trip prep", status: "next", steps: [{ id: "k1", text: "Alpha", done: false }, { id: "k2", text: "Bravo", done: false }] }).id);
    const order = () => ev(id => S.tasks[id].steps.map(s => s.text).join(","), id);
    await ev(id => openDrawer(id), id); await wait(300);
    await p.focus('#drawer input[data-f="stepText"][data-sid="k1"]'); await p.keyboard.press("Alt+Enter"); await wait(200);
    ok(await ev(id => S.tasks[id].steps.length, id) === 3, "Alt+Enter added an empty item");
    await p.keyboard.press("Escape"); await wait(300);
    ok(await ev(() => !S.openId), "Esc closed the panel");
    ok(await order() === "Alpha,Bravo", "no empty item is left behind: " + await order());
    await ev(id => openDrawer(id), id); await wait(300);
    await p.focus('#drawer input[data-f="stepText"][data-sid="k2"]'); await p.keyboard.press("Alt+Enter"); await wait(200); await p.keyboard.type("Charlie"); await p.keyboard.press("Escape"); await wait(300);
    ok(await order() === "Alpha,Bravo,Charlie", "an item with text stays: " + await order());
    await ev(id => openDrawer(id), id); await wait(300);
    const other = await ev(() => createTask({ title: "Other", status: "next" }).id);
    await p.focus('#drawer input[data-f="stepText"][data-sid="k1"]'); await p.keyboard.press("Alt+Enter"); await wait(200);
    await ev(o => openDrawer(o), other); await wait(300);
    ok(await order() === "Alpha,Bravo,Charlie", "opening another task drops it too: " + await order());
  });

  /* W9U-13 Mindwtr A15: a visible Select button starts multi-select for bulk actions */
  await T("W9U-13", async ({ p, ev, ok, go, wait }) => {
    await go("next"); await wait(200);
    ok(await ev(() => !!document.querySelector('#viewHead .w9u-selbtn[aria-pressed="false"]')), "the list header has a Select button");
    await p.click("#viewHead .w9u-selbtn"); await wait(200);
    const r = await ev(() => ({ boxes: document.querySelectorAll("#viewBody .row[data-id] .pick").length, rows: document.querySelectorAll("#viewBody .row[data-id]").length, bar: (document.querySelector("#bulkbar") || {}).textContent, pressed: document.querySelector("#viewHead .w9u-selbtn").getAttribute("aria-pressed") }));
    ok(r.boxes === r.rows && r.rows > 2 && r.pressed === "true" && /Click tasks to select/.test(r.bar), "select mode: a checkbox on every row and a hint bar " + JSON.stringify(r));
    const ids = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].slice(0, 2).map(x => x.dataset.id));
    await p.click(`#viewBody .row[data-id="${ids[0]}"] .row-title`); await wait(150); await p.click(`#viewBody .row[data-id="${ids[1]}"] .row-title`); await wait(150);
    ok(await ev(() => S.sel.size === 2 && !S.openId && /2 selected/.test(document.querySelector("#bulkbar").textContent)), "clicking rows selects them (no task opens); the bulk bar shows");
    await p.click('#bulkbar [data-act="w9u-sel-all"]');
    ok(await until(p, () => S.sel.size === document.querySelectorAll("#viewBody .row[data-id]").length), "Select all");
    await p.click('#bulkbar [data-act="w9u-select"]'); await wait(150);
    ok(await ev(() => !S.sel.size && !S.ui.w9uSel && !document.querySelector("#viewBody .pick") && document.querySelector("#viewHead .w9u-selbtn").getAttribute("aria-pressed") === "false"), "Done ends select mode and clears the selection");
    await p.click(`#viewBody .row[data-id="${ids[0]}"] .row-title`);
    ok(await until(p, id => S.openId === id, ids[0]), "outside select mode a click opens the task again");
    await ev(() => closeDrawer()); await p.click("#viewHead .w9u-selbtn"); await wait(150); await p.keyboard.press("Escape"); await wait(150);
    ok(await ev(() => !S.ui.w9uSel), "Esc leaves select mode");
    await p.click("#viewHead .w9u-selbtn"); await wait(150); await go("inbox");
    ok(await ev(() => !S.ui.w9uSel), "changing lists leaves select mode");
  });

  /* W9U-14 TickTick #119 / Things #69: pasting several lines into quick add offers "Add N tasks", one per line */
  await T("W9U-14", async ({ p, ev, ok, go, wait }) => {
    const paste = text => ev(text => { const el = document.querySelector("#qa"); el.focus(); const dt = new DataTransfer(); dt.setData("text/plain", text); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, text);
    const count = () => ev(() => Object.keys(S.tasks).length);
    await ev(() => { S.settings.quickAddMode = "ticktick"; saveSettings(); }); await go("inbox");
    let n0 = await count(); await paste("Buy milk\nCall Ana tomorrow\n\nBook dentist"); await wait(250);
    const dlg = await ev(() => document.querySelector("#modalWrap").innerText);
    ok(/Add 3 tasks\?/.test(dlg) && /Call Ana/.test(dlg) && /Add as one task/.test(dlg) && /Edit in the box/.test(dlg), "a dialog offers Add 3 tasks, one task or editing: " + JSON.stringify(dlg.slice(0, 160)));
    await p.click('#modalWrap button:has-text("Add 3 tasks")'); await wait(300);
    const made = await ev(() => Object.values(S.tasks).filter(t => /^(Buy milk|Call Ana|Book dentist)$/.test(t.title)).map(t => t.title + (t.due ? "@" + t.due.slice(0, 10) : "") + ":" + t.status));
    ok(await count() - n0 === 3 && made.some(x => /^Call Ana@2026-11-17/.test(x)) && made.every(x => /:inbox$/.test(x)), "three tasks, quick-add dates parsed per line: " + JSON.stringify(made));
    ok(await ev(() => document.activeElement && document.activeElement.id === "qa" && !document.querySelector("#qa").value), "focus is back in the empty quick-add box");
    n0 = await count(); await paste("- [ ] Pack bags\n- [ ] Water plants"); await wait(200); await p.click('#modalWrap [data-act="w9u-paste"][data-v="one"]'); await wait(300);
    ok(await count() - n0 === 1 && await ev(() => Object.values(S.tasks).some(t => t.title === "Pack bags Water plants")), "Add as one task joins the lines (list markers dropped)");
    n0 = await count(); await paste("alpha\nbeta"); await wait(200); await p.click('#modalWrap [data-act="w9u-paste"][data-v="edit"]'); await wait(200);
    ok(await count() === n0 && await ev(() => document.querySelector("#qa").value === "alpha\nbeta" && /2 tasks will be added/.test(document.querySelector("#qaPreview").textContent)), "Edit in the box pastes the text as is");
    await ev(() => { document.querySelector("#qa").value = ""; }); n0 = await count(); await paste("Just one line"); await wait(200);
    ok(await ev(() => document.querySelector("#modalWrap").hidden), "a single line pastes normally, no dialog");
    await ev(() => { S.settings.quickAddMode = "mindwtr"; saveSettings(); }); await go("next");
    n0 = await count(); await paste("1. Draft agenda @work\n2. Send invites"); await wait(200); await p.keyboard.press("Enter"); await wait(300);
    const nx = await ev(() => Object.values(S.tasks).filter(t => /^(Draft agenda|Send invites)$/.test(t.title)).map(t => t.title + ":" + t.status + ":" + (t.contexts || []).join()));
    ok(await count() - n0 === 2 && nx.every(x => /:next:/.test(x)) && nx.some(x => /Draft agenda:next:work/.test(x)), "Enter takes the default (Add 2 tasks) and uses the list's defaults: " + JSON.stringify(nx));
  });

  /* W9U-15 Things gaps 9 and 10: Ctrl/Cmd+Shift+N (desktop app) and Alt+Shift+N for a new heading; the choices are documented */
  await T("W9U-15", async ({ p, ev, ok, go, wait, blur }) => {
    await ev(() => { S.settings.keyPreset = "things"; saveSettings(); });
    const pid = await ev(() => Object.values(S.projects).find(x => x.sections && x.name).id); await go("project-" + pid); await blur();
    await p.keyboard.press("Control+Shift+N"); await wait(250);
    ok(await ev(() => !!document.querySelector('#modalWrap form[data-form="w6u-hd"]') || !!document.querySelector(".w5u-hd-ins")), "Ctrl+Shift+N (as delivered in the desktop app) starts a new heading");
    await ev(() => closeModal()); await blur(); await p.keyboard.press("Alt+Shift+N"); await wait(250);
    ok(await ev(() => !!document.querySelector('#modalWrap form[data-form="w6u-hd"]') || !!document.querySelector(".w5u-hd-ins")), "Alt+Shift+N still works");
    await ev(() => closeModal()); await blur(); await p.keyboard.press("?"); await wait(250);
    const help = await ev(() => document.querySelector("#modalWrap").innerText);
    ok(/Ctrl\/Cmd\+Shift\+N[\s\S]*private window[\s\S]*Alt\+Shift\+N/.test(help) && /Ctrl\/Cmd\+Shift\+M[\s\S]*Alt\+Shift\+M always works/.test(help), "Help explains both keys and their browser-safe alternatives");
    await ev(() => closeModal()); await go("settings/keyboard");
    ok(await until(p, () => /Things keys in a browser/.test(document.querySelector("#viewBody").innerText) && /Alt\+Shift\+N for a new heading/.test(document.querySelector("#viewBody").innerText)), "Settings → Keyboard explains the choice");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
