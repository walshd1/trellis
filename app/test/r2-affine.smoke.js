/* Round-2 AFFiNE gaps (docs/benchmarks/FULL-AFFINE.md rows 92, 98, 89, 91, 65, 130, 121, 122, 126, 59, 64, 171, 40, 22, 170,
   102, 96, 9, 167, 164, 163, 151, 135, 85), ids R2F-xx. Real mouse and keyboard; R2F-03 publishes on the real sync server.
   The AI host is mocked with window.claude.use('sample').
   Run: node test/r2-affine.smoke.js */
"use strict";
const { harness, typeIn, newPage, body, TOKEN } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("r2-affine.smoke.js", { lazy: ["whiteboard"] }); // the whiteboard canvas is a Lazy group
const { T } = H;
const MOCK = () => {
  const ans = p => {
    const s = typeof p === "string" ? p : JSON.stringify(p);
    if (/nested bulleted outline/.test(s)) return "- Goals\n  - Ship it\n- Risks";
    if (/presentation slides/.test(s)) return "# Intro\n- one\n- two\n\n---\n\n# Next\n- three";
    if (/Summarise these whiteboard notes/.test(s)) return "- AI-SUMMARY";
    if (/sub-ideas/.test(s)) return "Alpha\nBeta\nGamma";
    if (/tidy Markdown bulleted list/.test(s)) return "- Apples\n- Pears";
    return "AI-OTHER";
  };
  const sample = async msgs => ({ text: ans(msgs) }); sample.text = async p => ans(p); sample.json = async p => ({ text: ans(p) });
  window.claude = Object.assign(window.claude || {}, { use: async n => (n === "sample" ? sample : null) });
};
const BOARD = [
  { id: "fr1", type: "frame", x: 0, y: 0, w: 600, h: 400, title: "Frame 1" },
  { id: "s1", type: "shape", kind: "rect", x: 40, y: 40, w: 140, h: 80, text: "Box" },
  { id: "k1", type: "sticky", x: 300, y: 60, w: 150, h: 120, text: "Apples" },
  { id: "k2", type: "sticky", x: 300, y: 220, w: 150, h: 120, text: "Pears" },
];
const board = (ev, els) => ev(els => { const b = AFP.create({ title: "Board", body: "" }); AFP.update(b.id, { mode: "edgeless", edgeless: els }); W9P.flush(); go("page-" + b.id); return b.id; }, els || BOARD);
const pick = (ev, ids) => ev(ids => { Edgeless.state.sel = new Set(ids); Edgeless._.onSelect(); Edgeless._.draw(); }, ids);
const menu = async (p, wait, act) => { await p.click("#viewBody .edg-insp [data-act=edg-menu]"); await wait(200); await p.click(`#viewBody .edg-menu [data-act="${act}"]`); await wait(500); };
const els = ev => ev(() => [...Edgeless.state.els.values()]);

H.run(async () => {
  /* R2F-01 (92, 98, 89, 91): tags on docs (Tags row, tag page, All docs filter and grouping, sidebar, folders), named saved
     views of All docs, and collections that mix rules with hand-picked docs. */
  await T("R2F-01", async ({ p, ev, ok, go }) => {
    const a = await newPage(p, "Trip plan", "Paris"); await settle(p);
    await p.fill(`#viewBody [data-dxo-tags="${a}"] .dxo-tagin`, "travel"); await p.press(`#viewBody [data-dxo-tags="${a}"] .dxo-tagin`, "Enter"); await settle(p);
    ok(await ev(id => JSON.stringify(AFP.get(id).tags) === '["travel"]', a), "a tag typed in the Tags row is set on the doc");
    const b = await ev(() => { const x = AFP.create({ title: "Packing list", body: "socks" }); AFP.update(x.id, { tags: ["travel", "home"] }); const y = AFP.create({ title: "Budget", body: "money" }); W9P.flush(); return { b: x.id, c: y.id }; });
    await go("docs"); await settle(p);
    await p.selectOption('#viewBody select[data-k="tag"]', "travel"); await settle(p);
    const ts = await ev(() => [...document.querySelectorAll("#viewBody .dxo-t")].map(x => x.textContent).sort());
    ok(JSON.stringify(ts) === '["Packing list","Trip plan"]', "All docs filters by tag: " + ts.join(","));
    await p.selectOption('#viewBody select[data-k="tag"]', ""); await p.selectOption('#viewBody select[data-k="group"]', "tag"); await settle(p);
    const gs = await ev(() => [...document.querySelectorAll("#viewBody .dxo-gh")].map(x => x.firstChild.textContent.trim()));
    ok(gs.includes("travel") && gs.includes("home") && gs.includes("No tags"), "group by tag: " + gs.join(","));
    // a named saved view
    await p.selectOption('#viewBody select[data-k="group"]', ""); await p.selectOption('#viewBody select[data-k="tag"]', "home"); await settle(p);
    await p.click('#viewBody [data-act="dxo-save-view"]'); await settle(p); await p.fill("#dxo-vname", "Home docs"); await p.press("#dxo-vname", "Enter"); await settle(p);
    await p.selectOption('#viewBody select[data-k="tag"]', ""); await settle(p);
    await p.click('#side .dxo-sv:has-text("Home docs")'); await settle(p);
    ok(JSON.stringify(await ev(() => [...document.querySelectorAll("#viewBody .dxo-t")].map(x => x.textContent))) === '["Packing list"]', "the saved view in the sidebar brings back its filter");
    // tag page from the sidebar, rename
    await p.click('#side [data-route="doctag-travel"]'); await settle(p);
    ok(/Trip plan/.test(await ev(() => document.querySelector("#viewBody").innerText)), "the tag page lists its docs");
    // folders hold tags
    const f = await ev(() => DXO.create("folder", "Work").id); await go("folder-" + f); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="dxo-addtag"]', "travel"); await settle(p);
    ok(await ev(f => DXO.members(f).some(m => m.kind === "tag" && m.label === "#travel"), f), "a folder holds the tag");
    // collection with a rule plus a hand-picked doc, one excluded
    const c = await ev(() => DXO.create("collection", "Trips").id); await go("coll-" + c); await settle(p);
    await p.click("#viewBody .dxo-rules summary"); await p.selectOption(`#viewBody select[data-act-change="dxo-rule"][data-k="tag"]`, "travel"); await settle(p);
    await ev(([c, id]) => DXO.add(c, id), [c, b.c]); await settle(p);
    let m = await ev(c => DXO.members(c).map(x => x.label).sort(), c);
    ok(JSON.stringify(m) === '["Budget","Packing list","Trip plan"]', "members = rule matches ∪ hand-picked: " + m.join(","));
    await go("coll-" + c); await settle(p);
    await p.click(`#viewBody [data-act="dxo-dropm"][data-m="${a}"]`); await settle(p);
    m = await ev(c => DXO.members(c).map(x => x.label).sort(), c);
    ok(JSON.stringify(m) === '["Budget","Packing list"]', "removing a rule match keeps it out: " + m.join(","));
  });

  /* R2F-02 (65): slash "Frame picture" puts a live picture of a board's frame in a page; it redraws when the board changes;
     a click opens the board at the frame. */
  await T("R2F-02", async ({ p, ev, ok, wait }) => {
    const bid = await ev(els => { const b = AFP.create({ title: "Spec board", body: "" }); AFP.update(b.id, { mode: "edgeless", edgeless: els }); return b.id; }, BOARD);
    const pid = await newPage(p, "Notes", "x"); await wait(400);
    await typeIn(p, pid, ["Enter", "/frame picture"]); await wait(300); await p.keyboard.press("Enter"); await wait(400);
    await p.click('#modalWrap [data-act="edg-fpic"]'); await wait(700);
    ok(new RegExp("\\[\\[frame:" + bid + "~fr1\\]\\]").test(await body(p, pid)), "the frame block is saved");
    const src1 = await ev(() => (document.querySelector("#viewBody .edg-fref img") || {}).src || "");
    ok(/^blob:/.test(src1) && /Frame 1/.test(await ev(() => document.querySelector("#viewBody .edg-fref figcaption").textContent)), "a picture with the frame title as caption");
    await ev(id => { const b = AFP.get(id); AFP.update(id, { edgeless: b.edgeless.map(e => (e.id === "s1" ? Object.assign({}, e, { text: "Changed" }) : e)) }); }, bid); await wait(500);
    const src2 = await ev(() => document.querySelector("#viewBody .edg-fref img").src);
    const svg2 = await ev(u => fetch(u).then(r => r.text()), src2);
    ok(src2 !== src1 && /Changed/.test(svg2), "it redraws when the board changes");
    await p.click("#viewBody .edg-fref-b"); await wait(800);
    ok(await ev(() => !!Edgeless.state && [...Edgeless.state.sel][0] === "fr1"), "a click opens the board at the frame");
  });

  /* R2F-03 (130): a whiteboard is shared from its own toolbar in Edgeless mode: the public page shows the board as a
     sanitised SVG picture under the strict CSP; the server refuses an SVG with anything active. */
  await T("R2F-03", async ({ p, ev, ok, wait, h }) => {
    await board(ev); await wait(800);
    await p.click('#viewBody .edg-top [data-act="dxp-open"]'); await wait(500);
    ok(await ev(() => !!document.querySelector('#modalWrap .dxp-mode [data-v^="board:"].on')), "the share dialog opens in Edgeless mode");
    await p.click('#modalWrap [data-act="dxp-publish"]'); await wait(1000);
    const url = await ev(() => (document.querySelector("#modalWrap .dxp-url") || {}).value || "");
    const r = await fetch(url); const html = await r.text(); const csp = r.headers.get("content-security-policy") || "";
    ok(r.status === 200 && /<div class="board"><img alt="Board" src="data:image\/svg\+xml;base64,/.test(html), "the public page shows the board picture");
    ok(!/<script/i.test(html) && !/<svg/i.test(html) && /default-src 'none'/.test(csp) && /img-src data:/.test(csp) && /sandbox/.test(csp), "no script, no inline SVG markup, strict CSP");
    const bad = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString("base64");
    const r2 = await fetch(h.base + "/v1/publish", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ kind: "page", ref: "board:x", title: "Bad", doc: { md: "", images: {}, board: bad } }) });
    const ev2 = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>').toString("base64");
    const r3 = await fetch(h.base + "/v1/publish", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ kind: "page", ref: "board:y", title: "Bad", doc: { md: "", images: {}, board: ev2 } }) });
    ok(r2.status === 400 && r3.status === 400, "the server refuses scripts and external pictures in a board: " + r2.status + "," + r3.status);
  }, { server: true, clock: false });

  /* R2F-04 (121, 122, 126): AI mind map and AI slides on a whiteboard; AI actions on the canvas. */
  await T("R2F-04", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Plan", "Launch plan"); await wait(400);
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxa-mind"]'); await wait(200);
    await p.click('#modalWrap [data-act="dxa-mind-go"][data-k="board"]'); await wait(1500);
    let L = await els(ev);
    ok(L.some(e => e.type === "mindmap" && e.text === "Plan") && L.filter(e => e.type === "mmnode").map(e => e.text).sort().join() === "Goals,Risks,Ship it", "the mind map lands on a new whiteboard: " + L.map(e => e.text).join(","));
    await ev(id => go("page-" + id), pid); await wait(400);
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxa-slides-board"]'); await wait(1500);
    L = await els(ev);
    ok(L.filter(e => e.type === "frame").map(e => e.title).join() === "Intro,Next" && L.some(e => e.type === "text" && /• one/.test(e.text)), "slides become one frame per slide on a whiteboard");
    // canvas AI
    await board(ev); await wait(800);
    await pick(ev, ["k1", "k2"]); await menu(p, wait, "edg-ai-sum"); await wait(400);
    ok((await els(ev)).some(e => e.type === "sticky" && /AI-SUMMARY/.test(e.text)), "Ask AI: summarise adds a sticky");
    await pick(ev, ["k1", "k2"]); await menu(p, wait, "edg-ai-list"); await wait(400);
    ok((await els(ev)).some(e => e.type === "note" && /- Apples\n- Pears/.test(e.md)), "stickies become a list");
    const mm = await ev(() => { const R = Edgeless._; const r = R.mindCreate(R.viewCentre(), { text: "Idea", children: [] }); return r.id; }); await wait(300);
    await pick(ev, [mm]); await menu(p, wait, "edg-ai-expand"); await wait(400);
    ok((await els(ev)).filter(e => e.type === "mmnode" && e.parent === mm).map(e => e.text).join() === "Alpha,Beta,Gamma", "Ask AI: expand adds child ideas");
  }, { init: MOCK });

  /* R2F-05 (59, 64, 171): split a note and number notes in page order; a web embed on the canvas loads only after a click,
     sandboxed; quick-connect arrows add a connected copy (click) or draw a connector (drag). */
  await T("R2F-05", async ({ p, ev, ok, wait }) => {
    await board(ev, BOARD.concat([{ id: "n1", type: "note", x: 700, y: 0, w: 300, h: 200, md: "One\n\nTwo\n\nThree" }])); await settle(p);
    await pick(ev, ["n1"]); await menu(p, wait, "edg-split"); await p.click('#modalWrap [data-act="edg-split-at"][data-v="2"]'); await settle(p);
    let L = await els(ev); const notes = L.filter(e => e.type === "note");
    ok(notes.length === 2 && notes.some(n => n.md === "One\n\nTwo") && notes.some(n => n.md === "Three"), "split at the third block makes two notes");
    await p.click('#viewBody [data-act="edg-po-tg"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .edg-po").length === 2), "Page order shows numbers on the notes");
    const second = notes.find(n => n.md === "Three").id; await pick(ev, [second]); await menu(p, wait, "edg-po-up");
    ok(await ev(id => Edgeless.state.els.get(id).po === 1, second), "a note moves earlier in page order");
    // web embed
    await p.click('#viewBody [data-act="edg-web"]'); await settle(p); await p.fill("#edg-web-u", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"); await p.press("#edg-web-u", "Enter"); await settle(p);
    ok((await els(ev)).some(e => e.type === "embed" && /youtube/.test(e.url)) && await ev(() => !document.querySelector("#viewBody .edg-web iframe")), "a web embed card; nothing loads before a click");
    await p.click("#viewBody .edg-web .dxe-load"); await settle(p);
    ok(await ev(() => { const f = document.querySelector("#viewBody .edg-web iframe"); return !!f && /youtube-nocookie/.test(f.src) && !/allow-same-origin/.test(f.getAttribute("sandbox")); }), "after a click the player loads, sandboxed");
    await p.click('#viewBody [data-act="edg-web"]'); await settle(p); await p.fill("#edg-web-u", "https://evil.example/page"); await p.press("#edg-web-u", "Enter"); await settle(p);
    ok(!(await els(ev)).some(e => e.url === "https://evil.example/page"), "an address off the allow-list is refused");
    await ev(() => { closeModal(); const R = Edgeless._; const ids = [...Edgeless.state.els.values()].filter(e => e.type === "embed").map(e => e.id); ids.forEach(id => Edgeless.state.els.delete(id)); R.commit("clear"); R.draw(); }); // out of the way
    // quick connect: click
    await pick(ev, ["s1"]); await settle(p);
    const n0 = (await els(ev)).length;
    await p.click('#viewBody .edg-qc [data-qc="r"]'); await settle(p);
    L = await els(ev); const copy = L.find(e => e.type === "shape" && e.id !== "s1"); const conn = L.find(e => e.type === "connector" && e.from && e.from.id === "s1");
    ok(L.length === n0 + 2 && copy && copy.x > 40 + 140 && conn && conn.to.id === copy.id, "clicking → adds a connected copy to the right");
    // quick connect: drag to the sticky
    await pick(ev, ["s1"]); await settle(p);
    const from = await p.$eval('#viewBody .edg-qc [data-qc="b"]', b => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const to = await ev(() => { const R = Edgeless._; const g = R.box("k2"); return R.toScreen(g.x + g.w / 2, g.y + g.h / 2); });
    const sv = await ev(() => { const r = Edgeless.state.svg.getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move(sv.x + to.x, sv.y + to.y, { steps: 8 }); await p.mouse.up(); await settle(p);
    ok((await els(ev)).some(e => e.type === "connector" && e.from && e.from.id === "s1" && e.to && e.to.id === "k2"), "dragging ↓ to the sticky draws a connector to it");
  }, { width: 1400 });

  /* R2F-06 (40, 22, 170): Ctrl+click peek view, editable synced doc, linked-doc view switch. */
  await T("R2F-06", async ({ p, ev, ok }) => {
    const tgt = await ev(() => { const t = AFP.create({ title: "Target", body: "Original text" }); W9P.flush(); return t.id; });
    const pid = await newPage(p, "Host", `See [[page:${tgt}|Target]] here.\n\n![[Target]]`); await settle(p);
    await p.keyboard.down("Control"); await p.click("#viewBody .afp-mention[data-route='page-" + tgt + "']"); await p.keyboard.up("Control"); await settle(p);
    ok(await ev(() => !!document.querySelector("#modalWrap .dxr-peek .afe-ed")), "Ctrl+click opens the doc in a peek view with its editor");
    await p.click("#modalWrap .dxr-peek .afe-ed"); await p.keyboard.press("Control+End"); await p.keyboard.type(" plus peek", { delay: 10 }); await settle(p);
    ok(/plus peek/.test(await ev(id => AFP.get(id).body, tgt)), "editing in the peek view writes the doc");
    await p.click('#modalWrap [data-act="close-modal"]'); await settle(p);
    // synced doc
    await ev(id => go("page-" + id), pid); await settle(p);
    await p.click("#viewBody .w11n-embed .dxr-sync"); await settle(p);
    await p.click("#viewBody .w11n-embed .dxr-synced .afe-ed"); await p.keyboard.press("Control+End"); await p.keyboard.type(" synced", { delay: 10 }); await settle(p);
    ok(/synced/.test(await ev(id => AFP.get(id).body, tgt)), "editing inside the embed writes the source page");
    await p.click("#viewBody .w11n-embed .dxr-sync"); await settle(p);
    // view switch: inline → card
    await ev(id => go("page-" + id), pid); await settle(p);
    await p.hover("#viewBody .afp-mention[data-route='page-" + tgt + "']"); await settle(p);
    await p.click('#dxr-lvs [data-act="dxr-lv"][data-v="card"]'); await settle(p);
    const b = await body(p, pid);
    ok(new RegExp("^\\[\\[page:" + tgt + "\\|Target\\]\\]$", "m").test(b) && /See\s+here\./.test(b), "the mention becomes a card on its own line: " + JSON.stringify(b));
  });

  /* R2F-07 (102, 96, 9, 167, 164, 163): Info under the title, journal activity, code line numbers / wrap, editor defaults,
     customise theme. */
  await T("R2F-07", async ({ p, ev, ok, wait, go }) => {
    const other = await ev(() => { const x = AFP.create({ title: "Other", body: "x" }); W9P.flush(); return x.id; });
    const pid = await newPage(p, "Infoed", `Three little words [[page:${other}|Other]]`); await wait(400);
    await p.click("#viewBody .dxr-info summary"); await wait(200);
    const info = await ev(() => document.querySelector("#viewBody .dxr-info").innerText);
    ok(/Words\s*3/.test(info) && /Links to\s*1/.test(info) && /Created/.test(info), "Info shows created, words and links: " + info.replace(/\s+/g, " "));
    await ev(() => W11N.openToday()); await wait(700);
    ok(/Created this day[\s\S]*Infoed/.test(await ev(() => document.querySelector("#viewBody .dxr-journal").innerText)), "the journal lists the docs created that day");
    // editor defaults
    await go("settings/appearance"); await wait(400);
    await p.selectOption('#viewBody select[data-k="codeLang"]', "python"); await p.check('#viewBody input[data-k="codeLn"]'); await p.selectOption('#viewBody select[data-k="pageFull"]', "1"); await wait(200);
    const pc = await newPage(p, "Code", ""); await wait(400);
    ok(await ev(id => AFP.get(id).full === true, pc), "new pages take the default width");
    await typeIn(p, pc, ["```", "Enter"]); await p.keyboard.type("a = 1", { delay: 10 }); await p.keyboard.press("Enter"); await p.keyboard.type("b = 2", { delay: 10 }); await wait(700);
    ok(await ev(() => document.querySelector("#viewBody .afe-code").dataset.lang === "python"), "a new code block uses the default language");
    ok(await ev(() => (document.querySelector("#viewBody .afe-code .dxr-gut") || {}).textContent === "1\n2"), "line numbers by default");
    ok(!/\b1\n2\b/.test(await body(p, pc)), "the numbers are not saved in the text");
    await p.click('#viewBody .afe-code [data-act="dxr-code"][data-v="wrap"]'); await wait(200);
    ok(await ev(() => document.querySelector("#viewBody .afe-code").classList.contains("dxr-wrap")), "the wrap toggle wraps long lines");
    // customise theme
    await go("settings/appearance"); await wait(400);
    await p.$eval('#viewBody input[data-act-change="afa-cc"][data-m="light"][data-k="accent"]', el => { el.value = "#ff0000"; el.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(200);
    ok(await ev(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase() === "#ff0000"), "a colour picker changes the theme at once");
    await p.click('#viewBody [data-act="afa-cc-reset"]'); await wait(200);
    ok(await ev(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase() !== "#ff0000"), "Reset colours goes back");
  });

  /* R2F-08 (151): comments and mentions on docs arrive in the one notifications inbox; opening one opens the page. */
  await T("R2F-08", async ({ p, ev, ok, go }) => {
    const pid = await ev(() => { S.settings.myName = "Ada"; saveSettings(); const x = AFP.create({ title: "Spec", body: "x" }); W9P.flush(); return x.id; });
    await ev(id => document.dispatchEvent(new CustomEvent("trellis:notify", { detail: { kind: "mention", source: "page-comment", pageId: id, commentId: "c1", threadId: "c1", text: "@Ada look", people: ["Ada"], by: "Sam", at: Date.now(), local: false } })), pid);
    await go("inbox-notifications"); await settle(p);
    ok(/Spec[\s\S]*Sam mentioned you: @Ada look/.test(await ev(() => document.querySelector("#viewBody").innerText)), "the mention is listed in the inbox");
    await p.click('#viewBody [data-act="plw-n-open"]'); await settle(p);
    ok(await ev(id => location.hash === "#page-" + id, pid), "opening it opens the page");
  });

  /* R2F-09 (135): More → Export as PNG draws the page at 2× and saves one PNG. */
  await T("R2F-09", async ({ p, ev, ok }) => {
    await newPage(p, "Picture me", "# Heading\n\nSome text\n\n- one\n- two\n\n```\ncode\n```"); await settle(p);
    await ev(() => { DX.saved = []; });
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p); await p.click('#modalWrap [data-act="dxr-png"]'); await settle(p);
    await p.waitForFunction(() => (DX.saved || []).length > 0 && DXR.lastPng, null, { timeout: 15000 }).catch(() => {}); // the PNG is encoded off the click's task: wait for the save, the check below reports what arrived
    const s = await ev(() => (DX.saved || []).map(x => [x.filename, x.type]));
    const png = await ev(() => DXR.lastPng);
    ok(s.some(x => x[0] === "Picture me.png" && x[1] === "image/png") && png && png.w === 1600 && png.h > 400, "a 2× PNG of the page is saved: " + JSON.stringify(png) + " " + JSON.stringify(s));
  });

  /* R2F-10 (85): selected list blocks → "Turn into database": a project with one row per item (done kept), shown in place. */
  await T("R2F-10", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Groceries", "Intro\n\n- [ ] Milk\n- [x] Bread\n- [ ] Eggs"); await settle(p);
    await p.locator("#viewBody .afe-ed > ul").first().click(); await p.keyboard.press("Escape"); await settle(p);
    await p.click('#dxk-btb [data-bx="db"]'); await settle(p);
    const r = await ev(() => { const id = DXK.lastDb; const ts = Object.values(S.tasks).filter(t => t.projectId === id); return { name: (S.projects[id] || {}).name, ts: ts.map(t => t.title + ":" + (t.status === "done")).sort() }; });
    ok(r.name === "Groceries list" && r.ts.join() === "Bread:true,Eggs:false,Milk:false", "a database with one row per item: " + JSON.stringify(r));
    ok(/\[\[view:project:/.test(await body(p, pid)) && !/Milk/.test(await body(p, pid)), "the list is replaced by a linked view of it");
  });
});
