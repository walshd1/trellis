/* Round-10 package "collab": sharing, roles and account gaps (FULL-ANYTYPE, FULL-APPFLOWY, FULL-AFFINE, FULL-PLANE,
   FULL-MINDWTR round 10). The real Trellis Sync server as a child process serving the app; several browser contexts are
   several people (or devices).
   R10C-01 recovery phrase on a fresh device (Anytype bug 2): A turns encryption on with a generated phrase and syncs; B (a
           new browser, same server) syncs, Settings → Sync shows the location as encrypted with "Use your recovery
           phrase"; typing the 12 words turns encryption on there and restores A's page.
   R10C-02 per-page sharing with a guest (AppFlowy 128/129, AFFiNE 172, Plane gap 9): the owner's page Share dialog → People
           with access → "Invite a guest to this page" (Can comment); the guest joins with the link: no workspace for the space,
           its token reads no data; "Shared with me" lists the page; it opens read-only with a comment box and no Edit; the
           comment reaches the owner; the owner raises the share to Can edit in the dialog; the guest edits the text and the
           owner gets it; a second page stays hidden; removing the share removes it from the list.
   R10C-03 project roles (Plane gap 2): the owner opens Members → Project roles…, makes a viewer an editor on one project
           (real selects); the viewer's edit of a task there reaches the owner, its edit of another project's task is put
           back and never reaches the server; an editor made a viewer on a project cannot change its tasks (put back), the
           server refuses its push anyway (scope_forbidden).
   R10C-04 custom address for a published page (AppFlowy 130): publish, type an address in the Share dialog, Save; the page
           opens at /p/<address> (and at its random link); a taken address is refused with a message; a bad one too.
   R10C-05 chat Markdown and attachments (Anytype gap 7): Alice writes **bold**, `code`, a link and a list and attaches a file
           (real file input); Bob sees the formatting (no raw markup, no HTML from the text), the file chip and downloads it;
           a <script> typed in a message stays text.
   R10C-06 app lock with a passkey (Mindwtr 302; a Chromium virtual platform authenticator over http://localhost): after a PIN,
           Settings → App lock → "Add a passkey" (current PIN typed); the record holds the public key, no secret; after a
           reload the lock screen's "Use passkey" opens it; with user verification failing it stays locked with a message;
           the PIN still opens it; removing the passkey hides the button.
   R10C-07 same-position live typing stress (Plane bug 3): live channel on, both people put the caret at the end of the same
           line and type different words at the same moment, several rounds (some right after a session ended, which used
           to start two sessions whose words were lined up letter by letter); every round both bodies converge with both words
           whole. The pure counterpart is test/live-text.test.js LVT-12 and LVT-13.
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); R10C-06 needs Chromium's virtual authenticator (CDP), so other
   engines print a "skip - R10C-06: needs Chromium" line for it.
   Run: node app/test/r10-collab.smoke.js (ONLY=R10C-01,… runs some) */
"use strict";
const { browserType, isChromium, skipChromiumOnly, settle: drawn, lazyIdle } = require("./browser-lib.js");
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const APP_DIR = path.resolve(__dirname, "..");
const TOKEN_A = "r10c-smoke-alice-0123456789abcdef", TOKEN_B = "r10c-smoke-bob-0123456789abcdef", TOKEN_C = "r10c-smoke-carol-0123456789abcdef";
let n = 0; const fails = []; let browser;

/** The sync server with shared spaces, the live channel and publishing on, serving the app from app/. */
async function startServer(extra = {}) {
  return startSyncServer({ tmpPrefix: "r10c-smoke-", env: Object.assign({ TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B, TOKEN_C].join(","), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_LIVE: "1" }, extra) });
}
/** A browser context (one person or device) with the server set as its sync provider. */
async function device(h, name, token, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }).catch(e => { throw new Error("app did not start: " + p.errs.join(" | ")); });
  await p.evaluate(([u, t, nm, spaces]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); if (spaces) { TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = spaces !== "live"; TrellisSpaces.test.debounceMs = 60000; } }, [h.base, token, name, opts.live ? "live" : opts.spaces !== false]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncTry = async D => { const r = await D.ev(() => syncNow("selfhosted-web").then(() => ({}), e => ({ err: String((e && (e.code || e.message)) || e) }))); await settle(D); return r; };
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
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
const tokenOf = (D, ws) => D.ev(ws => TrellisVault.peek("space:" + ws), ws);
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token, o) => { const D = await device(h, name, token, o); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await browserType.launch();

  await T("R10C-01", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A, { spaces: false });
    const pid = await A.ev(() => AFP.create({ title: "Secret plans", body: "The hidden treasure is under the oak" }).id);
    const phrase = await A.ev(() => lzJS("security/recovery-phrase").then(() => RecoveryPhrase.newPhrase()));
    await A.ev(ph => SyncEnc.enable(ph, {}).then(() => SyncEnc.withPassphrase(ph, () => syncNow("selfhosted-web"))), phrase); await settle(A);
    const B = await dev("Alice's laptop", TOKEN_A, { spaces: false });
    const r = await syncTry(B);
    ok(r.err === "needs_passphrase", "a fresh device's sync finds the location sealed: " + r.err);
    await B.ev(() => go("settings/sync")); await B.p.waitForSelector('#pxEnc [data-act="rp-open"][data-v="restore"]', { timeout: 10000 });
    const txt = await B.p.textContent("#pxEnc");
    ok(/end-to-end encrypted/.test(txt) && /Locked/.test(txt) && !(await B.p.$('#pxEnc form[data-form="px-enc-on"]')), "Settings → Sync says the location is encrypted and offers the recovery phrase instead of Turn on: " + txt.replace(/\s+/g, " ").slice(0, 140));
    await B.p.click('#pxEnc [data-act="rp-open"][data-v="restore"]'); await B.p.waitForSelector("#modalWrap .rp-in");
    await B.p.click("#modalWrap .rp-in"); await B.p.keyboard.type(phrase.split(" ").map(w => w.slice(0, 4)).join(" "));
    await B.p.click("#modalWrap button.primary");
    await B.p.waitForFunction(id => !!S.pages[id], pid, { timeout: 20000 }); await settle(B);
    const got = await B.ev(id => ({ body: S.pages[id].body, st: SyncEnc.state() }), pid);
    ok(/hidden treasure/.test(got.body) && got.st.on && got.st.unlocked && !got.st.remoteSealed, "the 12 words (first four letters each) turn encryption on and restore the page: " + JSON.stringify(got.st));
    ok(!(await B.ev(ph => JSON.stringify(localStorage).includes(ph), phrase)), "the phrase is not stored on the device");
  });

  await T("R10C-02", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), G = await dev("Gina Guest", TOKEN_C);
    const ws = await A.ev(() => TrellisSpaces.create({ name: "Design team" }).then(r => r.wsId));
    const ids = await A.ev(ws => { OrgWs.switchTo(ws); const a = AFP.create({ title: "Launch brief", body: "Goal: ship in May" }); const b = AFP.create({ title: "Salaries", body: "Confidential numbers" }); return { a: a.id, b: b.id, wsA: a.workspaceId }; }, ws);
    ok(ids.wsA === ws, "the pages are in the space");
    await spSync(A, ws);
    await A.ev(id => DXP.open("page:" + id), ids.a);
    await A.p.waitForSelector('#modalWrap form[data-form="shr-guest"]', { timeout: 15000 });
    await A.p.selectOption('#modalWrap form[data-form="shr-guest"] select[name="level"]', "comment");
    await A.p.click('#modalWrap form[data-form="shr-guest"] button');
    await A.p.waitForSelector("#shr-link", { timeout: 10000 });
    const link = await A.p.inputValue("#shr-link"); await A.ev(() => closeModal());
    ok(/#join=/.test(link), "People with access makes a guest invite link for this page");
    await joinWith(G, link, ws);
    const g = await G.ev(ws => ({ role: TrellisSpaces.get(ws).role, wsEntry: (S.settings.workspaces || []).some(w => w.id === ws) }), ws);
    ok(g.role === "guest" && !g.wsEntry, "the guest joined as a guest, with no workspace for the space: " + JSON.stringify(g));
    const tok = await tokenOf(G, ws);
    const raw = await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + tok } });
    ok(raw.status === 403, "the guest's token reads none of the space's data: " + raw.status);
    await G.ev(() => go("shared")); await G.p.waitForSelector('[data-shr-list] [data-act="shr-open"]', { timeout: 15000 });
    const rows = await G.p.$$eval('[data-shr-list] [data-act="shr-open"]', els => els.map(e => e.textContent));
    ok(rows.length === 1 && /Launch brief/.test(rows[0]) && /Can comment/.test(rows[0]) && !rows.join(" ").includes("Salaries"), "Shared with me lists that page only: " + rows.join(" | "));
    await G.p.click('[data-shr-list] [data-act="shr-open"]'); await G.p.waitForSelector("#modalWrap .shr-page");
    ok(/Goal: ship in May/.test(await G.p.textContent("#modalWrap .shr-doc")) && !(await G.p.$('#modalWrap [data-act="shr-edit"]')) && !!(await G.p.$('#modalWrap form[data-form="shr-cmt"]')), "it opens read-only with a comment box and no Edit");
    await G.p.click("#modalWrap .shr-cin"); await G.p.keyboard.type("Can we add a timeline?"); await G.p.keyboard.press("Enter");
    await G.p.waitForFunction(() => /Can we add a timeline/.test(document.querySelector("#modalWrap .shr-cmts").textContent), null, { timeout: 10000 });
    await spSync(A, ws);
    ok(await A.ev(id => (S.pages[id].comments || []).some(c => /timeline/.test(c.text)), ids.a), "the guest's comment reaches the owner");
    // the owner raises the share to Can edit in the dialog
    await A.ev(id => DXP.open("page:" + id), ids.a);
    await A.p.waitForSelector('#modalWrap select[data-act-change="shr-level"]', { timeout: 15000 });
    await A.p.selectOption('#modalWrap select[data-act-change="shr-level"]', "edit");
    await A.p.waitForFunction(() => { const s = document.querySelector('#modalWrap select[data-act-change="shr-level"]'); return s && s.value === "edit"; }, null, { timeout: 10000 });
    await A.ev(() => closeModal());
    await G.ev(() => closeModal()); await G.ev(() => TrellisShareUI.refresh(true));
    await G.p.click('[data-shr-list] [data-act="shr-open"]'); await G.p.waitForSelector('#modalWrap [data-act="shr-edit"]', { timeout: 10000 });
    await G.p.click('#modalWrap [data-act="shr-edit"]'); await G.p.waitForSelector("#modalWrap textarea.shr-body");
    await G.p.click("#modalWrap textarea.shr-body"); await G.p.keyboard.press("End"); await G.p.keyboard.type("\n\nTimeline: beta in April");
    await G.p.click('#modalWrap form[data-form="shr-save"] button.primary');
    await G.p.waitForFunction(() => /beta in April/.test((document.querySelector("#modalWrap .shr-doc") || {}).textContent || ""), null, { timeout: 10000 });
    await spSync(A, ws);
    const body = await A.ev(id => S.pages[id].body, ids.a);
    ok(/Goal: ship in May/.test(body) && /beta in April/.test(body), "the guest's edit reaches the owner: " + JSON.stringify(body));
    const other = await fetch(h.base + "/v1/spaces/" + ws.slice(2) + "/shared/" + ids.b, { headers: { Authorization: "Bearer " + tok } });
    ok(other.status === 404, "the other page stays hidden from the guest: " + other.status);
    const mid = await G.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    await A.ev(([ws, id, mid]) => TrellisSpaces.api(ws, "POST", TrellisSpaces.spacePath(ws, "/shares"), { page: id, member: mid, level: null }), [ws, ids.a, mid]);
    await G.ev(() => { closeModal(); return TrellisShareUI.refresh(true); });
    ok(/Nothing is shared with you/.test(await G.p.textContent("[data-shr-list]")), "removed: the list is empty");
  });

  await T("R10C-03", async ({ ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B), C = await dev("Carol Cook", TOKEN_C);
    const ws = await A.ev(() => TrellisSpaces.create({ name: "Product" }).then(r => r.wsId));
    const ids = await A.ev(ws => { OrgWs.switchTo(ws); const p1 = createProject({ name: "Website" }); saveProject(p1); const p2 = createProject({ name: "Payroll" }); saveProject(p2); const t1 = createTask({ title: "Hero image", status: "next", projectId: p1.id }); const t2 = createTask({ title: "Pay run", status: "next", projectId: p2.id }); return { p1: p1.id, p2: p2.id, t1: t1.id, t2: t2.id }; }, ws);
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "viewer"), ws);
    await joinWith(C, await inviteLink(A, ws, "editor"), ws);
    await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    for (const D of [B, C]) { await D.ev(ws => TrellisSpaces.refresh(ws), ws); await spSync(D, ws); }
    // the owner: Members → Project roles… → Website → Bob: Editor; Carol: Viewer
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector('#modalWrap [data-act="shr-proj"]', { timeout: 10000 }); await A.p.click('#modalWrap [data-act="shr-proj"]');
    await A.p.waitForSelector('#modalWrap select[data-act-change="shr-pj"]', { timeout: 10000 });
    await A.p.selectOption('#modalWrap select[data-act-change="shr-pj"]', ids.p1);
    const midB = await B.ev(ws => TrellisSpaces.get(ws).memberId, ws), midC = await C.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    await A.p.selectOption(`#modalWrap tr[data-shr-mid="${midB}"] select`, "editor");
    await A.p.waitForFunction(m => { const s = document.querySelector(`#modalWrap tr[data-shr-mid="${m}"] select`); return s && s.value === "editor"; }, midB, { timeout: 10000 });
    const saved = (mid, role) => A.p.waitForFunction(([ws, pj, mid, role]) => TrellisSpaces.api(ws, "GET", TrellisSpaces.spacePath(ws, "/project-roles")).then(j => ((j.projectRoles || {})[pj] || {})[mid] === role), [ws, ids.p1, mid, role], { timeout: 15000, polling: 300 });
    await saved(midB, "editor");
    await A.p.selectOption(`#modalWrap tr[data-shr-mid="${midC}"] select`, "viewer");
    await saved(midC, "viewer");
    await A.ev(() => closeModal());
    for (const D of [B, C]) {
      for (let i = 0; i < 40; i++) { const m = await D.ev(ws => TrellisSpaces.refresh(ws).then(s => (s && s.myProjects) || {}, () => ({})), ws); if (m[ids.p1]) break; await D.p.waitForTimeout(250); }
      await D.ev(ws => OrgWs.switchTo(ws), ws);
    }
    ok((await B.ev(ws => TrellisSpaces.get(ws).myProjects, ws))[ids.p1] === "editor", "the viewer's device knows its project role");
    // Bob (viewer, editor on Website)
    await B.ev(id => { const t = Store.get("tasks", id); t.title = "Hero image v2"; saveTask(t); }, ids.t1);
    await B.ev(id => { const t = Store.get("tasks", id); t.title = "Pay run hacked"; saveTask(t); }, ids.t2);
    ok((await B.ev(id => Store.get("tasks", id).title, ids.t2)) === "Pay run", "an edit outside the project is put back on the viewer's device");
    await spSync(B, ws); await spSync(A, ws);
    const a1 = await A.ev(ids => [Store.get("tasks", ids.t1).title, Store.get("tasks", ids.t2).title], ids);
    ok(a1[0] === "Hero image v2" && a1[1] === "Pay run", "the viewer's edit in its project reaches the owner, nothing else: " + a1.join(" / "));
    // Carol (editor, viewer on Website)
    await C.ev(id => { const t = Store.get("tasks", id); t.title = "Hero image (Carol)"; saveTask(t); }, ids.t1);
    ok((await C.ev(id => Store.get("tasks", id).title, ids.t1)) !== "Hero image (Carol)", "the lowered editor's change in that project is put back");
    await C.ev(id => { const t = Store.get("tasks", id); t.title = "Pay run checked"; saveTask(t); }, ids.t2);
    await spSync(C, ws); await spSync(A, ws);
    const a2 = await A.ev(ids => [Store.get("tasks", ids.t1).title, Store.get("tasks", ids.t2).title], ids);
    ok(a2[0] === "Hero image v2" && a2[1] === "Pay run checked", "she still edits other projects; Website is unchanged: " + a2.join(" / "));
    const tokC = await tokenOf(C, ws);
    const r = await C.ev(([tok, id]) => fetch("/v1/tasks/" + id, { method: "PATCH", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ title: "direct" }) }).then(x => x.json().then(j => [x.status, j.code])), [tokC, ids.t1]);
    ok(r[0] === 403 && r[1] === "scope_forbidden", "the server refuses her write there anyway: " + r.join(" "));
  });

  await T("R10C-04", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A, { spaces: false }), B = await dev("Bob", TOKEN_B, { spaces: false });
    const pid = await A.ev(() => AFP.create({ title: "Team handbook", body: "Welcome aboard" }).id);
    await A.ev(id => DXP.open("page:" + id), pid); await A.p.waitForSelector('#modalWrap [data-act="dxp-publish"]', { timeout: 15000 });
    await A.p.click('#modalWrap [data-act="dxp-publish"]'); await A.p.waitForSelector("#modalWrap #dxp-alias", { timeout: 15000 });
    await A.p.fill("#modalWrap #dxp-alias", "team-handbook"); await A.p.click('#modalWrap [data-act="dxp-alias"]');
    await A.p.waitForFunction(() => { const a = document.querySelector('#modalWrap .dxp-alias a'); return a && /\/p\/team-handbook$/.test(a.href); }, null, { timeout: 10000 });
    const g = await fetch(h.base + "/p/team-handbook"); const txt = await g.text();
    ok(g.status === 200 && /Welcome aboard/.test(txt), "the page opens at its custom address");
    const rnd = await A.ev(id => JSON.parse(localStorage.getItem("dxp-pubs-v1") || "{}")["page:" + id].url, pid);
    ok((await fetch(rnd)).status === 200, "the random link keeps working");
    const pid2 = await B.ev(() => AFP.create({ title: "Other", body: "x" }).id);
    await B.ev(id => DXP.open("page:" + id), pid2); await B.p.waitForSelector('#modalWrap [data-act="dxp-publish"]', { timeout: 15000 });
    await B.p.click('#modalWrap [data-act="dxp-publish"]'); await B.p.waitForSelector("#modalWrap #dxp-alias", { timeout: 15000 });
    await B.p.fill("#modalWrap #dxp-alias", "team-handbook"); await B.p.click('#modalWrap [data-act="dxp-alias"]');
    await B.p.waitForSelector("#modalWrap .afa-err", { timeout: 10000 });
    ok(/taken/.test(await B.p.textContent("#modalWrap .afa-err")), "a taken address is refused with a message");
    await B.p.fill("#modalWrap #dxp-alias", "Bad Name!"); await B.p.click('#modalWrap [data-act="dxp-alias"]');
    await B.p.waitForFunction(() => /lower-case/.test((document.querySelector("#modalWrap .afa-err") || {}).textContent || ""), null, { timeout: 10000 });
    ok(true, "a malformed address is refused");
  });

  await T("R10C-05", async ({ ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const ws = await A.ev(() => TrellisSpaces.create({ name: "Chatters" }).then(r => r.wsId));
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor"), ws);
    await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    for (const D of [A, B]) await D.ev(() => TrellisSpaces.loadCollab());
    await A.ev(ws => { S.ui.spcWs = ws; go("space-chat"); }, ws);
    // the chat view can redraw while the message is composed (the roster refresh and the collaboration module arriving): a
    // redraw replaces the file input, and the message then went without its file (a busy machine). Fill the form, and fill it
    // again until the file and the text are both still there right before sending
    const msg = "Plan: **ship it** with `npm ci`, see [docs](https://example.com/d) <script>alert(1)</script>";
    for (let k = 0; k < 5; k++) {
      await A.p.waitForSelector('form[data-form="spc-send"] input[type=file]', { state: "attached", timeout: 15000 });
      await A.p.setInputFiles('form[data-form="spc-send"] input[type=file]', { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("meeting notes body") });
      await A.p.fill("#spc-text", "");
      await A.p.click("#spc-text");
      await A.p.keyboard.type(msg);
      await A.p.keyboard.press("Shift+Enter"); await A.p.keyboard.type("- first");
      await A.p.waitForTimeout(200);
      if (await A.ev(m => { const f = document.querySelector('form[data-form="spc-send"] input[type=file]'), t = document.getElementById("spc-text"); return !!f && f.files.length === 1 && !!t && t.value.startsWith(m); }, msg)) break;
    }
    await A.p.click('form[data-form="spc-send"] button.primary');
    await A.p.waitForSelector(".spc-msg .spc-file", { timeout: 15000 });
    await B.ev(ws => { S.ui.spcWs = ws; go("space-chat"); }, ws);
    await B.p.waitForSelector(".spc-msg .spc-text strong", { timeout: 20000 });
    const html = await B.p.$eval(".spc-msg .spc-text", e => e.innerHTML);
    ok(/<strong>ship it<\/strong>/.test(html) && /<code>npm ci<\/code>/.test(html) && /<a href="https:\/\/example.com\/d" target="_blank" rel="noopener noreferrer nofollow">docs<\/a>/.test(html) && /• first/.test(html), "Bob sees the Markdown rendered: " + html.slice(0, 200));
    ok(!(await B.p.$(".spc-msg .spc-text script")) && /&lt;script&gt;/.test(html), "the typed <script> stays text");
    ok(/notes\.txt/.test(await B.p.textContent(".spc-msg .spc-file")), "Bob sees the attachment chip");
    const [dl] = await Promise.all([B.p.waitForEvent("download", { timeout: 15000 }), B.p.click(".spc-msg .spc-file")]);
    const fs2 = require("fs"); const f = await dl.path();
    ok(dl.suggestedFilename() === "notes.txt" && fs2.readFileSync(f, "utf8") === "meeting notes body", "and downloads it");
  });

  await T("R10C-06", async ({ h, ok }) => {
    if (!isChromium) return skipChromiumOnly("R10C-06", "CDP virtual authenticator: app lock passkey");
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, locale: "en-US" }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
    try {
      const base = h.base.replace("127.0.0.1", "localhost");
      await p.route(/^https?:\/\//, r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
      let cdp = null;
      if (isChromium) cdp = await ctx.newCDPSession(p); // (only Chromium gets here: the skip above)
      await cdp.send("WebAuthn.enable");
      const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
      await p.goto(base + "/index.html#next"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
      await p.evaluate(() => createTask({ title: "Private plan", status: "next" }));
      await p.evaluate(() => go("settings/general")); await p.waitForSelector('#lkSet form[data-form="lk-on"]', { timeout: 15000 });
      await p.fill('#lkSet input[name="a"]', "2468"); await p.fill('#lkSet input[name="b"]', "2468"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]');
      await p.waitForSelector('#lkSet form[data-form="lk-pk-add"]', { timeout: 15000 });
      await p.fill('#lkSet form[data-form="lk-pk-add"] input[name="c"]', "2468"); await p.click('#lkSet form[data-form="lk-pk-add"] button[type="submit"]');
      await p.waitForSelector('#lkSet [data-lk-pk="on"]', { timeout: 15000 });
      const rec = await p.evaluate(() => localStorage.getItem("trellis-lock-v1"));
      ok(/"pk":\{"id":"[A-Za-z0-9_-]+","spki":"[A-Za-z0-9+/=]+","alg":-7\}/.test(rec) && !rec.includes("2468"), "Settings adds a passkey after the current PIN: the record keeps its public key only");
      await p.reload(); await p.waitForSelector("#appLock #lkPk", { timeout: 20000 });
      ok(!(await p.evaluate(() => document.body.innerText.includes("Private plan"))), "after a reload the lock screen offers Use passkey");
      await p.click("#lkPk"); await p.waitForFunction(() => !document.getElementById("appLock"), null, { timeout: 15000 });
      await p.evaluate(() => go("next")); await p.waitForTimeout(300);
      ok(await p.evaluate(() => document.body.innerText.includes("Private plan")), "the passkey opens the lock");
      await p.keyboard.press("Control+Shift+L"); await p.waitForSelector("#appLock #lkPk", { timeout: 10000 });
      await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
      await p.click("#lkPk"); await p.waitForFunction(() => /didn't open/.test((document.getElementById("lkSt") || {}).textContent || ""), null, { timeout: 15000 });
      ok(!!(await p.$("#appLock")), "a passkey without user verification leaves it locked, with a message");
      await p.fill("#lkIn", "2468"); await p.press("#lkIn", "Enter"); await p.waitForFunction(() => !document.getElementById("appLock"), null, { timeout: 15000 });
      ok(true, "the PIN still opens it");
      await p.evaluate(() => go("settings/general")); await p.waitForSelector('#lkSet [data-act="lk-pk-off"]', { timeout: 15000 }); await p.click('#lkSet [data-act="lk-pk-off"]');
      await p.waitForFunction(() => !/"pk"/.test(localStorage.getItem("trellis-lock-v1") || ""), null, { timeout: 5000 });
      await p.keyboard.press("Control+Shift+L"); await p.waitForSelector("#appLock #lkIn", { timeout: 10000 });
      ok(!(await p.$("#appLock #lkPk")), "removed: no passkey button");
      if (errs.length) throw new Error("page errors: " + errs.join(" | "));
    } finally { await ctx.close(); }
  });

  await T("R10C-07", async ({ ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A, { live: true }), B = await dev("Bob Baker", TOKEN_B, { live: true });
    const ws = await A.ev(() => TrellisSpaces.create({ name: "Writers" }).then(r => r.wsId));
    const lines = ["Line one", "Line two", "Line three", "Line four"];
    const pg = await A.ev(([ws, body]) => { OrgWs.switchTo(ws); const p = AFP.create({ title: "Draft", body }); W9P.flush(); return p.id; }, [ws, lines.join("\n\n")]);
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor"), ws);
    await A.ev(ws => TrellisSpaces.refresh(ws), ws); await B.ev(ws => TrellisSpaces.refresh(ws), ws); await spSync(B, ws);
    for (const D of [A, B]) { await D.ev(ws => { TrellisSpaces.loadLive(); OrgWs.switchTo(ws); }, ws); await D.p.waitForFunction(ws => typeof TrellisLive === "object" && TrellisLive && TrellisLive.state(ws) === "live", ws, { timeout: 20000 }); }
    const ED = `#viewBody .afp-seg[data-afp-doc="${pg}"] .afe-ed`;
    for (const D of [A, B]) { await D.ev(id => go("page-" + id), pg); await D.p.waitForSelector(ED, { timeout: 15000 }); }
    // The page can still move between measuring the line and the click, which then lands on another line (the words were typed
    // there: CI, 2026-12-30). Let it settle, and type only once the caret is in the line asked for.
    const caretIn = (D, word) => D.ev(([sel, word]) => { const s = getSelection(), ed = document.querySelector(sel); let n = s.anchorNode; if (!n || !ed.contains(n) || n === ed) return false; while (n.parentNode !== ed) n = n.parentNode; return n.textContent.startsWith(word); }, [ED, word]);
    const clickEnd = async (D, word, tries = 3) => {
      await lazyIdle(D.p); await drawn(D.p);
      const box = await D.ev(([sel, word]) => { const ed = document.querySelector(sel); const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf(word); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + word.length - 1); r.setEnd(n, i + word.length); const b = r.getBoundingClientRect(); return { x: b.right - 1, y: b.y + b.height / 2 }; } } return null; }, [ED, word]);
      if (!box) throw new Error(D.name + ": no \"" + word + "\" in the editor"); await D.p.mouse.click(box.x, box.y); await D.p.keyboard.press("End");
      if (!(await caretIn(D, word))) { if (tries > 1) return clickEnd(D, word, tries - 1); throw new Error(D.name + ": the caret is not in \"" + word + "\" after the click"); }
    };
    const rounds = [["Line one", " alpha", " beta", 0], ["Line two", " gamma", " delta", 7000], ["Line three", " tea", " eat", 0], ["Line four", " aaa", " ab", 7000]];
    for (const [line, wa, wb, pause] of rounds) {
      if (pause) await A.p.waitForTimeout(pause); // the previous session ends (6 s idle): the next words start fresh sessions
      await clickEnd(A, line); await clickEnd(B, line);
      await Promise.all([A.p.keyboard.type(wa, { delay: 55 }), B.p.keyboard.type(wb, { delay: 60 })]);
      let got = null, a = "", b = "";
      for (let i = 0; i < 40 && !got; i++) { await A.p.waitForTimeout(500); a = await A.ev(id => AFP.get(id).body, pg); b = await B.ev(id => AFP.get(id).body, pg); const l = a.split("\n").find(x => x.startsWith(line)) || ""; if (a === b && l.includes(wa) && l.includes(wb)) got = l; }
      const stat = D => D.ev(() => { const t = TrellisLiveEdit && TrellisLiveEdit.T; return t ? ["sent", "recv", "adopted", "yielded", "snapshots"].map(k => k + ":" + t[k]).join(" ") : "-"; });
      ok(!!got && got.length === line.length + wa.length + wb.length, `${line}: both words whole on both devices (${JSON.stringify(got || [a, b])}; A ${await stat(A)}; B ${await stat(B)})`);
    }
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nall ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
