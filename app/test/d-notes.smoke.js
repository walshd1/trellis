/* Deferred-items wave, package d-notes (ids DN-xx): the notes editor stack moved out of start-up, checked on FIRST USE (no
   Lazy.loadAll, no preloaded group, idle loading held back so nothing arrives on its own), and the block-selection align undo.
   DN-08 (FULL-ANYTYPE round-10 bug) select two blocks (Esc, Shift+↓), Align centre, Ctrl+Z: the alignment is undone at once;
         Ctrl+Shift+Z puts it back
   Run: NODE_PATH=<repo>/node_modules node app/test/d-notes.smoke.js   (ONLY=DN-01,… runs some) */
"use strict";
const { harness, typeIn, body, newPage, ED } = require("./docs-lib");
const H = harness("d-notes.smoke.js", { preload: false });
const { T } = H;
/* first use: the browser's idle callbacks are held back, so "idle" Lazy groups only load when something asks for them */
const NOIDLE = () => { Object.defineProperty(window, "requestIdleCallback", { value: () => 0, writable: false, configurable: false }); }; // (the test clock would run a timer-based one)
const BIB = "@book{clear2018, author={Clear, James}, title={Atomic Habits}, year={2018}}\n@book{ahrens2017, author={Ahrens, Sönke}, title={How to Take Smart Notes}, publisher={CreateSpace}, year={2017}}";

H.run(async () => {
  await T("DN-08", async ({ p, ok, ev, wait }) => {
    const pid = await newPage(p, "Blocks", "Alpha\n\nBeta\n\nGamma");
    await p.waitForSelector(ED(pid), { timeout: 10000 }); await wait(300);
    const b0 = await body(p, pid);
    await p.click(`${ED(pid)} p >> nth=0`); await wait(150);
    await p.keyboard.press("Escape"); await p.keyboard.press("Shift+ArrowDown"); await wait(200);
    ok(await ev(() => DXK.sel().length === 2), "Esc, Shift+↓ selects two blocks");
    await p.click('#dxk-btb [data-bx="al-center"]'); await wait(600);
    const b1 = await body(p, pid);
    ok(b1 !== b0 && (b1.match(/align:center/g) || []).length === 2, "Align centre aligns both: " + JSON.stringify(b1));
    await p.keyboard.press("Control+z"); await wait(600);
    const b2 = await body(p, pid);
    ok(b2 === b0, "the first Ctrl+Z undoes the alignment: " + JSON.stringify(b2));
    ok(await ev(() => !document.querySelector("#viewBody .dxk-bsel") && !document.getElementById("dxk-btb")), "the block selection ended");
    await p.keyboard.press("Control+Shift+z"); await wait(600);
    ok((await body(p, pid)) === b1, "Ctrl+Shift+Z puts it back");
    await p.keyboard.press("Control+z"); await wait(600);
    ok((await body(p, pid)) === b0, "and Ctrl+Z takes it back again");
  }, { init: NOIDLE });
});
