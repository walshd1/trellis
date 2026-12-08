/* Taskwarrior round-2 bug 11 (docs/benchmarks/FULL-TASKWARRIOR.md "Round-2 bug 11"): a 5,000-task Taskwarrior export
   imported through the real Import dialog. Before the fix the apply blocked the page for 15–33 s in one task.
   TWBIG-01 5,000 tasks (dependencies, annotations, a UDA, 20 projects): applied slice by slice with a progress bar; the
            longest main-thread block during the apply and the total time stay under generous CI limits; every task and
            dependency is there; the import is one undo-journal action, and undoing it removes all of it.
   TWBIG-02 Cancel half-way: the dialog says it was cancelled and nothing of the import is left (tasks, projects, journal).
   TWBIG-03 re-importing the file updates in slices (no copies); a task trashed in Trellis stays trashed and a task with
            the same uuid in another workspace is left alone (red team R11-03 still holds on the sliced path).
   TWBIG-04 an error half-way through the apply rolls back what was applied and says so.
   Limits (env): BIG_MAX_BLOCK_MS (default 1000; measured about 100) and BIG_MAX_TOTAL_MS (default 20000; measured 2.5–3 s).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/taskwarrior-big.smoke.js   (ONLY=TWBIG-01 runs one). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const N = 5000;
const MAX_BLOCK = +process.env.BIG_MAX_BLOCK_MS || 1000, MAX_TOTAL = +process.env.BIG_MAX_TOTAL_MS || 20000;
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    await p.waitForTimeout(800); // let the start-up work settle (the long tasks measured are the import's)
    const ev = (f, a) => p.evaluate(f, a);
    await fn({ p, ev, ok });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/** The audit's file: 5,000 records, each depending on the one before, an annotation, a UDA (size), 20 projects. */
const bigFile = n => { const u = i => "00000000-0000-4000-8000-" + String(i).padStart(12, "0"); const out = []; for (let i = 0; i < n; i++) out.push({ uuid: u(i), description: "Big " + i, status: i % 10 === 0 ? "completed" : "pending", entry: "20261101T090000Z", project: "Big.P" + (i % 20), tags: ["t" + (i % 7)], depends: i ? [u(i - 1)] : [], annotations: [{ entry: "20261102T090000Z", description: "note " + i }], size: ["s", "m", "l"][i % 3] }); return JSON.stringify(out); };
/** Pick the file with the Taskwarrior button (Settings → Data), then confirm in the preview. Measures from the click on
    Import to the result dialog: total time, the longest long task (PerformanceObserver) and the progress values seen. */
const runImport = async (p, ev, json, o = {}) => {
  await ev(async json => {
    const f = new File([json], "big.json", { type: "application/json" });
    await ACT["io-import-taskwarrior"]({ dataset: {}, files: [f], value: "" });
  }, json);
  await p.waitForSelector('#modalWrap [data-act="io-apply"]');
  const preview = await ev(() => document.querySelector("#modalWrap .modal").textContent);
  await ev(cancelAt => {
    const lt = []; const po = new PerformanceObserver(l => l.getEntries().forEach(e => lt.push(Math.round(e.duration)))); po.observe({ entryTypes: ["longtask"] });
    const prog = []; const mo = new MutationObserver(() => { const b = document.getElementById("io-prog"); if (b) { prog.push(+b.value); if (cancelAt && +b.value >= cancelAt && !window.__cancelled) { window.__cancelled = true; document.querySelector('[data-act="io-cancel"]').click(); } } });
    mo.observe(document.getElementById("modalWrap"), { subtree: true, childList: true, attributes: true, characterData: true });
    window.__big = { lt, prog, po, mo, t0: performance.now() };
  }, o.cancelAt || 0);
  await p.click('#modalWrap [data-act="io-apply"]');
  await ev(async () => { if (IOXUI.lastRun) await IOXUI.lastRun; window.__big.t1 = performance.now(); }); // the import's end (old code: synchronous)
  await p.waitForFunction(() => !IOXUI.abort && !document.getElementById("io-prog"), null, { timeout: 120000 });
  await p.waitForTimeout(300); // long tasks are reported after they end
  return ev(preview => { const b = window.__big; b.po.disconnect(); b.mo.disconnect(); return { ms: Math.round((b.t1 || performance.now()) - b.t0), maxBlock: Math.max(0, ...b.lt), blocks: b.lt.length, prog: b.prog, title: (document.querySelector("#modalWrap h2") || {}).textContent || "", preview }; }, preview);
};
const bigCount = ev => ev(() => Object.values(S.tasks).filter(t => /^Big \d+$/.test(t.title) && !t.deletedAt).length);

(async () => {
  browser = await chromium.launch();
  const json = bigFile(N);

  await T("TWBIG-01", async ({ p, ev, ok }) => {
    const r = await runImport(p, ev, json);
    console.log(`    ${N} tasks: ${r.ms} ms, longest block ${r.maxBlock} ms, ${r.blocks} long tasks, ${r.prog.length} progress updates`);
    ok(/Imported from Taskwarrior/.test(r.title), "the result dialog: " + r.title);
    ok(r.maxBlock < MAX_BLOCK, `longest main-thread block during the apply ${r.maxBlock} ms < ${MAX_BLOCK} ms (was 15–33 s in one task)`);
    ok(r.ms < MAX_TOTAL, `total ${r.ms} ms < ${MAX_TOTAL} ms`);
    ok(r.prog.some(v => v > 0 && v < 1000), "the progress bar moved while the import ran: " + r.prog.slice(0, 5).join(","));
    const s = await ev(() => {
      const big = Object.values(S.tasks).filter(t => /^Big \d+$/.test(t.title) && !t.deletedAt); const by = {}; big.forEach(t => { by[t.title] = t; });
      const linked = big.filter(t => { const i = +t.title.slice(4); return !i || (t.relations || []).some(r => r.kind === "blocked" && r.taskId === (by["Big " + (i - 1)] || {}).id); }).length;
      const sized = big.filter(t => Object.keys(t.cf || {}).length).length;
      const j = TWJ.entries(); const last = j[j.length - 1] || {};
      return { n: big.length, linked, sized, done: big.filter(t => t.status === "done").length, projects: Object.values(S.projects).filter(x => !x.deletedAt && /^P\d+$/.test(x.name)).length, journal: j.length, label: last.label, ops: (last.ops || []).length };
    });
    ok(s.n === N && s.linked === N && s.sized === N && s.done === N / 10 && s.projects === 20, "every task, dependency, UDA value and project is there: " + JSON.stringify(s));
    ok(s.journal === 1 && s.label === `Imported ${N} tasks from Taskwarrior` && s.ops === N + 21, "the import is one undo-journal action: " + JSON.stringify({ journal: s.journal, label: s.label, ops: s.ops }));
    const j = await ev(async () => { await new Promise(r => setTimeout(r, 500)); const raw = localStorage.getItem("trellis-twb-undo-v2:default") || ""; let v = null; try { v = JSON.parse(raw); } catch (e) { v = null; } return { bytes: raw.length, entries: v ? v.entries.length : 0 }; });
    ok(j.entries === 1 && j.bytes < 1500000, "the journal action is small enough to be stored: " + JSON.stringify(j));
    await ev(() => closeModal());
    const u = await ev(async () => {
      const lt = []; const po = new PerformanceObserver(l => l.getEntries().forEach(e => lt.push(Math.round(e.duration)))); po.observe({ entryTypes: ["longtask"] });
      const t0 = performance.now(); TWJ.undo({ quiet: true }); if (IOXUI.undoing) await IOXUI.undoing; const ms = Math.round(performance.now() - t0);
      await new Promise(r => setTimeout(r, 300)); po.disconnect();
      return { ms, maxBlock: Math.max(0, ...lt), left: Object.values(S.tasks).filter(t => /^Big \d+$/.test(t.title) && !t.deletedAt).length, projects: Object.values(S.projects).filter(x => !x.deletedAt && /^(Big|P\d+)$/.test(x.name)).length, journal: TWJ.entries().length, redo: TWJ.redoable().length };
    });
    console.log(`    undo: ${u.ms} ms, longest block ${u.maxBlock} ms`);
    ok(u.left === 0 && u.projects === 0 && u.journal === 0 && u.redo === 0, "Undo (Ctrl+Z) removes the whole import in one step: " + JSON.stringify(u));
    ok(u.maxBlock < MAX_BLOCK && u.ms < MAX_TOTAL, `the undo runs in slices too: longest block ${u.maxBlock} ms, total ${u.ms} ms (was 10 s in one task)`);
  });

  await T("TWBIG-02", async ({ p, ev, ok }) => {
    const before = await ev(() => ({ projects: Object.values(S.projects).filter(x => !x.deletedAt).length, journal: TWJ.entries().length }));
    const r = await runImport(p, ev, json, { cancelAt: 300 });
    ok(r.title === "Import cancelled", "Cancel half-way: " + r.title + " (progress seen " + r.prog.filter(v => v > 0).slice(0, 3).join(",") + ")");
    ok(r.maxBlock < MAX_BLOCK, `no long block while cancelling: ${r.maxBlock} ms`);
    const after = await ev(() => ({ big: Object.values(S.tasks).filter(t => /^Big \d+$/.test(t.title)).length, projects: Object.values(S.projects).filter(x => !x.deletedAt).length, journal: TWJ.entries().length, last: IOXUI.last }));
    ok(after.big === 0 && after.projects === before.projects && after.journal === before.journal && !after.last, "nothing of the cancelled import is left: " + JSON.stringify(Object.assign({ before }, after)));
  });

  await T("TWBIG-03", async ({ p, ev, ok }) => {
    // a task with uuid #42 already imported into another workspace; the first import here; then #7 trashed in Trellis
    await ev(() => { const w = OrgWs.add("Work"); OrgWs.switchTo(w.id); createTask({ title: "Work copy", status: "next", ext: { system: "taskwarrior", id: "00000000-0000-4000-8000-000000000042" } }); OrgWs.switchTo("default"); });
    let r = await runImport(p, ev, json);
    ok(/1\s*in another workspace, skipped/.test(r.preview), "the preview counts the task in the other workspace");
    ok(await bigCount(ev) === N - 1, "imported here except the task in Work");
    await ev(() => { closeModal(); const t = Object.values(S.tasks).find(x => x.title === "Big 7"); trashTask(t.id, { silent: true }); });
    r = await runImport(p, ev, json);
    console.log(`    re-import: ${r.ms} ms, longest block ${r.maxBlock} ms`);
    ok(r.maxBlock < MAX_BLOCK && r.ms < MAX_TOTAL, `re-import in slices: longest block ${r.maxBlock} ms, total ${r.ms} ms`);
    const s = await ev(() => { const all = Store.withView(null, () => Object.values(S.tasks)); const big = all.filter(t => /^Big \d+$/.test(t.title)); return { live: big.filter(t => !t.deletedAt).length, copies: big.length, seven: big.filter(t => t.title === "Big 7").map(t => !!t.deletedAt), work: all.filter(t => t.title === "Work copy" && !t.deletedAt).length, workBig: all.filter(t => t.title === "Big 42").length }; });
    ok(s.live === N - 2 && s.copies === N - 1 && s.seven.join() === "true" && s.work === 1 && s.workBig === 0, "no copies, the trashed task stays trashed, the other workspace's task is untouched: " + JSON.stringify(s));
  });

  await T("TWBIG-04", async ({ p, ev, ok }) => {
    // an error half-way (here: task creation starts failing after 600 tasks) rolls the import back as well
    await ev(() => { const orig = createTask; let n = 0; window.createTask = function () { if (++n > 600) throw new Error("disk on fire"); return orig.apply(this, arguments); }; });
    const r = await runImport(p, ev, bigFile(1500));
    p.errs = p.errs.filter(e => !/disk on fire/.test(e));
    const s = await ev(() => ({ text: document.querySelector("#modalWrap .modal").textContent, big: Object.values(S.tasks).filter(t => /^Big \d+$/.test(t.title)).length, projects: Object.values(S.projects).filter(x => !x.deletedAt).length, journal: TWJ.entries().length }));
    ok(/Can't import from Taskwarrior/.test(r.title) && /disk on fire/.test(s.text) && /Nothing was imported/.test(s.text), "the error is shown: " + s.text.slice(0, 120));
    ok(s.big === 0 && s.projects === 0 && s.journal === 0, "nothing of the failed import is left: " + JSON.stringify(s));
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
