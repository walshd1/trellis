/* Shared spaces in the browser (docs/P2P-MULTIUSER-PLAN.md Feature 2, steps S3 and S4; CONTRACT.md "Shared spaces";
   js/spaces/spaces.js, js/spaces/spaces-ui.js; the real Trellis Sync server as a child process with TRELLIS_SYNC_SPACES=1 serving the app).
   SPS-01 two browsers, two people (each with a personal library on their own server token): the owner creates a space and
          makes an invite link in the members screen; the other opens the #join= link (the host and the space's name are
          shown before anything is sent; the fragment is cleared), joins as an editor; both edit the space's records, the
          edits merge, and both hold the space server's records. Isolation: no space record reaches either personal server,
          no personal record reaches the space, the member token is in the vault and not in localStorage, new records carry
          the member as createdBy, and each personal sync keeps going by delta.
   SPS-02 an approve-mode invite: the joiner is pending (its token reads nothing), polls, and is let in from the owner's
          members screen; then it syncs the space.
   SPS-03 removal while connected: the owner removes a member; that member's next sync ends in the "removed" state (not an
          error), its copy stays, its token is refused.
   SPS-04 three browsers (S4): owner, editor and viewer; the owner's and the editor's edits merge and reach the viewer (whose
          sync only reads); the viewer's screen is read-only with the reason shown, a write it lets through is put back (and
          its next sync takes the server's copy, sending nothing), a task it creates lands in Personal, and the viewer token's direct writes (PUT /v1/data, delta, REST,
          comments, invites) are refused; "last edited by" maps a clock's node to a member.
   SPS-05 a commenter (S4): its screen says comments only; a comment saved the ordinary way goes through the comments
          endpoint (by = its member id) and reaches the owner (shown by name); its title edit is put back.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/spaces.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "spaces-smoke-alice-0123456789abcdef", TOKEN_B = "spaces-smoke-bob-0123456789abcdef", TOKEN_C = "spaces-smoke-carol-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "spaces-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B, TOKEN_C].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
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
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncP = async D => { const r = await D.ev(() => syncNow("selfhosted-web").then(x => ({ delta: x.delta || null }), e => ({ err: String((e && (e.message || e.code)) || e) }))); await settle(D); if (r.err) throw new Error(D.name + ": personal sync failed: " + r.err); return r; };
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const stable = v => (Array.isArray(v) ? "[" + v.map(stable).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}" : JSON.stringify(v === undefined ? null : v));
/** A device's records of workspace ws (null: those of no space). */
const recsOf = (D, ws) => D.ev(ws => { const o = {}; ["tasks", "projects", "pages"].forEach(c => { o[c] = {}; Object.keys(Store.all(c)).sort().forEach(id => { const r = JSON.parse(Store.committed(c, id) || "null"); if (!r) return; if (ws ? r.workspaceId === ws : !TrellisSpaces.isSpaceRec(r)) o[c][id] = r; }); }); return o; }, ws);
const serverData = async (h, token) => { const r = await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + token } }); return { status: r.status, json: r.status === 200 ? await r.json() : null }; };
const ids = snap => new Set(["tasks", "projects", "pages"].flatMap(c => Object.keys((snap && snap[c]) || {})).concat(Object.keys((snap && snap.tombstones) || {})));
const tokenOf = (D, ws) => D.ev(ws => TrellisVault.peek("space:" + ws), ws);

/** The owner's members screen: make an invite link (role, mode) and read it from the page. */
async function inviteLink(D, ws, role, mode) {
  await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode);
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 10000 });
  return D.p.inputValue("#spu-link");
}
/** Open a #join= link in D's page, check the preview, join. */
async function joinWith(D, link, expect) {
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  const shown = { name: await D.p.textContent("[data-spu-name]"), host: await D.p.textContent("[data-spu-host]"), hash: await D.ev(() => location.hash) };
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && (s.status === "active" || s.status === "pending"); }, expect.ws, { timeout: 15000 });
  return shown;
}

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
/** Owner A with a space and one task in it; returns the space's workspace id. */
async function ownerWithSpace(A, name) {
  await A.ev(() => { const t = createTask({ title: "A private plan", status: "next" }); saveTask(t); });
  await syncP(A);
  const ws = await A.ev(nm => TrellisSpaces.create({ name: nm }).then(r => r.wsId), name);
  await A.ev(ws => { OrgWs.switchTo(ws); const t = createTask({ title: "Shared launch plan", status: "next" }); saveTask(t); }, ws);
  await spSync(A, ws);
  return ws;
}

(async () => {
  browser = await chromium.launch();
  await T("SPS-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    await B.ev(() => { const t = createTask({ title: "B private errand", status: "next" }); saveTask(t); });
    await syncP(B);
    const ws = await ownerWithSpace(A, "Launch team");
    ok(/^sp[A-Za-z0-9_-]{22}$/.test(ws), "the space is a workspace whose id comes from the space id: " + ws);
    const made = await A.ev(ws => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Shared launch plan"); const s = TrellisSpaces.get(ws); return { ws: t.workspaceId, by: t.createdBy, me: s.memberId, entry: (S.settings.workspaces || []).some(w => w.id === ws && w.space) }; }, ws);
    ok(made.ws === ws && made.by === made.me && made.entry, "a task made in the open space workspace belongs to it, createdBy = the owner's member id, the workspace entry is marked as a space");
    const link = await inviteLink(A, ws, "editor", "link");
    ok(/#join=127\.0\.0\.1:\d+|#join=http:\/\/127\.0\.0\.1:\d+\//.test(link) && link.includes("."), "the members screen makes an invite link with the host in the fragment");
    const shown = await joinWith(B, link, { ws });
    ok(shown.name === "Launch team" && shown.host.includes("127.0.0.1"), "B's join screen showed the space's name and the server host before joining: " + JSON.stringify(shown));
    ok(!shown.hash.includes("join="), "the #join= fragment (the invite secret) was cleared from the address at once: " + shown.hash);
    const bSp = await B.ev(ws => TrellisSpaces.get(ws), ws);
    ok(bSp.status === "active" && bSp.role === "editor" && /^m[0-9a-f]{16}$/.test(bSp.memberId), "B joined as an active editor");
    const tokB = await tokenOf(B, ws);
    const lsHas = await B.ev(tok => Object.keys(localStorage).some(k => (localStorage.getItem(k) || "").includes(tok)), tokB);
    ok(/^tmem_/.test(tokB) && !lsHas, "B's member token is in the vault and in no localStorage value");
    const node = await B.ev(ws => TrellisStorage.meta.get("ws:" + ws + ":hlcNode"), ws);
    ok(/^[0-9a-z]{1,16}$/.test(node) && node !== (await B.ev(() => TrellisCrdt.node)), "B has a node of its own for the space, not its personal one");
    await spSync(B, ws);
    ok(await B.ev(() => Object.values(Store.all("tasks")).some(t => t.title === "Shared launch plan")), "B got the space's task");
    // both edit
    const tid = await A.ev(() => Object.values(Store.all("tasks")).find(t => t.title === "Shared launch plan").id);
    await A.ev(id => { const t = Store.get("tasks", id); t.title = "Shared launch plan v2"; saveTask(t); }, tid);
    await B.ev(([id, ws]) => { const t = Store.get("tasks", id); t.notes = "Bob's notes"; saveTask(t); OrgWs.switchTo(ws); const n = createTask({ title: "Bob's task in the space", status: "next" }); saveTask(n); }, [tid, ws]);
    const entryWs = await B.ev(ws => (TrellisCrdt.oplog.read()).then(es => es.filter(e => e.ws === ws).length), ws);
    ok(entryWs > 0, "B's space edits are op-log entries of the space (" + entryWs + ")");
    for (const D of [A, B, A, B]) await spSync(D, ws);
    const ra = await recsOf(A, ws), rb = await recsOf(B, ws);
    const t1 = ra.tasks[tid];
    ok(t1 && t1.title === "Shared launch plan v2" && t1.notes === "Bob's notes", "A's title and B's notes both survived");
    ok(stable(ra) === stable(rb), "A and B hold the same space records");
    const sp = await serverData(h, tokB);
    const srv = { tasks: sp.json.tasks || {}, projects: sp.json.projects || {}, pages: sp.json.pages || {} };
    ok(stable(srv) === stable(ra), "and so does the space's server");
    const bob = Object.values(ra.tasks).find(t => t.title === "Bob's task in the space");
    ok(bob && bob.createdBy === bSp.memberId && bob.workspaceId === ws, "B's new task: createdBy = B's member id, the space's workspace");
    const res = await B.ev(ws => TrellisSpaces.T.lastResult.get(ws), ws);
    ok(res && res.mode === "delta", "the space syncs by delta once it has a log epoch: " + JSON.stringify(res && { mode: res.mode, fallback: res.fallback }));
    // isolation
    const spaceIds = ids(sp.json);
    for (const [D, tok] of [[A, TOKEN_A], [B, TOKEN_B]]) {
      const r = await syncP(D);
      const pd = (await serverData(h, tok)).json; const pids = ids(pd);
      const recs = ["tasks", "projects", "pages"].flatMap(c => Object.values(pd[c] || {}));
      ok([...spaceIds].every(i => !pids.has(i)) && recs.every(r => r.workspaceId !== ws) && !recs.some(r => /Shared launch|Bob's task/.test(r.title || "")), D.name + "'s personal server holds no record of the space (only its workspace entry, which syncs among the person's own devices)");
      ok(r.delta && (r.delta.mode === "delta" || r.delta.fallback === "epoch"), D.name + "'s personal sync is unaffected by the space: " + JSON.stringify(r.delta && { mode: r.delta.mode, fallback: r.delta.fallback }));
    }
    const r2 = await syncP(A); ok(r2.delta.mode === "delta", "A's personal sync is a delta again");
    const pa = ids((await serverData(h, TOKEN_A)).json), pb = ids((await serverData(h, TOKEN_B)).json);
    ok([...pa, ...pb].every(i => !spaceIds.has(i)) && !JSON.stringify(sp.json).includes("private"), "the space's server holds nothing personal");
    ok(!(await B.ev(() => Object.values(Store.all("tasks")).some(t => t.title === "A private plan"))), "B never sees A's personal tasks");
    // exports leave the space out unless chosen
    const ex = await B.ev(() => TrellisSpaces.forExport(allWorkspacesData()).tasks.map(t => t.title));
    ok(ex.includes("B private errand") && !ex.some(t => /Shared launch|Bob's task/.test(t)), "an export leaves the space's records out by default");
    await B.ev(() => { const c = TrellisSpaces.conf(); c.exportSpaces = true; TrellisSpaces.saveConf(c); });
    ok((await B.ev(() => TrellisSpaces.forExport(allWorkspacesData()).tasks.map(t => t.title))).some(t => /Shared launch/.test(t)), "and includes it when the person chooses");
    // a local move across the boundary keeps the workspace
    const moved = await B.ev(id => { const t = Store.get("tasks", id); delete t.workspaceId; saveTask(t); return Store.get("tasks", id).workspaceId; }, tid);
    ok(moved === ws, "moving a space task out of the space is refused (it keeps its workspace)");
  });
  await T("SPS-02", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), C = await dev("Carol", TOKEN_C);
    const ws = await ownerWithSpace(A, "Approvals");
    const link = await inviteLink(A, ws, "viewer", "approve");
    await C.ev(() => { TrellisSpaces.test.noTimers = false; TrellisSpaces.test.pollMs = 300; });
    await joinWith(C, link, { ws });
    const st = await C.ev(ws => TrellisSpaces.get(ws).status, ws);
    ok(st === "pending", "an approve-mode invite: C is pending");
    ok((await serverData(h, await tokenOf(C, ws))).status === 403, "a pending member's token reads nothing");
    ok((await C.ev(ws => TrellisSpaces.sync(ws), ws)).state === "pending", "a pending space does not sync (a state, not an error)");
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector('[data-act="spu-approve"]', { timeout: 10000 });
    await A.p.click('[data-act="spu-approve"]');
    await C.p.waitForFunction(ws => TrellisSpaces.get(ws).status === "active", ws, { timeout: 10000 });
    ok((await C.ev(ws => TrellisSpaces.get(ws).role, ws)) === "viewer", "C's poll saw the approval: active viewer");
    await C.ev(() => { TrellisSpaces.test.noTimers = true; });
    await spSync(C, ws);
    ok(await C.ev(() => Object.values(Store.all("tasks")).some(t => t.title === "Shared launch plan")), "C synced the space");
  });
  await T("SPS-03", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Removal");
    const link = await inviteLink(A, ws, "editor", "link");
    await joinWith(B, link, { ws }); await spSync(B, ws);
    const bid = await B.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector(`tr[data-mid="${bid}"] [data-act="spu-remove"]`, { timeout: 10000 });
    await A.p.click(`tr[data-mid="${bid}"] [data-act="spu-remove"]`);
    await A.p.click(`tr[data-mid="${bid}"] [data-act="spu-remove"]`); // the second click confirms
    await A.p.waitForFunction(bid => !document.querySelector(`tr[data-mid="${bid}"]`), bid, { timeout: 10000 });
    ok(true, "the owner removed B from the members screen");
    await B.ev(id => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Shared launch plan"); t.title = "Bob edits after removal"; saveTask(t); });
    const r = await B.ev(ws => TrellisSpaces.sync(ws), ws);
    ok(r && r.state === "removed", "B's next sync ends in the removed state, not an error: " + JSON.stringify(r));
    const s = await B.ev(ws => TrellisSpaces.get(ws), ws);
    ok(s.status === "removed", "B's device marks the space removed");
    ok(await B.ev(() => Object.values(Store.all("tasks")).some(t => /Shared launch plan|Bob edits/.test(t.title))), "B's copy stays on the device");
    ok((await serverData(h, await tokenOf(B, ws))).status === 401, "B's token is refused");
    ok(!JSON.stringify((await serverData(h, (await A.ev(ws => TrellisVault.peek("space:" + ws), ws)))).json).includes("Bob edits after removal"), "B's edit after removal never reached the space");
  });
  await T("SPS-04", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B), C = await dev("Carol", TOKEN_C);
    const ws = await ownerWithSpace(A, "Three people");
    await joinWith(B, await inviteLink(A, ws, "editor", "link"), { ws });
    await joinWith(C, await inviteLink(A, ws, "viewer", "link"), { ws });
    for (const D of [B, C]) await spSync(D, ws);
    const tid = await A.ev(() => Object.values(Store.all("tasks")).find(t => t.title === "Shared launch plan").id);
    // owner and editor edit different fields; the viewer sees both
    await A.ev(id => { const t = Store.get("tasks", id); t.title = "Plan (owner)"; saveTask(t); }, tid);
    await B.ev(id => { const t = Store.get("tasks", id); t.notes = "Notes (editor)"; saveTask(t); }, tid);
    for (const D of [A, B, A, B, C]) await spSync(D, ws);
    const seen = await C.ev(id => { const t = Store.get("tasks", id); return { title: t.title, notes: t.notes }; }, tid);
    ok(seen.title === "Plan (owner)" && seen.notes === "Notes (editor)", "owner's and editor's edits merged; the viewer sees both: " + JSON.stringify(seen));
    const res = await C.ev(ws => TrellisSpaces.T.lastResult.get(ws), ws);
    ok(res && res.mode === "pull", "a viewer's sync only reads the space");
    // the viewer's screen: read-only, explained
    await C.ev(ws => { OrgWs.switchTo(ws); go("next"); }, ws); await C.p.waitForTimeout(300);
    const ui = await C.ev(() => ({ ro: document.body.classList.contains("sp-ro"), banner: (document.querySelector("[data-sp-banner]") || {}).textContent || "", qa: !!(document.getElementById("qa") || {}).disabled }));
    ok(ui.ro && /View only/.test(ui.banner) && ui.qa, "the viewer's screen is read-only with the reason shown: " + JSON.stringify(ui));
    const editorUi = await B.ev(ws => { OrgWs.switchTo(ws); go("next"); return new Promise(r => setTimeout(() => r({ ro: document.body.classList.contains("sp-ro"), banner: (document.querySelector("[data-sp-banner]") || {}).textContent || "" }), 300)); }, ws);
    ok(!editorUi.ro && /Shared space .* Editor/.test(editorUi.banner), "the editor's screen names the space and the role, editing on: " + JSON.stringify(editorUi));
    // a write the viewer's screen lets through is put back and never logged
    const after = await C.ev(id => { const t = Store.get("tasks", id); t.title = "Viewer was here"; saveTask(t); return Store.get("tasks", id).title; }, tid);
    ok(after === "Plan (owner)", "the viewer's edit is put back at once");
    await spSync(C, ws);
    const clean = await C.ev(([id, ws]) => TrellisCrdt.oplog.read().then(es => ({ entries: es.filter(e => e.ws === ws).length, rec: Store.committed("tasks", id) })), [tid, ws]);
    const srvT = (await serverData(h, await tokenOf(A, ws))).json.tasks[tid];
    ok(clean.entries === 0 && clean.rec === JSON.stringify(srvT), "after its next sync the viewer holds the server's copy and no entry for the space (the save's bookkeeping is dropped, never sent)");
    const made = await C.ev(ws => { const t = createTask({ title: "Viewer's own idea", status: "next" }); saveTask(t); return Store.get("tasks", t.id).workspaceId || null; }, ws);
    ok(made === null, "a task the viewer creates in the space lands in Personal");
    // the viewer token's forged direct writes are refused
    const tokC = await tokenOf(C, ws); const nodeC = await C.ev(ws => TrellisSpaces.get(ws).node, ws);
    const call = (method, p, body) => fetch(h.base + p, { method, headers: { Authorization: "Bearer " + tokC, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).then(r => r.status);
    const forged = { format: "trellis-sync", version: 1, deviceId: "c", savedAt: Date.now(), tasks: { [tid]: { v: 2, id: tid, title: "Forged by the viewer", updatedAt: Date.now() + 1000, createdAt: 1, workspaceId: ws } }, projects: {}, pages: {}, settings: {}, tombstones: {} };
    const st = { put: await call("PUT", "/v1/data", forged), delta: await call("POST", "/v1/delta", { v: 1, node: nodeC, full: [{ coll: "tasks", id: tid, rec: forged.tasks[tid] }] }), rest: await call("PATCH", "/v1/tasks/" + tid, { title: "x" }), create: await call("POST", "/v1/tasks", { title: "x" }), comment: await call("POST", `/v1/spaces/${ws.slice(2)}/comments`, { coll: "tasks", id: tid, op: "add", comment: { text: "x" } }), invite: await call("POST", `/v1/spaces/${ws.slice(2)}/invites`, { role: "viewer" }) };
    ok(Object.values(st).every(s => s === 403), "the viewer token's direct writes are all refused: " + JSON.stringify(st));
    for (const D of [A, C]) await spSync(D, ws);
    ok((await A.ev(id => Store.get("tasks", id).title, tid)) === "Plan (owner)", "nothing the viewer tried reached the others");
    // attribution: the editor's notes edit maps to the editor's name
    const by = await A.ev(id => { const t = Store.get("tasks", id); const m = TrellisSpaces.lastEditor(t); return { m, name: TrellisSpaces.memberName(m) }; }, tid);
    ok(by.name === "You" || by.name === "Bob", "last edited by maps the newest clock's node to a member: " + JSON.stringify(by));
    ok(await A.ev(ws => TrellisSpaces.get(ws).members.every(m => Array.isArray(m.nodes) && m.nodes.length), ws), "the members list carries each member's nodes");
  });
  await T("SPS-05", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), D = await dev("Dana", TOKEN_B);
    const ws = await ownerWithSpace(A, "Comments");
    await joinWith(D, await inviteLink(A, ws, "commenter", "link"), { ws }); await spSync(D, ws);
    const tid = await A.ev(() => Object.values(Store.all("tasks")).find(t => t.title === "Shared launch plan").id);
    await D.ev(ws => { OrgWs.switchTo(ws); go("next"); }, ws); await D.p.waitForTimeout(300);
    ok(/Comments only/.test(await D.ev(() => (document.querySelector("[data-sp-banner]") || {}).textContent || "")) && await D.ev(() => document.body.classList.contains("sp-co")), "the commenter's screen says comments only");
    // a comment saved the ordinary way (the task's comments) goes to the comments endpoint; a title edit is put back
    await D.ev(id => { const t = Store.get("tasks", id); t.comments = (t.comments || []).concat([{ id: "dcm1", text: "Dana's comment", at: Date.now(), by: "Dana" }]); saveTask(t); }, tid);
    await D.p.waitForFunction(id => (Store.get("tasks", id).comments || []).some(c => c.id === "dcm1" && /^m[0-9a-f]{16}$/.test(c.by)), tid, { timeout: 10000 });
    const memD = await D.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    const c1 = await D.ev(id => Store.get("tasks", id).comments.find(c => c.id === "dcm1"), tid);
    ok(c1.by === memD, "the comment went through the server: by = Dana's member id");
    const t2 = await D.ev(id => { const t = Store.get("tasks", id); t.title = "Dana renames it"; saveTask(t); return Store.get("tasks", id).title; }, tid);
    ok(t2 === "Shared launch plan", "a commenter's title edit is put back");
    await D.ev(id => { const t = Store.get("tasks", id); t.comments = t.comments.map(c => (c.id === "dcm1" ? Object.assign({}, c, { text: "Dana's comment, edited" }) : c)); saveTask(t); }, tid);
    await D.p.waitForFunction(id => (Store.get("tasks", id).comments || []).some(c => c.id === "dcm1" && c.text === "Dana's comment, edited"), tid, { timeout: 10000 });
    ok(true, "the commenter edits its own comment");
    await spSync(A, ws);
    const seen = await A.ev(id => Store.get("tasks", id).comments.find(c => c.id === "dcm1"), tid);
    ok(seen && seen.text === "Dana's comment, edited", "the owner gets the comment");
    await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    ok((await A.ev(by => TrellisSpaces.memberName(by), seen.by)) === "Dana", "and shows its author by name");
    const tokD = await tokenOf(D, ws);
    const r = await fetch(h.base + "/v1/tasks/" + tid, { method: "PATCH", headers: { Authorization: "Bearer " + tokD, "Content-Type": "application/json" }, body: JSON.stringify({ title: "x" }) });
    ok(r.status === 403, "the commenter token cannot edit a title directly");
  });
  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
