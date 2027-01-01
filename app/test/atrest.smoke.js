/* Wave L, package l-atrest: keys remembered on the device stay wrapped (item 4) and the optional encryption of the local
 * library at rest behind the app lock's passphrase (item 5). docs/SECURITY-MODEL.md "App lock", §5, §5d; CONTRACT.md
 * "Encryption at rest". Raw storage is scanned directly (localStorage and every IndexedDB database of the origin).
 *   AR4-01 legacy raw secrets (remembered sync keys, the device credential, the node key, a pull-request token) are wrapped
 *          at the first start and the raw copies erased: none in localStorage, IndexedDB, an export or a backup
 *   AR4-02 a copy of the profile's localStorage without the IndexedDB device key opens nothing
 *   AR4-03 remembered sync keys survive reloads (the keyring holds the same key)
 *   AR4-04 "Forget on this device" erases the wrapped copy
 *   AR4-05 the apps: remembered keys and the device credential live in the OS keychain (a fake bridge), survive a restart,
 *          and forgetting deletes the keychain entry
 *   AR5-01 Settings: a PIN can't turn it on; a passphrase can (after the acknowledgement); after a reload nothing of the
 *          library is readable in raw storage, the start waits for the passphrase, which restores everything; an edit
 *          after the unlock is sealed too
 *   AR5-02 a wrong passphrase fails, counts and backs off (the count survives a reload)
 *   AR5-03 turning it off restores plain storage and removes the sealed copy
 *   AR5-04 an interrupted migration recovers: on (before and after the commit) and off
 *   AR5-05 sync while locked is refused, nothing is sent
 *   AR5-06 reminders while locked: nothing fires with task text (no data is open); the lock's generic text is used
 *   AR5-07 "Forgot it?" erases the sealed library and the wrap record
 *   AR5-08 a new lock passphrase re-wraps the data key; a PIN is refused while on; Lock now reloads without the key
 *   AR5-09 large attachments and backups on the device are sealed; downloads and the file come back plain
 *   AR5-10 10,000 tasks: enable and unlock timings (printed)
 *   AR5-11 passkey unlock of the sealed data (http://localhost, a Chromium virtual platform authenticator with the PRF
 *          extension): a passkey added before encryption is turned on is offered "let it open" (current passphrase), which
 *          adds a PRF wrap of the data key; after a reload "Use passkey" opens the data; a damaged wrap or a failed user
 *          verification leaves it sealed and the passphrase still opens it; a new passphrase keeps the passkey working;
 *          removing the passkey removes its wrap (no button while sealed); adding a passkey while on wraps the key at once
 *   AR5-12 an authenticator without PRF: the passkey is added for the screen only, no wrap is written, and "Use passkey" is
 *          hidden while the data is sealed
 *   AR5-13 a failed check of the copy rolls back turning it on (plain in use, no record, no sealed database) and turning it
 *          off (sealed in use, record back to on); a PIN lock is refused with need_pass; AR5-13b without IndexedDB:
 *          unavailable
 *   AR5-14 another tab changes the record: turning it on in one tab freezes a second open tab (its later edits reach no
 *          storage); a third tab, unlocked, reloads when the first turns it off and comes back plain and whole
 *   AR5-15 the small stores beside the library (js/security/atrest-side.js): an AI chat, the notifications inbox and a
 *          calendar feed from before are not readable in storage once on; they come back after a reload and the unlock, as
 *          does one written while on; turning it off leaves them plain
 * Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); AR5-11 and AR5-12 need Chromium's virtual authenticator
 * (CDP), so other engines print a "skip - <id>: needs Chromium" line for them.
 * Run: node app/test/atrest.smoke.js   (ONLY=AR5-01 runs one) */
"use strict";
const { browserType, isChromium, skipChromiumOnly, buildSkip } = require("./browser-lib.js");
const path = require("path");
const fs = require("fs");
const http = require("http");
const APP_DIR = path.resolve(__dirname, "..");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm" };
/** A static server for app/ on localhost (WebAuthn needs a secure page: file:// is not one). */
const serveApp = () => new Promise(res => {
  const srv = http.createServer((q, r) => {
    const f = path.join(APP_DIR, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(APP_DIR) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end(); }
    r.setHeader("content-type", MIME[path.extname(f)] || "application/octet-stream"); fs.createReadStream(f).pipe(r);
  }).listen(0, "127.0.0.1", () => res({ base: "http://localhost:" + srv.address().port, close: () => srv.close() }));
});
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser, srv = null;
const PASS = "correct horse battery", TITLE = "Zanzibar launch plan", NOTE = "Quokka secret note body", PAGE = "Pangolin page text";
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
/** Every value in localStorage and in every IndexedDB database of the origin, as one text (Blobs read as text). */
const rawDump = p => p.evaluate(async () => {
  const out = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out.push(k + "=" + localStorage[k]); } // [k]: what is stored, past js/security/atrest-side.js
 
  const txt = async v => { if (v instanceof Blob) return v.text(); if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) o[k] = await txt(v[k]); return JSON.stringify(o); } return String(v); };
  for (const d of await indexedDB.databases()) {
    const db = await new Promise(r => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); if (!db) continue;
    for (const s of db.objectStoreNames) { const vals = await new Promise(r => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => r([]); }); for (const v of vals) out.push(d.name + "/" + s + ":" + await txt(v)); }
    db.close();
  }
  return out.join("\n");
});
const dbs = p => p.evaluate(async () => (await indexedDB.databases()).map(d => d.name));
const setLock = (p, kind, secret) => p.evaluate(async ([kind, secret]) => { await appLock(); const h = await AppLockCore.hashSecret(secret); localStorage.setItem(AppLockCore.KEY, JSON.stringify(Object.assign({ v: 1, kind, idle: 0, hide: false, fails: 0, until: 0 }, h))); }, [kind, secret]);
const seed = p => p.evaluate(([t, nt, pg]) => { const x = createTask({ title: t, notes: nt, status: "next" }); createTask({ title: "Second task", status: "inbox" }); const g = AFP.create({ title: "Notes page", body: pg }); W9P.flush(); saveSettings(); return { id: x.id, pid: g.id }; }, [TITLE, NOTE, PAGE]);
const enable = p => p.evaluate(async pass => { await appLock(); await TrellisAtRest.enable(pass); await (store.flush && store.flush()); return TrellisAtRest.on(); }, PASS);
/** Reload a sealed page: it stops at the lock screen (S.ready stays false). */
const reloadSealed = async p => { await p.reload(); await p.waitForFunction(() => !!document.getElementById("lkIn") && typeof TrellisAtRest !== "undefined" && TrellisAtRest.waiting(), null, { timeout: 20000 }); };
const unlock = async (p, pass) => { await p.fill("#lkIn", pass); await p.keyboard.press("Enter"); };
const titles = p => p.evaluate(() => Object.values(Store.state().tasks).map(t => t.title).sort());

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  if (buildSkip(id)) return; // against a build (TRELLIS_APP_DIR): checks only the plain page can pass
  if (o.webauthn && !isChromium) return skipChromiumOnly(id, "CDP virtual authenticator with or without PRF");
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.reqs = []; p.on("request", r => p.reqs.push(r.url()));
    const base = o.webauthn || o.http ? (srv = srv || await serveApp()).base : null;
    await p.route(/^https?:\/\//, r => (base && r.request().url().startsWith(base + "/") ? r.continue() : r.abort()));
    if (o.init) await p.addInitScript(o.init);
    if (isChromium && o.webauthn) { // a virtual platform authenticator (CDP), with or without the PRF extension
      p.cdp = await ctx.newCDPSession(p); await p.cdp.send("WebAuthn.enable");
      p.auth = (await p.cdp.send("WebAuthn.addVirtualAuthenticator", { options: Object.assign({ protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }, o.webauthn) })).authenticatorId;
    }
    await p.goto((base ? base + "/index.html" : APP) + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    await fn({ p, ctx, ev, ok, wait });
    const errs = p.errs.filter(e => !/wiped/.test(e)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

/* ------------------------------------------------------------------ item 4: keys remembered on the device */
const RAW_KEY = "q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8l9z0x1c=", TDV = "tdv_DEVICECRED0123456789abcdefghijklmnopqrstu", SRVTOK = "server-token-PLAIN-778899", NODEKEY = "a".repeat(16) + "b".repeat(16) + "c".repeat(16), PRTOK = "ghp_PRTOKENPLAIN1234567890";
const LEGACY = `(() => { if (sessionStorage.getItem("ar4-seeded")) return; sessionStorage.setItem("ar4-seeded", "1");
  localStorage.setItem("trellis-device-v1", JSON.stringify({ deviceId: "dar4", syncEnc: { on: true, salt: "c2FsdHNhbHRzYWx0c2FsdA==", remember: true }, syncEncKeys: { "c2FsdHNhbHRzYWx0c2FsdA==": "${RAW_KEY}" },
    w5dServer: { url: "http://127.0.0.1:9", token: "${SRVTOK}", devGuid: "guid-PLAIN-5566", devCred: "${TDV}" }, deltaNodeKey: { node: "nodeabcdef", key: "${NODEKEY}" } }));
  localStorage.setItem("trellis-plx-pr-token:proj1", "${PRTOK}"); })();`;
const SECRETS = [RAW_KEY, TDV, SRVTOK, NODEKEY, PRTOK, "guid-PLAIN-5566"];

(async () => {
  browser = await browserType.launch();
  try {
    await T("AR4-01", async ({ p, ev, ok, wait }) => {
      await ev(() => TrellisVault.ready); await ev(() => TrellisVault.flush()); await wait(300);
      const raw = await rawDump(p);
      ok(!SECRETS.some(s => raw.includes(s)), "no raw key, credential, node key or token left in localStorage or IndexedDB");
      ok(await ev(([k, t, nk]) => TrellisStorage.meta.get("syncEncKeys", {})["c2FsdHNhbHRzYWx0c2FsdA=="] === k && TrellisStorage.meta.get("w5dServer", {}).devCred === t && TrellisStorage.meta.get("deltaNodeKey", {}).key === nk, [RAW_KEY, TDV, NODEKEY]), "the app still reads them (unwrapped into memory at start)");
      ok(await ev(() => TrellisVault.peek("plx:proj1")) === PRTOK, "the pull-request token moved into the vault");
      ok(await ev(() => TrellisSync.getCodec().hasKey("c2FsdHNhbHRzYWx0c2FsdA==")), "the remembered sync key is in the keyring");
      const out = await ev(async () => { let got = ""; const d0 = CAP.downloads; CAP.downloads = { save: o => { got = String(o.data); return Promise.resolve(); } }; try { ACT.fl({ dataset: { do: "export-json" } }); } finally { CAP.downloads = d0; } await new Promise(r => setTimeout(r, 300)); const r = await IOXUI.runBackup("manual"); return got + (r ? r.data : "") + JSON.stringify(TrellisStorage.meta.all()) + JSON.stringify(typeof buildSnapshot === "function" ? buildSnapshot() : {}); });
      ok(out.length > 100 && !SECRETS.some(s => out.includes(s)), "the export, a backup, meta.all() and the sync snapshot carry none of them");
    }, { init: LEGACY });

    await T("AR4-02", async ({ p, ctx, ev, ok }) => {
      await ev(() => TrellisVault.flush());
      const ls = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
      ok(JSON.stringify(ls).includes("trellis-vault-v1") && !SECRETS.some(s => JSON.stringify(ls).includes(s)), "the copied localStorage holds only sealed values");
      const ctx2 = await browser.newContext(); const q = await ctx2.newPage(); await q.route(/^https?:\/\//, r => r.abort());
      await q.addInitScript(ls => { if (sessionStorage.getItem("cp")) return; sessionStorage.setItem("cp", "1"); for (const k of Object.keys(ls)) localStorage.setItem(k, ls[k]); }, ls);
      await q.goto(APP + "#inbox"); await ready(q); await q.evaluate(() => TrellisVault.ready);
      const r = await q.evaluate(() => ({ keys: TrellisStorage.meta.get("syncEncKeys", null), cred: TrellisStorage.meta.get("w5dServer", {}).devCred || null, tok: TrellisVault.peek("plx:proj1"), failed: TrellisVault.stats.failed, ring: TrellisSync.getCodec().hasKey() }));
      ok(!r.keys && !r.cred && !r.tok && !r.ring && r.failed > 0, "without the IndexedDB device key nothing unwraps: " + JSON.stringify(r));
      await ctx2.close();
    }, { init: LEGACY });

    await T("AR4-03", async ({ p, ev, ok }) => {
      await ev(async () => { await SyncEnc.enable("sync passphrase 123", { remember: true }); await TrellisVault.flush(); });
      const k1 = await ev(async () => TrellisSync.exportKey(SyncEnc.ring.getKey(SyncEnc.ring.salt)));
      for (let i = 0; i < 2; i++) { await p.reload(); await ready(p); await p.evaluate(() => SyncEnc.loaded); }
      const r = await ev(async () => ({ st: SyncEnc.state(), k: await TrellisSync.exportKey(SyncEnc.ring.getKey(SyncEnc.ring.salt)) }));
      ok(r.st.on && r.st.unlocked && r.st.remember && r.k === k1, "after two reloads sync is still unlocked with the same key (no passphrase asked)");
      ok(!(await rawDump(p)).includes(k1), "the raw key is not in device storage");
    });

    await T("AR4-04", async ({ p, ev, ok }) => {
      await ev(async () => { await SyncEnc.enable("sync passphrase 123", { remember: true }); await TrellisVault.flush(); });
      ok(await ev(() => Object.keys(JSON.parse(localStorage.getItem("trellis-vault-v1")).items).includes("meta:syncEncKeys")), "the wrapped copy is in the vault");
      await ev(async () => { SyncEnc.setRemember(false); await TrellisVault.flush(); });
      ok(await ev(() => !Object.keys((JSON.parse(localStorage.getItem("trellis-vault-v1") || "null") || { items: {} }).items).includes("meta:syncEncKeys") && !TrellisVault.has("meta:syncEncKeys")), "Forget on this device: the wrapped copy is gone (storage and memory)");
      await p.reload(); await ready(p); await p.evaluate(() => SyncEnc.loaded);
      ok(await ev(() => SyncEnc.state().on && !SyncEnc.state().unlocked), "after a reload the passphrase is asked again");
    });

    const kc = {};
    const FAKE_KC = `window.Capacitor = { Plugins: { SecureStoragePlugin: { get: ({ key }) => window.arKc("get", key).then(v => (v == null ? Promise.reject(new Error("missing")) : { value: v })), set: ({ key, value }) => window.arKc("set", key, value), remove: ({ key }) => window.arKc("del", key) } } };`;
    await T("AR4-05", async ({ p, ev, ok, wait }) => {
      await p.exposeFunction("arKc", (op, k, v) => { if (op === "set") kc[k] = v; else if (op === "del") delete kc[k]; return op === "get" ? (k in kc ? kc[k] : null) : null; });
      await p.addInitScript(FAKE_KC);
      const app = async () => { await p.reload(); await ready(p); await ev(async () => { for (const src of ["js/platform/platform-pure.js", "js/platform/platform-ics.js", "js/platform/platform-ai.js", "js/platform/platform.js"]) { const s = document.createElement("script"); s.src = src; await new Promise(r => { s.onload = r; s.onerror = r; document.head.appendChild(s); }); } await TrellisVault.ready; await TrellisVault.flush(); }); await wait(400); };
      await ev(async () => { await SyncEnc.enable("sync passphrase 123", { remember: true }); TrellisStorage.meta.set("w5dServer", { url: "http://127.0.0.1:9", token: "srv-tok-NATIVE-1", devGuid: "guid-NATIVE-2", devCred: "tdv_NATIVECRED3" }); await TrellisVault.flush(); });
      const k1 = await ev(async () => TrellisSync.exportKey(SyncEnc.ring.getKey(SyncEnc.ring.salt)));
      await app();
      const names = Object.keys(kc);
      ok(names.includes("vault:meta:syncEncKeys") && kc["vault:meta:w5dServer#devCred"] === "tdv_NATIVECRED3" && kc["vault:meta:w5dServer#token"] === "srv-tok-NATIVE-1", "the remembered keys and the device credential moved to the keychain: " + names.join(", "));
      const sealed = await ev(() => Object.keys((JSON.parse(localStorage.getItem("trellis-vault-v1") || "null") || { items: {} }).items));
      ok(!sealed.includes("meta:syncEncKeys") && !sealed.some(x => /w5dServer#(token|devCred|devGuid)/.test(x)), "the web vault no longer holds them");
      const raw = await rawDump(p); ok(!raw.includes(k1) && !raw.includes("tdv_NATIVECRED3"), "nothing raw in device storage");
      await app();
      ok(await ev(async () => { await new Promise(r => setTimeout(r, 300)); return SyncEnc.state().unlocked && TrellisStorage.meta.get("w5dServer", {}).devCred === "tdv_NATIVECRED3"; }), "after a restart sync is unlocked from the keychain and the credential reads back");
      await ev(async () => { SyncEnc.setRemember(false); await TrellisVault.flush(); }); await wait(200);
      ok(!("vault:meta:syncEncKeys" in kc), "Forget on this device deletes the keychain entry");
    });

    /* ------------------------------------------------------------------ item 5: encryption at rest */
    await T("AR5-01", async ({ p, ev, ok, wait }) => {
      await seed(p); await wait(400);
      await setLock(p, "pin", "2468");
      await ev(() => go("settings/general")); await wait(600);
      ok(await ev(() => document.querySelector('#lkSet [data-atr="pin"]') && /passphrase/.test(document.querySelector("#lkSet [data-atr]").innerText)), "with a PIN lock the section explains that a passphrase is needed");
      await setLock(p, "pass", PASS); await ev(() => AppLock.fill()); await wait(200);
      ok(await ev(() => /erase this device/.test(document.querySelector('#lkSet [data-atr="off"]').innerText)), "with a passphrase lock it offers the switch and warns about a forgotten passphrase");
      await p.fill('#lkSet form[data-form="atrest-on"] input[name="c"]', PASS); await p.click('#lkSet form[data-form="atrest-on"] button[type="submit"]'); await wait(400);
      ok(await ev(() => !TrellisAtRest.on() && /Tick the box/.test(document.querySelector("#lkSet").innerText)), "without the acknowledgement nothing happens");
      await p.fill('#lkSet form[data-form="atrest-on"] input[name="c"]', PASS); await p.check('#lkSet form[data-form="atrest-on"] input[name="ack"]'); await p.click('#lkSet form[data-form="atrest-on"] button[type="submit"]');
      await p.waitForFunction(() => TrellisAtRest.on() && /now encrypted/.test(document.querySelector("#lkSet").innerText), null, { timeout: 20000 });
      ok(true, "the passphrase turns it on");
      await ev(async () => { createTask({ title: "Added after enabling", status: "next" }); await store.flush(); recoverySnapshot("Test snapshot"); await IOXUI.runBackup("manual"); });
      let raw = await rawDump(p);
      ok(![TITLE, NOTE, PAGE, "Added after enabling"].some(s => raw.includes(s)), "no task title, note or page text in raw storage (incl. a new backup and a recovery snapshot)");
      ok(raw.includes("trellis-atrest/tasks:") && raw.includes("tra1."), "the library is in trellis-atrest as sealed records");
      await reloadSealed(p);
      ok(await ev(() => !S.ready && Object.keys(S.tasks).length === 0 && !document.body.innerText.includes("Zanzibar")), "after a reload nothing is open until the passphrase is typed");
      ok(await ev(() => !document.getElementById("lkPk") && !document.getElementById("lkBio")), "the lock screen offers no passkey (it cannot open the data key)");
      raw = await rawDump(p); ok(![TITLE, NOTE, PAGE].some(s => raw.includes(s)), "raw storage is still unreadable");
      await unlock(p, PASS); await ready(p);
      ok(await ev(() => Object.values(S.tasks).some(t => t.title === "Zanzibar launch plan" && t.notes === "Quokka secret note body") && Object.values(S.pages || {}).some(g => /Pangolin/.test(g.body || "")) && Object.values(S.tasks).some(t => t.title === "Added after enabling")), "the passphrase restores every task, note and page");
      await ev(async () => { createTask({ title: "Written while sealed", status: "next" }); await store.flush(); });
      raw = await rawDump(p); ok(!raw.includes("Written while sealed"), "an edit after the unlock is written sealed");
      await reloadSealed(p); await unlock(p, PASS); await ready(p);
      ok((await titles(p)).includes("Written while sealed"), "… and is there after the next unlock");
    });

    await T("AR5-02", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS); await enable(p);
      await reloadSealed(p);
      for (let i = 0; i < 3; i++) { await unlock(p, "wrong passphrase " + i); await wait(1500); }
      ok(await ev(() => /3 failed attempts/.test(document.getElementById("lkSt").textContent) && !S.ready), "three wrong passphrases fail and are counted");
      await unlock(p, "wrong again"); await wait(1500);
      ok(await ev(() => /Try again in/.test(document.getElementById("lkSt").textContent) && document.getElementById("lkGo").disabled), "the fourth starts the back-off");
      await reloadSealed(p);
      ok(await ev(() => JSON.parse(localStorage.getItem("trellis-lock-v1")).fails === 4 && document.getElementById("lkGo").disabled), "the count and the wait survive a reload");
      ok(await ev(async () => (await AppLock.unlock("correct horse battery")) === "wait" && !S.ready), "the right passphrase is refused while waiting");
      await ev(() => { const r = JSON.parse(localStorage.getItem("trellis-lock-v1")); r.until = 0; localStorage.setItem("trellis-lock-v1", JSON.stringify(r)); });
      ok(await ev(async () => (await AppLock.unlock("correct horse battery")) === "ok"), "after the wait it opens"); await ready(p);
      ok((await titles(p)).includes(TITLE), "the library is back");
    });

    await T("AR5-03", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS); await enable(p);
      await reloadSealed(p); await unlock(p, PASS); await ready(p);
      await ev(() => go("settings/general")); await wait(600);
      ok(await ev(() => !!document.querySelector('#lkSet [data-atr="on"]')), "Settings shows it as on");
      await p.fill('#lkSet form[data-form="atrest-off"] input[name="c"]', PASS); await p.click('#lkSet form[data-form="atrest-off"] button[type="submit"]');
      await p.waitForFunction(() => !TrellisAtRest.on() && /unencrypted again/.test(document.querySelector("#lkSet").innerText), null, { timeout: 20000 });
      const raw = await rawDump(p);
      ok(raw.includes(TITLE) && raw.includes(NOTE) , "the library is plain in storage again");
      ok(await ev(() => !localStorage.getItem("trellis-atrest-v1")), "the wrap record is gone");
      await p.reload(); await p.waitForFunction(() => !!document.getElementById("lkIn"), null, { timeout: 20000 });
      await unlock(p, PASS); await ready(p);
      ok((await titles(p)).includes(TITLE) && await ev(async () => !(await indexedDB.databases()).some(d => d.name === "trellis-atrest")), "after a reload the plain library opens with the (privacy) lock; the sealed database is gone");
    });

    await T("AR5-04", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS);
      // (a) killed after sealing, before the commit
      await ev(pass => { TrellisAtRest.test.pause = { at: "sealed" }; TrellisAtRest.enable(pass); }, PASS); await wait(4000);
      ok(await ev(() => JSON.parse(localStorage.getItem("trellis-atrest-v1")).state === "enabling"), "paused before the commit (state enabling)");
      await p.reload(); await p.waitForFunction(() => !!document.getElementById("lkIn"), null, { timeout: 20000 }); await unlock(p, PASS); await ready(p); await wait(500);
      ok((await titles(p)).includes(TITLE) && await ev(() => !localStorage.getItem("trellis-atrest-v1") && !TrellisAtRest.on()), "the next start opens the whole plain copy and drops the half-made sealed one");
      ok((await rawDump(p)).includes(TITLE), "the data is plain and unchanged");
      // (b) killed after the commit, before the plain copies were erased
      await ev(pass => { TrellisAtRest.test.pause = { at: "committed" }; TrellisAtRest.enable(pass); }, PASS); await wait(4000);
      ok(await ev(() => JSON.parse(localStorage.getItem("trellis-atrest-v1")).state === "on"), "paused after the commit");
      await reloadSealed(p); await unlock(p, PASS); await ready(p); await wait(1500);
      ok((await titles(p)).includes(TITLE), "the next start opens the sealed copy");
      ok(!(await rawDump(p)).includes(TITLE), "and erases the plain leftovers");
      // (c) turning it off, killed after the plain copy was written, before the commit
      await ev(pass => { TrellisAtRest.test.pause = { at: "plain" }; TrellisAtRest.disable(pass); }, PASS); await wait(4000);
      ok(await ev(() => JSON.parse(localStorage.getItem("trellis-atrest-v1")).state === "disabling"), "paused while turning off (state disabling)");
      await reloadSealed(p); await unlock(p, PASS); await ready(p); await wait(1500);
      ok((await titles(p)).includes(TITLE) && await ev(() => JSON.parse(localStorage.getItem("trellis-atrest-v1")).state === "on") && !(await rawDump(p)).includes(TITLE), "the sealed copy stayed whole: still on, partial plain copy erased");
    });

    await T("AR5-05", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS); await enable(p);
      await ev(() => { TrellisStorage.meta.set("w5dServer", { url: "http://127.0.0.1:9", token: "tok-ar5" }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web", auto: true }); });
      await reloadSealed(p); p.reqs.length = 0;
      const r = await ev(async () => { try { await syncNow("selfhosted-web"); return "ran"; } catch (e) { return e && e.code; } });
      await wait(3000);
      ok(r === "locked" && !p.reqs.some(u => u.startsWith("http://127.0.0.1:9")), "sync while locked is refused (code locked) and sends nothing: " + r);
    });

    await T("AR5-06", async ({ p, ev, ok, wait }) => {
      await ev(() => createTask({ title: "Reminder secret Wombat", status: "next", reminders: [{ at: Date.now() + 60000 }] }));
      await setLock(p, "pass", PASS); await enable(p);
      await p.addInitScript(() => { window.__notes = []; window.Notification = function (t, o) { window.__notes.push(t + " " + ((o && o.body) || "")); }; window.Notification.permission = "granted"; window.Notification.requestPermission = () => Promise.resolve("granted"); });
      await p.clock.install({ time: Date.now() });
      await reloadSealed(p);
      await p.clock.fastForward(5 * 60000); await wait(500);
      ok(await ev(() => !(window.__notes || []).some(x => /Wombat/.test(x)) && !S.ready), "while locked no reminder fires with task text (the library is closed): " + JSON.stringify(await ev(() => window.__notes)));
      ok(await ev(() => L("lock.notif") === "You have a reminder."), "notifications the OS shows for a locked device use the generic text (js/platform/platform.js upcoming)");
    });

    await T("AR5-07", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS); await enable(p);
      await reloadSealed(p);
      await p.click("#lkForgot"); await wait(200); await p.click("#lkWipe");
      await ready(p); await wait(500);
      ok(await ev(async () => !localStorage.getItem("trellis-atrest-v1") && !localStorage.getItem("trellis-lock-v1") && !(await indexedDB.databases()).some(d => d.name === "trellis-atrest") && Object.keys(S.tasks).length === 0), "Forgot it? → Erase removes the sealed library, the wrap record and the lock; Trellis starts empty");
    });

    await T("AR5-08", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS); await enable(p);
      await reloadSealed(p); await unlock(p, PASS); await ready(p);
      await ev(() => go("settings/general")); await wait(600);
      await p.fill('#lkSet form[data-form="lk-chg"] input[name="c"]', PASS); await p.fill('#lkSet form[data-form="lk-chg"] input[name="a"]', "1234"); await p.fill('#lkSet form[data-form="lk-chg"] input[name="b"]', "1234");
      await p.check('#lkSet form[data-form="lk-chg"] input[value="pin"]'); await p.click('#lkSet form[data-form="lk-chg"] button[type="submit"]'); await wait(800);
      ok(await ev(() => /must stay a passphrase/.test(document.querySelector("#lkSet").innerText) && AppLock.rec().kind === "pass"), "a PIN is refused while the data is encrypted");
      await p.fill('#lkSet form[data-form="lk-off"] input[name="c"]', PASS); await p.click('#lkSet form[data-form="lk-off"] button[type="submit"]'); await wait(500);
      ok(await ev(() => /first/.test(document.querySelector("#lkSet").innerText) && !!AppLock.rec()), "removing the lock is refused while on");
      await p.fill('#lkSet form[data-form="lk-chg"] input[name="c"]', PASS); await p.fill('#lkSet form[data-form="lk-chg"] input[name="a"]', "a brand new passphrase"); await p.fill('#lkSet form[data-form="lk-chg"] input[name="b"]', "a brand new passphrase");
      await p.check('#lkSet form[data-form="lk-chg"] input[value="pass"]'); await p.click('#lkSet form[data-form="lk-chg"] button[type="submit"]');
      await p.waitForFunction(() => /App lock saved/.test(document.querySelector("#lkSet").innerText), null, { timeout: 20000 });
      await ev(() => AppLock.lockNow()); // Lock now: flush, reload without the key
      await p.waitForFunction(() => typeof TrellisAtRest !== "undefined" && TrellisAtRest.waiting() && !!document.getElementById("lkIn"), null, { timeout: 20000 });
      ok(await ev(() => !S.ready), "Lock now reloads the page without the key");
      await unlock(p, PASS); await wait(2500);
      ok(await ev(() => !S.ready), "the old passphrase no longer opens the data");
      await unlock(p, "a brand new passphrase"); await ready(p);
      ok((await titles(p)).includes(TITLE), "the new passphrase opens it (the same data key, re-wrapped)");
    });

    await T("AR5-09", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS);
      await ev(async () => { await W7D.files.putFile("att-before", new Blob(["Armadillo file contents before"], { type: "text/plain" })); await IOXUI.runBackup("manual"); });
      await enable(p); await wait(500);
      await ev(async () => { await W7D.files.putFile("att-after", new Blob(["Armadillo file contents after"], { type: "text/plain" })); await IOXUI.runBackup("manual"); });
      const raw = await rawDump(p);
      ok(!raw.includes("Armadillo") && !raw.includes(TITLE), "large attachments (stored before and after) and backups are sealed on the device");
      const back = await ev(async () => [await (await W7D.files.getFile("att-before")).text(), await (await W7D.files.getFile("att-after")).text()]);
      ok(back[0] === "Armadillo file contents before" && back[1] === "Armadillo file contents after", "the files come back plain");
      const dl = await ev(async () => { await IOXUI.loadList(); const id = IOXUI.list[0].id; let got = ""; const d0 = CAP.downloads; CAP.downloads = { save: o => { got = String(o.data); return Promise.resolve(); } }; try { await ACT["io-bk-dl"]({ dataset: { v: id } }); await new Promise(r => setTimeout(r, 300)); } finally { CAP.downloads = d0; } return got; });
      ok(dl.includes(TITLE), "a downloaded backup is the plain JSON");
    });

    await T("AR5-15", async ({ p, ev, ok }) => {
      await seed(p); await setLock(p, "pass", PASS);
      await ev(() => {
        localStorage.setItem("w10a-chats-v1", JSON.stringify({ v: 1, list: [{ id: "c1", title: "Wombat chat", msgs: [] }] })); localStorage.setItem("trellis-plx-inbox-v1", JSON.stringify([{ id: "n1", text: "Wombat notice" }]));
        localStorage.setItem("trellis-vx-ics-v1", JSON.stringify({ f1: { v: 2, at: 1, events: [{ uid: "e1", summary: "Wombat meeting" }] } }));
      });
      await enable(p); await ev(() => AtRestSide.flush()); ok(!(await rawDump(p)).includes("Wombat"), "chats, the inbox and calendar feeds are sealed when it is turned on");
      await ev(async () => { localStorage.setItem("w10a-lp-v1", JSON.stringify({ "https://a.example": { v: { title: "Numbat preview" }, at: 1 } })); await AtRestSide.flush(); });
      await reloadSealed(p); const raw = await rawDump(p); ok(!/Wombat|Numbat/.test(raw), "nor is anything of them readable while it waits for the passphrase");
      await unlock(p, PASS); await ready(p);
      const back = () => ["w10a-chats-v1", "trellis-plx-inbox-v1", "trellis-vx-ics-v1", "w10a-lp-v1"].map(k => localStorage.getItem(k)).join("\n");
      const got = await ev(back); ok(["Wombat chat", "Wombat notice", "Wombat meeting", "Numbat preview"].every(t => got.includes(t)), "the passphrase brings them all back");
      await ev(pass => TrellisAtRest.disable(pass), PASS); ok((await rawDump(p)).includes("Wombat chat") && (await ev(back)) === got, "turning it off leaves them plain and whole");
    });

    await T("AR5-10", async ({ p, ev, ok, wait }) => {
      const tEnable = await ev(async pass => {
        const tasks = {}; for (let i = 0; i < 10000; i++) { const t = blankTask(); t.title = "Bulk task " + i; t.notes = "Some note text for task number " + i + " ".repeat(40); tasks[t.id] = t; }
        Store.withOrigin("load", () => Store.replaceAll({ tasks })); await store.flush && store.flush();
        await appLock(); const h = await AppLockCore.hashSecret(pass); localStorage.setItem(AppLockCore.KEY, JSON.stringify(Object.assign({ v: 1, kind: "pass", idle: 0, hide: false, fails: 0, until: 0 }, h)));
        const t0 = performance.now(); await TrellisAtRest.enable(pass); return Math.round(performance.now() - t0);
      }, PASS);
      await reloadSealed(p);
      const t0 = Date.now(); await unlock(p, PASS); await ready(p); const tUnlock = Date.now() - t0;
      const st = await ev(() => Object.assign({ n: Object.keys(Store.state().tasks).length }, TrellisAtRest.stats));
      console.log(`    AR5-10 timings: enable ${tEnable} ms; unlock to ready ${tUnlock} ms (derive ${st.deriveMs} ms, open records ${st.unlockMs} ms) for ${st.n} tasks`);
      ok(st.n === 10000 && tUnlock < 15000, "10,000 tasks unlock in reasonable time: " + tUnlock + " ms");
    });
    /* ---------------------------------------------------------------- passkey unlock of the sealed data (PRF wrap) */
    const wrapsOf = () => (JSON.parse(localStorage.getItem("trellis-atrest-v1") || "{}").wraps || []);
    const lockNowSealed = async p => { await p.evaluate(() => AppLock.lockNow()); await p.waitForFunction(() => typeof TrellisAtRest !== "undefined" && TrellisAtRest.waiting() && !!document.getElementById("lkIn"), null, { timeout: 20000 }); };
    const pkStatus = p => p.waitForFunction(() => /didn't open/.test((document.getElementById("lkSt") || {}).textContent || ""), null, { timeout: 15000 });
    const lkSays = (p, re) => p.waitForFunction(src => new RegExp(src).test((document.querySelector("#lkSet") || {}).innerText || ""), re.source, { timeout: 20000 });
    await T("AR5-11", async ({ p, ev, ok, wait }) => {
      await seed(p); await setLock(p, "pass", PASS);
      await ev(() => go("settings/general")); await p.waitForSelector('#lkSet form[data-form="lk-pk-add"]', { timeout: 15000 });
      await p.fill('#lkSet form[data-form="lk-pk-add"] input[name="c"]', PASS); await p.click('#lkSet form[data-form="lk-pk-add"] button[type="submit"]');
      await lkSays(p, /Passkey added/);
      await enable(p); await ev(() => AppLock.fill()); await wait(200);
      ok(await ev(() => !!document.querySelector('#lkSet form[data-form="lk-pk-prf"]') && /doesn't open the encrypted data/.test(document.querySelector("#lkSet").innerText)), "with encryption on, Settings says the passkey doesn't open the data yet and offers to let it");
      await p.fill('#lkSet form[data-form="lk-pk-prf"] input[name="c"]', "not the passphrase"); await p.click('#lkSet form[data-form="lk-pk-prf"] button[type="submit"]');
      await lkSays(p, /wrong/);
      ok((await ev(wrapsOf)).length === 0, "a wrong current passphrase adds no passkey wrap");
      await p.fill('#lkSet form[data-form="lk-pk-prf"] input[name="c"]', PASS); await p.click('#lkSet form[data-form="lk-pk-prf"] button[type="submit"]');
      await p.waitForSelector('#lkSet [data-lk-prf="on"]', { timeout: 20000 });
      const w = await ev(wrapsOf), pkId = await ev(() => AppLock.rec().pk.id);
      ok(w.length === 1 && w[0].kind === "prf" && w[0].id === pkId && !!w[0].salt && !!w[0].ct && (await ev(() => !!JSON.parse(localStorage.getItem("trellis-atrest-v1")).wrap.ct)), "the passkey's PRF wrap sits next to the passphrase wrap in the wrap record");
      const raw = await rawDump(p); ok(![TITLE, NOTE, PAGE, PASS].some(x => raw.includes(x)), "raw storage holds no plaintext and no passphrase");
      await reloadSealed(p);
      ok(await ev(() => !!document.getElementById("lkPk") && !S.ready), "while sealed, the lock screen offers Use passkey");
      await p.click("#lkPk"); await ready(p);
      ok((await titles(p)).includes(TITLE), "the passkey opens the sealed data (PRF output, HKDF, data key)");
      const good = await ev(() => localStorage.getItem("trellis-atrest-v1"));
      await ev(() => { const r = JSON.parse(localStorage.getItem("trellis-atrest-v1")); const c = atob(r.wraps[0].ct).split(""); c[5] = String.fromCharCode(c[5].charCodeAt(0) ^ 1); r.wraps[0].ct = btoa(c.join("")); localStorage.setItem("trellis-atrest-v1", JSON.stringify(r)); });
      await reloadSealed(p); await p.click("#lkPk"); await pkStatus(p);
      ok(await ev(() => !S.ready && TrellisAtRest.waiting() && !!document.getElementById("appLock")), "a damaged passkey wrap opens nothing (never the screen alone)");
      await ev(g => localStorage.setItem("trellis-atrest-v1", g), good);
      await reloadSealed(p);
      await unlock(p, PASS); await ready(p); ok((await titles(p)).includes(TITLE), "the passphrase stays the fallback");
      await ev(() => go("settings/general")); await p.waitForSelector('#lkSet form[data-form="lk-chg"]', { timeout: 15000 });
      await p.fill('#lkSet form[data-form="lk-chg"] input[name="c"]', PASS); await p.fill('#lkSet form[data-form="lk-chg"] input[name="a"]', "a brand new passphrase"); await p.fill('#lkSet form[data-form="lk-chg"] input[name="b"]', "a brand new passphrase");
      await p.check('#lkSet form[data-form="lk-chg"] input[value="pass"]'); await p.click('#lkSet form[data-form="lk-chg"] button[type="submit"]');
      await lkSays(p, /App lock saved/);
      ok((await ev(wrapsOf)).length === 1, "a new passphrase keeps the passkey wrap (same data key)");
      await lockNowSealed(p); await p.click("#lkPk"); await ready(p);
      ok((await titles(p)).includes(TITLE), "... and the passkey still opens the data after the passphrase changed");
      await ev(() => go("settings/general")); await p.waitForSelector('#lkSet [data-act="lk-pk-off"]', { timeout: 15000 }); await p.click('#lkSet [data-act="lk-pk-off"]');
      await lkSays(p, /Passkey removed/);
      ok((await ev(wrapsOf)).length === 0 && !(await ev(() => AppLock.rec().pk)), "removing the passkey removes its wrap");
      await lockNowSealed(p); ok(!(await p.$("#lkPk")), "removed: no passkey button while sealed");
      await unlock(p, "a brand new passphrase"); await ready(p);
      await ev(() => go("settings/general")); await p.waitForSelector('#lkSet form[data-form="lk-pk-add"]', { timeout: 15000 });
      await p.fill('#lkSet form[data-form="lk-pk-add"] input[name="c"]', "a brand new passphrase"); await p.click('#lkSet form[data-form="lk-pk-add"] button[type="submit"]');
      await p.waitForSelector('#lkSet [data-lk-prf="on"]', { timeout: 20000 });
      const w2 = await ev(wrapsOf), id2 = await ev(() => AppLock.rec().pk.id);
      ok(w2.length === 1 && w2[0].id === id2, "a passkey added while encryption is on wraps the data key at once");
      await lockNowSealed(p); await p.click("#lkPk"); await ready(p);
      ok((await titles(p)).includes(TITLE), "... and opens the sealed data");
      await lockNowSealed(p); await p.cdp.send("WebAuthn.setUserVerified", { authenticatorId: p.auth, isUserVerified: false }); // last: the virtual authenticator refuses every later request
      await p.click("#lkPk"); await pkStatus(p);
      ok(await ev(() => !S.ready), "without user verification it stays sealed, with a message");
      await unlock(p, "a brand new passphrase"); await ready(p); ok((await titles(p)).includes(TITLE), "... and the passphrase opens it");
    }, { webauthn: { hasPrf: true } });

    await T("AR5-12", async ({ p, ev, ok }) => {
      await seed(p); await setLock(p, "pass", PASS); await enable(p);
      await ev(() => go("settings/general")); await p.waitForSelector('#lkSet form[data-form="lk-pk-add"]', { timeout: 15000 });
      await p.fill('#lkSet form[data-form="lk-pk-add"] input[name="c"]', PASS); await p.click('#lkSet form[data-form="lk-pk-add"] button[type="submit"]');
      await lkSays(p, /doesn't open the encrypted data/);
      ok(!!(await ev(() => AppLock.rec().pk)) && (await ev(wrapsOf)).length === 0, "without PRF the passkey is added for the screen only: no wrap of the data key");
      await reloadSealed(p);
      ok(!(await p.$("#lkPk")), "... and Use passkey stays hidden while the data is sealed");
      await unlock(p, PASS); await ready(p); ok((await titles(p)).includes(TITLE), "the passphrase opens it");
    }, { webauthn: { hasPrf: false } });
    /* AR5-13 (clean code audit A7 step 4): when the copy's check fails, turning it on leaves the plain library in use and
       no record or sealed database behind; turning it off leaves the sealed library in use with the record back "on".
       Refusals: a PIN lock gives need_pass, a page without IndexedDB gives unavailable; nothing changes. */
    await T("AR5-13", async ({ p, ev, ok }) => {
      await seed(p);
      await setLock(p, "pin", "4826");
      ok(await ev(pass => TrellisAtRest.enable(pass).then(() => "", e => e.code), PASS) === "need_pass" && !(await ev(() => TrellisAtRest.on())), "a PIN lock: need_pass, still off");
      await setLock(p, "pass", PASS);
      const fail = () => ev(pass => { TrellisAtRest.test.failVerify = true; return TrellisAtRest.enable(pass).then(() => "", e => e.code).finally(() => { TrellisAtRest.test.failVerify = false; }); }, PASS);
      ok(await fail() === "verify", "the copy's check fails: verify");
      const after = { on: await ev(() => TrellisAtRest.on()), rec: await ev(() => localStorage.getItem("trellis-atrest-v1")), dbs: await dbs(p) };
      ok(!after.on && !after.rec && !after.dbs.includes("trellis-atrest"), "turning it on rolled back: no record, no sealed database: " + JSON.stringify(after));
      ok((await titles(p)).includes(TITLE) && (await rawDump(p)).includes(NOTE), "the plain library is still in use and whole");
      await p.reload(); await ready(p); ok((await titles(p)).includes(TITLE), "and after a reload");
      await enable(p);
      const off = await ev(pass => { TrellisAtRest.test.failVerify = true; return TrellisAtRest.disable(pass).then(() => "", e => e.code).finally(() => { TrellisAtRest.test.failVerify = false; }); }, PASS);
      ok(off === "verify" && await ev(() => TrellisAtRest.on() && TrellisAtRest.active()), "turning it off with a failed check: verify, still on and open");
      ok(await ev(() => JSON.parse(localStorage.getItem("trellis-atrest-v1")).state) === "on" && (await dbs(p)).includes("trellis-atrest"), "the record is back to on and the sealed database stays");
      await reloadSealed(p); await unlock(p, PASS); await ready(p); ok((await titles(p)).includes(TITLE), "the sealed library still opens with the passphrase");
      await ev(() => { Object.defineProperty(window, "indexedDB", { value: undefined, configurable: true }); });
      ok(await ev(() => !TrellisAtRest.available()), "without IndexedDB it is not available");
    });
    await T("AR5-13b", async ({ p, ev, ok }) => {
      await seed(p); await setLock(p, "pass", PASS);
      await ev(() => { Object.defineProperty(window, "indexedDB", { value: undefined, configurable: true }); });
      ok(await ev(pass => TrellisAtRest.enable(pass).then(() => "", e => e.code), PASS) === "unavailable" && !(await ev(() => localStorage.getItem("trellis-atrest-v1"))), "without IndexedDB: unavailable, no record written");
    });
    /* AR5-14 (clean code audit A7 step 4, the moved record): the record changes in another tab of the same origin. */
    await T("AR5-14", async ({ p, ctx, ok }) => {
      await seed(p); await setLock(p, "pass", PASS);
      const url = p.url();
      const open = async () => { const q = await ctx.newPage(); await q.route(/^https?:\/\//, r => (r.request().url().startsWith(new URL(url).origin + "/") ? r.continue() : r.abort())); await q.goto(url); return q; };
      const q = await open(); await ready(q); await q.evaluate(() => { TrellisStorage.noReload = true; if (typeof TrellisAtRest !== "undefined") TrellisAtRest.test.noReload = true; });
      ok(await enable(p), "turned on in the first tab");
      await q.waitForFunction(() => TrellisStorage.frozen(), null, { timeout: 10000 }); ok(true, "the second tab froze when the record changed");
      await q.evaluate(async () => { createTask({ title: "Stale tab edit", status: "inbox" }); await (store.flush && store.flush()); W9P.flush(); });
      ok(!(await rawDump(p)).includes("Stale tab edit"), "the frozen tab's edit reached no storage");
      await q.close();
      const r = await open(); await r.waitForFunction(() => !!document.getElementById("lkIn"), null, { timeout: 20000 }); await unlock(r, PASS); await ready(r);
      ok((await titles(r)).includes(TITLE), "a third tab opens the sealed library");
      const reloaded = r.waitForEvent("load", { timeout: 20000 });
      ok(await p.evaluate(pass => TrellisAtRest.disable(pass).then(() => !TrellisAtRest.on()), PASS), "turned off in the first tab");
      await reloaded; await ready(r);
      ok((await titles(r)).includes(TITLE) && !(await r.evaluate(() => localStorage.getItem("trellis-atrest-v1"))), "the third tab reloaded and opens plain and whole");
    }, { http: true });
  } finally { await browser.close(); if (srv) srv.close(); }
  if (fails.length) { console.log(`\natrest.smoke.js: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exit(1); }
  console.log(`\natrest.smoke.js: ${n} checks passed`);
})();
