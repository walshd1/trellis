"use strict";
/* The generic connect endpoint (src/connect.js, src/connect-providers.js; server/README.md "Connecting a new provider").
   CN-01  off by default: a library must turn it on; a call while off is refused and changes nothing
   CN-02  connections: token shown once and stored hashed, scope connect:<provider>, expiry required, list, last use,
          rotate (old token dead) and revoke; management takes the library token only
   CN-03  expiry: a past or missing expiry is refused; an expired token is 401
   CN-04  HMAC: a valid signature passes; a wrong, stale, unsigned or replayed call is refused before anything runs
   CN-05  unknown provider or operation (404), an operation the provider does not allow (400), another provider's token (403)
   CN-06  the operation's schema refuses bad input before the library is touched
   CN-07  Idempotency-Key: a retry replays the first answer; the same key with another call is 422
   CN-08  the connection's rate limit
   CN-09  records: updates and comments reach only what this connection created, or its projects when the manifest says so;
          a project-limited connection creates in its project
   CN-10  the custom provider: a data-only definition works; templates, expressions, paths and unknown targets are refused
   CN-11  provenance (activity by "connector", ext.system "connector") and the audit log
   CN-12  the OpenAPI document lists the endpoint with each provider's inputs */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, TOKEN_A } = require("./helpers");
const CP = require("../src/connect-providers");

/** The test-only provider: a ticket desk that opens tasks, updates its own and comments on them. */
const FAKE = {
  id: "fake-desk", name: "Fake Desk", auth: { hmac: "optional" }, rate: { max: 60, windowSec: 60 },
  operations: {
    "task.create": { input: { fields: { summary: { type: "string", max: 200, required: true }, body: { type: "string", max: 2000 }, labels: { type: "string-array", max: 40, maxItems: 5 }, urgency: { type: "integer", min: 0, max: 5 } } },
      map: { title: { from: "summary" }, notes: { from: "body" }, tags: { from: "labels" }, priority: { from: "urgency" } } },
    "task.update-own": { input: { fields: { ticket: { type: "string", max: 80, required: true }, summary: { type: "string", max: 200 } } }, target: "ticket", map: { title: { from: "summary" } } },
    "comment.create": { input: { fields: { ticket: { type: "string", max: 80, required: true }, text: { type: "string", max: 1000, required: true } } }, target: "ticket", map: { text: { from: "text" } }, records: "project" },
    ping: {},
  },
};
const SLOW = { id: "slow-desk", name: "Slow Desk", rate: { max: 5, windowSec: 60 }, operations: { ping: {} } };
const SIGNED = { id: "signed-desk", name: "Signed Desk", auth: { hmac: "required" }, operations: { ping: {}, "task.create": { input: { fields: { summary: { type: "string", required: true } } }, map: { title: { from: "summary" } } } } };

let now = Date.parse("2026-12-01T10:00:00Z");
const clock = () => new Date(now);

async function call(h, provider, op, body, { token, headers = {}, raw } = {}) {
  const text = raw !== undefined ? raw : JSON.stringify(body || {});
  const res = await fetch(`${h.base}/v1/connect/${provider}/${op}`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}, headers), body: text });
  const t = await res.text(); let json = null; try { json = JSON.parse(t); } catch { json = null; }
  return { status: res.status, json, text: t, headers: res.headers };
}
function sign(secret, p, body, { ts = Math.floor(now / 1000), nonce = crypto.randomBytes(12).toString("base64url") } = {}) {
  const mac = crypto.createHmac("sha256", secret).update(`${ts}.${nonce}.POST.${p}.${body}`).digest("hex");
  return { "X-Trellis-Timestamp": String(ts), "X-Trellis-Nonce": nonce, "X-Trellis-Signature": "sha256=" + mac };
}

describe("connect endpoint", () => {
  let h, writes;
  const mk = async (body) => h.api("POST", "/v1/connectors/connections", { body: Object.assign({ provider: "fake-desk", label: "desk", expiresInDays: 30 }, body) });
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, { clock, connectProviders: [FAKE, SIGNED, SLOW] });
    const orig = h.app.service.mutate; writes = { n: 0 }; h.app.service.mutate = function (...a) { writes.n++; return orig.apply(this, a); };
  });
  after(() => h.close());

  test("CN-01 off by default: a call while off is refused and changes nothing", async () => {
    const st = await h.api("GET", "/v1/connectors");
    assert.equal(st.status, 200); assert.equal(st.json.enabled, false); assert.deepEqual(st.json.connections, []);
    assert.ok(st.json.providers.some(p => p.id === "custom" && p.custom) && st.json.providers.some(p => p.id === "fake-desk"));
    const c = await mk({});
    assert.equal(c.status, 201, c.text);
    const n0 = writes.n;
    const r = await call(h, "fake-desk", "task.create", { summary: "x" }, { token: c.json.token });
    assert.equal(r.status, 403); assert.equal(r.json.code, "connect_disabled");
    assert.equal(writes.n, n0, "nothing ran");
    const on = await h.api("PUT", "/v1/connectors", { body: { enabled: true } });
    assert.equal(on.status, 200); assert.equal(on.json.enabled, true);
    assert.equal((await call(h, "fake-desk", "ping", {}, { token: c.json.token })).status, 200);
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id);
  });

  test("CN-02 connections: shown once, stored hashed, scoped, listed, rotated and revoked; the library token only", async () => {
    const c = await mk({ label: "Help desk" });
    assert.equal(c.status, 201); assert.match(c.json.token, /^tcon_[A-Za-z0-9_-]{40,}$/); assert.equal(c.json.scope, "connect:fake-desk"); assert.ok(c.json.expiresAt);
    const disk = fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8");
    assert.ok(!disk.includes(c.json.token), "the token is not on disk"); assert.ok(disk.includes(crypto.createHash("sha256").update(c.json.token).digest("hex")), "its hash is");
    let list = (await h.api("GET", "/v1/connectors/connections")).json.connections;
    const mine = list.find(x => x.id === c.json.id);
    assert.ok(mine && mine.token === undefined && mine.signing === false && mine.lastUsedAt === null);
    assert.ok(!JSON.stringify(list).includes(c.json.token));
    assert.equal((await call(h, "fake-desk", "ping", {}, { token: c.json.token })).status, 200);
    await new Promise(r => setTimeout(r, 30));
    list = (await h.api("GET", "/v1/connectors/connections")).json.connections;
    assert.ok(list.find(x => x.id === c.json.id).lastUsedAt, "last use is tracked");
    // the connection token is not a library token: /v1 and /api/v1 refuse it
    assert.equal((await h.api("GET", "/v1/tasks", { token: c.json.token })).status, 401);
    // rotate: a new token, the old one is dead; the id (and the records it owns) stay
    const rot = await h.api("POST", `/v1/connectors/connections/${c.json.id}/rotate`, { body: {} });
    assert.equal(rot.status, 200); assert.notEqual(rot.json.token, c.json.token); assert.equal(rot.json.id, c.json.id);
    assert.equal((await call(h, "fake-desk", "ping", {}, { token: c.json.token })).status, 401);
    assert.equal((await call(h, "fake-desk", "ping", {}, { token: rot.json.token })).status, 200);
    // management: an API token (even with write) is refused
    const api = (await h.api("POST", "/v1/api-tokens", { body: { label: "w", scopes: ["read", "write"] } })).json;
    assert.equal((await h.api("GET", "/v1/connectors", { token: api.token })).status, 403);
    assert.equal((await h.api("POST", "/v1/connectors/connections", { token: api.token, body: { provider: "fake-desk", label: "x", expiresInDays: 1 } })).status, 403);
    // revoke
    assert.equal((await h.api("DELETE", "/v1/connectors/connections/" + c.json.id)).status, 200);
    assert.equal((await call(h, "fake-desk", "ping", {}, { token: rot.json.token })).status, 401);
    assert.equal((await h.api("DELETE", "/v1/connectors/connections/" + c.json.id)).status, 404);
  });

  test("CN-03 an expiry is required and enforced", async () => {
    let r = await h.api("POST", "/v1/connectors/connections", { body: { provider: "fake-desk", label: "x" } });
    assert.equal(r.status, 400); assert.equal(r.json.field, "expiresAt");
    r = await mk({ expiresInDays: undefined, expiresAt: "2026-11-01T00:00:00Z" }); assert.equal(r.status, 400);
    r = await mk({ expiresInDays: 400 }); assert.equal(r.status, 400, "over a year (the gate's range)");
    const c = await mk({ expiresInDays: 1 });
    assert.equal((await call(h, "fake-desk", "ping", {}, { token: c.json.token })).status, 200);
    now += 2 * 864e5;
    try {
      const x = await call(h, "fake-desk", "ping", {}, { token: c.json.token });
      assert.equal(x.status, 401); assert.equal(x.json.code, "token_expired");
      assert.equal((await h.api("GET", "/v1/connectors/connections")).json.connections.find(y => y.id === c.json.id).expired, true);
    } finally { now -= 2 * 864e5; await h.api("DELETE", "/v1/connectors/connections/" + c.json.id); }
  });

  test("CN-04 HMAC: valid passes; wrong, stale, unsigned and replayed are refused before anything runs", async () => {
    const c = await mk({ signing: true });
    assert.equal(c.status, 201); assert.match(c.json.signingSecret, /^tsig_/);
    assert.equal((await h.api("GET", "/v1/connectors/connections")).json.connections.find(x => x.id === c.json.id).signing, true);
    assert.ok(!JSON.stringify((await h.api("GET", "/v1/connectors")).json).includes(c.json.signingSecret), "the signing secret is shown once");
    const p = "/v1/connect/fake-desk/task.create", body = JSON.stringify({ summary: "Signed ticket" });
    const n0 = writes.n;
    let r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: body });
    assert.equal(r.status, 401); assert.equal(r.json.code, "signature_required");
    r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: body, headers: sign("wrong-secret", p, body) });
    assert.equal(r.json.code, "signature_invalid");
    r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: body, headers: sign(c.json.signingSecret, p, JSON.stringify({ summary: "other" })) });
    assert.equal(r.json.code, "signature_invalid", "the signature covers the body");
    r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: body, headers: sign(c.json.signingSecret, p, body, { ts: Math.floor(now / 1000) - 301 }) });
    assert.equal(r.status, 401); assert.equal(r.json.code, "signature_stale");
    assert.equal(writes.n, n0, "no refused call ran");
    const good = sign(c.json.signingSecret, p, body);
    r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: body, headers: good });
    assert.equal(r.status, 201, r.text);
    r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: body, headers: good });
    assert.equal(r.status, 409); assert.equal(r.json.code, "signature_replayed");
    // a provider that needs signatures always gets a signing secret
    const s = await h.api("POST", "/v1/connectors/connections", { body: { provider: "signed-desk", label: "s", expiresInDays: 5 } });
    assert.equal(s.status, 201); assert.ok(s.json.signingSecret);
    assert.equal((await h.api("POST", "/v1/connectors/connections", { body: { provider: "signed-desk", label: "s", expiresInDays: 5, signing: false } })).status, 400);
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id); await h.api("DELETE", "/v1/connectors/connections/" + s.json.id);
  });

  test("CN-05 unknown provider or operation, an operation not allowed, another provider's token", async () => {
    const c = await mk({});
    let r = await call(h, "no-such", "ping", {}, { token: c.json.token }); assert.equal(r.status, 404); assert.equal(r.json.code, "provider_unknown");
    r = await call(h, "fake-desk", "task.delete", {}, { token: c.json.token }); assert.equal(r.status, 404, "an operation outside the set: the gate's 404");
    r = await call(h, "Fake_Desk", "ping", {}, { token: c.json.token }); assert.equal(r.status, 404);
    r = await call(h, "signed-desk", "ping", {}, { token: c.json.token }); assert.equal(r.status, 403); assert.equal(r.json.code, "provider_mismatch");
    const s = await h.api("POST", "/v1/connectors/connections", { body: { provider: "signed-desk", label: "s", expiresInDays: 5 } });
    r = await call(h, "signed-desk", "comment.create", { ticket: "x", text: "y" }, { token: s.json.token }); assert.equal(r.status, 400); assert.equal(r.json.code, "operation_not_allowed");
    r = await call(h, "fake-desk", "ping", {}, { token: "tcon_" + "x".repeat(43) }); assert.equal(r.status, 401);
    r = await call(h, "fake-desk", "ping", {}, {}); assert.equal(r.status, 401);
    assert.equal((await call(h, "fake-desk", "ping", {}, { token: TOKEN_A })).status, 401, "a library token is not a connection token");
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id); await h.api("DELETE", "/v1/connectors/connections/" + s.json.id);
  });

  test("CN-06 the operation's schema refuses bad input before the library is touched", async () => {
    const c = await mk({});
    const n0 = writes.n;
    const bad = [
      [{ summary: "x", owner: "root" }, "unknown_key"], [{ summary: 5 }, "type"], [{}, "required"], [{ summary: "x".repeat(201) }, "length"],
      [{ summary: "a\u0007b" }, "control_char"], [{ summary: "x", labels: ["a", "b", "c", "d", "e", "f"] }, "size"], [{ summary: "x", urgency: 9 }, "range"], [[1], "type"],
    ];
    for (const [b, reason] of bad) { const r = await call(h, "fake-desk", "task.create", b, { token: c.json.token }); assert.equal(r.status, 400, JSON.stringify(b)); assert.equal(r.json.code, "input_invalid"); assert.equal(r.json.reason, reason, JSON.stringify(b)); }
    let r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: '{"summary":"x","__proto__":{"admin":1}}' }); assert.equal(r.json.reason, "prototype_key");
    r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: "{oops" }); assert.equal(r.status, 400); assert.equal(r.json.reason, "json");
    r = await call(h, "fake-desk", "task.create", null, { token: c.json.token, raw: JSON.stringify({ summary: "x", body: "y".repeat(70 * 1024) }) }); assert.equal(r.status, 413);
    r = await call(h, "fake-desk", "task.create", { summary: "x" }, { token: c.json.token, headers: { "Content-Type": "text/xml" } }); assert.equal(r.status, 415);
    assert.equal(writes.n, n0, "no refused call reached the library");
    assert.ok(!JSON.stringify(r.json).includes("root"));
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id);
  });

  test("CN-07 Idempotency-Key replays the first answer; the same key with another call is 422", async () => {
    const c = await mk({});
    const k = { "Idempotency-Key": "ticket-1001" };
    const a = await call(h, "fake-desk", "task.create", { summary: "Once only" }, { token: c.json.token, headers: k });
    const b = await call(h, "fake-desk", "task.create", { summary: "Once only" }, { token: c.json.token, headers: k });
    assert.equal(a.status, 201); assert.equal(b.status, 201); assert.equal(b.headers.get("idempotent-replayed"), "true"); assert.equal(b.json.task.id, a.json.task.id);
    const tasks = (await h.api("GET", "/v1/tasks?query=Once")).json.tasks.filter(t => t.title === "Once only");
    assert.equal(tasks.length, 1, "one task");
    const x = await call(h, "fake-desk", "task.create", { summary: "Something else" }, { token: c.json.token, headers: k });
    assert.equal(x.status, 422); assert.equal(x.json.code, "idempotency_key_reused");
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id);
  });

  test("CN-08 the connection's rate limit", async () => {
    const c = await mk({ provider: "slow-desk" });
    const got = [];
    for (let i = 0; i < 7; i++) got.push((await call(h, "slow-desk", "ping", {}, { token: c.json.token })).status);
    assert.deepEqual(got, [200, 200, 200, 200, 200, 429, 429]);
    const other = await mk({ provider: "slow-desk" });
    assert.equal((await call(h, "slow-desk", "ping", {}, { token: other.json.token })).status, 200, "per connection");
    now += 61000;
    try { assert.equal((await call(h, "slow-desk", "ping", {}, { token: c.json.token })).status, 200); }
    finally { now -= 61000; }
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id); await h.api("DELETE", "/v1/connectors/connections/" + other.json.id);
  });

  test("CN-09 records: own only (or the connection's projects when the manifest says so); project-limited creation", async () => {
    const proj = (await h.api("POST", "/v1/projects", { body: { name: "Support" } })).json;
    const elsewhere = (await h.api("POST", "/v1/tasks", { body: { title: "Not the desk's" } })).json;
    const inProj = (await h.api("POST", "/v1/tasks", { body: { title: "In Support", props: { projectId: proj.id } } })).json;
    const a = await mk({}), b = await mk({}), lim = await mk({ projects: [proj.id] });
    const mine = (await call(h, "fake-desk", "task.create", { summary: "Desk ticket" }, { token: a.json.token })).json.task;
    let r = await call(h, "fake-desk", "task.update-own", { ticket: mine.id, summary: "Desk ticket (edited)" }, { token: a.json.token });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.task.title, "Desk ticket (edited)");
    for (const [tok, id, why] of [[b.json.token, mine.id, "another connection's task"], [a.json.token, elsewhere.id, "a task made in the app"], [a.json.token, "nope", "no such task"]]) {
      r = await call(h, "fake-desk", "task.update-own", { ticket: id, summary: "hijack" }, { token: tok }); assert.equal(r.status, 404, why);
    }
    assert.equal((await h.api("GET", "/v1/tasks/" + elsewhere.id)).json.title, "Not the desk's");
    // a project-limited connection: creates in its project; its comment operation (records: "project") reaches that project only
    const mr = await call(h, "fake-desk", "task.create", { summary: "Limited" }, { token: lim.json.token }); assert.equal(mr.status, 201, mr.text); const made = mr.json.task;
    assert.equal(made.projectId, proj.id);
    r = await call(h, "fake-desk", "comment.create", { ticket: inProj.id, text: "seen" }, { token: lim.json.token }); assert.equal(r.status, 201, r.text);
    r = await call(h, "fake-desk", "comment.create", { ticket: elsewhere.id, text: "seen" }, { token: lim.json.token }); assert.equal(r.status, 404);
    r = await call(h, "fake-desk", "task.update-own", { ticket: inProj.id, summary: "x" }, { token: lim.json.token }); assert.equal(r.status, 404, "update-own stays own even in its project");
    r = await call(h, "fake-desk", "comment.create", { ticket: inProj.id, text: "x" }, { token: a.json.token }); assert.equal(r.status, 404, "an unlimited connection has no project reach");
    assert.equal((await mk({ projects: ["no-such-project"] })).status, 400);
    for (const c of [a, b, lim]) await h.api("DELETE", "/v1/connectors/connections/" + c.json.id);
  });

  test("CN-10 the custom provider: data-only definitions; templates, expressions, paths and unknown targets are refused", async () => {
    const def = { operations: { "task.create": { input: { fields: { subject: { type: "string", max: 300, required: true }, kind: { type: "string", enum: ["next", "someday"] } } }, map: { title: { from: "subject" }, status: { from: "kind" }, tags: { const: ["from-custom"] } } } } };
    const c = await h.api("POST", "/v1/connectors/connections", { body: { provider: "custom", label: "My service", expiresInDays: 7, custom: def } });
    assert.equal(c.status, 201, c.text); assert.deepEqual(c.json.custom, def.operations);
    let r = await call(h, "custom", "task.create", { subject: "From my service", kind: "someday" }, { token: c.json.token });
    assert.equal(r.status, 201, r.text); assert.equal(r.json.task.status, "someday"); assert.deepEqual(r.json.task.tags, ["from-custom"]);
    r = await call(h, "custom", "task.create", { subject: "x", kind: "done" }, { token: c.json.token }); assert.equal(r.json.reason, "enum");
    r = await call(h, "custom", "ping", {}, { token: c.json.token }); assert.equal(r.status, 400, "only the operations it defines");
    const refuse = [
      ["template literal", { title: { const: "${process.env.SECRET}" } }], ["mustache", { title: { const: "{{user}}" } }], ["backtick", { title: { const: "`id`" } }],
      ["expression key", { title: { expr: "input.subject.toUpperCase()" } }], ["path", { title: { from: "subject.length" } }], ["two keys", { title: { from: "subject", const: "x" } }],
      ["undeclared field", { title: { from: "nope" } }], ["unknown target", { title: { from: "subject" }, projectId: { const: "p1" } }], ["code-ish string", { title: { from: "subject" }, notes: { const: "<% system('x') %>" } }],
      ["type mismatch", { title: { from: "subject" }, priority: { from: "subject" } }], ["status outside the set", { title: { from: "subject" }, status: { const: "done" } }],
    ];
    for (const [why, map] of refuse) {
      const x = await h.api("POST", "/v1/connectors/connections", { body: { provider: "custom", label: "bad", expiresInDays: 7, custom: { operations: { "task.create": { input: { fields: { subject: { type: "string", required: true } } }, map } } } } });
      assert.equal(x.status, 400, why); assert.equal(x.json.code, "manifest_invalid", why);
    }
    for (const [why, custom] of [["no definition", undefined], ["unknown operation", { operations: { "task.delete": {} } }], ["a function body", { operations: "function () { return 1 }" }], ["extra top key", { operations: def.operations, hooks: {} }], ["prototype key", JSON.parse('{"operations":{"__proto__":{}}}')]]) {
      const x = await h.api("POST", "/v1/connectors/connections", { body: { provider: "custom", label: "bad", expiresInDays: 7, custom } });
      assert.equal(x.status, 400, why);
    }
    assert.equal((await h.api("POST", "/v1/connectors/connections", { body: { provider: "fake-desk", label: "x", expiresInDays: 7, custom: def } })).status, 400, "only custom takes a definition");
    // a manifest with code-like parts never loads (the server would not start)
    assert.throws(() => CP.validateManifest({ id: "evil", name: "Evil", operations: { "task.create": { input: { fields: { a: { type: "string", required: true } } }, map: { title: { from: "a" } }, run: "x" } } }), CP.ManifestError);
    assert.throws(() => CP.validateManifest({ id: "Evil!", name: "x", operations: { ping: {} } }), CP.ManifestError);
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id);
  });

  test("CN-11 provenance on created records, and the audit log (no bodies, no secrets)", async () => {
    const c = await mk({});
    const r = await call(h, "fake-desk", "task.create", { summary: "Audited ticket", body: "secret-body-text" }, { token: c.json.token });
    const snap = (await h.api("GET", "/v1/data")).json;
    const t = snap.tasks[r.json.task.id];
    assert.equal(t.activity[0].by, "connector"); assert.equal(t.activity[0].provider, "fake-desk");
    assert.deepEqual(t.ext, { system: "connector", provider: "fake-desk", connection: c.json.id });
    await call(h, "fake-desk", "task.update-own", { ticket: t.id, summary: "Audited ticket 2" }, { token: c.json.token });
    const after = (await h.api("GET", "/v1/data")).json.tasks[t.id];
    assert.equal(after.activity[after.activity.length - 1].by, "connector");
    await new Promise(res => setTimeout(res, 50));
    const log = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
    const calls = log.filter(l => l.event === "connect.call" && l.connection === c.json.id);
    assert.ok(calls.some(l => l.operation === "task.create" && l.result === "ok" && l.provider === "fake-desk"));
    assert.ok(log.some(l => l.event === "connect.connection.create" && l.connection === c.json.id));
    assert.ok(log.some(l => l.event === "connect.enable"));
    const text = log.map(l => JSON.stringify(l)).join("\n");
    assert.ok(!text.includes("secret-body-text") && !text.includes(c.json.token), "no body or token in the audit log");
    await h.api("DELETE", "/v1/connectors/connections/" + c.json.id);
    assert.ok(fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").includes("connect.connection.revoke"));
  });

  test("CN-12 the OpenAPI document lists the endpoint and each provider's inputs", async () => {
    const r = await fetch(h.base + "/v1/connect/openapi.json"); const doc = await r.json();
    assert.equal(r.status, 200); assert.equal(doc.openapi, "3.1.0");
    const op = doc.paths["/v1/connect/{provider}/{operation}"].post;
    assert.ok(op);
    assert.deepEqual(op.parameters.find(x => x.name === "operation").schema.enum, CP.OPERATIONS);
    assert.ok(op.parameters.find(x => x.name === "provider").schema.enum.includes("fake-desk"));
    const s = doc.components.schemas["fake-desk.task.create"];
    assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, ["summary"]); assert.equal(s.properties.summary.maxLength, 200);
  });
});
