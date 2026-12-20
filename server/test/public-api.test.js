"use strict";
/* Wave Q (builder qd): the public API /api/v1 (src/int-api.js) — personal access tokens and scopes, cursor pagination,
   ETag / If-Match, idempotency keys, problem+json, rate limits, CORS, audit, cross-library isolation, token leakage,
   webhooks (signature, SSRF, auto-disable). No external calls: the webhook receiver is a local server. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");
const { createLogger } = require("../src/log");

const PROBLEM = "application/problem+json; charset=utf-8";
function isProblem(r, status, code) {
  assert.equal(r.status, status, r.text);
  assert.equal(r.headers.get("content-type"), PROBLEM);
  for (const k of ["type", "title", "status", "detail", "code"]) assert.ok(k in r.json, "problem has " + k);
  assert.equal(r.json.status, status);
  if (code) assert.equal(r.json.code, code);
}

describe("qd public API /api/v1", () => {
  let h, logs = [], receiver, got = [], recvStatus = 200, recvBase;
  before(async () => {
    receiver = http.createServer((req, res) => { let b = ""; req.on("data", c => { b += c; }); req.on("end", () => { got.push({ headers: req.headers, body: b }); res.writeHead(recvStatus); res.end(); }); });
    await new Promise(r => receiver.listen(0, "127.0.0.1", r));
    recvBase = `http://127.0.0.1:${receiver.address().port}`;
    h = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_API_CORS_ORIGINS: "https://tools.example.org", TRELLIS_SYNC_HOOK_DISABLE_AFTER: "2", TRELLIS_SYNC_LOG_REQUESTS: "1" },
      { logger: createLogger("debug", line => logs.push(line)) });
  });
  after(async () => { await h.close(); await new Promise(r => receiver.close(r)); });
  const pat = async (scopes, opts = {}) => { const r = await h.api("POST", "/api/v1/tokens", { token: opts.lib || TOKEN_A, body: Object.assign({ label: "test " + scopes.join(" "), scopes }, opts.body || {}) }); assert.equal(r.status, 201, r.text); return r.json; };

  test("off by default: 404 problem without TRELLIS_SYNC_PUBLIC_API", async () => {
    const off = await startApp({});
    try { isProblem(await off.api("GET", "/api/v1/tasks"), 404, "not_found"); } finally { await off.close(); }
  });

  test("index and OpenAPI document are public; everything else needs a token (401 problem, WWW-Authenticate)", async () => {
    const i = await h.api("GET", "/api/v1", { token: null });
    assert.equal(i.status, 200); assert.equal(i.json.version, "v1");
    const o = await h.api("GET", "/api/v1/openapi.json", { token: null });
    assert.equal(o.status, 200); assert.equal(o.json.openapi, "3.1.0");
    const r = await h.api("GET", "/api/v1/tasks", { token: null });
    isProblem(r, 401, "unauthorized");
    assert.match(r.headers.get("www-authenticate"), /^Bearer/);
    isProblem(await h.api("GET", "/api/v1/tasks", { token: "tpat_not-a-real-token-000000000000" }), 401);
    isProblem(await h.api("GET", "/api/v1/nope"), 404, "not_found");
    const m = await h.api("PUT", "/api/v1/tasks");
    isProblem(m, 405, "method_not_allowed"); assert.match(m.headers.get("allow"), /GET/);
  });

  test("PATs: created once with the secret, listed without it, hashed at rest, last use recorded, revocable", async () => {
    const t = await pat(["tasks:read"]);
    assert.match(t.token, /^tpat_[A-Za-z0-9_-]{40,}$/);
    assert.equal(t.expiresAt.slice(0, 4) >= "2026", true);
    const l = await h.api("GET", "/api/v1/tokens");
    const row = l.json.data.find(x => x.id === t.id);
    assert.ok(row); assert.equal(row.token, undefined); assert.ok(!l.text.includes(t.token), "the list never holds the secret");
    const secrets = fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8");
    assert.ok(!secrets.includes(t.token), "kept only as a hash");
    assert.ok(secrets.includes(crypto.createHash("sha256").update(t.token).digest("hex")));
    assert.equal((await h.api("GET", "/api/v1/tasks", { token: t.token })).status, 200);
    const me = await h.api("GET", "/api/v1/me", { token: t.token });
    assert.deepEqual(me.json.scopes, ["tasks:read"]); assert.equal(me.json.kind, "personal_access_token");
    await new Promise(r => setTimeout(r, 50));
    const after1 = (await h.api("GET", "/api/v1/tokens")).json.data.find(x => x.id === t.id);
    assert.ok(after1.lastUsedAt, "last use recorded");
    // Settings (/v1/api-tokens) sees the same token with its last use; the admin page lists it via the same store
    const v1 = (await h.api("GET", "/v1/api-tokens")).json.tokens.find(x => x.id === t.id);
    assert.ok(v1 && v1.lastUsedAt);
    // a PAT cannot manage tokens, but can revoke itself
    isProblem(await h.api("POST", "/api/v1/tokens", { token: t.token, body: { label: "x", scopes: ["tasks:read"] } }), 403, "library_token_required");
    assert.equal((await h.api("DELETE", `/api/v1/tokens/${t.id}`, { token: t.token })).status, 204);
    isProblem(await h.api("GET", "/api/v1/tasks", { token: t.token }), 401);
    // validation
    isProblem(await h.api("POST", "/api/v1/tokens", { body: { label: "x", scopes: ["admin"] } }), 422, "validation_failed");
    isProblem(await h.api("POST", "/api/v1/tokens", { body: { label: "x", scopes: ["tasks:read"], expires_in_days: 0 } }), 422);
  });

  test("an expired token is refused", async () => {
    const t = await pat(["tasks:read"], { body: { expires_in_days: 1 } });
    const all = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8"));
    const k = Object.keys(all).find(x => all[x].id === t.id);
    await h.app.store.updateSecret(all[k].ns, "api", t.id, { expiresAt: "2000-01-01T00:00:00.000Z" });
    isProblem(await h.api("GET", "/api/v1/tasks", { token: t.token }), 401);
  });

  test("scope enforcement on every resource", async () => {
    const r = await pat(["tasks:read"]);
    isProblem(await h.api("POST", "/api/v1/tasks", { token: r.token, body: { title: "x" } }), 403, "insufficient_scope");
    isProblem(await h.api("GET", "/api/v1/projects", { token: r.token }), 403, "insufficient_scope");
    isProblem(await h.api("GET", "/api/v1/tags", { token: r.token }), 403);
    isProblem(await h.api("GET", "/api/v1/webhooks", { token: r.token }), 403);
    isProblem(await h.api("GET", "/api/v1/tokens", { token: r.token }), 403);
    const w = await pat(["tasks:write"]);
    const c = await h.api("POST", "/api/v1/tasks", { token: w.token, body: { title: "Written" } });
    assert.equal(c.status, 201);
    isProblem(await h.api("GET", `/api/v1/tasks/${c.json.id}`, { token: w.token }), 403, "insufficient_scope");
    isProblem(await h.api("GET", `/api/v1/tasks/${c.json.id}/comments`, { token: r.token }), 403);
    isProblem(await h.api("POST", `/api/v1/tasks/${c.json.id}/comments`, { token: w.token, body: { text: "hi" } }), 403, "insufficient_scope");
    // search returns only what the scopes allow
    await h.api("POST", "/api/v1/projects", { body: { name: "Written project" } });
    const s = await h.api("GET", "/api/v1/search?q=written", { token: r.token });
    assert.equal(s.status, 200); assert.ok(s.json.tasks.length >= 1); assert.deepEqual(s.json.projects, []);
    // older /v1 tokens: read maps to the :read scopes, capture-only tokens are refused
    const old = await h.api("POST", "/v1/api-tokens", { body: { label: "legacy", scopes: ["read"] } });
    assert.equal((await h.api("GET", "/api/v1/projects", { token: old.json.token })).status, 200);
    isProblem(await h.api("POST", "/api/v1/projects", { token: old.json.token, body: { name: "n" } }), 403);
    const cap = await h.api("POST", "/v1/api-tokens", { body: { label: "cap", scopes: ["capture"] } });
    isProblem(await h.api("GET", "/api/v1/tasks", { token: cap.json.token }), 403);
    // fine-grained tokens made through /v1/api-tokens (Settings) work on /api/v1 but are refused on the older /v1 API
    const fine = await h.api("POST", "/v1/api-tokens", { body: { label: "fine", scopes: ["tasks:read"] } });
    assert.equal(fine.status, 201);
    assert.equal((await h.api("GET", "/api/v1/tasks", { token: fine.json.token })).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: fine.json.token })).status, 403);
  });

  test("project-limited tokens see only their projects", async () => {
    const p1 = (await h.api("POST", "/api/v1/projects", { body: { name: "Mine" } })).json, p2 = (await h.api("POST", "/api/v1/projects", { body: { name: "Other" } })).json;
    const t2 = (await h.api("POST", "/api/v1/tasks", { body: { title: "Hidden", projectId: p2.id } })).json;
    const lim = await h.api("POST", "/v1/api-tokens", { body: { label: "lim", scopes: ["read", "write"], projects: [p1.id] } });
    const tok = lim.json.token;
    const mine = await h.api("POST", "/api/v1/tasks", { token: tok, body: { title: "Visible" } });
    assert.equal(mine.json.projectId, p1.id);
    isProblem(await h.api("GET", `/api/v1/tasks/${t2.id}`, { token: tok }), 404);
    const l = await h.api("GET", "/api/v1/tasks?limit=200", { token: tok });
    assert.ok(l.json.data.every(t => t.projectId === p1.id));
    assert.deepEqual((await h.api("GET", "/api/v1/projects", { token: tok })).json.data.map(p => p.id), [p1.id]);
    isProblem(await h.api("POST", "/api/v1/tasks", { token: tok, body: { title: "x", projectId: p2.id } }), 403, "project_not_allowed");
  });

  test("cross-library isolation: another library's ids are 404, lists never mix", async () => {
    const a = (await h.api("POST", "/api/v1/tasks", { body: { title: "Alpha secret" } })).json;
    const bTok = await pat(["tasks:read", "tasks:write", "comments:write"], { lib: TOKEN_B });
    isProblem(await h.api("GET", `/api/v1/tasks/${a.id}`, { token: bTok.token }), 404, "not_found");
    isProblem(await h.api("PATCH", `/api/v1/tasks/${a.id}`, { token: bTok.token, body: { title: "pwned" } }), 404);
    isProblem(await h.api("DELETE", `/api/v1/tasks/${a.id}`, { token: bTok.token }), 404);
    isProblem(await h.api("POST", `/api/v1/tasks/${a.id}/comments`, { token: bTok.token, body: { text: "x" } }), 404);
    const lb = await h.api("GET", "/api/v1/tasks?limit=200", { token: bTok.token });
    assert.ok(!lb.text.includes("Alpha secret"));
    assert.ok(!(await h.api("GET", "/api/v1/search?q=alpha", { token: bTok.token })).text.includes("Alpha secret"));
    // B cannot revoke A's tokens
    const aTok = await pat(["tasks:read"]);
    isProblem(await h.api("DELETE", `/api/v1/tokens/${aTok.id}`, { token: TOKEN_B }), 404);
    assert.equal((await h.api("GET", "/api/v1/tasks", { token: aTok.token })).status, 200);
  });

  test("tasks CRUD, cursor pagination with Link, ETag / If-Match, If-None-Match, complete, comments, tags", async () => {
    const lib = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    try {
      const ids = [];
      for (let i = 0; i < 7; i++) ids.push((await lib.api("POST", "/api/v1/tasks", { body: { title: "Task " + i, tags: ["#Work"], status: "next" } })).json.id);
      let cursor = null, seen = [], pages = 0;
      do {
        const r = await lib.api("GET", "/api/v1/tasks?limit=3" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
        assert.equal(r.status, 200); pages++;
        seen = seen.concat(r.json.data.map(t => t.id));
        cursor = r.json.next_cursor;
        if (cursor) assert.match(r.headers.get("link"), /rel="next"/);
      } while (cursor);
      assert.equal(pages, 3); assert.deepEqual(seen, ids);
      isProblem(await lib.api("GET", "/api/v1/tasks?cursor=garbage"), 400, "invalid_cursor");
      isProblem(await lib.api("GET", "/api/v1/tasks?limit=1000"), 400, "invalid_limit");
      const g = await lib.api("GET", `/api/v1/tasks/${ids[0]}`);
      const tag = g.headers.get("etag"); assert.match(tag, /^"[a-f0-9]{32}"$/);
      assert.equal((await lib.api("GET", `/api/v1/tasks/${ids[0]}`, { headers: { "If-None-Match": tag } })).status, 304);
      const p = await lib.api("PATCH", `/api/v1/tasks/${ids[0]}`, { body: { title: "Renamed" }, headers: { "If-Match": tag } });
      assert.equal(p.status, 200); assert.equal(p.json.title, "Renamed"); assert.notEqual(p.headers.get("etag"), tag);
      const stale = await lib.api("PATCH", `/api/v1/tasks/${ids[0]}`, { body: { title: "Lost update" }, headers: { "If-Match": tag } });
      isProblem(stale, 412, "version_conflict"); assert.ok(stale.json.currentVersion);
      assert.equal((await lib.api("GET", `/api/v1/tasks/${ids[0]}`)).json.title, "Renamed");
      isProblem(await lib.api("PATCH", `/api/v1/tasks/${ids[0]}`, { body: { priority: 99 } }), 400);
      isProblem(await lib.api("PATCH", `/api/v1/tasks/${ids[0]}`, { body: {} }), 422, "validation_failed");
      isProblem(await lib.api("POST", "/api/v1/tasks", { body: "not json", headers: { "Content-Type": "application/json" } }), 400, "invalid_json");
      isProblem(await lib.api("POST", "/api/v1/tasks", { raw: "title=x", headers: { "Content-Type": "application/x-www-form-urlencoded" } }), 415);
      const c = await lib.api("POST", `/api/v1/tasks/${ids[1]}/comments`, { body: { text: "First" } });
      assert.equal(c.status, 201); assert.equal(c.json.text, "First");
      assert.equal((await lib.api("GET", `/api/v1/tasks/${ids[1]}/comments`)).json.data.length, 1);
      assert.equal((await lib.api("DELETE", `/api/v1/tasks/${ids[1]}/comments/${c.json.id}`)).status, 204);
      const done = await lib.api("POST", `/api/v1/tasks/${ids[2]}/complete`);
      assert.equal(done.status, 200); assert.equal(done.json.status, "done");
      assert.ok(!(await lib.api("GET", "/api/v1/tasks?limit=200")).json.data.some(t => t.id === ids[2]), "done tasks hidden by default");
      assert.ok((await lib.api("GET", "/api/v1/tasks?limit=200&include_done=1")).json.data.some(t => t.id === ids[2]));
      assert.equal((await lib.api("DELETE", `/api/v1/tasks/${ids[3]}`)).status, 204);
      isProblem(await lib.api("GET", `/api/v1/tasks/${ids[3]}`), 404);
      const tags = await lib.api("GET", "/api/v1/tags");
      assert.deepEqual(tags.json.data, [{ name: "work", taskCount: 6 }]);
      assert.equal((await lib.api("GET", "/api/v1/tasks?tag=work&limit=200")).json.data.length, 5);
      // projects
      const pr = await lib.api("POST", "/api/v1/projects", { body: { name: "Plan" } });
      assert.equal(pr.status, 201);
      const ptag = pr.headers.get("etag");
      isProblem(await lib.api("PATCH", `/api/v1/projects/${pr.json.id}`, { body: { name: "x" }, headers: { "If-Match": '"0000"' } }), 412);
      assert.equal((await lib.api("PATCH", `/api/v1/projects/${pr.json.id}`, { body: { name: "Plan B" }, headers: { "If-Match": ptag } })).json.name, "Plan B");
      assert.equal((await lib.api("DELETE", `/api/v1/projects/${pr.json.id}`)).status, 204);
    } finally { await lib.close(); }
  });

  test("Idempotency-Key replays the first answer; reuse with another body is 422", async () => {
    const H = { "Idempotency-Key": "abc-123" };
    const a = await h.api("POST", "/api/v1/tasks", { body: { title: "Once" }, headers: H });
    const b = await h.api("POST", "/api/v1/tasks", { body: { title: "Once" }, headers: H });
    assert.equal(a.status, 201); assert.equal(b.status, 201);
    assert.equal(b.json.id, a.json.id); assert.equal(b.headers.get("idempotent-replayed"), "true");
    const all = (await h.api("GET", "/api/v1/search?q=once")).json.tasks.filter(t => t.title === "Once");
    assert.equal(all.length, 1, "created once");
    isProblem(await h.api("POST", "/api/v1/tasks", { body: { title: "Twice" }, headers: H }), 422, "idempotency_key_reused");
    // per token: the same key from another library is a different request
    const other = await h.api("POST", "/api/v1/tasks", { token: TOKEN_B, body: { title: "Once" }, headers: H });
    assert.equal(other.status, 201); assert.notEqual(other.json.id, a.json.id);
    isProblem(await h.api("POST", "/api/v1/tasks", { body: { title: "x" }, headers: { "Idempotency-Key": "" } }), 400, "invalid_idempotency_key");
  });

  test("per-token rate limit: 429 problem with Retry-After and RateLimit headers", async () => {
    const lim = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1", TRELLIS_SYNC_API_RATE_MAX: "3", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    try {
      const statuses = [];
      for (let i = 0; i < 4; i++) statuses.push(await lim.api("GET", "/api/v1/tasks"));
      assert.deepEqual(statuses.map(r => r.status), [200, 200, 200, 429]);
      assert.equal(statuses[0].headers.get("ratelimit-limit"), "3");
      isProblem(statuses[3], 429, "rate_limited"); assert.ok(statuses[3].headers.get("retry-after"));
      assert.equal((await lim.api("GET", "/api/v1/tasks", { token: TOKEN_B })).status, 200, "another token has its own budget");
    } finally { await lim.close(); }
  });

  test("CORS is off except for allow-listed origins; no wildcard", async () => {
    const ok = await h.api("GET", "/api/v1/tasks", { headers: { Origin: "https://tools.example.org" } });
    assert.equal(ok.headers.get("access-control-allow-origin"), "https://tools.example.org");
    const no = await h.api("GET", "/api/v1/tasks", { headers: { Origin: "https://evil.example" } });
    assert.equal(no.headers.get("access-control-allow-origin"), null);
    const pre = await h.api("OPTIONS", "/api/v1/tasks", { token: null, headers: { Origin: "https://tools.example.org", "Access-Control-Request-Method": "POST" } });
    assert.equal(pre.status, 204); assert.match(pre.headers.get("access-control-allow-headers"), /Idempotency-Key/);
  });

  test("audit: writes leave api.write entries without bodies; token secrets never reach logs or the audit log", async () => {
    const t = await pat(["tasks:write"]);
    await h.api("POST", "/api/v1/tasks", { token: t.token, body: { title: "Audited secret title" } });
    await h.api("GET", "/api/v1/tasks?q=" + encodeURIComponent(t.token), { token: TOKEN_A });
    await new Promise(r => setTimeout(r, 30));
    const auditText = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    assert.match(auditText, /"api\.write"/);
    assert.match(auditText, new RegExp(`"actor":"api:${t.id}"`));
    assert.ok(!auditText.includes("Audited secret title"), "no bodies in the audit log");
    assert.ok(!auditText.includes(t.token), "no token in the audit log");
    const logText = logs.join("\n");
    assert.ok(logText.length > 0, "request logging is on");
    assert.ok(!logText.includes(t.token), "no token in the server log");
  });

  test("webhooks: subscribe, signed deliveries with timestamp, secret shown once, deliveries log", async () => {
    const lib = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_HOOK_DISABLE_AFTER: "2" });
    try {
      const w = await pat(["webhooks:manage"], { lib: TOKEN_A });
      const mk = await lib.api("POST", "/api/v1/tokens", { body: { label: "hooks", scopes: ["webhooks:manage", "tasks:write"] } });
      const tok = mk.json.token;
      isProblem(await lib.api("POST", "/api/v1/webhooks", { token: tok, body: { url: recvBase + "/hook", events: ["task.bogus"] } }), 422);
      const c = await lib.api("POST", "/api/v1/webhooks", { token: tok, body: { url: recvBase + "/hook", events: ["task.created", "task.completed"], label: "ci" } });
      assert.equal(c.status, 201, c.text); assert.match(c.json.secret, /^whsec_/);
      const secret = c.json.secret;
      const g = await lib.api("GET", `/api/v1/webhooks/${c.json.id}`, { token: tok });
      assert.equal(g.json.secret, undefined); assert.ok(!g.text.includes(secret));
      assert.ok(!(await lib.api("GET", "/api/v1/webhooks", { token: tok })).text.includes(secret));
      got = [];
      await lib.api("POST", "/api/v1/tasks", { token: tok, body: { title: "Hooked" } });
      await lib.app.pushHooks.idle();
      assert.equal(got.length, 1);
      const d = got[0];
      assert.equal(d.headers["x-trellis-event"], "task.created");
      const ts = d.headers["x-trellis-timestamp"];
      assert.ok(Math.abs(Date.now() / 1000 - Number(ts)) < 60, "a current timestamp");
      const want = "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${d.body}`).digest("hex");
      assert.ok(crypto.timingSafeEqual(Buffer.from(want), Buffer.from(d.headers["x-trellis-signature"])), "signature verifies");
      const wrong = "sha256=" + crypto.createHmac("sha256", "whsec_wrong").update(`${ts}.${d.body}`).digest("hex");
      assert.notEqual(wrong, d.headers["x-trellis-signature"]);
      assert.equal(JSON.parse(d.body).task.title, "Hooked");
      const log = await lib.api("GET", `/api/v1/webhooks/${c.json.id}/deliveries`, { token: tok });
      assert.equal(log.json.data[0].ok, true);
      const ping = await lib.api("POST", `/api/v1/webhooks/${c.json.id}/test`, { token: tok });
      assert.equal(ping.json.ok, true);
      // rotate the secret
      const rot = await lib.api("PATCH", `/api/v1/webhooks/${c.json.id}`, { token: tok, body: { rotate_secret: true } });
      assert.ok(rot.json.secret && rot.json.secret !== secret);
      assert.equal((await lib.api("DELETE", `/api/v1/webhooks/${c.json.id}`, { token: tok })).status, 204);
      isProblem(await lib.api("GET", `/api/v1/webhooks/${c.json.id}`, { token: tok }), 404);
      assert.ok(w.token);
    } finally { await lib.close(); }
  });

  test("webhooks: auto-disabled after repeated failures, turned on again by PATCH active", async () => {
    const lib = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_HOOK_DISABLE_AFTER: "2" });
    try {
      const c = await lib.api("POST", "/api/v1/webhooks", { body: { url: recvBase + "/down", events: ["task.created"] } });
      recvStatus = 500;
      await lib.api("POST", "/api/v1/tasks", { body: { title: "F1" } });
      await lib.api("POST", "/api/v1/tasks", { body: { title: "F2" } });
      await lib.app.pushHooks.idle();
      // run the retry schedule forward until every retry gave up
      let t = Date.now();
      for (let i = 0; i < 8; i++) { t += 13 * 3600 * 1000; await lib.app.pushHooks.flush(crypto.createHash("sha256").update(TOKEN_A).digest("hex"), new Date(t)); }
      const g = (await lib.api("GET", `/api/v1/webhooks/${c.json.id}`)).json;
      assert.equal(g.active, false); assert.equal(g.disabledReason, "repeated_failures"); assert.ok(g.disabledAt);
      // a disabled webhook gets nothing
      recvStatus = 200; got = [];
      await lib.api("POST", "/api/v1/tasks", { body: { title: "F3" } });
      await lib.app.pushHooks.idle();
      assert.equal(got.length, 0);
      // other edits keep it off; active: true turns it on and clears the streak
      await lib.api("POST", "/api/v1/webhooks", { body: { url: recvBase + "/other", events: ["task.completed"] } });
      assert.equal((await lib.api("GET", `/api/v1/webhooks/${c.json.id}`)).json.active, false);
      const on = await lib.api("PATCH", `/api/v1/webhooks/${c.json.id}`, { body: { active: true } });
      assert.equal(on.json.active, true); assert.equal(on.json.consecutiveFailures, 0); assert.equal(on.json.disabledAt, null);
    } finally { recvStatus = 200; await lib.close(); }
  });

  test("webhooks: SSRF-safe — private, link-local, loopback names and non-http targets are refused", async () => {
    const lib = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    try {
      for (const url of ["http://169.254.169.254/latest/meta-data", "http://10.0.0.5/hook", "http://127.0.0.1:9/x", "http://localhost/x", "http://[::1]/x", "file:///etc/passwd", "http://user:pw@example.com/"]) {
        const r = await lib.api("POST", "/api/v1/webhooks", { body: { url } });
        isProblem(r, 422);
        assert.ok(["unsafe_url", "validation_failed"].includes(r.json.code), url + " → " + r.json.code);
      }
      assert.equal((await lib.api("GET", "/api/v1/webhooks")).json.data.length, 0);
    } finally { await lib.close(); }
  });
});
