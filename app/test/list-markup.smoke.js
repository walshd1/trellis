/* Task-list semantics written into the markup at render time (js/core/ui-base.js liA / nameOf / listOpen / rowsList /
   flatList / listHTML, js/tasks/outline.js nestedRowsHTML, js/core/render-perf.js light rows, js/core/a11y.js relist), in
   Chromium through Playwright with the network blocked:
     LM-01 the list helpers' html: role list named after its heading's text (icons and the count badge dropped, quotes
           escaped), the page title when there is no heading, no role for name false; rows listitems with aria-level and
           their place per level, flat lists numbered too; all of it without js/core/a11y.js;
     LM-02 a windowed list (600 tasks): light placeholder rows and full rows carry role listitem and the right
           posinset / setsize, and rows filled in on scroll keep them;
     LM-03 rows moved after a render (pinned first, js/tasks/row-order.js) are numbered again by js/core/a11y.js's AFTER step;
     LM-04 lists named after a translated heading carry the translation in their markup (German: My Day's Suggestions,
           Focus's Upcoming, a project's untitled section / No section / References, a timeline's Without dates), not the
           English literal (the literal translator, js/i18n/languages.js, only patches the page afterwards);
     LM-05 rows moved into the Pinned group (js/tasks/pinned-group.js) and the backlog (js/tasks/cross-tool-extras.js) are
           numbered again in the lists they left and joined, the outline's level cap (6) is the one relist uses, and a
           render that changes no place writes no list attribute.
   Run: NODE_PATH=/path/to/node_modules node app/test/list-markup.smoke.js   (ONLY=LM-02 runs one) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const J = JSON.stringify;

/** Run one test in a fresh page (network blocked, start-up done); fn gets {p, ok, ev, wait}. */
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    await fn({ p, ok, ev, wait });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { await ctx.close(); }
};

/** In the page: every role=list .list in #viewBody whose rows' posinset / setsize differ from their places per level (from data-depth). */
const misnumbered = () => [...document.querySelectorAll("#viewBody .list[role=list]")].flatMap(l => {
  const p = [], rs = [...l.children].filter(k => k.matches(".row[data-id]"));
  rs.forEach(k => { const d = +k.dataset.depth || 0; p.length = Math.min(p.length, d + 1); k._t = (p[d] = p[d] || []); k._i = k._t.push(k); });
  return rs.filter(k => k.getAttribute("role") !== "listitem" || k.getAttribute("aria-level") !== String((+k.dataset.depth || 0) + 1)
    || k.getAttribute("aria-posinset") !== String(k._i) || k.getAttribute("aria-setsize") !== String(k._t.length)).map(k => k.dataset.id);
});

(async () => {
  browser = await chromium.launch();

  await T("LM-01", async ({ ok, ev }) => {
    const r = await ev(() => {
      const a = createTask({ title: "Parent" }).id, b = createTask({ title: "Kid 1" }).id, c = createTask({ title: "Kid 2" }).id, d = createTask({ title: "Other" }).id;
      makeSubtask(b, a); makeSubtask(c, a);
      const div = document.createElement("div"); const at = (sel, k) => [...div.querySelectorAll(sel)].map(e => e.getAttribute(k));
      div.innerHTML = listHTML([a, b, c, d].map(id => S.tasks[id]), 0, `${ic("focus")} Today's <b>Focus</b><span class="n">3</span>`);
      const nested = { role: at(".list", "role")[0], name: at(".list", "aria-label")[0], roles: at(".row", "role"), lv: at(".row", "aria-level"), pos: at(".row", "aria-posinset"), set: at(".row", "aria-setsize") };
      div.innerHTML = rowsList(0, [a, d].map(id => S.tasks[id]));
      const flat = { name: at(".list", "aria-label")[0], pos: at(".row", "aria-posinset"), set: at(".row", "aria-setsize") };
      div.innerHTML = flatList(0, ["x", "y", "z"], s => `<div class="row" data-id="${s}">${s}</div>`, "extra");
      const fl = { cls: div.firstChild.className, pos: at(".row", "aria-posinset"), set: at(".row", "aria-setsize"), roles: at(".row", "role") };
      div.innerHTML = listOpen('Say "hi" &amp; go') + "</div>";
      const q = at(".list", "aria-label")[0];
      div.innerHTML = listOpen(false, "plain") + "</div>";
      const plain = [div.firstChild.getAttribute("role"), div.firstChild.getAttribute("aria-label"), div.firstChild.className];
      return { nested, flat, fl, q, plain, liNone: liA(0, 1, 0) };
    });
    ok(r.nested.role === "list" && r.nested.name === "Today's Focus", "listHTML: role list named after the heading's text, without icon and count: " + J(r.nested.name));
    ok(r.nested.roles.every(x => x === "listitem") && r.nested.lv.join() === "1,2,2,1", "rows are listitems with aria-level by depth: " + r.nested.lv.join());
    ok(r.nested.pos.join() === "1,1,2,2" && r.nested.set.join() === "2,2,2,2", "posinset / setsize per level: " + r.nested.pos.join() + " / " + r.nested.set.join());
    ok(r.flat.name === "Inbox" && r.flat.pos.join() === "1,2" && r.flat.set.join() === "2,2", "rowsList with no heading takes the page title and numbers its rows: " + J(r.flat));
    ok(r.fl.cls === "list extra" && r.fl.roles.every(x => x === "listitem") && r.fl.pos.join() === "1,2,3" && r.fl.set.join() === "3,3,3", "flatList numbers its own rows: " + J(r.fl));
    ok(r.q === 'Say "hi" & go', "a quote in the name is escaped in the attribute: " + J(r.q));
    ok(r.plain[0] === null && r.plain[1] === null && r.plain[2] === "list plain", "name false: a plain .list with no role or name");
    ok(r.liNone === "", "liA without a set size adds nothing (a row outside a list)");
  });

  await T("LM-02", async ({ ok, ev, wait }) => {
    await ev(() => { for (let i = 0; i < 600; i++) createTask({ title: "Bulk task " + String(i).padStart(4, "0"), status: "next" }); go("next"); });
    await wait(400);
    const st = await ev(() => ({ light: document.querySelectorAll("#viewBody .row.w11p-ph[data-id]").length, rows: document.querySelectorAll("#viewBody .row[data-id]").length }));
    ok(st.rows === 600 && st.light > 300, "the list is windowed (light placeholder rows): " + J(st));
    const bad = await ev(misnumbered);
    ok(bad.length === 0, "light and full rows carry role listitem, aria-level and their place: " + bad.length + " wrong");
    const ph = await ev(() => { const r = document.querySelector("#viewBody .row.w11p-ph[data-id]"); return r && [r.getAttribute("role"), r.getAttribute("aria-setsize")]; });
    ok(ph && ph[0] === "listitem" && ph[1] === "600", "a placeholder row is item n of 600: " + J(ph));
    await ev(() => { const sc = document.getElementById("scroll"); sc.scrollTop = sc.scrollHeight; }); await wait(500);
    const end = await ev(() => { const rs = [...document.querySelectorAll("#viewBody .row[data-id]")]; const l = rs[rs.length - 1]; return { light: l.classList.contains("w11p-ph"), pos: l.getAttribute("aria-posinset"), set: l.getAttribute("aria-setsize"), role: l.getAttribute("role") }; });
    ok(!end.light && end.role === "listitem" && end.pos === "600" && end.set === "600", "the last row, filled in on scroll, is still item 600 of 600: " + J(end));
    ok((await ev(misnumbered)).length === 0, "after filling in, every row still has the right place");
  });

  await T("LM-03", async ({ ok, ev, wait }) => {
    await ev(() => Lazy.load("a11y"));
    const id = await ev(() => { createTask({ title: "First" }); createTask({ title: "Second" }); const t = createTask({ title: "Third" }); go("inbox"); return t.id; });
    await wait(300);
    await ev(id => { updateTask(id, { pinned: true }); scheduleRender(); }, id); await wait(400);
    const r = await ev(id => { const row = document.querySelector(`#viewBody .row[data-id="${id}"]`); const l = row.parentElement; return { first: l.firstElementChild === row, pos: row.getAttribute("aria-posinset"), set: row.getAttribute("aria-setsize") }; }, id);
    ok(r.first, "the pinned row moved to the top of its list (js/tasks/row-order.js)");
    ok(r.pos === "1" && r.set === "3", "and it is numbered again as item 1 of 3: " + J(r));
    ok((await ev(misnumbered)).length === 0, "every row of the list has its new place");
  });

  await T("LM-04", async ({ ok, ev }) => {
    const r = await ev(async () => {
      await Lazy.load("pjpages"); // project views draw their lists from the lazy project pages group
      await Lazy.load("gantt"); // the Gantt view is a Lazy group (js/projects/project-gantt.js): "Loading…" until it is in
      S.settings.language = "de"; saveSettings(); if (I18nX.preload) await I18nX.preload(); render();
      const names = h => (h.match(/<div class="list[^"]*"[^>]*>/g) || []).map(x => (/aria-label="([^"]*)"/.exec(x) || [])[1]);
      const pr = createProject({ name: "P" }); pr.sections = [{ id: "s1", title: "" }]; saveProject(pr);
      createTask({ title: "A", status: "next", projectId: pr.id }); const b = createTask({ title: "B", status: "next", projectId: pr.id }); b.sectionId = "s1"; saveTask(b);
      createTask({ title: "R", status: "reference", projectId: pr.id }); createTask({ title: "U", status: "next", start: addDays(today(), 3) }); createTask({ title: "S", status: "next", starred: true });
      const ts = all().filter(t => t.projectId === pr.id);
      return { lang: I18n.lang, myday: names(BODY.myday()), focus: names(BODY.focus()), list: names(projectViewHTML({ kind: "project", id: pr.id }, { id: "v1", kind: "list" }, ts)),
        gantt: names(projectViewHTML({ kind: "project", id: pr.id }, { id: "v2", kind: "gantt", showUndated: true }, ts)),
        want: { sugg: I18n.t("spv.acLabel"), up: I18n.t("nav.upcoming"), untitled: I18n.t("plan.untitledSection"), none: I18n.t("projects.noSection"), refs: I18n.t("w11s.refs"), undated: I18n.t("ix.withoutDates") } };
    });
    const w = r.want;
    ok(r.lang === "de" && w.sugg !== "Suggestions" && w.up !== "Upcoming", "the German catalogue is loaded: " + J(w));
    ok(r.myday.includes(w.sugg) && !r.myday.includes("Suggestions"), "My Day's Suggestions list is named in German: " + J(r.myday));
    ok(r.focus.includes(w.up) && !r.focus.includes("Upcoming"), "Focus's Upcoming list is named in German: " + J(r.focus));
    ok(r.list.includes(w.untitled) && r.list.includes(w.none) && r.list.includes(w.refs), "a project's section and References lists are named in German: " + J(r.list));
    ok(r.gantt.includes(w.undated), "the timeline's Without dates list is named in German: " + J(r.gantt));
  });

  await T("LM-05", async ({ ok, ev, wait }) => {
    await ev(() => Lazy.load("a11y"));
    const ids = await ev(() => {
      const mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o)).id;
      const T = today(), r = { due: [mk("Due 1", { due: T }), mk("Due 2", { due: T }), mk("Due 3", { due: T })], next: [mk("Next 1"), mk("Next 2")] };
      updateTask(r.due[1], { pinned: true }); updateTask(r.next[1], { pinned: true }); go("focus"); return r;
    });
    await wait(400);
    const pg = await ev(ids => {
      const g = document.querySelector("#viewBody .w5u-pinned"); const list = g && g.querySelector(".list");
      const rows = list ? [...list.querySelectorAll(".row[data-id]")] : [];
      const today = document.querySelector(`#viewBody .row[data-id="${ids.due[2]}"]`);
      return { pinned: rows.map(x => [x.getAttribute("aria-posinset"), x.getAttribute("aria-setsize")].join("/")), left: today && [today.getAttribute("aria-posinset"), today.getAttribute("aria-setsize")].join("/") };
    }, ids);
    ok(pg.pinned.join() === "1/2,2/2", "the Pinned group's rows are items 1 and 2 of 2: " + J(pg.pinned));
    ok(pg.left === "2/2", "the last row left behind in Today is item 2 of 2 (was 3 of 3): " + J(pg.left));
    ok((await ev(misnumbered)).length === 0, "every list on the page has its rows' new places");
    const quiet = await ev(async () => {
      const recs = []; const mo = new MutationObserver(m => recs.push(...m)); mo.observe(document.getElementById("viewBody"), { attributes: true, subtree: true, attributeFilter: ["aria-posinset", "aria-setsize"] });
      A11y.relist(); await new Promise(r => setTimeout(r, 0)); mo.disconnect(); return recs.length;
    });
    ok(quiet === 0, "relist again with nothing moved writes no aria-posinset / aria-setsize: " + quiet);
    const bl = await ev(async () => {
      const pr = createProject({ name: "BL" }); const mk = (title, o) => createTask(Object.assign({ title, status: "next", projectId: pr.id }, o)).id;
      const a = mk("Keep 1"), b = mk("Shelve"), c = mk("Keep 2"); updateTask(b, { backlog: true });
      S.ui.blOpen = { [pr.id]: true }; go("project-" + pr.id); await new Promise(r => setTimeout(r, 400));
      const at = id => { const x = document.querySelector(`#viewBody .row[data-id="${id}"]`); return x && [x.getAttribute("aria-posinset"), x.getAttribute("aria-setsize"), !!x.closest(".bl-list")].join("/"); };
      return [at(a), at(b), at(c)];
    });
    ok(bl[1] === "1/1/true" && bl[2] === "2/2/false", "the backlog row is item 1 of 1 in the backlog, the list it left counts 2: " + J(bl));
    ok((await ev(misnumbered)).length === 0, "and every list has the right places");
    const deep = await ev(() => {
      let up = createTask({ title: "L0", status: "next" }).id; const ids = [up];
      for (let i = 1; i <= 8; i++) { const k = createTask({ title: "L" + i, status: "next" }).id; makeSubtask(k, up); ids.push(up = k); }
      const div = document.createElement("div"); div.innerHTML = listHTML(ids.map(id => S.tasks[id]), 0, "Deep");
      const before = [...div.querySelectorAll(".row")].map(x => x.getAttribute("aria-level") + ":" + x.getAttribute("aria-posinset") + "/" + x.getAttribute("aria-setsize"));
      document.getElementById("viewBody").appendChild(div); A11y.relist();
      const after = [...div.querySelectorAll(".row")].map(x => x.getAttribute("aria-level") + ":" + x.getAttribute("aria-posinset") + "/" + x.getAttribute("aria-setsize")); div.remove();
      return { before, after };
    });
    ok(deep.before.join() === deep.after.join() && deep.before.slice(6).every(x => x.startsWith("7:")), "rows nested past level 7 share level 7 in the markup, and relist numbers them the same way: " + J(deep.before));
  });

  await browser.close();
  console.log(`\nlist-markup.smoke.js: ${n} checks${fails.length ? ", " + fails.length + " failed" : " passed"}`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
