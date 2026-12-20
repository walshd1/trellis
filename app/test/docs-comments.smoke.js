/* Comments on page text (js/notes/docs-comments.js), ids DXC-xx, cited in docs/benchmarks/FULL-AFFINE.md (150, 151). Real mouse
   selection and keyboard; DXC-03 runs two devices on the real sync server.
   Run: node app/test/docs-comments.smoke.js */
"use strict";
const { harness, typeIn, body, newPage, ED } = require("./docs-lib");
const { settle, until } = require("./wait-lib.js");
const H = harness("docs-comments.smoke.js", { lazy: ["comments"] });
const { T } = H;

/** Select `word` inside the page editor with the mouse (double click). */
async function pickWord(p, pid, word) {
  const box = await p.evaluate(([sel, w]) => {
    for (const ed of document.querySelectorAll(sel)) {
      const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n;
      while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf(w); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 2); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; } }
    }
    return null;
  }, [ED(pid), word]);
  await p.mouse.dblclick(box.x, box.y); await p.waitForTimeout(200);
}

H.run(async () => {
  /* DXC-01: select text → Comment (floating button) → thread with a mention (notify event) → highlighted; the anchor survives
     an edit before it; reply, resolve (highlight gone), reopen, delete. */
  await T("DXC-01", async ({ p, ev, ok }) => {
    await ev(() => { S.settings.people = [{ id: "pp1", name: "Ana", note: "", link: "" }]; saveSettings(); window.__ev = []; document.addEventListener("trellis:notify", e => window.__ev.push(e.detail)); });
    const pid = await newPage(p, "Spec", "The quick brown fox jumps over the lazy dog.\n\nSecond paragraph stays.");
    await settle(p);
    await pickWord(p, pid, "brown");
    ok(await until(p, () => !document.querySelector(".dxc-fab").hidden), "a Comment button appears under the selection");
    await p.click(".dxc-fab"); await settle(p);
    await p.keyboard.type("Is this the right animal? @Ana", { delay: 10 }); await p.keyboard.press("Control+Enter"); await settle(p);
    const c = await ev(pid => AFP.get(pid).comments, pid);
    ok(c.length === 1 && c[0].quote === "brown" && c[0].bid && c[0].mentions[0] === "Ana", "the thread keeps the quote, a block id and the mention: " + JSON.stringify(c[0]));
    ok(/\^[a-z0-9]{6}/.test(await body(p, pid)), "the paragraph got a block id for the anchor");
    ok(await ev(() => window.__ev.some(d => d.kind === "mention" && d.people[0] === "Ana" && d.source === "page-comment")), "a trellis:notify mention event is dispatched");
    const hl = () => ev(() => { const h = CSS.highlights.get("dx-comment") || new Set(); const o = CSS.highlights.get("dx-comment-on") || new Set(); return [...h, ...o].map(r => r.toString()); });
    // the highlight is drawn on a debounce timer: wait for it, not one settle
    const isBrown = () => { const h = CSS.highlights.get("dx-comment") || new Set(); const o = CSS.highlights.get("dx-comment-on") || new Set(); return JSON.stringify([...h, ...o].map(r => r.toString())) === '["brown"]'; };
    ok(await until(p, isBrown), "the commented text is highlighted: " + JSON.stringify(await hl()));
    await pickWord(p, pid, "quick"); await p.keyboard.press("Home"); await p.keyboard.type("Really, ", { delay: 15 }); await settle(p);
    ok(await until(p, isBrown) && /^Really, The quick/.test(await body(p, pid)), "after text is typed before it the highlight still covers the quote: " + JSON.stringify(await hl()));
    await p.fill("#dxc-panel .dxc-reply textarea", "Yes, a fox."); await p.click("#dxc-panel .dxc-reply button"); await settle(p);
    // the reply is saved after the panel redraws: wait for it (it failed after one settle in CI's Firefox job)
    ok(await until(p, pid => AFP.get(pid).comments.filter(x => x.parent).length === 1, pid), "a reply joins the thread");
    await p.click('#dxc-panel [data-act="dxc-resolve"]'); await settle(p);
    const noHl = () => !((CSS.highlights.get("dx-comment") || new Set()).size + (CSS.highlights.get("dx-comment-on") || new Set()).size);
    ok(await until(p, pid => AFP.get(pid).comments.find(x => !x.parent).resolved, pid) && await until(p, noHl), "resolving hides the highlight: " + JSON.stringify(await hl()));
    await p.click('#dxc-panel [data-act="dxc-tab"][data-v="res"]'); await settle(p);
    await p.click('#dxc-panel [data-act="dxc-resolve"]'); await settle(p);
    ok(await until(p, isBrown), "reopening shows it again: " + JSON.stringify(await hl()));
    await p.click('#dxc-panel [data-act="dxc-tab"][data-v="open"]'); await settle(p);
    await p.click('#dxc-panel .dxc-th > .dxc-c [data-act="dxc-del"]'); await settle(p); await p.click('#dxc-panel .dxc-th > .dxc-c [data-act="dxc-del"]'); await settle(p);
    ok(await until(p, pid => (AFP.get(pid).comments || []).length === 0, pid), "deleting the thread (second click) removes it and its replies");
  });

  /* DXC-02: anchors fall back to the quote anywhere on the page when the block id is gone, and show as detached when the text is. */
  await T("DXC-02", async ({ p, ev, ok, go }) => {
    const pid = await newPage(p, "Fallback", "Alpha beta gamma. ^abcdef\n\nOther text.");
    await ev(pid => { DXC.add(pid, { bid: "abcdef", start: 6, end: 10, quote: "beta" }, "note on beta"); DXC.openPanel(pid); }, pid); await settle(p);
    await ev(pid => AFP.update(pid, { body: "Moved: here is beta again.\n\nOther text." }), pid); await go("inbox"); await go("page-" + pid); await settle(p);
    ok(await ev(() => [...(CSS.highlights.get("dx-comment") || []), ...(CSS.highlights.get("dx-comment-on") || [])].map(r => r.toString()).join() === "beta"), "without its block the quote is found elsewhere on the page");
    await ev(pid => AFP.update(pid, { body: "Nothing left.\n\nOther text." }), pid); await go("inbox"); await go("page-" + pid); await settle(p);
    ok(await ev(() => /changed or removed/.test(document.querySelector("#dxc-panel").innerText)), "with the text gone the thread is marked detached");
  });

  /* DXC-03: two devices comment on the same page while offline; after syncing both threads are on both devices; a mention of
     this device's user that arrives by sync dispatches the notify event. */
  await T("DXC-03", async ({ ok, dev }) => {
    const A = await dev("Laptop"), B = await dev("Phone");
    const pid = await A.ev(() => { const pg = AFP.create({ title: "Shared spec", body: "One two three." }); W9P.flush(); return pg.id; });
    await A.sync(); await B.sync();
    await B.ev(() => { S.settings.myName = "Bo"; saveSettings(); window.__ev = []; document.addEventListener("trellis:notify", e => window.__ev.push(e.detail)); });
    await A.ev(pid => DXC.add(pid, { quote: "One", start: 0, end: 3 }, "From the laptop @Bo"), pid);
    await B.ev(pid => DXC.add(pid, { quote: "three", start: 8, end: 13 }, "From the phone"), pid);
    await A.sync(); await B.sync(); await A.sync();
    const a = await A.ev(pid => AFP.get(pid).comments.map(c => c.text).sort(), pid), b = await B.ev(pid => AFP.get(pid).comments.map(c => c.text).sort(), pid);
    ok(a.length === 2 && JSON.stringify(a) === JSON.stringify(b), "both comments survive on both devices: " + JSON.stringify(a));
    ok(await B.ev(() => window.__ev.some(d => !d.local && d.kind === "mention" && d.people.includes("Bo"))), "the synced mention dispatches a notify event on the other device");
  }, { server: true, noPage: true });
});
