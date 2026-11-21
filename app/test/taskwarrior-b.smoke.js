/* Taskwarrior gap wave B: urgency, global properties, multi-level undo, synchronous hooks, contexts, history and burndown,
   custom report options, colour rules. Ids TWB-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/taskwarrior-b.smoke.js   (ONLY=TWB-01 runs one). */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const rowIds = ev => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => r.dataset.id));

(async () => {
  browser = await chromium.launch();

  /* ---------------- item 3: urgency ---------------- */
  await T("TWB-01", async ({ p, ev, wait, ok, go }) => { // score, Urgent view, sort menu, filter
    const ids = await ev(() => ({
      plain: createTask({ title: "Plain", status: "next" }).id,
      due: createTask({ title: "Due now", status: "next", due: "2026-11-16T10:00" }).id,
      hot: createTask({ title: "Urgent and due", status: "next", due: "2026-11-10", priority: 4, tags: ["next"] }).id,
    }));
    const s = await ev(ids => ({ plain: TWU.of(S.tasks[ids.plain]), due: TWU.of(S.tasks[ids.due]), hot: TWU.of(S.tasks[ids.hot]) }), ids);
    ok(Math.abs(s.due - 8.8) < 0.05 && s.hot > s.due && s.due > s.plain, "scores follow the documented formula: " + JSON.stringify(s));
    await go("urgent");
    const order = await rowIds(ev);
    ok(order[0] === ids.hot && order.indexOf(ids.due) < order.indexOf(ids.plain), "the Urgent view lists the most urgent first");
    ok(await ev(() => !!document.querySelector("#viewBody .row .twu-b")), "rows in the Urgent view show the score");
    await go("next");
    await p.selectOption('#viewHead [data-act-change="ltb-sort"]', "urgency"); await wait(300);
    const nx = await rowIds(ev);
    ok(nx.indexOf(ids.hot) < nx.indexOf(ids.due) && nx.indexOf(ids.due) < nx.indexOf(ids.plain), "the list toolbar's Sort menu offers Urgency and sorts by it");
    const f = await ev(ids => { const q = compileSearchQuery("urgency > 8"); const q2 = compileSearchQuery("urgency < 1 && done = false"); return { hi: Object.keys(ids).filter(k => q.test(S.tasks[ids[k]])), lo: Object.keys(ids).filter(k => q2.test(S.tasks[ids[k]])), err: (q.errors || []).concat(q2.errors || []) }; }, ids);
    ok(JSON.stringify(f.hi) === '["due","hot"]' && JSON.stringify(f.lo) === '["plain"]' && !f.err.length, "filters urgency > N and urgency < N work: " + JSON.stringify(f));
  });
  await T("TWB-02", async ({ p, ev, wait, ok, go }) => { // coefficients in Settings, user weights, inheritance, table column
    const id = await ev(() => createTask({ title: "Weighted", status: "next", tags: ["home"] }).id);
    await go("settings/general"); await wait(200);
    const inp = p.locator('input[data-act-change="twu-coef"][data-k="tags"]');
    ok(await inp.inputValue() === "1", "the tags coefficient shows Taskwarrior's default");
    await inp.fill("3"); await inp.press("Tab"); await wait(200);
    ok(await ev(id => Math.abs(TWU.of(S.tasks[id]) - 2.4) < 0.01, id), "editing a coefficient changes the score (one tag: 3 × 0.8)");
    await p.selectOption('form[data-form="twu-uadd"] select[name="kind"]', "tag");
    await p.fill('form[data-form="twu-uadd"] input[name="name"]', "home"); await p.fill('form[data-form="twu-uadd"] input[name="coef"]', "5");
    await p.click('form[data-form="twu-uadd"] button'); await wait(250);
    ok(await ev(id => Math.abs(TWU.of(S.tasks[id]) - 7.4) < 0.01, id), "a per-tag weight adds to the score");
    await p.check('input[data-act-change="twu-flag"][data-k="inherit"]'); await wait(150);
    const inh = await ev(() => { const a = createTask({ title: "Blocker", status: "next" }); const b = createTask({ title: "Blocked hot", status: "next", priority: 5, due: "2026-11-01" }); const [x, y] = Engine.relate(S.tasks[a.id], S.tasks[b.id], "blocking"); Object.assign(S.tasks[a.id], x); saveTask(S.tasks[a.id]); Object.assign(S.tasks[b.id], y); saveTask(S.tasks[b.id]); return { a: TWU.of(S.tasks[a.id]), b: TWU.of(S.tasks[b.id]) }; });
    ok(inh.a >= inh.b && inh.b > 8, "with inheritance on, the blocking task takes the urgency of what it blocks: " + JSON.stringify(inh));
    ok(await ev(() => !!ProjectUI.TCOLS["tw:urgency"] && AFDB.EXTRA_COLS.includes("tw:urgency") && PLV.ORDER_BY.some(o => o[0] === "urgency")), "table views get an Urgency column and the Display menu's Order by offers Urgency");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} test(s) failed:\n  ${fails.join("\n  ")}` : `\n# ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
