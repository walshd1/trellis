"use strict";
/* The inbound gate refuses malformed input before any handler runs (src/inbound.js; docs/SECURITY-MODEL.md "Inbound gate").
   For each surface family: malformed, oversized, unknown-key, prototype-key, control-character and wrong-type input is
   refused with 400 / 413 / 415 and a stable code, and the handler was not reached (a spy on the service's write path, the
   secret store, or no side effect). Valid input keeps working (the rest of the suite). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const I = require("../src/inbound");
const { buildRoutes, MESSAGES } = require("../src/inbound-routes");
const { startApp, startSpaces, TOKEN_A } = require("./helpers");

/** A raw request (no fetch normalisation): method, path, headers, body. */
function raw(base, method, p, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(base);
    const req = http.request({ hostname: u.hostname, port: u.port, path: p, method, headers }, res => {
      let t = ""; res.setEncoding("utf8"); res.on("data", c => { t += c; }); res.on("end", () => { let json = null; try { json = JSON.parse(t); } catch { json = null; } resolve({ status: res.statusCode, json, text: t, headers: res.headers }); });
    });
    req.on("error", reject); if (body !== null) req.write(body); req.end();
  });
}
const auth = { Authorization: "Bearer " + TOKEN_A };
const jsonH = Object.assign({ "Content-Type": "application/json" }, auth);

/** Count calls of obj[name] (the handler's side effect). */
function spy(obj, name) { const orig = obj[name]; const s = { n: 0 }; obj[name] = function (...a) { s.n++; return orig.apply(this, a); }; s.restore = () => { obj[name] = orig; }; return s; }

describe("inbound gate: REST, capture, tokens, publish, integrations", () => {
  let h, writes, secrets;
  before(async () => { h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }); writes = spy(h.app.service, "mutate"); secrets = spy(h.app.store, "createSecret"); });
  after(() => h.close());
  const refused = async (r, status, reason, code = "input_invalid") => {
    assert.equal(r.status, status, r.text);
    if (code) assert.equal(r.json && r.json.code, code, r.text);
    if (reason) assert.equal(r.json.reason, reason, r.text);
  };

  test("an unknown key, a wrong type, a control character, a prototype key, nesting and size are refused before the handler", async () => {
    const n0 = writes.n;
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: JSON.stringify({ title: "a", admin: true }) }), 400, "unknown_key");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: JSON.stringify({ title: 5 }) }), 400, "type");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: JSON.stringify({ title: "bell\u0007" }) }), 400, "control_char");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: '{"title":"nul\\u0000"}' }), 400, "control_char");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: '{"title":"x","__proto__":{"admin":true}}' }), 400, "prototype_key");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: '{"title":"x","props":{"constructor":{"prototype":{}}}}' }), 400, "prototype_key");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: '{"title":"x","props":{"notes":' + "[".repeat(80) + "]".repeat(80) + "}}" }), 400, "depth");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: "{not json" }), 400, "json");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: JSON.stringify({ title: "x", props: { notes: "y" }, input: 7 }) }), 400, "type");
    // a key name with a control character
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: '{"title":"x","props":{"no\\u0001tes":"y"}}' }), 400, "control_char");
    assert.equal(writes.n, n0, "the task handler never ran");
    const list = await h.api("GET", "/v1/tasks?all=1"); assert.equal(list.json.total, 0);
  });

  test("413 past the route's cap (declared length), 415 for a content type the route does not take", async () => {
    const n0 = writes.n;
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: jsonH, body: '{"title":"' + "x".repeat(h.config.maxJsonBody) + '"}' }), 413, null, "input_too_large");
    await refused(await raw(h.base, "PUT", "/v1/recovery", { headers: Object.assign({}, jsonH, { "Content-Length": "5000" }), body: "x".repeat(5000) }), 413, "size", "input_too_large"); // over the route's 4 KB cap, refused on the declared length
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: Object.assign({}, auth, { "Content-Type": "application/x-www-form-urlencoded" }), body: "title=x" }), 415, null, "input_type");
    await refused(await raw(h.base, "PUT", "/v1/recovery", { headers: Object.assign({}, auth, { "Content-Type": "multipart/form-data; boundary=x" }), body: "--x--" }), 415, null, "input_type");
    assert.equal(writes.n, n0);
  });

  test("the request line: unknown routes and methods, query allow-lists, control characters and NUL in path and query, header shapes", async () => {
    await refused(await raw(h.base, "GET", "/v1/no-such-route", { headers: auth }), 404, null, "route_unknown");
    await refused(await raw(h.base, "PUT", "/v1/tasks", { headers: jsonH, body: "{}" }), 405, null, "method_not_allowed");
    await refused(await raw(h.base, "GET", "/v1/tasks?sneaky=1", { headers: auth }), 400, "unknown_key");
    await refused(await raw(h.base, "GET", "/v1/tasks?query=%01", { headers: auth }), 400, "control_char");
    await refused(await raw(h.base, "GET", "/v1/tasks?__proto__=1", { headers: auth }), 400, "prototype_key");
    await refused(await raw(h.base, "GET", "/v1/tasks?limit=abc", { headers: auth }), 400, "pattern");
    await refused(await raw(h.base, "GET", "/v1/tasks/%00", { headers: auth }), 400, "control_char");
    await refused(await raw(h.base, "GET", "/v1/tasks/%zz", { headers: auth }), 400, "pattern");
    await refused(await raw(h.base, "GET", "/v1/tasks", { headers: Object.assign({}, auth, { "Content-Length": "4" }), body: "abcd" }), 400, "type");
    await refused(await raw(h.base, "POST", "/v1/tasks", { headers: Object.assign({}, auth, { "Content-Type": "not a type" }), body: "{}" }), 400, "pattern");
    await refused(await raw(h.base, "GET", "/v1/tasks", { headers: Object.assign({}, auth, { "X-Trellis-Min-Epoch": "soon" }) }), 400, "pattern");
    await refused(await raw(h.base, "GET", "/v1/tasks", { headers: { Authorization: "Bearer " + "a".repeat(9000) } }), 400, "pattern");
  });

  test("identifiers are normalised to Unicode NFC", async () => {
    const r = await h.api("POST", "/v1/api-tokens", { body: { label: "Café", scopes: ["read"] } });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.label, "Café");
  });

  test("capture: JSON, multipart and plain text fields meet the same schema before a task is made", async () => {
    const n0 = writes.n;
    await refused(await raw(h.base, "POST", "/v1/capture", { headers: jsonH, body: JSON.stringify({ text: 5 }) }), 400, "type");
    const form = (name, value) => `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n--b--\r\n`;
    const mp = Object.assign({}, auth, { "Content-Type": "multipart/form-data; boundary=b" });
    await refused(await raw(h.base, "POST", "/v1/capture", { headers: mp, body: form("text", "hi\u001b]0;x\u0007") }), 400, "control_char");
    await refused(await raw(h.base, "POST", "/v1/capture", { headers: mp, body: form("title", "t".repeat(2001)) }), 400, "length");
    await refused(await raw(h.base, "POST", "/v1/capture", { headers: Object.assign({}, auth, { "Content-Type": "text/plain" }), body: "esc\u001b[31m" }), 400, "control_char");
    await refused(await raw(h.base, "POST", "/v1/capture", { headers: Object.assign({}, auth, { "Content-Type": "application/xml" }), body: "<x/>" }), 415, null, "input_type");
    assert.equal(writes.n, n0, "no capture ran");
    const ok = await raw(h.base, "POST", "/v1/capture", { headers: Object.assign({}, auth, { "Content-Type": "text/plain" }), body: "line one\nline two\ttabbed" });
    assert.equal(ok.status, 201, ok.text);
    // watches, Shortcuts and automations add their own fields: still checked generically, then dropped (never passed on)
    const extra = await raw(h.base, "POST", "/v1/capture", { headers: jsonH, body: JSON.stringify({ text: "from a watch", client: "Pebble", run: "rm -rf" }) });
    assert.equal(extra.status, 201, extra.text); assert.ok(!extra.text.includes("rm -rf") && !extra.text.includes("Pebble"));
    await refused(await raw(h.base, "POST", "/v1/capture", { headers: jsonH, body: JSON.stringify({ text: "x", client: "a\u0000b" }) }), 400, "control_char");
  });

  test("tokens, recovery, devices: unknown keys and wrong types never reach the secret store", async () => {
    const s0 = secrets.n;
    await refused(await h.api("POST", "/v1/api-tokens", { body: { label: "x", scopes: ["read"], owner: "root" } }), 400, "unknown_key");
    await refused(await h.api("POST", "/v1/capture-tokens", { body: { label: { $gt: "" } } }), 400, "type");
    await refused(await h.api("PUT", "/v1/recovery", { body: { token: ["trp_x"] } }), 400, "type");
    await refused(await h.api("POST", "/v1/devices", { body: { id: "d1", credential: "x", isAdmin: true } }), 400, "unknown_key");
    assert.equal(secrets.n, s0, "no secret was created");
  });

  test("publish and integrations (IMAP, webhooks): control characters and prototype keys are refused before their modules run", async () => {
    await refused(await raw(h.base, "POST", "/v1/publish", { headers: jsonH, body: JSON.stringify({ kind: "page", title: "t\u0000", doc: {} }) }), 400, "control_char");
    const pub = await h.api("GET", "/v1/publish"); assert.equal((pub.json.items || []).length, 0);
    await refused(await raw(h.base, "PUT", "/v1/integrations/imap", { headers: jsonH, body: '{"host":"imap.example.com","__proto__":{"polluted":1}}' }), 400, "prototype_key");
    const imap = await h.api("GET", "/v1/integrations/imap"); assert.equal(imap.status, 200); assert.ok(!imap.json.host, "nothing configured");
    await refused(await h.api("POST", "/v1/hooks/incoming", { body: { label: "x", secret: "mine" } }), 400, "unknown_key");
    assert.equal(({}).polluted, undefined);
  });

  test("public routes: e-mail-in, incoming webhooks, the OAuth callback, CalDAV, the cluster API", async () => {
    const n0 = writes.n;
    const email = await h.api("POST", "/v1/email-in");
    const addr = (await h.api("POST", "/v1/email-in")).json.email.path; void email;
    await refused(await raw(h.base, "POST", addr + "?x=1", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: "s" }) }), 400, "unknown_key");
    await refused(await raw(h.base, "GET", addr), 405, null, "method_not_allowed"); // a public /v1 address: before its handler
    const m405 = await raw(h.base, "GET", "/hooks/in/" + "a".repeat(20));
    await refused(m405, 405, null, "method_not_allowed"); assert.equal(m405.headers.allow, "POST");
    await refused(await raw(h.base, "POST", "/hooks/in/" + "a".repeat(20) + "?t=%00", { body: "{}" }), 400, "control_char");
    await refused(await raw(h.base, "GET", "/oauth/ws/callback?state=%7F"), 400, "control_char");
    await refused(await raw(h.base, "PROPFIND", "/dav/%00", { headers: { Authorization: "Basic " + Buffer.from("u:" + TOKEN_A).toString("base64") } }), 400, "control_char");
    await refused(await raw(h.base, "GET", "/_cluster/status?x=%01"), 400, "control_char");
    await refused(await raw(h.base, "PURGE", "/v1/tasks", { headers: auth }), 405, null, "method_not_allowed");
    assert.equal(writes.n, n0, "no e-mail or webhook task was made");
  });

  test("MCP: a prototype key in a JSON-RPC call is refused; a parse error keeps its JSON-RPC answer", async () => {
    const path = (await h.api("POST", "/v1/mcp-url")).json.mcp.path;
    await refused(await raw(h.base, "POST", path, { headers: { "Content-Type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"add_task","arguments":{"__proto__":{"x":1}}}}' }), 400, "prototype_key");
    const bad = await raw(h.base, "POST", path, { headers: { "Content-Type": "application/json" }, body: "{oops" });
    assert.equal(bad.status, 400); assert.equal(bad.json.error.code, -32700);
  });
});

describe("inbound gate: shared spaces, the live channel, signalling", () => {
  let h, sp, viewer, writes;
  before(async () => { h = await startSpaces({ TRELLIS_SYNC_SIGNAL: "1" }); sp = await h.mkSpace("Gate"); viewer = await h.member(sp.spaceId, "viewer"); writes = spy(h.app.store, "createSecret"); });
  after(() => h.close());

  test("spaces and joins: unknown keys and wrong types are refused before the space code runs", async () => {
    const s0 = writes.n;
    let r = await h.api("POST", "/v1/spaces", { body: { name: "x", node: "n1", owner: "someone-else" } });
    assert.equal(r.status, 400); assert.equal(r.json.reason, "unknown_key");
    r = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: "s".repeat(30), role: "owner" } });
    assert.equal(r.status, 400); assert.equal(r.json.reason, "unknown_key");
    r = await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "editor", maxUses: "lots" } });
    assert.equal(r.status, 400); assert.equal(r.json.reason, "type");
    assert.equal(writes.n, s0, "no member token or invite was made");
  });

  test("live messages: one schema per kind; unknown kinds and fields are refused", async () => {
    let r = await h.api("POST", "/v1/live", { token: viewer.token, body: { kind: "presence", tab: "t", impersonate: "owner" } });
    assert.equal(r.status, 400); assert.equal(r.json.code, "live_bad_message"); assert.equal(r.json.reason, "unknown_key");
    r = await h.api("POST", "/v1/live", { token: viewer.token, body: { kind: "takeover", tab: "t" } });
    assert.equal(r.status, 400); assert.equal(r.json.reason, "message_type");
    r = await h.api("POST", "/v1/live", { token: viewer.token, body: { kind: "presence", tab: "t", view: "board\u0000" } });
    assert.equal(r.status, 400); assert.equal(r.json.reason, "control_char");
    r = await h.api("POST", "/v1/live", { token: viewer.token, body: { kind: "presence", tab: "t", view: "board" } });
    assert.equal(r.status, 202, r.text);
  });

  test("signalling: exactly {room, blob}", async () => {
    let r = await h.api("POST", "/v1/signal", { body: { room: "a".repeat(43), blob: "AQ", from: "me" } });
    assert.equal(r.status, 400); assert.equal(r.json.code, "signal_bad"); assert.equal(r.json.reason, "unknown_key");
    r = await h.api("GET", "/v1/signal?rooms=" + "a".repeat(43) + "&peek=1");
    assert.equal(r.status, 400); assert.equal(r.json.code, "signal_bad");
  });
});

describe("inbound gate: administration (sign-in) and the routes of other configurations", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }); });
  after(() => h.close());

  test("admin sign-in: unknown keys and wrong types are refused before the password check", async () => {
    const fails = spy(h.app.limiters.authFails, "hit");
    let r = await h.api("POST", "/admin/api/login", { token: null, body: { name: "root", password: "x", role: "owner" } });
    assert.equal(r.status, 400); assert.equal(r.json.reason, "unknown_key");
    r = await h.api("POST", "/admin/api/login", { token: null, body: { name: ["root"], password: "x" } });
    assert.equal(r.status, 400); assert.equal(r.json.reason, "type");
    assert.equal(fails.n, 0, "the sign-in handler never ran"); fails.restore();
  });

  /** A request-like object for the gate's first stage. */
  const fake = (method, url, headers = {}) => { const rawHeaders = []; for (const [k, v] of Object.entries(headers)) rawHeaders.push(k, v); return { method, url, headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), rawHeaders, resume() {} }; };
  const gate = I.createGate({ routes: buildRoutes({ statusPath: "/status", maxJsonBody: 1024 }, { apiRoutes: [{ method: "POST", path: "/tasks", op: "createTask" }] }), messages: MESSAGES, config: { maxJsonBody: 1024 } });
  const head = (m, u, hd) => { try { gate.head(fake(m, u, hd), new URL("http://local" + u)); return null; } catch (e) { return e; } };

  test("billing webhook, account sign-up, the public API, cluster peers: content types, sizes and query keys", () => {
    assert.equal(head("POST", "/billing/stripe/webhook", { "Content-Type": "text/plain", "Content-Length": "2" }).status, 415);
    assert.equal(head("POST", "/billing/stripe/webhook", { "Content-Type": "application/json", "Content-Length": String(2 * 1024 * 1024) }).status, 413);
    assert.equal(head("POST", "/billing/stripe/webhook", { "Content-Type": "application/json", "Content-Length": "2" }), null);
    assert.equal(head("POST", "/account/api/signup", { "Content-Type": "multipart/form-data; boundary=x", "Content-Length": "5" }).status, 415);
    assert.equal(head("GET", "/account/api/me?x=1").extra.reason, "unknown_key");
    assert.equal(head("POST", "/api/v1/tasks", { "Content-Type": "application/json", "Content-Length": "5000" }).status, 413);
    assert.equal(head("GET", "/_cluster/bad%20name").status, 404);
    assert.equal(head("GET", "/status.json"), null);
  });

  test("the body stage: generic checks on a passthrough body, exact checks on a strict one", () => {
    const req = fake("POST", "/account/api/signup", { "Content-Type": "application/json", "Content-Length": "40" });
    gate.head(req, new URL("http://local/account/api/signup"));
    assert.throws(() => gate.body(req, Buffer.from('{"email":"a@b","x":{"__proto__":1}}')), e => e.extra.reason === "prototype_key");
    const req2 = fake("POST", "/admin/api/bootstrap", { "Content-Type": "application/json", "Content-Length": "40" });
    gate.head(req2, new URL("http://local/admin/api/bootstrap"));
    assert.throws(() => gate.body(req2, Buffer.from('{"setupKey":"k","name":"n","password":"p","totp":"1"}')), e => e.extra.reason === "unknown_key");
  });
});

describe("inbound gate: ordering, catch-all, schema builders", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }); });
  after(() => h.close());

  test("/v1: authentication answers first; then the gate refuses an unknown key, path or method before any handler", async () => {
    // no token: 401 as before the gate, whatever the query, path or method (the schema is not probed without a credential)
    for (const [m, p] of [["GET", "/v1/tasks?nope=1"], ["GET", "/v1/no-such-route"], ["PATCH", "/v1/contexts"]]) assert.equal((await h.api(m, p, { token: null })).status, 401, m + " " + p);
    let r = await h.api("GET", "/v1/tasks?nope=1"); assert.equal(r.status, 400); assert.equal(r.json.reason, "unknown_key"); assert.equal(r.json.field, "query.nope");
    r = await h.api("GET", "/v1/no-such-route"); assert.equal(r.status, 404); assert.equal(r.json.code, "route_unknown");
    r = await h.api("PATCH", "/v1/contexts"); assert.equal(r.status, 405); assert.equal(r.json.code, "method_not_allowed"); assert.match(r.headers.get("allow"), /GET/);
  });

  test("the static catch-all: an unknown method is an unknown route (404); a known path keeps its 405", async () => {
    assert.equal((await h.api("DELETE", "/some/page.html", { token: null })).status, 404);
    const r = await h.api("POST", "/health", { token: null }); assert.equal(r.status, 405); assert.equal(r.headers.get("allow"), "GET, HEAD");
  });

  test("schema builders refuse an unknown option; ignored fields and dropped extras never reach the handler", () => {
    assert.throws(() => I.S.str({ pattern: /x/ }), /unknown str option "pattern"/);
    assert.throws(() => I.S.obj({}, { extras: true }), /unknown obj option/);
    const sch = I.S.obj({ a: I.S.str(), id: I.S.ignored("server-managed") }, { extra: "drop" });
    assert.deepEqual(I.check(sch, { a: "x", id: "forged", other: 1 }), { a: "x" });
    assert.throws(() => I.check(I.S.obj({ a: I.S.str() }), { a: "x", b: 1 }), e => e.reason === "unknown_key" && e.field === "b");
  });
});
