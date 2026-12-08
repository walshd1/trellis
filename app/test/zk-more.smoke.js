/* Slip-box extras (the ZKX part of js/notes/zettel-tools.js, js/notes/zettel-more-ui.js, js/notes/zettel-folder.js + surgical edits in
   js/notes/zettel.js), ids ZKX-xx, cited in docs/benchmarks/FULL-ZETTELKASTEN.md (rows 3, 45, 81, 82, 95, 101, 102, 111, 124,
   126, 128, 129, 133). Run: NODE_PATH=/opt/node22/lib/node_modules node test/zk-more.smoke.js   (ONLY=ZKX-03 runs one) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); if (process.env.DEBUG) p.on("framenavigated", f => console.log("NAV", f.url()));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-18T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    const go = async r => { await ev(r => go(r), r); await wait(350); await p.waitForFunction(() => !!ZKX.M, null, { timeout: 5000 }).catch(() => {}); await wait(250); };
    await ev(() => { ZK.setCfg({ on: true }); ZK.test.noDownload = true; ZKX.test.noDownload = true; ZKX.test.noFullscreen = true; W12N.test.noDownload = true; });
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (process.env.DEBUG ? e.stack : e.message)); }
  finally { await ctx.close(); }
};
const flushB = (ev, id) => ev(id => { W9P.flush(); return AFP.get(id).body; }, id);
const noHScroll = ev => ev(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1 && document.getElementById("scroll").scrollWidth <= document.getElementById("scroll").clientWidth + 1);

(async () => {
  browser = await chromium.launch();

  /* ZKX-01 (row 3): a custom ID pattern (Zettlr %Y%M%D%h%m%s, with seconds) and the regex that finds IDs in imported files. */
  await T("ZKX-01", async ({ p, ev, ok, wait, go }) => {
    await go("settings"); await ev(() => { const s = document.querySelector('[data-act-change="zk-set-ids"]'); s.value = "custom"; s.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(500);
    ok(await ev(() => ZK.cfg().idStyle === "custom" && !!document.querySelector('[data-act-change="zkx-idpat"]')), "Settings → Note IDs offers “Custom pattern” with a pattern field");
    ok(/Next ID: 2026111810\d{4}\b/.test(await ev(() => document.querySelector('[data-act-change="zkx-idpat"]').closest(".zkx-set").innerText)), "the default pattern has seconds and the next ID is shown");
    const ids = await ev(() => [ZK.createNote({ title: "a" }).zk.id, ZK.createNote({ title: "b" }).zk.id]);
    ok(/^2026111810\d{4}$/.test(ids[0]) && +ids[1] === +ids[0] + 1, "IDs to the second, the next free second when taken: " + ids);
    await p.fill('[data-act-change="zkx-idpat"]', "zk-%y%M%D"); await p.press('[data-act-change="zkx-idpat"]', "Tab"); await wait(300);
    const ids2 = await ev(() => [ZK.createNote({ title: "c" }).zk.id, ZK.createNote({ title: "d" }).zk.id]);
    ok(ids2[0] === "zk-261118" && ids2[1] === "zk-261118-2" && await ev(() => ZK.cfg().idPattern) === "zk-%y%M%D", "any pattern with literal text; a suffix when it has no time to step: " + ids2);
    await p.fill('[data-act-change="zkx-idpat"]', "bad id %Y"); await p.press('[data-act-change="zkx-idpat"]', "Tab"); await wait(300);
    ok(await ev(() => ZK.cfg().idPattern === "zk-%y%M%D" && /Not a valid ID/.test(document.getElementById("zkx-iderr").textContent)), "a pattern that makes an invalid ID is refused with a message");
    await p.fill('[data-act-change="zkx-idrx"]', "(a+)+"); await p.press('[data-act-change="zkx-idrx"]', "Tab"); await wait(300);
    ok(await ev(() => !ZK.cfg().idRegex && /too long/.test(document.getElementById("zkx-iderr").textContent)), "a regular expression that could hang is refused");
    await p.fill('[data-act-change="zkx-idrx"]', "UID-(\\d{6})"); await p.press('[data-act-change="zkx-idrx"]', "Tab"); await wait(300);
    const imp = await ev(() => ZK.importFiles([{ name: "Idea UID-123456.md", text: "Body text" }, { name: "Other.md", text: "Refers to [[UID-123456]]\n\nUID-654321 in the text" }]).map(p => p.zk.id));
    ok(imp[0] === "123456" && imp[1] === "654321", "the ID regex finds IDs in file names and text on import: " + imp);
  });

  /* ZKX-02 (row 128): typed note properties — front matter keys come in, show and edit on the note, export back. */
  await T("ZKX-02", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => ZK.importFiles([{ name: "202601011200 Typed.md", text: "---\nid: 202601011200\nstatus: draft\nrating: 4\ndue: 2026-12-01\ndone: true\nauthors: [Ann, Bo]\nsite: https://example.org/x\n---\n# Typed\n\nBody." }])[0].id);
    const pr = await ev(id => AFP.get(id).zk.props, pid);
    ok(pr && pr.status === "draft" && pr.rating === "4" && Array.isArray(pr.authors) && pr.authors.join() === "Ann,Bo", "other front-matter keys are kept as properties: " + JSON.stringify(pr));
    await go("page-" + pid);
    const types = await ev(() => ["rating", "due", "done", "authors", "site"].map(k => ZKX.typeOfProp(k)));
    ok(types.join() === "number,date,checkbox,list,url", "types are inferred from the values: " + types);
    const rows = await ev(() => [...document.querySelectorAll(".zkx-props .zkx-prow")].map(r => r.querySelector(".zkx-pk").textContent + "=" + (r.querySelector("input,select").type)));
    ok(rows.includes("rating=number") && rows.includes("due=date") && rows.includes("done=checkbox"), "the note shows its properties with typed fields: " + rows);
    await p.fill('.zkx-props input[data-k="rating"]', "5"); await p.press('.zkx-props input[data-k="rating"]', "Tab"); await wait(300);
    ok(await ev(id => AFP.get(id).zk.props.rating === 5, pid), "editing a number property stores a number");
    await p.click('.zkx-props [data-act="zkx-padd"]'); await wait(200); await p.fill('#modalWrap input[name="k"]', "stage"); await p.selectOption('#modalWrap select[name="t"]', "select"); await p.fill('#modalWrap input[name="o"]', "seed, sprout, tree"); await p.click('#modalWrap button.primary'); await wait(400);
    ok(await ev(id => ZK.cfg().props.some(d => d.k === "stage" && d.t === "select" && d.o.join() === "seed,sprout,tree") && "stage" in AFP.get(id).zk.props, pid), "Add property defines a typed property for the box and adds it to the note");
    await p.selectOption('.zkx-props select[data-k="stage"]', "sprout"); await wait(300);
    ok(await ev(id => AFP.get(id).zk.props.stage === "sprout", pid), "a choice property is picked from its list");
    await p.click('.zkx-props [data-act="zkx-pdel"][data-k="status"]'); await wait(300);
    ok(await ev(id => !("status" in AFP.get(id).zk.props), pid), "a property can be removed from the note");
    const md = await ev(id => ZK.noteMd(AFP.get(id)), pid);
    ok(/\nrating: 5\n/.test(md) && /\nauthors: \["Ann", "Bo"\]\n/.test(md) && /\nstage: "sprout"\n/.test(md), "properties are written back as front matter on export");
    const again = await ev(md => ZK.importFiles([{ name: "x.md", text: md.replace(/202601011200/g, "202601011201") }])[0].zk.props, md);
    ok(again.rating === "5" && again.stage === "sprout", "and come back on import");
  });

  /* ZKX-03 (row 133): Bases-style table and card views, filtered and sorted by properties; property cells edit in place. */
  await T("ZKX-03", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { const mk = (t, r, tag) => { const n = ZK.createNote({ title: t, type: "permanent", body: "words here #" + tag }); ZKX.load().then(() => ZKX.setProp(n.id, "rating", r)); return n; }; mk("Charlie", 2, "x"); mk("Alpha", 5, "y"); mk("Bravo", 4, "x"); });
    await go("zk-table"); await ev(() => ZKX.define("rating", "number")); await go("zk-table");
    ok(await ev(() => document.querySelectorAll(".zkx-tab tbody tr").length === 3 && [...document.querySelectorAll('.zk-tab[aria-current="page"]')].map(b => b.textContent).join() === "Table"), "the Table tab lists every note");
    await ev(() => { const c = document.querySelector('[data-act-change="zkx-basec"][data-op="col"][data-k="rating"]'); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(300);
    ok(await ev(() => [...document.querySelectorAll(".zkx-tab thead th")].some(th => th.textContent.trim() === "rating")), "a property becomes a column");
    await p.click('.zkx-th[data-k="rating"]'); await wait(300);
    const order = () => ev(() => [...document.querySelectorAll(".zkx-tab tbody .zkx-tl")].map(b => b.textContent));
    ok((await order()).join() === "Charlie,Bravo,Alpha", "sorting by a property column: " + await order());
    ok(await ev(() => document.querySelector('.zkx-th[data-k="rating"]').closest("th").getAttribute("aria-sort") === "ascending"), "the sorted column says so (aria-sort)");
    await p.click('details[data-dd="f"] > summary'); await p.click('[data-act="zkx-base"][data-op="fadd"]'); await wait(300);
    await p.selectOption('[data-op="fk"]', "rating"); await wait(250); await p.selectOption('[data-op="fop"]', "gt"); await wait(250); await p.fill('[data-op="fv"]', "3"); await p.press('[data-op="fv"]', "Tab"); await wait(300);
    ok((await order()).join() === "Bravo,Alpha", "a filter on a property: rating more than 3: " + await order());
    await p.fill('.zkx-tab tbody tr:first-child input[data-k="rating"]', "1"); await p.press('.zkx-tab tbody tr:first-child input[data-k="rating"]', "Tab"); await wait(350);
    ok((await order()).join() === "Alpha", "editing a cell writes the note and the filter applies at once: " + await order());
    await p.click('[data-act="zkx-base"][data-op="view"][data-v="cards"]'); await wait(300);
    ok(await ev(() => document.querySelectorAll(".zkx-cards .zkx-card").length === 1 && /rating/.test(document.querySelector(".zkx-card").innerText)), "the card view shows the same notes with their properties");
    ok(await ev(() => ZK.cfg().base.view === "cards" && ZK.cfg().base.f.length === 1), "the view, columns, sort and filters are kept in the synced slip-box settings");
  });

  /* ZKX-04 (row 45): the keyword register — every keyword A–Z with counts, entry notes (pinned) and the notes under it. */
  await T("ZKX-04", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const a = ZK.createNote({ title: "Memory hub", type: "structure", body: "#memory" }); const b = ZK.createNote({ title: "Spacing effect", type: "permanent", body: "#memory/spacing" }); const c = ZK.createNote({ title: "Attention", type: "permanent", body: "#attention" }); return { a: a.zk.id, b: b.zk.id, c: c.zk.id }; });
    await go("zk-reg");
    const keys = await ev(() => [...document.querySelectorAll(".zkx-rk h3")].map(h => h.innerText.replace(/\s+/g, " ")));
    ok(keys.join("|") === "#attention 1|#memory 2|#memory/spacing 1", "every keyword in order with its count: " + keys.join("|"));
    ok(await ev(() => /Memory hub/.test(document.querySelectorAll(".zkx-rk")[1].querySelector(".zkx-entry").innerText)), "a structure note under the keyword is its entry note by default");
    await p.click(`.zkx-rk:nth-of-type(1) ~ .zkx-rk details summary`).catch(() => {});
    await ev(id => { const b = [...document.querySelectorAll('[data-act="zkx-reg"]')].find(x => x.dataset.k === "memory" && x.dataset.v === id); b.click(); }, ids.b); await wait(300);
    ok(await ev(id => JSON.stringify(ZK.cfg().reg) === JSON.stringify({ memory: [id] }), ids.b), "the star pins a note as the keyword's entry note (synced settings)");
    ok(await ev(() => /Spacing effect/.test(document.querySelectorAll(".zkx-rk")[1].querySelector(".zkx-entry").innerText) && !/Memory hub/.test(document.querySelectorAll(".zkx-rk")[1].querySelector(".zkx-entry").innerText)), "pinned entry notes replace the default ones");
    await p.fill("[data-zkx-rq]", "att"); await wait(400);
    ok(await ev(() => document.querySelectorAll(".zkx-rk").length === 1), "the keyword filter narrows the register");
  });

  /* ZKX-05 (row 82): writing statistics — words / characters per note, words written today and per day, goal and streak. */
  await T("ZKX-05", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => ZK.createNote({ title: "Writing", type: "permanent", body: "one two" }).id);
    await go("page-" + pid);
    await ev(() => { const m = {}; m["2026-11-16"] = 300; m["2026-11-17"] = 250; TrellisStorage.meta.set("zkxWords", m); });
    const ed = `#viewBody .afp-doc[data-afp-page="${pid}"] .afp-seg [contenteditable=true]`; await p.click(ed); await p.keyboard.press("Control+End"); await p.keyboard.type(" three four five six seven", { delay: 15 }); await wait(500);
    await ev(() => { if (document.activeElement) document.activeElement.blur(); W9P.flush(); }); await wait(300);
    const today = await ev(() => ZKX.writing().today);
    ok(today === 5, "words typed into a note are counted for today: " + today);
    await go("zk-stats");
    ok(await ev(() => /Written today/i.test(document.querySelector("#viewBody").innerText) && document.querySelector("[data-zkx-today]").textContent === "5"), "Statistics shows today's words");
    await p.fill('[data-act-change="zkx-goal"]', "200"); await p.press('[data-act-change="zkx-goal"]', "Tab"); await wait(300);
    ok(await ev(() => ZK.cfg().dailyGoal === 200 && /2 days in a row/.test(document.querySelector("[data-zkx-streak]").textContent)), "a daily goal; the streak counts the days that met it (today not yet): " + await ev(() => document.querySelector("[data-zkx-streak]").textContent));
    ok(await ev(() => document.querySelectorAll(".zkx-bars li").length === 30 && document.querySelectorAll(".zkx-bars span.met").length === 2), "a bar per day for the last 30 days, days that met the goal marked");
    const per = await ev(() => [...document.querySelectorAll(".zkx-stab tbody tr")].map(r => r.innerText.replace(/\s+/g, " ").trim()));
    ok(per.length === 1 && /Writing 7 \d+$/.test(per[0]), "words and characters per note: " + per);
    ok(await ev(() => /Words per note/.test(document.querySelector(".zk-counts").innerText)), "totals for the box");
  });

  /* ZKX-06 (row 101): per-note version history from the note head: versions as you edit, view the changes, restore one. */
  await T("ZKX-06", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => ZK.createNote({ title: "Versioned", type: "permanent", body: "First draft." }).id);
    await go("page-" + pid);
    await ev(async id => { await DXH.record(id, null, { force: true }); await DXH.close(id); AFP.update(id, { body: "Second draft, rewritten." }); W9P.flush(); await new Promise(r => setTimeout(r, 300)); await DXH.close(id); }, pid);
    ok(await ev(() => !!document.querySelector('.zkx-tools [data-act="zkx-hist"]')), "the note head has a Version history button");
    await p.click('.zkx-tools [data-act="zkx-hist"]'); await wait(800);
    const n = await ev(() => document.querySelectorAll("#modalWrap .dxh-v").length);
    ok(n >= 2, "the note's versions are listed: " + n);
    await p.click("#modalWrap .dxh-v:last-of-type"); await wait(400);
    await p.click('#modalWrap [data-act="dxh-restore"]'); await wait(200); await p.click('#modalWrap [data-act="dxh-restore"]'); await wait(900);
    ok(await flushB(ev, pid) === "First draft.", "restoring an older version brings its text back");
    ok(await ev(async id => (await DXH.list(id)).some(v => v.body === "Second draft, rewritten."), pid), "the replaced text stays in the history");
  });

  /* ZKX-07 (row 111): compile a structure note's links (in order) or selected notes into one manuscript; export it. */
  await T("ZKX-07", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const a = ZK.createNote({ title: "Intro", type: "permanent", body: "Opening words.\n\n# Detail\n\nMore." }); const b = ZK.createNote({ title: "Body", type: "permanent", body: `Main text, see [[${a.zk.id} Intro]].` }); const c = ZK.createNote({ title: "End", type: "permanent", body: "Closing." }); const s = ZK.createNote({ title: "Essay", type: "structure", body: `- [[${a.zk.id}]]\n- [[${b.zk.id}]]\n- [[${c.zk.id}]]` }); W9P.flush(); return { a: a.id, b: b.id, c: c.id, s: s.id }; });
    await go("page-" + ids.s); await p.click('.zkx-tools [data-act="zkx-compile"]'); await wait(300);
    const list = () => ev(() => [...document.querySelectorAll("#modalWrap .zkx-cn")].map(x => x.textContent));
    ok((await list()).join() === "Intro,Body,End", "a structure note's links, in order: " + await list());
    await p.click('#modalWrap [data-op="down"][data-i="0"]'); await wait(150);
    ok((await list()).join() === "Body,Intro,End", "notes can be reordered: " + await list());
    await p.click('#modalWrap [data-op="md"]'); await wait(200);
    const md = await ev(() => ZKX.files[ZKX.files.length - 1]);
    ok(md.name === "Essay.md" && /^# Essay\n\n## Body\n\nMain text, see Intro\.\n\n## Intro\n\nOpening words\.\n\n## Detail/.test(md.data), "the Markdown manuscript: titles as headings, links as text, headings shifted: " + JSON.stringify(md.data.slice(0, 120)));
    await p.click('#modalWrap [data-op="docx"]'); await wait(200);
    ok(await ev(() => { const f = ZKX.files[ZKX.files.length - 1]; return f.name === "Essay.docx" && f.data[0] === 0x50 && f.data[1] === 0x4b; }), "a Word manuscript (.docx)");
    await p.click('#modalWrap [data-op="html"]'); await wait(200);
    ok(await ev(() => { const f = ZKX.files[ZKX.files.length - 1]; return f.name === "Essay.html" && /<h2[^>]*>Body<\/h2>/.test(f.data) && !/\[\[/.test(f.data); }), "an HTML manuscript");
    await p.click('#modalWrap [data-op="page"]'); await wait(500);
    ok(await ev(() => { const pg = AFP.get(S.route.slice(5)); return pg && pg.title === "Essay" && !pg.zk && /## Body/.test(pg.body); }), "Create manuscript page opens a new document page");
    await go("zk-table"); await ev(ids => { S.ui.zkxSel = [ids.c, ids.a]; renderBody(); }, ids); await wait(300);
    await p.click('.zkx-selacts [data-act="zkx-compile"]'); await wait(300);
    ok((await list()).length === 2, "selected notes in the table compile too: " + await list());
  });

  /* ZKX-08 (row 129): export a note as Markdown, Word, HTML or PDF from its head. */
  await T("ZKX-08", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const a = ZK.createNote({ title: "Target", type: "permanent", body: "x" }); const b = ZK.createNote({ title: "Exported", type: "permanent", body: `**Bold** and [[${a.zk.id} Target]].` }); W9P.flush(); return { a: a.id, b: b.id, zid: b.zk.id }; });
    await go("page-" + ids.b); await p.click('.zkx-tools [data-act="zkx-exp"]'); await wait(300);
    ok(await ev(() => document.querySelectorAll('#modalWrap [data-act="zkx-exp"][data-f]').length === 4), "Markdown, Word, HTML and PDF are offered");
    await p.click('#modalWrap [data-f="docx"]'); await wait(300);
    const d = await ev(() => { const f = ZKX.files[ZKX.files.length - 1]; return { name: f.name, pk: f.data[0] === 0x50 && f.data[1] === 0x4b, n: f.data.length }; });
    ok(d.pk && /Exported\.docx$/.test(d.name), "Word: " + JSON.stringify(d));
    await p.click('.zkx-tools [data-act="zkx-exp"]'); await wait(200); await p.click('#modalWrap [data-f="html"]'); await wait(300);
    const h = await ev(() => ZKX.files[ZKX.files.length - 1].data);
    ok(/<strong>Bold<\/strong>/.test(h) && /Target/.test(h) && !/\[\[/.test(h) && /<title>Exported<\/title>/.test(h), "HTML: a standalone page, links shown as text");
    await p.click('.zkx-tools [data-act="zkx-exp"]'); await wait(200); await p.click('#modalWrap [data-f="md"]'); await wait(300);
    ok(await ev(z => ZKX.files[ZKX.files.length - 1].data.startsWith(`---\nid: "${z}"`), ids.zid), "Markdown with front matter");
    await p.click('.zkx-tools [data-act="zkx-exp"]'); await wait(200); await p.click('#modalWrap [data-f="pdf"]'); await wait(400);
    ok(await ev(() => { const f = W12N.files[W12N.files.length - 1]; return f && /\.pdf$/.test(f.filename); }), "PDF");
  });

  /* ZKX-09 (row 81): one-click "extract this heading into a new note", leaving a link. */
  await T("ZKX-09", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => ZK.createNote({ title: "Long note", type: "permanent", body: "Intro.\n\n## First idea\n\nAbout the first.\n\n### Sub point\n\nDetail.\n\n## Second idea\n\nAbout the second." }).id);
    await go("page-" + pid); await wait(300);
    const h = await p.$(`#viewBody .afp-doc[data-afp-page="${pid}"] .afp-seg h2`); await h.hover(); await wait(200);
    ok(await ev(() => { const b = document.querySelector(".zkx-xhb"); return b && !b.hidden && b.getAttribute("aria-label") === "Extract heading into a new note"; }), "hovering a heading shows a button beside it");
    await p.click(".zkx-xhb"); await wait(600);
    const r = await ev(id => { W9P.flush(); const src = AFP.get(id); const n = Object.values(S.pages).find(x => x.title === "First idea"); return { src: src.body, n: n && n.body, zid: n && n.zk.id, up: n && n.zk.up, rel: n && n.zk.rel }; }, pid);
    ok(r.n === "About the first.\n\n## Sub point\n\nDetail.", "the section (with its sub-headings, shifted up) becomes a new note: " + JSON.stringify(r.n));
    ok(r.src === `Intro.\n\n[[${r.zid} First idea]]\n\n## Second idea\n\nAbout the second.`, "a link to it stays in its place: " + JSON.stringify(r.src));
    ok(r.up && r.rel === "branch", "the new note branches from the original (Folgezettel)");
    ok(await ev(() => /Moved “First idea” into a new note/.test(document.getElementById("toasts").innerText)), "a toast with Undo");
    await ev(() => { const b = [...document.querySelectorAll("#toasts button")].find(x => /undo/i.test(x.textContent)); if (b) b.click(); }); await wait(500);
    ok(/## First idea/.test(await flushB(ev, pid)), "Undo puts the section back");
    // keyboard: caret in a heading + the command
    await go("page-" + pid); await ev(id => { const h2 = [...document.querySelectorAll(`#viewBody .afp-doc[data-afp-page="${id}"] .afp-seg h2`)].pop(); const r = document.createRange(); r.selectNodeContents(h2); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); ACT["zkx-xh"](null, null, { v: id }); }, pid); await wait(500);
    ok(await ev(() => Object.values(S.pages).some(x => x.title === "Second idea" && x.zk && !x.deletedAt)), "with the caret in a heading, the command (palette or note head) extracts that heading");
  });

  /* ZKX-10 (row 102): a live folder of .md files (File System Access API; a stand-in folder here): notes written to files,
     file edits read back, new files become notes, removed files trash their notes; a clear message where unsupported. */
  await T("ZKX-10", async ({ p, ev, ok, wait, go }) => {
    await go("settings");
    ok(await ev(() => /can't open a folder/.test(document.querySelector("[data-zkx-fstat]").textContent) || !!window.showDirectoryPicker), "without the API, Settings explains the folder can't be used here");
    await ev(() => {
      const files = new Map(); let clock = 1000;
      const fileH = name => ({ kind: "file", name, getFile: async () => { const f = files.get(name); return { lastModified: f.mod, text: async () => f.text }; }, createWritable: async () => { let buf = ""; return { write: async t => { buf += t; }, close: async () => { files.set(name, { text: buf, mod: ++clock }); } }; } });
      const dir = { kind: "directory", name: "Vault", queryPermission: async () => "granted", requestPermission: async () => "granted",
        entries: async function* () { for (const k of [...files.keys()]) yield [k, fileH(k)]; }, getFileHandle: async (n, o) => { if (!files.has(n)) { if (!o || !o.create) throw new Error("NotFound"); files.set(n, { text: "", mod: ++clock }); } return fileH(n); }, removeEntry: async n => { files.delete(n); } };
      window.__fs = { files, edit: (n, t) => files.set(n, { text: t, mod: ++clock }) };
      files.set("202601010900 From disk.md", { text: "---\nid: \"202601010900\"\n---\n# From disk\n\nWritten elsewhere.", mod: ++clock });
      ZKX.test.fsHandle = dir; ZK.createNote({ title: "In app", type: "permanent", body: "App text." }); W9P.flush();
    });
    await go("settings"); await p.click('[data-act="zkx-fold"][data-op="pick"]'); await wait(800);
    ok(await ev(() => ZKX.folder.status() === "on" && /kept in “Vault”/.test(document.querySelector("[data-zkx-fstat]").textContent)), "choosing a folder starts it; Settings says where notes are kept");
    const names = await ev(() => [...__fs.files.keys()].sort());
    ok(names.some(n => /^2026111810\d\d In app\.md$/.test(n)) && names.includes("202601010900 From disk.md"), "every note is a file “ID Title.md”: " + names);
    ok(await ev(() => { const n = ZK.index().byZk.get("202601010900"); return n && n.title === "From disk" && n.body === "Written elsewhere."; }), "a file that was there becomes a note");
    await ev(() => { ZKX.folder.F.test.delay = 50; const n = Object.values(S.pages).find(x => x.title === "In app"); AFP.update(n.id, { body: "App text, edited." }); W9P.flush(); }); await wait(500);
    ok(await ev(() => { const k = [...__fs.files.keys()].find(n => /In app/.test(n)); return /App text, edited\.\n$/.test(__fs.files.get(k).text) && /^---\nid: /.test(__fs.files.get(k).text); }), "an edit in the app is written to the file");
    await ev(() => __fs.edit("202601010900 From disk.md", "---\nid: \"202601010900\"\ntags: [disk]\n---\n# From disk\n\nChanged in another editor.")); await ev(() => ZKX.folder.scan(false)); await wait(300);
    ok(await ev(() => { const n = ZK.index().byZk.get("202601010900"); return n.body === "Changed in another editor." && (ZK.index().tags.get(n.id) || []).includes("disk"); }), "a change to a file shows up in its note (text and tags)");
    await ev(() => __fs.edit("Fresh idea.md", "# Fresh idea\n\nNew file.")); await ev(() => ZKX.folder.scan(false)); await wait(300);
    ok(await ev(() => Object.values(S.pages).some(x => x.title === "Fresh idea" && x.zk && x.zk.id)), "a new file becomes a note");
    await ev(() => __fs.files.delete("202601010900 From disk.md")); await ev(() => ZKX.folder.scan(false)); await wait(300);
    ok(await ev(() => { const n = Object.values(S.pages).find(x => x.zk && x.zk.id === "202601010900"); return n && !!n.deletedAt; }), "removing a file moves its note to the trash (with Undo)");
    await go("settings"); await p.click('[data-act="zkx-fold"][data-op="off"]'); await wait(300);
    ok(await ev(() => ZKX.folder.status() === "" && !TrellisStorage.meta.get("zkxFolder", null)), "the folder can be let go");
  });

  /* ZKX-15 (security review): the live folder belongs to the workspace it was chosen in. Opening a shared space neither
     imports the folder's files into it nor writes the space's notes to the folder (scan, the change writer and the start-up
     scan); a shared space binds a folder only after the warned opt-in, an end-to-end space never. */
  await T("ZKX-15", async ({ p, ev, ok, wait, go }) => {
    await ev(() => {
      const files = new Map(); let clock = 1000;
      const fileH = name => ({ kind: "file", name, getFile: async () => { const f = files.get(name); return { lastModified: f.mod, text: async () => f.text }; }, createWritable: async () => { let buf = ""; return { write: async t => { buf += t; }, close: async () => { files.set(name, { text: buf, mod: ++clock }); } }; } });
      const dir = { kind: "directory", name: "Vault", queryPermission: async () => "granted", requestPermission: async () => "granted",
        entries: async function* () { for (const k of [...files.keys()]) yield [k, fileH(k)]; }, getFileHandle: async (n, o) => { if (!files.has(n)) { if (!o || !o.create) throw new Error("NotFound"); files.set(n, { text: "", mod: ++clock }); } return fileH(n); }, removeEntry: async n => { files.delete(n); } };
      window.__fs = { files, edit: (n, t) => files.set(n, { text: t, mod: ++clock }) };
      ZKX.test.fsHandle = dir; ZK.createNote({ title: "Personal secret", type: "permanent", body: "Mine only." }); W9P.flush();
      const sp = "sp" + "A".repeat(22); window.__sp = sp;
      S.settings.workspaces = [{ id: "default", name: "Personal" }, { id: sp, name: "Team", space: { host: "https://sync.example", spaceId: "A".repeat(22) } }]; saveSettings();
      window.__get = TrellisSpaces.get; window.__e2e = false; TrellisSpaces.get = w => (w === sp ? { e2e: window.__e2e } : window.__get(w));
    });
    await ev(() => lzJS("notes/zettel-folder").then(() => ZKF.pick())); await wait(300);
    ok(await ev(() => ZKX.folder.status() === "on" && TrellisStorage.meta.get("zkxFolder").ws === "default" && [...__fs.files.keys()].some(n => /Personal secret/.test(n))), "chosen in the personal workspace: the folder records it");
    await ev(() => { ZKX.folder.F.test.delay = 30; OrgWs.switchTo(__sp); }); await wait(300);
    await ev(() => { ZK.createNote({ title: "Team plan", type: "permanent", body: "Space text." }); W9P.flush(); __fs.edit("Dropped in.md", "# Dropped in\n\nNew file."); }); await wait(200);
    await ev(() => ZKX.folder.scan(false)); await wait(300);
    const inSpace = await ev(() => Object.values(Store.records("pages")).filter(x => x && x.workspaceId === __sp && !x.deletedAt).map(x => x.title));
    ok(!inSpace.includes("Dropped in") && !inSpace.includes("Personal secret"), "with the shared space open, files are not imported into it: " + inSpace);
    ok(await ev(() => ![...__fs.files.keys()].some(n => /Team plan/.test(n))), "the space's notes are not written to the personal folder (change writer)");
    await ev(() => { const n = Object.values(Store.records("pages")).find(x => x.title === "Team plan"); AFP.update(n.id, { body: "Edited in the space." }); W9P.flush(); }); await wait(200);
    ok(await ev(() => ![...__fs.files.values()].some(f => /Edited in the space/.test(f.text))), "editing a space note writes nothing to the folder");
    ok(await ev(() => Object.values(Store.records("pages")).some(x => x.title === "Personal secret" && !x.deletedAt)), "a personal file missing from the space's index does not trash anything");
    // start-up: the folder is booted (zettel-tools.js) while the space is open
    await ev(() => { clearInterval(ZKX.folder.F.timer); ZKX.folder.F.dir = null; __fs.edit("Boot file.md", "# Boot file\n\nAt start-up."); return ZKX.folder.boot(); }); await wait(300);
    ok(await ev(() => !Object.values(Store.records("pages")).some(x => x.title === "Boot file" && !x.deletedAt) && ![...__fs.files.keys()].some(n => /Team plan/.test(n))), "the start-up scan with a space open imports nothing and writes nothing");
    await ev(() => OrgWs.switchTo("default")); await wait(200); await ev(() => ZKX.folder.scan(false)); await wait(300);
    ok(await ev(() => ["Dropped in", "Boot file"].every(t => Object.values(Store.records("pages")).some(x => x.title === t && !x.deletedAt && (x.workspaceId || "default") === "default"))), "back in the personal workspace the files come in there");
    // binding in a shared space
    await ev(() => ZKF.stop()); await ev(() => OrgWs.switchTo(__sp)); await wait(200);
    ok(/shared space/.test(await ev(() => ZKF.pick().then(() => "", e => e.message))), "a shared space refuses the folder without the opt-in");
    await go("settings"); ok(await ev(() => !!document.getElementById("zkxFoldShared")), "Settings shows the warned opt-in in a shared space");
    await ev(() => { window.__e2e = true; }); await go("settings");
    ok(/end-to-end/.test(await ev(() => ZKF.pick({ shared: true }).then(() => "", e => e.message))) && await ev(() => !document.querySelector('[data-act="zkx-fold"][data-op="pick"]')), "an end-to-end space never binds a folder (no button, pick refused)");
    await ev(() => { window.__e2e = false; }); await ev(() => ZKF.pick({ shared: true })); await wait(300);
    ok(await ev(() => TrellisStorage.meta.get("zkxFolder").ws === __sp && ZKX.folder.here()), "with the opt-in the folder belongs to the space");
    await ev(() => ZKF.stop()); await ev(() => { TrellisSpaces.get = __get; OrgWs.switchTo("default"); });
  });

  /* ZKX-11 (row 95): focus mode — full screen without the app chrome, typewriter scrolling, Esc leaves. */
  await T("ZKX-11", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => ZK.createNote({ title: "Focus", type: "permanent", body: Array.from({ length: 80 }, (_, i) => "Paragraph " + i + ".").join("\n\n") }).id);
    await go("page-" + pid); await p.click('.zkx-tools [data-act="zkx-focus"]'); await wait(300);
    ok(await ev(() => document.documentElement.classList.contains("zkx-focus") && getComputedStyle(document.getElementById("side")).display === "none" && getComputedStyle(document.querySelector(".zk-panel")).display === "none"), "focus mode hides the sidebar, toolbar and note panel");
    ok(await ev(() => !!document.querySelector(".zkx-fbar") && /Typewriter scrolling/.test(document.querySelector(".zkx-fbar").innerText)), "a small bar offers typewriter scrolling and the way out");
    await ev(id => { const ps = document.querySelectorAll(`#viewBody .afp-doc[data-afp-page="${id}"] .afp-seg p`); const el = ps[60]; const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); el.closest("[contenteditable]").focus(); getSelection().removeAllRanges(); getSelection().addRange(r); }, pid); await wait(400);
    const pos = await ev(id => { const r = document.querySelectorAll(`#viewBody .afp-doc[data-afp-page="${id}"] .afp-seg p`)[60].getBoundingClientRect(); const b = document.getElementById("scroll").getBoundingClientRect(); return (r.top - b.top) / b.height; }, pid);
    ok(pos > 0.35 && pos < 0.55, "typewriter scrolling keeps the line being written mid-screen: " + pos.toFixed(2));
    await p.keyboard.press("Escape"); await wait(200);
    ok(await ev(() => !document.documentElement.classList.contains("zkx-focus") && !document.querySelector(".zkx-fbar")), "Esc leaves focus mode");
  });

  /* ZKX-12 (row 124): CSS snippets — applied to notes (scoped) or the app, remote loads removed, can be turned off. */
  await T("ZKX-12", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => ZK.createNote({ title: "Styled", type: "permanent", body: "## Heading\n\ntext" }).id);
    await go("settings/appearance"); await wait(300); await p.click('[data-act="zkx-css"][data-op="add"]'); await wait(300);
    await p.fill(".zkx-cssta", "h2 { color: rgb(1, 2, 3) }\nbody { background: rgb(9, 9, 9) }\n.x { background: url(https://evil.example/a.png) }\n.y { background: u\\72l(//evil.example/b) }\n@import url(https://evil.example/c.css);\n.z { background-image: url(data:image/png;base64,AAAA) }");
    await p.press(".zkx-cssta", "Tab"); await wait(300);
    const css = await ev(() => document.getElementById("zkx-css").textContent);
    ok(!/evil/.test(css) && !/@import/.test(css) && /data:image\/png/.test(css), "web addresses and @import are removed, embedded images stay: " + JSON.stringify(css.slice(0, 160)));
    await go("page-" + pid);
    ok(await ev(id => getComputedStyle(document.querySelector(`.afp-doc[data-afp-page="${id}"] .afp-seg h2`)).color === "rgb(1, 2, 3)", pid), "a notes snippet styles notes");
    ok(await ev(() => getComputedStyle(document.body).backgroundColor !== "rgb(9, 9, 9)"), "and stays inside notes (body untouched)");
    await go("settings/appearance"); await p.selectOption('[data-act-change="zkx-css"][data-op="scope"]', "app"); await wait(300);
    ok(await ev(() => getComputedStyle(document.body).backgroundColor === "rgb(9, 9, 9)"), "a whole-app snippet styles the app");
    await p.reload(); await ready(p); await p.waitForFunction(() => !!document.getElementById("zkx-css"), null, { timeout: 8000 });
    ok(await ev(() => getComputedStyle(document.body).backgroundColor === "rgb(9, 9, 9)"), "snippets apply again after a reload (kept on this device)");
    ok(await ev(() => document.head.lastElementChild.id === "zkx-css" && /<\/style|@import/i.test(ZKX.cleanCss("a{}</style><script>x</script>@import 'x';")) === false), "the snippets come after the theme styles; </style> and @import cannot break out");
    // security review v80: every escape is decoded before matching (image\-set( spelled with a non-hex escape)
    const vec = await ev(() => [String.raw`input[value^=a]{background:image\-set("https://evil.example/a" 1x)}`, String.raw`b{background:-webkit-image\-set("https://evil.example/b" 1x)}`, String.raw`c{background:\69 mage-set("https://evil.example/c" 1x)}`, String.raw`d{background:u\rl(https://evil.example/d)}`, String.raw`e{background:image\2d set("https://evil.example/e" 1x)}`].map(x => ZKX.cleanCss(x)));
    ok(vec.every(c => c != null && !/image-set\(|url\(https/i.test(c.replace(/\\/g, "").replace(/69 /g, "i").replace(/2d /g, "-"))), "escaped image-set( / -webkit-image-set( / url( are caught: " + JSON.stringify(vec));
    ok(await ev(() => ZKX.cleanCss(String.raw`a::before{content:"\201C\"x\""}`) === String.raw`a::before{content:"“\"x\""}`), "escaped quotes inside strings stay escaped (the snippet keeps its meaning)");
    await go("settings/appearance");
    await p.fill(".zkx-cssta", "} body { display: none } .a {"); await p.press(".zkx-cssta", "Tab"); await wait(300);
    ok(await ev(() => document.getElementById("zkx-css").textContent === "" && /Unbalanced/.test(document.querySelector(".zkx-snip").innerText)), "unbalanced braces (an escape from the scope) refuse the snippet");
    await p.fill(".zkx-cssta", "body { background: rgb(9, 9, 9) }"); await p.press(".zkx-cssta", "Tab"); await wait(300);
    await ev(() => { const c = document.querySelector('[data-act-change="zkx-css"][data-op="on"]'); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(300);
    ok(await ev(() => getComputedStyle(document.body).backgroundColor !== "rgb(9, 9, 9)" && S.settings.customCss.on === false), "the master switch turns every snippet off");
    ok(await ev(() => SETTINGS_CATEGORY_OF["zkx-css"] === "appearance"), "the section sits under Appearance");
  });

  /* ZKX-13 (row 126): slip-box notes as cards on a whiteboard — live title / ID / excerpt, open on click, links as arrows. */
  await T("ZKX-13", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const a = ZK.createNote({ title: "Card A", type: "permanent", body: "Alpha text" }); const b = ZK.createNote({ title: "Card B", type: "literature", body: `Beta links [[${a.zk.id}]]` }); const board = AFP.create({ title: "Board" }); AFP.update(board.id, { mode: "edgeless", edgeless: [] }); W9P.flush(); return { a: a.id, b: b.id, board: board.id, za: a.zk.id }; });
    await go("page-" + ids.board); await wait(500);
    ok(await ev(() => !!document.querySelector('[data-act="zkx-board"]')), "the whiteboard toolbar has “Add slip-box notes”");
    await p.click('[data-act="zkx-board"]'); await wait(400);
    await ev(ids => { [ids.a, ids.b].forEach(id => { const c = document.querySelector(`#modalWrap [data-act-change="zkx-boardc"][data-v="${id}"]`); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); }); }, ids);
    await p.click('#modalWrap [data-act="zkx-board"][data-op="add"]'); await wait(700);
    const els = await ev(() => [...Edgeless.state.els.values()].map(e => e.type + ":" + (e.doc || (e.from && e.from.id ? "link" : ""))));
    ok(els.filter(x => x.startsWith("embed:")).length === 2 && els.some(x => x === "connector:link"), "two cards and an arrow for the link between them: " + els);
    const card = await ev(id => { const c = document.querySelector(`[data-zkx-card="${id}"]`); return c ? c.innerText.replace(/\s+/g, " ") : ""; }, ids.a);
    ok(card.includes(ids.za) && /Card A/.test(card) && /Alpha text/.test(card), "a card shows the note's ID, title and text: " + card);
    await ev(id => { AFP.update(id, { title: "Card A renamed" }); W9P.flush(); }, ids.a); await ev(() => Edgeless._.draw()); await wait(400);
    ok(await ev(id => /Card A renamed/.test(document.querySelector(`[data-zkx-card="${id}"]`).innerText), ids.a), "the card follows the note (live title)");
    await ev(id => document.querySelector(`[data-zkx-card="${id}"] .edg-card-o`).click(), ids.a); await wait(400);
    ok(await ev(id => S.route === "page-" + id, ids.a), "Open on the card opens the note");
  });

  /* ZKX-14: the new screens at 400 px, light and dark: no sideways scroll, controls labelled. */
  for (const dark of [false, true]) await T("ZKX-14" + (dark ? "d" : "l"), async ({ ev, ok, go }) => {
    await ev(() => { for (let i = 0; i < 6; i++) { const n = ZK.createNote({ title: "Narrow note with a long title number " + i, type: "permanent", body: "#tag" + i + " text" }); ZKX.load().then(() => ZKX.setProp(n.id, "status", "draft")); } });
    for (const r of ["zk-table", "zk-reg", "zk-stats"]) { await go(r); ok(await noHScroll(ev), r + " has no horizontal page scroll at 400 px"); }
    ok(await ev(() => [...document.querySelectorAll("#viewBody input, #viewBody select, #viewBody button")].every(x => x.getAttribute("aria-label") || x.textContent.trim() || x.closest("label") || x.labels && x.labels.length)), "every control has a name");
  }, { width: 400, dark });

  await browser.close();
  console.log(`\nzk-more.smoke.js: ${n} checks, ${fails.length} failures`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})();
