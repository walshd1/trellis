/* Round-2 audit bugs (docs/benchmarks/FULL-ANYTYPE.md B1–B7, FULL-AFFINE.md B1–B2, FULL-PLANE.md bugs 1–6), ids R2B-xx.
   Each check failed before its fix. Real mouse and keyboard where the bug was reached that way; R2B-12 publishes on the
   real sync server. Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js through docs-lib.js); outside Chromium the
   R2B-09 paste is the paste event Ctrl+V would send (the page cannot fill the system clipboard there).
   Run: node test/r2-bugs.smoke.js */
"use strict";
const path = require("path");
const fs = require("fs");
const os = require("os");
const { harness, typeIn, newPage, body } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const { isChromium, grantClipboard, firePaste } = require("./browser-lib.js");
const H = harness("r2-bugs.smoke.js", { lazy: ["whiteboard"] }); // the whiteboard canvas is a Lazy group
const { T } = H;
const ui = ev => ev(() => OM.ui().then(() => true));
/** One project with workflow states and four items (Plane bugs). Runs in the page. */
const SEED = () => {
  const p = createProject({ name: "Mobile app" }); p.states = Plane.defaultStates(newId); saveProject(p);
  const st = n => S.projects[p.id].states.find(s => s.name === n).id;
  S.settings.modules = (S.settings.modules || []).concat([{ id: "m1", name: "Offline mode", status: "in-progress", projectId: p.id }]); saveSettings();
  const mk = (title, f) => { const id = createTask(Object.assign({ title, status: "next", projectId: p.id }, f)).id; const t = S.tasks[id]; t.state = st("Todo"); saveTask(t); return id; };
  const ids = { a: mk("Cache layer", { priority: 3 }), c: mk("Conflict UI", { priority: 4 }), d: mk("Release notes", { priority: 0 }), e: mk("Crash on start", { priority: 4 }) };
  return { pid: p.id, ids, states: Object.fromEntries(S.projects[p.id].states.map(s => [s.name, s.id])) };
};

H.run(async () => {
  /* R2B-01 (Anytype B1): Library → Properties → click a property opens its settings, for every format including the AI
     ones (their labels were strings; fmtLabel called them as functions). */
  await T("R2B-01", async ({ p, ev, ok, go }) => {
    await go("library-props"); await settle(p);
    await p.fill('#viewBody form[data-form="om-lp-new"] input[name=n]', "Rating"); await p.selectOption('#viewBody form[data-form="om-lp-new"] select', "number");
    await p.click('#viewBody form[data-form="om-lp-new"] button'); await settle(p);
    const rid = await ev(() => (OM.props().find(x => x.name === "Rating") || {}).id); ok(!!rid, "property created in Library → Properties");
    await ev(() => closeModal()); await go("library-props"); await settle(p);
    await p.click(`#viewBody [data-act="om-prop-edit"][data-v="${rid}"]`); await settle(p);
    ok(/Property settings/.test(await ev(() => document.querySelector("#modalWrap").innerText)), "clicking the property opens its settings");
    const fmts = await ev(() => [...document.querySelectorAll('#modalWrap select[data-f="ptype"] option')].map(o => o.value + "=" + o.textContent));
    ok(fmts.some(x => /^aiSummary=AI summary$/.test(x)) && fmts.some(x => /^aiTranslate=AI translation$/.test(x)), "the format list names the AI formats: " + fmts.filter(x => /^ai/.test(x)).join(","));
    const n = '#modalWrap input[data-act-change="om-pm"][data-f="title"]';
    await p.fill(n, "Stars"); await p.press(n, "Tab"); await settle(p);
    ok(await ev(r => OM.prop(r).name === "Stars", rid), "rename from the settings");
    ok(await ev(() => /AI summary/.test(PROP_TYPES.aiSummary.label()) && typeof PROP_TYPES.aiTranslate.label === "function"), "AI format labels are functions like every other format");
  });

  /* R2B-02 (Anytype B2): renaming a shared property in one project's property manager renames it in the library and in
     the other projects, and stays so after a reload. */
  await T("R2B-02", async ({ p, ev, ok, go }) => {
    const o = await ev(() => { const a = createProject({ name: "Books" }); const b = createProject({ name: "Films" }); const f = AFDB.addField(a, "Rating", "number"); saveProject(a); return { a: a.id, b: b.id, f: f.id }; });
    await settle(p); await ev(o => { OM.migrate(); const b = S.projects[o.b]; b.fields = (b.fields || []).concat([{ id: o.f, name: "Rating", type: "number", icon: "" }]); saveProject(b); }, o); await settle(p);
    await ev(id => { go("project-" + id); AFDB.openProperties(id); }, o.a); await settle(p);
    const nm = `#modalWrap input[data-act-change="afd-pm-name"][data-x="${o.f}"]`;
    if (!(await p.$(nm))) { await p.click(`#modalWrap [data-act="afd-pm-more"][data-x="${o.f}"]`); await settle(p); }
    await p.fill(nm, "Stars"); await p.press(nm, "Tab"); await settle(p);
    await p.click('#modalWrap [data-act="afd-pm-close"]'); await settle(p);
    const names = await ev(o => [S.projects[o.a].fields.find(f => f.id === o.f).name, S.projects[o.b].fields.find(f => f.id === o.f).name, OM.prop(o.f).name], o);
    ok(names.every(n => n === "Stars"), "renamed once, renamed everywhere: " + names.join(","));
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
    const after = await ev(o => [S.projects[o.a].fields.find(f => f.id === o.f).name, S.projects[o.b].fields.find(f => f.id === o.f).name, OM.prop(o.f).name], o);
    ok(after.every(n => n === "Stars"), "and after a reload: " + after.join(","));
  });

  /* R2B-03 (Anytype B3): an uploaded non-image file in a Files property has a working chip: a click saves the file. */
  await T("R2B-03", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Scans", "x"); await settle(p);
    await p.click(`#viewBody [data-om-head="pages:${pid}"] [data-act="om-prop-add"]`); await settle(p);
    await p.fill('#modalWrap form[data-form="om-ap-new"] input[name="n"]', "Scan"); await p.selectOption('#modalWrap form[data-form="om-ap-new"] select[name="f"]', "files");
    await p.click('#modalWrap form[data-form="om-ap-new"] button'); await settle(p);
    const csv = path.join(os.tmpdir(), "r2b-tasks.csv"); fs.writeFileSync(csv, "title,due\nDune,2026-12-01\n");
    await (await p.$("#viewBody [data-om-props] input[type=file]")).setInputFiles(csv); await settle(p);
    const hrefs = await ev(() => [...document.querySelectorAll("#viewBody [data-om-props] .afd-filechip a")].map(a => a.getAttribute("href") || ""));
    ok(hrefs.length === 1 && hrefs[0], "the uploaded CSV's chip is a link: " + JSON.stringify(hrefs));
    await ev(() => { IOXUI.saved.length = 0; });
    await p.click("#viewBody [data-om-props] .afd-filechip a"); await settle(p);
    const saved = await ev(() => IOXUI.saved.map(x => [x.filename, x.size, x.type]));
    ok(saved.length === 1 && saved[0][0] === "r2b-tasks.csv" && saved[0][1] === 26 && saved[0][2] === "application/octet-stream", "clicking it saves the file (never opened as a page): " + JSON.stringify(saved));
    ok(await ev(() => !location.href.startsWith("data:")), "the app stays where it was");
  });

  /* R2B-04 (Anytype B4): a Graphviz block typed by hand (``` + Enter, language dot) is drawn live, like Mermaid. */
  await T("R2B-04", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Typed dot", ""); await wait(400);
    await typeIn(p, pid, ["```", "Enter"]); await p.selectOption("#viewBody .afe-code-lang", "dot"); await wait(200);
    await p.click("#viewBody .afe-code pre"); await p.keyboard.type("digraph { Done -> Shipped }", { delay: 10 }); await wait(900);
    const live = await ev(() => [...document.querySelectorAll("#viewBody .afe-code svg text")].map(t => t.textContent).join(","));
    ok(/Shipped/.test(live) && /Done/.test(live), "the DOT diagram is drawn while typing: " + live);
    await p.keyboard.press("ArrowLeft"); await p.keyboard.type("; Shipped -> Celebrated ", { delay: 10 }); await wait(900);
    ok(/Celebrated/.test(await ev(() => [...document.querySelectorAll("#viewBody .afe-code svg text")].map(t => t.textContent).join(","))), "and follows further edits");
    await p.selectOption("#viewBody .afe-code-lang", "python"); await wait(300);
    ok(await ev(() => !document.querySelector("#viewBody .afe-code .afe-pv")), "switching the language away removes the drawing");
  });

  /* R2B-05 (Anytype B5): More → Duplicate keeps the page's property values, type and local properties. */
  await T("R2B-05", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Original", "Some **text**"); await settle(p);
    await p.click(`#viewBody [data-om-head="pages:${pid}"] [data-act="om-prop-add"]`); await settle(p);
    await p.click('#modalWrap [data-act="om-ap-pick"]:has-text("Email")'); await settle(p);
    await p.fill("#viewBody [data-om-props] input[type=email]", "a@b.org"); await p.press("#viewBody [data-om-props] input[type=email]", "Tab"); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-dup"]'); await settle(p);
    const d = await ev(() => { const id = location.hash.replace("#page-", ""); W9P.flush(); const x = S.pages[id]; return x ? { id, title: x.title, cf: x.cf, lprops: x.lprops } : null; });
    const src = await ev(id => ({ cf: S.pages[id].cf, lprops: S.pages[id].lprops }), pid);
    ok(d && d.id !== pid && /Original/.test(d.title), "the copy opens: " + (d && d.title));
    ok(JSON.stringify(d.cf) === JSON.stringify(src.cf) && Object.values(d.cf || {}).includes("a@b.org"), "the copy keeps the property values: " + JSON.stringify(d.cf));
    ok(JSON.stringify(d.lprops) === JSON.stringify(src.lprops), "and the local properties");
    ok(await ev(id => !!document.querySelector(`#viewBody [data-om-props="pages:${id}"] a[href="mailto:a@b.org"]`), d.id), "the copy's panel shows the value");
  });

  /* R2B-06 (Anytype B6): Settings → Sync → "Show published items": the first click lists the items even when the section
     re-renders while the list loads. */
  await T("R2B-06", async ({ p, ev, ok, wait, go }) => {
    await ev(async () => { const pg = AFP.create({ title: "Plan", body: "Ship it" }); await DocsPublish.publish("page:" + pg.id); });
    await go("settings/sync"); await wait(400);
    await p.click('#viewBody [data-act="dxp-load"]');
    await wait(50); await ev(() => renderBody()); // the section re-renders while the answer is on its way
    await wait(600);
    ok(/Plan/.test(await ev(() => (document.querySelector("#dxp-list") || {}).innerText || "")), "the first click lists the published items");
  }, { server: true, clock: false });

  /* R2B-07 (Anytype B7): "Set as homepage" on a type page shows a house icon (ic("home") was empty), and every icon name
     used by the app exists. */
  await T("R2B-07", async ({ ev, ok, wait, go }) => {
    await ui(ev); await go("type-page"); await wait(400);
    const paths = await ev(() => { const b = [...document.querySelectorAll("#viewBody button")].find(x => /homepage/i.test(x.textContent + (x.getAttribute("aria-label") || ""))); return b ? b.querySelectorAll("svg path").length : -1; });
    ok(paths > 0, "the homepage button's icon draws: " + paths + " paths");
    ok(await ev(() => !!ICONS.home && !!ICONS.import), "home and import icons exist");
  });

  /* R2B-08 (AFFiNE B1): slash "Link to whiteboard frame" inserts the frame link where the slash was typed and shows a chip. */
  await T("R2B-08", async ({ p, ev, ok }) => {
    const board = await ev(() => { const b = AFP.create({ title: "Spec", body: "" }); AFP.update(b.id, { edgeless: [{ id: "fr1", type: "frame", x: 0, y: 0, w: 300, h: 200, title: "Frame 1" }] }); return b.id; });
    const pid = await newPage(p, "Notes", "x"); await settle(p);
    await typeIn(p, pid, ["Enter", "/whiteboard"]); await settle(p); await p.keyboard.press("Enter"); await settle(p);
    await p.click("#modalWrap [data-act=edg-slash-pick]"); await settle(p);
    ok(new RegExp("\\[\\[edgeless:" + board + "~fr1\\|Frame 1\\]\\]").test(await body(p, pid)), "the frame link is in the page body");
    ok(await ev(() => !!document.querySelector("#viewBody .edg-chip")), "and shows as a chip at once");
  });

  /* R2B-09 (AFFiNE B2): a pasted whiteboard link becomes a chip at once (Ctrl+V), not after reopening. */
  await T("R2B-09", async ({ p, ev, ok, wait }) => {
    const board = await ev(() => { const b = AFP.create({ title: "Spec", body: "" }); AFP.update(b.id, { edgeless: [{ id: "fr1", type: "frame", x: 0, y: 0, w: 300, h: 200, title: "Frame 1" }] }); return b.id; });
    const pid = await newPage(p, "Pasted", "x"); await wait(400);
    await typeIn(p, pid, ["Enter"]);
    const link = `[[edgeless:${board}~fr1|Frame 1]]`;
    if (isChromium) { // Chromium: the real clipboard and a real Ctrl+V
      await grantClipboard(p.context());
      await ev(tok => navigator.clipboard.writeText(tok), link);
      await p.keyboard.press("Control+v");
    } else await ev(firePaste, link); // Firefox / WebKit: the page cannot fill the system clipboard; what Ctrl+V does with it
    await wait(400);
    ok(await ev(() => !!document.querySelector("#viewBody .edg-chip")), "the pasted link is a chip right away");
    ok(/\[\[edgeless:/.test(await body(p, pid)), "and is saved");
  });

  /* R2B-10 (Plane 1): dropping a card on Cancelled keeps it visible in the Cancelled column (not archived); Archive is a
     separate action. */
  await T("R2B-10", async ({ p, ev, ok }) => {
    const s = await ev(SEED);
    await ev(pid => { const pj = S.projects[pid]; let v = pj.views.find(x => x.kind === "kanban"); if (!v) { v = ProjectUI.makeView("kanban", "kanban"); pj.views.push(v); } pj.viewId = v.id; saveProject(pj); go("project-" + pid); }, s.pid); await settle(p);
    await p.dragAndDrop(`#viewBody [data-afd-card="${s.ids.a}"]`, `#viewBody .afd-kbbody[data-afd-group="${s.states.Cancelled}"]`); await settle(p);
    const t = await ev(id => ({ g: (planeStateOf(S.tasks[id]) || {}).group, status: S.tasks[id].status, archivedAt: S.tasks[id].archivedAt }), s.ids.a);
    ok(t.g === "cancelled" && t.status !== "archived" && !t.archivedAt, "the item is cancelled, not archived: " + JSON.stringify(t));
    ok(await ev(([id, st]) => !!document.querySelector(`#viewBody .afd-kbbody[data-afd-group="${st}"] [data-afd-card="${id}"]`), [s.ids.a, s.states.Cancelled]), "the Cancelled column shows the card");
    await ev(id => openDrawer(id), s.ids.a); await settle(p);
    await p.click('#drawer [data-act="d-menu"]'); await settle(p); await p.click('#drawer [data-act="d-archive"]'); await settle(p);
    ok(await ev(id => S.tasks[id].status === "archived" && S.tasks[id].cancelled, s.ids.a), "Archive from the item menu archives it as a separate step");
    await ev(() => closeDrawer());
  }, { width: 1600 });

  /* R2B-11 (Plane 6): once a project uses workflow states, Notifications, Epics, Initiatives and Drafts sit in an open
     sidebar group (not the folded Extras), so the Notifications badge shows. */
  await T("R2B-11", async ({ ev, ok, wait }) => {
    await ev(SEED); await ev(() => renderSide()); await wait(200);
    const vis = await ev(() => ["inbox-notifications", "epics", "initiatives", "drafts"].map(r => { const b = document.querySelector(`#side .nav[data-route="${r}"]`); return r + ":" + !!(b && b.offsetParent); }));
    ok(vis.every(x => /true$/.test(x)), "visible without opening a group: " + vis.join(","));
  });

  /* R2B-12 (Plane 2, 3): a published view publishes what the view shows (its filter, no archived items), with the workflow
     state and the priority label the app shows. */
  await T("R2B-12", async ({ p, ev, ok, wait }) => {
    const s = await ev(SEED);
    await ev(([id, pid]) => { const t = S.tasks[id]; Object.assign(t, { status: "archived", archivedAt: Date.now() }); saveTask(t); const pj = S.projects[pid]; const v = pj.views.find(x => x.kind === "list"); v.filter = "priority >= 4"; pj.viewId = v.id; saveProject(pj); }, [s.ids.e, s.pid]);
    const d = await ev(pid => DocsPublish.viewDoc("project", pid), s.pid);
    const titles = d.doc.rows.map(r => r[0]);
    ok(titles.join() === "Conflict UI", "only the view's items, archived ones left out: " + titles.join());
    const row = d.doc.rows[0]; const cols = d.doc.columns;
    ok(cols[1] === "State" && row[1] === "Todo", "State column shows the workflow state: " + cols[1] + "=" + row[1]);
    ok(row[2] === (await ev(() => prioLabel(4))) && row[2] !== "P4", "Priority shows the app's label for the most urgent item: " + row[2]);
    await ev(pid => go("project-" + pid), s.pid); await wait(300);
    await p.click('#viewBody [data-act="dxp-share-view"], #view [data-act="dxp-share-view"]'); await wait(300);
    await p.click('#modalWrap [data-act="dxp-open"][data-v^="view:"]'); await wait(400);
    await p.click('#modalWrap [data-act="dxp-publish"]'); await wait(900);
    const url = await ev(() => (document.querySelector("#modalWrap .dxp-url") || {}).value || "");
    const html = await (await fetch(url)).text();
    ok(/Conflict UI/.test(html) && !/Release notes/.test(html) && !/Crash on start/.test(html), "the public page lists the filtered items only");
    ok(!/<script/i.test(html), "and stays script-free");
  }, { server: true, clock: false });

  /* R2B-13 (Plane 4): typing "Priya, Sam" in the old Person field gives two assignees. */
  await T("R2B-13", async ({ p, ev, ok }) => {
    const id = await ev(() => createTask({ title: "Crash", status: "next", projectId: createProject({ name: "App" }).id }).id);
    await ev(id => openDrawer(id), id); await settle(p);
    if (!(await p.$('#drawer [data-f="assignee"]'))) { await p.click('#drawer [data-act="d-sec"][data-v="organization"]'); await settle(p); }
    const f = p.locator('#drawer [data-f="assignee"]'); await f.click(); await f.fill("Priya, Sam"); await p.keyboard.press("Tab"); await settle(p);
    const t = await ev(id => ({ a: S.tasks[id].assignee, s: S.tasks[id].assignees }), id);
    ok(t.a === "Priya" && JSON.stringify(t.s) === '["Priya","Sam"]', "two people: " + JSON.stringify(t));
  });

  /* R2B-14 (Plane 5): Modules switched off in a project hides its modules on the global Modules page. */
  await T("R2B-14", async ({ ev, ok, wait, go }) => {
    const s = await ev(SEED);
    await go("modules"); await wait(300);
    ok(/Offline mode/.test(await ev(() => document.querySelector("#viewBody").innerText)), "listed while Modules is on");
    await ev(pid => { const p = S.projects[pid]; p.features = { modules: false }; saveProject(p); }, s.pid);
    await go("inbox"); await go("modules"); await wait(300);
    ok(!/Offline mode/.test(await ev(() => document.querySelector("#viewBody").innerText)), "hidden once the project switches Modules off");
  });
});
