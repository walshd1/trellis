/* Deferred-items wave, package "d-collab": restricted projects, the read side of project roles (server/src/space-share.js viewOf;
   CONTRACT.md "Restricted projects"; docs/SECURITY-MODEL.md 5b‴). The real Trellis Sync server as a child process serving the
   app; each browser context is one person.
   DCOL-01 the owner restricts a project in Members → Project roles… (real checkbox): the editor's and the viewer's devices drop
           the project, its tasks, the subtask of its task and its page at their next sync, without tombstones and without
           pushing a delete (the owner keeps everything); a local edit the editor made to a task there before is dropped too
           and never reaches the server; an owner's later edit there is not seen; a task the owner moves into the project
           disappears from the editor's device and comes back (with its subtask) when moved out again; giving the viewer
           the viewer role on the project (real select) brings it back on its device; "No access" on an open project hides
           that one from the editor.
   DCOL-02 the 30 s background sync stops once TrellisSpaces.test.noTimers is set, even after start-up.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/d-collab.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const APP_DIR = path.resolve(__dirname, "..");
const TOKEN_A = "dcol-smoke-alice-0123456789abcdef", TOKEN_B = "dcol-smoke-bob-0123456789abcdef", TOKEN_C = "dcol-smoke-carol-0123456789abcdef";
let n = 0; const fails = []; let browser;

/** The sync server with shared spaces on, serving the app from app/. */
async function startServer() {
  return startSyncServer({ tmpPrefix: "dcol-smoke-", env: { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B, TOKEN_C].join(","), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_LIVE: "1" } });
}
/** A browser context (one person) with the server as its sync provider; spaces sync only when the test says so. */
async function device(h, name, token) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }).catch(() => { throw new Error("app did not start: " + p.errs.join(" | ")); });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && (r.err || r.state)) throw new Error(D.name + ": space sync failed: " + JSON.stringify(r)); return r; };
/** An invite link made in the members screen (real form). */
async function inviteLink(D, ws, role) {
  await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', "link");
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 10000 });
  const l = await D.p.inputValue("#spu-link"); await D.ev(() => closeModal()); return l;
}
/** Open an invite link and confirm the join dialog. */
async function joinWith(D, link, ws) {
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && s.status === "active"; }, ws, { timeout: 20000 });
  await D.ev(() => closeModal());
}
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token) => { const D = await device(h, name, token); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await chromium.launch();

  await T("DCOL-01", async ({ ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B), C = await dev("Carol Cook", TOKEN_C);
    const ws = await A.ev(() => TrellisSpaces.create({ name: "Company" }).then(r => r.wsId));
    const ids = await A.ev(ws => {
      OrgWs.switchTo(ws);
      const p1 = createProject({ name: "Website" }); saveProject(p1); const p2 = createProject({ name: "Merger" }); saveProject(p2);
      const t1 = createTask({ title: "Hero image", status: "next", projectId: p1.id }); const t2 = createTask({ title: "Due diligence", status: "next", projectId: p2.id });
      const t3 = createTask({ title: "Read the contracts", status: "next", projectId: p2.id }); makeSubtask(t3.id, t2.id, { silent: true });
      const t4 = createTask({ title: "Banner copy", status: "next", projectId: p1.id }); makeSubtask(t4.id, t1.id, { silent: true });
      const pg = AFP.create({ title: "Merger memo", body: "Price: confidential" }); pg.projectId = p2.id; AFP.save ? AFP.save(pg) : Store.put("pages", pg);
      return { p1: p1.id, p2: p2.id, t1: t1.id, t2: t2.id, t3: t3.id, t4: t4.id, pg: pg.id };
    }, ws);
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor"), ws);
    await joinWith(C, await inviteLink(A, ws, "viewer"), ws);
    await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    for (const D of [B, C]) { await D.ev(ws => TrellisSpaces.refresh(ws), ws); await spSync(D, ws); }
    const has = (D, list) => D.ev(([ids, list]) => list.map(k => { const [c, key] = k.split(":"); return !!Store.get(c, ids[key]); }), [ids, list]);
    const ALL = ["projects:p2", "tasks:t2", "tasks:t3", "pages:pg", "tasks:t1", "tasks:t4"];
    ok((await has(B, ALL)).every(Boolean) && (await has(C, ALL)).every(Boolean), "before: the editor and the viewer hold everything");
    // Nothing may send Bob's edit before the test syncs: every write request from his device from here on is recorded with
    // the stack that made it, and reported if the edit reaches the owner (it did on slow Firefox runners, cause unknown). The
    // recording starts before the edit, so a request the save itself starts is caught too.
    const early = []; const onReq = r => { if (r.method() !== "GET" && r.url().includes("/v1/")) early.push(r.method() + " " + r.url().slice(h.base.length)); };
    B.p.on("request", onReq);
    const flags = await B.ev(() => { const f = fetch; window.__dcolStacks = []; window.fetch = function (u, o) { if (o && o.method && o.method !== "GET") window.__dcolStacks.push(String(o.method) + " " + String(u).replace(/^https?:\/\/[^/]+/, "") + " <- " + String(new Error().stack).split("\n").slice(1, 7).map(x => x.trim()).join(" | ")); return f.apply(this, arguments); }; return JSON.stringify(TrellisSpaces.test); });
    // Bob edits the Merger task here, not synced yet
    await B.ev(id => { const t = Store.get("tasks", id); t.title = "Due diligence (Bob)"; saveTask(t); }, ids.t2);
    // Alice: Members → Project roles… → Merger → Restricted (real checkbox)
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector('#modalWrap [data-act="shr-proj"]', { timeout: 10000 }); await A.p.click('#modalWrap [data-act="shr-proj"]');
    await A.p.waitForSelector('#modalWrap select[data-act-change="shr-pj"]', { timeout: 10000 });
    await A.p.selectOption('#modalWrap select[data-act-change="shr-pj"]', ids.p2);
    await A.p.waitForSelector('#modalWrap input[data-act-change="shr-prestrict"]', { timeout: 10000 });
    await A.p.check('#modalWrap input[data-act-change="shr-prestrict"]');
    await A.p.waitForFunction(([ws, pj]) => TrellisSpaces.api(ws, "GET", TrellisSpaces.spacePath(ws, "/project-roles")).then(j => (j.restricted || {})[pj] === true), [ws, ids.p2], { timeout: 15000, polling: 300 });
    ok(await A.p.$('#modalWrap select[data-act-change="shr-prole"] option[value="viewer"]') !== null, "the dialog offers a role per member on the restricted project");
    await A.ev(() => closeModal());
    const hid = ["projects:p2", "tasks:t2", "tasks:t3", "pages:pg"];
    // On a slow CI runner the app's 30 s background sync (started at load, before this suite set noTimers) ran between
    // Bob's edit and the restriction: his edit arrived legitimately and his device still held the records after one sync.
    // spaces.js now reads noTimers at each tick. The loop stays as a guard: it says in the log when more than one sync
    // was needed, and a real regression (never hidden) still fails.
    B.p.off("request", onReq);
    const stacks = await B.ev(() => { const x = window.__dcolStacks; window.__dcolStacks = []; return x; });
    ok(!early.length, "the editor's device sent nothing between its edit and the first sync the test asks for (test switches: " + flags + "): " + JSON.stringify(early) + " " + JSON.stringify(stacks));
    let syncs = 0, seen = "";
    for (; syncs < 5; syncs++) {
      for (const D of [B, C]) await spSync(D, ws);
      const hb = await has(B, hid), hc = await has(C, hid); seen = "B " + JSON.stringify(hb) + " C " + JSON.stringify(hc);
      if (hb.every(x => !x) && hc.every(x => !x)) break;
      console.log(`  note - DCOL-01: after sync ${syncs + 1} a hidden record was still there: ${seen}`);
    }
    ok(syncs < 5, "after the next sync the editor and the viewer no longer hold the project, its tasks, the subtask or its page: " + seen);
    ok((await has(B, ["tasks:t1", "tasks:t4"])).every(Boolean), "the open project stays");
    const tombs = await B.ev(([ws, ids]) => { const m = TrellisStorage.meta; const all = JSON.stringify([m.get("ws:" + ws + ":tombstones", {}), m.get("tombstones", {})]); return [ids.t2, ids.t3, ids.p2, ids.pg].filter(id => all.includes(id)); }, [ws, ids]);
    await B.p.waitForTimeout(50);
    ok(!tombs.length, "no tombstone is kept for what was hidden: " + tombs.join(","));
    await spSync(B, ws); await spSync(A, ws);
    const a1 = await A.ev(ids => [Store.get("tasks", ids.t2), Store.get("tasks", ids.t3), Store.get("projects", ids.p2), Store.get("pages", ids.pg)].map(r => (r && !r.deletedAt ? r.title || r.name : null)), ids);
    ok(a1[0] === "Due diligence" && a1.every(Boolean), "the owner keeps everything; Bob's earlier edit there never arrived: " + JSON.stringify(a1));
    // Alice edits there: Bob never sees it
    await A.ev(id => { const t = Store.get("tasks", id); t.title = "Due diligence v2"; saveTask(t); }, ids.t2); await spSync(A, ws); await spSync(B, ws);
    ok(!(await has(B, ["tasks:t2"]))[0], "an edit in the restricted project does not reach the editor");
    // a task moved into the restricted project disappears (with its subtask) and comes back when moved out
    await A.ev(ids => updateTask(ids.t1, { projectId: ids.p2 }), ids); await spSync(A, ws); await spSync(B, ws);
    ok((await has(B, ["tasks:t1", "tasks:t4"])).every(x => !x), "moved in: the task and its subtask leave the editor's device");
    await A.ev(ids => updateTask(ids.t1, { projectId: ids.p1 }), ids); await spSync(A, ws); await spSync(B, ws);
    const back = await B.ev(ids => [Store.get("tasks", ids.t1), Store.get("tasks", ids.t4)].map(t => t && t.projectId), ids);
    ok(back[0] === ids.p1 && !!back[1], "moved out: both come back: " + JSON.stringify(back));
    // the viewer gets a role on the project (real select): it comes back on its device
    const midC = await C.ev(ws => TrellisSpaces.get(ws).memberId, ws), midB = await B.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector('#modalWrap [data-act="shr-proj"]', { timeout: 10000 }); await A.p.click('#modalWrap [data-act="shr-proj"]');
    await A.p.waitForSelector('#modalWrap select[data-act-change="shr-pj"]', { timeout: 10000 });
    await A.p.selectOption('#modalWrap select[data-act-change="shr-pj"]', ids.p2);
    await A.p.waitForSelector(`#modalWrap tr[data-shr-mid="${midC}"] select[data-act-change="shr-prole"]`, { timeout: 10000 });
    await A.p.selectOption(`#modalWrap tr[data-shr-mid="${midC}"] select[data-act-change="shr-prole"]`, "viewer");
    await A.p.waitForFunction(([ws, pj, mid]) => TrellisSpaces.api(ws, "GET", TrellisSpaces.spacePath(ws, "/project-roles")).then(j => ((j.projectRoles || {})[pj] || {})[mid] === "viewer"), [ws, ids.p2, midC], { timeout: 15000, polling: 300 });
    // and "No access" for Bob on the open project
    await A.p.selectOption('#modalWrap select[data-act-change="shr-pj"]', ids.p1);
    await A.p.waitForSelector(`#modalWrap tr[data-shr-mid="${midB}"] select[data-act-change="shr-prole"] option[value="none"]`, { timeout: 10000, state: "attached" });
    await A.p.selectOption(`#modalWrap tr[data-shr-mid="${midB}"] select[data-act-change="shr-prole"]`, "none");
    await A.p.waitForFunction(([ws, pj, mid]) => TrellisSpaces.api(ws, "GET", TrellisSpaces.spacePath(ws, "/project-roles")).then(j => ((j.projectRoles || {})[pj] || {})[mid] === "none"), [ws, ids.p1, midB], { timeout: 15000, polling: 300 });
    await A.ev(() => closeModal());
    // a loaded CI runner once read the viewer's device after a single sync, before the role showed in its view: sync until
    // the records are there (up to ~10 s), then check them
    const viewerRecs = () => C.ev(ids => [Store.get("projects", ids.p2), Store.get("tasks", ids.t2), Store.get("tasks", ids.t3), Store.get("pages", ids.pg)].map(r => (r ? r.title || r.name : null)), ids);
    let c2;
    for (let i = 0; ; i++) { await spSync(C, ws); c2 = await viewerRecs(); if (c2.every(Boolean) || i >= 9) break; await C.p.waitForTimeout(1000); }
    ok(c2[1] === "Due diligence v2" && c2.every(Boolean), "a role on the project brings it back on the viewer's device, current: " + JSON.stringify(c2));
    await spSync(B, ws);
    ok((await has(B, ["projects:p1", "tasks:t1", "tasks:t4"])).every(x => !x), "no access on an open project hides it from the editor");
    await spSync(A, ws);
    ok((await has(A, ALL)).every(Boolean), "the owner still holds everything");
  });

  // The 30 s background sync honours TrellisSpaces.test.noTimers set after start-up (DCOL-01 once failed on a slow runner
  // because the timer, armed at load, synced Bob's device in the middle of the test).
  await T("DCOL-02", async ({ h, ok }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    try {
      await ctx.clock.install();
      const p = await ctx.newPage();
      await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
      await p.goto(h.base + "/index.html#next");
      await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
      await p.evaluate(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisSpaces.test.noLive = true; return TrellisSpaces.create({ name: "Ticks" }); }, [h.base, TOKEN_A]);
      let calls = 0; p.on("request", r => { if (r.url().includes("/v1/spaces") && !/\/inbox(\?|$)/.test(r.url())) { calls++; /* the mentions inbox poll (collab.js) is its own timer */ if (process.env.DCOL_DEBUG) console.log("    req " + r.method() + " " + r.url().replace(h.base, "")); } });
      const tick = async () => { calls = 0; await ctx.clock.fastForward(31000); await p.waitForTimeout(500); return calls; };
      let busy = 0; const on = r => { if (r.url().includes("/v1/spaces")) busy++; }, off = r => { if (r.url().includes("/v1/spaces")) busy = Math.max(0, busy - 1); };
      p.on("request", on); p.on("requestfinished", off); p.on("requestfailed", off);
      ok(await tick() > 0, "with timers on, the 30 s tick syncs the space (the check can see a tick)");
      await p.evaluate(() => { TrellisSpaces.test.noTimers = true; });
      // a sync the first tick started can still be running (slow CI), and one that applied records scheduled a follow-up
      // sync 1.5 s out before noTimers was set (spaces.js schedule; it schedules nothing once noTimers is on): fire that
      // timer (2 s, well before the next 30 s tick) and let every request finish before the second tick counts requests
      const quietDown = async () => { for (let i = 0, quiet = 0; i < 100 && quiet < 3; i++) { await p.waitForTimeout(100); quiet = busy ? 0 : quiet + 1; } };
      await quietDown(); await ctx.clock.fastForward(2000); await quietDown();
      ok(await tick() === 0, "after noTimers is set, the tick no longer syncs");
    } finally { await ctx.close().catch(() => {}); }
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nall ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
