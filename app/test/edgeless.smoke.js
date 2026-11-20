/* Edgeless whiteboards (js/edgeless*.js): real mouse, keyboard and touch in Chromium. Test ids EDG-xx are cited in
   docs/benchmarks/FULL-AFFINE.md and app/CONTRACT.md "Edgeless whiteboards".
   Run: NODE_PATH=/opt/node22/lib/node_modules node app/test/edgeless.smoke.js   (ONLY=EDG-01,EDG-02 runs some) */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light", acceptDownloads: true, hasTouch: !!o.touch, permissions: ["clipboard-read", "clipboard-write"] }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p; const t0 = Date.now();
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}.local-banner{display:none!important}" });
    const h = helpers(p, ctx, ok);
    await fn(h);
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
    console.log(`  (${id}: ${Date.now() - t0} ms)`);
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { await ctx.close(); }
};
function helpers(p, ctx, ok) {
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  /** A new page switched to edgeless (through the page's own Edgeless button); returns its id. */
  const board = async (title = "Board", body = "") => {
    const id = await ev(([t, b]) => AFP.create({ title: t, body: b }).id, [title, body]);
    await ev(id => go("page-" + id), id); await wait(300);
    await p.click(`#viewBody [data-act="edg-mode"][data-v="edgeless"]`); await wait(400);
    await p.waitForSelector("#viewBody .edg"); return id;
  };
  const els = id => ev(id => { const pg = AFP.get(id); return (pg && pg.edgeless) || []; }, id);
  const st = () => ev(() => { const s = Edgeless.state; return s ? { sel: [...s.sel], tool: s.tool, view: s.view, n: s.els.size } : null; });
  /** Screen point of a world point. */
  const scr = (x, y) => ev(([x, y]) => { const s = Edgeless.state; const r = s.svg.getBoundingClientRect(); return { x: r.left + x * s.view.s + s.view.tx, y: r.top + y * s.view.s + s.view.ty }; }, [x, y]);
  const drag = async (a, b, o = {}) => { await p.mouse.move(a.x, a.y); await p.mouse.down(o.button ? { button: o.button } : undefined); await p.mouse.move(b.x, b.y, { steps: o.steps || 8 }); await p.mouse.up(o.button ? { button: o.button } : undefined); await wait(o.wait || 120); };
  const key = async k => { await p.keyboard.press(k); await wait(80); };
  /** Draw a box with the current tool between two world points. */
  const box = async (x1, y1, x2, y2) => drag(await scr(x1, y1), await scr(x2, y2));
  const centre = async el => scr(el.x + el.w / 2, el.y + el.h / 2);
  const tool = async name => { await p.click(`#viewBody .edg-tools [data-act="edg-tool"][data-v="${name}"]`); await wait(80); };
  return { p, ctx, ok, ev, wait, board, els, st, scr, drag, key, box, centre, tool };
}

(async () => {
  browser = await chromium.launch();

  await T("EDG-01", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag }) => {
    const id = await board();
    ok(await ev(id => AFP.get(id).mode === "edgeless", id), "the page's Edgeless button switches it to edgeless mode");
    ok(await p.isVisible("#viewBody .edg-tools") && await p.isVisible("#viewBody .edg-zoom") && await p.isVisible("#viewBody .edg-mini") === false, "canvas, toolbar and zoom bar show (the minimap waits for content)");
    const labels = await ev(() => [...document.querySelectorAll(".edg-tools [data-act=edg-tool]")].map(b => b.getAttribute("aria-label")));
    ok(labels.every(Boolean) && labels.some(l => /Select \(V\)/.test(l)) && labels.some(l => /Hand \(H\)/.test(l)), "tools have ARIA labels with their keys: " + labels.join(", "));
    await p.click("#viewBody .edg svg"); await key("s"); ok((await st()).tool === "shape", "S picks the shape tool");
    await box(100, 100, 300, 220);
    let e = (await els(id))[0]; ok(e && e.type === "shape" && Math.round(e.w) === 200 && Math.round(e.h) === 120, "drag draws a 200 × 120 rectangle");
    ok((await st()).tool === "select" && (await st()).sel[0] === e.id, "back to Select with the new shape selected");
    await key("s"); await p.click("#viewBody .edg-sub [data-v='shape:ellipse']"); await box(400, 100, 500, 200);
    e = (await els(id))[1]; ok(e.kind === "ellipse", "the shape sub-toolbar picks an ellipse");
    // keyboard tool shortcuts
    await key("h"); ok((await st()).tool === "hand", "H: hand"); await key("v"); ok((await st()).tool === "select", "V: select");
  });

  await T("EDG-02", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    const id = await board();
    await key("s"); await box(100, 100, 300, 200); await key("s"); await box(400, 100, 500, 200); await key("s"); await box(100, 300, 200, 400);
    let L = await els(id);
    // move by dragging
    const a0 = L[0]; await drag(await centre(a0), await scr(a0.x + a0.w / 2 + 50, a0.y + a0.h / 2 + 30));
    L = await els(id); ok(Math.round(L[0].x) === 150 && Math.round(L[0].y) === 130, "dragging a shape moves it (one write)");
    // resize with the south-east handle
    await p.mouse.click(5, 5).catch(() => {});
    await p.click("#viewBody .edg svg", { position: { x: 900, y: 600 } });
    await p.mouse.click(...Object.values(await centre(L[1])));
    const se = await scr(L[1].x + L[1].w, L[1].y + L[1].h); await drag(se, { x: se.x + 40, y: se.y + 20 });
    L = await els(id); ok(Math.round(L[1].w) === 140 && Math.round(L[1].h) === 120, "the corner handle resizes: " + L[1].w + " × " + L[1].h);
    // rotate with the rotation handle
    const top = await scr(L[1].x + L[1].w / 2, L[1].y); await drag({ x: top.x, y: top.y - 22 }, await scr(L[1].x + L[1].w + 200, L[1].y + L[1].h / 2));
    L = await els(id); ok(Math.abs(L[1].r - 90) < 3, "the rotation handle rotates (≈ 90°): " + L[1].r);
    // marquee selects two; shift-click adds the third
    await drag(await scr(80, 80), await scr(320, 420));
    ok((await st()).sel.length === 2, "a marquee selects the two shapes it touches");
    await p.keyboard.down("Shift"); await p.mouse.click(...Object.values(await centre(L[1]))); await p.keyboard.up("Shift"); await wait();
    ok((await st()).sel.length === 3, "shift-click adds to the selection");
    await p.keyboard.down("Shift"); await p.mouse.click(...Object.values(await centre(L[1]))); await p.keyboard.up("Shift"); await wait();
    ok((await st()).sel.length === 2, "shift-click again removes it");
    // Ctrl+A, Delete, undo, redo
    await key("Control+a"); ok((await st()).sel.length === 3, "Ctrl+A selects all"); await key("Delete");
    ok((await els(id)).length === 0, "Delete removes them"); await key("Control+z"); ok((await els(id)).length === 3, "Ctrl+Z brings them back");
    await key("Control+Shift+z"); ok((await els(id)).length === 0, "Ctrl+Shift+Z deletes again"); await key("Control+z");
    await p.click("#viewBody [data-act=edg-undo]"); ok((await els(id)).length === 3, "the toolbar's Undo steps back too (the move / resize / rotate before)");
    // duplicate and arrow nudges
    await p.mouse.click(...Object.values(await centre((await els(id))[2]))); await key("Control+d");
    L = await els(id); ok(L.length === 4 && Math.round(L[3].x - L[2].x) === 24, "Ctrl+D duplicates with an offset");
    await key("ArrowRight"); await key("Shift+ArrowDown"); const L2 = await els(id); ok(L2[3].x === L[3].x + 1 && L2[3].y === L[3].y + 10, "arrows nudge (Shift: 10)");
    // Tab cycles keyboard focus through elements, Escape clears
    await key("Escape"); await key("Tab"); ok((await st()).sel.length === 1, "Tab selects an element (keyboard focus)");
    ok(/Selected/.test(await ev(() => document.querySelector(".edg-live").textContent)), "the selection is announced (aria-live)");
  });

  await T("EDG-03", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    const id = await board();
    await key("s"); await box(0, 0, 100, 100);
    const v0 = (await st()).view;
    // wheel pans, Ctrl+wheel zooms at the cursor, space-drag and middle-drag pan
    await p.mouse.move(600, 400); await p.mouse.wheel(0, 100); await wait();
    let v = (await st()).view; ok(Math.round(v.ty - v0.ty) === -100, "the wheel (trackpad scroll) pans");
    await p.keyboard.down("Control"); await p.mouse.wheel(0, -100); await p.keyboard.up("Control"); await wait();
    const v1 = (await st()).view; ok(v1.s > v.s * 1.5, "Ctrl+wheel (pinch) zooms in: " + v1.s.toFixed(2));
    await p.keyboard.down(" "); await drag({ x: 600, y: 400 }, { x: 650, y: 430 }); await p.keyboard.up(" ");
    v = (await st()).view; ok(Math.round(v.tx - v1.tx) === 50 && Math.round(v.ty - v1.ty) === 30, "space-drag pans");
    await drag({ x: 600, y: 400 }, { x: 560, y: 400 }, { button: "middle" }); const v2 = (await st()).view; ok(Math.round(v.tx - v2.tx) === 40, "middle-button drag pans");
    await p.click("#viewBody [data-act=edg-zoom][data-v=fit]"); v = (await st()).view; ok(v.s >= 1.99, "zoom to fit fills the view with the shape, up to 200 % (" + v.s.toFixed(2) + ")");
    await p.click("#viewBody [data-act=edg-zoom][data-v='100']"); ok(Math.abs((await st()).view.s - 1) < 1e-9, "100% button");
    await p.click("#viewBody [data-act=edg-zoom][data-v=in]"); ok(Math.abs((await st()).view.s - 1.25) < 1e-9, "+ zooms in");
    await key("Control+-"); ok(Math.abs((await st()).view.s - 1) < 1e-9, "Ctrl+- zooms out");
    await key("Shift+!"); ok((await st()).view.s >= 1.99, "Shift+1 fits");
    await p.mouse.click(...Object.values(await centre((await els(id))[0]))); await key("Shift+@"); ok((await st()).view.s >= 2, "Shift+2 zooms to the selection");
    // minimap: shows, and a click moves the view
    await p.click("#viewBody [data-act=edg-zoom][data-v='100']"); ok(await p.isVisible("#viewBody .edg-mini"), "the minimap shows once there is content");
    const before = (await st()).view; const mb = await p.locator("#viewBody .edg-mini").boundingBox(); await p.mouse.click(mb.x + 10, mb.y + 10); const after = (await st()).view;
    ok(before.tx !== after.tx || before.ty !== after.ty, "clicking the minimap moves the view");
    await p.click("#viewBody [data-act=edg-mini]"); ok(!(await p.isVisible("#viewBody .edg-mini")), "the minimap can be hidden");
    // the view is kept per page (device)
    await p.reload(); await ready(p); await ev(id => go("page-" + id), id); await wait(400);
    ok(Math.abs((await st()).view.tx - after.tx) < 2, "the view survives a reload");
  });

  await T("EDG-04", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // copy / paste through the real clipboard, also into another board
    const a = await board("A"); await key("s"); await box(0, 200, 100, 260); await key("s"); await box(200, 200, 300, 260);
    await key("Control+a"); await key("Control+c"); await key("Control+v"); await wait(200);
    let L = await els(a); ok(L.length === 4 && new Set(L.map(e => e.id)).size === 4, "Ctrl+C / Ctrl+V pastes copies with new ids");
    const b = await board("B"); await p.click("#viewBody .edg svg", { position: { x: 700, y: 500 } }); await key("Control+v"); await wait(200);
    L = await els(b); ok(L.length === 2 && L.every(e => e.type === "shape"), "the clipboard carries elements between boards");
    await key("Control+a"); await key("Control+x"); await wait(150); ok((await els(b)).length === 0, "Ctrl+X cuts");
    // plain text on the clipboard becomes a text element (elements file); an image on the clipboard becomes an image (EDG-12)
  });

  await T("EDG-05", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // touch at phone width: tap a tool, draw with a finger, pinch to zoom
    const id = await board();
    ok(await ev(() => { const t = document.querySelector(".edg-tools").getBoundingClientRect(); return t.right <= innerWidth && t.left >= 0 && document.documentElement.scrollWidth <= innerWidth; }), "the toolbar fits at 400 px (no page scroll)");
    await p.tap("#viewBody .edg-tools [data-v=shape]"); await wait();
    const cdp = await p.context().newCDPSession(p);
    const touch = async (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((q, i) => ({ x: q.x, y: q.y, id: i })) });
    await touch("touchStart", [{ x: 100, y: 300 }]); for (let i = 1; i <= 6; i++) await touch("touchMove", [{ x: 100 + i * 20, y: 300 + i * 15 }]); await touch("touchEnd", []); await wait(200);
    const L = await els(id); ok(L.length === 1 && L[0].w > 100, "a finger drag draws a shape: " + (L[0] && Math.round(L[0].w)));
    const s0 = (await st()).view.s;
    await touch("touchStart", [{ x: 150, y: 400 }, { x: 250, y: 400 }]); for (let i = 1; i <= 5; i++) await touch("touchMove", [{ x: 150 - i * 15, y: 400 }, { x: 250 + i * 15, y: 400 }]); await touch("touchEnd", []); await wait(150);
    ok((await st()).view.s > s0 * 1.5, "two fingers pinch-zoom: " + (await st()).view.s.toFixed(2));
  }, { width: 400, height: 800, touch: true });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n  ${fails.join("\n  ")}` : `\nedgeless.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
