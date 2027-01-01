/* Wave 13 B (clean-room build): projects, areas, review, bulk editing. Ids W13B-xx, one per SPEC gap, each check is one of
   the SPEC acceptance checks (Wave 13 spec, section 2) plus a few guards.
   W13B-00  js/projects/project-tools.js is not loaded at start; it loads on first use
   W13B-01  129 deleting a project keeps its tasks: chooser from every entry, the setting, restore re-attaches, empty projects
   W13B-02  119 Columns layout for a project's sections
   W13B-03  132 area switcher (Switcher style)
   W13B-04  N4  "No estimate" filter value and the bulk time estimate
   W13B-05  N3  weekly review look-back details
   Run: node app/test/w13-org.smoke.js   (ONLY=W13B-02 runs one). */
"use strict";
const { browserType: chromium, onLoad, appPath, bundled, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.scripts = [];
    p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    await onLoad(p, (u, t) => { if (t === "script") p.scripts.push(appPath(u) || u); });
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => settle(p));
    const loaded = () => p.waitForFunction(() => !!W13B, null, { timeout: 5000 });
    await fn({ p, ctx, ev, wait, ok, go, loaded });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/** A project with n tasks (and optional sections), returns {pid, ids, secs}. */
const mkProject = (ev, name, nTasks, secNames = []) => ev(([name, nTasks, secNames]) => {
  const p = createProject({ name }); p.sections = secNames.map((s, i) => ({ id: "s" + i + "_" + p.id, title: s, name: s })); saveProject(p);
  const ids = []; for (let i = 0; i < nTasks; i++) ids.push(createTask({ title: name + " task " + (i + 1), status: "next", projectId: p.id }).id);
  return { pid: p.id, ids, secs: p.sections.map(s => s.id) };
}, [name, nTasks, secNames]);

(async () => {
  browser = await chromium.launch();

  await T("W13B-00", async ({ p, ev, ok, go, loaded }) => {
    ok(!p.scripts.includes(bundled("js/projects/project-tools.js")) && await ev(() => W13B === null), "js/projects/project-tools.js is not loaded at start");
    await go("settings/general"); await loaded();
    ok(p.scripts.includes(bundled("js/projects/project-tools.js")), "it loads on first use (the settings section)"); // a bundled build: the bundle that holds it
    ok(await p.locator('#viewBody [data-act-change="w13b-set-del"]').count() === 1 && await p.locator('#viewBody [data-act-change="w13b-set-asw"]').count() === 1, "Settings shows both choices");
    await p.selectOption('#viewBody [data-act-change="w13b-set-del"]', "keep");
    ok(await ev(() => S.settings.projectDeleteTasks === "keep"), "the delete choice is a synced setting");
    ok(await ev(() => { const g = TrellisSync.SYNC_GROUPS.find(x => x.id === "gtd"); return g.keys.includes("projectDeleteTasks") && TrellisSync.SYNC_KEYS.includes("projectDeleteTasks"); }), "…in the gtd sync group");
  });

  /* W13B-10 tasks that are also in another service: deleting their project asks, also with "trash" set, and can leave them there */
  await T("W13B-10", async ({ p, ev, ok, go }) => {
    const a = await mkProject(ev, "Linked", 3), b = await mkProject(ev, "Linked too", 2);
    await ev(([x, y]) => { S.settings.projectDeleteTasks = "trash"; S.settings.gxTasks = { on: true, direction: "two" }; S.tasks[x[0]].gxTasks = { id: "g1", list: "L" }; S.tasks[x[1]].ext = { system: "mstodo", id: "m1" }; S.tasks[y[0]].gxTasks = { id: "g2", list: "L" }; }, [a.ids, b.ids]);
    const del = async pid => { await go("projects"); await p.click(`#viewBody .pjl-row[data-pjl="${pid}"] [data-act="pjl-menu"]`); await settle(p); await p.click('#pjMenu [data-pm="trash"]'); await settle(p); };
    await del(a.pid);
    const t = await p.locator("#modalWrap").innerText();
    ok(/Also in Google Tasks, Microsoft To Do: 2 tasks/.test(t) && await p.locator('#modalWrap [data-act="w13b-del"]').count() === 3, "it says where, and offers three choices: " + t.replace(/\s+/g, " "));
    await p.click('#modalWrap [data-v="here"]'); await settle(p);
    const r = await ev(([pid, ids]) => ids.map(id => { const x = S.tasks[id]; return !!x.deletedAt && x.trashedWith === pid && [x.ext, x.gxTasks].every(l => !l || l.keep === pid); }), [a.pid, a.ids]);
    ok(r.every(Boolean), "here only: in Trash, the links marked to stay " + JSON.stringify(r));
    await del(b.pid); await p.click('#modalWrap [data-v="trash"]'); await settle(p);
    ok(await ev(id => !!S.tasks[id].deletedAt && !S.tasks[id].gxTasks.keep, b.ids[0]), "both: no mark, so the sync deletes it there");
  });

  await T("W13B-01", async ({ p, ev, wait, ok, go }) => {
    const a = await mkProject(ev, "Alpha", 3);
    await go("projects");
    await p.click(`#viewBody .pjl-row[data-pjl="${a.pid}"] [data-act="pjl-menu"]`); await settle(p);
    ok(await p.locator("#pjMenu [data-pm]").count() > 8, "the Projects list ⋯ button opens the project menu");
    await p.click('#pjMenu [data-pm="trash"]'); await settle(p);
    ok(await p.locator('#modalWrap [data-act="w13b-del"]').count() === 2, "deleting asks: keep the tasks or move them to Trash");
    await p.click('#modalWrap [data-act="w13b-del"][data-v="keep"]'); await settle(p);
    const r1 = await ev(([pid, ids]) => ({ del: !!S.projects[pid].deletedAt, t: ids.map(id => [S.tasks[id].projectId, !!S.tasks[id].deletedAt, S.tasks[id].prevProjectId]) }), [a.pid, a.ids]);
    ok(r1.del && r1.t.every(([pj, d, prev]) => pj === null && !d && prev === a.pid), "acceptance 1: Keep → project in Trash, tasks without a project, not deleted, prevProjectId set " + JSON.stringify(r1));
    ok(/no project/i.test(await ev(() => document.querySelector("#toasts").textContent)), "the notice says the tasks now have no project");
    await ev(pid => restoreProject(pid), a.pid); await settle(p);
    ok(await ev(([pid, ids]) => !S.projects[pid].deletedAt && ids.every(id => S.tasks[id].projectId === pid && !S.tasks[id].prevProjectId), [a.pid, a.ids]), "acceptance 2: restoring the project re-attaches its 3 tasks");

    // right-click on a Projects list row opens the same menu
    await go("projects");
    await p.click(`#viewBody .pjl-row[data-pjl="${a.pid}"] .row-title`, { button: "right" }); await settle(p);
    ok(await p.locator("#pjMenu [data-pm=\"trash\"]").count() === 1, "right-click on a Projects list row opens the project menu");
    await p.keyboard.press("Escape"); await ev(() => { const m = document.querySelector("#pjMenu"); if (m) m.remove(); });

    // acceptance 3: setting "trash" → no question, tasks to Trash
    await ev(() => { S.settings.projectDeleteTasks = "trash"; saveSettings(); });
    await p.click(`#viewBody .pjl-row[data-pjl="${a.pid}"] [data-act="pjl-menu"]`); await settle(p);
    await p.click('#pjMenu [data-pm="trash"]'); await settle(p);
    ok(await p.locator('#modalWrap [data-act="w13b-del"]').count() === 0, "acceptance 3: with \"trash\" the menu does not ask");
    ok(await ev(([pid, ids]) => !!S.projects[pid].deletedAt && ids.every(id => !!S.tasks[id].deletedAt), [a.pid, a.ids]), "…and the tasks are in Trash");
    await p.keyboard.press("Control+z"); await settle(p);
    ok(await ev(([pid, ids]) => !S.projects[pid].deletedAt && ids.every(id => !S.tasks[id].deletedAt && S.tasks[id].projectId === pid), [a.pid, a.ids]), "Undo brings the project and its tasks back together");

    // acceptance 4: setting "keep", Delete on the focused sidebar project
    await ev(() => { S.settings.projectDeleteTasks = "keep"; saveSettings(); render(); }); await settle(p);
    await p.focus(`#side [data-proj-drag="${a.pid}"] .nav`); await p.keyboard.press("Delete"); await settle(p);
    ok(await p.locator('#modalWrap [data-act="w13b-del"]').count() === 0, "acceptance 4: with \"keep\" Delete on a sidebar project does not ask");
    ok(await ev(([pid, ids]) => !!S.projects[pid].deletedAt && ids.every(id => !S.tasks[id].deletedAt && S.tasks[id].projectId === null), [a.pid, a.ids]), "…and keeps the tasks");

    // acceptance 5: an empty project is deleted without a chooser (setting back to Ask)
    await ev(() => { S.settings.projectDeleteTasks = "ask"; saveSettings(); });
    const e = await mkProject(ev, "Empty", 0); await go("project-" + e.pid);
    await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await settle(p); await p.click('.pj-pop [data-act="pj-del-ask"]'); await settle(p);
    ok(await ev(pid => !!S.projects[pid].deletedAt, e.pid) && await p.locator(".pj-confirm").count() === 0 && await p.locator('#modalWrap [data-act="w13b-del"]').count() === 0, "acceptance 5: an empty project is deleted without any chooser");
    // the project page menu uses the same chooser when the setting is Ask
    const b = await mkProject(ev, "Beta", 2); await go("project-" + b.pid);
    await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await settle(p); await p.click('.pj-pop [data-act="pj-del-ask"]'); await settle(p);
    ok(await p.locator('#modalWrap [data-act="w13b-del"]').count() === 2, "the project page menu asks the same question");
    await p.click('#modalWrap [data-act="w13b-del"][data-v="trash"]'); await settle(p);
    ok(await ev(([pid, ids]) => !!S.projects[pid].deletedAt && ids.every(id => !!S.tasks[id].deletedAt), [b.pid, b.ids]) && /^#?projects/.test(await ev(() => S.route)), "…Trash too moves the tasks with it and leaves the page");
    // History → Completed projects uses the chooser as well
    const c = await mkProject(ev, "Gamma", 1); await ev(pid => { completeProject(pid); S.ui.histTab = "projects"; go("history"); }, c.pid); await settle(p);
    await p.click(`#viewBody [data-act="hist-ptrash"][data-id="${c.pid}"]`); await settle(p);
    ok(await p.locator('#modalWrap [data-act="w13b-del"]').count() === 2, "History → Completed projects asks the same question");
    await p.click('#modalWrap [data-act="close-modal"]'); await settle(p);
    ok(await ev(pid => !S.projects[pid].deletedAt, c.pid), "Cancel deletes nothing");
  });

  await T("W13B-02", async ({ p, ev, wait, ok, go, loaded }) => {
    const a = await mkProject(ev, "Cols", 0, ["A", "B"]);
    const [ta, tb] = await ev(([pid, s]) => [createTask({ title: "In A", status: "next", projectId: pid, sectionId: s[0] }).id, createTask({ title: "In B", status: "next", projectId: pid, sectionId: s[1] }).id], [a.pid, a.secs]);
    const plain = await mkProject(ev, "Plain", 1);
    await go("project-" + plain.pid);
    ok(await p.locator('[data-act="pj-cols"]').count() === 0, "acceptance 6: a project without sections shows no Columns toggle");
    await go("project-" + a.pid);
    await p.click('[data-act="pj-cols"]'); await loaded(); await settle(p);
    const heads = await ev(() => [...document.querySelectorAll(".w13b-col")].filter(c => getComputedStyle(c).display !== "none").map(c => c.querySelector(".w13b-col-t").textContent));
    ok(heads.join() === "A,B", "acceptance 1: Columns renders .w13b-col headers A and B in order (the empty No section column is hidden): " + heads.join());
    // acceptance 2: drag a card from A to B (HTML5 path)
    await ev(([id, sb]) => {
      const row = document.querySelector(`.w13b-col [data-drag-task="${id}"]`), dst = document.querySelector(`.w13b-col .pj-sec-list[data-sec="${sb}"]`);
      const dt = new DataTransfer();
      row.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); const r = dst.getBoundingClientRect();
      dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 10, clientY: r.bottom - 5 }));
      dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 10, clientY: r.bottom - 5 }));
      row.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
    }, [ta, a.secs[1]]); await settle(p);
    ok(await ev(([id, sb]) => S.tasks[id].sectionId === sb && S.tasks[id].status === "next" && S.tasks[id].projectId !== null, [ta, a.secs[1]]), "acceptance 2: dragging a card from A to B sets sectionId to B; status unchanged");
    // Alt+← moves the focused card back
    await p.focus(`.w13b-col .row[data-id="${ta}"]`); await p.keyboard.press("Alt+ArrowLeft"); await settle(p);
    ok(await ev(([id, sa]) => S.tasks[id].sectionId === sa, [ta, a.secs[0]]), "Alt+← moves a focused card to the previous section");
    ok(await ev(id => document.activeElement && document.activeElement.dataset.id === id, ta), "…and keeps it focused");
    // header drag reorders sections
    await ev(([sa, sb]) => {
      const h = document.querySelector(`[data-w13b-coldrag="${sa}"]`), dst = document.querySelector(`.w13b-col[data-col="${sb}"]`);
      const dt = new DataTransfer();
      h.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); const r = dst.getBoundingClientRect(); // the No section column shows while dragging
      dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.right - 5, clientY: r.top + 20 }));
      dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.right - 5, clientY: r.top + 20 }));
      h.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
    }, a.secs); await settle(p);
    ok(await ev(pid => S.projects[pid].sections.map(s => s.title).join(), a.pid) === "B,A", "dragging a column header reorders the sections");
    // acceptance 5: "+" in column B
    await p.click(`.w13b-col[data-col="${a.secs[1]}"] [data-act="pj-sec-add"]`); await settle(p);
    await p.fill(`.w13b-col [data-form="pj-sec-add"][data-v="${a.secs[1]}"] input`, "Added in B"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(([pid, sb]) => all().some(t => t.title === "Added in B" && t.projectId === pid && t.sectionId === sb), [a.pid, a.secs[1]]), "acceptance 5: + in column B creates a task in B");
    // column menu: move right
    await p.click(`.w13b-col[data-col="${a.secs[1]}"] [data-act="pj-pop"]`); await settle(p);
    await p.click(`.w13b-col [data-act="w13b-colmi"][data-a="pj-sec-move"][data-d="1"]`); await settle(p);
    ok(await ev(pid => S.projects[pid].sections.map(s => s.title).join(), a.pid) === "A,B", "the column ⋯ menu moves a section right");
    // Shift+wheel pans
    ok(await ev(() => { const b = document.querySelector(".w13b-board"); b.style.maxWidth = "300px"; b.scrollLeft = 0; b.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, shiftKey: true, deltaY: 120 })); const s = b.scrollLeft; b.style.maxWidth = ""; return s > 0; }), "Shift+wheel scrolls the board sideways");
    // acceptance 3: survives a reload, for that project only
    await ev(([a1, b1]) => { const l = JSON.parse(localStorage.getItem("trellis-layout-v1")); return [!!l.pjColumns[a1], !!l.pjColumns[b1]]; }, [a.pid, plain.pid]).then(r => ok(r[0] && !r[1], "the toggle is stored per project on this device"));
    await p.reload(); await ready(p); await go("project-" + a.pid); await loaded(); await settle(p);
    ok(await p.locator(".w13b-col").count() >= 2, "acceptance 3: Columns is still on after a reload");
    const other = await mkProject(ev, "Other", 0, ["X"]); await go("project-" + other.pid);
    ok(await p.locator(".w13b-col").count() === 0 && await p.locator('[data-act="pj-cols"]').count() === 1, "…and only for that project");
    // acceptance 4: 400 px
    await go("project-" + a.pid); await p.setViewportSize({ width: 400, height: 800 }); await settle(p);
    ok(await ev(() => document.scrollingElement.scrollWidth <= 400), "acceptance 4: no page-level horizontal scroll at 400 px");
    ok(await ev(() => [...document.querySelectorAll(".w13b-col")].filter(c => getComputedStyle(c).display !== "none").length === 1) && await p.locator(".w13b-colsel select").isVisible(), "…one column at a time with a section switcher");
    await p.selectOption(".w13b-colsel select", a.secs[1]); await settle(p);
    ok(await ev(sb => getComputedStyle(document.querySelector(`.w13b-col[data-col="${sb}"]`)).display !== "none", a.secs[1]), "the switcher shows the chosen section");
    void tb;
  });

  await T("W13B-03", async ({ p, ev, wait, ok, loaded }) => {
    const ids = await ev(() => { S.settings.areas = [{ id: "aH", name: "Home", color: "#2a7" }, { id: "aW", name: "Work", color: "#27a" }]; saveSettings(); createProject({ name: "House", areaId: "aH" }); createProject({ name: "Job", areaId: "aW" }); render(); return 1; });
    void ids; await settle(p);
    ok(await p.locator("#side .area-filter").count() === 2, "acceptance 6: Buttons style (the default in the Trellis look) renders today's .area-filter buttons");
    await ev(() => { lpSet("areaSwitcher", "switcher"); render(); }); await loaded(); await settle(p);
    ok(await p.locator("#side .area-filter").count() === 0, "Switcher style: no per-area buttons");
    const sum = () => ev(() => document.querySelector('#side [data-w13b-asw="side"] .w13b-asw-sum').textContent);
    ok(await sum() === "All areas", "acceptance 1: the summary reads All areas");
    ok(await ev(() => { const s = document.querySelector('#side > .w13b-asw'); return s && s.nextElementSibling && s.nextElementSibling.classList.contains("side-foot"); }), "the switcher sits at the bottom of the sidebar");
    await p.click('#side [data-act="w13b-asw"]'); await settle(p);
    await p.click('#side [data-act="w13b-asw-cyc"][data-v="aH"]'); await settle(p);
    ok(await sum() === "Home" && await ev(() => S.ui.areaFilter.aH === "in") && await p.locator("#side .w13b-asw-list").count() === 1, "acceptance 2: one click on Home → summary Home, filter in, list still open");
    await p.click('#side [data-act="w13b-asw-cyc"][data-v="aW"]'); await settle(p); await p.click('#side [data-act="w13b-asw-cyc"][data-v="aW"]'); await settle(p);
    ok(await ev(() => S.ui.areaFilter.aW === "out") && await sum() === "Home +1", "acceptance 3: two clicks on Work → out, summary Home +1");
    ok(/Showing Home/.test(await p.getAttribute('#side .w13b-asw-btn', "title")) && /Hiding Work/.test(await p.getAttribute('#side .w13b-asw-btn', "title")), "the tooltip lists the full selection");
    // keyboard: arrows move, Space cycles, Esc closes
    await p.focus('#side [data-act="w13b-asw-cyc"][data-v="aH"]'); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); await settle(p);
    ok(await ev(() => document.activeElement.dataset.v === "__none"), "arrow keys move through the list (No area is last)");
    await p.keyboard.press("Space"); await settle(p);
    ok(await ev(() => S.ui.areaFilter.__none === "in") && await ev(() => document.activeElement.dataset.v === "__none"), "Space cycles the focused entry and keeps focus");
    await p.keyboard.press("Escape"); await settle(p);
    ok(await p.locator("#side .w13b-asw-list").count() === 0, "Esc closes the list");
    await p.click('#side [data-act="w13b-asw-x"]'); await settle(p);
    ok(await ev(() => Object.keys(S.ui.areaFilter).length === 0) && await sum() === "All areas", "acceptance 4: × clears every area and the summary reads All areas");
    ok(await p.locator('#side [data-act="w13b-asw-x"]').count() === 0, "× shows only when something is chosen");
    // number keys
    await p.click("#viewBody", { position: { x: 5, y: 5 } }).catch(() => {}); await ev(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("2"); await settle(p);
    ok(await sum() === "Work" && await ev(() => S.ui.areaFilter.aW === "in"), "number key 2 picks Work and the summary follows");
    await p.keyboard.press("0"); await settle(p);
    ok(await sum() === "All areas", "0 clears it");
    // outside click closes
    await p.click('#side [data-act="w13b-asw"]'); await settle(p); await p.click("#viewBody"); await settle(p);
    ok(await p.locator("#side .w13b-asw-list").count() === 0, "an outside click closes the list");
    // acceptance 5: 400 px → in the header
    await p.setViewportSize({ width: 400, height: 800 }); await settle(p);
    ok(await ev(() => { const t = document.querySelector('.top > [data-w13b-asw="top"]'); return !!t && getComputedStyle(t).display !== "none" && t.offsetWidth > 0 && t.nextElementSibling.id === "topTitle"; }), "acceptance 5: at 400 px the control is in the header, left of the title");
    ok(await p.locator("#side .area-filter").count() === 0 && await ev(() => getComputedStyle(document.querySelector('#side > .w13b-asw')).display === "none"), "…and the sidebar has no area buttons");
    await p.click('.top [data-act="w13b-asw"]'); await settle(p); await p.click('.top [data-act="w13b-asw-cyc"][data-v="aH"]'); await settle(p);
    ok(await ev(() => S.ui.areaFilter.aH === "in") && await ev(() => document.querySelector(".top .w13b-asw-sum").textContent) === "Home", "the header switcher works the same");
    ok(await ev(() => document.scrollingElement.scrollWidth <= 400), "no page-level horizontal scroll with the list open");
    // the Mindwtr look defaults to the switcher
    await p.setViewportSize({ width: 1280, height: 860 });
    await ev(() => { lpSet("areaSwitcher", null); render(); }); await settle(p);
    ok(await p.locator("#side .area-filter").count() === 2, "unset style in the Trellis look: buttons");
    await ev(() => { LF.setMode("mindwtr"); render(); }); await settle(p);
    ok(await p.locator("#side .area-filter").count() === 0 && await p.locator('#side [data-w13b-asw="side"] .w13b-asw-btn').count() === 1, "the Mindwtr look defaults to the switcher");
    ok(await ev(() => { const s = document.querySelector('#side > .w13b-asw'), f = document.querySelector("#side > .side-foot"); const a = s.getBoundingClientRect(), b = f.getBoundingClientRect(); return a.bottom <= b.top + 1 && getComputedStyle(s).order === "98"; }), "…placed just above the settings foot of its sidebar");
  });

  await T("W13B-04", async ({ p, ev, wait, ok, go, loaded }) => {
    const ids = await ev(() => [createTask({ title: "Est 30", status: "next", estimate: 30 }).id, createTask({ title: "No est 1", status: "next" }).id, createTask({ title: "No est 2", status: "next" }).id]);
    await go("next");
    await p.click('[data-act="fpop"]'); await settle(p);
    await p.click('[data-act="nf"][data-k="time"][data-v="none"]'); await settle(p);
    const shown = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title));
    const s1 = await shown();
    ok(s1.length === 2 && s1.every(t => /^No est/.test(t)), "acceptance 1: No estimate shows the 2 tasks without an estimate: " + s1.join());
    ok(await ev(() => S.ui.nextFilter.time === "none"), "filter value time: \"none\"");
    // saved filter keeps it
    await go("focus");
    ok(await ev(() => { const f = filterState("focus"); return f.time === "none"; }), "Focus shares it");
    await ev(() => ACT["form:ff-save"]({ name: { value: "No estimate yet" } })); await settle(p);
    ok(await ev(() => S.settings.focusFilters.some(x => x.name === "No estimate yet" && x.filter.time === "none")), "the value is saved in a saved filter");
    ok(await ev(() => { const f = Filter.compile("time:none", { now: wallNow(), projects: {}, areas: {} }); return !f.errors.length && f.test({ estimate: null, title: "a", status: "next" }) && !f.test({ estimate: 15, title: "b", status: "next" }); }), "filter language: time:none");
    await go("next");
    await ev(i => { S.sel.clear(); i.slice(1).forEach(x => S.sel.add(x)); render(); }, ids); await loaded(); await settle(p);
    ok(await p.locator('#bulkbar [data-act-change="w13b-est"]').count() === 1, "the bulk bar has a Time estimate control");
    ok(await ev(() => [...document.querySelectorAll('#bulkbar [data-act-change="w13b-est"] option')].map(o => o.value).join()) === ",5,10,15,30,45,60,90,120,180,240,custom,clear", "Keep, presets 5 min … 4 h, Custom…, Clear");
    await p.selectOption('#bulkbar [data-act-change="w13b-est"]', "15"); await settle(p);
    ok(await ev(i => S.tasks[i[1]].estimate === 15 && S.tasks[i[2]].estimate === 15, ids), "acceptance 2: both have estimate 15");
    ok((await shown()).length === 0, "…and the No estimate list is empty");
    ok(/2 tasks/.test(await ev(() => document.querySelector("#toasts").textContent)), "the notice counts the tasks");
    await ev(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("Control+z"); await settle(p);
    ok(await ev(i => S.tasks[i[1]].estimate == null && S.tasks[i[2]].estimate == null, ids), "acceptance 3: one Ctrl+Z restores both to no estimate");
    // custom
    await ev(i => { S.sel.clear(); S.sel.add(i[1]); render(); }, ids); await settle(p);
    await p.selectOption('#bulkbar [data-act-change="w13b-est"]', "custom"); await settle(p);
    await p.fill('#modalWrap input[name="m"]', "25"); await p.click("#modalWrap button.primary"); await settle(p);
    ok(await ev(i => S.tasks[i[1]].estimate === 25, ids), "Custom… sets any number of minutes");
    // acceptance 4: estimates off
    await ev(() => { S.settings.estimates = false; saveSettings(); render(); }); await settle(p);
    await p.click('[data-act="fpop"]').catch(() => {}); await settle(p);
    ok(await p.locator('#bulkbar [data-act-change="w13b-est"]').count() === 0 && await p.locator('[data-act="nf"][data-v="none"]').count() === 0, "acceptance 4: with estimates off neither control renders");
  });

  await T("W13B-05", async ({ p, ev, wait, ok, go, loaded }) => {
    await ev(() => {
      S.settings.areas = [{ id: "aH", name: "H", color: "#2a7" }]; saveSettings();
      const P = createProject({ name: "P", areaId: "aH" });
      const mk = (title, extra) => { const t = createTask(Object.assign({ title, status: "next" }, extra)); completeTask(t.id); return t.id; };
      mk("Paint <fence>", { projectId: P.id, estimate: 30 }); mk("Fix gate", { projectId: P.id, estimate: 15 }); mk("Call mum", {});
      const old = createTask({ title: "Old one", status: "next" }); completeTask(old.id); S.tasks[old.id].completedAt = new Date("2026-11-10T10:00:00").getTime(); saveTask(S.tasks[old.id]);
      S.settings.weekStart = 1; saveSettings();
    });
    await go("review");
    await ev(() => { S.settings.reviewState = Object.assign({}, S.settings.reviewState, { weekly: { step: "done", started: Date.now() } }); saveSettings(); render(); }); await settle(p);
    await loaded(); await settle(p);
    ok(await p.locator("details.w13b-recap").count() === 1 && !(await ev(() => document.querySelector("details.w13b-recap").open)), "a collapsed Details disclosure under the counts");
    await p.click("details.w13b-recap > summary"); await settle(p);
    const heads = await ev(() => [...document.querySelectorAll(".w13b-rg-h b")].map(b => b.textContent));
    const titles = await ev(() => [...document.querySelectorAll(".w13b-rt")].map(b => b.textContent));
    ok(heads.join("|") === "P (2)|No project (1)" && titles.length === 3, "acceptance 1: groups P (2) and No project (1) with the 3 titles: " + heads.join("|") + " / " + titles.join("|"));
    ok(titles.includes("Paint <fence>") && await ev(() => !document.querySelector(".w13b-recap fence")), "titles are escaped");
    ok(/45m|45 min/.test(await ev(() => document.querySelector(".w13b-rg").textContent)), "a group shows the sum of its estimates");
    ok(!titles.includes("Old one"), "acceptance 3: a task completed before the week start is absent");
    await p.click('[data-act="w13b-rgrp"][data-v="area"]'); await settle(p);
    const heads2 = await ev(() => [...document.querySelectorAll(".w13b-rg-h b")].map(b => b.textContent));
    ok(heads2.join("|") === "H (2)|No area (1)" && await ev(() => document.querySelector("details.w13b-recap").open), "acceptance 2: by Area, tasks of a project in area H are under H");
    ok(await ev(() => JSON.parse(localStorage.getItem("trellis-layout-v1")).rvRecapGroup === "area"), "the grouping is remembered on this device");
    await p.click('.w13b-rt:has-text("Paint")'); await settle(p);
    ok(await p.locator("#modalWrap h2").textContent() === "Paint <fence>" && await p.locator("#modalWrap input, #modalWrap textarea").count() === 0, "clicking a title opens the task read-only");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
