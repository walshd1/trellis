/* AI on document pages (js/notes/docs-ai.js, fixes in js/ai/ai-writer.js), ids DXA-xx, cited in docs/benchmarks/FULL-AFFINE.md (116,
   117, 118, 121, 122, 123, 124, 125). The host model is mocked with window.claude.use('sample'); DXA-07 uses a fake
   OpenAI-compatible endpoint served by Playwright routes. Real keyboard (slash menu, chat) and mouse (block menu, More).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/docs-ai.smoke.js */
"use strict";
const { harness, typeIn, body, newPage, PNG } = require("./docs-lib");
const H = harness("docs-ai.smoke.js", { lazy: ["docsai"] });
const { T } = H;
const MOCK = () => {
  window.__P = [];
  const ans = p => {
    const s = typeof p === "string" ? p : JSON.stringify(p); window.__P.push(s);
    if (/Mermaid mindmap/.test(s)) return "```mermaid\nmindmap\n  root((Plan))\n    Goals\n    Risks\n```";
    if (/nested bulleted outline/.test(s)) return "- Goals\n  - Ship it\n- Risks";
    if (/presentation slides/.test(s)) return "# Intro\n- one\n\n---\n\n# Next\n- two";
    if (/Describe this image/.test(s)) return "A tiny red square.\n- one pixel";
    if (/Check this/.test(s)) return "No errors found.";
    if (/Explain this code/.test(s)) return "AI-EXPLAINED code.";
    if (/Question:/.test(s)) return "AI-CHAT answer about **Plan**";
    if (/Request:/.test(s)) return "AI-ANSWER to request.";
    return "AI-OTHER";
  };
  const sample = async msgs => ({ text: ans(msgs) }); sample.text = async p => ans(p); sample.json = async p => ({ text: ans(p) });
  window.claude = Object.assign(window.claude || {}, { use: async n => (n === "sample" ? sample : null) });
};
const menuOf = async (p, sel) => { const el = await p.$(sel); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); await p.mouse.move(b.x + 10, b.y + 5); await p.waitForTimeout(150); await p.click(".afe-grip"); await p.waitForTimeout(200); };

H.run(async () => {
  /* DXA-01: slash "Ask AI" on a document page opens the page's AI writer (it used to do nothing there). */
  await T("DXA-01", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Plan", "Some text");
    await typeIn(p, pid, ["Enter", "/ask ai"]); await p.keyboard.press("Enter"); await wait(400);
    ok(await ev(() => !!document.querySelector("#modalWrap #afaAsk")), "the AI writer opens with its Ask field");
    await p.fill("#afaAsk", "draft a goal"); await p.keyboard.press("Enter"); await wait(500);
    ok(await ev(() => /AI-ANSWER/.test(document.querySelector("#afaResult").value)), "and answers about this page");
  }, { init: MOCK });

  /* DXA-02: chat beside the page: this page as context, another page and a tag added as chips; the answer is rendered safely
     and can be inserted into the page. */
  await T("DXA-02", async ({ p, ev, ok, wait }) => {
    await ev(() => { AFP.create({ title: "Budget notes", body: "Budget is 10k" }); createTask({ title: "Book venue", tags: ["event"], status: "next" }); W9P.flush(); });
    const pid = await newPage(p, "Plan", "Launch plan text");
    await p.click('#viewBody [data-act="dxa-open"]'); await wait(300);
    const opt = await ev(() => [...document.querySelectorAll("#dxa-panel .dxa-add option")].find(o => /Budget notes/.test(o.textContent)).value);
    await p.selectOption("#dxa-panel .dxa-add", opt); await wait(200);
    await p.selectOption("#dxa-panel .dxa-add", "tag:event"); await wait(200);
    ok(await ev(() => /This page[\s\S]*Budget notes[\s\S]*#event/.test(document.querySelector("#dxa-panel .dxa-ctx").innerText)), "context chips: this page, a page and a tag");
    await p.click("#dxa-panel textarea"); await p.keyboard.type("What is the budget?", { delay: 10 }); await p.keyboard.press("Control+Enter"); await wait(600);
    ok(await ev(() => /AI-CHAT answer about Plan/.test(document.querySelector("#dxa-panel .dxa-msgs").innerText) && !!document.querySelector("#dxa-panel .dxa-m.assistant strong")), "the answer shows, rendered as Markdown");
    ok(await ev(() => { const q = window.__P[window.__P.length - 1]; return /Launch plan text/.test(q) && /Budget is 10k/.test(q) && /Book venue/.test(q) && /Question: What is the budget\?/.test(q); }), "the prompt carries the chosen context");
    await p.click('#dxa-panel [data-act="dxa-m-ins"]'); await wait(300);
    ok(/AI-CHAT answer about \*\*Plan\*\*/.test(await body(p, pid)), "Insert into page adds the answer");
  }, { init: MOCK });

  /* DXA-03 / DXA-04: block menu AI actions on an image (describe, with the picture in the prompt) and on code (explain, find errors). */
  await T("DXA-03", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Pics", `Intro\n\n![dot|40%](data:image/png;base64,${PNG})\n\n\`\`\`js\nconst a = 1\n\`\`\``);
    await menuOf(p, "#viewBody .afp-seg figure");
    await p.click('.afe-block-menu .afe-mi >> text=Describe image (AI)'); await wait(600);
    ok(await ev(() => /A tiny red square/.test(document.querySelector("#modalWrap .dxa-out").textContent)), "the image description shows");
    ok(await ev(() => window.__P.some(s => /"type":"image"/.test(s) && /"media_type":"image\/png"/.test(s))), "the picture itself was sent to the model");
    await p.click('#modalWrap [data-act="dxa-ins"]'); await wait(300);
    ok(/\*A tiny red square\.\*/.test(await body(p, pid)), "the caption is inserted under the image");
    await menuOf(p, "#viewBody .afp-seg .afe-code");
    await p.click('.afe-block-menu .afe-mi >> text=Explain code (AI)'); await wait(500);
    ok(await ev(() => /AI-EXPLAINED code/.test(document.querySelector("#modalWrap .dxa-out").textContent) && /const a = 1/.test(window.__P[window.__P.length - 1])), "Explain code sends the code and shows the answer");
    await ev(() => closeModal()); await menuOf(p, "#viewBody .afp-seg .afe-code");
    await p.click('.afe-block-menu .afe-mi >> text=Find errors (AI)'); await wait(500);
    ok(await ev(() => /No errors found/.test(document.querySelector("#modalWrap .dxa-out").textContent)), "Find errors answers too");
  }, { init: MOCK });

  /* DXA-05: mind map from the page: a Mermaid mindmap block, or a bulleted outline. */
  await T("DXA-05", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Plan", "Goals and risks of the launch");
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxa-mind"]'); await wait(200);
    await p.click('#modalWrap [data-act="dxa-mind-go"][data-k="mermaid"]'); await wait(600);
    ok(/```mermaid\nmindmap\n {2}root\(\(Plan\)\)/.test(await body(p, pid)), "a Mermaid mindmap block is added");
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxa-mind"]'); await wait(200);
    await p.click('#modalWrap [data-act="dxa-mind-go"][data-k="outline"]'); await wait(600);
    ok(/- Goals\n {2}- Ship it\n- Risks/.test(await body(p, pid)), "or a bulleted outline");
    ok(await ev(() => DXA.toMindmap("- A\n  - B", "T") === "mindmap\n  root((T))\n    A\n      B"), "an outline answer converts to a mindmap");
  }, { init: MOCK });

  /* DXA-06: slides: a "Slides: …" sub-page with --- separated slides; exported as a self-contained HTML deck (no scripts). */
  await T("DXA-06", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Plan", "Launch plan");
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxa-slides"]'); await wait(800);
    const k = await ev(() => { const g = AFP.get(S.route.slice(5)); return { title: g.title, slides: g.slides, parent: g.parentId, body: g.body }; });
    ok(k.title === "Slides: Plan" && k.slides && k.parent === pid && /---/.test(k.body), "a slides sub-page opens: " + JSON.stringify(k.title));
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxa-deck"]'); await wait(200);
    const f = await ev(() => DX.saved[DX.saved.length - 1]);
    ok(f && /slides\)\.html$/.test(f.filename) && (f.text.match(/<section/g) || []).length === 2 && !/<script/i.test(f.text) && /scroll-snap/.test(f.text), "the deck is one HTML file, one section per slide, no scripts");
  }, { init: MOCK });

  /* DXA-07: Generate image on a document page with an image-capable own endpoint; the picture goes into the page. */
  await T("DXA-07", async ({ p, ev, ok, wait, go }) => {
    await go("settings/ai");
    await p.check('#viewBody input[data-act-change="afa-cfg"][data-k="enabled"]'); await wait(300);
    await p.selectOption('#viewBody select[data-act-change="afa-cfg"][data-k="provider"]', "openai"); await wait(300);
    await p.fill('#viewBody input[data-act-change="afa-cfg"][data-k="baseUrl"]', "https://fake-ai.test/v1"); await p.press('#viewBody input[data-act-change="afa-cfg"][data-k="baseUrl"]', "Tab"); await wait(200);
    await p.fill('#viewBody input[data-act-change="afa-cfg"][data-k="model"]', "gpt-test"); await p.press('#viewBody input[data-act-change="afa-cfg"][data-k="model"]', "Tab"); await wait(200);
    await p.fill("#afaKey", "sk-test-123"); await p.press("#afaKey", "Tab"); await wait(500);
    await p.check('#viewBody input[data-act-change="afa-cfg"][data-k="images"]'); await wait(300);
    const pid = await newPage(p, "Pics", "A blue hallway");
    await p.click('#viewBody .afp-seg [contenteditable=true]'); await p.keyboard.press("Control+j"); await wait(400);
    ok(await ev(() => !!document.querySelector('#modalWrap [data-act="afa-run"][data-v="image"]')), "Generate image is offered in the page writer");
    await p.fill("#afaAsk", "a blue hallway"); await p.click('#modalWrap [data-act="afa-run"][data-v="image"]'); await wait(900);
    await p.click('#modalWrap [data-act="afa-img-insert"]'); await wait(900);
    ok(/!\[a blue hallway\]\(data:image\/jpeg;base64,/.test(await body(p, pid)), "the generated picture is inserted into the page");
  }, { route: r => { const u = new URL(r.request().url()); if (u.hostname !== "fake-ai.test") return r.abort(); if (u.pathname === "/v1/images/generations") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [{ b64_json: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8DAwMDAxMDAwMAAAAMfAQI4k2B3AAAAAElFTkSuQmCC" }] }) }); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "OK" } }] }) }); } });
});
