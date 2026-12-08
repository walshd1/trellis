/* The live channel of shared spaces in three browsers (docs/P2P-MULTIUSER-PLAN.md 2.7, step S6; CONTRACT.md "Live channel";
   js/spaces/live.js, server/src/live.js; the real Trellis Sync server as a child process with TRELLIS_SYNC_SPACES=1 serving the app).
   LIVE-01 owner, editor and viewer in one space, all on the same page: each one's live stream is up; the others' avatars
           appear within 500 ms of a member opening the page; the editor's and the viewer's carets (and the editor's
           selection) appear on the owner's screen within 500 ms, inside the right block; the owner's own edit before the
           editor's caret keeps the caret after the same text (positions survive edits); a caret goes when its member leaves
           the record; member names are shown as text only (a name with markup stays text)
   LIVE-02 an edit by the editor reaches the owner and the viewer through the "changed" event (well inside the 30 s poll; no
           sync started by hand); removing the viewer closes its stream at once (its device marks the space removed), and its
           avatar leaves the others' screens
   LIVE-03 whiteboard presence (S9-lite): the editor's pointer and selection on a board of the space show on the owner's board
   LIVE-04 a server without the live channel (TRELLIS_SYNC_LIVE=0): the streams stay off, the space syncs as before, no errors
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/live.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "live-smoke-alice-0123456789abcdef", TOKEN_B = "live-smoke-bob-0123456789abcdef", TOKEN_C = "live-smoke-carol-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "live-smoke-"));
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
  await p.evaluate(() => Lazy.load("whiteboard")); // the canvas is a Lazy group
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.debounceMs = 300; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
async function inviteLink(D, ws, role) {
  const r = await D.ev(([ws, role]) => TrellisSpaces.api(ws, "POST", TrellisSpaces.spacePath(ws, "/invites"), { role, mode: "link", expiresIn: 3600, maxUses: 1 }).then(x => TrellisSpaces.linkOf(TrellisSpaces.get(ws).host, TrellisSpaces.get(ws).spaceId, x.secret)), [ws, role]);
  return r;
}
async function join(D, link, ws) {
  await D.ev(link => TrellisSpaces.join(link, {}), link);
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && s.status === "active"; }, ws, { timeout: 15000 });
  await spSync(D, ws);
}
const liveUp = (D, ws) => D.p.waitForFunction(ws => typeof TrellisLive === "object" && TrellisLive && TrellisLive.state(ws) === "live", ws, { timeout: 15000 });
/** Wait in the page for a selector; resolves the page's own Date.now() when it appeared (a MutationObserver: no polling delay). */
const seenAt = (D, sel, ms = 5000) => D.ev(([sel, ms]) => new Promise((res, rej) => { if (document.querySelector(sel)) return res(Date.now()); const mo = new MutationObserver(() => { if (document.querySelector(sel)) { mo.disconnect(); res(Date.now()); } }); mo.observe(document.body, { childList: true, subtree: true }); setTimeout(() => { mo.disconnect(); rej(new Error("not seen: " + sel)); }, ms); }), [sel, ms]);
const goneAt = (D, sel, ms = 5000) => D.ev(([sel, ms]) => new Promise((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (!document.querySelector(sel)) { clearInterval(i); res(Date.now()); } else if (Date.now() - t0 > ms) { clearInterval(i); rej(new Error("still there: " + sel)); } }, 20); }), [sel, ms]);
/** Put D's caret (or a selection) in the page editor: block index bi, offsets a..b of its text. */
const caret = (D, pid, bi, a, b = a) => D.ev(([pid, bi, a, b]) => {
  const ed = document.querySelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`); const blk = TrellisLive.blocks(ed)[bi];
  const tw = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT); const t = tw.nextNode();
  ed.focus(); const r = document.createRange(); r.setStart(t, a); r.setEnd(t, b); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  document.dispatchEvent(new Event("selectionchange")); return Date.now();
}, [pid, bi, a, b]);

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
/** Owner A with a space, editor B and viewer C; a page "Plan" in the space; everyone synced. */
async function threePeople(dev, h, names = ["Alice", "Bob", "Carol"]) {
  const A = await dev(names[0], TOKEN_A), B = await dev(names[1], TOKEN_B), C = await dev(names[2], TOKEN_C);
  const ws = await A.ev(() => TrellisSpaces.create({ name: "Live team" }).then(r => r.wsId));
  const pid = await A.ev(ws => { OrgWs.switchTo(ws); const t = createTask({ title: "Shared task", status: "next" }); saveTask(t); return AFP.create({ title: "Plan", body: "First paragraph here\n\nPara two of the plan\n\nThird one", workspaceId: ws }).id; }, ws);
  await spSync(A, ws);
  await join(B, await inviteLink(A, ws, "editor"), ws);
  await join(C, await inviteLink(A, ws, "viewer"), ws);
  return { A, B, C, ws, pid };
}
const member = (D, ws) => D.ev(ws => TrellisSpaces.get(ws).memberId, ws);
const openPage = (D, ws, pid) => D.ev(([ws, pid]) => { OrgWs.switchTo(ws); const t = Date.now(); go("page-" + pid); return t; }, [ws, pid]);

(async () => {
  browser = await chromium.launch();
  await T("LIVE-01", async ({ ok, dev, h }) => {
    const { A, B, C, ws, pid } = await threePeople(dev, h, ["Alice", "Bob <b>bold</b>", "Carol"]);
    for (const D of [A, B, C]) await liveUp(D, ws);
    ok(true, "all three devices have their live stream up (js/spaces/live.js loaded on demand)");
    const [mb, mc] = [await member(B, ws), await member(C, ws)];
    await openPage(A, ws, pid);
    await A.p.waitForSelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`);
    const wB = seenAt(A, `.live-peers [data-live-member="${mb}"]`);
    const tB = await openPage(B, ws, pid);
    const dtB = (await wB) - tB;
    ok(dtB < 500, `the owner sees the editor's avatar on the page within 500 ms (${dtB} ms)`);
    const wC = seenAt(A, `.live-peers [data-live-member="${mc}"]`);
    const tC = await openPage(C, ws, pid);
    const dtC = (await wC) - tC;
    ok(dtC < 500, `and the viewer's (${dtC} ms)`);
    await B.p.waitForSelector(`.live-peers [data-live-member="${await member(A, ws)}"]`, { timeout: 3000 });
    ok(true, "the editor sees the owner's avatar too");
    const av = await A.ev(mb => { const a = document.querySelector(`.live-peers [data-live-member="${mb}"]`); return { text: a.textContent, title: a.title, html: a.innerHTML }; }, mb);
    ok(av.title === "Bob <b>bold</b>" && !/<b>/.test(av.html) && av.text === "BB", "a member name with markup is shown as text: " + JSON.stringify(av));
    // carets
    await B.p.waitForSelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`);
    const wCaret = seenAt(A, `.live-caret[data-live-member="${mb}"]`);
    const tCaret = await caret(B, pid, 1, 4);
    const dtCaret = (await wCaret) - tCaret;
    ok(dtCaret < 500, `the editor's caret appears on the owner's screen within 500 ms (${dtCaret} ms)`);
    const where = () => A.ev(([pid, mb]) => {
      const c = document.querySelector(`.live-caret[data-live-member="${mb}"]`); if (!c) return null; const cr = c.getBoundingClientRect();
      const ed = document.querySelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`); const blk = TrellisLive.blocks(ed)[1]; const br = blk.getBoundingClientRect();
      const t = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT).nextNode(); const txt = t.nodeValue; const at = txt.indexOf("Para") + 4; const r = document.createRange(); r.setStart(t, at); r.collapse(true); const want = r.getBoundingClientRect();
      return { inBlock: cr.top >= br.top - 2 && cr.bottom <= br.bottom + 2, dx: Math.abs(cr.left + 1 - want.left), approx: c.classList.contains("live-approx"), txt };
    }, [pid, mb]);
    let w = await where();
    ok(w && w.inBlock && w.dx < 3 && !w.approx, "the caret sits in the second block after \"Para\": " + JSON.stringify(w));
    const wSel = seenAt(A, ".live-sel");
    await caret(B, pid, 1, 0, 8);
    await wSel;
    ok(true, "the editor's selection is shown as a highlight");
    await caret(B, pid, 1, 4);
    await A.p.waitForFunction(() => !document.querySelector(".live-sel"), null, { timeout: 2000 });
    // the viewer's caret (viewers may send cursors)
    const wCc = seenAt(A, `.live-caret[data-live-member="${mc}"]`);
    const tCc = await caret(C, pid, 2, 2);
    const dtCc = (await wCc) - tCc;
    ok(dtCc < 500, `the viewer's caret appears too (${dtCc} ms)`);
    // the owner edits the same block before the editor's caret: the caret stays after the same text
    await A.ev(pid => { const ed = document.querySelector(`#viewBody .afp-seg[data-afp-doc="${pid}"] .afe-ed`); const blk = TrellisLive.blocks(ed)[1]; const t = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT).nextNode(); t.nodeValue = "New words. " + t.nodeValue; ed.dispatchEvent(new InputEvent("input", { bubbles: true })); }, pid);
    await A.p.waitForTimeout(150);
    w = await where();
    ok(w && w.inBlock && w.dx < 3 && w.approx && /^New words\. Para/.test(w.txt), "after the owner's own edit the caret is still right after \"Para\" (placed by its context): " + JSON.stringify(w));
    // leaving the record drops the caret and the avatar
    await B.ev(() => go("next"));
    await goneAt(A, `.live-caret[data-live-member="${mb}"]`, 2000);
    await goneAt(A, `.live-peers [data-live-member="${mb}"]`, 2000);
    ok(true, "when the editor leaves the page its caret and avatar go");
    ok(!(await A.ev(() => [...document.querySelectorAll(".live-name")].some(x => x.children.length))), "caret labels hold text only");
  });

  await T("LIVE-02", async ({ ok, dev, h }) => {
    const { A, B, C, ws, pid } = await threePeople(dev, h);
    for (const D of [A, B, C]) await liveUp(D, ws);
    for (const D of [A, C]) await openPage(D, ws, pid);
    const tid = await A.ev(() => Object.values(Store.all("tasks")).find(t => t.title === "Shared task").id);
    await B.p.waitForFunction(id => !!Store.get("tasks", id), tid, { timeout: 5000 });
    const before = await A.ev(ws => { const s = TrellisSpaces.get(ws); return s.lastSyncAt || 0; }, ws);
    const t0 = await B.ev(id => { const t = Store.get("tasks", id); t.title = "Edited by Bob"; saveTask(t); return Date.now(); }, tid);
    const tA = await A.ev(id => new Promise((res, rej) => { const st = Date.now(); const i = setInterval(() => { const t = Store.get("tasks", id); if (t && t.title === "Edited by Bob") { clearInterval(i); res(Date.now()); } else if (Date.now() - st > 8000) { clearInterval(i); rej(new Error("no change")); } }, 20); }), tid);
    const tC = await C.ev(id => new Promise((res, rej) => { const st = Date.now(); const i = setInterval(() => { const t = Store.get("tasks", id); if (t && t.title === "Edited by Bob") { clearInterval(i); res(Date.now()); } else if (Date.now() - st > 8000) { clearInterval(i); rej(new Error("no change")); } }, 20); }), tid);
    const dA = tA - t0, dC = tC - t0;
    ok(dA < 4000 && dC < 4000, `the editor's edit reached the owner (${dA} ms) and the viewer (${dC} ms) through "changed" (300 ms save debounce here; the poll is every 30 s)`);
    const recv = await A.ev(() => TrellisLive.T.recv);
    ok(recv > 0 && (await A.ev(ws => TrellisSpaces.get(ws).lastSyncAt, ws)) > before, "the owner's sync ran on its own after a live event");
    // removing the viewer: its stream closes at once
    const mc = await member(C, ws);
    await A.p.waitForSelector(`.live-peers [data-live-member="${mc}"]`, { timeout: 3000 });
    const tr = await A.ev(([ws, mc]) => TrellisSpaces.api(ws, "DELETE", TrellisSpaces.spacePath(ws, "/members/" + mc)).then(() => Date.now()), [ws, mc]);
    const off = await C.ev(ws => new Promise((res, rej) => { const st = Date.now(); const i = setInterval(() => { if (TrellisLive.state(ws) !== "live" && TrellisSpaces.get(ws).status === "removed") { clearInterval(i); res(Date.now()); } else if (Date.now() - st > 5000) { clearInterval(i); rej(new Error("still " + TrellisLive.state(ws) + " / " + TrellisSpaces.get(ws).status)); } }, 20); }), ws);
    ok(off - tr < 1500, `the removed viewer's stream closed and its device marks the space removed (${off - tr} ms)`);
    await goneAt(A, `.live-peers [data-live-member="${mc}"]`, 2000);
    ok(true, "the removed member's avatar left the owner's screen");
    const r = await fetch(h.base + "/v1/live", { headers: { Authorization: "Bearer " + (await C.ev(ws => TrellisVault.peek("space:" + ws), ws)) } });
    ok(r.status === 401, "and its token opens no stream");
  });

  await T("LIVE-03", async ({ ok, dev, h }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await A.ev(() => TrellisSpaces.create({ name: "Boards" }).then(r => r.wsId));
    const pid = await A.ev(ws => { OrgWs.switchTo(ws); const id = AFP.create({ title: "Board", body: "", workspaceId: ws }).id; AFP.update(id, { mode: "edgeless", edgeless: [{ id: "e1", type: "shape", kind: "rect", x: 100, y: 100, w: 120, h: 80, style: { fill: "white", stroke: "black", sw: 2 } }] }); return id; }, ws);
    await spSync(A, ws);
    await join(B, await inviteLink(A, ws, "editor"), ws);
    for (const D of [A, B]) { await liveUp(D, ws); await openPage(D, ws, pid); await D.p.waitForSelector("#viewBody .edg-svg", { timeout: 10000 }); }
    const mb = await member(B, ws);
    await B.ev(() => Edgeless._.select(["e1"]));
    const box = await B.p.locator("#viewBody .edg-svg").boundingBox();
    const w = seenAt(A, `.live-ptr[data-live-member="${mb}"]`);
    await B.p.mouse.move(box.x + 300, box.y + 260); await B.p.mouse.move(box.x + 310, box.y + 270);
    await w;
    ok(true, "the editor's pointer shows on the owner's board");
    ok(await A.ev(() => !!document.querySelector(".live-esel")), "and the element it selected is outlined");
    const pos = await A.ev(([mb]) => { const p = document.querySelector(`.live-ptr[data-live-member="${mb}"]`).getBoundingClientRect(); const sr = Edgeless.state.svg.getBoundingClientRect(); const c = TrellisLive.cursors(TrellisSpaces.openWs()).find(x => x.member === mb); const s = Edgeless._.toScreen(c.canvas.x, c.canvas.y); return { dx: Math.abs(p.left + 2 - (sr.left + s.x)), dy: Math.abs(p.top + 2 - (sr.top + s.y)) }; }, [mb]);
    ok(pos.dx < 3 && pos.dy < 3, "at the board position it was sent for: " + JSON.stringify(pos));
  });

  await T("LIVE-04", async ({ ok, dev, h }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await A.ev(() => TrellisSpaces.create({ name: "No live" }).then(r => r.wsId));
    await A.ev(ws => { OrgWs.switchTo(ws); const t = createTask({ title: "Plain", status: "next" }); saveTask(t); }, ws);
    await spSync(A, ws);
    await join(B, await inviteLink(A, ws, "editor"), ws);
    await A.p.waitForFunction(() => typeof TrellisLive === "object" && TrellisLive, null, { timeout: 10000 });
    await A.p.waitForTimeout(1500);
    ok((await A.ev(ws => TrellisLive.state(ws), ws)) === "off" && (await B.ev(ws => typeof TrellisLive === "object" && TrellisLive ? TrellisLive.state(ws) : "off", ws)) === "off", "without /v1/live on the server the streams stay off");
    ok(await B.ev(() => Object.values(Store.all("tasks")).some(t => t.title === "Plain")), "and the space syncs as before");
  }, { env: { TRELLIS_SYNC_LIVE: "0" } });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
