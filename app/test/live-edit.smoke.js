/* Live co-editing of one block in shared spaces (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7; CONTRACT.md "Open
   editors"; js/spaces/live-edit.js, lib/seq-text.js; the real Trellis Sync server as a child process with TRELLIS_SYNC_SPACES=1
   serving the app). Each check failed before S7: the same paragraph edited at once kept one person's text (last writer wins
   per block, AFFiNE round-3 bug B6).
   LE-01 three members (owner and two editors), three browsers, all typing into the same paragraph of a shared page at the
         same moment (two at the same place, one at the end): within seconds all three show the identical paragraph with
         every word whole; after the saves and a sync every device stores the identical body with all three words; a reload
         shows it
   LE-02 two members, one typing at the start and the other at the end of the same paragraph at once: both words land where
         they were typed, identical on both screens and in both stores
   LE-03 a member who opens the page while the others are typing (a late joiner) gets the session's text (sync request and
         answer), types into it too, and everyone converges; a saved copy holding others' typing is not added twice; a
         viewer's token cannot send ops
   LE-04 two sessions for one block (one member typed from an older copy of the paragraph): one device gives way, carrying
         its typing and its copy's text over; both converge with nothing dropped and keep typing in the one session; its
         own typing the other session already holds is not carried over twice
   LE-05 one op message takes longer than the stale limit (4 s) to be taken: the session is not dropped meanwhile and the
         typing queued behind it reaches the other device; letters typed while the live stream reconnects are sent once it
         is back; typing held while the stream is down for longer than the stale limit arrives and nothing is lost
   LE-06 a member's editor is off the page for a moment while the session runs and comes back with an older copy of the
         paragraph: the session waits for the editor, takes its block back (the full text returns) and both keep typing in it
   Run: node app/test/live-edit.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "le-smoke-alice-0123456789abcdef", TOKEN_B = "le-smoke-bob-0123456789abcdef", TOKEN_C = "le-smoke-carol-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "le-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B, TOKEN_C].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, extra);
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
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.debounceMs = 300; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => Promise.race([TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), new Promise(res => setTimeout(() => res({ err: "did not finish in 90 s" }), 90000))]), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const inviteLink = (D, ws, role) => D.ev(([ws, role]) => TrellisSpaces.api(ws, "POST", TrellisSpaces.spacePath(ws, "/invites"), { role, mode: "link", expiresIn: 3600, maxUses: 1 }).then(x => TrellisSpaces.linkOf(TrellisSpaces.get(ws).host, TrellisSpaces.get(ws).spaceId, x.secret)), [ws, role]);
async function join(D, link, ws) {
  await D.ev(link => TrellisSpaces.join(link, {}), link);
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && s.status === "active"; }, ws, { timeout: 15000 });
  await spSync(D, ws);
}
const ready = (D, ws) => D.p.waitForFunction(ws => typeof TrellisLive === "object" && TrellisLive && TrellisLive.state(ws) === "live" && typeof TrellisLiveEdit === "object" && !!TrellisLiveEdit, ws, { timeout: 15000 });
const openPage = async (D, ws, pid) => { await D.ev(([ws, pid]) => { OrgWs.switchTo(ws); go("page-" + pid); }, [ws, pid]); await D.p.waitForSelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed[contenteditable=true]`, { timeout: 10000 }); };
/** The text of block bi of the page editor. */
const blockText = (D, pid, bi) => D.ev(([pid, bi]) => { const ed = document.querySelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`); const b = ed && TrellisLive.blocks(ed)[bi]; return b ? b.textContent.replace(/​/g, "") : null; }, [pid, bi]);
/** Put D's caret in block bi at offset o (-1: the end) and focus the editor. */
const caret = (D, pid, bi, o) => D.ev(([pid, bi, o]) => {
  const ed = document.querySelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`); const blk = TrellisLive.blocks(ed)[bi];
  const t = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT).nextNode();
  ed.focus(); const r = document.createRange(); r.setStart(t, o < 0 ? t.nodeValue.length : o); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  document.dispatchEvent(new Event("selectionchange"));
}, [pid, bi, o]);
const type = (D, text, delay = 35) => D.p.keyboard.type(text, { delay });
/** Wait until every device shows the same text in block bi, and return it. */
async function converged(devs, pid, bi, ms = 8000) {
  const t0 = Date.now(); let last = [];
  while (Date.now() - t0 < ms) { last = await Promise.all(devs.map(D => blockText(D, pid, bi))); if (last.every(x => x !== null && x === last[0])) return { text: last[0], ms: Date.now() - t0 }; await new Promise(r => setTimeout(r, 100)); }
  throw new Error("block " + bi + " did not converge: " + JSON.stringify(last));
}
const storedBody = (D, pid) => D.ev(pid => { const p = Store.get("pages", pid); return p ? p.body : null; }, pid);
/** Let the live sessions end and the saves land, then sync every device twice. A session ends 6 s after its last edit
 * (js/spaces/live-edit.js IDLE_MS, checked every second, and only once its ops are sent): on a busy machine that was later
 * than a fixed 7 s wait, and its text was saved after the syncs, so wait for every device's sessions to be gone. */
async function settle(devs, ws) {
  await devs[0].p.waitForTimeout(6500);
  const t0 = Date.now();
  for (const D of devs) while (Date.now() - t0 < 60000 && (await D.ev(() => TrellisLiveEdit.sessions().length)) > 0) await D.p.waitForTimeout(250);
  for (let k = 0; k < 2; k++) for (const D of devs) { await D.ev(() => { if (typeof W9P === "object" && W9P.flush) W9P.flush(); }); await spSync(D, ws); }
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
/** Owner A with a space; the others join with the given roles; a page "Plan" in the space; everyone synced. */
async function team(dev, roles) {
  const names = ["Alice", "Bob", "Carol"], toks = [TOKEN_A, TOKEN_B, TOKEN_C];
  const A = await dev(names[0], toks[0]);
  const ws = await A.ev(() => TrellisSpaces.create({ name: "Writers" }).then(r => r.wsId));
  const pid = await A.ev(ws => { OrgWs.switchTo(ws); return AFP.create({ title: "Plan", body: "First paragraph here\n\nThe quick brown fox jumps\n\nThird one", workspaceId: ws }).id; }, ws);
  await spSync(A, ws);
  const out = [A];
  for (let i = 0; i < roles.length; i++) { const D = await dev(names[i + 1], toks[i + 1]); await join(D, await inviteLink(A, ws, roles[i]), ws); out.push(D); }
  return { devs: out, ws, pid };
}

(async () => {
  browser = await chromium.launch();
  await T("LE-01", async ({ ok, dev }) => {
    const { devs, ws, pid } = await team(dev, ["editor", "editor"]); const [A, B, C] = devs;
    for (const D of devs) { await ready(D, ws); await openPage(D, ws, pid); }
    ok(true, "three members have the page open with the live channel and js/spaces/live-edit.js loaded");
    await caret(A, pid, 1, 4); await caret(B, pid, 1, 4); await caret(C, pid, 1, -1);
    await Promise.all([type(A, "[alice was here] "), type(B, "[bob too] "), type(C, " [and carol]")]);
    const r = await converged(devs, pid, 1);
    ok(true, `all three screens show the same paragraph ${r.ms} ms after the typing ended: ${JSON.stringify(r.text)}`);
    ok(r.text.includes("[alice was here] ") && r.text.includes("[bob too] ") && r.text.endsWith(" [and carol]"), "every word is there, whole (none interleaved, none lost)");
    ok(/^The (\[alice was here\] \[bob too\] |\[bob too\] \[alice was here\] )quick brown fox jumps \[and carol\]$/.test(r.text), "each one where it was typed");
    const st = await A.ev(() => TrellisLiveEdit.T.sent);
    ok(st > 0 && (await B.ev(() => TrellisLiveEdit.T.recv)) > 0, `ops went over the live channel (Alice sent ${st} batches)`);
    await settle(devs, ws);
    const bodies = await Promise.all(devs.map(D => storedBody(D, pid)));
    ok(bodies.every(b => b === bodies[0]), "after the saves and a sync every device stores the identical body");
    ok(bodies[0].includes(r.text) && /First paragraph here/.test(bodies[0]) && /Third one/.test(bodies[0]), "with the merged paragraph and the other blocks: " + JSON.stringify(bodies[0]));
    for (const D of devs) ok((await blockText(D, pid, 1)) === r.text, D.name + "'s screen still shows it");
    await A.p.reload(); await A.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    await openPage(A, ws, pid);
    ok((await blockText(A, pid, 1)) === r.text, "a reload shows the merged paragraph");
  });

  await T("LE-02", async ({ ok, dev }) => {
    const { devs, ws, pid } = await team(dev, ["editor"]); const [A, B] = devs;
    for (const D of devs) { await ready(D, ws); await openPage(D, ws, pid); }
    await caret(A, pid, 1, 0); await caret(B, pid, 1, -1);
    await Promise.all([type(A, "Start: ", 40), type(B, " :end", 40)]);
    const r = await converged(devs, pid, 1);
    ok(r.text === "Start: The quick brown fox jumps :end", "the start and the end of one paragraph typed at once both land: " + JSON.stringify(r.text));
    // a second burst from the same carets: each one's caret stayed with its own text
    await Promise.all([type(A, "A", 40), type(B, "B", 40)]);
    const r2 = await converged(devs, pid, 1);
    ok(r2.text === "Start: AThe quick brown fox jumps :endB", "each caret stayed after its own text while the other typed: " + JSON.stringify(r2.text));
    await settle(devs, ws);
    const bodies = await Promise.all(devs.map(D => storedBody(D, pid)));
    ok(bodies[0] === bodies[1] && bodies[0].includes(r2.text), "both stores hold it after the saves and a sync");
  });

  await T("LE-03", async ({ ok, dev, h }) => {
    const { devs, ws, pid } = await team(dev, ["editor", "editor"]); const [A, B, C] = devs;
    for (const D of [A, B]) { await ready(D, ws); await openPage(D, ws, pid); }
    // the late joiner's saved copy holds part of A's typing; B typed at the start of the paragraph meanwhile. Taking the copy in
    // must not treat A's words as the joiner's own and add them a second time (seen under load: "… far away! and keeps on running f")
    const dup = await A.ev(() => {
      const SQ = TrellisSeqText, base = "The quick brown fox jumps"; const doc = SQ.create("sa", base);
      doc.insertAfter(["0", base.length - 1], " and keeps on running far away"); doc.insertAfter(null, "Now ");
      const copy = base + " and keeps on running f", own = TrellisLiveEdit.test.ownSpan(doc, copy);
      SQ.joinMerge(doc, copy, { minShare: 0.5, own: i => i >= own.from && i < own.to });
      return { own, text: doc.text() };
    });
    ok(dup.own.to === 0 && dup.text === "Now The quick brown fox jumps and keeps on running far away", "a saved copy holding others' typing is not taken for the joiner's own: " + JSON.stringify(dup));
    await caret(A, pid, 1, -1); await caret(B, pid, 1, 0);
    // C opens the page in the middle of it: A keeps typing (dots once its words are done) until C's page is open, then types a
    // few more letters, so C gets ops of a session that began before it came (a gap it fills by asking for the state). A fixed
    // wait let a slow machine open C's page after the typing had ended, when the save path alone brings the text
    let typedA = "", cIn = false;
    const typeA = async str => { for (const ch of str) { await A.p.keyboard.type(ch); typedA += ch; await A.p.waitForTimeout(60); } };
    const typingA = (async () => { await typeA(" and keeps on running far away"); while (!cIn) { await typeA("."); await A.p.waitForTimeout(100); } await typeA(" ok"); })();
    const typingB = type(B, "Now ", 60);
    await A.p.waitForFunction(() => TrellisLiveEdit.T.sent >= 2, null, { timeout: 20000 });
    await ready(C, ws); await openPage(C, ws, pid); cIn = true;
    await Promise.all([typingA, typingB]);
    let r = await converged([A, B, C], pid, 1);
    const want = "Now The quick brown fox jumps" + typedA;
    ok(r.text === want, "a member who opened the page mid-session shows the session's text: " + JSON.stringify(r.text));
    ok(await C.p.waitForFunction(() => TrellisLiveEdit.T.snapshots > 0, null, { timeout: 10000 }).then(() => true, () => false), "it asked the others for the session's state and merged their answer");
    await caret(C, pid, 1, 4);
    await Promise.all([type(C, "(late) ", 40), type(A, "!", 40)]);
    r = await converged([A, B, C], pid, 1);
    ok(r.text === "Now (late) The quick brown fox jumps" + typedA + "!", "and types into it with the others: " + JSON.stringify(r.text));
    await settle([A, B, C], ws);
    const bodies = await Promise.all([A, B, C].map(D => storedBody(D, pid)));
    ok(bodies.every(b => b === bodies[0]) && bodies[0].includes(r.text), "every store holds it");
    // a viewer's token cannot send ops (the server refuses; the role gate)
    const vt = await A.ev(([ws]) => TrellisSpaces.api(ws, "POST", TrellisSpaces.spacePath(ws, "/invites"), { role: "viewer", mode: "link", expiresIn: 3600, maxUses: 1 }).then(x => ({ spaceId: TrellisSpaces.get(ws).spaceId, secret: x.secret })), [ws]);
    const jr = await fetch(h.base + "/v1/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ spaceId: vt.spaceId, secret: vt.secret, name: "Vic", node: "vicnode1" }) }).then(x => x.json());
    const post = await fetch(h.base + "/v1/live", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + jr.token }, body: JSON.stringify({ kind: "op", rec: { coll: "pages", id: pid }, field: "body", seg: 0, block: "o1", base: "abc", q: 1, ops: [{ i: ["vic1", 99], o: null, x: "sneaky" }] }) });
    ok(post.status === 403, "a viewer's op is refused by the server (" + post.status + ")");
  });

  await T("LE-04", async ({ ok, dev }) => {
    const { devs, ws, pid } = await team(dev, ["editor"]); const [A, B] = devs;
    for (const D of devs) { await ready(D, ws); await openPage(D, ws, pid); }
    // giving way, this device's own typing that the other session already holds (a save of it became part of that session's
    // base text) is not added a second time (seen under load: "Now Now (late) …")
    const carried = await A.ev(() => {
      const SQ = TrellisSeqText, base = "The quick brown fox jumps";
      const mine = SQ.create("sb", base); mine.insertAfter(null, "Now "); mine.apply(SQ.create("sa", base).insertAfter(["0", base.length - 1], " and keeps on running"));
      const them = SQ.create("sc", "Now The quick brown fox jumps and keeps"); them.insertAfter(["0", 3], "(late) ");
      TrellisLiveEdit.test.carryOver(mine, them, "sb"); const one = them.text();
      // the other session holds all but the last letter of this device's run of typing: only that letter is carried
      const m2 = SQ.create("sd", base); m2.insertAfter(["0", base.length - 1], " and keeps on running!");
      const t2 = SQ.create("se", "The quick brown fox jumps and keeps on running"); t2.insertAfter(null, "(late) ");
      TrellisLiveEdit.test.carryOver(m2, t2, "sd");
      return [one, t2.text()];
    });
    ok(carried[0] === "Now (late) The quick brown fox jumps and keeps" && carried[1] === "(late) The quick brown fox jumps and keeps on running!", "own typing the other session already holds (all of it, or all but its end) is not carried over twice: " + JSON.stringify(carried));
    // Bob's screen holds an older copy of the paragraph (as if a save had not reached him): his session starts from other
    // text than Alice's, so the two devices hold two sessions for one block
    await B.ev(pid => { const ed = document.querySelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`); const t = document.createTreeWalker(TrellisLive.blocks(ed)[1], NodeFilter.SHOW_TEXT).nextNode(); t.nodeValue += " (his copy)"; }, pid);
    await caret(A, pid, 1, 0); await caret(B, pid, 1, 4);
    await Promise.all([type(A, "[a] ", 50), type(B, "[b] ", 50)]);
    const r = await converged(devs, pid, 1);
    ok(r.text.includes("[a] ") && r.text.includes("[b] ") && r.text.includes("(his copy)"), "the two sessions became one and nothing was dropped: " + JSON.stringify(r.text));
    ok((await A.ev(() => TrellisLiveEdit.T.yielded)) + (await B.ev(() => TrellisLiveEdit.T.yielded)) === 1, "exactly one device gave way to the other's session");
    await Promise.all([type(A, "x", 40), type(B, "y", 40)]);
    const r2 = await converged(devs, pid, 1);
    ok(r2.text.includes("[a] x") && r2.text.includes("[b] y"), "and both keep typing in the one session: " + JSON.stringify(r2.text));
    await settle(devs, ws);
    const bodies = await Promise.all(devs.map(D => storedBody(D, pid)));
    ok(bodies[0] === bodies[1] && bodies[0].includes(r2.text), "both stores hold it");
  });

  await T("LE-05", async ({ ok, dev }) => {
    const { devs, ws, pid } = await team(dev, ["editor"]); const [A, B] = devs;
    for (const D of devs) { await ready(D, ws); await openPage(D, ws, pid); }
    // A's first op message takes 5.5 s to be taken (a slow server, a busy device): longer than the 4 s after which unsent ops
    // count as stale. The ops A types meanwhile wait behind it and must still reach B (they were dropped with the session)
    await A.ev(() => { const send = TrellisLive.send; let slowed = false; TrellisLive.send = function (ws, msg) { if (msg && msg.kind === "op" && !slowed) { slowed = true; return new Promise(r => setTimeout(r, 5500)).then(() => send.apply(this, arguments)); } return send.apply(this, arguments); }; });
    await caret(A, pid, 1, -1);
    await type(A, " slow", 50); await A.p.waitForTimeout(4500); await type(A, " and steady", 50);
    const r = await converged(devs, pid, 1, 20000);
    ok(r.text === "The quick brown fox jumps slow and steady", "typing queued behind a slow message reaches the other device: " + JSON.stringify(r.text));
    ok(!(await A.ev(() => TrellisLiveEdit.T.drops.stale)), "the session was not dropped as stale while its message was still being taken");
    // B types into the session while its live stream is reconnecting (the editor is not live for a moment, so the change hook
    // makes no ops): those letters still reach A through the session, within a few seconds, not only by the later save
    await caret(B, pid, 1, 0); await type(B, "Look: ", 50);
    await converged(devs, pid, 1, 15000);
    await B.ev(() => { window.__isLive = TrellisLive.isLive; TrellisLive.isLive = () => false; });
    await type(B, "a ", 50);
    await B.ev(() => { TrellisLive.isLive = window.__isLive; });
    const r2 = await converged(devs, pid, 1, 3000);
    ok(r2.text === "Look: a The quick brown fox jumps slow and steady", "letters typed while the stream was reconnecting are sent once it is back: " + JSON.stringify(r2.text));
    // A's stream is down for 7 s (longer than the 4 s stale limit) while A and B both type in the paragraph: A's ops wait for the
    // stream instead of the session being dropped (the save path would then keep one device's copy), and both words survive
    const stale0 = await A.ev(() => TrellisLiveEdit.T.drops.stale || 0);
    await caret(A, pid, 1, -1); await type(A, "!", 50); await converged(devs, pid, 1, 15000);
    await A.ev(() => { window.__lv = { isLive: TrellisLive.isLive, send: TrellisLive.send }; TrellisLive.isLive = () => false; TrellisLive.send = () => Promise.resolve(false); });
    await Promise.all([type(A, " ok", 50), (async () => { await caret(B, pid, 1, 0); await type(B, "Hi ", 50); })()]);
    await A.p.waitForTimeout(7000);
    await A.ev(() => { TrellisLive.isLive = window.__lv.isLive; TrellisLive.send = window.__lv.send; });
    const r3 = await converged(devs, pid, 1, 25000);
    ok(r3.text === "Hi Look: a The quick brown fox jumps slow and steady! ok", "typing held while the stream was down for 7 s arrives, and nothing is lost: " + JSON.stringify(r3.text));
    ok((await A.ev(() => TrellisLiveEdit.T.drops.stale || 0)) === stale0, "the session waited for the stream instead of being dropped as stale");
  });

  await T("LE-06", async ({ ok, dev }) => {
    const { devs, ws, pid } = await team(dev, ["editor"]); const [A, B] = devs;
    for (const D of devs) { await ready(D, ws); await openPage(D, ws, pid); }
    await caret(A, pid, 1, -1); await type(A, " alpha", 50);
    await converged(devs, pid, 1, 15000);
    // B's editor is off the page for a moment while the session runs (drawn anew), and comes back showing an older copy of
    // the paragraph (a synced save from before the typing): the session waits for the editor and takes its block back
    await B.ev(pid => { const ed = document.querySelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`); window.__le6 = { ed, host: ed.parentNode, next: ed.nextSibling }; ed.remove(); }, pid);
    await B.p.waitForTimeout(1300); // longer than the 1 s tick: the session finds no editor for its block
    const shown = await B.ev(() => { const { ed, host, next } = window.__le6; const t = document.createTreeWalker(TrellisLive.blocks(ed)[1], NodeFilter.SHOW_TEXT).nextNode(); t.nodeValue = "The quick brown fox jumps"; host.insertBefore(ed, next); return TrellisLive.blocks(ed)[1].textContent; });
    ok(shown === "The quick brown fox jumps", "B's editor is back, showing the older copy: " + JSON.stringify(shown));
    const r = await converged(devs, pid, 1, 4000);
    ok(r.text === "The quick brown fox jumps alpha", "the session takes its block back within seconds: " + JSON.stringify(r.text));
    await caret(B, pid, 1, 0); await type(B, "Z ", 50);
    const r2 = await converged(devs, pid, 1, 8000);
    ok(r2.text === "Z The quick brown fox jumps alpha", "and both keep typing in the one session: " + JSON.stringify(r2.text));
    ok(!(await B.ev(() => TrellisLiveEdit.T.drops.gone)), "the session was not ended when the editor was drawn anew");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
