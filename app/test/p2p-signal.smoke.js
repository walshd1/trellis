/* Automatic connections between paired devices through the sync server's signalling relay (docs/P2P-MULTIUSER-PLAN.md step
   P6; CONTRACT.md "Peer sync", "Signalling"; js/spaces/p2p-signal.js, lib/p2p-rdv.js, server/src/signal.js). The real Trellis Sync
   server runs as a child process with TRELLIS_SYNC_SIGNAL=1 and serves the app; each device is its own Chromium context with
   the server's address and token set (device meta w5dServer) but no sync provider: data travels only over the direct
   connection, the server relays sealed signalling blobs.
   P2PS-01 A creates a group and pairs B with code pairs (as in P4); both turn on "Connect automatically" (A on its screen).
           B restarts: A and B reconnect with no code exchange, and an edit travels both ways (the server holds neither).
           Every request either device made to /v1/signal is {room, blob} or a read of rooms: no kid, group id, SDP, ICE
           credential or candidate in the clear, one room for both, and the blob's size is all it shows.
           A hostile relay (requests to A rewritten): a tampered blob is refused (bad_seal), a replayed one (replay), and no
           session results. A removes B: the group rotates to epoch 2, A listens on a new room; B, which never got the key,
           seals for the old room, and its blob, even handed to A by the relay, does not open (bad_seal); A and B stay
           apart.
   P2PS-02 three browsers and no sync server: A pairs B, B (admin key from the recovery code) pairs C, so only A–B and B–C
           are connected; with Connect automatically on everywhere, A and C exchange sealed offers and answers through B
           (SIG, forwarded to the device it names) and connect directly; an edit travels between them.
   Run: node app/test/p2p-signal.smoke.js   (ONLY=P2PS-02 to run one case) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const APP_DIR = path.resolve(__dirname, "..");
const TOKEN = "p2p-signal-smoke-token-0123456789";
let n = 0; const fails = []; let browser;

async function startServer() {
  return startSyncServer({ tmpPrefix: "p2ps-smoke-", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SIGNAL: "1" } });
}
/** A device; every /v1/signal request it makes is recorded (method, URL, body). */
async function device(h, name, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  const wire = []; p.on("request", rq => { if (/\/v1\/signal/.test(rq.url())) wire.push({ method: rq.method(), url: rq.url(), body: rq.postData() || "" }); });
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([u, t, nm]) => { if (u) TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.set("deviceName", nm); TrellisStorage.meta.set("p2p", { on: true }); }, [o.noServer ? "" : h.base, TOKEN, name]);
  return { p, ctx, name, wire, ev: (f, a) => p.evaluate(f, a) };
}
const openP2p = async D => { await D.ev(() => TrellisP2P.open()); await D.p.waitForSelector("[data-p2p]", { timeout: 15000 }); await D.p.waitForFunction(() => typeof TrellisP2PApp === "object" && !!TrellisP2PApp.current, null, { timeout: 15000 }); };
const kidOf = D => D.ev(() => TrellisIdentity.get().then(x => x.kid));
const addTask = (D, title) => D.ev(t => { const x = createTask({ title: t }); saveTask(x); return x.id; }, title);
const waitTitle = (D, title, ms = 20000) => D.p.waitForFunction(t => Object.values(Store.all("tasks")).some(x => x.title === t && !x.deletedAt), title, { timeout: ms });
const sessions = D => D.ev(() => TrellisP2PApp.current.sessions().length);
const waitSessions = (D, k, ms = 30000) => D.p.waitForFunction(k => TrellisP2PApp.current && TrellisP2PApp.current.sessions().length >= k, k, { timeout: ms });
const sig = D => D.ev(() => TrellisP2PApp.current.signal.status());
const outText = async D => { await D.p.waitForSelector("#p2p-out", { timeout: 20000 }); return D.p.inputValue("#p2p-out"); };
/** X (admin key at hand) pairs Y through the app's own calls (the screens are P2PS-01's and P4's). */
async function pairApi(X, Y) {
  const offer = await X.ev(() => TrellisP2PApp.current.pairOffer());
  const answer = await Y.ev(t => TrellisP2PApp.current.answer(t), offer);
  await X.ev(t => TrellisP2PApp.current.accept(t), answer);
  for (const D of [X, Y]) { await D.p.waitForFunction(() => !!TrellisP2PApp.current.ask, null, { timeout: 20000 }); await D.ev(() => TrellisP2PApp.current.reply(true)); }
}
async function pasteInto(D, form, text) { await D.p.fill(`form[data-form="${form}"] textarea[name="code"]`, text); await D.p.click(`form[data-form="${form}"] button.primary`); }

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, o) => { const D = await device(h, name, o); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  browser = await chromium.launch();
  try {
    await T("P2PS-01", async ({ h, ok, dev }) => {
      const A = await dev("Laptop"), B = await dev("Phone");
      ok(await A.ev(() => typeof TrellisP2PSignal === "undefined" && typeof TrellisRdv === "undefined"), "nothing of P6 is loaded at start-up");
      // a group and a pairing with code pairs, as in step P4 (the admin key is remembered: A removes B later)
      await openP2p(A);
      await A.p.fill('form[data-form="p2p-create"] input[name="name"]', "My devices"); await A.p.check('form[data-form="p2p-create"] input[name="remember"]');
      await A.p.click('form[data-form="p2p-create"] button.primary'); await A.p.waitForSelector("[data-p2p-code]", { timeout: 20000 }); await A.p.click('[data-act="p2p-home"]');
      await A.p.click('[data-act="p2p-pair"]'); const offer = await outText(A);
      await openP2p(B); await pasteInto(B, "p2p-answer", offer); const answer = await outText(B); await pasteInto(A, "p2p-accept", answer);
      await A.p.waitForSelector('[data-p2p-ask="add"]', { timeout: 20000 }); await A.p.click('[data-act="p2p-yes"]');
      await B.p.waitForSelector('[data-p2p-ask="join"]', { timeout: 20000 }); await B.p.click('[data-act="p2p-yes"]');
      await waitSessions(A, 1); await waitSessions(B, 1);
      const kidA = await kidOf(A), kidB = await kidOf(B), gid = await A.ev(() => TrellisP2PApp.current.status().gid);
      ok(true, "A and B are paired with code pairs (step P4)");
      ok(A.wire.length === 0 && B.wire.length === 0, "no signalling request before Connect automatically is on");
      // Connect automatically: on A from its screen, on B through the app
      await A.p.waitForSelector('input[data-act-change="p2p-auto"]', { timeout: 10000 });
      await A.p.click('input[data-act-change="p2p-auto"]');
      await B.ev(() => TrellisP2PApp.current.signal.set(true));
      await A.p.waitForFunction(() => TrellisP2PApp.current.signal.status().state === "listening", null, { timeout: 30000 });
      await B.p.waitForFunction(() => TrellisP2PApp.current.signal.status().state === "listening", null, { timeout: 30000 });
      await A.p.waitForSelector('[data-p2p-auto="listening"]', { timeout: 10000 });
      ok(/Listening for your devices through your sync server/.test(await A.p.textContent('[data-p2p-auto]')), "A's screen says it listens through the sync server");
      // B restarts: no code exchange, they find each other through the relay
      await B.p.reload(); await B.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
      await B.p.waitForFunction(() => typeof TrellisP2PApp === "object" && TrellisP2PApp.current && TrellisP2PApp.current.signal && TrellisP2PApp.current.peerSync(), null, { timeout: 20000 });
      ok(await B.ev(() => !document.querySelector("#p2p-out")) && await B.ev(() => TrellisP2PApp.current.status().pending === null), "B restarted and shows no code");
      await waitSessions(B, 1, 45000); await waitSessions(A, 1, 45000);
      const sa = await sig(A), sb = await sig(B);
      ok(sa.got > 0 && sb.got > 0 && sa.sent > 0 && sb.sent > 0, `A and B reconnected automatically through the relay (A sent ${sa.sent}, got ${sa.got}; B sent ${sb.sent}, got ${sb.got})`);
      await addTask(A, "Found through the relay"); await waitTitle(B, "Found through the relay");
      await addTask(B, "And back again"); await waitTitle(A, "And back again");
      const srvData = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).text();
      ok(!/Found through the relay|And back again/.test(srvData), "an edit travels both ways over the direct connection; the server holds neither");
      // what the server saw
      const all = A.wire.concat(B.wire); const posts = all.filter(w => w.method === "POST"), reads = all.filter(w => w.method === "GET");
      ok(posts.length >= 2 && reads.length >= 2, `${posts.length} posts and ${reads.length} reads went to /v1/signal`);
      const secrets = [kidA, kidB, gid, "candidate", "ice-ufrag", "fingerprint", "sdp", "offer", "answer", "hello", "Laptop", "Phone"];
      const rooms = new Set(); let sizes = new Set();
      for (const w of posts) {
        const b = JSON.parse(w.body); if (!(Object.keys(b).sort().join() === "blob,room" && /^[A-Za-z0-9_-]{43}$/.test(b.room) && /^[A-Za-z0-9_-]+$/.test(b.blob))) throw new Error("a post that is not {room, blob}: " + w.body.slice(0, 80));
        const bytes = Buffer.from(b.blob, "base64url").toString("latin1");
        // the blob's base64url text is random: a 3-letter word like "sdp" turns up in it by chance (about 1 post in 250), so the
        // words are looked for in the rest of the post and in the blob's decoded bytes, where plain text would show
        const outer = w.body.replace(b.blob, "");
        for (const s of secrets) if (outer.includes(s) || bytes.includes(s)) throw new Error("a signalling post shows " + s);
        rooms.add(b.room); sizes.add(b.blob.length);
      }
      ok(reads.every(w => [...new URL(w.url).searchParams.keys()].every(k => ["rooms", "after", "wait"].includes(k)) && !secrets.some(s => w.url.includes(s))), "every post is {room, blob} only; every read names rooms, a cursor and a wait only");
      ok(rooms.size === 1, "both devices used one room (today's, epoch 1)");
      ok(sizes.size <= 2, `blobs come in ${sizes.size} size(s) (${[...sizes].join(", ")} characters): hellos, offers and answers look alike`);
      ok(true, "no kid, group id, SDP, ICE credential, candidate or device name was in the clear");
      // a hostile relay rewrites what A reads: a tampered blob and a replayed one
      const room1 = [...rooms][0]; const oldBlob = JSON.parse(posts.find(w => B.wire.includes(w)).body).blob;
      const fresh = await B.ev(() => TrellisP2PApp.current.signal.test.hello());
      const flip = s => { const i = 200; return s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1); };
      const before = await sig(A); const sess0 = await sessions(A);
      let refusedSeen = false, servedN = 0;
      // The hostile relay is the server itself, which signs its own answers (docs/SECURITY-MODEL.md 5h stops a network
      // attacker, not the server): A meets the server unpinned from here (no key document, pin forgotten), so the rewritten
      // reads stand in for the server's own and the blobs' seals are what refuses them.
      await A.p.route("**/.well-known/trellis-server-key", r => r.fulfill({ status: 404, contentType: "application/json", body: "{\"error\":\"not found\"}" }));
      await A.ev(() => localStorage.removeItem("trellis-server-pins"));
      await A.p.route(/\/v1\/signal\?/, async r => {
        // every read gets the rewritten answer until both refusals are counted: a read whose answer A could not use (one
        // in flight while the pin was forgotten, a retry after an error) must not use up the only rewritten one
        // and only reads A sent unpinned: a read it began while the pin was still there carries a challenge (X-Trellis-Challenge)
        // and an unsigned answer to it is a hard stop (server_untrusted), after which A sends nothing more
        if (refusedSeen || r.request().headers()["x-trellis-challenge"]) return r.continue(); servedN++;
        const after = Number(new URL(r.request().url()).searchParams.get("after")) || 0;
        await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ msgs: [{ id: after + 1, room: room1, blob: flip(fresh), at: Date.now() }, { id: after + 2, room: room1, blob: oldBlob, at: Date.now() }], cursor: after }) });
      });
      await B.ev(() => TrellisP2PApp.current.signal.test.hello()); // (wakes A's waiting read, so its next read is the rewritten one)
      try {
        await A.p.waitForFunction(b => { const r = TrellisP2PApp.current.signal.status().refused; return (r.bad_seal || 0) > (b.bad_seal || 0) && (r.replay || 0) > (b.replay || 0); }, before.refused, { timeout: 40000 });
      } catch (e) {
        throw new Error(e.message + "; rewritten reads served: " + servedN + "; A's signal status: " + JSON.stringify(await A.ev(() => { const s = TrellisP2PApp.current.signal.status(); return { state: s.state, refused: s.refused, trust: typeof TrellisTrust === "object" ? { refused: TrellisTrust.test.refused, verified: TrellisTrust.test.verified, stale: TrellisTrust.test.stale } : "not loaded", pins: localStorage.getItem("trellis-server-pins") }; })));
      }
      refusedSeen = true;
      const after1 = await sig(A);
      ok(true, `the tampered blob is refused (bad_seal ${before.refused.bad_seal || 0} → ${after1.refused.bad_seal}) and the replayed one too (replay ${before.refused.replay || 0} → ${after1.refused.replay})`);
      await A.p.unroute(/\/v1\/signal\?/);
      ok(await sessions(A) === sess0, "no session came of them");
      // A removes B: a new epoch, a new room; B's blobs for the old room do not open on A
      await A.ev(k => TrellisP2PApp.current.revoke(k), kidB);
      await A.p.waitForFunction(() => TrellisP2PApp.current.sessions().length === 0, null, { timeout: 20000 });
      ok(await A.ev(() => TrellisP2PApp.current.status().epoch) === 2, "A removed B: epoch 2");
      const aRoom = await A.ev(async () => (await TrellisP2PApp.current.signal.test.keys()).rooms[0].room);
      const bOld = await B.ev(() => TrellisP2PApp.current.signal.test.hello());
      const bRoom = await B.ev(async () => (await TrellisP2PApp.current.signal.test.keys()).rooms[0].room);
      ok(aRoom !== room1 && bRoom === room1, "A listens on a new room; B, without the new key, still seals for the old one");
      const r0 = await sig(A);
      await A.ev(b => TrellisP2PApp.current.signal.test.inbound(b), bOld);
      const r1 = await sig(A);
      ok((r1.refused.bad_seal || 0) > (r0.refused.bad_seal || 0), `B's blob, handed to A by the relay anyway, does not open under the new key (refused: ${JSON.stringify(r1.refused)})`);
      await A.p.waitForTimeout(8000);
      ok(await sessions(A) === 0 && await sessions(B) === 0, "A and B stay apart (B can no longer rendezvous)");
      ok(!(await A.ev(() => TrellisP2PApp.current.signal.test.polled.slice(-1)[0])).includes(room1), "A no longer reads the old room");
    });
    await T("P2PS-02", async ({ ok, dev }) => {
      // three devices, no sync server: A–B and B–C only; with Connect automatically on, A and C find each other through B
      const [A, B, C] = [await dev("A", { noServer: true }), await dev("B", { noServer: true }), await dev("C", { noServer: true })];
      for (const D of [A, B, C]) await D.ev(() => TrellisP2P.load().then(() => true));
      const code = await A.ev(() => TrellisP2PApp.current.create("Trio").then(r => r.code));
      await pairApi(A, B); await waitSessions(A, 1); await waitSessions(B, 1);
      await B.ev(c => TrellisP2PApp.current.unlockAdmin(c, false), code);
      await pairApi(B, C); await waitSessions(B, 2); await waitSessions(C, 1);
      await C.p.waitForFunction(() => TrellisP2PApp.current.peerSync() && TrellisP2PApp.current.status().epoch === 1, null, { timeout: 20000 });
      ok(await sessions(A) === 1 && await sessions(C) === 1, "A–B and B–C are connected, A and C are not");
      for (const D of [A, B, C]) await D.ev(() => TrellisP2PApp.current.signal.set(true));
      ok((await sig(A)).state === "peers", "no sync server: A looks for devices through the ones it is connected to");
      await waitSessions(A, 2, 45000); await waitSessions(C, 2, 45000);
      const kidA = await kidOf(A), kidC = await kidOf(C);
      ok(await A.ev(k => TrellisP2PApp.current.sessions().some(s => s.peer === k), kidC) && await C.ev(k => TrellisP2PApp.current.sessions().some(s => s.peer === k), kidA), "A and C connected directly, signalled through B (SIG)");
      ok(A.wire.length + B.wire.length + C.wire.length === 0, "no request went to any server");
      await addTask(C, "Straight from C"); await waitTitle(A, "Straight from C");
      ok(true, "an edit travels between them");
    });
  } finally { await browser.close(); }
  console.log(`p2p-signal.smoke.js: ${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
