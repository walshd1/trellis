/* Wave G, package g-notes (ids GN-xx): round-11 audit bugs in notes, pages and the editor, objects and files, the slip box,
   kanban covers and the Settings → Data redraw, plus the database filter builder (FULL-AFFINE row 77).
   GN-01 Settings → Data: a file picked for an import straight after opening the page, while its lazy sections still arrive and
         redraw it, is not lost: the import dialog appears (no wait for lazy idle)
   GN-02 (FULL-ANYTYPE bug 1) the file index refreshes: a file uploaded after the first picker use is offered by [[ and the
         Files picker; the object property search offers files of the Files library
   GN-03 (FULL-ZETTELKASTEN bug 1) the word goal takes any whole number (20)
   GN-04 (FULL-ZETTELKASTEN bug 2) after Fit the whole graph canvas is inside a 1280×860 window
   GN-05 (FULL-AFFINE N1) Esc closes the doc peek straight after Ctrl+click
   GN-06 (FULL-AFFINE N2) Obsidian front-matter tags (`tags: [a, b]`, a YAML list, `tag:`) become doc tags, not a body line
   GN-07 (FULL-APPFLOWY N1) Tab / Shift+Tab move between page table cells; Tab in the last cell adds a row
   (FULL-APPFLOWY N2, the page-mention notice title: collab.smoke.js COLL-08 and server/test/space-collab, space-restricted)
   GN-09 (FULL-VIKUNJA bug 1) a kanban card cover uses the app's file URL (attSrc) and loads
   GN-10 (FULL-AFFINE row 77) the database filter builder offers the database's own properties with conditions per type
   Run: NODE_PATH=<repo>/node_modules node app/test/g-notes.smoke.js   (ONLY=GN-01,… runs some) */
"use strict";
const { harness, typeIn, newPage, ED, PNG } = require("./docs-lib");
const Zip = require("../js/io/zip.js");
const { until } = require("./wait-lib");
const H = harness("g-notes.smoke.js");
const enc = s => new TextEncoder().encode(s);
const zip = files => Buffer.from(Zip.write(files.map(([name, data]) => ({ name, data: typeof data === "string" ? enc(data) : new Uint8Array(data) }))));
const { T } = H;

H.run(async () => {
  await T("GN-01", async ({ p, ok, ev }) => {
    const SEL = '#viewBody input[data-do="imp-todoist"]';
    await ev(() => { window.__gnDraws = 0; new MutationObserver(() => window.__gnDraws++).observe(document.getElementById("viewBody"), { childList: true }); go("settings/data"); });
    const h = await p.waitForSelector(SEL, { state: "attached", timeout: 10000 }); // no wait for the lazy sections: they are still arriving
    const d0 = await ev(() => window.__gnDraws);
    // the user takes a moment in the file picker; Settings redraws the whole page meanwhile (a lazy section arriving; one is
    // forced if none came). Redraws are targeted (js/settings/settings-page.js): refreshSettings alone keeps an unchanged
    // section, input included, so the forced one adds a section to Data, which draws the whole page again.
    if (!(await until(p, d => window.__gnDraws > d, d0, 1500))) await ev(() => { SETTINGS_CATEGORY_OF["gn-x"] = "data"; SETTINGS_SECTIONS.push({ id: "gn-x", title: () => "GN", html: () => "<p>gn</p>" }); window.refreshSettings(); });
    ok(await until(p, d => window.__gnDraws > d, d0, 3000), "Settings → Data redrew after the input was found");
    await h.setInputFiles({ name: "t.csv", mimeType: "text/csv", buffer: Buffer.from("TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\ntask,Pick up parcel,,4,1,Me (1),,,en,UTC\n") });
    ok(await until(p, () => !!document.querySelector('#modalWrap [data-do="imp-apply"]'), null, 10000), "the import dialog appears for the file picked across the redraw");
  });

  await T("GN-02", async ({ p, ok, ev, wait, go }) => {
    const up = async name => { await go("files"); await p.waitForSelector('#viewBody input[data-act-change="fo-add"]', { state: "attached", timeout: 10000 }); await p.setInputFiles('#viewBody input[data-act-change="fo-add"]', { name, mimeType: "image/png", buffer: Buffer.from(PNG, "base64") }); await wait(800); };
    const pick = async (q) => { const pid = await newPage(p, "Linker " + q, "Start"); await wait(300); await typeIn(p, pid, [" [[" + q]); await wait(400); const r = await ev(() => W11N.picker && W11N.picker.items ? W11N.picker.items.map(x => x.kind + ":" + x.label) : []); await p.keyboard.press("Escape"); return r; };
    await up("one.png");
    let items = await pick("one"); if (!items.includes("file:one.png")) items = await pick("one"); // the file index loads on first use
    ok(items.includes("file:one.png"), "[[ offers the first file: " + JSON.stringify(items));
    await up("two.png");
    items = await pick("two");
    ok(items.includes("file:two.png"), "a file uploaded after the first picker use is offered at once: " + JSON.stringify(items));
    const ids = await ev(() => { const pg = AFP.create({ title: "Report" }); const po = OM.createProp({ name: "Source", ptype: "object" }); OM.patchRec("pages", pg.id, { lprops: [po.id] }); return { pg: pg.id, po: po.id }; });
    await ev(id => go("page-" + id), ids.pg); await wait(600);
    await p.fill(`#viewBody input[data-om-objq][data-p="${ids.po}"]`, "two"); await wait(300);
    const hit = await ev(() => [...document.querySelectorAll("#viewBody .om-objhit")].map(b => b.textContent));
    ok(hit.some(t => /two\.png/.test(t)), "the Object property search offers a file added in the Files library: " + JSON.stringify(hit));
    await p.click("#viewBody .om-objhit[data-file]"); await wait(400);
    ok(await ev(([pg, po]) => /^fo-/.test(((AFP.get(pg).cf || {})[po] || [])[0] || ""), [ids.pg, ids.po]), "picking it links the file object");
  });

  await T("GN-03", async ({ p, ok, ev, wait, go }) => {
    const id = await ev(() => { ZK.setCfg({ on: true }); ZK.test.popDelay = 0; const n = ZK.createNote({ title: "Goal note", type: "permanent", body: "a few words here" }); W9P.flush(); return n.id; });
    await go("page-" + id); await wait(300);
    await p.click('.zk-head [data-act="w12n-goal"]'); await wait(200); await p.fill('#modalWrap input[name="goal"]', "20"); await p.click("#modalWrap button.primary"); await wait(300);
    ok(await ev(id => AFP.get(id).zk.goal === 20, id), "a goal of 20 saves");
    ok(/\/ 20 words$/.test(await ev(() => document.querySelector("[data-w12n-goal]").innerText)), "the head shows / 20 words");
  });

  await T("GN-04", async ({ p, ok, ev, wait, go }) => {
    await ev(() => { ZK.setCfg({ on: true }); let prev = null; for (let i = 0; i < 30; i++) { const n = ZK.createNote({ title: "N" + i, type: "permanent", body: prev ? `[[${prev}]]` : "" }); prev = n.zk.id; } W9P.flush(); });
    await go("zk-graph"); await wait(300);
    await p.click('#viewBody [data-act="zk-g-fit"]'); await wait(200);
    const r = await ev(() => { const b = document.querySelector("#zk-canvas").getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height, vh: innerHeight }; });
    ok(r.top >= 0 && r.bottom <= r.vh && r.h >= 300, "after Fit the canvas is inside the window: " + JSON.stringify(r));
    const pts = await ev(() => { const g = ZK.graph().cache; return g.nodes.map(n => ZK.nodePos(n.p.id).y); });
    ok(pts.every(y => y >= 0 && y <= r.vh), "and so is every node");
  });

  await T("GN-05", async ({ p, ok, ev, wait }) => {
    await ev(() => AFP.create({ title: "Peeked doc", body: "Inside" }));
    const pid = await newPage(p, "Peek host", "See [[Peeked doc]].");
    await p.waitForSelector(ED(pid), { timeout: 10000 }); await wait(500);
    await p.click("#viewBody .afp-seg .w11n-link", { modifiers: ["Control"] }); await wait(500);
    ok(await ev(() => !!document.querySelector("#modalWrap .dxr-peek")), "Ctrl+click opens the peek");
    await p.keyboard.press("Escape"); await wait(300);
    ok(await ev(() => document.getElementById("modalWrap").hidden), "Esc closes it at once");
  });

  await T("GN-06", async ({ p, ok, ev, wait }) => {
    await ev(() => go("pages")); await wait(300);
    await p.click('#viewHead [data-act="afp-import"], #viewBody [data-act="afp-import"]'); await wait(200);
    await p.setInputFiles("#modalWrap input[type=file]", { name: "vault.zip", mimeType: "application/zip", buffer: zip([
      ["Vault/.obsidian/app.json", "{}"],
      ["Vault/Home.md", "---\ntags: [home]\n---\nWelcome"],
      ["Vault/List.md", "---\ntitle: Listed\ntags:\n  - work\n  - \"#q4\"\n---\nBody"],
      ["Vault/Single.md", "---\ntag: solo\n---\nOne"]]) }); await wait(1500);
    const r = await ev(() => Object.fromEntries(["Home", "Listed", "Single"].map(t => { const pg = AFP.pages().find(x => x.title === t); return [t, pg ? { tags: (pg.tags || []).join(), body: pg.body } : null]; })));
    ok(r.Home && r.Home.tags === "home" && r.Home.body === "Welcome", "tags: [home] is a doc tag, not a body line: " + JSON.stringify(r.Home));
    ok(r.Listed && r.Listed.tags === "work,q4" && r.Listed.body === "Body", "a YAML list of tags: " + JSON.stringify(r.Listed));
    ok(r.Single && r.Single.tags === "solo", "tag: solo: " + JSON.stringify(r.Single));
    await ev(() => go("page-" + AFP.pages().find(x => x.title === "Home").id)); await wait(400);
    ok(await ev(() => /home/.test((document.querySelector("#viewBody .dxo-tagrow") || {}).textContent || "")), "the page shows its tag in the Tags row");
  });

  await T("GN-07", async ({ p, ok, ev, wait }) => {
    const pid = await newPage(p, "Table page", "Intro\n\n| A | B |\n| --- | --- |\n| 1 | 2 |");
    await p.waitForSelector(ED(pid) + " table td", { timeout: 10000 }); await wait(400);
    const cellEl = txt => p.locator(`${ED(pid)} table :is(th,td)`, { hasText: txt }).first();
    await cellEl("A").click(); await p.keyboard.press("End");
    await p.keyboard.press("Tab"); await p.keyboard.type("x"); await wait(100);
    await p.keyboard.press("Shift+Tab"); await p.keyboard.type("y"); await wait(100);
    const cells = () => ev(pid => [...document.querySelectorAll(`#viewBody .afp-doc[data-afp-page="${pid}"] table :is(th,td)`)].map(c => c.textContent.replace(/​/g, "").trim()), pid);
    let c = await cells();
    ok(c[0] === "Ay" && c[1] === "Bx", "Tab moves to the next cell, Shift+Tab back: " + JSON.stringify(c));
    await cellEl("2").click(); await p.keyboard.press("End");
    await p.keyboard.press("Tab"); await p.keyboard.type("z"); await wait(500);
    c = await cells();
    ok(c.length === 6 && c[4] === "z" && c[1] === "Bx", "Tab in the last cell adds a row and moves into it: " + JSON.stringify(c));
    await p.keyboard.press("Tab"); await p.keyboard.type("w"); await wait(500);
    ok(/\|\s*z\s*\|\s*w\s*\|/.test(await ev(id => { W9P.flush(); return AFP.get(id).body; }, pid)), "the new row is saved with the page");
  });

  await T("GN-10", async ({ p, ok, ev, wait, go }) => {
    const s = await ev(() => {
      const pr = createProject({ name: "Renovation" }); const P = S.projects[pr.id];
      const A = AFDB.addField(P, "Room", "select"), B = AFDB.addField(P, "Budget", "number"), C = AFDB.addField(P, "Approved", "checkbox"), F = AFDB.addField(P, "Inspect", "date"); AFDB.addField(P, "Notes", "text");
      P.fields.find(x => x.id === A.id).options = [{ id: "o1", name: "Kitchen", color: "#2a78d6" }, { id: "o2", name: "Bath", color: "#eb6834" }]; saveProject(P);
      const mk = (title, cf) => createTask({ title, projectId: pr.id, status: "next", cf }).id;
      mk("Paint walls", { [A.id]: "o1", [B.id]: 1200, [C.id]: true, [F.id]: "2026-11-20" }); mk("Buy tiles", { [A.id]: "o2", [B.id]: 300 }); mk("Call electrician", { [A.id]: "o1", [B.id]: 80 });
      return { pid: pr.id };
    });
    await go("project-" + s.pid); await ev(() => ACT["pj-views"]()); await wait(300);
    await p.waitForSelector("#modalWrap [data-vx-fbv]", { timeout: 10000 });
    await p.click("#modalWrap [data-vx-fbv] >> nth=0"); await wait(200);
    const fields = await ev(() => [...document.querySelectorAll('#modalWrap .vx-fb-view select[data-vx-fb="f"] optgroup option')].map(o => o.textContent));
    ok(["Room", "Budget", "Approved", "Inspect", "Notes"].every(n => fields.includes(n)), "the builder offers the database's own properties: " + fields.join());
    const opsFor = async name => { await p.selectOption('#modalWrap .vx-fb-view select[data-vx-fb="f"] >> nth=0', "cf:" + name); await wait(150); return ev(() => [...document.querySelectorAll('#modalWrap .vx-fb-view select[data-vx-fb="op"]')][0].innerText.split("\n").map(x => x.trim()).filter(Boolean)); };
    const ops = { text: await opsFor("Notes"), date: await opsFor("Inspect"), check: await opsFor("Approved"), select: await opsFor("Room") };
    ok(ops.text.includes("contains") && ops.text.includes("is empty"), "text: contains / is empty: " + ops.text.join());
    ok(ops.date.includes("before") && ops.date.includes("after"), "date: before / after: " + ops.date.join());
    ok(ops.check.includes("is checked") && ops.check.includes("is not checked"), "checkbox: checked / not: " + ops.check.join());
    ok(ops.select.includes("is") && ops.select.includes("is not") && await ev(() => [...document.querySelectorAll('#modalWrap .vx-fb-view select[data-vx-fb="v"] option')].map(o => o.value).join() === "Kitchen,Bath"), "select: is / is not, with its options: " + ops.select.join());
    const nums = await opsFor("Budget");
    ok([">", "<", "≥", "≤"].every(x => nums.includes(x)), "number: > < ≥ ≤: " + nums.join());
    await p.selectOption('#modalWrap .vx-fb-view select[data-vx-fb="op"] >> nth=0', ">"); await wait(100);
    await p.fill('#modalWrap .vx-fb-view input[data-vx-fb="v"]', "100"); await p.keyboard.press("Tab"); await wait(300);
    const vf = await ev(pid => { const P = S.projects[pid]; return (P.views.find(v => v.id === P.viewId) || P.views[0]).filter; }, s.pid);
    ok(vf === 'prop."Budget" > 100', "the view filter is written as a property condition: " + vf);
    await p.click('#modalWrap .vx-fb-view [data-vx-fbadd]'); await wait(150);
    await p.selectOption('#modalWrap .vx-fb-view select[data-vx-fb="f"] >> nth=1', "cf:Room"); await wait(150);
    await p.selectOption('#modalWrap .vx-fb-view select[data-vx-fb="v"] >> nth=0', "Kitchen"); await wait(300);
    const vf2 = await ev(pid => { const P = S.projects[pid]; return (P.views.find(v => v.id === P.viewId) || P.views[0]).filter; }, s.pid);
    ok(vf2 === 'prop."Budget" > 100 && prop."Room" = "Kitchen"', "a second condition (select is): " + vf2);
    await ev(() => closeModal()); await go("project-" + s.pid); await wait(300);
    const shown = await ev(() => [...document.querySelectorAll("#viewBody [data-id]")].map(r => (S.tasks[r.dataset.id] || {}).title).filter(Boolean));
    ok(shown.includes("Paint walls") && !shown.includes("Buy tiles") && !shown.includes("Call electrician"), "the view shows only the matching rows: " + [...new Set(shown)].join());
    await ev(() => ACT["pj-views"]()); await wait(300); await p.click("#modalWrap [data-vx-fbv] >> nth=0"); await wait(200);
    ok(await ev(() => document.querySelectorAll("#modalWrap .vx-fb-view .vx-fb-row").length === 2 && !document.querySelector("#modalWrap .vx-fb-view .vx-note")), "reopened, the builder reads the filter back as two rows");
  });

  await T("GN-09", async ({ p, ok, ev, wait, go }) => {
    const r = await ev(() => { const pr = createProject({ name: "Cover board" }); const t = createTask({ title: "Painted card", status: "next", projectId: pr.id }); const v = ProjectUI.makeView("Board", "kanban", ""); pr.views = (pr.views || []).concat(v); pr.viewId = v.id; saveProject(pr); return { pid: pr.id, tid: t.id }; });
    await ev(id => openDrawer(id), r.tid); await wait(300);
    await p.setInputFiles("#drawer #d-file", { name: "wall.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") }); await wait(600);
    await p.click('#drawer [data-act="d-cover"]'); await wait(300);
    ok(await ev(id => !!S.tasks[id].coverId, r.tid), "Cover sets the card cover");
    await ev(() => closeDrawer()); await go("project-" + r.pid); await wait(400);
    await p.waitForFunction(id => { const i = document.querySelector(`#viewBody [data-kb-card="${id}"] img.kb-cover`); return i && i.complete; }, r.tid, { timeout: 5000 }).catch(() => {});
    const img = await ev(id => { const i = document.querySelector(`#viewBody [data-kb-card="${id}"] img.kb-cover`); return i ? { src: i.getAttribute("src").slice(0, 30), w: i.naturalWidth } : null; }, r.tid);
    ok(img && !/^\/_blob\//.test(img.src) && img.w > 0, "the card's cover image loads from the app's file URL: " + JSON.stringify(img));
  });
});
