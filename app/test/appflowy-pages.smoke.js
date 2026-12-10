/* AppFlowy parity, package B: document pages and the page tree (js/notes/pages.js). Test ids AFP-xx are cited in
   docs/benchmarks/FULL-APPFLOWY.md. Run: NODE_PATH=/opt/node22/lib/node_modules node test/appflowy-pages.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP = process.env.AFP_APP || "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
    await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/** Type into the page's first editor (builder A's editor, the fallback rich editor or the Markdown textarea). */
async function typeBody(p, text, idx = 0) {
  const sel = "#viewBody .afp-body .afp-seg [contenteditable=true], #viewBody .afp-body .afp-seg textarea";
  await p.waitForSelector(sel, { timeout: 5000 });
  const els = await p.$$(sel); await els[Math.min(idx, els.length - 1)].click();
  for (const part of text.split("\n")) { await p.keyboard.type(part); if (part !== text.split("\n").slice(-1)[0]) await p.keyboard.press("Enter"); }
  await p.waitForTimeout(600);
}
const blur = p => p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); render(); });

(async () => {
  browser = await chromium.launch();

  /* AFP-01 (row 1): a free-standing page with a title and a body, listed in the sidebar tree, with its own route; it persists. */
  await T("AFP-01", async ({ p, ev, ok, wait }) => {
    await p.click('#side [data-nav-group="afp-pages"] [data-act="afp-new"]'); await wait(300);
    ok(await ev(() => /^page-/.test(S.route) && !!document.querySelector(".afp-doc")), "the sidebar + opens a new page on its own route");
    await p.keyboard.type("Kitchen plan"); await wait(500);
    await typeBody(p, "Wall is 3.2 m wide\nOrder tiles");
    await blur(p); await wait(500);
    const pg = await ev(() => { const id = S.route.slice(5); return AFP.get(id); });
    ok(pg && pg.title === "Kitchen plan" && /3\.2 m wide/.test(pg.body) && /Order tiles/.test(pg.body), "title and Markdown body saved: " + JSON.stringify(pg && pg.body));
    ok(await ev(id => !!document.querySelector(`#side [data-afp-drag="${id}"] .nav`) && /Kitchen plan/.test(document.querySelector(`#side [data-afp-drag="${id}"]`).textContent), pg.id), "listed in the sidebar Pages tree");
    await ev(() => TrellisStorage.current && TrellisStorage.current.flush && TrellisStorage.current.flush()); await wait(400);
    await p.reload(); await ready(p); await wait(400);
    ok(await ev(id => { const x = AFP.get(id); return x && x.title === "Kitchen plan" && /3\.2 m wide/.test(x.body) && S.route === "page-" + id && !!document.querySelector(".afp-title"); }, pg.id), "the page and its route survive a reload");
    ok(await ev(() => !!document.querySelector('[data-route^="page-"]')), "page routes exist (DOC-01's absence probe now finds them)");
  });

  /* AFP-02 (rows 28, 35): sub-pages from inside a page, nesting in the tree, turn a block into a sub-page, drag to nest/reorder. */
  await T("AFP-02", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => AFP.create({ title: "Trip", body: "# Japan trip\n\nTokyo hotels\nShinjuku or Ueno\n\nBudget notes" }).id);
    await go("page-" + pid);
    await p.click(`.afp-tools [data-act="afp-sub"]`); await wait(300);
    const kid = await ev(() => S.route.slice(5));
    await p.keyboard.type("Packing list"); await wait(500); await blur(p);
    ok(await ev(([pid, kid]) => AFP.get(kid).parentId === pid && new RegExp("\\[\\[page:" + kid).test(AFP.get(pid).body), [pid, kid]), "Add a sub-page makes a child page and puts a link block in the parent");
    await go("page-" + pid);
    ok(await ev(kid => !!document.querySelector(`.afp-card [data-route="page-${kid}"]`) && /Packing list/.test(document.querySelector(".afp-card").textContent), kid), "the parent shows the sub-page as a page card (link-to-page block)");
    ok(await ev(([pid, kid]) => !!document.querySelector(`#side [data-afp-drag="${pid}"] .twisty.open`) && !!document.querySelector(`#side [data-afp-drag="${kid}"]`) && getComputedStyle(document.querySelector(`#side [data-afp-drag="${kid}"]`)).getPropertyValue("--depth").trim() === "1", [pid, kid]), "nested under its parent in the sidebar tree");
    // turn a block into a sub-page
    await p.click('.afp-tools [data-act="afp-more"]'); await wait(200); await p.click('[data-act="afp-turn"]'); await wait(200);
    const blocks = await ev(() => [...document.querySelectorAll(".afp-turn-b")].map(b => b.textContent));
    ok(blocks.some(b => /Tokyo hotels/.test(b)), "the dialog lists the page's blocks: " + JSON.stringify(blocks));
    await p.click('.afp-turn-b:has-text("Tokyo hotels")'); await wait(300);
    const r = await ev(pid => { const par = AFP.get(pid); const k = AFP.children(pid).find(x => x.title === "Tokyo hotels"); return { body: par.body, k: k && { id: k.id, body: k.body } }; }, pid);
    ok(r.k && r.k.body === "Shinjuku or Ueno" && new RegExp("\\[\\[page:" + r.k.id + "\\|Tokyo hotels\\]\\]").test(r.body) && !/Shinjuku/.test(r.body), "turned the block into a sub-page (first line = title, rest = body) linked from where it was: " + JSON.stringify(r));
    // drag: reorder siblings / nest
    const ids = await ev(pid => AFP.children(pid).map(k => k.id), pid);
    await ev(([a, b]) => AFP.dropOn(a, b, "before"), [ids[1], ids[0]]);
    ok(await ev(([pid, b]) => AFP.children(pid)[0].id === b, [pid, ids[1]]), "dropping on the top of a sibling reorders");
    await ev(([a, b]) => AFP.dropOn(a, b, "inside"), [ids[0], ids[1]]);
    ok(await ev(([a, b]) => AFP.get(a).parentId === b, [ids[0], ids[1]]), "dropping on the middle nests the page inside");
    ok(await ev(pid => AFP.move(pid, AFP.children(pid)[0].id) === false, pid), "a page can't be moved inside its own sub-page");
    // real drag in the sidebar
    const top = await ev(() => AFP.create({ title: "Loose page" }).id); await ev(() => render()); await wait(200);
    await p.dragAndDrop(`#side [data-afp-drag="${top}"] .nav`, `#side [data-afp-drag="${pid}"] .nav`); await wait(300);
    ok(await ev(([t, pid]) => AFP.get(t).parentId === pid, [top, pid]), "dragging a page onto another page in the sidebar nests it");
  });

  /* AFP-03 (row 1, sync): pages travel in sync snapshots, merge per page, deletions travel as tombstones; trash / restore / purge. */
  await T("AFP-03", async ({ p, ev, ok, wait, go }) => {
    const r = await ev(() => {
      const TSY = TrellisSync; const base = { a: { id: "a", title: "Shared", body: "v1", parentId: null, updatedAt: 1000, createdAt: 1000, deletedAt: null }, z: { id: "z", title: "Old", body: "", updatedAt: 1000, createdAt: 1000, deletedAt: null } };
      const A = TSY.buildSnapshotFrom({ tasks: {}, projects: {}, settings: { pages: base } }, { deviceId: "A" }, 2000);
      const metaA = A.meta;
      const st1 = { pages: { a: Object.assign({}, base.a, { body: "edited on A", updatedAt: 5000 }), z: base.z, n: { id: "n", title: "New on A", body: "", updatedAt: 5000, createdAt: 5000 } } };
      const A2 = TSY.buildSnapshotFrom({ tasks: {}, projects: {}, settings: st1 }, Object.assign({}, metaA, { settingsTrack: TSY.trackAfterApply(metaA, A.snapshot).settingsTrack }), 6000);
      const B = TSY.buildSnapshotFrom({ tasks: {}, projects: {}, settings: { pages: { a: Object.assign({}, base.a, { title: "Renamed on B", updatedAt: 4000 }), b: { id: "b", title: "From B", body: "x", updatedAt: 4500, createdAt: 4500 } } } }, { deviceId: "B", settingsTrack: TSY.trackAfterApply({}, A.snapshot).settingsTrack }, 6500);
      const m = TSY.mergeSnapshots(A2.snapshot, B.snapshot, { now: 7000 }).snapshot;
      return { inKeys: TSY.SYNC_KEYS.includes("pages"), snap: !!A.snapshot.settings.pages, ids: Object.keys(m.settings.pages).sort(), a: m.settings.pages.a, tombZ: !!(m.settingsTombstones.pages || {}).z };
    });
    ok(r.inKeys && r.snap, "settings.pages is a sync key and goes into snapshots");
    ok(r.ids.join() === "a,b,n" && r.a.body === "edited on A", "merge: pages from both devices kept, the newer edit of a page wins, a page deleted on B goes: " + JSON.stringify(r));
    ok(r.tombZ, "the removed page travels as a settings tombstone");
    // the sync server merges with the same vendored code
    const vend = fs.readFileSync(path.join(__dirname, "../../server/vendor/sync-merge.js"), "utf8"); ok(/"pages"/.test(vend), "server/vendor/sync-merge.js carries the pages key");
    // trash / restore / purge through the UI
    const ids = await ev(() => { const a = AFP.create({ title: "Old notes" }); const b = AFP.create({ title: "Child note", parentId: a.id }); return [a.id, b.id]; });
    await go("page-" + ids[0]); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('[data-act="afp-trash"]'); await wait(300);
    ok(await ev(ids => AFP.get(ids[0]).deletedAt && AFP.get(ids[1]).deletedAt && AFP.get(ids[1]).trashedWith === ids[0] && !document.querySelector(`#side [data-afp-drag="${ids[0]}"]`), ids), "Move to Trash takes the sub-pages along and leaves the tree");
    await go("trash"); await p.click('.trash-bar [data-act="trash-tab"][data-v="pages"]'); await wait(250);
    ok(await ev(() => /Old notes/.test(document.querySelector(".afp-trash").textContent) && !/Child note/.test(document.querySelector(".afp-trash").textContent)), "Trash has a Pages tab listing the deleted page");
    await p.click('.afp-trash [data-act="afp-restore"]'); await wait(250);
    ok(await ev(ids => !AFP.get(ids[0]).deletedAt && !AFP.get(ids[1]).deletedAt && AFP.get(ids[1]).parentId === ids[0], ids), "Restore brings back the page with its sub-pages");
    await ev(id => AFP.trash(id), ids[0]); await ev(() => render()); await wait(200);
    await p.click('.afp-trash [data-act="afp-purge"]'); await p.click('.afp-trash [data-act="afp-purge"]'); await wait(250);
    ok(await ev(ids => !AFP.get(ids[0]) && !AFP.get(ids[1]), ids), "Delete (two clicks) purges the page and its sub-pages");
    // retention sweep
    await ev(() => { const x = AFP.create({ title: "Ancient" }); AFP.trash(x.id); x.deletedAt = Date.now() - 200 * 864e5; SWEEP_HOOKS.forEach(f => f()); });
    ok(await ev(() => !AFP.pages().concat(Object.values(S.settings.pages)).some(x => x.title === "Ancient")), "the trash retention sweep purges old deleted pages");
  });

  /* AFP-04 (row 1, workspaces): pages belong to the workspace they were made in. */
  await T("AFP-04", async ({ p, ev, ok, wait, go }) => {
    const a = await ev(() => AFP.create({ title: "Home page doc" }).id);
    const ws = await ev(() => OrgWs.add("Work").id);
    await ev(ws => OrgWs.switchTo(ws), ws); await wait(300);
    ok(await ev(a => !AFP.pages().some(x => x.id === a) && !document.querySelector(`#side [data-afp-drag="${a}"]`), a), "a page of another workspace is hidden from the tree");
    const b = await ev(() => AFP.create({ title: "Work doc" }).id);
    ok(await ev(([b, ws]) => AFP.get(b).workspaceId === ws, [b, ws]), "a new page takes the open workspace");
    await ev(() => OrgWs.switchTo("default")); await wait(300);
    ok(await ev(([a, b]) => AFP.pages().some(x => x.id === a) && !AFP.pages().some(x => x.id === b), [a, b]), "back in the default workspace only its pages show");
    await go("page-" + a); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150);
    await p.selectOption('[data-act-change="afp-move-ws"]', ws); await wait(300);
    ok(await ev(([a, ws]) => AFP.get(a).workspaceId === ws && !AFP.pages().some(x => x.id === a), [a, ws]), "Move to another workspace (More → Workspace)");
  });

  /* AFP-05 (row 1, search): pages show in the search page and the command palette. */
  await T("AFP-05", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => AFP.create({ title: "Garden ideas", body: "Plant **tomatoes** near the fence" }).id);
    await p.fill("#search", "tomatoes"); await p.press("#search", "Enter"); await wait(400);
    ok(await ev(id => !!document.querySelector(`.afp-search [data-v="${id}"]`), id), "a word from the body finds the page in Search");
    await p.click(`.afp-search [data-v="${id}"]`); await wait(300);
    ok(await ev(id => S.route === "page-" + id, id), "the hit opens the page");
    await p.keyboard.press("Control+k"); await wait(200); await p.keyboard.type("Garden"); await wait(300);
    ok(await ev(id => !!document.querySelector(`#pl-pal-list .afp-pal[data-v="${id}"]`), id), "the command palette lists the page");
  });

  /* AFP-06 (row 34 + mentions): [[ in a page inserts a page mention, backlinks, page cards, page links in task notes. */
  await T("AFP-06", async ({ p, ev, ok, wait, go }) => {
    const [a, b] = await ev(() => [AFP.create({ title: "Supplier contacts", body: "Call Mia" }).id, AFP.create({ title: "Renovation" }).id]);
    await go("page-" + b);
    await typeBody(p, "See [[");
    // wave 11 (FULL-ZETTELKASTEN row 23): [[ opens an inline list at the caret (js/notes/wikilinks.js) instead of the modal picker
    ok(await ev(() => !!document.getElementById("w11n-lp") && !document.getElementById("afp-pq")), "typing [[ opens the inline page picker");
    await p.keyboard.type("Supplier"); await wait(250); await p.keyboard.press("Enter"); await wait(500);
    await blur(p); await wait(300);
    ok(await ev(([a, b]) => new RegExp("See \\[\\[page:" + a + "\\|Supplier contacts\\]\\]").test(AFP.get(b).body), [a, b]), "the mention token replaced the [[: " + await ev(b => AFP.get(b).body, b));
    await go("page-" + a);
    ok(await ev(b => !!document.querySelector(`.afp-back [data-route="page-${b}"]`), b), "the linked page lists a backlink (Linked from)");
    // Link to page block (card) from the toolbar
    await go("page-" + b); await p.click('.afp-tools [data-act="afp-link"]'); await wait(200); await p.fill("#afp-pq", "Supp"); await wait(150); await p.click(`[data-act="afp-pick"][data-v="${a}"]`); await wait(300);
    ok(await ev(a => !!document.querySelector(`.afp-card [data-route="page-${a}"]`), a), "Link to page adds a page card block");
    await p.click(`.afp-card [data-route="page-${a}"]`); await wait(300);
    ok(await ev(a => S.route === "page-" + a, a), "the card opens the page");
    // task notes
    const t = await ev(() => createTask({ title: "Ring the supplier", status: "next" }).id);
    await ev(t => { openDrawer(t); }, t); await wait(300);
    await p.click('#drawer [data-act="d-link-task"]'); await wait(200); await p.fill("#lp-q", "Supplier"); await wait(250);
    ok(await ev(a => !!document.querySelector(`#lp-res .afp-lp[data-v="${a}"]`), a), "Link a task in the drawer also offers pages");
    await p.click(`#lp-res .afp-lp[data-v="${a}"]`); await wait(300);
    ok(await ev(([t, a]) => new RegExp("\\[\\[page:" + a).test(S.tasks[t].notes), [t, a]), "the page token lands in the task notes");
    await ev(t => { S.ui.notesMode = S.ui.notesMode || {}; S.ui.notesMode[t] = "preview"; renderDrawer(); }, t); await wait(200);
    const link = await p.$(`#drawer .afp-mention[data-route="page-${a}"]`); ok(!!link, "the notes preview shows the page link");
    await link.click(); await wait(300); ok(await ev(a => S.route === "page-" + a, a), "clicking it opens the page");
    ok(await ev(t => !!document.querySelector(`.afp-back [data-route="taskpage-${t}"]`), t), "the task shows up in the page's backlinks");
  });

  /* AFP-07 (rows 36, 87): linked views of a project / saved filter inside a page, with their own layout; calendar; new project. */
  await T("AFP-07", async ({ p, ev, ok, wait, go }) => {
    const pj = await ev(() => { const x = createProject({ name: "Bathroom" }); createTask({ title: "Buy grout", status: "next", projectId: x.id, due: "2026-11-20" }); createTask({ title: "Seal tiles", status: "next", projectId: x.id }); return x.id; });
    const pg = await ev(() => AFP.create({ title: "Reno hub", body: "Status below." }).id);
    await go("page-" + pg); await p.click('.afp-tools [data-act="afp-view"]'); await wait(200);
    await p.fill("#afp-vq", "Bath"); await wait(100); await p.click(`[data-act="afp-view-own"][data-v="${pj}"]`); await wait(200);
    const kanbanVid = await ev(pj => S.projects[pj].views.find(v => v.kind === "kanban").id, pj);
    await p.click(`[data-act="afp-view-add"][data-v="${kanbanVid}"]`); await wait(400);
    ok(await ev(([pg, pj, v]) => AFP.get(pg).body.includes(`[[view:project:${pj}:${v}]]`) && !!document.querySelector(`.afp-embed[data-afp-embed="project:${pj}"] .pv-kanban`) && /Buy grout/.test(document.querySelector(".afp-embed").textContent), [pg, pj, kanbanVid]), "a linked board view of the project shows inside the page");
    const seal = await ev(() => all().find(t => t.title === "Seal tiles").id);
    await p.dragAndDrop(`.afp-embed .kb-card[data-kb-card="${seal}"]`, ".afp-embed .kb-body >> nth=1"); await wait(300);
    ok(await ev(([pj, v, id]) => { const view = S.projects[pj].views.find(x => x.id === v); return S.tasks[id].buckets[v] === view.buckets[1].id; }, [pj, kanbanVid, seal]), "a card dragged to another column of the embedded board moves there");
    await ev(pj => createTask({ title: "Fix the tap", status: "next", projectId: pj }), pj); await wait(300);
    ok(await ev(() => /Fix the tap/.test(document.querySelector(".afp-embed").textContent)), "it is live: a task added to the project appears");
    const tableVid = await ev(pj => S.projects[pj].views.find(v => v.kind === "table").id, pj);
    await p.selectOption(".afp-embed-v", tableVid); await wait(300);
    ok(await ev(() => !!document.querySelector(".afp-embed .pv-table")), "its own layout: switched to the table (grid) view");
    await p.selectOption(".afp-embed-v", "cal"); await wait(300);
    ok(await ev(() => /Buy grout/.test((document.querySelector(".afp-embed .afp-cal") || {}).textContent || "")), "calendar layout puts the task on its due date");
    await p.click('.afp-embed [data-act="open"]:has-text("Buy grout")'); await wait(300);
    ok(await ev(() => !!S.openId && S.tasks[S.openId].title === "Buy grout"), "rows in a linked view open the task");
    await ev(() => closeDrawer()); await wait(200);
    // saved filter
    const f = await ev(() => { const f = { id: "fz1", name: "Due soon", query: "due:<=7d", views: defaultViews() }; S.settings.filters = (S.settings.filters || []).concat([f]); saveSettings(); return f.id; });
    await p.click('.afp-tools [data-act="afp-view"]'); await wait(200); await p.click(`[data-act="afp-view-own"][data-v="${f}"]`); await wait(200);
    await p.click('[data-act="afp-view-add"] >> nth=0'); await wait(300);
    ok(await ev(() => document.querySelectorAll(".afp-embed").length === 2 && /Due soon/.test(document.querySelectorAll(".afp-embed")[1].textContent)), "a saved filter can be linked too");
    await p.click('.afp-embed >> nth=1 >> [data-act="afp-block-del"]'); await wait(300);
    ok(await ev(pg => document.querySelectorAll(".afp-embed").length === 1 && !/view:filter/.test(AFP.get(pg).body), pg), "removing the block drops the linked view");
    await p.click('.afp-tools [data-act="afp-view"]'); await wait(200); await p.click('[data-act="afp-view-new"]'); await wait(300);
    ok(await ev(() => Object.values(S.projects).some(x => x.name === "Reno hub") && document.querySelectorAll(".afp-embed").length === 2), "New project for this page makes a project and embeds it (new inline database)");
  });

  /* AFP-08 (rows 39, 40): emoji / uploaded image icons, colour / gradient / image covers, reposition, Unsplash via the wave-7 helper. */
  await T("AFP-08", async ({ p, ev, ok, wait, go }) => {
    const id = await ev(() => AFP.create({ title: "Moodboard" }).id); await go("page-" + id);
    await p.click('.afp-addrow [data-act="afp-icon"]'); await wait(200); await p.click('.afp-emo[data-i="🎨"]'); await wait(300);
    ok(await ev(id => AFP.get(id).icon === "🎨" && /🎨/.test(document.querySelector(`#side [data-afp-drag="${id}"]`).textContent) && /🎨/.test(document.querySelector(".afp-icon-big").textContent), id), "emoji icon on the page and in the sidebar");
    const png = path.join(os.tmpdir(), "afp-icon.png"); fs.writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR4nGP4z8DwHwqRGBQIAkMgEO6nZbM2AAAAAElFTkSuQmCC", "base64"));
    await p.click(".afp-icon-big"); await wait(200); await p.setInputFiles('[data-act-change="afp-icon-file"]', png); await wait(600);
    ok(await ev(id => /^img:data:image\/png;base64,/.test(AFP.get(id).icon) && !!document.querySelector(`#side [data-afp-drag="${id}"] img.afp-ico-img`), id), "an uploaded image becomes the icon (shown in the tree)");
    const svg = path.join(os.tmpdir(), "afp-icon.svg"); fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="8" fill="red"/></svg>');
    await p.click(".afp-icon-big"); await wait(200); await p.setInputFiles('[data-act-change="afp-icon-file"]', svg); await wait(600);
    ok(await ev(id => /^img:data:image\/png;base64,/.test(AFP.get(id).icon), id), "an SVG icon is rasterised to PNG (no script can ride along)");
    await p.click('.afp-addrow [data-act="afp-cover"]'); await wait(200); await p.click('[data-act="afp-cover-set"][data-k="gradient"] >> nth=1'); await wait(300);
    ok(await ev(id => AFP.get(id).cover.kind === "gradient" && /gradient/.test(document.querySelector(".afp-cover").getAttribute("style")), id), "gradient cover banner");
    await p.click('.afp-cover [data-act="afp-cover"]'); await wait(200); await p.click('[data-act="afp-cover-set"][data-k="color"] >> nth=2'); await wait(300);
    ok(await ev(id => AFP.get(id).cover.kind === "color", id), "colour cover");
    const jpg = path.join(os.tmpdir(), "afp-cover.png"); fs.copyFileSync(png, jpg);
    await p.click('.afp-cover [data-act="afp-cover"]'); await wait(200); await p.setInputFiles('[data-act-change="afp-cover-file"]', jpg); await wait(700);
    ok(await ev(id => AFP.get(id).cover.kind === "img" && /^data:image\/jpeg/.test(AFP.get(id).cover.v), id), "uploaded image cover (kept small as JPEG)");
    await p.click('.afp-cover [data-act="afp-cover-pos"]'); await wait(200); await p.fill("#afp-cy", "20"); await p.click('[data-act="afp-cover-pos-ok"]'); await wait(300);
    ok(await ev(id => AFP.get(id).cover.y === 20 && /center 20%/.test(document.querySelector(".afp-cover").getAttribute("style")), id), "reposition the cover");
    // Unsplash through js/settings/list-backgrounds.js: the photo the helper found is used as the cover, with credit
    await p.click('.afp-cover [data-act="afp-cover"]'); await wait(200);
    const hasUns = await ev(() => !!document.querySelector(".afp-cover-modal .w7d-uns"));
    ok(hasUns, "the cover dialog includes the wave-7 Unsplash section");
    await ev(() => { W7D.uns.results = [{ id: "ph1", thumb: "https://images.unsplash.com/photo-1?w=200", url: "https://images.unsplash.com/photo-1?w=1080", author: "Ana", authorUrl: "https://unsplash.com/@ana", dl: "" }]; const b = document.createElement("button"); b.dataset.route = "afpcover-" + S.route.slice(5); b.dataset.v = "ph1"; document.body.appendChild(b); ACT["w7d-uns-use"](b, new MouseEvent("click"), { v: "ph1" }); b.remove(); }); await wait(300);
    ok(await ev(id => { const c = AFP.get(id).cover; return c.kind === "url" && c.credit.author === "Ana" && /Photo by/.test(document.querySelector(".afp-credit").textContent) && !(S.settings.listThemes || {})["afpcover-" + id]; }, id), "an Unsplash photo becomes the cover with the photographer credited (no list theme touched)");
  });

  /* AFP-09 (rows 37, 44, 45): outline block, full width, lock. */
  await T("AFP-09", async ({ p, ev, ok, wait, go }) => {
    const id = await ev(() => AFP.create({ title: "Handbook", body: "# Intro\n\nHello\n\n## Setup\n\nSteps\n\n### Tools\n\nHammer" }).id); await go("page-" + id);
    await p.click('.afp-tools [data-act="afp-toc"]'); await wait(300);
    const toc = await ev(() => [...document.querySelectorAll(".afp-toc li")].map(l => l.className + ":" + l.textContent));
    ok(toc.length === 3 && /l1:Intro/.test(toc[0]) && /l2:Setup/.test(toc[1]) && /l3:Tools/.test(toc[2]), "outline block lists the headings by level: " + JSON.stringify(toc));
    ok(await ev(id => /^\[\[toc\]\]/.test(AFP.get(id).body) && document.querySelector(".afp-toc").tagName === "DETAILS", id), "stored as a [[toc]] block, collapsible");
    await p.click('.afp-toc summary'); await wait(100); ok(await ev(() => !document.querySelector(".afp-toc").open), "the outline collapses");
    await p.click('.afp-tools [data-act="afp-full"]'); await wait(300);
    ok(await ev(id => AFP.get(id).full && document.querySelector(".afp-doc").classList.contains("afp-full") && document.getElementById("view").classList.contains("wide"), id), "full width page");
    await p.click('.afp-tools [data-act="afp-lock"]'); await wait(300);
    ok(await ev(id => AFP.get(id).locked && document.querySelector(".afp-title").readOnly && !document.querySelector(".afp-body [contenteditable=true]") && !document.querySelector(".afp-body textarea:not([readonly])") && !document.querySelector('.afp-tools [data-act="afp-sub"]'), id), "a locked page is read-only (title, body, block tools)");
    await p.click('.afp-tools [data-act="afp-lock"]'); await wait(300);
    ok(await ev(() => !!document.querySelector(".afp-body [contenteditable=true], .afp-body textarea")), "unlocking makes it editable again");
  });

  /* AFP-10 (row 52): Recent section in the sidebar. */
  await T("AFP-10", async ({ ev, ok, wait, go }) => {
    const [a, b] = await ev(() => [AFP.create({ title: "Alpha doc" }).id, AFP.create({ title: "Beta doc" }).id]);
    await go("page-" + a); await go("page-" + b); await go("inbox"); await wait(400);
    const rec = await ev(() => [...document.querySelectorAll('#side [data-nav-group="afp-recent"] .nav')].map(x => x.dataset.v));
    ok(rec[0] === "page-" + b && rec[1] === "page-" + a, "Recent lists the last visited pages, newest first: " + JSON.stringify(rec));
  });

  /* AFP-11 (row 89): open a task as a full page, edit its notes there, favourite it in the sidebar. */
  await T("AFP-11", async ({ p, ev, ok, wait }) => {
    const t = await ev(() => createTask({ title: "Write the speech", status: "next", notes: "Opening line" }).id);
    await ev(t => openDrawer(t), t); await wait(300);
    await p.click('#drawer [data-act="afp-task-page"]'); await wait(400);
    ok(await ev(t => S.route === "taskpage-" + t && document.querySelector(".afp-taskdoc .afp-title").value === "Write the speech", t), "Open as full page shows the task as a document page");
    await typeBody(p, " and a joke");
    await blur(p); await wait(700);
    ok(await ev(t => /and a joke/.test(S.tasks[t].notes), t), "notes are edited in the full page: " + await ev(t => S.tasks[t].notes, t));
    await p.click('[data-act="afp-tfav"]'); await wait(300);
    ok(await ev(t => S.tasks[t].pageFav && !!document.querySelector(`#side [data-nav-group="afp-pages"] [data-v="taskpage-${t}"]`), t), "favourited: the task page is in the sidebar Favourites");
  });

  /* AFP-12 (rows 119, 121): import Markdown files and a Notion export ZIP as pages. */
  await T("AFP-12", async ({ p, ev, ok, wait }) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "afp-"));
    fs.writeFileSync(path.join(dir, "recipes.md"), "# Recipes\n\n- [ ] buy flour\n\nSee [[Bread]]");
    fs.writeFileSync(path.join(dir, "Bread.md"), "Knead for 10 minutes.");
    await p.click('#side [data-nav-group="afp-pages"] [data-act="afp-import"]'); await wait(200);
    await p.setInputFiles('[data-act-change="afp-import-files"]', [path.join(dir, "recipes.md"), path.join(dir, "Bread.md")]); await wait(600);
    const r = await ev(() => { const a = AFP.pages().find(x => x.title === "Recipes"), b = AFP.pages().find(x => x.title === "Bread"); return { a: a && a.body, b: b && b.body, bid: b && b.id }; });
    ok(r.a && /- \[ \] buy flour/.test(r.a) && r.b === "Knead for 10 minutes.", "Markdown files became pages (# heading = title, checkboxes stay in the document): " + JSON.stringify(r));
    ok(new RegExp("\\[\\[page:" + r.bid + "\\|Bread\\]\\]").test(r.a), "a [[Wiki link]] between the files became a page link");
    // Notion export
    const zipPath = path.join(dir, "notion.zip");
    const bytes = await ev(() => Array.from(Zip.write([
      { name: "Export-1/Home 0123456789abcdef0123456789abcdef.md", data: "# Home\n\nWelcome. See [Plans](Home%200123456789abcdef0123456789abcdef/Plans%20aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.md).\n\n[Tasks](Home%200123456789abcdef0123456789abcdef/Tasks%20bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.csv)\n\n![diagram](Home%200123456789abcdef0123456789abcdef/diagram.png)" },
      { name: "Export-1/Home 0123456789abcdef0123456789abcdef/Plans aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.md", data: "# Plans\n\nQ1 goals" },
      { name: "Export-1/Home 0123456789abcdef0123456789abcdef/Tasks bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.csv", data: "Name,Status,Owner\nShip it,Done,Ana\nPlan launch,Not started,Bo\n" },
      { name: "Export-1/Home 0123456789abcdef0123456789abcdef/Tasks bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/Plan launch cccccccccccccccccccccccccccccccc.md", data: "# Plan launch\n\nOwner: Bo\n\nDraft the announcement." },
    ])));
    fs.writeFileSync(zipPath, Buffer.from(bytes));
    await p.click('#side [data-nav-group="afp-pages"] [data-act="afp-import"]'); await wait(200);
    await p.setInputFiles('[data-act-change="afp-import-files"]', zipPath); await wait(900);
    const nr = await ev(() => {
      const home = AFP.pages().find(x => x.title === "Home"), plans = AFP.pages().find(x => x.title === "Plans"); const pj = Object.values(S.projects).find(x => x.name === "Tasks");
      const ts = pj ? all().filter(t => t.projectId === pj.id) : [];
      return { home: home && home.body, plansParent: plans && home && plans.parentId === home.id, plansId: plans && plans.id, pj: pj && pj.id, ts: ts.map(t => [t.title, t.status, t.notes]), rowPage: AFP.pages().some(x => x.title === "Plan launch") };
    });
    ok(nr.plansParent, "Notion: the nested page became a sub-page");
    ok(new RegExp("\\[\\[page:" + nr.plansId + "\\|Plans\\]\\]").test(nr.home), "Notion: links between pages became page links: " + JSON.stringify(nr.home));
    ok(nr.pj && nr.home.includes(`[[view:project:${nr.pj}:`) && !/diagram\.png/.test(nr.home), "Notion: the CSV database became a project shown as a linked view; local images drop to their caption");
    const ship = nr.ts.find(x => x[0] === "Ship it"), plan = nr.ts.find(x => x[0] === "Plan launch");
    ok(ship && ship[1] === "done" && /\*\*Owner:\*\* Ana/.test(ship[2]) && plan && plan[1] === "next" && /Draft the announcement/.test(plan[2]) && !nr.rowPage, "Notion: database rows became tasks (Done → done, other columns and the row page in the notes): " + JSON.stringify(nr.ts));
  });

  /* AFP-13 (rows 122, 125): export a page as Markdown, with sub-pages as a ZIP, and print / save as PDF. */
  await T("AFP-13", async ({ p, ev, ok, wait, go }) => {
    const [a, b] = await ev(() => { AFP.test.noDownload = true; AFP.test.noPrint = true; const a = AFP.create({ title: "Guide", body: "Intro text" }); const b = AFP.create({ title: "Chapter 1", parentId: a.id, body: "Body one" }); AFP.update(a.id, { body: "Intro text\n\n[[page:" + b.id + "|Chapter 1]]\n\nSee [[page:" + b.id + "|Chapter 1]] too." }); return [a.id, b.id]; });
    await go("page-" + a); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('[data-act="afp-exp-md"]'); await wait(200);
    const md = await ev(() => AFP.saved.slice(-1)[0]);
    ok(md.filename === "Guide.md" && /^# Guide\n\nIntro text/.test(md.text) && /See Chapter 1 too\./.test(md.text) && !/\[\[/.test(md.text), "Export as Markdown: plain Markdown with page links as text: " + JSON.stringify(md.text));
    await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('[data-act="afp-exp-zip"]'); await wait(200);
    const z = await ev(async () => { const s = AFP.saved.slice(-1)[0]; const files = await Zip.read(new Uint8Array(s.bytes)); return { name: s.filename, files: files.map(f => [f.name, new TextDecoder().decode(f.data)]) }; });
    ok(z.name === "Guide.zip" && z.files.some(f => f[0] === "Guide.md" && /\[Chapter 1\]\(Guide\/Chapter%201\.md\)/.test(f[1])) && z.files.some(f => f[0] === "Guide/Chapter 1.md" && /Body one/.test(f[1])), "Export with sub-pages: a ZIP with relative links: " + JSON.stringify(z.files.map(f => f[0])));
    await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('[data-act="afp-print"]'); await wait(100);
    ok(await ev(() => AFP.printed === 1 && document.body.classList.contains("afp-printing")), "Print or save as PDF opens the print dialog with page-only print styles");
    void b;
  });

  /* AFP-15 (rows 28, 35, 37 with builder A's editor): slash menu items Sub-page and Outline; page mentions are chips that keep
     their token. Runs when js/notes/editor.js is loaded (AFE); otherwise the fallback editor is checked for the chips. */
  await T("AFP-15", async ({ p, ev, ok, wait, go }) => {
    const [a, b] = await ev(() => { const a = AFP.create({ title: "Target" }); const b = AFP.create({ title: "Notes hub", body: "Intro line with [[page:" + a.id + "|Target]] inside" }); return [a.id, b.id]; });
    await go("page-" + b);
    // the page body waits for the lazy "editor" group (which now also holds js/notes/pages-view.js), so give it time to arrive
    await p.waitForFunction(a => !!document.querySelector(`.afp-seg .afp-mention[data-route="page-${a}"]`), a, { timeout: 10000 }).catch(() => {});
    ok(await ev(a => { const c = document.querySelector(`.afp-seg .afp-mention[data-route="page-${a}"]`); return !!c && c.getAttribute("contenteditable") === "false" && /Target/.test(c.textContent); }, a), "a page mention shows as a chip inside the editor");
    await typeBody(p, " more"); await blur(p); await wait(600);
    ok(await ev(([a, b]) => new RegExp("\\[\\[page:" + a + "\\|Target\\]\\]").test(AFP.get(b).body) && /more/.test(AFP.get(b).body), [a, b]), "editing around the chip keeps the token: " + await ev(b => AFP.get(b).body, b));
    if (!(await ev(() => typeof AFE === "object" && typeof AFE.registerSlash === "function"))) { ok(true, "builder A's editor is not loaded: slash items not checked"); return; }
    await go("page-" + b);
    const ed = await p.$(".afp-seg [contenteditable=true]"); await ed.click(); await p.keyboard.press("End"); await p.keyboard.press("Enter"); await p.keyboard.type("/outline"); await wait(300); await p.keyboard.press("Enter"); await wait(500);
    ok(await ev(b => /\[\[toc\]\]/.test(AFP.get(b).body) && !!document.querySelector(".afp-toc"), b), "slash menu → Outline inserts an outline block");
    const ed2 = await p.$(".afp-seg [contenteditable=true]"); await ed2.click(); await p.keyboard.press("End"); await p.keyboard.press("Enter"); await p.keyboard.type("/sub-page"); await wait(300); await p.keyboard.press("Enter"); await wait(600);
    const r = await ev(b => { const k = AFP.children(b).find(x => x.id !== undefined && new RegExp("\\[\\[page:" + x.id).test(AFP.get(b).body)); return { route: S.route, k: k && k.id }; }, b);
    ok(r.k && r.route === "page-" + r.k, "slash menu → Sub-page creates a linked sub-page and opens it: " + JSON.stringify(r));
  });

  /* AFP-16: [[page:…]] links inside nested blocks (callout, toggle, columns, a callout inside columns) survive the nested
     notesMarkdownHTML calls those blocks make, alongside a top-level link in the same note; in the drawer preview too. */
  await T("AFP-16", async ({ p, ev, ok }) => {
    const ids = await ev(() => ["Top", "Callout", "Toggle", "Column", "Nested"].map(t => AFP.create({ title: t + " target", body: "x" }).id));
    const [top, co, tg, col, nest] = ids;
    const md = `Top link [[page:${top}|a]] here\n\n> [!note] 💡 Heads up\n> see [[page:${co}|b]]\n\n<details><summary>More</summary>\n\nHidden [[page:${tg}|c]]\n\n</details>\n\n:::columns\n:::column\nLeft [[page:${col}|d]]\n:::column\n> [!tip] Inner\n> deep [[page:${nest}|e]]\n:::\n:::\n\nAfter`;
    const at = (sel, id) => `${sel} a.afp-mention[data-route="page-${id}"]`;
    const qs = [at(":scope > p", top), at(".afe-callout .afe-co-body", co), at(".afe-toggle .afe-tg-body", tg), at(".afe-cols .afe-col", col), at(".afe-cols .afe-col .afe-callout .afe-co-body", nest)];
    const check = async (label, mode) => {
      const r = await ev(([md, qs, mode]) => {
        const html = mode === "fn" ? notesMarkdownHTML(md) : (document.getElementById("d-notes-preview") || {}).innerHTML || "";
        const d = document.createElement("div"); d.innerHTML = html;
        return { qs: qs.map(q => !!d.querySelector(q)), n: d.querySelectorAll("a.afp-mention").length, html };
      }, [md, qs, mode]);
      ["top-level", "callout", "toggle", "columns", "callout inside columns"].forEach((w, i) => ok(r.qs[i], `${label}: the ${w} page link renders` + (r.qs[i] ? "" : " in " + r.html)));
      ok(r.n === 5 && !/AFPLINK/.test(r.html), `${label}: five links and no leftover placeholders (${r.n})`);
    };
    await check("notesMarkdownHTML", "fn");
    const t = await ev(md => createTask({ title: "Nested links", status: "next", notes: md }).id, md);
    await ev(t => { openDrawer(t); (S.ui.notesMode = S.ui.notesMode || {})[t] = "preview"; renderDrawer(); }, t);
    await p.waitForSelector("#d-notes-preview a.afp-mention", { timeout: 5000 });
    await check("drawer preview", "drawer");
  });

  /* AFP-14: layout at 400 px in light and dark: no horizontal page scroll on a page with a cover, an outline and a linked view. */
  for (const scheme of ["light", "dark"]) {
    await T("AFP-14-" + scheme, async ({ p, ev, ok, wait, go }) => {
      const id = await ev(() => { const x = createProject({ name: "Wide project" }); for (let i = 0; i < 6; i++) createTask({ title: "A fairly long task name number " + i, status: "next", projectId: x.id }); const tv = x.views.find(v => v.kind === "table"); const pg = AFP.create({ title: "A page with a long title that wraps", body: `[[toc]]\n\n# Heading\n\nText\n\n[[view:project:${x.id}:${tv.id}]]`, cover: { kind: "gradient", v: "linear-gradient(120deg,#f6d365,#fda085)", y: 50 }, icon: "📘" }); return pg.id; });
      await go("page-" + id); await wait(300);
      const w = await ev(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bsw: document.getElementById("scroll").scrollWidth, bcw: document.getElementById("scroll").clientWidth }));
      ok(w.sw <= w.cw + 1 && w.bsw <= w.bcw + 1, "no horizontal scroll at 400 px: " + JSON.stringify(w));
      await p.screenshot({ path: path.join(__dirname, `appflowy-pages-400-${scheme}.png`) });
    }, { width: 400, ctx: { colorScheme: scheme } });
  }

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
