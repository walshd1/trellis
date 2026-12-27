/* Signed key changes in the app (js/sync/sync-rot.js; the gate in js/sync/sync.js; docs/SECURITY-MODEL.md section 5
 * "Signed key changes"). Browsers on the real Trellis Sync server (node server/src/server.js serving the page), an
 * end-to-end encrypted library.
 *   RTS-01 A changes the sync passphrase. B (set up by typing the passphrase, so it trusts no device yet) is given the
 *          new passphrase: it does not follow, merges nothing, and Settings → Sync asks, naming A and A's fingerprint.
 *          "Use the new key": B follows, trusts A, and both converge. (Regression: B used to follow any data that named a
 *          higher key generation and that a typed passphrase opened.)
 *   RTS-02 A changes the passphrase again: B, which now trusts A, follows without a question.
 *   RTS-03 M, a device B never trusted, changes the key (what someone who only knows a passphrase can do): B is asked,
 *          naming M; "Ignore it": B keeps its own key, uses nothing sealed under M's, and is not asked again.
 *   RTS-05 a device whose key-change file (js/sync/sync-rot.js) did not load meets a key change: the sync stops with a
 *          plain message and the change is not followed (it was a ReferenceError naming a global).
 *   RTS-06 with sync encryption on, a sync does not run when its check files (js/sync/freshness.js, js/sync/sync-rot.js)
 *          could not be loaded (it ran without them; checked on the unbundled app, where the files are requests).
 *   RTS-04 a large file attached before the change (js/tasks/attachments-reseal.js): after A's next sync its server copy
 *          is sealed under the new key and the record names it; the old key no longer opens what the record names; B
 *          downloads the same file; the old copy stays for three days and is then deleted from the server.
 *          (Regression: the server copy stayed sealed under the old key for good.)
 * Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/.
 * Run: node app/test/sync-rot.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const TOKEN = "rts-smoke-sealed-library-token-012345678";
const P1 = "first sync passphrase for the drill", P2 = "second sync passphrase for the drill", P3 = "third sync passphrase for the drill", PM = "a passphrase only the stranger chose", P5 = "a fifth passphrase for the drill";
let n = 0; const fails = []; let id = "RTS-00";
const ok = (c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };

(async () => {
  const browser = await chromium.launch();
  const devs = []; let srv = null;
  try {
    srv = await startSyncServer({ env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_RATE_LIMIT: "100000", TRELLIS_SYNC_WEB_DIR: require("path").resolve(__dirname, ".."), TRELLIS_SYNC_LOG_LEVEL: "error" }, tmpPrefix: "rts-" }); const base = srv.base;
    /** Sync d until test(d) holds (at most 8 syncs) → whether it held. */
    const syncUntil = async (d, test) => { for (let i = 0; i < 8; i++) { const r = await sync(d); if (r === "ok" && await test()) return true; await d.p.waitForFunction(() => !PX.syncBusy, null, { timeout: 15000 }).catch(() => {}); } return false; };
    const dev = async name => {
      const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
      const d = { name, ctx, p, errs: [], ev: (f, a) => p.evaluate(f, a) }; p.on("pageerror", e => d.errs.push(e.message)); devs.push(d);
      await p.goto(base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      await d.ev(nm => TrellisStorage.meta.set("deviceName", nm), name);
      return d;
    };
    /** Point a device at the server with the library token and the passphrase, and sync once (first: turn encryption on). */
    const join = (d, pass, first) => d.ev(async o => {
      TrellisStorage.meta.set("w5dServer", { url: o.base, token: o.token }); TrellisStorage.meta.set("sync", { provider: "selfhosted-web" });
      await SyncEnc.enable(o.pass, { remember: true, derive: o.first });
      const run = () => syncNow("selfhosted-web");
      return (o.first ? run() : SyncEnc.withPassphrase(o.pass, run)).then(() => "ok", e => { globalThis.__joinErr = String(e && e.message); return "err:" + (e && (e.code || e.message)); }); // the text is kept for a failing check's label
    }, { base, token: TOKEN, pass, first });
    const sync = d => d.ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.status || e.message))));
    const mk = (d, title) => d.ev(t => createTask({ title: t, status: "next" }), title);
    const titles = d => d.ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && /^RT /.test(t.title)).map(t => t.title).sort());
    const rot = d => d.ev(() => SyncRot.state());
    const salt = d => d.ev(() => SyncEnc.state().salt);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    /** Wait until the device's check of a key change has an outcome: a question (pending) or a trusted change (ok). */
    const checked = d => d.p.waitForFunction(() => { const s = SyncRot.state(); return !!(s.pending || s.ok); }, null, { timeout: 15000 });

    /* RTS-01 */
    id = "RTS-01";
    const A = await dev("Laptop A"), B = await dev("Phone B");
    await mk(A, "RT A1");
    ok((await join(A, P1, true)) === "ok" && (await sync(A)) === "ok", "A turns sync encryption on and syncs");
    ok((await join(B, P1, false)) === "ok", "B joins with the passphrase");
    await mk(B, "RT B1"); ok((await sync(B)) === "ok" && (await sync(A)) === "ok", "both sync");
    const s1 = await salt(B); ok(s1 === (await salt(A)), "one key");
    const tid = await A.ev(async () => { const u = new Uint8Array(6 * 1024 * 1024 + 77); for (let i = 0; i < u.length; i++) u[i] = (i * 7) % 251; const t = createTask({ title: "RT file", status: "next" }); await localAttach(t, [new File([u], "scan.bin", { type: "application/octet-stream" })]); ServerFeatures._h.srvReset(); await ServerFeatures.uploadPending(); return t.id; });
    const att = d => d.ev(id => (S.tasks[id].attachments || [])[0], tid);
    await A.p.waitForFunction(id => { const a = (S.tasks[id].attachments || [])[0]; return a && a.blob; }, tid, { timeout: 30000 });
    const a1 = await att(A); ok(a1.blobEnc && a1.blobEnc.salt === s1, "A's large file is on the server, sealed under the first key");
    ok((await sync(A)) === "ok", "A syncs the record");
    await A.ev(p => SyncEnc.rotate(p), P2);
    const ra = await rot(A), fpA = await A.ev(() => Object.keys(SyncRot.state().pins)[0]);
    ok(ra.chain.length === 1 && ra.chain[0].from === s1 && ra.chain[0].to === (await salt(A)) && ra.chain[0].gen === 1 && ra.chain[0].signers.includes(fpA) && ra.chain[0].n === "Laptop A", "A signed the change: " + JSON.stringify(ra.chain[0]).slice(0, 120));
    await mk(A, "RT A2 under the second key");
    let r = [await sync(A), await sync(A)]; ok(r.includes("ok"), "A syncs under the new key: " + r.join(", "));
    const j1 = await join(B, P2, false);
    ok(j1 === "err:key_change", "B, given the new passphrase, does not follow yet: " + j1);
    await checked(B);
    let rb = await rot(B);
    ok(rb.pending && rb.pending.by && rb.pending.by.id === fpA && rb.pending.by.n === "Laptop A" && !rb.ok, "B has a question that names A: " + JSON.stringify(rb.pending && rb.pending.by));
    ok((await salt(B)) === s1 && !(await titles(B)).includes("RT A2 under the second key"), "B still writes under its key and merged nothing sealed under the new one");
    ok((await sync(B)) === "err:key_change", "syncing again changes nothing while the question is open");
    await B.ev(() => { location.hash = "#settings/sync"; }); await B.p.waitForSelector("[data-rot-pending]", { timeout: 15000 });
    const txt = await B.p.textContent("[data-rot-pending]");
    ok(txt.includes("Laptop A") && txt.includes(await A.ev(() => SyncRot.fp(Object.keys(SyncRot.state().pins)[0]))), "Settings → Sync shows who changed the key and the fingerprint to compare: " + txt.replace(/\s+/g, " ").slice(0, 150));
    await A.ev(() => { location.hash = "#settings/sync"; }); await A.p.waitForSelector("[data-rot-fp]", { timeout: 15000 });
    ok((await A.p.getAttribute("[data-rot-fp]", "data-rot-fp")) === fpA, "A's Settings → Sync shows the same fingerprint");
    await B.p.click("[data-act=rot-use]");
    await B.p.waitForFunction(() => !SyncRot.state().pending, null, { timeout: 15000 });
    ok(await syncUntil(B, async () => (await salt(B)) === ra.chain[0].to), "B follows after Use the new key");
    rb = await rot(B);
    ok(!!rb.pins[fpA] && (await titles(B)).includes("RT A2 under the second key"), "B follows, trusts A and has A's task");
    ok(rb.chain.length === 1 && rb.chain[0].to === (await salt(B)), "B carries A's record on in what it seals");
    r = [await sync(A), await sync(B)]; ok(same(await titles(A), await titles(B)) && (await titles(A)).length === 4, "converged: " + JSON.stringify(await titles(A)) + " " + r.join(", "));

    /* RTS-04 (here: both devices are on the second key) */
    id = "RTS-04";
    await A.p.waitForFunction(([id, was]) => { const a = (S.tasks[id].attachments || [])[0]; return a && a.blob && a.blob !== was; }, [tid, a1.blob], { timeout: 30000 });
    const a2 = await att(A), s2 = await salt(A);
    ok(a2.blobEnc.salt === s2 && a2.blob !== a1.blob && a2.id === a1.id, "after the change A sealed the file again under the second key: " + JSON.stringify(a2.blobEnc));
    const got = h => fetch(base + "/v1/attachments/blobs/" + h, { headers: { Authorization: "Bearer " + TOKEN } });
    ok((await got(a2.blob)).status === 200, "the server holds the new copy");
    const opens = await A.ev(async ([h, s1]) => { const srv = await ServerFeatures._h.server(); const raw = new Uint8Array(await (await fetch(srv.base + "/v1/attachments/blobs/" + h, { headers: { Authorization: "Bearer " + srv.token } })).arrayBuffer()); const c = TrellisSync.getCodec(); const tryKey = k => TrellisSync.openBlob(raw, k).then(() => true, () => false); return [await tryKey(c.getKey(s1)), await tryKey(c.getKey(c.salt))]; }, [a2.blob, s1]);
    ok(opens[0] === false && opens[1] === true, "the first key does not open the new copy; the second does: " + opens);
    r = [await sync(A), await sync(B)];
    ok((await att(B)).blob === a2.blob, "B has the record that names the new copy (" + r.join(", ") + ")");
    const sameFile = await B.ev(async id => { const a = S.tasks[id].attachments[0]; ServerFeatures._h.srvReset(); if (!(await ServerFeatures.download(a, true))) return "download failed: " + ServerFeatures.blob.err[a.id]; const b = new Uint8Array(await (await W7D.files.getFile(a.id)).arrayBuffer()); return b.length === 6 * 1024 * 1024 + 77 && b.every((x, i) => x === (i * 7) % 251); }, tid);
    ok(sameFile === true, "B downloads the file and it is the same: " + sameFile);
    ok((await got(a1.blob)).status === 200, "the old copy is still there for devices that were offline");
    ok((await A.ev(() => ServerFeatures.reseal.state().old.map(x => x.h))).includes(a1.blob), "A remembers to delete it");
    await A.ev(() => ServerFeatures.reseal.pass(Date.now() + ServerFeatures.reseal.GRACE + 1000));
    ok((await got(a1.blob)).status === 404 && (await got(a2.blob)).status === 200 && (await A.ev(() => ServerFeatures.reseal.state().old.length)) === 0, "three days later the old copy is deleted from the server; the new one stays");
    // regression: with nothing left to do, the saved state read as "an old copy is due", and every sync ran a pass
    const idle = await A.ev(async () => { let runs = 0; const R = ServerFeatures.reseal, pass = R.pass; R.pass = (...a) => { runs++; return pass(...a); };
      try { await syncNow("selfhosted-web"); for (let i = 0; i < 5; i++) await lzJS("tasks/attachments-reseal"); } finally { R.pass = pass; } return runs; });
    ok(idle === 0, "with every copy under the current key and no old copy left, a sync starts no pass: " + idle);

    /* RTS-02 */
    id = "RTS-02";
    await A.ev(p => SyncEnc.rotate(p), P3); await mk(A, "RT A3 under the third key");
    r = [await sync(A), await sync(A)]; ok(r.includes("ok"), "A changes the passphrase again and syncs: " + r.join(", "));
    const j2 = await join(B, P3, false);
    await checked(B);
    ok(await syncUntil(B, async () => (await salt(B)) === (await salt(A))), "B follows a change signed by a device it trusts");
    rb = await rot(B);
    ok(!rb.pending && (await titles(B)).includes("RT A3 under the third key"), "B followed without a question (first answer " + j2 + ")");
    ok((await B.p.$("[data-rot-pending]")) === null, "nothing to answer in Settings → Sync");
    const s3 = await salt(B);

    /* RTS-03 */
    id = "RTS-03";
    const M = await dev("Stranger M");
    ok((await join(M, P3, false)) === "ok", "M joins with a passphrase it learned");
    await M.ev(p => SyncEnc.rotate(p), PM); await mk(M, "RT M1 planted");
    r = [await sync(M), await sync(M)]; ok(r.includes("ok"), "M changes the key and writes under it: " + r.join(", "));
    const fpM = await M.ev(() => Object.keys(SyncRot.state().pins).find(k => SyncRot.state().chain.slice(-1)[0].signers.slice(-1)[0] === k));
    const j3 = await join(B, PM, false);
    ok(/^err:key_change/.test(j3), "B, even with M's passphrase typed, does not follow: " + j3);
    await B.p.waitForFunction(() => !!SyncRot.state().pending, null, { timeout: 15000 });
    rb = await rot(B);
    ok(rb.pending.by && rb.pending.by.id === fpM && rb.pending.by.n === "Stranger M" && !rb.pins[fpM], "the question names M, which B does not trust: " + JSON.stringify(rb.pending.by));
    await B.ev(() => { location.hash = "#inbox"; location.hash = "#settings/sync"; }); await B.p.waitForSelector("[data-act=rot-ignore]", { state: "attached", timeout: 15000 });
    await B.ev(() => document.querySelector("[data-act=rot-ignore]").click()); // (a "this device was removed" dialog may cover the page: M's change signed B out)
    await B.p.waitForFunction(() => !SyncRot.state().pending, null, { timeout: 15000 });
    const j4 = await sync(B);
    rb = await rot(B);
    ok((await salt(B)) === s3 && !(await titles(B)).includes("RT M1 planted") && j4 === "err:bad_file" && !rb.pending && rb.refused.length === 1, "ignored: B keeps its key, has nothing of M's, and is not asked again (" + j4 + ")");
    await mk(B, "RT B2 after the stranger");
    ok(await B.ev(async () => { const c = TrellisSync.getCodec(); const t = await c.encode(JSON.stringify({ format: "trellis-sync", version: 2, deviceId: "x", tasks: {}, projects: {}, pages: {}, settings: {} }), { deviceId: TrellisStorage.deviceId() }); return JSON.parse(t).salt; }) === s3, "what B seals next is under its own key");
    // B stays on a key the others have retired. Its background upload (js/sync/live-upload.js) , started by an edit or by the server's push when M syncs (js/sync/live-push.js), could land between the
    // next steps, and then C meets "sealed with an older key" before the refusal RTS-05 is about: B stops syncing here.
    await B.ev(() => TrellisStorage.meta.set("sync", {}));
    /* RTS-05 */
    id = "RTS-05";
    const C = await dev("Cut-off C");
    ok((await join(C, PM, false)) === "ok" && (await salt(C)) === (await salt(M)), "C joins under the current key");
    // as if the key-change file had not loaded: nothing registered the check (the file is part of a bundle in the built
    // app, so its request cannot be refused here)
    const sc = await salt(C); await C.ev(async () => { await pxFresh(); SyncFresh.rot = null; });
    await M.ev(p => SyncEnc.rotate(p), P5); await mk(M, "RT M2 under a fifth key");
    r = [await sync(M), await sync(M)]; ok(r.includes("ok") && (await salt(M)) !== sc, "the key changes again: " + r.join(", "));
    const j5 = await join(C, P5, false);
    ok(/didn't load/.test(j5) && !/SyncRot|not defined|undefined/.test(j5), "C says that a part did not load, in words: " + j5 + " (" + (await C.ev(() => globalThis.__joinErr)) + ")");
    ok((await salt(C)) === sc && !(await titles(C)).includes("RT M2 under a fifth key"), "and does not follow the change it could not check");
    /* RTS-06 */
    id = "RTS-06";
    const D = await dev("Offline-parts D"); let refused = 0;
    await D.ctx.route(/\/js\/sync\/(freshness|sync-rot)\.js/, r => { refused++; return r.abort(); });
    const j6 = await join(D, P5, false);
    if (refused) ok(j6 !== "ok" && (await titles(D)).length === 0, "with sync encryption on, a sync whose check files did not load does not run: " + j6);
    else console.log("  (RTS-06 not checked: this build serves those files inside a bundle)");
    for (const d of devs) ok(d.errs.length === 0, d.name + ": no page errors " + d.errs.join(" | ").slice(0, 200));
  } catch (e) { fails.push(id + ": " + (e && e.stack || e)); console.log("FAIL " + id + ": " + (e && e.stack || e)); }
  finally { for (const d of devs) await d.ctx.close().catch(() => {}); await browser.close(); if (srv) srv.close(); }
  console.log(fails.length ? "sync-rot smoke: " + fails.length + " failed" : "sync-rot smoke: " + n + " checks passed");
  process.exit(fails.length ? 1 : 0);
})();
