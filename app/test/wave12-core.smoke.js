/* Wave 12 builder A smoke tests (js/sync/live-upload-switch.js, js/core/storage.js overflow, js/sync/server-api.js token banner, preloads,
   DOMPurify upgrade), ids W12C-xx cited in docs/benchmarks/FULL-*.md.
   Run: NODE_PATH=/opt/node22/lib/node_modules node app/test/wave12-core.smoke.js   (ONLY=W12C-01,W12C-03 for a subset) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const ROOT = path.resolve(__dirname, "..");
const APP = "file://" + path.join(ROOT, "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    if (o.route) await o.route(p); else await p.route(/^https?:\/\//, r => r.abort());
    if (o.init) await p.addInitScript(o.init);
    await p.goto((o.url || APP) + "#" + (o.hash || "inbox")); await ready(p);
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    const reload = async () => { await p.reload(); await ready(p); };
    await fn({ p, ctx, ev, wait, ok, go, reload });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/* Fill localStorage until it refuses more (the per-origin quota), leaving the app's own keys alone. */
const FILL = () => {
  const big = "x".repeat(256 * 1024); let i = 0;
  try { for (; i < 200; i++) localStorage.setItem("w12c-fill-" + i, big); } catch (e) { /* full */ }
  try { for (let j = 0; j < 400; j++) localStorage.setItem("w12c-fills-" + j, "y".repeat(8 * 1024)); } catch (e) { /* full */ }
  return i;
};
const UNFILL = () => { Object.keys(localStorage).filter(k => k.startsWith("w12c-fill")).forEach(k => localStorage.removeItem(k)); };
/** Watch the save-failure banner / toasts while fn runs. */
const SEEN = () => { window.__seen = []; const o = window.toast; window.toast = function (m) { window.__seen.push(String(m)); return o.apply(this, arguments); }; };

(async () => {
  browser = await chromium.launch();

  /* W12C-01 (Todoist / round-9 storage audit): the plain page's single localStorage blob outgrows the quota → the data moves
     to IndexedDB, nothing is lost, no "Storage is full", the Store still sees the writes, and later loads read IndexedDB. */
  await T("W12C-01", async ({ ev, ok, wait, reload }) => {
    ok(await ev(() => TrellisStorage.current.kind === "local" && TrellisStorage.current.where() === "localStorage" && W12C.storageWhere() === "localStorage"), "small data starts in localStorage");
    const a = await ev(() => createTask({ title: "Before the move", status: "next" }).id);
    await wait(500);
    ok(await ev(id => !!JSON.parse(localStorage.getItem("trellis-tasks-v1")).tasks[id], a), "and is saved in the localStorage blob");
    const filled = await ev(FILL); ok(filled > 0, "localStorage filled to its quota (" + filled + " × 256 KB)");
    await ev(SEEN);
    const r = await ev(async () => {
      TSTORE.clear();
      const t = createTask({ title: "Big " + "z".repeat(300000), status: "inbox" });
      await new Promise(res => setTimeout(res, 400)); await TrellisStorage.current.flush();
      await new Promise(res => setTimeout(res, 300));
      return { id: t.id, where: TrellisStorage.current.where(), marker: localStorage.getItem(TrellisStorage.BACKEND_KEY), blob: localStorage.getItem("trellis-tasks-v1"), store: TSTORE.log.some(cs => cs.ops.some(o => o.id === t.id)), seen: window.__seen, bar: !!document.getElementById("w10u-savebar") };
    });
    ok(r.where === "indexeddb" && r.marker === "idb", "the quota error moved the data to IndexedDB (marker set): " + r.where);
    ok(r.blob === null, "the localStorage blob was removed once IndexedDB had everything");
    ok(!r.seen.some(m => /Storage is full|could not be saved/i.test(m)) && !r.bar, "no storage-full message or save banner: " + JSON.stringify(r.seen));
    ok(r.store, "the Store saw the write (Store.on('change') listeners still run)");
    // an edit after the move goes to IndexedDB per record
    const c = await ev(async () => { const t = createTask({ title: "After the move", status: "next" }); await TrellisStorage.current.flush(); return t.id; });
    const d = await ev(async () => { const t = S.tasks[Object.keys(S.tasks).find(k => S.tasks[k].title === "Before the move")]; t.title = "Before the move (edited)"; saveTask(t); await TrellisStorage.current.flush(); return t.id; });
    await reload();
    const after = await ev(([a, id, c]) => ({ where: TrellisStorage.current.where(), a: S.tasks[a] && S.tasks[a].title, big: S.tasks[id] && S.tasks[id].title.length, c: !!S.tasks[c], n: Object.keys(S.tasks).length }), [d, r.id, c]);
    ok(after.where === "indexeddb", "the next load reads IndexedDB");
    ok(after.a === "Before the move (edited)" && after.big > 300000 && after.c, "nothing lost across the reload (old, big and new tasks, with the edit): " + JSON.stringify(after));
    // shrink back: free the quota, make the data small → the load moves it back to the localStorage blob
    await ev(UNFILL);
    await ev(async id => { const t = S.tasks[id]; t.title = "Big (now short)"; saveTask(t); await TrellisStorage.current.flush(); }, r.id);
    await reload();
    const back = await ev(() => ({ where: TrellisStorage.current.where(), marker: localStorage.getItem(TrellisStorage.BACKEND_KEY), blob: !!localStorage.getItem("trellis-tasks-v1") }));
    ok(back.where === "localStorage" && back.marker === null && back.blob, "small data moves back to localStorage at load: " + JSON.stringify(back));
    await wait(300);
    const idbLeft = await ev(() => new Promise(res => { const q = indexedDB.open(TrellisStorage.WEB_IDB); q.onsuccess = () => { const db = q.result; const g = db.transaction("tasks").objectStore("tasks").count(); g.onsuccess = () => { res(g.result); db.close(); }; }; q.onerror = () => res(-1); }));
    ok(idbLeft === 0, "IndexedDB copy cleared after the move back");
    await reload();
    ok(await ev(([a, id, c]) => !!(S.tasks[a] && S.tasks[id] && S.tasks[id].title === "Big (now short)" && S.tasks[c]) && TrellisStorage.current.where() === "localStorage", [d, r.id, c]), "and the data is intact in localStorage after another reload");
  });

  /* W12C-02: when IndexedDB fails too, the user gets the honest "Storage is full" banner (and the blob is left as it was). */
  await T("W12C-02", async ({ ev, ok, wait }) => {
    await ev(FILL); await ev(SEEN);
    const r = await ev(async () => {
      createTask({ title: "Big " + "q".repeat(300000), status: "inbox" });
      await new Promise(res => setTimeout(res, 400)); try { await TrellisStorage.current.flush(); } catch (e) { /* reported */ }
      await new Promise(res => setTimeout(res, 600));
      const bar = document.getElementById("w10u-savebar");
      return { where: TrellisStorage.current.where(), marker: localStorage.getItem(TrellisStorage.BACKEND_KEY), bar: bar ? bar.textContent : "", quota: !!(window.W10U && W10U.saveState ? W10U.saveState.quota : (window.saveState || {}).quota) };
    });
    await ev(UNFILL);
    ok(r.where === "localStorage" && r.marker === null, "stays on localStorage when IndexedDB can't open");
    ok(/Storage is full/.test(r.bar), "the banner says Storage is full: " + r.bar.slice(0, 120));
  }, { init: () => { const fake = { open() { const q = {}; setTimeout(() => { q.error = new DOMException("blocked for the test", "QuotaExceededError"); if (q.onerror) q.onerror({ target: q }); }, 0); return q; } }; Object.defineProperty(window, "indexedDB", { value: fake, configurable: true }); } });

  /* W12C-03 (Vikunja VK-S15): the one-time API token banner shows the real token (the redactor still scrubs toasts), and
     Copy works without the Clipboard API (plain-http server address). */
  const TOKEN = "tapi_Wave12CopyThisTokenNow0123456789";
  await T("W12C-03", async ({ ev, ok, wait, go }) => {
    await ev(tok => {
      window.W9P.test.server = { base: "https://sync.example.com", token: "full-token-0123456789" };
      const json = o => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { "Content-Type": "application/json" } }));
      const f = async (url, o = {}) => { const u = new URL(url); if (u.pathname === "/v1/api-tokens" && (o.method || "GET") === "GET") return json({ tokens: [] }); if (u.pathname === "/v1/api-tokens" && o.method === "POST") return json({ token: tok, id: "tk1", label: "Phone", scopes: ["read"], createdAt: Date.now() }); return json({}); };
      window.W9P.test.fetch = f; window.W7D.test.fetch = f; W11X.addSecret(tok); // as if the app had learned it from a request
      try { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); } catch (e) { /* */ }
      return window.W9P.probe();
    }, TOKEN);
    await ev(() => W9P.loadTokens(true)); await go("settings/sync"); await wait(300);
    await ev(tok => { W9P.TK.made = tok; if (window.refreshSettings) refreshSettings(); }, TOKEN); await wait(300);
    const shown = await ev(() => { const b = document.querySelector(".w9p-made"); const i = document.querySelector("#w9pSecret"); return { val: i && i.value, ro: i && i.readOnly, text: b && b.textContent, role: b && b.getAttribute("role") }; });
    ok(shown.val === TOKEN && shown.ro, "the banner shows the real token in a read-only field");
    ok(shown.role === "status" && !/\[redacted\]/.test(shown.text), "the status banner is not scrubbed to [redacted]");
    ok(await ev(tok => W11X.redact("token " + tok) === "token [redacted]", TOKEN), "redaction elsewhere is unchanged (W11X.redact)");
    const toastTxt = await ev(async tok => { toast("Error with " + tok); await new Promise(r => setTimeout(r, 50)); return [...document.querySelectorAll(".toast, #toasts *")].map(e => e.textContent).join(" "); }, TOKEN);
    ok(!toastTxt.includes(TOKEN) && /\[redacted\]/.test(toastTxt), "a toast carrying the token is still redacted");
    const copied = await ev(() => new Promise(res => {
      ok: { if (navigator.clipboard) { res("clipboard api present"); break ok; } }
      document.addEventListener("copy", () => { const a = document.activeElement; res(a && a.id === "w9pSecret" ? a.value.slice(a.selectionStart, a.selectionEnd) : String(getSelection())); }, { once: true });
      document.querySelector('[data-act="w9p-tok-copy"]').click(); setTimeout(() => res("no copy event"), 1000);
    }));
    ok(copied === TOKEN, "Copy without the Clipboard API copies the real token, not [redacted]: " + copied);
  });

  /* W12C-04 (TickTick audit, OmniFocus / Things G9-live-switch): Settings → Sync has a Live upload switch for W11P. */
  await T("W12C-04", async ({ p, ev, ok, wait, go }) => {
    await go("settings/sync"); await wait(300);
    const sw = await ev(() => { const el = document.querySelector('[data-act-change="w12c-live"]'); return el && { on: el.checked, text: el.closest("label").textContent, inSync: /sync/.test(location.hash) }; });
    ok(sw && sw.on && /Upload changes right away/.test(sw.text), "a Live upload switch (on by default) is listed under Sync");
    await p.click('[data-act-change="w12c-live"]'); await wait(150);
    ok(await ev(() => TrellisStorage.meta.get("w11pLiveUpload", null) === false && !W12C.liveUpload()), "turning it off stores the per-device choice W11P reads");
    const off = await ev(async () => {
      W11P.upload.delay = 1e9; TrellisStorage.meta.set("sync", Object.assign({}, TrellisStorage.meta.get("sync", {}), { provider: "selfhosted" }));
      window.W10D = window.W10D || {}; W10D.push = W10D.push || {}; const was = W10D.push.state; W10D.push.state = "live";
      const e0 = W11P.upload.edits; createTask({ title: "Live off", status: "next" }); const e1 = W11P.upload.edits;
      W12C.setLiveUpload(true); createTask({ title: "Live on", status: "next" }); const e2 = W11P.upload.edits;
      W10D.push.state = was; W11P.upload.pending = false;
      return { off: e1 - e0, on: e2 - e1 };
    });
    ok(off.off === 0 && off.on >= 1, "off: edits wait for the next sync; on: they are queued for upload at once " + JSON.stringify(off));
    await go("inbox"); await go("settings/sync"); await wait(200);
    ok(await ev(() => document.querySelector('[data-act-change="w12c-live"]').checked), "the switch shows the saved state");
  });

  /* W12C-05: cold start — the scripts are fetched through the preload links (in parallel), not one by one. */
  const TYPES = { ".js": "application/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  await T("W12C-05", async ({ ev, ok }) => {
    const r = await ev(() => { const es = performance.getEntriesByType("resource").filter(e => /\/js\/[\w/-]+\.js$/.test(e.name)); return { n: es.length, link: es.filter(e => e.initiatorType === "link").length, csp: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]') }; });
    ok(r.csp && r.n > 60 && r.link >= r.n - 2, "with the meta CSP in place, the app scripts load through <link rel=preload> (" + r.link + " of " + r.n + ")");
  }, { url: "http://w12c.test/index.html", route: p => p.route(/^https?:\/\//, r => { const u = new URL(r.request().url()); if (u.host !== "w12c.test") return r.abort(); const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" }); return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f) }); }) });

  /* W12C-06: the upgraded DOMPurify (genuine npm file, served for the CDN URL) passes its SRI and keeps notes safe. */
  const PUR = [path.join(ROOT, "vendor", "purify.min.js"), path.join(ROOT, "..", "node_modules", "dompurify", "dist", "purify.min.js")].find(f => fs.existsSync(f)) || ""; // the vendored copy (checked against the pin by the build) first
  if (fs.existsSync(PUR)) await T("W12C-06", async ({ ev, ok }) => {
    const r = await ev(() => { const h = notesMarkdownHTML('**b** <img src="x" onerror="window.__x=1"> <a href="javascript:alert(1)">j</a> <button data-act="open">s</button>'); const d = document.createElement("div"); d.innerHTML = h; return { v: window.DOMPurify && DOMPurify.version, bold: !!d.querySelector("strong"), on: !!d.querySelector("[onerror]"), js: !!d.querySelector('a[href^="javascript"]'), act: !!d.querySelector("button[data-act]") }; });
    ok(r.v === "3.5.1", "DOMPurify " + r.v + " matches its SRI and loads");
    ok(r.bold && !r.on && !r.js && !r.act, "notes keep formatting and drop handlers, script URLs and app data-act " + JSON.stringify(r));
  }, { route: async p => { await p.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/dompurify\//, r => r.fulfill({ status: 200, contentType: "application/javascript", headers: { "access-control-allow-origin": "*" }, body: fs.readFileSync(PUR) })); await p.route(/^https?:\/\/(?!cdnjs\.cloudflare\.com\/ajax\/libs\/dompurify\/)/, r => r.abort()); } });

  await browser.close();
  if (fails.length) { console.log(`${n} checks passed, ${fails.length} test(s) failed:\n  ` + fails.join("\n  ")); process.exit(1); }
  console.log(`wave12-core smoke: ${n} checks passed`);
})();
