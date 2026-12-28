/* The views of the visual regression check (scripts/visual.js) and the driver that renders them from an app checkout.
 * Self-contained on purpose: it drives whichever app folder it is given (the working tree, or the merge base checked out
 * with `git worktree add`) only through the app's public globals (S, go, ACT.examples, createTask, makeSubtask, AFP,
 * Lazy, openDrawer, helpSheet), so a base commit needs no fixture helper of its own. A view whose globals or route the
 * checkout lacks is reported as "missing" (the comparison shows it as "new").
 * Determinism: a fresh browser context per shot, the clock installed at FIXED_TIME in UTC, Math.random and
 * crypto.getRandomValues / randomUUID replaced by a seeded generator before the app loads (so ids are the same on every
 * run), reduced motion plus a style sheet that stops animations, transitions and the caret, toasts and alerts hidden,
 * outside hosts blocked, every eager Lazy group loaded and no app script still loading, each screenshot repeated until two
 * in a row are identical, and a shot taken again (twice at most) when the page threw or never settled.
 * Tests: scripts/visual.test.js (VIS-09, the view list); the renderer itself is checked by `node scripts/visual.js --self-check`.
 * Not run on its own: node scripts/visual.js (--self-check, --base <ref>, --render <appDir> <outDir>). */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const FIXED_TIME = "2026-11-18T10:00:00Z";
const SEED = 20261118;
/* Rendering switches for repeatable pixels: software raster without partial re-raster (otherwise the anti-aliased
   corners of a button repainted after a hover or focus change can differ by a level or two between runs), sRGB output,
   no LCD subpixel text, no font hinting and no Skia runtime CPU specialisations. */
const CHROMIUM_ARGS = ["--disable-gpu", "--disable-gpu-rasterization", "--disable-partial-raster", "--force-color-profile=srgb",
  "--disable-lcd-text", "--font-render-hinting=none", "--disable-skia-runtime-opts"];
const RETRIES = 2;
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };

/* Runs in the page before any app script: the seeded generator (mulberry32) behind Math.random and crypto, and the
   helper views use to report a missing global (top-level const globals such as S and ACT are not window properties, so views test them with typeof). */
const INIT = `(() => {
  let s = ${SEED} >>> 0;
  const next = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Math.random = next;
  try {
    const C = window.Crypto && Crypto.prototype;
    if (C) {
      C.getRandomValues = function (a) { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < u.length; i++) u[i] = (next() * 256) | 0; return a; };
      C.randomUUID = function () { const b = this.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map(x => x.toString(16).padStart(2, "0")).join(""); return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20); };
    }
  } catch (e) { /* no crypto */ }
  window.__visNeed = (ok, what) => { if (!ok) throw new Error("MISSING " + what); };
})();`;

const STYLE = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}
#alerts,.toasts,#toasts,.local-banner{display:none!important}`;

/** The shared fixture: the built-in example data (projects, areas, contexts, dated tasks relative to the frozen clock) plus
   an inbox task with nested subtasks, a page with mixed blocks and a whiteboard. Runs in the page. */
function fixture() {
  window.__visNeed(typeof ACT !== "undefined" && ACT.examples && typeof createTask === "function", "ACT.examples / createTask");
  ACT.examples();
  const mk = f => createTask(Object.assign({ status: "inbox" }, f));
  const top = mk({ title: "Plan the street party", notes: "Date, permits, food and music." });
  if (typeof makeSubtask === "function") {
    const a = mk({ title: "Ask the council about closing the road" }), b = mk({ title: "Make a list of neighbours to invite" }), c = mk({ title: "Find the permit form" });
    makeSubtask(a.id, top.id); makeSubtask(b.id, top.id); makeSubtask(c.id, a.id);
  }
  if (window.AFP && AFP.create) {
    const pg = AFP.create({ title: "Kitchen ideas", body: "# Kitchen ideas\n\nLighter cabinets, brass handles and an **open shelf** by the window.\n\n## To check\n\n- [ ] Measure the wall\n- [x] Pick a colour\n- [ ] Ask about the sink\n\n> Keep the old table.\n\n| Item | Cost |\n|---|---|\n| Paint | 60 |\n| Handles | 45 |\n" });
    const wb = AFP.create({ title: "Party board", body: "" });
    AFP.update(wb.id, { mode: "edgeless", edgeless: [
      { id: "s1", type: "shape", kind: "rect", x: 80, y: 80, w: 200, h: 100, z: "a0", text: "Permits", style: { fill: "#fde68a", stroke: "#92400e", sw: 2 } },
      { id: "s2", type: "shape", kind: "ellipse", x: 380, y: 60, w: 180, h: 140, z: "a1", text: "Food", style: { fill: "#bbf7d0", stroke: "#166534", sw: 2 } },
      { id: "s3", type: "shape", kind: "diamond", x: 220, y: 280, w: 180, h: 120, z: "a2", text: "Music?", style: { fill: "#bfdbfe", stroke: "#1e3a8a", sw: 2 } },
      { id: "c1", type: "connector", from: { id: "s1", a: "auto" }, to: { id: "s3", a: "auto" }, mode: "straight", sa: "none", ea: "triangle", z: "a3" },
      { id: "c2", type: "connector", from: { id: "s2", a: "auto" }, to: { id: "s3", a: "auto" }, mode: "elbow", sa: "none", ea: "triangle", z: "a4" },
    ] });
    window.__visPages = { page: pg.id, board: wb.id };
  }
}

/* Each view: id, what it shows, optional context options (colorScheme, locale) and setup, which runs in the page after the
   fixture and returns once the view is on screen (it may return a promise). `viewports` limits the sizes (default both). */
const VIEWS = [
  { id: "inbox", title: "Inbox with nested tasks", setup: () => { go("inbox"); } },
  { id: "next", title: "Next actions", setup: () => { go("next"); } },
  { id: "project", title: "A project (sections, sequential flow)", setup: () => {
    const p = Object.values(S.projects).find(x => x.name === "Refresh the kitchen"); if (!p) throw new Error("MISSING project"); go("project-" + p.id);
  } },
  { id: "today", title: "Today", setup: () => { go("today"); } },
  { id: "calendar-month", title: "Calendar, month", setup: () => { S.ui.calMode = "month"; go("calendar"); } },
  { id: "page-editor", title: "A page in the editor", setup: async () => {
    window.__visNeed(window.__visPages && typeof Lazy !== "undefined", "pages (AFP) / Lazy");
    await Lazy.load("editor"); go("page-" + window.__visPages.page);
  } },
  { id: "whiteboard", title: "Whiteboard with shapes and connectors", setup: async () => {
    window.__visNeed(window.__visPages && typeof Lazy !== "undefined", "pages (AFP) / Lazy");
    await Lazy.load("whiteboard"); go("page-" + window.__visPages.board);
  }, waitFor: "#viewBody .edg" },
  { id: "settings", title: "Settings", setup: () => { go("settings"); } },
  { id: "task-drawer", title: "Task drawer", setup: () => {
    window.__visNeed(typeof openDrawer === "function", "openDrawer");
    const t = Object.values(S.tasks).find(x => x.title === "Draft the first issue"); if (!t) throw new Error("MISSING task");
    go("next"); openDrawer(t.id);
  } },
  { id: "modal", title: "Modal: keyboard shortcuts", setup: () => { window.__visNeed(typeof helpSheet === "function", "helpSheet"); go("inbox"); helpSheet(); }, waitFor: ".modal" },
  { id: "inbox-dark", title: "Inbox, dark theme", context: { colorScheme: "dark" }, setup: () => { go("inbox"); } },
  { id: "next-rtl", title: "Next actions, Arabic (right to left)", context: { locale: "ar" }, setup: async () => {
    for (let i = 0; i < 100 && !(typeof I18n !== "undefined" && I18n.lang === "ar"); i++) await new Promise(r => setTimeout(r, 50));
    if (!(typeof I18n !== "undefined" && I18n.lang === "ar")) throw new Error("MISSING Arabic UI (I18n.lang is " + (typeof I18n !== "undefined" && I18n.lang) + ")");
    go("next");
  } },
];

/** Runs in the page: start every on Lazy group that would load at boot or when idle now (instead of at an idle moment that
   differs from run to run), then wait until no app script is loading (lzP: the loader's memo of script promises; its
   preload hints, link[data-lz], go once their script has run). Checkouts without these globals skip the wait. */
async function quiesce() {
  if (typeof Lazy !== "undefined" && Lazy.list) Lazy.list().filter(g => g.eager && Lazy.on(g.id)).forEach(g => { Lazy.load(g.id).catch(() => {}); });
  for (let i = 0; i < 40; i++) {
    const memo = typeof lzP !== "undefined" ? Object.values(lzP) : [];
    await Promise.allSettled(memo);
    await new Promise(r => setTimeout(r, 100));
    const now = typeof lzP !== "undefined" ? Object.values(lzP).length : 0;
    if (now === memo.length && !document.querySelector("link[data-lz]")) return;
  }
}

/** Take screenshots until two in a row are byte-identical (at most `tries`); returns {buf, stable}. */
async function stableShot(p, tries = 8) {
  const shot = () => p.screenshot({ animations: "disabled", caret: "hide", scale: "css" });
  let prev = await shot();
  for (let i = 0; i < tries; i++) {
    await p.waitForTimeout(150);
    const cur = await shot();
    if (cur.equals(prev)) return { buf: cur, stable: true };
    prev = cur;
  }
  return { buf: prev, stable: false };
}

/** Render one view at one viewport from appDir into file; returns its manifest entry {view, viewport, file, status, error,
 *  stable, pageErrors}. status: ok, missing (the checkout lacks something the view needs) or error. */
async function renderShot(browser, appDir, view, vpName, file) {
  const vp = VIEWPORTS[vpName];
  const ctx = await browser.newContext(Object.assign({ viewport: vp, deviceScaleFactor: 1, locale: "en-US", timezoneId: "UTC", colorScheme: "light", reducedMotion: "reduce" }, view.context || {}));
  const entry = { view: view.id, viewport: vpName, file: path.basename(file), status: "ok", error: "", stable: true, pageErrors: [] };
  try {
    await ctx.addInitScript({ content: INIT });
    const p = await ctx.newPage();
    p.on("pageerror", e => entry.pageErrors.push(String(e.message).slice(0, 300)));
    p.on("requestfailed", r => { if (r.url().startsWith("file:")) entry.pageErrors.push("load failed: " + r.url().split("/app/").pop() + " (" + ((r.failure() || {}).errorText || "?") + ")"); });
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date(FIXED_TIME) });
    await p.goto("file://" + path.join(appDir, "index.html") + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.addStyleTag({ content: STYLE });
    await p.evaluate(quiesce);
    await p.evaluate(fixture);
    await p.evaluate(quiesce);
    await p.evaluate(view.setup);
    if (view.waitFor) await p.waitForSelector(view.waitFor, { timeout: 15000 });
    await p.evaluate(quiesce);
    await p.evaluate(() => document.fonts && document.fonts.ready);
    await p.waitForTimeout(500);
    await p.mouse.move(vp.width - 1, vp.height - 1); // no hover state on whatever sits under the default pointer
    if (await p.evaluate(() => !!document.getElementById("sec-broken"))) entry.pageErrors.push("the app's security-files banner is showing");
    const { buf, stable } = await stableShot(p);
    entry.stable = stable;
    fs.writeFileSync(file, buf);
  } catch (e) {
    const msg = String((e && e.message) || e);
    entry.status = /MISSING /.test(msg) ? "missing" : "error";
    entry.error = msg.split("\n")[0].slice(0, 500);
  } finally { await ctx.close().catch(() => {}); }
  return entry;
}

/** Render every view (or those in opts.only) at every viewport from appDir into outDir; writes outDir/manifest.json and
 *  returns the manifest {app, time, shots}. opts.log: progress lines (default console.log). */
async function renderAll(appDir, outDir, opts = {}) {
  const { chromium } = require("playwright");
  const log = opts.log || (s => console.log(s));
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ args: CHROMIUM_ARGS });
  const shots = [];
  try {
    for (const view of VIEWS) {
      if (opts.only && !opts.only.includes(view.id)) continue;
      for (const vpName of view.viewports || Object.keys(VIEWPORTS)) {
        const t0 = Date.now(), file = path.join(outDir, `${view.id}@${vpName}.png`), retried = [];
        let e = await renderShot(browser, appDir, view, vpName, file);
        // A loaded machine now and then leaves a start-up script unrun ("X is not defined") or a shot unsettled: such a shot
        // is not the app's real look, so it is taken again (at most RETRIES times); the last attempt is kept either way.
        while (retried.length < RETRIES && e.status !== "missing" && (e.status === "error" || e.pageErrors.length || !e.stable)) {
          retried.push(e.error || e.pageErrors[0] || "not stable");
          e = await renderShot(browser, appDir, view, vpName, file);
        }
        e.retried = retried;
        shots.push(e);
        log(`  ${e.status.padEnd(7)} ${view.id}@${vpName} (${Date.now() - t0} ms)${e.stable ? "" : " not stable"}${e.error ? " " + e.error : ""}` +
          (retried.length ? ` [retried ${retried.length}×: ${retried[0].slice(0, 80)}]` : "") + (e.pageErrors.length ? ` [page errors: ${e.pageErrors[0].slice(0, 80)}]` : ""));
      }
    }
  } finally { await browser.close(); }
  const manifest = { app: appDir, time: FIXED_TIME, shots };
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}

module.exports = { VIEWS, VIEWPORTS, FIXED_TIME, renderAll, renderShot };
