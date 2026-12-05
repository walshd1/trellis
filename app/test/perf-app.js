/* Performance benchmark at scale (js/core/render-perf.js, prefix w11p). Not part of the default suite (scripts/run-tests.js only runs
 * *.test.js and *.smoke.js): run it with `npm run perf` (scripts/perf.js) or `node test/perf-app.js [--json out.json]`.
 *
 * Measures in Chromium (Playwright), with the real Trellis Sync server (server/src/server.js) serving app/ over HTTP:
 *   startup   cold start to interactive of the plain page with no data (English, and German = the catalogue load), and the
 *             JavaScript the page downloads before it starts (startup weight);
 *   data      test/perf-data.js: 10,000 tasks / 50 projects (one with 2,000 tasks), tags, repeats, checklists, notes, a year
 *             of tracked time, 5,000 slip-box notes with ~15,000 links, 500 pages. Stored in IndexedDB as in the apps / PWA
 *             (window.TRELLIS_PLATFORM = "pwa" before the page loads: localStorage cannot hold 14 MB);
 *   cold start with that data; switching views (Inbox, Next, the 2,000-task project as list / board / table, calendar month,
 *   the slip-box graph, backlinks of a note); keystroke latency in quick add, the page editor and the search box (keydown to
 *   the frame after the app reacted); search results; a full sync round trip against the server (first upload, no-op,
 *   one edit); the sync snapshot size; JS heap after a soak of PERF_SOAK_MS (default 5 minutes) of light use.
 *
 * Budgets: test/perf-budget.json. A metric fails when it exceeds its budget by more than 20% (PERF_TOLERANCE, default 0.2).
 * PERF_QUICK=1 shrinks the soak to 20 s (for development). Exit code 1 when a budget is exceeded. */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");

const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "perf-bench-token-0123456789abcdef0123";
const QUICK = !!process.env.PERF_QUICK;
const SOAK_MS = +(process.env.PERF_SOAK_MS || (QUICK ? 20000 : 300000));
const TOL = process.env.PERF_TOLERANCE !== undefined ? +process.env.PERF_TOLERANCE : 0.2;
const ONLY = process.env.PERF_ONLY ? process.env.PERF_ONLY.split(",") : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const results = {}; const notes = {};
const rec = (k, v, note) => { results[k] = Math.round(v * 10) / 10; if (note) notes[k] = note; console.log(`  ${k.padEnd(28)} ${String(results[k]).padStart(9)}${note ? "  " + note : ""}`); };
const want = group => !ONLY || ONLY.includes(group);

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "perf-sync-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_MAX_BODY: String(200 * 1024 * 1024) });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/health").catch(() => null)); if (!up) await sleep(100); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/* The page's own instrument: keydown → the frame after the app handled the key (rAF registered after the app's own handlers,
   then a message posted from that frame, which runs once the frame is done). */
const KEY_PROBE = `(() => { if (window.__kp) return; const kp = window.__kp = { lat: [], pend: null };
  document.addEventListener("keydown", e => { kp.pend = e.timeStamp; }, true);
  const done = () => { const t0 = kp.pend; if (t0 == null) return; kp.pend = null; requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => kp.lat.push(performance.now() - t0); ch.port2.postMessage(0); }); };
  window.addEventListener("input", done); window.addEventListener("keyup", () => { if (kp.pend != null) done(); }); })()`;
/** After an action: wait for the frame that shows it, then for that frame to finish. */
const FRAME = "new Promise(r => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }))";

async function readyPage(p) { await p.waitForFunction(() => typeof S !== "undefined" && S.ready && document.querySelector("#viewBody") && document.querySelector("#side .nav"), null, { timeout: 120000 }); }
/** navigation start → S.ready with the first view and sidebar painted (the frame after). */
async function coldStart(p, url) {
  await p.goto("about:blank"); // a fresh document every time (a hash-only change would not reload)
  await p.goto(url, { waitUntil: "commit", timeout: 120000 });
  await readyPage(p);
  return p.evaluate(`${FRAME}.then(() => performance.now())`);
}

/** Start-up code weight: index.html + every start-up js/ and lib/ script without comments (scripts/startup-metrics.js, the
    measure app/test/startup.test.js ratchets). A missing script throws. */
function startupWeight() { return require("../../scripts/startup-metrics.js").weight(); }

(async () => {
  const h = await startServer();
  const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
  const errors = [];
  const watch = (p, tag) => { p.on("pageerror", e => errors.push(tag + ": " + e.message)); };
  const block = p => p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  try {
    /* ---------- 1. startup without data ---------- */
    if (want("startup")) {
      console.log("startup (no data)");
      const sw = startupWeight();
      rec("startup.weightKB", sw.code / 1024, `index.html + start-up js/ and lib/ scripts without comments (${Math.round(sw.raw / 1024)} KB with comments)`);
      for (const [key, lang] of [["startup.coldEnMs", null], ["startup.coldDeMs", "de"]]) {
        const runs = [];
        for (let i = 0; i < 3; i++) {
          const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" }); const p = await ctx.newPage(); watch(p, key); await block(p);
          if (lang) await p.addInitScript(l => { try { if (!localStorage.getItem("trellis-tasks-v1")) localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: {}, settings: { language: l } })); } catch (e) {} }, lang);
          runs.push(await coldStart(p, h.base + "/index.html#inbox"));
          if (lang && !(await p.evaluate(() => /Eingang/.test(document.querySelector("#side").textContent)))) errors.push(key + ": German sidebar missing after start " + await p.evaluate(() => JSON.stringify({ lang: I18n.lang, set: S.settings.language, side: document.querySelector("#side").textContent.slice(0, 60) })));
          await ctx.close();
        }
        rec(key, median(runs), "median of 3: " + runs.map(Math.round).join(", "));
      }
      // the file:// page (the artifact-like plain page the smoke tests open)
      const runs = [];
      for (let i = 0; i < 3; i++) { const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }); const p = await ctx.newPage(); watch(p, "file"); await p.route(/^https?:\/\//, r => r.abort()); runs.push(await coldStart(p, "file://" + path.join(APP_DIR, "index.html") + "#inbox")); await ctx.close(); }
      rec("startup.coldFileMs", median(runs), "file:// page, median of 3");
    }

    /* ---------- 2. large dataset ---------- */
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "en-US" });
    await ctx.addInitScript(() => { window.TRELLIS_PLATFORM = "pwa"; window.TRELLIS_PLATFORM_AUTOSYNC = false; });
    const p = await ctx.newPage(); watch(p, "data"); await block(p);
    await p.goto(h.base + "/index.html#trash"); await readyPage(p);
    await p.addScriptTag({ url: h.base + "/test/perf-data.js" }); // served from app/ (the page CSP allows same-origin scripts only)
    const t0 = Date.now();
    const stats = await p.evaluate(async () => {
      const d = PerfData.generate({ now: new Date() }); const st = TrellisStorage.current;
      Object.values(d.projects).forEach(x => st.putProject(x)); Object.values(d.tasks).forEach(x => st.putTask(x)); Object.values(d.pages).forEach(x => st.putPage(x));
      st.putSettings(Object.assign({}, S.settings, d.settings)); await st.flush(); await st.flush();
      return d.stats;
    });
    console.log(`data: ${JSON.stringify(stats)} (stored in ${Date.now() - t0} ms)`);
    const big = stats.bigProject;
    const ev = (f, a) => p.evaluate(f, a);
    const coldRuns = [];
    for (let i = 0; i < 3; i++) coldRuns.push(await coldStart(p, h.base + "/index.html#inbox"));
    if (want("data")) { console.log("large dataset"); rec("data.coldStartMs", median(coldRuns), "median of 3: " + coldRuns.map(Math.round).join(", ")); }
    const n = await ev(() => Object.keys(S.tasks).length); if (n < 10000) errors.push("only " + n + " tasks loaded");
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    await ev(KEY_PROBE);

    /* view switches: from a light view (Trash) to the view, until its frame is done; median of 3 */
    const sw = async (route, prep) => {
      const runs = [];
      for (let i = 0; i < 3; i++) {
        await ev(() => go("trash")); await ev(FRAME);
        if (prep) await ev(prep, big);
        runs.push(await ev(`(() => { const t0 = performance.now(); go(${JSON.stringify(route)}); return ${FRAME}.then(() => performance.now() - t0); })()`));
      }
      return median(runs);
    };
    if (want("views")) {
      console.log("views");
      // the slip-box graph the first time it opens (layout of 5,000 notes; later visits reuse it)
      await ev(() => go("trash")); await ev(FRAME);
      rec("view.graphFirstMs", await ev(`(() => { const t0 = performance.now(); go("zk-graph"); return ${FRAME}.then(() => performance.now() - t0); })()`), "main thread blocked until the first frame");
      rec("view.inboxMs", await sw("inbox"));
      rec("view.nextMs", await sw("next"));
      const setKind = kind => `(pid => { const pr = S.projects[pid]; if (!pr.views) { go("project-" + pid); } const v = (S.projects[pid].views || []).find(x => x.kind === ${JSON.stringify(kind)}); if (v) S.projects[pid].viewId = v.id; })`;
      rec("view.projectListMs", await sw("project-" + big, setKind("list")));
      rec("view.projectBoardMs", await sw("project-" + big, setKind("kanban")));
      rec("view.projectTableMs", await sw("project-" + big, setKind("table")));
      // Plane spreadsheet (js/plane/views.js): the same 2,000 items with workflow states and the 15 Plane columns
      const planeSheet = `(pid => { const pr = S.projects[pid]; if (!pr.states) { pr.states = Plane.defaultStates(newId); saveProject(pr); } let v = pr.views.find(x => x.plane); if (!v) { v = ProjectUI.makeView("Spreadsheet", "table"); v.plane = 1; v.cols = ["num", "title", "pl:state", "priority", "pl:assignees", "tags", "start", "due", "pl:points", "pl:cycle", "pl:module", "pl:parent", "pl:subs", "created", "updated"]; pr.views.push(v); saveProject(pr); } pr.viewId = v.id; })`;
      rec("view.planeSheetMs", await sw("project-" + big, planeSheet), "2,000 items, 15 Plane columns");
      rec("view.calendarMonthMs", await sw("calendar", () => { S.ui.calMode = "month"; }));
      rec("view.graphMs", await sw("zk-graph"));
      rec("view.slipBoxMs", await sw("zk"));
      // a note with its backlinks and unlinked mentions
      const noteId = await ev(() => { const ix = window.ZK && ZK.index ? ZK.index() : null; let best = null, bn = -1; if (ix) ix.inn.forEach((s, id) => { if (s.size > bn) { bn = s.size; best = id; } }); return best; }).catch(() => null);
      if (noteId) rec("view.noteBacklinksMs", await sw("page-" + noteId));
      await ev(setKind("list"), big); await ev(pid => { go("project-" + pid); }, big); await ev(FRAME);
      rec("dom.bigProjectList", await ev(() => document.querySelectorAll("#viewBody *").length), "DOM elements in the 2,000-task project (list)");
      await ev(() => go("next")); await ev(FRAME);
      rec("dom.next", await ev(() => document.querySelectorAll("#viewBody *").length), "DOM elements in Next");
    }

    /* keystroke latency */
    const typeLat = async (focusSel, text, prep) => {
      if (prep) await ev(prep);
      await ev(FRAME); await p.focus(focusSel); await ev(() => { window.__kp.lat = []; });
      await p.keyboard.type(text, { delay: 60 }); await sleep(400);
      return ev(() => window.__kp.lat.slice());
    };
    if (want("typing")) {
      console.log("typing");
      let lat = await typeLat("#qa", "Call Sam about the quarterly budget tomorrow #work @phone", () => go("next"));
      rec("type.quickAddP50Ms", median(lat)); rec("type.quickAddP95Ms", pct(lat, 0.95), lat.length + " keys");
      await ev(() => { const q = document.querySelector("#qa"); q.value = ""; q.dispatchEvent(new Event("input", { bubbles: true })); });
      // the page editor (a document page)
      const pg = await ev(() => { const g = Object.values(S.pages).find(x => !x.zk && !x.deletedAt && x.parentId); go("page-" + g.id); return g.id; });
      await ev(FRAME); await sleep(300);
      const edSel = await ev(() => { const el = document.querySelector("#viewBody [contenteditable=true]") || document.querySelector("#viewBody textarea"); if (!el) return null; el.setAttribute("data-perf-ed", "1"); return "[data-perf-ed]"; });
      if (edSel) {
        await ev(() => { const el = document.querySelector("[data-perf-ed]"); el.focus(); const s = getSelection(); if (s && el.isContentEditable) { s.selectAllChildren(el); s.collapseToEnd(); } });
        lat = await typeLat(edSel, " The quick brown fox jumps over the lazy dog again", null);
        rec("type.editorP50Ms", median(lat)); rec("type.editorP95Ms", pct(lat, 0.95), lat.length + " keys, page " + pg);
      }
      await ev(() => go("inbox")); await ev(FRAME);
      lat = await typeLat("#search", "budget review", null);
      rec("type.searchP50Ms", median(lat)); rec("type.searchP95Ms", pct(lat, 0.95), lat.length + " keys");
      // search results for a query typed at once
      const sr = [];
      for (const q of ["budget", "quarterly report", "#work deep", "kitchen"]) sr.push(await ev(`(() => { const el = document.querySelector("#search"); const t0 = performance.now(); el.value = ${JSON.stringify(q)}; el.dispatchEvent(new Event("input", { bubbles: true })); return new Promise(r => { const chk = () => { if (S.search === ${JSON.stringify(q)} || performance.now() - t0 > 5000) ${FRAME}.then(() => r(performance.now() - t0)); else setTimeout(chk, 5); }; chk(); }); })()`));
      rec("search.resultsMs", median(sr), "median of 4 queries: " + sr.map(Math.round).join(", "));
      await ev(() => go("inbox"));
    }

    /* sync */
    if (want("sync")) {
      console.log("sync");
      await ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", "Perf A"); }, [h.base, TOKEN]);
      rec("sync.snapshotKB", await ev(() => JSON.stringify(buildSnapshot()).length / 1024), "JSON of the sync snapshot");
      const timed = () => ev(async () => { const t0 = performance.now(); const r = await syncNow("selfhosted-web").then(x => x.stats, e => ({ err: String(e && (e.message || e.code)) })); return { ms: performance.now() - t0, r }; });
      let s = await timed(); if (s.r && s.r.err) errors.push("sync failed: " + s.r.err);
      rec("sync.firstUploadMs", s.ms, JSON.stringify(s.r));
      s = await timed(); rec("sync.noopRoundTripMs", s.ms);
      await ev(() => { const t = Object.values(S.tasks).find(x => x.status === "next"); t.title += " (edited)"; saveTask(t); });
      s = await timed(); rec("sync.oneEditRoundTripMs", s.ms, JSON.stringify(s.r));
      // delta sync (js/sync/sync-delta.js) against the snapshot exchange, for the same one-field edit: round trip and bytes moved
      // (delta: what it sent and received; snapshot: the uploaded snapshot plus the download when the server had news)
      const edit = () => ev(() => { const t = Object.values(S.tasks).filter(x => x.status === "next")[1]; t.title += " +"; saveTask(t); });
      await edit(); s = await timed(); const dd = (s.r && s.r.delta) || {};
      rec("sync.deltaOneEditRoundTripMs", s.ms, `mode ${dd.mode}${dd.fallback ? " (" + dd.fallback + ")" : ""}`);
      rec("sync.deltaOneEditKB", ((dd.sent || 0) + (dd.received || 0)) / 1024, `${dd.sent} B sent, ${dd.received} B received`);
      await edit(); await ev(() => TrellisStorage.meta.set("deltaSnap", true)); // the next sync: the snapshot exchange
      const snapKB = await ev(() => JSON.stringify(buildSnapshot()).length / 1024);
      s = await timed(); const sd = (s.r && s.r.delta) || {};
      rec("sync.snapshotOneEditRoundTripMs", s.ms, `mode ${sd.mode}${sd.fallback ? " (" + sd.fallback + ")" : ""}`);
      rec("sync.snapshotOneEditKB", snapKB, "the snapshot uploaded (the server already held the rest: no download)");
    }

    /* memory after a soak of light use */
    if (want("memory")) {
      console.log(`memory (soak ${Math.round(SOAK_MS / 1000)} s)`);
      const cdp = await ctx.newCDPSession(p);
      const heap = async () => { await cdp.send("HeapProfiler.collectGarbage"); const m = await cdp.send("Runtime.getHeapUsage"); return m.usedSize / 1048576; };
      rec("mem.afterLoadMB", await heap());
      const routes = ["inbox", "next", "project-" + big, "calendar", "today", "zk", "upcoming", "search"];
      const end = Date.now() + SOAK_MS; let i = 0;
      while (Date.now() < end) {
        const r = routes[i % routes.length]; i++;
        if (r === "search") await ev(() => { const el = document.querySelector("#search"); el.value = "plan"; el.dispatchEvent(new Event("input", { bubbles: true })); });
        else await ev(r => go(r), r);
        if (i % 6 === 0) await ev(i => { createTask({ title: "Soak task " + i, status: "next" }); }, i);
        await sleep(Math.min(5000, Math.max(200, end - Date.now())));
      }
      rec("mem.afterSoakMB", await heap(), i + " view switches");
    }
  } finally {
    await browser.close(); h.close();
  }
  // budgets
  const budgetFile = path.join(__dirname, "perf-budget.json");
  const budget = fs.existsSync(budgetFile) ? JSON.parse(fs.readFileSync(budgetFile, "utf8")).budgets || {} : {};
  const over = [];
  for (const [k, v] of Object.entries(results)) { const b = budget[k]; if (typeof b === "number" && v > b * (1 + TOL)) over.push(`${k} = ${v} (budget ${b}, +${Math.round(TOL * 100)}% = ${Math.round(b * (1 + TOL) * 10) / 10})`); }
  const out = process.argv.indexOf("--json"); if (out > 0 && process.argv[out + 1]) fs.writeFileSync(process.argv[out + 1], JSON.stringify({ at: new Date().toISOString(), results, notes, errors, over }, null, 2));
  if (errors.length) console.log("\nerrors:\n  " + errors.join("\n  "));
  if (over.length) console.log("\nover budget:\n  " + over.join("\n  "));
  console.log(errors.length || over.length ? `\nperf-app.js: ${over.length} over budget, ${errors.length} errors` : `perf-app.js: ${Object.keys(results).length} metrics within budget`);
  process.exit(errors.length || over.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
