/* End-to-end encryption by default for remote sync providers, in the page (js/sync/sync-settings.js gate and marker,
 * js/sync/e2e-setup.js dialog, js/sync/sync.js SyncE2E; docs/SECURITY-MODEL.md section 5). The real sync server serves the
 * page; "remote" is https://trellis-remote.test, forwarded to it by the test seam test/e2e-lib.js aliasRemote.
 * Needs the sync server serving the page, so run it from a folder outside .claude/ (the server refuses dot-folder paths).
 *   E2S-01 a remote server: Sync now opens the passphrase step (dialog named by its heading, focus in the passphrase field)
 *          and sends nothing; the marker shows in the shell's sync label and in Settings → Sync; nothing loads at start-up
 *   E2S-02 skipping needs the explicit action and a confirmation that says what it means; Escape is not a choice; the skip
 *          is recorded for this destination only, the sync runs, the marker stays, and the next sync does not ask
 *   E2S-03 the marker opens the same flow: two passphrases that differ and a common one are refused; a new passphrase
 *          (strength rules) turns encryption on, the server copy is sealed and the marker is gone
 *   E2S-04 a loopback server: no step, no marker
 *   E2S-05 an existing plain sync gets the offer once (not held); Escape brings it back at the next start; "Keep syncing
 *          without" (confirmed) ends it, the marker stays
 *   E2S-06 a second device joining an encrypted library: a new passphrase is refused and the step asks for the library's
 *          passphrase; a wrong one is refused there and opens nothing; with the right one the data opens
 *   E2S-07 another device turning encryption on: this device's next sync stops, says so, and the marker asks for the
 *          passphrase
 * Run: NODE_PATH=<repo>/node_modules node app/test/e2e-default.smoke.js */
"use strict";
const { browserType: chromium, lazyIdle, settle } = require("./browser-lib.js");
const { startSyncServer } = require("./sync-server-lib.js");
const { aliasRemote } = require("./e2e-lib.js");
const path = require("path");
const APP_DIR = path.resolve(__dirname, "..");
const TOK = { a: "e2s-smoke-token-a-0123456789abcdef", b: "e2s-smoke-token-b-0123456789abcdef", c: "e2s-smoke-token-c-0123456789abcdef" };
const PASS = "violin harbor cactus maple ostrich lantern";
let n = 0; const fails = [];
const ok0 = id => (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };

(async () => {
  const browser = await chromium.launch(); let h = null; let id = "setup";
  try {
    h = await startSyncServer({ tmpPrefix: "e2s-smoke-", env: { TRELLIS_SYNC_TOKENS: Object.values(TOK).join(","), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" } });
    const server = async tok => { const r = await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + tok } }); return r.status === 200 ? r.text() : ""; };
    const errs = [];
    /** A fresh browser context (one device) with the remote alias, on url → {p, ev, ctx}. */
    const device = async (where, loaded) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", serviceWorkers: "block" });
      const remote = await aliasRemote(ctx, h.base);
      const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); if (loaded) p.on("request", r => loaded.push(r.url()));
      await p.goto((where === "remote" ? remote : h.base) + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
      return { p, ctx, remote, ev: (f, a) => p.evaluate(f, a) };
    };
    const dlg = sel => `#modalWrap:not([hidden]) .e2e-dlg${sel || ""}`;
    // Settings redraws as lazy sections arrive; clicking a button replaced during that redraw can lose the click.
    const openSyncSettings = async d => {
      await d.ev(() => go("settings/sync"));
      await d.p.waitForSelector('[data-act="px-sync-now"]');
      await lazyIdle(d.p); await settle(d.p);
    };

    // E2S-01
    id = "E2S-01"; let ok = ok0(id);
    const loaded = []; const A = await device("remote", loaded);
    ok(!loaded.some(u => /e2e-setup/.test(u)), "the dialog's code is not loaded at start-up");
    await A.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); createTask({ title: "Remote secret task", status: "next" }); }, [A.remote, TOK.a]);
    await openSyncSettings(A);
    ok(await A.p.locator('#pxEnc [data-e2e-mark="plain"]').count() === 1 && /trellis-remote\.test/.test(await A.p.locator('#pxEnc [data-e2e-mark="plain"]').innerText()), "Settings → Sync: the marker names who can read the data");
    ok(await A.p.locator('#sync .e2e-mark[data-e2e-mark="plain"]').count() === 1, "the shell's sync label carries the marker");
    await A.p.click('[data-act="px-sync-now"]');
    // when the dialog does not come (seen now and then on WebKit in CI), say what the page saw instead of a bare timeout
    await A.p.waitForSelector(dlg('[data-e2e="setup"]'), { timeout: 30000 }).catch(async e => {
      const seen = await A.ev(() => ({ busy: PX.syncBusy, msg: PX.syncMsg, kind: PX.syncKind, lastError: (TrellisStorage.meta.get("sync", {}) || {}).lastError || null,
        setupLoaded: typeof E2ESetup !== "undefined", modal: (document.querySelector("#modalWrap:not([hidden])") || {}).innerText || null,
        toast: (document.querySelector(".toast, #toast") || {}).textContent || null, button: (document.querySelector('[data-act="px-sync-now"]') || {}).outerHTML || null })).catch(x => ({ evalFailed: String(x) }));
      throw new Error(e.message.split("\n")[0] + " — the page saw: " + JSON.stringify(seen) + (errs.length ? " — page errors: " + errs.slice(-3).join(" | ") : ""));
    });
    const a11y = await A.ev(() => { const m = document.querySelector("#modalWrap .modal"); const lab = document.getElementById(m.getAttribute("aria-labelledby") || ""); return { role: m.getAttribute("role"), modal: m.getAttribute("aria-modal"), name: lab ? lab.textContent : "", focus: document.activeElement && document.activeElement.name, live: !!m.querySelector("[data-e2e-msg][aria-live]") }; });
    ok(a11y.role === "dialog" && a11y.modal === "true" && /end-to-end encryption/.test(a11y.name) && a11y.focus === "pass" && a11y.live, "a dialog named by its heading, focus in the passphrase field, a live message line: " + JSON.stringify(a11y));
    ok(!/Remote secret task/.test(await server(TOK.a)), "nothing was sent to the server");
    ok(/Before the first sync/.test(await A.ev(() => PX.syncMsg)), "the sync result says why it waits");

    // E2S-02
    id = "E2S-02"; ok = ok0(id);
    await A.p.keyboard.press("Escape"); await A.p.locator("#modalWrap").waitFor({ state: "hidden" }); await lazyIdle(A.p); await settle(A.p);
    ok(await A.ev(() => document.getElementById("modalWrap").hidden && !TrellisStorage.meta.get("e2eChoice", null)), "Escape closes it without recording a choice");
    await A.p.click('[data-act="px-sync-now"]'); await A.p.waitForSelector(dlg('[data-e2e="setup"]'), { timeout: 30000 });
    ok(!/Remote secret task/.test(await server(TOK.a)), "the next Sync now asks again, still nothing sent");
    await A.p.click(dlg(" [data-e2e-skip]"));
    await A.p.waitForSelector(dlg('[data-e2e-view="skip"]'));
    const cons = await A.p.locator("[data-e2e-consequence]").innerText();
    ok(/trellis-remote\.test can read and change/.test(cons) && /forged certificate/.test(cons) && /proxy/.test(cons), "the confirmation says what it means in plain words: " + cons.slice(0, 80) + "…");
    ok(!/Remote secret task/.test(await server(TOK.a)), "the first click only asks for confirmation");
    await A.p.click(dlg(" [data-e2e-skip-go]"));
    await A.p.waitForFunction(() => !PX.syncBusy && TrellisStorage.meta.get("sync", {}).lastSyncAt, null, { timeout: 20000 });
    ok(/Remote secret task/.test(await server(TOK.a)), "the held sync runs (plain, as chosen)");
    const ch = await A.ev(() => TrellisStorage.meta.get("e2eChoice", {}));
    ok(Object.keys(ch).join() === "selfhosted-web|https://trellis-remote.test" && ch["selfhosted-web|https://trellis-remote.test"].skip > 0, "the skip is recorded for this destination on this device: " + JSON.stringify(Object.keys(ch)));
    await A.ev(() => scheduleRender()); await A.p.waitForTimeout(200);
    ok(await A.p.locator('#sync .e2e-mark[data-e2e-mark="plain"]').count() === 1, "the marker stays");
    await A.p.reload(); await A.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
    await A.ev(() => createTask({ title: "Second remote task", status: "next" }));
    const r2 = await A.ev(() => pxRunSync(true).then(() => PX.syncKind));
    await A.p.waitForTimeout(400);
    ok(r2 === "ok" && await A.ev(() => document.getElementById("modalWrap").hidden), "after a reload the next sync runs without asking again");
    ok(await A.p.locator('#sync .e2e-mark[data-e2e-mark="plain"]').count() === 1, "… and the marker is still there");

    // E2S-04 (before A turns encryption on)
    id = "E2S-04"; ok = ok0(id);
    const B = await device("local");
    await B.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); createTask({ title: "Loopback task", status: "next" }); }, [h.base, TOK.b]);
    const rb = await B.ev(() => pxRunSync(true).then(() => PX.syncKind));
    await B.p.waitForTimeout(400);
    ok(rb === "ok" && /Loopback task/.test(await server(TOK.b)) && await B.ev(() => document.getElementById("modalWrap").hidden), "a server on this device (127.0.0.1): the sync runs, no step");
    await B.ev(() => scheduleRender()); await B.p.waitForTimeout(100);
    ok(await B.p.locator("#sync .e2e-mark").count() === 0 && await B.ev(() => SyncE2E.status().marker === null), "no marker");
    await B.ctx.close();

    // E2S-03
    id = "E2S-03"; ok = ok0(id);
    await A.ev(() => go("inbox")); await A.p.waitForTimeout(200);
    await A.p.click('#sync .e2e-mark'); await A.p.waitForSelector(dlg('[data-e2e="enable"]'), { timeout: 10000 });
    ok(/not end-to-end encrypted/.test(await A.p.locator(dlg(" [data-e2e-lead]")).innerText()), "the marker opens the same flow, saying why");
    await A.p.fill(dlg(' input[name="pass"]'), PASS); await A.p.fill(dlg(' input[name="pass2"]'), PASS + " x");
    await A.p.click(dlg(' button[type="submit"]'));
    await A.p.waitForFunction(() => /don't match/.test((document.querySelector("[data-e2e-msg]") || {}).textContent || ""), null, { timeout: 15000 });
    ok(await A.ev(() => !SyncEnc.state().on && document.querySelector(".e2e-dlg").dataset.e2eView === "new") && !/trellis-sync-enc/.test(await server(TOK.a)), "two passphrases that differ are refused: nothing turned on, the server copy unchanged");
    await A.p.fill(dlg(' input[name="pass"]'), "password1234"); await A.p.fill(dlg(' input[name="pass2"]'), "password1234");
    await A.p.click(dlg(' button[type="submit"]'));
    await A.p.waitForFunction(() => /most common passwords/.test((document.querySelector("[data-e2e-msg]") || {}).textContent || ""), null, { timeout: 15000 });
    ok(await A.ev(() => !SyncEnc.state().on), "the strength rules apply (a common password is refused); nothing turned on");
    await A.p.fill(dlg(' input[name="pass"]'), PASS); await A.p.fill(dlg(' input[name="pass2"]'), PASS);
    await A.p.click(dlg(' button[type="submit"]'));
    await A.p.waitForFunction(() => SyncEnc.state().on && SyncEnc.state().unlocked && !PX.encBusy && document.getElementById("modalWrap").hidden, null, { timeout: 60000 });
    const sealed = await server(TOK.a);
    ok(/trellis-sync-enc/.test(sealed) && !/Remote secret task/.test(sealed), "encryption is on and the server copy is sealed");
    await A.ev(() => scheduleRender()); await A.p.waitForTimeout(200);
    ok(await A.p.locator("#sync .e2e-mark").count() === 0, "the marker is gone");

    // E2S-05
    id = "E2S-05"; ok = ok0(id);
    const C = await device("remote");
    await C.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web", lastSyncAt: Date.now() - 60000, lastProvider: "selfhosted-web" }); createTask({ title: "Old plain task", status: "next" }); }, [C.remote, TOK.c]);
    await C.p.reload(); await C.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
    await C.p.waitForSelector(dlg('[data-e2e="prompt"]'), { timeout: 10000 });
    ok(/not end-to-end encrypted/.test(await C.p.locator(dlg(" [data-e2e-lead]")).innerText()), "an existing plain sync: the offer opens by itself");
    await C.p.keyboard.press("Escape"); await C.p.waitForTimeout(200);
    const rc = await C.ev(() => pxRunSync(true).then(() => PX.syncKind)); await C.p.waitForTimeout(1800);
    ok(rc === "ok" && /Old plain task/.test(await server(TOK.c)) && await C.ev(() => document.getElementById("modalWrap").hidden), "the sync is not held, and the offer does not come back in this session");
    await C.p.reload(); await C.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
    await C.p.waitForSelector(dlg('[data-e2e="prompt"]'), { timeout: 10000 });
    ok(true, "Escape was not a choice: at the next start it is offered again");
    await C.p.click(dlg(" [data-e2e-skip]")); await C.p.waitForSelector(dlg('[data-e2e-view="skip"]'));
    await C.p.click(dlg(" [data-e2e-skip-go]")); await C.p.waitForTimeout(200);
    await C.p.reload(); await C.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 }); await C.p.waitForTimeout(2500);
    ok(await C.ev(() => document.getElementById("modalWrap").hidden), "after the confirmed choice it is not offered again");
    ok(await C.p.locator('#sync .e2e-mark[data-e2e-mark="plain"]').count() === 1, "the marker stays");

    // E2S-06
    id = "E2S-06"; ok = ok0(id);
    const D = await device("remote");
    await D.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); }, [D.remote, TOK.a]);
    await openSyncSettings(D);
    await D.p.click('[data-act="px-sync-now"]'); await D.p.waitForSelector(dlg('[data-e2e="setup"]'), { timeout: 30000 });
    const OTHER = "harbor violin maple cactus lantern ostrich zebra";
    await D.p.fill(dlg(' input[name="pass"]'), OTHER); await D.p.fill(dlg(' input[name="pass2"]'), OTHER); await D.p.click(dlg(' button[type="submit"]'));
    await D.p.waitForSelector(dlg('[data-e2e-view="join"]'), { timeout: 60000 });
    ok(/already end-to-end encrypted with another passphrase/.test(await D.p.locator("[data-e2e-msg]").innerText()) && await D.ev(() => !SyncEnc.state().on), "a new passphrase over an encrypted library: refused, encryption off again, the library's passphrase is asked for");
    ok(!/Remote secret task/.test(await server(TOK.a)) && /trellis-sync-enc/.test(await server(TOK.a)), "the server copy stays sealed");
    await D.p.fill(dlg(' input[name="pass"]'), OTHER + " wrong"); await D.p.click(dlg(' button[type="submit"]'));
    await D.p.waitForFunction(() => !PX.encBusy && /err/.test((document.querySelector("[data-e2e-msg]") || {}).className || ""), null, { timeout: 60000 });
    const wrong = await D.ev(() => ({ view: document.querySelector(".e2e-dlg").dataset.e2eView, unlocked: SyncEnc.state().unlocked, open: Object.values(S.tasks).some(t => t.title === "Remote secret task"), msg: document.querySelector("[data-e2e-msg]").textContent }));
    ok(wrong.view === "join" && !wrong.unlocked && !wrong.open, "a wrong passphrase when joining: refused in the same view, nothing unlocked, no data opened: " + JSON.stringify(wrong));
    ok(/trellis-sync-enc/.test(await server(TOK.a)) && !/Remote secret task/.test(await server(TOK.a)), "… and the server copy stays sealed");
    await D.p.fill(dlg(' input[name="pass"]'), PASS); await D.p.click(dlg(' button[type="submit"]'));
    await D.p.waitForFunction(() => SyncEnc.state().on && SyncEnc.state().unlocked && !PX.encBusy && document.getElementById("modalWrap").hidden, null, { timeout: 60000 });
    ok(await D.ev(() => Object.values(S.tasks).some(t => t.title === "Remote secret task")), "with the library's passphrase the second device opens the data");

    // E2S-07
    id = "E2S-07"; ok = ok0(id);
    const F = await device("remote"); // another device of library C turns encryption on
    await F.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); }, [F.remote, TOK.c]);
    await F.ev(async pass => { await SyncEnc.enable(pass, { derive: false }); await SyncEnc.withPassphrase(pass, () => syncNow("selfhosted-web")); }, PASS);
    ok(/trellis-sync-enc/.test(await server(TOK.c)) && !/Old plain task/.test(await server(TOK.c)), "device F turned encryption on: the server copy is sealed");
    const rc2 = await C.ev(() => pxRunSync(true).then(() => ({ kind: PX.syncKind, msg: PX.syncMsg })));
    ok(rc2.kind === "err" && /encrypted/.test(rc2.msg) && await C.ev(() => SyncEnc.state().remoteSealed), "device C's next sync stops and says the sync location is encrypted: " + rc2.msg);
    await C.ev(() => scheduleRender()); await C.p.waitForTimeout(200);
    ok(await C.p.locator('#sync .e2e-mark[data-e2e-mark="locked"]').count() === 1, "the marker asks for the passphrase");
    await C.p.click("#sync .e2e-mark"); await C.p.waitForSelector('#pxEnc form[data-form="px-enc-join"]', { timeout: 10000 });
    ok(true, "it opens Settings → Sync at the passphrase form");
    ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  } catch (e) { fails.push(id + ": " + (e && e.message)); console.log("  FAIL - " + id + ": " + (e && e.stack)); }
  finally { await browser.close(); if (h) h.close(); }
  console.log(`\ne2e-default smoke: ${n} checks passed, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})();
