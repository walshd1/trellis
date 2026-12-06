/* Task-list semantics written into the markup at render time (js/core/ui-base.js liA / nameOf / listOpen / rowsList /
   flatList / listHTML, js/tasks/outline.js nestedRowsHTML, js/core/render-perf.js light rows, js/core/a11y.js relist), in
   Chromium through Playwright with the network blocked:
     LM-01 the list helpers' html: role list named after its heading's text (icons and the count badge dropped, quotes
           escaped), the page title when there is no heading, no role for name false; rows listitems with aria-level and
           their place per level, flat lists numbered too; all of it without js/core/a11y.js;
     LM-02 a windowed list (600 tasks): light placeholder rows and full rows carry role listitem and the right
           posinset / setsize, and rows filled in on scroll keep them;
     LM-03 rows moved after a render (pinned first, js/tasks/row-order.js) are numbered again by js/core/a11y.js's AFTER step.
   Run: NODE_PATH=/path/to/node_modules node app/test/list-markup.smoke.js   (ONLY=LM-02 runs one) */
"use strict";
const { chromium } = require("playwright");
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

  await browser.close();
  console.log(`\nlist-markup.smoke.js: ${n} checks${fails.length ? ", " + fails.length + " failed" : " passed"}`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
