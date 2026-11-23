/* Files as objects (js/objects/files.js, lib/fileobj.js, routes "files" / "file-<id>" in js/objects/objects.js), ids FO-xx; CONTRACT.md
   "Files as objects". Real mouse and keyboard; FO-05 runs two devices on the real sync server.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/files.smoke.js */
"use strict";
const { harness, PNG } = require("./docs-lib");
const H = harness("files.smoke.js");
const { T } = H;
const b64 = s => Buffer.from(s).toString("base64");
const IMG = "data:image/png;base64," + PNG;
const TXT = "data:text/plain;base64," + b64("hello world from a text file");
const PDF = "data:application/pdf;base64," + b64("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
const MP3 = "data:audio/mpeg;base64,SUQzBAAAAAAA";
/* Data stored before this feature existed: attachments on a task and a page that shows one of them. */
const init = ([IMG, TXT, PDF, MP3]) => { try { if (!localStorage.getItem("trellis-tasks-v1")) localStorage.setItem("trellis-tasks-v1", JSON.stringify({
  tasks: { tm1: { id: "tm1", title: "Quarterly report", status: "next", createdAt: 1700000000000, updatedAt: 1700000000000, attachments: [
    { id: "am1", name: "chart.png", type: "image/png", size: 68, data: IMG, addedAt: 1700000000000 }, { id: "am2", name: "notes.txt", type: "text/plain", size: 28, data: TXT, addedAt: 1700000100000 },
    { id: "am3", name: "spec.pdf", type: "application/pdf", size: 50, data: PDF }, { id: "am4", name: "memo.mp3", type: "audio/mpeg", size: 9, data: MP3 }] } },
  projects: {}, pages: { pg1: { id: "pg1", title: "Board notes", body: "See ![chart](attachment:am1)", createdAt: 1700000000000, updatedAt: 1700000000000, deletedAt: null } }, settings: {} })); } catch (e) { /* no storage */ } };
const INIT = { init: { content: `(${init})(${JSON.stringify([IMG, TXT, PDF, MP3])})` } };
const rows = ev => ev(() => [...document.querySelectorAll("#foRows tr[data-fo]")].map(r => ({ id: r.dataset.fo, name: r.querySelector(".fo-open span:last-child").textContent, cells: [...r.children].map(c => c.innerText.trim()) })));

H.run(async () => {
  /* FO-01: the Files library lists attachments that existed before (no migration step, nothing copied) and new ones (attached
     to a task, added in the library), with type, size, date and the objects that use them; names are searchable; sortable. */
  await T("FO-01", async ({ p, ev, ok, wait, go }) => {
    ok(await ev(() => OM.type("file").name === "File" && !OM.types().some(t => t.id === "file")), "a built-in File type (not offered for new objects)");
    await p.click('#side [data-route="files"]'); await wait(700);
    let r = await rows(ev);
    const chart = r.find(x => x.id === "am1");
    ok(r.length === 4 && chart && /Image/.test(chart.cells[1]) && /68 B/.test(chart.cells[2]) && /Quarterly report/.test(chart.cells[4]) && /Board notes/.test(chart.cells[4]), "existing attachments are listed with type, size and users: " + JSON.stringify(chart));
    ok(await ev(() => !Object.values(Store.all("pages")).some(x => x.otype === "file") && S.tasks.tm1.attachments.length === 4), "listing made no records and moved nothing");
    await ev(() => localAttach(S.tasks.tm1, [new File(["a,b\n1,2"], "budget.csv", { type: "text/csv" })])); await wait(300);
    await p.setInputFiles('#viewBody input[data-act-change="fo-add"]', { name: "logo.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") }); await wait(800);
    r = await rows(ev);
    const csv = r.find(x => x.name === "budget.csv"), logo = r.find(x => x.name === "logo.png");
    ok(r.length === 6 && csv && /Quarterly report/.test(csv.cells[4]) && logo && logo.cells[4] === "—", "new attachments appear: one on a task, one added in the library (used by nothing)");
    ok(await ev(id => { const x = Store.all("pages")["fo-" + id]; return !!x && x.otype === "file" && x.attachments[0].id === id && x.attachments[0].data.startsWith("data:image/png"); }, logo.id), "a file added in the library is a File record holding its attachment");
    await p.fill("#foQ", "char"); await wait(200);
    r = await rows(ev);
    ok(r.length === 1 && r[0].id === "am1", "searching names filters the list");
    await p.fill("#foQ", ""); await wait(200);
    await p.click('#viewBody [data-act="fo-sort"][data-v="size"]'); await wait(300);
    r = await rows(ev);
    ok(r.map(x => parseInt(x.cells[2], 10)).every((v, i, a) => !i || a[i - 1] >= v) && r[r.length - 1].cells[2] === "7 B", "sort by size, largest first: " + r.map(x => x.cells[2]).join());
    ok(await ev(() => document.querySelector('.fo-tbl th[aria-sort="descending"],.fo-tbl th[aria-sort="ascending"]').innerText.includes("Size")), "the sorted column says so (aria-sort)");
    await p.click('#viewBody [data-act="fo-sort"][data-v="size"]'); await wait(300);
    ok((await rows(ev))[0].cells[2] === "7 B", "and the other way round: " + (await rows(ev))[0].cells[2]);
    await p.selectOption('#viewBody select[data-act-change="fo-kind"]', "audio"); await wait(300);
    ok((await rows(ev)).map(x => x.id).join() === "am4", "filter by kind");
  }, INIT);

  /* FO-02: tags and relations (properties) on a file: the first one makes its record (fo-<id>, the owner's workspace). */
  await T("FO-02", async ({ p, ev, ok, wait, go }) => {
    await go("files"); await wait(500);
    await p.click('#foRows tr[data-fo="am2"] .fo-open'); await wait(600);
    ok(await ev(() => location.hash === "#file-am2" && /notes\.txt/.test(document.querySelector(".fo-title").textContent)), "a row opens the file's page");
    await p.fill('form[data-form="fo-tag-add"] input[name="t"]', "q4"); await p.keyboard.press("Enter"); await wait(400);
    await p.fill('form[data-form="fo-tag-add"] input[name="t"]', "#finance"); await p.keyboard.press("Enter"); await wait(400);
    const rec = await ev(() => Store.all("pages")["fo-am2"]);
    ok(rec && rec.otype === "file" && rec.att === "am2" && JSON.stringify(rec.tags) === '["q4","finance"]', "tags make the File record: " + JSON.stringify(rec && rec.tags));
    ok(/#q4/.test(await ev(() => document.querySelector(".fo-tagrow").innerText)), "tags show on the page");
    await p.click('[data-act="fo-prop-add"]'); await wait(700);
    await p.fill('#modalWrap form[data-form="om-ap-new"] input[name="n"]', "Client"); await p.click('#modalWrap form[data-form="om-ap-new"] button[type="submit"], #modalWrap form[data-form="om-ap-new"] button.primary'); await wait(600);
    await ev(() => { if (!document.getElementById("modalWrap").hidden) closeModal(); }); await wait(300);
    const pid = await ev(() => (OM.props().find(f => f.name === "Client") || {}).id);
    ok(pid && await ev(id => (Store.all("pages")["fo-am2"].lprops || []).includes(id), pid), "a property added to the file (object model's own dialog)");
    ok(await ev(() => /Client/.test(document.querySelector('.fo-page [data-om-props]').innerText)), "the property panel shows it");
    await ev(id => OM.setVal("pages", "fo-am2", id, "Acme"), pid); await wait(300);
    const pr = await ev(() => ({ t: S.tasks.tm1.title, ref: OM.createProp({ name: "Contract", ptype: "object" }).id }));
    await ev(id => OM.setVal("pages", "fo-am2", id, ["tm1"]), pr.ref); await wait(300);
    const v = await ev(([a, b]) => Store.all("pages")["fo-am2"].cf, [pid, pr.ref]);
    ok(v[pid] === "Acme" && JSON.stringify(v[pr.ref]) === '["tm1"]', "values, including a relation to another object, are stored on the file: " + JSON.stringify(v));
    await p.click('[data-act="fo-rename"]'); await wait(300);
    await p.fill('form[data-form="fo-ren"] input[name="n"]', "meeting-notes.txt"); await p.keyboard.press("Enter"); await wait(400);
    ok(await ev(() => S.tasks.tm1.attachments.find(a => a.id === "am2").name === "meeting-notes.txt" && Store.all("pages")["fo-am2"].title === "meeting-notes.txt" && /meeting-notes/.test(document.querySelector(".fo-title").textContent)), "renaming renames the attachment where it is held, and the record");
    await go("files"); await wait(400);
    await p.selectOption('#viewBody select[data-act-change="fo-tag"]', "finance"); await wait(300);
    ok((await rows(ev)).map(x => x.id).join() === "am2", "the library filters by tag");
    await ev(() => OM.row("fo-am2") && go(OM.route(OM.row("fo-am2")))); await wait(300);
    ok(await ev(() => location.hash === "#file-am2"), "the File record routes to its file page");
  }, INIT);

  /* FO-03: previews: image, text, PDF and audio, in the page. */
  await T("FO-03", async ({ p, ev, ok, wait, go }) => {
    await go("file-am1"); await wait(700);
    ok(await ev(() => { const i = document.querySelector("#foPrev img.fo-img"); return !!i && i.src.startsWith("data:image/png") && i.alt === "chart.png" && i.complete && i.naturalWidth === 1; }), "an image shows itself");
    await go("file-am2"); await wait(800);
    ok(await ev(() => (document.querySelector("#foPrev pre.fo-text") || {}).textContent === "hello world from a text file"), "a text file shows its text");
    await go("file-am3"); await wait(800);
    ok(await ev(() => { const o = document.querySelector("#foPrev object.fo-pdf"); return !!o && o.type === "application/pdf" && /^blob:/.test(o.data); }), "a PDF is embedded from a blob: URL");
    await go("file-am4"); await wait(500);
    ok(await ev(() => { const a = document.querySelector("#foPrev audio"); return !!a && a.controls && a.src.startsWith("data:audio/mpeg"); }), "audio gets the player");
    ok(await ev(() => /Quarterly report/.test(document.querySelector(".fo-page").innerText)), "the file page lists what uses it");
  }, INIT);

  /* FO-04: deleting a file that is still used warns first and names the users; an unused one is deleted after a plain confirm. */
  await T("FO-04", async ({ p, ev, ok, wait, go }) => {
    await go("file-am1"); await wait(600);
    await p.click('[data-act="fo-del"]'); await wait(300);
    const m = await ev(() => ({ warn: (document.querySelector("#modalWrap .fo-warn") || {}).textContent || "", uses: document.querySelector("#modalWrap .fo-uses").innerText, btn: document.querySelector('#modalWrap [data-act="fo-del-go"]').textContent }));
    ok(/2 objects use this file/.test(m.warn) && /Quarterly report/.test(m.uses) && /Board notes/.test(m.uses) && m.btn === "Delete anyway", "a warning with the users first: " + JSON.stringify(m));
    await p.click('#modalWrap [data-act="close-modal"]'); await wait(200);
    ok(await ev(() => S.tasks.tm1.attachments.some(a => a.id === "am1")), "Cancel keeps it");
    await p.click('[data-act="fo-del"]'); await wait(300); await p.click('#modalWrap [data-act="fo-del-go"]'); await wait(500);
    ok(await ev(() => !S.tasks.tm1.attachments.some(a => a.id === "am1") && location.hash === "#files" && !document.querySelector('#foRows tr[data-fo="am1"]')), "Delete anyway removes it from its task and the library");
    await p.setInputFiles('#viewBody input[data-act-change="fo-add"]', { name: "lonely.txt", mimeType: "text/plain", buffer: Buffer.from("x") }); await wait(600);
    const id = await ev(() => FilesUI.entries().find(e => e.name === "lonely.txt").id);
    await go("file-" + id); await wait(400); await p.click('[data-act="fo-del"]'); await wait(300);
    ok(await ev(() => !document.querySelector("#modalWrap .fo-warn") && document.querySelector('#modalWrap [data-act="fo-del-go"]').textContent === "Delete"), "an unused file: no warning, a plain Delete");
    await p.click('#modalWrap [data-act="fo-del-go"]'); await wait(400);
    ok(await ev(i => !FilesUI.entry(i) && !!Store.all("pages")["fo-" + i].deletedAt, id), "deleted (its record goes to the trash)");
  }, INIT);

  /* FO-05: a file object syncs between two devices: the attachment with its task, the tags with the File record, a file added in
     the library with its record; the second device lists both with tags and users. */
  await T("FO-05", async ({ ok, dev }) => {
    const A = await dev("A"), B = await dev("B");
    const pre = await A.ev(async img => { const t = createTask({ title: "Synced task", status: "next" }); const c = S.tasks[t.id]; c.attachments = [{ id: "sy1", name: "shared.png", type: "image/png", size: 68, data: img, addedAt: Date.now() }]; saveTask(c); go("files"); await new Promise(r => setTimeout(r, 800)); FilesUI.setTags("sy1", ["shared"]); await FilesUI.add([new File(["plain"], "readme.txt", { type: "text/plain" })]); return t.id; }, IMG);
    await A.sync(); await B.sync();
    await B.ev(() => go("files")); await B.waitForTimeout(900);
    const got = await B.ev(() => FilesUI.entries().map(e => ({ id: e.id, name: e.name, tags: e.tags, uses: e.uses.map(u => u.id) })));
    const s = got.find(e => e.id === "sy1"), rd = got.find(e => e.name === "readme.txt");
    ok(s && JSON.stringify(s.tags) === '["shared"]' && s.uses.includes(pre) && rd, "device B lists both files, the tag and the user: " + JSON.stringify(got));
    ok(await B.ev(() => /Synced task/.test(document.querySelector('#foRows tr[data-fo="sy1"]').innerText) && /#shared/.test(document.querySelector('#foRows tr[data-fo="sy1"]').innerText)), "and shows them in its library");
    await B.ev(() => FilesUI.setTags("sy1", ["shared", "from-b"]));
    await B.sync(); await A.sync();
    ok(await A.ev(() => JSON.stringify(FilesUI.entry("sy1").tags)) === '["shared","from-b"]', "a tag added on B reaches A");
  }, { server: true, noPage: true });
});
