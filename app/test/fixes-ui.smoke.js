/* Round-2 audit UI fixes (fixes-ui.js (now js/core/url-scheme.js, js/projects/heading-actions.js, js/projects/project-pickers.js, js/review/reflection-card.js, js/settings/smart-nav-setting.js, js/tasks/drag-to-lists.js, js/tasks/task-menu.js) plus small edits in ui-base, ui-interact, mindwtr-gaps, platform).
   Test ids FX-xx are cited in the final report. Run: node app/test/fixes-ui.smoke.js */
"use strict";
const { browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ctx, ev, wait, ok, go }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const undo = p => p.evaluate(() => { if (S.lastUndo) { S.lastUndo(); S.lastUndo = null; return true; } const b = document.querySelector(".toast [data-act], .toast button"); if (b) { b.click(); return true; } return false; });
const dragTo = (p, srcSel, dstSel) => p.evaluate(([r, s]) => { const src = document.querySelector(r), dst = document.querySelector(s); if (!src || !dst) return "missing " + (!src ? r : s); const dt = new DataTransfer(); const rr = dst.getBoundingClientRect();
  src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
  for (const type of ["dragenter", "dragover", "drop"]) dst.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rr.left + 6, clientY: rr.top + 6 }));
  src.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt })); return "ok"; }, [srcSel, dstSel]);

(async () => {
  /* FX-01 Mindwtr 195: a bookmarked / reloaded route hash opens that view even with data (calendar, and late-registered routes) */
  await T("FX-01", async ({ p, ctx, ev, ok }) => {
    const p2 = await ctx.newPage(); await p2.route(/^https?:\/\//, r => r.abort());
    await p2.goto(APP + "#calendar-week-2026-11-23"); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready); await p2.waitForTimeout(400);
    ok(await p2.evaluate(() => S.route === "calendar-week-2026-11-23" && calMode() === "week" && calDay() === "2026-11-23"), "new tab opens Calendar week of Nov 23");
    await p2.goto(APP + "#calendar-schedule-2027-01-04"); await p2.waitForTimeout(400);
    ok(await p2.evaluate(() => calMode() === "schedule" && calDay() === "2027-01-04"), "schedule view URL");
    await p2.goto(APP + "#tomorrow"); await p2.reload(); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready);
    // the route comes from a later script: wait for it rather than a fixed pause (CI once read the view too early)
    const stayed = await p2.waitForFunction(() => S.route === "tomorrow" && /Tomorrow/.test(document.querySelector("#viewHead").textContent), null, { timeout: 8000 }).then(() => true, () => false);
    // what the page showed instead, when it fails (it has on a CI runner, with nothing to say whether the route or the heading was off)
    const saw = stayed ? "" : await p2.evaluate(() => JSON.stringify({ hash: location.hash, route: S.route, ready: S.ready, head: (document.querySelector("#viewHead") || {}).textContent, routeFn: typeof ROUTES !== "undefined" && typeof ROUTES.tomorrow })).catch(e => String(e));
    ok(stayed, "reloading #tomorrow (a route from a later script) stays there" + (saw ? ": " + saw : ""));
    // the cause it had under load: drawn while the library was still opening (S.ready false) and before the script that
    // adds the route, the head was empty and stayed so: its redraw key was the same with no route meta as with one that
    // has no headKey (js/core/ui-base.js headKeyOf)
    const late = await p2.evaluate(() => { const r0 = S.route; S.ready = false; S.route = "fx-late"; renderBody(); const empty = !/Late page/.test(document.querySelector("#viewHead").textContent);
      ROUTES.push(r => (r === "fx-late" ? { kind: "fx-late", title: "Late page" } : null)); S.ready = true; renderBody(); const ok = empty && /Late page/.test(document.querySelector("#viewHead").textContent); go(r0); return ok; });
    ok(late, "a route meta that arrives after the first draw puts its title in the head");
    void p; void ev;
  });

  // One week start for every view (calWeekStart): a Sunday start reached filters and quick add as Monday (`|| 1`), a
  // Saturday start reached the Planned view as Monday, and a stored number outside 0 / 1 / 6 was used as it stood by
  // reports and grids while the calendar fell back to Monday.
  await T("FX-20", async ({ ev, ok }) => {
    const wk = ws => ev(ws => { S.settings.weekStart = ws; return [calWeekStart(), calStartOfWeek("2026-12-09"), weekStartOf("2026-12-09"), QuickAdd.parseDate("next week", new Date(2026, 11, 9, 12), { weekStart: calWeekStart() })]; }, ws);
    ok(JSON.stringify(await wk(0)) === JSON.stringify([0, "2026-12-06", "2026-12-06", "2026-12-13"]), "Sunday start: calendar, reports and next week agree: " + JSON.stringify(await wk(0)));
    ok(JSON.stringify(await wk(6)) === JSON.stringify([6, "2026-12-05", "2026-12-05", "2026-12-12"]), "Saturday start: " + JSON.stringify(await wk(6)));
    ok(JSON.stringify(await wk(3)) === JSON.stringify([1, "2026-12-07", "2026-12-07", "2026-12-14"]), "a stored value outside Sunday / Monday / Saturday means Monday everywhere: " + JSON.stringify(await wk(3)));
    const ctx = await ev(() => { S.settings.weekStart = 0; const seen = []; const c = Filter.compile; Filter.compile = (q, o) => { seen.push(o.weekStart); return c(q, o); }; try { compileFilter("due: today"); } catch (e) { seen.push(String(e)); } Filter.compile = c; return seen; });
    ok(ctx.length === 1 && ctx[0] === 0, "a saved filter is compiled with the Sunday start (was Monday): " + JSON.stringify(ctx));
  });

  /* FX-02 Mindwtr A02: New project inline in right-click → Move to project, row ⋯ menu and the drawer Project picker */
  await T("FX-02", async ({ p, ev, wait, ok, go }) => {
    await go("next"); const id = await ev(() => document.querySelector("#viewBody .row[data-id]").dataset.id);
    await p.click(`#viewBody .row[data-id="${id}"]`, { button: "right" }); await wait();
    await p.click('#ctxMenu [data-cm="panel"][data-v="project"]'); await wait();
    const inp = p.locator("#ctxMenu .cm-newproj input"); ok(await inp.count() === 1, "Move to project panel has a New project field");
    await inp.fill("Gar"); await inp.press("Backspace"); ok(await inp.inputValue() === "Ga" && await ev(() => !!document.querySelector("#ctxMenu .cm-newproj")), "Backspace edits the name (does not go Back)");
    await inp.fill("Fresh inline project"); await inp.press("Enter");
    ok(await until(p, i => (S.projects[S.tasks[i].projectId] || {}).name === "Fresh inline project", id), "task moved into the new project");
    await undo(p); await wait(); ok(await ev(i => !Object.values(S.projects).some(x => x.name === "Fresh inline project" && !x.deletedAt) && (S.projects[S.tasks[i].projectId] || {}).name !== "Fresh inline project", id), "Undo removes the project and moves the task back");
    // row ⋯ menu
    await ev(i => { const r = document.querySelector(`#viewBody .row[data-id="${i}"]`); ACT["row-menu"](r, new MouseEvent("click"), { id: i }); }, id); await wait();
    await p.click('#ctxMenu [data-cm="panel"][data-v="project"]'); await wait();
    ok(await p.locator("#ctxMenu .cm-newproj input").count() === 1, "row ⋯ menu → Move to project has it too"); await p.keyboard.press("Escape");
    // drawer picker
    await ev(i => openDrawer(i), id); await wait();
    ok(await p.locator('#d-proj option[value="__fxnew"]').count() === 1, "drawer Project picker offers New project…");
    await p.selectOption("#d-proj", "__fxnew"); await wait();
    await p.fill("#fx-newproj", "Drawer project"); await p.press("#fx-newproj", "Enter"); await settle(p);
    ok(await ev(i => (S.projects[S.tasks[i].projectId] || {}).name === "Drawer project" && !!S.openId, id), "drawer creates the project and moves the task; drawer stays open");
  });

  /* FX-03 Mindwtr 61: context group headings fold, folds survive reload */
  await T("FX-03", async ({ p, ev, wait, ok, go }) => {
    await go("next"); await ev(() => { lpSet("group:next", "context"); render(); }); await wait();
    const tw = p.locator("#viewBody .group-h .twisty").first(); ok(await tw.count() === 1, "context headings have a fold control");
    const n0 = await ev(() => document.querySelectorAll("#viewBody .row[data-id]").length); await tw.click(); await wait();
    const n1 = await ev(() => document.querySelectorAll("#viewBody .row[data-id]").length); ok(n1 < n0, `folding hides the group's rows (${n0}→${n1})`);
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await go("next");
    ok(await ev(() => document.querySelectorAll("#viewBody .row[data-id]").length) === n1, "fold remembered after reload");
  });

  /* FX-04 Mindwtr 206: Timeline Escape cancels a drag; Status filter takes several statuses */
  await T("FX-04", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const k = createProject({ name: "TL" }); return { a: createTask({ title: "TL A", projectId: k.id, status: "next", start: "2026-11-17", due: "2026-11-20" }).id, b: createTask({ title: "TL B", projectId: k.id, status: "waiting", start: "2026-11-18", due: "2026-11-19" }).id, c: createTask({ title: "TL C", projectId: k.id, status: "someday", start: "2026-11-18", due: "2026-11-19" }).id }; });
    await ev(() => { S.settings.timeline = true; }); await go("timeline");
    const bb = await p.locator(`#viewBody [data-tlbar="${ids.a}"]`).boundingBox();
    await p.mouse.move(bb.x + 8, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 98, bb.y + bb.height / 2, { steps: 5 }); await p.keyboard.press("Escape"); await p.mouse.up(); await settle(p);
    ok(await ev(i => S.tasks[i].start === "2026-11-17" && S.tasks[i].due === "2026-11-20", ids.a), "Escape cancels the drag: dates unchanged");
    ok(await ev(i => { const b = document.querySelector(`#viewBody [data-tlbar="${i}"]`); return b && !b.classList.contains("dragging"); }, ids.a), "bar back in place");
    const rs = await p.locator(`#viewBody [data-tlbar="${ids.a}"] [data-tlrs]`).boundingBox();
    await p.mouse.move(rs.x + 2, rs.y + 3); await p.mouse.down(); await p.mouse.move(rs.x + 70, rs.y + 3, { steps: 5 }); await p.keyboard.press("Escape"); await p.mouse.up(); await settle(p);
    ok(await ev(i => S.tasks[i].due === "2026-11-20", ids.a), "Escape cancels a resize too");
    ok(await ev(() => document.querySelector('#viewBody [data-act-change="tl-status"]').multiple), "Status filter is a multi-select");
    await p.selectOption('#viewBody [data-act-change="tl-status"]', ["waiting", "someday"]); await settle(p);
    ok(await ev(o => !document.querySelector(`#viewBody [data-tlbar="${o.a}"]`) && !!document.querySelector(`#viewBody [data-tlbar="${o.b}"]`) && !!document.querySelector(`#viewBody [data-tlbar="${o.c}"]`), ids), "Waiting + Someday shows both, hides Next");
    await p.selectOption('#viewBody [data-act-change="tl-status"]', ""); await settle(p);
    ok(await ev(o => !!document.querySelector(`#viewBody [data-tlbar="${o.a}"]`), ids), "All open clears the filter");
  });

  /* FX-05 Mindwtr 124: Convert to section — choose the name, review the task count, then confirm */
  await T("FX-05", async ({ p, ev, wait, ok, go }) => {
    const r0 = await ev(() => { const dest = createProject({ name: "House" }); const src = createProject({ name: "Paint plan" }); const ids = ["Buy primer", "Tape edges", "Pick colour"].map(t => createTask({ title: t, projectId: src.id, status: "next" }).id); completeTask(ids[2]); return { dest: dest.id, src: src.id, ids }; });
    await go("project-" + r0.src); await ev(() => ACT["pj-to-section"]()); await wait();
    ok(await p.locator('#modalWrap input[name="section"]').inputValue() === "Paint plan", "section name field, prefilled with the project name");
    await p.selectOption('#modalWrap select[name="dest"]', r0.dest); await wait();
    ok(/3 tasks \(1 completed\).*House/.test(await p.textContent("#modalWrap .mg-tosec-review")), "review line: 3 tasks (1 completed) into House");
    await p.fill('#modalWrap input[name="section"]', "Painting"); await wait();
    ok(/“Painting”/.test(await p.textContent("#modalWrap .mg-tosec-review")), "review follows the typed name");
    await p.click("#modalWrap button.primary"); await settle(p);
    ok(await ev(o => { const s = (S.projects[o.dest].sections || []).find(x => x.title === "Painting"); return !!s && o.ids.every(i => S.tasks[i].sectionId === s.id); }, r0), "tasks moved into section “Painting”");
  });

  /* FX-06 Sidebar drops: Calendar (task in hand), Today, Tomorrow, Upcoming (date picker) */
  await T("FX-06", async ({ p, ev, wait, ok, go }) => {
    const id = await ev(() => createTask({ title: "Drop probe", status: "inbox" }).id);
    await go("inbox"); ok(await dragTo(p, `#viewBody .row[data-id="${id}"]`, '#side .nav[data-route="today"]') === "ok", "dragged onto Today");
    ok(await until(p, i => S.tasks[i].planned === "2026-11-16" && S.tasks[i].status === "next", id), "Today: planned today, out of the Inbox");
    await undo(p); await wait(); ok(await ev(i => !S.tasks[i].planned && S.tasks[i].status === "inbox", id), "Undo restores");
    await go("inbox"); await dragTo(p, `#viewBody .row[data-id="${id}"]`, '#side .nav[data-route="tomorrow"]');
    ok(await until(p, i => S.tasks[i].planned === "2026-11-17", id), "Tomorrow: planned tomorrow");
    await go("next"); await dragTo(p, `#viewBody .row[data-id="${id}"]`, '#side .nav[data-route="upcoming"]'); await settle(p);
    ok(await p.locator('#modalWrap [data-form="fx-up-pick"] input[type="date"]').count() === 1, "Upcoming: a date picker opens");
    await p.fill('#modalWrap input[name="d"]', "2026-11-25"); await p.click("#modalWrap button.primary");
    ok(await until(p, i => S.tasks[i].planned === "2026-11-25", id), "picked day becomes the planned day");
    await go("next"); await dragTo(p, `#viewBody .row[data-id="${id}"]`, '#side .nav[data-route="calendar"]');
    ok(await until(p, () => /^calendar-(day|week)-2026-11-16$/.test(S.route)), "Calendar: opens today in a time-grid view (" + await ev(() => S.route) + ")");
    ok(await p.locator(`#viewBody .fx-hand [data-cal-plan="${id}"]`).count() === 1, "the task is in hand");
    const c2 = await p.locator('#viewBody [data-cal-col="2026-11-16"]').boundingBox(); const sc = await p.locator("#calScroll").boundingBox();
    const y = Math.max(sc.y, c2.y) + Math.min(sc.height, 300) / 2;
    await p.mouse.click(c2.x + 20, y);
    ok(await until(p, i => /^2026-11-16T\d\d:\d\d$/.test(S.tasks[i].start || ""), id), "clicking a time schedules it (" + await ev(i => S.tasks[i].start, id) + ")");
    ok(await until(p, () => !document.querySelector("#viewBody .fx-hand")), "hand is empty afterwards");
  });

  /* FX-07 Mindwtr 178: reflection card preview, styles, 140 characters, no task count */
  await T("FX-07", async ({ p, ev, wait, ok }) => {
    const reached = await ev(async () => { go("review"); await new Promise(r => setTimeout(r, 200)); let g = 0; while (!document.querySelector("#flReflect") && g++ < 20) { const b = [...document.querySelectorAll("#viewBody button, #modalWrap button")].find(b => /^(Next|Continue|Start|Skip)/i.test(b.textContent.trim())); if (!b) break; b.click(); await new Promise(r => setTimeout(r, 120)); } return !!document.querySelector("#flReflect"); });
    ok(reached, "final review step reached");
    ok(await p.locator(".fx-card .fx-card-img").count() === 1 && await p.locator('.fx-card [data-act="fx-card-style"]').count() === 3, "preview image and three styles (Reflection / Minimal / Ripple)");
    await p.fill("#flReflect", "x".repeat(200)); await wait(250);
    ok(await ev(() => document.querySelector("#flReflect").value.length) === 140 && /140\/140/.test(await p.textContent(".fx-card-n")), "note capped at 140 characters with a counter");
    const src0 = await ev(() => document.querySelector(".fx-card-img").src);
    await p.click('.fx-card [data-act="fx-card-style"][data-v="ripple"]'); await wait(200);
    ok(await ev(s => document.querySelector(".fx-card-img").src !== s && lpGet("cardStyle") === "ripple", src0), "changing the style redraws the preview and is remembered");
    const dl = p.waitForEvent("download", { timeout: 5000 }); await p.click('[data-act="rv-share-card"]'); const d = await dl;
    ok(/\.png$/.test(d.suggestedFilename()), "saving produces the PNG");
    const words = await ev(() => { const calls = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { calls.push(String(t)); return o.apply(this, arguments); }; ["reflection", "minimal", "ripple"].forEach(s => FixesUI.drawCard(s, "Calm week", 200)); CanvasRenderingContext2D.prototype.fillText = o; return calls.join(" | "); });
    ok(!/complet|\btasks?\b/i.test(words) && /Calm week/.test(words), "card text has the note but no task counts: " + words.slice(0, 120));
  });

  /* FX-08 Sidebar: smart lists sit in the open Smart lists group; Settings → Sidebar lists moves them */
  await T("FX-08", async ({ p, ev, wait, ok, go }) => {
    ok(await ev(() => !document.querySelector('#side [data-nav-group="smart"] .nav-items').hidden && ["today", "tomorrow", "upcoming", "myday", "important", "planned", "all", "forecast", "outline"].every(r => document.querySelector(`#side [data-nav-group="smart"] [data-route="${r}"]`))), "smart lists visible by default");
    await p.click('#side [data-act="nav-fold"][data-v="smart"]');
    // the fold is stored on click: reload only once it is (after a fixed wait it was sometimes not, in CI's WebKit job)
    ok(await until(p, () => lpGet("navFolded", {}).smart === true), "the fold is stored");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
    ok(await until(p, () => document.querySelector('#side [data-nav-group="smart"] .nav-items').hidden), "collapse state remembered");
    await p.click('#side [data-act="nav-fold"][data-v="smart"]'); await wait();
    await go("settings/appearance"); await p.locator('[data-act-change="fx-smart-nav"][data-v="forecast"]').uncheck(); await wait();
    ok(await ev(() => !document.querySelector('#side [data-nav-group="smart"] [data-route="forecast"]') && !!document.querySelector('#side [data-nav-group="extras"] [data-route="forecast"]')), "unticked list moves to Extras");
  });

  /* FX-09 Things URL scheme: update needs the token, show, json, add with Things parameters (web ?link= too); json and add
     need a paired link provider (js/core/link-providers.js; test/link-providers.test.js covers the pairing) */
  await T("FX-09", async ({ p, ctx, ev, wait, ok }) => {
    const id = await ev(() => createTask({ title: "URL target", status: "next" }).id);
    await ev(i => trellisOpenLink(`trellis://update?id=${i}&title=Renamed`), id); await wait();
    ok(await ev(i => S.tasks[i].title === "URL target", id), "update without the token is refused");
    await ev(() => ACT["fx-url-new"]()); const tok = await ev(() => S.settings.urlToken); ok(/^[0-9a-f]{24}$/.test(tok), "token created in Settings");
    await ev(([i, t]) => trellisOpenLink(`trellis://update?id=${i}&auth-token=${t}&title=Renamed&when=tomorrow&deadline=2026-12-01&add-tags=errand&append-notes=more`), [id, tok]);
    ok(await until(p, i => { const t = S.tasks[i]; return t.title === "Renamed" && t.planned === "2026-11-17" && t.due === "2026-12-01" && t.tags.includes("errand") && /more/.test(t.notes); }, id), "update with the token changes title, when, deadline, tags, notes");
    await ev(([i, t]) => trellisOpenLink(`trellis://update?id=${i}&auth-token=${t}&completed=true`), [id, tok]);
    ok(await until(p, i => isDoneStatus(S.tasks[i]), id), "update completed=true completes it");
    await ev(() => trellisOpenLink("trellis://show?id=upcoming")); ok(await until(p, () => S.route === "upcoming"), "show?id=upcoming opens Upcoming");
    await ev(() => trellisOpenLink("trellis://show?id=logbook")); ok(await until(p, () => S.route === "history"), "show?id=logbook opens History");
    const pid = await ev(() => Object.values(S.projects).find(x => !x.deletedAt).id);
    await ev(i => trellisOpenLink("trellis://show?id=" + i), pid); ok(await until(p, i => S.route === "project-" + i, pid), "show?id=<project> opens the project");
    const data = JSON.stringify([{ type: "project", attributes: { title: "Trip", items: [{ type: "to-do", attributes: { title: "Book hotel", when: "today" } }, { type: "heading", attributes: { title: "Packing" } }, { type: "to-do", attributes: { title: "Pack socks", "checklist-items": [{ type: "checklist-item", attributes: { title: "Wool" } }] } }] } }, { type: "to-do", attributes: { title: "Loose one", tags: ["home"] } }]);
    await ev(d => trellisOpenLink("trellis://json?data=" + encodeURIComponent(d)), data); await wait();
    ok(await ev(() => !Object.values(S.projects).some(x => x.name === "Trip")), "json without a provider token is refused");
    const lpTok = await ev(async () => { await lzJS("core/link-providers"); return (await LinkProviders.pair("Test", { mode: "silent" })).token; });
    await ev(([d, k]) => { trellisOpenLink("trellis://json?data=" + encodeURIComponent(d) + "&token=" + k); return FixesUI.lastLink; }, [data, lpTok]); await wait();
    const r = await ev(() => { const p = Object.values(S.projects).find(x => x.name === "Trip"); const ts = all().filter(t => t.projectId === p.id); const sec = (p.sections || []).find(s => s.title === "Packing"); const socks = ts.find(t => t.title === "Pack socks"); return { n: ts.length, sec: !!sec && socks.sectionId === sec.id, steps: socks.steps.map(s => s.text), hotel: ts.find(t => t.title === "Book hotel").planned, loose: (all().find(t => t.title === "Loose one") || {}).tags }; });
    ok(r.n === 2 && r.sec && r.steps[0] === "Wool" && r.hotel === "2026-11-16" && r.loose[0] === "home", "json creates a project with a heading, to-dos, checklist and a loose to-do " + JSON.stringify(r));
    await ev(k => { trellisOpenLink("trellis://add?title=Milk&when=tomorrow&list=Trip&tags=shop&token=" + k); return FixesUI.lastLink; }, lpTok);
    ok(await until(p, () => { const t = all().find(x => x.title === "Milk"); return t && t.planned === "2026-11-17" && S.projects[t.projectId].name === "Trip" && t.tags.includes("shop"); }), "add with when / list / tags");
    const p2 = await ctx.newPage(); await p2.route(/^https?:\/\//, r => r.abort());
    await p2.goto(APP + "?link=" + encodeURIComponent(`trellis://update?id=${id}&auth-token=${tok}&title=From web`) + "#inbox"); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready); await p2.waitForTimeout(600);
    ok(await p2.evaluate(i => S.tasks[i].title === "From web" && !/link=/.test(location.search), id), "web page runs ?link= on load and clears it from the address");
  });

  /* FX-10 Todoist 41: Upcoming shows empty days as drop targets; dropping an undated task plans it */
  await T("FX-10", async ({ p, ev, wait, ok, go }) => {
    await go("upcoming");
    const days = await ev(() => [...document.querySelectorAll("#viewBody .group[data-tt-day]")].map(g => g.dataset.ttDay));
    ok(days.length >= 8 && days[0] === "2026-11-16" && days.includes("2026-11-23"), "every day of the range is shown (" + days.length + ")");
    ok(/Wed, Nov 18/.test(await p.textContent("#viewBody")), "an empty day is listed");
    const id = await ev(() => createTask({ title: "Undated drop", status: "next" }).id);
    await go("upcoming");
    const r = await ev(i => { const dt = new DataTransfer(); dt.setData("application/x-trellis-task", i); dt.setData("text/plain", i); const g = document.querySelector('#viewBody .group[data-tt-day="2026-11-19"]'); g.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt })); g.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); return S.tasks[i].planned; }, id);
    ok(r === "2026-11-19", "dropping an undated task on Thu plans it there (" + r + ")");
  });

  /* FX-11 Todoist 136: Add task above / below from the task menu */
  await T("FX-11", async ({ p, ev, wait, ok, go }) => {
    const r0 = await ev(() => { const k = createProject({ name: "Order test" }); const ids = ["One", "Two", "Three"].map((t, i) => createTask({ title: t, projectId: k.id, status: "next", order: i }).id); return { k: k.id, ids }; });
    await go("project-" + r0.k);
    await p.click(`#viewBody .row[data-id="${r0.ids[1]}"]`, { button: "right" }); await wait();
    const items = await ev(() => [...document.querySelectorAll("#ctxMenu button")].map(b => b.textContent.trim()));
    ok(items.includes("Add task above") && items.includes("Add task below"), "menu offers Add task above / below");
    await p.click('#ctxMenu [data-cm="fx-add-above"]'); await wait();
    ok(await p.locator("#viewBody .fx-ins input").count() === 1, "an inline field opens above the row");
    await p.fill("#viewBody .fx-ins input", "One and a half"); await p.press("#viewBody .fx-ins input", "Enter"); await settle(p);
    await p.click(`#viewBody .row[data-id="${r0.ids[1]}"]`, { button: "right" }); await wait(); await p.click('#ctxMenu [data-cm="fx-add-below"]'); await wait();
    await p.fill("#viewBody .fx-ins input", "Two and a half"); await p.press("#viewBody .fx-ins input", "Enter"); await settle(p);
    const order = await ev(k => all().filter(t => t.projectId === k).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9)).map(t => t.title), r0.k);
    ok(JSON.stringify(order) === JSON.stringify(["One", "One and a half", "Two", "Two and a half", "Three"]), "new tasks land above / below: " + order.join(", "));
  });

  /* FX-12 Things: heading actions (archive, convert to project) and Quick Move (M) */
  await T("FX-12", async ({ p, ev, wait, ok, go }) => {
    const r0 = await ev(() => { const k = createProject({ name: "Garage" }); k.sections = [{ id: "hA", title: "Clean" }, { id: "hB", title: "Shelves" }]; saveProject(k); const a = createTask({ title: "Sweep", projectId: k.id, sectionId: "hA", status: "next" }).id; const b = createTask({ title: "Bin run", projectId: k.id, sectionId: "hA", status: "next" }).id; completeTask(b); const c = createTask({ title: "Buy brackets", projectId: k.id, sectionId: "hB", status: "next" }).id; const d = createTask({ title: "Drill", projectId: k.id, sectionId: "hB", status: "next" }).id; return { k: k.id, a, b, c, d }; });
    await go("project-" + r0.k);
    ok(await p.locator('#viewBody [data-act="pj-sec-archive"]').count() === 2 && await p.locator('#viewBody [data-act="pj-sec-to-proj"]').count() === 2, "each heading has Archive and Convert to project");
    await p.click('#viewBody [data-act="pj-sec-archive"][data-v="hA"]'); await wait();
    ok(/1 of its 2 to-dos are still open/.test(await p.textContent("#modalWrap")), "archive warns about open to-dos");
    await p.click('#modalWrap [data-act="fx-sec-archive-go"]'); await settle(p);
    ok(await ev(o => !S.projects[o.k].sections.some(s => s.id === "hA") && S.tasks[o.a].status === "archived" && S.tasks[o.b].status === "archived" && (S.projects[o.k].archivedSections || []).some(s => s.title === "Clean"), r0), "heading and its to-dos go to the Logbook");
    await undo(p); await wait(); ok(await ev(o => S.projects[o.k].sections.some(s => s.id === "hA") && !isDoneStatus(S.tasks[o.a]), r0), "Undo brings the heading back");
    await go("project-" + r0.k); await p.click('#viewBody [data-act="pj-sec-to-proj"][data-v="hB"]'); await settle(p);
    ok(await ev(o => { const np = Object.values(S.projects).find(x => x.name === "Shelves" && !x.deletedAt); return np && S.tasks[o.c].projectId === np.id && S.tasks[o.d].projectId === np.id && !S.tasks[o.c].sectionId && !S.projects[o.k].sections.some(s => s.id === "hB"); }, r0), "Convert to project moves the heading's to-dos into a new project");
    // Quick Move
    const id = await ev(() => createTask({ title: "Move with keys", status: "next" }).id); await go("next"); await ev(() => document.activeElement && document.activeElement.blur());
    let hit = null; for (let i = 0; i < 30 && hit !== "Move with keys"; i++) { await p.keyboard.press("ArrowDown"); await settle(p); hit = await ev(() => kbTask() ? kbTask().title : null); }
    await p.keyboard.press("m"); await settle(p);
    ok(await p.locator("#modalWrap .fx-qm-q").count() === 1, "M opens the Quick Move picker");
    await p.fill("#modalWrap .fx-qm-q", "gar"); await settle(p); await p.keyboard.press("Enter");
    ok(await until(p, ([i, k]) => S.tasks[i].projectId === k, [id, r0.k]), "typing a project name + Enter moves the task there");
    await ev(() => { S.settings.keyPreset = "things"; saveSettings(); }); await go("next"); await ev(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("ArrowDown"); await settle(p); await p.keyboard.press("Alt+Shift+M"); await settle(p);
    ok(await p.locator("#modalWrap .fx-qm-q").count() === 1, "Things preset: Alt+Shift+M opens it");
  });

  console.log(fails.length ? `\n${fails.length} failed, ${n} checks passed` : `\nfixes-ui: all ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
