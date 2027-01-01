/* Editor fixes and gaps (js/notes/editor.js H4–H6 / dots / Ctrl+Alt+0–9, js/notes/docs-editor.js), ids DXK-xx, cited in
   docs/benchmarks/FULL-AFFINE.md (2, 24, 131) and FULL-ANYTYPE.md (45, 65, 66, 72, 73). Real keyboard and mouse.
   Run: node app/test/docs-editor.smoke.js */
"use strict";
const { harness, typeIn, body, newPage, APP } = require("./docs-lib");
const { settle, until, timeLimit } = require("./wait-lib.js");
const H = harness("docs-editor.smoke.js");
const { T } = H;

H.run(async () => {
  /* DXK-01: #### / ##### / ###### and the slash menu make H4–H6; *** makes a dots divider; the outline lists H4. */
  await T("DXK-01", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Headings", "Intro");
    await typeIn(p, pid, ["Enter", "#### Four", "Enter", "##### Five", "Enter", "###### Six", "Enter", "*** ", "Enter", "/heading 4"]);
    await p.keyboard.press("Enter"); await p.keyboard.type("Slash four", { delay: 10 }); await settle(p);
    const b = await body(p, pid);
    ok(/^#### Four$/m.test(b) && /^##### Five$/m.test(b) && /^###### Six$/m.test(b) && /^#### Slash four$/m.test(b), "markdown shortcuts and the slash menu make H4–H6: " + JSON.stringify(b));
    ok(/^\* \* \*$/m.test(b) && await ev(() => !!document.querySelector("#viewBody hr.afe-dots")), "*** + space makes a dots divider (saved as * * *)");
    ok(await ev(() => AFP.headingsOf(AFP.get(S.route.slice(5)).body).some(h => h.level === 4)), "the outline knows H4–H6");
  });

  /* DXK-02: Ctrl+Alt+4…9 turn the block into quote, callout, to-do, bullets, numbers, toggle; 0 back to text; Ctrl+Alt+7 typed
     with AltGr (key "{") is left alone. */
  await T("DXK-02", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Turn", "");
    await typeIn(p, pid, ["Line"]);
    const kinds = [];
    for (const d of ["4", "0", "5", "0", "6", "0", "7", "0", "8", "0", "9"]) { await p.keyboard.press("Control+Alt+" + d); await settle(p); kinds.push((await body(p, pid)).split("\n")[0].slice(0, 12)); }
    ok(/^> Line/.test(kinds[0]) && kinds[1] === "Line" && /^> \[!NOTE\]/.test(kinds[2]) && /^- \[ \] Line/.test(kinds[4]) && /^- Line/.test(kinds[6]) && /^1\. Line/.test(kinds[8]) && /^<details/.test(kinds[10]), "Ctrl+Alt+4…9 turn into quote, callout, to-do, bullets, numbers, toggle: " + JSON.stringify(kinds));
    const before = await body(p, pid);
    await ev(() => { const ed = document.querySelector("#viewBody .afp-seg [contenteditable=true]"); ed.dispatchEvent(new KeyboardEvent("keydown", { key: "{", code: "Digit7", ctrlKey: true, altKey: true, bubbles: true, cancelable: true })); });
    ok((await body(p, pid)) === before, "an AltGr character (Ctrl+Alt+7 = “{”) is not taken as a shortcut");
  });

  /* DXK-03: block selection: Esc selects the block, ↓ moves, Shift+↓ extends, Ctrl+C copies Markdown, Alt+Shift+↑ moves,
     Ctrl+D duplicates, Delete removes, Enter returns to typing. */
  await T("DXK-03", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Blocks", "Alpha\n\nBeta\n\nGamma\n\nDelta");
    await p.click("#viewBody .afp-seg [contenteditable=true] p >> nth=0"); await settle(p);
    await p.keyboard.press("Escape"); await settle(p);
    const sel = () => ev(() => DXK.sel().map(x => x.textContent));
    ok(JSON.stringify(await sel()) === '["Alpha"]', "Esc selects the block around the caret");
    await p.keyboard.press("ArrowDown"); await p.keyboard.press("Shift+ArrowDown"); await settle(p);
    ok(JSON.stringify(await sel()) === '["Beta","Gamma"]', "↓ moves, Shift+↓ extends");
    await p.keyboard.press("Control+c"); await settle(p);
    ok(await ev(() => DXK.lastCopy === "Beta\n\nGamma"), "Ctrl+C copies the blocks as Markdown");
    await p.keyboard.press("Alt+Shift+ArrowUp"); await settle(p);
    ok((await body(p, pid)) === "Beta\n\nGamma\n\nAlpha\n\nDelta", "Alt+Shift+↑ moves them up");
    await p.keyboard.press("Control+d"); await settle(p);
    ok((await body(p, pid)) === "Beta\n\nGamma\n\nBeta\n\nGamma\n\nAlpha\n\nDelta", "Ctrl+D duplicates them");
    await p.keyboard.press("Delete"); await settle(p);
    ok((await body(p, pid)) === "Beta\n\nGamma\n\nAlpha\n\nDelta", "Delete removes the selected blocks");
    await p.keyboard.press("Enter"); await p.keyboard.type(" end", { delay: 10 }); await settle(p);
    ok(/Alpha end/.test(await body(p, pid)) && await ev(() => !DXK.sel().length), "Enter goes back to typing in the selected block");
  });

  /* DXK-04: Copy link to block gives an app address that opens the page and scrolls to the block, from a fresh load; the
     More menu copies a link to the page. */
  await T("DXK-04", async ({ p, ev, ok }) => {
    const filler = Array.from({ length: 40 }, (_, i) => "Filler paragraph " + i).join("\n\n");
    const pid = await newPage(p, "Long page", filler + "\n\nTarget paragraph here");
    const last = await p.$$("#viewBody .afp-seg [contenteditable=true] p"); const box = await last[last.length - 1].boundingBox();
    await last[last.length - 1].scrollIntoViewIfNeeded(); const b2 = await last[last.length - 1].boundingBox();
    await p.mouse.move(b2.x + 10, b2.y + 5); await settle(p); await p.click(".afe-grip"); await settle(p);
    await p.click('.afe-block-menu .afe-mi >> text=Copy link to block'); await settle(p);
    const link = await ev(() => DXK.lastLink);
    ok(/\?docblock=[a-z0-9]{6}#page-/.test(link) && /\^[a-z0-9]{6}$/.test(await body(p, pid)), "the link is an app address with the block id: " + link);
    await p.goto(link.replace(/^file:\/\/[^?#]*/, APP)); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
    // the app scrolls to the block once the page has drawn after the load (slower in Firefox): wait for it
    await until(p, () => { const el = DXK.flashed && document.querySelector("#viewBody [data-bid=\"" + DXK.flashed + "\"]"); return !!el && el.getBoundingClientRect().top > 0 && el.getBoundingClientRect().top < 860; });
    const r = await ev(() => ({ route: S.route, flashed: DXK.flashed, top: (() => { const el = document.querySelector("#viewBody [data-bid=\"" + DXK.flashed + "\"]"); return el ? el.getBoundingClientRect().top : -1; })() }));
    ok(r.route === "page-" + pid && r.flashed && r.top > 0 && r.top < 860, "opening the link shows the page with the block on screen: " + JSON.stringify(r));
    await ev(() => { DX.test.noDownload = true; });
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p); await p.click('#modalWrap [data-act="dxk-pagelink"]'); await settle(p);
    ok(await ev(pid => /#page-/.test(DX.copied) && DX.copied.endsWith(pid), pid), "Copy link to page");
  });

  /* DXK-05: property blocks: a page property and a task property (edited in place) in the text. */
  await T("DXK-05", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Props", "Words here and there");
    await typeIn(p, pid, ["Enter", "/property"]); await p.keyboard.press("Enter"); await settle(p);
    await p.click('#modalWrap [data-act="dxk-prop-ins"][data-v="words"]'); await settle(p);
    ok(/\[\[prop:words\]\]/.test(await body(p, pid)) && await ev(() => /Words\s*4/.test(document.querySelector("#viewBody .dxk-prop").textContent)), "a page property shows in the text");
    const tid = await ev(() => { document.activeElement.blur(); return createTask({ title: "Ship docs", status: "next", priority: 2 }).id; });
    await ev(([pid, tid]) => AFP.update(pid, { body: "Intro\n\n[[prop:task:" + tid + ":priority]]\n\n[[prop:task:" + tid + ":due]]" }), [pid, tid]); await settle(p);
    await p.selectOption("#viewBody .dxk-prop select.dxk-pe", "1"); await settle(p);
    await p.fill('#viewBody .dxk-prop input[type="date"]', "2026-12-24"); await p.dispatchEvent('#viewBody .dxk-prop input[type="date"]', "change"); await settle(p);
    ok(await ev(tid => S.tasks[tid].priority === 1 && String(S.tasks[tid].due).startsWith("2026-12-24"), tid), "a task property edits the task in place");
  });

  /* DXK-06: every page has a Links panel: links to pages, projects and web addresses, links from other pages. */
  await T("DXK-06", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const a = AFP.create({ title: "Target" }); const pj = createProject({ name: "Proj" }); const v = (pj.views || [])[0]; const b = AFP.create({ title: "Source", body: `See [[page:${a.id}|Target]] and https://example.org/x.\n\n[[view:project:${pj.id}:${v ? v.id : "cal"}]]` }); const c = AFP.create({ title: "Other", body: `Back to [[page:${b.id}|Source]]` }); W9P.flush(); return { a: a.id, b: b.id, c: c.id }; });
    await go("page-" + ids.b); await settle(p);
    await p.click("#viewBody .dxk-links summary"); await settle(p);
    const t = await ev(() => document.querySelector("#viewBody .dxk-links").innerText);
    ok(/Links to[\s\S]*Target[\s\S]*Proj[\s\S]*example\.org\/x[\s\S]*Links from[\s\S]*Other/.test(t), "the panel lists links to the page, the project and the web address, and links from Other: " + t.replace(/\n/g, " | "));
  });

  /* DXK-07: text that stands in the editor without a paragraph (a browser can leave it after a large delete) can be turned into
     another kind; a long run of spaces inside a line is saved at once, and spaces at a line's end still go. */
  await T("DXK-07", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Bare text", "Intro");
    await ev(() => { const ed = document.querySelector("#viewBody .afe-ed[contenteditable=true]"); ed.focus(); ed.replaceChildren("Bare words"); getSelection().collapse(ed.firstChild, 4); });
    await p.keyboard.press("Control+Alt+4"); await p.keyboard.type("ly"); await settle(p);
    ok(await until(p, pid => AFP.get(pid).body.trim() === "> Barely words", pid), "a quote, the caret where it was: " + JSON.stringify(await body(p, pid)));
    const r = await ev(() => { const d = document.createElement("div"), a = document.createElement("p"); a.textContent = "a" + " ".repeat(60000) + "b  "; d.append(a); const t = performance.now(), md = AFE.htmlToMd(d); return { ms: performance.now() - t, n: md.length, end: md.slice(-2) }; });
    ok(r.n === 60002 && r.end === " b", "the line's end is trimmed, the spaces inside stay: " + JSON.stringify(r)); ok(r.ms < timeLimit(1500), "60,000 spaces at once: " + Math.round(r.ms) + " ms");
  });
});
