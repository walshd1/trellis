/* Wave G (round-11 audit fixes, package g-tasks) in the browser. Ids GTS-xx.
   GTS-01 Taskwarrior bug 6: the details drawer opens a task whose repeat rule has no `ends` ("Never ends").
   GTS-02 Taskwarrior bug 1: search status:deleted / +DELETED lists the Trash; ordinary searches still leave it out.
   GTS-03 Taskwarrior bugs 3–5: date property .before: / .after:, urgency.over: / .below:, project:Home.Garden, project.isnt:.
   GTS-04 Todoist bug 3: "+Ann" in a shared space assigns the member Ann Lee; "+Zed" (no member) stays in the title.
   GTS-05 Vikunja bugs 2–3: CSV "Skip rows" re-detects the delimiter after a preamble line; the Vikunja preset shows the
          priority badge from High up.
   GTS-06 Taskwarrior row 200: a time interval corrected and added by clock time in the drawer (past midnight too), deleted;
          the tracked time per day follows; the Time dialog offers the same.
   GTS-07 Taskwarrior row 192: Settings → Task editor layout → "Side panel beside the list" docks the details beside the list
          in the Trellis look (the list shrinks, no scrim, rows stay clickable); off again restores the overlay.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/g-tasks.smoke.js   (ONLY=GTS-01 runs one). */
"use strict";
const { browserType: chromium, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 }).then(() => p.evaluate(() => Lazy.load("plugins")));
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = [];
    p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/** Titles of the rows the search page lists for q. */
const searchTitles = (ev, q) => ev(q => { go("search"); S.search = q; render(); return new Promise(r => setTimeout(() => r([...document.querySelectorAll("#viewBody .row[data-id]")].map(x => (S.tasks[x.dataset.id] || {}).title)), 300)); }, q);

(async () => {
  browser = await chromium.launch();

  await T("GTS-01", async ({ p, ev, ok }) => {
    const id = await ev(() => { const t = createTask({ title: "Weekly report", status: "next", due: "2026-11-20", recurrence: { freq: "week", interval: 1 } }); openDrawer(t.id); return t.id; });
    await p.waitForSelector('#drawer [data-f="rec-ends"]', { timeout: 5000 });
    ok(await ev(() => document.querySelector('#drawer [data-f="rec-ends"]').value === "never"), "the drawer opens and says Never ends");
    await p.selectOption('#drawer [data-f="rec-ends"]', "after");
    ok(await ev(id => S.tasks[id].recurrence.ends.type === "after", id), "choosing an end still writes the rule");
  });

  await T("GTS-02", async ({ ev, ok }) => {
    await ev(() => { createTask({ title: "Keep me", status: "next" }); const t = createTask({ title: "Trashed idea", status: "next" }); trashTask(t.id); });
    const d = await searchTitles(ev, "status:deleted");
    ok(d.join() === "Trashed idea", "status:deleted lists the trashed task: " + JSON.stringify(d) + " " + await ev(() => document.querySelector("#viewBody").textContent.slice(0, 300)));
    ok((await searchTitles(ev, "+DELETED")).join() === "Trashed idea", "+DELETED too");
    ok(!(await searchTitles(ev, "idea")).length, "a plain search still leaves the Trash out");
    ok(!(await ev(() => document.querySelector("#viewBody").textContent.includes("Unknown status"))), "no error");
  });

  await T("GTS-03", async ({ ev, ok }) => {
    const r = await ev(async () => {
      await Lazy.load("taskwarrior").catch(() => null);
      const f = TWP.define({ name: "deadline", type: "date" });
      const home = createProject({ name: "Home" }), garden = createProject({ name: "Garden", parentId: home.id }), other = createProject({ name: "Garden" });
      createTask({ title: "Early", status: "next", projectId: home.id, cf: { [f.id]: "2026-11-20" } });
      createTask({ title: "Late", status: "next", projectId: garden.id, cf: { [f.id]: "2026-12-10" }, due: "2026-11-15", priority: 4 });
      createTask({ title: "Elsewhere", status: "next", projectId: other.id });
      const q = s => { const c = compileSearchQuery(s); return { e: c.errors || [], t: all().filter(c.test).map(t => t.title).sort().join() }; };
      return { before: q("deadline.before:2026-12-01"), after: q("deadline.after:2026-12-01"), lt: q("deadline < 2026-12-01"), over: q("urgency.over:6"), gt: q("urgency > 6"), below: q("urgency.below:6"),
        path: q("project:Home.Garden"), isnt: q("project.isnt:Home"), is: q("project.is:Home") };
    });
    ok(r.before.t === "Early" && !r.before.e.length, "deadline.before: " + JSON.stringify(r.before));
    ok(r.after.t === "Late" && r.before.t === r.lt.t, "deadline.after: and the same as deadline <: " + JSON.stringify([r.after, r.lt]));
    ok(!r.over.e.length && r.over.t === r.gt.t && r.over.t.includes("Late") && !r.below.t.includes("Late"), "urgency.over:6 reads like urgency > 6: " + JSON.stringify([r.over, r.gt, r.below]));
    ok(r.path.t === "Late" && !r.path.e.length, "project:Home.Garden is the sub-project only: " + JSON.stringify(r.path));
    ok(r.is.t === "Early" && r.isnt.t === "Elsewhere,Late", "project.isnt:Home keeps the sub-project: " + JSON.stringify([r.is, r.isnt]));
  });

  await T("GTS-04", async ({ ev, ok }) => {
    const r = await ev(async () => {
      const X = TrellisSpaces, ws = "wsGT", meId = "m0000000000000001";
      const sp = { status: "active", role: "editor", memberId: meId, members: [{ id: meId, name: "Bob Baker", role: "editor" }, { id: "m0000000000000002", name: "Ann Lee", role: "editor" }, { id: "m0000000000000003", name: "Annika Berg", role: "editor" }] };
      const g = X.get.bind(X), isW = X.isSpaceWs.bind(X), list = X.list.bind(X);
      X.get = w => (w === ws ? sp : g(w)); X.isSpaceWs = w => w === ws || isW(w); X.openWs = () => ws; X.list = () => list().concat([Object.assign({ id: ws }, sp)]);
      await lzJS("spaces/collab");
      S.settings.quickAddMode = "todoist";
      const P = s => { const x = parseQuick(s); return { title: x.title, a: x.assignee || null }; };
      return { ann: P("Order badges +Ann"), lower: P("Order badges +ann friday"), annika: P("Book hall +Annik"), zed: P("Ask +Zed about it"), full: P("Call +Ann Lee") };
    });
    ok(r.ann.a === "Ann Lee" && r.ann.title === "Order badges", "+Ann assigns the member Ann Lee: " + JSON.stringify(r.ann));
    ok(r.lower.a === "Ann Lee" && !/ann/i.test(r.lower.title), "case-insensitive: " + JSON.stringify(r.lower));
    ok(r.annika.a === "Annika Berg", "a unique start of a name: " + JSON.stringify(r.annika));
    ok(!r.zed.a && r.zed.title === "Ask +Zed about it", "no member: the text stays in the title: " + JSON.stringify(r.zed));
    ok(r.full.a === "Ann Lee" && r.full.title === "Call", "+Full Name still works");
  });

  await T("GTS-05", async ({ p, ev, ok, go }) => {
    await go("settings/data");
    await ev(() => Lazy.load("importers"));
    const csv = "Exported from MyTool on 16.11.2026\nTitle;Due;Labels\nWater plants;17.11.2026;home\nCall bank;25.11.2026;money\n";
    const r = await ev(csv => {
      const det0 = Importers.csvDetect(csv), det1 = Importers.csvDetect(csv, { skipRows: 1 });
      return { cols0: det0.headers.length, cols1: det1.headers, delim: det1.delimiter, fmt: det1.dateFormat };
    }, csv);
    ok(r.cols0 === 1, "without skipping, the title line makes one column");
    ok(r.cols1.join("|") === "Title|Due|Labels" && r.delim === ";" && r.fmt === "DMY", "Skip rows 1: delimiter, columns and date order detected again: " + JSON.stringify(r));
    // the wizard itself: change Skip rows and see the columns
    await p.setInputFiles('input[type=file][data-do="imp-generic"]', { name: "export.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await p.waitForSelector('[data-do="csv-skip"]', { timeout: 5000 });
    await ev(() => { const el = document.querySelector('[data-do="csv-skip"]'); el.value = "1"; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(300);
    const cols = await ev(() => [...document.querySelectorAll(".fl-table")[0].querySelectorAll("tbody tr td:first-child")].map(x => x.textContent));
    ok(cols.join("|") === "Title|Due|Labels", "the wizard shows the columns after Skip rows: " + cols.join("|"));
    const prev = await ev(() => [...document.querySelectorAll(".fl-table")[1].querySelectorAll("tbody tr td:first-child")].map(x => x.textContent));
    ok(prev.join("|") === "Water plants|Call bank", "the preview reads the rows under the header: " + prev.join("|"));
    await ev(() => closeModal());
    const badge = await ev(() => { Presets.apply("vikunja"); const t = createTask({ title: "Medium one", status: "next", priority: 2 }); const u = createTask({ title: "High one", status: "next", priority: 3 }); return { min: S.settings.minPriorityBadge, med: rowMeta(t).some(x => /class="prio/.test(x)), high: rowMeta(u).some(x => /class="prio/.test(x)) }; });
    ok(badge.min === 3 && !badge.med && badge.high, "Vikunja preset: the priority badge from High up: " + JSON.stringify(badge));
  });

  await T("GTS-06", async ({ p, ev, ok, wait }) => {
    const at = (h, m, d = 16) => new Date(2026, 10, d, h, m).getTime();
    const id = await ev(([s, e]) => { const t = createTask({ title: "Write report", status: "next" }); t.intervals = [{ s, e }]; spAddSec(t, "2026-11-16", 1800); saveTask(t); openDrawer(t.id); return t.id; }, [at(10, 0), at(10, 30)]);
    await p.waitForSelector('#drawer [data-act="tw2-iv"][data-v]', { timeout: 5000 }); await settle(p); // the drawer's own redraw first (CI WebKit: the click hit the button it replaced)
    await p.click('#drawer [data-act="tw2-iv"][data-v]');
    await p.waitForSelector('form[data-form="tw2-iv"]', { timeout: 15000 }); // the dialog's code loads on first use
    ok(await ev(() => { const f = document.querySelector('form[data-form="tw2-iv"]'); return f.day.value === "2026-11-16" && f.from.value === "10:00" && f.to.value === "10:30"; }), "the dialog shows the interval's day and clock times");
    await p.fill('form[data-form="tw2-iv"] input[name="from"]', "09:00"); await p.fill('form[data-form="tw2-iv"] input[name="to"]', "10:15");
    await p.click('form[data-form="tw2-iv"] button.primary'); await wait(300);
    const a = await ev(id => { const t = S.tasks[id]; return { iv: t.intervals, tsd: t.tsd, spent: t.timeSpent }; }, id);
    ok(a.iv.length === 1 && a.iv[0].s === at(9, 0) && a.iv[0].e === at(10, 15) && a.tsd["2026-11-16"] === 4500 && a.spent === 75, "corrected to 09:00–10:15; tracked time follows: " + JSON.stringify(a));
    await p.click('#drawer .tw2-iv > button[data-act="tw2-iv"]:not([data-v])');
    await p.waitForSelector('form[data-form="tw2-iv"]', { timeout: 5000 });
    await p.fill('form[data-form="tw2-iv"] input[name="day"]', "2026-11-15"); await p.fill('form[data-form="tw2-iv"] input[name="from"]', "23:30"); await p.fill('form[data-form="tw2-iv"] input[name="to"]', "00:30");
    await p.click('form[data-form="tw2-iv"] button.primary'); await wait(300);
    const b = await ev(id => { const t = S.tasks[id]; return { n: t.intervals.length, tsd: t.tsd, list: document.querySelectorAll("#drawer .tw2-ivl li").length }; }, id);
    ok(b.n === 2 && b.tsd["2026-11-15"] === 1800 && b.tsd["2026-11-16"] === 6300 && b.list === 2, "an interval past midnight added by clock time, split over both days: " + JSON.stringify(b));
    await p.click(`#drawer [data-act="tw2-iv"][data-v="${at(9, 0)}-${at(10, 15)}"]`);
    await p.waitForSelector('[data-act="tw2-ivdel"]', { timeout: 5000 }); await p.click('[data-act="tw2-ivdel"]'); await wait(300);
    const c = await ev(id => { const t = S.tasks[id]; return { n: t.intervals.length, tsd: t.tsd }; }, id);
    ok(c.n === 1 && c.tsd["2026-11-16"] === 1800 && c.tsd["2026-11-15"] === 1800, "deleting an interval takes its time off: " + JSON.stringify(c));
    await ev(id => { closeDrawer(); spDurDialog(id); }, id);
    ok(await ev(() => !!document.querySelector('#modalWrap [data-act="tw2-iv"]')), "the Time dialog offers Add an interval by clock time");
  });

  await T("GTS-07", async ({ p, ev, ok, go, wait }) => {
    await go("settings/focus");
    await p.waitForSelector('[data-act-change="ux-el-dock"]', { state: "attached", timeout: 5000 });
    await ev(() => { const c = document.querySelector('[data-act-change="ux-el-dock"]'); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(200);
    ok(await ev(() => S.settings.editorLayout.dock === true && document.body.classList.contains("lf-dock") && document.body.dataset.uxEditor === "panel"), "the switch is saved and docks the panel (Trellis look)");
    await go("inbox");
    const ids = await ev(() => [createTask({ title: "First" }).id, createTask({ title: "Second" }).id]);
    await ev(id => { render(); openDrawer(id); }, ids[0]); await wait(300);
    const m = await ev(() => { const app = document.querySelector(".app"), sc = document.querySelector("#scrim"), dr = document.querySelector("#drawer"); return { mr: parseFloat(getComputedStyle(app).marginInlineEnd), scrim: !sc || getComputedStyle(sc).display === "none", appR: app.getBoundingClientRect().right, drL: dr.getBoundingClientRect().left }; });
    ok(m.mr > 200 && m.scrim && m.appR <= m.drL + 1, "the list shrinks beside the open details, without a scrim: " + JSON.stringify(m));
    await p.click(`#viewBody .row[data-id="${ids[1]}"]`, { position: { x: 120, y: 12 } });
    await wait(300);
    ok(await ev(id => S.openId === id, ids[1]), "another row stays clickable and opens in the panel");
    await go("settings/focus");
    await ev(() => { const c = document.querySelector('[data-act-change="ux-el-dock"]'); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(200);
    ok(await ev(() => !S.settings.editorLayout.dock && !document.body.classList.contains("lf-dock")), "off again: the details overlay the list as before");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\n# ${n} g-tasks checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
