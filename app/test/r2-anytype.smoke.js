/* Round-2 Anytype gaps (docs/benchmarks/FULL-ANYTYPE.md rows 66, 93, 133, 132, 131, 73, 1), ids R2A-xx.
   Real mouse and keyboard.
   Run: node test/r2-anytype.smoke.js */
"use strict";
const { harness, typeIn, newPage, body, ED } = require("./docs-lib");
const { settle, until } = require("./wait-lib.js");
const H = harness("r2-anytype.smoke.js");
const { T } = H;
const ui = ev => ev(() => OM.ui().then(() => true));
const slash = async (p, wait, q) => { await p.keyboard.type("/" + q, { delay: 20 }); await wait(300); await p.keyboard.press("Enter"); await wait(400); };

H.run(async () => {
  /* R2A-01 (row 66): the slash item "Property" offers the page's own properties; the block edits the value with the
     panel's editor, follows a rename and says when the property is deleted. */
  await T("R2A-01", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Book page", "x"); await settle(p);
    await p.click(`#viewBody [data-om-head="pages:${pid}"] [data-act="om-prop-add"]`); await settle(p);
    await p.fill('#modalWrap form[data-form="om-ap-new"] input[name="n"]', "Author"); await p.click('#modalWrap form[data-form="om-ap-new"] button'); await settle(p);
    const fid = await ev(() => OM.props().find(f => f.name === "Author").id);
    await typeIn(p, pid, ["Enter"]); await slash(p, wait, "property");
    const choices = await ev(() => [...document.querySelectorAll('#modalWrap [data-act="dxk-prop-ins"]')].map(b => b.textContent.trim()));
    ok(choices.includes("Author"), "the property block offers the page's own property: " + choices.join(","));
    await p.click(`#modalWrap [data-act="dxk-prop-ins"][data-v="om:${fid}"]`); await settle(p);
    ok(new RegExp("\\[\\[prop:om:" + fid + "\\]\\]").test(await body(p, pid)), "the block is saved in the text");
    const inp = `#viewBody .dxk-prop [data-om-ped] input[data-p="${fid}"]`;
    await p.waitForSelector(inp); await p.fill(inp, "Frank Herbert"); await p.press(inp, "Tab"); await settle(p);
    ok(await ev(([id, f]) => (S.pages[id].cf || {})[f] === "Frank Herbert", [pid, fid]), "editing in the block writes the page's value");
    await ev(f => OM.updateProp(f, { title: "Writer" }), fid); await settle(p);
    ok(await until(p, () => /Writer/.test((document.querySelector("#viewBody .dxk-prop") || {}).textContent || "")), "the block follows a rename");
    await ev(f => OM.removeProp(f), fid); await settle(p);
    ok(await until(p, () => /deleted/i.test((document.querySelector("#viewBody .dxk-prop") || {}).innerText || "")), "and says when the property is deleted");
  });

  /* R2A-02 (row 93): a template shows its type's properties and a banner; values set there go into new objects. */
  await T("R2A-02", async ({ p, ev, ok, go }) => {
    const o = await ev(() => { const f = OM.createProp({ name: "Room", ptype: "text" }); const t = OM.createType({ name: "Meeting", plural: "Meetings", layout: "basic", props: [f.id] }); return { f: f.id, t: t.id }; });
    await ui(ev); await go("type-" + o.t); await settle(p);
    await p.click('#viewBody [data-act="om-tpl-new"]'); await settle(p);
    const tpl = (await ev(() => location.hash)).replace("#page-", "");
    ok(/editing a template of Meeting/.test(await ev(() => document.querySelector("#viewBody").innerText)), "the template says it is one");
    const ri = `#viewBody [data-om-props] input[data-p="${o.f}"]`; await p.waitForSelector(ri, { timeout: 4000 });
    await p.fill(ri, "Room 4"); await p.press(ri, "Tab"); await settle(p);
    await typeIn(p, tpl, ["Agenda: "]); await settle(p);
    await go("type-" + o.t); await settle(p);
    ok(await ev(o => OM.type(o.t).tplId, o) === tpl, "the first template is the type's default");
    await p.click('#viewBody [data-act="om-t-new"]'); await settle(p);
    const r = await ev(f => { const id = location.hash.replace("#page-", ""); W9P.flush(); const x = S.pages[id]; return x ? { body: x.body, room: (x.cf || {})[f], tpl: !!x.tplType } : null; }, o.f);
    ok(r && /Agenda/.test(r.body) && r.room === "Room 4" && !r.tpl, "a new Meeting gets the template's text and Room 4: " + JSON.stringify(r));
  });

  /* R2A-03 (row 133): Settings → Default object type; Ctrl+N makes one and opens it; a type page sets itself as default. */
  await T("R2A-03", async ({ p, ev, ok, go }) => {
    const tid = await ev(() => OM.createType({ name: "Note card", plural: "Note cards", layout: "basic" }).id);
    await go("settings/general"); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="om-deftype"]', tid); await settle(p);
    ok(await ev(() => S.settings.omDefaultType) === tid, "the setting stores the type");
    await go("inbox"); await ev(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("Control+n"); await settle(p);
    const made = await ev(t => { const id = location.hash.replace("#page-", ""); return S.pages[id] ? S.pages[id].typeId === t : false; }, tid);
    ok(made, "Ctrl+N creates a Note card and opens it");
    await ui(ev); await go("type-task"); await settle(p);
    await p.click('#viewBody [data-act="om-deftype"][data-v="task"]'); await settle(p);
    ok(await ev(() => S.settings.omDefaultType) === "task" && /Default type/.test(await ev(() => document.querySelector("#viewBody").innerText)), "Set as default type on the Task page");
    await go("inbox"); await ev(() => document.activeElement && document.activeElement.blur());
    const n0 = await ev(() => Object.keys(S.tasks).length); await p.keyboard.press("Control+n"); await settle(p);
    ok(await ev(n => Object.keys(S.tasks).length === n + 1 && /^#taskpage-/.test(location.hash), n0), "now Ctrl+N makes a task and opens it");
  });

  /* R2A-04 (row 132): Turn a query into a collection: same name, members frozen, query gone; Undo brings the query back. */
  await T("R2A-04", async ({ p, ev, ok, go }) => {
    const o = await ev(() => { const t = OM.createType({ name: "Film", plural: "Films", layout: "basic" }); ["Alien", "Heat"].forEach(n => OM.createObject(t.id, { title: n })); const s = OM.createObject("set", {}); OM.patchRec("pages", s.id, { title: "All films", query: { types: [t.id], conds: [] } }); return { t: t.id, s: s.id }; });
    await ui(ev); await go("set-" + o.s); await settle(p);
    await p.click(`#viewBody [data-act="om-s-coll"][data-v="${o.s}"]`); await settle(p);
    const c = await ev(s => { const r = Object.values(S.pages).find(x => x.otype === "collection" && x.title === "All films" && !x.deletedAt); return r ? { id: r.id, n: r.members.length, setGone: !OM.live(s) } : null; }, o.s);
    ok(c && c.n === 2 && c.setGone, "a collection with the query's two objects replaces it: " + JSON.stringify(c));
    await ev(t => OM.createObject(t, { title: "Ran" }), o.t); await settle(p);
    ok(await ev(id => S.pages[id].members.length === 2, c.id), "later objects do not join on their own");
    await p.click("#toasts .toast:last-child button"); await settle(p);
    ok(await ev(([s, id]) => !!OM.live(s) && !OM.live(id), [o.s, c.id]), "Undo brings the query back");
  });

  /* R2A-05 (row 131): a description under the title, switched on from the page menu or by default for a type. */
  await T("R2A-05", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Described", "x"); await settle(p);
    ok(await ev(() => !document.querySelector("#viewBody .om-descin")), "no description line by default");
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="om-desc-tg"]'); await settle(p);
    await p.fill("#viewBody .om-descin", "A short summary"); await p.press("#viewBody .om-descin", "Tab"); await settle(p);
    ok(await ev(id => Object.values(S.pages[id].cf || {}).includes("A short summary"), pid), "the line under the title sets the Description property");
    const tid = await ev(() => OM.createType({ name: "Person", plural: "People", layout: "basic" }).id);
    await ui(ev); await ev(t => go("type-" + t), tid); await settle(p);
    await p.check(`#viewBody input[data-act-change="om-t-desc"][data-t="${tid}"]`); await settle(p);
    await ev(t => { const rw = OM.createObject(t, { title: "Ada", open: true }); return rw.id; }, tid); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .om-descin")), "a type can show the description by default");
  });

  /* R2A-06 (row 73): block selection toolbar (turn into, colours, duplicate, delete in one undo step) and selecting blocks
     by dragging from the margin with the mouse. */
  await T("R2A-06", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Select", "one\n\ntwo\n\nthree"); await settle(p);
    await p.locator("#viewBody .afe-ed > p").nth(0).click(); await p.keyboard.press("Escape"); await settle(p); await p.keyboard.press("Shift+ArrowDown"); await settle(p);
    ok(await ev(() => !!document.querySelector("#dxk-btb")), "a toolbar appears over the two selected blocks");
    await p.selectOption("#dxk-btb .dxk-turn", "h2"); await settle(p);
    let m = await body(p, pid); ok(/^## one$/m.test(m) && /^## two$/m.test(m) && /^three$/m.test(m), "Turn into Heading 2 changes both: " + JSON.stringify(m));
    await p.click('#dxk-btb [data-bk="text"][data-c="red"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .afe-ed h2 span.afe-c-red").length === 2), "text colour on both blocks");
    await p.click('#dxk-btb [data-bk="bg"][data-c="blue"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .afe-ed h2 mark.afe-bg-blue").length === 2), "background colour on both blocks");
    await p.keyboard.press("Escape"); await settle(p);
    await p.keyboard.press("Control+z"); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .afe-ed h2 mark.afe-bg-blue").length === 0 && document.querySelectorAll("#viewBody .afe-ed h2 span.afe-c-red").length === 2), "one undo step takes back the colour of both");
    // drag from the margin over the three blocks
    const box = await ev(() => { const bs = [...document.querySelectorAll("#viewBody .afe-ed > *")].filter(x => !x.classList.contains("afe-ui")); const a = bs[0].getBoundingClientRect(), c = bs[bs.length - 1].getBoundingClientRect(); return { x: document.querySelector("#viewBody .afe-ed").getBoundingClientRect().left - 8, y0: a.top + 4, y1: c.top + 6 }; });
    await p.mouse.move(box.x, box.y0); await p.mouse.down(); await p.mouse.move(box.x, (box.y0 + box.y1) / 2, { steps: 4 }); await p.mouse.move(box.x, box.y1, { steps: 4 }); await p.mouse.up(); await settle(p);
    const n = await ev(() => document.querySelectorAll("#viewBody .afe-ed .dxk-bsel").length);
    ok(n === 3, "dragging from the margin selects the three blocks: " + n);
    await p.click('#dxk-btb [data-bx="dup"]'); await settle(p);
    m = await body(p, pid); ok((m.match(/three/g) || []).length === 2, "Duplicate copies the selection");
    await p.click('#dxk-btb [data-bx="del"]'); await settle(p);
    m = await body(p, pid); ok((m.match(/three/g) || []).length === 1, "Delete removes it again");
  });

  /* R2A-07 (row 1): the [[ picker offers tasks and projects (with their type), and links them. */
  await T("R2A-07", async ({ p, ev, ok }) => {
    const o = await ev(() => ({ t: createTask({ title: "Ship the beta", status: "next" }).id, p: createProject({ name: "Shipping lane" }).id }));
    const pid = await newPage(p, "Plan", "x"); await settle(p);
    await typeIn(p, pid, ["Enter", "[[", "Ship"]); await settle(p);
    const items = await ev(() => (W11N.picker.items || []).map(x => x.kind + ":" + x.label));
    ok(items.includes("obj:Ship the beta") && items.includes("obj:Shipping lane"), "the picker lists the task and the project: " + items.join(" | "));
    const sub = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-obj")].map(b => b.innerText.replace(/\s+/g, " ")).join(" | "));
    ok(/Ship the beta.*Task/.test(sub), "with its type: " + sub);
    await p.click("#w11n-lp .w11n-lp-obj:has-text('Ship the beta')"); await settle(p);
    ok(new RegExp("\\[\\[task:" + o.t + "\\|Ship the beta\\]\\]").test(await body(p, pid)), "the task link is saved");
    ok(await ev(() => !!document.querySelector("#viewBody .afe-tlink")), "and shows as a chip");
  });
});
