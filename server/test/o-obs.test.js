"use strict";
/**
 * Package o-ops: request ids, the logger wrapper and the optional OTLP/HTTP trace export (src/obs.js), and request ids
 * end to end through the app (X-Request-Id answered, kept only from a trusted proxy, written on log lines).
 * Ids: OOPS-O01 … OOPS-O07.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const OBS = require("../src/obs");
const { requestContext } = require("../src/security");
const { createApp } = require("../src/app");
const { createLogger } = require("../src/log");
const { loadConfig } = require("../src/config");

const TOKEN = "obs-test-library-token-0123456789abcdef";

test("OOPS-O01 requestId: incoming id only when trusted and well-formed, else a fresh random id", () => {
  const req = h => ({ headers: h });
  assert.equal(OBS.requestId(req({ "x-request-id": "abc12345-proxy" }), true), "abc12345-proxy");
  const fresh = OBS.requestId(req({ "x-request-id": "abc12345-proxy" }), false);
  assert.notEqual(fresh, "abc12345-proxy"); assert.match(fresh, OBS.RID_RE);
  for (const bad of ["short", "has space here", "x".repeat(129), "inject\n{\"level\":\"error\"}", "<script>alert(1)</script>"]) assert.notEqual(OBS.requestId(req({ "x-request-id": bad }), true), bad);
  assert.notEqual(OBS.requestId(req({}), true), OBS.requestId(req({}), true));
});

test("OOPS-O02 wrapLogger adds rid from the request context and component; watchers see every record", () => {
  const lines = []; const seen = [];
  const lg = OBS.wrapLogger(createLogger("debug", l => lines.push(JSON.parse(l))), { component: "node", onRecord: (lvl, msg) => seen.push(lvl + ":" + msg) });
  lg.watch((lvl, msg, f) => { if (f.boom) throw new Error("watcher errors are ignored"); });
  lg.info("outside");
  requestContext.run({ rid: "rid-12345678" }, () => lg.warn("inside", { boom: true }));
  assert.equal(lines[0].rid, undefined); assert.equal(lines[0].component, "node");
  assert.equal(lines[1].rid, "rid-12345678"); assert.equal(lines[1].msg, "inside");
  assert.deepEqual(seen, ["info:outside", "warn:inside"]);
});

/** A fake OTLP collector → {url, bodies, close()}. */
async function collector(status = 200) {
  const bodies = [];
  const srv = http.createServer((req, res) => { let b = ""; req.on("data", c => { b += c; }); req.on("end", () => { bodies.push({ headers: req.headers, json: JSON.parse(b) }); res.writeHead(status); res.end("{}"); }); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${srv.address().port}/v1/traces`, bodies, close: () => new Promise(r => srv.close(r)) };
}

test("OOPS-O03 tracer: off by default; bad URLs refused; credentials only from a file", () => {
  assert.equal(OBS.createTracer({ env: {} }).enabled, false);
  assert.throws(() => OBS.createTracer({ env: { TRELLIS_OTLP_TRACES_URL: "file:///etc/passwd" } }), /http or https/);
  assert.throws(() => OBS.createTracer({ env: { TRELLIS_OTLP_TRACES_URL: "not a url" } }), /not a URL/);
  assert.throws(() => OBS.createTracer({ env: { TRELLIS_OTLP_TRACES_URL: "https://u:p@collector/v1/traces" } }), /credentials/);
});

test("OOPS-O04 tracer exports OTLP JSON spans with only method, route group, status (no ids, paths, addresses)", async () => {
  const c = await collector();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oops-o-")); fs.writeFileSync(path.join(dir, "auth"), "Bearer collector-secret\n");
  const tr = OBS.createTracer({ env: { TRELLIS_OTLP_TRACES_URL: c.url, TRELLIS_OTLP_TRACES_SAMPLE: "1", TRELLIS_OTLP_TRACES_AUTH_FILE: path.join(dir, "auth") }, component: "node", version: "9.9.9" });
  const ns = "a".repeat(64);
  const req = { method: "PUT", url: `/v1/data?ns=${ns}`, headers: { traceparent: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01", "user-agent": "secret-agent", authorization: "Bearer " + TOKEN } };
  const untrusted = tr.start(req, false); tr.end(untrusted, { group: "sync_data", status: 200 });
  const trusted = tr.start(req, true); tr.end(trusted, { group: "sync_data", status: 503 });
  await tr.stop();
  try {
    assert.equal(c.bodies.length, 1); assert.equal(c.bodies[0].headers.authorization, "Bearer collector-secret");
    const spans = c.bodies[0].json.resourceSpans[0].scopeSpans[0].spans;
    assert.equal(spans.length, 2);
    assert.notEqual(spans[0].traceId, "0af7651916cd43dd8448eb211c80319c", "an untrusted traceparent is not continued");
    assert.equal(spans[1].traceId, "0af7651916cd43dd8448eb211c80319c"); assert.equal(spans[1].parentSpanId, "b7ad6b7169203331");
    assert.equal(spans[1].status.code, 2);
    assert.deepEqual(spans[0].attributes.map(a => a.key).sort(), ["http.request.method", "http.response.status_code", "http.route"]);
    const all = JSON.stringify(c.bodies[0].json);
    for (const leak of [ns, TOKEN, "secret-agent", "/v1/data", "127.0.0.1"]) assert.ok(!all.includes(leak), "no " + leak);
    assert.match(all, /"service.name","value":\{"stringValue":"trellis-node"\}/);
  } finally { await c.close(); }
});

test("OOPS-O05 tracer: sampling 0 exports nothing; a failing collector drops spans without throwing", async () => {
  const c = await collector(500);
  const tr0 = OBS.createTracer({ env: { TRELLIS_OTLP_TRACES_URL: c.url, TRELLIS_OTLP_TRACES_SAMPLE: "0" } });
  tr0.end(tr0.start({ method: "GET", headers: {} }, false), { group: "web", status: 200 }); await tr0.stop();
  assert.equal(c.bodies.length, 0);
  const warned = [];
  const tr = OBS.createTracer({ env: { TRELLIS_OTLP_TRACES_URL: c.url, TRELLIS_OTLP_TRACES_SAMPLE: "1" }, logger: { warn: (m, f) => warned.push(f) } });
  tr.end(tr.start({ method: "BREW", headers: {} }, false), { group: "other", status: 200 }); await tr.stop();
  assert.equal(c.bodies.length, 1); assert.equal(c.bodies[0].json.resourceSpans[0].scopeSpans[0].spans[0].name, "OTHER other");
  assert.equal(warned.length, 1); assert.equal(warned[0].dropped, 1);
  await c.close();
});

/** An app on a free port with a log sink → {base, lines, close()}. */
async function startApp(env = {}, opts = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "oops-o-app-"));
  const config = loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_LOG_REQUESTS: "1", TRELLIS_SYNC_WEB_DIR: "off" }, env));
  const lines = [];
  const logger = OBS.wrapLogger(createLogger("info", l => lines.push(JSON.parse(l))));
  const app = createApp(config, Object.assign({ logger }, opts));
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  return { app, base: `http://127.0.0.1:${app.server.address().port}`, lines, close: () => new Promise(r => app.server.close(r)) };
}

test("OOPS-O06 the app answers X-Request-Id; an incoming one is ignored unless TRELLIS_SYNC_TRUST_PROXY", async () => {
  const a = await startApp();
  try {
    const r = await fetch(a.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN, "X-Request-Id": "client-chosen-id-1" } });
    const rid = r.headers.get("x-request-id");
    assert.match(rid, OBS.RID_RE); assert.notEqual(rid, "client-chosen-id-1");
    const find = () => a.lines.find(l => l.msg === "request" && l.path === "/v1/data");
    for (const end = Date.now() + 5000; !find() && Date.now() < end;) await new Promise(res => setTimeout(res, 10)); // logged as the answer finishes
    const line = find(); assert.ok(line, "the request was logged");
    assert.equal(line.rid, rid, "the request log line carries the id");
  } finally { await a.close(); }
  const b = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1" });
  try {
    const r = await fetch(b.base + "/health", { headers: { "X-Request-Id": "proxy-set-id-0001" } });
    assert.equal(r.headers.get("x-request-id"), "proxy-set-id-0001");
  } finally { await b.close(); }
});

test("OOPS-O07 opts.trustRequestId overrides the trust rule (cluster: the node-token check)", async () => {
  const a = await startApp({}, { trustRequestId: req => req.headers["x-test-node-token"] === "ok" });
  try {
    assert.equal((await fetch(a.base + "/health", { headers: { "X-Request-Id": "from-the-proxy-01", "X-Test-Node-Token": "ok" } })).headers.get("x-request-id"), "from-the-proxy-01");
    assert.notEqual((await fetch(a.base + "/health", { headers: { "X-Request-Id": "from-the-proxy-01" } })).headers.get("x-request-id"), "from-the-proxy-01");
  } finally { await a.close(); }
});
