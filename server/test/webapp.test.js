"use strict";
/* The sync server serves the Trellis web app at / when a build is present (Mindwtr 315). Test ids WA-xx. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startApp } = require("./helpers");
const { findWebDir } = require("../src/webapp");

test("WA-01 / serves index.html, assets with ETags and 304s; API routes keep working; traversal refused; off switch", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-web-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Trellis</title>");
  fs.mkdirSync(path.join(dir, "js")); fs.writeFileSync(path.join(dir, "js", "app.js"), "console.log(1)");
  fs.writeFileSync(path.join(dir, "sw.js"), "self.x=1"); fs.writeFileSync(path.join(dir, ".env"), "SECRET=1");
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: dir });
  try {
    const r = await fetch(h.base + "/");
    assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /text\/html/); assert.match(await r.text(), /<title>Trellis/);
    assert.equal(r.headers.get("cache-control"), "no-cache");
    const js = await fetch(h.base + "/js/app.js");
    assert.equal(js.status, 200); assert.match(js.headers.get("content-type"), /javascript/);
    assert.equal((await fetch(h.base + "/js/app.js", { headers: { "If-None-Match": js.headers.get("etag") } })).status, 304);
    assert.equal((await fetch(h.base + "/sw.js")).headers.get("service-worker-allowed"), "/");
    assert.equal((await fetch(h.base + "/js", { redirect: "manual" })).status, 301);
    assert.equal((await fetch(h.base + "/.env")).status, 404);
    assert.equal((await fetch(h.base + "/%2e%2e/%2e%2e/etc/passwd")).status, 404);
    assert.equal((await fetch(h.base + "/health")).status, 200);
    assert.equal((await fetch(h.base + "/v1/data")).status, 401, "API still needs a token");
    assert.equal((await fetch(h.base + "/", { method: "POST" })).status, 404);
  } finally { await h.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  const off = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  try { assert.equal((await fetch(off.base + "/")).status, 404); } finally { await off.close(); }
  assert.equal(findWebDir({ TRELLIS_SYNC_WEB_DIR: "/nonexistent-dir" }), null);
});

test("WA-02 a web folder under a hidden directory (e.g. ~/.local/share/trellis) is served; dot-files inside it stay hidden", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-web-"));
  const dir = path.join(base, ".hidden", "web"); fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Trellis</title>");
  fs.writeFileSync(path.join(dir, ".git", "config"), "secret"); fs.writeFileSync(path.join(dir, ".env"), "SECRET=1");
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: dir });
  try {
    assert.equal((await fetch(h.base + "/")).status, 200, "the app is served although its folder path has a dot segment");
    assert.equal((await fetch(h.base + "/index.html")).status, 200);
    assert.equal((await fetch(h.base + "/.env")).status, 404);
    assert.equal((await fetch(h.base + "/.git/config")).status, 404);
  } finally { await h.close(); fs.rmSync(base, { recursive: true, force: true }); }
});
