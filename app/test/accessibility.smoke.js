/* Settings → Accessibility and list navigation (js/settings/accessibility.js, js/core/a11y-rows.js; docs/ACCESSIBILITY.md, audit
   docs/ACCESSIBILITY-AUDIT-2027-01.md), in Chromium through Playwright with the network blocked:
     AX-S01 a list is one Tab stop; arrows move between tasks and buttons, Tab leaves, "Skip to tasks" goes to the first one
     AX-S02 every button of a row is named with its task, also after it is drawn again
     AX-S03 finishing a task with the keyboard keeps the focus in the list
     AX-S04 single-key shortcuts off: letters and signs change nothing, fields, Ctrl and arrows still work
     AX-S05 notices stay for the chosen time or until closed, and three at most are kept
     AX-S06 text size: the browser's own text size counts, 200 % gets the phone layout and nothing is cut off
     AX-S07 high contrast: text 7:1 and edges 3:1, light and dark, on by itself when the system asks; fields 3:1 without it
     AX-S08 large controls: 44 px; without them 24 px to hit on a task's buttons
     AX-S09 no movement, text spacing, fonts from the app itself, simple layout with a button that shows the tools
     AX-S10 on a phone a focused control is not under the tab bar
   Run: node app/test/accessibility.smoke.js   (ONLY=AX-S02 runs one) */
"use strict";
const { browserType } = require("./browser-lib.js");
const { until } = require("./wait-lib.js");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = [];

/** One test in a fresh browser page with three tasks in the Inbox. o: {ax: choices stored before the start, args, ctx}. */
const T = async (id, o, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const browser = await browserType.launch(o.args ? { args: o.args } : {});
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 }, locale: "en-US" }, o.ctx));
    const p = await ctx.newPage(), errs = [], asked = []; p.on("pageerror", e => errs.push(e.message));
    await p.route(/^https?:\/\//, r => { asked.push(r.request().url()); return r.abort(); });
    let opened = false;
    const open = async () => { await (opened ? p.reload() : p.goto(APP + "#inbox")); opened = true; await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }); await p.evaluate(() => Lazy.load("a11y")); };
    await open();
    const ev = (f, a) => p.evaluate(f, a);
    await ev(() => { ["Water the plants", "Call the bank", "Buy paint"].forEach(title => createTask({ title })); go("inbox"); });
    if (o.ax) await ev(async ax => { await Lazy.load("ax"); for (const [k, v] of Object.entries(ax)) AX.set(k, v); }, o.ax);
    await until(p, () => document.querySelectorAll("#viewBody .list .row").length === 3);
    await p.addStyleTag({ content: "#alerts,.local-banner{display:none!important}" });
    const focus = () => ev(() => { const a = document.activeElement, r = a.closest(".row"); return [a === r ? "row" : a.dataset.act || a.id || a.tagName, r ? S.tasks[r.dataset.id].title : ""].join(":"); });
    await fn({ p, ok, ev, focus, asked, open });
    if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { await browser.close(); }
};
/** In the page: the contrast of two CSS colours. */
const LIB = () => {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = v => rgb(v).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i], 0);
  window.contrastOf = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, k) => k - m); return (x + .05) / (y + .05); };
};

(async () => {
  await T("AX-S01", {}, async ({ p, ok, ev, focus }) => {
    const order = await ev(() => [...document.querySelectorAll("#viewBody .list .row")].map(r => S.tasks[r.dataset.id].title));
    ok(await ev(() => document.querySelectorAll('#viewBody .list .row [tabindex="0"]').length) === 1, "one Tab stop for three tasks");
    await ev(() => document.querySelector(".ax-skip").focus()); await p.keyboard.press("Enter");
    ok(await focus() === "toggle:" + order[0], "Skip to tasks goes to the first task: " + await focus());
    await p.keyboard.press("ArrowDown"); ok(await focus() === "toggle:" + order[1], "Down: the same button of the next task");
    await p.keyboard.press("ArrowRight"); const second = await focus(); ok(second.endsWith(":" + order[1]) && !second.startsWith("toggle"), "Right: the next button, " + second);
    await p.keyboard.press("ArrowUp"); ok(await focus() === second.replace(order[1], order[0]), "Up keeps the button");
    await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft"); ok(await focus() === "row:" + order[0], "Left of the first button: the task itself");
    await p.keyboard.press("ArrowRight"); ok(await focus() === "toggle:" + order[0], "…and back");
    await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowLeft"); await p.keyboard.press("Tab");
    ok(await ev(() => Object.values(S.tasks).every(t => !(t.relations || []).length)), "Tab on a task reached with the arrows does not indent it");
    await ev(() => document.querySelector('#viewBody .row [tabindex="0"]').focus()); await p.keyboard.press("Tab");
    ok(!(await focus()).endsWith(order[0]) && !(await ev(() => !!document.activeElement.closest(".row"))), "Tab leaves the list: " + await focus());
    await p.keyboard.press("Shift+Tab"); ok(await ev(() => !!document.activeElement.closest(".row")), "Shift+Tab comes back to it");
    await p.keyboard.press("ArrowLeft"); await p.keyboard.press("Enter"); ok(await until(p, () => !!S.openId), "Enter on the task opens it");
    await ev(() => { closeDrawer(); return Lazy.load("ax").then(() => AX.set("tabs", "all")); });
    ok(await until(p, () => document.querySelectorAll('#viewBody .list .row [tabindex="-1"]').length === 0 && !!document.querySelector('#viewBody .list .row [tabindex="0"]')), "the setting brings every button back into the Tab order");
  });

  await T("AX-S02", {}, async ({ p, ok, ev }) => {
    const names = () => p.getByRole("button", { name: /Water the plants/ }).count(), all = await ev(() => document.querySelector("#viewBody .row").querySelectorAll("button").length);
    ok(await names() === all && all >= 3, `all ${all} buttons of the task carry its name`);
    ok(await p.getByRole("button", { name: "Complete Water the plants", exact: true }).count() === 1, "“Complete Water the plants” is one button");
    await ev(() => { const r = document.querySelector("#viewBody .row"), t = S.tasks[r.dataset.id]; r.outerHTML = rowHTML(t); });
    await p.waitForTimeout(100); ok(await names() === all || await p.locator("#viewBody .row").first().getByRole("button", { name: /Complete .+/ }).count() === 1, "named again when the row is drawn again");
  });

  await T("AX-S03", {}, async ({ p, ok, ev, focus }) => {
    const order = await ev(() => [...document.querySelectorAll("#viewBody .list .row")].map(r => S.tasks[r.dataset.id].title));
    await ev(() => document.querySelector('#viewBody .row [data-act="toggle"]').focus()); await p.keyboard.press("Enter");
    ok(await until(p, t => Object.values(S.tasks).some(x => x.title === t && x.status === "done") && !!document.activeElement.closest(".row"), order[0]), "the focus stays in the list: " + await focus());
  });

  await T("AX-S04", { ax: { keys: false } }, async ({ p, ok, ev }) => {
    const state = () => ev(() => [S.route, S.openId, S.kb, JSON.stringify(Object.values(S.tasks).map(t => [t.status, !!t.deletedAt, t.starred, t.focused]))].join());
    await ev(() => { document.activeElement.blur(); kbMove(1); }); const before = await state();
    for (const k of ["e", "#", "x", "z", "S", "s", "i", "g", "n", "a", "?", "1", "0", "'", "t"]) await p.keyboard.press(k);
    await p.waitForTimeout(900);
    ok(await state() === before && await ev(() => document.getElementById("modalWrap").hidden && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)), "letters, digits and signs do nothing");
    await p.locator("#search").fill(""); await p.locator("#search").focus(); await p.keyboard.type("water"); ok(await p.locator("#search").inputValue() === "water", "typing in a field works");
    await p.locator("#search").fill(""); await ev(() => { document.activeElement.blur(); go("inbox"); S.kb = -1; }); await p.waitForTimeout(200);
    await p.keyboard.press("ArrowDown"); ok(await ev(() => S.kb) === 0, "arrows still move"); await p.keyboard.press("Control+k"); await p.waitForTimeout(300);
    ok(await ev(() => !document.getElementById("modalWrap").hidden || !!document.querySelector(".pal,[role=dialog]:not([hidden])")), "Ctrl+K still opens the commands");
    await p.keyboard.press("Escape"); await ev(() => { AX.set("keys", null); document.activeElement.blur(); S.kb = 0; }); await p.waitForTimeout(200); await p.keyboard.press("#");
    ok(await until(p, () => Object.values(S.tasks).some(t => t.deletedAt)), "turned on again, # moves a task to Trash");
  });

  await T("AX-S05", { ax: { notices: 0 } }, async ({ p, ok, ev }) => {
    await p.clock.install(); await ev(() => toast("First")); await p.clock.runFor(60000);
    const shown = () => ev(() => [...document.querySelectorAll("#toasts .toast span")].map(x => x.textContent).join());
    ok(await shown() === "First", "still there after a minute");
    await p.getByRole("button", { name: "Close this notice" }).click(); ok(await shown() === "", "closed by its button");
    await ev(() => ["a", "b", "c", "d"].forEach(x => toast(x))); ok(await shown() === "b,c,d", "three at most, the oldest goes");
    await ev(() => { document.querySelectorAll("#toasts .ax-x").forEach(b => b.click()); AX.set("notices", 20); toast("Undo me", () => { window.undone = 1; }); }); await p.clock.runFor(15000);
    ok(await shown() === "Undo me", "15 s of 20"); await p.clock.runFor(6000); ok(await shown() === "", "gone after 20 s");
    await ev(() => toast("Undo me", () => { window.undone = 1; })); await p.locator("#toasts button").first().click(); ok(await ev(() => window.undone) === 1 && await shown() === "", "Undo works and closes it");
  });

  await T("AX-S06", { args: ["--blink-settings=defaultFontSize=24"] }, async ({ p, ok, ev, open }) => {
    ok(Math.abs(await ev(() => +getComputedStyle(document.documentElement).zoom) - 1.5) < .01, "a browser text size of 24 px gives 150 %");
    await ev(() => { lpSet("afaScale", 200); }); await p.setViewportSize({ width: 1280, height: 860 }); await open(); await ev(() => Lazy.load("ax")); await p.waitForTimeout(400);
    ok(Math.abs(await ev(() => AX.zoomed()) - 3) < .01, "times the app's own 200 %");
    const fit = () => ev(() => ({ phone: isPhone(), side: getComputedStyle(document.getElementById("side")).position, wide: document.documentElement.scrollWidth > innerWidth + 1, tall: document.querySelector(".app").getBoundingClientRect().height <= innerHeight + 1 }));
    const a = await fit(); ok(a.phone && a.side === "fixed" && !a.wide && a.tall, "1280 px at 300 % has the phone layout, and fits: " + JSON.stringify(a));
    await ev(() => ACT["new-project"] ? openModal("<h2>Long</h2>" + "<p>line</p>".repeat(80)) : 0); await p.waitForTimeout(300);
    ok(await ev(() => { const m = document.querySelector("#modalWrap .modal"); const r = m.getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; }), "a long dialog stays on the screen");
    await ev(async () => { closeModal(); lpSet("afaScale", null); AFA.applyLook(); const s = document.createElement("style"); s.textContent = "html{zoom:1!important}"; document.head.append(s); AX.apply(); }); await p.waitForTimeout(300);
    const b = await fit(); ok(!b.phone && b.side !== "fixed", "and the wide layout again at 100 %: " + JSON.stringify(b));
  });

  for (const scheme of ["light", "dark"]) await T("AX-S07", { ctx: { colorScheme: scheme } }, async ({ p, ok, ev, open }) => {
    await ev(LIB);
    const ratios = () => ev(() => { const s = getComputedStyle(document.documentElement), v = k => s.getPropertyValue("--" + k), on = ["bg", "surface", "surface-2"]; const el = document.querySelector(".search"), cs = getComputedStyle(el);
      return { text: Math.min(...["fg", "muted", "accent", "p1", "p2", "p3", "warn", "ok"].flatMap(k => on.map(b => contrastOf(v(k), v(b))))), line: Math.min(...on.map(b => contrastOf(v("line"), v(b)))), ink: contrastOf(v("accent-ink"), v("accent")), field: contrastOf(cs.borderTopColor, getComputedStyle(document.body).backgroundColor) }; });
    const r0 = await ratios(); ok(r0.field >= 3, `${scheme}: a field's edge is ${r0.field.toFixed(1)}:1 without any setting`);
    await p.emulateMedia({ contrast: "more", colorScheme: scheme }); await open(); await ev(LIB); await until(p, () => /contrast/.test(document.documentElement.dataset.ax || ""));
    const r = await ratios(); ok(r.text >= 7 && r.line >= 3 && r.ink >= 7 && r.field >= 7, `${scheme}: as the system asks, text ${r.text.toFixed(1)}, lines ${r.line.toFixed(1)}, on accent ${r.ink.toFixed(1)}`);
    await ev(() => { AX.set("contrast", "off"); }); ok(!/contrast/.test(await ev(() => document.documentElement.dataset.ax)), "can be turned off");
  });

  await T("AX-S08", {}, async ({ p, ok, ev }) => {
    const small = min => ev(m => [...document.querySelectorAll("#viewBody .row button,#viewBody .row a[href],.top button,#viewHead button,#viewHead select,#viewHead input:not([type=checkbox]),#side button")].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(), b = getComputedStyle(e, "::before"), grow = b.content !== "none" && b.position === "absolute" ? -2 * (parseFloat(b.top) || 0) : 0; return r.width <= 1 ? ["", 99, 99] : /* drawn on focus only */ [e.dataset.act || e.className, Math.round(r.width + grow), Math.round(r.height + grow)]; }).filter(x => Math.min(x[1], x[2]) < m), min);
    const a = await small(24); ok(!a.length, "nothing under 24 px: " + JSON.stringify(a.slice(0, 12)));
    await ev(() => Lazy.load("ax").then(() => AX.set("big", true))); await p.waitForTimeout(200);
    const b = await small(44); ok(!b.length, "large controls: nothing under 44 px: " + JSON.stringify(b.slice(0, 12)));
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "the page doesn't scroll sideways");
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "-big.png" });
  });

  await T("AX-S09", { ax: { motion: false, space: 2, simple: true, words: true } }, async ({ p, ok, ev, asked }) => {
    ok(await ev(() => { const d = document.createElement("div"); d.style.animation = "x 1s infinite"; d.style.transition = "all 1s"; document.body.append(d); const c = getComputedStyle(d); return c.animationName === "none" && /^(none|all 0s)/.test(c.transition); }), "no animation and no transition");
    ok(await ev(() => { const c = getComputedStyle(document.querySelector("#viewBody .row-title")), f = parseFloat(c.fontSize); return parseFloat(c.letterSpacing) / f >= .119 && parseFloat(c.wordSpacing) / f >= .159 && parseFloat(c.lineHeight) / f >= 1.5; }), "very wide spacing reaches WCAG 1.4.12's values");
    ok(await ev(() => getComputedStyle(document.querySelector("#viewBody .row .star"), "::after").content) === '"Important"', "words beside the icons");
    const tools = () => ev(() => { const a = document.querySelector("#viewHead .vh-actions"); return !!a && a.getClientRects().length > 0; });
    ok(!(await tools()), "simple layout: no tools above the list"); await p.getByRole("button", { name: "Show tools" }).click(); ok(await tools(), "Show tools brings them back");
    await ev(() => { lpSet("afaFont", "readable"); AFA.applyLook(); }); ok(/Atkinson/.test(await ev(() => getComputedStyle(document.body).fontFamily)), "the readable font is Atkinson Hyperlegible");
    ok(await ev(async () => (await Promise.all(['16px "Atkinson Hyperlegible Next"', '16px OpenDyslexic', '16px Inter'].map(f => document.fonts.load(f)))).every(x => x.length && x[0].status === "loaded")), "the fonts load with the network blocked");
    ok(!asked.some(u => /fonts\./.test(u)), "no font server was asked");
    await ev(() => go("settings/access")); await until(p, () => !!document.querySelector('[data-act-change="ax-set"]'));
    ok(await ev(() => document.querySelectorAll('#viewBody [data-act-change="ax-set"],#viewBody [data-act-change="afa-scale"],#viewBody [data-act-change="afa-font"]').length) === 11, "one page holds every choice");
    await p.locator('[data-act-change="ax-set"][data-v="big"]').check(); ok(await ev(() => lpGet("ax").big === true && /big/.test(document.documentElement.dataset.ax)), "a choice works at once and is stored");
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "-page.png" });
  });

  await T("AX-S10", { ctx: { viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true } }, async ({ p, ok, ev }) => {
    await ev(() => { for (let i = 0; i < 25; i++) createTask({ title: "More " + i }); go("inbox"); return Lazy.load("ax").then(() => AX.set("tabs", "all")); }); await p.waitForTimeout(300);
    await ev(() => document.querySelector("#viewBody .row button").focus()); const hidden = []; let seen = 0;
    for (let i = 0; i < 60; i++) { await p.keyboard.press("Tab"); const r = await ev(() => { const a = document.activeElement, b = document.getElementById("tabbar"); if (!b || !b.getClientRects().length || b.contains(a) || !a.closest("#viewBody")) return null; const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.top + 1 >= y.top ? a.dataset.act : x.bottom > y.top + 1 ? "part:" + a.dataset.act : null; }).catch(() => null); if (r) hidden.push(r); if (await ev(() => !!document.activeElement.closest("#viewBody"))) seen++; }
    ok(seen > 30 && await ev(() => document.getElementById("tabbar").getClientRects().length > 0), seen + " controls of the list were focused, with the tab bar on the page");
    ok(!hidden.length, "no focused control under the tab bar: " + hidden.join());
  });

  console.log(fails.length ? "\nFAILED: " + fails.join(", ") : `\nAll ${n} checks passed`); process.exit(fails.length ? 1 : 0);
})();
