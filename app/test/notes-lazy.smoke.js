/* Deferred-items wave, package d-notes (ids DN-xx): the notes editor stack moved out of start-up, checked on FIRST USE (no
   Lazy.loadAll, no preloaded group, idle loading held back so nothing arrives on its own), and the block-selection align undo.
   DN-01 nothing moved is loaded at start-up; opening a page loads the editor group; [[ opens the wiki-link picker and links
   DN-02 a code block gets its line-number / wrap / HTML preview buttons; Settings → Editor is there at start-up
   DN-03 docs views: an embedded page gets Edit (synced doc), Info sits in the header, Ctrl+click on a link chip opens the peek
   DN-04 citations on first use: the bibliography page loads them, a pasted reference cites as a chip with References, [@
         autocompletes, the CSL styles (IEEE, Harvard) are registered, the office export finds citedDoc
   DN-05 citations at boot: with references in the bibliography, a page opened by its address draws its chips without a click
   DN-06 slip-box tools on first use: a note's head has Copy ID / Copy link / Change ID, # autocompletes tags
   DN-07 the slash menu keeps its moved items in their old order (Property after the start-up items before it)
   DN-08 (FULL-ANYTYPE round-10 bug) select two blocks (Esc, Shift+↓), Align centre, Ctrl+Z: the alignment is undone at once;
         Ctrl+Shift+Z puts it back
   Run: NODE_PATH=<repo>/node_modules node app/test/notes-lazy.smoke.js   (ONLY=DN-01,… runs some) */
"use strict";
const { harness, typeIn, body, newPage, ED } = require("./docs-lib");
const { bundled } = require("./browser-lib.js");
const { settle } = require("./wait-lib.js");
const H = harness("notes-lazy.smoke.js", { preload: false });
const { T } = H;
/* first use: the browser's idle callbacks are held back, so "idle" Lazy groups only load when something asks for them */
const NOIDLE = () => { Object.defineProperty(window, "requestIdleCallback", { value: () => 0, writable: false, configurable: false }); }; // (the test clock would run a timer-based one)
const BIB = "@book{clear2018, author={Clear, James}, title={Atomic Habits}, year={2018}}\n@book{ahrens2017, author={Ahrens, Sönke}, title={How to Take Smart Notes}, publisher={CreateSpace}, year={2017}}";

H.run(async () => {
  await T("DN-01", async ({ p, ok, ev }) => {
    const st = await ev(() => ({ ed: Lazy.loaded("editor"), cite: Lazy.loaded("cite"), wl: typeof W11N.linkify, sel: typeof DXK.selKey, dv: typeof DocsViews.peek, zt: typeof W12N.changeId, csl: typeof W12N.csl, cs: typeof W11S.refsLayer }));
    ok(!st.ed && !st.cite && st.wl === "undefined" && st.sel === "undefined" && st.dv === "undefined" && st.zt === "undefined" && st.csl === "undefined" && st.cs === "undefined", "nothing moved is loaded at start-up: " + JSON.stringify(st));
    ok(await ev(() => ["js/notes/wikilinks.js", "js/notes/citations.js", "js/notes/csl.js", "js/notes/docs-views.js", "js/notes/docs-code-blocks.js", "js/notes/zettel-note-tools.js", "js/notes/docs-blocksel.js"].every(f => !document.querySelector(`script[src="${f}"]`))), "and none of their scripts is on the page");
    await ev(() => AFP.create({ title: "Target note", body: "x" }));
    const pid = await newPage(p, "Linker", "Start");
    await p.waitForSelector(ED(pid), { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("editor") && typeof W11N.linkify === "function"), "opening a page loaded the editor group (wiki links included)");
    await typeIn(p, pid, ["Enter", "see [[Targ"]);
    ok(await ev(() => !!document.querySelector("#w11n-lp") && W11N.picker.open), "typing [[ opens the picker: " + JSON.stringify(await ev(() => W11N.picker)));
    await p.keyboard.press("Enter"); await settle(p);
    const b = await body(p, pid);
    ok(/\[\[(Target note|page:[A-Za-z0-9_-]+\|Target note)\]\]/.test(b), "Enter inserts the link: " + JSON.stringify(b));
  }, { init: NOIDLE });

  await T("DN-02", async ({ p, ok, ev }) => {
    ok(await ev(() => SETTINGS_SECTIONS.some(s => s.id === "dxr-editor") && typeof ACT["dxr-set"] === "function" && !Lazy.loaded("editor")), "Settings → Editor and its control are there at start-up");
    const pid = await newPage(p, "Code", "Intro\n\n```html\n<b>hi</b>\n```");
    await p.waitForSelector(ED(pid), { timeout: 10000 }); await settle(p);
    // the buttons come once js/notes/docs-code-blocks.js (Lazy group "editor") has run its first decoration (a timer after
    // its load, or the next redraw), which can land after the block itself is on screen
    await p.waitForSelector("#viewBody .afe-code .dxr-cbtn", { timeout: 10000 }).catch(() => {});
    const btns = await ev(() => [...document.querySelectorAll("#viewBody .afe-code .dxr-cbtn")].map(b => b.dataset.v || b.dataset.act));
    ok(btns.includes("ln") && btns.includes("wrap") && btns.includes("dxr-code-pv"), "the code block has line numbers, wrap and preview: " + JSON.stringify(btns));
    await p.click("#viewBody .afe-code .dxr-pvbtn"); await settle(p);
    ok(await ev(() => { const f = document.querySelector("#viewBody .afe-code > iframe.dxr-pv"); return !!f && f.getAttribute("sandbox") === ""; }), "the HTML preview opens in a sandboxed frame");
    await p.click('#viewBody .afe-code .dxr-cbtn[data-v="ln"]'); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .afe-code.dxr-ln > .dxr-gut")), "line numbers show");
  }, { init: NOIDLE });

  await T("DN-03", async ({ p, ok, ev, wait }) => {
    await ev(() => AFP.create({ title: "Source doc", body: "Embedded text" }));
    const pid = await newPage(p, "Hub", "Intro\n\n![[Source doc]]\n\nSee [[Source doc]].");
    await p.waitForSelector(ED(pid), { timeout: 10000 }); await wait(600);
    ok(await ev(() => !!document.querySelector("#viewBody .w11n-embed .dxr-sync")), "the embedded page has Edit (synced doc)");
    ok(await ev(() => !!document.querySelector("#viewBody .dxr-info")), "Info sits in the page header");
    await p.click("#viewBody .w11n-embed .dxr-sync"); await wait(400);
    ok(await ev(() => !!document.querySelector("#viewBody .dxr-synced .afe-ed")), "Edit mounts an editor of the embedded page");
    await p.click("#viewBody .afp-seg .w11n-link", { modifiers: ["Control"] }); await wait(500);
    ok(await ev(() => !!document.querySelector("#modalWrap .dxr-peek") && DocsR2.peeked && AFP.get(DocsR2.peeked).title === "Source doc"), "Ctrl+click on the link opens the peek");
  }, { init: NOIDLE });

  await T("DN-04", async ({ p, ok, ev }) => {
    ok(await ev(() => !Lazy.loaded("cite") && SETTINGS_SECTIONS.some(s => s.id === "w11s") && SETTINGS_SECTIONS.some(s => s.id === "w12n-csl")), "citations not loaded; both Settings sections listed");
    await ev(() => go("w11s-bib")); await p.waitForSelector(".w11s-paste summary", { timeout: 10000 });
    await p.click(".w11s-paste summary"); await p.fill("#w11s-bibtext", BIB); await p.click('[data-act="w11s-bibpaste"]'); await settle(p);
    ok(await ev(() => Object.keys(S.settings.w11sBib || {}).sort().join() === "ahrens2017,clear2018"), "the bibliography page loads citations and imports the references");
    ok(await ev(() => !!(W11Bib.ext.ieee && W11Bib.ext.harvard) && typeof W12N.citedDoc === "function"), "IEEE and Harvard are registered, the export helpers are there");
    const pid = await newPage(p, "Cites", "Habits compound [@clear2018].");
    await p.waitForSelector(ED(pid), { timeout: 10000 }); await settle(p);
    ok(await ev(() => (document.querySelector("#viewBody .w11s-cite") || {}).textContent === "(Clear 2018)"), "the citation is a chip: " + await ev(() => (document.querySelector("#viewBody .w11s-cite") || {}).textContent));
    ok(await ev(() => /Atomic Habits/.test((document.querySelector("#viewBody .w11s-refs") || {}).textContent || "")), "the References section is under the page");
    await typeIn(p, pid, ["Enter", "See [@ahr"]); await settle(p);
    ok(await ev(() => !!document.querySelector(".w11s-ac") && /ahrens2017/.test(document.querySelector(".w11s-ac").textContent)), "[@ autocompletes the reference");
    await p.keyboard.press("Enter"); await settle(p);
    ok(/\[@ahrens2017\]/.test(await body(p, pid)), "Enter inserts it");
    ok(await ev(() => Lazy.list().find(g => g.id === "office").needs.includes("cite") && Lazy.list().find(g => g.id === "zettelkasten").needs.includes("cite")), "the office and slip-box groups need citations (W12N.citedDoc)");
  }, { init: NOIDLE });

  await T("DN-05", async ({ p, ok, ev }) => {
    ok(await ev(() => !Lazy.loaded("cite") && typeof Citations === "undefined"), "without references no citation code is loaded at start-up");
    const pid = await ev(async bib => { await W11S.importText(bib); const pg = AFP.create({ title: "Boot cites", body: "Read [@ahrens2017]." }); W9P.flush(); return pg.id; }, BIB);
    ok(await ev(() => Lazy.loaded("cite") && Object.keys(S.settings.w11sBib).length === 2), "an import loads the group, then saves the references");
    await settle(p); await ev(pid => { location.hash = "page-" + pid; }, pid); await settle(p);
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
    await p.waitForSelector("#viewBody .w11s-cite", { timeout: 15000 });
    ok(await ev(() => Lazy.loaded("cite") && document.querySelector("#viewBody .w11s-cite").textContent === "(Ahrens 2017)"), "with references the group loads at boot and the page draws its chip");
    ok(await ev(() => /How to Take Smart Notes/.test((document.querySelector("#viewBody .w11s-refs") || {}).textContent || "")), "and its References");
  }, { init: NOIDLE });

  /* DN-05b: the first references arrive after the start (a sync) while a page that cites them is open: its chips and
     References appear once the citation code is in, with no other redraw. */
  await T("DN-05b", async ({ p, ok, ev }) => {
    const src = bundled("js/notes/citations-core.js"); let release = null; const held = new Promise(r => { release = r; });
    await p.route(u => u.pathname.endsWith("/" + src), async r => { await held; await r.continue(); });
    const pid = await ev(() => { S.settings.w11sBib = { ahrens2017: { id: "ahrens2017", type: "book", title: "How to Take Smart Notes", author: [{ family: "Ahrens", given: "Sönke" }], issued: { "date-parts": [[2017]] } } }; saveSettings(); const pg = AFP.create({ title: "Late cites", body: "Read [@ahrens2017]." }); W9P.flush(); return pg.id; });
    await ev(pid => go("page-" + pid), pid); await p.waitForFunction(() => /Read/.test(document.querySelector("#viewBody").innerText));
    ok(await ev(() => !Lazy.loaded("cite") && !document.querySelector("#viewBody .w11s-refs")), "the page is drawn while the citation code is held back");
    release();
    ok(await p.waitForSelector("#viewBody .w11s-refs", { timeout: 15000 }).then(() => true, () => false) && await ev(() => !!document.querySelector("#viewBody .w11s-cite")), "the chip and References appear once it is in");
  }, { init: NOIDLE });

  await T("DN-06", async ({ p, ok, ev }) => {
    const pid = await ev(() => { ZK.setCfg({ on: true }); ZK.test.popDelay = 0; ZK.createNote({ title: "Tagged", type: "permanent", body: "#gardening is fun" }); const n = ZK.createNote({ title: "Fresh note", type: "permanent", body: "words" }); W9P.flush(); go("page-" + n.id); return n.id; });
    ok(await ev(() => typeof W12N.changeId === "undefined" || Lazy.loaded("editor")), "the note tools come with the editor group");
    await p.waitForSelector(ED(pid), { timeout: 10000 }); await settle(p);
    const acts = await ev(() => [...document.querySelectorAll("#viewBody .w12n-idtools [data-act]")].map(b => b.dataset.act));
    ok(acts.includes("w12n-copy-id") && acts.includes("w12n-copy-link") && acts.includes("w12n-edit-id"), "the note head has Copy ID, Copy link and Change ID: " + acts);
    await typeIn(p, pid, ["Enter", "about #gard"]); await settle(p);
    ok(await ev(() => W12N.tagPop && W12N.tagPop.open), "# autocompletes the slip-box tags: " + JSON.stringify(await ev(() => W12N.tagPop)));
  }, { init: NOIDLE });

  await T("DN-07", async ({ p, ok, ev }) => {
    const pid = await newPage(p, "Slash", "Start");
    await typeIn(p, pid, ["Enter", "/"]); await settle(p);
    const items = await ev(() => [...document.querySelectorAll(".afe-m-slash .afe-mi")].map(b => b.textContent.trim()));
    const iP = items.findIndex(t => /Property/.test(t)), iC = items.findIndex(t => /Chart/.test(t));
    ok(iP >= 0 && iC >= 0 && iC < iP, "the slash menu lists Property (registered at start-up) after the start-up items before it: " + JSON.stringify([iC, iP]));
    await p.keyboard.type("code", { delay: 20 }); await settle(p); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .afp-seg .afe-code")), "a code block is inserted from the slash menu");
  }, { init: NOIDLE });

  await T("DN-08", async ({ p, ok, ev }) => {
    const pid = await newPage(p, "Blocks", "Alpha\n\nBeta\n\nGamma");
    await p.waitForSelector(ED(pid), { timeout: 10000 }); await settle(p);
    const b0 = await body(p, pid);
    await p.click(`${ED(pid)} p >> nth=0`); await settle(p);
    await p.keyboard.press("Escape"); await p.keyboard.press("Shift+ArrowDown"); await settle(p);
    ok(await ev(() => DXK.sel().length === 2), "Esc, Shift+↓ selects two blocks");
    await p.click('#dxk-btb [data-bx="al-center"]'); await settle(p);
    const b1 = await body(p, pid);
    ok(b1 !== b0 && (b1.match(/align:center/g) || []).length === 2, "Align centre aligns both: " + JSON.stringify(b1));
    await p.keyboard.press("Control+z"); await settle(p);
    const b2 = await body(p, pid);
    ok(b2 === b0, "the first Ctrl+Z undoes the alignment: " + JSON.stringify(b2));
    ok(await ev(() => !document.querySelector("#viewBody .dxk-bsel") && !document.getElementById("dxk-btb")), "the block selection ended");
    await p.keyboard.press("Control+Shift+z"); await settle(p);
    ok((await body(p, pid)) === b1, "Ctrl+Shift+Z puts it back");
    await p.keyboard.press("Control+z"); await settle(p);
    ok((await body(p, pid)) === b0, "and Ctrl+Z takes it back again");
  }, { init: NOIDLE });
});
