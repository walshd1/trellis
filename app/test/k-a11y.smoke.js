/* Accessibility audit (package k-a11y, target WCAG 2.2 AA), ids KA11Y-xx. axe-core (devDependency, MPL-2.0, test only: it
 * is injected into the page by this file and never shipped in the app) runs on every main page, the main dialogs, in light
 * and dark, at desktop and 400 px phone width and in every look-and-feel preset; serious and critical violations fail
 * unless app/test/k-a11y-allowlist.json lists them with a reason. Keyboard-only and semantics checks follow.
 *   KA11Y-01 every sidebar page, light and dark, desktop: no serious / critical axe violation
 *   KA11Y-02 core pages at 400 px phone width, light and dark
 *   KA11Y-03 the main dialogs (task drawer, quick add, settings categories, command palette, import preview, device
 *            pairing, recovery phrase, keyboard shortcuts), light and dark, desktop and phone
 *   KA11Y-04 each look-and-feel preset (they all change the layout): its sidebar pages and the task drawer
 *   KA11Y-05 keyboard only: skip link first and moves focus to the main content; focus is visible on every stop
 *   KA11Y-06 keyboard only: dialogs (modal, capture sheet, drawer) move focus in, trap Tab, close with Esc and give
 *            focus back to the control that opened them
 *   KA11Y-07 keyboard only: the sidebar, a task row (open, complete), quick add and the command palette work without a mouse
 *   KA11Y-08 semantics: one main landmark, a level-1 heading per page, live regions for toasts and sync status,
 *            switches and the board's move alternative have names and states
 *   KA11Y-09 reduced motion turns transitions and animations off; 200 % zoom (640 px wide CSS viewport) has no page-level
 *            horizontal scroll
 * Run: node app/test/k-a11y.smoke.js (ONLY=KA11Y-03 runs one; A11Y_REPORT=1 prints every violation, allowlisted too,
 * and does not fail; A11Y_ROUTES=a,b limits the pages). Network is blocked. */
"use strict";
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const ALLOW = JSON.parse(fs.readFileSync(path.join(__dirname, "k-a11y-allowlist.json"), "utf8")).entries;
const REPORT = !!process.env.A11Y_REPORT;
let n = 0; const fails = []; let browser;
const tally = { runs: 0, total: 0, allowed: 0, byRule: {} };

/** A fresh context and page (viewport width, colour scheme, theme, reduced motion), with example data loaded; runs fn. */
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light", reducedMotion: o.reduced ? "reduce" : "no-preference" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    await ev(() => Lazy.load("a11y")); // js/core/a11y.js (loads when the browser is first idle)
    await ev(th => { if (typeof applyTheme === "function") { lpSet("theme", th); applyTheme(th); } }, o.dark ? "dark" : "light");
    if (o.examples !== false) await ev(async () => { ACT.examples(); await new Promise(r => setTimeout(r, 400)); });
    await ev(() => { const t = document.getElementById("toasts"); if (t) t.innerHTML = ""; });
    const goR = async r => { await ev(r => { closeModal(); if (S.openId) closeDrawer(); go(r); }, r); await settle(p); };
    await fn({ p, ctx, ev, wait, ok, go: goR });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/** Wait for lazy bodies ("Loading…") and pending renders to finish. */
const settle = async p => { await p.waitForTimeout(120); await p.waitForFunction(() => !/^\s*Loading…\s*$/.test((document.getElementById("viewBody") || {}).innerText || ""), null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(80); };

/** Is violation node (rule id, target selector, html) allowlisted for scenario label? */
const allowed = (rule, target, html, label) => ALLOW.some(a => a.rule === rule && (!a.target || new RegExp(a.target).test(target) || new RegExp(a.target).test(html)) && (!a.scenario || new RegExp(a.scenario).test(label)));

/** Run axe on the page (WCAG 2.0 / 2.1 / 2.2 A and AA plus best practices); returns the serious and critical violation
 * nodes not in the allowlist (all of them, marked, in report mode), and adds them to the tally. */
async function audit(p, label) {
  await p.evaluate(src => { if (!window.axe) (0, eval)(src); }, AXE);
  const res = await p.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] }, resultTypes: ["violations"] });
    return r.violations.filter(v => v.impact === "serious" || v.impact === "critical").map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map(x => ({ target: x.target.join(" "), html: x.html.slice(0, 160), summary: (x.failureSummary || "").slice(0, 200) })) }));
  });
  tally.runs++;
  const bad = [];
  for (const v of res) for (const x of v.nodes) {
    const al = allowed(v.id, x.target, x.html, label);
    tally.total++; if (al) tally.allowed++; tally.byRule[v.id] = (tally.byRule[v.id] || 0) + 1;
    if (!al || REPORT) bad.push(`${label} [${v.impact}] ${v.id}${al ? " (allowlisted)" : ""}: ${x.target} ${x.html} ${REPORT ? "| " + x.summary.replace(/\s+/g, " ") : ""}`);
  }
  if (REPORT) bad.forEach(b => console.log("    " + b));
  return REPORT ? [] : bad;
}
const okAudit = async (ok, p, label) => { const bad = await audit(p, label); ok(bad.length === 0, label + ": no serious / critical violations" + (bad.length ? "\n      " + bad.slice(0, 25).join("\n      ") + (bad.length > 25 ? `\n      … ${bad.length - 25} more` : "") : "")); };

const sideRoutes = p => p.evaluate(() => [...new Set([...document.querySelectorAll("#side [data-act=nav][data-route]")].map(e => e.dataset.route))]);
const CORE = ["inbox", "focus", "next", "today", "upcoming", "projects", "calendar", "board", "review-home", "docs", "contexts", "settings", "trash"];
const SETTINGS_CATS = ["general", "choices", "appearance", "quickadd", "focus", "reminders", "time", "calendar", "sync", "integrations", "ai", "data", "keyboard", "about"];

/** Open each main dialog in turn and audit it. */
async function dialogs({ p, ev, ok, go }, tag) {
  const firstTask = () => ev(() => { const t = Object.values(S.tasks).find(x => !x.deletedAt && x.projectId && !isDoneStatus(x)); return t && t.id; });
  await go("next"); await ev(id => openDrawer(id), await firstTask()); await settle(p);
  await okAudit(ok, p, tag + " task drawer");
  await ev(() => closeDrawer());
  await ev(() => openCapture("call Sam tomorrow #phone")); await p.waitForTimeout(250);
  await okAudit(ok, p, tag + " quick add (capture sheet)");
  await ev(() => { const b = document.querySelector("#capSheet [data-act=cap-close]"); if (b) b.click(); });
  await ev(() => openPalette()); await p.waitForTimeout(200);
  await okAudit(ok, p, tag + " command palette");
  await ev(() => closeModal());
  await ev(() => ACT.help && ACT.help(document.body, new Event("click"), {})); await p.waitForTimeout(200);
  await okAudit(ok, p, tag + " keyboard shortcuts");
  await ev(() => closeModal());
  for (const c of SETTINGS_CATS) { await go("settings/" + c); await okAudit(ok, p, tag + " settings › " + c); }
  await ev(() => Lazy.load("importers")); await go("settings/data");
  await ev(async () => { const dt = new DataTransfer(); dt.items.add(new File(["Home:\n\t- Call Sam @phone\n\t- Buy milk\n"], "a.taskpaper", { type: "text/plain" })); const el = document.createElement("input"); el.type = "file"; el.files = dt.files; await ACT["io-import-taskpaper"](el); });
  await p.waitForFunction(() => !document.getElementById("modalWrap").hidden, null, { timeout: 8000 });
  await okAudit(ok, p, tag + " import preview");
  await ev(() => closeModal());
  await ev(() => Lazy.load("devices")); await ev(() => ACT["dv-pair-start"]()); await p.waitForTimeout(400);
  await okAudit(ok, p, tag + " device pairing");
  await ev(() => closeModal());
  await ev(() => lzJS("security/recovery-phrase").then(() => RecoveryPhrase.open("new"))); await p.waitForTimeout(500);
  await okAudit(ok, p, tag + " recovery phrase");
  await ev(() => closeModal());
}

(async () => {
  browser = await browserType.launch();
  const only = process.env.A11Y_ROUTES ? process.env.A11Y_ROUTES.split(",") : null;

  for (const dark of [false, true]) await T("KA11Y-01" + (dark ? "-dark" : "-light"), async t => {
    const routes = only || await sideRoutes(t.p);
    t.ok(routes.length > 20, routes.length + " sidebar pages to check");
    for (const r of routes) { await t.go(r); await okAudit(t.ok, t.p, (dark ? "dark " : "light ") + "desktop #" + r); }
  }, { dark });

  for (const dark of [false, true]) await T("KA11Y-02" + (dark ? "-dark" : "-light"), async t => {
    for (const r of only || CORE) { await t.go(r); await okAudit(t.ok, t.p, (dark ? "dark " : "light ") + "phone #" + r); }
    await t.ev(() => ACT.menu && ACT.menu(document.querySelector(".menu-btn"), new Event("click"), {})); await t.wait(300);
    await okAudit(t.ok, t.p, (dark ? "dark " : "light ") + "phone navigation sheet");
  }, { dark, width: 400, height: 820 });

  for (const [dark, width] of [[false, 1280], [true, 1280], [false, 400], [true, 400]]) await T(`KA11Y-03-${dark ? "dark" : "light"}-${width}`, t => dialogs(t, `${dark ? "dark" : "light"} ${width}px`), { dark, width });

  for (const dark of [false, true]) for (const mode of ["mindwtr", "todoist", "mstodo", "appflowy", "ticktick", "things", "omnifocus", "superprod", "vikunja", "plane"]) await T(`KA11Y-04-${mode}-${dark ? "dark" : "light"}`, async t => {
    const tag = `${mode} ${dark ? "dark" : "light"}`;
    await t.ev(m => LF.setMode(m), mode); await settle(t.p);
    const routes = (await sideRoutes(t.p)).slice(0, dark ? 4 : 8);
    for (const r of routes) { await t.go(r); await okAudit(t.ok, t.p, tag + " #" + r); }
    await t.go("next");
    await t.ev(() => { const r = document.querySelector("#viewBody .row[data-id]"); if (r) openDrawer(r.dataset.id); }); await settle(t.p);
    await okAudit(t.ok, t.p, tag + " task editor");
  }, { dark });

  /* ---------- keyboard only ---------- */
  const focusInfo = p => p.evaluate(() => {
    const a = document.activeElement; if (!a || a === document.body) return { tag: "body", visible: false, desc: "body" };
    const cs = getComputedStyle(a);
    const ring = el => { const c = getComputedStyle(el); return (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0) || (c.boxShadow && c.boxShadow !== "none"); };
    // the element's own ring, or its field's (a quick-add or search box draws the ring around the input: :has(:focus-visible))
    const visible = ring(a) || (a.matches("input,textarea,select") && !!a.parentElement && ring(a.parentElement));
    return { tag: a.tagName.toLowerCase(), visible, inMain: !!a.closest("main,[role=main]"), inModal: !!a.closest("#modalWrap .modal"), inCap: !!a.closest("#capSheet"), inDrawer: !!a.closest("#drawer"), id: a.id, act: a.dataset.act || "", rowId: a.classList.contains("row") ? a.dataset.id : null,
      desc: `${a.tagName.toLowerCase()}${a.id ? "#" + a.id : ""}${a.dataset.id ? "@" + a.dataset.id : ""}${a.dataset.v ? "=" + a.dataset.v : ""}${a.dataset.route ? ">" + a.dataset.route : ""}${a.className && typeof a.className === "string" ? "." + a.className.trim().split(/\s+/).join(".") : ""}[${a.dataset.act || ""}]` };
  });

  await T("KA11Y-05", async ({ p, ev, ok }) => {
    await ev(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("Tab");
    let f = await focusInfo(p);
    ok(f.act === "spv-skip" && f.visible, "the first Tab stop is the skip link, with a visible focus ring (" + f.desc + ")");
    const hash = await ev(() => location.hash);
    await p.keyboard.press("Enter"); await p.waitForTimeout(150);
    f = await focusInfo(p);
    ok(f.inMain && (await ev(() => location.hash)) === hash, "Enter on the skip link moves focus into the main landmark without changing the page (" + f.desc + ")");
    // walk the whole tab order: every stop shows focus, nothing traps it
    await ev(() => document.activeElement && document.activeElement.blur());
    const seen = new Set(); const hidden = []; let same = 0, prev = "", stuck = false, wraps = 0;
    for (let i = 0; i < 400; i++) {
      await p.keyboard.press("Tab"); const x = await focusInfo(p);
      if (process.env.A11Y_DEBUG) console.log("    tab", i, x.desc, x.visible);
      if (x.tag === "body") { if (++wraps > 1) break; continue; } // the end of the page: once round to the top again
      const key = x.desc + "#" + i; if (x.desc === prev) { if (++same > 2) { stuck = true; break; } } else same = 0; prev = x.desc;
      seen.add(key); if (!x.visible) hidden.push(x.desc);
    }
    ok(!stuck && seen.size > 40, `Tab moves through ${seen.size} stops without getting stuck`);
    ok(hidden.length === 0, "every Tab stop shows a visible focus indicator" + (hidden.length ? ": " + [...new Set(hidden)].join(", ") : ""));
    // Shift+Tab walks back
    await p.keyboard.press("Shift+Tab"); const b = await focusInfo(p);
    ok(b.tag !== "body", "Shift+Tab walks back (" + b.desc + ")");
  });

  await T("KA11Y-06", async ({ p, ev, ok, go }) => {
    // modal: the shortcuts dialog from the header's ? button
    await ev(() => document.querySelector('.top [data-act="help"]').focus());
    await p.keyboard.press("Enter"); await p.waitForTimeout(250);
    let f = await focusInfo(p);
    ok(f.inModal, "Enter on the ? button opens the shortcuts dialog with focus inside it (" + f.desc + ")");
    ok(await ev(() => { const m = document.querySelector("#modalWrap .modal"); const id = m.getAttribute("aria-labelledby"); return m.getAttribute("role") === "dialog" && m.getAttribute("aria-modal") === "true" && !!(id ? (document.getElementById(id) || {}).textContent : m.getAttribute("aria-label")); }), "the dialog has role=dialog, aria-modal and a name");
    let out = 0; for (let i = 0; i < 25; i++) { await p.keyboard.press("Tab"); if (!(await focusInfo(p)).inModal) out++; }
    for (let i = 0; i < 8; i++) { await p.keyboard.press("Shift+Tab"); if (!(await focusInfo(p)).inModal) out++; }
    ok(out === 0, "Tab and Shift+Tab stay inside the dialog");
    await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    f = await focusInfo(p);
    ok(await ev(() => document.getElementById("modalWrap").hidden) && f.act === "help", "Esc closes it and focus returns to the ? button (" + f.desc + ")");
    // capture sheet: Add task in the sidebar
    await ev(() => document.querySelector("#side .side-add").focus());
    await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    f = await focusInfo(p);
    ok(f.inCap, "Enter on Add task opens the capture sheet with focus inside it (" + f.desc + ")");
    out = 0; for (let i = 0; i < 20; i++) { await p.keyboard.press("Tab"); if (!(await focusInfo(p)).inCap) out++; }
    ok(out === 0, "Tab stays inside the capture sheet");
    await p.keyboard.press("Escape"); await p.waitForTimeout(250);
    f = await focusInfo(p);
    ok(await ev(() => document.getElementById("capSheet").hidden) && f.act === "capture", "Esc closes the sheet and focus returns to Add task (" + f.desc + ")");
    // drawer: j selects a row (it takes the focus), Enter opens the drawer with focus in it, Esc gives it back to the row
    await go("next"); await ev(() => document.getElementById("view").focus());
    await p.keyboard.press("j"); await p.waitForTimeout(120);
    f = await focusInfo(p);
    ok(!!f.rowId && f.visible, "j moves the focus to the first task row, visibly (" + f.desc + ")");
    const rid = f.rowId;
    await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    f = await focusInfo(p);
    ok((await ev(() => S.openId)) === rid && f.inDrawer, "Enter opens that task's drawer and moves focus into it (" + f.desc + ")");
    await p.keyboard.press("Escape"); await p.waitForTimeout(300);
    f = await focusInfo(p);
    ok((await ev(() => S.openId)) == null && f.rowId === rid, "Esc closes the drawer and focus returns to the row (" + f.desc + ")");
    // a re-render keeps the keyboard row focused
    await ev(() => render()); await p.waitForTimeout(150);
    ok((await focusInfo(p)).rowId === rid, "a re-render keeps the focus on the keyboard row");
  });

  await T("KA11Y-07", async ({ p, ev, ok, go }) => {
    // sidebar: focus a nav item and press Enter
    await ev(() => document.querySelector('#side [data-route="next"]').focus());
    await p.keyboard.press("Enter"); await p.waitForTimeout(250);
    ok((await ev(() => S.route)) === "next", "Enter on a sidebar item opens that list");
    ok(await ev(() => document.querySelector('#side [data-route="next"]').getAttribute("aria-current") === "page"), "the current list is marked aria-current=page");
    // folding a sidebar group reports its state
    const fold = await ev(() => { const b = document.querySelector("#side .nav-fold"); b.focus(); return b.getAttribute("aria-expanded"); });
    await p.keyboard.press("Enter"); await p.waitForTimeout(200);
    ok((await ev(() => document.querySelector("#side .nav-fold").getAttribute("aria-expanded"))) !== fold, "Enter on a sidebar group heading folds it and aria-expanded follows");
    await p.keyboard.press("Enter"); await p.waitForTimeout(200);
    // complete a task with the keyboard only
    await ev(() => document.getElementById("view").focus());
    await p.keyboard.press("j"); await p.waitForTimeout(100);
    const id = (await focusInfo(p)).rowId;
    await p.keyboard.press("e"); await p.waitForTimeout(250);
    ok(await ev(id => isDoneStatus(S.tasks[id]), id), "e completes the keyboard row's task");
    // quick add: a, type, Enter
    await ev(() => { document.activeElement.blur(); });
    await p.keyboard.press("a"); await p.waitForTimeout(100);
    ok((await focusInfo(p)).id === "qa", "a focuses quick add");
    await p.keyboard.type("Keyboard only task"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    ok(await ev(() => Object.values(S.tasks).some(t => t.title === "Keyboard only task")), "Enter in quick add adds the task");
    // command palette: Ctrl+K, type, Enter
    await ev(() => document.activeElement.blur());
    await p.keyboard.press("Control+k"); await p.waitForTimeout(250);
    ok((await focusInfo(p)).id === "pl-pal-q", "Ctrl+K opens the command palette with focus in its search");
    await p.keyboard.type("Upcoming"); await p.waitForTimeout(250); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    ok((await ev(() => S.route)) === "upcoming" && (await ev(() => document.getElementById("modalWrap").hidden)), "typing a page name and Enter goes there and closes the palette");
    // view tabs: arrow keys move between tabs
    await go("filter-f-week"); // a saved filter shows its views as tabs
    await ev(() => document.querySelector('#view [role="tablist"] [role="tab"]').focus());
    await p.keyboard.press("ArrowRight"); await p.waitForTimeout(80);
    ok(await ev(() => { const tabs = [...document.querySelectorAll('#view [role="tablist"] [role="tab"]')]; return tabs.indexOf(document.activeElement) === 1; }), "ArrowRight moves to the next view tab");
    await p.keyboard.press("Enter"); await p.waitForTimeout(250);
    ok(await ev(() => { const s = document.querySelector('#view [role="tab"][aria-selected="true"]'); const tabs = [...document.querySelectorAll('#view [role="tablist"] [role="tab"]')]; return tabs.indexOf(s) === 1; }), "Enter selects it (aria-selected)");
  });

  await T("KA11Y-08", async ({ p, ev, ok, go }) => {
    await go("inbox");
    ok(await ev(() => document.querySelectorAll("main, [role=main]").length === 1), "exactly one main landmark");
    ok(await ev(() => !!document.querySelector("nav, [role=navigation]") && !!document.querySelector("#side[aria-label]")), "navigation landmarks and a labelled sidebar");
    const noH1 = [];
    for (const r of ["inbox", "next", "today", "upcoming", "projects", "calendar", "settings", "trash"]) { await go(r); if (!(await ev(() => !!document.querySelector("#view h1")))) noH1.push(r); }
    ok(noH1.length === 0, "every page has a level-1 heading" + (noH1.length ? ": missing on " + noH1.join(", ") : ""));
    ok(await ev(() => { const t = document.getElementById("toasts"); return t.getAttribute("aria-live") === "polite"; }), "toasts are a polite live region");
    await ev(() => toast("Saved for the live region test")); await p.waitForTimeout(100);
    ok(await ev(() => document.getElementById("toasts").textContent.includes("Saved for the live region test")), "a toast lands inside the live region");
    ok(await ev(() => { const l = document.getElementById("a11yLive"); return !!l && l.getAttribute("role") === "status" && l.getAttribute("aria-live") === "polite"; }), "a polite status region exists for sync announcements");
    await ev(() => { const s = document.querySelector("#sync .lbl"); s.textContent = "Sync failed: offline"; }); await p.waitForTimeout(100);
    ok(await ev(() => document.getElementById("a11yLive").textContent.includes("Sync failed: offline")), "a sync status change is announced through it");
    // switches in Settings: native checkboxes with names and states
    await go("settings/general");
    const sw = await ev(() => { const xs = [...document.querySelectorAll("#viewBody .switch input[type=checkbox]")]; const bad = xs.filter(x => !((x.labels && [...x.labels].some(l => l.textContent.trim())) || x.getAttribute("aria-label") || x.getAttribute("aria-labelledby"))); return { n: xs.length, bad: bad.map(x => x.outerHTML.slice(0, 160)) }; });
    ok(sw.n > 3 && !sw.bad.length, `Settings switches are named checkboxes, their state is the checked state (${sw.n} switches${sw.bad.length ? "; unnamed: " + sw.bad.join(" | ") : ""})`);
    // the board's drag-and-drop alternative: the drawer's column picker is a named select
    const id = await ev(() => { const p = Object.values(S.projects).find(x => !x.deletedAt && (x.views || []).some(v => v.kind === "kanban")); const t = Object.values(S.tasks).find(t => t.projectId === p.id && !t.deletedAt); return t.id; });
    await ev(id => openDrawer(id), id); await p.waitForTimeout(250);
    ok(await ev(() => { const s = document.querySelector('#drawer select[data-f="bucket"]'); return !!s && /column/i.test(s.getAttribute("aria-label") || ""); }), "the drawer offers a named Kanban column picker (keyboard alternative to dragging a card)");
    ok(await ev(() => { const s = document.querySelector('#drawer select[data-f="status"], #drawer [data-f="status"]'); return !!s; }), "the drawer offers a status picker (alternative to dragging between status columns)");
    // dialogs get a name from their heading
    await ev(() => closeDrawer()); await ev(() => openModal("<h2>Test dialog</h2><p>Body</p><div class=\"row-btns\"><button class=\"btn\" data-act=\"close-modal\">Close</button></div>"));
    ok(await ev(() => { const m = document.querySelector("#modalWrap .modal"); return (document.getElementById(m.getAttribute("aria-labelledby")) || {}).textContent === "Test dialog"; }), "a dialog is named after its heading");
  });

  await T("KA11Y-09-motion", async ({ p, ev, ok }) => {
    ok(await ev(() => matchMedia("(prefers-reduced-motion: reduce)").matches), "reduced motion is on");
    const moving = await ev(() => [...document.querySelectorAll("#side .nav, .twisty svg, .btn, .row")].slice(0, 200).filter(e => { const cs = getComputedStyle(e); return (parseFloat(cs.transitionDuration) > 0.02) || (cs.animationName !== "none" && parseFloat(cs.animationDuration) > 0.02); }).length);
    ok(moving === 0, "no transitions or animations run with reduced motion (" + moving + " moving)");
  }, { reduced: true });

  await T("KA11Y-09-reflow", async ({ p, ev, ok, go }) => {
    // 200 % zoom of a 1280 px window = a 640 px CSS viewport; 400 % = 320 px (WCAG 1.4.10)
    const wide = [];
    for (const w of [640, 320]) {
      await p.setViewportSize({ width: w, height: 800 });
      for (const r of ["inbox", "next", "today", "upcoming", "projects", "calendar", "settings", "settings/about"]) { await go(r); if (await ev(() => document.documentElement.scrollWidth > window.innerWidth + 1)) wide.push(w + "px #" + r); }
    }
    ok(wide.length === 0, "no page-level horizontal scroll at 200 % and 400 % zoom" + (wide.length ? ": " + wide.join(", ") : ""));
  });

  await browser.close();
  console.log(`\naxe: ${tally.runs} runs, ${tally.total} serious/critical nodes (${tally.allowed} allowlisted). By rule: ${JSON.stringify(tally.byRule)}`);
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f.slice(0, 3000))); process.exit(1); }
})();
