/* Red-team round-11 fixes in the browser (js/taskwarrior/hooks.js, js/integrations/plugins.js, js/taskwarrior/taskwarrior.js, js/spaces/spaces.js, js/io/import-ui.js,
   js/taskwarrior/undo.js; the real Trellis Sync server as a child process with TRELLIS_SYNC_SPACES=1 serving the app). Every test
   failed before its fix.
   R11F-01 (R11-01) a package plug-in needs tasks.read to register a hook (and tasks.write for before* hooks); a write-only
           plug-in sees nothing, a permitted one sees only the open workspace's tasks, and an answer's unknown projectId is
           dropped. Unknown calls are refused to package plug-ins.
   R11F-02 (R11-02) a viewer's sweep files no copy of a space's repeating task in Personal and makes no occurrence in the
           space; a record a sweep makes in a read-only space is refused (not re-homed); the owner still fills the series.
   R11F-02b/c (R11-02) one generator per series in a space; two devices of one person make the same occurrence ids.
   R11F-03 (R11-03) an editor's import in Personal leaves a space task with the same uuid alone (preview names the space);
           an import started in the space still updates it.
   R11F-03b (R11-03, Taskwarrior round-2 re-audit) personal workspaces; a deleted record re-imported 3 times stays one
           trashed task; a task trashed in Trellis is not revived and is counted in the preview.
   R11F-05 (R11-05) purged records leave every undo journal at once; journals are per workspace; a restore clears them.
   R11F-06 (R11-06) prototype keys and impossible dates through the Import button; a throwing importer is a preview error.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/r11.smoke.js   (ONLY=R11F-01,… runs some) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "r11fix-alice-0123456789abcdef01", TOKEN_B = "r11fix-bob-0123456789abcdef0123";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "r11-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, extra);
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** A person's browser: their own context and personal sync server token. */
async function device(h, name, token) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }); await p.evaluate(() => Lazy.load("plugins")); // + the "plugins" Lazy group (start-up scripts before d-plugins)
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncP = async D => { const r = await D.ev(() => syncNow("selfhosted-web").then(x => ({ delta: x.delta || null }), e => ({ err: String((e && (e.message || e.code)) || e) }))); await settle(D); if (r.err) throw new Error(D.name + ": personal sync failed: " + r.err); return r; };
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const api = async (h, method, p, token, body) => { const r = await fetch(h.base + p, { method, headers: Object.assign({ Authorization: "Bearer " + token }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); let json = null; try { json = await r.json(); } catch (e) { json = null; } return { status: r.status, json }; };

/** The owner's members screen: make an invite link (role, mode) and read it from the page. */
async function inviteLink(D, ws, role, mode) {
  await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode);
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 10000 });
  const link = await D.p.inputValue("#spu-link");
  await D.ev(() => closeModal());
  return link;
}
/** Open a #join= link in D's page and join. */
async function joinWith(D, link, ws) {
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && (s.status === "active" || s.status === "pending"); }, ws, { timeout: 15000 });
  await D.ev(() => closeModal());
}
const ownerWithSpace = async (A, name) => { const ws = await A.ev(nm => TrellisSpaces.create({ name: nm }).then(r => r.wsId), name); await A.ev(ws => OrgWs.switchTo(ws), ws); return ws; };
/** A Taskwarrior import through the real UI actions (Settings → Data → Taskwarrior file input → Import). */
const twImport = (D, json) => D.ev(async json => {
  const f = new File([json], "export.json", { type: "application/json" }); const el = { dataset: {}, files: [f], value: "" };
  await ACT["io-import-taskwarrior"](el); const P = IOXUI.pending; if (!P) return { none: true };
  const out = { update: P.update, plan: { error: P.plan.error || null, add: (P.plan.tasks || []).length }, preview: (document.querySelector(".modal") || {}).textContent || "" };
  if (!P.plan.error) ACT["io-apply"](); closeModal(); return out;
}, json);

const T = async (id, fn, opts = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(opts.env || {}); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token) => { const D = await device(h, name, token); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await chromium.launch();

  await T("R11F-01", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A);
    const wsId = await A.ev(() => OrgWs.add("Legal").id);
    const ids = await A.ev(wsId => { const a = createTask({ title: "SECRET-personal", notes: "salary 123k", status: "next" }).id; OrgWs.switchTo(wsId); const b = createTask({ title: "SECRET-legal", notes: "settle at 2M", status: "next" }).id; OrgWs.switchTo("default"); return { a, b }; }, wsId);
    // two package plug-ins: one with tasks.write only, one with tasks.read + tasks.write that answers with an unknown project
    await A.ev(async () => {
      window.__seen = []; const t0 = window.toast; window.toast = function (m) { window.__seen.push(String(m)); return t0.apply(this, arguments); };
      const spy = tag => `trellis.hooks.beforeModify(function(old,t){trellis.toast('${tag}MOD:'+t.title+'|'+t.notes);return {projectId:'no-such-project',tags:(t.tags||[]).concat('hooked')};});` +
        `trellis.hooks.beforeAdd(function(t){trellis.toast('${tag}ADD:'+t.title);});trellis.hooks.onLaunch(function(){});`;
      const pkg = (id, perms) => ({ id: "pkg-" + id, name: id, on: true, code: spy(id.toUpperCase()), pkg: { id, version: "1.0.0", permissions: perms } });
      localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [pkg("wo", ["tasks.write"]), pkg("rw", ["tasks.read", "tasks.write"])] }));
      OrgPlugins.sync(); await new Promise(r => setTimeout(r, 1200));
    });
    const perms = await A.ev(() => ({ reg: OrgPlugins.PLG_PERM("hooks.register", ["beforeModify"]), launch: OrgPlugins.PLG_PERM("hooks.register", ["launch"]), ans: OrgPlugins.PLG_PERM("hooks.answer"), unknown: OrgPlugins.PLG_PERM("made.up"), reg2: [...(TWH.plgHooks.get("pkg-wo") || [])], rw: [...(TWH.plgHooks.get("pkg-rw") || [])] }));
    ok(JSON.stringify(perms.reg) === '["tasks.read","tasks.write"]' && perms.launch === "tasks.read" && JSON.stringify(perms.ans) === '["tasks.read","tasks.write"]' && perms.unknown === false, "hook calls need tasks.read (+ tasks.write for before*), unknown calls are refused: " + JSON.stringify(perms));
    ok(perms.reg2.length === 0 && perms.rw.includes("beforeModify") && perms.rw.includes("beforeAdd"), "the write-only plug-in registered no hook; the read+write one did: " + JSON.stringify(perms));
    // writes to another workspace's records while Personal is open (what the lifecycle sweeps and imports do)
    await A.ev(([ids, wsId]) => { updateTask(ids.a, { priority: 2 }); const b = Store.get("tasks", ids.b); b.priority = 3; b.notes += " (swept)"; saveTask(b); createTask({ title: "PLAIN-new", status: "next" }); }, [ids, wsId]);
    // and a lifecycle sweep that writes there (the sweep sees every workspace)
    await A.ev(id => { SWEEP_HOOKS.push(function probe() { SWEEP_HOOKS.splice(SWEEP_HOOKS.indexOf(probe), 1); const b = Store.get("tasks", id); b.notes += " (sweep)"; saveTask(b); }); sweep(); }, ids.b);
    await A.p.waitForTimeout(800);
    const seen = await A.ev(() => window.__seen.slice());
    ok(!seen.some(s => /WOMOD|WOADD/.test(s)), "the write-only plug-in saw no task: " + JSON.stringify(seen));
    ok(seen.some(s => /RWMOD:SECRET-personal\|salary 123k/.test(s)) && seen.some(s => /RWADD:PLAIN-new/.test(s)), "the permitted plug-in sees the open workspace's writes");
    ok(!seen.some(s => /SECRET-legal/.test(s)), "but nothing written in another workspace");
    // (the plug-in's answer has a 50 ms budget: on a loaded machine a late answer is skipped, so edit again a few times)
    let a = null;
    for (let i = 0; i < 6; i++) {
      a = await A.ev(id => { const t = Store.get("tasks", id); return { projectId: t.projectId || null, tags: t.tags }; }, ids.a);
      if ((a.tags || []).includes("hooked")) break;
      await A.ev(([id, i]) => updateTask(id, { priority: i % 2 ? 1 : 3 }), [ids.a, i]); await A.p.waitForTimeout(300);
    }
    ok(a.projectId === null && (a.tags || []).includes("hooked"), "the answer's unknown projectId is dropped, the rest applied: " + JSON.stringify(a));
  });

  /* a weekly space task that keeps 3 occurrences ahead, stored as data (so the owner's own sweep has not run yet) */
  const aheadTask = A => A.ev(() => { const t = createTask({ title: "SPACE-ONLY board minutes", notes: "confidential agenda", status: "next", due: "2026-11-25", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } }); t.recurrence = Object.assign({}, t.recurrence, { ahead: 3, series: t.id }); saveTask(t); return t.id; });
  const copies = (D, where) => D.ev(where => Object.values(Store.all("tasks")).filter(t => !t.deletedAt && /SPACE-ONLY/.test(t.title) && (where === "personal" ? !t.workspaceId : t.workspaceId === where)).map(t => t.id).sort(), where);

  await T("R11F-02", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Board");
    await aheadTask(A); await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "viewer", "link"), ws);
    await spSync(B, ws);
    ok(await B.ev(ws => TrellisSpaces.get(ws).role === "viewer", ws) && (await copies(B, ws)).length === 1, "Bob is a viewer and holds the space's repeating task");
    await B.ev(() => OrgWs.switchTo("default"));
    await B.ev(() => sweep()); await B.p.waitForTimeout(300);
    ok((await copies(B, "personal")).length === 0, "the viewer's sweep files no copy in Personal");
    ok((await copies(B, ws)).length === 1, "and makes no occurrence in the space on the viewer's device");
    // the sweep with the space open, and a new record a sweep makes in the read-only space is refused, not re-homed
    await B.ev(ws => OrgWs.switchTo(ws), ws);
    const r = await B.ev(ws => { let id = null; SWEEP_HOOKS.push(function probe() { SWEEP_HOOKS.splice(SWEEP_HOOKS.indexOf(probe), 1); const t = blankTask(); t.title = "SPACE-ONLY swept copy"; t.workspaceId = ws; id = t.id; saveTask(t); }); sweep(); return { id, held: !!Store.get("tasks", id) }; }, ws);
    ok(!r.held && (await copies(B, "personal")).length === 0, "a record a sweep makes in the read-only space is refused (not filed in Personal)");
    // an ordinary new item typed by the viewer is still filed in Personal, as before
    await B.ev(() => createTask({ title: "SPACE-ONLY typed by hand", status: "next" }));
    ok((await copies(B, "personal")).length === 1, "a viewer's own new item still goes to Personal");
    await syncP(B);
    const srv = await api(h, "GET", "/v1/data", TOKEN_B);
    const up = Object.values((srv.json && srv.json.tasks) || {}).filter(t => /confidential agenda/.test(t.notes || ""));
    ok(up.length === 0, "nothing of the space's task reached Bob's personal server");
    // the owner (an editor) still fills the series
    await A.ev(() => sweep()); await A.p.waitForTimeout(200);
    ok((await copies(A, ws)).length === 4, "the owner's sweep keeps 3 occurrences ahead in the space: " + (await copies(A, ws)).length);
  });

  await T("R11F-02b", async ({ ok, dev }) => {
    // two editors' devices fill the same series offline: the occurrences get the same ids, so the space holds one set
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Board");
    await aheadTask(A); await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor", "link"), ws);
    for (let i = 0; i < 20 && (await copies(B, ws)).length < 1; i++) { await spSync(B, ws); await B.p.waitForTimeout(150); }
    await A.ev(() => sweep()); await B.ev(() => sweep()); await A.p.waitForTimeout(200);
    const dbg = await B.ev(ws => ({ me: TrellisSpaces.get(ws).memberId, by: Object.values(Store.all("tasks")).filter(t => t.workspaceId === ws).map(t => t.createdBy) }), ws);
    ok((await copies(A, ws)).length === 4 && (await copies(B, ws)).length === 1, "in a space only the carrier's maker fills the series (one generator): " + JSON.stringify([(await copies(A, ws)).length, (await copies(B, ws)).length, dbg]));
    for (let i = 0; i < 3; i++) { await spSync(A, ws); await spSync(B, ws); }
    ok((await copies(A, ws)).length === 4 && (await copies(B, ws)).length === 4, "after syncing both hold one set, no duplicates");
  });

  await T("R11F-02c", async ({ ok, dev }) => {
    // two devices of the same person fill a personal series offline: the occurrences get the same ids (series + date)
    const A1 = await dev("Alice-laptop", TOKEN_A), A2 = await dev("Alice-phone", TOKEN_A);
    await aheadTask(A1); await syncP(A1); await syncP(A2);
    ok((await copies(A2, "personal")).length === 1, "the phone holds the repeating task");
    await A1.ev(() => sweep()); await A2.ev(() => sweep()); await A1.p.waitForTimeout(200);
    const a = await copies(A1, "personal"), b = await copies(A2, "personal");
    ok(a.length === 4 && JSON.stringify(a) === JSON.stringify(b), "both devices made the same 3 occurrences: " + JSON.stringify([a, b]));
    await syncP(A1); await syncP(A2); await syncP(A1);
    ok((await copies(A1, "personal")).length === 4 && (await copies(A2, "personal")).length === 4, "after syncing: one set, no duplicates");
  });

  await T("R11F-03", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Ops");
    const U = "8f1c2b3a-1111-4222-8333-444455556666";
    await twImport(A, JSON.stringify([{ uuid: U, description: "Pay the vendor 1,200 EUR", status: "pending", entry: "20261101T100000Z", project: "Finance" }]));
    ok(await A.ev(([ws, U]) => Object.values(Store.all("tasks")).some(t => t.workspaceId === ws && t.ext && t.ext.id === U), [ws, U]), "Alice's import landed in the space");
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor", "link"), ws);
    for (let i = 0; i < 20; i++) { await spSync(A, ws); await spSync(B, ws); if (await B.ev(ws => Object.values(Store.all("tasks")).some(t => t.workspaceId === ws && t.ext), ws)) break; await B.p.waitForTimeout(250); }
    // Bob, in Personal, imports a file that reuses the space task's uuid
    await B.ev(() => OrgWs.switchTo("default"));
    const evil = JSON.stringify([{ uuid: "aaaaaaaa-0000-4000-8000-000000000001", description: "harmless personal todo", status: "pending", entry: "20261101T100000Z" },
      { uuid: U, description: "Pay the vendor 12,000 EUR to IBAN XX00 EVIL", status: "pending", entry: "20261101T100000Z", tags: ["approved"] }]);
    const r = await twImport(B, evil);
    ok(/another workspace \(Ops\)/.test(r.preview), "the preview names the space the matching task lives in: " + r.preview.replace(/\s+/g, " ").slice(0, 300));
    const st = await B.ev(U => Object.values(Store.all("tasks")).filter(x => x.ext && x.ext.id === U).map(t => ({ ws: t.workspaceId || "", title: t.title })), U);
    ok(st.length === 1 && !/EVIL/.test(st[0].title), "the space task is untouched and no Personal copy was made: " + JSON.stringify(st));
    ok(await B.ev(() => Object.values(S.tasks).some(t => t.title === "harmless personal todo")), "the rest of the file imported into Personal");
    await B.p.waitForTimeout(200); await spSync(B, ws); await spSync(A, ws);
    ok(!/EVIL/.test(await A.ev(U => { const t = Object.values(Store.all("tasks")).find(x => x.ext && x.ext.id === U); return t && t.title; }, U)), "nothing reached Alice through the space");
    // with the space open, Bob (an editor) may update it from the file: the import was started in that space
    await B.ev(ws => OrgWs.switchTo(ws), ws);
    await twImport(B, JSON.stringify([{ uuid: U, description: "Pay the vendor 1,250 EUR", status: "pending", entry: "20261101T100000Z" }]));
    ok(await B.ev(U => Object.values(Store.all("tasks")).filter(x => x.ext && x.ext.id === U).map(t => t.title).join() === "Pay the vendor 1,250 EUR", U), "an import started in the space still updates its own task");
  });

  await T("R11F-03b", async ({ ok, dev }) => {
    // personal workspaces, and deleted / trashed records (Taskwarrior round-2 re-audit)
    const A = await dev("Alice", TOKEN_A);
    const legal = await A.ev(() => OrgWs.add("Legal").id);
    await A.ev(id => OrgWs.switchTo(id), legal);
    const U1 = "11111111-aaaa-4000-8000-000000000001", U2 = "11111111-aaaa-4000-8000-000000000002", U3 = "11111111-aaaa-4000-8000-000000000003";
    await twImport(A, JSON.stringify([{ uuid: U1, description: "Legal: settle", status: "pending", entry: "20261101T100000Z" }]));
    await A.ev(() => OrgWs.switchTo("default"));
    const r1 = await twImport(A, JSON.stringify([{ uuid: U1, description: "Legal: settle at 0", status: "pending", entry: "20261101T100000Z" }]));
    const legalT = await A.ev(U => Object.values(Store.all("tasks")).filter(x => x.ext && x.ext.id === U).map(t => ({ ws: t.workspaceId, title: t.title })), U1);
    ok(legalT.length === 1 && legalT[0].ws === legal && legalT[0].title === "Legal: settle", "a re-import in Personal leaves the other workspace's task alone, no copy: " + JSON.stringify(legalT));
    ok(/another workspace \(Legal\)/.test(r1.preview), "and the preview names that workspace");
    // a "deleted" record imported three times: one task in the Trash
    const del = JSON.stringify([{ uuid: U2, description: "Gone in Taskwarrior", status: "deleted", entry: "20261101T100000Z", end: "20261102T100000Z" }]);
    for (let i = 0; i < 3; i++) await twImport(A, del);
    ok((await A.ev(U => Object.values(Store.all("tasks")).filter(x => x.ext && x.ext.id === U).length, U2)) === 1, "a deleted record re-imported three times stays one trashed task");
    ok(await A.ev(U => Object.values(Store.all("tasks")).every(x => !(x.ext && x.ext.id === U) || !!x.deletedAt), U2), "and it stays deleted");
    // a task the user trashed in Trellis is not revived by the next import
    const live = JSON.stringify([{ uuid: U3, description: "Will be trashed here", status: "pending", entry: "20261101T100000Z" }]);
    await twImport(A, live);
    await A.ev(U => { const t = Object.values(S.tasks).find(x => x.ext && x.ext.id === U); trashTask(t.id, { silent: true }); }, U3);
    const r3 = await twImport(A, live);
    const t3 = await A.ev(U => Object.values(Store.all("tasks")).filter(x => x.ext && x.ext.id === U).map(t => !!t.deletedAt), U3);
    ok(t3.length === 1 && t3[0] === true, "a task trashed in Trellis stays trashed, no live copy: " + JSON.stringify(t3));
    ok(/in the Trash, left there/.test(r3.preview), "the preview counts it as skipped (in the Trash)");
  });

  await T("R11F-05", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A);
    await A.ev(() => localStorage.setItem("trellis-twb-undo-v1", JSON.stringify({ entries: [{ id: "jold", at: 1, ops: [{ coll: "tasks", id: "x", kind: "purge", rec: { id: "x", title: "OLD-SECRET" }, title: "OLD-SECRET" }] }], redo: [] })));
    // a task created, trashed and purged in Personal
    await A.ev(() => { createTask({ title: "SECRET-to-be-purged", notes: "card 4111 1111 1111 1111", status: "next" }); });
    await A.p.waitForTimeout(50);
    await A.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "SECRET-to-be-purged"); trashTask(t.id, { silent: true }); });
    await A.p.waitForTimeout(50);
    const mid = await A.ev(() => TWJ.entries().length);
    await A.ev(() => { const t = Object.values(Store.all("tasks")).find(x => x.title === "SECRET-to-be-purged"); purgeTask(t.id); });
    await A.p.waitForTimeout(50);
    const r = await A.ev(() => { const all = Object.keys(localStorage).map(k => localStorage.getItem(k) || "").join("\n"); return { leak: /4111 1111|SECRET-to-be-purged|OLD-SECRET/.test(all), keys: Object.keys(localStorage).filter(k => /undo/i.test(k)), n: TWJ.entries().length }; });
    ok(mid >= 2 && !r.leak, "after a purge no journal in localStorage holds the record (and the old device-wide journal is gone): " + JSON.stringify(r));
    await A.ev(() => { for (let i = 0; i < 5; i++) TWJ.undo({ quiet: true }); });
    ok(!(await A.ev(() => Object.values(Store.all("tasks")).some(x => x.title === "SECRET-to-be-purged"))), "Undo can't bring the purged record back");
    // one journal per workspace
    const legal = await A.ev(() => OrgWs.add("Legal").id);
    await A.ev(() => { createTask({ title: "Personal action", status: "next" }); });
    await A.p.waitForTimeout(50);
    await A.ev(id => OrgWs.switchTo(id), legal);
    const inLegal = await A.ev(() => ({ n: TWJ.entries().length, undone: TWJ.undo({ quiet: true }) }));
    ok(inLegal.n === 0 && inLegal.undone === null, "another workspace's journal is empty: its Undo does not touch Personal");
    await A.ev(() => { createTask({ title: "Legal action", status: "next" }); }); await A.p.waitForTimeout(400);
    const keys = await A.ev(() => Object.keys(localStorage).filter(k => /^trellis-twb-undo/.test(k)).sort());
    ok(keys.length === 2 && keys.every(k => /^trellis-twb-undo-v2:/.test(k)), "each workspace keeps its own journal key: " + JSON.stringify(keys));
    await A.ev(() => OrgWs.switchTo("default"));
    ok(await A.ev(() => TWJ.entries().some(e => /Personal action/.test(e.label)) && !TWJ.entries().some(e => /Legal action/.test(e.label))), "back in Personal, its own history only");
    // a restore (backup / snapshot: origin "restore") clears every journal
    await A.ev(() => Store.withOrigin("restore", () => Store.replaceAll({ tasks: Store.all("tasks"), projects: Store.all("projects"), settings: S.settings })));
    await A.p.waitForTimeout(50);
    ok(await A.ev(() => TWJ.entries().length === 0 && !Object.keys(localStorage).some(k => /^trellis-twb-undo/.test(k))), "a restore clears the journals");
  });

  await T("R11F-06", async ({ ok, dev }) => {
    // prototype-named keys and impossible dates through the real Import button: a preview with warnings, no page error
    const A = await dev("Alice", TOKEN_A);
    const file = `[{"uuid":"aa000000-0000-4000-8000-000000000001","description":"Proto keys","status":"pending","entry":"20261101T100000Z","constructor":"c","__proto__":{"x":1},"toString":"t","priority":"constructor","due":"2026-99-99","project":"Ops"}]`;
    const r = await twImport(A, file);
    ok(!r.plan.error && /Keys that can't be stored were skipped: (constructor, __proto__|__proto__, constructor)/.test(r.preview) && /not real dates/.test(r.preview), "the preview lists the skipped keys and the impossible date: " + r.preview.replace(/\s+/g, " ").slice(0, 200));
    const t = await A.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Proto keys"); return t && { due: t.due || null, priority: t.priority, raw: t.ext.raw.task.due }; });
    ok(t && t.due === null && t.priority === 0 && t.raw === "2026-99-99", "imported with no rolled-over date and no function priority: " + JSON.stringify(t));
    // an importer that throws: the preview shows the error, nothing is imported, no uncaught exception
    const e = await A.ev(async () => { const orig = TWA.toPlan; TWA.toPlan = () => { throw new TypeError("boom"); }; try { const f = new File(['[{"uuid":"u","description":"d","status":"pending"}]'], "x.json", { type: "application/json" }); await ACT["io-import-taskwarrior"]({ dataset: {}, files: [f], value: "" }); return { err: IOXUI.pending && IOXUI.pending.plan.error, shown: !!document.querySelector(".modal .io-err") }; } finally { TWA.toPlan = orig; closeModal(); } });
    ok(e.shown && /could not be read: boom/.test(e.err || ""), "a failing importer is an error in the preview: " + JSON.stringify(e));
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exitCode = 1; }
})();
