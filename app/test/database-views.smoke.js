/* AppFlowy package C: user-defined properties and database views (js/projects/database.js). Test ids AFD-xx are cited in
   docs/benchmarks/FULL-APPFLOWY.md. Run: node app/test/database-views.smoke.js */
"use strict";
const { browserType: chromium, until, settle, poll, saveShot } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 900 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    await p.evaluate(() => Lazy.load("ai")); // the AI field types (js/ai/ai-writer.js, the idle-loaded "ai" group) are in before the checks, as at start-up before
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await fn({ p, ev, ok, wait, go });
    if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { const m = e.message + (errs.length && !/page errors/.test(e.message) ? " | page errors: " + errs.join(" | ") : ""); fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); }
  finally { await ctx.close(); }
};
/* a project with four tasks and a set of properties; returns ids */
const setup = (h, extra = {}) => h.ev(extra => {
  const p = createProject({ name: "Renovation" });
  const A = AFDB.addField(S.projects[p.id], "Room", "select"), B = AFDB.addField(S.projects[p.id], "Budget", "number"), C = AFDB.addField(S.projects[p.id], "Approved", "checkbox"), D = AFDB.addField(S.projects[p.id], "Labels", "multi"), E = AFDB.addField(S.projects[p.id], "Site", "url"), F = AFDB.addField(S.projects[p.id], "Inspect", "date");
  const pr = S.projects[p.id]; const f = id => pr.fields.find(x => x.id === id);
  f(A.id).options = [{ id: "o1", name: "Kitchen", color: "#2a78d6" }, { id: "o2", name: "Bath", color: "#eb6834" }];
  f(D.id).options = [{ id: "m1", name: "urgent", color: "#e34948" }, { id: "m2", name: "diy", color: "#1baf7a" }];
  saveProject(pr);
  const mk = (title, cf, more) => createTask(Object.assign({ title, projectId: p.id, status: "next", cf }, more || {})).id;
  const ids = {
    paint: mk("Paint walls", { [A.id]: "o1", [B.id]: 1200, [C.id]: true, [D.id]: ["m1", "m2"], [F.id]: "2026-11-20" }, { priority: 3 }),
    tiles: mk("Buy tiles", { [A.id]: "o2", [B.id]: 300.5, [D.id]: ["m2"], [E.id]: "https://example.org/tiles" }, { priority: 1 }),
    call: mk("Call electrician", { [A.id]: "o1", [B.id]: 80 }),
    measure: mk("Measure kitchen", {}),
  };
  return { pid: p.id, room: A.id, budget: B.id, ok: C.id, labels: D.id, site: E.id, insp: F.id, ids };
}, extra);
const addView = (h, pid, kind, title) => h.ev(([pid, kind, title]) => { const p = S.projects[pid]; const v = ProjectUI.makeView(title, kind, ""); p.views.push(v); p.viewId = v.id; saveProject(p); return v.id; }, [pid, kind, title]);
const view = (h, pid, vid) => h.ev(([pid, vid]) => JSON.parse(JSON.stringify(S.projects[pid].views.find(v => v.id === vid))), [pid, vid]);
const cellText = (h, id, key) => h.ev(([id, key]) => { const td = document.querySelector(`#viewBody td[data-r="${id}"][data-c="${key}"]`); return td ? td.textContent.trim() : null; }, [id, key]);

(async () => {
  browser = await chromium.launch();

  /* AFD-01 (rows 113, 114, 95, 96, 98, 102, 106): property manager — add every type, rename, icon, duplicate, delete; the type registry */
  await T("AFD-01", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const types = await ev(() => Object.keys(PROP_TYPES));
    ok(["text", "number", "select", "multi", "date", "daterange", "checkbox", "url", "checklist", "person", "relation", "files", "created", "modified", "rollup"].every(k => types.includes(k)), "PROP_TYPES registry has every type: " + types.join(","));
    ok(await ev(() => typeof PROP_TYPES === "object" && window.PROP_TYPES === PROP_TYPES && typeof AFDB.registerType === "function"), "global PROP_TYPES + AFDB.registerType for js/ai/ai-writer.js");
    await go("project-" + s.pid); await ev(() => ACT["afd-pm-open"]({ dataset: { v: S.route.slice(8) } })); await settle(p);
    ok(await p.$("#modalWrap [data-afd-pm]") !== null, "Properties dialog opens from the project");
    await p.fill('#modalWrap [data-form="afd-pm-add"] [name=n]', "Notes 2"); await p.selectOption('#modalWrap [data-form="afd-pm-add"] [name=type]', "text"); await p.click('#modalWrap [data-form="afd-pm-add"] button.primary'); await settle(p);
    const f2 = await ev(pid => S.projects[pid].fields.find(f => f.name === "Notes 2"), s.pid);
    ok(f2 && f2.type === "text", "added a Text property through the form");
    await p.fill(`#modalWrap [data-act-change="afd-pm-name"][data-x="${f2.id}"]`, "Remarks"); await p.press(`#modalWrap [data-act-change="afd-pm-name"][data-x="${f2.id}"]`, "Tab");
    ok(await until(p, ([pid, id]) => S.projects[pid].fields.find(f => f.id === id).name === "Remarks", [s.pid, f2.id]), "renamed the property");
    await p.fill(`#modalWrap [data-act-change="afd-pm-icon"][data-x="${f2.id}"]`, "📝"); await p.press(`#modalWrap [data-act-change="afd-pm-icon"][data-x="${f2.id}"]`, "Tab");
    ok(await until(p, ([pid, id]) => S.projects[pid].fields.find(f => f.id === id).icon === "📝", [s.pid, f2.id]), "property icon set");
    await p.click(`#modalWrap [data-act="afd-pm-dup"][data-x="${s.budget}"]`); await settle(p);
    const dup = await ev(pid => S.projects[pid].fields.find(f => f.name === "Budget (copy)"), s.pid);
    ok(dup && dup.type === "number" && await ev(([id, f]) => S.tasks[id].cf[f] === 1200, [s.ids.paint, dup.id]), "duplicated a property with its values");
    await p.click(`#modalWrap [data-act="afd-pm-del"][data-x="${dup.id}"]`); await settle(p);
    await p.click(`#modalWrap [data-act="afd-pm-del"][data-x="${dup.id}"]`); await settle(p);
    ok(await ev(([pid, id, t]) => !S.projects[pid].fields.some(f => f.id === id) && !(id in (S.tasks[t].cf || {})), [s.pid, dup.id, s.ids.paint]), "deleted a property (second click confirms) and its values");
    // every type can be added
    const made = await ev(pid => ["daterange", "checklist", "person", "relation", "files", "created", "modified", "rollup"].map(t => AFDB.addField(S.projects[pid], "P " + t, t).type), s.pid);
    ok(made.length === 8, "added date range, checklist, person, relation, files, created, modified, rollup");
  });

  /* AFD-02 (row 113): changing a type converts values */
  await T("AFD-02", async h => {
    const { ok, ev } = h; const s = await setup(h);
    const r = await ev(s => {
      const p = S.projects[s.pid]; const f = id => p.fields.find(x => x.id === id); const cf = (t, id) => (S.tasks[s.ids[t]].cf || {})[id];
      const out = {};
      AFDB.convertField(p, f(s.budget), "text"); out.numToText = [cf("paint", s.budget), cf("tiles", s.budget)];
      AFDB.convertField(p, f(s.budget), "number"); out.textToNum = [cf("paint", s.budget), cf("tiles", s.budget)];
      AFDB.convertField(p, f(s.room), "text"); out.selToText = cf("paint", s.room);
      AFDB.convertField(p, f(s.room), "multi"); out.textToMulti = (cf("paint", s.room) || []).map(id => f(s.room).options.find(o => o.id === id).name);
      AFDB.convertField(p, f(s.labels), "select"); out.multiToSel = f(s.labels).options.find(o => o.id === cf("tiles", s.labels)).name;
      AFDB.convertField(p, f(s.ok), "text"); out.cbToText = cf("paint", s.ok);
      AFDB.convertField(p, f(s.ok), "checkbox"); out.textToCb = [cf("paint", s.ok), cf("tiles", s.ok)];
      AFDB.convertField(p, f(s.insp), "text"); AFDB.convertField(p, f(s.insp), "date"); out.dateRound = cf("paint", s.insp);
      AFDB.convertField(p, f(s.budget), "checkbox"); out.numToCb = [cf("paint", s.budget), cf("measure", s.budget)];
      const tx = AFDB.addField(p, "Steps", "text"); updateTask(s.ids.paint, { cf: Object.assign({}, S.tasks[s.ids.paint].cf, { [tx.id]: "sand, prime; paint" }) });
      AFDB.convertField(p, f(tx.id), "checklist"); out.checklist = (cf("paint", tx.id) || []).map(i => i.text);
      return out;
    }, s);
    ok(r.numToText[0] === "1200" && r.numToText[1] === "300.5", "number → text keeps the digits: " + r.numToText);
    ok(r.textToNum[0] === 1200 && r.textToNum[1] === 300.5, "text → number parses back: " + r.textToNum);
    ok(r.selToText === "Kitchen", "select → text keeps the option name");
    ok(r.textToMulti.join() === "Kitchen", "text → multi-select creates options from the text");
    ok(r.multiToSel === "diy", "multi-select → select keeps the first matching option");
    ok(r.cbToText === "Yes" && r.textToCb[0] === true && r.textToCb[1] === undefined, "checkbox ↔ text");
    ok(r.dateRound === "2026-11-20", "date → text → date round trip");
    ok(r.numToCb[0] === true && r.numToCb[1] === undefined, "number → checkbox: non-zero is checked");
    ok(r.checklist.join("|") === "sand|prime|paint", "text → checklist splits items: " + r.checklist);
  });

  /* AFD-03 (rows 63, 66): grid shows property columns, edits cells in place with the keyboard, reorders, resizes and hides columns per view */
  await T("AFD-03", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const vid = await addView(h, s.pid, "table", "Grid"); await go("project-" + s.pid);
    const th = await ev(() => [...document.querySelectorAll("#viewBody table.tb th[data-afd-col]")].map(x => x.textContent.trim()));
    ok(["Room", "Budget", "Approved", "Labels"].every(n => th.some(x => x.includes(n))), "new properties appear as grid columns: " + th.join(" | "));
    ok(await cellText(h, s.ids.paint, "cf:" + s.budget) === "1200" && /Kitchen/.test(await cellText(h, s.ids.paint, "cf:" + s.room)), "cells render values");
    // click a title cell: edits in place (no drawer)
    await p.click(`#viewBody td[data-r="${s.ids.measure}"][data-c="title"]`); await settle(p);
    ok(await ev(() => { const a = document.activeElement; return !!a && a.matches("[data-afd-editor]") && !S.openId; }), "clicking a cell edits it in the grid instead of opening the row");
    await p.keyboard.press("Control+A"); await p.keyboard.type("Measure whole kitchen"); await p.keyboard.press("Tab");
    ok(await until(p, id => S.tasks[id].title === "Measure whole kitchen", s.ids.measure), "Tab commits the edit");
    const cur = await ev(() => { const a = document.activeElement; return a && a.dataset ? a.dataset.c : null; });
    ok(cur === "priority", "cursor moved to the next column: " + cur);
    // keyboard navigation to Budget, type to edit, Enter commits and moves down
    const order = await ev(() => [...document.querySelectorAll("#viewBody thead th[data-afd-col]")].map(x => x.dataset.afdCol));
    const steps = order.indexOf("cf:" + s.budget) - order.indexOf("priority");
    for (let i = 0; i < steps; i++) await p.keyboard.press("ArrowRight");
    await p.keyboard.type("4"); await p.keyboard.type("5"); await p.keyboard.press("Enter");
    ok(await until(p, ([id, f]) => S.tasks[id].cf[f] === 45, [s.ids.measure, s.budget]), "typing in a focused cell starts editing; Enter saves the number");
    // select cell
    await p.click(`#viewBody td[data-r="${s.ids.measure}"][data-c="cf:${s.room}"]`); await settle(p);
    await p.selectOption(`#viewBody td[data-r="${s.ids.measure}"] select[data-afd-editor]`, "o2");
    ok(await until(p, ([id, f]) => S.tasks[id].cf[f] === "o2", [s.ids.measure, s.room]), "select cell edited with its option list");
    // checkbox cell toggles on click
    await p.click(`#viewBody td[data-r="${s.ids.measure}"][data-c="cf:${s.ok}"]`);
    ok(await until(p, ([id, f]) => S.tasks[id].cf[f] === true, [s.ids.measure, s.ok]), "checkbox cell toggles");
    // Escape cancels
    await p.click(`#viewBody td[data-r="${s.ids.call}"][data-c="title"]`); await settle(p); await p.keyboard.type("zzz"); await p.keyboard.press("Escape"); await settle(p);
    ok(await ev(id => S.tasks[id].title === "Call electrician" && !!S.tasks[id], s.ids.call), "Escape cancels an edit");
    // multi-select opens a pop-up editor
    await p.click(`#viewBody td[data-r="${s.ids.call}"][data-c="cf:${s.labels}"]`); await settle(p);
    await p.check(`#modalWrap [data-act-change="afd-multi"][data-v="m1"]`);
    ok(await until(p, ([id, f]) => JSON.stringify(S.tasks[id].cf[f]) === '["m1"]', [s.ids.call, s.labels]), "multi-select cell edited in a pop-up");
    await ev(() => ACT["afd-modal-done"]()); await settle(p);
    // reorder: drag Budget header before Title
    await ev(k => { // HTML5 drag of one header onto the left half of another
      const src = document.querySelector(`#viewBody th[data-afd-col="${k}"]`), dst = document.querySelector('#viewBody th[data-afd-col="title"]'); const dt = new DataTransfer(); const r = dst.getBoundingClientRect();
      src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 3, clientY: r.top + 5 }));
      dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 3, clientY: r.top + 5 })); src.dispatchEvent(new DragEvent("dragend", { bubbles: true })); }, "cf:" + s.budget); await settle(p);
    const cols = (await view(h, s.pid, vid)).cols;
    ok(cols.indexOf("cf:" + s.budget) === cols.indexOf("title") - 1, "dragging a header reorders columns: " + cols.join(","));
    // resize by dragging the edge
    await settle(p); // the reorder's redraw is done before the edge is measured
    const hb = await p.locator(`#viewBody th[data-afd-col="title"] .col-resize`).boundingBox();
    await p.mouse.move(hb.x + 3, hb.y + 5); await p.mouse.down(); await p.mouse.move(hb.x + 123, hb.y + 5, { steps: 6 }); await p.mouse.up();
    const w = await poll(async () => { const c = (await view(h, s.pid, vid)).colW; return c && c.title > 150 ? c : null; }, 5000) || (await view(h, s.pid, vid)).colW;
    ok(w && w.title > 150, "dragging the edge resizes the column: " + JSON.stringify(w));
    ok(await ev(() => { const th = document.querySelector('#viewBody th[data-afd-col="title"]'); return parseInt(th.style.width, 10) > 150; }), "width kept after render");
    // hide a column in this view only
    await p.click('#viewBody [data-act="pj-pop"][data-v="cols"]'); await settle(p);
    await p.uncheck(`#viewBody [data-act-change="pj-tcol"][data-v="cf:${s.site}"]`); await settle(p);
    ok(!(await view(h, s.pid, vid)).cols.includes("cf:" + s.site), "hiding a property column in this view");
    const v2 = await addView(h, s.pid, "table", "Grid 2"); await settle(p);
    ok(await ev(([v, k]) => !!document.querySelector(`#viewBody [data-afd-grid="${v}"] th[data-afd-col="${k}"]`), [v2, "cf:" + s.site]), "another view still shows the column hidden in the first");
    ok(await ev(() => !!document.querySelector("#viewBody table.tb")), "second grid renders");
  });

  /* AFD-04 (row 92): calculation row */
  await T("AFD-04", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const vid = await addView(h, s.pid, "table", "Grid"); await go("project-" + s.pid);
    ok(await p.$("#viewBody table.tb tfoot .afd-calc") !== null, "grid has a calculation row");
    const pick = async (key, fn) => { await p.selectOption(`#viewBody [data-act-change="afd-calc"][data-v="${key}"]`, fn); await settle(p); return ev(k => (document.querySelector(`#viewBody [data-afd-calc="${k}"]`) || {}).textContent, key); };
    ok(await pick("cf:" + s.budget, "sum") === "1580.5", "sum");
    ok(await pick("cf:" + s.budget, "avg") === "526.83", "average");
    ok(await pick("cf:" + s.budget, "median") === "300.5", "median");
    ok(await pick("cf:" + s.budget, "min") === "80", "min");
    ok(await pick("cf:" + s.budget, "max") === "1200", "max");
    ok(await pick("cf:" + s.budget, "empty") === "1" && await pick("cf:" + s.budget, "filled") === "3", "empty / not empty");
    ok(await pick("cf:" + s.budget, "pctFilled") === "75%", "percent not empty");
    ok(await pick("title", "count") === "4", "count");
    ok(await pick("cf:" + s.ok, "pctChecked") === "25%", "percent checked");
    ok(await pick("cf:" + s.insp, "earliest") !== "—", "date earliest");
    ok((await view(h, s.pid, vid)).calcs["cf:" + s.budget] === "pctFilled", "calculation stored per view");
  });

  /* AFD-05 (rows 70, 74, 73): group by any property in grid, board and list; board columns from option colours; drag sets the value */
  await T("AFD-05", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const g = await addView(h, s.pid, "table", "Grid"); await go("project-" + s.pid);
    await p.selectOption('#viewBody [data-act-change="afd-groupby"]', "cf:" + s.room); await settle(p);
    const gh = await ev(() => [...document.querySelectorAll("#viewBody .afd-grow")].map(r => r.textContent.trim().replace(/\s+/g, " ")));
    ok(gh.length === 3 && /Kitchen 2/.test(gh.join()) && /Bath 1/.test(gh.join()) && /No Room 1/.test(gh.join()), "grid grouped by a select property: " + gh.join(" / "));
    const b = await addView(h, s.pid, "kanban", "Board"); await go("project-" + s.pid);
    await p.selectOption('#viewBody [data-act-change="afd-groupby"]', "cf:" + s.room); await settle(p);
    const cols = await ev(() => [...document.querySelectorAll("#viewBody .afd-kbcol")].map(c => c.dataset.afdGroup + ":" + c.querySelectorAll("[data-afd-card]").length + ":" + getComputedStyle(c).borderTopColor));
    ok(cols.length === 3 && cols.some(c => c.startsWith("o1:2:rgb(42, 120, 214)")), "board columns are the options, coloured: " + cols.join(" "));
    await p.locator(`#viewBody [data-afd-card="${s.ids.call}"]`).dragTo(p.locator('#viewBody .afd-kbcol[data-afd-group="o2"]'));
    ok(await until(p, ([id, f]) => S.tasks[id].cf[f] === "o2", [s.ids.call, s.room]), "dragging a card to another column sets the property");
    // multi-select board: a card sits in each of its options; checkbox and person boards
    await p.selectOption('#viewBody [data-act-change="afd-groupby"]', "cf:" + s.labels);
    ok(await until(p, id => document.querySelectorAll(`#viewBody [data-afd-card="${id}"]`).length === 2, s.ids.paint), "multi-select board shows a card under each option");
    await p.selectOption('#viewBody [data-act-change="afd-groupby"]', "cf:" + s.ok); await settle(p);
    ok(await ev(() => [...document.querySelectorAll("#viewBody .afd-kbcol")].map(c => c.dataset.afdGroup).join() === "1,0"), "checkbox board: Checked / Not checked");
    await p.fill('#viewBody .afd-kbcol[data-afd-group="1"] form[data-form="afd-kb-add"] input', "Order skip"); await p.press('#viewBody .afd-kbcol[data-afd-group="1"] form[data-form="afd-kb-add"] input', "Enter");
    ok(await until(p, f => { const t = all().find(x => x.title === "Order skip"); return t && t.cf && t.cf[f] === true; }, s.ok), "a card added in a column takes that column's value");
    await ev(() => document.activeElement && document.activeElement.blur()); await p.selectOption('#viewBody [data-act-change="afd-groupby"]', "priority");
    ok(await until(p, () => document.querySelectorAll("#viewBody .afd-kbcol").length >= 5), "board grouped by a built-in field (priority): " + await ev(() => document.querySelectorAll("#viewBody .afd-kbcol").length + " " + (document.activeElement && document.activeElement.outerHTML.slice(0, 120)) + " " + JSON.stringify(ProjectUI.ctxOf(null).view.groupBy)));
    // back to manual columns; bucket colours
    await p.selectOption('#viewBody [data-act-change="afd-groupby"]', "");
    ok(await until(p, () => document.querySelectorAll("#viewBody .kb-col[data-bucket]").length === 3), "back to the board's own columns: " + await ev(() => document.querySelectorAll("#viewBody .kb-col[data-bucket]").length + " " + document.querySelectorAll("#viewBody .afd-kbcol").length + JSON.stringify(ProjectUI.ctxOf(null).view.groupBy) + " drag=" + S.dragging + " ae=" + (document.activeElement && document.activeElement.outerHTML.slice(0,80))));
    const bid = await ev(() => document.querySelector("#viewBody .kb-col[data-bucket]").dataset.bucket);
    await ev(bid => { ACT["afd-bcolor"](Object.assign(document.createElement("button"), { dataset: { v: bid, c: "#1baf7a" } })); }, bid).catch(() => {});
    await ev(([bid]) => { const el = document.querySelector(`#viewBody .kb-col[data-bucket="${bid}"]`); const b = document.createElement("button"); b.dataset.v = bid; b.dataset.c = "#1baf7a"; el.appendChild(b); ACT["afd-bcolor"](b); }, [bid]);
    ok(await until(p, bid => getComputedStyle(document.querySelector(`#viewBody .kb-col[data-bucket="${bid}"]`)).borderTopColor === "rgb(27, 175, 122)", bid), "board column colour");
    // list grouped by a property
    await addView(h, s.pid, "list", "List"); await go("project-" + s.pid);
    await p.selectOption('#viewBody [data-act-change="afd-groupby"]', "cf:" + s.room);
    ok(await until(p, () => document.querySelectorAll("#viewBody .afd-glist .group-h").length === 3), "list grouped by a property");
  });

  /* AFD-06 (rows 97, 106): number formats and rollup over a relation */
  await T("AFD-06", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const r = await ev(s => {
      const p = S.projects[s.pid]; const f = p.fields.find(x => x.id === s.budget); const out = {};
      f.format = { style: "currency", currency: "EUR", decimals: 2 }; out.cur = AFDB.fmtNum(1234.5, f);
      f.format = { style: "percent", decimals: 1 }; out.pct = AFDB.fmtNum(12.345, f);
      f.format = { style: "thousands" }; out.th = AFDB.fmtNum(1234567, f);
      f.format = { style: "plain", decimals: 0 }; out.plain = AFDB.fmtNum(99.6, f);
      f.format = { style: "currency", currency: "USD" }; saveProject(p);
      const rel = AFDB.addField(p, "Parts", "relation"); const ro = AFDB.addField(p, "Parts budget", "rollup");
      const pf = id => p.fields.find(x => x.id === id);
      pf(ro.id).rollup = { rel: rel.id, target: "cf:" + s.budget, targetName: "Budget", fn: "sum" }; pf(ro.id).format = { style: "currency", currency: "USD" }; saveProject(p);
      updateTask(s.ids.measure, { cf: { [rel.id]: [s.ids.paint, s.ids.tiles] } });
      out.sum = AFDB.rollupValue(S.tasks[s.ids.measure], pf(ro.id));
      pf(ro.id).rollup.fn = "count"; out.count = AFDB.rollupValue(S.tasks[s.ids.measure], pf(ro.id));
      pf(ro.id).rollup = { rel: rel.id, target: "cf:" + s.ok, targetName: "Approved", fn: "pctChecked" }; out.pct2 = AFDB.rollupValue(S.tasks[s.ids.measure], pf(ro.id));
      pf(ro.id).rollup = { rel: rel.id, target: "title", fn: "show" }; out.show = AFDB.rollupValue(S.tasks[s.ids.measure], pf(ro.id));
      pf(ro.id).rollup = { rel: rel.id, target: "cf:" + s.budget, targetName: "Budget", fn: "avg" }; saveProject(p);
      return Object.assign(out, { rel: rel.id, ro: ro.id });
    }, s);
    ok(/€/.test(r.cur) && /1,234\.50/.test(r.cur), "currency format: " + r.cur);
    ok(r.pct === "12.3%", "percent format: " + r.pct);
    ok(r.th === "1,234,567", "thousands separator: " + r.th);
    ok(r.plain === "100", "decimal places: " + r.plain);
    ok(r.sum === 1500.5 && r.count === 2 && r.pct2 === 50 && r.show === "Paint walls, Buy tiles", "rollup sum / count / percent checked / show values");
    await addView(h, s.pid, "table", "Grid"); await go("project-" + s.pid);
    ok(/\$1,200/.test(await cellText(h, s.ids.paint, "cf:" + s.budget)), "grid shows the currency format: " + await cellText(h, s.ids.paint, "cf:" + s.budget));
    ok(/\$750\.25/.test(await cellText(h, s.ids.measure, "cf:" + r.ro)), "rollup column (average): " + await cellText(h, s.ids.measure, "cf:" + r.ro));
    // relation editor in the drawer
    await ev(id => openDrawer(id), s.ids.call); await settle(p);
    await p.fill(`#drawer [data-afd-relq][data-x="${r.rel}"]`, "Buy"); await settle(p);
    await p.click(`#drawer [data-act="afd-rel-add"][data-v="${s.ids.tiles}"]`);
    ok(await until(p, ([id, f, t]) => (S.tasks[id].cf[f] || []).includes(t), [s.ids.call, r.rel, s.ids.tiles]), "relation picker in the row detail links a task");
  });

  /* AFD-07 (rows 75, 80): card properties and cover; calendar date property and hide weekends */
  await T("AFD-07", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const b = await addView(h, s.pid, "kanban", "Board"); await go("project-" + s.pid);
    await p.click(`#viewBody [data-act="afd-pop"][data-v="cards:${b}"]`); await settle(p);
    await p.uncheck('#viewBody [data-act-change="afd-card-default"]'); await settle(p);
    await p.check(`#viewBody [data-act-change="afd-card-prop"][data-v="cf:${s.budget}"]`); await settle(p);
    await p.uncheck('#viewBody [data-act-change="afd-card-prop"][data-v="tags"]'); await settle(p);
    // textContent: a card just redrawn has an empty innerText until the next frame (content-visibility:auto, core/render-perf.js)
    const card = await ev(id => document.querySelector(`#viewBody [data-kb-card="${id}"]`).textContent, s.ids.paint);
    ok(/Budget/.test(card) && /1200/.test(card), "card shows the chosen property: " + card.replace(/\s+/g, " ").trim());
    ok((await view(h, s.pid, b)).cardProps.includes("cf:" + s.budget), "card properties stored on the view");
    await ev(id => { const t = S.tasks[id]; t.attachments = [{ id: "a1", name: "wall.png", type: "image/png", data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==" }]; saveTask(t); }, s.ids.paint);
    await p.selectOption('#viewBody [data-act-change="afd-card-cover"]', "att"); await settle(p);
    ok(await ev(id => !!document.querySelector(`#viewBody [data-kb-card="${id}"] img.kb-cover`), s.ids.paint), "card cover from the first image attachment");
    // calendar
    const c = await ev(pid => { const p = S.projects[pid]; const v = { id: newId(), kind: "calendar", title: "Calendar" }; p.views.push(v); p.viewId = v.id; saveProject(p); return v.id; }, s.pid); await go("project-" + s.pid);
    ok(await ev(() => !!document.querySelector('#viewBody [data-act-change="afd-cal-prop"]')), "calendar has a date property picker");
    await p.selectOption('#viewBody [data-act-change="afd-cal-prop"]', "cf:" + s.insp); await settle(p);
    ok(await ev(id => !!document.querySelector(`#viewBody [data-afd-day="2026-11-20"] [data-afd-card="${id}"]`), s.ids.paint), "calendar lays rows out by the chosen date property");
    const dbg = await ev(id => { const src = document.querySelector(`#viewBody [data-afd-day="2026-11-20"] [data-afd-card="${id}"]`), dst = document.querySelector('#viewBody [data-afd-day="2026-11-24"]'); const dt = new DataTransfer();
      src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
      const ok = !dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); return ok + " " + !!src + !!dst; }, s.ids.paint); await settle(p); ok(dbg.startsWith("true"), "drop accepted on a day");
    ok(await ev(([id, f]) => S.tasks[id].cf[f] === "2026-11-24", [s.ids.paint, s.insp]), "dragging a row to another day changes that property: " + await ev(([id, f]) => S.tasks[id].cf[f], [s.ids.paint, s.insp]));
    await p.check('#viewBody [data-act-change="afd-cal-weekends"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .afd-cwd").length === 5 && !document.querySelector('#viewBody [data-afd-day="2026-11-21"]')), "hide weekends shows five columns");
    ok((await view(h, s.pid, c)).hideWeekends === true, "setting stored on the view");
    ok(await ev(() => !!document.querySelector("#viewBody .vx-bar")), "project bar kept");
  });

  /* AFD-08 (rows 81, 84, 85, 83): Gallery, Feed, Form and Chart views */
  await T("AFD-08", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    await go("project-" + s.pid); await ev(() => ACT["pj-views"]()); await settle(p);
    const kinds = await ev(() => [...document.querySelectorAll('#modalWrap form[data-form="pj-add-view"] [name=kind] option')].map(o => o.value));
    ok(["gallery", "feed", "form", "chart"].every(k => kinds.includes(k)), "view types include gallery, feed, form, chart: " + kinds.join(","));
    await p.fill('#modalWrap form[data-form="pj-add-view"] [name=title]', "Cards"); await p.selectOption('#modalWrap form[data-form="pj-add-view"] [name=kind]', "gallery"); await p.click('#modalWrap form[data-form="pj-add-view"] button.primary'); await settle(p); await ev(() => closeModal());
    ok(await until(p, () => document.querySelectorAll("#viewBody .afd-gallery .afd-gcard").length === 4), "gallery view shows a card per row");
    await addView(h, s.pid, "feed", "Feed"); await go("project-" + s.pid);
    ok(await ev(() => document.querySelectorAll("#viewBody .afd-post").length === 4), "feed view shows posts");
    await p.fill('#viewBody form[data-form="afd-feed-add"] [name=t]', "Delivery came"); await p.click('#viewBody form[data-form="afd-feed-add"] button');
    ok(await until(p, () => document.querySelector("#viewBody .afd-post h3").textContent.includes("Delivery came")), "posting adds a row at the top of the feed");
    const fv = await addView(h, s.pid, "form", "Request"); await go("project-" + s.pid);
    await p.fill(`#viewBody [name="__title"]`, "Fix door"); await p.fill(`#viewBody [name="cf:${s.budget}"]`, "250"); await p.selectOption(`#viewBody [name="cf:${s.room}"]`, "o2"); await p.check(`#viewBody [name="cf:${s.labels}"][value="m1"]`); await p.check(`#viewBody [name="cf:${s.ok}"]`);
    await p.click('#viewBody form[data-form="afd-form-submit"] button.primary'); await settle(p);
    const made = await ev(s => { const t = all().find(x => x.title === "Fix door"); return t && t.projectId === s.pid && t.cf[s.budget] === 250 && t.cf[s.room] === "o2" && t.cf[s.labels][0] === "m1" && t.cf[s.ok] === true; }, s);
    ok(made, "form submission creates a row with property values");
    ok(await ev(() => /Response added/.test(document.querySelector("#viewBody").innerText)), "form confirms and offers another response");
    await p.click('#viewBody [data-act="afd-form-again"]'); await settle(p);
    await p.click('#viewBody [data-act="afd-form-edit"]'); await settle(p);
    await p.uncheck(`#viewBody [data-act-change="afd-form-field"][data-v="cf:${s.site}"]`); await settle(p);
    ok(!(await view(h, s.pid, fv)).form.fields.includes("cf:" + s.site), "form questions can be chosen");
    const cv = await addView(h, s.pid, "chart", "Chart"); await go("project-" + s.pid);
    await p.selectOption('#viewBody [data-act-change="afd-chart-sel"][data-k="by"]', "cf:" + s.room);
    ok(await until(p, () => document.querySelectorAll("#viewBody .afd-chart svg path.afd-mark").length >= 2), "bar chart by a property");
    await p.selectOption('#viewBody [data-act-change="afd-chart-sel"][data-k="metric"]', "sum:cf:" + s.budget);
    ok(await until(p, () => /Kitchen/.test(document.querySelector("#viewBody .afd-ctable").textContent) && /1280/.test(document.querySelector("#viewBody .afd-ctable").textContent)), "sum of a number property per group (table view): " + await ev(() => document.querySelector("#viewBody .afd-ctable").textContent));
    await p.click('#viewBody [data-act="afd-chart"][data-v="pie"]');
    ok(await until(p, () => document.querySelector("#viewBody [data-afd-chart]").dataset.afdChart === "pie" && document.querySelectorAll("#viewBody .afd-legend li").length >= 2), "pie chart with legend");
    await p.click('#viewBody [data-act="afd-chart"][data-v="line"]'); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .afd-chart polyline")), "line chart");
    ok((await view(h, s.pid, cv)).chart.type === "line", "chart settings stored on the view");
  });

  /* AFD-09: properties in filters, sort, search, CSV export; sync merge keeps them */
  await T("AFD-09", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const r = await ev(() => { const q = x => { const f = compileFilter(x); return { e: f.errors || [], n: all().filter(f.test).map(t => t.title).sort().join("|") }; };
      return { gt: q("cf.Budget > 100"), sel: q("cf.Room = Kitchen && done = false"), multi: q("cf.Labels = diy"), like: q("cf.Site like %example%"), cb: q("cf.Approved = true"), empty: q("cf.Budget = empty"), date: q("cf.Inspect <= 2026-11-21"), bad: q("cf.Nope = 1") }; });
    ok(r.gt.n === "Buy tiles|Paint walls", "number condition: " + r.gt.n);
    ok(r.sel.n === "Call electrician|Paint walls", "select condition with &&: " + r.sel.n);
    ok(r.multi.n === "Buy tiles|Paint walls" && r.like.n === "Buy tiles" && r.cb.n === "Paint walls", "multi-select, like and checkbox conditions");
    ok(r.empty.n === "Measure kitchen" && r.date.n === "Paint walls", "empty and date conditions");
    ok(r.bad.e.length && /Unknown property/.test(r.bad.e[0]), "unknown property is reported: " + r.bad.e[0]);
    // a view filter uses it
    const vid = await addView(h, s.pid, "table", "Big"); await ev(([pid, vid]) => { const v = S.projects[pid].views.find(x => x.id === vid); v.filter = "cf.Budget >= 300"; saveProject(S.projects[pid]); }, [s.pid, vid]); await go("project-" + s.pid);
    // the project page draws the new view's table after go() (the table view's code and the filter may arrive a frame or more
    // later on a busy machine): wait for the rows to settle instead of one read 250 ms later
    await p.waitForFunction(() => document.querySelectorAll("#viewBody table.tb tbody tr[data-id]").length === 2, null, { timeout: 10000 }).catch(() => {});
    ok(await ev(() => document.querySelectorAll("#viewBody table.tb tbody tr[data-id]").length === 2), "a view filter on a property");
    await ev(([pid, vid]) => { const v = S.projects[pid].views.find(x => x.id === vid); v.filter = ""; saveProject(S.projects[pid]); }, [s.pid, vid]);
    await p.waitForFunction(() => document.querySelectorAll("#viewBody table.tb tbody tr[data-id]").length === 4, null, { timeout: 10000 }).catch(() => {}); // redrawn without the filter
    // sort by a property column (desc)
    await p.click(`#viewBody th[data-afd-col="cf:${s.budget}"]`); await settle(p); await p.click(`#viewBody th[data-afd-col="cf:${s.budget}"]`); await settle(p);
    const order = await ev(() => [...document.querySelectorAll("#viewBody table.tb tbody tr[data-id] .tb-title")].map(x => x.textContent));
    ok(order.slice(0, 3).join() === "Paint walls,Buy tiles,Call electrician" && order[3] === "Measure kitchen", "sort by a property, empty last: " + order.join());
    // search finds property text
    await ev(() => { S.search = "Kitchen"; render(); });
    ok(await until(p, () => /Paint walls/.test(document.querySelector("#viewBody").innerText) && /Call electrician/.test(document.querySelector("#viewBody").innerText)), "search finds rows by a property's text");
    await ev(() => { S.search = ""; render(); }); await go("project-" + s.pid);
    // CSV
    await p.click('#viewBody [data-act="afd-csv"]'); await settle(p);
    const csv = await ev(() => AFDB.saved[AFDB.saved.length - 1].text);
    ok(/Room/.test(csv.split("\r\n")[0]) && /Budget/.test(csv) && /Paint walls,.*Kitchen/.test(csv.replace(/"/g, "")), "CSV export has property columns: " + csv.split("\r\n").slice(0, 2).join(" // "));
    // sync merge keeps fields and values
    const m = await ev(s => { const snapA = { format: "trellis-sync", version: 1, tasks: JSON.parse(JSON.stringify(S.tasks)), projects: JSON.parse(JSON.stringify(S.projects)) };
      const b = JSON.parse(JSON.stringify(snapA)); b.tasks[s.ids.call].cf = Object.assign({}, b.tasks[s.ids.call].cf, { [s.budget]: 999 }); b.tasks[s.ids.call].updatedAt = Date.now() + 5000;
      b.projects[s.pid].fields = b.projects[s.pid].fields.concat([{ id: "zz", name: "Remote prop", type: "text" }]); b.projects[s.pid].updatedAt = Date.now() + 5000;
      const r = TrellisSync.mergeSnapshots(snapA, b, { now: Date.now() }).snapshot; return { v: r.tasks[s.ids.call].cf[s.budget], f: r.projects[s.pid].fields.map(f => f.name).join(","), room: r.tasks[s.ids.paint].cf[s.room] }; }, s);
    ok(m.v === 999 && /Remote prop/.test(m.f) && m.room === "o1", "sync merge carries property definitions and values");
  });

  /* AFD-10: drawer editors for every type, saved filter columns, layout at 400 px dark */
  await T("AFD-10", async h => {
    const { ok, ev, p, wait, go } = h; const s = await setup(h);
    const more = await ev(pid => { const p = S.projects[pid]; return ["checklist", "files", "daterange", "person"].map(t => AFDB.addField(p, "X " + t, t).id); }, s.pid);
    await ev(id => openDrawer(id), s.ids.measure);
    ok(await until(p, () => /Properties/i.test(document.querySelector("#drawer").innerText)), "row detail lists the properties");
    await p.fill(`#drawer [data-form="afd-cl-add"][data-x="${more[0]}"] input`, "Buy tape"); await p.press(`#drawer [data-form="afd-cl-add"][data-x="${more[0]}"] input`, "Enter"); await settle(p);
    await p.check(`#drawer [data-act-change="afd-cl-tog"][data-x="${more[0]}"]`);
    ok(await until(p, ([id, f]) => S.tasks[id].cf[f][0].text === "Buy tape" && S.tasks[id].cf[f][0].done, [s.ids.measure, more[0]]), "checklist property: add and tick an item");
    await p.fill(`#drawer [data-form="afd-file-add"][data-x="${more[1]}"] input`, "https://example.org/plan.pdf"); await p.press(`#drawer [data-form="afd-file-add"][data-x="${more[1]}"] input`, "Enter");
    ok(await until(p, ([id, f]) => S.tasks[id].cf[f][0].name === "plan.pdf", [s.ids.measure, more[1]]), "files property: add a link");
    await p.fill(`#drawer [data-act-change="afd-range"][data-x="${more[2]}"][data-v="start"]`, "2026-11-20"); await p.press(`#drawer [data-act-change="afd-range"][data-x="${more[2]}"][data-v="start"]`, "Tab"); await settle(p);
    await p.fill(`#drawer [data-act-change="afd-range"][data-x="${more[2]}"][data-v="end"]`, "2026-11-22"); await p.press(`#drawer [data-act-change="afd-range"][data-x="${more[2]}"][data-v="end"]`, "Tab");
    ok(await until(p, ([id, f]) => JSON.stringify(S.tasks[id].cf[f]) === '{"start":"2026-11-20","end":"2026-11-22"}', [s.ids.measure, more[2]]), "date range property");
    await p.fill(`#drawer [data-act-change="afd-set"][data-x="${more[3]}"]`, "Dana"); await p.press(`#drawer [data-act-change="afd-set"][data-x="${more[3]}"]`, "Tab");
    ok(await until(p, ([id, f]) => S.tasks[id].cf[f] === "Dana" && S.settings.people.some(x => x.name === "Dana"), [s.ids.measure, more[3]]), "person property joins the People list");
    await ev(() => closeDrawer());
    // saved filter grid shows properties by name across projects
    const fid = await ev(() => { const p2 = createProject({ name: "Garden" }); const f = AFDB.addField(S.projects[p2.id], "Budget", "number"); createTask({ title: "Plant hedge", projectId: p2.id, status: "next", cf: { [f.id]: 55 } });
      const fl = { id: newId(), name: "Money", query: "cf.Budget > 50", includeNulls: false }; S.settings.filters = (S.settings.filters || []).concat([fl]); saveSettings(); return fl.id; });
    await go("filter-" + fid);
    const fv = await ev(fid => { const f = S.settings.filters.find(x => x.id === fid); const v = ProjectUI.makeView("Grid", "table", ""); f.views.push(v); f.viewId = v.id; saveSettings(); return v.id; }, fid); await settle(p);
    await p.click('#viewBody [data-act="pj-pop"][data-v="cols"]'); await settle(p);
    const bk = await ev(() => [...document.querySelectorAll('#viewBody [data-act-change="pj-tcol"]')].find(x => /Budget/.test(x.parentNode.textContent)).dataset.v);
    await p.check(`#viewBody [data-act-change="pj-tcol"][data-v="${bk}"]`); await settle(p);
    const vals = await ev(k => [...document.querySelectorAll(`#viewBody td[data-c="${k}"]`)].map(x => x.textContent.trim()).sort().join(","), bk);
    ok(vals === "1200,300.5,55,80", "saved-filter grid shows a property from each task's own project: " + vals);
    // 400 px dark: no horizontal page scroll
    await p.setViewportSize({ width: 400, height: 800 }); await go("project-" + s.pid); await settle(p);
    ok(await ev(() => document.documentElement.scrollWidth <= 402), "no horizontal page scroll at 400 px");
    await ev(() => ACT["afd-pm-open"]({ dataset: { v: S.route.slice(8) } })); await settle(p);
    ok(await ev(() => document.documentElement.scrollWidth <= 402 && !!document.querySelector("#modalWrap [data-afd-pm]")), "property dialog fits at 400 px");
    await saveShot(p, "appflowy-db-400-dark.png");
  }, { dark: true });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed, ${n} checks passed\n` + fails.join("\n") : `\nall ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
