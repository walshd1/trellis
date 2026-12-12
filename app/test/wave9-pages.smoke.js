/* Wave 9 builder B (wave9-pages.js (now js/io/pdf-export.js, js/io/pdf-writer.js, js/notes/link-previews.js, js/notes/pages-store.js, js/sync/server-api.js)) smoke tests, ids W9P-xx cited in docs/benchmarks/FULL-APPFLOWY.md / FULL-VIKUNJA.md.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/wave9-pages.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = process.env.W9P_APP || "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    if (o.init) await p.addInitScript(o.init);
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/* A fake Trellis Sync server for the in-page fetches (W9P.test.fetch). */
const FAKE = () => {
  const st = { tokens: [], calls: [] };
  window.W9P.test.server = { base: "https://sync.example.com", token: "full-token-0123456789" };
  const json = (o, status = 200) => Promise.resolve(new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } }));
  const f = async (url, o = {}) => {
    const u = new URL(url); st.calls.push({ path: u.pathname + u.search, method: o.method || "GET", auth: o.headers && o.headers.Authorization, body: o.body ? JSON.parse(o.body) : null });
    if (u.pathname === "/v1/api-tokens" && (o.method || "GET") === "GET") return json({ tokens: st.tokens });
    if (u.pathname === "/v1/api-tokens" && o.method === "POST") { const b = JSON.parse(o.body); const t = { id: "tk" + st.tokens.length, kind: "api", label: b.label, scopes: b.scopes, projects: b.projects, expiresAt: b.expiresInDays ? new Date(Date.now() + b.expiresInDays * 864e5).toISOString() : null, createdAt: new Date().toISOString() }; st.tokens.push(t); return json(Object.assign({ token: "tapi_SECRET_" + t.id }, t), 201); }
    if (u.pathname.startsWith("/v1/api-tokens/") && o.method === "DELETE") { st.tokens = st.tokens.filter(t => t.id !== decodeURIComponent(u.pathname.split("/").pop())); return json({ ok: true }); }
    if (u.pathname === "/v1/link-preview") return json({ url: u.searchParams.get("url"), title: "Growing tomatoes", description: "A balcony guide with pictures.", image: "https://img.example.com/t.jpg", siteName: "Green Blog" });
    if (u.pathname === "/v1/unsplash") return json({ available: true });
    if (u.pathname === "/v1/unsplash/search") return json({ total: 1, results: [{ id: "ph1", urls: { regular: "https://images.unsplash.com/photo-1?w=1080", small: "https://images.unsplash.com/photo-1?w=400", thumb: "https://images.unsplash.com/photo-1?w=200" }, alt_description: "hills", user: { name: "Ana", links: { html: "https://unsplash.com/@ana" } }, links: { download_location: "https://api.unsplash.com/photos/ph1/download" } }] });
    if (u.pathname === "/v1/unsplash/download") return json({ ok: true });
    return json({ error: "not found" }, 404);
  };
  window.W9P.test.fetch = f; window.W7D.test.fetch = f; window.__fake = st;
  return window.W9P.probe();
};

(async () => {
  browser = await chromium.launch();

  /* W9P-01 (AppFlowy row 1): pages are a record collection with their own storage, not a settings key. */
  await T("W9P-01", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => AFP.create({ title: "Collection page", body: "Hello" }).id);
    await p.waitForFunction(id => { try { const b = JSON.parse(localStorage.getItem("trellis-tasks-v1")); return !!(b && b.pages && b.pages[id]); } catch (e) { return false; } }, id, { timeout: 10000 }).catch(() => {}); // the save is debounced
    const r = await ev(id => { const blob = JSON.parse(localStorage.getItem("trellis-tasks-v1")); return { inColl: !!S.pages[id], blob: !!(blob.pages && blob.pages[id]), legacy: Object.keys(S.settings.pages || {}).length, blobLegacy: Object.keys((blob.settings && blob.settings.pages) || {}).length }; }, id);
    ok(r.inColl && r.blob, "a new page lives in S.pages and the storage backend's pages collection");
    ok(r.legacy === 0 && r.blobLegacy === 0, "settings.pages stays empty");
    await p.reload(); await ready(p);
    ok(await ev(id => AFP.get(id) && AFP.get(id).title === "Collection page", id), "the page is still there after a reload");
    const snap = await ev(() => buildSnapshot());
    ok(snap.pages && Object.values(snap.pages).some(g => g.title === "Collection page") && !(snap.settings.pages && Object.keys(snap.settings.pages).length), "sync snapshots carry it in snapshot.pages");
    await ev(id => AFP.purge(id), id); await wait(400);
    ok(await ev(id => { const blob = JSON.parse(localStorage.getItem("trellis-tasks-v1")); return !blob.pages[id] && !!TrellisStorage.meta.get("tombstones", {})[id]; }, id), "purging deletes it from storage and leaves a record tombstone");
  });

  /* W9P-02: one-time migration from settings.pages, idempotent and safe when two devices migrate at once. */
  await T("W9P-02", async ({ ev, ok }) => {
    const r = await ev(() => ({ moved: W9P.migrated, a: AFP.get("lgA") && AFP.get("lgA").title, b: AFP.get("lgB") && AFP.get("lgB").body, purged: !!AFP.get("lgP"), legacy: Object.keys(S.settings.pages).length, upd: S.pages.lgA.updatedAt }));
    ok(r.a === "Legacy A" && r.b === "newer collection copy" && !r.purged, "settings.pages moved into S.pages (a newer collection copy and a purge tombstone win): " + JSON.stringify(r));
    ok(r.legacy === 0 && r.upd === 1700000000000, "the legacy map is emptied and page ids / updatedAt are kept");
    const again = await ev(() => { S.settings.pages = { lgA: { id: "lgA", title: "Legacy A", body: "a", updatedAt: 1700000000000, createdAt: 1 } }; const n1 = W9P.migrate(); return { n1, title: S.pages.lgA.title, legacy: Object.keys(S.settings.pages).length }; });
    ok(again.n1 === 0 && again.legacy === 0, "running it again changes nothing");
    const two = await ev(() => {
      const legacy = { lgC: { id: "lgC", title: "Shared", body: "x", updatedAt: 1700000005000, createdAt: 1 } };
      const devA = { tasks: {}, projects: {}, pages: Object.assign({}, legacy), settings: {} }, devB = { tasks: {}, projects: {}, pages: JSON.parse(JSON.stringify(legacy)), settings: {} };
      const sa = TrellisSync.buildSnapshotFrom(devA, { deviceId: "A" }, 1700000009000).snapshot, sb = TrellisSync.buildSnapshotFrom(devB, { deviceId: "B" }, 1700000009000).snapshot;
      const m = TrellisSync.mergeSnapshots(sa, sb, { now: 1700000009000, since: 1 });
      return { same: JSON.stringify(m.snapshot.pages.lgC) === JSON.stringify(legacy.lgC), conflicts: m.stats.conflicts };
    });
    ok(two.same && two.conflicts === 0, "two devices that migrated the same pages at once produce identical records (no conflict)");
    const viaSync = await ev(() => { applySnapshot(Object.assign({}, buildSnapshot(), { settings: Object.assign({}, buildSnapshot().settings, { pages: { lgD: { id: "lgD", title: "From an old device", body: "", updatedAt: 1700000001000, createdAt: 1 } } }) })); return { got: !!S.pages.lgD, legacy: Object.keys(S.settings.pages).length }; });
    ok(viaSync.got && viaSync.legacy === 0, "a legacy page that arrives by sync from an older app is migrated too");
  }, { init: () => { try { if (!localStorage.getItem("trellis-tasks-v1")) { localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: { lgB: { id: "lgB", title: "B", body: "newer collection copy", updatedAt: 1700000009000, createdAt: 1 } }, settings: { schema: 2, defaultsRev: 1, quickAddModeMigrated: true, pages: { lgA: { id: "lgA", title: "Legacy A", body: "a", parentId: null, updatedAt: 1700000000000, createdAt: 1 }, lgB: { id: "lgB", title: "B", body: "older legacy copy", updatedAt: 1600000000000, createdAt: 1 }, lgP: { id: "lgP", title: "Purged", body: "", updatedAt: 1600000000000, createdAt: 1 } } } })); localStorage.setItem("trellis-device-v1", JSON.stringify({ tombstones: { lgP: Date.now() - 1000 } })); } } catch (e) {} } });

  /* W9P-03: workspace rules: S.pages lists the open workspace (js/core/store.js view); storage and sync still see every page. */
  await T("W9P-03", async ({ ev, ok, wait }) => {
    const ids = await ev(async () => {
      const home = AFP.create({ title: "Home doc" }).id; const ws = OrgWs.add("Work").id; OrgWs.switchTo(ws); await new Promise(r => setTimeout(r, 200));
      const work = AFP.create({ title: "Work doc" }).id; OrgWs.switchTo("default"); await new Promise(r => setTimeout(r, 200)); return { home, work, ws };
    });
    const r = await ev(ids => ({ keys: Object.keys(S.pages), work: S.pages[ids.work] && S.pages[ids.work].workspaceId, json: Object.keys(JSON.parse(JSON.stringify(Store.state().pages))), full: Object.keys(wsFullState().pages), list: AFP.pages().map(p => p.title), backup: Object.keys((allWorkspacesData().settings.pages) || {}) }), ids);
    ok(r.keys.includes(ids.home) && !r.keys.includes(ids.work) && r.work === ids.ws, "Object.keys(S.pages) sees only the open workspace; lookups by id still work");
    ok(r.json.includes(ids.work) && r.full.includes(ids.work), "the storage state (Store.state()) and wsFullState (sync) keep every workspace's pages");
    ok(r.list.includes("Home doc") && !r.list.includes("Work doc") && r.backup.includes(ids.work), "the page list shows the open workspace; backups carry every page");
    await ev(ws => OrgWs.switchTo(ws), ids.ws); await wait(250);
    ok(await ev(ids => Object.keys(S.pages).includes(ids.work) && !Object.keys(S.pages).includes(ids.home), ids), "switching workspace swaps which pages S.pages lists");
  });

  /* W9P-04: a workspace with its own sync target (wave-5 isolation) syncs only its pages; the shared target leaves them out. */
  await T("W9P-04", async ({ ev, ok }) => {
    const r = await ev(async () => {
      W5BUI.test.noReload = true;
      const home = AFP.create({ title: "Shared doc" }).id; const ws = OrgWs.add("Secret").id;
      const conf = Object.assign({}, TrellisStorage.meta.get("wsConf", {})); conf[ws] = { sync: "own", settings: "shared" }; TrellisStorage.meta.set("wsConf", conf);
      OrgWs.switchTo(ws); await new Promise(r => setTimeout(r, 200)); const sec = AFP.create({ title: "Secret doc" }).id;
      const isoSnap = syncLiveState();
      const prefix = TrellisStorage.meta.wsPrefix();
      OrgWs.switchTo("default"); await new Promise(r => setTimeout(r, 200));
      const shared = syncLiveState();
      return { iso: Object.keys(isoSnap.pages), isoWs: isoSnap.pages[sec] && isoSnap.pages[sec].workspaceId, shared: Object.keys(shared.pages), home, sec, prefix };
    });
    ok(r.iso.length === 1 && r.iso[0] === r.sec && r.isoWs === undefined && r.prefix.startsWith("ws:"), "while the isolated workspace is open its snapshot holds only its own pages (without workspaceId), with its own sync keys (WS_KEYS)");
    ok(r.shared.includes(r.home) && !r.shared.includes(r.sec), "the shared target's snapshot leaves the isolated workspace's pages out");
  });

  /* W9P-05 (AppFlowy row 1 known limit): block-level merge in the app: a local edit and a remote edit of other blocks both stay. */
  await T("W9P-05", async ({ ev, ok, wait }) => {
    const r = await ev(async () => {
      const g = AFP.create({ title: "Shared plan", body: "# Plan\n\nIntro text\n\n- one\n- two\n\nOutro" }); W9P.flush();
      const base = JSON.parse(JSON.stringify(S.pages[g.id]));
      AFP.update(g.id, { body: base.body.replace("Intro text", "Intro edited here") }); W9P.flush();
      const local = S.pages[g.id];
      // another device edited the list and the last paragraph of the same page
      const remoteBody = base.body.replace("- two", "- two\n- three (phone)").replace("Outro", "Outro (phone)");
      const remotePage = Object.assign({}, base, { body: remoteBody, updatedAt: base.updatedAt + 5, blk: TrellisSync.stampPageBlocks(base.body, remoteBody, base.blk, base.updatedAt + 5) });
      const remote = { format: "trellis-sync", version: 1, deviceId: "phone", tasks: {}, projects: {}, pages: { [g.id]: remotePage }, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} };
      const m = TrellisSync.mergeSnapshots(buildSnapshot(), remote, { now: Date.now() });
      applySnapshot(m.snapshot); const flushedAfter = W9P.flush();
      return { blk: Object.keys(local.blk || {}).length, body: S.pages[g.id].body, flushedAfter };
    });
    ok(r.blk > 0, "saving a page records which blocks changed (page.blk)");
    ok(/Intro edited here/.test(r.body) && /three \(phone\)/.test(r.body) && /Outro \(phone\)/.test(r.body), "after the sync the page keeps this device's edit and the other device's edits: " + JSON.stringify(r.body));
    ok(r.flushedAfter === 0, "applying the merged page doesn't count as a new local edit");
  });

  /* W9P-06 (AppFlowy row 125): Export as PDF writes a .pdf file; pages the built-in fonts can't draw use the print dialog. */
  await T("W9P-06", async ({ p, ev, ok, wait, go }) => {
    const id = await ev(() => { W9P.test.noDownload = true; AFP.test.noPrint = true; return AFP.create({ title: "Trip notes", body: "# Day one\n\n- Pack **bags**\n- Book the *train*\n\nWe leave at 9." }).id; });
    await go("page-" + id); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150);
    ok(await ev(() => !!document.querySelector('#modalWrap [data-act="w9p-pdf"]') && !!document.querySelector('#modalWrap [data-act="afp-print"]')), "the page's More menu offers Export as PDF next to Print");
    await p.click('#modalWrap [data-act="w9p-pdf"]'); await wait(200);
    const f = await ev(() => W9P.lastFile && { name: W9P.lastFile.filename, type: W9P.lastFile.type, head: String.fromCharCode(...W9P.lastFile.bytes.slice(0, 8)), text: Array.from(W9P.lastFile.bytes).map(c => String.fromCharCode(c)).join("") });
    ok(f && f.name === "Trip notes.pdf" && f.type === "application/pdf" && f.head === "%PDF-1.4", "a PDF file is saved directly (no print dialog)");
    ok(/\(Day one\)/.test(f.text) && /\(bags\)/.test(f.text) && /Helvetica-Bold/.test(f.text), "with the page's headings and text");
    const id2 = await ev(() => AFP.create({ title: "Заметки", body: "Привет" }).id);
    await go("page-" + id2); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="w9p-pdf"]'); await wait(200);
    ok(await ev(() => W9P.pdfFallback === 1 && AFP.printed >= 1), "text outside the standard PDF fonts falls back to the print dialog");
  });

  /* W9P-07 (Vikunja VK-S15): Settings → Sync → API tokens: create with scopes / projects / expiry, list, revoke. */
  await T("W9P-07", async ({ p, ev, ok, wait, go }) => {
    await ev(FAKE); await ev(() => { const pr = typeof createProject === "function" ? createProject({ name: "Garden" }) : null; return pr && pr.id; });
    await ev(() => W9P.loadTokens(true)); await go("settings/sync"); await wait(300);
    await p.waitForSelector('form[data-form="w9p-tok-new"]', { timeout: 5000 });
    ok(await ev(() => /API tokens/.test(document.querySelector("#viewBody").innerText) && /No API tokens yet/.test(document.querySelector("#viewBody").innerText)), "the API tokens section is listed under Sync");
    await p.fill('form[data-form="w9p-tok-new"] input[name="label"]', "Home Assistant");
    await p.check('form[data-form="w9p-tok-new"] input[value="write"]');
    await p.selectOption('form[data-form="w9p-tok-new"] select[name="expiry"]', "90");
    await p.click('form[data-form="w9p-tok-new"] button.primary'); await wait(400);
    const made = await ev(() => ({ secret: (document.querySelector("#w9pSecret") || {}).value, call: window.__fake.calls.find(c => c.method === "POST"), row: document.querySelector("[data-w9p-tok]") && document.querySelector("[data-w9p-tok]").innerText }));
    ok(made.secret === "tapi_SECRET_tk0" && made.call.body.scopes.join() === "read,write" && made.call.body.expiresInDays === 90 && made.call.auth === "Bearer full-token-0123456789", "creating sends name, permissions and expiry with the server's token, and shows the new token once");
    ok(/Home Assistant/.test(made.row) && /Read/.test(made.row) && /Write/.test(made.row) && /Expires/.test(made.row), "the token is listed with its permissions and expiry");
    await p.click('[data-act="w9p-tok-done"]'); await wait(200);
    ok(await ev(() => !document.querySelector("#w9pSecret")), "Done hides the secret");
    await p.click('[data-act="w9p-tok-del"]'); await p.click('[data-act="w9p-tok-del"]'); await wait(400);
    ok(await ev(() => window.__fake.tokens.length === 0 && !document.querySelector("[data-w9p-tok]")), "Revoke (two clicks) deletes the token on the server");
  });

  /* W9P-08 (AppFlowy row 21): link preview cards show title, description and image through the sync server. */
  await T("W9P-08", async ({ ev, ok, wait, go }) => {
    await ev(FAKE); await ev(() => W9P.probe());
    const id = await ev(() => AFP.create({ title: "Links", body: "Read this:\n\n[example.com](https://example.com/tomatoes \"card\")" }).id);
    ok(await ev(() => W9P.previewOn()), "a configured sync server turns link previews on");
    await go("page-" + id); await wait(600);
    await ev(() => W9P.enhanceCards()); await wait(400);
    // the page-lookup consent gates zero-click cards too (asked once: js/tasks/link-titles.js whenLook)
    ok(await ev(() => !window.__fake.calls.some(c => c.path.startsWith("/v1/link-preview")) && !!document.getElementById("w13cAsk")), "no preview is fetched before the one-time question is answered");
    await ev(() => document.querySelector('#w13cAsk button[data-v="1"]').click()); await wait(500);
    const r = await ev(() => { const a = document.querySelector(".afe-e-card a.afe-card-a"); return a && { t: a.innerText, img: !!a.querySelector(".w9p-lp-img") || a.classList.contains("w9p-lp"), call: window.__fake.calls.find(c => c.path.startsWith("/v1/link-preview")) }; });
    ok(r && /Growing tomatoes/.test(r.t) && /balcony guide/.test(r.t) && /Green Blog/.test(r.t), "the card shows the page's title, description and site: " + (r && r.t));
    ok(r.call && /url=https%3A%2F%2Fexample.com%2Ftomatoes/.test(r.call.path), "fetched through GET /v1/link-preview on the sync server");
    ok(await ev(() => (JSON.parse(localStorage.getItem("w9p-lp-v1")) || {})["https://example.com/tomatoes"].v.title === "Growing tomatoes"), "previews are cached on the device");
    ok(await ev(id => AFP.get(id).body.includes('(https://example.com/tomatoes "card")') && !AFP.get(id).body.includes("Growing"), id), "the page's Markdown is unchanged");
  });

  /* W9P-09 (Vikunja VK-P06): without an own Unsplash key, search goes through the sync server's proxy. */
  await T("W9P-09", async ({ p, ev, ok, wait }) => {
    await ev(FAKE); await ev(() => W9P.unsplashServer());
    await ev(() => ACT["ux-theme"]({ dataset: { route: "inbox" } })); await wait(300);
    ok(await ev(() => !!document.querySelector('#modalWrap form[data-form="w7d-uns-q"]') && !document.querySelector('#modalWrap form[data-form="w7d-uns-key"]')), "the theme dialog offers Unsplash search without asking for a key");
    await p.fill('#modalWrap form[data-form="w7d-uns-q"] input', "hills"); await p.press('#modalWrap form[data-form="w7d-uns-q"] input', "Enter"); await wait(400);
    const r = await ev(() => ({ n: document.querySelectorAll("#modalWrap .w7d-uns-p").length, call: window.__fake.calls.find(c => c.path.startsWith("/v1/unsplash/search")) }));
    ok(r.n === 1 && r.call && r.call.auth === "Bearer full-token-0123456789", "results come from /v1/unsplash/search with the sync token (no Unsplash key on the device)");
    await p.click('#modalWrap [data-act="w7d-uns-use"]'); await wait(300);
    ok(await ev(() => window.__fake.calls.some(c => c.path === "/v1/unsplash/download" && c.body.url === "https://api.unsplash.com/photos/ph1/download")), "using a photo pings Unsplash's download endpoint through the server");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} test(s) failed:\n` + fails.join("\n") : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
