/* Taskwarrior gap wave A in the running app (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes"). Check ids TWS-xx.
   Run: node test/taskwarrior.smoke.js */
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");
const url = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const ok = (c, m) => { if (!c) throw new Error("FAILED: " + m); n++; console.log("  ok -", m); };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") }); // a Monday
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await wait(300);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  const go = async r => { await ev(r => { S.search = ""; go(r); render(); }, r); await wait(); };
  const rowIds = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => r.dataset.id));

  /* TWS-01 (bug 2): quick add "/done" logs a finished task with a completion time */
  await go("inbox");
  const before = await ev(() => Object.keys(S.tasks));
  await ev(() => { S.settings.quickAddMode = "trellis"; saveSettings(); });
  await p.fill("#qa", "Mowed the lawn /done"); await wait(80);
  if (await ev(() => { const s = document.getElementById("qaTokens"); return !!s && !s.hidden; })) await p.press("#qa", "Escape");
  await p.press("#qa", "Enter"); await wait(300);
  const lg = await ev(b => { const t = Object.values(S.tasks).find(x => !b.includes(x.id)); return t ? { title: t.title, status: t.status, completedAt: t.completedAt } : null; }, before);
  ok(lg && lg.title === "Mowed the lawn" && lg.status === "done" && typeof lg.completedAt === "number" && lg.completedAt > 0, "TWS-01: quick add /done sets completedAt");

  /* TWS-02 (bug 1): NOT in the search box works like - */
  const notq = await ev(() => { const r = {}; for (const q of ["NOT #weekend", "-#weekend"]) { S.search = q; go("inbox"); render(); r[q] = document.querySelectorAll("#viewBody .row[data-id]").length; } S.search = ""; render(); return r; });
  ok(notq["NOT #weekend"] > 0 && notq["NOT #weekend"] === notq["-#weekend"], "TWS-02: NOT #tag in the search box finds the same tasks as -#tag " + JSON.stringify(notq));

  ok(errs.length === 0, "no page errors: " + errs.slice(0, 3).join(" | "));
  await b.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
