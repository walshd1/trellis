"use strict";
/* Speech models for the app's offline transcription (src/models.js, GET /v1/models/…; README "Speech models").
   HSM-01 a generated manifest from the ggml files in DATA_DIR/models (ids, SHA-256, size, language), remembered per file
   HSM-02 the folder's own manifest.json wins; a broken one is a 500, not a crash
   HSM-03 a model file streams with its size; HEAD; unknown names, dot files, sub-folders, traversal and symbolic links are 404/400
   HSM-04 auth: no token 401; capture-only token 403; API token needs read; another full token reads the same shared folder
   HSM-05 TRELLIS_SYNC_MODELS_DIR moves the folder; "off" turns the routes off (404); a folder with no models answers 404
   HSM-06 a shared-space member is refused by the role gate (403) */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, startSpaces, TOKEN_B } = require("./helpers");

const sha = b => crypto.createHash("sha256").update(b).digest("hex");
const TINY = Buffer.alloc(3000, 7), BASE = Buffer.alloc(5000, 9);

describe("speech models (/v1/models)", () => {
  let h;
  before(async () => {
    h = await startApp();
    const dir = path.join(h.dataDir, "models"); fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "ggml-tiny.en.bin"), TINY);
    fs.writeFileSync(path.join(dir, "ggml-base.bin"), BASE);
    fs.writeFileSync(path.join(dir, ".hidden.bin"), "x");
    fs.writeFileSync(path.join(dir, "notes.txt"), "hello");
    fs.mkdirSync(path.join(dir, "sub")); fs.writeFileSync(path.join(dir, "sub", "x.bin"), "y");
    fs.writeFileSync(path.join(h.dataDir, "secret.txt"), "outside");
    try { fs.symlinkSync(path.join(h.dataDir, "secret.txt"), path.join(dir, "link.bin")); } catch (e) { /* no symlinks here */ }
  });
  after(() => h.close());

  test("HSM-01 a manifest made from the ggml files: ids, SHA-256, size and language", async () => {
    const r = await h.api("GET", "/v1/models/manifest.json");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { models: {
      tiny: { url: "ggml-tiny.en.bin", sha256: sha(TINY), bytes: TINY.length, language: "en" },
      base: { url: "ggml-base.bin", sha256: sha(BASE), bytes: BASE.length, language: "multi" },
    } });
    assert.equal(r.json.runtime, undefined, "no runtime: the app's built-in engine runs ggml models");
    assert.match(r.headers.get("cache-control"), /no-store/);
    // remembered per size + mtime, recomputed when the file changes
    const f = path.join(h.dataDir, "models", "ggml-base.bin"); const NEW = Buffer.alloc(5001, 1); fs.writeFileSync(f, NEW); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
    const r2 = await h.api("GET", "/v1/models/manifest.json");
    assert.equal(r2.json.models.base.sha256, sha(NEW)); assert.equal(r2.json.models.base.bytes, NEW.length);
    fs.writeFileSync(f, BASE);
  });

  test("HSM-03 files: streamed with their size; HEAD; refused names", async () => {
    const r = await fetch(h.base + "/v1/models/ggml-tiny.en.bin", { headers: { Authorization: "Bearer token-alpha-0123456789abcdef" } });
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-length"), String(TINY.length)); assert.equal(r.headers.get("content-type"), "application/octet-stream");
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(TINY));
    const hd = await h.api("HEAD", "/v1/models/ggml-base.bin"); assert.equal(hd.status, 200); assert.equal(hd.text, "");
    for (const p of ["/v1/models/missing.bin", "/v1/models/.hidden.bin", "/v1/models/sub", "/v1/models/sub/x.bin", "/v1/models/%2e%2e%2fsecret.txt", "/v1/models/..%2Fsecret.txt", "/v1/models/link.bin"]) {
      const x = await h.api("GET", p); assert.ok(x.status === 404 || x.status === 400, p + " → " + x.status); assert.ok(!/outside/.test(x.text), p + " leaked a file outside the folder");
    }
    assert.equal((await h.api("PUT", "/v1/models/ggml-new.bin", { raw: "x" })).status, 405, "read only");
    assert.equal((await h.api("GET", "/v1/models/notes.txt")).text, "hello", "any regular file of the folder (a manifest may name it)");
  });

  test("HSM-04 auth: none 401, capture-only 403, API token needs read, every full token reads the shared folder", async () => {
    assert.equal((await h.api("GET", "/v1/models/manifest.json", { token: null })).status, 401);
    const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "watch" } });
    assert.equal((await h.api("GET", "/v1/models/manifest.json", { token: cap.json.token })).status, 403);
    const w = await h.api("POST", "/v1/api-tokens", { body: { label: "w", scopes: ["write"] } });
    assert.equal((await h.api("GET", "/v1/models/manifest.json", { token: w.json.token })).status, 403, "write without read");
    const rd = await h.api("POST", "/v1/api-tokens", { body: { label: "r", scopes: ["read"] } });
    assert.equal((await h.api("GET", "/v1/models/ggml-tiny.en.bin", { token: rd.json.token })).status, 200);
    assert.equal((await h.api("GET", "/v1/models/manifest.json", { token: TOKEN_B })).status, 200, "another account of this server");
  });

  test("HSM-02 the folder's own manifest.json wins; a broken one answers 500", async () => {
    const f = path.join(h.dataDir, "models", "manifest.json");
    const own = { models: { tiny: { url: "https://cdn.example/ggml-tiny.bin", sha256: "a".repeat(64), language: "multi" } } };
    fs.writeFileSync(f, JSON.stringify(own));
    assert.deepEqual((await h.api("GET", "/v1/models/manifest.json")).json, own);
    fs.writeFileSync(f, "{not json");
    assert.equal((await h.api("GET", "/v1/models/manifest.json")).status, 500);
    fs.writeFileSync(f, JSON.stringify({ nothing: 1 }));
    assert.equal((await h.api("GET", "/v1/models/manifest.json")).status, 500);
    assert.equal((await h.api("GET", "/health", { token: null })).status, 200, "the server keeps running");
    fs.unlinkSync(f);
  });
});

describe("speech models: folder settings", () => {
  test("HSM-05 TRELLIS_SYNC_MODELS_DIR moves the folder, off turns the routes off, an empty folder is 404", async () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-models-"));
    fs.writeFileSync(path.join(elsewhere, "ggml-base-q5_1.bin"), BASE);
    let h = await startApp({ TRELLIS_SYNC_MODELS_DIR: elsewhere });
    try { const r = await h.api("GET", "/v1/models/manifest.json"); assert.equal(r.json.models.base.url, "ggml-base-q5_1.bin"); assert.equal(r.json.models.base.language, "multi"); }
    finally { await h.close(); fs.rmSync(elsewhere, { recursive: true, force: true }); }
    h = await startApp({ TRELLIS_SYNC_MODELS_DIR: "off" });
    try { assert.equal((await h.api("GET", "/v1/models/manifest.json")).status, 404); } finally { await h.close(); }
    h = await startApp();
    try { const r = await h.api("GET", "/v1/models/manifest.json"); assert.equal(r.status, 404); assert.match(r.json.error, /no speech models/); } finally { await h.close(); }
  });

  test("HSM-06 a shared-space member is refused by the role gate", async () => {
    const h = await startSpaces();
    try {
      const sp = await h.mkSpace("Team");
      const m = await h.member(sp.spaceId, "editor");
      assert.equal((await h.api("GET", "/v1/models/manifest.json", { token: m.token })).status, 403);
    } finally { await h.close(); }
  });
});
