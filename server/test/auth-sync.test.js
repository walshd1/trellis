"use strict";
/* Configuration and sign-in: the server refuses to start with no tokens (outside insecure dev mode), reads a tokens file,
 * keeps each token's namespace apart, throttles repeated failures with 429, and capture-only tokens. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig } = require("../src/config");
const { startApp, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");

describe("config", () => {
  test("refuses to start with no tokens unless insecure dev mode", () => {
    assert.throws(() => loadConfig({}), /No tokens configured/);
    const c = loadConfig({ TRELLIS_SYNC_ALLOW_INSECURE_DEV: "1" });
    assert.equal(c.tokens.length, 1);
    assert.throws(() => loadConfig({ TRELLIS_SYNC_TOKENS: "short" }), /invalid/);
  });
  test("tokens file is read (comments ignored) and combined with the env list", () => {
    const f = require("node:path").join(require("node:os").tmpdir(), `trellis-tokens-${process.pid}`);
    require("node:fs").writeFileSync(f, "# comment\nfile-token-0123456789abcdef\n");
    const c = loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_TOKENS_FILE: f });
    assert.deepEqual(c.tokens, [TOKEN_A, "file-token-0123456789abcdef"]);
    require("node:fs").unlinkSync(f);
  });
});

describe("auth", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "5" }); });
  after(() => h.close());

  test("health needs no auth", async () => {
    const r = await h.api("GET", "/health", { token: null });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
  });
  test("v1 needs a valid bearer token", async () => {
    assert.equal((await h.api("GET", "/v1/data", { token: null })).status, 401);
    assert.equal((await h.api("GET", "/v1/data", { token: "wrong-token-0123456789abcdef" })).status, 401);
    assert.equal((await h.api("GET", "/v1/data")).status, 200);
  });
  test("each token is its own namespace", async () => {
    await h.api("POST", "/v1/tasks", { body: { title: "only in A" } });
    const a = await h.api("GET", "/v1/tasks");
    const b = await h.api("GET", "/v1/tasks", { token: TOKEN_B });
    assert.equal(a.json.total, 1);
    assert.equal(b.json.total, 0);
  });
  test("repeated auth failures from one IP are throttled with 429", async () => {
    let last;
    for (let i = 0; i < 6; i++) last = await h.api("GET", "/v1/data", { token: "nope-nope-nope-nope-nope-nope" });
    assert.equal(last.status, 429);
    assert.ok(last.headers.get("retry-after"));
    // even a good token is throttled while the window lasts
    assert.equal((await h.api("GET", "/v1/data")).status, 429);
  });
});

describe("capture-only tokens", () => {
  let h;
  before(async () => { h = await startApp(); });
  after(() => h.close());

  test("create, use only on POST /v1/capture, list without secrets, revoke", async () => {
    const c = await h.api("POST", "/v1/capture-tokens", { body: { label: "Pebble ring" } });
    assert.equal(c.status, 201);
    assert.match(c.json.token, /^tcap_/);
    const cap = c.json.token;
    const ok = await h.api("POST", "/v1/capture", { token: cap, headers: { "Content-Type": "text/plain" }, raw: "Buy stamps" });
    assert.equal(ok.status, 201);
    assert.equal(ok.json.status, "inbox");
    assert.equal((await h.api("GET", "/v1/data", { token: cap })).status, 403);
    assert.equal((await h.api("GET", "/v1/capture-tokens", { token: cap })).status, 403);
    const list = await h.api("GET", "/v1/capture-tokens");
    assert.equal(list.json.tokens.length, 1);
    assert.equal(list.json.tokens[0].token, undefined);
    assert.equal(list.json.tokens[0].label, "Pebble ring");
    assert.equal((await h.api("DELETE", `/v1/capture-tokens/${c.json.id}`)).status, 200);
    assert.equal((await h.api("POST", "/v1/capture", { token: cap, body: { text: "x" } })).status, 401);
  });
});

describe("snapshot sync", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_MAX_BODY: "20000" }); });
  after(() => h.close());

  test("empty namespace returns an empty snapshot with an ETag", async () => {
    const r = await h.api("GET", "/v1/data", { token: TOKEN_B });
    assert.equal(r.status, 200);
    assert.equal(r.json.format, "trellis-sync");
    assert.deepEqual(r.json.tasks, {});
    assert.ok(r.headers.get("etag"));
    const again = await h.api("GET", "/v1/data", { token: TOKEN_B, headers: { "If-None-Match": r.headers.get("etag") } });
    assert.equal(again.status, 304);
  });

  test("two devices round-trip through merge, not overwrite", async () => {
    const now = Date.now();
    // Device 1 pushes two tasks.
    const d1 = snap("phone", { t1: task("t1", "Buy milk", { updatedAt: now - 5000 }), t2: task("t2", "Call Bob", { updatedAt: now - 5000 }) });
    let r = await h.api("PUT", "/v1/data", { body: d1 });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.stats.tasksAdded, 2);
    assert.equal(r.json.clockSkewWarning, null);
    // Device 2 has an older copy: it edits t1, deletes t2 and adds t3, without having seen nothing else.
    const d2 = snap("laptop", {
      t1: task("t1", "Buy oat milk", { updatedAt: now - 1000 }),
      t2: task("t2", "Call Bob", { updatedAt: now - 5000, deletedAt: now - 900 }),
      t3: task("t3", "Plan trip", { updatedAt: now - 800 }),
    });
    r = await h.api("PUT", "/v1/data", { body: d2 });
    assert.deepEqual([r.json.stats.tasksAdded, r.json.stats.tasksUpdated, r.json.stats.tasksDeleted], [1, 1, 1]);
    // Device 1 now pushes a stale copy again: the server keeps the newer edits.
    r = await h.api("PUT", "/v1/data", { body: d1 });
    assert.equal(r.json.stats.tasksUpdated, 0);
    const server = (await h.api("GET", "/v1/data")).json;
    assert.equal(server.tasks.t1.title, "Buy oat milk");
    assert.ok(server.tasks.t2.deletedAt);
    assert.equal(server.tasks.t3.title, "Plan trip");
    assert.equal(server.lastWriter.deviceId, "phone");
  });

  test("If-Match mismatch is 412 and nothing is written", async () => {
    const cur = await h.api("GET", "/v1/data");
    const etag = cur.headers.get("etag");
    const ok = await h.api("PUT", "/v1/data", { body: snap("x", { t9: task("t9", "with etag", { updatedAt: Date.now() }) }), headers: { "If-Match": etag } });
    assert.equal(ok.status, 200);
    const stale = await h.api("PUT", "/v1/data", { body: snap("x", { t10: task("t10", "stale", { updatedAt: Date.now() }) }), headers: { "If-Match": etag } });
    assert.equal(stale.status, 412);
    assert.equal((await h.api("GET", "/v1/data")).json.tasks.t10, undefined);
  });

  test("body over the limit is 413 with limitBytes", async () => {
    const big = snap("x", { t1: task("t1", "x".repeat(30000)) });
    const r = await h.api("PUT", "/v1/data", { body: big });
    assert.equal(r.status, 413);
    assert.equal(r.json.limitBytes, 20000);
    assert.ok(r.json.error);
  });

  test("invalid snapshot is 400; clock skew is reported", async () => {
    assert.equal((await h.api("PUT", "/v1/data", { body: { format: "nope" } })).status, 400);
    assert.equal((await h.api("PUT", "/v1/data", { body: "not json{" })).status, 400);
    const r = await h.api("PUT", "/v1/data", { body: snap("skewed", {}, { savedAt: Date.now() + 3600e3 }) });
    assert.equal(r.status, 200);
    assert.ok(r.json.clockSkewWarning && r.json.clockSkewWarning.skewMs > 3000e3);
  });

  test("concurrent PUTs are serialised by the namespace lock", async () => {
    const now = Date.now();
    const puts = Array.from({ length: 10 }, (_, i) => h.api("PUT", "/v1/data", { token: TOKEN_B, body: snap("d" + i, { ["c" + i]: task("c" + i, "concurrent " + i, { updatedAt: now }) }) }));
    const res = await Promise.all(puts);
    assert.ok(res.every(r => r.status === 200));
    const all = (await h.api("GET", "/v1/data", { token: TOKEN_B })).json;
    assert.equal(Object.keys(all.tasks).length, 10);
  });
});
