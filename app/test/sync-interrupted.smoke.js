/* Interrupted sync (package k-data): the connection drops at awkward moments, then the devices sync again. Two browsers on
 * the real Trellis Sync server (node server/src/server.js serving the page); each fault is a Playwright route on one
 * request: "before" drops it before it reaches the server (mid-upload), "after" lets the server handle it and then drops
 * the answer (the server wrote, the device never got the acknowledgement). After each: no data lost, no duplicates (on
 * the devices and on the server), and both devices converge.
 *   KIN-01 device migration (POST /v1/devices, j-devices): dropped before, then after the server registered the device; the
 *          retry reuses the same id and credential, so the server lists the device once and it signs in with it
 *   KIN-02 a delta push dropped before the server (mid-upload): the next sync sends it
 *   KIN-03 a delta push whose answer is lost after the server applied it: the retry is applied once (no duplicate edit,
 *          no second task), and the other device gets it
 *   KIN-04 a delta round that also carries the other device's changes, answer lost: both sides' changes still arrive
 *   KIN-05 the snapshot exchange: the upload (PUT /v1/data) answered after the write but lost; the download (GET, after
 *          the upload met a newer server copy) dropped
 *   KIN-06 an end-to-end encrypted library: a sealed batch (relay) whose answer is lost after the server stored it; the
 *          retry is accepted (the same envelope, or a fallback), the other device opens everything
 *   KIN-07 key rotation: re-registering the device credential (PUT /v1/devices/:id/credential) dropped before, then
 *          after the server took the new credential; the device must not be locked out (regression: it kept signing in
 *          with the old credential, which the server no longer knew, so every sync failed with 401); the other device,
 *          removed by the rotation (by design), joins again with the new passphrase and converges (regression: entering
 *          the new passphrase replaced the working key of its own older salt, so C failed with bad_passphrase on what D
 *          sealed next; js/sync/sync.js Keyring unlock)
 *   KIN-08 a change made just before a sync starts is carried by that sync (one sync, then the other device has it)
 * Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/.
 * Run: node app/test/sync-interrupted.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const { freePort } = require("./sync-server-lib.js");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(APP_DIR, "../server/src/server.js");
const TOKEN = "kin-smoke-plain-library-token-0123456789";
const TOKEN2 = "kin-smoke-sealed-library-token-012345678";
const PASS = "interrupted sync passphrase 2026", PASS2 = "rotated passphrase for the drill 2026";
let n = 0; const fails = []; let id = "KIN-00";
const ok = (c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kin-"));
  const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN + "," + TOKEN2, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" });
  const srv = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; srv.stdout.on("data", d => (log += d)); srv.stderr.on("data", d => (log += d));
  const devs = [];
  try {
    let up = false; for (let i = 0; i < 100 && !up; i++) { up = await fetch(base + "/v1/health").then(r => r.ok, () => false); if (!up) await sleep(100); }
    if (!up) throw new Error("sync server did not start: " + log);
    /** A device: its own browser context on the server's page, with d.fault(method, pathRe, mode) to drop one request. */
    const dev = async name => {
      const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
      const d = { name, ctx, p, errs: [], faults: [], ev: (f, a) => p.evaluate(f, a) }; p.on("pageerror", e => d.errs.push(e.message)); devs.push(d);
      d.fault = (method, re, mode) => { const f = { method, re, mode, hit: false, status: null }; d.faults.push(f); return f; };
      await p.route(/^https?:\/\//, async r => {
        const u = r.request().url(); if (!u.startsWith(base)) return r.abort();
        const pth = new URL(u).pathname; const i = d.faults.findIndex(f => f.method === r.request().method() && f.re.test(pth));
        if (i < 0) return r.continue();
        const f = d.faults.splice(i, 1)[0]; f.hit = true;
        if (f.mode === "after") { try { f.status = (await r.fetch()).status(); } catch (e) { f.status = "fetch failed: " + e.message; } }
        return r.abort("connectionreset");
      });
      await p.goto(base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      await d.ev(nm => TrellisStorage.meta.set("deviceName", nm), name);
      return d;
    };
    /** Point a device at the server (token) and sync once; with pass, sync encryption too (first: turn it on). */
    const join = (d, token, pass, first) => d.ev(async o => {
      TrellisStorage.meta.set("w5dServer", { url: o.base, token: o.token }); TrellisStorage.meta.set("sync", { provider: "selfhosted-web" });
      if (!o.pass) return syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.message)));
      await SyncEnc.enable(o.pass, { remember: true, derive: o.first });
      const run = () => syncNow("selfhosted-web");
      return (o.first ? run() : SyncEnc.withPassphrase(o.pass, run)).then(() => "ok", e => "err:" + (e && (e.code || e.message)));
    }, { base, token, pass, first });
    const sync = d => d.ev(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.status || e.message))));
    /** Sync until it succeeds (at most 4 tries) → the results. */
    const settle = async d => { const out = []; for (let i = 0; i < 4; i++) { const r = await sync(d); out.push(r); if (r === "ok") break; await sleep(200); } return out; };
    const titles = (d, re) => d.ev(re => Object.values(S.tasks).filter(t => !t.deletedAt && new RegExp(re).test(t.title)).map(t => t.title + (t.completedAt ? " (done)" : "")).sort(), re);
    const dups = (d, re) => d.ev(re => { const all = Object.values(S.tasks).filter(t => !t.deletedAt && new RegExp(re).test(t.title)); return all.length - new Set(all.map(t => t.title)).size; }, re);
    /** The plain library's tasks on the server matching re: titles sorted (duplicates show twice). */
    const onServer = async re => { const j = await (await fetch(base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).json(); return Object.values(j.tasks || {}).filter(t => !t.deletedAt && new RegExp(re).test(t.title)).map(t => t.title + (t.completedAt ? " (done)" : "")).sort(); };
    const mk = (d, title) => d.ev(t => createTask({ title: t, status: "next" }), title);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const cfgOf = d => d.ev(() => TrellisStorage.meta.get("w5dServer", {}) || {});

    /* KIN-01 migration */
    id = "KIN-01";
    const A = await dev("Laptop A"), B = await dev("Phone B");
    await mk(A, "KI A1");
    const f1 = A.fault("POST", /^\/v1\/devices$/, "before");
    ok((await join(A, TOKEN)) === "ok" && f1.hit, "A's first sync goes on with the library token when its registration is dropped before the server");
    ok(!(await cfgOf(A)).deviceId, "A is not registered yet");
    const f2 = A.fault("POST", /^\/v1\/devices$/, "after");
    ok((await sync(A)) === "ok" && f2.hit && f2.status === 201, "the retry reaches the server (201) and its answer is lost: the sync still works (" + f2.status + ")");
    ok(!(await cfgOf(A)).deviceId, "A did not see the answer, so it still holds the library token");
    ok((await sync(A)) === "ok", "the next sync registers again with the same id and credential");
    const ca = await cfgOf(A);
    ok(/^tdv_/.test(ca.token || "") && !!ca.deviceId, "A now signs in with its own credential");
    const list = await (await fetch(base + "/v1/devices", { headers: { Authorization: "Bearer " + TOKEN } })).json(); // (A's own credential is bound to its device key: 5h)
    ok(list.devices && list.devices.length === 1, "the server lists the device once: " + JSON.stringify((list.devices || []).map(x => x.name)));
    ok((await join(B, TOKEN)) === "ok" && (await sync(B)) === "ok" && (await sync(A)) === "ok", "B joins; both sync (delta from here on)");
    ok(same(await titles(B, "^KI "), ["KI A1"]), "B has A's task");

    /* KIN-02 delta push dropped before the server */
    id = "KIN-02";
    await mk(A, "KI A2");
    const f3 = A.fault("POST", /^\/v1\/delta$/, "before");
    const r3 = await sync(A); ok(r3 !== "ok" && f3.hit, "A's push is dropped mid-upload: the sync fails (" + r3 + ")");
    ok(!(await onServer("^KI ")).includes("KI A2"), "the server has nothing of it");
    ok((await settle(A)).slice(-1)[0] === "ok" && (await onServer("^KI ")).includes("KI A2"), "the next sync sends it");
    ok((await sync(B)) === "ok" && same(await titles(B, "^KI "), ["KI A1", "KI A2"]), "B gets it");

    /* KIN-03 delta push applied, answer lost */
    id = "KIN-03";
    await mk(A, "KI A3");
    await A.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "KI A1"); t.title = "KI A1 edited"; saveTask(t); });
    const f4 = A.fault("POST", /^\/v1\/delta$/, "after");
    const r4 = await sync(A); ok(r4 !== "ok" && f4.hit && f4.status === 200, "the server applied A's push (200) and the answer was lost (" + r4 + ")");
    const s4 = await onServer("^KI ");
    ok(s4.includes("KI A3") && s4.includes("KI A1 edited"), "the server holds the push already: " + JSON.stringify(s4));
    ok((await settle(A)).slice(-1)[0] === "ok", "A syncs again (the push is sent again)");
    ok((await sync(B)) === "ok", "B syncs");
    const want3 = ["KI A1 edited", "KI A2", "KI A3"];
    ok(same(await titles(A, "^KI "), want3) && same(await titles(B, "^KI "), want3) && same(await onServer("^KI "), want3), "A, B and the server agree, nothing doubled: " + JSON.stringify(await onServer("^KI ")));

    /* KIN-04 a round carrying the other side's changes, answer lost */
    id = "KIN-04";
    await mk(A, "KI A4");
    ok((await sync(A)) === "ok", "A pushes a task");
    await mk(B, "KI B1");
    await B.ev(() => { const t = Object.values(S.tasks).find(x => x.title === "KI A2"); completeTask(t.id); });
    const f5 = B.fault("POST", /^\/v1\/delta$/, "after");
    const r5 = await sync(B); ok(r5 !== "ok" && f5.hit && f5.status === 200, "B's round (its push, A's task back) is applied and the answer lost (" + r5 + ")");
    ok(!(await titles(B, "^KI ")).includes("KI A4"), "B did not get A's task yet");
    ok((await settle(B)).slice(-1)[0] === "ok" && (await sync(A)) === "ok", "both sync again");
    const want4 = ["KI A1 edited", "KI A2 (done)", "KI A3", "KI A4", "KI B1"];
    ok(same(await titles(A, "^KI "), want4) && same(await titles(B, "^KI "), want4) && same(await onServer("^KI "), want4), "everything arrives once on both and the server: " + JSON.stringify(await titles(B, "^KI ")));

    /* KIN-05 snapshot exchange */
    id = "KIN-05";
    await mk(A, "KI A5");
    await A.ev(() => TrellisStorage.meta.set("deltaSnap", true)); // the next sync is a full snapshot exchange (as after a key rotation)
    const f6 = A.fault("PUT", /^\/v1\/data$/, "after");
    const r6 = await sync(A); ok(r6 !== "ok" && f6.hit && f6.status === 200, "A's snapshot upload is written (200) and the answer lost (" + r6 + ")");
    const r6b = await settle(A); ok(r6b.slice(-1)[0] === "ok", "the retry succeeds: " + r6b.join(", "));
    await mk(B, "KI B2"); ok((await sync(B)) === "ok", "B changes the server copy");
    await A.ev(() => TrellisStorage.meta.set("deltaSnap", true)); // A's upload now meets a newer copy, so it downloads it
    const f7 = A.fault("GET", /^\/v1\/data$/, "before");
    const r7 = await sync(A); ok(f7.hit && r7 !== "ok", "the snapshot download is dropped before the server: the sync fails (" + r7 + ")");
    const r7b = await settle(A); ok(r7b.slice(-1)[0] === "ok", "the retry succeeds: " + r7b.join(", "));
    ok((await sync(B)) === "ok" && (await sync(A)) === "ok" && (await sync(B)) === "ok", "both sync");
    const want5 = ["KI A1 edited", "KI A2 (done)", "KI A3", "KI A4", "KI A5", "KI B1", "KI B2"];
    ok(same(await titles(A, "^KI "), want5) && same(await titles(B, "^KI "), want5) && same(await onServer("^KI "), want5), "converged, nothing lost or doubled: " + JSON.stringify(await onServer("^KI ")));
    ok((await dups(A, ".")) === 0 && (await dups(B, ".")) === 0, "no duplicate records on either device");

    /* KIN-06 an encrypted library: a sealed batch stored, answer lost */
    id = "KIN-06";
    const C = await dev("Laptop C"), D = await dev("Phone D");
    await mk(C, "KS C1");
    ok((await join(C, TOKEN2, PASS, true)) === "ok", "C turns encryption on and syncs");
    ok((await join(D, TOKEN2, PASS, false)) === "ok" && (await sync(C)) === "ok" && (await sync(D)) === "ok", "D opens the library; both sync");
    await mk(C, "KS C2");
    const f8 = C.fault("POST", /^\/v1\/delta$/, "after");
    const r8 = await sync(C); ok(r8 !== "ok" && f8.hit && f8.status === 200, "C's sealed batch is stored (200) and the answer lost (" + r8 + ")");
    const r8b = await settle(C); ok(r8b.slice(-1)[0] === "ok", "C syncs again: " + r8b.join(", "));
    await mk(D, "KS D1");
    ok((await sync(D)) === "ok" && (await sync(C)) === "ok" && (await sync(D)) === "ok", "both sync");
    const want6 = ["KS C1", "KS C2", "KS D1"];
    ok(same(await titles(C, "^KS "), want6) && same(await titles(D, "^KS "), want6), "both hold everything once: " + JSON.stringify(await titles(D, "^KS ")));
    const sealed = await (await fetch(base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN2 } })).text();
    ok(!/KS C/.test(sealed), "the server holds nothing readable");

    /* KIN-07 key rotation: re-registering the credential */
    id = "KIN-07";
    await mk(C, "KS C3 before the rotation");
    ok((await sync(C)) === "ok", "C syncs");
    const credBefore = (await cfgOf(C)).token;
    const f9 = C.fault("PUT", /^\/v1\/devices\/[^/]+\/credential$/, "before");
    await C.ev(p => SyncEnc.rotate(p), PASS2);
    ok(f9.hit && (await cfgOf(C)).rekey && (await cfgOf(C)).token === credBefore, "C rotates the key; the re-registration is dropped before the server, so it is still due");
    const f10 = C.fault("PUT", /^\/v1\/devices\/[^/]+\/credential$/, "after");
    const r10 = await sync(C);
    ok(f10.hit && f10.status === 200, "the next sync re-registers first: the server takes the new credential (200) and the answer is lost (" + r10 + ")");
    const r10b = await settle(C);
    ok(r10b.slice(-1)[0] === "ok", "C is not locked out: it syncs again (" + r10b.join(", ") + ")");
    const cc = await cfgOf(C);
    ok(/^tdv_/.test(cc.token || "") && cc.token !== credBefore && !cc.rekey, "C signs in with the new credential; nothing is due any more");
    ok((await fetch(base + "/v1/data", { headers: { Authorization: "Bearer " + credBefore } })).status === 401, "the old credential no longer works");
    await mk(C, "KS C4 after the rotation");
    ok((await sync(C)) === "ok", "C keeps syncing");
    const rd = await sync(D);
    ok(/^err/.test(rd), "D was signed out by the rotation (by design: it lacks the new key): " + rd);
    await sleep(500);
    // D was set up by typing the passphrase, so it trusts no device yet: it asks before it follows C's key (js/sync/sync-rot.js)
    const jd = await join(D, TOKEN2, PASS2, false);
    await D.p.waitForFunction(() => !!SyncRot.state().pending, null, { timeout: 15000 });
    ok(jd === "err:key_change" && (await D.ev(() => SyncRot.state().pending.by.n)) === "Laptop C", "D joins again with the library token and the new passphrase, and asks about the key change C signed (" + jd + ")");
    await D.ev(() => ACT["rot-use"]()); await D.p.waitForFunction(() => !PX.syncBusy, null, { timeout: 15000 });
    const r12 = [await sync(D), await sync(C), await sync(D)];
    ok(r12.every(x => x === "ok"), "both sync: " + r12.join(", "));
    const want7 = ["KS C1", "KS C2", "KS C3 before the rotation", "KS C4 after the rotation", "KS D1"];
    ok(same(await titles(C, "^KS "), want7) && same(await titles(D, "^KS "), want7), "converged after the rotation, nothing lost or doubled: " + JSON.stringify(await titles(D, "^KS ")));

    /* KIN-08 a change made just before the sync */
    id = "KIN-08";
    const r11 = await A.ev(() => { createTask({ title: "KI A6 just before", status: "next" }); return syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.message))); });
    ok(r11 === "ok" && (await onServer("^KI ")).includes("KI A6 just before"), "the sync started right after the edit carries it to the server");
    ok((await sync(B)) === "ok" && (await titles(B, "^KI ")).includes("KI A6 just before"), "one sync on B and it has it");
    for (const d of devs) ok(!d.errs.length, d.name + ": no page errors " + d.errs.slice(0, 2).join(" | "));
  } catch (e) {
    fails.push(id + ": threw " + (e && e.stack || e)); console.log("FAIL " + id + ": threw", e);
  } finally {
    await browser.close().catch(() => {});
    await new Promise(r => { srv.once("exit", r); srv.kill("SIGTERM"); setTimeout(r, 3000); });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  console.log(`\nsync-interrupted.smoke.js: ${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})();
