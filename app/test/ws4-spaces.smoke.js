/* WS4 spaces and people in the browser, against the real Trellis Sync server (child process, TRELLIS_SYNC_SPACES=1, serving
   the app; docs/GAP-REAUDIT-2026-12.md G9–G12; CONTRACT.md "Spaces and people (WS4)"; docs/SECURITY-MODEL.md 5b⁗).
   WS4-01 G9: the owner of a plain space with an editor turns on end-to-end encryption from the members screen (preview, then
          "Encrypt the space"); the server's files then hold none of the library's text; the editor's device notices,
          registers its key and waits; the owner lets it in by fingerprint; a task written after the switch reaches it
          sealed; the editor's plain push of an old record is refused.
   WS4-02 G11: a guest invited to one project at "intake" reads that project (not the other one), adds a task that lands in
          the project's Triage section for the owner; the guest's requests for another project's id, the space's tasks,
          its data and the delta sync are refused.
   WS4-03 G10: with sync encryption on, the member's device records its space membership sealed in the personal library
          (the server's copy holds no member token); a fresh device opening the library with the same passphrase re-joins
          the space and syncs it (with its library credential: the new token is tied to the library on the server); the old
          token then stops working.
   WS4-04 G12: two members get a Human object each in the space; the owner's person page for the editor lists the task
          assigned to the editor and the page that mentions them; a person page the editor makes first for a viewer (to pose
          as them) is not shown as that viewer on the owner's device, nor renamed or taken over by it.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/ws4-spaces.smoke.js (ONLY=WS4-02 runs one). */
"use strict";
const { browserType: chromium, until, poll } = require("./browser-lib.js");
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const APP_DIR = path.resolve(__dirname, "..");
const TOK = ["ws4-alice-0123456789abcdef", "ws4-bob-0123456789abcdef", "ws4-carol-0123456789abcdef"];
const MARK = "Wsfourmark" + crypto.randomBytes(4).toString("hex");
const PASS = "ws4 smoke passphrase for the record";
let n = 0; const fails = []; let browser;

const startServer = () => startSyncServer({ tmpPrefix: "ws4-smoke-", env: { TRELLIS_SYNC_TOKENS: TOK.join(","), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" } });
async function device(h, name, token) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const titles = (D, ws) => D.ev(ws => Object.values(Store.all("tasks")).filter(t => t.workspaceId === ws && !t.deletedAt).map(t => t.title).sort(), ws);
const nsDir = (h, spaceId) => path.join(h.dataDir, crypto.createHash("sha256").update("space:" + spaceId).digest("hex"));
const walk = d => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
const anyHas = (d, s) => walk(d).some(f => fs.readFileSync(f, "latin1").includes(s));
/** A plain space made by D (through the API the members screen uses) with one task. → wsId. */
async function plainSpace(D, name, task) {
  const ws = await D.ev(async ([name, task]) => { const r = await TrellisSpaces.create({ name }); OrgWs.switchTo(r.wsId); if (task) saveTask(createTask({ title: task, status: "next" })); return r.wsId; }, [name, task]);
  await spSync(D, ws); return ws;
}
/** An invite link of space ws made by D: body {role, mode, share?}. */
const invite = (D, ws, body) => D.ev(async ([ws, body]) => { const s = TrellisSpaces.get(ws); const r = await TrellisSpaces.api(ws, "POST", TrellisSpaces.spacePath(ws, "/invites"), body); return TrellisSpaces.linkOf(s.host, s.spaceId, r.secret); }, [ws, body]);
const join = async (D, link, ws) => { await D.ev(l => TrellisSpaces.join(l), link); await until(D.p, ws => { const s = TrellisSpaces.get(ws); return s && (s.status === "active" || s.status === "pending"); }, ws, 20000); };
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
  await T("WS4-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOK[0]), B = await dev("Bob", TOK[1]);
    const ws = await plainSpace(A, "Plain team", "Plan " + MARK);
    await join(B, await invite(A, ws, { role: "editor", mode: "link" }), ws);
    await spSync(B, ws); ok((await titles(B, ws)).includes("Plan " + MARK), "the editor reads the plain space");
    const sid = await A.ev(ws => TrellisSpaces.get(ws).spaceId, ws); const dir = nsDir(h, sid);
    ok(anyHas(dir, MARK), "before: the server holds the plain text");
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector('[data-act="spx-pv"]', { timeout: 15000 }); await A.p.click('[data-act="spx-pv"]');
    await A.p.waitForSelector('[data-act="spx-go"]', { timeout: 15000 });
    ok(/chat history/.test(await A.p.locator("[data-spx]").innerText()), "the confirm step says what the server deletes");
    await A.p.click('[data-act="spx-go"]');
    ok(await until(A.p, ws => { const s = TrellisSpaces.get(ws); return s.e2e && s.genesis; }, ws, 30000), "the space is end-to-end encrypted on the owner's device, with its genesis");
    await spSync(A, ws);
    ok(!anyHas(dir, MARK), "after: no file of the space on the server holds the library's text");
    ok(walk(dir).every(f => /space\.json$|roster\.json$|data\.json$|delta\.json$|haves\.json$|grave\.json$/.test(f)), "the space's folder holds only membership, roster and sealed sync files: " + walk(dir).map(f => path.basename(f)).join(","));
    const data = fs.readFileSync(path.join(dir, "data.json"), "utf8"); ok(/"v":4/.test(data) || /"kid"/.test(data), "the server's copy is a sealed snapshot");
    // the editor's device: refused plain, then notices, registers its key and waits
    const push = await B.ev(async ws => { const s = TrellisSpaces.get(ws); const r = await fetch(s.host + "/v1/delta", { method: "POST", headers: { Authorization: "Bearer " + TrellisVault.peek("space:" + ws), "Content-Type": "application/json" }, body: JSON.stringify({ v: 1, node: s.node }) }); return r.status; }, ws);
    ok(push === 409, "a plain delta request (an old client, or a replay) is refused: " + push);
    await B.ev(ws => TrellisSpaces.refresh(ws), ws);
    ok(await until(B.p, ws => { const s = TrellisSpaces.get(ws); return s.e2e && s.genesis; }, ws, 20000), "the editor's device switched to end-to-end on its own record");
    await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector('[data-act="spu-letin"]', { timeout: 20000 });
    ok(true, "the owner's members screen lists the editor's device as waiting, with a Let in button");
    await A.p.click('[data-act="spu-letin"]');
    ok(await until(A.p, ws => TrellisSpaces.e2eAct(ws, "members").then(d => d.members.length === 2 && !d.waiting.length), ws, 20000), "the editor's key is in the signed roster");
    await A.ev(ws => { saveTask(createTask({ title: "Sealed after switch", status: "next", workspaceId: ws })); }, ws);
    await spSync(A, ws); await spSync(B, ws); await spSync(B, ws);
    ok(await until(B.p, ws => Object.values(Store.all("tasks")).some(t => t.workspaceId === ws && t.title === "Sealed after switch"), ws, 20000), "a task written after the switch reaches the editor, sealed");
    ok(!anyHas(dir, "Sealed after switch") && !anyHas(dir, MARK), "and the server still holds nothing readable");
  });

  await T("WS4-02", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOK[0]), C = await dev("Carol", TOK[2]);
    const ws = await plainSpace(A, "Agency", null);
    const ids = await A.ev(ws => {
      const pa = createProject({ name: "Website", workspaceId: ws }); const pb = createProject({ name: "Budget", workspaceId: ws });
      saveProject(Object.assign({}, S.projects[pa.id], { sections: [{ id: "secTri", title: "Triage" }, { id: "secDo", title: "Doing" }], updatedAt: Date.now() }));
      saveTask(createTask({ title: "Homepage copy", status: "next", projectId: pa.id, workspaceId: ws })); saveTask(createTask({ title: "Salaries", status: "next", projectId: pb.id, workspaceId: ws }));
      return { pa: pa.id, pb: pb.id };
    }, ws);
    await spSync(A, ws);
    await join(C, await invite(A, ws, { role: "guest", mode: "link", share: { project: ids.pa, level: "intake" } }), ws);
    ok(await C.ev(ws => TrellisSpaces.get(ws).role, ws) === "guest", "the invitee is a guest");
    await C.ev(([ws, pid]) => TrellisSpaces.loadShare().then(U => U.openProject(ws, pid)), [ws, ids.pa]);
    await C.p.waitForSelector("[data-pgx-proj]", { timeout: 15000 });
    const txt = await C.p.locator("[data-pgx-proj]").innerText();
    ok(/Homepage copy/.test(txt) && !/Salaries/.test(txt), "the guest reads the shared project and nothing of the other");
    await C.p.fill('form[data-form="pgx-add"] input[name="title"]', "Fix the footer");
    await C.p.click('form[data-form="pgx-add"] button.primary');
    ok(await until(C.p, () => /Fix the footer/.test((document.querySelector("[data-pgx-proj]") || {}).textContent || ""), null, 15000), "the guest's intake task shows in the project");
    await spSync(A, ws);
    ok(await until(A.p, ([ws, pa]) => Object.values(Store.all("tasks")).some(t => t.workspaceId === ws && t.title === "Fix the footer" && t.projectId === pa && t.sectionId === "secTri"), [ws, ids.pa], 15000), "the owner gets it in the project's Triage section");
    const probes = await C.ev(async ([ws, pb]) => {
      const s = TrellisSpaces.get(ws); const H = { Authorization: "Bearer " + TrellisVault.peek("space:" + ws), "Content-Type": "application/json" };
      const st = async (m, p, b) => (await fetch(s.host + p, { method: m, headers: H, body: b ? JSON.stringify(b) : undefined })).status;
      const sp = "/v1/spaces/" + s.spaceId;
      return { other: await st("GET", sp + "/guest-projects/" + pb), otherAdd: await st("POST", sp + "/guest-projects/" + pb + "/intake", { title: "x" }), tasks: await st("GET", "/v1/tasks"), data: await st("GET", "/v1/data"), delta: await st("POST", "/v1/delta", { v: 1, node: s.node }), search: await st("GET", "/v1/search?q=Salaries"), shares: await st("GET", sp + "/project-shares") };
    }, [ws, ids.pb]);
    ok(probes.other === 404 && probes.otherAdd === 404, "another project's id answers 404: " + JSON.stringify(probes));
    ok([probes.tasks, probes.data, probes.delta, probes.search, probes.shares].every(x => x === 403), "the space's tasks, data, delta sync, search and share admin are refused");
  });

  await T("WS4-03", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOK[0]), B = await dev("Bob", TOK[1]);
    const ws = await plainSpace(A, "Restore team", "Restorable task");
    await join(B, await invite(A, ws, { role: "editor", mode: "link" }), ws); await spSync(B, ws);
    const pp = async (D) => { const r = await D.ev(pass => SyncEnc.withPassphrase(pass, () => syncNow("selfhosted-web")).then(() => true, e => String((e && (e.message || e.code)) || e)), PASS); if (r !== true) throw new Error(D.name + ": personal sync failed: " + r); };
    await B.ev(pass => SyncEnc.enable(pass), PASS);
    const saved = await B.ev(() => TrellisSpaces.accounts().then(a => a.save()));
    ok(saved && await B.ev(() => Object.keys(S.settings.spaceAccounts || {}).length === 1), "the member's device records its space in the personal library");
    const tok = await B.ev(ws => TrellisVault.peek("space:" + ws), ws);
    ok(!JSON.stringify(await B.ev(() => S.settings.spaceAccounts)).includes(tok), "the record holds the member token only sealed");
    await pp(B);
    ok(!walk(h.dataDir).some(f => fs.readFileSync(f, "latin1").includes(tok)), "no file on the server holds the member token in the clear");
    // a fresh device of the same library (Bob's token stands for the phrase sign-in here)
    const D = await dev("Bob restored", TOK[1]);
    await D.ev(async pass => { await SyncEnc.enable(pass, { derive: false }); }, PASS);
    await pp(D);
    ok(await until(D.p, () => Object.keys(S.settings.spaceAccounts || {}).length === 1, null, 15000), "the fresh device received the sealed record");
    const r = await D.ev(() => TrellisSpaces.accounts().then(a => a.restore()));
    ok(Array.isArray(r) && r.length === 1 && r[0].status === "active", "it re-joins the plain space: " + JSON.stringify(r));
    await spSync(D, ws);
    ok((await titles(D, ws)).includes("Restorable task"), "and syncs it");
    const old = await B.ev(async ([ws, tok]) => (await fetch(TrellisSpaces.get(ws).host + "/v1/spaces/" + TrellisSpaces.get(ws).spaceId, { headers: { Authorization: "Bearer " + tok } })).status, [ws, tok]);
    ok(old === 401, "the old token stops working (one token per member): " + old);
    const bid = await D.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    const secrets = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8"));
    const lib = crypto.createHash("sha256").update(TOK[1]).digest("hex");
    const mine = Object.values(secrets).filter(e => e && e.kind === "member" && e.memberId === bid);
    ok(mine.length === 1 && mine[0].lib === lib, "the re-joined token is tied to the member's library on the server (an organisation's removal reaches it)");
  });

  await T("WS4-04", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOK[0]), B = await dev("Bob", TOK[1]);
    const ws = await plainSpace(A, "People team", null);
    await join(B, await invite(A, ws, { role: "editor", mode: "link" }), ws); await spSync(B, ws);
    await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    const bid = await B.ev(ws => TrellisSpaces.get(ws).memberId, ws), aid = await A.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    for (const D of [A, B]) await D.ev(() => TrellisSpaces.loadCollab().then(C => C.linkAll()));
    ok(await until(A.p, aid => !!Store.get("pages", "hu-" + aid), aid, 15000) && await until(B.p, bid => !!Store.get("pages", "hu-" + bid), bid, 15000), "each member's device makes its own person object");
    await spSync(B, ws); await spSync(A, ws); await spSync(B, ws);
    ok(await until(A.p, bid => { const p = Store.get("pages", "hu-" + bid); return p && p.title === "Bob" && p.memberId === bid && p.typeId; }, bid, 15000), "the owner sees the editor's Human object, named after the member");
    ok(await B.ev(aid => !!Store.get("pages", "hu-" + aid), aid), "and the editor the owner's");
    const html = await A.ev(([ws, bid]) => { saveTask(createTask({ title: "Review contract", status: "next", workspaceId: ws, assigneeId: bid })); AFP.create({ title: "Kickoff notes", body: "Ask @Bob about the budget", workspaceId: ws }); return TrellisPeople.headHTML(Store.get("pages", "hu-" + bid), "pages"); }, [ws, bid]);
    ok(/Assigned/.test(html) && /Review contract/.test(html), "the person page lists the task assigned to the member");
    ok(/Mentioned in/.test(html) && /Kickoff notes/.test(html), "and the page that mentions them");
    // a viewer with no device here: the owner's device writes its person page. The editor makes one first, posing as them.
    const vlink = await invite(A, ws, { role: "viewer", mode: "link" });
    const viewer = await A.ev(async l => { const j = TrellisSpaces.parseJoin(l); const r = await fetch(j.host + "/v1/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ spaceId: j.spaceId, secret: j.secret, name: "Vera", node: "vera1" }) }); return (await r.json()).memberId; }, vlink);
    await B.ev(ws => TrellisSpaces.refresh(ws), ws);
    await B.ev(([ws, vid]) => { const t = (OM.types() || []).find(x => x && x.builtin && x.id === "human"); const now = Date.now(); Store.put("pages", { id: "hu-" + vid, title: "Vera", body: "posed", parentId: null, order: 0, icon: "", cover: null, locked: false, favorite: false, createdAt: now, updatedAt: now, deletedAt: null, typeId: t && t.id, memberId: vid, workspaceId: ws }); }, [ws, viewer]);
    await spSync(B, ws); await A.ev(ws => TrellisSpaces.refresh(ws), ws); await spSync(A, ws);
    ok(await until(A.p, vid => !!Store.get("pages", "hu-" + vid), viewer, 15000), "the posed page reaches the owner's device");
    await A.ev(() => TrellisSpaces.loadCollab().then(C => C.linkAll()));
    const seen = await A.ev(([ws, vid]) => { const p = Store.get("pages", "hu-" + vid); return { genuine: TrellisPeople.genuine(ws, p), head: TrellisPeople.headHTML(p, "pages"), page: !!TrellisPeople.pageOf(ws, "Vera"), body: p.body, by: p.createdBy }; }, [ws, viewer]);
    ok(!seen.genuine && seen.head === "" && !seen.page, "the owner's device does not show it as the viewer's person page: " + JSON.stringify(seen));
    ok(seen.body === "posed" && seen.by === bid, "and does not take it over (made by the editor, left as it is)");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
