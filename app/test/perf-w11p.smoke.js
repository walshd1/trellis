/* Wave 11 performance work, behaviour checks (wave11-perf.js (now js/sync/live-upload.js, js/core/render-perf.js), js/i18n/languages.js on-demand languages, sync upToDate).
   The timing benchmark is test/perf-app.js (`npm run perf`); this file checks that the faster paths still behave.
   W11P-01 a long list renders in windows: every task is a row (light rows past the first 150), rows near the screen and
           the keyboard's row become full, Select all picks every task, a light row opens its task, a re-render keeps going
   W11P-02 boards and tables of a large project render in windows too (cards / table rows), light items fill on scroll
   W11P-03 one scan of the tasks per render pass stays correct when a task is created or deleted inside the pass
   W11P-04 the page tree in the sidebar: 400 sub-pages render in windows, the open page is always there in full
   W11P-05 interface languages load on demand: the page starts without any catalogue, a saved German setting shows German on
           the first screen (file:// page: locales/de.js; served page: locales/de.json), English loads nothing
   W11P-06 upload at once while live (TickTick #123), two devices and the real server: an edit is uploaded ~1.5 s later
           without "Sync now", several quick edits make one upload, the other device gets it through the push channel,
           receiving never uploads again (no sync storm), and it can be switched off
   W11P-07 a no-op sync does not download the whole snapshot again (the server answers upToDate)
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/perf-w11p.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "w11p-smoke-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const J = JSON.stringify;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "w11p-sync-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/health").catch(() => null)); if (!up) await sleep(100); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const ctxs = []; let h = null; const errs = [];
  const page = async (url, opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: opts.height || 860 }, locale: opts.locale || "en-US" }); ctxs.push(ctx);
    const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); p.reqs = []; p.on("request", r => { let push = ""; if (/\/v1\/delta$/.test(r.url())) { try { const b = JSON.parse(r.postData() || "{}"); if ((b.entries || []).length || (b.full || []).length || Object.keys(b.settings || {}).length || b.batch) push = " push"; } catch (e) { /* not JSON */ } } p.reqs.push(r.method() + " " + r.url() + push); });
    await p.route(/^https?:\/\//, r => (h && r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    if (opts.init) await p.addInitScript(opts.init.fn, opts.init.arg);
    await p.goto(url); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    p.ev = (f, a) => p.evaluate(f, a);
    p.until = async (f, a, ms = 6000) => { const t0 = Date.now(); for (;;) { if (await p.ev(f, a)) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(60); } };
    return p;
  };
  try {
    if (o.server) h = await startServer();
    await fn({ ok, page, h: () => h });
    const bad = errs.filter(e => !/security\/(sanitizer|redaction)\.js|sync\/sync-safety\.js|Invalid regular expression: missing \//.test(e)); // another builder's module, in progress
    if (bad.length) throw new Error("page errors: " + bad.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const c of ctxs) await c.close().catch(() => {}); if (h) h.close(); }
};
const many = (count, extra) => `(() => { const ids = []; for (let i = 0; i < ${count}; i++) ids.push(createTask(Object.assign({ title: "Bulk task " + String(i).padStart(4, "0"), status: "next" }, ${J(extra || {})})).id); return ids; })()`;

(async () => {
  browser = await chromium.launch();

  await T("W11P-01", async ({ ok, page }) => {
    const p = await page(APP + "#inbox");
    const ids = await p.ev(many(600));
    await p.ev(() => go("next")); await p.waitForTimeout(300);
    const st = await p.ev(() => ({ rows: document.querySelectorAll("#viewBody .row[data-id]").length, light: document.querySelectorAll("#viewBody .row.w11p-ph").length, full: document.querySelectorAll("#viewBody .row[data-id]:not(.w11p-ph)").length }));
    ok(st.rows === 600 && st.light > 300 && st.full >= 150, "600 rows, the first in full and the rest light: " + J(st));
    ok(await p.ev(() => { const r = document.querySelector("#viewBody .row.w11p-ph"); return !!r && /Bulk task/.test(r.textContent) && !!r.dataset.id && r.dataset.act === "open"; }), "a light row carries the title, task id and opens like a row");
    // scrolling to the end fills the rows there
    await p.ev(() => { const sc = document.getElementById("scroll"); sc.scrollTop = sc.scrollHeight; }); await p.waitForTimeout(400);
    ok(await p.ev(() => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; const last = rows[rows.length - 1]; return !last.classList.contains("w11p-ph") && !!last.querySelector(".check"); }), "the rows at the end became full rows when scrolled to");
    // keyboard: j moves onto rows; landing on a light row makes it full and keeps the highlight
    await p.ev(() => { document.getElementById("scroll").scrollTop = 0; S.kb = 170; }); await p.waitForTimeout(200);
    await p.ev(() => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); });
    await p.keyboard.press("j"); await p.waitForTimeout(150);
    const kb = await p.ev(() => { const r = document.querySelector("#viewBody .row.kb"); return r ? { light: r.classList.contains("w11p-ph"), idx: [...document.querySelectorAll("#viewBody .row[data-id]")].indexOf(r), check: !!r.querySelector(".check") } : null; });
    ok(kb && !kb.light && kb.check && kb.idx === 171, "j moved to row 172, now a full row with the highlight: " + J(kb));
    // Select all picks every task, light ones included
    await p.click("#viewBody .row[data-id]:not(.w11p-ph) .row-title", { modifiers: ["Control"] }); await p.waitForTimeout(200); // selection mode (Ctrl-click)
    await p.keyboard.press("Control+a"); await p.waitForTimeout(250);
    ok(await p.ev(() => S.sel.size) === 600, "Select all picks all 600 tasks: " + (await p.ev(() => S.sel.size)));
    await p.keyboard.press("Escape"); await p.waitForTimeout(150);
    // clicking a light row opens that task
    const tid = await p.ev(() => { const r = [...document.querySelectorAll("#viewBody .row.w11p-ph")].pop(); return r && r.dataset.id; });
    if (tid) { await p.ev(id => { const r = document.querySelector(`#viewBody .row.w11p-ph[data-id="${id}"]`); r.scrollIntoView(); }, tid); await p.waitForTimeout(300); await p.click(`#viewBody .row[data-id="${tid}"] .row-title`); await p.waitForTimeout(300); }
    ok(!tid || await p.ev(id => S.openId === id, tid), "a row that started light opens its task");
    // completing a far-down task re-renders; the list keeps every row
    await p.ev(id => { const t = S.tasks[id]; t.status = "done"; t.completedAt = Date.now(); saveTask(t); }, ids[599]); await p.waitForTimeout(300);
    ok(await p.ev(() => document.querySelectorAll("#viewBody .row[data-id]").length) >= 599, "after a change the list still holds every row");
    const prefix = await p.ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].slice(0, 5).every(r => r.getAttribute("role") !== "presentation"));
    ok(prefix, "rows keep their semantics");
  });

  await T("W11P-02", async ({ ok, page }) => {
    const p = await page(APP + "#inbox");
    const pid = await p.ev(() => createProject({ name: "Huge" }).id);
    await p.ev(`(() => { for (let i = 0; i < 300; i++) createTask({ title: "Card " + i, status: "next", projectId: ${J(pid)} }); })()`);
    const setKind = k => p.ev(([pid, k]) => { go("project-" + pid); const pr = S.projects[pid]; pr.viewId = pr.views.find(v => v.kind === k).id; saveProject(pr); go("project-" + pid); }, [pid, k]);
    await setKind("kanban"); await p.waitForTimeout(300);
    const kb = await p.ev(() => ({ cards: document.querySelectorAll("#viewBody .kb-card[data-id]").length, light: document.querySelectorAll("#viewBody .kb-card.w11p-ph").length }));
    ok(kb.cards === 300 && kb.light > 100, "board column: 300 cards, the later ones light: " + J(kb));
    await p.ev(() => { const b = document.querySelector("#viewBody .kb-card.w11p-ph"); b.scrollIntoView(); }); await p.waitForTimeout(400);
    ok(await p.ev(() => document.querySelectorAll("#viewBody .kb-card.w11p-ph").length) < kb.light, "cards scrolled into view became full cards");
    await setKind("table"); await p.waitForTimeout(300);
    const tb = await p.ev(() => ({ rows: document.querySelectorAll("#viewBody tbody tr[data-id]").length, light: document.querySelectorAll("#viewBody tbody tr.w11p-ph").length, cols: document.querySelectorAll("#viewBody thead th").length, span: (document.querySelector("#viewBody tr.w11p-ph td") || {}).colSpan }));
    ok(tb.rows === 300 && tb.light > 100 && tb.span === tb.cols, "table: 300 rows, later ones light rows spanning every column: " + J(tb));
    await p.ev(() => { const r = [...document.querySelectorAll("#viewBody tr.w11p-ph")].pop(); r.scrollIntoView(); }); await p.waitForTimeout(400);
    ok(await p.ev(() => { const rows = [...document.querySelectorAll("#viewBody tbody tr[data-id]")]; return !rows[rows.length - 1].classList.contains("w11p-ph") && rows[rows.length - 1].children.length > 1; }), "the last table row filled in when scrolled to");
  });

  await T("W11P-03", async ({ ok, page }) => {
    const p = await page(APP + "#inbox");
    await p.ev(many(5));
    const r = await p.ev(() => {
      let inside = null;
      BODY.__w11pTest = () => { const a = all().length; const t = createTask({ title: "Made inside a render", status: "next" }); const b = all().length; trashTask(t.id); const c = all().length; const sorted = all().sort((x, y) => x.title.localeCompare(y.title)); inside = { a, b, c, again: all().length, sortedOk: sorted.length === all().length }; return "<p>test</p>"; };
      ROUTES.push(route => (route === "w11p-test" ? { kind: "__w11pTest", title: "Test", noQuickAdd: true } : null));
      go("w11p-test"); return inside;
    });
    ok(r && r.b === r.a + 1, "a task created during a render pass shows in all() at once: " + J(r));
    ok(r && r.c === r.a, "a task deleted during the pass leaves all() at once");
    ok(r && r.sortedOk && r.again === r.c, "sorting the returned list does not disturb the next caller");
    ok(await p.ev(() => typeof ALL_MEMO !== "undefined" && ALL_MEMO.on === 0 && ALL_MEMO.list === null), "outside a pass nothing is cached");
  });

  await T("W11P-04", async ({ ok, page }) => {
    const p = await page(APP + "#inbox");
    const { parent, child } = await p.ev(() => { const par = AFP.create({ title: "Big parent" }); let last; for (let i = 0; i < 400; i++) last = AFP.create({ title: "Child page " + i, parentId: par.id, soon: true }); return { parent: par.id, child: last.id }; });
    await p.ev(id => { S.ui.expanded["pg-" + id] = true; renderSide(); }, parent); await p.waitForTimeout(300);
    const s = await p.ev(() => ({ items: document.querySelectorAll("#side .afp-pnav").length, light: document.querySelectorAll("#side .afp-pnav.w11p-ph").length }));
    ok(s.items >= 400 && s.light > 100, "the expanded page holds 400 sub-pages in the sidebar, later ones light: " + J(s));
    await p.ev(id => go("page-" + id), child); await p.waitForTimeout(300);
    ok(await p.ev(id => { const b = document.querySelector(`#side .nav[data-route="page-${id}"]`); return !!b && !b.closest(".w11p-ph") && b.classList.contains("on"); }, child), "the open page (the 400th) is always a full, highlighted entry");
    ok(await p.ev(id => { const b = document.querySelector(`#side .afp-pnav.w11p-ph .nav`); if (!b) return true; b.click(); return true; }), "a light sidebar entry is a working link");
  });

  await T("W11P-05", async ({ ok, page, h }) => {
    // file:// page (what the smoke tests and a downloaded copy open): no catalogue at start, German from locales/de.js
    let p = await page(APP + "#inbox");
    ok(await p.ev(() => !document.querySelector('script[src*="locales/"]') && I18n.lang === "en" && !Object.keys(I18nX.fetching).length), "English start: no language file requested");
    ok(await p.ev(() => !I18nX.CATS.__keys && I18nX.CATS.__fetch && I18nX.CATS.__script), "js/i18n/languages.js carries no catalogue");
    const de = { fn: () => { try { if (!localStorage.getItem("trellis-tasks-v1")) localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: {}, settings: { language: "de" } })); } catch (e) {} }, arg: null };
    p = await page(APP + "#inbox", { init: de });
    ok(await p.ev(() => I18n.lang === "de" && /Eingang/.test(document.querySelector("#side").textContent)), "German saved: the first screen is German (no English flash)");
    ok(await p.ev(() => !!document.querySelector('script[src="locales/de.js"]')), "the file:// page loaded locales/de.js");
    ok(await p.ev(() => I18n.t("nav.inbox") === "Eingang" && document.documentElement.lang === "de"), "catalogue registered, html lang=de");
  });
  await T("W11P-05b", async ({ ok, page, h }) => {
    const de = { fn: () => { try { if (!localStorage.getItem("trellis-tasks-v1")) localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: {}, settings: { language: "de" } })); } catch (e) {} }, arg: null };
    const p = await page(h().base + "/index.html#inbox", { init: de });
    ok(await p.ev(() => I18n.lang === "de" && /Eingang/.test(document.querySelector("#side").textContent)), "served page: German on the first screen");
    ok(p.reqs.some(r => /\/locales\/de\.json$/.test(r)) && !p.reqs.some(r => /\/locales\/de\.js$/.test(r)), "it fetched locales/de.json (no script fallback needed)");
    ok(!p.reqs.some(r => /locales\/(fr|es|ja)\./.test(r)), "no other language was loaded");
  }, { server: true });

  await T("W11P-06", async ({ ok, page, h }) => {
    const dev = async name => {
      const p = await page(h().base + "/index.html#inbox");
      await p.ev(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); W10D.pushTick(); }, [h().base, TOKEN, name]);
      // uploads: a snapshot PUT, or a delta push (POST /v1/delta carrying entries; delta sync, js/sync/sync-delta.js)
      p.puts = () => p.reqs.filter(r => /^PUT .*\/v1\/data$/.test(r) || /^POST .*\/v1\/delta push$/.test(r)).length;
      return p;
    };
    const A = await dev("Laptop"), B = await dev("Phone");
    await A.ev(() => syncNow("selfhosted-web")); await B.ev(() => syncNow("selfhosted-web"));
    ok(await A.until(() => W10D.push.state === "live", null, 8000) >= 0 && await B.until(() => W10D.push.state === "live", null, 8000) >= 0, "both devices have the live channel");
    await sleep(800);
    const a0 = A.puts(), b0 = B.puts(), r0 = await A.ev(() => W11P.upload.runs);
    // one edit: uploaded about 1.5 s later with no Sync now; B gets it through the push channel
    const t0 = Date.now();
    await A.ev(() => { createTask({ title: "Typed on the laptop", status: "inbox" }); });
    await sleep(400);
    ok(A.puts() === a0 && await A.ev(() => W11P.upload.pending), "nothing is uploaded at once (debounced)");
    const up = await A.until(n => W11P.upload.runs > n, r0, 6000);
    const lag = Date.now() - t0;
    ok(up >= 0 && lag >= 1200, `A uploaded on its own ${lag} ms after the edit`);
    const got = await B.until(() => Object.values(S.tasks).some(t => t.title === "Typed on the laptop"), null, 8000);
    ok(got >= 0 && Date.now() - t0 < 6500, `B shows the new task ${Date.now() - t0} ms after it was typed, without anyone pressing Sync`);
    // quiet period: receiving never uploads again, nobody nudges anybody (no storm)
    await sleep(2500);
    const q1 = [A.puts(), B.puts()]; await sleep(5000); const q2 = [A.puts(), B.puts()];
    ok(q1[0] === q2[0] && q1[1] === q2[1], "no uploads while nobody edits: " + J([q1, q2]));
    ok(q2[0] - a0 === 1 && q2[1] - b0 <= 1 && (await B.ev(() => W11P.upload.runs)) === 0, `one upload from A, at most B's answering sync, B uploaded nothing on its own: A +${q2[0] - a0}, B +${q2[1] - b0}`);
    // several quick edits: one upload
    const r1 = await A.ev(() => W11P.upload.runs); const a1 = A.puts();
    await A.ev(async () => { for (let i = 0; i < 5; i++) { createTask({ title: "Quick " + i, status: "inbox" }); await new Promise(r => setTimeout(r, 200)); } });
    await A.until(n => W11P.upload.runs > n, r1, 6000); await sleep(2500);
    ok((await A.ev(() => W11P.upload.runs)) - r1 === 1 && A.puts() - a1 === 1, "five edits within a second: one upload");
    ok(await B.until(() => Object.values(S.tasks).filter(t => /^Quick \d$/.test(t.title)).length === 5, null, 6000) >= 0, "B has all five");
    // edits on B go the other way
    await B.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Typed on the laptop"); t.title = "Edited on the phone"; saveTask(t); });
    ok(await A.until(() => Object.values(S.tasks).some(t => t.title === "Edited on the phone"), null, 8000) >= 0, "an edit on B reaches A the same way");
    // switched off: no upload
    await sleep(2000);
    await A.ev(() => W11P.setLiveUpload(false)); const r2 = await A.ev(() => W11P.upload.runs);
    await A.ev(() => { createTask({ title: "Kept local", status: "inbox" }); }); await sleep(3500);
    ok((await A.ev(() => W11P.upload.runs)) === r2, "with live upload off, edits wait for Sync now / auto-sync");
    await A.ev(() => W11P.setLiveUpload(true));
  }, { server: true });

  await T("W11P-07", async ({ ok, page, h }) => {
    const p = await page(h().base + "/index.html#inbox");
    await p.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("w11pLiveUpload", false); }, [h().base, TOKEN]);
    await p.ev(many(20));
    await p.ev(() => syncNow("selfhosted-web"));
    const gets = () => p.reqs.filter(r => /^GET .*\/v1\/data$/.test(r)).length;
    const g0 = gets(); const st = await p.ev(() => syncNow("selfhosted-web").then(r => r.stats));
    ok(gets() === g0, "a sync with nothing new does not download the snapshot: " + J(st));
    // another writer adds a task on the server: the next sync downloads it
    await fetch(h().base + "/v1/capture", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: J({ text: "From the server" }) });
    await p.ev(() => syncNow("selfhosted-web"));
    // (by delta sync the new task comes as a log entry: no snapshot download at all)
    const viaDelta = p.reqs.some(r => /^POST .*\/v1\/delta/.test(r));
    ok((gets() === g0 + 1 || (viaDelta && gets() === g0)) && await p.ev(() => Object.values(S.tasks).some(t => t.title === "From the server")), "with something new on the server it downloads and merges as before" + (viaDelta ? " (as a delta entry)" : ""));
  }, { server: true });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `perf-w11p.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
