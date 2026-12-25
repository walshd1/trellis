/* Package l-crypto in the page (lib/kdf.js, js/sync/kdf-worker.js, js/security/pass-ui.js, js/sync/sync-settings.js,
 * js/security/applock.js): Argon2id runs in a worker without freezing the page, and new passphrases get the strength rules.
 * Needs the sync server serving the page, so run it from a folder outside .claude/ (the server refuses dot-folder paths).
 *   LCS-01 Argon2id in the page: the known answer (PHC reference vector) from the worker engine; the derivation time of the
 *          default settings (printed); the main thread keeps running timers meanwhile; nothing loads at start-up
 *   LCS-02 Settings → Sync → turn encryption on: a redraw from a script's load event keeps what is being typed; the meter appears on typing, a common password and a short one are refused
 *          with the reason; Generate a passphrase fills both fields with six words; turning on with it makes an Argon2id key
 *          and the server copy names {name: "argon2id", m: 65536, t: 3, p: 1}
 *   LCS-04 following a newer key generation (sealed under the same passphrase), once the person said "Use the new key" (the
 *          change is unsigned: js/sync/sync-rot.js): the write key moves, meta deltaSnap is set, and
 *          the credential is re-registered (PUT …/credential) without removing the other devices (rekeyKeep)
 *   LCS-03 App lock: a common passphrase is refused, a PIN is not checked against the rules
 * Run: node app/test/key-derivation.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const APP_DIR = path.resolve(__dirname, "..");
let n = 0; const fails = [];
const ok0 = id => (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
const TOKEN = "lcr-smoke-owner-0123456789abcdef";
/** Start the sync server serving this app folder on a free port, with a fresh data folder → {base, close}. */
async function startServer() {
  return startSyncServer({ tmpPrefix: "lcr-smoke-", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" } });
}

(async () => {
  const browser = await chromium.launch(); let h = null; let id = "LCS-01";
  try {
    h = await startServer();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
    const loaded = []; p.on("request", r => loaded.push(r.url()));
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
    await p.goto(h.base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
    const ev = (f, a) => p.evaluate(f, a);

    // LCS-01 Argon2id in a worker
    let ok = ok0(id);
    ok(!loaded.some(u => /kdf|argon2|pass-strength|common-passwords|pass-ui/.test(u)), "start-up loads none of the KDF or strength files");
    const kat = await ev(async () => {
      await lzSrc("lib/kdf.js");
      const out = await TrellisKdf.derive("password", new TextEncoder().encode("somesalt"), { name: "argon2id", m: 65536, t: 2, p: 1 });
      return { hex: [...out].map(b => b.toString(16).padStart(2, "0")).join(""), engine: TrellisKdf.lastEngine() };
    });
    ok(kat.hex === "09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7", "the PHC reference vector from the page");
    ok(kat.engine === "worker", "it ran in the worker (js/sync/kdf-worker.js): " + kat.engine);
    const t = await ev(async () => {
      const salt = crypto.getRandomValues(new Uint8Array(16)); const times = []; let ticks = 0; const iv = setInterval(() => ticks++, 10);
      for (let i = 0; i < 3; i++) { const t0 = performance.now(); await TrellisKdf.derive("violin harbor cactus maple ostrich lantern", salt, TrellisKdf.DEFAULT); times.push(Math.round(performance.now() - t0)); }
      clearInterval(iv); return { times, ticks, total: times.reduce((a, b) => a + b, 0) };
    });
    console.log("  info - Argon2id m=64 MiB t=3 p=1 in headless Chromium (worker, incl. start-up): " + t.times.join(" / ") + " ms");
    ok(t.times.every(x => x < 10000), "the default settings derive in under 10 s");
    ok(t.ticks >= t.total / 10 / 3, `the main thread kept running meanwhile (${t.ticks} timer ticks of 10 ms in ${t.total} ms)`);

    // LCS-02 Settings → Sync → turn encryption on
    id = "LCS-02"; ok = ok0(id);
    await ev(([u, tk]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: tk }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); createTask({ title: "Sealed with Argon2id", status: "next" }); }, [h.base, TOKEN]);
    await ev(() => go("settings/sync")); await p.waitForSelector('#pxEnc form[data-form="px-enc-on"]', { timeout: 15000 });
    const F = '#pxEnc form[data-form="px-enc-on"]';
    await p.type(F + ' input[name="pass"]', "password1234");
    // a redraw started by a script's load event (WebKit reports it to the code a lazy file's promise resumes) waits while the
    // field is being typed into, instead of replacing the form and dropping what was typed
    const kept = await ev(async () => { const t = new EventTarget(); t.addEventListener("load", () => window.refreshSettings()); t.dispatchEvent(new Event("load")); await new Promise(r => setTimeout(r, 250)); return document.querySelector('#pxEnc input[name="pass"]').value; }); // after the batched redraw (100 ms at most)
    ok(kept === "password1234", "a Settings redraw from a script's load event keeps the passphrase being typed: " + JSON.stringify(kept));
    // WebKit also reports a finished event (a keystroke's) as window.event to code that runs after it: that is not the user's own
    // action either, so the redraw is batched and waits, instead of drawing at once over the field (CI: "sword1234" was left)
    const kept2 = await ev(async () => {
      const done = new Event("input", { bubbles: true }); document.querySelector('#pxEnc input[name="pass"]').dispatchEvent(done); // finished: eventPhase NONE
      Object.defineProperty(window, "event", { configurable: true, get: () => done });
      try { window.refreshSettings(); } finally { delete window.event; }
      await new Promise(r => setTimeout(r, 250)); return document.querySelector('#pxEnc input[name="pass"]').value;
    });
    ok(kept2 === "password1234", "a Settings redraw while a finished keystroke is still reported as the current event keeps it too: " + JSON.stringify(kept2));
    // and any redraw at all, even one that skips the wait (renderBody straight away), keeps the typed text, caret and focus
    const kept3 = await ev(() => { renderBody(); const i = document.querySelector('#pxEnc input[name="pass"]'); return { v: i.value, focus: document.activeElement === i, caret: i.selectionStart }; });
    ok(kept3.v === "password1234" && kept3.focus && kept3.caret === 12, "a redraw that does not wait keeps the typed passphrase, focus and caret: " + JSON.stringify(kept3));
    await p.waitForFunction(() => { const m = document.querySelector("#pxEnc [data-pw-meter]"); return m && m.dataset.code === "common"; }, null, { timeout: 15000 });
    ok(true, "the meter appears while typing and names a common password");
    await p.fill(F + ' input[name="pass2"]', "password1234"); await p.click(F + ' button[type="submit"]');
    await p.waitForFunction(() => /most common passwords/.test(document.querySelector("#pxEnc").innerText), null, { timeout: 10000 });
    ok(!(await ev(() => SyncEnc.state().on)), "a common password is refused with the reason; encryption stays off");
    await p.fill(F + ' input[name="pass"]', "short pass"); await p.fill(F + ' input[name="pass2"]', "short pass");
    await ev(() => { const f = document.querySelector('#pxEnc form[data-form="px-enc-on"]'); f.querySelectorAll("input").forEach(i => i.removeAttribute("minlength")); f.requestSubmit(); });
    await p.waitForFunction(() => /at least 12 characters/.test(document.querySelector("#pxEnc").innerText), null, { timeout: 10000 });
    ok(true, "a passphrase under 12 characters is refused (also without the browser's minlength)");
    await p.click(F + ' [data-act="pw-gen"]');
    await p.waitForFunction(() => { const i = document.querySelector('#pxEnc input[name="pass"]'); return i && i.value.split("-").length === 6; }, null, { timeout: 10000 });
    // a redraw that is not the user's own (a lazy file, a server answer: CI Firefox, where one landed just after Generate and
    // emptied both fields, so the submit below never turned encryption on) keeps the generated passphrase
    const genKept = await ev(async () => { const t = new EventTarget(); t.addEventListener("load", () => window.refreshSettings()); t.dispatchEvent(new Event("load")); await new Promise(r => setTimeout(r, 250)); const f = document.querySelector('#pxEnc form[data-form="px-enc-on"]'); return { a: f.pass.value, b: f.pass2.value }; });
    ok(genKept.a.split("-").length === 6 && genKept.a === genKept.b, "a Settings redraw after Generate keeps the generated passphrase in both fields");
    const gen = await ev(() => { const f = document.querySelector('#pxEnc form[data-form="px-enc-on"]'); return { a: f.pass.value, b: f.pass2.value, type: f.pass.type, code: f.querySelector("[data-pw-meter]").dataset.code, note: /Write it down/.test(f.innerText) }; });
    ok(gen.a === gen.b && gen.a.length >= 12 && gen.type === "text" && gen.code === "" && gen.note, "Generate fills both fields with six words, shown, accepted, with a write-it-down note: " + gen.a.replace(/[a-z]/g, "x") + " " + JSON.stringify({ type: gen.type, code: gen.code, note: gen.note }));
    await p.click(F + ' button[type="submit"]');
    await p.waitForFunction(() => SyncEnc.state().on && SyncEnc.state().unlocked && !PX.encBusy && !PX.syncBusy, null, { timeout: 60000 });
    ok(await ev(() => SyncEnc.state().kdf === "argon2id" && SyncEnc.state().gen === 0), "encryption is on with an Argon2id key, generation 0");
    const srv = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).json();
    ok(srv.format === "trellis-sync-enc" && JSON.stringify(srv.kdf) === JSON.stringify({ name: "argon2id", m: 65536, t: 3, p: 1 }) && !JSON.stringify(srv).includes("Sealed with Argon2id"), "the server copy is sealed and names the Argon2id settings: " + JSON.stringify(srv.kdf));

    // LCS-04 following a newer key generation: the write key moves, the whole snapshot is sealed again, and this device's
    // credential is re-registered keeping the other devices (Hooks "syncEnc:switched" → js/sync/devices.js rekeyKeep)
    id = "LCS-04"; ok = ok0(id);
    const puts = [];
    // The stub below plays the server's answer to the re-registration. A real server signs its answers (docs/SECURITY-MODEL.md
    // 5h stops a network attacker, not the server), so the device meets this server unpinned for it: no key document, pin
    // forgotten (an unsigned stand-in answer to a pinned device is an interception and stops the sync).
    await p.route("**/.well-known/trellis-server-key", r => r.fulfill({ status: 404, contentType: "application/json", body: "{\"error\":\"not found\"}" }));
    await ev(() => localStorage.removeItem("trellis-server-pins"));
    await p.route(/\/v1\/devices\/dev-lcs\/credential$/, r => { puts.push({ method: r.request().method(), body: JSON.parse(r.request().postData() || "{}") }); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) }); });
    const fol = await ev(async pass => {
      TrellisStorage.meta.set("deltaSnap", false);
      TrellisStorage.meta.set("w5dServer", Object.assign({}, TrellisStorage.meta.get("w5dServer", {}), { deviceId: "dev-lcs", devGuid: null, rekey: null }));
      const s = TrellisSync.newSalt(); const k = await TrellisSync.deriveKey(pass, s, TrellisKdf.DEFAULT);
      const env = await TrellisSync.encryptText(JSON.stringify({ format: "trellis-sync", version: 1, deviceId: "other", tasks: {}, projects: {}, pages: {}, settings: {} }), k, s, TrellisKdf.DEFAULT, { deviceId: "other", ctr: Date.now() + 5000, gen: 5 });
      await SyncEnc.ring.unlock(pass, [s + "#argon2id:65536:3:1"]);
      // the change is not signed by a device this one trusts, so it is not followed until the person says so
      // (js/sync/sync-rot.js; test/sync-rot.smoke.js); the sync that "Use the new key" starts is held back here
      const first = await SyncEnc.ring.decode(JSON.stringify(env)).then(() => "followed", e => e && e.code);
      for (let i = 0; i < 400 && !SyncRot.state().pending; i++) await new Promise(r => requestAnimationFrame(r));
      const asked = { first, salt: SyncEnc.state().salt !== s, pending: !!SyncRot.state().pending };
      const real = window.syncNow; window.syncNow = () => Promise.resolve(); try { ACT["rot-use"](); } finally { window.syncNow = real; }
      await SyncEnc.ring.decode(JSON.stringify(env));
      const w = TrellisStorage.meta.get("w5dServer", {});
      const out = { asked, s, salt: SyncEnc.state().salt, gen: SyncEnc.state().gen, old: SyncEnc.state().old.count, snap: TrellisStorage.meta.get("deltaSnap", false), rekey: w.rekey, keep: w.rekeyKeep };
      await TrellisDevices.ensure();
      const w2 = TrellisStorage.meta.get("w5dServer", {}); out.after = { rekey: w2.rekey || null, keep: w2.rekeyKeep || null, tokenChanged: w2.token !== w.token };
      return out;
    }, gen.a);
    ok(fol.asked.first === "key_change" && fol.asked.salt && fol.asked.pending, "an unsigned key change is not followed before the person is asked: " + JSON.stringify(fol.asked));
    ok(fol.salt === fol.s && fol.gen === 5 && fol.old >= 1, "the device follows the newer generation; the older key stays, read-only (" + fol.old + ")");
    ok(fol.snap === true && fol.rekey === fol.s && fol.keep === true, "the next sync seals the whole snapshot; a re-registration keeping the other devices is due");
    ok(puts.length === 1 && puts[0].method === "PUT" && typeof puts[0].body.credential === "string" && !("others" in puts[0].body), "the credential is re-registered without removing the other devices: " + JSON.stringify(Object.keys(puts[0] ? puts[0].body : {})));
    ok(!fol.after.rekey && !fol.after.keep && fol.after.tokenChanged, "done: nothing more is due and the device signs in with its new credential");
    await ev(() => TrellisStorage.meta.set("w5dServer", Object.assign({}, TrellisStorage.meta.get("w5dServer", {}), { deviceId: null, devGuid: null, rekey: null, rekeyKeep: null })));

    // LCS-03 App lock
    id = "LCS-03"; ok = ok0(id);
    await ev(() => go("settings/general")); await p.waitForSelector('#lkSet form[data-form="lk-on"]', { timeout: 15000 });
    await p.check('#lkSet input[name="k"][value="pass"]');
    await p.fill('#lkSet input[name="a"]', "iloveyou1234"); await p.fill('#lkSet input[name="b"]', "iloveyou1234"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]');
    await p.waitForFunction(() => /most common passwords/.test(document.querySelector("#lkSet").innerText), null, { timeout: 10000 });
    ok(!(await ev(() => localStorage.getItem("trellis-lock-v1"))), "a common lock passphrase is refused, nothing stored");
    await p.check('#lkSet input[name="k"][value="pin"]');
    await p.fill('#lkSet input[name="a"]', "2468"); await p.fill('#lkSet input[name="b"]', "2468"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]');
    await p.waitForFunction(() => !!localStorage.getItem("trellis-lock-v1"), null, { timeout: 15000 });
    ok(true, "a PIN is not held to the passphrase rules");
    ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  } catch (e) { fails.push(id + ": " + (e && e.message)); console.log("  FAIL - " + id + ": " + (e && e.stack)); }
  finally { await browser.close(); if (h) h.close(); }
  console.log(`\nkey-derivation.smoke.js: ${n} checks passed, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})();
