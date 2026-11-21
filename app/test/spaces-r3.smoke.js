/* Round-3 audit fixes for shared spaces in the browser (docs/benchmarks/FULL-PLANE.md and FULL-ANYTYPE.md, "Round-3 fixes";
   js/docs-publish.js, js/spaces.js, js/spaces-ui.js; the real Trellis Sync server as a child process with
   TRELLIS_SYNC_SPACES=1 serving the app). Every test failed before its fix.
   R3S-01 (Plane bug 1) an editor with a personal server token of their own cannot publish the space's project view: no
          Share control, the publish call is refused on the device, nothing lands on any server; the owner publishes it
          into the space's namespace (not her personal one) and the public page shows the space's item.
   R3S-02 (Plane bug 2) two people in a space with the same page open: A types in paragraph 1, B in paragraph 3, both sync;
          each open editor takes in the other's paragraph without being rebuilt (the caret stays in its paragraph), then
          each types again: all four edits survive on both devices and on the server.
   R3S-03 (Plane bug 2, personal sync) the same with one person's two devices on the personal sync server.
   R3S-04 (Plane bug 4, AFFiNE B3) a commenter clicks into the work item's comment box with the mouse and posts a comment
          that reaches the owner; in a page, a mouse double-click selects a word (read-only blocks edits, not selection) and
          typing changes nothing.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/spaces-r3.smoke.js   (ONLY=R3S-01,… runs some) */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "spaces-r3-alice-0123456789abcdef", TOKEN_B = "spaces-r3-bob-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extra = {}) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "spaces-r3-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, extra);
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** A person's browser: their own context and personal sync server token. */
async function device(h, name, token, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm, live]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = !live; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name, !!o.live]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncP = async D => { const r = await D.ev(() => syncNow("selfhosted-web").then(x => ({ delta: x.delta || null }), e => ({ err: String((e && (e.message || e.code)) || e) }))); await settle(D); if (r.err) throw new Error(D.name + ": personal sync failed: " + r.err); return r; };
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const tokenOf = (D, ws) => D.ev(ws => TrellisVault.peek("space:" + ws), ws);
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

const T = async (id, fn, opts = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(opts.env || {}); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token, o) => { const D = await device(h, name, token, o); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};
/** Owner A with a space: returns its workspace id (the space workspace is open on A). */
async function ownerWithSpace(A, name) {
  const ws = await A.ev(nm => TrellisSpaces.create({ name: nm }).then(r => r.wsId), name);
  await A.ev(ws => OrgWs.switchTo(ws), ws);
  return ws;
}

/* Two devices with page pg open in the page editor: the auditor's sequence (FULL-PLANE round 3, R3-CO-02). */
const ED = pg => `#viewBody .afp-doc[data-afp-page="${pg}"] .afp-seg [contenteditable=true]`;
async function typeAt(D, pg, word, txt) {
  const box = await D.ev(([sel, word]) => { for (const ed of document.querySelectorAll(sel)) { const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf(word); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + word.length - 1); r.setEnd(n, i + word.length); const b = r.getBoundingClientRect(); return { x: b.right - 1, y: b.y + b.height / 2 }; } } } return null; }, [ED(pg), word]);
  if (!box) throw new Error(D.name + ": no '" + word + "' in the editor");
  await D.p.mouse.click(box.x, box.y); await D.p.keyboard.press("End"); await D.p.keyboard.type(txt, { delay: 10 });
}
const bodyOf = (D, pg) => D.ev(pg => AFP.get(pg).body, pg);
const shown = (D, pg) => D.ev(sel => [...document.querySelectorAll(sel)].map(e => e.innerText).join(" / "), ED(pg));
async function twoEditors({ ok, A, B, pg, sync }) {
  for (const D of [A, B]) { await D.ev(pg => go("page-" + pg), pg); await D.p.waitForSelector(ED(pg), { timeout: 10000 }); await D.ev(sel => { document.querySelector(sel).dataset.r3mark = "1"; }, ED(pg)); }
  await typeAt(A, pg, "Intro", " (Alice)"); await typeAt(B, pg, "End", " (Bob)");
  for (const D of [A, B]) await D.ev(() => W9P.flush());
  await sync();
  const a = await bodyOf(A, pg), b = await bodyOf(B, pg);
  ok(a === b && /\(Alice\)/.test(a) && /\(Bob\)/.test(a), "both edits merge into one body on both devices: " + JSON.stringify([a, b]));
  const domA = await shown(A, pg), domB = await shown(B, pg);
  ok(/\(Bob\)/.test(domA) && /\(Alice\)/.test(domB), "each open editor shows the other's paragraph: " + JSON.stringify([domA, domB]));
  const kept = await A.ev(sel => { const ed = document.querySelector(sel); const s = getSelection(); const n = s.anchorNode; const p = n && (n.nodeType === 3 ? n.parentElement : n).closest("p"); return { same: !!ed && ed.dataset.r3mark === "1", focus: !!ed && ed.contains(document.activeElement) || ed === document.activeElement, caretIn: p ? p.textContent : null }; }, ED(pg));
  ok(kept.same && kept.focus && /Intro \(Alice\)/.test(kept.caretIn || ""), "Alice's editor was patched in place: same editor, still focused, caret still in her paragraph: " + JSON.stringify(kept));
  // each types again in the editor that was open all along
  await typeAt(A, pg, "(Alice)", " more"); await typeAt(B, pg, "(Bob)", " again");
  for (const D of [A, B]) { await D.ev(() => W9P.flush()); await D.p.waitForTimeout(100); }
  const a1 = await bodyOf(A, pg), b1 = await bodyOf(B, pg);
  ok(/\(Bob\)/.test(a1) && /\(Alice\)/.test(b1), "a keystroke in an open editor keeps the other person's merged text: " + JSON.stringify([a1, b1]));
  await sync();
  const a2 = await bodyOf(A, pg), b2 = await bodyOf(B, pg);
  ok(a2 === b2 && ["Intro (Alice) more", "Middle", "End (Bob) again"].every(s => a2.includes(s)), "after the next sync both devices hold all four edits: " + JSON.stringify([a2, b2]));
}

(async () => {
  browser = await chromium.launch();

  await T("R3S-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Mobile app");
    const pid = await A.ev(() => { const p = createProject({ name: "Mobile app v2" }); const t = createTask({ title: "Login screen", status: "next", projectId: p.id }); saveTask(t); return p.id; });
    ok(await A.ev(([pid, ws]) => S.projects[pid].workspaceId === ws, [pid, ws]), "the project belongs to the space");
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor", "link"), ws);
    await spSync(B, ws); await syncP(B);
    await B.ev(ws => OrgWs.switchTo(ws), ws);
    await B.ev(pid => go("project-" + pid), pid);
    await B.p.waitForSelector("#viewHead .pj-actions, #viewBody .pj-actions", { timeout: 10000 });
    ok(await B.ev(pid => !!S.projects[pid] && Object.values(S.tasks).some(t => t.title === "Login screen"), pid), "Bob (editor) has the space's project and its item");
    ok(!(await B.p.$(".dxp-share")), "no Share button on the space project's header for an editor");
    // the auditor's path: the publish call itself, with Bob's own personal server and token configured
    const r = await B.ev(pid => DXP.publish("view:project:" + pid).then(it => ({ url: it && it.url }), e => ({ err: e.message, denied: !!e.denied })), pid);
    ok(!r.url && r.denied, "the publish call is refused on Bob's device: " + JSON.stringify(r));
    await B.ev(pid => DXP.open("view:project:" + pid), pid);
    await B.p.waitForSelector("#modalWrap .dxp", { timeout: 5000 });
    const dlg = await B.ev(() => ({ note: (document.querySelector("#modalWrap .dxp-admins") || {}).textContent || "", publish: !!document.querySelector('#modalWrap [data-act="dxp-publish"]') }));
    ok(/Only admins of Mobile app/.test(dlg.note) && !dlg.publish, "the Share dialog says only admins publish and has no Publish button: " + JSON.stringify(dlg));
    await B.ev(() => closeModal());
    const pg = await B.ev(() => { const p = AFP.create({ title: "Space notes", body: "Hello" }); return p.id; });
    ok(await B.ev(pg => !AFP.moreItems.map(f => f(AFP.get(pg), (a, i, l) => `<button data-act="${a}" data-v="${pg}">${l}</button>`)).join("").includes("dxp-open"), pg), "no Share and publish… in a space page's More menu for an editor");
    const pB = await api(h, "GET", "/v1/publish", TOKEN_B);
    ok(pB.status === 200 && pB.json.items.length === 0, "nothing was published in Bob's personal namespace");
    // the owner publishes from the app: the space's member token and namespace
    await A.ev(pid => go("project-" + pid), pid);
    await A.p.waitForSelector(".dxp-share", { timeout: 10000 });
    const it = await A.ev(pid => DXP.publish("view:project:" + pid).then(x => ({ url: x.url }), e => ({ err: e.message })), pid);
    ok(!!it.url, "the owner publishes the space's project view: " + JSON.stringify(it));
    const tokA = await tokenOf(A, ws);
    const inSpace = await api(h, "GET", "/v1/publish", tokA), inPersonal = await api(h, "GET", "/v1/publish", TOKEN_A);
    ok(inSpace.json.items.length === 1 && inPersonal.json.items.length === 0, "the copy is in the space's namespace, not the owner's personal one: " + JSON.stringify([inSpace.json.items.length, inPersonal.json.items.length]));
    const html = await (await fetch(it.url)).text();
    ok(/Login screen/.test(html), "the public page shows the space's item");
    ok((await api(h, "GET", "/v1/publish", await tokenOf(B, ws))).status === 403, "Bob's member token still cannot list the space's published items");
  });

  await T("R3S-02", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await ownerWithSpace(A, "Docs team");
    const pg = await A.ev(() => { const p = AFP.create({ title: "Plan", body: "Intro\n\nMiddle\n\nEnd" }); W9P.flush(); return p.id; });
    await spSync(A, ws);
    await joinWith(B, await inviteLink(A, ws, "editor", "link"), ws);
    await spSync(B, ws); await B.ev(ws => OrgWs.switchTo(ws), ws);
    await twoEditors({ ok, A, B, pg, sync: async () => { await spSync(A, ws); await spSync(B, ws); await spSync(A, ws); } });
    const srv = await api(h, "GET", "/v1/data", await tokenOf(A, ws));
    const body = srv.json.pages[pg].body;
    ok(["(Alice) more", "(Bob) again"].every(s => body.includes(s)), "the space's server holds all four edits: " + JSON.stringify(body));
  });

  await T("R3S-03", async ({ h, ok, dev }) => {
    const A = await dev("Alice laptop", TOKEN_A), B = await dev("Alice phone", TOKEN_A);
    const pg = await A.ev(() => { const p = AFP.create({ title: "Plan", body: "Intro\n\nMiddle\n\nEnd" }); W9P.flush(); return p.id; });
    await syncP(A); await syncP(B);
    ok(await B.ev(pg => !!AFP.get(pg), pg), "the page reached the second device");
    await twoEditors({ ok, A, B, pg, sync: async () => { await syncP(A); await syncP(B); await syncP(A); } });
    const srv = await api(h, "GET", "/v1/data", TOKEN_A);
    const body = srv.json.pages[pg].body;
    ok(["(Alice) more", "(Bob) again"].every(s => body.includes(s)), "the personal server holds all four edits: " + JSON.stringify(body));
  });

  await T("R3S-04", async ({ h, ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), D = await dev("Dana", TOKEN_B);
    const ws = await ownerWithSpace(A, "Review team");
    const ids = await A.ev(() => { const t = createTask({ title: "Check the copy", status: "next" }); saveTask(t); const p = AFP.create({ title: "Draft", body: "The quick brown fox" }); W9P.flush(); return { t: t.id, p: p.id }; });
    await spSync(A, ws);
    await joinWith(D, await inviteLink(A, ws, "commenter", "link"), ws);
    await spSync(D, ws); await D.ev(ws => OrgWs.switchTo(ws), ws);
    await D.ev(id => { go("next"); openDrawer(id); }, ids.t);
    await D.p.waitForSelector("#drawer #d-cmt", { timeout: 10000 });
    const hit = await D.ev(() => { const el = document.querySelector("#drawer #d-cmt"); el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { pe: getComputedStyle(el).pointerEvents, hit: at === el }; });
    ok(hit.pe !== "none" && hit.hit, "the comment box takes the mouse in commenter mode: " + JSON.stringify(hit));
    await D.p.click("#drawer #d-cmt");
    ok(await D.ev(() => document.activeElement && document.activeElement.id === "d-cmt"), "a mouse click puts the caret in the comment box");
    await D.p.keyboard.type("Looks good to me", { delay: 10 }); await D.p.keyboard.press("Control+Enter");
    await D.p.waitForTimeout(300);
    for (let i = 0; i < 50; i++) { const done = await D.ev(id => (Store.get("tasks", id).comments || []).some(c => c.text === "Looks good to me"), ids.t); if (done) break; await D.p.waitForTimeout(100); }
    await spSync(A, ws);
    ok(await A.ev(id => (Store.get("tasks", id).comments || []).some(c => c.text === "Looks good to me"), ids.t), "the comment reaches the owner");
    // the page: selection works, edits do not
    await D.ev(pid => go("page-" + pid), ids.p);
    const sel = `#viewBody .afp-doc[data-afp-page="${ids.p}"] .afp-seg [contenteditable=true]`;
    await D.p.waitForSelector(sel, { timeout: 10000 });
    const box = await D.ev(sel => { const ed = document.querySelector(sel); const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf("brown"); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 2); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; } } return null; }, sel);
    await D.p.mouse.dblclick(box.x, box.y); await D.p.waitForTimeout(200);
    const picked = await D.ev(() => String(getSelection()).trim());
    ok(picked === "brown", "a double-click selects a word in the page: " + JSON.stringify(picked));
    await D.p.keyboard.type("XYZ"); await D.p.keyboard.press("Enter"); await D.p.keyboard.press("Backspace"); await D.p.waitForTimeout(500);
    const after = await D.ev(([sel, pid]) => ({ dom: document.querySelector(sel).innerText.trim(), body: (W9P.flush(), AFP.get(pid).body) }), [sel, ids.p]);
    ok(after.dom === "The quick brown fox" && after.body === "The quick brown fox", "typing in the page changes nothing: " + JSON.stringify(after));
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
