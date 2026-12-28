/* Embeds, link cards and diagrams (js/notes/docs-embeds.js, js/notes/drawing-editor.js + the editor registries in js/notes/editor.js), ids DXE-xx, cited in
   docs/benchmarks/FULL-AFFINE.md (18, 19, 20) and FULL-ANYTYPE.md (49, 50). Real keyboard (slash menu) and mouse (drawing).
   Run: node app/test/docs-embeds.smoke.js */
"use strict";
const { harness, typeIn, body, newPage, ED } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("docs-embeds.smoke.js");
const { T } = H;
const slash = async (p, pid, q) => { await typeIn(p, pid, ["Enter", "/" + q]); await p.waitForTimeout(250); await p.keyboard.press("Enter"); await p.waitForTimeout(300); };

H.run(async () => {
  /* DXE-01: slash → Embed → a YouTube address: a click-to-load block (no frame, nothing loaded); Load makes a sandboxed frame
     (no allow-same-origin) of the privacy-enhanced player that the DOM safety net keeps; a raw iframe is still removed; pasting
     a Vimeo address on an empty line embeds it. */
  await T("DXE-01", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Media", "Intro");
    await slash(p, pid, "embed");
    await p.fill("#dxe-url", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"); await p.keyboard.press("Enter"); await wait(400);
    ok(/\[YouTube\]\(https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ "embed"\)/.test(await body(p, pid)), "the page keeps a readable Markdown link marked as an embed");
    ok(await ev(() => !!document.querySelector(".dxe-embed .dxe-load") && !document.querySelector(".dxe-embed iframe")), "nothing loads until a click");
    await p.click(".dxe-embed .dxe-load"); await wait(300);
    const f = await ev(() => { const fr = document.querySelector(".dxe-embed iframe"); return fr && { src: fr.src, sb: fr.getAttribute("sandbox"), ref: fr.getAttribute("referrerpolicy") }; });
    ok(f && f.src === "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" && /allow-scripts/.test(f.sb) && !/allow-same-origin/.test(f.sb) && f.ref === "no-referrer", "Load makes a sandboxed frame without allow-same-origin: " + JSON.stringify(f));
    ok(await ev(() => { W11X.scrub(document.querySelector(".dxe-embed")); return !!document.querySelector(".dxe-embed iframe"); }), "the safety net keeps the vouched frame");
    ok(await ev(async () => { const d = document.createElement("div"); d.innerHTML = '<iframe class="dxe-frame" src="https://evil.example/x" data-dxe-src="https://evil.example/x" sandbox="allow-scripts"></iframe><iframe src="https://www.youtube-nocookie.com/embed/x"></iframe>'; document.body.appendChild(d); await new Promise(r => setTimeout(r, 50)); const n = d.querySelectorAll("iframe").length; d.remove(); return n === 0; }), "any other iframe is still removed");
    // the caret goes to the end of the text by script: a click in the middle of the editor (typeIn) can land on the loaded
    // frame, which takes the focus, and Enter then makes no line (it did once the header gained one more chip)
    await ev(() => { const ed = [...document.querySelectorAll("#viewBody .afp-seg .afe-ed[contenteditable=true]")].pop(); ed.focus(); const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await p.keyboard.press("Enter");
    // paste where the caret is, once it is on the new empty line (the editor redraws after the frame loads: the last editable
    // element is not always the one holding the caret), and wait for the page to store the embed
    const caretLine = () => { const s = getSelection(); let n = s && s.rangeCount ? s.getRangeAt(0).startContainer : null; const ed = n && (n.nodeType === 1 ? n : n.parentElement).closest("#viewBody .afp-seg .afe-ed[contenteditable=true]"); while (n && ed && n.parentElement !== ed) n = n.parentElement; return ed && n && n.tagName === "P" && !n.textContent.trim() ? { ed, n } : null; };
    await p.waitForFunction(`(${caretLine})()`, null, { timeout: 5000 }).catch(() => {});
    await ev(`(() => { const c = (${caretLine})(); const ed = c ? c.n : [...document.querySelectorAll("#viewBody .afp-seg [contenteditable=true]")].pop(); const dt = new DataTransfer(); dt.setData("text/plain", "https://vimeo.com/76979871"); ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await p.waitForFunction(id => { if (window.W9P && W9P.flush) W9P.flush(); return /\(https:\/\/vimeo\.com\/76979871 "embed"\)/.test(AFP.get(id).body); }, pid, { timeout: 5000 }).catch(() => {});
    ok(/\(https:\/\/vimeo\.com\/76979871 "embed"\)/.test(await body(p, pid)), "pasting a Vimeo address on an empty line embeds it");
  });

  /* DXE-02: providers and the allow-list: maps, Figma, Spotify, CodePen, GitHub cards; anything else is a card. */
  await T("DXE-02", async ({ ev, ok }) => {
    const r = await ev(() => ["https://www.openstreetmap.org/#map=15/52.5200/13.4050", "https://www.google.com/maps/@40.7128,-74.0060,12z", "https://www.figma.com/design/AbCdEfGhIjKlMn/My-file", "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", "https://codepen.io/someone/pen/abcDEF", "https://github.com/octo/hello/issues/12", "https://gist.github.com/octo/abc123", "https://docs.google.com/document/d/x/preview", "https://evil.example/embed"].map(u => { const x = DXE.providerOf(u); return x ? x.name + "|" + (x.src || (x.gh ? x.gh.kind + x.gh.num : "")) : null; }));
    ok(/^OpenStreetMap\|https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=/.test(r[0]) && /^Google Maps\|https:\/\/maps\.google\.com\/maps\?q=40\.7128,-74\.0060&z=12&output=embed$/.test(r[1]), "maps: " + r.slice(0, 2).join(" ; "));
    ok(/^Figma\|https:\/\/www\.figma\.com\/embed\?/.test(r[2]) && /^Spotify\|https:\/\/open\.spotify\.com\/embed\/track\//.test(r[3]) && /^CodePen\|https:\/\/codepen\.io\/someone\/embed\/abcDEF/.test(r[4]), "Figma, Spotify, CodePen players");
    ok(r[5] === "GitHub|issues12" && /^GitHub/.test(r[6]) && /^docs\.google\.com\|/.test(r[7]) && r[8] === null, "GitHub cards, allow-listed generic frames, nothing for other sites: " + r.slice(5).join(" ; "));
    const card = await ev(() => { const d = document.createElement("div"); d.innerHTML = AFE.renderHTML('[Hello](https://github.com/octo/hello "embed")'); return d.querySelector(".dxe-gh") && d.textContent; });
    ok(/octo\/hello|Hello/.test(card) && /Repository/.test(card), "a GitHub repository renders as a card: " + card);
  });

  /* DXE-03: Graphviz from the slash menu draws nodes and edges; a chart block draws bars; "Chart from table" in the block menu. */
  await T("DXE-03", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Diagrams", "Start\n\n| Month | Sales |\n|---|---|\n| Jan | 3 |\n| Feb | 5 |");
    await slash(p, pid, "graphviz"); await settle(p);
    const dot = await ev(() => { const s = document.querySelector(".afe-pv[data-pv=dot] svg"); return s && { nodes: s.querySelectorAll(".dxe-node").length, edges: s.querySelectorAll("line").length, text: s.textContent }; });
    ok(dot && dot.nodes === 4 && dot.edges === 4 && /Review/.test(dot.text), "the DOT preview draws 4 nodes and 4 edges: " + JSON.stringify(dot));
    const cid = await newPage(p, "Chart", "Numbers"); await slash(p, cid, "chart"); await settle(p);
    ok(await ev(() => document.querySelectorAll(".afe-pv[data-pv=chart] svg rect").length === 3), "the chart preview draws three bars");
    await ev(pid => go("page-" + pid), pid); await settle(p);
    const tbl = await p.$("#viewBody .afp-seg table"); const bb = await tbl.boundingBox();
    await p.mouse.move(bb.x + 20, bb.y + 10); await settle(p);
    await p.click(".afe-grip"); await settle(p);
    const items = await ev(() => [...document.querySelectorAll(".afe-block-menu .afe-mi")].map(b => b.textContent));
    ok(items.some(t => /Chart from table/.test(t)), "the block menu of a table offers Chart from table");
    await p.click('.afe-block-menu .afe-mi >> text=Chart from table'); await settle(p);
    ok(/```chart\ntype: bar\nMonth, Sales\nJan, 3\nFeb, 5\n```/.test(await body(p, pid)), "it adds a chart block with the table's data");
    const v = await ev(() => { const d = document.createElement("div"); d.className = "md-notes"; d.innerHTML = notesMarkdownHTML("```dot\ndigraph { a -> b }\n```"); document.body.appendChild(d); AFE.runPreviews(d); const n = d.querySelectorAll(".dxe-node").length; d.remove(); return n; });
    ok(v === 2, "notes previews draw DOT diagrams too");
  });

  /* DXE-04: a drawing: slash → the canvas opens; a rectangle and a pen stroke drawn with the mouse; Save stores them; the page
     shows the drawing; values are sanitised (colour outside the palette, text escaped). */
  await T("DXE-04", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Sketch", "Top");
    ok(await ev(() => !DXE._drawEd && !ACT["dxe-save"] && typeof DXE.drawing.parse === "function" && typeof DXE.drawing.svg === "function"), "f-split: the drawing editor (js/notes/drawing-editor.js) is not loaded before first use; parse / svg are");
    await slash(p, pid, "drawing"); await settle(p);
    ok(await ev(() => !!document.querySelector("#modalWrap .dxe-stage svg")), "the drawing canvas opens");
    await p.click('#modalWrap [data-act="dxe-tool"][data-v="rect"]');
    const s = await (await p.$("#modalWrap .dxe-stage svg")).boundingBox();
    await p.mouse.move(s.x + 40, s.y + 40); await p.mouse.down(); await p.mouse.move(s.x + 160, s.y + 110, { steps: 6 }); await p.mouse.up();
    await p.click('#modalWrap [data-act="dxe-tool"][data-v="pen"]');
    await p.mouse.move(s.x + 200, s.y + 60); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(s.x + 200 + i * 12, s.y + 60 + (i % 2) * 20); await p.mouse.up();
    await p.click('#modalWrap [data-act="dxe-save"]'); await settle(p);
    const d = await ev(pid => { const b = AFP.get(pid).body; const m = /```drawing\n([\s\S]*?)\n```/.exec(b); return m && JSON.parse(m[1]); }, pid);
    ok(d && d.items.length === 2 && d.items[0].t === "rect" && d.items[1].t === "path" && d.items[1].d.length > 4, "the rectangle and the stroke are saved: " + JSON.stringify(d && d.items.map(x => x.t)));
    ok(await ev(() => document.querySelectorAll("#viewBody .afe-ext-drawing svg rect[data-k], #viewBody .afe-ext-drawing svg polyline").length === 2), "the page shows the drawing");
    const bad = await ev(() => DXE.drawing.svg(DXE.drawing.parse('```drawing\n{"items":[{"t":"text","x":5,"y":5,"s":"<script>x</script>","c":"red;fill:url(javascript:1)"}]}\n```')));
    ok(!/<script/.test(bad) && /&lt;script&gt;/.test(bad) && !/javascript/.test(bad), "drawing values are sanitised");
    const re = await ev(async () => { const el = document.querySelector("#viewBody .afe-ext-drawing"); await DXE.drawing.open(el); const n = document.querySelectorAll("#modalWrap .dxe-stage svg [data-k]").length; closeModal(); return n; });
    ok(re === 2, "f-split: DXE.drawing.open (now a Promise) reopens the saved drawing in the editor: " + re);
  });

  /* DXE-05: link cards: without a server a plain card; with the sync server its title comes from the server's preview. */
  await T("DXE-05", async ({ p, ev, ok, wait, h }) => {
    const pid = await newPage(p, "Links", `[Server page](${h.base}/index.html "card")`); await wait(1500);
    // the card's fetch waits for the one-time page-lookup question (owner decision); Yes
    ok(await ev(() => !!document.getElementById("w13cAsk") && !/Trellis/.test((document.querySelector("#viewBody .afe-card-a") || {}).textContent || "")), "before the answer: the question, and no fetched title");
    await p.click('#w13cAsk button[data-v="1"]'); await wait(1500);
    const c = await ev(() => { const a = document.querySelector("#viewBody .afe-e-card a, #viewBody .afe-card-a"); return a && a.textContent; });
    ok(/Trellis/.test(c || ""), "the card shows the title the sync server fetched: " + c);
  }, { server: true, clock: false, serverEnv: { TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS: "127.0.0.1" } });

  /* DXE-05b (review fix): a GitHub / generic card ("embed") asks /v1/link-preview only after the one-time page-lookup question */
  await T("DXE-05b", async ({ p, ev, ok, wait, h }) => {
    const lp = []; p.on("request", r => { if (/\/v1\/link-preview/.test(r.url())) lp.push(r.url()); });
    await newPage(p, "Cards", '[Hello](https://github.com/octo/hello "embed")'); await wait(1500);
    ok(await ev(() => !!document.querySelector("#viewBody .dxe-card[data-lp]") && !!document.getElementById("w13cAsk")) && lp.length === 0, "the card is drawn, the question shows and no preview is asked for: " + lp.join());
    await p.click('#w13cAsk button[data-v="1"]'); await wait(1500);
    ok(lp.some(u => /github\.com%2Focto%2Fhello/.test(u)), "after Yes the card's preview is fetched");
  }, { server: true, clock: false });

  /* DXE-06: Kroki is off by default; with an own Kroki address set, its SVG is sanitised and shown as an image. */
  await T("DXE-06", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Kroki", "```plantuml\nAlice -> Bob\n```"); await settle(p);
    ok(await ev(() => /Settings → Diagrams/.test(document.querySelector(".afe-pv[data-pv=plantuml]").textContent)), "without a Kroki server the block says how to set one up (nothing is sent)");
    await ev(() => { localStorage.setItem("dxe-kroki-v1", JSON.stringify({ url: "https://kroki.test" })); document.querySelectorAll(".afe-pv").forEach(x => delete x.dataset.done); });
    await ev(pid => AFP.update(pid, { body: "```plantuml\nAlice -> Bob\n```\n\nx" }), pid); await settle(p);
    const img = await ev(() => { const i = document.querySelector(".afe-pv[data-pv=plantuml] img.dxe-kroki"); return i && /^blob:/.test(i.getAttribute("src")) && DXE.lastKroki; });
    ok(img && /<svg/.test(img) && !/<script/i.test(img) && !/onload/i.test(img), "the server's SVG is sanitised and shown as an image: " + (img || "").slice(0, 60));
  }, { route: r => (r.request().url().startsWith("https://kroki.test/") ? r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><text x="1" y="10">Alice</text></svg>' }) : r.abort()) });
});
