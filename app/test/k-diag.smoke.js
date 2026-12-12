/* Opt-in diagnostic report (js/io/diagnostics.js, package k-a11y), ids KDG-xx.
 *   KDG-01 Settings → About → Copy diagnostic report shows the whole report for review in a dialog before anything is
 *          copied; it holds the version, platform, Lazy groups, features, settings, sync provider and status, devices,
 *          storage counts and the recent errors
 *   KDG-02 a seeded library's task titles, notes, checklist text, project / area / tag / context / people names, email
 *          addresses, tokens, API keys, the sync server's address and its token, and secrets in settings appear nowhere in
 *          the report, also when an error message carried them
 *   KDG-03 Copy puts exactly the reviewed text on the clipboard; Save as file downloads the same text; no request (fetch,
 *          XHR, beacon) carries the report
 *   KDG-04 the error ring keeps only the last 20 errors, redacted, in memory (nothing in localStorage)
 * Run: node app/test/k-diag.smoke.js (ONLY=KDG-02 runs one). Network is blocked. */
"use strict";
const { browserType, grantClipboard } = require("./browser-lib.js");
const path = require("path");
const fs = require("fs");
const { skipE2E } = require("./e2e-lib.js");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;

/* the personal and secret strings of the seeded library: none may reach the report */
const SECRETS = ["Renew Priya's passport", "Ask Dr Okafor about the scan results", "PIN 4417 for the garage", "Quarterly board pack for Lumen Ltd", "Wedding of Ingrid and Tomasz",
  "Hollowmere Lane", "priya.raman@example.org", "tomasz.k@mailbox.example", "sk-ant-api03-ZXCVBNMASDFGHJKLQWERTY123456", "tapi_SyncTokenAbcdefghijklmnop", "ghp_GithubTokenAbcdefghijkl0123",
  "sync.hollowmere-family.net", "https://sync.hollowmere-family.net:8443", "correct horse battery staple", "Okafor", "Ingrid", "Lumen", "Ravenscourt", "Zephyrine", "xylo-fam"];

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US", acceptDownloads: true }); await grantClipboard(ctx); // clipboard permissions in Chromium, a navigator.clipboard stand-in elsewhere (browser-lib.js)
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => { if (!/KDG boom/.test(e.message)) p.errs.push(e.message); });
    p.net = []; await p.route(/^https?:\/\//, r => { const q = r.request(); p.net.push({ url: q.url(), body: q.postData() || "" }); r.abort(); });
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const ev = (f, a) => p.evaluate(f, a);
    await ev(s => { // the seeded library
      const [title1, note1, pin, board, wedding, lane, mail1, mail2, ak, tok, gh, host, url, pass, okafor, ingrid, lumen, raven, zeph, ctx] = s;
      const area = { id: "kdg-area", name: raven }; S.settings.areas = (S.settings.areas || []).concat([area]);
      const pr = createProject({ name: board, areaId: area.id, notes: "Lives at 4 " + lane });
      createTask({ title: title1, notes: note1 + "\n" + pin + "\nmail " + mail1, status: "next", projectId: pr.id, tags: [zeph.toLowerCase()], contexts: [ctx], steps: [{ id: "s1", text: wedding, done: false }] });
      createTask({ title: "Call " + okafor + " and " + ingrid, status: "waiting", notes: "Lumen contract with " + mail2 });
      ensureTag(zeph.toLowerCase()); ensureContext(ctx);
      S.settings.people = (S.settings.people || []).concat([{ id: "kdg-p", name: ingrid + " Larsen", email: mail2 }]);
      S.settings.aiApiKey = ak; S.settings.webhookSecret = gh; S.settings.customCss = "/* " + lumen + " */"; S.settings.signature = "Sent by " + ingrid;
      saveSettings();
      pxMeta().set("sync", { provider: "selfhosted-web", auto: true, url: url + "/?token=" + tok, lastSyncAt: Date.now() - 60000, lastError: { code: "auth", status: 401, message: "401 from " + url + " with " + tok } });
      pxMeta().set("w5dServer", { url, token: tok });
      // no automatic "sync when the page opens" (js/sync/auto-sync.js, 1.2 s after boot): that sync fails against the blocked
      // network and replaces the seeded lastError with its own, at a moment that depends on how busy the machine is
      pxMeta().set("gxAutoSync", { onOpen: false });
      pxMeta().set("syncHistory", [{ at: Date.now() - 120000, ok: true, added: 2, updated: 1, removed: 0 }, { at: Date.now() - 60000, ok: false, code: "auth" }]);
      if (window.W11X && W11X.addSecret) { W11X.addSecret(tok); W11X.addSecret(pass); }
      // errors that carry a task title, an address and a token
      setTimeout(() => { throw new Error("KDG boom while saving " + title1 + " to " + url + "?token=" + tok); }, 0);
      Promise.reject(new Error("KDG boom rejected for " + mail1 + " " + pass));
    }, SECRETS);
    await p.waitForTimeout(300);
    await fn({ p, ev, ok, ctx });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/** Open Settings → About and press the given diagnostic button; returns the reviewed report text. */
async function openReport(p, ev, v) {
  await ev(() => go("settings/about")); await p.waitForTimeout(300);
  await p.click(`#viewBody [data-act="${v ? "px-diag-" + v : "px-diag"}"]`);
  await p.waitForSelector("#modalWrap .dgr-text", { timeout: 8000 });
  return p.inputValue("#modalWrap .dgr-text");
}

(async () => {
  browser = await browserType.launch();

  await T("KDG-01", async ({ p, ev, ok }) => {
    ok(await p.evaluate(() => typeof Diagnostics === "undefined"), "the report code is not loaded at start-up");
    const txt = await openReport(p, ev);
    if (process.env.KDG_PRINT) console.log(txt);
    ok(await ev(() => !document.getElementById("modalWrap").hidden && /Diagnostic report/.test(document.querySelector("#modalWrap h2").textContent)), "the button opens a review dialog first");
    ok(await ev(() => document.activeElement && document.activeElement.dataset.act === "dgr-copy"), "focus is on the dialog's Copy button");
    for (const s of ["## App", "Version:", "Platform:", "Browser:", "## Lazy groups", "calendar: on", "## Features", "## Sync", "Provider: selfhosted-web", "Last error: code auth, HTTP 401", "failed, code auth", "## Devices", "## Storage", "Tasks: ", "Local storage:", "## Recent errors", "KDG boom", "## Settings", "keyPreset", "Recovery snapshots:"])
      ok(txt.includes(s), "the report has " + JSON.stringify(s));
  });

  await T("KDG-02", async ({ p, ev, ok }) => {
    const txt = await openReport(p, ev);
    const leaked = SECRETS.filter(s => txt.toLowerCase().includes(s.toLowerCase()));
    ok(leaked.length === 0, "no seeded title, note, name, email, token, key or server address in the report" + (leaked.length ? ": " + leaked.join(" | ") : ""));
    ok(!/https?:\/\//.test(txt) && !/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(txt), "no URL and no email address at all");
    ok(/aiApiKey: \[removed\]/.test(txt) && /webhookSecret: \[removed\]/.test(txt) && /customCss: \[removed\]|customCss: \[text\]/.test(txt), "secret and free-text settings are listed by name only");
    ok(/KDG boom while saving \[removed\]/.test(txt), "an error that named a task keeps its message with the title removed");
    // the API reports the same
    const api = await ev(() => Diagnostics.report());
    ok(SECRETS.every(s => !api.toLowerCase().includes(s.toLowerCase())), "Diagnostics.report() is just as clean");
  });

  await T("KDG-03", async ({ p, ev, ok }) => {
    // (the app talks to its sync server; what matters is that the report never goes out)
    await ev(() => { window.__beacons = 0; const b = navigator.sendBeacon; navigator.sendBeacon = function () { window.__beacons++; return b ? b.apply(this, arguments) : false; }; });
    // the remote server's first sync asks about end-to-end encryption (js/sync/e2e-setup.js): answer it "without" first, or
    // that dialog opens at a moment that depends on the machine's load, over the About page this test clicks next
    await skipE2E(p, "selfhosted-web");
    await ev(() => GXUI.autoRun("open")); // one automatic sync to the (blocked) sync server, as when the page opens
    const txt = await openReport(p, ev);
    await p.click('#modalWrap [data-act="dgr-copy"]'); await p.waitForTimeout(300);
    const clip = await ev(() => navigator.clipboard.readText());
    ok(clip === txt, "Copy puts exactly the reviewed text on the clipboard");
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }), p.click('#modalWrap [data-act="dgr-save"]')]);
    const file = fs.readFileSync(await dl.path(), "utf8");
    ok(/^trellis-diagnostics-\d{4}-\d\d-\d\d\.txt$/.test(dl.suggestedFilename()) && file === txt, "Save as file downloads the same text (" + dl.suggestedFilename() + ")");
    await ev(() => closeModal());
    const txt2 = await openReport(p, ev, "save");
    ok(txt2.length > 200 && (await ev(() => document.activeElement.dataset.act)) === "dgr-save", "About → Save as file also shows the report first, with focus on Save");
    const out = p.net.filter(x => /diagnostic/i.test(x.url + x.body) || (txt.length && x.body.includes(txt.slice(0, 60))));
    ok(out.length === 0 && (await ev(() => window.__beacons)) === 0, "no request carries the report (nothing is sent)" + (out.length ? ": " + out.map(x => x.url).join(" ") : ""));
  });

  await T("KDG-04", async ({ p, ev, ok }) => {
    await ev(() => { for (let i = 0; i < 30; i++) setTimeout(() => { throw new Error("KDG boom number " + i + " ghp_GithubTokenAbcdefghijkl0123"); }, 0); });
    await p.waitForTimeout(300);
    const errs = await ev(() => window.recoverySnapshots.errors());
    ok(errs.length === 20 && /number 29/.test(errs[19].msg), "the ring keeps the last 20 errors (" + errs.length + ")");
    ok(errs.every(e => !e.msg.includes("ghp_GithubTokenAbcdefghijkl0123")), "each kept error is redacted");
    ok(await ev(() => { for (let i = 0; i < localStorage.length; i++) { const v = localStorage.getItem(localStorage.key(i)) || ""; if (v.includes("KDG boom number")) return false; } return true; }), "the ring is not written to localStorage");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("FAIL " + f)); process.exit(1); }
})();
