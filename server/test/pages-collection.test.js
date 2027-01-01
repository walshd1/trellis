"use strict";
/* Wave 9 (builder B) server tests:
   W9P-S01 document pages are a record collection (snapshot.pages): block-level merge, tombstones, legacy settings.pages, GET /v1/pages
   W9P-S02 in-app API tokens: scopes read / write / capture, project limits, expiry, revoke; old capture-only tokens keep working
   W9P-S03 GET /v1/link-preview: title / description / image, SSRF-safe like fetch-ics
   W9P-S04 Unsplash proxy with the operator's key */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const { parsePreview } = require("../src/link-preview");
const AppSync = require("../vendor/sync-merge.js");

describe("W9P-S01 pages collection on the sync server", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(async () => { await h.close(); });
  const base = "# Plan\n\nIntro text\n\n- one\n- two\n\nOutro";
  const page = (extra = {}) => Object.assign({ id: "pg1", title: "Plan", body: base, parentId: null, createdAt: 1000, updatedAt: 1000, deletedAt: null }, extra);
  test("two devices editing different blocks of one page both keep their edits", async () => {
    const now = Date.now() - 120000; // older than the 30 s delete-vs-edit window used by the tombstone test below
    let r = await h.api("PUT", "/v1/data", { body: snap("A", {}, { pages: { pg1: page() } }) }); assert.equal(r.status, 200, r.text);
    const a = page({ body: base.replace("Intro text", "Intro edited on A"), updatedAt: now - 1000 }); a.blk = AppSync.stampPageBlocks(base, a.body, {}, now - 1000);
    const b = page({ body: base.replace("- two", "- two\n- three (B)").replace("Outro", "Outro by B"), updatedAt: now - 2000 }); b.blk = AppSync.stampPageBlocks(base, b.body, {}, now - 2000);
    r = await h.api("PUT", "/v1/data", { body: snap("A", {}, { pages: { pg1: a } }) }); assert.equal(r.status, 200);
    r = await h.api("PUT", "/v1/data", { body: snap("B", {}, { pages: { pg1: b } }) }); assert.equal(r.status, 200);
    r = await h.api("GET", "/v1/data");
    const body = r.json.pages.pg1.body;
    assert.match(body, /Intro edited on A/); assert.match(body, /three \(B\)/); assert.match(body, /Outro by B/); assert.doesNotMatch(body, /Intro text/);
  });
  test("GET /v1/pages lists pages (and legacy settings.pages copies); GET /v1/pages/<id> returns one", async () => {
    await h.api("PUT", "/v1/data", { body: snap("C", {}, { settings: { pages: { old1: { id: "old1", title: "From an older app", body: "hi", updatedAt: 500, createdAt: 500 } } } }) });
    let r = await h.api("GET", "/v1/pages");
    assert.equal(r.status, 200); const ids = r.json.pages.map(p => p.id).sort(); assert.deepEqual(ids, ["old1", "pg1"]); assert.equal(r.json.pages[0].body, undefined);
    r = await h.api("GET", "/v1/pages?body=1&query=three"); assert.deepEqual(r.json.pages.map(p => p.id), ["pg1"]); assert.match(r.json.pages[0].body, /three/);
    r = await h.api("GET", "/v1/pages/pg1"); assert.equal(r.status, 200); assert.equal(r.json.title, "Plan");
    assert.equal((await h.api("GET", "/v1/pages/nope")).status, 404);
    assert.equal((await h.api("POST", "/v1/pages", { body: {} })).status, 405);
  });
  test("a purged page travels as a tombstone and leaves the server copy", async () => {
    const r = await h.api("PUT", "/v1/data", { body: snap("A", {}, { tombstones: { pg1: Date.now() } }) }); assert.equal(r.status, 200);
    const d = await h.api("GET", "/v1/data"); assert.equal(d.json.pages.pg1, undefined);
    assert.equal((await h.api("GET", "/v1/pages/pg1")).status, 404);
  });
  test("snapshot validation checks page records", async () => {
    const r = await h.api("PUT", "/v1/data", { body: snap("A", {}, { pages: { x: { id: "y", title: "bad" } } }) }); assert.equal(r.status, 400);
    const r2 = await h.api("PUT", "/v1/data", { body: snap("A", {}, { pages: { x: { id: "x", body: 5 } } }) }); assert.equal(r2.status, 400);
  });
});

describe("W9P-S02 in-app API tokens", () => {
  let h; let now = Date.parse("2026-11-17T10:00:00Z");
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { clock: () => new Date(now) });
    await h.api("PUT", "/v1/data", { body: snap("A", { t1: task("t1", "Home task", { projectId: "pHome" }), t2: task("t2", "Work task", { projectId: "pWork" }), t3: task("t3", "Loose") }, { projects: { pHome: { id: "pHome", name: "Home", updatedAt: 1 }, pWork: { id: "pWork", name: "Work", updatedAt: 1 } } }) });
  });
  after(async () => { await h.close(); });
  const mk = async body => { const r = await h.api("POST", "/v1/api-tokens", { body }); assert.equal(r.status, 201, r.text); assert.match(r.json.token, /^tapi_/); return r.json; };
  test("create (validated), list and revoke; only the server's own token manages tokens", async () => {
    assert.equal((await h.api("POST", "/v1/api-tokens", { body: { label: "x", scopes: ["admin"] } })).status, 400);
    assert.equal((await h.api("POST", "/v1/api-tokens", { body: { scopes: ["read", "library"] } })).status, 400);
    assert.equal((await h.api("POST", "/v1/api-tokens", { body: { label: "x", scopes: ["read", "library"], expiresAt: "2020-01-01" } })).status, 400);
    const t = await mk({ label: "Dashboard", scopes: ["read", "library"], expiresInDays: 30 });
    assert.equal(t.expiresAt, new Date(now + 30 * 864e5).toISOString());
    const list = await h.api("GET", "/v1/api-tokens"); const e = list.json.tokens.find(x => x.id === t.id);
    assert.ok(e && e.label === "Dashboard" && e.scopes.join() === "read,library" && e.kind === "api" && !("token" in e));
    assert.equal((await h.api("GET", "/v1/api-tokens", { token: t.token })).status, 403, "an API token can't list tokens");
    assert.equal((await h.api("POST", "/v1/capture-tokens", { token: t.token, body: {} })).status, 403);
    assert.equal((await h.api("DELETE", "/v1/api-tokens/" + t.id)).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: t.token })).status, 401, "revoked token is refused");
  });
  test("read-only token reads but can't write; write token writes; capture token only captures", async () => {
    const ro = await mk({ label: "RO", scopes: ["read", "library"] });
    assert.equal((await h.api("GET", "/v1/tasks", { token: ro.token })).status, 200);
    assert.equal((await h.api("GET", "/v1/data", { token: ro.token })).status, 200);
    assert.equal((await h.api("POST", "/v1/tasks", { token: ro.token, body: { title: "nope" } })).status, 403);
    assert.equal((await h.api("POST", "/v1/capture", { token: ro.token, body: { text: "nope" } })).status, 403);
    assert.equal((await h.api("PUT", "/v1/data", { token: ro.token, body: snap("X") })).status, 403);
    const rw = await mk({ label: "RW", scopes: ["read", "write", "library"] });
    const c = await h.api("POST", "/v1/tasks", { token: rw.token, body: { title: "Made by a token" } }); assert.equal(c.status, 201);
    assert.equal((await h.api("POST", `/v1/tasks/${c.json.id}/complete`, { token: rw.token })).status, 200);
    const wo = await mk({ label: "WO", scopes: ["write"] });
    assert.equal((await h.api("GET", "/v1/tasks", { token: wo.token })).status, 403, "write without read can't list");
    const cap = await mk({ label: "Cap", scopes: ["capture"] });
    assert.equal((await h.api("POST", "/v1/capture", { token: cap.token, body: { text: "Captured with an API token" } })).status, 201);
    assert.equal((await h.api("GET", "/v1/tasks", { token: cap.token })).status, 403);
  });
  test("a token limited to projects sees and changes only those", async () => {
    const t = await mk({ label: "Home only", scopes: ["read", "write"], projects: ["pHome"] });
    let r = await h.api("GET", "/v1/tasks?all=1", { token: t.token }); assert.deepEqual(r.json.tasks.map(x => x.id), ["t1"]);
    assert.equal((await h.api("GET", "/v1/tasks/t2", { token: t.token })).status, 404);
    assert.equal((await h.api("PATCH", "/v1/tasks/t2", { token: t.token, body: { title: "x" } })).status, 404);
    assert.equal((await h.api("PATCH", "/v1/tasks/t1", { token: t.token, body: { projectId: "pWork" } })).status, 403);
    assert.equal((await h.api("PATCH", "/v1/tasks/t1", { token: t.token, body: { title: "Home task (edited)" } })).status, 200);
    r = await h.api("POST", "/v1/tasks", { token: t.token, body: { title: "New at home" } }); assert.equal(r.status, 201); assert.equal(r.json.projectId, "pHome", "defaults to the token's project");
    assert.equal((await h.api("POST", "/v1/tasks", { token: t.token, body: { title: "x", props: { projectId: "pWork" } } })).status, 403);
    r = await h.api("GET", "/v1/projects", { token: t.token }); assert.deepEqual(r.json.projects.map(p => p.id), ["pHome"]);
    assert.equal((await h.api("GET", "/v1/projects/pWork", { token: t.token })).status, 404);
    assert.equal((await h.api("POST", "/v1/projects", { token: t.token, body: { name: "x" } })).status, 403);
    r = await h.api("GET", "/v1/search?query=task", { token: t.token }); assert.deepEqual(r.json.tasks.map(x => x.id), ["t1"]);
    assert.equal((await h.api("GET", "/v1/data", { token: t.token })).status, 403, "can't read the whole library");
    assert.equal((await h.api("GET", "/v1/pages", { token: t.token })).status, 403);
  });
  test("an expired token stops working", async () => {
    const t = await mk({ label: "Short", scopes: ["read", "library"], expiresInDays: 1 });
    assert.equal((await h.api("GET", "/v1/tasks", { token: t.token })).status, 200);
    now += 2 * 864e5;
    assert.equal((await h.api("GET", "/v1/tasks", { token: t.token })).status, 401);
  });
  test("existing capture-only tokens keep working and show in the list", async () => {
    const c = await h.api("POST", "/v1/capture-tokens", { body: { label: "Old phone shortcut" } }); assert.equal(c.status, 201);
    assert.equal((await h.api("POST", "/v1/capture", { token: c.json.token, body: { text: "Still works" } })).status, 201);
    assert.equal((await h.api("GET", "/v1/tasks", { token: c.json.token })).status, 403);
    const list = await h.api("GET", "/v1/api-tokens"); const e = list.json.tokens.find(x => x.id === c.json.id);
    assert.ok(e && e.kind === "capture" && e.scopes.join() === "capture");
    assert.equal((await h.api("DELETE", "/v1/api-tokens/" + c.json.id)).status, 200);
    assert.equal((await h.api("POST", "/v1/capture", { token: c.json.token, body: { text: "x" } })).status, 401);
  });
});

describe("W9P-S03 link previews", () => {
  let h, site, siteBase;
  before(async () => {
    site = http.createServer((req, res) => {
      if (req.url === "/article") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(`<!doctype html><html><head><title>Fallback title</title><meta property="og:title" content="Gardening &amp; you"><meta name="description" content="How to grow tomatoes on a balcony."><meta property="og:image" content="/img/cover.jpg"><meta property="og:site_name" content="Green Blog"></head><body>${"x".repeat(10000)}</body></html>`); }
      if (req.url === "/plain") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end("<html><head><title>  Just a   title </title></head></html>"); }
      if (req.url === "/json") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end("{}"); }
      if (req.url === "/to-private") { res.writeHead(302, { Location: "http://169.254.169.254/" }); return res.end(); }
      res.writeHead(404); res.end();
    });
    await new Promise(r => site.listen(0, "127.0.0.1", r));
    siteBase = `http://127.0.0.1:${site.address().port}`;
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS: "127.0.0.1" });
  });
  after(async () => { await h.close(); site.close(); });
  const get = (u, o) => h.api("GET", "/v1/link-preview?url=" + encodeURIComponent(u), o);
  test("returns title, description, absolute image and site name", async () => {
    const r = await get(siteBase + "/article");
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.title, "Gardening & you"); assert.equal(r.json.description, "How to grow tomatoes on a balcony.");
    assert.equal(r.json.image, siteBase + "/img/cover.jpg"); assert.equal(r.json.siteName, "Green Blog");
    const p = await get(siteBase + "/plain"); assert.equal(p.json.title, "Just a title"); assert.equal(p.json.siteName, "127.0.0.1");
  });
  test("same SSRF rules as calendar fetches; non-HTML is refused; needs a token", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      for (const u of [siteBase + "/article", "http://localhost/x", "http://169.254.169.254/latest/meta-data", "http://10.0.0.1/", "http://[::1]/"]) assert.equal((await h2.api("GET", "/v1/link-preview?url=" + encodeURIComponent(u))).status, 403, u);
      for (const u of ["file:///etc/passwd", "ftp://example.com/", "http://u:p@example.com/"]) assert.equal((await h2.api("GET", "/v1/link-preview?url=" + encodeURIComponent(u))).status, 400, u);
    } finally { await h2.close(); }
    assert.equal((await get(siteBase + "/to-private")).status, 403);
    assert.equal((await get(siteBase + "/json")).status, 422);
    assert.equal((await get(siteBase + "/article", { token: null })).status, 401);
  });
  test("can be turned off; parser handles entity and attribute variants", async () => {
    const h3 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LINK_PREVIEW: "off" });
    try { assert.equal((await h3.api("GET", "/v1/link-preview?url=" + encodeURIComponent("https://example.com/"))).status, 404); } finally { await h3.close(); }
    const v = parsePreview(`<meta content='Caf&#233; t&#x00e9;' property='og:title'><meta name=twitter:image content=https://cdn.example.com/a.png><meta property="og:image" content="javascript:alert(1)">`, "https://example.com/x");
    assert.equal(v.title, "Café té"); assert.equal(v.image, "", "a javascript: image is dropped (og:image wins and is unsafe)");
  });
});

describe("W9P-S04 Unsplash proxy", () => {
  let h, calls = [];
  const fakeFetch = async (url, o = {}) => {
    calls.push({ url: String(url), auth: o.headers && o.headers.Authorization });
    if (/^https:\/\/api\.unsplash\.com\/search\/photos/.test(url)) return new Response(JSON.stringify({ total: 1, results: [{ id: "abc", urls: { regular: "https://images.unsplash.com/photo-1?w=1080", small: "https://images.unsplash.com/photo-1?w=400", thumb: "https://images.unsplash.com/photo-1?w=200" }, alt_description: "mountains", user: { name: "Ana", links: { html: "https://unsplash.com/@ana" } }, links: { download_location: "https://api.unsplash.com/photos/abc/download?ixid=1" }, exif: { secret: 1 } }, { id: "evil", urls: { regular: "https://evil.example.com/x.jpg" } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    if (/^https:\/\/api\.unsplash\.com\/photos\/abc\/download/.test(url)) return new Response("{}", { status: 200 });
    return new Response("nope", { status: 404 });
  };
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_UNSPLASH_KEY: "operator-key-123456" }, { fetch: fakeFetch }); });
  after(async () => { await h.close(); });
  test("search goes to Unsplash with the operator's key and returns trimmed results", async () => {
    assert.deepEqual((await h.api("GET", "/v1/unsplash")).json, { available: true });
    const r = await h.api("GET", "/v1/unsplash/search?query=mountains");
    assert.equal(r.status, 200, r.text); assert.equal(r.json.results.length, 1);
    const p = r.json.results[0]; assert.equal(p.id, "abc"); assert.equal(p.urls.regular, "https://images.unsplash.com/photo-1?w=1080"); assert.equal(p.user.name, "Ana"); assert.equal(p.exif, undefined);
    assert.equal(calls[0].auth, "Client-ID operator-key-123456");
    await h.api("GET", "/v1/unsplash/search?query=mountains"); assert.equal(calls.length, 1, "cached");
    assert.equal((await h.api("GET", "/v1/unsplash/search?query=")).status, 400);
  });
  test("download ping only for api.unsplash.com download links", async () => {
    assert.equal((await h.api("POST", "/v1/unsplash/download", { body: { url: "https://api.unsplash.com/photos/abc/download?ixid=1" } })).status, 200);
    assert.ok(calls.some(c => /photos\/abc\/download/.test(c.url)));
    assert.equal((await h.api("POST", "/v1/unsplash/download", { body: { url: "https://evil.example.com/photos/abc/download" } })).status, 400);
  });
  test("without an operator key it reports unavailable", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { fetch: fakeFetch });
    try { assert.deepEqual((await h2.api("GET", "/v1/unsplash")).json, { available: false }); assert.equal((await h2.api("GET", "/v1/unsplash/search?query=x")).status, 404); }
    finally { await h2.close(); }
  });
});
