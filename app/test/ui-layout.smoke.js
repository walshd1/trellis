/* Smoke test for the layout shell (js/core/ui-layout.js + ui-base sidebar/toolbar + Focus/Board filters).
   Run: node test/ui-layout.smoke.js */
const path = require("path");
const { browserType, settle, until } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const url = "file://" + path.resolve(__dirname, "../index.html");
const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };

(async () => {
  const b = await browserType.launch();
  const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  p.on("pageerror", e => errs.push(e.message));
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 120) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await settle(p);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });

  /* sidebar groups */
  const groups = await ev(() => [...document.querySelectorAll("#side [data-nav-group]")].map(g => g.dataset.navGroup));
  ok(JSON.stringify(groups) === JSON.stringify(["lists", "smart", "projects", "afp-pages", "dxo-org", "om-side", "organize", "ox-tags", "filters", "extras"]), "sidebar groups in Mindwtr order, plus Smart lists after Lists, Pages after Projects (AppFlowy, js/notes/pages.js), Folders and collections after Pages (docs wave, js/notes/docs-org.js), Objects after them (object-model wave, js/objects/objects.js) and Tags (TickTick, js/org-extra.js) before Filters: " + groups.join(","));
  const order = await ev(() => [...document.querySelectorAll("#side .nav[data-route]")].map(x => x.dataset.route));
  ok(order.indexOf("inbox") < order.indexOf("focus") && order.indexOf("focus") < order.indexOf("next") && order.indexOf("board") < order.indexOf("review-home"), "Inbox, Focus, lists, then organize");
  ok(await ev(() => ["trash", "jira", "worklog", "analytics"].every(r => document.querySelector(`#side [data-nav-group="extras"] [data-route="${r}"]`))), "Trellis extras and NAV_EXTRA routes land in Extras");
  ok(await ev(() => ["today", "upcoming", "myday", "important", "tomorrow", "planned", "all"].every(r => document.querySelector(`#side [data-nav-group="smart"] [data-route="${r}"]`)) && !document.querySelector('#side [data-nav-group="smart"] .nav-items').hidden), "smart lists sit in the open Smart lists group (not hidden in Extras)");
  ok(await ev(() => document.querySelector('#side [data-nav-group="extras"] .nav-items').hidden), "Extras folded by default");
  await p.click('#side [data-act="nav-fold"][data-v="lists"]'); await settle(p);
  ok(await until(p, () => document.querySelector('#side [data-nav-group="lists"] .nav-items').hidden && (JSON.parse(localStorage.getItem("trellis-layout-v1") || "{}").navFolded || {}).lists === true), "fold persists per device");
  await p.click('#side [data-act="nav-fold"][data-v="lists"]'); await settle(p);
  await ev(() => go("settings/appearance")); await settle(p);
  await p.locator('[data-act-change="nav-hide"][data-v="board"]').uncheck(); await settle(p);
  ok(await ev(() => !document.querySelector('#side [data-route="board"]')), "Show in sidebar hides an entry");
  await p.locator('[data-act-change="nav-hide"][data-v="board"]').check(); await settle(p);

  /* list toolbar */
  await ev(() => go("inbox")); await settle(p);
  ok(await p.locator('#viewHead [data-act-change="ltb-sort"]').count() === 1, "inbox has the list toolbar");
  await p.selectOption('#viewHead [data-act-change="ltb-sort"]', "title"); await settle(p);
  const titles = await ev(() => [...document.querySelectorAll("#viewBody .row .row-title")].map(x => x.textContent));
  ok(titles.length >= 3 && JSON.stringify(titles) === JSON.stringify(titles.slice().sort((a, c) => a.localeCompare(c))), "sort by title");
  ok(await ev(() => JSON.parse(localStorage.getItem("trellis-layout-v1"))["sort:inbox"] === "title"), "sort remembered per view");
  await p.click('#viewHead [data-act="ltb-details"]'); await settle(p);
  ok(await ev(() => document.querySelectorAll("#viewBody .row-main.compact").length > 0), "Details off → compact rows");
  await ev(() => go("next")); await settle(p);
  await p.selectOption('#viewHead [data-act-change="ltb-group"]', "tag"); await settle(p);
  ok(await p.locator("#viewBody .group-h", { hasText: "#example" }).count() === 1, "group by tag");

  /* Focus: filters popover + saved filters + timer default off */
  await ev(() => go("focus")); await settle(p);
  ok(await p.locator('[data-act="pomo-kind"]').count() === 0, "focus timer hidden by default");
  await p.click('#viewHead [data-act="fpop"]'); await settle(p);
  await p.click('.fpop [data-act="ctx-cycle"][data-v="home"]'); await settle(p);
  ok(/1/.test(await p.textContent('#viewHead [data-act="fpop"] .badge')), "active filter count badge");
  await p.click('.fpop [data-act="tag-cycle"][data-v="example"]'); await p.click('.fpop [data-act="tag-cycle"][data-v="example"]'); await settle(p);
  ok(await ev(() => !document.querySelector("#viewBody .row")), "tag exclude filters out tagged rows");
  await p.click('.fpop [data-act="tag-cycle"][data-v="example"]'); await settle(p);
  await p.fill('.fpop .ff-save input', "Home stuff"); await p.press('.fpop .ff-save input', "Enter"); await settle(p);
  ok(await ev(() => (S.settings.focusFilters || []).some(f => f.name === "Home stuff" && f.filter.ctx[0].v === "home")), "saved Focus filter stored in settings");
  await p.click('.fpop [data-act="ff-all"]'); await settle(p);
  ok(await ev(() => !S.ui.nextFilter.ctx.length), "All clears the filters");
  await p.click('.fpop [data-act="ff-apply"]'); await settle(p);
  ok(await ev(() => S.ui.nextFilter.ctx.length === 1 && S.ui.focusSaved), "saved filter re-applies");
  await p.click('#viewHead h1'); await settle(p);
  ok(await p.locator(".fpop").count() === 0, "click outside closes the popover");
  await ev(() => ACT["ff-all"]()); await settle(p);

  /* Board search + filters */
  await ev(() => go("board")); await settle(p);
  await p.fill("#boardSearch", "paint"); await settle(p);
  ok(await ev(() => document.activeElement.id === "boardSearch" && [...document.querySelectorAll("[data-board-card]")].every(c => /paint/i.test(c.textContent))), "board search filters live and keeps focus");
  await p.fill("#boardSearch", ""); await settle(p);
  await p.click('#viewHead [data-act="fpop"][data-v="board"]'); await settle(p);
  ok(await p.locator('.fpop [data-act-change="f-project"]').count() === 1 && await p.locator('.fpop [data-act-change="f-area"]').count() === 1, "board filters offer project and area");

  /* phone: tab bar, capture sheet, nav sheet, alert dock */
  const q = await b.newPage({ viewport: { width: 400, height: 860 }, colorScheme: "dark" });
  q.on("pageerror", e => errs.push("phone: " + e.message));
  await q.goto(url + "#focus"); await q.waitForFunction(() => typeof S !== "undefined" && S.ready); await q.waitForTimeout(300);
  ok(await q.isVisible("#tabbar .tab-cap") && !(await q.isVisible(".menu-btn")), "phone: tab bar shown, hamburger hidden");
  await q.click("#tabbar .tab-cap"); await q.fill("#capText", "Call Ana fri @phone"); await q.waitForTimeout(80);
  ok(/@phone/.test(await q.textContent("#capPreview")), "capture sheet shows the parser preview");
  ok(await q.evaluate(() => document.getElementById("capText").hasAttribute("data-qa-suggest")), "capture input opts into quick-add autocomplete");
  await q.click('.cap button[type="submit"]'); await q.waitForTimeout(150);
  ok(await q.evaluate(() => Object.values(S.tasks).some(t => t.title.startsWith("Call Ana") && (t.contexts || []).includes("phone"))) && await q.evaluate(() => document.getElementById("capSheet").hidden), "capture adds the task and closes");
  await q.click('#tabbar [data-act="menu"]'); await q.waitForTimeout(250);
  ok(await q.evaluate(() => document.getElementById("side").getBoundingClientRect().top < 400), "More opens the navigation sheet");
  await q.click('#side [data-route="next"]'); await q.waitForTimeout(200);
  ok(await q.evaluate(() => S.route === "next" && !document.body.classList.contains("nav-open")), "nav sheet closes on navigation");
  await q.evaluate(() => { const t = Object.values(S.tasks)[0]; S.alerts = [{ type: "task", id: t.id, at: nowStr(), label: "Due now" }]; renderAlerts(); });
  const al = await q.evaluate(() => { const a = document.getElementById("alerts"); const r = a.getBoundingClientRect(); return { folded: a.classList.contains("folded"), h: r.height, bottom: r.bottom, tab: document.getElementById("tabbar").getBoundingClientRect().top }; });
  ok(al.folded && al.h < 60 && al.bottom <= al.tab, "phone: alerts dock above the tab bar as a folded stack");
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= 400), "no horizontal scroll at 400px");

  await b.close();
  if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
  console.log(`ui-layout smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
