/* Organisation of documents (js/notes/docs-org.js), ids DXO-xx, cited in docs/benchmarks/FULL-AFFINE.md (89, 91, 98, 109) and
   FULL-ANYTYPE.md (24). Real mouse and keyboard; DXO-04 runs two devices on the real sync server.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/docs-org.smoke.js */
"use strict";
const { harness, noHScroll } = require("./docs-lib");
const H = harness("docs-org.smoke.js", { lazy: ["docsorg"] });
const { T } = H;
/** Three docs; "Gamma log" (a favourite) was made and last edited 20 days before the others (the clock moves on). */
const seed = async (ev, p) => {
  const c = await ev(() => { const g = AFP.create({ title: "Gamma log", body: "gamma" }); AFP.update(g.id, { favorite: true }); W9P.flush(); return g.id; });
  if (p) await p.clock.fastForward(20 * 864e5);
  const r = await ev(() => { const a = AFP.create({ title: "Alpha plan", body: "goals" }), b = AFP.create({ title: "Beta notes", body: "beta text" }); W9P.flush(); return { a: a.id, b: b.id }; });
  return Object.assign(r, { c });
};

H.run(async () => {
  /* DXO-01: a collection with docs added by hand (page More menu and the collection's own picker); it is its own record with
     member ids, never a page in the tree; removing a doc from it keeps the doc. */
  await T("DXO-01", async ({ p, ev, ok, wait, go }) => {
    const ids = await seed(ev);
    await go("page-" + ids.a); await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxo-pg-coll"]'); await wait(200);
    await p.fill('#modalWrap input[name="t"]', "Q4 launch"); await p.click('#modalWrap form[data-form="dxo-pg-newcoll"] button'); await wait(300);
    const c = await ev(() => DXO.collections()[0]);
    ok(c && c.title === "Q4 launch" && c.otype === "collection" && JSON.stringify(c.members) === JSON.stringify([ids.a]), "a new collection holds the page: " + JSON.stringify(c && c.members));
    ok(await ev(id => !AFP.pages().some(x => x.id === id) && !document.querySelector(`#side [data-route="page-${id}"]`), c.id), "the collection is not a page in lists or the tree");
    await go("coll-" + c.id);
    await p.click('#viewHead [data-act="dxo-addm"]'); await wait(200); await p.fill("#dxo-pq", "Beta"); await wait(200);
    await p.click('#modalWrap [data-act="dxo-addm-do"]'); await wait(200); await ev(() => closeModal()); await wait(200);
    ok(await ev(() => [...document.querySelectorAll("#viewBody .dxo-row .dxo-t")].map(x => x.textContent).join("|") === "Alpha plan|Beta notes"), "the collection page lists both docs");
    await p.click('#viewBody [data-act="dxo-dropm"] >> nth=0'); await wait(200);
    ok(await ev(([cid, a]) => DXO.get(cid).members.length === 1 && !!AFP.get(a) && !AFP.get(a).deletedAt, [c.id, ids.a]), "removing a doc from the collection keeps the doc");
    ok(await ev(cid => !!document.querySelector(`#side [data-nav-group="dxo-org"] [data-route="coll-${cid}"]`), c.id), "the collection is in the sidebar's Organize group");
  });

  /* DXO-02: All docs: filter by text, date and favourite; group by last edited; sort by title; grid display. */
  await T("DXO-02", async ({ p, ev, ok, wait, go }) => {
    await seed(ev, p); await go("docs");
    const titles = () => ev(() => [...document.querySelectorAll("#viewBody .dxo-t, #viewBody .dxo-card b")].map(x => x.textContent.trim()));
    ok((await titles()).length >= 3, "All docs lists every page: " + (await titles()).join(", "));
    await p.fill("#viewBody .dxo-q", "beta"); await p.keyboard.press("Enter"); await p.dispatchEvent("#viewBody .dxo-q", "change"); await wait(300);
    ok(JSON.stringify(await titles()) === '["Beta notes"]', "text filter (title and body)");
    await p.fill("#viewBody .dxo-q", ""); await p.dispatchEvent("#viewBody .dxo-q", "change"); await wait(200);
    await p.selectOption('#viewBody select[data-k="when"]', "7"); await wait(300);
    ok(!(await titles()).includes("Gamma log"), "edited in the last 7 days leaves out the old doc");
    await p.selectOption('#viewBody select[data-k="when"]', ""); await p.check('#viewBody input[data-k="fav"]'); await wait(300);
    ok(JSON.stringify(await titles()) === '["Gamma log"]', "favourites only");
    await p.uncheck('#viewBody input[data-k="fav"]'); await p.selectOption('#viewBody select[data-k="group"]', "edited"); await wait(300);
    const groups = await ev(() => [...document.querySelectorAll("#viewBody .dxo-gh")].map(x => x.firstChild.textContent.trim()));
    ok(groups.includes("Today") && groups.includes("Earlier this month"), "group by last edited: " + groups.join(", "));
    await p.selectOption('#viewBody select[data-k="group"]', ""); await p.selectOption('#viewBody select[data-k="sort"]', "title"); await wait(300);
    const t = await titles(); ok(t.indexOf("Alpha plan") < t.indexOf("Beta notes") && t.indexOf("Beta notes") < t.indexOf("Gamma log"), "sort by title");
    await p.click('#viewBody [data-act="dxo-view"][data-v="grid"]'); await wait(300);
    ok(await ev(() => document.querySelectorAll("#viewBody .dxo-grid .dxo-card").length >= 3), "grid display");
  });

  /* DXO-03: bulk actions on selected docs: favourite, add to a collection, move to a folder, export, move to the Trash. */
  await T("DXO-03", async ({ p, ev, ok, wait, go }) => {
    const ids = await seed(ev); await go("docs");
    await p.check(`#viewBody .dxo-cb[data-v="${ids.a}"]`); await wait(150); await p.check(`#viewBody .dxo-cb[data-v="${ids.b}"]`); await wait(200);
    ok(await ev(() => /2 selected/.test(document.querySelector("#viewBody .dxo-bulk").innerText)), "two docs selected");
    await p.click('#viewBody [data-act="dxo-bulk"][data-v="fav"]'); await wait(200);
    ok(await ev(([a, b]) => AFP.get(a).favorite && AFP.get(b).favorite, [ids.a, ids.b]), "bulk favourite");
    await p.selectOption('#viewBody select[data-act-change="dxo-bulk-coll"]', "__new"); await wait(300);
    ok(await ev(([a, b]) => { const c = DXO.collections()[0]; return c && c.members.includes(a) && c.members.includes(b); }, [ids.a, ids.b]), "bulk add to a new collection");
    const fid = await ev(() => DXO.create("folder", "Work").id); await go("docs");
    await p.selectOption('#viewBody select[data-act-change="dxo-bulk-folder"]', fid); await wait(300);
    ok(await ev(([f, a, b]) => DXO.get(f).members.length === 2 && DXO.folderOf(a).id === f && DXO.folderOf(b).id === f, [fid, ids.a, ids.b]), "bulk move to a folder");
    await p.click('#viewBody [data-act="dxo-bulk"][data-v="export"]'); await wait(200);
    ok(await ev(() => /\.zip$/.test(DX.saved[DX.saved.length - 1].filename)), "bulk export as a ZIP");
    await p.click('#viewBody [data-act="dxo-bulk"][data-v="trash"]'); await wait(150);
    ok(await ev(() => /Confirm/.test(document.querySelector('#viewBody [data-act="dxo-bulk"][data-v="trash"]').textContent)), "Trash asks for a second click");
    await p.click('#viewBody [data-act="dxo-bulk"][data-v="trash"]'); await wait(300);
    ok(await ev(([a, b]) => !!AFP.get(a).deletedAt && !!AFP.get(b).deletedAt, [ids.a, ids.b]), "bulk move to the Trash");
  });

  /* DXO-04: folders in the sidebar hold docs, collections and sub-folders; folders and collections sync and merge per member. */
  await T("DXO-04", async ({ ok, dev }) => {
    const A = await dev("Laptop"), B = await dev("Phone");
    const r = await A.ev(() => { const a = AFP.create({ title: "Doc A" }), b = AFP.create({ title: "Doc B" }); W9P.flush(); const f = DXO.create("folder", "Clients"); const k = DXO.create("collection", "Reading"); DXO.add(f.id, k.id); DXO.add(k.id, a.id); return { a: a.id, b: b.id, f: f.id, k: k.id }; });
    await A.sync(); await B.sync();
    await A.ev(r => DXO.add(r.k, r.b), r); await B.ev(r => { DXO.drop(r.k, r.a); DXO.add(r.f, r.a); }, r);
    await A.sync(); await B.sync(); await A.sync();
    const a = await A.ev(r => [DXO.get(r.k).members.slice().sort(), DXO.get(r.f).members.slice().sort()], r), b = await B.ev(r => [DXO.get(r.k).members.slice().sort(), DXO.get(r.f).members.slice().sort()], r);
    ok(JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(a[0]) === JSON.stringify([r.b]) && a[1].includes(r.a) && a[1].includes(r.k), "concurrent member changes merge per item on both devices: " + JSON.stringify(a));
    await B.ev(() => go("inbox")); await B.waitForTimeout(300);
    await B.click(`#side [data-nav-group="dxo-org"] [data-act="twist"][data-v="dxo-${r.f}"]`); await B.waitForTimeout(300);
    ok(await B.ev(r => { const g = document.querySelector('#side [data-nav-group="dxo-org"]'); return !!g.querySelector(`[data-route="coll-${r.k}"]`) && !!g.querySelector(`[data-route="page-${r.a}"]`); }, r), "the sidebar folder opens to show its collection and doc");
  }, { server: true, noPage: true });

  /* DXO-05: phone width: All docs and a collection page have no horizontal page scroll. */
  await T("DXO-05", async ({ p, ev, ok, go }) => {
    await seed(ev); await go("docs"); ok(await noHScroll(p), "All docs fits at 400 px");
    const id = await ev(() => DXO.create("collection", "Phone list").id); await go("coll-" + id); ok(await noHScroll(p), "a collection page fits at 400 px");
  }, { width: 400, dark: true });
});
