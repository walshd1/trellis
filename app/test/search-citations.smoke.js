/* Wave 11 builder B (wave11-search.js (now js/notes/citations-core.js, js/notes/citations.js, js/notes/search-query.js, js/notes/search.js), prefix w11s): advanced search, saved searches, citations, audit cosmetics.
   Ids W11S-xx. Run: node app/test/search-citations.smoke.js   (ONLY=W11S-03 runs one;
   W11S_SHOTS=<dir> saves screenshots) */
"use strict";
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const { until } = require("./wait-lib.js"); // condition waits (W11S-04)
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const BIB = `@string{cs = "CreateSpace"}
@book{ahrens2017, author={Ahrens, S{\\"o}nke}, title={How to Take Smart Notes}, year={2017}, publisher=cs, address={North Charleston}}
@article{luhmann1981, author={Niklas Luhmann}, title={Kommunikation mit Zettelk{\\"a}sten}, journal={{\\"O}ffentliche Meinung}, volume={12}, number={3}, pages={222--228}, year=1981, doi={10.1000/zk}}`;
const CSL = JSON.stringify([{ id: "x1", "citation-key": "clear2018", type: "book", title: "Atomic Habits", author: [{ family: "Clear", given: "James" }], issued: { "date-parts": [[2018]] }, publisher: "Avery" }]);
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await ev(() => { ZK.setCfg({ on: true }); ZK.test.noDownload = true; ZK.test.popDelay = 0; W11S.test.noDownload = true; W11S.test.popDelay = 0; });
    const edit = async pid => { const sel = `.afp-doc[data-afp-page="${pid}"] .afp-seg [contenteditable="true"]`; await p.waitForSelector(sel, { timeout: 5000 }); const els = await p.$$(sel); const last = els[els.length - 1]; await last.click(); await p.keyboard.press("Control+End"); return last; };
    const search = async q => { await p.fill("#search", q); await wait(350); };
    await fn({ p, ctx, ev, wait, ok, go, edit, search });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const shot = async (p, name) => { if (process.env.W11S_SHOTS) await p.screenshot({ path: path.join(process.env.W11S_SHOTS, name + ".png") }); };
const seedNotes = ev => ev(() => {
  const a = ZK.createNote({ title: "Cognitive load", type: "permanent", body: "Working memory holds few chunks. #reading/articles" });
  const b = ZK.createNote({ title: "Chunking", type: "literature", body: "Memory chunks grow with expertise. #method" });
  const c = ZK.createNote({ title: "Unrelated", type: "fleeting", body: "Gardening tips, memory of roses. #reading" });
  const d = AFP.create({ title: "Plain page", body: "Lots of words before. The needle sits here. After." });
  return { a: a.id, b: b.id, c: c.id, d: d.id, ids: [a.zk.id, b.zk.id, c.zk.id] };
});
const rows = ev => ev(() => [...document.querySelectorAll("#zk-results .zk-row .row-title")].map(r => r.innerText.replace(/^\d+\s*/, "")).sort().join(","));

(async () => {
  browser = await chromium.launch();

  /* W11S-01: the query language (phrases, -exclude, OR, groups, fields, dates, regex guard and time budget, snippets). */
  await T("W11S-01", async ({ ev, ok }) => {
    const r = await ev(() => {
      const Q = W11S.Q; const now = new Date(2026, 10, 17, 10);
      const D = [
        { kind: "note", title: "Cognitive load", text: "Working memory holds few chunks.", id: "202611161000", tags: ["reading/articles"], type: "permanent", created: +new Date(2026, 10, 16), modified: +new Date(2026, 10, 16) },
        { kind: "note", title: "Chunking", text: "Memory chunks grow with expertise.", id: "202611161001", tags: ["method"], type: "literature", created: +new Date(2026, 0, 5), modified: +new Date(2026, 10, 10) },
        { kind: "page", title: "Unrelated", text: "Gardening tips, memory of roses.", id: "pg1", tags: [], type: "page", created: +new Date(2025, 5, 1), modified: +new Date(2025, 5, 1) },
        { kind: "task", title: "Buy roses", text: "", id: "t1", tags: ["home"], type: "task", created: +new Date(2026, 10, 17), modified: +new Date(2026, 10, 17) },
      ];
      const run = q => { const c = Q.compile(q, { now }); return D.filter(d => c.test(d)).map(d => d.title).join(",") + (c.errors.length ? " !" + c.errors.map(e => e.code).join("+") : ""); };
      const out = {}; ['"memory holds"', '"memory chunks"', "memory -roses", "gardening OR expertise", "(gardening OR expertise) -roses", "-(memory OR roses)", "NOT memory", "#reading", "tag:reading/articles", "type:literature", "type:page", "type:task", 'title:"cognitive load"', "title:/^ch/", "in:notes", "in:zk", "in:tasks", "created:2026-01..2026-02", "created:..2025-12", "modified:7d", "created:<2026", "created:2025", "/chunk(s|ing)/", "/(a+)+$/", "/x\\1/", "memory OR", "(memory", "memory)", "in:x", "created:soon", "id:2026111610"].forEach(q => { out[q] = run(q); });
      let t = 0; const slow = Q.compile("/memory/", { now, budget: 5, clock: () => (t += 3) }); const sres = D.map(d => slow.test(d));
      const c = Q.compile('memory "few chunks" /grow(s|ing)?/', { now }); const sn = Q.snippet("Lots of words before. Working memory holds few chunks and memory grows. Then " + "filler ".repeat(40), c.hl, { len: 80 });
      return { out, sres, timedOut: slow.timedOut, sn: sn.html };
    });
    const o = r.out;
    ok(o['"memory holds"'] === "Cognitive load" && o['"memory chunks"'] === "Chunking", 'quoted phrases match the exact phrase: "memory holds" → ' + o['"memory holds"']);
    ok(o["memory -roses"] === "Cognitive load,Chunking" && o["gardening OR expertise"] === "Chunking,Unrelated", "-exclude and OR");
    ok(o["(gardening OR expertise) -roses"] === "Chunking" && o["-(memory OR roses)"] === "" && o["NOT memory"] === "Buy roses", "parentheses group terms; -( … ) and NOT negate");
    ok(o["#reading"] === "Cognitive load" && o["tag:reading/articles"] === "Cognitive load", "#tag and tag: (nested tags match their parent)");
    ok(o["type:literature"] === "Chunking" && o["type:page"] === "Unrelated" && o["type:task"] === "Buy roses" && o['title:"cognitive load"'] === "Cognitive load" && o["title:/^ch/"] === "Chunking", "type: and title: (words, quoted, /regex/)");
    ok(o["in:notes"] === "Cognitive load,Chunking,Unrelated" && o["in:zk"] === "Cognitive load,Chunking" && o["in:tasks"] === "Buy roses", "in:notes / in:zk / in:tasks");
    ok(o["created:2026-01..2026-02"] === "Chunking" && o["created:..2025-12"] === "Unrelated" && o["modified:7d"] === "Cognitive load,Chunking,Buy roses" && o["created:<2026"] === "Unrelated" && o["created:2025"] === "Unrelated", "created:/modified: ranges, open ends, relative days, years: " + JSON.stringify([o["modified:7d"]]));
    ok(o["/chunk(s|ing)/"] === "Cognitive load,Chunking" && o["/(a+)+$/"] === " !unsafe" && o["/x\\1/"] === " !unsafe", "/regex/ works; nested repeats and back-references are refused");
    ok(r.timedOut && r.sres.join() === "true,false,false,false", "a regex that runs past its time budget stops the search and says so");
    ok(/!orSide/.test(o["memory OR"]) && /!paren/.test(o["(memory"]) && /!unparen/.test(o["memory)"]) && /!scope/.test(o["in:x"]) && /!date/.test(o["created:soon"]), "mistakes give messages (OR side, parentheses, scope, date)");
    ok(o["id:2026111610"] === "Cognitive load,Chunking", "id: matches an ID prefix");
    ok(/<mark class="w11s-hl">memory<\/mark> holds <mark class="w11s-hl">few chunks<\/mark>/.test(r.sn) && /<mark class="w11s-hl">grows<\/mark>/.test(r.sn) && /…$/.test(r.sn), "snippets mark words, phrases and regex matches: " + r.sn);
  });

  /* W11S-02: the slip-box search uses the language as you type, with highlighted snippets; #tag works. */
  await T("W11S-02", async ({ p, ev, ok, go }) => {
    const s = await seedNotes(ev); await go("zk");
    const type = async q => { await p.fill("#zk-q", ""); await p.click("#zk-q"); await p.keyboard.type(q, { delay: 5 }); await settle(p); };
    await type('"memory holds"'); ok(await rows(ev) === "Cognitive load", "phrase search in the slip box");
    await type("memory -roses"); ok(await rows(ev) === "Chunking,Cognitive load", "-exclude in the slip box");
    await type("gardening OR expertise"); ok(await rows(ev) === "Chunking,Unrelated", "OR in the slip box");
    await type("/chunk(s|ing)/"); ok(await rows(ev) === "Chunking,Cognitive load", "/regex/ in the slip box");
    await type("(gardening OR expertise) -roses"); ok(await rows(ev) === "Chunking", "grouping in the slip box");
    await type("#reading"); ok(await rows(ev) === "Cognitive load,Unrelated", '"#reading" finds notes tagged #reading and #reading/articles');
    await type("type:literature"); ok(await rows(ev) === "Chunking", "type: filter");
    await type(s.ids[2]); ok(await rows(ev) === "Unrelated", "search by note ID still works");
    await type("needle"); ok(await rows(ev) === "", "plain pages are not slip-box notes");
    await type("expertise"); const sn = await ev(() => document.querySelector("#zk-results .zk-row .w11s-snip").innerHTML);
    ok(/Memory chunks grow with <mark class="w11s-hl">expertise<\/mark>/.test(sn), "each slip-box result shows a snippet with the match highlighted: " + sn);
    await type("/(a+)+/"); ok(await ev(() => /could take too long/.test(document.querySelector("#zk-results").innerText)), "an unsafe regex explains itself");
    await ev(() => { W11S.test.budget = -1; }); await type("/memory/");
    ok(await ev(() => /took too long/.test(document.querySelector("#zk-results").innerText)), "a regex over the time budget says only part was searched");
    await ev(() => { W11S.test.budget = null; });
    const api = await ev(() => ZK.search('"memory chunks"').map(p => p.title).join());
    ok(api === "Chunking", "ZK.search(q) uses the same language");
  });

  /* W11S-03: app-wide search: notes with snippets; in:; task syntaxes unchanged; advanced queries reach tasks. */
  await T("W11S-03", async ({ p, ev, ok, search }) => {
    await seedNotes(ev);
    await ev(() => {
      const p = createProject({ name: "Home" });
      const mk = (title, f) => { const t = createTask(Object.assign({ title, status: "next" }, f)); return t.id; };
      mk("Alpha memory task", { tags: ["reading"], priority: 4 }); mk("Beta memory task", { status: "waiting" }); mk("Gamma memory task", { projectId: p.id, priority: 1 });
      const d = mk("Done memory task", {}); completeTask(d);
    });
    const taskTitles = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id] .row-title, #viewBody .row[data-id] .title")].map(x => x.innerText.trim()).filter(Boolean).sort().join("|"));
    await search("needle");
    const g = await ev(() => { const r = document.querySelector(".w11s-group"); return r ? r.innerHTML : ""; });
    ok(/Plain page/.test(g) && /<mark class="w11s-hl">needle<\/mark> sits here/.test(g), "notes and pages are listed with a highlighted snippet");
    await search('"memory chunks"'); ok((await ev(() => [...document.querySelectorAll(".w11s-group .row-title")].map(x => x.innerText).join())).includes("Chunking"), "phrase search in the app-wide search");
    await search("#reading"); ok(await ev(() => document.querySelectorAll(".w11s-group .w11s-hit").length) === 2 && /Alpha memory task/.test(await taskTitles()), "#tag finds tagged notes and tasks");
    await search("memory in:notes");
    ok(await ev(() => document.querySelectorAll(".w11s-group .w11s-hit").length) === 3 && !(await taskTitles()), "in:notes searches notes and pages only");
    await search("memory in:tasks");
    ok(!(await ev(() => document.querySelector(".w11s-group"))) && /Alpha memory task\|Beta memory task\|Gamma memory task/.test(await taskTitles()), "in:tasks searches tasks only: " + await taskTitles());
    // task syntaxes are untouched: the same result list as js/core/parse.js gives directly
    const same = await ev(() => ["status:next", "status:next @phone OR #reading", "-status:waiting memory", "priority >= 3 && done = false", "project:Home", "today | overdue", "cf.Stage = x"].map(q => { const a = W11S.compileSearchQuery(q), b = Filter.search(q, { now: new Date(), projects: Object.fromEntries(Object.values(S.projects).map(p => [p.id, { name: p.name }])), areas: {}, weekStart: 1, mode: S.settings.quickAddMode || "mindwtr" }); const ids = f => all().filter(t => { try { return f.test(t); } catch (e) { return false; } }).map(t => t.id).sort().join(); return [q, ids(a) === ids(b), a.dialect]; }));
    ok(same.every(x => x[1] && x[2] !== "w11s"), "Mindwtr, trellis, Vikunja and cf. queries go to the task filter unchanged: " + JSON.stringify(same));
    const adv = await ev(() => { const t = q => { const f = compileSearchQuery(q); return all().filter(f.test).map(x => x.title).sort().join("|"); }; return { grp: t("(alpha OR beta) memory"), neg: t("memory -(alpha OR gamma)"), re: t("/^(alpha|gamma) /"), mix: t("title:memory status:next -project:Home"), done: t("(done) memory status:done"), title: t("title:alpha") }; });
    ok(adv.grp === "Alpha memory task|Beta memory task" && adv.neg === "Beta memory task" && adv.re === "Alpha memory task|Gamma memory task", "parentheses and /regex/ now work for tasks: " + JSON.stringify(adv));
    ok(adv.mix === "Alpha memory task" && adv.done === "Done memory task" && adv.title === "Alpha memory task", "task terms (status:, project:) still work inside an advanced query; done tasks only when asked");
    await search("(alpha OR beta) memory"); ok(/Alpha memory task\|Beta memory task/.test(await taskTitles()), "the search page lists those tasks");
    await search("memory"); ok(await ev(() => !!document.querySelector('.search-sub [data-act="w11s-save"]') && !!document.querySelector('.search-sub [data-act="w11s-syntax"]')), "Save search and Search syntax buttons on the search page");
    // the syntax help lives in js/notes/search-dialogs.js, loaded on first use, so the dialog opens a moment after the click
    await ev(() => document.querySelector('[data-act="w11s-syntax"]').click()); await p.waitForSelector(".w11s-help", { timeout: 10000 }); const help = await ev(() => document.querySelector(".w11s-help").innerText);
    ok(/status:next/.test(help) && /Tasks only/.test(help) && /in:notes/.test(help) && /Saved filters keep the task filter syntax/.test(help), "the syntax help says where each syntax applies");
  });

  /* W11S-04: the Ctrl+K palette lists notes found by the language, with a snippet; Enter opens one. */
  await T("W11S-04", async ({ p, ev, ok, wait }) => {
    const s = await seedNotes(ev);
    // wait for the palette's input to have focus before typing, and for the hits of the whole query before reading:
    // each keystroke draws hits a moment later, and the palette used to draw a keystroke's own (stale) query
    await p.keyboard.press("Control+k"); await until(p, () => document.activeElement && document.activeElement.id === "pl-pal-q");
    await p.keyboard.type('"memory chunks" -roses');
    await until(p, () => /Memory chunks<\/mark>/.test([...document.querySelectorAll("#pl-pal-list .w11s-pal")].map(x => x.innerHTML).join("|")));
    const pal = await ev(() => [...document.querySelectorAll("#pl-pal-list .w11s-pal")].map(x => x.innerHTML).join("|"));
    ok(/Chunking/.test(pal) && /<mark class="w11s-hl">Memory chunks<\/mark>/.test(pal) && !/Unrelated/.test(pal), "palette page hits use the query language and show a snippet: " + pal.slice(0, 600));
    await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(() => S.route) === "page-" + s.b, "Enter opens the note");
  });

  /* W11S-04b: the palette draws the query in the box when its hits are drawn, not a keystroke's older one: a stale query
     drawn late showed hits the whole query excludes ("memory" finds the roses note, "-roses" drops it). */
  await T("W11S-04b", async ({ p, ev, ok }) => {
    await seedNotes(ev);
    await p.keyboard.press("Control+k"); await until(p, () => document.activeElement && document.activeElement.id === "pl-pal-q");
    await ev(() => { const q = document.getElementById("pl-pal-q"); q.value = "memory"; q.dispatchEvent(new Event("input", { bubbles: true })); q.value = '"memory chunks" -roses'; });
    await until(p, () => !!document.querySelector("#pl-pal-list .w11s-pal"));
    const pal = await ev(() => document.getElementById("pl-pal-list").innerText);
    ok(/Chunking/.test(pal) && !/Unrelated/.test(pal), "the hits are the whole query's, not the older keystroke's: " + pal.slice(0, 300));
  });

  /* W11S-05: saved searches: save, pin to the sidebar, open, palette entry, slip-box chips, delete; they sync. */
  await T("W11S-05", async ({ p, ev, ok, wait, search, go }) => {
    await seedNotes(ev); await ev(() => createTask({ title: "Memory task", status: "next" }));
    await search("memory -roses"); await p.click('.search-sub [data-act="w11s-save"]'); await wait(200);
    await p.fill('#modalWrap input[name="name"]', "Memory notes"); await p.click('#modalWrap button.primary'); await wait(300);
    const st = await ev(() => S.settings.w11sSaved.map(x => [x.name, x.q, x.where, x.pinned]));
    ok(JSON.stringify(st) === JSON.stringify([["Memory notes", "memory -roses", "all", true]]), "Save search stores name, query, scope and pin: " + JSON.stringify(st));
    ok(await ev(() => !!document.querySelector('[data-nav-group="w11s"] [data-route^="w11s-s-"]')), "a pinned search appears in the sidebar");
    await ev(() => { S.search = ""; document.getElementById("search").value = ""; }); await p.click('[data-nav-group="w11s"] [data-route^="w11s-s-"]'); await wait(300);
    const page = await ev(() => ({ route: S.route, notes: [...document.querySelectorAll(".w11s-group .row-title")].map(x => x.innerText).sort().join("|"), tasks: document.querySelector(".w11s-tasks").innerText }));
    ok(/^w11s-s-/.test(page.route) && /Chunking/.test(page.notes) && /Cognitive load/.test(page.notes) && !/Unrelated/.test(page.notes) && /Memory task/.test(page.tasks), "opening it runs the search (notes and tasks): " + JSON.stringify(page));
    await p.fill("#w11s-sq", "gardening"); await wait(300);
    ok(await ev(() => /Unrelated/.test(document.querySelector("#w11s-sres").innerText)), "the query can be edited in place");
    await p.keyboard.press("Control+k"); await wait(200); await p.keyboard.type("Memory notes"); await wait(250);
    ok(await ev(() => /Memory notes/.test(document.getElementById("pl-pal-list").innerText)), "saved searches are palette entries"); await p.keyboard.press("Escape");
    await go("zk"); await p.fill("#zk-q", "type:literature"); await wait(200); await p.click('.zk-bar [data-act="w11s-save"]'); await wait(200);
    await p.fill('#modalWrap input[name="name"]', "Lit notes"); await p.click('#modalWrap input[name="pinned"]'); await p.click('#modalWrap button.primary'); await wait(300);
    ok(await ev(() => S.settings.w11sSaved[1].where === "zk" && !S.settings.w11sSaved[1].pinned && !!document.querySelector(".w11s-zchip")), "the slip box saves its search too and shows saved slip-box searches as chips");
    await p.fill("#zk-q", ""); await ev(() => { S.ui.zkQ = ""; }); await p.click(".w11s-zchip"); await wait(300);
    ok(await rows(ev) === "Chunking", "a chip runs the slip-box search");
    const sync = await ev(() => { const k = TrellisSync.SYNC_KEYS; const a = { settings: { w11sSaved: [{ id: "a", name: "A", q: "x", updatedAt: 5 }] }, settingsMeta: { w11sSaved: 5 }, settingsTombstones: {}, tasks: {}, projects: {}, pages: {}, tombstones: {} }; const b = { settings: { w11sSaved: [{ id: "b", name: "B", q: "y", updatedAt: 6 }] }, settingsMeta: { w11sSaved: 6 }, settingsTombstones: {}, tasks: {}, projects: {}, pages: {}, tombstones: {} }; const m = TrellisSync.mergeSnapshots(a, b); return { keys: ["w11sSaved", "w11sBib", "w11sStyle"].every(x => k.includes(x)), merged: (m.snapshot || m).settings.w11sSaved.map(x => x.id).sort().join() }; });
    ok(sync.keys && sync.merged === "a,b", "saved searches and the bibliography are synced settings keys, merged per item: " + JSON.stringify(sync));
    await ev(() => ACT["w11s-manage"]()); await wait(150);
    const del = '#modalWrap [data-act="w11s-del"] >> nth=0'; await p.click(del); await p.click(del); await wait(200);
    ok(await ev(() => S.settings.w11sSaved.length === 1 && !document.querySelector('[data-nav-group="w11s"]')), "delete (with a confirm click) removes it and its sidebar entry");
  });

  /* W11S-06: BibTeX and CSL JSON import (paste, file, slip-box import); a local bibliography that syncs as a setting. */
  await T("W11S-06", async ({ p, ev, ok, go }) => {
    await go("w11s-bib");
    await p.click(".w11s-paste summary"); await p.fill("#w11s-bibtext", BIB); await p.click('[data-act="w11s-bibpaste"]'); await settle(p);
    const lib = await ev(() => S.settings.w11sBib);
    ok(lib.ahrens2017 && lib.ahrens2017.author[0].given === "Sönke" && lib.ahrens2017.publisher === "CreateSpace" && lib.luhmann1981["container-title"] === "Öffentliche Meinung" && lib.luhmann1981.page === "222–228" && lib.luhmann1981.DOI === "10.1000/zk", "pasted BibTeX becomes CSL items (macros, accents, page ranges, DOI)");
    await p.setInputFiles('input[data-act-change="w11s-bibfile"]', { name: "zotero.json", mimeType: "application/json", buffer: Buffer.from(CSL) }); await settle(p);
    ok(await ev(() => !!S.settings.w11sBib.clear2018 && S.settings.w11sBib.clear2018.title === "Atomic Habits"), "a CSL JSON file (Better BibTeX citation-key) imports");
    const list = await ev(() => document.querySelector("#w11s-biblist").innerText);
    ok(/Ahrens, Sönke\. 2017\. How to Take Smart Notes\. North Charleston: CreateSpace\./.test(list) && /3 references/.test(await ev(() => document.querySelector(".w11s-bibbar").innerText)), "the bibliography page lists formatted references: " + list.slice(0, 200) + " / " + await ev(() => document.querySelector(".w11s-bibbar").innerText));
    await p.fill("#w11s-bibq", "luhm"); await settle(p); ok(await ev(() => document.querySelectorAll(".w11s-bibitem").length) === 1, "filter the references");
    const zi = await ev(async () => { const r = ZK.importFiles([{ name: "lib.bib", text: "@book{doe2020, author={Doe, Jane}, title={Notes}, year={2020}}" }, { name: "n.md", text: "# A note\nbody" }]); await W11S.lastBibImport; return { notes: r.length, bib: !!S.settings.w11sBib.doe2020 }; });
    ok(zi.notes === 1 && zi.bib, "ZK.importFiles takes .bib files into the bibliography (Markdown still becomes notes)");
    const acc = await ev(() => { ACT["zk-import"](); const i = document.querySelector('#modalWrap input[type=file]:not([webkitdirectory])'); const v = i && i.accept; closeModal(); return v; });
    ok(/\.bib/.test(acc) && /\.json/.test(acc), "the slip-box import accepts .bib and .json: " + acc);
    await go("settings/general"); ok(await ev(() => /Citation style/.test(document.querySelector("#viewBody").innerText) && /4 references/.test(document.querySelector("#viewBody").innerText)), "Settings has a Citations section");
  });

  /* W11S-07: @citekey autocomplete in the editor (keyboard), citations render as (Author Year) with hover details. */
  await T("W11S-07", async ({ p, ev, ok, go, edit }) => {
    await ev(b => W11S.importText(b), BIB);
    const pid = await ev(() => ZK.createNote({ title: "Cites", type: "permanent", body: "Claim" }).id); await go("page-" + pid);
    await edit(pid); await p.keyboard.type(" [@ahr"); await settle(p);
    const pop = await ev(() => { const a = document.querySelector(".w11s-ac"); return a ? a.innerText : ""; });
    ok(/@ahrens2017/.test(pop) && /Ahrens \(2017\)/.test(pop), "typing [@ offers matching citation keys: " + pop.replace(/\n/g, " "));
    await p.keyboard.press("Enter"); await settle(p); await p.keyboard.type(" and "); await p.keyboard.type("@luh"); await settle(p);
    ok(await ev(() => /@luhmann1981/.test((document.querySelector(".w11s-ac") || {}).innerText || "")), "a bare @ offers keys too");
    await p.keyboard.press("Tab"); await settle(p);
    await ev(() => document.activeElement.blur()); await settle(p);
    const body = await ev(id => AFP.get(id).body, pid);
    ok(/Claim \[@ahrens2017\] and \[@luhmann1981\]/.test(body), "Enter / Tab insert [@key] (a bare @ is wrapped in brackets): " + JSON.stringify(body));
    await go("zk"); await go("page-" + pid); await settle(p);
    const chips = await ev(() => [...document.querySelectorAll("#viewBody .w11s-cite")].map(c => [c.innerText, c.dataset.md]));
    ok(JSON.stringify(chips) === JSON.stringify([["(Ahrens 2017)", "[@ahrens2017]"], ["(Luhmann 1981)", "[@luhmann1981]"]]), "citations render as (Author Year) chips that keep their Markdown: " + JSON.stringify(chips));
    await p.hover("#viewBody .w11s-cite >> nth=0"); await settle(p);
    const hov = await ev(() => { const x = document.querySelector(".w11s-pop"); return x ? x.innerText : ""; });
    ok(/How to Take Smart Notes/.test(hov) && /New literature note/.test(hov), "hovering a citation shows the full reference: " + hov.replace(/\n/g, " "));
    await p.mouse.move(5, 5); await settle(p);
    await edit(pid); await p.keyboard.type(" more"); await ev(() => document.activeElement.blur()); await settle(p);
    ok(/\[@ahrens2017\] and \[@luhmann1981\] more/.test(await ev(id => AFP.get(id).body, pid)), "editing around chips keeps the citation Markdown");
  });

  /* W11S-08: generated bibliography for a note; Chicago author-date and APA; insert, copy, export; zip export. */
  await T("W11S-08", async ({ p, ev, ok, go }) => {
    await ev(b => W11S.importText(b), BIB);
    const pid = await ev(() => ZK.createNote({ title: "Claims", type: "permanent", body: "Notes compound [@ahrens2017, p. 12]. See also [see @luhmann1981; @nokey]." }).id); await go("page-" + pid);
    const r1 = await ev(() => ({ chips: [...document.querySelectorAll("#viewBody .w11s-cite")].map(c => c.innerText), refs: document.querySelector(".w11s-refs").innerText }));
    ok(r1.chips[0] === "(Ahrens 2017, 12)" && r1.chips[1] === "(see Luhmann 1981; nokey?)", "Chicago author-date in-text citations with locators and prefixes: " + JSON.stringify(r1.chips));
    ok(/Ahrens, Sönke\. 2017\. How to Take Smart Notes\. North Charleston: CreateSpace\./.test(r1.refs) && /Luhmann, Niklas\. 1981\. “Kommunikation mit Zettelkästen\.” Öffentliche Meinung 12 \(3\): 222–228\. https:\/\/doi\.org\/10\.1000\/zk\./.test(r1.refs) && /Not in your bibliography: nokey/.test(r1.refs), "the note lists its references (Chicago) and names unknown keys");
    await p.selectOption('.w11s-refs select[data-act-change="w11s-style"]', "apa"); await settle(p);
    const r2 = await ev(() => ({ chips: [...document.querySelectorAll("#viewBody .w11s-cite")].map(c => c.innerText), refs: document.querySelector(".w11s-refs").innerText, st: S.settings.w11sStyle }));
    ok(r2.st === "apa" && r2.chips[0] === "(Ahrens, 2017, p. 12)" && /Ahrens, S\. \(2017\)\. How to Take Smart Notes\. CreateSpace\./.test(r2.refs) && /Luhmann, N\. \(1981\)\. Kommunikation mit Zettelkästen\. Öffentliche Meinung, 12\(3\), 222–228\. https:\/\/doi\.org\/10\.1000\/zk/.test(r2.refs), "APA-like style for citations and references: " + JSON.stringify(r2));
    await p.click('[data-act="w11s-refs-insert"]'); await settle(p);
    const body = await ev(id => AFP.get(id).body, pid);
    ok(/\n\n## References\n\n- Ahrens, S\. \(2017\)\. \*How to Take Smart Notes\*\. CreateSpace\.\n- Luhmann/.test(body), "Insert into note adds a References section: " + JSON.stringify(body.slice(-160)));
    await p.click('[data-act="w11s-refs-insert"]'); await settle(p);
    ok((await ev(id => AFP.get(id).body, pid)).match(/## References/g).length === 1, "inserting again refreshes the section instead of adding a second one");
    await p.click('[data-act="w11s-refs-export"]'); await settle(p);
    const ex = await ev(() => W11S.files[W11S.files.length - 1]);
    ok(ex.filename === "Claims.md" && /Notes compound \(Ahrens, 2017, p\. 12\)\. See also \(see Luhmann, 1981; nokey\?\)\./.test(ex.text) && ex.text.match(/## References/g).length === 1, "Export with citations renders citations as text and ends with the bibliography");
    const md = await ev(() => { const q = ZK.createNote({ title: "Z", type: "permanent", body: "Claim [@luhmann1981]." }); return ZK.noteMd(q); });
    ok(/Claim \[@luhmann1981\]\./.test(md) && /## References\n\n- Luhmann, N\. \(1981\)/.test(md), "the slip-box zip export keeps [@key] and appends References");
  });

  /* W11S-09: a literature note from a bibliography entry, with its source fields filled. */
  await T("W11S-09", async ({ p, ev, ok, go }) => {
    await ev(b => W11S.importText(b), BIB); await go("w11s-bib");
    await p.click('.w11s-bibitem:has-text("Ahrens") [data-act="w11s-lit"]'); await settle(p);
    const n1 = await ev(() => { const p = AFP.get(String(S.route).slice(5)); return p && { type: p.zk.type, src: p.zk.src, title: p.title, body: p.body }; });
    ok(n1 && n1.type === "literature" && n1.title === "How to Take Smart Notes" && n1.src.author === "Sönke Ahrens" && n1.src.year === "2017" && n1.src.key === "ahrens2017" && /^\[@ahrens2017\]/.test(n1.body), "New literature note makes a literature note with author, title, year and key: " + JSON.stringify(n1));
    ok(await ev(() => [...document.querySelectorAll('#viewBody [data-zk-src]')].map(i => i.value).filter(Boolean).length >= 3), "the source fields show on the note");
    await go("w11s-bib");
    ok(await ev(() => document.querySelector('.w11s-bibitem [data-act="w11s-lit"]').innerText) === "Literature note", "the entry now links to its note");
    const again = await ev(() => { const a = W11S.litNote("ahrens2017"); return ZK.index().ns.filter(p => p.zk.src && p.zk.src.key === "ahrens2017").length + ":" + !!a; });
    ok(again === "1:true", "asking again opens the same note instead of a duplicate");
    const plain = await ev(() => { ZK.setCfg({ on: false }); const q = W11S.litNote("luhmann1981"); return q && { body: q.body, key: q.w11sKey }; });
    ok(plain && /\[@luhmann1981\]/.test(plain.body) && /- Author: Niklas Luhmann/.test(plain.body) && plain.key === "luhmann1981", "without Zettelkasten mode it makes a page with the source fields");
  });

  /* W11S-10: backlink and unlinked-mention context: no raw list markers, "#" kept on tags (audit bug 9). */
  await T("W11S-10", async ({ ev, ok, go }) => {
    const r = await ev(() => { const a = ZK.createNote({ title: "Hub target", type: "permanent" }); ZK.createNote({ title: "Ref one", type: "permanent", body: "Intro\n- The key claim relates to [[" + a.zk.id + "]] #idea strongly." }); ZK.createNote({ title: "Ref two", type: "permanent", body: "> 1. [ ] Also [[Hub target]] and #reading/books" }); ZK.createNote({ title: "Mention", type: "permanent", body: "Line one\n* We use Hub target with #method daily." }); return a.id; });
    await go("page-" + r);
    const ctx = await ev(() => [...document.querySelectorAll(".zk-panel .zk-ctx")].map(e => e.innerText));
    ok(ctx.includes("The key claim relates to Hub target #idea strongly.") && ctx.includes("Also Hub target and #reading/books"), "backlink context drops list / quote / task markers and keeps #tags: " + JSON.stringify(ctx));
    ok(ctx.includes("We use Hub target with #method daily."), "unlinked-mention context too");
  });

  /* W11S-11: graph labels at 400 px: no overlaps, inside the canvas, long titles end in "…", full title on hover (audit bug 10). */
  await T("W11S-11", async ({ p, ev, ok, go }) => {
    await ev(() => { const hub = ZK.createNote({ title: "A very long structure note title that would run off the edge of a phone", type: "structure" }); for (let i = 0; i < 14; i++) ZK.createNote({ title: "Neighbouring note number " + i + " with a long name", type: "permanent", body: "[[" + hub.zk.id + "]]" }); });
    await go("zk-graph"); await settle(p);
    const L = await ev(() => { const cv = document.getElementById("zk-canvas"); return { w: cv.clientWidth, labels: ZK.perf.labels.map(l => ({ x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y1, t: l.text, f: l.full })) }; });
    const over = L.labels.some((a, i) => L.labels.some((b, j) => i < j && a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0));
    ok(L.labels.length >= 2 && !over, "labels never overlap (" + L.labels.length + " drawn of 15 notes)");
    ok(L.labels.every(l => l.x0 >= 0 && l.x1 <= L.w), "every label stays inside the " + L.w + " px canvas");
    ok(L.labels.some(l => l.t.endsWith("…") && l.t.length < l.f.length), "long titles are cut with an ellipsis: " + L.labels.map(l => l.t).join(" | "));
    const hub = await ev(() => ZK.index().ns.find(x => x.zk.type === "structure").id);
    const pos = await ev(id => ZK.nodePos(id), hub); await p.mouse.move(pos.x, pos.y); await settle(p);
    const h = await ev(() => ({ title: document.getElementById("zk-canvas").title, lab: (ZK.perf.labels.find(l => l.id === ZK.graph().hover) || {}).text }));
    ok(/run off the edge of a phone$/.test(h.title) && h.lab && h.lab.length > 28, "hovering shows the full title (tooltip) and a longer label: " + JSON.stringify(h));
    await shot(p, "w11s-graph-400");
  }, { width: 400 });

  /* W11S-12: 400 px layout, light and dark: search page, saved search, bibliography, a note with references. */
  for (const dark of [false, true]) await T("W11S-12" + (dark ? "d" : "l"), async ({ p, ev, ok, go, search }) => {
    await seedNotes(ev); await ev(b => W11S.importText(b), BIB);
    const pid = await ev(() => ZK.createNote({ title: "Wide", type: "permanent", body: "A claim [@ahrens2017, pp. 12-15] and [@luhmann1981]." }).id);
    const noH = () => ev(() => ({ a: document.documentElement.scrollWidth <= document.documentElement.clientWidth, b: document.getElementById("scroll").scrollWidth <= document.getElementById("scroll").clientWidth + 1 }));
    const check = async what => { const r = await noH(); ok(r.a && r.b, what + " has no horizontal scroll at 400 px (" + (dark ? "dark" : "light") + ")"); };
    await ev(() => { const i = document.getElementById("search"); i.value = "memory -roses /chunk(s|ing)/ OR gardening"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await settle(p); await check("the search page");
    await ev(() => W11S.searches.add({ name: "A saved search with a long name", q: "memory", pinned: true })); await ev(() => { S.search = ""; document.getElementById("search").value = ""; go("w11s-s-" + S.settings.w11sSaved[0].id); }); await settle(p); await check("a saved search");
    await go("w11s-bib"); await check("the bibliography");
    await go("page-" + pid); await settle(p); await check("a note with references"); await shot(p, "w11s-note-400-" + (dark ? "dark" : "light"));
    await ev(() => ACT["w11s-syntax"]()); await settle(p); ok(await ev(() => { const m = document.querySelector("#modalWrap .modal"); return m.scrollWidth <= m.clientWidth + 1; }), "the syntax help fits (its table scrolls inside)");
  }, { width: 400, dark });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
