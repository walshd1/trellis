/* Office exports in the app (js/notes/office-export.js on lib/docmodel.js, lib/odf.js, lib/ooxml.js; CONTRACT.md "Office exports"),
   ids XO-xx. Every file the UI makes is checked in Node with test/odf-check.js (ODF essentials, strict XML).
   Run: node test/office-export.smoke.js   (ONLY=XO-03 runs one) */
"use strict";
const { browserType: chromium, until } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const { checkOdf, readZip, parseXml, find, findAll, textOf } = require("./odf-check.js");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn, execFileSync } = require("child_process");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    p.reqs = [];
    await p.route(/^https?:\/\//, async r => {
      const u = r.request().url();
      if (o.server && u.startsWith("https://sync.example/v1/convert")) return o.server(r, p);
      if (o.allow && u.startsWith(o.allow)) return r.continue();
      return r.abort();
    });
    await p.clock.install({ time: new Date("2026-11-18T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.evaluate(() => Lazy.load("office")); // a Lazy group (js/notes/docs-io.js): loaded when idle, which the fake clock holds back
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    await ev(() => { OfficeExport.test.noDownload = true; });
    /** the last file the UI made, as {name, bytes: Buffer} */
    const last = async () => { const f = await ev(() => { const x = OfficeExport.files[OfficeExport.files.length - 1]; return x ? { name: x.filename, type: x.type, bytes: Array.from(x.bytes) } : null; }); return f && { name: f.name, type: f.type, bytes: Buffer.from(f.bytes) }; };
    // a pick makes a file (OfficeExport.files): wait for it rather than a fixed time
    const pick = async (fmt, to) => { const n0 = await ev(() => OfficeExport.files.length); await p.click(`#modalWrap .xo-fmt[data-fmt="${fmt}"]${to ? `[data-to="${to}"]` : ":not([data-to])"}`); await until(p, n0 => OfficeExport.files.length > n0, n0, 15000); return last(); };
    await fn({ p, ctx, ev, wait, ok, go, last, pick });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const PAGE_MD = `Intro with **bold** and a [link](https://example.com).

## Goals
- Ship the export
  - ODT first
- [x] Tests written

## Risks
> [!WARNING] Time
> Short on it

| Area | Owner |
|---|---|
| Docs | Ana |

![Logo|50%](data:image/png;base64,${PNG})

A claim.[^1]

[^1]: A footnote.
`;
const odtText = r => findAll(find(r.parts["content.xml"], "office:text"), "text:p").concat(findAll(r.parts["content.xml"], "text:h")).map(textOf);

(async () => {
  browser = await chromium.launch();

  /* XO-01: a page's More dialog offers OpenDocument Text, Word and OpenDocument Presentation; each download is a valid file
     with the page's headings, lists, callout, table, embedded image and footnote */
  await T("XO-01", async ({ p, ev, ok, go, wait, pick }) => {
    const pid = await ev(md => { const pg = AFP.create({ title: "Export plan" }); AFP.update(pg.id, { body: md }); W9P.flush(); return pg.id; }, PAGE_MD);
    await go("page-" + pid);
    await p.click('.afp-tools [data-act="afp-more"]'); await wait(200);
    await p.click('#modalWrap [data-act="xo-open-page"]'); await wait(250);
    const labels = await ev(() => [...document.querySelectorAll("#modalWrap .xo-fmt")].map(b => b.querySelector("b").textContent));
    ok(JSON.stringify(labels) === JSON.stringify(["OpenDocument Text (.odt)", "Word (.docx)", "OpenDocument Presentation (.odp)"]), "the page dialog lists ODT, Word and ODP: " + labels);
    ok(await ev(() => document.querySelector("#modalWrap [data-xo-lo]").hidden), "no LibreOffice options without a converter");
    const odt = await pick("odt"); const r = checkOdf(odt.bytes, "odt");
    const texts = odtText(r);
    ok(odt.name === "Export plan.odt" && odt.type === "application/vnd.oasis.opendocument.text", "Export plan.odt downloaded");
    ok(texts.includes("Export plan") && texts.includes("Goals") && texts.includes("ODT first") && texts.includes("Short on it") && texts.includes("Docs"), "headings, nested list, callout and table in the ODT");
    ok(r.entries.some(e => e.name === "Pictures/img1.png") && find(r.parts["content.xml"], "text:note"), "the image is embedded and the footnote is a real footnote");
    await p.click('.afp-tools [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="xo-open-page"]'); await wait(200);
    const docx = await pick("docx"); const ents = readZip(docx.bytes); const dx = ents.find(e => e.name === "word/document.xml").data.toString();
    parseXml(dx);
    ok(docx.name === "Export plan.docx" && dx.includes("Ship the export") && ents.some(e => e.name === "word/media/image1.png") && ents.some(e => e.name === "word/footnotes.xml"), "Word file with the same content, picture and footnotes");
    ok(await ev(() => !document.querySelector("#modalWrap .xo-menu")), "the dialog closes after a download");
    await p.click('.afp-tools [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="xo-open-page"]'); await wait(200);
    const odp = await pick("odp"); const pr = checkOdf(odp.bytes, "odp");
    const titles = findAll(pr.parts["content.xml"], "draw:frame").filter(f => f.attrs["presentation:class"] === "title").map(textOf);
    ok(JSON.stringify(titles) === JSON.stringify(["Export plan", "Export plan", "Goals", "Risks"]), "one slide per heading after the title slide: " + titles);
  });

  /* XO-02: the project menu exports the project's views as spreadsheets (one sheet per view, each view's filter applied),
     the project as a document (sections, tasks) and as slides (one per section) */
  await T("XO-02", async ({ p, ev, ok, go, wait, pick }) => {
    const pid = await ev(() => {
      const pj = createProject({ name: "Launch" }); const P = S.projects[pj.id];
      P.sections = [{ id: "s1", title: "Design" }, { id: "s2", title: "Build" }]; saveProject(P);
      createTask({ title: "=HYPERLINK(\"http://evil.example\")", projectId: pj.id, sectionId: "s1", status: "next", priority: 4, due: "2026-11-20", estimate: 90 });
      createTask({ title: "Sketch", projectId: pj.id, sectionId: "s1", status: "next", priority: 1 });
      createTask({ title: "Code it", projectId: pj.id, sectionId: "s2", status: "next", priority: 3, due: "2026-12-01T09:30" });
      return pj.id;
    });
    await go("project-" + pid);
    await ev(pid => { const P = S.projects[pid]; const v = ProjectUI.makeView("Urgent", "table", ""); v.filter = "priority >= 3"; P.views.push(v); saveProject(P); }, pid);
    await go("project-" + pid);
    await p.click('[data-act="pj-pop"][data-v="menu"]'); await wait(150);
    await p.click('[data-act="xo-open-project"]'); await wait(250);
    const labels = await ev(() => [...document.querySelectorAll("#modalWrap .xo-fmt b")].map(b => b.textContent));
    ok(labels.join("|") === "OpenDocument Spreadsheet (.ods)|Excel (.xlsx)|OpenDocument Text (.odt)|Word (.docx)|OpenDocument Presentation (.odp)", "project formats: " + labels.join(", "));
    const ods = await pick("ods"); const r = checkOdf(ods.bytes, "ods"); const c = r.parts["content.xml"];
    const tables = findAll(c, "table:table"); const names = tables.map(t => t.attrs["table:name"]);
    const nViews = await ev(pid => S.projects[pid].views.length, pid);
    ok(tables.length === nViews && names.includes("Urgent"), "one sheet per view: " + names.join(", "));
    const urgent = tables[names.indexOf("Urgent")]; const cellsOf = row => row.children.filter(x => x.name === "table:table-cell");
    const tcol = cellsOf(findAll(urgent, "table:table-row")[0]).map(textOf).indexOf("Title");
    const rows = findAll(urgent, "table:table-row").slice(1).map(row => textOf(cellsOf(row)[tcol]));
    ok(rows.length === 2 && rows.some(x => x.startsWith("=HYPERLINK")) && rows.includes("Code it") && !rows.includes("Sketch"), "the Urgent sheet holds only what its filter shows: " + JSON.stringify(rows));
    const cells = findAll(urgent, "table:table-cell");
    const evil = cells.find(x => textOf(x).startsWith("=HYPERLINK")); ok(evil.attrs["office:value-type"] === "string" && !r.xml["content.xml"].includes("table:formula"), "a title that looks like a formula stays a text cell");
    ok(cells.some(x => x.attrs["office:value-type"] === "date" && x.attrs["office:date-value"] === "2026-11-20") && cells.some(x => x.attrs["office:date-value"] === "2026-12-01T09:30:00"), "due dates are date cells");
    ok(find(c, "table:database-range") && findAll(urgent, "table:table-header-rows").length === 1, "header rows and autofilter ranges");
    await p.click('[data-act="pj-pop"][data-v="menu"]'); await wait(150); await p.click('[data-act="xo-open-project"]'); await wait(200);
    const xl = await pick("xlsx"); const ents = readZip(xl.bytes); const wb = parseXml(ents.find(e => e.name === "xl/workbook.xml").data.toString());
    ok(xl.name === "Launch.xlsx" && findAll(wb, "sheet").length === nViews && !ents.some(e => /<f[ >]/.test(e.data.toString())), "Excel: a sheet per view, no formulas");
    await p.click('[data-act="pj-pop"][data-v="menu"]'); await wait(150); await p.click('[data-act="xo-open-project"]'); await wait(200);
    const odt = await pick("odt"); const t = odtText(checkOdf(odt.bytes, "odt"));
    ok(t.includes("Design") && t.includes("Build") && t.includes("Sketch") && t.some(x => x.startsWith("Code it")), "the project document has its sections and tasks");
    await p.click('[data-act="pj-pop"][data-v="menu"]'); await wait(150); await p.click('[data-act="xo-open-project"]'); await wait(200);
    const odp = await pick("odp"); const pr = checkOdf(odp.bytes, "odp");
    const titles = findAll(pr.parts["content.xml"], "draw:frame").filter(f => f.attrs["presentation:class"] === "title").map(textOf);
    ok(JSON.stringify(titles) === JSON.stringify(["Launch", "Design", "Build"]), "one slide per section: " + titles);
  });

  /* XO-03: the database view toolbar exports the grid; the current view is the first sheet, with its column widths */
  await T("XO-03", async ({ p, ev, ok, go, wait, pick }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Grid" }); createTask({ title: "Row one", projectId: pj.id, status: "next", estimate: 30 }); createTask({ title: "Row two", projectId: pj.id, status: "done" }); return pj.id; });
    await go("project-" + pid);
    await ev(pid => { const P = S.projects[pid]; const v = ProjectUI.makeView("Table", "table", ""); v.colW = { title: 240 }; P.views.push(v); P.viewId = v.id; saveProject(P); }, pid);
    await go("project-" + pid);
    ok(await ev(() => !!document.querySelector('.afd-bar [data-act="xo-open-view"]')), "Export… sits next to Export CSV in the grid toolbar");
    await p.click('.afd-bar [data-act="xo-open-view"]'); await wait(250);
    ok((await ev(() => [...document.querySelectorAll("#modalWrap .xo-fmt b")].map(b => b.textContent).join("|"))) === "OpenDocument Spreadsheet (.ods)|Excel (.xlsx)", "the view dialog offers ODS and Excel");
    const ods = await pick("ods"); const r = checkOdf(ods.bytes, "ods"); const c = r.parts["content.xml"];
    const first = findAll(c, "table:table")[0];
    ok(first.attrs["table:name"] === "Table" && ods.name === "Grid - Table.ods", "the current view comes first and names the file: " + ods.name);
    const tIdx = findAll(find(first, "table:table-header-rows"), "table:table-cell").map(textOf).indexOf("Title");
    const colStyle = findAll(first, "table:table-column")[tIdx].attrs["table:style-name"];
    const w = find(findAll(c, "style:style").find(s => s.attrs["style:name"] === colStyle), "style:table-column-properties").attrs["style:column-width"];
    ok(w === "6.35cm", "the stored column width (240 px) carries over: " + w);
    const heads = findAll(find(first, "table:table-header-rows"), "table:table-cell").map(textOf);
    ok(heads.length >= 3 && heads.includes("Title"), "headers are the grid's column labels: " + heads.join(", "));
  });

  /* XO-04: a task's full page exports the task as a document: fields, notes, checklist */
  await T("XO-04", async ({ p, ev, ok, go, wait, pick }) => {
    const tid = await ev(() => { const pj = createProject({ name: "Home" }); const t = createTask({ title: "Fix the gate", projectId: pj.id, status: "next", due: "2026-11-21", tags: ["diy"], notes: "Buy **hinges** first.", steps: [{ id: "a", text: "Measure", done: true }, { id: "b", text: "Drill", done: false }] }); return t.id; });
    await go("taskpage-" + tid);
    await p.click('.afp-tools [data-act="xo-open-task"]'); await wait(250);
    ok((await ev(() => [...document.querySelectorAll("#modalWrap .xo-fmt b")].map(b => b.textContent).join("|"))) === "OpenDocument Text (.odt)|Word (.docx)", "the task dialog offers ODT and Word");
    const odt = await pick("odt"); const r = checkOdf(odt.bytes, "odt"); const t = odtText(r);
    ok(odt.name === "Fix the gate.odt" && t.includes("Fix the gate") && t.includes("Buy hinges first.") && t.includes("Measure") && t.includes("Drill") && t.includes("Home") && t.includes("2026-11-21"), "title, project, due date, notes and checklist");
    const done = findAll(r.parts["content.xml"], "text:list-item").find(i => textOf(i) === "Measure");
    ok(!!done.attrs["text:style-override"], "the checked item is drawn as done");
    ok(textOf(find(r.parts["meta.xml"], "meta:keyword")) === "diy", "tags become document keywords");
    await p.click('.afp-tools [data-act="xo-open-task"]'); await wait(200);
    const dx = await pick("docx"); ok(readZip(dx.bytes).find(e => e.name === "word/document.xml").data.toString().includes("Drill"), "the Word file too");
  });

  /* XO-05: Settings → Data → Export formats: every task as a spreadsheet, a sheet per project and one for tasks without */
  await T("XO-05", async ({ p, ev, ok, go, wait, pick }) => {
    await ev(() => { const a = createProject({ name: "Alpha" }); createTask({ title: "A1", projectId: a.id, status: "next" }); createTask({ title: "Loose one", status: "inbox" }); createTask({ title: "Done one", projectId: a.id, status: "done" }); });
    await go("settings/data");
    await p.click('[data-act="xo-open-tasks"]'); await wait(250);
    const xl = await pick("xlsx"); const ents = readZip(xl.bytes); const wb = parseXml(ents.find(e => e.name === "xl/workbook.xml").data.toString());
    const names = findAll(wb, "sheet").map(s => s.attrs.name);
    ok(names.includes("Alpha") && names.includes("No project") && xl.name === "All tasks.xlsx", "a sheet per project plus No project: " + names.join(", "));
    const all = ents.filter(e => /worksheets\/sheet/.test(e.name)).map(e => e.data.toString()).join("");
    ok(all.includes("A1") && all.includes("Loose one") && !all.includes("Done one"), "open tasks only (the Include completed box is off)");
    await ev(() => { lpSet("ioExpDone", true); }); await p.click('[data-act="xo-open-tasks"]'); await wait(200);
    const ods = await pick("ods"); const r = checkOdf(ods.bytes, "ods");
    ok(r.xml["content.xml"].includes("Done one"), "ticking Include completed tasks adds done ones");
  });

  /* XO-06: with a Trellis Sync server that has LibreOffice, the dialog adds PDF / Word / PowerPoint via LibreOffice; the ODF
     file goes to POST /v1/convert and the answer is downloaded */
  const posts = [];
  await T("XO-06", async ({ p, ev, ok, go, wait, pick }) => {
    await ev(() => { W6D.syncServer = async () => ({ base: "https://sync.example", token: "tok-123" }); });
    const pid = await ev(md => { const pg = AFP.create({ title: "Deck" }); AFP.update(pg.id, { body: md }); W9P.flush(); return pg.id; }, PAGE_MD);
    await go("page-" + pid); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="xo-open-page"]'); await wait(500);
    const lo = await ev(() => { const b = document.querySelector("#modalWrap [data-xo-lo]"); return { hidden: b.hidden, text: b.innerText, items: [...b.querySelectorAll(".xo-fmt")].map(x => x.dataset.fmt + ">" + x.dataset.to) }; });
    ok(!lo.hidden && /on your Trellis Sync server/.test(lo.text), "a LibreOffice section names the server");
    ok(JSON.stringify(lo.items) === JSON.stringify(["odt>pdf", "odt>docx", "odp>pptx"]), "PDF, Word and PowerPoint via LibreOffice: " + lo.items);
    ok(/PDF via LibreOffice/.test(lo.text) && /Word via LibreOffice/.test(lo.text) && /PowerPoint via LibreOffice/.test(lo.text), "labels");
    const pdf = await pick("odt", "pdf"); await wait(200);
    ok(pdf.name === "Deck.pdf" && pdf.bytes.slice(0, 5).toString() === "%PDF-", "the converted PDF is downloaded: " + pdf.name);
    const post = posts.find(x => x.method === "POST");
    ok(post && post.to === "pdf" && post.auth === "Bearer tok-123" && post.type === "application/vnd.oasis.opendocument.text", "POST /v1/convert?to=pdf with the token and the ODF type");
    checkOdf(post.body, "odt"); ok(true, "the uploaded body is a valid ODT");
    await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="xo-open-page"]'); await wait(400);
    const pptx = await pick("odp", "pptx"); ok(pptx.name === "Deck.pptx" && posts.filter(x => x.method === "POST").pop().to === "pptx", "PowerPoint via LibreOffice converts the ODP");
  }, { server: async (r) => {
    const req = r.request(); const u = new URL(req.url()); const h = req.headers();
    posts.push({ method: req.method(), to: u.searchParams.get("to"), auth: h.authorization, type: h["content-type"], body: req.method() === "POST" ? req.postDataBuffer() : null });
    if (req.method() === "GET") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ available: true, formats: { odt: ["pdf", "docx"], ods: ["pdf", "xlsx"], odp: ["pdf", "pptx"] }, maxBytes: 20971520 }) });
    return r.fulfill({ status: 200, contentType: "application/octet-stream", body: Buffer.from("%PDF-1.7 fake converted bytes") });
  } });

  /* XO-07: the desktop app's own soffice (CAP.office) is used first; a conversion error is reported, nothing is saved */
  await T("XO-07", async ({ p, ev, ok, go, wait, pick }) => {
    await ev(() => {
      window.__calls = [];
      CAP.office = { status: async () => ({ available: true, formats: { odt: ["pdf", "docx"], ods: ["pdf", "xlsx"], odp: ["pdf", "pptx"] } }), convert: async (b, kind, to) => { window.__calls.push([b.length, kind, to]); if (to === "docx") throw new Error("soffice timed out"); return new TextEncoder().encode("%PDF-1.7 desktop"); } };
    });
    const pid = await ev(() => { const pj = createProject({ name: "Desk" }); createTask({ title: "x", projectId: pj.id, status: "next" }); return pj.id; });
    await go("project-" + pid); await p.click('[data-act="pj-pop"][data-v="menu"]'); await wait(150); await p.click('[data-act="xo-open-project"]'); await wait(400);
    const lo = await ev(() => document.querySelector("#modalWrap [data-xo-lo]").innerText);
    ok(/on this computer/.test(lo) && /PowerPoint via LibreOffice/.test(lo), "the desktop converter is offered: " + lo.replace(/\n/g, " | "));
    const pdf = await pick("odt", "pdf"); const calls = await ev(() => window.__calls);
    ok(pdf.name === "Desk.pdf" && calls[0][1] === "odt" && calls[0][2] === "pdf", "PDF via LibreOffice converts the project's document (not its sheets): " + JSON.stringify(calls));
    const before = await ev(() => OfficeExport.files.length);
    await p.click('[data-act="pj-pop"][data-v="menu"]'); await wait(150); await p.click('[data-act="xo-open-project"]'); await wait(400);
    await p.click('#modalWrap .xo-fmt[data-to="docx"]'); await wait(400);
    ok((await ev(() => OfficeExport.files.length)) === before && /couldn't convert the file: soffice timed out/.test(await ev(() => document.body.innerText)), "a failed conversion says why and saves nothing");
  });

  /* XO-08: the citations panel's "OpenDocument with citations" writes the rendered citations and the reference list */
  await T("XO-08", async ({ p, ev, ok, go, wait, last }) => {
    await ev(() => { ZK.setCfg({ on: true }); ZK.test.popDelay = 0; W12N.test.noDownload = true; });
    const pid = await ev(() => {
      S.settings.w11sBib = { clear2018: { id: "clear2018", type: "book", title: "Atomic Habits", author: [{ family: "Clear", given: "James" }], issued: { "date-parts": [[2018]] } } };
      S.settings.w11sStyle = "ieee"; saveSettings(); const nn = ZK.createNote({ title: "Cited", type: "permanent", body: "Habits compound [@clear2018]." }); W9P.flush(); return nn.id;
    });
    await go("page-" + pid); await wait(300);
    await p.click('[data-act="xo-cited-odt"]'); await wait(400);
    const f = await last(); const r = checkOdf(f.bytes, "odt"); const t = odtText(r);
    ok(f.name === "Cited.odt" && t.includes("Habits compound [1].") && t.some(x => /^\[1\] J\. Clear, Atomic Habits/.test(x)) && t.includes("References"), "citations rendered and a References list: " + JSON.stringify(t));
  });

  /* XO-09: the dialog fits 400 px in dark mode (no horizontal scroll) */
  await T("XO-09", async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => { const pg = AFP.create({ title: "Small screen" }); W9P.flush(); return pg.id; });
    await go("page-" + pid); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="xo-open-page"]'); await wait(250);
    ok(await ev(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && [...document.querySelectorAll("#modalWrap .xo-fmt")].every(b => b.getBoundingClientRect().right <= innerWidth)), "no horizontal scroll at 400 px");
  }, { width: 400, dark: true });

  /* XO-10: end to end with the real sync server and LibreOffice (the real soffice when installed, else a stand-in script):
     the page's "PDF via LibreOffice" goes app → POST /v1/convert → soffice → back to a download */
  {
    const tok = "office-export-smoke-token-0123456789";
    let bin = ""; try { bin = fs.realpathSync(execFileSync("sh", ["-c", "command -v soffice"], { encoding: "utf8" }).trim()); } catch (e) { bin = ""; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "xo-smoke-"));
    const standIn = !bin; // a stand-in script cannot run inside the sandbox (its interpreter and folder are not in it)
    if (!bin) { bin = path.join(tmp, "soffice"); fs.writeFileSync(bin, `#!${process.execPath}\nconst a = process.argv.slice(2), fs = require("fs"), path = require("path"); const out = a[a.indexOf("--outdir") + 1]; fs.writeFileSync(path.join(out, "input." + a[a.indexOf("--convert-to") + 1].split(":")[0]), "%PDF-1.7 stand-in");\n`, { mode: 0o755 }); }
    const port = await new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
    const srv = spawn(process.execPath, [path.resolve(__dirname, "../../server/src/server.js")], { stdio: "ignore", env: Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: tok, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: path.join(tmp, "data"), TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_CORS_ORIGINS: "*", TRELLIS_SYNC_LIBREOFFICE: bin, TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_TIMEOUT_MS: "120000", TRELLIS_SYNC_CONVERT_SANDBOX: standIn ? "off" : "auto" }) });
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) { if (await fetch(base + "/health").then(() => true, () => false)) break; await new Promise(r => setTimeout(r, 100)); }
    await T("XO-10", async ({ p, ev, ok, go, wait, pick }) => {
      await ev(([b, t]) => { W6D.syncServer = async () => ({ base: b, token: t }); }, [base, tok]);
      const pid = await ev(md => { const pg = AFP.create({ title: "Round trip" }); AFP.update(pg.id, { body: md }); W9P.flush(); return pg.id; }, PAGE_MD);
      await go("page-" + pid); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="xo-open-page"]');
      await p.waitForSelector('#modalWrap [data-xo-lo]:not([hidden]) .xo-fmt[data-to="pdf"]', { timeout: 10000 });
      await p.click('#modalWrap .xo-fmt[data-fmt="odt"][data-to="pdf"]');
      await p.waitForFunction(() => OfficeExport.files.some(f => f.filename === "Round trip.pdf"), null, { timeout: 120000 });
      const f = await ev(() => { const x = OfficeExport.files.find(y => y.filename === "Round trip.pdf"); return { type: x.type, head: new TextDecoder("latin1").decode(x.bytes.slice(0, 5)), size: x.bytes.length }; });
      ok(f.type === "application/pdf" && f.head === "%PDF-" && f.size > 10, `the page came back from ${/stand-in/.test(fs.readFileSync(bin, "latin1").slice(0, 300)) ? "a stand-in soffice" : "LibreOffice"} as a PDF (${f.size} bytes)`);
      ok(fs.readdirSync(tmp).filter(n => n.startsWith("trellis-convert-")).length === 0, "the server left no run directory behind");
    }, { allow: base });
    srv.kill(); fs.rmSync(tmp, { recursive: true, force: true });
  }

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
