/* Personal view state on shared tasks (conflict catalogue C68; CONTRACT.md "Choose how Trellis works", "Personal view state on
   shared tasks"; js/spaces/spaces.js vsGet / vsDivert / vsSweep, js/core/core.js VS; the real Trellis Sync server as a child
   process with TRELLIS_SYNC_SPACES=1 serving the app).
   PVO-01 two members in a plain space: A adds a shared task to My Day, focuses it, pins it and drags it above another →
          A's views (My Day, the badge counts, the pinned row, the hand-made order, the "myday" filter) show it; nothing of
          it is written to the space (no op-log entry, the space server's record has none of it); B's views show none of it;
          B's own My Day / pin do not reach A; a task made in the space with My Day set keeps it for its maker only; A's
          second device gets A's choices through A's personal sync and, once it joins the space, shows them; an unpin there
          comes back to A. The overlay (settings.memberView) is in A's personal server data and in no copy of the space.
   PVO-02 migration: values that an older version left on a space record become this member's own entries once (first
          sweep), stamped so any real edit wins; the record keeps its values; later changes go to the overlay only.
   PVO-03 clean-up: a purge (here or by another member) drops the record's entries; an entry of a space that no device of
          the person is in goes at the sweep; leaving a space with its data drops all its entries, also on the person's
          other device through the personal sync.
   PVO-04 an end-to-end encrypted space: A's My Day and pin stay A's; B sees neither; no space file names the overlay.
   PVO-05 personal records are unchanged: My Day and pin are written on the record as before, no overlay entry; the
          Choose how Trellis works screen says these choices are personal on shared tasks too.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/space-view-state.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "pvo-smoke-alice-0123456789abcdef", TOKEN_B = "pvo-smoke-bob-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pvo-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
async function device(h, name, token) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncP = async D => { await D.p.waitForTimeout(20); const r = await D.ev(() => syncNow("selfhosted-web").then(() => ({}), e => ({ err: String((e && (e.message || e.code)) || e) }))); await settle(D); if (r.err) throw new Error(D.name + ": personal sync failed: " + r.err); };
const spSync = async (D, ws) => { await D.p.waitForTimeout(20); const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const serverData = async (h, token) => { const r = await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + token } }); return r.status === 200 ? r.json() : null; };
const tokenOf = (D, ws) => D.ev(ws => TrellisVault.peek("space:" + ws), ws);
const idOf = (D, title) => D.ev(t => (Object.values(Store.all("tasks")).find(x => x.title === t) || {}).id, title);
/** What D shows of task id: the view-state fields through VS, the raw record, the overlay entries and the open lists. */
const view = (D, id) => D.ev(async id => {
  await new Promise(r => setTimeout(r, 30)); const t = Store.get("tasks", id); const rec = JSON.parse(Store.committed("tasks", id) || "null");
  go("myday"); render(); const inMyDay = !!document.querySelector(`#viewBody .row[data-id="${id}"]`);
  go("focus"); render(); const inFocus = !!document.querySelector(`#viewBody .focus-sec .row[data-id="${id}"], #viewBody .row[data-id="${id}"]`) && Engine.focusSections(all(), S.projects, ctx()).focus.some(x => x.id === id);
  const keys = Object.keys(S.settings.memberView || {}).filter(k => k.includes(":" + id + "|"));
  const mydayFilter = Filter.compile("myday", {}).test(t);
  return { myDay: VS(t, "myDay"), focused: !!VS(t, "focused"), pinned: !!VS(t, "pinned"), pos: VS(t, "pos"), raw: { myDay: rec.myDay, focused: rec.focused, pinned: rec.pinned, pos: rec.pos }, keys, inMyDay, inFocus, counts: counts().myday, today: today(), mydayFilter };
}, id);
async function inviteLink(D, ws, role) {
  await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 15000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', "link");
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 15000 });
  const link = await D.p.inputValue("#spu-link"); await D.ev(() => closeModal()); return link;
}
async function joinWith(D, link, ws) {
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && s.status === "active"; }, ws, { timeout: 20000 });
  await D.ev(() => { TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; });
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
/** A with a plain space and two tasks in it; → the space's workspace id. */
async function ownerWithSpace(A) {
  const ws = await A.ev(() => TrellisSpaces.create({ name: "Team" }).then(r => r.wsId));
  await A.ev(ws => { OrgWs.switchTo(ws); ["Shared one", "Shared two"].forEach(title => createTask({ title, status: "next" })); }, ws);
  await spSync(A, ws);
  return ws;
}
const wsEntries = (D, ws) => D.ev(ws => TrellisCrdt.oplog.read().then(es => es.filter(e => e.ws === ws).length), ws);

(async () => {
  browser = await chromium.launch();
  await T("PVO-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A);
    await joinWith(B, await inviteLink(A, ws, "editor"), ws); await spSync(B, ws);
    const x = await idOf(A, "Shared one"), y = await idOf(A, "Shared two");
    const before = await wsEntries(A, ws);
    // A: My Day (the drawer's toggle), Today's Focus, pin, and a hand-made order in Next
    await A.ev(([x, y]) => { ACT["myday-toggle"](null, null, { task: S.tasks[x] }); toggleFocus(x); VX.togglePin(x); go("next"); render(); }, [x, y]);
    const dragged = await A.ev(([x, y]) => VX.reorderTo(x, y, true), [x, y]);
    const a1 = await view(A, x);
    ok(a1.myDay === a1.today && a1.focused && a1.pinned && a1.inMyDay && a1.inFocus && a1.counts >= 1, "A's views show the shared task in My Day and Today's Focus, pinned, and the badge counts it: " + JSON.stringify(a1));
    ok(dragged && typeof a1.pos["r:next"] === "number" && a1.pos["r:next"] > (await A.ev(y => VS(S.tasks[y], "pos")["r:next"], y)), "A's drag put it below the other in Next (A's own ranks)");
    ok(!a1.raw.myDay && !a1.raw.focused && !a1.raw.pinned && !("r:next" in (a1.raw.pos || {})), "the record itself carries none of it: " + JSON.stringify(a1.raw));
    ok(a1.keys.length >= 4, "the choices are entries of A's overlay: " + a1.keys.join(", "));
    ok(a1.mydayFilter === true, "the myday filter word matches it for A");
    ok((await wsEntries(A, ws)) - before <= 1, "My Day, Focus and pin wrote nothing to the space (at most one entry: none of A's view state, see the server copy below)");
    // another member
    for (const D of [A, B, A]) await spSync(D, ws);
    const b1 = await view(B, x);
    ok(!b1.myDay && !b1.focused && !b1.pinned && !b1.inMyDay && !b1.inFocus && !b1.mydayFilter && b1.keys.length === 0 && !("r:next" in b1.pos), "B's views show none of A's choices: " + JSON.stringify(b1));
    const tokB = await tokenOf(B, ws); const sd = await serverData(h, tokB); const srv = JSON.stringify(sd);
    ok(sd && !srv.includes("memberView") && sd.tasks[x] && !sd.tasks[x].myDay && !sd.tasks[x].pinned && !sd.tasks[x].focused && !("r:next" in (sd.tasks[x].pos || {})), "the space server's copy has no overlay and no member's My Day / Focus / pin / rank");
    // B's own choices stay B's
    await B.ev(x => { updateTask(x, { myDay: today() }); VX.togglePin(x); }, y);
    await B.ev(x => { toggleFocus(x); }, x);
    for (const D of [B, A, B]) await spSync(D, ws);
    const a2 = await view(A, y), a2x = await view(A, x), b2 = await view(B, y), b2x = await view(B, x);
    ok(b2.myDay === b2.today && b2.pinned && b2x.focused, "B's own My Day, pin and Focus work for B");
    ok(!a2.myDay && !a2.pinned && !a2.inMyDay && a2x.focused && a2x.pinned && a2x.myDay === a2x.today, "and change nothing for A (A still has its own): " + JSON.stringify({ a2, a2x: { myDay: a2x.myDay, focused: a2x.focused, pinned: a2x.pinned } }));
    // a task made in the space with My Day set (quick add in My Day, a shared project's copy)
    const z = await A.ev(ws => createTask({ title: "Made in My Day", status: "next", myDay: today(), pinned: true, workspaceId: ws }).id, ws);
    await spSync(A, ws); await spSync(B, ws);
    const az = await view(A, z), bz = await view(B, z);
    ok(az.myDay === az.today && az.pinned && !az.raw.myDay && !az.raw.pinned && !bz.myDay && !bz.pinned, "a new space task made with My Day and pin keeps them for its maker only");
    // A's second device: through A's personal sync
    await syncP(A);
    const pd = await serverData(h, TOKEN_A); const pkeys = Object.keys((pd.settings || {}).memberView || {});
    ok(pkeys.some(k => k.startsWith(ws + ":" + x + "|")) && !Object.keys(pd.tasks || {}).includes(x), "A's personal server data holds A's overlay (and no space record)");
    await syncP(B); const pdB2 = await serverData(h, TOKEN_B); const bmv = JSON.stringify((pdB2.settings || {}).memberView || {});
    ok(!bmv.includes(":" + x + "|myDay") && !bmv.includes(":" + x + "|pinned") && bmv.includes(":" + y + "|pinned"), "B's personal data holds B's own entries and none of A's");
    const A2 = await dev("Alice phone", TOKEN_A);
    await syncP(A2);
    const a2keys = await A2.ev(() => Object.keys(S.settings.memberView || {}));
    ok(a2keys.includes(ws + ":" + x + "|myDay") && a2keys.includes(ws + ":" + x + "|pinned"), "A's second device got A's overlay through A's personal sync: " + a2keys.length + " entries");
    await joinWith(A2, await inviteLink(A, ws, "editor"), ws); await spSync(A2, ws); await A2.ev(ws => OrgWs.switchTo(ws), ws);
    const p2 = await view(A2, x);
    ok(p2.myDay === p2.today && p2.pinned && p2.focused && p2.inMyDay, "once it joins the space it shows A's My Day, Focus and pin on the shared task: " + JSON.stringify(p2));
    await A2.ev(x => VX.togglePin(x), x); await syncP(A2); await syncP(A);
    const dbg = { a: await A.ev(() => JSON.stringify(Object.entries(S.settings.memberView || {}).filter(([k]) => k.endsWith("|pinned")))), a2: await A2.ev(() => JSON.stringify(Object.entries(S.settings.memberView || {}).filter(([k]) => k.endsWith("|pinned")))), tA: await A.ev(() => JSON.stringify((TrellisStorage.meta.get("settingsTombstones", {}) || {}).memberView || null)), tA2: await A2.ev(() => JSON.stringify((TrellisStorage.meta.get("settingsTombstones", {}) || {}).memberView || null)) };
    ok(!(await view(A, x)).pinned, "an unpin on the second device comes back to A's first device: " + JSON.stringify(dbg));
  });

  await T("PVO-02", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A);
    const ws = await ownerWithSpace(A); const x = await idOf(A, "Shared one");
    // what an older version left on the record (written as a migration: not a local edit), then the first sweep, in one go
    const r = await A.ev(x => {
      const t = Store.get("tasks", x); Store.withOrigin("migrate", () => { Object.assign(t, { myDay: today(), focused: true, focusOrder: 5, pinned: true, pos: Object.assign({}, t.pos, { "r:next": 2, v1: 7 }) }); Store.put("tasks", t, { touch: false }); });
      delete S.settings.memberView; TrellisStorage.meta.set("vsMig", false);
      const pre = { myDay: VS(t, "myDay"), pinned: VS(t, "pinned") };
      sweep();
      const mv = S.settings.memberView || {}; const g = k => mv[t.workspaceId + ":" + x + "|" + k];
      const m = { myDay: g("myDay"), focused: g("focused"), order: g("focusOrder"), pinned: g("pinned"), pos: g("pos"), flag: TrellisStorage.meta.get("vsMig") };
      go("myday"); render(); const inMyDay = !!document.querySelector(`#viewBody .row[data-id="${x}"]`);
      const rec = JSON.parse(Store.committed("tasks", x));
      const seen = { myDay: VS(t, "myDay"), pinned: VS(t, "pinned"), focused: VS(t, "focused"), rank: VS(t, "pos")["r:next"], inMyDay, raw: [rec.myDay, rec.pinned, rec.focused, rec.pos] };
      VX.togglePin(x); sweep();
      const rec2 = JSON.parse(Store.committed("tasks", x));
      return { pre, m, seen, after: { pinned: VS(t, "pinned"), raw: rec2.pinned }, today: today() };
    }, x);
    ok(!r.pre.myDay && !r.pre.pinned, "before the migration a space record's own fields are not read as this member's");
    const m = r.m;
    ok(m.myDay && m.myDay.updatedAt === 1 && m.focused && m.focused.v === true && m.order.v === 5 && m.pinned.v === true && m.pos.v["r:next"] === 2 && !("v1" in m.pos.v) && m.flag === true, "the first sweep copied this member's values into the overlay, stamped 1 (project view ranks stay on the record): " + JSON.stringify(m));
    const v = r.seen;
    ok(v.myDay === r.today && v.pinned && v.focused && v.rank === 2 && v.inMyDay && v.raw[0] === r.today && v.raw[1] === true && v.raw[3]["r:next"] === 2 && v.raw[3].v1 === 7, "nothing is lost: A's views show them; the record keeps its values for older clients: " + JSON.stringify(v));
    ok(!r.after.pinned && r.after.raw === true, "a later unpin goes to the overlay only and the migration does not run again");
  });

  await T("PVO-03", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A);
    await joinWith(B, await inviteLink(A, ws, "editor"), ws); await spSync(B, ws);
    const x = await idOf(A, "Shared one"), y = await idOf(A, "Shared two");
    await A.ev(([x, y]) => { [x, y].forEach(id => { updateTask(id, { myDay: today() }); VX.togglePin(id); }); const z = createTask({ title: "Third", status: "next", workspaceId: OrgWs.active() }); updateTask(z.id, { myDay: today() }); }, [x, y]);
    const z = await idOf(A, "Third"); await spSync(A, ws); await spSync(B, ws);
    const keys = id => A.ev(id => new Promise(r => setTimeout(r, 30)).then(() => Object.keys(S.settings.memberView || {}).filter(k => k.includes(":" + id + "|"))), id);
    ok((await keys(x)).length === 2 && (await keys(y)).length === 2, "A has entries for both tasks");
    await A.ev(x => purgeTask(x), x);
    ok((await keys(x)).length === 0 && (await keys(y)).length === 2, "purging a task here drops its entries only");
    await B.ev(z => purgeTask(z), z); await spSync(B, ws); await spSync(A, ws);
    ok(!(await A.ev(z => !!Store.get("tasks", z), z)) && (await keys(z)).length === 0, "a purge by another member drops A's entries when it arrives");
    await A.ev(() => { S.settings.memberView["spAAAAAAAAAAAAAAAAAAAAAA:t1|myDay"] = { v: "2026-01-01", updatedAt: 5 }; sweep(); });
    ok(!(await A.ev(() => Object.keys(S.settings.memberView).some(k => k.startsWith("spAAAA")))), "an entry of a space no device of the person is in goes at the sweep");
    await syncP(A);
    const A2 = await dev("Alice phone", TOKEN_A); await syncP(A2);
    ok((await A2.ev(ws => Object.keys(S.settings.memberView || {}).filter(k => k.startsWith(ws + ":")).length, ws)) >= 2, "A's other device holds the entries of the space");
    await A.ev(ws => TrellisSpaces.forget(ws, { removeData: true }), ws);
    ok((await A.ev(ws => new Promise(r => setTimeout(r, 30)).then(() => Object.keys(S.settings.memberView || {}).filter(k => k.startsWith(ws + ":")).length), ws)) === 0, "leaving the space with its data drops every entry of it");
    await syncP(A); await syncP(A2);
    ok((await A2.ev(ws => Object.keys(S.settings.memberView || {}).filter(k => k.startsWith(ws + ":")).length, ws)) === 0, "and the person's other device drops them through the personal sync");
  });

  await T("PVO-04", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    await A.ev(() => TrellisSpaces.loadUI().then(U => U.open(null)));
    await A.p.waitForSelector('form[data-form="spu-create"]', { timeout: 15000 });
    await A.p.fill('form[data-form="spu-create"] input[name="name"]', "Sealed");
    await A.p.check('form[data-form="spu-create"] input[name="e2e"]');
    await A.p.click('form[data-form="spu-create"] button.primary');
    await A.p.waitForFunction(() => TrellisSpaces.list().some(s => s.e2e && s.genesis), null, { timeout: 20000 });
    const ws = await A.ev(() => TrellisSpaces.list().find(s => s.e2e).wsId);
    await A.ev(ws => { closeModal(); OrgWs.switchTo(ws); createTask({ title: "Sealed plan", status: "next" }); }, ws);
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor"), ws); await spSync(B, ws);
    const x = await idOf(A, "Sealed plan");
    ok(!!(await idOf(B, "Sealed plan")), "B reads the end-to-end encrypted space");
    await A.ev(x => { updateTask(x, { myDay: today() }); VX.togglePin(x); }, x);
    for (const D of [A, B]) await spSync(D, ws);
    const a = await view(A, x), b = await view(B, x);
    ok(a.myDay === a.today && a.pinned && a.inMyDay && !a.raw.myDay && !a.raw.pinned, "A's My Day and pin are A's own");
    ok(!b.myDay && !b.pinned && !b.inMyDay && !b.raw.myDay && !b.raw.pinned, "B sees neither (the sealed record carries neither)");
    const s = await A.ev(ws => TrellisSpaces.get(ws).spaceId, ws);
    const ns = require("crypto").createHash("sha256").update("space:" + s).digest("hex"); const d = path.join(h.dataDir, ns);
    ok(fs.readdirSync(d).every(f => !fs.statSync(path.join(d, f)).isFile() || !fs.readFileSync(path.join(d, f), "utf8").includes("memberView")), "no file of the space names the overlay");
  });

  await T("PVO-05", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A);
    await A.ev(() => TrellisSpaces.create({ name: "Team" }));
    const r = await A.ev(() => { const t = createTask({ title: "Mine", status: "next" }); updateTask(t.id, { myDay: today() }); VX.togglePin(t.id); toggleFocus(t.id); const rec = JSON.parse(Store.committed("tasks", t.id)); return { rec: { myDay: rec.myDay, pinned: rec.pinned, focused: rec.focused }, vs: [VS(t, "myDay"), VS(t, "pinned"), VS(t, "focused")], keys: Object.keys(S.settings.memberView || {}).filter(k => k.includes(":" + t.id + "|")).length, today: today() }; });
    ok(r.rec.myDay === r.today && r.rec.pinned === true && r.rec.focused === true && r.vs[0] === r.today && r.vs[1] && r.vs[2] && r.keys === 0, "a personal task keeps My Day, pin and Focus on its record, as before: " + JSON.stringify(r));
    await A.ev(() => go("settings/choices"));
    await A.p.waitForFunction(() => document.querySelectorAll(".cho-row").length > 40, null, { timeout: 10000 });
    const txt = await A.ev(() => ["C14", "C15", "C48", "C48b"].map(id => (document.querySelector(`.cho-row[data-cho="${id}"]`) || {}).textContent || ""));
    ok(txt.every(t => /Yours alone, also on shared tasks/.test(t)), "the My Day, order and pin rows say they are personal on shared tasks too");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
