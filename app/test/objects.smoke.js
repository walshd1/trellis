/* Object model (js/objects/objects.js, js/objects-*.js, lib/objmodel.js), ids OBJ-xx, cited in docs/benchmarks/FULL-ANYTYPE.md.
   Real mouse and keyboard; OBJ-10 runs two devices on the real sync server.
   Run: node app/test/objects.smoke.js */
"use strict";
const { harness, typeIn, newPage, noHScroll } = require("./docs-lib");
const { settle, until } = require("./wait-lib.js");
const H = harness("objects.smoke.js");
const { T } = H;
const palette = async (p, text) => { await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Control+k"); await settle(p); await p.keyboard.type(text, { delay: 10 }); await settle(p); await p.keyboard.press("Enter"); await settle(p); };
const ui = ev => ev(() => OM.ui().then(() => true));

H.run(async () => {
  /* OBJ-01: user-defined types: create one from Ctrl+K (name, plural, icon, layout), its page lists its objects; change a
     page's type from the type chip; the slash menu creates an object of the type; built-ins and Plane types are listed. */
  await T("OBJ-01", async ({ p, ev, ok, go }) => {
    await palette(p, "New object type");
    await p.fill('#modalWrap form[data-form="om-nt"] input[name="n"]', "Book"); await p.fill('#modalWrap form[data-form="om-nt"] input[name="p"]', "Books");
    await p.fill('#modalWrap form[data-form="om-nt"] input[name="i"]', "📘"); await p.selectOption('#modalWrap form[data-form="om-nt"] select[name="l"]', "basic");
    await p.click('#modalWrap form[data-form="om-nt"] button.primary'); await settle(p);
    const t = await ev(() => Object.assign({ hash: location.hash }, OM.types().find(x => x.name === "Book")));
    ok(t && t.plural === "Books" && t.icon === "📘" && t.layout === "basic" && /^#type-/.test(t.hash), "a new type with name, plural, icon and layout; its page opens");
    ok(await ev(id => Store.all("pages")[id].otype === "type" && !AFP.pages().some(x => x.id === id), t.id), "the type is a record in the pages collection (otype type), not a page");
    const pid = await newPage(p, "Dune", "A desert planet."); await settle(p);
    await p.click(`#viewBody [data-om-head="pages:${pid}"] [data-act="om-type-pick"]`); await settle(p);
    await p.fill("#om-tp-q", "boo"); await settle(p);
    await p.click(`#modalWrap [data-act="om-type-set"][data-v="${t.id}"]`); await settle(p);
    ok(await ev(([id, tid]) => AFP.get(id).typeId === tid && /📘 Book/.test(document.querySelector(`[data-om-head="pages:${id}"]`).innerText), [pid, t.id]), "the type chip changes the page's type and shows it");
    await go("type-" + t.id); await settle(p);
    ok(/Dune/.test(await ev(() => document.querySelector("#viewBody .om-views").innerText)), "the type's page lists its objects");
    // slash menu: New Book
    const host = await newPage(p, "Reading list", "Start"); await settle(p);
    await typeIn(p, host, ["Enter", "/", "New Book"]); await settle(p); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(([h, tid]) => { W9P.flush(); const b = AFP.get(h).body; const m = /\[\[page:([^|\]]+)/.exec(b); return !!m && AFP.get(m[1]).typeId === tid; }, [host, t.id]), "the slash menu's New Book makes a Book and links it");
    const ts = await ev(() => { const pj = createProject({ name: "App" }); pj.itemTypes = [{ id: "bugT", name: "Bug", icon: "🐞", fields: null }]; saveProject(pj); return OM.types().map(x => x.id); });
    ok(["page", "note", "task", "bookmark", "human", "set", "collection", "epic", "bugT"].every(x => ts.includes(x)), "built-in types and Plane work-item types (Bug, Epic) are listed: " + ts.join(","));
  });

  /* OBJ-02: change type between kinds keeps title, text and values: page → task → page under the same id; a task of a Plane
     type can become a Book page; type of a task changes in its drawer. */
  await T("OBJ-02", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const f = OM.createProp({ name: "Rating", ptype: "number" }); const t = OM.createType({ name: "Book", layout: "basic", props: [f.id] }); const o = OM.createObject(t.id, { title: "Emma" }); OM.setVal("pages", o.id, f.id, 4); AFP.update(o.id, { body: "Austen" }); return { f: f.id, t: t.id, o: o.id }; });
    await go("page-" + ids.o); await settle(p);
    await p.click(`#viewBody [data-om-head="pages:${ids.o}"] [data-act="om-type-pick"]`); await settle(p);
    await p.click('#modalWrap [data-act="om-type-set"][data-v="task"]'); await settle(p);
    const t = await ev(id => S.tasks[id] && { title: S.tasks[id].title, notes: S.tasks[id].notes, cf: S.tasks[id].cf, page: !!AFP.get(id) && !AFP.get(id).deletedAt, hash: location.hash }, ids.o);
    ok(t && t.title === "Emma" && /Austen/.test(t.notes) && t.cf[ids.f] === 4 && !t.page && t.hash === "#taskpage-" + ids.o, "a page becomes a task under the same id with its title, text and values");
    await p.click(`#viewBody [data-om-head="tasks:${ids.o}"] [data-act="om-type-pick"]`); await settle(p);
    await p.click(`#modalWrap [data-act="om-type-set"][data-v="${ids.t}"]`); await settle(p);
    ok(await ev(([id, tid, f]) => !S.tasks[id] && AFP.get(id) && AFP.get(id).typeId === tid && AFP.get(id).cf[f] === 4 && /Austen/.test(AFP.get(id).body), [ids.o, ids.t, ids.f]), "and back to a Book page");
  });

  /* OBJ-03: the property library: project fields migrate into it (same ids, values kept); a property made in one project is
     offered in another; pages carry properties (panel under the title): text, email (mailto), phone (tel), select with an
     option made inline, object relation limited to a type, files with upload, created / modified by. */
  await T("OBJ-03", async ({ p, ev, ok, go }) => {
    const pre = await ev(() => { const pj = createProject({ name: "Books" }); const f = AFDB.addField(pj, "Genre", "select"); const t = createTask({ title: "Dune", projectId: pj.id }); updateTask(t.id, { cf: { [f.id]: "x" } }); return { pj: pj.id, f: f.id, t: t.id }; });
    await settle(p); await ev(() => OM.migrate());
    ok(await ev(o => { const r = Store.all("pages")[o.f]; return r && r.otype === "prop" && r.title === "Genre" && r.ptype === "select" && S.tasks[o.t].cf[o.f] === "x"; }, pre), "a project field becomes a library property with the same id; task values stay");
    ok(await ev(() => OM.migrate() === 0), "migration is idempotent");
    // rename in the library → the project field follows
    await ev(f => OM.updateProp(f, { title: "Kind" }), pre.f);
    ok(await ev(o => S.projects[o.pj].fields.find(x => x.id === o.f).name === "Kind", pre), "renaming the library property renames the project field");
    // the page panel
    const pid = await newPage(p, "Jane", ""); await settle(p);
    const addProp = async (name, fmt) => { await p.click(`#viewBody [data-om-head="pages:${pid}"] [data-act="om-prop-add"]`); await settle(p); await p.fill('#modalWrap form[data-form="om-ap-new"] input[name="n"]', name); await p.selectOption('#modalWrap form[data-form="om-ap-new"] select[name="f"]', fmt); await p.click('#modalWrap form[data-form="om-ap-new"] button'); await settle(p); };
    await addProp("Mail", "email"); await addProp("Mobile", "phone"); await addProp("Mood", "select"); await addProp("Friend", "object");
    const prop = n => ev(n => OM.props().find(f => f.name === n).id, n);
    const sel = async n => `#viewBody [data-om-props="pages:${pid}"] [data-om-p="${await prop(n)}"]`;
    await p.click((await sel("Mail")) + " input"); await p.keyboard.type("jane@example.org"); await p.keyboard.press("Tab"); await settle(p);
    await p.click((await sel("Mobile")) + " input"); await p.keyboard.type("+44 20 7946 0000"); await p.keyboard.press("Tab"); await settle(p);
    ok(await ev(id => !!document.querySelector(`[data-om-props="pages:${id}"] a[href="mailto:jane@example.org"]`) && !!document.querySelector(`[data-om-props="pages:${id}"] a[href="tel:+442079460000"]`), pid), "email shows as a mailto link, phone as a tel link");
    await p.click((await sel("Mood")) + ' form[data-form="om-opt"] input'); await p.keyboard.type("Happy"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(([id, f]) => { const fx = OM.prop(f); return fx.options.length === 1 && AFP.get(id).cf[f] === fx.options[0].id; }, [pid, await prop("Mood")]), "an option made inline is set");
    const other = await ev(() => { const t = OM.createType({ name: "Person", layout: "profile" }); return { t: t.id, o: OM.createObject(t.id, { title: "Elizabeth" }).id, x: AFP.create({ title: "Elsewhere" }).id }; });
    await ev(([f, t]) => OM.updateProp(f, { objTypes: [t] }), [await prop("Friend"), other.t]);
    await go("page-" + pid); await settle(p);
    await p.click((await sel("Friend")) + " .om-objq"); await p.keyboard.type("El", { delay: 30 }); await settle(p);
    const hits = await ev(() => [...document.querySelectorAll("#viewBody .om-objhit")].map(x => x.textContent));
    ok(hits.some(h => /Elizabeth/.test(h)) && !hits.some(h => /Elsewhere/.test(h)), "the object property offers only objects of its type: " + hits.join(" / "));
    await p.click("#viewBody .om-objhit >> nth=0"); await settle(p);
    ok(await ev(([id, f, o]) => JSON.stringify(AFP.get(id).cf[f]) === JSON.stringify([o]), [pid, await prop("Friend"), other.o]), "a link to Elizabeth is stored");
    ok(await ev(id => AFP.get(id).createdBy === "me" && AFP.get(id).modifiedBy === "me", pid), "created by / last edited by are recorded");
    await addProp("Scan", "files");
    await p.setInputFiles((await sel("Scan")) + ' input[type=file]', { name: "cover.png", mimeType: "image/png", buffer: Buffer.from(require("./docs-lib").PNG, "base64") }); await settle(p);
    ok(await ev(([id, f]) => { const v = AFP.get(id).cf[f]; return Array.isArray(v) && v.length === 1 && v[0].name === "cover.png" && /^data:image\/png/.test(v[0].url); }, [pid, await prop("Scan")]), "a file uploaded in the Files property is stored with the object");
    // another project offers the library property in its property manager (shared library)
    const films = await ev(() => createProject({ name: "Films" }).id);
    await go("project-" + films); await ev(id => AFDB.openProperties(id), films); await settle(p);
    await p.selectOption('#modalWrap select[data-act-change="om-pm-lib"]', pre.f); await settle(p);
    ok(await ev(([pj, f]) => (S.projects[pj].fields || []).some(x => x.id === f && x.name === "Kind" && x.type === "select"), [films, pre.f]), "a library property is added to another project's properties (same id, so values line up)");
    await ev(() => closeModal());
    const types = await ev(() => Object.keys(PROP_TYPES));
    ok(["email", "phone", "object", "createdBy", "modifiedBy"].every(x => types.includes(x)), "new formats are in the one format registry (project properties get them too)");
    await go("library-props"); await settle(p);
    ok(/Kind/.test(await ev(() => document.querySelector("#viewBody").innerText)) && /Mail/.test(await ev(() => document.querySelector("#viewBody").innerText)), "the Properties tab lists project-migrated and page properties together");
  });

  /* OBJ-04: queries over every kind: a set by type and a condition, live, in grid / kanban (drag a card) / calendar views;
     All objects with a type filter; a collection holding a page and a task shown in views. */
  await T("OBJ-04", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const f = OM.createProp({ name: "Stage", ptype: "select", options: [{ id: "o1", name: "Idea", color: "#888" }, { id: "o2", name: "Done", color: "#2a78d6" }] }); const t = OM.createType({ name: "Book", props: [f.id] }); const a = OM.createObject(t.id, { title: "Alpha book" }); const b = OM.createObject(t.id, { title: "Beta book" }); OM.setVal("pages", a.id, f.id, "o1"); const tk = OM.createObject("task", { title: "Book task" }); OM.setVal("tasks", tk.id, f.id, "o1"); return { f: f.id, t: t.id, a: a.id, b: b.id, tk: tk.id }; });
    await palette(p, "New query (set)"); await settle(p);
    const sid = await ev(() => location.hash.replace("#set-", ""));
    await p.click(`#viewBody input[data-act-change="om-s-type"][data-t="${ids.t}"]`); await settle(p);
    await p.click(`#viewBody input[data-act-change="om-s-type"][data-t="task"]`); await settle(p);
    let rows = await ev(() => [...document.querySelectorAll("#viewBody .om-grid tbody tr")].map(r => r.innerText.split("\t")[0].trim()));
    ok(rows.length === 3 && rows.some(r => /Book task/.test(r)), "a query over two types lists pages and tasks: " + rows.join(", ").replace(/\s+/g, " "));
    await p.click('#viewBody [data-act="om-cond-add"][data-w="q"]'); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="om-cond"][data-w="q"][data-f="key"]', "cf:" + ids.f); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="om-cond"][data-w="q"][data-f="v"]', "o1"); await settle(p);
    rows = await ev(() => [...document.querySelectorAll("#viewBody .om-grid tbody tr")].map(r => r.innerText.split("\t")[0].trim()));
    ok(rows.length === 2 && !rows.some(r => /Beta/.test(r)), "a condition on a property: " + rows.join(", ").replace(/\s+/g, " "));
    await ev(([t, f]) => { const c = OM.createObject(t, { title: "Gamma book" }); OM.setVal("pages", c.id, f, "o1"); }, [ids.t, ids.f]); await settle(p);
    ok(/Gamma book/.test(await ev(() => document.querySelector("#viewBody .om-grid").innerText)), "a new matching object appears (live)");
    // grid inline edit of the title
    await p.click(`#viewBody td[data-r="${ids.a}"][data-k="title"]`, { position: { x: 3, y: 3 } }); await settle(p);
    await p.keyboard.press("Control+a"); await p.keyboard.type("Alpha edition"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(id => AFP.get(id).title === "Alpha edition", ids.a), "grid cells edit in place");
    // kanban grouped by the select property; drag a card
    await p.selectOption("#viewBody .om-vadd", "kanban"); await settle(p);
    await p.click('#viewBody details.om-vset summary'); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="om-vset"][data-f="group"]', "cf:" + ids.f); await settle(p);
    await p.dragAndDrop(`#viewBody [data-om-card="${ids.tk}"]`, '#viewBody [data-om-col="o2"]'); await settle(p);
    ok(await ev(([tk, f]) => S.tasks[tk].cf[f] === "o2", [ids.tk, ids.f]), "dragging a card to another column sets the value");
    await p.selectOption("#viewBody .om-vadd", "calendar"); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .om-cal") && /Alpha edition|Gamma book/.test(document.querySelector("#viewBody .om-cal").innerText)), "a calendar view places objects on their created date");
    ok(await ev(s => (Store.all("pages")[s].views || []).length === 3, sid), "views are saved on the query record");
    await p.selectOption("#viewBody .om-vadd", "graph"); await settle(p);
    await p.click('#viewBody [data-act="om-v-graph"]'); await settle(p);
    const gt = await ev(() => location.hash + " " + ZK.graph().cache.nodes.filter(n => !n.hub).map(n => n.p.title).join("|"));
    ok(/^#graph /.test(gt) && gt.split("|").length === 2 && /Gamma book/.test(gt) && !/Beta book/.test(gt) && !/Book task/.test(gt), "a query's graph view shows exactly its objects on the graph (the task left it when it moved to Done): " + gt);
    await go("set-" + sid); await settle(p);
    // All objects
    await go("library"); await settle(p);
    await p.click(`#viewBody input[data-act-change="om-lib-type"][data-v="task"]`); await settle(p);
    const lib = await ev(() => document.querySelector("#viewBody .om-views").innerText);
    ok(/Book task/.test(lib) && !/Beta book/.test(lib), "All objects with a type filter");
    // collection of a page and a task, with views
    const cid = await ev(([a, tk]) => { const c = DXO.create("collection", "Mixed"); DXO.add(c.id, a); DXO.add(c.id, tk); return c.id; }, [ids.a, ids.tk]);
    await go("coll-" + cid); await p.click('#viewBody [data-act="dxo-objview"][data-v="views"]'); await settle(p);
    ok(await ev(() => { const t = (document.querySelector("#viewBody [data-om-coll] .om-views") || {}).innerText || ""; return /Alpha edition/.test(t) && /Book task/.test(t); }), "a collection's members (a page and a task) in database views");
    ok(await noHScroll(p), "no horizontal page scroll");
  });

  /* OBJ-05: the global graph: pages, tasks and projects with link and relation edges; settings (titles, icons, cluster by type,
     relations); local graph with depth from a page; a node click opens the object. */
  await T("OBJ-05", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const f = OM.createProp({ name: "About", ptype: "object" }); const a = AFP.create({ title: "Hub page" }); const b = AFP.create({ title: "Linked page", body: `See [[page:${a.id}|Hub page]]` }); const t = createTask({ title: "Rel task" }); updateTask(t.id, { cf: { [f.id]: [a.id] } }); AFP.create({ title: "Loner" }); W9P.flush(); return { a: a.id, b: b.id, t: t.id }; });
    await go("graph"); await settle(p);
    const g = await ev(() => { const G = ZK.graph(); return { titles: G.cache.nodes.map(n => n.p.title), rel: (G.cache.rel || []).filter(Boolean).length, edges: G.cache.edges.length }; });
    ok(["Hub page", "Linked page", "Rel task", "Loner"].every(x => g.titles.includes(x)), "pages and tasks are nodes: " + g.titles.join(","));
    ok(g.edges >= 2 && g.rel >= 1, "a body link and a relation-property link are edges (relations drawn dashed)");
    await p.check('#viewBody input[data-act-change="om-g"][data-k="cluster"]'); await settle(p);
    ok(await until(p, () => ZK.graph().cache.nodes.some(n => n.hub)), "cluster by type adds hidden type hubs");
    await p.uncheck('#viewBody input[data-act-change="om-g"][data-k="titles"]'); await settle(p);
    ok(await ev(() => S.ui.omG.titles === false), "titles can be turned off");
    await p.uncheck('#viewBody input[data-act-change="om-g"][data-k="orphans"]'); await settle(p);
    ok(await until(p, () => !ZK.graph().cache.nodes.some(n => n.p.title === "Loner")), "unlinked objects can be hidden");
    await go("page-" + ids.b); await settle(p);
    await p.click(`#viewBody [data-om-head="pages:${ids.b}"] [data-act="om-graph-local"]`); await settle(p);
    const n1 = await ev(() => ZK.graph().cache.nodes.filter(n => !n.hub).map(n => n.p.title));
    ok(n1.includes("Linked page") && n1.includes("Hub page") && !n1.includes("Rel task"), "local graph depth 1 around a page: " + n1.join(","));
    await p.selectOption('#viewBody select[data-act-change="zk-g-depth"]', "2"); await settle(p);
    ok(await until(p, () => ZK.graph().cache.nodes.some(n => !n.hub && n.p.title === "Rel task")), "depth 2 reaches the task linked by a relation");
    const pos = await ev(id => ZK.nodePos(id), ids.a);
    await p.mouse.click(pos.x, pos.y); await settle(p);
    ok(await ev(id => location.hash === "#page-" + id, ids.a), "clicking a node opens the object");
  });

  /* OBJ-06: dates as objects: a date chip typed with @tomorrow opens the date page from its editor; the page lists objects
     created, due and mentioned that day. */
  await T("OBJ-06", async ({ p, ev, ok, go }) => {
    await ev(() => { createTask({ title: "Dentist", due: "2026-11-19" }); });
    const pid = await newPage(p, "Plans", "x"); await settle(p);
    await typeIn(p, pid, ["Enter", "Call on @tomorrow "]); await settle(p);
    await p.click("#viewBody .afe-date"); await settle(p);
    await p.click(".afe-date-pop .afe-de-open"); await settle(p);
    ok(await ev(() => location.hash === "#date-2026-11-19"), "the date chip opens that date's page");
    // the date page fills its lists after the route changes: wait for the text, not one settle
    ok(await until(p, () => { const t = document.querySelector("#viewBody").innerText; return /Dentist/.test(t) && /Plans/.test(t); }), "the date page lists the task due and the page mentioning the date");
    await p.click('#viewBody [data-act="nav"][data-route="date-2026-11-18"] >> nth=0'); await settle(p);
    ok(await until(p, () => /Plans/.test(document.querySelector("#viewBody").innerText)), "the previous day lists the page created that day");
  });

  /* OBJ-07: templates per type and per view; "Use as template" on any object. */
  await T("OBJ-07", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const f = OM.createProp({ name: "Score", ptype: "number" }); const t = OM.createType({ name: "Review", props: [f.id] }); const src = OM.createObject(t.id, { title: "Model review" }); AFP.update(src.id, { body: "## Verdict\n\n- " }); OM.setVal("pages", src.id, f.id, 3); return { f: f.id, t: t.id, src: src.id }; });
    await go("page-" + ids.src); await settle(p);
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p); await p.click('#modalWrap [data-act="om-tpl-use"]'); await settle(p);
    const tpl = await ev(t => OM.templatesOf(t).map(x => ({ id: x.id, body: x.body, cf: x.cf })), ids.t);
    ok(tpl.length === 1 && /Verdict/.test(tpl[0].body), "Use as template copies the object into its type's templates");
    await go("type-" + ids.t); await settle(p);
    await p.check(`#viewBody input[data-act-change="om-t-def"][data-v="${tpl[0].id}"]`); await settle(p);
    await p.click('#viewBody [data-act="om-t-new"]'); await settle(p);
    ok(await ev(([f]) => { const id = location.hash.replace("#page-", ""); const pg = AFP.get(id); return /Verdict/.test(pg.body) && pg.cf[f] === 3; }, [ids.f]), "a new object of the type starts from its default template (text and values)");
    const other = await ev(t => { const box = W11N.tplBox(); const p2 = AFP.create({ title: "Short form", parentId: box.id }); AFP.update(p2.id, { body: "Short", tplType: t }); return p2.id; }, ids.t);
    await go("type-" + ids.t); await settle(p);
    await p.click('#viewBody details.om-vset summary'); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="om-vset"][data-f="tplId"]', other); await settle(p);
    await p.click('#viewBody [data-act="om-v-new"]'); await settle(p);
    ok(await ev(() => { const pg = AFP.get(location.hash.replace("#page-", "")); return pg && pg.body === "Short"; }), "a view's own template is used for objects made in that view");
    await go("type-" + ids.t); await settle(p);
    await p.click('#viewBody [data-act="om-t-del"]'); await settle(p); await p.check("#om-del-objs"); await p.click('#modalWrap [data-act="om-t-del-go"]'); await settle(p);
    ok(await ev(([t, src]) => !OM.type(t) && !!AFP.get(src).deletedAt && location.hash === "#library-types", [ids.t, ids.src]), "deleting a type can move its objects to the Trash");
  });

  /* OBJ-08: home and widgets: any object as the homepage; object, query and type widgets in the sidebar (and on Home) with
     list / compact / tree / link styles, reordering and removal. */
  await T("OBJ-08", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const a = AFP.create({ title: "Start here" }); const b = AFP.create({ title: "Child note" }); AFP.update(a.id, { body: `[[page:${b.id}|Child note]]` }); W9P.flush(); const s = OM.createObject("set", { title: "My query" }); return { a: a.id, b: b.id, s: s.id }; });
    await go("page-" + ids.a); await settle(p);
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p); await p.click('#modalWrap [data-act="om-home"]'); await settle(p);
    ok(await ev(id => S.settings.homeRoute === "page-" + id, ids.a), "Set as homepage stores the object's route");
    await p.click('#side [data-nav-group="om-side"] [data-act="om-widget-add"]'); await settle(p);
    await p.selectOption('#modalWrap form[data-form="om-w-add"] select[name="r"]', ids.a); await p.selectOption('#modalWrap form[data-form="om-w-add"] select[name="s"]', "tree");
    await p.click('#modalWrap form[data-form="om-w-add"] button.primary'); await settle(p);
    await p.click('#side [data-nav-group="om-side"] [data-act="om-widget-add"]'); await settle(p);
    await p.selectOption('#modalWrap form[data-form="om-w-add"] select[name="r"]', ids.s); await p.click('#modalWrap form[data-form="om-w-add"] button.primary'); await settle(p);
    const side = () => ev(() => document.querySelector('#side [data-nav-group="om-side"]').innerText);
    ok(/Start here/.test(await side()) && /Child note/.test(await side()) && /My query/.test(await side()), "an object widget (tree of its links) and a query widget in the sidebar");
    await p.click('#side [data-nav-group="om-side"] [data-act="om-w-edit"]'); await settle(p);
    const w = await ev(() => OM.wlist().map(x => x.id));
    await p.click(`#side [data-act="om-w-move"][data-v="${w[1]}"][data-d="-1"]`); await settle(p);
    ok(await ev(id => OM.wlist()[0].id === id, w[1]), "widgets reorder");
    await p.selectOption(`#side select[data-act-change="om-w-style"][data-v="${w[0]}"]`, "link"); await settle(p);
    ok(await ev(id => OM.wlist().find(x => x.id === id).style === "link", w[0]), "widget style changes");
    await go("home"); await settle(p);
    ok(/My query/.test(await ev(() => document.querySelector("#viewBody").innerText)), "object widgets show on Home too (one widget system)");
    await p.click(`#side [data-act="om-w-del"][data-v="${w[0]}"]`); await settle(p);
    ok(await ev(() => OM.wlist().length === 1), "a widget is removed");
    await wait(1200); await p.goto(p.url().split("#")[0]); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
    ok(await ev(id => S.route === "page-" + id, ids.a), "the app opens on the chosen object");
  });

  /* OBJ-09: layouts and the editor / navigation gaps: profile and note layouts from the type; per-page width slider and title
     alignment; related objects (links to / from) from the page menu and Ctrl+K. */
  await T("OBJ-09", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const prof = OM.createObject("human", { title: "Ada" }); const a = AFP.create({ title: "Mentions Ada", body: `[[page:${prof.id}|Ada]]` }); W9P.flush(); return { prof: prof.id, a: a.id }; });
    await go("page-" + ids.prof); await settle(p);
    ok(await ev(id => document.querySelector(`article.afp-doc[data-afp-page="${id}"]`).dataset.omLayout === "profile", ids.prof), "a Human shows the profile layout");
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p); await p.click('#modalWrap [data-act="om-layout"]'); await settle(p);
    await p.click('#modalWrap [data-act="om-lay-align"][data-a="center"]'); await settle(p);
    await p.$eval('#modalWrap input[type=range][data-f="width"]', el => { el.value = "1100"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }); await settle(p);
    await p.click('#modalWrap [data-act="close-modal"]'); await settle(p);
    ok(await ev(id => { const pg = AFP.get(id); const a = document.querySelector(`article.afp-doc[data-afp-page="${id}"]`); return pg.align === "center" && pg.width === 1100 && a.style.maxWidth === "1100px" && a.dataset.omAlign === "center"; }, ids.prof), "width slider and title alignment per page");
    await palette(p, "Related objects"); await settle(p);
    ok(/Mentions Ada/.test(await ev(() => document.querySelector("#modalWrap").innerText)), "Ctrl+K Related objects lists what links to the object");
  });

  /* OBJ-10: two devices on the real sync server: property values set on different properties of one object at once both
     survive (per-property merge), and a type change made on one device and a value set on the other both arrive. */
  await T("OBJ-10", async ({ ok, dev }) => {
    const A = await dev("A"), B = await dev("B");
    const ids = await A.ev(() => { const f = OM.createProp({ name: "Pages", ptype: "number" }); const g = OM.createProp({ name: "Genre", ptype: "text" }); const t = OM.createType({ name: "Book", props: [f.id, g.id] }); const o = OM.createObject("page", { title: "Dune" }); return { f: f.id, g: g.id, t: t.id, o: o.id }; });
    await A.sync(); await B.sync();
    ok(await B.ev(i => !!OM.type(i.t) && !!AFP.get(i.o), ids), "the type and the object reach device B");
    await A.ev(i => { OM.setVal("pages", i.o, i.f, 412); OM.changeType("pages", i.o, i.t); }, ids);
    await B.ev(i => OM.setVal("pages", i.o, i.g, "SF"), ids);
    await A.sync(); await B.sync(); await A.sync();
    for (const [n, D] of [["A", A], ["B", B]]) ok(await D.ev(i => { const pg = AFP.get(i.o); return pg.cf[i.f] === 412 && pg.cf[i.g] === "SF" && pg.typeId === i.t; }, ids), n + ": both values and the type change survive");
  }, { server: true, noPage: true });
});
