/* Start-up weight split (docs/build.md "Start-up weight"; CONTRACT.md section 5 "Lazy groups"), ids SLZ-xx: the code moved
 * out of start-up into the "pjpages" (js/projects/project-pages-ui.js) and "drawer" (js/tasks/drawer-ui.js) groups is not
 * loaded before the first screen, and loads on first use through the stubs left at start-up. The idle warm-up is held back
 * (requestIdleCallback never fires) so only first use can load the groups.
 *   SLZ-01 after start-up (Focus / Inbox drawn): neither group is loaded, their globals are absent, and (source build) no
 *          script tag for their files
 *   SLZ-02 the Projects page: its body stub loads "pjpages" and the page is drawn (no "Loading…" left); New project opens
 *          its modal through an ACT stub and creates the project
 *   SLZ-03 a task opened with openDrawer: renderDrawer shows "Loading…", loads "drawer" and draws the editor; a second
 *          open draws at once
 *   SLZ-04 an ACT stub called before its group loaded (new-project) loads the group and runs the real handler once
 *   SLZ-05 the idle warm-up still loads both groups when the browser is idle (eager: "idle")
 *   SLZ-06 English catalogue split: with js/i18n/i18n-en.js unavailable, each first screen (Focus, Inbox, Today, Upcoming,
 *          Next, Waiting, Someday, My Day) is drawn after the wait from js/i18n/i18n.js's subset alone, no key missed, no
 *          raw key shown
 *   SLZ-07 the whole catalogue runs before the first screen and is asked for once
 *   SLZ-08 a start in another language has it too
 * Works against a build too (TRELLIS_APP_DIR): the checks use Lazy.loaded and the groups' globals, not file names.
 * Run: node app/test/startup-lazy.smoke.js (ONLY=SLZ-02 runs one) */
"use strict";
const path = require("path");
const { browserType: chromium, appDir, settle } = require("./browser-lib.js");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const FULL_EN = require("../js/i18n/i18n.js").EN; // in Node: every English string (js/i18n/i18n-en.js)
const NO_IDLE = () => { window.requestIdleCallback = () => 0; };
let n = 0; const fails = []; let browser;

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: o.locale || "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    if (o.block) await p.route(u => o.block.test(String(u)), r => r.abort());
    if (o.idle !== true) await p.addInitScript(NO_IDLE);
    await p.goto(APP + "#" + (o.route || "focus"));
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 200) => p.waitForTimeout(ms);
    await fn({ p, ok, ev, wait });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
const state = ev => ev(() => ({
  pj: Lazy.loaded("pjpages"), dr: Lazy.loaded("drawer"),
  pjG: !!(window.ProjectUI && window.ProjectUI._ui), drG: typeof DRAWER_H !== "undefined",
  tags: document.querySelectorAll('script[src*="project-pages-ui"], script[src*="drawer-ui"]').length,
}));

(async () => {
  browser = await chromium.launch();

  for (const route of ["focus", "inbox"]) {
    await T("SLZ-01", async ({ ok, ev, wait }) => {
      await wait(800);
      const s = await state(ev);
      ok(!s.pj && !s.pjG, route + ": the pjpages group is not loaded at start-up");
      ok(!s.dr && !s.drG, route + ": the drawer group is not loaded at start-up");
      if (!appDir()) ok(s.tags === 0, route + ": no script tag for project-pages-ui.js or drawer-ui.js");
      ok(await ev(() => !!document.querySelector("#viewBody") && !document.querySelector("[data-pj-lz], [data-drawer-lz]")), route + ": the first screen is drawn without a Loading placeholder");
    }, { route });
  }

  await T("SLZ-02", async ({ p, ok, ev, wait }) => {
    await ev(() => go("projects"));
    await p.waitForFunction(() => Lazy.loaded("pjpages") && !document.querySelector("[data-pj-lz]"), null, { timeout: 15000 });
    ok((await state(ev)).pjG, "opening Projects loads the pjpages group");
    ok(await ev(() => S.route === "projects" && !!document.querySelector('#viewBody [data-act="new-project"], [data-act="new-project"]')), "the Projects page is drawn with its New project button");
    await p.click('[data-act="new-project"]'); await settle(p);
    await p.fill('#modalWrap [name="name"]', "Lazy move");
    await p.click("#modalWrap button.primary"); await wait(300);
    ok(await ev(() => { const x = Object.values(S.projects).find(q => q.name === "Lazy move"); return !!x && S.route === "project-" + x.id && !!document.querySelector("#projHead h1"); }), "New project creates the project and opens its page with the header");
  });

  await T("SLZ-03", async ({ p, ok, ev, wait }) => {
    const id = await ev(() => createTask({ title: "Lazy drawer task", status: "next" }).id);
    ok(!(await state(ev)).dr, "creating a task does not load the drawer group");
    await ev(i => openDrawer(i), id);
    await p.waitForFunction(() => Lazy.loaded("drawer") && !document.querySelector("[data-drawer-lz]") && document.querySelector("#drawer .dsec"), null, { timeout: 15000 });
    ok((await state(ev)).drG, "opening a task loads the drawer group");
    ok(await ev(() => document.querySelector("#drawer").textContent.includes("Lazy drawer task") || [...document.querySelectorAll("#drawer input, #drawer textarea")].some(x => x.value === "Lazy drawer task")), "the drawer shows the task");
    await ev(() => closeDrawer()); await settle(p);
    await ev(i => openDrawer(i), id); await settle(p);
    ok(await ev(() => !document.querySelector("[data-drawer-lz]") && !!document.querySelector("#drawer .dsec")), "a second open draws at once");
  });

  await T("SLZ-04", async ({ p, ok, ev, wait }) => {
    await ev(() => ACT["new-project"](document.body, new Event("click"), {}));
    await p.waitForFunction(() => Lazy.loaded("pjpages") && document.querySelector('#modalWrap [name="name"]'), null, { timeout: 15000 });
    ok(true, "an ACT stub called before the group loaded opens the New project modal once it is in");
    ok(await ev(() => document.querySelectorAll('#modalWrap [name="name"]').length === 1), "the modal opened once");
    await ev(() => closeModal && closeModal()); await settle(p);
  });

  await T("SLZ-04b", async ({ p, ok, ev, wait }) => {
    ok(await ev(() => !Lazy.loaded("pjpages")), "project pages not loaded yet");
    await ev(() => { S.settings.areas = [{ id: "aw", name: "Work", color: "#3366cc" }]; saveSettings(); });
    await ev(() => ACT["new-area"](document.body, new Event("click"), {}));
    await p.waitForFunction(() => document.querySelector('#modalWrap select[name="w9dParent"]'), null, { timeout: 15000 }).catch(() => {});
    ok(await ev(() => !!document.querySelector('#modalWrap select[name="w9dParent"]')), "New area opened before the group loaded still offers the Inside (folder) choice");
    await ev(() => closeModal && closeModal()); await settle(p);
  });

  await T("SLZ-05", async ({ p, ok }) => {
    await p.waitForFunction(() => Lazy.loaded("pjpages") && Lazy.loaded("drawer"), null, { timeout: 15000 });
    ok(true, "both groups load when the browser is idle");
  }, { idle: true });

  /* The English catalogue split (js/i18n/i18n-en.js; js/i18n/i18n.js keeps the first screens' strings). */
  for (const route of ["focus", "inbox", "today", "upcoming", "next", "waiting", "someday", "myday"]) {
    await T("SLZ-06", async ({ ok, ev }) => {
      const missed = await ev(() => !I18n.full && I18n.missed);
      ok(Array.isArray(missed) && missed.every(k => !(k in FULL_EN)), route + ": with the whole catalogue unavailable, drawn in English from the start-up subset after the wait, no string missing" + (missed && missed.length ? ": " + missed.filter(k => k in FULL_EN).slice(0, 8).join(", ") : ""));
      ok(await ev(() => !/\b(nav|route|toast|i7)\.[A-Za-z]/.test(document.body.innerText)), route + ": no raw key on screen");
    }, { route, block: /i18n-en/ });
  }
  await T("SLZ-07", async ({ ok, ev }) => {
    ok(await ev(() => I18n.full && Object.keys(I18n.EN).length > 5000 && I18n.t("sync.devices", { count: 2 }) === "2 devices"), "the whole catalogue ran before the first screen (EN is whole at S.ready)");
    ok(await ev(() => document.querySelectorAll('script[src*="i18n-en"]').length) === 1, "it is asked for once");
  }, { route: "focus" });
  await T("SLZ-08", async ({ ok, ev }) => {
    ok(await ev(() => I18n.full && I18n.lang === "de"), "a start in another language has the whole English catalogue too (its fallback)");
  }, { route: "focus", locale: "de-DE" });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} FAILED (of ${n} checks)\n` + fails.join("\n") : `\nALL PASSED (${n} checks)`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
