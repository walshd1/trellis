/* Wave 12 notes / Zettelkasten (wave12-notes.js (now js/notes/citation-styles.js, js/notes/csl.js, js/notes/zettel-tools.js) + surgical edits in js/notes/zettel.js, wave11-notes.js (now js/notes/note-text.js, js/notes/templates-and-daily-ui.js, js/notes/templates-and-daily.js, js/notes/wikilinks.js), wave11-search.js (now js/notes/citations-core.js, js/notes/citations.js, js/notes/search-query.js, js/notes/search.js),
   js/notes/pages.js, js/tasks/rich-notes.js, js/tasks/attachments-large.js), ids W12N-xx, cited in docs/benchmarks/FULL-ZETTELKASTEN.md.
   Run: node app/test/csl-citations.smoke.js   (ONLY=W12N-03 runs one) */
"use strict";
const { addScript } = require("./browser-lib.js");
const { browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { lazyIdle } = require("./wait-lib");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const DATA = path.join(__dirname, "perf-data.js");
const PC = require("./perf-calib"); // load-aware timing budgets (W12N-PERF)
let n = 0; const fails = []; let browser;
const ready = (p, t) => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: t || 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id === x)) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" });
  if (o.pwa) await ctx.addInitScript(() => { window.TRELLIS_PLATFORM = "pwa"; window.TRELLIS_PLATFORM_AUTOSYNC = false; });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    if (!o.pwa) await p.clock.install({ time: new Date("2026-11-18T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p); await p.evaluate(() => Lazy.load("editor")); // pages, wiki links and the slip-box note tools: the Lazy group "editor"
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    if (o.zk !== false && !o.pwa) await ev(() => { ZK.setCfg({ on: true }); ZK.test.popDelay = 0; ZK.test.noDownload = true; W12N.test.noDownload = true; if (window.W11S) W11S.test.noDownload = true; });
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const ED = pid => `#viewBody .afp-doc[data-afp-page="${pid}"] .afp-seg [contenteditable=true]`;
async function typeIn(p, pid, parts) {
  await p.waitForSelector(ED(pid), { timeout: 5000 }); const els = await p.$$(ED(pid)); const el = els[els.length - 1];
  await el.click(); await p.keyboard.press("Control+End");
  for (const x of [].concat(parts)) { if (/^(Enter|ArrowDown|ArrowUp|Tab|Escape|Backspace)$/.test(x)) await p.keyboard.press(x); else await p.keyboard.type(x, { delay: 20 }); await p.waitForTimeout(60); }
  await p.waitForTimeout(250);
}
const blur = p => p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
const body = (ev, id) => ev(id => { if (window.W9P && W9P.flush) W9P.flush(); return AFP.get(id).body; }, id);
const noHScroll = ev => ev(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.getElementById("scroll").scrollWidth <= document.getElementById("scroll").clientWidth + 1);
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

(async () => {
  browser = await chromium.launch();

  /* W12N-01 (rows 70, 135): The Archive's Omnibar — Enter in the slip-box search creates a note titled with the query when no
     note has that title (also offered as a button), opens the note when one does; also in The Archive-style look. */
  await T("W12N-01", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { ZK.createNote({ title: "Existing idea", type: "permanent", body: "words" }); ZK.createNote({ title: "Brand new ideas collected", type: "permanent" }); W9P.flush(); });
    await go("zk"); await p.fill("#zk-q", "Brand new idea"); await wait(250);
    const offer = await ev(() => { const b = document.querySelector("#zk-results .zk-omni"); return b ? b.innerText : ""; });
    ok(/Create note “Brand new idea”/.test(offer), "a query no note is titled with offers “Create note”: " + offer.replace(/\n/g, " "));
    const n0 = await ev(() => Object.keys(S.pages).length);
    await p.press("#zk-q", "Enter"); await wait(500);
    const r = await ev(() => { const pg = Object.values(S.pages).find(x => x.title === "Brand new idea"); return { n: Object.keys(S.pages).length, route: S.route, id: pg && pg.id, zk: pg && pg.zk && pg.zk.id, q: S.ui.zkQ }; });
    ok(r.n === n0 + 1 && r.route === "page-" + r.id && r.zk && r.q === "", "Enter creates a slip-box note titled with the query and opens it: " + JSON.stringify(r));
    ok(await ev(() => !!document.activeElement && !!document.activeElement.closest(".afp-seg")), "the caret is in the new note's text, ready to write");
    await go("zk"); await p.fill("#zk-q", "existing IDEA"); await wait(250);
    ok(await ev(() => !document.querySelector("#zk-results .zk-omni")), "no offer when a note already has that title (any case)");
    const n1 = await ev(() => Object.keys(S.pages).length);
    await p.press("#zk-q", "Enter");
    ok(await until(p, n1 => AFP.get(S.route.slice(5)).title === "Existing idea" && Object.keys(S.pages).length === n1, n1), "Enter opens the note with that title instead of making a duplicate");
    // The Archive-style look
    await ev(() => LF.setNotesLook("archive"));
    await go("zk"); await p.fill("#zk-q", "Omnibar in the archive look"); await wait(200); await p.press("#zk-q", "Enter"); await wait(400);
    ok(await ev(() => /^page-/.test(S.route) && AFP.get(S.route.slice(5)).title === "Omnibar in the archive look"), "the same in The Archive-style look");
    ok(await ev(() => document.querySelector('#viewBody .zk-head') && true), "the new note opens with its note head");
  });

  /* W12N-02 (row 72): sort control (modified, created, ID, title, links; reversible; remembered) and browsing the whole box
     past 200 rows (Show more, also when it scrolls into view). */
  await T("W12N-02", async ({ p, ev, ok, go }) => {
    await ev(() => {
      const t0 = Date.now(); const mk = (title, i) => { const n = ZK.createNote({ title, type: "permanent", body: "x" }); AFP.update(n.id, { createdAt: t0 - (10 - i) * 864e5 }); return n; };
      const c = mk("Charlie", 0), a = mk("alpha", 1), b = mk("Bravo", 2); AFP.update(c.id, { body: `[[${a.zk.id}]] [[${b.zk.id}]]` }); return { a, b };
    }).then(async () => {}); // edits below are spaced so "last modified" never ties within one millisecond
    await ev(async () => { const pause = () => new Promise(r => setTimeout(r, 15)); const all = AFP.list ? AFP.list() : Object.values(S.pages); const by = t => all.find(n => n.title === t) || Object.values(S.pages).find(n => n.title === t);
      await pause(); AFP.update(by("Bravo").id, { body: `[[${by("alpha").zk.id}]]` }); await pause(); AFP.update(by("alpha").id, { body: "last edited" }); W9P.flush(); });
    await go("zk");
    const order = () => ev(() => [...document.querySelectorAll("#zk-results .zk-row .row-title")].map(r => r.innerText.replace(/^\S+\s+/, "")));
    ok((await order()).join() === "alpha,Bravo,Charlie", "default: last modified first: " + await order());
    const opts = await ev(() => [...document.querySelectorAll('select[data-act-change="zk-sort"] option')].map(o => o.textContent));
    ok(opts.length === 5 && /Modified/.test(opts[0]) && /Created/.test(opts[1]) && opts[2] === "ID" && /Title/.test(opts[3]) && /links/.test(opts[4]), "a sort control with modified, created, ID, title and link count: " + opts);
    await p.selectOption('select[data-act-change="zk-sort"]', "title"); await settle(p);
    ok((await order()).join() === "alpha,Bravo,Charlie", "title A–Z (case-insensitive)");
    await p.click('[data-act="zk-sort-rev"]'); await settle(p);
    ok((await order()).join() === "Charlie,Bravo,alpha", "reversed: Z–A");
    await p.click('[data-act="zk-sort-rev"]'); await settle(p);
    await p.selectOption('select[data-act-change="zk-sort"]', "links"); await settle(p);
    ok((await order())[0] === "alpha", "most links first (alpha has 2 backlinks): " + await order());
    await p.selectOption('select[data-act-change="zk-sort"]', "created"); await settle(p);
    ok((await order()).join() === "Bravo,alpha,Charlie", "created, newest first: " + await order());
    await p.selectOption('select[data-act-change="zk-sort"]', "id"); await settle(p);
    ok((await order()).join() === "Charlie,alpha,Bravo", "by ID (creation order of the timestamp IDs)");
    ok(await ev(() => ZK.cfg().sort === "id"), "the choice is kept in the synced slip-box settings");
    await p.fill("#zk-q", "a"); await settle(p);
    ok((await order()).join() === "Charlie,alpha,Bravo", "search results follow the chosen sort too");
    await p.fill("#zk-q", ""); await settle(p);
    // 450 notes: 200 rows, then Show more
    await ev(() => { for (let i = 0; i < 447; i++) ZK.createNote({ title: "Bulk note " + String(i).padStart(3, "0"), type: "permanent", body: "b" }); W9P.flush(); ZK.test.noAutoMore = true; });
    await blur(p); await go("zk");
    const rows = () => ev(() => document.querySelectorAll("#zk-results .zk-row").length);
    ok(await rows() === 200 && /250 more notes/.test(await ev(() => document.querySelector(".zk-more").innerText)), "450 notes: the first 200 rows and “250 more notes”: " + await rows() + " " + await ev(() => [(document.querySelector(".zk-more") || {}).innerText, ZK.index().ns.length, S.route, S.ui.zkQ, document.querySelector("#zk-q").value, ZK.search("").length]));
    await p.click('[data-act="zk-more"]'); await settle(p);
    ok(await rows() === 400, "Show more adds the next 200 rows: " + await rows());
    await ev(() => { ZK.test.noAutoMore = false; }); await go("zk"); await settle(p);
    await ev(() => { document.querySelector(".zk-more").scrollIntoView(); }); await settle(p);
    await ev(() => { const m = document.querySelector(".zk-more"); if (m) m.scrollIntoView(); }); await settle(p);
    ok(await rows() === 450 && !(await ev(() => document.querySelector(".zk-more"))), "scrolling down loads the rest: every note can be reached: " + await rows());
  });

  /* W12N-03 (row 23): the [[ picker leaves no trailing space after the picked link; the index is warmed in idle time; a slip
     box with thousands of notes stays folded in the sidebar page tree. */
  await T("W12N-03", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const a = ZK.createNote({ title: "Target idea", type: "permanent", body: "t" }); const b = ZK.createNote({ title: "Writer", type: "permanent", body: "Start." }); W9P.flush(); return { a: a.id, az: a.zk.id, b: b.id }; });
    await go("page-" + ids.b);
    ok(await until(p, () => (W12N.perf.warmed || 0) >= 1), "opening a note warms the [[ picker's index in idle time: " + JSON.stringify(await ev(() => W12N.perf)));
    await typeIn(p, ids.b, [" see [[", "targ"]);
    ok(await ev(() => !!document.querySelector("#w11n-lp")), "the inline picker is open");
    await p.keyboard.press("Enter"); await settle(p); await p.keyboard.type("next", { delay: 20 }); await settle(p); await blur(p); await settle(p);
    const b = await body(ev, ids.b);
    ok(b.includes(`[[${ids.az} Target idea]]next`), "no extra space after the picked [[link]]: " + JSON.stringify(b));
    await typeIn(p, ids.b, [" and [[", "targ", "Enter", " more"]); await blur(p); await settle(p);
    ok((await body(ev, ids.b)).includes(`[[${ids.az} Target idea]] more`), "typing a space after the link gives exactly one space");
    // sidebar: a big box stays folded
    await ev(() => { for (let i = 0; i < 200; i++) ZK.createNote({ title: "Bulk " + i, type: "permanent", body: "x" }); W9P.flush(); S.ui.expanded = {}; });
    await go("page-" + ids.b); await settle(p);
    ok(await ev(() => document.querySelectorAll('#side .afp-pnav').length < 30), "with 200+ notes the slip box stays folded in the sidebar while a note is open: " + await ev(() => document.querySelectorAll('#side .afp-pnav').length));
  });

  /* W12N-04 (row 60): typing #… in a note offers the box's tags (nested tags too), ↑ ↓ Enter / Tab insert, Esc closes. */
  await T("W12N-04", async ({ p, ev, ok, go }) => {
    const id = await ev(() => { ZK.createNote({ title: "Has tags", type: "permanent", body: "#methodology and #method/reading and #methodology again" }); ZK.createNote({ title: "More", type: "permanent", body: "#methodology #memory" }); const b = ZK.createNote({ title: "Typing", type: "permanent", body: "x" }); W9P.flush(); return b.id; });
    await go("page-" + id); await typeIn(p, id, [" #meth"]);
    const pop = await ev(() => W12N.tagPop);
    ok(pop.open && pop.items[0] === "methodology" && pop.items.includes("method/reading") && !pop.items.includes("memory"), "#meth offers matching tags, most used first: " + JSON.stringify(pop));
    ok(await ev(() => { const el = document.querySelector('#w12n-tac[role="listbox"]'); return !!el && el.getBoundingClientRect().height > 0 && /methodology/.test(el.innerText); }), "shown as a list at the caret");
    for (let i = 0; i < pop.items.indexOf("method/reading"); i++) { await p.keyboard.press("ArrowDown"); await settle(p); } await p.keyboard.press("Enter"); await settle(p);
    await p.keyboard.type("ok", { delay: 20 }); await blur(p); await settle(p);
    ok((await body(ev, id)).includes("#method/reading ok"), "arrow + Enter inserts the tag and a space: " + JSON.stringify(await body(ev, id)));
    await typeIn(p, id, [" #mem", "Tab"]); await blur(p); await settle(p);
    ok(/#memory $|#memory\s*$/.test(await body(ev, id)), "Tab inserts too");
    await typeIn(p, id, [" #me", "Escape"]); await settle(p);
    ok(await ev(() => !document.querySelector("#w12n-tac")), "Esc closes the list");
    await typeIn(p, id, [" [[#me"]); await settle(p);
    ok(await ev(() => !document.querySelector("#w12n-tac")), "no tag list inside a [[link]] (the [[ picker handles # there)");
  });

  /* W12N-05 (rows 5, 8): copy the note ID or a ready [[link]]; change a note's ID and every link by ID follows (with Undo). */
  await T("W12N-05", async ({ p, ev, ok, go }) => {
    const r = await ev(() => { const a = ZK.createNote({ title: "Original", type: "permanent", body: "a" }); const b = ZK.createNote({ title: "Linker", type: "permanent", body: `By id [[${a.zk.id}]], with title [[${a.zk.id} Original]], alias [[${a.zk.id}|that one]], heading [[${a.zk.id} Original#Part]] and ![[${a.zk.id}]]. Title link [[Original]].` }); const c = ZK.createNote({ title: "Branch", type: "permanent", up: a.zk.id, rel: "branch" }); W9P.flush(); return { a: a.id, az: a.zk.id, b: b.id, c: c.id }; });
    await go("page-" + r.a);
    const acts = await ev(() => [...document.querySelectorAll(".zk-head [data-act]")].map(b => b.dataset.act));
    ok(acts.includes("w12n-copy-id") && acts.includes("w12n-copy-link") && acts.includes("w12n-edit-id"), "the note head has Copy ID, Copy link and Change ID: " + acts.join(","));
    await p.click('.zk-head [data-act="w12n-copy-id"]'); await settle(p);
    ok(await ev(() => W12N.lastCopy) === r.az, "Copy ID copies the ID");
    await p.click('.zk-head [data-act="w12n-copy-link"]'); await settle(p);
    ok(await ev(() => W12N.lastCopy) === `[[${r.az} Original]]`, "Copy link copies [[ID Title]]: " + await ev(() => W12N.lastCopy));
    await p.click('.zk-head [data-act="w12n-edit-id"]'); await settle(p);
    await p.fill('#modalWrap input[name="id"]', "bad id"); await p.click('#modalWrap button.primary'); await settle(p);
    ok(/letters, digits/.test(await ev(() => document.querySelector("#w12n-id-err").textContent)), "an ID with a space is refused");
    await p.fill('#modalWrap input[name="id"]', "1a"); await p.click('#modalWrap button.primary'); await settle(p);
    const after = await ev(r => ({ id: AFP.get(r.a).zk.id, b: AFP.get(r.b).body, up: AFP.get(r.c).zk.up, bl: ZK.backlinks(r.a).map(x => x.p.id) }), r);
    ok(after.id === "1a" && after.b === "By id [[1a]], with title [[1a Original]], alias [[1a|that one]], heading [[1a Original#Part]] and ![[1a]]. Title link [[Original]].", "the ID changes and every link by ID follows (title, alias, heading and embed forms): " + after.b);
    ok(after.up === "1a" && after.bl.includes(r.b), "the Folgezettel origin of its branch follows and backlinks still resolve");
    ok(await ev(() => /1 a|1a/.test(document.querySelector(".zk-head .zk-id").textContent)), "the head shows the new ID");
    await ev(() => { const t = [...document.querySelectorAll(".toast button, #toast button, [class*=toast] button")].find(b => /undo/i.test(b.textContent)); if (t) t.click(); });
    ok(await until(p, r => AFP.get(r.a).zk.id === r.az && AFP.get(r.b).body.includes(`[[${r.az} Original]]`), r), "Undo puts the old ID and links back");
    const taken = await ev(r => ZK.createNote({ title: "Other", type: "permanent" }).zk.id, r);
    ok(await ev(([pid, t]) => W12N.changeId(pid, t).error === "taken", [r.a, taken]), "an ID another note has is refused");
  });

  /* W12N-06 (rows 52, 53): graph text filter, orphans toggle, display settings (node size, link thickness, forces, arrows),
     dragging notes, local graph depth up to 5. */
  await T("W12N-06", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const mk = (t, b) => ZK.createNote({ title: t, type: "permanent", body: b || "" }); const a = mk("Alpha hub"); const b = mk("Beta", `[[${a.zk.id}]]`); const c = mk("Gamma", `[[${b.zk.id}]]`); const d = mk("Delta", `[[${c.zk.id}]]`); const e = mk("Epsilon", `[[${d.zk.id}]]`); mk("Lonely orphan"); W9P.flush(); return { a: a.id, e: e.id }; });
    await go("zk-graph"); await wait(300);
    const titles = () => ev(() => ZK.graph().cache.nodes.map(x => x.p.title).sort().join(","));
    ok((await titles()).split(",").length === 6, "all 6 notes: " + await titles());
    await ev(() => { ZK.test.gqDelay = 0; }); await p.fill(".zk-gbar [data-zk-gq]", "alpha"); await wait(200);
    ok(await titles() === "Alpha hub", "the text filter keeps matching notes: " + await titles());
    ok(await ev(() => document.activeElement && document.activeElement.matches("[data-zk-gq]")), "the filter field keeps the focus while typing");
    await p.fill(".zk-gbar [data-zk-gq]", ""); await wait(200);
    await p.click('.zk-gbar [data-act-change="zk-g-orphans"]'); await wait(300);
    ok(!/Lonely/.test(await titles()) && (await titles()).split(",").length === 5, "Orphans off hides notes without links");
    await p.click(".zk-gset summary"); await wait(150);
    const ranges = await ev(() => [...document.querySelectorAll('.zk-gset input[type=range]')].map(i => i.dataset.k));
    ok(ranges.join() === "size,link,rep,dist" && await ev(() => !!document.querySelector('.zk-gset [data-act-change="zk-g-arrows"]')), "display settings: node size, link thickness, repel force, link distance, arrows");
    await ev(() => { const i = document.querySelector('.zk-gset input[data-k="size"]'); i.value = "2"; i.dispatchEvent(new Event("change", { bubbles: true })); const a = document.querySelector('.zk-gset [data-act-change="zk-g-arrows"]'); a.click(); });
    ok(await until(p, () => ZK.graph() && S.ui.zkG.size === 2 && S.ui.zkG.arrows === true), "node size and arrows apply");
    const spread = () => ev(() => { const g = ZK.graph().cache; let m = 0; for (let i = 0; i < g.nodes.length; i++) m = Math.max(m, Math.hypot(g.x[i], g.y[i])); return Math.round(m); });
    const s0 = await spread();
    await ev(() => { const i = document.querySelector('.zk-gset input[data-k="dist"]'); i.value = "2.5"; i.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(400);
    const s1 = await spread();
    ok(s1 > s0 * 1.3, "a longer link distance lays the graph out wider: " + s0 + " → " + s1);
    // drag a node
    await ev(() => { document.querySelector(".zk-gset").open = false; document.querySelector("#zk-canvas").scrollIntoView({ block: "center" }); }); await wait(150);
    const pos = await ev(id => ZK.nodePos(id), ids.a);
    await p.mouse.move(pos.x, pos.y); await p.mouse.down(); await p.mouse.move(pos.x + 60, pos.y + 40, { steps: 6 }); await p.mouse.up(); await wait(200);
    const pos2 = await ev(id => ZK.nodePos(id), ids.a);
    ok(Math.abs(pos2.x - pos.x - 60) < 4 && Math.abs(pos2.y - pos.y - 40) < 4 && await ev(() => S.route === "zk-graph"), "dragging a note moves it (and doesn't open it): " + JSON.stringify([pos, pos2]));
    ok(await ev(id => ZK.graph().pins.has(id), ids.a), "the dragged note keeps its place");
    // local graph depth
    await go("page-" + ids.e); await p.click('.zk-tools [data-act="zk-local"]'); await wait(400);
    const d1 = await ev(() => ZK.graph().cache.nodes.length);
    await p.selectOption('[data-act-change="zk-g-depth"]', "4"); await wait(300);
    const d4 = await ev(() => ZK.graph().cache.nodes.length);
    ok(d1 === 2 && d4 === 5 && await ev(() => document.querySelectorAll('[data-act-change="zk-g-depth"] option').length === 5), "local graph depth 1–5: depth 1 → " + d1 + " notes, depth 4 → " + d4);
  });

  /* W12N-07 (row 134): Obsidian- and Zettlr-style looks put an outline and a local graph in the right sidebar beside the note. */
  await T("W12N-07", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const a = ZK.createNote({ title: "Linked one", type: "permanent", body: "x" }); const h = ZK.createNote({ title: "Long note", type: "permanent", body: `# Intro\n\nText [[${a.zk.id}]].\n\n## Details\n\nMore.\n\n### Deep part\n\nEnd.` }); W9P.flush(); return { a: a.id, h: h.id }; });
    await go("page-" + ids.h);
    ok(await ev(() => !document.querySelector(".w12n-outline")), "the default look keeps the plain panel");
    for (const look of ["obsidian", "zettlr"]) {
      await ev(l => LF.setNotesLook(l), look); await go("page-" + ids.h); await settle(p);
      const r = await ev(() => { const pnl = document.querySelector(".zk-panel"); const o = pnl && pnl.querySelector(".w12n-outline"); const cv = pnl && pnl.querySelector("canvas.w12n-lg"); return { outline: o ? [...o.querySelectorAll(".w12n-oh")].map(b => b.textContent + ":" + b.style.getPropertyValue("--l")) : null, lg: !!cv, local: W12N.lastLocal, side: pnl ? getComputedStyle(pnl).gridColumnStart : "" }; });
      ok(r.outline && r.outline.join() === "Intro:0,Details:1,Deep part:2" && r.lg && r.local && r.local.nodes === 2 && r.side === "2", look + "-style: outline (indented by level) and local graph in the right sidebar: " + JSON.stringify(r));
    }
    await p.click('.w12n-outline .w12n-oh:has-text("Deep part")');
    ok(await until(p, () => W11N.lastJump && W11N.lastJump.h === "Deep part" && W11N.lastJump.ok), "an outline heading scrolls to it");
    const pts = await ev(id => W12N.localPos(id), ids.h);
    await p.mouse.click(pts[1].x, pts[1].y);
    ok(await until(p, id => S.route === "page-" + id, ids.a), "clicking a note in the local graph opens it");
  });

  /* W12N-08 (row 109): a vault ZIP with an attachment over 2 MB — it is kept as a separate file in the device's large-file store
     (IndexedDB), linked from the note as attachment:<id>, listed on the note, and shown; smaller files stay inline. */
  await T("W12N-08", async ({ p, ev, ok, go }) => {
    const bytes = await ev(b64 => { const png = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const big = new Uint8Array(2.5 * 1024 * 1024); big.set(png, 0); return Array.from(Zip.write([{ name: "Vault/Note A.md", data: "Small:\n\n![[pic.png]]\n\nPhone photo:\n\n![[photo.png]]\n\nScan: [[scan.pdf]]" }, { name: "Vault/assets/pic.png", data: png }, { name: "Vault/photo.png", data: big }, { name: "Vault/scan.pdf", data: (() => { const u = new Uint8Array(3 * 1024 * 1024); u.set(new TextEncoder().encode("%PDF-1.4"), 0); return u; })() }])); }, PNG);
    await go("settings/general"); await p.click('#viewBody [data-act="zk-import"]'); await settle(p);
    await p.setInputFiles('#modalWrap input[type=file]:not([webkitdirectory])', { name: "vault.zip", mimeType: "application/zip", buffer: Buffer.from(bytes) }); await settle(p);
    const r = await ev(async () => { const pg = Object.values(S.pages).find(x => x.title === "Note A"); const st = await ZK.lastImport.stored; return { body: pg.body, atts: pg.attachments, st, li: { a: ZK.lastImport.attachments, s: ZK.lastImport.skipped, l: ZK.lastImport.large } }; });
    ok(/data:image\/png/.test(r.body) && /!\[photo\]\(attachment:zka[\w]+\)/.test(r.body) && /\[scan\.pdf\]\(attachment:zka[\w]+\)/.test(r.body), "the small image stays inline; the 2.5 MB photo and the 3 MB PDF become attachment: links: " + r.body.replace(/data:[^)]{40,}/, "data:…"));
    ok(r.atts.length === 2 && r.atts.every(a => a.local === "idb" && a.size > 2e6) && r.st === 2 && r.li.s === 0 && r.li.l === 2, "the note lists both files and both went into the large-file store: " + JSON.stringify(r.atts.map(a => [a.name, a.size, a.type])));
    const back = await ev(async id => { const b = await W7D.files.getFile(id); return b ? [b.size, b.type] : null; }, r.atts.find(a => a.name === "photo.png").id);
    ok(back && back[0] === 2.5 * 1024 * 1024 && back[1] === "image/png", "the file can be read back from the store: " + JSON.stringify(back));
    await go("page-" + await ev(() => Object.values(S.pages).find(x => x.title === "Note A").id)); await settle(p);
    ok(await ev(() => [...document.querySelectorAll("#viewBody img")].some(i => /^blob:/.test(i.src))), "the large image displays in the note (from the store)");
    ok(await ev(() => Object.values(S.pages).filter(x => x.zk && x.zk.id).length === 1), "attachments do not become notes");
    // after a reload the file is still found
    await p.reload(); await ready(p); await settle(p);
    await ev(() => { ZK.test.popDelay = 0; }); await go("page-" + await ev(() => Object.values(S.pages).find(x => x.title === "Note A").id)); await settle(p);
    ok(await ev(() => [...document.querySelectorAll("#viewBody img")].some(i => /^blob:/.test(i.src))), "and after a reload: " + JSON.stringify(await ev(() => { const pg = Object.values(S.pages).find(x => x.title === "Note A"); return { atts: pg.attachments, urls: [...W7D.files.urls.keys()], imgs: [...document.querySelectorAll("#viewBody img")].map(i => i.src.slice(0, 40)), dev: TrellisStorage.deviceId(), route: S.route, ad: String(W5BRich.attData(pg.attachments[0].id)).slice(0, 30), rr: (renderBody(), [...document.querySelectorAll("#viewBody img")].map(i => i.src.slice(0, 30))), ed: !!document.querySelector("#viewBody .afe-img-missing"), html: (document.querySelector("#viewBody .afp-seg") || {}).innerHTML.slice(0, 600) }; })));
  });

  /* W12N-09 (row 86): CSL styles — IEEE and Harvard built in besides APA and Chicago, a CSL style file can be loaded, and the
     export with citations also comes as PDF and Word (DOCX), not only Markdown. */
  await T("W12N-09", async ({ p, ev, ok, go }) => {
    const pid = await ev(() => {
      S.settings.w11sBib = { ahrens2017: { id: "ahrens2017", type: "book", title: "How to Take Smart Notes", author: [{ family: "Ahrens", given: "Sönke" }], issued: { "date-parts": [[2017]] }, publisher: "CreateSpace" }, clear2018: { id: "clear2018", type: "book", title: "Atomic Habits", author: [{ family: "Clear", given: "James" }], issued: { "date-parts": [[2018]] } } };
      saveSettings(); const n = ZK.createNote({ title: "Cites", type: "permanent", body: "Claim [@clear2018, p. 5] and [@ahrens2017]. Again [@clear2018]." }); W9P.flush(); return n.id;
    });
    await go("page-" + pid); await lazyIdle(p); await settle(p); // the citation code loads with the first page that cites
    const opts = await ev(() => [...document.querySelectorAll('.w11s-refs select[data-act-change="w11s-style"] option')].map(o => o.value));
    ok(["chicago", "apa", "ieee", "harvard"].every(x => opts.includes(x)), "the style menu has Chicago, APA, IEEE and Harvard: " + opts);
    await p.selectOption('.w11s-refs select[data-act-change="w11s-style"]', "ieee"); await settle(p);
    const chips = await ev(() => [...document.querySelectorAll("#viewBody .w11s-cite")].map(c => c.innerText));
    ok(chips.join("|") === "[1, p. 5]|[2]|[1]", "IEEE: citations numbered in the order they first appear: " + chips);
    const refs = await ev(() => [...document.querySelectorAll(".w11s-reflist li")].map(l => l.innerText));
    ok(refs[0] === "[1] J. Clear, Atomic Habits. 2018." && /^\[2\] S. Ahrens, How to Take Smart Notes/.test(refs[1]), "a numbered reference list: " + JSON.stringify(refs));
    await p.click('[data-act="w12n-exp-docx"]'); await settle(p);
    const dx = await ev(async () => { const f = W12N.files[W12N.files.length - 1]; const ents = await Zip.read(f.bytes); const doc = new TextDecoder().decode(ents.find(e => e.name === "word/document.xml").data); return { name: f.filename, names: ents.map(e => e.name).sort(), hasCite: doc.includes("Claim [1, p. 5] and [2]. Again [1]."), refs: doc.includes("[1] J. Clear, ") && doc.includes("Bibliography") }; });
    ok(dx.name === "Cites.docx" && dx.names.includes("[Content_Types].xml") && dx.names.includes("word/styles.xml") && dx.hasCite && dx.refs, "Word export: a .docx with the rendered citations and the reference list: " + JSON.stringify(dx));
    await p.click('[data-act="w12n-exp-pdf"]'); await settle(p);
    const pdf = await ev(() => { const f = W12N.files[W12N.files.length - 1]; const s = new TextDecoder("latin1").decode(f.bytes); return { name: f.filename, head: s.slice(0, 8), cite: s.includes("Claim [1, p. 5] and [2]"), refs: s.includes("References") && s.includes("J. Clear") }; });
    ok(pdf.name === "Cites.pdf" && pdf.head.startsWith("%PDF") && pdf.cite && pdf.refs, "PDF export with the rendered citations and references: " + JSON.stringify(pdf));
    await p.selectOption('.w11s-refs select[data-act-change="w11s-style"]', "harvard"); await settle(p);
    ok((await ev(() => [...document.querySelectorAll("#viewBody .w11s-cite")].map(c => c.innerText).join("|"))) === "(Clear 2018, p. 5)|(Ahrens 2017)|(Clear 2018)", "Harvard author-date citations");
    // load a CSL file in Settings
    const csl = `<?xml version="1.0"?><style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"><info><title>Bracket Year</title><id>bracket-year</id></info><citation><layout prefix="&lt;" suffix="&gt;" delimiter=" | "><names variable="author"><name form="short"/></names><date variable="issued" prefix=" "><date-part name="year"/></date></layout></citation><bibliography><layout><names variable="author"><name/></names><text variable="title" prefix=": " font-style="italic"/></layout></bibliography></style>`;
    await go("settings/general"); await settle(p);
    await p.setInputFiles('#viewBody input[data-act-change="w12n-csl-file"]', { name: "bracket.csl", mimeType: "application/xml", buffer: Buffer.from(csl) }); await settle(p);
    ok(await ev(() => S.settings.w11sStyle === "csl:bracket-year" && !!S.settings.w12nCsl["csl:bracket-year"]), "a CSL file loads and becomes the citation style");
    await go("page-" + pid); await settle(p);
    ok((await ev(() => [...document.querySelectorAll("#viewBody .w11s-cite")].map(c => c.innerText).join("|"))) === "<Clear 2018>|<Ahrens 2017>|<Clear 2018>" && /James Clear: Atomic Habits/.test(await ev(() => document.querySelector(".w11s-reflist").innerText)), "citations and references follow the loaded style");
    await p.reload(); await ready(p); await settle(p); await ev(id => go("page-" + id), pid); await settle(p);
    ok((await ev(() => [...document.querySelectorAll("#viewBody .w11s-cite")].map(c => c.innerText).join("|"))) === "<Clear 2018>|<Ahrens 2017>|<Clear 2018>", "the loaded style is still there after a reload");
  });

  /* W12N-10 (rows 31, 92, 93, 131, 132): outgoing links list (unresolved dashed), footnotes, source mode, live ```query block,
     per-note word goal. */
  await T("W12N-10", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => {
      const a = ZK.createNote({ title: "Chunking memory", type: "permanent", body: "memory chunks" }); ZK.createNote({ title: "Spaced practice", type: "permanent", body: "memory over time" }); ZK.createNote({ title: "Gardening", type: "permanent", body: "roses" });
      const h = ZK.createNote({ title: "Host note", type: "structure", body: `Links: [[${a.zk.id} Chunking memory]] and [[Not yet written]].\n\nA claim[^1] and another[^src].\n\n\`\`\`query\nmemory\n\`\`\`\n\n[^1]: First footnote text.\n[^src]: Second one.` });
      W9P.flush(); return { a: a.id, h: h.id };
    });
    await go("page-" + ids.h); await settle(p);
    const og = await ev(() => [...document.querySelectorAll(".zk-out .zk-ol")].map(b => b.innerText.replace(/\s+/g, " ")));
    ok(og.length === 2 && /Chunking memory/.test(og[0]) && /Not yet written Not created yet/.test(og[1]), "the note panel lists outgoing links, the unresolved one marked: " + JSON.stringify(og));
    await p.click('.zk-out .zk-unres');
    ok(await until(p, () => AFP.get(S.route.slice(5)).title === "Not yet written"), "clicking an unresolved link creates and opens that note");
    await go("page-" + ids.h); await settle(p);
    const fn = await ev(() => [...document.querySelectorAll("#viewBody .w12n-fn")].map(s => s.textContent + "=" + s.title));
    ok(fn.join("|") === "1=First footnote text.|2=Second one.", "footnote references render as numbers with their text on hover: " + fn);
    ok(await ev(() => document.querySelectorAll("#viewBody .w12n-fndef").length === 1 || document.querySelectorAll("#viewBody .w12n-fndef").length === 2), "footnote definitions get their own style");
    const q = await ev(() => { const r = document.querySelector('#viewBody .afe-code[data-lang="query"] .w12n-qres'); return r ? r.innerText : ""; });
    ok(/2 notes match/.test(q) && /Chunking memory/.test(q) && /Spaced practice/.test(q) && !/Gardening/.test(q), "a ```query block shows live results under the query: " + q.replace(/\n/g, " / "));
    await blur(p); await settle(p);
    ok((await body(ev, ids.h)).includes("```query\nmemory\n```") && (await body(ev, ids.h)).includes("[^1]: First footnote text."), "the text keeps the query block and footnotes as written");
    // word goal
    await p.click('.zk-head [data-act="w12n-goal"]'); await settle(p); await p.fill('#modalWrap input[name="goal"]', "50"); await p.click("#modalWrap button.primary"); await settle(p);
    const g = await ev(() => ({ t: document.querySelector("[data-w12n-goal]").innerText, v: document.querySelector("[data-w12n-goal] progress").value }));
    ok(/^\d+ \/ 50 words$/.test(g.t) && g.v > 0 && g.v < 100 && await ev(id => AFP.get(id).zk.goal === 50, ids.h), "a per-note word goal shows progress in the note head: " + JSON.stringify(g));
    // source mode
    await p.click('.zk-head [data-act="w12n-src"]'); await settle(p);
    ok(await ev(() => { const ta = document.querySelector("textarea[data-w12n-src]"); return !!ta && ta.value.includes("[^1]: First footnote text.") && !document.querySelector("#viewBody .afp-seg"); }), "Source shows the raw Markdown in a text area");
    await p.click("textarea[data-w12n-src]"); await p.keyboard.press("Control+End"); await p.keyboard.type("\n\n**Raw** edit", { delay: 10 }); await settle(p);
    ok((await body(ev, ids.h)).endsWith("**Raw** edit"), "editing the source saves the text");
    await p.click('.zk-head [data-act="w12n-src"]'); await settle(p);
    ok(await ev(() => !document.querySelector("textarea[data-w12n-src]") && /Raw edit/.test(document.querySelector("#viewBody .afp-seg").innerText) && !!document.querySelector("#viewBody .afp-seg strong")), "Source again shows the formatted note with the edit");
  });

  /* W12N-11: phone width, light and dark: the new controls fit without horizontal scrolling. */
  for (const dark of [false, true]) {
    await T("W12N-11" + (dark ? "d" : "l"), async ({ p, ev, ok, go }) => {
      const id = await ev(() => { const a = ZK.createNote({ title: "Phone note with a fairly long title", type: "permanent", body: "#tag text [^1]\n\n[^1]: note" }); ZK.setZk(a.id, { goal: 300 }); W9P.flush(); return a.id; });
      await go("zk"); await ev(() => { document.querySelector("#zk-q").value = "A rather long query that someone typed"; document.querySelector("#zk-q").dispatchEvent(new Event("input", { bubbles: true })); }); await settle(p);
      ok(await noHScroll(ev), "slip-box list with sort control and Create offer fits at 400 px");
      await go("zk-graph"); await ev(() => { const d = document.querySelector(".zk-gset"); if (d) d.open = true; }); await settle(p);
      ok(await noHScroll(ev), "graph with filter and display settings fits at 400 px");
      await go("page-" + id); await settle(p);
      ok(await noHScroll(ev), "note head with copy, ID, goal and source buttons fits at 400 px");
    }, { width: 400, dark });
  }

  /* W12N-PERF (row 23): 5,000 notes / 15,000 links (test/perf-data.js) in IndexedDB — the first [[ in a note opens fast and keys
     stay fast (round 9 measured 1.3–1.7 s to open and up to 1.7 s per key). */
  await T("W12N-PERF", async ({ p, ev, ok }) => {
    await addScript(p, "file://" + DATA);
    await ev(async () => { const d = PerfData.generate({ now: new Date(2026, 10, 16, 9, 0), tasks: 500, projects: 5, bigProject: 50, notes: 5000, links: 15000, pages: 100 }); const st = TrellisStorage.current; Object.values(d.projects).forEach(x => st.putProject(x)); Object.values(d.tasks).forEach(x => st.putTask(x)); Object.values(d.pages).forEach(x => st.putPage(x)); st.putSettings(Object.assign({}, S.settings, d.settings, { zk: { on: true, idStyle: "time", wordLimit: 500 } })); await st.flush(); await st.flush(); });
    await p.reload(); await ready(p, 120000); await p.addStyleTag({ content: "#alerts{display:none!important}" }); await settle(p);
    const now = () => ev(() => performance.now());
    // Budgets scale with the CPU slowness measured in this page right before and after the timings (test/perf-calib.js):
    // nominal on a quiet machine, so a real slowdown still fails, but a busy machine (parallel shards) is not failed for it.
    const slow0 = await PC.pageSlowness(p);
    const t0 = await ev(async () => { go("trash"); await new Promise(x => requestAnimationFrame(() => setTimeout(x, 0))); const t = performance.now(); go("zk"); await new Promise(x => requestAnimationFrame(() => setTimeout(x, 0))); return Math.round(performance.now() - t); });
    const sortT = await ev(async () => { const t = performance.now(); ZK.setCfg({ sort: "title" }); renderBody(); await new Promise(x => requestAnimationFrame(() => setTimeout(x, 0))); const ms = Math.round(performance.now() - t); ZK.setCfg({ sort: "" }); return ms; });
    const slowA = await PC.pageSlowness(p); const s1 = slow0.factor >= slowA.factor ? slow0 : slowA;
    ok(t0 < PC.budget(1000, s1).ms && sortT < PC.budget(1500, s1).ms, `slip-box list ${t0} ms, re-sorted by title in ${sortT} ms (budgets ${PC.budget(1000, s1).label}, ${PC.budget(1500, s1).label})`);
    const hub = await ev(() => { const ix = ZK.index(); let best = null, bn = -1; ix.inn.forEach((s, id) => { if (s.size > bn) { bn = s.size; best = id; } }); return best; });
    await ev(h => go("page-" + h), hub); await settle(p);
    const els = await p.$$(ED(hub)); await els[els.length - 1].click(); await p.keyboard.press("Control+End");
    const a0 = await now(); await p.keyboard.type(" [[", { delay: 40 }); await p.waitForSelector("#w11n-lp", { timeout: 5000 }); const open = Math.round((await now()) - a0) - 80;
    // per key: the best of two passes over the same five keys (type, erase, type again). Noise (a GC pause, another job
    // taking the CPU) only ever adds time, so one spike no longer fails the check, while a key that is slow every time
    // (the regression this guards) still does.
    const pass = async () => { const l = []; for (const ch of "habit") { const a = await now(); await p.keyboard.type(ch); await ev(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))); l.push(Math.round((await now()) - a)); } return l; };
    const lat1 = await pass(); const items = await ev(() => document.querySelectorAll("#w11n-lp .w11n-lp-i").length);
    for (let i = 0; i < 5; i++) await p.keyboard.press("Backspace");
    await p.waitForFunction(() => !!document.querySelector("#w11n-lp"), null, { timeout: 5000 });
    const lat2 = await pass(); const lat = lat1.map((x, i) => Math.min(x, lat2[i]));
    const slowB = await PC.pageSlowness(p); const s2 = slowA.factor >= slowB.factor ? slowA : slowB;
    ok(open < PC.budget(400, s2).ms && Math.max(...lat) < PC.budget(300, s2).ms && items > 1, `first [[ in a 5,000-note box opens in ${open} ms; per key ${lat.join(", ")} ms (best of ${lat1.join(", ")} / ${lat2.join(", ")}); ${items} items (budgets ${PC.budget(400, s2).label}, ${PC.budget(300, s2).label})`);
    ok(await ev(() => document.querySelectorAll("#side .afp-pnav").length < 200), "the sidebar page tree doesn't list the 5,000 notes: " + await ev(() => document.querySelectorAll("#side .afp-pnav").length));
  }, { pwa: true, zk: false });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
