/* End-to-end encrypted shared spaces in the browser (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8; CONTRACT.md "End-to-end
   encrypted spaces"; js/spaces/spaces.js, js/spaces/spaces-ui.js, js/spaces/spaces-e2e.js; the real Trellis Sync server as a child process with
   TRELLIS_SYNC_SPACES=1 serving the app).
   SPE-01 two browsers: the owner creates an end-to-end encrypted space from the members screen (the checkbox) and makes a
          link invite (the link carries the roster's genesis and k_inv in its fragment); the other opens it, sees that the
          space is end-to-end encrypted, joins, reads at once; the owner's device adds it to the signed roster (after
          checking its join proof); both edit, the edits merge; the server's files hold no readable title, its copy is a
          signed v4 snapshot, the relay holds v4 batches only, and the identity keys are not in localStorage.
   SPE-02 three browsers: an approve-mode joiner (a viewer) is let in from the owner's members screen, which shows its key
          fingerprint; it reads the space and its screen is read-only; live presence travels sealed (the server sees only
          "sealed" messages) and reaches the other members.
   SPE-03 removal: the owner removes the editor from the members screen: the roster rotates to epoch 2, the editor's next
          sync ends in the "removed" state, the owner's later edit reaches the viewer, and the removed editor's identity has
          no epoch-2 wrap.
   SPE-04 tombstone collection (step P5, lib/gc-mark.js; the page clock is Playwright's, moved forward past the 5-minute
          skew): three editors; every device sends a signed HAVE with its relay requests; one removes a checklist step while
          another is offline: the two that synced keep the step's tombstone (the third has not stated that it applied the
          removal), the third takes the removal when it comes back although it edited the same task meanwhile; once all three
          stated it, every device drops the tombstone, no live step or record goes with it, and the removed step comes back
          on none of them, not after a sealed snapshot exchange, nor on a device that joins afterwards.
   SPE-05 a viewer counts too: its device holds a copy, so the owner keeps a removed step's tombstone while the viewer was
          offline and has not stated that it applied the removal; the viewer takes the removal when it comes back; then both
          collect the tombstone.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/spaces-e2e.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const fs = require("fs");
const APP_DIR = path.resolve(__dirname, "..");
const TOKEN_A = "spaces-e2e-alice-0123456789abcdef", TOKEN_B = "spaces-e2e-bob-0123456789abcdef", TOKEN_C = "spaces-e2e-carol-0123456789abcdef", TOKEN_D = "spaces-e2e-dave-0123456789abcdef";
let n = 0; const fails = []; let browser;

async function startServer() {
  return startSyncServer({ tmpPrefix: "spaces-e2e-smoke-", env: { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B, TOKEN_C, TOKEN_D].join(","), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" } });
}
async function device(h, name, token, { live = false, clock = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  if (clock) await ctx.clock.install(); // SPE-04: the page's clock can be moved forward (it starts at the real time and runs on)
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  p.sealedPosts = []; p.on("request", r => { if (r.url().endsWith("/v1/live") && r.method() === "POST") { try { p.sealedPosts.push(JSON.parse(r.postData() || "{}").kind); } catch (e) { /* not JSON */ } } });
  p.relay = { n: 0, haves: 0 }; // sealed relay requests, and those carrying a signed HAVE (step P5)
  p.on("request", r => { if (r.method() !== "POST") return; let b; try { b = JSON.parse(r.postData() || "null"); } catch (e) { return; } if (b && b.enc === true && typeof b.node === "string") { p.relay.n++; if (b.have && typeof b.have.sig === "string" && b.have.low) p.relay.haves++; } });
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm, lv]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = !lv; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name, live]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const titles = (D, ws) => D.ev(ws => Object.values(Store.all("tasks")).filter(t => t.workspaceId === ws && !t.deletedAt).map(t => t.title).sort(), ws);
const spaceFiles = (h, spaceId) => { const ns = require("crypto").createHash("sha256").update("space:" + spaceId).digest("hex"); const d = path.join(h.dataDir, ns); return fs.readdirSync(d).filter(f => f.endsWith(".json")).map(f => [f, fs.readFileSync(path.join(d, f), "utf8")]); };

async function openMembers(D, ws) { await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await D.p.waitForSelector('[data-spu]', { timeout: 10000 }); }
async function inviteLink(D, ws, role, mode) {
  await openMembers(D, ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode);
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 15000 });
  return D.p.inputValue("#spu-link");
}
async function joinWith(D, link, ws) {
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  const e2eShown = !!(await D.p.$("[data-spu-e2e]")), plainShown = !!(await D.p.$("[data-spu-plain]"));
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && (s.status === "active" || s.status === "pending"); }, ws, { timeout: 20000 });
  return { e2eShown, plainShown };
}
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
/** A creates an e2e space from the members screen (name + the E2E checkbox) and a task in it. */
async function ownerE2E(A, name) {
  await openMembers(A, null);
  await A.p.fill('form[data-form="spu-create"] input[name="name"]', name);
  await A.p.check('form[data-form="spu-create"] input[name="e2e"]');
  await A.p.click('form[data-form="spu-create"] button.primary');
  await A.p.waitForFunction(() => TrellisSpaces.list().some(s => s.e2e && s.genesis), null, { timeout: 20000 });
  const ws = await A.ev(() => TrellisSpaces.list().find(s => s.e2e).wsId);
  await A.ev(ws => { closeModal && closeModal(); OrgWs.switchTo(ws); const t = createTask({ title: "Sealed launch plan", status: "next" }); saveTask(t); }, ws);
  await spSync(A, ws);
  return ws;
}

(async () => {
  browser = await chromium.launch();
  await T("SPE-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerE2E(A, "Sealed team");
    const sA = await A.ev(ws => TrellisSpaces.get(ws), ws);
    ok(sA.e2e === true && /^[0-9a-f]{64}$/.test(sA.genesis) && sA.role === "owner", "the space is end-to-end encrypted and its roster started on the owner's device");
    const link = await inviteLink(A, ws, "editor", "link");
    const frag = link.slice(link.indexOf("#join=") + 6).split("/").pop().split(".");
    ok(frag.length === 4 && frag[2].length === 43 && frag[3].length === 43, "the link carries the genesis and k_inv in its fragment");
    const shown = await joinWith(B, link, ws);
    ok(shown.e2eShown && !shown.plainShown, "B's join screen says the space is end-to-end encrypted");
    const bs = await B.ev(ws => TrellisSpaces.get(ws), ws);
    ok(bs.status === "active" && bs.e2e === true && bs.genesis === sA.genesis, "B joined the same roster (pinned to its genesis)");
    await spSync(B, ws);
    ok((await titles(B, ws)).includes("Sealed launch plan"), "B reads the space at once (the key came from the link)");
    await A.ev(ws => TrellisSpaces.refresh(ws), ws); // the owner's device reads the members: B's proof → signed add
    await A.p.waitForFunction(ws => { const h = TrellisSpaces.T && TrellisSpaces.get(ws); return !!h; }, ws);
    for (let i = 0; i < 50; i++) { const r = await B.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.refresh(true)).then(st => !!st.role(TrellisSpaces.get(ws).fp || "")), ws); if (r) break; await B.p.waitForTimeout(100); }
    await spSync(B, ws);
    const inRoster = await B.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.me().then(me => h.roster().role(me.kid))), ws);
    ok(inRoster === "editor", "the owner's device added B to the signed roster as an editor");
    await B.ev(ws => { OrgWs.switchTo(ws); const t = createTask({ title: "Bob's sealed note", status: "next" }); saveTask(t); }, ws);
    await A.ev(ws => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Sealed launch plan"); t.notes = "edited by Alice"; saveTask(t); }, ws);
    for (let i = 0; i < 2; i++) { await spSync(B, ws); await spSync(A, ws); }
    const ta = await titles(A, ws), tb = await titles(B, ws);
    ok(JSON.stringify(ta) === JSON.stringify(tb) && ta.includes("Bob's sealed note"), "both hold the same records: " + JSON.stringify(ta));
    ok(await B.ev(() => (Object.values(Store.all("tasks")).find(x => x.title === "Sealed launch plan") || {}).notes) === "edited by Alice", "A's edit reached B");
    const files = spaceFiles(h, sA.spaceId);
    ok(files.every(([, t]) => !/Sealed launch plan|Bob's sealed note|edited by Alice/.test(t)), "no file of the space on the server holds a readable title or note: " + files.map(f => f[0]).join(", "));
    const data = JSON.parse(files.find(f => f[0] === "data.json")[1]); const relay = JSON.parse(files.find(f => f[0] === "delta.json")[1]);
    ok(data.v === 4 && data.kind === "snap" && relay.batches.every(b => b.env.v === 4), "the server's copy is a signed v4 snapshot and the relay holds v4 batches only");
    const ls = await A.ev(() => JSON.stringify(Object.assign({}, localStorage)));
    ok(!/BEGIN|privateKey|"d":/.test(ls) && !ls.includes("tmem_"), "no private key or member token in localStorage");
  });

  await T("SPE-02", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A, { live: true }), C = await dev("Carol", TOKEN_C, { live: true });
    const ws = await ownerE2E(A, "Sealed review");
    const link = await inviteLink(A, ws, "viewer", "approve");
    await joinWith(C, link, ws);
    ok((await C.ev(ws => TrellisSpaces.get(ws).status, ws)) === "pending", "the approve-mode joiner waits");
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
    await A.p.waitForSelector("[data-spu-pfp]", { timeout: 15000 });
    const fpShown = (await A.p.textContent("[data-spu-pfp]")).replace(/^[^:]*:\s*/, "").replace(/\s+/g, "");
    const cKid = await C.ev(() => TrellisIdentity.get().then(m => m.kid));
    ok(fpShown === cKid, "the owner's members screen shows the joiner's key fingerprint: " + fpShown);
    await A.p.click('[data-act="spu-approve"]');
    await A.p.waitForFunction(ws => !(TrellisSpaces.get(ws).pending || []).length && !document.querySelector('[data-act="spu-approve"]'), ws, { timeout: 15000 });
    await C.ev(ws => TrellisSpaces.refresh(ws), ws);
    await C.p.waitForFunction(ws => TrellisSpaces.get(ws).status === "active", ws, { timeout: 15000 });
    await spSync(C, ws);
    ok((await titles(C, ws)).includes("Sealed launch plan"), "the viewer reads the sealed space");
    await C.ev(ws => { closeModal && closeModal(); OrgWs.switchTo(ws); }, ws);
    ok(await C.ev(() => document.body.classList.contains("sp-ro")), "the viewer's screen is read-only");
    // live: both on the space's workspace; presence goes sealed and arrives
    await C.ev(() => { TrellisSpaces.test.noLive = false; return TrellisSpaces.loadLive(); });
    await A.ev(ws => { closeModal && closeModal(); OrgWs.switchTo(ws); TrellisSpaces.test.noLive = false; return TrellisSpaces.loadLive(); }, ws);
    let peers = 0;
    for (let i = 0; i < 80 && !peers; i++) { await A.p.waitForTimeout(150); await C.ev(() => TrellisLive && TrellisLive.test && TrellisLive.test.tick ? TrellisLive.test.tick() : null).catch(() => {}); peers = await A.ev(ws => (TrellisLive && TrellisLive.peers ? (TrellisLive.peers(ws) || []).length : 0), ws); }
    ok(peers > 0, "the viewer's presence reached the owner through the sealed live channel");
    const kinds = new Set(C.p.sealedPosts.concat(A.p.sealedPosts));
    ok(kinds.size > 0 && [...kinds].every(k => k === "sealed" || k === "changed"), "every live message the browsers posted was sealed: " + [...kinds].join(","));
  });

  await T("SPE-03", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B), C = await dev("Carol", TOKEN_C);
    const ws = await ownerE2E(A, "Sealed ops");
    const link = await inviteLink(A, ws, "editor", "link");
    await joinWith(B, link, ws);
    const link2 = await inviteLink(A, ws, "viewer", "link");
    await joinWith(C, link2, ws);
    await A.ev(ws => TrellisSpaces.refresh(ws), ws); await A.p.waitForTimeout(500); await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    for (const D of [B, C, A]) await spSync(D, ws);
    const bKid = await B.ev(() => TrellisIdentity.get().then(m => m.kid));
    // (red team R13-09: the members screen of an e2e space lists roster keys: rows carry the kid)
    await openMembers(A, ws);
    await A.p.waitForSelector(`tr[data-kid="${bKid}"] [data-act="spu-remove"]`, { timeout: 10000 });
    await A.p.click(`tr[data-kid="${bKid}"] [data-act="spu-remove"]`); await A.p.click(`tr[data-kid="${bKid}"] [data-act="spu-remove"]`);
    let ep = 1; for (let i = 0; i < 100 && ep !== 2; i++) { await A.p.waitForTimeout(100); ep = await A.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.epoch()), ws); }
    if (ep !== 2) console.log("removal:", await A.ev(() => (document.querySelector(".spu-msg") || {}).textContent));
    const noWrap = await A.ev(([ws, k]) => TrellisSpaces.e2eOf(ws).then(h => h.roster().wrapFor(k, 2) === null && h.roster().member(k).status === "removed"), [ws, bKid]);
    ok(noWrap, "the roster rotated to epoch 2 with no wrap for the removed editor");
    const rb = await B.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String(e && (e.code || e.message)) })), ws);
    ok(rb && rb.state === "removed", "the removed editor's next sync ends in the removed state: " + JSON.stringify(rb));
    await A.ev(ws => { OrgWs.switchTo(ws); const t = createTask({ title: "After the removal", status: "next" }); saveTask(t); }, ws);
    await spSync(A, ws); await spSync(C, ws);
    ok((await titles(C, ws)).includes("After the removal"), "the owner's edit under epoch 2 reaches the viewer");
    ok(!(await titles(B, ws)).includes("After the removal"), "and not the removed editor");
  });

  await T("SPE-04", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A, { clock: true }), B = await dev("Bob", TOKEN_B, { clock: true }), C = await dev("Carol", TOKEN_C, { clock: true });
    const ws = await ownerE2E(A, "Sealed checklist");
    /** A device joins with an editor link and is added to the signed roster by the owner's device. */
    const join = async D => {
      await joinWith(D, await inviteLink(A, ws, "editor", "link"), ws);
      let role = null;
      for (let i = 0; i < 60 && role !== "editor"; i++) { await A.ev(ws => TrellisSpaces.refresh(ws), ws); await D.p.waitForTimeout(150); role = await D.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.refresh(true).then(st => h.me().then(me => st.role(me.kid)))), ws); }
      if (role !== "editor") throw new Error(D.name + " was not added to the roster: " + role);
      await D.ev(ws => { closeModal && closeModal(); OrgWs.switchTo(ws); }, ws);
    };
    await join(B); await join(C);
    const rounds = async (devs, k) => { for (let i = 0; i < k; i++) for (const D of devs) await spSync(D, ws); };
    const ahead = async (devs, ms) => { for (const D of devs) await D.p.clock.fastForward(ms); };
    /** The checklist task on a device: its live steps, the step tombstones its clocks hold, and whether the clocks are current. */
    const list = D => D.ev(ws => { const t = Object.values(Store.all("tasks")).find(x => x.workspaceId === ws && x.title === "Checklist"); if (!t) return null; const c = t._clk || {};
      return { steps: (t.steps || []).map(s => s.text + (s.done ? " (done)" : "")), tombs: Object.keys(c).filter(k => /^steps\./.test(k) && String(c[k])[0] === "~"), cur: c["@"] === t.updatedAt, notes: t.notes || "" }; }, ws);
    const all = async devs => { const out = []; for (const D of devs) out.push(await list(D)); return out; };
    /** Everything live in the space on a device (titles, notes, steps), for "nothing else was touched". */
    const live = D => D.ev(ws => JSON.stringify(Object.values(Store.all("tasks")).filter(t => t.workspaceId === ws && !t.deletedAt).map(t => [t.title, t.notes || "", (t.steps || []).map(s => [s.id, s.text, !!s.done])]).sort()), ws);
    const below = D => D.ev(ws => TrellisSpaces.e2eOf(ws).then(h => { const g = h.gcOpts(); return g && g.gc ? Object.fromEntries(g.gc.below) : null; }), ws);
    const SKEW = 5 * 60 * 1000 + 30000;
    /** A sync that exchanges the sealed snapshot (as after a relay fallback). */
    const snapSync = async D => { await D.ev(ws => TrellisStorage.meta.set("ws:" + ws + ":deltaSnap", true), ws); return spSync(D, ws); };

    await A.ev(() => { const t = createTask({ title: "Checklist", status: "next" }); t.steps = [{ id: "s1", text: "Keep one", done: false }, { id: "s2", text: "Remove me", done: false }, { id: "s3", text: "Keep three", done: false }]; saveTask(t); const u = createTask({ title: "Untouched", status: "next" }); u.steps = [{ id: "u1", text: "Stays", done: false }]; saveTask(u); });
    await rounds([A, B, C], 2);
    let v = await all([A, B, C]);
    ok(v.every(x => x && x.steps.length === 3 && x.cur && !x.tombs.length), "all three devices hold the checklist's three steps: " + JSON.stringify(v.map(x => x && x.steps)));
    ok([A, B, C].every(D => D.p.relay.n > 0 && D.p.relay.haves > 0), "every device sends a signed HAVE with its relay requests (requests / with a HAVE): " + [A, B, C].map(D => D.name + " " + D.p.relay.n + "/" + D.p.relay.haves).join(", "));

    // C goes offline; A removes a step; A and B sync past it, then for more than the skew
    await A.ev(() => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Checklist"); t.steps = t.steps.filter(s => s.id !== "s2"); saveTask(t); });
    await rounds([A, B], 2);
    v = await all([A, B]);
    ok(v.every(x => x.steps.join() === "Keep one,Keep three" && x.tombs.join() === "steps.s2"), "the removal reached B; A and B hold the step's tombstone: " + JSON.stringify(v));
    await ahead([A, B, C], SKEW); await rounds([A, B], 3);
    v = await all([A, B]);
    ok(v.every(x => x.steps.join() === "Keep one,Keep three" && x.tombs.join() === "steps.s2"), "more than the skew later the tombstone is still held (C, an active member, has not stated that it applied the removal): " + JSON.stringify(v.map(x => x.tombs)) + " watermark " + JSON.stringify(await below(A)));

    // C edited the same task offline (its copy still holds the removed step), then comes back
    ok((await list(C)).steps.length === 3, "C, offline, still shows the removed step");
    await C.ev(() => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Checklist"); t.steps = t.steps.map(s => (s.id === "s3" ? Object.assign({}, s, { done: true }) : s)); t.notes = "Carol was offline"; saveTask(t); });
    await rounds([C, A, B], 2);
    v = await all([A, B, C]);
    ok(v.every(x => x.steps.join() === "Keep one,Keep three (done)" && x.notes === "Carol was offline"), "C takes the removal when it comes back and its own offline edits reach the others; the step comes back nowhere: " + JSON.stringify(v.map(x => x.steps)));
    const before = await live(A);
    ok(before === await live(B) && before === await live(C) && /Untouched/.test(before) && /Stays/.test(before), "the three devices hold the same live records");

    // every member has applied the removal: past the skew, all three collect the tombstone
    await ahead([A, B, C], SKEW); await rounds([A, B, C], 3);
    v = await all([A, B, C]);
    ok(v.every(x => !x.tombs.length), "once every member stated that it applied the removal, the tombstone is collected on all three devices: " + JSON.stringify(v.map(x => x.tombs)) + " watermark " + JSON.stringify(await below(A)));
    ok(v.every(x => x.steps.join() === "Keep one,Keep three (done)" && x.cur), "the removed step did not come back and the live steps are all there: " + JSON.stringify(v.map(x => x.steps)));
    ok(before === await live(A) && before === await live(B) && before === await live(C), "collecting removed no live record, step or note on any device");

    // the sealed snapshot exchange after the collection (whatever copy the server holds)
    await snapSync(B); await rounds([A, C, B], 2);
    v = await all([A, B, C]);
    ok(v.every(x => x.steps.join() === "Keep one,Keep three (done)" && !x.tombs.length) && before === await live(A) && before === await live(B) && before === await live(C), "B exchanges the sealed snapshot after collecting: the removed step comes back on no device, nothing else changes: " + JSON.stringify(v.map(x => x.steps)));

    // later edits, and a device that joins after the collection
    await B.ev(() => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Checklist"); t.steps = t.steps.concat([{ id: "s4", text: "Added later", done: false }]); saveTask(t); });
    await C.ev(() => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Checklist"); t.steps = t.steps.map(s => (s.id === "s1" ? Object.assign({}, s, { text: "Keep one, renamed" }) : s)); saveTask(t); });
    await rounds([B, C, A], 2);
    const D = await dev("Dave", TOKEN_D, { clock: true }); await ahead([D], 2 * SKEW); // (the same clock as the others)
    await join(D);
    await rounds([D, A, B, C], 2);
    v = await all([A, B, C, D]);
    ok(v.every(x => x && x.steps.join() === "Keep one, renamed,Keep three (done),Added later"), "later edits merge, a device joining afterwards reads the same steps, and the removed step is back on none: " + JSON.stringify(v.map(x => x && x.steps)));
    const after = await live(A);
    ok(after === await live(B) && after === await live(C) && after === await live(D) && /Untouched/.test(after) && /Stays/.test(after) && /Sealed launch plan/.test(after), "all four devices hold the same live records");
  });

  await T("SPE-05", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A, { clock: true }), V = await dev("Vic", TOKEN_C, { clock: true });
    const ws = await ownerE2E(A, "Sealed readers");
    await joinWith(V, await inviteLink(A, ws, "viewer", "link"), ws);
    let role = null;
    for (let i = 0; i < 60 && role !== "viewer"; i++) { await A.ev(ws => TrellisSpaces.refresh(ws), ws); await V.p.waitForTimeout(150); role = await V.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.refresh(true).then(st => h.me().then(me => st.role(me.kid)))), ws); }
    ok(role === "viewer", "the viewer is in the signed roster");
    const list = D => D.ev(ws => { const t = Object.values(Store.all("tasks")).find(x => x.workspaceId === ws && x.title === "Checklist"); if (!t) return null; const c = t._clk || {};
      return { steps: (t.steps || []).map(s => s.text), tombs: Object.keys(c).filter(k => /^steps\./.test(k) && String(c[k])[0] === "~") }; }, ws);
    const SKEW = 5 * 60 * 1000 + 30000;
    await A.ev(ws => { closeModal && closeModal(); OrgWs.switchTo(ws); const t = createTask({ title: "Checklist", status: "next" }); t.steps = [{ id: "s1", text: "Keep one", done: false }, { id: "s2", text: "Remove me", done: false }]; saveTask(t); }, ws);
    for (let i = 0; i < 2; i++) { await spSync(A, ws); await spSync(V, ws); }
    const nodes = await A.ev(ws => TrellisSpaces.e2eOf(ws).then(h => [...h.roster().members].map(([, m]) => [m.role, [...m.nodes].length])), ws);
    ok((await list(V)).steps.length === 2 && V.p.relay.haves > 0 && nodes.length === 2 && nodes.every(x => x[1] === 1), "the viewer reads both steps, has a node in the roster (so it is counted) and sends a signed HAVE too: " + V.p.relay.n + "/" + V.p.relay.haves + " " + JSON.stringify(nodes));
    // the viewer is offline; the owner removes the step and syncs for more than the skew
    await A.ev(() => { const t = Object.values(Store.all("tasks")).find(x => x.title === "Checklist"); t.steps = t.steps.filter(s => s.id !== "s2"); saveTask(t); });
    for (let i = 0; i < 2; i++) await spSync(A, ws);
    for (const D of [A, V]) await D.p.clock.fastForward(SKEW);
    for (let i = 0; i < 3; i++) await spSync(A, ws);
    let a = await list(A);
    ok(a.steps.join() === "Keep one" && a.tombs.join() === "steps.s2", "the owner keeps the tombstone while the viewer has not stated that it applied the removal: " + JSON.stringify(a));
    for (let i = 0; i < 2; i++) { await spSync(V, ws); await spSync(A, ws); }
    ok((await list(V)).steps.join() === "Keep one", "the viewer takes the removal when it comes back: " + JSON.stringify(await list(V)));
    for (const D of [A, V]) await D.p.clock.fastForward(SKEW);
    for (let i = 0; i < 3; i++) { await spSync(V, ws); await spSync(A, ws); }
    a = await list(A); const v = await list(V);
    ok(!a.tombs.length && !v.tombs.length && a.steps.join() === "Keep one" && v.steps.join() === "Keep one", "then both collect the tombstone and the step stays removed: " + JSON.stringify([a, v]));
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  " + f)); process.exit(1); }
})().catch(async e => { console.error(e); try { await browser.close(); } catch (x) { /* closed */ } process.exit(1); });
