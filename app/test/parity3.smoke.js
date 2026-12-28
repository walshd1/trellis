/* Smoke test for the third Mindwtr parity pass (fixes from docs/PARITY-REAUDIT.md):
   19 title-field token suggestions · 24 capture Section + None · 64 description line in rows · 96 saved Focus filter chips
   with project and priority · 99 Focus only remembered · 118 section reorder · 150 +2/+3 day picks · 205 Board due filter ·
   303 About version, feedback and updates · 319 long-press (select / start date) · 114 drag rows onto sidebar projects and
   contexts · 120 project bars (Gantt + Timeline) · 204 Board manual order without SortableJS.
   Run: node test/parity3.smoke.js */
const path = require("path");
const { browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const url = "file://" + path.resolve(__dirname, "../index.html");
const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort()); // CDN blocked: SortableJS absent, so the HTML5 fallbacks are what we test
  await p.route("**/vendor/{Sortable,marked,purify}.min.js", r => r.abort()); // a build (TRELLIS_APP_DIR) ships them in vendor/: blocked like the CDN
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 120) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await settle(p);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  const T = await ev(() => today());
  const plus = d => ev(d => addDays(today(), d), d);
  /** Synthetic HTML5 drag: dragstart on the source, dragover + drop on the target at a point, dragend on the source. */
  const synthDrag = (src, dst, o = {}) => ev(([src, dst, o]) => {
    const s = document.querySelector(src); if (!s) throw new Error("no drag source " + src);
    const dt = new DataTransfer(); const fire = (el, type, x, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    const sr = s.getBoundingClientRect(); fire(s, "dragstart", sr.left + 4, sr.top + 4);
    const d = document.querySelector(dst); if (!d) { fire(s, "dragend", 0, 0); throw new Error("no drop target " + dst); }
    const r = d.getBoundingClientRect(); const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height * (o.yFrac ?? 0.5);
    const tgt = document.elementFromPoint(x, y) || d; fire(tgt, "dragover", x, y); fire(tgt, "drop", x, y); fire(s, "dragend", x, y);
  }, [src, dst, o]);

  /* ---------- 19: quick-add token suggestions in the task title and the clarify title ---------- */
  const tid = await ev(() => { S.settings.quickAddMode = "trellis"; saveSettings(); return createTask({ title: "Fix the gate", status: "next" }).id; }); // Trellis-style #Project tokens below
  await ev(i => openDrawer(i), tid);
  ok(await until(p, () => $("#d-title").matches(Interact.SUGGEST_SEL)), "the drawer title field is wired to the token suggestions");
  await p.click("#d-title"); await p.keyboard.press("End"); await p.keyboard.type(" @hom"); await settle(p);
  ok(await p.isVisible("#qaTokens") && /@home/.test(await p.textContent("#qaTokens")), "typing @ in the task title shows context suggestions");
  await p.keyboard.press("Enter");
  ok(await until(p, i => S.tasks[i].contexts.includes("home") && S.tasks[i].title === "Fix the gate" && $("#d-title").value === "Fix the gate", tid), "accepting puts @home into Contexts and the token leaves the title");
  await p.click("#d-title"); await p.keyboard.press("End"); await p.keyboard.type(" #Refresh"); await settle(p);
  ok(await p.isVisible("#qaTokens") && /Refresh/.test(await p.textContent("#qaTokens")), "typing # in the task title suggests projects");
  await p.keyboard.press("Tab"); await settle(p);
  ok(await ev(i => { const t = S.tasks[i]; const pr = S.projects[t.projectId]; return pr && pr.name === "Refresh the kitchen" && t.title === "Fix the gate"; }, tid), "Tab accepts a project: the task moves and the title stays clean");
  await p.click("#d-title"); await p.keyboard.press("End"); await p.keyboard.type(" 100% sure"); await settle(p);
  ok(await ev(() => document.getElementById("qaTokens").hidden), "text without a token opens no suggestions");
  await p.keyboard.press("Enter"); await settle(p);
  ok(await ev(i => S.tasks[i].title === "Fix the gate 100% sure", tid), "unaccepted text stays in the title as written");
  await ev(() => closeDrawer()); await settle(p);
  await ev(() => { go("inbox"); ACT.process(); }); await settle(p);
  ok(await ev(() => !!$("#flClTitle") && $("#flClTitle").matches(Interact.SUGGEST_SEL)), "the clarify title field is wired to the suggestions");
  await p.click("#flClTitle"); await p.keyboard.press("End"); await p.keyboard.type(" @err"); await settle(p);
  ok(await p.isVisible("#qaTokens") && /@errands/.test(await p.textContent("#qaTokens")), "typing @ in the clarify title suggests contexts");
  await p.keyboard.press("Escape"); await settle(p); await p.keyboard.press("Escape"); await settle(p);
  await ev(() => { if (typeof closeModal === "function") closeModal(); }); await settle(p);

  /* ---------- 24: capture destination with Section and None ---------- */
  await ev(() => go("inbox")); await settle(p);
  const kitchen = await ev(() => Object.values(S.projects).find(x => x.name === "Refresh the kitchen").id);
  ok(await p.locator('#qaForm .qa-dest option[value="none"]').count() === 1, "the destination picker offers None");
  ok(await p.isHidden("#qaForm .qa-sec"), "the section picker stays hidden until a project is chosen");
  await p.selectOption("#qaForm .qa-dest", "p:" + kitchen); await settle(p);
  ok(await p.isVisible("#qaForm .qa-sec") && await p.locator("#qaForm .qa-sec option").count() === 4, "choosing a project with sections shows No section + its 3 sections");
  const buy = await ev(k => S.projects[k].sections[1].id, kitchen);
  await p.selectOption("#qaForm .qa-sec", buy); await settle(p);
  await p.fill("#qa", "Buy sandpaper"); await p.press("#qa", "Enter");
  ok(await until(p, ([k, s]) => { const t = all().find(x => x.title === "Buy sandpaper"); return t && t.projectId === k && t.sectionId === s; }, [kitchen, buy]), "the task lands in the chosen project and section");
  await ev(() => go("inbox")); await settle(p);
  await ev(() => { const st = S.ui.qaCap || (S.ui.qaCap = {}); st.dest = "none"; st.sec = ""; render(); }); await settle(p);
  await p.fill("#qa", "Loose idea #Refresh_the_kitchen"); await p.press("#qa", "Enter"); await settle(p);
  ok(await ev(() => { const t = all().find(x => /^Loose idea/.test(x.title)); return t && !t.projectId && !t.areaId && !t.sectionId; }), "None clears the destination explicitly: no Area and no project, even from the title");

  /* ---------- 64: Details shows the first description line ---------- */
  const nid = await ev(() => createTask({ title: "Notes row", status: "next", notes: "\n- **Call** the plumber first\nSecond line hidden" }).id);
  await ev(() => { lpSet("details:next", null); go("next"); }); await settle(p);
  const desc = p.locator(`#viewBody .row[data-id="${nid}"] .row-desc`);
  ok(await desc.count() === 1 && (await desc.innerHTML()).includes("<strong>Call</strong>") && !/Second line/.test(await desc.textContent()), "full Details: the row shows the first description line as Markdown, not the rest");
  await p.click('#viewHead [data-act="ltb-details"]'); await settle(p);
  ok(await p.locator(`#viewBody .row[data-id="${nid}"] .row-desc`).count() === 0, "compact Details hides the description line");
  await p.click('#viewHead [data-act="ltb-details"]'); await settle(p);

  /* ---------- 96: saved Focus filters as header chips, with project and priority ---------- */
  const news = await ev(() => Object.values(S.projects).find(x => x.name === "Launch the club newsletter").id);
  await ev(() => go("focus")); await settle(p);
  ok(await p.locator(".ff-hchip").count() === 0, "no header chips until a filter is saved");
  await p.click('[data-act="fpop"][data-v="focus"]'); await settle(p);
  ok(await p.locator(".fpop .fp-proj select").count() === 1 && await p.locator('.fpop [data-act="f-prio"]').count() >= 3, "the Focus filters include Project and Priority");
  await p.selectOption(".fpop .fp-proj select", news); await settle(p);
  await p.click('.fpop [data-act="f-prio"][data-v="3"]'); await settle(p);
  ok(await ev(() => S.ui.nextFilter.project) === news && await ev(() => S.ui.nextFilter.prio.includes(3)), "project and priority become filter criteria");
  ok(await ev(n => [...document.querySelectorAll("#viewBody .row[data-id]")].every(r => { const t = S.tasks[r.dataset.id]; return t.projectId === n && t.priority === 3; }), news), "Focus shows only tasks matching both");
  await p.fill('.fpop [data-form="ff-save"] input', "Newsletter P3"); await p.press('.fpop [data-form="ff-save"] input', "Enter"); await settle(p);
  await p.click('[data-act="fpop"][data-v="focus"]'); await settle(p); // close the popover
  const hchips = p.locator(".ff-head .ff-hchip");
  ok(await ev(() => !document.querySelector(".fpop")) && await hchips.count() === 2 && /Newsletter P3/.test(await p.textContent(".ff-head")), "saved filters show as chips in the header (All + the saved one)");
  await p.click('.ff-head [data-act="ff-all"]'); await settle(p);
  ok(await ev(() => !S.ui.nextFilter.project && !(S.ui.nextFilter.prio || []).length && !S.ui.focusSaved), "All clears the criteria");
  await p.click('.ff-head [data-act="ff-apply"]'); await settle(p);
  ok(await ev(n => S.ui.nextFilter.project === n && S.ui.nextFilter.prio.includes(3) && !!S.ui.focusSaved, news), "the header chip re-applies the saved project + priority filter");
  await p.click('.ff-head [data-act="ff-apply"]'); await settle(p);
  ok(await ev(() => !S.ui.focusSaved && !S.ui.nextFilter.project), "clicking the active chip again clears it");

  /* ---------- 99: Focus only is remembered on this device ---------- */
  await p.click('[data-act="focus-only"]'); await settle(p);
  ok(await ev(() => S.ui.focusOnly === true), "Focus only turns on");
  await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  await ev(() => go("focus")); await settle(p);
  ok(await ev(() => S.ui.focusOnly === true) && await p.locator('[data-act="focus-only"].on').count() === 1 && await p.locator("#viewBody .fo-fold").count() >= 1, "after a reload Focus only is still on and sections stay folded");
  await p.click('[data-act="focus-only"]'); await settle(p);
  ok(await ev(() => { try { return !JSON.parse(localStorage.getItem("trellis-layout-v1") || "{}").focusOnly; } catch (e) { return false; } }), "turning it off is remembered too");

  /* ---------- 118: reorder project sections (buttons + drag grip) ---------- */
  await ev(k => go("project-" + k), kitchen); await settle(p);
  const names = () => ev(k => S.projects[k].sections.map(s => s.title || s.name), kitchen);
  ok(JSON.stringify(await names()) === '["Plan","Buy","Paint"]', "sections start as Plan, Buy, Paint");
  ok(await p.locator('.pj-sec-h [data-act="pj-sec-move"][data-d="-1"]').first().isDisabled(), "the first section cannot move up");
  await p.click('.pj-sec-h [data-act="pj-sec-move"][data-d="1"] >> nth=0'); await settle(p);
  ok(JSON.stringify(await names()) === '["Buy","Plan","Paint"]', "Move down swaps the first two sections and saves the order");
  ok(await ev(() => /^Buy/.test(document.querySelector(".pj-sec-h").innerText.replace(/^\W+/, ""))), "the list redraws in the new order");
  await p.focus('.pj-sec-h >> nth=1 >> [data-act="pj-sec-move"][data-d="-1"]'); await p.keyboard.press("Enter"); await settle(p);
  ok(JSON.stringify(await names()) === '["Plan","Buy","Paint"]', "the keyboard Move up button works");
  const paint = await ev(k => S.projects[k].sections[2].id, kitchen);
  await synthDrag(`[data-sec-drag="${paint}"]`, ".pj-list .pj-sec", { yFrac: 0.1 }); await settle(p);
  ok(JSON.stringify(await names()) === '["Paint","Plan","Buy"]', "dragging a section's grip above the first section moves it to the top");

  /* ---------- 150: date quick picks include +2 and +3 days ---------- */
  await ev(i => { S.ui.dsec = { basic: true, scheduling: true }; openDrawer(i); }, tid); await settle(p);
  ok(await p.locator('#drawer [data-act="d-qdate"][data-f="due"][data-v="d2"]').count() === 1 && await p.locator('#drawer [data-act="d-qdate"][data-f="due"][data-v="d3"]').count() === 1, "due date offers +2 days and +3 days");
  await p.click('#drawer [data-act="d-qdate"][data-f="due"][data-v="d2"]'); await settle(p);
  ok(await ev(i => dateOf(S.tasks[i].due), tid) === await plus(2), "+2 days sets the due date two days out");
  await p.click('#drawer [data-act="d-qdate"][data-f="due"][data-v="d3"]'); await settle(p);
  ok(await ev(i => dateOf(S.tasks[i].due), tid) === await plus(3), "+3 days sets it three days out");
  await ev(() => closeDrawer()); await settle(p);

  /* ---------- 205: Board due-date quick filter ---------- */
  const od = await ev(() => createTask({ title: "Overdue card", status: "next", due: addDays(today(), -2) }).id);
  const td = await ev(() => createTask({ title: "Today card", status: "next", due: today() }).id);
  await ev(() => go("board")); await settle(p);
  await p.click('[data-act="fpop"][data-v="board"]'); await settle(p);
  ok(await p.locator('.fpop [data-act="f-due"]').count() === 4, "Board filters offer Overdue, Today, This week and No due date");
  await p.click('.fpop [data-act="f-due"][data-v="overdue"]'); await settle(p);
  const cards = () => p.$$eval("#viewBody .col:not([data-board-col='done']) [data-board-card]", e => e.map(x => x.dataset.boardCard));
  let shown = await cards();
  ok(shown.includes(od) && !shown.includes(td) && await ev(ids => ids.every(i => S.tasks[i].due && dateOf(S.tasks[i].due) < today()), shown), "Overdue shows only overdue cards");
  await p.click('.fpop [data-act="f-due"][data-v="today"]'); await settle(p);
  shown = await cards();
  ok(shown.includes(td) && !shown.includes(od), "Today shows only cards due today");
  await p.click('.fpop [data-act="f-due"][data-v="none"]'); await settle(p);
  ok(await ev(ids => ids.length > 0 && ids.every(i => !S.tasks[i].due), await cards()), "No due date shows undated cards");
  await p.click('.fpop [data-act="f-clear"]'); await settle(p);
  ok(await ev(() => !S.ui.boardFilter.due), "Clear removes the due filter");
  await p.click('[data-act="fpop"][data-v="board"]'); await settle(p);

  /* ---------- 204: manual card order without SortableJS; a status change resets it ---------- */
  ok(await ev(() => !window.Sortable), "SortableJS is absent (CDN blocked)");
  const col = await p.$$eval('[data-board-body="next"] [data-board-card]', e => e.map(x => x.dataset.boardCard));
  const last = col[col.length - 1];
  await synthDrag(`[data-board-card="${last}"]`, `[data-board-body="next"] [data-board-card="${col[0]}"]`, { yFrac: 0.1 }); await settle(p);
  const col2 = await p.$$eval('[data-board-body="next"] [data-board-card]', e => e.map(x => x.dataset.boardCard));
  ok(col2[0] === last && await ev(i => S.tasks[i].pos.board === 0, last), "dragging a card above the first one puts it first and saves its position");
  await synthDrag(`[data-board-card="${last}"]`, '[data-board-body="waiting"]', { yFrac: 0.95 });
  ok(await until(p, i => S.tasks[i].status === "waiting", last), "dropping on another column changes the status");
  const wcol = await p.$$eval('[data-board-body="waiting"] [data-board-card]', e => e.map(x => x.dataset.boardCard));
  ok(wcol[wcol.length - 1] === last && await ev(([i, k]) => S.tasks[i].pos.board === k, [last, wcol.length - 1]), "it is ordered where it was dropped in the new column");
  await ev(i => updateTask(i, { status: "next" }), last); await settle(p);
  ok(await ev(i => S.tasks[i].pos.board == null, last), "a status change elsewhere clears the card's manual position (Mindwtr)");

  /* ---------- 303: About shows the version, a feedback link and updates ---------- */
  await ev(() => go("settings/about")); await settle(p);
  const pkgVer = require("../../package.json").version;
  ok((await p.textContent("#viewBody .about-ver")).trim() === pkgVer && await ev(() => TRELLIS_VERSION) === pkgVer, "About shows the app version from package.json (" + pkgVer + ")");
  ok(await p.getAttribute("#viewBody a.about-issue", "href") === "https://github.com/walshd1/trellis/issues", "About links to Report a problem");
  ok(await p.locator('#viewBody a[href="https://github.com/walshd1/trellis/releases"]').count() === 1 && await p.locator('#viewBody [data-act="about-update"]').count() === 0, "on the page, updates link to the releases list");
  await ev(() => { window.TrellisPlatform = { env: () => ({ app: true, kind: "desktop" }), checkForUpdates: async () => ({ current: "2.0.0", latest: "9.1.0", newer: true, url: "https://github.com/walshd1/trellis/releases/tag/v9.1.0" }) }; renderBody(); }); await settle(p);
  ok(await p.locator('#viewBody [data-act="about-update"]').count() === 1, "native builds get a Check for updates button");
  await p.click('#viewBody [data-act="about-update"]'); await settle(p);
  ok(/Version 9\.1\.0 is available/.test(await p.textContent("#viewBody .about-upd")), "Check for updates reports a newer release");
  await ev(() => { delete window.TrellisPlatform; S.ui.fl.update = null; }); await settle(p);

  /* ---------- 319: long-press starts selection in lists, sets a start date in Focus; the menu stays on a button ---------- */
  const lp = (id) => ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"] .row-title`); const bb = r.getBoundingClientRect(); r.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch", clientX: bb.left + 5, clientY: bb.top + 5 })); }, id);
  const lpUp = () => ev(() => document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" })));
  await ev(() => { S.sel.clear(); go("next"); }); await settle(p);
  const nx = await p.$$eval("#viewBody .row[data-id]", e => e.map(x => x.dataset.id));
  await lp(nx[0]); await wait(650); await lpUp();
  ok(await ev(i => S.sel.size === 1 && S.sel.has(i), nx[0]) && await p.isVisible("#bulkbar .bulkbar") && await ev(() => document.getElementById("ctxMenu") ? document.getElementById("ctxMenu").hidden : true), "long-press in a list starts selecting (bulk bar, no menu)");
  await p.mouse.click(5, 5); await settle(p); // the click a browser sends after a long-press is swallowed
  await p.click(`#viewBody .row[data-id="${nx[1]}"] .row-title`); await settle(p);
  ok(await ev(i => S.sel.size === 2 && S.sel.has(i) && !S.openId, nx[1]), "then tapping another task adds it to the selection");
  await p.click('#bulkbar [data-act="bulk-clear"]'); await settle(p);
  const fid = await ev(() => { const t = createTask({ title: "Start me later", status: "next" }); return t.id; });
  await ev(() => go("focus")); await settle(p);
  await lp(fid); await wait(650); await lpUp();
  ok(await ev(() => !document.getElementById("ctxMenu").hidden && /Start date/.test(document.getElementById("ctxMenu").textContent) && !!document.querySelector('#ctxMenu [data-cm-date="start"]')), "long-press in Focus offers Today / Tomorrow / Next week / custom start dates");
  await p.mouse.click(5, 5); await settle(p);
  if (await ev(() => document.getElementById("ctxMenu").hidden)) { await lp(fid); await wait(650); await lpUp(); }
  await p.click(`#ctxMenu [data-cm="date"][data-v="start:${await plus(1)}"]`); await settle(p);
  ok(await ev(i => dateOf(S.tasks[i].start || ""), fid) === await plus(1) && await ev(i => !S.tasks[i].focused, fid), "Tomorrow sets the start date without starring the task");
  const dueToday = await ev(() => createTask({ title: "Due today now", status: "next", due: today() }).id);
  await ev(() => { Interact.closeMenu(); go("focus"); }); await settle(p);
  await ev(([i, x]) => Interact.longPress(i, x, x), [dueToday, 100]); await settle(p);
  ok(await ev(() => document.getElementById("ctxMenu").hidden && S.sel.size === 0), "a task due today gets no start-date menu");
  await ev(() => go("next")); await settle(p);
  await p.focus(`#viewBody .row[data-id="${nx[0]}"] .row-acts`); await p.keyboard.press("Enter"); await settle(p);
  ok(await ev(() => !document.getElementById("ctxMenu").hidden && !!document.querySelector('#ctxMenu [data-cm="panel"][data-v="project"]')), "the row's Actions button still opens the full task menu");
  await p.keyboard.press("Escape"); await settle(p);

  /* ---------- 114: drag a task row onto a sidebar project / context ---------- */
  await ev(() => { S.sel.clear(); go("inbox"); }); await settle(p);
  const inboxRow = await p.$eval("#viewBody .row[data-id]", e => e.dataset.id);
  ok(await p.getAttribute(`#viewBody .row[data-id="${inboxRow}"]`, "draggable") === "true", "Inbox rows are draggable with a mouse");
  await p.locator(`#viewBody .row[data-id="${inboxRow}"]`).dragTo(p.locator(`#side [data-proj-drag="${news}"]`));
  ok(await until(p, ([i, n]) => S.tasks[i].projectId === n, [inboxRow, news]), "dragging an Inbox row onto a sidebar project moves it there");
  await ev(() => S.lastUndo && S.lastUndo()); await settle(p);
  ok(await ev(i => !S.tasks[i].projectId, inboxRow), "the Moved toast's Undo puts it back");
  await ev(() => go("next")); await settle(p);
  const nextRow = await p.$eval("#viewBody .row[data-id]", e => e.dataset.id);
  const ctxName = await ev(i => allContexts().find(c => !S.tasks[i].contexts.includes(c)), nextRow);
  const hl = await ev(([i, c]) => { const s = document.querySelector(`#viewBody .row[data-id="${i}"]`); const dt = new DataTransfer();
    s.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
    const vis = getComputedStyle(document.querySelector(".nav-ctx-drops")).display !== "none";
    const d = document.querySelector(`#side [data-ctx-drop="${c}"]`); const r = d.getBoundingClientRect();
    d.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 5, clientY: r.top + 5 }));
    const lit = d.classList.contains("td-over");
    d.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); s.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
    return { vis, lit, after: getComputedStyle(document.querySelector(".nav-ctx-drops")).display };
  }, [nextRow, ctxName]); await settle(p);
  ok(hl.vis && hl.lit && hl.after === "none", "while dragging, sidebar contexts appear as drop targets and highlight under the pointer");
  ok(await ev(([i, c]) => S.tasks[i].contexts.includes(c), [nextRow, ctxName]), "dropping on a sidebar context adds that context");
  await ev(() => go("focus")); await settle(p);
  const focusRow = await p.$eval("#viewBody .row[data-id]", e => e.dataset.id);
  await synthDrag(`#viewBody .row[data-id="${focusRow}"]`, `#side [data-proj-drag="${kitchen}"]`);
  ok(await until(p, ([i, k]) => S.tasks[i].projectId === k, [focusRow, kitchen]), "Focus rows can be dropped on a sidebar project too");

  /* ---------- 120: project bars in the Gantt view and the cross-project Timeline ---------- */
  await ev(k => { const pr = S.projects[k]; pr.start = addDays(today(), -3); pr.due = addDays(today(), 20); saveProject(pr); }, kitchen);
  await ev(k => { const pr = S.projects[k]; const g = pr.views.find(v => v.kind === "gantt"); pr.viewId = g.id; saveProject(pr); go("project-" + k); }, kitchen); await settle(p);
  ok(await p.locator(`.pv-gantt .g-pbar[data-gpbar="${kitchen}"]`).count() === 1, "the project Gantt draws the project's own bar above its tasks");
  const w = await p.$eval(`.g-pbar[data-gpbar="${kitchen}"]`, e => parseFloat(e.style.width));
  ok(w === 24 * 30, "the bar spans start to due (24 days)");
  await ev(() => go("timeline")); await settle(p);
  ok(await p.locator(`#viewBody [data-tl] .g-pbar[data-gpbar="${kitchen}"]`).count() === 1 && await p.locator("#viewBody [data-tl] .g-today").count() === 1, "Timeline shows project bars and a today line");
  ok(await p.locator('#viewBody [data-tl] .g-bar[data-tlbar]').count() >= 1, "dated tasks appear as bars under their project");
  ok(await ev(() => { const w = document.querySelector("#viewBody [data-tl]"); return w.scrollLeft > 0; }), "Timeline opens scrolled to today");
  await p.click('[data-act="tl-zoom"][data-v="week"]'); await settle(p);
  ok(await p.locator('#viewBody [data-tl][data-zoom="week"]').count() === 1, "zoom switches to weeks");
  await p.click(`#viewBody [data-tl] .g-pname[data-route="project-${kitchen}"]`);
  ok(await until(p, k => S.route === "project-" + k, kitchen), "a project's name opens the project");
  ok(await ev(() => NAV_EXTRA.some(x => x.route === "timeline")), "Timeline is listed in the sidebar extras");

  /* ---------- layout at 400px (touch) ---------- */
  const m = await b.newPage({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  m.on("pageerror", e => errs.push(e.message));
  await m.route(/^https?:\/\//, r => r.abort());
  await m.goto(url + "#next"); await m.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await m.evaluate(() => ACT.examples()); await m.waitForTimeout(300);
  ok(await m.evaluate(() => { const b = document.querySelector("#viewBody .row[data-id] .row-acts"); return b && b.getBoundingClientRect().width > 4; }), "on touch the row's Actions button is visible");
  ok(await m.evaluate(() => !document.querySelector('#viewBody .row[draggable="true"][data-task-drag]')), "touch rows are not HTML5-draggable (long-press stays free)");
  for (const r of ["focus", "board", "timeline", "settings/about"]) { await m.evaluate(r => go(r), r); await m.waitForTimeout(200); ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `no horizontal page scroll at 400px (${r})`); }

  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close();
  console.log(`parity3 smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
