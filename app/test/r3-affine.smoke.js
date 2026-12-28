/* Round-3 AFFiNE audit fixes (docs/benchmarks/FULL-AFFINE.md, "Round-3 fixes"), ids R3F-xx. Real mouse and keyboard.
   R3F-04 (B4) Ctrl+End inside a synced embed edited in place stays in the embed: the text typed next goes to the source page,
          never into the host page.
   R3F-05 (B5) "Export as PNG" draws a picture below the line above it, not 12 px over it.
   R3F-08 (B8) the journal's "Created this day" list leaves out the "Daily notes" container page.
   Each failed before its fix. Run: node test/r3-affine.smoke.js   (ONLY=R3F-04 runs one) */
"use strict";
const { harness, newPage, body, PNG } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("r3-affine.smoke.js");
const { T } = H;
async function wordBox(p, word, scope) {
  return p.evaluate(([word, scope]) => { for (const ed of document.querySelectorAll(scope)) { const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf(word); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + word.length - 1); r.setEnd(n, i + word.length); const b = r.getBoundingClientRect(); return { x: b.right - 1, y: b.y + b.height / 2 }; } } } return null; }, [word, scope]);
}

H.run(async () => {
  /* R3F-04 */
  await T("R3F-04", async ({ p, ev, ok }) => {
    const src = await ev(() => { const t = AFP.create({ title: "Recipe", body: "Flour and water\n\nAdd salt" }); W9P.flush(); return t.id; });
    const host = await newPage(p, "Cookbook", "Intro\n\n![[Recipe]]\n\nOutro");
    await p.waitForSelector("#viewBody .w11n-embed .dxr-sync", { timeout: 5000 });
    await p.click("#viewBody .w11n-embed .dxr-sync"); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .w11n-embed .dxr-synced [contenteditable=true]")), "Edit mounts an editor inside the embed");
    const b = await wordBox(p, "water", "#viewBody .dxr-synced"); await p.mouse.click(b.x, b.y);
    await p.keyboard.press("Control+End"); await p.keyboard.type(" CTRLEND", { delay: 12 }); await settle(p);
    const sb = await body(p, src), hb = await body(p, host);
    ok(/Add salt CTRLEND/.test(sb), "Ctrl+End then typing writes the end of the source page: " + JSON.stringify(sb));
    ok(!/CTRLEND/.test(hb) && /!\[\[Recipe\]\]/.test(hb), "the host page is untouched: " + JSON.stringify(hb));
    await p.keyboard.press("Control+Home"); await p.keyboard.type("TOP ", { delay: 12 }); await settle(p);
    ok(/^TOP Flour/.test(await body(p, src)) && !/TOP/.test(await body(p, host)), "Ctrl+Home stays in the embed too");
  });

  /* R3F-05 */
  await T("R3F-05", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Picture page", "- one\n- two\n\n![chart](data:image/png;base64," + PNG + ")\n\nAfter the picture");
    const r = await ev(pid => DXR.exportPng(pid).then(() => DXR.lastPngOps), pid);
    const img = r.find(o => o.img); const two = r.filter(o => o.t && /two/.test(o.t)).pop();
    ok(img && two, "the export drew the list and the picture: " + JSON.stringify(r.map(o => o.t || (o.img ? "IMG" : ""))));
    ok(img.y >= two.y + two.lh, "the picture starts below the line above it (picture top " + img.y + ", line bottom " + (two.y + two.lh) + ")");
    const after = r.find(o => o.t && /After the picture/.test(o.t));
    ok(after && after.y >= img.y + img.h, "the next line starts below the picture");
  });

  /* R3F-08 */
  await T("R3F-08", async ({ p, ev, ok }) => {
    await ev(() => W11N.openToday()); await settle(p);
    await ev(() => { AFP.create({ title: "Made today", body: "x" }); W9P.flush(); });
    await ev(() => W11N.openToday()); await settle(p);
    await p.waitForSelector("#viewBody .dxr-journal .dxr-jl", { timeout: 5000 });
    const made = await ev(() => [...document.querySelectorAll("#viewBody .dxr-journal .dxr-jl")].filter(l => /Created this day/.test(l.textContent)).map(l => [...l.querySelectorAll(".chip")].map(c => c.textContent)).flat());
    ok(made.includes("Made today"), "a page made today is listed: " + JSON.stringify(made));
    ok(!made.includes("Daily notes"), "the Daily notes container page is not: " + JSON.stringify(made));
  });

});
