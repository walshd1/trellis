/* Google Tasks two-way sync in the real page, served by the real Trellis Sync server (a child process: node server/src/server.js)
   that exchanges and refreshes Google sign-ins with the client secret it keeps, against the local fake Google OAuth + Calendar +
   Tasks server (test/fixtures/fake-google.js). No real accounts, no real credentials, no other network (every other request is
   aborted). Test ids HGT-Sxx.
   HGT-S01 A calendar-only sign-in keeps working; turning Google Tasks on asks to consent again once (both scopes,
           include_granted_scopes), through the sync server; the token then reaches both APIs.
   HGT-S02 Lists: load the account's lists, map one to a new project and one to the Inbox; the initial import (subtasks, order,
           due dates, notes; completed tasks stay out).
   HGT-S03 Push: create, edit (time of day kept here), complete, subtask, delete (Trash) reach Google; automatic sync after an
           edit (task:saved debounce).
   HGT-S04 Pull: remote edits, completion, new subtask, un-nesting and delete come back; Trellis-only fields stay.
   HGT-S05 Conflict: the newest change wins and the losing version is in the task's activity.
   HGT-S06 Import-only mode: Google's changes come in, nothing goes out.
   Run: NODE_PATH=<repo>/node_modules node app/test/h-gtasks.smoke.js (from a copy outside any dot-folder: the server refuses
   to serve those). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const createFakeGoogle = require("./fixtures/fake-google.js");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "h-gtasks-token-0123456789abcdef0123";
const SECRET = "fake-server-held-secret";
const CAL = "https://www.googleapis.com/auth/calendar.events", TASKS = "https://www.googleapis.com/auth/tasks";
let n = 0; const fails = [];
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

/** Start the sync server serving the app with the Google client configured. → {base, close} */
async function startServer(env) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "h-gt-"));
  const e = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_PUBLIC_URL: `http://127.0.0.1:${port}` }, env);
  const ch = spawn(process.execPath, [SERVER], { env: e, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

(async () => {
  const browser = await chromium.launch();
  const g = await createFakeGoogle({ requireSecret: true, clientSecret: SECRET });
  const h = await startServer({ TRELLIS_SYNC_GOOGLE_CLIENT_ID: g.clientId, TRELLIS_SYNC_GOOGLE_CLIENT_SECRET: SECRET, TRELLIS_SYNC_GOOGLE_TOKEN_URL: g.base + "/token" });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "Europe/London" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => ([h.base, g.base].some(b => r.request().url().startsWith(b)) ? r.continue() : r.abort()));
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 200) => p.waitForTimeout(ms);
  const ready = () => p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof GXUI !== "undefined", null, { timeout: 20000 });
  /** Follow an authorize URL the page built through the fake and load the redirect back, as the browser does. */
  async function consent() {
    const url = new URL(await ev(() => GXUI.lastAuthUrl));
    const back = new URL((await fetch(url.href, { redirect: "manual" })).headers.get("location"));
    await p.goto(back.href); await ready();
    await p.waitForFunction(() => !location.search, null, { timeout: 10000 }).catch(() => {}); await wait(600);
    return url;
  }
  /** Sync now from Settings and wait for the run to finish. → the result */
  async function syncNow() {
    await ev(() => { GXUI.last.gt = null; GXUI.last.gtErr = null; }); await p.click('[data-act="gt-sync"]');
    await p.waitForFunction(() => GXUI.last.gt || GXUI.last.gtErr, null, { timeout: 10000 });
    const r = await ev(() => GXUI.last.gt || { err: String(GXUI.last.gtErr && (GXUI.last.gtErr.message || GXUI.last.gtErr.code)) }); await wait(200);
    if (r.err || (r.errors && r.errors.length)) throw new Error("sync failed: " + JSON.stringify(r));
    return r;
  }
  const byTitle = t => ev(x => { const k = Object.values(S.tasks).find(y => y.title === x); return k ? JSON.parse(JSON.stringify(k)) : null; }, t);
  const gTask = title => [...g.state.tasks.values()].find(t => t.title === title);
  const T = async (id, fn) => {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
    const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
    try { await fn(ok); if (errs.length) throw new Error("page errors: " + errs.splice(0).join(" | ")); }
    catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  };
  let L1, L2;
  try {
    await p.goto(h.base + "/index.html#inbox"); await ready();
    await ev(([u, t, cid, gb]) => {
      TrellisStorage.meta.set("w5dServer", { url: u, token: t });
      TrellisStorage.meta.set("gxGoogle", { clientId: cid, authUrl: gb + "/o/oauth2/v2/auth", calBase: gb + "/calendar/v3", tasksBase: gb + "/tasks/v1", viaServer: true });
      S.settings.gxCal = { on: true, provider: "google", inbox: true }; saveSettings(); GXUI.noRedirect = true;
    }, [h.base, TOKEN, g.clientId, g.base]);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });

    await T("HGT-S01", async ok => {
      await ev(() => go("settings/calendar")); await p.waitForSelector('[data-act="gx-gcal-signin"]', { timeout: 8000 });
      await p.click('[data-act="gx-gcal-signin"]'); await wait(300);
      const u1 = await consent();
      ok(u1.searchParams.get("scope") === CAL && u1.searchParams.get("include_granted_scopes") === "true", "the calendar sign-in asks for the Calendar scope only: " + u1.searchParams.get("scope"));
      ok(await ev(() => TrellisStorage.meta.get("gxGoogle").scope === "https://www.googleapis.com/auth/calendar.events" && !GXUI.gHasTasks()), "signed in for the calendar; Tasks not granted");
      await ev(() => { GXUI.noRedirect = true; go("settings/integrations"); });
      await p.waitForSelector('[data-sec="gx-gtasks"] input[data-act-change="gt-on"]', { timeout: 8000 });
      ok(await ev(() => Lazy.loaded("gtasks") && Lazy.loaded("calsync")), "the Google Tasks section loads its group (and the shared account's)");
      ok(await p.locator('[data-sec="gx-gtasks"] [data-gt-consent]').count() === 1 && /Allow Google Tasks/.test(await p.locator('[data-sec="gx-gtasks"] [data-act="gx-gcal-signin"]').innerText()), "a calendar-only sign-in is asked to allow Google Tasks");
      await p.locator('[data-sec="gx-gtasks"] input[data-act-change="gt-on"]').check(); await wait(200);
      await p.click('[data-sec="gx-gtasks"] [data-act="gx-gcal-signin"]'); await wait(300);
      const u2 = await consent();
      ok(u2.searchParams.get("scope").split(" ").sort().join(" ") === [CAL, TASKS].sort().join(" ") && u2.searchParams.get("include_granted_scopes") === "true" && !u2.searchParams.has("client_secret"), "the Tasks consent asks for both scopes, keeping the granted ones: " + u2.searchParams.get("scope"));
      ok(await ev(() => GXUI.gHasTasks && GXUI.gHasTasks() && /tasks/.test(TrellisStorage.meta.get("gxGoogle").scope)), "after the redirect the sign-in holds the Tasks scope");
      const tok = g.state.calls.filter(c => c.path === "/token").pop();
      ok(new URLSearchParams(tok.body).get("client_secret") === SECRET, "the code went through the sync server, which added the secret");
      ok(await ev(() => Lazy.loaded("gtasks")), "switched on, the group loads at start-up (eagerWhen)");
      const calOk = await ev(() => GXUI.gcalDirect({}).list("2026-12-01", "2026-12-31").then(x => Array.isArray(x), e => String(e && e.message)));
      ok(calOk === true, "calendar sync still reaches Google Calendar with the new token: " + calOk);
    });

    await T("HGT-S02", async ok => {
      L1 = g.addList("Errands", "L1"); L2 = g.addList("Quick", "L2");
      const paint = g.addTask(L1, { title: "Paint room", notes: "white", due: "2026-12-10T00:00:00.000Z" });
      const k1 = g.addTask(L1, { title: "Buy paint" }, { parent: paint.id });
      g.addTask(L1, { title: "Tape edges" }, { parent: paint.id, previous: k1.id });
      g.addTask(L1, { title: "Long done", status: "completed" });
      g.addTask(L2, { title: "Call Ann" });
      await ev(() => go("settings/integrations")); await p.waitForSelector('[data-act="gt-lists"]', { timeout: 8000 });
      await p.click('[data-act="gt-lists"]'); await p.waitForSelector('[data-gt-list="L2"]', { timeout: 8000 });
      ok(await p.locator("[data-gt-list]").count() === 2, "both task lists are offered");
      await p.locator('input[data-act-change="gt-list-on"][data-v="L1"]').check(); await wait(150);
      await p.locator('input[data-act-change="gt-list-on"][data-v="L2"]').check(); await wait(150);
      ok(await p.locator('select[data-act-change="gt-list-target"][data-v="L1"]').inputValue() === "new", "a list maps to a new project by default");
      await p.selectOption('select[data-act-change="gt-list-target"][data-v="L2"]', ""); await wait(150);
      const r = await syncNow();
      ok(r.imported === 4, "initial import: " + JSON.stringify(r));
      const proj = await ev(() => { const id = S.settings.gxTasks.lists.L1.target; return S.projects[id] && S.projects[id].name; });
      ok(proj === "Errands", "Errands became a project: " + proj);
      const P = await byTitle("Paint room"), K1 = await byTitle("Buy paint"), K2 = await byTitle("Tape edges"), A = await byTitle("Call Ann");
      ok(P.notes === "white" && P.due === "2026-12-10" && P.gxTasks.id === paint.id && P.projectId && P.status === "next", "title, notes and due date mapped");
      ok(await ev(([a, b, c]) => Engine.parentOf(S.tasks[b], S.tasks) === a && Engine.parentOf(S.tasks[c], S.tasks) === a, [P.id, K1.id, K2.id]), "Google's subtasks are subtasks here");
      ok(A.status === "inbox" && !A.projectId, "the Quick list went to the Inbox");
      ok(!(await byTitle("Long done")), "completed Google tasks are not imported");
    });

    await T("HGT-S03", async ok => {
      const P = await byTitle("Paint room");
      const made = await ev(pid => createTask({ title: "Buy brushes", status: "next", projectId: pid, due: "2026-12-11T15:00", notes: "two sizes" }).id, P.projectId);
      await ev(id => updateTask(id, { title: "Paint the room", due: "2026-12-12T09:00" }), P.id);
      const K2 = await byTitle("Tape edges"); await ev(id => completeTask(id), K2.id);
      const A = await byTitle("Call Ann"); await ev(id => trashTask(id, { silent: true }), A.id);
      await ev(([c, pa]) => makeSubtask(c, pa, { silent: true }), [made, P.id]);
      const r = await syncNow();
      const gb = gTask("Buy brushes");
      ok(r.created === 1 && gb && gb.due === "2026-12-11T00:00:00.000Z" && gb.notes === "two sizes" && gb.parent === P.gxTasks.id, "a new subtask here is a new subtask there: " + JSON.stringify(gb));
      ok(g.state.tasks.get(P.gxTasks.id).title === "Paint the room" && g.state.tasks.get(P.gxTasks.id).due === "2026-12-12T00:00:00.000Z", "edits pushed (date only)");
      ok((await byTitle("Paint the room")).due === "2026-12-12T09:00", "the Trellis time of day stays");
      ok(gTask("Tape edges").status === "completed" && !!gTask("Tape edges").completed, "completion pushed");
      ok(g.state.tasks.get(A.gxTasks.id).deleted === true, "trashed here → deleted in Google");
      // automatic sync after an edit
      await ev(() => { GXUI.gtDebounceMs = 300; }); await p.locator('input[data-act-change="gt-auto"]').check(); await wait(150);
      await ev(id => updateTask(id, { notes: "white, two coats" }), P.id);
      for (let i = 0; i < 40 && g.state.tasks.get(P.gxTasks.id).notes !== "white, two coats"; i++) await wait(150);
      ok(g.state.tasks.get(P.gxTasks.id).notes === "white, two coats", "automatic sync pushed an edit shortly after it was made");
      await p.locator('input[data-act-change="gt-auto"]').uncheck(); await wait(150);
    });

    await T("HGT-S04", async ok => {
      const P = await byTitle("Paint the room"); const K1 = await byTitle("Buy paint");
      await ev(id => { const t = S.tasks[id]; t.priority = 3; t.tags = ["home"]; saveTask(t); }, P.id);
      g.later(60000);
      g.editTask(P.gxTasks.id, { title: "Paint the bedroom", notes: "blue", due: "2026-12-14T00:00:00.000Z" });
      g.editTask(K1.gxTasks.id, { status: "completed" });
      const nk = g.addTask(L1, { title: "Clean brushes" }, { parent: P.gxTasks.id });
      g.editTask(gTask("Buy brushes").id, {}, { parent: null });
      const bye = g.addTask(L1, { title: "Throw away" });
      let r = await syncNow();
      const P2 = await byTitle("Paint the bedroom");
      ok(P2 && P2.notes === "blue" && P2.due === "2026-12-14T09:00" && P2.priority === 3 && P2.tags[0] === "home", "remote edits came back; the time and Trellis-only fields stay: " + JSON.stringify(P2 && [P2.due, P2.priority, P2.tags]));
      ok((await byTitle("Buy paint")).status === "done", "completed in Google → done here");
      const C = await byTitle("Clean brushes");
      ok(C && C.gxTasks.id === nk.id && await ev(([c, pa]) => Engine.parentOf(S.tasks[c], S.tasks) === pa, [C.id, P.id]), "a new remote subtask is a subtask here");
      ok(await ev(id => !Engine.parentOf(S.tasks[id], S.tasks), (await byTitle("Buy brushes")).id), "un-nested in Google → un-nested here");
      ok(g.state.calls.filter(c => c.method === "GET" && c.path === "/tasks/v1/lists/L1/tasks").pop().search.includes("updatedMin="), "pulls are incremental (updatedMin)");
      const tb = await byTitle("Throw away"); g.later(60000); g.deleteTask(bye.id);
      r = await syncNow();
      ok(r.deletedLocal === 1 && (await ev(id => !!S.tasks[id].deletedAt, tb.id)), "deleted in Google → Trellis Trash");
    });

    await T("HGT-S05", async ok => {
      const P = await byTitle("Paint the bedroom");
      await ev(id => updateTask(id, { title: "Paint bedroom (Trellis)" }), P.id);
      g.later(3600e3); g.editTask(P.gxTasks.id, { title: "Paint bedroom (Google)" });
      const r = await syncNow();
      const t = await ev(id => JSON.parse(JSON.stringify(S.tasks[id])), P.id);
      ok(r.conflicts === 1 && t.title === "Paint bedroom (Google)", "the newer Google change won: " + t.title);
      ok(t.activity.some(a => a.by === "Google Tasks" && /lost the conflict/.test(a.from) && /Paint bedroom \(Trellis\)/.test(a.from)), "the losing Trellis version is in the task's activity");
    });

    await T("HGT-S06", async ok => {
      await p.selectOption('select[data-act-change="gt-dir"]', "import"); await wait(150);
      const P = await byTitle("Paint bedroom (Google)");
      await ev(pid => createTask({ title: "Local idea", status: "next", projectId: pid }), P.projectId);
      await ev(id => updateTask(id, { notes: "local note" }), P.id);
      const w0 = g.state.calls.filter(c => c.method !== "GET" && c.path.startsWith("/tasks/")).length;
      g.later(60000); g.addTask(L1, { title: "From Google" });
      const r = await syncNow();
      ok(r.imported === 1 && !!(await byTitle("From Google")), "Google's new task came in");
      ok(g.state.calls.filter(c => c.method !== "GET" && c.path.startsWith("/tasks/")).length === w0 && !gTask("Local idea") && g.state.tasks.get(P.gxTasks.id).notes !== "local note", "import-only wrote nothing to Google");
    });
  } finally { await ctx.close(); await browser.close(); h.close(); await g.close(); }
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
