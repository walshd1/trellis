/* Round 10 clean-room wave E (W13E: js/review/contexts-step.js, js/sync/move-guard.js;js/calendar/calendar.js, js/review/flows.js, js/sync/dropbox-files.js, js/objects/files.js,
   js/plane/plane.js, js/sync/sync-settings.js, js/sync/server-on-web.js; prefix w13e). Ids W13E-xx.
   Run: NODE_PATH=<repo>/node_modules node app/test/w13-wave-e.smoke.js   (ONLY=W13E-03 runs one)
   Dropbox is a local fake on 127.0.0.1 (API and content hosts, like W13C-06…08); every other http(s) request is aborted.
     W13E-00 js/review/contexts-step.js and js/sync/move-guard.js are not loaded at start
     W13E-01 E1 calendar "Starts" toggle: start D1 + due D5 on both / only D5; start-only task; month, week and agenda;
             timed starts stay; the off state survives a reload
     W13E-02 E2 weekly review Contexts step: off → step ids unchanged; on → "contexts" after "waiting", before "projects";
             rows (complete updates at once, Move to…, Someday, Trash), Looks good collapses, empty created context = 0
     W13E-03 E2 the setting is in Settings (Focus) and on the review overview, synced (gtd group) between two devices
     W13E-04 E3 Dropbox sign-out revokes the token: valid token; expired token → refresh, then revoke; 401 → refresh, then
             revoke; offline → tokens cleared and the notice; no file deletes
     W13E-05 E4 sync move: cancel keeps the old destination; continue keeps the records, marks them missing, the drawer says
             so; files at the new destination or on this device are not listed; nothing missing → no dialog; server
             address change
     W13E-06 E5 person link javascript: and module link data: have no href; Files page Download → a download with the file's
             name and no data: href in the DOM */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const http = require("http");
const fs = require("fs");
const { skipE2E } = require("./e2e-lib.js");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
function serve(handler) {
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      const parts = []; req.on("data", d => parts.push(d)); req.on("end", async () => {
        const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, dropbox-api-arg, accept", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-expose-headers": "retry-after, content-length" };
        if (req.method === "OPTIONS") { rsp.writeHead(204, cors); rsp.end(); return; }
        s.hits.push(req.method + " " + req.url + " " + String(req.headers.authorization || ""));
        const r = await handler(req, Buffer.concat(parts));
        rsp.writeHead(r.status || 200, Object.assign({}, cors, r.headers || {})); rsp.end(r.body == null ? "" : r.body);
      });
    });
    s.hits = []; s.listen(0, "127.0.0.1", () => { s.base = "http://127.0.0.1:" + s.address().port; res(s); });
  });
}
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 }, locale: "en-US", acceptDownloads: true }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const open = async (allow = [], hash = "#inbox", c = ctx) => {
    const p = await c.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.scripts = []; p.on("request", r => p.scripts.push(r.url()));
    await p.route(/^https?:\/\//, r => (allow.some(a => r.request().url().startsWith(a)) ? r.continue() : r.abort()));
    if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + hash); await ready(p);
    p.ev = (f, a) => p.evaluate(f, a); p.wait = (ms = 150) => p.waitForTimeout(ms); p.go = r => p.ev(r => go(r), r).then(() => p.wait(250));
    return p;
  };
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" }); // a second device
  try { await fn({ ctx, ctx2, ok, open }); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const p of ctx.pages().concat(ctx2.pages())) if (p.errs && p.errs.length) { fails.push(id + ": page errors " + p.errs.join(" | ")); console.log("FAIL " + id + ": page errors " + p.errs.join(" | ")); } await ctx.close(); await ctx2.close(); }
};

/* Dropbox fake (the W13C one plus /2/auth/token/revoke): tokens, refreshes, files; every request is in dbxSrv.hits. */
const dbx = { files: new Map(), tokens: new Set(["at1"]), refreshOk: true, refreshes: 0, revoked: [], n: 0 };
let dbxSrv;
const dbxAcct = (extra = {}) => Object.assign({ clientId: "appkey", accessToken: "at1", refreshToken: "rt1", tokenUrl: dbxSrv.base + "/oauth2/token", apiBase: dbxSrv.base, contentBase: dbxSrv.base }, extra);

(async () => {
  browser = await chromium.launch();
  dbxSrv = await serve((req, body) => {
    const u = new URL(req.url, "http://x"); const out = (status, j) => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(j) });
    if (u.pathname === "/oauth2/token") { dbx.refreshes++; if (!dbx.refreshOk) return out(400, { error: "invalid_grant" }); const t = "at" + (++dbx.n + 100); dbx.tokens.add(t); return out(200, { access_token: t, expires_in: 14400, token_type: "bearer" }); }
    const tok = String(req.headers.authorization || "").replace(/^Bearer /, ""); if (!dbx.tokens.has(tok)) return out(401, { error_summary: "expired_access_token/" });
    const arg = req.headers["dropbox-api-arg"] ? JSON.parse(req.headers["dropbox-api-arg"]) : null; const j = body.length && /json/.test(req.headers["content-type"] || "") ? JSON.parse(body) : null;
    const put = (p, b) => { const id = "id:" + p.length + p.slice(-8); dbx.files.set(p.toLowerCase(), { path: p, b, id, at: new Date().toISOString() }); return out(200, { id, path_lower: p.toLowerCase(), name: p.split("/").pop() }); };
    switch (u.pathname) {
      case "/2/auth/token/revoke": dbx.tokens.delete(tok); dbx.revoked.push(tok); return out(200, null);
      case "/2/users/get_current_account": return out(200, { account_id: "dbid:x" });
      case "/2/files/upload": return put(arg.path, body);
      case "/2/files/download": { const f = dbx.files.get(String(arg.path).toLowerCase()) || [...dbx.files.values()].find(x => x.id === arg.path); return f ? { headers: { "content-type": "application/octet-stream" }, body: f.b } : out(409, { error_summary: "path/not_found/" }); }
      case "/2/files/list_folder": case "/2/files/list_folder/continue": {
        const dir = (j.path || "/Trellis Sync").toLowerCase(); const entries = [...dbx.files.values()].filter(f => f.path.toLowerCase().startsWith(dir + "/") && !f.path.slice(dir.length + 1).includes("/")).map(f => ({ ".tag": "file", name: f.path.split("/").pop(), id: f.id, path_lower: f.path.toLowerCase(), server_modified: f.at }));
        return entries.length || dir === "/trellis sync" ? out(200, { entries, has_more: false, cursor: "c" }) : out(409, { error_summary: "path/not_found/" });
      }
      case "/2/files/delete_v2": dbx.files.delete(String(j.path).toLowerCase()); return out(200, {});
      case "/2/files/create_folder_v2": return out(200, {});
    }
    return out(404, { error: "no such endpoint" });
  });
  const closed = await serve(() => ({})); const closedBase = closed.base; await new Promise(r => closed.close(r));

  /* W13E-00 */
  await T("W13E-00", async ({ ok, open }) => {
    const p = await open();
    ok(!p.scripts.some(s => /contexts-step\.js|move-guard\.js/.test(s)) && await p.ev(() => W13E === null), "the W13E files are not loaded at start");
  });

  /* W13E-01 E1 */
  await T("W13E-01", async ({ ok, open }) => {
    let p = await open();
    const ids = await p.ev(() => ({
      both: createTask({ title: "Both dates", status: "next", start: "2026-11-18", due: "2026-11-22" }).id,
      so: createTask({ title: "Start only", status: "next", start: "2026-11-19" }).id,
      same: createTask({ title: "Same day", status: "next", start: "2026-11-24", due: "2026-11-24" }).id,
      timed: createTask({ title: "Timed block", status: "next", start: "2026-11-18T14:00", estimate: 60 }).id,
    }));
    const month = (d, id) => p.ev(([d, id]) => document.querySelectorAll(`.tc-cell[data-cal-drop="${d}"] .tc-chip[data-id="${id}"]`).length, [d, id]);
    const showM = async () => { await p.go("calendar"); await p.ev(() => { S.ui.calMode = "month"; S.ui.calDay = "2026-11-17"; render(); }); await p.wait(250); };
    await showM();
    const btn = '[data-act="tc-starts"]';
    ok(await p.locator(btn).count() === 1 && await p.locator(btn).getAttribute("aria-pressed") === "true" && /Starts/.test(await p.locator(btn).innerText()), "a “Starts” toggle sits next to “Completed”, on by default");
    ok(await month("2026-11-18", ids.both) === 1 && await month("2026-11-22", ids.both) === 1 && await month("2026-11-19", ids.so) === 1, "on: start=D1, due=D5 shows on D1 and D5; the start-only task shows on its start");
    ok(await month("2026-11-24", ids.same) === 1, "on: start and due on the same day show once");
    await p.click(btn); await p.wait(250);
    ok(await p.ev(() => lpGet("calStarts") === false) && await p.locator(btn).getAttribute("aria-pressed") === "false", "off: stored per device (lpSet calStarts = false)");
    ok(await month("2026-11-18", ids.both) === 0 && await month("2026-11-22", ids.both) === 1, "off: only on D5 (its due date)");
    ok(await month("2026-11-19", ids.so) === 0, "off: the start-only task disappears");
    ok(await month("2026-11-24", ids.same) === 1, "off: same-day start and due still show once (for the due)");
    ok(await month("2026-11-18", ids.timed) === 1, "off: a timed start (a scheduled block) still shows");
    await p.ev(() => { S.ui.calMode = "week"; S.ui.calDay = "2026-11-18"; render(); }); await p.wait(250);
    const col = (d, id) => p.ev(([d, id]) => !!document.querySelector(`[data-cal-col="${d}"] [data-id="${id}"]`) || [...document.querySelectorAll(`[data-id="${id}"]`)].some(e => e.closest(`[data-day="${d}"],[data-cal-drop="${d}"]`)), [d, id]);
    ok(!(await col("2026-11-18", ids.both)) && !(await col("2026-11-19", ids.so)) && await col("2026-11-18", ids.timed), "week view: no start markers, the timed block stays");
    await p.ev(() => { S.ui.calMode = "schedule"; S.ui.calDay = "2026-11-17"; render(); }); await p.wait(250);
    const ag = (d, id) => p.ev(([d, id]) => !!document.querySelector(`.tc-ag-day[data-day="${d}"] [data-id="${id}"]`), [d, id]);
    ok(!(await ag("2026-11-18", ids.both)) && await ag("2026-11-22", ids.both) && !(await ag("2026-11-19", ids.so)), "agenda (schedule) view follows the toggle too");
    await p.reload(); await ready(p); await showM();
    ok(await p.locator(btn).getAttribute("aria-pressed") === "false" && await month("2026-11-18", ids.both) === 0 && await month("2026-11-19", ids.so) === 0, "after a reload the off state persists");
    await p.click(btn); await p.wait(250);
    ok(await month("2026-11-19", ids.so) === 1 && await month("2026-11-18", ids.both) === 1 && await p.ev(() => lpGet("calStarts") === undefined), "on again: the start-only task reappears");
  });

  /* W13E-02 E2 */
  await T("W13E-02", async ({ ok, open }) => {
    const p = await open();
    const ids = await p.ev(() => {
      const pr = createProject({ name: "Kitchen", status: "active" });
      ensureContext("garden"); // made by the user, no tasks
      const mk = (title, f) => createTask(Object.assign({ title, status: "next" }, f)).id;
      return { pr: pr.id, call: mk("Call mom", { contexts: ["phone"] }), bank: mk("Call the bank", { contexts: ["phone"] }), email: mk("Email the landlord", { contexts: ["computer"] }), wait: mk("Plumber quote", { status: "waiting", assignee: "Bob", reviewAt: "2026-11-01" }), kn: mk("Measure doors", { projectId: pr.id }) };
    });
    const labels = () => p.ev(() => [...document.querySelectorAll(".fl-prog li b")].map(b => b.textContent));
    await p.go("review"); await p.wait(200);
    const off = await labels();
    ok(off.join("|") === "Inbox|Stale items|Calendar|Waiting For|Projects|Someday/Maybe|Complete", "off: the weekly review's steps are exactly as before (" + off.join(", ") + ")");
    ok(await p.ev(() => S.settings.reviewContexts === undefined), "off by default");
    await p.ev(() => { S.settings.reviewContexts = true; S.settings.reviewState = { weekly: { step: "waiting", date: today(), started: 1 } }; saveSettings(); render(); }); await p.wait(400);
    const on = await labels();
    ok(on.join("|") === "Inbox|Stale items|Calendar|Waiting For|Contexts|Projects|Someday/Maybe|Complete", "on: “Contexts” after Waiting For and before Projects (" + on.join(", ") + ")");
    await p.click('[data-do="rv-nav"][data-v="1"]'); await p.wait(400);
    ok(await p.ev(() => document.querySelector("section.fl-sbody").dataset.step) === "contexts" && await p.ev(() => S.settings.reviewState.weekly.step) === "contexts", "Next from Waiting For lands on the step id “contexts”");
    const groups = () => p.ev(() => [...document.querySelectorAll("[data-w13e-ctx]")].map(g => g.dataset.w13eCtx + ":" + g.querySelector(".group-h .n").textContent + ":" + g.querySelectorAll(".row").length));
    ok((await groups()).join() === "computer:1:1,garden:0:0,phone:2:2", "each context with open next actions in the Contexts page order, with its tasks; the created empty context is collapsed with 0 (" + (await groups()).join() + ")");
    await p.click(`[data-w13e-ctx="phone"] .row[data-id="${ids.call}"] [data-act="toggle"]`); await p.wait(300);
    ok(await p.ev(id => S.tasks[id].status === "done", ids.call) && (await groups()).join() === "computer:1:1,garden:0:0,phone:1:1", "completing a task in the step updates it at once");
    await p.selectOption(`.row[data-id="${ids.bank}"] select[data-op="noop"]`, "p:" + ids.pr); await p.wait(300);
    ok(await p.ev(([id, pr]) => S.tasks[id].projectId === pr, [ids.bank, ids.pr]), "Move to… files the task into a project");
    await p.selectOption(`.row[data-id="${ids.bank}"] select[data-op="noop"]`, "c:computer"); await p.wait(300);
    ok(await p.ev(id => S.tasks[id].contexts.join() === "computer", ids.bank) && (await groups()).join() === "computer:2:2,garden:0:0", "… or into another context (the phone group is gone)");
    await p.click(`.row[data-id="${ids.bank}"] [data-op="someday"]`); await p.wait(300);
    ok(await p.ev(id => S.tasks[id].status === "someday", ids.bank), "Someday defers the task");
    await p.click(`.row[data-id="${ids.email}"] [data-op="trash"]`); await p.wait(300);
    ok(await p.ev(id => !!S.tasks[id] === false || !!S.tasks[id].deletedAt || S.tasks[id].status === "trash" || !all().some(t => t.id === id), ids.email), "Trash removes it from the lists");
    await p.ev(() => createTask({ title: "Weed the beds", status: "next", contexts: ["garden"] })); await p.wait(300);
    await p.click('[data-w13e-ctx="garden"] [data-op="ok"]'); await p.wait(300);
    ok(await p.ev(() => !document.querySelector('[data-w13e-ctx="garden"] .row') && !!document.querySelector('[data-w13e-ctx="garden"] [data-op="open"]')), "“Looks good” collapses that context");
    await p.click('[data-w13e-ctx="garden"] [data-op="open"]'); await p.wait(300);
    ok(await p.ev(() => !!document.querySelector('[data-w13e-ctx="garden"] .row')), "… and it opens again");
    await p.click('[data-do="rv-nav"][data-v="1"]'); await p.wait(300);
    ok(await p.ev(() => S.settings.reviewState.weekly.step) === "projects", "Next goes on to Projects");
    await p.ev(() => { S.settings.reviewContexts = false; saveSettings(); render(); }); await p.wait(300);
    ok((await labels()).join("|") === off.join("|"), "turned off again: the steps are the old ones");
  });

  /* W13E-03 E2 setting UI + sync between two devices (Dropbox fake) */
  await T("W13E-03", async ({ ok, open, ctx2 }) => {
    const A = await open([dbxSrv.base]);
    await A.go("settings/focus"); await A.wait(300);
    const sw = 'input[data-k="reviewContexts"]';
    ok(await A.locator(sw).count() === 1 && /Review contexts in the weekly review/.test(await A.ev(() => document.getElementById("viewBody").innerText)), "Settings → Focus has “Review contexts in the weekly review”, next to the review step option");
    await A.go("review-home"); await A.wait(300);
    ok(await A.locator(sw).count() === 1, "… and so does the review overview (the weekly review's intro)");
    await A.locator(sw).check(); await A.wait(200);
    ok(await A.ev(() => S.settings.reviewContexts === true), "ticking it turns the step on");
    ok(await A.ev(() => TrellisSync.SYNC_KEYS.includes("reviewContexts") && TrellisSync.SYNC_GROUPS.find(g => g.id === "gtd").keys.includes("reviewContexts")), "a synced key in the gtd group");
    // the end-to-end step of a first sync to a remote provider is answered with the confirmed skip (test/e2e-lib.js)
    const use = async p => { await p.ev(a => { TrellisStorage.meta.set("gxDropbox", a); TrellisStorage.meta.patch("sync", { provider: "dropbox" }); TrellisStorage.meta.set("syncGroups", { gtd: true }); }, dbxAcct()); await skipE2E(p, "dropbox"); };
    dbx.files.clear(); await use(A); await A.ev(() => syncNow("dropbox").then(() => "ok", e => { throw new Error("sync: " + JSON.stringify(e)); }));
    const B = await open([dbxSrv.base], "#inbox", ctx2); await use(B);
    ok(await B.ev(() => !S.settings.reviewContexts), "device B starts without it");
    await B.ev(() => syncNow("dropbox").then(() => "ok", e => { throw new Error("sync: " + JSON.stringify(e)); })); await B.wait(300);
    ok(await B.ev(() => S.settings.reviewContexts === true), "after a sync device B has the Contexts step on too");
    await B.ev(() => { S.settings.reviewContexts = false; saveSettings(); }); await B.wait(50); await B.ev(() => syncNow("dropbox").then(() => "ok", e => { throw new Error("sync: " + JSON.stringify(e)); }));
    await A.ev(() => syncNow("dropbox").then(() => "ok", e => { throw new Error("sync: " + JSON.stringify(e)); })); await A.wait(300);
    ok(await A.ev(() => S.settings.reviewContexts === false), "turning it off on B reaches A");
  }, { clock: false });

  /* W13E-04 E3 */
  await T("W13E-04", async ({ ok, open }) => {
    const p = await open([dbxSrv.base]); const hStart = dbxSrv.hits.length;
    const set = a => p.ev(a => { TrellisStorage.meta.set("gxDropbox", a); TrellisStorage.meta.patch("sync", { provider: "dropbox" }); }, a);
    const signOut = async () => { await p.go("settings/sync"); await p.wait(300); await p.click('[data-act="gx-signout"][data-v="gxDropbox"]'); await p.wait(700); };
    const cleared = () => p.ev(() => { const a = TrellisStorage.meta.get("gxDropbox", {}); return !a.accessToken && !a.refreshToken && a.clientId === "appkey"; });
    const files0 = (dbx.files.set("/trellis sync/keep.json", { path: "/Trellis Sync/keep.json", b: Buffer.from("{}"), id: "id:k", at: "" }), dbx.files.size);
    const toasts = () => p.ev(() => [...document.querySelectorAll(".toast")].map(t => t.innerText).join(" | "));
    // valid token
    dbx.tokens.add("at1"); let h0 = dbxSrv.hits.length; await set(dbxAcct()); await signOut();
    let hits = dbxSrv.hits.slice(h0);
    ok(hits.some(h => /^POST \/2\/auth\/token\/revoke Bearer at1$/.test(h)) && dbx.revoked.includes("at1") && !dbx.tokens.has("at1"), "sign-out POSTs /2/auth/token/revoke on the API host with the access token");
    ok(await cleared() && !/could not be reached/.test(await toasts()), "local tokens cleared, no notice when the revoke works");
    // expired access token → refresh once, then revoke with the fresh one
    let r0 = dbx.refreshes; h0 = dbxSrv.hits.length; await set(dbxAcct({ accessToken: "old1", expiresAt: Date.now() - 1000 })); await signOut();
    hits = dbxSrv.hits.slice(h0);
    const ri = hits.findIndex(h => /\/oauth2\/token/.test(h)), vi = hits.findIndex(h => /\/2\/auth\/token\/revoke Bearer at1\d\d/.test(h));
    ok(dbx.refreshes === r0 + 1 && ri >= 0 && vi > ri && !hits.some(h => /revoke Bearer old1/.test(h)), "expired token: refresh, then revoke with the fresh token (" + hits.map(h => h.split(" ")[1]).join(", ") + ")");
    ok(await cleared(), "… tokens cleared");
    // a token Dropbox no longer accepts (401) → refresh once, then revoke
    r0 = dbx.refreshes; h0 = dbxSrv.hits.length; await set(dbxAcct({ accessToken: "stale-token" })); await signOut();
    hits = dbxSrv.hits.slice(h0);
    ok(dbx.refreshes === r0 + 1 && /revoke Bearer stale-token/.test(hits[0] || "") && hits.filter(h => /revoke/.test(h)).length === 2 && dbx.revoked.length === 3, "401 on revoke: one refresh, then the revoke succeeds");
    // offline
    await set(dbxAcct({ apiBase: closedBase, contentBase: closedBase, tokenUrl: closedBase + "/oauth2/token" })); await signOut(); await p.wait(500);
    ok(await cleared(), "offline: the local tokens are cleared anyway");
    ok(/Signed out here\. Dropbox could not be reached to revoke access/.test(await toasts()), "… and a non-blocking notice says how to revoke it in Dropbox");
    ok(!dbxSrv.hits.slice(hStart).some(h => /delete|upload|create_folder/.test(h)) && dbx.files.size === files0 && dbx.files.has("/trellis sync/keep.json"), "no file in Dropbox was touched (no delete or upload request)");
  }, { clock: false });

  /* W13E-05 E4 */
  await T("W13E-05", async ({ ok, open }) => {
    const p = await open();
    const ids = await p.ev(async () => {
      const me = TrellisStorage.deviceId();
      await W7D.files.putFile("attHere1", new Blob(["local bytes"], { type: "text/plain" }));
      const a = createTask({ title: "Quarterly report", status: "next" }).id, b = createTask({ title: "Holiday photos", status: "next" }).id, c = createTask({ title: "Local notes", status: "next" }).id;
      updateTask(a, { attachments: [{ id: "attAway1", name: "scan.pdf", size: 9e6, type: "application/pdf", local: "idb", device: "dev-other", deviceName: "Laptop" }] });
      updateTask(b, { attachments: [{ id: "attDbx1", name: "beach.jpg", size: 8e6, type: "image/jpeg", local: "idb", device: "dev-other", deviceName: "Phone", dbx: 1, blob: "ab" }] });
      updateTask(c, { attachments: [{ id: "attHere1", name: "notes.txt", size: 11, type: "text/plain", local: "idb", device: me }] });
      TrellisStorage.meta.patch("sync", { provider: "onedrive" });
      return { a, b, c };
    });
    const sel = 'select[data-act-change="px-sync-provider"]';
    const prov = () => p.ev(() => TrellisStorage.meta.get("sync", {}).provider);
    const modal = () => p.ev(() => { const m = document.getElementById("modalWrap"); return m && !m.hidden ? m.innerText : ""; });
    await p.go("settings/sync"); await p.wait(300);
    await p.selectOption(sel, "selfhosted-web"); await p.waitForSelector('#modalWrap [data-op="mv-go"]', { timeout: 5000 });
    let m = await modal();
    ok(/Quarterly report/.test(m) && /scan\.pdf/.test(m) && /Holiday photos/.test(m) && /beach\.jpg/.test(m) && !/notes\.txt/.test(m), "before switching to a server: the files that are neither here nor there are listed with task and file name (the local one is not)");
    ok(await prov() === "onedrive", "… and the switch waits for the answer");
    await p.click('#modalWrap [data-act="close-modal"]'); await p.wait(300);
    ok(await prov() === "onedrive" && await p.ev(s => document.querySelector(s).value, sel) === "onedrive", "Cancel leaves the old destination in place (and in the picker)");
    ok(await p.ev(() => !all().some(t => (t.attachments || []).some(a => a.missing))), "… and marks nothing");
    await p.selectOption(sel, "dropbox"); await p.waitForSelector('#modalWrap [data-op="mv-go"]', { timeout: 5000 });
    m = await modal();
    ok(/scan\.pdf/.test(m) && !/beach\.jpg/.test(m), "to Dropbox: a file already in Dropbox is not listed");
    ok(/Continue without these files/.test(m) && /Cancel/.test(m), "the choices are “Continue without these files” and Cancel");
    await p.click('#modalWrap [data-op="mv-go"]'); await p.wait(400);
    ok(await prov() === "dropbox", "Continue switches the destination");
    const recs = await p.ev(ids => [S.tasks[ids.a].attachments, S.tasks[ids.b].attachments, S.tasks[ids.c].attachments], ids);
    ok(recs[0].length === 1 && recs[0][0].id === "attAway1" && recs[0][0].name === "scan.pdf" && recs[0][0].missing === "sync-move", "the attachment record is kept and marked missing");
    ok(!recs[1][0].missing && !recs[2][0].missing && await p.ev(async () => !!(await W7D.files.getFile("attHere1"))), "the others are untouched and nothing was deleted");
    await p.ev(id => openDrawer(id), ids.a); await p.wait(400);
    ok(/scan\.pdf: File missing — it was not available when sync moved/.test(await p.ev(() => document.getElementById("drawer").innerText)), "the drawer shows “File missing — it was not available when sync moved”");
    await p.ev(() => closeDrawer && closeDrawer());
    // nothing missing → no dialog (the missing one is already marked; the Dropbox one is held there; drop it for this check)
    await p.ev(id => updateTask(id, { attachments: [] }), ids.b);
    await p.go("settings/sync"); await p.wait(300);
    await p.selectOption(sel, "onedrive"); await p.wait(500);
    ok(await prov() === "onedrive" && !(await modal()), "with nothing missing the switch happens at once, without a dialog");
    // the server address
    await p.ev(id => updateTask(id, { attachments: [{ id: "attSrv1", name: "plan.zip", size: 7e6, type: "application/zip", local: "idb", device: "dev-other", deviceName: "Desk", blob: "cd" }] }), ids.b);
    await p.ev(() => { TrellisStorage.meta.set("w5dServer", { url: "https://old.example", token: "t" }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); });
    await p.go("settings/sync"); await p.wait(300);
    const url = 'input[data-act-change="w5d-srv"][data-k="url"]';
    await p.fill(url, "https://new.example"); await p.locator(url).dispatchEvent("change");
    await p.waitForSelector('#modalWrap [data-op="mv-go"]', { timeout: 5000 });
    ok(/plan\.zip/.test(await modal()), "changing the sync server's address lists the files kept on the old server");
    await p.click('#modalWrap [data-act="close-modal"]'); await p.wait(300);
    ok(await p.ev(() => TrellisStorage.meta.get("w5dServer", {}).url) === "https://old.example", "Cancel keeps the old server address");
  });

  /* W13E-06 E5 */
  await T("W13E-06", async ({ ok, open }) => {
    const p = await open();
    // in memory only: a stored script link is already dropped on save (js/security/secrets-and-allowlists.js); this checks the rendering itself (a record from an old backup or a peer)
    await p.go("people"); await p.wait(200);
    await p.ev(() => { S.settings.people = (S.settings.people || []).concat([{ id: "pe1", name: "Eve", note: "", link: "javascript:alert(1)" }, { id: "pe2", name: "Sam", note: "", link: "sam.example/me" }, { id: "pe3", name: "Vic", note: "", link: "VBScript:x" }]); renderBody(); }); await p.wait(200);
    const pl = () => p.ev(() => [...document.querySelectorAll("#viewBody .fl-note a")].map(a => a.textContent + "=" + (a.getAttribute("href") || "")));
    const links = await pl();
    ok(links.includes("javascript:alert(1)=") && links.includes("VBScript:x="), "a person link javascript:alert(1) (and vbscript:) has no href: " + links.join(", "));
    ok(links.includes("sam.example/me=https://sam.example/me"), "a plain address still links (https:// added)");
    const mid = await p.ev(() => { const m = { id: "mod1", name: "Launch", status: "in-progress", links: [] }; S.settings.modules = (S.settings.modules || []).concat([m]); saveSettings(); return m.id; });
    await p.go("module-" + mid); await p.wait(300);
    await p.ev(id => { S.settings.modules.find(m => m.id === id).links = [{ id: "l1", title: "Evil", url: "data:text/html,<script>alert(1)</script>" }, { id: "l2", title: "File", url: "file:///etc/passwd" }, { id: "l3", title: "Spec", url: "https://spec.example/x" }]; renderBody(); }, mid); await p.wait(200);
    ok(await p.ev(id => S.settings.modules.find(m => m.id === id).links[0].url.startsWith("data:text/html"), mid), "(the module really holds the data: link)");
    const ml = await p.ev(() => [...document.querySelectorAll("#viewBody a.chip")].map(a => a.textContent.trim() + "=" + (a.getAttribute("href") || "")));
    ok(ml.includes("Evil=") && ml.includes("File=") && ml.includes("Spec=https://spec.example/x"), "a module link data:text/html,… (and file:) has no href; https stays: " + ml.join(", "));
    const att = await p.ev(() => { const t = createTask({ title: "Has a file", status: "next" }); updateTask(t.id, { attachments: [{ id: "attTxt1", name: "minutes.txt", size: 12, type: "text/plain", data: "data:text/plain;base64," + btoa("hello minute") }] }); return "attTxt1"; });
    await p.go("file-" + att); await p.waitForSelector('[data-act="fo-dl"]', { timeout: 8000 });
    ok(await p.ev(() => ![...document.querySelectorAll("[href]")].some(e => /^\s*data:/i.test(e.getAttribute("href")))), "the Files page has no data: href in the DOM");
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }), p.click('[data-act="fo-dl"]')]);
    const body = fs.readFileSync(await dl.path(), "utf8");
    ok(dl.suggestedFilename() === "minutes.txt" && body === "hello minute", "Download saves the file under its name with its bytes (" + dl.suggestedFilename() + ")");
    ok(/^blob:/.test(dl.url()) && await p.ev(() => ![...document.querySelectorAll("[href]")].some(e => /^\s*data:/i.test(e.getAttribute("href")))), "… through a blob: address, and still no data: href afterwards");
  });

  await browser.close(); dbxSrv.close();
  console.log(`${n} checks, ${fails.length} failed`); if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
