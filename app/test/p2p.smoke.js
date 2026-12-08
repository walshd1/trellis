/* Direct sync between devices in real browsers (docs/P2P-MULTIUSER-PLAN.md step P4; CONTRACT.md "Peer sync"; js/spaces/p2p.js,
   js/spaces/p2p-app.js, js/spaces/p2p-ui.js, js/spaces/peer-rtc.js over js/spaces/peer-sync.js and lib/peer-proto.js). Each device is its own Playwright
   Chromium context; the app comes from a plain static file server (no Trellis server anywhere), and the WebRTC connections
   use host candidates only (no STUN), so they stay on this machine.
   P2P-01 two browsers: A turns on the Labs switch, creates a group (the recovery code is shown once), shows a pairing offer
          (text and a QR code of version ≤ 20); B pastes it and shows its answer; A pastes the answer; both screens show the
          other device's fingerprint and the person confirms on each; B ends up in A's signed roster. With the file server
          stopped, an edit on A reaches B and one on B reaches A. A restarts (page reload): its roster, group key and batch
          store come back from IndexedDB (B's batches included), a new offer/answer pair connects them again and an edit
          travels. A removes B: the roster rotates to epoch 2 (B gets no key for it), B's session closes, B's later batch is
          refused by A (cutoff, even offered directly), and B's next sync offer is refused (unknown peer).
   P2P-02 three browsers: A pairs B; B unlocks the admin key with the recovery code and pairs C, so only the A–B and B–C
          links exist. A's edit reaches C through B (B forwards A's origin-signed batches). Then B holds back A's batches
          (and sends no snapshot) while forwarding its own: C sees that it lacks A's changes (withheld, shown on its screen);
          once A and C connect, C gets them from A and the warning goes.
   Run: node app/test/p2p.smoke.js   (ONLY=P2P-01 to run one case) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const http = require("http");
const APP_DIR = path.resolve(__dirname, "..");
let n = 0; const fails = []; let browser;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

/** A static file server for the app (stop() closes it and every open socket; start(port) brings it back on that port). */
function fileServer() {
  const sockets = new Set(); let srv = null; let port = 0;
  const handler = (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p === "/") p = "/index.html";
    const f = path.join(APP_DIR, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
    if (!f.startsWith(APP_DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(f).pipe(res);
  };
  return {
    get base() { return `http://127.0.0.1:${port}`; },
    start: p => new Promise(r => { srv = http.createServer(handler); srv.on("connection", s => { sockets.add(s); s.on("close", () => sockets.delete(s)); }); srv.listen(p || 0, "127.0.0.1", () => { port = srv.address().port; r(); }); }),
    stop: () => new Promise(r => { if (!srv) return r(); sockets.forEach(s => s.destroy()); srv.close(() => r()); srv = null; }),
    get up() { return !!srv; },
  };
}
async function device(fsrv, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(fsrv.base) ? r.continue() : r.abort()));
  await p.goto(fsrv.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(nm => { TrellisStorage.meta.set("deviceName", nm); TrellisStorage.meta.set("p2p", { on: true }); }, name);
  const D = { p, ctx, name, ev: (f, a) => p.evaluate(f, a) };
  return D;
}
const openP2p = async D => { await D.ev(() => TrellisP2P.open()); await D.p.waitForSelector("[data-p2p]", { timeout: 15000 }); await D.p.waitForFunction(() => typeof TrellisP2PApp === "object" && !!TrellisP2PApp.current, null, { timeout: 15000 }); };
const kidOf = D => D.ev(() => TrellisIdentity.get().then(x => x.kid));
const nodeOf = D => D.ev(() => TrellisCrdt.node);
const titles = D => D.ev(() => Object.values(Store.all("tasks")).filter(t => !t.deletedAt).map(t => t.title).sort());
const addTask = (D, title) => D.ev(t => { const x = createTask({ title: t }); saveTask(x); return x.id; }, title);
const waitTitle = (D, title, ms = 20000) => D.p.waitForFunction(t => Object.values(Store.all("tasks")).some(x => x.title === t && !x.deletedAt), title, { timeout: ms });
const sessions = D => D.ev(() => TrellisP2PApp.current.sessions().length);
const waitSessions = (D, k, ms = 20000) => D.p.waitForFunction(k => TrellisP2PApp.current && TrellisP2PApp.current.sessions().length >= k, k, { timeout: ms });
const outText = async D => { await D.p.waitForSelector("#p2p-out", { timeout: 20000 }); return D.p.inputValue("#p2p-out"); };
async function pasteInto(D, form, text) { await D.p.fill(`form[data-form="${form}"] textarea[name="code"]`, text); await D.p.click(`form[data-form="${form}"] button.primary`); }

/** A (admin unlocked) pairs B through the screens. → {offer, answer} */
async function pair(A, B, ok) {
  await A.p.click('[data-act="p2p-pair"]'); const offer = await outText(A);
  ok(/^TRELLIS-P2P:[0-9A-Z $%*+\-./:]+$/.test(offer), `${A.name} shows a pairing offer as base45 text (${offer.length} characters)`);
  const qv = await A.p.getAttribute("[data-p2p-qr]", "data-p2p-qr"); ok(Number(qv) >= 1 && Number(qv) <= 20, `${A.name}'s offer is also a QR code of version ${qv} (≤ 20)`);
  await openP2p(B); await pasteInto(B, "p2p-answer", offer); const answer = await outText(B);
  ok(/^TRELLIS-P2P:/.test(answer) && answer !== offer, `${B.name} pastes it and shows an answer`);
  await pasteInto(A, "p2p-accept", answer);
  const kidB = await kidOf(B), kidA = await kidOf(A);
  await A.p.waitForSelector('[data-p2p-ask="add"]', { timeout: 20000 });
  const fpA = (await A.p.textContent("[data-p2p-fp]")).replace(/\s/g, "");
  ok(fpA === kidB, `${A.name}'s screen asks to add the device with ${B.name}'s fingerprint`);
  await A.p.click('[data-act="p2p-yes"]');
  await B.p.waitForSelector('[data-p2p-ask="join"]', { timeout: 20000 });
  const fpB = (await B.p.textContent("[data-p2p-fp]")).replace(/\s/g, "");
  ok(fpB === kidA, `${B.name}'s screen asks to join, showing ${A.name}'s fingerprint`);
  await B.p.click('[data-act="p2p-yes"]');
  await waitSessions(A, 1); await waitSessions(B, 1);
  return { offer, answer };
}
/** A shows a sync offer, B answers, A accepts (screens). */
async function connect(A, B) {
  await A.p.click('[data-act="p2p-home"]').catch(() => {});
  await A.p.click('[data-act="p2p-sync"]'); const offer = await outText(A);
  await B.p.click('[data-act="p2p-home"]').catch(() => {});
  await pasteInto(B, "p2p-answer", offer); const answer = await outText(B);
  await pasteInto(A, "p2p-accept", answer);
}
async function createGroup(A, ok, remember) {
  await openP2p(A);
  await A.p.fill('form[data-form="p2p-create"] input[name="name"]', "My devices");
  if (remember) await A.p.check('form[data-form="p2p-create"] input[name="remember"]'); // (off by default: red team R15-05)
  await A.p.click('form[data-form="p2p-create"] button.primary');
  await A.p.waitForSelector("[data-p2p-code]", { timeout: 20000 }); const code = (await A.p.textContent("[data-p2p-code]")).trim();
  ok(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){6}$/.test(code), `${A.name} creates a group; the recovery code is shown once (${code.length} characters)`);
  await A.p.click('[data-act="p2p-home"]');
  return code;
}

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const fsrv = fileServer(); await fsrv.start(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ fsrv, ok, dev: async name => { const D = await device(fsrv, name); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); await fsrv.stop(); }
};

(async () => {
  browser = await chromium.launch();
  try {
    await T("P2P-01", async ({ fsrv, ok, dev }) => {
      const A = await dev("Laptop"), B = await dev("Phone");
      ok(await A.ev(() => typeof TrellisPeerSync === "undefined" && typeof TrellisP2PApp === "undefined" && SYNC_CHANNELS.size === 0), "off by default: nothing of direct sync is loaded at start-up");
      await createGroup(A, ok, true); // (A remembers the admin key: it removes B after a restart below)
      await pair(A, B, ok);
      const kidB = await kidOf(B), nodeB = await nodeOf(B);
      ok(await A.ev(k => TrellisP2PApp.current.roster().build().then(s => s.isActive(k) && s.member(k).role === "device"), kidB), "B is an active device in A's signed roster");
      ok(await B.ev(() => TrellisP2PApp.current.status().group && TrellisP2PApp.current.status().epoch === 1), "B holds the group key (epoch 1) from its signed wrap");
      await fsrv.stop();
      ok(!(await fetch(fsrv.base + "/index.html").then(() => true, () => false)), "the file server is stopped: no server is running");
      await addTask(A, "Written on the laptop"); await waitTitle(B, "Written on the laptop");
      ok(true, "an edit on A reaches B over the direct connection");
      await addTask(B, "Written on the phone"); await waitTitle(A, "Written on the phone");
      ok(true, "an edit on B reaches A");
      // A restarts: the roster, the key and the batch store come back from IndexedDB
      const before = await A.ev(n => { const b = TrellisP2PApp.current.peerSync().batches; return { size: b.size, theirs: b.seqs(n).length }; }, nodeB);
      ok(before.theirs >= 1, `A's batch store holds B's batches (${before.theirs})`);
      await fsrv.start(Number(new URL(fsrv.base).port));
      await A.p.reload(); await A.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
      await A.p.waitForFunction(() => typeof TrellisP2PApp === "object" && TrellisP2PApp.current && TrellisP2PApp.current.peerSync(), null, { timeout: 20000 });
      const after = await A.ev(n => { const b = TrellisP2PApp.current.peerSync().batches; return { size: b.size, theirs: b.seqs(n).length, epoch: TrellisP2PApp.current.status().epoch }; }, nodeB);
      ok(after.theirs === before.theirs && after.size === before.size && after.epoch === 1, `after a restart A still serves every batch it held (${after.size}), and has the group key again`);
      ok(await A.ev(() => SYNC_CHANNELS.has("p2p")), "the direct channel is registered again at start-up (the switch is on)");
      await openP2p(A); await connect(A, B); await waitSessions(A, 1); await waitSessions(B, 1);
      await addTask(A, "After the restart"); await waitTitle(B, "After the restart");
      ok(true, "a new offer/answer pair connects them again and an edit travels");
      // revoke: A (admin remembered) removes B
      await A.p.click(`[data-act="p2p-revoke"][data-v="${kidB}"]`); await A.p.click(`[data-act="p2p-revoke"][data-v="${kidB}"]`);
      await A.p.waitForSelector(`[data-p2p-dev="${kidB}"][data-p2p-st="removed"]`, { timeout: 20000 });
      ok(await A.ev(k => TrellisP2PApp.current.roster().build().then(s => s.epoch === 2 && !s.isActive(k) && !s.wrapFor(k, 2)), kidB), "A's roster: B removed, epoch 2, no epoch-2 key wrap for B");
      await B.p.waitForFunction(() => TrellisP2PApp.current.sessions().length === 0, null, { timeout: 20000 });
      ok(await A.ev(() => TrellisP2PApp.current.sessions().length === 0), "the session with B closed");
      // B (not told) writes and seals a batch: A refuses it
      await addTask(B, "Written after removal");
      const env = await B.ev(async () => { const ps = TrellisP2PApp.current.peerSync(); await ps.produce(); const b = ps.batches; const n = TrellisCrdt.node; return b.get(n, b.max(n)); });
      ok(env && env.epoch === 1, "B seals its next batch under the old epoch (it has no other key)");
      const refusal = await A.ev(async e => { const app = TrellisP2PApp.current; const s = await app.roster().build(); try { await TrellisPeerProto.verify4(e, "p2p:" + app.status().gid, s); return "accepted"; } catch (x) { return x.code; } }, env);
      ok(refusal === "cutoff", "A refuses B's later batch (code " + refusal + ")");
      const opened = await A.ev(async e => { const app = TrellisP2PApp.current; const s = await app.roster().build(); try { await app.group().ring.channel(app.group().ch).open(e, { roster: s }); return "opened"; } catch (x) { return x.code; } }, env);
      ok(opened === "cutoff", "the channel Keyring refuses it too (" + opened + ")");
      await B.p.click('[data-act="p2p-home"]').catch(() => {}); await B.p.click('[data-act="p2p-sync"]'); const offer = await outText(B);
      await A.p.click('[data-act="p2p-home"]').catch(() => {}); await pasteInto(A, "p2p-answer", offer);
      await A.p.waitForSelector("[data-p2p-err]", { timeout: 10000 });
      ok(/not \(or no longer\) in this group/.test(await A.p.textContent("[data-p2p-err]")), "B's next sync offer is refused on A (not in the group any more)");
      ok(!(await titles(A)).includes("Written after removal"), "nothing B wrote after its removal reached A");
    });

    await T("P2P-02", async ({ ok, dev }) => {
      const A = await dev("Laptop"), B = await dev("Phone"), C = await dev("Tablet");
      const code = await createGroup(A, ok);
      await pair(A, B, ok);
      // B unlocks the admin key with the recovery code (not remembered) and pairs C: links A–B and B–C only
      await B.p.click('[data-act="p2p-home"]').catch(() => {});
      await B.p.fill('form[data-form="p2p-unlock"] input[name="code"]', code.toLowerCase().replace(/-/g, " "));
      await B.p.click('form[data-form="p2p-unlock"] button'); await B.p.waitForSelector("[data-p2p-admin]", { timeout: 20000 });
      ok(true, "B unlocks the group's admin key with the recovery code");
      // B pushes roster changes to A within a second or two: "A does not know C yet" was a race on a busy machine. B holds
      // its roster pushes to A (a test hook) until A's ignorance is checked, then lets them go.
      const nodeA = await nodeOf(A), kidA = await kidOf(A);
      await B.ev(k => { TrellisP2PApp.current.test.hooks.holdRoster = x => x === k; }, kidA);
      await pair(B, C, ok);
      const kidC = await kidOf(C);
      ok(await A.ev(() => TrellisP2PApp.current.sessions().length) === 1 && await C.ev(() => TrellisP2PApp.current.sessions().length) === 1 && await B.ev(() => TrellisP2PApp.current.sessions().length) === 2, "links: A–B and B–C only");
      ok(await C.ev(k => TrellisP2PApp.current.roster().build().then(s => s.isActive(k)), kidA) && await A.ev(k => TrellisP2PApp.current.roster().build().then(s => s.isActive(k)).catch(() => false), kidC) === false, "C knows A from the roster; A does not know C yet");
      await B.ev(() => { delete TrellisP2PApp.current.test.hooks.holdRoster; });
      await addTask(A, "From the laptop"); await waitTitle(C, "From the laptop");
      ok(await C.ev(n => TrellisP2PApp.current.peerSync().status().vector[n] >= 1, nodeA), "A's edit reaches C through B (A's origin-signed batch, forwarded)");
      await A.p.waitForFunction(k => TrellisP2PApp.current.roster().build().then(s => s.isActive(k)), kidC, { timeout: 20000 }).catch(() => {}); // B's next push
      ok(await A.ev(k => TrellisP2PApp.current.roster().build().then(s => s.isActive(k)), kidC), "A learned C's roster entry from B");
      // B withholds A's batches from C (and sends no snapshot), but forwards its own
      await B.ev(n => Object.assign(TrellisP2PApp.current.test.hooks, { withhold: x => x === n, noSnap: true }), nodeA);
      await addTask(A, "Held back by the phone"); await waitTitle(B, "Held back by the phone");
      await addTask(B, "Phone after that");
      await waitTitle(C, "Phone after that");
      await C.p.waitForFunction(n => (TrellisP2PApp.current.status().withheld[n] || 0) > 0, nodeA, { timeout: 20000 });
      ok(!(await titles(C)).includes("Held back by the phone"), "C did not get A's second edit through B");
      await openP2p(C); await C.p.waitForSelector("[data-p2p-withheld]", { timeout: 10000 });
      ok(true, "C knows it lacks A's changes (its sealed vector from B names them) and says so on its screen");
      await openP2p(A); await connect(A, C);
      await waitTitle(C, "Held back by the phone");
      await C.p.waitForFunction(() => Object.keys(TrellisP2PApp.current.status().withheld).length === 0, null, { timeout: 20000 });
      ok(true, "once A and C connect, C gets A's batches from A and nothing is withheld any more");
      const t = [await titles(A), await titles(B), await titles(C)].map(x => JSON.stringify(x));
      ok(t[0] === t[2], "A and C hold the same items");
    });
  } finally { await browser.close(); }
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\np2p.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
