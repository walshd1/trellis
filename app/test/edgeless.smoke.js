/* Edgeless whiteboards (js/edgeless*.js): real mouse, keyboard and touch. Test ids EDG-xx are cited in
   docs/benchmarks/FULL-AFFINE.md and app/CONTRACT.md "Edgeless whiteboards". Runs in any engine (TRELLIS_BROWSER,
   test/browser-lib.js); EDG-05's finger drag and pinch-zoom need CDP touch input, so only Chromium checks them.
   Run: node app/test/edgeless.smoke.js   (ONLY=EDG-01,EDG-02 runs some) */
"use strict";
const { browserType, grantClipboard, isChromium, skipChromiumOnly, settle } = require("./browser-lib.js");
const path = require("path");
const fs = require("fs");
const os = require("os");
const PC = require("./perf-calib"); // load-aware timing budgets (EDG-PERF)
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }).then(() => p.evaluate(() => Lazy.load("whiteboard"))); // the canvas is a Lazy group
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light", acceptDownloads: true, hasTouch: !!o.touch }, o.ctx || {})); await grantClipboard(ctx); // clipboard permissions in Chromium, a navigator.clipboard stand-in elsewhere (browser-lib.js)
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
  browser = await browserType.launch();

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
    await p.keyboard.down("Shift"); await p.mouse.click(...Object.values(await centre(L[1]))); await p.keyboard.up("Shift"); await settle(p);
    ok((await st()).sel.length === 3, "shift-click adds to the selection");
    await p.keyboard.down("Shift"); await p.mouse.click(...Object.values(await centre(L[1]))); await p.keyboard.up("Shift"); await settle(p);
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
    ok(/Selected/.test(await ev(async () => { await Lazy.load("a11y"); return document.querySelector("#a11yLive").textContent; })), "the selection is announced (aria-live)");
  });

  await T("EDG-03", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    const id = await board();
    await key("s"); await box(0, 0, 100, 100);
    const v0 = (await st()).view;
    // wheel pans, Ctrl+wheel zooms at the cursor, space-drag and middle-drag pan
    await p.mouse.move(600, 400); await p.mouse.wheel(0, 100); await settle(p);
    let v = (await st()).view; ok(Math.round(v.ty - v0.ty) === -100, "the wheel (trackpad scroll) pans");
    await p.keyboard.down("Control"); await p.mouse.wheel(0, -100); await p.keyboard.up("Control"); await settle(p);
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
    await p.reload(); await ready(p); await ev(id => go("page-" + id), id); await settle(p);
    ok(Math.abs((await st()).view.tx - after.tx) < 2, "the view survives a reload");
  });

  await T("EDG-04", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // copy / paste through the real clipboard, also into another board
    const a = await board("A"); await key("s"); await box(0, 200, 100, 260); await key("s"); await box(200, 200, 300, 260);
    await key("Control+a"); await key("Control+c"); await key("Control+v"); await settle(p);
    let L = await els(a); ok(L.length === 4 && new Set(L.map(e => e.id)).size === 4, "Ctrl+C / Ctrl+V pastes copies with new ids");
    const b = await board("B"); await p.click("#viewBody .edg svg", { position: { x: 700, y: 500 } }); await key("Control+v"); await settle(p);
    L = await els(b); ok(L.length === 2 && L.every(e => e.type === "shape"), "the clipboard carries elements between boards");
    await key("Control+a"); await key("Control+x"); await settle(p); ok((await els(b)).length === 0, "Ctrl+X cuts");
    // plain text on the clipboard becomes a text element (elements file); an image on the clipboard becomes an image (EDG-12)
  });

  await T("EDG-05", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // touch at phone width: tap a tool, draw with a finger, pinch to zoom
    const id = await board();
    ok(await ev(() => { const t = document.querySelector(".edg-tools").getBoundingClientRect(); return t.right <= innerWidth && t.left >= 0 && document.documentElement.scrollWidth <= innerWidth; }), "the toolbar fits at 400 px (no page scroll)");
    await p.tap("#viewBody .edg-tools [data-v=shape]"); await settle(p);
    if (isChromium) { // touch moves and two-finger touches need CDP Input.dispatchTouchEvent (Playwright's tap is one touch)
      const cdp = await p.context().newCDPSession(p);
      const touch = async (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((q, i) => ({ x: q.x, y: q.y, id: i })) });
      await touch("touchStart", [{ x: 100, y: 300 }]); for (let i = 1; i <= 6; i++) await touch("touchMove", [{ x: 100 + i * 20, y: 300 + i * 15 }]); await touch("touchEnd", []); await settle(p);
      const L = await els(id); ok(L.length === 1 && L[0].w > 100, "a finger drag draws a shape: " + (L[0] && Math.round(L[0].w)));
      const s0 = (await st()).view.s;
      await touch("touchStart", [{ x: 150, y: 400 }, { x: 250, y: 400 }]); for (let i = 1; i <= 5; i++) await touch("touchMove", [{ x: 150 - i * 15, y: 400 }, { x: 250 + i * 15, y: 400 }]); await touch("touchEnd", []); await settle(p);
      ok((await st()).view.s > s0 * 1.5, "two fingers pinch-zoom: " + (await st()).view.s.toFixed(2));
    } else skipChromiumOnly("EDG-05", "CDP touch input: finger drag and pinch-zoom");
  }, { width: 400, height: 800, touch: true });

  await T("EDG-10", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre, tool }) => {
    // text, sticky notes and shape text: typed with the keyboard, drawn as escaped SVG text
    const id = await board();
    await key("t"); const at = await scr(100, 300); await p.mouse.click(at.x, at.y); await settle(p);
    await p.keyboard.type("<b>Hello</b> & world"); await key("Escape");
    let L = await els(id); ok(L.length === 1 && L[0].type === "text" && L[0].text === "<b>Hello</b> & world", "T, click and type adds a text element");
    ok(await ev(() => { const t = document.querySelector(".edg-layer text"); return !!t && t.textContent.includes("<b>Hello</b>") && !document.querySelector(".edg-layer b"); }), "its text renders as text, never as HTML");
    await tool("sticky"); await p.click("#viewBody .edg-sub [data-v='sticky:pink']"); const sat = await scr(400, 300); await p.mouse.click(sat.x, sat.y); await settle(p);
    await p.keyboard.type("Buy milk"); await key("Escape");
    L = await els(id); const sticky = L.find(e => e.type === "sticky"); ok(sticky && sticky.text === "Buy milk" && sticky.style.fill === "pink", "a pink sticky note with text");
    await key("s"); await box(100, 450, 300, 550); await key("Enter"); await p.keyboard.type("Inside"); await key("Escape");
    L = await els(id); ok(L.find(e => e.type === "shape").text === "Inside", "Enter edits the selected shape's text");
    // double-click on empty canvas adds a text element; an empty text element is dropped
    const dc = await scr(700, 600); await p.mouse.dblclick(dc.x, dc.y); await settle(p); await key("Escape");
    ok((await els(id)).length === 3, "an empty text element is not kept");
    // fill colour via the inspector swatches
    await p.mouse.click(...Object.values(await centre(L.find(e => e.type === "shape"))));
    await p.click("#viewBody .edg-insp [data-v='sw-fill']"); await p.click("#viewBody .edg-insp [data-act=edg-set][data-k=fill][data-v=green]");
    ok((await els(id)).find(e => e.type === "shape").style.fill === "green", "the fill swatch recolours the shape");
    await p.selectOption("#viewBody .edg-insp select[data-k=dash]", "dash"); ok((await els(id)).find(e => e.type === "shape").style.dash === "dash", "stroke style: dashed");
    await key("Escape"); await key("s"); await box(400, 450, 500, 520);
    const last = (await els(id)).filter(e => e.type === "shape").pop(); ok(last.style.fill === "green" && last.style.dash === "dash", "the next shape takes the style last used for shapes (default style per tool)");
  });

  await T("EDG-11", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // connectors attach to shapes, follow them when they move, carry arrowheads and a label; three line shapes
    const id = await board();
    await key("s"); await box(100, 200, 260, 300); await key("s"); await box(500, 400, 660, 500);
    let [a, b] = await els(id);
    await key("c"); await drag(await centre(a), await centre(b));
    let c = (await els(id)).find(e => e.type === "connector");
    ok(c && c.from.id === a.id && c.to.id === b.id && c.ea === "arrow", "C, drag from shape to shape: an attached arrow");
    ok(Math.round(c.x) === 260 || c.w > 100, "its stored box covers the route");
    const p0 = await ev(() => document.querySelector(".edg-layer g[data-id] path").getAttribute("d"));
    await key("Enter"); await p.keyboard.type("next"); await key("Enter");
    c = (await els(id)).find(e => e.type === "connector"); ok(c.text === "next", "Enter adds a label");
    // move shape b: the connector follows
    await key("Escape"); await drag(await centre(b), await scr(b.x + b.w / 2 + 100, b.y + b.h / 2 - 150));
    const cAfter = (await els(id)).find(e => e.type === "connector");
    ok(cAfter.to.id === b.id && Math.round(cAfter.x + cAfter.w) > Math.round(c.x + c.w), "after moving the shape the connector still ends on it (box " + Math.round(c.x + c.w) + " → " + Math.round(cAfter.x + cAfter.w) + ")");
    ok(await ev(() => !!document.querySelector(".edg-layer text tspan") && [...document.querySelectorAll(".edg-layer tspan")].some(t => t.textContent === "next")), "the label is drawn");
    // line shape and arrowheads in the inspector
    await p.mouse.click(...Object.values(await scr(cAfter.x + 1, cAfter.y + cAfter.h / 2))).catch(() => {});
    await ev(id => { Edgeless.state.sel = new Set([id]); Edgeless._.onSelect(); }, c.id);
    await p.selectOption("#viewBody .edg-insp select[data-k=mode]", "curve"); await p.selectOption("#viewBody .edg-insp select[data-k=sa]", "circle");
    c = (await els(id)).find(e => e.type === "connector"); ok(c.mode === "curve" && c.sa === "circle", "curve line with a circle at the start");
    // the canvas is redrawn on a later frame than the change is stored: wait for it
    await p.waitForFunction(() => /C/.test([...document.querySelectorAll(".edg-layer path")].map(x => x.getAttribute("d")).join(" ")), null, { timeout: 5000 }).catch(() => {});
    ok(/C/.test(await ev(() => [...document.querySelectorAll(".edg-layer path")].map(x => x.getAttribute("d")).join(" "))), "drawn as a Bézier curve");
    await p.selectOption("#viewBody .edg-insp select[data-k=mode]", "straight"); c = (await els(id)).find(e => e.type === "connector"); ok(c.mode === "straight", "straight line"); void p0;
    // deleting a shape detaches the connector (it keeps its last point)
    await p.mouse.click(...Object.values(await centre((await els(id)).find(e => e.id === a.id)))); await key("Delete");
    c = (await els(id)).find(e => e.type === "connector"); ok(c && !c.from.id && typeof c.from.x === "number", "deleting the shape leaves the connector with a free end");
  });

  await T("EDG-12", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre, tool }) => {
    // pen and highlighter (smoothed), eraser, images by upload, paste and drop
    const id = await board();
    await key("p"); const pts = []; for (let i = 0; i <= 30; i++) pts.push(await scr(100 + i * 8, 300 + Math.sin(i / 3) * 40));
    await p.mouse.move(pts[0].x, pts[0].y); await p.mouse.down(); for (const q of pts) await p.mouse.move(q.x, q.y); await p.mouse.up(); await settle(p);
    let L = await els(id); const pen = L[0]; ok(pen.type === "stroke" && pen.tool === "pen" && pen.pts.length >= 6 && pen.pts.length <= 62, "P draws a pen stroke, simplified to " + pen.pts.length / 2 + " points");
    ok(await ev(() => /Q/.test(document.querySelector(".edg-layer path").getAttribute("d"))), "drawn as a smooth curve");
    ok((await st()).tool === "pen", "the pen stays the current tool");
    await key("Shift+P"); ok((await st()).tool === "highlighter", "Shift+P: highlighter");
    await drag(await scr(100, 500), await scr(400, 520), { steps: 12 });
    L = await els(id); const hl = L.find(e => e.tool === "highlighter"); ok(hl && hl.style.sw >= 10 && hl.style.op < 1, "a wide translucent highlighter stroke");
    await key("s"); await box(600, 300, 700, 400);
    await key("e"); await drag(await scr(250, 250), await scr(250, 560), { steps: 20 });
    L = await els(id); ok(L.length === 1 && L[0].type === "shape", "E, drag across: the eraser removes both strokes (not the shape)");
    await key("Control+z"); ok((await els(id)).length === 3, "one undo brings both strokes back");
    // image upload through the toolbar's file picker
    const png = path.join(os.tmpdir(), "edg-test.png");
    const b64 = await ev(() => { const c = document.createElement("canvas"); c.width = 60; c.height = 40; const x = c.getContext("2d"); x.fillStyle = "#e33"; x.fillRect(0, 0, 60, 40); x.fillStyle = "#33e"; x.fillRect(10, 10, 20, 20); return c.toDataURL("image/png").split(",")[1]; });
    fs.writeFileSync(png, Buffer.from(b64, "base64"));
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click("#viewBody .edg-tools [data-v=image]")]); await fc.setFiles(png); await wait(500);
    L = await els(id); const img = L.find(e => e.type === "image"); ok(!!img, "the image tool's file picker adds an image");
    const att = await ev(([id, a]) => (AFP.get(id).attachments || []).find(x => x.id === a), [id, img.att]);
    ok(att && /^data:image\/png;base64,/.test(att.data), "stored as a page attachment (data URL)");
    ok(await ev(() => /^data:image\/png/.test(document.querySelector(".edg-layer image").getAttribute("href"))), "drawn from the attachment");
    // paste an image from the clipboard and drop a file
    await p.click("#viewBody .edg svg", { position: { x: 900, y: 650 } });
    await ev(async () => { const b = await (await fetch(document.querySelector(".edg-layer image").getAttribute("href"))).blob(); const dt = new DataTransfer(); dt.items.add(new File([b], "p.png", { type: "image/png" })); document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true })); });
    await wait(500); ok((await els(id)).filter(e => e.type === "image").length === 2, "an image on the clipboard pastes as an image");
    await ev(async () => { const b = await (await fetch(document.querySelector(".edg-layer image").getAttribute("href"))).blob(); const dt = new DataTransfer(); dt.items.add(new File([b], "d.png", { type: "image/png" })); const r = document.querySelector(".edg").getBoundingClientRect(); document.querySelector(".edg").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 300, clientY: r.top + 300 })); });
    await wait(500); ok((await els(id)).filter(e => e.type === "image").length === 3, "a dropped picture file becomes an image");
    // an SVG file is refused (it could carry script)
    const svg = path.join(os.tmpdir(), "edg-test.svg"); fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const [fc2] = await Promise.all([p.waitForEvent("filechooser"), p.click("#viewBody .edg-tools [data-v=image]")]); await fc2.setFiles(svg); await wait(400);
    ok((await els(id)).filter(e => e.type === "image").length === 3, "an SVG file is refused");
  });

  await T("EDG-20", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // frames hold what lies in them; the navigator lists them and reorders them
    const id = await board();
    await key("s"); await box(150, 250, 250, 330); await key("s"); await box(620, 250, 700, 330);
    await key("f"); await box(100, 200, 500, 500);
    let L = await els(id); const fr = L.find(e => e.type === "frame"); ok(fr && fr.title === "Frame 1" && typeof fr.fo === "string", "F, drag: a frame titled Frame 1 with a presentation order");
    // drag the frame by its title: the shape inside moves along, the one outside stays
    const t = await scr(fr.x + 20, fr.y - 12); await drag(t, { x: t.x + 60, y: t.y + 40 });
    L = await els(id); const inS = L.find(e => e.type === "shape" && e.x < 580), outS = L.find(e => e.type === "shape" && e.x >= 580);
    ok(Math.round(L.find(e => e.type === "frame").x) === 160 && Math.round(inS.x) === 210 && Math.round(outS.x) === 620, "moving the frame moves its contents only");
    // rename by double-clicking the title
    await p.mouse.dblclick(t.x + 60, t.y + 40); await p.keyboard.press("Control+a"); await p.keyboard.type("Intro"); await key("Enter");
    ok((await els(id)).find(e => e.type === "frame").title === "Intro", "double-click the title to rename it");
    // a second frame from the selection (context menu), then the navigator reorders and jumps
    await key("Escape"); await p.mouse.click(...Object.values(await centre(outS))); await p.mouse.click(...Object.values(await centre(outS)), { button: "right" });
    await p.click("#viewBody .edg-menu [data-act=edg-frame-sel]");
    ok((await els(id)).filter(e => e.type === "frame").length === 2, "Put in a new frame (context menu) frames the selection");
    await p.click("#viewBody .edg-tr [data-act=edg-nav]");
    let names = await ev(() => [...document.querySelectorAll(".edg-panel .edg-fgo")].map(b => b.textContent));
    ok(names.length === 2 && /Intro/.test(names[0]) && /Frame 2/.test(names[1]), "the frame navigator lists the frames in order: " + names.join(" | "));
    await p.click(".edg-panel [data-act=edg-frame-mv][data-v$=':1']");
    names = await ev(() => [...document.querySelectorAll(".edg-panel .edg-fgo")].map(b => b.textContent)); ok(/Frame 2/.test(names[0]), "Move down reorders: " + names.join(" | "));
    await p.click(".edg-panel .edg-fgo >> nth=1"); ok((await st()).sel.length === 1 && (await st()).view.s > 1, "a frame in the list zooms to it");
  });

  await T("EDG-21", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // group / ungroup, align / distribute, layer order, lock
    const id = await board();
    await key("s"); await box(100, 200, 200, 260); await key("s"); await box(300, 240, 380, 320); await key("s"); await box(520, 180, 600, 230);
    await key("Control+a"); await key("Control+g");
    let L = await els(id); const gr = L.find(e => e.type === "group"); ok(gr && L.filter(e => e.group === gr.id).length === 3, "Ctrl+G groups the selection (a group element)");
    await key("Escape"); await p.mouse.click(...Object.values(await centre(L[0]))); ok((await st()).sel.length === 3, "clicking one element selects its whole group");
    await drag(await centre(L[0]), await scr(L[0].x + 50 + 50, L[0].y + 30 + 20)); L = await els(id);
    ok(Math.round(L[2].x) === 570, "the group moves together");
    await key("Control+Shift+G"); L = await els(id); ok(!L.some(e => e.type === "group") && !L.some(e => e.group), "Ctrl+Shift+G ungroups");
    // align left and distribute horizontally via the inspector menu
    await key("Control+a"); await p.click("#viewBody .edg-insp [data-act=edg-align-m]"); await p.click("#viewBody .edg-menu [data-act=edg-align][data-v=top]");
    L = await els(id).then(l => l.filter(e => e.type === "shape")); ok(new Set(L.map(e => Math.round(e.y))).size === 1, "Align top lines up the tops");
    await p.click("#viewBody .edg-insp [data-act=edg-align-m]"); await p.click("#viewBody .edg-menu [data-act=edg-align][data-v=dist-h]");
    L = (await els(id)).filter(e => e.type === "shape").sort((a, b) => a.x - b.x); const g1 = L[1].x - (L[0].x + L[0].w), g2 = L[2].x - (L[1].x + L[1].w);
    ok(Math.abs(g1 - g2) < 0.01, "Distribute horizontally evens the gaps (" + g1.toFixed(1) + " / " + g2.toFixed(1) + ")");
    await p.click("#viewBody .edg-insp [data-act=edg-align-m]"); await p.click("#viewBody .edg-menu [data-act=edg-align][data-v=left]");
    L = (await els(id)).filter(e => e.type === "shape"); ok(new Set(L.map(e => Math.round(e.x))).size === 1, "Align left");
    // layer order: the first shape to the front with Ctrl+], back with Ctrl+[
    await key("Escape"); const first = L[0]; await ev(i => { Edgeless.state.sel = new Set([i]); Edgeless._.onSelect(); }, first.id);
    await key("Control+]"); let order = await ev(() => [...document.querySelectorAll(".edg-layer > g")].map(g => g.dataset.id)); ok(order[order.length - 1] === first.id, "Ctrl+] brings it to the front");
    await key("["); order = await ev(() => [...document.querySelectorAll(".edg-layer > g")].map(g => g.dataset.id)); ok(order[order.length - 2] === first.id, "[ sends it one step back");
    await key("Control+["); order = await ev(() => [...document.querySelectorAll(".edg-layer > g")].map(g => g.dataset.id)); ok(order[0] === first.id, "Ctrl+[ sends it to the back");
    // lock: no move, no delete; unlock again
    await key("s"); await box(800, 380, 880, 440); const lk = (await els(id)).slice(-1)[0];
    await key("Control+Shift+L"); ok((await els(id)).find(e => e.id === lk.id).locked === true, "Ctrl+Shift+L locks");
    const before = (await els(id)).find(e => e.id === lk.id); await drag(await centre(before), await scr(before.x + 200, before.y + 200)); await key("Delete");
    const after = (await els(id)).find(e => e.id === lk.id); ok(after && after.x === before.x, "a locked element neither moves nor deletes");
    await p.click("#viewBody .edg-insp [data-act=edg-lock]"); ok(!(await els(id)).find(e => e.id === lk.id).locked, "the inspector's lock button unlocks");
  });

  await T("EDG-22", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // snapping guides to other elements' edges and centres, and the grid
    const id = await board();
    await key("s"); await box(100, 200, 200, 300); await key("s"); await box(400, 420, 480, 470);
    let L = await els(id);
    const from = await centre(L[1]); await p.mouse.move(from.x, from.y); await p.mouse.down();
    const to = await scr(L[1].x + L[1].w / 2 - (400 - 203), L[1].y + L[1].h / 2 - 50); await p.mouse.move(to.x, to.y, { steps: 6 });
    const guides = await ev(() => document.querySelectorAll(".edg-guide").length); await p.mouse.up(); await settle(p);
    L = await els(id); ok(Math.round(L[1].x) === 200 && guides >= 1, "dragging near another shape's edge snaps to it (x " + L[1].x + ") and shows a guide");
    await p.click("#viewBody .edg-tr [data-act=edg-grid]"); ok(await ev(() => document.querySelector(".edg").classList.contains("edg-gridon")), "the grid toggle shows the grid");
    await key("s"); await box(703, 303, 783, 353); L = await els(id); const c = L[2];
    await drag(await centre(c), await scr(c.x + c.w / 2 + 31, c.y + c.h / 2 + 12)); L = await els(id);
    ok(L[2].x % 20 === 0 && L[2].y % 20 === 0, "with the grid on, moves snap to 20-unit steps (" + L[2].x + ", " + L[2].y + ")");
  });

  await T("EDG-30", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // doc → edgeless: the page's text becomes a note, editable in place with the block editor; back to Page shows the edit
    const id = await board("Plan", "# Goals\n\nShip the board");
    let L = await els(id); const note = L.find(e => e.type === "note");
    ok(note && note.doc === id, "switching a page with text to edgeless puts its body on the canvas as a note");
    ok(await ev(() => /Goals/.test(document.querySelector(".edg-html .edg-note").textContent) && !!document.querySelector(".edg-html .edg-note h1")), "the note renders the page's Markdown (heading)");
    await p.mouse.dblclick(...Object.values(await scr(note.x + 60, note.y + 80))); await settle(p);
    ok(await ev(() => !!document.querySelector(".edg-note-ed [contenteditable=true]")), "double-click opens the block editor inside the note");
    await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.type("Edited on the board"); await settle(p);
    await key("Escape"); await settle(p);
    ok(/Edited on the board/.test(await ev(id => { W9P.flush(); return AFP.get(id).body; }, id)), "the edit writes the page body");
    await p.click("#viewBody .edg-top [data-act=edg-mode][data-v=doc]"); await settle(p);
    ok(await ev(() => !document.querySelector("#viewBody .edg") && /Edited on the board/.test(document.querySelector("#viewBody .afp-doc").textContent)), "Page mode shows the same text");
    ok(await ev(id => AFP.get(id).mode === "doc", id), "mode back to doc");
    await p.click(`#viewBody [data-act="edg-mode"][data-v="edgeless"]`); await settle(p);
    ok((await els(id)).filter(e => e.type === "note").length === 1, "switching again keeps the one note (no duplicate)");
    // N adds a note of its own text
    await key("n"); await p.mouse.click(1150, 700); await settle(p); await p.keyboard.type("Own note"); await key("Escape"); await settle(p);
    L = await els(id); ok(L.some(e => e.type === "note" && e.md === "Own note"), "N adds a note with its own text");
  });

  await T("EDG-31", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // linked-doc cards and page notes; links from a doc to a board element open the board focused there
    const other = await ev(() => AFP.create({ title: "Reading list", body: "Dune\n\nNeuromancer" }).id);
    const id = await board("Board");
    await p.click("#viewBody [data-act=edg-link]"); await p.fill("#edg-pq", "Reading");
    await p.click(`#modalWrap [data-act=edg-link-add][data-v="${other}"][data-k=embed]`); await settle(p);
    let L = await els(id); const card = L.find(e => e.type === "embed"); ok(card && card.doc === other, "a page added as a card");
    ok(/Reading list/.test(await ev(() => document.querySelector(".edg-card").textContent)), "the card shows the page title and text");
    await p.click("#viewBody [data-act=edg-link]"); await p.click(`#modalWrap [data-act=edg-link-add][data-v="${other}"][data-k=note]`); await settle(p);
    ok((await els(id)).some(e => e.type === "note" && e.doc === other), "a page added as a note");
    // copy a link to a frame and paste it into another page: a chip that opens the board focused on the frame
    await key("f"); await drag({ x: 400, y: 600 }, { x: 700, y: 760 }); const fr = (await els(id)).find(e => e.type === "frame");
    await ev(i => { Edgeless.state.sel = new Set([i]); Edgeless._.onSelect(); }, fr.id);
    await p.click("#viewBody .edg-insp [data-act=edg-menu]"); await p.click("#viewBody .edg-menu [data-act=edg-copylink]");
    const tok = await ev(() => Edgeless.state.lastLink); ok(new RegExp("^\\[\\[edgeless:" + id + "~" + fr.id + "\\|Frame 1\\]\\]$").test(tok), "Copy link to element: " + tok);
    const doc = await ev(t => AFP.create({ title: "Notes", body: "See " + t }).id, tok);
    await ev(d => go("page-" + d), doc); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .edg-chip")), "the pasted link renders as a chip in the page");
    await p.click("#viewBody .edg-chip"); await settle(p);
    ok(await ev(([id, f]) => location.hash === "#page-" + id + "~" + f && !!Edgeless.state && Edgeless.state.sel.has(f), [id, fr.id]), "clicking it opens the board with the frame selected and in view");
    ok(await ev(d => { W9P.flush(); return /\[\[edgeless:/.test(AFP.get(d).body); }, doc), "the page keeps the link token in its Markdown");
  });

  await T("EDG-40", async ({ p, ok, ev, wait, board, els, st, key, box, scr, drag, centre }) => {
    // mind maps built with the keyboard: Tab child, Enter sibling, collapse, layouts, styles, re-parent by drag, outline
    const id = await board();
    await key("m"); await p.mouse.click(500, 400); await settle(p);
    let L = await els(id); const root = L.find(e => e.type === "mindmap"); ok(root && L.filter(e => e.type === "mmnode").length === 2, "M, click: a mind map with a centre and two topics");
    await ev(r => { Edgeless.state.sel = new Set([r]); Edgeless._.onSelect(); }, root.id);
    await key("Tab"); await p.keyboard.type("Gear"); await key("Enter");
    await key("Enter"); await p.keyboard.type("Food"); await key("Enter");
    await key("Tab"); await p.keyboard.type("Snacks"); await key("Tab"); await p.keyboard.type("Nuts"); await key("Enter");
    L = await els(id); const by = t => L.find(e => e.text === t);
    ok(by("Gear") && by("Gear").parent === root.id, "Tab on the centre adds a child (typed: Gear)");
    ok(by("Food") && by("Food").parent === root.id && by("Food").ord > by("Gear").ord, "Enter adds a sibling after it (Food)");
    ok(by("Snacks").parent === by("Food").id && by("Nuts").parent === by("Snacks").id, "Tab while typing commits and adds a child (Snacks → Nuts)");
    const pos = await ev(() => { const s = Edgeless.state; return [...s.els.values()].filter(e => e.type === "mmnode").map(e => ({ t: e.text, g: s.geo.get(e.id) })); });
    const g = t => pos.find(x => x.t === t).g; ok(g("Nuts").x > g("Snacks").x && g("Snacks").x > g("Food").x, "laid out to the right, level by level");
    // arrows move between nodes; Ctrl+. collapses
    await key("ArrowLeft"); await key("ArrowLeft"); ok((await st()).sel[0] === by("Food").id, "← goes to the parent");
    await key("Control+."); L = await els(id); ok(L.find(e => e.text === "Food").collapsed === true, "Ctrl+. collapses a branch");
    ok(await ev(n => !Edgeless.state.geo.has(n), by("Snacks").id), "its children are hidden");
    await key("Control+."); ok(!(await els(id)).find(e => e.text === "Food").collapsed, "and expands it again");
    // layouts and styles from the inspector
    for (const lay of ["left", "balanced", "radial"]) {
      await p.selectOption("#viewBody .edg-insp select[data-k=mm-layout]", lay);
      ok((await els(id)).find(e => e.type === "mindmap").layout === lay, "layout: " + lay);
    }
    // the geometry is redrawn on the next frame: wait for it (a busy CI machine read the old layout)
    const sides = await p.waitForFunction(r => { const s = Edgeless.state; const v = [...s.els.values()].filter(e => e.type === "mmnode" && e.parent === r).map(e => Math.sign(s.geo.get(e.id).x - s.geo.get(r).x)); return v.includes(1) && v.includes(-1) ? v : false; }, root.id, { timeout: 8000 }).then(h => h.jsonValue(), () => []);
    ok(sides.includes(1) && sides.includes(-1), "radial / balanced use both sides");
    await p.selectOption("#viewBody .edg-insp select[data-k=mm-layout]", "right");
    await p.selectOption("#viewBody .edg-insp select[data-k=mm-style]", "1"); ok((await els(id)).find(e => e.type === "mindmap").ms === 1, "style: colourful");
    // drag Nuts onto Gear: re-parented (after the "right" layout is drawn: two frames, so the geometry is current)
    await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const geo = await ev(() => { const s = Edgeless.state; const o = {}; s.els.forEach((e, i) => { if (s.geo.has(i)) o[e.text || i] = s.geo.get(i); }); return o; });
    const c = q => scr(q.x + q.w / 2, q.y + q.h / 2);
    await drag(await c(geo.Nuts), await c(geo.Gear), { steps: 10 });
    L = await els(id); ok(L.find(e => e.text === "Nuts").parent === L.find(e => e.text === "Gear").id, "dragging a node onto another re-parents it");
    // the whole map moves with its centre
    const r0 = (await els(id)).find(e => e.type === "mindmap"); await drag(await c(geo[r0.text]), await scr(geo[r0.text].x + geo[r0.text].w / 2 + 40, geo[r0.text].y + geo[r0.text].h / 2));
    const moved = await ev(() => { const s = Edgeless.state; const n = [...s.els.values()].find(e => e.text === "Gear"); return s.geo.get(n.id).x; }); ok(Math.round(moved - geo.Gear.x) === 40, "moving the centre moves the map");
    // copy as outline, and a bulleted list pasted onto the board becomes a map
    await ev(r => { Edgeless.state.sel = new Set([r]); Edgeless._.onSelect(); }, root.id);
    await p.click("#viewBody .edg-insp [data-act=edg-mm-outline]"); const md = await ev(() => Edgeless.state.lastOutline);
    ok(/^- Central topic\n  - Topic 1/.test(md) && /\n    - Nuts/.test(md), "Copy as outline gives a bulleted list:\n" + md);
    await ev(() => { const dt = new DataTransfer(); dt.setData("text/plain", "- Trip\n  - Tent\n  - Stove\n    - Gas"); document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true })); });
    await settle(p); L = await els(id); const trip = L.find(e => e.type === "mindmap" && e.text === "Trip");
    ok(trip && L.filter(e => e.map === trip.id).length === 3, "a pasted bulleted list becomes a mind map");
    // Delete on a node removes its branch; on the centre removes the map
    await ev(r => { Edgeless.state.sel = new Set([r]); Edgeless._.onSelect(); }, trip.id); await key("Delete");
    ok(!(await els(id)).some(e => e.map === trip.id || e.id === trip.id), "deleting the centre removes the whole map");
  });

  await T("EDG-50", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // presentation: frames as full-screen slides in navigator order, keyboard navigation, counter, exit
    const id = await board();
    await key("f"); await box(0, 200, 300, 400); await key("f"); await box(400, 200, 700, 400); await key("f"); await box(0, 450, 300, 600);
    await key("t"); await p.mouse.click(...Object.values(await scr(50, 260))); await p.keyboard.type("Slide one"); await key("Escape");
    const slides = await ev(() => Edgeless.framesToSlides());
    ok(slides.length === 3 && slides[0].title === "Frame 1" && slides[0].elementIds.length === 1, "framesToSlides(): 3 slides, the first holds the text");
    await p.click("#viewBody [data-act=edg-present]"); await settle(p);
    ok(await p.isVisible(".edg-pres") && (await p.textContent(".edg-pres .edg-pc")) === "1 / 3", "Present opens slide 1 / 3");
    const vb0 = await ev(() => document.querySelector(".edg-pres svg").getAttribute("viewBox"));
    await key("ArrowRight"); ok((await p.textContent(".edg-pres .edg-pc")) === "2 / 3", "→ next slide");
    ok(await ev(v => document.querySelector(".edg-pres svg").getAttribute("viewBox") !== v, vb0), "the view moves to the next frame");
    await key("Space"); ok((await p.textContent(".edg-pres .edg-pc")) === "3 / 3", "Space: next"); await key("ArrowRight"); ok((await p.textContent(".edg-pres .edg-pc")) === "3 / 3", "stops at the last slide");
    await key("Home"); ok((await p.textContent(".edg-pres .edg-pc")) === "1 / 3", "Home: first");
    ok(await ev(() => /Slide one/.test(document.querySelector(".edg-pres svg").textContent) && !document.querySelector(".edg-pres script")), "slides show the board's content");
    await p.click(".edg-pres [data-act=edg-pres-exit]"); await settle(p); ok(!(await p.isVisible(".edg-pres")), "the exit button leaves");
    // reorder in the navigator, then present from the navigator: order follows it
    await p.click("#viewBody .edg-tr [data-act=edg-nav]"); await p.click(".edg-panel [data-act=edg-frame-mv][data-v$=':1'] >> nth=0");
    await p.click(".edg-panel [data-act=edg-present] >> nth=0"); await settle(p);
    ok((await p.textContent(".edg-pres .edg-pt")) === "Frame 2", "after reordering, the first slide is Frame 2");
    await key("Escape"); ok(!(await p.isVisible(".edg-pres")), "Esc leaves");
    ok(await ev(id => Edgeless.slides(id).map(s => s.title).join(","), id) === "Frame 2,Frame 1,Frame 3", "Edgeless.slides(pageId) gives the same order for any page");
  });

  await T("EDG-60", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // export the board, a frame and the selection as PNG / SVG / PDF; each file checked
    const id = await board("Export me");
    await key("f"); await box(0, 200, 400, 450); await key("s"); await box(40, 260, 200, 360); await key("Enter"); await p.keyboard.type("<script>alert(1)</script>"); await key("Escape");
    await key("p"); await drag(await scr(250, 300), await scr(350, 400));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edg-ex-"));
    const grab = async v => { await p.click("#viewBody [data-act=edg-export-m]"); const [d] = await Promise.all([p.waitForEvent("download"), p.click(`#viewBody .edg-menu [data-act=edg-export][data-v="${v}"]`)]); const f = path.join(dir, d.suggestedFilename()); await d.saveAs(f); return f; };
    const png = await grab("png:board"); const b = fs.readFileSync(png);
    const W = b.readUInt32BE(16), H = b.readUInt32BE(20);
    ok(b.slice(1, 4).toString() === "PNG" && W > 800 && H > 500, "PNG export: a real PNG at 2× (" + W + " × " + H + ")");
    const svgF = await grab("svg:board"); const svg = fs.readFileSync(svgF, "utf8");
    const parsed = await ev(t => { const d = new DOMParser().parseFromString(t, "image/svg+xml"); return { err: !!d.querySelector("parsererror"), root: d.documentElement.nodeName, scripts: d.querySelectorAll("script").length, fo: d.querySelectorAll("foreignObject").length, on: [...d.querySelectorAll("*")].some(n => [...n.attributes].some(a => /^on/i.test(a.name))), ext: [...d.querySelectorAll("[href]")].some(n => !/^data:image\//.test(n.getAttribute("href"))), text: d.documentElement.textContent }; }, svg);
    ok(!parsed.err && parsed.root === "svg" && parsed.scripts === 0 && parsed.fo === 0 && !parsed.on && !parsed.ext, "SVG export parses, with no script, foreignObject, event attribute or outside link");
    ok(/<script>alert\(1\)<\/script>/.test(parsed.text) && !/<script/i.test(svg), "a shape's text that looks like a script is plain text in the SVG");
    ok(!/var\(--/.test(svg), "colours are resolved (no CSS variables)");
    const pdfF = await grab("pdf:board"); const pdf = fs.readFileSync(pdfF);
    ok(pdf.slice(0, 5).toString() === "%PDF-", "PDF export: a PDF file");
    const { execFileSync } = require("child_process");
    let info = ""; try { info = execFileSync("pdfinfo", [pdfF], { encoding: "utf8" }); } catch (e) { info = "ERR " + e.message; }
    ok(/Pages:\s+1/.test(info), "the PDF opens (pdfinfo): one page per frame");
    let txt = ""; try { txt = execFileSync("pdftotext", [pdfF, "-"], { encoding: "utf8" }); } catch (e) { txt = ""; }
    ok(/Frame 1/.test(txt), "the page carries the frame's title as text");
    // the selected frame and the selection
    const fr = (await els(id)).find(e => e.type === "frame"); await ev(i => { Edgeless.state.sel = new Set([i]); Edgeless._.onSelect(); }, fr.id);
    const fpng = fs.readFileSync(await grab("png:frame")); ok(fpng.readUInt32BE(16) === 800 && fpng.readUInt32BE(20) === 500, "the selected frame as PNG: exactly its area at 2× (800 × 500)");
    const fsvg = fs.readFileSync(await grab("svg:frame"), "utf8"); ok(/viewBox="0 200 400 250"/.test(fsvg), "the selected frame as SVG: its area");
    const shape = (await els(id)).find(e => e.type === "shape"); await ev(i => { Edgeless.state.sel = new Set([i]); Edgeless._.onSelect(); }, shape.id);
    const ssvg = fs.readFileSync(await grab("svg:sel"), "utf8"); ok(!/<path[^>]+Q/.test(ssvg) && /<rect/.test(ssvg), "the selection as SVG holds only the selection (no pen stroke)");
    // a hostile element (forged in storage) never reaches the export, and the board still draws
    await ev(id => { const pg = AFP.get(id); pg.edgeless = pg.edgeless.concat([{ id: "evil1", type: "image", att: "x", onload: "alert(1)" }, { id: "evil2", type: "foreign", html: "<script>alert(2)</script>" }, { id: "evil3", type: "text", text: "ok", x: 1e308 }]); W9P.save(pg); }, id);
    await settle(p); const svg2 = fs.readFileSync(await grab("svg:board"), "utf8");
    ok(!/alert\(2\)/.test(svg2) && !/evil/.test(svg2) && !/<script/i.test(svg2) && !/onload/.test(svg2), "invalid elements are neither drawn nor exported");
  });

  await T("EDG-70", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // templates: kanban, flowchart, mind map, retrospective; save a selection as a template; the whiteboards list
    const id = await board();
    const counts = {};
    for (const k of ["kanban", "flowchart", "mindmap", "retro"]) {
      const before = (await els(id)).length;
      await p.click("#viewBody [data-act=edg-templates]"); await p.click(`#modalWrap [data-act=edg-tpl][data-v="b:${k}"]`); await settle(p);
      counts[k] = (await els(id)).length - before;
    }
    const L = await els(id);
    ok(counts.kanban === 9 && L.filter(e => e.type === "frame").length >= 6, "kanban template: three frames with cards (" + counts.kanban + " elements)");
    ok(counts.flowchart === 9 && L.filter(e => e.type === "connector" && e.from.id && e.to.id).length === 4, "flowchart template: shapes joined by attached connectors");
    ok(counts.mindmap === 5 && L.some(e => e.type === "mindmap"), "mind map template");
    ok(counts.retro === 6, "retrospective template");
    // save the selection as a template and insert it on another board
    await key("Escape"); const card = L.find(e => e.type === "sticky"); await ev(i => { Edgeless.state.sel = new Set([i]); Edgeless._.onSelect(); }, card.id);
    await p.click("#viewBody .edg-insp [data-act=edg-menu]"); await p.click("#viewBody .edg-menu [data-act=edg-tpl-save]");
    await p.fill("#edg-tpl-name", "Sticky"); await p.click("#modalWrap [data-act=edg-tpl-save-do]"); await settle(p);
    ok(await ev(() => S.settings.edgTemplates.length === 1 && S.settings.edgTemplates[0].name === "Sticky"), "Save as template stores the selection in the settings (it syncs)");
    const id2 = await board("Second");
    await p.click("#viewBody [data-act=edg-templates]"); await p.click("#modalWrap [data-act=edg-tpl][data-v^='u:']"); await settle(p);
    ok((await els(id2)).length === 1 && (await els(id2))[0].type === "sticky", "a saved template inserts on another board");
    // the whiteboards list and New whiteboard
    await ev(() => go("edgeless")); await settle(p);
    const rows = await ev(() => [...document.querySelectorAll("#viewBody .afp-kid span")].map(s => s.textContent));
    ok(rows.length === 2 && rows.includes("Second"), "the Whiteboards list shows the edgeless pages: " + rows.join(", "));
    await p.click("#viewHead [data-act=edg-new], #viewBody [data-act=edg-new]"); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .edg") && AFP.get(Edgeless.state.pid).mode === "edgeless"), "New whiteboard opens an empty board");
  });

  await T("EDG-80", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // dark mode at 400 px: the board fits, uses dark colours, tools keep their ARIA labels; the board theme; German labels
    const id = await board();
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".edg").getBoundingClientRect().right <= innerWidth), "no horizontal page scroll at 400 px");
    const bg = await ev(() => getComputedStyle(document.querySelector(".edg")).backgroundColor);
    ok(/rgb\((\d+), (\d+), (\d+)\)/.test(bg) && bg.match(/\d+/g).slice(0, 3).every(v => +v < 60), "dark canvas in dark mode (" + bg + ")");
    await p.tap("#viewBody .edg-tools [data-v=shape]"); await p.tap("#viewBody .edg svg", { position: { x: 200, y: 400 } }); await settle(p);
    const fill = await ev(() => { const r = document.querySelector(".edg-layer rect"); return getComputedStyle(r).fill; });
    ok(/rgb/.test(fill) && fill.match(/\d+/g).slice(0, 3).every(v => +v < 80), "a white-filled shape is drawn with the dark theme's surface (" + fill + ")");
    const tools = await ev(() => [...document.querySelectorAll("#viewBody .edg-tools button, #viewBody .edg-tr button, #viewBody .edg-zoom button")].filter(b => !b.getAttribute("aria-label")).length);
    ok(tools === 0, "every toolbar, top-bar and zoom button has an aria-label");
    ok(await ev(() => document.querySelector(".edg").getAttribute("role") === "application" && !!document.querySelector(".edg").getAttribute("aria-label")), "the board is a labelled application region");
    // the board's own theme: light on a dark app
    await p.tap("#viewBody [data-act=edg-theme]"); ok(await ev(id => AFP.get(id).edgelessTheme === "light", id), "the theme button gives the board its own theme (light)");
    const bg2 = await ev(() => getComputedStyle(document.querySelector(".edg")).backgroundColor); ok(bg2.match(/\d+/g).slice(0, 3).every(v => +v > 200), "the board turns light (" + bg2 + ")");
    // German: tool labels and the sidebar entry are translated
    await ev(() => ACT["px-lang"]({ value: "de" })); await settle(p); await ev(id => go("page-" + id), id); await settle(p);
    const labels = await ev(() => [...document.querySelectorAll("#viewBody .edg-tools [data-act=edg-tool]")].map(b => b.getAttribute("aria-label")).join(" | "));
    ok(/Auswählen \(V\)/.test(labels) && /Radierer \(E\)/.test(labels) && /Haftnotiz/.test(labels), "German tool labels: " + labels);
  }, { width: 400, height: 820, dark: true, touch: true });

  await T("EDG-90", async ({ p, ok, ev, board, els, st, key, box, scr, drag, centre }) => {
    // persistence across a reload: elements, the mode and the open board come back
    const id = await board("Persist");
    await key("s"); await box(100, 250, 250, 350); await key("Enter"); await p.keyboard.type("Kept"); await key("Escape");
    await key("p"); await drag(await scr(300, 300), await scr(450, 380));
    await key("m"); await p.mouse.click(900, 650); await settle(p);
    const before = (await els(id)).map(e => e.id).sort();
    await settle(p); await p.reload(); await ready(p); await ev(id => go("page-" + id), id); await settle(p);
    const after = (await els(id)).map(e => e.id).sort();
    ok(before.length === 5 && JSON.stringify(before) === JSON.stringify(after), "all five elements (shape, stroke, mind map) survive a reload");
    ok(await ev(() => !!document.querySelector("#viewBody .edg") && [...document.querySelectorAll(".edg-layer tspan")].some(t => t.textContent === "Kept")), "the page reopens as a board, drawn");
    ok(await ev(id => AFP.get(id).mode === "edgeless", id), "the mode is kept");
  });

  /* EDG-91: a board opened while the "whiteboard" group is still loading (its first files have run, so the page draws
     the board's empty slot, but the group is not done) is mounted once the load ends. Before the fix the slot stayed
     empty until something else redrew the page. The unfinished load is made here by clearing the group's done flag. */
  await T("EDG-91", async ({ p, ok, ev }) => {
    const id = await ev(async () => { await Lazy.load("whiteboard"); const b = AFP.create({ title: "Loads late" }); AFP.update(b.id, { mode: "edgeless", edgeless: [] });
      Lazy.list().find(g => g.id === "whiteboard").done = false; go("page-" + b.id); return b.id; });
    await p.waitForSelector("#viewBody [data-edg-slot]", { state: "attached", timeout: 10000 }); // an empty element: attached, not visible
    await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // two frames: any redraw has run
    ok(await ev(() => !!document.querySelector("#viewBody [data-edg-slot]") && !document.querySelector("#viewBody .edg-host") && !Lazy.loaded("whiteboard")), "while the group is loading the page shows the board's empty slot");
    await ev(() => { Lazy.list().find(g => g.id === "whiteboard").done = true; });
    await p.waitForFunction(id => Edgeless.state && Edgeless.state.pid === id && !document.querySelector("#viewBody [data-edg-slot]"), id, { timeout: 10000 });
    ok(true, "when the load ends the board is mounted without another click");
  });
  await T("EDG-PERF", async ({ p, ok, ev, wait, board }) => {
    // a 1,000-element board: full draw time, and frame intervals while panning and zooming with the wheel
    await board("Big");
    const slow0 = await PC.pageSlowness(p); // CPU slowness of this moment (test/perf-calib.js), before the measurements
    const drawMs = await ev(() => {
      const R = Edgeless._; const els = []; const kinds = ["rect", "rounded", "ellipse", "triangle", "diamond"];
      for (let i = 0; i < 1000; i++) {
        const x = (i % 40) * 140, y = Math.floor(i / 40) * 110; const id = "p" + i;
        if (i % 10 === 9) els.push({ id, type: "stroke", x, y, w: 100, h: 60, pts: Array.from({ length: 40 }, (_, k) => (k % 2 ? 30 + Math.sin(k) * 25 : k * 2.5)), style: { stroke: "blue", sw: 3 } });
        else if (i % 10 === 8 && i > 0) els.push({ id, type: "connector", from: { id: "p" + (i - 1) }, to: { id: "p" + (i - 2) }, mode: "elbow", ea: "arrow", x: 0, y: 0, w: 0, h: 0 });
        else if (i % 10 === 5) els.push({ id, type: "sticky", x, y, w: 100, h: 80, text: "Sticky " + i, style: { fill: "yellow" } });
        else els.push({ id, type: "shape", kind: kinds[i % 5], x, y, w: 110, h: 80, text: "Node " + i, style: { fill: "white", stroke: "black", sw: 2 } });
      }
      R.add(els, { select: false, label: "perf" }); R.fitAll();
      const t0 = performance.now(); R.st.nodes.forEach(n => { n.sig = null; }); R.draw(); return performance.now() - t0;
    });
    const nEls = await ev(() => Edgeless.state.els.size); ok(nEls === 1000, "1,000 elements on the board (" + nEls + ")");
    const rec = async fn => {
      await ev(() => { window.__fr = []; let last = 0; const loop = t => { if (last) window.__fr.push(t - last); last = t; if (window.__run) requestAnimationFrame(loop); }; window.__run = true; requestAnimationFrame(loop); });
      await fn(); const fr = await ev(() => { window.__run = false; return window.__fr.slice(1); });
      const so = fr.slice().sort((a, b) => a - b); return { n: fr.length, avg: fr.reduce((a, b) => a + b, 0) / fr.length, p50: so[so.length >> 1], p95: so[Math.floor(so.length * 0.95)] };
    };
    await p.mouse.move(640, 430);
    // Frame intervals depend on the whole machine (compositor, GPU process, other jobs), not only on the board: a control run
    // records the same 60-step loop with no input on the same 1,000-element board, right before panning and after zooming.
    // Its average interval over the ideal 16.7 ms, or the CPU slowness if larger (drawing a frame is CPU work), is the frame
    // slowness of the moment; the frame budgets scale by it (clamped to 1..6), so an idle machine keeps the nominal 25 / 20 / 40 ms while a busy one is not failed for being busy.
    // A real regression (a re-render per wheel step) still shows: it slows panning far more than the idle loop, and setView's
    // script cost below catches it directly.
    const idleLoop = () => rec(async () => { for (let i = 0; i < 60; i++) await p.waitForTimeout(16); });
    const ctl0 = await idleLoop();
    const pan = await rec(async () => { for (let i = 0; i < 60; i++) { await p.mouse.wheel(i % 2 ? 7 : -7, 9); await p.waitForTimeout(16); } });
    const zoom = await rec(async () => { await p.keyboard.down("Control"); for (let i = 0; i < 30; i++) { await p.mouse.wheel(0, i < 15 ? -20 : 20); await p.waitForTimeout(16); } await p.keyboard.up("Control"); });
    const ctl1 = await idleLoop();
    const setViewMs = await ev(() => { const R = Edgeless._; const t = performance.now(); for (let i = 0; i < 100; i++) R.setView({ s: R.st.view.s, tx: R.st.view.tx + 1, ty: R.st.view.ty }); return (performance.now() - t) / 100; });
    const slow1 = await PC.pageSlowness(p); const cpu = slow0.factor >= slow1.factor ? slow0 : slow1;
    const frames = { factor: Math.min(PC.MAX_SLOWNESS, Math.max(cpu.factor, Math.max(ctl0.avg, ctl1.avg) / 16.7)) }; // drawing a frame is CPU work too
    const f = x => `avg ${x.avg.toFixed(1)} / p50 ${x.p50.toFixed(1)} / p95 ${x.p95.toFixed(1)} ms over ${x.n} frames`;
    console.log(`    perf (1,000 elements): full draw ${drawMs.toFixed(1)} ms; wheel pan ${f(pan)}; Ctrl+wheel zoom ${f(zoom)}; setView ${setViewMs.toFixed(3)} ms; idle loop ${f(ctl0)} / ${f(ctl1)}; CPU slowness ${cpu.factor.toFixed(2)}, frame slowness ${frames.factor.toFixed(2)}`);
    const B = (ms, s) => PC.budget(ms, s);
    ok(drawMs < B(1500, cpu).ms, "a full draw of 1,000 elements takes " + drawMs.toFixed(0) + " ms (budget " + B(1500, cpu).label + ")");
    ok(pan.avg < B(25, frames).ms && pan.p50 < B(20, frames).ms, `panning keeps the frame rate: ${f(pan)} (budgets avg ${B(25, frames).label}, p50 ${B(20, frames).label})`);
    ok(zoom.avg < B(40, frames).ms && zoom.p50 < B(20, frames).ms, `zooming stays smooth: ${f(zoom)} (budgets avg ${B(40, frames).label}, p50 ${B(20, frames).label})`);
    ok(setViewMs < B(4, cpu).ms, "one pan step costs " + setViewMs.toFixed(2) + " ms of script (one transform, no re-render; budget " + B(4, cpu).label + ")");
  });

  /* EDG-92 svgSafe, the last check on a board's picture (export, slides, published boards): hostile markup goes, a board's own drawing stays. */
  await T("EDG-92", async ({ ev, ok, board }) => {
    await board("Safe");
    const bad = await ev(() => ['<svg><script>alert(1)</script\t\n bar><rect width="1"/></svg>', "<svg/onload=alert(1)><rect/></svg>", "<svg><scr<script></script>ipt>alert(1)</script></svg>", "<svg><a href=javascript:alert(1)><text>x</text></a></svg>",
      '<svg><g id="a"/><animate xlink:href="#a" attributeName=href values=javascript:alert(1) /></svg>', "<svg><image href=https://evil.example/x.png /></svg>", '<svg><rect fill="url(https://evil.example/#a)" style="fill:url(//evil.example)"/></svg>',
      "<svg><foreignObject><img src=x onerror=alert(1)></foreignObject></svg>", "<svg><style>*{background:url(//evil.example)}</style></svg>", "<svg><p><img src=x onerror=alert(1)></p></svg>", '<svg><image href="data:image/svg+xml;base64,PHN2Zy8+"/></svg>', "no picture"]
      .map(s => Edgeless._.svgSafe(s)).filter(s => /script|onload|onerror|javascript|evil|foreign|<style|style=|<animate|<a[ >]|<img|svg\+xml/i.test(s) || (s && !s.startsWith("<svg"))));
    ok(!bad.length, "nothing active or external is left: " + JSON.stringify(bad));
    const r = await ev(() => {
      const px = "data:image/png;base64,iVBORw0KGgo=";
      const own = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9" width="9" height="9"><g transform="rotate(5 1 1)"><rect x="1" y="1" width="5" height="5" rx="1" fill="#fff" stroke="#000" stroke-dasharray="6 4"/><ellipse cx="1" cy="1" rx="2" ry="2"/><polygon points="0,0 1,1 2,0"/><path d="M0 0L1 1" fill="none"/><circle cx="1" cy="1" r="1"/></g><text x="1" y="1" font-family="Georgia, 'Times New Roman', serif"><tspan x="1" dy="0">a &lt;b&gt; &amp;amp; "c"</tspan></text><image href="${px}" x="0" y="0"/></svg>`;
      const out = Edgeless._.svgSafe(own), d = s => new DOMParser().parseFromString(s, "image/svg+xml").documentElement;
      return { same: d(out).isEqualNode(d(own)), out };
    });
    ok(r.same, "a board's own shapes, text and pictures are unchanged: " + r.out.slice(0, 200));
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n  ${fails.join("\n  ")}` : `\nedgeless.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
